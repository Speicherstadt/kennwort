---
title: "Import files, KeePass and Bitwarden"
description: >-
  How attached files, KeePass databases and encrypted Bitwarden exports are imported, with limits and
  checks against broken files.
---

# Attached files, KeePass and Bitwarden imports { #import-files }

How Kennwort imports files, KeePass databases and Bitwarden’s encrypted export, and what it does with broken files.

## Broken files { #kaputte-dateien }

A file that does not fit stops the import with a clear message: not text (not UTF-8), a quote without an end, not
valid JSON or XML, columns other than those of the chosen vendor, an encrypted export, missing QR codes of an
export, a ZIP that is damaged, packed in a form Kennwort does not read, or larger than any export, or a KeePass
database that the password or key file does not match, that is damaged or too old or whose key derivation exceeds
the limits, or a Bitwarden export that is account restricted, that the export password does not match or that was
changed.

There are no crashes or hangs: the readers work in one pass without recursion, reject XML with a document type so
that no entity can grow, and are tested with random and randomly damaged files.

## Attached files { #dateien-beim-import }

Files come along from KeePass (KDBX), 1Password (1PUX), Bitwarden (ZIP), Proton Pass (ZIP) and Kennwort's own
export; CSV and every other format bring none. The preview says how many there are and how large. Kennwort encrypts one
file after the other on the device and uploads it, then saves its entry; keep the page open meanwhile.

An entry arrives even if a file of it cannot. At the end the page names every missing file and the reason: larger
than 25 MiB, damaged, no room left in the company's storage, not in the export, or beyond the 10,000 files and 1
GiB one import takes.

An entry you skip as a duplicate takes its files with it.

- **Bitwarden** puts files into folders named after the entry, not after its ID.

    If two entries share a name and only one has files, the export does not say which; the same goes for a second
    “Bank” next to an entry called “Bank_1”. Kennwort does not guess: it lists all files of such entries, and you
    attach them yourself.

    If your company forbids item types in Bitwarden (cards, for example), the export leaves those items out but
    still holds their files. A file of a forbidden item can then end up in an entry of the same name, so check the
    files of such entries after the import.

- **1Password** and **Proton Pass**: a file in the ZIP that no entry names is listed the same way, and so are two
  files under one 1Password ID.
- **KeePass**: files only an earlier version of an entry had stay out, like the rest of that version except its password.
- **KeePass XML** brings files if they are in it. KeePassXC writes only their names there for a KDBX 4 database; Kennwort
  then names them as missing.
- A KDBX file is in memory as a whole, so all its files together are limited by the 64 MiB of the database. The ZIP
  formats are read from the disk piece by piece.

## ZIP files { #zip-dateien }

