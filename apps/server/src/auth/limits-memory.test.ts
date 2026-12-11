// #181: the rate limiter in memory forgets addresses that stopped calling; before, one key per
// address ever seen stayed for the life of the process
import { describe, expect, it } from "bun:test";
import { rateLimiter } from "./limits.ts";

describe("rateLimiter's memory (#181)", () => {
  it("attack: a million addresses that call once are not kept past the window", () => {
    let time = 0;
    const allow = rateLimiter(20, 60_000, () => time);
    for (let i = 0; i < 5000; i++) allow(`challenge:198.51.${i >> 8}.${i & 0xff}`);
    expect(allow.size()).toBe(5000);
    time += 60_001;
    allow("challenge:192.0.2.1");
    expect(allow.size()).toBe(1);
  });

  it("still counts a key that keeps calling across a sweep", () => {
    let time = 0;
    const allow = rateLimiter(2, 60_000, () => time);
    expect(allow("a")).toBe(true);
    time = 59_000;
    expect(allow("a")).toBe(true);
    time = 60_500;
    // The call at 0 has left the window, the one at 59 000 has not
    expect(allow("b")).toBe(true);
    expect(allow("a")).toBe(true);
    expect(allow("a")).toBe(false);
    expect(allow.size()).toBe(2);
  });
});
