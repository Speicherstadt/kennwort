/**
 * What the opened app does with the offline copy (K-308 part b): it reads from it while the server
 * does not answer or the account was opened without it, then offers no change, and tries the
 * server again until it answers (reconnect.ts); it asks the server as soon as the browser reports
 * that its connection is gone. Called in the frame's body, so watching stops with the frame.
 */
import { onSettled } from "solid-js";
import type { Session } from "../session/session.ts";
import type { LocalCopy } from "./local-copy.ts";
import { watchConnection } from "./reconnect.ts";

/** The part of the window this needs: when the browser gains or loses its connection */
export type ConnectionHost = {
  addEventListener: (type: "online" | "offline", run: () => void) => void;
  removeEventListener: (type: "online" | "offline", run: () => void) => void;
};

export const createOfflineView = (
  copy: () => LocalCopy | undefined,
  session: Session,
  reload: () => Promise<void>,
  host: ConnectionHost = window,
) => {
  const offline = () => {
    const kept = copy();
    return kept !== undefined && (!kept.reachable() || !session.opened()?.token);
  };
  onSettled(() => {
    // The browser lost its connection: ask the server at once instead of waiting for a save to
    // fail, so a form open at that moment locks saving before anyone tries (issue 199). Only the
    // failed request makes the app offline: a server on the same device still answers.
    const lost = () => {
      if (copy() !== undefined && !offline()) void reload();
    };
    host.addEventListener("offline", lost);
    const stop = watchConnection({
      offline,
      reconnect: () => session.reconnect(),
      reload,
      window: host,
      repeat: (run, ms) => setInterval(run, ms),
      stop: (timer) => clearInterval(timer as number),
    });
    return () => {
      host.removeEventListener("offline", lost);
      stop();
    };
  });
  return {
    offline,
    /** A change only with the server: offline the handler is left out, so its button is disabled */
    online: <T>(handler: T) => (offline() ? undefined : handler),
  };
};
