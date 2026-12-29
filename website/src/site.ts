/** What several files of the website need: address, repository, languages, description. */
import { createRoutes } from "@speicherstadt/docs";

export const SITE = "https://kennwort.app";
export const REPO = "https://github.com/Speicherstadt/kennwort";
export const DESCRIPTION =
  "Kennwort: the self-hosted, end-to-end encrypted password manager for teams in small businesses – web app, browser extension and app, with no cost per user.";
const DESCRIPTION_DE =
  "Kennwort: der selbst gehostete, Ende-zu-Ende-verschlüsselte Passwortmanager für Teams in kleinen Betrieben – Web-App, Extension und App, ohne Kosten pro Nutzer.";

export const LANGUAGES = { en: "English", de: "Deutsch" };
export const routes = createRoutes({ site: SITE, languages: Object.keys(LANGUAGES) });

const application = (lang: "en" | "de") => ({
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "Kennwort",
  url: routes.address("index", lang),
  description: lang === "de" ? DESCRIPTION_DE : DESCRIPTION,
  inLanguage: lang,
  applicationCategory: "SecurityApplication",
  operatingSystem: "Linux, Docker",
  isAccessibleForFree: true,
  license: "https://www.gnu.org/licenses/agpl-3.0.html",
  installUrl: `${SITE}/installation.html`,
  offers: { "@type": "Offer", price: "0", priceCurrency: "EUR" },
  sameAs: [REPO],
});

/** Search engines read the start page as a free security application (schema.org) */
export const structuredData = { en: application("en"), de: application("de") };
