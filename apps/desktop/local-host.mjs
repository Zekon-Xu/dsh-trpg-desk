#!/usr/bin/env node
/**
 * TRPG Desk Desktop v2.3.2 — Dual-Backend Standalone Desktop Host (local-host.mjs)
 *
 * Runs 100% independently of DeepSeek Harness:
 *   1. Local Embedded Mega-Engine Mode ("local"):
 *      Boots the full v2.1.0 Mega-Engine Server + 21 Built-in World Presets on loopback,
 *      storing saves, rooms, and LLM provider configs in an OS-standard isolated directory:
 *        - Windows: %APPDATA%\TRPGDesk\data
 *        - macOS:   ~/Library/Application Support/TRPGDesk/data
 *        - Linux:   ~/.config/trpg-desk/data
 *   2. Seamless Remote Mega-Engine Mode + Dynamic Hybrid Offline Continuity ("remote"):
 *      - Connect -> Auto-syncs local campaign saves to Server via POST /api/sync/handshake;
 *        Server takes over authoritative execution while Desktop mirrors every state snapshot locally.
 *      - Disconnect -> If remote Server becomes unreachable, seamlessly detaches to local offline
 *        execution ("offline-detached") with zero interruption, marking local saves dirty.
 *      - Reconnect -> Auto-reconnect heartbeat detects Server recovery; Server backs up its previous
 *        save in DATA_DIR/backups/ first, adopts Desktop's newer offline save, and resumes on Server!
 */
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import tls from 'node:tls';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { checkDesktopUpdate, applyDesktopUpdate } from './updater.mjs';

