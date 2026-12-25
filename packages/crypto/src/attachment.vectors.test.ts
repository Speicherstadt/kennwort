import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import vectors from "../vectors/attachment-v1.json" with { type: "json" };
import { openAttachment, sealAttachmentWith } from "./attachment.ts";
import { fromHex, hex } from "./test-helpers.ts";

const hash = (bytes: Uint8Array) => createHash("sha512-256").update(bytes).digest("hex");

describe.each(vectors)("F-16 vector: $name (libsodium, node:crypto)", (vector) => {
  const id = fromHex(vector.id);
  const key = fromHex(vector.key);
  const place = { vaultId: fromHex(vector.vaultId), entryId: fromHex(vector.entryId) };
  const file = Uint8Array.from({ length: vector.size }, (_, index) => index % 251);
  const nonces = vector.chunks.map((chunk) => fromHex(chunk.nonce));

  it("seals to the same chunks and digest", () => {
    const { secret, chunks } = sealAttachmentWith({ id, key, nonces }, file, place);
    expect(chunks.map((chunk) => ({ length: chunk.length, hash: hash(chunk) }))).toEqual(
      vector.chunks.map(({ length, hash }) => ({ length, hash })),
    );
    for (const [index, { chunk }] of vector.chunks.entries())
      if (chunk) expect(hex(chunks[index] as Uint8Array)).toBe(chunk);
    expect(hex(secret.digest)).toBe(vector.digest);
    expect(secret.size).toBe(vector.size);
  });

  it("opens to the file with the vector's digest", () => {
    const { chunks } = sealAttachmentWith({ id, key, nonces }, file, place);
    const secret = { id, key, digest: fromHex(vector.digest), size: vector.size };
    const opened = openAttachment(secret, place, chunks);
    expect(opened.ok && hash(opened.value)).toBe(hash(file));
  });
});
