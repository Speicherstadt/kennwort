import { setLocale } from "@kennwort/ui";
import { render } from "@solidjs/web";
import { flush } from "solid-js";
import { afterEach, describe, expect, it } from "vitest";
import { RemoveMemberDialog } from "./vault-dialogs.tsx";
import type { VaultMember } from "./vault-members.ts";

// Issue 199: no „Alle 0 Einträge“ where a vault has none
let dispose = () => {};
afterEach(() => {
  dispose();
  document.body.innerHTML = "";
});

const anna = { accountId: new Uint8Array(16).fill(2), name: "Anna Weber" } as VaultMember;

const steps = (entryCount: number) => {
  setLocale("de", { reload: false });
  const root = document.createElement("div");
  document.body.append(root);
  dispose = render(
    () => (
      <RemoveMemberDialog
        member={anna}
        vaultName="Büro"
        entryCount={entryCount}
        busy={false}
        onClose={() => {}}
        onConfirm={() => {}}
      />
    ),
    root,
  );
  flush();
  return [...document.querySelectorAll("ol li")].map((li) => li.textContent);
};

describe("RemoveMemberDialog", () => {
  it("says that nothing is re-encrypted in a vault without entries", () => {
    expect(steps(0)[1]).toBe("Der Tresor hat keine Einträge; neu verschlüsselt wird nichts.");
  });

  it("counts the entries of a vault that has some", () => {
    expect(steps(3)[1]).toBe("Alle 3 Einträge neu verschlüsselt.");
  });
});
