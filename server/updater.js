/**
 * Standalone Zero-Dependency GitHub Release Online Self-Updater for `dsh-trpg-server` (v2.3.0)
 *
 * Uses only Node.js built-ins (`node:fs`, `node:os`, `node:path`, `node:crypto`, `node:zlib`, `node:child_process`).
 * - `checkServerUpdate()`: queries GitHub Releases API (`/repos/<repo>/releases/latest`), respecting `TRPG_UPDATE_REPO`.
 * - `applyServerUpdate()`: downloads release `.tar.gz`, verifies SHA-256 when available, extracts the `server/` tree
 *   using a built-in USTAR/PAX tar.gz parser (zero shell `tar` dependency!), runs `node --check index.js`,
 *   backs up current server code to `DATA_DIR/backups/server-code-<prev>-<ts>/`, overlays updated files
 *   strictly excluding `data/`, and triggers automatic kernel restart (`systemd` `INVOCATION_ID` exit or detached respawn).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { createHash, randomInt } from 'node:crypto';
import { execFileSync, spawn } from 'node:child_process';

export const DEFAULT_UPDATE_REPO = 'Zekon-Xu/dsh-trpg-desk';
export const DEFAULT_GITHUB_API_BASE = 'https://api.github.com';

export function normalizeVersion(raw) {
  const s = String(raw || '').trim().replace(/^v/i, '');
  const match = s.match(/^(\d+)\.(\d+)\.(\d+)(?:-([A-Za-z0-9.-]+))?/);
  if (!match) return '0.0.0';
  return `${Number(match[1])}.${Number(match[2])}.${Number(match[3])}${match[4] ? `-${match[4]}` : ''}`;
}

export function compareSemver(a, b) {
  const pa = normalizeVersion(a).split('-')[0].split('.').map((n) => Number(n) || 0);
  const pb = normalizeVersion(b).split('-')[0].split('.').map((n) => Number(n) || 0);
  for (let i = 0; i < 3; i += 1) {
    if (pa[i] > pb[i]) return 1;
    if (pa[i] < pb[i]) return -1;
  }
  return 0;
}

function safeTimestamp() {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

function sha256Hex(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

export function parseSha256Sums(text) {
  const map = {};
  if (typeof text !== 'string') return map;
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const m = trimmed.match(/^([a-fA-F0-9]{64})\s+\*?(.+)$/);
    if (m) {
      map[path.basename(m[2].trim())] = m[1].toLowerCase();
      map[m[2].trim()] = m[1].toLowerCase();
    }
  }
  return map;
}

/* -------------------------------------------------------------------------- */
/* Built-In Pure-JS USTAR / PAX `.tar.gz` Archive Parser & Builder            */
/* -------------------------------------------------------------------------- */

function readNullTerminated(buf, start, len) {
  const slice = buf.subarray(start, start + len);
  const zero = slice.indexOf(0);
  return (zero >= 0 ? slice.subarray(0, zero) : slice).toString('utf8');
}

function parseOctal(buf, start, len) {
  const raw = readNullTerminated(buf, start, len).trim();
  if (!raw) return 0;
  return parseInt(raw, 8) || 0;
}

function parsePaxPath(paxBuf) {
  const text = paxBuf.toString('utf8');
  let pos = 0;
  while (pos < text.length) {
    const sp = text.indexOf(' ', pos);
    if (sp < 0) break;
    const recLen = parseInt(text.slice(pos, sp), 10);
    if (!Number.isFinite(recLen) || recLen <= 0) break;
    const record = text.slice(sp + 1, pos + recLen);
    if (record.startsWith('path=')) {
      return record.slice(5).replace(/\n$/, '');
    }
    pos += recLen;
  }
  return null;
}

/**
 * Extract a `.tar.gz` buffer safely into `destDir`, guarding against path traversal.
 */
