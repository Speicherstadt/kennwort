/**
 * A row that opens a page of its own (DESIGN.md, Einstellungen): icon, name, a sentence and a
 * chevron; the whole row takes the click. The name is the control, a link where the row has an
 * address and a button where it starts something, and the sentence describes it.
 */
import { cn, Icon } from "@kennwort/ui";
import type { IconNode } from "@kennwort/ui/icons";
import { ChevronRight } from "@kennwort/ui/icons";
import { createUniqueId, Show } from "solid-js";
import type { Navigation } from "../navigation.ts";
import { Link } from "./link.tsx";

/** Stretched over the row, so its name is the label alone */
const controlClass =
  "w-fit text-left font-medium outline-none after:absolute after:inset-0 after:content-['']";

export const LinkRow = (props: {
  icon: IconNode;
  label: string;
  help: string;
  class?: string;
  /** What the row starts; or the page it leads to, as a real link */
  open?: (() => void) | undefined;
  to?: { nav: Navigation; href: string } | undefined;
}) => {
  const id = createUniqueId();
  return (
    <div
      class={cn(
        "group relative flex items-center gap-x-4 px-4 py-3 transition-colors hover:bg-accent has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-foreground",
        props.class,
      )}
    >
      <span class="grid size-8 shrink-0 place-items-center rounded-lg border border-border">
        <Icon icon={props.icon} />
      </span>
      <span class="grid min-w-0 flex-1 gap-0.5">
        <Show
          when={props.to}
          fallback={
            <button
              type="button"
              aria-describedby={id}
              class={controlClass}
              onClick={() => props.open?.()}
            >
              {props.label}
            </button>
          }
        >
          {(to) => (
            <Link nav={to().nav} href={to().href} describedBy={id} class={controlClass}>
              {props.label}
            </Link>
          )}
        </Show>
        <span id={id} class="text-xs text-muted-foreground group-hover:text-foreground">
          {props.help}
        </span>
      </span>
      <Icon icon={ChevronRight} class="text-muted-foreground" />
    </div>
  );
};
