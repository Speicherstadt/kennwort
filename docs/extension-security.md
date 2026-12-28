---
title: "Extension permissions and stored data"
description: >-
  Every browser permission the Kennwort extension asks for and what it keeps in memory and on disk,
  including the Secret Key.
---

# Permissions and stored data of the extension { #extension-security }

Which browser permissions the extension asks for, and what it keeps in memory and on disk.

## Permissions { #berechtigungen }

| Permission | What for |
| --- | --- |
| `storage` | `chrome.storage.session` for the unlocked keys and `chrome.storage.local` only for the encrypted account state (below); the remembered account in IndexedDB needs no permission |
| `alarms` | automatic locking, even when the popup is closed |
| `activeTab` | the address of the tab over which you open the popup – only after you click the icon and only for that tab |
| `webNavigation` | the frames of a tab and their addresses, so that when filling in, the extension itself checks which frame a password goes into ([filling](extension.md#was-beim-ausfullen-gilt)) |
| Content script on all `http` and `https` pages | the inline menu under login fields, the offer to save after signing in, the phishing warning and the passkeys (for these also a small script in the context of the page itself, before the page's scripts); when you install it, the browser calls this “read and change all your data on all websites” |

Its pages run under a strict Content Security Policy: only code that is in the
extension itself runs, nothing from the network. Websites may load only two pages of the extension:
the one for the inline menu and the one for the bar in which saving and the phishing warning appear.

## Where the keys are kept { #wo-die-schlussel-liegen }

Unlocked keys are only in `chrome.storage.session`: in the browser's memory, gone
as soon as the browser closes, and out of reach for scripts on websites. It holds the following:

| Item | Content | Gone |
| --- | --- | --- |
| `kennwort-keys` | Account Key and session token | on locking, after the lock time and when the browser closes |
| `kennwort-device` | server, account ID, Secret Key and the device ID for the device list | on “Another account” and when the browser closes; the copy on disk (below) stays |
| `kennwort-settings` | your setting “Copy the one-time code after filling in”; not a secret | when the browser closes |
| `kennwort-alert` | for the phishing warning, per password a hash of four bytes and hashes of its hosts, under one salt per unlock; no password and no host in plaintext | on locking, after the lock time and when the browser closes |

When you open the popup again, the Account Key opens the key block and the account state anew from the
server's ciphertexts. Decrypted entries live only in the popup, in the inline menu and in the bar
for saving, and are gone when these close.

### What is on disk { #festplatte }

Two items, neither of them an unlocked key:

| Item | Content | Gone |
| --- | --- | --- |
| `kennwort-remembered`, a database of the extension (IndexedDB) | server, account ID, Secret Key and the device ID, in plaintext | on “Another account” and when the extension is removed; connecting another account replaces it |
| `kennwort-state` in `chrome.storage.local` | the account state as the extension last saw or wrote it, encrypted under the Account Key, and its counter | on “Another account”, when the extension is removed and when you connect another account |

### The account state on disk { #kontozustand }

The account state is the extension's memory: what it has already verified of the server's data, such as the key of
your company and how far the vaults had got. It is a ciphertext like the one the server has anyway; without the
Account Key, which never gets onto the disk, nobody opens it.

Also encrypted in it is what else belongs to the account state: the list “Never for this site”, for owners the
company's private root key and, if your account has several companies, the access to the additional ones. On every
unlock, the extension merges it into the account state that the server delivers.

If the server plays back an older one after a browser restart, the extension thus does not forget what it has
already checked.

### Limits { #grenzen-der-festplatte }

This has limits: if the item is gone (extension reinstalled, another profile; “Clear browsing data” leaves it in
place in Chrome, Edge and Firefox) or if someone with access to your disk has reset it to an older state, the
extension is like a new device towards a server that delivers an older account state to match.

This is described in more detail in the [security design](sicherheitsdesign.md#p-03-entsperren).

The Secret Key is on disk so that after a browser restart the passphrase is enough, as in the web app.

Whoever can read your browser profile – on a stolen device without disk encryption, for example – has it too, and
then only your passphrase protects the account: choose a strong one, encrypt the disk, and [renew the
keys](passphrase.md#schlussel-erneuern) if a device gets lost.

The passphrase, the Account Key, the session token and your private keys never get onto the disk in plaintext. The
database belongs to the extension alone: scripts on websites, including the extension's own script in the pages,
cannot reach it, which is not so for `chrome.storage.local` in every browser.

### Automatic locking { #automatisches-sperren }

After the company's lock time (otherwise ten minutes) without a click or
key press in the popup, the extension locks. Because the popup is usually closed, the lock time is an alarm
of the browser: when it goes off, the service worker deletes the keys. If a popup finds keys without
a running alarm, it locks as well.

### Nothing else is stored { #sonst-nichts }

Otherwise the extension puts nothing into any storage that goes to disk: neither `chrome.storage.local` nor `chrome.storage.sync`, `localStorage` or IndexedDB. A [test and every build check this](extension-development.md#speicher-pruefen).

That is why the language and light and dark follow the browser and the system; the extension does not remember a choice
of your own. Its settings (one so far, above) are in `chrome.storage.session` and
apply only until the browser closes.

