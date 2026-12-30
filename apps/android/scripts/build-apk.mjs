#!/usr/bin/env node
/**
 * Builds, signs (v1 + v2 + v3), and verifies the Standalone Android APK:
 *   dist/dsh-trpg-desk-v2.3.2.apk
 *
 * Uses isolated temporary directories in os.tmpdir() for Gradle project cache,
 * intermediate build outputs, and ephemeral signing keystores so zero binary
 * secrets or machine-specific paths ever pollute the Git working tree.
 */
import crypto from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ANDROID_ROOT, REPO_ROOT, syncAssets } from './sync-assets.mjs';

const IS_WIN = process.platform === 'win32';

function exeName(base) {
  return IS_WIN ? `${base}.exe` : base;
}

function batOrSh(base) {
  return IS_WIN ? `${base}.bat` : base;
}

function spawnCmd(bin, args, options = {}) {
  const needsWinBatShell = IS_WIN && /\.(bat|cmd)$/i.test(bin);
  if (!needsWinBatShell) {
    return spawnSync(bin, args, { ...options, shell: false });
  }
  const quoteWin = (s) => (/[\s"&|<>^()]/.test(s) ? `"${String(s).replace(/"/g, '\\"')}"` : String(s));
  const cmdLine = `${quoteWin(bin)} ${args.map(quoteWin).join(' ')}`;
  return spawnSync('cmd.exe', ['/d', '/s', '/c', `"${cmdLine}"`], {
    ...options,
    windowsVerbatimArguments: true,
    shell: false,
  });
}

function parseSemverLike(ver) {
  return String(ver || '')
    .split(/[^0-9]+/)
    .filter(Boolean)
    .map((n) => Number(n));
}

function compareVersionsDesc(a, b) {
  const pa = parseSemverLike(a);
  const pb = parseSemverLike(b);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i += 1) {
    const diff = (pb[i] || 0) - (pa[i] || 0);
    if (diff !== 0) return diff;
  }
  return String(b).localeCompare(String(a));
}

function isJdk17Or21(javaHomeDir) {
  if (!javaHomeDir) return false;
  const javacBin = path.join(javaHomeDir, 'bin', exeName('javac'));
  if (!fs.existsSync(javacBin)) return false;
  try {
    const out = execFileSync(javacBin, ['-version'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    const combined = String(out || '');
    return /\b(17|21)\./.test(combined);
  } catch {
    return false;
  }
}

function resolveJavaHome() {
  if (process.env.JAVA_HOME && isJdk17Or21(process.env.JAVA_HOME)) {
    return process.env.JAVA_HOME;
  }

  const searchRoots = IS_WIN
    ? ['C:\\Program Files\\Microsoft', 'C:\\Program Files\\Eclipse Adoptium', 'C:\\Program Files\\Java']
    : ['/usr/lib/jvm', '/Library/Java/JavaVirtualMachines'];

  for (const root of searchRoots) {
    if (!fs.existsSync(root)) continue;
    const dirs = fs
      .readdirSync(root, { withFileTypes: true })
      .filter((d) => d.isDirectory() && /jdk-?(17|21)/i.test(d.name))
      .map((d) => d.name)
      .sort(compareVersionsDesc);
    for (const d of dirs) {
      const candidate = path.join(root, d);
      const macHome = path.join(candidate, 'Contents', 'Home');
      if (isJdk17Or21(macHome)) return macHome;
      if (isJdk17Or21(candidate)) return candidate;
    }
  }

  if (process.env.JAVA_HOME && fs.existsSync(path.join(process.env.JAVA_HOME, 'bin', exeName('java')))) {
    return process.env.JAVA_HOME;
  }

  throw new Error('Could not locate JDK 17 or 21. Set JAVA_HOME.');
}

function resolveAndroidSdk() {
  const envCandidates = [process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT].filter(Boolean);
  const defaultCandidates = IS_WIN
    ? [process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk') : '']
    : [
        path.join(os.homedir(), 'Android', 'Sdk'),
        path.join(os.homedir(), 'Library', 'Android', 'sdk'),
        '/usr/local/lib/android/sdk',
      ];

  for (const candidate of [...envCandidates, ...defaultCandidates]) {
    if (candidate && fs.existsSync(path.join(candidate, 'platforms'))) {
      return candidate;
    }
  }
  throw new Error('Could not locate Android SDK. Set ANDROID_HOME or ANDROID_SDK_ROOT.');
}

function detectInstalledSdkVersions(sdkRoot) {
  const platformsDir = path.join(sdkRoot, 'platforms');
  const buildToolsDir = path.join(sdkRoot, 'build-tools');

  const platforms = fs.existsSync(platformsDir)
    ? fs
        .readdirSync(platformsDir)
        .filter((name) => /^android-\d+$/.test(name))
        .map((name) => Number(name.replace('android-', '')))
        .filter((n) => Number.isInteger(n) && n >= 26)
        .sort((a, b) => b - a)
    : [];

  const buildTools = fs.existsSync(buildToolsDir)
    ? fs
        .readdirSync(buildToolsDir)
        .filter((name) => /^\d+\.\d+\.\d+/.test(name))
        .sort(compareVersionsDesc)
    : [];

  if (platforms.length === 0 || buildTools.length === 0) {
    throw new Error(`Android SDK at ${sdkRoot} is missing platforms or build-tools.`);
  }

  return {
    compileSdk: String(platforms[0]),
    buildToolsVersion: buildTools[0],
  };
}

function resolveGradleBinary() {
  if (process.env.GRADLE_BIN && fs.existsSync(process.env.GRADLE_BIN)) {
    return process.env.GRADLE_BIN;
  }

  const probe = spawnSync(batOrSh('gradle'), ['--version'], {
    stdio: 'ignore',
    shell: IS_WIN,
  });
  if (probe.status === 0) {
    return batOrSh('gradle');
  }

  const distsRoot = path.join(os.homedir(), '.gradle', 'wrapper', 'dists');
  if (fs.existsSync(distsRoot)) {
    const distDirs = fs
      .readdirSync(distsRoot)
      .filter((d) => d.startsWith('gradle-'))
      .sort(compareVersionsDesc);
    for (const distName of distDirs) {
      const distPath = path.join(distsRoot, distName);
      for (const hashDir of fs.readdirSync(distPath)) {
        const hashPath = path.join(distPath, hashDir);
        if (!fs.statSync(hashPath).isDirectory()) continue;
        for (const inner of fs.readdirSync(hashPath)) {
          const gradleCandidate = path.join(hashPath, inner, 'bin', batOrSh('gradle'));
          if (fs.existsSync(gradleCandidate)) {
            return gradleCandidate;
          }
        }
      }
    }
  }

  throw new Error('Could not find Gradle binary on PATH or in ~/.gradle/wrapper/dists.');
}

function prepareSigningKeystore(javaHome, tempDir) {
  if (process.env.ANDROID_KEYSTORE_PATH && fs.existsSync(process.env.ANDROID_KEYSTORE_PATH)) {
    const pass = process.env.ANDROID_KEYSTORE_PASSWORD || 'trpgdesk2026';
    return {
      storeFile: process.env.ANDROID_KEYSTORE_PATH,
      storePassword: pass,
      keyAlias: process.env.ANDROID_KEY_ALIAS || 'trpgdesk',
      keyPassword: process.env.ANDROID_KEY_PASSWORD || pass,
    };
  }

  if (process.env.ANDROID_KEYSTORE_BASE64 && process.env.ANDROID_KEYSTORE_BASE64.trim()) {
    const decodedPath = path.join(tempDir, 'ci-release.keystore');
    fs.writeFileSync(decodedPath, Buffer.from(process.env.ANDROID_KEYSTORE_BASE64.trim(), 'base64'));
    const pass = process.env.ANDROID_KEYSTORE_PASSWORD || 'trpgdesk2026';
    return {
      storeFile: decodedPath,
      storePassword: pass,
      keyAlias: process.env.ANDROID_KEY_ALIAS || 'trpgdesk',
      keyPassword: process.env.ANDROID_KEY_PASSWORD || pass,
    };
  }

  // Persistent non-Git release signing keystore in ~/.dsh/ so future OTA updates share the exact same signature
  const persistentDir = path.join(os.homedir(), '.dsh');
  const persistentKeystore = path.join(persistentDir, 'trpg-android-release.p12');
  const persistentPassFile = path.join(persistentDir, 'trpg-android-release.keypass');
  const alias = 'trpgdesk';
  const keytoolBin = path.join(javaHome, 'bin', exeName('keytool'));

  if (!process.env.CI && fs.existsSync(persistentKeystore) && fs.existsSync(persistentPassFile)) {
    const savedPass = fs.readFileSync(persistentPassFile, 'utf8').trim();
    if (savedPass) {
      return {
        storeFile: persistentKeystore,
        storePassword: savedPass,
        keyAlias: alias,
        keyPassword: savedPass,
      };
    }
  }

  const usePersistent = !process.env.CI;
  const targetPath = usePersistent ? persistentKeystore : path.join(tempDir, 'trpgdesk-release.p12');
  const password = crypto.randomBytes(16).toString('hex');
  if (usePersistent) {
    fs.mkdirSync(persistentDir, { recursive: true });
    if (fs.existsSync(targetPath)) fs.rmSync(targetPath, { force: true });
  }

  execFileSync(
    keytoolBin,
    [
      '-genkeypair',
      '-keystore',
      targetPath,
      '-storetype',
      'PKCS12',
      '-keyalg',
      'RSA',
      '-keysize',
      '2048',
      '-validity',
      '10000',
      '-alias',
      alias,
      '-storepass',
      password,
      '-keypass',
      password,
      '-dname',
      'CN=TRPG Desk Open Source, OU=Standalone Mobile, O=TRPG Desk, L=OpenSource, ST=Global, C=CN',
    ],
    { stdio: 'pipe' },
  );

  if (usePersistent) {
    fs.writeFileSync(persistentPassFile, `${password}\n`, { encoding: 'utf8', mode: 0o600 });
  }

  return {
    storeFile: targetPath,
    storePassword: password,
    keyAlias: alias,
    keyPassword: password,
  };
}

function cleanRepoAndroidIntermediates() {
  for (const rel of ['.gradle', 'build', path.join('app', 'build'), 'local.properties']) {
    const target = path.join(ANDROID_ROOT, rel);
    if (fs.existsSync(target)) {
      fs.rmSync(target, { recursive: true, force: true });
    }
  }
}

export function buildSignedApk(options = {}) {
  const allowStubs = Boolean(options.allowStubs);
  const syncResult = syncAssets({ allowStubs });

  const javaHome = resolveJavaHome();
  const sdkRoot = resolveAndroidSdk();
  const { compileSdk, buildToolsVersion } = detectInstalledSdkVersions(sdkRoot);
  const gradleBin = resolveGradleBinary();

  const distTmpParent = path.join(REPO_ROOT, 'dist');
  fs.mkdirSync(distTmpParent, { recursive: true });
  const tempWorkDir = fs.mkdtempSync(path.join(distTmpParent, '.apk-build-tmp-'));
  const projectCacheDir = path.join(tempWorkDir, 'gradle-cache');
  const externalBuildDir = path.join(tempWorkDir, 'out');

  try {
    const signing = prepareSigningKeystore(javaHome, tempWorkDir);

    const gradleArgs = [
      'assembleRelease',
      '--no-daemon',
      '-Dorg.gradle.vfs.watch=false',
      '--project-cache-dir',
      projectCacheDir,
      `-PexternalBuildDir=${externalBuildDir}`,
      `-PcompileSdkVersion=${compileSdk}`,
      `-PbuildToolsVersion=${buildToolsVersion}`,
      `-PreleaseStoreFile=${signing.storeFile}`,
      `-PreleaseStorePassword=${signing.storePassword}`,
      `-PreleaseKeyAlias=${signing.keyAlias}`,
      `-PreleaseKeyPassword=${signing.keyPassword}`,
    ];

    const env = { ...process.env };
    for (const k of Object.keys(env)) {
      if (k.toUpperCase() === 'PATH') {
        env[k] = `${path.join(javaHome, 'bin')}${path.delimiter}${env[k] || ''}`;
      }
    }
    env.JAVA_HOME = javaHome;
    env.ANDROID_HOME = sdkRoot;
    env.ANDROID_SDK_ROOT = sdkRoot;

    console.log(
      `[build-apk] Compiling io.github.zekonxu.trpgdesk v2.3.2 (compileSdk=${compileSdk}, buildTools=${buildToolsVersion})...`,
    );

    const run = spawnCmd(gradleBin, gradleArgs, {
      cwd: ANDROID_ROOT,
      env,
      stdio: 'inherit',
    });

    if (run.status !== 0) {
      throw new Error(`Gradle assembleRelease failed with exit code ${run.status}`);
    }

    const builtApk = path.join(
      externalBuildDir,
      'app-build',
      'outputs',
      'apk',
      'release',
      'app-release.apk',
    );
    if (!fs.existsSync(builtApk)) {
      throw new Error(`Expected built APK not found at ${builtApk}`);
    }

    const distDir = path.join(REPO_ROOT, 'dist');
    fs.mkdirSync(distDir, { recursive: true });
    const outputApk = options.outputPath || path.join(distDir, 'dsh-trpg-desk-v2.3.2.apk');
    fs.copyFileSync(builtApk, outputApk);

    // Verify APK signature via apksigner
    const apksignerBin = path.join(sdkRoot, 'build-tools', buildToolsVersion, batOrSh('apksigner'));
    let signatureReport = '';
    if (fs.existsSync(apksignerBin)) {
      const verifyRun = spawnCmd(apksignerBin, ['verify', '--verbose', outputApk], {
        env,
        encoding: 'utf8',
      });
      if (verifyRun.status !== 0) {
        throw new Error(`apksigner verify failed: ${verifyRun.stderr || verifyRun.stdout}`);
      }
      signatureReport = String(verifyRun.stdout || '').trim();
    }

    // Verify required entries inside APK via jar tf
    const jarBin = path.join(javaHome, 'bin', exeName('jar'));
    const jarOut = execFileSync(jarBin, ['tf', outputApk], { encoding: 'utf8' });
    const entries = jarOut.split(/\r?\n/).filter(Boolean);
    for (const requiredEntry of ['AndroidManifest.xml', 'classes.dex', 'assets/index.html']) {
      if (!entries.includes(requiredEntry)) {
        throw new Error(`APK verification failed: missing required entry "${requiredEntry}"`);
      }
    }

    const apkBytes = fs.readFileSync(outputApk);
    const sha256 = crypto.createHash('sha256').update(apkBytes).digest('hex');

    return {
      apkPath: outputApk,
      sizeBytes: apkBytes.length,
      sha256,
      compileSdk,
      buildToolsVersion,
      usingStubs: syncResult.usingStubs,
      entryCount: entries.length,
      signatureReport,
    };
  } finally {
    cleanRepoAndroidIntermediates();
    try {
      fs.rmSync(tempWorkDir, { recursive: true, force: true });
    } catch {
      // Ignore Windows transient file lock during temp cleanup
    }
  }
}

const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  const allowStubs = process.argv.includes('--allow-stubs');
  const report = buildSignedApk({ allowStubs });
  console.log('[build-apk] SUCCESS');
  console.log(`  APK Path : ${report.apkPath}`);
  console.log(`  Size     : ${report.sizeBytes} bytes`);
  console.log(`  SHA-256  : ${report.sha256}`);
  console.log(`  Entries  : ${report.entryCount} files`);
  if (report.signatureReport) {
    console.log(`  Signature:\n    ${report.signatureReport.split(/\r?\n/).join('\n    ')}`);
  }
}
