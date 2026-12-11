/**
 * What changes the open account's state without opening it anew: the state written back
 * (state-sync.ts) and the account after a new passphrase (issue #185).
 */
import type { PassphraseDone } from "@kennwort/client/account/passphrase.ts";
import type { Opened, stateUpdater } from "@kennwort/client/session/open-account.ts";
import { encodeBytes, mergeStates } from "@kennwort/core";
import { type AccountCopy, keepAccount } from "./offline-unlock.ts";

/**
 * The account after its passphrase changed (issue #185), with the same AK and session: its state
 * names the replaced box, and the offline copy gets the new box, so the old passphrase opens it no
 * more. Locked or another account on screen meanwhile: the next unlock fetches both.
 */
const openChanged =
  (
    copy: AccountCopy | undefined,
    opened: () => Opened | undefined,
    setOpened: (value: Opened) => void,
  ) =>
  async ({ opened: next, stored }: PassphraseDone) => {
    const latest = opened();
    if (!latest || encodeBytes(latest.accountId) !== encodeBytes(next.accountId)) return;
    const merged = mergeStates(latest.state, next.state);
    const value = { ...latest, state: merged.ok ? merged.value : next.state };
    setOpened(value);
    await keepAccount(copy, stored, value);
  };

export const stateChanges = (
  copy: AccountCopy | undefined,
  opened: () => Opened | undefined,
  setOpened: (value: Opened) => void,
  updateState: ReturnType<typeof stateUpdater>,
) => ({
  /** Changes the account state and writes it back merged with the server's (state-sync.ts) */
  updateState,
  /** After a new passphrase (issue #185) */
  passphraseChanged: openChanged(copy, opened, setOpened),
});
