import { setLocale } from "@kennwort/ui";
import { render } from "@solidjs/web";
import { flush } from "solid-js";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  connectionOf,
  exportOffice,
  inBooks,
  inThread,
  KEY,
} from "../export/export-files.test-kit.ts";
import { attach } from "../files/attached-move.test-kit.ts";
import { type Office, office } from "../files/files.test-kit.ts";
import type { Navigation } from "../navigation.ts";
import { ImportPage } from "./import-page.tsx";

// #195: the page „Importieren“ with Kennwort's export that brings files
const page = { dispose: () => {} };
afterEach(() => {
  page.dispose();
  document.body.innerHTML = "";
});
const world = {} as { bytes: Uint8Array };
beforeAll(async () => {
  const o = await office();
  await attach(o, "Vertrag.txt");
  await attach(o, "Portliste.txt");
  world.bytes = new Uint8Array(await ((await exportOffice(o)).file as Blob).arrayBuffer());
}, 30_000);

const shows = (root: ParentNode, text: string) =>
  vi.waitFor(
    () => {
      flush();
      expect(root.textContent).toContain(text);
    },
    { timeout: 15_000 },
  );
const press = (root: ParentNode, name: string) => {
  const found = [...root.querySelectorAll("button")].find((b) => b.textContent?.trim() === name);
  if (!found) throw new Error(`no button ${name}`);
  found.click();
  flush();
};

/** The page with the export chosen and its passphrase sent */
const opened = async (o: Office, bytes: Uint8Array) => {
  setLocale("de", { reload: false });
  const deps = {
    vaults: () => [{ idText: o.books, name: "Buchhaltung" }],
    existing: () => [],
    save: () => o.store.saveImport,
    files: {
      connection: () => connectionOf(o),
      addFile: o.store.addFile,
      work: inThread,
      wait: async () => {},
    },
  };
  const nav = { go: vi.fn(), route: () => ({ page: "import" }) } as unknown as Navigation;
  const root = document.createElement("div");
  document.body.append(root);
  page.dispose = render(() => <ImportPage nav={nav} deps={deps} />, root);
  flush();
  press(root, "Kennwort (JSON)");
  const picker = root.querySelector<HTMLInputElement>('input[name="database"]');
  const field = root.querySelector<HTMLInputElement>('input[name="password"]');
  if (!picker || !field) throw new Error("no form");
  const file = new File([bytes as BlobPart], "kennwort-export.kennwort");
  Object.defineProperty(picker, "files", { value: [file], configurable: true });
  field.value = KEY;
  root.querySelector("form")?.requestSubmit();
  flush();
  return root;
};

describe("ImportPage with files", () => {
  it("says how many files come along, brings them, and names the one that was changed", async () => {
    const o = await office();
    const bytes = world.bytes.slice();
    bytes[bytes.length - 50] = (bytes.at(-50) as number) ^ 1;
    const root = await opened(o, bytes);
    await shows(root, "2 angehängte Dateien kommen mit (1 KiB).");
    press(root, "1 Eintrag importieren");
    await shows(root, "Import fertig");
    const alert = root.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain("Eine Datei fehlt jetzt in ihrem Eintrag:");
    expect(alert?.textContent).toContain("Sie ist beschädigt oder verändert.");
    expect(alert?.querySelector("li")?.textContent).toBe("Portliste.txt (Router Lager)");
    expect(await inBooks(o)).toHaveLength(1);
  }, 30_000);

  it("refuses an export that was cut on its way", async () => {
    const root = await opened(await office(), world.bytes.slice(0, -1));
    await shows(root, "Die Datei ist beschädigt oder wurde verändert.");
  }, 30_000);
});
