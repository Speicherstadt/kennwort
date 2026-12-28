---
title: "Devices, automatic lock and offline use"
description: >-
  Connect a new device with a QR code, sign out lost devices, set when Kennwort locks and see what
  works without a connection.
---

# Devices, locking and offline use { #devices }

Here you connect another device, sign devices out, and see when Kennwort locks itself and what works without a connection.

## Connect a new device { #neues-gerat-verbinden }

Without typing out the account ID and Secret Key: on the new device, choose **Connect with another
device**. It shows a QR code, below it the same link and a
**Device code** of twelve characters.

1. On a device on which Kennwort is unlocked, open **Settings → Add device** and choose **Scan QR code**, or paste
    the link.

    Without a camera there, give the dialog a photo of the code. The camera app of that device also works if the
    new device shows the code in the browser, not in the mobile app.

2. There, type in the device code that the new device shows, and your passphrase. Upper
   and lower case and spaces make no difference. Then choose **Connect**.
3. Both devices now show a second code of six digits. Only if it is the same: **Code matches** on the
   new device, **Code matches – add device** on the unlocked one.
4. The new device is unlocked and knows your account; later it unlocks with your passphrase.

!!! warning "Only a device that is in front of you"
    The new device gets your whole account with all vaults. Connect only a device that you are holding yourself. If
    someone sends you a link to connect or a device code, for example by email or chat, cancel: no colleague and no
    support team needs that.

    If a browser shows the code, its address bar must show your own server. That is why one click is not enough,
    and why Kennwort asks for the device code and passphrase before it sends anything.

The link contains a secret that the server never sees; without it, the server cannot slip the new device a
false account. A connection is valid for ten minutes.

## Lost a device? Sign it out { #gerate }

**Settings → Signed-in devices** lists all devices on which you are signed in, with
browser, system and when they were last active; your current one is marked **This device**.

- When a device signs in that your account did not know yet, you get a [notification](mitteilungen.md), once per
    device.

    If you do not know it, sign it out here and [renew your keys](passphrase.md#schlussel-erneuern): whoever was
    able to sign in knows your passphrase and your Secret Key, or your recovery kit. A device that you sign out
    from another one counts as unknown again afterwards: if it signs in once more, you are told again.

    Do not rely on that alone; only renewing the keys locks a stranger's device out completely. For seven days,
    only a device that your account already knew before can mark the notification as read or delete it, not the new
    one itself.

- **Sign out** ends the session of another device, such as a lost phone. It then gets
  nothing more from the server until it signs in again – and for that it needs your passphrase.
- **Sign out this device** locks Kennwort and makes the device forget the account ID and Secret Key.

    After that it shows the welcome page again; to unlock you need the recovery kit or another device. If you
    renewed your keys and have not saved the new sheet yet, Kennwort asks first: without it you may no longer get
    into your account.

## Lock automatically { #automatisch-sperren }

Kennwort locks itself after ten minutes without a key press or click, and at once with **Lock**: on the desktop at
the bottom of the left bar (or Ctrl+L), on the phone with the lock at the top right of every page.

An owner sets the time for the whole company under **Team → Members → Company policies**, between one and sixty
minutes; it applies on all devices of all members. The policy is signed with the company key, so the server cannot
change it. When locking, Kennwort deletes the keys from memory.

A change you saved just before has two seconds left to reach the server; what takes longer may be lost. For a
change made in the editor, Kennwort says so after you unlock, unless the page was reloaded in between. After
unlocking you are back on the same page.

Reloading the page locks too, because the keys are only in memory.

## Install as an app { #als-app-installieren }

Kennwort can be installed from the browser like an app and then starts in its own
window, on the phone from the home screen:

- **Chrome and Edge on a computer**: the **Install app** icon on the right of the address bar.
- **Android**: **Add to Home screen** or **Install app** in the browser menu.
- **iPhone and iPad**: **Share → Add to Home Screen** in Safari.

Kennwort accepts a new version only if it is signed by the Kennwort project and every file matches the signed one
exactly. If your server delivers something else, the previous version stays active. When a checked new version is
ready, Kennwort shows **A new version is ready** with **Reload**; until then the previous one keeps running.

What this protects and what it does not is described in the [Security
design](sicherheitsdesign.md#signierte-releases-der-pwa).

## Without a connection { #ohne-verbindung }

On every device on which you have unlocked, Kennwort keeps an encrypted copy of your account and your vaults. If
the server cannot be reached – in a basement without reception, on a plane, during an outage – you still unlock
with your passphrase and read your entries.

Kennwort then shows **Offline – read only** at the bottom with the time of the last sync. Creating, editing,
deleting, favorites, sharing and the history of an entry only work again with a connection; as soon as the server
answers, Kennwort syncs by itself and the notice disappears.

The notice appears as soon as the server does not answer; if your browser reports that the connection is gone,
Kennwort checks right away. A form that is open at the time keeps your input and only saves again with a
connection.

- Entries and vaults are in the copy only in encrypted form, your passphrase never is. The
  names of the company and its members are readable.
  Whoever has your device still needs the passphrase.
- It shows the state of the last sync: what someone has changed since then you only see
  with a connection again.
- **Lock** leaves the copy in place so that you can unlock without a connection. **Sign out this
  device** under **Settings → Signed-in devices** deletes it.
- On a device on which you have never unlocked with a connection there is no copy; there
  Kennwort says that the server cannot be reached.

How the copy protects against a server that wants to slip you an old state is described in the
[Security design](sicherheitsdesign.md#p-22-offline-kopie).

