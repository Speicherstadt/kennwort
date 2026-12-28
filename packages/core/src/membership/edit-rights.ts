/**
 * Who could edit in which state of a vault's log (P-09). The role as the log stands now is not
 * enough for a record: a reader holds the vault key too, could sign a version and have a server
 * keep it back until they may edit. Every record names the log state its author knew, under the
 * signature, and nobody can name a state before it exists.
 */
import { entryHash, type LogEntry } from "./log-entry.ts";

export type EditRights = {
  /** Where each state is in the log, by its hash (hex) */
  seqOf: ReadonlyMap<string, number>;
  /** From which entry on each account could edit or no longer, oldest first, by account ID (hex) */
  changes: ReadonlyMap<string, readonly { seq: number; mayEdit: boolean }[]>;
};

const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

const changesRole = ({ action }: LogEntry) =>
  action === "create" || action === "add" || action === "role" || action === "remove";

/** The rights over the whole of a log; only for entries whose chain and signatures are checked */
export const editRightsOf = (entries: readonly LogEntry[]): EditRights => ({
  seqOf: new Map(entries.map((entry) => [hex(entryHash(entry)), entry.seq])),
  changes: Map.groupBy(
    entries.filter(changesRole).map(({ seq, accountId, action, role }) => ({
      account: hex(accountId),
      seq,
      mayEdit: action !== "remove" && (role === "edit" || role === "manage"),
    })),
    ({ account }) => account,
  ),
});

/**
 * Whether the account could edit in the log state it named when it signed; undefined if this log
 * does not have that state: it is a newer one this device has not loaded yet, or an invented one
 */
export const couldEditAt = (
  { seqOf, changes }: EditRights,
  accountId: Uint8Array,
  lastSeen: Uint8Array,
): boolean | undefined => {
  const seen = seqOf.get(hex(lastSeen));
  if (seen === undefined) return undefined;
  return changes.get(hex(accountId))?.findLast(({ seq }) => seq <= seen)?.mayEdit === true;
};
