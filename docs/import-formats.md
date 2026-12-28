---
title: "Import formats: Bitwarden, KeePass and more"
description: >-
  Which export files of password managers, browsers and authenticator apps Kennwort reads, and what
  comes along from each of them.
---

# Import formats and password managers { #import-formats }

Which export files Kennwort reads and what comes along, vendor by vendor.

## Formats { #formate }

| From | File | What comes along |
| --- | --- | --- |
| Kennwort | encrypted export (`.json` or `.kennwort`) from “Export”, with its passphrase | everything as it was: all types and fields, history, tags, favorites, one-time codes, passkeys and, from a `.kennwort` file, attached files; the name of the vault becomes the folder (see [Export](import-export.md#export)) |
| Bitwarden / Vaultwarden | JSON (vault or organization), unencrypted or password protected with its export password | all types (login, note, card, identity, SSH key), custom fields, folders or collections, favorites, earlier passwords |
| Bitwarden | ZIP with attachments (`.zip (with attachments)`, own vault only), as downloaded | everything from `data.json` in it (see previous row) and [attached files](import-files.md#dateien-beim-import) |
| Bitwarden / Vaultwarden | CSV (vault or organization) | logins and notes, custom fields, several addresses, folders or collections, favorites |
| LastPass | CSV from the web vault | logins, secure notes, credit cards, addresses as an identity, other kinds of notes with their fields, folders and shared folders, favorites |
| 1Password | 1PUX (1Password 8) | all categories: logins, passwords, servers and databases as a login, cards, identities, Wi-Fi routers, API credentials, SSH keys, everything else as a note with its fields; sections as custom fields, one-time codes, several addresses, vaults as folders, tags, favorites, earlier passwords, archived entries, [attached files](import-files.md#dateien-beim-import) and documents; checkboxes from sign-in forms stay out |
| 1Password | CSV (1Password 8) | logins with one-time code, tags, favorites |
| KeePass / KeePassXC / Passbolt | KDBX 4, the database itself, with master password and optionally a key file | everything as with the KeePass 2 XML (next row) |
| KeePass / KeePassXC | KeePass 2 XML | groups as folders, protected fields as secret fields, one-time codes (KeePassXC and KeePass 2.47+; a second one of an entry becomes a field of its own), further addresses, tags, earlier passwords, the expiry date as [Expires on](entry-contents.md#ablaufdatum) (the day in UTC); the trash stays out. For attached files take the KDBX: KeePassXC leaves them out of the XML of a KDBX 4 database |
| KeePassXC | CSV | groups as folders, one-time codes; the trash stays out |
| KeePass 2 | CSV | logins with notes |
| Passbolt | CSV (KeePass layout) | folders, one-time codes |
| Dashlane | ZIP of the CSV export, as downloaded | everything from the CSV files in it (see next row); a CSV file of a type Kennwort does not know stays out |
| Dashlane | CSV (each file from the ZIP on its own) | credentials with one-time code and category, secure notes, cards and bank accounts, IDs and personal information |
| Proton Pass | ZIP export without PGP encryption, as downloaded | everything from `Proton Pass/data.json` in it (see next row) and [attached files](import-files.md#dateien-beim-import), if you included them in the export |
| Proton Pass | JSON (`data.json` from the ZIP) | all types (login, alias, card, note, identity, SSH key, Wi-Fi), custom fields and sections, vaults as folders, pinned items as favorites; the trash stays out |
| Keeper | CSV | folders and shared folders, custom fields, one-time code |
| NordPass | CSV | logins with several addresses and custom fields, cards, identities, notes, folders |
| Enpass | JSON | logins, cards, notes, identities, all fields, folders with subfolders, favorites; the trash stays out |
| Team Password Manager | CSV (all passwords or one project) | logins with access information, e-mail, notes, tags, the ten custom fields and the expiry date; projects as folders (see [Team Password Manager](#team-password-manager)) |
| Any manager with FIDO Credential Exchange | CXF as unencrypted JSON | all types (login, one-time code, note, card, Wi-Fi, SSH key, API key, address and name as an identity, IDs with their fields), custom fields, addresses, tags, favorites, collections as folders, passkeys with an ES256 key; attachments stay out (see [CXF](#fido-credential-exchange-cxf)) |
| Chrome, Edge, Brave, Opera | CSV | logins with note |
| Firefox | CSV | logins; the title is the address |
| Safari / Apple Passwords | CSV | logins with note and one-time code |
| Any spreadsheet | CSV | you map the columns: title, username, password, address, one-time code, notes, folder, tags |
| Google Authenticator | export QR codes (“Transfer accounts”), scanned or pasted as a link | one-time codes (TOTP) with issuer, account, algorithm and digits |
| Aegis | JSON, unencrypted | one-time codes (TOTP) with all settings, note, favorite, groups as folders |
| 2FAS | backup file (.2fas), without a password | one-time codes (TOTP) with all settings, groups as folders |

### Not included yet { #noch-nicht-dabei }

Not included yet and planned as parts of their own:

- **Proton Pass's PGP export**: Kennwort recognizes it and says that it is encrypted.
- **CXP**, the encrypted transfer between two managers on one device: Kennwort reads
  the CXF file you saved.
- **Microsoft Authenticator** has no export: its backup goes only to Microsoft's cloud and can only be restored in
    Microsoft Authenticator.

    Set up the one-time codes anew with the services – in the account's security settings, with the QR code the
    service then shows (see [Entries](eintraege.md)). If Microsoft offers an export, Kennwort will read it.

## Team Password Manager { #team-password-manager }

As an admin, you export all passwords in Team Password Manager under **Passwords → Export**, as an IT user those
you have access to; within a project, **Export** exports only its passwords. In Kennwort, choose “Team Password
Manager” and the downloaded file.

Kennwort reads the columns by their place, as [Team Password Manager's export
docs](https://teampasswordmanager.com/docs/export/) name them; the wording of the header row may differ by version
and language.

| Column in the export | In Kennwort |
| --- | --- |
| Project name | Folder, optionally a tag in the preview |
| Name | Title |
| Access information | Address if it has no spaces (link, host, IP address); otherwise a custom field “Access” (such as “Control panel in the hallway”) |
| Username | Username |
| E-mail | custom field “Email”; without a username it becomes the username |
| Password | Password |
| Notes | Notes |
| Tags | Tags (separated by commas) |
| Names of the custom fields | the names of custom fields 1 to 10, separated by commas |
| Custom field 1 to 10 | custom fields under their name (without a name “Custom 1” and so on), **secret** |
| Expiry date (mm-dd-yyyy) | [Expires on](entry-contents.md#ablaufdatum); a date Kennwort cannot read becomes the custom field “Expiry date”, as it is written |

### Secret fields and projects { #tpm-projekte }

The export does not say which custom fields were encrypted in Team Password Manager; that is why Kennwort keeps all
of them secret. An entry with only notes becomes a note. Projects do not become vaults of their own: all entries go
into the vault you choose in the preview.

If you want one vault per project, export the projects one by one and import each into its vault.

## FIDO Credential Exchange (CXF) { #fido-credential-exchange-cxf }

The FIDO Alliance's Credential Exchange Format is a common format with which password managers pass on credentials
including passkeys. It has been a Proposed Standard since 14 August 2025 (version 1.0, errata of 9 March 2026).
Kennwort reads a CXF file as unencrypted JSON that you saved in the other manager: choose “FIDO Credential
Exchange” and take the file.

Kennwort does not read the encrypted transfer between two apps (CXP).

| In the file | In Kennwort |
| --- | --- |
| Collection (`collections`), nested ones too | Folder, `Office/Banks`; an entry in two collections gets both |
| `basic-auth` | Login with username and password |
| `totp` | One-time code of the login; its account becomes the username if no login names one |
| `note` | Notes |
| `credit-card` | Card: cardholder, number, expiry (MM/YYYY), security code, PIN; card type and “valid from” as custom fields |
| `wifi` | Wi-Fi: SSID, password, security; “hidden” as a custom field |
| `ssh-key` | SSH key, the private key as PEM; type, comment and dates as custom fields |
| `api-key` | API key with endpoint and username |
| `address`, `person-name` | Identity with address, phone and name |
| `drivers-license`, `passport`, `identity-document` | Identity, each field as a custom field under its label |
| `custom-fields` | custom fields; concealed ones (`concealed-string`) stay secret |
| `generated-password` | custom, secret field |
| `scope.urls`, Android apps | Addresses; the app identifier as a custom field |
| `passkey` | a passkey entry of its own (see below) |
| `file`, `item-reference` | stay out |

### Passkeys { #cxf-passkeys }

A passkey arrives as an entry of the type “Passkey” with rpId, username, display name, user ID, credential ID and
private key, with the title, favorite, tags and folders of its entry; the counter starts at 0, as CXF requires.
Kennwort signs in only with ES256 (P-256, [F-12](sicherheitsdesign.md#f-12-passkey-schlussel-v1)).

That is why it takes over a passkey only if its key is a P-256 key in PKCS#8 format, the scalar is in the valid
range and a public key supplied with it is exactly the one the scalar yields.

It leaves out a passkey with an Ed25519, P-384 or RSA key or with a missing rpId, credential ID or user ID, and
also one whose rpId is not a plain hostname (with scheme, port, path or username), because the extension compares
it exactly with the hostname of the page; Kennwort writes capital letters in lower case.

The preview says how many passkeys are left out. Sign in there with the password and create a new passkey. It
likewise counts one-time codes that Kennwort cannot compute.

A file with a major version newer than 1 ends with a message; Kennwort skips fields and types it
does not know, as the specification requires. Like the file, the private key of a passkey also
stays on the device until it is in the encrypted entry.

## Authenticator apps { #authenticator-apps }

You take your one-time codes with you from Google Authenticator, Aegis and 2FAS. Every account becomes a login: the
title is the service (the issuer), the username is the account, and the one-time code is stored as an otpauth link
in the field “One-time code” – with key, algorithm (SHA-1, SHA-256 or SHA-512), six to eight digits and period.

Notes and favorites from Aegis come along, groups become folders and optionally tags.

- **Google Authenticator**: In the app, choose “Transfer accounts” → “Export accounts”. The app shows a QR code, or
    with many accounts several in a row.

    Under **Import** you scan each of them with the camera or choose a screenshot; Kennwort keeps count (“1 of 2 QR
    codes read”). Instead of scanning, you can also paste the links (`otpauth-migration://offline?data=…`), one per
    line.

    If a QR code of an export is missing, Kennwort says so and imports nothing; the same QR code twice counts once,
    and two exports at once work too.

    **Delete the screenshots afterwards:** whoever has them has your one-time codes.

- **Aegis**: “Settings” → “Import & Export” → “Export”, format “Aegis (.JSON)”,
  “Encrypt the vault” off.
- **2FAS**: “Settings” → “2FAS Backup” → “Export to file”, without a password.

An encrypted export from Aegis or a 2FAS backup with a password ends with “This file is encrypted”. Kennwort
computes time-based one-time codes (TOTP).

It does not take over codes of another kind – HOTP with a counter, Steam, mOTP, Yandex – and codes with settings
outside these limits; the preview says how many there are, so that you can set them up anew with the service.

??? note "How Kennwort reads Google’s QR codes"

    Kennwort reads the content of Google's QR codes itself, without a further library: it is a
    Protocol Buffers record (`MigrationPayload`, as documented by Aegis) that a small reader
    decodes in one pass without recursion, checking every length. Like the export file,
    the QR codes and links stay on the device too.

## Matching codes to the right login { #codes-dem-passenden-login-zuordnen }

If you already have a login for a service in Kennwort, the one-time code usually belongs there and not in a second
login.

So for every code from Google Authenticator, Aegis or 2FAS – that is, a login with a one-time code but without
password and address – the preview looks for the logins in the chosen vault with the same service and the same
username:

- **Same service**: The title is the same, ignoring upper and lower case, spaces, punctuation and special
    characters (“Großhandel-Portal” like “GROSSHANDEL PORTAL”); or an address of the login has the code's issuer as
    its host – as the host (`datev.de` for the issuer `datev.de`) or as the name before the ending (`www.datev.de`
    for “DATEV”).

    `www.`, a port and a dot at the end do not count, and Kennwort compares international domains in both
    spellings.

- **Same username**: exactly the same, an e-mail address ignoring upper and lower case. A
  code without an account matches no login.

### What the preview offers { #was-die-vorschau-anbietet }

What happens then depends on what the preview finds:

| Found | Preview | Default |
| --- | --- | --- |
| no login | a login of its own as before | login of its own |
| one login without a one-time code | “Add to “Title” (username)” or “Create a login of its own” | add |
| several logins | each as “Add to “Title” (username)” and “Create a login of its own” | login of its own – which login is up to you |
| one login with another one-time code | “other code”: Kennwort does not overwrite it | login of its own |
| one login with exactly this code | “duplicate”: it is skipped | skipped |

A code is the same if key, algorithm, digits and period are the same, even if
one is stored as an otpauth link and the other as a bare key. The import never replaces an existing
one-time code; if you want to swap it, you change the login by hand afterwards.

If you add the code, it goes into the login's “One-time code” field – Kennwort fills an empty field, otherwise the
field is added.

This is a new version of the login, encrypted and signed like a change by hand and in the same batch as the new
entries; offline or as long as a key change is due, the import writes nothing here either.

Kennwort builds the new version only when writing, from the login as it is then: if it has a different code by now,
it stays as it is, and the code counts as not saved. If two codes in the file are meant for the same login, only
the first goes in; the second gets a login of its own.

The preview never shows a key, and it says how many codes go into existing logins.

