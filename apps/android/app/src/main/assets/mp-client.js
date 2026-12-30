/**
 * Dynamic Hybrid Online/Offline Continuity & Multiplayer Sync Client (`mp-client.js` v2.1.0)
 *
 * Implements:
 * 1) Connect -> Auto-Sync Local Saves via `POST /api/sync/handshake` -> Server Takes Over (`🟢 云端挂载中`),
 *    mirroring every `state_updated` locally as a hot standby (`localOfflineDirty = false`).
 * 2) Disconnect -> Seamless Automatic Fallback to Local Offline Execution (`🟠 离线本地运行中`),
 *    marking local mutations `localOfflineDirty = true` without freezing gameplay.
 * 3) Reconnect (8s auto-heartbeat + 1-click manual reconnect) -> `POST /api/sync/handshake` ->
 *    Server backs up its old state to `DATA_DIR/backups/` first, adopts client's newer offline save,
 *    and seamlessly resumes server-hosted execution!
 * 4) Full Multiplayer Co-op & Phone-Host AI GM (`gmMode: "server-engine" | "host-dsh"`).
 */
import { corsFreeRequest, storageGetJson, storageSetJson } from './bridge.js';

const MP_STORAGE_KEY = 'standalone_multiplayer_v2';

function makeClientId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `mob-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function normalizeServerUrl(rawInput) {
  let s = String(rawInput || '').trim();
  if (!s) return '';
  if (!/^https?:\/\//i.test(s)) {
    s = `http://${s}`;
  }
  return s.replace(/\/+$/, '');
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

export function isNetworkUnreachableError(err) {
  if (!err) return false;
  if (err.status === 0 || err.status === 502 || err.status === 503 || err.status === 504) return true;
  return /NETWORK_ERROR|Failed to fetch|ECONNREFUSED|ETIMEDOUT|abort|unreachable|网络/i.test(
    String(err.message || err),
  );
}

