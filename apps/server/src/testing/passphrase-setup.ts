// An owner with keys who changes the passphrase (issue #185), for the account and attack tests
import {
  changePassphrase,
  type PassphraseUpload,
  passphraseToWire,
  type Stored,
  StoredWire,
} from "@kennwort/core";
import { ownerWithKeys, quick } from "./owner-with-keys.ts";

export const OLD = "Heizung-Wasser-Licht-Kupfer";
export const NEW = "Rohr-Zange-Ventil-Kessel";

export type Owner = Awaited<ReturnType<typeof ownerWithKeys>>;
export const owner = () => ownerWithKeys("setup-code-of-weber-haustechnik", OLD);

/** The account's ciphertexts as the server serves them to this session */
export const storedOf = async ({ setup }: Owner, token: string): Promise<Stored> =>
  StoredWire.parse(await (await setup.request("/api/account/keys", { token })).json());

/** What the device sends for a new passphrase, on top of what the server holds now */
export const changeOf = async (o: Owner, token = o.token, current = OLD, next = NEW) => {
  const made = changePassphrase(
    { ...o.owner, state: o.owner.state },
    await storedOf(o, token),
    { current, next },
    o.owner.secretKey,
    { derive: quick },
  );
  if (!made.ok) throw new Error(made.error);
  return made.value;
};

const put = (o: Owner, body: unknown, token: string) =>
  o.setup.request("/api/account/passphrase", {
    method: "PUT",
    body,
    ...(token ? { token } : {}),
  });

/** The change sent with a session's token; an empty token sends none */
export const putChange = (o: Owner, upload: PassphraseUpload, token = o.token) =>
  put(o, passphraseToWire(upload), token);

/** Any body, as a client that does not keep to the format would send it */
export const putRaw = (o: Owner, body: unknown) => put(o, body, o.token);
