/**
 * A version whose author named a log state this device does not have (`newer-log`, P-09): the live
 * channel brings entries, not the log, so the vaults are loaded anew. Once for each such version:
 * a state that is still missing then was invented, and asking again would never end.
 */
import { idKey, type Refused } from "@kennwort/core";
import { createEffect } from "solid-js";

export const reloadForNewerLog = (refused: () => readonly Refused[], reload: () => unknown) => {
  const asked = new Set<string>();
  createEffect(
    () =>
      refused()
        .filter((r) => r.error === "newer-log")
        .map((r) => `${idKey(r.entryId)}:${r.version}`),
    (behind) => {
      const news = behind.filter((key) => !asked.has(key));
      for (const key of news) asked.add(key);
      if (news.length > 0) void reload();
    },
  );
};
