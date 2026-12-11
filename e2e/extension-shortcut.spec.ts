import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { type BrowserContext, expect, test } from "@playwright/test";
import { extensionWorker, launchExtension } from "./extension.ts";

// #183: the keyboard shortcut opens the popup, in a real Chromium window. The browser handles an
// extension's shortcut itself, before any page, so the key press must come from outside: the test
// starts an X server of its own (Xvfb), shows the browser on it and presses the keys through XTest
// (e2e/x11-keys.ts). Where there is no Xvfb (macOS, Windows, a machine without it) the test is
// skipped and says so; that the browser registered the shortcut is checked everywhere in
// e2e/extension-totp.spec.ts. The shortcut alone fills nothing: that takes the choice of an entry.
const DISPLAY = ":97";
const SOCKET = "/tmp/.X11-unix/X97";
const PAGE = "https://portal.weber-haustechnik.test/login";
const BODY = `<!doctype html><html lang="de"><title>Portal</title><body style="margin:16px">
  <h1>Portal</h1><form><label>Benutzername <input name="user" autocomplete="username"></label>
  <label>Passwort <input name="pass" type="password" autocomplete="current-password"></label>
  </form></body>`;

type Chrome = {
  runtime: { getContexts(filter: object): Promise<{ documentUrl?: string }[]> };
  commands: { getAll(): Promise<{ name?: string; shortcut?: string }[]> };
};

const hasXvfb = () => {
  try {
    execFileSync("which", ["Xvfb"], { stdio: "ignore" });
    return process.platform === "linux";
  } catch {
    return false;
  }
};

/** The keys of a shortcut as the browser names it ("Ctrl+Shift+U"), as X keysyms */
const keysyms = (shortcut: string) =>
  shortcut
    .split("+")
    .map((key) => ({ Ctrl: "Control_L", Shift: "Shift_L" })[key] ?? key.toLowerCase());

test.describe("the keyboard shortcut", () => {
  let xvfb: ChildProcess | undefined;
  let context: BrowserContext | undefined;
  let close = async () => {};

  test.afterAll(async () => {
    await close();
    xvfb?.kill();
  });

  test("opens the popup on a real key press and fills nothing", async () => {
    test.skip(!hasXvfb(), "needs Linux with Xvfb and XTest for a key press the browser handles");
    test.setTimeout(90_000);
    xvfb = spawn("Xvfb", [DISPLAY, "-screen", "0", "1280x800x24"], { stdio: "ignore" });
    await expect.poll(() => existsSync(SOCKET), { timeout: 15_000 }).toBe(true);
    ({ context, close } = await launchExtension("de-DE", "light", "e2e", 1, DISPLAY));
    await context.route("https://*.test/**", (route) =>
      route.fulfill({ contentType: "text/html", body: BODY }),
    );
    const tab = context.pages()[0] ?? (await context.newPage());
    await tab.goto(PAGE);
    const worker = await extensionWorker(context);
    const shortcut = await worker.evaluate(
      async () =>
        (await (globalThis as unknown as { chrome: Chrome }).chrome.commands.getAll()).find(
          (command) => command.name === "_execute_action",
        )?.shortcut,
    );
    expect(shortcut).toBe("Ctrl+Shift+U");
    const popups = () =>
      worker.evaluate(async () =>
        (
          await (globalThis as unknown as { chrome: Chrome }).chrome.runtime.getContexts({
            contextTypes: ["POPUP"],
          })
        ).map((popup) => new URL(popup.documentUrl ?? "about:blank").pathname),
      );
    expect(await popups()).toEqual([]);

    // A click into the page, then the keys, as a person at the keyboard
    execFileSync("bun", ["e2e/x11-keys.ts", "400", "500", ...keysyms(shortcut as string)], {
      env: { ...process.env, DISPLAY },
      stdio: "inherit",
    });
    await expect.poll(popups, { timeout: 15_000 }).toEqual(["/popup.html"]);
    // The shortcut opened the popup and nothing else: no field of the page was written to
    await expect(tab.getByLabel("Benutzername")).toHaveValue("");
    await expect(tab.getByLabel("Passwort")).toHaveValue("");
  });
});
