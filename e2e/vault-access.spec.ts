/**
 * #274: from every open vault one click leads to its people and rights, from there one click to its
 * entries, and the browser's back button returns to the vault and the link one came from.
 */
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import { setUpCompany, test, unlock } from "./account.ts";
import { addVaultMembers, annaJoins, createVault, openVaults, selectVault } from "./company.ts";
import { goInApp, unique } from "./entries.ts";

test.use({ locale: "de-DE" });

const WIDTHS = [
  [360, 780],
  [768, 1024],
  [1280, 800],
] as const;

const access = (page: Page) => page.getByRole("link", { name: /^Zugriff · \d+: wer .+ sieht$/ });
const toEntries = (page: Page) => page.getByRole("link", { name: /^\d+ Einträge? in .+ öffnen$/ });
const vaultHeading = (page: Page, name: string) => page.getByRole("heading", { level: 2, name });
const listHeading = (page: Page, name: string) => page.getByRole("heading", { level: 1, name });
const pathOf = (url: string) => new URL(url).pathname;

const axe = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" "))}`)).toEqual([]);
};

test.describe("a vault's entries and its people", { tag: "@phone" }, () => {
  test("lead to each other from every kind of vault, at the same place", async ({
    page,
    browser,
  }) => {
    test.slow();
    await setUpCompany(page);
    const anna = await annaJoins(page, browser);
    // Read only: Anna manages it, Jonas reads
    await openVaults(anna);
    const wages = await createVault(anna, "Lohn");
    await selectVault(anna, "Lohn");
    await addVaultMembers(anna, ["Jonas Krüger"], "Lesen");
    await expect(anna.getByRole("region", { name: "Lesen", exact: true })).toContainText("Jonas");
    // Shared, and one nobody else is in yet; both without entries
    await openVaults(page);
    const tablets = await createVault(page, "Baustellen-Tablets");
    await selectVault(page, "Baustellen-Tablets");
    await addVaultMembers(page, ["Anna"], "Lesen");
    await expect(page.getByRole("region", { name: "Lesen", exact: true })).toContainText("Anna");
    await openVaults(page);
    const lager = await createVault(page, "Lager");
    await selectVault(page, "Persönlich");
    await toEntries(page).click();
    const kinds = [
      { name: "Persönlich", path: pathOf(page.url()), people: 1 },
      { name: "Baustellen-Tablets", path: pathOf(tablets), people: 2 },
      { name: "Lager", path: pathOf(lager), people: 1 },
      { name: "Lohn", path: pathOf(wages), people: 2 },
    ];
    for (const [width, height] of WIDTHS) {
      await page.setViewportSize({ width, height });
      const places: string[] = [];
      for (const { name, path, people } of kinds) {
        await goInApp(page, path);
        await expect(listHeading(page, name)).toBeVisible();
        await expect(access(page)).toHaveText(`Zugriff · ${people}`);
        const box = await access(page).boundingBox();
        places.push(`${Math.round(box?.x ?? 0)} ${Math.round(box?.y ?? 0)}`);
        if (width < 768) expect(box?.height).toBeGreaterThanOrEqual(44);
        // It takes nothing from the title, whose room #281 is about
        const title = await listHeading(page, name).boundingBox();
        expect((title?.y ?? 0) + (title?.height ?? 0)).toBeLessThanOrEqual(box?.y ?? 0);

        await access(page).click();
        await expect(page).toHaveURL(new RegExp(`${path}/access$`));
        await expect(vaultHeading(page, name)).toBeVisible();
        const back = await toEntries(page).boundingBox();
        if (width < 768) expect(back?.height).toBeGreaterThanOrEqual(44);
        await toEntries(page).click();
        await expect(page).toHaveURL(new RegExp(`${path}$`));
        await expect(listHeading(page, name)).toBeVisible();
      }
      // The number's digits may differ by a pixel in width; the place is the same
      const xs = places.map((place) => Number(place.split(" ")[0]));
      expect(Math.max(...xs) - Math.min(...xs), places.join(", ")).toBeLessThanOrEqual(3);
      expect(new Set(places.map((place) => place.split(" ")[1])).size).toBe(1);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      ).toBe(true);
    }
  });

  test("the back button returns to the vault and the link one came from", async ({
    page,
    open,
  }) => {
    await open("/entries");
    await openVaults(page);
    await createVault(page, unique("Büro"));
    const second = unique("Werkstatt");
    await createVault(page, second);
    // Not the first of the list, which the page shows without a choice
    await selectVault(page, second);
    await toEntries(page).focus();
    await page.keyboard.press("Enter");
    await expect(listHeading(page, second)).toBeVisible();
    await access(page).focus();
    await page.keyboard.press("Enter");
    await expect(vaultHeading(page, second)).toBeVisible();

    await page.goBack();
    await expect(listHeading(page, second)).toBeVisible();
    await expect(access(page)).toBeFocused();
    await page.goBack();
    await expect(vaultHeading(page, second)).toBeVisible();
    await expect(toEntries(page)).toBeFocused();
    await axe(page);
  });

  test("a vault one has no access to says so, as its entries do, and nothing else shows first", async ({
    page,
    browser,
  }) => {
    await setUpCompany(page);
    const anna = await annaJoins(page, browser);
    await openVaults(page);
    const link = await createVault(page, "Büro");
    // Notes the list of vaults, also when it shows only for a moment
    await anna.addInitScript(() => {
      new MutationObserver(() => {
        if (document.querySelector('nav[aria-label="Tresore"]'))
          document.documentElement.dataset.listed = "yes";
      }).observe(document, { childList: true, subtree: true });
    });
    const unknown = `${new URL(link).origin}/vaults/${"A".repeat(22)}`;
    for (const address of [
      `${link}/access`,
      `${unknown}/access`,
      `${new URL(link).origin}/vaults/x/access`,
    ]) {
      await anna.goto(address);
      await unlock(anna, "Anna Heizung Bad Fliese");
      await expect(listHeading(anna, "Kein Zugriff")).toBeVisible();
      await expect(anna.locator("html"), address).not.toHaveAttribute("data-listed");
    }
    // The observer does see the list where it belongs
    await openVaults(anna);
    await expect(anna.locator("html")).toHaveAttribute("data-listed", "yes");
    await anna.goto(`${link}/access`);
    await unlock(anna, "Anna Heizung Bad Fliese");
    await anna.getByRole("button", { name: "Zugriff anfragen" }).click();
    await expect(anna.getByRole("main").getByRole("status")).toContainText("bei den Verwaltern");
    await axe(anna);
  });

  test("the back button closes what is open for the vault it leaves", async ({ page, open }) => {
    await open("/entries");
    await openVaults(page);
    const first = unique("Büro");
    const second = unique("Werkstatt");
    await createVault(page, first);
    await createVault(page, second);
    await selectVault(page, first);
    await selectVault(page, second);
    const add = page.getByRole("button", { name: "Personen hinzufügen" });
    const phone = await add.isVisible();
    if (phone) await add.click();
    else {
      await page.getByRole("button", { name: `Weitere Aktionen für ${second}` }).click();
      await page.getByRole("menuitem", { name: "Umbenennen" }).click();
    }
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.goBack();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    // The page takes clicks again, on the vault that was open before
    await selectVault(page, first);
  });
});
