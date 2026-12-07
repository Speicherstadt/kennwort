// CSRF protection on cookie-bearing /api requests via @speicherstadt/auth-security/origin
import { describe, expect, it } from "vitest";
import { invitationBody, signInSetup } from "../testing/sign-in-setup.ts";

describe("API CSRF origin check", () => {
  it.each(["cross-site", "same-site"])(
    "attack: rejects state-changing /api request with a cookie and Sec-Fetch-Site: %s",
    async (site) => {
      const setup = await signInSetup();
      const jonas = await setup.member("weber", "owner");
      const response = await setup.request("/api/invitations", {
        method: "POST",
        token: jonas.token,
        body: invitationBody("Evil"),
        headers: {
          cookie: "better-auth.session_token=fake",
          "sec-fetch-site": site,
        },
      });
      expect(response.status).toBe(403);
    },
  );

  it("attack: rejects state-changing /api request with a cookie and foreign Origin or Referer", async () => {
    const setup = await signInSetup();
    const jonas = await setup.member("weber", "owner");
    const byOrigin = await setup.request("/api/invitations", {
      method: "POST",
      token: jonas.token,
      body: invitationBody("Evil"),
      headers: {
        cookie: "better-auth.session_token=fake",
        origin: "https://evil.example",
      },
    });
    expect(byOrigin.status).toBe(403);

    const byReferer = await setup.request("/api/invitations", {
      method: "POST",
      token: jonas.token,
      body: invitationBody("Evil"),
      headers: {
        cookie: "better-auth.session_token=fake",
        referer: "https://evil.example/form",
      },
    });
    expect(byReferer.status).toBe(403);
  });

  it("allows same-origin state-changing /api requests with a cookie", async () => {
    const setup = await signInSetup();
    const jonas = await setup.member("weber", "owner");
    const response = await setup.request("/api/invitations", {
      method: "POST",
      token: jonas.token,
      body: invitationBody("Anna"),
      headers: {
        cookie: "better-auth.session_token=fake",
        "sec-fetch-site": "same-origin",
      },
    });
    expect(response.status).toBe(201);
  });

  it("allows state-changing /api requests with a cookie and matching own Origin without Sec-Fetch-Site", async () => {
    const setup = await signInSetup();
    const jonas = await setup.member("weber", "owner");
    const response = await setup.request("/api/invitations", {
      method: "POST",
      token: jonas.token,
      body: invitationBody("Anna"),
      headers: {
        cookie: "better-auth.session_token=fake",
        origin: "http://localhost:28100",
      },
    });
    expect(response.status).toBe(201);
  });

  it("allows Bearer-only requests from an extension origin without cookies", async () => {
    const setup = await signInSetup();
    const jonas = await setup.member("weber", "owner");
    const response = await setup.request("/api/invitations", {
      method: "POST",
      token: jonas.token,
      body: invitationBody("Anna"),
      headers: {
        origin: "chrome-extension://abcdefghijklmnopabcdefghijklmnop",
        "sec-fetch-site": "cross-site",
      },
    });
    expect(response.status).toBe(201);
  });

  it("allows safe GET /api requests even with a cookie and cross-site header", async () => {
    const setup = await signInSetup();
    const jonas = await setup.member("weber", "owner");
    const response = await setup.request("/api/company", {
      token: jonas.token,
      headers: {
        cookie: "better-auth.session_token=fake",
        "sec-fetch-site": "cross-site",
      },
    });
    expect(response.status).toBe(200);
  });
});
