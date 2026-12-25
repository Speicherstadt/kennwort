import { encodeBytes, isTombstone } from "@kennwort/core";
import { describe, expect, it } from "vitest";
import { login, twoVaults } from "./entry-store-move.test-kit.ts";

// An entry that another device, or someone else, moves away or deletes for good while this device
// moves it: it must not end up in two places, or live on in the target, without a word. A tombstone
// that may be this device's own never counts as someone else's: the copy may be the only one left.

type Two = Awaited<ReturnType<typeof twoVaults>>;
const serverOf = (w: Two, vault: string) => {
  const server = w.byVault.get(vault);
  if (!server) throw new Error("no server");
  return server;
};
/** Runs once, right before the next push to the vault */
const beforePush = (w: Two, vault: string, run: () => Promise<unknown>) => {
  const server = serverOf(w, vault);
  const push = server.push;
  server.push = (async (record: Parameters<typeof push>[0]) => {
    server.push = push;
    await run();
    return push(record);
  }) as unknown as typeof push;
};
/** The target answers from the first write on: `books` has a server only once someone asked it */
const ready = async () => {
  const w = await twoVaults();
  const other = await w.open();
  const moved = async (ids: string[]) => {
    const done = await w.store.moveEntries(w.buero, ids, w.books);
    if (!done.ok) throw new Error(done.error);
    return done.value;
  };
  /** What someone who opens the app anew finds */
  const found = async (vault: string) => w.inVault(await w.open(), vault);
  return { ...w, other, moved, found };
};
const none = { moved: [], notMoved: [], notDeleted: [], gone: [], goneKept: [] };

describe("an entry another device moved or deleted before", () => {
  it("is in the target once when both moved it, and the second hears it", async () => {
    const w = await ready();
    await w.other.moveEntries(w.buero, [w.bank], w.books);
    expect(await w.moved([w.bank])).toEqual({ ...none, gone: [w.bank] });
    expect(await w.found(w.books)).toEqual(["Sparkasse"]);
    expect(w.inVault(w.store, w.books)).toEqual(["Sparkasse"]);
    expect(await w.found(w.buero)).toEqual(["Großhandel Portal", "Telekom"]);
  });

  it("does not live on in the target after someone deleted it for good", async () => {
    const w = await ready();
    await w.other.purgeEntry(w.buero, w.bank);
    expect(await w.moved([w.bank])).toEqual({ ...none, gone: [w.bank] });
    expect(await w.found(w.books)).toEqual([]);
  });

  it("ends the same when this device hears of the deletion before it deletes", async () => {
    const w = await ready();
    beforePush(w, w.books, async () => {
      await w.other.purgeEntry(w.buero, w.bank);
      await w.store.pullVault(w.buero);
    });
    expect(await w.moved([w.bank])).toEqual({ ...none, gone: [w.bank] });
    expect(await w.found(w.books)).toEqual([]);
  });

  it("takes back only that one of several", async () => {
    const w = await ready();
    await w.other.purgeEntry(w.buero, w.telekom);
    const done = await w.moved([w.bank, w.telekom, w.key]);
    expect(done.moved.map((one) => one.from)).toEqual([w.bank, w.key]);
    expect(done).toMatchObject({ notMoved: [], notDeleted: [], gone: [w.telekom], goneKept: [] });
    expect(await w.found(w.books)).toEqual(["Großhandel Portal", "Sparkasse"]);
    expect(await w.found(w.buero)).toEqual([]);
  });
});

describe("a copy that cannot be taken back", () => {
  it("is named when the target does not answer, and nothing deletes it later", async () => {
    const w = await ready();
    await w.other.purgeEntry(w.buero, w.bank);
    const source = serverOf(w, w.buero);
    const pull = source.pull;
    source.pull = () => {
      source.pull = pull;
      w.down.add(w.books);
      return pull();
    };
    const done = await w.moved([w.bank]);
    expect(done).toMatchObject({ moved: [{ from: w.bank }], gone: [], goneKept: [w.bank] });
    w.down.clear();
    expect((await w.store.save(w.books, login("Lexware"))).ok).toBe(true);
    expect(await w.found(w.books)).toEqual(["Lexware", "Sparkasse"]);
  });

  it("stays when someone wrote to it meanwhile", async () => {
    const w = await ready();
    await w.other.purgeEntry(w.buero, w.bank);
    const source = serverOf(w, w.buero);
    const pull = source.pull;
    source.pull = (async () => {
      source.pull = pull;
      const colleague = await w.open();
      const copy = colleague.entries().find((e) => e.vaultIdText === w.books);
      if (!copy) throw new Error("no copy");
      await colleague.save(w.books, { ...copy.content, title: "Sparkasse neu" }, copy.idText);
      return pull();
    }) as unknown as typeof pull;
    expect(await w.moved([w.bank])).toMatchObject({ gone: [], goneKept: [w.bank] });
    expect(await w.found(w.books)).toEqual(["Sparkasse neu"]);
  });
});

describe("a tombstone that may be this device's own", () => {
  it("attack: a lost answer to it does not delete the only copy", async () => {
    const w = await ready();
    const source = serverOf(w, w.buero);
    const push = source.push;
    source.push = (record) => {
      push(record);
      throw new TypeError("Failed to fetch");
    };
    expect(await w.moved([w.bank])).toMatchObject({ notDeleted: [w.bank], gone: [], goneKept: [] });
    source.push = push;
    expect(source.pull().filter(isTombstone).length).toBe(1);
    expect(await w.found(w.books)).toEqual(["Sparkasse"]);
    // Nor when the person tries again: the first copy is there, whatever becomes of the second
    await w.moved([w.bank]);
    expect(await w.found(w.books)).toEqual(["Sparkasse"]);
  });

  it("attack: a conflict in answer to it, though it was stored, does not delete the only copy", async () => {
    const w = await ready();
    const source = serverOf(w, w.buero);
    const push = source.push;
    source.push = (record) => {
      push(record);
      return { ok: false, current: undefined };
    };
    const done = await w.moved([w.bank]);
    expect(done).toMatchObject({ moved: [{ from: w.bank }], gone: [], goneKept: [w.bank] });
    expect(await w.found(w.books)).toEqual(["Sparkasse"]);
  });

  it("names the copy when someone else's came right before it: which one it is stays open", async () => {
    const w = await ready();
    beforePush(w, w.buero, () => w.other.purgeEntry(w.buero, w.bank));
    expect(await w.moved([w.bank])).toMatchObject({ gone: [], goneKept: [w.bank] });
    expect(await w.found(w.books)).toEqual(["Sparkasse"]);
  });
});

describe("an entry someone took out of the trash while it moved from there", () => {
  it("is named as being in both vaults", async () => {
    const w = await ready();
    await w.store.trashEntry(w.buero, w.bank);
    await w.other.pullVault(w.buero);
    await w.other.restoreEntry(w.buero, w.bank);
    expect(await w.moved([w.bank])).toMatchObject({ notDeleted: [w.bank], gone: [], goneKept: [] });
    expect(await w.found(w.buero)).toContain("Sparkasse");
    expect(await w.found(w.books)).toEqual(["Sparkasse"]);
    expect(encodeBytes(serverOf(w, w.books).pull()[0]?.entryId as Uint8Array)).not.toBe(w.bank);
  });
});
