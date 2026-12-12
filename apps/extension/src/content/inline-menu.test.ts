import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createInlineMenu, type InlineMenuDeps } from "./inline-menu.ts";
import type { MenuFrame } from "./menu-frame.ts";

/** happy-dom lays out nothing: every element gets the box of an ordinary field */
const FIELD_BOX = { x: 16, y: 16, width: 240, height: 32 };

// K-403: the content script opens the menu on a login field, fills only on the worker's message for
// the menu it opened, only on its own host and only while the menu shows as it is
const ID = "abcdefghijklmnopabcdefghijklmnop";
const NONCE = "ab".repeat(16);
const WORKER = { id: ID };
const HOST = "portal.weber-haustechnik.test";

const fakeFrame = () =>
  ({
    open: vi.fn(),
    close: vi.fn(),
    place: vi.fn(),
    resize: vi.fn(),
    focus: vi.fn(),
    isClear: vi.fn(() => true),
    contains: vi.fn(() => false),
    field: vi.fn(),
  }) satisfies MenuFrame;

/** An event as the browser would deliver it; happy-dom's own are never trusted */
const event = <T extends Event>(target: EventTarget, extra: object = {}, isTrusted = true) =>
  ({ isTrusted, composedPath: () => [target], preventDefault: vi.fn(), ...extra }) as unknown as T;

const setup = (overrides: Partial<InlineMenuDeps> = {}) => {
  document.body.innerHTML = `<form><input id="user"><input id="pass" type="password"></form>
    <input id="search" type="search">`;
  const frame = fakeFrame();
  const menu = createInlineMenu({
    frame,
    mayOpen: () => true,
    host: () => HOST,
    extensionId: ID,
    random: (length) => new Uint8Array(length).fill(171),
    ...overrides,
  });
  const field = (id: string) => document.getElementById(id) as HTMLInputElement;
  return { frame, menu, field };
};
const fill = (extra: object = {}) => ({
  type: "kennwort-fill",
  nonce: NONCE,
  host: HOST,
  username: "jonas.weber",
  password: "Kupfer-Rohr-17!",
  ...extra,
});

afterEach(() => {
  vi.restoreAllMocks();
});

beforeEach(() => {
  document.body.innerHTML = "";
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
    DOMRect.fromRect(FIELD_BOX),
  );
});

