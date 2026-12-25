import { loadVaults } from "@kennwort/client/vaults/vaults.ts";
import { setLocale } from "@kennwort/ui";
import { render } from "@solidjs/web";
import { createSignal, flush } from "solid-js";
import { afterEach, expect, it, vi } from "vitest";
import type { VaultStore, VaultsShown } from "../vaults/vault-store.ts";
import { sparkasseInBuero } from "./shares.test-kit.ts";
import { createSharing, shownShared } from "./shares-wiring.tsx";

const mounted = { dispose: () => {} };
afterEach(() => {
  mounted.dispose();
  document.body.innerHTML = "";
});

it("keeps the open share dialog and the person chosen in it when the vaults load anew", async () => {
  setLocale("de", { reload: false });
  const w = await sparkasseInBuero();
  const api = { ...w.api, ...w.shares.api };
  const [vaults, setVaults] = createSignal<VaultsShown>({ state: "ready", ...w.loaded });
  const sharing = createSharing(api, w.c.session, w.store);
  const stored = w.store.entries()[0];
  if (!stored) throw new Error("no entry");
  const root = document.createElement("div");
  document.body.append(root);
  mounted.dispose = render(
    () => <sharing.dialog vaults={{ shown: vaults } as unknown as VaultStore} />,
    root,
  );
  sharing.start(shownShared({ ...stored, sharedBy: undefined } as never));
  const select = () => root.querySelector("select");
  await vi.waitFor(() => {
    flush();
    expect(select()?.options.length).toBeGreaterThan(1);
  });
  const dialog = root.querySelector("dialog");
  const before = select();
  if (!before) throw new Error("no select");
  before.value = before.options[1]?.value ?? "";
  before.dispatchEvent(new Event("change", { bubbles: true }));
  flush();
  const chosen = before.value;
  expect(chosen).not.toBe("");

  const again = await loadVaults(w.api, w.c.session);
  if (!again.ok) throw new Error(again.error);
  // As the members come from the server: new objects for the same people
  setVaults({ state: "ready", ...again.value, people: again.value.people.map((p) => ({ ...p })) });
  flush();
  expect(root.querySelector("dialog")).toBe(dialog);
  expect(select()?.value).toBe(chosen);
});
