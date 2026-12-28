---
title: "Create a company and unlock your account"
description: >-
  Create your company, accept an invitation, save the recovery kit and unlock Kennwort with a
  passphrase or a passkey.
---

# Account and unlocking { #konto-und-entsperren }

Here you create a company, accept an invitation and unlock Kennwort. All keys are created on your device, and your passphrase never leaves it.

The server receives entries and vaults only in encrypted form; among the things it can read are the names of the company and its members ([Privacy](datenschutz.md)). Details are in the [Security design](sicherheitsdesign.md#p-01-konto-anlegen).

**Invited?** [Accept the invitation](#einladung-annehmen) · **Locked out?** [If unlocking fails](#wenn-das-entsperren-nicht-klappt) ·
**Forgot your passphrase?** [Recover](passphrase.md#passphrase-vergessen) · **New company?** [Create it](#firma-anlegen)

Related: [devices and locking](devices.md) · [passphrase and recovery](passphrase.md) · [company recovery and emergency access](emergency-access.md) · [team and roles](team.md)

## Create a company { #firma-anlegen }

Whoever runs a Kennwort server sets a setup code in its settings
(`KENNWORT_SETUP_CODE`, at least 16 characters). The first owner uses it to create a company:

1. Choose **Create company** and enter the setup code.
2. Fill in **Company name** and **Your name**. This is how all members see the company and you.

    Your device signs both with the company key so that the server cannot change them; it can read them. Both can
    be [changed later](team.md#firmenname-und-dein-name).

3. Choose a passphrase ([rule](passphrase.md#passphrase-andern)). Nobody can reset it, not even the
   operator.
4. Save the recovery kit (below) and confirm.

After that, the empty list shows the owner three **first steps**: create the first entry,
[import](import-export.md) from another password manager and
[invite the team](team.md#mitglieder-einladen). They disappear with the first entry.

An IT service provider uses the same code to create further companies on their server. The code does
not open an existing company: the only way into a company is an invitation.

## Accept an invitation { #einladung-annehmen }

An owner or admin sends you an invitation link. It is valid for seven days and only once.

!!! warning "Only accept an invitation you expect, from a channel you trust"
    The page shows who invites you and to which company. This is only what the link says: whoever makes a link can write any name into it.

    If the company later turns out to have another name than in the link, the page says so above your kit. Ask whoever invited you before you save anything.

1. Open the link.
2. Choose a passphrase.
3. Save your [recovery kit](#das-recovery-kit).

Your name comes from whoever invited you. It is signed once that person confirms you.

??? note "How the link protects you"
    The part of the link after `#` never reaches the server. It contains the fingerprint of the company key, by which your device recognizes the company, and a secret with which your device binds your keys to this invitation.

    Only when the inviter's device has checked this binding does it confirm your keys for the company; a key slipped in by the server lacks it.

### Until you are confirmed { #bis-zur-bestatigung }

Until then, a notice above your list says who still has to confirm you: by name, if the member list has one for the
person (with “Name unconfirmed” as long as only the server states it), otherwise “Whoever invited you”. During that
time you cannot create entries, not even your own: your personal vault is only created with the confirmation.

The notice disappears by itself as soon as you are confirmed; you do not have to reload anything.

## The recovery kit { #das-recovery-kit }

After the account is created, Kennwort shows the name of the company and three items once:

| Item | What for |
| --- | --- |
| Account ID | tells a new device and the server which account is yours |
| Secret Key, starts with `K1-` | signs in a new device together with the passphrase; without it a guessed passphrase is of no use |
| Recovery Key, starts with `R1-` | opens your account if you forget the passphrase |

### Secret Key and printing the sheet { #das-blatt-drucken }

The Secret Key belongs to your account, not to a single device: all your devices have
the same one. Each remembers it when you first sign in, so you only have to enter it on a new one.

**Print** opens your browser's print dialog and puts only the sheet on paper, one A4 page. **Save as PDF** stores
the same sheet as a file. Both carry the company name, all three items with their explanation, the address of the
server and a QR code.

The sheet is created on your device; none of it goes to the server. The phone app does not have **Print**.

!!! warning "Whoever has the sheet can get into your account"
    The account ID and Recovery Key are enough for that, even without your passphrase. Put the sheet in
    a locked place and delete a PDF you saved only for printing.

After an invitation or the first sign-in with the identity provider, the company name is missing as long as
Kennwort could not check it.

??? note "Names with special characters in the PDF"

    The font in the PDF knows the letters of Western European languages. It prints most other Latin letters without
    their diacritics, so “Şahin Bau” becomes “Sahin Bau”; other scripts such as Cyrillic appear as “?”. On the page
    the name is shown exactly as it was entered.

Keep the sheet safe and confirm that you have done so. Only then can you continue.

If Kennwort locks before that, the sheet disappears from the screen and is not shown again. Unlock with your
passphrase and get a new one under [**Settings → Renew keys**](passphrase.md#schlussel-erneuern); an owner or admin
then confirms your new keys. After an invitation this works only once you have been confirmed.

If the sheet warns that this device could not remember your account, save it at once: after locking, only the sheet
lets you back in.

On a new device, the QR code opens your server's unlock page and fills in the account ID and
Secret Key; you enter the passphrase yourself. The Recovery Key is not in the code, so a photo
of it does not open your account.

## Unlock { #entsperren }

Your device remembers the account ID and Secret Key, never the passphrase. To unlock, the passphrase is therefore
enough. On a new device you choose **Sign in with the recovery kit**, for an account other than the remembered one
**Another account**.

Then you enter the account ID, Secret Key and passphrase, or you scan the QR code on the recovery kit.

### More than one account { #mehr-als-ein-konto }

A device remembers one account. If you open another one, it forgets the previous one: to get back into that account
on this device, you need **its recovery kit**, because the passphrase alone is not enough any more. **Back to the
remembered account** changes nothing.

If the device cannot remember the account you opened, because its storage is full, Kennwort says so and goes on
remembering the previous one.

### If unlocking fails { #wenn-das-entsperren-nicht-klappt }

If something is wrong, the message only names what you entered. If a known device says the passphrase is wrong
although it is right, your keys were probably [renewed](passphrase.md#schlussel-erneuern) on another device. In
that case, scan the QR code on the new recovery kit with this device.

Without a camera, open your server's address followed by `/pair` and connect it with another device.

### Unlock with a passkey { #mit-passkey-entsperren }

Instead of the passphrase, a passkey can unlock your account, for example with the fingerprint or
face recognition of your laptop or phone.

1. Unlock Kennwort and open **Settings → Unlock with a passkey**.
2. Choose **Set up a passkey to unlock** and confirm in your browser's dialog.
3. From now on the lock screen on this device shows **Unlock with passkey**. Passphrase and
   Secret Key continue to work, for example when you do not have the passkey at hand.

For this, the passkey must support the PRF extension. Current versions of Chrome, Edge, Safari and Firefox can do
this with most passkeys, but not every browser and not every security key can. If it is missing, Kennwort says so
and sets up nothing.

A passkey that the Kennwort extension offers to save for you cannot do this; choose the browser or the device in
the dialog.

Under **Settings → Unlock with a passkey** you see every passkey that unlocks your account
and remove it with **Remove**. The server never receives anything with which it could open your
account: only your account key, encrypted with the passkey. If you renew your keys,
all passkeys are removed; set them up again afterwards.
