import { describe, expect, it } from "vitest";
import { readConfig } from "./config.ts";
import { DEFAULT_LIMITS } from "./limits/limits.ts";

const SECRET = "a-secret-of-at-least-thirty-two-characters";
const base = { KENNWORT_AUTH_SECRET: SECRET };

describe("readConfig", () => {
  it("has defaults for every setting but the secret", () => {
    expect(readConfig(base)).toEqual({
      ok: true,
      value: {
        port: 8100,
        database: "data/kennwort.db",
        logLevel: "info",
        publicUrl: "http://localhost:8100",
        authSecret: SECRET,
        behindProxy: false,
        secure: false,
        push: { subject: "http://localhost:8100", extraHosts: [] },
        pwnedUrl: "https://api.pwnedpasswords.com/range/",
        updateCheck: true,
        limits: DEFAULT_LIMITS,
      },
    });
  });

  // #181
  it("reads the limits, each a whole number of at least 1", () => {
    const read = readConfig({
      ...base,
      KENNWORT_LIMIT_VAULTS: "50",
      KENNWORT_LIMIT_VAULTS_PER_ACCOUNT: "5",
      KENNWORT_LIMIT_VERSIONS: "20",
      KENNWORT_LIMIT_STORAGE_MB: "3",
    });
    expect(read).toMatchObject({
      ok: true,
      value: {
        limits: {
          companyVaults: 50,
          accountVaults: 5,
          entryVersions: 20,
          companyBytes: 3 * 1024 * 1024,
        },
      },
    });
    expect(DEFAULT_LIMITS).toEqual({
      companyVaults: 1000,
      accountVaults: 200,
      entryVersions: 1000,
      companyBytes: 1024 * 1024 * 1024,
    });
    for (const name of [
      "KENNWORT_LIMIT_VAULTS",
      "KENNWORT_LIMIT_VAULTS_PER_ACCOUNT",
      "KENNWORT_LIMIT_VERSIONS",
      "KENNWORT_LIMIT_STORAGE_MB",
    ])
      for (const value of ["0", "-1", "1.5", "viele", "", "1e3", "10000000"])
        expect(readConfig({ ...base, [name]: value })).toEqual({ ok: false, error: [name] });
  });

  it("reads the settings from the environment", () => {
    const env = {
      ...base,
      KENNWORT_PORT: "18100",
      KENNWORT_DATABASE: ":memory:",
      KENNWORT_LOG_LEVEL: "warn",
      KENNWORT_PUBLIC_URL: "https://kennwort.weber-haustechnik.test",
      KENNWORT_BEHIND_PROXY: "true",
    };
    expect(readConfig(env)).toEqual({
      ok: true,
      value: {
        port: 18100,
        database: ":memory:",
        logLevel: "warn",
        publicUrl: "https://kennwort.weber-haustechnik.test",
        authSecret: SECRET,
        behindProxy: true,
        secure: true,
        push: { subject: "https://kennwort.weber-haustechnik.test", extraHosts: [] },
        pwnedUrl: "https://api.pwnedpasswords.com/range/",
        updateCheck: true,
        limits: DEFAULT_LIMITS,
      },
    });
  });

  it("serves the web build from KENNWORT_WEB_ROOT, and only then", () => {
    const read = readConfig({ ...base, KENNWORT_WEB_ROOT: "/srv/kennwort/web" });
    expect(read.ok && read.value.webRoot).toBe("/srv/kennwort/web");
    expect(readConfig(base)).toMatchObject({ ok: true, value: { webRoot: undefined } });
    expect(readConfig({ ...base, KENNWORT_WEB_ROOT: "" })).toEqual({
      ok: false,
      error: ["KENNWORT_WEB_ROOT"],
    });
  });

  it("counts as secure only behind an https public address", () => {
    const at = (url: string) => {
      const read = readConfig({ ...base, KENNWORT_PUBLIC_URL: url });
      return read.ok && read.value.secure;
    };
    expect(at("https://kennwort.weber-haustechnik.test")).toBe(true);
    expect(at("http://localhost:8100")).toBe(false);
  });

  it("asks for updates unless KENNWORT_UPDATE_CHECK is false, and takes only true or false", () => {
    const check = (value: string) => readConfig({ ...base, KENNWORT_UPDATE_CHECK: value });
    expect(check("false")).toMatchObject({ ok: true, value: { updateCheck: false } });
    expect(check("true")).toMatchObject({ ok: true, value: { updateCheck: true } });
    expect(check("no")).toEqual({ ok: false, error: ["KENNWORT_UPDATE_CHECK"] });
  });

  it("takes only true or false for being behind a proxy", () => {
    expect(readConfig({ ...base, KENNWORT_BEHIND_PROXY: "yes" })).toEqual({
      ok: false,
      error: ["KENNWORT_BEHIND_PROXY"],
    });
  });

  it("needs a secret of at least 32 characters and an http(s) public address", () => {
    expect(readConfig({})).toEqual({ ok: false, error: ["KENNWORT_AUTH_SECRET"] });
    expect(readConfig({ KENNWORT_AUTH_SECRET: "short" })).toEqual({
      ok: false,
      error: ["KENNWORT_AUTH_SECRET"],
    });
    expect(readConfig({ ...base, KENNWORT_PUBLIC_URL: "ftp://x.test" })).toEqual({
      ok: false,
      error: ["KENNWORT_PUBLIC_URL"],
    });
  });

  it.each(["0x1F90", "1e3", " 8100 ", "0", "-1", ""])("refuses the port %j", (port) => {
    expect(readConfig({ ...base, KENNWORT_PORT: port })).toEqual({
      ok: false,
      error: ["KENNWORT_PORT"],
    });
  });

  it("takes a mirror for the leak check, or off (K-603)", () => {
    const mirror = readConfig({
      ...base,
      KENNWORT_PWNED_URL: "http://pwned.weber.test:8080/range/",
    });
    expect(mirror.ok && mirror.value.pwnedUrl).toBe("http://pwned.weber.test:8080/range/");
    const off = readConfig({ ...base, KENNWORT_PWNED_URL: "off" });
    expect(off.ok && off.value.pwnedUrl).toBeUndefined();
    for (const url of ["ftp://pwned.test/range/", "https://pwned.test/range", "anything"])
      expect(readConfig({ ...base, KENNWORT_PWNED_URL: url })).toEqual({
        ok: false,
        error: ["KENNWORT_PWNED_URL"],
      });
  });

  it("names the settings it cannot read", () => {
    expect(readConfig({ ...base, KENNWORT_PORT: "70000", KENNWORT_LOG_LEVEL: "loud" })).toEqual({
      ok: false,
      error: ["KENNWORT_PORT", "KENNWORT_LOG_LEVEL"],
    });
  });

  it("asks for updates unless KENNWORT_UPDATE_CHECK is false, and takes only true or false", () => {
    const check = (value: string) => readConfig({ ...base, KENNWORT_UPDATE_CHECK: value });
    expect(check("false")).toMatchObject({ ok: true, value: { updateCheck: false } });
    expect(check("true")).toMatchObject({ ok: true, value: { updateCheck: true } });
    expect(check("no")).toEqual({ ok: false, error: ["KENNWORT_UPDATE_CHECK"] });
  });

  it("takes only true or false for being behind a proxy", () => {
    expect(readConfig({ ...base, KENNWORT_BEHIND_PROXY: "yes" })).toEqual({
      ok: false,
      error: ["KENNWORT_BEHIND_PROXY"],
    });
  });

  it("needs a secret of at least 32 characters and an http(s) public address", () => {
    expect(readConfig({})).toEqual({ ok: false, error: ["KENNWORT_AUTH_SECRET"] });
    expect(readConfig({ KENNWORT_AUTH_SECRET: "short" })).toEqual({
      ok: false,
      error: ["KENNWORT_AUTH_SECRET"],
    });
    expect(readConfig({ ...base, KENNWORT_PUBLIC_URL: "ftp://x.test" })).toEqual({
      ok: false,
      error: ["KENNWORT_PUBLIC_URL"],
    });
  });

  it("reads Web Push: off, its sender and more push services (K-602)", () => {
    expect(readConfig({ ...base, KENNWORT_PUSH: "false" })).toEqual({
      ok: true,
      value: expect.objectContaining({ push: undefined }),
    });
    const env = {
      ...base,
      KENNWORT_PUSH_SUBJECT: "mailto:it@weber-haustechnik.test",
      KENNWORT_PUSH_HOSTS: "push.weber.test,autopush.example",
    };
    expect(readConfig(env)).toEqual({
      ok: true,
      value: expect.objectContaining({
        push: {
          subject: "mailto:it@weber-haustechnik.test",
          extraHosts: ["push.weber.test", "autopush.example"],
        },
      }),
    });
    for (const [name, value] of [
      ["KENNWORT_PUSH", "yes"],
      ["KENNWORT_PUSH_SUBJECT", "http://weber.test"],
      ["KENNWORT_PUSH_SUBJECT", "it@weber.test"],
      ["KENNWORT_PUSH_HOSTS", "push.weber.test, other.test"],
      ["KENNWORT_PUSH_HOSTS", "https://push.weber.test"],
    ])
      expect(readConfig({ ...base, [name as string]: value })).toEqual({
        ok: false,
        error: [name],
      });
  });

  it("takes a token for the operator's status of at least 32 characters, never the session secret (#197)", () => {
    expect(readConfig(base)).toMatchObject({ ok: true, value: { operatorToken: undefined } });
    const token = "operator-token-of-weber-haustechnik-2026";
    expect(readConfig({ ...base, KENNWORT_OPERATOR_TOKEN: token })).toMatchObject({
      ok: true,
      value: { operatorToken: token },
    });
    for (const bad of ["", "short", "x".repeat(31), SECRET])
      expect(readConfig({ ...base, KENNWORT_OPERATOR_TOKEN: bad })).toEqual({
        ok: false,
        error: ["KENNWORT_OPERATOR_TOKEN"],
      });
  });
});
