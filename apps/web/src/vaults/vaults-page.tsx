/**
 * Team → Vaults (K-305, K-608): Master-Detail access management without groups.
 * Responsive via container queries: 3 columns (>= 1020px), 2 columns (600–1020px), and single
 * level list/detail navigation (< 600px). Every change is signed by a manager's device.
 */
import type { ShownEntry } from "@kennwort/client/entries/entries.ts";
import type { LifeError } from "@kennwort/client/vaults/vault-life.ts";
import { personalVaultId, type Vault } from "@kennwort/client/vaults/vaults.ts";
import { encodeBytes } from "@kennwort/core";
import { cn, Icon, m } from "@kennwort/ui";
import { Check } from "@kennwort/ui/icons";
import { createEffect, createSignal, Match, onCleanup, onSettled, Show, Switch } from "solid-js";
import type { Navigation } from "../navigation.ts";
import { routePath } from "../routes.ts";
import type { Session } from "../session/session.ts";
import { createVaultRequestsState, type DialogApi } from "./dialog-state.ts";
import type { Exits } from "./exit.ts";
import { createVaultActions, type VaultActions } from "./vault-actions.ts";
import { CreateVaultDialog, RemoveMemberDialog, UntilMemberDialog } from "./vault-dialogs.tsx";
import { DeleteVaultDialog, RenameVaultDialog } from "./vault-life-dialogs.tsx";
import { VaultList } from "./vault-list.tsx";
import type { VaultMember } from "./vault-members.ts";
import { createVaultPick, VaultPane, type VaultPaneProps } from "./vault-pane.tsx";
import type { VaultStore } from "./vault-store.ts";

type AccessToast = { text: string; undo?: () => void };

const alertClass = "m-6 rounded-lg border border-danger px-3 py-2 text-[13px] text-danger";

const AccessToastBar = (props: { toast: AccessToast | undefined; onDismiss: () => void }) => (
  <Show when={props.toast}>
    {(shown) => (
      <div
        role="status"
        aria-live="polite"
        class="absolute bottom-4.5 left-1/2 z-30 flex max-w-[calc(100%-24px)] -translate-x-1/2 items-center gap-3 rounded-[10px] bg-primary px-3.5 py-2 text-[13px] whitespace-nowrap text-primary-foreground shadow-lg"
      >
        <Icon icon={Check} size={15} class="shrink-0 text-success" />
        <span>{shown().text}</span>
        <Show when={shown().undo}>
          {(undo) => (
            <button
              type="button"
              class="cursor-pointer font-semibold underline underline-offset-2"
              onClick={() => {
                undo()();
                props.onDismiss();
              }}
            >
              {m.vault_access_toast_undo()}
            </button>
          )}
        </Show>
      </div>
    )}
  </Show>
);

const createFeedback = () => {
  const [toast, setToast] = createSignal<AccessToast>();
  const [flashed, setFlashed] = createSignal<ReadonlySet<string>>(new Set());
  const [justAdded, setJustAdded] = createSignal<ReadonlySet<string>>(new Set());
  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  let flashTimer: ReturnType<typeof setTimeout> | undefined;
  onCleanup(() => {
    clearTimeout(toastTimer);
    clearTimeout(flashTimer);
  });
  return {
    toast,
    dismissToast: () => setToast(undefined),
    flashed,
    justAdded,
    clearJustAdded: () => setJustAdded(new Set<string>()),
    showToast: (text: string, undo?: () => void) => {
      clearTimeout(toastTimer);
      setToast(undo ? { text, undo } : { text });
      toastTimer = setTimeout(() => setToast(undefined), 5000);
    },
    flashKeys: (keys: string[], markAdded = false) => {
      clearTimeout(flashTimer);
      setFlashed(new Set(keys));
      if (markAdded) setJustAdded(new Set(keys));
      flashTimer = setTimeout(() => setFlashed(new Set()), 1900);
    },
  };
};

