import type { Nav } from "@speicherstadt/docs";

/**
 * The sidebar: file without .md, then its English name (also the title of a page without its own `title:`) and its
 * German name. A new page in docs/
 * is added here (scripts/docs-pages.test.ts holds the pages the plan lists).
 */
export const nav: Nav = [
  ["index", "Start", "Start"],
  ["ueberblick", "Documentation", "Dokumentation"],
  ["faq", "FAQ", "FAQ"],
  {
    label: ["Set up and operate", "Einrichten und betreiben"],
    items: [
      ["installation", "Installation", "Installation"],
      ["anmeldedienst", "Single sign-on and deep links", "Single Sign-on und Deep Links"],
      ["updates", "Updates", "Updates"],
      ["backup", "Backups", "Backups"],
      ["restore", "Restore", "Wiederherstellen"],
      ["monitoring", "Status and security log", "Status und Sicherheitsprotokoll"],
    ],
  },
  {
    label: ["Account", "Konto"],
    items: [
      ["konto", "Account and unlocking", "Konto und Entsperren"],
      ["devices", "Devices and locking", "Geräte und Sperren"],
      ["passphrase", "Passphrase and recovery", "Passphrase und Wiederherstellung"],
      ["emergency-access", "Emergency access", "Notfallzugriff"],
    ],
  },
  {
    label: ["Vaults and entries", "Tresore und Einträge"],
    items: [
      ["tresore", "Vaults", "Tresore"],
      ["eintraege", "Entries", "Einträge"],
      ["entry-contents", "Types, fields and files", "Arten, Felder und Dateien"],
      ["entry-sharing", "Share, move and restore", "Teilen, verschieben, wiederherstellen"],
      ["passwords", "Fix and generate passwords", "Passwörter verbessern und erzeugen"],
      ["sicherheit", "Security overview", "Sicherheits-Übersicht"],
    ],
  },
  {
    label: ["Apps and tools", "Apps und Werkzeuge"],
    items: [
      ["extension", "Browser extension", "Browser-Extension"],
      ["extension-saving", "Saving and passkeys", "Speichern und Passkeys"],
      ["extension-security", "Extension permissions", "Berechtigungen der Extension"],
      ["handy", "Phone and app", "Handy und App"],
      ["cli", "Command line", "Kommandozeile"],
      ["cli-run", "Secrets for programs", "Geheimnisse für Programme"],
    ],
  },
  {
    label: ["Move in and out", "Umziehen und exportieren"],
    items: [
      ["import-export", "Import and export", "Import und Export"],
      ["import-formats", "Import formats", "Importformate"],
      ["import-files", "Files, KeePass, Bitwarden", "Dateien, KeePass, Bitwarden"],
    ],
  },
  {
    label: ["Team and admin", "Team und Verwaltung"],
    items: [
      ["team", "Team", "Team"],
      ["verwaltung", "Administration", "Verwaltung"],
      ["audit-log", "Audit log", "Protokoll"],
      ["einmal-links", "One-time links", "Einmal-Links"],
      ["mitteilungen", "Notifications", "Mitteilungen"],
      ["handwerk", "Trades and IT providers", "Handwerk und IT-Dienstleister"],
    ],
  },
  {
    label: ["Security and privacy", "Sicherheit und Datenschutz"],
    items: [
      ["datenschutz", "Privacy", "Datenschutz"],
      ["kryptografie", "Cryptography", "Kryptografie"],
      ["pruefung", "Overview for auditors", "Überblick für Prüfer"],
      ["sicherheitsdesign", "Security design", "Sicherheitsdesign"],
    ],
  },
  {
    label: ["Development", "Entwicklung"],
    items: [
      ["entwicklung", "Development", "Entwicklung"],
      ["mitwirken", "Contributing", "Mitwirken"],
      ["extension-development", "Build the extension", "Extension bauen"],
      ["handy-development", "Build the phone app", "Handy-App bauen"],
      ["lasttest", "Load test", "Lasttest"],
    ],
  },
];
