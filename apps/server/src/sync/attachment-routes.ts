/**
 * Attached files under /api (#195, docs/sicherheitsdesign.md P-29): an editor announces a file with
 * its padded length, uploads its sealed chunks in order, and the version of the entry that names it
 * claims it (routes.ts, PUT records). Members of the vault read it, and whoever holds a valid share
 * of the entry. The server checks who, how much and that every chunk is as long as it must be; what
 * is in them only the entry's digest tells, on the client.
 */

import {
  AttachmentAnnouncement,
  bytes,
  chunkIndex,
  chunkLength,
  encodeBytes,
  isTombstone,
} from "@kennwort/core";
import { type Context, Hono } from "hono";
import type { Db } from "../db/database.ts";
import { type Limits, limitChunk, limitReached } from "../limits/limits.ts";
import type { TenantEnv } from "../tenancy/routes.ts";
import type { Entry } from "./attachment-scope.ts";
import { roleIn } from "./routes.ts";

type Deps = { db: Db; now: () => number; limits: Limits };
type Env = Context<TenantEnv>;

const notFound = { error: "not-found" } as const;
const invalid = { error: "invalid" } as const;
const mayWrite = (role: string) => role === "edit" || role === "manage";

const entryOf = (c: Env): Entry => ({
  vaultId: c.req.param("vaultId") ?? "",
  entryId: c.req.param("entryId") ?? "",
});
const isEntryId = (text: string) => bytes(16).safeParse(text).success;

const announce = (deps: Deps) => async (c: Env) => {
  // The body first: whoever may write is asked at the moment of writing, not before a slow upload
  const body: unknown = await c.req.json().catch(() => undefined);
  const entry = entryOf(c);
  const role = roleIn(deps.db, c, entry.vaultId, deps.now());
  if (!role) return c.json(notFound, 404);
  if (!mayWrite(role)) return c.json({ error: "forbidden" }, 403);
  if (!isEntryId(entry.entryId)) return c.json(notFound, 404);
  const parsed = AttachmentAnnouncement.safeParse(body);
  if (!parsed.success) return c.json(invalid, 400);
  const { scope, session } = c.var;
  const file = {
    ...entry,
    id: encodeBytes(parsed.data.id),
    length: parsed.data.length,
    createdBy: session.accountId,
  };
  // Deleted for good: no version will ever claim a file for it (P-09)
  const newest = scope.newest(entry.vaultId, entry.entryId);
  if (newest && isTombstone(newest)) return c.json({ error: "deleted" }, 409);
  const result = scope.announceAttachment(file, deps.now(), deps.limits);
  if (result === "taken") return c.json({ error: "taken" }, 409);
  if (result === "announced") return c.json({ next: 0 }, 201);
  if ("limit" in result) return c.json(limitReached(result.limit), 403);
  return c.json({ next: result.next });
};

const storeChunk = (deps: Deps) => async (c: Env) => {
  const chunk = new Uint8Array(await c.req.arrayBuffer());
  const entry = entryOf(c);
  const role = roleIn(deps.db, c, entry.vaultId, deps.now());
  if (!role) return c.json(notFound, 404);
  if (!mayWrite(role)) return c.json({ error: "forbidden" }, 403);
  const { scope, session } = c.var;
  const file = scope.attachment(entry, c.req.param("id") ?? "");
  // An upload is the announcer's alone
  if (file?.createdBy !== session.accountId) return c.json(notFound, 404);
  if (file.claimedAt !== null) return c.json({ error: "claimed" }, 409);
  const index = chunkIndex(c.req.param("index") ?? "");
  if (chunkLength(file.length, index) !== chunk.length) return c.json(invalid, 400);
  const stored = scope.storeChunk(file.id, index, chunk);
  return c.json(stored, "error" in stored ? 409 : 200);
};

/** The chunk in the path, of a file some version of the entry has claimed */
const serveChunk = (c: Env, entry: Entry, withReleased: boolean) => {
  const file = c.var.scope.attachment(entry, c.req.param("id") ?? "");
  const index = chunkIndex(c.req.param("index") ?? "");
  const readable = file?.claimedAt != null && (withReleased || file.releasedAt === null);
  const exists = readable && chunkLength(file.length, index) !== undefined;
  const chunk = exists ? c.var.scope.chunk(file.id, index) : undefined;
  if (!chunk) return c.json(notFound, 404);
  return c.body(new Uint8Array(chunk), 200, {
    "content-type": "application/octet-stream",
    "cache-control": "no-store",
  });
};

export const attachmentRoutes = (deps: Deps) => {
  const { db, now } = deps;
  return new Hono<TenantEnv>()
    .post("/vaults/:vaultId/entries/:entryId/attachments", announce(deps))
    .put(
      "/vaults/:vaultId/entries/:entryId/attachments/:id/chunks/:index",
      limitChunk,
      storeChunk(deps),
    )
    .get("/vaults/:vaultId/entries/:entryId/attachments/:id/chunks/:index", (c) => {
      const entry = entryOf(c);
      // A released file too: an earlier version of the entry still names it
      return roleIn(db, c, entry.vaultId, now())
        ? serveChunk(c, entry, true)
        : c.json(notFound, 404);
    })
    .get("/shared/:vaultId/:entryId/attachments/:id/chunks/:index", (c) => {
      const entry = entryOf(c);
      const { scope, session } = c.var;
      const seconds = Math.floor(now() / 1000);
      // A share opens the newest version only (P-10), so only the files that one names
      return scope.isSharedWith(session.accountId, entry.vaultId, entry.entryId, seconds)
        ? serveChunk(c, entry, false)
        : c.json(notFound, 404);
    });
};
