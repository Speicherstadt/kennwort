/** Unlocking with the passphrase (P-03), with the server or from the offline copy (P-22) */
import { closeAccount } from "@kennwort/client/session/closing.ts";
import {
  playedBack,
  signInAndUnlock as signInAndUnlockOnline,
} from "@kennwort/client/session/unlock.ts";
import { bytes, encodeBytes, type Stored } from "@kennwort/core";
import type { BiometricUnlock } from "../mobile/biometric.ts";
import { readDevice, sameDevice } from "./device.ts";
import type { DeviceMemory } from "./device-memory.ts";
import { keepAccount, unlockFromCopy, withKeptState } from "./offline-unlock.ts";
import type { PasskeyUnlock } from "./passkey.ts";
import type { Opened, Outcome, SessionDeps } from "./session.ts";
import { withWaiting } from "./waiting-key.ts";

type Unlock = { opened: Opened; stored?: Stored };

/**
 * Signs in with the sign-in key (P-02), loads the ciphertexts and opens them (P-03), with the state
 * this device kept merged in. A server that does not answer at all leaves the offline copy. A box
 * of AK that the merged state saw replaced by a new passphrase is played back: locked (issue #185).
 */
const signInAndUnlock = async (
  deps: SessionDeps,
  accountId: Uint8Array,
  passphrase: string,
  secretKey: Uint8Array,
): Promise<Outcome<Unlock>> => {
  const { api, copy, derive } = deps;
  // The same sign-in and unlock as the extension's (packages/client/src/session/unlock.ts)
  const online = await signInAndUnlockOnline(api, accountId, passphrase, secretKey, derive);
  if (!online.ok && online.error === "unreachable") {
    if (!copy) return { ok: false, error: "unexpected" };
    const opened = await unlockFromCopy(copy, accountId, passphrase, secretKey, derive);
    return opened.ok ? { ok: true, value: { opened: opened.value } } : opened;
  }
  if (!online.ok) return online;
  const { opened, stored } = online.value;
  const value = await withKeptState(copy, accountId, opened);
  if (playedBack(value.state, stored)) {
    opened.accountKey.fill(0);
    return { ok: false, error: "rolled-back" };
  }
  return { ok: true, value: { opened: { ...opened, ...value }, stored } };
};

type Parts = {
  open: (value: Opened) => void;
  passkey: Pick<PasskeyUnlock, "forget">;
  biometric: Pick<BiometricUnlock, "end" | "passphraseTyped"> | undefined;
};

/**
 * Unlocks with the passphrase and the Secret Key this device remembers, or the account ID and
 * Secret Key typed on a new device; the device then remembers them. If a new Secret Key waits for
 * the server's word (waiting-key.ts), this shows which one counts
 */
export const unlockWith = (
  deps: SessionDeps,
  memory: DeviceMemory,
  { open, passkey, biometric }: Parts,
) => {
  const { storage, copy } = deps;
  /** Opens the account with what the server or the copy gave */
  const finish = ({ opened, stored }: Unlock, secretKey: Uint8Array) => {
    const renewed = memory.unlocked(opened.accountId, secretKey, stored);
    open(opened);
    if (renewed) {
      // As after a renewal whose answer came (renewed.ts): what the old keys opened goes
      passkey.forget();
      void biometric?.end("renewed");
      void copy?.forget();
      void copy?.useAccount(encodeBytes(opened.accountId));
    } else void biometric?.passphraseTyped(opened, stored);
    if (stored) void keepAccount(copy, stored, opened);
  };
  const unlock = async (
    passphrase: string,
    secretKey?: Uint8Array,
    accountIdText?: string,
  ): Promise<Outcome<true>> => {
    const known = memory.current();
    const before = readDevice(storage);
    const key = secretKey ?? known?.secretKey;
    const id = bytes(16).safeParse(accountIdText ?? known?.accountId);
    if (!key || !id.success) return { ok: false, error: "wrong-passphrase" };
    const idText = encodeBytes(id.data);
    // The person may type the Secret Key of the old kit: the one that opened is remembered
    const used = { key };
    const derive = withWaiting(memory.newKeysOf(idText), deps.derive, (took) => {
      used.key = took;
    });
    const result = await signInAndUnlock({ ...deps, derive }, id.data, passphrase, key);
    // Renewed meanwhile (renewed.ts): the key used here is the old one and must not come back
    const after = readDevice(storage);
    if (after?.accountId === idText && !sameDevice(before, after)) {
      if (result.ok) closeAccount(result.value.opened);
      return unlock(passphrase, after.secretKey, after.accountId);
    }
    if (!result.ok) return result;
    finish(result.value, used.key);
    return { ok: true, value: true };
  };
  return unlock;
};
