import { describe, expect, it } from "vitest";
import { idKey } from "../membership/verify-log.ts";
import { edit, emptyDevice, pull, sync } from "./device.ts";
import { memoryServer } from "./memory-server.ts";
import { moveIn } from "./move.ts";
import { anna, bank, contextFor, id, jonas } from "./test/fixtures.ts";

const e1 = id(0xe1);
const marked = {
  ...bank,
  toChange: [{ account: "AAAAAAAAAAAAAAAAAAAAAA", at: 1_800_000_000, fields: ["password"] }],
};

describe("an entry arriving from another vault", () => {
  it("is a new entry with what it had, change marks included, and out of the trash", async () => {
    const server = memoryServer();
    const queued = moveIn(emptyDevice(), e1, { ...marked, trashedAt: 1_800_000_100 });
    expect(queued.queue).toEqual([{ entryId: e1, base: undefined, content: marked }]);
    await sync(queued, server, contextFor(jonas));
    const laptop = await pull(emptyDevice(), server, contextFor(anna));
    expect(laptop.device.known.get(idKey(e1))).toMatchObject({ version: 1, content: marked });
    // a change made in a dialog would have dropped the marks of an entry it does not know
    expect(edit(emptyDevice(), e1, marked).queue[0]?.content).toEqual(bank);
  });

  it("takes no ID the vault already has, waiting or known", async () => {
    const server = memoryServer();
    const waiting = edit(emptyDevice(), e1, bank);
    expect(moveIn(waiting, e1, marked)).toBe(waiting);
    expect(moveIn(waiting, id(0xe2), marked).queue.map((op) => op.entryId[0])).toEqual([
      0xe1, 0xe2,
    ]);
    const known = (await sync(waiting, server, contextFor(jonas))).device;
    expect(moveIn(known, e1, marked)).toBe(known);
    expect(moveIn(known, id(0xe2), marked).queue.length).toBe(1);
  });
});
