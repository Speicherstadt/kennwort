import { type Device, type EntryContent, emptyDevice, encodeBytes, idKey } from "@kennwort/core";
import { expect, it } from "vitest";
import type { VaultState } from "./entry-store.ts";
import { arriveWithFiles, type FileCarrier } from "./move-files.ts";

// #195: what of the entry arrives beside the files; the move itself is tested with a server and
// real files in apps/web/src/files/attached-move.test.ts
const [entryId, to] = [new Uint8Array(16).fill(1), new Uint8Array(16).fill(2)];
const [from, target] = [3, 4].map((n) => encodeBytes(new Uint8Array(16).fill(n))) as [
  string,
  string,
];
const file = (id: string) =>
  ({ id: `attachment:${id}`, name: `${id}.pdf`, value: "{}", kind: "secret" }) as const;
const password = { id: "password", name: "Passwort", value: "Kupfer-17!", kind: "secret" } as const;
const note = { id: "note", name: "Notiz", value: "Flur", kind: "note" } as const;
const content: EntryContent = {
  type: "login",
  title: "Router Lager",
  fields: [file("alt"), password, note],
  tags: ["Netz"],
  favorite: true,
  history: [
    { fieldId: "password", value: "Alt!", replacedAt: 1 },
    { fieldId: "attachment:weg", value: "{}", replacedAt: 2 },
  ],
  toChange: [
    { account: "MMMM", at: 5, fields: ["attachment:alt", "password"] },
    { account: "SSSS", at: 6, fields: ["attachment:weg"] },
  ],
};

it("brings everything, the marks under the files' new IDs, and no files removed before", async () => {
  const devices = new Map<string, Device>([
    [from, { known: new Map([[idKey(entryId), { entryId, version: 3, content }]]), queue: [] }],
    [target, emptyDevice()],
  ]);
  const stateOf = (vault: string) =>
    ({ vault: { idText: vault }, device: devices.get(vault) }) as unknown as VaultState;
  const files: FileCarrier = {
    carry: async () => ({ ok: true, value: file("neu") }),
    drop: async () => {},
    signal: new AbortController().signal,
  };
  const written: EntryContent[] = [];
  const error = await arriveWithFiles(
    {
      current: stateOf,
      update: () => {},
      pullNow: async (state) => ({ device: state.device, refused: [] }),
      syncEntries: async (vault, _ids, change) => {
        const device = change(stateOf(vault).device);
        written.push(...device.queue.map((op) => op.content));
        return { ok: true, value: { device, unsaved: [] } };
      },
    },
    files,
    from,
    target,
    { entryId, to, content },
  );
  expect(error).toBeUndefined();
  expect(written).toEqual([
    {
      ...content,
      fields: [file("neu"), password, note],
      history: [content.history[0]],
      toChange: [{ account: "MMMM", at: 5, fields: ["attachment:neu", "password"] }],
    },
  ]);
});
