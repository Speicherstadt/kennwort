/**
 * The inline menu for its tests (K-403, #183): rendered with a bridge of fakes that records what
 * the menu asks of the service worker and what it writes to the clipboard, in order
 */
import type { StoredEntry } from "@kennwort/client/entries/entries.ts";
import { type Locale, setLocale } from "@kennwort/ui";
import { render } from "@solidjs/web";
import { flush } from "solid-js";
import { vi } from "vitest";
import type { Phase, PopupAccount } from "../account/popup-account.ts";
import type { MenuAnswer, MenuRequest } from "../fill/messages.ts";
import { InlineMenu, type MenuBridge } from "./inline-menu.tsx";

export const NONCE = "ab".repeat(16);
export const HOST = "portal.weber-haustechnik.test";
export const login = (title: string, website: string, password: string): StoredEntry => ({
  idText: title,
  vaultIdText: "v",
  role: "edit",
  version: 1,
  content: {
    type: "login",
    title,
    fields: [
      { id: "username", name: "", value: "jonas.weber", kind: "text" },
      { id: "password", name: "", value: password, kind: "secret" },
      { id: "website", name: "", value: website, kind: "url" },
    ],
    tags: [],
    favorite: false,
    history: [],
  },
});

const fakeAccount = (phase: Phase) =>
  ({
    phase: () => phase,
    restore: vi.fn(async () => {}),
    api: () => ({ syncFetch: fetch }),
  }) as unknown as PopupAccount;

/** Five seconds into a step of 30, so a one-time code holds 25 more */
export const AT = 1_765_000_025_000;

/** An observer that reports the menu visible (or not) at once */
const observerReporting = (isVisible: boolean) =>
  class {
    constructor(
      private report: (
        r: { isVisible: boolean; intersectionRatio: number; time: number }[],
      ) => void,
    ) {}
    observe() {
      this.report([{ isVisible, intersectionRatio: 1, time: 0 }]);
    }
    disconnect() {}
  };

let dispose = () => {};
/** Takes the menu away again, after each test */
export const cleanUp = () => {
  dispose();
  dispose = () => {};
  document.body.innerHTML = "";
  setLocale("de", { reload: false });
};

export const settle = async () => {
  for (let i = 0; i < 10; i++) await new Promise((resolve) => setTimeout(resolve, 0));
  flush();
};

export const showMenu = async (
  options: {
    phase?: Phase;
    page?: MenuAnswer;
    visible?: boolean;
    clock?: number;
    trusted?: boolean;
    verifiable?: boolean;
    locale?: Locale;
    /** The person's setting: the code goes to the clipboard after a fill (#183) */
    copyAfterFill?: boolean;
    /** Whether the clipboard takes the code */
    clipboard?: "ok" | "denied";
  } = {},
) => {
  setLocale(options.locale ?? "de", { reload: false });
  const requests: MenuRequest[] = [];
  /** What happened in order: requests to the worker and writes to the clipboard */
  const order: string[] = [];
  const copied: string[] = [];
  const answers: Record<string, MenuAnswer> = {
    "menu-page": options.page ?? { ok: true, host: HOST },
    "menu-fill": { ok: true },
  };
  const bridge: MenuBridge = {
    nonce: NONCE,
    request: async (request) => {
      requests.push(request);
      order.push(request.type);
      return answers[request.type] ?? { ok: true };
    },
    time: () => AT,
    copy: async (text) => {
      if (options.clipboard === "denied") throw new Error("NotAllowedError");
      copied.push(text);
      order.push("copy");
    },
    copyAfterFill: async () => options.copyAfterFill ?? false,
    // Far past the arming time unless a test says otherwise
    now: () => options.clock ?? 60_000,
    verifiable: options.verifiable ?? true,
    trusted: () => options.trusted ?? true,
    wait: async () => {},
    Observer: observerReporting(options.visible ?? true),
  };
  const account = fakeAccount(options.phase ?? "open");
  const root = document.createElement("div");
  document.body.append(root);
  dispose = render(() => <InlineMenu account={account} bridge={bridge} />, root);
  await settle();
  return { requests, account, answers, copied, order };
};

export const entryButton = (title: string) =>
  document.querySelector<HTMLButtonElement>(`button[aria-label="${title} ausfüllen"]`);
export const fills = (requests: MenuRequest[]) => requests.filter((r) => r.type === "menu-fill");

export const codes = (requests: MenuRequest[]) =>
  requests.filter((r) => r.type === "menu-fill-code");
export const button = (label: string) =>
  document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
