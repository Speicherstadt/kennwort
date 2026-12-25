import { setLocale } from "@kennwort/ui";
import { render } from "@solidjs/web";
import { createSignal, flush } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { noAccessFor, vaultsPage } from "./app-pages.tsx";
import { createNavigation, type Navigation } from "./navigation.ts";
import type { VaultsShown } from "./vaults/vault-store.ts";

// The page itself is tested on its own and in e2e/vault-access.spec.ts; here it is what shows or not
vi.mock("./parts/parts.ts", () => ({ VaultsPage: () => <p>Tresorseite</p> }));

// #274: /vaults/<id>/access of a vault this account cannot open says so, like the vault's entries
type PageArgs = Parameters<typeof vaultsPage>;
const KNOWN = "AQEBAQEBAQEBAQEBAQEBAQ";
const UNKNOWN = "AgICAgICAgICAgICAgICAg";
const ready = {
  state: "ready",
  vaults: [],
  refused: [],
  people: [],
  deleted: [{ idText: KNOWN }],
} as unknown as VaultsShown;

let dispose = () => {};
let nav: Navigation | undefined;
afterEach(() => {
  dispose();
  nav?.dispose();
  document.body.innerHTML = "";
});

const open = (vault: string) => {
  setLocale("de", { reload: false });
  window.history.replaceState(null, "", `/vaults/${vault}/access`);
  nav = createNavigation(window);
  const [shown, setShown] = createSignal<VaultsShown>({ state: "loading" });
  const store = { shown, reload: async () => undefined };
  const props = { nav, api: {}, session: { opened: () => undefined } } as unknown as PageArgs[0];
  const page = vaultsPage(props, { store, exits: {} } as unknown as PageArgs[1], {
    possible: () => false,
    open: () => {},
  });
  const root = document.createElement("div");
  document.body.append(root);
  dispose = render(() => <>{page()}</>, root);
  flush();
  return { root, setShown };
};

describe("the address of a vault's people", () => {
  it.each([UNKNOWN, "kaputt"])(
    "says „Kein Zugriff“ for %s, once the vaults are loaded",
    async (id) => {
      const { root, setShown } = open(id);
      expect(root.textContent).toBe("Tresorseite");
      setShown(ready);
      flush();
      expect(root.querySelector("h1")?.textContent).toContain("Kein Zugriff");
      expect(root.textContent).not.toContain("Tresorseite");
    },
  );

  it("shows the vaults, not „Kein Zugriff“, for one that was deleted", () => {
    const { root, setShown } = open(KNOWN);
    setShown(ready);
    flush();
    expect(root.textContent).toBe("Tresorseite");
  });
});

describe("noAccessFor", () => {
  it("cannot ask for access with an address that names no vault, and says so", async () => {
    setLocale("de", { reload: false });
    const requestAccess = vi.fn();
    const props = { api: { requestAccess }, session: { opened: () => ({ token: "t" }) } };
    const args = [props, { shown: () => ready }] as unknown as Parameters<typeof noAccessFor>;
    const root = document.createElement("div");
    document.body.append(root);
    dispose = render(() => <>{noAccessFor(...args)("kaputt")}</>, root);
    flush();
    root.querySelector("button")?.click();
    await vi.waitFor(() => expect(root.querySelector('[role="alert"]')).not.toBeNull());
    expect(requestAccess).not.toHaveBeenCalled();
  });
});
