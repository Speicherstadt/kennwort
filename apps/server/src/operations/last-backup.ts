/**
 * When the last backup was made (#197): `backup` and the automatic backups (#188) note it in the
 * database they copied (server_keys); the operator's status tells it, and the notice about an old
 * backup goes by it. The copy itself is taken before the note, so a backup never
 * holds its own time.
 */
import { Database } from "bun:sqlite";
import type { Db } from "../db/database.ts";

const LAST_BACKUP = "last-backup";

const NOTE = `INSERT INTO server_keys (name, value, created_at) VALUES ('${LAST_BACKUP}', ?1, ?2)
  ON CONFLICT (name) DO UPDATE SET value = ?1, created_at = ?2`;

/** Notes a backup the server made itself, through the connection it has */
export const noteBackup = (db: Db, at: number) => void db.$client.query(NOTE).run(String(at), at);

/** For `backup`, another process: false when the note could not be written; the backup is whole all the same */
export const recordBackup = (database: string, at: number) => {
  try {
    const db = new Database(database);
    try {
      // The running server writes too; wait for it instead of failing at once
      db.exec("PRAGMA busy_timeout = 5000");
      db.query(NOTE).run(String(at), at);
      return true;
    } finally {
      db.close();
    }
  } catch {
    return false;
  }
};

/** The time of the last backup in ms, undefined when none was made */
export const lastBackupAt = (db: Db) => {
  const row = db.$client
    .query(`SELECT value FROM server_keys WHERE name = '${LAST_BACKUP}'`)
    .get() as { value: string } | null;
  const at = Number(row?.value);
  return row && Number.isSafeInteger(at) ? at : undefined;
};
