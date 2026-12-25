// #247 with P-12: the renewal opens the account anew under its new keys. What this device saw of the
// members meanwhile goes along, also when the server refused to take it: a server that plays back an
// earlier certificate afterwards then still meets a device that knows the newer one
import { type Certificate, certify, encodeBytes, openState } from "@kennwort/core";
import { describe, expect, it } from "vitest";
import { annaRow, type Row } from "../members/members.test-kit.ts";
import { loadMembers } from "../members/members.ts";
import { derive, PASSPHRASE } from "../session/session.test-kit.ts";
import { renewalServer } from "./renew.test-kit.ts";
import { renewAccount } from "./renew.ts";

const NOW = Math.floor(Date.now() / 1000);

const setting = async () => {
  const r = await renewalServer();
  const { row } = annaRow(r.c);
  const root = r.c.opened.state.rootSecretKey as Uint8Array;
  const made = (role: "admin" | "member", issuedAt: number): Certificate =>
    certify(root, {
      accountId: row.id,
      companyId: r.c.certificate.companyId,
      xwingPublicKey: row.xwingPublicKey as Uint8Array,
      edPublicKey: row.edPublicKey as Uint8Array,
      role,
      issuedAt,
    });
  const admin: Row = {
    ...row,
    role: "admin",
    invitation: null,
    certificate: made("admin", NOW - 100),
  };
  const demoted: Row = {
    ...row,
    role: "member",
    invitation: null,
    certificate: made("member", NOW - 50),
  };
  r.rows.push(admin);
  const id = encodeBytes(row.id);
  const first = await loadMembers(r.api, r.c.session.opened() as never, r.c.session.updateState);
  if (!first.ok) throw new Error(first.error);
  expect(r.c.session.opened()?.state.certificates[id]).toBe(NOW - 100);
  return { ...r, admin, demoted, id };
};

const statusOf = async (r: Awaited<ReturnType<typeof setting>>) => {
  const l = await loadMembers(r.api, r.c.session.opened() as never, r.c.session.updateState);
  if (!l.ok) throw new Error(l.error);
  return l.value.views.find((v) => encodeBytes(v.accountId) === r.id)?.status;
};

/** Anna's demotion is listed for the renewal's own load only; then the earlier one is played back */
const onceDemoted = (r: Awaited<ReturnType<typeof setting>>) => {
  let loads = 0;
  return {
    ...r.api,
    members: async () => {
      loads += 1;
      return loads === 1 ? [r.rows[0] as Row, r.demoted] : [r.rows[0] as Row, r.admin];
    },
  };
};

describe("what the renewal's own load of the members saw", () => {
  it("control: the honest server, the state is written and kept", async () => {
    const r = await setting();
    const done = await renewAccount(onceDemoted(r), r.c.session, undefined, PASSPHRASE, derive);
    expect(done.ok).toBe(true);
    const now = r.c.session.opened();
    expect(now?.state.certificates[r.id]).toBe(NOW - 50);
    const stored = await r.api.keys();
    const served = openState(
      now?.accountKey as never,
      now?.accountId as never,
      stored.stateCounter,
      stored.state,
    );
    expect(served.ok && served.value.certificates[r.id]).toBe(NOW - 50);
    expect(await statusOf(r)).toBe("invalid");
  });

  it("control: without a renewal a server that refuses the state makes nothing forgotten", async () => {
    const r = await setting();
    const api = {
      ...onceDemoted(r),
      writeState: async () => ({ ok: false as const, stale: false }),
    };
    await loadMembers(api, r.c.session.opened() as never, r.c.session.updateState);
    expect(r.c.session.opened()?.state.certificates[r.id]).toBe(NOW - 50);
    expect(await statusOf(r)).toBe("invalid");
  });

  it("ATTACK: refuses the state once during the renewal, then plays the admin certificate back", async () => {
    const r = await setting();
    let writes = 0;
    const api = {
      ...onceDemoted(r),
      writeState: async (...a: Parameters<typeof r.api.writeState>) => {
        writes += 1;
        return writes === 1 ? { ok: false as const, stale: false } : r.api.writeState(...a);
      },
    };
    const done = await renewAccount(api, r.c.session, undefined, PASSPHRASE, derive);
    expect(done.ok).toBe(true);
    expect(r.c.session.opened()?.state.certificates[r.id]).toBe(NOW - 50);
    expect(await statusOf(r)).toBe("invalid");
  });

  it("another device's newer state on the server survives the renewal", async () => {
    const r = await setting();
    // A second load right before rekey, by the open account itself: written to the server
    let asked = 0;
    const api = {
      ...onceDemoted(r),
      members: async () => [r.rows[0] as Row, r.admin],
      keys: async () => {
        asked += 1;
        if (asked === 1)
          await loadMembers(
            { ...r.api, members: async () => [r.rows[0] as Row, r.demoted] },
            r.c.session.opened() as never,
            r.c.session.updateState,
          );
        return r.api.keys();
      },
    };
    const done = await renewAccount(api, r.c.session, undefined, PASSPHRASE, derive);
    expect(done.ok).toBe(true);
    expect(r.c.session.opened()?.state.certificates[r.id]).toBe(NOW - 50);
  });

  it("ATTACK: refuses what another load saw while the new keys were on their way", async () => {
    const r = await setting();
    let asked = 0;
    let refuse = false;
    const api = {
      ...r.api,
      writeState: async (...a: Parameters<typeof r.api.writeState>) =>
        refuse ? { ok: false as const, stale: false } : r.api.writeState(...a),
      keys: async () => {
        asked += 1;
        if (asked === 1) {
          refuse = true;
          const listed = { ...api, members: async () => [r.rows[0] as Row, r.demoted] };
          await loadMembers(listed, r.c.session.opened() as never, r.c.session.updateState);
          refuse = false;
        }
        return r.api.keys();
      },
    };
    const done = await renewAccount(api, r.c.session, undefined, PASSPHRASE, derive);
    expect(done.ok).toBe(true);
    expect(r.c.session.opened()?.state.certificates[r.id]).toBe(NOW - 50);
    expect(await statusOf(r)).toBe("invalid");
  });
});
