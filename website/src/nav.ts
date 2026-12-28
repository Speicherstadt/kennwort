import type { Nav } from "@speicherstadt/docs";

/**
 * The sidebar: file without .md, then its name, also the title of a page without its own `title:`. A new page in docs/
 * is added here (scripts/docs-pages.test.ts holds the pages the plan lists).
 */
export const nav: Nav = [
  ["index", "Start"],
  ["ueberblick", "Documentation"],
  ["faq", "FAQ"],
  {
    label: "Set up and operate",
    items: [
      ["installation", "Installation"],
      ["anmeldedienst", "Single sign-on and deep links"],
      ["updates", "Updates"],
      ["backup", "Backups"],
      ["restore", "Restore"],
      ["monitoring", "Status and security log"],
    ],
  },
  {
    label: "Account",
    items: [
      ["konto", "Account and unlocking"],
      ["devices", "Devices and locking"],
      ["passphrase", "Passphrase and recovery"],
      ["emergency-access", "Emergency access"],
    ],
  },
  {
    label: "Vaults and entries",
    items: [
      ["tresore", "Vaults"],
      ["eintraege", "Entries"],
      ["entry-contents", "Types, fields and files"],
      ["entry-sharing", "Share, move and restore"],
      ["passwords", "Fix and generate passwords"],
      ["sicherheit", "Security overview"],
    ],
  },
  {
    label: "Apps and tools",
    items: [
      ["extension", "Browser extension"],
      ["extension-saving", "Saving and passkeys"],
      ["extension-security", "Extension permissions"],
      ["handy", "Phone and app"],
      ["cli", "Command line"],
      ["cli-run", "Secrets for programs"],
    ],
  },
  {
    label: "Move in and out",
    items: [
      ["import-export", "Import and export"],
      ["import-formats", "Import formats"],
      ["import-files", "Files, KeePass, Bitwarden"],
    ],
  },
  {
    label: "Team and admin",
    items: [
      ["team", "Team"],
      ["verwaltung", "Administration"],
      ["audit-log", "Audit log"],
      ["einmal-links", "One-time links"],
      ["mitteilungen", "Notifications"],
      ["handwerk", "Trades and IT providers"],
    ],
  },
  {
    label: "Security and privacy",
    items: [
      ["datenschutz", "Privacy"],
      ["kryptografie", "Cryptography"],
      ["pruefung", "Overview for auditors"],
      ["sicherheitsdesign", "Security design"],
    ],
  },
  {
    label: "Development",
    items: [
      ["entwicklung", "Development"],
      ["mitwirken", "Contributing"],
      ["extension-development", "Build the extension"],
      ["handy-development", "Build the phone app"],
      ["lasttest", "Load test"],
    ],
  },
];
