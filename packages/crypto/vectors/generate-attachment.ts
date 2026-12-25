/**
 * Writes attachment-v1.json (F-16), computed without the code under test: XChaCha20-Poly1305 from
 * libsodium and SHA-512/256 from node:crypto, with the F-04 encoding written out by hand. A file
 * is given by its size, its byte at position i being i mod 251, and a chunk by its hash, so that
 * the vectors stay small; a short file's chunk is there in full. Dev only; run with
 * `bun packages/crypto/vectors/generate-attachment.ts`.
 */
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import sodium from "libsodium-wrappers-sumo";

await sodium.ready;
const CHUNK = 1_048_576;
const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");
const bytes = (length: number, start: number) =>
  Uint8Array.from({ length }, (_, index) => (start + index) & 0xff);
const utf8 = (text: string) => new TextEncoder().encode(text);
const hash = (data: Uint8Array) => createHash("sha512-256").update(data).digest();
const number = (value: number) => {
  const out = Buffer.alloc(8);
  out.writeBigUInt64BE(BigInt(value));
  return out;
};
/** enc(t₁, …, tₙ) of F-04: each part as a 4-byte big-endian length and its bytes */
const enc = (...parts: Uint8Array[]) =>
  Buffer.concat(
    parts.flatMap((part) => {
      const length = Buffer.alloc(4);
      length.writeUInt32BE(part.length);
      return [length, Buffer.from(part)];
    }),
  );

const cases = [
  { name: "empty file, one empty chunk", size: 0, count: 1 },
  { name: "a short file", size: 20, count: 1 },
  { name: "exactly one full chunk, the last", size: CHUNK, count: 1 },
  { name: "one byte more than a chunk", size: CHUNK + 1, count: 2 },
  { name: "exactly two full chunks, no empty one after them", size: 2 * CHUNK, count: 2 },
];

const vector = ({ name, size, count }: (typeof cases)[number], at: number) => {
  const [vaultId, entryId, id] = [bytes(16, at), bytes(16, 0x20 + at), bytes(16, 0x40 + at)];
  const key = bytes(32, 0x60 + at);
  const file = Uint8Array.from({ length: size }, (_, index) => index % 251);
  const nonces = Array.from({ length: count }, (_, index) => bytes(24, 0x90 + at + index * 24));
  const chunks = nonces.map((nonce, index) => {
    const aad = enc(
      utf8("kennwort/box/v1"),
      utf8("attachment"),
      number(1),
      vaultId,
      entryId,
      id,
      number(index),
      number(index === count - 1 ? 1 : 0),
    );
    const sealed = sodium.crypto_aead_xchacha20poly1305_ietf_encrypt(
      file.subarray(index * CHUNK, (index + 1) * CHUNK),
      aad,
      null,
      nonce,
      key,
    );
    return Buffer.concat([Buffer.of(0x01), nonce, sealed]);
  });
  return {
    name,
    vaultId: hex(vaultId),
    entryId: hex(entryId),
    id: hex(id),
    key: hex(key),
    size,
    chunks: chunks.map((chunk, index) => ({
      nonce: hex(nonces[index] as Uint8Array),
      length: chunk.length,
      hash: hex(hash(chunk)),
      ...(chunk.length < 100 ? { chunk: hex(chunk) } : {}),
    })),
    digest: hex(hash(enc(utf8("kennwort/attachment/v1"), ...chunks.map(hash)))),
  };
};

writeFileSync(
  join(import.meta.dirname, "attachment-v1.json"),
  `${JSON.stringify(cases.map(vector), null, 2)}\n`,
);
