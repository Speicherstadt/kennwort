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
import { edit, emptyDevice, pull, type SyncContext, sync } from "../sync/device.ts";
import { memoryServer } from "../sync/memory-server.ts";
import { type EntryRecord, sealRecord } from "../sync/record.ts";
import { restoreRefused, writtenByReaders } from "../sync/resave.ts";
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
  sandra,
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
const unknown = { content: undefined, refused: ["newer-log"] };

describe("a version signed without the right to edit", () => {
  const promoted = withRole(logEntries, max, "edit");

  it("does not count after its author became an editor", async () => {
    expect(await pulled(sealedBy(max, headOf(logEntries)), promoted)).toEqual(refused);
  });

  it("does not count either when it names no log state, or one the log does not have", async () => {
    expect(await pulled(sealedBy(max, new Uint8Array()), promoted)).toEqual(unknown);
    expect(await pulled(sealedBy(max, new Uint8Array(32).fill(7)), promoted)).toEqual(unknown);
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
});

describe("a version from someone who held the key without being a member", () => {
  it("does not count after they were added as an editor: a share gives its recipient the entry key", async () => {
    const added = [...logEntries, entry(3, logEntries.at(-1), sandra, "edit")];
    expect(await pulled(sealedBy(sandra, headOf(logEntries)), added)).toEqual(refused);
    expect(await pulled(sealedBy(sandra, headOf(added)), added)).toEqual(taken);
  });
});

describe("an honest version that names a log state this device has not loaded yet", () => {
  const promoted = withRole(logEntries, max, "edit");
  const newer = withRole(promoted, anna, "read");
  const first = sealedBy(max, headOf(promoted));
  const second = sealRecord(
    { id: max.id, edSecretKey: max.ed.secretKey },
    contextFor(max).ring,
    entryId,
    2,
    withField(bank, "password", "Max-neu"),
    headOf(newer),
  );
  const under = (entries: LogEntry[]): SyncContext => ({
    ...contextFor(jonas),
    log: checked(entries),
    lastSeen: headOf(entries),
  });
  /** What a device with the whole log reads in the end */
  const read = async (server: ReturnType<typeof memoryServer>) => {
    const { device } = await pull(emptyDevice(), server, under(newer));
    return device.known.get(idKey(entryId))?.content;
  };

  it("is not taken for a reader's, and counts once the log is there", async () => {
    expect(await pulled(second, promoted)).toEqual(unknown);
    expect((await pulled(second, newer)).refused).toEqual([]);
  });

  it("is not written over by a change made meanwhile: that stays queued", async () => {
    const server = memoryServer();
    server.push(first);
    const { device } = await pull(emptyDevice(), server, under(promoted));
    server.push(second);
    const synced = await sync(
      edit(device, entryId, { ...slipped, favorite: true }),
      server,
      under(promoted),
    );
    expect(synced.device.queue).toHaveLength(1);
    expect(await read(server)).toEqual(withField(bank, "password", "Max-neu"));
  });

  it("is not written over either while the log here still names its author a reader, or no member", async () => {
    const added = [...logEntries, entry(3, logEntries.at(-1), sandra, "edit")];
    for (const [author, log] of [
      [max, withRole(logEntries, max, "edit")],
      [sandra, added],
    ] as const) {
      const server = memoryServer();
      server.push(sealedBy(anna, headOf(logEntries)));
      const { device } = await pull(emptyDevice(), server, under(logEntries));
      server.push(
        sealRecord(
          { id: author.id, edSecretKey: author.ed.secretKey },
          contextFor(author).ring,
          entryId,
          2,
          withField(bank, "password", "Max-neu"),
          headOf(log),
        ),
      );
      const synced = await sync(
        edit(device, entryId, { ...slipped, favorite: true }),
        server,
        under(logEntries),
      );
      expect(synced.refused.map((r) => r.error)).toContain("newer-log");
      expect(synced.device.queue).toHaveLength(1);
      expect(server.pull()[0]?.version).toBe(2);
      const fresh = await pull(emptyDevice(), server, under(log));
      expect(fresh.device.known.get(idKey(entryId))?.content).toEqual(
        withField(bank, "password", "Max-neu"),
      );
    }
  });

  it("is not replaced by an older one when a manager's client catches up", async () => {
    const server = memoryServer();
    server.push(first);
    server.push(second);
    const { device } = await pull(emptyDevice(), server, under(promoted));
    expect(writtenByReaders([second], under(promoted))).toEqual([]);
    await sync(restoreRefused(device, [[first, second]], under(promoted)), server, under(promoted));
    expect(await read(server)).toEqual(withField(bank, "password", "Max-neu"));
  });
});
