import { existsSync, readdirSync, readFileSync } from "node:fs";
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
// - fullBackupContent with every domain excluded: read on Android 11 and earlier; the
//   documentation calls it ignored from 12 on, AOSP still reads it where the extraction rules
//   lack a section (see <cross-platform-transfer> below)
//
// KENNWORT_ANDROID_MANIFEST points the same checks at the merged manifest of a Gradle build
// (android.yml), which is what ends up in the APK.
const sourceSets = join(import.meta.dirname, "../src-tauri/gen/android/app/src");
const main = join(sourceSets, "main");
const manifest = readFileSync(
  process.env.KENNWORT_ANDROID_MANIFEST ?? join(main, "AndroidManifest.xml"),
  "utf8",
);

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

/** The resource an attribute like android:dataExtractionRules="@xml/name" points to. */
const resource = (attribute: string): string => {
  const reference = application().getAttribute(`android:${attribute}`) ?? "";
  const name = /^@xml\/([a-z0-9_]+)$/.exec(reference)?.[1];
  if (!name) throw new Error(`android:${attribute} names no @xml resource: "${reference}"`);
  return name;
};

/** The rules file of that resource: main source set, no qualifier. */
const rules = (attribute: string): Document =>
  parse(readFileSync(join(main, "res/xml", `${resource(attribute)}.xml`), "utf8"));

const entries = (directory: string): string[] =>
  existsSync(directory) ? readdirSync(directory) : [];

/**
 * Every file of the app module that defines an @xml resource, relative to app/src. Android takes
 * the best match for the device, so res/xml-v31/name.xml would replace res/xml/name.xml from
 * Android 12 on, and Gradle prefers a build type's or flavor's source set to main:
 * https://developer.android.com/guide/topics/resources/providing-resources
 * https://developer.android.com/build/build-variants#sourcesets
 */
const definitions = (name: string): string[] =>
  entries(sourceSets).flatMap((set) =>
    entries(join(sourceSets, set, "res"))
      .filter((directory) => /^xml(-|$)/.test(directory))
      .map((directory) => join(set, "res", directory, `${name}.xml`))
      .filter((file) => existsSync(join(sourceSets, file))),
  );

const children = (parent: Element | null): Element[] => [...(parent?.children ?? [])];

/** The domains a section excludes as a whole (path "." is the domain's own directory). */
const excludedWhole = (section: Element | null): string[] =>
  children(section)
    .filter((rule) => rule.tagName === "exclude" && rule.getAttribute("path") === ".")
    .map((rule) => rule.getAttribute("domain") ?? "");

const tags = (section: Element | null): string[] => children(section).map((rule) => rule.tagName);

describe("the Android app's data stays out of backups and device transfers", () => {
  it("switches Auto Backup off", () => {
    expect(application().getAttribute("android:allowBackup")).toBe("false");
  });

  it("names no backup agent that could write its own backup", () => {
    expect(application().hasAttribute("android:backupAgent")).toBe(false);
  });

  it.each(["cloud-backup", "device-transfer"])(
    "excludes every domain from %s on Android 12 and later",
    (mode) => {
      const root = rules("dataExtractionRules").documentElement;
      expect(root.tagName).toBe("data-extraction-rules");
      const sections = children(root).filter((section) => section.tagName === mode);
      expect(sections).toHaveLength(1);
      expect(excludedWhole(sections[0] ?? null).sort()).toEqual([...domains].sort());
      // One <include> would not widen the backup (<exclude> wins), but nothing belongs in it
      expect(new Set(tags(sections[0] ?? null))).toEqual(new Set(["exclude"]));
    },
  );

  // <cross-platform-transfer> (to iOS, Android 16 QPR2 and later) is no third section to exclude
  // from but the opt-in: it names the iOS app that gets the data ("data is only transferred to
  // the specified app"). AOSP transfers only with allowBackup and such a section
  // (BackupEligibilityRules.isAppBackupAllowed, android16-qpr2-release and android17-release);
  // for a section left out, cloud and cross-platform fall back to fullBackupContent
  // (FullBackup.BackupScheme.parseSchemeForBackupDestination), a device transfer does not.
  it("has no section for a transfer the rules do not exclude", () => {
    const root = rules("dataExtractionRules").documentElement;
    expect(tags(root).sort()).toEqual(["cloud-backup", "device-transfer"]);
  });

  // The checks here read res/xml of the main source set, so that has to be what the phone reads
  it.each(["dataExtractionRules", "fullBackupContent"])(
    "defines the rules of %s once, with no qualifier or source set to replace them",
    (attribute) => {
      const name = resource(attribute);
      expect(definitions(name)).toEqual([join("main/res/xml", `${name}.xml`)]);
    },
  );

  it("excludes every domain on Android 11 and earlier", () => {
    const root = rules("fullBackupContent").documentElement;
    expect(root.tagName).toBe("full-backup-content");
    expect(excludedWhole(root).sort()).toEqual([...domains].sort());
    expect(new Set(tags(root))).toEqual(new Set(["exclude"]));
  });
});
