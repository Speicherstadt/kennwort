---
title: "Server status and fail2ban security log"
description: >-
  Ask your Kennwort server for version, database size and last backup, and ban addresses that attack
  the sign-in with fail2ban.
---

# Operator status and security log { #monitoring }

For operators: ask the server for its status, and let fail2ban ban addresses that attack the sign-in.

## The operator status { #betreiber-auskunft }

`/health` only says whether the server answers. Whoever runs it can learn more: version, state of the schema, size
of the database, free space next to it, time of the last [backup](backup.md) and the number of companies.

For this, you set a token of its own made of at least 32 random characters (not the session secret), for example
with `openssl rand -base64 48`, and restart:

```sh
KENNWORT_OPERATOR_TOKEN=…
```

Then on the server:

```sh
docker compose exec kennwort /app/kennwort-server status    # Podman: podman exec kennwort …
```

```json
{
  "version": "1.2.3",
  "startedAt": "2026-12-11T08:00:00.000Z",
  "schema": { "applied": 33, "known": 33 },
  "database": { "bytes": 1437696, "freeBytes": 62741278720 },
  "lastBackupAt": "2026-12-10T03:00:00.000Z",
  "companies": 2,
  "attachments": { "bytes": 268435456 }
}
```

If `schema.applied` differs from `known`, the database does not match the server's version ([Updates](updates.md));
`lastBackupAt` is `null` as long as no backup has ever run. `attachments.bytes` is what the attached files of all
companies take, with padding and removed ones.

The command asks `GET /operator/status` on the server itself with the token as `Authorization: Bearer …`;
monitoring in the same container network can do the same.

??? note "Protections of the status path"

    - **No status without a token.** Without the setting the path does not exist (404); with a wrong or missing
        token it answers 401.

        Where a request claims to come from does not count: neither the peer's address nor `Host` or a `Forwarded`
        header.

    - **Not from outside.**

        The Caddyfile that comes with Kennwort does not pass `/operator` on, and the server answers no request that
        a proxy has forwarded (`Forwarded`, `X-Forwarded-*`, `X-Real-IP`, `Via`), not even with the token.

        `kennwort-server status` follows no redirect and does not even ask if a proxy is configured for the
        container (`HTTP_PROXY`, `ALL_PROXY`) that does not exempt `127.0.0.1` through `NO_PROXY` (if `NO_PROXY`
        and `no_proxy` are both set, in both). This way the token does not leave the server.

    - **No secrets, no names.** The answer contains only the fields above; the token is
      in no log.

    #

## Detecting attacks: security log and fail2ban { #sicherheits-log }

For every attempted attack on a sign-in, the server writes a log line of its own (JSON, level
`warn`, `"message":"security"`), separate from the request log:

| `event` | When |
| --- | --- |
| `sign-in-failed` | a sign-in with a wrong passphrase or wrong Recovery Key, also the wrong passphrase when deleting the account |
| `sign-in-locked` | the failed attempt that locks this origin at this account (five in 15 minutes); plus an entry in the audit log, at most one per account in 15 minutes |
| `sign-in-while-locked` | another attempt from a locked origin |
| `sign-in-other-address` | the right key, or a new account, but signed for the address in `signedFor` instead of the server's own in `expected`: either `KENNWORT_PUBLIC_URL` is not the address people open, or someone tried to pass on a sign-in from a foreign server at `signedFor` |
| `rate-limited` | an address has reached the limit of a sign-in route (answer 429), with `path` |

```json
{"time":"2026-12-11T09:14:03.512Z","level":"warn","message":"security","event":"sign-in-failed","address":"203.0.113.7","account":"3q2-7wAAAAAAAAAAAAAAAA"}
```

### What the lines contain { #was-in-den-zeilen-steht }

`address` is the address of the connection; behind a reverse proxy (`KENNWORT_BEHIND_PROXY=true`) it is the one the
proxy itself appended; what a stranger writes in `X-Forwarded-For` never gets into the log. That holds only as long
as nobody except the proxy can reach the server's port – as in `docker/compose.yaml` and the Quadlet units.

`account` is only there if the account exists; the server does not record what someone types as an account name.
Tokens, keys and passphrases are in no log. With `KENNWORT_LOG_ADDRESSES=false` the server leaves the address out
([Privacy](datenschutz.md#das-log-des-servers)); with `KENNWORT_LOG_LEVEL=error` the lines are missing altogether.

### Ban addresses with fail2ban { #fail2ban }

An example for [fail2ban](https://github.com/fail2ban/fail2ban) that bans an address for one hour after ten
failed attempts in ten minutes. The filter:

```ini
# /etc/fail2ban/filter.d/kennwort.conf
[Definition]
failregex = ^(?:\S+ \S+ )?\{"time":"[^"]*","level":"warn","message":"security","event":"sign-in-failed","address":"<ADDR>"
```

#### Why only failed sign-ins count { #nur-fehlversuche }

The beginning `^(?:\S+ \S+ )?` is part of it: the filter matches only a line that starts with the security line (in
the journal, host and unit come before it), never the same text in the middle of another line.

It deliberately counts only `sign-in-failed`: `sign-in-locked` always comes together with such a line, and the
others are also caused by uninvolved people, who would be locked out as well:

- `sign-in-while-locked` is also written by the person themselves on a new device without a session, if
  someone has locked the same address (for example in the same office network or /64).
- `sign-in-other-address` is written by everyone who opens the server under another address.
- `rate-limited` can be triggered by another website: it makes its visitors' browsers send requests to your server,
    and those come from the visitors' addresses.

    It cannot bring about a failed attempt this way; the sign-in accepts only JSON, and a browser does not send
    that to another site without asking first.

And the jail, here for Podman Quadlet or Docker with the log driver `journald`:

```ini
# /etc/fail2ban/jail.d/kennwort.conf
[kennwort]
enabled = true
filter = kennwort
backend = systemd
journalmatch = CONTAINER_NAME=kennwort
port = http,https
maxretry = 10
findtime = 10m
bantime = 1h
```

#### Adapt and test it { #fail2ban-anpassen }

Adapt it to your installation and check it with `fail2ban-regex` before you rely on it:

- First look in the log to see that `address` shows the client's address and not the proxy's;
  otherwise `KENNWORT_BEHIND_PROXY` is wrong, and fail2ban would ban the proxy.
- Packets to a container do not go through the chain `INPUT`. With Docker the ban belongs in
  `DOCKER-USER` (`chain = DOCKER-USER`), otherwise in the chain for forwarded packets.
- The `compose.yaml` that comes with Kennwort writes the logs with the driver `json-file`, not to the journal, and
    the container has a different name there (`docker ps`).

    For this, switch the driver of the service `kennwort` to `journald`, or let fail2ban read a file to which you
    write the container's log: one line of the server per line, without a prefix before it.

- If several people share an address, such as the office behind one router, their
  failed attempts add up: enter your own address under `ignoreip`.

