// Review of #196: the notification of a new device, where an account is new
import { describe, expect, it } from "bun:test";
import { eq } from "drizzle-orm";
import { notifications } from "../db/schema.ts";
import { oidcWeber } from "../testing/oidc-setup.ts";

describe("an account's first device (#196)", () => {
  it("is not told to an account that enrols through the identity provider", async () => {
    const s = await oidcWeber();
    await s.openEnrolment();
    const { ticket } = await s.login({ sub: "77c2-sandra", name: "Sandra Weber" });
    const answer = await s.enrol(ticket ?? "");
    expect(answer.status).toBe(201);
    const { accountId } = (await answer.json()) as { accountId: string };
    const told = s.w.o.setup.db
      .select()
      .from(notifications)
      .where(eq(notifications.accountId, accountId))
      .all();
    expect(told).toEqual([]);
  });
});
