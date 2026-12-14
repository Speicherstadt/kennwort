import { signStatement } from "@kennwort/core";
import { jonas, sandra } from "@kennwort/core/testing";
import { sealKeyBlock } from "@kennwort/crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  accountKeyOf,
  blockOf,
  jonasGrants,
  listedOf,
  load,
  NOW,
  openedAs,
  server,
  sessionOf,
} from "./emergency.test-kit.ts";
import { openReleased } from "./open.ts";

// Follow-up to #185: with full access Sandra's device opens Jonas's AK only to reach his key block;
// that copy is overwritten at once (P-14, AGENTS.md "Nie")
const seen = vi.hoisted(() => ({ opened: [] as Uint8Array[] }));
vi.mock("@kennwort/core", async (original) => {
  const real = await original<typeof import("@kennwort/core")>();
  return {
    ...real,
    openEmergencyAccount: (...args: Parameters<typeof real.openEmergencyAccount>) => {
      const opened = real.openEmergencyAccount(...args);
      if (opened.ok) seen.opened.push(opened.value.accountKey);
      return opened;
    },
  };
});

beforeEach(() => vi.useFakeTimers({ toFake: ["Date"], now: NOW * 1000 }));
afterEach(() => vi.useRealTimers());

const zeroed = (bytes: Uint8Array | undefined) =>
  bytes !== undefined && bytes.length === 32 && bytes.every((byte) => byte === 0);

describe("the grantor's AK opened for full access", () => {
  it("is overwritten once the key block is open; the vaults open all the same", async () => {
    const s = server();
    const made = await jonasGrants(s, "full");
    const request = signStatement("emergency-request", sandra.ed.secretKey, made.grant, NOW);
    s.served.listed.push(listedOf(made, { request }));
    const session = sessionOf(openedAs(sandra));
    const loaded = await load(s.api, session);
    if (!loaded.ok || !loaded.value.received[0]) throw new Error("no grant");
    const approval = signStatement("emergency-approval", jonas.ed.secretKey, made.grant, NOW);
    s.served.release = {
      packages: made.packages,
      request,
      approval,
      keyBlock: sealKeyBlock(accountKeyOf(jonas), jonas.id, blockOf(jonas)),
    };
    const checked = { ...loaded.value, received: loaded.value.received[0] };
    const opened = await openReleased(s.api, session.opened(), checked);
    expect(opened.ok && opened.value[0]?.entries.map((e) => e.content.title)).toEqual([
      "Sparkasse",
    ]);
    expect(seen.opened).toHaveLength(1);
    expect(zeroed(seen.opened[0])).toBe(true);
    expect(accountKeyOf(jonas).some((byte) => byte !== 0)).toBe(true);
  });
});
