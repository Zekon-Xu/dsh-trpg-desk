/**
 * DSH TRPG Desk — Standalone Zero-Dependency Mega-Engine Backend, AI GM Runner & Web Console (v2.1.0)
 * Built exclusively on Node.js v20/v22+ core modules (node:http, node:fs, node:path, node:url, node:crypto).
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RoomStore, cleanString, safeCompareStrings, verifyHash } from './store.js';
import { rejectUpgrade, upgradeToWebSocket } from './ws.js';
import {
  LlmConfigStore,
  PROVIDER_PRESETS,
  fetchGatewayModels,
  queryDeepSeekBalance,
} from './llm-client.js';
import { ServerGmRunner } from './gm-runner.js';
import { checkServerUpdate, applyServerUpdate } from './updater.js';
import { SaveVaultStore } from './save-vault.js';
import { verifyDirectorPin, DEFAULT_DIRECTOR_PIN } from './engine-core/director-config.js';
import * as worldPresetsModule from './engine-core/world-presets.js';

export const SERVICE_NAME = 'dsh-trpg-server';
export const SERVICE_VERSION = '2.3.2';
export const SUBPATH_PREFIX = '/trpg-hub';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.join(__dirname, 'public');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

const MAX_JSON_BODY_BYTES = 10 * 1024 * 1024; // 10 MiB

function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, x-player-token, x-admin-pin, x-director-pin, x-view-mode, x-dsh-trpg-action',
  );
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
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

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > MAX_JSON_BODY_BYTES) {
        const err = new Error('请求体过大（上限 10MB）。');
        err.status = 413;
        err.code = 'PAYLOAD_TOO_LARGE';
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
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          const err = new Error('JSON 请求体顶层必须是对象。');
          err.status = 400;
          err.code = 'INVALID_JSON_OBJECT';
          reject(err);
          return;
        }
        resolve(parsed);
      } catch {
        const err = new Error('请求体不是合法的 JSON。');
        err.status = 400;
        err.code = 'INVALID_JSON';
        reject(err);
      }
    });
    req.on('error', (err) => reject(err));
  });
}

function isLanOrLoopbackAddress(rawAddr) {
  if (!rawAddr || typeof rawAddr !== 'string') return false;
  let ip = rawAddr.trim().toLowerCase();
  if (ip.startsWith('::ffff:')) ip = ip.slice(7);
  if (ip === '::1' || ip === 'localhost' || ip.startsWith('127.')) return true;
  if (ip.startsWith('10.') || ip.startsWith('192.168.')) return true;
  if (ip.startsWith('fc') || ip.startsWith('fd') || ip.startsWith('fe80:')) return true;
  const m172 = ip.match(/^172\.(\d+)\./);
  if (m172) {
    const second = Number(m172[1]);
    if (second >= 16 && second <= 31) return true;
  }
  return false;
}

function stripSubpath(pathname) {
  if (pathname === SUBPATH_PREFIX) {
    return { stripped: '/', needsSlashRedirect: true };
  }
  if (pathname.startsWith(`${SUBPATH_PREFIX}/`)) {
    return { stripped: pathname.slice(SUBPATH_PREFIX.length) || '/', needsSlashRedirect: false };
  }
  return { stripped: pathname, needsSlashRedirect: false };
}

function formatTurnBatchPromptForServerGm(batch) {
  const subs = Array.isArray(batch?.submissions) ? batch.submissions : [];
  const lines = subs.map((s, idx) => {
    const who = s.actorName ? `${s.actorName}（玩家：${s.nickname || idx + 1}）` : (s.nickname || `玩家${idx + 1}`);
    const picked = Array.isArray(s.texts) && s.texts.length > 0
      ? s.texts.map((txt, i) => `选项 ${(s.indexes?.[i] ?? i) + 1}「${txt}」`).join('、')
      : '';
    const custom = s.custom ? `自由行动：「${s.custom}」` : '';
    return `- 【${who}】：${[picked, custom].filter(Boolean).join('；') || '待命观察'}`;
  });
  return [
    `【联机小队本拍行动汇总】场景：${[batch?.act, batch?.sceneTitle].filter(Boolean).join(' · ') || '当前场景'}`,
    ...lines,
    '',
    '请作为本房间的 AI 主持人推进剧情：若需要关键行动检定且当前为手动检定模式，调用 trpg_roll 挂起可视化掷骰并定格悬念；否则直接调用 trpg_update(action="scene", ...)（含在场同伴自主行动 partyBeats 与新选项 choices/choiceContexts）推进下一拍！',
  ].join('\n');
}

export function createTrpgServer(options = {}) {
  const port = options.port !== undefined
    ? Number(options.port)
    : Number(process.env.PORT || 19680);
  const host = options.host || process.env.HOST || '0.0.0.0';
  const dataDir = path.resolve(options.dataDir || process.env.DATA_DIR || './data');
  const adminPin = cleanString(
    options.adminPin !== undefined ? options.adminPin : (process.env.ADMIN_PIN || ''),
    128,
  );
  const pingIntervalMs = Number.isInteger(options.pingIntervalMs) && options.pingIntervalMs > 0
    ? options.pingIntervalMs
    : 20_000;
  const disconnectGraceMs = Number.isInteger(options.disconnectGraceMs) && options.disconnectGraceMs >= 0
    ? options.disconnectGraceMs
    : 5_000;

  const startedAtMs = Date.now();
  const store = new RoomStore({ dataDir });
  const vaultStore = new SaveVaultStore(dataDir);
  const llmStore = new LlmConfigStore(dataDir, {
    dshHome: options.dshHome,
    disableDshDiscovery: options.disableDshDiscovery,
  });

  // Track all raw TCP sockets (including upgraded WS sockets) for clean server shutdown
  const rawSockets = new Set();
  // roomCode -> Set<WsConnection>
  const roomSockets = new Map();
  // `${roomCode}:${clientId}` -> Timeout
  const disconnectTimers = new Map();

  function getRoomSocketSet(roomCode, create = false) {
    const key = roomCode.toUpperCase();
    let set = roomSockets.get(key);
    if (!set && create) {
      set = new Set();
      roomSockets.set(key, set);
    }
    return set || null;
  }

  function cancelDisconnectTimer(roomCode, clientId) {
    const key = `${roomCode.toUpperCase()}:${clientId}`;
    const timer = disconnectTimers.get(key);
    if (timer) {
      clearTimeout(timer);
      disconnectTimers.delete(key);
    }
  }

  function cancelAllRoomTimers(roomCode) {
    const prefix = `${roomCode.toUpperCase()}:`;
    for (const [key, timer] of disconnectTimers.entries()) {
      if (key.startsWith(prefix)) {
        clearTimeout(timer);
        disconnectTimers.delete(key);
      }
    }
  }

  function hasActiveSocketForMember(roomCode, clientId) {
    const set = getRoomSocketSet(roomCode, false);
    if (!set) return false;
    for (const ws of set) {
      if (ws.readyState === 1 && ws.meta.isMember && ws.meta.clientId === clientId) {
        return true;
      }
    }
    return false;
  }

  function broadcastToRoom(roomCode, message, excludeWs = null) {
    const set = getRoomSocketSet(roomCode, false);
    if (!set || set.size === 0) return;
    const raw = JSON.stringify(message);
    for (const ws of set) {
      if (ws !== excludeWs && ws.readyState === 1) {
        ws.sendText(raw);
      }
    }
  }

  const gmRunner = new ServerGmRunner({
    store,
    llmStore,
    broadcastToRoom,
  });

  function isServerLlmConfigured(llmOverride = null) {
    const eff = llmStore.getEffectiveConfig(llmOverride || null);
    const isLocalLlm = /^https?:\/\/(?:127\.0\.0\.1|localhost|192\.168\.|10\.|172\.)/i.test(eff.baseUrl || '');
    const preset = PROVIDER_PRESETS.find((p) => p.id === eff.providerPreset);
    const needsKey = preset ? preset.requiresApiKey !== false : true;
    return Boolean(eff.apiKey || !needsKey || isLocalLlm);
  }

  function canServerEngineAutoRun(roomCode, llmOverride = null) {
    const rawRoom = store.getRoomRaw(roomCode);
    if (!rawRoom) return { allowed: false, reason: 'room_not_found' };
    const llmReady = isServerLlmConfigured(llmOverride);
    if (rawRoom.gmMode === 'host-dsh') {
      const hostMember = rawRoom.members.find((m) => m.clientId === rawRoom.hostClientId)
        || rawRoom.members.find((m) => m.role === 'host')
        || null;
      const hostWsOnline = Boolean(hostMember && hasActiveSocketForMember(roomCode, hostMember.clientId));
      if (!hostWsOnline && llmReady) {
        return { allowed: true, reason: 'auto_promoted_offline_host' };
      }
      return { allowed: false, reason: 'host_dsh_mode' };
    }
    if (!llmReady) {
      return { allowed: false, reason: 'llm_not_configured' };
    }
    return { allowed: true, reason: '' };
  }

  function triggerAsyncServerGmIfReady(roomCode, turnBatch, llmOverride = null) {
    if (!turnBatch) return { gmTriggered: false, gmRunning: gmRunner.isRunning(roomCode), gmSkipReason: 'no_batch' };
    if (gmRunner.isRunning(roomCode)) {
      return { gmTriggered: false, gmRunning: true, gmSkipReason: 'already_running' };
    }
    const check = canServerEngineAutoRun(roomCode, llmOverride);
    if (!check.allowed) {
      return { gmTriggered: false, gmRunning: false, gmSkipReason: check.reason };
    }

    const detail = check.reason === 'auto_promoted_offline_host'
      ? '房主 DSH 离线，已自动由云端 AI 主持人接管推演下一回合…'
      : '云端 AI 主持人已接单，正在推演下一回合…';
    store.setRoomGmState(roomCode, {
      gmStatus: 'running',
      gmStatusDetail: detail,
      lastGmError: '',
    });

    const prompt = formatTurnBatchPromptForServerGm(turnBatch);
    gmRunner.runTurn(roomCode, prompt, { llmOverride }).catch(() => {
      // Error already persisted on room.lastGmError, unlocked pendingChoice, and broadcast via gm_status
    });
    return { gmTriggered: true, gmRunning: true, gmSkipReason: check.reason };
  }

  function closeMemberSockets(roomCode, clientId, kickPayload = null) {
    const set = getRoomSocketSet(roomCode, false);
    if (!set) return;
    for (const ws of Array.from(set)) {
      if (ws.meta.clientId === clientId) {
        if (kickPayload && ws.readyState === 1) {
          ws.sendJson(kickPayload);
        }
        set.delete(ws);
        ws.close(1000, 'Member removed');
      }
    }
  }

  function closeAllRoomSockets(roomCode) {
    const set = getRoomSocketSet(roomCode, false);
    if (!set) return;
    for (const ws of Array.from(set)) {
      set.delete(ws);
      ws.close(1000, 'Room closed');
    }
    roomSockets.delete(roomCode.toUpperCase());
  }

  function extractPlayerToken(req, urlObj, body = null) {
    const header = req.headers['x-player-token'];
    if (typeof header === 'string' && header.trim()) return header.trim();
    const queryToken = urlObj.searchParams.get('token');
    if (typeof queryToken === 'string' && queryToken.trim()) return queryToken.trim();
    if (body && typeof body.playerToken === 'string' && body.playerToken.trim()) {
      return body.playerToken.trim();
    }
    return '';
  }

  function extractAdminPin(req, urlObj, body = null) {
    const header = req.headers['x-admin-pin'];
    if (typeof header === 'string' && header.trim()) return header.trim();
    const queryPin = urlObj.searchParams.get('adminPin');
    if (typeof queryPin === 'string' && queryPin.trim()) return queryPin.trim();
    if (body && typeof body.adminPin === 'string' && body.adminPin.trim()) {
      return body.adminPin.trim();
    }
    return '';
  }

  function extractDirectorPin(req, urlObj, body = null) {
    const header = req.headers['x-director-pin'];
    if (typeof header === 'string' && header.trim()) return header.trim();
    const queryPin = urlObj.searchParams.get('directorPin');
    if (typeof queryPin === 'string' && queryPin.trim()) return queryPin.trim();
    if (body && typeof body.directorPin === 'string' && body.directorPin.trim()) {
      return body.directorPin.trim();
    }
    return '';
  }

  function resolveViewContext(req, urlObj, body, room, member) {
    const viewerId = cleanString(
      (member && member.claimedActorId) || urlObj.searchParams.get('viewerId') || (body && body.viewerId) || 'pc',
      60,
    ) || 'pc';
    const requestedMode = cleanString(
      req.headers['x-view-mode'] || urlObj.searchParams.get('view') || (body && body.viewMode) || 'player',
      30,
    ).toLowerCase();
    const wantsDirector = requestedMode === 'director' || requestedMode === 'gm_secrets';
    if (!wantsDirector) {
      return { viewerId, viewMode: 'player', isDirectorAuthed: false };
    }
    const dirPin = extractDirectorPin(req, urlObj, body);
    const pinOk = Boolean(dirPin) && Boolean(room?.state) && verifyDirectorPin(room.state, dirPin).ok;
    const hostOrAdmin = isRoomHost(req, urlObj, body, room) || isAdminAuthorized(req, urlObj, body);
    // Strict Director Mode: requires either valid Director PIN OR legacy `?view=gm_secrets` by room host/admin
    const allowed = pinOk || (requestedMode === 'gm_secrets' && hostOrAdmin) || (isAdminAuthorized(req, urlObj, body) && !dirPin && requestedMode === 'director');
    return {
      viewerId,
      viewMode: allowed ? 'director' : 'player',
      isDirectorAuthed: allowed,
    };
  }

  function isAdminAuthorized(req, urlObj, body = null) {
    if (adminPin) {
      const provided = extractAdminPin(req, urlObj, body);
      return Boolean(provided) && safeCompareStrings(provided, adminPin);
    }
    const remoteAddress = req.socket && req.socket.remoteAddress ? req.socket.remoteAddress : '';
    return isLanOrLoopbackAddress(remoteAddress);
  }

  function isRoomHost(req, urlObj, body, room) {
    const token = extractPlayerToken(req, urlObj, body);
    if (!token) return false;
    const member = store.findMemberByToken(room, token);
    if (!member) return false;
    return member.role === 'host' || member.clientId === room.hostClientId;
  }

  function requireHostOrAdmin(req, urlObj, body, room) {
    if (isRoomHost(req, urlObj, body, room) || isAdminAuthorized(req, urlObj, body)) {
      return;
    }
    const err = new Error('需要房主凭证（x-player-token）或管理员权限（x-admin-pin）。');
    err.status = 403;
    err.code = 'FORBIDDEN';
    throw err;
  }

  function serveStaticAsset(req, res, pathname) {
    let relPath = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
    if (!relPath || relPath.endsWith('/')) relPath = `${relPath}index.html`;

    const fullPath = path.resolve(PUBLIC_DIR, relPath);
    const relFromPublic = path.relative(PUBLIC_DIR, fullPath);
    if (relFromPublic.startsWith('..') || path.isAbsolute(relFromPublic)) {
      sendJson(res, 403, { ok: false, code: 'FORBIDDEN', message: 'Forbidden path.' });
      return;
    }

    if (!fs.existsSync(fullPath) || !fs.statSync(fullPath).isFile()) {
      sendJson(res, 404, { ok: false, code: 'NOT_FOUND', message: 'Resource not found.' });
      return;
    }

    const ext = path.extname(fullPath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const content = fs.readFileSync(fullPath);
    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': 'no-cache',
      'Content-Length': content.length,
    });
    if (req.method === 'HEAD') {
      res.end();
    } else {
      res.end(content);
    }
  }

  async function handleApi(req, res, pathname, urlObj) {
    setCorsHeaders(res);
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    // GET /api/health
    if (req.method === 'GET' && pathname === '/api/health') {
      const stats = store.getStats();
      const pubLlm = llmStore.getPublicConfig();
      sendJson(res, 200, {
        ok: true,
        service: SERVICE_NAME,
        version: SERVICE_VERSION,
        uptimeSec: Math.max(0, Math.floor((Date.now() - startedAtMs) / 1000)),
        roomCount: stats.roomCount,
        onlineCount: stats.onlineCount,
        presetCount: store.listPresets().length,
        adminPinRequired: Boolean(adminPin),
        serverEngineReady: pubLlm.hasApiKey || pubLlm.providerPreset === 'ollama',
        llmModel: pubLlm.model,
        thinkingMode: pubLlm.thinkingMode,
      });
      return;
    }

    // GET /api/update/check (One-Click GitHub Online Self-Update Check — #104)
    if (req.method === 'GET' && pathname === '/api/update/check') {
      const info = await checkServerUpdate(SERVICE_VERSION, {
        repo: options.updateRepo,
        apiBase: options.updateApiBase,
      });
      sendJson(res, 200, info);
      return;
    }

    // POST /api/update/apply (Requires Admin PIN or Director PIN -> Backup + Overlay + Auto Kernel Restart)
    if (req.method === 'POST' && pathname === '/api/update/apply') {
      const body = await readJsonBody(req);
      const dirPin = extractDirectorPin(req, urlObj, body);
      const dirPinValid = Boolean(dirPin) && safeCompareStrings(dirPin, DEFAULT_DIRECTOR_PIN);
      const adminOk = adminPin
        ? isAdminAuthorized(req, urlObj, body)
        : (isAdminAuthorized(req, urlObj, body) || dirPinValid);
      if (!adminOk && !dirPinValid) {
        const err = new Error('执行服务端在线更新需要管理员口令（x-admin-pin）或导演密码（x-director-pin）。');
        err.status = 403;
        err.code = 'FORBIDDEN';
        throw err;
      }
      const applied = await applyServerUpdate({
        currentVersion: SERVICE_VERSION,
        serverDir: options.updateServerDir || __dirname,
        dataDir,
        repo: options.updateRepo,
        apiBase: options.updateApiBase,
        targetUrl: body.tarballUrl || undefined,
        targetVersion: body.targetVersion || undefined,
        expectedSha256: body.expectedSha256 || undefined,
        dryRunRestart: Boolean(options.dryRunRestart || body.dryRunRestart),
        onRestart: options.onRestart,
      });
      sendJson(res, 200, applied);
      return;
    }

    // GET /api/presets — 28 Built-in Standard Campaigns + Engine Metadata
    if (req.method === 'GET' && pathname === '/api/presets') {
      const meta = store.getEngineMetadata();
      sendJson(res, 200, {
        ok: true,
        defaultPresetId: meta.defaultPresetId,
        presets: meta.presets,
        meta,
      });
      return;
    }

    // GET /api/traits — Search 4,010+ Special Character Initial Traits
    if (req.method === 'GET' && pathname === '/api/traits') {
      const query = cleanString(urlObj.searchParams.get('q') || urlObj.searchParams.get('query') || '', 80);
      const category = cleanString(urlObj.searchParams.get('category') || '', 40) || undefined;
      const rarity = cleanString(urlObj.searchParams.get('rarity') || '', 40) || undefined;
      const curatedOnly = urlObj.searchParams.get('curatedOnly') === '1' || urlObj.searchParams.get('curatedOnly') === 'true';
      const limit = Math.max(1, Math.min(100, Number(urlObj.searchParams.get('limit')) || 30));
      const offset = Math.max(0, Number(urlObj.searchParams.get('offset')) || 0);
      const result = store.searchTraitsCatalog({ query, category, rarity, curatedOnly, limit, offset });
      sendJson(res, 200, result);
      return;
    }

    // GET /api/llm-config (Includes native DSH `cordis.patch.yml` auto-discovered models; API key ALWAYS masked)
    if (req.method === 'GET' && pathname === '/api/llm-config') {
      const payload = llmStore.getFullModalPayload();
      sendJson(res, 200, {
        ok: true,
        ...payload,
      });
      return;
    }

    // POST /api/llm-config
    if (req.method === 'POST' && pathname === '/api/llm-config') {
      const body = await readJsonBody(req);
      if (adminPin && !isAdminAuthorized(req, urlObj, body)) {
        const err = new Error('修改服务端全局模型配置需要管理员口令（x-admin-pin）。');
        err.status = 403;
        err.code = 'FORBIDDEN';
        throw err;
      }
      llmStore.updateConfig(body);
      const payload = llmStore.getFullModalPayload();
      sendJson(res, 200, {
        ok: true,
        ...payload,
      });
      return;
    }

    // GET /api/llm-config/export (Export unified `dsh-trpg-config-v1` JSON — requires Admin/LAN or Director PIN)
    if (req.method === 'GET' && pathname === '/api/llm-config/export') {
      const dirPin = extractDirectorPin(req, urlObj);
      const dirPinOk = Boolean(dirPin) && safeCompareStrings(dirPin, DEFAULT_DIRECTOR_PIN);
      if (!isAdminAuthorized(req, urlObj) && !dirPinOk) {
        const err = new Error('导出含密钥配置需要管理员口令（x-admin-pin）、导演密码或局域网直连。');
        err.status = 403;
        err.code = 'FORBIDDEN';
        throw err;
      }
      const redactKeys = urlObj.searchParams.get('redactKeys') === '1';
      const exported = llmStore.exportPortableConfig({
        redactKeys,
        serverUrls: {
          activeUrl: `http://${req.headers.host || '127.0.0.1:19680'}`,
        },
      });
      sendJson(res, 200, exported, {
        'Content-Disposition': 'attachment; filename="trpg-config-v1.json"',
      });
      return;
    }

    // POST /api/llm-config/import (One-click import `dsh-trpg-config-v1` JSON, flat JSON, or `cordis.patch.yml`)
    if (req.method === 'POST' && pathname === '/api/llm-config/import') {
      const body = await readJsonBody(req);
      const dirPin = extractDirectorPin(req, urlObj, body);
      const dirPinOk = Boolean(dirPin) && safeCompareStrings(dirPin, DEFAULT_DIRECTOR_PIN);
      if (adminPin && !isAdminAuthorized(req, urlObj, body) && !dirPinOk) {
        const err = new Error('导入模型配置需要管理员口令（x-admin-pin）或导演密码。');
        err.status = 403;
        err.code = 'FORBIDDEN';
        throw err;
      }
      const imported = llmStore.importPortableConfig(body);
      sendJson(res, 200, {
        ok: true,
        imported,
        ...llmStore.getFullModalPayload(),
      });
      return;
    }

    // POST /api/llm-import-yaml (Import pasted cordis.patch.yml into server model catalog)
    if (req.method === 'POST' && pathname === '/api/llm-import-yaml') {
      const body = await readJsonBody(req);
      if (adminPin && !isAdminAuthorized(req, urlObj, body)) {
        const err = new Error('导入 cordis.patch.yml 模型配置需要管理员口令（x-admin-pin）。');
        err.status = 403;
        err.code = 'FORBIDDEN';
        throw err;
      }
      const yamlText = typeof body.yaml === 'string' ? body.yaml : (typeof body.content === 'string' ? body.content : '');
      const imported = llmStore.importCordisYaml(yamlText, {
        applyDefaultModel: body.applyDefaultModel !== false,
      });
      sendJson(res, 200, {
        ok: true,
        imported,
        ...llmStore.getFullModalPayload(),
      });
      return;
    }

    // POST /api/llm-fetch-models (Probe `<baseUrl>/models` live catalog)
    if (req.method === 'POST' && pathname === '/api/llm-fetch-models') {
      const body = await readJsonBody(req);
      const eff = llmStore.getEffectiveConfig(body);
      const fetched = await fetchGatewayModels(eff);
      sendJson(res, 200, fetched);
      return;
    }

    // POST /api/sync/handshake (Dynamic Hybrid Frontend/Backend Continuity — SOLO cross-device + Auto-Copy to Vault!)
    if (req.method === 'POST' && pathname === '/api/sync/handshake') {
      const body = await readJsonBody(req);
      const synced = store.syncHandshake(body, { vaultStore });
      for (const item of synced.results) {
        if (item.roomCode && item.action !== 'skipped_multiplayer_session') {
          try {
            const rawRoom = store.getRoomRaw(item.roomCode);
            if (rawRoom && rawRoom.state) {
              const autoSlot = vaultStore.autoSnapshotIfNew({
                state: rawRoom.state,
                campaignId: item.campaignId,
                sourceDevice: body.deviceKind || 'client',
              });
              if (autoSlot) item.vaultSlotId = autoSlot.slotId;
            }
          } catch { /* non-fatal vault copy error */ }
        }
        if (item.shouldBroadcast) {
          broadcastToRoom(item.roomCode, {
            type: 'state_updated',
            room: item.room,
            state: item.state,
            source: 'sync-resync',
          });
          broadcastToRoom(item.roomCode, {
            type: 'room_updated',
            room: item.room,
          });
        }
        delete item.shouldBroadcast;
      }
      if (Array.isArray(synced.pulledCampaigns)) {
        for (const p of synced.pulledCampaigns) delete p.shouldBroadcast;
      }
      synced.vaultSlots = vaultStore.listSlots();
      synced.rooms = store.listRooms();
      sendJson(res, 200, synced);
      return;
    }

    // =========================================================================
    // Cloud Save Vault & Parallel-Timeline Branching (`/api/vault/*` — #112)
    // =========================================================================

    // GET /api/vault
    if (req.method === 'GET' && pathname === '/api/vault') {
      const campaignId = cleanString(urlObj.searchParams.get('campaignId') || '', 100);
      const slotKind = cleanString(urlObj.searchParams.get('slotKind') || '', 40);
      sendJson(res, 200, {
        ok: true,
        slots: vaultStore.listSlots({ campaignId, slotKind }),
      });
      return;
    }

    // POST /api/vault/save
    if (req.method === 'POST' && pathname === '/api/vault/save') {
      const body = await readJsonBody(req);
      let stateToSave = body.state;
      if (!stateToSave && body.roomCode) {
        const srcRoom = store.requireRoom(body.roomCode);
        stateToSave = srcRoom.state;
      }
      const saved = vaultStore.saveSlot({
        ...body,
        state: stateToSave,
      });
      sendJson(res, 201, saved);
      return;
    }

    // POST /api/vault/:slotId/load-room
    const vaultLoadMatch = pathname.match(/^\/api\/vault\/([A-Za-z0-9_-]{4,100})\/load-room$/);
    if (vaultLoadMatch && req.method === 'POST') {
      const slotId = vaultLoadMatch[1];
      const body = await readJsonBody(req);
      const { slot, state } = vaultStore.getSlot(slotId);
      const created = store.createRoom({
        nickname: cleanString(body.nickname, 40) || '存档旅人',
        clientId: cleanString(body.clientId, 80) || undefined,
        pin: body.pin || '',
        turnMode: body.turnMode || 'all-ready',
        gmMode: body.gmMode || 'server-engine',
        originCampaignId: slot.campaignId,
        title: body.title || slot.title,
        state,
      });
      sendJson(res, 201, {
        ok: true,
        slot,
        ...created,
      });
      return;
    }

    // GET / DELETE /api/vault/:slotId
    const vaultItemMatch = pathname.match(/^\/api\/vault\/([A-Za-z0-9_-]{4,100})$/);
    if (vaultItemMatch) {
      const slotId = vaultItemMatch[1];
      if (req.method === 'GET') {
        const data = vaultStore.getSlot(slotId);
        sendJson(res, 200, { ok: true, slot: data.slot, state: data.state });
        return;
      }
      if (req.method === 'DELETE') {
        if (adminPin && !isAdminAuthorized(req, urlObj)) {
          const err = new Error('删除云端存档槽位需要管理员口令（x-admin-pin）。');
          err.status = 403;
          err.code = 'FORBIDDEN';
          throw err;
        }
        const del = vaultStore.deleteSlot(slotId);
        sendJson(res, 200, del);
        return;
      }
    }

    // GET or POST /api/llm-balance (DeepSeek Official /user/balance query)
    if ((req.method === 'GET' || req.method === 'POST') && pathname === '/api/llm-balance') {
      const body = req.method === 'POST' ? await readJsonBody(req) : {};
      const eff = llmStore.getEffectiveConfig(body);
      const balance = await queryDeepSeekBalance(eff);
      sendJson(res, 200, balance);
      return;
    }

    // GET /api/rooms
    if (req.method === 'GET' && pathname === '/api/rooms') {
      sendJson(res, 200, {
        ok: true,
        rooms: store.listRooms(),
      });
      return;
    }

    // POST /api/rooms
    if (req.method === 'POST' && pathname === '/api/rooms') {
      const body = await readJsonBody(req);
      const created = store.createRoom(body);
      sendJson(res, 201, {
        ok: true,
        roomCode: created.roomCode,
        playerToken: created.playerToken,
        clientId: created.clientId,
        role: created.role,
        member: created.member,
        room: created.room,
        state: created.state,
      });
      return;
    }

    // POST /api/rooms/import
    if (req.method === 'POST' && pathname === '/api/rooms/import') {
      const body = await readJsonBody(req);
      const targetCode = cleanString(body.targetRoomCode || body.roomCode || '', 12).toUpperCase();
      const existingRoom = targetCode ? store.getRoomRaw(targetCode) : null;
      if (existingRoom) {
        requireHostOrAdmin(req, urlObj, body, existingRoom);
      } else if (adminPin && !body.nickname && !isAdminAuthorized(req, urlObj, body)) {
        const err = new Error('需要管理员口令（x-admin-pin）或提供房主昵称创建新房间。');
        err.status = 403;
        err.code = 'FORBIDDEN';
        throw err;
      }

      const imported = store.importSave(body);
      if (imported.mode === 'updated') {
        broadcastToRoom(imported.roomCode, {
          type: 'state_updated',
          room: imported.room,
          state: imported.state,
          source: 'import',
        });
        broadcastToRoom(imported.roomCode, {
          type: 'room_updated',
          room: imported.room,
        });
        sendJson(res, 200, { ok: true, ...imported });
      } else {
        sendJson(res, 201, { ok: true, ...imported });
      }
      return;
    }

    // Match /api/rooms/:code, /api/rooms/:code/:subaction, or /api/rooms/:code/backups/restore
    const restoreMatch = pathname.match(/^\/api\/rooms\/([A-Za-z0-9_-]{3,16})\/backups\/restore$/);
    if (restoreMatch && req.method === 'POST') {
      const roomCode = restoreMatch[1].toUpperCase();
      const body = await readJsonBody(req);
      const room = store.requireRoom(roomCode);
      requireHostOrAdmin(req, urlObj, body, room);
      const restored = store.restoreBackup(roomCode, body.snapshotId || body.fileName || body.backupFile || '');
      broadcastToRoom(roomCode, {
        type: 'state_updated',
        room: restored.room,
        state: restored.state,
        source: 'backup-restore',
      });
      broadcastToRoom(roomCode, {
        type: 'room_updated',
        room: restored.room,
      });
      sendJson(res, 200, restored);
      return;
    }

    const roomMatch = pathname.match(/^\/api\/rooms\/([A-Za-z0-9_-]{3,16})(?:\/([a-z-]+))?$/);
    if (roomMatch) {
      const roomCode = roomMatch[1].toUpperCase();
      const subaction = roomMatch[2] || '';

      // GET /api/rooms/:code (Fog-of-War masked by default!)
      if (req.method === 'GET' && !subaction) {
        const room = store.requireRoom(roomCode);
        const token = extractPlayerToken(req, urlObj);
        const member = token ? store.findMemberByToken(room, token) : null;
        const queryPin = urlObj.searchParams.get('pin') || '';
        const allowed =
          !room.pinHash
          || Boolean(member)
          || isAdminAuthorized(req, urlObj)
          || (Boolean(queryPin) && verifyHash(queryPin, room.pinHash));
        if (!allowed) {
          const err = new Error('该房间已设口令，请先加入房间或提供凭证。');
          err.status = 403;
          err.code = 'PIN_REQUIRED';
          throw err;
        }
        const viewCtx = resolveViewContext(req, urlObj, null, room, member);
        const pubRoom = store.toPublicRoom(room);
        const liveRunning = gmRunner.isRunning(roomCode) || pubRoom.gmRunning;
        pubRoom.gmRunning = liveRunning;
        if (liveRunning) pubRoom.gmStatus = 'running';
        sendJson(res, 200, {
          ok: true,
          viewMode: viewCtx.viewMode,
          viewerId: viewCtx.viewerId,
          room: pubRoom,
          state: store.getMaskedState(room, viewCtx),
          pendingDispatch: room.lastTurnBatch || null,
          gmRunning: liveRunning,
          gmStatus: pubRoom.gmStatus,
          lastGmError: pubRoom.lastGmError || '',
          lastGmAt: pubRoom.lastGmAt || null,
        });
        return;
      }

      // POST /api/rooms/:code/director-auth (Verify or Change Director Mode PIN)
      if (req.method === 'POST' && subaction === 'director-auth') {
        const body = await readJsonBody(req);
        const resAuth = store.handleDirectorAuth(roomCode, body);
        sendJson(res, 200, resAuth);
        return;
      }

      // GET|POST /api/rooms/:code/npcs (Living World NPC & Non-Main-Plot Side-Quest Board)
      if ((req.method === 'GET' || req.method === 'POST') && subaction === 'npcs') {
        const room = store.requireRoom(roomCode);
        const body = req.method === 'POST' ? await readJsonBody(req) : {};
        const token = extractPlayerToken(req, urlObj, body);
        const member = token ? store.findMemberByToken(room, token) : null;
        const hostOrAdmin = isRoomHost(req, urlObj, body, room) || isAdminAuthorized(req, urlObj, body);
        const viewCtx = resolveViewContext(req, urlObj, body, room, member);
        if (req.method === 'GET') {
          if (room.pinHash && !member && !hostOrAdmin) {
            const err = new Error('查看 NPC 看板需要成员凭证或管理员口令。');
            err.status = 403;
            err.code = 'FORBIDDEN';
            throw err;
          }
          sendJson(res, 200, store.getNpcBoard(roomCode, viewCtx));
          return;
        }
        if (!member && !hostOrAdmin && !viewCtx.isDirectorAuthed) {
          const err = new Error('与 NPC 互动需要成员凭证或导演权限。');
          err.status = 401;
          err.code = 'UNAUTHORIZED';
          throw err;
        }
        const acted = store.executeNpcAction(roomCode, {
          member,
          isHostOrAdmin: hostOrAdmin || viewCtx.isDirectorAuthed,
          viewerId: viewCtx.viewerId,
          viewMode: viewCtx.viewMode,
        }, body);
        broadcastToRoom(roomCode, {
          type: 'state_updated',
          room: acted.room,
          state: acted.state,
          source: 'npc-action',
        });
        sendJson(res, 200, acted);
        return;
      }

      // POST /api/rooms/:code/perceived (Update Viewer's Perceived Sheet Ledger)
      if (req.method === 'POST' && subaction === 'perceived') {
        const body = await readJsonBody(req);
        const room = store.requireRoom(roomCode);
        const dirPin = extractDirectorPin(req, urlObj, body);
        const canEdit = isRoomHost(req, urlObj, body, room)
          || isAdminAuthorized(req, urlObj, body)
          || (Boolean(dirPin) && verifyDirectorPin(room.state, dirPin).ok);
        if (!canEdit) {
          const err = new Error('修改认知档案需要房主、导演或管理员权限。');
          err.status = 403;
          err.code = 'FORBIDDEN';
          throw err;
        }
        const acted = store.executePlayerAction(roomCode, { isHostOrAdmin: true, viewMode: 'director' }, {
          action: 'update-perceived',
          ...body,
        });
        broadcastToRoom(roomCode, { type: 'state_updated', room: acted.room, state: acted.state, source: 'perceived' });
        sendJson(res, 200, acted);
        return;
      }

      // POST /api/rooms/:code/trait-draft (Mid-Game 3-Choice Trait Awakening Drafts)
      if (req.method === 'POST' && subaction === 'trait-draft') {
        const body = await readJsonBody(req);
        const room = store.requireRoom(roomCode);
        const token = extractPlayerToken(req, urlObj, body);
        const member = token ? store.findMemberByToken(room, token) : null;
        const hostOrAdmin = isRoomHost(req, urlObj, body, room) || isAdminAuthorized(req, urlObj, body);
        const viewCtx = resolveViewContext(req, urlObj, body, room, member);
        if (!member && !hostOrAdmin && !viewCtx.isDirectorAuthed) {
          const err = new Error('进行词条觉醒抽卡需要成员凭证或导演权限。');
          err.status = 401;
          err.code = 'UNAUTHORIZED';
          throw err;
        }
        const sub = cleanString(body.action || body.subAction || 'draw', 30).toLowerCase();
        const mappedAct = sub === 'claim' ? 'trait-draft-claim' : (sub === 'reroll' ? 'trait-draft-reroll' : 'trait-draft-draw');
        const acted = store.executePlayerAction(roomCode, {
          member,
          isHostOrAdmin: hostOrAdmin || viewCtx.isDirectorAuthed,
          viewerId: viewCtx.viewerId,
          viewMode: viewCtx.viewMode,
        }, { ...body, action: mappedAct });
        broadcastToRoom(roomCode, { type: 'state_updated', room: acted.room, state: acted.state, source: mappedAct });
        sendJson(res, 200, acted);
        return;
      }

      // GET|POST /api/rooms/:code/away-digest (Multiplayer Away Digest & Conservative AI Autopilot)
      if ((req.method === 'GET' || req.method === 'POST') && subaction === 'away-digest') {
        const room = store.requireRoom(roomCode);
        const body = req.method === 'POST' ? await readJsonBody(req) : { action: 'peek' };
        const token = extractPlayerToken(req, urlObj, body);
        const member = token ? store.findMemberByToken(room, token) : null;
        if (!member && !isAdminAuthorized(req, urlObj, body)) {
          const err = new Error('查看或切换托管摘要需要成员凭证。');
          err.status = 401;
          err.code = 'UNAUTHORIZED';
          throw err;
        }
        const out = store.handleAwayDigest(roomCode, { member }, body);
        sendJson(res, 200, out);
        return;
      }

      // DELETE /api/rooms/:code
      if (req.method === 'DELETE' && !subaction) {
        const room = store.requireRoom(roomCode);
        requireHostOrAdmin(req, urlObj, null, room);
        broadcastToRoom(room.roomCode, {
          type: 'room_closed',
          roomCode: room.roomCode,
        });
        cancelAllRoomTimers(room.roomCode);
        closeAllRoomSockets(room.roomCode);
        const deleted = store.deleteRoom(room.roomCode);
        sendJson(res, 200, { ok: true, ...deleted });
        return;
      }

      // POST /api/rooms/:code/join
      if (req.method === 'POST' && subaction === 'join') {
        const body = await readJsonBody(req);
        const fallbackToken = extractPlayerToken(req, urlObj, body);
        const joined = store.joinRoom(roomCode, {
          ...body,
          playerToken: body.playerToken || fallbackToken || undefined,
        });
        cancelDisconnectTimer(joined.roomCode, joined.member.clientId);
        broadcastToRoom(joined.roomCode, {
          type: 'room_updated',
          room: joined.room,
        });
        sendJson(res, 200, { ok: true, ...joined });
        return;
      }

      // POST /api/rooms/:code/leave
      if (req.method === 'POST' && subaction === 'leave') {
        const body = await readJsonBody(req);
        const token = extractPlayerToken(req, urlObj, body);
        const left = store.leaveRoom(roomCode, token, body);
        cancelDisconnectTimer(roomCode, left.leftClientId);
        closeMemberSockets(roomCode, left.leftClientId);
        broadcastToRoom(roomCode, {
          type: 'room_updated',
          room: left.room,
        });
        sendJson(res, 200, { ok: true, room: left.room });
        return;
      }

      // POST /api/rooms/:code/claim
      if (req.method === 'POST' && subaction === 'claim') {
        const body = await readJsonBody(req);
        const token = extractPlayerToken(req, urlObj, body);
        const claimed = store.claimCharacter(roomCode, token, body);
        if (claimed.stateModified) {
          broadcastToRoom(roomCode, {
            type: 'state_updated',
            room: claimed.room,
            state: claimed.state,
            source: 'claim',
          });
        }
        broadcastToRoom(roomCode, {
          type: 'room_updated',
          room: claimed.room,
        });
        sendJson(res, 200, {
          ok: true,
          claimedActorId: claimed.claimedActorId,
          room: claimed.room,
          state: claimed.state,
        });
        return;
      }

      // POST /api/rooms/:code/submit
      if (req.method === 'POST' && subaction === 'submit') {
        const body = await readJsonBody(req);
        const token = extractPlayerToken(req, urlObj, body);
        const submitted = store.submitAction(roomCode, token, body);
        let gmMeta = { gmTriggered: false, gmRunning: gmRunner.isRunning(roomCode), gmSkipReason: '' };
        let latestRoom = submitted.room;
        let latestState = submitted.state;
        let gmResult = null;
        if (submitted.dispatched) {
          broadcastToRoom(roomCode, {
            type: 'turn_dispatched',
            room: submitted.room,
            state: submitted.state,
            turnBatch: submitted.turnBatch,
          });
          if (body.waitForGm === true) {
            const check = canServerEngineAutoRun(roomCode, body.llmOverride || null);
            if (check.allowed && !gmRunner.isRunning(roomCode)) {
              const prompt = formatTurnBatchPromptForServerGm(submitted.turnBatch);
              gmResult = await gmRunner.runTurn(roomCode, prompt, { llmOverride: body.llmOverride || null });
              latestRoom = gmResult.room;
              latestState = gmResult.state;
              gmMeta = { gmTriggered: true, gmRunning: false, gmSkipReason: '' };
            } else {
              gmMeta = { gmTriggered: false, gmRunning: gmRunner.isRunning(roomCode), gmSkipReason: check.reason || 'already_running' };
            }
          } else {
            gmMeta = triggerAsyncServerGmIfReady(roomCode, submitted.turnBatch, body.llmOverride || null);
            const rawAfter = store.getRoomRaw(roomCode);
            if (rawAfter) {
              latestRoom = store.toPublicRoom(rawAfter);
              latestRoom.gmRunning = gmMeta.gmRunning || latestRoom.gmRunning;
            }
          }
        } else {
          broadcastToRoom(roomCode, {
            type: 'submission_updated',
            room: submitted.room,
          });
        }
        sendJson(res, 200, {
          ok: true,
          dispatched: submitted.dispatched,
          turnBatch: submitted.turnBatch || null,
          gmTriggered: gmMeta.gmTriggered,
          gmRunning: gmMeta.gmRunning,
          gmSkipReason: gmMeta.gmSkipReason || '',
          gmResult,
          room: latestRoom,
          state: latestState,
        });
        return;
      }

      // POST /api/rooms/:code/roll (Inline Visual Manual Roll + Ability Card + Companion Assist + Fate Reroll)
      if (req.method === 'POST' && subaction === 'roll') {
        const body = await readJsonBody(req);
        const token = extractPlayerToken(req, urlObj, body);
        const rolled = store.rollManualAction(roomCode, token, body);
        broadcastToRoom(roomCode, {
          type: 'state_updated',
          room: rolled.room,
          state: rolled.state,
          source: 'player-roll',
          rollResult: rolled.rollResult,
        });
        if (rolled.dispatched && rolled.turnBatch) {
          broadcastToRoom(roomCode, {
            type: 'turn_dispatched',
            room: rolled.room,
            state: rolled.state,
            turnBatch: rolled.turnBatch,
          });
          triggerAsyncServerGmIfReady(roomCode, rolled.turnBatch, body.llmOverride || null);
        } else {
          broadcastToRoom(roomCode, {
            type: 'room_updated',
            room: rolled.room,
          });
        }
        sendJson(res, 200, rolled);
        return;
      }

      // POST /api/rooms/:code/player-action & /api/rooms/:code/director
      if (req.method === 'POST' && (subaction === 'player-action' || subaction === 'director')) {
        const body = await readJsonBody(req);
        const room = store.requireRoom(roomCode);
        const token = extractPlayerToken(req, urlObj, body);
        const member = token ? store.findMemberByToken(room, token) : null;
        const hostOrAdmin = isRoomHost(req, urlObj, body, room) || isAdminAuthorized(req, urlObj, body);
        if (!member && !hostOrAdmin) {
          const err = new Error('执行房间操作需要成员凭证（x-player-token）或管理员权限。');
          err.status = 401;
          err.code = 'UNAUTHORIZED';
          throw err;
        }
        const viewCtx = resolveViewContext(req, urlObj, body, room, member);
        const effectiveBody = subaction === 'director' && !body.action
          ? { ...body, action: 'director-update' }
          : body;
        const acted = store.executePlayerAction(roomCode, {
          member,
          isHostOrAdmin: hostOrAdmin || viewCtx.isDirectorAuthed,
          viewerId: viewCtx.viewerId,
          viewMode: viewCtx.viewMode,
        }, effectiveBody);
        broadcastToRoom(roomCode, {
          type: 'state_updated',
          room: acted.room,
          state: acted.state,
          source: `action:${acted.action}`,
        });
        broadcastToRoom(roomCode, {
          type: 'room_updated',
          room: acted.room,
        });
        sendJson(res, 200, acted);
        return;
      }

      // POST /api/rooms/:code/gm-turn (Direct Server-Engine AI GM Turn execution)
      if (req.method === 'POST' && subaction === 'gm-turn') {
        const body = await readJsonBody(req);
        const room = store.requireRoom(roomCode);
        const token = extractPlayerToken(req, urlObj, body);
        const member = token ? store.findMemberByToken(room, token) : null;
        if (!member && !isAdminAuthorized(req, urlObj, body)) {
          const err = new Error('唤醒 AI 主持人需要房间成员凭证或管理员权限。');
          err.status = 401;
          err.code = 'UNAUTHORIZED';
          throw err;
        }
        const prompt = cleanString(body.prompt, 8000)
          || (room.lastTurnBatch ? formatTurnBatchPromptForServerGm(room.lastTurnBatch) : '请开启或继续推进下一幕跑团场景。');
        const gmRes = await gmRunner.runTurn(roomCode, prompt, {
          llmOverride: body.llmOverride || null,
        });
        sendJson(res, 200, gmRes);
        return;
      }

      // POST /api/rooms/:code/forge-world (`+` AI Dynamic Custom Worldview Forging)
      if (req.method === 'POST' && subaction === 'forge-world') {
        const body = await readJsonBody(req);
        const room = store.requireRoom(roomCode);
        requireHostOrAdmin(req, urlObj, body, room);

        if (body.worldFramework && typeof body.worldFramework === 'object') {
          const applied = store.executePlayerAction(
            roomCode,
            { isHostOrAdmin: true },
            { action: 'forge-framework', worldFramework: body.worldFramework },
          );
          broadcastToRoom(roomCode, {
            type: 'state_updated',
            room: applied.room,
            state: applied.state,
            source: 'forge-world',
          });
          sendJson(res, 200, applied);
          return;
        }

        const forgePrompt = typeof worldPresetsModule.buildAiWorldForgePrompt === 'function'
          ? worldPresetsModule.buildAiWorldForgePrompt(body)
          : [
              `【跑团台 · AI 自适应锻造全新剧本世界】`,
              `剧本名称：${cleanString(body.title, 80) || room.title || '新世界'}`,
              `题材与核心脑洞：${cleanString(body.idea || body.premise, 3000) || '自由奇幻冒险'}`,
              `主角设定：${cleanString(body.protagonist, 500) || '由 AI 塑造并引导'}`,
              `请立即调用 trpg_update(action="forge_world", worldFramework={...}) 为该世界量身定制专属属性、专属资源条、专属货币与商城货架、专属技能树、2~3 名带迷雾底牌的鲜活同伴以及 6 大结局骨架，随后调用 trpg_update(action="scene", ...) 呈现第一幕剧场分镜与选项！`,
            ].join('\n');

        const forged = await gmRunner.runTurn(roomCode, forgePrompt, {
          llmOverride: body.llmOverride || null,
        });
        sendJson(res, 200, forged);
        return;
      }

      // POST /api/rooms/:code/settle
      if (req.method === 'POST' && subaction === 'settle') {
        const body = await readJsonBody(req);
        const room = store.requireRoom(roomCode);
        requireHostOrAdmin(req, urlObj, body, room);
        const settled = store.forceSettle(roomCode);
        broadcastToRoom(roomCode, {
          type: 'turn_dispatched',
          room: settled.room,
          state: settled.state,
          turnBatch: settled.turnBatch,
        });
        triggerAsyncServerGmIfReady(roomCode, settled.turnBatch, body.llmOverride || null);
        sendJson(res, 200, {
          ok: true,
          dispatched: true,
          turnBatch: settled.turnBatch,
          room: settled.room,
          state: settled.state,
        });
        return;
      }

      // POST /api/rooms/:code/mode (supports `turnMode` and `gmMode`)
      if (req.method === 'POST' && subaction === 'mode') {
        const body = await readJsonBody(req);
        const room = store.requireRoom(roomCode);
        requireHostOrAdmin(req, urlObj, body, room);
        const updated = store.setRoomModes(roomCode, body);
        broadcastToRoom(roomCode, {
          type: 'room_updated',
          room: updated.room,
        });
        sendJson(res, 200, {
          ok: true,
          turnMode: updated.turnMode,
          gmMode: updated.gmMode,
          room: updated.room,
        });
        return;
      }

      // POST /api/rooms/:code/state
      if (req.method === 'POST' && subaction === 'state') {
        const body = await readJsonBody(req);
        const room = store.requireRoom(roomCode);
        requireHostOrAdmin(req, urlObj, body, room);
        const updated = store.updateAuthoritativeState(roomCode, body.state, body.source || '');
        broadcastToRoom(roomCode, {
          type: 'state_updated',
          room: updated.room,
          state: updated.state,
          source: body.source || 'host',
        });
        broadcastToRoom(roomCode, {
          type: 'room_updated',
          room: updated.room,
        });
        sendJson(res, 200, {
          ok: true,
          revision: updated.state.revision,
          resetRound: updated.resetRound,
          room: updated.room,
          state: updated.state,
        });
        return;
      }

      // POST /api/rooms/:code/transfer-host
      if (req.method === 'POST' && subaction === 'transfer-host') {
        const body = await readJsonBody(req);
        const room = store.requireRoom(roomCode);
        const token = extractPlayerToken(req, urlObj, body);
        const caller = token ? store.findMemberByToken(room, token) : null;
        const currentHost = room.members.find((m) => m.clientId === room.hostClientId)
          || room.members.find((m) => m.role === 'host')
          || null;
        const hostIsOffline = !currentHost || currentHost.online === false;
        const canTransfer =
          isAdminAuthorized(req, urlObj, body)
          || (caller && (caller.role === 'host' || caller.clientId === room.hostClientId))
          || (caller && hostIsOffline);
        if (!canTransfer) {
          const err = new Error('只有当前房主、管理员，或当房主离线时的房间成员可以接管/移交房主。');
          err.status = 403;
          err.code = 'FORBIDDEN';
          throw err;
        }
        const transferred = store.transferHost(roomCode, body.targetClientId);
        broadcastToRoom(roomCode, {
          type: 'room_updated',
          room: transferred.room,
        });
        sendJson(res, 200, {
          ok: true,
          hostClientId: transferred.hostClientId,
          room: transferred.room,
        });
        return;
      }

      // POST /api/rooms/:code/kick
      if (req.method === 'POST' && subaction === 'kick') {
        const body = await readJsonBody(req);
        const room = store.requireRoom(roomCode);
        requireHostOrAdmin(req, urlObj, body, room);
        const kicked = store.kickMember(roomCode, body.targetClientId);
        cancelDisconnectTimer(roomCode, kicked.kickedClientId);
        closeMemberSockets(roomCode, kicked.kickedClientId, {
          type: 'kicked',
          roomCode: room.roomCode,
        });
        broadcastToRoom(roomCode, {
          type: 'room_updated',
          room: kicked.room,
        });
        sendJson(res, 200, {
          ok: true,
          kickedClientId: kicked.kickedClientId,
          room: kicked.room,
        });
        return;
      }

      // GET /api/rooms/:code/export
      if (req.method === 'GET' && subaction === 'export') {
        const room = store.requireRoom(roomCode);
        const token = extractPlayerToken(req, urlObj);
        const member = token ? store.findMemberByToken(room, token) : null;
        const queryPin = urlObj.searchParams.get('pin') || '';
        const hostOrAdmin = isRoomHost(req, urlObj, null, room) || isAdminAuthorized(req, urlObj);
        const allowed =
          !room.pinHash
          || Boolean(member)
          || hostOrAdmin
          || (Boolean(queryPin) && verifyHash(queryPin, room.pinHash));
        if (!allowed) {
          const err = new Error('导出该房间存档需要房主/成员凭证或管理员口令。');
          err.status = 403;
          err.code = 'FORBIDDEN';
          throw err;
        }
        const bundle = store.exportRoomBundle(roomCode, { includeSecrets: hostOrAdmin });
        sendJson(res, 200, bundle, {
          'Content-Disposition': `attachment; filename="trpg-room-${room.roomCode}.json"`,
        });
        return;
      }

      // POST /api/rooms/:code/backup
      if (req.method === 'POST' && subaction === 'backup') {
        const body = await readJsonBody(req);
        const room = store.requireRoom(roomCode);
        requireHostOrAdmin(req, urlObj, body, room);
        const backup = store.createBackup(roomCode, body.note || '');
        sendJson(res, 201, {
          ok: true,
          backup,
        });
        return;
      }

      // POST /api/rooms/:code/scene-manage (Rollback scene / delete log, choice, clue, roll)
      if (req.method === 'POST' && subaction === 'scene-manage') {
        const body = await readJsonBody(req);
        const room = store.requireRoom(roomCode);
        requireHostOrAdmin(req, urlObj, body, room);
        const managed = store.manageScene(roomCode, body);
        broadcastToRoom(roomCode, {
          type: 'state_updated',
          room: managed.room,
          state: managed.state,
          source: `scene-manage:${managed.action}`,
        });
        broadcastToRoom(roomCode, {
          type: 'room_updated',
          room: managed.room,
        });
        sendJson(res, 200, managed);
        return;
      }

      // GET|POST /api/rooms/:code/scoreboard (Sprint Leaderboard & Grades)
      if ((req.method === 'GET' || req.method === 'POST') && subaction === 'scoreboard') {
        const body = req.method === 'POST' ? await readJsonBody(req) : {};
        const room = store.requireRoom(roomCode);
        const token = extractPlayerToken(req, urlObj, body);
        const member = token ? store.findMemberByToken(room, token) : null;
        if (room.pinHash && !member && !isAdminAuthorized(req, urlObj, body)) {
          const err = new Error('查看该房间战绩积分榜需要成员凭证或管理员口令。');
          err.status = 403;
          err.code = 'FORBIDDEN';
          throw err;
        }
        const board = store.getScoreboard(roomCode, {
          persist: req.method === 'POST' ? body.persist !== false : false,
        });
        sendJson(res, 200, board);
        return;
      }

      // GET|POST /api/rooms/:code/map (Non-Linear Text World Atlas, Exploration, Home Rest, Dungeon Invite & Multi-POV)
      if ((req.method === 'GET' || req.method === 'POST') && subaction === 'map') {
        const room = store.requireRoom(roomCode);
        const body = req.method === 'POST' ? await readJsonBody(req) : {};
        const token = extractPlayerToken(req, urlObj, body);
        const member = token ? store.findMemberByToken(room, token) : null;
        const hostOrAdmin = isRoomHost(req, urlObj, body, room) || isAdminAuthorized(req, urlObj, body);
        if (req.method === 'GET') {
          if (room.pinHash && !member && !hostOrAdmin) {
            const err = new Error('查看该房间世界地图需要成员凭证或管理员口令。');
            err.status = 403;
            err.code = 'FORBIDDEN';
            throw err;
          }
          sendJson(res, 200, store.getWorldMapSnapshot(roomCode));
          return;
        }
        if (!member && !hostOrAdmin) {
          const err = new Error('执行世界地图探索或移动需要成员凭证或管理员权限。');
          err.status = 401;
          err.code = 'UNAUTHORIZED';
          throw err;
        }
        const mapped = store.executeMapAction(roomCode, { member, isHostOrAdmin: hostOrAdmin }, body);
        broadcastToRoom(roomCode, {
          type: 'state_updated',
          room: mapped.room,
          state: mapped.state,
          source: `map:${mapped.subAction}`,
        });
        if (mapped.dispatched && mapped.turnBatch) {
          broadcastToRoom(roomCode, {
            type: 'turn_dispatched',
            room: mapped.room,
            state: mapped.state,
            turnBatch: mapped.turnBatch,
          });
          triggerAsyncServerGmIfReady(roomCode, mapped.turnBatch, body.llmOverride || null);
        } else {
          broadcastToRoom(roomCode, {
            type: 'room_updated',
            room: mapped.room,
          });
        }
        sendJson(res, 200, mapped);
        return;
      }

      // POST /api/rooms/:code/rename (1-click Campaign / Room Rename keeping immutable campaign.id)
      if (req.method === 'POST' && subaction === 'rename') {
        const body = await readJsonBody(req);
        const room = store.requireRoom(roomCode);
        requireHostOrAdmin(req, urlObj, body, room);
        const renamed = store.renameRoom(roomCode, body);
        broadcastToRoom(roomCode, {
          type: 'state_updated',
          room: renamed.room,
          state: renamed.state,
          source: 'rename',
        });
        broadcastToRoom(roomCode, {
          type: 'room_updated',
          room: renamed.room,
        });
        sendJson(res, 200, renamed);
        return;
      }

      // POST /api/rooms/:code/verify-sheet (Active Detective / Mind-Reading Sheet Verification)
      if (req.method === 'POST' && subaction === 'verify-sheet') {
        const body = await readJsonBody(req);
        const token = extractPlayerToken(req, urlObj, body);
        const verified = store.verifySheetAction(roomCode, token, body);
        broadcastToRoom(roomCode, {
          type: 'state_updated',
          room: verified.room,
          state: verified.state,
          source: 'verify-sheet',
        });
        if (verified.dispatched && verified.turnBatch) {
          broadcastToRoom(roomCode, {
            type: 'turn_dispatched',
            room: verified.room,
            state: verified.state,
            turnBatch: verified.turnBatch,
          });
          triggerAsyncServerGmIfReady(roomCode, verified.turnBatch, body.llmOverride || null);
        } else {
          broadcastToRoom(roomCode, {
            type: 'room_updated',
            room: verified.room,
          });
        }
        sendJson(res, 200, verified);
        return;
      }

      // GET /api/rooms/:code/backups
      if (req.method === 'GET' && subaction === 'backups') {
        const room = store.requireRoom(roomCode);
        const token = extractPlayerToken(req, urlObj);
        const member = token ? store.findMemberByToken(room, token) : null;
        if (!member && !isAdminAuthorized(req, urlObj)) {
          const err = new Error('查看房间备份列表需要成员凭证或管理员权限。');
          err.status = 403;
          err.code = 'FORBIDDEN';
          throw err;
        }
        const backups = store.listBackups(roomCode);
        sendJson(res, 200, {
          ok: true,
          roomCode: room.roomCode,
          backups,
        });
        return;
      }
    }

    sendJson(res, 404, {
      ok: false,
      code: 'API_NOT_FOUND',
      message: `未找到接口：${req.method} ${pathname}`,
    });
  }

  const httpServer = http.createServer(async (req, res) => {
    let urlObj;
    try {
      urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    } catch {
      sendJson(res, 400, { ok: false, code: 'BAD_URL', message: 'Invalid request URL.' });
      return;
    }

    const { stripped: pathname, needsSlashRedirect } = stripSubpath(urlObj.pathname);
    if (needsSlashRedirect && (req.method === 'GET' || req.method === 'HEAD')) {
      res.writeHead(302, {
        Location: `${SUBPATH_PREFIX}/${urlObj.search || ''}`,
      });
      res.end();
      return;
    }

    if (pathname.startsWith('/api/')) {
      try {
        await handleApi(req, res, pathname, urlObj);
      } catch (err) {
        setCorsHeaders(res);
        const status = Number.isInteger(err && err.status) ? err.status : 500;
        const code = err && err.code ? err.code : 'INTERNAL_ERROR';
        const message = err && err.message ? err.message : '服务器内部错误。';
        const payload = { ok: false, code, message };
        if (err && err.currentRevision !== undefined) {
          payload.currentRevision = err.currentRevision;
        }
        sendJson(res, status, payload);
      }
      return;
    }

    if (req.method === 'GET' || req.method === 'HEAD') {
      serveStaticAsset(req, res, pathname);
      return;
    }

    sendJson(res, 405, { ok: false, code: 'METHOD_NOT_ALLOWED', message: 'Method not allowed.' });
  });

  httpServer.on('connection', (socket) => {
    rawSockets.add(socket);
    socket.on('close', () => rawSockets.delete(socket));
  });

  // WebSocket Upgrade handler: GET /ws?room=<CODE>&token=<TOKEN>&clientId=<ID>
  httpServer.on('upgrade', (req, socket, head) => {
    let urlObj;
    try {
      urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    } catch {
      rejectUpgrade(socket, 400, 'Bad Request', 'Malformed URL.');
      return;
    }

    const { stripped: pathname } = stripSubpath(urlObj.pathname);
    if (pathname !== '/ws') {
      rejectUpgrade(socket, 404, 'Not Found', 'WebSocket endpoint is /ws.');
      return;
    }

    const roomCode = cleanString(urlObj.searchParams.get('room') || '', 16).toUpperCase();
    if (!roomCode) {
      rejectUpgrade(socket, 400, 'Bad Request', 'Missing room query parameter.');
      return;
    }

    const room = store.getRoomRaw(roomCode);
    if (!room) {
      rejectUpgrade(socket, 404, 'Not Found', 'Room not found.');
      return;
    }

    const token = cleanString(urlObj.searchParams.get('token') || '', 128);
    const clientId = cleanString(urlObj.searchParams.get('clientId') || '', 80);
    const queryPin = urlObj.searchParams.get('pin') || '';
    const member = token ? store.findMemberByToken(room, token) : null;

    if (token && !member) {
      rejectUpgrade(socket, 401, 'Unauthorized', 'Invalid player token.');
      return;
    }

    if (!member && room.pinHash) {
      const spectatorAllowed =
        isAdminAuthorized(req, urlObj)
        || (Boolean(queryPin) && verifyHash(queryPin, room.pinHash));
      if (!spectatorAllowed) {
        rejectUpgrade(socket, 403, 'Forbidden', 'Room requires PIN or player token.');
        return;
      }
    }

    const ws = upgradeToWebSocket(req, socket, head, {
      meta: {
        roomCode: room.roomCode,
        clientId: member ? member.clientId : (clientId || 'spectator'),
        isMember: Boolean(member),
      },
    });
    if (!ws) return;

    const socketSet = getRoomSocketSet(room.roomCode, true);
    socketSet.add(ws);

    let awayDigest = null;
    if (member) {
      cancelDisconnectTimer(room.roomCode, member.clientId);
      const onlineRes = store.setMemberOnline(room.roomCode, member.clientId, true);
      if (onlineRes && onlineRes.awayDigest) awayDigest = onlineRes.awayDigest;
    }

    const wsViewerId = (member && member.claimedActorId) || 'pc';
    ws.sendJson({
      type: 'hello',
      room: store.toPublicRoom(room),
      state: store.getMaskedState(room, { viewerId: wsViewerId, viewMode: 'player' }),
      awayDigest,
      turnBatch: room.lastTurnBatch || null,
      gmRunning: gmRunner.isRunning(room.roomCode),
    });

    if (member) {
      broadcastToRoom(
        room.roomCode,
        {
          type: 'room_updated',
          room: store.toPublicRoom(room),
        },
        ws,
      );
    }

    ws.on('message', (rawText) => {
      let msg;
      try {
        msg = JSON.parse(rawText);
      } catch {
        return;
      }
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'ping') {
        ws.sendJson({ type: 'pong', time: Date.now() });
      }
    });

    ws.on('close', () => {
      const set = getRoomSocketSet(room.roomCode, false);
      if (set) {
        set.delete(ws);
        if (set.size === 0) roomSockets.delete(room.roomCode);
      }

      if (!ws.meta.isMember) return;
      const memberClientId = ws.meta.clientId;
      if (hasActiveSocketForMember(room.roomCode, memberClientId)) return;

      cancelDisconnectTimer(room.roomCode, memberClientId);
      const timerKey = `${room.roomCode}:${memberClientId}`;
      const timer = setTimeout(() => {
        disconnectTimers.delete(timerKey);
        if (hasActiveSocketForMember(room.roomCode, memberClientId)) return;
        const result = store.setMemberOnline(room.roomCode, memberClientId, false);
        if (result && result.changed) {
          broadcastToRoom(room.roomCode, {
            type: 'room_updated',
            room: result.room,
          });
        }
      }, disconnectGraceMs);
      if (typeof timer.unref === 'function') timer.unref();
      disconnectTimers.set(timerKey, timer);
    });
  });

  // 20s WebSocket Heartbeat Ping loop
  const heartbeatTimer = setInterval(() => {
    for (const set of roomSockets.values()) {
      for (const ws of Array.from(set)) {
        if (ws.readyState !== 1) {
          set.delete(ws);
          continue;
        }
        if (!ws.isAlive) {
          set.delete(ws);
          ws.terminate();
          continue;
        }
        ws.isAlive = false;
        ws.ping('hb');
      }
    }
  }, pingIntervalMs);
  if (typeof heartbeatTimer.unref === 'function') heartbeatTimer.unref();

  function start() {
    return new Promise((resolve, reject) => {
      const onError = (err) => {
        httpServer.off('listening', onListening);
        reject(err);
      };
      const onListening = () => {
        httpServer.off('error', onError);
        const addr = httpServer.address();
        resolve({
          host,
          port: addr && typeof addr === 'object' ? addr.port : port,
          dataDir,
        });
      };
      httpServer.once('error', onError);
      httpServer.once('listening', onListening);
      httpServer.listen(port, host);
    });
  }

  function close() {
    clearInterval(heartbeatTimer);
    for (const timer of disconnectTimers.values()) {
      clearTimeout(timer);
    }
    disconnectTimers.clear();
    for (const set of roomSockets.values()) {
      for (const ws of set) {
        ws.terminate();
      }
    }
    roomSockets.clear();
    return new Promise((resolve) => {
      if (!httpServer.listening) {
        for (const sock of rawSockets) sock.destroy();
        rawSockets.clear();
        resolve();
        return;
      }
      httpServer.close(() => resolve());
      if (typeof httpServer.closeIdleConnections === 'function') {
        httpServer.closeIdleConnections();
      }
      if (typeof httpServer.closeAllConnections === 'function') {
        httpServer.closeAllConnections();
      }
      for (const sock of rawSockets) {
        sock.destroy();
      }
      rawSockets.clear();
    });
  }

  return {
    httpServer,
    store,
    vaultStore,
    llmStore,
    gmRunner,
    config: { port, host, dataDir, adminPin, pingIntervalMs, disconnectGraceMs },
    start,
    close,
  };
}

// Execute directly when invoked via `node server/index.js` or `node index.js`
const isDirectEntry = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectEntry) {
  const instance = createTrpgServer();
  instance
    .start()
    .then((info) => {
      console.log(
        `[${SERVICE_NAME} v${SERVICE_VERSION}] Listening on http://${info.host}:${info.port} (data: ${info.dataDir})`,
      );
    })
    .catch((err) => {
      console.error(`[${SERVICE_NAME}] Failed to start:`, err);
      process.exit(1);
    });

  const shutdown = () => {
    instance.close().finally(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
