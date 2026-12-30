#!/usr/bin/env node
/**
 * Self-Contained Release Builder for TRPG Desk Desktop v2.0.0 (build-desktop.mjs)
 *
 * Zero external npm dependencies (uses Node.js core fs, path, zlib, crypto, child_process):
 *   1. Generates multi-resolution dark sci-fi Starfield HUD icon (trpg-desk.ico).
 *   2. On Windows (win-x64), compiles apps/desktop/win-launcher/Program.cs via built-in
 *      .NET Framework csc.exe (/target:winexe — zero console popup!) into TRPGDesk.exe.
 *   3. Packages embedded engine/ (packages/dsh-trpg-desk core + systems/*.js),
 *      server/ (Mega-Engine HTTP/WS server + public UI), desktop/ (local-host.mjs + shell),
 *      platform launchers, and README-DESKTOP.md into deterministic release .zip bundles under dist/.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { generateTrpgDeskIco } from './generate-icon.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DESKTOP_ROOT = path.resolve(__dirname, '..');
const REPO_ROOT = path.resolve(DESKTOP_ROOT, '../..');
const DIST_DIR = path.join(REPO_ROOT, 'dist');
const VERSION = '2.3.2';

// Precompute IEEE 802.3 CRC32 table for PKZIP entries
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n += 1) {
  let c = n;
  for (let k = 0; k < 8; k += 1) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function sha256File(filePath) {
  const buf = fs.readFileSync(filePath);
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function toDosDateTime(date = new Date()) {
  const year = Math.max(1980, date.getFullYear());
  const dosDate = ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  const dosTime = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
  return { dosDate, dosTime };
}

function collectFilesRecursive(rootDir, currentDir = rootDir, acc = []) {
  const entries = fs.readdirSync(currentDir, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const full = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      collectFilesRecursive(rootDir, full, acc);
    } else if (entry.isFile()) {
      const relPosix = path.relative(rootDir, full).split(path.sep).join('/');
      acc.push({ fullPath: full, relPosix });
    }
  }
  return acc;
}

/**
 * Pure Node.js PKZIP archive builder (DEFLATE level 9, UTF-8 filenames, Unix permission bits).
 */
export function writeZipArchive(sourceDir, outputZipPath, rootPrefix = '') {
  const files = collectFilesRecursive(sourceDir);
  const localChunks = [];
  const centralChunks = [];
  let localOffset = 0;
  const now = new Date();
  const { dosDate, dosTime } = toDosDateTime(now);

  for (const item of files) {
    const entryName = rootPrefix ? `${rootPrefix}/${item.relPosix}` : item.relPosix;
    const nameBuf = Buffer.from(entryName, 'utf8');
    const rawData = fs.readFileSync(item.fullPath);
    const uncompressedSize = rawData.length;
    const fileCrc = crc32(rawData);

    const deflated = uncompressedSize > 0
      ? zlib.deflateRawSync(rawData, { level: 9 })
      : Buffer.alloc(0);
    const useDeflate = uncompressedSize > 0 && deflated.length < uncompressedSize;
    const payload = useDeflate ? deflated : rawData;
    const method = useDeflate ? 8 : 0;

    const isExecutable = /\.(exe|cmd|command|sh)$/i.test(entryName)
      || entryName.endsWith('/Contents/MacOS/TRPGDesk');
    const unixMode = isExecutable ? 0o100755 : 0o100644;
    const externalAttrs = (unixMode << 16) >>> 0;

    // Local file header (30 bytes + filename)
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0); // signature
    localHeader.writeUInt16LE(20, 4); // version needed (2.0)
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 flag (bit 11)
    localHeader.writeUInt16LE(method, 8);
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(fileCrc, 14);
    localHeader.writeUInt32LE(payload.length, 18);
    localHeader.writeUInt32LE(uncompressedSize, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // extra length

    localChunks.push(localHeader, nameBuf, payload);

    // Central directory file header (46 bytes + filename)
    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0); // signature
    centralHeader.writeUInt16LE(0x0314, 4); // version made by: Unix (3), 2.0 (20)
    centralHeader.writeUInt16LE(20, 6); // version needed
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 flag
    centralHeader.writeUInt16LE(method, 10);
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(fileCrc, 16);
    centralHeader.writeUInt32LE(payload.length, 20);
    centralHeader.writeUInt32LE(uncompressedSize, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30); // extra length
    centralHeader.writeUInt16LE(0, 32); // comment length
    centralHeader.writeUInt16LE(0, 34); // disk number
    centralHeader.writeUInt16LE(0, 36); // internal attrs
    centralHeader.writeUInt32LE(externalAttrs, 38); // external attrs
    centralHeader.writeUInt32LE(localOffset, 42);

    centralChunks.push(centralHeader, nameBuf);
    localOffset += localHeader.length + nameBuf.length + payload.length;
  }

  const centralDirBuf = Buffer.concat(centralChunks);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralDirBuf.length, 12);
  eocd.writeUInt32LE(localOffset, 16);
  eocd.writeUInt16LE(0, 20);

  fs.mkdirSync(path.dirname(outputZipPath), { recursive: true });
  fs.writeFileSync(outputZipPath, Buffer.concat([...localChunks, centralDirBuf, eocd]));
  return {
    fileCount: files.length,
    entries: files.map((f) => (rootPrefix ? `${rootPrefix}/${f.relPosix}` : f.relPosix)),
  };
}

