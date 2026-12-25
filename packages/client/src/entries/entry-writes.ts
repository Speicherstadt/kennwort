/**
 * Writing entries (K-306, P-10): a new entry or a change, and the entry written anew under a new
 * entry key after a share was revoked; each is synced at once by the store's syncChange.
 */
import {
  bytes,
  type EditBase,
  type EntryContent,
  type EntryKey,
  edit,
  encodeBytes,
  idKey,
  rekey,
} from "@kennwort/core";
import { randomBytes } from "@kennwort/crypto";
import { queuedAsBefore } from "./entry-import.ts";
import type { SaveError, SyncChange, VaultState } from "./entry-store.ts";

export type Rekeyed = { key: EntryKey; version: number };
/** An entry as saved: its ID, and its content with what others changed merged in */
export type Written = { ok: true; value: string; content: EntryContent };
type Saved<T> = { ok: true; value: T } | { ok: false; error: SaveError };

/** The change keeps waiting, but no longer for a new entry key: that revoke was not done */
const withoutRekey = (state: VaultState, entryId: Uint8Array): VaultState => ({
  ...state,
  device: {
    ...state.device,
    queue: state.device.queue.map((op) => {
      if (idKey(op.entryId) !== idKey(entryId)) return op;
      const { rekey: _, ...rest } = op;
      return rest;
    }),
  },
});

export const entryWrites = (
  syncChange: SyncChange,
  current: (vaultIdText: string) => VaultState | undefined,
  update: (vaultIdText: string, change: (state: VaultState) => VaultState) => void,
) => {
  /**
   * A new entry (no ID) or a change; `from` is the version it started from, if not the newest here,
   * and `unsaved` runs when the server did not take it
   */
  const write = async (
    vaultIdText: string,
    content: EntryContent,
    entryIdText: string | undefined,
    unsaved: (entryId: Uint8Array) => void,
    from?: EditBase,
  ): Promise<Written | { ok: false; error: SaveError }> => {
    const given = entryIdText === undefined ? undefined : bytes(16).safeParse(entryIdText);
    if (given && !given.success) return { ok: false, error: "unreachable" };
    const entryId = given?.data ?? randomBytes(16);
    const saved = await syncChange(vaultIdText, entryId, (d) => edit(d, entryId, content, from));
    if (!saved.ok) {
      unsaved(entryId);
      return saved;
    }
    const known = saved.value.known.get(idKey(entryId));
    // A change to an entry deleted for good meanwhile leaves the queue without being written
    if (!known || known.gone) return { ok: false, error: "gone" };
    return { ok: true, value: encodeBytes(entryId), content: known.content };
  };
  return {
    /** A new entry (no ID) or a change; it stays queued if the server failed */
    save: async (
      vaultIdText: string,
      content: EntryContent,
      entryIdText?: string,
    ): Promise<Saved<string>> => {
      const saved = await write(vaultIdText, content, entryIdText, () => {});
      return saved.ok ? { ok: true, value: saved.value } : saved;
    },

    /**
     * The same from the entry's form, saved now or not at all: whatever the server did not take
     * (no answer, or a refusal) leaves the queue, and a change that waited before stays as it was.
     * The form keeps what was typed and says it is not saved, so it must not go out later with
     * another save (docs/plan.md, “Readable offline”: no queue offline; as the import does).
     * `from` is the version the form opened with (issue #321).
     */
    saveNow: (
      vaultIdText: string,
      content: EntryContent,
      entryIdText?: string,
      from?: EditBase,
    ) => {
      const before = current(vaultIdText)?.device.queue ?? [];
      const unsaved = (entryId: Uint8Array) =>
        update(vaultIdText, (s) => queuedAsBefore(s, before, [entryId]));
      return write(vaultIdText, content, entryIdText, unsaved, from);
    },

    /** The entry key the device holds for an entry, to share it (P-10) */
    keyOf: (vaultIdText: string, entryIdText: string): EntryKey | undefined => {
      const entryId = bytes(16).safeParse(entryIdText);
      if (!entryId.success) return undefined;
      return current(vaultIdText)?.device.known.get(idKey(entryId.data))?.key;
    },

    /**
     * The entry written anew under a new entry key, to revoke a share (P-10); gives that key and the
     * version, which the remaining shares are made again with. If it could not be stored, the queued
     * change drops its claim to a new key: the revoke is not done and is asked again as a whole,
     * never finished later by another save without making the other shares again.
     */
    rekey: async (vaultIdText: string, entryIdText: string): Promise<Saved<Rekeyed>> => {
      const entryId = bytes(16).safeParse(entryIdText);
      if (!entryId.success) return { ok: false, error: "unreachable" };
      const saved = await syncChange(vaultIdText, entryId.data, (d) => rekey(d, entryId.data));
      if (!saved.ok) {
        update(vaultIdText, (s) => withoutRekey(s, entryId.data));
        return saved;
      }
      const known = saved.value.known.get(idKey(entryId.data));
      return known?.key
        ? { ok: true, value: { key: known.key, version: known.version } }
        : { ok: false, error: "not-saved" };
    },
  };
};
