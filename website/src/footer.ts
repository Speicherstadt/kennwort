import type { Footer } from "@speicherstadt/docs";

export const footer: Footer = {
  claim: {
    en: "Self-hosted password manager for small businesses.",
    de: "Selbst gehosteter Passwortmanager für kleine Betriebe.",
  },
  columns: [],
  legal: {
    text: {
      en: "License AGPL-3.0 · © Tristan Teufel and contributors",
      de: "Lizenz AGPL-3.0 · © Tristan Teufel und Mitwirkende",
    },
    links: [
      {
        label: { en: "Legal notice", de: "Impressum" },
        href: "https://teufel-it.de/de/impressum/",
      },
      {
        label: { en: "Privacy", de: "Datenschutz" },
        href: "https://speicherstadt.org/datenschutz/",
      },
    ],
  },
};
