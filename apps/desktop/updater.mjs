/**
 * TRPG Desk Desktop v2.3.0 — One-Click GitHub Online Self-Updater (updater.mjs)
 *
 * Pure zero-dependency Node.js module:
 *   - Checks https://api.github.com/repos/Zekon-Xu/dsh-trpg-desk/releases/latest
 *     (overridable via TRPG_UPDATE_REPO or TRPG_UPDATE_API_URL, proxy-aware via HTTPS_PROXY/HTTP_PROXY)
 *   - Downloads platform release zip into %TEMP%\trpg-desk-update-<ver>\
 *   - Verifies SHA-256 against release SHA256SUMS.txt when present
 *   - Safely extracts PKZIP archive (Zip-Slip guarded)
 *   - Launches native Windows Installer Popup (TRPGDesk.exe --apply-update) preserving %APPDATA%\TRPGDesk\data
 */
import http from 'node:http';
import https from 'node:https';
import tls from 'node:tls';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';

export const DEFAULT_UPDATE_REPO = 'Zekon-Xu/dsh-trpg-desk';

export function normalizeVersionTag(raw) {
  if (typeof raw !== 'string') return '0.0.0';
  return raw.trim().replace(/^v/i, '');
}

export function compareSemver(aRaw, bRaw) {
  const parse = (v) => {
    const clean = normalizeVersionTag(v);
    const [core, pre = ''] = clean.split('-', 2);
    const parts = core.split('.').map((n) => {
      const num = Number.parseInt(n, 10);
      return Number.isFinite(num) ? num : 0;
    });
    return {
      major: parts[0] || 0,
      minor: parts[1] || 0,
      patch: parts[2] || 0,
      pre,
    };
  };
  const a = parse(aRaw);
  const b = parse(bRaw);
  if (a.major !== b.major) return a.major > b.major ? 1 : -1;
  if (a.minor !== b.minor) return a.minor > b.minor ? 1 : -1;
  if (a.patch !== b.patch) return a.patch > b.patch ? 1 : -1;
  if (a.pre === b.pre) return 0;
  if (!a.pre && b.pre) return 1;
  if (a.pre && !b.pre) return -1;
  return a.pre.localeCompare(b.pre);
}

export function parseSha256Sums(text) {
  const map = new Map();
  if (typeof text !== 'string') return map;
  const lines = text.split(/\r?\n/);
  for (const line of lines) {
    const m = line.trim().match(/^([a-fA-F0-9]{64})\s+\*?(.+)$/);
    if (!m) continue;
    const hash = m[1].toLowerCase();
    const filename = path.basename(m[2].trim());
    if (filename) map.set(filename, hash);
  }
  return map;
}

function isLoopbackHost(hostname) {
  const h = String(hostname || '').toLowerCase();
  return h === '127.0.0.1' || h === 'localhost' || h === '::1' || h === '[::1]';
}

function resolveProxyUrl(targetUrlObj) {
  if (isLoopbackHost(targetUrlObj.hostname)) return null;
  const raw = targetUrlObj.protocol === 'https:'
    ? (process.env.HTTPS_PROXY || process.env.https_proxy || process.env.HTTP_PROXY || process.env.http_proxy || '')
    : (process.env.HTTP_PROXY || process.env.http_proxy || '');
  if (!raw.trim()) return null;
  try {
    return new URL(raw.trim());
  } catch {
    return null;
  }
}

function openProxiedTlsSocket(proxyUrl, targetHost, targetPort, timeoutMs) {
  return new Promise((resolve, reject) => {
    const proxyClient = proxyUrl.protocol === 'https:' ? https : http;
    const proxyPort = proxyUrl.port ? Number(proxyUrl.port) : (proxyUrl.protocol === 'https:' ? 443 : 80);
    const connectReq = proxyClient.request({
      host: proxyUrl.hostname,
      port: proxyPort,
      method: 'CONNECT',
      path: `${targetHost}:${targetPort}`,
      headers: { Host: `${targetHost}:${targetPort}` },
    });
    connectReq.setTimeout(timeoutMs, () => {
      connectReq.destroy(new Error(`Proxy CONNECT timeout (${timeoutMs}ms)`));
    });
    connectReq.on('connect', (res, socket) => {
      if (res.statusCode !== 200) {
        socket.destroy();
        reject(new Error(`Proxy CONNECT failed with HTTP ${res.statusCode}`));
        return;
      }
      const tlsSocket = tls.connect({
        socket,
        servername: targetHost,
      });
      tlsSocket.once('secureConnect', () => resolve(tlsSocket));
      tlsSocket.once('error', reject);
    });
    connectReq.on('error', reject);
    connectReq.end();
  });
}

