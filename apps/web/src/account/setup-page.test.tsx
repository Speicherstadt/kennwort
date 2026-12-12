import { setLocale } from "@kennwort/ui";
import { render } from "@solidjs/web";
import { flush } from "solid-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Session } from "../session/session.ts";
import { SetupPage } from "./setup-page.tsx";

// Issue 199: the setup sent empty names what is missing, top to bottom
let dispose = () => {};
afterEach(() => {
  dispose();
  document.body.innerHTML = "";
});

const page = () => {
  setLocale("de", { reload: false });
  const setUp = vi.fn(async () => ({ ok: false as const, error: "wrong-code" as const }));
  const root = document.createElement("div");
  document.body.append(root);
  dispose = render(
    () => <SetupPage nav={{} as never} session={{ setUp } as unknown as Session} />,
    root,
  );
  flush();
  const inputs = () => [...root.querySelectorAll("input")];
  const type = (index: number, value: string) => {
    const input = inputs()[index] as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new InputEvent("input", { bubbles: true }));
    flush();
  };
  const submit = async () => {
    (root.querySelector("form") as HTMLFormElement).requestSubmit();
    await Promise.resolve();
    flush();
    return root.querySelector('[role="alert"]')?.textContent;
  };
  return { type, submit, setUp };
};

describe("SetupPage", () => {
  it("asks for the code, then for a passphrase, before it calls one too short", async () => {
    const p = page();
    expect(await p.submit()).toBe("Gib den Einrichtungs-Code ein.");
    p.type(0, "weber-setup");
    expect(await p.submit()).toBe("Gib eine Passphrase ein.");
    p.type(1, "Pumpe");
    p.type(2, "Pumpe");
    expect(await p.submit()).toBe(
      "Die Passphrase ist zu kurz: mindestens vier verschiedene Wörter mit je drei Zeichen oder 16 Zeichen.",
    );
    expect(p.setUp).not.toHaveBeenCalled();
    p.type(1, "Pumpe Kessel Rohr Ventil");
    p.type(2, "Pumpe Kessel Rohr Ventil");
    await p.submit();
    expect(p.setUp).toHaveBeenCalledWith("weber-setup", "Pumpe Kessel Rohr Ventil");
  });
});
