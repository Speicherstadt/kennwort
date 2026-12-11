/** The account's answers from the server (K-303), parsed before the client unlocks anything */
import { z } from "zod";
import { bytes } from "../sync/bytes.ts";

export const StoredWire = z.object({
  accountId: bytes(16),
  accountSalt: bytes(16),
  keyBlock: bytes(),
  state: bytes(),
  stateCounter: z.number().int().nonnegative(),
  unlock: z.object({
    passphrase: bytes(),
    recovery: bytes(),
    passkeys: z.array(z.object({ credentialId: bytes(), sealed: bytes() })).optional(),
  }),
});

export const SessionWire = z.object({ accountId: z.string(), token: z.string().min(1) });

/** Adding a device (P-04): what the server answers the new device and the unlocked one */
export const AnnouncedWire = z.object({ id: z.string().min(1), pollToken: z.string().min(1) });
export const PollWire = z.discriminatedUnion("state", [
  z.object({ state: z.literal("waiting") }),
  z.object({ state: z.literal("package"), package: bytes() }),
  z.object({ state: z.literal("confirmed"), package: bytes(), token: z.string().min(1) }),
]);
export type PollAnswer = z.infer<typeof PollWire>;
// An X-Wing public key (F-02)
export const PairingKeyWire = z.object({ publicKey: bytes(1216) });

/** The device list (K-303): sessions of the account, the one asking marked */
export const DevicesWire = z.object({
  devices: z.array(
    z.object({
      id: z.string().min(1),
      name: z.string().nullable(),
      signedInAt: z.number(),
      lastSeenAt: z.number(),
      current: z.boolean(),
    }),
  ),
});
export type DeviceEntry = z.infer<typeof DevicesWire>["devices"][number];

/** An invitation made (K-304): the one-time token for the link; the server keeps only its hash */
export const InvitedWire = z.object({ token: z.string().min(1), expiresAt: z.number() });

/**
 * The company's open invitations (P-08), for its owners and admins: who each is for and until
 * when. Neither the token nor the secret: the link exists only where it was made.
 */
export const OpenInvitationsWire = z.object({
  invitations: z.array(
    z.object({
      id: bytes(16),
      label: z.string(),
      createdAt: z.number(),
      expiresAt: z.number(),
      /** Made by the account that asks */
      mine: z.boolean(),
    }),
  ),
});
export type OpenInvitation = z.infer<typeof OpenInvitationsWire>["invitations"][number];

/** Another device wrote the account state first: its counter, to merge and try again */
export const StaleWire = z.object({ error: z.literal("stale"), stateCounter: z.number().int() });

/** The root key wrapped to this account (K-304 part 3), for its client to open and check */
export const RootGrantWire = z.object({ rootGrant: bytes() });
