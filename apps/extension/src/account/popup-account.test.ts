import { flush } from "solid-js";
import { describe, expect, it, vi } from "vitest";
import { STATE_ITEM } from "../disk-state.ts";
import { ALERT_ITEM, DEVICE_ITEM, KEYS_ITEM, type SessionArea } from "../session-keys.ts";
import { LOCK_ALARM } from "./auto-lock.ts";
import { accountServer, derive, fakeAlarms, memoryArea, PASSPHRASE } from "./popup.test-kit.ts";
import { createPopupAccount, type PopupAccountDeps } from "./popup-account.ts";
import type { DeviceRecord } from "./records.ts";

// K-402: unlocking in the popup with the web app's flow; keys only in chrome.storage.session
const SERVER = "https://kennwort.weber-haustechnik.test";

const setup = (overrides: Partial<PopupAccountDeps> = {}) => {
  const server = accountServer();
  const area = memoryArea();
  const disk = memoryArea();
  const alarms = fakeAlarms();
  let clock = 1_000_000;
  const apiFor = vi.fn((_device: DeviceRecord) => server.api);
  const deps: PopupAccountDeps = {
    area,
    disk,
    alarms: alarms.api,
    apiFor,
    derive,
    now: () => clock,
    schedule: () => 0,
    cancel: () => {},
    ...overrides,
  };
  const input = {
    server: SERVER,
    accountId: server.accountId,
    secretKey: server.secretKey,
    passphrase: PASSPHRASE,
  };
  return {
    server,
    area,
    disk,
    alarms,
    deps,
    input,
    apiFor,
    account: createPopupAccount(deps),
    /** The popup closes and opens again: a new account object over the same session area */
    reopen: () => createPopupAccount(deps),
    /** The browser closes and starts again: the session area is empty, the disk is as it was */
    restart: (kept: SessionArea = disk) => {
      const session = memoryArea();
      const account = createPopupAccount({ ...deps, area: session, disk: kept });
      return { account, session };
    },
    advance: (ms: number) => {
      clock += ms;
    },
  };
};

const stored = (area: { items: Map<string, unknown> }) => JSON.stringify([...area.items]);

