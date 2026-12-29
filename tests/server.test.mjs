/**
 * Automated Test Suite for DSH TRPG Desk Multiplayer Sync Hub & Web Console (`server/**`)
 * Covers RFC 6455 WebSocket framing (7/16/64-bit, fragmentation, ping/pong, close),
 * room lifecycle, PIN auth, character claim/create, multi-player turn aggregation,
 * real WebSocket `turn_dispatched`, host state sync, backups, export/import, and `/trpg-hub` routing.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { randomBytes } from 'node:crypto';
import { EventEmitter } from 'node:events';

import { createTrpgServer } from '../server/index.js';
import {
  OPCODES,
  FrameParser,
  computeAcceptKey,
  encodeClientFrame,
  encodeFrame,
} from '../server/ws.js';

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-trpg-server-test-'));
}

function cleanupDir(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    // Ignore Windows file lock race on temp cleanup
  }
}

async function jsonReq(baseUrl, relPath, options = {}) {
  const url = `${baseUrl}${relPath}`;
  const headers = { ...(options.headers || {}) };
  if (options.body !== undefined && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(url, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    redirect: options.redirect || 'follow',
  });
  const text = await res.text();
  let data = null;
  try {
    data = JSON.parse(text);
  } catch {
    data = null;
  }
  return { status: res.status, headers: res.headers, data, text };
}

/**
 * Raw RFC 6455 WebSocket test client built on node:http Upgrade + FrameParser
 * so we test actual wire-level WebSocket frames over TCP.
 */
class RawWsTestClient extends EventEmitter {
  constructor() {
    super();
    this.socket = null;
    this.parser = new FrameParser({ requireMask: false });
    this.messages = [];
    this.closed = false;
  }

  connect(urlStr) {
    const u = new URL(urlStr);
    const key = randomBytes(16).toString('base64');
    const expectedAccept = computeAcceptKey(key);

    return new Promise((resolve, reject) => {
      const req = http.request({
        hostname: u.hostname,
        port: Number(u.port),
        path: `${u.pathname}${u.search}`,
        method: 'GET',
        headers: {
          Connection: 'Upgrade',
          Upgrade: 'websocket',
          'Sec-WebSocket-Version': '13',
          'Sec-WebSocket-Key': key,
        },
      });

      req.on('response', (res) => {
        reject(new Error(`Unexpected HTTP ${res.statusCode} instead of 101 Upgrade`));
      });

      req.on('upgrade', (res, socket, head) => {
        if (res.headers['sec-websocket-accept'] !== expectedAccept) {
          socket.destroy();
          reject(new Error('Sec-WebSocket-Accept mismatch'));
          return;
        }
        this.socket = socket;
        socket.setNoDelay(true);

        const onChunk = (chunk) => {
          const events = this.parser.push(chunk);
          for (const evt of events) {
            if (evt.type === 'text') {
              let parsed = null;
              try {
                parsed = JSON.parse(evt.text);
              } catch {
                parsed = { raw: evt.text };
              }
              this.messages.push(parsed);
              this.emit('json', parsed);
            } else if (evt.type === 'ping') {
              socket.write(encodeClientFrame(OPCODES.PONG, evt.data));
              this.emit('ping', evt.data);
            } else if (evt.type === 'pong') {
              this.emit('pong', evt.data);
            } else if (evt.type === 'close') {
              this.closed = true;
              this.emit('close', evt.code, evt.reason);
            }
          }
        };

        socket.on('data', onChunk);
        socket.on('close', () => {
          this.closed = true;
          this.emit('close', 1006, '');
        });
        if (head && head.length > 0) onChunk(head);
        resolve(this);
      });

      req.on('error', reject);
      req.end();
    });
  }

  sendJson(obj) {
    const frame = encodeClientFrame(OPCODES.TEXT, Buffer.from(JSON.stringify(obj), 'utf8'));
    this.socket.write(frame);
  }

  sendRawFrame(frame) {
    this.socket.write(frame);
  }

