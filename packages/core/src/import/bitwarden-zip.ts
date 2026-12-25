/**
 * Bitwarden's export with attached files (#195), format ".zip (with attachments)": `data.json` as in
 * the JSON export (bitwarden-json.ts) and the files under `attachments/`, one folder for each item
 * that has any. Bitwarden names the folder after the item, not after its ID: signs a file system
 * refuses become `_`, and of several items with one name and files the second gets `_1`, the third
 * `_2`. Source: bitwarden/clients, libs/tools/export-vault-core/src/services/
 * individual-vault-export.service.ts (getDecryptedExportZip). Folders named by the ID are what Proton
 * Pass's importer reads (ProtonMail/WebClients, packages/pass/lib/import/providers/bitwarden/
 * bitwarden.archive.reader.ts), so they count as well.
 *
 * `data.json` does not say which items have files. Where a folder could belong to more than one item,
 * nobody can tell whose it is: its files are named as unplaced, never put into the wrong entry.
 */
import { readBitwardenJson } from "./bitwarden-json.ts";
import { type FoundFile, fileField, withFiles } from "./files.ts";
import { inMemory } from "./source.ts";
import type { ZipParser } from "./types.ts";
import { openZipped, type Zip, zippedFiles } from "./zip.ts";

type Item = { id: string; name: string };
type InFolder = { path: string; folder: string; name: string; file: FoundFile };

const filesIn = (zip: Zip): InFolder[] =>
  zippedFiles(zip, "attachments/").map(({ path, file }) => {
    const slash = path.indexOf("/");
    const [folder, name] = [path.slice(0, Math.max(0, slash)), path.slice(slash + 1)];
    return { path, folder, name, file: { ...file, name, entry: folder } };
  });

/** An item's name as a folder, as Bitwarden writes it */
const folderName = (name: string) => name.replace(/[/\\><:"|?*]/g, "_").replace(/__+/g, "_");

/**
 * The item each folder belongs to; none for one nobody can tell. Items with one name take their
 * folders in order, but only those with files: the folders say whose they are only when there is one
 * for each of the items
 */
const ownersOf = (items: readonly Item[], folders: ReadonlySet<string>) => {
  const owners = new Map<string, Item | undefined>();
  for (const [name, same] of Map.groupBy(items, (item) => item.name)) {
    const own = same.map((_, i) => (i === 0 ? folderName(name) : `${folderName(name)}_${i}`));
    const each = own.every((folder) => folders.has(folder));
    for (const [i, folder] of own.entries())
      owners.set(folder, each && !owners.has(folder) ? same[i] : undefined);
  }
  for (const item of items) owners.set(item.id, item);
  return owners;
};

/** Which files each item has; what lies in no folder is nobody's, not that of an item without a name */
const placed = (items: readonly Item[], files: readonly InFolder[]) => {
  const owners = ownersOf(items, new Set(files.map((file) => file.folder)));
  return Map.groupBy(files, ({ folder }) => (folder === "" ? undefined : owners.get(folder)));
};

export const openBitwardenZip = openZipped(
  "data.json", // i18n-ignore: file name in the vendor's ZIP
  (data, zip) => {
    const files = filesIn(zip);
    const read = readBitwardenJson(data, (items) => {
      const of = placed(items, files);
      return (item) => (of.get(item) ?? []).map(({ path, name }) => fileField(path, name));
    });
    return read.ok ? withFiles(read.value, new Map(files.map((f) => [f.path, f.file]))) : read;
  },
);
export const parseBitwardenZip: ZipParser = inMemory(openBitwardenZip);
