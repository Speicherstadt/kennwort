// Issue #177: Jonas renames the vault Büro and deletes a test vault. The fake server stores what it
// is given and checks nothing, so each attack is one line: it plays back an earlier name, holds the
// name back, calls a vault deleted that no manager deleted, or brings a deleted vault back.

import { deleteVaultFor, renameVaultTo } from "@kennwort/client/vaults/vault-life.ts";
import { loadVaults, newVault, type Vault } from "@kennwort/client/vaults/vaults.ts";
import { deleteVault, renameVault } from "@kennwort/core";
import { ed25519KeyPair } from "@kennwort/crypto";
import { flush } from "solid-js";
import { describe, expect, it } from "vitest";
import { ownerRow } from "../members/members.test-kit.ts";
import { historyItems } from "./vault-access.ts";
import { addToVault, candidates } from "./vault-members.ts";
import { certifiedAnna, jonasWithVaults } from "./vaults.test-kit.ts";

const buero = async () => {
  const w = await jonasWithVaults((c) => [ownerRow(c), certifiedAnna(c)]);
  const made = await newVault(w.api, w.c.session, "Büro");
  if (!made.ok) throw new Error(made.error);
  const load = async (api = w.api) => {
    const loaded = await loadVaults(api, w.c.session);
    if (!loaded.ok) throw new Error(loaded.error);
    return loaded.value;
  };
  const current = async (): Promise<Vault> => {
    const loaded = await load();
    expect(loaded.refused).toEqual([]);
    const vault = loaded.vaults.find((v) => v.idText === made.value);
    if (!vault) throw new Error("no vault");
    return vault;
  };
  const stored = () => {
    const vault = w.store.vaults.get(made.value);
    if (!vault) throw new Error("not stored");
    return vault;
  };
  return { ...w, id: made.value, load, current, stored };
};
const summary = (loaded: Awaited<ReturnType<Awaited<ReturnType<typeof buero>>["load"]>>) => ({
  vaults: loaded.vaults.map((v) => v.name),
  refused: loaded.refused,
  deleted: loaded.deleted.map((d) => d.idText),
});

describe("the name of a new vault", () => {
  it("is bound by a signed entry right after the genesis", async () => {
    const w = await buero();
    const vault = await w.current();
    expect(vault.entries.map((e) => e.action)).toEqual(["create", "rename"]);
    expect([vault.name, vault.log.name?.epoch]).toEqual(["Büro", 0]);
  });
});

