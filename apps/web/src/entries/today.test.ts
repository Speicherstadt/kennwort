import { createRoot, flush } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createToday } from "./today.ts";

// #193: the device counts the days to an expiry from its own calendar day, also while the app
// stays open over midnight; the clock is set here
afterEach(() => vi.useRealTimers());

describe("createToday", () => {
  it("is the device's calendar day and moves on at midnight", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 11, 23, 58));
    createRoot((dispose) => {
      const today = createToday();
      flush();
      expect(today()).toBe("2026-12-11");
      vi.advanceTimersByTime(60_000);
      flush();
      expect(today()).toBe("2026-12-11");
      vi.advanceTimersByTime(2 * 60_000);
      flush();
      expect(today()).toBe("2026-12-12");
      dispose();
      // Disposed with its owner: no timer keeps running
      expect(vi.getTimerCount()).toBe(0);
    });
  });
});
