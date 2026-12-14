/**
 * The vaults the app shows, loaded once the account is open and again after a change. An account
 * that is certified but has no vault yet gets its personal vault on the first load (K-305).
 */

import {
  type CreateError,
  type Loaded,
  loadVaults,
  newVault,
  type VaultDeps,
} from "@kennwort/client/vaults/vaults.ts";
import { m } from "@kennwort/ui";
import { createSignal } from "solid-js";
import type { Session } from "../session/session.ts";

export type VaultsShown =
  | { state: "loading" }
  | { state: "failed"; error: "unreachable" | "untrusted" }
  | ({ state: "ready" } & Loaded);

export const createVaultStore = (
  api: VaultDeps,
  session: Session,
  /**
   * Called with every load that succeeded: the entries load from the vaults it opened; a reload
   * ends once it has, so a change that reloads finds the entries of the vaults as they now are
   */
  onLoaded: (loaded: Loaded) => void | Promise<void> = () => {},
) => {
  const [shown, setShown] = createSignal<VaultsShown>({ state: "loading" });
  /**
   * The names this device read while the account is open: a vault deleted since then still has
   * one for the notification that tells of it (issue #177)
   */
  const names = new Map<string, string>();
  let personalTried = false;
  /** Only the newest load shows: an older answer that arrives later is dropped */
  let generation = 0;
  /** Loads the vaults anew; gives what it loaded, nothing when it failed or a newer load won */
  const reload = async (): Promise<Loaded | undefined> => {
    const mine = ++generation;
    const loaded = await loadVaults(api, session);
    if (mine !== generation) return undefined;
    if (!loaded.ok) {
      setShown({ state: "failed", error: loaded.error });
      return undefined;
    }
    if (needsPersonal(loaded.value) && !personalTried) {
      const made = await newVault(api, session, m.vaults_personal_name(), true);
      // An account whose keys are not confirmed yet tries again on a later load
      personalTried = made.ok || made.error !== "uncertified";
      if (made.ok || made.error === "exists") return reload();
    }
    for (const vault of loaded.value.vaults) if (vault.name) names.set(vault.idText, vault.name);
    setShown({ state: "ready", ...loaded.value });
    await onLoaded(loaded.value);
    return loaded.value;
  };
  /**
   * The personal vault only for an account that never saw a vault: if the server lists none of the
   * vaults this account remembers, it hides them, and a new vault would cover that up
   */
  const needsPersonal = (loaded: Loaded) =>
    loaded.vaults.length === 0 &&
    loaded.refused.length === 0 &&
    Object.keys(session.opened()?.state.logs ?? { seen: true }).length === 0;
  const create = async (name: string): Promise<CreateError | undefined> => {
    const made = await newVault(api, session, name);
    if (!made.ok) return made.error;
    await reload();
    return undefined;
  };
  /** A change to a vault's members, then the vault anew: also after "stale", to try again on it */
  const change = async <E extends string>(
    run: () => Promise<{ ok: true } | { ok: false; error: E }>,
  ): Promise<E | undefined> => {
    const done = await run();
    await reload();
    return done.ok ? undefined : done.error;
  };
  return { shown, reload, create, change, nameOf: (id: string) => names.get(id) };
};

export type VaultStore = ReturnType<typeof createVaultStore>;
