---
title: "Save logins, phishing warning and passkeys"
description: >-
  The Kennwort extension offers to save new logins, warns when you type a password on a look-alike
  page and keeps passkeys for websites.
---

# Save logins, phishing warning and passkeys { #extension-saving }

The extension offers to save or update a login after you sign in, warns about look-alike pages and holds passkeys for websites.

Saving logins and passkeys work only in Chrome and Edge; the phishing warning works in every browser
([what differs between browsers](extension.md#was-je-browser-anders-ist)).

## Saving and updating logins { #logins-speichern-und-aktualisieren }

When you sign in on a page, the extension notices and asks at the top right in a small
bar:

- **Save this login?** – there is no entry with this username for the page yet.

    **Save** creates an entry: title and website are the address of the page, plus username and password. If you
    may write to several vaults, you choose the vault first.

- **Update the password?** – there is an entry with this username but a different password, for example after
    “Change password” on the page.

    **Update** writes the new password into the entry; the old one is then under **Earlier passwords**, as after a
    change in the web app. The extension recognizes a form for changing the password without a username by the
    current password.

- **Nothing**, if the username and password are already saved that way.
- **Never for this site** – the extension never asks again on this host.

    The list of these sites is stored encrypted in your account state, so it applies on all devices of your account
    and is nowhere on disk in plaintext. A site cannot be taken off the list yet.

- **Close** (×) – not this time.

### When Kennwort is locked, and which entries fit { #gesperrt-beim-speichern }

If Kennwort is locked, the bar shows **Unlock and save** and opens the popup; after unlocking, it offers what fits.
Which entries fit is decided by the same rule as in the popup and when filling in: exactly the host of the page.

The bar does not change an entry in a vault that you may only read, and in a vault where a key change is due,
nobody saves anything until a manager has made it.

### What the extension ensures when saving { #sicher-speichern }

- **Only what you submit yourself**: what counts is a submission right after a real click or key press of yours in
    the login form or on its button, not a form that a script of the page submits itself, not even if you have just
    clicked something else.

    Besides normal submission, a click on the button of a login form and Enter in a login field without a form
    count, for pages that sign in by script.

- **Only from fields you can see**: the extension never reads a password field that the page
  hides; this way a page cannot slip in a password that you never entered.
- **Only in the page itself or a frame of the same origin**, as when filling in; the service worker takes the
  address from the browser's frame tree, not from the page.
- **The password stays brief and volatile**: the content script passes it to the service worker immediately.

    To notice the end of the sign-in, it also keeps it in its own memory for at most ten seconds, less if the
    password field disappears or you leave the page.

    The service worker holds it only in memory, never in a storage area of the browser, offers it once to the page
    that has loaded in the same tab after the sign-in, and hands it once to the bar; after that it no longer has
    it. If it is not collected, the service worker forgets it after a minute.

- **The page cannot look inside**: like the inline menu, the bar is a page of the extension in
  a closed shadow DOM. It first opens invisibly, compares with your entries
  and appears only if there is something to offer.
- **No covered bar**: saving, updating and “Never for this site” count only if the bar is visible, not covered and
    not transparent, with the same checks as for the inline menu.

    Otherwise it says: “The bar was covered or transparent. Kennwort saved nothing.”

- **Saving works as in the web app**: encrypted, signed and bound to entry, vault and
  version, through the same code.

### When the bar appears { #wann-die-leiste-erscheint }

When is the sign-in complete? If the page loads a new page afterwards, the extension asks there. If the page stays
(sign-in by script), it asks as soon as the submitted password field disappears or is hidden; if the field stays,
that counts as a failed sign-in, and the extension does not ask.

If you sign in within a frame of the same origin, it asks only when the page around it reloads. In Firefox and
Safari the bar, like the menu, cannot check whether it is visible; there it does not save and points to the web
app.

## Phishing warning { #phishing-warnung }

If you type the saved password of an entry on a page that does not match its website exactly – for example
`portal-weber-haustechnik.test` instead of `portal.weber-haustechnik.test` –, the extension warns as soon as you
leave the field, press Enter or submit the form.

At the top right the bar appears with **Is this really portal.weber-haustechnik.test?**, the entry the password
belongs to, and the host of the page you are on right now:

- **Change password** opens the page for changing the password on the real website
  (`/.well-known/change-password`). If you have already submitted the password, change it there.
- **Open entry** shows the entry in the web app.
- **This isn't … – continue anyway** closes the warning, for example if you deliberately use the same password
  here too. On the same page, the extension then does not warn
  again for this password until you lock the extension.

The warning does not block the page; you can keep typing and clicking. It does not appear if the page is exactly
the website of an entry with this password (the same rule as when filling in), for a password that Kennwort does
not know, and as long as Kennwort is locked.

On a page whose host is itself a public suffix, such as a bucket under `s3.amazonaws.com`, it always warns: no
entry can be saved for such a host.

### What the extension ensures when warning { #sicher-warnen }

- **No password travels in plaintext**: as long as Kennwort is unlocked, the extension holds for every saved
    password with a website only a short, salted, slowly computed hash of four bytes (Argon2id) and hashes of the
    hosts, in the browser's memory (`chrome.storage.session`).

    The content script in the page knows no saved passwords; it computes the same short hash from what you typed
    and passes only that to the service worker, never the value and never on every key press. None of this goes to
    the server.

- **Only what you type yourself**: only a value that you typed or pasted counts, in a field that the page shows.

    If a page puts a value into the field itself, including through `execCommand`, or changes it after you typed,
    the extension checks nothing; this way a page cannot try out which passwords you have saved.

- **Only when unlocked**: on locking, after the lock time and when the browser closes, the hashes disappear along
    with the keys.

    They are created anew as soon as the popup, inline menu or bar loads the entries, each time with a new salt.

- **The page cannot cover it up**: like the bar for saving, the warning is a page of the extension in a closed
    shadow DOM.

    If the page puts something over it, hides it or makes it transparent, the extension brings it back to the top
    after a quarter of a second at the latest. “Continue anyway” counts only if the warning is visible, not covered
    and not transparent, with the same checks as for saving; otherwise it says: “The warning was covered or
    transparent.”

As with the bar for saving, Firefox and Safari cannot confirm that the warning is visible; there
it stays until you leave the page. How exactly the hashes are formed and what they
reveal is described in the [security design](sicherheitsdesign.md#p-17-ausfullen).

## Passkeys { #passkeys }

If a website wants to create a passkey (“Register with a passkey”) or sign you in with one,
Kennwort asks at the top right in the same bar as when saving:

- **Save a passkey in Kennwort?** – with the website (`for weber-haustechnik.test`) and your username there.

    **Save passkey** creates an entry of the kind “Passkey”; if you may write to several vaults, you choose the
    vault first. If there is already a passkey for this account in Kennwort, the bar says so.

- **Sign in with a passkey?** – one button **Sign in as …** for each passkey for exactly this website.
- **Use another device** hands over to the browser's window: a passkey on the device
  itself, a phone or a security key.
- **Close** (×) cancels; the website only learns that it did not work.

### Locked or no passkey { #passkey-gesperrt }

If Kennwort is locked, the bar does not appear, and the browser asks as it would without Kennwort. If there is no
matching passkey in it, the bar appears anyway, at the same size, and says so; “Use another device” then hands over
to the browser.

This way the website cannot tell from the bar whether Kennwort has a passkey for it. A passkey is an entry like any
other: encrypted, synced to all your devices and shareable with everyone who reads the vault.

It has no address, so neither the popup under “For &lt;host&gt;” nor the inline menu offers it for filling in;
search finds it. A new one can only be created from the website.

### What the extension ensures with passkeys { #sicher-passkeys }

- **Only after your click**: saving and signing in count only with the same checks as saving a login – click
    delivered by the browser, bar visible, not covered and not transparent.

    Otherwise it says: “The bar was covered or transparent. Kennwort signed nothing.” The website gets an answer
    only once you have clicked.

- **Only for the right website**: a page may create and use a passkey only for its own host or a parent domain that
    is not a public suffix – `portal.weber-haustechnik.test` for `weber-haustechnik.test`, but never
    `portal-weber-haustechnik.test` for `weber-haustechnik.test`, never `co.uk` or `github.io`.

    This is checked against the Public Suffix List, as when filling in, and with the address of the frame from the
    browser's frame tree, not with what the page claims.

- **Never in third-party frames**: only the page itself or a frame of the same origin is served, never a document
    in a sandbox, not even under the website's address (such as an attachment that it shows in an `<iframe
    sandbox>`): that goes to the browser, which rejects it.

    If an embedded third-party form wants a passkey, the browser itself asks and checks whether the page allowed it
    with `allow="publickey-credentials-get"` (or `-create`).

- **The page cannot look inside**: a small script in the context of the page places itself in front of
    `navigator.credentials` and passes the request on to the content script; it knows no passkeys and decides
    nothing.

    The website learns only what you confirmed: the new passkey or the sign-in. It does not learn whether Kennwort
    has a passkey for it.

- **The key stays in the entry**: the private key (ES256 on P-256, format F-12) is
  only encrypted in the entry and, for signing, briefly in the bar's memory, never in the service
  worker, in the content script, in the page or in a storage area of the browser.
- **No counter**: as with passkeys from Apple, Google and Bitwarden, the counter stays 0, because
  a passkey is on several devices. So a sign-in does not change the entry, and readers
  of a vault can sign in too.

### What the browser answers itself { #was-der-browser-beantwortet }

Also answered by the browser rather than by Kennwort are passkeys in the page's autofill menu (`mediation:
"conditional"`), pages without HTTPS (except `localhost`) and websites that do not accept ES256. In Firefox and
Safari the bar, as with saving, cannot check whether it is visible; there it does not sign and points to another
device.

How exactly the checks work is described in the [security design](sicherheitsdesign.md#p-17-ausfullen).

