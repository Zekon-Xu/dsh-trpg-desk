/**
 * 跑团台 · 多人联机客户端与 Host-GM 同步桥 (mp-host.js)
 *
 * - 持久化配置存于 <dataDir>/multiplayer.json（绝不硬编码任何真实 IP）
 * - 支持归一化用户输入的 IP:Port 或 http(s)://host:port[/subpath]
 * - 内置零依赖 RFC 6455 WebSocket 客户端 + 3 秒 HTTP GET /api/rooms/:code 轮询兜底
 * - 房主（room.hostClientId === clientId）：
 *   1. 本地 trpg_update / trpg_roll 更新活跃团存档后，立即推送 POST /api/rooms/:code/state
 *   2. 收到服务端 turn_dispatched（按 batchId 严格去重）后，同步最新存档并拼装多玩家汇总提示词唤醒本地 AI GM
 * - 非房主队员：
 *   1. 实时缓存最新状态到 <dataDir>/campaigns/mp-<roomCode>.json 供 /dsh-trpg/state 读取
 *   2. 总览点选自动路由到 POST /api/rooms/:code/submit，无需本机开启 AI 会话
 */
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import https from 'node:https';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { atomicWriteJson, readState, writeExactState } from './engine.js';
import { adoptCampaignFile, getCampaignStatePath } from './campaigns.js';

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const FALLBACK_POLL_MS = 3000;
const WS_RECONNECT_MS = 2500;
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
  cleanPath = cleanPath.replace(/\/(?:api\/health|api\/rooms|ws)$/i, '');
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
        // Close
        try {
          if (socket && !socket.destroyed) socket.write(maskClientFrame(0x8, Buffer.alloc(0)));
        } catch { /* ignore */ }
        cleanup('remote_close');
        return;
      }
      if (opcode === 0x9) {
        // Ping -> Pong
        try {
          if (socket && !socket.destroyed) socket.write(maskClientFrame(0xA, payload));
        } catch { /* ignore */ }
        continue;
      }
      if (opcode === 0xA) {
        // Pong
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
  } = options;

  const configFile = path.join(dataDir, 'multiplayer.json');
  let disposed = false;
  let wsConn = null;
  let wsConnected = false;
  let reconnectTimer = null;
  let pollTimer = null;
  let pollInFlight = false;

  let cachedRoom = null;
  let cachedState = null;
  let cachedHealth = null;
  let cachedRoomsList = [];
  let lastError = '';
  let lastDispatchSummary = null;

  function loadConfig() {
    let raw = null;
    try {
      raw = JSON.parse(fs.readFileSync(configFile, 'utf8'));
    } catch {
      raw = null;
    }
    const base = {
      serverUrl: raw && typeof raw.serverUrl === 'string' ? raw.serverUrl.trim() : '',
      nickname: raw && typeof raw.nickname === 'string' ? raw.nickname.trim().slice(0, 40) : '',
      clientId: raw && typeof raw.clientId === 'string' && raw.clientId.trim()
        ? raw.clientId.trim()
        : randomUUID(),
      activeRoom: raw && raw.activeRoom && typeof raw.activeRoom === 'object' ? raw.activeRoom : null,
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

  function hasActiveRoom() {
    return Boolean(config.activeRoom && config.activeRoom.roomCode && config.activeRoom.playerToken);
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
    }
    // 若由非房主接任房主，将本地缓存 mp-<roomCode>.json 纳管进团目录成为当前团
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
          writeExactState(cacheFile, state);
        } catch {
          // ignore cache write failure
        }
      }
      if (isHost(room || cachedRoom)) {
        const hostPath = ensureHostLocalCampaignPath(roomCode);
        if (hostPath) {
          try {
            let localState = null;
            try { localState = readState(hostPath); } catch { localState = null; }
            const remoteRev = Number(state.revision) || 0;
            const localRev = localState && Number.isInteger(localState.revision) ? localState.revision : -1;
            if (!localState || remoteRev > localRev || options.forceHostSync === true) {
              const mergedFlags = {
                ...((localState && localState.flags) || {}),
                ...(state.flags || {}),
              };
              writeExactState(hostPath, {
                ...state,
                flags: mergedFlags,
              });
            }
          } catch {
            // ignore sync write failure
          }
        }
      }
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
    if (disposed || pollInFlight || !hasActiveRoom() || !config.serverUrl) return;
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
        // 房间已在服务端关闭
        lastError = '联机房间已关闭或不存在。';
        stopTimersAndWs();
        config.activeRoom = null;
        cachedRoom = null;
        persistConfig();
      } else {
        lastError = err && err.message ? err.message : String(err);
      }
    } finally {
      pollInFlight = false;
    }
  }

  function ensureFallbackPoll() {
    if (disposed || pollTimer || !hasActiveRoom()) return;
    pollTimer = setInterval(() => {
      if (!wsConnected) {
        pollRoomOnce();
      }
    }, FALLBACK_POLL_MS);
    if (typeof pollTimer.unref === 'function') pollTimer.unref();
  }

  function scheduleWsReconnect() {
    if (disposed || reconnectTimer || !hasActiveRoom() || !config.serverUrl) return;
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
    if (type === 'hello' || type === 'room_updated' || type === 'state_updated' || type === 'submission_updated') {
      applyIncomingRoomAndState(msg.room, msg.state);
      const helloBatch = msg.turnBatch || (msg.room && msg.room.lastTurnBatch);
      if (type === 'hello' && helloBatch && helloBatch.batchId) {
        handleTurnDispatched(helloBatch, msg.state, msg.room);
      }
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
    if (disposed || !hasActiveRoom() || !config.serverUrl) return;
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
        if (!disposed && hasActiveRoom()) {
          ensureFallbackPoll();
          scheduleWsReconnect();
        }
      },
    });
  }

  /* ------------------------------------------------------------------------ */
  /* 对外业务方法                                                               */
  /* ------------------------------------------------------------------------ */

  async function connectServer({ serverUrl, nickname } = {}) {
    if (typeof nickname === 'string' && nickname.trim()) {
      config.nickname = nickname.trim().slice(0, 40);
    }
    if (typeof serverUrl === 'string' && !serverUrl.trim()) {
      stopTimersAndWs();
      config.serverUrl = '';
      config.activeRoom = null;
      cachedRoom = null;
      cachedHealth = null;
      cachedRoomsList = [];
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
    cachedHealth = health;
    cachedRoomsList = Array.isArray(roomsData.rooms) ? roomsData.rooms : [];
    lastError = '';
    persistConfig();
    return getStatus();
  }

  async function refreshRoomsList() {
    if (!config.serverUrl) return [];
    try {
      const health = await requestRemoteJson(buildApiUrl(config.serverUrl, '/api/health'), { timeoutMs: 5000 });
      cachedHealth = health;
      const roomsData = await requestRemoteJson(buildApiUrl(config.serverUrl, '/api/rooms'), { timeoutMs: 5000 });
      cachedRoomsList = Array.isArray(roomsData.rooms) ? roomsData.rooms : [];
      lastError = '';
    } catch (err) {
      lastError = err && err.message ? err.message : String(err);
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
      ...(state ? { state } : {}),
    };
    const created = await requestRemoteJson(buildApiUrl(config.serverUrl, '/api/rooms'), {
      method: 'POST',
      body: payload,
    });

    const roomCode = safeRoomCode(created.roomCode || (created.room && created.room.roomCode));
    config.nickname = effectiveNickname;
    config.activeRoom = {
      roomCode,
      playerToken: created.playerToken,
      role: 'host',
      campaignId: campaignId || '',
      joinedAt: new Date().toISOString(),
    };
    persistConfig();
    applyIncomingRoomAndState(created.room, created.state || state);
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
      campaignId: prevCampaignId,
      joinedAt: new Date().toISOString(),
    };
    persistConfig();
    applyIncomingRoomAndState(joined.room, joined.state);
    connectRoomWs();
    return {
      ok: true,
      roomCode: cleanCode,
      role: resolvedRole,
      member: joined.member || null,
      room: cachedRoom,
      state: cachedState,
      status: getStatus(),
    };
  }

  async function leaveRoom() {
    if (hasActiveRoom() && config.serverUrl) {
      const { roomCode, playerToken } = config.activeRoom;
      try {
        await requestRemoteJson(
          buildApiUrl(config.serverUrl, `/api/rooms/${encodeURIComponent(roomCode)}/leave`),
          {
            method: 'POST',
            headers: { 'x-player-token': playerToken },
            body: {},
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

  async function claimActor({ actorId, createCharacter } = {}) {
    const active = requireActiveRoom();
    const res = await requestRemoteJson(
      buildApiUrl(config.serverUrl, `/api/rooms/${encodeURIComponent(active.roomCode)}/claim`),
      {
        method: 'POST',
        headers: { 'x-player-token': active.playerToken },
        body: {
          actorId: actorId === undefined ? null : actorId,
          ...(createCharacter ? { createCharacter } : {}),
        },
      },
    );
    applyIncomingRoomAndState(res.room, res.state);
    return {
      ok: true,
      claimedActorId: res.claimedActorId ?? null,
      room: cachedRoom,
      state: cachedState,
      status: getStatus(),
    };
  }

  async function submitAction({ revision, indexes, texts, custom } = {}) {
    const active = requireActiveRoom();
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
      },
    );
    applyIncomingRoomAndState(res.room, res.state, { forceHostSync: Boolean(res.dispatched) });
    if (res.dispatched && res.turnBatch) {
      handleTurnDispatched(res.turnBatch, res.state, res.room);
    }
    return {
      ok: true,
      dispatched: Boolean(res.dispatched),
      turnBatch: res.turnBatch || null,
      room: cachedRoom,
      state: cachedState,
      status: getStatus(),
    };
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
  }

  async function submitPlayerAction(payload = {}) {
    const active = requireActiveRoom();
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
  }

  async function notifyLocalStateUpdated(campaignId, nextState, source = 'gm-update') {
    if (!hasActiveRoom() || !config.serverUrl || !isHost()) return false;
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
      if (res && res.state && Number(res.state.revision) > Number(nextState.revision)) {
        const hostPath = ensureHostLocalCampaignPath(config.activeRoom.roomCode);
        if (hostPath) {
          try { writeExactState(hostPath, res.state); } catch { /* ignore */ }
        }
      }
      lastError = '';
      return true;
    } catch (err) {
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

    return {
      ok: true,
      serverUrl: config.serverUrl,
      nickname: config.nickname,
      clientId: config.clientId,
      connected: Boolean(config.serverUrl),
      wsConnected,
      serverHealth: cachedHealth,
      rooms: cachedRoomsList,
      lastError,
      lastDispatch: lastDispatchSummary,
      activeRoom: hasActiveRoom() ? {
        roomCode: config.activeRoom.roomCode,
        role: isHost() ? 'host' : 'player',
        isHost: isHost(),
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
  }

  if (autoReconnect && config.serverUrl && hasActiveRoom()) {
    pollRoomOnce().finally(() => {
      if (!disposed && hasActiveRoom()) connectRoomWs();
    });
  }

  return {
    getStatus,
    connectServer,
    refreshRoomsList,
    createRoom,
    joinRoom,
    leaveRoom,
    claimActor,
    submitAction,
    settleRound,
    setTurnMode,
    transferHost,
    submitRoomRoll,
    submitPlayerAction,
    notifyLocalStateUpdated,
    hasActiveRoom,
    isHost,
    getHostCampaignId,
    getMpCampaignId,
    getRemoteState,
    dispose,
  };
}
