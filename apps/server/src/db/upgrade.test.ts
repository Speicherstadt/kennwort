import { Database } from "bun:sqlite";
import { existsSync, mkdtempSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { backupDatabase } from "../operations/backup.ts";
import { restoreDatabase } from "../operations/restore.ts";
import { openDatabase } from "./database.ts";
import { migrations } from "./migrations.gen.ts";
import { KEPT_COPIES, upgradeDatabase } from "./upgrade.ts";

const older = migrations.slice(0, -1);
const scratch = () => join(mkdtempSync(join(tmpdir(), "kennwort-upgrade-")), "kennwort.db");

/** One start of a server of `version` that knows `list`; closes the database like a stop does */
const start = (path: string, version: string, list = migrations, now = 1_800_000_000_000) => {
  const db = openDatabase(path);
  try {
    return upgradeDatabase(db, path, { now: () => now, version, migrations: list });
  } finally {
    db.$client.exec("PRAGMA journal_mode = DELETE");
    db.$client.close();
  }
};

const query = <T>(path: string, sql: string) => {
  const db = new Database(path, { readonly: true });
  try {
    return db.query(sql).all() as T[];
  } finally {
    db.close();
  }
};
const applied = (path: string) => query(path, "SELECT hash FROM __drizzle_migrations").length;
const companyIds = (path: string) =>
  query<{ id: string }>(path, "SELECT id FROM companies").map((row) => row.id);
const addCompany = (path: string, id: string) => {
  const db = new Database(path);
  db.exec(`INSERT INTO companies (id, created_at) VALUES ('${id}', 1)`);
  db.close();
};
const copies = (path: string) =>
  readdirSync(dirname(path))
    .filter((name) => name.startsWith(`${basename(path)}.before-migration-`))
    .sort();

describe("upgradeDatabase", () => {
  it("migrates a fresh database without a copy and notes the version that did it", () => {
    const path = scratch();
    expect(start(path, "1.2.0")).toEqual({
      ok: true,
      value: { applied: migrations.length, copy: undefined },
    });
    expect(applied(path)).toBe(migrations.length);
    expect(copies(path)).toEqual([]);
    expect(query(path, "SELECT value FROM server_keys WHERE name = 'migrated-by'")).toEqual([
      { value: "1.2.0" },
    ]);
  });

  it("refuses a database with migrations this server does not know and names the version it needs", () => {
    const path = scratch();
    expect(start(path, "1.3.0").ok).toBe(true);
    addCompany(path, "weber");
    expect(start(path, "1.2.0", older)).toEqual({
      ok: false,
      error: "newer-schema",
      migratedBy: "1.3.0",
    });
    // Nothing was touched: no copy, no migration, the data as it was
    expect(copies(path)).toEqual([]);
    expect(applied(path)).toBe(migrations.length);
    expect(companyIds(path)).toEqual(["weber"]);
  });

  it("refuses a newer database even when it does not say which version migrated it", () => {
    const path = scratch();
    expect(start(path, "1.3.0").ok).toBe(true);
    const db = new Database(path);
    db.exec("DELETE FROM server_keys WHERE name = 'migrated-by'");
    db.close();
    expect(start(path, "1.2.0", older)).toEqual({
      ok: false,
      error: "newer-schema",
      migratedBy: undefined,
    });
  });

  it("notes its version on a database from before it kept one, for an older server to name", () => {
    const path = scratch();
    expect(start(path, "1.3.0").ok).toBe(true);
    // What a server from before #187 left: every migration, no word on who applied them
    const db = new Database(path);
    db.exec("DELETE FROM server_keys WHERE name = 'migrated-by'");
    db.close();
    expect(start(path, "1.3.1", migrations, 77)).toEqual({
      ok: true,
      value: { applied: 0, copy: undefined },
    });
    expect(
      query(path, "SELECT value, created_at FROM server_keys WHERE name = 'migrated-by'"),
    ).toEqual([{ value: "1.3.1", created_at: 77 }]);
    expect(start(path, "1.2.0", older)).toEqual({
      ok: false,
      error: "newer-schema",
      migratedBy: "1.3.1",
    });
  });

  it("copies the old state next to the database before a migration, for restore to put back", () => {
    const path = scratch();
    expect(start(path, "1.2.0", older).ok).toBe(true);
    addCompany(path, "weber");

    const updated = start(path, "1.3.0", migrations, 1_800_000_000_123);
    const copy = `${path}.before-migration-1800000000123`;
    expect(updated).toEqual({ ok: true, value: { applied: 1, copy } });
    expect(statSync(copy).mode & 0o777).toBe(0o600);
    expect(applied(copy)).toBe(older.length);
    expect(applied(path)).toBe(migrations.length);
    addCompany(path, "written-after-the-update");

    // The way back: the old version takes the copy with `restore` and starts on it
    const now = () => 1_800_000_000_999;
    expect(restoreDatabase(copy, path, { now, migrations: older }).ok).toBe(true);
    expect(companyIds(path)).toEqual(["weber"]);
    expect(start(path, "1.2.0", older)).toEqual({
      ok: true,
      value: { applied: 0, copy: undefined },
    });
  });

  it("makes no copy when there is nothing to migrate and keeps the version that migrated last", () => {
    const path = scratch();
    expect(start(path, "1.3.0").ok).toBe(true);
    expect(start(path, "1.3.1")).toEqual({ ok: true, value: { applied: 0, copy: undefined } });
    expect(copies(path)).toEqual([]);
    expect(query(path, "SELECT value FROM server_keys WHERE name = 'migrated-by'")).toEqual([
      { value: "1.3.0" },
    ]);
  });

  it("keeps the newest copies only and deletes nothing else beside the database", () => {
    const path = scratch();
    expect(start(path, "1.2.0", older).ok).toBe(true);
    const earlier = [100, 200, 300, 1000].map((time) => `${path}.before-migration-${time}`);
    for (const copy of earlier) expect(backupDatabase(path, copy).ok).toBe(true);
    const bystanders = [
      `${path}.replaced-1`,
      `${path}.before-migration-notes`,
      `${path}.before-migration-50.txt`,
      join(dirname(path), "other.db.before-migration-1"),
    ];
    for (const file of bystanders) writeFileSync(file, "keep");

    expect(start(path, "1.3.0", migrations, 2000).ok).toBe(true);
    expect(KEPT_COPIES).toBe(3);
    // By time, not by name: 1000 is newer than 300
    expect(copies(path).filter((name) => /-\d+$/.test(name))).toEqual([
      `${basename(path)}.before-migration-1000`,
      `${basename(path)}.before-migration-2000`,
      `${basename(path)}.before-migration-300`,
    ]);
    for (const file of bystanders) expect(existsSync(file)).toBe(true);
  });

  it("keeps the copy it just wrote when the clock went back behind the older copies", () => {
    const path = scratch();
    expect(start(path, "1.2.0", older).ok).toBe(true);
    addCompany(path, "weber");
    // Copies of earlier updates, named by a clock that was ahead of the one now (no RTC, a reset)
    for (const time of [5000, 6000, 7000])
      expect(backupDatabase(path, `${path}.before-migration-${time}`).ok).toBe(true);

    const copy = `${path}.before-migration-2000`;
    expect(start(path, "1.3.0", migrations, 2000)).toEqual({
      ok: true,
      value: { applied: 1, copy },
    });
    // The only copy of the state this migration changed is still there, among no more than three
    expect(existsSync(copy)).toBe(true);
    expect(companyIds(copy)).toEqual(["weber"]);
    expect(copies(path)).toEqual([
      `${basename(path)}.before-migration-2000`,
      `${basename(path)}.before-migration-6000`,
      `${basename(path)}.before-migration-7000`,
    ]);
  });

  it("keeps the copy it just wrote whatever way the path of the database is spelled", () => {
    const plain = scratch();
    // The same file, as a setting like ./data/kennwort.db names it
    const path = `${dirname(plain)}/./${basename(plain)}`;
    expect(start(path, "1.2.0", older).ok).toBe(true);
    for (const time of [5000, 6000, 7000])
      expect(backupDatabase(plain, `${plain}.before-migration-${time}`).ok).toBe(true);
    expect(start(path, "1.3.0", migrations, 2000).ok).toBe(true);
    expect(copies(plain)).toEqual([
      `${basename(plain)}.before-migration-2000`,
      `${basename(plain)}.before-migration-6000`,
      `${basename(plain)}.before-migration-7000`,
    ]);
  });

  it("removes what a copy that was cut off left behind, and nothing named otherwise", () => {
    const path = scratch();
    expect(start(path, "1.2.0", older).ok).toBe(true);
    // A server killed while it copied leaves the unfinished file of backup.ts, as large as it got
    const leftovers = [
      `${path}.before-migration-5.partial-0123456789ab`,
      `${path}.before-migration-6.partial-ba9876543210`,
    ];
    const bystanders = [
      `${path}.before-migration-5.partial-notes`,
      `${path}.partial-0123456789ab`,
      join(dirname(path), "other.db.before-migration-5.partial-0123456789ab"),
    ];
    for (const file of [...leftovers, ...bystanders]) writeFileSync(file, "half a copy");

    expect(start(path, "1.3.0", migrations, 2000).ok).toBe(true);
    for (const file of leftovers) expect(existsSync(file)).toBe(false);
    for (const file of bystanders) expect(existsSync(file)).toBe(true);
  });

  it("does not migrate when the copy cannot be written", () => {
    const path = scratch();
    expect(start(path, "1.2.0", older).ok).toBe(true);
    // Something is already there under the copy's name; a backup never overwrites
    writeFileSync(`${path}.before-migration-7`, "in the way");
    expect(start(path, "1.3.0", migrations, 7)).toEqual({ ok: false, error: "copy-failed" });
    expect(applied(path)).toBe(older.length);
  });

  it("does not migrate either when writing the copy throws, as on a full or read-only volume", () => {
    const path = scratch();
    expect(start(path, "1.2.0", older).ok).toBe(true);
    const db = openDatabase(path);
    const full = () => {
      throw new Error("ENOSPC: no space left on device");
    };
    const deps = { now: () => 9, version: "1.3.0", backup: full };
    expect(upgradeDatabase(db, path, deps)).toEqual({ ok: false, error: "copy-failed" });
    db.$client.close();
    expect(applied(path)).toBe(older.length);
  });

  it("keeps no more copies than the limit when the migration itself fails on every start", () => {
    const path = scratch();
    expect(start(path, "1.2.0", older).ok).toBe(true);
    const broken = [
      ...older,
      { tag: "9999_broken", when: 9_999_999_999_999, breakpoints: true, sql: "NOT SQL AT ALL;" },
    ];
    // A container that restarts on failure starts again and again
    for (const attempt of [1, 2, 3, 4, 5, 6])
      expect(() => start(path, "1.3.0", broken, 1000 + attempt)).toThrow();
    expect(copies(path)).toHaveLength(KEPT_COPIES);
    expect(applied(path)).toBe(older.length);
  });

  it("migrates a database in memory, which has no file to copy", () => {
    const db = openDatabase(":memory:");
    const deps = { now: () => 1, version: "1.2.0" };
    expect(upgradeDatabase(db, ":memory:", { ...deps, migrations: older }).ok).toBe(true);
    expect(upgradeDatabase(db, ":memory:", deps)).toEqual({
      ok: true,
      value: { applied: 1, copy: undefined },
    });
  });
});
