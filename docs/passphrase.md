---
title: "Change or reset your passphrase"
description: >-
  Change your passphrase, reset it with the recovery kit and renew all keys of your account if the
  printed sheet got into the wrong hands.
---

# Passphrase, recovery and new keys { #passphrase }

Change your passphrase, get back in with the recovery kit, or renew all keys after the kit has fallen into the wrong hands.

## Change the passphrase { #passphrase-andern }

If someone watched you type, or you want a new one: **Settings → Account → Change passphrase**. Enter the current
passphrase and the new one twice. This only works with a connection to the server and in your own company: if
another company of your account is open, switch back first.

If the connection drops before the server has answered, Kennwort says that it is uncertain which passphrase
applies: try the new one first the next time you unlock.

### Rules for a new passphrase { #regeln-fur-die-passphrase }

For every new passphrase, also when creating the account and after “Forgot your passphrase”, these rules apply:

- at least four different words with at least three characters each, or at least 16 characters;
  “a b c d” is not enough,
- no common password, not even repeated, strung together or extended with digits
  (“password password …”, “correct horse battery staple”),
- no repetition of one piece, not even of characters like “!!!!…”, and no run from the
  keyboard, the alphabet or digits (“qwertyuiopasdfgh”, “1234567890123456”).

The check runs on your device; the passphrase goes nowhere.

### What stays and what changes { #was-bleibt }

- **Secret Key, recovery kit and passkeys stay** as they are. You do not need a new sheet.
- **The old passphrase no longer signs in.** Your other devices stay connected and
  ask for the new passphrase the next time you unlock.
- The change is recorded with your account and the time in the company's [audit log](audit-log.md#protokoll).

!!! warning "What the new passphrase cannot do"
    Another device that has had no connection since the change still opens its [offline
    copy](devices.md#ohne-verbindung) with the old passphrase until it unlocks with a connection again. Whoever
    knows the old passphrase and gets hold of such a device reads the data as of that time.

    Signing out under **Signed-in devices** only ends the device's session, its copy remains: if you no longer have
    the device and someone knows the old passphrase, [renew the keys](#schlussel-erneuern).

??? note "If the server delivers the old passphrase again"

    If the server later delivers the replaced state again so that the old passphrase opens once
    more, every device that already knows of the change notices and stays locked: the message
    says that the passphrase was replaced. Unlock with the new one and tell the operator. How this is protected is described in the
    [Security design](sicherheitsdesign.md#p-03-entsperren).

## Forgot your passphrase { #passphrase-vergessen }

On the unlock page, **Forgot your passphrase?** leads to the Recovery Key: enter the account ID (already filled in
on a known device) and the Recovery Key from the recovery kit, and choose a new passphrase. Kennwort then shows a
new recovery kit; nobody can sign in any more with the old Recovery Key and the old passphrase.

Print the new one again or save it as a PDF and keep it safe.

Keep the old sheet until Kennwort has confirmed the new one.

### If the connection drops { #wenn-die-verbindung-abbricht }

If the connection drops at that moment, the app asks
the server. If the server does not show the new sheet's keys, the change may still be on its way: the app leaves
the new sheet on the screen and says that it is open which one counts.

Save it and keep **all** sheets until you are back in your account. Once you are connected, try the new passphrase
first, on a new device with the details from the new sheet. If that works, the new sheet counts.

Otherwise choose **Try again**, or later **Forgot your passphrase?**: take the Recovery Key from the older sheet
first, and if it is wrong, the one from the newer sheet. Each try makes another sheet. Once you are in, only the
last confirmed one counts, and you can destroy the others.

### Which device to use { #auf-welchem-gerat }

If the server later delivers the state with the forgotten passphrase again, every device that already knows of the
new one stays locked, as after [changing the passphrase](#passphrase-andern).

It is best to reset the passphrase on the device you last unlocked with it and with a connection, and not with a
passkey since: its [offline copy](devices.md#ohne-verbindung) holds the state that applied until then, even if the
server delivers a wrong one during the reset ([Security design](sicherheitsdesign.md#p-12-recovery-kit)).

!!! warning "If the sheet has fallen into the wrong hands"
    The new Recovery Key blocks signing in with the old one. But whoever obtained a copy of your account's
    encrypted data earlier can still open it with the old Recovery Key.
    Only [renewing all keys](#schlussel-erneuern) protects against that.

### What happens to the Secret Key { #was-mit-dem-secret-key-passiert }

On your known device the Secret Key stays the same, so your other devices continue to unlock with the new
passphrase. On an unfamiliar device you get a new Secret Key; your other devices then need it together with the new
passphrase.

The same applies on a known device if you have [renewed all keys](#schlussel-erneuern) elsewhere in the meantime
and it does not know for sure whether it already has the new Secret Key: the old one is on the sheet that was in
the wrong hands.

## Renew keys { #schlussel-erneuern }

If your recovery kit has fallen into the wrong hands, renew all keys of your account under **Settings → Renew
keys**. After that, the old sheet, your old Recovery Key and
everything someone copied with them no longer open anything that is written from now on.

As long as nobody in the company has confirmed you, you cannot renew your keys.

1. Enter your passphrase once more and choose **Renew keys now**. The passphrase
   stays; you get a new Secret Key, a new Recovery Key and new keys.
2. Kennwort shows your new recovery kit. Print it or save it as a PDF and keep it safe; you can
   destroy the old one.
3. Above it is a **comparison code** of 60 digits. Show it to an owner or admin, best in person or on the phone.

    They find you under **Members** with **Check new keys**, compare the code and choose **Code matches** only if
    every digit is the same. If you are an owner or admin yourself, Kennwort confirms your new keys itself right
    away.

4. Until then you can still read your vaults, but nobody changes anything there: a notice at the top says that
    someone has new keys.

    After that, every vault you are in gets a new key by itself, and everything is as before.

### What else happens { #was-sonst-passiert }

- Your other devices are signed out. Connect them again with **Connect with another device** or with the new
    recovery kit; the old Secret Key no longer fits.

    Passkeys registered to your account are deleted too, including those for unlocking: whoever had the old sheet
    could have created one of their own.

- Shares of single entries and emergency access that you gave are no longer valid; give them again.

    Otherwise whoever has your old keys from the old sheet could forge some in your name. Shares and emergency
    access given to you end as well; the others give them to you again.

- If Kennwort locks or the connection breaks before the new sheet is on screen, unlock on this device with your
    passphrase as usual: it finds out which keys count.

    **Renew keys** then says that you do not have the new sheet yet: renew the keys once more.

- Until you confirm that you saved the new sheet, this device also keeps your new Secret Key when someone opens
    another account on it.

    To get back in, choose **Another account** on this device and enter your account ID, the Secret Key from the
    **old** sheet and your passphrase; keep the old sheet until then. On any other device the old sheet opens
    nothing any more.

- If company recovery is on, your device deposits your new access again right away.
- If you are an owner or admin, the old sheet also had access to the company key and, for an
  owner, to the key for company recovery. Create that one anew under **Members** with
  **Make a new key for it**.

How this is protected is described in the [Security design](sicherheitsdesign.md#p-12-recovery-kit).

