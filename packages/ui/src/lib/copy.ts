/**
 * Copying a value on a click, with a toast that names what was copied (DESIGN.md, Geheimnisfeld).
 * A copied secret does not stay on the clipboard (K-803): after 30 s it is cleared. The web app
 * never reads the clipboard (Permissions-Policy: clipboard-read=(), P-16), so it cannot compare;
 * it clears without reading, and only where that cannot hit a later copy from Kennwort itself:
 * the page has the focus and nothing was copied from it since. Only Chromium lets a page write
 * without a click; Firefox and Safari ask for one, so there nothing is cleared and the toast does
 * not say so (docs/handy.md). In the Android app the native side copies instead: it marks the clip
 * as sensitive (no preview in the system's clipboard overlay) and clears it itself (apps/mobile,
 * ClipboardPlugin.kt).
 */
import type { Toasts } from "../components/toast.tsx";
import { m } from "../paraglide/messages.js";

export const CLEAR_AFTER_MS = 30_000;

/** Where a copy goes: the browser's clipboard, or the app's native one */
export type SecretClipboard = {
  /** Copies the text; true when it is set to be cleared after CLEAR_AFTER_MS */
  copySecret: (text: string) => Promise<boolean>;
};

type TextClipboard = Pick<Clipboard, "writeText">;
type Schedule = (run: () => void, ms: number) => unknown;

/**
 * Chromium grants every page `clipboard-write` by default ("sanitized clipboard write is allowed by
 * default", components/permissions/contexts/clipboard_sanitized_write_permission_context.cc), and
 * with the permission a write needs no click; Firefox and Safari do not know the permission (the
 * query throws) and want a click for every write
 * (https://developer.mozilla.org/en-US/docs/Web/API/Clipboard_API#security_considerations).
 */
export const writesWithoutClick = async (scope: { permissions?: Permissions } = navigator) => {
  try {
    const status = await scope.permissions?.query({ name: "clipboard-write" as PermissionName });
    return status?.state === "granted";
  } catch {
    return false;
  }
};

/**
 * The one copy still to be cleared; any later copy from this page empties the set. Another tab of
 * Kennwort or the extension's popup has a set of its own (docs/handy.md names that limit).
 */
const pending = new Set<symbol>();
const forgetPending = () => pending.clear();

type Browser = {
  clipboard?: TextClipboard;
  schedule?: Schedule;
  writesWithoutClick?: () => Promise<boolean>;
  hasFocus?: () => boolean;
};

/** The web: the async Clipboard API, cleared without reading where the browser allows the write */
export const browserClipboard = ({
  clipboard = navigator.clipboard,
  schedule = (run, ms) => setTimeout(run, ms),
  writesWithoutClick: canClear = writesWithoutClick,
  hasFocus = () => document.hasFocus(),
}: Browser = {}): SecretClipboard => ({
  copySecret: async (text) => {
    await clipboard.writeText(text);
    forgetPending();
    if (!(await canClear())) return false;
    const mine = Symbol("copy");
    pending.add(mine);
    // What the person takes from the page by hand (Ctrl+C) must stay as well
    document.addEventListener("copy", forgetPending);
    document.addEventListener("cut", forgetPending);
    schedule(() => {
      // Without the focus another program may have copied since, and Chromium rejects the write
      // ("Document is not focused.", RejectIfDocumentNotFocused in blink's clipboard_promise.cc)
      if (pending.delete(mine) && hasFocus()) clipboard.writeText("").catch(() => {});
    }, CLEAR_AFTER_MS);
    return true;
  },
});

/** Copies what is not cleared (a link to pass on), so a secret's pending clear must not hit it */
export const copyPlain = async (text: string, clipboard: TextClipboard = navigator.clipboard) => {
  await clipboard.writeText(text);
  forgetPending();
};

type TauriInvoke = (command: string, args: Record<string, unknown>) => Promise<unknown>;

/** The Tauri app: the Rust command `copy_secret` hands the text to the Android plugin */
export const nativeClipboard = (invoke: TauriInvoke): SecretClipboard => ({
  copySecret: async (text) => {
    await invoke("copy_secret", { text });
    return true;
  },
});

/** iOS and desktop dev builds have no native plugin yet: the command fails, the web way copies */
const withFallback = (first: SecretClipboard, second: SecretClipboard): SecretClipboard => ({
  copySecret: async (text) => {
    try {
      return await first.copySecret(text);
    } catch {
      return await second.copySecret(text);
    }
  },
});

type TauriScope = { __TAURI_INTERNALS__?: { invoke?: TauriInvoke } };

/** The app's webview exposes Tauri's IPC; a browser does not, and keeps the web behaviour */
export const detectClipboard = (scope: TauriScope = globalThis as TauriScope): SecretClipboard => {
  const invoke = scope.__TAURI_INTERNALS__?.invoke;
  return invoke ? withFallback(nativeClipboard(invoke), browserClipboard()) : browserClipboard();
};

export const copyText = async (
  text: string,
  label: string,
  toasts: Toasts,
  clipboard: SecretClipboard = detectClipboard(),
) => {
  try {
    const clears = await clipboard.copySecret(text);
    const copied = clears ? m.field_copied_clearing : m.field_copied;
    toasts.show(copied({ field: label }), "success");
  } catch {
    // No clipboard (insecure context or denied): the value stays on screen to copy by hand
  }
};
