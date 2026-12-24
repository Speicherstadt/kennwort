/**
 * Keeping where the log stands in the account (#184, P-20): only a log that continues what the
 * account holds by now replaces it. Another device may have seen more since this one was unlocked,
 * and only this comparison notices a server that shows the two of them different logs.
 */
import { type AuditSeen, type AuditStretch, compareSeen, headOf } from "@kennwort/core";
import { createEffect, createMemo, onCleanup } from "solid-js";
import { type Log, loadAnew, unloaded, withNewest } from "./audit-load.ts";
import type { AuditLogDeps } from "./audit-log.ts";

/** Whether the log, compared with `seen`, also continues what the account holds */
const continues = (
  stretch: AuditStretch,
  seen: AuditSeen | undefined,
  held: AuditSeen | undefined,
) => {
  if (!held) return true;
  // Accepted on another device since: this log may still be the one from before
  if (held.accepted !== (seen?.accepted ?? 0)) return false;
  const { reached, problem } = compareSeen(stretch, held);
  return reached && !problem;
};

/** What the account holds after this log: its head if it continues the one held and is longer */
export const headToKeep = (
  stretch: AuditStretch,
  seen: AuditSeen | undefined,
  held: AuditSeen | undefined,
): { keep?: AuditSeen; other?: AuditSeen } => {
  if (held && !continues(stretch, seen, held)) return { other: held };
  const head = headOf(stretch);
  return head && head.length > (held?.length ?? 0)
    ? { keep: { ...head, accepted: held?.accepted ?? 0 } }
    : {};
};

type Kept = { stretch: AuditStretch; seen: AuditSeen | undefined };
const sameHash = (a: Uint8Array | undefined, b: Uint8Array | undefined) =>
  a === b || (a !== undefined && b !== undefined && a.every((byte, i) => byte === b[i]));
/** Older pages change neither the head nor what it was compared with: nothing to save again */
const sameKept = (a: Kept | undefined, b: Kept | undefined) =>
  a === b ||
  (a !== undefined &&
    b !== undefined &&
    sameHash(headOf(a.stretch)?.hash, headOf(b.stretch)?.hash) &&
    a.seen?.accepted === b.seen?.accepted &&
    sameHash(a.seen?.hash, b.seen?.hash));

/**
 * Keeps the head of every log that holds. Where the account holds another one, the log is loaded
 * anew against that: the other device may have seen events newer than the ones loaded here
 */
export const rememberHeads = (
  deps: AuditLogDeps,
  log: () => Log,
  setLog: (next: (now: Log) => Log) => void,
) => {
  const page = { left: false };
  onCleanup(() => {
    page.left = true;
  });
  const holds = createMemo(
    (): Kept | undefined => {
      const { reached, mismatch, stretch, seen } = log();
      return reached && !mismatch && headOf(stretch) ? { stretch, seen } : undefined;
    },
    { equals: sameKept },
  );
  const keep = async ({ stretch, seen }: Kept) => {
    const other = await deps.remember(stretch, seen).catch(() => undefined);
    if (!other || page.left) return;
    const anew = await loadAnew(deps, other).catch(() => ({
      ...unloaded,
      seen: other,
      failed: true,
    }));
    if (!page.left) setLog(() => anew);
  };
  createEffect(holds, (kept) => {
    if (kept) void keep(kept);
  });
};

/**
 * The log of an export once more against the account, right before the file: what another device
 * saw meanwhile, and with that whether the file may call the log whole. Undefined if the log does
 * not load up to what the other device saw: that is no missing end
 */
export const recheck = async (deps: AuditLogDeps, log: Log, stretch: AuditStretch) => {
  const same = { stretch, seen: log.seen, mismatch: log.mismatch };
  if (log.mismatch) return same;
  const other = await deps.remember(stretch, log.seen);
  if (!other) return same;
  const newest = await withNewest(deps, stretch);
  return newest && { stretch: newest, seen: other, mismatch: compareSeen(newest, other).problem };
};
