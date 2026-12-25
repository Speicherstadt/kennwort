/** A form's save meets a change to the same entry that waits on this device (issue #321) */
import { type EntryContent, mergeContent } from "./content.ts";
import type { EditBase } from "./device.ts";

/**
 * One change out of the waiting one and the form's, against the newer of their two bases. Both are
 * this person's: where they changed the same field, the form's value stays, as they typed it last,
 * and the waiting one goes into the history.
 */
export const joined = (
  waiting: { base: EditBase; content: EntryContent },
  form: { base: EditBase; content: EntryContent },
  now: number,
): { base: EditBase; content: EntryContent } => {
  const base = form.base.version >= waiting.base.version ? form.base : waiting.base;
  const onBase = (change: { base: EditBase; content: EntryContent }) =>
    change.base === base
      ? change.content
      : mergeContent(change.base.content, change.content, base.content, now);
  return { base, content: mergeContent(base.content, onBase(waiting), onBase(form), now) };
};