describe("the inline menu in the page", () => {
  it("opens under a login field the user focuses, with a fresh nonce", () => {
    const { frame, menu, field } = setup();
    menu.onFocusIn(event(field("pass")));
    expect(frame.open).toHaveBeenCalledWith(field("pass"), NONCE);
  });

  it("opens nothing on a made-up event, a field that is no login, or a foreign frame", () => {
    const { frame, menu, field } = setup();
    menu.onFocusIn(event(field("pass"), {}, false));
    menu.onFocusIn(event(field("search")));
    expect(frame.open).not.toHaveBeenCalled();
    const foreign = setup({ mayOpen: () => false });
    foreign.menu.onFocusIn(event(foreign.field("pass")));
    expect(foreign.frame.open).not.toHaveBeenCalled();
  });

  it("opens nothing on a login field the page hides", () => {
    const { frame, menu, field } = setup();
    field("pass").style.opacity = "0";
    menu.onFocusIn(event(field("pass")));
    expect(frame.open).not.toHaveBeenCalled();
  });

  it("fills the login on the worker's message and closes", () => {
    const { frame, menu, field } = setup();
    menu.onFocusIn(event(field("pass")));
    expect(menu.onMessage(fill(), WORKER)).toEqual({ ok: true });
    expect([field("user").value, field("pass").value]).toEqual(["jonas.weber", "Kupfer-Rohr-17!"]);
    expect(frame.close).toHaveBeenCalled();
    // The keyboard goes back to the field without opening the menu again
    menu.onFocusIn(event(field("pass")));
    expect(frame.open).toHaveBeenCalledTimes(1);
  });

  it("fills nothing while the menu is covered or faded", () => {
    const { frame, menu, field } = setup();
    menu.onFocusIn(event(field("pass")));
    frame.isClear.mockReturnValue(false);
    expect(menu.onMessage(fill(), WORKER)).toEqual({ ok: false, error: "menu-hidden" });
    expect(field("pass").value).toBe("");
  });

  it("fills nothing for another host than this document's", () => {
    const { menu, field } = setup();
    menu.onFocusIn(event(field("pass")));
    expect(menu.onMessage(fill({ host: "evil.test" }), WORKER)).toEqual({
      ok: false,
      error: "menu-moved",
    });
    expect(field("pass").value).toBe("");
  });

  it("ignores messages of another menu, of a tab, or before a menu opened", () => {
    const { menu, field } = setup();
    expect(menu.onMessage(fill(), WORKER)).toBeUndefined();
    menu.onFocusIn(event(field("pass")));
    expect(menu.onMessage(fill({ nonce: "cd".repeat(16) }), WORKER)).toBeUndefined();
    expect(menu.onMessage(fill(), { id: ID, tab: { id: 1 } })).toBeUndefined();
    expect(menu.onMessage(fill(), { id: "another-extension" })).toBeUndefined();
    expect(field("pass").value).toBe("");
  });

  it("tells the worker it opened the menu only for its own nonce", () => {
    const { menu, field } = setup();
    menu.onFocusIn(event(field("pass")));
    expect(menu.onMessage({ type: "kennwort-owns", nonce: NONCE }, WORKER)).toEqual({ ok: true });
    expect(
      menu.onMessage({ type: "kennwort-owns", nonce: "cd".repeat(16) }, WORKER),
    ).toBeUndefined();
  });

  it("moves the keyboard into the menu on ↓ and closes on Esc", () => {
    const { frame, menu, field } = setup();
    menu.onFocusIn(event(field("user")));
    const down = event<KeyboardEvent>(field("user"), { key: "ArrowDown" });
    menu.onKeyDown(down);
    expect(frame.focus).toHaveBeenCalled();
    expect(down.preventDefault).toHaveBeenCalled();
    menu.onKeyDown(event(field("user"), { key: "ArrowDown" }, false));
    expect(frame.focus).toHaveBeenCalledTimes(1);
    menu.onKeyDown(event(field("user"), { key: "Escape" }));
    expect(frame.close).toHaveBeenCalled();
  });

  it("closes on a click elsewhere, not on the field or the menu", () => {
    const { frame, menu, field } = setup();
    menu.onFocusIn(event(field("pass")));
    menu.onPointerDown(event(field("pass")));
    expect(frame.close).not.toHaveBeenCalled();
    menu.onPointerDown(event(document.body));
    expect(frame.close).toHaveBeenCalled();
  });

  it("resizes and closes on the menu's request, handing the keyboard back", () => {
    const { frame, menu, field } = setup();
    menu.onFocusIn(event(field("pass")));
    menu.onMessage({ type: "kennwort-menu-size", nonce: NONCE, height: 200 }, WORKER);
    expect(frame.resize).toHaveBeenCalledWith(200);
    menu.onMessage({ type: "kennwort-menu-close", nonce: NONCE }, WORKER);
    expect(frame.close).toHaveBeenCalled();
    expect(document.activeElement).toBe(field("pass"));
  });
});

