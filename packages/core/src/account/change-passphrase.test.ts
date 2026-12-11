// Issue #185 (P-03): a new passphrase in the settings. AK stays, the box of AK, the salt and the
// sign-in key change, and the account state remembers the replaced box so that a server playing it
// back is noticed.
import { createHash, createPublicKey, verify as nodeVerify } from "node:crypto";
import { ed25519KeyPair, passphraseKeysWith, verify } from "@kennwort/crypto";
import { describe, expect, it } from "vitest";
import { loginKeyPair } from "../auth/sign-in.ts";
import { encodeBytes } from "../sync/bytes.ts";
import {
  changePassphrase,
  PASSPHRASE_CHANGE_PURPOSE,
  passphraseChangeFields,
  passphraseToWire,
} from "./change-passphrase.ts";
import { createAccount } from "./create.ts";
import { isRetiredBox, retiredBoxId } from "./retired-unlock.ts";
import { emptyState, mergeStates, openState, sealState } from "./state.ts";
import { type Stored, unlockWithPassphrase } from "./unlock.ts";

const OLD = "Alte Passphrase lang genug";
const NEW = "Neue Passphrase lang genug";
const quick = (p: string, salt: Uint8Array, key: Uint8Array, account: Uint8Array) =>
  passphraseKeysWith({ m: 8, t: 1, p: 1 }, p, salt, key, account);
const account = createAccount(OLD, emptyState(new Uint8Array(32).fill(1)), { derive: quick });
const before: Stored = {
  accountId: account.accountId,
  accountSalt: account.upload.accountSalt,
  keyBlock: account.upload.keyBlock,
  state: account.upload.state,
  stateCounter: 0,
  unlock: account.upload.unlock,
};
const change = (stored = before, current = OLD, state = account.state) =>
  changePassphrase(
    { accountKey: account.accountKey, accountId: account.accountId, state },
    stored,
    { current, next: NEW },
    account.secretKey,
    { derive: quick },
  );
const changed = () => {
  const made = change();
  if (!made.ok) throw new Error(made.error);
  return made.value;
};
const afterOf = ({ upload }: ReturnType<typeof changed>): Stored => ({
  ...before,
  accountSalt: upload.accountSalt,
  state: upload.state,
  stateCounter: upload.stateCounter,
  unlock: { ...before.unlock, passphrase: upload.unlockPassphrase },
});

/** enc of F-04, written out by hand: each part as 4 bytes of length (big endian) and its bytes */
const part = (bytes: Uint8Array) => {
  const length = new Uint8Array(4);
  new DataView(length.buffer).setUint32(0, bytes.length);
  return [...length, ...bytes];
};
const text = (value: string) => new TextEncoder().encode(value);
const number = (value: number) => {
  const bytes = new Uint8Array(8);
  new DataView(bytes.buffer).setBigUint64(0, BigInt(value));
  return bytes;
};