describe("renaming a vault", () => {
  it("signs the new name into the log; the vault and its history show it", async () => {
    const w = await buero();
    expect(await renameVaultTo(w.api, w.c.session, await w.current(), "  Werkstatt ")).toEqual({
      ok: true,
    });
    const vault = await w.current();
    expect(vault.name).toBe("Werkstatt");
    expect(vault.entries.map((e) => e.action)).toEqual(["create", "rename", "rename"]);
    expect(vault.entries.at(-1)?.signerId).toEqual(w.c.opened.accountId);
    const history = historyItems(vault, []);
    expect(history[0]?.kind).toBe("rename");
    expect(history[0]?.text).toContain("Werkstatt");
    // An earlier rename's name is gone with its ciphertext: the line names none
    expect(history[1]?.kind).toBe("rename");
    expect(history[1]?.text).not.toContain("Büro");
  });

  it("takes no empty and no overlong name, and nothing while locked", async () => {
    const w = await buero();
    const vault = await w.current();
    const failed = (error: string) => ({ ok: false, error });
    expect(await renameVaultTo(w.api, w.c.session, vault, "   ")).toEqual(failed("bad-name"));
    expect(await renameVaultTo(w.api, w.c.session, vault, "x".repeat(101))).toEqual(
      failed("bad-name"),
    );
    expect(w.stored().entries).toHaveLength(2);
    w.c.session.lock();
    flush();
    expect(await renameVaultTo(w.api, w.c.session, vault, "Lager")).toEqual(failed("locked"));
  });

  it("is only for managers, and waits for a key rotation that is due", async () => {
    const w = await buero();
    const vault = await w.current();
    const failed = (error: string) => ({ ok: false, error });
    expect(await renameVaultTo(w.api, w.c.session, { ...vault, role: "edit" }, "Lager")).toEqual(
      failed("not-manager"),
    );
    const due = { ...vault, log: { ...vault.log, rotationDue: true } };
    expect(await renameVaultTo(w.api, w.c.session, due, "Lager")).toEqual(failed("rotation-due"));
    expect(w.stored().entries).toHaveLength(2);
  });

  it("says when another device wrote first, so the page loads the vault anew", async () => {
    const w = await buero();
    const vault = await w.current();
    await renameVaultTo(w.api, w.c.session, vault, "Werkstatt");
    expect(await renameVaultTo(w.api, w.c.session, vault, "Lager")).toEqual({
      ok: false,
      error: "stale",
    });
    expect((await w.current()).name).toBe("Werkstatt");
  });

  it("attack: an earlier name the server plays back is noticed, the vault stays shut", async () => {
    const w = await buero();
    const old = w.stored().name;
    await renameVaultTo(w.api, w.c.session, await w.current(), "Werkstatt");
    expect((await w.current()).name).toBe("Werkstatt");
    w.stored().name = old;
    expect(summary(await w.load())).toEqual({
      vaults: [],
      refused: [{ idText: w.id, error: "name-rollback" }],
      deleted: [],
    });
  });

  it("asks once more when a rename landed between the list and the log: no false alarm", async () => {
    const w = await buero();
    const before = await w.api.vaults("t");
    await renameVaultTo(w.api, w.c.session, await w.current(), "Werkstatt");
    // The list as it was before the rename, the log already with it; the second list is current
    const asked = { times: 0 };
    const racing = {
      ...w.api,
      vaults: async (token: string) => {
        asked.times += 1;
        return asked.times === 1 ? before : w.api.vaults(token);
      },
    };
    expect(summary(await w.load(racing))).toEqual({
      vaults: ["Werkstatt"],
      refused: [],
      deleted: [],
    });
    expect(asked.times).toBe(2);
    // A server that keeps serving the earlier name is asked twice, not for ever
    const lying = {
      ...racing,
      vaults: async () => {
        asked.times += 1;
        return before;
      },
    };
    expect((await w.load(lying)).refused).toEqual([{ idText: w.id, error: "name-rollback" }]);
    expect(asked.times).toBe(4);
  });

  it("attack: a name the server holds back is noticed", async () => {
    const w = await buero();
    w.stored().name = null;
    w.stored().nameEpoch = null;
    expect((await w.load()).refused).toEqual([{ idText: w.id, error: "name-rollback" }]);
  });

  it("attack: a log cut back to before the rename is a rollback (E-07)", async () => {
    const w = await buero();
    const before = { name: w.stored().name, entries: [...w.stored().entries] };
    await renameVaultTo(w.api, w.c.session, await w.current(), "Werkstatt");
    await w.current();
    w.stored().name = before.name;
    w.stored().entries = before.entries;
    expect((await w.load()).refused).toEqual([{ idText: w.id, error: "rollback" }]);
  });

  it("attack: a rename the server signs itself is refused (E-06)", async () => {
    const w = await buero();
    const vault = await w.current();
    const servers = { accountId: w.c.opened.accountId, edSecretKey: ed25519KeyPair().secretKey };
    const forged = renameVault(servers, vault.log, vault.ring, "Gekapert", vault.log.time);
    w.stored().entries.push(forged.entry);
    w.stored().name = forged.name;
    expect((await w.load()).refused).toEqual([{ idText: w.id, error: "bad-signature" }]);
  });
});

