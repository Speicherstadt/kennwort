/**
 * What the opened app does with the offline copy (K-308 part b): it reads from it while the server
 * does not answer, the browser has no connection or the account was opened without the server,
 * then offers no change, and tries the server again until it answers (reconnect.ts). Called in the
 * frame's body, so watching stops with the frame.
 */
import { createSignal, onSettled } from "solid-js";
import type { Session } from "../session/session.ts";
import type { LocalCopy } from "./local-copy.ts";
import { watchConnection } from "./reconnect.ts";

/** The part of the window this needs: whether the browser has a connection, and when that changes */
export type ConnectionHost = {
  navigator: { onLine: boolean };
  addEventListener: (type: "online" | "offline", run: () => void) => void;
  removeEventListener: (type: "online" | "offline", run: () => void) => void;
};

export const createOfflineView = (
  copy: () => LocalCopy | undefined,
  session: Session,
  reload: () => Promise<void>,
  host: ConnectionHost = window,
) => {
  // `onLine` false is certain (no network at all), true is not: then a failed request tells. Known
  // at once, a form open when the connection drops locks saving before anyone tries (issue 199)
  const [connected, setConnected] = createSignal(host.navigator.onLine);
  const offline = () => {
    const kept = copy();
    return kept !== undefined && (!connected() || !kept.reachable() || !session.opened()?.token);
  };
  onSettled(() => {
    const changed = () => setConnected(host.navigator.onLine);
    host.addEventListener("online", changed);
    host.addEventListener("offline", changed);
    const stop = watchConnection({
      offline,
      reconnect: () => session.reconnect(),
      reload,
      window: host,
      repeat: (run, ms) => setInterval(run, ms),
      stop: (timer) => clearInterval(timer as number),
    });
    return () => {
      host.removeEventListener("online", changed);
      host.removeEventListener("offline", changed);
      stop();
    };
  });
  return {
    offline,
    /** A change only with the server: offline the handler is left out, so its button is disabled */
    online: <T>(handler: T) => (offline() ? undefined : handler),
  };
};
