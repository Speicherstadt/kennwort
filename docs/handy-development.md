---
title: "Build the Android and iOS app"
description: >-
  Build the Kennwort phone app, set up iOS AutoFill on a Mac and run the checks on a real phone that
  no automated test covers.
---

# Building and testing the phone app { #handy-development }

For developers: build the Android and iOS app, set up iOS AutoFill and check on a real phone before a release.

## Building it yourself { #selbst-bauen }

The app is a Tauri 3 app (3.0.0-alpha.7) in `apps/mobile`.

The app builds from the repository:

```sh
bun install
bun run --cwd apps/mobile build          # web app in mode "mobile" to apps/mobile/dist
bun run --cwd apps/mobile android:debug  # debug APK, needs Android SDK, NDK and Rust
cd apps/mobile/src-tauri && cargo test --lib --no-default-features  # rules for the server, without SDK
cd apps/mobile/src-tauri/gen/android && ./gradlew testUniversalDebugUnitTest  # autofill logic, after the APK build
```

## Android tools and CI { #android-werkzeuge }

For Android you need Rust with the targets `aarch64-linux-android` and `x86_64-linux-android`, the Android SDK
(`ANDROID_HOME`), the NDK (`NDK_HOME`) and a JDK 17 or later.

The “Android” workflow on GitHub builds the debug APK on every change to `apps/mobile` and at the push of a button
(**Actions → Android → Run workflow**); the APK is then attached to the run as an artifact. It is signed with
Gradle's debug key and meant only for testing.

The same run executes the unit tests of the autofill service and of unlocking with fingerprint or face.

The “Android emulator” workflow starts an Android emulator at night and at the push of a button, selects Kennwort
as the autofill service and checks that a sign-in form gets the suggestion and that nothing is filled in before
unlocking, and that without an enrolled finger no key is made; it does not hold up a merge.

Filling after unlocking is checked before a release by a person on a real phone.

## Check fingerprint and face before a release { #pruefen-fingerabdruck }

Fingerprint and face need a real phone with Android 11 or later, too. A person checks before a release:

1. Turn it on, lock, and unlock with the finger; cancel once and type the passphrase instead.

    Lock again and press the home button while Android's dialog is up: back in the app, it asks again or shows the
    button, and the passphrase works.

2. Tap with a finger the phone does not know until Android locks the sensor: the lock screen says so,
   and the passphrase works.
3. Restart the phone: the passphrase is needed, then Android asks for the finger, then the finger unlocks.
4. Enrol another finger in Android's settings: the lock screen says so, and it is off. Turn it on
   again and remove all fingers and faces, then once more and switch off the screen lock: off both times.
5. Turn it on again and off in the settings, lock: the app asks for the passphrase alone.
6. Turn it on again, lock, and switch to flight mode: the finger opens the entries to read. Switch
   flight mode off: within half a minute the app is online again.
7. Lock, switch to flight mode, unlock with the finger, sign the phone out from another device and switch flight
    mode off: the app locks within half a minute and says that the phone was signed out.

    The finger no longer opens Kennwort.

8. Turn it on again and change the passphrase, on the phone and once on another device: off both times,
   and only the new passphrase unlocks.
9. Turn it on again, open a sign-in form in another app, choose **Fill with Kennwort** and unlock with
   the finger.
10. The 7 days: setting the phone's clock changes nothing, as the app counts the time since boot, and that is worth
    trying: the finger still unlocks.

    To see the period end without waiting, build a debug APK with `PASSPHRASE_EVERY_MS` in
    `apps/web/src/mobile/biometric.ts` set to a few minutes: it asks for the passphrase after that. This checks the
    rule on the phone, not the number; a test checks the 7 days. Otherwise leave the phone on for 7 days without
    typing the passphrase.

## Check camera and links before a release { #pruefen-kamera }

The camera and links to websites need a real phone as well. A person checks before a release:

1. Edit a login, tap **Scan QR code → Use camera**: Android asks, and after allowing it the picture appears and
   a setup code is read. Close the dialog: Android's camera dot goes out.
2. Take the permission away in Android's settings, scan again and refuse twice (Android 11 or later):
   each time the message appears, and **Choose image** reads a screenshot of the code. A third time the message comes without a question.
3. Allow it again in the settings: the camera works without another question.
4. Tap the website of an entry: it opens in the phone's browser, and Kennwort stays as it was.

## iOS on a Mac { #ios-auf-einem-mac }

No automatic run builds the iOS app; a human does that on a Mac. The project in
`apps/mobile/src-tauri/gen/apple` was created from Tauri's template but has never been built.
On the Mac:

1. Install Xcode, the Xcode command line tools, [XcodeGen](https://github.com/yonaskolb/XcodeGen),
   Bun and Rust with `rustup target add aarch64-apple-ios aarch64-apple-ios-sim`.
2. In the repository `bun install`, then in `apps/mobile` `bun run tauri ios init`. This generates the
   Xcode project anew from `project.yml`; check changes against the state in the repository and take
   over only what is wanted.
3. `bun run tauri ios dev` starts the app in the simulator, `bun run tauri ios build` builds it.
4. In Xcode, choose the team for signing (`bundle.iOS.developmentTeam` in
   `src-tauri/tauri.conf.json`) and create the bundle ID `app.kennwort` in the Apple account.

## Building iOS AutoFill { #ios-autofill-bauen }

The AutoFill extension (credential provider) is fully written in
`apps/mobile/plugins/autofill/ios` but has never been compiled: without a Mac there is neither Xcode nor
a Swift compiler in the automatic run. It uses the same bridge as the Android autofill service
(see “Autofill on iOS” in the [project plan](https://github.com/Speicherstadt/kennwort/blob/main/docs/plan.md)). Three parts:

- `KennwortAutofillCore`: a Swift package with the rules (build the request, host from the
  service identifiers, check the answer strictly, handoff through the App Group) and its tests.
- `Plugin`: the app's Tauri plugin. `src-tauri/build.rs` links it in itself when building for
  iOS; there is nothing to do for it in Xcode.
- `Extension`: the extension's view controller with `Info.plist` and entitlements.

On the Mac, after the steps above:

1. Run the tests of the core: in `apps/mobile/plugins/autofill/ios/KennwortAutofillCore`
   `swift test`. On the Mac this also runs the tests of the sealing with CryptoKit.
2. Create the target: open the Xcode project from `apps/mobile/src-tauri/gen/apple`, **File → New → Target… → iOS →
    AutoFill Credential Provider Extension**, name `KennwortAutofill`, language Swift, bundle ID
    `app.kennwort.autofill`, **Embed in Application** `kennwort_mobile_iOS`.

    Delete the files Xcode creates for it (view controller, storyboard, `Info.plist`, entitlements) and instead add
    the three from `apps/mobile/plugins/autofill/ios/Extension` to the target with **Add Files… → Reference files
    in place**.

3. Link the core: **File → Add Package Dependencies… → Add Local…**, choose the folder
   `KennwortAutofillCore` and add the products `KennwortAutofillCore` and
   `KennwortAutofillApple` to the target `KennwortAutofill` (not to the app, which gets them
   through the plugin).
4. Settings of the target `KennwortAutofill`:
   - **General**: Minimum Deployments iOS 17.0.
   - **Build Settings**: `INFOPLIST_FILE` to `…/Extension/Info.plist`,
     `CODE_SIGN_ENTITLEMENTS` to `…/Extension/KennwortAutofill.entitlements` (paths relative to the
     project), `GENERATE_INFOPLIST_FILE` to `NO`.
   - **Signing & Capabilities**: the same team as the app, **AutoFill Credential Provider** and
     **App Groups** with `group.app.kennwort`.
5. For the app (`kennwort_mobile_iOS`), also turn on **App Groups** with
   `group.app.kennwort` under **Signing & Capabilities**; the app's entitlements already carry the
   group. In the Apple account, create the app ID `app.kennwort.autofill` and the App Group.
6. The extension's `Info.plist` already carries what iOS reads: `NSExtensionPointIdentifier`
   `com.apple.authentication-services-credential-provider-ui`, `NSExtensionPrincipalClass`
   `$(PRODUCT_MODULE_NAME).CredentialProviderViewController` and under `NSExtensionAttributes` →
   `ASCredentialProviderExtensionCapabilities` `ProvidesPasswords` = YES, `ProvidesPasskeys` = NO.
   Change none of this without adapting the security design.
7. Build it and bring it to a device or the simulator: `bun run tauri ios dev` or in Xcode
   **Product → Run** with the app's scheme.
8. Turn it on: **Settings → General → AutoFill & Passwords** (before iOS 18:
   **Settings → Passwords → Password Options**) and choose **Kennwort** there.
9. Try it out: in Safari, open a sign-in page over https, tap the password field, and above the keyboard choose
    **Passwords** and then **Kennwort**.

    The extension asks you to switch to Kennwort; unlock there, choose the entry and jump back with the arrow at
    the top left. Username and password are then in the form. **Don't fill** cancels.

What the extension deliberately does not do: it never fills without a choice in the app, suggests
nothing above the keyboard (no entries in iOS's store) and puts no key in the
keychain. Passkeys come later.

