/**
 * Dual-Mode Remote Mega-Engine Hub & Multiplayer Sync Client (`mp-client.js`)
 *
 * Supports:
 * 1) 「🌐 直连服务端巨型引擎模式」 (`gmMode: "server-engine"`):
 *    Connects to any LAN, VPN/WireGuard tunnel, or Public Jump Host `dsh-trpg-server v2.0.0`
 *    (e.g. `203.0.113.10:19680` or `http://203.0.113.10/trpg-hub`), browsing/launching all 20
 *    campaigns on the remote server backend, streaming `gm_stream` + `state_updated` via WebSocket
 *    with automatic CORS-free native HTTP fallback polling!
 * 2) 「📱 手机直当联机房主 GM 模式」 (`gmMode: "host-mobile"`):
 *    Phone hosts a multiplayer room for teammates; when `turn_dispatched` arrives, the phone's
 *    built-in Autonomous AI GM Runner settles all teammates' actions and pushes updated `state`
 *    to `/api/rooms/:code/state`!
 */
import { corsFreeRequest, storageGetJson, storageSetJson } from './bridge.js';

const MP_STORAGE_KEY = 'standalone_multiplayer_v2';

function makeClientId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `mob-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Normalizes user-entered `IP:Port` or `http(s)://host[:port][/subpath]` cleanly.
 * Never embeds any private or hardcoded IP.
 */
export function normalizeServerUrl(rawInput) {
  let s = String(rawInput || '').trim();
  if (!s) return '';
  if (!/^https?:\/\//i.test(s)) {
    s = `http://${s}`;
  }
  s = s.replace(/\/+$/, '');
  return s;
}

