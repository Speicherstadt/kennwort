import type { FileCarrier } from "@kennwort/client/entries/move-files.ts";
import {
  attachFile,
  downloadAttachment,
  type EntryContent,
  isAttachment,
  readAttachment,
  uploadAttachment,
} from "@kennwort/core";
import { openAttachment } from "@kennwort/crypto";
import { flush } from "solid-js";
import { describe, expect, it } from "vitest";
import { carryFiles } from "./carry.ts";
import { work } from "./file-work.ts";
import { type Office, office, router } from "./files.test-kit.ts";
import type { FileWork } from "./in-worker.ts";

// #195: a move ends the entry in its old vault, and with it its files (P-29), so they go first:
// opened, sealed anew for the entry in the target, uploaded; whatever fails, the entry stays whole
const id = (text: string) => new Uint8Array(Buffer.from(text, "base64url"));
const connectionOf = (o: Office) => ({ fetch: o.fetch, baseUrl: "", token: "t" });
const attach = async (o: Office, name: string, vault = o.buero, entry = o.entryId) => {
  const place = { vaultId: id(vault), entryId: id(entry) };
  const file = attachFile({ name, type: "text/plain", bytes: Buffer.from(`in ${name}`) }, place);
  if (!file.ok) throw new Error(file.error);
  await uploadAttachment(connectionOf(o), place, file.value);
  const saved = await o.store.addFile(vault, entry, file.value.field);
  if (!saved.ok) throw new Error(saved.error);
  return file.value.field;
};
const carrier = (o: Office, more: Partial<FileCarrier> = {}): FileCarrier => ({
  ...carryFiles({ connection: () => connectionOf(o), work: work as FileWork }),
  signal: new AbortController().signal,
  ...more,
});
const move = async (o: Office, files?: FileCarrier, ids = [o.entryId]) => {
  const moved = await o.store.moveEntries(o.buero, ids, o.books, files);
  if (!moved.ok) throw new Error(moved.error);
  flush();
  return moved.value;
};
/** What someone who opens the app anew finds, in the lists and in the trash */
const found = async (o: Office) => {
  const store = await o.open();
  flush();
  const show = (all: { vaultIdText: string; idText: string; content: EntryContent }[]) =>
    all.map((e) => ({ vault: e.vaultIdText, id: e.idText, content: e.content }));
  return { entries: show(store.entries()), trashed: show(store.trashed()) };
};
/** Name and content of every file of an entry, opened as its reader would */
const filesIn = async (o: Office, entry: { vault: string; id: string; content: EntryContent }) => {
  const place = { vaultId: id(entry.vault), entryId: id(entry.id) };
  const texts = entry.content.fields.filter(isAttachment).map(async (field) => {
    const read = readAttachment(field);
    if (!read?.ok) return [field.name, "unreadable"];
    const chunks = await downloadAttachment(connectionOf(o), place, read.value);
    const opened = openAttachment(read.value, place, chunks ?? []);
    return [field.name, opened.ok ? new TextDecoder().decode(opened.value) : opened.error];
  });
  return Promise.all(texts);
};
/** The entry is where it was with its files, and nothing of it anywhere else */
const expectStayed = async (o: Office, names: string[]) => {
  const { entries, trashed } = await found(o);
  expect(entries.map((e) => [e.vault, e.id])).toEqual([[o.buero, o.entryId]]);
  expect(trashed).toEqual([]);
  const [entry] = entries;
  if (entry) expect(await filesIn(o, entry)).toEqual(names.map((n) => [n, `in ${n}`]));
  expect([...o.state.open]).toEqual([]);
};

describe("moving an entry with files", () => {
  it("takes them along under new keys, and ends the old entry only then", async () => {
    const o = await office();
    const before = [await attach(o, "Vertrag.pdf"), await attach(o, "Netzplan.txt")];
    const told: string[] = [];
    o.state.asked.length = 0;
    const moved = await move(o, carrier(o, { onFile: (name) => told.push(name) }));
    expect(moved).toMatchObject({ notMoved: [], notDeleted: [] });
    expect(told).toEqual(["Vertrag.pdf", "Netzplan.txt"]);
    const { entries, trashed } = await found(o);
    expect(trashed).toEqual([]);
    expect(entries.map((e) => [e.vault, e.id])).toEqual([[o.books, moved.moved[0]?.to]]);
    const [entry] = entries;
    if (!entry) throw new Error("no entry");
    expect(await filesIn(o, entry)).toEqual([
      ["Vertrag.pdf", "in Vertrag.pdf"],
      ["Netzplan.txt", "in Netzplan.txt"],
    ]);
    // Whoever read the old vault knows no key of the new one
    const keys = (fields: EntryContent["fields"]) =>
      fields.filter(isAttachment).map((f) => (JSON.parse(f.value) as { key: string }).key);
    for (const key of keys(entry.content.fields)) expect(keys(before)).not.toContain(key);
    expect(entry.content.fields.filter((f) => !isAttachment(f))).toEqual(router.fields);
  });

  it("takes more files than the server lets one upload at a time", async () => {
    const o = await office();
    const names = Array.from({ length: 23 }, (_, n) => `Foto ${n + 1}.txt`);
    for (const name of names) await attach(o, name);
    const moved = await move(o, carrier(o));
    expect(moved.notMoved).toEqual([]);
    const { entries, trashed } = await found(o);
    expect(trashed).toEqual([]);
    expect(entries.length).toBe(1);
    const [entry] = entries;
    if (entry) expect(await filesIn(o, entry)).toEqual(names.map((n) => [n, `in ${n}`]));
  });

  it("leaves it where it is without a way to take the files along, and moves the others", async () => {
    const o = await office();
    await attach(o, "Vertrag.pdf");
    const other = await o.store.save(o.buero, { ...router, title: "Telekom" });
    if (!other.ok) throw new Error(other.error);
    const moved = await move(o, undefined, [o.entryId, other.value]);
    expect(moved.notMoved).toEqual([o.entryId]);
    expect(moved.moved.map((m) => m.from)).toEqual([other.value]);
    const kept = (await found(o)).entries.find((e) => e.id === o.entryId);
    expect(kept?.vault).toBe(o.buero);
    expect(kept?.content.fields.some(isAttachment)).toBe(true);
  });
});