export const DESKTOP_APP_NAME = 'trpg-desk-desktop';
export const DESKTOP_APP_VERSION = '2.3.2';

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
    hint: 'DeepSeek 官方接口默认推荐 deepseek-chat（DeepSeek 官方最新对话模型 · 关闭思考极速）；深度思考可选 deepseek-reasoner，切换时不丢失已存 Key。',
  },
  {
    id: 'siliconflow',
    label: '硅基流动 SiliconFlow',
    baseUrl: 'https://api.siliconflow.cn/v1',
    defaultModel: 'deepseek-v4.1-flash',
    models: ['deepseek-v4.1-flash-1214', 'deepseek-v4.1-flash', 'qwen3.8-27b', 'glm-5.3-flash', 'kimi-k2.7-code'],
    requiresApiKey: true,
    supportsBalance: false,
    portalUrl: 'https://cloud.siliconflow.cn/',
    hint: '高速 OpenAI 兼容聚合接口，支持 DeepSeek-V4.1-Flash、Qwen3.8-27b、GLM-5.3-Flash 与 Kimi-K2.7-Code。',
  },
  {
    id: 'volcengine',
    label: '火山方舟 Volcengine',
    baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
    defaultModel: 'deepseek-v4.1-flash-1214',
    models: ['deepseek-v4.1-flash-1214', 'deepseek-v4.1-flash', 'kimi-k2.7-code'],
    requiresApiKey: true,
    supportsBalance: false,
    portalUrl: 'https://console.volcengine.com/ark',
    hint: '可填写火山方舟预置模型 ID 或推理接入点 ID (ep-xxxx)。',
  },
  {
    id: 'dashscope',
    label: '阿里云百炼 DashScope',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    defaultModel: 'qwen3.8-27b',
    models: ['qwen3.8-27b', 'deepseek-v4.1-flash-1214', 'deepseek-v4.1-flash', 'glm-5.3-flash'],
    requiresApiKey: true,
    supportsBalance: false,
    portalUrl: 'https://bailian.console.aliyun.com/',
    hint: '使用阿里云百炼 OpenAI 兼容端点，支持 Qwen3.8-27b 与 DeepSeek-V4.1-Flash。',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter 全球聚合',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'deepseek-v4.1-flash',
    models: ['deepseek-v4.1-flash-1214', 'deepseek-v4.1-flash', 'kimi-k2.7-code', 'qwen3.8-27b', 'glm-5.3-flash'],
    requiresApiKey: true,
    supportsBalance: false,
    portalUrl: 'https://openrouter.ai/keys',
    hint: '支持主流大模型统一工具调用跑团主持。',
  },
  {
    id: 'ollama',
    label: 'Ollama 本机纯离线模型',
    baseUrl: 'http://127.0.0.1:11434/v1',
    defaultModel: 'qwen3.8-27b',
    models: ['qwen3.8-27b', 'glm-5.3-flash', 'deepseek-v4.1-flash'],
    requiresApiKey: false,
    supportsBalance: false,
    portalUrl: 'https://ollama.com/',
    hint: '100% 断网本机运行，无需 API Key（建议使用支持 Tool Calling 的 Qwen3.8-27b 或 GLM-5.3-Flash）。',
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
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.${Math.random().toString(16).slice(2, 6)}.tmp`;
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

function readRawBodyBuffer(req, maxBytes = 8 * 1024 * 1024) {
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
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

async function readJsonBody(req, maxBytes = 2 * 1024 * 1024) {
  const buf = await readRawBodyBuffer(req, maxBytes);
  const text = buf.toString('utf8').trim();
  if (!text) return {};
  try {
    const obj = JSON.parse(text);
    return obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : {};
  } catch {
    const err = new Error('非法 JSON 请求体。');
    err.status = 400;
    throw err;
  }
}

function requestJsonUrl(targetUrl, options = {}) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(targetUrl);
    const client = parsed.protocol === 'https:' ? https : http;
    const timeoutMs = options.timeoutMs || 6000;
    const startedAt = Date.now();

    const bodyBuf = options.body
      ? (Buffer.isBuffer(options.body) ? options.body : Buffer.from(String(options.body), 'utf8'))
      : null;

    const req = client.request(
      parsed,
      {
        method: options.method || 'GET',
        headers: {
          Accept: 'application/json',
          ...(bodyBuf ? { 'Content-Length': String(bodyBuf.length) } : {}),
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

    if (bodyBuf && bodyBuf.length > 0) {
      req.write(bodyBuf);
    }
    req.end();
  });
}

function injectDesktopShellIntoHtml(rawHtml) {
  let html = rawHtml;

  if (/<title>[\s\S]*?<\/title>/i.test(html)) {
    html = html.replace(
      /<title>[\s\S]*?<\/title>/i,
      '<title>TRPG Desk Desktop · 跑团台独立桌面版 v2.3.2</title>',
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

function preserveLocalUnmaskedSecrets(prevState, incomingState) {
  if (!prevState || !incomingState || !Array.isArray(prevState.party) || !Array.isArray(incomingState.party)) {
    return;
  }
  const prevById = new Map();
  for (const pm of prevState.party) {
    if (pm && pm.id) prevById.set(pm.id, pm);
  }
  for (const nm of incomingState.party) {
    if (!nm || !nm.id) continue;
    const pm = prevById.get(nm.id);
    if (!pm || !Array.isArray(pm.hiddenSecrets) || !Array.isArray(nm.hiddenSecrets)) continue;
    const prevSecMap = new Map(pm.hiddenSecrets.filter((s) => s && s.id).map((s) => [s.id, s]));
    for (const ns of nm.hiddenSecrets) {
      if (!ns || !ns.id) continue;
      const ps = prevSecMap.get(ns.id);
      if (ps && !ns.revealed && !ns.truth && ps.truth) {
        ns.truth = ps.truth;
        delete ns.maskedLabel;
      }
    }
  }
}

export async function createDesktopHost(options = {}) {
  const host = options.host || process.env.TRPG_DESKTOP_HOST || '127.0.0.1';
  const port = options.port !== undefined
    ? Number(options.port)
    : Number(process.env.TRPG_DESKTOP_PORT || 0);
  const dataDir = resolveDesktopDataDir(options.dataDir);
  const allowQuitEndpoint = options.allowQuitEndpoint !== false;
  const allowExplorerOpen = options.allowExplorerOpen !== false;
  const reconnectIntervalMs = Number.isInteger(options.reconnectIntervalMs) && options.reconnectIntervalMs > 0
    ? options.reconnectIntervalMs
    : 8000;

  fs.mkdirSync(dataDir, { recursive: true });

  const desktopConfigPath = path.join(dataDir, 'desktop-config.json');
  const desktopSyncPath = path.join(dataDir, 'desktop-sync.json');
  const serverLlmPath = path.join(dataDir, 'server-llm.json');

  // Note: Do NOT pre-create server-llm.json on first boot so that server/llm-client.js
  // automatically discovers ~/.dsh/profiles/*/cordis.patch.yml (agent-default-model + llm-pi-ai
  // providers + .credentials.yaml refs) with thinkingMode: "off" out of the box!

  const storedDesktopCfg = readJsonSafe(desktopConfigPath, {});
  const initialRemote = storedDesktopCfg.remoteUrl
    ? normalizeRemoteEndpoint(storedDesktopCfg.remoteUrl)
    : null;

  const storedSyncMeta = readJsonSafe(desktopSyncPath, {});
  const syncMeta = {
    clientId: typeof storedSyncMeta.clientId === 'string' && storedSyncMeta.clientId.trim()
      ? storedSyncMeta.clientId.trim()
      : `desktop-${crypto.randomUUID()}`,
    campaigns: (storedSyncMeta.campaigns && typeof storedSyncMeta.campaigns === 'object' && !Array.isArray(storedSyncMeta.campaigns))
      ? { ...storedSyncMeta.campaigns }
      : {},
    lastSyncSummary: storedSyncMeta.lastSyncSummary || null,
    lastReconnectBanner: null,
  };

  function persistSyncMeta() {
    atomicWriteJson(desktopSyncPath, {
      clientId: syncMeta.clientId,
      campaigns: syncMeta.campaigns,
      lastSyncSummary: syncMeta.lastSyncSummary,
      updatedAt: new Date().toISOString(),
    });
  }
  persistSyncMeta();

  let desktopState = {
    mode: storedDesktopCfg.mode === 'remote' && initialRemote ? 'remote' : 'local',
    // syncStatus: 'local-only' | 'online-remote' | 'offline-detached'
    syncStatus: storedDesktopCfg.mode === 'remote' && initialRemote ? 'online-remote' : 'local-only',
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
  // Lightweight per-session read cache for multiplayer rooms (strictly isolated from solo cloud saves!)
  const multiplayerSessionCache = new Map();
  let reconnectingInFlight = false;

  /**
   * Determines whether a room belongs to SOLO single-player gameplay.
   * Per v2.3.0 continuity rules, Cloud<->Local Auto-Sync (/api/sync/handshake) applies
   * STRICTLY to SOLO rooms ONLY; multiplayer rooms run per-session without overwriting solo saves.
   */
  function isSoloRoomRecord(room) {
    if (!room || typeof room !== 'object') return false;
    if (room.sessionKind === 'multiplayer') return false;
    if (room.sessionKind === 'solo') return true;
    if (room.isMultiplayer === true || room.sessionType === 'multiplayer') return false;
    if (room.state && (room.state.isMultiplayer === true || (room.state.flags && room.state.flags.multiplayerSession === true))) {
      return false;
    }
    const members = Array.isArray(room.members) ? room.members : [];
    if (members.length > 1) return false;
    if (typeof room.memberCount === 'number' && room.memberCount > 1) return false;
    return true;
  }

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

  /**
   * Mirrors an authoritative remote room/campaign snapshot into localEngine.store
   * so that if the remote Server disconnects at any moment, localEngine seamlessly
   * continues the exact same roomCode & playerToken offline without interruption!
   */
  function mirrorRemoteRoomLocally({ roomCode, state, playerToken, clientId, nickname, originCampaignId }) {
    if (!roomCode || !state || typeof state !== 'object' || !localEngine.store) return;
    const code = String(roomCode).trim().toUpperCase();
    if (!code) return;

    const clonedState = JSON.parse(JSON.stringify(state));
    const campaignId = originCampaignId
      || (clonedState.campaign && clonedState.campaign.id)
      || `room-${code}`;

    let localRoom = localEngine.store.getRoomRaw(code);
    if (!localRoom) {
      try {
        const created = localEngine.store.createRoom({
          preferredRoomCode: code,
          sessionKind: 'solo',
          originCampaignId: campaignId,
          nickname: nickname || desktopState.nickname || '桌面跑团玩家',
          clientId: clientId || syncMeta.clientId,
          turnMode: 'instant',
          gmMode: 'server-engine',
          state: clonedState,
        });
        localRoom = localEngine.store.getRoomRaw(created.roomCode || code);
      } catch {
        localRoom = localEngine.store.getRoomRaw(code);
      }
    }

    if (!localRoom) return;
    preserveLocalUnmaskedSecrets(localRoom.state, clonedState);
    localRoom.originCampaignId = campaignId;
    localRoom.state = clonedState;
    localRoom.title = (clonedState.campaign && clonedState.campaign.title) || localRoom.title;
    localRoom.updatedAt = new Date().toISOString();
    if (localRoom.currentRound) {
      localRoom.currentRound.revision = Number(clonedState.revision || 1);
    }

    // Ensure the active remote playerToken is accepted by localEngine if offline fallback engages!
    if (playerToken && typeof playerToken === 'string' && Array.isArray(localRoom.members)) {
      const existingByToken = localRoom.members.find((m) => m.playerToken === playerToken);
      if (!existingByToken) {
        if (localRoom.members.length > 0) {
          localRoom.members[0].playerToken = playerToken;
          if (clientId) localRoom.members[0].clientId = clientId;
          localRoom.hostClientId = localRoom.members[0].clientId;
        } else {
          const cid = clientId || syncMeta.clientId;
          localRoom.members.push({
            clientId: cid,
            nickname: nickname || desktopState.nickname || '桌面跑团玩家',
            role: 'host',
            playerToken,
            claimedActorId: 'pc',
            online: false,
            joinedAt: new Date().toISOString(),
            lastSeenAt: new Date().toISOString(),
          });
          localRoom.hostClientId = cid;
        }
      }
    }

    if (typeof localEngine.store._persistRoom === 'function') {
      localEngine.store._persistRoom(localRoom);
    }

    const prevEntry = syncMeta.campaigns[campaignId] || {};
    syncMeta.campaigns[campaignId] = {
      ...prevEntry,
      campaignId,
      roomCode: code,
      playerToken: playerToken || prevEntry.playerToken || '',
      localOfflineDirty: false,
      lastSyncedRevision: Number(clonedState.revision || 1),
      updatedAt: new Date().toISOString(),
    };
    persistSyncMeta();
  }

  function markLocalCampaignDirtyByRoomCode(roomCode) {
    if (!localEngine.store) return;
    const code = roomCode ? String(roomCode).trim().toUpperCase() : '';
    const roomsToMark = code && localEngine.store.getRoomRaw(code)
      ? [localEngine.store.getRoomRaw(code)]
      : Array.from(localEngine.store.rooms ? localEngine.store.rooms.values() : []);

    for (const room of roomsToMark) {
      if (!room || !room.state) continue;
      const cid = room.originCampaignId
        || (room.state.campaign && room.state.campaign.id)
        || `room-${room.roomCode}`;
      const prev = syncMeta.campaigns[cid] || {};
      const hostMember = Array.isArray(room.members) ? room.members[0] : null;
      syncMeta.campaigns[cid] = {
        ...prev,
        campaignId: cid,
        roomCode: room.roomCode,
        playerToken: prev.playerToken || (hostMember && hostMember.playerToken) || '',
        localOfflineDirty: true,
        offlineUpdatedRevision: Number(room.state.revision || 1),
        updatedAt: new Date().toISOString(),
      };
    }
    persistSyncMeta();
  }

  function countDirtyOfflineCampaigns() {
    return Object.values(syncMeta.campaigns).filter((c) => c && c.localOfflineDirty).length;
  }

  /**
   * Executes POST /api/sync/handshake against the configured remote Mega-Engine Server:
   *   - Uploads brand-new local campaigns to Server so Server takes over hosting.
   *   - Pushes offline-advanced (`localOfflineDirty: true`) saves so Server backs up its
   *     old save in DATA_DIR/backups/ first and adopts Desktop's newer progress.
   *   - Pulls newer remote saves down into Desktop's local hot-standby mirror.
   */
  async function syncHandshakeWithRemote(endpoint) {
    const localRooms = localEngine.store && localEngine.store.rooms
      ? Array.from(localEngine.store.rooms.values())
      : [];

    const soloLocalRooms = localRooms.filter((r) => r && r.state && typeof r.state === 'object' && isSoloRoomRecord(r));
    const skippedMultiplayerCount = localRooms.filter((r) => r && r.state && !isSoloRoomRecord(r)).length;

    const campaignsPayload = soloLocalRooms
      .map((room) => {
        const campaignId = room.originCampaignId
          || (room.state.campaign && room.state.campaign.id)
          || `room-${room.roomCode}`;
        const meta = syncMeta.campaigns[campaignId] || {};
        return {
          campaignId,
          roomCode: meta.roomCode || room.roomCode,
          gmMode: room.gmMode || 'server-engine',
          sessionType: 'solo',
          revision: Number(room.state.revision || 1),
          updatedAt: room.state.updatedAt || room.updatedAt || new Date().toISOString(),
          localOfflineDirty: Boolean(meta.localOfflineDirty),
          state: room.state,
        };
      });

    const firstCampaignId = campaignsPayload.length > 0 ? campaignsPayload[0].campaignId : '';

    try {
      const resp = await requestJsonUrl(`${endpoint.httpBase}/api/sync/handshake`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId: syncMeta.clientId,
          nickname: desktopState.nickname,
          deviceKind: 'desktop-standalone',
          activeCampaignId: firstCampaignId,
          campaigns: campaignsPayload,
        }),
        timeoutMs: 8000,
      });

      if (resp.statusCode === 200 && resp.json && resp.json.ok === true) {
        const results = Array.isArray(resp.json.results) ? resp.json.results : [];
        const pulledCampaigns = Array.isArray(resp.json.pulledCampaigns) ? resp.json.pulledCampaigns : [];
        const combinedItems = [...results, ...pulledCampaigns];
        const seenCodes = new Set();
        const adoptedItems = [];
        let pulledCount = 0;

        for (const item of combinedItems) {
          if (!item || !item.roomCode) continue;
          const codeKey = String(item.roomCode).trim().toUpperCase();
          if (seenCodes.has(codeKey)) continue;
          seenCodes.add(codeKey);

          if (item.state) {
            mirrorRemoteRoomLocally({
              roomCode: item.roomCode,
              state: item.state,
              playerToken: item.playerToken,
              clientId: syncMeta.clientId,
              nickname: desktopState.nickname,
              originCampaignId: item.campaignId,
            });
          }
          const cid = item.campaignId || `room-${item.roomCode}`;
          syncMeta.campaigns[cid] = {
            ...(syncMeta.campaigns[cid] || {}),
            campaignId: cid,
            roomCode: item.roomCode,
            playerToken: item.playerToken || (syncMeta.campaigns[cid] && syncMeta.campaigns[cid].playerToken) || '',
            localOfflineDirty: false,
            lastSyncedRevision: Number(item.revision || (item.state && item.state.revision) || 1),
            lastSyncAction: item.action || 'pulled_from_server',
            lastBackupFile: item.backupFile || null,
            previousServerRevision: item.previousServerRevision ?? null,
            updatedAt: new Date().toISOString(),
          };

          if (item.action === 'backed_up_server_and_adopted_client') {
            adoptedItems.push(item);
          } else if (item.action === 'pull_server' || item.action === 'pulled_from_server' || item.action === 'attached_to_server_latest' || !results.includes(item)) {
            pulledCount += 1;
          }
        }

        const summary = {
          syncedAt: new Date().toISOString(),
          remoteUrl: endpoint.httpBase,
          syncScope: 'solo-only',
          totalSynced: seenCodes.size,
          pulledCount,
          skippedMultiplayerCount,
          adoptedOfflineCount: adoptedItems.length,
          vaultSlotsCount: Array.isArray(resp.json.vaultSlots) ? resp.json.vaultSlots.length : 0,
          results: combinedItems
            .filter((r) => r && r.roomCode)
            .map((r) => ({
              campaignId: r.campaignId,
              roomCode: r.roomCode,
              action: r.action || 'pulled_from_server',
              revision: r.revision || (r.state && r.state.revision) || 1,
              previousServerRevision: r.previousServerRevision ?? null,
              backupFile: r.backupFile || null,
            })),
        };
        syncMeta.lastSyncSummary = summary;

        if (adoptedItems.length > 0) {
          const lead = adoptedItems[0];
          syncMeta.lastReconnectBanner = {
            at: summary.syncedAt,
            roomCode: lead.roomCode,
            revision: lead.revision,
            backupFile: lead.backupFile || '',
            message: `✅ 已重连服务端：云端旧档已备份${lead.backupFile ? ` (${lead.backupFile})` : ''}，已用本地最新进度（修订 #${lead.revision}）无缝接管至服务端继续运行！`,
          };
        }
        persistSyncMeta();
        return { ok: true, supported: true, summary };
      }

      // Fallback if connecting to an older v2.0 server without /api/sync/handshake
      if (resp.statusCode === 404) {
        return { ok: true, supported: false, summary: null };
      }
      return { ok: false, statusCode: resp.statusCode, message: (resp.json && resp.json.message) || '同步握手失败' };
    } catch (err) {
      return { ok: false, networkError: true, message: err.message };
    }
  }

  function transitionToOfflineDetached(reason = '') {
    if (desktopState.mode !== 'remote') return;
    const wasOnline = desktopState.syncStatus !== 'offline-detached';
    desktopState.syncStatus = 'offline-detached';
    if (wasOnline) {
      closeActiveWsTunnels();
      syncMeta.lastReconnectBanner = {
        at: new Date().toISOString(),
        detached: true,
        message: `🟠 远端服务端暂不可达${reason ? ` (${reason})` : ''}，已自动切换为本机离线续玩模式；网络恢复后将自动备份云端旧档并续接最新进度！`,
      };
    }
  }

  async function attemptAutoReconnect() {
    if (reconnectingInFlight) return { ok: false, busy: true };
    if (desktopState.mode !== 'remote' || !desktopState.remoteUrl) {
      return { ok: false, notRemote: true };
    }
    const endpoint = normalizeRemoteEndpoint(desktopState.remoteUrl);
    if (!endpoint) return { ok: false, invalidUrl: true };

    reconnectingInFlight = true;
    try {
      const health = await requestJsonUrl(`${endpoint.httpBase}/api/health`, { timeoutMs: 2500 });
      if (health.statusCode !== 200 || !health.json || health.json.ok !== true) {
        return { ok: false, unreachable: true };
      }

      const syncRes = await syncHandshakeWithRemote(endpoint);
      if (!syncRes.ok) {
        return syncRes;
      }

      const wasDetached = desktopState.syncStatus === 'offline-detached';
      desktopState.syncStatus = 'online-remote';
      desktopState.lastProbe = {
        ok: true,
        httpBase: endpoint.httpBase,
        wsBase: endpoint.wsBase,
        latencyMs: health.latencyMs,
        service: health.json.service || 'dsh-trpg-server',
        version: health.json.version || '2.1.0',
        roomCount: typeof health.json.roomCount === 'number' ? health.json.roomCount : 0,
        onlinePlayers: typeof health.json.onlinePlayers === 'number' ? health.json.onlinePlayers : 0,
        checkedAt: new Date().toISOString(),
      };

      if (wasDetached) {
        closeActiveWsTunnels();
        if (!syncMeta.lastReconnectBanner || syncMeta.lastReconnectBanner.detached) {
          syncMeta.lastReconnectBanner = {
            at: new Date().toISOString(),
            detached: false,
            message: `✅ 已恢复连接远端巨型服务端 (${endpoint.httpBase})，存档已同步并交由服务端继续托管运行！`,
          };
        }
      }

      return {
        ok: true,
        syncStatus: desktopState.syncStatus,
        sync: syncRes.summary,
        banner: syncMeta.lastReconnectBanner,
      };
    } catch (err) {
      return { ok: false, unreachable: true, message: err.message };
    } finally {
      reconnectingInFlight = false;
    }
  }

  // Background Auto-Reconnect Heartbeat Timer while offline-detached
  const reconnectTimer = setInterval(() => {
    if (desktopState.mode === 'remote' && desktopState.syncStatus === 'offline-detached' && desktopState.remoteUrl) {
      attemptAutoReconnect().catch(() => {});
    }
  }, reconnectIntervalMs);
  if (typeof reconnectTimer.unref === 'function') reconnectTimer.unref();

  // If booted with a previously saved remote mode, verify health & run handshake right away
  if (desktopState.mode === 'remote' && initialRemote) {
    attemptAutoReconnect().then((res) => {
      if (!res.ok) transitionToOfflineDetached('启动时远端未响应');
    }).catch(() => {
      transitionToOfflineDetached('启动时远端未响应');
    });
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

  function readLocalLlmConfigMaskedFallback() {
    const raw = readJsonSafe(serverLlmPath, {
      providerPreset: 'deepseek',
      baseUrl: 'https://api.deepseek.com/v1',
      apiKey: '',
      model: 'deepseek-v4.1-flash-1214',
      thinkingMode: 'off',
    });
    const hasKey = Boolean(raw.apiKey && String(raw.apiKey).trim());
    return {
      providerPreset: raw.providerPreset || 'deepseek',
      baseUrl: raw.baseUrl || 'https://api.deepseek.com/v1',
      model: raw.model || 'deepseek-v4.1-flash-1214',
      thinkingMode: raw.thinkingMode === 'on' ? 'on' : 'off',
      hasApiKey: hasKey,
      apiKeyMasked: hasKey ? maskApiKey(String(raw.apiKey)) : '',
    };
  }

  async function queryEffectiveLocalLlmStatus() {
    try {
      const resp = await requestJsonUrl(`${localInternalOrigin}/api/llm-config`, { timeoutMs: 2000 });
      if (resp.statusCode === 200 && resp.json && resp.json.ok !== false) {
        const cfg = resp.json.config || resp.json;
        return {
          providerPreset: cfg.providerPreset || cfg.providerId || 'deepseek',
          dshProviderId: cfg.dshProviderId || '',
          baseUrl: cfg.baseUrl || cfg.baseURL || 'https://api.deepseek.com/v1',
          model: cfg.model || 'deepseek-chat',
          thinkingMode: cfg.thinkingMode === 'on' ? 'on' : 'off',
          reasoningEffort: cfg.reasoningEffort || 'off',
          hasApiKey: Boolean(cfg.hasApiKey || cfg.apiKeyMasked),
          apiKeyMasked: cfg.apiKeyMasked || '',
          savedPresetsWithKey: Array.isArray(cfg.savedPresetsWithKey) ? cfg.savedPresetsWithKey : [],
          source: cfg.source || '',
          discoveredProviders: Array.isArray(resp.json.discoveredProviders)
            ? resp.json.discoveredProviders
            : [],
        };
      }
    } catch {
      // Fallback to local file snapshot
    }
    return readLocalLlmConfigMaskedFallback();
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

  async function handleDesktopControlApi(req, res, pathname, urlObj) {
    if (req.method === 'GET' && pathname === '/api/desktop/status') {
      const presetCount = await countAvailablePresets();
      const liveLlm = await queryEffectiveLocalLlmStatus();
      const activeRemote = desktopState.remoteUrl
        ? normalizeRemoteEndpoint(desktopState.remoteUrl)
        : null;
      sendJson(res, 200, {
        ok: true,
        app: DESKTOP_APP_NAME,
        version: DESKTOP_APP_VERSION,
        platform: process.platform,
        mode: desktopState.mode,
        syncStatus: desktopState.mode === 'remote' ? desktopState.syncStatus : 'local-only',
        nickname: desktopState.nickname,
        localEngine: {
          running: true,
          host: '127.0.0.1',
          internalPort: localEngineInfo.port,
          dataDir,
          presetCount,
          llm: liveLlm,
        },
        remoteEngine: {
          remoteUrl: desktopState.remoteUrl,
          httpBase: activeRemote ? activeRemote.httpBase : '',
          wsBase: activeRemote ? activeRemote.wsBase : '',
          savedTargets: desktopState.savedTargets,
          lastProbe: desktopState.lastProbe,
        },
        continuity: {
          clientId: syncMeta.clientId,
          dirtyOfflineCount: countDirtyOfflineCampaigns(),
          campaigns: syncMeta.campaigns,
          lastSyncSummary: syncMeta.lastSyncSummary,
          lastReconnectBanner: syncMeta.lastReconnectBanner,
        },
        providersCatalog: DESKTOP_PROVIDER_CATALOG,
      });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/desktop/heartbeat') {
      desktopState.lastHeartbeatAt = Date.now();
      sendJson(res, 200, {
        ok: true,
        time: desktopState.lastHeartbeatAt,
        mode: desktopState.mode,
        syncStatus: desktopState.mode === 'remote' ? desktopState.syncStatus : 'local-only',
      });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/desktop/probe-remote') {
      if (!requireDesktopWriteHeader(req, res)) return;
      const body = await readJsonBody(req);
      const { probeSummary } = await probeRemoteServer(String(body.remoteUrl || ''));
      sendJson(res, 200, probeSummary);
      return;
    }

    if (req.method === 'POST' && pathname === '/api/desktop/resync') {
      if (!requireDesktopWriteHeader(req, res)) return;
      if (desktopState.mode !== 'remote' || !desktopState.remoteUrl) {
        sendJson(res, 400, { ok: false, code: 'NOT_IN_REMOTE_MODE', message: '当前未配置远端巨型服务端地址。' });
        return;
      }
      const outcome = await attemptAutoReconnect();
      if (!outcome.ok) {
        transitionToOfflineDetached(outcome.message || '重连探测未通过');
        sendJson(res, 502, {
          ok: false,
          code: 'REMOTE_STILL_OFFLINE',
          syncStatus: desktopState.syncStatus,
          dirtyOfflineCount: countDirtyOfflineCampaigns(),
          message: '远端服务端仍不可达，继续保持本机离线续玩模式。',
        });
        return;
      }
      sendJson(res, 200, {
        ok: true,
        mode: desktopState.mode,
        syncStatus: desktopState.syncStatus,
        dirtyOfflineCount: countDirtyOfflineCampaigns(),
        sync: outcome.sync,
        banner: outcome.banner,
      });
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

        const changed = desktopState.mode !== 'remote'
          || desktopState.remoteUrl !== endpoint.httpBase
          || desktopState.syncStatus !== 'online-remote';

        desktopState.mode = 'remote';
        desktopState.syncStatus = 'online-remote';
        desktopState.remoteUrl = endpoint.httpBase;
        if (body.rememberTarget !== false) {
          desktopState.savedTargets = [
            endpoint.httpBase,
            ...desktopState.savedTargets.filter((u) => u !== endpoint.httpBase),
          ].slice(0, 8);
        }
        persistDesktopState();

        // Automatically upload/sync local campaign saves to Server on connect!
        let syncResult = null;
        if (body.autoSync !== false) {
          const hs = await syncHandshakeWithRemote(endpoint);
          syncResult = hs.summary || null;
        }

        if (changed) closeActiveWsTunnels();

        sendJson(res, 200, {
          ok: true,
          mode: 'remote',
          syncStatus: desktopState.syncStatus,
          remoteUrl: desktopState.remoteUrl,
          httpBase: endpoint.httpBase,
          wsBase: endpoint.wsBase,
          savedTargets: desktopState.savedTargets,
          probe: probeSummary,
          sync: syncResult,
          banner: syncMeta.lastReconnectBanner,
        });
        return;
      }

      const wasRemote = desktopState.mode !== 'local';
      desktopState.mode = 'local';
      desktopState.syncStatus = 'local-only';
      persistDesktopState();
      if (wasRemote) closeActiveWsTunnels();

      sendJson(res, 200, {
        ok: true,
        mode: 'local',
        syncStatus: 'local-only',
        dataDir,
        llm: await queryEffectiveLocalLlmStatus(),
      });
      return;
    }

    if (req.method === 'GET' && pathname === '/api/desktop/vault') {
      const remoteEp = desktopState.remoteUrl ? normalizeRemoteEndpoint(desktopState.remoteUrl) : null;
      const targetBase = remoteEp ? remoteEp.httpBase : localInternalOrigin;
      const qs = urlObj.search || '';
      const resp = await requestJsonUrl(`${targetBase}/api/vault${qs}`, { timeoutMs: 8000 });
      if (resp.statusCode !== 200 || !resp.json) {
        sendJson(res, resp.statusCode || 502, resp.json || { ok: false, message: '无法读取云端存档库列表。' });
        return;
      }
      sendJson(res, 200, {
        ...resp.json,
        vaultTarget: remoteEp ? remoteEp.httpBase : 'local',
      });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/desktop/vault/download') {
      if (!requireDesktopWriteHeader(req, res)) return;
      const body = await readJsonBody(req);
      const slotId = String(body.slotId || '').trim();
      if (!slotId) {
        sendJson(res, 400, { ok: false, code: 'SLOT_ID_REQUIRED', message: '请指定要下载的存档槽位 slotId。' });
        return;
      }
      const remoteEp = desktopState.remoteUrl ? normalizeRemoteEndpoint(desktopState.remoteUrl) : null;
      const targetBase = remoteEp ? remoteEp.httpBase : localInternalOrigin;
      const resp = await requestJsonUrl(`${targetBase}/api/vault/${encodeURIComponent(slotId)}`, { timeoutMs: 12000 });
      if (resp.statusCode !== 200 || !resp.json || !resp.json.state) {
        sendJson(res, resp.statusCode || 502, resp.json || { ok: false, message: '下载云端存档槽位失败。' });
        return;
      }

      const slot = resp.json.slot || {};
      const state = resp.json.state;
      const campaignId = slot.campaignId || (state.campaign && state.campaign.id) || `vault-${slotId.slice(0, 8)}`;
      const localRoomCode = (syncMeta.campaigns[campaignId] && syncMeta.campaigns[campaignId].roomCode)
        || `VL${crypto.randomBytes(2).toString('hex').toUpperCase()}`.slice(0, 6);

      mirrorRemoteRoomLocally({
        roomCode: localRoomCode,
        state,
        clientId: syncMeta.clientId,
        nickname: desktopState.nickname,
        originCampaignId: campaignId,
      });

      syncMeta.campaigns[campaignId] = {
        ...(syncMeta.campaigns[campaignId] || {}),
        campaignId,
        roomCode: localRoomCode,
        branchedFromSlotId: slotId,
        localOfflineDirty: false,
        updatedAt: new Date().toISOString(),
      };
      persistSyncMeta();

      sendJson(res, 200, {
        ok: true,
        slot,
        campaignId,
        roomCode: localRoomCode,
        branchedFromSlotId: slotId,
        message: `⬇️ 已下载存档「${slot.label || slot.title || slotId}」(修订 #${state.revision || 1}) 到本机，可离线继续游玩并随时上传为新平行时空分支！`,
      });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/desktop/vault/upload') {
      if (!requireDesktopWriteHeader(req, res)) return;
      const body = await readJsonBody(req);
      const remoteEp = desktopState.remoteUrl ? normalizeRemoteEndpoint(desktopState.remoteUrl) : null;
      const targetBase = remoteEp ? remoteEp.httpBase : localInternalOrigin;

      const localRooms = localEngine.store && localEngine.store.rooms
        ? Array.from(localEngine.store.rooms.values()).filter((r) => r && r.state && isSoloRoomRecord(r))
        : [];
      const wantedCode = body.roomCode ? String(body.roomCode).trim().toUpperCase() : '';
      const targetRoom = (wantedCode && localRooms.find((r) => r.roomCode === wantedCode))
        || localRooms.sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))[0];

      if (!targetRoom || !targetRoom.state) {
        sendJson(res, 404, { ok: false, code: 'NO_LOCAL_SOLO_SAVE', message: '本机暂无可上传的单人跑团存档。' });
        return;
      }

      const campaignId = targetRoom.originCampaignId
        || (targetRoom.state.campaign && targetRoom.state.campaign.id)
        || `room-${targetRoom.roomCode}`;
      const meta = syncMeta.campaigns[campaignId] || {};
      const uploadMode = body.mode === 'branch' ? 'branch' : 'snapshot';
      const parentSlotId = body.parentSlotId || meta.branchedFromSlotId || '';

      const resp = await requestJsonUrl(`${targetBase}/api/vault/save`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          state: targetRoom.state,
          campaignId,
          label: body.label || (uploadMode === 'branch' ? '桌面平行时空分支' : '桌面手动云端备份'),
          branchName: body.branchName || (uploadMode === 'branch' ? `平行时空-${new Date().toISOString().slice(5, 16).replace('T', ' ')}` : '主时间线'),
          parentSlotId: parentSlotId || undefined,
          slotKind: uploadMode === 'branch' ? 'parallel-branch' : 'manual-save',
          sourceDevice: 'desktop-standalone',
          mode: uploadMode,
        }),
        timeoutMs: 12000,
      });

      if (resp.statusCode < 200 || resp.statusCode >= 300 || !resp.json || resp.json.ok !== true) {
        sendJson(res, resp.statusCode || 502, resp.json || { ok: false, message: '上传云端存档槽位失败。' });
        return;
      }

      sendJson(res, 200, {
        ...resp.json,
        vaultTarget: remoteEp ? remoteEp.httpBase : 'local',
        message: uploadMode === 'branch'
          ? '🌿 已将当前进度上传为新的平行时空分支（原主线云档完好保留）！'
          : '📸 已备份当前进度到云端存档库新槽位！',
      });
      return;
    }

    if (req.method === 'DELETE' && pathname.startsWith('/api/desktop/vault/')) {
      if (!requireDesktopWriteHeader(req, res)) return;
      const slotId = decodeURIComponent(pathname.slice('/api/desktop/vault/'.length));
      const remoteEp = desktopState.remoteUrl ? normalizeRemoteEndpoint(desktopState.remoteUrl) : null;
      const targetBase = remoteEp ? remoteEp.httpBase : localInternalOrigin;
      const resp = await requestJsonUrl(`${targetBase}/api/vault/${encodeURIComponent(slotId)}`, {
        method: 'DELETE',
        timeoutMs: 8000,
      });
      sendJson(res, resp.statusCode || 200, resp.json || { ok: resp.statusCode === 200 });
      return;
    }

    if (req.method === 'GET' && pathname === '/api/desktop/config/export') {
      if (!isLoopbackRequest(req)) {
        sendJson(res, 403, { ok: false, code: 'FORBIDDEN', message: '配置导出仅限本机回环调用。' });
        return;
      }
      const includeSecrets = urlObj.searchParams.get('includeSecrets') === '1';
      const liveLlm = await queryEffectiveLocalLlmStatus();
      const rawLlmFile = readJsonSafe(serverLlmPath, {});
      const savedTargets = Array.isArray(desktopState.savedTargets) ? desktopState.savedTargets : [];
      const activeUrl = desktopState.remoteUrl || savedTargets[0] || '';

      const exportedLlm = {
        providerPreset: liveLlm.providerPreset || 'deepseek',
        dshProviderId: liveLlm.dshProviderId || '',
        baseURL: liveLlm.baseUrl || 'https://api.deepseek.com/v1',
        apiKey: includeSecrets ? String(rawLlmFile.apiKey || '') : (liveLlm.apiKeyMasked || ''),
        model: liveLlm.model || 'deepseek-chat',
        thinkingMode: liveLlm.thinkingMode === 'on' ? 'on' : 'off',
        thinkingFormat: rawLlmFile.thinkingFormat || 'deepseek',
      };
      if (includeSecrets && rawLlmFile.savedKeysByPreset && typeof rawLlmFile.savedKeysByPreset === 'object') {
        exportedLlm.savedKeysByPreset = { ...rawLlmFile.savedKeysByPreset };
      }

      sendJson(res, 200, {
        format: 'dsh-trpg-config-v1',
        exportedAt: new Date().toISOString(),
        source: `${DESKTOP_APP_NAME}@${DESKTOP_APP_VERSION}`,
        llm: exportedLlm,
        server: {
          lanUrl: savedTargets.find((u) => /:\d{4,5}(?:\/|$)/.test(u)) || activeUrl,
          publicUrl: savedTargets.find((u) => /\/trpg-hub(?:\/|$)/i.test(u)) || '',
          activeUrl,
        },
      });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/desktop/config/import') {
      if (!requireDesktopWriteHeader(req, res)) return;
      const body = await readJsonBody(req);
      let configObj = null;
      let rawYamlText = '';

      if (typeof body.rawText === 'string' && body.rawText.trim()) {
        const trimmed = body.rawText.trim();
        if (trimmed.startsWith('{')) {
          try {
            configObj = JSON.parse(trimmed);
          } catch {
            sendJson(res, 400, { ok: false, code: 'INVALID_CONFIG_JSON', message: '导入的 JSON 格式无效，请检查文件内容。' });
            return;
          }
        } else {
          rawYamlText = trimmed;
        }
      } else if (body.config && typeof body.config === 'object') {
        configObj = body.config;
      } else if (body.format === 'dsh-trpg-config-v1' || body.llm || body.server || body.baseURL || body.baseUrl || body.apiKey) {
        configObj = body;
      }

      let llmApplied = false;
      let serverUrlsAdded = [];

      if (rawYamlText) {
        const yamlResp = await requestJsonUrl(`${localInternalOrigin}/api/llm-import-yaml`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ yamlText: rawYamlText }),
          timeoutMs: 8000,
        });
        if (yamlResp.statusCode < 200 || yamlResp.statusCode >= 300 || (yamlResp.json && yamlResp.json.ok === false)) {
          sendJson(res, yamlResp.statusCode || 400, yamlResp.json || { ok: false, message: '解析 cordis.patch.yml 配置失败。' });
          return;
        }
        llmApplied = true;
      } else if (configObj && typeof configObj === 'object') {
        const llmSrc = (configObj.llm && typeof configObj.llm === 'object') ? configObj.llm : configObj;
        const hasLlmFields = Boolean(
          llmSrc.baseURL || llmSrc.baseUrl || llmSrc.apiKey || llmSrc.model || llmSrc.providerPreset || llmSrc.dshProviderId || llmSrc.savedKeysByPreset,
        );
        if (hasLlmFields) {
          const llmPayload = {
            providerPreset: llmSrc.providerPreset || (llmSrc.dshProviderId ? 'custom' : 'deepseek'),
            dshProviderId: llmSrc.dshProviderId || '',
            providerName: llmSrc.providerName || '',
            baseUrl: llmSrc.baseURL || llmSrc.baseUrl || '',
            baseURL: llmSrc.baseURL || llmSrc.baseUrl || '',
            apiKey: typeof llmSrc.apiKey === 'string' ? llmSrc.apiKey : '',
            model: llmSrc.model || '',
            models: Array.isArray(llmSrc.models) ? llmSrc.models : undefined,
            thinkingMode: llmSrc.thinkingMode === 'on' ? 'on' : 'off',
            thinkingFormat: llmSrc.thinkingFormat || 'deepseek',
            savedKeysByPreset: (llmSrc.savedKeysByPreset && typeof llmSrc.savedKeysByPreset === 'object')
              ? llmSrc.savedKeysByPreset
              : undefined,
          };
          let saveResp = await requestJsonUrl(`${localInternalOrigin}/api/llm-config/import`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(configObj),
            timeoutMs: 8000,
          });
          if (saveResp.statusCode === 404) {
            saveResp = await requestJsonUrl(`${localInternalOrigin}/api/llm-config`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(llmPayload),
              timeoutMs: 8000,
            });
          }
          if (saveResp.statusCode >= 200 && saveResp.statusCode < 300) {
            llmApplied = true;
          }
        }

        const srv = (configObj.server && typeof configObj.server === 'object') ? configObj.server : null;
        if (srv) {
          const candidates = [srv.activeUrl, srv.lanUrl, srv.publicUrl]
            .filter((u) => typeof u === 'string' && u.trim())
            .map((u) => normalizeRemoteEndpoint(u))
            .filter(Boolean)
            .map((ep) => ep.httpBase);

          if (candidates.length > 0) {
            serverUrlsAdded = Array.from(new Set(candidates));
            desktopState.savedTargets = Array.from(new Set([
              ...serverUrlsAdded,
              ...desktopState.savedTargets,
            ])).slice(0, 8);
            desktopState.remoteUrl = serverUrlsAdded[0];
            persistDesktopState();
          }
        }
      } else {
        sendJson(res, 400, { ok: false, code: 'EMPTY_CONFIG', message: '未检测到有效的 JSON (dsh-trpg-config-v1) 或 YAML 配置内容。' });
        return;
      }

      const updatedLlm = await queryEffectiveLocalLlmStatus();
      sendJson(res, 200, {
        ok: true,
        llmApplied,
        serverUrlsAdded,
        remoteUrl: desktopState.remoteUrl,
        savedTargets: desktopState.savedTargets,
        llm: updatedLlm,
        message: `✅ 配置导入成功！${llmApplied ? `模型：${updatedLlm.model || '已更新'}` : ''}${serverUrlsAdded.length > 0 ? ` · 已保存 ${serverUrlsAdded.length} 个远端服务端地址` : ''}`,
      });
      return;
    }

    if (req.method === 'GET' && pathname === '/api/desktop/update/check') {
      const result = await checkDesktopUpdate({
        currentVersion: DESKTOP_APP_VERSION,
        apiUrl: options.updateApiUrl,
        repo: options.updateRepo,
      });
      sendJson(res, 200, result);
      return;
    }

    if (req.method === 'POST' && pathname === '/api/desktop/update/apply') {
      if (!requireDesktopWriteHeader(req, res)) return;
      const body = await readJsonBody(req);
      const installDir = options.installDir
        || path.resolve(bundlePaths.serverDir, '..');
      const result = await applyDesktopUpdate({
        currentVersion: DESKTOP_APP_VERSION,
        apiUrl: body.apiUrl || options.updateApiUrl,
        repo: body.repo || options.updateRepo,
        installDir,
        dryRun: body.dryRun === true || options.dryRunUpdate === true,
      });
      sendJson(res, 200, result);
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
   * Forwards an API or static HTTP request to targetBaseUrl.
   * In "remote" mode:
   *   - Mirrors remote room/state JSON snapshots locally as hot standby.
   *   - On connection drop / timeout, seamlessly detaches to local offline execution
   *     ("offline-detached") and replays the buffered request against localInternalOrigin!
   */
  function forwardHttpWithContinuity(req, res, targetBaseUrl, pathname, search, modeTag, bufferedBody = null) {
    const targetUrl = new URL(`${targetBaseUrl}${pathname}${search || ''}`);
    const client = targetUrl.protocol === 'https:' ? https : http;

    const forwardedHeaders = { ...req.headers };
    forwardedHeaders.host = targetUrl.host;
    delete forwardedHeaders['accept-encoding'];
    if (bufferedBody !== null) {
      forwardedHeaders['content-length'] = String(bufferedBody.length);
    }

    const upstreamReq = client.request(
      targetUrl,
      {
        method: req.method,
        headers: forwardedHeaders,
      },
      (upstreamRes) => {
        const statusCode = upstreamRes.statusCode || 502;
        const contentType = String(upstreamRes.headers['content-type'] || '');

        // 1. Inject Desktop Top Connection Bar into root HTML shell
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
            res.end(req.method === 'HEAD' ? undefined : buf);
          });
          return;
        }

        // 2. Intercept JSON room responses in remote/offline-local modes to maintain hot-standby mirror & dirty flags
        const isRoomApiJson = pathname.startsWith('/api/rooms')
          && contentType.includes('application/json')
          && statusCode >= 200
          && statusCode < 300;

        if (isRoomApiJson) {
          const chunks = [];
          upstreamRes.on('data', (c) => chunks.push(c));
          upstreamRes.on('end', () => {
            const rawBuf = Buffer.concat(chunks);
            try {
              const parsed = JSON.parse(rawBuf.toString('utf8'));
              if (modeTag === 'remote' && parsed && parsed.ok === true) {
                const roomCode = parsed.roomCode || (parsed.room && parsed.room.roomCode);
                if (roomCode && parsed.state) {
                  const isRemoteSolo = isSoloRoomRecord(parsed.room || { state: parsed.state, memberCount: 1 });
                  if (isRemoteSolo) {
                    mirrorRemoteRoomLocally({
                      roomCode,
                      state: parsed.state,
                      playerToken: parsed.playerToken || req.headers['x-player-token'] || '',
                      clientId: syncMeta.clientId,
                      nickname: desktopState.nickname,
                    });
                  } else {
                    // Multiplayer session: keep only lightweight per-session cache without overwriting solo saves!
                    multiplayerSessionCache.set(String(roomCode).toUpperCase(), {
                      roomCode: String(roomCode).toUpperCase(),
                      cachedAt: new Date().toISOString(),
                      revision: Number(parsed.state.revision || 1),
                    });
                  }
                }
              } else if (modeTag === 'offline-local' && req.method !== 'GET' && req.method !== 'HEAD') {
                const mRoom = pathname.match(/^\/api\/rooms\/([A-Za-z0-9_-]+)/);
                const codeFromBody = parsed && (parsed.roomCode || (parsed.room && parsed.room.roomCode));
                markLocalCampaignDirtyByRoomCode((mRoom && mRoom[1]) || codeFromBody || '');
              }
            } catch {
              // Ignore non-JSON body edge cases
            }

            const outHeaders = {
              ...upstreamRes.headers,
              'content-length': String(rawBuf.length),
              'x-trpg-desktop-mode': modeTag,
            };
            res.writeHead(statusCode, outHeaders);
            res.end(rawBuf);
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

    const isLongLlmRoute = /\/(submit|gm-turn|forge-world|roll|chat|llm-)/.test(pathname);
    upstreamReq.setTimeout(isLongLlmRoute ? 120000 : 30000, () => {
      const timeoutErr = new Error('上游引擎请求超时');
      timeoutErr.code = 'UPSTREAM_TIMEOUT';
      upstreamReq.destroy(timeoutErr);
    });

    upstreamReq.on('error', (err) => {
      if (res.headersSent) {
        res.destroy();
        return;
      }

      // Dynamic Hybrid Continuity: detach seamlessly to Local Engine on genuine network/connect errors
      // (never falsely detach during long cloud LLM turn generation!)
      const isConnectFailure = !isLongLlmRoute || err.code !== 'UPSTREAM_TIMEOUT';
      if (modeTag === 'remote' && bufferedBody !== null && isConnectFailure) {
        transitionToOfflineDetached(err.code || err.message);
        forwardHttpWithContinuity(req, res, localInternalOrigin, pathname, search, 'offline-local', bufferedBody);
        return;
      }

      sendJson(res, 502, {
        ok: false,
        code: modeTag === 'remote' ? 'REMOTE_BACKEND_UNREACHABLE' : 'LOCAL_ENGINE_ERROR',
        mode: modeTag,
        message: `引擎响应异常：${err.message}`,
      });
    });

    if (bufferedBody !== null) {
      if (bufferedBody.length > 0) upstreamReq.write(bufferedBody);
      upstreamReq.end();
    } else {
      req.pipe(upstreamReq);
    }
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
        await handleDesktopControlApi(req, res, pathname, urlObj);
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

    // 3. Route /api/* according to active Dual-Backend + Offline Continuity state
    if (pathname.startsWith('/api/')) {
      if (desktopState.mode === 'remote' && desktopState.remoteUrl) {
        if (desktopState.syncStatus === 'offline-detached') {
          const bodyBuf = await readRawBodyBuffer(req);
          forwardHttpWithContinuity(req, res, localInternalOrigin, pathname, search, 'offline-local', bodyBuf);
          return;
        }

        const remoteEp = normalizeRemoteEndpoint(desktopState.remoteUrl);
        if (remoteEp) {
          const bodyBuf = await readRawBodyBuffer(req);
          forwardHttpWithContinuity(req, res, remoteEp.httpBase, pathname, search, 'remote', bodyBuf);
          return;
        }
      }

      forwardHttpWithContinuity(req, res, localInternalOrigin, pathname, search, 'local', null);
      return;
    }

    // 4. Static UI shell always served from local embedded bundle so UI loads instantly offline & online
    const effectiveModeTag = desktopState.mode === 'remote'
      ? (desktopState.syncStatus === 'offline-detached' ? 'offline-local' : 'remote')
      : 'local';
    forwardHttpWithContinuity(req, res, localInternalOrigin, pathname, search, effectiveModeTag, null);
  });

  gatewayServer.on('connection', (socket) => {
    rawGatewaySockets.add(socket);
    socket.on('close', () => rawGatewaySockets.delete(socket));
  });

  // Transparent RFC 6455 WebSocket Upgrade Tunnel (switches dynamically between remote & offline-local / local!)
  gatewayServer.on('upgrade', (req, clientSocket, head) => {
    let urlObj;
    try {
      urlObj = new URL(req.url || '/ws', 'http://127.0.0.1');
    } catch {
      clientSocket.destroy();
      return;
    }

    const openWsTunnel = (targetHost, targetPort, targetHostHeader, targetPath, isTls, canFallbackToLocal) => {
      const connectOpts = isTls
        ? { host: targetHost, port: targetPort, servername: targetHost }
        : { host: targetHost, port: targetPort };
      const upstreamSocket = isTls ? tls.connect(connectOpts) : net.connect(connectOpts);

      let connected = false;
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
        connected = true;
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

      upstreamSocket.on('error', (err) => {
        activeWsTunnelSockets.delete(upstreamSocket);
        if (!upstreamSocket.destroyed) upstreamSocket.destroy();

        // If remote WebSocket handshake failed to connect, seamlessly attach WS to localEngine!
        if (!connected && canFallbackToLocal && !clientSocket.destroyed) {
          transitionToOfflineDetached(err.code || err.message);
          openWsTunnel(
            '127.0.0.1',
            localEngineInfo.port,
            `127.0.0.1:${localEngineInfo.port}`,
            `${urlObj.pathname}${urlObj.search || ''}`,
            false,
            false,
          );
          return;
        }
        cleanupPair();
      });

      clientSocket.on('error', cleanupPair);
      upstreamSocket.on('close', () => {
        if (connected) cleanupPair();
      });
      clientSocket.on('close', cleanupPair);
    };

    if (desktopState.mode === 'remote' && desktopState.syncStatus === 'online-remote' && desktopState.remoteUrl) {
      const remoteEp = normalizeRemoteEndpoint(desktopState.remoteUrl);
      if (remoteEp) {
        const cleanReqPath = urlObj.pathname.startsWith('/trpg-hub/')
          ? urlObj.pathname.slice('/trpg-hub'.length)
          : urlObj.pathname;
        const targetPath = `${remoteEp.basePath}${cleanReqPath}${urlObj.search || ''}`;
        openWsTunnel(remoteEp.hostname, remoteEp.port, remoteEp.hostHeader, targetPath, remoteEp.isSecure, true);
        return;
      }
    }

    openWsTunnel(
      '127.0.0.1',
      localEngineInfo.port,
      `127.0.0.1:${localEngineInfo.port}`,
      `${urlObj.pathname}${urlObj.search || ''}`,
      false,
      false,
    );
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
          syncStatus: desktopState.syncStatus,
        });
      };
      gatewayServer.once('error', onError);
      gatewayServer.once('listening', onListening);
      gatewayServer.listen(port, host);
    });
  }

  async function close() {
    clearInterval(reconnectTimer);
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
    getState: () => ({
      ...desktopState,
      dirtyOfflineCount: countDirtyOfflineCampaigns(),
    }),
    attemptAutoReconnect,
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
        syncStatus: info.syncStatus,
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
