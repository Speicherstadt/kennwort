/** What several files of the website need: address, repository, language, description. */

export const SITE = "https://kennwort.app";
export const REPO = "https://github.com/Speicherstadt/kennwort";
export const DESCRIPTION =
  "Kennwort: the self-hosted, end-to-end encrypted password manager for teams in small businesses – web app, browser extension and app, with no cost per user.";
export const LANGUAGES = { en: "English" };

/** Search engines read the start page as a free security application (schema.org) */
export const structuredData = {
  en: {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: "Kennwort",
    url: `${SITE}/`,
    description: DESCRIPTION,
    inLanguage: "en",
    applicationCategory: "SecurityApplication",
    operatingSystem: "Linux, Docker",
    isAccessibleForFree: true,
    license: "https://www.gnu.org/licenses/agpl-3.0.html",
    installUrl: `${SITE}/installation.html`,
    offers: { "@type": "Offer", price: "0", priceCurrency: "EUR" },
    sameAs: [REPO],
  },
};
