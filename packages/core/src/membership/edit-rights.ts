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
 * Whether the account could edit in the log state it named when it signed. An account that could
 * edit ever since it joined needs no such state: it never held the vault key without that right.
 */
export const couldEditAt = (
  { seqOf, changes }: EditRights,
  accountId: Uint8Array,
  lastSeen: Uint8Array,
): boolean => {
  const own = changes.get(hex(accountId)) ?? [];
  if (own.every(({ mayEdit }) => mayEdit)) return own.length > 0;
  const seen = seqOf.get(hex(lastSeen));
  return seen !== undefined && own.findLast(({ seq }) => seq <= seen)?.mayEdit === true;
};
