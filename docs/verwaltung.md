---
title: "Administration for owners and admins"
description: >-
  What owners and admins manage in Kennwort: members and roles, company policies, vaults, tracing and
  the limits of the server.
---

# Administration { #verwaltung }

As an owner or admin you find here what there is to manage and where to do it.
Every change to memberships is signed by a device; the server only stores it and cannot
give anyone access in secret.

## Members and roles { #mitglieder-und-rollen }

| Task | Who | Where |
| --- | --- | --- |
| Invite and confirm someone | Owner, Admin | [Invite members](team.md#mitglieder-einladen) |
| Change a role (Owner, Admin, Employee) | Owner | [Roles](team.md#rollen) |
| Remove someone from the company | Owner, Admin | [Leaving the company](team.md#austritt-aus-der-firma) |
| Create a new company key | Owner, Admin | [New company key](team.md#neuer-firmenschlussel) |
| Let new people join through the identity provider | Owner, Admin | [Single sign-on](anmeldedienst.md#neue-personen-aufnehmen) |

## Company policies { #firmen-richtlinien }

Under **Team → Members → Company policies** an owner sets what applies to everyone:
the time until automatic locking ([Lock automatically](devices.md#automatisch-sperren)) and
company recovery ([Company recovery](emergency-access.md#firmen-recovery)). The
policies are signed with the company key; the server cannot change them.

## Vaults { #tresore }

Vaults organize the logins. Whoever manages a vault gives people access directly – also
several at once or for a limited time –, answers access requests and takes people out again;
after that, Kennwort changes the vault key and puts everything the person could read under
“To change”. More under [Vaults](tresore.md) and [Team](team.md).

## Tracing and checking { #nachvollziehen-und-prufen }

- **Audit log**: who did what and when, as a hash chain that cannot be changed in places, to be
  read under [Audit log](audit-log.md#protokoll);
  exports, one-time links and recoveries are in it, as is the lock of an origin after
  a series of wrong sign-ins (`sign-in-locked`, at most one entry per account in 15 minutes).
- **New device**: When a device signs in that an account did not know yet, the person gets
  a [notification](mitteilungen.md) with a link to their device list.
- **Security overview and monthly report**: weak, reused and leaked
  passwords, for owners and admins every month as a report ([Security overview](sicherheit.md)).
- **Export**: Owners and admins export vaults encrypted, as a KeePass file or CSV
  ([Import and export](import-export.md)).

## Limits { #grenzen }

The server does not accept and store unlimited amounts. This way a single account, or whoever stole a
session, can fill neither the memory nor the disk for all companies on the server.

### Fixed limits { #feste-grenzen }

- **Requests**: at most 2 MiB per request, on every route and also without signing in. The
  server rejects more with `413`; with `docker/Caddyfile`, Caddy already does not pass more on.
- **Entries**: at most 1 MiB per version of an entry, measured by the request as it is
  transmitted; the encrypted content itself may thus have around 780 KB. Attached files do not count
  here, they have limits of their own.
- **Uploads of files**: at most 20 per account that no entry names yet; whatever no entry names within
  24 hours of its announcement is deleted.
- **Audit events** that an account signs itself (export, recovery, key change,
  emergency access): at most 1,000 per account in 24 hours.
- **Renewing keys**: Whoever renews their account keys ([Renew keys](passphrase.md#schlussel-erneuern)) sends
  all their vault keys in one request, one per vault and key change. Around
  1,200 of them fit in 2 MiB.
- **Reading the audit log**: `GET /api/audit` answers in pages of at most 500 events; `next` gives the sequence
    number for `?from=`, `null` after the last page.

    To go backwards from the newest, use `?before=end`, then `?before=` and the number from `previous`.

- **Signing in**: The server deletes expired sign-in requests, and failed attempts that no longer count toward the
  lock, when it starts and every hour after that.

### Adjustable limits { #einstellbare-grenzen }

Adjustable per server, as an environment variable ([Installation](installation.md#einstellungen)):

| Limit | Setting | Default |
| --- | --- | --- |
| Vaults per company | `KENNWORT_LIMIT_VAULTS` | 1,000 |
| Vaults created by one account | `KENNWORT_LIMIT_VAULTS_PER_ACCOUNT` | 200 |
| Versions per entry | `KENNWORT_LIMIT_VERSIONS` | 1,000 |
| Storage for entries per company, in MiB | `KENNWORT_LIMIT_STORAGE_MB` | 1,024 |
| Size of one attached file, in MiB | `KENNWORT_LIMIT_ATTACHMENT_MB` | 25 |
| Storage for attached files per company, in MiB | `KENNWORT_LIMIT_ATTACHMENT_STORAGE_MB` | 1,024 |

Every limit is a whole number from 1 up. Storage counts the encrypted data and signatures of all
versions of all entries of the company. The personal vault of each member counts toward the vaults.

### Storage for attached files { #speicher-fur-dateien }

[Files attached to entries](entry-contents.md#dateien) count apart from the entries, with their padded length (at
most 6.25 % more than the file, at least 4 KiB), from the moment an upload is announced.

Uploads that no entry names yet can reserve at most a quarter of this storage per account, but always one file of
the largest size, and at most 20 at a time; a cancelled upload gives its room back at once, one that broke off
after 24 hours.

A file removed from an entry counts until the server deletes it 30 days later. If someone saves the entry in the
meantime with an older app that does not know files yet, the file stays until an up-to-date app saves the entry
again, and then for another 30 days. Deleting the entry permanently deletes its files at once.

The apps attach at most 25 MiB, even if you set the limit higher.

The database file does not shrink when files or entries are deleted: SQLite uses the free space again for new
data. A backup does not contain the free space. Plan the disk for it: the limit times the number of
companies, the same again for each backup kept, and beside the database for up to three copies from
[updates](updates.md).

### When a limit is reached { #wenn-eine-grenze-erreicht-ist }

When a limit is reached, the server refuses, and the app says which one it is: when saving an entry (too large, too
many versions, storage full) and when creating a vault. A refused change is not saved, and nothing goes out later
by itself: save it again once there is room.

The server never deletes a version on its own: room is only made when entries are deleted permanently (then earlier
versions are dropped, even above a full limit) or when you raise the limit and restart the server. An entry that
has reached its maximum number of versions can no longer be changed; create it anew then.

### Key changes may exceed limits { #schlusselwechsel-und-grenzen }

The key change is an exception: when someone leaves a vault, Kennwort rewrites every entry under the new key
([Team](team.md)). The server accepts this one new version per entry even above the version and storage limits and
counts it, until the company takes up twice its storage limit.

Security comes first here: no entry stays readable with the old key because of a full limit. The ceiling is needed
because a key can be changed any number of times; above it the app says “Your company's storage on the server is
full.”, and the entry stays readable with the old key until you raise the limit.

Storage applies to the company as a whole: a single member with write permission, or whoever
stole their session, can use it up. After that, nobody in the company can save any more until
entries are deleted permanently or you raise the limit.

## Running the server { #den-server-betreiben }

[Installation](installation.md), [Backups](backup.md), [Updates](updates.md) and [Operator status and security log](monitoring.md) describe how to run it. When a new release is out, owners and admins get a notification in the app.
If you have to hand out or delete data about a person, see
[Privacy](datenschutz.md).

The server runs as **one process with one database**: the devices' live connections and the counters of the sign-in
limits are in its memory. Two servers on the same database or several instances behind a load balancer are not
intended.

On `docker stop`, `systemctl stop` and Ctrl+C (SIGTERM, SIGINT) it exits at once and cleanly: it closes the open
connections and writes everything back to the database file.
