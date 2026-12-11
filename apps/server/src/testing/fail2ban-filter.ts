// The fail2ban filter of docs/verwaltung.md (issue #196), applied the way fail2ban applies it
import { readFileSync } from "node:fs";
import { join } from "node:path";

/** The docs' failregex; <ADDR> is an address and nothing else (fail2ban, server/failregex.py) */
export const failregex = () => {
  const doc = readFileSync(join(import.meta.dirname, "../../../../docs/verwaltung.md"), "utf8");
  const pattern = /^failregex = (.+)$/m.exec(doc)?.[1];
  if (!pattern) throw new Error("docs/verwaltung.md has no failregex");
  return new RegExp(pattern.replace("<ADDR>", "(?<addr>[0-9a-fA-F.:]+)"));
};

const found = (lines: readonly string[]) =>
  lines.flatMap((line) => failregex().exec(line)?.groups?.addr ?? []);

/** The addresses the filter counts when fail2ban reads the lines from a file, as written */
export const countedInFile = (lines: readonly string[]) => found(lines);

/**
 * The same for the journal (backend = systemd): fail2ban searches "host unit[pid]: MESSAGE"
 * (fail2ban @52f8006, server/filtersystemd.py, formatJournalEntry), not the message alone
 */
export const countedInJournal = (lines: readonly string[]) =>
  found(lines.map((line) => `server kennwort[812]: ${line}`));