export function createMultiplayerClient(callbacks = {}) {
  const saved = storageGetJson(MP_STORAGE_KEY, null) || {};
  const state = {
    serverUrl: normalizeServerUrl(saved.serverUrl || ''),
    lanUrl: normalizeServerUrl(saved.lanUrl || ''),
    publicUrl: normalizeServerUrl(saved.publicUrl || ''),
    nickname: String(saved.nickname || '移动端旅人').trim() || '移动端旅人',
    clientId: saved.clientId || makeClientId(),
    connectedHealth: null,
    activeRoom: saved.activeRoom || null, // { roomCode, playerToken, gmMode, campaignId }
    roomInfo: null,
    remoteState: null,
    wsConnected: false,
    offlineDetached: Boolean(saved.offlineDetached),
    lastSyncAction: '',
    lastBackupFile: '',
    gmStreamingText: '',
  };

  let ws = null;
  let pollTimer = null;
  let reconnectTimer = null;
  let consecutivePollFailures = 0;
  let reconnectingInFlight = false;
  let fastPollUntilMs = 0;
  const handledBatchIds = new Set();

  function persist() {
    storageSetJson(MP_STORAGE_KEY, {
      serverUrl: state.serverUrl,
      lanUrl: state.lanUrl,
      publicUrl: state.publicUrl,
      nickname: state.nickname,
      clientId: state.clientId,
      activeRoom: state.activeRoom,
      offlineDetached: state.offlineDetached,
    });
  }

  function saveImportedServerUrls({ lanUrl = '', publicUrl = '', activeUrl = '' } = {}) {
    if (lanUrl) state.lanUrl = normalizeServerUrl(lanUrl);
    if (publicUrl) state.publicUrl = normalizeServerUrl(publicUrl);
    const chosen = normalizeServerUrl(activeUrl || lanUrl || publicUrl || state.serverUrl);
    if (chosen) state.serverUrl = chosen;
    persist();
    emitUpdate('server-urls-imported');
    return getSnapshot();
  }

  function emitUpdate(reason = 'updated') {
    if (callbacks.onStatusChange) {
      callbacks.onStatusChange(getSnapshot(), reason);
    }
  }

  function isMultiplayerSession() {
    if (state.activeRoom?.sessionMode === 'multiplayer') return true;
    const members = Array.isArray(state.roomInfo?.members) ? state.roomInfo.members : [];
    return members.length > 1;
  }

  function getSnapshot() {
    const isHost = Boolean(
      state.roomInfo &&
      state.roomInfo.hostClientId &&
      state.roomInfo.hostClientId === state.clientId,
    );
    const inRoom = Boolean(state.activeRoom && state.activeRoom.roomCode && !state.offlineDetached);
    const mpSession = isMultiplayerSession();
    const hybridMode = state.offlineDetached && state.serverUrl
      ? 'offline-detached'
      : inRoom
        ? 'cloud-hosted'
        : 'pure-local';
    return {
      ...state,
      isHost,
      inRoom,
      isMultiplayerSession: mpSession,
      soloCloudSyncAllowed: !mpSession,
      hybridMode,
    };
  }

  function stopReconnectHeartbeat() {
    if (reconnectTimer) {
      clearInterval(reconnectTimer);
      reconnectTimer = null;
    }
  }

  function startReconnectHeartbeat() {
    stopReconnectHeartbeat();
    if (!state.serverUrl) return;
    reconnectTimer = setInterval(async () => {
      if (!state.offlineDetached || !state.serverUrl || reconnectingInFlight) return;
      try {
        await reconnectAndSyncNow({ silentOnFail: true });
      } catch {
        // stay in offline-detached mode quietly
      }
    }, 8000);
  }

  function enterOfflineDetachedMode(reason = 'network-drop') {
    if (state.offlineDetached) return;
    disconnectRealtime();
    state.offlineDetached = true;
    state.wsConnected = false;
    persist();
    startReconnectHeartbeat();
    if (callbacks.onOfflineDetached) {
      callbacks.onOfflineDetached(getSnapshot(), reason);
    }
    emitUpdate('offline-detached');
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
      timeoutMs: options.timeoutMs || 20000,
      fetchImpl: options.fetchImpl,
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
      if (options.autoDetachOnNetworkError && isNetworkUnreachableError(err)) {
        enterOfflineDetachedMode(err.message);
      }
      throw err;
    }
    return data;
  }

  async function performSyncHandshake({ activeCampaignId = '', campaigns = [], force = false, fetchImpl = undefined } = {}) {
    if (!state.serverUrl) {
      throw new Error('尚未配置远端服务端地址');
    }
    if (!force && isMultiplayerSession()) {
      return {
        ok: true,
        skippedReason: 'multiplayer-session-isolated',
        results: [],
        activeResult: null,
      };
    }
    const res = await apiCall('/api/sync/handshake', {
      method: 'POST',
      fetchImpl,
      body: {
        clientId: state.clientId,
        nickname: state.nickname,
        deviceKind: 'android-apk',
        activeCampaignId,
        campaigns,
      },
    });

    const results = Array.isArray(res.results) ? res.results : [];
    const pulledCampaigns = Array.isArray(res.pulledCampaigns) ? res.pulledCampaigns : [];
    const pulledRooms = Array.isArray(res.pulledRooms) ? res.pulledRooms : [];
    const combinedResults = results.length > 0
      ? results
      : (pulledCampaigns.length > 0 ? pulledCampaigns : pulledRooms);
    const activeRes =
      combinedResults.find((r) => activeCampaignId && r.campaignId === activeCampaignId) ||
      combinedResults.find((r) => res.activeRoomCode && r.roomCode === res.activeRoomCode) ||
      combinedResults.find((r) => r && r.roomCode && r.action !== 'skipped_multiplayer_session') ||
      combinedResults[0] ||
      null;

    state.offlineDetached = false;
    stopReconnectHeartbeat();

    if (activeRes && activeRes.roomCode) {
      state.activeRoom = {
        roomCode: activeRes.roomCode,
        playerToken: activeRes.playerToken || state.activeRoom?.playerToken || '',
        gmMode: activeRes.room?.gmMode || 'server-engine',
        campaignId: activeRes.campaignId || activeCampaignId || activeRes.state?.campaign?.id || '',
        sessionMode: 'solo',
      };
      state.lastSyncAction = activeRes.action || 'pulled_from_server';
      state.lastBackupFile = activeRes.backupFile || '';
      if (activeRes.state) {
        state.remoteState = activeRes.state;
      }
      if (activeRes.room) {
        state.roomInfo = activeRes.room;
      } else {
        try {
          const roomDetail = await apiCall(`/api/rooms/${encodeURIComponent(activeRes.roomCode)}`, { fetchImpl });
          if (roomDetail.room) state.roomInfo = roomDetail.room;
          if (roomDetail.state) state.remoteState = roomDetail.state;
        } catch {
          // ignore
        }
      }
      persist();
      connectRealtime();
    } else {
      persist();
    }

    if (callbacks.onSyncHandshakeCompleted) {
      callbacks.onSyncHandshakeCompleted(res, activeRes, getSnapshot());
    }
    emitUpdate('handshake-synced');
    return { ...res, activeResult: activeRes, vaultSlots: Array.isArray(res.vaultSlots) ? res.vaultSlots : [] };
  }

  async function reconnectAndSyncNow(options = {}) {
    if (!state.serverUrl) throw new Error('尚未配置服务端地址');
    if (reconnectingInFlight) return null;
    reconnectingInFlight = true;
    try {
      const health = await apiCall('/api/health', {
        timeoutMs: 6000,
        fetchImpl: options.fetchImpl,
      });
      state.connectedHealth = health;
      if (!isMultiplayerSession()) {
        const payload = callbacks.getLocalHandshakePayload
          ? callbacks.getLocalHandshakePayload()
          : { activeCampaignId: '', campaigns: [] };
        if (payload.campaigns && payload.campaigns.length > 0) {
          return await performSyncHandshake({
            ...payload,
            fetchImpl: options.fetchImpl,
          });
        }
      }
      state.offlineDetached = false;
      stopReconnectHeartbeat();
      persist();
      if (state.activeRoom?.roomCode) connectRealtime();
      emitUpdate('reconnected');
      return { ok: true, results: [] };
    } catch (err) {
      if (!options.silentOnFail) throw err;
      return null;
    } finally {
      reconnectingInFlight = false;
    }
  }

  async function testAndConnect(serverUrlInput, nicknameInput, options = {}) {
    const normalized = normalizeServerUrl(serverUrlInput);
    if (!normalized) {
      throw new Error('请输入有效的服务端地址（例如 203.0.113.10:19680）。');
    }
    state.serverUrl = normalized;
    if (nicknameInput && String(nicknameInput).trim()) {
      state.nickname = String(nicknameInput).trim().slice(0, 24);
    }
    const health = await apiCall('/api/health', { fetchImpl: options.fetchImpl });
    state.connectedHealth = health;
    state.offlineDetached = false;
    stopReconnectHeartbeat();
    persist();

    // Auto-sync local saves to Server AND pull server solo rooms/vault even when local device is brand-new (campaigns: [])!
    if (options.autoSync !== false) {
      const payload = callbacks.getLocalHandshakePayload
        ? callbacks.getLocalHandshakePayload()
        : { activeCampaignId: '', campaigns: [] };
      try {
        await performSyncHandshake({
          activeCampaignId: payload?.activeCampaignId || '',
          campaigns: Array.isArray(payload?.campaigns) ? payload.campaigns : [],
          fetchImpl: options.fetchImpl,
        });
      } catch (syncErr) {
        // Backward compatibility if connecting to an older server rejecting empty campaigns or lacking /api/sync/handshake
        if (syncErr.status !== 404 && syncErr.status !== 400) throw syncErr;
      }
    }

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
      clearTimeout(pollTimer);
      pollTimer = null;
    }
  }

  async function pollOnce() {
    if (!state.activeRoom?.roomCode || state.offlineDetached) return;
    try {
      const res = await apiCall(`/api/rooms/${encodeURIComponent(state.activeRoom.roomCode)}`, {
        timeoutMs: 10000,
      });
      consecutivePollFailures = 0;
      const prevRev = state.remoteState?.revision;
      const prevGmStatus = state.roomInfo?.gmStatus;
      const prevGmErr = state.roomInfo?.lastGmError;
      if (res.room) state.roomInfo = res.room;
      if (res.state) {
        state.remoteState = res.state;
        if (res.state.revision !== prevRev && callbacks.onRemoteStateUpdated) {
          fastPollUntilMs = 0;
          callbacks.onRemoteStateUpdated(res.state, res.room, 'poll');
        }
      }
      if (res.room && (res.room.gmStatus !== prevGmStatus || res.room.lastGmError !== prevGmErr || res.room.gmRunning)) {
        if (callbacks.onRemoteGmStatus) {
          callbacks.onRemoteGmStatus(res.room, 'poll');
        }
      }
      if (res.pendingDispatch) {
        handleIncomingTurnBatch(res.pendingDispatch);
      }
      emitUpdate('poll');
    } catch (pollErr) {
      if (isNetworkUnreachableError(pollErr)) {
        consecutivePollFailures += 1;
        if (consecutivePollFailures >= 3) {
          enterOfflineDetachedMode(pollErr.message);
        }
      }
    }
  }

  function scheduleNextPoll() {
    if (pollTimer) {
      clearTimeout(pollTimer);
      pollTimer = null;
    }
    if (!state.activeRoom?.roomCode || state.offlineDetached) return;
    const isBusy = Boolean(
      state.roomInfo?.gmRunning ||
      state.roomInfo?.gmStatus === 'running' ||
      Date.now() < fastPollUntilMs,
    );
    const delayMs = isBusy ? 1200 : 3000;
    pollTimer = setTimeout(async () => {
      await pollOnce();
      scheduleNextPoll();
    }, delayMs);
  }

  function triggerFastPollNow(durationMs = 75000) {
    fastPollUntilMs = Date.now() + durationMs;
    if (!state.activeRoom?.roomCode || state.offlineDetached) return;
    pollOnce().then(() => scheduleNextPoll());
  }

  async function handleIncomingTurnBatch(turnBatch) {
    if (!turnBatch || !turnBatch.batchId) return;
    if (handledBatchIds.has(turnBatch.batchId)) return;

    const snap = getSnapshot();
    const roomGmMode = state.roomInfo?.gmMode || state.activeRoom?.gmMode || 'server-engine';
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
    if (!state.serverUrl || !state.activeRoom?.roomCode || state.offlineDetached) return;

    const roomCode = state.activeRoom.roomCode;
    const token = state.activeRoom.playerToken || '';
    consecutivePollFailures = 0;

    scheduleNextPoll();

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
          consecutivePollFailures = 0;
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
    sessionMode = 'solo',
  } = {}) {
    const res = await apiCall('/api/rooms', {
      method: 'POST',
      body: {
        nickname: state.nickname,
        clientId: state.clientId,
        pin: String(pin || '').trim(),
        turnMode,
        gmMode,
        sessionMode,
        ...(presetId ? { presetId } : {}),
        ...(campaignState ? { state: campaignState } : {}),
      },
    });
    state.offlineDetached = false;
    stopReconnectHeartbeat();
    state.activeRoom = {
      roomCode: res.roomCode,
      playerToken: res.playerToken,
      gmMode: res.room?.gmMode || gmMode,
      campaignId: res.state?.campaign?.id || campaignState?.campaign?.id || '',
      sessionMode: sessionMode === 'multiplayer' ? 'multiplayer' : 'solo',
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
    state.offlineDetached = false;
    stopReconnectHeartbeat();
    state.activeRoom = {
      roomCode: res.roomCode || code,
      playerToken: res.playerToken || prevToken || '',
      gmMode: res.room?.gmMode || 'server-engine',
      campaignId: res.state?.campaign?.id || '',
      sessionMode: 'multiplayer',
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
    stopReconnectHeartbeat();
    state.offlineDetached = false;
    state.activeRoom = null;
    state.roomInfo = null;
    state.remoteState = null;
    state.gmStreamingText = '';
    persist();
    emitUpdate('room-left');
  }

  async function leaveRoom() {
    if (state.activeRoom?.roomCode && !state.offlineDetached) {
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
      autoDetachOnNetworkError: true,
    });
    state.roomInfo = res.room;
    state.remoteState = res.state;
    emitUpdate('claimed');
    return res;
  }

  async function submitAction({ revision, indexes = [], texts = [], custom = '', waitForGm = false }) {
    const code = state.activeRoom?.roomCode;
    if (!code) throw new Error('当前未加入联机房间。');
    fastPollUntilMs = Date.now() + 90000;
    const res = await apiCall(`/api/rooms/${encodeURIComponent(code)}/submit`, {
      method: 'POST',
      body: { revision, indexes, texts, custom, ...(waitForGm ? { waitForGm: true } : {}) },
      timeoutMs: 120000,
      autoDetachOnNetworkError: true,
    });
    if (res.room) state.roomInfo = res.room;
    if (res.state) state.remoteState = res.state;
    if (res.dispatched && res.turnBatch) {
      handleIncomingTurnBatch(res.turnBatch);
    }
    if (res.gmTriggered || res.gmRunning || res.dispatched) {
      scheduleNextPoll();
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
      autoDetachOnNetworkError: true,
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
      autoDetachOnNetworkError: true,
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
      autoDetachOnNetworkError: true,
    });
    if (res.room) state.roomInfo = res.room;
    if (res.state) state.remoteState = res.state;
    emitUpdate('remote-forge-world');
    return res;
  }

  async function manageRemoteScene(managePayload = {}) {
    const code = state.activeRoom?.roomCode;
    if (!code) throw new Error('当前未加入联机房间。');
    const res = await apiCall(`/api/rooms/${encodeURIComponent(code)}/scene-manage`, {
      method: 'POST',
      body: managePayload,
      autoDetachOnNetworkError: true,
    });
    if (res.room) state.roomInfo = res.room;
    if (res.state) state.remoteState = res.state;
    emitUpdate('remote-scene-managed');
    return res;
  }

  async function submitRemoteMapAction(mapPayload = {}) {
    const code = state.activeRoom?.roomCode;
    if (!code) throw new Error('当前未加入联机房间。');
    const res = await apiCall(`/api/rooms/${encodeURIComponent(code)}/map`, {
      method: 'POST',
      body: mapPayload,
      autoDetachOnNetworkError: true,
    });
    if (res.room) state.roomInfo = res.room;
    if (res.state) state.remoteState = res.state;
    emitUpdate('remote-map-action');
    return res;
  }

  async function renameRemoteRoom(renamePayload = {}) {
    const code = state.activeRoom?.roomCode;
    if (!code) throw new Error('当前未加入联机房间。');
    const res = await apiCall(`/api/rooms/${encodeURIComponent(code)}/rename`, {
      method: 'POST',
      body: renamePayload,
      autoDetachOnNetworkError: true,
    });
    if (res.room) state.roomInfo = res.room;
    if (res.state) state.remoteState = res.state;
    emitUpdate('remote-room-renamed');
    return res;
  }

  async function interactRemoteNpc(npcPayload = {}) {
    const code = state.activeRoom?.roomCode;
    if (!code) throw new Error('当前未加入联机房间。');
    const res = await apiCall(`/api/rooms/${encodeURIComponent(code)}/npc-interact`, {
      method: 'POST',
      body: npcPayload,
      autoDetachOnNetworkError: true,
    });
    if (res.room) state.roomInfo = res.room;
    if (res.state) state.remoteState = res.state;
    emitUpdate('remote-npc-interact');
    return res;
  }

  async function verifyRemoteDirectorPin(pin = '') {
    const code = state.activeRoom?.roomCode;
    if (!code) throw new Error('当前未加入联机房间。');
    return apiCall(`/api/rooms/${encodeURIComponent(code)}/director-auth`, {
      method: 'POST',
      body: { pin: String(pin || '') },
    });
  }

  async function setRemoteAutopilot(payload = {}) {
    const code = state.activeRoom?.roomCode;
    if (!code) throw new Error('当前未加入联机房间。');
    const res = await apiCall(`/api/rooms/${encodeURIComponent(code)}/autopilot`, {
      method: 'POST',
      body: payload,
      autoDetachOnNetworkError: true,
    });
    if (res.room) state.roomInfo = res.room;
    if (res.state) state.remoteState = res.state;
    emitUpdate('remote-autopilot');
    return res;
  }

  async function consumeRemoteAwayDigest(actorId = '') {
    const code = state.activeRoom?.roomCode;
    if (!code) throw new Error('当前未加入联机房间。');
    return apiCall(`/api/rooms/${encodeURIComponent(code)}/away-digest`, {
      method: 'POST',
      body: { actorId },
    });
  }

  async function claimRemoteTraitDraft(payload = {}) {
    const code = state.activeRoom?.roomCode;
    if (!code) throw new Error('当前未加入联机房间。');
    const res = await apiCall(`/api/rooms/${encodeURIComponent(code)}/trait-draft`, {
      method: 'POST',
      body: payload,
      autoDetachOnNetworkError: true,
    });
    if (res.room) state.roomInfo = res.room;
    if (res.state) state.remoteState = res.state;
    emitUpdate('remote-trait-draft');
    return res;
  }

  async function listVaultSlots(campaignId = '') {
    const qs = campaignId ? `?campaignId=${encodeURIComponent(campaignId)}` : '';
    const res = await apiCall(`/api/vault${qs}`);
    return Array.isArray(res.slots) ? res.slots : [];
  }

  async function saveVaultSlot({
    state: campaignState,
    campaignId = '',
    label = '',
    branchName = '',
    parentSlotId = '',
    slotKind = 'manual-save',
    mode = 'snapshot',
    targetSlotId = '',
  } = {}) {
    if (!campaignState || typeof campaignState !== 'object') {
      throw new Error('缺少可上传的跑团存档状态。');
    }
    return apiCall('/api/vault/save', {
      method: 'POST',
      body: {
        state: campaignState,
        campaignId: campaignId || campaignState.campaign?.id || '',
        label,
        branchName,
        parentSlotId,
        slotKind: mode === 'branch' ? 'parallel-branch' : slotKind,
        sourceDevice: 'android-apk',
        mode,
        ...(targetSlotId ? { targetSlotId } : {}),
      },
    });
  }

  async function downloadVaultSlot(slotId) {
    if (!slotId) throw new Error('缺少云端槽位 ID。');
    return apiCall(`/api/vault/${encodeURIComponent(slotId)}`);
  }

  async function deleteVaultSlot(slotId) {
    if (!slotId) throw new Error('缺少云端槽位 ID。');
    return apiCall(`/api/vault/${encodeURIComponent(slotId)}`, {
      method: 'DELETE',
    });
  }

  async function deleteRemoteRoom(targetCode = '') {
    const code = String(targetCode || state.activeRoom?.roomCode || '').trim().toUpperCase();
    if (!code) throw new Error('没有可删除的房间号。');
    const res = await apiCall(`/api/rooms/${encodeURIComponent(code)}`, {
      method: 'DELETE',
    });
    if (state.activeRoom?.roomCode === code) {
      leaveRoomLocalOnly();
    }
    return res;
  }

  async function forceSettle() {
    const code = state.activeRoom?.roomCode;
    if (!code) throw new Error('当前未加入联机房间。');
    const res = await apiCall(`/api/rooms/${encodeURIComponent(code)}/settle`, {
      method: 'POST',
      body: {},
      autoDetachOnNetworkError: true,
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
    if (!code || state.offlineDetached) return null;
    const res = await apiCall(`/api/rooms/${encodeURIComponent(code)}/state`, {
      method: 'POST',
      body: { state: updatedState, source },
      autoDetachOnNetworkError: true,
    });
    state.roomInfo = res.room;
    state.remoteState = res.state;
    emitUpdate('pushed-state');
    return res;
  }

  async function resumeSavedSessionIfAny() {
    if (!state.serverUrl) return false;
    if (state.offlineDetached) {
      startReconnectHeartbeat();
      try {
        await reconnectAndSyncNow({ silentOnFail: true });
        return !state.offlineDetached;
      } catch {
        return false;
      }
    }
    if (!state.activeRoom?.roomCode) return false;
    try {
      await apiCall('/api/health', { timeoutMs: 5000 });
      if (callbacks.getLocalHandshakePayload) {
        const payload = callbacks.getLocalHandshakePayload();
        if (payload.campaigns?.length > 0) {
          await performSyncHandshake(payload);
          return true;
        }
      }
      const res = await apiCall(`/api/rooms/${encodeURIComponent(state.activeRoom.roomCode)}`);
      state.roomInfo = res.room;
      state.remoteState = res.state;
      connectRealtime();
      emitUpdate('resumed');
      return true;
    } catch (err) {
      if (isNetworkUnreachableError(err)) {
        enterOfflineDetachedMode('startup-offline');
      } else {
        leaveRoomLocalOnly();
      }
      return false;
    }
  }

  return {
    getSnapshot,
    saveImportedServerUrls,
    testAndConnect,
    performSyncHandshake,
    reconnectAndSyncNow,
    enterOfflineDetachedMode,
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
    manageRemoteScene,
    submitRemoteMapAction,
    renameRemoteRoom,
    interactRemoteNpc,
    verifyRemoteDirectorPin,
    setRemoteAutopilot,
    consumeRemoteAwayDigest,
    claimRemoteTraitDraft,
    listVaultSlots,
    saveVaultSlot,
    downloadVaultSlot,
    deleteVaultSlot,
    deleteRemoteRoom,
    forceSettle,
    setTurnMode,
    pushAuthoritativeState,
    resumeSavedSessionIfAny,
    triggerFastPollNow,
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
