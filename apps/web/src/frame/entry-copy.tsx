/**
 * The list of entries with copy buttons on every row (#270), so a password is copied without opening
 * its entry. An option of a listbox may hold no buttons (its children are presentational), so they
 * lie beside the listbox, in a toolbar that shares its rows (CSS subgrid). A phone and any other
 * touch screen show the password's button all the time; with a mouse both buttons show on hover and
 * keyboard focus. The toolbar is one tab stop with arrow keys (WAI-ARIA APG, toolbar). The password
 * is read at the click and never stands in the page.
 */
import type { ShownEntry } from "@kennwort/client/entries/entries.ts";
import {
  cn,
  copyText,
  Icon,
  IconButton,
  List,
  type ListItem,
  m,
  nextIndex,
  type Toasts,
} from "@kennwort/ui";
import { Copy, KeyRound, User } from "@kennwort/ui/icons";
import { createMemo, createSignal, For, Show } from "solid-js";

type CopyField = "username" | "password";
type Place = { id: string | undefined; field: CopyField };

const fields = {
  username: { label: m.field_username, icon: User },
  password: { label: m.field_password, icon: KeyRound },
};

/** The room a row keeps free for its buttons, so that nothing moves when they show */
export const CopyRoom = () => <span class="w-9 shrink-0 mouse:w-13" />;

const CopyButton = (props: {
  field: CopyField;
  entry: ShownEntry;
  stop: boolean;
  onFocus: () => void;
  toasts: Toasts;
}) => {
  const field = () => fields[props.field].label();
  const label = () => m.popup_copy({ field: field(), title: props.entry.title });
  return (
    <Show when={props.entry[props.field] !== ""}>
      <IconButton
        label={label()}
        title={label()}
        data-field={props.field}
        tabindex={props.stop ? 0 : -1}
        class={cn(
          "pointer-events-auto size-11 mouse:pointer-events-none mouse:size-7 mouse:group-data-active:pointer-events-auto",
          props.field === "username" && "touch:hidden",
        )}
        onFocus={() => props.onFocus()}
        onClick={() => void copyText(props.entry[props.field], field(), props.toasts)}
      >
        <Icon icon={fields[props.field].icon} class="touch:hidden" />
        {/* Alone in its row it says „copy“, not a second key beside the one of the login */}
        <Icon icon={Copy} class="mouse:hidden" />
      </IconButton>
    </Show>
  );
};

/** Up and down stay on the same field, left and right in the row; a button not shown is no stop */
const onArrow = (event: KeyboardEvent & { currentTarget: HTMLElement }) => {
  const from = (event.target as Element).closest<HTMLElement>("[data-field]");
  if (!from) return;
  const across = event.key === "ArrowLeft" || event.key === "ArrowRight";
  const all = across
    ? from.parentElement?.querySelectorAll<HTMLElement>("[data-field]")
    : event.currentTarget.querySelectorAll<HTMLElement>(`[data-field="${from.dataset.field}"]`);
  const shown = [...(all ?? [])].filter((button) => getComputedStyle(button).display !== "none");
  const next = nextIndex(
    event.key,
    shown.indexOf(from),
    shown.length,
    across ? "horizontal" : "vertical",
  );
  if (next === undefined) return;
  event.preventDefault();
  shown[next]?.focus();
};

const CopyBar = (props: {
  entries: ShownEntry[];
  selected: string | undefined;
  active: string | undefined;
  toasts: Toasts;
}) => {
  // Where Tab arrives: where the focus was last, and after another entry opened, there
  const [last, setLast] = createSignal((): Place => ({ id: props.selected, field: "password" }));
  const stop = createMemo((): Place => {
    const { id, field } = last();
    if (props.entries.some((e) => e.id === id && e[field] !== "")) return { id, field };
    const first = props.entries.find((e) => e.password !== "");
    return first
      ? { id: first.id, field: "password" }
      : { id: props.entries.find((e) => e.username !== "")?.id, field: "username" };
  });
  return (
    // Positioned to lie above the options: content-visibility gives each a stacking context
    <div
      role="toolbar"
      aria-label={m.list_copy()}
      class="pointer-events-none relative col-start-1 row-[1/span_var(--rows)] grid grid-rows-subgrid p-1"
      onKeyDown={onArrow}
    >
      <For each={props.entries} keyed={(entry) => entry.id}>
        {(entry) => (
          <div
            data-active={props.active === entry().id ? "" : undefined}
            class="group flex items-center justify-end pr-1 mouse:pr-2 mouse:opacity-0 mouse:data-active:opacity-100 mouse:has-focus-visible:opacity-100"
          >
            <For each={["username", "password"] as const}>
              {(field) => (
                <CopyButton
                  field={field}
                  entry={entry()}
                  stop={stop().id === entry().id && stop().field === field}
                  onFocus={() => setLast({ id: entry().id, field })}
                  toasts={props.toasts}
                />
              )}
            </For>
          </div>
        )}
      </For>
    </div>
  );
};

export const CopyList = (props: {
  label: string;
  entries: ShownEntry[];
  items: ListItem[];
  selected: string | undefined;
  onOpen: (id: string) => void;
  toasts: Toasts;
}) => {
  const [active, setActive] = createSignal<string>();
  return (
    <div
      class="grid grid-cols-1 gap-y-0.5"
      style={{ "--rows": String(props.entries.length) }}
      onPointerOver={(event) => {
        // Option and buttons of a row lie in two grids at the same place among their siblings
        const row = (event.target as Element).closest('[role="option"], [role="toolbar"] > div');
        const at = row ? [...(row.parentElement?.children ?? [])].indexOf(row) : -1;
        setActive(props.entries[at]?.id);
      }}
      onPointerLeave={() => setActive(undefined)}
    >
      <List
        label={props.label}
        selected={props.selected}
        active={active()}
        onSelect={props.onOpen}
        items={props.items}
        class="col-start-1 row-[1/span_var(--rows)] grid-rows-subgrid"
      />
      <Show when={props.entries.some((e) => e.password !== "" || e.username !== "")}>
        <CopyBar
          entries={props.entries}
          selected={props.selected}
          active={active()}
          toasts={props.toasts}
        />
      </Show>
    </div>
  );
};
