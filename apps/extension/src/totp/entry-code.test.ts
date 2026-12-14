import { shown } from "@kennwort/client/entries/entries.ts";
import { describe, expect, it } from "vitest";
import { codeOf, hasCode } from "./entry-code.ts";
import { expectedCode, KEY_TEXT, withTotp } from "./totp.test-kit.ts";

// #183: the code of an entry, worked out by the web app's own function (packages/core, RFC 6238)
describe("the one-time code of an entry", () => {
  const at = 1_765_000_025_000;

  it("is the RFC 6238 code of its key at that time, with the seconds it still holds", () => {
    const entry = shown(withTotp("DATEV", "https://datev.test", KEY_TEXT));
    expect(codeOf(entry, at)).toEqual({ code: expectedCode(at), remaining: 25 });
    expect(hasCode(entry)).toBe(true);
  });

  it("reads an otpauth link as the web app does", () => {
    const link = `otpauth://totp/DATEV:jonas?secret=${KEY_TEXT}&issuer=DATEV`;
    expect(codeOf(shown(withTotp("DATEV", "https://datev.test", link)), at)?.code).toBe(
      expectedCode(at),
    );
  });

  it("has none without a key or with one that is no key", () => {
    for (const value of [undefined, "", "  ", "kein schlüssel"]) {
      const entry = shown(withTotp("DATEV", "https://datev.test", value));
      expect(codeOf(entry, at), String(value)).toBeUndefined();
      expect(hasCode(entry), String(value)).toBe(false);
    }
  });
});
