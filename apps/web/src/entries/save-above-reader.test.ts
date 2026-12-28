import { createEntryStore } from "@kennwort/client/entries/entry-store.ts";
import { encodeBytes, memoryServer, sealRecord } from "@kennwort/core";
import { describe, expect, it } from "vitest";
import {
  bank,
  contextFor,
  id,
  jonas,
  log,
  logEntries,
  max,
  trust,
  vaultId,
} from "../../../../packages/core/src/sync/test/fixtures.ts";

describe("a save that writes above a reader's version", () => {
  it("leaves nothing to restore", async () => {
    const opened = {
      accountId: jonas.id,
      accountKey: new Uint8Array(32).fill(9),
      keyBlock: { ed: jonas.ed },
      token: "t",
    };
    const idText = encodeBytes(vaultId);
    const vault = {
      idText,
      name: "Test",
      role: "manage",
      ring: contextFor(jonas).ring,
      older: [],
      log,
      entries: logEntries,
    };
    const server = memoryServer();
    const store = createEntryStore(() => server, { opened: () => opened } as never);
    await store.load([vault as never], trust);
    const saved = await store.save(idText, bank);
    if (!saved.ok) throw new Error(saved.error);
    const [entry] = store.entries();
    if (!entry) throw new Error("no entry");
    const { ring, lastSeen } = contextFor(max);
    const author = { id: max.id, edSecretKey: max.ed.secretKey };
    const [first] = await server.pull();
    await server.push(sealRecord(author, ring, first?.entryId ?? id(0), 2, bank, lastSeen));
    expect((await store.save(idText, { ...bank, favorite: true }, saved.value)).ok).toBe(true);
    expect(store.restorable(idText)).toBe(false);
  });
});
