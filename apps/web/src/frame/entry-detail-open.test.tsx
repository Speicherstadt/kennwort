import { shown } from "@kennwort/client/entries/entries.ts";
import type { EntryContent } from "@kennwort/core";
import { createToasts, setLocale } from "@kennwort/ui";
import { render } from "@solidjs/web";
import { flush } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { markToChange } from "../entries/to-change.ts";
import { EntryDetail } from "./entry-detail.tsx";

// Issue 199: „Öffnen“ at the website (http and https only, in a new tab that cannot reach back),
// and the entries that share a reused password, linked from the note „Zum Ändern“
let dispose = () => {};
afterEach(() => {
  dispose();
  document.body.innerHTML = "";
});

const login = (id: string, title: string, website: string, password = "Rohr-Ventil-2026!") =>
  shown({
    idText: id,
    vaultIdText: "v1",
    role: "edit",
    version: 1,
    content: {
      type: "login",
      title,
      fields: [
        { id: "password", name: "", value: password, kind: "secret" },
        { id: "website", name: "", value: website, kind: "url" },
      ] as EntryContent["fields"],
      tags: [],
      favorite: false,
      history: [],
    },
  });

const detail = (entries: ReturnType<typeof login>[], selected = "e1") => {
  setLocale("de", { reload: false });
  const root = document.createElement("div");
  document.body.append(root);
  const go = vi.fn();
  dispose = render(
    () => (
      <EntryDetail
        nav={{ go, path: () => "/" } as never}
        filter={{ kind: "all" }}
        selected={selected}
        toasts={createToasts()}
        entries={markToChange(entries)}
        vaultName={() => "Büro"}
      />
    ),
    root,
  );
  flush();
  return { root, go };
};

describe("entry detail: opening the website", () => {
  it("links an https address in a new tab that gets neither opener nor referrer", () => {
    const { root } = detail([login("e1", "Sparkasse", "https://sparkasse.test/login")]);
    const link = root.querySelector<HTMLAnchorElement>('a[aria-label="Website öffnen"]');
    expect(link?.getAttribute("href")).toBe("https://sparkasse.test/login");
    expect(link?.target).toBe("_blank");
    expect(link?.rel.split(" ").sort()).toEqual(["noopener", "noreferrer"]);
    // Copying stays
    expect(root.querySelector('button[aria-label="Website kopieren"]')).not.toBeNull();
  });

  // Review of issue 199: the link has the tooltip of the buttons beside it, for the keyboard too.
  // `focus` does not bubble, so the tooltip's trigger has to be the link itself
  it("shows the link's tooltip on keyboard focus, as the copy button beside it does", () => {
    const shown: string[] = [];
    const show = vi.fn(function (this: HTMLElement) {
      shown.push(this.textContent ?? "");
    });
    Object.assign(HTMLElement.prototype, { showPopover: show, hidePopover: () => {} });
    const { root } = detail([login("e1", "Sparkasse", "https://sparkasse.test/login")]);
    root
      .querySelector('button[aria-label="Website kopieren"]')
      ?.dispatchEvent(new FocusEvent("focus"));
    expect(shown).toEqual(["Website kopieren"]);
    root.querySelector('a[aria-label="Website öffnen"]')?.dispatchEvent(new FocusEvent("focus"));
    expect(shown).toEqual(["Website kopieren", "Website öffnen"]);
  });

  it("offers no link for a javascript: or data: address (attack)", () => {
    for (const website of ["javascript:alert(1)", "data:text/html,<script>alert(1)</script>"]) {
      const { root } = detail([login("e1", "Falle", website)]);
      expect(root.querySelector("a[target]"), website).toBeNull();
      expect(root.innerHTML).not.toContain('href="javascript');
      expect(root.innerHTML).not.toContain('href="data');
      expect(root.querySelector('button[aria-label="Website kopieren"]')).not.toBeNull();
      dispose();
      document.body.innerHTML = "";
    }
  });

  it("offers no link at a secret, whatever it holds", () => {
    const { root } = detail([login("e1", "Sparkasse", "", "https://sparkasse.test")]);
    expect(root.querySelector("a[target]")).toBeNull();
  });
});

describe("entry detail: a reused password", () => {
  it("links the other entries the password stands in", () => {
    const { root, go } = detail([
      login("e1", "Sparkasse", ""),
      login("e2", "DATEV", ""),
      login("e3", "Mail", ""),
      login("e4", "Anders", "", "Kessel-Pumpe-2027!"),
    ]);
    const note = root.querySelector('[role="note"]');
    expect(note?.textContent).toContain("Dasselbe Passwort steht in 3 Einträgen.");
    const links = [...(note?.querySelectorAll("a") ?? [])];
    expect(links.map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["DATEV", "/entries/e2"],
      ["Mail", "/entries/e3"],
    ]);
    links[0]?.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }),
    );
    expect(go).toHaveBeenCalledWith("/entries/e2");
  });

  it("names no entry when the password is used once", () => {
    const { root } = detail([
      login("e1", "Sparkasse", ""),
      login("e2", "DATEV", "", "x-y-z-123-A"),
    ]);
    expect(root.querySelectorAll('[role="note"] a')).toHaveLength(0);
  });
});
