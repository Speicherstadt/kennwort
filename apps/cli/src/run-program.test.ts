import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ShownEntry, ShownField } from "@kennwort/client/entries/entries.ts";
import { beforeEach, describe, expect, it } from "vitest";
import type { Loaded, withAccount } from "./account.ts";
import { parseArgs } from "./args.ts";
import { type CliDeps, run } from "./commands.ts";
import { writeDevice } from "./device-file.ts";
import { useLocale } from "./locale.ts";
import type { Answer } from "./terminal.ts";

const PASSPHRASE = "Heizung-Wasser-Licht-Kupfer";
const PASSWORD = "Kupfer-Rohr-42";
const PIN = "4711-geheim";
const TOTP = "otpauth://totp/x?secret=JBSWY3DPEHPK3PXP";
const folder = mkdtempSync(join(tmpdir(), "kennwort-run-"));
const program = join(folder, "psql");
writeFileSync(program, "#!/bin/sh\n");
chmodSync(program, 0o755);

const field = (id: string, kind: ShownField["kind"], value: string, label = id): ShownField => ({
  id,
  label,
  kind,
  value,
});
const entry = (id: string, title: string, vault: string, fields: ShownField[]): ShownEntry => ({
  id,
  type: "login",
  title,
  subtitle: "",
  fields,
  username: "",
  password: "",
  website: "",
  vault,
  favorite: false,
  tags: [],
  history: [],
  weak: false,
  reused: 0,
  changedAt: 0,
  changedBy: "",
  access: [],
});
const datev = entry("e-datev", "DATEV", "v-buero", [
  field("username", "text", "anna@weber-haustechnik.de", "Benutzername"),
  field("password", "secret", PASSWORD, "Passwort"),
  field("totp", "totp", TOTP, "Einmal-Code"),
  field("leer", "text", ""),
  field("attachment:Zm9v", "secret", '{"key":"geheim"}', "Vertrag.pdf"),
]);
const alarm = entry("e-alarm", "Alarmanlage", "v-privat", [field("pin", "secret", PIN, "PIN")]);
const account = (...entries: ShownEntry[]): Loaded => ({
  entries,
  vaultNames: new Map([
    ["v-buero", "Büro"],
    ["v-privat", "Privat"],
  ]),
  refusedVaults: 0,
  refusedEntries: 0,
});

type Started = { path: string; argv: readonly string[]; env: Record<string, string> };
type Setup = {
  env?: Record<string, string>;
  answers?: Answer[];
  entries?: ShownEntry[];
  overrides?: Partial<CliDeps>;
};
const typed = (value: string): Answer => ({ ok: true, value });

/** `kennwort run` with a scripted terminal; what would start is written down instead */
const running = async (argv: string[], setup: Setup = {}) => {
  const err: string[] = [];
  const out: string[] = [];
  const prompts: string[] = [];
  const started: Started[] = [];
  const answers = setup.answers ?? [typed(PASSPHRASE), typed("j")];
  const open: typeof withAccount = async () => ({
    ok: true,
    value: account(...(setup.entries ?? [datev, alarm])),
  });
  const deps: CliDeps = {
    io: {
      out: (line) => out.push(line),
      err: (line) => err.push(line),
      ask: async (prompt) => {
        prompts.push(prompt);
        return answers.shift() ?? { ok: false, error: "no-terminal" };
      },
      stdin: async () => undefined,
      stdoutIsTerminal: false,
    },
    devicePath: join(mkdtempSync(join(tmpdir(), "kennwort-cli-")), "kennwort", "device.json"),
    connection: {
      send: fetch,
      platform: "linux",
      kept: { read: () => undefined, keep: () => true },
    },
    now: () => 0,
    random: (length) => new Uint8Array(length).fill(3),
    open,
    host: {
      env: { PATH: folder, ...setup.env },
      cwd: folder,
      uid: process.getuid?.() ?? 0,
      replace: async (path, args, env) => {
        started.push({ path, argv: args, env });
        return undefined;
      },
    },
    ...setup.overrides,
  };
  writeDevice(deps.devicePath, {
    server: "https://kennwort.weber-haustechnik.test",
    accountId: new Uint8Array(16).fill(7),
    secretKey: new Uint8Array(16).fill(9),
    deviceId: new Uint8Array(16).fill(3),
  });
  const parsed = parseArgs(["run", ...argv]);
  if (!parsed.ok) throw new Error(parsed.error.kind);
  const code = await run(parsed.value, deps);
  const shown = [...err, ...out, ...prompts].join("\n");
  return { code, err, prompts, started, shown };
};
const envFile = (text: string) => {
  const path = join(mkdtempSync(join(folder, "env-")), "app.env");
  writeFileSync(path, text, { mode: 0o600 });
  return path;
};
const PASSWORD_REF = "kennwort://Büro/DATEV/password";

