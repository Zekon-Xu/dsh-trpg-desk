#!/usr/bin/env node
/**
 * TRPG Desk Desktop v2.0.0 — Dual-Backend Standalone Desktop Host (local-host.mjs)
 *
 * Runs 100% independently of DeepSeek Harness:
 *   1. Local Embedded Mega-Engine Mode ("local"):
 *      Boots the full v2.0.0 Mega-Engine Server + 20 Built-in World Presets on loopback,
 *      storing saves, rooms, and LLM provider configs in an OS-standard isolated directory:
 *        - Windows: %APPDATA%\TRPGDesk\data
 *        - macOS:   ~/Library/Application Support/TRPGDesk/data
 *        - Linux:   ~/.config/trpg-desk/data
 *   2. Seamless Remote Mega-Engine Mode ("remote"):
 *      Hot-switches all /api/* and WebSocket /ws traffic directly to any remote
 *      Mega-Engine Server (LAN IP:Port, WireGuard/VPN tunnel, or Public Jump Host
 *      including /trpg-hub subpath) with zero browser CORS or mixed-content issues.
 */
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import tls from 'node:tls';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const DESKTOP_APP_NAME = 'trpg-desk-desktop';
export const DESKTOP_APP_VERSION = '2.0.0';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const DESKTOP_PROVIDER_CATALOG = [
  {
    id: 'deepseek',
    label: 'DeepSeek 官方开放平台',
    baseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
    models: ['deepseek-chat', 'deepseek-reasoner'],
    requiresApiKey: true,
    supportsBalance: true,
    portalUrl: 'https://platform.deepseek.com/api_keys',
    hint: '推荐默认 deepseek-chat + 关闭深度思考，点击跑团选项秒出下一拍剧情。',
  },
  {
    id: 'siliconflow',
    label: '硅基流动 SiliconFlow',
    baseUrl: 'https://api.siliconflow.cn/v1',
    defaultModel: 'deepseek-ai/DeepSeek-V3',
    models: ['deepseek-ai/DeepSeek-V3', 'Pro/deepseek-ai/DeepSeek-V3', 'Qwen/Qwen2.5-72B-Instruct'],
    requiresApiKey: true,
    supportsBalance: false,
    portalUrl: 'https://cloud.siliconflow.cn/',
    hint: '国内高速 OpenAI 兼容聚合接口，支持 DeepSeek-V3 与通义千问系列。',
  },
  {
    id: 'volcengine',
    label: '火山方舟 Volcengine',
    baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
    defaultModel: 'deepseek-v3-250324',
    models: ['deepseek-v3-250324', 'doubao-1-5-pro-32k-250115'],
    requiresApiKey: true,
    supportsBalance: false,
    portalUrl: 'https://console.volcengine.com/ark',
    hint: '可填写火山方舟预置模型 ID 或推理接入点 ID (ep-xxxx)。',
  },
  {
    id: 'dashscope',
    label: '阿里云百炼 DashScope',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    defaultModel: 'deepseek-v3',
    models: ['deepseek-v3', 'qwen-max', 'qwen-plus'],
    requiresApiKey: true,
    supportsBalance: false,
    portalUrl: 'https://bailian.console.aliyun.com/',
    hint: '使用阿里云百炼 OpenAI 兼容端点，支持 DeepSeek-V3 与 Qwen-Max。',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter 全球聚合',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'deepseek/deepseek-chat',
    models: ['deepseek/deepseek-chat', 'anthropic/claude-3.7-sonnet', 'openai/gpt-4.1-mini'],
    requiresApiKey: true,
    supportsBalance: false,
    portalUrl: 'https://openrouter.ai/keys',
    hint: '支持全球主流大模型统一工具调用跑团主持。',
  },
  {
    id: 'ollama',
    label: 'Ollama 本机纯离线模型',
    baseUrl: 'http://127.0.0.1:11434/v1',
    defaultModel: 'qwen2.5:14b',
    models: ['qwen2.5:14b', 'qwen2.5:7b', 'deepseek-r1:14b', 'llama3.1:8b'],
    requiresApiKey: false,
    supportsBalance: false,
    portalUrl: 'https://ollama.com/',
    hint: '100% 断网本机运行，无需 API Key（建议使用支持 Tool Calling 的 7B/14B+ 模型）。',
  },
];

/**
 * Resolves the OS-native application data directory for TRPG Desk Desktop,
 * completely isolated from DeepSeek Harness (~/.dsh).
 */
export function resolveDesktopDataDir(customDir, platform = process.platform, env = process.env) {
  if (customDir && typeof customDir === 'string' && customDir.trim()) {
    return path.resolve(customDir.trim());
  }
  if (env && env.TRPG_DESKTOP_DATA_DIR && env.TRPG_DESKTOP_DATA_DIR.trim()) {
    return path.resolve(env.TRPG_DESKTOP_DATA_DIR.trim());
  }

  const home = os.homedir();
  if (platform === 'win32') {
    const appData = (env && env.APPDATA && env.APPDATA.trim())
      ? env.APPDATA.trim()
      : path.join(home, 'AppData', 'Roaming');
    return path.join(appData, 'TRPGDesk', 'data');
  }
  if (platform === 'darwin') {
    return path.join(home, 'Library', 'Application Support', 'TRPGDesk', 'data');
  }
  const xdgConfig = (env && env.XDG_CONFIG_HOME && env.XDG_CONFIG_HOME.trim())
    ? env.XDG_CONFIG_HOME.trim()
    : path.join(home, '.config');
  return path.join(xdgConfig, 'trpg-desk', 'data');
}

