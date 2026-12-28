---
title: "Share, move and restore entries"
description: >-
  Share a single login with a colleague, move entries between vaults and restore an earlier version of
  an entry from its history.
---

# Share, move and restore entries { #entry-sharing }

Give one login to a person outside the vault, move entries to another vault, or bring back an earlier version.

## Sharing a single entry { #einen-einzelnen-eintrag-teilen }

Sometimes someone in the company needs only one login from a vault, not the whole vault. Then you choose **Share**
in the entry. The dialog shows who the entry is already shared with and offers all confirmed people of the company
who are not members of the vault.

You choose a person, a last day if you want, and **Share**. Whoever may edit or manage in the vault may share;
whoever may only read sees **Share** grayed out.

The person can only read the entry, not change it and not share it further. They also see
later changes, until the last day has passed or you remove the share. They see nothing of the rest of the
vault, not even its name.

### Remove a share { #freigabe-entfernen }

**Remove** takes the share back. In doing so, Kennwort re-encrypts the entry with a new key and saves it as a new
version; the key that the person had no longer opens any later version. Anyone else the entry is shared with gets
the new key automatically.

Only then does the share disappear; if the re-encryption fails, for example because the server cannot be reached,
it stays, and you simply remove it once more. What the person could read before, they still know: change the
password if that should not stay so.

### Shared with me { #mit-mir-geteilt }

What others have shared with you is in the sidebar under **Shared with me** or, in narrower windows, under the same
filter above the list. These entries do not appear under “All entries”; the entry says who shared it, and **Edit**
and **Share** are grayed out.

Before Kennwort shows a shared entry, your device checks that someone from your company with a certified key shared
it with you, that the key fits it and that it is not older than a version you have already seen. It no longer shows
a share that has been removed.

How this is protected and where limits remain is described in the [security
design](sicherheitsdesign.md#p-10-einzelnen-eintrag-teilen).

## Moving an entry { #einen-eintrag-verschieben }

**⋯ → Move …** puts an entry into another vault in which you may edit. It arrives there with everything it has:
fields, earlier passwords, tags, favorite, the “To change” note and, for a passkey, its key.

Kennwort re-encrypts it on your device under the key of the target vault and deletes it in the old vault for good;
it is not in the trash there.

### What moving changes { #was-sich-beim-verschieben-andert }

- Shares of the entry and QR labels are no longer valid afterwards: in the new vault it is a new
  entry. Share it again there and print the label again.
- Whoever could read the entry before still knows the password, even if the new vault has fewer
  members. Change it at the service if that matters.
- The earlier versions on the server go with the old entry; the earlier passwords are
  in the entry itself and come along.
- [Files](entry-contents.md#dateien) come along: Kennwort opens each one, encrypts it anew for the other vault and
    uploads it, so keep it open until then.

    The entry leaves the old vault only once all of them are in the new one. If a file cannot be opened, the
    storage is full, the connection breaks, someone changes the entry meanwhile or you cancel, the entry stays
    where it was with all its files, and the dialog says why.

    With more than ten files, a placeholder with only the entry's title lies in the other vault's trash meanwhile.
    If Kennwort cannot delete it after a move that broke off, the dialog says where to look for it. Files deleted
    before do not come along.

### If something goes wrong while moving { #wenn-das-verschieben-nicht-klappt }

Moving is available as soon as you may edit in at least two vaults. Kennwort first creates the entry in the new
vault and only then deletes it in the old one. If creating it fails, everything stays as it was.

If deleting it in the old vault fails, for example because the server is not answering at the moment, the dialog
names the entries: they are then in both vaults, and Kennwort does not catch up on the deletion by itself.

The same goes if someone changed an entry there at that very moment: compare the two, then delete the one you no
longer need.

!!! warning "Moving while someone else changes the entry"
    If someone else changes the entry in the old vault while you are moving it, that change is lost with the
    deletion. An entry with files is checked for that once more after its files are uploaded.

    If someone deletes or moves the entry at that moment and the new vault cannot take it, for example without a
    connection, the dialog stays open and offers to try again. Its content may then be nowhere else, so do not close
    the dialog or lock Kennwort before it has arrived.

??? note "When someone else deletes or moves it at the same moment"

    If someone else, or you on another device, deletes the entry there for good or moves it to another vault at
    that moment, the dialog names it. Your copy stays in the new vault, as it could be the only one left: check
    whether you need it, or have it twice.

    Files that were not copied by then are gone with the old entry; the dialog says that too.

### Several entries at once { #mehrere-eintrage-auf-einmal }

**Select** above the list turns each row into a checkbox. Above the rows it then says how many are selected, with
**Move …** and **Delete …** for all of them together, for example to clean up after an import. **Select all** takes
every entry the list shows, so search first to select only the matches.

To select a run of rows, tick the first one, hold Shift and click the last one, or press Shift and the space bar on
it. You can only select what you may change; **Done** ends the selection.

If only some of them get through, the dialog says how many entries are in the trash or which ones were not moved; a
second attempt sends only the remaining ones. After deleting, **Undo** in the message restores all that went to the
trash.

## History of an entry { #verlauf-eines-eintrags }

If an entry was overwritten by mistake, you can bring back an earlier version. Open the entry, then **⋯** and
**Earlier versions …**. The list shows every version your device can open, newest first, with the time and the
person who saved it.

Choose one to look at it: the fields are shown as in the entry, secret fields as dots until you reveal them.
Everyone who can read the vault may look at the history, including readers.

The person is the one whose signature the version carries; your device checks that signature, the vault and the
place of the version as it does for any entry (see [What your device checks](eintraege.md#was-dein-gerat-pruft)),
and a version that fails is not listed.

That includes a version written by someone who may no longer edit the vault, as such a version would be refused at
a sync too. The time is different: it is the time at which the server stored the version, nobody signed it, so
Kennwort shows it as the server's statement and never decides anything by it.

If an older version was written before a key change and this device does not have that key, the history says how
many such versions it cannot open.

### Restore a version { #version-wiederherstellen }

**Restore this version** is offered to members who may edit the vault, for every version but the newest; readers,
and everyone while the vault waits for a key change, see a note saying why it is missing.

It saves the old content as a new version of the entry, with its title, fields, tags and type; the favorite mark
stays as it is now.

The restore overwrites and deletes no version, so the history keeps growing, the version you replaced stays in it,
and other devices show the restored entry as soon as they hear of the change. A restore counts toward the
[limit](verwaltung.md#grenzen) on versions per entry like any change.

[Earlier passwords](eintraege.md#fruhere-passworter) are kept, and the value the restore replaces is added to them;
a secret that the old version did not have is not added, it stays in the version it was in. Attached files stay as
the entry has them now, and an entry in the trash stays there.

Before it writes, the device asks the server for the version once more and checks it again. If the server now holds
another record under that version than the one you looked at, nothing is written and the history says so.

A secret that someone who has since left the vault could read comes back marked under
[To change](passwords.md#zum-andern) for that person again, also for a version that the exit itself re-sealed under
the new key, as that version carries the marks of those who read the same values before.

The history needs a connection to the server: without one the menu item is not shown, and neither is it
for entries [shared with you](#mit-mir-geteilt).

