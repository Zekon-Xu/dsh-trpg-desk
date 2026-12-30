import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createHash, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';

import { apply as applyTrpgDesk, requestIsSameOrigin, resolveDataPaths } from '../packages/dsh-trpg-desk/index.js';
import { apply as applyStarfieldHud } from '../packages/starfield-hud/index.js';
import { ensureCatalog, listCampaigns } from '../packages/dsh-trpg-desk/campaigns.js';
import { atomicWriteJson, writeState } from '../packages/dsh-trpg-desk/engine.js';
import { normalizeServerUrl } from '../packages/dsh-trpg-desk/mp-host.js';
import { parseSafeProvidersFromPatchYaml } from '../packages/dsh-trpg-desk/model-config.js';
import { createTrpgServer } from '../server/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const PKG_TRPG = path.join(REPO_ROOT, 'packages', 'dsh-trpg-desk');
const PKG_HUD = path.join(REPO_ROOT, 'packages', 'starfield-hud');

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

/* -------------------------------------------------------------------------- */
/* Test Harness: Mock DSH Host Context + Real Local HTTP Router               */
/* -------------------------------------------------------------------------- */

async function createPluginHarness(options = {}) {
  const tempDir = options.dataDir || fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-trpg-test-'));
  const statePath = options.statePath || path.join(tempDir, 'campaign.json');

  const tools = new Map();
  const routes = new Map();
  const disposers = [];
  const agentsList = [];
  const systemSections = [];
  const skills = [];

  const optionalServices = new Map();
  if (options.llm) optionalServices.set('llm', options.llm);
  if (options.agentDefaultModel) optionalServices.set('agentDefaultModel', options.agentDefaultModel);

  const ctx = {
    get(name) {
      if (optionalServices.has(name)) return optionalServices.get(name);
      return ctx[name];
    },
    effect(fn) {
      const cleanup = fn();
      if (typeof cleanup === 'function') disposers.push(cleanup);
    },
    tools: {
      register(toolDef) {
        tools.set(toolDef.name, toolDef);
      },
    },
    webServer: {
      register(routeDef) {
        routes.set(routeDef.path, routeDef);
      },
    },
    agents: {
      get(id) {
        return agentsList.find((a) => a.id === id) || null;
      },
      list() {
        return agentsList.slice();
      },
    },
    systemPrompt: {
      section(sec) {
        systemSections.push(sec);
      },
    },
    skills: {
      register(skillDef) {
        skills.push(skillDef);
      },
    },
  };

  applyTrpgDesk(ctx, {
    statePath,
    dshHomeDir: options.dshHomeDir,
    updaterOptions: options.updaterOptions,
    autoReconnect: options.autoReconnect ?? false,
  });

  const server = http.createServer(async (req, res) => {
    const urlObj = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
    const route = routes.get(urlObj.pathname);
    if (!route) {
      res.statusCode = 404;
      res.end(JSON.stringify({ code: 'NOT_FOUND' }));
      return;
    }
    if (typeof route.handler === 'function') {
      await route.handler(req, res);
      return;
    }
    if (typeof route.resource === 'function') {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const bodyBuf = Buffer.concat(chunks);
      const fetchReq = new Request(urlObj.toString(), {
        method: req.method,
        headers: req.headers,
        body: req.method === 'GET' || req.method === 'HEAD' ? undefined : bodyBuf,
      });
      const response = await route.resource(fetchReq);
      res.statusCode = response.status;
      response.headers.forEach((value, key) => {
        res.setHeader(key, value);
      });
      const arrayBuf = await response.arrayBuffer();
      res.end(Buffer.from(arrayBuf));
    }
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  function addMockAgent(id = `session-${randomUUID().slice(0, 8)}`, initialModel = null) {
    const followups = [];
    const modelSelections = [];
    let currentSelection = initialModel
      ? { ...initialModel }
      : { provider: 'deepseek', model: 'deepseek-flash', reasoningEffort: 'high' };

    const agent = {
      id,
      status: 'idle',
      session: { header: { cwd: tempDir, createdAt: Date.now() } },
      model: {
        current() {
          return currentSelection ? { ...currentSelection } : undefined;
        },
        select(nextSel) {
          currentSelection = { ...nextSel };
          modelSelections.push({ ...nextSel });
        },
      },
      modelSelections,
      setRawSelection(sel) {
        currentSelection = sel ? { ...sel } : null;
      },
      followups,
      followup(msg) {
        followups.push({
          ...msg,
          _observedModelAtFollowup: currentSelection ? { ...currentSelection } : null,
        });
      },
    };
    agentsList.push(agent);
    return agent;
  }

  async function requestJson(pathname, init = {}) {
    const method = init.method || 'GET';
    const headers = { ...(init.headers || {}) };
    let body;
    if (init.body !== undefined) {
      if (!headers['content-type']) headers['content-type'] = 'application/json';
      body = typeof init.body === 'string' ? init.body : JSON.stringify(init.body);
    }
    const res = await fetch(`${baseUrl}${pathname}`, { method, headers, body });
    const data = await res.json();
    return { status: res.status, data, headers: res.headers };
  }

  async function cleanup() {
    for (const dispose of disposers.reverse()) {
      try { dispose(); } catch { /* ignore */ }
    }
    await new Promise((resolve) => server.close(resolve));
    if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
    if (!options.keepTempDir) {
      try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch { /* ignore */ }
    }
  }

  return {
    tempDir,
    statePath,
    baseUrl,
    tools,
    routes,
    systemSections,
    skills,
    addMockAgent,
    requestJson,
    cleanup,
  };
}

/* -------------------------------------------------------------------------- */
/* Lightweight Mock Multiplayer HTTP + RFC 6455 WS Server                     */
/* -------------------------------------------------------------------------- */

function buildServerWsFrame(opcode, payloadBuf) {
  const payload = Buffer.isBuffer(payloadBuf) ? payloadBuf : Buffer.from(payloadBuf || '', 'utf8');
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | opcode;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

async function createMockMpHub() {
  const rooms = new Map();
  const wsClients = new Map(); // roomCode -> Set<Socket>
  const rawSockets = new Set();

  function broadcast(roomCode, payload) {
    const set = wsClients.get(roomCode);
    if (!set) return;
    const frame = buildServerWsFrame(0x1, Buffer.from(JSON.stringify(payload), 'utf8'));
    for (const sock of set) {
      if (!sock.destroyed) sock.write(frame);
    }
  }

  function publicRoom(room) {
    const submittedIds = new Set(room.currentRound.submissions.map((s) => s.clientId));
    return {
      roomCode: room.roomCode,
      title: (room.state && room.state.campaign && room.state.campaign.title) || '联机测试团',
      hasPin: Boolean(room.pin),
      turnMode: room.turnMode,
      hostClientId: room.hostClientId,
      hostNickname: (room.members.find((m) => m.clientId === room.hostClientId) || {}).nickname || '房主',
      hostOnline: true,
      playerCount: room.members.length,
      onlineCount: room.members.filter((m) => m.online).length,
      revision: room.state ? room.state.revision : 1,
      sceneTitle: (room.state && room.state.scene && room.state.scene.title) || '',
      members: room.members.map((m) => ({
        clientId: m.clientId,
        nickname: m.nickname,
        role: m.role,
        claimedActorId: m.claimedActorId,
        online: m.online,
        ready: submittedIds.has(m.clientId),
      })),
      currentRound: room.currentRound,
      lastTurnBatch: room.lastTurnBatch,
    };
  }

  const server = http.createServer(async (req, res) => {
    const urlObj = new URL(req.url || '/', 'http://127.0.0.1');
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {};
    const send = (code, obj) => {
      res.statusCode = code;
      res.setHeader('content-type', 'application/json; charset=utf-8');
      res.end(JSON.stringify(obj));
    };

    if (req.method === 'GET' && urlObj.pathname === '/api/health') {
      send(200, { ok: true, service: 'dsh-trpg-server', version: '1.2.0', uptimeSec: 5, roomCount: rooms.size, onlineCount: 2 });
      return;
    }

    if (req.method === 'GET' && urlObj.pathname === '/api/rooms') {
      send(200, { ok: true, rooms: Array.from(rooms.values()).map(publicRoom) });
      return;
    }

    if (req.method === 'POST' && urlObj.pathname === '/api/rooms') {
      const roomCode = 'RM8899';
      const playerToken = `tok-host-${randomUUID().slice(0, 8)}`;
      const room = {
        roomCode,
        pin: body.pin || '',
        turnMode: body.turnMode || 'all-ready',
        hostClientId: body.clientId,
        members: [{
          clientId: body.clientId,
          nickname: body.nickname || 'Host',
          role: 'host',
          playerToken,
          claimedActorId: null,
          online: true,
        }],
        state: body.state || { schemaVersion: 1, revision: 1, campaign: { id: 'mp-1', title: 'Mock' }, scene: { choices: [] }, party: [], choiceHistory: [] },
        currentRound: { revision: (body.state && body.state.revision) || 1, submissions: [], dispatchedAt: null },
        lastTurnBatch: null,
      };
      rooms.set(roomCode, room);
      send(201, { ok: true, roomCode, playerToken, role: 'host', room: publicRoom(room), state: room.state });
      return;
    }

    const m = urlObj.pathname.match(/^\/api\/rooms\/([A-Z0-9_-]+)(?:\/([a-z-]+))?$/i);
    if (!m) {
      send(404, { ok: false, code: 'NOT_FOUND' });
      return;
    }
    const code = m[1].toUpperCase();
    const sub = m[2] || '';
    const room = rooms.get(code);
    if (!room) {
      send(404, { ok: false, code: 'ROOM_NOT_FOUND' });
      return;
    }
    const token = String(req.headers['x-player-token'] || '');
    const caller = room.members.find((mem) => mem.playerToken === token) || null;

    if (req.method === 'GET' && !sub) {
      send(200, { ok: true, room: publicRoom(room), state: room.state, pendingDispatch: room.lastTurnBatch });
      return;
    }

    if (req.method === 'POST' && sub === 'join') {
      let member = room.members.find((mem) => mem.clientId === body.clientId);
      if (!member) {
        member = {
          clientId: body.clientId,
          nickname: body.nickname || 'Player',
          role: 'player',
          playerToken: `tok-pl-${randomUUID().slice(0, 8)}`,
          claimedActorId: null,
          online: true,
        };
        room.members.push(member);
      }
      broadcast(code, { type: 'room_updated', room: publicRoom(room) });
      send(200, { ok: true, roomCode: code, playerToken: member.playerToken, member, room: publicRoom(room), state: room.state });
      return;
    }

    if (!caller) {
      send(401, { ok: false, code: 'UNAUTHORIZED' });
      return;
    }

    if (req.method === 'POST' && sub === 'claim') {
      if (body.createCharacter && body.createCharacter.name) {
        if (!Array.isArray(room.state.party)) room.state.party = [];
        const newId = `ally-${room.state.party.length + 1}`;
        room.state.party.push({ id: newId, name: body.createCharacter.name, role: body.createCharacter.role || '同伴', hp: 10, maxHp: 10 });
        room.state.revision = (room.state.revision || 0) + 1;
        room.currentRound.revision = room.state.revision;
        caller.claimedActorId = newId;
        broadcast(code, { type: 'state_updated', room: publicRoom(room), state: room.state });
      } else {
        caller.claimedActorId = body.actorId;
      }
      broadcast(code, { type: 'room_updated', room: publicRoom(room) });
      send(200, { ok: true, claimedActorId: caller.claimedActorId, room: publicRoom(room), state: room.state });
      return;
    }

    if (req.method === 'POST' && sub === 'submit') {
      if (Number(body.revision) !== room.state.revision) {
        send(409, { ok: false, code: 'CHOICE_STALE', message: 'Stale revision' });
        return;
      }
      const actorName = caller.claimedActorId === 'pc'
        ? ((room.state.player && room.state.player.name) || '主角')
        : (((room.state.party || []).find((p) => p.id === caller.claimedActorId) || {}).name || '');
      const entry = {
        clientId: caller.clientId,
        nickname: caller.nickname,
        actorId: caller.claimedActorId,
        actorName,
        indexes: body.indexes || [],
        texts: body.texts || [],
        custom: body.custom || '',
      };
      room.currentRound.submissions = room.currentRound.submissions.filter((s) => s.clientId !== caller.clientId);
      room.currentRound.submissions.push(entry);

      const claimedMembers = room.members.filter((mem) => mem.online && mem.claimedActorId);
      const allReady = room.turnMode === 'instant'
        || (claimedMembers.length > 0 && claimedMembers.every((mem) => room.currentRound.submissions.some((s) => s.clientId === mem.clientId)));

      let batch = null;
      if (allReady) {
        batch = {
          batchId: `batch-${randomUUID().slice(0, 8)}`,
          roomCode: code,
          revision: room.state.revision,
          act: (room.state.scene && room.state.scene.act) || '',
          sceneTitle: (room.state.scene && room.state.scene.title) || '',
          submissions: room.currentRound.submissions.slice(),
        };
        if (!Array.isArray(room.state.choiceHistory)) room.state.choiceHistory = [];
        const hist = {
          id: `choice-${room.state.choiceHistory.length + 1}`,
          seq: room.state.choiceHistory.length + 1,
          batchId: batch.batchId,
          text: batch.submissions.map((s) => `${s.nickname}:${(s.texts || []).join(',')}${s.custom || ''}`).join(' | '),
          source: 'multiplayer',
          time: new Date().toISOString(),
        };
        room.state.choiceHistory.push(hist);
        room.state.pendingChoice = { ...hist, atRevision: room.state.revision };
        room.lastTurnBatch = batch;
        room.currentRound.submissions = [];
        broadcast(code, { type: 'turn_dispatched', room: publicRoom(room), state: room.state, turnBatch: batch });
      } else {
        broadcast(code, { type: 'submission_updated', room: publicRoom(room) });
      }
      send(200, { ok: true, dispatched: Boolean(batch), turnBatch: batch, room: publicRoom(room), state: room.state });
      return;
    }

    if (req.method === 'POST' && sub === 'settle') {
      const batch = {
        batchId: `batch-${randomUUID().slice(0, 8)}`,
        roomCode: code,
        revision: room.state.revision,
        act: (room.state.scene && room.state.scene.act) || '',
        sceneTitle: (room.state.scene && room.state.scene.title) || '',
        submissions: room.currentRound.submissions.slice(),
      };
      room.lastTurnBatch = batch;
      room.currentRound.submissions = [];
      broadcast(code, { type: 'turn_dispatched', room: publicRoom(room), state: room.state, turnBatch: batch });
      send(200, { ok: true, dispatched: true, turnBatch: batch, room: publicRoom(room), state: room.state });
      return;
    }

    if (req.method === 'POST' && sub === 'mode') {
      room.turnMode = body.turnMode;
      broadcast(code, { type: 'room_updated', room: publicRoom(room) });
      send(200, { ok: true, room: publicRoom(room) });
      return;
    }

    if (req.method === 'POST' && sub === 'transfer-host') {
      room.hostClientId = body.targetClientId;
      for (const mem of room.members) {
        mem.role = mem.clientId === body.targetClientId ? 'host' : 'player';
      }
      broadcast(code, { type: 'room_updated', room: publicRoom(room) });
      send(200, { ok: true, room: publicRoom(room) });
      return;
    }

    if (req.method === 'POST' && sub === 'state') {
      room.state = body.state;
      room.currentRound = { revision: room.state.revision, submissions: [], dispatchedAt: null };
      room.lastTurnBatch = null;
      broadcast(code, { type: 'state_updated', room: publicRoom(room), state: room.state, source: body.source });
      send(200, { ok: true, room: publicRoom(room), state: room.state });
      return;
    }

    if (req.method === 'POST' && sub === 'leave') {
      caller.online = false;
      broadcast(code, { type: 'room_updated', room: publicRoom(room) });
      send(200, { ok: true, room: publicRoom(room) });
      return;
    }

    send(404, { ok: false, code: 'UNKNOWN_SUB' });
  });

  server.on('connection', (sock) => {
    rawSockets.add(sock);
    sock.on('close', () => rawSockets.delete(sock));
  });

  server.on('upgrade', (req, socket) => {
    const urlObj = new URL(req.url || '/', 'http://127.0.0.1');
    const roomCode = (urlObj.searchParams.get('room') || '').toUpperCase();
    const room = rooms.get(roomCode);
    const key = req.headers['sec-websocket-key'];
    if (!room || !key) {
      socket.destroy();
      return;
    }
    const accept = createHash('sha1').update(key + WS_GUID).digest('base64');
    socket.write([
      'HTTP/1.1 101 Switching Protocols',
      'Upgrade: websocket',
      'Connection: Upgrade',
      `Sec-WebSocket-Accept: ${accept}`,
      '\r\n',
    ].join('\r\n'));

    if (!wsClients.has(roomCode)) wsClients.set(roomCode, new Set());
    wsClients.get(roomCode).add(socket);
    socket.on('close', () => {
      const set = wsClients.get(roomCode);
      if (set) set.delete(socket);
    });
    socket.on('error', () => {});

    const hello = {
      type: 'hello',
      room: publicRoom(room),
      state: room.state,
      turnBatch: room.lastTurnBatch,
    };
    socket.write(buildServerWsFrame(0x1, Buffer.from(JSON.stringify(hello), 'utf8')));
  });

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;

  return {
    url: `http://127.0.0.1:${port}`,
    hostPort: `127.0.0.1:${port}`,
    rooms,
    broadcast,
    async close() {
      for (const s of rawSockets) s.destroy();
      rawSockets.clear();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}

/* -------------------------------------------------------------------------- */
/* 1. Manifests, ModuleLoader Client Bundles & Desensitization                */
/* -------------------------------------------------------------------------- */

test('package manifests, compatibility engines, fonts, and zero sensitive/story leakage', async () => {
  const trpgPkg = JSON.parse(fs.readFileSync(path.join(PKG_TRPG, 'package.json'), 'utf8'));
  const hudPkg = JSON.parse(fs.readFileSync(path.join(PKG_HUD, 'package.json'), 'utf8'));

  assert.equal(trpgPkg.name, '@local/dsh-trpg-desk');
  assert.equal(trpgPkg.version, '2.3.2');
  assert.equal(trpgPkg.engines.dsh, '>=0.3.0-rc.2 <0.5.0');
  assert.ok(trpgPkg.files.includes('model-config.js'), 'dsh-trpg-desk must bundle model-config.js');
  assert.ok(trpgPkg.files.includes('updater.js'), 'dsh-trpg-desk must bundle updater.js');
  assert.ok(!trpgPkg.files.some((f) => f.includes('data')), 'dsh-trpg-desk must not bundle data/');
  assert.equal(fs.existsSync(path.join(PKG_TRPG, 'data')), false);

  // Verify zero leftover "战争迷雾" wording across plugin files (replaced with "底牌档案")
  for (const fname of ['index.js', 'engine.js', 'campaigns.js', 'client.js', 'updater.js', 'README.md']) {
    const txt = fs.readFileSync(path.join(PKG_TRPG, fname), 'utf8');
    assert.equal(txt.includes('战争迷雾'), false, `${fname} must not contain old 战争迷雾 label`);
  }

  assert.equal(hudPkg.name, '@local/starfield-hud');
  assert.equal(hudPkg.version, '1.1.1');
  assert.equal(hudPkg.engines.dsh, '>=0.3.0-rc.2 <0.5.0');

  const trpgPatch = fs.readFileSync(path.join(PKG_TRPG, 'cordis.patch.yml'), 'utf8');
  assert.match(trpgPatch, /id:\s*dsh-trpg-desk/);
  assert.match(trpgPatch, /name:\s*'@local\/dsh-trpg-desk'/);

  const hudPatch = fs.readFileSync(path.join(PKG_HUD, 'cordis.patch.yml'), 'utf8');
  assert.match(hudPatch, /id:\s*starfield-hud/);
  assert.match(hudPatch, /name:\s*'@local\/starfield-hud'/);

  assert.equal(typeof applyStarfieldHud, 'function');
  assert.ok(fs.existsSync(path.join(PKG_TRPG, 'fonts', 'maple-mono-cn-semi.bin')));
  assert.ok(fs.existsSync(path.join(PKG_TRPG, 'fonts', 'maple-mono-cn-semi.meta.json')));

  // Verify both client.js bundles use window.__ModuleLoader__.load with zero ES import statements
  for (const [pkgDir, expectedId] of [[PKG_TRPG, '@local/dsh-trpg-desk'], [PKG_HUD, '@local/starfield-hud']]) {
    const clientCode = fs.readFileSync(path.join(pkgDir, 'client.js'), 'utf8');
    assert.equal(/^\s*import\s+/m.test(clientCode), false, `${expectedId} client.js must not use browser ES import`);
    let loadedDef = null;
    const sandboxFn = new Function('window', clientCode);
    sandboxFn({
      __ModuleLoader__: {
        load(def) {
          loadedDef = def;
        },
      },
    });
    assert.ok(loadedDef, `${expectedId} must call window.__ModuleLoader__.load`);
    assert.equal(loadedDef.id, expectedId);
    const mockReact = {
      createElement: (...args) => ({ args }),
      useCallback: (fn) => fn,
      useEffect: () => {},
      useState: (init) => [typeof init === 'function' ? init() : init, () => {}],
    };
    const pluginExports = loadedDef.factory((mod) => {
      assert.equal(mod, 'react');
      return mockReact;
    });
    assert.equal(typeof pluginExports.apply, 'function');
    assert.ok(Array.isArray(pluginExports.inject));
  }

  // UTF-16 code arrays for strict machine/path/IP/host/user desensitization (0 private leaks)
  const forbiddenCodeArrays = [
    [76, 65, 78, 50, 52, 56],
    [76, 65, 78, 50, 53, 51],
    [51, 57, 46, 49, 48, 54],
    [49, 57, 50, 46, 49, 54, 56, 46, 51, 49],
    [49, 48, 46, 54, 54, 46],
    [97, 105, 49, 57, 54],
    [120, 117, 122, 101, 107, 117, 110],
    [65, 100, 109, 105, 110, 105, 115, 116, 114, 97, 116, 111, 114],
    [69, 58, 92],
  ];
  const forbiddenNeedles = forbiddenCodeArrays.map((arr) => String.fromCharCode(...arr).toLowerCase());

  function scanClean(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        scanClean(full);
        continue;
      }
      if (entry.name.endsWith('.bin')) continue;
      const textLower = fs.readFileSync(full, 'utf8').toLowerCase();
      for (const needle of forbiddenNeedles) {
        assert.equal(
          textLower.includes(needle),
          false,
          `Forbidden token detected in ${path.relative(REPO_ROOT, full)}`,
        );
      }
    }
  }

  scanClean(PKG_TRPG);
  scanClean(PKG_HUD);
});

/* -------------------------------------------------------------------------- */
/* 2. Empty-Catalog Bootstrap & Legacy Save Migration                         */
/* -------------------------------------------------------------------------- */

test('empty-catalog fresh install initializes cleanly without STATE_MISSING, and adopts existing campaign.json', async () => {
  const harness = await createPluginHarness();
  try {
    const catalogRes = await harness.requestJson('/dsh-trpg/campaigns');
    assert.equal(catalogRes.status, 200);
    assert.deepEqual(catalogRes.data.campaigns, []);
    assert.equal(catalogRes.data.activeCampaignId, '');
    assert.equal(catalogRes.data.empty, true);

    const stateRes = await harness.requestJson('/dsh-trpg/state');
    assert.equal(stateRes.status, 200);
    assert.equal(stateRes.data.empty, true);
    assert.deepEqual(stateRes.data.campaigns, []);

    const statusTool = harness.tools.get('trpg_status');
    const statusText = await statusTool.execute({});
    assert.match(statusText, /还没有任何跑团存档/);

    // Verify Maple Mono CN font metadata & binary chunk endpoints
    const fontMetaRes = await harness.requestJson('/dsh-trpg/font/maple?meta=1');
    assert.equal(fontMetaRes.status, 200);
    assert.ok(Array.isArray(fontMetaRes.data.chunks) && fontMetaRes.data.chunks.length > 100);

    const chunkRes = await fetch(`${harness.baseUrl}/dsh-trpg/font/maple?c=0`);
    assert.equal(chunkRes.status, 200);
    assert.equal(chunkRes.headers.get('content-type'), 'font/woff2');
    const buf = await chunkRes.arrayBuffer();
    assert.ok(buf.byteLength > 100);
  } finally {
    await harness.cleanup();
  }

  // Test existing migrated campaign.json adoption without altering its revision
  const migDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-trpg-mig-'));
  try {
    const legacyPath = path.join(migDir, 'campaign.json');
    const seed = writeState(legacyPath, {
      schemaVersion: 1,
      revision: 100, // writeState increments to 101
      campaign: { id: 'legacy-save', title: '旧档迁移测试', episode: '第三话', status: 'playing', statusLabel: '进行中' },
      scene: { id: 'warehouse', act: '第二幕', title: '旧仓库', choices: [] },
      player: { id: 'pc', name: '陆游', hp: 18, maxHp: 20 },
      party: [],
      clues: [],
      log: [],
      rolls: [],
      choiceHistory: [],
    });
    assert.equal(seed.revision, 101);

    const cat = ensureCatalog(migDir, legacyPath);
    assert.equal(cat.defaultCampaignId, 'legacy-save');
    assert.equal(cat.campaigns.length, 1);
    const listed = listCampaigns(migDir, legacyPath);
    assert.equal(listed.length, 1);
    assert.equal(listed[0].revision, 101);
    assert.equal(listed[0].protagonist, '陆游');
  } finally {
    fs.rmSync(migDir, { recursive: true, force: true });
  }
});

/* -------------------------------------------------------------------------- */
/* 3. 4-Step Interactive Campaign Creation Wizard & Solo Gameplay             */
/* -------------------------------------------------------------------------- */

test('4-step interactive campaign creation wizard: wakeSkipped fallback, active GM wakeup, tools, and solo choice', async () => {
  const harness = await createPluginHarness();
  try {
    // Reject missing x-dsh-trpg-action CSRF header
    const forbiddenRes = await harness.requestJson('/dsh-trpg/campaigns/wizard', {
      method: 'POST',
      body: { title: '未授权请求' },
    });
    assert.equal(forbiddenRes.status, 403);

    // Case A: Wizard creation with NO active DSH session -> wakeSkipped: true + pre-filled custom-bars hero
    const wizNoAgent = await harness.requestJson('/dsh-trpg/campaigns/wizard', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'wizard-campaign' },
      body: {
        genre: 'mystery',
        title: '雾港来信',
        episode: '第一话',
        premise: '海雾笼罩的灯塔里传来摩斯电码。',
        rulesTemplate: 'custom-bars',
        customStats: [
          { label: '生命', value: 10, max: 10, hp: true },
          { label: '理智', value: 12, max: 12 },
          { label: '灵感', value: 6, max: 6 },
        ],
        characterMode: 'prefill',
        protagonist: {
          name: '林岚',
          role: '调查记者',
          school: '海湾日报',
          traits: '速记、现场勘查、冷静',
          note: '随身带着老旧怀表',
        },
        toneTags: ['悬疑紧凑', '探索解谜'],
        pacing: 'balanced',
        storyDirection: '本格悬疑推理风，全员成年角色。',
        wakeGm: true,
      },
    });

    assert.equal(wizNoAgent.status, 201);
    assert.equal(wizNoAgent.data.ok, true);
    assert.equal(wizNoAgent.data.wokeGm, false);
    assert.equal(wizNoAgent.data.wakeSkipped, true);
    assert.match(wizNoAgent.data.openingPrompt, /^【跑团台 · 新团开场向导】/);
    assert.match(wizNoAgent.data.openingPrompt, /trpg_update action=character/);
    assert.match(wizNoAgent.data.openingPrompt, /trpg_update action=scene/);
    assert.equal(wizNoAgent.data.state.player.name, '林岚');
    assert.equal(wizNoAgent.data.state.flags.rulesTemplate, 'custom-bars');
    assert.equal(wizNoAgent.data.state.player.customStats.length, 3);
    assert.equal(wizNoAgent.data.state.player.customStats[1].label, '理智');

    // Case B: Register an active DSH agent session, run wizard -> wokeGm: true & agent.followup called
    const agent = harness.addMockAgent('session-main-gm');
    const wizWithAgent = await harness.requestJson('/dsh-trpg/campaigns/wizard', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'wizard-campaign' },
      body: {
        genre: 'space',
        title: '深空回响',
        episode: '序章',
        premise: '勘探船在木卫轨道拾获未知黑匣子。',
        rulesTemplate: 'd20-light',
        characterMode: 'gm-interactive',
        companionHint: '一位幽默的舰载工程师搭档',
        toneTags: ['硬核博弈'],
        pacing: 'fast',
        wakeGm: true,
      },
    });

    assert.equal(wizWithAgent.status, 201);
    assert.equal(wizWithAgent.data.wokeGm, true);
    assert.equal(wizWithAgent.data.wakeSkipped, false);
    assert.equal(agent.followups.length, 1);
    assert.match(agent.followups[0].content[0].text, /^【跑团台 · 新团开场向导】/);
    assert.match(agent.followups[0].content[0].text, /深空回响/);

    // AI GM creates protagonist & writes first interactive scene
    const updateTool = harness.tools.get('trpg_update');
    const rollTool = harness.tools.get('trpg_roll');

    await updateTool.execute({
      action: 'character',
      create: true,
      name: '季川',
      role: '星舰领航员',
      hp: 14,
      maxHp: 14,
      qi: 6,
      maxQi: 6,
    }, { agent });

    await updateTool.execute({
      action: 'scene',
      id: 'act1-dock',
      act: '第一幕',
      title: '气闸舱异响',
      state: '进行中',
      summary: '黑匣子外壳正发出规律的低频脉冲。',
      goal: '决定如何处置黑匣子。',
      context: '气闸舱警示灯呈琥珀色闪烁，仪表盘显示黑匣子内部仍有微弱供能。',
      choices: ['用隔离机械臂拆解外壳', '先接入非联网终端读取信标头'],
      choiceContexts: ['直接查看内部构造，但可能触发自毁结构', '稳妥读取元数据，耗时稍长'],
      selectionMode: 'single',
    }, { agent });

    const rollSummary = await rollTool.execute({
      expression: '1d20+4',
      dc: 12,
      actor: '季川',
      label: '频谱分析',
    }, { agent });
    assert.match(rollSummary, /季川 · 频谱分析/);

    const currentState = (await harness.requestJson('/dsh-trpg/state')).data;
    assert.equal(currentState.campaign.status, 'playing');
    assert.equal(currentState.player.name, '季川');
    assert.equal(currentState.scene.choices.length, 2);

    // Solo player clicks option 2 in Overview
    const chooseRes = await harness.requestJson('/dsh-trpg/choose', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'choose' },
      body: {
        campaignId: currentState.campaign.id,
        revision: currentState.revision,
        indexes: [1],
        texts: ['先接入非联网终端读取信标头'],
        custom: '同时让工程搭档盯紧舱压表',
      },
    });
    assert.equal(chooseRes.status, 200);
    assert.equal(chooseRes.data.ok, true);
    assert.equal(agent.followups.length, 2);
    assert.match(agent.followups[1].content[0].text, /^【跑团台 · 玩家点选】/);
    assert.match(agent.followups[1].content[0].text, /先接入非联网终端读取信标头/);
  } finally {
    await harness.cleanup();
  }
});

