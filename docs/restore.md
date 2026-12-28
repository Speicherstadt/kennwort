---
title: "Restore a Kennwort backup"
description: >-
  Put the Kennwort database back from a backup, see what devices show afterwards and rehearse the
  restore before you need it.
---

# Restore a backup { #restore }

Put the database back from a backup, know what changes for your users and rehearse it before you need it.

## Restore the backup { #wiederherstellen }

Only with the server stopped. If you restored into a running server, all its further
writes would be silently lost; `restore` therefore refuses to do it (`"reason":"in-use"`).

```sh
# Docker Compose
docker compose stop kennwort
docker compose cp ./kennwort-2026-11-23.db kennwort:/data/backups/
docker compose run --rm kennwort restore /data/backups/kennwort-2026-11-23.db
docker compose up -d

# Podman Quadlet
systemctl stop kennwort-caddy kennwort
podman run --rm -v kennwort-data:/data -v "$PWD/kennwort-2026-11-23.db:/restore.db:ro,Z" \
  ghcr.io/speicherstadt/kennwort:<version> restore /restore.db   # the version from kennwort.container
systemctl start kennwort-caddy
```

`restore` accepts only an undamaged Kennwort backup that comes from this or an older version; the server migrates
an older one when it starts. The replaced database stays next to it as `kennwort.db.replaced-<time>` until you
delete it.

Restoring to a new server works the same way: create the volume, `restore`, start, with the same
`KENNWORT_AUTH_SECRET` and the same `KENNWORT_PUBLIC_URL` (passkeys are tied to the host).

??? note "If a restore is cut off, for example by a power cut"

    If a restore is cut off, for example by a power cut, the database can be missing afterwards. The server then
    does not start with an empty one, but exits with `a restore was cut off and the database is missing`.

    Run `restore` again with the same backup, or with the file the message names under `replaced` to go back to the
    database from before. A leftover `kennwort.db.restoring-…` can be deleted once the server runs. To begin with
    an empty database on purpose, move the `kennwort.db.replaced-…` and `kennwort.db.restoring-…` files elsewhere
    first.

    An older version did start with an empty database in this case. The way back is the same: stop
    the server and run `restore` with the `kennwort.db.replaced-…` file that holds your data; the empty database is
    set aside too.

### What is gone and what devices show { #was-danach-fehlt }

Whatever was written after the backup is then gone: new entries, changes, members.

To the devices, an older backup looks like a server that rolls back to an old state: a device that has already
checked a newer state of a vault's log or of its account state accepts no older one and does not show what it
concerns, instead of trusting it (E-07, E-13 in the [security design](sicherheitsdesign.md)).

The [audit log](audit-log.md#protokoll) too then reports to every account that had seen more of it that its end is
missing or was written anew. So tell the owners and admins when you restored which backup: only with that can they
tell the message from an attack and [accept the new state](audit-log.md#neuen-stand-annehmen), each for their own
account.

### Members, roles and keys signed after the backup { #mitglieder-nach-dem-backup }

A member whose name, role or keys were signed anew after the backup appears as **Not trustworthy** on every device
that has already seen that ([P-07](sicherheitsdesign.md#p-07-firmen-wurzelschlussel-und-zertifikate)), and a vault
whose log names them does not open there. An owner or admin whose account has not seen it yet can confirm the
member again for everyone by signing their name anew.

If all of them have seen it, one of them first signs in with a browser that does not know their account yet: it
starts with the account state from the backup. This works only as long as no other device of that account has
written its newer state to the server.

Signing the name confirms the role and the keys from the backup:

- Set the role again afterwards.
- Whoever had renewed their keys signs in with the recovery kit from before that and [renews
    them](passphrase.md#schlussel-erneuern) again, because the old keys count until then.

    Without that kit, a device that has not been online since the renewal still unlocks with the passphrase;
    otherwise only [company recovery](emergency-access.md#firmen-recovery) helps, if it is on, or a new invitation.

If the [company key](team.md#neuer-firmenschlussel) was replaced after the backup, as happens whenever an
owner or admin leaves or becomes an employee, devices that know the new one show no members and open no
vault.

### Passphrases and timing { #passphrasen-nach-dem-backup }

To lose as little as possible, always take the most recent backup, and make one before every update and
after changing names, roles or keys, the company key included.

If someone [changed their passphrase](passphrase.md#passphrase-andern) after the backup, the server knows only the
old one again: it rejects the new one, and the devices that know of the change no longer accept the old one. The
person unlocks with their passkey or through **Forgot your passphrase?** with the recovery kit and chooses a new
passphrase there.

If they set a new passphrase through **Forgot your passphrase?** after the backup, the same applies, but the server
then knows only the recovery kit from before.

## Rehearsing the restore { #die-wiederherstellung-proben }

A backup that has never been restored is a hope. Twice a year, on another
machine and without touching the real server:

1. Fetch a backup stored elsewhere and check it: `kennwort-server verify <file>`.
2. Restore it into an empty directory and start a server on it, with the real
   `KENNWORT_AUTH_SECRET` and reachable only locally. With a different address, signing in works
   with passphrase and Secret Key, not with a passkey:

    ```sh
    docker run --rm -v "$PWD/probe:/data" -v "$PWD/kennwort-20261211T030100Z.db:/restore.db:ro" \
      ghcr.io/speicherstadt/kennwort:<version> restore /restore.db
    docker run --rm -v "$PWD/probe:/data" -p 127.0.0.1:8100:8100 \
      -e KENNWORT_AUTH_SECRET -e KENNWORT_UPDATE_CHECK=false -e KENNWORT_PUSH=false \
      ghcr.io/speicherstadt/kennwort:<version>
    ```

    The directory `probe` and the backup file must belong to user 65532: only its owner may
    read the file (0600), and a file the server cannot read is reported as
    `damaged-backup`.

3. Sign in at `http://localhost:8100`, open a vault, read an entry.
4. Stop the container and delete `probe`. Note how long it took.

Both are tested in CI: one test makes a backup of a running server with Weber Haustechnik,
restores it into a fresh server and opens Jonas's account there the way the command line does, with
every check (`apps/cli/src/backup-restore.integration.test.ts`); the server tests check the
refusals (`apps/server/src/operations`).

