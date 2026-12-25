/**
 * A new account (setup, invitation) gets a session at once, so its device proves the new sign-in key
 * for this server's own address (docs/sicherheitsdesign.md, F-03, P-01, P-08): a foreign server a
 * device is connected to cannot enrol it here and keep the session.
 */
import { bytes, checkAnswer, ServerAddressWire } from "@kennwort/core";
import type { SecurityEvents } from "./security-events.ts";

/** What a device of before does not send */
export const enrolmentProof = {
  server: ServerAddressWire.optional(),
  signature: bytes(65).optional(),
};

type Enrolment = {
  accountId: string;
  loginPublicKey: Uint8Array;
  server?: string | undefined;
  signature?: Uint8Array | undefined;
};

/** Why the account is not taken; asked once the code or token is right, before it is used up */
export const enrolmentRefusal = (
  deps: { origin: string; security?: SecurityEvents },
  { accountId, loginPublicKey, server, signature }: Enrolment,
  address: string,
): { error: string; status: 400 | 409 } | undefined => {
  if (server === undefined || signature === undefined)
    return { error: "client-outdated", status: 400 };
  const checked = checkAnswer(loginPublicKey, deps.origin, {
    way: "enrol",
    signature,
    signedFor: server,
    accountId,
    challenge: loginPublicKey,
  });
  if (checked === "ok") return undefined;
  if (checked === "denied") return { error: "invalid", status: 400 };
  deps.security?.signedForOther({
    accountId: accountId,
    address,
    signedFor: server,
    expected: deps.origin,
  });
  return { error: "other-address", status: 409 };
};
