/**
 * What an image file is, read off its first bytes and never off its name or the type someone gave
 * it (#195, P-29), and how many pixels it claims: an image of a few bytes can unpack to gigabytes,
 * so the size is looked at before anything decodes it. PNG (W3C PNG, 11.2.1), GIF (GIF89a, 18), WebP
 * (RFC 9649) and JPEG (ITU T.81, B.2.2).
 */
export type ImageHead = { type: string; width: number; height: number };

const ascii = (bytes: Uint8Array, start: number, length: number) =>
  String.fromCharCode(...bytes.subarray(start, start + length));
const view = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

const png = (bytes: Uint8Array): ImageHead | undefined =>
  ascii(bytes, 0, 8) === "\x89PNG\r\n\x1a\n" && ascii(bytes, 12, 4) === "IHDR"
    ? { type: "image/png", width: view(bytes).getUint32(16), height: view(bytes).getUint32(20) }
    : undefined;

const gif = (bytes: Uint8Array): ImageHead | undefined =>
  ["GIF87a", "GIF89a"].includes(ascii(bytes, 0, 6))
    ? {
        type: "image/gif",
        width: view(bytes).getUint16(6, true),
        height: view(bytes).getUint16(8, true),
      }
    : undefined;

/** The canvas of a WebP by its first chunk: extended, lossless or lossy */
const webpSize = (bytes: Uint8Array) => {
  const at = view(bytes);
  const uint24 = (offset: number) => at.getUint16(offset, true) + at.getUint8(offset + 2) * 65536;
  const chunk = ascii(bytes, 12, 4);
  if (chunk === "VP8X") return { width: uint24(24) + 1, height: uint24(27) + 1 };
  if (chunk === "VP8L" && at.getUint8(20) === 0x2f) {
    const bits = at.getUint32(21, true);
    return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
  }
  if (chunk === "VP8 " && ascii(bytes, 23, 3) === "\x9d\x01\x2a")
    return { width: at.getUint16(26, true) & 0x3fff, height: at.getUint16(28, true) & 0x3fff };
  return undefined;
};
const webp = (bytes: Uint8Array): ImageHead | undefined => {
  if (ascii(bytes, 0, 4) !== "RIFF" || ascii(bytes, 8, 4) !== "WEBP") return undefined;
  const size = webpSize(bytes);
  return size && { type: "image/webp", ...size };
};

/** The markers that start a frame and name its size: all SOFn but DHT, JPG and DAC between them */
const isFrame = (marker: number) =>
  marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
/** From one segment of a JPEG to the next, until the one that names the size */
const jpegSize = (bytes: Uint8Array, offset = 2): Omit<ImageHead, "type"> | undefined => {
  const at = view(bytes);
  const found = { offset };
  while (at.getUint8(found.offset) === 0xff) {
    const marker = at.getUint8(found.offset + 1);
    if (isFrame(marker))
      return { width: at.getUint16(found.offset + 7), height: at.getUint16(found.offset + 5) };
    // Any number of 0xff may fill up before a marker
    found.offset += marker === 0xff ? 1 : 2 + at.getUint16(found.offset + 2);
  }
  return undefined;
};
const jpeg = (bytes: Uint8Array): ImageHead | undefined => {
  if (ascii(bytes, 0, 3) !== "\xff\xd8\xff") return undefined;
  const size = jpegSize(bytes);
  return size && { type: "image/jpeg", ...size };
};

/** Type and size of a PNG, JPEG, WebP or GIF; undefined for anything else, also for a cut one */
export const imageHead = (bytes: Uint8Array): ImageHead | undefined => {
  try {
    return png(bytes) ?? gif(bytes) ?? webp(bytes) ?? jpeg(bytes);
  } catch (error) {
    // Reading past the end: cut off in its head
    if (error instanceof RangeError) return undefined;
    throw error;
  }
};
