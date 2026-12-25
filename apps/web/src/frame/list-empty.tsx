/**
 * A list without entries: an owner's first steps while there is no entry at all (#179), what the
 * search did not find (#325), else „Keine Einträge“
 */
import { m, NothingFound } from "@kennwort/ui";
import { Match, Switch } from "solid-js";
import type { Navigation } from "../navigation.ts";
import { FirstSteps } from "./first-start.tsx";

export const ListEmpty = (props: {
  nav: Navigation;
  firstSteps: boolean;
  search: string;
  /** How many entries the search finds in all entries, 0 where the list shows them already */
  inAll: number;
  onNew?: (() => void) | undefined;
}) => (
  <Switch
    fallback={
      <p class="m-2 rounded-xl border border-dashed border-border px-4 py-10 text-center text-[13px] text-muted-foreground">
        {m.list_empty()}
      </p>
    }
  >
    <Match when={props.firstSteps}>
      <FirstSteps nav={props.nav} onNew={props.onNew} />
    </Match>
    <Match when={props.search !== ""}>
      <NothingFound
        search={props.search}
        inAll={props.inAll}
        onAll={() => props.nav.go("/entries")}
      />
    </Match>
  </Switch>
);
