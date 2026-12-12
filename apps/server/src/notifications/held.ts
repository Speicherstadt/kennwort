/**
 * Who may take a notice of a new device away (issue #196, docs/sicherheitsdesign.md P-04). The
 * device the notice warns of holds a session of the account the moment the notice is written; if
 * it could mark the notice read or delete it, the person would never see it. So for seven days
 * only a device the account knew before the notice may do that: not the new device itself, not a
 * second new one that signs in after it, and not a session that names no device. After that any
 * session may, so that someone who has only a new device left is not stuck with the notice.
 * While it is held, nothing else takes the notice away either: pruning and the list's limit count
 * such notices apart (notify.ts, routes.ts), or the new device would bury it under notices it
 * can make itself.
 */
import { and, eq, gt, lte, ne, or, type SQL } from "drizzle-orm";
import type { Db } from "../db/database.ts";
import { deviceSessions, knownDevices, notifications } from "../db/schema.ts";

export const NEW_DEVICE_HOLD_MS = 7 * 24 * 60 * 60 * 1000;

/** A notice of a new device that is still within the hold, whoever asks */
export const withinHold = (at: number) =>
  and(eq(notifications.kind, "new-device"), gt(notifications.createdAt, at - NEW_DEVICE_HOLD_MS));

type Session = { accountId: string; sessionId?: string | undefined };

/** Since when the account has known the session's device; nothing for a session without one */
const knownSince = (db: Db, { accountId, sessionId }: Session) =>
  db
    .select({ since: knownDevices.firstSeenAt })
    .from(deviceSessions)
    .innerJoin(
      knownDevices,
      and(
        eq(knownDevices.accountId, deviceSessions.accountId),
        eq(knownDevices.deviceId, deviceSessions.deviceId),
      ),
    )
    .where(
      and(eq(deviceSessions.sessionId, sessionId ?? ""), eq(deviceSessions.accountId, accountId)),
    )
    .get()?.since;

/**
 * The rule for one session at one time: `holds` for a row that was read, `free` as the same rule
 * for a query. A device is known from after its own notice (devices.ts writes the notice first),
 * so "known before" is strict.
 */
export const newDeviceHold = (db: Db, session: Session, at: number) => {
  const since = knownSince(db, session);
  const holds = (row: { kind: string; createdAt: number }) =>
    row.kind === "new-device" &&
    at - row.createdAt < NEW_DEVICE_HOLD_MS &&
    !(since !== undefined && since < row.createdAt);
  const free: SQL | undefined = or(
    ne(notifications.kind, "new-device"),
    lte(notifications.createdAt, at - NEW_DEVICE_HOLD_MS),
    ...(since === undefined ? [] : [gt(notifications.createdAt, since)]),
  );
  return { holds, free };
};
