/**
 * Moving an entry with attached files to another vault (#195, docs/sicherheitsdesign.md P-29). Each
 * file is sealed for its entry (F-16), so the device opens every one, seals it anew for the entry in
 * the target and uploads it; only then does the entry arrive there, and only after that does a
 * tombstone end the old one, files and all (entry-move.ts). Whatever breaks off before leaves the
 * entry where it was, whole: what the target has of it by then is taken back, or lies in its trash.
 * Loaded with the first move that needs it.
 */
import {
  bytes,
  type EntryContent,
  type Field,
  idKey,
  isAttachment,
  marksOf,
  moveOn,
  type Pulled,
  purge,
  withMarks,
  withoutAttachments,
} from "@kennwort/core";
import { fileLabel } from "./entry-files.ts";
import type { SaveError, SyncEntries, VaultState } from "./entry-store.ts";

/**
 * unreachable: no answer, also when the app locked. no-room: the company's storage for files, or
 * the uploads at one time. unreadable: a file that is gone, damaged or changed. changed: someone
 * else wrote the entry meanwhile. stopped: the person ended it
 */
export type FileMoveError =
  | "unreachable"
  | "no-room"
  | "unreadable"
  | "changed"
  | "not-saved"
  | "stopped";
export type FilePlace = { vaultId: Uint8Array; entryId: Uint8Array };
/** How the app takes files along; the bytes and their keys never come here (apps/web, carry.ts) */
export type FileCarrier = {
  /** Opens a file, seals and uploads it for the other entry; gives the field that names it there */
  carry: (
    field: Field,
    from: FilePlace,
    to: FilePlace,
    signal: AbortSignal,
  ) => Promise<{ ok: true; value: Field } | { ok: false; error: FileMoveError }>;
  /** Takes back uploads no entry names yet */
  drop: (place: FilePlace, files: readonly Field[]) => Promise<void>;
  signal: AbortSignal;
  /** Told the name of each file before it goes */
  onFile?: ((name: string) => void) | undefined;
};

/**
 * Uploads no entry names yet: the server takes 20 at a time from an account (P-29), and the person
 * may be attaching others meanwhile. After as many the entry goes to the target's trash with them.
 */
const OPEN_UPLOADS = 10;

export type MovingEntry = {
  entryId: Uint8Array;
  to: Uint8Array;
  content: EntryContent;
};
type Deps = {
  syncEntries: SyncEntries;
  current: (vaultIdText: string) => VaultState | undefined;
  update: (vaultIdText: string, change: (state: VaultState) => VaultState) => void;
  pullNow: (state: VaultState) => Promise<Pulled | undefined>;
};

/**
 * The entry as it stands in the target with the files carried so far, marks included: a file keeps
 * its place among the fields, and whoever left could read it still. Files taken out of the entry
 * before stay behind.
 */
const arrivingWith = (content: EntryContent, carried: ReadonlyMap<string, Field>): EntryContent => {
  const { trashedAt: _, ...plain } = withoutAttachments(content);
  const named = (id: string) => (isAttachment({ id }) ? carried.get(id)?.id : id);
  const marks = marksOf(content).flatMap((mark) => {
    const fields = mark.fields.flatMap((id) => named(id) ?? []);
    return fields.length > 0 ? [{ ...mark, fields }] : [];
  });
  const fields = content.fields.flatMap((field) =>
    isAttachment(field) ? (carried.get(field.id) ?? []) : field,
  );
  return withMarks({ ...plain, fields }, marks);
};

/** Whether the entry is still the one that left, on the server too */
const checkSource = async (deps: Deps, from: string, entryId: Uint8Array, start: VaultState) => {
  const seen = (state: VaultState | undefined) => ({
    known: state?.device.known.get(idKey(entryId)),
    queued: state?.device.queue.find((op) => idKey(op.entryId) === idKey(entryId)),
  });
  const now = deps.current(from);
  if (!now || !(await deps.pullNow(now))) return "unreachable";
  const [before, after] = [seen(start), seen(deps.current(from))];
  const same = before.known?.version === after.known?.version && before.queued === after.queued;
  return same && !after.known?.gone ? undefined : "changed";
};

/** Writes the entry in the target, now or not at all; gives why it did not take it */
const writeTarget = async (
  deps: Deps,
  toIdText: string,
  to: Uint8Array,
  content: EntryContent,
): Promise<FileMoveError | undefined> => {
  const synced = await deps.syncEntries(toIdText, [to], (device) => moveOn(device, to, content));
  if (synced.ok && synced.value.unsaved.length === 0) return undefined;
  const queueOf = (state: VaultState) =>
    state.device.queue.filter((op) => idKey(op.entryId) !== idKey(to));
  deps.update(toIdText, (s) => ({ ...s, device: { ...s.device, queue: queueOf(s) } }));
  const gone: readonly SaveError[] = ["unreachable", "locked"];
  return !synced.ok && gone.includes(synced.error) ? "unreachable" : "not-saved";
};

/** Deletes what the target took of an entry that did not arrive; what fails lies in its trash */
const clearTarget = async (deps: Deps, toIdText: string, to: Uint8Array) => {
  const state = deps.current(toIdText);
  if (!state || !(await deps.pullNow(state))) return;
  if (!deps.current(toIdText)?.device.known.has(idKey(to))) return;
  await deps.syncEntries(toIdText, [to], (device) => purge(device, to));
};

/** Brings one entry with its files into the target; undefined once it stands there whole */
export const arriveWithFiles = async (
  deps: Deps,
  files: FileCarrier,
  fromIdText: string,
  toIdText: string,
  { entryId, to, content }: MovingEntry,
): Promise<FileMoveError | undefined> => {
  if (files.signal.aborted) return "stopped";
  const start = deps.current(fromIdText);
  if (!start) return "unreachable";
  const from = { vaultId: bytes(16).parse(fromIdText), entryId };
  const target = { vaultId: bytes(16).parse(toIdText), entryId: to };
  const carried = new Map<string, Field>();
  /** Uploaded, and named by nothing yet */
  const open: Field[] = [];
  const sent = { any: false };
  const write = (as: EntryContent) => {
    sent.any = true;
    return writeTarget(deps, toIdText, to, as);
  };

  const build = async (): Promise<FileMoveError | undefined> => {
    for (const field of content.fields.filter(isAttachment)) {
      if (open.length >= OPEN_UPLOADS) {
        const trashedAt = Math.floor(Date.now() / 1000);
        const step = { ...arrivingWith(content, carried), trashedAt };
        const refused = await write(step);
        if (refused) return refused;
        open.length = 0;
      }
      files.onFile?.(fileLabel(field));
      const done = await files.carry(field, from, target, files.signal);
      if (files.signal.aborted) return "stopped";
      if (!done.ok) return done.error;
      carried.set(field.id, done.value);
      open.push(done.value);
    }
    const changed = await checkSource(deps, fromIdText, entryId, start);
    return changed ?? write(arrivingWith(content, carried));
  };
  const failed = await build();
  if (!failed) return undefined;
  await files.drop(target, open).catch(() => {});
  if (sent.any) await clearTarget(deps, toIdText, to);
  return failed;
};
