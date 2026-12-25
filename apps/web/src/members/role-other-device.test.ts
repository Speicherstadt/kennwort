import { withCertificates } from "@kennwort/client/root/certificates.ts";
import {
  acceptRootChange,
  checkMembers,
  checkPolicy,
  isCertified,
  rotateRoot,
} from "@kennwort/core";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import {
  annaRow,
  jonasCompany,
  loadListed,
  ownerRow,
  type Row,
  server,
} from "./members.test-kit.ts";
import { confirm, type MembersDeps, setRole } from "./members.ts";

// Review of #315: Jonas's laptop replaced the company root, his phone still shows the list from before
const START = Date.UTC(2026, 11, 24, 9);
beforeEach(() => void vi.useFakeTimers({ toFake: ["Date"], now: START }));
afterEach(() => void vi.useRealTimers());
const at = (m: number) => {
  vi.setSystemTime(START + m * 60_000);
  return (START + m * 60_000) / 1000;
};

it.each([
  ["without an attempt", false],
  ["after a refused role change", true],
])("Anna stays trusted after Jonas's laptop replaced the root, phone %s", async (_n, tries) => {
  const jonas = await jonasCompany(); // the phone
  const { row } = annaRow(jonas);
  const rows: Row[] = [ownerRow(jonas), row];
  const s = server(jonas, rows);
  const api: MembersDeps = {
    ...s.api,
    changeRole: async (t, c, g, r) =>
      isCertified(s.company.rootPublicKey, c) ? s.api.changeRole(t, c, g, r) : "stale",
  };
  const first = await loadListed(api, jonas, row);
  expect(await confirm(api, jonas.session, first.listed, first.me, first.views)).toEqual({
    ok: true,
  });
  rows[1] = { ...row, certificate: s.certified[0] as never, invitation: null };
  const { listed } = await loadListed(api, jonas, row);
  // Jonas's laptop replaces the root at 10, as replaceRoot leaves it in the account state
  const now = at(10);
  const before = jonas.session.opened() as NonNullable<ReturnType<typeof jonas.session.opened>>;
  const policy = checkPolicy(jonas.rootPublicKey, jonas.certificate.companyId, 0, null);
  if (!policy.ok) throw new Error(policy.error);
  const rotation = rotateRoot({
    rootSecretKey: before.state.rootSecretKey as Uint8Array,
    companyId: jonas.certificate.companyId,
    views: checkMembers(jonas.rootPublicKey, rows),
    policy: policy.value,
    now,
    seen: before.state.certificates,
  });
  await s.api.replaceRoot("t", rotation);
  const accepted = acceptRootChange(before.state, [rotation.change], rotation.rootSecretKey);
  if (!accepted) throw new Error("not accepted");
  s.state.otherDeviceWrites(before.accountKey, {
    ...withCertificates(accepted, rotation.certificates),
    policy: rotation.policy.version,
  });
  at(20);
  if (tries) expect(await setRole(api, jonas.session, listed, "admin")).toBe("stale");
  else await jonas.session.updateState(api, (state) => state);
  expect((await loadListed(api, jonas, row)).listed.status).toBe("certified");
});
