import { type ShownEntry, shown } from "@kennwort/client/entries/entries.ts";
import { createToasts, setLocale } from "@kennwort/ui";
import { render } from "@solidjs/web";
import { createSignal, flush } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EntryList } from "./entry-list.tsx";

// #270: user name and password are copied from the list, without opening the entry
let dispose = () => {};
afterEach(() => {
  dispose();
  document.body.innerHTML = "";
});

const SECRET = "Rohr-Ventil-2026!";
const entry = (title: string, values: { username?: string; password?: string }): ShownEntry =>
  shown({
    idText: title,
    vaultIdText: "v1",
    role: "edit",
    version: 1,
    content: {
      type: "login",
      title,
      fields: Object.entries(values).map(([id, value]) => ({
        id,
        name: "",
        value,
        kind: id === "password" ? ("secret" as const) : ("text" as const),
      })),
      tags: [],
      favorite: false,
      history: [],
    },
  });
const bank = () => entry("Bank", { username: "jonas", password: SECRET });
const note = () => entry("Notiz", {});
const user = () => entry("Nur Name", { username: "anna" });
const wifi = () => entry("WLAN", { password: "Heizung-42" });

const listed = (first: ShownEntry[]) => {
  setLocale("de", { reload: false });
  const writeText = vi.fn(async () => {});
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  const [entries, setEntries] = createSignal(first);
  const [selected, setSelected] = createSignal<string>();
  const toasts = createToasts();
  const go = vi.fn();
  const root = document.createElement("div");
  document.body.append(root);
  dispose = render(
    () => (
      <EntryList
        nav={{ go, path: () => "/entries" } as never}
        filter={{ kind: "all" }}
        selected={selected()}
        entries={entries()}
        bulk={{ onDelete: () => {} }}
        toasts={toasts}
      />
    ),
    root,
  );
  flush();
  const buttons = () => [...root.querySelectorAll<HTMLButtonElement>('[role="toolbar"] button')];
  const names = () => buttons().map((b) => b.getAttribute("aria-label"));
  const button = (name: string) =>
    buttons().find((b) => b.getAttribute("aria-label") === name) as HTMLButtonElement;
  const stops = () =>
    buttons().flatMap((b) => (b.tabIndex === 0 ? [b.getAttribute("aria-label")] : []));
  return { root, go, writeText, toasts, setEntries, setSelected, names, button, stops };
};
const press = (key: string) => {
  document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
  flush();
  return document.activeElement?.getAttribute("aria-label");
};

describe("EntryList: copying from a row", () => {
  it("copies user name and password as the open entry does, and opens nothing", async () => {
    const { button, writeText, toasts, go } = listed([bank()]);
    button("Passwort von Bank kopieren").click();
    await vi.waitFor(() => expect(toasts.toasts()[0]?.text).toMatch(/^Passwort kopiert\./));
    expect(writeText).toHaveBeenLastCalledWith(SECRET);
    button("Benutzername von Bank kopieren").click();
    await vi.waitFor(() => expect(writeText).toHaveBeenLastCalledWith("jonas"));
    expect(go).not.toHaveBeenCalled();
  });

  it("never has the password in the page, nor a button inside an option", () => {
    const { root } = listed([bank(), wifi()]);
    expect(root.innerHTML).not.toContain(SECRET);
    expect(root.innerHTML).not.toContain("Heizung-42");
    expect(root.querySelector('[role="listbox"] button')).toBeNull();
  });

  it("offers only what an entry has, and nothing while choosing several", () => {
    const { root, names } = listed([bank(), note(), user(), wifi()]);
    expect(names().toSorted()).toEqual([
      "Benutzername von Bank kopieren",
      "Benutzername von Nur Name kopieren",
      "Passwort von Bank kopieren",
      "Passwort von WLAN kopieren",
    ]);
    [...root.querySelectorAll("button")].find((b) => b.textContent === "Auswählen")?.click();
    flush();
    expect(names()).toEqual([]);
  });

  it("has no toolbar where no entry has anything to copy", () => {
    expect(listed([note()]).root.querySelector('[role="toolbar"]')).toBeNull();
  });

  it("lights the row under the pointer, also while it is on the row's buttons", () => {
    const { root, button } = listed([bank(), wifi()]);
    const active = () =>
      [...root.querySelectorAll('[role="toolbar"] > div')].map((r) =>
        r.hasAttribute("data-active"),
      );
    const over = (el: Element | undefined) => {
      el?.dispatchEvent(new PointerEvent("pointerover", { bubbles: true }));
      flush();
    };
    const second = root.querySelectorAll('[role="option"]')[1] as HTMLElement;
    over(second);
    expect(active()).toEqual([false, true]);
    over(button("Passwort von WLAN kopieren"));
    expect(active()).toEqual([false, true]);
    expect(second.hasAttribute("data-active")).toBe(true);
  });
});

describe("EntryList: the copy buttons with the keyboard", () => {
  it("are one tab stop, at the open entry or else the first password", () => {
    const { stops, setSelected } = listed([user(), bank(), wifi()]);
    const [first] = stops();
    expect(stops()).toHaveLength(1);
    setSelected("WLAN");
    flush();
    expect(first).toMatch(/^Passwort von /);
    expect(stops()).toEqual(["Passwort von WLAN kopieren"]);
  });

  it("move between rows with up and down and inside a row with left and right", () => {
    const { button, stops, go } = listed([bank(), note(), wifi()]);
    button("Passwort von Bank kopieren").focus();
    expect(press("ArrowDown")).toBe("Passwort von WLAN kopieren");
    expect(stops()).toEqual(["Passwort von WLAN kopieren"]);
    expect(press("ArrowUp")).toBe("Passwort von Bank kopieren");
    expect(press("ArrowLeft")).toBe("Benutzername von Bank kopieren");
    expect(press("ArrowRight")).toBe("Passwort von Bank kopieren");
    expect(go).not.toHaveBeenCalled();
  });

  it("keep the focus when the entries arrive anew", () => {
    const { button, setEntries } = listed([bank(), wifi()]);
    button("Passwort von WLAN kopieren").focus();
    setEntries([entry("Anker", { password: "x" }), bank(), wifi()]);
    flush();
    expect(document.activeElement).toBe(button("Passwort von WLAN kopieren"));
  });
});
