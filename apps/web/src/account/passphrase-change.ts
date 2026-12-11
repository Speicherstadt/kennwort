/**
 * Changing the passphrase in the web app (issue #185, P-03), without any interface: the change
 * made and sent (changeAccountPassphrase), then the open account and the offline copy brought to
 * the new stand. Only the account this device unlocks with the passphrase has one to change, not
 * another company's on screen (K-605).
 */
import {
  changeAccountPassphrase,
  type PassphraseApi,
  type PassphraseError,
} from "@kennwort/client/account/passphrase.ts";
import { type Derive, encodeBytes } from "@kennwort/core";
import type { Opened, Session } from "../session/session.ts";

export type { PassphraseApi };
/** "other-company": another company of the account is on screen (K-605); the passphrase is the own one's */
export type ChangeError = PassphraseError | "locked" | "other-company";

export const changeOwnPassphrase = async (
  api: PassphraseApi,
  session: Pick<Session, "device" | "passphraseChanged"> & { opened: () => Opened | undefined },
  passphrases: { current: string; next: string },
  derive?: Derive,
): Promise<{ ok: true } | { ok: false; error: ChangeError }> => {
  const opened = session.opened();
  const device = session.device();
  if (!opened || !device) return { ok: false, error: "locked" };
  if (encodeBytes(opened.accountId) !== device.accountId)
    return { ok: false, error: "other-company" };
  const done = await changeAccountPassphrase(api, opened, {
    ...passphrases,
    secretKey: device.secretKey,
    derive,
  });
  if (!done.ok) return done;
  await session.passphraseChanged(done.value);
  return { ok: true };
};
