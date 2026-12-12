import { describe, expect, it } from "vitest";
import { contentMessage, menuRequest, newNonce } from "./messages.ts";

// K-403: the worker and the content script act only on messages of their exact shape
const NONCE = "0123456789abcdef0123456789abcdef";

describe("menuRequest", () => {
  it.each([
    { type: "menu-page", nonce: NONCE },
    { type: "menu-close", nonce: NONCE },
    { type: "menu-size", nonce: NONCE, height: 120 },
    { type: "menu-fill", nonce: NONCE, addresses: ["bank.test"], username: "a", password: "b" },
    { type: "menu-unlock" },
  ])("reads %o", (message) => {
    expect(menuRequest(message)).toEqual(message);
  });

  it("drops what it does not know", () => {
    expect(menuRequest({ type: "menu-page", nonce: NONCE, extra: 1 })).toEqual({
      type: "menu-page",
      nonce: NONCE,
    });
  });

  it.each([
    null,
    "menu-page",
    { type: "menu-page" },
    { type: "menu-page", nonce: "ABC" },
    { type: "menu-size", nonce: NONCE, height: Number.NaN },
    { type: "menu-fill", nonce: NONCE, addresses: "bank.test", username: "a", password: "b" },
    { type: "menu-fill", nonce: NONCE, addresses: [], username: 1, password: "b" },
    { type: "kennwort-fill", nonce: NONCE },
  ])("refuses %o", (message) => {
    expect(menuRequest(message)).toBeUndefined();
  });
});

describe("contentMessage", () => {
  it.each([
    { type: "kennwort-fill", nonce: NONCE, host: "bank.test", username: "a", password: "b" },
    { type: "kennwort-menu-size", nonce: NONCE, height: 90 },
    { type: "kennwort-menu-close", nonce: NONCE },
  ])("reads %o", (message) => {
    expect(contentMessage(message)).toEqual(message);
  });

  it.each([
    { type: "kennwort-fill", nonce: NONCE, host: "bank.test", username: "a" },
    { type: "kennwort-menu-close" },
    { type: "menu-fill", nonce: NONCE },
    undefined,
  ])("refuses %o", (message) => {
    expect(contentMessage(message)).toBeUndefined();
  });
});

it("makes a nonce of 128 random bits in hex", () => {
  expect(newNonce((length) => new Uint8Array(length).fill(171))).toBe("ab".repeat(16));
  expect(
    menuRequest({ type: "menu-close", nonce: newNonce((n) => new Uint8Array(n)) }),
  ).toBeTruthy();
});

// #183: a one-time code travels in messages of its own, digits only, so a code never rides along
// with a login and nothing but a code is written into a code field
describe("one-time codes", () => {
  it.each([
    { type: "menu-fill-code", nonce: NONCE, addresses: ["bank.test"], code: "287082" },
    { type: "menu-fill-code", nonce: NONCE, addresses: [], code: "94287082" },
    {
      type: "menu-fill",
      nonce: NONCE,
      addresses: ["bank.test"],
      username: "a",
      password: "b",
      keep: true,
    },
  ])("the worker reads %o", (message) => {
    expect(menuRequest(message)).toEqual(message);
  });

  it.each([
    { type: "menu-fill-code", nonce: NONCE, addresses: ["bank.test"] },
    { type: "menu-fill-code", nonce: NONCE, addresses: "bank.test", code: "287082" },
    { type: "menu-fill-code", nonce: NONCE, addresses: ["bank.test"], code: 287082 },
    { type: "menu-fill-code", nonce: NONCE, addresses: ["bank.test"], code: "28708" },
    { type: "menu-fill-code", nonce: NONCE, addresses: ["bank.test"], code: "287 082" },
    { type: "menu-fill-code", nonce: NONCE, addresses: ["bank.test"], code: "Kupfer-Rohr-17!" },
    { type: "menu-fill-code", nonce: NONCE, addresses: ["bank.test"], code: "287082287" },
    { type: "menu-fill-code", nonce: "short", addresses: ["bank.test"], code: "287082" },
  ])("the worker refuses %o", (message) => {
    expect(menuRequest(message)).toBeUndefined();
  });

  it("keeps the menu open only on a literal true", () => {
    const fill = {
      type: "menu-fill",
      nonce: NONCE,
      addresses: ["bank.test"],
      username: "a",
      password: "b",
    };
    expect(menuRequest({ ...fill, keep: "yes" })).toEqual(fill);
    expect(menuRequest({ ...fill, keep: false })).toEqual(fill);
  });

  it.each([
    { type: "kennwort-fill-code", nonce: NONCE, host: "bank.test", code: "287082" },
    {
      type: "kennwort-fill",
      nonce: NONCE,
      host: "bank.test",
      username: "a",
      password: "b",
      keep: true,
    },
  ])("the content script reads %o", (message) => {
    expect(contentMessage(message)).toEqual(message);
  });

  it.each([
    { type: "kennwort-fill-code", nonce: NONCE, host: "bank.test" },
    { type: "kennwort-fill-code", nonce: NONCE, code: "287082" },
    { type: "kennwort-fill-code", nonce: NONCE, host: "bank.test", code: "<script>" },
    { type: "kennwort-fill-code", host: "bank.test", code: "287082" },
  ])("the content script refuses %o", (message) => {
    expect(contentMessage(message)).toBeUndefined();
  });
});
