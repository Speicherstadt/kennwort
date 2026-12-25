// P-12: the server may take the new keys while its answer never comes. The new Secret Key waits on
// the device from before the request; the next unlock shows which one counts
import { renewKeys } from "@kennwort/client/account/renewal.ts";
import { type AccountUpload, encodeBytes } from "@kennwort/core";
import { flush } from "solid-js";
import { describe, expect, it } from "vitest";
import { readDevice } from "./device.ts";
import { type Device, device, OTHER, unlocksAgain } from "./renewed.test-kit.ts";
import { derive, PASSPHRASE } from "./session.test-kit.ts";
import { GIVE_BACK_MS, UNDER_WAY_MS, waitingFor } from "./waiting-key.ts";

const WAITING = "kennwort-device-waiting";
type Lost = "answer" | "request";

/** A renewal whose connection breaks: on the way there, or only on the way back */
const breaks = async (d: Device, lost: Lost, session = d.session) => {
  const from = session.opened();
  const secretKey = session.device()?.secretKey;
  if (!from || !secretKey) throw new Error("locked");
  const net = { down: false };
  const server = {
    ...d.base,
    keys: async (token: string) => (net.down ? undefined : d.base.keys(token)),
    auditAction: async () => true,
    rekey: async (...a: Parameters<typeof d.base.rekey>) => {
      if (lost === "answer") await d.base.rekey(...a);
      net.down = true;
      return "unreachable" as const;
    },
  };
  const waits = session.renewal(from.accountId, secretKey, derive);
  const input = { passphrase: PASSPHRASE, secretKey, rings: [], ...waits, me: undefined };
  const renewed = await renewKeys(server, from, input);
  session.lock();
  flush();
  return { renewed, old: secretKey };
};
const unlock = async (d: Device, passphrase = PASSPHRASE, session = d.session) => {
  const result = await session.unlock(passphrase);
  await d.settled();
  return result.ok || result.error;
};
const keyOf = (d: Device) => readDevice(d.storage)?.secretKey;
const cut = (d: Device, session = d.session) => session.cutShort.of(d.id, "kit") !== undefined;

