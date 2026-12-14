// Issue #185 on the wire: the real server behind a fetch that lies. After Jonas changed his
// passphrase, the server plays the replaced box of AK back, so that the old passphrase, which
// someone watched him type, would open the account again. The checks of packages/core that every
// client runs on the answer must notice it (E-07, E-13).
import { afterAll, describe, expect, it } from "bun:test";
import {
  encodeBytes,
  isRetiredBox,
  mergeStates,
  type Stored,
  StoredWire,
  signInWithPassphrase,
  unlockWithPassphrase,
} from "@kennwort/core";
import { lyingFetch, type Rewrite } from "@kennwort/core/adversary";
import { quick } from "../testing/owner-with-keys.ts";
import { changeOf, NEW, OLD, owner, putChange, storedOf } from "../testing/passphrase-setup.ts";

const o = await owner();
const { accountId, secretKey, accountKey } = o.owner;
/** What the server held before the change: a malicious one keeps it */
const old = await storedOf(o, o.token);
const made = await changeOf(o);
expect((await putChange(o, made.upload)).status).toBe(200);

const server = Bun.serve({
  port: 0,
  fetch: (request) => o.setup.app.fetch(request, { address: "192.0.2.1" }),
});
afterAll(() => server.stop(true));
type Wire = Record<string, unknown>;
/** The account's ciphertexts as a device gets them from the lying server */
const keys = async (rewrite: Rewrite): Promise<Stored> =>
  StoredWire.parse(
    await (
      await lyingFetch(fetch, rewrite)(`http://localhost:${server.port}/api/account/keys`, {
        headers: { authorization: `Bearer ${o.token}` },
      })
    ).json(),
  );
const oldUnlock = (body: Wire) => ({
  ...(body.unlock as Wire),
  passphrase: encodeBytes(old.unlock.passphrase),
});

describe("the replaced box of AK played back after a passphrase change", () => {
  it("the honest server denies the old passphrase and serves the new box", async () => {
    expect(await signInWithPassphrase(o.post, accountId, OLD, secretKey, quick)).toEqual({
      ok: false,
      error: "denied",
    });
    const served = await keys((_url, _method, body) => body);
    const unlocked = unlockWithPassphrase(served, NEW, secretKey, quick);
    expect(unlocked.ok && unlocked.value.accountKey).toEqual(accountKey);
    expect(unlockWithPassphrase(served, OLD, secretKey, quick)).toEqual({
      ok: false,
      error: "wrong-key",
    });
  });

  it("old box and old salt under the current account state: rolled back, stays locked", async () => {
    const lied = await keys((_url, _method, body) => ({
      ...(body as Wire),
      accountSalt: encodeBytes(old.accountSalt),
      unlock: oldUnlock(body as Wire),
    }));
    expect(lied.stateCounter).toBe(1);
    expect(unlockWithPassphrase(lied, OLD, secretKey, quick)).toEqual({
      ok: false,
      error: "rolled-back",
    });
    // Not even the new passphrase opens the old box
    expect(unlockWithPassphrase(lied, NEW, secretKey, quick).ok).toBe(false);
  });

  it("the whole old answer, state and counter too: the state a device kept still names the box", async () => {
    const lied = await keys((_url, _method, body) => ({
      ...(body as Wire),
      accountSalt: encodeBytes(old.accountSalt),
      unlock: oldUnlock(body as Wire),
      state: encodeBytes(old.state),
      stateCounter: old.stateCounter,
    }));
    expect(lied).toEqual(old);
    // On its own the old answer is what it was before the change, and opens
    const unlocked = unlockWithPassphrase(lied, OLD, secretKey, quick);
    if (!unlocked.ok) throw new Error(unlocked.error);
    expect(isRetiredBox(unlocked.value.state, lied.unlock.passphrase)).toBe(false);
    // Every device merges the state it kept into the served one (P-03): the device that changed
    // the passphrase, and each one that unlocked since, kept the state that names the old box
    const merged = mergeStates(made.state, unlocked.value.state);
    expect(merged.ok && isRetiredBox(merged.value, lied.unlock.passphrase)).toBe(true);
  });

  it("an old account state alone, under the new box: the new passphrase opens, nothing is lost for good", async () => {
    const lied = await keys((_url, _method, body) => ({
      ...(body as Wire),
      state: encodeBytes(old.state),
      stateCounter: old.stateCounter,
    }));
    const unlocked = unlockWithPassphrase(lied, NEW, secretKey, quick);
    if (!unlocked.ok) throw new Error(unlocked.error);
    const merged = mergeStates(made.state, unlocked.value.state);
    expect(merged.ok && merged.value.retiredUnlock).toEqual(made.state.retiredUnlock);
    expect(merged.ok && isRetiredBox(merged.value, lied.unlock.passphrase)).toBe(false);
  });
});
