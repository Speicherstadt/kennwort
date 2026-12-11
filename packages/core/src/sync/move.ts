/**
 * An entry that arrives from another vault (issue 176, P-09): queued as a new entry of this vault
 * with the content it had there, out of the trash. Unlike a change a dialog makes (`edit`), it
 * keeps its change marks: what someone who left the old vault could read is still to change (P-11).
 */
import { idKey } from "../membership/verify-log.ts";
import type { EntryContent } from "./content.ts";
import type { Device } from "./device.ts";

export const moveIn = (device: Device, entryId: Uint8Array, content: EntryContent): Device => {
  const taken =
    device.known.has(idKey(entryId)) ||
    device.queue.some((op) => idKey(op.entryId) === idKey(entryId));
  // Only as a new entry: an ID the vault knows is another entry's, or one that is gone
  if (taken) return device;
  const { trashedAt: _, ...arriving } = content;
  return { ...device, queue: [...device.queue, { entryId, base: undefined, content: arriving }] };
};
