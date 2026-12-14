import { createRoot, createSignal, flush } from "solid-js";
import { describe, expect, it, vi } from "vitest";
import type { Session } from "../session/session.ts";
import type { LocalCopy } from "./local-copy.ts";
import { createOfflineView } from "./offline-view.ts";

// Issue 199: the app says „Offline – nur lesen“ as soon as the browser loses its connection, not
// only after a save failed. The browser's word is a reason to ask the server, not the answer: a
// server on the same device still answers a browser that calls itself offline

const browser = (onLine: boolean) => {
  const listeners = new Map<string, Set<() => void>>();
  const host = {
    navigator: { onLine },
    addEventListener: (type: string, run: () => void) => {
      listeners.set(type, (listeners.get(type) ?? new Set()).add(run));
    },
    removeEventListener: (type: string, run: () => void) => void listeners.get(type)?.delete(run),
  };
  const fire = (type: "online" | "offline") => {
    host.navigator.onLine = type === "online";
    for (const run of listeners.get(type) ?? []) run();
    flush();
  };
  return { host, fire, listeners };
};

/** A copy whose server answers until `down`; a load then fails and marks it unreachable */
const view = (onLine: boolean, withCopy = true) => {
  const b = browser(onLine);
  const [reachable, setReachable] = createSignal(true);
  const server = { down: false };
  const copy = withCopy ? ({ reachable } as unknown as LocalCopy) : undefined;
  const session = {
    opened: () => ({ token: "t" }),
    reconnect: vi.fn(async () => true),
  } as unknown as Session;
  const reload = vi.fn(async () => {
    setReachable(!server.down);
  });
  const made = createRoot((dispose) => ({
    dispose,
    ...createOfflineView(() => copy, session, reload, b.host),
  }));
  flush();
  const settle = async () => {
    await Promise.resolve();
    flush();
  };
  return { ...b, ...made, reload, server, settle };
};

describe("createOfflineView", () => {
  it("asks the server the moment the browser loses its connection, and is offline when it fails", async () => {
    const v = view(true);
    expect(v.offline()).toBe(false);
    expect(v.online("save")).toBe("save");
    v.server.down = true;
    v.fire("offline");
    await v.settle();
    expect(v.reload).toHaveBeenCalledOnce();
    expect(v.offline()).toBe(true);
    expect(v.online("save")).toBeUndefined();
    v.server.down = false;
    v.fire("online");
    await vi.waitFor(() => expect(v.reload).toHaveBeenCalledTimes(2));
    flush();
    expect(v.offline()).toBe(false);
    v.dispose();
  });

  it("stays online when the server still answers a browser that calls itself offline", async () => {
    const v = view(true);
    v.fire("offline");
    await v.settle();
    expect(v.reload).toHaveBeenCalledOnce();
    expect(v.offline()).toBe(false);
    v.dispose();
  });

  it("asks nothing without a copy: there is nothing to read from", async () => {
    const v = view(true, false);
    v.fire("offline");
    await v.settle();
    expect(v.reload).not.toHaveBeenCalled();
    expect(v.offline()).toBe(false);
    v.dispose();
  });

  it("stops listening with the frame", () => {
    const v = view(true);
    v.dispose();
    expect([...v.listeners.values()].every((set) => set.size === 0)).toBe(true);
  });
});
