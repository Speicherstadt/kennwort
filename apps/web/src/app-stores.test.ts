import { createRoot, createSignal, flush } from "solid-js";
import { describe, expect, it, vi } from "vitest";

const reload = vi.fn();
const [refused, setRefused] = createSignal<unknown[]>([]);
vi.mock("./entries/entries-wiring.tsx", () => ({ createEntries: () => ({ refused, keys: {} }) }));
vi.mock("./vaults/vault-store.ts", () => ({
  createVaultStore: () => ({ reload, shown: () => ({ state: "loading" }) }),
}));

const { createStores } = await import("./app-stores.ts");

describe("app stores", () => {
  it("load the vaults anew for a version under a newer log", () => {
    const dispose = createRoot((end) => {
      createStores({
        session: { opened: () => undefined },
        api: { syncFetch: fetch },
        copy: undefined,
      } as never);
      return end;
    });
    setRefused([{ entryId: new Uint8Array(16), version: 2, error: "newer-log" }]);
    flush();
    expect(reload).toHaveBeenCalledTimes(1);
    dispose();
  });
});