export function buildWsUrl(baseUrl, queryParams = {}) {
  const clean = normalizeServerUrl(baseUrl);
  if (!clean) return '';
  const wsBase = clean.replace(/^http:\/\//i, 'ws://').replace(/^https:\/\//i, 'wss://');
  const qs = Object.entries(queryParams)
    .filter(([, v]) => v !== undefined && v !== null && String(v) !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`)
    .join('&');
  return `${wsBase}/ws${qs ? `?${qs}` : ''}`;
}

export function createMultiplayerClient(callbacks = {}) {
  const saved = storageGetJson(MP_STORAGE_KEY, null) || {};
  const state = {
    serverUrl: normalizeServerUrl(saved.serverUrl || ''),
    nickname: String(saved.nickname || '移动端旅人').trim() || '移动端旅人',
    clientId: saved.clientId || makeClientId(),
    connectedHealth: null,
    activeRoom: saved.activeRoom || null, // { roomCode, playerToken, gmMode }
    roomInfo: null,
    remoteState: null,
    wsConnected: false,
    gmStreamingText: '',
  };

  let ws = null;
  let pollTimer = null;
  const handledBatchIds = new Set();

  function persist() {
    storageSetJson(MP_STORAGE_KEY, {
      serverUrl: state.serverUrl,
      nickname: state.nickname,
      clientId: state.clientId,
      activeRoom: state.activeRoom,
    });
  }

  function emitUpdate(reason = 'updated') {
    if (callbacks.onStatusChange) {
      callbacks.onStatusChange(getSnapshot(), reason);
    }
  }

  function getSnapshot() {
    const isHost = Boolean(
      state.roomInfo &&
      state.roomInfo.hostClientId &&
      state.roomInfo.hostClientId === state.clientId,
    );
    return {
      ...state,
      isHost,
      inRoom: Boolean(state.activeRoom && state.activeRoom.roomCode),
    };
  }

  async function apiCall(pathSuffix, options = {}) {
    if (!state.serverUrl) {
      throw new Error('请先输入服务端地址（例如 203.0.113.10:19680 或 http://203.0.113.10/trpg-hub）。');
    }
    const headers = { ...(options.headers || {}) };
    if (state.activeRoom?.playerToken && !headers['x-player-token']) {
      headers['x-player-token'] = state.activeRoom.playerToken;
    }
    const resp = await corsFreeRequest({
      url: `${state.serverUrl}${pathSuffix}`,
      method: options.method || 'GET',
      headers,
      body: options.body,
      timeoutMs: options.timeoutMs || 25000,
    });
    let data = {};
    try {
      data = resp.json();
    } catch {
      data = { ok: false, message: resp.body || resp.error || `HTTP ${resp.status}` };
    }
    if (!resp.ok || data.ok === false) {
      const err = new Error(data.message || data.error || `服务端请求失败 (HTTP ${resp.status})`);
      err.status = resp.status;
      err.code = data.code || '';
      throw err;
    }
    return data;
  }

  async function testAndConnect(serverUrlInput, nicknameInput) {
    const normalized = normalizeServerUrl(serverUrlInput);
    if (!normalized) {
      throw new Error('请输入有效的服务端地址（例如 203.0.113.10:19680）。');
    }
    state.serverUrl = normalized;
    if (nicknameInput && String(nicknameInput).trim()) {
      state.nickname = String(nicknameInput).trim().slice(0, 24);
    }
    const health = await apiCall('/api/health');
    state.connectedHealth = health;
    persist();
    emitUpdate('connected');
    return health;
  }

  async function listRooms() {
    const res = await apiCall('/api/rooms');
    return Array.isArray(res.rooms) ? res.rooms : [];
  }

  async function fetchServerPresets() {
    try {
      const res = await apiCall('/api/presets');
      return Array.isArray(res.presets) ? res.presets : [];
    } catch {
      return [];
    }
  }

  async function getServerLlmConfig() {
    return apiCall('/api/llm-config');
  }

  async function saveServerLlmConfig(configPatch) {
    return apiCall('/api/llm-config', {
      method: 'POST',
      body: configPatch,
    });
  }

  async function checkServerLlmBalance() {
    return apiCall('/api/llm-balance');
  }

  function disconnectRealtime() {
    if (ws) {
      try {
        ws.onclose = null;
        ws.close();
      } catch {
        // ignore
      }
      ws = null;
    }
    state.wsConnected = false;
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  async function handleIncomingTurnBatch(turnBatch) {
    if (!turnBatch || !turnBatch.batchId) return;
    if (handledBatchIds.has(turnBatch.batchId)) return;

    const snap = getSnapshot();
    const roomGmMode = state.roomInfo?.gmMode || state.activeRoom?.gmMode || 'server-engine';
    // Only run phone-side Host GM if this phone is the Host AND room is NOT handled by server-engine!
    if (!snap.isHost || roomGmMode === 'server-engine') {
      return;
    }
    handledBatchIds.add(turnBatch.batchId);
    if (callbacks.onPhoneHostTurnDispatched) {
      callbacks.onPhoneHostTurnDispatched(turnBatch, snap);
    }
  }

  function connectRealtime() {
    disconnectRealtime();
    if (!state.serverUrl || !state.activeRoom?.roomCode) return;

    const roomCode = state.activeRoom.roomCode;
    const token = state.activeRoom.playerToken || '';

    // 3s CORS-free native HTTP fallback poll guarantees sync even when WS is blocked by NAT/proxy
    pollTimer = setInterval(async () => {
      if (!state.activeRoom?.roomCode) return;
      try {
        const res = await apiCall(`/api/rooms/${encodeURIComponent(state.activeRoom.roomCode)}`);
        if (res.room) state.roomInfo = res.room;
        if (res.state) {
          const prevRev = state.remoteState?.revision;
          state.remoteState = res.state;
          if (res.state.revision !== prevRev && callbacks.onRemoteStateUpdated) {
            callbacks.onRemoteStateUpdated(res.state, res.room, 'poll');
          }
        }
        if (res.pendingDispatch) {
          handleIncomingTurnBatch(res.pendingDispatch);
        }
        emitUpdate('poll');
      } catch {
        // ignore transient poll hiccup
      }
    }, 3000);

    if (typeof WebSocket === 'function') {
      try {
        const wsUrl = buildWsUrl(state.serverUrl, {
          room: roomCode,
          token,
          clientId: state.clientId,
        });
        ws = new WebSocket(wsUrl);
        ws.onopen = () => {
          state.wsConnected = true;
          emitUpdate('ws-open');
        };
        ws.onmessage = (evt) => {
          let msg = null;
          try {
            msg = JSON.parse(String(evt.data || '{}'));
          } catch {
            return;
          }
          if (!msg || typeof msg !== 'object') return;
          if (msg.room) state.roomInfo = msg.room;
          if (msg.type === 'state_updated' && msg.state) {
            state.remoteState = msg.state;
            state.gmStreamingText = '';
            if (callbacks.onRemoteStateUpdated) {
              callbacks.onRemoteStateUpdated(msg.state, msg.room || state.roomInfo, msg.source || 'ws');
            }
          } else if (msg.type === 'gm_stream') {
            state.gmStreamingText = msg.done ? '' : String(msg.content || msg.text || '');
            if (callbacks.onRemoteGmStream) {
              callbacks.onRemoteGmStream(msg);
            }
          } else if (msg.type === 'turn_dispatched' && msg.turnBatch) {
            if (msg.state) state.remoteState = msg.state;
            handleIncomingTurnBatch(msg.turnBatch);
          } else if (msg.type === 'room_closed') {
            leaveRoomLocalOnly();
            if (callbacks.onRoomClosed) callbacks.onRoomClosed(roomCode);
          }
          emitUpdate(msg.type || 'ws-msg');
        };
        ws.onclose = () => {
          state.wsConnected = false;
          emitUpdate('ws-close');
        };
        ws.onerror = () => {
          state.wsConnected = false;
        };
      } catch {
        state.wsConnected = false;
      }
    }
  }

  async function createRoom({
    campaignState = null,
    presetId = '',
    pin = '',
    turnMode = 'all-ready',
    gmMode = 'server-engine',
  } = {}) {
    const res = await apiCall('/api/rooms', {
      method: 'POST',
      body: {
        nickname: state.nickname,
        clientId: state.clientId,
        pin: String(pin || '').trim(),
        turnMode,
        gmMode,
        ...(presetId ? { presetId } : {}),
        ...(campaignState ? { state: campaignState } : {}),
      },
    });
    state.activeRoom = {
      roomCode: res.roomCode,
      playerToken: res.playerToken,
      gmMode: res.room?.gmMode || gmMode,
    };
    state.roomInfo = res.room;
    state.remoteState = res.state;
    persist();
    connectRealtime();
    emitUpdate('room-created');
    return res;
  }

  async function joinRoom({ roomCode, pin = '' }) {
    const code = String(roomCode || '').trim().toUpperCase();
    if (!code) throw new Error('请输入房间号。');
    const prevToken = state.activeRoom?.roomCode === code ? state.activeRoom.playerToken : undefined;
    const res = await apiCall(`/api/rooms/${encodeURIComponent(code)}/join`, {
      method: 'POST',
      body: {
        nickname: state.nickname,
        clientId: state.clientId,
        pin: String(pin || '').trim(),
        ...(prevToken ? { playerToken: prevToken } : {}),
      },
    });
    state.activeRoom = {
      roomCode: res.roomCode,
      playerToken: res.playerToken,
      gmMode: res.room?.gmMode || 'server-engine',
    };
    state.roomInfo = res.room;
    state.remoteState = res.state;
    persist();
    connectRealtime();
    emitUpdate('room-joined');
    return res;
  }

  function leaveRoomLocalOnly() {
    disconnectRealtime();
    state.activeRoom = null;
    state.roomInfo = null;
    state.remoteState = null;
    state.gmStreamingText = '';
    persist();
    emitUpdate('room-left');
  }

  async function leaveRoom() {
    if (state.activeRoom?.roomCode) {
      try {
        await apiCall(`/api/rooms/${encodeURIComponent(state.activeRoom.roomCode)}/leave`, {
          method: 'POST',
          body: {},
        });
      } catch {
        // ignore network error on leave
      }
    }
    leaveRoomLocalOnly();
  }

  async function claimCharacter(payload) {
    const code = state.activeRoom?.roomCode;
    if (!code) throw new Error('当前未加入联机房间。');
    const res = await apiCall(`/api/rooms/${encodeURIComponent(code)}/claim`, {
      method: 'POST',
      body: payload,
    });
    state.roomInfo = res.room;
    state.remoteState = res.state;
    emitUpdate('claimed');
    return res;
  }

  async function submitAction({ revision, indexes = [], texts = [], custom = '' }) {
    const code = state.activeRoom?.roomCode;
    if (!code) throw new Error('当前未加入联机房间。');
    const res = await apiCall(`/api/rooms/${encodeURIComponent(code)}/submit`, {
      method: 'POST',
      body: { revision, indexes, texts, custom },
    });
    state.roomInfo = res.room;
    state.remoteState = res.state;
    if (res.dispatched && res.turnBatch) {
      handleIncomingTurnBatch(res.turnBatch);
    }
    emitUpdate('submitted');
    return res;
  }

  async function submitRemoteManualRoll(rollInput = {}) {
    const code = state.activeRoom?.roomCode;
    if (!code) throw new Error('当前未加入联机房间。');
    const res = await apiCall(`/api/rooms/${encodeURIComponent(code)}/roll`, {
      method: 'POST',
      body: rollInput,
    });
    if (res.room) state.roomInfo = res.room;
    if (res.state) state.remoteState = res.state;
    emitUpdate('remote-rolled');
    return res;
  }

  async function submitRemotePlayerAction(actionPayload = {}) {
    const code = state.activeRoom?.roomCode;
    if (!code) throw new Error('当前未加入联机房间。');
    const res = await apiCall(`/api/rooms/${encodeURIComponent(code)}/player-action`, {
      method: 'POST',
      body: actionPayload,
    });
    if (res.room) state.roomInfo = res.room;
    if (res.state) state.remoteState = res.state;
    emitUpdate('remote-player-action');
    return res;
  }

  async function submitRemoteForgeWorld(forgePayload = {}) {
    const code = state.activeRoom?.roomCode;
    if (!code) throw new Error('当前未加入联机房间。');
    const res = await apiCall(`/api/rooms/${encodeURIComponent(code)}/forge-world`, {
      method: 'POST',
      body: forgePayload,
    });
    if (res.room) state.roomInfo = res.room;
    if (res.state) state.remoteState = res.state;
    emitUpdate('remote-forge-world');
    return res;
  }

  async function forceSettle() {
    const code = state.activeRoom?.roomCode;
    if (!code) throw new Error('当前未加入联机房间。');
    const res = await apiCall(`/api/rooms/${encodeURIComponent(code)}/settle`, {
      method: 'POST',
      body: {},
    });
    state.roomInfo = res.room;
    state.remoteState = res.state;
    if (res.turnBatch) handleIncomingTurnBatch(res.turnBatch);
    emitUpdate('settled');
    return res;
  }

  async function setTurnMode(turnMode) {
    const code = state.activeRoom?.roomCode;
    if (!code) throw new Error('当前未加入联机房间。');
    const res = await apiCall(`/api/rooms/${encodeURIComponent(code)}/mode`, {
      method: 'POST',
      body: { turnMode },
    });
    state.roomInfo = res.room;
    emitUpdate('mode-changed');
    return res;
  }

  async function pushAuthoritativeState(updatedState, source = 'mobile-host-gm') {
    const code = state.activeRoom?.roomCode;
    if (!code) return null;
    const res = await apiCall(`/api/rooms/${encodeURIComponent(code)}/state`, {
      method: 'POST',
      body: { state: updatedState, source },
    });
    state.roomInfo = res.room;
    state.remoteState = res.state;
    emitUpdate('pushed-state');
    return res;
  }

  async function resumeSavedSessionIfAny() {
    if (!state.serverUrl || !state.activeRoom?.roomCode) return false;
    try {
      await apiCall('/api/health');
      const res = await apiCall(`/api/rooms/${encodeURIComponent(state.activeRoom.roomCode)}`);
      state.roomInfo = res.room;
      state.remoteState = res.state;
      connectRealtime();
      emitUpdate('resumed');
      return true;
    } catch {
      leaveRoomLocalOnly();
      return false;
    }
  }

  return {
    getSnapshot,
    testAndConnect,
    listRooms,
    fetchServerPresets,
    getServerLlmConfig,
    saveServerLlmConfig,
    checkServerLlmBalance,
    createRoom,
    joinRoom,
    leaveRoom,
    claimCharacter,
    submitAction,
    submitRemoteManualRoll,
    submitRemotePlayerAction,
    submitRemoteForgeWorld,
    forceSettle,
    setTurnMode,
    pushAuthoritativeState,
    resumeSavedSessionIfAny,
  };
}

export function formatMultiplayerBatchPrompt(turnBatch) {
  const subs = Array.isArray(turnBatch?.submissions) ? turnBatch.submissions : [];
  const lines = [
    `【跑团台 · 联机小队行动】房间 ${turnBatch?.roomCode || ''} · 本拍全队表态汇总`,
    `场景：${turnBatch?.act ? `${turnBatch.act} · ` : ''}${turnBatch?.sceneTitle || ''}`,
    '各玩家本拍行动：',
  ];
  for (const sub of subs) {
    const who = sub.actorName ? `${sub.nickname}（扮演：${sub.actorName}）` : sub.nickname;
    const picked = Array.isArray(sub.texts) && sub.texts.length ? sub.texts.join('；') : '';
    const custom = sub.custom ? `自定义：${sub.custom}` : '';
    lines.push(`- ${who}：${[picked, custom].filter(Boolean).join(' ＋ ') || '观望待命'}`);
  }
  lines.push('请综合所有在场队友的行动推进下一拍剧情，调用 trpg_update 更新角色与新场景（含 context、partyBeats、choices 与等长 choiceContexts），并输出正式剧场分镜正文！');
  return lines.join('\n');
}
