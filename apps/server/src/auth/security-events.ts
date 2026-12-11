/**
 * Security events (issue #196; docs/sicherheitsdesign.md, P-02): what the operator and the company
 * need to see of an attack on a sign-in. For the operator one log line per failed sign-in, try on
 * a locked account and reached limit, with the client's address unless turned off
 * (KENNWORT_LOG_ADDRESSES), so fail2ban can ban it (docs/verwaltung.md). For owners and admins one
 * audit event when a series of failures locks an account; the chain cannot be shortened later, so
 * it gets no address.
 *
 * A line carries only what the server chose or checked: a fixed event name, the address from
 * client-address.ts (the connection's, or the one a trusted proxy appended), the ID of an account
 * that exists, and a route's path. Never what a stranger typed as an account name, and never
 * anything of a body or header.
 */
import { eq } from "drizzle-orm";
import { recordAudit } from "../audit/store.ts";
import type { Db } from "../db/database.ts";
import { accounts } from "../db/schema.ts";
import { type Log, pathForLog } from "../log.ts";
import { LOCKOUT, recentFailures } from "./limits.ts";

export type SecurityEvent =
  | "sign-in-failed"
  | "sign-in-locked"
  | "sign-in-while-locked"
  | "rate-limited";

type Attempt = { accountId: string; address: string };

export type SecurityEvents = {
  /** A sign-in with a wrong key, after its failure was counted; `way` is how it was tried */
  signInFailed: (attempt: Attempt & { way: string; at: number }) => void;
  /** A try on an account that is locked */
  signInWhileLocked: (attempt: Attempt) => void;
  /** A route answered 429 */
  rateLimited: (path: string, address: string) => void;
};

// client-address.ts gives a canonical address or "unknown"; anything else is not written
const ADDRESS = /^[0-9a-f:.]{2,45}$/i;
// A URL's path arrives percent-encoded; one that is not plain ASCII is not written
const PATH = /^[\x21-\x7e]{1,200}$/;

export const createSecurityEvents = (deps: {
  db: Db;
  log: Log;
  /** Whether the lines carry the client's address */
  logAddresses: boolean;
}): SecurityEvents => {
  const { db, log } = deps;
  // The event and the address come first, in this order: the filter in docs/verwaltung.md
  // anchors on them, before anything a client can influence
  const line = (event: SecurityEvent, address: string, more: { account?: string; path?: string }) =>
    log("warn", "security", {
      event,
      address: deps.logAddresses && ADDRESS.test(address) ? address : undefined,
      ...more,
    });
  /** The account as the server knows it; a name nobody has is whatever the client typed */
  const known = (accountId: string) =>
    db.select().from(accounts).where(eq(accounts.id, accountId)).get();
  return {
    signInFailed: ({ accountId, address, way, at }) => {
      const account = known(accountId);
      const named = account ? { account: account.id } : {};
      line("sign-in-failed", address, named);
      // Exactly the failure that locks: until the lock passes, no further one is counted
      if (recentFailures(db, accountId, at) !== LOCKOUT.failures) return;
      line("sign-in-locked", address, named);
      if (account)
        recordAudit(db, {
          companyId: account.companyId,
          time: at,
          actor: account.id,
          action: "sign-in-locked",
          subject: way,
          signature: new Uint8Array(),
        });
    },
    signInWhileLocked: ({ accountId, address }) => {
      const account = known(accountId);
      line("sign-in-while-locked", address, account ? { account: account.id } : {});
    },
    rateLimited: (path, address) => {
      const shown = pathForLog(path);
      line("rate-limited", address, PATH.test(shown) ? { path: shown } : {});
    },
  };
};

/** For routes built without a log, such as in tests of other parts */
export const noSecurityEvents: SecurityEvents = {
  signInFailed: () => {},
  signInWhileLocked: () => {},
  rateLimited: () => {},
};
