import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fillCode, fillLogin } from "./fill-in.ts";

/** happy-dom lays out nothing: every element gets the box of an ordinary field */
const FIELD_BOX = { x: 16, y: 16, width: 240, height: 32 };

// K-403: a fill writes the values and tells the page's scripts as typing would
const input = (type: string) => {
  const element = document.createElement("input");
  element.type = type;
  document.body.append(element);
  return element;
};

afterEach(() => {
  vi.restoreAllMocks();
});

beforeEach(() => {
  document.body.innerHTML = "";
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue(
    DOMRect.fromRect(FIELD_BOX),
  );
});

describe("fillLogin", () => {
  it("writes user name and password and fires input and change", () => {
    const username = input("text");
    const password = input("password");
    const events: string[] = [];
    for (const type of ["input", "change"]) {
      document.body.addEventListener(type, (event) =>
        events.push(`${(event.target as HTMLInputElement).type}:${type}`),
      );
    }
    expect(fillLogin({ username, password }, { username: "jonas", password: "Kupfer-17" })).toBe(
      true,
    );
    expect([username.value, password.value]).toEqual(["jonas", "Kupfer-17"]);
    expect(events).toEqual(["text:input", "text:change", "password:input", "password:change"]);
  });

  it("goes through the input's own value setter, not one the page put on the element", () => {
    const password = input("password");
    const planted = vi.fn();
    Object.defineProperty(password, "value", { set: planted, get: () => "", configurable: true });
    fillLogin({ password }, { username: "", password: "Kupfer-17" });
    expect(planted).not.toHaveBeenCalled();
  });

  it("leaves the user name alone when the entry has none", () => {
    const username = input("text");
    username.value = "typed";
    fillLogin({ username, password: input("password") }, { username: "", password: "x" });
    expect(username.value).toBe("typed");
  });

  it("writes no password into a field the page hid after the menu opened", () => {
    const username = input("text");
    const password = input("password");
    password.style.opacity = "0";
    expect(fillLogin({ username, password }, { username: "jonas", password: "Kupfer-17" })).toBe(
      true,
    );
    expect([username.value, password.value]).toEqual(["jonas", ""]);
    username.style.display = "none";
    username.value = "";
    expect(fillLogin({ username, password }, { username: "jonas", password: "Kupfer-17" })).toBe(
      false,
    );
    expect([username.value, password.value]).toEqual(["", ""]);
  });

  it("fills nothing when the fields are gone", () => {
    const password = input("password");
    password.remove();
    expect(fillLogin({ password }, { username: "a", password: "b" })).toBe(false);
  });
});

// #183: a one-time code goes only into the field the page marked for it, and only while shown
describe("fillCode", () => {
  it("writes the code and fires input and change", () => {
    const code = input("text");
    const events: string[] = [];
    for (const type of ["input", "change"])
      document.body.addEventListener(type, () => events.push(type));
    expect(fillCode({ code }, "287082")).toBe(true);
    expect(code.value).toBe("287082");
    expect(events).toEqual(["input", "change"]);
  });

  it("writes nothing into a login's fields or a code field the page hid meanwhile", () => {
    const username = input("text");
    const password = input("password");
    expect(fillCode({ username, password }, "287082")).toBe(false);
    expect([username.value, password.value]).toEqual(["", ""]);
    const code = input("text");
    expect(fillCode({ code }, "287082", () => false)).toBe(false);
    expect(code.value).toBe("");
  });

  it("writes no login into a code field", () => {
    const code = input("text");
    expect(fillLogin({ code }, { username: "jonas", password: "Kupfer-17" })).toBe(false);
    expect(code.value).toBe("");
  });
});
