---
title: "Documentation: self-hosted password manager"
description: >-
  All guides for Kennwort by task: install and back up the server, manage your team, use the apps and
  extension, and check the security.
---

# Kennwort documentation { #kennwort-alle-funktionen-im-detail }

Everything about the self-hosted, end-to-end encrypted password manager for small businesses, by task. New here? [Install Kennwort](installation.md) or <a href="/demo/">try the demo</a>.

!!! warning "Beta: for trying out, not yet externally audited"
    Kennwort still lacks an external audit. The Android app is an alpha without a release and has not been tried on any device yet; the code for iOS is ready, but there is no iOS app yet.

    Please do not rely on it for real passwords yet; if you already do, keep a second copy.

## Set up and operate { #installation }

<div class="grid cards" markdown>

- **[Install](installation.md)**

    ---

    One container with Caddy in front for TLS, with Docker Compose or Podman Quadlet.

    [Updates](updates.md) · [Single sign-on](anmeldedienst.md)

- **[Back up and monitor](backup.md)**

    ---

    Automatic backups, restore, and alerts for attacks on the sign-in.

    [Restore](restore.md) · [Status and security log](monitoring.md)

- **[Manage the team](team.md)**

    ---

    Invite people, assign roles, take people out again.

    [Administration](verwaltung.md) · [Audit log](audit-log.md)

</div>

## Use Kennwort every day { #was-kennwort-kann }

<div class="grid cards" markdown>

- **[Account and devices](konto.md)**

    ---

    Create a company or accept an invitation, unlock, connect devices.

    [Devices and locking](devices.md) · [Passphrase and recovery](passphrase.md) · [Emergency access](emergency-access.md)

- **[Vaults and entries](eintraege.md)**

    ---

    Logins, notes, Wi-Fi, cards, keys, one-time codes, passkeys and files.

    [Vaults](tresore.md) · [Entry types](entry-contents.md) · [Share and restore](entry-sharing.md) · [Fix passwords](passwords.md)

- **[Browser extension](extension.md)**

    ---

    Fill in on a click, save new logins, get warned about phishing.

    [Saving and passkeys](extension-saving.md) · [Stored data](extension-security.md)

- **[Phone and command line](handy.md)**

    ---

    The web app on your phone, the Android app (no release yet), `kennwort` in the terminal.

    [Command line](cli.md) · [Secrets for programs](cli-run.md)

- **[Move in and out](import-export.md)**

    ---

    Import from other password managers, export a vault.

    [Formats](import-formats.md) · [KeePass and Bitwarden](import-files.md)

- **[Send and watch](einmal-links.md)**

    ---

    One-time links for outsiders, security overview, notifications.

    [Security overview](sicherheit.md) · [Notifications](mitteilungen.md) · [Trades and IT providers](handwerk.md)

</div>

## Check the security { #was-kennwort-verspricht }

Kennwort is built for the case that the server itself is attacked. This holds as long as your device runs genuine Kennwort code; the web app itself comes from the server ([Limits](kryptografie.md#grenzen)).

- **The server cannot read your entries.** Encryption happens on your device, with XChaCha20-Poly1305, X25519 and ML-KEM-768 against future quantum computers, Ed25519 and Argon2id.
- **Keys stay with you.** The passphrase and keys never leave the device. What the server can read is listed under [Privacy](datenschutz.md).
- **Nobody gets access in secret.** Every membership is signed, and every encrypted content is bound to its entry, vault and version; your device checks both.
- **Attacks run as tests.** All 27 attacks of a catalog based on the ETH study of password managers with a malicious server run as tests.
- **Updates only when signed.** The installed web app accepts only signed updates. A malicious server can still replace the service worker that checks them ([Limits](kryptografie.md#grenzen)).
- **Filling in only after a click**, only on the exact host and never into third-party iframes.
- **Open and verifiable.** Source code under AGPL-3.0, reproducible builds, a handful of dependencies in the client.

<div class="grid cards" markdown>

- **[Security design](sicherheitsdesign.md)**

    ---

    Threat model, key hierarchy, every format and protocol.

    [Cryptography](kryptografie.md) · [For auditors](pruefung.md) · [Privacy](datenschutz.md)

- **[Develop](entwicklung.md)**

    ---

    Layout, code style and how to contribute.

    [Contributing](mitwirken.md) · [Extension](extension-development.md) · [Phone app](handy-development.md) · [Load test](lasttest.md)

</div>

## Find your way around { #rundgang }

On a computer, the web app shows the list and the entry side by side. Choose a vault in the sidebar (your personal
one first, then the shared ones with the number of people in each) or, in narrower windows, above the list. On a
phone you see one screen at a time with the tab bar at the bottom.

The five navigation items are Entries, Generator, One-time links, Team (members and vaults on a page of their own)
and Settings. The bell opens notifications. On a computer, **Lock** (Ctrl+L) and your account are at the bottom
edge, on the phone the lock is at the top right ([Phone and app](handy.md)).

The extension opens a popup with the matches for the page and places a menu under login fields. The quickest way to
see it is in the <a href="/demo/">demo</a>.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/screenshots/entry-desktop-dark.webp">
  <img src="assets/screenshots/entry-desktop-light.webp" alt="Weber Haustechnik in Kennwort: list of entries, next to it the entry Sparkasse" width="800">
</picture>

??? tip "About the demo"
    The [demo](https://kennwort.app/demo/) shows the web app with the example company “Weber Haustechnik” (Jonas,
    Anna, Sandra, Max, Tim and Lea). It runs entirely in your browser: a stand-in for the server keeps the
    encrypted data only in the tab's memory, a reload starts everything from scratch, and the page may not reach
    any server (CSP `connect-src 'none'`).

    The encryption is the same as in the real app, including Argon2id with the fixed parameters; that is why
    unlocking takes a second or two. The passphrase is shown at the top of the page and is weak on purpose.

    Only Jonas can unlock; Anna, Sandra, Max and Tim are confirmed members, Lea is waiting for confirmation, and
    nobody knows their passphrases. Do not enter any real passwords there.

## Questions { #fragen }

Cost, migration, a forgotten passphrase: the answers are in the [FAQ](faq.md).