/* -------------------------------------------------------------------------- */
/* 4. Multiplayer Client & Host-GM Sync Bridge                                */
/* -------------------------------------------------------------------------- */

test('mp-host URL normalization, Host-GM state writeback, Non-Host remote sync, and deduplicated turn_dispatched wakeup', async () => {
  assert.equal(normalizeServerUrl('203.0.113.10:19680'), 'http://203.0.113.10:19680');
  assert.equal(normalizeServerUrl('http://203.0.113.10:19680/'), 'http://203.0.113.10:19680');
  assert.equal(normalizeServerUrl('https://trpg.example.org/trpg-hub/'), 'https://trpg.example.org/trpg-hub');

  const mpHub = await createMockMpHub();
  const hostHarness = await createPluginHarness();
  const peerHarness = await createPluginHarness();

  try {
    // Verify initial multiplayer.json has empty serverUrl and valid UUID clientId
    const initMpStatus = (await hostHarness.requestJson('/dsh-trpg/mp/status')).data;
    assert.equal(initMpStatus.serverUrl, '');
    assert.equal(initMpStatus.connected, false);
    assert.ok(initMpStatus.clientId && initMpStatus.clientId.length >= 16);

    const hostAgent = hostHarness.addMockAgent('host-gm-session');

    // Host connects to mock server (using bare IP:Port without http://)
    const connHost = await hostHarness.requestJson('/dsh-trpg/mp/connect', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'mp-connect' },
      body: { serverUrl: mpHub.hostPort, nickname: '房主阿哲' },
    });
    assert.equal(connHost.status, 200);
    assert.equal(connHost.data.serverUrl, mpHub.url);
    assert.equal(connHost.data.connected, true);

    // Host creates a campaign via wizard AND opens multiplayer room simultaneously
    const wizRes = await hostHarness.requestJson('/dsh-trpg/campaigns/wizard', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'wizard-campaign' },
      body: {
        genre: 'fantasy',
        title: '钟楼迷影',
        rulesTemplate: 'd20-light',
        characterMode: 'prefill',
        protagonist: { name: '艾琳', role: '游侠' },
        wakeGm: false,
        openMultiplayerRoom: true,
        turnMode: 'all-ready',
      },
    });
    assert.equal(wizRes.status, 201);
    assert.ok(wizRes.data.room && wizRes.data.room.roomCode === 'RM8899');
    const roomCode = wizRes.data.room.roomCode;

    // Wait briefly for WebSocket handshake
    await new Promise((r) => setTimeout(r, 120));

    // Host claims protagonist 'pc'
    const hostClaim = await hostHarness.requestJson('/dsh-trpg/mp/claim', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'mp-claim' },
      body: { actorId: 'pc' },
    });
    assert.equal(hostClaim.status, 200);
    assert.equal(hostClaim.data.claimedActorId, 'pc');

    // Non-Host peer connects & joins room (note: peer has ZERO local DSH chat sessions!)
    await peerHarness.requestJson('/dsh-trpg/mp/connect', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'mp-connect' },
      body: { serverUrl: mpHub.url, nickname: '队友小唐' },
    });
    const peerJoin = await peerHarness.requestJson('/dsh-trpg/mp/join-room', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'mp-join-room' },
      body: { roomCode, nickname: '队友小唐' },
    });
    assert.equal(peerJoin.status, 200);
    assert.equal(peerJoin.data.role, 'player');

    // Wait briefly for peer WS handshake
    await new Promise((r) => setTimeout(r, 120));

    // Non-Host peer creates & claims their own companion character card
    const peerCreateChar = await peerHarness.requestJson('/dsh-trpg/mp/claim', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'mp-claim' },
      body: {
        actorId: null,
        createCharacter: { name: '唐墨', role: '炼金术士' },
      },
    });
    assert.equal(peerCreateChar.status, 200);
    assert.equal(peerCreateChar.data.claimedActorId, 'ally-1');

    // Wait for WS state_updated sync back to Host's local campaign file
    await new Promise((r) => setTimeout(r, 120));

    // Host's AI GM executes trpg_update action=scene -> automatically syncs to server -> syncs to Non-Host!
    const hostUpdateTool = hostHarness.tools.get('trpg_update');
    await hostUpdateTool.execute({
      action: 'scene',
      id: 'bell-tower-gate',
      act: '第一幕',
      title: '钟楼铁门',
      state: '进行中',
      summary: '锈蚀的铁门紧锁，二楼窗口闪过烛火。',
      goal: '设法进入钟楼。',
      context: '夜雨渐急，钟楼门锁有近期撬动的刮痕，侧面排水管可以攀爬。',
      choices: ['撬开正门铜锁', '从侧墙排水管攀上二楼', '绕到后巷检查脚印'],
      choiceContexts: ['最直接但可能发出声响', '能避开门锁陷阱，考验身手', '先摸清刚进去的是什么人'],
      selectionMode: 'single',
    }, { agent: hostAgent });

    // Wait for WS broadcast to reach Non-Host peer
    await new Promise((r) => setTimeout(r, 150));

    // Non-Host's /dsh-trpg/state reads the synced remote state (and local cache campaigns/mp-RM8899.json exists)
    const peerStateRes = await peerHarness.requestJson('/dsh-trpg/state');
    assert.equal(peerStateRes.status, 200);
    assert.equal(peerStateRes.data.scene.title, '钟楼铁门');
    assert.equal(peerStateRes.data.party.length, 1);
    assert.equal(peerStateRes.data.party[0].name, '唐墨');
    assert.equal(fs.existsSync(path.join(peerHarness.tempDir, 'campaigns', `mp-${roomCode}.json`)), true);

    // Non-Host submits choice via Overview (/dsh-trpg/choose) -> routes to /api/rooms/:code/submit (all-ready: 1/2 ready)
    const peerChoose = await peerHarness.requestJson('/dsh-trpg/choose', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'choose' },
      body: {
        revision: peerStateRes.data.revision,
        indexes: [2],
        texts: ['绕到后巷检查脚印'],
        custom: '用提灯照看泥地残留的靴印',
      },
    });
    assert.equal(peerChoose.status, 200);
    assert.equal(peerChoose.data.multiplayer, true);
    assert.equal(peerChoose.data.dispatched, false);
    assert.equal(hostAgent.followups.length, 0);

    // Host submits their own choice -> 2/2 ready -> server emits turn_dispatched -> wakes Host's AI GM!
    const hostStateBefore = (await hostHarness.requestJson('/dsh-trpg/state')).data;
    const hostChoose = await hostHarness.requestJson('/dsh-trpg/choose', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'choose' },
      body: {
        revision: hostStateBefore.revision,
        indexes: [1],
        texts: ['从侧墙排水管攀上二楼'],
      },
    });
    assert.equal(hostChoose.status, 200);
    assert.equal(hostChoose.data.dispatched, true);
    const dispatchedBatch = hostChoose.data.turnBatch;
    assert.ok(dispatchedBatch && dispatchedBatch.batchId);

    // Re-broadcast the exact same turn_dispatched batchId over WS to verify strict batchId deduplication!
    mpHub.broadcast(roomCode, {
      type: 'turn_dispatched',
      room: mpHub.rooms.get(roomCode),
      state: mpHub.rooms.get(roomCode).state,
      turnBatch: dispatchedBatch,
    });
    await new Promise((r) => setTimeout(r, 120));

    assert.equal(hostAgent.followups.length, 1, 'turn_dispatched must wake Host GM exactly once per batchId');
    const mpPrompt = hostAgent.followups[0].content[0].text;
    assert.match(mpPrompt, /^【跑团台 · 联机小队行动】房间 RM8899 · 每一名队友本拍的行动汇总/);
    assert.match(mpPrompt, /唐墨（玩家：队友小唐）/);
    assert.match(mpPrompt, /绕到后巷检查脚印/);
    assert.match(mpPrompt, /艾琳（玩家：房主阿哲）/);
    assert.match(mpPrompt, /从侧墙排水管攀上二楼/);

    // Test mode switch, host transfer, and leave room
    const modeRes = await hostHarness.requestJson('/dsh-trpg/mp/mode', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'mp-mode' },
      body: { turnMode: 'instant' },
    });
    assert.equal(modeRes.status, 200);
    assert.equal(modeRes.data.room.turnMode, 'instant');

    const peerStatus = (await peerHarness.requestJson('/dsh-trpg/mp/status')).data;
    const transferRes = await hostHarness.requestJson('/dsh-trpg/mp/transfer-host', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'mp-transfer-host' },
      body: { targetClientId: peerStatus.clientId },
    });
    assert.equal(transferRes.status, 200);
    assert.equal(transferRes.data.room.hostClientId, peerStatus.clientId);

    const leaveRes = await peerHarness.requestJson('/dsh-trpg/mp/leave-room', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'mp-leave-room' },
      body: {},
    });
    assert.equal(leaveRes.status, 200);
    assert.equal(leaveRes.data.status.activeRoom, null);
  } finally {
    await peerHarness.cleanup();
    await hostHarness.cleanup();
    await mpHub.close();
  }
});

