// Issue #177 (P-05, P-06): a manager renames and deletes a vault with signed log entries. The
// server keeps the sealed name only with the entry that commits to it; a deletion drops the
// vault's ciphertexts, keeps the log as its proof and stands in the audit log.
import { describe, expect, it } from "bun:test";
import {
  AuditExport,
  addMember,
  deleteVault,
  encodeBytes,
  entryHash,
  type LogState,
  nameCommitment,
  recordToWire,
  renameVault,
  sealRecord,
  signEntry,
  toWire,
} from "@kennwort/core";
import { eq } from "drizzle-orm";
import {
  entryRecords,
  entryShares,
  notifications,
  vaultKeys,
  vaultLog,
  vaultRequests,
  vaults,
} from "../db/schema.ts";
import {
  createBuero,
  type Listed,
  logOf,
  NOW,
  post,
  stateOf,
  type Weber,
  weber,
} from "../testing/weber-vaults.ts";

const listOf = async (w: Weber, token: string) =>
  ((await (await w.o.setup.request("/api/vaults", { token })).json()) as { vaults: Listed[] })
    .vaults;
const annaSigner = (w: Weber) => ({ accountId: w.annaId, edSecretKey: w.annaEd.secretKey });

/** Büro with Jonas (manage) and Anna in the given role; the log's state after her add */
const buero = async (role: "read" | "edit" | "manage" = "edit", validUntil = 0) => {
  const w = await weber();
  const { vault, vaultId } = await createBuero(w);
  const s0 = stateOf(w, vault.ring.vaultId, [vault.genesis]);
  if (!s0.ok) throw new Error(s0.error);
  const added = addMember(
    w.jonas.signer,
    s0.value,
    vault.ring,
    w.annaCert,
    { role, validUntil },
    NOW + 1,
  );
  const answer = await post(w, vaultId, {
    entry: toWire(added.entry),
    wrappedKey: encodeBytes(added.wrappedKey),
  });
  expect(answer.status).toBe(201);
  const s1 = stateOf(w, vault.ring.vaultId, [vault.genesis, added.entry]);
  if (!s1.ok) throw new Error(s1.error);
  return { w, vault, vaultId, state: s1.value };
};
type Buero = Awaited<ReturnType<typeof buero>>;

const rename = (b: Buero, name: string, state: LogState = b.state, time = NOW + 2) =>
  renameVault(b.w.jonas.signer, state, b.vault.ring, name, time);
const sendRename = (b: Buero, made: ReturnType<typeof rename>, token = b.w.o.token) =>
  post(b.w, b.vaultId, { entry: toWire(made.entry), name: encodeBytes(made.name) }, token);
const notesOf = (b: Buero) =>
  b.w.o.setup.db
    .select()
    .from(notifications)
    .all()
    .map(({ accountId, kind, subject, actor }) => ({ accountId, kind, subject, actor }));

