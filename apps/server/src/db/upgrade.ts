/**
 * Brings the database to this server's schema at the start, without risking what is in it (#187).
 * A database that went through migrations this server does not know belongs to a newer version:
 * the server refuses to start on it instead of running on a schema it only half understands, and
 * names the version that migrated it (kept in server_keys). Before it applies new migrations to a
 * database that already holds some, it writes a whole copy beside it (backup.ts, `VACUUM INTO`),
 * which `restore` of the older version takes back; without the copy it does not migrate.
 *
 * drizzle-orm itself compares no hash: it applies every migration newer than the newest row's
 * created_at (drizzle-orm 0.45.4, sqlite-core/dialect.js, SQLiteSyncDialect.migrate), so an older
 * server finds nothing to do on a newer database and runs. Hence the check here, by the hashes it
 * writes (migrator.js: SHA-256 of the migration's SQL).
 */
import { readdirSync, rmSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { backupDatabase } from "../operations/backup.ts";
import { type Db, migrate, migrationHash } from "./database.ts";
import type { EmbeddedMigration } from "./embed.ts";
import { migrations } from "./migrations.gen.ts";

/** How many copies from before a migration stay beside the database */
export const KEPT_COPIES = 3;
const COPY_INFIX = ".before-migration-";
const MIGRATED_BY = "migrated-by";

export type UpgradeDeps = {
  now: () => number;
  /** This server's version, X.Y.Z */
  version: string;
  /** The migrations this server knows; only tests pass others */
  migrations?: readonly EmbeddedMigration[] /** Writes the copy; only tests pass another, to let it fail */;
  backup?: typeof backupDatabase;
};

export type UpgradeResult =
  | { ok: true; value: { applied: number; copy: string | undefined } }
  | { ok: false; error: "newer-schema"; migratedBy: string | undefined }
  | { ok: false; error: "copy-failed" };

/** The rows of a query, none when its table is not there yet */
const rows = <T>(db: Db, query: string) => {
  try {
    return db.$client.query(query).all() as T[];
  } catch {
    return [];
  }
};

const appliedHashes = (db: Db) =>
  rows<{ hash: string }>(db, "SELECT hash FROM __drizzle_migrations").map((row) => row.hash);

const migratedBy = (db: Db) =>
  rows<{ value: string }>(db, `SELECT value FROM server_keys WHERE name = '${MIGRATED_BY}'`)[0]
    ?.value;

const noteVersion = (db: Db, version: string, at: number) =>
  db.$client
    .query(
      `INSERT INTO server_keys (name, value, created_at) VALUES ('${MIGRATED_BY}', ?1, ?2)
       ON CONFLICT (name) DO UPDATE SET value = ?1, created_at = ?2`,
    )
    .run(version, at);

const besideDatabase = (database: string, pattern: RegExp) => {
  const prefix = `${basename(database)}${COPY_INFIX}`;
  return readdirSync(dirname(database))
    .filter((name) => name.startsWith(prefix) && pattern.test(name.slice(prefix.length)))
    .map((name) => join(dirname(database), name));
};

/**
 * Deletes what a copy left behind that was cut off, such as by a kill or a power cut: the
 * unfinished file of backup.ts, which nothing else removes and which would fill the volume
 */
const clearCutOffCopies = (database: string) => {
  for (const file of besideDatabase(database, /^\d+\.partial-[0-9a-f]{12}$/))
    rmSync(file, { force: true });
};

/**
 * Deletes all but the newest copies; only files named exactly as this module names them. The copy
 * just written always stays, whatever its time: a clock set back must not make it the oldest
 */
const pruneCopies = (database: string, written: string) => {
  const time = (file: string) => Number(file.slice(file.lastIndexOf("-") + 1));
  const earlier = besideDatabase(database, /^\d+$/)
    .filter((file) => basename(file) !== basename(written))
    .sort((a, b) => time(b) - time(a));
  for (const file of earlier.slice(KEPT_COPIES - 1)) rmSync(file, { force: true });
};

/** False when the copy was not written, whether the backup says so or throws (no space, no right) */
const copied = (backup: typeof backupDatabase, database: string, copy: string) => {
  try {
    return backup(database, copy).ok;
  } catch {
    return false;
  }
};

export const upgradeDatabase = (db: Db, database: string, deps: UpgradeDeps): UpgradeResult => {
  const list = deps.migrations ?? migrations;
  const known = new Set(list.map(migrationHash));
  const before = appliedHashes(db);
  if (!before.every((hash) => known.has(hash)))
    return { ok: false, error: "newer-schema", migratedBy: migratedBy(db) };
  const pending = known.size - before.length;
  // A fresh database has nothing to lose, one in memory no file to copy
  const copy =
    pending > 0 && before.length > 0 && database !== ":memory:"
      ? `${database}${COPY_INFIX}${deps.now()}`
      : undefined;
  if (copy) clearCutOffCopies(database);
  if (copy && !copied(deps.backup ?? backupDatabase, database, copy))
    return { ok: false, error: "copy-failed" };
  // Before migrating: a migration that fails on every restart must not pile up copies
  if (copy) pruneCopies(database, copy);
  migrate(db, [...list]);
  if (pending > 0 || migratedBy(db) === undefined) noteVersion(db, deps.version, deps.now());
  return { ok: true, value: { applied: pending, copy } };
};
