/**
 * The log of the page „Protokoll“ (#184, P-20) without its interface: it loads backwards from the
 * newest event, page by page, and checks every page and its joint to the one after it. It loads
 * only as far as something needs: the head this account saw before, enough rows for the filter,
 * the whole log for a full check or an export. Everything lives as long as the page does.
 */
import type { AuditPlace } from "@kennwort/client/session/audit-api.ts";
import {
  type AuditEvent,
  type AuditExportFormat,
  type AuditHead,
  type AuditSeen,
  auditExportSubject,
  headOf,
  isWhole,
} from "@kennwort/core";
import { createEffect, createMemo, createSignal, onCleanup, untrack } from "solid-js";
import type { ExportFile } from "../export/export.ts";
import { auditFile } from "./audit-download.ts";
import { type AuditFilter, isFiltered, matching, noFilter } from "./audit-filter.ts";
import { compared, type Log, loadAnew, loadOlder, unloaded, withNewest } from "./audit-load.ts";
import { type AuditNames, fileRow } from "./audit-text.ts";

/** Rows shown at first, and more with each „Weitere anzeigen“ */
export const ROWS = 50;

export type AuditLogDeps = AuditNames & {
  /** The people and vaults anew, so a newcomer has a name and keys */
  open: () => Promise<unknown>;
  /** The company as this account's certificate names it, never the server's word */
  companyId: () => string | undefined;
  page: (place: AuditPlace) => Promise<AuditEvent[] | undefined>;
  /** Where the log stood when this account last checked it, and keeping where it stands now */
  seen: () => AuditSeen | undefined;
  remember: (head: AuditSeen) => void;
  /** Saves the head instead of the one seen, if that is still what the account holds */
  accept: (seen: AuditSeen | undefined, head: AuditHead) => Promise<Accepted>;
  /** From now on: whether the account was locked meanwhile */
  watchLock: () => () => boolean;
  /** Signs the export into the log; true once the server took it */
  sign: (subject: string) => Promise<boolean>;
  save: (file: ExportFile) => void;
  now: () => number;
  /** 16 random bytes, the export's ID in the log */
  newId: () => string;
};

export type ExportError = "empty" | "refused" | "missing";
export type ExportState =
  | { state: "none" }
  /** Waits for the rest of the log */
  | { state: "loading"; format: AuditExportFormat }
  | { state: "writing" }
  | { state: "done"; count: number; name: string }
  | { state: "failed"; error: ExportError };

/** How taking the server's log over the one seen went; `changed` names what another device saved */
export type Accepted =
  | { state: "accepted"; seen: AuditSeen }
  | { state: "changed"; seen: AuditSeen | undefined }
  | { state: "failed" };
export type AcceptState = "none" | "saving" | "failed" | "changed";

type Export = { format: AuditExportFormat; events: readonly AuditEvent[]; filter: AuditFilter };

/**
 * First the signed event, then the look whether the log holds it, then the file: no file leaves
 * that the log does not name
 */
const runExport = async (deps: AuditLogDeps, log: Log, wanted: Export, left: () => boolean) => {
  const { format, events, filter } = wanted;
  const locked = deps.watchLock();
  const failed = (error: ExportError) => ({ state: "failed" as const, error });
  if (events.length === 0) return { state: failed("empty"), stretch: log.stretch };
  const subject = auditExportSubject({ format, rows: events.length, id: deps.newId() });
  if (!(await deps.sign(subject))) return { state: failed("refused"), stretch: log.stretch };
  const stretch = await withNewest(deps, log.stretch);
  const logged = stretch.events
    .slice(log.stretch.events.length)
    .some((e) => e.action === "audit-export" && e.subject === subject);
  if (!logged) return { state: failed("missing"), stretch };
  const companyId = deps.companyId();
  // A lock takes everything off the screen; no file comes after it
  if (locked() || left() || companyId === undefined)
    return { state: { state: "none" as const }, stretch };
  const file = auditFile(format, {
    companyId,
    now: deps.now(),
    filter,
    stretch: log.stretch,
    mismatch: log.mismatch,
    rows: events.map((event) => fileRow(deps, event, log.stretch)),
  });
  // The download overwrites the bytes, so nothing reads the file after it
  const { name } = file;
  deps.save(file);
  return { state: { state: "done" as const, count: events.length, name }, stretch };
};

type ExportParts = {
  log: () => Log;
  change: (from: Log, next: Log) => void;
  matches: () => readonly AuditEvent[];
  filter: () => AuditFilter;
  exporting: () => ExportState;
  setExporting: (state: ExportState) => void;
};

