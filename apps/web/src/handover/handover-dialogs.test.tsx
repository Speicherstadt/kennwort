import type { MemberView } from "@kennwort/core";
import { setLocale } from "@kennwort/ui";
import { render } from "@solidjs/web";
import { createSignal, flush } from "solid-js";
import { afterEach, expect, it } from "vitest";
import { annaRow, jonasCompany } from "../members/members.test-kit.ts";
import { HandoverFinish } from "./handover-dialogs.tsx";

const mounted = { dispose: () => {} };
afterEach(() => {
  mounted.dispose();
  document.body.innerHTML = "";
});

it("still shows who takes the vault over when the vaults and people load anew", async () => {
  setLocale("de", { reload: false });
  const c = await jonasCompany();
  const { accountId } = annaRow(c).account;
  const anna = () =>
    ({
      accountId,
      status: "certified",
      certificate: { ...c.certificate, accountId },
    }) as MemberView;
  const [people, setPeople] = createSignal([anna()]);
  const root = document.createElement("div");
  document.body.append(root);
  mounted.dispose = render(
    () => (
      <HandoverFinish
        vaultName="Kunde Meier"
        count={1}
        people={people()}
        me={c.opened.accountId}
        onHandOver={async () => undefined}
        onCancel={() => {}}
      />
    ),
    root,
  );
  flush();
  const radio = () => root.querySelector<HTMLInputElement>('input[type="radio"]');
  radio()?.click();
  flush();
  expect(radio()?.checked).toBe(true);
  setPeople([anna()]);
  flush();
  expect(radio()?.checked).toBe(true);
});