  waitForMessage(predicate, timeoutMs = 4000) {
    const existingIdx = this.messages.findIndex(predicate);
    if (existingIdx >= 0) {
      const [found] = this.messages.splice(existingIdx, 1);
      return Promise.resolve(found);
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.off('json', onMsg);
        reject(new Error(`Timed out waiting for WS message (${timeoutMs}ms). Seen: ${JSON.stringify(this.messages.map((m) => m.type))}`));
      }, timeoutMs);

      const onMsg = (msg) => {
        if (predicate(msg)) {
          clearTimeout(timer);
          this.off('json', onMsg);
          const idx = this.messages.indexOf(msg);
          if (idx >= 0) this.messages.splice(idx, 1);
          resolve(msg);
        }
      };
      this.on('json', onMsg);
    });
  }

  close(code = 1000) {
    if (!this.socket || this.socket.destroyed || this.closed || !this.socket.writable) {
      if (this.socket && !this.socket.destroyed) this.socket.destroy();
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        resolve();
      };
      const buf = Buffer.allocUnsafe(2);
      buf.writeUInt16BE(code, 0);
      this.socket.once('close', finish);
      const timer = setTimeout(() => {
        if (this.socket && !this.socket.destroyed) this.socket.destroy();
        finish();
      }, 150);
      try {
        this.socket.write(encodeClientFrame(OPCODES.CLOSE, buf));
      } catch {
        if (this.socket && !this.socket.destroyed) this.socket.destroy();
        finish();
      }
    });
  }
}

/* -------------------------------------------------------------------------- */
/* 1. RFC 6455 WebSocket Frame Parser & Encoder (7-bit / 16-bit / 64-bit)     */
/* -------------------------------------------------------------------------- */

test('RFC 6455 WebSocket framing handles 7-bit, 16-bit, 64-bit payloads, fragmentation, and byte-stream splits', () => {
  const clientParser = new FrameParser({ requireMask: true });

  const smallText = 'Hello TRPG 骰子!'; // < 126 bytes (7-bit length)
  const mediumText = 'M'.repeat(4096); // 16-bit length
  const largeText = 'L'.repeat(70_000); // > 65535 bytes (64-bit length)

  const f1 = encodeClientFrame(OPCODES.TEXT, smallText);
  const f2 = encodeClientFrame(OPCODES.TEXT, mediumText);
  const f3 = encodeClientFrame(OPCODES.TEXT, largeText);

  // Fragmented message with interleaved Ping control frame
  const frag1 = encodeClientFrame(OPCODES.TEXT, '第一段·', false);
  const ping = encodeClientFrame(OPCODES.PING, 'hb');
  const frag2 = encodeClientFrame(OPCODES.CONTINUATION, '第二段完成', true);

  const combined = Buffer.concat([f1, f2, f3, frag1, ping, frag2]);
  const collected = [];
  // Feed in irregular small slices to verify streaming boundary handling
  for (let offset = 0; offset < combined.length; offset += 137) {
    const slice = combined.subarray(offset, Math.min(combined.length, offset + 137));
    collected.push(...clientParser.push(slice));
  }

  assert.equal(collected.length, 5);
  assert.equal(collected[0].type, 'text');
  assert.equal(collected[0].text, smallText);
  assert.equal(collected[1].text.length, 4096);
  assert.equal(collected[2].text.length, 70_000);
  assert.equal(collected[3].type, 'ping');
  assert.equal(collected[3].data.toString('utf8'), 'hb');
  assert.equal(collected[4].type, 'text');
  assert.equal(collected[4].text, '第一段·第二段完成');

  // Verify unmasked server frame encoding for 64-bit payload too
  const serverParser = new FrameParser({ requireMask: false });
  const serverLarge = encodeFrame(OPCODES.TEXT, Buffer.from(largeText, 'utf8'));
  const parsedServer = serverParser.push(serverLarge);
  assert.equal(parsedServer.length, 1);
  assert.equal(parsedServer[0].text.length, 70_000);
});

/* -------------------------------------------------------------------------- */
/* 2. Health, CORS, Static UI Assets & `/trpg-hub` Subpath Prefix Routing     */
/* -------------------------------------------------------------------------- */

