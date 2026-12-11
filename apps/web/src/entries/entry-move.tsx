/**
 * Moving entries to another vault in the open app (issue 176): „Verschieben …“ in an entry's menu
 * or for the entries chosen in the list asks for the target among the vaults this account may write
 * in, and says what a move means: sealed anew there, deleted for good here, shares and labels gone.
 */
import type { ShownEntry } from "@kennwort/client/entries/entries.ts";
import type { Moved } from "@kennwort/client/entries/entry-move.ts";
import type { SaveError } from "@kennwort/client/entries/entry-store.ts";
import { Button, Dialog, DialogFooter, m, selectClass } from "@kennwort/ui";
import { createSignal, createUniqueId, For, Show } from "solid-js";
import type { Navigation } from "../navigation.ts";
import { routePath } from "../routes.ts";
import { ErrorNote } from "./entry-trash.tsx";

type MoveResult = { ok: true; value: Moved } | { ok: false; error: SaveError };
export type MoveDeps = {
  /** The vaults this account may write in now */
  targets: () => { idText: string; name: string }[];
  moveEntries: (from: string, entryIds: string[], to: string) => Promise<MoveResult>;
};

/** Where these entries can go: a vault to write in that not all of them are in already */
export const targetsFor = (entries: readonly ShownEntry[], vaults: MoveDeps["targets"]) =>
  vaults().filter((vault) => entries.some((entry) => entry.vault !== vault.idText));

/**
 * Moves each vault's entries among these to the target, one vault after the other; what is in the
 * target already stays. Gives every move made, or the first failure.
 */
export const moveAll = async (
  deps: MoveDeps,
  entries: readonly ShownEntry[],
  to: string,
): Promise<MoveResult> => {
  const elsewhere = entries.filter((entry) => entry.vault !== to);
  const all: Moved = { moved: [], pending: [] };
  for (const [from, inVault] of Map.groupBy(elsewhere, (entry) => entry.vault)) {
    const done = await deps.moveEntries(
      from,
      inVault.map((entry) => entry.id),
      to,
    );
    if (!done.ok) return done;
    all.moved.push(...done.value.moved);
    all.pending.push(...done.value.pending);
  }
  return { ok: true, value: all };
};

const MoveDialog = (props: {
  entries: ShownEntry[];
  deps: MoveDeps;
  onClose: (moved?: { to: string; value: Moved }) => void;
}) => {
  const id = createUniqueId();
  const targets = () => targetsFor(props.entries, props.deps.targets);
  const [target, setTarget] = createSignal<string>();
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<SaveError>();
  const [pending, setPending] = createSignal<{ to: string; value: Moved }>();
  const chosen = () => target() ?? targets()[0]?.idText;
  const submit = async () => {
    const to = chosen();
    if (!to) return;
    setBusy(true);
    setError(undefined);
    const done = await moveAll(props.deps, props.entries, to);
    setBusy(false);
    if (!done.ok) return setError(done.error);
    if (done.value.pending.length > 0) return setPending({ to, value: done.value });
    props.onClose({ to, value: done.value });
  };
  const [first] = props.entries;
  return (
    <Dialog
      open
      onClose={() => props.onClose(pending())}
      title={
        props.entries.length === 1 && first
          ? m.move_title_one({ title: first.title })
          : m.move_title_many({ count: props.entries.length })
      }
      description={m.move_intro()}
    >
      <Show
        when={pending()}
        fallback={
          <form
            class="grid gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            <label for={id} class="grid gap-1.5 font-medium">
              {m.move_target()}
              <select
                id={id}
                class={selectClass}
                value={chosen()}
                onChange={(event) => setTarget(event.currentTarget.value)}
              >
                <For each={targets()}>
                  {(vault) => <option value={vault.idText}>{vault.name}</option>}
                </For>
              </select>
            </label>
            <ErrorNote error={error()} />
            <DialogFooter>
              <Button onClick={() => props.onClose()}>{m.ui_cancel()}</Button>
              <Button type="submit" variant="primary" disabled={busy() || !chosen()}>
                {m.move_confirm()}
              </Button>
            </DialogFooter>
          </form>
        }
      >
        {(moved) => (
          <>
            <p role="status">{m.move_pending()}</p>
            <DialogFooter>
              <Button variant="primary" onClick={() => props.onClose(moved())}>
                {m.ui_close()}
              </Button>
            </DialogFooter>
          </>
        )}
      </Show>
    </Dialog>
  );
};

export const createMove = (deps: MoveDeps, nav: Navigation) => {
  const [moving, setMoving] = createSignal<ShownEntry[]>();
  /** The entry on screen moved: on to where it is now; any other move leaves the screen as it is */
  const follow = (to: string, value: Moved) => {
    const route = nav.route();
    const open = route.page === "entries" ? route.entry : undefined;
    const now = value.moved.find((move) => move.from === open);
    if (now)
      nav.go(routePath({ page: "entries", filter: { kind: "vault", id: to }, entry: now.to }));
  };
  return {
    /** Whether there is a vault these entries could move to */
    possible: (entries: readonly ShownEntry[]) => targetsFor(entries, deps.targets).length > 0,
    start: (entries: ShownEntry[]) => setMoving(entries),
    dialog: () => (
      <Show when={moving()} keyed>
        {(entries) => (
          <MoveDialog
            entries={entries}
            deps={deps}
            onClose={(moved) => {
              setMoving(undefined);
              if (moved) follow(moved.to, moved.value);
            }}
          />
        )}
      </Show>
    ),
  };
};
