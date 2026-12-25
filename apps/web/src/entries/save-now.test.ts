import { loginOf } from "@kennwort/client/entries/entries.ts";
import { newTries, saveTry } from "@kennwort/client/entries/save-tries.ts";
import type { EntryContent } from "@kennwort/core";
import { expect, it } from "vitest";
import { login, twoVaults } from "./entry-store-move.test-kit.ts";

// A save happens now or not at all (docs/plan.md, “Readable offline”: no queue): what was reported
// as failed is not stored later by itself, and a save whose answer was lost, tried again, is neither
// a second entry nor a conflict with itself. So the favorite and the extension's prompts save too.

const setup = async () => {
  const w = await twoVaults();
  /** The server stores the next push, and its answer gets lost */
  const loseAnswer = () => {
    const server = w.byVault.get(w.buero);
    if (!server) throw new Error("no server");
    const { push } = server;
    server.push = (record) => {
      server.push = push;
      push(record);
      throw new TypeError("Failed to fetch");
    };
  };
  const onServer = async () => (await w.open()).entries();
  return { ...w, loseAnswer, onServer };
};
/** Each try is some seconds later than the one before */
const withNew =
  (password: string, tries: { count: number }) => (from: EntryContent | undefined) => {
    if (!from) throw new Error("no content");
    const old = from.fields.find((f) => f.id === "password")?.value ?? "";
    const fields = from.fields.map((f) => (f.id === "password" ? { ...f, value: password } : f));
    tries.count += 5;
    const replaced = { fieldId: "password", value: old, replacedAt: 1_900_000_000 + tries.count };
    const history = old === password ? from.history : [replaced];
    return { ...from, fields, history };
  };

it("a login that could not be saved, saved again once online, is there once", async () => {
  const w = await setup();
  w.down.add(w.buero);
  expect((await w.store.save(w.buero, login("Neu"))).ok).toBe(false);
  w.down.clear();
  expect((await w.store.save(w.buero, login("Neu"))).ok).toBe(true);
  expect((await w.onServer()).filter((e) => e.content.title === "Neu")).toHaveLength(1);
});

it("a change that was reported as failed does not go out with another save", async () => {
  const w = await setup();
  w.down.add(w.buero);
  const plain = { ...login("Sparkasse"), favorite: false };
  expect((await w.store.save(w.buero, plain, w.bank)).ok).toBe(false);
  w.down.clear();
  expect((await w.store.save(w.buero, login("Anderes"))).ok).toBe(true);
  expect((await w.onServer()).find((e) => e.idText === w.bank)?.content.favorite).toBe(true);
});

it("a new entry whose answer was lost, tried again, is there once", async () => {
  const w = await setup();
  const tries = newTries();
  const save = () => saveTry(w.store, tries, w.buero, undefined, () => login("Neu"));
  w.loseAnswer();
  expect((await save()).saved).toMatchObject({ ok: false, error: "unreachable" });
  expect((await save()).saved.ok).toBe(true);
  const found = (await w.onServer()).filter((e) => e.content.title === "Neu");
  expect(found.map((e) => e.content)).toEqual([login("Neu")]);
});

it("a new password whose answer was lost, tried again, is no conflict with itself", async () => {
  const w = await setup();
  const opened = w.store.entries().find((e) => e.idText === w.bank);
  const tries = newTries();
  const make = withNew("Neu-2028!", { count: 0 });
  const save = () => saveTry(w.store, tries, w.buero, opened, make);
  w.loseAnswer();
  expect((await save()).saved.ok).toBe(false);
  await w.store.pullVault(w.buero);
  expect((await save()).saved.ok).toBe(true);
  const now = (await w.onServer()).find((e) => e.idText === w.bank)?.content;
  expect(now && loginOf(now).password).toBe("Neu-2028!");
  expect(now?.history.map((h) => h.value)).toEqual(["Neu-2027!"]);
});
