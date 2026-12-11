/**
 * A new passphrase for an open account (issue #185, docs/sicherheitsdesign.md P-03): the device
 * checks the current passphrase against the box of AK the server holds, seals AK under the new one
 * with a new account salt (F-05, F-01 as before) and names the replaced box in the account state,
 * written under the next counter. AK, the Secret Key, the Recovery Key with its box, the key block
 * and every passkey stay. `upload` is what the server gets, signed by the sign-in key of the
 * current passphrase over the account and every new value: a session alone, a stolen token, swaps
 * nothing, and the signature counts for these values on this state counter only.
 */
import {
  ACCOUNT_SALT_LENGTH,
  constantTimeEqual,
  ed25519KeyPair,
  type Part,
  type PassphraseKeys,
  passphraseKeys,
  randomBytes,
  sealAccountKey,
  sign,
} from "@kennwort/crypto";
import { err, ok, type Result } from "../result.ts";
import { encodeBytes } from "../sync/bytes.ts";
import { toWire } from "../sync/wire.ts";
import { isRetiredBox, retireBox } from "./retired-unlock.ts";
import { type AccountState, mergeStates, sealState } from "./state.ts";
import { type Stored, type UnlockError, unlockWithPassphrase } from "./unlock.ts";

export type PassphraseUpload = {
  accountSalt: Uint8Array;
  loginPublicKey: Uint8Array;
  /** AK under the new passphrase (F-01, way `passphrase`) */
  unlockPassphrase: Uint8Array;
  /** The account state with the replaced box named, under the next counter */
  state: Uint8Array;
  stateCounter: number;
  /** Signature by the current passphrase's sign-in key over all of the above (F-03) */
  proof: Uint8Array;
};

export const PASSPHRASE_CHANGE_PURPOSE = "passphrase-change";

/** What the proof signs: the account (its text, as the server keeps it) and every new value */
export const passphraseChangeFields = (
  accountIdText: string,
  upload: Omit<PassphraseUpload, "proof">,
): Part[] => [
  accountIdText,
  upload.accountSalt,
  upload.loginPublicKey,
  upload.unlockPassphrase,
  upload.state,
  upload.stateCounter,
];

export const passphraseToWire = (upload: PassphraseUpload) => toWire(upload);

export type ChangeDeps = {
  derive?: typeof passphraseKeys;
  random?: (length: number) => Uint8Array;
};

/** The account as it is open on this device */
export type ChangingAccount = {
  accountKey: Uint8Array;
  accountId: Uint8Array;
  state: AccountState;
};

export type PassphraseChanged = { upload: PassphraseUpload; state: AccountState };

/** The new values and their proof, on top of the state both sides know; the new keys overwritten */
const swapOf = (
  opened: ChangingAccount,
  stored: Stored,
  merged: AccountState,
  next: PassphraseKeys,
  signer: Uint8Array,
  accountSalt: Uint8Array,
): PassphraseChanged => {
  const state = {
    ...merged,
    retiredUnlock: retireBox(merged.retiredUnlock, stored.unlock.passphrase),
  };
  const stateCounter = stored.stateCounter + 1;
  const values = {
    accountSalt,
    loginPublicKey: ed25519KeyPair(next.login).publicKey,
    unlockPassphrase: sealAccountKey(next.unlock, opened.accountKey, opened.accountId, {
      kind: "passphrase",
    }),
    state: sealState(opened.accountKey, opened.accountId, stateCounter, state),
    stateCounter,
  };
  next.unlock.fill(0);
  next.login.fill(0);
  const proof = sign(
    signer,
    PASSPHRASE_CHANGE_PURPOSE,
    ...passphraseChangeFields(encodeBytes(opened.accountId), values),
  );
  return { upload: { ...values, proof }, state };
};

/**
 * `stored` is the account as the server holds it now. "wrong-key": the current passphrase does not
 * open it, or it opens another AK than the open account's; "damaged": its state does not open or
 * does not merge with this device's; "rolled-back": the server served a box that its state or
 * this device's names as replaced. Every key derived from either passphrase and the copy of AK
 * opened from the server's box are overwritten before this returns.
 */
export const changePassphrase = (
  opened: ChangingAccount,
  stored: Stored,
  passphrases: { current: string; next: string },
  secretKey: Uint8Array,
  deps: ChangeDeps = {},
): Result<PassphraseChanged, UnlockError> => {
  const derive = deps.derive ?? passphraseKeys;
  const current = derive(passphrases.current, stored.accountSalt, secretKey, opened.accountId);
  try {
    const served = unlockWithPassphrase(stored, passphrases.current, secretKey, () => current);
    if (!served.ok) return served;
    const own = constantTimeEqual(served.value.accountKey, opened.accountKey);
    // This copy of AK only showed whose box it is: the open account keeps its own
    served.value.accountKey.fill(0);
    if (!own) return err("wrong-key");
    const merged = mergeStates(opened.state, served.value.state);
    if (!merged.ok) return err("damaged");
    // Asked again with what this device knows: a server that plays the old state back with the
    // replaced box does not get the replaced passphrase taken for the current one
    if (isRetiredBox(merged.value, stored.unlock.passphrase)) return err("rolled-back");
    const accountSalt = (deps.random ?? randomBytes)(ACCOUNT_SALT_LENGTH);
    const next = derive(passphrases.next, accountSalt, secretKey, opened.accountId);
    const signer = ed25519KeyPair(current.login).secretKey;
    return ok(swapOf(opened, stored, merged.value, next, signer, accountSalt));
  } finally {
    current.unlock.fill(0);
    current.login.fill(0);
  }
};
