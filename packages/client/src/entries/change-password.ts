/**
 * Where „Jetzt ändern“ takes someone (K-603): the page a site names for changing a password, by
 * the W3C's "A Well-Known URL for Changing Passwords" (`/.well-known/change-password` on the
 * site's origin); a site that does not know it redirects to its start page or answers 404, which
 * the person sees and can go on from. A device on an IP address or a name without a dot (a router,
 * a NAS) has no such page: there it is the device's own start page.
 *
 * Only http and https, read by web-address.ts; the origin drops a path, query, fragment and any
 * user and password.
 */
import { webAddress } from "./web-address.ts";

export type ChangeLink = { url: string; wellKnown: boolean };

const IPV4 = /^\d{1,3}(?:\.\d{1,3}){3}$/;

/** A name with a dot that is no IP address: one that can have pages of its own */
const isNamedSite = (host: string) =>
  !host.startsWith("[") && !IPV4.test(host) && host.replace(/\.$/, "").includes(".");

export const changeLink = (website: string): ChangeLink | undefined => {
  const url = webAddress(website)?.url;
  if (!url) return undefined;
  return isNamedSite(url.hostname)
    ? { url: `${url.origin}/.well-known/change-password`, wellKnown: true }
    : { url: `${url.origin}/`, wellKnown: false };
};
