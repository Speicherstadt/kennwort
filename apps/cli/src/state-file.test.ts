import { mkdtempSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Opened, stateUpdater } from "@kennwort/client/session/open-account.ts";
import { emptyState, encodeBytes, openState, type Stored, sealState } from "@kennwort/core";
import { beforeEach, describe, expect, it } from "vitest";
import { keeperFor, type StateKeeper, stateKeeper } from "./state-file.ts";

let path: string;
beforeEach(() => {
  path = join(mkdtempSync(join(tmpdir(), "kennwort-cli-")), "kennwort", "state.json");
});

const kept = { counter: 7, sealed: new Uint8Array([1, 2, 3, 250]) };

describe("the account state this machine kept", () => {
  it("is written for the owner only and read back", () => {
    const keeper = stateKeeper(path);
    expect(keeper.keep(kept)).toBe(true);
    expect(statSync(path).mode & 0o777).toBe(0o600);
    expect(keeper.read()).toEqual(kept);
    expect(JSON.parse(readFileSync(path, "utf8"))).toEqual({
      version: 1,
      counter: 7,
      sealed: encodeBytes(kept.sealed),
    });
  });

  it("is nothing when there is none or it is damaged; the next write replaces it", () => {
    const keeper = stateKeeper(path);
    expect(keeper.read()).toBeUndefined();
    keeper.keep(kept);
    for (const text of [
      "nonsense",
      "{}",
      JSON.stringify({ version: 1, counter: -1, sealed: "AQ" }),
    ]) {
      writeFileSync(path, text, { mode: 0o600 });
      expect(keeper.read()).toBeUndefined();
    }
  });
});

// Two commands at the same time keep one account state: what one writes must not take back what
// the other saw first, even when the server serves both the same older state (E-07, E-13)
describe("the account state of two commands", () => {
  const accountKey = new Uint8Array(32).fill(5);
  const accountId = new Uint8Array(16).fill(7);
  const root = new Uint8Array(32).fill(1);
  const base = emptyState(root);
  const served = { state: sealState(accountKey, accountId, 0, base), stateCounter: 0 } as Stored;
  const api = { keys: async () => served, writeState: async () => ({ ok: true as const }) };
  const command = (keeper: StateKeeper) => {
    let opened = {
      accountKey,
      accountId,
      token: "t",
      state: base,
      keyBlock: { rootFingerprint: root },
    };
    return stateUpdater(
      () => opened as unknown as Opened,
      (value) => {
        opened = value as unknown as typeof opened;
      },
      keeperFor(keeper),
    );
  };

  it("merges the write of one with what the other kept meanwhile", async () => {
    const keeper = stateKeeper(path);
    await command(keeper)(api, (state) => ({ ...state, policy: 9 }));
    await command(keeper)(api, (state) => ({ ...state, neverSave: ["a.test"] }));
    const kept = keeper.read();
    const state = kept && openState(accountKey, accountId, kept.counter, kept.sealed);
    expect(state?.ok && state.value.policy).toBe(9);
    expect(state?.ok && state.value.neverSave).toEqual(["a.test"]);
  });
});