describe("renaming a vault (issue #177)", () => {
  it("keeps the sealed name with the manager's entry and lists it to every member", async () => {
    const b = await buero();
    const made = rename(b, "Werkstatt");
    expect((await sendRename(b, made)).status).toBe(201);
    const listed = { id: b.vaultId, name: encodeBytes(made.name), nameEpoch: 0 };
    expect(await listOf(b.w, b.w.o.token)).toEqual([listed]);
    expect(await listOf(b.w, b.w.annaToken)).toEqual([listed]);
    const entries = await logOf(b.w, b.vaultId, b.w.annaToken);
    expect(Array.isArray(entries) && entries.at(-1)).toEqual(made.entry);
  });

  it("tells the other members, never the one who renamed", async () => {
    const b = await buero();
    b.w.o.setup.db.delete(notifications).run();
    await sendRename(b, rename(b, "Werkstatt"));
    expect(notesOf(b)).toEqual([
      {
        accountId: encodeBytes(b.w.annaId),
        kind: "vault-renamed",
        subject: b.vaultId,
        actor: encodeBytes(b.w.jonas.signer.accountId),
      },
    ]);
  });

  it("tells no one whose access to the vault has run out", async () => {
    const b = await buero("edit", NOW - 60);
    b.w.o.setup.db.delete(notifications).run();
    expect((await sendRename(b, rename(b, "Werkstatt"))).status).toBe(201);
    expect(notesOf(b)).toEqual([]);
  });

  it("takes no rename without the name, with another name or with a name on another entry", async () => {
    const b = await buero();
    const made = rename(b, "Werkstatt");
    const other = rename(b, "Lager");
    const send = async (body: unknown) => (await post(b.w, b.vaultId, body)).status;
    expect(await send({ entry: toWire(made.entry) })).toBe(400);
    expect(await send({ entry: toWire(made.entry), name: encodeBytes(other.name) })).toBe(400);
    expect(await send({ entry: toWire(made.entry), name: encodeBytes(new Uint8Array(41)) })).toBe(
      400,
    );
    const gone = deleteVault(b.w.jonas.signer, b.state, b.vault.ring.vaultId, NOW + 2);
    expect(await send({ entry: toWire(gone), name: encodeBytes(made.name) })).toBe(400);
    expect(await listOf(b.w, b.w.o.token)).toEqual([
      { id: b.vaultId, name: null, nameEpoch: null },
    ]);
    expect((await logOf(b.w, b.vaultId)) as unknown[]).toHaveLength(2);
  });

  it("takes no rename from an editor or a reader: the server checks the rights", async () => {
    for (const role of ["edit", "read"] as const) {
      const b = await buero(role);
      const made = renameVault(annaSigner(b.w), b.state, b.vault.ring, "Meins", NOW + 2);
      expect((await sendRename(b, made, b.w.annaToken)).status).toBe(403);
      expect((await listOf(b.w, b.w.o.token))[0]?.name).toBeNull();
    }
  });

  it("takes a sealed name of a possible length only", async () => {
    // What F-01 makes of 1 to 100 characters: 42 to 441 bytes
    const status = async (length: number) => {
      const b = await buero();
      const name = new Uint8Array(length).fill(1);
      const entry = signEntry(b.w.jonas.signer.edSecretKey, {
        ...rename(b, "x").entry,
        nameCommitment: nameCommitment(name),
      });
      return (await post(b.w, b.vaultId, { entry: toWire(entry), name: encodeBytes(name) })).status;
    };
    expect(await Promise.all([41, 42, 441, 442].map(status))).toEqual([400, 201, 201, 400]);
  });

  it("is no business of a colleague who is not a member", async () => {
    const w = await weber();
    const { vault, vaultId } = await createBuero(w);
    const s0 = stateOf(w, vault.ring.vaultId, [vault.genesis]);
    if (!s0.ok) throw new Error(s0.error);
    const made = renameVault(annaSigner(w), s0.value, vault.ring, "Meins", NOW + 1);
    const answer = await post(
      w,
      vaultId,
      { entry: toWire(made.entry), name: encodeBytes(made.name) },
      w.annaToken,
    );
    expect(answer.status).toBe(403);
    expect((await listOf(w, w.o.token))[0]?.name).toBeNull();
  });

  it("has no way to set a name without a signed entry any more", async () => {
    const b = await buero();
    const answer = await b.w.o.setup.request(`/api/vaults/${b.vaultId}/name`, {
      method: "PUT",
      token: b.w.o.token,
      body: { epoch: 0, name: encodeBytes(rename(b, "Werkstatt").name) },
    });
    expect(answer.status).toBe(404);
    expect((await listOf(b.w, b.w.o.token))[0]?.name).toBeNull();
  });
});

