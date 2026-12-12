/**
 * Members (K-304): everyone in the company with role and what the client could check. Owners and
 * admins invite here and confirm whom they invited. "Bestätigt" shows only for a certificate the
 * pinned root key confirms (DESIGN.md: show trust, don't claim it). Owners and admins remove
 * someone from the company here, and read the exit report of someone who left (K-307).
 */
import type { MemberView } from "@kennwort/core";
import { encodeBytes } from "@kennwort/core";
import { Badge, cn, Icon, introClass, m, pageClass } from "@kennwort/ui";
import { Users } from "@kennwort/ui/icons";
import { type QueryClient, useQuery, useQueryClient } from "@tanstack/solid-query";
import { createSignal, For, Loading, onSettled, resolve, Show } from "solid-js";
import { queryKeys } from "../queries.ts";
import type { Opened, Session } from "../session/session.ts";
import { type InvitationLinks, linksOr } from "./invitation-links.ts";
import { InviteForm } from "./invite-form.tsx";
import { createLeaving, ExitDialogs, type MemberExits } from "./member-exit.tsx";
import { createPromotion, MemberRow } from "./member-row.tsx";
import {
  adoptRoot,
  type ConfirmError,
  confirm,
  invite,
  leaveCompany,
  loadMembers,
  type MembersDeps,
  mayChangeRoles,
  mayConfirm,
  mayInvite,
  mayRemove,
  needsRoot,
  setRole,
} from "./members.ts";
import { CompanySections, type Load, LoadProblem, refreshAfterRoot } from "./members-load.tsx";
import { OpenInvitations } from "./open-invitations.tsx";
import { createRenewedCheck, RenewedCheck } from "./renewed-dialog.tsx";

const confirmText = (error: ConfirmError) =>
  error === "mac-mismatch"
    ? m.members_confirm_mismatch()
    : error === "used"
      ? m.members_confirm_used()
      : error === "other-keys"
        ? m.members_confirm_other_keys()
        : m.members_confirm_failed();

const alertClass = "rounded-lg border border-danger px-3 py-2 text-[13px] text-danger";

/**
 * An invitation link from the open account, none while it is locked; the device keeps the link
 * for the list of open invitations, which then loads anew
 */
const inviting =
  (
    props: { session: Session; api: MembersDeps; origin: string },
    links: InvitationLinks,
    made: () => Promise<unknown>,
  ) =>
  async (label: string) => {
    const current = props.session.opened();
    const invited = current && (await invite(props.api, current, label, props.origin));
    if (!invited) return undefined;
    links.keep(encodeBytes(invited.id), invited.link);
    await made();
    return invited.link;
  };

/** After the first load, an owner or admin without the root key takes one an owner wrapped to it */
const adoptAfter = async (
  firstLoad: Promise<Load>,
  props: { session: Session; api: MembersDeps },
  setProblem: (problem: string) => void,
) => {
  const loaded = await firstLoad;
  const current = props.session.opened();
  if (!current || !loaded?.ok || !needsRoot(current, loaded.value.me)) return;
  const adopted = await adoptRoot(props.api, props.session, loaded.value.me);
  if (adopted.ok || adopted.error === "none") return;
  setProblem(
    adopted.error === "failed" ? m.members_root_adopt_failed() : m.members_root_grant_invalid(),
  );
};

/** Someone who accepted is a member now and no open invitation any more: both lists load anew */
const refreshLists = (client: QueryClient) => () =>
  Promise.all(
    [queryKeys.members, queryKeys.invitations].map((queryKey) =>
      client.invalidateQueries({ queryKey }),
    ),
  );

/** The page's head: title, how many people are in the company once the list is there, and the intro */
const PageHead = (props: { active: number | undefined }) => (
  <div class="mb-5 flex items-start gap-3.5">
    <span class="hidden size-12 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground md:grid">
      <Icon icon={Users} size={22} />
    </span>
    <div class="grid min-w-0 flex-1 gap-1">
      <div class="flex flex-wrap items-center gap-2">
        <h1 id="page-title" class="text-[28px] leading-tight font-semibold md:text-[22px]">
          {m.members_title()}
        </h1>
        <Loading fallback={null}>
          <Show when={props.active !== undefined}>
            <Badge variant="secondary">
              {props.active === 1
                ? m.vault_access_people_one()
                : m.vault_access_people_many({ count: String(props.active) })}
            </Badge>
          </Show>
        </Loading>
      </div>
      <p class={cn(introClass, "mb-0")}>{m.members_intro()}</p>
    </div>
  </div>
);

