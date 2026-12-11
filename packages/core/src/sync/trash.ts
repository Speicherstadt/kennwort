import type { Device } from "./device.ts";

export const trash = (device: Device, _entryId: Uint8Array, _now: number): Device => device;
export const restore = (device: Device, _entryId: Uint8Array): Device => device;
export const purge = (device: Device, _entryId: Uint8Array): Device => device;
