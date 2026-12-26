/**
 * Development build of JoyoFit ("JoyoFit Dev", installs next to the store app), rebuilt only when native code changed.
 * What it changes and when a rebuild is needed: docs/dev-build.md.
 *
 *   bun scripts/dev-build.ts                    iOS simulator: reuse or build, install, start Metro, open the app
 *   bun scripts/dev-build.ts android            the same on the connected Android phone or emulator
 *   bun scripts/dev-build.ts ios --device       the same on the connected iPhone (docs/dev-build.md, "On an iPhone")
 *
 *   --status          print the key and whether a saved build matches; build nothing
 *   --build-only      reuse or build, do not install or start anything
 *   --no-start        install, but do not start Metro
 *   --rebuild         build even when a saved build matches
 *   --no-ccache       compile without ccache
 *   --allow-signing   iPhone only: let Xcode register app ids, make profiles and add the connected iPhone in the Apple account
 *   --simulator <s>   name or udid (default: the first iPhone `simctl` lists)
 *   --port <n>        Metro port (default 8081)
 *   --jobs <n>        parallel compile jobs (default: half of the cores)
 *
 * The build runs in a copy under the cache directory, never in the repo: no ios/ or android/ here, no expo-dev-client in
 * package.json, so the production runtimeVersion does not move.
 */
