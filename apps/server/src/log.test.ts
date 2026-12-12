import { describe, expect, it } from "vitest";
import { createLog, pathForLog, redact } from "./log.ts";

const capture = (level: "debug" | "info" | "warn" | "error" = "info") => {
  const lines: string[] = [];
  const log = createLog(
    level,
    (line) => lines.push(line),
    () => new Date("2026-11-19T12:00:00Z"),
  );
  return { log, lines };
};

describe("log", () => {
  it("writes one JSON line with time, level, message and fields", () => {
    const { log, lines } = capture();
    log("info", "request", { method: "GET", status: 200 });
    expect(JSON.parse(lines[0] ?? "")).toEqual({
      time: "2026-11-19T12:00:00.000Z",
      level: "info",
      message: "request",
      method: "GET",
      status: 200,
    });
  });

  it("leaves out levels below the minimum", () => {
    const { log, lines } = capture("warn");
    log("info", "quiet");
    log("debug", "quieter");
    log("error", "loud");
    expect(lines.map((line) => JSON.parse(line).message)).toEqual(["loud"]);
  });

  it.each([
    "passphrase",
    "secretKey",
    "token",
    "apiKey",
    "authorization",
    "cookie",
    "sessionId",
    "signature",
    "ciphertext",
    "body",
  ])("never writes a field named like a secret: %s", (name) => {
    expect(redact({ [name]: "Weber-2026!" })).toEqual({ [name]: "[redacted]" });
  });
});

describe("attack: a value that tries to start a new log line (#196)", () => {
  it("stays inside its one line of JSON, whatever line break it carries", () => {
    const { log, lines } = capture();
    const forged = '{"level":"warn","message":"security","address":"198.51.100.23"}';
    for (const breakChar of [
      "\n",
      "\r",
      "\r\n",
      "\u0085",
      "\u2028",
      "\u2029",
      "\u000b",
      "\u000c",
    ]) {
      const value = `x${breakChar}${forged}`;
      log("warn", "security", { path: value });
      const line = lines.at(-1) ?? "";
      expect(line).not.toMatch(/[\p{Cc}\u2028\u2029]/u);
      expect(JSON.parse(line).path).toBe(value);
    }
    expect(lines).toHaveLength(8);
  });

  it("writes the message itself the same way", () => {
    const { log, lines } = capture();
    log("info", "one\u2028two");
    expect(lines).toEqual([
      '{"time":"2026-11-19T12:00:00.000Z","level":"info","message":"one\\u2028two"}',
    ]);
  });
});

describe("pathForLog", () => {
  it("writes a one-time link's fetch ID as a placeholder and every other path as it is", () => {
    expect(pathForLog("/auth/links/GpplYT0ymcqF4R5MxemI3g/open")).toBe("/auth/links/:fetchId/open");
    expect(pathForLog("/auth/links/x")).toBe("/auth/links/:fetchId");
    expect(pathForLog("/api/links/GpplYT0ymcqF4R5MxemI3g")).toBe(
      "/api/links/GpplYT0ymcqF4R5MxemI3g",
    );
    expect(pathForLog("/s/auth/links/GpplYT0ymcqF4R5MxemI3g")).toBe(
      "/s/auth/links/GpplYT0ymcqF4R5MxemI3g",
    );
    expect(pathForLog("/auth/pairings/abc/poll")).toBe("/auth/pairings/abc/poll");
  });
});
