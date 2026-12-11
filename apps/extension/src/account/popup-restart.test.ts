import { openState } from "@kennwort/core";
import { flush } from "solid-js";
import { describe, expect, it } from "vitest";
import { STATE_ITEM } from "../disk-state.ts";
import { DEVICE_ITEM, KEYS_ITEM } from "../session-keys.ts";
import { memoryArea, PASSPHRASE, SERVER, popupSetup as setup, stored } from "./popup.test-kit.ts";
import { createPopupAccount } from "./popup-account.ts";

// #189: the session area is empty after a restart of the browser; what the device checked must not
// be, or the server could serve it an older account state then (E-07, E-13)
describe("after the browser was closed and started again", () => {
  /** Connected, with a policy version the server took, then the server rolled back and a restart */
  const restarted = async () => {
    const made = setup();
    await made.account.connect(made.input);
    const written = await made.account.updateState(made.server.api, (state) => ({
      ...state,
      policy: 7,
      policyLock: 3,
    }));
    expect(written.ok).toBe(true);
    const accountKey = Uint8Array.from(made.account.opened()?.accountKey ?? []);
    await made.account.lock();
    made.server.rollBack();
    return { ...made, accountKey };
  };

  it("asks for the account again: neither the device nor a key outlived the session area", async () => {
    const { restart } = await restarted();
    const { account } = restart();
    await account.restore();
    flush();
    expect(account.phase()).toBe("connect");
  });

  it("refuses the older account state of a malicious server", async () => {
    const { restart, input, disk } = await restarted();
    const { account } = restart();
    await account.restore();
    expect(await account.connect(input)).toEqual({ ok: true });
    flush();
    // The server serves counter 0 again, without the policy this device checked
    expect(account.opened()?.state.policy).toBe(7);
    expect(account.opened()?.state.policyLock).toBe(3);
    expect(account.lockMinutes()).toBe(3);
    const kept = disk.items.get(STATE_ITEM) as { counter: number[] };
    expect(new TextDecoder().decode(Uint8Array.from(kept.counter))).toBe("1");
  });

  it("keeps on the disk only the sealed state: no key, token, account ID or Secret Key", async () => {
    const { restart, input, disk, server, accountKey } = await restarted();
    const { account, session } = restart();
    await account.connect(input);
    const opened = account.opened();
    if (!opened) throw new Error("not open");
    expect([...disk.items.keys()]).toEqual([STATE_ITEM]);
    expect(Object.keys(disk.items.get(STATE_ITEM) as object).sort()).toEqual(["counter", "sealed"]);
    const onDisk = stored(disk);
    const bytesOf = (secret: Uint8Array) => JSON.stringify(Array.from(secret)).slice(1, -1);
    for (const secret of [
      accountKey,
      opened.accountId,
      server.secretKeyBytes,
      opened.keyBlock.ed.secretKey,
      opened.keyBlock.xwing.secretKey,
      new TextEncoder().encode(opened.token),
    ])
      expect(onDisk).not.toContain(bytesOf(secret));
    for (const text of [PASSPHRASE, opened.token, server.accountId, server.secretKey, SERVER])
      expect(onDisk).not.toContain(text);
    // The unlocked keys and the device are where they were: in the session area only
    expect([...session.items.keys()].sort()).toEqual([DEVICE_ITEM, KEYS_ITEM]);
  });

  // Decision on #189: the whole sealed account state may be on the disk (an owner's root key and
  // the ways into further companies are in it), so nothing there may open without AK
  it("opens the kept state only with AK, for this account and under its counter", async () => {
    const { restart, input, disk } = await restarted();
    const { account } = restart();
    await account.connect(input);
    const opened = account.opened();
    if (!opened) throw new Error("not open");
    const kept = disk.items.get(STATE_ITEM) as { counter: number[]; sealed: number[] };
    const counter = Number(new TextDecoder().decode(Uint8Array.from(kept.counter)));
    const sealed = Uint8Array.from(kept.sealed);
    const { accountKey, accountId } = opened;
    expect(counter).toBe(1);
    const mine = openState(accountKey, accountId, counter, sealed);
    expect(mine.ok && mine.value.policy).toBe(7);
    const otherKey = accountKey.map((byte) => byte ^ 1);
    const otherAccount = accountId.map((byte) => byte ^ 1);
    expect(openState(otherKey, accountId, counter, sealed).ok).toBe(false);
    expect(openState(accountKey, otherAccount, counter, sealed).ok).toBe(false);
    expect(openState(accountKey, accountId, counter + 1, sealed).ok).toBe(false);
    expect(openState(accountKey, accountId, 0, sealed).ok).toBe(false);
    // Nothing of the state stands next to the ciphertext in plain text
    const plain = new TextDecoder().decode(sealed);
    for (const field of ["rootFingerprint", "policy", "linked", "neverSave"])
      expect(plain).not.toContain(field);
  });

  it('removes the kept state from the disk with the account ("Anderes Konto")', async () => {
    const { restart, input, disk } = await restarted();
    const { account, session } = restart();
    await account.connect(input);
    expect(disk.items.has(STATE_ITEM)).toBe(true);
    await account.forget();
    expect(disk.items.size).toBe(0);
    expect(session.items.size).toBe(0);
  });

  // What the kept state cannot do, written down as tests so the limit is not forgotten
  // (docs/sicherheitsdesign.md, P-03): with the disk emptied or set back as well, the extension is
  // a new device, and loses what is younger than the state the server serves
  it("is thrown back when the kept state was deleted as well", async () => {
    const { restart, input } = await restarted();
    const { account } = restart(memoryArea());
    expect(await account.connect(input)).toEqual({ ok: true });
    flush();
    expect(account.opened()?.state.policy).toBe(0);
  });

  it("is thrown back when the disk was set back to an older kept state as well", async () => {
    const made = setup();
    await made.account.connect(made.input);
    const older = memoryArea();
    older.items.set(STATE_ITEM, structuredClone(made.disk.items.get(STATE_ITEM)));
    await made.account.updateState(made.server.api, (state) => ({ ...state, policy: 7 }));
    made.server.rollBack();
    const { account } = made.restart(older);
    expect(await account.connect(made.input)).toEqual({ ok: true });
    flush();
    expect(account.opened()?.state.policy).toBe(0);
  });

  it("replaces a kept state that does not open, as one of another account does not", async () => {
    const { restart, input } = await restarted();
    const damaged = memoryArea();
    damaged.items.set(STATE_ITEM, { counter: [49], sealed: [1, 2, 3] });
    const { account } = restart(damaged);
    expect(await account.connect(input)).toEqual({ ok: true });
    const kept = damaged.items.get(STATE_ITEM) as { sealed: number[] };
    expect(kept.sealed.length).toBeGreaterThan(3);
  });

  it("opens without a disk, with nothing kept", async () => {
    const { deps, input } = setup();
    const account = createPopupAccount({ ...deps, area: memoryArea(), disk: undefined });
    expect(await account.connect(input)).toEqual({ ok: true });
  });

  // Review of #189: the kept state has one place. Without the disk area, or with one that takes
  // no write, it is kept nowhere, not in the session area next to the keys
  it("keeps the state in no other store when the disk area is missing or refuses the write", async () => {
    const { deps, input, server } = setup();
    const session = memoryArea();
    const account = createPopupAccount({ ...deps, area: session, disk: undefined });
    expect(await account.connect(input)).toEqual({ ok: true });
    const written = await account.updateState(server.api, (state) => ({ ...state, policy: 7 }));
    expect(written.ok).toBe(true);
    expect([...session.items.keys()].sort()).toEqual([DEVICE_ITEM, KEYS_ITEM]);

    const full = memoryArea();
    const disk = { ...full, set: async () => Promise.reject(new Error("QUOTA_BYTES")) };
    const other = memoryArea();
    const refused = createPopupAccount({ ...deps, area: other, disk });
    expect(await refused.connect(input)).toEqual({ ok: true });
    expect([...other.items.keys()].sort()).toEqual([DEVICE_ITEM, KEYS_ITEM]);
    expect(full.items.size).toBe(0);
  });
});
