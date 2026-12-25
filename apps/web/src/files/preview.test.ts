// What a hostile colleague could attach to have it shown (#195, P-29): a file that is not what its
// name or type says, a document with a script, an image that unpacks to gigabytes
import { describe, expect, it } from "vitest";
import { imageHead } from "./image-head.ts";
import { mayPreview, previewOf } from "./preview.ts";

const bytes = (...parts: (string | number[])[]) =>
  new Uint8Array(
    parts.flatMap((part) =>
      typeof part === "string" ? [...part].map((letter) => letter.charCodeAt(0)) : part,
    ),
  );
const be32 = (n: number) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const le16 = (n: number) => [n & 255, n >> 8];
const png = (w: number, h: number) =>
  bytes([0x89], "PNG\r\n\x1a\n", be32(13), "IHDR", be32(w), be32(h), [8, 6, 0, 0, 0]);
const gif = (w: number, h: number) => bytes("GIF89a", le16(w), le16(h), [0, 0, 0]);
const riff = (chunk: string, ...rest: (string | number[])[]) =>
  bytes("RIFF", be32(0), "WEBP", chunk, be32(0), ...rest);
const vp8x = (w: number, h: number) =>
  riff(
    "VP8X",
    [0, 0, 0, 0],
    [...le16((w - 1) & 0xffff), (w - 1) >> 16],
    [...le16((h - 1) & 0xffff), (h - 1) >> 16],
  );
const vp8l = (w: number, h: number) => {
  const bits = ((w - 1) | ((h - 1) << 14)) >>> 0;
  return riff("VP8L", [0x2f], be32(bits).reverse());
};
const vp8 = (w: number, h: number) => riff("VP8 ", [0, 0, 0], [0x9d, 1, 0x2a], le16(w), le16(h));
const jpeg = (w: number, h: number) =>
  bytes(
    [0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 1, 0xff, 0xff, 0xc4, 0, 3, 9],
    [0xff, 0xc2, 0, 17, 8, h >> 8, h & 255, w >> 8, w & 255, 3],
  );

describe("the head of an image", () => {
  it("tells type and size of what the app shows", () => {
    for (const [type, make] of [
      ["image/png", png],
      ["image/gif", gif],
      ["image/webp", vp8x],
      ["image/webp", vp8l],
      ["image/webp", vp8],
      ["image/jpeg", jpeg],
    ] as const)
      expect(imageHead(make(1200, 800)), type).toEqual({ type, width: 1200, height: 800 });
  });

  it("is none for anything cut off or unknown, and never throws", () => {
    for (const make of [png, gif, vp8x, vp8l, vp8, jpeg]) {
      const whole = make(4, 4);
      for (const length of whole.keys())
        expect(() => imageHead(whole.subarray(0, length))).not.toThrow();
    }
    expect(imageHead(png(4, 4).subarray(0, 20))).toBeUndefined();
    expect(imageHead(bytes("RIFF", be32(0), "WAVE"))).toBeUndefined();
    expect(imageHead(riff("ALPH", [0, 0, 0, 0]))).toBeUndefined();
    expect(imageHead(bytes([0xff, 0xd8, 0xff, 0xe0, 0, 2, 0x41]))).toBeUndefined();
  });
});

describe("what is shown of a file", () => {
  it("goes by the bytes, never by the name", () => {
    expect(previewOf("Schadsoftware.exe", png(10, 10))).toEqual({
      kind: "image",
      type: "image/png",
    });
    for (const page of [
      "<svg xmlns='http://www.w3.org/2000/svg' onload='alert(1)'/>",
      "<!doctype html><script>alert(1)</script>",
      "\ufeff\n <?xml version='1.0'?><svg/>",
    ])
      for (const name of ["Foto.png", "Notiz.txt", "Logo.svg", "Seite.html"])
        expect(previewOf(name, new TextEncoder().encode(page)), `${name}: ${page}`).toBeUndefined();
    expect(previewOf("Foto.png", bytes("%PDF-1.7"))).toBeUndefined();
    expect(previewOf("Foto.jpg", bytes("MZ\x90\0"))).toBeUndefined();
    expect(previewOf("Vertrag.pdf", bytes("%PDF-1.7"))).toBeUndefined();
  });

  it("refuses an image that would unpack to gigabytes, and an empty one", () => {
    expect(previewOf("a.png", png(60_000, 60_000))).toBeUndefined();
    expect(previewOf("a.png", png(0xffffffff, 1))).toBeUndefined();
    expect(previewOf("a.gif", gif(0, 5))).toBeUndefined();
    expect(previewOf("a.jpg", jpeg(8000, 6000))).toBeDefined();
  });

  it("shows plain text, and what hides in it", () => {
    const text = (name: string, content: string) =>
      previewOf(name, new TextEncoder().encode(content));
    expect(text("Codes.txt", "ä1\r\n\tb2")).toEqual({ kind: "text", text: "ä1\r\n\tb2" });
    expect(text("Codes.txt", "")).toEqual({ kind: "text", text: "" });
    expect(text("a.sh", "rm \u202etxt.a\u200b")).toEqual({
      kind: "text",
      text: "rm ⟨U+202E⟩txt.a⟨U+200B⟩",
    });
    expect(text("a.txt", "x\0y")).toBeUndefined();
    expect(text("a.txt", "x\u001b[2J")).toBeUndefined();
    expect(text("unbekannt.bin", "nur Text")).toBeUndefined();
    expect(previewOf("a.txt", new Uint8Array([0xc3, 0x28]))).toBeUndefined();
    expect(text("a.txt", "x".repeat(256 * 1024 + 1))).toBeUndefined();
  });

  it("is offered only where the name promises an image or text", () => {
    expect(["a.PNG", "b.jpeg", "c.webp", "d.gif", "e.txt", "f.pem"].every(mayPreview)).toBe(true);
    expect(["a.svg", "b.html", "c.pdf", "d.png.exe", "e", "f.xml"].some(mayPreview)).toBe(false);
  });
});