beforeEach(() => {
  useLocale("de");
});

describe("what the program of kennwort run gets", () => {
  it("is the values of several entries, from an env file and the inherited environment", async () => {
    const file = envFile(`DB_PASSWORD=${PASSWORD_REF}\nMODE=test\n`);
    const ran = await running(["--env-file", file, "--", "psql", "-h", "db"], {
      env: { ALARM_PIN: "kennwort://v-privat/e-alarm/PIN", LANG: "C" },
    });
    expect(ran.code).toBe(0);
    expect(ran.started).toEqual([
      {
        path: program,
        argv: ["psql", "-h", "db"],
        env: { PATH: folder, LANG: "C", MODE: "test", DB_PASSWORD: PASSWORD, ALARM_PIN: PIN },
      },
    ]);
  });

  it("follows the order inherited, first file, later file; what is replaced is not resolved", async () => {
    const first = envFile(`A=kennwort://weg/weg/weg\nB=${PASSWORD_REF}\n`);
    const ran = await running(["--env-file", first, "--env-file", envFile("A=2"), "--", "psql"], {
      env: { A: "0", B: "0", C: "0" },
    });
    expect(ran.started[0]?.env).toEqual({ PATH: folder, A: "2", B: PASSWORD, C: "0" });
  });

  it("replaces only a value that is a reference as a whole, and no argument", async () => {
    const inside = `postgres://x:${PASSWORD_REF}@db`;
    const ran = await running(["--", "psql", PASSWORD_REF], {
      env: { URL: inside, B: PASSWORD_REF },
    });
    expect(ran.started[0]?.env.URL).toBe(inside);
    expect(ran.started[0]?.argv).toEqual(["psql", PASSWORD_REF]);
  });

  it("is the one-time code of the moment it starts, not of the question", async () => {
    const times = [0, 59_000];
    const ran = await running(["--", "psql"], {
      env: { CODE: "kennwort://Büro/DATEV/totp" },
      overrides: { now: () => times.shift() ?? 59_000 },
    });
    // 282760 at 0 s; from the second window on it is another one
    expect(ran.started[0]?.env.CODE).toMatch(/^\d{6}$/);
    expect(ran.started[0]?.env.CODE).not.toBe("282760");
    expect(ran.shown).not.toContain("JBSWY3DPEHPK3PXP");
  });

  it("keeps line breaks of a value: a private key has them", async () => {
    const key = "-----BEGIN KEY-----\nabc\n-----END KEY-----\n";
    const ssh = entry("e-ssh", "SSH", "v-buero", [field("key", "secret", key)]);
    const ran = await running(["--", "psql"], {
      env: { KEY: "kennwort://Büro/SSH/key" },
      entries: [ssh],
    });
    expect(ran.started[0]?.env.KEY).toBe(key);
  });
});

