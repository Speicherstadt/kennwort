import { shown } from "@kennwort/client/entries/entries.ts";
import { createToasts, setLocale } from "@kennwort/ui";
import { render } from "@solidjs/web";
import { createSignal, flush, Show } from "solid-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Session } from "../session/session.ts";
import { createFiles } from "./files-wiring.tsx";

// #195: the files end with the page of the open account, which the lock takes away
beforeEach(() => setLocale("de", { reload: false }));

const router = shown({
  idText: "e1",
  vaultIdText: "v1",
  role: "edit",
  version: 1,
  content: {
    type: "login",
    title: "Router",
    fields: [],
    tags: [],
    favorite: false,
    history: [],
  },
});

describe("createFiles", () => {
  it("ends the files when the page of the account goes", async () => {
    const [open, setOpen] = createSignal(true);
    const removed = vi.spyOn(window, "removeEventListener");
    // Only what the card reads until it is on screen
    const session = { opened: () => undefined } as unknown as Session;
    const stores = { entries: {}, offline: () => false } as never;
    const Page = () => {
      const files = createFiles({ session, api: {} as never }, stores);
      return <>{files.view(() => router, createToasts())}</>;
    };
    const root = document.createElement("div");
    const dispose = render(
      () => (
        <Show when={open()}>
          <Page />
        </Show>
      ),
      root,
    );
    await vi.waitFor(() => {
      flush();
      expect(root.textContent).toContain("Dateien");
    });
    setOpen(false);
    flush();
    expect(removed).toHaveBeenCalledWith("beforeunload", expect.any(Function));
    dispose();
  });
});
