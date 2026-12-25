/**
 * Moving entries to another vault, and several to the trash at once (issue 176, P-09). A move
 * seals the entry anew under the target vault's key, as a new entry with a new ID there, with all
 * its content: fields, earlier passwords, tags, favorite, change marks, a passkey's key. Only once
 * the target took it does a tombstone end it in the vault it came from. An entry's ID does not come
 * back after its tombstone, so a move never reuses one: an entry may move back later. An entry with
 * attached files goes on its own, after its files (move-files.ts).
 */
import {
  attachmentIds,
  bytes,
  type Device,
  encodeBytes,
  idKey,
  leaving,
  moveIn,
  type Pulled,
  pastExposures,
  purgeVersion,
  trash,
} from "@kennwort/core";
import { randomBytes } from "@kennwort/crypto";
import { queuedAsBefore } from "./entry-import.ts";
import type { SaveError, SyncEntries, VaultState } from "./entry-store.ts";
import type { Arrival, FileCarrier, FileMoveError, LeftCopy, MovingEntry } from "./move-files.ts";

type FilesLeft = { id: string; error: FileMoveError; copy?: LeftCopy };
/**
 * moved: in the target now, from the old ID to the new. notMoved: not taken by the target, still
 * only where it was. notDeleted: moved, but the old vault did not take the tombstone, so the entry
 * is in both; nothing waits on the device to delete it later, the person was told. filesLeft: why an
 * entry of notMoved could not take its files along, and what of it may still lie in the target
 */
export type Moved = {
  moved: { from: string; to: string }[];
  notMoved: string[];
  notDeleted: string[];
  filesLeft?: FilesLeft[];
};
type Saved<T> = { ok: true; value: T } | { ok: false; error: SaveError };

/** The IDs that are IDs, once each */
const parsed = (entryIdTexts: readonly string[]) =>
  [...new Set(entryIdTexts)].flatMap((text) => {
    const id = bytes(16).safeParse(text);
    return id.success ? [id.data] : [];
  });

const withoutQueued = (state: VaultState, entryIds: readonly Uint8Array[]): VaultState => {
  const ids = new Set(entryIds.map(idKey));
  const queue = state.device.queue.filter((op) => !ids.has(idKey(op.entryId)));
  return { ...state, device: { ...state.device, queue } };
};

/**
 * Writes `change` for these entries in one sync. What the server did not take, or all of them when
 * it did not answer, leaves the queue as it was before: the person hears it was not done and may
 * leave it at that, so no later write of the vault sends it (as entry-trash.ts does for one entry)
 */
const writeNow = async (
  syncEntries: SyncEntries,
  current: (vaultIdText: string) => VaultState | undefined,
  update: (vaultIdText: string, change: (state: VaultState) => VaultState) => void,
  vaultIdText: string,
  entryIds: readonly Uint8Array[],
  change: (device: Device) => Device,
): Promise<Saved<readonly Uint8Array[]>> => {
  const before = current(vaultIdText)?.device.queue ?? [];
  const synced = await syncEntries(vaultIdText, entryIds, change);
  const unsaved = synced.ok ? synced.value.unsaved : entryIds;
  update(vaultIdText, (state) => queuedAsBefore(state, before, unsaved));
  return synced.ok ? { ok: true, value: unsaved } : synced;
};

type MoveDeps = {
  syncEntries: SyncEntries;
  current: (vaultIdText: string) => VaultState | undefined;
  update: (vaultIdText: string, change: (state: VaultState) => VaultState) => void;
  pullNow: (state: VaultState) => Promise<Pulled | undefined>;
};

/** The entry as it leaves now, with the version its tombstone may end; nothing for one that is gone */
const leavingNow = (state: VaultState, entryId: Uint8Array): MovingEntry | undefined => {
  const content = leaving(state.device, entryId, pastExposures(state.vault.entries));
  const version = state.device.known.get(idKey(entryId))?.version;
  if (!content || version === undefined) return undefined;
  const queued = queuedFor(state, entryId);
  return { entryId, to: randomBytes(16), content, version, queued };
};
const queuedFor = (state: VaultState | undefined, entryId: Uint8Array) =>
  state?.device.queue.find((op) => idKey(op.entryId) === idKey(entryId));

/**
 * Tombstones in the old vault, each for the very version that moved: what someone wrote to an entry
 * since stays there, and so does a change that waits here. Gives the entries that are not gone.
 */
const endEntries = async (
  { syncEntries, current, update }: MoveDeps,
  fromIdText: string,
  moved: readonly MovingEntry[],
): Promise<Uint8Array[]> => {
  const known = (entryId: Uint8Array) => current(fromIdText)?.device.known.get(idKey(entryId));
  const before = current(fromIdText)?.device.queue ?? [];
  const due = moved.filter(
    (one) =>
      known(one.entryId)?.version === one.version &&
      queuedFor(current(fromIdText), one.entryId) === one.queued,
  );
  const ids = due.map((one) => one.entryId);
  if (due.length > 0)
    await syncEntries(fromIdText, ids, (device) =>
      due.reduce((d, one) => purgeVersion(d, one.entryId, one.version), device),
    );
  const alive = (entryId: Uint8Array) => !known(entryId)?.gone;
  update(fromIdText, (state) => queuedAsBefore(state, before, ids.filter(alive)));
  return moved.map((one) => one.entryId).filter(alive);
};

