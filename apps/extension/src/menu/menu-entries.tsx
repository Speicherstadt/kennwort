/**
 * The entries in the inline menu (K-403, #183): under a login field the logins for the frame's
 * exact host, each a button that fills user name and password; under a field the page marks for a
 * one-time code, only those of them that have a code, each a button that fills the code. A match
 * with a code also shows it, with the seconds it holds, and a button that copies it.
 *
 * Nothing leaves the menu without a click or Enter the browser delivered (`isTrusted`) while the
 * menu had been visible, uncovered and opaque for a while (visibility.ts): not a login, not a code,
 * and not a copy either. The code is treated like the password. It goes to the service worker
 * alone, never together with the login, and the worker checks the frame and its address again
 * (fill/broker.ts). Where the person turned it on (settings.ts), the code is copied after a fill
 * the page took, never before and never after one that was refused.
 */
import { urlValues } from "@kennwort/client/autofill/matches.ts";
import type { ShownEntry } from "@kennwort/client/entries/entries.ts";
import { createSecondClock, Icon, IconButton, m } from "@kennwort/ui";
import { Copy } from "@kennwort/ui/icons";
import { createMemo, For, Match, onSettled, Show, Switch } from "solid-js";
import { createEntryLoad } from "../account/load-entries.ts";
import type { PopupAccount } from "../account/popup-account.ts";
import { refreshAlertList } from "../alert/alert-refresh.ts";
import type { MenuAnswer, MenuRequest } from "../fill/messages.ts";
import { forPage } from "../popup/view.ts";
import { CodeLine } from "../totp/code-line.tsx";
import { codeOf, hasCode } from "../totp/entry-code.ts";
import { CONFIRM_MS, type VisibilityGuard, type watchVisibility } from "./visibility.ts";

/** What the menu needs from the browser; tests pass fakes */
export type MenuBridge = {
  nonce: string;
  /** A message to the service worker; undefined when nothing answered */
  request: (request: MenuRequest) => Promise<MenuAnswer | undefined>;
  now: () => number;
  /** Whether the browser reports visibility (IntersectionObserver v2) */
  verifiable: boolean;
  /** Whether the browser delivered the event (not made up by a script) */
  trusted?: (event: Event) => boolean;
  /** Waits; tests pass one that does not */
  wait?: (ms: number) => Promise<void>;
  Observer?: Parameters<typeof watchVisibility>[3];
  /** The time of day in milliseconds (Date.now), by which the one-time codes go */
  time?: () => number;
  /** Writes to the clipboard; rejects where the browser refuses */
  copy: (text: string) => Promise<void>;
  /** The person's choice to copy a login's code after a fill, as it is at the click */
  copyAfterFill: () => Promise<boolean>;
};

/** What the menu says above the list: a refusal in red, or what it just did */
export type MenuNote = { text: string; tone: "alert" | "status" };

/** Which kind of field the menu sits under */
export type MenuField = "login" | "code";

type EntriesProps = {
  account: PopupAccount;
  host: string;
  field: MenuField;
  bridge: MenuBridge;
  guard: VisibilityGuard;
  onNote: (note: MenuNote | undefined) => void;
};

const refusal = (text: string): MenuNote => ({ text, tone: "alert" });

/** Why the worker or the page refused a fill, in the person's words */
const refusedFill = (answer: MenuAnswer | undefined) =>
  refusal(
    answer && !answer.ok && answer.error === "menu-hidden"
      ? m.inline_menu_hidden()
      : m.inline_menu_not_filled(),
  );

/**
 * Whether a click counts: the browser delivered it, the menu had been visible long enough, and is
 * still visible once the browser had time to report a cover laid over it just before the click
 */
const clickCounts = async (bridge: MenuBridge, guard: VisibilityGuard, event: Event) => {
  const trusted = bridge.trusted ?? ((e: Event) => e.isTrusted);
  const wait = bridge.wait ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)));
  if (!trusted(event) || !guard.armed(bridge.now())) return false;
  await wait(CONFIRM_MS);
  return guard.armed(bridge.now());
};