describe("changePassphrase", () => {
  it("opens the same AK with the new passphrase only", () => {
    const after = afterOf(changed());
    const withNew = unlockWithPassphrase(after, NEW, account.secretKey, quick);
    expect(withNew.ok && withNew.value.accountKey).toEqual(account.accountKey);
    expect(unlockWithPassphrase(after, OLD, account.secretKey, quick)).toEqual({
      ok: false,
      error: "wrong-key",
    });
  });

  it("leaves the Recovery Key's box and the key block alone: the kit stays", () => {
    const { upload } = changed();
    expect(Object.keys(upload).sort()).toEqual([
      "accountSalt",
      "loginPublicKey",
      "proof",
      "state",
      "stateCounter",
      "unlockPassphrase",
    ]);
  });

  it("gives a new salt and the sign-in key that belongs to the new passphrase", () => {
    const { upload } = changed();
    expect(upload.accountSalt).toHaveLength(16);
    expect(upload.accountSalt).not.toEqual(before.accountSalt);
    expect(upload.loginPublicKey).toEqual(
      loginKeyPair(NEW, upload.accountSalt, account.secretKey, account.accountId, quick).publicKey,
    );
    expect(upload.unlockPassphrase).toHaveLength(73);
  });

  it("proves the old passphrase: its sign-in key signs the account and every new value", () => {
    const { upload } = changed();
    const { proof, ...values } = upload;
    const old = loginKeyPair(OLD, before.accountSalt, account.secretKey, account.accountId, quick);
    const fields = passphraseChangeFields(encodeBytes(account.accountId), values);
    expect(verify(old.publicKey, proof, PASSPHRASE_CHANGE_PURPOSE, ...fields)).toBe(true);
    // Never a sign-in answer, and never by the new passphrase's key
    expect(verify(old.publicKey, proof, "login", ...fields)).toBe(false);
    expect(verify(upload.loginPublicKey, proof, PASSPHRASE_CHANGE_PURPOSE, ...fields)).toBe(false);
    for (const key of ["accountSalt", "loginPublicKey", "unlockPassphrase", "state"] as const) {
      const other = { ...values, [key]: values[key].map((b, i) => (i === 0 ? b ^ 1 : b)) };
      const swapped = passphraseChangeFields(encodeBytes(account.accountId), other);
      expect(verify(old.publicKey, proof, PASSPHRASE_CHANGE_PURPOSE, ...swapped)).toBe(false);
    }
    const later = passphraseChangeFields(encodeBytes(account.accountId), {
      ...values,
      stateCounter: values.stateCounter + 1,
    });
    expect(verify(old.publicKey, proof, PASSPHRASE_CHANGE_PURPOSE, ...later)).toBe(false);
    const elsewhere = passphraseChangeFields(encodeBytes(new Uint8Array(16).fill(9)), values);
    expect(verify(old.publicKey, proof, PASSPHRASE_CHANGE_PURPOSE, ...elsewhere)).toBe(false);
  });

  it("signs what F-03 and F-04 say, checked without the code under test", () => {
    const { upload } = changed();
    const old = loginKeyPair(OLD, before.accountSalt, account.secretKey, account.accountId, quick);
    const message = Uint8Array.from([
      ...part(text("kennwort/sig/v1")),
      ...part(text("passphrase-change")),
      ...part(text(encodeBytes(account.accountId))),
      ...part(upload.accountSalt),
      ...part(upload.loginPublicKey),
      ...part(upload.unlockPassphrase),
      ...part(upload.state),
      ...part(number(upload.stateCounter)),
    ]);
    // RFC 8410: an Ed25519 public key as SubjectPublicKeyInfo
    const spki = Uint8Array.from([
      ...[0x30, 0x2a, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x70, 0x03, 0x21, 0x00],
      ...old.publicKey,
    ]);
    const key = createPublicKey({ key: Buffer.from(spki), format: "der", type: "spki" });
    expect(upload.proof[0]).toBe(0x01);
    expect(nodeVerify(null, message, key, upload.proof.subarray(1))).toBe(true);
  });

  it("goes over the wire as base64url, the counter as a number", () => {
    const { upload } = changed();
    expect(passphraseToWire(upload)).toEqual({
      accountSalt: encodeBytes(upload.accountSalt),
      loginPublicKey: encodeBytes(upload.loginPublicKey),
      unlockPassphrase: encodeBytes(upload.unlockPassphrase),
      state: encodeBytes(upload.state),
      stateCounter: 1,
      proof: encodeBytes(upload.proof),
    });
  });

  it("writes the next account state, with the replaced box remembered", () => {
    const made = changed();
    expect(made.upload.stateCounter).toBe(1);
    const state = openState(account.accountKey, account.accountId, 1, made.upload.state);
    expect(state.ok && state.value).toEqual(made.state);
    expect(made.state.retiredUnlock).toEqual([retiredBoxId(before.unlock.passphrase)]);
    expect(isRetiredBox(made.state, before.unlock.passphrase)).toBe(true);
    expect(isRetiredBox(made.state, made.upload.unlockPassphrase)).toBe(false);
  });

  it("merges what the server's state and this device's know", () => {
    const fp = new Uint8Array(32).fill(7);
    const served = { ...account.state, bundles: { anna: fp } };
    const stored = {
      ...before,
      state: sealState(account.accountKey, account.accountId, 4, served),
      stateCounter: 4,
    };
    const made = change(stored, OLD, { ...account.state, neverSave: ["bank.example"] });
    expect(made.ok && made.value.upload.stateCounter).toBe(5);
    expect(made.ok && made.value.state.bundles).toEqual({ anna: fp });
    expect(made.ok && made.value.state.neverSave).toEqual(["bank.example"]);
  });

  it("remembers every replaced box, change after change", () => {
    const first = changed();
    const second = changePassphrase(
      { accountKey: account.accountKey, accountId: account.accountId, state: first.state },
      afterOf(first),
      { current: NEW, next: "Dritte Passphrase lang genug" },
      account.secretKey,
      { derive: quick },
    );
    expect(second.ok && second.value.upload.stateCounter).toBe(2);
    const state = second.ok ? second.value.state : account.state;
    expect(isRetiredBox(state, before.unlock.passphrase)).toBe(true);
    expect(isRetiredBox(state, first.upload.unlockPassphrase)).toBe(true);
    expect(state.retiredUnlock).toHaveLength(2);
  });

  it("refuses a wrong current passphrase and makes nothing", () => {
    expect(change(before, "Falsche Passphrase lang genug")).toEqual({
      ok: false,
      error: "wrong-key",
    });
  });

  it("refuses ciphertexts of another account key: not this account as it is open", () => {
    const other = createAccount(OLD, emptyState(new Uint8Array(32).fill(1)), { derive: quick });
    const theirs: Stored = { ...before, ...other.upload };
    const made = changePassphrase(
      { accountKey: account.accountKey, accountId: other.accountId, state: account.state },
      theirs,
      { current: OLD, next: NEW },
      other.secretKey,
      { derive: quick },
    );
    expect(made).toEqual({ ok: false, error: "wrong-key" });
  });

  it("refuses a state that does not open or does not merge", () => {
    const tampered = { ...before, state: before.state.map((b, i) => (i === 30 ? b ^ 1 : b)) };
    expect(change(tampered)).toEqual({ ok: false, error: "damaged" });
    const otherRoot = { ...account.state, rootFingerprint: new Uint8Array(32).fill(2) };
    expect(change(before, OLD, otherRoot)).toEqual({ ok: false, error: "damaged" });
  });

  it("overwrites every key derived from either passphrase, whether it works or not", () => {
    const derived: ReturnType<typeof quick>[] = [];
    const recording: typeof quick = (...args) => {
      const keys = quick(...args);
      derived.push(keys);
      return keys;
    };
    const run = (current: string) =>
      changePassphrase(
        { accountKey: account.accountKey, accountId: account.accountId, state: account.state },
        before,
        { current, next: NEW },
        account.secretKey,
        { derive: recording },
      );
    expect(run(OLD).ok).toBe(true);
    expect(run("Falsche Passphrase lang genug").ok).toBe(false);
    expect(derived).toHaveLength(3);
    for (const keys of derived)
      expect([...keys.unlock, ...keys.login].every((byte) => byte === 0)).toBe(true);
    // ... and the account's own key is left alone
    expect(account.accountKey.some((byte) => byte !== 0)).toBe(true);
  });

  it("takes fixed random bytes for the salt, so a test can pin them", () => {
    const made = changePassphrase(
      { accountKey: account.accountKey, accountId: account.accountId, state: account.state },
      before,
      { current: OLD, next: NEW },
      account.secretKey,
      { derive: quick, random: (length) => new Uint8Array(length).fill(5) },
    );
    expect(made.ok && made.value.upload.accountSalt).toEqual(new Uint8Array(16).fill(5));
  });
});

