/**
 * What the entry list says at the first start (#179): to an owner whose company has no entry yet,
 * three first steps instead of „Keine Einträge“, rows as in the settings; to someone who accepted an invitation, above the
 * list, who still has to confirm them and that entries have to wait until then (P-05, P-08).
 */
import { Icon, m } from "@kennwort/ui";
import { Clock, Import, Plus, Users } from "@kennwort/ui/icons";
import { Show } from "solid-js";
import type { Waiting } from "../members/own-status.ts";
import type { Navigation } from "../navigation.ts";
import { LinkRow } from "./link-row.tsx";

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
      class="divide-y divide-border overflow-hidden rounded-xl border border-border"
    >
      <Show when={props.onNew}>
        {(onNew) => (
          <li>
            <LinkRow
              icon={Plus}
              label={m.first_steps_entry()}
              help={m.first_steps_entry_help()}
              open={() => onNew()()}
            />
          </li>
        )}
      </Show>
      <li>
        <LinkRow
          icon={Import}
          label={m.first_steps_import()}
          help={m.first_steps_import_help()}
          to={{ nav: props.nav, href: "/import" }}
        />
      </li>
      <li>
        <LinkRow
          icon={Users}
          label={m.first_steps_team()}
          help={m.first_steps_team_help()}
          to={{ nav: props.nav, href: "/members" }}
        />
      </li>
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
