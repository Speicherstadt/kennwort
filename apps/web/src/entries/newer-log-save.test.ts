import { createEntryStore } from "@kennwort/client/entries/entry-store.ts";
import { loadVaults, newVault } from "@kennwort/client/vaults/vaults.ts";
import { memoryServer } from "@kennwort/core";
import { describe, expect, it } from "vitest";
import { jonasWithVaults } from "../vaults/vaults.test-kit.ts";
import { router, withValues } from "./open-form.test-kit.tsx";

describe("a save that meets a version under a newer log", () => {
  it("tells of it, so the app can load the log", async () => {
    const w = await jonasWithVaults();
    const { session } = w.c;
    const made = await newVault(w.api, session, "Büro"); // i18n-ignore: test data
    const loaded = await loadVaults(w.api, session);
    if (!made.ok || !loaded.ok) throw new Error("no vault");
    const { vaults, trust } = loaded.value;
    const server = memoryServer();
    const serverFor = () => server;
    const mine = createEntryStore(serverFor, session);
    await mine.load(vaults, trust);
    const saved = await mine.save(made.value, router);
    if (!saved.ok) throw new Error(saved.error);
    // The other device knows one log entry more than this one
    const newer = vaults.map((v) => ({
      ...v,
      log: { ...v.log, hash: new Uint8Array(32).fill(7) },
    }));
    const other = createEntryStore(serverFor, session);
    await other.load(newer, trust);
    await other.save(made.value, withValues({ password: "neu" }), saved.value);
    const mineSaved = await mine.save(made.value, { ...router, favorite: true }, saved.value);
    expect(mineSaved).toEqual({ ok: false, error: "not-saved" });
    expect(mine.refused().map((r) => r.error)).toContain("newer-log");
  });
});
