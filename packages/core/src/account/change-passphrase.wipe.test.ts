import { describe, expect, it, vi } from "vitest";

// Review of #185: a copy of AK opened from the server's box is overwritten once it is not the open
// account's own, as the clients overwrite theirs: a played-back box leaves no AK behind, and a
// change of the passphrase none beside the one the open account holds (P-03, AGENTS.md "Nie")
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
const { changePassphrase } = await import("./change-passphrase.ts");
const { createAccount } = await import("./create.ts");
const { emptyState } = await import("./state.ts");
const { unlockWithPassphrase } = await import("./unlock.ts");

const OLD = "Alte Passphrase lang genug";
const NEW = "Neue Passphrase lang genug";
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
const change = (state = account.state, accountKey = account.accountKey) =>
  changePassphrase(
    { accountKey, accountId: account.accountId, state },
    before,
    { current: OLD, next: NEW },
    account.secretKey,
    { derive: quick },
  );
const zeroed = (bytes: Uint8Array | undefined) =>
  bytes !== undefined && bytes.length === 32 && bytes.every((byte) => byte === 0);
const lastOpened = () => {
  const key = seen.opened.at(-1);
  seen.opened.length = 0;
  return key;
};

describe("AK opened from a box of the server", () => {
  it("is handed out by an unlock that works, untouched", () => {
    const unlocked = unlockWithPassphrase(before, OLD, account.secretKey, quick);
    expect(unlocked.ok && unlocked.value.accountKey).toBe(lastOpened());
    expect(unlocked.ok && unlocked.value.accountKey).toEqual(account.accountKey);
  });

  it("is overwritten when the box is one the state saw replaced", () => {
    const made = change();
    if (!made.ok) throw new Error(made.error);
    lastOpened();
    const replayed = {
      ...before,
      state: made.value.upload.state,
      stateCounter: made.value.upload.stateCounter,
    };
    expect(unlockWithPassphrase(replayed, OLD, account.secretKey, quick)).toEqual({
      ok: false,
      error: "rolled-back",
    });
    expect(zeroed(lastOpened())).toBe(true);
  });

  it("is overwritten after a change of the passphrase; the open account keeps its own", () => {
    expect(change().ok).toBe(true);
    expect(zeroed(lastOpened())).toBe(true);
    expect(account.accountKey.some((byte) => byte !== 0)).toBe(true);
  });

  it("is overwritten when it is not the open account's key, or the device knows the box as replaced", () => {
    expect(change(account.state, new Uint8Array(32).fill(9))).toEqual({
      ok: false,
      error: "wrong-key",
    });
    expect(zeroed(lastOpened())).toBe(true);
    const made = change();
    if (!made.ok) throw new Error(made.error);
    lastOpened();
    expect(change(made.value.state)).toEqual({ ok: false, error: "rolled-back" });
    expect(zeroed(lastOpened())).toBe(true);
    expect(account.accountKey.some((byte) => byte !== 0)).toBe(true);
  });
});

// Follow-up to #185: a box that opens while key block or state do not leaves no AK behind either
describe("AK opened from a box whose key block or state does not open", () => {
  const damaged = { ...before, stateCounter: 7 };

  it("is overwritten by the unlock", () => {
    expect(unlockWithPassphrase(damaged, OLD, account.secretKey, quick)).toEqual({
      ok: false,
      error: "damaged",
    });
    expect(zeroed(lastOpened())).toBe(true);
  });

  it("is overwritten by a change of the passphrase", () => {
    expect(
      changePassphrase(
        { accountKey: account.accountKey, accountId: account.accountId, state: account.state },
        damaged,
        { current: OLD, next: NEW },
        account.secretKey,
        { derive: quick },
      ),
    ).toEqual({ ok: false, error: "damaged" });
    expect(zeroed(lastOpened())).toBe(true);
    expect(account.accountKey.some((byte) => byte !== 0)).toBe(true);
  });
});
