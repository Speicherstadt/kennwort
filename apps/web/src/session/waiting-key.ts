/**
 * New Secret Keys the server was asked to take (P-12) and this device does not know yet whether it
 * did: the connection may break or the page close before the answer. Each lies next to the
 * remembered device account (device.ts) from before the request until an unlock shows which one
 * counts. The account's salt tells: every renewal makes a new one. Like the Secret Key there, none
 * of them unlocks anything alone.
 */
import { bytes, type Derive, encodeBytes } from "@kennwort/core";
import {
  constantTimeEqual,
  formatSecretKey,
  parseSecretKey,
  passphraseKeys,
} from "@kennwort/crypto";
import { type DeviceStorage, readDevice, rememberDevice, renewedSalt } from "./device.ts";

export type WaitingKey = {
  accountId: string;
  secretKey: Uint8Array;
  /** The account's salt that came with this Secret Key */
  salt: Uint8Array;
  /** What the device remembers of the account until it is clear */
  known: Uint8Array;
  /** When it was put here, in milliseconds */
  at: number;
};

/** A Secret Key with the salt that names it */
type NewKey = Pick<WaitingKey, "secretKey" | "salt">;

const KEY = "kennwort-device-waiting";
/** So long a request may still reach the server after the device gave up on it */
export const UNDER_WAY_MS = 2 * 60_000;
/** So long a new Secret Key waits while the device remembers another account */
export const GIVE_BACK_MS = 30 * 24 * 60 * 60_000;

const parsed = (value: unknown): WaitingKey[] => {
  const raw = (value ?? {}) as Record<keyof WaitingKey, unknown>;
  const { accountId, at } = raw;
  const secretKey = parseSecretKey(String(raw.secretKey));
  const known = parseSecretKey(String(raw.known));
  const salt = bytes().safeParse(raw.salt);
  return typeof accountId === "string" &&
    typeof at === "number" &&
    secretKey.ok &&
    known.ok &&
    salt.success
    ? [{ accountId, secretKey: secretKey.value, salt: salt.data, known: known.value, at }]
    : [];
};

const readAll = (storage: DeviceStorage | undefined): WaitingKey[] => {
  try {
    const raw: unknown = JSON.parse(storage?.getItem(KEY) ?? "[]");
    return Array.isArray(raw) ? raw.flatMap(parsed) : [];
  } catch {
    return [];
  }
};

/** Whether the storage took it */
const writeAll = (storage: DeviceStorage | undefined, all: readonly WaitingKey[]) => {
  const text = JSON.stringify(
    all.map(({ accountId, secretKey, salt, known, at }) => ({
      accountId,
      secretKey: formatSecretKey(secretKey),
      salt: encodeBytes(salt),
      known: formatSecretKey(known),
      at,
    })),
  );
  try {
    if (all.length === 0) storage?.removeItem(KEY);
    else storage?.setItem(KEY, text);
    return storage !== undefined && (all.length === 0 || storage.getItem(KEY) === text);
  } catch {
    return false;
  }
};

export const waitingFor = (storage: DeviceStorage | undefined, accountId: string) =>
  readAll(storage).filter((w) => w.accountId === accountId);

/** Before the request: false if the device cannot keep it, then nothing may be sent */
export const addWaiting = (storage: DeviceStorage | undefined, waiting: WaitingKey) =>
  writeAll(storage, [...readAll(storage), waiting]);

/** The account's waiting keys go, except those `keep` names */
export const dropWaiting = (
  storage: DeviceStorage | undefined,
  accountId: string,
  keep: (waiting: WaitingKey) => boolean = () => false,
) => {
  const all = readAll(storage);
  const rest = all.filter((w) => w.accountId !== accountId || keep(w));
  if (rest.length < all.length) writeAll(storage, rest);
};

/** The waiting key that belongs to this salt, if one does */
export const waitingWith = <T extends NewKey>(waiting: readonly T[], salt: Uint8Array) =>
  waiting.find((w) => constantTimeEqual(w.salt, salt));

/**
 * The new Secret Keys this device has for the account while its person has only the old recovery
 * kit: the waiting ones, and the remembered one until the new kit is saved
 */
export const newKeysOf = (storage: DeviceStorage | undefined, accountId: string): NewKey[] => {
  const salt = renewedSalt(storage, accountId);
  const device = readDevice(storage);
  return [
    ...waitingFor(storage, accountId),
    ...(salt && device ? [{ secretKey: device.secretKey, salt }] : []),
  ];
};

/**
 * Derives with the new Secret Key where the server names its salt, else with the given one, and
 * says which one it took
 */
export const withWaiting =
  (
    waiting: readonly NewKey[],
    derive: Derive = passphraseKeys,
    took: (secretKey: Uint8Array) => void = () => {},
  ): Derive =>
  (passphrase, salt, secretKey, accountId) => {
    const key = waitingWith(waiting, salt)?.secretKey ?? secretKey;
    took(key);
    return derive(passphrase, salt, key, accountId);
  };

/**
 * Another account is about to be remembered instead of this device's. While the new recovery kit of
 * the one here is not saved, its Secret Key exists nowhere else: it goes to the waiting ones first.
 * False if the storage does not take it; then the account here must stay
 */
export const setAside = (storage: DeviceStorage | undefined, next: string, now: number) => {
  const device = readDevice(storage);
  const salt = device && renewedSalt(storage, device.accountId);
  if (!salt || device.accountId === next) return true;
  return addWaiting(storage, { ...device, salt, known: device.secretKey, at: now });
};

/**
 * Another account was opened on this device while a new Secret Key waited. The remembered account is
 * never replaced: its person was not told to keep the kit at hand. Only a device that knows none any
 * more gets the waiting one back. Until then its account ID and earlier Secret Key lead in
 * (withWaiting); after 30 days the waiting key goes
 */
export const giveBack = (storage: DeviceStorage | undefined, now: number) => {
  const all = readAll(storage);
  if (all.length === 0) return;
  const device = readDevice(storage);
  const left = all.filter((w) => w.accountId === device?.accountId || now - w.at < GIVE_BACK_MS);
  if (left.length < all.length) writeAll(storage, left);
  const back = left.at(-1);
  const id = bytes(16).safeParse(back?.accountId);
  if (!device && back && id.success) rememberDevice(storage, id.data, back.known);
};
