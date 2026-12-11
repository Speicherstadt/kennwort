/**
 * Deleting entries in the open app (issue 176; DESIGN.md, Aufbau): „Löschen …“ in an entry's menu
 * asks first and moves the entry to the trash of its vault; „Papierkorb · N“ under the list opens
 * the trash, where an entry comes back or, after a second question, is deleted for good (P-09).
 * Only for vaults this account may write in: a reader sees neither.
 */
import type { ShownEntry } from "@kennwort/client/entries/entries.ts";
import type { SaveError } from "@kennwort/client/entries/entry-store.ts";
import { TRASH_DAYS } from "@kennwort/client/entries/entry-trash.ts";
import { Button, Dialog, getLocale, Icon, IconButton, m } from "@kennwort/ui";
import { Trash2 } from "@kennwort/ui/icons";
import { createSignal, For, Show } from "solid-js";
import type { Navigation } from "../navigation.ts";
import { type ListFilter, routePath } from "../routes.ts";

type Done = { ok: true } | { ok: false; error: SaveError };
type Write = (vaultIdText: string, entryIdText: string) => Promise<Done>;

/** An entry in the trash, as its dialog lists it */
export type TrashedEntry = { id: string; title: string; vault: string; trashedAt: number };

export type TrashDeps = {
  /** What lies in the trash of the vaults this account may write in now */
  trashed: () => TrashedEntry[];
  trashEntry: Write;
  /** Several entries of one vault to its trash, in one step */
  trashEntries: (vaultIdText: string, entryIdTexts: string[]) => Promise<Done>;
  restoreEntry: Write;
  purgeEntry: Write;
  vaultName: (id: string) => string;
};

/** The trash a list leads to: a vault's own, every vault's under „Alle Einträge“, else none */
export const trashOf = (entries: readonly TrashedEntry[], filter: ListFilter) =>
  filter.kind === "all"
    ? [...entries]
    : filter.kind === "vault"
      ? entries.filter((entry) => entry.vault === filter.id)
      : [];

const errorText = (error: SaveError) =>
  error === "read-only"
    ? m.trash_error_read_only()
    : error === "rotation-due"
      ? m.trash_error_rotation_due()
      : error === "not-saved"
        ? m.trash_error_not_saved()
        : m.trash_error_unreachable();

export const ErrorNote = (props: { error: SaveError | undefined }) => (
  <Show when={props.error}>
    {(error) => (
      <p role="alert" class="rounded-lg border border-danger px-3 py-2 text-[13px] text-danger">
        {errorText(error())}
      </p>
    )}
  </Show>
);

/** The day the trash deletes an entry for good */
const lastDay = (trashedAt: number) =>
  new Intl.DateTimeFormat(getLocale(), { dateStyle: "medium" }).format(
    (trashedAt + TRASH_DAYS * 24 * 60 * 60) * 1000,
  );

/**
 * A question before something is deleted: „Abbrechen“ is the safe choice and has the focus; the
 * dialog stays open and says why when the write did not work
 */
const Confirm = (props: {
  title: string;
  text: string;
  confirm: string;
  write: () => Promise<Done>;
  onClose: (done: boolean) => void;
}) => {
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<SaveError>();
  const run = async () => {
    setBusy(true);
    setError(undefined);
    const done = await props.write();
    setBusy(false);
    if (done.ok) props.onClose(true);
    else setError(done.error);
  };
  return (
    <Dialog
      open
      onClose={() => props.onClose(false)}
      title={props.title}
      description={props.text}
      variant="destructive"
      size="sm"
      role="alertdialog"
      footer={
        <>
          <Button autofocus onClick={() => props.onClose(false)}>
            {m.ui_cancel()}
          </Button>
          <Button variant="danger" disabled={busy()} onClick={() => void run()}>
            {props.confirm}
          </Button>
        </>
      }
    >
      <ErrorNote error={error()} />
    </Dialog>
  );
};

const TrashRow = (props: {
  entry: TrashedEntry;
  deps: TrashDeps;
  onError: (error: SaveError | undefined) => void;
  onPurge: () => void;
}) => {
  const [busy, setBusy] = createSignal(false);
  const restore = async () => {
    setBusy(true);
    props.onError(undefined);
    const done = await props.deps.restoreEntry(props.entry.vault, props.entry.id);
    setBusy(false);
    if (!done.ok) props.onError(done.error);
  };
  return (
    <li class="flex items-center gap-2 px-3.5 py-2">
      <div class="grid min-w-0 flex-1 gap-0.5">
        <span class="truncate font-medium">{props.entry.title}</span>
        <span class="truncate text-xs text-muted-foreground">
          {m.trash_item_until({
            vault: props.deps.vaultName(props.entry.vault),
            date: lastDay(props.entry.trashedAt),
          })}
        </span>
      </div>
      <Button
        size="sm"
        class="h-11 md:h-7"
        disabled={busy()}
        aria-label={m.trash_restore_of({ title: props.entry.title })}
        onClick={() => void restore()}
      >
        {m.trash_restore()}
      </Button>
      <IconButton
        label={m.trash_purge_of({ title: props.entry.title })}
        class="size-11 text-danger md:size-7"
        disabled={busy()}
        onClick={() => props.onPurge()}
      >
        <Icon icon={Trash2} />
      </IconButton>
    </li>
  );
};

