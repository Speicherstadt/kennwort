import type { StoredEntry } from "@kennwort/client/entries/entries.ts";
import { createSignal } from "solid-js";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MenuAnswer } from "../fill/messages.ts";
import { expectedCode, KEY_TEXT, spaced, withTotp } from "../totp/totp.test-kit.ts";
import {
  AT,
  button,
  cleanUp,
  codes,
  fills,
  HOST,
  login,
  NONCE,
  settle,
  showMenu as show,
} from "./menu.test-kit.tsx";

// Loading is the web app's (packages/client); here the menu gets the entries it would load
const loaded = vi.hoisted(() => ({ entries: [] as StoredEntry[] }));
const policy = vi.hoisted(() => vi.fn());
vi.mock("@kennwort/client/policy/policy.ts", () => ({ applyPolicy: policy }));
vi.mock("@kennwort/client/vaults/vaults.ts", () => ({
  loadVaults: async () => ({ ok: true, value: { vaults: [], refused: [], people: [], trust: {} } }),
}));
vi.mock("@kennwort/client/entries/entry-store.ts", () => ({
  httpServerFor: () => () => ({}),
  createEntryStore: () => {
    const [entries, setEntries] = createSignal<StoredEntry[]>([]);
    return { load: async () => setEntries(loaded.entries), entries };
  },
}));

const KEY_LINK = `otpauth://totp/Portal:jonas?secret=${KEY_TEXT}&issuer=Portal`;
const portalWithCode = () => withTotp("Großhandel Portal", `https://${HOST}/login`, KEY_LINK);
const COPY = "Einmalcode von Großhandel Portal kopieren";
const FILL_CODE = "Einmalcode von Großhandel Portal ausfüllen";
afterEach(cleanUp);

const entryButton = (title: string) =>
  document.querySelector<HTMLButtonElement>(`button[aria-label="${title} ausfüllen"]`);

// #183: the one-time code in the menu. It is treated like the password: it leaves the menu only on
// a click the browser delivered while the menu was visible, and only through the service worker
describe("the inline menu and one-time codes", () => {
  beforeEach(() => {
    loaded.entries = [
      portalWithCode(),
      withTotp("Sparkasse", "https://sparkasse.test", KEY_TEXT),
      login("Portal Lager", `https://${HOST}/lager`, "x"),
    ];
  });

  it("shows the code of a match with the seconds it holds, never its key", async () => {
    await show();
    const row = entryButton("Großhandel Portal")?.closest("li");
    expect(row?.textContent).toContain(spaced(expectedCode(AT)));
    expect(row?.textContent).toContain("noch 25 s");
    expect(entryButton("Portal Lager")?.closest("li")?.textContent).not.toMatch(/\d{3} \d{3}/);
    expect(document.body.innerHTML).not.toContain(KEY_TEXT);
    expect(document.body.innerHTML).not.toContain("otpauth");
  });

  it("copies the code on a click on Kopieren and says so", async () => {
    const { copied, requests } = await show();
    button(COPY)?.click();
    await settle();
    expect(copied).toEqual([expectedCode(AT)]);
    expect(document.querySelector('[role="status"]')?.textContent).toBe("Einmalcode kopiert");
    // Copying fills nothing
    expect(fills(requests)).toEqual([]);
    expect(codes(requests)).toEqual([]);
  });

  it.each<[string, Parameters<typeof show>[0]]>([
    ["the browser did not deliver", { trusted: false }],
    ["on a covered or faded menu", { visible: false }],
    ["right after the menu became visible", { clock: 100 }],
  ])("copies nothing on a click %s", async (_name, options) => {
    const { copied } = await show(options);
    button(COPY)?.click();
    await settle();
    expect(copied).toEqual([]);
    expect(document.querySelector('[role="alert"]')?.textContent).toBe(
      "Das Menü war verdeckt oder durchsichtig. Kennwort hat nichts kopiert.",
    );
  });

  it("offers no copying where the browser cannot report visibility", async () => {
    await show({ verifiable: false });
    expect(entryButton("Großhandel Portal")).not.toBeNull();
    expect(button(COPY)).toBeNull();
  });

  it("says when the clipboard refused the code", async () => {
    const { copied } = await show({ clipboard: "denied" });
    button(COPY)?.click();
    await settle();
    expect(copied).toEqual([]);
    expect(document.querySelector('[role="alert"]')?.textContent).toBe(
      "Der Einmalcode ließ sich nicht kopieren.",
    );
  });
});

