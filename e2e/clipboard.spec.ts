import { expect, type Page } from "@playwright/test";
import { setUpCompany, test } from "./account.ts";
import { readClipboard } from "./clipboard.ts";
import { addEntry, goInApp } from "./entries.ts";

// K-803 in the web app, with the headers of production: a copied secret leaves the clipboard after
// 30 s although the app may not read it (Permissions-Policy: clipboard-read=()), see #182
test.use({ locale: "de-DE" });

const PASSWORD = "Kupfer-Rohr-17!";

/**
 * The app with a login on screen and a clock the test moves. Reading is granted for the reader page
 * (e2e/clipboard.ts); the app's own policy still denies it. Writing is what Chromium grants a
 * focused page anyway, named here because Playwright denies what a grant leaves out.
 */
const loginOnScreen = async (page: Page) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await setUpCompany(page);
  await addEntry(page, { title: "Großhandel Portal", username: "jonas.weber", password: PASSWORD });
  await page.clock.install();
};

test.describe("clipboard", { tag: "@phone" }, () => {
  test("30 seconds after copying a password the clipboard is empty", async ({ page, context }) => {
    await loginOnScreen(page);
    const policy = (await page.request.get(page.url())).headers()["permissions-policy"];
    expect(policy).toContain("clipboard-read=()");

    await page.getByRole("button", { name: "Passwort kopieren" }).click();
    await expect(
      page.getByText(
        "Passwort kopiert. Die Zwischenablage wird nach 30 Sekunden geleert, wenn Kennwort dann im Vordergrund ist.",
      ),
    ).toBeVisible();
    expect(await readClipboard(context, page.url())).toBe(PASSWORD);

    await page.bringToFront();
    await page.clock.runFor(29_000);
    expect(await readClipboard(context, page.url())).toBe(PASSWORD);

    await page.bringToFront();
    await page.clock.runFor(1_000);
    await expect.poll(() => readClipboard(context, page.url())).toBe("");
  });

  test("what Jonas copies from the page afterwards stays", async ({ page, context }) => {
    await loginOnScreen(page);
    await page.getByRole("button", { name: "Passwort kopieren" }).click();
    await expect(page.getByText("Passwort kopiert")).toBeVisible();

    await page.getByRole("heading", { level: 1, name: "Großhandel Portal" }).selectText();
    await page.keyboard.press("ControlOrMeta+C");
    await page.clock.runFor(30_000);
    expect(await readClipboard(context, page.url())).toBe("Großhandel Portal");
  });

  test("an invitation link Jonas copies afterwards stays", async ({ page, context }) => {
    await loginOnScreen(page);
    await page.getByRole("button", { name: "Passwort kopieren" }).click();
    await expect(page.getByText("Passwort kopiert")).toBeVisible();

    await goInApp(page, "/members");
    await page.getByLabel("Name", { exact: true }).fill("Anna");
    await page.getByRole("button", { name: "Einladen" }).click();
    const link = await page.getByLabel("Einladungslink").inputValue();
    await page.getByRole("button", { name: "Kopieren", exact: true }).click();
    await expect(page.getByRole("button", { name: "Kopiert", exact: true })).toBeVisible();
    await page.clock.runFor(30_000);
    expect(await readClipboard(context, page.url())).toBe(link);
  });
});
