// #184, P-20: two devices of one account and a server that shows them different logs. The account
// state is sealed and saved for real; only session and server are stand-ins
import { saveState } from "@kennwort/client/session/state-sync.ts";
import { type AccountState, type AuditSeen, emptyState, sealState } from "@kennwort/core";
import { expect, it } from "vitest";
import type { Session } from "../session/session.ts";
import type { VaultStore } from "../vaults/vault-store.ts";
import { depsOf, headAt, ids, serverOf } from "./audit.test-kit.ts";
import { alertText, click, leave, many, show, until } from "./audit-page.test-kit.tsx";
import { auditDeps } from "./audit-wiring.tsx";

const SIGNED_IN = {
  actor: ids.jonas,
  action: "signed-in",
  subject: "session",
  signature: new Uint8Array(),
} as const;
const ID = new Uint8Array(16).fill(1);
const KEY = () => new Uint8Array(32).fill(7);
const ROOT = new Uint8Array(32).fill(1);

/** The sealed state on the server, and devices that write it with the real saveState */
const cloud = () => {
  const stored = { stateCounter: 1, state: sealState(KEY(), ID, 1, emptyState(ROOT)) };
  const api = {
    keys: async () => ({ ...stored }),
    writeState: async (_: string, sealed: Uint8Array, counter: number) => {
      stored.state = sealed;
      stored.stateCounter = counter;
      return { ok: true };
    },
  } as never;
  const device = (state: AccountState) => {
    const h = { accountKey: KEY(), accountId: ID, token: "t", state };
    const box = { saves: 0 };
    const session = {
      opened: () => h,
      updateState: async (_: unknown, change: never) => {
        const saved = await saveState(api, h, change);
        if (saved.ok) h.state = saved.value;
        box.saves += 1;
        return saved;
      },
    } as unknown as Session;
    const { seen, remember, accept } = auditDeps({ api, session }, {} as VaultStore, () => true);
    return { h, box, over: { seen, remember, accept } };
  };
  return { device };
};
const settle = () => new Promise((r) => setTimeout(r, 50));
const at = (auditSeen?: AuditSeen) =>
  ({ ...emptyState(ROOT), ...(auditSeen ? { auditSeen } : {}) }) as AccountState;

/** The true log of 20, and one that is the same up to 15 and goes on differently to 30 */
const forked = () => {
  const honest = serverOf(many(20));
  const lie = serverOf([...many(15), ...Array.from({ length: 15 }, () => ({ actor: ids.anna }))]);
  return { honest, lie };
};

it("attack: a longer fork shown to device B erases what device A saw, for every device", async () => {
  const { honest, lie } = forked();
  const { device } = cloud();
  const common = { ...headAt(honest.state.events, 10), accepted: 0 };
  // B was unlocked before A looked at the log
  const [a, b] = [device(at(common)), device(at(common))];
  await show(depsOf(honest, a.over).deps);
  await settle();
  expect(a.h.state.auditSeen?.length).toBe(20);
  leave();
  const onB = await show(depsOf(lie, b.over).deps);
  await settle();
  const alertB = alertText(onB);
  leave();
  // Any device unlocked from now on starts with the state on the server
  const c = device(b.h.state);
  const onC = await show(depsOf(lie, c.over).deps);
  await settle();
  expect(alertB + alertText(onC)).toContain("stimmt nicht");
});

it("attack: a cut log stays green although saving has just brought the longer head", async () => {
  const server = serverOf(many(100));
  const { device } = cloud();
  const common = { ...headAt(server.state.events, 10), accepted: 0 };
  const [a, b] = [device(at(common)), device(at(common))];
  await show(depsOf(server, a.over).deps);
  await settle();
  leave();
  server.state.events = server.state.events.slice(0, 50);
  const onB = await show(depsOf(server, b.over).deps);
  await settle();
  expect(alertText(onB)).toContain("fehlt das Ende");
});

it("attack: a head that arrives in the second load is overwritten, not compared", async () => {
  const { honest, lie } = forked();
  const b = cloud().device(at({ ...headAt(honest.state.events, 10), accepted: 0 }));
  const opens = { n: 0 };
  const { deps } = depsOf(lie, {
    ...b.over,
    open: async () => {
      opens.n += 1;
      b.h.state = at({ ...headAt(honest.state.events, opens.n === 1 ? 12 : 20), accepted: 0 });
    },
  });
  const root = await show(deps);
  await settle();
  expect(alertText(root)).toContain("stimmt nicht");
});
it("honest newer lines in the same setup stay green", async () => {
  const server = serverOf(many(20));
  const { device } = cloud();
  const common = { ...headAt(server.state.events, 10), accepted: 0 };
  const [a, b] = [device(at(common)), device(at(common))];
  await show(depsOf(server, a.over).deps);
  await settle();
  leave();
  server.append(SIGNED_IN);
  const onB = await show(depsOf(server, b.over).deps);
  await settle();
  expect(alertText(onB)).toBe("");
  expect(b.h.state.auditSeen?.length).toBe(21);
});

it("attack: the file says whole although the account's state, merged during the export, says no", async () => {
  const { honest, lie } = forked();
  const b = cloud().device(at({ ...headAt(honest.state.events, 10), accepted: 0 }));
  const { deps, saved } = depsOf(lie, b.over);
  const root = await show(deps);
  await settle();
  deps.open = async () => {
    b.h.state = at({ length: 20, hash: new Uint8Array(32), accepted: 0 });
  };
  await click(root, "JSON");
  await until(() => saved.length === 1);
  expect(JSON.parse(new TextDecoder().decode(saved[0]?.bytes)).chain.whole).toBe(false);
});

it("attack: a log cut to the very head this device knows stands out by what another one saw", async () => {
  const server = serverOf(many(100));
  const { device } = cloud();
  const common = { ...headAt(server.state.events, 10), accepted: 0 };
  const [a, b] = [device(at(common)), device(at(common))];
  await show(depsOf(server, a.over).deps);
  await settle();
  leave();
  server.state.events = server.state.events.slice(0, 10);
  const onB = await show(depsOf(server, b.over).deps);
  await settle();
  expect(alertText(onB)).toContain("ab Nr. 10 fehlt das Ende");
});

it("keeps another device's acceptance when this one had not looked at the log yet", async () => {
  const server = serverOf(many(20));
  const { device } = cloud();
  const old = { ...headAt(server.state.events), accepted: 0 };
  const [a, b] = [device(at(old)), device(at(old))];
  server.state.events = server.state.events.slice(0, 10);
  expect((await a.over.accept(old, headAt(server.state.events))).state).toBe("accepted");
  server.append(SIGNED_IN);
  // B was unlocked before anyone looked at the log: it knows neither head nor acceptance
  b.h.state = at();
  const onB = await show(depsOf(server, b.over).deps);
  await settle();
  expect(alertText(onB)).toBe("");
  expect(b.h.state.auditSeen).toEqual({ ...headAt(server.state.events), accepted: 1 });
});
