/**
 * The notifications' live channel while the account is open (K-602): each event only says that
 * something is new, and the list loads anew over the session. A stream that ends (server restart,
 * offline, the app's limits in K-708) is opened again after a pause that doubles up to 30 s and
 * starts over once a stream stayed open that long after its "ready" (a server that ends each stream
 * right after it, or floods it into the app's limit, gets the long pause); it stops with the frame, at the lock and the logout.
 * The same stream names a vault that has a new version of an entry (P-21): `onVault` pulls it, and
 * every vault (no ID) once a stream comes back, since anything may have changed while it was away.
 */
import { watchNotifications } from "@kennwort/client/session/notifications-api.ts";
import { useQueryClient } from "@tanstack/solid-query";
import { onSettled } from "solid-js";
import { reconnectDelay } from "../mobile/native-stream.ts";
import { queryKeys } from "../queries.ts";
import { type NotificationsDeps, tokenOf } from "./notifications-query.ts";

export const RECONNECT_MS = 30_000;

/** A pause that a stop ends early */
const pause = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => {
      clearTimeout(timer);
      resolve();
    });
  });

export const NotificationsLive = (props: {
  deps: NotificationsDeps;
  send: typeof fetch;
  /** Each event of the stream, for what else loads anew on news (vault-news.ts) */
  onNews?: (event: "ready" | "notification") => void;
  onVault?: ((vaultIdText?: string) => void) | undefined;
}) => {
  const client = useQueryClient();
  onSettled(() => {
    const stop = new AbortController();
    let failures = 0;
    let readyAt: number | undefined;
    /** again: not the first stream, which opens right after the load pulled every vault itself */
    const onEvent = (again: boolean) => (event: string, vaultIdText?: string) => {
      if (event === "vault") return props.onVault?.(vaultIdText);
      if (event === "ready") {
        readyAt = Date.now();
        if (again) props.onVault?.();
      }
      if (event === "ready" || event === "notification") props.onNews?.(event);
      void client.invalidateQueries({ queryKey: queryKeys.notifications });
    };
    /** One stream until it ends, then the pause before the next */
    const listen = async (again: boolean) => {
      const token = tokenOf(props.deps.session);
      readyAt = undefined;
      if (token) await watchNotifications(props.send, token, onEvent(again), stop.signal);
      if (readyAt !== undefined && Date.now() - readyAt >= RECONNECT_MS) failures = 0;
      await pause(reconnectDelay(failures, RECONNECT_MS), stop.signal);
      failures += 1;
    };
    void (async () => {
      await listen(false);
      while (!stop.signal.aborted) await listen(true);
    })();
    return () => stop.abort();
  });
  return null;
};
