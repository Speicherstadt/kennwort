/** The right side of Team → Vaults: the vault the address names, or the first one, in detail */
import type { Loaded, Vault } from "@kennwort/client/vaults/vaults.ts";
import { m } from "@kennwort/ui";
import { createMemo, Show } from "solid-js";
import type { Navigation } from "../navigation.ts";
import type { ExitError } from "./exit.ts";
import type { VaultActions } from "./vault-actions.ts";
import { PersonalVaultDetail, VaultDetail } from "./vault-detail.tsx";
import type { Request, VaultMember } from "./vault-members.ts";

/**
 * Which vault is on screen: the one the address names (#274), so the back button returns to it;
 * without one, or once it is gone, the first shared one, and on a phone the list
 */
export const createVaultPick = (props: {
  nav: Navigation;
  ready: Loaded;
  personalId: string | undefined;
}) => {
  const vaultOf = (id: string | undefined) => props.ready.vaults.find((v) => v.idText === id);
  const shared = () => props.ready.vaults.filter((v) => v.idText !== props.personalId);
  const personal = () => vaultOf(props.personalId);
  const pickedId = createMemo(() => {
    const route = props.nav.route();
    return route.page === "vaults" ? vaultOf(route.vault)?.idText : undefined;
  });
  const activeId = createMemo(() => pickedId() ?? shared()[0]?.idText ?? personal()?.idText);
  /** One value per screen: another vault, or on a phone the list instead of the first vault */
  const screen = createMemo(() => `${pickedId() ?? ""} ${activeId() ?? ""}`);
  return { shared, personal, pickedId, active: () => vaultOf(activeId()), screen };
};

export type VaultPaneProps = {
  nav: Navigation;
  ready: Loaded;
  personalId: string | undefined;
  me: Uint8Array;
  entryCountOf: (vaultId: string) => number;
  requestsOf: (vaultId: string) => Request[];
  busy: boolean;
  error: ExitError | undefined;
  flashed: ReadonlySet<string>;
  justAdded: ReadonlySet<string>;
  actions: VaultActions;
  onAskRemove: (member: VaultMember) => void;
  onAskLimit: (member: VaultMember) => void;
  onHandOver?: ((vault: Vault) => void) | undefined;
};

export const VaultPane = (
  props: VaultPaneProps & {
    vault: Vault;
    onAsk: (what: "rename" | "delete") => void;
    onBack: () => void;
  },
) => (
  <Show
    when={props.vault.idText !== props.personalId}
    fallback={
      <PersonalVaultDetail
        nav={props.nav}
        vaultId={props.vault.idText}
        name={props.vault.name ?? m.vaults_personal_name()}
        entryCount={props.entryCountOf(props.vault.idText)}
        onBack={props.onBack}
      />
    }
  >
    <VaultDetail
      nav={props.nav}
      vault={props.vault}
      people={props.ready.people}
      me={props.me}
      entryCount={props.entryCountOf(props.vault.idText)}
      requests={props.requestsOf(props.vault.idText)}
      busy={props.busy}
      error={props.error}
      flashedKeys={props.flashed}
      justAddedKeys={props.justAdded}
      onBack={props.onBack}
      onAdd={(chosen, role, until) => props.actions.add(props.vault, chosen, role, until)}
      onRole={(member, role) => void props.actions.role(props.vault, member, role)}
      onUntil={props.onAskLimit}
      onRemove={props.onAskRemove}
      onGrant={(request) => void props.actions.grant(props.vault, request)}
      onDecline={(request) => void props.actions.decline(props.vault, request)}
      onHandOver={props.onHandOver ? () => props.onHandOver?.(props.vault) : undefined}
      onRename={() => props.onAsk("rename")}
      onDelete={() => props.onAsk("delete")}
    />
  </Show>
);
