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
 * is in both; nothing waits on the device to delete it later, the person was told. gone: someone else,
 * or another device, moved it or deleted it for good meanwhile, so it was not moved and the copy is
 * taken back from the target. goneKept: moved, and the old entry is gone, but the copy could not be
 * taken back, or the tombstone may be this device's own, and then the copy is the only one left.
 * filesLeft: why an entry of notMoved could not take its files along, and what of it may still lie in
 * the target
 */
export type Moved = {
  moved: { from: string; to: string }[];
  notMoved: string[];
  notDeleted: string[];
  gone: string[];
  goneKept: string[];
  filesLeft?: FilesLeft[];
};
type Synced = Extract<Awaited<ReturnType<SyncEntries>>, { ok: true }>["value"];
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

type StoreAccess = {
  syncEntries: SyncEntries;
  current: (vaultIdText: string) => VaultState | undefined;
  update: (vaultIdText: string, change: (state: VaultState) => VaultState) => void;
  pullNow: (state: VaultState) => Promise<Pulled | undefined>;
};

/**
 * Writes `change` for these entries in one sync. What the server did not take, or all of them when
 * it did not answer, leaves the queue as it was before: the person hears it was not done and may
 * leave it at that, so no later write of the vault sends it (as entry-trash.ts does for one entry)
 */
