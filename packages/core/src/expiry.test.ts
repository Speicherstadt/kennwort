import { describe, expect, it } from "vitest";
import {
  dayOf,
  daysUntil,
  EXPIRES_FIELD,
  expiryOf,
  isDay,
  utcDayOf,
  utcSecondsOf,
} from "./expiry.ts";

// #193: „Läuft ab am“ is a field of the entry (P-09) holding a calendar day; the device counts
// the days. Expected values are counted by hand on a calendar.
describe("expiry date of an entry", () => {
  it("takes a calendar day as YYYY-MM-DD and nothing else", () => {
    for (const day of ["2027-01-31", "2028-02-29", "0001-01-01", "9999-12-31"])
      expect(isDay(day)).toBe(true);
    for (const text of [
      "",
      "2027-1-31",
      "2027-02-29",
      "2027-02-30",
      "2027-13-01",
      "2027-00-10",
      "2027-01-00",
      "2027-01-32",
      "31.01.2027",
      "2027-01-31T00:00:00Z",
      " 2027-01-31",
      "2027-01-31 ",
      "x2027-01-31",
    ])
      expect(isDay(text)).toBe(false);
  });

  it("counts the calendar days from today to the day, across months, years and leap days", () => {
    expect(daysUntil("2026-12-11", "2026-12-11")).toBe(0);
    expect(daysUntil("2026-12-12", "2026-12-11")).toBe(1);
    expect(daysUntil("2026-12-10", "2026-12-11")).toBe(-1);
    // 20 days to 31 December, 10 more to 10 January
    expect(daysUntil("2027-01-10", "2026-12-11")).toBe(30);
    // 2028 is a leap year: 28 February, 29 February, 1 March
    expect(daysUntil("2028-03-01", "2028-02-28")).toBe(2);
    expect(daysUntil("2027-03-01", "2027-02-28")).toBe(1);
    // The night the clocks change in Europe has 23 hours; a day is still one day
    expect(daysUntil("2027-03-29", "2027-03-27")).toBe(2);
    expect(daysUntil("2027-12-11", "2026-12-11")).toBe(365);
    // The first century, which Date.UTC would take for 1900 to 1999
    expect(daysUntil("0099-01-02", "0099-01-01")).toBe(1);
    expect(isDay("0099-12-31")).toBe(true);
    // A text that is no day counts as 1970-01-01
    expect(daysUntil("bald", "1970-01-03")).toBe(-2);
    expect(daysUntil("1970-01-03", "heute")).toBe(2);
  });

  it("reads the entry's expiry from its field, only a real day", () => {
    const field = (id: string, value: string) => ({ id, value });
    expect(EXPIRES_FIELD).toBe("expires");
    expect(expiryOf([field("username", "a"), field("expires", "2027-01-31")])).toBe("2027-01-31");
    expect(expiryOf([field("expires", "")])).toBeUndefined();
    expect(expiryOf([field("expires", "bald")])).toBeUndefined();
    expect(expiryOf([field("expiry", "2027-01-31")])).toBeUndefined();
    expect(expiryOf([])).toBeUndefined();
  });

  it("names the day of a moment, on the device's calendar and in UTC", () => {
    // Local parts, whatever the zone the tests run in
    expect(dayOf(new Date(2026, 11, 11, 23, 59))).toBe("2026-12-11");
    expect(dayOf(new Date(2027, 0, 5, 0, 0))).toBe("2027-01-05");
    expect(dayOf(new Date(987, 2, 9, 12))).toBe("0987-03-09");
    expect(utcDayOf(Date.UTC(2027, 0, 31, 23, 59, 59))).toBe("2027-01-31");
    expect(utcDayOf(Date.UTC(2027, 1, 1))).toBe("2027-02-01");
    // 2027-01-31T00:00:00Z, counted with Python's datetime
    expect(utcSecondsOf("2027-01-31")).toBe(1_801_353_600);
    expect(utcSecondsOf("1970-01-02")).toBe(86_400);
    expect(utcSecondsOf("31.01.2027")).toBe(0);
  });
});
