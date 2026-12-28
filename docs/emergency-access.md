---
title: "Company recovery and emergency access"
description: >-
  Get back into an account through an owner, or give a trusted colleague access to your entries after
  a waiting time.
---

# Company recovery and emergency access { #emergency }

Two safety nets for when someone cannot get in any more: recovery through an owner, and emergency access for a person you trust.

## Company recovery { #firmen-recovery }

If you have lost your passphrase, recovery kit and devices all at once, an owner of your company brings you
back – if the company has switched on company recovery.

### Switch it on (owners) { #einschalten }

Under **Team → Members → Company recovery** an
owner switches it on with **Switch company recovery on**. Their device creates a separate
key for it, gives it in encrypted form to every owner and names it in the signed
company policies. **Switch company recovery off** deletes the key and all deposits on the
server.

### Deposit your key (everyone) { #hinterlegen }

If it is on, every device, when unlocking, deposits the key of your
account encrypted to the key for company recovery, and only to the one that the signed policies
name. **Company recovery** then says **Your access is deposited.** If Kennwort reports there that
the server delivers a different key, nothing was deposited: tell an owner.

### Recover an account { #wiederherstellen-lassen }

1. On a new device, choose **Lost everything? Recover through your company**. It shows a
   QR code, below it a link and a **Device code** of twelve characters.
2. An owner scans the QR code or pastes the link on their unlocked device under **Settings → Add device**, chooses
    “Recover *name*” under **Device for**, types in the device code from your device and their own passphrase, and
    chooses **Connect**.

    The device gets your whole account: the owner does this only if you show them the device or code yourself,
    never in response to a message.

3. Both devices now show a second code of six digits. Compare it – best side by side or on the phone.

    Only if it is the same: **Code matches** on your device, and on the owner's **Code matches – restore access**.

4. Choose a new passphrase. You get a new Secret Key and a new recovery kit;
   save it as you did when creating the account.

Your device checks that it really gets your account: confirmed by the company key and
with exactly the state the owner saw. It rejects an access that the server packed
itself. Every recovery is recorded, signed, in the [audit log](audit-log.md#protokoll).

### When an owner leaves { #wenn-ein-inhaber-geht }

They had the key for company recovery. If an owner removes another owner or takes the role from them, Kennwort
creates a new one at once, and everyone deposits anew the next time they unlock. By hand this works with **Make a
new key for it**.

What the leaving owner could already open is only protected by [new keys for your
account](passphrase.md#schlussel-erneuern).

## Emergency access { #notfallzugriff }

If something happens to you, a person you trust from the company can reach
your entries after a waiting time, similar to emergency access in Bitwarden. Under **Settings →
Emergency access**:

1. Choose a **Person** under **Give emergency access**. Only members who are
   **Confirmed** are offered.
2. Choose the **Scope**: **View** for selected vaults or **Full access** for the whole
   account, including your personal vault.
3. Choose a **Waiting time** between one day and 30 days, and then **Give emergency access**.

Your device encrypts the keys for exactly this person and signs the grant; the
server cannot open the keys or slip in its own.

### When someone requests access { #wenn-jemand-anfragt }

When the person makes a request, you see it under **Given by you** and as a notice at the top of every page, with
the day on which the waiting time ends. Until then you can **Object**: this request then stays blocked, and the
person has to request again, with a new waiting time.

With **Release now** you release the access at once. **Revoke emergency access** ends the grant. If you change the
grant (or your device renews it after a key change), a pending request ends; the person then requests again.

### Using emergency access { #notfallzugriff-nutzen }

**Whoever has emergency access** sees it under **For you** and chooses **Request access** in an emergency. After
the waiting time, or as soon as the grantor releases it, **Open** opens the vaults for reading.

Before that, your device checks that the grantor signed exactly this, that your request was not objected to and
that every key matches the log of its vault; every opening is recorded in the company's [audit
log](audit-log.md#protokoll).

!!! note "What you should know"
    - The server counts the waiting time. A lying server could shorten it, but only for the
      person you chose yourself.
    - View applies to the keys the vaults have at the moment. After a key change, your device renews the emergency
        access by itself the next time it opens.

        If a vault was deleted, the renewed access covers the ones that remain. If your device cannot open one of
        the vaults, the access stays as it is and the page says so: the person then cannot read what was saved
        since the key change. If you are no longer in that vault, give the emergency access again.

    - Full access gives the person the key of your account. If you take it back after they have
      already opened it, only a new account key helps.
    - If you or the person leave the company, the emergency access ends.

