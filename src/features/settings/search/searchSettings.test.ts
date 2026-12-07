import { describe, expect, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { i18n, LOCALES } from '@/i18n';

import { isVisible, normalize, searchSettings, type SettingsSearchContext } from './searchSettings';
import { SETTINGS_INDEX } from './settingsIndex';

const ios: SettingsSearchContext = { locale: 'id', os: 'ios', withWatch: true, signedIn: true };
const android: SettingsSearchContext = { ...ios, os: 'android' };

const titles = (query: string, ctx = ios) => searchSettings(query, ctx).map((r) => r.title);

describe('settings index', () => {
  test('every key exists in every language', () => {
    const missing: string[] = [];
    for (const entry of SETTINGS_INDEX) {
      const keys = [entry.titleKey, entry.titleKeyIos, ...entry.path, ...(entry.labels ?? []).map((l) => (typeof l === 'string' ? l : l.key))];
      for (const key of keys) {
        if (!key) continue;
        for (const lng of LOCALES) if (!i18n.exists(key, { lng })) missing.push(`${lng} ${key} (${entry.id})`);
      }
    }
    expect(missing).toEqual([]);
  });

  test('every route is a screen', () => {
    const app = join(import.meta.dir, '../../../app');
    const missing = SETTINGS_INDEX.filter((e) => e.href)
      .map((e) => e.href!)
      .filter((href) => !existsSync(join(app, `${href}.tsx`)) && !existsSync(join(app, href, 'index.tsx')));
    expect(missing).toEqual([]);
  });

  test('ids are unique and each entry opens something', () => {
    const ids = SETTINGS_INDEX.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(SETTINGS_INDEX.filter((e) => !e.href === !e.action).map((e) => e.id)).toEqual([]);
  });
});

describe('searchSettings', () => {
  test('an empty query finds nothing', () => {
    expect(searchSettings('   ', ios)).toEqual([]);
  });

  test('finds the background switch in Indonesian and English', () => {
    for (const query of ['latar belakang', 'background', 'tetap tersambung', 'keep in background']) {
      const results = searchSettings(query, ios);
      const hit = results.find((r) => r.title === 'Tetap tersambung di latar belakang');
      expect(hit?.subtitle).toBe('Lainnya › Pengaturan jam › Sinkron & latar belakang');
      expect(hit?.entry.href).toBe('/settings/sync');
    }
  });

  test('a word people use for the problem finds the screen that fixes it', () => {
    expect(titles('putus')).toContain('Sinkron & latar belakang');
    expect(titles('whatsapp')).toContain('Notifikasi & panggilan');
    expect(titles('dark mode')).toContain('Tampilan & bahasa');
  });

  test('ignores case and accents', () => {
    expect(normalize('  Notifikasi Café ')).toBe('notifikasi cafe');
    expect(titles('CUACA')).toContain('Cuaca');
  });

  test('a screen name match ranks above settings that only sit in it', () => {
    expect(titles('cuaca')[0]).toBe('Cuaca');
  });

  test('every word has to match', () => {
    expect(titles('cuaca zzzz')).toEqual([]);
  });

  test('shows only what this phone shows', () => {
    expect(titles('apple health', android)).not.toContain('Impor dari Apple Health');
    expect(titles('apple health', ios)).toContain('Impor dari Apple Health');
    expect(titles('cuaca', { ...ios, withWatch: false })).toEqual([]);
    expect(titles('hapus akun', { ...ios, signedIn: false })).toEqual([]);
    const entry = SETTINGS_INDEX.find((e) => e.id === 'notifications')!;
    expect(isVisible(entry, { os: 'ios', withWatch: false, signedIn: true })).toBe(false);
  });

  test('platform-only settings stay on their platform', () => {
    expect(titles('panggilan', ios).some((t) => /jawab/i.test(t))).toBe(false);
  });
});
