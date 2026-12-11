/**
 * Writes log-v2.json: test vectors for the membership log's entries of version 2 (P-06: a vault's
 * rename and deletion, packages/core/src/membership/log-entry.ts), computed without the code under
 * test: Ed25519 from libsodium, SHA-512/256 from node:crypto; only the encoding of F-04 (encode)
 * is shared, and box-v1.json pins it against libsodium already.
 * Dev only; run with `bun packages/crypto/vectors/generate-log-v2.ts` after a deliberate format
 * change.
 */
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import sodium from "libsodium-wrappers-sumo";
import { encode } from "../src/encoding.ts";

await sodium.ready;
const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");
const bytes = (length: number, start: number) =>
  Uint8Array.from({ length }, (_, index) => (start + index) & 0xff);
const sha512_256 = (data: Uint8Array) =>
  new Uint8Array(createHash("sha512-256").update(data).digest());

const cases = [
  { name: "Jonas renames Büro", action: "rename", start: 0x10, seq: 3, epoch: 0, named: true },
  {
    name: "a rename after a key rotation",
    action: "rename",
    start: 0x50,
    seq: 9,
    epoch: 2,
    named: true,
  },
  {
    name: "Jonas deletes the vault",
    action: "delete",
    start: 0x90,
    seq: 4,
    epoch: 0,
    named: false,
  },
];

const vectors = cases.map(({ name, action, start, seq, epoch, named }) => {
  const seed = bytes(32, start);
  const signer = sodium.crypto_sign_seed_keypair(seed);
  const vaultId = bytes(16, start + 1);
  const signerId = bytes(16, start + 2);
  const prevHash = bytes(32, start + 3);
  // The sealed name is opaque here: the entry commits to its bytes, whatever they are
  const sealedName = named ? bytes(47, start + 4) : new Uint8Array();
  const nameCommitment = named ? sha512_256(sealedName) : new Uint8Array();
  const time = 1_800_000_000 + seq;
  const empty = new Uint8Array();
  const entry = encode(
    "kennwort/log/v2",
    vaultId,
    seq,
    prevHash,
    epoch,
    action,
    signerId,
    empty,
    "",
    0,
    empty,
    time,
    signerId,
    prevHash,
    nameCommitment,
  );
  const signature = new Uint8Array([
    0x01,
    ...sodium.crypto_sign_detached(encode("kennwort/sig/v1", "log", entry), signer.privateKey),
  ]);
  return {
    name,
    action,
    seed: hex(seed),
    publicKey: hex(signer.publicKey),
    vaultId: hex(vaultId),
    signerId: hex(signerId),
    seq,
    prevHash: hex(prevHash),
    epoch,
    time,
    sealedName: hex(sealedName),
    nameCommitment: hex(nameCommitment),
    entry: hex(entry),
    signature: hex(signature),
    hash: hex(sha512_256(new Uint8Array([...entry, ...signature]))),
  };
});

writeFileSync(
  join(import.meta.dirname, "log-v2.json"),
  `${JSON.stringify({ entries: vectors }, null, 2)}\n`,
);
