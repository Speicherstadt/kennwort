import { describe, expect, it, vi } from "vitest";

// Follow-up to #185: the owner's device opens an employee's AK from the deposit only to wrap it to
// the new device; that copy is overwritten whether the package is made or the state does not open
// (K-307 part c, AGENTS.md "Nie")
const seen = vi.hoisted(() => ({ opened: [] as Uint8Array[] }));
vi.mock("@kennwort/crypto", async (original) => {
  const real = await original<typeof import("@kennwort/crypto")>();
  return {
    ...real,
    recoverAccountKey: (...args: Parameters<typeof real.recoverAccountKey>) => {
      const opened = real.recoverAccountKey(...args);
      if (opened.ok) seen.opened.push(opened.value);
      return opened;
    },
  };
});

const { ed25519KeyPair, passphraseKeysWith, rootFingerprint, xwingKeyPair } = await import(
  "@kennwort/crypto"
);
const { createAccount } = await import("../account/create.ts");
const { openRecoveryPackage } = await import("../account/pairing.ts");
const { emptyState } = await import("../account/state.ts");
const { certify } = await import("./certificate.ts");
const { standardPolicy } = await import("./policy.ts");
const { approveRecovery, depositFor } = await import("./recovery-deposit.ts");
const { newCompanyRecoveryKey } = await import("./recovery-key.ts");

const quick = (p: string, salt: Uint8Array, key: Uint8Array, account: Uint8Array) =>
  passphraseKeysWith({ m: 8, t: 1, p: 1 }, p, salt, key, account);
const root = ed25519KeyPair(new Uint8Array(32).fill(1));
const pinned = rootFingerprint(root.publicKey);
const weber = new Uint8Array(16).fill(0xc0);
const max = createAccount("Max Rohr Zange", emptyState(pinned), { derive: quick });
const certificate = certify(root.secretKey, {
  accountId: max.accountId,
  xwingPublicKey: max.keyBlock.xwing.publicKey,
  edPublicKey: max.keyBlock.ed.publicKey,
  companyId: weber,
  role: "member",
  issuedAt: 1,
});
const recoveryKey = newCompanyRecoveryKey(new Uint8Array(32).fill(7));
const on = {
  ...standardPolicy(weber),
  version: 2,
  companyRecovery: { enabled: true, fingerprint: recoveryKey.fingerprint },
};
const decided = depositFor(on, recoveryKey.publicKey, undefined, {
  accountKey: max.accountKey,
  accountId: max.accountId,
  keyBlock: max.keyBlock,
});
if (decided.kind !== "deposit") throw new Error("expected a deposit");
const device = xwingKeyPair();
const pairingSecret = new Uint8Array(32).fill(0x72);
const bundle = {
  deposit: decided.deposit,
  keyBlock: max.upload.keyBlock,
  state: max.upload.state,
  stateCounter: 0,
};
const approve = (stateCounter: number) =>
  approveRecovery({
    recoveryKey,
    bundle: { ...bundle, stateCounter },
    certificate,
    rootFingerprint: pinned,
    device: { publicKey: device.publicKey, pairingSecret },
  });
const zeroed = (bytes: Uint8Array | undefined) =>
  bytes !== undefined && bytes.length === 32 && bytes.every((byte) => byte === 0);
const lastOpened = () => {
  const key = seen.opened.at(-1);
  seen.opened.length = 0;
  return key;
};

describe("the employee's AK the owner's device opens from the deposit", () => {
  it("is overwritten once it is wrapped to the new device, which gets it whole", () => {
    const approved = approve(0);
    if (!approved.ok) throw new Error(approved.error);
    expect(zeroed(lastOpened())).toBe(true);
    const opened = openRecoveryPackage(device, pairingSecret, approved.value);
    expect(opened.ok && opened.value.accountKey).toEqual(max.accountKey);
  });

  it("is overwritten when the state does not open with it", () => {
    expect(approve(1)).toEqual({ ok: false, error: "damaged-state" });
    expect(zeroed(lastOpened())).toBe(true);
  });
});
