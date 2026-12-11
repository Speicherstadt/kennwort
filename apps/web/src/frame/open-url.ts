/**
 * The address „Öffnen“ at a website field goes to (issue 199), or nothing. A field's value is
 * whatever someone typed or imported, or what another member of the vault wrote, so only http and
 * https ever become a link (web-address.ts, as for „Jetzt ändern“): `javascript:`, `data:` and
 * every other scheme stay text to copy. The link is what the URL parser made of the value, never
 * the value itself.
 */
import { webAddress } from "@kennwort/client/entries/web-address.ts";

/** Without a scheme only what looks like a host: a single word such as „Notiz“ is no address */
const looksLikeHost = (host: string) => host.includes(".") || host === "localhost";

export const openableUrl = (value: string): string | undefined => {
  const address = webAddress(value);
  return address && (address.explicit || looksLikeHost(address.url.hostname))
    ? address.url.href
    : undefined;
};