describe("the question of kennwort run", () => {
  it("shows program, variables, fields and the references with IDs, never a value", async () => {
    const ran = await running(["--", "psql"], { env: { DB_PASSWORD: PASSWORD_REF } });
    expect(ran.err).toEqual([
      `${program} bekommt aus Kennwort (Werte: 1):`,
      "  DB_PASSWORD: „Passwort“ von „DATEV“ in „Büro“",
      "    kennwort://v-buero/e-datev/password",
    ]);
    expect(ran.prompts).toEqual(["Passphrase: ", "Starten? [j/N] "]);
    expect(ran.shown).not.toContain(PASSWORD);
  });

  it.each(["", "n", "nein"])("starts nothing on the answer %j", async (answer) => {
    const ran = await running(["--", "psql"], {
      env: { DB_PASSWORD: PASSWORD_REF },
      answers: [typed(PASSPHRASE), typed(answer)],
    });
    expect(ran.code).toBe(3);
    expect(ran.started).toEqual([]);
    expect(ran.err.at(-1)).toBe("Nicht bestätigt, nichts gestartet.");
  });

  it("starts nothing without a terminal to confirm on", async () => {
    const ran = await running(["--", "psql"], {
      env: { DB_PASSWORD: PASSWORD_REF },
      answers: [typed(PASSPHRASE)],
    });
    expect(ran.code).toBe(1);
    expect(ran.started).toEqual([]);
  });

  it("is skipped by --yes, the overview is not", async () => {
    const ran = await running(["--yes", "--", "psql"], { env: { DB_PASSWORD: PASSWORD_REF } });
    expect(ran.prompts).toEqual(["Passphrase: "]);
    expect(ran.started).toHaveLength(1);
    expect(ran.shown).toContain("kennwort://v-buero/e-datev/password");
  });

  it("cannot be steered by the names another member gave", async () => {
    const title = `DATEV\x1b[2K\u202e\u2028${" ".repeat(200)}A: „harmlos“${"x".repeat(500)}`;
    const ran = await running(["--", "psql"], {
      env: { DB_PASSWORD: "kennwort://Büro/e-datev/password" },
      entries: [{ ...datev, title }],
    });
    expect(ran.err).toHaveLength(3);
    expect(ran.err[1]).toContain("DATEV�[2K�� A: „harmlos“xxx");
    expect(ran.err[1]?.length).toBeLessThan(120);
  });
});

