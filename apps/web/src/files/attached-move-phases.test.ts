import type { FileCarrier } from "@kennwort/client/entries/move-files.ts";
import type { EntryContent } from "@kennwort/core";
import { flush } from "solid-js";
import { describe, expect, it } from "vitest";
import {
  attach,
  carrier,
  expectWhole,
  type Found,
  found,
  manyFiles,
  move,
} from "./attached-move.test-kit.ts";
import { type Office, router } from "./files.test-kit.ts";

// #195: a move with more files than one upload round, disturbed before every single request in turn
// by the network and by a colleague. Whatever happens, the entry is whole in one of the vaults, no
// change of the colleague is lost, and what is left of it in the target the person is told
const COUNT = 11;
const password = (content: EntryContent) =>
  content.fields.find((field) => field.id === "password")?.value;

type Moved = Awaited<ReturnType<typeof move>>;
/** What must hold however a move ended */
const expectNothingLost = async (o: Office, names: string[], moved: Moved, at: string) => {
  const { entries, trashed } = await found(o);
  const all = [...entries, ...trashed];
  const isOld = (e: Found) => e.vault === o.buero;
  const [old, there] = [all.filter(isOld), all.filter((e) => !isOld(e))];
  const whole = moved.moved.length > 0 ? there : old;
  expect(whole.length, at).toBe(1);
  for (const entry of whole) await expectWhole(o, entry, names, at);
  if (moved.moved.length > 0) return { old, there };
  // The person hears of every copy, and where it is; one in the trash gives nothing away
  for (const copy of there) {
    const [told] = moved.filesLeft ?? [];
    expect(told?.copy?.id, at).toBe(copy.id);
    if (!trashed.includes(copy)) expect(told?.copy?.in, at).toBe("vault");
    if (!trashed.includes(copy) && password(copy.content) !== undefined) continue;
    const text = JSON.stringify(copy.content);
    for (const secret of ["Kupfer-17!", "Foto", '\\"key\\"'])
      expect(text, at).not.toContain(secret);
  }
  return { old, there };
};

/** One move for each request it makes, disturbed right before that one, until one is through */
const atEveryRequest = async (
  disturb: (o: Office, colleague: Office["store"], n: number) => Promise<void> | void,
  check: (o: Office, names: string[], moved: Moved, at: string) => Promise<unknown>,
) => {
  const every = { count: 0 };
  // Uploads of the first round are alike: every request from the last of them on counts
  for (let n = 25; ; n++) {
    const { o, names } = await manyFiles(COUNT);
    const colleague = await o.open();
    flush();
    const seen = { requests: 0, inside: false };
    o.state.meanwhile = async () => {
      if (seen.inside || seen.requests++ !== n) return;
      seen.inside = true;
      await disturb(o, colleague, n);
      seen.inside = false;
    };
    const moved = await move(o, carrier(o));
    o.state.meanwhile = undefined;
    o.state.lost = undefined;
    o.state.down = false;
    if (seen.requests <= n) break;
    every.count++;
    await check(o, names, moved, `request ${n}`);
  }
  expect(every.count).toBeGreaterThan(8);
};
/** The colleague's list is as new as the server's */
const fresh = async (o: Office, store: Office["store"]) => {
  const state = store.entries().length + store.trashed().length;
  await store.pullVault(o.books);
  await store.pullVault(o.buero);
  flush();
  return state;
};
const copyIn = (o: Office, store: Office["store"]) =>
  [...store.trashed(), ...store.entries()].find((e) => e.vaultIdText === o.books);

describe("a move of many files, disturbed at every request", () => {
  it("loses nothing when the network goes, and comes back or not", {
    timeout: 60_000,
  }, async () => {
    await atEveryRequest((o) => {
      o.state.down = true;
    }, expectNothingLost);
    await atEveryRequest((o) => {
      const once = { left: 1 };
      o.state.lost = () => once.left-- > 0;
    }, expectNothingLost);
    await atEveryRequest((o) => {
      o.state.lost = () => true;
    }, expectNothingLost);
  });

  it("loses nothing when a colleague deletes the copy for good", { timeout: 60_000 }, async () => {
    const hit = { count: 0 };
    await atEveryRequest(async (o, colleague) => {
      await fresh(o, colleague);
      const copy = copyIn(o, colleague);
      // An entry that has arrived may be deleted like any other: that is not the move's doing
      if (!copy || copy.content.trashedAt === undefined) return;
      expect((await colleague.purgeEntry(o.books, copy.idText)).ok).toBe(true);
      hit.count++;
    }, expectNothingLost);
    expect(hit.count).toBeGreaterThan(0);
  });

  it("loses nothing when a colleague takes the copy out of the trash", {
    timeout: 60_000,
  }, async () => {
    const hit = { count: 0 };
    await atEveryRequest(async (o, colleague) => {
      await fresh(o, colleague);
      const copy = copyIn(o, colleague);
      if (!copy || copy.content.trashedAt === undefined) return;
      expect((await colleague.restoreEntry(o.books, copy.idText)).ok).toBe(true);
      hit.count++;
    }, expectNothingLost);
    expect(hit.count).toBeGreaterThan(0);
  });

  it("keeps what a colleague writes to the old entry", { timeout: 60_000 }, async () => {
    const saved = new Set<Office>();
    await atEveryRequest(
      async (o, colleague) => {
        await fresh(o, colleague);
        const now = colleague.entries().find((e) => e.idText === o.entryId);
        if (!now) return;
        const change = { ...now.content, title: "Router Büro" };
        if ((await colleague.save(o.buero, change, o.entryId)).ok) saved.add(o);
      },
      async (o, names, moved, at) => {
        const { old } = await expectNothingLost(o, names, moved, at);
        if (saved.has(o))
          expect(
            old.map((e) => e.content.title),
            at,
          ).toEqual(["Router Büro"]);
      },
    );
    expect(saved.size).toBeGreaterThan(8);
  });
});

describe("a move of many files that ends early", () => {
  it("names the copy it could not take back", async () => {
    const { o, names } = await manyFiles(COUNT);
    const base = carrier(o);
    const files: FileCarrier = {
      ...base,
      carry: async (field, ...rest) => {
        if (field.name === "Foto 11.txt") o.state.down = true;
        return base.carry(field, ...rest);
      },
    };
    const moved = await move(o, files);
    o.state.down = false;
    const { there } = await expectNothingLost(o, names, moved, "Foto 11");
    expect(there).toHaveLength(1);
  });

  it("takes the entry as it is when its turn comes, not as it was when the move began", async () => {
    const { o } = await manyFiles(1);
    const second = await o.store.save(o.buero, { ...router, title: "Telekom" });
    if (!second.ok) throw new Error(second.error);
    await attach(o, "Vertrag.txt", o.buero, second.value);
    const colleague = await o.open();
    const base = carrier(o);
    const files: FileCarrier = {
      ...base,
      carry: async (field, ...rest) => {
        if (field.name === "Foto 1.txt")
          await colleague.save(o.buero, { ...router, title: "Telekom neu" }, second.value);
        return base.carry(field, ...rest);
      },
    };
    const moved = await move(o, files, [o.entryId, second.value]);
    const titles = (await found(o)).entries.map((e) => e.content.title);
    expect(titles).toContain("Telekom neu");
    expect(moved.moved.length + moved.notMoved.length).toBe(2);
  });
});
