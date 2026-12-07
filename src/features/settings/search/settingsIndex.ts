// What the search box on Lainnya can find: every screen reachable from there, and the switches and settings inside each one.
// Titles and labels are i18n keys (`ns:key`), so a result reads exactly like the row the person will see; the search matches them in every
// language, so "background" finds "Tetap tersambung di latar belakang". `terms` are extra words people type that the screen never shows.
// When a screen gains a setting, add its label key here (searchIndex.test.ts checks every key and route exists).

import type { IconName } from '@/components/IconChip';
import type { Tint } from '@/theme/themes';

export type Os = 'ios' | 'android';

/** Hub rows that do something other than open a route. */
export type SettingsAction = 'guide' | 'joyoAi' | 'signOut' | 'deleteAccount';

export interface SettingsLabel {
  key: string;
  os?: Os;
}

export interface SettingsScreenEntry {
  id: string;
  /** A route under src/app, or an action the hub runs. */
  href?: string;
  action?: SettingsAction;
  titleKey: string;
  /** The title on this platform when it differs. */
  titleKeyIos?: string;
  /** Where the screen sits, as titles from Lainnya down (Lainnya itself is implied). */
  path: readonly string[];
  icon: IconName;
  tint?: Tint;
  labels?: readonly (string | SettingsLabel)[];
  terms?: readonly string[];
  os?: Os;
  /** Shown only when the person has (or may have) a watch, like the hub row. */
  needsWatch?: boolean;
  /** Shown only when signed in. */
  needsSignIn?: boolean;
}

const MORE = 'settings:index.title';
const WATCH_SETTINGS = 'settings:hub.groups.watchSettings';
const ADVANCED = 'settings:screens.advanced';

