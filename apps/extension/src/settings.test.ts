import { describe, expect, it } from "vitest";
import { memoryArea } from "./account/popup.test-kit.ts";
import { readSettings, SETTINGS_ITEM, writeSettings } from "./settings.ts";

// #183: copying the one-time code after a fill is a choice of the person, off until they turn it
// on, kept in the session area like everything else the extension remembers
describe("the extension's settings", () => {
  it("copies no code after a fill unless the person turned it on", async () => {
    expect(await readSettings(memoryArea())).toEqual({ copyCodeAfterFill: false });
    expect(await readSettings(undefined)).toEqual({ copyCodeAfterFill: false });
  });

  it("remembers the choice in the session area", async () => {
    const area = memoryArea();
    expect(await writeSettings(area, { copyCodeAfterFill: true })).toBe(true);
    expect(area.items.get(SETTINGS_ITEM)).toEqual({ copyCodeAfterFill: true });
    expect(await readSettings(area)).toEqual({ copyCodeAfterFill: true });
    await writeSettings(area, { copyCodeAfterFill: false });
    expect(await readSettings(area)).toEqual({ copyCodeAfterFill: false });
  });

  it.each([null, "true", 1, [], { copyCodeAfterFill: "true" }, { copyCodeAfterFill: 1 }])(
    "reads %o as off",
    async (stored) => {
      const area = memoryArea();
      area.items.set(SETTINGS_ITEM, stored);
      expect(await readSettings(area)).toEqual({ copyCodeAfterFill: false });
    },
  );

  it("stays off and says so when the area fails", async () => {
    const broken = {
      ...memoryArea(),
      get: async () => Promise.reject(new Error("no area")),
      set: async () => Promise.reject(new Error("no area")),
    };
    expect(await readSettings(broken)).toEqual({ copyCodeAfterFill: false });
    expect(await writeSettings(broken, { copyCodeAfterFill: true })).toBe(false);
    expect(await writeSettings(undefined, { copyCodeAfterFill: true })).toBe(false);
  });
});