/** Which of the vault's own dialogs is open (rename, delete), and how its change went */
const createVaultLife = () => {
  const [asked, setAsked] = createSignal<"rename" | "delete">();
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<LifeError>();
  return {
    asked,
    busy,
    error,
    ask: (what: "rename" | "delete" | undefined) => {
      setError(undefined);
      setAsked(what);
    },
    run: async (change: () => Promise<LifeError | undefined>) => {
      setBusy(true);
      setError(await change());
      setBusy(false);
    },
  };
};
type VaultLife = ReturnType<typeof createVaultLife>;

/** The dialogs of the vault on screen: a member's removal and time limit, the vault's rename and deletion */
const VaultDialogs = (props: {
  vault: Vault;
  entryCount: number;
  busy: boolean;
  actions: VaultActions;
  removing: VaultMember | undefined;
  limiting: VaultMember | undefined;
  life: VaultLife;
  onClose: () => void;
}) => {
  const shownName = () => props.vault.name ?? m.vaults_unnamed();
  return (
    <>
      <RemoveMemberDialog
        member={props.removing}
        vaultName={shownName()}
        entryCount={props.entryCount}
        busy={props.busy}
        onClose={props.onClose}
        onConfirm={(member) => void props.actions.remove(props.vault, member)}
      />
      <UntilMemberDialog
        member={props.limiting}
        vaultName={shownName()}
        busy={props.busy}
        onClose={props.onClose}
        onSave={(member, until) => void props.actions.until(props.vault, member, until)}
      />
      <RenameVaultDialog
        open={props.life.asked() === "rename"}
        name={props.vault.name ?? ""}
        busy={props.life.busy()}
        error={props.life.error()}
        onClose={props.onClose}
        onRename={(name) => props.life.run(() => props.actions.rename(props.vault, name))}
      />
      <DeleteVaultDialog
        open={props.life.asked() === "delete"}
        name={shownName()}
        entryCount={props.entryCount}
        peopleCount={props.vault.log.members.size}
        busy={props.life.busy()}
        error={props.life.error()}
        onClose={props.onClose}
        onDelete={(typed) =>
          props.life.run(() => props.actions.delete(props.vault, typed, shownName()))
        }
      />
    </>
  );
};

/** Which dialog of the vault on screen is open, and one way to close them all */
const createDialogs = () => {
  const [removing, setRemoving] = createSignal<VaultMember>();
  const [limiting, setLimiting] = createSignal<VaultMember>();
  const life = createVaultLife();
  const closeDialogs = () => {
    setRemoving(undefined);
    setLimiting(undefined);
    life.ask(undefined);
  };
  return { removing, setRemoving, limiting, setLimiting, life, closeDialogs };
};

const VaultsReady = (
  props: VaultPaneProps & {
    onLeaveVault: () => void;
    onCreate: () => void;
    removing: VaultMember | undefined;
    limiting: VaultMember | undefined;
    life: VaultLife;
    onCloseDialogs: () => void;
  },
) => {
  const pick = createVaultPick(props);
  // The back button leaves a vault too, also with a dialog open: what belongs to it must not go on
  // to act on the next one
  createEffect(pick.screen, () => props.onLeaveVault());

  return (
    <>
      <div class="grid min-h-0 flex-1 grid-cols-[264px_minmax(0,1fr)] @max-[1020px]:grid-cols-[232px_minmax(0,1fr)] @max-[600px]:grid-cols-1">
        <VaultList
          shared={pick.shared()}
          personal={pick.personal()}
          refused={props.ready.refused}
          selectedId={pick.active()?.idText}
          requestCount={(id) => props.requestsOf(id).length}
          onSelect={(id) => props.nav.go(routePath({ page: "vaults", vault: id }))}
          onCreate={props.onCreate}
          hiddenOnPhone={pick.pickedId() !== undefined}
        />
        <div class={cn("min-w-0 overflow-auto", !pick.pickedId() && "@max-[600px]:hidden")}>
          {/* Anew for every screen, so nothing chosen or open (the phone's sheet) outlives it */}
          <Show
            when={pick.active() && pick.screen()}
            keyed
            fallback={
              <p class="m-6 rounded-xl border border-dashed border-border px-4 py-8 text-center text-[13px] text-muted-foreground">
                {m.vaults_empty()}
              </p>
            }
          >
            <Show when={pick.active()}>
              {(vault) => (
                <VaultPane
                  {...props}
                  vault={vault()}
                  onAsk={props.life.ask}
                  onBack={() => props.nav.go(routePath({ page: "vaults" }))}
                />
              )}
            </Show>
          </Show>
        </div>
      </div>
      <Show when={pick.active()}>
        {(vault) => (
          <VaultDialogs
            vault={vault()}
            entryCount={props.entryCountOf(vault().idText)}
            busy={props.busy}
            actions={props.actions}
            removing={props.removing}
            limiting={props.limiting}
            life={props.life}
            onClose={props.onCloseDialogs}
          />
        )}
      </Show>
    </>
  );
};

