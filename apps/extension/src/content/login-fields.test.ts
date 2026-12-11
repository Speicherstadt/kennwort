import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { geckoAutocomplete } from "../testing/gecko-autocomplete.ts";
import { loginOf } from "./login-fields.ts";

/** happy-dom lays out nothing: every element gets the box of an ordinary field */
const FIELD_BOX = { x: 16, y: 16, width: 240, height: 32 };

/** One element laid out elsewhere (a spy on the element itself would replace the prototype's) */
const placeAt = (element: Element, rect: DOMRectInit) =>
  Object.defineProperty(element, "getBoundingClientRect", {
    value: () => DOMRect.fromRect(rect),
    configurable: true,
  });

// K-403: which fields the inline menu opens on and which a fill writes into
const byId = (id: string) => document.getElementById(id);

afterEach(() => {
  vi.restoreAllMocks();
});

beforeEach(() => {
  document.body.innerHTML = "";
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
    DOMRect.fromRect(FIELD_BOX),
  );
});

describe("loginOf", () => {
  it("pairs a password field with the user name field before it", () => {
    document.body.innerHTML = `<form>
      <input id="search" type="search"><input id="user" type="text"><input id="pass" type="password">
    </form>`;
    const login = { username: byId("user"), password: byId("pass") };
    expect(loginOf(byId("pass"))).toEqual(login);
    expect(loginOf(byId("user"))).toEqual(login);
  });

  it("prefers a field marked as user name or e-mail", () => {
    document.body.innerHTML = `<form>
      <input id="mail" type="text" autocomplete="username"><input id="code" type="text">
      <input id="pass" type="password">
    </form>`;
    expect(loginOf(byId("pass"))?.username).toBe(byId("mail"));
  });

  it("stays inside the field's form", () => {
    document.body.innerHTML = `<form><input id="news" type="email"></form>
      <form><input id="pass" type="password"></form>`;
    expect(loginOf(byId("pass"))).toEqual({ password: byId("pass") });
    expect(loginOf(byId("news"))).toBeUndefined();
  });

  it("finds fields without a form in the document", () => {
    document.body.innerHTML = `<input id="user" type="email"><input id="pass" type="password">`;
    expect(loginOf(byId("user"))).toEqual({ username: byId("user"), password: byId("pass") });
  });

  it("opens on a first step that asks only for the user name", () => {
    document.body.innerHTML = `<form><input id="user" autocomplete="username"></form>`;
    expect(loginOf(byId("user"))).toEqual({ username: byId("user") });
  });

  // Firefox's `input.autocomplete` says only "on" or "off" while dom.forms.autocomplete.formautofill
  // is off, its default (nsContentUtils::InternalSerializeAutocompleteAttribute, StaticPrefList.yaml
  // in mozilla-firefox/firefox): the page's tokens are in the attribute only (K-407)
  it("reads the page's autocomplete tokens as Firefox reports them", () => {
    geckoAutocomplete();
    document.body.innerHTML = `<form><input id="mail" type="text" autocomplete="username">
      <input id="code" type="text"><input id="pass" type="password"></form>
      <form><input id="first" autocomplete="Username webauthn"></form>`;
    expect(loginOf(byId("pass"))?.username).toBe(byId("mail"));
    expect(loginOf(byId("first"))).toEqual({ username: byId("first") });
  });

  it.each([
    `<input id="f" type="text">`,
    `<input id="f" type="search">`,
    `<input id="f" type="checkbox"><input type="password">`,
    `<textarea id="f"></textarea><input type="password">`,
    `<input id="f" type="password" disabled>`,
    `<input id="f" type="password" readonly>`,
  ])("does not open on %s", (html) => {
    document.body.innerHTML = html;
    expect(loginOf(byId("f"))).toBeUndefined();
  });

  it.each([
    ["not displayed", "display:none"],
    ["transparent", "opacity:0.05"],
    ["invisible", "visibility:hidden"],
  ])("pairs no password field the page hides (%s) with a user name field", (_, style) => {
    document.body.innerHTML = `<form><input id="user" autocomplete="username">
      <input id="pass" type="password" style="${style}"></form>`;
    expect(loginOf(byId("user"))).toEqual({ username: byId("user") });
    expect(loginOf(byId("pass"))).toBeUndefined();
  });

  it("pairs no password field off the page or a pixel small, and no hidden user name field", () => {
    document.body.innerHTML = `<form><input id="hidden" style="opacity:0">
      <input id="user" autocomplete="username"><input id="pass" type="password"></form>`;
    const user = byId("user") as HTMLElement;
    const pass = byId("pass") as HTMLElement;
    expect(loginOf(pass)).toEqual({ username: user, password: pass });
    placeAt(pass, { x: -9999, y: -9999, width: 240, height: 32 });
    expect(loginOf(user)).toEqual({ username: user });
    placeAt(pass, { x: 16, y: 60, width: 1, height: 1 });
    expect(loginOf(user)).toEqual({ username: user });
  });

  it("does not open on things that are no elements", () => {
    expect(loginOf(undefined)).toBeUndefined();
    expect(loginOf(document)).toBeUndefined();
  });
});

