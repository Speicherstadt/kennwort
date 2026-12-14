import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { browserClipboard, CLEAR_AFTER_MS } from "./copy.ts";

// The extension's popup: it may keep nothing in the session storage (storage-rules.ts), so nobody
// hands one in and the time to clear lives only as long as the popup is open
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

it("clears with the next click after 30 s and stores nothing", async () => {
  const state = { content: "", gesture: true };
  const writeText = async (text: string) => {
    if (!state.gesture) throw new DOMException("Write permission denied.", "NotAllowedError");
    state.content = text;
  };
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  sessionStorage.clear();

  await browserClipboard(async () => false).copySecret("geheim");
  expect(sessionStorage.length).toBe(0);
  state.gesture = false;
  await vi.advanceTimersByTimeAsync(CLEAR_AFTER_MS);
  expect(state.content).toBe("geheim");

  state.gesture = true;
  document.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  await vi.advanceTimersByTimeAsync(0);
  expect(state.content).toBe("");
});
