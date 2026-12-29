#!/usr/bin/env node
/**
 * Bundles the shared TRPG Desk v2.0.0 Mega-Engine modules
 * (`packages/dsh-trpg-desk/systems/*.js`) + Standalone Android Web UI (`apps/android/web-src/*`)
 * into `apps/android/app/src/main/assets/` for 100% offline WebView execution.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
export const ANDROID_ROOT = path.resolve(SCRIPT_DIR, '..');
export const REPO_ROOT = path.resolve(ANDROID_ROOT, '..', '..');
export const WEB_SRC_DIR = path.join(ANDROID_ROOT, 'web-src');
export const ASSETS_OUT_DIR = path.join(ANDROID_ROOT, 'app', 'src', 'main', 'assets');
export const SYSTEMS_SRC_DIR = path.join(REPO_ROOT, 'packages', 'dsh-trpg-desk', 'systems');

const REQUIRED_SYSTEM_MODULES = [
  'director-config.js',
  'items-economy-skills.js',
  'world-presets.js',
];

const WEBCRYPTO_POLYFILL_HEADER = `// Auto-injected WebCrypto browser/Node shim for Android WebView compatibility
const __trpgRandomInt = (min, max) => {
  const a = max === undefined ? 0 : Math.ceil(min);
  const b = max === undefined ? Math.floor(min) : Math.floor(max);
  const span = Math.max(1, b - a);
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    const arr = new Uint32Array(1);
    globalThis.crypto.getRandomValues(arr);
    return a + (arr[0] % span);
  }
  return a + Math.floor(Math.random() * span);
};
const __trpgRandomUUID = () => {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = __trpgRandomInt(0, 16);
    const v = c === 'x' ? r : ((r & 0x3) | 0x8);
    return v.toString(16);
  });
};
`;

export function makeWebViewSafeModule(jsSource) {
  let code = String(jsSource || '');
  if (!code.includes('node:crypto') && !code.includes("'crypto'") && !code.includes('"crypto"')) {
    return code;
  }
  let needsPolyfill = false;
  code = code.replace(
    /^\s*import\s*\{([^}]+)\}\s*from\s*['"](?:node:)?crypto['"]\s*;?\s*$/gm,
    (_full, importsRaw) => {
      needsPolyfill = true;
      const bindings = importsRaw
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((spec) => {
          const parts = spec.split(/\s+as\s+/);
          const orig = parts[0].trim();
          const local = (parts[1] || parts[0]).trim();
          if (orig === 'randomInt') return `const ${local} = __trpgRandomInt;`;
          if (orig === 'randomUUID') return `const ${local} = __trpgRandomUUID;`;
          return `const ${local} = undefined;`;
        });
      return bindings.join('\n');
    },
  );
  return needsPolyfill ? `${WEBCRYPTO_POLYFILL_HEADER}\n${code}` : code;
}

function buildStubSystemModule(fileName) {
  if (fileName === 'director-config.js') {
    return `export const DEFAULT_DIRECTOR_CONFIG = {};
export function normalizeDirectorConfig(raw = {}) { return { ...raw }; }
export function advanceTurnCounters(state) { return state; }
export function rollRandomEventIfDue() { return null; }
export function createPendingRoll(state, spec) { state.pendingRoll = spec; return spec; }
export function resolveManualRoll(state, input) { return input; }
export function compileDirectorSystemPrompt() { return ''; }
`;
  }
  if (fileName === 'items-economy-skills.js') {
    return `export function ensureRichSystems(state) { return state; }
`;
  }
  return `export const BUILT_IN_CAMPAIGNS = [];
export function listPresetSummaries() { return []; }
export function instantiatePresetCampaign(id) { return { campaign: { id, title: id } }; }
export function applyWorldFramework(state, fw) { state.worldFramework = fw; return state; }
export function buildAiWorldForgePrompt(input) { return JSON.stringify(input || {}); }
`;
}

function copyDirectoryRecursive(srcDir, destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  const entries = fs.readdirSync(srcDir, { withFileTypes: true });
  const copied = [];
  for (const entry of entries) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      copied.push(...copyDirectoryRecursive(srcPath, destPath));
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, destPath);
      copied.push(destPath);
    }
  }
  return copied;
}

export function syncAssets(options = {}) {
  const allowStubs = Boolean(options.allowStubs);
  if (!fs.existsSync(WEB_SRC_DIR)) {
    throw new Error(`Missing web-src directory: ${WEB_SRC_DIR}`);
  }

  fs.rmSync(ASSETS_OUT_DIR, { recursive: true, force: true });
  fs.mkdirSync(ASSETS_OUT_DIR, { recursive: true });

  const webCopied = copyDirectoryRecursive(WEB_SRC_DIR, ASSETS_OUT_DIR);

  const iconSrc = path.join(REPO_ROOT, 'packages', 'dsh-trpg-desk', 'icon.svg');
  if (fs.existsSync(iconSrc)) {
    fs.copyFileSync(iconSrc, path.join(ASSETS_OUT_DIR, 'icon.svg'));
  }

  const systemsOutDir = path.join(ASSETS_OUT_DIR, 'systems');
  fs.mkdirSync(systemsOutDir, { recursive: true });

  const bundledSystems = [];
  let usingStubs = false;

  for (const modName of REQUIRED_SYSTEM_MODULES) {
    const srcFile = path.join(SYSTEMS_SRC_DIR, modName);
    const outFile = path.join(systemsOutDir, modName);
    if (fs.existsSync(srcFile)) {
      const raw = fs.readFileSync(srcFile, 'utf8');
      const transformed = makeWebViewSafeModule(raw);
      fs.writeFileSync(outFile, transformed, 'utf8');
      bundledSystems.push({ module: modName, stub: false, bytes: Buffer.byteLength(transformed, 'utf8') });
    } else if (allowStubs) {
      usingStubs = true;
      const stubCode = buildStubSystemModule(modName);
      fs.writeFileSync(outFile, stubCode, 'utf8');
      bundledSystems.push({ module: modName, stub: true, bytes: Buffer.byteLength(stubCode, 'utf8') });
    } else {
      throw new Error(
        `Required Mega-Engine module missing: ${srcFile}. Wait for systems/*.js or pass --allow-stubs for native host smoke build.`,
      );
    }
  }

  const manifest = {
    appName: 'TRPG Desk · 跑团台独立版',
    packageName: 'io.github.zekonxu.trpgdesk',
    version: '2.0.0',
    usingStubs,
    webFileCount: webCopied.length,
    bundledSystems,
  };
  fs.writeFileSync(
    path.join(ASSETS_OUT_DIR, 'build-manifest.json'),
    `${JSON.stringify(manifest, null, 2)}\n`,
    'utf8',
  );

  return {
    assetsDir: ASSETS_OUT_DIR,
    usingStubs,
    webFileCount: webCopied.length,
    bundledSystems,
  };
}

const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  const allowStubs = process.argv.includes('--allow-stubs');
  const result = syncAssets({ allowStubs });
  console.log(
    `[sync-assets] Bundled ${result.webFileCount} web files + ${result.bundledSystems.length} Mega-Engine modules into assets (stubs=${result.usingStubs}).`,
  );
}
