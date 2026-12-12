import { emptyState, openState, sealState } from "@kennwort/core";
import { describe, expect, it } from "vitest";
import { keptWith, mergedState, withKeptState } from "./kept-state.ts";

const accountKey = new Uint8Array(32).fill(5);
const accountId = new Uint8Array(16).fill(7);
const root = new Uint8Array(32).fill(1);
const base = emptyState(root);
const opened = { accountKey, accountId, state: base };

describe("the account state a device kept", () => {
  it("merges the higher of each into the served one", () => {
    expect(mergedState({ ...base, policy: 4 }, { ...base, policy: 2 }).policy).toBe(4);
    expect(mergedState({ ...base, policy: 1 }, { ...base, policy: 3 }).policy).toBe(3);
  });

  it("keeps its own when the served one does not merge (another root)", () => {
    const mine = { ...base, policy: 4 };
    expect(mergedState(mine, emptyState(new Uint8Array(32).fill(2)))).toBe(mine);
  });

  it("is merged into what the server serves, and sealed again under the higher counter", () => {
    const kept = {
      counter: 9,
      sealed: sealState(accountKey, accountId, 9, { ...base, policy: 5 }),
    };
    const result = withKeptState({ ...opened, state: { ...base, policy: 2 } }, kept, 3);
    expect(result.state.policy).toBe(5);
    expect(result.kept.counter).toBe(9);
    const reopened = openState(accountKey, accountId, 9, result.kept.sealed);
    expect(reopened.ok && reopened.value.policy).toBe(5);
  });

  it("takes the served counter when it is higher than the kept one", () => {
    const kept = { counter: 1, sealed: sealState(accountKey, accountId, 1, base) };
    expect(withKeptState(opened, kept, 6).kept.counter).toBe(6);
  });

  it("ignores a kept state of another account or a damaged one, and keeps the served one", () => {
    const other = new Uint8Array(16).fill(8);
    const foreign = { counter: 2, sealed: sealState(accountKey, other, 2, { ...base, policy: 9 }) };
    const served = { ...opened, state: { ...base, policy: 1 } };
    const result = withKeptState(served, foreign, 2);
    expect(result.state.policy).toBe(1);
    const reopened = openState(accountKey, accountId, 2, result.kept.sealed);
    expect(reopened.ok && reopened.value.policy).toBe(1);
    expect(withKeptState(served, undefined, 0).state.policy).toBe(1);
  });
});

describe("a state just written, kept", () => {
  const sealed = (counter: number, state: typeof base) =>
    sealState(accountKey, accountId, counter, state);
  const opens = (kept: { counter: number; sealed: Uint8Array }) => {
    const state = openState(accountKey, accountId, kept.counter, kept.sealed);
    return state.ok ? state.value : undefined;
  };

  it("is merged with the one kept meanwhile, under the higher counter", () => {
    const known = { counter: 4, sealed: sealed(4, { ...base, policy: 9 }) };
    const written = { counter: 3, sealed: sealed(3, { ...base, neverSave: ["a.test"] }) };
    const kept = keptWith(opened, known, written);
    expect(kept.counter).toBe(4);
    expect(opens(kept)?.policy).toBe(9);
    expect(opens(kept)?.neverSave).toEqual(["a.test"]);
  });

  it("is kept as it is when there is none kept", () => {
    const written = { counter: 3, sealed: sealed(3, base) };
    expect(keptWith(opened, undefined, written)).toBe(written);
  });

  // Whatever was sealed after the lock is sealed under the overwritten key, zeros anyone knows
  it("is not kept once AK is overwritten, even if it opens with the overwritten key", () => {
    const locked = { accountKey: new Uint8Array(32), accountId };
    const written = { counter: 5, sealed: sealState(locked.accountKey, accountId, 5, base) };
    const known = { counter: 4, sealed: sealed(4, { ...base, policy: 9 }) };
    expect(keptWith(locked, known, written)).toBe(known);
    expect(keptWith(locked, undefined, written)).toBeUndefined();
    expect(withKeptState({ ...locked, state: base }, known, 5).kept).toBeUndefined();
  });

  // Locking overwrites AK (P-03): a write the server answers only after that cannot be merged, and
  // the kept state may hold what this write never saw
  it("leaves the kept one when the account was locked meanwhile", () => {
    const known = { counter: 4, sealed: sealed(4, { ...base, policy: 9 }) };
    const written = { counter: 5, sealed: sealed(5, { ...base, neverSave: ["a.test"] }) };
    const locked = { accountKey: new Uint8Array(32), accountId };
    expect(keptWith(locked, known, written)).toBe(known);
  });
});
