/**
 * A field's value read as a web address, for every link the app makes of one („Jetzt ändern“,
 * „Öffnen“). Only http and https: any other scheme (`javascript:`, `data:`, `file:`, an app's)
 * gives nothing, so a website field can never run code or open a local file. An address without a
 * scheme counts as https, as browsers do.
 */
export type WebAddress = {
  url: URL;
  /** Whether the value named its scheme, or https was assumed */
  explicit: boolean;
};

/** A scheme in front: letters and then ":", unless what follows is a port ("router.test:8080") */
const SCHEME = /^([a-z][a-z\d+.-]*):(?!\d+(?:[/?#]|$))/i;

const parse = (text: string) => {
  try {
    return new URL(text);
  } catch {
    return undefined;
  }
};

export const webAddress = (value: string): WebAddress | undefined => {
  const text = value.trim();
  if (text === "") return undefined;
  const explicit = SCHEME.test(text);
  const url = parse(explicit ? text : `https://${text}`);
  return url && (url.protocol === "https:" || url.protocol === "http:") && url.hostname !== ""
    ? { url, explicit }
    : undefined;
};