export const SETTINGS_INDEX: readonly SettingsScreenEntry[] = [
  {
    id: 'account',
    href: '/settings/akun',
    titleKey: 'settings:screens.akun',
    path: [],
    icon: 'person-circle',
    labels: [
      'settings:cloud.title',
      'settings:cloud.autoSync',
      'settings:cloud.wifiOnly',
      'settings:cloud.syncNow',
      'settings:cloud.manageSubscription',
      'settings:account.photo.title',
    ],
    terms: ['login', 'masuk', 'sign in', 'pro', 'langganan', 'subscription', 'cloud', 'backup', 'cadangan', 'foto profil'],
  },
  {
    id: 'coach',
    href: '/coach',
    titleKey: 'settings:screens.coach',
    path: ['settings:hub.groups.coach'],
    icon: 'flash',
    tint: 'workouts',
    terms: ['rencana latihan', 'training plan', 'program'],
  },
  {
    id: 'joyo-ai',
    action: 'joyoAi',
    titleKey: 'settings:screens.joyoAi',
    path: ['settings:hub.groups.coach'],
    icon: 'chatbubbles',
    tint: 'link',
    terms: ['ai', 'chat', 'tanya'],
  },
  {
    id: 'ai-privacy',
    href: '/settings/ai-consent',
    titleKey: 'ai:screens.consent',
    path: ['settings:hub.groups.coach'],
    icon: 'shield-checkmark',
    tint: 'link',
    terms: ['privasi', 'privacy', 'data'],
  },
  {
    id: 'profile',
    href: '/settings/profile',
    titleKey: 'settings:screens.profile',
    path: ['settings:hub.groups.body'],
    icon: 'person',
    labels: ['settings:profile.weight', 'settings:profile.height', 'settings:profile.birthYear', 'settings:profile.steps'],
    terms: ['berat badan', 'tinggi badan', 'umur', 'usia', 'age'],
  },
  { id: 'scale', href: '/settings/scale', titleKey: 'settings:screens.scale', path: ['settings:hub.groups.body'], icon: 'scale-outline', terms: ['scale', 'berat'] },
  { id: 'thermometer', href: '/settings/thermometer', titleKey: 'settings:screens.thermometer', path: ['settings:hub.groups.body'], icon: 'thermometer-outline', terms: ['suhu', 'temperature'] },
  {
    id: 'cycling',
    href: '/settings/cycling',
    titleKey: 'cycling:settings.title',
    path: ['settings:hub.groups.body'],
    icon: 'bicycle',
    labels: ['bikecomp:settings.link.row'],
    terms: ['sepeda', 'gowes', 'bike', 'ftp', 'power'],
  },
  { id: 'hr-zones', href: '/settings/hr-zones', titleKey: 'settings:screens.hrZones', path: ['settings:hub.groups.body'], icon: 'pulse', tint: 'heart', terms: ['heart rate', 'detak jantung', 'max hr'] },
  {
    id: 'goals',
    href: '/settings/goals',
    titleKey: 'settings:screens.goals',
    path: ['settings:hub.groups.body'],
    icon: 'flag',
    needsWatch: true,
    labels: [
      'settings:goals.fields.steps',
      'settings:goals.fields.calories',
      'settings:goals.fields.exercise',
      'settings:goals.fields.stand',
      'settings:goals.reminders.progress',
      'settings:goals.reminders.reached',
      'settings:goals.reminders.stand',
    ],
    terms: ['langkah', 'steps', 'kalori', 'calories', 'berdiri'],
  },
  { id: 'cycle', href: '/settings/cycle', titleKey: 'settings:screens.cycle', path: ['settings:hub.groups.body'], icon: 'calendar', tint: 'heart', terms: ['menstruasi', 'period', 'haid'] },
  { id: 'gear', href: '/settings/gear', titleKey: 'settings:screens.gear', path: ['settings:hub.groups.body'], icon: 'footsteps', tint: 'workouts', terms: ['sepatu', 'shoes', 'gear'] },

  { id: 'watch', href: '/watch', titleKey: 'settings:hub.groups.watch', path: [], icon: 'watch', terms: ['jam', 'band', 'pair', 'pasangkan', 'sambungkan', 'connect', 'bluetooth'] },
  { id: 'watch-faces', href: '/watch/faces', titleKey: 'watch:hub.faces', path: ['settings:hub.groups.watch'], icon: 'color-palette', terms: ['watchface', 'watch face', 'wajah jam', 'tampilan jam'] },
  { id: 'watch-photos', href: '/watch/photos', titleKey: 'watch:hub.photo', path: ['settings:hub.groups.watch'], icon: 'images', terms: ['foto', 'photo', 'gambar'] },
  { id: 'watch-alarms', href: '/watch/alarms', titleKey: 'watch:hub.alarms', path: ['settings:hub.groups.watch'], icon: 'alarm', terms: ['alarm', 'bangun', 'wake'] },
  { id: 'routes', href: '/routes', titleKey: 'routes:hub.title', path: ['settings:hub.groups.watch'], icon: 'trail-sign', terms: ['gpx', 'rute', 'route', 'navigasi'] },

  {
    id: 'sync',
    href: '/settings/sync',
    titleKey: 'settings:screens.sync',
    path: [WATCH_SETTINGS],
    icon: 'sync',
    needsWatch: true,
    labels: [
      'settings:background.title',
      'settings:background.stay',
      'settings:background.autoReconnect',
      'settings:background.interval',
      'settings:background.limits.title',
      'settings:background.limits.battery',
      'settings:heartRate.title',
      'settings:heartRate.continuous',
      'settings:heartRate.spo2',
      'settings:heartRate.sleep',
      'settings:stress.label',
      'settings:history.title',
    ],
    terms: [
      'putus',
      'terputus',
      'koneksi',
      'disconnect',
      'reconnect',
      'nyambung',
      'tersambung',
      'connected',
      'bluetooth',
      'keep in background',
      'baterai',
      'battery',
      'stres',
      'spo2',
      'oksigen',
    ],
  },
  {
    id: 'notifications',
    href: '/settings/notifications',
    titleKey: 'settings:screens.notifications',
    path: [WATCH_SETTINGS],
    icon: 'notifications',
    needsWatch: true,
    labels: [
      { key: 'settings:notifications.forward', os: 'android' },
      { key: 'settings:notifications.access', os: 'android' },
      'settings:notifications.morning',
      { key: 'settings:notifications.ios.show', os: 'ios' },
      { key: 'settings:notifications.ios.shared', os: 'ios' },
      'settings:phone.title',
      { key: 'settings:phone.showCalls', os: 'android' },
      { key: 'settings:phone.answerCalls', os: 'android' },
      { key: 'settings:phone.callControl', os: 'android' },
      { key: 'settings:phone.contacts', os: 'android' },
      { key: 'settings:phone.callLog', os: 'android' },
      'settings:phone.findPhone',
      'settings:phone.gps',
    ],
    terms: ['whatsapp', 'wa', 'telepon', 'telpon', 'call', 'sms', 'pesan', 'message', 'cari hp', 'find phone'],
  },
  {
    id: 'notification-apps',
    href: '/settings/notification-apps',
    titleKey: 'settings:index.rows.notificationApps.title',
    path: [WATCH_SETTINGS, 'settings:screens.notifications'],
    icon: 'apps',
    needsWatch: true,
    terms: ['whatsapp', 'wa', 'instagram', 'telegram'],
  },
  { id: 'quick-replies', href: '/settings/quick-replies', titleKey: 'settings:screens.quickReplies', path: [WATCH_SETTINGS, 'settings:screens.notifications'], icon: 'chatbubble-ellipses', needsWatch: true, terms: ['balas', 'reply'] },
  {
    id: 'weather',
    href: '/settings/weather',
    titleKey: 'settings:screens.weather',
    path: [WATCH_SETTINGS],
    icon: 'partly-sunny',
    needsWatch: true,
    labels: ['settings:weather.send', 'settings:weather.city', 'settings:weather.updateNow'],
    terms: ['weather', 'kota', 'lokasi'],
  },
  {
    id: 'safety',
    href: '/settings/safety',
    titleKey: 'settings:screens.safety',
    path: [WATCH_SETTINGS],
    icon: 'shield-checkmark',
    tint: 'heart',
    needsWatch: true,
    labels: ['settings:safety.fallTitle', 'settings:safety.sosTitle', 'settings:safety.sleepTitle', 'settings:safety.detect', 'settings:safety.sosSwitch'],
    terms: ['sos', 'darurat', 'emergency', 'jatuh', 'fall', 'apnea'],
  },
  { id: 'meals', href: '/settings/meals', titleKey: 'settings:screens.meals', path: [WATCH_SETTINGS], icon: 'restaurant', needsWatch: true, labels: ['settings:meals.title'], terms: ['makan', 'food', 'meal'] },

  {
    id: 'sources',
    href: '/settings/sources',
    titleKey: 'settings:sources.title',
    path: ['settings:hub.groups.connections'],
    icon: 'swap-horizontal',
    tint: 'link',
    terms: ['sumber data', 'source'],
  },
  {
    id: 'health',
    href: '/settings/health',
    titleKey: 'settings:screens.health',
    titleKeyIos: 'settings:screens.healthIos',
    path: ['settings:hub.groups.connections', 'settings:sources.title'],
    icon: 'heart',
    tint: 'heart',
    labels: ['settings:healthyLiving.title'],
    terms: ['health connect', 'apple health', 'healthkit', 'google fit'],
  },
  { id: 'strava', href: '/settings/strava', titleKey: 'settings:screens.strava', path: ['settings:hub.groups.connections', 'settings:sources.title'], icon: 'bicycle', tint: 'link', terms: ['strava', 'upload'] },
  { id: 'joyorogo', href: '/settings/joyorogo', titleKey: 'settings:screens.joyorogo', path: ['settings:hub.groups.connections', 'settings:sources.title'], icon: 'link', tint: 'link', labels: ['settings:joyorogo.title'], terms: ['diary', 'jurnal'] },
  { id: 'koneksi', href: '/settings/koneksi', titleKey: 'settings:screens.koneksi', path: ['settings:hub.groups.connections'], icon: 'link', tint: 'link', terms: ['mcp', 'chatgpt', 'claude'] },
  { id: 'family', href: '/family', titleKey: 'family:title.family', path: ['settings:hub.groups.connections'], icon: 'people', tint: 'link', terms: ['keluarga', 'family', 'anak', 'orang tua', 'pantau'] },
  { id: 'import', href: '/settings/import', titleKey: 'settings:screens.importAll', path: ['settings:hub.groups.connections'], icon: 'cloud-download', tint: 'heart', terms: ['impor', 'import', 'riwayat', 'history'] },
  { id: 'import-huawei', href: '/settings/import-huawei', titleKey: 'settings:screens.importHuawei', path: ['settings:hub.groups.connections', 'settings:screens.importAll'], icon: 'cloud-download', tint: 'heart', terms: ['huawei health', 'riwayat', 'history'] },
  { id: 'import-apple-health', href: '/settings/import-apple-health', titleKey: 'settings:screens.importAppleHealth', path: ['settings:hub.groups.connections', 'settings:screens.importAll'], icon: 'cloud-download', tint: 'heart', os: 'ios', terms: ['apple health', 'healthkit'] },
  { id: 'import-fit', href: '/settings/import-fit', titleKey: 'settings:screens.importFit', path: ['settings:hub.groups.connections', 'settings:screens.importAll'], icon: 'cloud-download', tint: 'heart', terms: ['fit', 'garmin', 'wahoo', 'igpsport'] },

  {
    id: 'appearance',
    href: '/settings/appearance',
    titleKey: 'settings:screens.appearance',
    path: ['settings:hub.groups.app'],
    icon: 'color-palette',
    labels: ['settings:appearance.title', 'common:language.title'],
    terms: ['tema', 'theme', 'dark mode', 'mode gelap', 'gelap', 'terang', 'warna', 'bahasa', 'language', 'english', 'indonesia'],
  },
  { id: 'home-cards', href: '/home-cards', titleKey: 'settings:screens.homeCards', path: ['settings:hub.groups.app'], icon: 'albums', needsWatch: true, terms: ['beranda', 'home', 'kartu', 'card', 'urutan'] },
  { id: 'guide', action: 'guide', titleKey: 'settings:index.rows.guide.title', path: ['settings:hub.groups.app'], icon: 'compass', terms: ['tutorial', 'setup', 'penyiapan', 'bantuan', 'help'] },
  {
    id: 'advanced',
    href: '/settings/advanced',
    titleKey: 'settings:screens.advanced',
    path: ['settings:hub.groups.app'],
    icon: 'information-circle',
    labels: [
      'settings:advanced.repair',
      'settings:advanced.experimental',
      'settings:advanced.huaweiHealthLab',
      'settings:advanced.courses',
      'settings:advanced.agnssLab',
      'settings:advanced.pgnssLab',
      'settings:advanced.offlineMapLab',
      'settings:advanced.watchMusicLab',
      'settings:advanced.watchNavLab',
    ],
    terms: ['lab', 'eksperimen', 'versi', 'version', 'musik', 'music', 'lagu', 'mp3', 'peta', 'map', 'gps'],
  },
  { id: 'log', href: '/settings/log', titleKey: 'settings:screens.log', path: ['settings:hub.groups.app', ADVANCED], icon: 'document-text', terms: ['laporan', 'report', 'bug', 'support', 'error'] },
  { id: 'about', href: '/settings/about', titleKey: 'settings:screens.about', path: ['settings:hub.groups.app', ADVANCED], icon: 'information-circle', terms: ['versi', 'version', 'lisensi', 'license', 'kontak'] },

  { id: 'sign-out', action: 'signOut', titleKey: 'settings:cloud.signOut', path: [], icon: 'log-out-outline', needsSignIn: true, terms: ['logout', 'keluar'] },
  { id: 'delete-account', action: 'deleteAccount', titleKey: 'settings:cloud.deleteAccount', path: [], icon: 'trash-outline', needsSignIn: true, terms: ['hapus akun', 'delete'] },
];

export { MORE as SETTINGS_ROOT_TITLE };