const writeNow = async (
  { syncEntries, current, update }: StoreAccess,
  vaultIdText: string,
  entryIds: readonly Uint8Array[],
  change: (device: Device) => Device,
): Promise<Saved<Synced>> => {
  const before = current(vaultIdText)?.device.queue ?? [];
  const synced = await syncEntries(vaultIdText, entryIds, change);
  const unsaved = synced.ok ? synced.value.unsaved : entryIds;
  update(vaultIdText, (state) => queuedAsBefore(state, before, unsaved));
  return synced;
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

/** How the entry in the old vault ended; foreign and unsure: under a tombstone found, not written */
type Ending = "ended" | "kept" | "foreign" | "unsure";
type Arrived = { entryId: Uint8Array; to: Uint8Array };

const isGone = (device: Device | undefined, entryId: Uint8Array) =>
  device?.known.get(idKey(entryId))?.gone === true;

/**
 * Tombstones in the old vault, each for the very version that moved: what someone wrote to an entry
 * since stays there, and so does a change that waits here. Says how each ended. A tombstone found
 * there before this device sent its own is someone else's, or another device's. One found after a
 * push the server did not confirm may be its own: the copy in the target may then be all that is left.
 */
const endOld = async (deps: StoreAccess, fromIdText: string, moved: readonly MovingEntry[]) => {
  const already = deps.current(fromIdText);
  const due = moved.filter(
    (one) =>
      already?.device.known.get(idKey(one.entryId))?.version === one.version &&
      queuedFor(already, one.entryId) === one.queued,
  );
  const ids = due.map((one) => one.entryId);
  const removed = await writeNow(deps, fromIdText, ids, (device) =>
    due.reduce((d, one) => purgeVersion(d, one.entryId, one.version), device),
  );
  const unsaved = new Set((removed.ok ? removed.value.unsaved : ids).map(idKey));
  const sent = new Set(ids.map(idKey));
  const settled = new Map(
    (removed.ok ? removed.value.settled : []).map((one) => [idKey(one.entryId), one]),
  );
  return (entryId: Uint8Array): Ending => {
    const key = idKey(entryId);
    if (isGone(already?.device, entryId)) return "foreign";
    if (!removed.ok || unsaved.has(key) || !sent.has(key)) return "kept";
    const found = settled.get(key);
    if (!found) return "ended";
    // Settled and not gone: someone wrote to it meanwhile, so it stays
    if (!isGone(removed.value.device, entryId)) return "kept";
    return found.tried ? "unsure" : "foreign";
  };
};

/**
 * Deletes the copies this device just wrote to the target, each only while nobody else wrote to it.
 * Gives those that may still be there.
 */
const takeBack = async (
  deps: StoreAccess,
  toIdText: string,
  copies: readonly Arrived[],
  versionOf: (to: Uint8Array) => number,
) => {
  if (copies.length === 0) return [];
  const ids = copies.map((copy) => copy.to);
  const synced = await writeNow(deps, toIdText, ids, (device) =>
    ids.reduce((d, id) => purgeVersion(d, id, versionOf(id)), device),
  );
  return copies.filter((copy) => !synced.ok || !isGone(synced.value.device, copy.to));
};

/** Ends the entries that arrived in their old vault; what was gone there leaves the target again */
const endArrived = async (
  deps: StoreAccess,
  fromIdText: string,
  toIdText: string,
  arrived: readonly MovingEntry[],
  versionOf: (to: Uint8Array) => number,
): Promise<Omit<Moved, "notMoved">> => {
  const ending = await endOld(deps, fromIdText, arrived);
  const by = Object.groupBy(arrived, (one) => ending(one.entryId));
  const { kept = [], foreign = [], unsure = [] } = by;
  const left = await takeBack(deps, toIdText, foreign, versionOf);
  const gone = foreign.filter((one) => !left.includes(one));
  const olds = (all: readonly Arrived[]) => all.map((one) => encodeBytes(one.entryId));
  return {
    moved: arrived
      .filter((one) => !gone.includes(one))
      .map((one) => ({ from: encodeBytes(one.entryId), to: encodeBytes(one.to) })),
    notDeleted: olds(kept),
    gone: olds(gone),
    goneKept: olds([...unsure, ...left]),
  };
};

/** Moves entries with files one after the other, each ended in its old vault once it arrived */
const moveHolding = async (
  deps: StoreAccess,
  files: FileCarrier | undefined,
  fromIdText: string,
  toIdText: string,
  entryIds: readonly Uint8Array[],
) => {
  const now = (entryId: Uint8Array) => deps.current(fromIdText)?.device.known.get(idKey(entryId));
  const end = async (entry: MovingEntry) => {
    const ending = (await endOld(deps, fromIdText, [entry]))(entry.entryId);
    if (ending === "foreign") return "gone";
    if (ending !== "kept") return ending;
    const known = now(entry.entryId);
    if (!known || known.version === entry.version) return "open";
    // A tombstone heard of after ours was sent may be ours. Any other checked version above the
    // moved one: ours came too late and never will count
    return known.gone ? "unsure" : "changed";
  };
  const arrive = async (entry: MovingEntry | undefined): Promise<Arrival> => {
    if (!entry) return { error: "changed" };
    // Without a way to take the files along the entry stays: its tombstone would delete them
    if (!files) return { error: "not-saved" };
    const loaded = await import("./move-files.ts").catch(() => undefined);
    if (!loaded) return { error: "unreachable" };
    return loaded.moveWithFiles({ ...deps, end }, files, fromIdText, toIdText, entry);
  };
  const moved: Moved["moved"] = [];
  const [notDeleted, gone, goneKept]: [string[], string[], string[]] = [[], [], []];
  const filesLeft: FilesLeft[] = [];
  for (const entryId of entryIds) {
    // As it is by now: the files of the entries before it may have taken minutes
    const from = deps.current(fromIdText);
    const entry = from && leavingNow(from, entryId);
    const arrival: Arrival = !entry && now(entryId)?.gone ? { error: "gone" } : await arrive(entry);
    const id = encodeBytes(entryId);
    if (typeof arrival !== "object") {
      if (entry) moved.push({ from: id, to: encodeBytes(entry.to) });
      if (arrival === "open") notDeleted.push(id);
      if (arrival === "unsure") goneKept.push(id);
    } else if (arrival.error === "gone" && !arrival.copy) gone.push(id);
    else filesLeft.push({ id, ...arrival });
  }
  return { moved, notDeleted, gone, goneKept, filesLeft };
};

export const entryMove = (deps: StoreAccess) => ({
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
    // The version the target took: above it someone else wrote, and the copy is no longer only ours
    const versionOf = (to: Uint8Array) => added.value.device.known.get(idKey(to))?.version ?? 0;
    const ended = await endArrived(deps, fromIdText, toIdText, arrived, versionOf);
    const held = holding.map((m) => m.entryId);
    const { filesLeft, ...withFiles } = await moveHolding(deps, files, fromIdText, toIdText, held);
    const notMoved = moving.filter((m) => left.has(idKey(m.to))).map((m) => encodeBytes(m.entryId));
    return {
      ok: true,
      value: {
        moved: [...ended.moved, ...withFiles.moved],
        notMoved: [...notMoved, ...filesLeft.map((one) => one.id)],
        notDeleted: [...ended.notDeleted, ...withFiles.notDeleted],
        gone: [...ended.gone, ...withFiles.gone],
        goneKept: [...ended.goneKept, ...withFiles.goneKept],
        ...(filesLeft.length > 0 && { filesLeft }),
      },
    };
  },

  /** Moves the entries the vault has among these to its trash, in one sync */
  trashEntries: async (
    vaultIdText: string,
    entryIdTexts: readonly string[],
  ): Promise<Saved<{ done: string[]; left: string[] }>> => {
    const now = Math.floor(Date.now() / 1000);
    const state = deps.current(vaultIdText);
    const ids = parsed(entryIdTexts).filter((id) => {
      const known = state?.device.known.get(idKey(id));
      return known !== undefined && !known.gone && known.content.trashedAt === undefined;
    });
    const synced = await writeNow(deps, vaultIdText, ids, (device) =>
      ids.reduce((d, id) => trash(d, id, now), device),
    );
    if (!synced.ok) return synced;
    const left = new Set(synced.value.unsaved.map(idKey));
    return {
      ok: true,
      value: {
        done: ids.filter((id) => !left.has(idKey(id))).map(encodeBytes),
        left: synced.value.unsaved.map(encodeBytes),
      },
    };
  },
});
