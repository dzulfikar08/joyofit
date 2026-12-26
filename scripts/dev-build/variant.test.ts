import { describe, expect, it } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { buildsToPrune, DEV_ID, devAppJson, devPackageJson, KEY_PLIST } from './variant';

const root = join(import.meta.dir, '../..');
const appJson = JSON.parse(readFileSync(join(root, 'app.json'), 'utf8'));
const packageJson = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

describe('store build', () => {
  // Either one would put the dev client into store builds and move the production runtimeVersion (docs/ota.md).
  it('has no dev client in package.json or app.json', () => {
    expect(JSON.stringify([packageJson.dependencies, packageJson.devDependencies, appJson])).not.toContain('expo-dev-');
  });
});

describe('devAppJson', () => {
  const dev = devAppJson(appJson, 'ios-simulator', 'abc');

  it('has its own id and name and leaves the input alone', () => {
    expect(dev.expo.ios.bundleIdentifier).toBe(DEV_ID);
    expect(dev.expo.android.package).toBe(DEV_ID);
    expect(dev.expo.ios.infoPlist[KEY_PLIST]).toBe('abc');
    expect(appJson.expo.ios.bundleIdentifier).toBe('com.joyodigitama.joyofit');
    expect(appJson.expo.plugins).not.toContain('expo-dev-client');
  });

  it('adopts the scene lifecycle without touching the store config', () => {
    const properties = (json: any) => json.expo.plugins.find((plugin: any) => plugin[0] === 'expo-build-properties')[1];
    expect(properties(dev).ios.enableSceneSupport).toBe(true);
    expect(properties(dev).android).toEqual(properties(appJson).android);
    expect(properties(appJson).ios).toBeUndefined();
  });

  it('never receives published updates', () => {
    expect(dev.expo.updates).toEqual({ enabled: false });
    expect(dev.expo.runtimeVersion).toBeUndefined();
  });

  it('leaves joyofit: links to the store app on an iPhone', () => {
    expect(dev.expo.scheme).toBe('joyofit');
    expect(devAppJson(appJson, 'ios-device', 'abc').expo.scheme).toBe('joyofit-dev');
  });
});

it('devPackageJson adds only the dev client', () => {
  const { 'expo-dev-client': version, ...rest } = devPackageJson(packageJson).dependencies;
  expect(version).toMatch(/^\d+\.\d+\.\d+$/);
  expect(rest).toEqual(packageJson.dependencies);
});

it('buildsToPrune keeps the newest of the slot and ignores other slots', () => {
  const builds = [1, 2, 3].map((usedAt) => ({ slot: 'ios-simulator', usedAt }));
  expect(buildsToPrune([...builds, { slot: 'android', usedAt: 0 }], 'ios-simulator', 2)).toEqual([builds[0]]);
});
