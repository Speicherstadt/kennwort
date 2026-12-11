/**
 * The address „Öffnen“ at a website field goes to (issue 199), or nothing. A field's value is
 * whatever someone typed or imported, or what another member of the vault wrote, so only http and
 * https ever become a link: `javascript:`, `data:` and every other scheme stay text to copy. The
 * link is what the URL parser made of the value, never the value itself.
 */

const parsed = (value: string) => {
  try {
    return new URL(value);
  } catch {
    return undefined;
  }
};

const WEB = new Set(["http:", "https:"]);
/** A host as people type it without a scheme: sparkasse.de, www.datev.de/login */
const BARE_HOST = /^[a-z0-9-]+(\.[a-z0-9-]+)+([/?#]\S*)?$/i;

export const openableUrl = (value: string): string | undefined => {
  const text = value.trim();
  const url = parsed(BARE_HOST.test(text) ? `https://${text}` : text);
  return url && WEB.has(url.protocol) && url.hostname !== "" ? url.href : undefined;
};
