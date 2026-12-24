import { type AccountUpload, encodeBytes, type Stored } from "@kennwort/core";
import { flush } from "solid-js";
import { expect, it } from "vitest";
import { type AccountCopy, keepAccount } from "./offline-unlock.ts";
import { derive, fakeApi, memory, PASSPHRASE } from "./session.test-kit.ts";
import { createSession } from "./session.ts";
import { stateServer } from "./state-server.test-kit.ts";

// Found in the review of #254: the home account unlocked from the offline copy, the server back,
// and another company put on screen before the next try to reconnect. Only the account on screen
// reconnects, so the home stayed without a session and "Gerät hinzufügen" could not use it.

/** An offline copy in memory: one account's ciphertexts and its account state */
const memoryCopy = (): AccountCopy => {
  let keys: Stored | undefined;
  let state: Awaited<ReturnType<AccountCopy["state"]>>;
  return {
    useAccount: async () => {},
    forget: async () => {},
    suspend: () => {},
    keys: async () =>
      keys && state ? { ...keys, state: state.sealed, stateCounter: state.counter } : keys,
    keepKeys: async (_id, next) => {
      keys = next;
    },
    state: async () => state,
    keepState: async (_id, next) => {
      state = next(state) ?? state;
    },
  };
};

it("signs the home in again before another company goes on screen", async () => {
  const uploads: AccountUpload[] = [];
  const online = fakeApi();
  let down = false;
  const api = {
    ...online,
    setup: async (...args: Parameters<typeof online.setup>) => {
      uploads.push(args[2]);
      return online.setup(...args);
    },
    signIn: async (...args: Parameters<typeof online.signIn>) =>
      down ? ({ ok: false, error: "unreachable" } as const) : online.signIn(...args),
  };
  const copy = memoryCopy();
  const session = createSession({ api, storage: memory(), derive, copy });
  await session.setUp("richtiger-code", PASSPHRASE);
  flush();
  const [upload] = uploads;
  if (!upload) throw new Error("no upload");
  const { deps } = stateServer(upload);
  const further = await session.companies.setUp(deps, "Müller Elektro", "richtiger-code");
  if (!further.ok) throw new Error("no further company");
  flush();
  const home = session.opened();
  if (!home) throw new Error("not open");
  await keepAccount(copy, upload, home);
  session.lock();
  flush();

  down = true;
  expect(await session.unlock(PASSPHRASE)).toEqual({ ok: true, value: true });
  flush();
  expect(session.companies.home()?.token).toBe("");
  down = false;

  expect(await session.companies.switchTo(further.value)).toEqual({ ok: true, value: true });
  flush();
  expect(session.companies.activeId()).toBe(further.value);
  const after = session.companies.home();
  expect(after && encodeBytes(after.accountId)).toBe(encodeBytes(home.accountId));
  expect(after?.token).not.toBe("");
  expect(after?.loginKey).toBeUndefined();
});
