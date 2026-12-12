/**
 * Renaming and deleting a vault (P-05, P-06, issue #177): both are entries of the membership log a
 * manager signs (kennwort/log/v2, log-entry.ts). A rename commits to the sealed name, so a client
 * shows only the name the checked log binds and an earlier one the server plays back stands out; a
 * deletion ends the log, so a vault counts as deleted only when a manager signed that.
 *
 *   nameCommitment = SHA-512/256(F-01(VKₑ, name, purpose "vault-name", vault ID, epoch))
 */
import { constantTimeEqual, DIGEST_LENGTH, digest } from "@kennwort/crypto";
import { err, ok, type Result } from "../result.ts";
import { type LogEntry, signEntry } from "./log-entry.ts";
import { openVaultName, sealVaultName } from "./vault-name.ts";
import { type Keyring, nextLink, type Signer } from "./vault-ops.ts";
import type { LogError, LogState } from "./verify-log.ts";

/** The name a log binds: the commitment to its sealed form and the epoch of the key that sealed it */
export type NameBinding = { epoch: number; commitment: Uint8Array };

export const nameCommitment = (sealed: Uint8Array) => digest(sealed);

const lifeEntry = (
  signer: Signer,
  state: LogState,
  vaultId: Uint8Array,
  action: "rename" | "delete",
  commitment: Uint8Array,
  time: number,
) =>
  signEntry(signer.edSecretKey, {
    vaultId,
    ...nextLink(state),
    epoch: state.epoch,
    action,
    accountId: signer.accountId,
    fingerprint: new Uint8Array(),
    role: "",
    validUntil: 0,
    vkCommitment: new Uint8Array(),
    time,
    signerId: signer.accountId,
    nameCommitment: commitment,
  });

/** The vault's new name, sealed under the current key, and the entry that binds it */
export const renameVault = (
  signer: Signer,
  state: LogState,
  ring: Keyring,
  name: string,
  time: number,
) => {
  const sealed = sealVaultName(ring, name);
  return {
    entry: lifeEntry(signer, state, ring.vaultId, "rename", nameCommitment(sealed), time),
    name: sealed,
  };
};

/** The last entry of a vault's log: the server drops its ciphertexts, the clients forget it */
export const deleteVault = (signer: Signer, state: LogState, vaultId: Uint8Array, time: number) =>
  lifeEntry(signer, state, vaultId, "delete", new Uint8Array(), time);

type Life = Pick<LogState, "epoch" | "name" | "deleted">;

/**
 * The state after a rename or a deletion (verifyLog has checked chain, signature and that the
 * signer manages the vault): the entry is about the signer alone, in the current epoch, with a
 * whole commitment for a rename and none for a deletion
 */
export const applyLife = <S extends Life>(state: S, entry: LogEntry): Result<S, LogError> => {
  const plain =
    constantTimeEqual(entry.accountId, entry.signerId) &&
    entry.role === "" &&
    entry.validUntil === 0 &&
    entry.fingerprint.length === 0 &&
    entry.vkCommitment.length === 0;
  if (!plain) return err("bad-action");
  if (entry.epoch !== state.epoch) return err("bad-epoch");
  const commitment = entry.nameCommitment ?? new Uint8Array();
  if (entry.action === "delete")
    return commitment.length === 0 ? ok({ ...state, deleted: true }) : err("bad-action");
  return commitment.length === DIGEST_LENGTH
    ? ok({ ...state, name: { epoch: entry.epoch, commitment } })
    : err("bad-action");
};

export type ServedName = { name: Uint8Array | null; nameEpoch: number | null };

/**
 * The name to show for a vault whose log is checked. Once the log binds a name, only the sealed
 * name it commits to counts, opened with the key of the binding's epoch: anything else is an
 * earlier name played back, or the name held back. A log without a binding is from before names
 * were signed; its name opens as the server serves it (the residual risk of P-05 until the next
 * rename or key rotation). No name at all for whoever lacks the key of that epoch.
 */
export const boundName = (
  state: Pick<LogState, "name">,
  rings: readonly Keyring[],
  served: ServedName,
): Result<string | undefined, "name-rollback"> => {
  const bound = state.name;
  if (bound && !(served.name && constantTimeEqual(nameCommitment(served.name), bound.commitment)))
    return err("name-rollback");
  const epoch = bound ? bound.epoch : served.nameEpoch;
  const ring = rings.find((r) => r.epoch === epoch);
  const name = served.name && ring ? openVaultName(ring, served.name) : undefined;
  return ok(name?.ok ? name.value : undefined);
};