describe("deleting a vault (issue #177)", () => {
  /** Büro with a name, a record, a share and an open request, as rows the deletion must drop */
  const filled = async (role: "read" | "edit" | "manage" = "edit") => {
    const b = await buero(role);
    const named = rename(b, "Büro");
    expect((await sendRename(b, named)).status).toBe(201);
    const state = stateOf(b.w, b.vault.ring.vaultId, (await logOf(b.w, b.vaultId)) as never);
    if (!state.ok) throw new Error(state.error);
    const db = b.w.o.setup.db;
    const blob = Buffer.alloc(8);
    db.insert(entryRecords)
      .values({
        vaultId: b.vaultId,
        entryId: "e1",
        version: 1,
        epoch: 0,
        entryKey: blob,
        content: blob,
        author: encodeBytes(b.w.annaId),
        lastSeen: blob,
        signature: blob,
        storedAt: 1,
      })
      .run();
    db.insert(entryShares)
      .values({
        vaultId: b.vaultId,
        entryId: "e1",
        recipient: "someone",
        role: "read",
        validUntil: 0,
        commitment: blob,
        wrappedKey: blob,
        sharer: encodeBytes(b.w.annaId),
        time: 1,
        signature: blob,
        storedAt: 1,
      })
      .run();
    db.insert(vaultRequests)
      .values({ vaultId: b.vaultId, accountId: "asker", requestedAt: 1 })
      .run();
    const count = (table: typeof entryRecords) =>
      db.select().from(table).where(eq(table.vaultId, b.vaultId)).all().length;
    const tables = [entryRecords, entryShares, vaultRequests, vaultKeys, vaultLog];
    const rowsOf = () => tables.map((table) => count(table as typeof entryRecords));
    return { ...b, state: state.value, rowsOf };
  };
  const remove = (b: Buero, signer = b.w.jonas.signer, token = b.w.o.token) =>
    post(
      b.w,
      b.vaultId,
      { entry: toWire(deleteVault(signer, b.state, b.vault.ring.vaultId, NOW + 3)) },
      token,
    );

  it("drops the vault's ciphertexts, keys, shares and requests and keeps the log", async () => {
    const b = await filled();
    expect(b.rowsOf()).toEqual([1, 1, 1, 2, 3]);
    expect((await remove(b)).status).toBe(201);
    expect(b.rowsOf()).toEqual([0, 0, 0, 0, 4]);
    const row = b.w.o.setup.db.select().from(vaults).where(eq(vaults.id, b.vaultId)).get();
    expect([row?.name, row?.nameEpoch, typeof row?.deletedAt]).toEqual([null, null, "number"]);
  });

  it("stands in the audit log with who deleted which vault", async () => {
    const b = await filled();
    await remove(b);
    const audit = AuditExport.parse(
      await (await b.w.o.setup.request("/api/audit", { token: b.w.o.token })).json(),
    );
    const last = audit.events.at(-1);
    expect([last?.actor, last?.action, last?.subject]).toEqual([
      encodeBytes(b.w.jonas.signer.accountId),
      "vault-deleted",
      b.vaultId,
    ]);
    expect(audit.events.filter((e) => e.action === "vault-deleted")).toHaveLength(1);
  });

  it("lists the vault as deleted to who was a member, with the log that proves it", async () => {
    const b = await filled();
    await remove(b);
    const listed: Listed = { id: b.vaultId, name: null, nameEpoch: null, deleted: true };
    for (const token of [b.w.o.token, b.w.annaToken]) {
      expect(await listOf(b.w, token)).toEqual([listed]);
      const entries = await logOf(b.w, b.vaultId, token);
      expect(Array.isArray(entries) && entries.at(-1)?.action).toBe("delete");
    }
  });

  it("tells the other members", async () => {
    const b = await filled();
    b.w.o.setup.db.delete(notifications).run();
    await remove(b);
    expect(notesOf(b)).toEqual([
      {
        accountId: encodeBytes(b.w.annaId),
        kind: "vault-deleted",
        subject: b.vaultId,
        actor: encodeBytes(b.w.jonas.signer.accountId),
      },
    ]);
  });

  it("closes everything else of the vault and takes no further entry", async () => {
    const b = await filled("manage");
    await remove(b);
    const get = async (path: string, token: string) =>
      (await b.w.o.setup.request(`/api/vaults/${b.vaultId}/${path}`, { token })).status;
    for (const token of [b.w.o.token, b.w.annaToken])
      for (const path of ["keys", "records", "requests", "events"])
        expect(await get(path, token)).toBe(404);
    const state = stateOf(b.w, b.vault.ring.vaultId, (await logOf(b.w, b.vaultId)) as never);
    if (!state.ok) throw new Error(state.error);
    const again = renameVault(annaSigner(b.w), state.value, b.vault.ring, "Zurück", NOW + 4);
    expect((await sendRename(b, again, b.w.annaToken)).status).toBe(403);
    // Nobody asks for access to it or takes a request back: the vault is gone
    const ask = (method: string, path: string) =>
      b.w.o.setup.request(`/api/vaults/${b.vaultId}/${path}`, {
        method,
        token: b.w.annaToken,
        body: {},
      });
    expect((await ask("POST", "requests")).status).toBe(404);
    expect((await ask("DELETE", `requests/${encodeBytes(b.w.annaId)}`)).status).toBe(404);
    expect(b.rowsOf()).toEqual([0, 0, 0, 0, 4]);
    // Its ID stays taken: nobody makes a new vault in the place of the deleted one
    const taken = await b.w.o.setup.request("/api/vaults", {
      token: b.w.o.token,
      body: { id: b.vaultId },
    });
    expect(taken.status).toBe(409);
  });

  it("keeps no record a member was still sending when the vault was deleted", async () => {
    // Review of #177: the role is checked before the body is read. A slow upload that began
    // before the deletion must not leave a ciphertext in a vault that has none any more
    const b = await filled("edit");
    const record = sealRecord(
      { id: b.w.annaId, edSecretKey: b.w.annaEd.secretKey },
      b.vault.ring,
      new Uint8Array(16).fill(0xe2),
      1,
      { type: "note", title: "Heizungsraum", fields: [], tags: [], favorite: false, history: [] },
      entryHash(b.vault.genesis),
    );
    const text = new TextEncoder().encode(JSON.stringify(recordToWire(record)));
    let finish = () => {};
    const body = new ReadableStream<Uint8Array>({
      start: (controller) => {
        controller.enqueue(text.slice(0, 10));
        finish = () => {
          controller.enqueue(text.slice(10));
          controller.close();
        };
      },
    });
    const upload = b.w.o.setup.app.fetch(
      new Request(`http://localhost/api/vaults/${b.vaultId}/records`, {
        method: "PUT",
        headers: {
          "content-type": "application/json",
          "content-length": String(text.length),
          authorization: `Bearer ${b.w.annaToken}`,
        },
        body,
        duplex: "half",
      } as RequestInit),
      { address: "192.0.2.1" },
    );
    // The upload is under way: Anna was a member when it began
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect((await remove(b)).status).toBe(201);
    finish();
    expect((await upload).status).toBe(404);
    expect(b.rowsOf()).toEqual([0, 0, 0, 0, 4]);
  });

  it("takes no deletion from an editor or a reader: the server checks the rights", async () => {
    for (const role of ["edit", "read"] as const) {
      const b = await filled(role);
      expect((await remove(b, annaSigner(b.w), b.w.annaToken)).status).toBe(403);
      expect(b.rowsOf()).toEqual([1, 1, 1, 2, 3]);
      expect(await listOf(b.w, b.w.annaToken)).toHaveLength(1);
      expect((await listOf(b.w, b.w.annaToken))[0]?.deleted).toBeUndefined();
    }
  });

  it("takes no deletion signed by the manager but sent by someone else", async () => {
    const b = await filled();
    expect((await remove(b, b.w.jonas.signer, b.w.annaToken)).status).toBe(403);
    expect(b.rowsOf()).toEqual([1, 1, 1, 2, 3]);
  });

  it("shows the deleted vault to no one who was not a member", async () => {
    const w = await weber();
    const { vault, vaultId } = await createBuero(w);
    const s0 = stateOf(w, vault.ring.vaultId, [vault.genesis]);
    if (!s0.ok) throw new Error(s0.error);
    const gone = deleteVault(w.jonas.signer, s0.value, vault.ring.vaultId, NOW + 1);
    expect((await post(w, vaultId, { entry: toWire(gone) })).status).toBe(201);
    expect(await listOf(w, w.annaToken)).toEqual([]);
    expect(await logOf(w, vaultId, w.annaToken)).toBe(404);
    expect(await listOf(w, w.o.token)).toHaveLength(1);
  });
});