// #183: a field the page marks for a one-time code gets the menu like a password field
describe("loginOf and one-time codes", () => {
  it("takes a field marked one-time-code as a code field, alone", () => {
    document.body.innerHTML = `<form>
      <input id="user" autocomplete="username"><input id="pass" type="password">
      <input id="otp" autocomplete="one-time-code" inputmode="numeric">
    </form>`;
    expect(loginOf(byId("otp"))).toEqual({ code: byId("otp") });
    // The login beside it stays a login: a code never rides along with user name and password
    expect(loginOf(byId("pass"))).toEqual({ username: byId("user"), password: byId("pass") });
  });

  it.each(["text", "search", "password", "tel", "number"])(
    "reads the mark on an input of type %s",
    (type) => {
      document.body.innerHTML = `<input id="otp" type="${type}" autocomplete="ONE-TIME-CODE">`;
      expect(loginOf(byId("otp"))).toEqual({ code: byId("otp") });
    },
  );

  it("reads the mark from the attribute, as Firefox does not reflect it", () => {
    document.body.innerHTML = `<input id="otp" autocomplete="one-time-code">`;
    geckoAutocomplete();
    expect(loginOf(byId("otp"))).toEqual({ code: byId("otp") });
  });

  it("takes no field for a code the page does not mark, hides or disables", () => {
    document.body.innerHTML = `<input id="plain" name="otp">
      <input id="hidden" autocomplete="one-time-code" style="opacity:0">
      <input id="off" autocomplete="one-time-code" disabled>
      <input id="fixed" autocomplete="one-time-code" readonly>
      <input id="box" type="checkbox" autocomplete="one-time-code">`;
    for (const id of ["plain", "hidden", "off", "fixed", "box"])
      expect(loginOf(byId(id)), id).toBeUndefined();
  });

  it("never takes a code field for the user name of a login after it", () => {
    document.body.innerHTML = `<form>
      <input id="user" type="text"><input id="otp" autocomplete="one-time-code">
      <input id="pass" type="password">
    </form>`;
    expect(loginOf(byId("pass"))).toEqual({ username: byId("user"), password: byId("pass") });
  });

  // Review of #183: a code field of type password is no password field of the login before it
  it("never takes a code field for the password of a user name before it", () => {
    document.body.innerHTML = `<form>
      <input id="user" type="text" autocomplete="username">
      <input id="otp" type="password" autocomplete="one-time-code">
    </form>`;
    expect(loginOf(byId("user"))).toEqual({ username: byId("user") });
    expect(loginOf(byId("otp"))).toEqual({ code: byId("otp") });
  });

  it("skips a code field of type password for the password field after it", () => {
    document.body.innerHTML = `<form>
      <input id="user" type="text"><input id="otp" type="password" autocomplete="one-time-code">
      <input id="pass" type="password">
    </form>`;
    expect(loginOf(byId("user"))).toEqual({ username: byId("user"), password: byId("pass") });
  });
});
