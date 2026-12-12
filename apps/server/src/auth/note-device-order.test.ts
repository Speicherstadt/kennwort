// Review of #196: a device counts as known before a notice only if its first sign-in is earlier
// than the notice (notifications/held.ts). Its own notice and its own first sign-in must
// therefore never be in that order, on a clock that moves between any two readings.
import { expect, it } from "bun:test";
import { migrate, openDatabase } from "../db/database.ts";
import { accounts, companies, knownDevices, notifications } from "../db/schema.ts";
import { type AccountEvent, createNotifier } from "../notifications/notify.ts";
import { createHub } from "../sync/hub.ts";
import { DEVICE_HEADER, DEVICE_NAME_HEADER, noteDevice } from "./devices.ts";

it("a new device is never known from before its own notice, on a running clock", () => {
  const db = openDatabase(":memory:");
  migrate(db);
  db.insert(companies).values({ id: "weber", createdAt: 1 }).run();
  db.insert(accounts)
    .values({ id: "jonas", companyId: "weber", role: "owner", createdAt: 1 })
    .run();
  let time = 1_800_000_000_000;
  const now = () => (time += 1);
  const notify = createNotifier({ db, now, hub: createHub<AccountEvent>() });
  const headers = new Headers({
    [DEVICE_HEADER]: "AQEBAQEBAQEBAQEBAQEBAQ",
    [DEVICE_NAME_HEADER]: encodeURIComponent("Chrome · Android"),
  });
  noteDevice({ db, now, notify }, "jonas", headers);
  const [known] = db.select().from(knownDevices).all();
  const [notice] = db.select().from(notifications).all();
  expect(notice?.kind).toBe("new-device");
  expect(known?.firstSeenAt).toBeGreaterThanOrEqual(notice?.createdAt ?? Number.NaN);
  // One reading of the clock for both: the rule does not hang on which is written first
  expect(known?.firstSeenAt).toBe(notice?.createdAt ?? Number.NaN);
});
