import { setLocale } from "@kennwort/ui";
import { describe, expect, it } from "vitest";
import { errorText, passphraseProblem } from "./form.tsx";

// Issue 199: a form sent empty says what is missing, not that nothing is „too short“
describe("passphraseProblem", () => {
  it("says a passphrase is missing before it says one is too short", () => {
    expect(passphraseProblem("", "")).toBe("passphrase-missing");
    expect(passphraseProblem("   ", "   ")).toBe("passphrase-missing");
    expect(passphraseProblem("Pumpe", "Pumpe")).toBe("passphrase-short");
    expect(passphraseProblem("Pumpe Kessel Rohr Ventil", "Pumpe Kessel Rohr")).toBe(
      "passphrase-mismatch",
    );
    expect(
      passphraseProblem("Pumpe Kessel Rohr Ventil", "Pumpe Kessel Rohr Ventil"),
    ).toBeUndefined();
  });

  it("has a text for each", () => {
    setLocale("de", { reload: false });
    expect(errorText("passphrase-missing")).toBe("Gib eine Passphrase ein.");
    expect(errorText("code-missing")).toBe("Gib den Einrichtungs-Code ein.");
  });
});
