// K-206 on the wire: the real server behind a fetch that lies, and the client code that talks to it.
// The attacks that concern the sync run here end to end; the full catalog is in packages/core.
import { afterAll, describe, expect, it } from "bun:test";
import {
  type Connection,
  edit,
  emptyDevice,
  encodeBytes,
  httpServer,
  idKey,
  pull,
  purge,
  type Refused,
  sync,
  trash,
} from "@kennwort/core";
import { lyingFetch, type Rewrite } from "@kennwort/core/adversary";
import { anna, bank, contextFor, id, jonas, withField } from "@kennwort/core/testing";
import { entryRecords } from "../db/schema.ts";
import { syncSetup, vaultId } from "../testing/sync-setup.ts";

const setup = syncSetup();
const server = Bun.serve({ port: 0, fetch: setup.app.fetch });
afterAll(() => server.stop(true));
const base = `http://localhost:${server.port}`;
const connect = (token: string, rewrite?: Rewrite): Connection => ({
  fetch: rewrite ? lyingFetch(fetch, rewrite) : fetch,
  baseUrl: base,
  token,
});
const ring = contextFor(jonas).ring;
const errors = (refused: Refused[]) => refused.map((r) => r.error);
type Wire = Record<string, unknown>;
const onRecords =
  (change: (records: Wire[]) => Wire[]): Rewrite =>
  (url, method, body) =>
    url.endsWith("/records") && method === "GET" ? change(body as Wire[]) : body;

describe("attacks over HTTP", async () => {
  await setup.openBuero();
  let device = edit(emptyDevice(), id(0xe1), bank);
  device = edit(device, id(0xe2), withField(bank, "password", "Zweites-2026!"));
  await sync(device, httpServer(connect("t-jonas"), ring.vaultId), contextFor(jonas));
  const honestLaptop = (
    await pull(emptyDevice(), httpServer(connect("t-anna"), ring.vaultId), contextFor(anna))
  ).device;

  it("E-12: contents swapped between two entries are refused", async () => {
    const swap = onRecords(([a, b]) => [
      { ...a, content: b?.content },
      { ...b, content: a?.content },
    ]);
    const { refused } = await pull(
      emptyDevice(),
      httpServer(connect("t-anna", swap), ring.vaultId),
      contextFor(anna),
    );
    expect(errors(refused)).toEqual(["bad-signature", "bad-signature"]);
  });

  it("E-13: an old version served as the newest is a rollback", async () => {
    await sync(
      edit(honestLaptop, id(0xe1), withField(bank, "password", "Neu-2027!")),
      httpServer(connect("t-anna"), ring.vaultId),
      contextFor(anna),
    );
    const laptop = (
      await pull(honestLaptop, httpServer(connect("t-anna"), ring.vaultId), contextFor(anna))
    ).device;
    const versions = (await (
      await fetch(`${base}/api/vaults/${vaultId}/entries/${encodeBytes(id(0xe1))}/versions`, {
        headers: { authorization: "Bearer t-anna" },
      })
    ).json()) as Wire[];
    const replay = onRecords((records) =>
      records.map((r) => (r.entryId === versions[0]?.entryId ? (versions[0] as Wire) : r)),
    );
    const { refused } = await pull(
      laptop,
      httpServer(connect("t-anna", replay), ring.vaultId),
      contextFor(anna),
    );
    expect(errors(refused)).toEqual(["rollback"]);
  });

  it("E-15: an entry the device knew and the server hides is reported", async () => {
    const hide = onRecords((records) => records.slice(1));
    const { refused } = await pull(
      honestLaptop,
      httpServer(connect("t-anna", hide), ring.vaultId),
      contextFor(anna),
    );
    expect(errors(refused)).toEqual(["missing"]);
  });

  // P-09: Jonas deletes the second entry for good; Anna's laptop still knows it from before
  const e2 = id(0xe2);
  const isE2 = (record: Wire) => record.entryId === encodeBytes(e2);
  const annaPulls = (from: typeof honestLaptop, rewrite?: Rewrite) =>
    pull(from, httpServer(connect("t-anna", rewrite), ring.vaultId), contextFor(anna));
  const deleteE2 = async () => {
    const jonasServer = httpServer(connect("t-jonas"), ring.vaultId);
    const before = (await (
      await fetch(`${base}/api/vaults/${vaultId}/records`, {
        headers: { authorization: "Bearer t-jonas" },
      })
    ).json()) as Wire[];
    let phone = (await pull(emptyDevice(), jonasServer, contextFor(jonas))).device;
    phone = (await sync(trash(phone, e2, 1_800_000_150), jonasServer, contextFor(jonas))).device;
    await sync(purge(phone, e2), jonasServer, contextFor(jonas));
    return before.find(isE2) as Wire;
  };

  it("E-15, E-13: a withheld tombstone, a deleted entry played back and a made-up tombstone are refused", async () => {
    const old = await deleteE2();
    // The server stops serving the entry without showing the tombstone
    const hidden = await annaPulls(
      honestLaptop,
      onRecords((records) => records.filter((r) => !isE2(r))),
    );
    expect(errors(hidden.refused)).toContain("missing");
    expect(hidden.device.known.get(idKey(e2))?.gone).toBeUndefined();
    // It empties the record it holds, to pass it off as a tombstone
    const forged = await annaPulls(
      honestLaptop,
      onRecords((records) =>
        records.map((r) => (isE2(r) ? { ...old, version: 2, entryKey: "", content: "" } : r)),
      ),
    );
    expect(errors(forged.refused)).toContain("bad-signature");
    expect(forged.device.known.get(idKey(e2))?.content).toEqual(
      withField(bank, "password", "Zweites-2026!"),
    );
    // Honestly served, the tombstone is taken; after that the old entry is a rollback
    const seen = await annaPulls(honestLaptop);
    expect(seen.device.known.get(idKey(e2))).toMatchObject({ version: 3, gone: true });
    const replayed = await annaPulls(
      seen.device,
      onRecords((records) => records.map((r) => (isE2(r) ? old : r))),
    );
    expect(errors(replayed.refused)).toContain("rollback");
    expect(replayed.device.known.get(idKey(e2))?.gone).toBe(true);
    const dropped = await annaPulls(
      seen.device,
      onRecords((records) => records.filter((r) => !isE2(r))),
    );
    expect(errors(dropped.refused)).toContain("missing");
  });

  it("P-09: after a tombstone the database holds no ciphertext of the entry", () => {
    const rows = setup.db
      .select()
      .from(entryRecords)
      .all()
      .filter((row) => row.entryId === encodeBytes(e2));
    expect(rows.map((row) => [row.version, row.entryKey.length, row.content.length])).toEqual([
      [3, 0, 0],
    ]);
  });
});
