import { existsSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { migrate, openDatabase } from "./db/database.ts";
import { startServer } from "./testing/start-server.ts";
import { SERVER_VERSION } from "./version.ts";

describe("the server process", () => {
  it("starts with an empty database, migrates it and answers /health", async () => {
    const { child, database, response } = await startServer(
      ["bun", "src/main.ts"],
      28101 + Math.floor(Math.random() * 500),
    );
    try {
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ status: "ok", database: "ok" });
      expect(existsSync(database)).toBe(true);
    } finally {
      child.kill();
    }
  });

  it("exits with a clear message on a database a newer version migrated (#187)", () => {
    const database = join(mkdtempSync(join(tmpdir(), "kennwort-newer-")), "kennwort.db");
    const db = openDatabase(database);
    migrate(db);
    // What a later release leaves behind: one more migration and its own version
    db.$client.exec(
      `INSERT INTO __drizzle_migrations (hash, created_at) VALUES ('of-a-later-release', 9999999999999);
       INSERT INTO server_keys (name, value, created_at) VALUES ('migrated-by', '99.1.0', 1)`,
    );
    db.$client.close();
    const child = Bun.spawnSync(["bun", "src/main.ts"], {
      cwd: join(import.meta.dirname, ".."),
      // A server that starts anyway would run forever
      timeout: 4000,
      env: {
        ...process.env,
        KENNWORT_PORT: "28100",
        KENNWORT_DATABASE: database,
        KENNWORT_AUTH_SECRET: "smoke-test-secret-of-at-least-32-chars",
      },
    });
    expect(child.exitCode).toBe(1);
    const lines = child.stdout.toString().trim().split("\n");
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0] ?? "")).toMatchObject({
      level: "error",
      message: "the database was migrated by a newer Kennwort: start that version or a newer one",
      migratedBy: "99.1.0",
      serverVersion: SERVER_VERSION,
    });
    expect(child.stdout.toString()).not.toContain("listening");
  });
});

describe("startServer", () => {
  it("kills a child that never starts listening", async () => {
    const started = startServer(["sleep", "30"], 28798, 300);
    await expect(started).rejects.toThrow("server did not start");
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(Bun.spawnSync(["pgrep", "-fx", "sleep 30"]).stdout.toString().trim()).toBe("");
  });

  it("fails when its own server cannot start because the port is taken", async () => {
    const port = 28601 + Math.floor(Math.random() * 90);
    const other = Bun.serve({ port, fetch: () => Response.json({ status: "ok", database: "ok" }) });
    try {
      await expect(startServer(["bun", "src/main.ts"], port)).rejects.toThrow(
        "server exited with 1",
      );
    } finally {
      other.stop(true);
    }
  });
});
