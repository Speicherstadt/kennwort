/**
 * What the entry list says at the first start (#179): to an owner whose company has no entry yet,
 * three first steps instead of „Keine Einträge“; to someone who accepted an invitation, above the
 * list, who still has to confirm them and that entries have to wait until then (P-05, P-08).
 */
import { Icon, m } from "@kennwort/ui";
import type { IconNode } from "@kennwort/ui/icons";
import { ChevronRight, Clock, Import, Plus, Users } from "@kennwort/ui/icons";
import { Show } from "solid-js";
import type { Waiting } from "../members/own-status.ts";
import type { Navigation } from "../navigation.ts";
import { Link } from "./link.tsx";

/** The label is the control, stretched over its row, as in the settings (DESIGN.md) */
const actionClass =
  "w-fit text-left font-medium outline-none after:absolute after:inset-0 after:content-['']";

const Step = (props: {
  nav: Navigation;
  icon: IconNode;
  label: string;
  help: string;
  /** The page the step leads to; without one it calls `onOpen` */
  href?: string;
  onOpen?: () => void;
}) => (
  <li class="group relative flex items-center gap-3 px-3 py-3 transition-colors first:rounded-t-xl last:rounded-b-xl hover:bg-accent has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-foreground">
    <span class="grid size-10 shrink-0 place-items-center rounded-lg border border-border md:size-8">
      <Icon icon={props.icon} />
    </span>
    <span class="grid min-w-0 flex-1 gap-0.5">
      <Show
        when={props.href}
        fallback={
          <button type="button" class={actionClass} onClick={() => props.onOpen?.()}>
            {props.label}
          </button>
        }
      >
        {(href) => (
          <Link nav={props.nav} href={href()} class={actionClass}>
            {props.label}
          </Link>
        )}
      </Show>
      <span class="text-xs text-muted-foreground group-hover:text-foreground">{props.help}</span>
    </span>
    <Icon icon={ChevronRight} class="text-muted-foreground" />
  </li>
);

/** The owner's first steps; the first one only where the account can write an entry right now */
export const FirstSteps = (props: { nav: Navigation; onNew?: (() => void) | undefined }) => (
  <div class="m-2 grid gap-3 text-[15px] md:text-[13px]">
    <div class="grid gap-1 px-1">
      <h2 id="first-steps-title" class="font-semibold">
        {m.first_steps_title()}
      </h2>
      <p class="text-[13px] text-muted-foreground">{m.first_steps_intro()}</p>
    </div>
    <ol
      aria-labelledby="first-steps-title"
      class="divide-y divide-border rounded-xl border border-border"
    >
      <Show when={props.onNew}>
        {(onNew) => (
          <Step
            nav={props.nav}
            icon={Plus}
            label={m.first_steps_entry()}
            help={m.first_steps_entry_help()}
            onOpen={() => onNew()()}
          />
        )}
      </Show>
      <Step
        nav={props.nav}
        icon={Import}
        label={m.first_steps_import()}
        help={m.first_steps_import_help()}
        href="/import"
      />
      <Step
        nav={props.nav}
        icon={Users}
        label={m.first_steps_team()}
        help={m.first_steps_team_help()}
        href="/members"
      />
    </ol>
  </div>
);

/** By name as the members list has it; without one, whoever made the invitation */
const whoConfirms = (waiting: Waiting) =>
  waiting.name === undefined
    ? m.waiting_notice_unnamed()
    : m.waiting_notice_named({ name: waiting.name });

/** Who still has to confirm this account; it goes once the vaults' load finds the certificate */
export const WaitingNotice = (props: { waiting: Waiting | undefined }) => (
  <Show when={props.waiting}>
    {(waiting) => (
      <p
        role="status"
        class="mx-2 mb-2 flex gap-2.5 rounded-lg border border-info bg-info-surface p-3 text-[15px] text-foreground md:text-[13px]"
      >
        <span class="mt-0.5 shrink-0 text-info">
          <Icon icon={Clock} />
        </span>
        <span>
          {whoConfirms(waiting())} {m.waiting_notice_then()}
        </span>
      </p>
    )}
  </Show>
);
