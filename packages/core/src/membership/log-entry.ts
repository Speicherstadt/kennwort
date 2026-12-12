/**
 * Entries of the membership log of docs/sicherheitsdesign.md (P-06): one hash chain per vault,
 * every entry signed by its signer.
 *
 *   entry = enc("kennwort/log/v1", vault, seq, prevHash, epoch, action, account, fingerprint, role,
 *               validUntil, vkCommitment, time, signer, lastSeen) ‖ F-03(signer, "log", …)
 *   hash  = SHA-512/256(entry)
 *
 * A rename and a deletion of the vault (issue #177) are entries of version 2: the same fields under
 * their own label, followed by the commitment to the sealed name (empty for a deletion).
 *
 *   entry = enc("kennwort/log/v2", …the fields of v1…, nameCommitment) ‖ F-03(signer, "log", …)
 */
import { DIGEST_LENGTH, digest, encode, sign } from "@kennwort/crypto";

export type Action =
  | "create"
  | "add"
  | "remove"
  | "role"
  | "rotate"
  | "rekey"
  | "rename"
  | "delete";
export type VaultRole = "read" | "edit" | "manage";

export type LogFields = {
  vaultId: Uint8Array;
  seq: number;
  prevHash: Uint8Array;
  epoch: number;
  action: Action;
  accountId: Uint8Array;
  /** Fingerprint of the subject's certified bundle (the new one for rekey); empty for remove */
  fingerprint: Uint8Array;
  role: VaultRole | "";
  /** Unix seconds after which the access ends; 0 for none */
  validUntil: number;
  /** Commitment to the vault key of this epoch (F-02); empty for remove and role */
  vkCommitment: Uint8Array;
  time: number;
  signerId: Uint8Array;
  /** Hash of the newest log state the signer had seen, against forks (E-08) */
  lastSeen: Uint8Array;
  /**
   * SHA-512/256 of the sealed name a rename gives the vault (vault-life.ts); only entries of
   * version 2 sign it, so any other action carries none
   */
  nameCommitment?: Uint8Array | undefined;
};

export type LogEntry = LogFields & { signature: Uint8Array };

export const GENESIS_HASH = new Uint8Array(DIGEST_LENGTH);

/** The actions of version 2: what they sign includes the name commitment */
export const isLifeAction = (action: Action) => action === "rename" || action === "delete";

export const entryBytes = (f: LogFields) => {
  const fields = [
    f.vaultId,
    f.seq,
    f.prevHash,
    f.epoch,
    f.action,
    f.accountId,
    f.fingerprint,
    f.role,
    f.validUntil,
    f.vkCommitment,
    f.time,
    f.signerId,
    f.lastSeen,
  ];
  return isLifeAction(f.action)
    ? encode("kennwort/log/v2", ...fields, f.nameCommitment ?? new Uint8Array())
    : encode("kennwort/log/v1", ...fields);
};

export const signEntry = (signerSecretKey: Uint8Array, fields: LogFields): LogEntry => ({
  ...fields,
  signature: sign(signerSecretKey, "log", entryBytes(fields)),
});

/** SHA-512/256 over the encoded entry followed by its signature, as P-06 defines it */
export const entryHash = (entry: LogEntry) => {
  const bytes = entryBytes(entry);
  const whole = new Uint8Array(bytes.length + entry.signature.length);
  whole.set(bytes);
  whole.set(entry.signature, bytes.length);
  return digest(whole);
};
