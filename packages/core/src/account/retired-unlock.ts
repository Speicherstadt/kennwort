/**
 * The boxes of AK a new passphrase replaced (issue #185, docs/sicherheitsdesign.md P-03), kept in
 * the account state under AK: a server that plays a replaced box back, so that the old passphrase
 * opens the account again, is noticed by every device whose state names it. Each box is named by
 *   SHA-512/256(enc("kennwort/retired-unlock/v1", box)), as base64url;
 * the names only grow, so two devices' states merge as their union.
 */
import { digest, encode } from "@kennwort/crypto";
import { z } from "zod";
import { encodeBytes } from "../sync/bytes.ts";

/** A box's name: 32 bytes as base64url */
export const RetiredUnlock = z.array(z.string().regex(/^[A-Za-z0-9_-]{43}$/));
export type RetiredUnlock = z.infer<typeof RetiredUnlock>;

export const retiredBoxId = (box: Uint8Array) =>
  encodeBytes(digest(encode("kennwort/retired-unlock/v1", box)));

/** Both sides' names, each once, in one order whichever side merges */
export const mergeRetiredUnlock = (mine: RetiredUnlock, theirs: RetiredUnlock): RetiredUnlock =>
  [...new Set([...mine, ...theirs])].sort();

/** The names with this box's added */
export const retireBox = (retired: RetiredUnlock, box: Uint8Array): RetiredUnlock =>
  mergeRetiredUnlock(retired, [retiredBoxId(box)]);

/** True for a box this state saw replaced: whoever serves it plays an old one back */
export const isRetiredBox = (state: { retiredUnlock: RetiredUnlock }, box: Uint8Array) =>
  state.retiredUnlock.includes(retiredBoxId(box));