function httpGetBufferOnce(urlString, options = {}) {
  return new Promise(async (resolve, reject) => {
    const parsed = new URL(urlString);
    const timeoutMs = options.timeoutMs || 15000;
    const maxBytes = options.maxBytes || 64 * 1024 * 1024;
    const proxyUrl = resolveProxyUrl(parsed);

    const headers = {
      'User-Agent': `TRPGDesk-Desktop/${options.currentVersion || '2.3.0'}`,
      ...(options.headers || {}),
    };

    try {
      let req;
      if (proxyUrl && parsed.protocol === 'https:') {
        const targetPort = parsed.port ? Number(parsed.port) : 443;
        const tlsSocket = await openProxiedTlsSocket(proxyUrl, parsed.hostname, targetPort, timeoutMs);
        req = https.request({
          host: parsed.hostname,
          port: targetPort,
          path: `${parsed.pathname}${parsed.search || ''}`,
          method: 'GET',
          headers,
          createConnection: () => tlsSocket,
        });
      } else if (proxyUrl && parsed.protocol === 'http:') {
        const proxyPort = proxyUrl.port ? Number(proxyUrl.port) : 80;
        req = http.request({
          host: proxyUrl.hostname,
          port: proxyPort,
          path: parsed.href,
          method: 'GET',
          headers: {
            ...headers,
            Host: parsed.host,
          },
        });
      } else {
        const client = parsed.protocol === 'https:' ? https : http;
        req = client.request(parsed, { method: 'GET', headers });
      }

      req.setTimeout(timeoutMs, () => {
        req.destroy(new Error(`请求超时 (${timeoutMs}ms)`));
      });

      req.on('response', (res) => {
        const statusCode = res.statusCode || 500;
        if ([301, 302, 303, 307, 308].includes(statusCode) && res.headers.location) {
          res.resume();
          resolve({
            statusCode,
            redirectLocation: new URL(res.headers.location, parsed).href,
            headers: res.headers,
            buffer: Buffer.alloc(0),
          });
          return;
        }

        const chunks = [];
        let total = 0;
        res.on('data', (chunk) => {
          total += chunk.length;
          if (total > maxBytes) {
            res.destroy(new Error('下载文件超出最大体积限制'));
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () => {
          resolve({
            statusCode,
            redirectLocation: null,
            headers: res.headers,
            buffer: Buffer.concat(chunks),
          });
        });
        res.on('error', reject);
      });

      req.on('error', reject);
      req.end();
    } catch (err) {
      reject(err);
    }
  });
}

export async function httpGetBuffer(urlString, options = {}) {
  let current = urlString;
  const maxRedirects = options.maxRedirects ?? 6;
  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const res = await httpGetBufferOnce(current, options);
    if (res.redirectLocation) {
      current = res.redirectLocation;
      continue;
    }
    return res;
  }
  throw new Error('更新下载重定向次数过多。');
}

function selectDesktopAssetForPlatform(assets, platform = process.platform) {
  if (!Array.isArray(assets)) return null;
  const patterns = platform === 'win32'
    ? [/dsh-trpg-desk-desktop-win-x64.*\.zip$/i, /desktop.*win.*\.zip$/i]
    : (platform === 'darwin'
      ? [/dsh-trpg-desk-desktop-macos.*\.zip$/i, /desktop.*mac.*\.zip$/i]
      : [/dsh-trpg-desk-desktop-linux-x64.*\.zip$/i, /desktop.*linux.*\.zip$/i]);

  for (const re of patterns) {
    const hit = assets.find((a) => a && typeof a.name === 'string' && re.test(a.name) && a.browser_download_url);
    if (hit) return hit;
  }
  return null;
}

export async function checkDesktopUpdate(options = {}) {
  const currentVersion = normalizeVersionTag(options.currentVersion || '2.3.0');
  const repo = (options.repo || process.env.TRPG_UPDATE_REPO || DEFAULT_UPDATE_REPO).trim();
  const apiUrl = options.apiUrl
    || process.env.TRPG_UPDATE_API_URL
    || `https://api.github.com/repos/${repo}/releases/latest`;

  const resp = await httpGetBuffer(apiUrl, {
    currentVersion,
    timeoutMs: options.timeoutMs || 10000,
    headers: {
      Accept: 'application/vnd.github+json',
    },
  });

  if (resp.statusCode !== 200) {
    const err = new Error(`检查更新失败 (HTTP ${resp.statusCode})`);
    err.status = 502;
    throw err;
  }

  let release;
  try {
    release = JSON.parse(resp.buffer.toString('utf8'));
  } catch {
    const err = new Error('GitHub Release 响应不是合法 JSON。');
    err.status = 502;
    throw err;
  }

  const tagName = String(release.tag_name || release.name || '').trim();
  const latestVersion = normalizeVersionTag(tagName);
  const assets = Array.isArray(release.assets) ? release.assets : [];
  const targetAsset = selectDesktopAssetForPlatform(assets, options.platform || process.platform);
  const checksumAsset = assets.find(
    (a) => a && typeof a.name === 'string' && /^SHA256SUMS(-desktop)?\.txt$/i.test(a.name) && a.browser_download_url,
  ) || null;

  const hasUpdate = Boolean(latestVersion && compareSemver(latestVersion, currentVersion) > 0);

  return {
    ok: true,
    repo,
    currentVersion,
    latestVersion,
    tagName,
    hasUpdate,
    releaseName: String(release.name || tagName || ''),
    releaseNotes: String(release.body || '').slice(0, 4000),
    releaseUrl: String(release.html_url || `https://github.com/${repo}/releases`),
    publishedAt: String(release.published_at || ''),
    asset: targetAsset
      ? {
          name: targetAsset.name,
          size: Number(targetAsset.size || 0),
          downloadUrl: targetAsset.browser_download_url,
        }
      : null,
    checksumAsset: checksumAsset
      ? {
          name: checksumAsset.name,
          downloadUrl: checksumAsset.browser_download_url,
        }
      : null,
  };
}

/**
 * Pure Node.js Zip-Slip-safe PKZIP archive extractor.
 */
export function extractZipBufferSafe(zipBuf, destDir) {
  if (!Buffer.isBuffer(zipBuf) || zipBuf.length < 22 || zipBuf.readUInt32LE(0) !== 0x04034b50) {
    throw new Error('下载的更新压缩包不是有效的 ZIP 格式。');
  }

  let eocdOffset = -1;
  for (let i = zipBuf.length - 22; i >= Math.max(0, zipBuf.length - 65557); i -= 1) {
    if (zipBuf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new Error('更新压缩包缺少中央目录结尾记录 (EOCD)。');
  }

  const totalEntries = zipBuf.readUInt16LE(eocdOffset + 10);
  const centralDirOffset = zipBuf.readUInt32LE(eocdOffset + 16);
  const resolvedDest = path.resolve(destDir);
  fs.mkdirSync(resolvedDest, { recursive: true });

  const extracted = [];
  let ptr = centralDirOffset;
  for (let i = 0; i < totalEntries; i += 1) {
    if (zipBuf.readUInt32LE(ptr) !== 0x02014b50) {
      throw new Error('更新压缩包中央目录损坏。');
    }
    const method = zipBuf.readUInt16LE(ptr + 10);
    const compSize = zipBuf.readUInt32LE(ptr + 20);
    const uncompSize = zipBuf.readUInt32LE(ptr + 24);
    const nameLen = zipBuf.readUInt16LE(ptr + 28);
    const extraLen = zipBuf.readUInt16LE(ptr + 30);
    const commentLen = zipBuf.readUInt16LE(ptr + 32);
    const localOffset = zipBuf.readUInt32LE(ptr + 42);

    const entryName = zipBuf.subarray(ptr + 46, ptr + 46 + nameLen).toString('utf8');
    ptr += 46 + nameLen + extraLen + commentLen;

    if (!entryName || entryName.endsWith('/')) continue;

    // Zip-Slip guard
    const cleanParts = entryName.replace(/\\/g, '/').split('/').filter(Boolean);
    if (cleanParts.some((seg) => seg === '..' || seg === '.')) {
      throw new Error(`拒绝解压不安全路径：${entryName}`);
    }
    const outPath = path.resolve(resolvedDest, ...cleanParts);
    if (!outPath.startsWith(`${resolvedDest}${path.sep}`)) {
      throw new Error(`拒绝越界解压路径：${entryName}`);
    }

    if (zipBuf.readUInt32LE(localOffset) !== 0x04034b50) {
      throw new Error(`压缩包条目头损坏：${entryName}`);
    }
    const localNameLen = zipBuf.readUInt16LE(localOffset + 26);
    const localExtraLen = zipBuf.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const compData = zipBuf.subarray(dataStart, dataStart + compSize);

    let fileData;
    if (method === 0) {
      fileData = compData;
    } else if (method === 8) {
      fileData = zlib.inflateRawSync(compData);
    } else {
      throw new Error(`不支持的压缩算法 (${method})：${entryName}`);
    }
    if (fileData.length !== uncompSize) {
      throw new Error(`文件大小校验不匹配：${entryName}`);
    }

    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, fileData);
    extracted.push(entryName);
  }

  return extracted;
}

export async function applyDesktopUpdate(options = {}) {
  const currentVersion = normalizeVersionTag(options.currentVersion || '2.3.0');
  const check = options.checkResult || await checkDesktopUpdate({
    currentVersion,
    repo: options.repo,
    apiUrl: options.apiUrl,
    platform: options.platform,
    timeoutMs: options.timeoutMs,
  });

  if (!check.asset || !check.asset.downloadUrl) {
    const err = new Error('当前 Release 中未找到适配本操作系统的独立桌面版压缩包。');
    err.status = 404;
    throw err;
  }

  const safeVer = (check.latestVersion || 'latest').replace(/[^0-9A-Za-z._-]/g, '');
  const stageRoot = path.join(os.tmpdir(), `trpg-desk-update-${safeVer}-${Date.now()}`);
  const zipFilePath = path.join(stageRoot, check.asset.name);
  const extractedDir = path.join(stageRoot, 'extracted');
  fs.mkdirSync(stageRoot, { recursive: true });

  // 1. Download desktop release zip
  const dlResp = await httpGetBuffer(check.asset.downloadUrl, {
    currentVersion,
    timeoutMs: options.downloadTimeoutMs || 60000,
    maxBytes: 120 * 1024 * 1024,
  });
  if (dlResp.statusCode !== 200) {
    const err = new Error(`下载桌面更新包失败 (HTTP ${dlResp.statusCode})`);
    err.status = 502;
    throw err;
  }
  fs.writeFileSync(zipFilePath, dlResp.buffer);

  const actualSha256 = crypto.createHash('sha256').update(dlResp.buffer).digest('hex');
  let sha256Verified = false;
  let expectedSha256 = options.expectedSha256 ? String(options.expectedSha256).toLowerCase() : '';

  // 2. Verify SHA-256 against SHA256SUMS.txt if available
  if (!expectedSha256 && check.checksumAsset && check.checksumAsset.downloadUrl) {
    try {
      const sumResp = await httpGetBuffer(check.checksumAsset.downloadUrl, {
        currentVersion,
        timeoutMs: 12000,
      });
      if (sumResp.statusCode === 200) {
        const map = parseSha256Sums(sumResp.buffer.toString('utf8'));
        expectedSha256 = map.get(check.asset.name) || '';
      }
    } catch {
      // Non-fatal if checksum file temporarily unreachable
    }
  }

  if (expectedSha256) {
    if (actualSha256 !== expectedSha256) {
      const err = new Error(`更新包 SHA-256 校验失败（期望 ${expectedSha256.slice(0, 12)}…，实际 ${actualSha256.slice(0, 12)}…），已中止安装。`);
      err.status = 422;
      err.code = 'CHECKSUM_MISMATCH';
      throw err;
    }
    sha256Verified = true;
  }

  // 3. Extract archive safely & verify payload structure
  const entries = extractZipBufferSafe(dlResp.buffer, extractedDir);
  if (!entries.includes('desktop/local-host.mjs') || !entries.includes('server/index.js')) {
    const err = new Error('更新包内容不完整，缺少 desktop/local-host.mjs 或 server/index.js。');
    err.status = 422;
    throw err;
  }

  const installDir = path.resolve(options.installDir || path.resolve(path.dirname(zipFilePath)));
  let installerLaunched = false;
  let installerExePath = null;

  // 4. On Windows, launch native WinForms Installer Popup (TRPGDesk-Installer.exe --apply-update)
  if ((options.platform || process.platform) === 'win32' && options.dryRun !== true) {
    const extractedExe = path.join(extractedDir, 'TRPGDesk.exe');
    const existingExe = path.join(installDir, 'TRPGDesk.exe');
    const sourceExe = fs.existsSync(extractedExe) ? extractedExe : (fs.existsSync(existingExe) ? existingExe : null);

    if (sourceExe) {
      installerExePath = path.join(stageRoot, 'TRPGDesk-Installer.exe');
      fs.copyFileSync(sourceExe, installerExePath);
      const child = spawn(
        installerExePath,
        [
          '--apply-update',
          '--source', extractedDir,
          '--target', installDir,
          '--version', safeVer,
          '--parent-pid', String(process.ppid || process.pid),
        ],
        {
          detached: true,
          stdio: 'ignore',
          windowsHide: false,
        },
      );
      child.unref();
      installerLaunched = true;
    }
  }

  return {
    ok: true,
    currentVersion,
    targetVersion: check.latestVersion,
    assetName: check.asset.name,
    bytes: dlResp.buffer.length,
    sha256: actualSha256,
    sha256Verified,
    extractedFileCount: entries.length,
    stageRoot,
    extractedDir,
    installDir,
    installerLaunched,
    installerExePath,
    message: installerLaunched
      ? `✅ 已下载并校验 v${check.latestVersion} 更新包，已弹出 Windows 安装向导（存档位于独立数据目录，100% 保留）。`
      : `✅ 已下载并校验解压 v${check.latestVersion} 更新包至 ${extractedDir}。`,
  };
}
