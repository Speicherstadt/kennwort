import { ed25519KeyPair, open, seal, xwingKeyPair } from "@kennwort/crypto";
import { describe, expect, it } from "vitest";
import { certifyInvited, invitationMac, newInvitation } from "../membership/invitation.ts";
import { sealDevicePackage, sealRecoveryPackage } from "./pairing.ts";
import { emptyState, openState, sealState } from "./state.ts";

// Locking overwrites AK with zeros (P-03) while a step begun before may still be under way: under
// that key, which anyone knows, nothing is sealed or handed on, and nothing the server sealed opens
const accountId = new Uint8Array(16).fill(0xa1);
const zeros = new Uint8Array(32);
const state = { ...emptyState(new Uint8Array(32).fill(1)), neverSave: ["bank.example"] };
const overwritten = "account key is overwritten";

describe("the account state under an overwritten AK", () => {
  it("is not sealed", () => {
    expect(() => sealState(zeros, accountId, 3, state)).toThrow(overwritten);
  });

  it("does not open, though the server sealed it under zeros", () => {
    const key = new Uint8Array(32).fill(9);
    const where = { purpose: "account-state", context: [accountId, 3] };
    const plain = open(key, sealState(key, accountId, 3, state), where);
    if (!plain.ok) throw new Error(plain.error);
    const served = seal(zeros, plain.value, where);
    expect(openState(zeros, accountId, 3, served)).toEqual({ ok: false, error: "not-authentic" });
  });
});

describe("an invitation under an overwritten AK", () => {
  const root = ed25519KeyPair(new Uint8Array(32).fill(1));
  const anna = {
    accountId: new Uint8Array(16).fill(0xb2),
    xwingPublicKey: xwingKeyPair(new Uint8Array(32).fill(0xb2)).publicKey,
    edPublicKey: ed25519KeyPair(new Uint8Array(32).fill(0xb2)).publicKey,
  };

  it("is not made", () => {
    expect(() => newInvitation(zeros, accountId)).toThrow(overwritten);
  });

  it("certifies nobody with a secret the server sealed under zeros", () => {
    const id = new Uint8Array(16).fill(0x1d);
    const secret = new Uint8Array(32).fill(0x5e);
    const sealedSecret = seal(zeros, secret, {
      purpose: "invite-secret",
      context: [accountId, id],
    });
    const pending = {
      ...anna,
      invitation: { id, sealedSecret, mac: invitationMac(secret, id, anna) },
    };
    const me = {
      accountKey: zeros,
      accountId,
      companyId: new Uint8Array(16).fill(0xc0),
      rootSecretKey: root.secretKey,
      certified: {},
    };
    expect(certifyInvited(me, pending)).toEqual({ ok: false, error: "not-mine" });
  });
});

describe("a pairing package with an overwritten AK", () => {
  it("is not sealed for a new device or for company recovery", () => {
    const device = xwingKeyPair(new Uint8Array(32).fill(0x33)).publicKey;
    const secret = new Uint8Array(32).fill(0x5a);
    const content = { accountKey: zeros, accountId, stateHash: new Uint8Array(32).fill(2) };
    const secretKey = new Uint8Array(16).fill(4);
    expect(() => sealDevicePackage(device, secret, { ...content, secretKey })).toThrow(overwritten);
    expect(() => sealRecoveryPackage(device, secret, content)).toThrow(overwritten);
  });
});
