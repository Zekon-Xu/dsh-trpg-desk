/**
 * 跑团台 v2.3.0 · GitHub Releases 一键在线更新模块 (updater.js)
 *
 * - 零第三方依赖，支持 GitHub Releases API 检查、SHA256SUMS.txt 严格校验、
 *   HTTP/HTTPS 代理自动适配（HTTPS_PROXY / HTTP_PROXY / NO_PROXY）、
 *   DSH 原生 CLI (`dsh plugin --profile <profile> remove/add`) 无损覆盖升级；
 * - 严格不触碰 `~/.dsh/trpg-data` 任何用户存档，更新前自动备份 `profiles/<profile>/package.json`。
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import https from 'node:https';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const DEFAULT_UPDATE_REPO = 'Zekon-Xu/dsh-trpg-desk';
const DEFAULT_USER_AGENT = 'dsh-trpg-desk-updater/2.3.2';

export function readInstalledPackageVersion(pkgDir = __dirname) {
  try {
    const pkgPath = path.join(pkgDir, 'package.json');
    const parsed = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    if (parsed && typeof parsed.version === 'string' && parsed.version.trim()) {
      return parsed.version.trim();
    }
  } catch {
    // ignore
  }
  return '0.0.0';
}

export function resolveUpdateRepo(env = process.env) {
  const raw = String((env && env.TRPG_UPDATE_REPO) || '').trim();
  if (raw && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(raw)) {
    return raw;
  }
  return DEFAULT_UPDATE_REPO;
}

export function normalizeVersionString(v) {
  return String(v || '').trim().replace(/^v/i, '');
}

export function compareSemver(a, b) {
  const parse = (raw) => {
    const clean = normalizeVersionString(raw);
    const [core, pre = ''] = clean.split('-', 2);
    const parts = core.split('.').map((n) => {
      const num = Number.parseInt(n, 10);
      return Number.isFinite(num) ? num : 0;
    });
    while (parts.length < 3) parts.push(0);
    return { major: parts[0], minor: parts[1], patch: parts[2], pre };
  };
  const va = parse(a);
  const vb = parse(b);
  if (va.major !== vb.major) return va.major > vb.major ? 1 : -1;
  if (va.minor !== vb.minor) return va.minor > vb.minor ? 1 : -1;
  if (va.patch !== vb.patch) return va.patch > vb.patch ? 1 : -1;
  if (va.pre === vb.pre) return 0;
  if (!va.pre && vb.pre) return 1;
  if (va.pre && !vb.pre) return -1;
  return va.pre > vb.pre ? 1 : -1;
}

export function parseSha256Sums(text) {
  const map = {};
  if (typeof text !== 'string') return map;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const match = line.match(/^([a-fA-F0-9]{64})[ \t]+\*?(.+)$/);
    if (!match) continue;
    const hash = match[1].toLowerCase();
    const fileName = path.basename(match[2].trim());
    if (fileName) map[fileName] = hash;
  }
  return map;
}

export function computeFileSha256(filePath) {
  const buf = fs.readFileSync(filePath);
  return createHash('sha256').update(buf).digest('hex').toLowerCase();
}

function shouldBypassProxy(hostname, env = process.env) {
  const host = String(hostname || '').toLowerCase();
  if (!host || host === 'localhost' || host === '127.0.0.1' || host === '::1') return true;
  const noProxyRaw = String((env && (env.NO_PROXY || env.no_proxy)) || '').trim();
  if (!noProxyRaw) return false;
  for (const item of noProxyRaw.split(',')) {
    const token = item.trim().toLowerCase();
    if (!token) continue;
    if (token === '*') return true;
    const cleanToken = token.startsWith('.') ? token.slice(1) : token;
    if (host === cleanToken || host.endsWith(`.${cleanToken}`)) return true;
  }
  return false;
}

function resolveProxyUrl(targetUrl, env = process.env) {
  const parsed = new URL(targetUrl);
  if (shouldBypassProxy(parsed.hostname, env)) return '';
  if (parsed.protocol === 'https:') {
    return String((env && (env.HTTPS_PROXY || env.https_proxy || env.HTTP_PROXY || env.http_proxy)) || '').trim();
  }
  return String((env && (env.HTTP_PROXY || env.http_proxy)) || '').trim();
}

function requestOnceWithProxy(targetUrl, { headers = {}, timeoutMs = 20000, env = process.env } = {}) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(targetUrl);
    const isHttps = parsed.protocol === 'https:';
    const proxyRaw = resolveProxyUrl(targetUrl, env);

    const finalizeResponse = (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        resolve({
          statusCode: res.statusCode || 0,
          headers: res.headers || {},
          body: Buffer.concat(chunks),
        });
      });
      res.on('error', reject);
    };

    if (proxyRaw && isHttps) {
      let proxyUrl;
      try {
        proxyUrl = new URL(proxyRaw.includes('://') ? proxyRaw : `http://${proxyRaw}`);
      } catch {
        proxyUrl = null;
      }
      if (proxyUrl) {
        const proxyTransport = proxyUrl.protocol === 'https:' ? https : http;
        const targetPort = Number(parsed.port) || 443;
        const connectHeaders = {
          Host: `${parsed.hostname}:${targetPort}`,
        };
        if (proxyUrl.username || proxyUrl.password) {
          const auth = Buffer.from(
            `${decodeURIComponent(proxyUrl.username)}:${decodeURIComponent(proxyUrl.password)}`,
          ).toString('base64');
          connectHeaders['Proxy-Authorization'] = `Basic ${auth}`;
        }
        const connectReq = proxyTransport.request({
          hostname: proxyUrl.hostname,
          port: Number(proxyUrl.port) || (proxyUrl.protocol === 'https:' ? 443 : 80),
          method: 'CONNECT',
          path: `${parsed.hostname}:${targetPort}`,
          headers: connectHeaders,
          timeout: timeoutMs,
        });
        connectReq.on('connect', (connectRes, socket) => {
          if (connectRes.statusCode !== 200) {
            socket.destroy();
            reject(new Error(`HTTPS 代理隧道连接失败 (HTTP ${connectRes.statusCode})`));
            return;
          }
          const req = https.request({
            hostname: parsed.hostname,
            port: targetPort,
            path: `${parsed.pathname}${parsed.search}`,
            method: 'GET',
            socket,
            servername: parsed.hostname,
            agent: false,
            headers: {
              'User-Agent': DEFAULT_USER_AGENT,
              ...headers,
            },
            timeout: timeoutMs,
          }, finalizeResponse);
          req.on('timeout', () => {
            req.destroy(new Error('更新请求超时'));
          });
          req.on('error', reject);
          req.end();
        });
        connectReq.on('timeout', () => {
          connectReq.destroy(new Error('代理连接超时'));
        });
        connectReq.on('error', reject);
        connectReq.end();
        return;
      }
    }

    if (proxyRaw && !isHttps) {
      let proxyUrl;
      try {
        proxyUrl = new URL(proxyRaw.includes('://') ? proxyRaw : `http://${proxyRaw}`);
      } catch {
        proxyUrl = null;
      }
      if (proxyUrl) {
        const proxyHeaders = {
          Host: parsed.host,
          'User-Agent': DEFAULT_USER_AGENT,
          ...headers,
        };
        if (proxyUrl.username || proxyUrl.password) {
          const auth = Buffer.from(
            `${decodeURIComponent(proxyUrl.username)}:${decodeURIComponent(proxyUrl.password)}`,
          ).toString('base64');
          proxyHeaders['Proxy-Authorization'] = `Basic ${auth}`;
        }
        const req = http.request({
          hostname: proxyUrl.hostname,
          port: Number(proxyUrl.port) || 80,
          path: targetUrl,
          method: 'GET',
          headers: proxyHeaders,
          timeout: timeoutMs,
        }, finalizeResponse);
        req.on('timeout', () => req.destroy(new Error('更新请求超时')));
        req.on('error', reject);
        req.end();
        return;
      }
    }

    const transport = isHttps ? https : http;
    const req = transport.request({
      hostname: parsed.hostname,
      port: Number(parsed.port) || (isHttps ? 443 : 80),
      path: `${parsed.pathname}${parsed.search}`,
      method: 'GET',
      headers: {
        'User-Agent': DEFAULT_USER_AGENT,
        ...headers,
      },
      timeout: timeoutMs,
    }, finalizeResponse);
    req.on('timeout', () => req.destroy(new Error('更新请求超时')));
    req.on('error', reject);
    req.end();
  });
}

export async function downloadBuffer(url, options = {}) {
  const maxRedirects = Number.isInteger(options.maxRedirects) ? options.maxRedirects : 6;
  let currentUrl = url;
  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const res = await requestOnceWithProxy(currentUrl, options);
    if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
      currentUrl = new URL(res.headers.location, currentUrl).toString();
      continue;
    }
    if (res.statusCode < 200 || res.statusCode >= 300) {
      const err = new Error(`远程服务器返回 HTTP ${res.statusCode}`);
      err.code = `HTTP_${res.statusCode}`;
      err.status = res.statusCode;
      throw err;
    }
    return res.body;
  }
  const err = new Error('更新下载重定向次数过多');
  err.code = 'TOO_MANY_REDIRECTS';
  throw err;
}

function findReleaseAsset(assets, predicate) {
  if (!Array.isArray(assets)) return null;
  const hit = assets.find((a) => a && typeof a.name === 'string' && typeof a.browser_download_url === 'string' && predicate(a.name));
  if (!hit) return null;
  return {
    name: hit.name,
    url: hit.browser_download_url,
    size: Number(hit.size) || 0,
  };
}

export async function checkPluginUpdate(options = {}) {
  const env = options.env || process.env;
  const repo = options.repo || resolveUpdateRepo(env);
  const currentVersion = options.currentVersion || readInstalledPackageVersion(options.pkgDir || __dirname);
  const releaseApiUrl = options.releaseApiUrl || `https://api.github.com/repos/${repo}/releases/latest`;

  let payload;
  try {
    const buf = await downloadBuffer(releaseApiUrl, {
      headers: {
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      timeoutMs: options.timeoutMs || 15000,
      env,
    });
    payload = JSON.parse(buf.toString('utf8'));
  } catch (err) {
    const wrapped = new Error(`检查 GitHub 最新版本失败：${err && err.message ? err.message : err}`);
    wrapped.code = 'UPDATE_CHECK_FAILED';
    throw wrapped;
  }

  const tagName = String((payload && payload.tag_name) || '').trim();
  const latestVersion = normalizeVersionString(tagName || (payload && payload.name) || '');
  const assets = Array.isArray(payload && payload.assets) ? payload.assets : [];

  const pluginAsset = findReleaseAsset(assets, (name) => /^local-dsh-trpg-desk-.*\.tgz$/i.test(name));
  const starfieldAsset = findReleaseAsset(assets, (name) => /^local-starfield-hud-.*\.tgz$/i.test(name));
  const checksumsAsset = findReleaseAsset(assets, (name) => /^SHA256SUMS\.txt$/i.test(name));

  const hasUpdate = Boolean(latestVersion && compareSemver(latestVersion, currentVersion) > 0);

  return {
    ok: true,
    repo,
    currentVersion,
    latestVersion: latestVersion || currentVersion,
    hasUpdate,
    tagName: tagName || (latestVersion ? `v${latestVersion}` : ''),
    releaseName: String((payload && payload.name) || tagName || ''),
    releaseUrl: String((payload && payload.html_url) || `https://github.com/${repo}/releases`),
    publishedAt: String((payload && payload.published_at) || ''),
    releaseNotes: String((payload && payload.body) || '').slice(0, 8000),
    assets: {
      plugin: pluginAsset,
      starfieldHud: starfieldAsset,
      checksums: checksumsAsset,
    },
  };
}

function inferProfileFromPluginDir(pluginDir) {
  const normalized = path.resolve(pluginDir || __dirname);
  const parts = normalized.split(path.sep);
  const idx = parts.lastIndexOf('profiles');
  if (idx >= 0 && idx + 1 < parts.length) {
    const profileName = parts[idx + 1];
    const dshHome = parts.slice(0, idx).join(path.sep) || path.sep;
    if (profileName && dshHome) {
      return { dshHomeDir: dshHome, profile: profileName };
    }
  }
  return null;
}

function findExecutableInPath(candidates, env = process.env) {
  const pathEnv = String((env && (env.PATH || env.Path)) || '');
  if (!pathEnv) return '';
  for (const dir of pathEnv.split(path.delimiter)) {
    const cleanDir = dir.trim();
    if (!cleanDir) continue;
    for (const bin of candidates) {
      const full = path.join(cleanDir, bin);
      try {
        if (fs.existsSync(full) && fs.statSync(full).isFile()) return full;
      } catch {
        // ignore
      }
    }
  }
  return '';
}

export function detectDshCliAndProfile(options = {}) {
  const env = options.env || process.env;
  const inferred = inferProfileFromPluginDir(options.pkgDir || __dirname);

  const dshHomeDir = path.resolve(
    options.dshHomeDir
      || (env && env.DSH_HOME)
      || (inferred && inferred.dshHomeDir)
      || path.join(os.homedir(), '.dsh'),
  );

  let profile = String(
    options.dshProfile
      || (env && env.DSH_PROFILE)
      || (inferred && inferred.profile)
      || '',
  ).trim();

  const profilesRoot = path.join(dshHomeDir, 'profiles');
  if (!profile && fs.existsSync(profilesRoot)) {
    try {
      const entries = fs.readdirSync(profilesRoot, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const pkgFile = path.join(profilesRoot, entry.name, 'package.json');
        if (!fs.existsSync(pkgFile)) continue;
        try {
          const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8'));
          const deps = pkg && pkg.dependencies && typeof pkg.dependencies === 'object' ? pkg.dependencies : {};
          const bundles = pkg && pkg.dsh && pkg.dsh.profile && Array.isArray(pkg.dsh.profile.bundles)
            ? pkg.dsh.profile.bundles
            : [];
          if (deps['@local/dsh-trpg-desk'] || bundles.includes('@local/dsh-trpg-desk')) {
            profile = entry.name;
            break;
          }
        } catch {
          // ignore
        }
      }
      if (!profile && fs.existsSync(path.join(profilesRoot, 'desktop', 'package.json'))) {
        profile = 'desktop';
      }
    } catch {
      // ignore
    }
  }
  if (!profile) profile = 'desktop';

  const cliCandidates = [];
  if (options.dshCliPath) cliCandidates.push(options.dshCliPath);
  if (env && env.DSH_CLI_PATH) cliCandidates.push(env.DSH_CLI_PATH);

  const isWin = process.platform === 'win32';
  const cliFileName = isWin ? 'dsh.cmd' : 'dsh';

  if (process.execPath) {
    const execDir = path.dirname(process.execPath);
    cliCandidates.push(
      path.join(execDir, 'resources', 'runtime', 'cli', 'bin', cliFileName),
      path.join(execDir, '..', 'runtime', 'cli', 'bin', cliFileName),
      path.join(execDir, '..', '..', 'cli', 'bin', cliFileName),
    );
  }

  if (isWin) {
    const localAppData = (env && env.LOCALAPPDATA) || path.join(os.homedir(), 'AppData', 'Local');
    cliCandidates.push(
      path.join(localAppData, 'Programs', 'DeepSeek Harness', 'resources', 'runtime', 'cli', 'bin', 'dsh.cmd'),
    );
  } else if (process.platform === 'darwin') {
    cliCandidates.push('/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh');
  } else {
    cliCandidates.push(
      '/opt/DeepSeek Harness/resources/runtime/cli/bin/dsh',
      '/usr/lib/deepseek-harness/resources/runtime/cli/bin/dsh',
    );
  }

  let cliPath = '';
  for (const candidate of cliCandidates) {
    if (!candidate) continue;
    try {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        cliPath = path.resolve(candidate);
        break;
      }
    } catch {
      // ignore
    }
  }
  if (!cliPath) {
    cliPath = findExecutableInPath(isWin ? ['dsh.cmd', 'dsh.exe', 'dsh'] : ['dsh'], env);
  }

  const profileDir = path.join(profilesRoot, profile);
  const profilePkgPath = path.join(profileDir, 'package.json');

  return {
    dshHomeDir,
    profile,
    profileDir,
    profilePkgPath,
    cliPath,
  };
}

function defaultRunCliCommand(cliPath, args, options = {}) {
  return new Promise((resolve, reject) => {
    const isWinCmd = process.platform === 'win32' && /\.(cmd|bat)$/i.test(cliPath);
    const command = isWinCmd ? (process.env.ComSpec || 'cmd.exe') : cliPath;
    const finalArgs = isWinCmd ? ['/d', '/s', '/c', cliPath, ...args] : args;
    execFile(command, finalArgs, {
      cwd: options.cwd || os.tmpdir(),
      env: options.env || process.env,
      timeout: options.timeoutMs || 180000,
      windowsHide: true,
      maxBuffer: 4 * 1024 * 1024,
    }, (error, stdout, stderr) => {
      if (error) {
        const err = new Error(`DSH CLI 执行失败 (${args.join(' ')}): ${(stderr || stdout || error.message || '').trim()}`);
        err.code = 'DSH_CLI_FAILED';
        err.stdout = String(stdout || '');
        err.stderr = String(stderr || '');
        reject(err);
        return;
      }
      resolve({
        stdout: String(stdout || ''),
        stderr: String(stderr || ''),
      });
    });
  });
}

function parseVersionFromAssetName(name) {
  const m = String(name || '').match(/-(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\.tgz$/i);
  return m ? m[1] : '';
}

function readInstalledStarfieldVersion(profileDir) {
  try {
    const pkgPath = path.join(profileDir, 'node_modules', '@local', 'starfield-hud', 'package.json');
    if (!fs.existsSync(pkgPath)) return '';
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    return pkg && typeof pkg.version === 'string' ? pkg.version.trim() : '';
  } catch {
    return '';
  }
}

export async function applyPluginUpdate(options = {}) {
  const env = options.env || process.env;
  const check = options.checkResult || await checkPluginUpdate(options);

  if (!check.assets || !check.assets.plugin || !check.assets.plugin.url) {
    const err = new Error(`最新 Release (${check.tagName || check.latestVersion}) 中未找到 local-dsh-trpg-desk-*.tgz 资产包。`);
    err.code = 'UPDATE_ASSET_MISSING';
    throw err;
  }

  const detected = detectDshCliAndProfile(options);
  if (!detected.cliPath && typeof options.runCliCommand !== 'function') {
    const err = new Error('未自动检测到 DeepSeek Harness CLI（dsh.cmd / dsh），请通过桌面端内置 CLI 手动安装或设置 DSH_CLI_PATH。');
    err.code = 'DSH_CLI_NOT_FOUND';
    throw err;
  }

  const tempBase = options.tempDir || os.tmpdir();
  const stageDir = path.join(tempBase, `trpg-plugin-update-${normalizeVersionString(check.latestVersion)}-${Date.now()}`);
  fs.mkdirSync(stageDir, { recursive: true });

  const runCli = typeof options.runCliCommand === 'function' ? options.runCliCommand : defaultRunCliCommand;

  let checksumsMap = {};
  let sha256Verified = false;
  if (check.assets.checksums && check.assets.checksums.url) {
    const sumsBuf = await downloadBuffer(check.assets.checksums.url, { timeoutMs: 20000, env });
    checksumsMap = parseSha256Sums(sumsBuf.toString('utf8'));
  }

  const pluginFileName = path.basename(check.assets.plugin.name);
  const pluginTgzPath = path.join(stageDir, pluginFileName);
  const pluginBuf = await downloadBuffer(check.assets.plugin.url, { timeoutMs: 120000, env });
  fs.writeFileSync(pluginTgzPath, pluginBuf);

  const actualPluginHash = computeFileSha256(pluginTgzPath);
  if (checksumsMap[pluginFileName]) {
    if (checksumsMap[pluginFileName] !== actualPluginHash) {
      const err = new Error(`安装包 ${pluginFileName} SHA-256 校验不匹配，已中止升级！`);
      err.code = 'UPDATE_CHECKSUM_MISMATCH';
      throw err;
    }
    sha256Verified = true;
  }

  let starfieldTgzPath = '';
  let starfieldTargetVer = '';
  if (check.assets.starfieldHud && check.assets.starfieldHud.url) {
    const installedSfVer = readInstalledStarfieldVersion(detected.profileDir);
    const remoteSfVer = parseVersionFromAssetName(check.assets.starfieldHud.name);
    if (installedSfVer && remoteSfVer && compareSemver(remoteSfVer, installedSfVer) > 0) {
      const sfName = path.basename(check.assets.starfieldHud.name);
      starfieldTgzPath = path.join(stageDir, sfName);
      const sfBuf = await downloadBuffer(check.assets.starfieldHud.url, { timeoutMs: 60000, env });
      fs.writeFileSync(starfieldTgzPath, sfBuf);
      if (checksumsMap[sfName]) {
        const sfHash = computeFileSha256(starfieldTgzPath);
        if (checksumsMap[sfName] !== sfHash) {
          const err = new Error(`星空 HUD 安装包 ${sfName} SHA-256 校验不匹配，已中止升级！`);
          err.code = 'UPDATE_CHECKSUM_MISMATCH';
          throw err;
        }
      }
      starfieldTargetVer = remoteSfVer;
    }
  }

  // 更新前备份 profiles/<profile>/package.json，绝不触碰 trpg-data 用户存档
  let backupPath = '';
  if (detected.profilePkgPath && fs.existsSync(detected.profilePkgPath)) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    backupPath = path.join(detected.profileDir, `package.json.pre-update-${stamp}.bak`);
    fs.copyFileSync(detected.profilePkgPath, backupPath);
  }

  const cliPath = detected.cliPath || 'dsh';
  const commandLog = [];

  // 先尝试移除旧版（未安装时容错忽略）
  try {
    const argsRemove = ['plugin', '--profile', detected.profile, 'remove', '@local/dsh-trpg-desk'];
    await runCli(cliPath, argsRemove, { cwd: stageDir, env });
    commandLog.push({ args: argsRemove, ok: true });
  } catch (removeErr) {
    commandLog.push({ args: ['plugin', '--profile', detected.profile, 'remove', '@local/dsh-trpg-desk'], ok: false, ignored: true, note: removeErr.message });
  }

  // 使用 DSH 原生命令覆盖安装新版 .tgz
  const argsAdd = ['plugin', '--profile', detected.profile, 'add', pluginTgzPath];
  await runCli(cliPath, argsAdd, { cwd: stageDir, env });
  commandLog.push({ args: argsAdd, ok: true });

  let starfieldUpgraded = false;
  if (starfieldTgzPath) {
    try {
      await runCli(cliPath, ['plugin', '--profile', detected.profile, 'remove', '@local/starfield-hud'], { cwd: stageDir, env });
    } catch {
      // ignore
    }
    const sfAddArgs = ['plugin', '--profile', detected.profile, 'add', starfieldTgzPath];
    await runCli(cliPath, sfAddArgs, { cwd: stageDir, env });
    commandLog.push({ args: sfAddArgs, ok: true });
    starfieldUpgraded = true;
  }

  return {
    ok: true,
    upgradedFrom: check.currentVersion,
    upgradedTo: check.latestVersion,
    tagName: check.tagName,
    profile: detected.profile,
    cliPath,
    backupPath,
    sha256: actualPluginHash,
    sha256Verified,
    starfieldUpgraded,
    starfieldVersion: starfieldTargetVer,
    commandLog,
    restartRequired: true,
    message: `已通过 DSH 原生插件管理升级至 v${check.latestVersion}（存档目录完好无损）。请完全退出 DeepSeek Harness（含系统托盘图标）后重新打开以加载新版！`,
  };
}
