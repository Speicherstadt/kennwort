import type { Refused } from "@kennwort/core";
import { createRoot, createSignal, flush } from "solid-js";
import { describe, expect, it, vi } from "vitest";
import { reloadForNewerLog } from "./newer-log.ts";

const refusal = (entry: number, version: number, error: Refused["error"]): Refused => ({
  entryId: new Uint8Array(16).fill(entry),
  version,
  error,
});

describe("a version under a log entry this device has not loaded (P-09)", () => {
  it("loads the vaults anew once for each such version, and for no other refusal", () => {
    const [refused, setRefused] = createSignal<Refused[]>([]);
    const reload = vi.fn();
    const dispose = createRoot((end) => {
      reloadForNewerLog(refused, reload);
      return end;
    });
    const refuse = (...list: Refused[]) => {
      setRefused(list);
      flush();
    };
    refuse(refusal(1, 1, "not-editor"), refusal(1, 1, "bad-signature"));
    expect(reload).not.toHaveBeenCalled();
    refuse(refusal(1, 2, "newer-log"), refusal(2, 1, "newer-log"));
    expect(reload).toHaveBeenCalledTimes(1);
    // Still refused after the reload: a log state nobody has must not make the app load for ever
    refuse(refusal(2, 1, "newer-log"));
    expect(reload).toHaveBeenCalledTimes(1);
    refuse(refusal(1, 3, "newer-log"));
    expect(reload).toHaveBeenCalledTimes(2);
    dispose();
  });
});
