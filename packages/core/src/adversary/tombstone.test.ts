/**
 * Deleting entries against a server that lies (docs/sicherheitsdesign.md, P-09, E-13, E-15): it
 * withholds a tombstone, plays a deleted entry back, or makes up a tombstone of its own. The client
 * must refuse each and say why.
 */
import { sign } from "@kennwort/crypto";
import { describe, expect, it } from "vitest";
import { idKey } from "../membership/verify-log.ts";
import { type Device, edit, emptyDevice, pull, type Refused, sync } from "../sync/device.ts";
import { memoryServer } from "../sync/memory-server.ts";
import { type EntryRecord, isTombstone, sealRecord, sealTombstone } from "../sync/record.ts";
import {
  anna,
  bank,
  contextFor,
  id,
  jonas,
  max,
  person,
  withField,
} from "../sync/test/fixtures.ts";
import { purge, trash } from "../sync/trash.ts";
import { lyingServer } from "./lying-server.ts";

const e1 = id(0xe1);
const e2 = id(0xe2);
const T = 1_800_000_150;
const mallory = person(0x66);
const errors = (refused: Refused[]) => refused.map((r) => r.error);
const knownOf = (device: Device, entryId = e1) => device.known.get(idKey(entryId));
const isE1 = (record: EntryRecord) => idKey(record.entryId) === idKey(e1);

/**
 * Jonas saved two entries and Anna's laptop pulled them; then Jonas moved the first to the trash
 * and deleted it for good. `before` is the first entry as the server held it before the trash.
 */
const deleted = async () => {
  const server = memoryServer();
  let phone = edit(edit(emptyDevice(), e1, bank), e2, withField(bank, "password", "Zweites-2026!"));
  phone = (await sync(phone, server, contextFor(jonas))).device;
  const laptop = (await pull(emptyDevice(), server, contextFor(anna))).device;
  const before = server.pull().find(isE1) as EntryRecord;
  phone = (await sync(trash(phone, e1, T), server, contextFor(jonas))).device;
  const inTrash = server.pull().find(isE1) as EntryRecord;
  phone = (await sync(purge(phone, e1), server, contextFor(jonas))).device;
  return { server, phone, laptop, before, inTrash };
};

describe("E-15 the server withholds a tombstone", () => {
  it("reports the entry as missing when the server just stops serving it", async () => {
    const { server, laptop } = await deleted();
    const hiding = lyingServer(server, { pull: (records) => records.filter((r) => !isE1(r)) });
    const result = await pull(laptop, hiding, contextFor(anna));
    expect(errors(result.refused)).toEqual(["missing"]);
    // not gone for this device: nobody who may edit told it so
    expect(knownOf(result.device)).toMatchObject({ version: 1, content: bank });
    expect(knownOf(result.device)?.gone).toBeUndefined();
  });

  it("reports the tombstone as missing once the device has seen it and the server drops it", async () => {
    const { server, laptop } = await deleted();
    const seen = (await pull(laptop, server, contextFor(anna))).device;
    expect(knownOf(seen)?.gone).toBe(true);
    const hiding = lyingServer(server, { pull: (records) => records.filter((r) => !isE1(r)) });
    const result = await pull(seen, hiding, contextFor(anna));
    expect(errors(result.refused)).toEqual(["missing"]);
    expect(knownOf(result.device)).toMatchObject({ version: 3, gone: true });
  });
});

describe("E-13 the server plays a deleted entry back", () => {
  it("reports the entry from before the deletion as a rollback and keeps it gone", async () => {
    const { server, laptop, before, inTrash } = await deleted();
    const seen = (await pull(laptop, server, contextFor(anna))).device;
    for (const old of [before, inTrash]) {
      const replaying = lyingServer(server, {
        pull: (records) => records.map((r) => (isE1(r) ? old : r)),
      });
      const result = await pull(seen, replaying, contextFor(anna));
      expect(errors(result.refused)).toEqual(["rollback"]);
      expect(knownOf(result.device)).toMatchObject({ version: 3, gone: true });
    }
  });

  it("refuses an entry above a tombstone, even one an editor signed: what is gone stays gone", async () => {
    const { server, laptop } = await deleted();
    const seen = (await pull(laptop, server, contextFor(anna))).device;
    const ctx = contextFor(jonas);
    const back = sealRecord(ctx.author, ctx.ring, e1, 4, bank, ctx.lastSeen);
    const reviving = lyingServer(server, {
      pull: (records) => records.map((r) => (isE1(r) ? back : r)),
    });
    const result = await pull(seen, reviving, contextFor(anna));
    expect(errors(result.refused)).toEqual(["deleted"]);
    expect(knownOf(result.device)).toMatchObject({ version: 3, gone: true });
  });

  it("does not let a write of this device bring the entry back when the server asks for it", async () => {
    const { server, laptop } = await deleted();
    const seen = (await pull(laptop, server, contextFor(anna))).device;
    const pushed: EntryRecord[] = [];
    // The server hides the tombstone and would take anything
    const greedy = lyingServer(server, {
      pull: (records) => records.filter((r) => !isE1(r)),
      push: (record) => {
        pushed.push(record);
        return { ok: true };
      },
    });
    const queued = edit(seen, e1, bank);
    expect(queued).toBe(seen);
    await sync(queued, greedy, contextFor(anna));
    expect(pushed).toEqual([]);
  });
});

