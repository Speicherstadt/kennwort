/**
 * Unlocking (P-03): the passphrase with the Secret Key or the Recovery Key opens AK, AK opens the
 * key block and the account state. The AAD names account and way, so a ciphertext of another
 * account or way does not open. A box of AK that the account state saw replaced by a new
 * passphrase (issue #185) is one the server plays back: it opens nothing.
 */
import { type KeyBlock, openAccountKey, openKeyBlock, passphraseKeys } from "@kennwort/crypto";
import { followRoot } from "../membership/root-change.ts";
import { err, ok, type Result } from "../result.ts";
import { isRetiredBox } from "./retired-unlock.ts";
import { type AccountState, openState } from "./state.ts";

export type Stored = {
  accountId: Uint8Array;
  accountSalt: Uint8Array;
  keyBlock: Uint8Array;
  state: Uint8Array;
  stateCounter: number;
  unlock: {
    passphrase: Uint8Array;
    recovery: Uint8Array;
    /** AK under each passkey set up to unlock (K-707); the account state says which may */
    passkeys?: { credentialId: Uint8Array; sealed: Uint8Array }[] | undefined;
  };
};

export type Unlocked = { accountKey: Uint8Array; keyBlock: KeyBlock; state: AccountState };
export type UnlockError = "wrong-key" | "damaged" | "rolled-back";

/** AK already in hand (a new device got it in its package, P-04): open key block and state */
export const unlockWithAccountKey = (
  accountKey: Uint8Array,
  stored: Stored,
): Result<Unlocked, UnlockError> => {
  const keyBlock = openKeyBlock(accountKey, stored.accountId, stored.keyBlock);
  if (!keyBlock.ok) return err("damaged");
  const state = openState(accountKey, stored.accountId, stored.stateCounter, stored.state);
  if (!state.ok) return err("damaged");
  // The key block may still name a root that another device of the account saw replaced (P-07)
  return ok({ accountKey, keyBlock: followRoot(keyBlock.value, state.value), state: state.value });
};

export const unlockWithPassphrase = (
  stored: Stored,
  passphrase: string,
  secretKey: Uint8Array,
  derive: typeof passphraseKeys = passphraseKeys,
): Result<Unlocked, UnlockError> => {
  const { unlock } = derive(passphrase, stored.accountSalt, secretKey, stored.accountId);
  const accountKey = openAccountKey(unlock, stored.unlock.passphrase, stored.accountId, {
    kind: "passphrase",
  });
  if (!accountKey.ok) return err("wrong-key");
  const unlocked = unlockWithAccountKey(accountKey.value, stored);
  if (!unlocked.ok || !isRetiredBox(unlocked.value.state, stored.unlock.passphrase))
    return unlocked;
  // Nothing of a played-back box stays in memory
  accountKey.value.fill(0);
  return err("rolled-back");
};

export const unlockWithRecoveryKey = (
  stored: Stored,
  recoveryKey: Uint8Array,
): Result<Unlocked, UnlockError> => {
  const accountKey = openAccountKey(recoveryKey, stored.unlock.recovery, stored.accountId, {
    kind: "recovery",
  });
  return accountKey.ok ? unlockWithAccountKey(accountKey.value, stored) : err("wrong-key");
};
