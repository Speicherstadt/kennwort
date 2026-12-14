/**
 * The current one-time code of an entry as the popup and the inline menu show it (#183): the code
 * in Geist Mono in two groups, as in the web app's detail, and the seconds it still holds
 */
import type { ShownEntry } from "@kennwort/client/entries/entries.ts";
import { groupedCode, m } from "@kennwort/ui";
import { Show } from "solid-js";
import { codeOf } from "./entry-code.ts";

export const CodeLine = (props: { entry: ShownEntry; time: number }) => (
  <Show when={codeOf(props.entry, props.time)} keyed>
    {(current) => (
      <span class="flex items-baseline gap-2">
        <span translate="no" class="font-mono text-[13px] font-medium tabular-nums">
          {groupedCode(current.code)}
        </span>
        <span class="text-[11px] text-muted-foreground tabular-nums">
          {m.totp_remaining({ seconds: current.remaining })}
        </span>
      </span>
    )}
  </Show>
);
