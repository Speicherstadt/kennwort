/** gzip as KeePass packs a database and the files in its XML export (K-502 Teil 3, #195) */
import type { Result } from "@kennwort/crypto";
import { err, ok } from "../result.ts";
import { joinBytes } from "./kdbx-payload.ts";

/** gzip unpacked with the platform, stopped as soon as it gives more than `max` bytes */
export const gunzip = async (
  packed: Uint8Array,
  max: number,
): Promise<Result<Uint8Array, "bad-kdbx" | "too-large">> => {
  const stream = new Blob([packed as Uint8Array<ArrayBuffer>]).stream();
  const reader = stream.pipeThrough(new DecompressionStream("gzip")).getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  for (;;) {
    const chunk = await reader.read().catch(() => undefined);
    if (!chunk) return err("bad-kdbx");
    if (chunk.done) break;
    length += chunk.value.length;
    chunks.push(chunk.value);
    // Stopped by no longer reading: backpressure halts the inflater. A cancel would reject on
    // Node 24 when junk follows the stream's end (ERR_TRAILING_JUNK_AFTER_STREAM_END), unhandled
    if (length > max) return err("too-large");
  }
  return ok(joinBytes(chunks));
};
