// Finds screens and settings for the search box on Lainnya. Pure apart from reading translations, so it is tested without a device.
import { getT, LOCALES, type Locale } from '@/i18n';

import { SETTINGS_INDEX, SETTINGS_ROOT_TITLE, type Os, type SettingsScreenEntry } from './settingsIndex';

export interface SettingsSearchContext {
  locale: Locale;
  os: Os;
  /** The hub shows the watch rows (a watch is paired, or presence is not known yet). */
  withWatch: boolean;
  signedIn: boolean;
}

export interface SettingsSearchResult {
  /** Unique within one result list. */
  key: string;
  entry: SettingsScreenEntry;
  /** The screen's name, or the setting's label when the match was a setting inside it. */
  title: string;
  /** Where to find it: "Lainnya › Pengaturan jam › Sinkron & latar belakang". */
  subtitle: string;
}

export const MAX_RESULTS = 40;

/** Lower case without accents, so "Notifikasi" matches "notifikasi" and "café" matches "cafe". */
export function normalize(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim();
}

function translate(locale: Locale, key: string): string {
  const [ns, ...rest] = key.split(':');
  return getT(locale, ns as never)(rest.join(':') as never) as unknown as string;
}

/** Visible on this phone right now, like the hub row it stands for. */
export function isVisible(entry: SettingsScreenEntry, ctx: Pick<SettingsSearchContext, 'os' | 'withWatch' | 'signedIn'>): boolean {
  if (entry.os && entry.os !== ctx.os) return false;
  if (entry.needsWatch && !ctx.withWatch) return false;
  if (entry.needsSignIn && !ctx.signedIn) return false;
  return true;
}

function titleKey(entry: SettingsScreenEntry, os: Os): string {
  return os === 'ios' && entry.titleKeyIos ? entry.titleKeyIos : entry.titleKey;
}

/** How well one token hits one text: 3 at the start of a word, 2 inside one, 0 not at all. */
function hit(token: string, text: string): number {
  if (!text.includes(token)) return 0;
  return ` ${text}`.replace(/[^\p{L}\p{N}]+/gu, ' ').includes(` ${token}`) ? 3 : 2;
}

interface Candidate {
  key: string;
  entry: SettingsScreenEntry;
  /** The row's own text in every language (normalized). */
  primary: string[];
  /** The screen it sits in, the path above and the extra terms (normalized). */
  context: string[];
  title: string;
  subtitle: string;
  /** A setting inside a screen; only listed when its own text matched. */
  isLabel: boolean;
}

function allLocales(key: string, os: Os, entry?: SettingsScreenEntry): string[] {
  const keys = entry ? [titleKey(entry, os), entry.titleKey] : [key];
  return [...new Set(LOCALES.flatMap((locale) => keys.map((k) => normalize(translate(locale, k)))))];
}

function candidates(ctx: SettingsSearchContext): Candidate[] {
  const out: Candidate[] = [];
  const root = translate(ctx.locale, SETTINGS_ROOT_TITLE);
  for (const entry of SETTINGS_INDEX) {
    if (!isVisible(entry, ctx)) continue;
    const screenTitle = translate(ctx.locale, titleKey(entry, ctx.os));
    const path = [root, ...entry.path.map((key) => translate(ctx.locale, key))];
    const screenTexts = allLocales(entry.titleKey, ctx.os, entry);
    const pathTexts = entry.path.flatMap((key) => allLocales(key, ctx.os));
    const terms = (entry.terms ?? []).map(normalize);
    out.push({
      key: entry.id,
      entry,
      primary: screenTexts,
      context: [...pathTexts, ...terms],
      title: screenTitle,
      subtitle: path.join(' › '),
      isLabel: false,
    });
    for (const label of entry.labels ?? []) {
      const { key, os } = typeof label === 'string' ? { key: label, os: undefined } : label;
      if (os && os !== ctx.os) continue;
      out.push({
        key: `${entry.id}/${key}`,
        entry,
        primary: allLocales(key, ctx.os),
        context: [...screenTexts, ...pathTexts, ...terms],
        title: translate(ctx.locale, key),
        subtitle: [...path, screenTitle].join(' › '),
        isLabel: true,
      });
    }
  }
  return out;
}

/** Every token has to hit the row's text or its context; hits on the row's own text weigh more. Null when it does not match. */
function score(tokens: readonly string[], candidate: Candidate): { total: number; own: number } | null {
  let total = 0;
  let own = 0;
  for (const token of tokens) {
    const ownHit = Math.max(0, ...candidate.primary.map((text) => hit(token, text)));
    const contextHit = Math.max(0, ...candidate.context.map((text) => hit(token, text)));
    if (ownHit === 0 && contextHit === 0) return null;
    own += ownHit;
    total += ownHit > 0 ? ownHit * 2 : contextHit;
  }
  return { total, own };
}

export function searchSettings(query: string, ctx: SettingsSearchContext): SettingsSearchResult[] {
  const tokens = normalize(query).split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return [];
  const scored: { candidate: Candidate; total: number; order: number }[] = [];
  candidates(ctx).forEach((candidate, order) => {
    const s = score(tokens, candidate);
    if (!s) return;
    // A setting found only through its screen's name adds nothing to the screen's own row.
    if (candidate.isLabel && s.own === 0) return;
    scored.push({ candidate, total: s.total, order });
  });
  scored.sort((a, b) => b.total - a.total || a.order - b.order);
  const seen = new Set<string>();
  const results: SettingsSearchResult[] = [];
  for (const { candidate } of scored) {
    // A section title that repeats its screen's name ("Cuaca" in Cuaca) shows once.
    const dedupe = `${normalize(candidate.title)}|${candidate.entry.id}`;
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);
    results.push({ key: candidate.key, entry: candidate.entry, title: candidate.title, subtitle: candidate.subtitle });
    if (results.length >= MAX_RESULTS) break;
  }
  return results;
}
