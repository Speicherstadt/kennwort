/**
 * What the session does with what the device remembers (device.ts) and with the new Secret Keys that
 * wait for the server's word (waiting-key.ts)
 */
import type { NewSecretKey } from "@kennwort/client/account/renewal.ts";
import { bytes, type Derive, encodeBytes, type Stored } from "@kennwort/core";
import { createSignal } from "solid-js";
import type { CutShort } from "./cut-short.ts";
import {
  type DeviceAccount,
  forgetDevice,
  isKitMissing,
  readDevice,
  rememberDevice,
  sameDevice,
} from "./device.ts";
import type { SessionDeps } from "./session.ts";
import {
  addWaiting,
  dropWaiting,
  giveBack,
  UNDER_WAY_MS,
  waitingFor,
  waitingWith,
  withWaiting,
} from "./waiting-key.ts";

export const deviceMemory = (
  { storage, copy, now = Date.now }: SessionDeps,
  cutShort: Pick<CutShort, "keep" | "clear">,
) => {
  /** A renewal of this account ended without its new recovery kit on screen */
  const onCut = (accountId: string) =>
    cutShort.keep(accountId, { kind: "kit", finished: 0, total: 1 });
  giveBack(storage, now());
  const [device, setDevice] = createSignal<DeviceAccount | undefined>(readDevice(storage));
  const read = () => void setDevice(readDevice(storage));
  /** The copy of another account goes first */
  const keep = (accountId: Uint8Array, secretKey: Uint8Array, kitMissing: boolean) => {
    rememberDevice(storage, accountId, secretKey, kitMissing);
    read();
    void copy?.useAccount(encodeBytes(accountId));
  };
  /**
   * The Secret Key that counts: none waits any more, once the storage has this one. `kitMissing`:
   * it is a renewed one and nobody saved the new recovery kit yet
   */
  const remember = (accountId: Uint8Array, secretKey: Uint8Array, kitMissing = false) => {
    keep(accountId, secretKey, kitMissing);
    const id = encodeBytes(accountId);
    if (sameDevice(readDevice(storage), { accountId: id, secretKey })) dropWaiting(storage, id);
  };
  const waits = (accountId: string) => waitingFor(storage, accountId).length > 0;
  const knows = (accountId: string) =>
    readDevice(storage)?.accountId === accountId || waits(accountId);
  /** The server still has the old keys. One just sent may yet reach it: it waits on */
  const notTaken = (accountId: string) => {
    if (!waits(accountId)) return;
    dropWaiting(storage, accountId, (w) => now() - w.at < UNDER_WAY_MS);
    onCut(accountId);
  };
  /** What the session offers the page that renews keys, and signing out */
  const forRenewal = {
    /** For one renewal: where the new Secret Key waits, and which one a salt belongs to */
    renewal: (accountId: Uint8Array, known: Uint8Array, derive?: Derive) => {
      const id = encodeBytes(accountId);
      return {
        keep: (made: NewSecretKey) =>
          addWaiting(storage, {
            accountId: id,
            secretKey: made.secretKey,
            salt: made.accountSalt,
            known,
            at: now(),
          }),
        derive: withWaiting(waitingFor(storage, id), derive),
      };
    },
    /** Whether a renewal may have made a new recovery kit that nobody saved yet */
    kitMissing: () => {
      const id = device()?.accountId;
      return id !== undefined && (waits(id) || isKitMissing(storage, id));
    },
    kitSaved: () => {
      const saved = readDevice(storage);
      const id = bytes(16).safeParse(saved?.accountId);
      if (saved && id.success) rememberDevice(storage, id.data, saved.secretKey);
    },
  };
  return {
    device,
    forRenewal,
    read,
    remember,
    notTaken,
    /** False once this device was signed out: then it keeps nothing of the account any more */
    knows,
    /** This device is signed out, or the account deleted: all of it goes, the waiting keys too */
    signOut: () => {
      const id = device()?.accountId;
      if (id) dropWaiting(storage, id);
      if (id) cutShort.clear(id);
      forgetDevice(storage);
    },
    /** What the storage holds now: another tab may have renewed the keys since this one opened */
    current: () => {
      const [shown, stored] = [device(), readDevice(storage)];
      return stored?.accountId === shown?.accountId ? stored : shown;
    },
    /** Locked or signed out: a device that knows no account gets a waiting one back */
    locked: () => {
      giveBack(storage, now());
      read();
    },
    /**
     * An account renewed while another one is open (renewed.ts): its new Secret Key waits, now the
     * only one. The device goes on remembering the open account
     */
    keepWaiting: (accountId: Uint8Array, secretKey: Uint8Array, salt: Uint8Array) => {
      const id = encodeBytes(accountId);
      const waiting = { accountId: id, secretKey, salt, known: secretKey, at: now() };
      if (addWaiting(storage, waiting))
        dropWaiting(storage, id, (w) => sameDevice({ ...w, secretKey: w.known }, waiting));
    },
    /**
     * Unlocked with the passphrase; true if a waiting Secret Key turned out to be the one that
     * counts. The offline copy shows nothing about the server: then every key stays
     */
    unlocked: (accountId: Uint8Array, secretKey: Uint8Array, stored: Stored | undefined) => {
      const id = encodeBytes(accountId);
      const taken = stored && waitingWith(waitingFor(storage, id), stored.accountSalt);
      if (taken) {
        remember(accountId, taken.secretKey, true);
        onCut(id);
      } else {
        keep(accountId, secretKey, isKitMissing(storage, id));
        if (stored) notTaken(id);
      }
      return taken !== undefined;
    },
  };
};

export type DeviceMemory = ReturnType<typeof deviceMemory>;
