/**
 * Moving entries to another vault, and several to the trash at once (issue 176, P-09). A move
 * seals the entry anew under the target vault's key, as a new entry with a new ID there, with all
 * its content: fields, earlier passwords, tags, favorite, change marks, a passkey's key. Only once
 * the target took it does a tombstone end it in the vault it came from. An entry's ID does not come
 * back after its tombstone, so a move never reuses one: an entry may move back later.
 */
import { bytes, type Device, encodeBytes, idKey, moveIn, purge, trash } from "@kennwort/core";
import { randomBytes } from "@kennwort/crypto";
import type { SaveError, SyncEntries, VaultState } from "./entry-store.ts";

/** pending: moved, but the tombstone in the old vault still waits on this device for its server */
export type Moved = { moved: { from: string; to: string }[]; pending: string[] };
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

export const entryMove = (
  syncEntries: SyncEntries,
  current: (vaultIdText: string) => VaultState | undefined,
  update: (vaultIdText: string, change: (state: VaultState) => VaultState) => void,
) => ({
  /** Moves the entries the vault has among these to another vault this account may edit in */
  moveEntries: async (
    fromIdText: string,
    entryIdTexts: readonly string[],
    toIdText: string,
  ): Promise<Saved<Moved>> => {
    const from = current(fromIdText);
    if (!from || !current(toIdText)) return { ok: false, error: "unreachable" };
    if (fromIdText === toIdText) return { ok: false, error: "not-saved" };
    // Before anything is written to the target: who may not delete here does not move from here
    if (from.vault.role === "read") return { ok: false, error: "read-only" };
    if (from.vault.log.rotationDue) return { ok: false, error: "rotation-due" };
    const moving = parsed(entryIdTexts).flatMap((entryId) => {
      const known = from.device.known.get(idKey(entryId));
      return known && !known.gone ? [{ entryId, to: randomBytes(16), content: known.content }] : [];
    });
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
    const removed = await syncEntries(
      fromIdText,
      arrived.map((m) => m.entryId),
      (device) => arrived.reduce((d: Device, m) => purge(d, m.entryId), device),
    );
    return {
      ok: true,
      value: {
        moved: arrived.map((m) => ({ from: encodeBytes(m.entryId), to: encodeBytes(m.to) })),
        pending: (removed.ok ? removed.value.unsaved : arrived.map((m) => m.entryId)).map(
          encodeBytes,
        ),
      },
    };
  },

  /** Moves the entries the vault has among these to its trash, in one sync */
  trashEntries: async (
    vaultIdText: string,
    entryIdTexts: readonly string[],
  ): Promise<Saved<{ done: string[]; left: string[] }>> => {
    const now = Math.floor(Date.now() / 1000);
    const state = current(vaultIdText);
    const ids = parsed(entryIdTexts).filter((id) => {
      const known = state?.device.known.get(idKey(id));
      return known !== undefined && !known.gone && known.content.trashedAt === undefined;
    });
    const synced = await syncEntries(vaultIdText, ids, (device) =>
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
