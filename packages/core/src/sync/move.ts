/**
 * Moving an entry to another vault (issue 176, P-09). It leaves as the next sync would write it,
 * and arrives as a new entry of the target vault with that content, out of the trash. Unlike a
 * change a dialog makes (`edit`), it keeps its change marks: what someone who left the old vault
 * could read is still to change (P-11).
 */
import { idKey } from "../membership/verify-log.ts";
import { markForChange } from "./change-marks.ts";
import type { EntryContent } from "./content.ts";
import type { Device, Exposure } from "./device.ts";

/**
 * The entry as it leaves its vault: a change that waits on the device, else what the device knows,
 * marked "to change" for everyone who left and could read the version it replaces, as the next
 * write in the old vault would mark it (contentFor in device.ts). Nothing for an entry the device
 * does not know, one that is gone, or one about to be.
 */
export const leaving = (
  device: Device,
  entryId: Uint8Array,
  exposures: readonly Exposure[],
): EntryContent | undefined => {
  const known = device.known.get(idKey(entryId));
  const queued = device.queue.find((op) => idKey(op.entryId) === idKey(entryId));
  if (!known || known.gone || queued?.gone) return undefined;
  const epoch = known.key?.epoch;
  return exposures
    .filter((exposed) => exposed.epochs.includes(epoch as number))
    .reduce(
      (content, exposed) => markForChange(content, exposed.account, exposed.at, known.content),
      queued?.content ?? known.content,
    );
};

/**
 * Queues the content as the next version of an entry that is only arriving, new or still in the
 * trash: a move with many files builds it up there, version by version, as the server takes only so
 * many files at a time that no entry names yet (P-29). Like moveIn it keeps the marks the content has.
 */
export const moveOn = (device: Device, entryId: Uint8Array, content: EntryContent): Device => {
  const known = device.known.get(idKey(entryId));
  if (known && known.content.trashedAt === undefined) return device;
  const base = known && { version: known.version, content: known.content };
  const others = device.queue.filter((op) => idKey(op.entryId) !== idKey(entryId));
  return { ...device, queue: [...others, { entryId, base, content }] };
};

/** Queues the arriving entry as a new entry of this vault, under an ID the vault does not have */
export const moveIn = (device: Device, entryId: Uint8Array, content: EntryContent): Device => {
  const taken =
    device.known.has(idKey(entryId)) ||
    device.queue.some((op) => idKey(op.entryId) === idKey(entryId));
  // Only as a new entry: an ID the vault knows is another entry's, or one that is gone
  if (taken) return device;
  const { trashedAt: _, ...arriving } = content;
  return { ...device, queue: [...device.queue, { entryId, base: undefined, content: arriving }] };
};
