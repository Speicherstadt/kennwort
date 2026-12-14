/**
 * Copying from the inline menu (#183). The menu is a frame of the extension inside someone else's
 * page, and the Clipboard API follows that page's permissions policy: the content script's frame
 * allows `clipboard-write` (content/menu-frame.ts), but a page that denies it to itself, as strict
 * sites do with `Permissions-Policy: clipboard-write=()`, cannot pass it on. There the menu copies
 * the selection of a field of its own instead (`execCommand("copy")`), which no policy of the page
 * governs and which works only right after a click or key press of the person, as here. Seen in
 * Chromium, the only engine whose menu copies at all (visibility.ts): e2e/extension-totp.spec.ts.
 * The menu reads no clipboard.
 */

/** Copies the text out of this frame; rejects when the browser refuses both ways */
export const copyFromFrame = async (
  text: string,
  doc: Document = document,
  clipboard: Pick<Clipboard, "writeText"> | undefined = navigator.clipboard,
) => {
  try {
    if (!clipboard) throw new Error("no Clipboard API");
    await clipboard.writeText(text);
    return;
  } catch {
    // Blocked by the page's policy, or not there: the selection below
  }
  const focused = doc.activeElement as HTMLElement | null;
  const field = doc.createElement("textarea");
  field.value = text;
  field.readOnly = true;
  field.setAttribute("aria-hidden", "true");
  field.style.cssText = "position: fixed; top: 0; left: 0; width: 1px; height: 1px; opacity: 0;";
  doc.body.append(field);
  field.focus();
  field.select();
  const copied = doc.execCommand("copy");
  field.remove();
  focused?.focus();
  if (!copied) throw new Error("the browser refused to copy");
};
