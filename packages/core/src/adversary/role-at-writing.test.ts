/**
 * What a member signs while only reading must not count later, when it may edit (P-09): Max holds the
 * vault key, signs a version, and a server playing along keeps it back until Jonas makes Max an
 * editor. The log state an author knew is signed with every record, and Max cannot name one he had
 * not seen yet; so a version counts only if its author could edit in that state too (E-05, E-13).
 */
import { describe, expect, it } from "vitest";
import { entryHash, type LogEntry } from "../membership/log-entry.ts";
import { changeAccess, removeMember } from "../membership/vault-ops.ts";
import { idKey, type LogState, verifyLog } from "../membership/verify-log.ts";
import { emptyDevice, pull, type SyncContext } from "../sync/device.ts";
import { memoryServer } from "../sync/memory-server.ts";
import { type EntryRecord, sealRecord } from "../sync/record.ts";
import {
  anna,
  bank,
  contextFor,
  entry,
  id,
  jonas,
  logEntries,
  max,
  type Person,
  trust,
  vaultId,
  withField,
} from "../sync/test/fixtures.ts";
import { lyingServer } from "./lying-server.ts";

const signer = { accountId: jonas.id, edSecretKey: jonas.ed.secretKey };
const entryId = id(0xe1);
const slipped = withField(bank, "password", "Max-war-hier");

const checked = (entries: LogEntry[]): LogState => {
  const state = verifyLog(vaultId, entries, trust);
  if (!state.ok) throw new Error(state.error);
  return state.value;
};
const withRole = (entries: LogEntry[], person: Person, role: "read" | "edit") => [
  ...entries,
  changeAccess(
    signer,
    checked(entries),
    vaultId,
    person.id,
    { role, validUntil: 0 },
    1_800_000_010 + entries.length,
  ),
];
/** Anna leaves and is added again as an editor before a rotation: the vault key stayed the same */
const left = [
  ...logEntries,
  removeMember(signer, checked(logEntries), vaultId, anna.id, 1_800_000_003),
];
const back = [...left, entry(4, left.at(-1), anna, "edit")];
const headOf = (entries: LogEntry[]) => entryHash(entries.at(-1) as LogEntry);

const sealedBy = (author: Person, lastSeen: Uint8Array, version = 1) =>
  sealRecord(
    { id: author.id, edSecretKey: author.ed.secretKey },
    contextFor(author).ring,
    entryId,
    version,
    slipped,
    lastSeen,
  );

/** What a new device of Jonas's takes from a server that hands out this record under this log */
const pulled = async (record: EntryRecord, entries: LogEntry[]) => {
  const ctx: SyncContext = {
    ...contextFor(jonas),
    log: checked(entries),
    lastSeen: headOf(entries),
  };
  const server = lyingServer(memoryServer(), { pull: () => [record] });
  const { device, refused } = await pull(emptyDevice(), server, ctx);
  return {
    content: device.known.get(idKey(entryId))?.content,
    refused: refused.map((r) => r.error),
  };
};
const taken = { content: slipped, refused: [] };
const refused = { content: undefined, refused: ["not-editor"] };

describe("a version signed without the right to edit", () => {
  const promoted = withRole(logEntries, max, "edit");

  it("does not count after its author became an editor", async () => {
    expect(await pulled(sealedBy(max, headOf(logEntries)), promoted)).toEqual(refused);
  });

  it("does not count either when it names no log state, or one the log does not have", async () => {
    expect(await pulled(sealedBy(max, new Uint8Array()), promoted)).toEqual(refused);
    expect(await pulled(sealedBy(max, new Uint8Array(32).fill(7)), promoted)).toEqual(refused);
  });

  it("does not count from the time as a reader between two times as an editor", async () => {
    const demoted = withRole(logEntries, anna, "read");
    const again = withRole(demoted, anna, "edit");
    expect(await pulled(sealedBy(anna, headOf(demoted)), again)).toEqual(refused);
  });
});

describe("a version signed after leaving", () => {
  it("does not count after its author came back as an editor", async () => {
    expect(await pulled(sealedBy(anna, headOf(left)), back)).toEqual(refused);
  });
});

describe("a version signed with the right to edit", () => {
  it("counts when its author wrote it after becoming an editor", async () => {
    const promoted = withRole(logEntries, max, "edit");
    expect(await pulled(sealedBy(max, headOf(promoted)), promoted)).toEqual(taken);
    // Later log entries change nothing about it
    const later = withRole(promoted, anna, "read");
    expect(await pulled(sealedBy(max, headOf(promoted)), later)).toEqual(taken);
  });

  it("counts again from an earlier time as an editor, so nothing becomes unreadable", async () => {
    const again = withRole(withRole(logEntries, anna, "read"), anna, "edit");
    expect(await pulled(sealedBy(anna, headOf(logEntries)), again)).toEqual(taken);
  });

  it("counts whatever log state it names while its author could always edit", async () => {
    expect(await pulled(sealedBy(anna, new Uint8Array()), logEntries)).toEqual(taken);
  });
});
