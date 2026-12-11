/**
 * A row of the members list (K-304): the name, what the client could check of the account, its
 * role, which an owner picks for another confirmed member, and removing it. „Inhaber“ is given
 * only after a question (OwnerDialog): an owner can do everything, also remove whoever made them one.
 */
import type { MemberView } from "@kennwort/core";
import { Badge, Button, cn, Dialog, Icon, m, selectClass, TooltipIconButton } from "@kennwort/ui";
import { ShieldCheck, UserMinus } from "@kennwort/ui/icons";
import { createSignal, For, Match, Show, Switch } from "solid-js";

const roleText = (role: MemberView["role"]) =>
  ({ owner: m.role_owner(), admin: m.role_admin(), member: m.role_member() })[role];

const Status = (props: {
  view: MemberView;
  isMe: boolean;
  canConfirm: boolean;
  busy: boolean;
  onConfirm: () => void;
  onCheck: () => void;
}) => (
  <Switch>
    <Match when={props.view.status === "certified"}>
      <Badge tone="success">
        <Icon icon={ShieldCheck} /> {m.members_certified()}
      </Badge>
    </Match>
    <Match when={props.view.status === "pending" && props.canConfirm}>
      <Button size="sm" class="h-11 md:h-7" disabled={props.busy} onClick={() => props.onConfirm()}>
        {m.members_confirm()}
      </Button>
    </Match>
    <Match when={props.view.status === "renewed" && props.canConfirm}>
      <Button size="sm" class="h-11 md:h-7" disabled={props.busy} onClick={() => props.onCheck()}>
        {m.members_renewed_check()}
      </Button>
    </Match>
    <Match when={props.view.status === "renewed"}>
      <Badge>{m.members_renewed()}</Badge>
    </Match>
    <Match when={props.view.status === "enrolled" && (props.canConfirm || props.isMe)}>
      <Button size="sm" class="h-11 md:h-7" disabled={props.busy} onClick={() => props.onCheck()}>
        {props.isMe ? m.oidc_waiting_own() : m.members_enrolled_check()}
      </Button>
    </Match>
    <Match when={props.view.status === "enrolled"}>
      <Badge>{m.members_enrolled()}</Badge>
    </Match>
    <Match when={props.view.status === "former"}>
      <Badge>{m.members_former()}</Badge>
    </Match>
    <Match when={props.view.status === "invalid"}>
      <Badge tone="danger">{m.members_invalid()}</Badge>
    </Match>
    <Match when={true}>
      <Badge>{m.members_waiting()}</Badge>
    </Match>
  </Switch>
);

const ROLES = ["owner", "admin", "member"] as const;

/** An owner picks another confirmed member's role; everyone else reads it */
const Role = (props: {
  view: MemberView;
  name: string;
  editable: boolean;
  busy: boolean;
  onRole: (role: MemberView["role"]) => void;
}) => (
  <Show
    when={props.editable}
    fallback={<p class="text-[13px] text-muted-foreground md:px-3">{roleText(props.view.role)}</p>}
  >
    <select
      aria-label={m.members_role_of({ name: props.name })}
      class={cn(selectClass, "w-full")}
      disabled={props.busy}
      value={props.view.role}
      onChange={(event) => {
        const role = event.currentTarget.value as MemberView["role"];
        // „Inhaber“ is asked about first: until then the selection shows the role the person has
        if (role === "owner") event.currentTarget.value = props.view.role;
        props.onRole(role);
      }}
    >
      <For each={ROLES}>
        {(role) => (
          <option value={role} selected={role === props.view.role}>
            {roleText(role)}
          </option>
        )}
      </For>
    </select>
  </Show>
);

export const MemberRow = (props: {
  view: MemberView;
  isMe: boolean;
  canConfirm: boolean;
  canChangeRole: boolean;
  canRemove: boolean;
  /** Whether this device can show an exit report (it has the vaults) */
  reportable: boolean;
  busy: boolean;
  onConfirm: () => void;
  onCheck: () => void;
  onRole: (role: MemberView["role"]) => void;
  onRemove: () => void;
  onReport: () => void;
}) => {
  const name = () => props.view.name ?? (props.isMe ? m.members_you() : m.members_unnamed());
  return (
    <li class="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
      <span
        aria-hidden="true"
        class="grid size-9 shrink-0 place-items-center rounded-full bg-accent text-[13px] font-medium"
      >
        {name().slice(0, 1).toUpperCase()}
      </span>
      <div class="grid min-w-0 flex-1 gap-1">
        <p class="truncate font-medium">
          {name()}
          <Show when={props.isMe && props.view.name}>
            <span class="ml-2 text-xs font-normal text-muted-foreground">{m.members_you()}</span>
          </Show>
        </p>
        <div class="flex flex-wrap items-center gap-2 empty:hidden">
          <Show when={props.view.leftAt != null} fallback={<Status {...props} />}>
            <Badge>{m.members_left()}</Badge>
            <Show when={props.reportable}>
              <Button
                size="sm"
                class="h-11 md:h-7"
                aria-label={m.members_report_of({ name: name() })}
                onClick={() => props.onReport()}
              >
                {m.members_report()}
              </Button>
            </Show>
          </Show>
        </div>
      </div>
      {/* One column for the role, so every row lines up whether it is editable or not; on a phone
          a line of its own under the name, where the column would push into the status */}
      <div class="order-last basis-full pl-12 md:order-none md:w-36 md:shrink-0 md:basis-auto md:pl-0">
        <Role
          view={props.view}
          name={name()}
          editable={props.canChangeRole && !props.isMe && props.view.status === "certified"}
          busy={props.busy}
          onRole={props.onRole}
        />
      </div>
      <Show
        when={props.canRemove}
        fallback={<span aria-hidden="true" class="hidden size-8 shrink-0 md:block" />}
      >
        <TooltipIconButton
          label={m.members_leave_of({ name: name() })}
          class="size-11 shrink-0 text-muted-foreground hover:bg-danger-surface hover:text-danger md:size-8"
          disabled={props.busy}
          onClick={() => props.onRemove()}
        >
          <Icon icon={UserMinus} />
        </TooltipIconButton>
      </Show>
    </li>
  );
};

/** The question before a member becomes an owner */
const OwnerDialog = (props: { name: string; onConfirm: () => void; onClose: () => void }) => (
  <Dialog
    open
    onClose={props.onClose}
    title={m.members_owner_title({ name: props.name })}
    description={m.members_owner_text({ name: props.name })}
    size="sm"
    footer={
      <>
        <Button onClick={() => props.onClose()}>{m.ui_cancel()}</Button>
        <Button variant="primary" onClick={() => props.onConfirm()}>
          {m.members_owner_confirm()}
        </Button>
      </>
    }
  />
);

/**
 * Giving a role from the list: at once, except „Inhaber“, which waits for the answer to the
 * question; `dialog` shows it while it is open
 */
export const createPromotion = (give: (view: MemberView, role: MemberView["role"]) => unknown) => {
  const [asked, ask] = createSignal<MemberView>();
  return {
    choose: (view: MemberView, role: MemberView["role"]) =>
      role === "owner" ? ask(view) : give(view, role),
    dialog: () => (
      <Show when={asked()}>
        {(view) => (
          <OwnerDialog
            name={view().name ?? m.members_unnamed()}
            onClose={() => ask(undefined)}
            onConfirm={() => {
              const chosen = view();
              ask(undefined);
              give(chosen, "owner");
            }}
          />
        )}
      </Show>
    ),
  };
};
