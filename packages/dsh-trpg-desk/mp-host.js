/**
 * 跑团台 v2.1.0 · 多人联机客户端、Host-GM 同步桥与动态前后端离线续接引擎 (mp-host.js)
 *
 * - 持久化配置存于 <dataDir>/multiplayer.json（绝不硬编码任何真实 IP）
 * - 支持归一化用户输入的 IP:Port 或 http(s)://host:port[/subpath]
 * - 内置零依赖 RFC 6455 WebSocket 客户端 + 3 秒 HTTP GET /api/rooms/:code 轮询兜底
 * - 动态前后端组合与离线分离无缝续接（v2.1.0）：
 *   1. 连接即调用 POST /api/sync/handshake 自动同步本地存档上云并绑定房间（🟢 云端挂载中），每次服务端状态更新实时镜像到本地热备存档；
 *   2. 断网 / 服务端不可达时零阻塞自动切换为本地离线运行（🟠 离线本地运行中，自动标记 syncMeta.localOfflineDirty = true）；
 *   3. 后台每 8 秒心跳探测（或一键手动重连）：一旦恢复连通，自动执行 POST /api/sync/handshake，由服务端先备份旧档至 backups/，
 *      再无损采纳客户端离线最新进度并无缝切回云端继续运行！
 */
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import https from 'node:https';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { atomicWriteJson, readState, writeExactState } from './engine.js';
import {
  adoptCampaignFile,
  ensureCatalog,
  getActiveCampaignId,
  getCampaignStatePath,
  setActiveCampaignId,
} from './campaigns.js';

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const FALLBACK_POLL_MS = 3000;
const FAST_GM_POLL_MS = 1200;
const WS_RECONNECT_MS = 2500;
const DEFAULT_OFFLINE_HEARTBEAT_MS = 8000;
const CLOUD_TURN_TIMEOUT_MS = 60000;
const MAX_RECENT_BATCHES = 60;