describe("a tombstone the server made up", () => {
  /** Anna's laptop pulls from a server that shows this record for the first entry */
  const annaSees = async (forge: (current: EntryRecord, tombstone: EntryRecord) => EntryRecord) => {
    const server = memoryServer();
    await sync(edit(emptyDevice(), e1, bank), server, contextFor(jonas));
    const laptop = (await pull(emptyDevice(), server, contextFor(anna))).device;
    const ctx = contextFor(jonas);
    const tombstone = sealTombstone(ctx.author, ctx.ring, e1, 2, ctx.lastSeen);
    const lying = lyingServer(server, {
      pull: (records) => records.map((r) => forge(r, tombstone)),
    });
    const result = await pull(laptop, lying, contextFor(anna));
    // Whatever the server shows, the entry stays as the device knew it
    expect(knownOf(result.device)).toMatchObject({ version: 1, content: bank });
    expect(knownOf(result.device)?.gone).toBeUndefined();
    return errors(result.refused);
  };
  const by = (p: typeof jonas, version = 2) => {
    const ctx = contextFor(p);
    return sealTombstone(ctx.author, ctx.ring, e1, version, ctx.lastSeen);
  };

  it("takes the tombstone an editor signed (the control)", async () => {
    const server = memoryServer();
    await sync(edit(emptyDevice(), e1, bank), server, contextFor(jonas));
    const laptop = (await pull(emptyDevice(), server, contextFor(anna))).device;
    const lying = lyingServer(server, { pull: () => [by(jonas)] });
    const result = await pull(laptop, lying, contextFor(anna));
    expect(result.refused).toEqual([]);
    expect(knownOf(result.device)?.gone).toBe(true);
  });

  it("refuses a record whose key and content the server emptied", async () => {
    expect(
      await annaSees((r) => ({
        ...r,
        version: 2,
        entryKey: new Uint8Array(),
        content: new Uint8Array(),
      })),
    ).toEqual(["bad-signature"]);
    expect(
      await annaSees((r) => ({ ...r, entryKey: new Uint8Array(), content: new Uint8Array() })),
    ).toEqual([]);
  });

  it("refuses a record with only its key or only its content emptied", async () => {
    expect(await annaSees((r) => ({ ...r, version: 2, content: new Uint8Array() }))).toEqual([
      "bad-signature",
    ]);
    expect(await annaSees((r) => ({ ...r, version: 2, entryKey: new Uint8Array() }))).toEqual([
      "bad-signature",
    ]);
  });

  it("refuses a tombstone of someone who may only read, or of a stranger", async () => {
    expect(await annaSees(() => by(max))).toEqual(["not-editor"]);
    expect(await annaSees(() => by(mallory))).toEqual(["uncertified-author"]);
  });

  it("refuses a real tombstone moved to another entry, another version or another vault", async () => {
    const other = sealTombstone(
      contextFor(jonas).author,
      contextFor(jonas).ring,
      e2,
      2,
      new Uint8Array(),
    );
    expect(await annaSees(() => ({ ...other, entryId: e1 }))).toEqual(["bad-signature"]);
    expect(await annaSees((_, t) => ({ ...t, version: 5 }))).toEqual(["bad-signature"]);
    const elsewhere = sealTombstone(
      contextFor(jonas).author,
      { ...contextFor(jonas).ring, vaultId: id(0xb1) },
      e1,
      2,
      new Uint8Array(),
    );
    expect(await annaSees(() => elsewhere)).toEqual(["wrong-vault"]);
    expect(
      await annaSees(() => ({ ...elsewhere, vaultId: contextFor(jonas).ring.vaultId })),
    ).toEqual(["bad-signature"]);
  });

  it("refuses a tombstone signed under another purpose", async () => {
    const forged = (_: EntryRecord, t: EntryRecord) => ({
      ...t,
      signature: sign(
        jonas.ed.secretKey,
        "entry-gone",
        t.vaultId,
        t.entryId,
        t.version,
        t.epoch,
        t.lastSeen,
      ),
    });
    expect(await annaSees(forged)).toEqual(["bad-signature"]);
  });

  it("keeps what the tests rely on: a tombstone has neither key nor content", () => {
    expect(isTombstone(by(jonas))).toBe(true);
  });
});