test('Server exposes health, CORS preflight, static Web UI, and /trpg-hub subpath prefix seamlessly', async () => {
  const dataDir = makeTempDir();
  const srv = createTrpgServer({ port: 0, host: '127.0.0.1', dataDir });
  const { port } = await srv.start();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // CORS preflight
    const preflight = await fetch(`${baseUrl}/api/rooms`, { method: 'OPTIONS' });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get('access-control-allow-origin'), '*');
    assert.match(preflight.headers.get('access-control-allow-headers') || '', /x-player-token/i);

    // Direct /api/health & subpath /trpg-hub/api/health
    const h1 = await jsonReq(baseUrl, '/api/health');
    assert.equal(h1.status, 200);
    assert.equal(h1.data.ok, true);
    assert.equal(h1.data.service, 'dsh-trpg-server');
    assert.equal(h1.data.version, '1.2.0');
    assert.equal(h1.data.roomCount, 0);

    const h2 = await jsonReq(baseUrl, '/trpg-hub/api/health');
    assert.equal(h2.status, 200);
    assert.equal(h2.data.ok, true);
    assert.equal(h2.data.service, 'dsh-trpg-server');

    // Redirect /trpg-hub -> /trpg-hub/ preserving query params
    const redir = await fetch(`${baseUrl}/trpg-hub?room=ABC123`, { redirect: 'manual' });
    assert.equal(redir.status, 302);
    assert.equal(redir.headers.get('location'), '/trpg-hub/?room=ABC123');

    // Static assets at both / and /trpg-hub/
    const htmlRoot = await fetch(`${baseUrl}/`);
    assert.equal(htmlRoot.status, 200);
    const htmlText = await htmlRoot.text();
    assert.match(htmlText, /联机跑团台/);
    assert.match(htmlText, /管理控制台/);

    const jsSubpath = await fetch(`${baseUrl}/trpg-hub/app.js`);
    assert.equal(jsSubpath.status, 200);
    const jsText = await jsSubpath.text();
    assert.match(jsText, /turn_dispatched/);
  } finally {
    await srv.close();
    cleanupDir(dataDir);
  }
});

/* -------------------------------------------------------------------------- */
/* 3. Full Multiplayer Lifecycle: PIN, Claim/Create, WS Turn Dispatch & Sync  */
/* -------------------------------------------------------------------------- */