/**
 * Normalizes user-entered LAN IP:Port, VPN/WireGuard tunnel address,
 * or Public Jump Host URL (such as 203.0.113.10:19680 or http://203.0.113.10/trpg-hub).
 */
export function normalizeRemoteEndpoint(rawInput) {
  if (typeof rawInput !== 'string') return null;
  let candidate = rawInput.trim();
  if (!candidate) return null;

  if (/^ws:\/\//i.test(candidate)) {
    candidate = `http://${candidate.slice(5)}`;
  } else if (/^wss:\/\//i.test(candidate)) {
    candidate = `https://${candidate.slice(6)}`;
  } else if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(candidate)) {
    candidate = `http://${candidate}`;
  }

  let parsed;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return null;
  }
  if (!parsed.hostname) {
    return null;
  }

  let cleanPath = parsed.pathname.replace(/\/+$/, '');
  if (cleanPath === '/') cleanPath = '';

  const isSecure = parsed.protocol === 'https:';
  const portNum = parsed.port ? Number(parsed.port) : (isSecure ? 443 : 80);
  if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
    return null;
  }

  const hostWithPort = parsed.host;
  const httpBase = `${parsed.protocol}//${hostWithPort}${cleanPath}`;
  const wsBase = `${isSecure ? 'wss:' : 'ws:'}//${hostWithPort}${cleanPath}`;

  return {
    raw: rawInput.trim(),
    protocol: parsed.protocol,
    isSecure,
    hostname: parsed.hostname,
    port: portNum,
    hostHeader: hostWithPort,
    basePath: cleanPath,
    httpBase,
    wsBase,
  };
}

function atomicWriteJson(filePath, data) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmpPath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  fs.renameSync(tmpPath, filePath);
}

function readJsonSafe(filePath, fallback) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : fallback;
  } catch {
    return fallback;
  }
}

export function maskApiKey(apiKey) {
  if (!apiKey || typeof apiKey !== 'string') return '';
  const trimmed = apiKey.trim();
  if (!trimmed) return '';
  if (trimmed.length <= 8) return 'sk-****';
  const prefix = trimmed.startsWith('sk-') ? 'sk-' : `${trimmed.slice(0, 3)}`;
  const tail = trimmed.slice(-4);
  return `${prefix}****${tail}`;
}

function resolveFirstExistingPath(baseDir, relativeCandidates) {
  for (const rel of relativeCandidates) {
    const candidate = path.resolve(baseDir, rel);
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function discoverBundlePaths(baseDir = __dirname) {
  const serverIndexPath = resolveFirstExistingPath(baseDir, [
    './server/index.js',
    '../server/index.js',
    '../../server/index.js',
  ]);
  if (!serverIndexPath) {
    throw new Error(`Unable to locate embedded server/index.js from ${baseDir}`);
  }

  const engineDir = resolveFirstExistingPath(baseDir, [
    './engine',
    '../engine',
    '../../packages/dsh-trpg-desk',
  ]);

  const shellJsPath = resolveFirstExistingPath(baseDir, [
    './desktop-shell.js',
    './desktop/desktop-shell.js',
  ]);
  const shellCssPath = resolveFirstExistingPath(baseDir, [
    './desktop-shell.css',
    './desktop/desktop-shell.css',
  ]);
  const iconPath = resolveFirstExistingPath(baseDir, [
    './trpg-desk.ico',
    './win-launcher/trpg-desk.ico',
    '../win-launcher/trpg-desk.ico',
  ]);

  return {
    serverDir: path.dirname(serverIndexPath),
    serverIndexPath,
    engineDir,
    shellJsPath,
    shellCssPath,
    iconPath,
  };
}

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  const body = `${JSON.stringify(payload)}\n`;
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body, 'utf8'),
    ...extraHeaders,
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = 2 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        const err = new Error('请求体超出限制。');
        err.status = 413;
        reject(err);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      const text = Buffer.concat(chunks).toString('utf8').trim();
      if (!text) {
        resolve({});
        return;
      }
      try {
        const obj = JSON.parse(text);
        resolve(obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : {});
      } catch {
        const err = new Error('非法 JSON 请求体。');
        err.status = 400;
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function requestJsonUrl(targetUrl, options = {}) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(targetUrl);
    const client = parsed.protocol === 'https:' ? https : http;
    const timeoutMs = options.timeoutMs || 5000;
    const startedAt = Date.now();

    const req = client.request(
      parsed,
      {
        method: options.method || 'GET',
        headers: {
          Accept: 'application/json',
          ...(options.headers || {}),
        },
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const latencyMs = Date.now() - startedAt;
          const raw = Buffer.concat(chunks).toString('utf8');
          let json = null;
          try {
            json = JSON.parse(raw);
          } catch {
            json = null;
          }
          resolve({
            statusCode: res.statusCode || 500,
            latencyMs,
            headers: res.headers,
            json,
            raw,
          });
        });
      },
    );

    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error(`连接超时 (${timeoutMs}ms)`));
    });
    req.on('error', reject);

    if (options.body) {
      req.write(options.body);
    }
    req.end();
  });
}

