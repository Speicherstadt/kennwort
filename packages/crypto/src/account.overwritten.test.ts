import { describe, expect, it } from "vitest";
import {
  assertNotOverwritten,
  newAccountKey,
  newKeyBlock,
  openKeyBlock,
  overwritten,
  sealAccountKey,
  sealKeyBlock,
} from "./account.ts";
import { open, seal } from "./box.ts";
import { depositAccountKey } from "./company-recovery.ts";
import { wrapEmergencyAccountKey } from "./emergency.ts";
import { encode } from "./encoding.ts";
import { bundleFingerprint, recoveryFingerprint } from "./fingerprint.ts";
import { xwingKeyPair } from "./wrap.ts";

// Locking overwrites AK with zeros (P-03): a key anyone knows is no key to seal or open with
const accountId = new Uint8Array(16).fill(0xa1);
const zeros = new Uint8Array(32);
const block = newKeyBlock(new Uint8Array(32).fill(0x77));

describe("an overwritten Account Key", () => {
  it("is all zeros, and only that", () => {
    expect(overwritten(zeros)).toBe(true);
    const one = new Uint8Array(32);
    one[31] = 1;
    expect(overwritten(one)).toBe(false);
    expect(overwritten(newAccountKey())).toBe(false);
    expect(() => assertNotOverwritten(zeros)).toThrow("account key is overwritten");
    expect(() => assertNotOverwritten(one)).not.toThrow();
  });

  it("seals no key block and opens none a server sealed under zeros", () => {
    expect(() => sealKeyBlock(zeros, accountId, block)).toThrow("account key is overwritten");
    const where = { purpose: "key-block", context: [accountId] };
    const plain = encode(block.xwing.secretKey, block.ed.secretKey, block.rootFingerprint);
    const served = seal(zeros, plain, where);
    expect(open(zeros, served, where).ok).toBe(true);
    expect(openKeyBlock(zeros, accountId, served)).toEqual({ ok: false, error: "not-authentic" });
  });

  it("is sealed under no way to unlock", () => {
    const unlockKey = newAccountKey();
    expect(() => sealAccountKey(unlockKey, zeros, accountId, { kind: "passphrase" })).toThrow(
      "account key is overwritten",
    );
  });

  it("is neither deposited for company recovery nor wrapped for emergency access", () => {
    const company = xwingKeyPair(new Uint8Array(32).fill(0x40));
    const recipient = {
      publicKey: company.publicKey,
      fingerprint: recoveryFingerprint(company.publicKey),
    };
    const place = { companyId: new Uint8Array(16).fill(0x57), accountId };
    expect(() => depositAccountKey(recipient, zeros, place, block.ed.secretKey)).toThrow(
      "account key is overwritten",
    );
    const anna = newKeyBlock(new Uint8Array(32).fill(0x78));
    const to = {
      publicKey: anna.xwing.publicKey,
      fingerprint: bundleFingerprint(anna.xwing.publicKey, anna.ed.publicKey),
    };
    const parties = { grantorId: accountId, granteeId: new Uint8Array(16).fill(0x20) };
    expect(() => wrapEmergencyAccountKey(to, zeros, parties)).toThrow("account key is overwritten");
  });
});
