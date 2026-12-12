// Issue #185: a new passphrase in the settings. The server swaps the box of AK, the salt, the
// sign-in key and the account state at once, only for who proves the old passphrase and only on
// top of the state it holds; afterwards the old passphrase signs in no more.
import { describe, expect, it } from "bun:test";
import {
  AuditExport,
  encodeBytes,
  PASSPHRASE_CHANGE_PURPOSE,
  passphraseChangeFields,
  passphraseToWire,
  signInWithPassphrase,
  signInWithRecoveryKey,
  unlockWithPassphrase,
  unlockWithRecoveryKey,
  verifyAudit,
} from "@kennwort/core";
import { ed25519KeyPair, sign } from "@kennwort/crypto";
import { quick } from "../testing/owner-with-keys.ts";
import {
  changeOf,
  NEW,
  OLD,
  owner,
  putChange,
  putRaw,
  storedOf,
} from "../testing/passphrase-setup.ts";

const flip = (bytes: Uint8Array) => bytes.map((b, i) => (i === 0 ? b ^ 1 : b));

describe("changing the passphrase", () => {
  it("afterwards only the new passphrase signs in and unlocks; the old one is denied", async () => {
    const o = await owner();
    const { accountId, secretKey, accountKey, recoveryKey } = o.owner;
    const made = await changeOf(o);
    expect((await putChange(o, made.upload)).status).toBe(200);

    expect(await signInWithPassphrase(o.post, accountId, OLD, secretKey, quick)).toEqual({
      ok: false,
      error: "denied",
    });
    const withNew = await signInWithPassphrase(o.post, accountId, NEW, secretKey, quick);
    if (!withNew.ok) throw new Error(withNew.error);
    const stored = await storedOf(o, withNew.token);
    const unlocked = unlockWithPassphrase(stored, NEW, secretKey, quick);
    expect(unlocked.ok && unlocked.value.accountKey).toEqual(accountKey);
    expect(unlockWithPassphrase(stored, OLD, secretKey, quick).ok).toBe(false);
    expect(stored.stateCounter).toBe(1);
    expect(unlocked.ok && unlocked.value.state).toEqual(made.state);
    // Secret Key and recovery kit stay: the Recovery Key signs in and opens as before
    expect((await signInWithRecoveryKey(o.post, accountId, recoveryKey)).ok).toBe(true);
    expect(unlockWithRecoveryKey(stored, recoveryKey).ok).toBe(true);
  });

  it("keeps the session that changed it and every other session of the account", async () => {
    const o = await owner();
    const { accountId, secretKey } = o.owner;
    const other = await signInWithPassphrase(o.post, accountId, OLD, secretKey, quick);
    if (!other.ok) throw new Error(other.error);
    expect((await putChange(o, (await changeOf(o)).upload)).status).toBe(200);
    for (const token of [o.token, other.token])
      expect((await o.setup.request("/api/account/keys", { token })).status).toBe(200);
  });

  it("swaps nothing for a session alone: no proof, another key's proof or other values", async () => {
    const o = await owner();
    const { accountId, secretKey } = o.owner;
    const { upload } = await changeOf(o);
    const before = await storedOf(o, o.token);
    expect((await putChange(o, upload, "")).status).toBe(401);
    expect((await putRaw(o, { ...passphraseToWire(upload), proof: undefined })).status).toBe(400);
    // A stolen token without the passphrase: the thief signs the same values with its own key
    const { proof: _, ...values } = upload;
    const forged = sign(
      ed25519KeyPair().secretKey,
      PASSPHRASE_CHANGE_PURPOSE,
      ...passphraseChangeFields(encodeBytes(accountId), values),
    );
    expect((await putChange(o, { ...upload, proof: forged })).status).toBe(403);
    // ... or with the account's own Ed25519 key, which a sign-in key is not
    const byAccount = sign(
      o.owner.keyBlock.ed.secretKey,
      PASSPHRASE_CHANGE_PURPOSE,
      ...passphraseChangeFields(encodeBytes(accountId), values),
    );
    expect((await putChange(o, { ...upload, proof: byAccount })).status).toBe(403);
    expect((await putChange(o, { ...upload, proof: flip(upload.proof) })).status).toBe(403);
    for (const key of ["accountSalt", "loginPublicKey", "unlockPassphrase", "state"] as const)
      expect((await putChange(o, { ...upload, [key]: flip(upload[key]) })).status).toBe(403);
    expect((await putChange(o, { ...upload, unlockPassphrase: new Uint8Array(72) })).status).toBe(
      400,
    );
    expect(await storedOf(o, o.token)).toEqual(before);
    expect((await signInWithPassphrase(o.post, accountId, OLD, secretKey, quick)).ok).toBe(true);
  });

  it("takes a proof once: played back after the change it is refused", async () => {
    const o = await owner();
    const { upload } = await changeOf(o);
    expect((await putChange(o, upload)).status).toBe(200);
    expect((await putChange(o, upload)).status).toBe(403);
  });

  it("swaps only on top of the account state it holds, all or nothing", async () => {
    const o = await owner();
    const { accountId, secretKey } = o.owner;
    const { upload } = await changeOf(o);
    // Another device writes the account state first
    const written = await o.setup.request("/api/account/state", {
      method: "PUT",
      token: o.token,
      body: { state: passphraseToWire(upload).state, stateCounter: 1 },
    });
    expect(written.status).toBe(200);
    const held = await storedOf(o, o.token);
    const stale = await putChange(o, upload);
    expect(stale.status).toBe(409);
    expect(await stale.json()).toEqual({ error: "stale", stateCounter: 1 });
    expect(await storedOf(o, o.token)).toEqual(held);
    expect((await signInWithPassphrase(o.post, accountId, OLD, secretKey, quick)).ok).toBe(true);
    expect((await signInWithPassphrase(o.post, accountId, NEW, secretKey, quick)).ok).toBe(false);
  });

  it("refuses an account of another session: each session reaches only its own", async () => {
    const o = await owner();
    const stranger = await o.setup.member(encodeBytes(o.company.companyId), "member");
    const { upload } = await changeOf(o);
    expect((await putChange(o, upload, stranger.token)).status).toBe(404);
  });

  it("writes the change into the audit log, once, and the chain verifies", async () => {
    const o = await owner();
    const log = async () =>
      AuditExport.parse(await (await o.setup.request("/api/audit", { token: o.token })).json());
    const { upload } = await changeOf(o);
    expect((await putChange(o, { ...upload, proof: flip(upload.proof) })).status).toBe(403);
    expect((await log()).events.some((e) => e.action === "passphrase-changed")).toBe(false);
    expect((await putChange(o, upload)).status).toBe(200);
    const after = await log();
    const mine = after.events.filter((e) => e.action === "passphrase-changed");
    expect(mine.map((e) => [e.actor, e.subject, e.signature.length])).toEqual([
      [encodeBytes(o.owner.accountId), "account", 0],
    ]);
    const check = { companyId: after.companyId, publicKeysOf: () => [] };
    expect(verifyAudit(after.events, check).ok).toBe(true);
  });
});
