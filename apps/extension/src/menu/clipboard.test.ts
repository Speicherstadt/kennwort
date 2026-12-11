import { afterEach, describe, expect, it, vi } from "vitest";
import { copyFromFrame } from "./clipboard.ts";

// #183: the menu copies a one-time code from inside a frame in someone else's page
describe("copying from the menu's frame", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });
  const withExec = (result: boolean) => {
    const seen: string[] = [];
    const exec = vi.fn((command: string) => {
      seen.push(`${command}:${(document.activeElement as HTMLTextAreaElement | null)?.value}`);
      return result;
    });
    Object.defineProperty(document, "execCommand", { value: exec, configurable: true });
    return { exec, seen };
  };

  it("writes through the Clipboard API where the page's policy allows it", async () => {
    const { exec } = withExec(true);
    const writeText = vi.fn(async (_text: string) => {});
    await copyFromFrame("287082", document, { writeText });
    expect(writeText).toHaveBeenCalledWith("287082");
    expect(exec).not.toHaveBeenCalled();
  });

  it("copies the selection of a field of its own where the policy blocks the API", async () => {
    const { seen } = withExec(true);
    document.body.innerHTML = `<button id="copy">Kopieren</button>`;
    const button = document.getElementById("copy") as HTMLButtonElement;
    button.focus();
    const writeText = vi.fn(async () => Promise.reject(new Error("NotAllowedError")));
    await copyFromFrame("287082", document, { writeText });
    expect(seen).toEqual(["copy:287082"]);
    // Nothing of it stays in the menu, and the keyboard is back where it was
    expect(document.querySelector("textarea")).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it("says so when neither way copies", async () => {
    withExec(false);
    const writeText = vi.fn(async () => Promise.reject(new Error("NotAllowedError")));
    await expect(copyFromFrame("287082", document, { writeText })).rejects.toThrow();
    expect(document.querySelector("textarea")).toBeNull();
  });
});