/** Runs a wanted export as soon as the log is loaded to its first event */
const exportOnceLoaded = (deps: AuditLogDeps, parts: ExportParts) => {
  const { log, change, matches, filter, exporting, setExporting } = parts;
  const page = { left: false };
  onCleanup(() => {
    page.left = true;
  });
  const write = async (from: Log, wanted: Export) => {
    setExporting({ state: "writing" });
    const done = await runExport(deps, from, wanted, () => page.left);
    if (page.left) return;
    change(from, compared({ ...from, stretch: done.stretch }));
    setExporting(done.state);
  };
  // An export waits until the log is loaded to its first event, or to where the server ends it
  createEffect(
    () => {
      const wanted = exporting();
      if (wanted.state !== "loading" || !log().ended) return undefined;
      return {
        from: log(),
        wanted: { format: wanted.format, events: matches(), filter: filter() },
      };
    },
    (ready) => {
      if (ready) void write(ready.from, ready.wanted);
    },
  );
};

/** „Neuen Stand annehmen“: what may be accepted, and saving it */
const createAccepting = (
  deps: AuditLogDeps,
  log: () => Log,
  setLog: (next: (now: Log) => Log) => void,
) => {
  const [accepting, setAccepting] = createSignal<AcceptState>("none");
  /** What a person may accept: a chain that holds down to the first event, only not the one seen */
  const acceptable = createMemo(() => {
    const { mismatch, stretch, seen } = log();
    const head = isWhole(stretch) ? headOf(stretch) : undefined;
    return mismatch && head ? { mismatch, head, seen } : undefined;
  });
  const accept = async () => {
    const wanted = acceptable();
    if (!wanted || accepting() === "saving") return;
    setAccepting("saving");
    const done = await deps
      .accept(wanted.seen, wanted.head)
      .catch(() => ({ state: "failed" as const }));
    if (done.state === "failed") return setAccepting("failed");
    if (done.state === "accepted") {
      setLog((now) => compared({ ...now, seen: done.seen }));
      return setAccepting("none");
    }
    // The other device may have seen newer events than the ones loaded here
    const anew = await loadAnew(deps, done.seen).catch(() => undefined);
    if (!anew) return setAccepting("failed");
    setLog(() => anew);
    setAccepting("changed");
  };

  return {
    acceptable,
    accepting,
    accept,
    /** The question is asked anew, or was cancelled: what went wrong before is over */
    askAccept: () => setAccepting("none"),
  };
};

export const createAuditLog = (deps: AuditLogDeps) => {
  const [log, setLog] = createSignal<Log>(unloaded);
  const [filter, setFilter] = createSignal<AuditFilter>(noFilter);
  const [shown, setShown] = createSignal(ROWS);
  const [everything, setEverything] = createSignal(false);
  const [exporting, setExporting] = createSignal<ExportState>({ state: "none" });
  /** What the filter lets through, oldest first */
  const matches = createMemo(() => log().stretch.events.filter(matching(filter())));

  const enough = () =>
    log().reached &&
    // Where something does not fit, the whole chain says what else does not
    !log().mismatch &&
    !everything() &&
    exporting().state !== "loading" &&
    matches().length >= shown();
  const loading = createMemo(() => {
    const { ended, failed } = log();
    return !failed && !ended && !enough();
  });

  /** The change counts only on the log it was made from: a slower double load changes nothing */
  const change = (from: Log, next: Log) => setLog((now) => (now === from ? next : now));
  const load = async (from: Log) => change(from, await loadOlder(deps, from));
  // Every page loaded is a new log; while something still needs more, that loads the next one
  createEffect(
    () => (loading() ? log() : undefined),
    (from) => {
      if (from) void load(from);
    },
  );

  createEffect(
    () => (log().reached && !log().mismatch ? headOf(log().stretch) : undefined),
    (head) => {
      if (head && head.length > (deps.seen()?.length ?? 0))
        deps.remember({ ...head, accepted: untrack(log).seen?.accepted ?? 0 });
    },
  );

  const accepting = createAccepting(deps, log, setLog);
  exportOnceLoaded(deps, { log, change, matches, filter, exporting, setExporting });

  return {
    log,
    filter,
    loading,
    exporting,
    matches,
    filtered: () => isFiltered(filter()),
    /** The rows on the page, newest first */
    rows: createMemo(() => matches().slice(-shown()).toReversed()),
    choose: (chosen: Partial<AuditFilter>) => {
      setFilter((now) => ({ ...now, ...chosen }));
      setShown(ROWS);
    },
    more: () => setShown((now) => now + ROWS),
    checkAll: () => setEverything(true),
    retry: () => setLog((now) => ({ ...now, failed: false })),
    ...accepting,
    exportAs: (format: AuditExportFormat) => setExporting({ state: "loading", format }),
  };
};

export type AuditLog = ReturnType<typeof createAuditLog>;
