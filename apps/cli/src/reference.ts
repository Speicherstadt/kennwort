/**
 * References to a field for `kennwort run` (#297): kennwort://<vault>/<entry>/<field>, each part an ID
 * or a whole name, percent-encoded where it holds a slash or a percent sign. Split by hand, not with
 * URL, which would lowercase the vault as a host name and cut a name at "?" or "#".
 */
export type Reference = { vault: string; entry: string; field: string };

const SCHEME = "kennwort://";

/** Whether the value asks to be replaced: only a reference as a whole, never one inside a text */
export const isReference = (value: string) => value.startsWith(SCHEME);

/** 16 bytes in base64url, as every vault and entry has it: the last letter carries only two bits */
const ID = /^[A-Za-z0-9_-]{21}[AQgw]$/;

/**
 * Whether a part is meant as an ID. Then it stands for nothing else: were the vault or entry gone,
 * one another member named like its ID would otherwise take its place unnoticed.
 */
export const isId = (part: string) => ID.test(part.trim());

const decodedParts = (text: string) => {
  try {
    return text.split("/").map(decodeURIComponent);
  } catch {
    return [];
  }
};

/** The parts of a reference; undefined when it is not written as one */
export const parseReference = (value: string): Reference | undefined => {
  const [vault, entry, field, ...rest] = decodedParts(value.slice(SCHEME.length));
  if (!vault?.trim() || !entry?.trim() || !field?.trim() || rest.length > 0) return undefined;
  return { vault, entry, field };
};

// Half a surrogate pair, which another member's client may write, has no percent encoding
const encoded = (part: string) => encodeURIComponent(part.toWellFormed());

export const referenceTo = ({ vault, entry, field }: Reference) =>
  `${SCHEME}${[vault, entry, field].map(encoded).join("/")}`;
