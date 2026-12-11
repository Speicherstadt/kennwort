/** Who hears of an event (K-602): read from what the server stores anyway, by account ID */

import type { NotificationKind } from "@kennwort/core";
import { and, eq, inArray, isNull } from "drizzle-orm";
import type { Db } from "../db/database.ts";
import { accounts, companies } from "../db/schema.ts";
import type { Notify } from "./notify.ts";

type Role = "owner" | "admin" | "member";

/** The company's accounts still in, all of them or those with one of the roles */
export const companyAccounts = (
  db: Db,
  companyId: string,
  roles: readonly Role[] = ["owner", "admin", "member"],
) =>
  db
    .select({ id: accounts.id })
    .from(accounts)
    .where(
      and(
        eq(accounts.companyId, companyId),
        inArray(accounts.role, [...roles]),
        isNull(accounts.leftAt),
      ),
    )
    .all()
    .map((row) => row.id);

/**
 * What concerns whoever runs the server (a new release, a backup in trouble): one notification of
 * the kind to the owners and admins of every company on it, never to members. Gives how many
 * accounts that were: none on a server where no company is set up yet.
 */
export const notifyOperators = (db: Db, notify: Notify, kind: NotificationKind) => {
  const events = db
    .select({ id: companies.id })
    .from(companies)
    .all()
    .map(({ id }) => ({
      companyId: id,
      recipients: companyAccounts(db, id, ["owner", "admin"]),
      kind,
    }));
  for (const event of events) notify(event);
  return events.reduce((told, event) => told + event.recipients.length, 0);
};