describe("a move with files that breaks off (P-29)", () => {
  const twoFiles = async () => {
    const o = await office();
    await attach(o, "Vertrag.pdf");
    await attach(o, "Netzplan.txt");
    return o;
  };
  const both = ["Vertrag.pdf", "Netzplan.txt"];

  it("loses nothing when a file does not pass its check, or is not there", async () => {
    const o = await twoFiles();
    const second = o.store.entries()[0]?.content.fields.filter(isAttachment)[1];
    const secondId = second?.id.slice("attachment:".length) ?? "";
    for (const lie of [
      (path: string, chunk: Uint8Array) =>
        path.includes(secondId) ? chunk.map((byte, i) => (i === 60 ? byte ^ 1 : byte)) : chunk,
      (path: string, chunk: Uint8Array) => (path.includes(secondId) ? undefined : chunk),
    ]) {
      o.state.lie = lie;
      const moved = await move(o, carrier(o));
      o.state.lie = undefined;
      expect(moved.moved).toEqual([]);
      expect(moved.filesLeft).toEqual([{ id: o.entryId, error: "unreadable" }]);
      await expectStayed(o, both);
    }
  });

  it("loses nothing when the server stops answering at any request", async () => {
    // Every request of the whole move in turn; a move that gets through ends the round
    for (const [last] of Array.from({ length: 40 }).entries()) {
      const o = await twoFiles();
      const count = { left: last };
      o.state.before = () => {
        o.state.down = count.left-- <= 0;
      };
      const moved = await o.store.moveEntries(o.buero, [o.entryId], o.books, carrier(o));
      o.state.before = undefined;
      o.state.down = false;
      const { entries } = await found(o);
      const whole = entries.map((entry) => filesIn(o, entry));
      const texts = both.map((name) => [name, `in ${name}`]);
      // In one of the vaults or, with only the tombstone missing, in both; whole wherever it is
      expect(entries.length, `${last}`).toBeGreaterThan(0);
      for (const files of whole) expect(await files, `${last}`).toEqual(texts);
      if (moved.ok && moved.value.moved.length > 0 && moved.value.notDeleted.length === 0) {
        expect(last).toBeGreaterThan(8);
        return;
      }
    }
    throw new Error("never got through");
  });

  it("stays when someone else changes the entry meanwhile", async () => {
    const o = await twoFiles();
    const other = await o.open();
    const { carry, ...rest } = carrier(o);
    const files: FileCarrier = {
      ...rest,
      carry: async (field, ...at) => {
        if (field.name === "Netzplan.txt")
          await other.save(o.buero, { ...router, title: "Router Büro" }, o.entryId);
        return carry(field, ...at);
      },
    };
    const moved = await move(o, files);
    expect(moved.filesLeft).toEqual([{ id: o.entryId, error: "changed" }]);
    const { entries, trashed } = await found(o);
    expect(entries.map((e) => [e.vault, e.content.title])).toEqual([[o.buero, "Router Büro"]]);
    expect(trashed).toEqual([]);
    expect([...o.state.open]).toEqual([]);
  });

  it("stops when the person ends it, and clears what is there of many files", async () => {
    const o = await office();
    const names = Array.from({ length: 13 }, (_, n) => `Foto ${n + 1}.txt`);
    for (const name of names) await attach(o, name);
    const stop = new AbortController();
    const moved = await move(
      o,
      carrier(o, {
        signal: stop.signal,
        onFile: (name) => {
          if (name === "Foto 12.txt") stop.abort();
        },
      }),
    );
    expect(moved.filesLeft).toEqual([{ id: o.entryId, error: "stopped" }]);
    await expectStayed(o, names);
  });

  it("says when there is no room for the files", async () => {
    const o = await twoFiles();
    for (const n of Array.from({ length: 20 }).keys()) o.state.open.add(`andere-${n}`);
    const moved = await move(o, carrier(o));
    expect(moved.filesLeft).toEqual([{ id: o.entryId, error: "no-room" }]);
    for (const n of Array.from({ length: 20 }).keys()) o.state.open.delete(`andere-${n}`);
    await expectStayed(o, both);
  });
});
