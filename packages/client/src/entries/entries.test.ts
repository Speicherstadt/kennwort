import { describe, expect, it } from "vitest";
import { type ShownField, subtitleOf } from "./entries.ts";

const field = (id: string, value: string, kind: ShownField["kind"] = "text"): ShownField => ({
  id,
  label: id,
  value,
  kind,
});

// Review of #193: the list's second line says what the entry is, never when it expires
describe("subtitleOf", () => {
  it("is the first filled text, link or e-mail, and never the expiry day", () => {
    expect(
      subtitleOf([
        field("username", ""),
        field("password", "Kupfer-17!", "secret"),
        field("expires", "2027-01-31"),
        field("website", "https://domains.test", "url"),
      ]),
    ).toBe("https://domains.test");
    expect(
      subtitleOf([field("password", "Kupfer-17!", "secret"), field("expires", "2027-01-31")]),
    ).toBe("");
  });
});
