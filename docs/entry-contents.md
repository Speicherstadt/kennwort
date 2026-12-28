---
title: "Entry types, one-time codes and files"
description: >-
  The kinds of entries in Kennwort, custom fields, expiry dates with reminder, TOTP one-time codes and
  encrypted file attachments.
---

# Entry types, fields, one-time codes and files { #entry-contents }

Each entry has a kind with its own fields. You can add custom fields, an expiry date, one-time codes and files.

## Kinds of entries { #arten-von-eintragen }

Each kind comes with its own fields:

| Kind | Fields |
| --- | --- |
| Login | Username, Password, Website, One-time code |
| Note | Note (multi-line) |
| Wi-Fi | Network name, Password, Security |
| Card | Cardholder, Card number, Valid until, Security code, PIN |
| SSH key | Private key, Public key, Passphrase |
| API key | Key, Address |
| Identity | Name, Email, Phone, Address |

Kennwort shows secret fields – password, card number, security code, PIN, keys – as dots until you reveal them. In
the list, the first filled-in field that is not secret stands below the title, such as the username or the network
name.

A login shows the first letter of its title in front, every other kind its own icon; Kennwort loads no website
logos, because that would reveal where you have accounts.

Next to an address such as **Website**, **Open** opens the page in a new tab, but only addresses with `http` or
`https`; Kennwort opens an address without a scheme in front, such as `sparkasse.de`, with `https`. Everything else
stays text to copy, including an address with a user name before the `@` (`sparkasse.de@beispiel.de` leads to
`beispiel.de`).

### Custom fields { #eigene-felder }

With **Add field**, an entry gets further fields with a name of their own
and a kind: text, secret, address (URL), email, multi-line text or one-time code (TOTP). You remove
a custom field with the trash can next to it; Kennwort does not save a new field that you give
no name.

## Expiry date { #ablaufdatum }

Certificates, licenses, domains and logins with mandatory changes expire. For this, every kind of entry has
**Expires on** below its fields: when editing, you choose the day, and if you clear the
field again, the expiry date is gone. In the entry, the day is shown as a date.

### The reminder { #die-erinnerung }

30 days before, the entry appears under [To change](passwords.md#zum-andern) and in the
[security overview](sicherheit.md#was-die-seite-zeigt) under “Expiring soon”, with the note
“Expires in 12 days, on Dec 31, 2026.”; in the last 7 days and after that day, the badge
“change” in the list is red. The note stays until you enter a later day or clear the
field.

Your device counts the days by its own calendar, even if the app stays open past midnight. The date is a field of
the entry like any other: encrypted, unreadable for the server and included in the
[export](import-export.md#export).

The server therefore does not know when something expires, and sends neither push nor email for it; you see the
reminder when you open Kennwort. The [import](import-formats.md#formate) from Team Password Manager and KeePass
takes over the expiry date. “Valid until” on a card remains a separate field without a reminder.

## One-time codes (TOTP) { #einmalcodes-totp }

Many services ask for a second factor when you sign in: a six-digit code that changes every 30 seconds. Kennwort
generates these codes itself. During setup, the service shows a QR code and usually also a key to type in.

Next to the **One-time code** field of the login, **Scan QR code** opens two ways: **Use camera** (on the phone,
the camera on the back) or **Choose image**, such as a screenshot of the setup page; you can also simply paste an
image from the clipboard. The image stays on your device.

You can also enter the key or the `otpauth://` link yourself. If it does not fit, Kennwort says so right away.

### Using the code { #den-code-nutzen }

The entry then shows, instead of the key, the current code and how many seconds it is still valid. **Copy One-time
code** puts the code on the clipboard, never the key ([when Kennwort clears it
again](handy.md#zwischenablage-und-bildschirmschutz)). The key is a field of the entry like the password: encrypted
on your device, unreadable for the server.

Your device calculates the codes (RFC 6238, with SHA-1, SHA-256 or SHA-512, six to eight digits); all it needs for
this is a clock that is right.

Whoever may read an entry also sees its codes. If the password and the one-time code are in the same
entry, the second factor no longer protects against someone who opens Kennwort, but it does against anyone
who knows only the password.

## Files { #dateien }

An entry can hold files: the photo of a distribution board, a certificate, a list of ports. They are under
**Files** in the entry. **Add file** opens your device's file picker, on the phone with photos and camera too; on
the computer you can also drop files onto the entry.

Each may have up to 25 MiB, all files of the company together 1 GiB unless your [operator](verwaltung.md#grenzen)
set another limit.

Your device encrypts the file, uploads it whole and only then writes it into the entry. So an entry never names a
file that is not there. While it uploads, the entry shows how far it is; you can cancel until it is being saved in
the entry.

If the connection breaks, the file stays in the list with the reason, and trying again goes on where it stopped.
Locking Kennwort or closing the window ends an upload.

### Look at, download and delete { #dateien-ansehen }

- **Looking at a file** works for images (PNG, JPEG, WebP, GIF, shown as a still picture) and plain text, right in
    Kennwort.

    Everything else, PDF, SVG and HTML included, you can only download: showing them would mean letting a file
    someone else attached run its own content inside Kennwort. What a file is, Kennwort reads from its content, not
    from its name; if the two do not fit, it shows nothing.

- **Downloading** hands you the file only once your device has the whole of it and has checked it.

    If the server changed, swapped or shortened it, Kennwort says so and gives you nothing of it. Characters that
    hide a file's real ending are taken out of its name. A downloaded file lies unencrypted on your device; open it
    only if you trust whoever attached it.

- **Deleting** a file takes it out of the entry on all devices. The server deletes it for good 30 days later.

    Whoever has downloaded it keeps it. Until then the entry lists it under **Earlier files** with the date, and
    every member of the vault can still open it there.

- **Ticking off**: when someone leaves, the files they could read are marked [to change](passwords.md#zum-andern) like passwords. A
  contract cannot be changed: the check mark in the file's row says that it may stay as it is, for this file
  only.

### Who may do what { #dateien-rechte }

Whoever may edit the entry may attach and delete files; whoever may read it, also through a
[share](entry-sharing.md#einen-einzelnen-eintrag-teilen), can open them. The search finds an entry by its files' names, not by
what is in them.

Files need the connection to the server: they are not in the copy for reading
[without a connection](devices.md#ohne-verbindung). [Emergency access](emergency-access.md#notfallzugriff) shows which files an
entry has but cannot open them. The extension and the command line do not show files. A
[handover](handwerk.md) leaves files out and says so.

