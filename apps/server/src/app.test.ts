import { describe, expect, it } from "vitest";
import { createApp } from "./app.ts";
import { migrate, openDatabase } from "./db/database.ts";
import { createLog } from "./log.ts";
import { signInSetup } from "./testing/sign-in-setup.ts";

const setup = () => {
  const lines: string[] = [];
  const db = openDatabase(":memory:");
  migrate(db);
  const authenticate = async () => undefined;
  return {
    app: createApp({ db, log: createLog("debug", (line) => lines.push(line)), authenticate }),
    lines,
    db,
  };
};

describe("GET /health", () => {
  it("answers ok when the database is reachable", async () => {
    const { app } = setup();
    const response = await app.request("/health");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok", database: "ok" });
  });

  it("answers 503 when the database is gone", async () => {
    const { app, db } = setup();
    db.$client.close();
    const response = await app.request("/health");
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ status: "unavailable", database: "unreachable" });
  });
});

describe("request logs", () => {
  it("name method, path and status but no header, query or body", async () => {
    const { app, lines } = setup();
    await app.request("/health?token=Weber-2026!", {
      method: "GET",
      headers: { authorization: "Bearer Weber-2026!", cookie: "session=Weber-2026!" },
    });
    await app.request("/nothing", {
      method: "POST",
      body: JSON.stringify({ passphrase: "Weber-2026!" }),
    });
    const written = lines.join("\n");
    expect(written).not.toContain("Weber-2026!");
    expect(lines.map((line) => JSON.parse(line))).toMatchObject([
      { message: "request", method: "GET", path: "/health", status: 200 },
      { message: "request", method: "POST", path: "/nothing", status: 404 },
    ]);
  });
});

// Issue 199: the app asks on every load whether there is a provider; without one that is an
// answer, not an error in the browser's console
describe("GET /auth/oidc without a provider", () => {
  it("answers 204, with no body", async () => {
    const { app } = await signInSetup();
    const response = await app.request("/auth/oidc");
    expect(response.status).toBe(204);
    expect(await response.text()).toBe("");
  });

  it("still knows no other OIDC route", async () => {
    const { app } = await signInSetup();
    expect((await app.request("/auth/oidc/start")).status).toBe(404);
    expect((await app.request("/auth/oidc/callback")).status).toBe(404);
  });
});
