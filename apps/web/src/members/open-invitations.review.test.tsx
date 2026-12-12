import { copyText, createToasts, setLocale } from "@kennwort/ui";
import { render } from "@solidjs/web";
import { flush } from "solid-js";
import { afterEach, expect, it, vi } from "vitest";
import { withQueries } from "../queries.test-kit.tsx";
import { createInvitationLinks } from "./invitation-links.ts";
import { jonasCompany, ownerRow, server } from "./members.test-kit.ts";
import { MembersPage } from "./members-page.tsx";

// Review of #182 after #186 came in: an invitation link copied again from „Offene Einladungen“ is
// passed on, so the clear of a secret copied before must not hit it
let dispose = () => {};
afterEach(() => {
  dispose();
  document.body.innerHTML = "";
  vi.useRealTimers();
});

const settle = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
  flush();
};

it("an invitation link copied again after a password is still on the clipboard 30 s later", async () => {
  setLocale("de", { reload: false });
  const clipboard = { content: "" };
  const writeText = vi.fn(async (text: string) => {
    clipboard.content = text;
  });
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  const c = await jonasCompany();
  const links = createInvitationLinks();
  // Created once, outside JSX: a prop expression is a getter and would run on every read
  const { api } = server(c, [ownerRow(c)]);
  const root = document.createElement("div");
  document.body.append(root);
  dispose = render(
    () =>
      withQueries(() => (
        <MembersPage session={c.session} api={api} origin="https://k.test" links={links} />
      )),
    root,
  );
  flush();
  await settle();
  const name = root.querySelector<HTMLInputElement>("form input");
  if (!name) throw new Error("no name field");
  name.value = "Max";
  name.dispatchEvent(new Event("input", { bubbles: true }));
  flush();
  root
    .querySelector("form")
    ?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  await settle();
  await settle();
  const made = root.querySelector<HTMLInputElement>('[data-testid="invitation-link"]')?.value;
  expect(made).toMatch(/^https:\/\/k\.test\/invite\//);

  vi.useFakeTimers();
  await copyText("Kupfer-Rohr-17!", "Passwort", createToasts());
  expect(clipboard.content).toBe("Kupfer-Rohr-17!");
  const again = [...root.querySelectorAll('ul[aria-label="Offene Einladungen"] button')].find(
    (button) => button.textContent?.includes("Link kopieren"),
  );
  if (!(again instanceof HTMLButtonElement)) throw new Error("no button to copy the link again");
  again.click();
  await vi.advanceTimersByTimeAsync(0);
  expect(clipboard.content).toBe(made);

  await vi.advanceTimersByTimeAsync(30_000);
  expect(clipboard.content).toBe(made);
});