/* -------------------------------------------------------------------------- */
/* 5. Live Wire Integration: @local/dsh-trpg-desk <-> real dsh-trpg-server    */
/* -------------------------------------------------------------------------- */

test('live contract integration between @local/dsh-trpg-desk and real server/index.js (with /trpg-hub subpath)', async () => {
  const serverDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-trpg-real-srv-'));
  const realServer = createTrpgServer({
    port: 0,
    host: '127.0.0.1',
    dataDir: serverDataDir,
    disconnectGraceMs: 50,
  });
  const srvInfo = await realServer.start();
  const subpathUrl = `http://127.0.0.1:${srvInfo.port}/trpg-hub/`;

  const hostHarness = await createPluginHarness();
  const peerHarness = await createPluginHarness();

  try {
    const hostAgent = hostHarness.addMockAgent('real-host-session');

    // Host connects via /trpg-hub subpath
    const hConn = await hostHarness.requestJson('/dsh-trpg/mp/connect', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'mp-connect' },
      body: { serverUrl: subpathUrl, nickname: '领队陈曦' },
    });
    assert.equal(hConn.status, 200);
    assert.equal(hConn.data.serverUrl, `http://127.0.0.1:${srvInfo.port}/trpg-hub`);
    assert.equal(hConn.data.serverHealth.service, 'dsh-trpg-server');

    // Host creates campaign & opens PIN-protected multiplayer room
    const createdWiz = await hostHarness.requestJson('/dsh-trpg/campaigns/wizard', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'wizard-campaign' },
      body: {
        genre: 'cyberpunk',
        title: '霓虹断章',
        rulesTemplate: 'd20-light',
        characterMode: 'prefill',
        protagonist: { name: 'K', role: '潜行黑客' },
        wakeGm: false,
        openMultiplayerRoom: true,
        roomPin: '2468',
        turnMode: 'all-ready',
      },
    });
    assert.equal(createdWiz.status, 201);
    const roomCode = createdWiz.data.room.roomCode;
    assert.match(roomCode, /^[A-Z0-9]{6}$/);

    await new Promise((r) => setTimeout(r, 100));
    await hostHarness.requestJson('/dsh-trpg/mp/claim', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'mp-claim' },
      body: { actorId: 'pc' },
    });

    // Peer joins PIN room via /trpg-hub subpath and creates character card
    await peerHarness.requestJson('/dsh-trpg/mp/connect', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'mp-connect' },
      body: { serverUrl: subpathUrl, nickname: '队员零号' },
    });
    const pJoin = await peerHarness.requestJson('/dsh-trpg/mp/join-room', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'mp-join-room' },
      body: { roomCode, nickname: '队员零号', pin: '2468' },
    });
    assert.equal(pJoin.status, 200);
    await new Promise((r) => setTimeout(r, 100));

    const pClaim = await peerHarness.requestJson('/dsh-trpg/mp/claim', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'mp-claim' },
      body: { actorId: null, createCharacter: { name: '维拉', role: '街医' } },
    });
    assert.equal(pClaim.status, 200);
    assert.ok(pClaim.data.claimedActorId);

    await new Promise((r) => setTimeout(r, 120));

    // Host GM writes Act 1 scene -> pushes to real server -> peer receives via WS
    await hostHarness.tools.get('trpg_update').execute({
      action: 'scene',
      act: '第一幕',
      title: '数据港湾',
      state: '进行中',
      summary: '安保无人机正在扫描巷口。',
      context: '全息广告牌在雨幕中投下蓝紫色光影，右侧通风井格栅松动。',
      choices: ['黑入无人机信标', '钻进通风井潜行'],
      choiceContexts: ['可夺取视野但可能触发警报', '隐蔽性高但路线狭窄'],
    }, { agent: hostAgent });

    await new Promise((r) => setTimeout(r, 150));

    const peerSynced = (await peerHarness.requestJson('/dsh-trpg/state')).data;
    assert.equal(peerSynced.scene.title, '数据港湾');

    // Peer submits option 1, Host submits option 0 -> real server dispatches turnBatch -> wakes Host GM
    await peerHarness.requestJson('/dsh-trpg/choose', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'choose' },
      body: { revision: peerSynced.revision, indexes: [1], texts: ['钻进通风井潜行'] },
    });
    const hostSynced = (await hostHarness.requestJson('/dsh-trpg/state')).data;
    const finalSubmit = await hostHarness.requestJson('/dsh-trpg/choose', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'choose' },
      body: { revision: hostSynced.revision, indexes: [0], texts: ['黑入无人机信标'] },
    });
    assert.equal(finalSubmit.status, 200);
    assert.equal(finalSubmit.data.dispatched, true);

    await new Promise((r) => setTimeout(r, 100));
    assert.equal(hostAgent.followups.length, 1);
    assert.match(hostAgent.followups[0].content[0].text, /维拉（玩家：队员零号）/);
    assert.match(hostAgent.followups[0].content[0].text, /K（玩家：领队陈曦）/);
  } finally {
    await peerHarness.cleanup();
    await hostHarness.cleanup();
    await realServer.close();
    fs.rmSync(serverDataDir, { recursive: true, force: true });
  }
});

/* -------------------------------------------------------------------------- */
/* 6. Mobile Ported DSH (Android APK / Termux / WebView) Compatibility        */
/* -------------------------------------------------------------------------- */

test('mobile DSH adaptation: env/sandbox dataDir fallback, FUSE atomic write fallback, WebView origin auth, and touch/GPU CSS', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-trpg-mobile-'));
  try {
    // 6.1 Data directory resolution order & read-only Android APK $HOME fallback
    const explicitFile = path.join(tmpRoot, 'explicit', 'campaign.json');
    const r1 = resolveDataPaths(
      { statePath: explicitFile },
      { DSH_TRPG_DATA_DIR: path.join(tmpRoot, 'env-trpg'), DSH_HOME: path.join(tmpRoot, 'env-home') },
    );
    assert.equal(r1.statePath, path.normalize(explicitFile));
    assert.equal(r1.source, 'config.statePath');

    const envTrpgDir = path.join(tmpRoot, 'env-trpg-dir');
    const r2 = resolveDataPaths(
      {},
      { DSH_TRPG_DATA_DIR: envTrpgDir, DSH_HOME: path.join(tmpRoot, 'env-home') },
    );
    assert.equal(r2.dataDir, path.resolve(envTrpgDir));
    assert.equal(r2.source, 'env.DSH_TRPG_DATA_DIR');

    const envDshHome = path.join(tmpRoot, 'termux-dsh-home');
    const r3 = resolveDataPaths({}, { DSH_HOME: envDshHome });
    assert.equal(r3.dataDir, path.join(path.resolve(envDshHome), 'trpg-data'));
    assert.equal(r3.source, 'env.DSH_HOME');

    const writableFallback = path.join(tmpRoot, 'apk-sandbox-fallback');
    const r4 = resolveDataPaths(
      {
        fallbackDataDirs: [path.join(tmpRoot, 'ro-plugin-dir'), writableFallback],
        isWritable: (candidate) => path.resolve(candidate) === path.resolve(writableFallback),
      },
      { DSH_HOME: path.join(tmpRoot, 'read-only-apk-home') },
    );
    assert.equal(r4.dataDir, path.resolve(writableFallback));
    assert.equal(r4.source, 'sandbox-fallback');

    // 6.2 Android Bionic / FUSE atomic JSON write fallback on EPERM / EXDEV / EACCES / ENOSYS
    const fuseDir = path.join(tmpRoot, 'fuse');
    const fuseTarget = path.join(fuseDir, 'state.json');
    for (const code of ['EPERM', 'EXDEV', 'EACCES', 'ENOSYS']) {
      atomicWriteJson(
        fuseTarget,
        { ok: true, code },
        {
          keepBackup: true,
          renameSync() {
            const err = new Error(`Simulated FUSE ${code}`);
            err.code = code;
            throw err;
          },
        },
      );
      const parsed = JSON.parse(fs.readFileSync(fuseTarget, 'utf8'));
      assert.equal(parsed.code, code);
      const leftovers = fs.readdirSync(fuseDir).filter((f) => f.endsWith('.tmp'));
      assert.equal(leftovers.length, 0, `No .tmp file should remain after ${code} fallback`);
    }
    assert.equal(fs.existsSync(`${fuseTarget}.bak`), true);

    // Ensure fs.linkSync is never used anywhere in packages/**
    for (const pkgDir of [PKG_TRPG, PKG_HUD]) {
      for (const file of fs.readdirSync(pkgDir)) {
        if (!file.endsWith('.js')) continue;
        const src = fs.readFileSync(path.join(pkgDir, file), 'utf8');
        assert.equal(/\bfs\.linkSync\b/.test(src), false, `${file} must not call fs.linkSync`);
      }
    }

    // 6.3 Android WebView & mobile reverse-proxy same-origin checks
    assert.equal(requestIsSameOrigin({ headers: { host: '127.0.0.1:19387', origin: 'null' } }), true);
    assert.equal(requestIsSameOrigin({ headers: { host: '127.0.0.1:19387', origin: 'file://' } }), true);
    assert.equal(requestIsSameOrigin({ headers: { host: '127.0.0.1:19387', origin: 'file:///android_asset/www/index.html' } }), true);
    assert.equal(
      requestIsSameOrigin({
        headers: {
          host: '127.0.0.1:3000',
          'x-forwarded-host': 'mobile.example.test:8080, 127.0.0.1:3000',
          origin: 'http://mobile.example.test:8080',
        },
      }),
      true,
    );
    assert.equal(
      requestIsSameOrigin({
        headers: {
          host: '127.0.0.1:19387',
          origin: 'null',
          'sec-fetch-site': 'cross-site',
        },
      }),
      false,
    );
    assert.equal(
      requestIsSameOrigin({
        headers: {
          host: '127.0.0.1:19387',
          origin: 'https://malicious.example.org',
        },
      }),
      false,
    );

    // Live POST from Android WebView (Origin: file://) succeeds with x-dsh-trpg-action and fails without it
    const harness = await createPluginHarness();
    try {
      const okFileOrigin = await harness.requestJson('/dsh-trpg/campaigns/create', {
        method: 'POST',
        headers: {
          origin: 'file://',
          'x-dsh-trpg-action': 'create-campaign',
        },
        body: { title: '移动端沙盒测试团' },
      });
      assert.equal(okFileOrigin.status, 201);

      const blockedCrossSite = await harness.requestJson('/dsh-trpg/campaigns/create', {
        method: 'POST',
        headers: {
          origin: 'file://',
          'sec-fetch-site': 'cross-site',
          'x-dsh-trpg-action': 'create-campaign',
        },
        body: { title: '跨站拦截测试' },
      });
      assert.equal(blockedCrossSite.status, 403);
    } finally {
      await harness.cleanup();
    }

    // 6.4 Mobile WebView fetch credentials, execCommand clipboard fallback, touch & GPU CSS checks
    const trpgClientSrc = fs.readFileSync(path.join(PKG_TRPG, 'client.js'), 'utf8');
    const fetchCalls = trpgClientSrc.match(/fetch\([^)]+\{[\s\S]*?\}\)/g) || [];
    assert.ok(fetchCalls.length >= 7, 'Expected all client fetch calls to pass options');
    for (const callSnippet of fetchCalls) {
      assert.match(callSnippet, /credentials:\s*'same-origin'/);
    }
    assert.match(trpgClientSrc, /execCommand\('copy'\)/);
    assert.match(trpgClientSrc, /@media \(max-width: 768px\)/);
    assert.match(trpgClientSrc, /@media \(max-width: 480px\)/);
    assert.match(trpgClientSrc, /-webkit-overflow-scrolling:\s*touch/);
    assert.match(trpgClientSrc, /min-height:\s*44px/);
    assert.match(trpgClientSrc, /font-size:\s*16px/);
    assert.match(trpgClientSrc, /env\(safe-area-inset-bottom,\s*0px\)/);

    const hudClientSrc = fs.readFileSync(path.join(PKG_HUD, 'client.js'), 'utf8');
    assert.match(hudClientSrc, /@media \(max-width: 768px\)/);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

/* -------------------------------------------------------------------------- */
/* 7. Native DSH Model / Provider Selector & Thinking-Off Enforcement (v1.3)  */
/* -------------------------------------------------------------------------- */

test('native DSH model/provider discovery (zero secret leaks), thinkingMode="off" default, per-turn enforcement, and top-bar button placement', async () => {
  const fakeDshHome = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-fake-home-'));
  const desktopProfileDir = path.join(fakeDshHome, 'profiles', 'desktop');
  fs.mkdirSync(desktopProfileDir, { recursive: true });

  // Write a mock cordis.patch.yml containing both provider/model metadata AND sensitive fields that MUST be stripped
  fs.writeFileSync(path.join(desktopProfileDir, 'cordis.patch.yml'), [
    '- id: agent-default-model',
    '  name: "@deepseek-ai/dsh-agent-default-model"',
    '  config:',
    '    provider: gateway-alpha',
    '    model: deepseek-v4.1-flash',
    '- id: llm-pi-ai',
    '  name: "@deepseek-ai/dsh-llm-pi-ai"',
    '  config:',
    '    providers:',
    '      gateway-alpha:',
    '        displayName: Alpha Gateway',
    '        apiKey: sk-live-SUPER-SECRET-TOKEN-999',
    '        apiKeyEnv: ALPHA_PRIVATE_KEY_ENV',
    '        baseURL: https://user:topsecretpass@llm.example.org/v1',
    '        models:',
    '          - id: deepseek-v4.1-flash',
    '            name: DeepSeek-V4.1-Flash',
    '            reasoningEfforts:',
    '              off: null',
    '              low: low',
    '              high: high',
    '          - id: deepseek-reasoner',
    '            name: DeepSeek-Reasoner-Only',
    '            reasoningEfforts:',
    '              high: high',
    '              max: max',
  ].join('\n'), 'utf8');

  const mockLlm = {
    listProviders() {
      return [{ id: 'deepseek', name: 'DeepSeek Official' }];
    },
    async listModels(providerId) {
      if (providerId === 'deepseek') {
        return [
          { provider: 'deepseek', id: 'deepseek-flash', name: 'DeepSeek-V4.1-Flash' },
          { provider: 'deepseek', id: 'deepseek-v4-pro', name: 'DeepSeek-V4-Pro' },
          { provider: 'deepseek', id: 'deepseek-reasoner', name: 'DeepSeek-Reasoner' },
        ];
      }
      return [];
    },
    async resolveModelInfo(providerId, modelId) {
      if (modelId === 'deepseek-reasoner') {
        return {
          provider: providerId,
          id: modelId,
          name: 'DeepSeek-Reasoner',
          reasoning: {
            efforts: [{ id: 'high', name: 'High' }, { id: 'max', name: 'Max' }],
            defaultEffort: 'high',
          },
        };
      }
      return {
        provider: providerId,
        id: modelId,
        name: modelId,
        reasoning: {
          efforts: [{ id: 'off', name: 'Off' }, { id: 'low', name: 'Low' }, { id: 'high', name: 'High' }],
          defaultEffort: 'high',
        },
      };
    },
    async resolveCallConfig(sel) {
      if (sel.model === 'deepseek-reasoner' && sel.reasoningEffort === 'off') {
        throw new Error('UNSUPPORTED_REASONING_EFFORT');
      }
      return sel;
    },
  };

  const mpHub = await createMockMpHub();
  const harness = await createPluginHarness({
    dshHomeDir: fakeDshHome,
    llm: mockLlm,
  });

  try {
    // 7.1 GET /dsh-trpg/model-config defaults to thinkingMode: "off" and strips all secrets
    const getCfg = await harness.requestJson('/dsh-trpg/model-config');
    assert.equal(getCfg.status, 200);
    assert.equal(getCfg.data.ok, true);
    assert.equal(getCfg.data.saved.thinkingMode, 'off');
    assert.equal(getCfg.data.saved.providerId, '');
    assert.equal(getCfg.data.saved.modelId, '');

    const rawJson = JSON.stringify(getCfg.data);
    assert.equal(rawJson.includes('SUPER-SECRET-TOKEN'), false, 'Must never leak apiKey');
    assert.equal(rawJson.includes('ALPHA_PRIVATE_KEY_ENV'), false, 'Must never leak apiKeyEnv');
    assert.equal(rawJson.includes('topsecretpass'), false, 'Must never leak URL credentials');

    const dsProv = getCfg.data.providers.find((p) => p.id === 'deepseek');
    const alphaProv = getCfg.data.providers.find((p) => p.id === 'gateway-alpha');
    assert.ok(dsProv, 'Runtime ctx.llm provider discovered');
    assert.ok(alphaProv, 'Profile cordis.patch.yml provider discovered');
    assert.equal(alphaProv.label, 'Alpha Gateway');

    const reasonerModel = dsProv.models.find((m) => m.id === 'deepseek-reasoner');
    assert.ok(reasonerModel);
    assert.equal(reasonerModel.isReasoningOnly, true);
    assert.equal(reasonerModel.fastSiblingModelId, 'deepseek-flash');

    // 7.2 POST /dsh-trpg/model-config enforces CSRF header and immediately syncs active session
    const csrfBlocked = await harness.requestJson('/dsh-trpg/model-config', {
      method: 'POST',
      body: { thinkingMode: 'off' },
    });
    assert.equal(csrfBlocked.status, 403);

    const agent = harness.addMockAgent('session-trpg-fast', {
      provider: 'deepseek',
      model: 'deepseek-v4-pro',
      reasoningEffort: 'high',
    });

    const saveCfg = await harness.requestJson('/dsh-trpg/model-config', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'save-model-config' },
      body: {
        providerId: 'gateway-alpha',
        modelId: 'deepseek-v4.1-flash',
        thinkingMode: 'off',
      },
    });
    assert.equal(saveCfg.status, 200);
    assert.equal(saveCfg.data.saved.providerId, 'gateway-alpha');
    assert.equal(saveCfg.data.saved.modelId, 'deepseek-v4.1-flash');
    assert.equal(saveCfg.data.saved.thinkingMode, 'off');
    assert.equal(saveCfg.data.activeSession.applied, true);
    assert.equal(saveCfg.data.activeSession.currentProvider, 'gateway-alpha');
    assert.equal(saveCfg.data.activeSession.currentModel, 'deepseek-v4.1-flash');
    assert.equal(saveCfg.data.activeSession.currentThinking, 'off');
    assert.equal(agent.model.current().reasoningEffort, 'off');

    // 7.3 Automatic Per-Turn Enforcement #1: 4-Step Wizard AI GM wakeup
    agent.setRawSelection({ provider: 'deepseek', model: 'deepseek-v4-pro', reasoningEffort: 'high' });
    const wizWake = await harness.requestJson('/dsh-trpg/campaigns/wizard', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'wizard-campaign' },
      body: {
        genre: 'fantasy',
        title: '极速推演测试团',
        rulesTemplate: 'narrative',
        wakeGm: true,
      },
    });
    assert.equal(wizWake.status, 201);
    assert.equal(wizWake.data.wokeGm, true);
    assert.equal(agent.followups.length, 1);
    assert.deepEqual(agent.followups[0]._observedModelAtFollowup, {
      provider: 'gateway-alpha',
      model: 'deepseek-v4.1-flash',
      reasoningEffort: 'off',
    });

    // Write a scene with choices so we can test single-player /choose & multiplayer turn_dispatched
    await harness.tools.get('trpg_update').execute({
      action: 'scene',
      act: '第一幕',
      title: '十字路口',
      state: '进行中',
      context: '前方出现两条岔道。',
      choices: ['走左道', '走右道'],
      choiceContexts: ['左道安静', '右道有火光'],
    }, { agent });

    // 7.4 Automatic Per-Turn Enforcement #2: Single-player POST /dsh-trpg/choose
    agent.setRawSelection({ provider: 'deepseek', model: 'deepseek-v4-pro', reasoningEffort: 'high' });
    const st1 = (await harness.requestJson('/dsh-trpg/state')).data;
    const chooseRes = await harness.requestJson('/dsh-trpg/choose', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'choose' },
      body: {
        campaignId: st1.campaign.id,
        revision: st1.revision,
        indexes: [0],
        texts: ['走左道'],
      },
    });
    assert.equal(chooseRes.status, 200);
    assert.equal(agent.followups.length, 2);
    assert.deepEqual(agent.followups[1]._observedModelAtFollowup, {
      provider: 'gateway-alpha',
      model: 'deepseek-v4.1-flash',
      reasoningEffort: 'off',
    });

    // Clear pendingChoice via new scene, then test Automatic Per-Turn Enforcement #3: Multiplayer Host-GM turn_dispatched
    await harness.tools.get('trpg_update').execute({
      action: 'scene',
      act: '第二幕',
      title: '联机营地',
      state: '进行中',
      context: '篝火噼啪作响。',
      choices: ['守夜', '休息'],
      choiceContexts: ['保持警戒', '恢复体力'],
    }, { agent });

    await harness.requestJson('/dsh-trpg/mp/connect', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'mp-connect' },
      body: { serverUrl: mpHub.url, nickname: '极速房主' },
    });
    await harness.requestJson('/dsh-trpg/mp/create-room', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'mp-create-room' },
      body: { turnMode: 'instant' },
    });
    await new Promise((r) => setTimeout(r, 100));

    agent.setRawSelection({ provider: 'deepseek', model: 'deepseek-v4-pro', reasoningEffort: 'high' });
    const st2 = (await harness.requestJson('/dsh-trpg/state')).data;
    const mpSubmit = await harness.requestJson('/dsh-trpg/choose', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'choose' },
      body: {
        revision: st2.revision,
        indexes: [0],
        texts: ['守夜'],
      },
    });
    assert.equal(mpSubmit.status, 200);
    assert.equal(mpSubmit.data.dispatched, true);
    await new Promise((r) => setTimeout(r, 80));

    assert.equal(agent.followups.length, 3);
    assert.deepEqual(agent.followups[2]._observedModelAtFollowup, {
      provider: 'gateway-alpha',
      model: 'deepseek-v4.1-flash',
      reasoningEffort: 'off',
    });

    // 7.5 Verify Top-Bar Button Placement in client.js: ModelConfigButton sits immediately to the LEFT of tr('page.back')
    const clientSrc = fs.readFileSync(path.join(PKG_TRPG, 'client.js'), 'utf8');
    const placementRegex = /h\(ModelConfigButton,\s*\{\s*modelCfg,\s*onClick:\s*\(\)\s*=>\s*setModelModalOpen\(true\)\s*\}\),\s*h\('button',\s*\{\s*type:\s*'button',\s*className:\s*'dt-btn',\s*onClick:\s*goBack\s*\},\s*tr\('page\.back'\)\)/g;
    const placementMatches = clientSrc.match(placementRegex) || [];
    assert.ok(
      placementMatches.length >= 2,
      'ModelConfigButton must appear immediately to the LEFT of page.back (回到对话) in top header action bars',
    );
  } finally {
    await harness.cleanup();
    await mpHub.close();
    fs.rmSync(fakeDshHome, { recursive: true, force: true });
  }
});