export function extractTarGzToDir(gzBuffer, destDir) {
  const tarBuf = zlib.gunzipSync(gzBuffer);
  fs.mkdirSync(destDir, { recursive: true });
  const absDest = path.resolve(destDir);

  let offset = 0;
  let nextLongName = null;
  let nextPaxPath = null;
  const extractedFiles = [];

  while (offset + 512 <= tarBuf.length) {
    const header = tarBuf.subarray(offset, offset + 512);
    offset += 512;

    // Two consecutive zero blocks mark end-of-archive
    let allZero = true;
    for (let i = 0; i < 512; i += 1) {
      if (header[i] !== 0) {
        allZero = false;
        break;
      }
    }
    if (allZero) break;

    const nameField = readNullTerminated(header, 0, 100);
    const size = parseOctal(header, 124, 12);
    const typeFlag = String.fromCharCode(header[156] || 48);
    const prefixField = readNullTerminated(header, 345, 155);

    const dataStart = offset;
    const dataEnd = Math.min(tarBuf.length, offset + size);
    const fileData = tarBuf.subarray(dataStart, dataEnd);
    const paddedBlocks = Math.ceil(size / 512) * 512;
    offset += paddedBlocks;

    if (typeFlag === 'L') {
      nextLongName = fileData.toString('utf8').replace(/\0+$/, '');
      continue;
    }
    if (typeFlag === 'x') {
      const p = parsePaxPath(fileData);
      if (p) nextPaxPath = p;
      continue;
    }
    if (typeFlag === 'g') {
      continue;
    }

    let entryPath = nextPaxPath || nextLongName || (prefixField ? `${prefixField}/${nameField}` : nameField);
    nextLongName = null;
    nextPaxPath = null;

    entryPath = String(entryPath || '').replace(/\\/g, '/').replace(/^\/+/, '');
    if (!entryPath || entryPath === '.') continue;

    const normalized = path.posix.normalize(entryPath);
    if (normalized.startsWith('..') || path.posix.isAbsolute(normalized)) {
      continue;
    }

    const outPath = path.resolve(absDest, normalized);
    const rel = path.relative(absDest, outPath);
    if (rel.startsWith('..') || path.isAbsolute(rel)) {
      continue;
    }

    if (typeFlag === '5' || entryPath.endsWith('/')) {
      fs.mkdirSync(outPath, { recursive: true });
    } else if (typeFlag === '0' || typeFlag === '\0') {
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, fileData);
      extractedFiles.push(normalized);
    }
  }

  return extractedFiles;
}

/**
 * Create a standard USTAR `.tar.gz` Buffer from `{ path, content }[]` entries (used in unit tests).
 */
export function createTarGzBuffer(entries = []) {
  const chunks = [];
  for (const item of entries) {
    const cleanPath = String(item.path || '').replace(/\\/g, '/').replace(/^\/+/, '');
    const contentBuf = Buffer.isBuffer(item.content)
      ? item.content
      : Buffer.from(String(item.content ?? ''), 'utf8');

    const header = Buffer.alloc(512, 0);
    let namePart = cleanPath;
    let prefixPart = '';
    if (Buffer.byteLength(cleanPath, 'utf8') > 100) {
      const idx = cleanPath.lastIndexOf('/');
      if (idx > 0) {
        prefixPart = cleanPath.slice(0, idx);
        namePart = cleanPath.slice(idx + 1);
      }
    }

    header.write(namePart, 0, Math.min(100, Buffer.byteLength(namePart, 'utf8')), 'utf8');
    header.write('0000644\0', 100, 8, 'ascii');
    header.write('0000000\0', 108, 8, 'ascii');
    header.write('0000000\0', 116, 8, 'ascii');
    header.write(`${contentBuf.length.toString(8).padStart(11, '0')}\0`, 124, 12, 'ascii');
    header.write(`${Math.floor(Date.now() / 1000).toString(8).padStart(11, '0')}\0`, 136, 12, 'ascii');
    header.fill(0x20, 148, 156);
    header.write('0', 156, 1, 'ascii');
    header.write('ustar\0', 257, 6, 'ascii');
    header.write('00', 263, 2, 'ascii');
    if (prefixPart) {
      header.write(prefixPart, 345, Math.min(155, Buffer.byteLength(prefixPart, 'utf8')), 'utf8');
    }

    let sum = 0;
    for (let i = 0; i < 512; i += 1) sum += header[i];
    header.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148, 8, 'ascii');

    chunks.push(header);
    if (contentBuf.length > 0) {
      chunks.push(contentBuf);
      const rem = contentBuf.length % 512;
      if (rem !== 0) {
        chunks.push(Buffer.alloc(512 - rem, 0));
      }
    }
  }
  chunks.push(Buffer.alloc(1024, 0));
  return zlib.gzipSync(Buffer.concat(chunks));
}

/* -------------------------------------------------------------------------- */
/* GitHub Release Query & Overlay Self-Update                                 */
/* -------------------------------------------------------------------------- */

