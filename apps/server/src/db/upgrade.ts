/**
 * Brings the database to this server's schema at the start, without risking what is in it (#187).
 * A database that went through migrations this server does not know belongs to a newer version:
 * the server refuses to start on it instead of running on a schema it only half understands, and
 * names the version that migrated it (kept in server_keys). Before it applies new migrations to a
 * database that already holds some, it writes a whole copy beside it (backup.ts, `VACUUM INTO`),
 * which `restore` of the older version takes back; without the copy it does not migrate.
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
  migrations?: readonly EmbeddedMigration[];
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

/** Deletes all but the newest copies; only files named exactly as this module names them */
const pruneCopies = (database: string) => {
  const prefix = `${basename(database)}${COPY_INFIX}`;
  const times = readdirSync(dirname(database))
    .filter((name) => name.startsWith(prefix) && /^\d+$/.test(name.slice(prefix.length)))
    .map((name) => Number(name.slice(prefix.length)))
    .sort((a, b) => b - a);
  for (const time of times.slice(KEPT_COPIES))
    rmSync(join(dirname(database), `${prefix}${time}`), { force: true });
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
  if (copy && !backupDatabase(database, copy).ok) return { ok: false, error: "copy-failed" };
  migrate(db, [...list]);
  if (pending > 0 || migratedBy(db) === undefined) noteVersion(db, deps.version, deps.now());
  if (copy) pruneCopies(database);
  return { ok: true, value: { applied: pending, copy } };
};