/* -------------------------------------------------------------------------- */
/* 8. v2.0.0: 20 Built-in World Presets & `+` AI Dynamic World Forging        */
/* -------------------------------------------------------------------------- */

test('v2.0 20 built-in standard campaigns gallery, 1-click preset launch, and AI dynamic forge_world', async () => {
  const harness = await createPluginHarness();
  try {
    // 8.1 GET /dsh-trpg/presets lists all 28 built-in campaigns (#1 Default Featured《云津问剑录》.. #28《无尽高塔》)
    const presetsRes = await harness.requestJson('/dsh-trpg/presets');
    assert.equal(presetsRes.status, 200);
    assert.equal(presetsRes.data.ok, true);
    assert.equal(presetsRes.data.defaultPresetId, 'yunjin-wenjian');
    assert.equal(presetsRes.data.presets.length, 28);
    assert.equal(presetsRes.data.presets[0].id, 'yunjin-wenjian');
    assert.equal(presetsRes.data.presets[0].isDefault, true);
    assert.ok(presetsRes.data.presets[0].durationMode && presetsRes.data.presets[0].durationLabel);
    assert.equal(presetsRes.data.presets[21].id, 'blood-moon-werewolf');
    assert.equal(presetsRes.data.presets[27].id, 'spire-labyrinth');

    // 8.1b 1-click launch Default #1 Featured《云津问剑录》
    const launchYunjin = await harness.requestJson('/dsh-trpg/campaigns/from-preset', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'launch-preset' },
      body: { presetId: 'yunjin-wenjian' },
    });
    assert.equal(launchYunjin.status, 201);
    assert.equal(launchYunjin.data.state.player.name, '沈行舟');
    assert.equal(launchYunjin.data.state.economy.currencyName, '社团经费');
    assert.equal(launchYunjin.data.state.party.length, 3);

    // 8.2 1-click launch Preset #1 (infinite-station) with custom protagonist override
    const launchInf = await harness.requestJson('/dsh-trpg/campaigns/from-preset', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'launch-preset' },
      body: {
        presetId: 'infinite-station',
        protagonistName: '楚轩然',
      },
    });
    assert.equal(launchInf.status, 201);
    assert.equal(launchInf.data.ok, true);
    assert.equal(launchInf.data.mode, 'preset');
    assert.equal(launchInf.data.state.player.name, '楚轩然');
    assert.equal(launchInf.data.state.economy.currencyName, '轮回点');
    assert.equal(launchInf.data.state.directorConfig.resurrectionLaw, 'hub-exchange-revive');
    assert.ok(Array.isArray(launchInf.data.state.scene.partyBeats) && launchInf.data.state.scene.partyBeats.length >= 2);
    assert.equal(launchInf.data.state.blueprint.endings.length, 6);
    assert.ok(launchInf.data.state.skillTree['gene-unlock'], 'Bespoke world skillTree loaded');

    // 8.3 1-click launch Preset #6 (urban-romance) verifying distinct worldview currency, attributes & story-armor
    const launchRom = await harness.requestJson('/dsh-trpg/campaigns/from-preset', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'launch-preset' },
      body: { presetId: 'urban-romance' },
    });
    assert.equal(launchRom.status, 201);
    assert.equal(launchRom.data.state.economy.currencyName, '星光生活金');
    assert.equal(launchRom.data.state.directorConfig.partyEcology, 'pure-coop');
    assert.equal(launchRom.data.state.directorConfig.resurrectionLaw, 'story-armor');
    assert.equal(launchRom.data.state.party.length, 3);

    // 8.4 `+` AI Custom World Forging (mode: 'forge') + trpg_update action='forge_world'
    const agent = harness.addMockAgent('session-forge-gm');
    const forgeInit = await harness.requestJson('/dsh-trpg/campaigns/from-preset', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'forge-campaign' },
      body: {
        mode: 'forge',
        title: '深海发条列车',
        genreTag: '海底蒸汽悬疑',
        worldIdea: '海底一万米高压轨道列车都市，以深海荧光珍珠为货币，蒸汽义肢与声呐秘术并存。',
        protagonistName: '诺亚',
        resurrectionLaw: 'realistic-no-resurrection',
        wakeGm: true,
      },
    });
    assert.equal(forgeInit.status, 201);
    assert.equal(forgeInit.data.mode, 'forge');
    assert.equal(forgeInit.data.wokeGm, true);
    assert.equal(agent.followups.length, 1);
    assert.equal(agent.followups[0]._observedModelAtFollowup.reasoningEffort, 'off');
    assert.match(agent.followups[0].content[0].text, /forge_world/);

    // AI GM executes trpg_update action="forge_world" to dynamically mint custom attributes, currency, shop & skills
    const updateTool = harness.tools.get('trpg_update');
    await updateTool.execute({
      action: 'forge_world',
      worldFramework: {
        worldId: 'abyss-clockwork-train',
        worldTitle: '深海发条列车',
        genreTag: '海底蒸汽悬疑',
        attributesSchema: [
          { key: 'pressure_adapt', label: '深潜耐压', defaultVal: 14, desc: '承受高压水密事故的能力' },
          { key: 'clockwork', label: '发条机巧', defaultVal: 15, desc: '拆解齿轮机关与蒸汽核心' },
          { key: 'sonar_sense', label: '声呐灵觉', defaultVal: 13, desc: '在幽暗海渊捕捉异响' },
          { key: 'parley', label: '车厢交涉', defaultVal: 12, desc: '周旋于头等舱权贵与尾舱走私客之间' },
        ],
        vitalsSchema: [
          { key: 'hull_hp', label: '潜水服完整度', value: 90, max: 90, hp: true },
          { key: 'oxygen', label: '高压氧储备', value: 100, max: 100 },
        ],
        economyPreset: {
          currencyName: '荧光深海珠',
          currencySymbol: '珠',
          startingBalance: 420,
          tokenName: '列车长金车票',
          shopItems: [
            { tplId: 'abyss-oxy', name: '浓缩氦氧应急罐', category: 'consumable', rarity: 'common', price: 60, effectText: '恢复40点高压氧储备' },
            { tplId: 'abyss-wrench', name: '声波谐振棘轮扳手', category: 'equipment', rarity: 'rare', price: 160, equipSlot: 'weapon', rollBonus: 2, targetSkills: ['gear-hack'], effectText: '发条机巧检定+2' },
            { tplId: 'abyss-manual', name: '《海渊蒸汽阀门图谱》', category: 'skillbook', rarity: 'rare', price: 150, targetSkills: ['gear-hack'], effectText: '研读后提升发条破译或+1技能点' },
            { tplId: 'abyss-box', name: '沉船密封黄铜匣', category: 'mystery_pack', rarity: 'epic', price: 200, effectText: '随机开出深海遗物卡' },
          ],
        },
        skillTreePreset: [
          {
            id: 'abyss-tech',
            label: '深海蒸汽工艺',
            skills: [
              { id: 'gear-hack', name: '齿轮密锁破译', description: '拆解列车水密门与发条陷阱' },
              { id: 'sonar-scan', name: '回声定位勘测', description: '隔墙听辨车厢外深海巨兽与伏兵' },
            ],
          },
        ],
        directorOverrides: {
          resurrectionLaw: 'realistic-no-resurrection',
          partyEcology: 'fog-recruitment',
        },
      },
    }, { agent });

    const forgedState = (await harness.requestJson('/dsh-trpg/state')).data;
    assert.equal(forgedState.economy.currencyName, '荧光深海珠');
    assert.equal(forgedState.economy.balance, 420);
    assert.ok(forgedState.skillTree['gear-hack'], 'Dynamically forged skill exists in state.skillTree');
    assert.ok(forgedState.shop.stock.some((s) => s.tplId === 'abyss-wrench'), 'Dynamically forged shop item stocked');
  } finally {
    await harness.cleanup();
  }
});

/* -------------------------------------------------------------------------- */
/* 9. v2.0.0: Fog-of-War Masking, Reveal, Party Ecology & Resurrection Laws   */
/* -------------------------------------------------------------------------- */

test('v2.0 Fog-of-War secret masking (never leaks truth before reveal), partyEcology, and worldview resurrectionLaw', async () => {
  const harness = await createPluginHarness();
  try {
    await harness.requestJson('/dsh-trpg/campaigns/wizard', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'wizard-campaign' },
      body: {
        genre: 'mystery',
        title: '迷雾档案与生死铁律测试',
        rulesTemplate: 'd20-light',
        characterMode: 'prefill',
        protagonist: { name: '夏洛', role: '调查官' },
        wakeGm: false,
      },
    });

    // Switch partyEcology to fog-recruitment & keep resurrectionLaw = realistic-no-resurrection
    const dirSave = await harness.requestJson('/dsh-trpg/director', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'update-director' },
      body: {
        subAction: 'save',
        directorConfig: {
          partyEcology: 'fog-recruitment',
          resurrectionLaw: 'realistic-no-resurrection',
          fogOfWar: { maskHiddenSecrets: true, maskExactAffinity: true },
        },
      },
    });
    assert.equal(dirSave.status, 200);

    const updateTool = harness.tools.get('trpg_update');
    const statusTool = harness.tools.get('trpg_status');

    // Create two companions: ally-1 (with unrevealed secret & undercover faction) and ally-2
    await updateTool.execute({
      action: 'character',
      create: true,
      actor: 'ally-1',
      name: '叶微澜',
      publicRole: '温和的随行民俗学者',
      faction: 'undercover-traitor',
      hiddenSecrets: [
        {
          id: 'sec-mole-01',
          category: 'identity',
          hint: '她对古钟楼地下密道的暗门位置似乎过于熟稔。',
          truth: 'CLASSIFIED_TRUTH_UNDERCOVER_ENVOY_77',
          revealed: false,
        },
      ],
    });
    await updateTool.execute({
      action: 'character',
      create: true,
      actor: 'ally-2',
      name: '雷恩',
      publicRole: '老练护卫',
      faction: 'ally',
    });

    // 9.1 Player GET /dsh-trpg/state MUST NOT contain unrevealed truth or hidden traitor faction!
    const maskedRes = await harness.requestJson('/dsh-trpg/state');
    assert.equal(maskedRes.status, 200);
    const maskedJsonStr = JSON.stringify(maskedRes.data);
    assert.equal(maskedJsonStr.includes('CLASSIFIED_TRUTH_UNDERCOVER_ENVOY_77'), false, 'Player state must NEVER leak unrevealed secret truth');
    assert.equal(maskedJsonStr.includes('undercover-traitor'), false, 'Player state must mask unrevealed traitor faction');
    const maskedAlly1 = maskedRes.data.party.find((m) => m.id === 'ally-1');
    assert.equal(maskedAlly1.faction, 'unknown');
    assert.equal(maskedAlly1.relationship.numericMasked, true);
    assert.equal(maskedAlly1.relationship.affinity, null);
    assert.equal(maskedAlly1.hiddenSecrets[0].revealed, false);

    // 9.2 AI GM calling trpg_status view="gm_secrets" DOES see the real truth & faction
    const gmSecretsStr = await statusTool.execute({ view: 'gm_secrets' });
    assert.equal(gmSecretsStr.includes('CLASSIFIED_TRUTH_UNDERCOVER_ENVOY_77'), true);
    assert.equal(gmSecretsStr.includes('undercover-traitor'), true);

    // 9.3 Unlock secret via trpg_update action="reveal" -> now player UI receives the truth!
    await updateTool.execute({
      action: 'reveal',
      actor: 'ally-1',
      secretId: 'sec-mole-01',
      newPublicRole: '守夜司潜伏密使',
    });
    const afterReveal = (await harness.requestJson('/dsh-trpg/state')).data;
    const revealedAlly1 = afterReveal.party.find((m) => m.id === 'ally-1');
    assert.equal(revealedAlly1.hiddenSecrets[0].revealed, true);
    assert.equal(revealedAlly1.hiddenSecrets[0].truth, 'CLASSIFIED_TRUTH_UNDERCOVER_ENVOY_77');
    assert.equal(revealedAlly1.publicRole, '守夜司潜伏密使');

    // 9.4 Worldview Resurrection Law Enforcement:
    // Under realistic-no-resurrection, dead character CANNOT be revived, while mia_exited CAN be recalled!
    await updateTool.execute({
      action: 'character',
      actor: 'ally-2',
      lifeStatus: 'dead',
    });
    await assert.rejects(
      () => updateTool.execute({ action: 'character', actor: 'ally-2', revive: true }),
      /严禁复活|RESURRECTION_FORBIDDEN/,
    );

    await updateTool.execute({
      action: 'character',
      actor: 'ally-1',
      lifeStatus: 'mia_exited',
      status: '追查线索失联暂离',
    });
    await updateTool.execute({
      action: 'character',
      actor: 'ally-1',
      recall: true,
    });
    const afterMiaRecall = (await harness.requestJson('/dsh-trpg/state')).data;
    assert.equal(afterMiaRecall.party.find((m) => m.id === 'ally-1').lifeStatus, 'active');

    // Switching worldview law to mystic-revival allows reviving dead ally-2 with a mystic mark!
    await harness.requestJson('/dsh-trpg/director', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'update-director' },
      body: {
        subAction: 'save',
        directorConfig: { resurrectionLaw: 'mystic-revival' },
      },
    });
    await updateTool.execute({
      action: 'character',
      actor: 'ally-2',
      revive: true,
    });
    const afterMysticRevive = (await harness.requestJson('/dsh-trpg/state')).data;
    const revivedAlly2 = afterMysticRevive.party.find((m) => m.id === 'ally-2');
    assert.equal(revivedAlly2.lifeStatus, 'active');
    assert.ok(revivedAlly2.tags.some((t) => t.includes('逆命')));

    // Under pure-coop, betrayal to turned_hostile is blocked
    await harness.requestJson('/dsh-trpg/director', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'update-director' },
      body: {
        subAction: 'save',
        directorConfig: { partyEcology: 'pure-coop' },
      },
    });
    await assert.rejects(
      () => updateTool.execute({ action: 'character', actor: 'ally-2', lifeStatus: 'turned_hostile' }),
      /纯粹合作|pure-coop/,
    );
  } finally {
    await harness.cleanup();
  }
});

