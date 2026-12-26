/**
 * What the development build changes against the store build. Pure functions over app.json and package.json: dev-build.ts applies
 * them to a copy of the project outside the repo. The repo's own files stay as they are, so the production fingerprint
 * (runtimeVersion, docs/ota.md) cannot move and a store build cannot contain the dev client. This file is part of the build key.
 */
export type Platform = 'ios' | 'android';
/** What a saved build runs on; the name of its directory starts with it. */
export type Slot = 'ios-simulator' | 'ios-device' | 'android';

type Json = Record<string, any>;

/** Exact version, bumped together with the Expo SDK (`bunx expo install expo-dev-client --check` in a scratch project names it). */
export const DEV_CLIENT_VERSION = '57.0.22';
export const DEV_ID = 'com.joyodigitama.joyofit.dev';
export const DEV_NAME = 'JoyoFit Dev';
/** Registered by expo-dev-client as `exp+<slug>`; the store app does not have it. */
export const DEV_CLIENT_SCHEME = 'exp+joyofit';
/** Info.plist key that carries the key of the build, to see whether the installed app is the wanted one. */
export const KEY_PLIST = 'JoyoFitDevKey';

export function devAppJson(appJson: Json, slot: Slot, key: string): Json {
  const out = structuredClone(appJson);
  const expo = out.expo;
  expo.name = DEV_NAME;
  expo.ios.bundleIdentifier = DEV_ID;
  expo.ios.infoPlist[KEY_PLIST] = key;
  expo.android.package = DEV_ID;
  // Firebase knows only the store package; its Gradle plugin fails on any other one.
  delete expo.android.googleServicesFile;
  // iOS picks one of two apps with the same scheme without asking, so on an iPhone `joyofit:` stays with the store app. Android asks.
  if (slot === 'ios-device') expo.scheme = 'joyofit-dev';
  // JS comes from Metro. A dev build must never pick up a published update.
  delete expo.runtimeVersion;
  expo.updates = { enabled: false };
  // iOS 27 kills an app built with Xcode 27 at launch without the scene lifecycle. SDK 58 has it by default.
  const buildProperties = expo.plugins.find((plugin: unknown) => Array.isArray(plugin) && plugin[0] === 'expo-build-properties');
  buildProperties[1].ios = { ...buildProperties[1].ios, enableSceneSupport: true };
  expo.plugins = [...expo.plugins, 'expo-dev-client'];
  return out;
}

export function devPackageJson(packageJson: Json): Json {
  const out = structuredClone(packageJson);
  out.dependencies['expo-dev-client'] = DEV_CLIENT_VERSION;
  return out;
}

/** Saved builds to delete: everything after the `keep` newest of one platform and target. */
export function buildsToPrune<T extends { slot: string; usedAt: number }>(builds: T[], slot: string, keep: number): T[] {
  return builds
    .filter((build) => build.slot === slot)
    .sort((a, b) => b.usedAt - a.usedAt)
    .slice(keep);
}