describe("deleting a vault", () => {
  const withAnna = async () => {
    const w = await buero();
    const loaded = await w.load();
    const anna = candidates(await w.current(), loaded.people)[0];
    if (!anna) throw new Error("no Anna");
    await addToVault(w.api, w.c.session, await w.current(), anna.certificate, "edit");
    return { ...w, anna };
  };

  it("asks for the vault's name, exactly, before it signs anything", async () => {
    const w = await buero();
    const vault = await w.current();
    for (const typed of ["", "büro", "Büro 2", "Bür"])
      expect(await deleteVaultFor(w.api, w.c.session, vault, typed)).toEqual({
        ok: false,
        error: "name-mismatch",
      });
    expect(w.stored().entries).toHaveLength(2);
    expect(summary(await w.load())).toEqual({ vaults: ["Büro"], refused: [], deleted: [] });
  });

  it("signs the deletion; the vault is gone and stays remembered as deleted", async () => {
    const w = await withAnna();
    expect(await deleteVaultFor(w.api, w.c.session, await w.current(), " Büro ")).toEqual({
      ok: true,
    });
    const last = w.stored().entries.at(-1);
    expect([last?.action, last?.seq]).toEqual(["delete", 3]);
    expect(last?.signerId).toEqual(w.c.opened.accountId);
    expect(w.c.session.opened()?.state.logs[w.id]?.seq).toBe(3);
    expect(summary(await w.load())).toEqual({ vaults: [], refused: [], deleted: [w.id] });
  });

  it("never deletes the personal vault", async () => {
    const w = await jonasWithVaults();
    const made = await newVault(w.api, w.c.session, "Persönlich", true);
    if (!made.ok) throw new Error(made.error);
    const loaded = await loadVaults(w.api, w.c.session);
    const vault = loaded.ok ? loaded.value.vaults[0] : undefined;
    if (!vault) throw new Error("no vault");
    expect(await deleteVaultFor(w.api, w.c.session, vault, "Persönlich")).toEqual({
      ok: false,
      error: "personal",
    });
    expect(w.store.vaults.get(made.value)?.entries.map((e) => e.action)).toEqual([
      "create",
      "rename",
    ]);
  });

  it("is only for managers, and not while locked", async () => {
    const w = await buero();
    const vault = await w.current();
    expect(await deleteVaultFor(w.api, w.c.session, { ...vault, role: "edit" }, "Büro")).toEqual({
      ok: false,
      error: "not-manager",
    });
    w.c.session.lock();
    flush();
    expect(await deleteVaultFor(w.api, w.c.session, vault, "Büro")).toEqual({
      ok: false,
      error: "locked",
    });
    expect(w.stored().entries).toHaveLength(2);
  });

  it("deletes a vault without a readable name by the words shown for it", async () => {
    const w = await buero();
    const vault = { ...(await w.current()), name: undefined };
    expect(await deleteVaultFor(w.api, w.c.session, vault, "Büro", "Tresor ohne Namen")).toEqual({
      ok: false,
      error: "name-mismatch",
    });
    expect(
      await deleteVaultFor(w.api, w.c.session, vault, "Tresor ohne Namen", "Tresor ohne Namen"),
    ).toEqual({ ok: true });
  });

  it("attack: a vault the server only calls deleted is not forgotten", async () => {
    const w = await buero();
    await w.current();
    const lying = {
      ...w.api,
      vaults: async () => [
        {
          id: w.stored().entries[0]?.vaultId as Uint8Array,
          name: null,
          nameEpoch: null,
          deleted: true as const,
        },
      ],
    };
    expect(summary(await w.load(lying))).toEqual({
      vaults: [],
      refused: [{ idText: w.id, error: "not-deleted" }],
      deleted: [],
    });
  });

  it("attack: a deletion an editor signed is refused (E-06)", async () => {
    const w = await withAnna();
    const vault = await w.current();
    // Anna's own key is not in the kit: the entry is signed as her with a key the server made up
    const forged = deleteVault(
      { accountId: w.anna.accountId, edSecretKey: ed25519KeyPair().secretKey },
      vault.log,
      vault.ring.vaultId,
      vault.log.time,
    );
    w.stored().entries.push(forged);
    expect(summary(await w.load())).toEqual({
      vaults: [],
      refused: [{ idText: w.id, error: "bad-signature" }],
      deleted: [],
    });
  });

  it("attack: a server that takes the deletion and then serves the vault as before is caught", async () => {
    const w = await buero();
    const vault = await w.current();
    const pretends = { ...w.api, appendLog: async () => "ok" as const };
    expect(await deleteVaultFor(pretends, w.c.session, vault, "Büro")).toEqual({ ok: true });
    expect(summary(await w.load())).toEqual({
      vaults: [],
      refused: [{ idText: w.id, error: "rollback" }],
      deleted: [],
    });
  });

  it("attack: a deleted vault the server brings back without the deletion is a rollback", async () => {
    const w = await buero();
    await deleteVaultFor(w.api, w.c.session, await w.current(), "Büro");
    expect((await w.load()).deleted).toHaveLength(1);
    w.stored().entries.pop();
    expect(summary(await w.load())).toEqual({
      vaults: [],
      refused: [{ idText: w.id, error: "rollback" }],
      deleted: [],
    });
  });

  it("attack: nothing the server appends after the deletion counts", async () => {
    const w = await buero();
    const vault = await w.current();
    await deleteVaultFor(w.api, w.c.session, vault, "Büro");
    const state = (await w.load()).deleted[0]?.log;
    if (!state) throw new Error("not deleted");
    const me = { accountId: w.c.opened.accountId, edSecretKey: w.c.opened.keyBlock.ed.secretKey };
    const back = renameVault(me, state, vault.ring, "Zurück", state.time);
    w.stored().entries.push(back.entry);
    w.stored().name = back.name;
    expect((await w.load()).refused).toEqual([{ idText: w.id, error: "bad-action" }]);
  });
});