describe("the replaced box in the account state", () => {
  it("is named by SHA-512/256 over its own label and the box, checked with node:crypto", () => {
    const box = Uint8Array.from({ length: 73 }, (_, i) => i);
    const expected = createHash("sha512-256")
      .update(Uint8Array.from([...part(text("kennwort/retired-unlock/v1")), ...part(box)]))
      .digest();
    expect(retiredBoxId(box)).toBe(encodeBytes(new Uint8Array(expected)));
    expect(retiredBoxId(box)).toBe("0lcTdzw5SbIH-oNrVLQwZd58dEy_g5JxkjFN462JXMA");
  });

  it("is refused at unlock: the old box and salt played back under the new state", () => {
    const made = changed();
    const replayed: Stored = {
      ...before,
      state: made.upload.state,
      stateCounter: made.upload.stateCounter,
    };
    expect(unlockWithPassphrase(replayed, OLD, account.secretKey, quick)).toEqual({
      ok: false,
      error: "rolled-back",
    });
    // The honest answer opens
    expect(unlockWithPassphrase(afterOf(made), NEW, account.secretKey, quick).ok).toBe(true);
  });

  // Review of #185: the whole old answer served to the open device that knows the box as replaced
  it("is refused as the current passphrase of another change, also with the old state played back", () => {
    const made = changed();
    const again = changePassphrase(
      { accountKey: account.accountKey, accountId: account.accountId, state: made.state },
      before,
      { current: OLD, next: "Dritte Passphrase lang genug" },
      account.secretKey,
      { derive: quick },
    );
    expect(again).toEqual({ ok: false, error: "rolled-back" });
  });

  it("survives the merge with a state that does not know it, from either side", () => {
    const made = changed();
    for (const merged of [
      mergeStates(account.state, made.state),
      mergeStates(made.state, account.state),
    ])
      expect(merged.ok && isRetiredBox(merged.value, before.unlock.passphrase)).toBe(true);
  });

  it("merges both sides' boxes once each, in one order", () => {
    const a = retiredBoxId(new Uint8Array(73).fill(1));
    const b = retiredBoxId(new Uint8Array(73).fill(2));
    const sorted = [a, b].sort();
    const mine = { ...account.state, retiredUnlock: [...sorted].reverse() };
    const theirs = { ...account.state, retiredUnlock: [b] };
    const one = mergeStates(mine, theirs);
    const other = mergeStates(theirs, mine);
    expect(one.ok && one.value.retiredUnlock).toEqual(sorted);
    expect(other.ok && other.value.retiredUnlock).toEqual(sorted);
  });

  it("is empty in a new account and in a state written before the field existed", () => {
    expect(emptyState(new Uint8Array(32)).retiredUnlock).toEqual([]);
    const { retiredUnlock: _, ...older } = account.state;
    const sealed = sealState(
      account.accountKey,
      account.accountId,
      0,
      older as typeof account.state,
    );
    const opened = openState(account.accountKey, account.accountId, 0, sealed);
    expect(opened.ok && opened.value.retiredUnlock).toEqual([]);
  });

  it("takes only names of exactly 43 base64url characters", () => {
    const id = retiredBoxId(new Uint8Array(73).fill(3));
    for (const bad of [`x${id}`, `${id}x`, id.slice(1), `${id.slice(1)}+`]) {
      const state = { ...account.state, retiredUnlock: [bad] };
      const sealed = sealState(account.accountKey, account.accountId, 2, state);
      expect(openState(account.accountKey, account.accountId, 2, sealed)).toEqual({
        ok: false,
        error: "malformed",
      });
    }
  });

  it("opens again as the bytes it was sealed with", () => {
    const id = retiredBoxId(new Uint8Array(73).fill(3));
    const state = { ...account.state, retiredUnlock: [id] };
    const sealed = sealState(account.accountKey, account.accountId, 2, state);
    const opened = openState(account.accountKey, account.accountId, 2, sealed);
    expect(opened.ok && opened.value.retiredUnlock).toEqual([id]);
  });
});

it("a sign-in key is not what the proof is checked against by accident", () => {
  // The proof's key is the Ed25519 key of F-05's `anmelden`, the same one the server holds
  const seed = quick(OLD, before.accountSalt, account.secretKey, account.accountId).login;
  expect(ed25519KeyPair(seed).publicKey).toEqual(account.upload.loginPublicKey);
});
