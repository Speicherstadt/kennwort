/**
 * K-705: the screenshots of README.md and docs/index.md, taken against the e2e server
 * with the test data of Weber Haustechnik. Jonas sets up the company once, saves a few logins and the Wi-Fi, adds
 * the vault “Office” and Anna joins (a notification); then every screen is taken on the desktop and
 * on a phone, light and dark, at deviceScaleFactor 2, and the extension's popup at 360 × 600.
 * The entries are made in the German app, with the helpers of the other tests. The tour runs twice:
 * the pictures of the English documentation show the English app with English names, those of
 * docs/de/ the German one; of the second run only the pictures those pages link are kept, under de/.
 * Not a test: it runs only under playwright.screenshots.config.ts, by hand or from the workflow
 * “Update screenshots”, and writes PNGs to SCREENSHOT_DIR (default test-results/screenshots), which
 * the workflow turns into WebP under docs/assets/screenshots/ (German ones in de/).
 */
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { type Browser, devices, expect, type Page, test } from "@playwright/test";
import { newDevice, PASSPHRASE, setUpCompany, unlock } from "../account.ts";
import { annaJoins, openVaults } from "../company.ts";
import { addEntry, goInApp } from "../entries.ts";
import { launchExtension, openPopup } from "../extension.ts";
import { addWifi, connectPopup, SERVER, settle } from "./capture.ts";

const PORTAL = "https://portal.weber-haustechnik.test/login";
const out = process.env.SCREENSHOT_DIR ?? join("test-results", "screenshots");

/** What the pictures of each language show: the browser's locale and the names of the test data */
const LANGUAGES = {
  en: { locale: "en-US", portal: "Wholesale portal", wifi: "Office Wi-Fi", vault: "Office" },
  de: { locale: "de-DE", portal: "Großhandelsportal", wifi: "Büro-WLAN", vault: "Büro" },
} as const;
type Language = keyof typeof LANGUAGES;

/** The names of the German pictures that the pages in docs/de/ link */
const linkedInGerman = () => {
  const folder = join("docs", "de");
  const pages = readdirSync(folder).map((file) => readFileSync(join(folder, file), "utf8"));
  const links = pages.join().matchAll(/assets\/screenshots\/de\/([\w-]+)\.webp/g);
  return new Set([...links].map(([, name]) => name));
};

const logins = (portal: string) => [
  {
    title: portal,
    username: "jonas.weber",
    password: "Kupfer-Rohr-17!",
    website: PORTAL,
  },
  {
    title: "Sparkasse",
    username: "weber-haustechnik",
    password: "Rohr-Ventil-2026!",
    website: "https://sparkasse.test",
  },
  {
    title: "Mail info@",
    username: "info@weber-haustechnik.test",
    password: "sommer2019",
    website: "https://mail.weber-haustechnik.test",
  },
  {
    title: "DATEV",
    username: "jonas.weber",
    password: "sommer2019",
    website: "https://datev.test",
  },
];
const WIFI = { ssid: "Weber-Buero", password: "Heizung-Wasser-Licht-42" };

const schemes = ["light", "dark"] as const;
const layouts = {
  desktop: { viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false },
  phone: {
    viewport: devices["Pixel 7"].viewport,
    isMobile: true,
    hasTouch: true,
    userAgent: devices["Pixel 7"].userAgent,
  },
} as const;

/** The screens of the tour and the path inside the app that shows each */
const screens = (entry: string) => [
  { name: "entries", path: "/entries" },
  { name: "entry", path: `/entries/${entry}` },
  { name: "vaults", path: "/vaults" },
  { name: "members", path: "/members" },
  { name: "security", path: "/security" },
  { name: "notifications", path: "/notifications" },
  { name: "settings", path: "/settings" },
];

type Company = { device: string; accountId: string; secretKey: string; entry: string };

