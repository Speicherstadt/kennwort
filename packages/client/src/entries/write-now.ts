/**
 * Writing entries now or not at all (docs/plan.md, “Readable offline”: no changes offline, and no
 * queue either). Every write of a person goes through here: what the server did not take leaves the
 * device's queue with the end of the write (device-merge.ts), so nobody is told that it failed while
 * it goes out later with another save.
 */
import { type Device, idKey, type PushRefusal } from "@kennwort/core";
import type { SaveError, Sending, SyncDevice, VaultState } from "./entry-store.ts";

/**
 * Writes a change to several entries in one sync; gives the device, the entries the server did not
 * take, those whose change ended without a write of this device and the limit of the server that
 * kept one of them out, if any (#181)
 */
export type WriteNow = (
  vaultIdText: string,
  entryIds: readonly Uint8Array[],
  change: (device: Device) => Device,
  sending?: Sending,
) => Promise<
  | {
      ok: true;
      value: {
        device: Device;
        unsaved: Uint8Array[];
        settled: readonly Uint8Array[];
        limit?: PushRefusal;
      };
    }
  | { ok: false; error: SaveError }
>;
/** The same for one entry; gives the device as the sync left it */
export type WriteEntry = (
  vaultIdText: string,
  entryId: Uint8Array,
  change: (device: Device) => Device,
  sending?: Sending,
) => Promise<{ ok: true; value: Device } | { ok: false; error: SaveError }>;

/**
 * The device whose changes on their way claim no new entry key any more (P-10): another write made
 * on top of one takes over what it changes, never the claim. Only the revoke itself finishes that,
 * since it makes the other shares again.
 */
const withoutRekey = (device: Device, ids: ReadonlySet<string>): Device =>
  device.queue.some((op) => op.rekey && ids.has(idKey(op.entryId)))
    ? {
        ...device,
        queue: device.queue.map((op) => {
          if (!ids.has(idKey(op.entryId))) return op;
          const { rekey: _, ...rest } = op;
          return rest;
        }),
      }
    : device;

/** Refused in a vault nobody may write in now */
export const writesNow = (deps: {
  current: (vaultIdText: string) => VaultState | undefined;
  /** Whether the vaults were loaded, so their records can be checked */
  ready: () => boolean;
  syncDevice: SyncDevice;
}) => {
  const writeNow: WriteNow = async (vaultIdText, entryIds, change, sending) => {
    const state = deps.current(vaultIdText);
    if (!state || !deps.ready()) return { ok: false, error: "unreachable" };
    if (state.vault.role === "read") return { ok: false, error: "read-only" };
    // Whoever left still holds the current key until a manager rotates it
    if (state.vault.log.rotationDue) return { ok: false, error: "rotation-due" };
    const only = new Set(entryIds.map(idKey));
    const changed = (device: Device) => change(withoutRekey(device, only));
    const done = await deps.syncDevice(state, changed, { sending, only });
    if (typeof done === "string") return { ok: false, error: done };
    const { device, limit, settled = [] } = done.synced;
    const refused = new Set(device.queue.map((op) => idKey(op.entryId)));
    const unsaved = entryIds.filter((id) => refused.has(idKey(id)));
    return { ok: true, value: { device, unsaved, settled, ...(limit ? { limit } : {}) } };
  };

  const writeEntry: WriteEntry = async (vaultIdText, entryId, change, sending) => {
    const done = await writeNow(vaultIdText, [entryId], change, sending);
    if (!done.ok) return done;
    const { device, unsaved, limit } = done.value;
    return unsaved.length > 0
      ? { ok: false, error: limit ?? "not-saved" }
      : { ok: true, value: device };
  };
  return { writeNow, writeEntry };
};
