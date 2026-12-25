/**
 * Adding a device (P-04): the new device's one-time X-Wing key has a fingerprint of its own label,
 * which the QR code carries, and both devices show the same comparison code over that key and the
 * package before the device is admitted. Before the unlocked device wraps anything, the person types
 * the entry code the new device shows beside its QR code (issue 175): a click on a link someone
 * sent is not enough to hand out the account.
 *
 *   fp   = SHA-512/256(enc("kennwort/fp-device/v1", pk))
 *   code = SHA-512/256(enc("kennwort/device/v1", pk, package)), its first four bytes as a number
 *          (big-endian) mod 10⁶, written as six digits
 *   entry = SHA-512/256(enc("kennwort/device-entry/v2", pk, r, server)), written the same way; r is
 *           the pairing secret from the QR code, server the address the device is connected to (each
 *           device takes its own), so the code fails across two servers. v1 did not name it
 */
import { sha512_256 } from "@noble/hashes/sha2.js";
import { encode } from "./encoding.ts";

export const deviceFingerprint = (xwingPublicKey: Uint8Array) =>
  sha512_256(encode("kennwort/fp-device/v1", xwingPublicKey));

const sixDigits = (hash: Uint8Array) => {
  const value = hash.subarray(0, 4).reduce((number, byte) => number * 256 + byte, 0);
  return String(value % 1_000_000).padStart(6, "0");
};

export const deviceCode = (xwingPublicKey: Uint8Array, pkg: Uint8Array) =>
  sixDigits(sha512_256(encode("kennwort/device/v1", xwingPublicKey, pkg)));

export const deviceEntryCode = (
  xwingPublicKey: Uint8Array,
  pairingSecret: Uint8Array,
  server: string,
) =>
  sixDigits(sha512_256(encode("kennwort/device-entry/v2", xwingPublicKey, pairingSecret, server)));
