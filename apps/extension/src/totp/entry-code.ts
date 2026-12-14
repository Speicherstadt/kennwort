/**
 * The one-time code of an entry (#183), worked out by the same function as in the web app and the
 * CLI (`totpCode` in @kennwort/core, RFC 6238 in @kennwort/crypto). Only pages of the extension
 * that decrypted the entries call this: the popup and the inline menu. The key itself is shown
 * nowhere and leaves them in no message; what leaves is the code of the moment.
 */
import type { ShownEntry } from "@kennwort/client/entries/entries.ts";
import { totpCode } from "@kennwort/core";

/** The entry's key for one-time codes as stored: an otpauth link or a bare Base32 key */
const keyOf = (entry: ShownEntry) =>
  entry.fields.find((field) => field.kind === "totp" && field.value.trim() !== "")?.value;

/** The code at a time (milliseconds) and the seconds it still holds; undefined without a key */
export const codeOf = (entry: ShownEntry, nowMs: number) => {
  const key = keyOf(entry);
  const result = key === undefined ? undefined : totpCode(key, nowMs);
  return result?.ok ? result.value : undefined;
};

/** Whether the entry has a key that gives codes */
export const hasCode = (entry: ShownEntry) => codeOf(entry, 0) !== undefined;