test('End-to-end multiplayer room lifecycle, PIN auth, character claim/create, WS turn_dispatched, and Host state writeback', async () => {
  const dataDir = makeTempDir();
  const srv = createTrpgServer({
    port: 0,
    host: '127.0.0.1',
    dataDir,
    disconnectGraceMs: 80,
    pingIntervalMs: 5000,
  });
  const { port } = await srv.start();
  const baseUrl = `http://127.0.0.1:${port}`;

  const wsHost = new RawWsTestClient();
  const wsP2 = new RawWsTestClient();

  try {
    // 1. Host creates a PIN-locked room in "all-ready" mode via /trpg-hub prefix
    const created = await jsonReq(baseUrl, '/trpg-hub/api/rooms', {
      method: 'POST',
      body: {
        nickname: '团长阿星',
        clientId: 'host-client-1',
        pin: '2468',
        turnMode: 'all-ready',
        title: '雾港迷航',
      },
    });
    assert.equal(created.status, 201);
    assert.equal(created.data.ok, true);
    assert.match(created.data.roomCode, /^[A-Z0-9]{6}$/);
    assert.equal(created.data.role, 'host');
    assert.equal(created.data.room.hasPin, true);
    // Ensure internal secrets are never leaked in public room object
    assert.equal(created.data.room.pinHash, undefined);
    assert.equal(created.data.room.members[0].playerToken, undefined);

    const roomCode = created.data.roomCode;
    const hostToken = created.data.playerToken;

    // Verify atomic file persistence on disk
    const persistedPath = path.join(dataDir, 'rooms', `${roomCode}.json`);
    assert.equal(fs.existsSync(persistedPath), true);

    // 2. PIN enforcement on join
    const badJoin = await jsonReq(baseUrl, `/api/rooms/${roomCode}/join`, {
      method: 'POST',
      body: { nickname: '路人甲', clientId: 'intruder-1', pin: '0000' },
    });
    assert.equal(badJoin.status, 403);
    assert.equal(badJoin.data.code, 'PIN_INVALID');

    // Player 2 joins with valid PIN
    const p2Join = await jsonReq(baseUrl, `/api/rooms/${roomCode}/join`, {
      method: 'POST',
      body: { nickname: '队友小海', clientId: 'player-client-2', pin: '2468' },
    });
    assert.equal(p2Join.status, 200);
    assert.equal(p2Join.data.role, 'player');
    assert.equal(p2Join.data.room.playerCount, 2);
    const p2Token = p2Join.data.playerToken;

    // Rejoining with existing playerToken skips PIN requirement and reuses member slot
    const p2Rejoin = await jsonReq(baseUrl, `/api/rooms/${roomCode}/join`, {
      method: 'POST',
      body: { nickname: '队友小海', clientId: 'player-client-2', playerToken: p2Token },
    });
    assert.equal(p2Rejoin.status, 200);
    assert.equal(p2Rejoin.data.room.playerCount, 2);

    // 3. Connect both players via real RFC 6455 WebSocket (one direct /ws, one /trpg-hub/ws)
    await wsHost.connect(`ws://127.0.0.1:${port}/ws?room=${roomCode}&token=${hostToken}&clientId=host-client-1`);
    const hostHello = await wsHost.waitForMessage((m) => m.type === 'hello');
    assert.equal(hostHello.room.roomCode, roomCode);

    await wsP2.connect(`ws://127.0.0.1:${port}/trpg-hub/ws?room=${roomCode}&token=${p2Token}&clientId=player-client-2`);
    const p2Hello = await wsP2.waitForMessage((m) => m.type === 'hello');
    assert.equal(p2Hello.room.roomCode, roomCode);

    // Verify JSON ping/pong over WS
    wsHost.sendJson({ type: 'ping' });
    const pongMsg = await wsHost.waitForMessage((m) => m.type === 'pong');
    assert.equal(typeof pongMsg.time, 'number');

    // 4. Character Creation & Claim Conflict Check
    const hostCreateChar = await jsonReq(baseUrl, `/api/rooms/${roomCode}/claim`, {
      method: 'POST',
      headers: { 'x-player-token': hostToken },
      body: {
        createCharacter: {
          name: '林澈',
          role: '领航调查员',
          path: '星象学',
          school: '海图馆',
          gender: '男',
          age: 25,
          hp: 14,
          maxHp: 14,
          qi: 8,
          maxQi: 8,
          quote: '风向变了。',
        },
      },
    });
    assert.equal(hostCreateChar.status, 200);
    assert.equal(hostCreateChar.data.claimedActorId, 'pc');
    assert.equal(hostCreateChar.data.state.player.name, '林澈');
    // Verify .bak file created after second write
    assert.equal(fs.existsSync(`${persistedPath}.bak`), true);

    // Player 2 cannot claim 'pc' while claimed by Host
    const conflictClaim = await jsonReq(baseUrl, `/api/rooms/${roomCode}/claim`, {
      method: 'POST',
      headers: { 'x-player-token': p2Token },
      body: { actorId: 'pc' },
    });
    assert.equal(conflictClaim.status, 409);
    assert.equal(conflictClaim.data.code, 'ACTOR_TAKEN');

    // Player 2 creates their own companion card -> appended to party[]
    const p2CreateChar = await jsonReq(baseUrl, `/api/rooms/${roomCode}/claim`, {
      method: 'POST',
      headers: { 'x-player-token': p2Token },
      body: {
        createCharacter: {
          name: '顾澜',
          role: '机械师',
          path: '蒸汽工造',
          hp: 16,
          maxHp: 16,
        },
      },
    });
    assert.equal(p2CreateChar.status, 200);
    assert.match(p2CreateChar.data.claimedActorId, /^ally-/);
    assert.equal(p2CreateChar.data.state.party.length, 1);
    assert.equal(p2CreateChar.data.state.party[0].name, '顾澜');

    // 5. Host pushes Act 1 interactive scene via POST /api/rooms/:code/state
    const act1State = structuredClone(p2CreateChar.data.state);
    act1State.revision += 1;
    act1State.scene = {
      id: 'dock-night',
      act: '第一幕',
      title: '浓雾码头',
      state: '调查中',
      summary: '午夜钟声敲响，三号码头的灯塔忽然熄灭。',
      goal: '查明灯塔断电原因并保护船只。',
      context: '雾气从海面涌上石阶，远处传来铁链摩擦的声响。',
      choices: ['潜行靠近灯塔侧门', '登上一号泊位查看缆绳', '点亮信号灯呼叫巡逻艇'],
      choiceContexts: ['借浓雾掩护不易惊动暗处的人', '铁链声来自一号泊位方向', '可能暴露位置但能争取支援'],
      selectionMode: 'single',
    };

    const pushScene = await jsonReq(baseUrl, `/api/rooms/${roomCode}/state`, {
      method: 'POST',
      headers: { 'x-player-token': hostToken },
      body: { state: act1State, source: 'gm-scene' },
    });
    assert.equal(pushScene.status, 200);
    const activeRevision = pushScene.data.revision;

    // Player 2 receives state_updated over WebSocket
    const p2SceneUpdate = await wsP2.waitForMessage(
      (m) => m.type === 'state_updated' && m.state && m.state.scene.id === 'dock-night',
    );
    assert.equal(p2SceneUpdate.state.revision, activeRevision);

    // 6. Stale revision check -> 409 CHOICE_STALE
    const staleSubmit = await jsonReq(baseUrl, `/api/rooms/${roomCode}/submit`, {
      method: 'POST',
      headers: { 'x-player-token': hostToken },
      body: { revision: activeRevision - 1, indexes: [0] },
    });
    assert.equal(staleSubmit.status, 409);
    assert.equal(staleSubmit.data.code, 'CHOICE_STALE');

    // 7. Multi-player all-ready aggregation
    wsHost.messages = [];
    wsP2.messages = [];

    // Host submits first -> waits for Player 2
    const sub1 = await jsonReq(baseUrl, `/api/rooms/${roomCode}/submit`, {
      method: 'POST',
      headers: { 'x-player-token': hostToken },
      body: {
        revision: activeRevision,
        indexes: [0],
        texts: ['潜行靠近灯塔侧门'],
      },
    });
    assert.equal(sub1.status, 200);
    assert.equal(sub1.data.dispatched, false);
    assert.equal(sub1.data.turnBatch, null);

    const subUpdateMsg = await wsP2.waitForMessage((m) => m.type === 'submission_updated');
    assert.equal(subUpdateMsg.room.currentRound.submissions.length, 1);

    // Player 2 submits -> all claimed online members ready -> auto-dispatches turn_dispatched!
    const sub2 = await jsonReq(baseUrl, `/api/rooms/${roomCode}/submit`, {
      method: 'POST',
      headers: { 'x-player-token': p2Token },
      body: {
        revision: activeRevision,
        indexes: [1],
        texts: ['登上一号泊位查看缆绳'],
        custom: '随手握紧扳手以防突袭',
      },
    });
    assert.equal(sub2.status, 200);
    assert.equal(sub2.data.dispatched, true);
    assert.ok(sub2.data.turnBatch.batchId);
    assert.equal(sub2.data.turnBatch.submissions.length, 2);

    // Host WS receives turn_dispatched with both teammates' actor names & actions
    const dispatchedWs = await wsHost.waitForMessage((m) => m.type === 'turn_dispatched');
    assert.equal(dispatchedWs.turnBatch.batchId, sub2.data.turnBatch.batchId);
    assert.equal(dispatchedWs.turnBatch.submissions[0].actorName, '林澈');
    assert.equal(dispatchedWs.turnBatch.submissions[1].actorName, '顾澜');
    assert.equal(dispatchedWs.turnBatch.submissions[1].custom, '随手握紧扳手以防突袭');

    // Polling GET /api/rooms/:code returns pendingDispatch so polling Host never misses a batch
    const pollRoom = await jsonReq(baseUrl, `/api/rooms/${roomCode}`, {
      headers: { 'x-player-token': hostToken },
    });
    assert.equal(pollRoom.status, 200);
    assert.equal(pollRoom.data.pendingDispatch.batchId, sub2.data.turnBatch.batchId);

    // 8. Host writes back Act 2 scene -> clears pendingDispatch & preserves multiplayer choiceHistory
    const act2State = structuredClone(act1State);
    delete act2State.pendingChoice;
    act2State.scene = {
      ...act1State.scene,
      id: 'lighthouse-hall',
      title: '灯塔底层机房',
      choices: ['检查备用发电机', '追踪地上的油迹'],
      choiceContexts: ['尝试恢复照明', '油迹还是湿润的'],
    };
    const pushAct2 = await jsonReq(baseUrl, `/api/rooms/${roomCode}/state`, {
      method: 'POST',
      headers: { 'x-player-token': hostToken },
      body: { state: act2State, source: 'gm-scene' },
    });
    assert.equal(pushAct2.status, 200);
    assert.equal(pushAct2.data.resetRound, true);
    assert.equal(pushAct2.data.room.lastTurnBatch, null);
    assert.equal(pushAct2.data.state.choiceHistory.length, 1);
    assert.equal(pushAct2.data.state.choiceHistory[0].batchId, sub2.data.turnBatch.batchId);

    // 9. Force-settle partial round + Instant turnMode toggle
    const partialSub = await jsonReq(baseUrl, `/api/rooms/${roomCode}/submit`, {
      method: 'POST',
      headers: { 'x-player-token': hostToken },
      body: { revision: pushAct2.data.revision, indexes: [0] },
    });
    assert.equal(partialSub.data.dispatched, false);

    const settled = await jsonReq(baseUrl, `/api/rooms/${roomCode}/settle`, {
      method: 'POST',
      headers: { 'x-player-token': hostToken },
      body: {},
    });
    assert.equal(settled.status, 200);
    assert.equal(settled.data.dispatched, true);
    assert.equal(settled.data.turnBatch.submissions.length, 1);

    // Toggle to instant mode
    const modeRes = await jsonReq(baseUrl, `/api/rooms/${roomCode}/mode`, {
      method: 'POST',
      headers: { 'x-player-token': hostToken },
      body: { turnMode: 'instant' },
    });
    assert.equal(modeRes.status, 200);
    assert.equal(modeRes.data.turnMode, 'instant');

    const instantSub = await jsonReq(baseUrl, `/api/rooms/${roomCode}/submit`, {
      method: 'POST',
      headers: { 'x-player-token': p2Token },
      body: { revision: pushAct2.data.revision, custom: '立刻拉开配电箱检查保险丝' },
    });
    assert.equal(instantSub.status, 200);
    assert.equal(instantSub.data.dispatched, true);

    // 10. Disconnect grace period & offline-host takeover
    await wsHost.close();
    const hostOfflineUpdate = await wsP2.waitForMessage(
      (m) => m.type === 'room_updated' && m.room && m.room.hostOnline === false,
    );
    assert.equal(hostOfflineUpdate.room.hostOnline, false);

    // Online Player 2 takes over host role while previous host is offline
    const takeover = await jsonReq(baseUrl, `/api/rooms/${roomCode}/transfer-host`, {
      method: 'POST',
      headers: { 'x-player-token': p2Token },
      body: { targetClientId: 'player-client-2' },
    });
    assert.equal(takeover.status, 200);
    assert.equal(takeover.data.hostClientId, 'player-client-2');

    // 11. Snapshot backup, Export & Import (into new room and existing room)
    const bkCreated = await jsonReq(baseUrl, `/api/rooms/${roomCode}/backup`, {
      method: 'POST',
      headers: { 'x-player-token': p2Token },
      body: { note: '机房节点留档' },
    });
    assert.equal(bkCreated.status, 201);
    assert.ok(bkCreated.data.backup.snapshotId.startsWith(`${roomCode}-`));

    const bkList = await jsonReq(baseUrl, `/api/rooms/${roomCode}/backups`, {
      headers: { 'x-player-token': p2Token },
    });
    assert.equal(bkList.status, 200);
    assert.equal(bkList.data.backups.length, 1);

    const exported = await jsonReq(baseUrl, `/api/rooms/${roomCode}/export`, {
      headers: { 'x-player-token': p2Token },
    });
    assert.equal(exported.status, 200);
    assert.equal(exported.data.roomMeta.roomCode, roomCode);
    assert.equal(exported.data.state.campaign.title, '雾港迷航');

    // Import into a brand new room
    const importedNew = await jsonReq(baseUrl, '/api/rooms/import', {
      method: 'POST',
      body: {
        roomMeta: exported.data.roomMeta,
        state: exported.data.state,
        nickname: '新房主',
      },
    });
    assert.equal(importedNew.status, 201);
    assert.equal(importedNew.data.mode, 'created');
    assert.notEqual(importedNew.data.roomCode, roomCode);
    assert.equal(importedNew.data.state.campaign.title, '雾港迷航');

    // Import into an existing room (updating its state)
    const editedState = structuredClone(exported.data.state);
    editedState.campaign.title = '雾港迷航·终章';
    const importedOverwrite = await jsonReq(baseUrl, '/api/rooms/import', {
      method: 'POST',
      headers: { 'x-player-token': importedNew.data.playerToken },
      body: {
        targetRoomCode: importedNew.data.roomCode,
        state: editedState,
      },
    });
    assert.equal(importedOverwrite.status, 200);
    assert.equal(importedOverwrite.data.mode, 'updated');
    assert.equal(importedOverwrite.data.state.campaign.title, '雾港迷航·终章');

    // 12. Kick & Delete cleanup
    const kicked = await jsonReq(baseUrl, `/api/rooms/${roomCode}/kick`, {
      method: 'POST',
      headers: { 'x-player-token': p2Token },
      body: { targetClientId: 'host-client-1' },
    });
    assert.equal(kicked.status, 200);
    assert.equal(kicked.data.room.playerCount, 1);

    const del1 = await jsonReq(baseUrl, `/api/rooms/${roomCode}`, {
      method: 'DELETE',
      headers: { 'x-player-token': p2Token },
    });
    assert.equal(del1.status, 200);
    assert.equal(fs.existsSync(persistedPath), false);
  } finally {
    await wsHost.close();
    await wsP2.close();
    await srv.close();
    cleanupDir(dataDir);
  }
});