/* -------------------------------------------------------------------------- */
/* 10. v2.0.0: Manual Roll, Shop, 54-Card Poker/Decks, Skills & 6-Ending NG+  */
/* -------------------------------------------------------------------------- */

test('v2.0 inline manual roll with skill/assist/card breakdown & Thinking-Off wakeup, shop, 54-card poker, skills, and 6-ending NG+ reset', async () => {
  const harness = await createPluginHarness();
  try {
    const agent = harness.addMockAgent('session-v2-full', {
      provider: 'deepseek',
      model: 'deepseek-flash',
      reasoningEffort: 'high',
    });

    // Launch a built-in campaign
    const launched = await harness.requestJson('/dsh-trpg/campaigns/from-preset', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'launch-preset' },
      body: { presetId: 'infinite-station' },
    });
    assert.equal(launched.status, 201);
    const firstSkillId = Object.keys(launched.data.state.skillTree)[0];
    assert.ok(firstSkillId);

    // 10.1 Allocate 2 free skill points via POST /dsh-trpg/skills
    const skRes = await harness.requestJson('/dsh-trpg/skills', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'skill-action' },
      body: { subAction: 'allocate', skillId: firstSkillId, delta: 2 },
    });
    assert.equal(skRes.status, 200);
    assert.ok(skRes.data.state.skillTree[firstSkillId].level >= 2);

    // 10.2 Buy & auto-equip an equipment item from shop via POST /dsh-trpg/shop
    const equipStock = skRes.data.state.shop.stock.find((s) => s.category === 'equipment') || skRes.data.state.shop.stock[0];
    const buyRes = await harness.requestJson('/dsh-trpg/shop', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'shop-action' },
      body: { subAction: 'buy', stockId: equipStock.stockId, autoEquip: true },
    });
    assert.equal(buyRes.status, 200);
    assert.ok(buyRes.data.state.economy.balance < skRes.data.state.economy.balance);

    // 10.3 Draw 5 cards from 54-card Poker deck + draw an Ability card + flip Coin & Fortune Stick
    const pokerDraw = await harness.requestJson('/dsh-trpg/cards', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'card-action' },
      body: { subAction: 'poker-draw', count: 5 },
    });
    assert.equal(pokerDraw.status, 200);
    assert.equal(pokerDraw.data.state.randomizers.poker.hand.length, 5);
    assert.equal(pokerDraw.data.state.randomizers.poker.drawPile.length, 49);
    assert.ok(pokerDraw.data.state.randomizers.poker.lastEvaluation.comboLabel);

    const abDraw = await harness.requestJson('/dsh-trpg/cards', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'card-action' },
      body: { subAction: 'deck-draw', deckType: 'ability', count: 1 },
    });
    assert.equal(abDraw.status, 200);
    const abilityHand = abDraw.data.state.randomizers.decks.ability.hand;
    assert.ok(abilityHand.length >= 1);
    const cardToPlayId = abilityHand[0].instanceId || abilityHand[0].id;

    const coinRes = await harness.requestJson('/dsh-trpg/cards', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'card-action' },
      body: { subAction: 'coin' },
    });
    assert.equal(coinRes.status, 200);
    assert.ok(coinRes.data.state.randomizers.lastCoin);

    // 10.4 AI GM calls trpg_roll in default manual mode -> stages pendingRoll without rolling silently!
    const rollTool = harness.tools.get('trpg_roll');
    const pendingMsg = await rollTool.execute({
      expression: '1d20',
      dc: 13,
      label: launched.data.state.skillTree[firstSkillId].name,
      skillId: firstSkillId,
      stakesSuccess: '成功突入列车控制室',
      stakesFail: '触发高压电弧警报',
    }, { agent });
    assert.match(pendingMsg, /待玩家亲手掷骰/);

    const stWithPending = (await harness.requestJson('/dsh-trpg/state')).data;
    assert.ok(stWithPending.pendingRoll, 'state.pendingRoll must be staged for player visual roll');
    assert.equal(stWithPending.pendingRoll.dc, 13);

    // 10.5 Player clicks manual roll in Overview with companion assist & ability card boost!
    const assistAllyId = stWithPending.party[0].id;
    const manualRollRes = await harness.requestJson('/dsh-trpg/roll-manual', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'manual-roll' },
      body: {
        subAction: 'roll',
        assistActorId: assistAllyId,
        abilityCardIds: [cardToPlayId],
      },
    });
    assert.equal(manualRollRes.status, 200);
    assert.equal(manualRollRes.data.state.pendingRoll, null);
    assert.ok(manualRollRes.data.roll);
    assert.ok(Array.isArray(manualRollRes.data.roll.breakdown) && manualRollRes.data.roll.breakdown.length >= 3);
    assert.match(manualRollRes.data.roll.formulaText, /vs DC/);

    // Spend 1 Fate Reroll point, then confirm & wake AI GM (verifying Thinking-Off enforcement!)
    const fateBefore = manualRollRes.data.state.directorConfig.rollConfig.fateRerolls.current;
    const rerollRes = await harness.requestJson('/dsh-trpg/roll-manual', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'manual-roll' },
      body: { subAction: 'reroll' },
    });
    assert.equal(rerollRes.status, 200);
    assert.equal(rerollRes.data.roll.rerolledWithFate, true);
    assert.equal(rerollRes.data.state.directorConfig.rollConfig.fateRerolls.current, fateBefore - 1);

    agent.setRawSelection({ provider: 'deepseek', model: 'deepseek-flash', reasoningEffort: 'high' });
    const confirmWake = await harness.requestJson('/dsh-trpg/roll-manual', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'manual-roll' },
      body: { subAction: 'confirm-wakeup' },
    });
    assert.equal(confirmWake.status, 200);
    assert.equal(confirmWake.data.wokeGm, true);
    assert.equal(agent.followups.length, 1);
    assert.equal(agent.followups[0]._observedModelAtFollowup.reasoningEffort, 'off');
    assert.match(agent.followups[0].content[0].text, /^【玩家亲手掷骰结果】/);

    // 10.6 Unlock True Ending -> NG+ Reset keeps 6-ending codex progress & increments runCount!
    const updateTool = harness.tools.get('trpg_update');
    await updateTool.execute({
      action: 'ending',
      endingKey: 'true',
      title: '斩碎轮回银球',
      text: '小队挣脱主神樊笼，重返真实星空。',
    }, { agent });

    const finishedState = (await harness.requestJson('/dsh-trpg/state')).data;
    assert.equal(finishedState.campaign.status, 'finished');
    assert.equal(finishedState.blueprint.unlockedEndings.includes('true'), true);

    const ngPlus = await harness.requestJson('/dsh-trpg/director', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'update-director' },
      body: { subAction: 'reset-ng-plus' },
    });
    assert.equal(ngPlus.status, 200);
    assert.equal(ngPlus.data.state.blueprint.runCount, 2);
    assert.equal(ngPlus.data.state.blueprint.unlockedEndings.includes('true'), true);
    assert.equal(ngPlus.data.state.campaign.status, 'playing');
  } finally {
    await harness.cleanup();
  }
});

/* -------------------------------------------------------------------------- */
/* 11. v2.1.0: Real [ ... ] cordis.patch.yml Parsing, Campaign Deletion,      */
/*     Scene Rollback, Entry Deletion & Existing《云津问剑录》Save Upgrade     */
/* -------------------------------------------------------------------------- */

test('v2.1 real bracketed cordis.patch.yml parser (late-2026 models + empty llm-deepseek suppression), campaign delete, scene rollback, entry deletion, and non-destructive Yunjin upgrade', async () => {
  // 11.1 Test parseSafeProvidersFromPatchYaml on bracket-wrapped [ ... ] cordis.patch.yml fixture
  const realStylePatch = [
    '[',
    '  - id: agent-default-model',
    '    name: "@deepseek-ai/dsh-agent-default-model"',
    '    config:',
    '      provider: gateway-prod',
    '      model: deepseek-v4.1-flash-1214',
    '  - id: llm-deepseek',
    '    name: "@deepseek-ai/dsh-llm-deepseek-api-key"',
    '    config:',
    '      models: []',
    '  - id: llm-pi-ai',
    '    name: "@deepseek-ai/dsh-llm-pi-ai"',
    '    config:',
    '      providers:',
    '        gateway-prod:',
    '          displayName: "Primary Late-2026 Gateway"',
    '          apiKeyEnv: PRIVATE_GATEWAY_KEY',
    '          api: openai-completions',
    '          baseURL: https://private.example.invalid/v1',
    '          compat:',
    '            thinkingFormat: deepseek',
    '          models:',
    '            - id: deepseek-v4.1-flash-1214',
    '              name: DeepSeek-V4.1-Flash-1214',
    '              contextWindow: 131072',
    '              maxTokens: 32768',
    '              input: [text, image]',
    '              reasoningEfforts:',
    '                low: low',
    '                high: high',
    '                max: max',
    '                off: null',
    '            - id: deepseek-v4.1-flash',
    '              name: DeepSeek-V4.1-Flash',
    '              contextWindow: 131072',
    '              maxTokens: 16384',
    '              input:',
    '                - text',
    '                - image',
    '            - id: kimi-k2.7-code',
    '              name: Kimi-K2.7-Code',
    '              contextWindow: 262144',
    '              maxTokens: 32768',
    '              input: [text]',
    '            - id: qwen3.8-27b',
    '              name: Qwen3.8-27b',
    '              contextWindow: 131072',
    '              maxTokens: 16384',
    '              input: [text, image]',
    '            - id: glm-5.3-flash',
    '              name: GLM-5.3-Flash',
    '              contextWindow: 131072',
    '              maxTokens: 16384',
    '              input: [text]',
    ']',
  ].join('\n');

  const parsedPatch = parseSafeProvidersFromPatchYaml(realStylePatch);
  assert.deepEqual(parsedPatch.defaultSelection, {
    provider: 'gateway-prod',
    model: 'deepseek-v4.1-flash-1214',
  });
  assert.ok(parsedPatch.suppressedProviders.includes('deepseek'));
  assert.ok(parsedPatch.suppressedProviders.includes('deepseek-official'));
  assert.equal(parsedPatch.providers.length, 1);
  const gw = parsedPatch.providers[0];
  assert.equal(gw.id, 'gateway-prod');
  assert.equal(gw.label, 'Primary Late-2026 Gateway');
  assert.equal(gw.thinkingFormat, 'deepseek');
  assert.equal(gw.models.length, 5);

  const m1214 = gw.models.find((m) => m.id === 'deepseek-v4.1-flash-1214');
  assert.equal(m1214.contextWindow, 131072);
  assert.equal(m1214.maxTokens, 32768);
  assert.deepEqual(m1214.input, ['text', 'image']);
  assert.deepEqual(m1214.efforts, ['off', 'low', 'high', 'max']);
  assert.equal(m1214.supportsThinking, true);
  assert.equal(m1214.isReasoningOnly, false);

  for (const fastId of ['deepseek-v4.1-flash', 'kimi-k2.7-code', 'qwen3.8-27b', 'glm-5.3-flash']) {
    const fm = gw.models.find((m) => m.id === fastId);
    assert.ok(fm, `${fastId} parsed`);
    assert.equal(fm.supportsThinking, false, `${fastId} without reasoningEfforts must NOT be falsely flagged supportsThinking`);
    assert.deepEqual(fm.efforts, []);
    assert.ok(fm.maxTokens >= 16384, `${fastId} maxTokens must NOT be skipped by secret filter`);
  }
  assert.equal(JSON.stringify(parsedPatch).includes('PRIVATE_GATEWAY_KEY'), false);
  assert.equal(JSON.stringify(parsedPatch).includes('private.example.invalid'), false);

  // 11.2 Campaign Deletion + Scene Rollback + Single-Entry Deletion
  const harness = await createPluginHarness();
  try {
    const agent = harness.addMockAgent('session-v21-ops');
    const c1 = await harness.requestJson('/dsh-trpg/campaigns/from-preset', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'launch-preset' },
      body: { presetId: 'yunjin-wenjian' },
    });
    const c2 = await harness.requestJson('/dsh-trpg/campaigns/from-preset', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'launch-preset' },
      body: { presetId: 'infinite-station' },
    });
    const cid1 = c1.data.campaign.id;
    const cid2 = c2.data.campaign.id;

    // Activate cid1, do a full turn (choose -> scene -> log -> clue), then rollback-scene!
    await harness.requestJson('/dsh-trpg/campaigns/activate', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'activate-campaign' },
      body: { id: cid1 },
    });
    const sBefore = (await harness.requestJson('/dsh-trpg/state')).data;
    const initialTitle = sBefore.scene.title;

    await harness.requestJson('/dsh-trpg/choose', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'choose' },
      body: { revision: sBefore.revision, indexes: [0], texts: [sBefore.scene.choices[0]] },
    });
    const updateTool = harness.tools.get('trpg_update');
    await updateTool.execute({
      action: 'scene',
      act: '第二幕',
      title: '失物招领处暗室',
      state: '进行中',
      context: '【GM 场面】你们推开了失物招领处后方的铁门。',
      choices: ['检查账簿', '返回操场'],
      choiceContexts: ['找记录', '先撤'],
    }, { agent });
    await updateTool.execute({ action: 'log', kind: 'event', title: '误写战报', text: '这条战报将被删除。' }, { agent });
    await updateTool.execute({ action: 'clue', title: '误记线索', detail: '这条线索将被删除。' }, { agent });

    const sAfterTurn = (await harness.requestJson('/dsh-trpg/state')).data;
    assert.equal(sAfterTurn.scene.title, '失物招领处暗室');

    // Delete single log, clue, choice
    const targetLog = sAfterTurn.log.find((e) => e.title === '误写战报');
    const delLogRes = await harness.requestJson('/dsh-trpg/scene-manage', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'manage-scene' },
      body: { subAction: 'delete-log', seq: targetLog.seq },
    });
    assert.equal(delLogRes.status, 200);
    assert.equal(delLogRes.data.state.log.some((e) => e.title === '误写战报'), false);

    const delClueRes = await harness.requestJson('/dsh-trpg/scene-manage', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'manage-scene' },
      body: { subAction: 'delete-clue', title: '误记线索' },
    });
    assert.equal(delClueRes.status, 200);
    assert.equal(delClueRes.data.state.clues.some((e) => e.title === '误记线索'), false);

    const lastChoice = delClueRes.data.state.choiceHistory[delClueRes.data.state.choiceHistory.length - 1];
    const delChoiceRes = await harness.requestJson('/dsh-trpg/scene-manage', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'manage-scene' },
      body: { subAction: 'delete-choice', id: lastChoice.id },
    });
    assert.equal(delChoiceRes.status, 200);
    assert.equal(delChoiceRes.data.state.choiceHistory.some((e) => e.id === lastChoice.id), false);

    // Rollback scene back to previous playable beat!
    const rbRes = await harness.requestJson('/dsh-trpg/scene-manage', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'manage-scene' },
      body: { subAction: 'rollback-scene' },
    });
    assert.equal(rbRes.status, 200);
    assert.equal(rbRes.data.state.scene.title, initialTitle);

    // 1-click rename campaign preserves immutable id while updating title/episode
    const renRes = await harness.requestJson('/dsh-trpg/campaigns/rename', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'rename-campaign' },
      body: { id: cid1, title: '开局超豪华 S 级天赋，但怎么我剑谱是空白的？', episode: '第一卷 · 失物仓库' },
    });
    assert.equal(renRes.status, 200);
    assert.equal(renRes.data.campaign.id, cid1);
    assert.equal(renRes.data.campaign.title, '开局超豪华 S 级天赋，但怎么我剑谱是空白的？');
    assert.equal(renRes.data.state.campaign.id, cid1);

    // CSRF block on delete-campaign
    const csrfDel = await harness.requestJson('/dsh-trpg/campaigns/delete', {
      method: 'POST',
      body: { id: cid2 },
    });
    assert.equal(csrfDel.status, 403);

    // Delete cid2 -> cid1 remains active; delete cid1 -> empty catalog!
    const del2 = await harness.requestJson('/dsh-trpg/campaigns/delete', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'delete-campaign' },
      body: { id: cid2 },
    });
    assert.equal(del2.status, 200);
    assert.equal(del2.data.empty, false);
    assert.equal(del2.data.activeCampaignId, cid1);

    const del1 = await harness.requestJson('/dsh-trpg/campaigns/delete', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'delete-campaign' },
      body: { id: cid1 },
    });
    assert.equal(del1.status, 200);
    assert.equal(del1.data.empty, true);
    const emptyState = (await harness.requestJson('/dsh-trpg/state')).data;
    assert.equal(emptyState.empty, true);
  } finally {
    await harness.cleanup();
  }

  // 11.3 Non-destructive live upgrade of existing in-progress《云津问剑录》save (rev 121)
  const legacyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-trpg-yunjin-legacy-'));
  const legacyStatePath = path.join(legacyDir, 'campaign.json');
  atomicWriteJson(legacyStatePath, {
    schemaVersion: 1,
    revision: 121,
    updatedAt: '2026-12-29T18:00:00.000Z',
    campaign: { id: 'yunjin-wenjian', title: '《云津问剑录》', episode: '第四幕 · 失物深库', status: 'playing', statusLabel: '进行中' },
    scene: { id: 'act4-vault', act: '第四幕', title: '听雨剑匣前', summary: '剑气微鸣', choices: ['握剑试心', '请苏青梧布阵'], choiceContexts: ['直面剑意', '稳妥推进'] },
    player: { id: 'pc', name: '沈行舟', hp: 14, maxHp: 18, qi: 7, maxQi: 10, items: ['旧校园卡', '半张剑谱残页'] },
    party: [
      { id: 'wen-jianxia', name: '温见夏', role: '代理社长', hp: 16, maxHp: 18 },
      { id: 'su-qingwu', name: '苏青梧', role: '军师财务', hp: 15, maxHp: 15 },
      { id: 'zhao-keyin', name: '赵可茵', role: '医修学妹', hp: 14, maxHp: 14 },
    ],
    clues: [{ id: 'c1', title: '三年前的登记簿', detail: '签字笔迹被刻意刮去。' }],
    log: [{ seq: 12, kind: 'scene', title: '潜入深库', text: '四人避开了值班室巡查。' }],
    rolls: [{ seq: 9, total: 19, label: '观势检定', success: true }],
    choiceHistory: [{ id: 'ch-1', seq: 1, text: '先去失物招领处' }],
    clock: { label: '社团年审', value: 5, max: 8 },
    flags: { metUncleZhou: true },
  });
  const legacyHarness = await createPluginHarness({ dataDir: legacyDir, statePath: legacyStatePath, keepTempDir: true });
  try {
    const upgradedRes = await legacyHarness.requestJson('/dsh-trpg/state');
    assert.equal(upgradedRes.status, 200);
    assert.equal(upgradedRes.data.revision, 121, 'Non-destructive upgrade must preserve exact revision 121');
    assert.equal(upgradedRes.data.scene.title, '听雨剑匣前');
    assert.equal(upgradedRes.data.player.hp, 14);
    assert.equal(upgradedRes.data.clues.length, 1);
    assert.equal(upgradedRes.data.flags.metUncleZhou, true);
    assert.ok(upgradedRes.data.worldFramework, 'worldFramework injected onto legacy Yunjin save');
    assert.ok(upgradedRes.data.characterShops && upgradedRes.data.characterShops.pc, 'per-character shops initialized');
    assert.equal(upgradedRes.data.player.pages.length, 10, 'Legacy Yunjin save upgraded to 10-page sword manual (0/10)');
    assert.equal(JSON.stringify(upgradedRes.data.player.abilities || []).includes('没写完的灵根'), false, 'Legacy sloppy ability replaced');
    assert.equal(JSON.stringify(upgradedRes.data.player.abilities || []).includes('太初剑意 · 逆转空页'), true, 'Upgraded S-rank ability present');
  } finally {
    await legacyHarness.cleanup();
    fs.rmSync(legacyDir, { recursive: true, force: true });
  }
});

