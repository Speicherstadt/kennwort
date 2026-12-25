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
  purge,
  trash,
} from "@kennwort/core";
import { randomBytes } from "@kennwort/crypto";
import { queuedAsBefore } from "./entry-import.ts";
import type { SaveError, SyncEntries, VaultState } from "./entry-store.ts";
import type { FileCarrier, FileMoveError, MovingEntry } from "./move-files.ts";

/**
 * moved: in the target now, from the old ID to the new. notMoved: not taken by the target, still
 * only where it was. notDeleted: moved, but the old vault did not take the tombstone, so the entry
 * is in both; nothing waits on the device to delete it later, the person was told. filesLeft: why an
 * entry of notMoved could not take its files along
 */
export type Moved = {
  moved: { from: string; to: string }[];
  notMoved: string[];
  notDeleted: string[];
  filesLeft?: { id: string; error: FileMoveError }[];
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

/** Moves entries with files one after the other, each ended in its old vault once it arrived */
const moveWithFiles = async (
  deps: MoveDeps,
  files: FileCarrier | undefined,
  fromIdText: string,
  toIdText: string,
  entries: readonly MovingEntry[],
) => {
  // Without a way to take the files along the entry stays: its tombstone would delete them
  const arrive = async (entry: MovingEntry): Promise<FileMoveError | undefined> => {
    if (!files) return "not-saved";
    const loaded = await import("./move-files.ts").catch(() => undefined);
    if (!loaded) return "unreachable";
    return loaded.arriveWithFiles(deps, files, fromIdText, toIdText, entry);
  };
  const arrived: MovingEntry[] = [];
  const kept: Uint8Array[] = [];
  const left: { id: string; error: FileMoveError }[] = [];
  for (const entry of entries) {
    const error = await arrive(entry);
    if (error) {
      left.push({ id: encodeBytes(entry.entryId), error });
      continue;
    }
    arrived.push(entry);
    kept.push(...(await endEntries(deps, fromIdText, [entry.entryId])));
  }
  return { arrived, kept, left };
};

/** Tombstones in the old vault; gives the entries it did not take one for */
const endEntries = async (
  { syncEntries, current, update }: MoveDeps,
  fromIdText: string,
  ended: readonly Uint8Array[],
) => {
  const removed = await writeNow(syncEntries, current, update, fromIdText, ended, (device) =>
    ended.reduce(purge, device),
  );
  return removed.ok ? removed.value : ended;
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
    const exposures = pastExposures(from.vault.entries);
    const found = parsed(entryIdTexts).flatMap((entryId) => {
      const content = leaving(from.device, entryId, exposures);
      return content ? [{ entryId, to: randomBytes(16), content }] : [];
    });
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
    const kept = await endEntries(
      deps,
      fromIdText,
      arrived.map((m) => m.entryId),
    );
    const withFiles = await moveWithFiles(deps, files, fromIdText, toIdText, holding);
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
