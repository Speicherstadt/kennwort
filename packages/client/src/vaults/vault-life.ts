/**
 * Renaming and deleting a vault (issue #177, P-05, P-06), as a manager's client does it: each is a
 * signed entry of the vault's log. The server only stores them and checks the rights again;
 * every client reads the name and the deletion from the log it verified (vaults.ts).
 */
import { deleteVault, entryHash, idKey, NAME_LENGTH, renameVault } from "@kennwort/core";
import type { OpenAccount } from "../session/open-account.ts";
import type { Appended } from "../session/vaults-api.ts";
import { personalVaultId, type Vault, type VaultDeps } from "./vaults.ts";

export type LifeError =
  | Exclude<Appended, "ok">
  | "locked"
  | "not-manager"
  | "bad-name"
  /** Someone who left still holds the vault's key: no new name under it (P-11) */
  | "rotation-due"
  | "personal"
  | "name-mismatch";
type Done = { ok: true } | { ok: false; error: LifeError };

const failed = (error: LifeError): Done => ({ ok: false, error });

/** Signed times never go back (P-06): at least the newest entry's time */
const timeFor = (vault: Vault) => Math.max(Math.floor(Date.now() / 1000), vault.log.time);

/** A name as the vault keeps it: trimmed, in NFC, 1 to NAME_LENGTH characters */
export const cleanName = (name: string) => {
  const text = name.normalize("NFC").trim();
  return text.length > 0 && text.length <= NAME_LENGTH ? text : undefined;
};

/** Another name for the vault, sealed under its current key and bound by a signed entry */
export const renameVaultTo = async (
  api: VaultDeps,
  session: OpenAccount,
  vault: Vault,
  name: string,
): Promise<Done> => {
  const opened = session.opened();
  if (!opened) return failed("locked");
  if (vault.role !== "manage") return failed("not-manager");
  if (vault.log.rotationDue) return failed("rotation-due");
  const text = cleanName(name);
  if (text === undefined) return failed("bad-name");
  const signer = { accountId: opened.accountId, edSecretKey: opened.keyBlock.ed.secretKey };
  const made = renameVault(signer, vault.log, vault.ring, text, timeFor(vault));
  const appended = await api.appendLog(opened.token, made.entry, undefined, undefined, made.name);
  return appended === "ok" ? { ok: true } : failed(appended);
};

/** Whether what the person typed is the vault's name as shown: the confirmation of a deletion */
export const confirmsName = (typed: string, shown: string) =>
  typed.normalize("NFC").trim() === shown.normalize("NFC").trim();

/**
 * Deletes the vault for everyone: only a manager, only with the vault's name typed (`shown` for a
 * vault whose name this device cannot read), never the personal vault. The signed entry ends the
 * log; the server then drops the vault's ciphertexts and every client forgets it. This device
 * remembers the log as ended right away, so a server that only pretends to delete and serves the
 * vault as before is caught by the next load (rollback).
 */
export const deleteVaultFor = async (
  api: VaultDeps,
  session: OpenAccount,
  vault: Vault,
  typed: string,
  shown: string | undefined = vault.name,
): Promise<Done> => {
  const opened = session.opened();
  if (!opened) return failed("locked");
  if (vault.role !== "manage") return failed("not-manager");
  if (idKey(personalVaultId(opened)) === idKey(vault.ring.vaultId)) return failed("personal");
  if (shown === undefined || !confirmsName(typed, shown)) return failed("name-mismatch");
  const signer = { accountId: opened.accountId, edSecretKey: opened.keyBlock.ed.secretKey };
  const entry = deleteVault(signer, vault.log, vault.ring.vaultId, timeFor(vault));
  const appended = await api.appendLog(opened.token, entry);
  if (appended !== "ok") return failed(appended);
  await session.updateState(api, (state) => ({
    ...state,
    logs: { ...state.logs, [vault.idText]: { seq: entry.seq, hash: entryHash(entry) } },
  }));
  return { ok: true };
};
