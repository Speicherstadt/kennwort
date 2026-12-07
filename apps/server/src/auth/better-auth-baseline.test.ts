// Security baseline applied to Better Auth via @speicherstadt/auth-baseline
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { auditEvents, authAccount } from "../db/schema.ts";
import { signInSetup } from "../testing/sign-in-setup.ts";
import { CLIENT_HEADER, createAuth } from "./better-auth.ts";

describe("Better Auth baseline", () => {
  it("attack: blocks /auth/update-user and /auth/change-email with 404 even when signed in", async () => {
    const setup = await signInSetup();
    const jonas = await setup.member("weber", "owner");
    const updateUser = await setup.request("/auth/update-user", {
      method: "POST",
      token: jonas.token,
      body: { name: "Mallory" },
    });
    expect(updateUser.status).toBe(404);

    const changeEmail = await setup.request("/auth/change-email", {
      method: "POST",
      token: jonas.token,
      body: { newEmail: "mallory@example.test" },
    });
    expect(changeEmail.status).toBe(404);
  });

  it("enforces the baseline 20/min rate limit on Better Auth endpoints", async () => {
    const setup = await signInSetup();
    const statuses: number[] = [];
    for (let i = 0; i < 21; i++)
      statuses.push(
        (
          await setup.request("/auth/passkey/generate-authenticate-options", {
            method: "GET",
            ip: "203.0.113.42",
          })
        ).status,
      );
    expect(statuses.slice(0, 20).every((s) => s === 200)).toBe(true);
    expect(statuses[20]).toBe(429);
  });

  it("attack: strips provider tokens before persisting an account row and keeps audit sign-in hook", async () => {
    const setup = await signInSetup();
    const jonas = await setup.member("weber", "owner");
    // Creating a session for jonas must still record the signed-in audit entry
    const entries = setup.db
      .select()
      .from(auditEvents)
      .where(eq(auditEvents.actor, jonas.id))
      .all();
    expect(entries.some((e) => e.action === "signed-in")).toBe(true);

    // Writing an account row through Better Auth's internal adapter must strip provider tokens
    const instance = createAuth(setup.db, {
      secret: "test-secret-of-at-least-thirty-two-chars",
      baseURL: "http://localhost:28100",
      rpID: "localhost",
      origin: "http://localhost:28100",
    });
    const ctx = (await instance.$context) as unknown as {
      options: {
        advanced?: { ipAddress?: { ipAddressHeaders?: string[] } };
        account?: {
          accountLinking?: { disableImplicitLinking?: boolean };
          storeAccountCookie?: boolean;
        };
      };
      internalAdapter: {
        createAccount: (data: Record<string, unknown>) => Promise<{ id: string }>;
      };
    };
    expect(ctx.options.advanced?.ipAddress?.ipAddressHeaders).toEqual([CLIENT_HEADER]);
    expect(ctx.options.account?.accountLinking?.disableImplicitLinking).toBe(true);
    expect(ctx.options.account?.storeAccountCookie).toBe(false);

    const created = await ctx.internalAdapter.createAccount({
      userId: jonas.id,
      providerId: "oidc",
      accountId: "sub-1",
      accessToken: "secret-access",
      refreshToken: "secret-refresh",
      idToken: "secret-id",
    });
    const stored = setup.db.select().from(authAccount).where(eq(authAccount.id, created.id)).get();
    expect(stored?.accessToken).toBeNull();
    expect(stored?.refreshToken).toBeNull();
    expect(stored?.idToken).toBeNull();
  });
});
