import { setLocale } from "@kennwort/ui";
import { describe, expect, it } from "vitest";
import {
  ENTRY_TYPES,
  fieldsOf,
  labelOf,
  TEMPLATES,
  templateField,
  typeChoices,
  typeLabel,
} from "./entry-types.ts";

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

// #193: every type can have „Läuft ab am“, with the fixed ID the reminder reads
describe("the expiry field", () => {
  it("follows the own fields of every type, a text field labelled in the app's language", () => {
    setLocale("de", { reload: false });
    for (const type of [...ENTRY_TYPES, "passkey"] as const) {
      const fields = fieldsOf(type);
      expect(fields.slice(0, -1)).toEqual(TEMPLATES[type]);
      expect([type, fields.at(-1)?.id, fields.at(-1)?.kind]).toEqual([type, "expires", "text"]);
      expect(templateField(type, "expires")?.label()).toBe("Läuft ab am");
      // The type's own fields stay as they were: what another app or the extension writes
      expect(TEMPLATES[type].some((f) => f.id === "expires")).toBe(false);
    }
  });

  it("is labelled by the app, whatever name was stored with it", () => {
    const stored = {
      id: "expires",
      name: "Expires on",
      value: "2027-01-31",
      kind: "text" as const,
    };
    const content = {
      type: "note" as const,
      title: "",
      fields: [stored],
      tags: [],
      favorite: false,
      history: [],
    };
    setLocale("en", { reload: false });
    expect(labelOf(content, stored)).toBe("Expires on");
    setLocale("de", { reload: false });
    expect(labelOf(content, stored)).toBe("Läuft ab am");
  });
});
