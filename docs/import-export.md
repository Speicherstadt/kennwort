---
title: "Import passwords and export a vault"
description: >-
  Move from Bitwarden, 1Password, LastPass or KeePass to Kennwort on your device, and export vaults
  as encrypted file, KDBX or CSV (not encrypted).
---

# Import and export { #import-und-export }

Here you bring your logins into Kennwort and take them out again: logins, notes, cards, identities, Wi-Fi
and SSH keys, plus one-time codes, several addresses, custom fields, folders, favorites and, where
the file has them, earlier passwords.

Kennwort reads the export file on your device only. It is never uploaded; as always, the server gets
only the entries already encrypted.

## How to import { #so-importierst-du }

Under **Settings → Import**:

1. **Choose the vendor**: every manager, browser and authenticator app from the [formats table](import-formats.md#formate), or “Other spreadsheet (CSV)”; the most common ones come first. Kennwort shows where to find the export there.
2. **Choose the file**: Kennwort reads it on the device; a vendor's ZIP (1Password's 1PUX, Dashlane, Proton Pass) you choose as it is, without unzipping it.
3. **Map the columns** (only for “Other spreadsheet”): choose the column for title, username, password, address, one-time code, notes, folder and tags.
4. **Preview**: check the entries, choose the vault and whether the other manager's folders become tags.
5. **Import**: Kennwort encrypts and signs every entry like one created by hand and writes them in batches, showing progress.
6. **Afterwards**: delete the export file, from Downloads and the trash too. It holds every password in plaintext.

## Choose the vendor and file { #vendor-und-datei }

