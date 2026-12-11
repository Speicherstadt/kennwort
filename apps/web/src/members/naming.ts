/**
 * Signing a member's name (#190, P-07, F-06 v2): an owner or admin with the root key gives a
 * confirmed member a name, or changes it. The new certificate is for the same keys and role and
 * later than every one this account has seen; all devices of the company then show this name, and
 * the server can give it to no other account.
 */
import {
  cleanMemberName,
  encodeBytes,
  isNameTaken,
  type MemberView,
  nameMember,
} from "@kennwort/core";
import type { Opened, Session } from "../session/session.ts";
import { type MembersDeps, mayConfirm } from "./members.ts";

/** Owners and admins with the root key name a member the root confirms and who is still in */
export const mayName = (opened: Opened, me: MemberView | undefined, view: MemberView) =>
  mayConfirm(opened, me) && view.status === "certified" && view.leftAt == null;

export type NameError = "bad-name" | "taken" | "failed";

const seconds = () => Math.floor(Date.now() / 1000);

/**
 * The name is uploaded first and remembered after: were it remembered first and the upload lost,
 * this account would take the member's certificate on the server for a rollback
 */
export const signName = async (
  api: MembersDeps,
  session: Session,
  views: readonly MemberView[],
  view: MemberView,
  typed: string,
): Promise<{ ok: true } | { ok: false; error: NameError }> => {
  const opened = session.opened();
  const root = opened?.state.rootSecretKey;
  const name = cleanMemberName(typed);
  if (name === undefined) return { ok: false, error: "bad-name" };
  if (isNameTaken(views, view.accountId, name)) return { ok: false, error: "taken" };
  if (!opened || !root) return { ok: false, error: "failed" };
  const id = encodeBytes(view.accountId);
  const certificate = nameMember(root, view, name, seconds(), opened.state.certificates[id] ?? 0);
  if (!certificate || !(await api.nameMember(opened.token, certificate)))
    return { ok: false, error: "failed" };
  await session.updateState(api, (state) => ({
    ...state,
    certificates: { ...state.certificates, [id]: certificate.issuedAt },
  }));
  return { ok: true };
};