??? note "What Kennwort refuses in a ZIP"

    Kennwort unpacks the ZIP files itself, with the browser's `DecompressionStream` and without a
    further library, following PKWARE's specification (APPNOTE.TXT). It unpacks only the files that
    the vendor needs, and an attached file only when it is its turn. Kennwort trusts no number in the ZIP:

    - **Not read** are ZIP64, ZIPs split across several disks and encrypted ZIPs, as well as
      compression methods other than “stored” and “Deflate”; no vendor packs its export that way.
    - **Zip bombs** end before anything is unpacked: at most 10,000 files in the ZIP, at most
      64 MiB unpacked for all the files read together (25 MiB for an attached file), the list of files at
      most 16 MiB, and packed at most 1 : 200 – an export
      with all entries of a team has a few megabytes, and Deflate packs text far less densely.
    - **Lengths and checksums**: Every offset must lie within the file, unpacking stops as soon as
      more comes out than stated, and what comes out must have the length and CRC-32 that the ZIP
      names.
    - **Names** serve only to find a file, never as a path. Kennwort nevertheless rejects a ZIP with a
      name that leads out of its folder (`..`, `/` at the start, `\`, a drive letter), or with the same
      name twice.

## KeePass databases (KDBX) { #keepass-datenbanken-kdbx }

Kennwort reads the database of KeePass 2 and KeePassXC – and Passbolt's KDBX export –
directly, without the detour through the XML export. You choose the `.kdbx` file, enter the master
password and, if the database has one, choose the key file. If it has only a key file, the
password stays empty.

- **Read** are KDBX 4 (4.0 and 4.1) with AES-256 or ChaCha20, key derivation with Argon2d, Argon2id or AES-KDF,
    compressed or not.

    Key files work in every form KeePass knows: the XML key file (version 1.0 and 2.0, `.keyx`), 32 bytes, 64 hex
    characters or any other file.

- **Not read** are KDBX 3.1 and older, KeePass 1 (`.kdb`), Twofish and a YubiKey as part of the key.

    First switch the database to KDBX 4 in KeePassXC or KeePass, in its encryption settings, and save it, or take
    the XML export.

- **What comes along** is the same as with the XML export: groups as folders, protected fields as
  secret fields, one-time codes, further addresses, tags, earlier passwords and
  attached files; the trash stays out.
- **Checks**: Kennwort reads every length in the header of the file only as far as the file goes, checks its
    SHA-256 checksum and its HMAC and then every HMAC block of the encrypted data.

    It recognizes a wrong password or a wrong key file by the HMAC of the header, and a changed or truncated file
    by the checksum or a block; it decrypts only after that.

- **Limits**: The file determines the key derivation, not Kennwort.

    So that no file keeps the device computing for minutes or fills its memory, Kennwort reads only Argon2 with at
    most 1 GiB of memory, at most 100 passes, memory times passes at most 8 GiB and at most 256 lanes
    (parallelism), AES-KDF with at most 100 million rounds and at most 64 MiB of unpacked data.

    The defaults of KeePassXC and KeePass are far below that; decrypting then takes a few seconds. A database above
    that ends with a message that names the limits.

- **Password and keys**: The password is in the field only until you choose “Open database”, then Kennwort empties
    the field; it is never stored, logged or uploaded.

    Kennwort then overwrites the bytes of database and key file with zeros. The unpacked database, with the
    attached files in it, stays in memory until the import ends or you leave the page, and is overwritten then.

??? note "Building blocks and tests"

    The building blocks – SHA-256, HMAC-SHA-256, Argon2, AES and ChaCha20, plus Salsa20 for the inner stream of
    protected fields – come from the audited `@noble` libraries, wrapped in `packages/crypto` and checked with test
    vectors from independent implementations; unpacking is done by the browser's `DecompressionStream`. The
    structure of the format follows the reader of KeePassXC.

    Tests use databases from KeePassXC 2.7.6 and pykeepass for every combination of encryption, key derivation and
    key file, with wrong passwords, changed bytes and randomly damaged files.

## Bitwarden's encrypted export { #bitwardens-verschlusselter-export }

Bitwarden exports as “.json (Encrypted)” in two ways, and Kennwort recognizes both from the
file itself; you simply choose “Bitwarden”:

- **Password protected** is read by Kennwort. After the file, it asks for the export password that you set when
    exporting in Bitwarden – not for the master password.

    After that it continues as with the unencrypted JSON, with everything that comes along there; this also applies
    to the export of an organization.

- **Account restricted** is encrypted with the key of your Bitwarden account and can only be opened in that
    account, not by Kennwort either.

    Kennwort says so and asks for a new export as “.json (Encrypted)” with the export type “Password protected” or
    as “.json”.

??? note "How Kennwort checks the file"

    This is how Kennwort checks the file, following Bitwarden's own code (`bitwarden/clients` and
    `bitwarden/sdk-internal`):

    - **Keys**: From the export password and the file's salt, PBKDF2-SHA256 or Argon2id
      makes a key, from which HKDF makes one key for AES-256-CBC and one for HMAC-SHA256.
    - **Checks**: Kennwort first checks the HMAC of the check value `encKeyValidation_DO_NOT_EDIT` – if it does not
        match, the password is wrong –, then the HMAC of the content; it decrypts only after that.

        Content whose HMAC does not match despite the right password was changed. Kennwort does not read encrypted
        values without an HMAC (Bitwarden's old type 0).

    - **Limits**: The file determines the key derivation.

        Kennwort reads exactly the values that Bitwarden itself imports: PBKDF2 with 5,000 to 2,000,000 iterations,
        Argon2id with 2 to 10 passes, 16 to 1,024 MiB of memory and 1 to 16 threads. No Bitwarden writes an export
        below that; above it, the file ends before anything is computed, with a message that names the limits.

        Bitwarden's defaults (PBKDF2 with 600,000 iterations, Argon2id with 32 MiB, six passes and four threads)
        take a few seconds.

    - **Password**: It is in the field only until you choose “Open export”, and is never stored,
      logged or uploaded; Kennwort then overwrites keys and decrypted bytes
      with zeros.

    As with KDBX, the building blocks come from `@noble`, wrapped in `packages/crypto`. Checks use
    Bitwarden's own test vectors, exports that an independent script writes following Bitwarden's
    method (PBKDF2 and Argon2id), Bitwarden's own sample files of both kinds,
    wrong passwords, changed bytes and randomly damaged files.