/* -------------------------------------------------------------------------- */
/* 12. v2.1.0: Per-Character Gated Shops, Trust/Deception Verify, Squad Split,*/
/*     Duration/Scoreboard, 3960+ Traits (生死相依) & Hybrid Offline Continuity*/
/* -------------------------------------------------------------------------- */

test('v2.1 per-character gated shops, sprint scoreboard, squad_split, deception + verify-sheet, 3960+ traits (生死相依), and hybrid offline/reconnect sync', async () => {
  const harness = await createPluginHarness();
  try {
    // Launch manor-mystery (starts with low trust & deceptive undercover companion!)
    const launched = await harness.requestJson('/dsh-trpg/campaigns/from-preset', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'launch-preset' },
      body: { presetId: 'manor-mystery' },
    });
    assert.equal(launched.status, 201);
    const st0 = launched.data.state;

    // 12.1 v2.3.0 Play Mode isolates personal shop to viewerId ('pc') ONLY; Director Mode exposes all per-character shops!
    const playShopActorIds = Object.keys(st0.characterShops || {});
    assert.deepEqual(playShopActorIds, ['pc'], 'Play Mode must strictly isolate characterShops to viewerId only');
    const dirUnlock = await harness.requestJson('/dsh-trpg/director-auth', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'director-auth' },
      body: { subAction: 'unlock', pin: 'trpg2026' },
    });
    assert.equal(dirUnlock.status, 200);
    assert.ok(Object.keys(dirUnlock.data.state.characterShops || {}).length >= 2, 'Director Mode exposes multiple per-character shops');
    await harness.requestJson('/dsh-trpg/director-auth', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'director-auth', 'x-dsh-trpg-director-token': dirUnlock.data.directorToken },
      body: { subAction: 'lock' },
    });
    const firstGoldRefresh = await harness.requestJson('/dsh-trpg/shop', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'shop-action' },
      body: { subAction: 'refresh', actorId: 'pc', trigger: 'cooldown-gold' },
    });
    assert.equal(firstGoldRefresh.status, 200);
    const pcEligAfter = firstGoldRefresh.data.state.systemMeta.shopEligibilityByActor.pc;
    assert.equal(pcEligAfter.canRefreshNow, false, 'Shop immediately enters cooldown after refresh (no 1-second spam refresh)');
    assert.ok(pcEligAfter.turnsRemaining > 0);

    const blockedRefresh = await harness.requestJson('/dsh-trpg/shop', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'shop-action' },
      body: { subAction: 'refresh', actorId: 'pc', trigger: 'cooldown-gold' },
    });
    assert.equal(blockedRefresh.status, 400);

    // Drawing a card unlocks free cardRefreshReady!
    const cardDrawRes = await harness.requestJson('/dsh-trpg/cards', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'card-action' },
      body: { subAction: 'deck-draw', deckType: 'ability', count: 1 },
    });
    assert.equal(cardDrawRes.status, 200);
    assert.equal(cardDrawRes.data.state.systemMeta.shopEligibilityByActor.pc.cardRefreshReady, true);

    const cardRefreshRes = await harness.requestJson('/dsh-trpg/shop', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'shop-action' },
      body: { subAction: 'refresh', actorId: 'pc', trigger: 'card-charge' },
    });
    assert.equal(cardRefreshRes.status, 200);

    // 12.2 Hot-switch duration to short-sprint -> advance stage -> scoreboard!
    const setDur = await harness.requestJson('/dsh-trpg/director', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'update-director' },
      body: { subAction: 'set-duration', mode: 'short-sprint', targetNodes: 2 },
    });
    assert.equal(setDur.status, 200);
    assert.equal(setDur.data.state.directorConfig.duration.mode, 'short-sprint');

    const boardRes = await harness.requestJson('/dsh-trpg/director', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'update-director' },
      body: { subAction: 'scoreboard' },
    });
    assert.equal(boardRes.status, 200);
    assert.ok(boardRes.data.scoreboard && boardRes.data.scoreboard.rankings.length >= 1);
    assert.equal(boardRes.data.scoreboard.rankings[0].rank, 1);

    // 12.3 Dynamic squad_split & deception + active verify-sheet!
    const updateTool = harness.tools.get('trpg_update');
    const ally0 = st0.party[0];
    await updateTool.execute({
      action: 'squad_split',
      subAction: 'split',
      reason: '庄园走廊塌方将队伍冲散',
      groups: [
        { id: 'g-a', name: '东翼探索组', location: '画廊', memberIds: ['pc'], isPlayerGroup: true },
        { id: 'g-b', name: '地窖隔离组', location: '酒窖', memberIds: [ally0.id], isPlayerGroup: false },
      ],
    });
    await updateTool.execute({
      action: 'deception',
      actor: ally0.id,
      subAction: 'set',
      deceptionDc: 2,
      hiddenItems: ['失窃的密室黄铜钥匙'],
      plantedFakeItems: ['普通手帕'],
    });
    const maskedBeforeVerify = (await harness.requestJson('/dsh-trpg/state')).data;
    assert.equal(maskedBeforeVerify.squadTopology.mode, 'split-squads');
    assert.equal(JSON.stringify(maskedBeforeVerify).includes('失窃的密室黄铜钥匙'), false, 'Hidden contraband masked before verification');

    const verifyRes = await harness.requestJson('/dsh-trpg/verify-sheet', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'verify-sheet' },
      body: { actorId: ally0.id, aspect: 'items' },
    });
    assert.equal(verifyRes.status, 200);
    assert.ok(['deception_exposed', 'verified_genuine', 'inconclusive'].includes(verifyRes.data.verdict));

    // 12.4 Search 3,960+ traits for 生死相依 and apply to companion -> trust locked to 100 & sheet unlocked!
    const searchTraits = await harness.requestJson('/dsh-trpg/traits?q=' + encodeURIComponent('生死相依'));
    assert.equal(searchTraits.status, 200);
    if (searchTraits.data.totalAvailable >= 3900) {
      const bondTrait = searchTraits.data.items.find((t) => t.id === 'life-and-death-bond');
      assert.ok(bondTrait, 'Found life-and-death-bond trait in /dsh-trpg/traits');
      const applyTrait = await harness.requestJson('/dsh-trpg/traits', {
        method: 'POST',
        headers: { 'x-dsh-trpg-action': 'apply-traits' },
        body: { actorId: ally0.id, traitIds: ['life-and-death-bond'] },
      });
      assert.equal(applyTrait.status, 200);
      const bondedAlly = applyTrait.data.state.party.find((m) => m.id === ally0.id);
      assert.equal(bondedAlly.sheetLockState && bondedAlly.sheetLockState.statsLocked, false);
    }

    // 12.5 Hybrid Online/Offline Continuity: Connect -> Handshake -> Disconnect -> Offline Local Advance -> Reconnect Resync!
    const handshakes = [];
    const syncServer = http.createServer(async (req, res) => {
      const urlObj = new URL(req.url || '/', 'http://127.0.0.1');
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {};
      res.setHeader('content-type', 'application/json; charset=utf-8');
      if (req.method === 'GET' && urlObj.pathname === '/api/health') {
        res.end(JSON.stringify({ ok: true, version: '2.1.0', roomCount: 1, onlineCount: 1 }));
        return;
      }
      if (req.method === 'GET' && urlObj.pathname === '/api/rooms') {
        res.end(JSON.stringify({ ok: true, rooms: [] }));
        return;
      }
      if (req.method === 'POST' && urlObj.pathname === '/api/sync/handshake') {
        handshakes.push(body);
        const results = (body.campaigns || []).map((c) => ({
          campaignId: c.campaignId,
          roomCode: c.roomCode || 'SYNC01',
          playerToken: 'tok-sync-host',
          role: 'host',
          action: c.localOfflineDirty ? 'backed_up_server_and_adopted_client' : 'uploaded_new',
          backupFile: c.localOfflineDirty ? `SYNC01-${c.campaignId}-pre-resync-rev${Math.max(1, (c.revision || 1) - 1)}.json` : undefined,
          previousServerRevision: Math.max(1, (c.revision || 1) - 1),
          revision: c.revision,
          state: c.state,
        }));
        res.end(JSON.stringify({ ok: true, activeRoomCode: 'SYNC01', results }));
        return;
      }
      if (req.method === 'GET' && urlObj.pathname === '/api/rooms/SYNC01') {
        res.end(JSON.stringify({
          ok: true,
          room: { roomCode: 'SYNC01', hostClientId: body.clientId || '', members: [], currentRound: { submissions: [] } },
          state: handshakes[handshakes.length - 1].campaigns[0].state,
        }));
        return;
      }
      if (req.method === 'POST' && urlObj.pathname === '/api/rooms/SYNC01/state') {
        res.end(JSON.stringify({ ok: true, state: body.state }));
        return;
      }
      res.statusCode = 404;
      res.end(JSON.stringify({ ok: false }));
    });
    await new Promise((r) => syncServer.listen(0, '127.0.0.1', r));
    const syncPort = syncServer.address().port;
    const syncUrl = `http://127.0.0.1:${syncPort}`;

    const connRes = await harness.requestJson('/dsh-trpg/mp/connect', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'mp-connect' },
      body: { serverUrl: syncUrl, nickname: '续接旅人' },
    });
    assert.equal(connRes.status, 200);
    assert.equal(handshakes.length, 1, 'Connect auto-triggered POST /api/sync/handshake');
    assert.equal(connRes.data.continuityMode, 'cloud-hosted');

    // Shut down server to simulate sudden disconnect!
    await new Promise((r) => syncServer.close(r));
    if (typeof syncServer.closeAllConnections === 'function') syncServer.closeAllConnections();

    // Perform local gameplay mutation while server is offline -> seamlessly falls back to offline-local & marks localOfflineDirty!
    await updateTool.execute({ action: 'log', kind: 'note', title: '离线推进记录', text: '断网期间在本地继续游玩！' });
    const offlineStatus = (await harness.requestJson('/dsh-trpg/mp/status')).data;
    assert.equal(offlineStatus.continuityMode, 'offline-local');
    assert.equal(offlineStatus.offlineDetached, true);
    assert.equal(offlineStatus.hasOfflineDirtySaves, true);

    // Bring server back on the same port -> call POST /dsh-trpg/mp/resync -> server backs up & adopts client's dirty save!
    await new Promise((r) => syncServer.listen(syncPort, '127.0.0.1', r));
    try {
      const resyncRes = await harness.requestJson('/dsh-trpg/mp/resync', {
        method: 'POST',
        headers: { 'x-dsh-trpg-action': 'mp-resync' },
        body: {},
      });
      assert.equal(resyncRes.status, 200);
      assert.equal(resyncRes.data.reconnected, true);
      assert.equal(handshakes.length, 2);
      assert.equal(handshakes[1].campaigns.some((c) => c.localOfflineDirty === true), true);
      assert.match(resyncRes.data.banner, /云端旧档已安全备份/);
      const backOnline = (await harness.requestJson('/dsh-trpg/mp/status')).data;
      assert.equal(backOnline.continuityMode, 'cloud-hosted');
      assert.equal(backOnline.hasOfflineDirtySaves, false);
    } finally {
      await new Promise((r) => syncServer.close(r));
      if (typeof syncServer.closeAllConnections === 'function') syncServer.closeAllConnections();
    }
  } finally {
    await harness.cleanup();
  }
});

/* -------------------------------------------------------------------------- */
/* 13. v2.2.0: Non-Linear Text World Atlas (/dsh-trpg/map), Fog Exploration,  */
/*     Dungeon Invitation Check (生死相依 Auto-Accept) & Multi-POV Narratives  */
/* -------------------------------------------------------------------------- */

test('v2.2 non-linear text world atlas, fog exploration, travel & rest, dungeon invite (incl. 生死相依 auto-accept), and Multi-POV offscreenNarratives', async () => {
  const harness = await createPluginHarness();
  try {
    // Launch #1 Default《云津问剑录》(fog-open-world 14-location campus atlas)
    const launched = await harness.requestJson('/dsh-trpg/campaigns/from-preset', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'launch-preset' },
      body: { presetId: 'yunjin-wenjian' },
    });
    assert.equal(launched.status, 201);

    // 13.1 GET /dsh-trpg/map returns hydrated text world atlas with locations & actorLocations
    const mapRes = await harness.requestJson('/dsh-trpg/map');
    assert.equal(mapRes.status, 200);
    assert.equal(mapRes.data.ok, true);
    assert.ok(mapRes.data.worldMap && Array.isArray(mapRes.data.worldMap.locations));
    assert.ok(mapRes.data.worldMap.locations.length >= 12, 'At least 12 interconnected text locations');

    // 13.2 Explore current location to lift fog, then rest at home
    const exploreRes = await harness.requestJson('/dsh-trpg/map', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'map-action' },
      body: { subAction: 'explore' },
    });
    assert.equal(exploreRes.status, 200);
    assert.equal(exploreRes.data.ok, true);

    const restRes = await harness.requestJson('/dsh-trpg/map', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'map-action' },
      body: { subAction: 'rest-home' },
    });
    assert.equal(restRes.status, 200);
    assert.equal(restRes.data.ok, true);

    // 13.3 Equip 生死相依 on first companion -> invite-dungeon MUST auto-accept with zero check!
    const st = restRes.data.state;
    const ally0 = st.party[0];
    const dungeonLoc = st.worldMap.locations.find((l) => l.zoneType === 'dungeon') || st.worldMap.locations[st.worldMap.locations.length - 1];
    assert.ok(dungeonLoc);

    await harness.requestJson('/dsh-trpg/traits', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'apply-traits' },
      body: { actorId: ally0.id, traitIds: ['life-and-death-bond'] },
    });

    const inviteRes = await harness.requestJson('/dsh-trpg/map', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'map-action' },
      body: {
        subAction: 'invite-dungeon',
        targetActorId: ally0.id,
        destinationId: dungeonLoc.id,
        approach: 'affinity',
      },
    });
    assert.equal(inviteRes.status, 200);
    assert.equal(inviteRes.data.result.accepted, true);
    assert.equal(inviteRes.data.result.autoAccepted, true, '生死相依 companion must auto-accept dungeon invite');

    // 13.4 Enter dungeon with expedition squad, then write scene with Multi-POV offscreenNarratives!
    const enterRes = await harness.requestJson('/dsh-trpg/map', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'map-action' },
      body: { subAction: 'enter-dungeon', destinationId: dungeonLoc.id },
    });
    assert.equal(enterRes.status, 200);

    const updateTool = harness.tools.get('trpg_update');
    await updateTool.execute({
      action: 'scene',
      act: '副本推进',
      title: `深入「${dungeonLoc.name}」`,
      state: '进行中',
      context: '【GM 场面】你与同行伙伴踏入幽深的禁区回廊。',
      choices: ['继续深入探查', '原地戒备观察'],
      choiceContexts: ['寻找核心目标', '稳妥布防'],
      offscreenNarratives: [
        {
          locationName: '二食堂三楼',
          actorNames: ['苏青梧', '赵可茵'],
          activityTag: '留守后勤',
          narration: '苏青梧正对着社团账本推演布阵节点，赵可茵端来两杯热姜茶，悄悄给你们留了应急药包。',
          clueOrImpact: '返回后可领取额外补给',
        },
      ],
    });
    const afterScene = (await harness.requestJson('/dsh-trpg/state')).data;
    assert.ok(Array.isArray(afterScene.scene.offscreenNarratives) && afterScene.scene.offscreenNarratives.length >= 1);
    assert.equal(afterScene.scene.offscreenNarratives[0].locationName, '二食堂三楼');
  } finally {
    await harness.cleanup();
  }
});

/* -------------------------------------------------------------------------- */
/* 14. v2.3.0 Director Mode PIN Auth & Strict Play Mode Perspective Isolation */
/* -------------------------------------------------------------------------- */

