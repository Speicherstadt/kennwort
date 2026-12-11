import { existsSync, mkdtempSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { migrate, openDatabase } from "./db/database.ts";
import { companies } from "./db/schema.ts";
import { createLog } from "./log.ts";
import { shutdown } from "./shutdown.ts";
import { startServer } from "./testing/start-server.ts";

describe("shutdown", () => {
  it("stops the server with its open connections, then closes the database, in this order", () => {
    const db = openDatabase(":memory:");
    migrate(db);
    const steps: string[] = [];
    const server = {
      stop: (closeActiveConnections?: boolean) => {
        // Still open here: a request that is being answered can finish its statement
        db.$client.query("SELECT 1").get();
        steps.push(`stop(${closeActiveConnections})`);
      },
    };
    const log = createLog("info", (line) => steps.push(JSON.parse(line).message));
    shutdown({ server, db, log })();
    expect(steps).toEqual(["stop(true)", "stopped"]);
    expect(() => db.$client.query("SELECT 1").get()).toThrow();
  });

  it("leaves nothing in the write-ahead log, with the statements requests left prepared", () => {
    const database = join(mkdtempSync(join(tmpdir(), "kennwort-shutdown-")), "kennwort.db");
    const db = openDatabase(database);
    migrate(db);
    // As after any request: the routes and drizzle keep their prepared statements, and with
    // them open close() alone writes nothing back
    const kept = db.$client.query("SELECT count(*) AS n FROM companies");
    db.insert(companies).values({ id: "weber", createdAt: 1 }).run();
    expect(kept.get()).toEqual({ n: 1 });
    const wal = `${database}-wal`;
    expect(statSync(wal).size).toBeGreaterThan(0);
    shutdown({ server: { stop: () => undefined }, db, log: () => undefined })();
    expect(existsSync(wal) ? statSync(wal).size : 0).toBe(0);
  });

  it("still closes the database when stopping the server fails", () => {
    const db = openDatabase(":memory:");
    const server = {
      stop: () => {
        throw new Error("already stopped");
      },
    };
    shutdown({ server, db, log: () => undefined })();
    expect(() => db.$client.query("SELECT 1").get()).toThrow();
  });
});

describe("the server process on a signal (#197)", () => {
  for (const signal of ["SIGTERM", "SIGINT"] as const)
    it(`ends on ${signal} within two seconds with code 0 and a checkpointed database`, async () => {
      const port = 28901 + Math.floor(Math.random() * 90);
      const { child, database } = await startServer(["bun", "src/main.ts"], port);
      const out: string[] = [];
      child.stdout?.on("data", (chunk: Buffer) => out.push(chunk.toString()));
      // Its connection stays open (keep-alive), as a browser's does: the stop must not wait for it
      await (await fetch(`http://127.0.0.1:${port}/health`)).text();
      expect(statSync(`${database}-wal`).size).toBeGreaterThan(0);

      const started = performance.now();
      const ended = new Promise<number | null>((resolve) =>
        child.on("exit", (code) => resolve(code)),
      );
      child.kill(signal);
      const timeout = new Promise<string>((resolve) => setTimeout(() => resolve("timeout"), 3000));
      const code = await Promise.race([ended, timeout]);
      child.kill("SIGKILL");
      expect(code).toBe(0);
      expect(performance.now() - started).toBeLessThan(2000);
      expect(out.join("")).toContain('"message":"stopped"');
      // Everything is in the database file itself: nothing left in a write-ahead log
      const wal = `${database}-wal`;
      expect(existsSync(wal) ? statSync(wal).size : 0).toBe(0);
    });
});