function findWindowsCsc() {
  const candidates = [
    process.env.CSC_EXE || '',
    'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe',
    'C:\\Windows\\Microsoft.NET\\Framework\\v4.0.30319\\csc.exe',
  ].filter(Boolean);

  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

function copyEngineModules(srcPkgDir, destEngineDir) {
  fs.mkdirSync(destEngineDir, { recursive: true });

  const rootAllow = new Set([
    'engine.js',
    'campaigns.js',
    'model-config.js',
    'mp-host.js',
    'icon.svg',
    'package.json',
    'README.md',
  ]);

  for (const entry of fs.readdirSync(srcPkgDir, { withFileTypes: true })) {
    const srcFull = path.join(srcPkgDir, entry.name);
    const dstFull = path.join(destEngineDir, entry.name);

    if (entry.isFile() && rootAllow.has(entry.name)) {
      fs.copyFileSync(srcFull, dstFull);
    } else if (entry.isDirectory() && (entry.name === 'systems' || entry.name === 'locale')) {
      copyDirFiltered(srcFull, dstFull);
    }
  }
}

function copyDirFiltered(srcDir, dstDir, options = {}) {
  fs.mkdirSync(dstDir, { recursive: true });
  const entries = fs.readdirSync(srcDir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name === 'node_modules' || entry.name === 'data' || entry.name === 'deploy' || entry.name === '.git') {
      continue;
    }
    if (entry.name.endsWith('.bak') || entry.name.endsWith('.log')) {
      continue;
    }
    const srcFull = path.join(srcDir, entry.name);
    const dstFull = path.join(dstDir, entry.name);

    if (entry.isDirectory()) {
      copyDirFiltered(srcFull, dstFull, options);
    } else if (entry.isFile()) {
      if (options.rewriteServerEngineImports && /\.(m?js)$/i.test(entry.name)) {
        const raw = fs.readFileSync(srcFull, 'utf8');
        // Rewrite repo-relative ../packages/dsh-trpg-desk references to bundled ../engine
        const rewritten = raw.replace(/\.\.\/packages\/dsh-trpg-desk\b/g, '../engine');
        fs.writeFileSync(dstFull, rewritten, 'utf8');
      } else {
        fs.copyFileSync(srcFull, dstFull);
      }
    }
  }
}

function stageCommonBundlePayload(targetBaseDir, icoPath) {
  const pkgSrc = path.join(REPO_ROOT, 'packages', 'dsh-trpg-desk');
  const serverSrc = path.join(REPO_ROOT, 'server');

  copyEngineModules(pkgSrc, path.join(targetBaseDir, 'engine'));
  copyDirFiltered(serverSrc, path.join(targetBaseDir, 'server'), {
    rewriteServerEngineImports: true,
  });

  const desktopSub = path.join(targetBaseDir, 'desktop');
  fs.mkdirSync(desktopSub, { recursive: true });
  fs.copyFileSync(path.join(DESKTOP_ROOT, 'local-host.mjs'), path.join(desktopSub, 'local-host.mjs'));
  fs.copyFileSync(path.join(DESKTOP_ROOT, 'updater.mjs'), path.join(desktopSub, 'updater.mjs'));
  fs.copyFileSync(path.join(DESKTOP_ROOT, 'desktop-shell.js'), path.join(desktopSub, 'desktop-shell.js'));
  fs.copyFileSync(path.join(DESKTOP_ROOT, 'desktop-shell.css'), path.join(desktopSub, 'desktop-shell.css'));
  fs.copyFileSync(icoPath, path.join(desktopSub, 'trpg-desk.ico'));

  fs.copyFileSync(
    path.join(DESKTOP_ROOT, 'README-DESKTOP.md'),
    path.join(targetBaseDir, 'README-DESKTOP.md'),
  );

  const bundlePkg = {
    name: 'dsh-trpg-desk-desktop-standalone',
    version: VERSION,
    private: true,
    type: 'module',
    description: 'TRPG Desk Desktop v2.0.0 — Standalone Self-Contained Dual-Backend Release Bundle',
    license: 'MIT',
    engines: { node: '>=20.0.0' },
    scripts: {
      start: 'node ./desktop/local-host.mjs --open-browser',
    },
  };
  fs.writeFileSync(
    path.join(targetBaseDir, 'package.json'),
    `${JSON.stringify(bundlePkg, null, 2)}\n`,
    'utf8',
  );
}

