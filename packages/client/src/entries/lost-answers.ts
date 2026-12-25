/**
 * Saves whose answer never came (issue #321): the server may have stored them all the same. The form
 * stays open and saves again, and must not take its own version for someone else's. Which version is
 * its own the record itself says: it carries the very signature this device sent.
 */
import type { EditBase, EntryContent, EntryRecord, SyncServer } from "@kennwort/core";
import { constantTimeEqual } from "@kennwort/crypto";

/** The record a save sent last, and the content it was made of, before others' changes came in */
export type Unanswered = { record: EntryRecord; content: EntryContent };

/** The server, telling of every record before it is sent */
export const telling = (
  server: SyncServer,
  sending: ((record: EntryRecord) => void) | undefined,
): SyncServer =>
  sending
    ? {
        ...server,
        push: (record, attachments) => {
          sending(record);
          return server.push(record, attachments);
        },
      }
    : server;

/**
 * What the form's next save starts from: the newest of its own saves the server has, even below
 * a later version of someone else's, or else the entry as the form opened with it. The version stays
 * the opened one: what others changed was merged into the stored record only, so the sync has to
 * merge it in again.
 */
export const startAfter = async (
  server: SyncServer,
  opened: EditBase,
  unanswered: readonly Unanswered[],
): Promise<EditBase> => {
  const entryId = unanswered[0]?.record.entryId;
  if (!entryId) return opened;
  const stored = await (server.versions?.(entryId) ?? server.pull());
  const own = unanswered.findLast(({ record }) =>
    stored.some(({ signature }) => constantTimeEqual(signature, record.signature)),
  );
  return own ? { version: opened.version, content: own.content } : opened;
};
