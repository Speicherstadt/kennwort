/**
 * How the app words an entry's expiry (#193): the day as a date in the app's language, and the
 * reminder under „Zum Ändern“ and in the security overview
 */
import type { ShownEntry } from "@kennwort/client/entries/entries.ts";
import { isDay, utcSecondsOf } from "@kennwort/core";
import { getLocale, m } from "@kennwort/ui";

/** A day (YYYY-MM-DD) as a date; a text that is no day (another app's) as it is */
export const shownDay = (day: string) =>
  isDay(day)
    ? new Intl.DateTimeFormat(getLocale(), { dateStyle: "medium", timeZone: "UTC" }).format(
        utcSecondsOf(day) * 1000,
      )
    : day;

/** When the entry expires or expired, for an entry „Zum Ändern“ counted the days of */
export const expiryNote = (entry: ShownEntry): string => {
  const days = entry.expiresIn ?? 0;
  const date = shownDay(entry.expires ?? "");
  if (days < 0) return m.expiry_past({ date });
  if (days === 0) return m.expiry_today();
  return days === 1 ? m.expiry_tomorrow({ date }) : m.expiry_in_days({ days, date });
};
