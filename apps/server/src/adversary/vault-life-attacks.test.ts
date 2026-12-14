// Issue #177 on the wire, as in the ETH study's malicious server: the real server behind a fetch
// that lies, and the checks of packages/core every client runs on its answers (verifyLog,
// boundName). The server plays back an earlier name or only pretends that a vault was deleted.
import { afterAll, describe, expect, it } from "bun:test";
import {
  addMember,
  boundName,
  deleteVault,
  encodeBytes,
  idKey,
  type LogState,
  remember,
  renameVault,
  toWire,
  VaultListWire,
  VaultLogWire,
  verifyLog,
} from "@kennwort/core";
import { lyingFetch, type Rewrite } from "@kennwort/core/adversary";
import { createBuero, NOW, post, stateOf, weber } from "../testing/weber-vaults.ts";

const w = await weber();
const { vault, vaultId } = await createBuero(w);
const server = Bun.serve({
  port: 0,
  fetch: (request) => w.o.setup.app.fetch(request, { address: "192.0.2.1" }),
});
afterAll(() => server.stop(true));
const base = `http://localhost:${server.port}`;
const honest: Rewrite = (_url, _method, body) => body;
type Wire = Record<string, unknown>;

/** What Anna's device is served, and what its own checks make of it */
const annaSees = async (rewrite: Rewrite = honest, remembered?: ReturnType<typeof remember>) => {
  const get = async (path: string) =>
    (
      await lyingFetch(fetch, rewrite)(`${base}${path}`, {
        headers: { authorization: `Bearer ${w.annaToken}` },
      })
    ).json();
  const listed = VaultListWire.parse(await get("/api/vaults")).vaults[0];
  if (!listed) return { listed: undefined, log: undefined, name: undefined };
  const entries = VaultLogWire.parse(await get(`/api/vaults/${vaultId}/log`)).entries;
  const trust = {
    rootPublicKey: w.o.company.rootPublicKey,
    certificates: new Map([
      [idKey(w.jonas.certificate.accountId), w.jonas.certificate],
      [idKey(w.annaId), w.annaCert],
    ]),
    now: NOW + 100,
  };
  const log = verifyLog(vault.ring.vaultId, entries, trust, remembered);
  // Anna's device holds the vault key of epoch 0, as Jonas wrapped it to her
  const name = log.ok ? boundName(log.value, [vault.ring], listed) : undefined;
  return { listed, log, name };
};
const stateNow = async (): Promise<LogState> => {
  const seen = await annaSees();
  if (!seen.log?.ok) throw new Error("log");
  return seen.log.value;
};
const send = async (body: unknown) => expect((await post(w, vaultId, body)).status).toBe(201);
const onList =
  (change: (vault: Wire) => Wire): Rewrite =>
  (url, _method, body) =>
    url.endsWith("/api/vaults")
      ? { vaults: (body as { vaults: Wire[] }).vaults.map(change) }
      : body;
const onLog =
  (change: (entries: Wire[]) => Wire[]): Rewrite =>
  (url, _method, body) =>
    url.endsWith("/log") ? { entries: change((body as { entries: Wire[] }).entries) } : body;

// Jonas adds Anna as an editor, names the vault Büro and renames it to Werkstatt
const s0 = stateOf(w, vault.ring.vaultId, [vault.genesis]);
if (!s0.ok) throw new Error(s0.error);
const added = addMember(
  w.jonas.signer,
  s0.value,
  vault.ring,
  w.annaCert,
  { role: "edit", validUntil: 0 },
  NOW + 1,
);
await send({ entry: toWire(added.entry), wrappedKey: encodeBytes(added.wrappedKey) });
const first = renameVault(w.jonas.signer, await stateNow(), vault.ring, "Büro", NOW + 2);
await send({ entry: toWire(first.entry), name: encodeBytes(first.name) });
const second = renameVault(w.jonas.signer, await stateNow(), vault.ring, "Werkstatt", NOW + 3);
await send({ entry: toWire(second.entry), name: encodeBytes(second.name) });

