/** Entries with a one-time code key for the extension's tests, and the code to expect (#183) */
import { createHmac } from "node:crypto";
import type { StoredEntry } from "@kennwort/client/entries/entries.ts";

/** "Hello!" and four more bytes in Base32, the key of e2e/totp.spec.ts */
export const KEY_TEXT = "JBSWY3DPEHPK3PXP";
const KEY = Buffer.from([0x48, 0x65, 0x6c, 0x6c, 0x6f, 0x21, 0xde, 0xad, 0xbe, 0xef]);

/** RFC 6238 with SHA-1 and six digits on Node's own HMAC, to check the extension against */
export const expectedCode = (ms: number, key: Buffer = KEY) => {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(ms / 30_000)));
  const mac = createHmac("sha1", key).update(counter).digest();
  const offset = (mac.at(-1) as number) & 0x0f;
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
};

/** "287082" as the interface shows it: "287 082" */
export const spaced = (code: string) => `${code.slice(0, 3)} ${code.slice(3)}`;

/** A login with user name, password and website, and a one-time code key if one is given */
export const withTotp = (
  title: string,
  website: string,
  totp: string | undefined,
  password = "Kupfer-Rohr-17!",
): StoredEntry => ({
  idText: title,
  vaultIdText: "v",
  role: "edit",
  version: 1,
  content: {
    type: "login",
    title,
    fields: [
      { id: "username", name: "", value: "jonas.weber", kind: "text" },
      { id: "password", name: "", value: password, kind: "secret" },
      { id: "website", name: "", value: website, kind: "url" },
      ...(totp === undefined ? [] : [{ id: "totp", name: "", value: totp, kind: "totp" as const }]),
    ],
    tags: [],
    favorite: false,
    history: [],
  },
});
