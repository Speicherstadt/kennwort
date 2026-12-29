import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// The plan (docs/plan.md, "Documentation, screenshots and demo") lists the pages the website must
// have; each name maps to its file, and that file must exist and be in the website's nav.
const root = join(import.meta.dirname, "..");
const read = (path: string) => readFileSync(join(root, path), "utf8");

const pageFiles: Record<string, string> = {
  Overview: "index.md",
  Installation: "installation.md",
  Cryptography: "kryptografie.md",
  "Security design": "sicherheitsdesign.md",
  "Import and export": "import-export.md",
  Extension: "extension.md",
  "Phone and app": "handy.md",
  Administration: "verwaltung.md",
  FAQ: "faq.md",
  Privacy: "datenschutz.md",
};

const planPages = (plan: string): string[] => {
  const match = /Pages:\s*([^.]+)\./.exec(plan.slice(plan.indexOf("- **Docs**")));
  if (!match?.[1]) throw new Error("plan lists no doc pages");
  return match[1].split(",").map((name) => name.replace(/\s+/g, " ").trim());
};

// Read as text: nav.ts imports types from website/node_modules, which the tests do not install
const navFiles = (source: string): string[] =>
  [...source.matchAll(/\["([\w-]+)", "[^"]+", "[^"]+"\]/g)].map((match) => `${match[1]}.md`);

describe("doc pages from the plan", () => {
  const pages = planPages(read("docs/plan.md"));
  const nav = navFiles(read("website/src/nav.ts"));

  it("reads the plan's page list", () => {
    expect(pages).toContain("Phone and app");
  });

  it.each(pages)("“%s” has a file in docs/ and in the nav", (name) => {
    const file = pageFiles[name];
    expect(file, `no file mapped for “${name}”`).toBeDefined();
    expect(existsSync(join(root, "docs", file ?? ""))).toBe(true);
    expect(nav).toContain(file);
  });

  // The plan is for contributors: it stays in the repository and is not a page of the website
  it("keeps the plan itself out of the nav", () => {
    expect(nav).not.toContain("plan.md");
  });
});
