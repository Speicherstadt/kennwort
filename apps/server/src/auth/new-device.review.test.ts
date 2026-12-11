// Review of #196: the notification of a new device, where a device was turned away before and
// where an account is new
import { describe, expect, it } from "bun:test";
import { encodeBytes, signInWithPassphrase } from "@kennwort/core";
import { eq } from "drizzle-orm";
import { knownDevices, notifications } from "../db/schema.ts";
import { oidcWeber } from "../testing/oidc-setup.ts";
import { ownerWithKeys, quick } from "../testing/owner-with-keys.ts";
import { DEVICE_HEADER, DEVICE_NAME_HEADER } from "./devices.ts";

const CODE = "setup-code-of-weber-haustechnik";
const PASSPHRASE = "Heizung-Wasser-Licht-Kupfer";
const LAPTOP = "AAAAAAAAAAAAAAAAAAAAAA";
const STRANGE_PHONE = "AQEBAQEBAQEBAQEBAQEBAQ";
type Owner = Awaited<ReturnType<typeof ownerWithKeys>>;
type Device = { id: string; name: string | null; current: boolean };

const signInFrom = async (owner: Owner, deviceId: string, name: string) => {
  const headers = { [DEVICE_HEADER]: deviceId, [DEVICE_NAME_HEADER]: encodeURIComponent(name) };
  const result = await signInWithPassphrase(
    async (path, body) => {
      const answer = await owner.setup.request(path, { body, headers });
      return { status: answer.status, json: await answer.json() };
    },
    owner.owner.accountId,
    PASSPHRASE,
    owner.owner.secretKey,
    quick,
  );
  if (!result.ok) throw new Error(result.error);
  return result.token;
};

const newDeviceNotes = (owner: Owner) =>
  owner.setup.db
    .select()
    .from(notifications)
    .all()
    .filter((row) => row.kind === "new-device");

describe("a device the person signed out (#196)", () => {
  it("attack: is new again when it signs in after another device signed it out", async () => {
    const owner = await ownerWithKeys(CODE, PASSPHRASE);
    const laptop = await signInFrom(owner, LAPTOP, "Firefox · Linux");
    // Someone with Jonas's passphrase and Secret Key signs in; Jonas hears of it ...
    const strange = await signInFrom(owner, STRANGE_PHONE, "Chrome · Android");
    expect(newDeviceNotes(owner)).toHaveLength(2);
    // ... and does what the notice says: he signs that device out in the device list
    const listed = await owner.setup.request("/api/devices", { token: laptop });
    const { devices } = (await listed.json()) as { devices: Device[] };
    const phone = devices.find((device) => device.name === "Chrome · Android");
    const removed = await owner.setup.request(`/api/devices/${phone?.id}`, {
      method: "DELETE",
      token: laptop,
    });
    expect(removed.status).toBe(200);
    expect((await owner.setup.request("/api/devices", { token: strange })).status).toBe(401);
    // The device comes back with the same ID: Jonas has to hear of it again
    await signInFrom(owner, STRANGE_PHONE, "Chrome · Android");
    expect(newDeviceNotes(owner)).toHaveLength(3);
    // His own laptop, which signed nobody but the phone out, is still known
    await signInFrom(owner, LAPTOP, "Firefox · Linux");
    expect(newDeviceNotes(owner)).toHaveLength(3);
  });

  it("cannot make another account forget a device", async () => {
    const owner = await ownerWithKeys(CODE, PASSPHRASE);
    const laptop = await signInFrom(owner, LAPTOP, "Firefox · Linux");
    const listed = await owner.setup.request("/api/devices", { token: laptop });
    const { devices } = (await listed.json()) as { devices: Device[] };
    const session = devices.find((device) => device.current);
    const anna = await owner.setup.member(encodeBytes(owner.company.companyId), "admin");
    const tried = await owner.setup.request(`/api/devices/${session?.id}`, {
      method: "DELETE",
      token: anna.token,
    });
    expect(tried.status).toBe(404);
    expect(owner.setup.db.select().from(knownDevices).all()).toMatchObject([
      { accountId: encodeBytes(owner.owner.accountId), deviceId: LAPTOP },
    ]);
  });
});

describe("an account's first device (#196)", () => {
  it("is not told to an account that enrols through the identity provider", async () => {
    const s = await oidcWeber();
    await s.openEnrolment();
    const { ticket } = await s.login({ sub: "77c2-sandra", name: "Sandra Weber" });
    const answer = await s.enrol(ticket ?? "");
    expect(answer.status).toBe(201);
    const { accountId } = (await answer.json()) as { accountId: string };
    const told = s.w.o.setup.db
      .select()
      .from(notifications)
      .where(eq(notifications.accountId, accountId))
      .all();
    expect(told).toEqual([]);
  });
});
