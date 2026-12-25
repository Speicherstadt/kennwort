// Attacks on attached files (#195, P-29): a server that lies about their chunks, a member or a
// stolen session that wants others' files, more than its share of the disk or an entry that points
// to nothing, and whoever reads the server's database
import { afterAll, describe, expect, it } from "bun:test";
import { downloadAttachment, encodeBytes, readAttachment } from "@kennwort/core";
import type { Target } from "@kennwort/core/contract";
import { anna, jonas, vaultId } from "@kennwort/core/testing";
import {
  bueroWithFiles,
  call,
  chunkAt,
  chunkOf,
  e1,
  e2,
  filesOf,
  MIB,
  notFound,
  place,
  records,
  type Sealed,
  sealed,
  stored,
  upload,
  version,
} from "@kennwort/core/testing/attachments";
import { type AttachmentSecret, openAttachment } from "@kennwort/crypto";
import { sql } from "drizzle-orm";
import { attachmentSetup } from "../testing/attachment-setup.ts";

const servers: ReturnType<typeof Bun.serve>[] = [];
afterAll(() => {
  for (const server of servers) server.stop(true);
});

const idOf = (file: Sealed) => encodeBytes(file.id);
const secretOf = (file: Sealed): AttachmentSecret => {
  const found = readAttachment(file.field);
  if (!found?.ok) throw new Error("no attachment");
  return found.value;
};
/** What Max's device makes of a file when the server answers chunk requests as `lie` says */
const opened = async (
  t: Target,
  file: Sealed,
  lie: (chunk: Uint8Array, index: number) => Uint8Array,
) => {
  const honest = t.connect("t-max");
  const lying = (async (url: string, init?: RequestInit) => {
    const chunk = new Uint8Array(await (await honest.fetch(url, init)).arrayBuffer());
    return new Response(lie(chunk, Number(url.split("/").at(-1))) as Uint8Array<ArrayBuffer>);
  }) as typeof fetch;
  const secret = secretOf(file);
  const chunks = await downloadAttachment({ ...honest, fetch: lying }, place, secret);
  return openAttachment(secret, place, chunks ?? []);
};

describe("attack: the server lies about a file", () => {
  it("cannot swap, reorder, shorten or change chunks, nor play another file", async () => {
    const { t } = attachmentSetup();
    const [file, other] = [sealed(2 * MIB + 5000), sealed(2 * MIB + 5000)];
    await bueroWithFiles(t, file, other);
    const lies: Record<string, (chunk: Uint8Array, index: number) => Uint8Array> = {
      reordered: (chunk, index) => (index < 2 ? chunkAt(file, 1 - index) : chunk),
      repeated: (chunk, index) => (index === 1 ? chunkAt(file, 0) : chunk),
      shortened: (chunk, index) => (index === 2 ? chunk.subarray(0, 100) : chunk),
      emptied: (chunk, index) => (index === 2 ? new Uint8Array() : chunk),
      flipped: (chunk, index) =>
        index === 1 ? chunk.map((byte, i) => (i === 500 ? byte ^ 1 : byte)) : chunk,
      "one chunk of another file": (chunk, index) => (index === 1 ? chunkAt(other, 1) : chunk),
      "another file": (_, index) => chunkAt(other, index),
    };
    for (const [name, lie] of Object.entries(lies))
      expect([name, (await opened(t, file, lie)).ok]).toEqual([name, false]);
    expect((await opened(t, file, (chunk) => chunk)).ok).toBe(true);
  });
});