describe("the server cannot rename a vault (issue #177)", () => {
  it("the honest server serves the name the log binds", async () => {
    expect((await annaSees()).name).toEqual({ ok: true, value: "Werkstatt" });
  });

  it("an earlier name played back is noticed", async () => {
    const replay = onList((v) => ({ ...v, name: encodeBytes(first.name) }));
    expect((await annaSees(replay)).name).toEqual({ ok: false, error: "name-rollback" });
  });

  it("a name held back is noticed", async () => {
    const hide = onList((v) => ({ ...v, name: null, nameEpoch: null }));
    expect((await annaSees(hide)).name).toEqual({ ok: false, error: "name-rollback" });
  });

  it("a log cut back to the earlier name is a rollback for a device that saw the newer one", async () => {
    const seen = remember(await stateNow());
    const cut = (url: string, method: string, body: unknown) =>
      onList((v) => ({ ...v, name: encodeBytes(first.name) }))(
        url,
        method,
        onLog((entries) => entries.slice(0, -1))(url, method, body),
      );
    expect((await annaSees(cut, seen)).log).toEqual({ ok: false, error: "rollback" });
    // Only a device that never saw the rename takes the shorter log: the limit of P-06
    expect((await annaSees(cut)).name).toEqual({ ok: true, value: "Büro" });
  });

  it("a rename by Anna, who only edits, is refused by the server and by every client", async () => {
    const state = await stateNow();
    const annas = renameVault(
      { accountId: w.annaId, edSecretKey: w.annaEd.secretKey },
      state,
      vault.ring,
      "Meins",
      NOW + 4,
    );
    const body = { entry: toWire(annas.entry), name: encodeBytes(annas.name) };
    expect((await post(w, vaultId, body, w.annaToken)).status).toBe(403);
    const inject = onLog((entries) => [...entries, toWire(annas.entry)]);
    expect((await annaSees(inject)).log).toEqual({ ok: false, error: "not-manager" });
  });
});

describe("the server cannot fake a deletion (issue #177)", () => {
  it("a vault the server only calls deleted is not deleted for the client", async () => {
    const claim = onList((v) => ({ ...v, name: null, nameEpoch: null, deleted: true }));
    const seen = await annaSees(claim);
    expect(seen.listed?.deleted).toBe(true);
    expect(seen.log?.ok && seen.log.value.deleted).toBe(false);
  });

  it("a deletion signed by Anna, who only edits, deletes nothing", async () => {
    const state = await stateNow();
    const annas = deleteVault(
      { accountId: w.annaId, edSecretKey: w.annaEd.secretKey },
      state,
      vault.ring.vaultId,
      NOW + 4,
    );
    expect((await post(w, vaultId, { entry: toWire(annas) }, w.annaToken)).status).toBe(403);
    const inject = onLog((entries) => [...entries, toWire(annas)]);
    expect((await annaSees(inject)).log).toEqual({ ok: false, error: "not-manager" });
  });

  it("after Jonas's deletion the log proves it, and the vault cannot come back", async () => {
    const before = await stateNow();
    const gone = deleteVault(w.jonas.signer, before, vault.ring.vaultId, NOW + 5);
    await send({ entry: toWire(gone) });
    const seen = await annaSees();
    expect(seen.listed).toEqual({
      id: vault.ring.vaultId,
      name: null,
      nameEpoch: null,
      deleted: true,
    });
    if (!seen.log?.ok) throw new Error("log");
    expect(seen.log.value.deleted).toBe(true);
    // The server serves the vault as it was before the deletion: a rollback
    const undo = onLog((entries) => entries.slice(0, -1));
    expect((await annaSees(undo, remember(seen.log.value))).log).toEqual({
      ok: false,
      error: "rollback",
    });
    // And an entry after the deletion counts for nobody, whoever signed it
    const back = renameVault(w.jonas.signer, seen.log.value, vault.ring, "Zurück", NOW + 6);
    const revive = onLog((entries) => [...entries, toWire(back.entry)]);
    expect((await annaSees(revive)).log).toEqual({ ok: false, error: "bad-action" });
  });
});
