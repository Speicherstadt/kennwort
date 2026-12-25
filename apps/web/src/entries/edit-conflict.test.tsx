import { createEntryStore } from "@kennwort/client/entries/entry-store.ts";
import { loadVaults, newVault } from "@kennwort/client/vaults/vaults.ts";
import { attachFile, type EntryContent, memoryServer } from "@kennwort/core";
import { setLocale } from "@kennwort/ui";
import { render } from "@solidjs/web";
import { flush } from "solid-js";
import { afterEach, describe, expect, it } from "vitest";
import type { Navigation } from "../navigation.ts";
import type { VaultStore } from "../vaults/vault-store.ts";
import { jonasWithVaults } from "../vaults/vaults.test-kit.ts";
import { lostIn } from "./edit-conflict.tsx";
import { createEntries } from "./entries-wiring.tsx";

// Issue #321: the form is open on one device while another one saves the same entry
const end = { dispose: () => {} };
afterEach(() => {
  end.dispose();
  document.body.innerHTML = "";
});
const turns = async () => {
  for (const _ of [1, 2]) {
    await new Promise((resolve) => setTimeout(resolve, 30));
    flush();
  }
};

type Field = EntryContent["fields"][number];
const TOTP = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
const router: EntryContent = {
  type: "login",
  title: "Router",
  tags: ["Büro"],
  favorite: false,
  history: [],
  // Written on a device in English: opening the form in German changes no name
  fields: [
    { id: "username", name: "Username", value: "admin", kind: "text" },
    { id: "password", name: "Password", value: "alt-1", kind: "secret" },
    { id: "website", name: "Website", value: "https://r.example ", kind: "url" },
    { id: "c-note", name: "Hinweis", value: "Keller", kind: "note" },
  ],
};
const withValues = (values: Record<string, string>, more: Partial<EntryContent> = {}) => ({
  ...router,
  fields: router.fields.map((f) => ({ ...f, value: values[f.id] ?? f.value })),
  ...more,
});
const added = (content: EntryContent, ...fields: Field[]) => ({
  ...content,
  fields: [...content.fields, ...fields],
});

/** Jonas has the router's form open; `other` is the colleague's device on the same server */
const formOpen = async () => {
  setLocale("de", { reload: false });
  const w = await jonasWithVaults();
  const { session } = w.c;
  const vault = await newVault(w.api, session, "Büro");
  const loaded = await loadVaults(w.api, session);
  if (!vault.ok || !loaded.ok) throw new Error("no vault");
  const { vaults, trust } = loaded.value;
  const server = memoryServer();
  const net = { lost: false };
  const mine = {
    ...server,
    push: async (...args: Parameters<typeof server.push>) => {
      const answer = await server.push(...args);
      if (net.lost) throw new Error("connection lost");
      return answer;
    },
  };
  const other = createEntryStore(() => server, session);
  await other.load(vaults, trust);
  const saved = await other.save(vault.value, router);
  if (!saved.ok) throw new Error(saved.error);
  const id = saved.value;
  const gone: string[] = [];
  const nav = {
    route: () => ({ page: "entries", filter: { kind: "all" }, entry: id }),
    go: (to: string) => void gone.push(to),
    setGuard: () => () => {},
  } as unknown as Navigation;
  const shown = { shown: () => ({ state: "ready", vaults }) } as unknown as VaultStore;
  const last = {} as { entries: ReturnType<typeof createEntries> };
  const root = document.createElement("div");
  document.body.append(root);
  end.dispose = render(() => {
    const entries = createEntries(() => mine, session);
    last.entries = entries;
    const Editor = entries.editor;
    return (
      <>
        <Editor nav={nav} vaults={shown} />
        {entries.conflictNotice()}
      </>
    );
  }, root);
  flush();
  await last.entries.load(vaults, trust);
  flush();
  const [entry] = last.entries.entries();
  if (!entry) throw new Error("no entry");
  last.entries.startChange(entry);
  flush();
  /** Types into the input or text area that shows this value now */
  const type = (now: string, value: string) => {
    const inputs = [...root.querySelectorAll<HTMLInputElement>("input, textarea")];
    const input = inputs.find((i) => i.value === now);
    if (!input) throw new Error(`no field with ${now}`);
    input.value = value;
    input.dispatchEvent(new InputEvent("input", { bubbles: true }));
    flush();
  };
  const save = async () => {
    (root.querySelector("form") as HTMLFormElement).requestSubmit();
    await turns();
  };
  /** What everyone sees now */
  const stored = async () => {
    await other.pullVault(vault.value);
    flush();
    return other.entries().find((e) => e.idText === id)?.content;
  };
  const colleague = async (content: EntryContent) =>
    expect((await other.save(vault.value, content, id)).ok).toBe(true);
  const pullHere = async () => {
    await last.entries.pullVault(vault.value);
    flush();
  };
  const notice = () => root.querySelector("[role=status]")?.textContent ?? "";
  const isOpen = () => root.querySelector("form") !== null;
  const error = () => root.querySelector("[role=alert]")?.textContent ?? "";
  const at = { id, vault: vault.value };
  return {
    ...at,
    root,
    net,
    other,
    type,
    save,
    stored,
    colleague,
    pullHere,
    notice,
    isOpen,
    error,
  };
};
type Open = Awaited<ReturnType<typeof formOpen>>;
const valueIn = (content: EntryContent | undefined, id: string) =>
  content?.fields.find((f) => f.id === id)?.value;

