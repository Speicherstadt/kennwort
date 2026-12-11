/**
 * An entry's expiry date (#193): „Läuft ab am“ is a field of the content like any other (P-09),
 * with the fixed ID `expires` and a calendar day as `YYYY-MM-DD`, so the server never sees it, an
 * older client keeps it as a text field, and no format changes. The device counts the days.
 */

/** The ID of the field every entry type has for its expiry day (entry-types.ts, import/entry.ts) */
export const EXPIRES_FIELD = "expires";

// Not anchored: utcOf compares the day it reads with the whole text, so nothing may surround it
const DAY = /(\d{4})-(\d{2})-(\d{2})/;
const MS_PER_DAY = 86_400_000;

const pad = (value: number, length: number) => String(value).padStart(length, "0");
const dayText = (year: number, month: number, day: number) =>
  `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}`;

/** The start of the day in UTC as milliseconds since 1970, or undefined if the text is no day */
const utcOf = (text: string): number | undefined => {
  const parts = DAY.exec(text);
  if (!parts) return undefined;
  const [year, month, day] = [Number(parts[1]), Number(parts[2]), Number(parts[3])];
  // setUTCFullYear, as Date.UTC takes the years 0 to 99 for 1900 to 1999
  const time = new Date(0).setUTCFullYear(year, month - 1, day);
  // A day the calendar does not have (31 February) would roll over into the next month
  return utcDayOf(time) === text ? time : undefined;
};

/** The calendar day of a moment in UTC, as KeePass keeps an expiry time */
export const utcDayOf = (time: number): string => {
  const date = new Date(time);
  return dayText(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
};

/** The calendar day of a moment on this device, in its own time zone */
export const dayOf = (date: Date): string =>
  dayText(date.getFullYear(), date.getMonth() + 1, date.getDate());

/** Whether the text is a day of the calendar written as `YYYY-MM-DD` */
export const isDay = (text: string): boolean => utcOf(text) !== undefined;

/** The start of a day in UTC in Unix seconds, as KDBX writes an expiry; 0 if the text is no day */
export const utcSecondsOf = (day: string): number => (utcOf(day) ?? 0) / 1000;

/** The day an entry with these fields expires, if it names one */
export const expiryOf = (fields: readonly { id: string; value: string }[]): string | undefined => {
  const field = fields.find(({ id }) => id === EXPIRES_FIELD);
  return field && isDay(field.value) ? field.value : undefined;
};

/**
 * Calendar days from `today` to `day`, both `YYYY-MM-DD`: 0 on the day itself, negative after it.
 * Counted between the days' starts in UTC, so a night with a clock change is still one day; a
 * text that is no day counts as 1970-01-01.
 */
export const daysUntil = (day: string, today: string): number =>
  ((utcOf(day) ?? 0) - (utcOf(today) ?? 0)) / MS_PER_DAY;
