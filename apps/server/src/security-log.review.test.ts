// Review of #196: what the real server process writes to its log, stdout and stderr together,
// as the container's journal gets it. The setting for addresses only takes effect through main.ts.
import { describe, expect, it } from "bun:test";
import { encodeBytes } from "@kennwort/core";
import { startServer } from "./testing/start-server.ts";

/** A server as it runs in production; stop() gives every line it wrote */
const running = async (env: Record<string, string> = {}) => {
  const port = 28800 + Math.floor(Math.random() * 90);
  const { child } = await startServer(["bun", "src/main.ts"], port, 10_000, {
    NODE_ENV: "production",
    ...env,
  });
  let written = "";
  for (const stream of [child.stdout, child.stderr])
    stream?.on("data", (chunk: Buffer) => {
      written += chunk.toString();
    });
  const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
    fetch(`http://127.0.0.1:${port}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    });
  /** A sign-in that fails: a challenge for an account nobody has, answered with no signature */
  const failedSignIn = async () => {
    const asked = await post("/auth/login-key/challenge", { accountId: "nobody" });
    const { challengeId } = (await asked.json()) as { challengeId: string };
    const signature = encodeBytes(new Uint8Array(65).fill(1));
    return (await post("/auth/login-key/verify", { challengeId, signature })).status;
  };
  const stop = async () => {
    const closed = new Promise((resolve) => child.on("close", resolve));
    child.kill();
    await closed;
    return written.split("\n").filter((line) => line.length > 0);
  };
  return { post, failedSignIn, stop };
};

describe("the log of the server process (#196)", () => {
  it("names no address once the operator set KENNWORT_LOG_ADDRESSES=false", async () => {
    const server = await running({ KENNWORT_LOG_ADDRESSES: "false" });
    let lines: string[] = [];
    try {
      expect(await server.failedSignIn()).toBe(401);
    } finally {
      lines = await server.stop();
    }
    const security = lines.filter((line) => line.includes('"message":"security"'));
    expect(security.map((line) => JSON.parse(line))).toEqual([
      { time: expect.any(String), level: "warn", message: "security", event: "sign-in-failed" },
    ]);
    expect(lines.join("\n")).not.toContain("127.0.0.1");
  }, 30_000);
});
