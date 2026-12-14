// Contract cases for a vault's rename and deletion (issue #177): server and stand-in take and
// refuse the same entries, and both close a deleted vault
import { expect } from "vitest";
import { deleteVault, renameVault } from "../../membership/vault-life.ts";
import { encodeBytes } from "../bytes.ts";
import { toWire } from "../wire.ts";
import { openBuero } from "./buero.ts";
import type { Target } from "./contract.ts";
import { anna, jonas, log, type Person, vaultId, vaultKey } from "./fixtures.ts";

const vault = encodeBytes(vaultId);
const ring = { vaultId, epoch: 0, vaultKey };
const TIME = 1_800_000_020;
const signerOf = (p: Person) => ({ accountId: p.id, edSecretKey: p.ed.secretKey });
const send = async (t: Target, token: string, method: string, path: string, body?: unknown) => {
  const c = t.connect(token);
  const answer = await c.fetch(`${c.baseUrl}/api/vaults/${vault}/${path}`, {
    method,
    headers: { authorization: `Bearer ${c.token}`, "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return answer.status;
};
const post = (t: Target, body: unknown, token = "t-jonas") => send(t, token, "POST", "log", body);

/** A manager's rename goes in with the sealed name its entry commits to, and only with that */
export const renameWithItsName = async (t: Target) => {
  await openBuero(t);
  const made = renameVault(signerOf(jonas), log, ring, "Werkstatt", TIME);
  const other = renameVault(signerOf(jonas), log, ring, "Lager", TIME);
  expect(await post(t, { entry: toWire(made.entry) })).toBe(400);
  expect(await post(t, { entry: toWire(made.entry), name: encodeBytes(other.name) })).toBe(400);
  expect(await post(t, { entry: toWire(made.entry), name: encodeBytes(made.name) })).toBe(201);
};

/** An editor neither renames nor deletes: 403, and the vault is still there */
export const lifeEntriesOnlyFromManagers = async (t: Target) => {
  await openBuero(t);
  const made = renameVault(signerOf(anna), log, ring, "Meins", TIME);
  expect(await post(t, { entry: toWire(made.entry), name: encodeBytes(made.name) }, "t-anna")).toBe(
    403,
  );
  const gone = deleteVault(signerOf(anna), log, vaultId, TIME);
  expect(await post(t, { entry: toWire(gone) }, "t-anna")).toBe(403);
  expect(await send(t, "t-anna", "GET", "records")).toBe(200);
};

/** A manager's deletion ends the vault: no records for anyone, no further entry */
export const deletionEndsTheVault = async (t: Target) => {
  await openBuero(t);
  const gone = deleteVault(signerOf(jonas), log, vaultId, TIME);
  expect(await post(t, { entry: toWire(gone), name: encodeBytes(new Uint8Array(60)) })).toBe(400);
  expect(await post(t, { entry: toWire(gone) })).toBe(201);
  for (const token of ["t-jonas", "t-anna"])
    expect(await send(t, token, "GET", "records")).toBe(404);
  expect(await post(t, { entry: toWire(gone) })).toBe(409);
};
