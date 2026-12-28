---
title: "Audit log: who did what and when"
description: >-
  Read, filter, check and export the audit log of your company in Kennwort, and accept the new state
  after a restored backup.
---

# Audit log { #audit-log }

Owners and admins see who did what and when, check that nothing was changed and export the log.

## Read the log { #protokoll }

**Settings → Company → Audit log** shows owners and admins the company's audit log: time,
person, action and what it was about, the newest first. Members do not see the item, and the
server does not hand the log out to them either. Who opened a single entry is not
in it.

### Filter and page through { #protokoll-filtern }

- **Filter**: period (whole days by your device's clock), person (who did something or whom it concerns), action
    and vault (including exports that contained all vaults).

    Your device filters itself: the server does not learn what you are looking for, and cannot use the filter to
    justify what it leaves out.

- **Page by page**: Kennwort first loads the newest 500 events, and older ones only when the filter,
  “Show more”, an export or “Check the whole log” needs them.
- **Names**: A name without an addition is signed with the company key. If nobody has signed
  it, “(name unconfirmed)” is next to it. Accounts and vaults your device does not know
  are shown with the beginning of their ID.

### What your device checks { #was-dein-gerat-pruft }

Your device recomputes the hash chain over everything loaded itself, also from one page to the next, and says under
**Check** how far it got: “All … events checked” only once the first event is included, otherwise the numbers from
and to.

If a line is missing, was changed or a signature does not match, it says **“The log is wrong.”** there in red, with
the number. In addition, your account remembers how long the log was and what it ended with.

If it is shorter or different the next time, the page reports that too, in addition to everything it finds in the
chain.

### Accept the new state { #neuen-stand-annehmen }

If the server was restored from a [backup](restore.md#wiederherstellen), the log is
shorter than or different from what your account knows. The message stays until you choose **Accept the new state**.

1. Ask whoever runs the server whether a backup was restored, and when.
2. If so: **Accept the new state**, read the dialog and confirm. It says how many events
   your account had seen and how many the server still shows, or from where on they may have been replaced.
3. If not: cancel. Then someone cut or rewrote the log, and once you have
   accepted, your account no longer reports it.

The button exists only if the chain itself is right back to the first event. It applies to your account on
all devices; other owners and admins decide for themselves. If the log gets shorter again after that,
the page reports it anew.

### What the check does not prove { #was-die-prufung-nicht-beweist }

Even if everything is green, you do not know

- whether something is missing at the end that this device does not know of yet: the server can
  hold back the newest events;
- whether the server wrote everything down and made nothing up: it writes most lines itself.
  Only exports, recoveries, renewed keys and opened emergency access were signed by a
  device;
- whether the times are right: they are the server's clock.

**“Signature cannot be checked”** means: your device does not know the key the line is signed with, or it is signed
with an older key of the account and comes after such a line, so nobody can tell whether that key still counted.

That happens when an account or its new keys are not confirmed yet or someone renewed them twice before they were
confirmed. It can also be a forgery; ask the person whether it was them. Under **Check** it says how many there
are, and then it does not turn green.

If the key at this point can only have been a different one, the page reports the line as wrong.

### Exporting the audit log { #protokoll-exportieren }

**As CSV** and **As JSON** write exactly the events of the filtered view to a file, including
those not shown yet, the oldest first. Before that, your device loads and checks the whole log. The
export itself is in the log, with the format and number of lines and signed by your device;
without this entry there is no file.

- **CSV** is for the spreadsheet. Cells that would be a formula there start with an
  apostrophe, so that a name like `=…` executes nothing.
- **JSON** also contains the filter, the result of the check and every event as it is in the
  chain. Unfiltered, the chain can be recomputed from it without Kennwort
  ([P-20](sicherheitsdesign.md#p-20-audit-log)).

If the log is wrong or a signature cannot be checked, the export is still available; the JSON states both. In the
CSV, the column `signature_check` says for each line `checked`, `unchecked` (cannot be checked), `wrong`, `unknown`
(the check did not get that far) or `none` (written by the server, without a signature).

Whether the chain is right is only in the JSON. If you lock Kennwort while the export is running, no file is
created.