const TrashDialog = (props: { entries: TrashedEntry[]; deps: TrashDeps; onClose: () => void }) => {
  const [error, setError] = createSignal<SaveError>();
  const [purging, setPurging] = createSignal<TrashedEntry>();
  return (
    <Dialog
      open
      onClose={props.onClose}
      title={m.trash_title()}
      description={m.trash_intro({ days: TRASH_DAYS })}
    >
      <ErrorNote error={error()} />
      <Show
        when={props.entries.length > 0}
        fallback={
          <p class="rounded-xl border border-dashed border-border px-4 py-8 text-center text-muted-foreground">
            {m.trash_empty()}
          </p>
        }
      >
        <ul
          aria-label={m.trash_title()}
          class="grid divide-y divide-border rounded-xl border border-border"
        >
          <For each={props.entries}>
            {(entry) => (
              <TrashRow
                entry={entry}
                deps={props.deps}
                onError={setError}
                onPurge={() => setPurging(entry)}
              />
            )}
          </For>
        </ul>
      </Show>
      <Show when={purging()} keyed>
        {(entry) => (
          <Confirm
            title={m.trash_purge_title({ title: entry.title })}
            text={m.trash_purge_text()}
            confirm={m.trash_purge_confirm()}
            write={() => props.deps.purgeEntry(entry.vault, entry.id)}
            onClose={() => setPurging(undefined)}
          />
        )}
      </Show>
    </Dialog>
  );
};

/** Each vault's entries among these to its trash; the first failure is what the question shows */
const trashAll = async (deps: TrashDeps, entries: readonly ShownEntry[]): Promise<Done> => {
  const byVault = Map.groupBy(entries, (entry) => entry.vault);
  const done = await Promise.all(
    [...byVault].map(([vault, inVault]) =>
      deps.trashEntries(
        vault,
        inVault.map((entry) => entry.id),
      ),
    ),
  );
  return done.find((result) => !result.ok) ?? { ok: true };
};

export const createTrash = (deps: TrashDeps, nav: Navigation) => {
  const [deleting, setDeleting] = createSignal<ShownEntry>();
  const [deletingMany, setDeletingMany] = createSignal<ShownEntry[]>();
  const [shown, setShown] = createSignal<ListFilter>();
  /** The entry is in no list any more: back to the list it was opened from */
  const leaveEntry = () => {
    const route = nav.route();
    if (route.page === "entries" && route.entry)
      nav.go(routePath({ page: "entries", filter: route.filter }));
  };
  return {
    startDelete: (entry: ShownEntry) => setDeleting(entry),
    /** The same question for several entries chosen in the list */
    startDeleteMany: (entries: ShownEntry[]) => {
      const [only] = entries;
      // One entry is asked about by its name
      if (entries.length === 1 && only) setDeleting(only);
      else setDeletingMany(entries);
    },
    /** How many entries the trash of a list holds; the list links to it only when it holds any */
    count: (filter: ListFilter) => trashOf(deps.trashed(), filter).length,
    open: (filter: ListFilter) => setShown(filter),
    dialogs: () => (
      <>
        <Show when={deleting()} keyed>
          {(entry) => (
            <Confirm
              title={m.trash_delete_title({ title: entry.title })}
              text={m.trash_delete_text({ vault: deps.vaultName(entry.vault), days: TRASH_DAYS })}
              confirm={m.trash_delete_confirm()}
              write={() => deps.trashEntry(entry.vault, entry.id)}
              onClose={(done) => {
                setDeleting(undefined);
                if (done) leaveEntry();
              }}
            />
          )}
        </Show>
        <Show when={deletingMany()} keyed>
          {(entries) => (
            <Confirm
              title={m.trash_delete_many_title({ count: entries.length })}
              text={m.trash_delete_many_text({ days: TRASH_DAYS })}
              confirm={m.trash_delete_confirm()}
              write={() => trashAll(deps, entries)}
              onClose={(done) => {
                setDeletingMany(undefined);
                if (done) leaveEntry();
              }}
            />
          )}
        </Show>
        <Show when={shown()} keyed>
          {(filter) => (
            <TrashDialog
              entries={trashOf(deps.trashed(), filter)}
              deps={deps}
              onClose={() => setShown(undefined)}
            />
          )}
        </Show>
      </>
    ),
  };
};