// #183: the one-time code is treated like the password: only on the worker's message for the menu
// this script opened, only on its own host, only while the menu shows, only into the code field
describe("the inline menu and one-time codes", () => {
  const withCode = (overrides: Partial<InlineMenuDeps> = {}) => {
    const kit = setup(overrides);
    document.body.innerHTML = `<form><input id="user"><input id="pass" type="password"></form>
      <form><input id="otp" autocomplete="one-time-code"></form>`;
    return kit;
  };
  const code = (extra: object = {}) => ({
    type: "kennwort-fill-code",
    nonce: NONCE,
    host: HOST,
    code: "287082",
    ...extra,
  });
  const values = (field: (id: string) => HTMLInputElement) =>
    ["user", "pass", "otp"].map((id) => field(id).value);

  it("opens on a code field the user focuses and tells the worker what kind it is", () => {
    const { frame, menu, field } = withCode();
    menu.onFocusIn(event(field("otp")));
    expect(frame.open).toHaveBeenCalledWith(field("otp"), NONCE);
    expect(menu.onMessage({ type: "kennwort-owns", nonce: NONCE }, WORKER)).toEqual({
      ok: true,
      field: "code",
    });
  });

  it("fills the code on the worker's message, closes and hands the keyboard back", () => {
    const { frame, menu, field } = withCode();
    menu.onFocusIn(event(field("otp")));
    expect(menu.onMessage(code(), WORKER)).toEqual({ ok: true });
    expect(values(field)).toEqual(["", "", "287082"]);
    expect(frame.close).toHaveBeenCalled();
  });

  it("fills nothing when the page loads, focuses the field itself or makes up events", () => {
    const { frame, menu, field } = withCode();
    // No menu was opened by the user: a code message has nowhere to go
    expect(menu.onMessage(code(), WORKER)).toBeUndefined();
    menu.onFocusIn(event(field("otp"), {}, false));
    expect(frame.open).not.toHaveBeenCalled();
    expect(menu.onMessage(code(), WORKER)).toBeUndefined();
    expect(values(field)).toEqual(["", "", ""]);
  });

  it("fills no code for another host than this document's", () => {
    const { menu, field } = withCode();
    menu.onFocusIn(event(field("otp")));
    for (const host of ["evil.test", `www.${HOST}`, "weber-haustechnik.test"])
      expect(menu.onMessage(code({ host }), WORKER)).toEqual({ ok: false, error: "menu-moved" });
    expect(values(field)).toEqual(["", "", ""]);
  });

  it("fills no code while the menu is covered or faded", () => {
    const { frame, menu, field } = withCode();
    menu.onFocusIn(event(field("otp")));
    frame.isClear.mockReturnValue(false);
    expect(menu.onMessage(code(), WORKER)).toEqual({ ok: false, error: "menu-hidden" });
    expect(values(field)).toEqual(["", "", ""]);
  });

  it("fills no code in a frame that may not open a menu", () => {
    const { frame, menu, field } = withCode({ mayOpen: () => false });
    menu.onFocusIn(event(field("otp")));
    expect(frame.open).not.toHaveBeenCalled();
    expect(menu.onMessage(code(), WORKER)).toBeUndefined();
    expect(values(field)).toEqual(["", "", ""]);
  });

  it("ignores a code of another menu, of a tab or of another extension", () => {
    const { menu, field } = withCode();
    menu.onFocusIn(event(field("otp")));
    expect(menu.onMessage(code({ nonce: "cd".repeat(16) }), WORKER)).toBeUndefined();
    expect(menu.onMessage(code(), { id: ID, tab: { id: 1 } })).toBeUndefined();
    expect(menu.onMessage(code(), { id: "another-extension" })).toBeUndefined();
    expect(values(field)).toEqual(["", "", ""]);
  });

  it("writes a code only into a code field, and a login only into login fields", () => {
    const { menu, field } = withCode();
    menu.onFocusIn(event(field("pass")));
    expect(menu.onMessage(code(), WORKER)).toEqual({ ok: false, error: "no-field" });
    expect(values(field)).toEqual(["", "", ""]);
    menu.onFocusIn(event(field("otp")));
    expect(menu.onMessage(fill({ nonce: NONCE }), WORKER)).toEqual({
      ok: false,
      error: "no-field",
    });
    expect(values(field)).toEqual(["", "", ""]);
  });

  it("fills no code into a field the page hid after the menu opened", () => {
    const { menu, field } = withCode();
    menu.onFocusIn(event(field("otp")));
    field("otp").style.opacity = "0";
    expect(menu.onMessage(code(), WORKER)).toEqual({ ok: false, error: "no-field" });
    expect(field("otp").value).toBe("");
  });

  it("keeps the menu open after a fill only when the worker says so", () => {
    const { frame, menu, field } = withCode();
    menu.onFocusIn(event(field("pass")));
    expect(menu.onMessage(fill({ keep: true }), WORKER)).toEqual({ ok: true });
    expect(field("pass").value).toBe("Kupfer-Rohr-17!");
    expect(frame.close).not.toHaveBeenCalled();
    // The menu closes itself once it has copied the code
    menu.onMessage({ type: "kennwort-menu-close", nonce: NONCE }, WORKER);
    expect(frame.close).toHaveBeenCalled();
  });
});
