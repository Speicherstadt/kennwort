---
title: "Weak passwords and password generator"
description: >-
  Find weak, reused and expiring passwords in Kennwort and generate strong passwords and passphrases
  right on your device.
---

# Fix weak passwords and generate new ones { #passwords }

Kennwort collects the passwords you should change and generates strong ones on your device.

## To change { #zum-andern }

**To change** collects entries whose password is weak or is in more than one entry that you can see, entries whose
secret fields could be read by someone who has left the vault, and entries that
[expire](entry-contents.md#ablaufdatum) in at most 30 days or have expired. The sidebar shows the count.

In narrower windows, look for the filter “To change · N” (without a number as long as there are none).

In the other lists they carry the badge “change”, in this one only those that expire within 7 days or have expired,
and the entry says why: “The password is weak …”, “The same password is used in N entries.” with links to the other
entries, “Anna had access until Nov 20, 2026.

Change: Password.” or “Expires in 12 days, on Dec 31, 2026.” As soon as you change the password or extend the
expiry date, the entry disappears from the list.

### After someone has left { #nach-einem-austritt }

The note about someone who has left is set by the device that changes the vault key after they leave ([When someone
leaves](tresore.md#wenn-jemand-geht)), and after that by every device that changes an entry from the time before
they left. It is stored encrypted in the entry itself, all members see it, and it is kept through every other
change.

Each field drops out of it as soon as its value changes, a [file](entry-contents.md#dateien) also when you tick it
off; with the last field, the note disappears. It names a PIN or a TOTP key just like a password.

### Weak passwords { #schwache-passworter }

Kennwort checks the passwords of logins and Wi-Fi and the passphrase of an SSH key. A
PIN, a security code or an API key is short or set by the service; Kennwort does not check
those, nor custom secret fields.

A password counts as **weak** if

- it is in a list of the 1000 most common passwords, also with digits or symbols before
  or after it and in any capitalization (“Password1!” like “password”), or
- by length and kinds of characters it comes to less than 60 bits, the generator's threshold.

    Here every kind of character that occurs counts (lowercase and uppercase letters, digits, symbols, umlauts),
    and a run of the same character counts only once.

This is a rough estimate. The list comes from English-language data breaches; it does not recognize German words
such as “Passwort” or “Hallo”, names, the German keyboard row “qwertz” or dates. “Sommer2019” is flagged only
because of its length, “Sommer2019!xyz” is not.

So a password that does not show up here is not necessarily strong; the generator makes one that is. Whether a
password has appeared in a data breach is checked, if you want, by the [security
overview](sicherheit.md#prufung-gegen-datenlecks).

### Reused passwords { #mehrfach-benutzte-passworter }

A password is **reused** if exactly the same one is in at least one other entry, including one that is shared with
you. Your device compares the decrypted entries in memory every time they change.

Neither the passwords nor checksums of them nor the result go to the server or are stored; another member sees
their own list, depending on which entries they can read.

## Generating passwords and passphrases { #passworter-und-passphrasen-erzeugen }

The **Generator** creates a random password or a passphrase on your device:

- **Password**: 8 to 64 characters from lowercase and uppercase letters, optionally with digits and symbols
    (`!#$%&*+-=?@^_`); at least one character of each chosen kind is included.

    For digits and symbols you set how many occur at least (0 to 9, otherwise one); if they do not fit into the
    length together with one lowercase and one uppercase letter, fewer symbols count, then fewer digits. **Avoid
    ambiguous characters** leaves out `0 O o 1 I i l |`, which look alike in many fonts.

    Every password that meets the requirements is equally likely, and the required characters are at random
    positions. In the result, digits are blue and symbols red; what is copied is the plain text.

- **Passphrase**: 3 to 10 words from the word list of the Electronic Frontier Foundation (7776
  English words), separated by a hyphen, period, underscore or space, optionally
  capitalized and with a digit added at the end.

### Strength and settings { #starke-und-einstellungen }

Below the result it says how strong it is, in bits: that is how many yes-or-no questions someone who knows your
settings would have to guess. Below 60 bits counts as weak, from 80 bits as strong; a password with 20 characters
and all kinds has 124 bits, a passphrase of five words 64 bits.

**Generate again** rolls a new one, **Copy** puts the result on the clipboard.

Whether and when Kennwort clears from the clipboard what you copied with a copy button from an
entry or the generator depends on the app and the browser:
[Clipboard and screen protection](handy.md#zwischenablage-und-bildschirmschutz).

Kennwort remembers the settings on this device, never a generated password. In the form of an entry, **Generate
Password** (for SSH keys, **Generate Passphrase**) fills the field using the settings last chosen for passwords and
shows it.

Below it you then see the length and kinds of characters as in the generator; if you change them, Kennwort rolls a
new one and remembers the setting.