/** What a click on an entry or on its copy button does */
const createActions = (props: EntriesProps) => {
  const time = () => (props.bridge.time ?? Date.now)();
  const { nonce, request } = props.bridge;
  /** The code of this moment, not of the last tick */
  const currentCode = (entry: ShownEntry) => codeOf(entry, time())?.code;

  const fillCode = async (entry: ShownEntry) => {
    const code = currentCode(entry);
    if (!code) return props.onNote(refusedFill(undefined));
    const addresses = urlValues(entry);
    const answer = await request({ type: "menu-fill-code", nonce, addresses, code });
    if (!answer?.ok) props.onNote(refusedFill(answer));
  };

  const fillLogin = async (entry: ShownEntry) => {
    const { username, password } = entry;
    const fill = { type: "menu-fill" as const, nonce, addresses: urlValues(entry) };
    // Read at the click: the person may have changed it in the popup since the menu opened
    const copyAfter = hasCode(entry) && (await props.bridge.copyAfterFill());
    if (!copyAfter) {
      const answer = await request({ ...fill, username, password });
      if (!answer?.ok) props.onNote(refusedFill(answer));
      return;
    }
    // The menu stays until the code is copied: a frame the page removed copies nothing
    const answer = await request({ ...fill, username, password, keep: true });
    if (!answer?.ok) return props.onNote(refusedFill(answer));
    const code = currentCode(entry);
    if (code) await props.bridge.copy(code).catch(() => {});
    await request({ type: "menu-close", nonce });
  };

  return {
    fill: async (entry: ShownEntry, event: MouseEvent) => {
      if (!(await clickCounts(props.bridge, props.guard, event)))
        return props.onNote(refusal(m.inline_menu_hidden()));
      props.onNote(undefined);
      await (props.field === "code" ? fillCode(entry) : fillLogin(entry));
    },
    copy: async (entry: ShownEntry, event: MouseEvent) => {
      if (!(await clickCounts(props.bridge, props.guard, event)))
        return props.onNote(refusal(m.inline_menu_hidden_copy()));
      const code = currentCode(entry);
      const copied =
        code !== undefined &&
        (await props.bridge.copy(code).then(
          () => true,
          () => false,
        ));
      props.onNote(
        copied
          ? { text: m.field_copied({ field: m.field_totp() }), tone: "status" }
          : refusal(m.inline_menu_copy_failed()),
      );
    },
  };
};

const entryClass =
  "group grid w-full rounded-md px-2 py-1.5 text-left hover:bg-accent focus-visible:bg-accent focus-visible:outline-2 focus-visible:outline-transparent";

type Act = (entry: ShownEntry, event: MouseEvent) => void;

/** One match: the button that fills it and, for a login with a code, the code and its copy button */
const EntryRow = (props: {
  entry: ShownEntry;
  field: MenuField;
  time: number;
  /** Whether the menu may copy at all: only where the browser reports visibility */
  copyable: boolean;
  onFill: Act;
  onCopy: Act;
}) => (
  <li class="grid">
    <button
      type="button"
      data-entry
      aria-label={
        props.field === "code"
          ? m.inline_menu_fill_code({ title: props.entry.title })
          : m.inline_menu_fill({ title: props.entry.title })
      }
      class={entryClass}
      onClick={(event) => void props.onFill(props.entry, event)}
    >
      <span class="truncate text-[13px] font-medium">{props.entry.title}</span>
      <Show
        when={props.field === "code"}
        fallback={
          <span class="truncate text-xs text-muted-foreground group-hover:text-foreground group-focus-visible:text-foreground">
            {props.entry.username}
          </span>
        }
      >
        <CodeLine entry={props.entry} time={props.time} />
      </Show>
    </button>
    <Show when={props.field === "login" && hasCode(props.entry)}>
      <span class="flex min-h-8 items-center justify-between gap-2 pr-1 pl-2">
        <CodeLine entry={props.entry} time={props.time} />
        <Show when={props.copyable}>
          <IconButton
            label={m.popup_copy({ field: m.field_totp(), title: props.entry.title })}
            onClick={(event) => void props.onCopy(props.entry, event)}
          >
            <Icon icon={Copy} />
          </IconButton>
        </Show>
      </span>
    </Show>
  </li>
);

export const Entries = (props: EntriesProps) => {
  const { load, entries, start } = createEntryLoad(props.account, {
    policy: false,
    onEntries: refreshAlertList,
  });
  const time = createSecondClock(() => (props.bridge.time ?? Date.now)());
  const matches = createMemo(() => {
    const forHost = forPage(entries(), props.host);
    return props.field === "code" ? forHost.filter(hasCode) : forHost;
  });
  const { fill, copy } = createActions(props);
  onSettled(() => void start());

  return (
    <Switch>
      <Match when={load() === "loading"}>
        <p role="status" class="px-3 py-2 text-xs text-muted-foreground">
          {m.popup_loading()}
        </p>
      </Match>
      <Match when={load() === "failed" || load() === "untrusted"}>
        <p role="alert" class="px-3 py-2 text-xs text-danger">
          {load() === "untrusted" ? m.popup_untrusted() : m.popup_load_failed()}
        </p>
      </Match>
      <Match when={load() === "ready"}>
        <Show
          when={matches().length > 0}
          fallback={
            <p class="px-3 py-2 text-xs text-muted-foreground">
              {props.field === "code" ? m.inline_menu_no_codes() : m.popup_no_matches()}
            </p>
          }
        >
          <ul class="grid gap-0.5 p-1">
            <For each={matches()}>
              {(entry) => (
                <EntryRow
                  entry={entry}
                  field={props.field}
                  time={time()}
                  copyable={props.bridge.verifiable}
                  onFill={(picked, event) => void fill(picked, event)}
                  onCopy={(picked, event) => void copy(picked, event)}
                />
              )}
            </For>
          </ul>
        </Show>
      </Match>
    </Switch>
  );
};
