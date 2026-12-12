import { copyText, createToasts, setLocale } from "@kennwort/ui";
import { render } from "@solidjs/web";
import { flush } from "solid-js";
import { afterEach, expect, it, vi } from "vitest";
import { MadeLinkView } from "./link-form.tsx";

// Review of #182: the one-time link is passed on, so the clear of a secret copied before must not hit it
let dispose = () => {};
afterEach(() => {
  dispose();
  document.body.innerHTML = "";
  vi.useRealTimers();
});

it("a one-time link copied after a password is still on the clipboard 30 s later", async () => {
  vi.useFakeTimers();
  setLocale("de", { reload: false });
  const clipboard = { content: "" };
  const writeText = vi.fn(async (text: string) => {
    clipboard.content = text;
  });
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  const address = "https://kennwort.test/l/3q2-7w#Zm9vYmFy";
  const root = document.createElement("div");
  document.body.append(root);
  dispose = render(
    () => (
      <MadeLinkView made={{ address, expiresAt: Date.UTC(2026, 11, 12, 9) }} onDone={() => {}} />
    ),
    root,
  );
  flush();

  await copyText("Kupfer-Rohr-17!", "Passwort", createToasts());
  expect(clipboard.content).toBe("Kupfer-Rohr-17!");
  const copy = [...root.querySelectorAll("button")].find((b) =>
    b.textContent?.includes("Link kopieren"),
  );
  copy?.click();
  await vi.advanceTimersByTimeAsync(0);
  expect(clipboard.content).toBe(address);

  await vi.advanceTimersByTimeAsync(30_000);
  expect(clipboard.content).toBe(address);
});
