import type { Nav } from "@speicherstadt/docs";

/**
 * The sidebar: file without .md, then its name, also the title of a page without its own `title:`. A new page in docs/
 * is added here (scripts/docs-pages.test.ts holds the pages the plan lists).
 */
export const nav: Nav = [
  ["index", "Kennwort"],
  ["ueberblick", "All features"],
  ["konto", "Account and unlocking"],
  ["team", "Team"],
  ["tresore", "Vaults"],
  ["eintraege", "Entries"],
  ["einmal-links", "One-time links"],
  ["mitteilungen", "Notifications"],
  ["anmeldedienst", "Single sign-on and deep links"],
  ["handwerk", "Trades and IT service providers"],
  ["datenschutz", "Privacy"],
  ["sicherheit", "Security overview"],
  ["extension", "Browser extension"],
  ["cli", "Command line"],
  ["handy", "Phone and app"],
  ["import-export", "Import and export"],
  {
    label: "Operations",
    items: [
      ["installation", "Installation"],
      ["verwaltung", "Administration"],
      ["backup", "Backups"],
      ["updates", "Updates"],
      ["lasttest", "Load test"],
    ],
  },
  ["kryptografie", "Cryptography"],
  ["pruefung", "Overview for auditors"],
  ["sicherheitsdesign", "Security design"],
  ["faq", "FAQ"],
  {
    label: "Development",
    items: [
      ["plan", "Project plan"],
      ["entwicklung", "Development"],
      ["mitwirken", "Contributing"],
    ],
  },
];
