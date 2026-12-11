/** The server's settings from the environment, parsed with Zod like every other boundary */
import { z } from "zod";
import type { Limits } from "./limits/limits.ts";
import { type OidcSettings, readOidcSettings } from "./oidc/settings.ts";

const MIB = 1024 * 1024;
/** A limit (#181): a whole number from 1 to 9 999 999, with the default the server ships with */
const limit = (standard: number) =>
  z
    .string()
    .regex(/^[1-9]\d{0,6}$/)
    .transform(Number)
    .default(standard);

const Config = z.object({
  KENNWORT_PORT: z
    .string()
    .regex(/^\d{1,5}$/)
    .transform(Number)
    .pipe(z.number().min(1).max(65535))
    .default(8100),
  KENNWORT_DATABASE: z.string().min(1).default("data/kennwort.db"),
  KENNWORT_LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
  // The address people open; passkeys are bound to its host name (WebAuthn relying party)
  KENNWORT_PUBLIC_URL: z.url({ protocol: /^https?$/ }).default("http://localhost:8100"),
  // Signs sessions; at least 32 characters, generated once per installation
  KENNWORT_AUTH_SECRET: z.string().min(32),
  // Behind a reverse proxy the rate limits count the address it appends to X-Forwarded-For
  KENNWORT_BEHIND_PROXY: z.enum(["true", "false"]).default("false"),
  // Lets the first owner create the company (POST /auth/setup); chosen by the admin, at least 16
  // characters, and never written to a log. Without it the server cannot be set up from outside.
  KENNWORT_SETUP_CODE: z.string().min(16).optional(),
  // The built web app (apps/web/dist) the server serves with its security headers; without it a
  // reverse proxy serves the app and must send the same headers (docs/sicherheitsdesign.md, P-16)
  KENNWORT_WEB_ROOT: z.string().min(1).optional(),
  // Web Push (K-602): on by default; the pushes are empty, a push service learns only when
  KENNWORT_PUSH: z.enum(["true", "false"]).default("true"),
  // Who sends, for the push services (RFC 8292 `sub`): a mailto: or https address, else the public one
  KENNWORT_PUSH_SUBJECT: z
    .string()
    .regex(/^(mailto:[^\s@]+@[^\s@]+|https:\/\/\S+)$/)
    .optional(),
  // More push services besides those of the common browsers, as host names separated by commas
  KENNWORT_PUSH_HOSTS: z
    .string()
    .regex(/^[a-z0-9.-]+(,[a-z0-9.-]+)*$/)
    .optional(),
  // Where the leak check (K-603) gets its ranges: the address up to the prefix, ending in "/",
  // such as a mirror of Pwned Passwords; "off" turns the check off for everyone on this server
  KENNWORT_PWNED_URL: z
    .union([z.literal("off"), z.url({ protocol: /^https?$/ }).regex(/\/$/)])
    .default("https://api.pwnedpasswords.com/range/"),
  // The update notice (K-703): once a day a plain GET to GitHub's API for the newest release;
  // "false" and the server never asks (docs/plan.md, Entscheidungen: "Update-Hinweis")
  KENNWORT_UPDATE_CHECK: z.enum(["true", "false"]).default("true"),
  // What a company and an account may store (#181, docs/verwaltung.md, "Grenzen"): vaults per
  // company and per account that created them, versions per entry, MiB of entry records per
  // company
  KENNWORT_LIMIT_VAULTS: limit(1000),
  KENNWORT_LIMIT_VAULTS_PER_ACCOUNT: limit(200),
  KENNWORT_LIMIT_VERSIONS: limit(1000),
  KENNWORT_LIMIT_STORAGE_MB: limit(1024),
  // Opens the operator's status (#197, GET /operator/status) as a bearer token; at least 32
  // characters, never written to a log. Without it the route does not exist.
  KENNWORT_OPERATOR_TOKEN: z.string().min(32).optional(),
});

export type Config = {
  port: number;
  database: string;
  logLevel: z.infer<typeof Config>["KENNWORT_LOG_LEVEL"];
  publicUrl: string;
  authSecret: string;
  behindProxy: boolean;
  setupCode: string | undefined;
  webRoot: string | undefined;
  /** People reach the server over https: HSTS and upgrade-insecure-requests */
  secure: boolean;
  /** Web Push (K-602): undefined when turned off */
  push: { subject: string; extraHosts: string[] } | undefined;
  /** The leak check's range address, or undefined when the operator turned it off */
  pwnedUrl: string | undefined;
  /** Asks GitHub once a day for the newest release and tells owners and admins (K-703) */
  updateCheck: boolean;
  /** The token for the operator's status (#197), undefined when the route is off */
  operatorToken: string | undefined;
  /** Sign-in with OpenID Connect (K-604), undefined without an issuer */
  oidc: OidcSettings | undefined;
  /** What a company and an account may store (#181) */
  limits: Limits;
};

export const readConfig = (env: Record<string, string | undefined>) => {
  // One secret, one job: the token that only reads a status never doubles as the one that signs sessions
  const parsed = Config.refine(
    (data) => data.KENNWORT_OPERATOR_TOKEN !== data.KENNWORT_AUTH_SECRET,
    { path: ["KENNWORT_OPERATOR_TOKEN"] },
  ).safeParse(env);
  const oidc = readOidcSettings(env);
  if (!parsed.success || !oidc.ok)
    // Each setting once, though a union reports one issue per branch
    return {
      ok: false as const,
      error: [
        ...new Set([
          ...(parsed.error?.issues.map((issue) => issue.path.join(".")) ?? []),
          ...(oidc.ok ? [] : oidc.error),
        ]),
      ],
    };
  const data = parsed.data;
  const value: Config = {
    port: data.KENNWORT_PORT,
    database: data.KENNWORT_DATABASE,
    logLevel: data.KENNWORT_LOG_LEVEL,
    publicUrl: data.KENNWORT_PUBLIC_URL,
    authSecret: data.KENNWORT_AUTH_SECRET,
    behindProxy: data.KENNWORT_BEHIND_PROXY === "true",
    setupCode: data.KENNWORT_SETUP_CODE,
    webRoot: data.KENNWORT_WEB_ROOT,
    secure: new URL(data.KENNWORT_PUBLIC_URL).protocol === "https:",
    push:
      data.KENNWORT_PUSH === "true"
        ? {
            subject: data.KENNWORT_PUSH_SUBJECT ?? data.KENNWORT_PUBLIC_URL,
            extraHosts: data.KENNWORT_PUSH_HOSTS?.split(",") ?? [],
          }
        : undefined,
    pwnedUrl: data.KENNWORT_PWNED_URL === "off" ? undefined : data.KENNWORT_PWNED_URL,
    updateCheck: data.KENNWORT_UPDATE_CHECK === "true",
    operatorToken: data.KENNWORT_OPERATOR_TOKEN,
    oidc: oidc.value,
    limits: {
      companyVaults: data.KENNWORT_LIMIT_VAULTS,
      accountVaults: data.KENNWORT_LIMIT_VAULTS_PER_ACCOUNT,
      entryVersions: data.KENNWORT_LIMIT_VERSIONS,
      companyBytes: data.KENNWORT_LIMIT_STORAGE_MB * MIB,
    },
  };
  return { ok: true as const, value };
};