/* -------------------------------------------------------------------------- */
/* 4. ADMIN_PIN Enforcement & Non-Host Leave                                  */
/* -------------------------------------------------------------------------- */

test('ADMIN_PIN protects admin actions from non-host callers and unlocks with x-admin-pin', async () => {
  const dataDir = makeTempDir();
  const srv = createTrpgServer({
    port: 0,
    host: '127.0.0.1',
    dataDir,
    adminPin: 'ops-pin-9921',
  });
  const { port } = await srv.start();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const created = await jsonReq(baseUrl, '/api/rooms', {
      method: 'POST',
      body: { nickname: '房主A', clientId: 'host-a', title: '星际遗迹' },
    });
    const code = created.data.roomCode;

    const joined = await jsonReq(baseUrl, `/api/rooms/${code}/join`, {
      method: 'POST',
      body: { nickname: '队员B', clientId: 'player-b' },
    });
    assert.equal(joined.data.room.playerCount, 2);

    // Non-host without ADMIN_PIN cannot delete room
    const forbiddenDel = await jsonReq(baseUrl, `/api/rooms/${code}`, {
      method: 'DELETE',
      headers: { 'x-player-token': joined.data.playerToken },
    });
    assert.equal(forbiddenDel.status, 403);

    // Non-host leaves room cleanly
    const left = await jsonReq(baseUrl, `/api/rooms/${code}/leave`, {
      method: 'POST',
      headers: { 'x-player-token': joined.data.playerToken },
    });
    assert.equal(left.status, 200);
    assert.equal(left.data.room.playerCount, 1);

    // Admin with valid x-admin-pin can delete room without host token
    const adminDel = await jsonReq(baseUrl, `/api/rooms/${code}`, {
      method: 'DELETE',
      headers: { 'x-admin-pin': 'ops-pin-9921' },
    });
    assert.equal(adminDel.status, 200);
  } finally {
    await srv.close();
    cleanupDir(dataDir);
  }
});
