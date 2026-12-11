/**
 * The popup's settings (#183): whether the one-time code of a login goes to the clipboard after a
 * fill, off until the person turns it on (settings.ts), and the keyboard shortcut the browser has
 * for the popup (manifest.ts, `_execute_action`), which the person changes in the browser itself.
 */
import { m, Switch as Toggle } from "@kennwort/ui";
import { createSignal, createUniqueId, onSettled, Show } from "solid-js";
import type { SessionArea } from "../session-keys.ts";
import { readSettings, writeSettings } from "../settings.ts";

export type SettingsDeps = {
  area: SessionArea | undefined;
  /** The keys the browser opens the popup on; empty or undefined where there are none */
  shortcut: () => Promise<string | undefined>;
};

type Commands = { getAll?: () => Promise<{ name?: string; shortcut?: string }[]> };

/** The shortcut of `_execute_action` as the browser has it now (chrome.commands) */
export const browserShortcut = async () => {
  const commands = (globalThis as { chrome?: { commands?: Commands } }).chrome?.commands;
  const all = (await commands?.getAll?.().catch(() => undefined)) ?? [];
  return all.find((command) => command.name === "_execute_action")?.shortcut;
};

export const SettingsPanel = (props: SettingsDeps) => {
  const [copyCode, setCopyCode] = createSignal(false);
  const [shortcut, setShortcut] = createSignal<string>();
  const id = createUniqueId();
  onSettled(() => {
    void readSettings(props.area).then((settings) => setCopyCode(settings.copyCodeAfterFill));
    void props.shortcut().then(setShortcut);
  });
  const choose = async (input: HTMLInputElement) => {
    const on = input.checked;
    // Shown as chosen only once the area took it; else the switch goes back
    if (await writeSettings(props.area, { copyCodeAfterFill: on })) setCopyCode(on);
    else input.checked = !on;
  };
  return (
    <section aria-labelledby={`${id}-title`} class="grid content-start gap-4 overflow-y-auto p-4">
      <h1 id={`${id}-title`} class="text-[15px] font-semibold">
        {m.nav_settings()}
      </h1>
      <div class="flex items-start gap-3">
        <span class="grid flex-1 gap-1">
          <label for={`${id}-copy`} class="text-[13px] font-medium">
            {m.popup_settings_copy_code()}
          </label>
          <span id={`${id}-copy-hint`} class="text-xs text-muted-foreground">
            {m.popup_settings_copy_code_hint()}
          </span>
        </span>
        <Toggle
          id={`${id}-copy`}
          aria-describedby={`${id}-copy-hint`}
          checked={copyCode()}
          onChange={(event) => void choose(event.currentTarget)}
        />
      </div>
      <div class="grid gap-1 border-t border-border pt-4">
        <h2 class="text-[13px] font-medium">{m.popup_settings_shortcut()}</h2>
        <p class="text-xs text-muted-foreground">
          <Show when={shortcut()} fallback={m.popup_settings_shortcut_none()}>
            {(keys) => (
              <>
                <kbd class="rounded border border-border bg-muted px-1 py-0.5 font-mono text-[11px] text-foreground">
                  {keys()}
                </kbd>{" "}
                {m.popup_settings_shortcut_opens()}
              </>
            )}
          </Show>{" "}
          {m.popup_settings_shortcut_change()}
        </p>
      </div>
    </section>
  );
};
