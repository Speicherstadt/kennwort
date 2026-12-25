import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { ATTACHMENT_CHUNK_LENGTH, openAttachment, sealAttachment } from "./attachment.ts";
import { digest } from "./digest.ts";

const id = fc.uint8Array({ minLength: 16, maxLength: 16 });
const place = fc.record({ vaultId: id, entryId: id });
/** Sizes around the ends of chunks, where the format could go wrong */
const size = fc
  .tuple(fc.integer({ min: 0, max: 2 }), fc.integer({ min: -3, max: 3 }))
  .map(([chunks, off]) => Math.max(0, chunks * ATTACHMENT_CHUNK_LENGTH + off));

describe("F-16 properties", () => {
  it("opens what it sealed, at every size around the end of a chunk", () => {
    fc.assert(
      fc.property(size, place, fc.nat(250), (length, at, fill) => {
        const file = new Uint8Array(length).fill(fill);
        const { secret, chunks } = sealAttachment(file, at);
        const opened = openAttachment(secret, at, chunks);
        expect(opened.ok && digest(opened.value)).toEqual(digest(file));
      }),
      { numRuns: 20 },
    );
  }, 60_000);

  it("never opens at another place", () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 100 }), place, place, (file, a, b) => {
        fc.pre(
          Buffer.compare(a.vaultId, b.vaultId) !== 0 || Buffer.compare(a.entryId, b.entryId) !== 0,
        );
        const { secret, chunks } = sealAttachment(file, a);
        expect(openAttachment(secret, b, chunks).ok).toBe(false);
      }),
    );
  });

  it("answers any chunks with an error value, never an exception", () => {
    const anyChunks = fc.array(fc.uint8Array({ maxLength: 80 }), { maxLength: 4 });
    fc.assert(
      fc.property(anyChunks, fc.nat(60), place, (chunks, stated, at) => {
        const { secret } = sealAttachment(new Uint8Array(), at);
        expect(openAttachment({ ...secret, size: stated }, at, chunks).ok).toBe(false);
      }),
    );
  });
});
