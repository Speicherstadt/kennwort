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
import type { Session } from "../session/session.ts";

export type { PassphraseApi };
export type ChangeError = PassphraseError | "locked";

export const changeOwnPassphrase = async (
  api: PassphraseApi,
  session: Session,
  passphrases: { current: string; next: string },
  derive?: Derive,
): Promise<{ ok: true } | { ok: false; error: ChangeError }> => {
  const opened = session.opened();
  const device = session.device();
  if (!opened || !device || encodeBytes(opened.accountId) !== device.accountId)
    return { ok: false, error: "locked" };
  const done = await changeAccountPassphrase(api, opened, {
    ...passphrases,
    secretKey: device.secretKey,
    derive,
  });
  if (!done.ok) return done;
  await session.passphraseChanged(done.value);
  return { ok: true };
};
