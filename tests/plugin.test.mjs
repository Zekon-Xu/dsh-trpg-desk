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

  const ctx = {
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

  function addMockAgent(id = `session-${randomUUID().slice(0, 8)}`) {
    const followups = [];
    const agent = {
      id,
      status: 'idle',
      session: { header: { cwd: tempDir, createdAt: Date.now() } },
      followups,
      followup(msg) {
        followups.push(msg);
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
  } else {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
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
  assert.equal(trpgPkg.version, '1.2.0');
  assert.equal(trpgPkg.engines.dsh, '>=0.3.0-rc.2 <0.5.0');
  assert.ok(!trpgPkg.files.some((f) => f.includes('data')), 'dsh-trpg-desk must not bundle data/');
  assert.equal(fs.existsSync(path.join(PKG_TRPG, 'data')), false);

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

  // UTF-16 code arrays so this test file itself embeds zero plaintext story or private machine tokens
  const forbiddenCodeArrays = [
    [121, 117, 110, 106, 105, 110],
    [20113, 27941],
    [34255, 38155],
    [38382, 21073, 24405],
    [27784, 34892, 33311],
    [28201, 35265, 22799],
    [33487, 38738, 26791],
    [36213, 21487, 33589],
    [21548, 38632],
    [21608, 20271],
    [30333, 27712],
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