describe.each([
  ["before the save, over the live channel", (f: Open) => f.pullHere()],
  ["only with the save", async () => {}],
])("a colleague's change that arrives %s", (_, arrive) => {
  it("stays where the person changed something else", async () => {
    const f = await formOpen();
    const file = attachFile(
      { name: "Plan.pdf", type: "application/pdf", bytes: new Uint8Array(3) },
      { vaultId: new Uint8Array(16), entryId: new Uint8Array(16) },
    );
    if (!file.ok) throw new Error(file.error);
    const pin: Field = { id: "c-pin", name: "PIN", value: "4711", kind: "text" };
    const totp: Field = { id: "totp", name: "One-time code", value: TOTP, kind: "totp" };
    const theirs = withValues(
      { username: "root", password: "neu-2", "c-note": "Dach" },
      { tags: ["Büro", "Netz"], favorite: true },
    );
    await f.colleague(added(theirs, pin, totp, file.value.field));
    await arrive(f);
    f.type("Router", "Router Lager");
    await f.save();
    const now = await f.stored();
    expect(now).toEqual({
      ...added(theirs, pin, totp, file.value.field),
      title: "Router Lager",
      history: [],
    });
    expect(f.isOpen()).toBe(false);
    expect(f.notice()).toBe("");
  });

  it("wins on the same field; the person's value is kept and the app says where", async () => {
    const f = await formOpen();
    await f.colleague(
      withValues({ username: "root", password: "anna", "c-note": "Dach" }, { title: "Router A" }),
    );
    await arrive(f);
    f.type("Router", "Router J");
    f.type("admin", "jonas");
    f.type("alt-1", "jonas-geheim");
    f.type("Keller", "Halle");
    await f.save();
    const now = await f.stored();
    expect(now?.title).toBe("Router A");
    expect(["username", "password", "c-note"].map((id) => valueIn(now, id))).toEqual([
      "root",
      "anna",
      "Dach",
    ]);
    const kept = now?.history.map((h) => [h.fieldId, h.value]);
    for (const item of [
      ["title", "Router J"],
      ["username", "jonas"],
      ["password", "jonas-geheim"],
      ["c-note", "Halle"],
    ])
      expect(kept).toContainEqual(item);
    expect(f.isOpen()).toBe(false);
    expect(f.notice()).toContain("Jemand anderes hat gleichzeitig dasselbe geändert");
    expect(f.notice()).toContain("Titel: Router J");
    expect(f.notice()).toContain("Benutzername: jonas");
    expect(f.notice()).toContain("Hinweis: Halle");
    expect(f.notice()).toContain("Passwort: Dein Wert steht unter „Frühere Passwörter“.");
    expect(f.notice()).not.toContain("jonas-geheim");
    [...f.root.querySelectorAll("button")].find((b) => b.textContent === "Verstanden")?.click();
    flush();
    expect(f.notice()).toBe("");
  });

  it("does not bring back an entry deleted for good, and keeps what was typed", async () => {
    const f = await formOpen();
    await f.other.trashEntry(f.vault, f.id);
    expect((await f.other.purgeEntry(f.vault, f.id)).ok).toBe(true);
    await arrive(f);
    f.type("Router", "Router Lager");
    await f.save();
    expect(await f.stored()).toBeUndefined();
    expect(f.isOpen()).toBe(true);
    expect(f.error()).toContain("Der Eintrag wurde gelöscht oder verschoben");
  });

  it("keeps the form open when the entry went into the trash", async () => {
    const f = await formOpen();
    expect((await f.other.trashEntry(f.vault, f.id)).ok).toBe(true);
    await arrive(f);
    f.type("Router", "Router Lager");
    await f.save();
    expect(await f.stored()).toBeUndefined();
    expect(f.isOpen()).toBe(true);
    expect(f.error()).toContain("Der Eintrag wurde gelöscht oder verschoben");
  });
});

describe("saving again after the answer was lost", () => {
  it("adds nothing twice and reports no conflict with oneself", async () => {
    const f = await formOpen();
    f.type("alt-1", "neu-2");
    f.net.lost = true;
    await f.save();
    expect(f.isOpen()).toBe(true);
    f.net.lost = false;
    await new Promise((resolve) => setTimeout(resolve, 1100));
    await f.pullHere();
    await f.save();
    const now = await f.stored();
    expect(valueIn(now, "password")).toBe("neu-2");
    expect(now?.history.map((h) => h.value)).toEqual(["alt-1"]);
    expect(f.notice()).toBe("");
    expect(f.isOpen()).toBe(false);
  });
});

describe("lostIn", () => {
  const withCode = (value: string) =>
    added(router, { id: "totp", name: "Einmalcode", value, kind: "totp" });
  it("never shows the key of a one-time code, and says it was not taken over", () => {
    expect(lostIn(withCode("A"), withCode("B"), withCode("C"))).toEqual([
      { name: "Einmalcode", at: "code" },
    ]);
  });

  it("names a value that stays beside the other as a field of its own", () => {
    const own = (id: string, name: string): Field => ({ id, name, value: "1", kind: "text" });
    const saved = added(router, own("c-1", "Anna"), own("c-1~5", "Jonas"));
    expect(
      lostIn(added(router, own("c-1", "x")), added(router, own("c-1", "Jonas")), saved),
    ).toEqual([{ name: "Jonas", at: "beside" }]);
  });

  it("says nothing of what was left alone, cleared or taken as it is", () => {
    expect(lostIn(router, router, withValues({ username: "root" }))).toEqual([]);
    expect(lostIn(router, withValues({ username: "" }), withValues({ username: "root" }))).toEqual(
      [],
    );
    const mine = withValues({ username: "jonas" });
    expect(lostIn(router, mine, mine)).toEqual([]);
  });
});
