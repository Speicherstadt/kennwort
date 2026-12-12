/**
 * Who may take a notice of a new device away (issue #196, docs/sicherheitsdesign.md P-04). The
 * device the notice warns of holds a session of the account the moment the notice is written; if
 * it could mark the notice read or delete it, the person would never see it.
 *
 * A notice of a new device is held for seven days. While an account has held notices, only a
 * device it knew before the oldest of them takes any of them away: not the device that one warns
 * of, no device that came after it (it would clear the notices of those that follow), and no
 * session that names no device. The oldest held notice ends in one of two ways: after seven days,
 * so that someone who has only a new device left is not stuck with it, or when such an older
 * device deletes it, which is the person's word that the new one is theirs. Then the next one is
 * the oldest.
 *
 * Nothing else takes a held notice away either: pruning never drops the oldest and bounds the
 * later ones among themselves, and the list always shows it (notify.ts, routes.ts). Otherwise the
 * new device would bury it under notices it can make itself.
 */
import { and, eq, gt, lte, min, ne, or, type SQL } from "drizzle-orm";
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

/** When the account's oldest held notice was written; nothing while it has none */
export const oldestHeld = (db: Db, accountId: string, at: number) =>
  db
    .select({ createdAt: min(notifications.createdAt) })
    .from(notifications)
    .where(and(eq(notifications.accountId, accountId), withinHold(at)))
    .get()?.createdAt ?? undefined;

/**
 * The rule for one session at one time: `holds` for a row that was read, `free` as the same rule
 * for a query. A device carries the time of its own notice (devices.ts), so "known before" is
 * strict.
 */
export const newDeviceHold = (db: Db, session: Session, at: number) => {
  const since = knownSince(db, session);
  const oldest = oldestHeld(db, session.accountId, at);
  const trusted = oldest === undefined || (since !== undefined && since < oldest);
  const holds = (row: { kind: string; createdAt: number }) =>
    !trusted && row.kind === "new-device" && at - row.createdAt < NEW_DEVICE_HOLD_MS;
  const free: SQL | undefined = trusted
    ? undefined
    : or(
        ne(notifications.kind, "new-device"),
        lte(notifications.createdAt, at - NEW_DEVICE_HOLD_MS),
      );
  return { holds, free };
};