describe("kennwort run starts nothing", () => {
  it.each([
    [
      "kennwort://Werkstatt/DATEV/password",
      "Kein Tresor mit dieser ID oder diesem Namen: Werkstatt",
    ],
    ["kennwort://Büro/DAT/password", "Kein Eintrag mit dieser ID oder diesem Titel: DAT."],
    // In another vault: the vault of the reference counts
    ["kennwort://Privat/DATEV/password", "Kein Eintrag mit dieser ID oder diesem Titel: DATEV."],
    ["kennwort://Büro/DATEV/pin", "Der Eintrag hat kein solches Feld: pin."],
    ["kennwort://Büro/DATEV/attachment:Zm9v", "Der Eintrag hat kein solches Feld: attachment"],
    ["kennwort://Büro/DATEV/leer", "Das Feld ist leer."],
  ])("when %s leads nowhere", async (reference, message) => {
    const ran = await running(["--yes", "--", "psql"], { env: { A: PASSWORD_REF, B: reference } });
    expect(ran.code).toBe(4);
    expect(ran.started).toEqual([]);
    expect(ran.err[0]).toBe("B: der Verweis lässt sich nicht auflösen, nichts gestartet.");
    expect(ran.err[1]).toContain(message);
    expect(ran.shown).not.toContain(PASSWORD);
  });

  it("when two entries of the vault share the title", async () => {
    const ran = await running(["--yes", "--", "psql"], {
      env: { A: PASSWORD_REF },
      entries: [datev, { ...datev, id: "e-datev-2" }],
    });
    expect(ran.code).toBe(4);
    expect(ran.started).toEqual([]);
    expect(ran.shown).toContain("e-datev-2\tDATEV\tBüro");
  });

  it("when a value holds NUL, and does not show it", async () => {
    const bad = entry("e-bad", "Kaputt", "v-buero", [field("password", "secret", "geh\0eim")]);
    const ran = await running(["--yes", "--", "psql"], {
      env: { A: "kennwort://Büro/Kaputt/password" },
      entries: [bad],
    });
    expect(ran.code).toBe(1);
    expect(ran.started).toEqual([]);
    expect(ran.shown).not.toMatch(/geh|eim/);
  });

  it.each(["LD_PRELOAD", "NODE_OPTIONS", "PATH", "BASH_ENV"])(
    "when a reference would fill %s, and asks for no passphrase",
    async (name) => {
      const ran = await running([
        "--yes",
        "--env-file",
        envFile(`${name}=${PASSWORD_REF}`),
        "--",
        program,
      ]);
      expect(ran.code).toBe(2);
      expect(ran.started).toEqual([]);
      expect(ran.prompts).toEqual([]);
      expect(ran.err.join()).toContain(name);
    },
  );

  it("when a reference is written wrongly, and names only the variable", async () => {
    const ran = await running(["--", "psql"], { env: { A: "kennwort://Büro/geheim" } });
    expect(ran.code).toBe(2);
    expect(ran.prompts).toEqual([]);
    expect(ran.shown).toContain("A: ");
    expect(ran.shown).not.toContain("geheim");
  });

  it("when an env file is missing or wrong, and shows no line of it", async () => {
    const wrong = envFile("A=1\nPasswort geheim\n");
    const ran = await running(["--env-file", wrong, "--", "psql"], { env: { B: PASSWORD_REF } });
    expect(ran.code).toBe(2);
    expect(ran.prompts).toEqual([]);
    expect(ran.shown).toContain(`${wrong}, Zeile 2`);
    expect(ran.shown).not.toContain("geheim");
    const none = await running(["--env-file", "none.env", "--", "psql"]);
    expect(none.code).toBe(2);
    expect(none.shown).toContain("none.env");
  });

  it("when there is no reference at all", async () => {
    const ran = await running(["--", "psql"], { env: { A: "1" } });
    expect(ran.code).toBe(2);
    expect(ran.prompts).toEqual([]);
    expect(ran.started).toEqual([]);
  });

  it("when the program is not there (127) or cannot be run (126), before any passphrase", async () => {
    writeFileSync(join(folder, "notes"), "", { mode: 0o644 });
    for (const [name, code] of [
      ["gibtsnicht", 127],
      ["notes", 126],
    ] as const) {
      const ran = await running(["--", name], { env: { A: PASSWORD_REF } });
      expect(ran.code).toBe(code);
      expect(ran.prompts).toEqual([]);
      expect(ran.shown).toContain(name);
    }
  });

  it("when the system refuses the program after all (126), without a value in the message", async () => {
    const ran = await running(["--yes", "--", "psql"], {
      env: { A: PASSWORD_REF },
      overrides: {
        host: {
          env: { PATH: folder, A: PASSWORD_REF },
          cwd: folder,
          uid: process.getuid?.() ?? 0,
          replace: async () => "ENOEXEC",
        },
      },
    });
    expect(ran.code).toBe(126);
    expect(ran.err.at(-1)).toContain("ENOEXEC");
    expect(ran.shown).not.toContain(PASSWORD);
  });

  it("on Windows, which cannot replace a process", async () => {
    const ran = await running(["--yes", "--", "psql"], {
      env: { A: PASSWORD_REF },
      overrides: {
        connection: {
          send: fetch,
          platform: "win32",
          kept: { read: () => undefined, keep: () => true },
        },
      },
    });
    expect(ran.code).toBe(1);
    expect(ran.prompts).toEqual([]);
    expect(ran.started).toEqual([]);
  });
});