- **Several exports**: **Format of the export file** starts with the one that brings the most along, and you can choose another.
- **KeePass database** (`.kdbx`): you open it with its master password and, if it has one, its key file ([KeePass databases](import-files.md#keepass-datenbanken-kdbx)).
- **Bitwarden export with a password**: Kennwort asks for its export password ([Bitwarden's encrypted export](import-files.md#bitwardens-verschlusselter-export)).
- **The file does not fit**: Kennwort says why, for example “This file is encrypted – export it unencrypted” or that it belongs to another vendor.
- **Google Authenticator**: there is no file but QR codes ([Authenticator apps](import-formats.md#authenticator-apps)).
- **Other spreadsheet**: it needs a header row and commas between the columns; Kennwort suggests a mapping from the column names.

## The preview { #vorschau }

The preview shows how many entries of which type are in the file, and every entry with title, username and address. It never shows passwords and other secret fields. You can choose only vaults you may write in right now.

- **Duplicate**: an entry that already exists in the chosen vault or appears further up in the file. It is skipped unless you tick “Import anyway”.
- **Weak**: a password by the same rule as under “To change” ([Passwords](passwords.md#zum-andern)).
- **One-time codes from an authenticator app**: the preview suggests the matching login, “Add to “DATEV” (jonas@…)”, or a login of its own ([Matching codes to the right login](import-formats.md#codes-dem-passenden-login-zuordnen)).

??? note "When exactly is it a duplicate?"
    Same type, same title and the same values in all fields, passwords and one-time codes included. For title, username and address, upper and lower case, a missing `https://` and a `/` at the end do not matter; in passwords every letter counts. Two cards with the same name but different numbers are both imported.

## If the import stops { #wenn-der-import-abbricht }

Offline, or as long as a key change is due in the vault, the import writes nothing. If it stops, it says how many entries are already saved; Kennwort does not send what did not arrive later on its own either.

**See the entries** opens the vault you imported into. You find weak passwords through the link right there under “To change”.

The plaintext of the file stays in memory only as long as mapping and preview need it:
after the import, or when you leave the page, it is gone, and Kennwort overwrites the bytes it read
with zeros.

## What becomes of an entry { #was-aus-einem-eintrag-wird }

- **Fields**: Username, password, address and one-time code end up in the fields of the type, a card number in
    “Card number”, an SSH key in “Private key”.

    What the type does not know becomes a custom field with the name from the file; what the other manager kept
    secret stays secret. A second and third address become further address fields.

- **Notes** go into a multi-line field at the end. A login that consists only of a note
  becomes a note.
- **Title**: If it is missing (Firefox), Kennwort takes the address of the website, otherwise the username.
- **Folders and collections** are remembered by the import for every entry, with `/` between the levels; in the
    preview they optionally become tags (`Tech/Remote maintenance`).

    All entries of a file go into one vault; the import does not create new vaults from folders.

- **Tags** and **favorites** are kept, earlier passwords go into the history of the
  entry, the ten most recent per field.
- Kennwort leaves out empty fields, and line breaks from Windows files are made uniform.

## Export { #export }

Under **Settings → Export** you take one vault, or all vaults your device
opens, out of Kennwort – as a backup, for a move or for an auditor.

### Rules of an export { #regeln-beim-export }

- **Who**: only owners and admins of the company. Members do not see the item; whoever opens the page
  anyway reads that only owners and admins may export.
- **Audit log first**: Before a single entry goes into a file, your device signs an event `export` with scope and
    format into the [audit log](audit-log.md#protokoll), and the server has to accept it; it accepts it only from
    owners and admins.

    Without an entry – for example offline – there is no export. So every export is in the audit log with who, what
    and when.

- **Only what is complete**: As long as a chosen vault is not fully loaded, the page names it and the export waits.

    If a vault does not load at all, export the others one by one. What your device loaded but could not read,
    single entries or a whole vault, is missing from the file: the page says so before the export and again after
    it, with the vault and the number of entries.

    It also says how many entries are in the file only in an older version, because your device could not read the
    newest one.

- **On the device only**: The file is made in the browser and goes straight to the download; Kennwort revokes the
    address of the file right after the click and overwrites the bytes with zeros.

    Nothing goes to the server except the audit event, neither an entry nor the passphrase.

- **Passphrase**: The Kennwort export and the KDBX file are protected by a passphrase of at least 12 characters,
    which you enter twice.

    Kennwort does not remember it; the fields are empty as soon as you choose “Export”. Without it nobody opens the
    file, not even Kennwort.

### Export formats { #formate-des-exports }

| Format | For | What is in it | Protection |
| --- | --- | --- | --- |
| Kennwort export (encrypted, recommended) | Kennwort itself, as a backup or for another installation | every entry outside the trash, as it is stored, and [attached files](#dateien-im-export) if you like: all types and fields, history, tags, favorites, one-time codes and passkeys; for each vault its name | Argon2id and XChaCha20-Poly1305 ([F-13](sicherheitsdesign.md#f-13-verschlusselter-export-v1), with files [F-18](sicherheitsdesign.md#f-18-verschlusselter-export-mit-dateien-v1)) |
| KeePass (KDBX 4) | KeePass 2, KeePassXC and anything that reads KDBX | one group per vault; title, username, password, address, notes, one-time code (`otp`), further addresses (`KP2A_URL`), every other field under its name, secret fields protected, tags, earlier passwords, the expiry date as the entry's expiry (start of the day in UTC) and [attached files](#dateien-im-export) if you like | Argon2id (64 MiB, 3 passes) and ChaCha20 |
| CSV in Bitwarden's format | other password managers (Bitwarden, Vaultwarden, Proton Pass and all that read Bitwarden's CSV) | columns `folder,favorite,type,name,notes,fields,reprompt,login_uri,login_username,login_password,login_totp`; the folder is the vault, custom fields and the expiry date are in `fields` as `Name: Value` | **none** |

### CSV is not encrypted { #csv-ist-unverschlusselt }

**The CSV file is not encrypted.** Anyone who opens it sees all passwords, one-time codes and notes; that is why
Kennwort warns clearly and wants it confirmed. Load it into the other manager right away and delete it afterwards,
from Downloads and the trash too.

Do not open it in a spreadsheet: Kennwort writes every value as it is, including a password that starts with `=`,
so that it stays the same in the move – a spreadsheet could read something like that as a formula.

#### Attached files { #dateien-im-export }

The Kennwort export and KDBX take [attached files](entry-contents.md#dateien) along unless you switch that off; the
page says how many there are and how large. A Kennwort export is then called `.kennwort` instead of `.json`.

Kennwort loads every file from the server for it, so keep the page open; if you cancel, leave the page or the app
locks, no file is written. The automatic lock counts the time without input as ever, and the page says how long
that is: with many files, touch the app now and then.

A file that is missing on the server or damaged is named at the end, and everything else is in the export. Files
you already removed from an entry do not come along.

One Kennwort export takes up to 1 GiB and 10,000 files. A KDBX file takes up to 48 MiB of files, since KeePass's
database is written and opened in one piece in memory. If there is more, export vault by vault, or without files.

**CSV carries no files**, and KDBX none of entries with a passkey, which it does not hold at all; the page says how
many stay behind. For a complete backup of the company take the [server backup](backup.md).

### What gets lost { #was-verloren-geht }

What CSV and KDBX do not know is lost on the way or changes its form: neither knows types, so a card or an SSH key
becomes a login with custom fields.

Bitwarden's CSV knows only logins and notes, and custom fields only on one line; a field over several lines (a
private key) or with `: ` in its value therefore goes into the notes with its name. KDBX has no favorites and a
history only for the password. Only the Kennwort export carries passkeys.

So for a move to another Kennwort installation, always take that one.

### Importing again { #wieder-importieren }

The Kennwort export is a format like any other under **Import**: choose “Kennwort export”, the file and its
passphrase. Every entry comes back as it was, with all fields, history, tags and favorites; the name of its vault
becomes its folder and optionally a tag.

The export does not take along “To change” marks after someone left; they name people of the old company. A wrong
passphrase ends with “The passphrase does not match this export”, an export from a newer version of Kennwort with
the note to update Kennwort.

Kennwort also reads KDBX and CSV back in, through “KeePass / KeePassXC” and “Bitwarden” with the format “Bitwarden
(CSV)”.

### Files and imports that stop { #dateien-wieder-importieren }

Files from a `.kennwort` export are encrypted anew and uploaded while you keep the page open. If the company's
storage is full, a file is too large for this server or damaged, the entry arrives without it and the page names
it.

If you cancel or the app locks, what is imported so far stays, and the page says how much that is. Import the same
file again for the rest: Kennwort marks and skips what is already there.

An entry with more than ten files may have been saved with the first of them only; delete it before you import
again, or it is skipped as well.

??? note "What the encrypted file looks like"

    The file of the encrypted export without files is one line of JSON that says what it is and otherwise reveals
    nothing in plaintext:

    ```json
    {"kennwort":"export","version":1,"data":"AW0Jv4yYw8HECDKOAwbr…"}
    ```

    `data` is the ciphertext according to [F-13](sicherheitsdesign.md#f-13-verschlusselter-export-v1) in
    Base64url. As with the import, Kennwort checks version and length before it computes the key
    derivation; a damaged or foreign file ends with a message, never with a crash – the
    fuzzing also checks this reader with random and randomly changed files.

    Kennwort writes the KDBX file following the structure that KeePassXC reads (`Kdbx4Writer.cpp`), with
    the same building blocks from `@noble` as the reader; every export is tested with Kennwort's own
    reader and, where installed, with `keepassxc-cli`.