function compileWindowsLauncherExe(csPath, icoPath, outExePath) {
  const csc = findWindowsCsc();
  if (!csc) {
    throw new Error('Windows C# compiler (csc.exe) not found under C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe');
  }
  fs.mkdirSync(path.dirname(outExePath), { recursive: true });

  execFileSync(
    csc,
    [
      '/nologo',
      '/optimize+',
      '/target:winexe',
      '/platform:x64',
      `/win32icon:${icoPath}`,
      '/r:System.dll,System.Core.dll,System.Drawing.dll,System.Windows.Forms.dll',
      `/out:${outExePath}`,
      csPath,
    ],
    { stdio: 'pipe' },
  );
}

function createMacAppBundleStructure(stageDir, icoPath) {
  const appRoot = path.join(stageDir, 'TRPGDesk.app', 'Contents');
  const macOsDir = path.join(appRoot, 'MacOS');
  const resourcesDir = path.join(appRoot, 'Resources');
  fs.mkdirSync(macOsDir, { recursive: true });
  fs.mkdirSync(resourcesDir, { recursive: true });

  stageCommonBundlePayload(resourcesDir, icoPath);

  const infoPlist = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key>
  <string>TRPG Desk Desktop</string>
  <key>CFBundleDisplayName</key>
  <string>TRPG Desk · 跑团台独立桌面版</string>
  <key>CFBundleIdentifier</key>
  <string>io.github.zekonxu.trpgdesk.desktop</string>
  <key>CFBundleVersion</key>
  <string>${VERSION}</string>
  <key>CFBundleShortVersionString</key>
  <string>${VERSION}</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleExecutable</key>
  <string>TRPGDesk</string>
  <key>NSHighResolutionCapable</key>
  <true/>
</dict>
</plist>
`;
  fs.writeFileSync(path.join(appRoot, 'Info.plist'), infoPlist, 'utf8');

  const macExec = `#!/usr/bin/env bash
set -euo pipefail
CONTENTS_DIR="$(cd "$(dirname "$0")/.." && pwd)"
RES_DIR="$CONTENTS_DIR/Resources"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null 2>&1; then
  osascript -e 'display alert "TRPG Desk Desktop · 需要 Node.js v20+" message "请安装 Node.js (https://nodejs.org/) 后再次启动 TRPGDesk.app。" as warning' || true
  exit 1
fi
exec node "$RES_DIR/desktop/local-host.mjs" --host 127.0.0.1 --port 0 --open-browser
`;
  fs.writeFileSync(path.join(macOsDir, 'TRPGDesk'), macExec, 'utf8');

  fs.copyFileSync(
    path.join(DESKTOP_ROOT, 'launchers', 'Start-TRPGDesk.command'),
    path.join(stageDir, 'Start-TRPGDesk.command'),
  );
  // Also copy top-level convenience symlinks/files for command script
  stageCommonBundlePayload(stageDir, icoPath);
}

export function buildDesktopRelease(options = {}) {
  const defaultTarget = process.platform === 'win32'
    ? 'win-x64'
    : (process.platform === 'darwin' ? 'macos' : 'linux-x64');
  const requested = options.platform || defaultTarget;
  const targets = requested === 'all'
    ? ['win-x64', 'macos', 'linux-x64']
    : [requested];

  const icoPath = path.join(DESKTOP_ROOT, 'win-launcher', 'trpg-desk.ico');
  if (!fs.existsSync(icoPath) || options.regenIcon) {
    generateTrpgDeskIco(icoPath);
  }

  fs.mkdirSync(DIST_DIR, { recursive: true });
  const results = [];

  for (const target of targets) {
    const tempStage = fs.mkdtempSync(path.join(os.tmpdir(), `trpg-desk-${target}-`));
    try {
      if (target === 'win-x64') {
        stageCommonBundlePayload(tempStage, icoPath);
        fs.copyFileSync(
          path.join(DESKTOP_ROOT, 'launchers', 'Start-TRPGDesk.cmd'),
          path.join(tempStage, 'Start-TRPGDesk.cmd'),
        );

        let exeInfo = null;
        if (process.platform === 'win32') {
          const csPath = path.join(DESKTOP_ROOT, 'win-launcher', 'Program.cs');
          const stageExe = path.join(tempStage, 'TRPGDesk.exe');
          compileWindowsLauncherExe(csPath, icoPath, stageExe);

          // Mirror standalone TRPGDesk.exe into gitignored dist/ for direct inspection & smoke tests
          const distExe = path.join(DIST_DIR, 'TRPGDesk.exe');
          fs.copyFileSync(stageExe, distExe);
          exeInfo = {
            exePath: distExe,
            exeBytes: fs.statSync(distExe).size,
            exeSha256: sha256File(distExe),
          };
        } else if (options.requireWinExe) {
          throw new Error('Building native TRPGDesk.exe requires a Windows host with csc.exe');
        }

        const zipPath = path.join(DIST_DIR, `dsh-trpg-desk-desktop-win-x64-v${VERSION}.zip`);
        const zipMeta = writeZipArchive(tempStage, zipPath);
        results.push({
          target,
          zipPath,
          zipBytes: fs.statSync(zipPath).size,
          zipSha256: sha256File(zipPath),
          fileCount: zipMeta.fileCount,
          entries: zipMeta.entries,
          ...(exeInfo || {}),
        });
      } else if (target === 'macos') {
        createMacAppBundleStructure(tempStage, icoPath);
        const zipPath = path.join(DIST_DIR, `dsh-trpg-desk-desktop-macos-v${VERSION}.zip`);
        const zipMeta = writeZipArchive(tempStage, zipPath);
        results.push({
          target,
          zipPath,
          zipBytes: fs.statSync(zipPath).size,
          zipSha256: sha256File(zipPath),
          fileCount: zipMeta.fileCount,
          entries: zipMeta.entries,
        });
      } else if (target === 'linux-x64') {
        stageCommonBundlePayload(tempStage, icoPath);
        fs.copyFileSync(
          path.join(DESKTOP_ROOT, 'launchers', 'start-trpg-desk.sh'),
          path.join(tempStage, 'start-trpg-desk.sh'),
        );
        const desktopEntry = `[Desktop Entry]
Type=Application
Name=TRPG Desk Desktop v${VERSION}
Comment=Standalone Dual-Backend AI TRPG Table
Exec=./start-trpg-desk.sh
Terminal=false
Categories=Game;RolePlaying;
`;
        fs.writeFileSync(path.join(tempStage, 'trpg-desk.desktop'), desktopEntry, 'utf8');

        const zipPath = path.join(DIST_DIR, `dsh-trpg-desk-desktop-linux-x64-v${VERSION}.zip`);
        const zipMeta = writeZipArchive(tempStage, zipPath);
        results.push({
          target,
          zipPath,
          zipBytes: fs.statSync(zipPath).size,
          zipSha256: sha256File(zipPath),
          fileCount: zipMeta.fileCount,
          entries: zipMeta.entries,
        });
      } else {
        throw new Error(`Unsupported target platform: ${target}`);
      }
    } finally {
      fs.rmSync(tempStage, { recursive: true, force: true });
    }
  }

  return results;
}

function parseArgs(argv) {
  const opts = {};
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--platform' && argv[i + 1]) {
      opts.platform = argv[++i];
    } else if (a === '--regen-icon') {
      opts.regenIcon = true;
    }
  }
  return opts;
}

const isDirectEntry = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectEntry) {
  const opts = parseArgs(process.argv.slice(2));
  const built = buildDesktopRelease(opts);
  for (const item of built) {
    if (item.exePath) {
      console.log(`[build-desktop] Compiled ${item.exePath} (${item.exeBytes} bytes, sha256: ${item.exeSha256})`);
    }
    console.log(`[build-desktop] Packaged ${item.zipPath} (${item.zipBytes} bytes, ${item.fileCount} files, sha256: ${item.zipSha256})`);
  }
}