describe("connecting and unlocking", () => {
  it("connects with server, account ID, Secret Key and passphrase and opens the account", async () => {
    const { account, input, apiFor } = setup();
    await account.restore();
    flush();
    expect(account.phase()).toBe("connect");
    expect(await account.connect(input)).toEqual({ ok: true });
    flush();
    expect(account.phase()).toBe("open");
    expect(account.opened()?.keyBlock.ed.secretKey).toHaveLength(32);
    expect(apiFor.mock.calls[0]?.[0]).toMatchObject({ server: SERVER });
  });

  it("puts AK, token and device into the session area only, never the passphrase", async () => {
    const { account, input, area, disk } = setup();
    await account.connect(input);
    expect([...area.items.keys()].sort()).toEqual([DEVICE_ITEM, KEYS_ITEM]);
    // On the disk: the account state only, sealed under AK (unlocked-store.ts, #189)
    expect([...disk.items.keys()]).toEqual([STATE_ITEM]);
    expect(Object.keys(disk.items.get(STATE_ITEM) as object).sort()).toEqual(["counter", "sealed"]);
    expect(stored(area)).not.toContain(PASSPHRASE);
    expect(stored(disk)).not.toContain(PASSPHRASE);
    const keys = area.items.get(KEYS_ITEM) as Record<string, number[]>;
    expect(Object.keys(keys).sort()).toEqual(["account-key", "token"]);
    expect(keys["account-key"]).toHaveLength(32);
  });

  it("closes the session area to content scripts before it stores a key", async () => {
    const base = memoryArea();
    const order: string[] = [];
    const area: SessionArea = {
      ...base,
      set: async (values) => {
        order.push("set");
        await base.set(values);
      },
      setAccessLevel: async () => void order.push("restrict"),
    };
    const { account, input } = setup({ area });
    await account.connect(input);
    expect(order[0]).toBe("restrict");
  });

  it("closes the disk area to content scripts as well, and keeps the state where it cannot", async () => {
    const order: string[] = [];
    const base = memoryArea();
    const disk: SessionArea = {
      ...base,
      set: async (values) => {
        order.push("set");
        await base.set(values);
      },
      setAccessLevel: async () => void order.push("restrict"),
    };
    const first = setup({ disk });
    await first.account.connect(first.input);
    expect(order).toEqual(["restrict", "set"]);
    // Firefox has no such call, and one that fails changes nothing: it is a ciphertext
    const failing = memoryArea();
    const made = setup({
      disk: { ...failing, setAccessLevel: async () => Promise.reject(new Error()) },
    });
    expect(await made.account.connect(made.input)).toEqual({ ok: true });
    expect([...failing.items.keys()]).toEqual([STATE_ITEM]);
  });

  it("stores nothing and stays locked when the area cannot be closed to content scripts", async () => {
    const base = memoryArea();
    const area: SessionArea = { ...base, setAccessLevel: async () => Promise.reject(new Error()) };
    const { account, input, disk } = setup({ area });
    expect(await account.connect(input)).toEqual({ ok: false, error: "storage-failed" });
    flush();
    expect(account.phase()).not.toBe("open");
    expect(base.items.size).toBe(0);
    expect(disk.items.size).toBe(0);
  });

  it("refuses a wrong passphrase, server or account and stores nothing", async () => {
    const { account, input, area, disk } = setup();
    expect(await account.connect({ ...input, passphrase: "falsch" })).toEqual({
      ok: false,
      error: "wrong-passphrase",
    });
    expect(await account.connect({ ...input, server: "http://kennwort.test" })).toEqual({
      ok: false,
      error: "insecure-server",
    });
    expect(await account.connect({ ...input, accountId: "kurz" })).toEqual({
      ok: false,
      error: "invalid-account",
    });
    expect(await account.connect({ ...input, secretKey: "A3-XXXX" })).toEqual({
      ok: false,
      error: "invalid-account",
    });
    expect(area.items.size).toBe(0);
    expect(disk.items.size).toBe(0);
  });

  it("says the server cannot be reached, with no offline copy to fall back on", async () => {
    const server = accountServer();
    const unreachable = {
      ...server.api,
      signIn: async () => ({ ok: false as const, error: "unreachable" as const }),
    };
    const { account, input, area } = setup({ apiFor: () => unreachable });
    expect(await account.connect(input)).toEqual({ ok: false, error: "unreachable" });
    expect(area.items.size).toBe(0);
  });

  it("sets the lock alarm to the lock time the account state remembers", async () => {
    const { account, input, alarms } = setup();
    await account.connect(input);
    expect(alarms.alarms.get(LOCK_ALARM)).toBe(1_000_000 + 10 * 60_000);
    flush();
    expect(account.lockMinutes()).toBe(10);
  });
});

describe("locking", () => {
  it("clears AK, the token and the alert list from the area and the memory, and keeps the device", async () => {
    const { account, input, area, disk, alarms } = setup();
    await account.connect(input);
    // K-405: the tags of the saved passwords go with the keys
    await area.set({ [ALERT_ITEM]: { salt: "00".repeat(16), records: [] } });
    const accountKey = account.opened()?.accountKey as Uint8Array;
    await account.lock();
    flush();
    expect(account.phase()).toBe("locked");
    expect(account.opened()).toBeUndefined();
    expect([...area.items.keys()]).toEqual([DEVICE_ITEM]);
    expect([...disk.items.keys()]).toEqual([STATE_ITEM]);
    expect(accountKey.every((byte) => byte === 0)).toBe(true);
    expect(alarms.alarms.has(LOCK_ALARM)).toBe(false);
  });

  it("unlocks again with the passphrase alone once the device is known", async () => {
    const { account, input } = setup();
    await account.connect(input);
    await account.lock();
    expect(await account.unlock("falsch")).toEqual({ ok: false, error: "wrong-passphrase" });
    expect(await account.unlock(PASSPHRASE)).toEqual({ ok: true });
  });

  it("locks by itself after the lock time while the popup is open", async () => {
    let run: (() => void) | undefined;
    let waited = 0;
    const { account, input, area } = setup({
      schedule: (next, ms) => {
        run = next;
        waited = ms;
        return 1;
      },
    });
    await account.connect(input);
    expect(waited).toBe(10 * 60_000);
    run?.();
    await vi.waitFor(() => expect(area.items.has(KEYS_ITEM)).toBe(false));
  });

  it("takes the company's lock time and counts it from then on", async () => {
    const { account, input, alarms, advance } = setup();
    await account.connect(input);
    advance(60_000);
    account.setLockAfter(2 * 60_000);
    flush();
    expect(account.lockMinutes()).toBe(2);
    expect(alarms.alarms.get(LOCK_ALARM)).toBe(1_000_000 + 60_000 + 2 * 60_000);
  });

  it("forgets the device for another account", async () => {
    const { account, input, area, disk } = setup();
    await account.connect(input);
    await account.forget();
    flush();
    expect(account.phase()).toBe("connect");
    expect(area.items.size).toBe(0);
    expect(disk.items.size).toBe(0);
  });
});

