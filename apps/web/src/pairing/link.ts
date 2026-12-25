/**
 * The link the new device's QR code holds (P-04): pairing ID, the fingerprint of its one-time key,
 * the pairing secret and the address of the server it is connected to, all in the fragment of the server's /link page, which no server sees.
 * A camera app opens it on the unlocked device; it can also be pasted. Reading checks every
 * length, so a malformed code becomes "not a pairing link" and never reaches the crypto.
 */
import { bytes, encodeBytes, ServerAddressWire, serverAddress } from "@kennwort/core";

export type PairingLink = {
  id: string;
  fingerprint: Uint8Array;
  secret: Uint8Array;
  /** The server the new device is connected to; a device of before names none */
  server: string | undefined;
};
/** The link a device of this version shows */
export type NewDeviceLink = PairingLink & { server: string };

export const pairingLink = (pairing: NewDeviceLink) =>
  `${pairing.server}/link#${new URLSearchParams({
    id: pairing.id,
    fp: encodeBytes(pairing.fingerprint),
    r: encodeBytes(pairing.secret),
    s: pairing.server,
  })}`;

const fragmentOf = (text: string) => {
  const trimmed = text.trim();
  const at = trimmed.indexOf("#");
  return at === -1 ? trimmed : trimmed.slice(at + 1);
};

export const readPairingLink = (text: string): PairingLink | undefined => {
  const params = new URLSearchParams(fragmentOf(text));
  const id = params.get("id");
  const fingerprint = bytes(32).safeParse(params.get("fp"));
  const secret = bytes(32).safeParse(params.get("r"));
  const server = ServerAddressWire.optional().safeParse(params.get("s") ?? undefined);
  return id && fingerprint.success && secret.success && server.success
    ? { id, fingerprint: fingerprint.data, secret: secret.data, server: server.data }
    : undefined;
};

export type LinkRefusal = "other-server" | "link-outdated";

/**
 * Why this device, connected to `own`, answers no such link: a foreign server the new device is
 * connected to could pass the pairing on to this one and take the session the confirmation gives
 */
export const linkRefusal = (own: string, link: PairingLink): LinkRefusal | undefined => {
  if (link.server === undefined) return "link-outdated";
  return link.server === serverAddress(own) ? undefined : "other-server";
};
