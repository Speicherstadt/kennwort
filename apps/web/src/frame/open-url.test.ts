import { describe, expect, it } from "vitest";
import { openableUrl } from "./open-url.ts";

// Issue 199: „Öffnen“ at a website field. A field's value is whatever someone typed or imported, or
// what another member of the vault wrote: only http and https ever become a link.

describe("openableUrl", () => {
  it("takes http and https addresses, normalized by the URL parser", () => {
    expect(openableUrl("https://sparkasse.test/login?next=/konto")).toBe(
      "https://sparkasse.test/login?next=/konto",
    );
    expect(openableUrl("http://router.lan")).toBe("http://router.lan/");
    expect(openableUrl("  HTTPS://Sparkasse.test  ")).toBe("https://sparkasse.test/");
  });

  it("reads an address typed without a scheme as https", () => {
    expect(openableUrl("sparkasse.test")).toBe("https://sparkasse.test/");
    expect(openableUrl("www.datev.test/login")).toBe("https://www.datev.test/login");
  });

  it("reads a port, a device in the network and an umlaut as the app does elsewhere", () => {
    // The same addresses „Jetzt ändern“ and the autofill match take (change-password.ts)
    expect(openableUrl("sparkasse.test:8443/login")).toBe("https://sparkasse.test:8443/login");
    expect(openableUrl("router.test:8080")).toBe("https://router.test:8080/");
    expect(openableUrl("localhost:3000")).toBe("https://localhost:3000/");
    expect(openableUrl("192.168.0.1")).toBe("https://192.168.0.1/");
    expect(openableUrl("münchen.test")).toBe("https://xn--mnchen-3ya.test/");
    expect(openableUrl("http://nas")).toBe("http://nas/");
  });

  it("offers nothing for what is no address", () => {
    for (const value of ["", "   ", "siehe Notiz", "kein link", "Notiz", "https://", "http://"])
      expect(openableUrl(value), value).toBeUndefined();
  });

  // Review of issue 199: the URL parser reads a bare number as an IPv4 address ("4711" is
  // 0.0.18.103, "2130706433" is 127.0.0.1), and that has dots. Nobody typed that address.
  it("offers nothing for a number the URL parser would turn into an IP address", () => {
    for (const value of ["4711", "2130706433", "017700000001", "0x7f000001", "192.168.1", "4711/"])
      expect(openableUrl(value), value).toBeUndefined();
    // Typed out, or with its scheme, it is an address
    expect(openableUrl("127.0.0.1:8080")).toBe("https://127.0.0.1:8080/");
    expect(openableUrl("http://2130706433")).toBe("http://127.0.0.1/");
  });

  // Review of issue 199: what stands before an "@" is a user name, the page opened is the host
  // behind it. "sparkasse.test@evil.test" reads like the bank and opens evil.test.
  it("offers nothing for an address with a user name or password in it (attack)", () => {
    const attacks = [
      "https://sparkasse.test@evil.test",
      "sparkasse.test@evil.test",
      "https://sparkasse.test:geheim@evil.test/login",
      "https://sparkasse.test%2Flogin@evil.test",
      "https://:geheim@evil.test",
      "jonas@weber-haustechnik.test",
    ];
    for (const value of attacks) expect(openableUrl(value), value).toBeUndefined();
    // An "@" behind the host is part of the page's address
    expect(openableUrl("https://sparkasse.test/@weber")).toBe("https://sparkasse.test/@weber");
    expect(openableUrl("https://sparkasse.test/#@evil.test")).toBe(
      "https://sparkasse.test/#@evil.test",
    );
  });

  it("never makes a link of a scheme that runs or reads something (attack)", () => {
    const attacks = [
      "javascript:alert(document.cookie)",
      "JaVaScRiPt:alert(1)",
      "  javascript:alert(1)",
      "java\tscript:alert(1)",
      "java\nscript:alert(1)",
      "\u0001javascript:alert(1)",
      "javascript://sparkasse.test/%0aalert(1)",
      "data:text/html,<script>alert(1)</script>",
      "vbscript:msgbox(1)",
      "file:///etc/passwd",
      "blob:https://sparkasse.test/1234",
      "view-source:https://sparkasse.test",
      "intent://scan/#Intent;scheme=zxing;end",
      "ftp://sparkasse.test",
      "ws://sparkasse.test",
      "about:blank",
      "mailto:jonas@weber-haustechnik.test",
      "tel:+4940123",
    ];
    for (const value of attacks) expect(openableUrl(value), value).toBeUndefined();
  });

  it("gives a link that is http or https whatever came in (property)", () => {
    const schemes = ["javascript", "data", "vbscript", "file", "blob", "x", "https", "http", ""];
    const rests = [":alert(1)", "://a.test", ":", "//a.test", "a.test", " a.test", ":\\\\a.test"];
    for (const scheme of schemes)
      for (const rest of rests) {
        const made = openableUrl(`${scheme}${rest}`);
        if (made !== undefined) expect(new URL(made).protocol).toMatch(/^https?:$/);
      }
  });
});
