/**
 * The notice that the app reads from the device's offline copy (K-308 part b): offline, only
 * reading, and when the device last had the vault list from the server. It stays while the server
 * does not answer; changes wait until it does. Centred at the bottom on the desktop; on a phone a
 * band of the frame above the tab bar, which takes room instead of covering what is above it, such
 * as the editor's „Abbrechen“ and „Speichern“.
 */
import { getLocale, Icon, m } from "@kennwort/ui";
import { CloudOff } from "@kennwort/ui/icons";
import { Show } from "solid-js";

const when = (time: number) =>
  new Intl.DateTimeFormat(getLocale(), { dateStyle: "medium", timeStyle: "short" }).format(time);

export const OfflineNotice = (props: { offline: boolean; syncedAt: number | undefined }) => (
  <div role="status" aria-live="polite">
    <Show when={props.offline}>
      <div class="flex items-center gap-3 border-t border-border bg-background px-4 py-2 text-[13px] md:fixed md:bottom-4 md:left-1/2 md:z-50 md:w-96 md:-translate-x-1/2 md:rounded-xl md:border md:p-3 md:shadow-lg">
        <span class="text-warning">
          <Icon icon={CloudOff} size={18} />
        </span>
        <p class="flex-1 text-foreground">
          <strong class="font-medium">{m.offline_title()}</strong>{" "}
          <span class="text-muted-foreground">
            {props.syncedAt === undefined
              ? m.offline_never()
              : m.offline_synced({ time: when(props.syncedAt) })}
          </span>
        </p>
      </div>
    </Show>
  </div>
);