test('v2.3.0 Director Mode PIN auth (trpg2026), strict Play Mode perspective isolation, and dual-layer perceivedBy ledger', async () => {
  const harness = await createPluginHarness();
  try {
    const launched = await harness.requestJson('/dsh-trpg/campaigns/from-preset', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'launch-preset' },
      body: { presetId: 'manor-mystery' },
    });
    assert.equal(launched.status, 201);

    // Equip hidden trait on companion so we can verify Play Mode strips it while Director Mode shows it
    const ally0Id = launched.data.state.party[0].id;
    const eqRes = await harness.requestJson('/dsh-trpg/traits', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'apply-traits' },
      body: { actorId: ally0Id, traitIds: ['smiling-backstabber'] },
    });
    assert.equal(eqRes.status, 200);

    // 14.1 Unauthenticated GET /state?viewMode=director MUST be ignored and stay in Play Mode!
    const spoofedDir = (await harness.requestJson('/dsh-trpg/state?viewMode=director')).data;
    assert.equal(spoofedDir.systemMeta.viewMode, 'player');
    assert.deepEqual(Object.keys(spoofedDir.characterShops || {}), ['pc']);
    const playAlly0 = spoofedDir.party.find((m) => m.id === ally0Id);
    assert.ok(playAlly0);
    assert.equal((playAlly0.initialTraits || []).length, 0, 'Play Mode must hide other actors traits');
    assert.equal((playAlly0.traits || []).length, 0, 'Play Mode must hide other actors traits array');
    assert.notEqual(playAlly0.factionLabel, '可靠队友');

    // 14.2 Wrong PIN rejected with 403
    const badPin = await harness.requestJson('/dsh-trpg/director-auth', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'director-auth' },
      body: { subAction: 'unlock', pin: 'wrong-pin' },
    });
    assert.equal(badPin.status, 403);
    assert.equal(badPin.data.code, 'DIRECTOR_PIN_INVALID');

    // 14.3 Correct default PIN 'trpg2026' unlocks Director Mode & returns directorToken
    const okPin = await harness.requestJson('/dsh-trpg/director-auth', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'director-auth' },
      body: { subAction: 'unlock', pin: 'trpg2026' },
    });
    assert.equal(okPin.status, 200);
    assert.equal(okPin.data.viewMode, 'director');
    assert.ok(okPin.data.directorToken);

    // Authenticated GET /state returns full Director view (all shops + companion traits!)
    const dirState = (await harness.requestJson('/dsh-trpg/state?viewMode=director', {
      headers: { 'x-dsh-trpg-director-token': okPin.data.directorToken },
    })).data;
    assert.equal(dirState.systemMeta.viewMode, 'director');
    assert.ok(Object.keys(dirState.characterShops || {}).length >= 2);

    // 14.4 Change PIN while authenticated, then lock back to Play Mode & verify new PIN works
    const chPin = await harness.requestJson('/dsh-trpg/director-auth', {
      method: 'POST',
      headers: {
        'x-dsh-trpg-action': 'director-auth',
        'x-dsh-trpg-director-token': okPin.data.directorToken,
      },
      body: { subAction: 'change-pin', newPin: 'secret99' },
    });
    assert.equal(chPin.status, 200);

    const locked = await harness.requestJson('/dsh-trpg/director-auth', {
      method: 'POST',
      headers: {
        'x-dsh-trpg-action': 'director-auth',
        'x-dsh-trpg-director-token': okPin.data.directorToken,
      },
      body: { subAction: 'lock' },
    });
    assert.equal(locked.status, 200);
    assert.equal(locked.data.viewMode, 'player');

    const newPinRes = await harness.requestJson('/dsh-trpg/director-auth', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'director-auth' },
      body: { subAction: 'unlock', password: 'secret99' },
    });
    assert.equal(newPinRes.status, 200);

    // 14.4b Static client.js regression checks for Director PIN modal confirm UX (v2.3.1)
    const clientSrc = fs.readFileSync(path.join(PKG_TRPG, 'client.js'), 'utf8');
    assert.match(clientSrc, /'data-action':\s*'director-pin-confirm'/, 'Director PIN confirm button must carry data-action');
    assert.match(clientSrc, /onSubmit:\s*handleConfirm/, 'DirectorPinModal must submit via native <form> onSubmit');
    assert.match(clientSrc, /\.dt-modal-backdrop\s*\{[^}]*z-index:\s*10050/, 'Modal backdrop z-index must sit above host chrome');
    assert.ok(clientSrc.includes('🔓 已进入导演模式') && clientSrc.includes('❌ 密码错误'), 'Director PIN must emit clear success/error toast');

    // 14.5 Dual-layer perceivedBy ledger: record claimed stats via /dsh-trpg/perceived
    const percRes = await harness.requestJson('/dsh-trpg/perceived', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'update-perceived' },
      body: {
        targetActorId: ally0Id,
        knownRole: '自称落魄管家',
        attributes: { 体质: 8 },
        items: ['黄铜怀表'],
        note: '对方口头宣称自己体弱多病',
        source: 'dialogue',
      },
    });
    assert.equal(percRes.status, 200);
    assert.equal(percRes.data.ok, true);
  } finally {
    await harness.cleanup();
  }
});

/* -------------------------------------------------------------------------- */
/* 15. v2.3.0 Living World NPC Side-Quest & Barter Board (/dsh-trpg/npcs)     */
/* -------------------------------------------------------------------------- */

test('v2.3.0 Living World NPC board: 6 Yunjin NPCs with chat/barter/side_quest without advancing main plot', async () => {
  const harness = await createPluginHarness();
  try {
    const launched = await harness.requestJson('/dsh-trpg/campaigns/from-preset', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'launch-preset' },
      body: { presetId: 'yunjin-wenjian' },
    });
    assert.equal(launched.status, 201);
    const initialSceneTitle = launched.data.state.scene.title;

    const npcListRes = await harness.requestJson('/dsh-trpg/npcs');
    assert.equal(npcListRes.status, 200);
    assert.ok(Array.isArray(npcListRes.data.npcs) && npcListRes.data.npcs.length >= 6, 'Yunjin preset seeds 6 showcase NPCs');
    const zhouBo = npcListRes.data.npcs.find((n) => n && n.name && n.name.includes('周伯'));
    assert.ok(zhouBo, '周伯 must be present in Yunjin NPC board');
    // Play Mode must strip trueAttributes on NPCs
    assert.equal(zhouBo.trueAttributes, undefined);

    // Chat with 周伯 -> must not advance main plot
    const chatRes = await harness.requestJson('/dsh-trpg/npcs', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'npc-action' },
      body: { subAction: 'interact', npcId: zhouBo.id, actionType: 'chat' },
    });
    assert.equal(chatRes.status, 200);
    assert.equal(chatRes.data.advancesMainPlot, false);
    assert.equal(chatRes.data.state.scene.title, initialSceneTitle, 'NPC chat must NOT railroad main plot scene');

    // Accept side quest from 周伯
    const quest = (zhouBo.sideQuests || [])[0];
    assert.ok(quest, '周伯 has a side quest');
    const qRes = await harness.requestJson('/dsh-trpg/npcs', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'npc-action' },
      body: { subAction: 'interact', npcId: zhouBo.id, actionType: 'side_quest', questId: quest.id },
    });
    assert.equal(qRes.status, 200);
    assert.equal(qRes.data.advancesMainPlot, false);
    const updatedZhou = qRes.data.state.npcs.find((n) => n.id === zhouBo.id);
    assert.equal(updatedZhou.sideQuests.find((q) => q.id === quest.id).status, 'active');
  } finally {
    await harness.cleanup();
  }
});

/* -------------------------------------------------------------------------- */
/* 16. v2.3.0 Opening Core Traits (56) + Mid-Game 3-Choice Awakening Draft    */
/* -------------------------------------------------------------------------- */

test('v2.3.0 Opening core traits pool (56) and mid-game 3-choice trait awakening draft (draw -> reroll -> claim)', async () => {
  const harness = await createPluginHarness();
  try {
    await harness.requestJson('/dsh-trpg/campaigns/from-preset', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'launch-preset' },
      body: { presetId: 'yunjin-wenjian' },
    });

    const openingRes = await harness.requestJson('/dsh-trpg/traits?opening=1&random=3');
    assert.equal(openingRes.status, 200);
    assert.equal(openingRes.data.openingCore, true);
    assert.ok(openingRes.data.totalAvailable >= 50, 'Opening core traits pool has 56 curated traits');
    assert.equal(openingRes.data.items.length, 3);

    // Trigger mid-game 3-choice trait awakening draft
    const drawRes = await harness.requestJson('/dsh-trpg/traits', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'apply-traits' },
      body: { subAction: 'draw-midgame', actorId: 'pc', triggerReason: '通过首场剑试' },
    });
    assert.equal(drawRes.status, 200);
    assert.equal(drawRes.data.draft.choices.length, 3);
    assert.equal(drawRes.data.draft.rerollsLeft, 1);

    // Reroll once
    const rerollRes = await harness.requestJson('/dsh-trpg/traits', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'apply-traits' },
      body: { subAction: 'reroll-draft', actorId: 'pc' },
    });
    assert.equal(rerollRes.status, 200);
    assert.equal(rerollRes.data.draft.rerollsLeft, 0);
    assert.equal(rerollRes.data.draft.choices.length, 3);

    // Claim choice 0
    const pickedTrait = rerollRes.data.draft.choices[0];
    const claimRes = await harness.requestJson('/dsh-trpg/traits', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'apply-traits' },
      body: { subAction: 'claim-draft', actorId: 'pc', traitId: pickedTrait.id },
    });
    assert.equal(claimRes.status, 200);
    assert.ok((claimRes.data.state.player.traits || []).some((t) => t.id === pickedTrait.id));
    assert.equal(claimRes.data.state.traitDrafts && claimRes.data.state.traitDrafts.pc, undefined);
  } finally {
    await harness.cleanup();
  }
});

/* -------------------------------------------------------------------------- */
/* 17. v2.3.0 SOLO-Only Handshake Isolation, Autopilot/AwayDigest & Save Vault*/
/* -------------------------------------------------------------------------- */

test('v2.3.0 SOLO-only cloud sync isolation, multiplayer leave autopilot + away digest, and Cloud Save Vault branching', async () => {
  const vaultStore = new Map();
  let handshakeCalls = 0;
  let leaveBody = null;

  const mockVaultHub = http.createServer(async (req, res) => {
    const urlObj = new URL(req.url || '/', 'http://127.0.0.1');
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {};

    res.setHeader('content-type', 'application/json; charset=utf-8');
    if (req.method === 'GET' && urlObj.pathname === '/api/health') {
      res.end(JSON.stringify({ ok: true, version: '2.3.0', roomCount: 1, onlineCount: 2 }));
      return;
    }
    if (req.method === 'GET' && urlObj.pathname === '/api/rooms') {
      res.end(JSON.stringify({ ok: true, rooms: [] }));
      return;
    }
    if (req.method === 'POST' && urlObj.pathname === '/api/sync/handshake') {
      handshakeCalls += 1;
      res.end(JSON.stringify({ ok: true, results: [] }));
      return;
    }
    if (req.method === 'POST' && urlObj.pathname === '/api/rooms/MP9999/join') {
      res.end(JSON.stringify({
        ok: true,
        roomCode: 'MP9999',
        playerToken: 'tok-mp9999',
        role: 'player',
        member: { clientId: body.clientId, nickname: body.nickname, claimedActorId: 'ally-1', online: true },
        awayDigest: {
          actorId: 'ally-1',
          summary: '你离开期间队伍探索了钟楼，保守 AI 替你稳住了血线。',
          entries: [{ sceneTitle: '钟楼一层', summary: '发现旧钥匙', actorAction: '保守警戒掩护队友' }],
        },
        room: {
          roomCode: 'MP9999',
          hostClientId: 'host-other',
          turnMode: 'all-ready',
          members: [
            { clientId: 'host-other', nickname: '房主', online: true },
            { clientId: body.clientId, nickname: body.nickname, claimedActorId: 'ally-1', online: true },
          ],
          currentRound: { submissions: [] },
        },
        state: {
          campaign: { id: 'mp-MP9999', title: '联机钟楼团', status: 'playing' },
          revision: 9,
          scene: { title: '钟楼一层', choices: ['检查钟摆'] },
          player: { id: 'pc', name: '主角' },
          party: [{ id: 'ally-1', name: '林汐' }],
        },
      }));
      return;
    }
    if (req.method === 'GET' && urlObj.pathname === '/api/rooms/MP9999') {
      res.end(JSON.stringify({
        ok: true,
        room: {
          roomCode: 'MP9999',
          hostClientId: 'host-other',
          turnMode: 'all-ready',
          members: [{ clientId: 'host-other', nickname: '房主', online: true }],
          currentRound: { submissions: [] },
        },
        state: {
          campaign: { id: 'mp-MP9999', title: '联机钟楼团', status: 'playing' },
          revision: 9,
          scene: { title: '钟楼一层', choices: ['检查钟摆'] },
          player: { id: 'pc', name: '主角' },
          party: [{ id: 'ally-1', name: '林汐' }],
        },
      }));
      return;
    }
    if (req.method === 'POST' && urlObj.pathname === '/api/rooms/MP9999/away-digest') {
      res.end(JSON.stringify({ ok: true, digest: { summary: '已确认' } }));
      return;
    }
    if (req.method === 'POST' && urlObj.pathname === '/api/rooms/MP9999/leave') {
      leaveBody = body;
      res.end(JSON.stringify({ ok: true }));
      return;
    }
    if (req.method === 'GET' && urlObj.pathname === '/api/vault') {
      res.end(JSON.stringify({ ok: true, slots: Array.from(vaultStore.values()).map((v) => v.slot) }));
      return;
    }
    if (req.method === 'POST' && urlObj.pathname === '/api/vault/save') {
      const slotId = `slot-${vaultStore.size + 1}`;
      const slot = {
        slotId,
        campaignId: body.campaignId || 'yunjin-wenjian',
        label: body.label || '快照',
        branchName: body.branchName || '',
        parentSlotId: body.parentSlotId || null,
        slotKind: body.slotKind || 'manual-save',
        revision: (body.state && body.state.revision) || 0,
        sceneTitle: (body.state && body.state.scene && body.state.scene.title) || '',
        sourceDevice: body.sourceDevice || 'dsh-plugin',
        savedAt: new Date().toISOString(),
      };
      vaultStore.set(slotId, { slot, state: body.state });
      res.end(JSON.stringify({ ok: true, slot }));
      return;
    }
    const slotMatch = urlObj.pathname.match(/^\/api\/vault\/([^/]+)$/);
    if (slotMatch && req.method === 'GET') {
      const hit = vaultStore.get(slotMatch[1]);
      if (!hit) { res.statusCode = 404; res.end(JSON.stringify({ ok: false })); return; }
      res.end(JSON.stringify({ ok: true, slot: hit.slot, state: hit.state }));
      return;
    }
    if (slotMatch && req.method === 'DELETE') {
      vaultStore.delete(slotMatch[1]);
      res.end(JSON.stringify({ ok: true, deleted: true }));
      return;
    }
    res.statusCode = 404;
    res.end(JSON.stringify({ ok: false }));
  });

  await new Promise((r) => mockVaultHub.listen(0, '127.0.0.1', r));
  const hubUrl = `http://127.0.0.1:${mockVaultHub.address().port}`;

  const harness = await createPluginHarness();
  try {
    await harness.requestJson('/dsh-trpg/campaigns/from-preset', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'launch-preset' },
      body: { presetId: 'yunjin-wenjian' },
    });

    // Connect -> Solo handshake executes once
    const conn = await harness.requestJson('/dsh-trpg/mp/connect', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'mp-connect' },
      body: { serverUrl: hubUrl, nickname: '小徐' },
    });
    assert.equal(conn.status, 200);
    assert.equal(handshakeCalls, 1, 'Solo mode runs sync handshake once on connect');

    // 17.1 Cloud Save Vault: upload snapshot -> download -> upload parallel branch with parentSlotId!
    const upSnap = await harness.requestJson('/dsh-trpg/vault/upload', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'vault-upload' },
      body: { mode: 'snapshot', label: '失物仓库分支前' },
    });
    assert.equal(upSnap.status, 200);
    const slot1Id = upSnap.data.slot.slotId;
    assert.equal(upSnap.data.slot.label, '失物仓库分支前');

    const dlRes = await harness.requestJson('/dsh-trpg/vault/download', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'vault-download' },
      body: { slotId: slot1Id },
    });
    assert.equal(dlRes.status, 200);
    assert.equal(dlRes.data.state.syncMeta.branchedFromSlotId, slot1Id);

    const upBranch = await harness.requestJson('/dsh-trpg/vault/upload', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'vault-upload' },
      body: { mode: 'branch', branchName: '独行支线时空' },
    });
    assert.equal(upBranch.status, 200);
    assert.equal(upBranch.data.slot.slotKind, 'parallel-branch');
    assert.equal(upBranch.data.slot.parentSlotId, slot1Id, 'Parallel branch must link parentSlotId');

    const listVault = await harness.requestJson('/dsh-trpg/vault');
    assert.equal(listVault.status, 200);
    assert.equal(listVault.data.slots.length, 2, 'Main snapshot and parallel branch coexist in Vault');

    // 17.2 Join multiplayer room -> captures Away Digest popup & isolates from SOLO handshake!
    const joined = await harness.requestJson('/dsh-trpg/mp/join-room', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'mp-join-room' },
      body: { roomCode: 'MP9999', nickname: '小徐' },
    });
    assert.equal(joined.status, 200);
    assert.ok(joined.data.awayDigest && joined.data.awayDigest.entries.length === 1);

    const mpSt = (await harness.requestJson('/dsh-trpg/mp/status')).data;
    assert.equal(mpSt.isMultiplayerSession, true);
    assert.equal(mpSt.soloSyncEnabled, false);
    assert.ok(mpSt.pendingAwayDigest);

    // Re-sync while in multiplayer room MUST NOT call SOLO /api/sync/handshake
    const resyncMp = await harness.requestJson('/dsh-trpg/mp/resync', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'mp-resync' },
      body: {},
    });
    assert.equal(resyncMp.status, 200);
    assert.equal(handshakeCalls, 1, 'Multiplayer session must NOT trigger SOLO /api/sync/handshake');

    // Confirm Away Digest clears pendingAwayDigest
    const ackDigest = await harness.requestJson('/dsh-trpg/mp/away-digest', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'mp-away-digest' },
      body: { actorId: 'ally-1' },
    });
    assert.equal(ackDigest.status, 200);
    assert.equal((await harness.requestJson('/dsh-trpg/mp/status')).data.pendingAwayDigest, null);

    // Leave multiplayer room passes enableConservativeAutopilot: true
    await harness.requestJson('/dsh-trpg/mp/leave-room', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'mp-leave-room' },
      body: {},
    });
    assert.equal(leaveBody && leaveBody.enableConservativeAutopilot, true);
  } finally {
    await harness.cleanup();
    await new Promise((r) => mockVaultHub.close(r));
  }
});

/* -------------------------------------------------------------------------- */
/* 18. v2.3.0 One-Click GitHub Online Self-Updater (/dsh-trpg/update/*)       */
/* -------------------------------------------------------------------------- */

