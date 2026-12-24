// What the screenshots of the docs and those of the extension stores share
import type { Page } from "@playwright/test";
import { PASSPHRASE } from "../account.ts";

export const SERVER = "http://localhost:5176";

/** Waits until fonts and pictures are in and nothing moves any more */
export const settle = async (page: Page) => {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(400);
};

const CONNECT = {
  de: {
    account: "Konto-ID",
    secretKey: "Geräteschlüssel (Secret Key)",
    submit: "Verbinden und entsperren",
  },
  en: { account: "Account ID", secretKey: "Secret Key", submit: "Connect and unlock" },
} as const;

/** Fills in the popup's first screen, as a person does from the recovery kit */
export const connectPopup = async (
  popup: Page,
  language: keyof typeof CONNECT,
  { accountId, secretKey }: { accountId: string; secretKey: string },
) => {
  const labels = CONNECT[language];
  await popup.getByLabel("Server", { exact: true }).fill(SERVER);
  await popup.getByLabel(labels.account, { exact: true }).fill(accountId);
  await popup.getByLabel(labels.secretKey, { exact: true }).fill(secretKey);
  await popup.getByLabel("Passphrase", { exact: true }).fill(PASSPHRASE);
  await popup.getByRole("button", { name: labels.submit }).click();
};
