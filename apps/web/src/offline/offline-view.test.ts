import { createRoot, flush } from "solid-js";
import { describe, expect, it, vi } from "vitest";
import type { Session } from "../session/session.ts";
import type { LocalCopy } from "./local-copy.ts";
import { createOfflineView } from "./offline-view.ts";

// Issue 199: the app says „Offline – nur lesen“ as soon as the browser loses its connection, not
// only after a request failed, so a form open at that moment locks saving before anyone tries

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

/** A copy whose server answered every request so far */
const answered = { reachable: () => true } as unknown as LocalCopy;

const view = (onLine: boolean, copy: LocalCopy | "none" = answered) => {
  const b = browser(onLine);
  const session = {
    opened: () => ({ token: "t" }),
    reconnect: vi.fn(async () => true),
  } as unknown as Session;
  const reload = vi.fn(async () => {});
  const made = createRoot((dispose) => ({
    dispose,
    ...createOfflineView(() => (copy === "none" ? undefined : copy), session, reload, b.host),
  }));
  flush();
  return { ...b, ...made, reload };
};

describe("createOfflineView", () => {
  it("is offline the moment the browser loses its connection, and online again with it", () => {
    const v = view(true);
    expect(v.offline()).toBe(false);
    expect(v.online("save")).toBe("save");
    v.fire("offline");
    expect(v.offline()).toBe(true);
    expect(v.online("save")).toBeUndefined();
    v.fire("online");
    expect(v.offline()).toBe(false);
    v.dispose();
  });

  it("starts offline in a browser that has no connection", () => {
    const v = view(false);
    expect(v.offline()).toBe(true);
    v.dispose();
  });

  it("stays as before without a copy: nothing to read from, so never „offline“", () => {
    const v = view(true, "none");
    v.fire("offline");
    expect(v.offline()).toBe(false);
    v.dispose();
  });

  it("stops listening with the frame", () => {
    const v = view(true);
    v.dispose();
    expect([...v.listeners.values()].every((set) => set.size === 0)).toBe(true);
  });
});