import { type ChildProcess, spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { cpus, homedir, platform as osPlatform } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

import { buildsToPrune, DEV_CLIENT_SCHEME, DEV_ID, DEV_NAME, devAppJson, devPackageJson, KEY_PLIST, type Platform, type Slot } from './dev-build/variant';

const SELF = fileURLToPath(import.meta.url);
const ROOT = resolve(SELF, '../..');
const MAC = osPlatform() === 'darwin';
const CACHE = process.env.JOYOFIT_DEV_CACHE ?? join(homedir(), MAC ? 'Library/Caches' : '.cache', 'joyofit-dev');
/** One fixed path for every worktree, so ccache and Xcode see the same file names each time. */
const WORK = join(CACHE, 'work');
const BUILDS = join(CACHE, 'builds');
const LOCK = join(CACHE, 'lock');
/** Two saved builds per platform and target: usually the current branch and the one before it. */
const KEEP = 2;
const CCACHE_MAX = '2G';
/** Everything a native build reads. Fixed list: a new top-level native input has to be added here. */
const INPUTS = ['app.json', 'package.json', 'bun.lock', 'bunfig.toml', 'tsconfig.json', 'google-services.json', 'assets', 'modules', 'patches', 'plugins', 'src', 'targets'];

const args = process.argv.slice(2);
const FLAGS = ['--status', '--build-only', '--no-start', '--rebuild', '--no-ccache', '--allow-signing', '--device'];
const values: Record<string, string> = {};
const flags = new Set<string>();
let platform: Platform = 'ios';
for (let i = 0; i < args.length; i++) {
  const arg = args[i];
  if (arg === 'ios' || arg === 'android') platform = arg;
  else if (arg === '--port' || arg === '--jobs') {
    if (!/^\d+$/.test(args[i + 1] ?? '')) fail(`${arg} needs a number`);
    values[arg] = args[++i];
  } else if (arg === '--simulator') values[arg] = args[++i] ?? fail(`${arg} needs a name or udid`);
  else if (FLAGS.includes(arg)) flags.add(arg);
  else {
    console.error(readFileSync(SELF, 'utf8').split('*/')[0].replace(/^\/?\*+ ?| \* ?/gm, ''));
    process.exit(arg === '-h' || arg === '--help' ? 0 : 2);
  }
}
const target = flags.has('--device') ? 'device' : 'simulator';
const port = values['--port'] ?? '8081';
const jobs = values['--jobs'] ?? String(Math.max(2, Math.floor(cpus().length / 2)));
const slot: Slot = platform === 'android' ? 'android' : `ios-${target}`;

function fail(message: string): never {
  console.error(`dev-build: ${message}`);
  process.exit(1);
}

/** The command running now, stopped together with this script: xcodebuild and Gradle would go on alone. */
let running: ChildProcess | undefined;

type RunOptions = { cwd?: string; env?: Record<string, string>; log?: string };

/** Runs a command; with `log` the output goes to that file and only its end is shown on failure. */
async function run(cmd: string[], { cwd = ROOT, env, log }: RunOptions = {}): Promise<void> {
  const out = log ? openSync(log, 'w') : 'inherit';
  const child = spawn(cmd[0], cmd.slice(1), { cwd, env: { ...process.env, ...env }, stdio: ['ignore', out, out] });
  running = child;
  const code = await new Promise<number | null>((done, reject) => child.on('error', reject).on('close', done));
  if (code === 0) return;
  if (log) {
    const lines = readFileSync(log, 'utf8').split('\n');
    const errors = lines.filter((line) => /(^|: )(fatal )?error: |errSec|nonzero exit code|\*\* BUILD FAILED|What went wrong/.test(line));
    console.error((errors.length ? errors : lines).slice(-25).join('\n'));
  }
  throw new Error(`${cmd[0]} failed${log ? `; full log: ${log}` : ''}`);
}

function read(cmd: string[]): string {
  const result = spawnSync(cmd[0], cmd.slice(1), { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 26 });
  return result.status === 0 ? result.stdout.trim() : '';
}

async function timed<T>(label: string, work: () => Promise<T>): Promise<T> {
  const start = performance.now();
  const result = await work();
  console.log(`  ${label.padEnd(16)} ${((performance.now() - start) / 1000).toFixed(1)} s`);
  return result;
}

const json = (path: string) => JSON.parse(readFileSync(path, 'utf8'));

/**
 * Hash of everything that goes into the native app. The same @expo/fingerprint as the runtimeVersion, minus what a debug build with
 * JS from Metro does not care about (version numbers, `extra`, scripts), plus the variant and the compiler.
 */
async function buildKey(): Promise<string> {
  const { createFingerprintAsync, SourceSkips } = require(require.resolve('expo/fingerprint', { paths: [ROOT] }));
  const { hash } = await createFingerprintAsync(ROOT, {
    platforms: [platform],
    silent: true,
    ignorePaths: ['eas.json'],
    sourceSkips:
      SourceSkips.ExpoConfigVersions |
      SourceSkips.ExpoConfigEASProject |
      SourceSkips.ExpoConfigExtraSection |
      SourceSkips.PackageJsonScriptsAll |
      SourceSkips.GitIgnore,
  });
  const variant = readFileSync(join(ROOT, 'scripts/dev-build/variant.ts'), 'utf8');
  const compiler = platform === 'ios' ? read(['xcodebuild', '-version']) : '';
  return createHash('sha1').update([hash, variant, compiler, slot].join('\n')).digest('hex').slice(0, 16);
}

type Saved = { slot: string; key: string; dir: string; app: string; usedAt: number };

function savedBuilds(): Saved[] {
  if (!existsSync(BUILDS)) return [];
  return readdirSync(BUILDS)
    .filter((name) => existsSync(join(BUILDS, name, 'done')))
    .map((name) => {
      const dir = join(BUILDS, name);
      const at = name.lastIndexOf('-');
      const app = readdirSync(dir).find((file) => file.endsWith('.app') || file.endsWith('.apk')) ?? '';
      return { slot: name.slice(0, at), key: name.slice(at + 1), dir, app: join(dir, app), usedAt: statSync(join(dir, 'done')).mtimeMs };
    });
}

/** The working copy is shared by all worktrees, so only one build runs at a time. */
function lock(): () => void {
  mkdirSync(CACHE, { recursive: true });
  try {
    writeFileSync(LOCK, String(process.pid), { flag: 'wx' });
  } catch {
    const pid = Number(readFileSync(LOCK, 'utf8'));
    let alive = pid > 0;
    try {
      process.kill(pid, 0);
    } catch {
      alive = false;
    }
    if (alive) fail(`another dev build is running (pid ${pid})`);
    writeFileSync(LOCK, String(process.pid));
  }
  const free = () => rmSync(LOCK, { force: true });
  const stop = () => {
    running?.kill();
    process.exit(130);
  };
  process.on('exit', free).on('SIGINT', stop).on('SIGTERM', stop);
  return () => {
    free();
    process.off('exit', free).off('SIGINT', stop).off('SIGTERM', stop);
  };
}

async function stage(key: string): Promise<void> {
  rmSync(WORK, { recursive: true, force: true });
  mkdirSync(WORK, { recursive: true });
  const present = INPUTS.filter((name) => existsSync(join(ROOT, name)));
  await run(['rsync', '-a', '--exclude', '.build', '--exclude', '/modules/*/android/build', ...present, `${WORK}/`]);
  writeFileSync(join(WORK, 'app.json'), JSON.stringify(devAppJson(json(join(ROOT, 'app.json')), slot, key), null, 2));
  writeFileSync(join(WORK, 'package.json'), JSON.stringify(devPackageJson(json(join(ROOT, 'package.json'))), null, 2));
  await run(['bun', 'install'], { cwd: WORK, log: join(CACHE, 'install.log') });
}

/** The App Store Connect key scripts/ios/mac-build.sh signs with, same variables; without it Xcode uses the account it is signed in to. */
function ascKey(): string[] {
  const id = process.env.ASC_KEY_ID ?? 'BUU2CPKLGM';
  const issuer = process.env.ASC_ISSUER_ID ?? '9e34111d-e39f-4122-9000-6eb4628fe9b9';
  const path = process.env.ASC_KEY_PATH ?? join(homedir(), `.appstoreconnect/private_keys/AuthKey_${id}.p8`);
  return existsSync(path) ? ['-authenticationKeyPath', path, '-authenticationKeyID', id, '-authenticationKeyIssuerID', issuer] : [];
}

async function build(key: string): Promise<string> {
  const ccache = !flags.has('--no-ccache') && read(['ccache', '--version']) !== '';
  // These change the ccache key of every file, and shells differ in them (/usr/bin/python3 sets CPATH and SDKROOT, for one).
  for (const name of ['LC_ALL', 'LC_CTYPE', 'LC_MESSAGES', 'CPATH', 'LIBRARY_PATH', 'SDKROOT']) delete process.env[name];
  const env: Record<string, string> = { USE_CCACHE: ccache ? '1' : '0', CCACHE_MAXSIZE: CCACHE_MAX, LANG: 'en_US.UTF-8' };
  // Xcode does not hand the CCACHE_BINARY build setting to the compiler wrapper, which then runs plain clang without a word.
  if (ccache) env.CCACHE_BINARY = read(['which', 'ccache']);
  else env.CCACHE_DISABLE = '1';
  if (ccache) read(['ccache', '--zero-stats']);
  console.log(`Building ${slot} (${jobs} jobs, ccache ${ccache ? 'on' : 'off'}), logs in ${CACHE}`);
  await timed('copy + install', () => stage(key));
  await timed('prebuild', () => run(['bunx', 'expo', 'prebuild', '--platform', platform, '--clean', '--no-install'], { cwd: WORK, log: join(CACHE, 'prebuild.log') }));

  let product: string;
  if (platform === 'ios') {
    const ios = join(WORK, 'ios');
    await timed('pod install', () => run(['pod', 'install'], { cwd: ios, env, log: join(CACHE, 'pods.log') }));
    const workspace = readdirSync(ios).find((name) => name.endsWith('.xcworkspace')) ?? fail('prebuild made no Xcode workspace');
    const scheme = workspace.replace('.xcworkspace', '');
    const sdk = target === 'simulator' ? 'iphonesimulator' : 'iphoneos';
    const derived = join(WORK, 'DerivedData');
    const signing = flags.has('--allow-signing') ? ['-allowProvisioningUpdates', ...ascKey()] : [];
    // React Native's ccache setting reaches the widget target too, which has no pods and so no REACT_NATIVE_PATH to find the wrapper.
    const wrapper = ccache ? [`REACT_NATIVE_PATH=${join(WORK, 'node_modules/react-native')}`] : [];
    // nice: the person keeps working on this machine.
    await timed('xcodebuild', () =>
      run(
        ['nice', '-n', '10', 'xcodebuild', 'build', '-workspace', workspace, '-scheme', scheme, '-configuration', 'Debug', '-sdk', sdk,
          '-destination', target === 'simulator' ? 'generic/platform=iOS Simulator' : 'generic/platform=iOS',
          '-derivedDataPath', derived, '-jobs', jobs, ...signing, 'ARCHS=arm64', 'ONLY_ACTIVE_ARCH=YES', 'COMPILER_INDEX_STORE_ENABLE=NO', ...wrapper],
        { cwd: ios, env, log: join(CACHE, 'build.log') },
      ),
    );
    product = join(derived, 'Build/Products', `Debug-${sdk}`, `${scheme}.app`);
  } else {
    // React Native's CMake files use ccache by themselves when it is on PATH.
    await timed('gradle', () =>
      run(['nice', '-n', '10', './gradlew', ':app:assembleDebug', `--max-workers=${jobs}`, '-PreactNativeArchitectures=arm64-v8a'],
        { cwd: join(WORK, 'android'), env, log: join(CACHE, 'build.log') }),
    );
    product = join(WORK, 'android/app/build/outputs/apk/debug/app-debug.apk');
  }
  if (!existsSync(product)) fail(`no app at ${product}`);
  if (ccache) console.log(read(['ccache', '--show-stats']).split('\n').slice(0, 4).join('\n'));

  const dir = join(BUILDS, `${slot}-${key}`);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const app = join(dir, platform === 'ios' ? `${DEV_NAME}.app` : `${DEV_NAME}.apk`);
  cpSync(product, app, { recursive: true, verbatimSymlinks: true });
  // About 6.5 GB. Keeping it saved 6 s on the next build with a warm ccache. After a failed build it stays, to look into.
  rmSync(WORK, { recursive: true, force: true });
  return app;
}

/** Marks a build as used now (newest are kept) and deletes the ones over the limit. */
function keep(key: string): void {
  writeFileSync(join(BUILDS, `${slot}-${key}`, 'done'), '');
  for (const old of buildsToPrune(savedBuilds(), slot, KEEP)) {
    rmSync(old.dir, { recursive: true, force: true });
    console.log(`Removed the saved build ${old.slot}-${old.key}`);
  }
}

function simulator(): string {
  const devices = Object.entries(JSON.parse(read(['xcrun', 'simctl', 'list', 'devices', 'available', '-j'])).devices as Record<string, { udid: string; name: string }[]>)
    .filter(([runtime]) => runtime.includes('iOS'))
    .flatMap(([, list]) => list);
  // Not "the booted one": that may belong to another project or agent.
  const want = values['--simulator'];
  const device = devices.find((d) => (want ? d.name === want || d.udid === want : d.name.startsWith('iPhone'))) ?? fail('no iOS simulator');
  return device.udid;
}

function iphone(): string {
  const out = join(CACHE, 'devices.json');
  read(['xcrun', 'devicectl', 'list', 'devices', '--json-output', out]);
  const phones = json(out).result.devices.filter((d: any) => d.hardwareProperties?.reality === 'physical' && d.hardwareProperties?.platform === 'iOS');
  return phones[0]?.identifier ?? fail('no iPhone connected');
}

/** Installs the app and returns how to open it on a Metro URL. */
async function install(app: string, key: string): Promise<(url: string) => Promise<void>> {
  if (platform === 'android') {
    await run(['adb', 'install', '-r', app]);
    return async () => {
      await run(['adb', 'reverse', `tcp:${port}`, `tcp:${port}`]);
      const link = `${DEV_CLIENT_SCHEME}://expo-development-client/?url=${encodeURIComponent(`http://localhost:${port}`)}`;
      await run(['adb', 'shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-p', DEV_ID, '-d', `'${link}'`]);
    };
  }
  if (target === 'device') {
    const id = iphone();
    await run(['xcrun', 'devicectl', 'device', 'install', 'app', '--device', id, app]);
    return (url) => run(['xcrun', 'devicectl', 'device', 'process', 'launch', '--terminate-existing', '--device', id, DEV_ID, '--', '--initialUrl', url]);
  }
  const id = simulator();
  await run(['xcrun', 'simctl', 'bootstatus', id, '-b'], { log: join(CACHE, 'simulator.log') });
  const installed = read(['xcrun', 'simctl', 'get_app_container', id, DEV_ID, 'app']);
  const has = installed && read(['plutil', '-extract', KEY_PLIST, 'raw', join(installed, 'Info.plist')]);
  if (has !== key || flags.has('--rebuild')) await run(['xcrun', 'simctl', 'install', id, app]);
  // The window only; the app runs without it. Xcode 27 renamed Simulator to DeviceHub.
  if (spawnSync('open', ['-g', '-a', 'DeviceHub']).status !== 0) spawnSync('open', ['-g', '-a', 'Simulator']);
  return (url) => run(['xcrun', 'simctl', 'launch', '--terminate-running-process', id, DEV_ID, '--initialUrl', url]);
}

async function metroStatus(): Promise<string> {
  try {
    const answer = await fetch(`http://localhost:${port}/status`, { signal: AbortSignal.timeout(1000) });
    return answer.headers.get('X-React-Native-Project-Root') ?? 'unknown';
  } catch {
    return '';
  }
}

/** Starts Metro for this checkout (or uses the one already running for it) and opens the app on it. */
async function start(open: (url: string) => Promise<void>): Promise<void> {
  const host = slot === 'ios-device' ? `${read(['ipconfig', 'getifaddr', 'en0']) || read(['ipconfig', 'getifaddr', 'en1'])}` : 'localhost';
  const url = `http://${host}:${port}`;
  const serving = await metroStatus();
  if (serving) {
    if (serving !== ROOT) fail(`port ${port} is used by ${serving}; stop it or pass --port`);
    return open(url);
  }
  const metro = spawn(join(ROOT, 'node_modules/.bin/expo'), ['start', '--dev-client', '--scheme', DEV_CLIENT_SCHEME, '--port', port, host === 'localhost' ? '--localhost' : '--lan'], {
    cwd: ROOT,
    stdio: 'inherit',
  });
  const exited = new Promise<number | null>((done) => metro.on('close', done));
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => metro.kill(signal));
  while (metro.exitCode === null && !(await metroStatus())) await sleep(250);
  if (metro.exitCode === null) await open(url);
  process.exitCode = (await exited) ?? 0;
}

async function main(): Promise<void> {
  if (!existsSync(join(ROOT, 'node_modules/expo'))) fail('run `bun install --frozen-lockfile` first');
  const key = await timed('fingerprint', buildKey);
  const saved = savedBuilds().find((b) => b.slot === slot && b.key === key);
  console.log(`${slot} ${key}: ${saved ? `saved build ${saved.app}` : 'no saved build, native code changed'}`);
  if (!flags.has('--status')) {
    if (platform === 'android' && !process.env.ANDROID_HOME) fail('ANDROID_HOME is not set (no Android SDK on this machine?)');
    let app = saved?.app;
    if (!app || flags.has('--rebuild')) {
      const unlock = lock();
      app = await build(key);
      unlock();
    }
    keep(key);
    if (!flags.has('--build-only')) {
      const open = await timed('install', () => install(app, key));
      if (!flags.has('--no-start')) await start(open);
    }
  }
}

main().catch((error: Error) => fail(error.message));
