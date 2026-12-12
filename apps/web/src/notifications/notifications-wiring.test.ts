import { encodeBytes, type Notification } from "@kennwort/core";
import { setLocale } from "@kennwort/ui";
import { beforeEach, describe, expect, it } from "vitest";
import type { VaultStore } from "../vaults/vault-store.ts";
import { notificationText } from "./notification-text.ts";
import { namesOf } from "./notifications-wiring.tsx";

// Issue #177: what a notification of a deleted vault says comes from the log this device checked
const jonas = new Uint8Array(16).fill(1);
const anna = new Uint8Array(16).fill(2);
const person = (accountId: Uint8Array, name: string) => ({ accountId, name });
/** The vaults' load after Jonas's signed deletion of Büro, as loadVaults hands it on */
const store = {
  shown: () => ({
    state: "ready",
    vaults: [],
    deleted: [{ idText: "buero", entries: [{ action: "delete", signerId: jonas }] }],
    people: [person(jonas, "Jonas"), person(anna, "Anna")],
  }),
  nameOf: (id: string) => ({ buero: "Büro" })[id],
} as unknown as Pick<VaultStore, "shown" | "nameOf">;
const note = (over: Partial<Notification>): Notification => ({
  id: "n1",
  kind: "vault-deleted",
  subject: "buero",
  actor: encodeBytes(jonas),
  createdAt: 1,
  read: false,
  ...over,
});

beforeEach(() => setLocale("de", { reload: false }));

describe("namesOf", () => {
  it("attack: names the signer of the checked deletion, whomever the server blames", () => {
    const names = namesOf(store);
    expect(notificationText(note({}), names).text).toBe("Jonas hat den Tresor Büro gelöscht.");
    expect(notificationText(note({ actor: encodeBytes(anna) }), names).text).toBe(
      "Jonas hat den Tresor Büro gelöscht.",
    );
  });

  it("has no proof of a deletion for a vault whose checked log does not end with one", () => {
    const names = namesOf(store);
    expect(names.deleted?.("lager")).toBe(false);
    expect(names.deletedBy?.("lager")).toBeUndefined();
  });
});