export const VaultsPage = (props: {
  nav: Navigation;
  store: VaultStore;
  api: DialogApi;
  session: Session;
  exits: Pick<Exits, "remove" | "changeRole">;
  entries?: (() => ShownEntry[]) | undefined;
  onHandOver?: ((vault: Vault) => void) | undefined;
}) => {
  const [creating, setCreating] = createSignal(false);
  const fb = createFeedback();
  const { removing, setRemoving, limiting, setLimiting, life, closeDialogs } = createDialogs();
  onSettled(() => void props.store.reload());

  const readyData = () => {
    const shown = props.store.shown();
    return shown.state === "ready" ? shown : undefined;
  };
  const reqState = createVaultRequestsState({
    vaults: () => readyData()?.vaults ?? [],
    people: () => readyData()?.people ?? [],
    api: props.api,
    session: props.session,
    store: props.store,
  });
  const actions = createVaultActions({
    api: props.api,
    session: props.session,
    exits: props.exits,
    ready: readyData,
    run: reqState.run,
    flashKeys: fb.flashKeys,
    showToast: fb.showToast,
    closeDialogs,
    change: props.store.change,
  });
  const personalId = () => {
    const opened = props.session.opened();
    return opened ? encodeBytes(personalVaultId(opened)) : undefined;
  };
  const entryCountOf = (vaultId: string) =>
    (props.entries?.() ?? []).filter((e) => e.vault === vaultId).length;

  return (
    <section
      aria-label={m.vaults_title()}
      class="@container relative flex min-h-0 flex-1 flex-col overflow-hidden"
    >
      <h1 class="sr-only">{m.vaults_title()}</h1>
      <Switch>
        <Match when={props.store.shown().state === "loading"}>
          <p class="p-6 text-muted-foreground">{m.vaults_loading()}</p>
        </Match>
        <Match
          when={(() => {
            const s = props.store.shown();
            return s.state === "failed" ? s : undefined;
          })()}
        >
          {(failed) => (
            <p class={alertClass} role="alert">
              {failed().error === "untrusted" ? m.vaults_untrusted() : m.vaults_unreachable()}
            </p>
          )}
        </Match>
        <Match when={readyData()}>
          {(ready) => (
            <VaultsReady
              nav={props.nav}
              ready={ready()}
              personalId={personalId()}
              me={props.session.opened()?.accountId ?? new Uint8Array()}
              entryCountOf={entryCountOf}
              requestsOf={reqState.requestsOf}
              busy={reqState.busy()}
              error={reqState.error()}
              flashed={fb.flashed()}
              justAdded={fb.justAdded()}
              actions={actions}
              onLeaveVault={() => {
                fb.clearJustAdded();
                closeDialogs();
              }}
              onAskRemove={setRemoving}
              onAskLimit={setLimiting}
              onCreate={() => setCreating(true)}
              onHandOver={props.onHandOver}
              removing={removing()}
              limiting={limiting()}
              life={life}
              onCloseDialogs={closeDialogs}
            />
          )}
        </Match>
      </Switch>
      <CreateVaultDialog
        open={creating()}
        onClose={() => setCreating(false)}
        onCreate={props.store.create}
      />
      <AccessToastBar toast={fb.toast()} onDismiss={fb.dismissToast} />
    </section>
  );
};