async function fetchWithTimeout(url, options = {}, timeoutMs = 20_000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...options,
      redirect: 'follow',
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function checkServerUpdate(currentVersion, options = {}) {
  const repo = String(options.repo || process.env.TRPG_UPDATE_REPO || DEFAULT_UPDATE_REPO).trim();
  const apiBase = String(options.apiBase || process.env.TRPG_UPDATE_API_BASE || DEFAULT_GITHUB_API_BASE)
    .trim()
    .replace(/\/+$/, '');
  const curVer = normalizeVersion(currentVersion);
  const url = `${apiBase}/repos/${repo}/releases/latest`;

  const res = await fetchWithTimeout(url, {
    method: 'GET',
    headers: {
      Accept: 'application/vnd.github+json',
      'User-Agent': `dsh-trpg-server/${curVer}`,
    },
  });

  if (!res.ok) {
    const err = new Error(`查询 GitHub Release 更新失败（HTTP ${res.status}）`);
    err.status = 502;
    err.code = 'UPDATE_CHECK_FAILED';
    throw err;
  }

  const data = await res.json();
  const tagName = String(data.tag_name || data.name || '').trim();
  const latestVersion = normalizeVersion(tagName);
  const assets = Array.isArray(data.assets) ? data.assets : [];
  const shaAsset = assets.find((a) => a && typeof a.name === 'string' && /sha256sums\.txt$/i.test(a.name));
  const serverTgzAsset = assets.find((a) => a && typeof a.name === 'string' && /^dsh-trpg-server.*\.tar\.gz$/i.test(a.name));
  const tarballUrl = (serverTgzAsset && serverTgzAsset.browser_download_url)
    || data.tarball_url
    || (tagName ? `https://codeload.github.com/${repo}/tar.gz/refs/tags/${encodeURIComponent(tagName)}` : '');

  return {
    ok: true,
    repo,
    currentVersion: curVer,
    latestVersion,
    updateAvailable: compareSemver(latestVersion, curVer) > 0,
    tagName,
    releaseName: String(data.name || tagName || latestVersion),
    releaseNotes: String(data.body || ''),
    htmlUrl: String(data.html_url || `https://github.com/${repo}/releases`),
    tarballUrl,
    tarballAssetName: serverTgzAsset ? serverTgzAsset.name : '',
    sha256SumsUrl: shaAsset ? String(shaAsset.browser_download_url || '') : '',
    publishedAt: String(data.published_at || ''),
    checkedAt: new Date().toISOString(),
  };
}

function copyTreeExcludingData(srcDir, dstDir, excludedTopNames = new Set(['data', 'node_modules'])) {
  let copied = 0;
  function walk(curSrc, curDst, depth) {
    fs.mkdirSync(curDst, { recursive: true });
    for (const entry of fs.readdirSync(curSrc, { withFileTypes: true })) {
      if (depth === 0 && excludedTopNames.has(entry.name)) continue;
      const sPath = path.join(curSrc, entry.name);
      const dPath = path.join(curDst, entry.name);
      if (entry.isDirectory()) {
        walk(sPath, dPath, depth + 1);
      } else if (entry.isFile()) {
        fs.copyFileSync(sPath, dPath);
        copied += 1;
      }
    }
  }
  walk(srcDir, dstDir, 0);
  return copied;
}

function locateStagedServerDir(stagingRoot) {
  if (fs.existsSync(path.join(stagingRoot, 'index.js'))) {
    return stagingRoot;
  }
  if (fs.existsSync(path.join(stagingRoot, 'server', 'index.js'))) {
    return path.join(stagingRoot, 'server');
  }
  for (const entry of fs.readdirSync(stagingRoot, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const sub = path.join(stagingRoot, entry.name);
    if (fs.existsSync(path.join(sub, 'server', 'index.js'))) {
      return path.join(sub, 'server');
    }
    if (fs.existsSync(path.join(sub, 'index.js'))) {
      return sub;
    }
  }
  return null;
}

export async function applyServerUpdate(options = {}) {
  const currentVersion = normalizeVersion(options.currentVersion || '0.0.0');
  const serverDir = path.resolve(options.serverDir || '.');
  const dataDir = path.resolve(options.dataDir || path.join(serverDir, 'data'));

  let releaseInfo = options.releaseInfo || null;
  if (!releaseInfo) {
    if (options.targetUrl) {
      releaseInfo = {
        latestVersion: normalizeVersion(options.targetVersion || currentVersion),
        tagName: String(options.tagName || `v${options.targetVersion || currentVersion}`),
        tarballUrl: String(options.targetUrl),
        tarballAssetName: path.basename(String(options.targetUrl)),
        sha256SumsUrl: String(options.sha256SumsUrl || ''),
      };
    } else {
      releaseInfo = await checkServerUpdate(currentVersion, options);
    }
  }

  if (!releaseInfo.tarballUrl) {
    const err = new Error('Release 中未找到可下载的源码压缩包地址（tarball_url）。');
    err.status = 400;
    err.code = 'MISSING_TARBALL_URL';
    throw err;
  }

  // Optional SHA256SUMS.txt verification if matching asset exists
  let expectedHash = typeof options.expectedSha256 === 'string' ? options.expectedSha256.trim().toLowerCase() : '';
  if (!expectedHash && releaseInfo.sha256SumsUrl && releaseInfo.tarballAssetName) {
    try {
      const sumRes = await fetchWithTimeout(releaseInfo.sha256SumsUrl, {
        headers: { 'User-Agent': `dsh-trpg-server/${currentVersion}` },
      });
      if (sumRes.ok) {
        const sums = parseSha256Sums(await sumRes.text());
        if (sums[releaseInfo.tarballAssetName]) {
          expectedHash = sums[releaseInfo.tarballAssetName];
        }
      }
    } catch {
      // Non-fatal if checksum lookup unavailable for source tarball
    }
  }

  const dlRes = await fetchWithTimeout(releaseInfo.tarballUrl, {
    headers: { 'User-Agent': `dsh-trpg-server/${currentVersion}` },
  }, 60_000);
  if (!dlRes.ok) {
    const err = new Error(`下载更新包失败（HTTP ${dlRes.status}）`);
    err.status = 502;
    err.code = 'UPDATE_DOWNLOAD_FAILED';
    throw err;
  }

  const gzBuf = Buffer.from(await dlRes.arrayBuffer());
  const actualHash = sha256Hex(gzBuf);
  if (expectedHash && actualHash !== expectedHash) {
    const err = new Error(`更新包 SHA-256 校验失败（期望 ${expectedHash.slice(0, 12)}…，实际 ${actualHash.slice(0, 12)}…）。`);
    err.status = 422;
    err.code = 'SHA256_MISMATCH';
    throw err;
  }

  const stagingDir = path.join(os.tmpdir(), `dsh-trpg-server-update-${Date.now()}-${randomInt(1000, 9999)}`);
  try {
    extractTarGzToDir(gzBuf, stagingDir);
    const stagedServerDir = locateStagedServerDir(stagingDir);
    if (!stagedServerDir) {
      const err = new Error('下载的压缩包内未找到 server/index.js，已中止覆盖。');
      err.status = 422;
      err.code = 'INVALID_UPDATE_ARCHIVE';
      throw err;
    }

    // Syntax check staged server entry BEFORE touching live code!
    try {
      execFileSync(process.execPath, ['--check', path.join(stagedServerDir, 'index.js')], {
        stdio: 'pipe',
        timeout: 15_000,
      });
    } catch (chkErr) {
      const err = new Error(`新版本 server/index.js 语法校验未通过：${chkErr.message}`);
      err.status = 422;
      err.code = 'SYNTAX_CHECK_FAILED';
      throw err;
    }

    // Backup current server code (strictly excluding `data/` and `node_modules/`)
    const backupDir = path.join(dataDir, 'backups', `server-code-${currentVersion}-${safeTimestamp()}`);
    copyTreeExcludingData(serverDir, backupDir, new Set(['data', 'node_modules']));

    // Overlay updated server files (strictly excluding `data/`!)
    const copiedFilesCount = copyTreeExcludingData(stagedServerDir, serverDir, new Set(['data', 'node_modules']));

    const restartDelayMs = Number.isFinite(Number(options.restartDelayMs))
      ? Math.max(100, Math.trunc(Number(options.restartDelayMs)))
      : 1500;

    if (!options.dryRunRestart) {
      const timer = setTimeout(() => {
        if (typeof options.onRestart === 'function') {
          options.onRestart();
          return;
        }
        if (process.env.INVOCATION_ID) {
          // Under systemd with Restart=always: clean exit triggers immediate kernel restart
          process.exit(0);
          return;
        }
        // Standalone Node process: spawn detached replacement child before exiting
        try {
          const child = spawn(
            process.execPath,
            [path.join(serverDir, 'index.js'), ...process.argv.slice(2)],
            {
              detached: true,
              stdio: 'ignore',
              env: process.env,
              cwd: serverDir,
            },
          );
          child.unref();
        } catch {
          // Best-effort respawn
        }
        process.exit(0);
      }, restartDelayMs);
      if (typeof timer.unref === 'function') timer.unref();
    }

    return {
      ok: true,
      previousVersion: currentVersion,
      upgradedTo: releaseInfo.latestVersion || currentVersion,
      tagName: releaseInfo.tagName || '',
      sha256: actualHash,
      backupDir,
      copiedFilesCount,
      restarting: true,
      restartMode: process.env.INVOCATION_ID ? 'systemd' : 'detached-respawn',
    };
  } finally {
    try {
      fs.rmSync(stagingDir, { recursive: true, force: true });
    } catch {
      // Ignore temp cleanup race
    }
  }
}
