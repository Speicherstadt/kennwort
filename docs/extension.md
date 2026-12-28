---
title: "Browser extension for Chrome, Firefox, Safari"
description: >-
  Logins and one-time codes on the exact host: filled in with a click in Chrome and Edge, copied in
  Firefox and Safari. Set up the Kennwort extension.
---

# Browser extension { #browser-extension }

Find logins for the page and copy passwords and one-time codes, right in your browser. Chrome and Edge also fill them in on a click; [Firefox and Safari](#was-je-browser-anders-ist) do not yet. The interface and texts are the same as in the web app, in German and English.

The extension also [saves new logins, warns about phishing and holds passkeys](extension-saving.md). What it may access and store is under [permissions and stored data](extension-security.md).

## Set it up { #einrichten }

The extension is not in the browser stores yet: for now it has to be built and
[loaded unpacked](extension-development.md#entpackt-laden) into your browser. Ask whoever set up Kennwort for help.

1. Open the popup of the extension.
2. Enter **Server**, **Account ID** and **Secret Key** from your recovery kit, and your **Passphrase**.
3. Choose **Connect and unlock**.
4. On a page with a sign-in: in Chrome and Edge, click the username or password field and choose your entry. In
   Firefox and Safari, open the popup and copy username and password.

## Browsers { #browser }

| Browser | Note |
| --- | --- |
| Chrome, Edge | Manifest V3 with a service worker |
| Firefox (140 or later) | Manifest V3 with a background script and a fixed extension ID |
| Firefox for Android (142 or later) | the same build as Firefox |
| Safari on macOS and iOS (18 or later) | Manifest V3 with a service worker; Xcode makes the app from it |

??? note "Why these minimum versions"

    The minimum versions are the first ones that can do everything the extension needs: Firefox 140
    (the current ESR) is the first version to read the data collection declarations that addons.mozilla.org
    requires, Firefox for Android only from 142; Safari 18 is the first version to run a script in the context
    of the page, which the passkeys need.

### What differs between browsers { #was-je-browser-anders-ist }

| | Chrome, Edge | Firefox | Firefox for Android | Safari |
| --- | --- | --- | --- | --- |
| Popup: unlock, matches, search, copy, generator | yes | yes | yes | yes |
| Inline menu shows entries | yes | yes | yes | yes |
| Inline menu fills in | yes | no, points to copying | no, points to copying | no, points to copying |
| One-time code: show and copy in the popup | yes | yes | yes | yes |
| One-time code: fill in and copy in the inline menu | yes | no, the menu only shows it | no, the menu only shows it | no, the menu only shows it |
| Keyboard shortcut for the popup | yes | yes | no, Firefox for Android has none | yes; can be changed only from Safari 26 |
| Save logins, sign with passkeys | yes | no, points to the web app or another device | no | no |
| Phishing warning | yes | yes, stays until you leave the page | yes, stays until you leave the page | yes, stays until you leave the page |
| Address of the menu and bar pages | changes per browser session | random per profile | random per profile | changes on every start |

Filling in, saving and signing need the browser's confirmation that the menu or bar is
really visible (IntersectionObserver v2). Only Chromium has it; Firefox and Safari
do not. There the extension shows what it has, but writes nothing into a page and
signs nothing, instead of doing so without this protection against clickjacking. The reasons are in the
[security design](sicherheitsdesign.md#p-17-ausfullen).

Firefox for Android and Safari on iOS have no browser windows for extensions. There the popup takes
the page over which you open it as the active tab; **Open to unlock** in the inline menu
opens the popup in a tab of its own where the browser cannot place it over the page.

## Connecting and unlocking { #verbinden-und-entsperren }

When you open it for the first time, the popup asks for your company's **Server** (the address of the web app),
your **Account ID**, your **Secret Key** and your **Passphrase**. The first three are on your recovery kit.

Unlocking works exactly as in the web app: the extension signs in with the sign-in key derived from the passphrase
and the Secret Key, loads the encrypted data and opens it on the device (see [Security
design](sicherheitsdesign.md#p-03-entsperren)). The passphrase never leaves the device and is not stored anywhere.

Above **Connect and unlock**, the popup says what goes to your server; the details are under
[Privacy](datenschutz.md#browser-erweiterung).

### What the server and the device list see { #geraeteliste }

In the device list the extension appears with browser and system, such as “Chrome · Linux · Extension”.
In Firefox it is just “Extension” unless you allow technical data when installing or later in
`about:addons`; a change applies from the next sign-in, and everything works the same without it.

The server must be reachable over HTTPS; only `localhost` also works without it, for development. It
answers requests from the extension with CORS headers, only for its origin
(`chrome-extension://…`, `moz-extension://…`), only for `/api` and for signing in with the
sign-in key, and without cookies: every request carries its session token itself.

### What the extension remembers { #was-die-extension-behaelt }

The extension remembers the server, account ID and Secret Key on this device, like the web app: after a restart of
the browser, it asks only for the passphrase. The price: whoever has your device needs only your passphrase to get
into the account ([What is on disk](extension-security.md#festplatte)).

With **Another account** it forgets all three immediately; if the browser does not let them be deleted, it says so.
If the browser gives the extension no database, as in some private windows, it remembers them only until the
browser closes.

If your keys were [renewed](passphrase.md#schlussel-erneuern) on another device or your account was recovered,
the remembered Secret Key is an old one, and the right passphrase is refused. The popup says that this
can be the reason and offers **Enter the Secret Key again**: server and account ID are filled in, the new Secret Key is
on your new recovery kit.

Unlocking with a passkey is so far available only in the web app ([Account and unlocking](konto.md)); in the extension, the passphrase is the way.

## The popup { #das-popup }

- **For &lt;host&gt;**: the entries whose website matches the host of the open page exactly. Exactly means:
    `portal.weber-haustechnik.test` matches an entry for `portal.weber-haustechnik.test`, but not
    `weber-haustechnik.test`, `www.portal.weber-haustechnik.test` or a similar-looking domain.

    Scheme, port, path and upper and lower case do not matter. The extension checks the host against the Public
    Suffix List, as when filling in: a public suffix such as `co.uk` or `github.io` never counts as a website.

- With a mouse, the cursor is in the search as soon as the popup opens, and in the passphrase while it is
  locked, so you can type at once.
- **Search** across title, kind, tags and all fields that are not secret, as in the web app, with several words in any order; it never searches passwords,
  earlier passwords and TOTP keys.
- **All** or **Favorites**.
- **Copy**: username and password each with a button of their own. The password never appears in plaintext in the
    popup.

    After 30 seconds the popup clears the clipboard if it is still open then; if it closes before that, the copy
    stays there ([Clipboard](handy.md#zwischenablage-und-bildschirmschutz)). Filling in happens in the inline menu
    (below), not in the popup.

- **One-time code**: if an entry has a key for one-time codes, a third button (clock) copies the code of that
    moment.

    Under **For &lt;host&gt;** the code is also shown, in two groups as in the web app, with the time it is still
    valid (“25 s left”). The popup never shows the key itself. The code is calculated on the device, with the same
    code as in the web app and the CLI (RFC 6238).

- **Generator** at the bottom, the same as in the web app; the extension does not remember its
  settings.
- **Lock** at the top right; the footer states the lock time and links to the web app.
- **Settings** (gear at the top right, next to the lock): **Copy the one-time code after filling
  in** and the keyboard shortcut (both below).

### Keyboard shortcut { #tastenkurzel }

**Ctrl+Shift+Y** opens the popup, on a Mac **Command+Shift+Y**, on Linux **Ctrl+Shift+U** (there Firefox opens the
downloads with Ctrl+Shift+Y). The shortcut only opens the popup: filling in still happens only when you choose an
entry in the inline menu. If another extension already uses the keys, the browser does not assign the shortcut; the
popup shows which one applies under **Settings**.

You can change it in the browser:

- **Chrome, Edge**: `chrome://extensions/shortcuts` (Edge: `edge://extensions/shortcuts`).
- **Firefox**: `about:addons`, gear, **Manage Extension Shortcuts**.
- **Safari** (macOS, Safari 26 or later): **Settings → Extensions**. Older versions of Safari
  and Safari on iOS take the suggested shortcut, and it cannot be changed there; Firefox
  for Android has no keyboard shortcuts.

### What the popup checks { #was-das-popup-prueft }

The popup checks what it shows like the web app: every log is
checked against the remembered company key, every entry against its log. The popup does not yet show entries that someone
has shared with you individually (“Shared with me”).

## Inline menu and filling in { #inline-menu-und-ausfullen }

When you click a field for a username or password, the extension places a small menu below it: the logo and the
host of the page at the top, below them the entries whose website matches this host exactly (the same rule as in
the popup), the keys at the bottom.

A click on an entry, or ↓ in the field, then ↑↓ and Enter, fills in the username and password; Esc or a click
elsewhere closes the menu. If Kennwort is locked, the menu offers **Open to unlock** and opens the popup; after
that it shows the entries by itself.

### One-time codes { #einmalcodes }

Many sign-ins ask for a one-time code in a second step. If the entry has a
key for it ([Entries](entry-contents.md#einmalcodes-totp)), the extension helps in both steps:

- **In the menu under username or password**, the entry's code is shown below it with the time
  it is still valid, and **Copy** next to it.
- **In the field for the code**, the menu opens as it does under a password field and offers only the page's
    entries that have a one-time code.

    A click or Enter fills in the code. Only a field that the page itself marks as such counts as the field for the
    code (`autocomplete="one-time-code"`); the extension does not guess from names or placeholders. A code that the
    page spreads over several fields with one digit each is not filled in yet: there, **Copy** helps.

- **Copy the one-time code after filling in** (popup, **Settings**, off by default): when you fill in a login with
    a one-time code, the code is on the clipboard afterwards, for pages whose code field the extension does not
    recognize.

    It is copied only once the page has accepted the login, never after a refused fill. The setting applies until
    you close the browser ([Where the keys are kept](extension-security.md#wo-die-schlussel-liegen)).

### How the code is protected { #schutz-des-einmalcodes }

The code is treated like the password: everything under [What the extension ensures when filling](#was-beim-ausfullen-gilt) applies to it just the
same.

It leaves the menu only after your click or Enter, goes only to the exact host and never into a third-party frame,
and it travels alone: a code is never sent along with the username and password, and into a field for the code the
extension never writes anything other than a code.

**Copy** in the menu, too, counts only when the menu is visible and not covered. The extension does not take a code
copied in the menu back off the clipboard: the menu closes before that, and the code is only valid briefly anyway.
The popup treats it like any copied secret.

If a page forbids itself and its frames the clipboard (`Permissions-Policy: clipboard-write=()`), the menu copies
anyway, through the selection in a field of its own.

### What the extension ensures when filling { #was-beim-ausfullen-gilt }

- **Only on your click**: nothing is filled in when a page loads, and a click or
  key press faked by a script of the page does not count.
- **Only on the exact host**: a page such as `portal-weber-haustechnik.test` gets no matches for
    `portal.weber-haustechnik.test` and nothing filled in.

    Right before filling in, the extension checks the address once more; a password saved for `https` never goes
    into a page that arrives over `http`.

- **Never into third-party frames**: a login form in an iframe of another website, such as an ad or an embedded
    third-party form, gets no menu and no data, not even on a matching page.

    Only the page itself or a frame of the same origin is filled in.

- **The page cannot look inside**: the menu is a page of the extension in a closed
  shadow DOM; the website can neither read the entries nor embed the menu itself.
- **No covered menu**: if something lies over the menu or it has been made transparent, a click fills in nothing,
    and the menu says: “The menu was covered or transparent.”

    This way a page cannot make you click into an invisible menu (clickjacking).

- **Only into fields you can see**: if a page hides a password field behind a
  username field (outside the page, transparent, tiny or hidden), the
  extension writes nothing there, only into the fields the page shows.
- **The lock time keeps running**: the menu does not postpone automatic locking; only the
  popup does.

### Firefox and Safari { #firefox-und-safari }

In Firefox and Safari the extension cannot yet check whether the menu is visible (they lack
IntersectionObserver v2); there the menu shows the entries and their one-time codes, but does not fill
in, does not copy and points to copying in the popup. How exactly the checks work is described in the
[security design](sicherheitsdesign.md#p-17-ausfullen).
