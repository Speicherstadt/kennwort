/**
 * The address „Öffnen“ at a website field goes to (issue 199), or nothing. A field's value is
 * whatever someone typed or imported, or what another member of the vault wrote, so only http and
 * https ever become a link (web-address.ts, as for „Jetzt ändern“): `javascript:`, `data:` and
 * every other scheme stay text to copy. The link is what the URL parser made of the value, never
 * the value itself.
 */
import { webAddress } from "@kennwort/client/entries/web-address.ts";

const IPV4 = /^\d{1,3}(?:\.\d{1,3}){3}$/;

/**
 * Without a scheme only what looks like a host: a single word such as „Notiz“ is no address, and
 * neither is a number, which the URL parser reads as an IP address ("4711" as 0.0.18.103). An IP
 * address counts when it was typed as the one the parser made of it.
 */
const looksLikeHost = (typed: string, host: string) =>
  host === "localhost" || (host.includes(".") && (!IPV4.test(host) || typed.includes(host)));

/**
 * A user name or password before the host: "sparkasse.test@evil.test" reads like the bank and
 * opens evil.test, so such an address stays text to copy
 */
const hasUserinfo = (url: URL) => url.username !== "" || url.password !== "";

export const openableUrl = (value: string): string | undefined => {
  const address = webAddress(value);
  return address &&
    !hasUserinfo(address.url) &&
    (address.explicit || looksLikeHost(value, address.url.hostname))
    ? address.url.href
    : undefined;
};
