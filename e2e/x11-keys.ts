/**
 * Real keyboard input for a browser window on an X display (#183): `bun e2e/x11-keys.ts <x> <y>
 * <key>...` clicks at a point, so the window under it has the keyboard, and presses the keys
 * together (X keysym names: Control_L, Shift_L, u), through the XTest extension. An extension's
 * keyboard shortcut is handled by the browser itself, before any page: Playwright's own key
 * presses go to the page and never reach it. Run by e2e/extension-shortcut.spec.ts with DISPLAY
 * set to an Xvfb it started.
 */
import { dlopen, FFIType } from "bun:ffi";

const { ptr, cstring, u8, u32, u64, i32 } = FFIType;
const x11 = dlopen("libX11.so.6", {
  XOpenDisplay: { args: [ptr], returns: ptr },
  XStringToKeysym: { args: [cstring], returns: u64 },
  XKeysymToKeycode: { args: [ptr, u64], returns: u8 },
  XFlush: { args: [ptr], returns: i32 },
}).symbols;
const xtst = dlopen("libXtst.so.6", {
  XTestFakeMotionEvent: { args: [ptr, i32, i32, i32, u64], returns: i32 },
  XTestFakeButtonEvent: { args: [ptr, u32, i32, u64], returns: i32 },
  XTestFakeKeyEvent: { args: [ptr, u32, i32, u64], returns: i32 },
}).symbols;

const [x, y, ...keys] = process.argv.slice(2);
const display = x11.XOpenDisplay(null);
if (!display || keys.length === 0) {
  console.error("x11-keys: no X display (DISPLAY) or no keys");
  process.exit(1);
}
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
const codes = keys.map((name) =>
  x11.XKeysymToKeycode(display, x11.XStringToKeysym(Buffer.from(`${name}\0`))),
);

xtst.XTestFakeMotionEvent(display, 0, Number(x), Number(y), 0n);
xtst.XTestFakeButtonEvent(display, 1, 1, 0n);
xtst.XTestFakeButtonEvent(display, 1, 0, 0n);
x11.XFlush(display);
await wait(500);
for (const code of codes) {
  xtst.XTestFakeKeyEvent(display, code, 1, 0n);
  x11.XFlush(display);
  await wait(50);
}
for (const code of codes.toReversed()) {
  xtst.XTestFakeKeyEvent(display, code, 0, 0n);
  x11.XFlush(display);
  await wait(50);
}