describe("a renewal without an answer", () => {
  it.each([
    ["the same page", false],
    ["the page loaded anew", true],
  ])("the server took the new keys: %s unlocks with the passphrase", async (_, reloaded) => {
    const d = await device();
    const { renewed, old } = await breaks(d, "answer");
    expect(renewed).toEqual({ ok: false, error: "unclear" });
    const session = reloaded ? d.tab() : d.session;
    expect(await unlock(d, PASSPHRASE, session)).toBe(true);
    expect(keyOf(d)).not.toEqual(old);
    expect(d.storage.getItem(WAITING)).toBeNull();
    // The page that renews keys asks for one more renewal: this kit was never shown
    expect(cut(d, session)).toBe(true);
    const key = session.opened()?.keyBlock.ed.publicKey as Uint8Array;
    session.lock();
    await unlocksAgain({ ...d, session }, key);
  });

  it("the server never had them: the old Secret Key stays, the new one goes", async () => {
    const d = await device();
    const { renewed, old } = await breaks(d, "request");
    expect(renewed).toEqual({ ok: false, error: "unclear" });
    expect(await unlock(d)).toBe(true);
    expect(keyOf(d)).toEqual(old);
    expect(cut(d)).toBe(true);
    // One just sent might still arrive; later it is over
    expect(waitingFor(d.storage, d.id)).toHaveLength(1);
    d.session.lock();
    d.clock.now += UNDER_WAY_MS;
    expect(await unlock(d)).toBe(true);
    expect(d.storage.getItem(WAITING)).toBeNull();
    expect(keyOf(d)).toEqual(old);
  });

  it("the offline copy shows nothing about the server: both stay", async () => {
    const d = await device();
    await breaks(d, "answer");
    d.clock.now += UNDER_WAY_MS;
    d.net.down = true;
    expect(await unlock(d)).toBe(true);
    expect(waitingFor(d.storage, d.id)).toHaveLength(1);
    d.session.lock();
    d.net.down = false;
    expect(await unlock(d)).toBe(true);
    expect(d.storage.getItem(WAITING)).toBeNull();
  });

  it("a wrong passphrase decides nothing and is tried only once at the server", async () => {
    const d = await device();
    const { old } = await breaks(d, "answer");
    d.clock.now += UNDER_WAY_MS;
    expect(await unlock(d, "Vertippt")).toBe("wrong-passphrase");
    expect(keyOf(d)).toEqual(old);
    expect(waitingFor(d.storage, d.id)).toHaveLength(1);
    expect(await unlock(d)).toBe(true);
  });

  it("attack: a server that names a salt of its own gets no key to count", async () => {
    const d = await device();
    const { old } = await breaks(d, "answer");
    d.clock.now += UNDER_WAY_MS;
    const signIn = d.net.signIn;
    d.net.signIn = async (id, passphrase, key, made = derive) => {
      made(passphrase, new Uint8Array(16).fill(9), key, id);
      return { ok: false, error: "denied" };
    };
    expect(await unlock(d)).toBe("wrong-passphrase");
    expect(keyOf(d)).toEqual(old);
    expect(waitingFor(d.storage, d.id)).toHaveLength(1);
    d.net.signIn = signIn;
    expect(await unlock(d)).toBe(true);
  });

  it.each<[Lost, Lost]>([
    ["request", "request"],
    ["request", "answer"],
    ["answer", "request"],
  ])("twice in a row, first the %s lost, then the %s", async (first, second) => {
    const d = await device();
    await breaks(d, first);
    expect(await unlock(d)).toBe(true);
    await breaks(d, second);
    expect(await unlock(d)).toBe(true);
    d.session.lock();
    d.clock.now += UNDER_WAY_MS;
    expect(await unlock(d)).toBe(true);
    expect(d.storage.getItem(WAITING)).toBeNull();
  });

  it("again without unlocking: the server has the first new keys, nothing more is sent", async () => {
    const d = await device();
    const from = d.session.opened();
    const secretKey = d.session.device()?.secretKey;
    if (!from || !secretKey) throw new Error("locked");
    const upload = async (answer: "unreachable" | "ok") => {
      const waits = d.session.renewal(from.accountId, secretKey, derive);
      const input = { passphrase: PASSPHRASE, secretKey, rings: [], ...waits, me: undefined };
      const sent: unknown[] = [];
      const server = {
        ...d.base,
        // The first check after the lost answer fails as well
        keys: async (t: string) => (sent.length > 0 ? undefined : d.base.keys(t)),
        auditAction: async () => true,
        rekey: async (...a: Parameters<typeof d.base.rekey>) => {
          sent.push(a);
          await d.base.rekey(...a);
          return answer;
        },
      };
      return { result: await renewKeys(server, from, input), sent };
    };
    await upload("unreachable");
    const again = await upload("ok");
    expect(again).toEqual({ result: { ok: false, error: "unclear" }, sent: [] });
    d.session.lock();
    expect(await unlock(d)).toBe(true);
  });

  it("the old Recovery Key in between: it opens, so the old keys count", async () => {
    const d = await device();
    const { old } = await breaks(d, "request");
    const result = await d.session.recover(d.made.recoveryKey, OTHER);
    expect(result.ok && result.value.secretKey).toEqual(old);
    await d.settled();
    expect(d.storage.getItem(WAITING)).toBeNull();
    d.session.lock();
    expect(await unlock(d, OTHER)).toBe(true);
  });

  it("attack: the old Recovery Key after the server took the new keys changes nothing", async () => {
    const d = await device();
    await breaks(d, "answer");
    expect((await d.session.recover(d.made.recoveryKey, OTHER)).ok).toBe(false);
    expect(await unlock(d)).toBe(true);
  });

  it("nonsense in the storage counts as none waiting", async () => {
    const d = await device();
    d.session.lock();
    for (const text of ["{", "3", "[null, 3, {}]", '[{"accountId":"x","at":1}]']) {
      d.storage.setItem(WAITING, text);
      expect(await unlock(d, PASSPHRASE, d.tab())).toBe(true);
    }
  });
});

describe("a storage that takes nothing more", () => {
  it.each([
    ["throws", true],
    ["drops it silently", false],
  ])("%s: the new Secret Key is not kept, the old one stays", async (_, throws) => {
    const d = await device();
    const from = d.session.opened();
    const old = keyOf(d);
    if (!from || !old) throw new Error("locked");
    const { setItem } = d.storage;
    d.storage.setItem = () => {
      if (throws) throw new Error("full");
    };
    const made = { secretKey: new Uint8Array(16).fill(1), accountSalt: new Uint8Array(16).fill(2) };
    expect(d.session.renewal(from.accountId, old).keep(made)).toBe(false);
    d.storage.setItem = setItem;
    expect(d.storage.getItem(WAITING)).toBeNull();
    expect(keyOf(d)).toEqual(old);
  });

  it("full once the server took the new keys: the new one waits until the storage takes it", async () => {
    const d = await device();
    const { setItem } = d.storage;
    const full = () => {
      throw new Error("full");
    };
    const { newSecretKey } = await d.renew(() => {
      d.session.lock();
      d.storage.setItem = full;
    });
    d.storage.setItem = setItem;
    expect(await unlock(d)).toBe(true);
    expect(keyOf(d)).toEqual(newSecretKey);
    expect(d.storage.getItem(WAITING)).toBeNull();
  });
});

