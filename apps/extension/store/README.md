# Submitting the extension to the stores

Everything for the Chrome Web Store and Firefox Add-ons (AMO), and the steps for the maintainer.
Nothing here uploads anything.

| File | What |
| --- | --- |
| `listing/de.txt`, `listing/en.txt` | the descriptions, for both stores |
| `../public/_locales/*/messages.json` | name and short text; Chrome reads both from the package |
| `privacy.md` | purpose, reason for each permission, privacy answers |
| `reviewers.md` | notes for the reviewers, with the build and gaps for the test account |
| `images/` | screenshots (1280 × 800), promo tile (440 × 280); made by `bun run store-images` |
| `../public/icons/icon-128.png` | store icon; made by `apps/web/scripts/render-icons.ts` |

**[account]**, **[fee]** and **[key]** mark steps only the maintainer can do. Neither store needs a
signing key from us: both sign the package themselves.

## Decide first

1. **Device name in Firefox.** The extension sends “Firefox · Linux · Extension” to the person's
   server for the device list. Mozilla allows such technical data only with an opt-out
   (`privacy.md`). Either leave browser and system out of the name in the Firefox build, or add the
   switch. Until then a reviewer may reject the add-on.
2. **Disclosure in the popup.** Chrome wants data collection disclosed prominently in the product
   itself. The first screen names the server and what is remembered on the device, but not that
   encrypted logins and the device's name go to the server. One more sentence there would settle it.
3. **Which version.** Submit a finished version, not a release candidate: browsers read
   `0.2.0-rc.1` as `0.2.0`, and a store takes each number only once.

## Once

1. **[account]** Set up a public Kennwort server over HTTPS for the reviewers
   ([Installation](https://kennwort.app/installation.html)), with a company of made-up data, an
   account of its own and a login for a login page that really exists. Keep it running: every update
   can be reviewed again. Put its **[key]** data (account ID, Secret Key, passphrase) only into the
   stores' forms.
2. **[account] [fee]** Chrome: register at <https://chrome.google.com/webstore/devconsole>, accept the
   agreement and pay the one-time fee. Turn on 2-Step Verification for the Google account. Under
   **Account**, enter the publisher's name, verify the contact address and declare whether you are a
   trader (EU); a trader's name, address and phone number are verified.
3. **[account]** Firefox: sign in at <https://addons.mozilla.org/developers/> with a Mozilla account
   and set a display name. No fee.

## Each version

1. Publish the release (skill `release`). From the GitHub release take
   `kennwort-extension-<version>-chrome.zip` and `…-firefox.zip` and check them against `SHA256SUMS`.
2. Make the source package for Mozilla:
   `git archive --format=zip -o kennwort-source-<version>.zip v<version>`
3. If the look changed: `bun run store-images`, look at every picture, commit.

### Chrome Web Store **[account]**

1. **Add new item** (later: the item, **Package**, **Upload new package**), choose the Chrome ZIP.
2. **Store listing**, for German and English each: the description from `listing/`, and the four
   screenshots `images/<language>-*.png`. Category: Privacy & Security, if offered. Store icon
   `../public/icons/icon-128.png`, promo tile `images/promo-440x280.png`, homepage
   <https://kennwort.app/>, support <https://github.com/Speicherstadt/kennwort/issues>.
3. **Privacy**: the answers from `privacy.md`; privacy policy
   <https://kennwort.app/datenschutz.html>.
4. **Test instructions**: server and test account **[key]** and the steps from `reviewers.md`.
5. **Distribution**: free, all regions.
6. **Submit for review**. Untick automatic publishing to choose the moment yourself (within 30 days).
   Access to all websites can make the review take longer.

### Firefox Add-ons **[account]**

1. **Submit a New Add-on**, **On this site**, choose the Firefox ZIP. The validator shows the two
   warnings `reviewers.md` explains, and no error. Platforms: Firefox and Firefox for Android.
2. Source code: **Yes**, the source package from above.
3. Name and summary as in `_locales`, the description from `listing/` in both languages, category
   Privacy & Security, license AGPL-3.0, the support address as above. Not experimental, no payment
   needed. Privacy policy: paste the text of `docs/datenschutz.md`.
4. **Notes for reviewers**: `reviewers.md` with the test account **[key]**.
5. **Submit version**, then add the screenshots on the listing's page: only `1-popup` and
   `4-warning`. Filling in and saving do not work in Firefox.

### Afterwards

Answer the reviewers' mails. Once an extension is public, add its link to `docs/extension.md` and the
README, change the release note in `release.yml` (“loaded by hand until it is in the stores”) and
tick the item in `BAULISTE.md`.

## Sources

Checked on 24 December 2026.

- Mozilla, read in full in the source of extensionworkshop.com
  ([mozilla/extension-workshop](https://github.com/mozilla/extension-workshop) at `ea3fd35`):
  [policies](https://extensionworkshop.com/documentation/publish/add-on-policies/),
  [data consent](https://extensionworkshop.com/documentation/develop/firefox-builtin-data-consent/),
  [source code](https://extensionworkshop.com/documentation/publish/source-code-submission/),
  [submitting](https://extensionworkshop.com/documentation/publish/submitting-an-add-on/),
  [listing](https://extensionworkshop.com/documentation/develop/create-an-appealing-listing/)
  (summary 250 characters, pictures 1280 × 800).
- Google: developer.chrome.com could not be opened, so these come from search excerpts of the current
  pages and from the archived source of December 2023
  ([GoogleChrome/developer.chrome.com](https://github.com/GoogleChrome/developer.chrome.com)):
  [images](https://developer.chrome.com/docs/webstore/images),
  [description](https://developer.chrome.com/docs/extensions/reference/manifest/description)
  (132 characters), name (75 characters),
  [privacy fields](https://developer.chrome.com/docs/webstore/cws-dashboard-privacy),
  [policies](https://developer.chrome.com/docs/webstore/program-policies/policies) (Limited Use,
  2-Step Verification),
  [July 2026](https://developer.chrome.com/blog/cws-policy-updates-2026) (disclosure) and
  [December 2026](https://developer.chrome.com/blog/cws-updates-dec-2026) (new privacy fields),
  [registration](https://developer.chrome.com/docs/webstore/register),
  [traders](https://developer.chrome.com/docs/webstore/program-policies/trader-verification-faq).
- Not confirmed, look at the form: the amount of Chrome's fee, the longest description Chrome takes,
  the exact names of the data categories and store categories, whether the test instructions have a
  limit.
