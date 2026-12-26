# Development build ("JoyoFit Dev")

Written 2026-12-26. A debug build with the dev client that takes its JS from Metro. It stays installed; it is rebuilt only when native
code changed.

```
bun scripts/dev-build.ts              # iOS simulator: reuse or build, install, start Metro, open the app
bun scripts/dev-build.ts --status     # does a saved build match this checkout? builds nothing
bun scripts/dev-build.ts android      # Android phone or emulator (needs ANDROID_HOME)
bun scripts/dev-build.ts ios --device # iPhone (see "On an iPhone")
```

`bun scripts/dev-build.ts --help` lists the other options. It needs `bun install --frozen-lockfile` first; `brew install ccache` is optional.

## When a rebuild is needed

| Change | Rebuild? |
| --- | --- |
| Screens, logic, styles, translations, images used from JS | no, hot reload |
| A JS-only dependency | no, restart Metro |
| Swift, Kotlin, Java or podspec/Gradle files in `modules/`, `targets/` | yes, only for the platform touched |
| `plugins/`, `patches/`, a native dependency, the Expo SDK | yes |
| `app.json`: permissions, plugins, icons, splash, schemes, usage texts | yes |
| `app.json`: `version`, `buildNumber`, `extra`; `package.json` scripts; `eas.json`; `.gitignore` | no |
| Another Xcode version, `scripts/dev-build/variant.ts` | yes |

The command decides this itself with `@expo/fingerprint`, the same hash as the OTA runtimeVersion minus the rows that say "no".

## How it works

- The build runs in a copy of the project under `~/Library/Caches/joyofit-dev/work` (`~/.cache` on Linux). The repo gets no `ios/`, `android/`
  or `expo-dev-client`, so **the production runtimeVersion does not move and no store build can contain the dev client**.
  `scripts/dev-build/variant.test.ts` (in CI) fails when somebody adds it to `package.json` or `app.json`.
- `scripts/dev-build/variant.ts` is the whole difference with the store app. Bump `DEV_CLIENT_VERSION` there with each Expo SDK.
- Saved builds are in `builds/` (about 190 MB each), the two newest per platform; all worktrees share them. The copy (6.5 GB) is
  deleted after a successful build and left after a failed one, next to the logs.
- Expo's own `buildCacheProvider` is not used: its key in `app.json` is part of the production fingerprint, and it only covers `expo run`.

## ccache

On when `ccache` is installed, off with `--no-ccache`, capped at 2 GB. `USE_CCACHE=1`, the React Native switch, was not enough here:

- Xcode 27 does not pass `CCACHE_BINARY` to the compiler wrapper, which then runs plain clang and says nothing. The script exports it.
- The widget target has no pods, so it cannot find the wrapper. The script passes `REACT_NATIVE_PATH`.
- ccache keys on `LC_*`, `CPATH` and `SDKROOT`, which differ between shells. The script removes them.

Check that it works: `ccache -s` after a build must show calls. Android: React Native's CMake files, Reanimated and Worklets look for `ccache`
themselves; not measured.

### Timings

Mac mini M6 16 GB, Xcode 27.3, 2026-12-26, iOS simulator (arm64), 6 jobs, `nice`, one run each:

| | xcodebuild | with copy, prebuild and pods |
| --- | --- | --- |
| Clean, no ccache | 158.7 s | 194 s |
| Clean, empty ccache (filling it) | 198.3 s | 225 s |
| Clean, warm ccache (825 of 825 hits) | 60.6 s | 84 s |

| | |
| --- | --- |
| Saved build, command to first screen (simulator running, Metro cache warm) | 8.3 s |
| Save to screen, 6 edits | 0.4 to 0.9 s (one screenshot takes 0.44 s, so this is an upper bound) |

React Native itself comes prebuilt; ccache saves the C++ and Objective-C of the other libraries. Swift is compiled every time.
Keeping the native project between builds instead of deleting it: 54.5 s against 60.6 s.

## What differs from the store app

Its id is `com.joyodigitama.joyofit.dev`, so it has its own data and installs next to the store app.

| | In the dev app |
| --- | --- |
| Sign in with Apple | works once the JoyoRogo server with the dev id in `APPLE_BUNDLE_IDS` is deployed (joyorogo PR #56), refused before. On iOS there is no other sign-in |
| Google sign-in (Android) | the native picker fails (package and debug key are not registered) and falls back to the browser |
| Purchases | no products: they belong to the store id |
| Push | none: the server sends to the store id; on Android `google-services.json` is left out. Local notifications work |
| OTA updates | off |
| Rest timer widget | included, as `...dev.resttimer` |
| Apple Health | own permissions and own samples: the store app would import them as another app's |
| Watch app (JoyoNavi) | the watch knows the phone app by its package, so expect no connection |
| Watch pairing | use one of the two apps at a time with a watch; they do not share the pairing |
| `joyofit:` links | open the store app on an iPhone; in the simulator and on Android the dev app has them too |
| Scene lifecycle | on (`enableSceneSupport`): iOS 27 kills apps built with Xcode 27 without it |

Test the refused parts with TestFlight or an internal Play build.

**Store builds and Xcode 27.** The same setting is missing in `app.json`. `release-ios.yml` takes `latest-stable`; once the runner
has Xcode 27, `mac-build.sh` stops the release with its scene check. Add `ios.enableSceneSupport` together with a store release of
both apps: it moves the runtimeVersion of iOS and of Android (measured 2026-12-26), so older installs stop getting OTA updates.

## On an iPhone

Not run on a phone yet. The app id `com.joyodigitama.joyofit.dev` and its development profile exist since 2026-12-26 (valid one year); the
widget uses the team's wildcard profile. A phone that is not in the Apple account yet, or an expired profile, needs one build with
`--allow-signing`: Xcode then registers the connected phone and renews the profiles, with the App Store Connect key of `scripts/ios/mac-build.sh`.

- Xcode takes the signing certificate from any keychain in the search list (`security list-keychains`). When that keychain is locked, a
  password prompt opens and the build waits for it. Unlock it first: `security unlock-keychain ~/Library/Keychains/login.keychain-db`.
- Phone and Mac must be on the same network. The first time, open the app and allow the local network, then run the command again.

## Clean up

`rm -rf ~/Library/Caches/joyofit-dev` and `ccache -C`. Nothing else is written outside the repo's `node_modules`.
