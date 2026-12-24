// #184: „Neuen Stand annehmen“ against the sealed account state two devices share, and the lock
import { type AccountState, type AuditSeen, emptyState } from "@kennwort/core";
import { describe, expect, it } from "vitest";
import type { Session } from "../session/session.ts";
import type { VaultStore } from "../vaults/vault-store.ts";
import { headAt, serverOf } from "./audit.test-kit.ts";
import { auditDeps } from "./audit-wiring.tsx";

const { events } = serverOf([{}, {}, {}, {}]).state;
const head = (length: number) => headAt(events, length);
const FORK: AuditSeen = { length: 3, hash: new Uint8Array(32), accepted: 0 };

/** The account as the state on the server stands; saving works like stateUpdater */
const account = (auditSeen: AuditSeen | undefined, reachable = true) => {
  const box: { state: AccountState } = {
    state: { ...emptyState(new Uint8Array(32)), auditSeen } as AccountState,
  };
  const accountKey = new Uint8Array(32).fill(7);
  const session = {
    opened: () => ({ state: box.state, accountKey }),
    updateState: async (_: unknown, change: (s: AccountState) => AccountState | undefined) => {
      if (!reachable) return { ok: false, error: "unreachable" };
      const next = change(box.state);
      if (!next) return { ok: false, error: "refused" };
      box.state = next;
      return { ok: true, value: next };
    },
  } as unknown as Session;
  const deps = auditDeps({ api: {} as never, session }, {} as VaultStore, () => true);
  return { deps, box, accountKey };
};

describe("the head in the account state", () => {
  it("is replaced by the one a person accepted, which then outlives the longer one", async () => {
    const seen = { ...head(4), accepted: 0 };
    const { deps, box } = account(seen);
    const accepted = { ...head(2), accepted: 1 };
    expect(await deps.accept(seen, head(2))).toEqual({ state: "accepted", seen: accepted });
    expect(box.state.auditSeen).toEqual(accepted);
    // A device that still held the old head remembers it once more
    deps.remember(seen);
    expect(box.state.auditSeen).toEqual(accepted);
  });

  it("stays when another device saved a different one meanwhile, and names that one", async () => {
    const { deps, box } = account(FORK);
    expect(await deps.accept({ ...head(3), accepted: 0 }, head(2))).toEqual({
      state: "changed",
      seen: FORK,
    });
    expect(box.state.auditSeen).toEqual(FORK);
    expect((await deps.accept(FORK, head(2))).state).toBe("accepted");
  });

  it("stays when the server cannot be reached", async () => {
    const seen = { ...head(4), accepted: 0 };
    const { deps, box } = account(seen, false);
    expect(await deps.accept(seen, head(2))).toEqual({ state: "failed" });
    expect(box.state.auditSeen).toEqual(seen);
  });

  it("attack: keeps a fork found once, however long the log a device remembers", async () => {
    const { deps, box } = account(FORK);
    deps.remember({ ...head(4), accepted: 0 });
    expect(box.state.auditSeen).toEqual(FORK);
  });
});

it("knows a lock by the key it overwrote, also after the account was opened again", () => {
  const { deps, accountKey } = account(undefined);
  const locked = deps.watchLock();
  expect(locked()).toBe(false);
  accountKey.fill(0);
  expect(locked()).toBe(true);
});
