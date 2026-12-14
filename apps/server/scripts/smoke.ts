// After `bun run build`: the compiled binary starts with an empty database, answers /health and
// ends on SIGTERM at once with code 0, as `docker stop` asks it to (#197)
import { startServer } from "../src/testing/start-server.ts";

const STOP_WITHIN_MS = 2000;

const { child, response } = await startServer(["dist/kennwort-server"], 28700);
if (response.status !== 200) {
  child.kill("SIGKILL");
  console.error(`health answered ${response.status}`);
  process.exit(1);
}
console.log("kennwort-server: /health ok");

const started = performance.now();
const ended = new Promise<number | null>((resolve) => child.on("exit", (code) => resolve(code)));
child.kill("SIGTERM");
const code = await Promise.race([
  ended,
  new Promise<"timeout">((resolve) => setTimeout(() => resolve("timeout"), STOP_WITHIN_MS)),
]);
const ms = Math.round(performance.now() - started);
if (code !== 0) {
  child.kill("SIGKILL");
  console.error(
    `SIGTERM: expected exit code 0 within ${STOP_WITHIN_MS} ms, got ${code} after ${ms} ms`,
  );
  process.exit(1);
}
console.log(`kennwort-server: stopped on SIGTERM with code 0 after ${ms} ms`);
