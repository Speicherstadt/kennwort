import { describe, expect, it, vi } from "vitest";
import type { Toasts } from "../components/toast.tsx";
import { m } from "../paraglide/messages.js";
import {
  browserClipboard,
  CLEAR_AFTER_MS,
  copyPlain,
  copyText,
  detectClipboard,
  nativeClipboard,
  writesWithoutClick,
} from "./copy.ts";

/** Only writeText: the app's Permissions-Policy denies reading, so nothing here may need it */
const fakeClipboard = () => {
  let content = "";
  return {
    writeText: vi.fn(async (text: string) => {
      content = text;
    }),
    current: () => content,
  };
};

const manualSchedule = () => {
  const jobs: { run: () => void; ms: number }[] = [];
  return { jobs, schedule: (run: () => void, ms: number) => jobs.push({ run, ms }) };
};

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** A browser that lets a focused page write without a click (Chromium), unless told otherwise */
const browser = (over: Partial<Parameters<typeof browserClipboard>[0]> = {}) => {
  const clipboard = fakeClipboard();
  const { jobs, schedule } = manualSchedule();
  const made = browserClipboard({
    clipboard,
    schedule,
    writesWithoutClick: async () => true,
    hasFocus: () => true,
    ...over,
  });
  return { clipboard, jobs, made };
};

describe("browserClipboard", () => {
  it("clears the clipboard after 30 s without reading it", async () => {
    const { clipboard, jobs, made } = browser();
    expect(await made.copySecret("geheim")).toBe(true);
    expect(clipboard.current()).toBe("geheim");
    expect(jobs.map((job) => job.ms)).toEqual([CLEAR_AFTER_MS]);
    expect(CLEAR_AFTER_MS).toBe(30_000);
    jobs[0]?.run();
    await settle();
    expect(clipboard.current()).toBe("");
  });

  it("leaves the clipboard alone when the page has lost the focus", async () => {
    const { clipboard, jobs, made } = browser({ hasFocus: () => false });
    await made.copySecret("geheim");
    jobs[0]?.run();
    await settle();
    expect(clipboard.writeText).toHaveBeenCalledTimes(1);
  });

  it("promises nothing where a page may only write on a click (Firefox, Safari)", async () => {
    const { clipboard, jobs, made } = browser({ writesWithoutClick: async () => false });
    expect(await made.copySecret("geheim")).toBe(false);
    expect(clipboard.current()).toBe("geheim");
    expect(jobs).toEqual([]);
  });

  it("only the latest copy from Kennwort is cleared, 30 s after it", async () => {
    const clipboard = fakeClipboard();
    const first = browser({ clipboard });
    const second = browser({ clipboard });
    await first.made.copySecret("geheim");
    await second.made.copySecret("Benutzername");
    first.jobs[0]?.run();
    await settle();
    expect(clipboard.current()).toBe("Benutzername");
    second.jobs[0]?.run();
    await settle();
    expect(clipboard.current()).toBe("");
  });

  it("leaves a link copied from Kennwort since alone", async () => {
    const { clipboard, jobs, made } = browser();
    await made.copySecret("geheim");
    await copyPlain("https://kennwort.test/einladung", clipboard);
    jobs[0]?.run();
    await settle();
    expect(clipboard.current()).toBe("https://kennwort.test/einladung");
  });

  for (const type of ["copy", "cut"]) {
    it(`leaves what the person took from the page with ${type} since alone`, async () => {
      const { clipboard, jobs, made } = browser();
      await made.copySecret("geheim");
      document.dispatchEvent(new Event(type, { bubbles: true }));
      jobs[0]?.run();
      await settle();
      expect(clipboard.writeText).toHaveBeenCalledTimes(1);
    });
  }

  it("swallows a write the browser refuses at the last moment", async () => {
    const { clipboard, jobs, made } = browser();
    await made.copySecret("geheim");
    clipboard.writeText.mockRejectedValueOnce(new DOMException("not focused", "NotAllowedError"));
    jobs[0]?.run();
    await settle();
    expect(clipboard.current()).toBe("geheim");
  });
});

