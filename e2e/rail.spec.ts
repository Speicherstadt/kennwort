/**
 * The rail on the desktop and the tablet (#272): every item shows its whole name, German and
 * English, also in a low window and with large text; list and entry keep their room; the count of
 * the notifications covers neither the bell nor its name.
 */
import { expect, type Locator, type Page } from "@playwright/test";
import { setUpCompany, test } from "./account.ts";
import { annaJoins } from "./company.ts";
import { addEntry, unique } from "./entries.ts";

test.use({ locale: "de-DE" });

const railOf = (page: Page) =>
  page.getByRole("navigation", { name: /^(Hauptnavigation|Main navigation)$/ }).first();
const itemsOf = (page: Page) => railOf(page).locator('a, button, [role="img"]');
const boxOf = async (locator: Locator) => {
  const box = await locator.boundingBox();
  if (!box) throw new Error("not visible");
  return { left: box.x, top: box.y, right: box.x + box.width, bottom: box.y + box.height };
};

/** Every item inside the window and the rail, its name inside the item */
const expectWhole = async (page: Page, names: string[]) => {
  await page.evaluate(() => document.fonts.ready);
  await expect(itemsOf(page)).toHaveCount(names.length);
  const rail = await boxOf(railOf(page));
  const height = page.viewportSize()?.height ?? 0;
  for (const [i, text] of names.entries()) {
    const item = itemsOf(page).nth(i);
    const box = await boxOf(item);
    const name = await boxOf(item.getByText(text, { exact: true }).first());
    expect(box.top, text).toBeGreaterThanOrEqual(0);
    expect(box.bottom, text).toBeLessThanOrEqual(height);
    expect(box.right, text).toBeLessThanOrEqual(rail.right);
    expect(name.left, text).toBeGreaterThanOrEqual(box.left);
    expect(name.right, text).toBeLessThanOrEqual(box.right);
    expect(name.bottom, text).toBeLessThanOrEqual(box.bottom);
    await expect(item).toBeInViewport({ ratio: 1 });
  }
};

const german = [
  "Einträge",
  "Generator",
  "Links",
  "Team",
  "Einstellungen",
  "Mitteilungen",
  "Sperren",
  "Konto",
];
const english = [
  "Entries",
  "Generator",
  "Links",
  "Team",
  "Settings",
  "Notifications",
  "Lock",
  "Account",
];

test("every item shows its whole name beside list and entry", async ({ page, open }) => {
  await open("/entries");
  await addEntry(page, { title: unique("Sparkasse") });
  for (const width of [768, 1024, 1280]) {
    await page.setViewportSize({ width, height: 600 });
    await expectWhole(page, german);
    const rail = await boxOf(railOf(page));
    expect(rail.right, `${width}px`).toBeLessThanOrEqual(88);
    // Under the icons alone the entry had 372 px on a tablet; the names take nothing from it
    const list = await boxOf(page.getByRole("region", { name: "Alle Einträge" }));
    expect(width - list.right, `${width}px`).toBeGreaterThanOrEqual(370);
  }
  // A larger font size of the browser: the names grow with it, and so does the rail
  await page.setViewportSize({ width: 1280, height: 800 });
  const before = await boxOf(railOf(page));
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "20px";
  });
  await expectWhole(page, german);
  expect((await boxOf(railOf(page))).right).toBeGreaterThan(before.right);
});

test("the narrower list on a tablet keeps the selected count free of the buttons", async ({
  page,
  open,
}) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await open("/entries");
  await addEntry(page, { title: unique("Router") });
  await page.getByRole("button", { name: "Auswählen" }).click();
  await page.getByRole("checkbox").first().check();
  const status = page.getByRole("status").filter({ hasText: "ausgewählt" });
  const count = await boxOf(status);
  const move = await boxOf(page.getByRole("button", { name: "Verschieben …" }));
  expect(count.bottom <= move.top || count.right <= move.left).toBe(true);
  expect(await status.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
});

test("shows the English names whole", async ({ page, open }) => {
  await open("/settings");
  await page.setViewportSize({ width: 768, height: 600 });
  await page.getByRole("radio", { name: "English" }).check();
  await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
  await expectWhole(page, english);
});

test("a window too low for all items scrolls them and keeps the lock", async ({ page, open }) => {
  await open("/entries");
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(railOf(page).getByRole("button", { name: "Sperren" })).toBeInViewport({ ratio: 1 });
  const bell = railOf(page).getByRole("link", { name: "Mitteilungen" });
  await bell.focus();
  await expect(bell).toBeInViewport({ ratio: 1 });
});

test("the unread count covers neither the bell nor its name", async ({ page, browser }) => {
  await setUpCompany(page);
  await annaJoins(page, browser);
  const bell = railOf(page).getByRole("link", { name: "Mitteilungen, 1 ungelesen" });
  await expect(bell).toBeVisible();
  const count = await boxOf(bell.getByText("1", { exact: true }));
  const icon = await boxOf(bell.locator("svg"));
  const name = await boxOf(bell.getByText("Mitteilungen", { exact: true }));
  expect(count.left).toBeGreaterThanOrEqual(icon.right - 2);
  expect(count.bottom).toBeLessThanOrEqual(name.top);
  expect(count.right).toBeLessThanOrEqual((await boxOf(bell)).right);
});