test('v2.3.0 One-click GitHub online self-updater: check, SHA-256 verify, mismatch block, profile backup & mocked DSH CLI upgrade', async () => {
  const fakeTgzContent = Buffer.from('FAKE_TGZ_PLUGIN_PAYLOAD_V2.4.0');
  const validSha256 = createHash('sha256').update(fakeTgzContent).digest('hex');
  let serveBadChecksum = false;

  const mockReleaseServer = http.createServer((req, res) => {
    const base = `http://127.0.0.1:${mockReleaseServer.address().port}`;
    if (req.url === '/releases/latest') {
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({
        tag_name: 'v2.4.0',
        name: 'v2.4.0 Release',
        html_url: 'https://github.com/Zekon-Xu/dsh-trpg-desk/releases/tag/v2.4.0',
        body: '## v2.4.0\n- New features & fixes',
        assets: [
          { name: 'local-dsh-trpg-desk-2.4.0.tgz', browser_download_url: `${base}/download/local-dsh-trpg-desk-2.4.0.tgz`, size: fakeTgzContent.length },
          { name: 'SHA256SUMS.txt', browser_download_url: `${base}/download/SHA256SUMS.txt`, size: 120 },
        ],
      }));
      return;
    }
    if (req.url === '/download/local-dsh-trpg-desk-2.4.0.tgz') {
      res.setHeader('content-type', 'application/gzip');
      res.end(fakeTgzContent);
      return;
    }
    if (req.url === '/download/SHA256SUMS.txt') {
      res.setHeader('content-type', 'text/plain');
      const hashToServe = serveBadChecksum ? '0'.repeat(64) : validSha256;
      res.end(`${hashToServe}  local-dsh-trpg-desk-2.4.0.tgz\n`);
      return;
    }
    res.statusCode = 404;
    res.end('not found');
  });

  await new Promise((r) => mockReleaseServer.listen(0, '127.0.0.1', r));
  const relApiUrl = `http://127.0.0.1:${mockReleaseServer.address().port}/releases/latest`;

  const mockDshHome = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-upd-home-'));
  const desktopProfileDir = path.join(mockDshHome, 'profiles', 'desktop');
  fs.mkdirSync(desktopProfileDir, { recursive: true });
  fs.writeFileSync(path.join(desktopProfileDir, 'package.json'), JSON.stringify({
    dependencies: { '@local/dsh-trpg-desk': '^2.3.0' },
    dsh: { profile: { bundles: ['@local/dsh-trpg-desk'] } },
  }, null, 2));
  const userSaveDir = path.join(mockDshHome, 'trpg-data');
  fs.mkdirSync(userSaveDir, { recursive: true });
  const sentinelSave = path.join(userSaveDir, 'campaign.json');
  fs.writeFileSync(sentinelSave, JSON.stringify({ revision: 134, sentinel: true }));

  const cliCalls = [];
  const harness = await createPluginHarness({
    dshHomeDir: mockDshHome,
    updaterOptions: {
      releaseApiUrl: relApiUrl,
      dshHomeDir: mockDshHome,
      dshProfile: 'desktop',
      dshCliPath: path.join(mockDshHome, 'fake-dsh.cmd'),
      runCliCommand: async (cliPath, args) => {
        cliCalls.push({ cliPath, args });
        return { stdout: 'OK', stderr: '' };
      },
    },
  });

  try {
    // 18.1 Check update
    const chk = await harness.requestJson('/dsh-trpg/update/check');
    assert.equal(chk.status, 200);
    assert.equal(chk.data.hasUpdate, true);
    assert.equal(chk.data.currentVersion, '2.3.2');
    assert.equal(chk.data.latestVersion, '2.4.0');

    // 18.2 Bad SHA-256 MUST abort upgrade with 422 before calling CLI!
    serveBadChecksum = true;
    const badApply = await harness.requestJson('/dsh-trpg/update/apply', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'apply-update' },
      body: {},
    });
    assert.equal(badApply.status, 422);
    assert.equal(badApply.data.code, 'UPDATE_CHECKSUM_MISMATCH');
    assert.equal(cliCalls.length, 0, 'CLI must NOT execute when SHA-256 fails');

    // 18.3 Valid SHA-256 -> backs up package.json, executes native DSH CLI remove + add, never touches trpg-data!
    serveBadChecksum = false;
    const okApply = await harness.requestJson('/dsh-trpg/update/apply', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'apply-update' },
      body: {},
    });
    assert.equal(okApply.status, 200);
    assert.equal(okApply.data.ok, true);
    assert.equal(okApply.data.upgradedTo, '2.4.0');
    assert.equal(okApply.data.sha256Verified, true);
    assert.equal(okApply.data.restartRequired, true);
    assert.ok(okApply.data.backupPath && fs.existsSync(okApply.data.backupPath), 'profiles/desktop/package.json must be backed up');
    assert.equal(cliCalls.length, 2);
    assert.deepEqual(cliCalls[0].args, ['plugin', '--profile', 'desktop', 'remove', '@local/dsh-trpg-desk']);
    assert.equal(cliCalls[1].args[0], 'plugin');
    assert.equal(cliCalls[1].args[3], 'add');
    assert.ok(cliCalls[1].args[4].endsWith('local-dsh-trpg-desk-2.4.0.tgz'));
    // User save untouched!
    assert.deepEqual(JSON.parse(fs.readFileSync(sentinelSave, 'utf8')), { revision: 134, sentinel: true });
  } finally {
    await harness.cleanup();
    fs.rmSync(mockDshHome, { recursive: true, force: true });
    await new Promise((r) => mockReleaseServer.close(r));
  }
});

/* -------------------------------------------------------------------------- */
/* 19. v2.3.1 Mobile Swipe Strips CSS & Unified Config Import/Export          */
/* -------------------------------------------------------------------------- */

test('v2.3.1 Mobile multi-row horizontal swipe strips CSS & unified dsh-trpg-config-v1 import/export (zero key leaks)', async () => {
  const clientSrc = fs.readFileSync(path.join(PKG_TRPG, 'client.js'), 'utf8');
  assert.ok(clientSrc.includes('.dt-swipe-row'), 'Must define horizontal swipe strip CSS helper');
  assert.match(clientSrc, /\.dt-toptools\s*\{[^}]*flex-wrap:\s*nowrap;[^}]*overflow-x:\s*auto;/, 'Mobile .dt-toptools must be horizontal swipe strip');
  assert.match(clientSrc, /\.dt-chip-row\s*\{[^}]*flex-wrap:\s*nowrap;[^}]*overflow-x:\s*auto;/, 'Mobile .dt-chip-row must be horizontal swipe strip');
  assert.ok(clientSrc.includes('📥 一键上传导入配置') && clientSrc.includes('📤 导出配置'), 'ModelConfigModal must expose one-click import & export');

  const harness = await createPluginHarness();
  try {
    const unifiedPayload = {
      format: 'dsh-trpg-config-v1',
      exportedAt: '2026-12-30T00:00:00Z',
      llm: {
        providerPreset: 'custom',
        dshProviderId: 'gateway-demo',
        providerName: 'Demo LLM Gateway',
        baseURL: 'https://example.invalid/v1',
        apiKey: 'sk-mock-secret-value-never-returned-in-get',
        model: 'deepseek-v4.1-flash-1214',
        models: [
          { id: 'deepseek-v4.1-flash-1214', name: 'DeepSeek-V4.1-Flash-1214' },
          { id: 'deepseek-v4.1-flash', name: 'DeepSeek-V4.1-Flash' },
        ],
        thinkingMode: 'off',
        thinkingFormat: 'deepseek',
        savedKeysByPreset: {
          deepseek: 'sk-mock-official-key',
          'dsh:gateway-demo': 'sk-mock-secret-value-never-returned-in-get',
        },
      },
      server: {
        lanUrl: 'http://203.0.113.10:19680',
        publicUrl: 'https://example.invalid/trpg-hub',
        activeUrl: 'http://203.0.113.10:19680',
      },
    };

    // 19.1 Import dsh-trpg-config-v1 JSON
    const imp1 = await harness.requestJson('/dsh-trpg/config/import', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'import-config' },
      body: { content: JSON.stringify(unifiedPayload), filename: 'mobile-config.json' },
    });
    assert.equal(imp1.status, 200);
    assert.equal(imp1.data.formatDetected, 'dsh-trpg-config-v1');
    assert.equal(imp1.data.modelConfig.saved.providerId, 'gateway-demo');
    assert.equal(imp1.data.modelConfig.saved.modelId, 'deepseek-v4.1-flash-1214');
    assert.equal(imp1.data.modelConfig.saved.thinkingMode, 'off');
    assert.equal(imp1.data.server.serverUrl, 'http://203.0.113.10:19680');

    // Verify GET /dsh-trpg/model-config NEVER leaks raw apiKey!
    const mCfg = await harness.requestJson('/dsh-trpg/model-config');
    assert.equal(mCfg.status, 200);
    const mCfgJson = JSON.stringify(mCfg.data);
    assert.equal(mCfgJson.includes('sk-mock-secret-value-never-returned-in-get'), false, 'Raw apiKey must NEVER appear in GET /model-config');
    assert.equal(mCfgJson.includes('sk-mock-official-key'), false, 'Saved preset keys must NEVER appear in GET /model-config');
    assert.equal(mCfg.data.imported.hasApiKey, true);
    assert.ok(mCfg.data.imported.savedPresetsWithKey.includes('deepseek'));

    // Verify GET /dsh-trpg/config/export roundtrip (default strips keys)
    const exp = await harness.requestJson('/dsh-trpg/config/export');
    assert.equal(exp.status, 200);
    assert.equal(exp.data.format, 'dsh-trpg-config-v1');
    assert.equal(exp.data.llm.dshProviderId, 'gateway-demo');
    assert.equal(exp.data.llm.model, 'deepseek-v4.1-flash-1214');
    assert.equal(exp.data.llm.apiKey, undefined);
    assert.equal(exp.data.server.activeUrl, 'http://203.0.113.10:19680');

    // 19.2 Import raw cordis.patch.yml
    const patchYaml = [
      '- id: llm-pi-ai',
      '  providers:',
      '    acme-gw:',
      '      displayName: Acme Gateway',
      '      models:',
      '        - id: acme-fast-1',
      '          name: Acme Fast 1',
    ].join('\n');
    const impYaml = await harness.requestJson('/dsh-trpg/config/import', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'import-config' },
      body: { content: patchYaml, filename: 'cordis.patch.yml' },
    });
    assert.equal(impYaml.status, 200);
    assert.equal(impYaml.data.formatDetected, 'cordis-patch-yaml');
    assert.equal(impYaml.data.modelConfig.saved.providerId, 'acme-gw');
    assert.equal(impYaml.data.modelConfig.saved.modelId, 'acme-fast-1');

    // 19.3 Import flat { baseURL, apiKey, model } JSON
    const impFlat = await harness.requestJson('/dsh-trpg/config/import', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'import-config' },
      body: { content: JSON.stringify({ baseURL: 'https://api.example.invalid/v1', apiKey: 'sk-flat-test', model: 'deepseek-chat' }), filename: 'flat.json' },
    });
    assert.equal(impFlat.status, 200);
    assert.equal(impFlat.data.formatDetected, 'flat-json');
    assert.equal(impFlat.data.modelConfig.saved.modelId, 'deepseek-chat');
  } finally {
    await harness.cleanup();
  }
});

/* -------------------------------------------------------------------------- */
/* 20. v2.3.2 Fresh-Device Cloud Pull & Cloud Server-Engine Next-Turn Display */
/* -------------------------------------------------------------------------- */

test('v2.3.2 Fresh-device cloud pull (campaigns: []) & solo cloud server-engine choice -> Turn 2 display', async () => {
  let handshakeSeen = null;
  let roomRev = 1;
  let roomGmRunning = false;
  let roomGmStatus = 'idle';
  let roomLastGmError = '';
  let roomScene = {
    id: 'scene-1',
    act: '第一幕',
    title: '失物仓库 · 开局',
    context: '【GM 场面】你推开了失物仓库的铁门。',
    choices: ['上前跟周伯打招呼', '先观察窗台上的旧木盒'],
    choiceContexts: ['打听失物登记簿', '确认剑谱线索'],
  };

  function makeCloudRoom(clientId) {
    return {
      roomCode: 'SOLO01',
      hostClientId: clientId || 'fresh-client',
      gmMode: 'server-engine',
      gmRunning: roomGmRunning,
      gmStatus: roomGmStatus,
      lastGmError: roomLastGmError,
      turnMode: 'instant',
      members: [{ clientId: clientId || 'fresh-client', nickname: '新设备玩家', online: true }],
      currentRound: { submissions: [] },
    };
  }

  function makeCloudState() {
    return {
      campaign: { id: 'yunjin-wenjian', title: '开局超豪华 S 级天赋，但怎么我剑谱是空白的？', status: 'playing', statusLabel: '进行中' },
      revision: roomRev,
      scene: roomScene,
      player: { id: 'pc', name: '林渊', hp: 20, maxHp: 20 },
      party: [],
      log: [],
      clues: [],
      choiceHistory: [],
    };
  }

  const mockCloud = http.createServer(async (req, res) => {
    const urlObj = new URL(req.url || '/', 'http://127.0.0.1');
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {};
    res.setHeader('content-type', 'application/json; charset=utf-8');

    if (req.method === 'GET' && urlObj.pathname === '/trpg-hub/api/health') {
      res.end(JSON.stringify({ ok: true, version: '2.3.2', serverEngineReady: true, roomCount: 1 }));
      return;
    }
    if (req.method === 'GET' && urlObj.pathname === '/trpg-hub/api/rooms') {
      res.end(JSON.stringify({ ok: true, rooms: [{ roomCode: 'SOLO01', title: '开局超豪华 S 级天赋，但怎么我剑谱是空白的？' }] }));
      return;
    }
    if (req.method === 'GET' && urlObj.pathname === '/trpg-hub/api/vault') {
      res.end(JSON.stringify({ ok: true, slots: [{ slotId: 'slot-fresh-1', campaignId: 'yunjin-wenjian', revision: 1 }] }));
      return;
    }
    if (req.method === 'POST' && urlObj.pathname === '/trpg-hub/api/sync/handshake') {
      handshakeSeen = body;
      const room = makeCloudRoom(body.clientId);
      const st = makeCloudState();
      res.end(JSON.stringify({
        ok: true,
        activeRoomCode: 'SOLO01',
        results: [],
        pulledCampaigns: [{
          campaignId: 'yunjin-wenjian',
          roomCode: 'SOLO01',
          playerToken: 'tok-solo-01',
          role: 'host',
          action: 'pull_server',
          revision: roomRev,
          room,
          state: st,
        }],
        vaultSlots: [{ slotId: 'slot-fresh-1', campaignId: 'yunjin-wenjian', revision: 1 }],
      }));
      return;
    }
    if (req.method === 'GET' && urlObj.pathname === '/trpg-hub/api/rooms/SOLO01') {
      res.end(JSON.stringify({ ok: true, room: makeCloudRoom(handshakeSeen && handshakeSeen.clientId), state: makeCloudState() }));
      return;
    }
    if (req.method === 'POST' && urlObj.pathname === '/trpg-hub/api/rooms/SOLO01/submit') {
      roomGmRunning = true;
      roomGmStatus = 'running';
      roomLastGmError = '';
      // Simulate async cloud LLM finishing 150ms later with Turn 2!
      setTimeout(() => {
        roomRev = 2;
        roomGmRunning = false;
        roomGmStatus = 'done';
        roomScene = {
          id: 'scene-2',
          act: '第一幕',
          title: '失物仓库 · 周伯递来旧登记簿',
          context: '【GM 场面】周伯推了推老花镜，把一本泛黄的旧登记簿推到柜台前。',
          choices: ['翻开 2021 年失物页', '顺口打听白汀的去向'],
          choiceContexts: ['追查剑谱来源', '联系核心同伴'],
        };
      }, 150);
      res.end(JSON.stringify({
        ok: true,
        dispatched: true,
        gmTriggered: true,
        gmRunning: true,
        room: makeCloudRoom(handshakeSeen && handshakeSeen.clientId),
        state: makeCloudState(),
      }));
      return;
    }
    res.statusCode = 404;
    res.end(JSON.stringify({ ok: false }));
  });

  await new Promise((r) => mockCloud.listen(0, '127.0.0.1', r));
  const cloudSubpathUrl = `http://127.0.0.1:${mockCloud.address().port}/trpg-hub`;

  const harness = await createPluginHarness();
  try {
    // 20.1 Brand-new device with ZERO local saves connects via /trpg-hub subpath!
    const beforeCamps = (await harness.requestJson('/dsh-trpg/campaigns')).data;
    assert.equal(beforeCamps.campaigns.length, 0, 'Starts with 0 local saves');

    const connRes = await harness.requestJson('/dsh-trpg/mp/connect', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'mp-connect' },
      body: { serverUrl: cloudSubpathUrl, nickname: '新设备玩家' },
    });
    assert.equal(connRes.status, 200);
    assert.ok(handshakeSeen, 'Fresh device MUST call /api/sync/handshake even with 0 local saves');
    assert.deepEqual(handshakeSeen.campaigns, []);
    assert.equal(connRes.data.activeRoom.roomCode, 'SOLO01');
    assert.equal(connRes.data.activeRoom.gmMode, 'server-engine');
    assert.equal(connRes.data.vaultSlots.length, 1);

    // Local catalog adopted the pulled cloud campaign automatically!
    const afterCamps = (await harness.requestJson('/dsh-trpg/campaigns')).data;
    assert.equal(afterCamps.campaigns.length, 1);
    assert.equal(afterCamps.activeCampaignId, 'yunjin-wenjian');

    // 20.2 Click choice 0 -> forwards to cloud /submit, returns gmRunning: true, then fast-poll updates state to Turn 2!
    const chooseRes = await harness.requestJson('/dsh-trpg/choose', {
      method: 'POST',
      headers: { 'x-dsh-trpg-action': 'choose' },
      body: {
        revision: 1,
        indexes: [0],
        texts: ['上前跟周伯打招呼'],
        campaignId: 'yunjin-wenjian',
      },
    });
    assert.equal(chooseRes.status, 200);
    assert.equal(chooseRes.data.multiplayer, true);
    assert.equal(chooseRes.data.gmRunning, true);
    assert.equal(chooseRes.data.gmMode, 'server-engine');

    // Wait briefly for fast-poll (1200ms) to pick up Turn 2 from cloud server!
    let turn2State = null;
    for (let i = 0; i < 20; i += 1) {
      await new Promise((r) => setTimeout(r, 150));
      const stRes = (await harness.requestJson('/dsh-trpg/state')).data;
      if (stRes && stRes.revision === 2) {
        turn2State = stRes;
        break;
      }
    }
    assert.ok(turn2State, 'GET /dsh-trpg/state MUST display Turn 2 (rev 2) from cloud server-engine room');
    assert.equal(turn2State.scene.title, '失物仓库 · 周伯递来旧登记簿');
    assert.deepEqual(turn2State.scene.choices, ['翻开 2021 年失物页', '顺口打听白汀的去向']);

    // Verify client.js renders cloud AI thinking banner & 90s timeout
    const clientSrc = fs.readFileSync(path.join(PKG_TRPG, 'client.js'), 'utf8');
    assert.ok(clientSrc.includes('⏳ 云端 AI 正在推演下一回合'), 'client.js must show cloud AI running banner');
    assert.ok(clientSrc.includes('AbortSignal.timeout(90000)'), 'client.js submitChoice timeout must be 90s');
  } finally {
    await harness.cleanup();
    await new Promise((r) => mockCloud.close(r));
  }
});



