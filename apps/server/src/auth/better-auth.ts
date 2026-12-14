/**
 * Sign-in with Better Auth (docs/plan.md, Stack): passkeys (WebAuthn, @better-auth/passkey) and
 * sessions as bearer tokens for the web app, the extension and the CLI. Better Auth only signs in;
 * it never decrypts anything (P-02). Email and password are off: Kennwort has no passwords that
 * reach the server, the notweg is the sign-in key (login-key.ts).
 */
import { passkey } from "@better-auth/passkey";
import { withBaseline } from "@speicherstadt/auth-baseline";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { bearer } from "better-auth/plugins/bearer";
import { eq } from "drizzle-orm";
import { recordAudit } from "../audit/store.ts";
import type { Db } from "../db/database.ts";
import {
  accounts,
  authAccount,
  authPasskey,
  authSession,
  authUser,
  authVerification,
} from "../db/schema.ts";
import type { Log } from "../log.ts";

/** Set by app.ts from the socket (or proxy) address before a request reaches Better Auth */
export const CLIENT_HEADER = "x-kennwort-client";

export type AuthOptions = {
  secret: string;
  baseURL: string;
  rpID: string;
  origin: string;
  now?: () => number;
  /** Where Better Auth's own error lines go: the server's log, so they are JSON like every line */
  log?: Log | undefined;
};

/**
 * Better Auth's error lines as values of the server's JSON log. Some carry what a request sent
 * ("Invalid origin: …", "Invalid callbackURL: …": better-auth 1.7.29,
 * dist/api/middlewares/origin-check.mjs). As plain text such a line can spell out a security line
 * with any address, and fail2ban bans it (issue #196); as a value its quotes are escaped. Only the
 * start of the first line, as the baseline's own logger keeps it: arguments and further lines may
 * hold SQL parameters and tokens. No `level` on purpose: with one Better Auth writes each API
 * error a second time through its default logger, as plain text (dist/api/index.mjs, onError).
 */
const loggerInto = (log: Log) => ({
  log: (level: string, message: unknown) => {
    if (level === "error")
      log("error", "better-auth", { text: String(message).split("\n")[0]?.slice(0, 200) });
  },
});

/**
 * What the server uses of Better Auth. The full inferred type drags in SimpleWebAuthn's types,
 * which TypeScript cannot name in declarations; this narrow one is all the routes need.
 */
/** Hears of a session Better Auth made in one of its own endpoints, with that request's headers */
export type EndpointSessionListener = (
  accountId: string,
  headers: Headers,
  sessionId: string,
) => void;

export type Auth = {
  /**
   * A sign-in Better Auth handles itself (the passkey) has no route of ours to hang on: whoever
   * needs to know of it, as the notice of a new device does (issue #196), listens here
   */
  onEndpointSession: (listener: EndpointSessionListener) => void;
  handler: (request: Request) => Promise<Response>;
  api: {
    getSession: (input: {
      headers: Headers;
    }) => Promise<{ user: { id: string; companyId?: unknown }; session: { id: string } } | null>;
  };
  $context: Promise<{
    internalAdapter: {
      createUser: (user: {
        id: string;
        name: string;
        email: string;
        emailVerified: boolean;
        companyId: string;
      }) => Promise<{ id: string }>;
      createSession: (userId: string) => Promise<{ id: string; token: string } | null>;
    };
  }>;
};

const recordSignIn = (db: Db, accountId: string, time: number) => {
  const account = db.select().from(accounts).where(eq(accounts.id, accountId)).get();
  if (account)
    recordAudit(db, {
      companyId: account.companyId,
      time,
      actor: accountId,
      action: "signed-in",
      subject: "session",
      signature: new Uint8Array(),
    });
};

export const createAuth = (db: Db, options: AuthOptions): Auth => {
  const listeners: EndpointSessionListener[] = [];
  const auth = betterAuth({
    // Baseline (rate limit 20/min, CLIENT_HEADER only, /update-user & /change-email blocked,
    // no implicit linking or stored provider tokens, single-line error log); plugins stay inline
    // so Better Auth keeps their inferred types
    ...withBaseline(
      {
        ...(options.log ? { logger: loggerInto(options.log) } : {}),
        // An error of a route that is no APIError goes on to the server's own handler (app.ts,
        // onError: one JSON line, answer "internal"); otherwise better-call 1.4.6 prints it with
        // its stack as plain text (dist/router.mjs, "# SERVER_ERROR"). An APIError still becomes
        // its answer (dist/api/index.mjs, onError; better-call's router)
        onAPIError: { throw: true },
        secret: options.secret,
        baseURL: options.baseURL,
        basePath: "/auth",
        database: drizzleAdapter(db, {
          provider: "sqlite",
          schema: {
            user: authUser,
            session: authSession,
            account: authAccount,
            verification: authVerification,
            passkey: authPasskey,
          },
        }),
        emailAndPassword: { enabled: false },
        user: { additionalFields: { companyId: { type: "string", required: true, input: false } } },
        session: { expiresIn: 60 * 60 * 24 * 7, updateAge: 60 * 60 * 24 },
        telemetry: { enabled: false },
        // Every new session, by passkey, sign-in key or invitation, is a line in the audit log
        databaseHooks: {
          session: {
            create: {
              // The context is that of Better Auth's endpoint; a session one of our routes
              // starts (devices.ts) comes without one (better-auth 1.7.29,
              // dist/db/with-hooks.mjs: tryGetCurrentAuthEndpointContext)
              after: async (
                session: { id: string; userId: string },
                context: { headers?: Headers | undefined } | null,
              ) => {
                recordSignIn(db, session.userId, (options.now ?? Date.now)());
                if (context)
                  for (const listener of listeners)
                    listener(session.userId, context.headers ?? new Headers(), session.id);
              },
            },
          },
        },
        trustedOrigins: [options.origin],
      },
      { clientIpHeader: CLIENT_HEADER },
    ),
    plugins: [
      bearer(),
      passkey({ rpID: options.rpID, rpName: "Kennwort", origin: options.origin }),
    ],
  });
  return Object.assign(auth, {
    onEndpointSession: (listener: EndpointSessionListener) => void listeners.push(listener),
  }) as unknown as Auth;
};

/** The session of a request (bearer token or cookie), as K-202's authenticate expects it */
export const authenticateWith = (auth: Auth) => async (request: Request) => {
  const found = await auth.api.getSession({ headers: request.headers });
  if (!found) return undefined;
  const companyId = (found.user as { companyId?: unknown }).companyId;
  return typeof companyId === "string"
    ? { accountId: found.user.id, companyId, sessionId: found.session.id }
    : undefined;
};
