/**
 * The invitation links this device made, while the account is open (#186, P-08): a link carries the
 * token and the invitation secret in its fragment, which the server never gets, so only the device
 * that made it can show it again. Kept in memory only, like every unlocked secret: locking or
 * loading the page anew forgets them, and the invitation is then taken back and made anew.
 */
import { createSignal } from "solid-js";

export type InvitationLinks = {
  /** The link of an invitation by its ID as text, if this device made it and still has it */
  of: (id: string) => string | undefined;
  keep: (id: string, link: string) => void;
  forget: (id: string) => void;
};

export const createInvitationLinks = (): InvitationLinks => {
  const [links, setLinks] = createSignal<Record<string, string>>({});
  return {
    of: (id) => links()[id],
    keep: (id, link) => setLinks((now) => ({ ...now, [id]: link })),
    forget: (id) =>
      setLinks((now) => Object.fromEntries(Object.entries(now).filter(([key]) => key !== id))),
  };
};

/** The links the app gives, read each time they are used; the page's own while it gives none */
export const linksOr = (given: () => InvitationLinks | undefined): InvitationLinks => {
  const own = createInvitationLinks();
  return {
    of: (id) => (given() ?? own).of(id),
    keep: (id, link) => (given() ?? own).keep(id, link),
    forget: (id) => (given() ?? own).forget(id),
  };
};