describe("writesWithoutClick", () => {
  const permissions = (query: () => Promise<{ state: string }>) => ({
    permissions: { query } as unknown as Permissions,
  });

  it("is true where the browser has granted clipboard-write (Chromium)", async () => {
    const query = vi.fn(async () => ({ state: "granted" }));
    expect(await writesWithoutClick(permissions(query))).toBe(true);
    expect(query).toHaveBeenCalledWith({ name: "clipboard-write" });
  });

  it("is false where the person has to allow it first", async () => {
    expect(await writesWithoutClick(permissions(async () => ({ state: "prompt" })))).toBe(false);
  });

  it("is false where the browser does not know the permission (Firefox, Safari)", async () => {
    const unknown = permissions(async () => Promise.reject(new TypeError("unknown name")));
    expect(await writesWithoutClick(unknown)).toBe(false);
  });

  it("is false without the Permissions API", async () => {
    expect(await writesWithoutClick({})).toBe(false);
  });
});

describe("detectClipboard", () => {
  it("copies through the app's native command when Tauri is there", async () => {
    const invoke = vi.fn(async () => undefined);
    await detectClipboard({ __TAURI_INTERNALS__: { invoke } }).copySecret("geheim");
    expect(invoke).toHaveBeenCalledWith("copy_secret", { text: "geheim" });
  });

  it("falls back to the browser's clipboard when the native command fails", async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    const invoke = vi.fn(async () => Promise.reject(new Error("no plugin")));
    await detectClipboard({ __TAURI_INTERNALS__: { invoke } }).copySecret("geheim");
    expect(writeText).toHaveBeenCalledWith("geheim");
  });

  it("does not say it clears when the native command fails and the webview may not write later (iOS)", async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const permissions = Object.getOwnPropertyDescriptor(navigator, "permissions");
    // WebKit does not know clipboard-write: the query rejects
    Object.defineProperty(navigator, "permissions", {
      value: { query: async () => Promise.reject(new TypeError("unknown name")) },
      configurable: true,
    });
    try {
      const invoke = vi.fn(async () => Promise.reject(new Error("no plugin")));
      const clears = await detectClipboard({ __TAURI_INTERNALS__: { invoke } }).copySecret(
        "geheim",
      );
      expect(writeText).toHaveBeenCalledWith("geheim");
      expect(clears).toBe(false);
    } finally {
      if (permissions) Object.defineProperty(navigator, "permissions", permissions);
      else Reflect.deleteProperty(navigator, "permissions");
    }
  });

  it("never calls native code in a browser", async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    await detectClipboard({}).copySecret("geheim");
    expect(writeText).toHaveBeenCalledWith("geheim");
  });
});

describe("copyText", () => {
  const toasts = () =>
    ({ show: vi.fn() }) as unknown as Toasts & { show: ReturnType<typeof vi.fn> };

  it("names what was copied and that the clipboard is cleared", async () => {
    const t = toasts();
    await copyText(
      "geheim",
      "Passwort",
      t,
      nativeClipboard(async () => undefined),
    );
    expect(t.show).toHaveBeenCalledWith(m.field_copied_clearing({ field: "Passwort" }), "success");
    expect(m.field_copied_clearing({ field: "Passwort" }, { locale: "de" })).toBe(
      "Passwort kopiert. Die Zwischenablage wird nach 30 Sekunden geleert, wenn Kennwort dann im Vordergrund ist.",
    );
    expect(m.field_copied_clearing({ field: "Password" }, { locale: "en" })).toBe(
      "Password copied. The clipboard is cleared after 30 seconds if Kennwort is in the foreground then.",
    );
  });

  it("does not name the clearing where the browser cannot do it", async () => {
    const t = toasts();
    await copyText("geheim", "Passwort", t, { copySecret: async () => false });
    expect(t.show).toHaveBeenCalledWith(m.field_copied({ field: "Passwort" }), "success");
  });

  it("stays quiet when copying fails", async () => {
    const t = toasts();
    await copyText(
      "geheim",
      "Passwort",
      t,
      nativeClipboard(async () => Promise.reject(new Error("x"))),
    );
    expect(t.show).not.toHaveBeenCalled();
  });
});
