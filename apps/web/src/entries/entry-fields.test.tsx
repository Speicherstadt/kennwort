import { setLocale } from "@kennwort/ui";
import { render } from "@solidjs/web";
import { flush } from "solid-js";
import { afterEach, describe, expect, it } from "vitest";
import { FieldValue } from "./entry-fields.tsx";
import { type InputField, newInput } from "./entry-input.ts";

// #193: „Läuft ab am“ is picked as a date; the browser hands the day over as YYYY-MM-DD
let dispose = () => {};
afterEach(() => {
  dispose();
  document.body.innerHTML = "";
});

const inputOf = (field: InputField, onValue: (value: string) => void = () => {}) => {
  setLocale("de", { reload: false });
  const root = document.createElement("div");
  document.body.append(root);
  dispose = render(
    () => <FieldValue field={field} label={field.name} onValue={onValue} generate={() => ""} />,
    root,
  );
  flush();
  return root.querySelector("input") as HTMLInputElement;
};

describe("the expiry field in the editor", () => {
  // Named in the app's language when the dialog starts, so only after the locale is set
  const expiresField = () => {
    setLocale("de", { reload: false });
    return newInput("login").fields.find((f) => f.id === "expires") as InputField;
  };

  it("is a date input that gives the day and, cleared, nothing", () => {
    const values: string[] = [];
    const input = inputOf({ ...expiresField(), value: "2027-01-31" }, (value) =>
      values.push(value),
    );
    expect(input.type).toBe("date");
    expect(input.value).toBe("2027-01-31");
    expect(input.labels?.[0]?.textContent).toContain("Läuft ab am");
    input.value = "2027-02-28";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.value = "";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    expect(values).toEqual(["2027-02-28", ""]);
  });

  // Review of #193: a browser that takes six digits for the year would store a text that is no day
  it("takes no year beyond 9999, which would be stored without a reminder", () => {
    expect(inputOf(expiresField()).max).toBe("9999-12-31");
  });

  it("leaves other fields as they are", () => {
    const username = newInput("login").fields[0] as InputField;
    expect(inputOf(username).type).toBe("text");
    expect(inputOf(username).max).toBe("");
  });
});
