/**
 * What the session does with what the device remembers (device.ts) and with the new Secret Keys that
 * wait for the server's word (waiting-key.ts)
 */
import type { NewSecretKey } from "@kennwort/client/account/renewal.ts";
import { type Derive, encodeBytes, type Stored } from "@kennwort/core";
import { createSignal } from "solid-js";
import type { CutShort } from "./cut-short.ts";
import { type DeviceAccount, readDevice, rememberDevice, sameDevice } from "./device.ts";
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
  cutShort: Pick<CutShort, "keep">,
) => {
  /** A renewal of this account ended without its new recovery kit on screen */
  const onCut = (accountId: string) =>
    cutShort.keep(accountId, { kind: "kit", finished: 0, total: 1 });
  giveBack(storage, now());
  const [device, setDevice] = createSignal<DeviceAccount | undefined>(readDevice(storage));
  const read = () => void setDevice(readDevice(storage));
  /** The copy of another account goes first */
  const keep = (accountId: Uint8Array, secretKey: Uint8Array) => {
    rememberDevice(storage, accountId, secretKey);
    read();
    void copy?.useAccount(encodeBytes(accountId));
  };
  /** The Secret Key that counts: none waits any more, once the storage has this one */
  const remember = (accountId: Uint8Array, secretKey: Uint8Array) => {
    keep(accountId, secretKey);
    const id = encodeBytes(accountId);
    if (sameDevice(readDevice(storage), { accountId: id, secretKey })) dropWaiting(storage, id);
  };
  /** The server still has the old keys. One just sent may yet reach it: it waits on */
  const notTaken = (accountId: string) => {
    if (waitingFor(storage, accountId).length === 0) return;
    dropWaiting(storage, accountId, (w) => now() - w.at < UNDER_WAY_MS);
    onCut(accountId);
  };
  return {
    device,
    read,
    remember,
    notTaken,
    /** What the storage holds now: another tab may have renewed the keys since this one opened */
    current: () => {
      const [shown, stored] = [device(), readDevice(storage)];
      return stored?.accountId === shown?.accountId ? stored : shown;
    },
    /** Locked or signed out: another account's waiting key takes the lock screen back */
    locked: () => {
      giveBack(storage, now());
      read();
    },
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
    /**
     * An account renewed while another one is open (renewed.ts): its new Secret Key waits, now the
     * only one, until that one is locked. The open account's pages use `device`
     */
    rememberAfterLock: (accountId: Uint8Array, secretKey: Uint8Array, salt: Uint8Array) => {
      const id = encodeBytes(accountId);
      const waiting = { accountId: id, secretKey, salt, known: secretKey, at: now() };
      if (addWaiting(storage, waiting)) dropWaiting(storage, id, (w) => sameDevice(w, waiting));
    },
    /**
     * Unlocked with the passphrase; true if a waiting Secret Key turned out to be the one that
     * counts. The offline copy shows nothing about the server: then every key stays
     */
    unlocked: (accountId: Uint8Array, secretKey: Uint8Array, stored: Stored | undefined) => {
      const id = encodeBytes(accountId);
      const taken = stored && waitingWith(waitingFor(storage, id), stored.accountSalt);
      if (taken) {
        remember(accountId, taken.secretKey);
        onCut(id);
      } else {
        keep(accountId, secretKey);
        if (stored) notTaken(id);
      }
      return taken !== undefined;
    },
  };
};

export type DeviceMemory = ReturnType<typeof deviceMemory>;
