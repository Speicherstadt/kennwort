/**
 * Pulling a vault anew while the app is open (P-21): the account's live channel names a vault that
 * has a new version, and the device pulls and checks it as at every load. Changes that come in a
 * burst (a rotation writes every entry) are one pull that runs and one that follows it.
 */
import type { Pulled } from "@kennwort/core";
import type { VaultState } from "./entry-store.ts";

type Deps = {
  states: () => readonly VaultState[];
  current: (vaultIdText: string) => VaultState | undefined;
  pullNow: (state: VaultState) => Promise<Pulled | undefined>;
};

export const entryLive = ({ states, current, pullNow }: Deps) => {
  const running = new Map<string, Promise<void>>();
  /** The vaults a change came in for while their pull ran: one more pull follows */
  const again = new Set<string>();
  const pullOne = (vaultIdText: string): Promise<void> => {
    const now = running.get(vaultIdText);
    if (now) {
      again.add(vaultIdText);
      return now;
    }
    const pulls = async () => {
      do {
        again.delete(vaultIdText);
        const state = current(vaultIdText);
        if (state) await pullNow(state);
      } while (again.has(vaultIdText));
      running.delete(vaultIdText);
    };
    // Started a tick later, so it is in the map before it can take itself out again
    const done = Promise.resolve().then(pulls);
    running.set(vaultIdText, done);
    return done;
  };
  return {
    /** Pulls one vault anew, or every vault without an ID; a vault this device has not, not at all */
    pullVault: async (vaultIdText?: string): Promise<void> => {
      const ids = vaultIdText === undefined ? states().map((s) => s.vault.idText) : [vaultIdText];
      await Promise.all(ids.map(pullOne));
    },
  };
};
