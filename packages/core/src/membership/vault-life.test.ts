// Renaming and deleting a vault (P-05, P-06, issue #177): both are entries of the membership log
// under kennwort/log/v2, signed by a manager. The name is bound by a commitment, the deletion ends
// the log; a name the log does not bind and a deletion nobody signed are attacks.
import { digest, ed25519KeyPair, encode, sign } from "@kennwort/crypto";
import { describe, expect, it } from "vitest";
import {
  anna,
  jonas,
  log,
  logEntries,
  max,
  type Person,
  trust,
  vaultId,
  vaultKey,
} from "../sync/test/fixtures.ts";
import { entryBytes, entryHash, type LogEntry, type LogFields, signEntry } from "./log-entry.ts";
import { boundName, deleteVault, nameCommitment, renameVault } from "./vault-life.ts";
import { openVaultName, sealVaultName } from "./vault-name.ts";
import { nextLink } from "./vault-ops.ts";
import { type LogState, verifyLog } from "./verify-log.ts";

const ring = { vaultId, epoch: 0, vaultKey };
const signerOf = (p: Person) => ({ accountId: p.id, edSecretKey: p.ed.secretKey });
const TIME = 1_800_000_050;
const stateOf = (entries: LogEntry[]): LogState => {
  const checked = verifyLog(vaultId, entries, trust);
  if (!checked.ok) throw new Error(checked.error);
  return checked.value;
};
/** A v2 entry as Jonas would sign it after the fixtures' log, with any field changed */
const life = (fields: Partial<LogFields>, signer: Person = jonas, state: LogState = log) =>
  signEntry(signer.ed.secretKey, {
    vaultId,
    ...nextLink(state),
    epoch: state.epoch,
    action: "rename",
    accountId: signer.id,
    fingerprint: new Uint8Array(),
    role: "",
    validUntil: 0,
    vkCommitment: new Uint8Array(),
    time: TIME,
    signerId: signer.id,
    nameCommitment: new Uint8Array(32).fill(7),
    ...fields,
  });
const errorOf = (entries: LogEntry[]) => {
  const checked = verifyLog(vaultId, entries, trust);
  return checked.ok ? undefined : checked.error;
};

describe("kennwort/log/v2: the entry of a rename and a deletion", () => {
  const renamed = renameVault(signerOf(jonas), log, ring, "Werkstatt", TIME);

  it("encodes the v1 fields and the name commitment under its own label", () => {
    const e = renamed.entry;
    expect(entryBytes(e)).toEqual(
      encode(
        "kennwort/log/v2",
        e.vaultId,
        e.seq,
        e.prevHash,
        e.epoch,
        "rename",
        e.accountId,
        e.fingerprint,
        e.role,
        e.validUntil,
        e.vkCommitment,
        e.time,
        e.signerId,
        e.lastSeen,
        e.nameCommitment as Uint8Array,
      ),
    );
  });

  it("keeps kennwort/log/v1 for every other action, name commitment or not", () => {
    const add = logEntries[1] as LogEntry;
    expect(entryBytes({ ...add, nameCommitment: new Uint8Array(32) })).toEqual(entryBytes(add));
    expect(Buffer.from(entryBytes(add)).includes(Buffer.from("kennwort/log/v1"))).toBe(true);
    expect(Buffer.from(entryBytes(renamed.entry)).includes(Buffer.from("kennwort/log/v1"))).toBe(
      false,
    );
  });

  it("commits to the sealed name with SHA-512/256", () => {
    expect(renamed.entry.nameCommitment).toEqual(digest(renamed.name));
    expect(nameCommitment(renamed.name)).toEqual(digest(renamed.name));
    expect(openVaultName(ring, renamed.name)).toEqual({ ok: true, value: "Werkstatt" });
  });

  it("is signed by the manager, about no member, in the log's epoch and after its newest entry", () => {
    const e = renamed.entry;
    expect([e.action, e.seq, e.epoch, e.role, e.validUntil, e.time]).toEqual([
      "rename",
      3,
      0,
      "",
      0,
      TIME,
    ]);
    expect([e.accountId, e.signerId]).toEqual([jonas.id, jonas.id]);
    expect([e.prevHash, e.lastSeen]).toEqual([log.hash, log.hash]);
    expect([e.fingerprint.length, e.vkCommitment.length]).toEqual([0, 0]);
    const d = deleteVault(signerOf(jonas), log, vaultId, TIME);
    expect([d.action, d.seq, d.epoch, d.role, d.validUntil, d.time]).toEqual([
      "delete",
      3,
      0,
      "",
      0,
      TIME,
    ]);
    expect([d.accountId, d.signerId, d.vaultId]).toEqual([jonas.id, jonas.id, vaultId]);
    expect([d.prevHash, d.lastSeen]).toEqual([log.hash, log.hash]);
    expect([d.fingerprint.length, d.vkCommitment.length, d.nameCommitment?.length]).toEqual([
      0, 0, 0,
    ]);
  });
});

