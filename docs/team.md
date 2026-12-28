---
title: "Invite your team and assign roles"
description: >-
  Invite members, confirm their keys and names, assign roles and remove people who leave, all signed
  on your device.
---

# Team { #team }

Here you invite people, give them roles and take them out again. Under **Team** in the sidebar you manage who belongs to the company and who may see what. The
page has two tabs: **Members** and **Vaults**. Your device signs every change; the
server only stores them and cannot secretly give anyone access.

## Members { #mitglieder }

This lists all people in the company with their role (Owner, Admin, Employee).

- **Invite and confirm**: owners and admins invite by link and confirm the new
  person; for an invitation link there is no code to compare. See
  [Invite members](#mitglieder-einladen).
- **Confirm and change names**: owners and admins, see [Confirm a name](#name-bestatigen).
- **Change role**: owners only. See [Roles](#rollen).
- **Remove**: whoever leaves the company loses access to all vaults; Kennwort changes
  the keys. See [Leaving the company](#austritt-aus-der-firma).
- **Company policies**: the time until automatic locking and company recovery. See
  [Administration](verwaltung.md#firmen-richtlinien).

## Confirm a name { #name-bestatigen }

A person's name is signed with their keys so that the server cannot give it to another account; all devices of the company then show this name. Whoever is invited gets the name from the invitation as soon as you confirm them.

If someone is marked **Name unconfirmed** (for example accounts that were confirmed before this version), so far only the server states the name:

1. Choose **Confirm name**. Kennwort shows a code.
2. Compare it with the one the person sees on their device under **Show my code**, in person or on the phone.
3. Only then enter their name; Kennwort does not take over what the server suggests.

For your own account there is nothing to compare. You change a signed name with the pencil next to it, your own also under **Settings → Account** ([Company name and Your name](#firmenname-und-dein-name)).

??? note "Where an unconfirmed name is marked"
    As long as a name is unconfirmed, this is also shown when sharing, for vault members, for emergency access, when recovering under **Add device**, in the question before the role Owner and in the notice for invited people about who still has to confirm them.

## Invite members { #mitglieder-einladen }

**Team → Members** lists all accounts of your company with their role. **Confirmed**
means: your device has checked that the company key signed exactly these keys for exactly this account
and this role. Whatever it cannot check is shown as **Waiting for confirmation**
or **Not trustworthy**.

As an owner or admin you invite people here:

1. Enter a name under **Invite someone** and choose **Invite**.
2. Copy the **Invitation link** and send it by a channel you trust. It is valid for seven days
   and only once.
3. Once the person has created their account, they appear in the list with **Confirm**.

    Your device then checks that their keys belong to your invitation; only then does it confirm them. With the
    confirmation it also signs the name from step 1 with their keys; until then it is marked **Name unconfirmed**
    ([Confirm and change names](#mitglieder)).

If you manage shared vaults, Kennwort then asks which of them the person may open, with a role for
each. Nothing is chosen beforehand and you can skip it; later you give access under **Team → Vaults**.
If it does not work for a vault, the page names it.

### Who can confirm { #wer-bestatigt }

Whoever created the invitation can confirm. An invitation always makes an employee and
is valid for exactly one account, even if the server later shows a second one for it. You do not compare
a code here: the link carries a secret with which your device checks the person's keys.

### Open invitations { #offene-einladungen }

As long as nobody has accepted it, the invitation is listed under **Open invitations**, with name, date and expiry,
for all owners and admins. Your own invitations are listed with the name you typed; for those of others only the
server states it, so they are marked **Name unconfirmed**.

**Take back** makes the link invalid at once, even if someone already has it. **Copy link** exists only on the
device that sent the invitation, and only until it locks or reloads the page: the server does not know the link. If
it is missing, take the invitation back and invite again.

## Roles { #rollen }

There are three roles: **Owner**, **Admin** and **Employee**. Owners and admins invite and confirm; only owners
assign roles. As an owner you choose another role for a confirmed member in the member list; you do not change your
own, so the company always keeps an owner.

Before someone becomes **Owner**, Kennwort asks you to confirm: an owner may do everything, including removing you.
Whoever becomes an owner or admin receives the company key encrypted to their account; their device accepts it the
next time they open the members, if it matches the company.

!!! note "Turning an admin back into an employee"
    Kennwort then deletes the company key on the server for this account. A copy that their
    device already has stays there; that is why your device creates a new company key right away
    (see [New company key](#neuer-firmenschlussel)).

## Company name and Your name { #firmenname-und-dein-name }

- **Company name**: **Settings → Company → Company name → Change**, only for owners. It appears in the sidebar, in
    the settings and on every new recovery kit.

    The others' devices show the new name as soon as they next unlock Kennwort.

- **Your name**: **Settings → Account → Your name → Change**, for owners and admins. As an
  employee you see your name here; an owner or admin can change it under
  [Members](#mitglieder).

A new company has its name from the start. Its members therefore need the current
browser extension and app right away.

If your company was created before Kennwort asked for the name, it says **Own company** there until an
owner enters a name. Update the browser extension and apps first: older
versions do not accept the company policy with a name as valid and stay with the last
lock time they know.

## Leaving the company { #austritt-aus-der-firma }

When someone leaves the company, an owner (for employees also an admin) goes to **Team → Members**, chooses
**Remove … from the company** next to the person and confirms. Owners can remove anyone but themselves, admins only
employees.

The server blocks the account at once: all its devices are signed out, and it can no longer reach anything, not
even with a session it still has. Invitation links it sent that nobody has accepted yet are no longer valid. In the
member list it stays as **Left**, because its signatures in the vaults must remain verifiable.

After that, a manager's device takes it out of the vaults, with a new vault key and
marked passwords (see [When someone leaves](tresore.md#wenn-jemand-geht)): at once the device
on which you removed the person, for the vaults you manage, and for all other vaults the
device of their manager, as soon as they open Kennwort.

### Exit report { #austrittsbericht }

**Exit report** next to a person who has left shows what they could read: for each vault their role, since when and
until when they were a member, and every entry they could read, with the names of its secret fields.

Your device compiles the report from the logs and entries it can decrypt; vaults you are not a member of are
missing from it. The server never sees the report.

!!! warning "If the company key does not match"
    If, instead of the members, Kennwort shows the notice that the company key does not match your
    account, the server has delivered a different key than the one your device knows from creating the company or
    from the invitation link. Kennwort then trusts no member. Talk to whoever runs the
    server.

If you want to delete your own account, see [Privacy](datenschutz.md#konto-loschen).

## New company key { #neuer-firmenschlussel }

Whoever leaves as an owner or admin, or becomes an employee, still has the old company key. That is why the device
of the owner who removes or demotes them creates a new one at once, uses it to confirm everyone who stays anew, and
signs the company policy anew.

By hand this works under **Team → Members → Company key** (expands when clicked) with **Create a new company key**,
for example if an owner's recovery kit has fallen into the wrong hands.

Under **Company key** every member sees the comparison code of the key their account knows: 60 digits in twelve
groups. After a change, Kennwort shows everyone else on the **Members** page the notice **New company key** with
the code of the new one.

Compare it with the code an owner sees on their device under **Company key**, best in person or on the phone, and
only then choose **Code matches, take it**. Until then Kennwort shows no members and opens no vault. That is
intentional: someone who has left can sign a change too; only the owner's code shows the real one.

After that, all devices of your account know the new key.

Whoever has left is then listed with **Old company key**: what they signed in the vaults before the
change remains verifiable, but with the old key they can no longer confirm anything
new. Kennwort never accepts a second change from the old key; if the server shows
one, the page reports an attack. The details are in the
[Security design](sicherheitsdesign.md#p-07-firmen-wurzelschlussel-und-zertifikate).

## Vaults { #tresore }

On the left, the tab shows the company's shared vaults with the number of their members (and a counter for open
requests) as well as your personal vault, and on the right the members of the selected vault, sorted by role. In
the sidebar the vaults appear as “Name · number”.

If you open a vault in the entries, the **Access** button next to the search leads straight to it here, and the
button with the number of entries leads back.

Whoever manages the vault can add people with a role – several at once or for a limited time, too –, answer open
access requests, change roles and take people out again. After someone is taken out, Kennwort changes the vault key
and marks what the person could read as “To change”. More under [Vaults](tresore.md).

## In the demo { #in-der-demo }

The [demo](https://kennwort.app/demo/) shows the company “Weber Haustechnik” with Jonas, Anna, Sandra,
Max, Tim and Lea. There you can add members to vaults, limit their time and remove them; anything that
needs a server reports “Not available in the demo”.
