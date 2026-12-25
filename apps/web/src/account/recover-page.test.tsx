// Issue #322, P-12: what the page shows of the new kit while the server has not answered yet
import { formatRecoveryKey } from "@kennwort/crypto";
import { setLocale } from "@kennwort/ui";
import { render } from "@solidjs/web";
import { flush } from "solid-js";
import { afterEach, expect, it, vi } from "vitest";
import { derive, fakeApi, memory, PASSPHRASE } from "../session/session.test-kit.ts";
import { createSession } from "../session/session.ts";
import { RecoverPage } from "./recover-page.tsx";

const NEW = "Rohr Zange Ventil Kessel";

let dispose = () => {};
afterEach(() => {
  dispose();
  document.body.innerHTML = "";
});
const settle = async () => {
  for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
  flush();
};

type Answer = "ok" | "unreachable" | "failed";

/** The form is sent; `answer` ends the wait for the server, which took nothing unless "ok" */
const sent = async () => {
  setLocale("de", { reload: false });
  const server = fakeApi();
  const answered = Promise.withResolvers<Answer>();
  const line = { cut: false };
  const session = createSession({
    api: {
      ...server,
      keys: async (token) => (line.cut ? undefined : server.keys(token)),
      replaceUnlock: async (...args) => {
        const answer = await answered.promise;
        return answer === "ok" ? server.replaceUnlock(...args) : answer;
      },
    },
    storage: memory(),
    derive,
  });
  const made = await session.setUp("richtiger-code", PASSPHRASE);
  if (!made.ok) throw new Error(made.error);
  session.lock();
  const go = vi.fn();
  const root = document.createElement("div");
  document.body.append(root);
  dispose = render(() => <RecoverPage nav={{ go } as never} session={session} />, root);
  flush();
  const inputs = () => [...root.querySelectorAll<HTMLInputElement>("form input")];
  const values = [undefined, formatRecoveryKey(made.value.recoveryKey), NEW, NEW];
  inputs().forEach((input, i) => {
    input.value = values[i] ?? input.value;
    input.dispatchEvent(new InputEvent("input", { bubbles: true }));
    flush();
  });
  root.querySelector("form")?.requestSubmit();
  await settle();
  const answer = async (value: Answer, cut = false) => {
    line.cut = cut;
    answered.resolve(value);
    await settle();
  };
  const recoveryKey = () => root.querySelector('[data-testid="recovery-key"]')?.textContent;
  const button = (name: string) =>
    [...root.querySelectorAll("button")].find((b) => b.textContent?.trim() === name);
  return { root, go, session, inputs, values, answer, recoveryKey, button };
};

it("shows the new kit while it waits: to keep, but without going on", async () => {
  const p = await sent();
  const key = p.recoveryKey();
  expect(key).toMatch(/^R1-/);
  expect(p.root.querySelector('[role="status"]')?.textContent).toContain("Hebe auch das alte auf");
  expect(p.button("Als PDF speichern")).toBeDefined();
  expect(p.button("Weiter")).toBeUndefined();
  await p.answer("ok");
  expect(p.recoveryKey()).toBe(key);
  expect(p.root.querySelector('[role="status"], [role="alert"]')).toBeNull();
  expect(p.button("Weiter")).toBeDefined();
});

it("keeps the new kit on screen when nobody can say which one counts, and says to keep both", async () => {
  const p = await sent();
  const key = p.recoveryKey();
  await p.answer("unreachable", true);
  expect(p.session.opened()).toBeUndefined();
  expect(p.recoveryKey()).toBe(key);
  expect(p.root.querySelector('[role="alert"]')?.textContent).toContain("Hebe beide Blätter auf");
  p.root.querySelector<HTMLInputElement>('input[type="checkbox"]')?.click();
  flush();
  p.button("Weiter")?.click();
  expect(p.go).toHaveBeenCalledWith("/entries");
});

it.each([
  ["unreachable", "Dein bisheriges Notfall-Blatt gilt weiter"],
  ["failed", "Das hat nicht geklappt"],
] as const)(
  "takes the kit away when it does not count (%s) and keeps what was typed",
  async (answer, text) => {
    const p = await sent();
    await p.answer(answer);
    expect(p.recoveryKey()).toBeUndefined();
    expect(document.querySelector(".kennwort-kit, .kennwort-print")).toBeNull();
    expect(p.root.querySelector('[role="alert"]')?.textContent).toContain(text);
    expect(p.inputs().map((input) => input.value)).toEqual([
      p.session.device()?.accountId,
      ...p.values.slice(1),
    ]);
  },
);