describe("verifyLog: a rename", () => {
  const renamed = renameVault(signerOf(jonas), log, ring, "Werkstatt", TIME);

  it("binds the name of the epoch; a later rename replaces it", () => {
    expect(log.name).toBeUndefined();
    const first = stateOf([...logEntries, renamed.entry]);
    expect(first.name).toEqual({ epoch: 0, commitment: digest(renamed.name) });
    expect([first.seq, first.deleted, first.members.size]).toEqual([3, false, 3]);
    expect(first.members.get(Buffer.from(jonas.id).toString("hex"))?.role).toBe("manage");
    const again = renameVault(signerOf(jonas), first, ring, "Lager", TIME + 1);
    const second = stateOf([...logEntries, renamed.entry, again.entry]);
    expect(second.name).toEqual({ epoch: 0, commitment: digest(again.name) });
  });

  it("is refused from an editor, a reader and a stranger (E-06)", () => {
    for (const person of [anna, max]) {
      const made = renameVault(signerOf(person), log, ring, "Meins", TIME);
      expect(errorOf([...logEntries, made.entry])).toBe("not-manager");
    }
  });

  it("is refused when the signature does not cover the name commitment (E-06)", () => {
    const other = { ...renamed.entry, nameCommitment: new Uint8Array(32).fill(9) };
    expect(errorOf([...logEntries, other])).toBe("bad-signature");
    // Signed as v1 would encode it: the commitment would hang on unsigned
    const { nameCommitment: _, ...fields } = renamed.entry;
    const v1 = encode(
      "kennwort/log/v1",
      fields.vaultId,
      fields.seq,
      fields.prevHash,
      fields.epoch,
      fields.action,
      fields.accountId,
      fields.fingerprint,
      fields.role,
      fields.validUntil,
      fields.vkCommitment,
      fields.time,
      fields.signerId,
      fields.lastSeen,
    );
    const downgraded = { ...renamed.entry, signature: sign(jonas.ed.secretKey, "log", v1) };
    expect(errorOf([...logEntries, downgraded])).toBe("bad-signature");
  });

  it("takes only a whole commitment, about the signer alone, in the current epoch", () => {
    const bad = (fields: Partial<LogFields>) => errorOf([...logEntries, life(fields)]);
    expect(bad({})).toBeUndefined();
    expect(bad({ nameCommitment: new Uint8Array() })).toBe("bad-action");
    expect(bad({ nameCommitment: new Uint8Array(31) })).toBe("bad-action");
    expect(bad({ nameCommitment: new Uint8Array(33) })).toBe("bad-action");
    expect(errorOf([...logEntries, (({ nameCommitment: _, ...e }) => e)(life({}))])).toBe(
      "bad-signature",
    );
    expect(bad({ accountId: anna.id })).toBe("bad-action");
    expect(bad({ role: "manage" })).toBe("bad-action");
    expect(bad({ validUntil: 1 })).toBe("bad-action");
    expect(bad({ fingerprint: new Uint8Array(32) })).toBe("bad-action");
    expect(bad({ vkCommitment: new Uint8Array(32) })).toBe("bad-action");
    expect(bad({ epoch: 1 })).toBe("bad-epoch");
  });

  it("refuses a name commitment on any other action: v1 does not sign it", () => {
    const role = signEntry(jonas.ed.secretKey, {
      vaultId,
      ...nextLink(log),
      epoch: 0,
      action: "role",
      accountId: anna.id,
      fingerprint: new Uint8Array(),
      role: "read",
      validUntil: 0,
      vkCommitment: new Uint8Array(),
      time: TIME,
      signerId: jonas.id,
    });
    expect(errorOf([...logEntries, role])).toBeUndefined();
    expect(errorOf([...logEntries, { ...role, nameCommitment: new Uint8Array() }])).toBeUndefined();
    expect(errorOf([...logEntries, { ...role, nameCommitment: new Uint8Array(32) }])).toBe(
      "bad-action",
    );
  });

  it("keeps the binding through later entries of other kinds", () => {
    const first = stateOf([...logEntries, renamed.entry]);
    const role = signEntry(jonas.ed.secretKey, {
      vaultId,
      ...nextLink(first),
      epoch: 0,
      action: "role",
      accountId: anna.id,
      fingerprint: new Uint8Array(),
      role: "read",
      validUntil: 0,
      vkCommitment: new Uint8Array(),
      time: TIME + 1,
      signerId: jonas.id,
    });
    expect(stateOf([...logEntries, renamed.entry, role]).name).toEqual(first.name);
  });
});

