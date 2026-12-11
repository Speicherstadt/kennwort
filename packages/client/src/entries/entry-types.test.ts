import { describe, expect, it } from "vitest";
import { ENTRY_TYPES, TEMPLATES, typeChoices, typeLabel } from "./entry-types.ts";

// K-406: a passkey is a type of its own that only a website creates
describe("passkey entries", () => {
  it("are not offered for a new entry, but keep their type when edited", () => {
    expect(ENTRY_TYPES).not.toContain("passkey");
    expect(typeChoices("login")).toBe(ENTRY_TYPES);
    expect(typeChoices("passkey")).toEqual([...ENTRY_TYPES, "passkey"]);
  });

  it("show the fields of F-12, only the private key as a secret", () => {
    expect(TEMPLATES.passkey.map((f) => [f.id, f.kind])).toEqual([
      ["rp-id", "text"],
      ["username", "text"],
      ["display-name", "text"],
      ["user-handle", "text"],
      ["credential-id", "text"],
      ["private-key", "secret"],
      ["counter", "text"],
    ]);
    expect(typeLabel("passkey")).toBe("Passkey");
  });
});

// #193: every type has „Läuft ab am“ as its last field, with the fixed ID the reminder reads
describe("the expiry field", () => {
  it("is the last field of every type, a text field", () => {
    for (const type of [...ENTRY_TYPES, "passkey"] as const) {
      const last = TEMPLATES[type].at(-1);
      expect([type, last?.id, last?.kind]).toEqual([type, "expires", "text"]);
      expect(TEMPLATES[type].filter((f) => f.id === "expires")).toHaveLength(1);
    }
  });
});