describe("opening the popup again", () => {
  it("is still unlocked while the lock alarm has not rung", async () => {
    const { account, input, reopen, advance } = setup();
    await account.connect(input);
    advance(5 * 60_000);
    const again = reopen();
    await again.restore();
    flush();
    expect(again.phase()).toBe("open");
    expect(again.opened()?.keyBlock.ed.secretKey).toEqual(account.opened()?.keyBlock.ed.secretKey);
  });

  it("is locked once the lock time ran out, and the keys are gone", async () => {
    const { account, input, reopen, advance, area } = setup();
    await account.connect(input);
    advance(10 * 60_000);
    const again = reopen();
    await again.restore();
    flush();
    expect(again.phase()).toBe("locked");
    expect(area.items.has(KEYS_ITEM)).toBe(false);
  });

  it("is locked when the alarm is gone (the service worker cleared the keys or the alarm)", async () => {
    const { account, input, reopen, alarms } = setup();
    await account.connect(input);
    alarms.alarms.clear();
    const again = reopen();
    await again.restore();
    flush();
    expect(again.phase()).toBe("locked");
  });

  it("is locked when the server no longer knows the token", async () => {
    const { account, input, reopen, server, area } = setup();
    await account.connect(input);
    server.expire();
    const again = reopen();
    await again.restore();
    flush();
    expect(again.phase()).toBe("locked");
    expect(area.items.has(KEYS_ITEM)).toBe(false);
  });

  it("keeps the account state it wrote when the server plays back an older one (review of K-402)", async () => {
    // The server takes the write but serves the account state it had before: a popup that opened
    // the state anew from the server alone would forget the policy, the logs and the versions this
    // device checked, as the web app does not while it stays unlocked
    const { account, input, reopen, server } = setup();
    await account.connect(input);
    const rollingBack = {
      keys: server.api.keys,
      writeState: async () => ({ ok: true as const }),
    };
    const written = await account.updateState(rollingBack, (state) => ({
      ...state,
      policy: 7,
      policyLock: 3,
    }));
    expect(written.ok).toBe(true);
    const again = reopen();
    await again.restore();
    flush();
    expect(again.phase()).toBe("open");
    expect(again.opened()?.state.policy).toBe(7);
    expect(again.opened()?.state.policyLock).toBe(3);
  });

  it("keeps that state over a lock and an unlock with the passphrase", async () => {
    const { account, input, server } = setup();
    await account.connect(input);
    await account.updateState(
      { keys: server.api.keys, writeState: async () => ({ ok: true as const }) },
      (state) => ({ ...state, policy: 4, policyLock: 5 }),
    );
    await account.lock();
    expect(await account.unlock(PASSPHRASE)).toEqual({ ok: true });
    flush();
    expect(account.opened()?.state.policy).toBe(4);
    expect(account.lockMinutes()).toBe(5);
  });

  it("asks to connect when the session area holds no device or a damaged one", async () => {
    const { reopen, area } = setup();
    area.items.set(DEVICE_ITEM, { server: [1, 2] });
    const again = reopen();
    await again.restore();
    flush();
    expect(again.phase()).toBe("connect");
  });
});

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
});

// K-403: the inline menu opens what the popup unlocked, but a page can focus a login field as
// often as it likes, so the menu never moves the lock time and never locks
describe("opening the account in the inline menu", () => {
  it("opens without setting or moving the lock alarm", async () => {
    const { account, input, deps, alarms, advance } = setup();
    await account.connect(input);
    const before = alarms.alarms.get(LOCK_ALARM);
    advance(5 * 60_000);
    const menu = createPopupAccount({ ...deps, movesLock: false });
    await menu.restore();
    flush();
    expect(menu.phase()).toBe("open");
    menu.touch();
    menu.setLockAfter(60 * 60_000);
    expect(alarms.alarms.get(LOCK_ALARM)).toBe(before);
  });

  it("shows locked without clearing anything when the account does not open", async () => {
    const { account, input, deps, area, server } = setup();
    await account.connect(input);
    server.expire();
    const menu = createPopupAccount({ ...deps, movesLock: false });
    const before = stored(area);
    await menu.restore();
    flush();
    expect(menu.phase()).toBe("locked");
    expect(stored(area)).toBe(before);
  });
});
