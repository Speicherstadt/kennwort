/**
 * The trash of a vault (issue 176, P-09 in docs/sicherheitsdesign.md): deleting moves an entry
 * there, as its next version; from there it comes back, or is deleted for good with a tombstone.
 * What lay there for TRASH_DAYS is deleted for good by the next device of someone who may edit;
 * until then no device shows it any more.
 */
import {
  bytes,
  type Device,
  type EntryContent,
  idKey,
  purge,
  restore,
  trash,
} from "@kennwort/core";
import { queuedAsBefore } from "./entry-import.ts";
import type { SaveError, SyncChange, SyncEntries, VaultState } from "./entry-store.ts";

/** How long an entry stays in the trash before it is deleted for good */
export const TRASH_DAYS = 30;
const TRASH_SECONDS = TRASH_DAYS * 24 * 60 * 60;

export const isTrashed = (content: EntryContent) => content.trashedAt !== undefined;
/** In the trash for longer than it keeps entries, at this time (Unix seconds) */
export const isExpired = (content: EntryContent, now: number) =>
  content.trashedAt !== undefined && content.trashedAt + TRASH_SECONDS <= now;

type Done = { ok: true; value: string } | { ok: false; error: SaveError };
const seconds = () => Math.floor(Date.now() / 1000);

type Deps = {
  syncChange: SyncChange;
  syncEntries: SyncEntries;
  states: () => readonly VaultState[];
  current: (vaultIdText: string) => VaultState | undefined;
  update: (vaultIdText: string, change: (state: VaultState) => VaultState) => void;
};

export const entryTrash = ({ syncChange, syncEntries, states, current, update }: Deps) => {
  /**
   * Queues what `change` makes of the entry and syncs it. Not saved when there was nothing to
   * change, or when the entry is gone and was meant to stay (`gone`: it was meant to go). What the
   * server did not take does not stay queued: the person was asked, hears that nothing was changed
   * and may leave it at that, so no later write of the vault sends it, a tombstone least of all
   */
  const write = async (
    vaultIdText: string,
    entryIdText: string,
    change: (device: Device, entryId: Uint8Array) => Device,
    gone: boolean,
  ): Promise<Done> => {
    const entryId = bytes(16).safeParse(entryIdText);
    if (!entryId.success) return { ok: false, error: "unreachable" };
    const queued = { any: false };
    const before = current(vaultIdText)?.device.queue ?? [];
    const saved = await syncChange(vaultIdText, entryId.data, (device) => {
      const next = change(device, entryId.data);
      queued.any = next !== device;
      return next;
    });
    if (!saved.ok) {
      update(vaultIdText, (state) => queuedAsBefore(state, before, [entryId.data]));
      return saved;
    }
    const isGone = saved.value.known.get(idKey(entryId.data))?.gone === true;
    return queued.any && isGone === gone
      ? { ok: true, value: entryIdText }
      : { ok: false, error: "not-saved" };
  };

  return {
    /** Moves the entry to the trash of its vault */
    trashEntry: (vaultIdText: string, entryIdText: string) =>
      write(vaultIdText, entryIdText, (d, id) => trash(d, id, seconds()), false),
    /** Takes the entry out of the trash */
    restoreEntry: (vaultIdText: string, entryIdText: string) =>
      write(vaultIdText, entryIdText, restore, false),
    /** Deletes the entry for good; another device may have done so already */
    purgeEntry: (vaultIdText: string, entryIdText: string) =>
      write(vaultIdText, entryIdText, purge, true),
    /**
     * Deletes for good what lay in the trash for longer than it keeps entries, in every vault this
     * account may write in now. What the server does not take is tried again at the next load.
     */
    purgeExpired: async () => {
      const now = seconds();
      for (const state of states()) {
        if (state.vault.role === "read" || state.vault.log.rotationDue) continue;
        const due = [...state.device.known.values()]
          .filter((known) => !known.gone && isExpired(known.content, now))
          .map((known) => known.entryId);
        if (due.length > 0)
          await syncEntries(state.vault.idText, due, (device) => due.reduce(purge, device));
      }
    },
  };
};
