/**
 * The name of the company on screen (#178): the one its root signed in the newest policy this
 * account saw (F-07 v2), from the account state, so it is there before the policy loads and offline.
 * Where nobody signed one it is „Eigene Firma“, never a name from anywhere else.
 */
import { m } from "@kennwort/ui";
import type { Session } from "../session/session.ts";

export const companyName = (session: Pick<Session, "opened">) =>
  session.opened()?.state.companyName ?? m.companies_home();
