// kennwort/log/v2 (P-06): the entries of a vault's rename and deletion against vectors computed
// with libsodium and node:crypto (packages/crypto/vectors/generate-log-v2.ts)
import { readFileSync } from "node:fs";
import { verify } from "@kennwort/crypto";
import { describe, expect, it } from "vitest";
import { entryBytes, entryHash, type LogFields, signEntry } from "./log-entry.ts";
import { nameCommitment } from "./vault-life.ts";

type Vector = {
  name: string;
  action: "rename" | "delete";
  seed: string;
  publicKey: string;
  vaultId: string;
  signerId: string;
  seq: number;
  prevHash: string;
  epoch: number;
  time: number;
  sealedName: string;
  nameCommitment: string;
  entry: string;
  signature: string;
  hash: string;
};
const file = new URL("../../../crypto/vectors/log-v2.json", import.meta.url);
const vectors = (JSON.parse(readFileSync(file, "utf8")) as { entries: Vector[] }).entries;
const fromHex = (text: string) => Uint8Array.from(Buffer.from(text, "hex"));
const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");

describe.each(vectors)("log v2 vector: $name", (vector) => {
  const fields: LogFields = {
    vaultId: fromHex(vector.vaultId),
    seq: vector.seq,
    prevHash: fromHex(vector.prevHash),
    epoch: vector.epoch,
    action: vector.action,
    accountId: fromHex(vector.signerId),
    fingerprint: new Uint8Array(),
    role: "",
    validUntil: 0,
    vkCommitment: new Uint8Array(),
    time: vector.time,
    signerId: fromHex(vector.signerId),
    lastSeen: fromHex(vector.prevHash),
    nameCommitment: fromHex(vector.nameCommitment),
  };

  it("commits to the sealed name with SHA-512/256", () => {
    if (vector.action === "rename")
      expect(hex(nameCommitment(fromHex(vector.sealedName)))).toBe(vector.nameCommitment);
    else expect(vector.nameCommitment).toBe("");
  });

  it("encodes the entry to the same bytes", () => {
    expect(hex(entryBytes(fields))).toBe(vector.entry);
  });

  it("signs to the same signature and hashes to the same link", () => {
    const signed = signEntry(fromHex(vector.seed), fields);
    expect(hex(signed.signature)).toBe(vector.signature);
    expect(hex(entryHash(signed))).toBe(vector.hash);
    expect(verify(fromHex(vector.publicKey), signed.signature, "log", fromHex(vector.entry))).toBe(
      true,
    );
  });
});
