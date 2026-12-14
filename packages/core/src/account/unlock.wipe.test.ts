import { describe, expect, it, vi } from "vitest";

// Follow-up to #185: a copy of AK opened from a box of the server is overwritten on every way that
// does not hand it out, as on a played-back box: when key block or state do not open with it, or
// the state does not know the passkey that opened it (P-03, AGENTS.md "Nie")
const seen = vi.hoisted(() => ({ opened: [] as Uint8Array[] }));
vi.mock("@kennwort/crypto", async (original) => {
  const real = await original<typeof import("@kennwort/crypto")>();
  return {
    ...real,
    openAccountKey: (...args: Parameters<typeof real.openAccountKey>) => {
      const opened = real.openAccountKey(...args);
      if (opened.ok) seen.opened.push(opened.value);
      return opened;
    },
  };
});

const { passphraseKeysWith } = await import("@kennwort/crypto");
const { createAccount } = await import("./create.ts");
const { sealPasskeyUnlock, unlockWithPasskey } = await import("./passkey-unlock.ts");
const { addPasskey } = await import("./passkeys.ts");
const { emptyState, sealState } = await import("./state.ts");
const { unlockWithPassphrase, unlockWithRecoveryKey } = await import("./unlock.ts");

const OLD = "Alte Passphrase lang genug";
const quick = (p: string, salt: Uint8Array, key: Uint8Array, account: Uint8Array) =>
  passphraseKeysWith({ m: 8, t: 1, p: 1 }, p, salt, key, account);
const account = createAccount(OLD, emptyState(new Uint8Array(32).fill(1)), { derive: quick });
const before = {
  accountId: account.accountId,
  accountSalt: account.upload.accountSalt,
  keyBlock: account.upload.keyBlock,
  state: account.upload.state,
  stateCounter: 0,
  unlock: account.upload.unlock,
};
const zeroed = (bytes: Uint8Array | undefined) =>
  bytes !== undefined && bytes.length === 32 && bytes.every((byte) => byte === 0);
const lastOpened = () => {
  const key = seen.opened.at(-1);
  seen.opened.length = 0;
  return key;
};

// The state names no other ciphertext than this counter's, and the key block is no state
const damagedOnes = [
  { ...before, stateCounter: 7 },
  { ...before, keyBlock: before.state },
];

describe("AK opened with the passphrase", () => {
  it("is overwritten when key block or state do not open with it", () => {
    for (const damaged of damagedOnes) {
      expect(unlockWithPassphrase(damaged, OLD, account.secretKey, quick)).toEqual({
        ok: false,
        error: "damaged",
      });
      expect(zeroed(lastOpened())).toBe(true);
    }
  });
});

describe("AK opened with the Recovery Key", () => {
  it("is handed out by an unlock that works, untouched", () => {
    const unlocked = unlockWithRecoveryKey(before, account.recoveryKey);
    expect(unlocked.ok && unlocked.value.accountKey).toBe(lastOpened());
    expect(unlocked.ok && unlocked.value.accountKey).toEqual(account.accountKey);
  });

  it("is overwritten when key block or state do not open with it", () => {
    for (const damaged of damagedOnes) {
      expect(unlockWithRecoveryKey(damaged, account.recoveryKey)).toEqual({
        ok: false,
        error: "damaged",
      });
      expect(zeroed(lastOpened())).toBe(true);
    }
  });
});

describe("AK opened with a passkey", () => {
  const credentialId = new Uint8Array(20).fill(3);
  const salt = new Uint8Array(32).fill(5);
  const prf = new Uint8Array(32).fill(6);
  const known = {
    ...account.state,
    passkeys: addPasskey(account.state.passkeys, credentialId, salt, 1000) ?? {},
  };
  const withPasskey = {
    ...before,
    state: sealState(account.accountKey, account.accountId, 0, known),
    unlock: {
      ...before.unlock,
      passkeys: [
        {
          credentialId,
          sealed: sealPasskeyUnlock(prf, salt, credentialId, account.accountKey, account.accountId),
        },
      ],
    },
  };

  it("is handed out by an unlock that works, untouched", () => {
    const unlocked = unlockWithPasskey(withPasskey, credentialId, salt, prf);
    expect(unlocked.ok && unlocked.value.accountKey).toBe(lastOpened());
    expect(unlocked.ok && unlocked.value.accountKey).toEqual(account.accountKey);
  });

  it("is overwritten when key block or state do not open with it", () => {
    for (const damaged of [
      { ...withPasskey, stateCounter: 7 },
      { ...withPasskey, keyBlock: withPasskey.state },
    ]) {
      expect(unlockWithPasskey(damaged, credentialId, salt, prf)).toEqual({
        ok: false,
        error: "damaged",
      });
      expect(zeroed(lastOpened())).toBe(true);
    }
  });

  it("is overwritten when the state does not know the passkey that opened it", () => {
    const unknown = { ...withPasskey, state: before.state };
    expect(unlockWithPasskey(unknown, credentialId, salt, prf)).toEqual({
      ok: false,
      error: "unknown-way",
    });
    expect(zeroed(lastOpened())).toBe(true);
  });
});
