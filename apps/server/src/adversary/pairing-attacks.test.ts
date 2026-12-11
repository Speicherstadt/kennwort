// Issue 175 (P-04, P-13) on the wire: an attacker announces a pairing of its own (no session is
// needed for that), sends its link to a member and polls. Whatever the member's client uploads, the
// real server hands the attacker no package before the member confirmed, so neither AK nor Secret
// Key; the same for an owner who is led to recover a member to the attacker's device.
import { afterAll, describe, expect, it } from "bun:test";
import {
  approveRecovery,
  encodeBytes,
  PollWire,
  StoredWire,
  sealDevicePackage,
  stateHash,
} from "@kennwort/core";
import { deviceCode, xwingKeyPair } from "@kennwort/crypto";
import { annaDeposits, makeRecoveryKey, weberWithAnna } from "../testing/recovery-setup.ts";

const w = await weberWithAnna();
const { key, policy } = await makeRecoveryKey(w);
const { deposit } = await annaDeposits(w, policy, key.publicKey);
const server = Bun.serve({
  port: 0,
  fetch: (request) => w.o.setup.app.fetch(request, { address: "192.0.2.7" }),
});
afterAll(() => server.stop(true));
const base = `http://localhost:${server.port}`;
const call = (path: string, method: string, body: unknown, token?: string) =>
  fetch(`${base}${path}`, {
    method,
    headers: {
      "content-type": "application/json",
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });

/** The attacker: a one-time key and a pairing secret of its own, announced without any session */
const attacker = async () => {
  const keys = xwingKeyPair();
  const secret = crypto.getRandomValues(new Uint8Array(32));
  const announced = (await (
    await call("/auth/pairings", "POST", { publicKey: encodeBytes(keys.publicKey) })
  ).json()) as { id: string; pollToken: string };
  const poll = async () => {
    const answer = await call(`/auth/pairings/${announced.id}/poll`, "POST", {
      pollToken: announced.pollToken,
    });
    return { text: await answer.clone().text(), json: (await answer.json()) as unknown };
  };
  return { keys, secret, id: announced.id, poll };
};

describe("a pairing link an attacker sends (issue 175)", () => {
  it("gets no device package out of the server before the member confirmed", async () => {
    const eve = await attacker();
    const stored = StoredWire.parse(
      await (await call("/api/account/keys", "GET", undefined, w.o.token)).json(),
    );
    // The member's client answers, as a click on "Verbinden" made it do before the fix
    const pkg = sealDevicePackage(eve.keys.publicKey, eve.secret, {
      accountKey: w.o.owner.accountKey,
      accountId: w.o.owner.accountId,
      secretKey: w.o.owner.secretKey,
      stateHash: stateHash(stored.state),
    });
    const put = await call(
      `/api/pairings/${eve.id}`,
      "PUT",
      { package: encodeBytes(pkg) },
      w.o.token,
    );
    expect(put.status).toBe(200);
    const polled = await eve.poll();
    expect(polled.text).not.toContain(encodeBytes(pkg));
    // Only that an answer is there, and the code both screens compare
    expect(polled.json).toEqual({ state: "answered", code: deviceCode(eve.keys.publicKey, pkg) });
    expect(PollWire.parse(polled.json).state).toBe("answered");
  });

  it("gets no recovery package for a member before the owner confirmed", async () => {
    const eve = await attacker();
    const approved = approveRecovery({
      recoveryKey: key,
      bundle: {
        deposit,
        keyBlock: w.anna.upload.keyBlock,
        state: w.anna.upload.state,
        stateCounter: 0,
      },
      certificate: w.annaCert,
      rootFingerprint: w.o.owner.state.rootFingerprint,
      device: { publicKey: eve.keys.publicKey, pairingSecret: eve.secret },
    });
    if (!approved.ok) throw new Error(approved.error);
    const put = await call(
      `/api/pairings/${eve.id}`,
      "PUT",
      { package: encodeBytes(approved.value), accountId: w.annaIdText },
      w.o.token,
    );
    expect(put.status).toBe(200);
    const polled = await eve.poll();
    expect(polled.text).not.toContain(encodeBytes(approved.value));
    expect(polled.json).toEqual({
      state: "answered",
      code: deviceCode(eve.keys.publicKey, approved.value),
    });
  });
});
