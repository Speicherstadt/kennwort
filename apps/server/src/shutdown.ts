/**
 * Ends the server on SIGTERM and SIGINT (#197). As the first process of a container (PID 1) a
 * program gets no default action for a signal, so without a handler `docker stop` waits for its
 * timeout and then kills, with the write-ahead log never written back. Here the server stops
 * listening and closes every open connection, the live streams of the sync among them, then the
 * database is checkpointed and closed: after it everything is in the one database file.
 */
import type { Db } from "./db/database.ts";
import type { Log } from "./log.ts";

export type ShutdownDeps = {
  /** Bun's server: `stop(true)` also closes the connections that are open */
  server: { stop: (closeActiveConnections?: boolean) => unknown };
  db: Db;
  log: Log;
};

const attempt = (step: () => void) => {
  try {
    step();
  } catch {
    // Whatever one step could not do, the next still runs: the process is ending
  }
};

export const shutdown =
  ({ server, db, log }: ShutdownDeps) =>
  () => {
    attempt(() => void server.stop(true));
    // drizzle keeps its statements, so close() alone would leave the log where it is
    attempt(() => db.$client.exec("PRAGMA wal_checkpoint(TRUNCATE)"));
    attempt(() => db.$client.close());
    log("info", "stopped");
  };