const setUpWeber = async (browser: Browser, language: Language): Promise<Company> => {
  const names = LANGUAGES[language];
  // In the pictures' language, because the first load makes the personal vault and names it
  const firstDevice = await browser.newContext({ locale: names.locale, baseURL: SERVER });
  const first = await firstDevice.newPage();
  const vault = first.waitForResponse(
    (r) => r.request().method() === "POST" && /\/api\/vaults\/[^/]+\/log$/.test(r.url()),
  );
  const owner = await setUpCompany(first, PASSPHRASE, {
    company: "Weber Haustechnik",
    owner: "Jonas Weber",
  });
  await vault;
  await firstDevice.close();
  const page = await newDevice(browser);
  await page.addInitScript(
    (device) => localStorage.setItem("kennwort-device", device),
    owner.device,
  );
  await page.goto("/entries");
  await unlock(page);
  const ids: string[] = [];
  for (const login of logins(names.portal)) ids.push(await addEntry(page, login));
  await addWifi(page, { ...WIFI, title: names.wifi });
  await page.getByRole("button", { name: "Favorit" }).click();
  await openVaults(page);
  await page
    .getByRole("navigation", { name: "Tresore" })
    .getByRole("button", { name: "Neuer Tresor" })
    .click();
  const dlg = page.getByRole("dialog", { name: "Neuer Tresor" });
  await dlg.getByLabel("Name", { exact: true }).fill(names.vault);
  await dlg.getByRole("button", { name: "Tresor anlegen" }).click();
  const anna = await annaJoins(page, browser);
  await anna.context().close();
  await page.context().close();
  const { accountId } = JSON.parse(owner.device) as { accountId: string };
  return { device: owner.device, accountId, secretKey: owner.secretKey, entry: ids[1] ?? "" };
};

/** Takes a picture, unless the pages of its language do not show it */
type Shoot = (page: Page, name: string) => Promise<void>;

const shooter = (language: Language): Shoot => {
  const folder = language === "en" ? out : join(out, language);
  const linked = language === "en" ? undefined : linkedInGerman();
  mkdirSync(folder, { recursive: true });
  return async (page, name) => {
    if (linked && !linked.has(name)) return;
    await settle(page);
    const path = join(folder, `${name}.png`);
    await page.screenshot({ path, animations: "disabled", caret: "hide" });
  };
};

const webScreens = async (browser: Browser, company: Company, locale: string, shoot: Shoot) => {
  for (const [layout, options] of Object.entries(layouts))
    for (const colorScheme of schemes) {
      const context = await browser.newContext({
        ...options,
        deviceScaleFactor: 2,
        colorScheme,
        locale,
        reducedMotion: "reduce",
        serviceWorkers: "block",
        baseURL: SERVER,
      });
      await context.addInitScript(
        (device) => localStorage.setItem("kennwort-device", device),
        company.device,
      );
      const page = await context.newPage();
      await page.goto("/entries");
      await unlock(page);
      for (const screen of screens(company.entry)) {
        await goInApp(page, screen.path);
        await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
        await shoot(page, `${screen.name}-${layout}-${colorScheme}`);
      }
      await context.close();
    }
};

const popupScreens = async (company: Company, language: Language, shoot: Shoot) => {
  for (const colorScheme of schemes) {
    const { context, close } = await launchExtension(
      LANGUAGES[language].locale,
      colorScheme,
      "e2e",
      2,
    );
    try {
      await context.route("https://*.weber-haustechnik.test/**", (route) =>
        route.fulfill({
          contentType: "text/html",
          body: '<!doctype html><html lang="en"><title>Portal</title><h1>Portal</h1>',
        }),
      );
      const tab = context.pages()[0] ?? (await context.newPage());
      await tab.goto(PORTAL);
      const popup = await openPopup(context);
      await connectPopup(popup, language, company);
      await expect(popup.getByRole("listitem").first()).toBeVisible({ timeout: 30_000 });
      await popup.setViewportSize({ width: 360, height: 600 });
      await shoot(popup, `popup-extension-${colorScheme}`);
    } finally {
      await close();
    }
  }
};

for (const language of Object.keys(LANGUAGES) as Language[])
  test(`screenshots of the tour (${language})`, async ({ browser }) => {
    test.setTimeout(600_000);
    const shoot = shooter(language);
    const company = await setUpWeber(browser, language);
    await webScreens(browser, company, LANGUAGES[language].locale, shoot);
    await popupScreens(company, language, shoot);
  });