describe("another account on the device while a new Secret Key waits", () => {
  const otherOpen = async (lost?: Lost) => {
    const d = await device();
    const other: { secretKey: Uint8Array; id: string } = { secretKey: new Uint8Array(), id: "" };
    const setUp = async () => {
      d.session.lock();
      const made = await d.session.setUp("richtiger-code", OTHER);
      if (!made.ok) throw new Error(made.error);
      other.secretKey = made.value.secretKey;
      other.id = encodeBytes((d.uploads[1] as AccountUpload).accountId);
      await d.settled();
    };
    if (lost) {
      await breaks(d, lost);
      await setUp();
      return { d, other };
    }
    const { newSecretKey } = await d.renew(setUp);
    return { d, other, newSecretKey };
  };

  it("signing out the other one keeps the renewed Secret Key", async () => {
    const { d, newSecretKey } = await otherOpen();
    d.session.forget();
    flush();
    expect(d.session.device()).toEqual({ accountId: d.id, secretKey: newSecretKey });
    expect(keyOf(d)).toEqual(newSecretKey);
    expect(await unlock(d)).toBe(true);
    expect(cut(d)).toBe(true);
  });

  it("unlocking the other one with its own kit keeps it too, also when the page loads anew", async () => {
    const { d, other, newSecretKey } = await otherOpen();
    d.session.lock();
    flush();
    expect((await d.session.unlock(OTHER, other.secretKey, other.id)).ok).toBe(true);
    await d.settled();
    expect(d.session.device()?.accountId).toBe(other.id);
    const reloaded = d.tab();
    expect(reloaded.device()).toEqual({ accountId: d.id, secretKey: newSecretKey });
    expect(await unlock(d, PASSPHRASE, reloaded)).toBe(true);
  });

  it.each<Lost>(["answer", "request"])("also when the %s was lost before", async (lost) => {
    const { d } = await otherOpen(lost);
    d.session.lock();
    flush();
    expect(d.session.device()?.accountId).toBe(d.id);
    expect(await unlock(d)).toBe(true);
  });

  it("does not wait for ever: after 30 days the lock screen is the other one's", async () => {
    const { d, other } = await otherOpen();
    d.clock.now += GIVE_BACK_MS;
    d.session.lock();
    flush();
    expect(d.session.device()?.accountId).toBe(other.id);
    expect(d.storage.getItem(WAITING)).toBeNull();
  });
});

describe("other ways in after a renewal", () => {
  it("a second tab open since before unlocks with the passphrase", async () => {
    const d = await device();
    const tab = d.tab();
    const { newSecretKey } = await d.renew(() => d.session.lock());
    expect(await unlock(d, PASSPHRASE, tab)).toBe(true);
    expect(keyOf(d)).toEqual(newSecretKey);
  });

  /** Unlocking with the passkey fetched the old boxes; its answer reaches the page only later */
  const slowPasskey = async () => {
    const d = await device();
    const passkey = { accountId: d.id, credentialId: "AAAA", salt: "AAAA" };
    d.storage.setItem("kennwort-passkey", JSON.stringify(passkey));
    const session = d.tab();
    expect(await unlock(d, PASSPHRASE, session)).toBe(true);
    const old = session.opened();
    const stored = await d.base.keys("signed-in-0");
    if (!old || !stored) throw new Error("locked");
    const opened = {
      ...old,
      accountKey: old.accountKey.slice(),
      state: { ...old.state, passkeys: { AAAA: { salt: new Uint8Array(3) } } },
    };
    const gate = { open: () => {} };
    const wait = new Promise<void>((resolve) => {
      gate.open = resolve;
    });
    d.pass.unlock = async () => {
      await wait;
      return { ok: true, value: { opened, stored } };
    };
    return { d, session, opened, gate };
  };

  it("a passkey unlock under way does not open the old keys after the renewal", async () => {
    const { d, session, opened, gate } = await slowPasskey();
    const own = { ...d, session };
    const from = session.opened();
    const secretKey = session.device()?.secretKey;
    if (!from || !secretKey) throw new Error("locked");
    const waits = session.renewal(from.accountId, secretKey, derive);
    const input = { passphrase: PASSPHRASE, secretKey, rings: [], ...waits, me: undefined };
    const renewed = await renewKeys({ ...d.base, auditAction: async () => true }, from, input);
    if (!renewed.ok) throw new Error(renewed.error);
    const key = renewed.value.opened.keyBlock.ed.publicKey;
    const unlocking = session.passkey.unlock();
    session.lock();
    await session.renewed(renewed.value, from);
    gate.open();
    expect(await unlocking).toEqual({ ok: false, error: "passkey-removed" });
    await d.settled();
    expect(session.opened()).toBeUndefined();
    expect(opened.accountKey.every((byte) => byte === 0)).toBe(true);
    await unlocksAgain(own, key);
  });

  it("nor does it drop the new Secret Key when the renewal's answer was lost", async () => {
    const { d, session, gate } = await slowPasskey();
    const unlocking = session.passkey.unlock();
    await breaks(d, "answer", session);
    gate.open();
    await unlocking;
    await d.settled();
    session.lock();
    flush();
    expect(await unlock(d, PASSPHRASE, session)).toBe(true);
    expect(d.storage.getItem(WAITING)).toBeNull();
  });
});
