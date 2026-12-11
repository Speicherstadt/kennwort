// Review of #196: whom the fail2ban filter of docs/verwaltung.md bans, and parts of the security
// log the pull request's own tests did not reach
import { describe, expect, it } from "bun:test";
import { AuditExport, encodeBytes, signInWithPassphrase } from "@kennwort/core";
import { createLog } from "../log.ts";
import { countedInFile, countedInJournal } from "../testing/fail2ban-filter.ts";
import { ownerWithKeys, quick } from "../testing/owner-with-keys.ts";
import { LOCKOUT } from "./limits.ts";

const CODE = "setup-code-of-weber-haustechnik";
const PASSPHRASE = "Heizung-Wasser-Licht-Kupfer";
const STRANGER = "203.0.113.7";
const JONAS_AT_HOME = "192.0.2.50";
type Line = Record<string, unknown>;

const weber = async (more: Parameters<typeof ownerWithKeys>[4] = {}) => {
  const lines: string[] = [];
  const log = createLog("debug", (line) => lines.push(line));
  const w = await ownerWithKeys(CODE, PASSPHRASE, true, false, { ...more, log });
  const security = () =>
    lines.map((line) => JSON.parse(line) as Line).filter((line) => line.message === "security");
  const signIn = (ip: string, passphrase: string) =>
    signInWithPassphrase(
      async (path, body) => {
        const answer = await w.setup.request(path, { body, ip });
        return { status: answer.status, json: await answer.json() };
      },
      w.owner.accountId,
      passphrase,
      w.owner.secretKey,
      quick,
    );
  return { ...w, lines, security, signIn, accountId: encodeBytes(w.owner.accountId) };
};

describe("whom the fail2ban filter bans (#196)", () => {
  it("attack: a stranger locks the account; the person's own tries then count against nobody", async () => {
    const w = await weber();
    for (let attempt = 0; attempt < LOCKOUT.failures; attempt++)
      await w.signIn(STRANGER, "falsch geraten");
    // Jonas, with the right passphrase, is kept out by the lock, as often as he tries
    for (let attempt = 0; attempt < 12; attempt++)
      expect(await w.signIn(JONAS_AT_HOME, PASSPHRASE)).toEqual({ ok: false, error: "locked" });
    // The operator still sees each of his tries ...
    expect(w.security().filter((line) => line.address === JONAS_AT_HOME)).toHaveLength(12);
    // ... but the lines fail2ban counts are the stranger's alone
    expect(new Set(countedInFile(w.lines))).toEqual(new Set([STRANGER]));
    expect(new Set(countedInJournal(w.lines))).toEqual(new Set([STRANGER]));
  });

  it("attack: a security line spelled out behind other text of a line counts against nobody", () => {
    const spelled =
      '{"time":"2026-12-11T10:00:00.000Z","level":"warn","message":"security","event":"sign-in-failed","address":"198.51.100.23"}';
    // The way a dependency writes a client's value on its own, as Better Auth's loggers do
    const lines = [
      `Better Auth: Invalid origin: ${spelled}`,
      `2026-12-11T10:00:00.000Z ERROR [Better Auth]: ${spelled}`,
      `unhandled ${spelled}`,
    ];
    expect(countedInFile(lines)).toEqual([]);
    expect(countedInJournal(lines)).toEqual([]);
    // The line itself is found, in a file and in the journal
    expect(countedInFile([spelled])).toEqual(["198.51.100.23"]);
    expect(countedInJournal([spelled])).toEqual(["198.51.100.23"]);
  });
});

describe("the security log beside the sign-in (#196)", () => {
  it("counts a wrong confirmation of deleting the account like a failed sign-in: lines, lock and one audit event", async () => {
    const w = await weber();
    const confirm = async () => {
      const asked = await w.setup.request("/api/account/deletion/challenge", {
        method: "POST",
        token: w.token,
        ip: JONAS_AT_HOME,
      });
      const { challengeId } = (await asked.json()) as { challengeId: string };
      const signature = encodeBytes(new Uint8Array(65).fill(1));
      const answer = await w.setup.request("/api/account", {
        method: "DELETE",
        token: w.token,
        ip: JONAS_AT_HOME,
        body: { challengeId, signature },
      });
      return answer.status;
    };
    for (let attempt = 0; attempt < LOCKOUT.failures; attempt++) expect(await confirm()).toBe(401);
    expect(await confirm()).toBe(423);
    const line = (event: string) => ({ event, address: JONAS_AT_HOME, account: w.accountId });
    expect(w.security()).toMatchObject([
      ...Array.from({ length: LOCKOUT.failures }, () => line("sign-in-failed")),
      line("sign-in-locked"),
      line("sign-in-while-locked"),
    ]);
    const audit = AuditExport.parse(
      await (await w.setup.request("/api/audit", { token: w.token })).json(),
    );
    const locks = audit.events.filter((event) => event.action === "sign-in-locked");
    expect(locks.map(({ actor, subject }) => ({ actor, subject }))).toEqual([
      { actor: w.accountId, subject: "delete" },
    ]);
  });

  it("leaves a path out of the line that is longer than any route's", async () => {
    const w = await weber({ rateLimit: 1 });
    const path = `/auth/pairings/${"A".repeat(300)}/poll`;
    await w.setup.request(path, { body: {}, ip: STRANGER });
    expect((await w.setup.request(path, { body: {}, ip: STRANGER })).status).toBe(429);
    expect(w.security()).toEqual([
      {
        time: expect.any(String),
        level: "warn",
        message: "security",
        event: "rate-limited",
        address: STRANGER,
      },
    ]);
  });
});
