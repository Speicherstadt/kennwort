import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// #200: the WebView keeps the Secret Key (localStorage) and the offline copy (IndexedDB) in the
// app's data directory. Neither may leave the phone through Android's Auto Backup or a
// device-to-device transfer; a new phone joins through pairing. Rules after
// https://developer.android.com/identity/data/autobackup and
// https://developer.android.com/about/versions/12/behavior-changes-12#backup-restore:
// - allowBackup="false" ends cloud backup everywhere and device transfer up to Android 11; from
//   Android 12 on, some manufacturers still transfer device to device
// - dataExtractionRules (Android 12 and later) with every domain excluded in <cloud-backup> and
//   <device-transfer>; a missing section would leave that mode "fully enabled"
// - fullBackupContent (Android 11 and earlier, ignored from 12 on) with every domain excluded
//
// KENNWORT_ANDROID_MANIFEST points the same checks at the merged manifest of a Gradle build
// (android.yml), which is what ends up in the APK.
const main = join(import.meta.dirname, "../src-tauri/gen/android/app/src/main");
const manifest = readFileSync(
  process.env.KENNWORT_ANDROID_MANIFEST ?? join(main, "AndroidManifest.xml"),
  "utf8",
);
const android = "http://schemas.android.com/apk/res/android";

// Every domain the documentation lists; "You can't back up files outside these locations."
const domains = [
  "root",
  "file",
  "database",
  "sharedpref",
  "external",
  "device_root",
  "device_file",
  "device_database",
  "device_sharedpref",
];

const parse = (xml: string): Document => {
  const document = new DOMParser().parseFromString(xml, "application/xml");
  expect(document.querySelector("parsererror")).toBeNull();
  return document;
};

const application = (): Element => {
  const element = parse(manifest).querySelector("manifest > application");
  if (!element) throw new Error("no <application> in the manifest");
  return element;
};

/** The rules file an attribute like android:dataExtractionRules="@xml/name" points to. */
const rules = (attribute: string): Document => {
  const reference = application().getAttributeNS(android, attribute) ?? "";
  const name = /^@xml\/([a-z0-9_]+)$/.exec(reference)?.[1];
  if (!name) throw new Error(`android:${attribute} names no @xml resource: "${reference}"`);
  return parse(readFileSync(join(main, "res/xml", `${name}.xml`), "utf8"));
};

const children = (parent: Element | null): Element[] => [...(parent?.children ?? [])];

/** The domains a section excludes as a whole (path "." is the domain's own directory). */
const excludedWhole = (section: Element | null): string[] =>
  children(section)
    .filter((rule) => rule.tagName === "exclude" && rule.getAttribute("path") === ".")
    .map((rule) => rule.getAttribute("domain") ?? "");

const tags = (section: Element | null): string[] => children(section).map((rule) => rule.tagName);

describe("the Android app's data stays out of backups and device transfers", () => {
  it("switches Auto Backup off", () => {
    expect(application().getAttributeNS(android, "allowBackup")).toBe("false");
  });

  it("names no backup agent that could write its own backup", () => {
    expect(application().hasAttributeNS(android, "backupAgent")).toBe(false);
  });

  it.each([
    "cloud-backup",
    "device-transfer",
  ])("excludes every domain from %s on Android 12 and later", (mode) => {
    const root = rules("dataExtractionRules").documentElement;
    expect(root.tagName).toBe("data-extraction-rules");
    const sections = children(root).filter((section) => section.tagName === mode);
    expect(sections).toHaveLength(1);
    expect(excludedWhole(sections[0] ?? null).sort()).toEqual([...domains].sort());
    // One <include> would not widen the backup (<exclude> wins), but nothing belongs in it
    expect(new Set(tags(sections[0] ?? null))).toEqual(new Set(["exclude"]));
  });

  it("has no section for a transfer the rules do not exclude", () => {
    const root = rules("dataExtractionRules").documentElement;
    expect(tags(root).sort()).toEqual(["cloud-backup", "device-transfer"]);
  });

  it("excludes every domain on Android 11 and earlier", () => {
    const root = rules("fullBackupContent").documentElement;
    expect(root.tagName).toBe("full-backup-content");
    expect(excludedWhole(root).sort()).toEqual([...domains].sort());
    expect(new Set(tags(root))).toEqual(new Set(["exclude"]));
  });
});
