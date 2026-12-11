import { setLocale } from "@kennwort/ui";
import { readSettings } from "@kennwort/ui/generator/settings.ts";
import { render } from "@solidjs/web";
import { createSignal, flush } from "solid-js";
import { afterEach, describe, expect, it } from "vitest";
import { FieldValue } from "./entry-fields.tsx";
import type { InputField } from "./entry-input.ts";

// Issue 199: a secret typed into the form can be shown and hidden again, and a generated password
// shows itself, with the generator's options right under the field
let dispose = () => {};
afterEach(() => {
  dispose();
  document.body.innerHTML = "";
  localStorage.clear();
});

const field = (part: Partial<InputField>): InputField => ({
  id: "password",
  name: "Passwort",
  value: "",
  kind: "secret",
  own: false,
  added: false,
  ...part,
});

const shownField = (start: InputField) => {
  setLocale("de", { reload: false });
  const root = document.createElement("div");
  document.body.append(root);
  const values: string[] = [];
  dispose = render(() => {
    const [now, setNow] = createSignal(start);
    return (
      <FieldValue
        field={now()}
        label={start.name}
        onValue={(value) => {
          values.push(value);
          setNow({ ...start, value });
        }}
      />
    );
  }, root);
  flush();
  const input = () => root.querySelector("input:not([type=range], [type=checkbox], [type=number])");
  const button = (label: string) =>
    root.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
  const press = (label: string) => {
    button(label)?.click();
    flush();
  };
  return { root, values, input: () => input() as HTMLInputElement, button, press };
};

describe("a secret field in the entry form", () => {
  it("hides what is typed until „aufdecken“, and hides it again", () => {
    const f = shownField(field({ value: "Rohr-Ventil-2026!" }));
    expect(f.input().type).toBe("password");
    expect(f.button("Passwort aufdecken")?.getAttribute("aria-pressed")).toBe("false");
    f.press("Passwort aufdecken");
    expect(f.input().type).toBe("text");
    expect(f.input().value).toBe("Rohr-Ventil-2026!");
    expect(f.input().getAttribute("translate")).toBe("no");
    expect(f.button("Passwort verdecken")?.getAttribute("aria-pressed")).toBe("true");
    f.press("Passwort verdecken");
    expect(f.input().type).toBe("password");
  });

  it("offers the eye for a TOTP key and an own secret, not for plain text", () => {
    const totp = shownField(field({ id: "totp", name: "Einmalcode", kind: "totp" }));
    expect(totp.button("Einmalcode aufdecken")).not.toBeNull();
    dispose();
    const pin = shownField(field({ id: "c-1", name: "PIN", own: true }));
    expect(pin.button("PIN aufdecken")).not.toBeNull();
    // An own secret is typed or pasted, not generated
    expect(pin.button("PIN erzeugen")).toBeNull();
    dispose();
    const user = shownField(field({ id: "username", name: "Benutzername", kind: "text" }));
    expect(user.root.querySelectorAll("button")).toHaveLength(0);
  });

  it("shows a generated password at once, with its length and kinds of characters", () => {
    const f = shownField(field({}));
    expect(f.root.querySelector("input[type=range]")).toBeNull();
    f.press("Passwort erzeugen");
    expect(f.values).toHaveLength(1);
    expect(f.values[0]).toHaveLength(20);
    expect(f.input().type).toBe("text");
    expect(f.input().value).toBe(f.values[0]);
    expect(f.root.textContent).toContain("Länge: 20 Zeichen");
    expect(f.root.textContent).toContain("Ziffern (0–9)");
    expect(f.root.textContent).toContain("Sonderzeichen");
    // Still to hide, like any secret
    f.press("Passwort verdecken");
    expect(f.input().type).toBe("password");
  });

  it("makes the password anew when an option changes, and remembers the option", () => {
    const f = shownField(field({}));
    f.press("Passwort erzeugen");
    const range = f.root.querySelector("input[type=range]") as HTMLInputElement;
    range.value = "32";
    range.dispatchEvent(new InputEvent("input", { bubbles: true }));
    flush();
    expect(f.values.at(-1)).toHaveLength(32);
    expect(f.input().value).toBe(f.values.at(-1));
    expect(f.root.textContent).toContain("Länge: 32 Zeichen");
    expect(readSettings(localStorage).password.length).toBe(32);
    const symbols = [...f.root.querySelectorAll("label")]
      .find((label) => label.textContent?.startsWith("Sonderzeichen"))
      ?.querySelector("input") as HTMLInputElement;
    symbols.click();
    flush();
    expect(f.values.at(-1)).toMatch(/^[a-zA-Z0-9]{32}$/);
  });
});
