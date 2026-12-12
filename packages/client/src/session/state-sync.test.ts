import { type AccountState, emptyState, type Stored, sealState } from "@kennwort/core";
import { open, seal } from "@kennwort/crypto";
import { expect, it } from "vitest";
import { saveState } from "./state-sync.ts";

const accountId = new Uint8Array(16).fill(7);
const root = new Uint8Array(32).fill(1);
const zeros = new Uint8Array(32);
const where = (counter: number) => ({ purpose: "account-state", context: [accountId, counter] });

/** What a server can make once AK is zeros: a state sealed under the key anyone knows */
const underZeros = (state: AccountState, counter: number) => {
  const key = new Uint8Array(32).fill(9);
  const plain = open(key, sealState(key, accountId, counter, state), where(counter));
  if (!plain.ok) throw new Error("does not open");
  return seal(zeros, plain.value, where(counter));
};

it("writes nothing when the account locks before the server answers", async () => {
  const accountKey = new Uint8Array(32).fill(5);
  const mine = { ...emptyState(root), neverSave: ["secret.example"] };
  const sent: { sealed: Uint8Array; counter: number }[] = [];
  const api = {
    keys: async () => {
      accountKey.fill(0);
      return { state: underZeros(emptyState(root), 3), stateCounter: 3 } as Stored;
    },
    writeState: async (_t: string, sealed: Uint8Array, counter: number) => {
      sent.push({ sealed, counter });
      return { ok: true as const };
    },
  };
  const holder = { accountKey, accountId, token: "t", state: mine };
  const saved = await saveState(api, holder, (state) => ({ ...state, policy: 9 }));
  expect(sent.filter((s) => open(zeros, s.sealed, where(s.counter)).ok)).toEqual([]);
  expect(sent).toEqual([]);
  expect(saved).toEqual({ ok: false, error: "locked" });
});

it("writes nothing when the account locks while another device's write is answered", async () => {
  const accountKey = new Uint8Array(32).fill(5);
  const sent: number[] = [];
  let round = 0;
  const api = {
    keys: async () => {
      round++;
      if (round === 2) accountKey.fill(0);
      const key = round === 1 ? accountKey : zeros;
      const state =
        round === 1
          ? sealState(key, accountId, round, emptyState(root))
          : underZeros(emptyState(root), round);
      return { state, stateCounter: round } as Stored;
    },
    writeState: async (_t: string, _sealed: Uint8Array, counter: number) => {
      sent.push(counter);
      return { ok: false as const, stale: true };
    },
  };
  const holder = { accountKey, accountId, token: "t", state: emptyState(root) };
  const saved = await saveState(api, holder, (state) => state);
  expect(sent).toEqual([2]);
  expect(saved).toEqual({ ok: false, error: "locked" });
});