export function normalizeServerUrl(input) {
  if (typeof input !== 'string') return '';
  let raw = input.trim();
  if (!raw) return '';
  if (/^ws:\/\//i.test(raw)) raw = `http://${raw.slice(5)}`;
  else if (/^wss:\/\//i.test(raw)) raw = `https://${raw.slice(6)}`;
  else if (!/^https?:\/\//i.test(raw)) raw = `http://${raw}`;

  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    const err = new Error('服务器地址格式无效，请输入例如 203.0.113.10:19680。');
    err.code = 'INVALID_SERVER_URL';
    throw err;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    const err = new Error('服务器协议只支持 http 或 https。');
    err.code = 'INVALID_SERVER_URL';
    throw err;
  }
  let cleanPath = (parsed.pathname || '').replace(/\/+$/, '');
  cleanPath = cleanPath.replace(/\/(?:api\/health|api\/rooms|api\/sync\/handshake|ws)$/i, '');
  return `${parsed.origin}${cleanPath}`;
}

export function buildApiUrl(serverUrl, apiPath) {
  const base = normalizeServerUrl(serverUrl);
  if (!base) {
    const err = new Error('尚未配置联机服务器地址。');
    err.code = 'MP_NOT_CONFIGURED';
    throw err;
  }
  const suffix = apiPath.startsWith('/') ? apiPath : `/${apiPath}`;
  return `${base}${suffix}`;
}

export function buildWsUrl(serverUrl, { roomCode, token, clientId }) {
  const base = normalizeServerUrl(serverUrl);
  const wsBase = base.replace(/^http:/i, 'ws:').replace(/^https:/i, 'wss:');
  const qs = new URLSearchParams({
    room: String(roomCode || ''),
    token: String(token || ''),
    clientId: String(clientId || ''),
  });
  return `${wsBase}/ws?${qs.toString()}`;
}

export function formatMultiplayerPrompt(batch) {
  const roomCode = batch && batch.roomCode ? batch.roomCode : '未知房间';
  const whereParts = [batch && batch.act, batch && batch.sceneTitle].filter(Boolean);
  const where = whereParts.length ? `「${whereParts.join(' · ')}」` : '当前场景';
  const submissions = batch && Array.isArray(batch.submissions) ? batch.submissions : [];

  const lines = submissions.map((sub, index) => {
    const nickname = sub.nickname || sub.clientId || `队员${index + 1}`;
    const who = sub.actorName ? `${sub.actorName}（玩家：${nickname}）` : nickname;
    const picked = Array.isArray(sub.texts) && sub.texts.length > 0
      ? sub.texts.map((txt, pos) => {
        const num = Array.isArray(sub.indexes) && Number.isInteger(sub.indexes[pos])
          ? sub.indexes[pos] + 1
          : pos + 1;
        return `第 ${num} 项「${txt}」`;
      }).join('、')
      : (Array.isArray(sub.indexes) && sub.indexes.length > 0
        ? sub.indexes.map((i) => `第 ${Number(i) + 1} 项`).join('、')
        : '');
    const custom = typeof sub.custom === 'string' && sub.custom.trim()
      ? `自定义行动：「${sub.custom.trim()}」`
      : '';
    const detail = [picked, custom].filter(Boolean).join('；') || '本拍观望待命';
    return `- 【${who}】：${detail}`;
  });

  return [
    `【跑团台 · 联机小队行动】房间 ${roomCode} · 每一名队友本拍的行动汇总`,
    `所在场景：${where}（批次 ${batch && batch.batchId ? batch.batchId : '—'} · 存档修订 ${batch && batch.revision !== undefined ? batch.revision : '—'}）`,
    `本拍表态汇总（共 ${submissions.length} 人）：`,
    ...lines,
    '',
    '以上联机小队行动已记入当前存档的 choiceHistory。请作为本房间的 AI 主持人综合推进：',
    '1. 如需核对各角色状态、背包或线索，先调用 trpg_status；涉及行动检定时，为对应角色调用 trpg_roll（actor 填对应角色名）。',
    '2. 请尽早调用 trpg_update action=scene 写入下一拍的新场景与选项（choices 非空时必须提供 context 与等长的 choiceContexts），跑团台会自动将新场景实时同步给房间内所有队友！',
    '3. 随后再按需补充 trpg_update action=character / clue / clock / flag / log。一次回复只写一次 scene。',
  ].join('\n');
}

/* -------------------------------------------------------------------------- */
/* 轻量零依赖 RFC 6455 WebSocket 客户端（兼容 Node 18/20/22+ 与 Electron）      */
/* -------------------------------------------------------------------------- */

function maskClientFrame(opcode, payloadBuffer) {
  const payload = Buffer.isBuffer(payloadBuffer) ? payloadBuffer : Buffer.from(payloadBuffer || '');
  const maskKey = randomBytes(4);
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 0x80 | len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 0x80 | 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 0x80 | 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  const masked = Buffer.alloc(len);
  for (let i = 0; i < len; i += 1) {
    masked[i] = payload[i] ^ maskKey[i & 3];
  }
  return Buffer.concat([header, maskKey, masked]);
}

function openRfc6455Client(wsUrl, handlers = {}) {
  const parsed = new URL(wsUrl);
  const isSecure = parsed.protocol === 'wss:';
  const transport = isSecure ? https : http;
  const key = randomBytes(16).toString('base64');
  const expectedAccept = createHash('sha1').update(key + WS_GUID).digest('base64');

  let socket = null;
  let closed = false;
  let buffer = Buffer.alloc(0);
  let fragments = [];

  const req = transport.request({
    protocol: isSecure ? 'https:' : 'http:',
    hostname: parsed.hostname,
    port: parsed.port || (isSecure ? 443 : 80),
    path: `${parsed.pathname}${parsed.search}`,
    method: 'GET',
    headers: {
      Connection: 'Upgrade',
      Upgrade: 'websocket',
      'Sec-WebSocket-Version': '13',
      'Sec-WebSocket-Key': key,
    },
    timeout: 8000,
  });

  function cleanup(reason) {
    if (closed) return;
    closed = true;
    try { req.destroy(); } catch { /* ignore */ }
    if (socket) {
      try { socket.destroy(); } catch { /* ignore */ }
    }
    if (typeof handlers.onClose === 'function') handlers.onClose(reason);
  }

  function parseFrames() {
    while (buffer.length >= 2 && !closed) {
      const first = buffer[0];
      const second = buffer[1];
      const fin = (first & 0x80) !== 0;
      const opcode = first & 0x0f;
      const isMasked = (second & 0x80) !== 0;
      let payloadLen = second & 0x7f;
      let offset = 2;

      if (payloadLen === 126) {
        if (buffer.length < 4) return;
        payloadLen = buffer.readUInt16BE(2);
        offset = 4;
      } else if (payloadLen === 127) {
        if (buffer.length < 10) return;
        const big = buffer.readBigUInt64BE(2);
        if (big > BigInt(16 * 1024 * 1024)) {
          cleanup('frame_too_large');
          return;
        }
        payloadLen = Number(big);
        offset = 10;
      }

      const maskBytes = isMasked ? 4 : 0;
      if (buffer.length < offset + maskBytes + payloadLen) return;

      let payload = buffer.subarray(offset + maskBytes, offset + maskBytes + payloadLen);
      if (isMasked) {
        const mask = buffer.subarray(offset, offset + 4);
        const unmasked = Buffer.alloc(payloadLen);
        for (let i = 0; i < payloadLen; i += 1) unmasked[i] = payload[i] ^ mask[i & 3];
        payload = unmasked;
      }
      buffer = buffer.subarray(offset + maskBytes + payloadLen);

      if (opcode === 0x8) {
        try {
          if (socket && !socket.destroyed) socket.write(maskClientFrame(0x8, Buffer.alloc(0)));
        } catch { /* ignore */ }
        cleanup('remote_close');
        return;
      }
      if (opcode === 0x9) {
        try {
          if (socket && !socket.destroyed) socket.write(maskClientFrame(0xA, payload));
        } catch { /* ignore */ }
        continue;
      }
      if (opcode === 0xA) {
        continue;
      }
      if (opcode === 0x1 || opcode === 0x0) {
        fragments.push(Buffer.from(payload));
        if (fin) {
          const fullText = Buffer.concat(fragments).toString('utf8');
          fragments = [];
          if (typeof handlers.onMessage === 'function') handlers.onMessage(fullText);
        }
      }
    }
  }

  req.on('upgrade', (res, upgradedSocket, head) => {
    const accept = String(res.headers['sec-websocket-accept'] || '').trim();
    if (accept !== expectedAccept) {
      try { upgradedSocket.destroy(); } catch { /* ignore */ }
      cleanup('bad_accept');
      return;
    }
    socket = upgradedSocket;
    socket.setNoDelay(true);
    if (typeof socket.unref === 'function') socket.unref();
    if (typeof handlers.onOpen === 'function') handlers.onOpen();

    if (head && head.length > 0) {
      buffer = Buffer.concat([buffer, head]);
      parseFrames();
    }
    socket.on('data', (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      parseFrames();
    });
    socket.on('error', (err) => {
      if (typeof handlers.onError === 'function') handlers.onError(err);
      cleanup('socket_error');
    });
    socket.on('close', () => cleanup('socket_close'));
    socket.on('end', () => cleanup('socket_end'));
  });

  req.on('response', (res) => {
    res.resume();
    cleanup(`unexpected_http_${res.statusCode}`);
  });
  req.on('timeout', () => cleanup('connect_timeout'));
  req.on('error', (err) => {
    if (typeof handlers.onError === 'function') handlers.onError(err);
    cleanup('request_error');
  });
  req.end();

  return {
    sendText(text) {
      if (closed || !socket || socket.destroyed) return false;
      try {
        socket.write(maskClientFrame(0x1, Buffer.from(String(text), 'utf8')));
        return true;
      } catch {
        return false;
      }
    },
    close() {
      if (closed) return;
      try {
        if (socket && !socket.destroyed) socket.write(maskClientFrame(0x8, Buffer.alloc(0)));
      } catch { /* ignore */ }
      cleanup('client_close');
    },
    isOpen() {
      return Boolean(socket && !closed && !socket.destroyed);
    },
  };
}

/* -------------------------------------------------------------------------- */
/* HTTP JSON 请求辅助                                                           */
/* -------------------------------------------------------------------------- */

async function requestRemoteJson(url, options = {}) {
  const method = options.method || 'GET';
  const headers = {
    accept: 'application/json',
    ...(options.headers || {}),
  };
  let bodyText;
  if (options.body !== undefined) {
    headers['content-type'] = 'application/json; charset=utf-8';
    bodyText = JSON.stringify(options.body);
  }
  const signal = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
    ? AbortSignal.timeout(options.timeoutMs || 10000)
    : undefined;

  let response;
  try {
    response = await fetch(url, {
      method,
      headers,
      body: bodyText,
      signal,
    });
  } catch (networkErr) {
    const err = new Error(`无法连接联机服务器：${networkErr && networkErr.message ? networkErr.message : networkErr}`);
    err.code = 'MP_NETWORK_ERROR';
    throw err;
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    const msg = (data && (data.message || data.error)) || `联机服务器返回 HTTP ${response.status}`;
    const err = new Error(msg);
    err.code = (data && data.code) || `HTTP_${response.status}`;
    err.status = response.status;
    throw err;
  }
  return data || {};
}

/* -------------------------------------------------------------------------- */
/* MultiplayerBridge 主类                                                       */
/* -------------------------------------------------------------------------- */

export function createMultiplayerHost(options) {
  const {
    dataDir,
    fallbackStatePath,
    findCurrentAgent,
    beforeFollowup,
    autoReconnect = true,
    reconnectHeartbeatMs = DEFAULT_OFFLINE_HEARTBEAT_MS,
  } = options;

  const configFile = path.join(dataDir, 'multiplayer.json');
  let disposed = false;
  let wsConn = null;
  let wsConnected = false;
  let reconnectTimer = null;
  let pollTimer = null;
  let fastGmPollTimer = null;
  let offlineHeartbeatTimer = null;
  let pollInFlight = false;
  let resyncInFlight = false;
  let offlineDetached = false;

  let cachedRoom = null;
  let cachedState = null;
  let cachedHealth = null;
  let cachedRoomsList = [];
  let cachedVaultSlots = [];
  let lastError = '';
  let lastDispatchSummary = null;
  let lastSyncBanner = '';
  let lastSyncResults = [];
  let pendingAwayDigest = null;

  function loadConfig() {
    let raw = null;
    try {
      raw = JSON.parse(fs.readFileSync(configFile, 'utf8'));
    } catch {
      raw = null;
    }
    const base = {
      serverUrl: raw && typeof raw.serverUrl === 'string' ? raw.serverUrl.trim() : '',
      lanUrl: raw && typeof raw.lanUrl === 'string' ? raw.lanUrl.trim() : '',
      publicUrl: raw && typeof raw.publicUrl === 'string' ? raw.publicUrl.trim() : '',
      nickname: raw && typeof raw.nickname === 'string' ? raw.nickname.trim().slice(0, 40) : '',
      clientId: raw && typeof raw.clientId === 'string' && raw.clientId.trim()
        ? raw.clientId.trim()
        : randomUUID(),
      autoSyncOnBoot: Boolean(raw && raw.autoSyncOnBoot === true),
      autoSyncSolo: Boolean(raw && raw.autoSyncSolo === true),
      activeRoom: raw && raw.activeRoom && typeof raw.activeRoom === 'object' ? raw.activeRoom : null,
      roomBindings: raw && raw.roomBindings && typeof raw.roomBindings === 'object' && !Array.isArray(raw.roomBindings)
        ? raw.roomBindings
        : {},
      recentBatchIds: raw && Array.isArray(raw.recentBatchIds)
        ? raw.recentBatchIds.filter((x) => typeof x === 'string').slice(-MAX_RECENT_BATCHES)
        : [],
    };
    const exists = fs.existsSync(configFile);
    if (!exists || !raw || raw.clientId !== base.clientId) {
      saveConfig(base);
    }
    return base;
  }

  function saveConfig(nextConfig) {
    atomicWriteJson(configFile, nextConfig);
  }

  let config = loadConfig();
  const seenBatchIds = new Set(config.recentBatchIds || []);

  function persistConfig() {
    config.recentBatchIds = Array.from(seenBatchIds).slice(-MAX_RECENT_BATCHES);
    saveConfig(config);
  }

  function safeRoomCode(code) {
    return String(code || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 24);
  }

  function getMpCampaignId(code) {
    const clean = safeRoomCode(code || (config.activeRoom && config.activeRoom.roomCode));
    return clean ? `mp-${clean}` : '';
  }

  function getMpCacheFile(code) {
    const mpId = getMpCampaignId(code);
    return mpId ? path.join(dataDir, 'campaigns', `${mpId}.json`) : null;
  }

  function isHost(roomObj = cachedRoom) {
    if (!config.activeRoom) return false;
    if (roomObj && typeof roomObj.hostClientId === 'string' && roomObj.hostClientId) {
      return roomObj.hostClientId === config.activeRoom.clientId || roomObj.hostClientId === config.clientId;
    }
    return config.activeRoom.role === 'host';
  }

  function isCloudEngineRoom(roomObj = cachedRoom) {
    return Boolean(roomObj && roomObj.gmMode === 'server-engine');
  }

  function isCloudGmRunning(roomObj = cachedRoom) {
    return Boolean(roomObj && (roomObj.gmRunning === true || roomObj.gmStatus === 'running'));
  }

  function stopFastGmPoll() {
    if (fastGmPollTimer) {
      clearInterval(fastGmPollTimer);
      fastGmPollTimer = null;
    }
  }

  function ensureFastGmPoll(targetMinRevision = null) {
    if (disposed || offlineDetached || !hasActiveRoom() || fastGmPollTimer) return;
    let ticks = 0;
    fastGmPollTimer = setInterval(async () => {
      ticks += 1;
      if (disposed || offlineDetached || !hasActiveRoom() || ticks > 90) {
        stopFastGmPoll();
        return;
      }
      await pollRoomOnce();
      const curRev = cachedState && Number.isInteger(cachedState.revision) ? cachedState.revision : -1;
      const doneByRev = Number.isInteger(targetMinRevision) && curRev > targetMinRevision;
      const stillRunning = isCloudGmRunning(cachedRoom);
      if (doneByRev || (!stillRunning && ticks >= 2)) {
        stopFastGmPoll();
      }
    }, FAST_GM_POLL_MS);
    if (typeof fastGmPollTimer.unref === 'function') fastGmPollTimer.unref();
  }

  function hasActiveRoom() {
    return Boolean(config.activeRoom && config.activeRoom.roomCode && config.activeRoom.playerToken);
  }

  function isMultiplayerSession(roomObj = cachedRoom) {
    if (!hasActiveRoom()) return false;
    if (config.activeRoom.sessionMode === 'multiplayer') return true;
    if (roomObj && Array.isArray(roomObj.members) && roomObj.members.length > 1) return true;
    if (config.activeRoom.campaignId && config.activeRoom.campaignId.startsWith('mp-')) return true;
    return false;
  }

  function isOfflineDetached() {
    return Boolean(config.serverUrl && offlineDetached);
  }

  function getContinuityMode() {
    if (!config.serverUrl) return 'local-only';
    if (isMultiplayerSession()) return offlineDetached ? 'mp-offline-cache' : 'mp-session-cache';
    if (offlineDetached) return 'offline-local';
    return 'cloud-hosted';
  }

  function getHostCampaignId() {
    return config.activeRoom && config.activeRoom.campaignId ? config.activeRoom.campaignId : '';
  }

  function ensureHostLocalCampaignPath(roomCode) {
    if (!config.activeRoom) return null;
    const currentCid = config.activeRoom.campaignId;
    if (currentCid) {
      const existingPath = getCampaignStatePath(dataDir, currentCid, fallbackStatePath);
      if (existingPath && !currentCid.startsWith('mp-')) return existingPath;
      if (!currentCid.startsWith('mp-')) {
        const directFile = path.join(dataDir, 'campaigns', `${currentCid}.json`);
        if (fs.existsSync(directFile)) {
          adoptCampaignFile(dataDir, currentCid, `campaigns/${currentCid}.json`, fallbackStatePath);
          return directFile;
        }
        return directFile;
      }
    }
    const mpId = getMpCampaignId(roomCode);
    const cacheFile = getMpCacheFile(roomCode);
    if (mpId && cacheFile && fs.existsSync(cacheFile)) {
      adoptCampaignFile(dataDir, mpId, `campaigns/${mpId}.json`, fallbackStatePath);
      config.activeRoom.campaignId = mpId;
      persistConfig();
      return cacheFile;
    }
    return null;
  }

  /**
   * 当断线转入本地离线续玩模式时，确保当前房间存档被纳管为本地可读写存档并标记 localOfflineDirty = true
   */
  function markCampaignOfflineDirty(campaignId = '') {
    let targetCid = campaignId || (config.activeRoom && config.activeRoom.campaignId) || getActiveCampaignId(dataDir, fallbackStatePath);
    if (config.activeRoom && (!targetCid || targetCid.startsWith('mp-'))) {
      const mpId = getMpCampaignId(config.activeRoom.roomCode);
      const cacheFile = getMpCacheFile(config.activeRoom.roomCode);
      if (mpId && cacheFile && fs.existsSync(cacheFile)) {
        adoptCampaignFile(dataDir, mpId, `campaigns/${mpId}.json`, fallbackStatePath);
        try { setActiveCampaignId(dataDir, mpId, fallbackStatePath); } catch { /* ignore */ }
        config.activeRoom.campaignId = mpId;
        persistConfig();
        targetCid = mpId;
      }
    }
    if (!targetCid) return false;
    const targetPath = getCampaignStatePath(dataDir, targetCid, fallbackStatePath);
    if (!targetPath || !fs.existsSync(targetPath)) return false;
    try {
      const st = readState(targetPath);
      const now = new Date().toISOString();
      st.syncMeta = {
        ...(st.syncMeta && typeof st.syncMeta === 'object' ? st.syncMeta : {}),
        localOfflineDirty: true,
        offlineSince: (st.syncMeta && st.syncMeta.offlineSince) || now,
        offlineUpdatedAt: now,
      };
      atomicWriteJson(targetPath, st, { keepBackup: false });
      return true;
    } catch {
      return false;
    }
  }

  function hasAnyDirtyLocalSave() {
    try {
      const catalog = ensureCatalog(dataDir, fallbackStatePath);
      for (const entry of catalog.campaigns) {
        const p = getCampaignStatePath(dataDir, entry.id, fallbackStatePath);
        if (!p || !fs.existsSync(p)) continue;
        const st = readState(p);
        if (st && st.syncMeta && st.syncMeta.localOfflineDirty === true) return true;
      }
    } catch {
      // ignore
    }
    return false;
  }

  function stopOfflineHeartbeat() {
    if (offlineHeartbeatTimer) {
      clearInterval(offlineHeartbeatTimer);
      offlineHeartbeatTimer = null;
    }
  }

  function ensureOfflineHeartbeat() {
    if (disposed || !autoReconnect || !config.serverUrl || offlineHeartbeatTimer) return;
    const intervalMs = Math.max(400, Number(reconnectHeartbeatMs) || DEFAULT_OFFLINE_HEARTBEAT_MS);
    offlineHeartbeatTimer = setInterval(async () => {
      if (disposed || !offlineDetached || !config.serverUrl || resyncInFlight) return;
      try {
        await requestRemoteJson(buildApiUrl(config.serverUrl, '/api/health'), { timeoutMs: 3500 });
        await reconnectAndSync();
      } catch {
        // 仍处于离线，静默保持本地离线模式等待下一次心跳
      }
    }, intervalMs);
    if (typeof offlineHeartbeatTimer.unref === 'function') offlineHeartbeatTimer.unref();
  }

  function enterOfflineDetachedMode(reasonText = '') {
    const wasDetached = offlineDetached;
    offlineDetached = true;
    stopTimersAndWs();
    markCampaignOfflineDirty();
    if (!wasDetached) {
      lastSyncBanner = '🟠 服务端连接中断，已无缝切换至本地离线续玩模式！你的每一步进度都会保存在本机，网络恢复后将自动备份云端旧档并同步最新进度。';
    }
    if (reasonText) lastError = reasonText;
    ensureOfflineHeartbeat();
  }

  function applyIncomingRoomAndState(room, state, options = {}) {
    if (room && typeof room === 'object') {
      cachedRoom = room;
      if (config.activeRoom && room.hostClientId) {
        const nextRole = room.hostClientId === config.clientId ? 'host' : 'player';
        if (config.activeRoom.role !== nextRole) {
          config.activeRoom.role = nextRole;
          persistConfig();
        }
      }
    }
    if (state && typeof state === 'object' && config.activeRoom) {
      cachedState = state;
      const roomCode = config.activeRoom.roomCode;
      const cacheFile = getMpCacheFile(roomCode);
      if (cacheFile) {
        try {
          writeExactState(cacheFile, {
            ...state,
            syncMeta: {
              ...(state.syncMeta || {}),
              localOfflineDirty: false,
              lastSyncedRevision: Number(state.revision) || 0,
              lastSyncedAt: new Date().toISOString(),
              roomCode,
            },
          });
        } catch {
          // ignore cache write failure
        }
      }
      if (isHost(room || cachedRoom) || (config.activeRoom.campaignId && !config.activeRoom.campaignId.startsWith('mp-'))) {
        const hostPath = ensureHostLocalCampaignPath(roomCode);
        if (hostPath) {
          try {
            let localState = null;
            try { localState = readState(hostPath); } catch { localState = null; }
            const localDirty = Boolean(localState && localState.syncMeta && localState.syncMeta.localOfflineDirty);
            if (!localDirty || options.clearOfflineDirty === true) {
              const remoteRev = Number(state.revision) || 0;
              const localRev = localState && Number.isInteger(localState.revision) ? localState.revision : -1;
              if (!localState || remoteRev >= localRev || options.forceHostSync === true) {
                const mergedFlags = {
                  ...((localState && localState.flags) || {}),
                  ...(state.flags || {}),
                };
                writeExactState(hostPath, {
                  ...state,
                  flags: mergedFlags,
                  syncMeta: {
                    ...((localState && localState.syncMeta) || {}),
                    ...(state.syncMeta || {}),
                    localOfflineDirty: false,
                    lastSyncedRevision: remoteRev,
                    lastSyncedAt: new Date().toISOString(),
                    roomCode,
                  },
                });
                const hostCid = config.activeRoom.campaignId;
                if (hostCid && !getCampaignStatePath(dataDir, hostCid, fallbackStatePath)) {
                  try { adoptCampaignFile(dataDir, hostCid, `campaigns/${hostCid}.json`, fallbackStatePath); } catch { /* ignore */ }
                }
              }
            }
          } catch {
            // ignore sync write failure
          }
        }
      }
    }
    if (room && typeof room === 'object') {
      if (isCloudGmRunning(room)) ensureFastGmPoll();
      else if (room.gmStatus === 'done' || room.gmStatus === 'error' || room.gmStatus === 'idle') stopFastGmPoll();
    }
  }

  function handleTurnDispatched(batch, state, room) {
    if (!batch || typeof batch !== 'object' || !batch.batchId) return;
    const effectiveRoom = room || cachedRoom;
    if (room || state) {
      applyIncomingRoomAndState(room, state, { forceHostSync: true });
    }
    if (effectiveRoom && effectiveRoom.gmMode === 'server-engine') {
      return;
    }
    if (!isHost(effectiveRoom)) return;
    if (seenBatchIds.has(batch.batchId)) return;

    seenBatchIds.add(batch.batchId);
    persistConfig();

    const prompt = formatMultiplayerPrompt(batch);
    const agent = typeof findCurrentAgent === 'function' ? findCurrentAgent() : null;
    if (!agent || typeof agent.followup !== 'function') {
      lastError = '房间已收齐本拍行动，但当前没有找到活跃的 DSH 对话会话。请先在对话中发一句话或复制下方联机口令唤醒 GM。';
      lastDispatchSummary = {
        batchId: batch.batchId,
        dispatchedAt: new Date().toISOString(),
        wokeGm: false,
        prompt,
      };
      return;
    }

    (async () => {
      try {
        if (typeof beforeFollowup === 'function') {
          await beforeFollowup(agent);
        }
        agent.followup({
          id: randomUUID(),
          role: 'user',
          content: [{ type: 'text', text: prompt }],
          source: { kind: 'user' },
        });
        lastError = '';
        lastDispatchSummary = {
          batchId: batch.batchId,
          dispatchedAt: new Date().toISOString(),
          wokeGm: true,
          prompt,
        };
      } catch (err) {
        lastError = `唤醒本机 GM 失败：${err && err.message ? err.message : err}`;
        lastDispatchSummary = {
          batchId: batch.batchId,
          dispatchedAt: new Date().toISOString(),
          wokeGm: false,
          prompt,
        };
      }
    })();
  }

  function stopTimersAndWs() {
    wsConnected = false;
    stopFastGmPoll();
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
    if (wsConn) {
      const current = wsConn;
      wsConn = null;
      try { current.close(); } catch { /* ignore */ }
    }
  }

  async function pollRoomOnce() {
    if (disposed || pollInFlight || offlineDetached || !hasActiveRoom() || !config.serverUrl) return;
    pollInFlight = true;
    try {
      const { roomCode, playerToken } = config.activeRoom;
      const data = await requestRemoteJson(
        buildApiUrl(config.serverUrl, `/api/rooms/${encodeURIComponent(roomCode)}`),
        { headers: { 'x-player-token': playerToken }, timeoutMs: 6000 },
      );
      applyIncomingRoomAndState(data.room, data.state);
      const pending = data.pendingDispatch || (data.room && data.room.lastTurnBatch) || null;
      if (pending && pending.batchId) {
        handleTurnDispatched(pending, data.state, data.room);
      }
      lastError = '';
    } catch (err) {
      if (err && err.status === 404) {
        lastError = '联机房间已关闭或不存在。';
        stopTimersAndWs();
        config.activeRoom = null;
        cachedRoom = null;
        pendingAwayDigest = null;
        persistConfig();
      } else if (err && err.code === 'MP_NETWORK_ERROR') {
        enterOfflineDetachedMode(err.message);
      } else {
        lastError = err && err.message ? err.message : String(err);
      }
    } finally {
      pollInFlight = false;
    }
  }

  function ensureFallbackPoll() {
    if (disposed || offlineDetached || pollTimer || !hasActiveRoom()) return;
    pollTimer = setInterval(() => {
      if (!wsConnected && !offlineDetached) {
        pollRoomOnce();
      }
    }, FALLBACK_POLL_MS);
    if (typeof pollTimer.unref === 'function') pollTimer.unref();
  }

  function scheduleWsReconnect() {
    if (disposed || offlineDetached || reconnectTimer || !hasActiveRoom() || !config.serverUrl) return;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connectRoomWs();
    }, WS_RECONNECT_MS);
    if (typeof reconnectTimer.unref === 'function') reconnectTimer.unref();
  }

  function handleWsMessage(rawText) {
    let msg;
    try {
      msg = JSON.parse(rawText);
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object') return;
    const type = msg.type;
    if (type === 'hello' || type === 'room_updated' || type === 'state_updated' || type === 'submission_updated' || type === 'autopilot_updated') {
      applyIncomingRoomAndState(msg.room, msg.state);
      if (msg.awayDigest && typeof msg.awayDigest === 'object') {
        pendingAwayDigest = msg.awayDigest;
      }
      const helloBatch = msg.turnBatch || (msg.room && msg.room.lastTurnBatch);
      if (type === 'hello' && helloBatch && helloBatch.batchId) {
        handleTurnDispatched(helloBatch, msg.state, msg.room);
      }
    } else if (type === 'gm_status' || type === 'gm_error') {
      if (cachedRoom && typeof cachedRoom === 'object') {
        cachedRoom = {
          ...cachedRoom,
          ...(msg.room && typeof msg.room === 'object' ? msg.room : {}),
          ...(msg.status ? { gmStatus: msg.status, gmRunning: msg.status === 'running' } : {}),
          ...(type === 'gm_error' ? { gmStatus: 'error', gmRunning: false, lastGmError: msg.message || msg.error || '云端 AI 推演失败' } : {}),
        };
      }
      if (msg.state) applyIncomingRoomAndState(cachedRoom, msg.state, { forceHostSync: true });
      if (type === 'gm_error' || (msg.status && msg.status !== 'running')) stopFastGmPoll();
    } else if (type === 'away_digest' && msg.awayDigest) {
      pendingAwayDigest = msg.awayDigest;
    } else if (type === 'turn_dispatched') {
      const batch = msg.turnBatch || (msg.batchId ? msg : null);
      handleTurnDispatched(batch, msg.state, msg.room);
    } else if (type === 'room_closed' || type === 'kicked') {
      lastError = type === 'kicked' ? '你已被移出该联机房间。' : '联机房间已由房主或管理员关闭。';
      stopTimersAndWs();
      config.activeRoom = null;
      cachedRoom = null;
      cachedState = null;
      persistConfig();
    }
  }

  function connectRoomWs() {
    if (disposed || offlineDetached || !hasActiveRoom() || !config.serverUrl) return;
    if (wsConn && wsConn.isOpen()) return;
    ensureFallbackPoll();

    let wsUrl;
    try {
      wsUrl = buildWsUrl(config.serverUrl, {
        roomCode: config.activeRoom.roomCode,
        token: config.activeRoom.playerToken,
        clientId: config.clientId,
      });
    } catch {
      return;
    }

    wsConn = openRfc6455Client(wsUrl, {
      onOpen() {
        wsConnected = true;
        offlineDetached = false;
        stopOfflineHeartbeat();
        lastError = '';
      },
      onMessage(text) {
        handleWsMessage(text);
      },
      onError() {
        wsConnected = false;
      },
      onClose() {
        wsConnected = false;
        wsConn = null;
        if (!disposed && hasActiveRoom() && !offlineDetached) {
          ensureFallbackPoll();
          scheduleWsReconnect();
        }
      },
    });
  }

  /* ------------------------------------------------------------------------ */
  /* v2.3.0 仅单人 SOLO 模式自动云端同步握手 (POST /api/sync/handshake)         */
  /* 多人联机房间按会话独立运行并做本地轻量缓存，绝不覆盖单人云端存档！          */
  /* ------------------------------------------------------------------------ */

  function collectLocalCampaignsForHandshake() {
    const catalog = ensureCatalog(dataDir, fallbackStatePath);
    const activeCid = getActiveCampaignId(dataDir, fallbackStatePath);
    const items = [];

    for (const entry of catalog.campaigns) {
      if (!entry || !entry.id || String(entry.id).startsWith('mp-')) continue;
      const targetPath = getCampaignStatePath(dataDir, entry.id, fallbackStatePath);
      if (!targetPath || !fs.existsSync(targetPath)) continue;
      let st = null;
      try { st = readState(targetPath); } catch { st = null; }
      if (!st || typeof st !== 'object') continue;
      if (st.syncMeta && st.syncMeta.sessionMode === 'multiplayer') continue;
      const binding = config.roomBindings && config.roomBindings[entry.id];
      const activeMatch = config.activeRoom && config.activeRoom.sessionMode !== 'multiplayer' && config.activeRoom.campaignId === entry.id
        ? config.activeRoom.roomCode
        : '';
      const roomCode = safeRoomCode(activeMatch || (binding && binding.roomCode) || (st.syncMeta && st.syncMeta.roomCode) || '');
      items.push({
        campaignId: entry.id,
        ...(roomCode ? { roomCode } : {}),
        revision: Number.isInteger(st.revision) ? st.revision : 0,
        updatedAt: st.updatedAt || new Date().toISOString(),
        localOfflineDirty: Boolean(st.syncMeta && st.syncMeta.localOfflineDirty === true),
        state: st,
      });
    }
    return { activeCampaignId: activeCid, campaigns: items };
  }

  async function syncHandshake(optionsArg = {}) {
    if (!config.serverUrl) {
      const err = new Error('尚未配置联机服务器地址。');
      err.code = 'MP_NOT_CONFIGURED';
      throw err;
    }
    if (isMultiplayerSession() && optionsArg.forceSoloSync !== true) {
      return {
        ok: true,
        skipped: true,
        reason: 'multiplayer-session-isolated',
        results: [],
        activeRoomCode: config.activeRoom ? config.activeRoom.roomCode : null,
      };
    }
    const { activeCampaignId, campaigns } = collectLocalCampaignsForHandshake();
    const effectiveActiveCid = optionsArg.activeCampaignId || activeCampaignId;

    let responseData;
    try {
      responseData = await requestRemoteJson(buildApiUrl(config.serverUrl, '/api/sync/handshake'), {
        method: 'POST',
        body: {
          clientId: config.clientId,
          nickname: config.nickname || '跑团玩家',
          deviceKind: 'dsh-plugin',
          sessionMode: 'solo',
          pullCloudSaves: true,
          activeCampaignId: effectiveActiveCid,
          campaigns,
        },
        timeoutMs: 15000,
      });
    } catch (err) {
      // 兼容尚未支持空 campaigns 拉取或尚未挂载 /api/sync/handshake 的旧版/Mock 服
      if (err && (err.status === 404 || err.status === 405 || err.status === 501 || (campaigns.length === 0 && err.status === 400))) {
        offlineDetached = false;
        stopOfflineHeartbeat();
        try {
          const vaultData = await requestRemoteJson(buildApiUrl(config.serverUrl, '/api/vault'), { timeoutMs: 6000 });
          if (vaultData && Array.isArray(vaultData.slots)) cachedVaultSlots = vaultData.slots;
        } catch {
          // ignore vault fallback error
        }
        return { ok: true, skipped: true, results: [], vaultSlots: cachedVaultSlots };
      }
      if (err && err.code === 'MP_NETWORK_ERROR') {
        enterOfflineDetachedMode(err.message);
      }
      throw err;
    }

    offlineDetached = false;
    stopOfflineHeartbeat();
    const rawResults = Array.isArray(responseData.results) ? responseData.results : [];
    const pulledList = [
      ...(Array.isArray(responseData.pulledCampaigns) ? responseData.pulledCampaigns : []),
      ...(Array.isArray(responseData.pulledRooms) ? responseData.pulledRooms : []),
      ...(Array.isArray(responseData.rooms) ? responseData.rooms : []),
    ];
    if (Array.isArray(responseData.vaultSlots)) {
      cachedVaultSlots = responseData.vaultSlots;
    }
    const mergedResults = [...rawResults];
    const seenResultIds = new Set(rawResults.map((x) => x && (x.campaignId || x.roomCode)).filter(Boolean));
    for (const pr of pulledList) {
      if (!pr || typeof pr !== 'object') continue;
      const key = pr.campaignId || pr.roomCode;
      if (key && !seenResultIds.has(key)) {
        seenResultIds.add(key);
        mergedResults.push(pr);
      }
    }
    const results = mergedResults;
    lastSyncResults = results;

    let adoptedNotice = '';
    let activeResult = null;
    let pulledCount = 0;

    for (const r of results) {
      if (!r || !r.roomCode) continue;
      const cleanCode = safeRoomCode(r.roomCode);
      const cid = String(r.campaignId || (r.state && r.state.campaign && r.state.campaign.id) || `mp-${cleanCode}`).trim();
      if (!config.roomBindings || typeof config.roomBindings !== 'object') config.roomBindings = {};
      config.roomBindings[cid] = {
        roomCode: cleanCode,
        playerToken: r.playerToken || (config.roomBindings[cid] && config.roomBindings[cid].playerToken) || '',
      };

      let localPath = getCampaignStatePath(dataDir, cid, fallbackStatePath);
      const now = new Date().toISOString();
      if ((!localPath || !fs.existsSync(localPath)) && r.state && typeof r.state === 'object') {
        // 新设备或本地尚无该存档：自动从云端拉取并纳管到本地存档目录！
        try {
          const newLocalPath = path.join(dataDir, 'campaigns', `${cid}.json`);
          writeExactState(newLocalPath, {
            ...r.state,
            campaign: { ...(r.state.campaign || {}), id: cid },
            syncMeta: {
              ...(r.state.syncMeta || {}),
              localOfflineDirty: false,
              roomCode: cleanCode,
              lastSyncAction: r.action || 'pulled_from_server',
              lastSyncedRevision: Number(r.revision ?? r.state.revision) || 0,
              lastSyncedAt: now,
            },
          });
          adoptCampaignFile(dataDir, cid, `campaigns/${cid}.json`, fallbackStatePath);
          localPath = newLocalPath;
          pulledCount += 1;
        } catch {
          // ignore adopt failure
        }
      } else if (localPath && fs.existsSync(localPath)) {
        try {
          const localSt = readState(localPath);
          if ((r.action === 'attached_to_server_latest' || r.action === 'pulled_from_server' || r.action === 'pull_server') && r.state && typeof r.state === 'object') {
            writeExactState(localPath, {
              ...r.state,
              flags: { ...(localSt.flags || {}), ...(r.state.flags || {}) },
              syncMeta: {
                ...(localSt.syncMeta || {}),
                ...(r.state.syncMeta || {}),
                localOfflineDirty: false,
                roomCode: cleanCode,
                lastSyncAction: r.action,
                lastSyncedRevision: Number(r.revision ?? r.state.revision) || 0,
                lastSyncedAt: now,
              },
            });
          } else {
            localSt.syncMeta = {
              ...(localSt.syncMeta || {}),
              localOfflineDirty: false,
              roomCode: cleanCode,
              lastSyncAction: r.action || 'synced',
              lastSyncedRevision: Number(r.revision ?? localSt.revision) || 0,
              lastSyncedAt: now,
              ...(r.backupFile ? { lastServerBackupFile: r.backupFile } : {}),
            };
            atomicWriteJson(localPath, localSt, { keepBackup: false });
          }
        } catch {
          // ignore local mirror write error
        }
      }

      if (r.action === 'backed_up_server_and_adopted_client') {
        adoptedNotice = `✅ 已重连服务端：云端旧档已安全备份（${r.backupFile || `修订 #${r.previousServerRevision ?? 0}`}），已用本地最新进度（修订 #${r.revision ?? '—'}）无缝接管至服务端继续运行！`;
      }

      if (cid === effectiveActiveCid || (responseData.activeRoomCode && cleanCode === safeRoomCode(responseData.activeRoomCode))) {
        activeResult = { ...r, campaignId: cid };
      }
    }

    if (!activeResult && results.length > 0) {
      const first = results[0];
      const firstCid = String(first.campaignId || (first.state && first.state.campaign && first.state.campaign.id) || `mp-${safeRoomCode(first.roomCode)}`).trim();
      activeResult = { ...first, campaignId: firstCid };
    }

    if (activeResult && activeResult.campaignId && !effectiveActiveCid) {
      try { setActiveCampaignId(dataDir, activeResult.campaignId, fallbackStatePath); } catch { /* ignore */ }
    }

    if (activeResult && activeResult.roomCode && activeResult.playerToken) {
      const bindCode = safeRoomCode(activeResult.roomCode);
      const resolvedRole = activeResult.role === 'player' ? 'player' : 'host';
      config.activeRoom = {
        roomCode: bindCode,
        playerToken: activeResult.playerToken,
        role: resolvedRole,
        sessionMode: 'solo',
        identityMode: 'player',
        campaignId: activeResult.campaignId,
        joinedAt: new Date().toISOString(),
      };
      persistConfig();
      if (activeResult.room || activeResult.state) {
        applyIncomingRoomAndState(activeResult.room || cachedRoom, activeResult.state, {
          forceHostSync: activeResult.action === 'attached_to_server_latest' || activeResult.action === 'pulled_from_server' || activeResult.action === 'pull_server',
          clearOfflineDirty: true,
        });
      }
      await pollRoomOnce();
      connectRoomWs();
    } else {
      persistConfig();
    }

    if (adoptedNotice) {
      lastSyncBanner = adoptedNotice;
    } else if (pulledCount > 0) {
      lastSyncBanner = `🟢 已从云端自动拉取并同步 ${pulledCount} 个跑团存档到本机！`;
    } else if (results.length > 0) {
      lastSyncBanner = `🟢 已与服务端完成同步（共 ${results.length} 个跑团存档处于云端挂载与本地热备状态）。`;
    }
    lastError = '';

    return {
      ok: true,
      results,
      activeRoomCode: activeResult ? safeRoomCode(activeResult.roomCode) : (responseData.activeRoomCode || null),
      banner: lastSyncBanner,
      status: getStatus(),
    };
  }

  async function reconnectAndSync() {
    if (!config.serverUrl) {
      const err = new Error('尚未配置联机服务器地址。');
      err.code = 'MP_NOT_CONFIGURED';
      throw err;
    }
    if (resyncInFlight) return getStatus();
    resyncInFlight = true;
    try {
      const health = await requestRemoteJson(buildApiUrl(config.serverUrl, '/api/health'), { timeoutMs: 6000 });
      cachedHealth = health;
      const syncRes = await syncHandshake();
      try {
        const roomsData = await requestRemoteJson(buildApiUrl(config.serverUrl, '/api/rooms'), { timeoutMs: 5000 });
        cachedRoomsList = Array.isArray(roomsData.rooms) ? roomsData.rooms : [];
      } catch {
        // ignore rooms list refresh failure
      }
      offlineDetached = false;
      stopOfflineHeartbeat();
      if (hasActiveRoom()) {
        await pollRoomOnce();
        connectRoomWs();
      }
      lastError = '';
      return {
        ok: true,
        reconnected: true,
        sync: syncRes,
        banner: lastSyncBanner,
        status: getStatus(),
      };
    } catch (err) {
      if (err && err.code === 'MP_NETWORK_ERROR') {
        enterOfflineDetachedMode(err.message);
      }
      throw err;
    } finally {
      resyncInFlight = false;
    }
  }

  /* ------------------------------------------------------------------------ */
  /* 对外业务方法                                                               */
  /* ------------------------------------------------------------------------ */

  function saveServerUrls({ activeUrl, lanUrl, publicUrl } = {}) {
    if (typeof lanUrl === 'string') {
      config.lanUrl = lanUrl.trim() ? normalizeServerUrl(lanUrl) : '';
    }
    if (typeof publicUrl === 'string') {
      config.publicUrl = publicUrl.trim() ? normalizeServerUrl(publicUrl) : '';
    }
    const chosen = typeof activeUrl === 'string' && activeUrl.trim()
      ? normalizeServerUrl(activeUrl)
      : (config.lanUrl || config.publicUrl || '');
    if (chosen) {
      config.serverUrl = chosen;
    }
    persistConfig();
    return {
      serverUrl: config.serverUrl,
      lanUrl: config.lanUrl || '',
      publicUrl: config.publicUrl || '',
    };
  }

  async function connectServer({ serverUrl, nickname, autoSync = true, autoSyncOnBoot, autoSyncSolo } = {}) {
    if (typeof nickname === 'string' && nickname.trim()) {
      config.nickname = nickname.trim().slice(0, 40);
    }
    if (typeof autoSyncOnBoot === 'boolean') config.autoSyncOnBoot = autoSyncOnBoot;
    if (typeof autoSyncSolo === 'boolean') config.autoSyncSolo = autoSyncSolo;
    if (typeof serverUrl === 'string' && !serverUrl.trim()) {
      stopTimersAndWs();
      stopOfflineHeartbeat();
      offlineDetached = false;
      config.serverUrl = '';
      config.activeRoom = null;
      cachedRoom = null;
      cachedHealth = null;
      cachedRoomsList = [];
      lastSyncBanner = '';
      persistConfig();
      return getStatus();
    }
    const normalized = normalizeServerUrl(serverUrl !== undefined ? serverUrl : config.serverUrl);
    if (!normalized) {
      const err = new Error('请输入服务器地址，例如 203.0.113.10:19680。');
      err.code = 'INVALID_SERVER_URL';
      throw err;
    }
    const health = await requestRemoteJson(buildApiUrl(normalized, '/api/health'));
    let roomsData = { rooms: [] };
    try {
      roomsData = await requestRemoteJson(buildApiUrl(normalized, '/api/rooms'));
    } catch {
      roomsData = { rooms: [] };
    }
    const serverChanged = config.serverUrl && config.serverUrl !== normalized;
    if (serverChanged && hasActiveRoom()) {
      stopTimersAndWs();
      config.activeRoom = null;
      cachedRoom = null;
    }
    config.serverUrl = normalized;
    offlineDetached = false;
    stopOfflineHeartbeat();
    cachedHealth = health;
    cachedRoomsList = Array.isArray(roomsData.rooms) ? roomsData.rooms : [];
    lastError = '';
    persistConfig();

    if (autoSync !== false) {
      try {
        await syncHandshake();
        const refreshedRooms = await requestRemoteJson(buildApiUrl(normalized, '/api/rooms')).catch(() => null);
        if (refreshedRooms && Array.isArray(refreshedRooms.rooms)) {
          cachedRoomsList = refreshedRooms.rooms;
        }
        const vaultRes = await requestRemoteJson(buildApiUrl(normalized, '/api/vault'), { timeoutMs: 6000 }).catch(() => null);
        if (vaultRes && Array.isArray(vaultRes.slots)) {
          cachedVaultSlots = vaultRes.slots;
        }
      } catch (syncErr) {
        lastError = `连接成功，但云端同步握手提示：${syncErr && syncErr.message ? syncErr.message : syncErr}`;
      }
    }

    return getStatus();
  }

  async function refreshRoomsList() {
    if (!config.serverUrl) return [];
    try {
      const health = await requestRemoteJson(buildApiUrl(config.serverUrl, '/api/health'), { timeoutMs: 5000 });
      cachedHealth = health;
      if (offlineDetached) {
        await reconnectAndSync();
      } else {
        const roomsData = await requestRemoteJson(buildApiUrl(config.serverUrl, '/api/rooms'), { timeoutMs: 5000 });
        cachedRoomsList = Array.isArray(roomsData.rooms) ? roomsData.rooms : [];
      }
      lastError = '';
    } catch (err) {
      if (err && err.code === 'MP_NETWORK_ERROR') {
        enterOfflineDetachedMode(err.message);
      } else {
        lastError = err && err.message ? err.message : String(err);
      }
    }
    return cachedRoomsList;
  }

  async function createRoom({ nickname, pin, turnMode, gmMode, state, campaignId } = {}) {
    if (!config.serverUrl) {
      const err = new Error('请先连接联机服务器。');
      err.code = 'MP_NOT_CONFIGURED';
      throw err;
    }
    if (typeof nickname === 'string' && nickname.trim()) {
      config.nickname = nickname.trim().slice(0, 40);
    }
    const effectiveNickname = config.nickname || '房主';
    stopTimersAndWs();

    const payload = {
      nickname: effectiveNickname,
      clientId: config.clientId,
      ...(pin ? { pin: String(pin).trim() } : {}),
      turnMode: turnMode === 'instant' ? 'instant' : 'all-ready',
      gmMode: gmMode === 'server-engine' ? 'server-engine' : 'host-dsh',
      ...(campaignId ? { originCampaignId: campaignId } : {}),
      ...(state ? { state } : {}),
    };
    const created = await requestRemoteJson(buildApiUrl(config.serverUrl, '/api/rooms'), {
      method: 'POST',
      body: payload,
    });

    offlineDetached = false;
    stopOfflineHeartbeat();
    const roomCode = safeRoomCode(created.roomCode || (created.room && created.room.roomCode));
    config.nickname = effectiveNickname;
    config.activeRoom = {
      roomCode,
      playerToken: created.playerToken,
      role: 'host',
      sessionMode: 'multiplayer',
      identityMode: 'gm',
      campaignId: campaignId || '',
      joinedAt: new Date().toISOString(),
    };
    persistConfig();
    applyIncomingRoomAndState(created.room, created.state || state, { clearOfflineDirty: true });
    connectRoomWs();
    return {
      ok: true,
      roomCode,
      role: 'host',
      room: cachedRoom,
      state: cachedState,
      status: getStatus(),
    };
  }

  async function joinRoom({ roomCode, nickname, pin, serverUrl } = {}) {
    if (typeof serverUrl === 'string' && serverUrl.trim()) {
      config.serverUrl = normalizeServerUrl(serverUrl);
    }
    if (!config.serverUrl) {
      const err = new Error('请先填写并连接联机服务器。');
      err.code = 'MP_NOT_CONFIGURED';
      throw err;
    }
    const cleanCode = safeRoomCode(roomCode);
    if (!cleanCode) {
      const err = new Error('请输入有效的房间码。');
      err.code = 'ROOM_CODE_REQUIRED';
      throw err;
    }
    if (typeof nickname === 'string' && nickname.trim()) {
      config.nickname = nickname.trim().slice(0, 40);
    }
    const effectiveNickname = config.nickname || '冒险者';
    const existingToken = config.activeRoom && config.activeRoom.roomCode === cleanCode
      ? config.activeRoom.playerToken
      : undefined;

    stopTimersAndWs();
    const joined = await requestRemoteJson(
      buildApiUrl(config.serverUrl, `/api/rooms/${encodeURIComponent(cleanCode)}/join`),
      {
        method: 'POST',
        body: {
          nickname: effectiveNickname,
          clientId: config.clientId,
          ...(pin ? { pin: String(pin).trim() } : {}),
          ...(existingToken ? { playerToken: existingToken } : {}),
        },
      },
    );

    offlineDetached = false;
    stopOfflineHeartbeat();
    const resolvedRole = (joined.room && joined.room.hostClientId === config.clientId) || joined.role === 'host'
      ? 'host'
      : 'player';
    const prevCampaignId = resolvedRole === 'host' && config.activeRoom && config.activeRoom.roomCode === cleanCode
      ? config.activeRoom.campaignId
      : `mp-${cleanCode}`;

    config.nickname = effectiveNickname;
    config.activeRoom = {
      roomCode: cleanCode,
      playerToken: joined.playerToken,
      role: resolvedRole,
      sessionMode: 'multiplayer',
      identityMode: resolvedRole === 'host' ? 'gm' : 'player',
      campaignId: prevCampaignId,
      joinedAt: new Date().toISOString(),
    };
    if (joined.awayDigest && typeof joined.awayDigest === 'object') {
      pendingAwayDigest = joined.awayDigest;
    }
    persistConfig();
    applyIncomingRoomAndState(joined.room, joined.state, { clearOfflineDirty: true });
    connectRoomWs();
    return {
      ok: true,
      roomCode: cleanCode,
      role: resolvedRole,
      member: joined.member || null,
      awayDigest: pendingAwayDigest,
      room: cachedRoom,
      state: cachedState,
      status: getStatus(),
    };
  }

  async function leaveRoom(optionsLeave = {}) {
    if (hasActiveRoom() && config.serverUrl && !offlineDetached) {
      const { roomCode, playerToken } = config.activeRoom;
      try {
        await requestRemoteJson(
          buildApiUrl(config.serverUrl, `/api/rooms/${encodeURIComponent(roomCode)}/leave`),
          {
            method: 'POST',
            headers: { 'x-player-token': playerToken },
            body: {
              enableConservativeAutopilot: optionsLeave.enableConservativeAutopilot !== false,
            },
            timeoutMs: 4000,
          },
        );
      } catch {
        // 离线或已销毁时直接本地清理即可
      }
    }
    stopTimersAndWs();
    config.activeRoom = null;
    cachedRoom = null;
    cachedState = null;
    pendingAwayDigest = null;
    lastError = '';
    persistConfig();
    return { ok: true, status: getStatus() };
  }

  function requireActiveRoom() {
    if (!config.serverUrl || !hasActiveRoom()) {
      const err = new Error('当前没有加入任何联机房间。');
      err.code = 'NO_ACTIVE_ROOM';
      throw err;
    }
    return config.activeRoom;
  }

  async function claimActor({ actorId, identityMode, takeoverAi, createCharacter } = {}) {
    const active = requireActiveRoom();
    const res = await requestRemoteJson(
      buildApiUrl(config.serverUrl, `/api/rooms/${encodeURIComponent(active.roomCode)}/claim`),
      {
        method: 'POST',
        headers: { 'x-player-token': active.playerToken },
        body: {
          actorId: actorId === undefined ? null : actorId,
          ...(identityMode ? { identityMode } : {}),
          ...(takeoverAi !== undefined ? { takeoverAi: Boolean(takeoverAi) } : {}),
          ...(createCharacter ? { createCharacter } : {}),
        },
      },
    );
    if (config.activeRoom) {
      if (identityMode === 'gm' || identityMode === 'player' || identityMode === 'observer') {
        config.activeRoom.identityMode = identityMode;
      } else if (actorId) {
        config.activeRoom.identityMode = 'player';
      }
      persistConfig();
    }
    if (res.awayDigest && typeof res.awayDigest === 'object') {
      pendingAwayDigest = res.awayDigest;
    }
    applyIncomingRoomAndState(res.room, res.state);
    return {
      ok: true,
      claimedActorId: res.claimedActorId ?? null,
      identityMode: config.activeRoom ? config.activeRoom.identityMode : 'player',
      awayDigest: res.awayDigest || null,
      room: cachedRoom,
      state: cachedState,
      status: getStatus(),
    };
  }

  async function setAutopilot({ actorId, enabled = true, style = 'conservative', reason } = {}) {
    const active = requireActiveRoom();
    const res = await requestRemoteJson(
      buildApiUrl(config.serverUrl, `/api/rooms/${encodeURIComponent(active.roomCode)}/autopilot`),
      {
        method: 'POST',
        headers: { 'x-player-token': active.playerToken },
        body: {
          actorId,
          enabled: Boolean(enabled),
          style: style || 'conservative',
          ...(reason ? { reason } : {}),
        },
      },
    );
    applyIncomingRoomAndState(res.room, res.state);
    return {
      ok: true,
      autopilot: res.autopilot || null,
      room: cachedRoom,
      state: cachedState,
      status: getStatus(),
    };
  }

  async function consumeAwayDigest({ actorId } = {}) {
    if (hasActiveRoom() && config.serverUrl && !offlineDetached) {
      const active = config.activeRoom;
      try {
        const res = await requestRemoteJson(
          buildApiUrl(config.serverUrl, `/api/rooms/${encodeURIComponent(active.roomCode)}/away-digest`),
          {
            method: 'POST',
            headers: { 'x-player-token': active.playerToken },
            body: { ...(actorId ? { actorId } : {}), consume: true },
          },
        );
        pendingAwayDigest = null;
        if (res.room || res.state) applyIncomingRoomAndState(res.room, res.state);
        return {
          ok: true,
          digest: res.digest || res.awayDigest || null,
          status: getStatus(),
        };
      } catch {
        // fallback to clearing local pending digest
      }
    }
    const prev = pendingAwayDigest;
    pendingAwayDigest = null;
    return { ok: true, digest: prev, status: getStatus() };
  }

  async function submitAction({ revision, indexes, texts, custom } = {}) {
    const active = requireActiveRoom();
    try {
      const res = await requestRemoteJson(
        buildApiUrl(config.serverUrl, `/api/rooms/${encodeURIComponent(active.roomCode)}/submit`),
        {
          method: 'POST',
          headers: { 'x-player-token': active.playerToken },
          body: {
            revision,
            indexes: Array.isArray(indexes) ? indexes : [],
            texts: Array.isArray(texts) ? texts : [],
            ...(typeof custom === 'string' && custom.trim() ? { custom: custom.trim() } : {}),
          },
          timeoutMs: CLOUD_TURN_TIMEOUT_MS,
        },
      );
      applyIncomingRoomAndState(res.room, res.state, { forceHostSync: Boolean(res.dispatched) });
      if (res.dispatched && res.turnBatch) {
        handleTurnDispatched(res.turnBatch, res.state, res.room);
      }
      const nextRev = res.state && Number.isInteger(res.state.revision) ? res.state.revision : revision;
      if (
        res.gmRunning === true
        || isCloudGmRunning(res.room || cachedRoom)
        || (res.dispatched && isCloudEngineRoom(res.room || cachedRoom) && nextRev <= revision)
      ) {
        ensureFastGmPoll(revision);
      }
      return {
        ok: true,
        dispatched: Boolean(res.dispatched),
        gmTriggered: Boolean(res.gmTriggered),
        gmRunning: Boolean(res.gmRunning || isCloudGmRunning(res.room || cachedRoom)),
        gmStatus: (res.room && res.room.gmStatus) || (res.gmRunning ? 'running' : 'idle'),
        lastGmError: (res.room && res.room.lastGmError) || res.gmError || '',
        turnBatch: res.turnBatch || null,
        room: cachedRoom,
        state: cachedState,
        status: getStatus(),
      };
    } catch (err) {
      if (err && err.code === 'MP_NETWORK_ERROR') {
        enterOfflineDetachedMode(err.message);
      }
      throw err;
    }
  }

  async function settleRound() {
    const active = requireActiveRoom();
    const res = await requestRemoteJson(
      buildApiUrl(config.serverUrl, `/api/rooms/${encodeURIComponent(active.roomCode)}/settle`),
      {
        method: 'POST',
        headers: { 'x-player-token': active.playerToken },
        body: {},
      },
    );
    const batch = res.turnBatch || (res.room && res.room.lastTurnBatch) || null;
    applyIncomingRoomAndState(res.room, res.state, { forceHostSync: Boolean(batch) });
    if (batch) {
      handleTurnDispatched(batch, res.state, res.room);
    }
    return {
      ok: true,
      turnBatch: batch,
      room: cachedRoom,
      state: cachedState,
      status: getStatus(),
    };
  }

  async function setTurnMode({ turnMode } = {}) {
    const active = requireActiveRoom();
    const mode = turnMode === 'instant' ? 'instant' : 'all-ready';
    const res = await requestRemoteJson(
      buildApiUrl(config.serverUrl, `/api/rooms/${encodeURIComponent(active.roomCode)}/mode`),
      {
        method: 'POST',
        headers: { 'x-player-token': active.playerToken },
        body: { turnMode: mode },
      },
    );
    applyIncomingRoomAndState(res.room, res.state);
    return {
      ok: true,
      room: cachedRoom,
      status: getStatus(),
    };
  }

  async function transferHost({ targetClientId } = {}) {
    const active = requireActiveRoom();
    if (typeof targetClientId !== 'string' || !targetClientId.trim()) {
      const err = new Error('需要指定接任房主的成员 clientId。');
      err.code = 'TARGET_REQUIRED';
      throw err;
    }
    const res = await requestRemoteJson(
      buildApiUrl(config.serverUrl, `/api/rooms/${encodeURIComponent(active.roomCode)}/transfer-host`),
      {
        method: 'POST',
        headers: { 'x-player-token': active.playerToken },
        body: { targetClientId: targetClientId.trim() },
      },
    );
    applyIncomingRoomAndState(res.room, res.state);
    return {
      ok: true,
      room: cachedRoom,
      status: getStatus(),
    };
  }

  async function submitRoomRoll(payload = {}) {
    const active = requireActiveRoom();
    try {
      const res = await requestRemoteJson(
        buildApiUrl(config.serverUrl, `/api/rooms/${encodeURIComponent(active.roomCode)}/roll`),
        {
          method: 'POST',
          headers: { 'x-player-token': active.playerToken },
          body: payload,
        },
      );
      applyIncomingRoomAndState(res.room, res.state);
      return {
        ok: true,
        roll: res.roll || res.result || null,
        room: cachedRoom,
        state: cachedState,
        status: getStatus(),
      };
    } catch (err) {
      if (err && err.code === 'MP_NETWORK_ERROR') {
        enterOfflineDetachedMode(err.message);
      }
      throw err;
    }
  }

  async function submitPlayerAction(payload = {}) {
    const active = requireActiveRoom();
    try {
      const res = await requestRemoteJson(
        buildApiUrl(config.serverUrl, `/api/rooms/${encodeURIComponent(active.roomCode)}/player-action`),
        {
          method: 'POST',
          headers: { 'x-player-token': active.playerToken },
          body: payload,
        },
      );
      applyIncomingRoomAndState(res.room, res.state);
      return {
        ...res,
        ok: true,
        room: cachedRoom,
        state: cachedState,
        status: getStatus(),
      };
    } catch (err) {
      if (err && err.code === 'MP_NETWORK_ERROR') {
        enterOfflineDetachedMode(err.message);
      }
      throw err;
    }
  }

  async function submitSceneManage(payload = {}) {
    const active = requireActiveRoom();
    try {
      const res = await requestRemoteJson(
        buildApiUrl(config.serverUrl, `/api/rooms/${encodeURIComponent(active.roomCode)}/scene-manage`),
        {
          method: 'POST',
          headers: { 'x-player-token': active.playerToken },
          body: payload,
        },
      );
      applyIncomingRoomAndState(res.room, res.state);
      return {
        ...res,
        ok: true,
        room: cachedRoom,
        state: cachedState,
        status: getStatus(),
      };
    } catch (err) {
      if (err && err.code === 'MP_NETWORK_ERROR') {
        enterOfflineDetachedMode(err.message);
      }
      throw err;
    }
  }

  async function listVaultSlots({ campaignId } = {}) {
    if (!config.serverUrl) {
      const err = new Error('请先连接云端服务器后再访问云端存档库。');
      err.code = 'MP_NOT_CONFIGURED';
      throw err;
    }
    const qs = campaignId ? `?campaignId=${encodeURIComponent(String(campaignId))}` : '';
    const data = await requestRemoteJson(buildApiUrl(config.serverUrl, `/api/vault${qs}`), { timeoutMs: 10000 });
    return {
      ok: true,
      slots: Array.isArray(data.slots) ? data.slots : [],
    };
  }

  async function uploadVaultSlot({ state, campaignId, label, branchName, parentSlotId, mode = 'snapshot', slotKind, targetSlotId } = {}) {
    if (!config.serverUrl) {
      const err = new Error('请先连接云端服务器后再上传存档槽位。');
      err.code = 'MP_NOT_CONFIGURED';
      throw err;
    }
    const effectiveMode = ['snapshot', 'branch', 'overwrite'].includes(mode) ? mode : 'snapshot';
    const effectiveParent = parentSlotId
      || (state && state.syncMeta && state.syncMeta.branchedFromSlotId)
      || undefined;
    const effectiveKind = slotKind
      || (effectiveMode === 'branch' ? 'parallel-branch' : 'manual-save');
    const data = await requestRemoteJson(buildApiUrl(config.serverUrl, '/api/vault/save'), {
      method: 'POST',
      body: {
        state,
        campaignId: campaignId || (state && state.campaign && state.campaign.id) || undefined,
        ...(label ? { label: String(label).trim().slice(0, 80) } : {}),
        ...(branchName ? { branchName: String(branchName).trim().slice(0, 60) } : {}),
        ...(effectiveParent ? { parentSlotId: effectiveParent } : {}),
        ...(targetSlotId ? { targetSlotId } : {}),
        mode: effectiveMode,
        slotKind: effectiveKind,
        sourceDevice: 'dsh-plugin',
      },
      timeoutMs: 15000,
    });
    return {
      ok: true,
      slot: data.slot || data,
    };
  }

  async function downloadVaultSlot({ slotId, activate = true } = {}) {
    if (!config.serverUrl) {
      const err = new Error('请先连接云端服务器后再下载存档。');
      err.code = 'MP_NOT_CONFIGURED';
      throw err;
    }
    const cleanSlotId = String(slotId || '').trim();
    if (!cleanSlotId) {
      const err = new Error('需要指定要下载的云端槽位 ID。');
      err.code = 'SLOT_ID_REQUIRED';
      throw err;
    }
    const data = await requestRemoteJson(
      buildApiUrl(config.serverUrl, `/api/vault/${encodeURIComponent(cleanSlotId)}`),
      { timeoutMs: 15000 },
    );
    const downloadedState = data && data.state && typeof data.state === 'object' ? data.state : null;
    if (!downloadedState) {
      const err = new Error('云端槽位未返回有效存档数据。');
      err.code = 'VAULT_STATE_MISSING';
      throw err;
    }
    const slotMeta = data.slot || { slotId: cleanSlotId };
    const cid = String(
      (downloadedState.campaign && downloadedState.campaign.id)
      || slotMeta.campaignId
      || `vault-${cleanSlotId}`,
    ).trim();
    const existingPath = getCampaignStatePath(dataDir, cid, fallbackStatePath);
    const targetPath = existingPath || path.join(dataDir, 'campaigns', `${cid}.json`);
    const nextState = {
      ...downloadedState,
      campaign: {
        ...(downloadedState.campaign || {}),
        id: cid,
      },
      syncMeta: {
        ...(downloadedState.syncMeta || {}),
        branchedFromSlotId: cleanSlotId,
        downloadedFromVaultAt: new Date().toISOString(),
        localOfflineDirty: false,
      },
    };
    writeExactState(targetPath, nextState);
    if (!existingPath) {
      adoptCampaignFile(dataDir, cid, `campaigns/${cid}.json`, fallbackStatePath);
    }
    if (activate !== false) {
      try { setActiveCampaignId(dataDir, cid, fallbackStatePath); } catch { /* ignore */ }
    }
    return {
      ok: true,
      slot: slotMeta,
      campaignId: cid,
      state: nextState,
    };
  }

  async function deleteVaultSlot({ slotId } = {}) {
    if (!config.serverUrl) {
      const err = new Error('请先连接云端服务器。');
      err.code = 'MP_NOT_CONFIGURED';
      throw err;
    }
    const cleanSlotId = String(slotId || '').trim();
    if (!cleanSlotId) {
      const err = new Error('需要指定要删除的云端槽位 ID。');
      err.code = 'SLOT_ID_REQUIRED';
      throw err;
    }
    const data = await requestRemoteJson(
      buildApiUrl(config.serverUrl, `/api/vault/${encodeURIComponent(cleanSlotId)}`),
      { method: 'DELETE', timeoutMs: 10000 },
    );
    return { ok: true, deleted: true, ...data };
  }

  async function notifyLocalStateUpdated(campaignId, nextState, source = 'gm-update') {
    if (!config.serverUrl) return false;
    if (offlineDetached) {
      markCampaignOfflineDirty(campaignId);
      ensureOfflineHeartbeat();
      return false;
    }
    if (config.autoSyncSolo && !isMultiplayerSession() && nextState && typeof nextState === 'object') {
      uploadVaultSlot({
        state: nextState,
        campaignId,
        mode: 'snapshot',
        slotKind: 'auto-sync',
        label: `自动云备 · rev ${nextState.revision ?? 0}`,
      }).catch(() => {});
    }
    if (!hasActiveRoom() || !isHost()) return false;
    const boundCampaignId = config.activeRoom.campaignId;
    if (boundCampaignId && campaignId && boundCampaignId !== campaignId) return false;
    try {
      const res = await requestRemoteJson(
        buildApiUrl(config.serverUrl, `/api/rooms/${encodeURIComponent(config.activeRoom.roomCode)}/state`),
        {
          method: 'POST',
          headers: { 'x-player-token': config.activeRoom.playerToken },
          body: { state: nextState, source },
        },
      );
      cachedState = (res && res.state) || nextState;
      if (res && res.room) cachedRoom = res.room;
      const cacheFile = getMpCacheFile(config.activeRoom.roomCode);
      if (cacheFile) {
        try { writeExactState(cacheFile, cachedState); } catch { /* ignore */ }
      }
      const hostPath = ensureHostLocalCampaignPath(config.activeRoom.roomCode);
      if (hostPath) {
        try {
          const base = (res && res.state && Number(res.state.revision) > Number(nextState.revision))
            ? res.state
            : nextState;
          writeExactState(hostPath, {
            ...base,
            syncMeta: {
              ...(base.syncMeta || {}),
              localOfflineDirty: false,
              roomCode: config.activeRoom.roomCode,
              lastSyncedRevision: Number(base.revision) || 0,
              lastSyncedAt: new Date().toISOString(),
            },
          });
        } catch {
          // ignore
        }
      }
      lastError = '';
      return true;
    } catch (err) {
      if (err && err.code === 'MP_NETWORK_ERROR') {
        enterOfflineDetachedMode(err.message);
        markCampaignOfflineDirty(campaignId);
        return false;
      }
      lastError = `推送存档到联机服失败：${err && err.message ? err.message : err}`;
      return false;
    }
  }

  function getRemoteState() {
    if (cachedState) return cachedState;
    if (!hasActiveRoom()) return null;
    const cacheFile = getMpCacheFile(config.activeRoom.roomCode);
    if (cacheFile && fs.existsSync(cacheFile)) {
      try {
        cachedState = readState(cacheFile);
        return cachedState;
      } catch {
        return null;
      }
    }
    return null;
  }

  function getStatus() {
    let myMember = null;
    let mySubmission = null;
    const members = cachedRoom && Array.isArray(cachedRoom.members) ? cachedRoom.members : [];
    if (members.length) {
      myMember = members.find((m) => m && m.clientId === config.clientId) || null;
    }
    const submissions = cachedRoom
      && cachedRoom.currentRound
      && Array.isArray(cachedRoom.currentRound.submissions)
      ? cachedRoom.currentRound.submissions
      : [];
    if (submissions.length) {
      mySubmission = submissions.find((s) => s && s.clientId === config.clientId) || null;
    }

    const continuityMode = getContinuityMode();
    const mpSession = isMultiplayerSession();
    const continuityLabel = continuityMode === 'cloud-hosted'
      ? '🟢 单人云端挂载中 · 自动同步已启用（本地实时热备）'
      : continuityMode === 'mp-session-cache'
        ? '🟣 多人联机独立会话中（仅本地轻量缓存，不覆盖单人云存档）'
        : continuityMode === 'mp-offline-cache'
          ? '🟠 联机房断线 · 本地缓存保护中'
          : continuityMode === 'offline-local'
            ? '🟠 单人离线本地运行中（重连后自动备份云端旧档并续接最新进度）'
            : '⚪ 纯本地单机存档模式';

    return {
      ok: true,
      serverUrl: config.serverUrl,
      lanUrl: config.lanUrl || '',
      publicUrl: config.publicUrl || '',
      nickname: config.nickname,
      clientId: config.clientId,
      connected: Boolean(config.serverUrl && !offlineDetached),
      configured: Boolean(config.serverUrl),
      offlineDetached,
      continuityMode,
      continuityLabel,
      sessionMode: mpSession ? 'multiplayer' : 'solo',
      isMultiplayerSession: mpSession,
      soloSyncEnabled: !mpSession,
      autoSyncOnBoot: Boolean(config.autoSyncOnBoot),
      autoSyncSolo: Boolean(config.autoSyncSolo),
      hasOfflineDirtySaves: hasAnyDirtyLocalSave(),
      wsConnected,
      serverHealth: cachedHealth,
      rooms: cachedRoomsList,
      vaultSlots: cachedVaultSlots,
      lastError,
      lastSyncBanner,
      lastSyncResults,
      lastDispatch: lastDispatchSummary,
      pendingAwayDigest,
      activeRoom: hasActiveRoom() ? {
        roomCode: config.activeRoom.roomCode,
        role: isHost() ? 'host' : 'player',
        isHost: isHost(),
        gmMode: (cachedRoom && cachedRoom.gmMode) || 'host-dsh',
        gmRunning: isCloudGmRunning(cachedRoom),
        gmStatus: (cachedRoom && cachedRoom.gmStatus) || (isCloudGmRunning(cachedRoom) ? 'running' : 'idle'),
        lastGmError: (cachedRoom && cachedRoom.lastGmError) || '',
        sessionMode: mpSession ? 'multiplayer' : 'solo',
        identityMode: (myMember && myMember.identityMode) || config.activeRoom.identityMode || (isHost() ? 'gm' : 'player'),
        campaignId: config.activeRoom.campaignId || getMpCampaignId(),
        claimedActorId: myMember ? (myMember.claimedActorId || null) : null,
        hasSubmittedThisRound: Boolean(mySubmission),
        mySubmission,
        room: cachedRoom,
      } : null,
    };
  }

  function dispose() {
    disposed = true;
    stopTimersAndWs();
    stopOfflineHeartbeat();
  }

  if (autoReconnect && config.serverUrl && hasActiveRoom()) {
    pollRoomOnce().finally(() => {
      if (!disposed && hasActiveRoom() && !offlineDetached) connectRoomWs();
    });
  } else if (autoReconnect && config.autoSyncOnBoot && config.serverUrl && !isMultiplayerSession()) {
    syncHandshake().catch(() => {});
  }

  return {
    getStatus,
    saveServerUrls,
    connectServer,
    syncHandshake,
    reconnectAndSync,
    refreshRoomsList,
    createRoom,
    joinRoom,
    leaveRoom,
    claimActor,
    setAutopilot,
    consumeAwayDigest,
    listVaultSlots,
    uploadVaultSlot,
    downloadVaultSlot,
    deleteVaultSlot,
    submitAction,
    settleRound,
    setTurnMode,
    transferHost,
    submitRoomRoll,
    submitPlayerAction,
    submitSceneManage,
    notifyLocalStateUpdated,
    markCampaignOfflineDirty,
    hasActiveRoom,
    isMultiplayerSession,
    isOfflineDetached,
    getContinuityMode,
    isHost,
    isCloudEngineRoom,
    isCloudGmRunning,
    getHostCampaignId,
    getMpCampaignId,
    getRemoteState,
    dispose,
  };
}