function injectDesktopShellIntoHtml(rawHtml) {
  let html = rawHtml;

  // Brand browser/app window title for TRPG Desk Desktop single-instance window detection
  if (/<title>[\s\S]*?<\/title>/i.test(html)) {
    html = html.replace(
      /<title>[\s\S]*?<\/title>/i,
      '<title>TRPG Desk Desktop · 跑团台独立桌面版 v2.0.0</title>',
    );
  }

  const headTag = [
    '  <link rel="icon" type="image/x-icon" href="/desktop-icon.ico" />',
    '  <link rel="stylesheet" href="/desktop-shell.css" />',
  ].join('\n');

  if (html.includes('</head>') && !html.includes('/desktop-shell.css')) {
    html = html.replace('</head>', `${headTag}\n</head>`);
  }

  const scriptTag = '  <script src="/desktop-shell.js" defer></script>';
  if (html.includes('</body>') && !html.includes('/desktop-shell.js')) {
    html = html.replace('</body>', `${scriptTag}\n</body>`);
  }

  return html;
}

export async function createDesktopHost(options = {}) {
  const host = options.host || process.env.TRPG_DESKTOP_HOST || '127.0.0.1';
  const port = options.port !== undefined
    ? Number(options.port)
    : Number(process.env.TRPG_DESKTOP_PORT || 0);
  const dataDir = resolveDesktopDataDir(options.dataDir);
  const allowQuitEndpoint = options.allowQuitEndpoint !== false;
  const allowExplorerOpen = options.allowExplorerOpen !== false;

  fs.mkdirSync(dataDir, { recursive: true });

  const desktopConfigPath = path.join(dataDir, 'desktop-config.json');
  const serverLlmPath = path.join(dataDir, 'server-llm.json');

  // Ensure default local LLM config has thinkingMode: "off" out of the box
  if (!fs.existsSync(serverLlmPath)) {
    atomicWriteJson(serverLlmPath, {
      providerPreset: 'deepseek',
      baseUrl: 'https://api.deepseek.com/v1',
      apiKey: '',
      model: 'deepseek-chat',
      thinkingMode: 'off',
      updatedAt: new Date().toISOString(),
    });
  }

  const storedDesktopCfg = readJsonSafe(desktopConfigPath, {});
  const initialRemote = storedDesktopCfg.remoteUrl
    ? normalizeRemoteEndpoint(storedDesktopCfg.remoteUrl)
    : null;

  let desktopState = {
    mode: storedDesktopCfg.mode === 'remote' && initialRemote ? 'remote' : 'local',
    remoteUrl: initialRemote ? initialRemote.httpBase : '',
    nickname: typeof storedDesktopCfg.nickname === 'string' && storedDesktopCfg.nickname.trim()
      ? storedDesktopCfg.nickname.trim().slice(0, 40)
      : '桌面跑团玩家',
    savedTargets: Array.isArray(storedDesktopCfg.savedTargets)
      ? storedDesktopCfg.savedTargets
        .filter((item) => typeof item === 'string' && normalizeRemoteEndpoint(item))
        .slice(0, 8)
      : [],
    lastProbe: null,
    lastHeartbeatAt: Date.now(),
  };

  function persistDesktopState() {
    atomicWriteJson(desktopConfigPath, {
      mode: desktopState.mode,
      remoteUrl: desktopState.remoteUrl,
      nickname: desktopState.nickname,
      savedTargets: desktopState.savedTargets,
      updatedAt: new Date().toISOString(),
    });
  }
  persistDesktopState();

  const bundlePaths = discoverBundlePaths(options.baseDir || __dirname);
  const serverModule = await import(pathToFileURL(bundlePaths.serverIndexPath).href);
  if (typeof serverModule.createTrpgServer !== 'function') {
    throw new Error('Embedded server/index.js does not export createTrpgServer');
  }

  let worldPresetsModule = null;
  async function getWorldPresetsModule() {
    if (worldPresetsModule) return worldPresetsModule;
    if (!bundlePaths.engineDir) return null;
    const presetsPath = path.join(bundlePaths.engineDir, 'systems', 'world-presets.js');
    if (!fs.existsSync(presetsPath)) return null;
    try {
      worldPresetsModule = await import(pathToFileURL(presetsPath).href);
      return worldPresetsModule;
    } catch {
      return null;
    }
  }

  // Launch the embedded local Mega-Engine Server on an internal loopback ephemeral port
  const localEngine = serverModule.createTrpgServer({
    host: '127.0.0.1',
    port: 0,
    dataDir,
    adminPin: options.adminPin || '',
  });
  const localEngineInfo = await localEngine.start();
  const localInternalOrigin = `http://127.0.0.1:${localEngineInfo.port}`;

  const rawGatewaySockets = new Set();
  const activeWsTunnelSockets = new Set();

  function closeActiveWsTunnels() {
    for (const sock of activeWsTunnelSockets) {
      try {
        sock.destroy();
      } catch {
        // Ignore
      }
    }
    activeWsTunnelSockets.clear();
  }

  function isLoopbackRequest(req) {
    const addr = (req.socket && req.socket.remoteAddress) || '';
    return addr === '127.0.0.1' || addr === '::1' || addr === '::ffff:127.0.0.1';
  }

  function requireDesktopWriteHeader(req, res) {
    if (!isLoopbackRequest(req)) {
      sendJson(res, 403, { ok: false, code: 'FORBIDDEN', message: '桌面控制接口仅限本机回环调用。' });
      return false;
    }
    const action = req.headers['x-trpg-desktop-action'];
    if (!action || typeof action !== 'string') {
      sendJson(res, 400, { ok: false, code: 'MISSING_ACTION_HEADER', message: '缺少桌面安全校验头 x-trpg-desktop-action。' });
      return false;
    }
    return true;
  }

  async function countAvailablePresets() {
    const mod = await getWorldPresetsModule();
    if (mod && Array.isArray(mod.BUILT_IN_CAMPAIGNS)) {
      return mod.BUILT_IN_CAMPAIGNS.length;
    }
    if (mod && typeof mod.listPresetSummaries === 'function') {
      const list = mod.listPresetSummaries();
      return Array.isArray(list) ? list.length : 0;
    }
    try {
      const r = await requestJsonUrl(`${localInternalOrigin}/api/presets`, { timeoutMs: 1500 });
      if (r.statusCode === 200 && r.json && Array.isArray(r.json.presets)) {
        return r.json.presets.length;
      }
    } catch {
      // Ignore
    }
    return 0;
  }

  function readLocalLlmConfigMasked() {
    const raw = readJsonSafe(serverLlmPath, {
      providerPreset: 'deepseek',
      baseUrl: 'https://api.deepseek.com/v1',
      apiKey: '',
      model: 'deepseek-chat',
      thinkingMode: 'off',
    });
    const hasKey = Boolean(raw.apiKey && String(raw.apiKey).trim());
    return {
      providerPreset: raw.providerPreset || 'deepseek',
      baseUrl: raw.baseUrl || 'https://api.deepseek.com/v1',
      model: raw.model || 'deepseek-chat',
      thinkingMode: raw.thinkingMode === 'on' ? 'on' : 'off',
      hasApiKey: hasKey,
      apiKeyMasked: hasKey ? maskApiKey(String(raw.apiKey)) : '',
    };
  }

  async function probeRemoteServer(rawUrl) {
    const endpoint = normalizeRemoteEndpoint(rawUrl);
    if (!endpoint) {
      const err = new Error('远端地址格式无效，请输入如 203.0.113.10:19680 或 http://203.0.113.10/trpg-hub');
      err.status = 400;
      throw err;
    }

    const healthUrl = `${endpoint.httpBase}/api/health`;
    const result = await requestJsonUrl(healthUrl, { timeoutMs: 5500 });
    if (result.statusCode !== 200 || !result.json || result.json.ok !== true) {
      const err = new Error(`远端服务响应异常 (HTTP ${result.statusCode})，请确认端口或 /trpg-hub 路径正确。`);
      err.status = 502;
      throw err;
    }

    const probeSummary = {
      ok: true,
      httpBase: endpoint.httpBase,
      wsBase: endpoint.wsBase,
      latencyMs: result.latencyMs,
      service: result.json.service || 'dsh-trpg-server',
      version: result.json.version || 'unknown',
      roomCount: typeof result.json.roomCount === 'number' ? result.json.roomCount : 0,
      onlinePlayers: typeof result.json.onlinePlayers === 'number' ? result.json.onlinePlayers : 0,
      checkedAt: new Date().toISOString(),
    };
    desktopState.lastProbe = probeSummary;
    return { endpoint, probeSummary };
  }

  async function handleDesktopControlApi(req, res, pathname) {
    if (req.method === 'GET' && pathname === '/api/desktop/status') {
      const presetCount = await countAvailablePresets();
      const activeRemote = desktopState.remoteUrl
        ? normalizeRemoteEndpoint(desktopState.remoteUrl)
        : null;
      sendJson(res, 200, {
        ok: true,
        app: DESKTOP_APP_NAME,
        version: DESKTOP_APP_VERSION,
        platform: process.platform,
        mode: desktopState.mode,
        nickname: desktopState.nickname,
        localEngine: {
          running: true,
          host: '127.0.0.1',
          internalPort: localEngineInfo.port,
          dataDir,
          presetCount,
          llm: readLocalLlmConfigMasked(),
        },
        remoteEngine: {
          remoteUrl: desktopState.remoteUrl,
          httpBase: activeRemote ? activeRemote.httpBase : '',
          wsBase: activeRemote ? activeRemote.wsBase : '',
          savedTargets: desktopState.savedTargets,
          lastProbe: desktopState.lastProbe,
        },
        providersCatalog: DESKTOP_PROVIDER_CATALOG,
      });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/desktop/heartbeat') {
      desktopState.lastHeartbeatAt = Date.now();
      sendJson(res, 200, { ok: true, time: desktopState.lastHeartbeatAt });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/desktop/probe-remote') {
      if (!requireDesktopWriteHeader(req, res)) return;
      const body = await readJsonBody(req);
      const { probeSummary } = await probeRemoteServer(String(body.remoteUrl || ''));
      sendJson(res, 200, probeSummary);
      return;
    }

    if (req.method === 'POST' && pathname === '/api/desktop/mode') {
      if (!requireDesktopWriteHeader(req, res)) return;
      const body = await readJsonBody(req);
      const nextMode = body.mode === 'remote' ? 'remote' : 'local';

      if (typeof body.nickname === 'string' && body.nickname.trim()) {
        desktopState.nickname = body.nickname.trim().slice(0, 40);
      }

      if (nextMode === 'remote') {
        const candidateUrl = typeof body.remoteUrl === 'string' && body.remoteUrl.trim()
          ? body.remoteUrl.trim()
          : desktopState.remoteUrl;
        const endpoint = normalizeRemoteEndpoint(candidateUrl);
        if (!endpoint) {
          sendJson(res, 400, {
            ok: false,
            code: 'INVALID_REMOTE_URL',
            message: '请填写有效的远端服务端地址（如 203.0.113.10:19680 或 http://203.0.113.10/trpg-hub）。',
          });
          return;
        }

        let probeSummary = null;
        if (body.skipProbe !== true) {
          const probed = await probeRemoteServer(endpoint.httpBase);
          probeSummary = probed.probeSummary;
        }

        const changed = desktopState.mode !== 'remote' || desktopState.remoteUrl !== endpoint.httpBase;
        desktopState.mode = 'remote';
        desktopState.remoteUrl = endpoint.httpBase;
        if (body.rememberTarget !== false) {
          desktopState.savedTargets = [
            endpoint.httpBase,
            ...desktopState.savedTargets.filter((u) => u !== endpoint.httpBase),
          ].slice(0, 8);
        }
        persistDesktopState();
        if (changed) closeActiveWsTunnels();

        sendJson(res, 200, {
          ok: true,
          mode: 'remote',
          remoteUrl: desktopState.remoteUrl,
          httpBase: endpoint.httpBase,
          wsBase: endpoint.wsBase,
          savedTargets: desktopState.savedTargets,
          probe: probeSummary,
        });
        return;
      }

      const wasRemote = desktopState.mode !== 'local';
      desktopState.mode = 'local';
      persistDesktopState();
      if (wasRemote) closeActiveWsTunnels();

      sendJson(res, 200, {
        ok: true,
        mode: 'local',
        dataDir,
        llm: readLocalLlmConfigMasked(),
      });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/desktop/open-data-dir') {
      if (!requireDesktopWriteHeader(req, res)) return;
      if (allowExplorerOpen) {
        try {
          if (process.platform === 'win32') {
            spawn('explorer.exe', [dataDir], { detached: true, stdio: 'ignore' }).unref();
          } else if (process.platform === 'darwin') {
            spawn('open', [dataDir], { detached: true, stdio: 'ignore' }).unref();
          } else {
            spawn('xdg-open', [dataDir], { detached: true, stdio: 'ignore' }).unref();
          }
        } catch {
          // Non-fatal in headless environments
        }
      }
      sendJson(res, 200, { ok: true, dataDir });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/desktop/quit') {
      if (!requireDesktopWriteHeader(req, res)) return;
      sendJson(res, 200, { ok: true, quitting: allowQuitEndpoint });
      if (allowQuitEndpoint) {
        setTimeout(() => {
          close().finally(() => process.exit(0));
        }, 120);
      }
      return;
    }

    sendJson(res, 404, { ok: false, code: 'DESKTOP_API_NOT_FOUND', message: `未知桌面接口：${pathname}` });
  }

  /**
   * Built-in fallback handlers for /api/presets, /api/llm-config, and /api/llm-balance
   * in case the local server responded 404 (ensuring 100% continuity across server versions).
   */
  async function tryLocalFallbackApi(req, res, pathname) {
    if (req.method === 'GET' && pathname === '/api/presets') {
      const mod = await getWorldPresetsModule();
      if (!mod) return false;
      const presets = typeof mod.listPresetSummaries === 'function'
        ? mod.listPresetSummaries()
        : (Array.isArray(mod.BUILT_IN_CAMPAIGNS) ? mod.BUILT_IN_CAMPAIGNS : []);
      sendJson(res, 200, { ok: true, count: presets.length, presets });
      return true;
    }

    if (req.method === 'GET' && pathname === '/api/llm-config') {
      sendJson(res, 200, {
        ok: true,
        config: readLocalLlmConfigMasked(),
        providers: DESKTOP_PROVIDER_CATALOG,
      });
      return true;
    }

    if (req.method === 'POST' && pathname === '/api/llm-config') {
      const body = await readJsonBody(req);
      const existing = readJsonSafe(serverLlmPath, {});
      const incomingKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
      const keepExistingKey = !incomingKey || incomingKey.includes('****');

      const next = {
        providerPreset: typeof body.providerPreset === 'string' && body.providerPreset.trim()
          ? body.providerPreset.trim()
          : (existing.providerPreset || 'deepseek'),
        baseUrl: typeof body.baseUrl === 'string' && body.baseUrl.trim()
          ? body.baseUrl.trim()
          : (existing.baseUrl || 'https://api.deepseek.com/v1'),
        apiKey: body.clearApiKey === true
          ? ''
          : (keepExistingKey ? (existing.apiKey || '') : incomingKey),
        model: typeof body.model === 'string' && body.model.trim()
          ? body.model.trim()
          : (existing.model || 'deepseek-chat'),
        thinkingMode: body.thinkingMode === 'on' ? 'on' : 'off',
        updatedAt: new Date().toISOString(),
      };
      atomicWriteJson(serverLlmPath, next);
      sendJson(res, 200, { ok: true, config: readLocalLlmConfigMasked() });
      return true;
    }

    if (req.method === 'GET' && pathname === '/api/llm-balance') {
      const existing = readJsonSafe(serverLlmPath, {});
      const apiKey = existing.apiKey ? String(existing.apiKey).trim() : '';
      if (!apiKey) {
        sendJson(res, 400, { ok: false, code: 'NO_API_KEY', message: '尚未配置 DeepSeek API Key。' });
        return true;
      }
      const balanceResp = await requestJsonUrl('https://api.deepseek.com/user/balance', {
        timeoutMs: 7000,
        headers: { Authorization: `Bearer ${apiKey}` },
      });
      sendJson(res, balanceResp.statusCode, balanceResp.json || { ok: false, message: '查询余额失败' });
      return true;
    }

    return false;
  }

  function proxyHttpRequest(req, res, targetBaseUrl, pathname, search, modeTag) {
    const targetUrl = new URL(`${targetBaseUrl}${pathname}${search || ''}`);
    const client = targetUrl.protocol === 'https:' ? https : http;

    const forwardedHeaders = { ...req.headers };
    forwardedHeaders.host = targetUrl.host;
    delete forwardedHeaders['accept-encoding']; // Keep plain text when HTML injection or JSON inspection applies

    const upstreamReq = client.request(
      targetUrl,
      {
        method: req.method,
        headers: forwardedHeaders,
      },
      (upstreamRes) => {
        const statusCode = upstreamRes.statusCode || 502;

        // If local server returned 404 on a v2 endpoint, check local fallback before returning 404
        if (
          modeTag === 'local'
          && statusCode === 404
          && (pathname === '/api/presets' || pathname === '/api/llm-config' || pathname === '/api/llm-balance')
        ) {
          upstreamRes.resume();
          tryLocalFallbackApi(req, res, pathname).then((handled) => {
            if (!handled) {
              sendJson(res, 404, { ok: false, code: 'API_NOT_FOUND', message: `未找到接口：${pathname}` });
            }
          }).catch((err) => {
            sendJson(res, 500, { ok: false, code: 'FALLBACK_ERROR', message: err.message });
          });
          return;
        }

        // Inject Desktop Top Connection Bar into root HTML responses
        const contentType = String(upstreamRes.headers['content-type'] || '');
        const isRootHtml = (req.method === 'GET' || req.method === 'HEAD')
          && (pathname === '/' || pathname === '/index.html')
          && contentType.includes('text/html');

        if (isRootHtml) {
          const chunks = [];
          upstreamRes.on('data', (c) => chunks.push(c));
          upstreamRes.on('end', () => {
            const rawHtml = Buffer.concat(chunks).toString('utf8');
            const injected = injectDesktopShellIntoHtml(rawHtml);
            const buf = Buffer.from(injected, 'utf8');
            const headers = { ...upstreamRes.headers };
            headers['content-length'] = String(buf.length);
            headers['cache-control'] = 'no-store';
            headers['x-trpg-desktop-mode'] = modeTag;
            res.writeHead(statusCode, headers);
            if (req.method === 'HEAD') {
              res.end();
            } else {
              res.end(buf);
            }
          });
          return;
        }

        const outHeaders = {
          ...upstreamRes.headers,
          'x-trpg-desktop-mode': modeTag,
        };
        res.writeHead(statusCode, outHeaders);
        upstreamRes.pipe(res);
      },
    );

    upstreamReq.setTimeout(30000, () => {
      upstreamReq.destroy(new Error('上游引擎请求超时 (30s)'));
    });

    upstreamReq.on('error', (err) => {
      if (res.headersSent) {
        res.destroy();
        return;
      }
      sendJson(res, 502, {
        ok: false,
        code: modeTag === 'remote' ? 'REMOTE_BACKEND_UNREACHABLE' : 'LOCAL_ENGINE_ERROR',
        mode: modeTag,
        message: modeTag === 'remote'
          ? `无法连接远端巨型服务端 (${targetBaseUrl})：${err.message}`
          : `本地内置引擎响应异常：${err.message}`,
      });
    });

    req.pipe(upstreamReq);
  }

  const gatewayServer = http.createServer(async (req, res) => {
    let urlObj;
    try {
      urlObj = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
    } catch {
      sendJson(res, 400, { ok: false, code: 'BAD_URL', message: 'Invalid URL' });
      return;
    }

    const pathname = urlObj.pathname;
    const search = urlObj.search || '';

    // 1. Serve Desktop Shell static assets
    if ((req.method === 'GET' || req.method === 'HEAD') && pathname === '/desktop-shell.js') {
      if (bundlePaths.shellJsPath && fs.existsSync(bundlePaths.shellJsPath)) {
        const buf = fs.readFileSync(bundlePaths.shellJsPath);
        res.writeHead(200, {
          'Content-Type': 'application/javascript; charset=utf-8',
          'Cache-Control': 'no-store',
          'Content-Length': buf.length,
        });
        res.end(req.method === 'HEAD' ? undefined : buf);
        return;
      }
    }

    if ((req.method === 'GET' || req.method === 'HEAD') && pathname === '/desktop-shell.css') {
      if (bundlePaths.shellCssPath && fs.existsSync(bundlePaths.shellCssPath)) {
        const buf = fs.readFileSync(bundlePaths.shellCssPath);
        res.writeHead(200, {
          'Content-Type': 'text/css; charset=utf-8',
          'Cache-Control': 'no-store',
          'Content-Length': buf.length,
        });
        res.end(req.method === 'HEAD' ? undefined : buf);
        return;
      }
    }

    if ((req.method === 'GET' || req.method === 'HEAD') && pathname === '/desktop-icon.ico') {
      if (bundlePaths.iconPath && fs.existsSync(bundlePaths.iconPath)) {
        const buf = fs.readFileSync(bundlePaths.iconPath);
        res.writeHead(200, {
          'Content-Type': 'image/x-icon',
          'Cache-Control': 'public, max-age=3600',
          'Content-Length': buf.length,
        });
        res.end(req.method === 'HEAD' ? undefined : buf);
        return;
      }
    }

    // 2. Serve Desktop Control Plane (/api/desktop/*)
    if (pathname.startsWith('/api/desktop/')) {
      try {
        await handleDesktopControlApi(req, res, pathname);
      } catch (err) {
        const status = Number.isInteger(err && err.status) ? err.status : 500;
        sendJson(res, status, {
          ok: false,
          code: err && err.code ? err.code : 'DESKTOP_CONTROL_ERROR',
          message: err && err.message ? err.message : '桌面控制接口异常。',
        });
      }
      return;
    }

    // 3. Route /api/* and WebSocket-companion requests according to active Dual-Backend Mode
    if (pathname.startsWith('/api/')) {
      if (desktopState.mode === 'remote' && desktopState.remoteUrl) {
        const remoteEp = normalizeRemoteEndpoint(desktopState.remoteUrl);
        if (remoteEp) {
          // For POST /api/llm-config when already buffered or streaming, pipe directly to remote!
          proxyHttpRequest(req, res, remoteEp.httpBase, pathname, search, 'remote');
          return;
        }
      }

      // If local server doesn't handle POST /api/llm-config yet, check via HEAD/probe or avoid body stream loss:
      if (req.method === 'POST' && pathname === '/api/llm-config') {
        const bodyBuf = await new Promise((resolve, reject) => {
          const chunks = [];
          req.on('data', (c) => chunks.push(c));
          req.on('end', () => resolve(Buffer.concat(chunks)));
          req.on('error', reject);
        });
        const forward = await requestJsonUrl(`${localInternalOrigin}${pathname}${search}`, {
          method: 'POST',
          headers: {
            'Content-Type': req.headers['content-type'] || 'application/json',
            ...(req.headers['x-admin-pin'] ? { 'x-admin-pin': req.headers['x-admin-pin'] } : {}),
            ...(req.headers['x-dsh-trpg-action'] ? { 'x-dsh-trpg-action': req.headers['x-dsh-trpg-action'] } : {}),
          },
          body: bodyBuf,
          timeoutMs: 10000,
        });

        if (forward.statusCode === 404) {
          // Replay buffered JSON into fallback saver
          let parsed = {};
          try {
            parsed = JSON.parse(bodyBuf.toString('utf8') || '{}');
          } catch {
            parsed = {};
          }
          const existing = readJsonSafe(serverLlmPath, {});
          const incomingKey = typeof parsed.apiKey === 'string' ? parsed.apiKey.trim() : '';
          const keepExistingKey = !incomingKey || incomingKey.includes('****');
          atomicWriteJson(serverLlmPath, {
            providerPreset: parsed.providerPreset || existing.providerPreset || 'deepseek',
            baseUrl: parsed.baseUrl || existing.baseUrl || 'https://api.deepseek.com/v1',
            apiKey: parsed.clearApiKey === true ? '' : (keepExistingKey ? (existing.apiKey || '') : incomingKey),
            model: parsed.model || existing.model || 'deepseek-chat',
            thinkingMode: parsed.thinkingMode === 'on' ? 'on' : 'off',
            updatedAt: new Date().toISOString(),
          });
          sendJson(res, 200, { ok: true, config: readLocalLlmConfigMasked() });
          return;
        }

        res.writeHead(forward.statusCode, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
          'x-trpg-desktop-mode': 'local',
        });
        res.end(forward.raw);
        return;
      }

      proxyHttpRequest(req, res, localInternalOrigin, pathname, search, 'local');
      return;
    }

    // 4. Static UI shell always served from local embedded bundle so UI loads instantly offline & online
    proxyHttpRequest(req, res, localInternalOrigin, pathname, search, desktopState.mode);
  });

  gatewayServer.on('connection', (socket) => {
    rawGatewaySockets.add(socket);
    socket.on('close', () => rawGatewaySockets.delete(socket));
  });

  // Transparent RFC 6455 WebSocket Upgrade Tunnel (switches dynamically between local & remote Mega-Engine!)
  gatewayServer.on('upgrade', (req, clientSocket, head) => {
    let urlObj;
    try {
      urlObj = new URL(req.url || '/ws', 'http://127.0.0.1');
    } catch {
      clientSocket.destroy();
      return;
    }

    let targetHost = '127.0.0.1';
    let targetPort = localEngineInfo.port;
    let targetHostHeader = `127.0.0.1:${localEngineInfo.port}`;
    let targetPath = `${urlObj.pathname}${urlObj.search || ''}`;
    let isTls = false;

    if (desktopState.mode === 'remote' && desktopState.remoteUrl) {
      const remoteEp = normalizeRemoteEndpoint(desktopState.remoteUrl);
      if (remoteEp) {
        targetHost = remoteEp.hostname;
        targetPort = remoteEp.port;
        targetHostHeader = remoteEp.hostHeader;
        const cleanReqPath = urlObj.pathname.startsWith('/trpg-hub/')
          ? urlObj.pathname.slice('/trpg-hub'.length)
          : urlObj.pathname;
        targetPath = `${remoteEp.basePath}${cleanReqPath}${urlObj.search || ''}`;
        isTls = remoteEp.isSecure;
      }
    }

    const connectOpts = isTls
      ? { host: targetHost, port: targetPort, servername: targetHost }
      : { host: targetHost, port: targetPort };
    const upstreamSocket = isTls ? tls.connect(connectOpts) : net.connect(connectOpts);

    activeWsTunnelSockets.add(clientSocket);
    activeWsTunnelSockets.add(upstreamSocket);

    const cleanupPair = () => {
      activeWsTunnelSockets.delete(clientSocket);
      activeWsTunnelSockets.delete(upstreamSocket);
      if (!clientSocket.destroyed) clientSocket.destroy();
      if (!upstreamSocket.destroyed) upstreamSocket.destroy();
    };

    upstreamSocket.setNoDelay(true);
    clientSocket.setNoDelay(true);

    upstreamSocket.once('connect', () => {
      const headerLines = [
        `GET ${targetPath} HTTP/1.1`,
        `Host: ${targetHostHeader}`,
      ];
      const passthroughKeys = [
        'upgrade',
        'connection',
        'sec-websocket-key',
        'sec-websocket-version',
        'sec-websocket-protocol',
        'sec-websocket-extensions',
        'x-player-token',
        'x-admin-pin',
      ];
      for (const key of passthroughKeys) {
        const val = req.headers[key];
        if (val) {
          headerLines.push(`${key}: ${Array.isArray(val) ? val.join(', ') : val}`);
        }
      }
      headerLines.push('', '');

      upstreamSocket.write(headerLines.join('\r\n'));
      if (head && head.length > 0) {
        upstreamSocket.write(head);
      }
      upstreamSocket.pipe(clientSocket);
      clientSocket.pipe(upstreamSocket);
    });

    upstreamSocket.on('error', cleanupPair);
    clientSocket.on('error', cleanupPair);
    upstreamSocket.on('close', cleanupPair);
    clientSocket.on('close', cleanupPair);
  });

  function start() {
    return new Promise((resolve, reject) => {
      const onError = (err) => {
        gatewayServer.off('listening', onListening);
        reject(err);
      };
      const onListening = () => {
        gatewayServer.off('error', onError);
        const addr = gatewayServer.address();
        const boundPort = addr && typeof addr === 'object' ? addr.port : port;
        resolve({
          host,
          port: boundPort,
          internalEnginePort: localEngineInfo.port,
          url: `http://${host === '0.0.0.0' ? '127.0.0.1' : host}:${boundPort}/?desktop=1`,
          dataDir,
          mode: desktopState.mode,
        });
      };
      gatewayServer.once('error', onError);
      gatewayServer.once('listening', onListening);
      gatewayServer.listen(port, host);
    });
  }

  async function close() {
    closeActiveWsTunnels();
    await new Promise((resolve) => {
      if (!gatewayServer.listening) {
        for (const s of rawGatewaySockets) s.destroy();
        rawGatewaySockets.clear();
        resolve();
        return;
      }
      gatewayServer.close(() => resolve());
      if (typeof gatewayServer.closeIdleConnections === 'function') {
        gatewayServer.closeIdleConnections();
      }
      if (typeof gatewayServer.closeAllConnections === 'function') {
        gatewayServer.closeAllConnections();
      }
      for (const s of rawGatewaySockets) s.destroy();
      rawGatewaySockets.clear();
    });
    await localEngine.close();
  }

  return {
    gatewayServer,
    localEngine,
    dataDir,
    getState: () => ({ ...desktopState }),
    start,
    close,
  };
}

function parseCliArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--port' && argv[i + 1]) {
      out.port = Number(argv[++i]);
    } else if (arg === '--host' && argv[i + 1]) {
      out.host = argv[++i];
    } else if (arg === '--data-dir' && argv[i + 1]) {
      out.dataDir = argv[++i];
    } else if (arg === '--open-browser') {
      out.openBrowser = true;
    }
  }
  return out;
}

const isDirectEntry = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectEntry) {
  const cli = parseCliArgs(process.argv.slice(2));
  createDesktopHost(cli)
    .then(async (hostInstance) => {
      const info = await hostInstance.start();
      // Machine-readable readiness handshake line consumed by TRPGDesk.exe & cross-platform launchers
      console.log(`TRPG_DESKTOP_READY ${JSON.stringify({
        port: info.port,
        internalEnginePort: info.internalEnginePort,
        url: info.url,
        dataDir: info.dataDir,
        mode: info.mode,
        version: DESKTOP_APP_VERSION,
      })}`);

      if (cli.openBrowser) {
        try {
          if (process.platform === 'win32') {
            spawn('cmd.exe', ['/c', 'start', '', info.url], { detached: true, stdio: 'ignore' }).unref();
          } else if (process.platform === 'darwin') {
            spawn('open', [info.url], { detached: true, stdio: 'ignore' }).unref();
          } else {
            spawn('xdg-open', [info.url], { detached: true, stdio: 'ignore' }).unref();
          }
        } catch {
          // Ignore browser auto-open failure
        }
      }

      const shutdown = () => {
        hostInstance.close().finally(() => process.exit(0));
      };
      process.on('SIGINT', shutdown);
      process.on('SIGTERM', shutdown);
    })
    .catch((err) => {
      console.error('[trpg-desk-desktop] Failed to launch local host:', err);
      process.exit(1);
    });
}