// #183: off unless the person turned it on, and only after a fill the page took
describe("copying the one-time code after a fill", () => {
  beforeEach(() => {
    loaded.entries = [portalWithCode(), login("Portal Lager", `https://${HOST}/lager`, "x")];
  });

  it("leaves the clipboard alone after a fill by default", async () => {
    const { copied, requests } = await show();
    entryButton("Großhandel Portal")?.click();
    await settle();
    expect(fills(requests)).toHaveLength(1);
    expect(fills(requests)[0]).not.toHaveProperty("keep");
    expect(fills(requests)[0]).not.toHaveProperty("code");
    expect(copied).toEqual([]);
  });

  it("copies the code after a fill the page took, when the person turned that on", async () => {
    const { copied, order, requests } = await show({ copyAfterFill: true });
    entryButton("Großhandel Portal")?.click();
    await settle();
    expect(fills(requests)[0]).toMatchObject({ keep: true, password: "Kupfer-Rohr-17!" });
    expect(copied).toEqual([expectedCode(AT)]);
    // First the fill, then the copy, then the menu closes itself
    expect(order.filter((step) => step !== "menu-size" && step !== "menu-page")).toEqual([
      "menu-fill",
      "copy",
      "menu-close",
    ]);
  });

  it("copies no code after a fill the worker or the page refused", async () => {
    const { copied, answers, order } = await show({ copyAfterFill: true });
    answers["menu-fill"] = { ok: false, error: "no-match" };
    entryButton("Großhandel Portal")?.click();
    await settle();
    expect(copied).toEqual([]);
    expect(order).not.toContain("copy");
    expect(document.querySelector('[role="alert"]')?.textContent).toBe(
      "Kennwort hat nichts ausgefüllt: Die Seite passt nicht mehr zum Eintrag.",
    );
  });

  it("closes after a fill even if the clipboard refused the code", async () => {
    const { order } = await show({ copyAfterFill: true, clipboard: "denied" });
    entryButton("Großhandel Portal")?.click();
    await settle();
    expect(order.at(-1)).toBe("menu-close");
  });

  it("keeps no menu open for an entry without a code", async () => {
    const { copied, requests } = await show({ copyAfterFill: true });
    entryButton("Portal Lager")?.click();
    await settle();
    expect(fills(requests)[0]).not.toHaveProperty("keep");
    expect(copied).toEqual([]);
  });
});

describe("the inline menu under a field for a one-time code", () => {
  const page: MenuAnswer = { ok: true, host: HOST, field: "code" };
  beforeEach(() => {
    loaded.entries = [
      portalWithCode(),
      withTotp("Sparkasse", "https://sparkasse.test", KEY_TEXT),
      login("Portal Lager", `https://${HOST}/lager`, "x"),
    ];
  });

  it("lists only the entries for the exact host that have a code", async () => {
    await show({ page });
    expect(button(FILL_CODE)).not.toBeNull();
    expect(button("Einmalcode von Sparkasse ausfüllen")).toBeNull();
    expect(button("Einmalcode von Portal Lager ausfüllen")).toBeNull();
    // No login is offered into a code field
    expect(entryButton("Großhandel Portal")).toBeNull();
    expect(entryButton("Portal Lager")).toBeNull();
    expect(document.body.innerHTML).not.toContain(KEY_TEXT);
  });

  it("asks the worker to fill the code on a click, without user name or password", async () => {
    const { requests, copied } = await show({ page });
    button(FILL_CODE)?.click();
    await settle();
    expect(codes(requests)).toEqual([
      {
        type: "menu-fill-code",
        nonce: NONCE,
        addresses: [`https://${HOST}/login`],
        code: expectedCode(AT),
      },
    ]);
    expect(fills(requests)).toEqual([]);
    expect(JSON.stringify(requests)).not.toContain("Kupfer-Rohr-17!");
    expect(copied).toEqual([]);
  });

  it.each<[string, Parameters<typeof show>[0]]>([
    ["the browser did not deliver", { trusted: false }],
    ["on a covered or faded menu", { visible: false }],
    ["right after the menu became visible", { clock: 100 }],
  ])("fills no code on a click %s", async (_name, options) => {
    const { requests } = await show({ page, ...options });
    button(FILL_CODE)?.click();
    await settle();
    expect(codes(requests)).toEqual([]);
    expect(document.querySelector('[role="alert"]')?.textContent).toBe(
      "Das Menü war verdeckt oder durchsichtig. Kennwort hat nichts ausgefüllt.",
    );
  });

  it("fills no code without a click: opening the menu asks for nothing", async () => {
    const { requests } = await show({ page });
    expect(codes(requests)).toEqual([]);
    expect(fills(requests)).toEqual([]);
  });

  it("says when the worker or the page refused the code", async () => {
    const { answers } = await show({ page });
    answers["menu-fill-code"] = { ok: false, error: "no-match" };
    button(FILL_CODE)?.click();
    await settle();
    expect(document.querySelector('[role="alert"]')?.textContent).toBe(
      "Kennwort hat nichts ausgefüllt: Die Seite passt nicht mehr zum Eintrag.",
    );
  });

  it("says so when no entry for the page has a code", async () => {
    loaded.entries = [login("Portal Lager", `https://${HOST}/lager`, "x")];
    await show({ page });
    expect(document.body.textContent).toContain("Keine Einmalcodes für diese Seite.");
  });

  it("moves between the codes with the arrow keys", async () => {
    loaded.entries.push(withTotp("Portal Zwei", `https://${HOST}/zwei`, KEY_TEXT));
    await show({ page });
    const [first, second] = document.querySelectorAll<HTMLButtonElement>("button[data-entry]");
    first?.focus();
    first?.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    expect(document.activeElement).toBe(second);
  });
});