describe("verifyLog: a deletion", () => {
  const deleted = deleteVault(signerOf(jonas), log, vaultId, TIME);

  it("marks the log as deleted and keeps who was a member", () => {
    expect(log.deleted).toBe(false);
    const state = stateOf([...logEntries, deleted]);
    expect([state.deleted, state.seq, state.members.size]).toEqual([true, 3, 3]);
    expect(state.hash).toEqual(entryHash(deleted));
  });

  it("is refused from an editor and a reader (E-06)", () => {
    for (const person of [anna, max])
      expect(errorOf([...logEntries, deleteVault(signerOf(person), log, vaultId, TIME)])).toBe(
        "not-manager",
      );
  });

  it("is refused under a signature of someone else (E-06)", () => {
    const stranger = ed25519KeyPair(new Uint8Array(32).fill(0x77));
    const forged = { ...deleted, signature: sign(stranger.secretKey, "log", entryBytes(deleted)) };
    expect(errorOf([...logEntries, forged])).toBe("bad-signature");
  });

  it("takes only the plain entry: about the signer, no name, the current epoch", () => {
    const bad = (fields: Partial<LogFields>) =>
      errorOf([
        ...logEntries,
        life({ action: "delete", nameCommitment: new Uint8Array(), ...fields }),
      ]);
    expect(bad({})).toBeUndefined();
    expect(bad({ nameCommitment: new Uint8Array(32) })).toBe("bad-action");
    expect(bad({ accountId: anna.id })).toBe("bad-action");
    expect(bad({ role: "manage" })).toBe("bad-action");
    expect(bad({ validUntil: 1 })).toBe("bad-action");
    expect(bad({ fingerprint: new Uint8Array(32) })).toBe("bad-action");
    expect(bad({ vkCommitment: new Uint8Array(32) })).toBe("bad-action");
    expect(bad({ epoch: 1 })).toBe("bad-epoch");
    const { nameCommitment: _, ...absent } = life({
      action: "delete",
      nameCommitment: new Uint8Array(),
    });
    expect(errorOf([...logEntries, absent])).toBeUndefined();
  });

  it("ends the log: nothing follows it, not even from a manager", () => {
    const state = stateOf([...logEntries, deleted]);
    const after = renameVault(signerOf(jonas), state, ring, "Zurück", TIME + 1);
    expect(errorOf([...logEntries, deleted, after.entry])).toBe("bad-action");
    const twice = deleteVault(signerOf(jonas), state, vaultId, TIME + 1);
    expect(errorOf([...logEntries, deleted, twice])).toBe("bad-action");
  });

  it("is a rollback when the log comes back without it (E-07)", () => {
    const state = stateOf([...logEntries, deleted]);
    const remembered = { seq: state.seq, hash: state.hash };
    expect(verifyLog(vaultId, logEntries, trust, remembered)).toEqual({
      ok: false,
      error: "rollback",
    });
  });
});

describe("boundName: the name a client shows", () => {
  const renamed = renameVault(signerOf(jonas), log, ring, "Werkstatt", TIME);
  const state = stateOf([...logEntries, renamed.entry]);
  const served = (name: Uint8Array | null, nameEpoch: number | null = 0) => ({ name, nameEpoch });

  it("opens the name the log binds", () => {
    expect(boundName(state, [ring], served(renamed.name))).toEqual({
      ok: true,
      value: "Werkstatt",
    });
  });

  it("refuses an earlier name the server plays back", () => {
    const old = sealVaultName(ring, "Büro");
    expect(boundName(state, [ring], served(old))).toEqual({ ok: false, error: "name-rollback" });
  });

  it("refuses a bound name the server holds back", () => {
    expect(boundName(state, [ring], served(null, null))).toEqual({
      ok: false,
      error: "name-rollback",
    });
  });

  it("opens with the key of the epoch the log names, whatever the server says", () => {
    const later = { vaultId, epoch: 1, vaultKey: new Uint8Array(32).fill(0x66) };
    expect(boundName(state, [later, ring], served(renamed.name, 1))).toEqual({
      ok: true,
      value: "Werkstatt",
    });
  });

  it("has no name without the key of that epoch, as a member who came later", () => {
    const later = { vaultId, epoch: 1, vaultKey: new Uint8Array(32).fill(0x66) };
    expect(boundName(state, [later], served(renamed.name))).toEqual({ ok: true, value: undefined });
  });

  it("has no name when the bound text is no clean name", () => {
    const junk = new Uint8Array(60).fill(1);
    const bound = { ...state, name: { epoch: 0, commitment: digest(junk) } };
    expect(boundName(bound, [ring], served(junk))).toEqual({ ok: true, value: undefined });
  });

  it("reads a name from before the log bound names by the epoch the server names", () => {
    const old = sealVaultName(ring, "Büro");
    expect(boundName(log, [ring], served(old, 0))).toEqual({ ok: true, value: "Büro" });
    expect(boundName(log, [ring], served(old, 1))).toEqual({ ok: true, value: undefined });
    expect(boundName(log, [ring], served(null, null))).toEqual({ ok: true, value: undefined });
    expect(boundName(log, [ring], served(new Uint8Array(60), 0))).toEqual({
      ok: true,
      value: undefined,
    });
  });
});
