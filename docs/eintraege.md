---
title: "Passwords and entries in shared vaults"
description: >-
  Create, change, delete and find logins and other entries, keep earlier passwords and see what your
  device checks before showing them.
---

# Entries { #eintrage }

Here you create, change, delete and find entries. An entry is something the company wants to keep secret, such as the online banking login, the Wi-Fi password or the company card. It lives in exactly one vault; whoever is a member there sees
it.

Right after unlocking, “Loading entries …” in the list means that more may still come. The list shows the entries
of all vaults or of a single one: in wide windows, choose a vault in the sidebar. In narrower windows, use **All
vaults** next to the filters above the list.

On a phone, each row also names its vault or, for an entry shared with you, who shared it.

## Copy from the list { #aus-der-liste-kopieren }

You can **copy from the list** without opening the entry. With a mouse, point at a row: buttons for the username
and the password appear on its right. With the keyboard, Tab leads from the list to these buttons: the up and down
arrows change the row, left and right switch between username and password, and Enter copies.

In a window narrower than about 1280 px there is only the button for the password, so that the titles keep their
room; the username is copied in the open entry. On a phone or tablet every row has one button, which copies the
password.

An entry without a username or password, such as a note, has no button for it. The password itself does not appear,
and Kennwort [clears the clipboard](handy.md#zwischenablage-und-bildschirmschutz) as after copying in the open
entry.

More about entries: [types, fields, one-time codes and files](entry-contents.md) · [share, move and restore](entry-sharing.md) · [fix weak passwords and generate new ones](passwords.md)

## Creating an entry { #einen-eintrag-anlegen }

In the list of entries, **New** opens the form **New entry** to the right of the list, on the phone as a screen of
its own. You choose the vault – only vaults in which you may edit or manage are offered – and the kind, enter the
title and the fields and choose **Save**.

If you switch the kind before you save, the title, custom fields and fields that both kinds have (such as the
password) are kept; what you wrote in a field that the new kind does not have becomes a custom field. Kennwort
encrypts the entry on your device and then shows it.

### Which vault { #welcher-tresor }

The vault you have open is preselected. If you may not edit there, Kennwort asks you to choose one. The chosen
vault never changes by itself: if it is deleted while you type, or you lose access, nothing is saved until you
choose another one.

If there is no other, Kennwort says so and keeps what you typed, so that you can copy it. The same goes for
importing and moving entries.

## Changing an entry { #einen-eintrag-andern }

In an entry, **Edit** opens the same form in place, with the current values. The bar with **Cancel** and **Save**
stays at the bottom; Esc cancels, Ctrl+Enter (Cmd+Enter on a Mac) saves. If you changed something, Kennwort asks
before you leave whether it should discard the changes.

The kind of a saved entry stays. If the entry is deleted or moved meanwhile, its vault is deleted, or you lose
access, the form stays open with what you typed, and **Save** says that nothing was saved. Every change becomes a
new version; earlier versions are kept on the server.

In a vault in which you may only read, **Edit** is grayed out.

### When two people edit { #wenn-zwei-gleichzeitig-andern }

If someone else saves the same entry while your form is open, Kennwort merges both: what only one of you changed is
taken.

If you both changed the same field, the version saved first stays, and after **Save** a notice says what became of
yours: a secret value is under [Earlier passwords](#fruhere-passworter), other values are in the notice itself, for
you to copy. You enter the key of a one-time code again if yours is the right one.

If you both renamed the same field, yours stays in the entry as a field of its own next to the other one.

You type secret fields hidden; the eye next to the field shows what is in it and hides it
again.

### Without a connection { #beim-andern-ohne-verbindung }

If your device loses the connection while the form is open, Kennwort shows **Offline – read
only** and disables **Save** until the server answers again. Until then, what you entered stays
in the form; nothing is saved, and nothing is waiting in the background
([Without a connection](devices.md#ohne-verbindung)).

### Earlier passwords { #fruhere-passworter }

When you change a password or another secret field, the entry remembers the old value with the day of the change.
In the entry they are listed under **Earlier passwords**, newest first, as dots until you reveal one; you can copy
them like the password itself.

That way you can still get into an account if a change at the service did not work.

An entry keeps the last ten values per field; an older one is dropped at the next change. If you clear a secret
field, its value is added as well; if you remove a custom field entirely, it takes its earlier values with it.

The earlier values are in the same encrypted data as the entry: whoever may read the entry sees them too, the
server none of them. Here too, Kennwort never shows the key of a one-time code.

If two devices changed the same field at the same time, the value that does not stay is also added
to the earlier values of the entry; of these, Kennwort shows secret fields under
**Earlier passwords**.

## Deleting an entry { #einen-eintrag-loschen }

**⋯ → Delete …** in the entry asks for confirmation and then puts it in the **Trash** of its vault. It disappears
from the list, search, “To change” and export, the extension no longer fills it in, and the CLI no longer finds it.
On other devices that are open at the time, this happens immediately.

A message then says what is in the trash. **Undo** in it brings back exactly that, for about twelve seconds; after
that, or once you have locked Kennwort, restore it from the trash.

### The trash { #papierkorb }

Below the list of a vault (and below “All entries”), **Trash · N** appears as soon as there is something in it.
With a long list you get there faster through **Trash** in the sidebar or, on a phone, at the end of the vault
choice above the list; both open the trash of all vaults.

It holds the deleted entries with their vault and the last day:

- **Restore** brings the entry back, with all its fields, earlier passwords, tags and
  its shares.
- The trash can icon next to it deletes the entry **for good** after a second question: on all
  devices, and the server throws away all versions of the entry and its shares. This cannot be
  undone.

After 30 days in the trash, an entry is deleted for good: the web app or phone app of the next person who may edit
in the vault deletes it on the server when opened.

Both the clock of that device and the clock of the server must say that the 30 days are over, so one wrong clock
empties no trash. If the vault gets a new key meanwhile, the server counts from then on again.

Deleting, restoring and deleting for good is allowed for whoever may edit or manage in the vault.
Whoever only reads sees neither **Delete …** nor the trash, and the server does not accept it from
them. Whoever has seen the password of a deleted entry still knows it: change it at the service
if that matters.

## Favorites and tags { #favoriten-und-tags }

The star in the entry makes it a **favorite**; choose **Favorites** in the sidebar or, in narrower windows, above
the list to see only these entries. The favorite belongs to the entry, not to you: whoever is a member of the vault
sees the same favorites, and only someone who may edit or manage there can mark them.

For the others, the star is grayed out. Personal favorites for each person are not built yet.

**Tags** group entries across vaults, for example “Taxes” or “Site”. You assign them when editing the entry under
**Tags**: enter a name and press Enter or **Add tag**; the cross on the tag removes it again. In the entry, the
tags stand below the title, and search also finds an entry by its tags.

Upper and lower case do not matter: “Office” and “office” are the same tag.

## Searching { #suchen }

The search above the list (key `/`) finds entries by title, kind (such as “Wi-Fi”), tags and the content of every
field that is not secret: username, website, email, notes, custom text fields. Upper and lower case and accents do
not matter, “buro” finds “Büro” and “strasse” finds “Straße”.

Several words can stand in any order and in different fields: “büro telekom” finds “Telekom Büro”, and an entry
shows only if it has all of them. Titles that contain your whole search come first. If an open vault or filter has
no match but other entries do, the empty list says how many and leads to them.

Kennwort never searches passwords, other secret fields, earlier passwords and keys of one-time codes; so someone
who types in a password does not learn which entry it is in. The search runs on your device, the server does not
see it. Enter or the down arrow key opens the first match from the search field.

## What your device checks { #was-dein-gerat-pruft }

Before Kennwort shows an entry, your device checks that a member with the right to edit signed it, that it belongs
to this vault and this place, and that it is not older than a version the device already knew. It does not show an
entry that does not fit.

That an entry is deleted for good, it also believes only from a member who may edit, and not from the server: if an
entry disappears without such a deletion, your device keeps showing it as it knew it; if one that was deleted for
good turns up again, it does not show it.

How this is protected in detail is described in the [security
design](sicherheitsdesign.md#p-09-eintrage-speichern-und-lesen).

The server receives entries only encrypted: it sees that there is an entry, how large it is, when it changed and
that it was deleted for good, but not the title, the username, the password or the website, and not whether it is
in the trash either.

It gives entries and their changes only to members of the vault, and a shared entry to the person it is shared
with.
