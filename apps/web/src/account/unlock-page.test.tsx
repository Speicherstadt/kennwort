import { encodeBytes } from "@kennwort/core";
import { formatSecretKey } from "@kennwort/crypto";
import { setLocale } from "@kennwort/ui";
import { render } from "@solidjs/web";
import { flush } from "solid-js";
import { afterEach, describe, expect, it } from "vitest";
import { createNavigation } from "../navigation.ts";
import { derive, fakeApi, memory, PASSPHRASE } from "../session/session.test-kit.ts";
import { createSession } from "../session/session.ts";
import { UnlockPage } from "./unlock-page.tsx";

const OTHER = "Rohr Zange Ventil Kessel";
let dispose = () => {};
afterEach(() => {
  dispose();
  document.body.innerHTML = "";
});

describe("UnlockPage on a device that remembers someone else's account", () => {
  // P-12: whoever renewed the keys here before someone else unlocked types the old kit's values
  it("takes account ID and Secret Key after „Anderes Konto“", async () => {
    setLocale("de", { reload: false });
    const session = createSession({ api: fakeApi(), storage: memory(), derive });
    const first = await session.setUp("richtiger-code", PASSPHRASE);
    if (!first.ok) throw new Error(first.error);
    expect((await session.setUp("richtiger-code", OTHER)).ok).toBe(true);
    session.lock();
    flush();
    const root = document.createElement("div");
    document.body.append(root);
    dispose = render(() => <UnlockPage nav={createNavigation(window)} session={session} />, root);
    flush();
    expect(root.querySelectorAll("input")).toHaveLength(1);
    const button = [...root.querySelectorAll("button")].find(
      (b) => b.textContent === "Anderes Konto",
    );
    button?.click();
    flush();
    const { accountId, secretKey } = first.value;
    const values = [encodeBytes(accountId), formatSecretKey(secretKey), PASSPHRASE];
    const inputs = [...root.querySelectorAll("input")];
    expect(inputs).toHaveLength(3);
    for (const [i, input] of inputs.entries()) {
      input.value = values[i] as string;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }
    flush();
    root.querySelector("form")?.dispatchEvent(new Event("submit", { cancelable: true }));
    await new Promise((resolve) => setTimeout(resolve, 20));
    flush();
    expect(session.accountIdText()).toBe(encodeBytes(accountId));
    expect(session.opened()).toBeDefined();
  });
});