export const MembersPage = (props: {
  session: Session;
  api: MembersDeps;
  origin: string;
  /** Catching up the vaults after someone left, and the exit report; without, neither */
  exits?: MemberExits;
  /** The invitation links this device made since it unlocked; the page's own while none are given */
  links?: InvitationLinks | undefined;
}) => {
  const client = useQueryClient();
  const links = linksOr(() => props.links);
  const [busy, setBusy] = createSignal(false);
  const [problem, setProblem] = createSignal<string>();
  const opened = () => props.session.opened();
  /** A right that needs the open account, such as confirming or giving roles */
  const may = (right: (o: Opened, me: MemberView | undefined) => boolean, me?: MemberView) => {
    const current = opened();
    return current !== undefined && right(current, me);
  };
  // The list as the client checked it, errors as values; null while the account is locked. The
  // account is read with the options, so a load uses the state the page shows
  const members = useQuery(() => {
    const current = opened();
    return {
      queryKey: queryKeys.members,
      queryFn: async () => (current ? loadMembers(props.api, current) : null),
    };
  });
  const refresh = refreshLists(client);
  const leaving = createLeaving({
    exits: () => props.exits,
    leave: (accountId) => leaveCompany(props.api, props.session, accountId, ready()?.views ?? []),
    busy,
    setBusy,
    setProblem,
    refresh,
  });
  // The first load, taken here: resolve() is a computation of its own, which onSettled may not start
  const firstLoad = resolve(() => members.data);
  // Once on screen; the page lives only while the account is open
  onSettled(() => void adoptAfter(firstLoad, props, setProblem));
  const ready = () => {
    const loaded = members.data;
    return loaded?.ok ? loaded.value : undefined;
  };
  const afterRoot = refreshAfterRoot(client);
  /** A change to the list: busy while it runs, its problem shown, then the list anew */
  const act = async (work: () => Promise<string | undefined>) => {
    setBusy(true);
    setProblem(undefined);
    const failed = await work();
    setBusy(false);
    if (failed) setProblem(failed);
    await refresh();
  };
  const doConfirm = (view: MemberView, me: MemberView | undefined) =>
    act(async () => {
      const done = await confirm(props.api, props.session, view, me);
      return done.ok ? undefined : confirmText(done.error);
    });
  const renewal = createRenewedCheck(props, act);
  const doRole = (view: MemberView, role: MemberView["role"]) =>
    act(async () =>
      (await setRole(props.api, props.session, view, role)) ? undefined : m.members_role_failed(),
    );
  const promotion = createPromotion(doRole);
  return (
    <section aria-labelledby="page-title" class={pageClass("wide")}>
      <PageHead active={ready()?.views.filter((v) => v.leftAt == null).length} />
      <div class="grid gap-6">
        <Loading>
          <LoadProblem
            loaded={members.data}
            session={props.session}
            api={props.api}
            onRoot={afterRoot}
          />
          <Show when={ready()}>
            {(list) => (
              <div class="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem] xl:items-start">
                <div class="grid content-start gap-6">
                  <Show when={mayInvite(list().me)}>
                    <InviteForm onInvite={inviting(props, links, refresh)} />
                    <OpenInvitations session={props.session} api={props.api} links={links} />
                  </Show>
                  <Show when={problem()}>
                    <p role="alert" class={alertClass}>
                      {problem()}
                    </p>
                  </Show>
                  <ul
                    class="divide-y divide-border rounded-xl border border-border"
                    aria-label={m.members_title()}
                  >
                    <For each={list().views}>
                      {(view) => (
                        <MemberRow
                          view={view}
                          isMe={
                            encodeBytes(view.accountId) ===
                            encodeBytes(opened()?.accountId ?? new Uint8Array())
                          }
                          canConfirm={may(mayConfirm, list().me)}
                          canChangeRole={may(mayChangeRoles, list().me)}
                          canRemove={mayRemove(list().me, view)}
                          reportable={props.exits !== undefined}
                          busy={busy()}
                          onConfirm={() => doConfirm(view, list().me)}
                          onCheck={() => renewal.ask(view)}
                          onRole={(role) => promotion.choose(view, role)}
                          onRemove={() => leaving.ask(view)}
                          onReport={() => leaving.show(view)}
                        />
                      )}
                    </For>
                  </ul>
                </div>
                <ExitDialogs leaving={leaving} />
                {promotion.dialog()}
                <RenewedCheck check={renewal} me={list().me} session={props.session} />
                <div class="grid content-start gap-4">
                  <CompanySections
                    session={props.session}
                    api={props.api}
                    canEdit={may(mayChangeRoles, list().me)}
                    onRoot={afterRoot}
                  />
                </div>
              </div>
            )}
          </Show>
        </Loading>
      </div>
    </section>
  );
};
