import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import { setUpCompany, test } from "./account.ts";
import { readClipboard } from "./clipboard.ts";
import { goInApp } from "./entries.ts";

// K-306 part 3: the generator makes passwords and passphrases on the device; the entry editor fills
// a password with the options last chosen there
test.use({ locale: "de-DE" });

const result = (page: Page) => page.getByRole("status", { name: "Ergebnis" });

test.describe("generator", { tag: "@phone" }, () => {
  test("Jonas makes a password and a passphrase to his liking and copies one", async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await setUpCompany(page);
    await page.getByRole("link", { name: "Generator" }).filter({ visible: true }).first().click();
    await expect(page.getByRole("heading", { level: 1, name: "Generator" })).toBeVisible();
    await expect(result(page)).toHaveText(/^.{20}$/);
    await expect(page.getByText("Stark · 124 Bit")).toBeVisible();

    await page.getByLabel("Länge: 20 Zeichen").fill("32");
    await page.getByRole("checkbox", { name: /^Sonderzeichen/ }).uncheck();
    await expect(result(page)).toHaveText(/^[a-zA-Z0-9]{32}$/);
    await expect(page.getByText("Länge: 32 Zeichen")).toBeVisible();

    await page.getByRole("tab", { name: "Passphrase" }).click();
    await page.getByLabel("Trennzeichen").selectOption({ label: "Leerzeichen" });
    await page.getByLabel("Wörter groß beginnen").check();
    await expect(result(page)).toHaveText(/^[A-Z][a-z-]+( [A-Z][a-z-]+){4}$/);
    await expect(page.getByText("Gut · 64 Bit")).toBeVisible();
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(violations.map((v) => v.id)).toEqual([]);

    await page.getByRole("button", { name: "Passphrase kopieren" }).click();
    await expect(page.getByText("Passphrase kopiert")).toBeVisible();
    const copied = await readClipboard(context, page.url());
    await expect(result(page)).toHaveText(copied);

    // Remembered on this device: the page opens with the passphrase again
    await goInApp(page, "/");
    await goInApp(page, "/generator");
    await expect(page.getByRole("tab", { name: "Passphrase" })).toHaveAttribute(
      "aria-selected",
      "true",
    );
  });

  test("the entry editor fills a password with the generator's options", async ({ page }) => {
    await setUpCompany(page);
    await page.getByRole("link", { name: "Generator" }).filter({ visible: true }).first().click();
    await page.getByLabel("Länge: 20 Zeichen").fill("40");
    await expect(page.getByText("Länge: 40 Zeichen")).toBeVisible();
    await page.getByRole("link", { name: "Einträge" }).filter({ visible: true }).first().click();
    await page
      .getByRole("button", { name: "Neu", exact: true })
      .filter({ visible: true })
      .first()
      .click();
    const dialog = page.getByRole("form", { name: "Neuer Eintrag" });
    const field = dialog.getByLabel("Passwort", { exact: true });
    await expect(field).toHaveValue("");
    await dialog.getByRole("button", { name: "Passwort erzeugen" }).click();
    await expect(field).toHaveValue(/^.{40}$/);
    const first = await field.inputValue();
    await dialog.getByRole("button", { name: "Passwort erzeugen" }).click();
    await expect(field).not.toHaveValue(first);
  });

  // Issue 199: no more typing blind, and what the wand made is there to see
  test("a password typed or generated in the form can be seen, with the generator's options", async ({
    page,
  }) => {
    await setUpCompany(page);
    await page
      .getByRole("button", { name: "Neu", exact: true })
      .filter({ visible: true })
      .first()
      .click();
    const dialog = page.getByRole("form", { name: "Neuer Eintrag" });
    const field = dialog.getByLabel("Passwort", { exact: true });
    await dialog.getByLabel("Titel").fill("Sparkasse");
    await field.fill("Rohr-Ventil-2026!");
    await expect(field).toHaveAttribute("type", "password");

    // With the keyboard: the eye is the next stop after the field
    await field.press("Tab");
    const reveal = dialog.getByRole("button", { name: "Passwort aufdecken" });
    await expect(reveal).toBeFocused();
    await expect(reveal).toHaveAttribute("aria-pressed", "false");
    await page.keyboard.press("Enter");
    await expect(field).toHaveAttribute("type", "text");
    await expect(field).toHaveValue("Rohr-Ventil-2026!");
    const hide = dialog.getByRole("button", { name: "Passwort verdecken" });
    await expect(hide).toBeFocused();
    await expect(hide).toHaveAttribute("aria-pressed", "true");
    await page.keyboard.press("Space");
    await expect(field).toHaveAttribute("type", "password");
    // Enter on the eye did not save the form
    await expect(dialog).toBeVisible();

    await dialog.getByRole("button", { name: "Passwort erzeugen" }).click();
    await expect(field).toHaveAttribute("type", "text");
    await expect(field).toHaveValue(/^.{20}$/);
    await dialog.getByLabel("Länge: 20 Zeichen").fill("12");
    await expect(dialog.getByText("Länge: 12 Zeichen")).toBeVisible();
    await expect(field).toHaveValue(/^.{12}$/);
    await dialog.getByRole("checkbox", { name: /^Sonderzeichen/ }).uncheck();
    await expect(field).toHaveValue(/^[a-zA-Z0-9]{12}$/);
    const { violations } = await new AxeBuilder({ page }).include("form:has(h1)").analyze();
    expect(violations.map((v) => v.id)).toEqual([]);

    const made = await field.inputValue();
    await dialog.getByRole("button", { name: "Speichern" }).click();
    await expect(dialog).toBeHidden();
    await page.getByRole("button", { name: "Passwort aufdecken" }).click();
    await expect(page.getByText(made, { exact: true })).toBeVisible();
  });
});