describe("attack: a member or a stolen session", () => {
  it("cannot read an upload before an entry names it, not even who sends it", async () => {
    const { t, openBuero } = attachmentSetup();
    await openBuero();
    const file = sealed(10);
    await upload(t, "t-jonas", file);
    // Otherwise the server would be a store for anything, outside every entry's history
    for (const token of ["t-jonas", "t-anna", "t-max"])
      expect(await call(t, token, "GET", chunkOf(file.id, 0))).toEqual(notFound);
  });

  it("cannot pull another entry's file into a shared one, to read it through the share", async () => {
    const { t } = attachmentSetup();
    await bueroWithFiles(t);
    const secret = sealed(10, { vaultId, entryId: e2 });
    await upload(t, "t-jonas", secret, { vaultId, entryId: e2 });
    expect(await call(t, "t-anna", "PUT", records, version(anna, 2, [secret]))).toEqual([
      409,
      expect.objectContaining({ error: "attachments", missing: [idOf(secret)] }),
    ]);
  });

  it("cannot write into another's upload, whichever chunk comes first", async () => {
    const { t, openBuero } = attachmentSetup();
    await openBuero();
    const [file, evil] = [sealed(MIB + 5000), sealed(MIB + 5000)];
    const body = { id: idOf(file), length: file.length };
    await call(t, "t-jonas", "POST", filesOf(), body);
    const put = (token: string, of: Sealed, index: number) =>
      call(t, token, "PUT", chunkOf(file.id, index), chunkAt(of, index));
    expect(await put("t-anna", evil, 0)).toEqual(notFound);
    expect(await put("t-jonas", file, 0)).toEqual([200, { next: 1 }]);
    expect(await put("t-anna", evil, 1)).toEqual(notFound);
    expect(await put("t-jonas", file, 1)).toEqual([200, { next: 2 }]);
    expect(await call(t, "t-jonas", "PUT", records, version(jonas, 1, [file]))).toEqual(stored);
    expect((await opened(t, file, (chunk) => chunk)).ok).toBe(true);
  });

  it("cannot send a chunk without end: the stream is cut off", async () => {
    const { app, t, openBuero, held } = attachmentSetup();
    await openBuero();
    const file = sealed(MIB + 5000);
    await call(t, "t-jonas", "POST", filesOf(), { id: idOf(file), length: file.length });
    const server = Bun.serve({ port: 0, fetch: app.fetch });
    servers.push(server);
    const sent: number[] = [];
    const endless = new ReadableStream({
      pull: async (controller) => {
        sent.push(65536);
        controller.enqueue(new Uint8Array(65536));
        await Bun.sleep(1);
        // An end after all, so that a server that reads on fails the test instead of hanging it
        if (sent.length > 1000) controller.close();
      },
    });
    const response = await fetch(`http://localhost:${server.port}${chunkOf(file.id, 0)}`, {
      method: "PUT",
      headers: { authorization: "Bearer t-jonas" },
      body: endless,
    });
    expect(response.status).toBe(413);
    expect(sent.length).toBeLessThan(200);
    expect(held().chunks).toBe(0);
  });

  it("cannot keep the server busy with a version that names thousands of files", async () => {
    const { t } = attachmentSetup();
    const file = sealed(10);
    await bueroWithFiles(t, file);
    const attachments = Array.from({ length: 30_000 }, (_, i) =>
      encodeBytes(new Uint8Array(new BigUint64Array([BigInt(i), 7n]).buffer)),
    );
    const started = performance.now();
    const many = { ...version(jonas, 2, []), attachments };
    const [status] = await call(t, "t-jonas", "PUT", records, many);
    expect(status).toBe(409);
    expect(performance.now() - started).toBeLessThan(2000);
  });

  it("cannot reach a path beyond the entry's files", async () => {
    const { t } = attachmentSetup();
    const file = sealed(10);
    await bueroWithFiles(t, file);
    for (const path of [
      `${filesOf(e1)}/${idOf(file)}/chunks/0%2F..`,
      `${filesOf(e1)}/${idOf(file)}/chunks/0%00`,
      `${filesOf(e1)}/${idOf(file)}/chunks/1e0`,
      `${filesOf(e1)}/${idOf(file)}/chunks/99999999999999999999`,
      `${filesOf(e1)}/%27%20OR%201=1--/chunks/0`,
    ])
      expect([path, (await call(t, "t-max", "GET", path))[0]]).toEqual([path, 404]);
  });
});

describe("attack: reading the server's database", () => {
  it("finds neither a file's name, type or content nor its exact size", async () => {
    const { t, db } = attachmentSetup();
    const file = sealed(300_001);
    await bueroWithFiles(t, file);
    const rows = db
      .all<{ name: string }>(sql`select name from sqlite_master where type = 'table'`)
      .flatMap(({ name }) => db.all<Record<string, unknown>>(sql.raw(`select * from "${name}"`)));
    const values = rows.flatMap((row) => Object.values(row));
    const holds = (needle: Uint8Array | string) =>
      values.some((value) =>
        Buffer.from(value instanceof Uint8Array ? value : String(value)).includes(needle),
      );
    expect(holds(file.bytes.subarray(0, 32))).toBe(false);
    for (const word of ["Lizenz", "application/pdf", "300001"])
      expect([word, holds(word)]).toEqual([word, false]);
    // What it does hold: the padded length, and the ID the entry's ciphertext names
    expect(holds(String(file.length))).toBe(true);
    expect(holds(idOf(file))).toBe(true);
  });
});