/** Moves entries with files one after the other, each ended in its old vault once it arrived */
const moveHolding = async (
  deps: MoveDeps,
  files: FileCarrier | undefined,
  fromIdText: string,
  toIdText: string,
  entryIds: readonly Uint8Array[],
) => {
  const end = async (entry: MovingEntry) => {
    if ((await endEntries(deps, fromIdText, [entry])).length === 0) return "ended";
    const now = deps.current(fromIdText)?.device.known.get(idKey(entry.entryId));
    // A checked version above the moved one: the tombstone came too late and never will count
    return now && now.version !== entry.version ? "changed" : "open";
  };
  const arrive = async (entry: MovingEntry | undefined): Promise<Arrival> => {
    if (!entry) return { error: "changed" };
    // Without a way to take the files along the entry stays: its tombstone would delete them
    if (!files) return { error: "not-saved" };
    const loaded = await import("./move-files.ts").catch(() => undefined);
    if (!loaded) return { error: "unreachable" };
    return loaded.moveWithFiles({ ...deps, end }, files, fromIdText, toIdText, entry);
  };
  const arrived: MovingEntry[] = [];
  const kept: Uint8Array[] = [];
  const left: FilesLeft[] = [];
  for (const entryId of entryIds) {
    // As it is by now: the files of the entries before it may have taken minutes
    const from = deps.current(fromIdText);
    const entry = from && leavingNow(from, entryId);
    const arrival = await arrive(entry);
    if (typeof arrival === "object") left.push({ id: encodeBytes(entryId), ...arrival });
    else if (entry) arrived.push(entry);
    if (arrival === "open") kept.push(entryId);
  }
  return { arrived, kept, left };
};

export const entryMove = (deps: MoveDeps) => ({
  /**
   * Moves the entries the vault has among these to another vault this account may edit in; `files`
   * takes attached files along
   */
  moveEntries: async (
    fromIdText: string,
    entryIdTexts: readonly string[],
    toIdText: string,
    files?: FileCarrier,
  ): Promise<Saved<Moved>> => {
    const { syncEntries, current, update } = deps;
    const from = current(fromIdText);
    if (!from || !current(toIdText)) return { ok: false, error: "unreachable" };
    if (fromIdText === toIdText) return { ok: false, error: "not-saved" };
    // Before anything is written to the target: who may not delete here does not move from here
    if (from.vault.role === "read") return { ok: false, error: "read-only" };
    if (from.vault.log.rotationDue) return { ok: false, error: "rotation-due" };
    const found = parsed(entryIdTexts).flatMap((entryId) => leavingNow(from, entryId) ?? []);
    const { holding = [], moving = [] } = Object.groupBy(found, (m) =>
      attachmentIds(m.content).length > 0 ? "holding" : "moving",
    );
    const targets = moving.map((m) => m.to);
    const added = await syncEntries(toIdText, targets, (device) =>
      moving.reduce((d, m) => moveIn(d, m.to, m.content), device),
    );
    // What the target did not take must not arrive there later, with the entry still in the old vault
    const notTaken = added.ok ? added.value.unsaved : targets;
    update(toIdText, (state) => withoutQueued(state, notTaken));
    if (!added.ok) return added;
    const left = new Set(notTaken.map(idKey));
    const arrived = moving.filter((m) => !left.has(idKey(m.to)));
    const kept = await endEntries(deps, fromIdText, arrived);
    const held = holding.map((m) => m.entryId);
    const withFiles = await moveHolding(deps, files, fromIdText, toIdText, held);
    const notMoved = moving.filter((m) => left.has(idKey(m.to))).map((m) => encodeBytes(m.entryId));
    return {
      ok: true,
      value: {
        moved: [...arrived, ...withFiles.arrived].map((m) => ({
          from: encodeBytes(m.entryId),
          to: encodeBytes(m.to),
        })),
        notMoved: [...notMoved, ...withFiles.left.map((one) => one.id)],
        notDeleted: [...kept, ...withFiles.kept].map(encodeBytes),
        ...(withFiles.left.length > 0 && { filesLeft: withFiles.left }),
      },
    };
  },

  /** Moves the entries the vault has among these to its trash, in one sync */
  trashEntries: async (
    vaultIdText: string,
    entryIdTexts: readonly string[],
  ): Promise<Saved<{ done: string[]; left: string[] }>> => {
    const { syncEntries, current, update } = deps;
    const now = Math.floor(Date.now() / 1000);
    const state = current(vaultIdText);
    const ids = parsed(entryIdTexts).filter((id) => {
      const known = state?.device.known.get(idKey(id));
      return known !== undefined && !known.gone && known.content.trashedAt === undefined;
    });
    const synced = await writeNow(syncEntries, current, update, vaultIdText, ids, (device) =>
      ids.reduce((d, id) => trash(d, id, now), device),
    );
    if (!synced.ok) return synced;
    const left = new Set(synced.value.map(idKey));
    return {
      ok: true,
      value: {
        done: ids.filter((id) => !left.has(idKey(id))).map(encodeBytes),
        left: synced.value.map(encodeBytes),
      },
    };
  },
});
