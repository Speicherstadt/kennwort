/**
 * The small things of issue 199 around the list and an entry: Enter in the search opens the first
 * hit, a website opens in a new tab, „Zum Ändern“ counts the same wherever it stands and shows no
 * „0“, and a reused password names the other entries.
 */
import { expect, type Page } from "@playwright/test";
import { setUpCompany, test } from "./account.ts";
import { addEntry } from "./entries.ts";

test.use({ locale: "de-DE" });

const visible = (page: Page, role: "link" | "searchbox", name: string | RegExp) =>
  page.getByRole(role, { name }).filter({ visible: true }).first();
/** The list of entries; on a phone a screen of its own */
const toList = (page: Page) => visible(page, "link", "Einträge").click();
/** „Zum Ändern“ in the sidebar, on a phone the filter chip */
const toChange = (page: Page) => visible(page, "link", /^Zum Ändern/);

test.describe("entry shortcuts", { tag: "@phone" }, () => {
  test("Jonas searches with the keyboard, opens a website and follows a reused password", async ({
    page,
    context,
  }) => {
    await setUpCompany(page);
    // Nothing to change yet: no „0“ beside it
    await expect(toChange(page)).toHaveText("Zum Ändern");

    for (const login of [
      { title: "Sparkasse", username: "weber", website: "https://sparkasse.test/login" },
      { title: "DATEV", username: "jonas", website: "javascript:alert(1)" },
    ]) {
      await toList(page);
      await addEntry(page, { ...login, password: "sommer2019" });
    }
    await toList(page);
    await expect(toChange(page)).toHaveText(/^Zum Ändern( · )?2$/);

    await test.step("the same number on the security page, under its own name", async () => {
      await visible(page, "link", "Sicherheit").click();
      const main = page.getByRole("main");
      await expect(main.getByRole("heading", { level: 1, name: "Sicherheit" })).toBeVisible();
      // What only counts entries someone who left could read is not called „Zum Ändern“
      await expect(main.getByText("Zum Ändern markiert")).toHaveCount(0);
      await expect(main.getByText("Nach Austritt zu ändern").first()).toBeVisible();
    });

    await test.step("Enter in the search opens the first hit", async () => {
      await toList(page);
      const search = visible(page, "searchbox", "Einträge durchsuchen");
      await search.fill("spark");
      await search.press("Enter");
      await expect(page.getByRole("heading", { level: 1, name: "Sparkasse" })).toBeVisible();
      await expect(page).toHaveURL(/\/entries\/[\w-]+$/);
    });

    await test.step("the website opens in a new tab that cannot reach back", async () => {
      const open = page.getByRole("link", { name: "Website öffnen" });
      await expect(open).toHaveAttribute("href", "https://sparkasse.test/login");
      await expect(open).toHaveAttribute("target", "_blank");
      await expect(open).toHaveAttribute("rel", /^(?=.*\bnoopener\b)(?=.*\bnoreferrer\b)/);
      // The bank's page, as far as this test goes: what it can see of where it was opened from
      await context.route("https://sparkasse.test/**", (route) =>
        route.fulfill({ contentType: "text/html", body: "<title>Sparkasse</title>" }),
      );
      const opened = context.waitForEvent("page");
      await open.click();
      const tab = await opened;
      await expect(tab).toHaveTitle("Sparkasse");
      expect(await tab.evaluate(() => [window.opener, document.referrer])).toEqual([null, ""]);
      await tab.close();
      // The app stays where it was
      await expect(page.getByRole("heading", { level: 1, name: "Sparkasse" })).toBeVisible();
    });

    await test.step("the note names the other entry with the same password", async () => {
      const note = page.getByRole("note", { name: "Zum Ändern" });
      await expect(note).toContainText("Dasselbe Passwort steht in 2 Einträgen.");
      await note.getByRole("link", { name: "DATEV" }).click();
      await expect(page.getByRole("heading", { level: 1, name: "DATEV" })).toBeVisible();
    });

    await test.step("an address that would run a script gets no link (attack)", async () => {
      await expect(page.getByRole("region", { name: "Felder" })).toContainText(
        "javascript:alert(1)",
      );
      await expect(page.getByRole("link", { name: "Website öffnen" })).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Website kopieren" })).toBeVisible();
    });
  });

  test("ArrowDown in the search opens the first hit too", async ({ page }) => {
    await setUpCompany(page);
    await addEntry(page, { title: "Sparkasse", username: "weber", password: "Rohr-Ventil-2026!" });
    await toList(page);
    await addEntry(page, { title: "DATEV", username: "jonas", password: "Kessel-Pumpe-2027!" });
    await toList(page);
    const search = visible(page, "searchbox", "Einträge durchsuchen");
    await search.fill("weber");
    await search.press("ArrowDown");
    await expect(page.getByRole("heading", { level: 1, name: "Sparkasse" })).toBeVisible();
  });
});
