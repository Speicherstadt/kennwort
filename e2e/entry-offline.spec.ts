/**
 * Saving an entry without a connection (issue 199): the app says one thing, „Offline – nur lesen“.
 * A form that is open when the connection drops keeps what was typed and locks saving until the
 * server answers again; nothing waits on the device, and a change thrown away stays thrown away.
 */
import { expect, type Page } from "@playwright/test";
import { setUpCompany, test, unlock } from "./account.ts";
import { addEntry, unique } from "./entries.ts";

test.use({ locale: "de-DE" });

const offlineNotice = (page: Page) => page.getByText("Offline – nur lesen.");
const fields = (page: Page) => page.getByRole("region", { name: "Felder" });

const sparkasse = () => ({
  title: unique("Sparkasse"),
  username: "weber-haustechnik",
  password: "Rohr-Ventil-2026!",
  website: "https://sparkasse.test",
});

/** Opens the entry's form and changes the username, without saving */
const changeUsername = async (page: Page, username: string) => {
  await page.getByRole("button", { name: "Bearbeiten" }).click();
  const form = page.getByRole("form", { name: "Eintrag bearbeiten" });
  await form.getByLabel("Benutzername").fill(username);
  return form;
};

test("a form open when the connection drops says once that it is offline and locks saving", {
  tag: "@phone",
}, async ({ page, context }) => {
  await setUpCompany(page);
  await addEntry(page, sparkasse());
  const form = await changeUsername(page, "jonas.weber");
  const save = form.getByRole("button", { name: "Speichern" });
  await expect(save).toBeEnabled();

  await context.setOffline(true);
  // Before anyone tries to save: the notice is there and saving is locked
  await expect(offlineNotice(page)).toBeVisible();
  await expect(save).toBeDisabled();
  await form.getByLabel("Benutzername").press("Control+Enter");
  await expect(form).toBeVisible();
  await expect(form.getByLabel("Benutzername")).toHaveValue("jonas.weber");
  await expect(form.getByText("Nicht gespeichert", { exact: true })).toBeVisible();
  // One message, and a true one: nothing claims the change waits on the device
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByText(/wartet auf diesem Gerät/)).toHaveCount(0);

  await context.setOffline(false);
  await expect(offlineNotice(page)).toBeHidden({ timeout: 45_000 });
  await expect(save).toBeEnabled();
  await save.click();
  await expect(form).toBeHidden();
  await expect(fields(page)).toContainText("jonas.weber");
});

test("a save that finds the server gone says once that it is offline, and a discarded change stays discarded", async ({
  page,
}) => {
  await setUpCompany(page);
  await addEntry(page, sparkasse());
  const form = await changeUsername(page, "verworfen");
  // The server stops answering while the browser still believes it is online
  await page.route("**/*", (route) =>
    ["fetch", "xhr"].includes(route.request().resourceType())
      ? route.abort("connectionfailed")
      : route.continue(),
  );
  await form.getByRole("button", { name: "Speichern" }).click();
  await expect(offlineNotice(page)).toBeVisible();
  await expect(form).toBeVisible();
  await expect(form.getByLabel("Benutzername")).toHaveValue("verworfen");
  await expect(form.getByRole("button", { name: "Speichern" })).toBeDisabled();
  await expect(page.getByRole("alert")).toHaveCount(0);
  await expect(page.getByText(/wartet auf diesem Gerät/)).toHaveCount(0);

  await form.getByRole("button", { name: "Abbrechen" }).click();
  await page.getByRole("button", { name: "Verwerfen" }).click();
  await expect(form).toBeHidden();

  await page.unroute("**/*");
  // The browser reports a connection: the app tries the server again (reconnect.ts)
  await page.evaluate(() => dispatchEvent(new Event("online")));
  await expect(offlineNotice(page)).toBeHidden({ timeout: 45_000 });
  // Another change to the same vault syncs; the discarded one must not ride along
  await page.getByRole("button", { name: "Favorit" }).click();
  await expect(page.getByRole("button", { name: "Favorit" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.reload();
  await unlock(page);
  await expect(fields(page)).toContainText("weber-haustechnik");
  await expect(fields(page)).not.toContainText("verworfen");
});
