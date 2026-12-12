import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import { newDevice, PASSPHRASE, setUpCompany, test, unlock } from "./account.ts";

// K-303 part 5 (P-04): a new device joins through an unlocked one once its entry code is typed
// there, and both see the same comparison code (issue 175)
test.use({ locale: "de-DE" });

const axe = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(
    violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`),
  ).toEqual([]);
};
const heading = (page: Page, name: string) => page.getByRole("heading", { level: 1, name });

/** The new device: from the welcome page to the QR code; returns the link and entry code it shows */
const startPairing = async (device: Page) => {
  await device.goto("/");
  await device.getByRole("button", { name: "Mit einem anderen Gerät verbinden" }).click();
  await expect(heading(device, "Mit einem anderen Gerät verbinden")).toBeVisible();
  await expect(device.getByRole("img", { name: "QR-Code zum Verbinden" })).toBeVisible({
    timeout: 10_000,
  });
  const link = (await device.getByTestId("pairing-link").textContent()) ?? "";
  const entryCode = (await device.getByTestId("entry-code").textContent()) ?? "";
  expect(entryCode).toMatch(/^\d{3} \d{3}$/);
  return { link, entryCode };
};

/**
 * Unlocks a device a pairing link was opened on. Unlike unlock() it waits for the add-device page,
 * which asks for the passphrase again in a field of its own.
 */
const unlockToAddDevice = async (page: Page) => {
  await expect(heading(page, "Kennwort ist gesperrt")).toBeVisible();
  await page.locator("input[type=password]").fill(PASSPHRASE);
  await page.locator("input[type=password]").press("Enter");
  await expect(heading(page, "Gerät hinzufügen")).toBeVisible({ timeout: 20_000 });
};

/** The unlocked device: the entry code read off the new one and the passphrase, then Connect */
const connect = async (owner: Page, entryCode: string) => {
  await owner.getByLabel("Gerätecode vom neuen Gerät").fill(entryCode);
  await owner.getByLabel("Deine Passphrase").fill(PASSPHRASE);
  await owner.getByRole("button", { name: "Verbinden" }).click();
};

/** Both devices show the same code; the new one agrees, the unlocked one confirms */
const compareAndConfirm = async (owner: Page, device: Page) => {
  const shown = owner.getByTestId("pairing-code");
  await expect(shown).toBeVisible({ timeout: 20_000 });
  const code = (await shown.textContent()) ?? "";
  expect(code).toMatch(/^\d{3} \d{3}$/);
  await expect(device.getByTestId("pairing-code")).toHaveText(code, { timeout: 20_000 });
  await axe(device);
  await device.getByRole("button", { name: "Code stimmt" }).click();
  await owner.getByRole("button", { name: "Code stimmt – Gerät hinzufügen" }).click();
  await expect(owner.getByText("Das Gerät ist hinzugefügt.")).toBeVisible();
  await expect(heading(device, "Alle Einträge")).toBeVisible({ timeout: 20_000 });
};

test.describe("adding a device", { tag: "@phone" }, () => {
  test("with the link pasted on the unlocked device; the new device unlocks with the passphrase later", async ({
    page,
    browser,
  }) => {
    await setUpCompany(page);
    const device = await newDevice(browser);
    const { link, entryCode } = await startPairing(device);
    expect(link).toMatch(/\/link#id=.+&fp=.+&r=.+/);
    await axe(device);

    const settings = page.getByRole("link", { name: "Einstellungen" }).filter({ visible: true });
    await settings.first().click();
    await page.getByRole("tab", { name: "Geräte und Anmeldung" }).click();
    await page.getByRole("button", { name: "Gerät hinzufügen" }).click();
    await expect(heading(page, "Gerät hinzufügen")).toBeVisible();
    await expect(page.getByRole("note")).toContainText("bekommt damit dein ganzes Konto");
    await axe(page);
    await page.getByLabel("Link vom neuen Gerät").fill(link);
    await connect(page, entryCode);
    await compareAndConfirm(page, device);

    // The account hears of the new device (#196); the notice leads to the device list
    await page.getByRole("button", { name: "Fertig" }).click();
    const bell = page.getByRole("link", { name: /^Mitteilungen/ }).filter({ visible: true });
    await expect(bell).toHaveAccessibleName("Mitteilungen, 1 ungelesen");
    await bell.click();
    const notice = page.getByRole("list", { name: "Mitteilungen" }).getByRole("listitem");
    await expect(notice).toHaveCount(1);
    await expect(notice).toContainText("Ein neues Gerät hat sich bei deinem Konto angemeldet.");
    await axe(page);
    await notice.getByRole("link").click();
    await expect(heading(page, "Einstellungen")).toBeVisible();
    await expect(page.getByRole("tab", { name: "Geräte und Anmeldung" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(page.getByRole("button", { name: "Gerät hinzufügen" })).toBeVisible();

    // The device now knows the account: after a reload only the passphrase is asked
    await device.reload();
    await expect(device.getByLabel("Konto-ID")).toHaveCount(0);
    await unlock(device, PASSPHRASE);
    await expect(heading(device, "Alle Einträge")).toBeVisible();
  });

  test("with the link opened from the QR code on a locked device, after unlocking it", async ({
    page,
    browser,
  }) => {
    await setUpCompany(page);
    const device = await newDevice(browser);
    const { link, entryCode } = await startPairing(device);
    // A camera app opens the link: the page loads anew, so the account is locked first
    await page.goto(link);
    await expect(heading(page, "Kennwort ist gesperrt")).toBeVisible();
    expect(new URL(page.url()).hash).toBe("");
    await unlockToAddDevice(page);
    await expect(page.getByLabel("Link vom neuen Gerät")).toHaveValue(new URL(link).hash);
    // Unlocking was not the consent: the passphrase is asked again, beside the entry code
    await axe(page);
    await connect(page, entryCode);
    await compareAndConfirm(page, device);
  });

  test("with the link opened in the tab already on the add-device page", async ({
    page,
    browser,
  }) => {
    await setUpCompany(page);
    const device = await newDevice(browser);
    const { link, entryCode } = await startPairing(device);
    const settings = page.getByRole("link", { name: "Einstellungen" }).filter({ visible: true });
    await settings.first().click();
    await page.getByRole("tab", { name: "Geräte und Anmeldung" }).click();
    await page.getByRole("button", { name: "Gerät hinzufügen" }).click();
    await expect(heading(page, "Gerät hinzufügen")).toBeVisible();
    // Only the fragment changes: the browser does not load the page anew, the account stays open
    await page.goto(link);
    await expect(page.getByLabel("Link vom neuen Gerät")).toHaveValue(new URL(link).hash);
    expect(new URL(page.url()).hash).toBe("");
    const kept = await page.evaluate(() => location.href + JSON.stringify(history.state));
    expect(kept).not.toContain(new URL(link).hash.slice(1));
    await connect(page, entryCode);
    await compareAndConfirm(page, device);
  });

  // Issue 175: an attacker starts a pairing on its own device and sends the link to a member
  test("hands an attacker's device nothing when the member opens its link and clicks Connect", async ({
    page,
    browser,
  }) => {
    await setUpCompany(page);
    const attacker = await newDevice(browser);
    // Everything the server ever answers the attacker's polls
    const polled: string[] = [];
    attacker.on("response", (response) => {
      if (response.url().endsWith("/poll")) void response.text().then((text) => polled.push(text));
    });
    const { link, entryCode } = await startPairing(attacker);
    const nothingLeft = async () => {
      // Two more polls of the attacker's device (every four seconds)
      const before = polled.length;
      await expect.poll(() => polled.length, { timeout: 15_000 }).toBeGreaterThan(before + 1);
      expect(polled.every((text) => text === '{"state":"waiting"}')).toBe(true);
      await expect(attacker.getByTestId("pairing-code")).toHaveCount(0);
    };

    await page.goto(link);
    await unlockToAddDevice(page);
    await expect(page.getByRole("note")).toContainText("bekommt damit dein ganzes Konto");
    // The member only clicks
    await page.getByRole("button", { name: "Verbinden" }).click();
    await expect(page.getByRole("alert")).toContainText("Der Gerätecode stimmt nicht.");
    await nothingLeft();
    // The attacker sent the code along: the passphrase is still missing
    await page.getByLabel("Gerätecode vom neuen Gerät").fill(entryCode);
    await page.getByRole("button", { name: "Verbinden" }).click();
    await expect(page.getByRole("alert")).toHaveText(
      "Die Passphrase stimmt nicht. Es wurde nichts gesendet.",
    );
    await page.getByLabel("Deine Passphrase").fill("Falsche Worte hier drin");
    await page.getByRole("button", { name: "Verbinden" }).click();
    await expect(page.getByRole("button", { name: "Verbinden" })).toBeEnabled({ timeout: 20_000 });
    await expect(page.getByTestId("pairing-code")).toHaveCount(0);
    await nothingLeft();
  });

  // The same message, but the member pastes the link in the unlocked app and types the code
  test("hands an attacker's device nothing for a pasted link and the code without the passphrase", async ({
    page,
    browser,
  }) => {
    await setUpCompany(page);
    const attacker = await newDevice(browser);
    const polled: string[] = [];
    attacker.on("response", (response) => {
      if (response.url().endsWith("/poll")) void response.text().then((text) => polled.push(text));
    });
    const { link, entryCode } = await startPairing(attacker);
    const settings = page.getByRole("link", { name: "Einstellungen" }).filter({ visible: true });
    await settings.first().click();
    await page.getByRole("tab", { name: "Geräte und Anmeldung" }).click();
    await page.getByRole("button", { name: "Gerät hinzufügen" }).click();
    await page.getByLabel("Link vom neuen Gerät").fill(link);
    await page.getByLabel("Gerätecode vom neuen Gerät").fill(entryCode);
    await page.getByRole("button", { name: "Verbinden" }).click();
    await expect(page.getByRole("alert")).toHaveText(
      "Die Passphrase stimmt nicht. Es wurde nichts gesendet.",
    );
    const before = polled.length;
    await expect.poll(() => polled.length, { timeout: 15_000 }).toBeGreaterThan(before + 1);
    expect(polled.every((text) => text === '{"state":"waiting"}')).toBe(true);
    await expect(attacker.getByTestId("pairing-code")).toHaveCount(0);
  });

  test("refuses what is not a pairing link", async ({ page }) => {
    await setUpCompany(page);
    await page
      .getByRole("link", { name: "Einstellungen" })
      .filter({ visible: true })
      .first()
      .click();
    await page.getByRole("tab", { name: "Geräte und Anmeldung" }).click();
    await page.getByRole("button", { name: "Gerät hinzufügen" }).click();
    await page
      .getByLabel("Link vom neuen Gerät")
      .fill("https://example.org/link#id=x&fp=kurz&r=kurz");
    await page.getByRole("button", { name: "Verbinden" }).click();
    await expect(page.getByRole("alert")).toHaveText("Das ist kein Link zum Verbinden.");
  });
});

// K-303 part 6: the devices signed in, each can be signed out
test.describe("the device list", { tag: "@phone" }, () => {
  const openSettings = async (page: Page) => {
    await page
      .getByRole("link", { name: "Einstellungen" })
      .filter({ visible: true })
      .first()
      .click();
    await page.getByRole("tab", { name: "Geräte und Anmeldung" }).click();
    return page.getByRole("region", { name: "Angemeldete Geräte" });
  };

  test("shows both devices; signing the other out ends its session, signing this one out forgets the account", async ({
    page,
    browser,
  }) => {
    await setUpCompany(page);
    const device = await newDevice(browser);
    const { link, entryCode } = await startPairing(device);
    await openSettings(page);
    await page.getByRole("button", { name: "Gerät hinzufügen" }).click();
    await page.getByLabel("Link vom neuen Gerät").fill(link);
    await connect(page, entryCode);
    await compareAndConfirm(page, device);
    await page.getByRole("button", { name: "Fertig" }).click();

    const devices = await openSettings(page);
    await expect(devices.getByRole("listitem")).toHaveCount(2);
    await expect(devices.getByRole("listitem").filter({ hasText: "Dieses Gerät" })).toHaveCount(1);
    await expect(devices.getByRole("listitem").first()).toContainText("Zuletzt aktiv:");
    await axe(page);

    // The other device is signed out: its session no longer opens anything on the server
    await devices.getByRole("button", { name: "Abmelden", exact: true }).click();
    await expect(devices.getByRole("listitem")).toHaveCount(1);
    const signedOut = await openSettings(device);
    await expect(signedOut.getByRole("alert")).toHaveText(
      "Die Geräte konnten nicht geladen werden.",
    );

    // This device signed out: locked, and it no longer knows the account
    await devices.getByRole("button", { name: "Dieses Gerät abmelden" }).click();
    await expect(
      page.getByRole("button", { name: "Mit einem anderen Gerät verbinden" }),
    ).toBeVisible();
    await page.reload();
    await expect(
      page.getByRole("button", { name: "Mit einem anderen Gerät verbinden" }),
    ).toBeVisible();
  });
});
