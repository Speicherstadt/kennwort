/**
 * What the page „Protokoll“ (#184) gets from the open account: the log from the server, the people
 * and vaults this device checked, the head it remembers in the sealed account state (P-20) and the
 * signed entry an export has to leave first.
 */
import type { AuditApi } from "@kennwort/client/session/audit-api.ts";
import type { RecoveryApi } from "@kennwort/client/session/recovery-api.ts";
import type { StateDeps } from "@kennwort/client/session/state-sync.ts";
import {
  type AuditSeen,
  acceptAuditHead,
  encodeBytes,
  laterAuditSeen,
  sameAuditSeen,
} from "@kennwort/core";
import { randomBytes } from "@kennwort/crypto";
import { m } from "@kennwort/ui";
import { download } from "../export/export.ts";
import { lockWatch, meOf, signedAudit } from "../export/export-wiring.ts";
import type { Session } from "../session/session.ts";
import type { VaultStore } from "../vaults/vault-store.ts";
import { peopleOf } from "../vaults/vault-views.ts";
import { AuditPage, type AuditPageDeps } from "./audit-page.tsx";

type Wiring = { api: AuditApi & StateDeps & Pick<RecoveryApi, "auditAction">; session: Session };

export const auditDeps = (
  { api, session }: Wiring,
  store: VaultStore,
  allowed: () => boolean,
): AuditPageDeps => ({
  allowed,
  open: store.reload,
  companyId: () => {
    const companyId = meOf(store, session)?.certificate?.companyId;
    return companyId && encodeBytes(companyId);
  },
  me: () => {
    const accountId = session.opened()?.accountId;
    return accountId && encodeBytes(accountId);
  },
  people: () => peopleOf(store),
  vaults: () => {
    const shown = store.shown();
    if (shown.state !== "ready") return [];
    return shown.vaults.map((v) => ({ id: v.idText, name: v.name ?? m.vaults_unnamed() }));
  },
  vaultName: store.nameOf,
  page: async (place) => {
    const token = session.opened()?.token;
    return token ? api.auditPage(token, place) : undefined;
  },
  seen: () => session.opened()?.state.auditSeen,
  remember: (head) => {
    void session.updateState(api, (state) => ({
      ...state,
      auditSeen: laterAuditSeen(state.auditSeen, head),
    }));
  },
  accept: async (seen, head) => {
    const found: { now?: AuditSeen | undefined; changed: boolean } = { changed: false };
    const saved = await session.updateState(api, (state) => {
      found.now = state.auditSeen;
      found.changed = !sameAuditSeen(state.auditSeen, seen);
      return found.changed
        ? undefined
        : { ...state, auditSeen: acceptAuditHead(state.auditSeen, head) };
    });
    if (saved.ok) return { state: "accepted", seen: acceptAuditHead(seen, head) };
    return saved.error === "refused" && found.changed
      ? { state: "changed", seen: found.now }
      : { state: "failed" };
  },
  watchLock: lockWatch(session),
  sign: signedAudit(api, session, store, "audit-export"),
  save: (file) => download(file),
  now: () => Date.now(),
  newId: () => encodeBytes(randomBytes(16)),
});

/** Einstellungen → „Protokoll“, for the frame */
export const auditPage = (wiring: Wiring, store: VaultStore, allowed: () => boolean) => () => (
  <AuditPage deps={auditDeps(wiring, store, allowed)} />
);
