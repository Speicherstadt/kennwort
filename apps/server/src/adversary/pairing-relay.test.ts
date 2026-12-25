// The twin of relay-attacks.test.ts for adding a device (P-04): the new device, such as the mobile
// app, is connected to a foreign server that passes the pairing on to the genuine one. Both codes
// match then, and the confirmation gives a session to whoever polls. Two servers on real sockets,
// and both apps' own steps.
import { afterAll, describe, expect, it } from "bun:test";
import { createApi } from "../../../../packages/client/src/session/api.ts";
import { serverFetch } from "../../../../packages/client/src/session/server-fetch.ts";
import { pairingLink, readPairingLink } from "../../../web/src/pairing/link.ts";
import { announce, answerPairing, entryCode, poll } from "../../../web/src/pairing/pairing.ts";
import { ownerWithKeys, quick } from "../testing/owner-with-keys.ts";

const PASSPHRASE = "Heizung-Wasser-Licht-Kupfer";
const stops: (() => void)[] = [];
afterAll(() => {
  for (const stop of stops) stop();
});

const listen = (fetch: (request: Request) => Response | Promise<Response>) => {
  const socket = Bun.serve({ port: 0, fetch });
  stops.push(() => void socket.stop(true));
  return `http://localhost:${socket.port}`;
};

/** The genuine server with an unlocked device, and a new device connected to it or to a relay */
const setUp = async (relayed: boolean) => {
  const app: { fetch?: (request: Request) => Response | Promise<Response> } = {};
  const genuine = listen((request) => app.fetch?.(request) ?? new Response(null, { status: 503 }));
  const owner = await ownerWithKeys("setup-code-of-weber-haustechnik", PASSPHRASE, true, false, {
    origin: genuine,
  });
  app.fetch = (request) => owner.setup.app.fetch(request, { address: "192.0.2.1" });
  const tokens: string[] = [];
  const foreign = listen(async (request) => {
    const headers = new Headers(request.headers);
    headers.delete("host");
    headers.delete("content-length");
    const passed = await fetch(`${genuine}${new URL(request.url).pathname}`, {
      method: request.method,
      headers,
      body: await request.text(),
    });
    const json = (await passed.json()) as { token?: string };
    if (json.token) tokens.push(json.token);
    return Response.json(json, { status: passed.status });
  });
  const at = relayed ? foreign : genuine;
  const phone = createApi(serverFetch(at, fetch), at);
  const unlocked = createApi(serverFetch(genuine, fetch), genuine);
  return { genuine, phone, unlocked, owner, tokens };
};

/** Every step of both apps, with a person who types and compares the codes as asked */
const pair = async (w: Awaited<ReturnType<typeof setUp>>, server?: string) => {
  const { owner, token } = w.owner;
  const made = await announce(w.phone);
  if (!made) throw new Error("not announced");
  const link = readPairingLink(pairingLink({ ...made.link, ...(server ? { server } : {}) }));
  if (!link) throw new Error("no link");
  const consent = { code: entryCode(made), passphrase: PASSPHRASE };
  const opened = { accountKey: owner.accountKey, accountId: owner.accountId, token };
  const answered = await answerPairing(w.unlocked, opened, owner.secretKey, link, consent, quick);
  if (!answered.ok) return answered.error;
  const shown = await poll(w.phone, made);
  if (shown.state !== "answered" || shown.code !== answered.code) return "other-code";
  await w.unlocked.confirmPairing(token, link.id);
  return (await poll(w.phone, made)).state;
};

describe("a foreign server passes the pairing of a new device on", () => {
  it("joins the device that is connected to the genuine server", async () => {
    expect(await pair(await setUp(false))).toBe("confirmed");
  });

  it("attack: gets no session", async () => {
    const w = await setUp(true);
    expect(await pair(w)).toBe("other-server");
    expect(w.tokens).toEqual([]);
  });

  it("attack: nor when the link was changed to name the genuine server", async () => {
    const w = await setUp(true);
    expect(await pair(w, w.genuine)).toBe("wrong-code");
    expect(w.tokens).toEqual([]);
  });
});
