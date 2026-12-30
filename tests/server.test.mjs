/**
 * Automated Test Suite for DSH TRPG Desk Mega-Engine Server Backend & Web Console (`server/**` v2.0.0)
 * Covers:
 * 1. RFC 6455 WebSocket framing (7/16/64-bit, fragmentation, ping/pong, close)
 * 2. Health (v2.0.0), CORS, Static UI, `/trpg-hub` subpath routing
 * 3. Multiplayer lifecycle, PIN auth, character claim/create, WS `turn_dispatched`, Host state writeback, backups, export/import
 * 4. ADMIN_PIN enforcement & member leave
 * 5. v2.0.0 Fog-of-War secret masking (`truth` never leaked before reveal), worldview `resurrectionLaw` (`realistic-no-resurrection` vs `mia_exited` recall), Inline Manual Visual Roll (skill + ability card + companion assist + fate reroll), Shop/Poker/Decks/Skills, and 6-Ending NG+ reset
 * 6. v2.0.0 20 Built-in Standard Campaigns (`GET /api/presets` + `presetId` room boot), LLM Config (`sk-****xxxx` masking + `thinkingMode: "off"` default + `/user/balance`), and Server-Side Autonomous Streaming Tool-Calling AI GM Runner (`gm_stream`, `trpg_roll` manual pendingRoll, `trpg_update` `partyBeats` & `forge_world`)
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
import { executeGmToolCall } from '../server/gm-runner.js';
import { createTarGzBuffer } from '../server/updater.js';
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

  waitForMessage(predicate, timeoutMs = 4500) {
    const existingIdx = this.messages.findIndex(predicate);
    if (existingIdx >= 0) {
      const [found] = this.messages.splice(existingIdx, 1);
      return Promise.resolve(found);
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.off('json', onMsg);
        reject(
          new Error(
            `Timed out waiting for WS message (${timeoutMs}ms). Seen: ${JSON.stringify(this.messages.map((m) => m.type))}`,
          ),
        );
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

  const smallText = 'Hello TRPG 骰子!';
  const mediumText = 'M'.repeat(4096);
  const largeText = 'L'.repeat(70_000);

  const f1 = encodeClientFrame(OPCODES.TEXT, smallText);
  const f2 = encodeClientFrame(OPCODES.TEXT, mediumText);
  const f3 = encodeClientFrame(OPCODES.TEXT, largeText);
  const frag1 = encodeClientFrame(OPCODES.TEXT, '第一段·', false);
  const ping = encodeClientFrame(OPCODES.PING, 'hb');
  const frag2 = encodeClientFrame(OPCODES.CONTINUATION, '第二段完成', true);

  const combined = Buffer.concat([f1, f2, f3, frag1, ping, frag2]);
  const collected = [];
  for (let offset = 0; offset < combined.length; offset += 137) {
    const slice = combined.subarray(offset, Math.min(combined.length, offset + 137));
    collected.push(...clientParser.push(slice));
  }

  assert.equal(collected.length, 5);
  assert.equal(collected[0].text, smallText);
  assert.equal(collected[1].text.length, 4096);
  assert.equal(collected[2].text.length, 70_000);
  assert.equal(collected[3].type, 'ping');
  assert.equal(collected[4].text, '第一段·第二段完成');

  const serverParser = new FrameParser({ requireMask: false });
  const parsedServer = serverParser.push(encodeFrame(OPCODES.TEXT, Buffer.from(largeText, 'utf8')));
  assert.equal(parsedServer[0].text.length, 70_000);
});

/* -------------------------------------------------------------------------- */
/* 2. Health (v2.0.0), CORS, Static UI Assets & `/trpg-hub` Subpath Routing   */
/* -------------------------------------------------------------------------- */

test('Server exposes v2.0.0 health, CORS preflight, Mega Web UI, and /trpg-hub subpath prefix seamlessly', async () => {
  const dataDir = makeTempDir();
  const srv = createTrpgServer({ port: 0, host: '127.0.0.1', dataDir, disableDshDiscovery: true });
  const { port } = await srv.start();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const preflight = await fetch(`${baseUrl}/api/rooms`, { method: 'OPTIONS' });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get('access-control-allow-origin'), '*');
    assert.match(preflight.headers.get('access-control-allow-headers') || '', /x-player-token/i);

    const h1 = await jsonReq(baseUrl, '/api/health');
    assert.equal(h1.status, 200);
    assert.equal(h1.data.ok, true);
    assert.equal(h1.data.service, 'dsh-trpg-server');
    assert.equal(h1.data.version, '2.3.2');
    assert.equal(h1.data.thinkingMode, 'off');

    const h2 = await jsonReq(baseUrl, '/trpg-hub/api/health');
    assert.equal(h2.status, 200);
    assert.equal(h2.data.version, '2.3.2');

    const redir = await fetch(`${baseUrl}/trpg-hub?room=ABC123`, { redirect: 'manual' });
    assert.equal(redir.status, 302);
    assert.equal(redir.headers.get('location'), '/trpg-hub/?room=ABC123');

    const htmlRoot = await fetch(`${baseUrl}/`);
    assert.equal(htmlRoot.status, 200);
    const htmlText = await htmlRoot.text();
    assert.match(htmlText, /剧本库与大厅/);
    assert.match(htmlText, /模型配置/);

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
    disableDshDiscovery: true,
  });
  const { port } = await srv.start();
  const baseUrl = `http://127.0.0.1:${port}`;

  const wsHost = new RawWsTestClient();
  const wsP2 = new RawWsTestClient();

  try {
    const created = await jsonReq(baseUrl, '/trpg-hub/api/rooms', {
      method: 'POST',
      body: {
        nickname: '团长阿星',
        clientId: 'host-client-1',
        pin: '2468',
        turnMode: 'all-ready',
        gmMode: 'host-dsh',
        title: '雾港迷航',
      },
    });
    assert.equal(created.status, 201);
    assert.match(created.data.roomCode, /^[A-Z0-9]{6}$/);
    assert.equal(created.data.room.pinHash, undefined);
    assert.equal(created.data.room.members[0].playerToken, undefined);

    const roomCode = created.data.roomCode;
    const hostToken = created.data.playerToken;
    const persistedPath = path.join(dataDir, 'rooms', `${roomCode}.json`);
    assert.equal(fs.existsSync(persistedPath), true);

    const badJoin = await jsonReq(baseUrl, `/api/rooms/${roomCode}/join`, {
      method: 'POST',
      body: { nickname: '路人甲', clientId: 'intruder-1', pin: '0000' },
    });
    assert.equal(badJoin.status, 403);
    assert.equal(badJoin.data.code, 'PIN_INVALID');

    const p2Join = await jsonReq(baseUrl, `/api/rooms/${roomCode}/join`, {
      method: 'POST',
      body: { nickname: '队友小海', clientId: 'player-client-2', pin: '2468' },
    });
    assert.equal(p2Join.status, 200);
    const p2Token = p2Join.data.playerToken;

    await wsHost.connect(`ws://127.0.0.1:${port}/ws?room=${roomCode}&token=${hostToken}&clientId=host-client-1`);
    await wsHost.waitForMessage((m) => m.type === 'hello');

    await wsP2.connect(`ws://127.0.0.1:${port}/trpg-hub/ws?room=${roomCode}&token=${p2Token}&clientId=player-client-2`);
    await wsP2.waitForMessage((m) => m.type === 'hello');

    const hostCreateChar = await jsonReq(baseUrl, `/api/rooms/${roomCode}/claim`, {
      method: 'POST',
      headers: { 'x-player-token': hostToken },
      body: {
        createCharacter: {
          name: '林澈',
          role: '领航调查员',
          path: '星象学',
          hp: 14,
          maxHp: 14,
        },
      },
    });
    assert.equal(hostCreateChar.status, 200);
    assert.equal(hostCreateChar.data.claimedActorId, 'pc');

    const conflictClaim = await jsonReq(baseUrl, `/api/rooms/${roomCode}/claim`, {
      method: 'POST',
      headers: { 'x-player-token': p2Token },
      body: { actorId: 'pc' },
    });
    assert.equal(conflictClaim.status, 409);

    const p2CreateChar = await jsonReq(baseUrl, `/api/rooms/${roomCode}/claim`, {
      method: 'POST',
      headers: { 'x-player-token': p2Token },
      body: {
        createCharacter: {
          name: '顾澜',
          role: '机械师',
          hp: 16,
          maxHp: 16,
        },
      },
    });
    assert.equal(p2CreateChar.status, 200);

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
      partyBeats: [{ name: '顾澜', mood: '警觉', action: '拧亮手电筒', line: '「我去右边泊位看看！」' }],
      choices: ['潜行靠近灯塔侧门', '登上一号泊位查看缆绳'],
      choiceContexts: ['借浓雾掩护不易惊动暗处的人', '铁链声来自一号泊位方向'],
      selectionMode: 'single',
    };

    const pushScene = await jsonReq(baseUrl, `/api/rooms/${roomCode}/state`, {
      method: 'POST',
      headers: { 'x-player-token': hostToken },
      body: { state: act1State, source: 'gm-scene' },
    });
    assert.equal(pushScene.status, 200);
    const activeRevision = pushScene.data.revision;

    await wsP2.waitForMessage((m) => m.type === 'state_updated' && m.state?.scene?.id === 'dock-night');

    const sub1 = await jsonReq(baseUrl, `/api/rooms/${roomCode}/submit`, {
      method: 'POST',
      headers: { 'x-player-token': hostToken },
      body: { revision: activeRevision, indexes: [0], texts: ['潜行靠近灯塔侧门'] },
    });
    assert.equal(sub1.data.dispatched, false);

    const sub2 = await jsonReq(baseUrl, `/api/rooms/${roomCode}/submit`, {
      method: 'POST',
      headers: { 'x-player-token': p2Token },
      body: { revision: activeRevision, indexes: [1], texts: ['登上一号泊位查看缆绳'], custom: '握紧扳手' },
    });
    assert.equal(sub2.data.dispatched, true);

    const dispatchedWs = await wsHost.waitForMessage((m) => m.type === 'turn_dispatched');
    assert.equal(dispatchedWs.turnBatch.submissions.length, 2);

    // Offline host takeover + export/import/backup + cleanup
    await wsHost.close();
    await wsP2.waitForMessage((m) => m.type === 'room_updated' && m.room?.hostOnline === false);

    const takeover = await jsonReq(baseUrl, `/api/rooms/${roomCode}/transfer-host`, {
      method: 'POST',
      headers: { 'x-player-token': p2Token },
      body: { targetClientId: 'player-client-2' },
    });
    assert.equal(takeover.status, 200);

    const bk = await jsonReq(baseUrl, `/api/rooms/${roomCode}/backup`, {
      method: 'POST',
      headers: { 'x-player-token': p2Token },
      body: { note: '节点留档' },
    });
    assert.equal(bk.status, 201);

    const exported = await jsonReq(baseUrl, `/api/rooms/${roomCode}/export`, {
      headers: { 'x-player-token': p2Token },
    });
    assert.equal(exported.status, 200);

    const importedNew = await jsonReq(baseUrl, '/api/rooms/import', {
      method: 'POST',
      body: { roomMeta: exported.data.roomMeta, state: exported.data.state, nickname: '新房主' },
    });
    assert.equal(importedNew.status, 201);

    const del1 = await jsonReq(baseUrl, `/api/rooms/${roomCode}`, {
      method: 'DELETE',
      headers: { 'x-player-token': p2Token },
    });
    assert.equal(del1.status, 200);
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

test('ADMIN_PIN protects admin actions and global llm-config from non-admin callers', async () => {
  const dataDir = makeTempDir();
  const srv = createTrpgServer({
    port: 0,
    host: '127.0.0.1',
    dataDir,
    adminPin: 'ops-pin-9921',
    disableDshDiscovery: true,
  });
  const { port } = await srv.start();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const forbiddenLlm = await jsonReq(baseUrl, '/api/llm-config', {
      method: 'POST',
      body: { model: 'deepseek-chat' },
    });
    assert.equal(forbiddenLlm.status, 403);

    const allowedLlm = await jsonReq(baseUrl, '/api/llm-config', {
      method: 'POST',
      headers: { 'x-admin-pin': 'ops-pin-9921' },
      body: { model: 'deepseek-chat', thinkingMode: 'off' },
    });
    assert.equal(allowedLlm.status, 200);

    const created = await jsonReq(baseUrl, '/api/rooms', {
      method: 'POST',
      body: { nickname: '房主A', clientId: 'host-a', title: '星际遗迹' },
    });
    const code = created.data.roomCode;

    const joined = await jsonReq(baseUrl, `/api/rooms/${code}/join`, {
      method: 'POST',
      body: { nickname: '队员B', clientId: 'player-b' },
    });

    const forbiddenDel = await jsonReq(baseUrl, `/api/rooms/${code}`, {
      method: 'DELETE',
      headers: { 'x-player-token': joined.data.playerToken },
    });
    assert.equal(forbiddenDel.status, 403);

    const left = await jsonReq(baseUrl, `/api/rooms/${code}/leave`, {
      method: 'POST',
      headers: { 'x-player-token': joined.data.playerToken },
    });
    assert.equal(left.status, 200);
    assert.equal(left.data.room.playerCount, 1);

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

/* -------------------------------------------------------------------------- */
/* 5. v2.0.0 Fog-of-War, Resurrection Laws, Manual Roll, Shop/Poker/Skills    */
/* -------------------------------------------------------------------------- */

test('v2.0.0 enforces Fog-of-War secret masking, worldview resurrection laws, manual visual rolls, shop/poker/cards, skills, and 6-ending NG+', async () => {
  const dataDir = makeTempDir();
  const srv = createTrpgServer({ port: 0, host: '127.0.0.1', dataDir, disableDshDiscovery: true });
  const { port } = await srv.start();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const created = await jsonReq(baseUrl, '/api/rooms', {
      method: 'POST',
      body: {
        nickname: '侦探长',
        clientId: 'detective-1',
        title: '孤岛迷局',
        state: {
          schemaVersion: 2,
          revision: 1,
          campaign: { id: 'island-1', title: '孤岛迷局' },
          scene: { id: 'hall', title: '烛光大厅', choices: ['试探管家'] },
          player: { id: 'pc', name: '陆鸣', hp: 14, maxHp: 14 },
          party: [
            {
              id: 'ally-1',
              name: '唐晚音',
              publicRole: '钢琴师',
              faction: 'undercover-traitor',
              relationship: { affinity: 65, trust: 70, stage: '暧昧拉扯', memories: ['替她挡下碎玻璃'] },
              hiddenSecrets: [
                {
                  id: 'sec-1',
                  category: 'identity',
                  hint: '袖口有奇怪的银色徽记',
                  truth: '她其实是旧贵族潜伏的密探',
                  revealed: false,
                },
              ],
            },
          ],
        },
      },
    });
    assert.equal(created.status, 201);
    const code = created.data.roomCode;
    const token = created.data.playerToken;

    // 1. Fog-of-War verification: unrevealed `truth` MUST NEVER be exposed on GET /api/rooms/:code
    const publicGet = await jsonReq(baseUrl, `/api/rooms/${code}`, {
      headers: { 'x-player-token': token },
    });
    assert.equal(publicGet.status, 200);
    const maskedSecret = publicGet.data.state.party[0].hiddenSecrets[0];
    assert.equal(maskedSecret.revealed, false);
    assert.equal(maskedSecret.truth, undefined);
    assert.match(maskedSecret.maskedLabel, /未知疑点/);
    // Undercover traitor faction must also not leak raw 'undercover-traitor' to player UI
    assert.notEqual(publicGet.data.state.party[0].faction, 'undercover-traitor');

    // Host/Admin GM view (`?view=gm_secrets`) DOES preserve full unmasked truth
    const gmGet = await jsonReq(baseUrl, `/api/rooms/${code}?view=gm_secrets`, {
      headers: { 'x-player-token': token },
    });
    assert.equal(gmGet.data.state.party[0].hiddenSecrets[0].truth, '她其实是旧贵族潜伏的密探');

    // Reveal secret via GM tool executor -> truth becomes unlocked to players!
    const rawRoom = srv.store.requireRoom(code);
    executeGmToolCall(rawRoom.state, 'trpg_update', {
      action: 'reveal',
      actor: 'ally-1',
      secretId: 'sec-1',
      newPublicRole: '旧贵族密探',
    });
    srv.store.commitDirectStateMutation(code);

    const afterReveal = await jsonReq(baseUrl, `/api/rooms/${code}`);
    assert.equal(afterReveal.data.state.party[0].hiddenSecrets[0].revealed, true);
    assert.equal(afterReveal.data.state.party[0].hiddenSecrets[0].truth, '她其实是旧贵族潜伏的密探');

    // 2. Worldview Resurrection Law enforcement (`realistic-no-resurrection` blocks dead revival, allows mia_exited recall)
    await jsonReq(baseUrl, `/api/rooms/${code}/director`, {
      method: 'POST',
      headers: { 'x-player-token': token },
      body: {
        patch: {
          partyEcology: 'fog-recruitment',
          mortalityAndReturn: { resurrectionLaw: 'realistic-no-resurrection' },
        },
      },
    });

    executeGmToolCall(rawRoom.state, 'trpg_update', {
      action: 'character',
      actor: 'ally-1',
      lifeStatus: 'dead',
    });
    srv.store.commitDirectStateMutation(code);

    const blockedRevive = await jsonReq(baseUrl, `/api/rooms/${code}/player-action`, {
      method: 'POST',
      headers: { 'x-player-token': token },
      body: { action: 'revive-character', actorId: 'ally-1' },
    });
    assert.equal(blockedRevive.status, 400);

    // MIA / non-lethal exit CAN be recalled even under realistic law
    rawRoom.state.party[0].lifeStatus = 'mia_exited';
    const recalled = await jsonReq(baseUrl, `/api/rooms/${code}/player-action`, {
      method: 'POST',
      headers: { 'x-player-token': token },
      body: { action: 'revive-character', actorId: 'ally-1' },
    });
    assert.equal(recalled.status, 200);
    assert.equal(recalled.data.state.party[0].lifeStatus, 'active');

    // 3. Skill Point Allocation, Shop Buy, 54-Card Poker & Ability Deck Draw
    const allocRes = await jsonReq(baseUrl, `/api/rooms/${code}/player-action`, {
      method: 'POST',
      headers: { 'x-player-token': token },
      body: { action: 'skill-allocate', skillId: 'perception', delta: 2 },
    });
    assert.equal(allocRes.status, 200);
    assert.equal(allocRes.data.state.progression.skillPoints, 2);

    const firstStock = allocRes.data.state.shop.stock[0];
    const buyRes = await jsonReq(baseUrl, `/api/rooms/${code}/player-action`, {
      method: 'POST',
      headers: { 'x-player-token': token },
      body: { action: 'shop-buy', stockId: firstStock.stockId },
    });
    assert.equal(buyRes.status, 200);

    const pokerRes = await jsonReq(baseUrl, `/api/rooms/${code}/player-action`, {
      method: 'POST',
      headers: { 'x-player-token': token },
      body: { action: 'poker-draw', count: 5 },
    });
    assert.equal(pokerRes.status, 200);
    assert.equal(pokerRes.data.state.randomizers.poker.hand.length, 5);

    const drawAbil = await jsonReq(baseUrl, `/api/rooms/${code}/player-action`, {
      method: 'POST',
      headers: { 'x-player-token': token },
      body: { action: 'deck-draw', deckType: 'ability', count: 1 },
    });
    assert.equal(drawAbil.status, 200);
    const drawnCard = drawAbil.data.state.randomizers.decks.ability.hand[0];
    assert.ok(drawnCard);

    // 4. Inline Manual Visual Roll (Pending -> Resolve with Skill + Ability Card + Companion Assist -> Fate Reroll)
    const createdRoll = await jsonReq(baseUrl, `/api/rooms/${code}/roll`, {
      method: 'POST',
      headers: { 'x-player-token': token },
      body: { action: 'create', label: '侦查密室暗锁', dc: 12, skillId: 'perception' },
    });
    assert.equal(createdRoll.status, 200);
    assert.equal(createdRoll.data.state.pendingRoll.skillBonus, 2);

    const resolvedRoll = await jsonReq(baseUrl, `/api/rooms/${code}/roll`, {
      method: 'POST',
      headers: { 'x-player-token': token },
      body: {
        abilityCardId: drawnCard.instanceId || drawnCard.id,
        assistActorId: 'ally-1',
      },
    });
    assert.equal(resolvedRoll.status, 200);
    assert.equal(resolvedRoll.data.state.pendingRoll, null);
    assert.equal(resolvedRoll.data.rollResult.skillBonus, 2);
    assert.ok(resolvedRoll.data.rollResult.assistBonus >= 1);

    const beforeFate = resolvedRoll.data.state.directorConfig.rollConfig.fateRerolls.current;
    const rerolled = await jsonReq(baseUrl, `/api/rooms/${code}/roll`, {
      method: 'POST',
      headers: { 'x-player-token': token },
      body: { reroll: true },
    });
    assert.equal(rerolled.status, 200);
    assert.equal(rerolled.data.rollResult.rerolledWithFate, true);
    assert.equal(rerolled.data.state.directorConfig.rollConfig.fateRerolls.current, beforeFate - 1);

    // 5. Unlock an Ending & Trigger 6-Ending NG+ Reset (preserving unlockedEndings)
    executeGmToolCall(rawRoom.state, 'trpg_update', {
      action: 'ending',
      endingKey: 'true',
      title: '迷雾尽散',
      text: '真相大白于天下。',
    });
    srv.store.commitDirectStateMutation(code);

    const ngPlus = await jsonReq(baseUrl, `/api/rooms/${code}/player-action`, {
      method: 'POST',
      headers: { 'x-player-token': token },
      body: { action: 'new-game-plus' },
    });
    assert.equal(ngPlus.status, 200);
    assert.equal(ngPlus.data.state.ending, null);
    assert.ok(ngPlus.data.state.blueprint.unlockedEndings.length >= 1);
  } finally {
    await srv.close();
    cleanupDir(dataDir);
  }
});

/* -------------------------------------------------------------------------- */
/* 6. 20 Presets, LLM Config/Balance & Autonomous Streaming Server AI GM      */
/* -------------------------------------------------------------------------- */

test('v2.0.0 serves 20 Built-in Standard Campaigns, masks LLM API keys, checks DeepSeek balance, and runs streaming tool-calling AI GM turns', async () => {
  const dataDir = makeTempDir();

  // Local mock DeepSeek / OpenAI SSE + Balance upstream server
  let llmCallCount = 0;
  const mockUpstream = http.createServer(async (req, res) => {
    if (req.method === 'GET' && req.url === '/user/balance') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          is_available: true,
          balance_infos: [
            { currency: 'CNY', total_balance: '88.50', granted_balance: '10.00', topped_up_balance: '78.50' },
          ],
        }),
      );
      return;
    }

    if (req.method === 'POST' && req.url === '/v1/chat/completions') {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      // Verify thinkingMode: "off" routed deepseek-reasoner -> deepseek-chat automatically!
      assert.equal(payload.model, 'deepseek-chat');

      llmCallCount += 1;
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });

      if (llmCallCount === 1) {
        // Step 1: Emit tool_calls for trpg_roll (manual pendingRoll) + trpg_update(action=scene, partyBeats)
        const tcChunk = {
          id: 'chatcmpl-1',
          model: 'deepseek-chat',
          choices: [
            {
              index: 0,
              delta: {
                tool_calls: [
                  {
                    index: 0,
                    id: 'call_roll_1',
                    type: 'function',
                    function: {
                      name: 'trpg_roll',
                      arguments: JSON.stringify({ label: '破译古老星图', dc: 14 }),
                    },
                  },
                  {
                    index: 1,
                    id: 'call_scene_1',
                    type: 'function',
                    function: {
                      name: 'trpg_update',
                      arguments: JSON.stringify({
                        action: 'scene',
                        id: 'star-chamber',
                        act: '第一幕',
                        title: '星晷秘殿',
                        state: '待检定',
                        summary: '青铜星晷缓缓旋转，等待最后的破译。',
                        goal: '亲手掷骰完成星图破译检定。',
                        context: '【GM 场面】星光落在石盘上。\n【同伴 · 屏息凝神】「交给你了，我替你警戒！」',
                        partyBeats: [
                          {
                            name: '同伴A',
                            mood: '专注警戒',
                            action: '按住腰间短刃守在拱门边',
                            line: '「快试着转动内环，脚步声越来越近了！」',
                            relationHint: '全心信赖你的判断',
                          },
                        ],
                        choices: ['谨慎微调星盘刻度', '先退回暗门观察追兵'],
                        choiceContexts: ['稳妥推进破译', '优先确保小队安全'],
                      }),
                    },
                  },
                ],
              },
              finish_reason: 'tool_calls',
            },
          ],
        };
        res.write(`data: ${JSON.stringify(tcChunk)}\n\n`);
        res.write('data: [DONE]\n\n');
        res.end();
      } else {
        // Step 2: Stream theatrical narrative text after receiving tool outputs
        res.write(
          `data: ${JSON.stringify({
            choices: [{ index: 0, delta: { content: '【GM 场面】星晷发出清脆机括声，' } }],
          })}\n\n`,
        );
        res.write(
          `data: ${JSON.stringify({
            choices: [{ index: 0, delta: { content: '请点击总览面板上的「🎲 亲手掷骰！」完成检定！' }, finish_reason: 'stop' }],
          })}\n\n`,
        );
        res.write('data: [DONE]\n\n');
        res.end();
      }
      return;
    }

    res.writeHead(404);
    res.end();
  });

  await new Promise((resolve) => mockUpstream.listen(0, '127.0.0.1', resolve));
  const upstreamPort = mockUpstream.address().port;

  const srv = createTrpgServer({ port: 0, host: '127.0.0.1', dataDir, disableDshDiscovery: true });
  const { port } = await srv.start();
  const baseUrl = `http://127.0.0.1:${port}`;
  const ws = new RawWsTestClient();

  try {
    // 1. Verify all 28 Built-in Standard Campaigns catalog (#1 Flagship S-Rank Blank Manual + #22-#28 Deluxe Board Games)
    const presetsRes = await jsonReq(baseUrl, '/api/presets');
    assert.equal(presetsRes.status, 200);
    assert.equal(presetsRes.data.presets.length, 28);
    assert.equal(presetsRes.data.defaultPresetId, 'yunjin-wenjian');
    assert.equal(presetsRes.data.presets[0].id, 'yunjin-wenjian');
    assert.match(presetsRes.data.presets[0].title, /剑谱是空白/);
    for (const deluxeId of [
      'blood-moon-werewolf', 'clocktower-cathedral', 'avalon-roundtable',
      'sanguo-stratagem', 'vegas-gambit', 'tycoon-archipelago', 'spire-labyrinth',
    ]) {
      assert.ok(presetsRes.data.presets.some((p) => p.id === deluxeId), `missing preset ${deluxeId}`);
    }
    const firstPresetId = presetsRes.data.presets[0].id;

    const presetRoom = await jsonReq(baseUrl, '/api/rooms', {
      method: 'POST',
      body: {
        presetId: firstPresetId,
        nickname: '轮回队长',
        clientId: 'leader-1',
      },
    });
    assert.equal(presetRoom.status, 201);
    assert.equal(presetRoom.data.room.gmMode, 'server-engine');
    assert.ok(presetRoom.data.state.player);
    assert.ok(presetRoom.data.state.party.length >= 2);
    assert.ok(presetRoom.data.state.scene.choices.length >= 2);

    // 2. Configure Server LLM (`apiKey` masked as `sk-****xxxx`, never leaked!)
    const saveLlm = await jsonReq(baseUrl, '/api/llm-config', {
      method: 'POST',
      body: {
        providerPreset: 'deepseek',
        baseUrl: `http://127.0.0.1:${upstreamPort}/v1`,
        apiKey: 'sk-test-super-secret-8899',
        model: 'deepseek-reasoner', // Will auto-route to deepseek-chat when thinkingMode === 'off'!
        thinkingMode: 'off',
      },
    });
    assert.equal(saveLlm.status, 200);
    assert.equal(saveLlm.data.config.hasApiKey, true);
    assert.equal(saveLlm.data.config.apiKeyMasked, 'sk-****8899');
    assert.equal(saveLlm.data.config.apiKey, undefined);

    // Updating model without re-sending apiKey preserves the stored secret key
    const updateModelOnly = await jsonReq(baseUrl, '/api/llm-config', {
      method: 'POST',
      body: { thinkingMode: 'off' },
    });
    assert.equal(updateModelOnly.data.config.apiKeyMasked, 'sk-****8899');

    // 3. Query DeepSeek Account Balance via `/api/llm-balance`
    const bal = await jsonReq(baseUrl, '/api/llm-balance');
    assert.equal(bal.status, 200);
    assert.equal(bal.data.isAvailable, true);
    assert.equal(bal.data.balances[0].totalBalance, '88.50');

    // 4. Connect WS & Run Server-Side Autonomous Streaming AI GM Turn
    const roomCode = presetRoom.data.roomCode;
    const token = presetRoom.data.playerToken;
    await ws.connect(`ws://127.0.0.1:${port}/ws?room=${roomCode}&token=${token}&clientId=leader-1`);
    await ws.waitForMessage((m) => m.type === 'hello');

    const gmTurn = await jsonReq(baseUrl, `/api/rooms/${roomCode}/gm-turn`, {
      method: 'POST',
      headers: { 'x-player-token': token },
      body: { prompt: '我走上前观察青铜星晷并尝试破译。' },
    });
    assert.equal(gmTurn.status, 200);
    assert.equal(gmTurn.data.ok, true);
    assert.match(gmTurn.data.text, /亲手掷骰/);
    assert.equal(gmTurn.data.state.scene.id, 'star-chamber');
    assert.equal(gmTurn.data.state.scene.partyBeats.length, 1);
    assert.equal(gmTurn.data.state.pendingRoll.label, '破译古老星图');

    // Confirm WS client received real-time `gm_stream` chunks and `state_updated`
    const seenStream = ws.messages.some((m) => m.type === 'gm_stream');
    const seenState = ws.messages.some((m) => m.type === 'state_updated' && m.state?.scene?.id === 'star-chamber');
    assert.equal(seenStream, true);
    assert.equal(seenState, true);
  } finally {
    await ws.close();
    await srv.close();
    await new Promise((resolve) => mockUpstream.close(resolve));
    cleanupDir(dataDir);
  }
});

/* -------------------------------------------------------------------------- */
/* 7. Cross-Client Payload Compatibility (`@plugin` domain/subAction & APK)   */
/* -------------------------------------------------------------------------- */

test('Cross-client payload aliases work identically for DSH Plugin ({ domain, subAction }), Android APK ({ type }), and underscore variants', async () => {
  const dataDir = makeTempDir();
  const srv = createTrpgServer({ port: 0, host: '127.0.0.1', dataDir, disableDshDiscovery: true });
  const { port } = await srv.start();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const presetsRes = await jsonReq(baseUrl, '/api/presets');
    const created = await jsonReq(baseUrl, '/api/rooms', {
      method: 'POST',
      body: {
        presetId: presetsRes.data.presets[0].id,
        nickname: '房主',
        clientId: 'host-x',
        gmMode: 'host-dsh',
      },
    });
    const code = created.data.roomCode;
    const hostToken = created.data.playerToken;

    const joined = await jsonReq(baseUrl, `/api/rooms/${code}/join`, {
      method: 'POST',
      body: { nickname: '手机与插件队员', clientId: 'member-y' },
    });
    const pToken = joined.data.playerToken;

    // 1. DSH Plugin `{ domain: 'shop', subAction: 'buy' }` & `{ domain: 'cards', subAction: 'coin' }` & `{ domain: 'skills', subAction: 'allocate' | 'stat-boost' }`
    const firstStock = created.data.state.shop.stock[0];
    const pluginShopBuy = await jsonReq(baseUrl, `/api/rooms/${code}/player-action`, {
      method: 'POST',
      headers: { 'x-player-token': pToken },
      body: { domain: 'shop', subAction: 'buy', stockId: firstStock.stockId },
    });
    assert.equal(pluginShopBuy.status, 200);
    assert.equal(pluginShopBuy.data.action, 'shop-buy');
    assert.ok(pluginShopBuy.data.summary);

    const pluginCoin = await jsonReq(baseUrl, `/api/rooms/${code}/player-action`, {
      method: 'POST',
      headers: { 'x-player-token': pToken },
      body: { domain: 'cards', subAction: 'coin' },
    });
    assert.equal(pluginCoin.status, 200);
    assert.equal(pluginCoin.data.action, 'coin-flip');

    const pluginWheel = await jsonReq(baseUrl, `/api/rooms/${code}/player-action`, {
      method: 'POST',
      headers: { 'x-player-token': pToken },
      body: { domain: 'cards', subAction: 'wheel' },
    });
    assert.equal(pluginWheel.status, 200);
    assert.equal(pluginWheel.data.action, 'crisis-wheel');

    const firstSkillId = created.data.state._catalogMeta.skills[0].id;
    const pluginSkillAlloc = await jsonReq(baseUrl, `/api/rooms/${code}/player-action`, {
      method: 'POST',
      headers: { 'x-player-token': pToken },
      body: { domain: 'skills', subAction: 'allocate', skillId: firstSkillId, delta: 1 },
    });
    assert.equal(pluginSkillAlloc.status, 200);
    assert.equal(pluginSkillAlloc.data.action, 'skill-allocate');

    // Host grants extra statPoints via `{ domain: 'skills', subAction: 'grant' }`
    const hostGrant = await jsonReq(baseUrl, `/api/rooms/${code}/player-action`, {
      method: 'POST',
      headers: { 'x-player-token': hostToken },
      body: { domain: 'skills', subAction: 'grant', statPoints: 2 },
    });
    assert.equal(hostGrant.status, 200);

    const attrKeys = Object.keys(created.data.state.player.attributes || {});
    const targetAttr = attrKeys[0] || '体魄';
    const pluginStatBoost = await jsonReq(baseUrl, `/api/rooms/${code}/player-action`, {
      method: 'POST',
      headers: { 'x-player-token': pToken },
      body: { domain: 'skills', subAction: 'stat-boost', attrKey: targetAttr },
    });
    assert.equal(pluginStatBoost.status, 200);
    assert.equal(pluginStatBoost.data.action, 'stat-allocate');

    // 2. Android APK `{ type: ... }` & underscore aliases
    const apkStatAlloc = await jsonReq(baseUrl, `/api/rooms/${code}/player-action`, {
      method: 'POST',
      headers: { 'x-player-token': pToken },
      body: { type: 'stat-allocate', key: targetAttr },
    });
    assert.equal(apkStatAlloc.status, 200);

    const apkStick = await jsonReq(baseUrl, `/api/rooms/${code}/player-action`, {
      method: 'POST',
      headers: { 'x-player-token': pToken },
      body: { type: 'tool-stick' },
    });
    assert.equal(apkStick.status, 200);
    assert.equal(apkStick.data.action, 'fortune-stick');

    const apkPoker = await jsonReq(baseUrl, `/api/rooms/${code}/player-action`, {
      method: 'POST',
      headers: { 'x-player-token': pToken },
      body: { type: 'poker_draw', count: 2 },
    });
    assert.equal(apkPoker.status, 200);
    assert.equal(apkPoker.data.action, 'poker-draw');

    const invItem = apkPoker.data.state.inventory[0];
    if (invItem) {
      const apkSell = await jsonReq(baseUrl, `/api/rooms/${code}/player-action`, {
        method: 'POST',
        headers: { 'x-player-token': pToken },
        body: { type: 'inv-sell', itemId: invItem.id },
      });
      assert.equal(apkSell.status, 200);
      assert.equal(apkSell.data.action, 'shop-sell');
    }

    // 3. `/roll` with `subAction: 'create' | 'roll' | 'reroll' | 'confirm-wakeup'` and `roll` response property
    const createSub = await jsonReq(baseUrl, `/api/rooms/${code}/roll`, {
      method: 'POST',
      headers: { 'x-player-token': pToken },
      body: { subAction: 'create', label: '交叉端检定测试', dc: 11 },
    });
    assert.equal(createSub.status, 200);
    assert.ok(createSub.data.pendingRoll);

    const resolveSub = await jsonReq(baseUrl, `/api/rooms/${code}/roll`, {
      method: 'POST',
      headers: { 'x-player-token': pToken },
      body: { subAction: 'roll' },
    });
    assert.equal(resolveSub.status, 200);
    assert.ok(resolveSub.data.roll);
    assert.equal(resolveSub.data.roll.total, resolveSub.data.rollResult.total);
    assert.equal(resolveSub.data.roll._rollContext, undefined);

    const rerollSub = await jsonReq(baseUrl, `/api/rooms/${code}/roll`, {
      method: 'POST',
      headers: { 'x-player-token': pToken },
      body: { subAction: 'reroll' },
    });
    assert.equal(rerollSub.status, 200);
    assert.equal(rerollSub.data.roll.rerolledWithFate, true);

    const confirmWake = await jsonReq(baseUrl, `/api/rooms/${code}/roll`, {
      method: 'POST',
      headers: { 'x-player-token': pToken },
      body: { subAction: 'confirm-wakeup' },
    });
    assert.equal(confirmWake.status, 200);
    assert.equal(confirmWake.data.dispatched, true);
    assert.ok(confirmWake.data.turnBatch);
  } finally {
    await srv.close();
    cleanupDir(dataDir);
  }
});

/* -------------------------------------------------------------------------- */
/* 8. Native DSH `cordis.patch.yml` Discovery, Import & Live `/models` Probe  */
/* -------------------------------------------------------------------------- */

test('Native DSH cordis.patch.yml discovery, empty provider suppression, refs key resolution, YAML import, and /v1/models probe', async () => {
  const dataDir = makeTempDir();
  const fakeDshHome = makeTempDir();
  let capturedWireBody = null;

  const mockGateway = http.createServer(async (req, res) => {
    if (req.method === 'GET' && req.url === '/v1/models') {
      assert.equal(req.headers.authorization, 'Bearer sk-dsh-ref-secret-4321');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ data: [{ id: 'deepseek-v4.1-flash-1214' }, { id: 'kimi-k2.7-code' }] }));
      return;
    }
    if (req.method === 'POST' && req.url === '/v1/chat/completions') {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      capturedWireBody = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8' });
      res.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta: { content: '极速推演完成。' }, finish_reason: 'stop' }] })}\n\n`);
      res.write('data: [DONE]\n\n');
      res.end();
      return;
    }
    res.writeHead(404);
    res.end();
  });

  await new Promise((resolve) => mockGateway.listen(0, '127.0.0.1', resolve));
  const gwPort = mockGateway.address().port;

  // Write realistic `[ ... ]`-wrapped cordis.patch.yml in profiles/desktop/ + .credentials.yaml with `refs:`
  fs.mkdirSync(path.join(fakeDshHome, 'profiles', 'desktop'), { recursive: true });
  fs.writeFileSync(
    path.join(fakeDshHome, 'profiles', 'desktop', 'cordis.patch.yml'),
    [
      '[',
      '  - id: agent-default-model',
      '    config:',
      '      model: mygw/deepseek-v4.1-flash-1214',
      '  - id: llm-deepseek',
      '    config:',
      '      models: []',
      '  - id: llm-pi-ai',
      '    config:',
      '      providers:',
      '        mygw:',
      '          displayName: Test Gateway',
      '          apiKeyEnv: TEST_MYGW_KEY',
      `          baseURL: http://127.0.0.1:${gwPort}/v1`,
      '          compat:',
      '            thinkingFormat: deepseek',
      '          models:',
      '            - id: deepseek-v4.1-flash-1214',
      '              name: DeepSeek V4.1 Flash',
      '              contextWindow: 1000000',
      '              maxTokens: 64000',
      '              reasoningEfforts:',
      '                low: low',
      '                high: high',
      '                max: max',
      '                off: null',
      ']',
    ].join('\n'),
    'utf8',
  );
  fs.writeFileSync(
    path.join(fakeDshHome, '.credentials.yaml'),
    'refs:\n  TEST_MYGW_KEY: sk-dsh-ref-secret-4321\n',
    'utf8',
  );

  const srv = createTrpgServer({ port: 0, host: '127.0.0.1', dataDir, dshHome: fakeDshHome });
  const { port } = await srv.start();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const cfgRes = await jsonReq(baseUrl, '/api/llm-config');
    assert.equal(cfgRes.status, 200);
    assert.equal(cfgRes.data.config.model, 'deepseek-v4.1-flash-1214');
    assert.equal(cfgRes.data.config.thinkingMode, 'off');
    assert.equal(cfgRes.data.config.hasApiKey, true);
    assert.equal(cfgRes.data.config.apiKeyMasked, 'sk-****4321');
    assert.equal(cfgRes.data.config.apiKey, undefined);
    assert.equal(cfgRes.data.discoveredProviders.length, 1);
    assert.equal(cfgRes.data.discoveredProviders[0].id, 'mygw');
    assert.ok(cfgRes.data.suppressedProviders.includes('llm-deepseek'));

    // Probe live `/v1/models`
    const modelsRes = await jsonReq(baseUrl, '/api/llm-fetch-models', { method: 'POST', body: {} });
    assert.equal(modelsRes.status, 200);
    assert.equal(modelsRes.data.models.length, 2);

    // Run a GM turn and verify `thinking: { type: 'disabled' }` + omitted `reasoning_effort` on wire
    const roomRes = await jsonReq(baseUrl, '/api/rooms', {
      method: 'POST',
      body: { presetId: 'yunjin-wenjian', nickname: '测试者', clientId: 'c-llm' },
    });
    const turnRes = await jsonReq(baseUrl, `/api/rooms/${roomRes.data.roomCode}/gm-turn`, {
      method: 'POST',
      headers: { 'x-player-token': roomRes.data.playerToken },
      body: { prompt: '推进一拍' },
    });
    assert.equal(turnRes.status, 200);
    assert.deepEqual(capturedWireBody.thinking, { type: 'disabled' });
    assert.equal(capturedWireBody.reasoning_effort, undefined);

    // Verify #111: DeepSeek Official preset has valid `deepseek-chat`/`deepseek-reasoner` AND savedKeysByPreset survives switching!
    const dsPreset = cfgRes.data.presets.find((p) => p.id === 'deepseek');
    assert.ok(dsPreset && dsPreset.models.some((m) => m.id === 'deepseek-chat'));
    assert.ok(dsPreset.models.some((m) => m.id === 'deepseek-reasoner'));

    const saveDs = await jsonReq(baseUrl, '/api/llm-config', {
      method: 'POST',
      body: { providerPreset: 'deepseek', dshProviderId: '', model: 'deepseek-chat', apiKey: 'sk-official-keep-7777', thinkingMode: 'off' },
    });
    assert.equal(saveDs.status, 200);
    assert.equal(saveDs.data.config.apiKeyMasked, 'sk-****7777');
    assert.ok(saveDs.data.config.savedPresetsWithKey.includes('deepseek'));

    // Switch to Top DSH Directory (`mygw`) -> resolves DSH refs key (`4321`), persists `providerPreset: 'custom'`, without wiping DeepSeek Official key!
    const swDsh = await jsonReq(baseUrl, '/api/llm-config', {
      method: 'POST',
      body: { providerPreset: 'custom', dshProviderId: 'mygw', model: 'deepseek-v4.1-flash-1214', thinkingMode: 'off' },
    });
    assert.equal(swDsh.status, 200);
    assert.equal(swDsh.data.config.providerPreset, 'custom');
    assert.equal(swDsh.data.config.dshProviderId, 'mygw');
    assert.equal(swDsh.data.config.apiKeyMasked, 'sk-****4321');
    assert.ok(swDsh.data.config.savedPresetsWithKey.includes('deepseek'));

    // Switch back to Bottom DeepSeek Official (`deepseek`) without re-entering apiKey -> restores `sk-****7777`!
    const swBack = await jsonReq(baseUrl, '/api/llm-config', {
      method: 'POST',
      body: { providerPreset: 'deepseek', dshProviderId: '', model: 'deepseek-chat', thinkingMode: 'off' },
    });
    assert.equal(swBack.status, 200);
    assert.equal(swBack.data.config.apiKeyMasked, 'sk-****7777');
    assert.equal(swBack.data.config.apiKey, undefined);

    // YAML import endpoint
    const impRes = await jsonReq(baseUrl, '/api/llm-import-yaml', {
      method: 'POST',
      body: {
        yaml: [
          '- id: llm-pi-ai',
          '  config:',
          '    providers:',
          '      custom2:',
          '        displayName: Imported GW',
          `        baseURL: http://127.0.0.1:${gwPort}/v1`,
          '        models:',
          '          - id: kimi-k2.7-code',
          '            name: Kimi K2.7 Code',
        ].join('\n'),
      },
    });
    assert.equal(impRes.status, 200);
    assert.ok(impRes.data.discoveredProviders.some((p) => p.id === 'custom2'));
  } finally {
    await srv.close();
    await new Promise((resolve) => mockGateway.close(resolve));
    cleanupDir(dataDir);
    cleanupDir(fakeDshHome);
  }
});

/* -------------------------------------------------------------------------- */
/* 9. Hybrid Continuity `/api/sync/handshake`, Scene Rollback & Scoreboard    */
/* -------------------------------------------------------------------------- */

test('POST /api/sync/handshake (Case A/B/C w/ pre-resync backup & secret preservation), scene-manage rollback/delete, duration & scoreboard', async () => {
  const dataDir = makeTempDir();
  const srv = createTrpgServer({ port: 0, host: '127.0.0.1', dataDir, disableDshDiscovery: true });
  const { port } = await srv.start();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // Case A: Initial upload of local campaign -> creates room
    const initialState = {
      schemaVersion: 2,
      revision: 5,
      campaign: { id: 'hybrid-camp-1', title: '离线续接测试团' },
      scene: { id: 's1', act: '第一幕', title: '雨夜车站', choices: ['登车', '观察站台'] },
      player: { id: 'pc', name: '林游', hp: 14, maxHp: 14 },
      party: [
        {
          id: 'ally-s',
          name: '沈雾',
          publicRole: '列车员',
          faction: 'undercover-traitor',
          relationship: { affinity: 30, trust: 15 },
          items: ['剪票钳', '密室铜钥匙'],
          deception: {
            active: true,
            deceptionDc: 13,
            hiddenItems: ['密室铜钥匙'],
            plantedFakeItems: ['普通怀表'],
            exposedAspects: {},
          },
          hiddenSecrets: [{ id: 'hs-1', category: 'identity', hint: '袖口有漆痕', truth: '真身是秘会联络员', revealed: false }],
        },
      ],
      clues: [{ id: 'clue-1', title: '残破车票', detail: '写着三号车厢' }],
      log: [{ seq: 1, kind: 'note', title: '启程', text: '列车鸣笛' }],
    };

    const hsA = await jsonReq(baseUrl, '/api/sync/handshake', {
      method: 'POST',
      body: {
        clientId: 'cli-hybrid-1',
        nickname: '旅人',
        activeCampaignId: 'hybrid-camp-1',
        campaigns: [{ campaignId: 'hybrid-camp-1', revision: 5, localOfflineDirty: false, state: initialState }],
      },
    });
    assert.equal(hsA.status, 200);
    assert.equal(hsA.data.results[0].action, 'uploaded_new');
    const code = hsA.data.results[0].roomCode;
    const token = hsA.data.results[0].playerToken;

    // Case C: Reconnect with clean state at same revision -> attached_to_server_latest
    const hsC = await jsonReq(baseUrl, '/api/sync/handshake', {
      method: 'POST',
      body: {
        clientId: 'cli-hybrid-1',
        nickname: '旅人',
        campaigns: [{ campaignId: 'hybrid-camp-1', roomCode: code, revision: 5, localOfflineDirty: false }],
      },
    });
    assert.equal(hsC.status, 200);
    assert.equal(hsC.data.results[0].action, 'attached_to_server_latest');

    // Case B: Client went offline, mutated masked snapshot locally (`localOfflineDirty: true`), reconnects!
    const offlineMaskedState = structuredClone(hsA.data.results[0].state);
    offlineMaskedState.revision = 8;
    offlineMaskedState.scene = { id: 's2', act: '第二幕', title: '餐车暗影', choices: ['质问厨师'] };
    const hsB = await jsonReq(baseUrl, '/api/sync/handshake', {
      method: 'POST',
      body: {
        clientId: 'cli-hybrid-1',
        nickname: '旅人',
        campaigns: [{ campaignId: 'hybrid-camp-1', roomCode: code, revision: 8, localOfflineDirty: true, state: offlineMaskedState }],
      },
    });
    assert.equal(hsB.status, 200);
    assert.equal(hsB.data.results[0].action, 'backed_up_server_and_adopted_client');
    assert.ok(hsB.data.results[0].backupFile.includes('-pre-resync-'));
    assert.equal(hsB.data.results[0].state.scene.title, '餐车暗影');

    // Verify backup file actually exists on disk and appears in GET /backups
    const bkList = await jsonReq(baseUrl, `/api/rooms/${code}/backups`, { headers: { 'x-player-token': token } });
    assert.equal(bkList.status, 200);
    assert.ok(bkList.data.backups.some((b) => b.fileName === hsB.data.results[0].backupFile));

    // Verify server preserved unrevealed secret truth & deception despite offline client sending masked snapshot!
    const gmCheck = await jsonReq(baseUrl, `/api/rooms/${code}?view=gm_secrets`, { headers: { 'x-player-token': token } });
    assert.equal(gmCheck.data.state.party[0].hiddenSecrets[0].truth, '真身是秘会联络员');
    assert.equal(gmCheck.data.state.party[0].deception.active, true);
    assert.ok(gmCheck.data.state.party[0].items.includes('密室铜钥匙'));

    // Scene Rollback -> restores s1 (`雨夜车站`)!
    const rbRes = await jsonReq(baseUrl, `/api/rooms/${code}/scene-manage`, {
      method: 'POST',
      headers: { 'x-player-token': token },
      body: { action: 'rollback-scene' },
    });
    assert.equal(rbRes.status, 200);
    assert.equal(rbRes.data.restoredSceneTitle, '雨夜车站');
    assert.equal(rbRes.data.state.scene.title, '雨夜车站');

    // Delete clue & log entry
    const delClue = await jsonReq(baseUrl, `/api/rooms/${code}/scene-manage`, {
      method: 'POST',
      headers: { 'x-player-token': token },
      body: { action: 'delete-clue', id: 'clue-1' },
    });
    assert.equal(delClue.status, 200);
    assert.equal(delClue.data.state.clues.length, 0);

    // Duration Mode hot-switch (`short-sprint` -> `advance-stage` -> Scoreboard)
    const durRes = await jsonReq(baseUrl, `/api/rooms/${code}/player-action`, {
      method: 'POST',
      headers: { 'x-player-token': token },
      body: { action: 'duration-update', mode: 'short-sprint', targetNodes: 2 },
    });
    assert.equal(durRes.status, 200);
    assert.equal(durRes.data.state.directorConfig.duration.mode, 'short-sprint');

    const sbRes = await jsonReq(baseUrl, `/api/rooms/${code}/scoreboard`, {
      method: 'POST',
      headers: { 'x-player-token': token },
      body: { persist: true },
    });
    assert.equal(sbRes.status, 200);
    assert.ok(sbRes.data.scoreboard.rankings.length >= 1);
    assert.equal(sbRes.data.scoreboard.rankings[0].rank, 1);

    // Restore pre-resync backup via `/backups/restore`
    const restRes = await jsonReq(baseUrl, `/api/rooms/${code}/backups/restore`, {
      method: 'POST',
      headers: { 'x-player-token': token },
      body: { fileName: hsB.data.results[0].backupFile },
    });
    assert.equal(restRes.status, 200);
    assert.equal(restRes.data.restoredFrom, hsB.data.results[0].backupFile);
  } finally {
    await srv.close();
    cleanupDir(dataDir);
  }
});

/* -------------------------------------------------------------------------- */
/* 10. Per-Character Gated Shops, Trust/Deception/Verify, Traits & Modules    */
/* -------------------------------------------------------------------------- */

test('Per-character gated shops (cooldown + card-charge), trust-gated deception verify, 4,010 traits (生死相依), 12 board modules, werewolf & poker duel', async () => {
  const dataDir = makeTempDir();
  const srv = createTrpgServer({ port: 0, host: '127.0.0.1', dataDir, disableDshDiscovery: true });
  const { port } = await srv.start();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Search 4,010+ traits catalog & find `生死相依`
    const traitsRes = await jsonReq(baseUrl, '/api/traits?q=%E7%94%9F%E6%AD%BB%E7%9B%B8%E4%BE%9D');
    assert.equal(traitsRes.status, 200);
    assert.ok(traitsRes.data.totalCount >= 3990);
    assert.ok(traitsRes.data.items.some((t) => t.id === 'life-and-death-bond'));

    // 2. Create #22 Werewolf campaign room (has `werewolfExile: true`, low trust suspects & deception!)
    const wwRoom = await jsonReq(baseUrl, '/api/rooms', {
      method: 'POST',
      body: { presetId: 'blood-moon-werewolf', nickname: '侦探房主', clientId: 'ww-host' },
    });
    assert.equal(wwRoom.status, 201);
    const code = wwRoom.data.roomCode;
    const token = wwRoom.data.playerToken;
    assert.equal(wwRoom.data.state.directorConfig.boardGameModules.werewolfExile.enabled, true);

    // 3. Per-character personal shops (Director Mode sees all shops; Play Mode strictly isolates to viewer's own shop!)
    const firstPartyId = wwRoom.data.state.party[0].id;
    assert.ok(wwRoom.data.state.characterShops.pc);
    assert.equal(wwRoom.data.state.characterShops[firstPartyId], undefined);
    const dirShopCheck = await jsonReq(baseUrl, `/api/rooms/${code}?view=director`, {
      headers: { 'x-player-token': token, 'x-director-pin': 'trpg2026' },
    });
    assert.ok(dirShopCheck.data.state.characterShops[firstPartyId]);

    // First normal gold refresh succeeds and enters cooldownTurns (4); immediate 2nd spam-refresh is blocked!
    const firstRef = await jsonReq(baseUrl, `/api/rooms/${code}/player-action`, {
      method: 'POST',
      headers: { 'x-player-token': token },
      body: { action: 'shop-refresh', actorId: 'pc', trigger: 'cooldown-gold' },
    });
    assert.equal(firstRef.status, 200);
    assert.equal(firstRef.data.state._catalogMeta.shopEligibility.pc.goldCooldownReady, false);

    const blockedRef = await jsonReq(baseUrl, `/api/rooms/${code}/player-action`, {
      method: 'POST',
      headers: { 'x-player-token': token },
      body: { action: 'shop-refresh', actorId: 'pc', trigger: 'cooldown-gold' },
    });
    assert.equal(blockedRef.status, 400);

    // Drawing a card unlocks `card-charge` free refresh!
    const drawRes = await jsonReq(baseUrl, `/api/rooms/${code}/player-action`, {
      method: 'POST',
      headers: { 'x-player-token': token },
      body: { action: 'deck-draw', deckType: 'ability', count: 1 },
    });
    assert.equal(drawRes.status, 200);
    const cardRef = await jsonReq(baseUrl, `/api/rooms/${code}/player-action`, {
      method: 'POST',
      headers: { 'x-player-token': token },
      body: { action: 'shop-refresh', actorId: 'pc', trigger: 'card-charge' },
    });
    assert.equal(cardRef.status, 200);

    // 4. Trust-gated sheet & `life-and-death-bond` bypass!
    assert.equal(wwRoom.data.state.party[0].sheetLockState.statsLocked, true);
    const bondRes = await jsonReq(baseUrl, `/api/rooms/${code}/player-action`, {
      method: 'POST',
      headers: { 'x-player-token': token },
      body: { action: 'traits-apply', actorId: firstPartyId, traitIds: ['life-and-death-bond'] },
    });
    assert.equal(bondRes.status, 200);
    assert.equal(bondRes.data.state.party[0].sheetLockState.statsLocked, false);
    assert.equal(bondRes.data.state.party[0].sheetLockState.itemsLocked, false);

    // 5. Verify deception exposure on suspect (`POST /verify-sheet`)
    const suspect = wwRoom.data.state.party[1];
    assert.ok(suspect);
    const rawRoom = srv.store.requireRoom(code);
    // Ensure high perception bonus so verify roll is deterministic (only natural 1 fails, retry if so)
    rawRoom.state.player.attributes = { ...(rawRoom.state.player.attributes || {}), 感知: 26 };
    const rawSuspect = rawRoom.state.party.find((p) => p.id === suspect.id);
    rawSuspect.deception = {
      active: true,
      deceptionDc: 8,
      hiddenItems: ['血月狼王召令银戒'],
      plantedFakeItems: ['普通银烛台'],
      exposedAspects: {},
    };
    if (!Array.isArray(rawSuspect.items)) rawSuspect.items = [];
    if (!rawSuspect.items.includes('血月狼王召令银戒')) rawSuspect.items.push('血月狼王召令银戒');

    let verifyRes = await jsonReq(baseUrl, `/api/rooms/${code}/verify-sheet`, {
      method: 'POST',
      headers: { 'x-player-token': token },
      body: { actorId: suspect.id, aspect: 'items' },
    });
    for (let attempt = 0; attempt < 3 && verifyRes.data?.verification?.verdict === 'inconclusive'; attempt++) {
      rawRoom.state.director = rawRoom.state.director || {};
      rawRoom.state.director.fateRerolls = { current: 3, max: 3 };
      verifyRes = await jsonReq(baseUrl, `/api/rooms/${code}/verify-sheet`, {
        method: 'POST',
        headers: { 'x-player-token': token },
        body: { actorId: suspect.id, aspect: 'items', spendFateToken: true },
      });
    }
    assert.equal(verifyRes.status, 200);
    assert.equal(verifyRes.data.verification.verdict, 'deception_exposed');

    // 6. Squad split, board-game module hot-toggle, Werewolf role assign & Poker-Hand Duel check!
    const splitRes = await jsonReq(baseUrl, `/api/rooms/${code}/player-action`, {
      method: 'POST',
      headers: { 'x-player-token': token },
      body: {
        action: 'squad-split',
        subAction: 'split',
        reason: '古堡铁栅突然落下',
        groups: [
          { id: 'g1', name: '大厅组', location: '古堡大厅', alignment: 'ally', memberIds: ['pc', firstPartyId], isPlayerGroup: true },
          { id: 'g2', name: '地窖组', location: '酒窖密道', alignment: 'rival', memberIds: [suspect.id], isPlayerGroup: false },
        ],
      },
    });
    assert.equal(splitRes.status, 200);
    assert.equal(splitRes.data.state.squadTopology.mode, 'split-squads');

    const toggleOff = await jsonReq(baseUrl, `/api/rooms/${code}/player-action`, {
      method: 'POST',
      headers: { 'x-player-token': token },
      body: { action: 'board-module-toggle', moduleId: 'werewolfExile', enabled: false },
    });
    assert.equal(toggleOff.status, 200);
    assert.equal(toggleOff.data.state.directorConfig.boardGameModules.werewolfExile.enabled, false);

    const assignRoles = await jsonReq(baseUrl, `/api/rooms/${code}/player-action`, {
      method: 'POST',
      headers: { 'x-player-token': token },
      body: { action: 'social-assign', roleMap: 'auto' },
    });
    assert.equal(assignRoles.status, 200);

    const pokerDuel = await jsonReq(baseUrl, `/api/rooms/${code}/roll`, {
      method: 'POST',
      headers: { 'x-player-token': token },
      body: { checkMethod: 'poker_duel', checkPhase: 'mid_exchange', handSize: 5, label: '血月赌局比牌' },
    });
    assert.equal(pokerDuel.status, 200);
    assert.equal(pokerDuel.data.roll.checkMethod, 'poker_duel');
    assert.equal(pokerDuel.data.roll.pokerDuel.playerHand.length, 5);
    assert.equal(pokerDuel.data.roll.pokerDuel.opponentHand.length, 5);
  } finally {
    await srv.close();
    cleanupDir(dataDir);
  }
});

/* -------------------------------------------------------------------------- */
/* 11. v2.2.0 Text World Atlas, Dungeon Invite, Multi-POV & Campaign Rename   */
/* -------------------------------------------------------------------------- */

test('v2.2.0 Text World Atlas (fog-open-world & multi-realm), dungeon invitation check, multi-POV offscreenNarratives, and 1-click room rename', async () => {
  const dataDir = makeTempDir();
  const srv = createTrpgServer({ port: 0, host: '127.0.0.1', dataDir, disableDshDiscovery: true });
  const { port } = await srv.start();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Launch #1 Flagship (`yunjin-wenjian`) -> verify 14+ location fog-open-world atlas
    const created = await jsonReq(baseUrl, '/api/rooms', {
      method: 'POST',
      body: { presetId: 'yunjin-wenjian', nickname: '沈行舟玩家', clientId: 'map-host-1' },
    });
    assert.equal(created.status, 201);
    const code = created.data.roomCode;
    const token = created.data.playerToken;
    const origCampId = created.data.state.campaign.id;

    // Verify #93 canon polish on #1 flagship: `太初剑意 · 逆转空页` (no `没写完的灵根`) + `剑谱页数` 0/10
    const pc = created.data.state.player;
    assert.ok(Array.isArray(pc.abilities) && pc.abilities.some((a) => /太初剑意/.test(a.name)));
    assert.ok(!pc.abilities.some((a) => /没写完的灵根/.test(a.name)));
    assert.equal(Array.isArray(pc.pages) ? pc.pages.length : 0, 10);
    const pageStat = (pc.customStats || []).find((s) => s && s.label === '剑谱页数');
    assert.ok(pageStat && pageStat.value === 0 && pageStat.max === 10);

    const mapGet = await jsonReq(baseUrl, `/api/rooms/${code}/map`, { headers: { 'x-player-token': token } });
    assert.equal(mapGet.status, 200);
    assert.equal(mapGet.data.mapOverview.mapTopology, 'fog-open-world');
    assert.ok(mapGet.data.mapOverview.explorationStats.totalCount >= 14);
    assert.ok(mapGet.data.mapOverview.unlockedLocations.length >= 4);

    // 2. Explore current location & unlock a rumored location
    const exploreRes = await jsonReq(baseUrl, `/api/rooms/${code}/map`, {
      method: 'POST',
      headers: { 'x-player-token': token },
      body: { subAction: 'explore' },
    });
    assert.equal(exploreRes.status, 200);

    const rumoredLoc = exploreRes.data.mapOverview.rumoredLocations[0];
    if (rumoredLoc) {
      const unlockRes = await jsonReq(baseUrl, `/api/rooms/${code}/map`, {
        method: 'POST',
        headers: { 'x-player-token': token },
        body: { subAction: 'unlock_location', locationId: rumoredLoc.id },
      });
      assert.equal(unlockRes.status, 200);
      assert.ok(unlockRes.data.mapOverview.unlockedLocations.some((l) => l.id === rumoredLoc.id));
    }

    // 3. Perform location action & rest at home
    const curLoc = exploreRes.data.mapOverview.currentLocation;
    if (curLoc && Array.isArray(curLoc.actions) && curLoc.actions[0]) {
      const actRes = await jsonReq(baseUrl, `/api/rooms/${code}/map`, {
        method: 'POST',
        headers: { 'x-player-token': token },
        body: { subAction: 'location_action', locationId: curLoc.id, actionId: curLoc.actions[0].id },
      });
      assert.equal(actRes.status, 200);
    }

    const restRes = await jsonReq(baseUrl, `/api/rooms/${code}/map`, {
      method: 'POST',
      headers: { 'x-player-token': token },
      body: { subAction: 'rest_home' },
    });
    assert.equal(restRes.status, 200);

    // 4. Grant `life-and-death-bond` to companion #1 -> Dungeon Invite MUST auto-accept! Then enter dungeon -> Multi-POV offscreenNarratives!
    const firstCompanionId = created.data.state.party[0].id;
    await jsonReq(baseUrl, `/api/rooms/${code}/player-action`, {
      method: 'POST',
      headers: { 'x-player-token': token },
      body: { action: 'traits-apply', actorId: firstCompanionId, traitIds: ['life-and-death-bond'] },
    });

    const allLocs = mapGet.data.worldMap.locations;
    const dungeonLoc = allLocs.find((l) => l.zoneType === 'dungeon') || allLocs[allLocs.length - 1];
    await jsonReq(baseUrl, `/api/rooms/${code}/map`, {
      method: 'POST',
      headers: { 'x-player-token': token },
      body: { subAction: 'unlock_location', locationId: dungeonLoc.id },
    });

    const invRes = await jsonReq(baseUrl, `/api/rooms/${code}/map`, {
      method: 'POST',
      headers: { 'x-player-token': token },
      body: { subAction: 'invite_dungeon', targetActorId: firstCompanionId, destinationId: dungeonLoc.id, approach: 'affinity' },
    });
    assert.equal(invRes.status, 200);
    assert.equal(invRes.data.result.accepted, true);
    assert.equal(invRes.data.result.autoAccepted, true);

    const enterRes = await jsonReq(baseUrl, `/api/rooms/${code}/map`, {
      method: 'POST',
      headers: { 'x-player-token': token },
      body: { subAction: 'enter_dungeon', destinationId: dungeonLoc.id },
    });
    assert.equal(enterRes.status, 200);
    assert.equal(enterRes.data.mapOverview.currentLocationId, dungeonLoc.id);
    assert.ok(Array.isArray(enterRes.data.state.scene.offscreenNarratives));

    // 5. Verify `multi-realm` topology on `infinite-station`
    const infRoom = await jsonReq(baseUrl, '/api/rooms', {
      method: 'POST',
      body: { presetId: 'infinite-station', nickname: '轮回者', clientId: 'inf-host' },
    });
    assert.equal(infRoom.status, 201);
    assert.equal(infRoom.data.state._catalogMeta.worldMapOverview.mapTopology, 'multi-realm');
    assert.ok(infRoom.data.state._catalogMeta.worldMapOverview.realms.length >= 2);

    // 6. 1-Click Campaign / Room Rename (`POST /api/rooms/:code/rename`) keeps immutable `campaign.id`
    const renameRes = await jsonReq(baseUrl, `/api/rooms/${code}/rename`, {
      method: 'POST',
      headers: { 'x-player-token': token },
      body: { title: '空白剑谱与云津恋爱物语', episode: '第二卷 · 灵鉴塔复测' },
    });
    assert.equal(renameRes.status, 200);
    assert.equal(renameRes.data.title, '空白剑谱与云津恋爱物语');
    assert.equal(renameRes.data.campaignId, origCampId);
    assert.equal(renameRes.data.room.title, '空白剑谱与云津恋爱物语');
    assert.equal(renameRes.data.state.campaign.episode, '第二卷 · 灵鉴塔复测');
  } finally {
    await srv.close();
    cleanupDir(dataDir);
  }
});

/* -------------------------------------------------------------------------- */
/* 12. v2.3.0 Perspective Isolation, Director PIN, NPC Board, Trait Drafts,   */
/*     Conservative AI Autopilot, Away Digest & SOLO-Only Handshake           */
/* -------------------------------------------------------------------------- */

test('v2.3.0 enforces Director PIN vs Play Mode isolation, Perceived Ledger, Living World NPCs, Mid-Game 3-Choice Trait Drafts, Autopilot Away Digest, and SOLO-only sync', async () => {
  const dataDir = makeTempDir();
  const srv = createTrpgServer({ port: 0, host: '127.0.0.1', dataDir, disableDshDiscovery: true });
  const { port } = await srv.start();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const created = await jsonReq(baseUrl, '/api/rooms', {
      method: 'POST',
      body: { presetId: 'yunjin-wenjian', nickname: '主机玩家', clientId: 'host-v23', gmMode: 'host-dsh' },
    });
    assert.equal(created.status, 201);
    const code = created.data.roomCode;
    const hostToken = created.data.playerToken;
    const firstAllyId = created.data.state.party[0].id;

    // 1. Strict Play Mode Isolation: only viewer's own shop (`pc`), others' traits stripped, zero raw `trueAttributes` on NPCs
    const playView = await jsonReq(baseUrl, `/api/rooms/${code}`, { headers: { 'x-player-token': hostToken } });
    assert.equal(playView.status, 200);
    assert.equal(playView.data.viewMode, 'player');
    assert.deepEqual(Object.keys(playView.data.state.characterShops), ['pc']);
    assert.ok(playView.data.state.npcs.length >= 6);
    assert.equal(playView.data.state.npcs[0].trueAttributes, undefined);

    // Grant a hidden trait to companion -> Play Mode hides it, Director Mode with PIN (`trpg2026`) reveals it!
    await jsonReq(baseUrl, `/api/rooms/${code}/player-action`, {
      method: 'POST',
      headers: { 'x-player-token': hostToken, 'x-view-mode': 'director', 'x-director-pin': 'trpg2026' },
      body: { action: 'traits-apply', actorId: firstAllyId, traitIds: ['smiling-backstabber'] },
    });

    const playAfterTrait = await jsonReq(baseUrl, `/api/rooms/${code}`, { headers: { 'x-player-token': hostToken } });
    assert.equal((playAfterTrait.data.state.party[0].traits || []).length, 0);

    const badPin = await jsonReq(baseUrl, `/api/rooms/${code}/director-auth`, {
      method: 'POST',
      body: { action: 'verify', pin: 'wrong-pin' },
    });
    assert.equal(badPin.status, 403);

    const goodPin = await jsonReq(baseUrl, `/api/rooms/${code}/director-auth`, {
      method: 'POST',
      body: { action: 'verify', password: 'trpg2026' },
    });
    assert.equal(goodPin.status, 200);
    assert.equal(goodPin.data.viewMode, 'director');
    assert.ok(Object.keys(goodPin.data.state.characterShops).length >= 4);
    assert.ok((goodPin.data.state.party[0].traits || []).some((t) => t.id === 'smiling-backstabber'));

    // Change Director PIN -> old PIN fails, new PIN succeeds, restore default PIN for rest of test
    const chPin = await jsonReq(baseUrl, `/api/rooms/${code}/director-auth`, {
      method: 'POST',
      body: { action: 'set-pin', currentPin: 'trpg2026', newPin: 'gm9988' },
    });
    assert.equal(chPin.status, 200);
    const oldRejected = await jsonReq(baseUrl, `/api/rooms/${code}/director-auth`, {
      method: 'POST',
      body: { action: 'verify', pin: 'trpg2026' },
    });
    assert.equal(oldRejected.status, 403);
    const newAccepted = await jsonReq(baseUrl, `/api/rooms/${code}/director-auth`, {
      method: 'POST',
      body: { action: 'verify', pin: 'gm9988' },
    });
    assert.equal(newAccepted.status, 200);
    await jsonReq(baseUrl, `/api/rooms/${code}/director-auth`, {
      method: 'POST',
      body: { action: 'set-pin', currentPin: 'gm9988', newPin: 'trpg2026' },
    });

    // 2. Perceived Sheet Ledger (`POST /perceived`)
    const percRes = await jsonReq(baseUrl, `/api/rooms/${code}/perceived`, {
      method: 'POST',
      headers: { 'x-player-token': hostToken, 'x-director-pin': 'trpg2026' },
      body: {
        viewerId: 'pc',
        targetActorId: firstAllyId,
        knownRole: '自称路过的剑道社长',
        items: ['木剑（自述）'],
        note: '她笑说自己只是普通大三学生',
      },
    });
    assert.equal(percRes.status, 200);

    // 3. Living World NPC Board (`GET/POST /npcs`) — non-main-plot side-quest & chat
    const npcGet = await jsonReq(baseUrl, `/api/rooms/${code}/npcs`, { headers: { 'x-player-token': hostToken } });
    assert.equal(npcGet.status, 200);
    const firstNpc = npcGet.data.npcs[0];
    assert.ok(firstNpc && firstNpc.id);

    const npcChat = await jsonReq(baseUrl, `/api/rooms/${code}/npcs`, {
      method: 'POST',
      headers: { 'x-player-token': hostToken },
      body: { npcId: firstNpc.id, actionType: 'chat' },
    });
    assert.equal(npcChat.status, 200);
    assert.equal(npcChat.data.result.advancesMainPlot, false);

    // 4. Mid-Game 3-Choice Trait Awakening Draft (`draw` -> `reroll` -> `claim`)
    const drawDraft = await jsonReq(baseUrl, `/api/rooms/${code}/trait-draft`, {
      method: 'POST',
      headers: { 'x-player-token': hostToken },
      body: { action: 'draw', triggerReason: '突破第一卷考验' },
    });
    assert.equal(drawDraft.status, 200);
    const draftObj = drawDraft.data.state._catalogMeta.pendingTraitDraft;
    assert.ok(draftObj && draftObj.choices.length === 3);

    const rerollDraft = await jsonReq(baseUrl, `/api/rooms/${code}/trait-draft`, {
      method: 'POST',
      headers: { 'x-player-token': hostToken },
      body: { action: 'reroll' },
    });
    assert.equal(rerollDraft.status, 200);
    const nextChoices = rerollDraft.data.state._catalogMeta.pendingTraitDraft.choices;
    assert.equal(nextChoices.length, 3);

    const claimDraft = await jsonReq(baseUrl, `/api/rooms/${code}/trait-draft`, {
      method: 'POST',
      headers: { 'x-player-token': hostToken },
      body: { action: 'claim', traitId: nextChoices[0].id },
    });
    assert.equal(claimDraft.status, 200);
    assert.equal(claimDraft.data.state._catalogMeta.pendingTraitDraft, null);
    assert.ok((claimDraft.data.state.player.traits || []).some((t) => t.id === nextChoices[0].id));

    // 5. Multiplayer Companion Takeover -> Leave (Conservative AI Autopilot) -> Round Progress -> Rejoin Away Digest!
    const p2Join = await jsonReq(baseUrl, `/api/rooms/${code}/join`, {
      method: 'POST',
      body: { nickname: '队友阿岚', clientId: 'p2-v23' },
    });
    const p2Token = p2Join.data.playerToken;
    await jsonReq(baseUrl, `/api/rooms/${code}/claim`, {
      method: 'POST',
      headers: { 'x-player-token': p2Token },
      body: { actorId: firstAllyId },
    });

    // P2 leaves temporarily (markOfflineOnly) -> Conservative AI Autopilot activates!
    await jsonReq(baseUrl, `/api/rooms/${code}/leave`, {
      method: 'POST',
      headers: { 'x-player-token': p2Token },
      body: { markOfflineOnly: true },
    });

    // Host submits & dispatches round while P2 is away -> autopilot acts safely & records Away Digest!
    const curSnap = await jsonReq(baseUrl, `/api/rooms/${code}`, { headers: { 'x-player-token': hostToken } });
    const hostSub = await jsonReq(baseUrl, `/api/rooms/${code}/submit`, {
      method: 'POST',
      headers: { 'x-player-token': hostToken },
      body: { revision: curSnap.data.state.revision, custom: '我先稳步探查前方走廊' },
    });
    assert.equal(hostSub.status, 200);
    assert.equal(hostSub.data.dispatched, true);
    assert.ok(hostSub.data.turnBatch.submissions.some((s) => s.autopilot === true && s.actorId === firstAllyId));

    // P2 rejoins -> receives Away Digest & autopilot disables!
    const p2Rejoin = await jsonReq(baseUrl, `/api/rooms/${code}/join`, {
      method: 'POST',
      body: { nickname: '队友阿岚', clientId: 'p2-v23', playerToken: p2Token },
    });
    assert.equal(p2Rejoin.status, 200);
    assert.ok(p2Rejoin.data.awayDigest && p2Rejoin.data.awayDigest.entries.length >= 1);

    // 6. SOLO-only `/api/sync/handshake`: multiplayer room MUST be skipped without overwriting!
    const mpSync = await jsonReq(baseUrl, '/api/sync/handshake', {
      method: 'POST',
      body: {
        clientId: 'host-v23',
        nickname: '主机玩家',
        mode: 'multiplayer',
        campaigns: [{ campaignId: 'yunjin-wenjian', roomCode: code, revision: 99, localOfflineDirty: true, state: curSnap.data.state }],
      },
    });
    assert.equal(mpSync.status, 200);
    assert.equal(mpSync.data.results[0].action, 'skipped_multiplayer_session');
  } finally {
    await srv.close();
    cleanupDir(dataDir);
  }
});

/* -------------------------------------------------------------------------- */
/* 13. v2.3.0 One-Click GitHub Online Self-Updater (`GET/POST /api/update/*`) */
/* -------------------------------------------------------------------------- */

test('v2.3.0 Server Online Self-Updater checks mock GitHub Release, validates auth, verifies tar.gz syntax, backs up code, and overlays excluding data/', async () => {
  const dataDir = makeTempDir();
  const fakeServerDir = makeTempDir();

  // Seed fake existing server directory + precious `data/keep.json` that MUST survive overlay!
  fs.writeFileSync(path.join(fakeServerDir, 'index.js'), 'export const VERSION = "2.3.0";\n', 'utf8');
  fs.mkdirSync(path.join(fakeServerDir, 'data'), { recursive: true });
  fs.writeFileSync(path.join(fakeServerDir, 'data', 'keep.json'), '{"precious":true}\n', 'utf8');

  const releaseTarGz = createTarGzBuffer([
    { path: 'Zekon-Xu-dsh-trpg-desk-abc123/server/index.js', content: 'export const VERSION = "2.4.0";\n' },
    { path: 'Zekon-Xu-dsh-trpg-desk-abc123/server/marker.txt', content: 'upgraded-to-2.4.0\n' },
    { path: 'Zekon-Xu-dsh-trpg-desk-abc123/server/data/keep.json', content: '{"should_never_overwrite":true}\n' },
  ]);

  const mockGithub = http.createServer((req, res) => {
    if (req.url === '/repos/Zekon-Xu/dsh-trpg-desk/releases/latest') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({
        tag_name: 'v2.4.0',
        name: 'v2.4.0 Release',
        body: 'Test release notes for 2.4.0',
        html_url: 'https://github.com/Zekon-Xu/dsh-trpg-desk/releases/tag/v2.4.0',
        tarball_url: `http://127.0.0.1:${mockGithub.address().port}/download/v2.4.0.tar.gz`,
        assets: [],
      }));
      return;
    }
    if (req.url === '/download/v2.4.0.tar.gz') {
      res.writeHead(200, { 'Content-Type': 'application/gzip' });
      res.end(releaseTarGz);
      return;
    }
    res.writeHead(404);
    res.end();
  });

  await new Promise((resolve) => mockGithub.listen(0, '127.0.0.1', resolve));
  const ghPort = mockGithub.address().port;

  const srv = createTrpgServer({
    port: 0,
    host: '127.0.0.1',
    dataDir,
    adminPin: 'ops-secret-230',
    disableDshDiscovery: true,
    updateApiBase: `http://127.0.0.1:${ghPort}`,
    updateServerDir: fakeServerDir,
    dryRunRestart: true,
  });
  const { port } = await srv.start();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Check update
    const chk = await jsonReq(baseUrl, '/api/update/check');
    assert.equal(chk.status, 200);
    assert.equal(chk.data.currentVersion, '2.3.2');
    assert.equal(chk.data.latestVersion, '2.4.0');
    assert.equal(chk.data.updateAvailable, true);

    // 2. Unauthorized apply MUST be rejected (403)
    const denied = await jsonReq(baseUrl, '/api/update/apply', { method: 'POST', body: {} });
    assert.equal(denied.status, 403);

    // 3. Authorized apply (using Director PIN `trpg2026` or Admin PIN) backs up & overlays strictly excluding `data/`!
    const applied = await jsonReq(baseUrl, '/api/update/apply', {
      method: 'POST',
      headers: { 'x-director-pin': 'trpg2026' },
      body: { dryRunRestart: true },
    });
    assert.equal(applied.status, 200);
    assert.equal(applied.data.ok, true);
    assert.equal(applied.data.upgradedTo, '2.4.0');
    assert.equal(applied.data.restarting, true);
    assert.ok(fs.existsSync(path.join(applied.data.backupDir, 'index.js')));
    assert.match(fs.readFileSync(path.join(fakeServerDir, 'index.js'), 'utf8'), /2\.4\.0/);
    assert.equal(fs.readFileSync(path.join(fakeServerDir, 'marker.txt'), 'utf8').trim(), 'upgraded-to-2.4.0');
    // Crucial: `data/keep.json` MUST remain completely untouched!
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(fakeServerDir, 'data', 'keep.json'), 'utf8')), { precious: true });
  } finally {
    await srv.close();
    await new Promise((resolve) => mockGithub.close(resolve));
    cleanupDir(dataDir);
    cleanupDir(fakeServerDir);
  }
});

/* -------------------------------------------------------------------------- */
/* 14. v2.3.0 Multi-Slot Cloud Save Vault & Parallel-Timeline Branching       */
/* -------------------------------------------------------------------------- */

test('v2.3.0 Cloud Save Vault auto-copies on solo sync, downloads full save, creates parallel-timeline branches with parentSlotId, backs up on overwrite, and loads into live room', async () => {
  const dataDir = makeTempDir();
  const srv = createTrpgServer({ port: 0, host: '127.0.0.1', dataDir, disableDshDiscovery: true });
  const { port } = await srv.start();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Solo `/api/sync/handshake` automatically copies full snapshot into `/api/vault` (`auto-sync`)!
    const mainState = {
      schemaVersion: 2,
      revision: 134,
      campaign: { id: 'yunjin-wenjian', title: '开局超豪华 S 级天赋，但怎么我剑谱是空白的？', episode: '第一卷' },
      scene: { id: 'lost-warehouse', act: '第一卷', title: '失物仓库 · 檐下', choices: ['握住听雨剑', '先听周伯说完'] },
      player: { id: 'pc', name: '沈行舟', hp: 14, maxHp: 14 },
      party: [],
    };
    const hs = await jsonReq(baseUrl, '/api/sync/handshake', {
      method: 'POST',
      body: {
        clientId: 'laptop-solo-1',
        nickname: '沈行舟',
        deviceKind: 'dsh-plugin',
        campaigns: [{ campaignId: 'yunjin-wenjian', revision: 134, localOfflineDirty: false, state: mainState }],
      },
    });
    assert.equal(hs.status, 200);
    const autoSlotId = hs.data.results[0].vaultSlotId;
    assert.ok(autoSlotId);

    // 2. List vault & download full save slot
    const list1 = await jsonReq(baseUrl, '/api/vault?campaignId=yunjin-wenjian');
    assert.equal(list1.status, 200);
    assert.equal(list1.data.slots.length, 1);
    assert.equal(list1.data.slots[0].slotKind, 'auto-sync');

    const downloaded = await jsonReq(baseUrl, `/api/vault/${autoSlotId}`);
    assert.equal(downloaded.status, 200);
    assert.equal(downloaded.data.state.scene.title, '失物仓库 · 檐下');
    assert.equal(downloaded.data.state.revision, 134);

    // 3. Play offline from that checkpoint and upload as a NEW Parallel Timeline Branch (`parentSlotId`)!
    const branchState = structuredClone(downloaded.data.state);
    branchState.revision = 139;
    branchState.scene.title = '旧钟楼 · 平行线密会';
    const brSave = await jsonReq(baseUrl, '/api/vault/save', {
      method: 'POST',
      body: {
        mode: 'branch',
        campaignId: 'yunjin-wenjian',
        parentSlotId: autoSlotId,
        branchName: '苏青梧钟楼支线',
        label: '🌿 平行时空 · 苏青梧钟楼支线',
        sourceDevice: 'android-apk',
        state: branchState,
      },
    });
    assert.equal(brSave.status, 201);
    assert.equal(brSave.data.slot.slotKind, 'parallel-branch');
    assert.equal(brSave.data.slot.parentSlotId, autoSlotId);
    const branchSlotId = brSave.data.slot.slotId;

    // Verify BOTH main timeline AND parallel branch coexist cleanly!
    const list2 = await jsonReq(baseUrl, '/api/vault?campaignId=yunjin-wenjian');
    assert.equal(list2.data.slots.length, 2);
    assert.ok(list2.data.slots.some((s) => s.slotId === autoSlotId && s.sceneTitle === '失物仓库 · 檐下'));
    assert.ok(list2.data.slots.some((s) => s.slotId === branchSlotId && s.parentSlotId === autoSlotId));

    // 4. Overwrite mode MUST back up existing slot as `pre-overwrite-backup` first!
    const updatedBranch = structuredClone(branchState);
    updatedBranch.revision = 140;
    const ovSave = await jsonReq(baseUrl, '/api/vault/save', {
      method: 'POST',
      body: { mode: 'overwrite', targetSlotId: branchSlotId, state: updatedBranch, label: '🌿 平行时空 · 更新版' },
    });
    assert.equal(ovSave.status, 201);
    assert.ok(ovSave.data.backupSlot && ovSave.data.backupSlot.slotKind === 'pre-overwrite-backup');

    // 5. Load parallel branch directly into a live playable room on the server!
    const loadedRoom = await jsonReq(baseUrl, `/api/vault/${branchSlotId}/load-room`, {
      method: 'POST',
      body: { nickname: '平行旅人', clientId: 'web-branch-1' },
    });
    assert.equal(loadedRoom.status, 201);
    assert.match(loadedRoom.data.roomCode, /^[A-Z0-9]{6}$/);
    assert.equal(loadedRoom.data.state.scene.title, '旧钟楼 · 平行线密会');

    // 6. Delete unwanted slot cleanly
    const delRes = await jsonReq(baseUrl, `/api/vault/${ovSave.data.backupSlot.slotId}`, { method: 'DELETE' });
    assert.equal(delRes.status, 200);
    assert.equal(delRes.data.deletedSlotId, ovSave.data.backupSlot.slotId);
  } finally {
    await srv.close();
    cleanupDir(dataDir);
  }
});

/* -------------------------------------------------------------------------- */
/* 15. v2.3.1 Unified Config Import/Export (`dsh-trpg-config-v1`)             */
/* -------------------------------------------------------------------------- */

test('v2.3.1 supports one-click dsh-trpg-config-v1 import/export, flat JSON import, and raw YAML import with masked public config', async () => {
  const dataDir = makeTempDir();
  const srv = createTrpgServer({ port: 0, host: '127.0.0.1', dataDir, disableDshDiscovery: true });
  const { port } = await srv.start();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const v1Payload = {
      format: 'dsh-trpg-config-v1',
      exportedAt: '2026-12-30T00:00:00Z',
      llm: {
        providerPreset: 'custom',
        dshProviderId: 'customgw',
        providerName: 'Example Gateway',
        baseURL: 'https://example.invalid/v1',
        apiKey: 'sk-portable-v1-secret-9001',
        model: 'deepseek-v4.1-flash-1214',
        models: [
          { id: 'deepseek-v4.1-flash-1214', name: 'DeepSeek-V4.1-Flash-1214', supportsThinking: true },
          { id: 'kimi-k2.7-code', name: 'Kimi-K2.7-Code' },
        ],
        thinkingMode: 'off',
        thinkingFormat: 'deepseek',
        savedKeysByPreset: {
          deepseek: 'sk-official-deepseek-8002',
          'dsh:customgw': 'sk-portable-v1-secret-9001',
        },
      },
      server: {
        lanUrl: 'http://192.0.2.10:19680',
        publicUrl: 'http://203.0.113.10/trpg-hub',
        activeUrl: 'http://192.0.2.10:19680',
      },
    };

    const impRes = await jsonReq(baseUrl, '/api/llm-config/import', {
      method: 'POST',
      body: { rawText: JSON.stringify(v1Payload) },
    });
    assert.equal(impRes.status, 200);
    assert.equal(impRes.data.config.providerPreset, 'custom');
    assert.equal(impRes.data.config.dshProviderId, 'customgw');
    assert.equal(impRes.data.config.model, 'deepseek-v4.1-flash-1214');
    assert.equal(impRes.data.config.apiKeyMasked, 'sk-****9001');
    assert.equal(impRes.data.config.apiKey, undefined);
    assert.ok(impRes.data.config.savedPresetsWithKey.includes('deepseek'));
    assert.ok(impRes.data.discoveredProviders.some((p) => p.id === 'customgw' && p.models.length === 2));

    // Export back in unified `dsh-trpg-config-v1` format
    const expRes = await jsonReq(baseUrl, '/api/llm-config/export');
    assert.equal(expRes.status, 200);
    assert.equal(expRes.data.format, 'dsh-trpg-config-v1');
    assert.equal(expRes.data.llm.apiKey, 'sk-portable-v1-secret-9001');
    assert.equal(expRes.data.llm.savedKeysByPreset.deepseek, 'sk-official-deepseek-8002');
    assert.equal(expRes.data.llm.models.length, 2);

    // Redacted export masks keys cleanly
    const redRes = await jsonReq(baseUrl, '/api/llm-config/export?redactKeys=1');
    assert.equal(redRes.status, 200);
    assert.equal(redRes.data.llm.apiKey, 'sk-****9001');

    // Flat JSON import compatibility
    const flatRes = await jsonReq(baseUrl, '/api/llm-config/import', {
      method: 'POST',
      body: { baseURL: 'https://api.deepseek.com/v1', apiKey: 'sk-flat-test-5555', model: 'deepseek-chat' },
    });
    assert.equal(flatRes.status, 200);
    assert.equal(flatRes.data.config.model, 'deepseek-chat');
    assert.equal(flatRes.data.config.apiKeyMasked, 'sk-****5555');
  } finally {
    await srv.close();
    cleanupDir(dataDir);
  }
});

/* -------------------------------------------------------------------------- */
/* 16. v2.3.2 Cross-Device Solo Sync + Guaranteed GM Turn & Error Unlock      */
/* -------------------------------------------------------------------------- */

test('v2.3.2 cross-device solo sync pulls to fresh Device B/C without skipped_multiplayer_session, commits prose-only LLM fallback to Turn 2, and unlocks pendingChoice on LLM error', async () => {
  const dataDir = makeTempDir();

  // Mock OpenAI-compatible LLM server with switchable behavior:
  // mode='prose-only' -> returns narrative text with 3 numbered choices (NO tool_calls!)
  // mode='error-502'  -> returns HTTP 502 error (simulating expired API key / gateway failure)
  let mockMode = 'prose-only';
  const mockLlm = http.createServer((req, res) => {
    if (req.url && req.url.endsWith('/chat/completions') && req.method === 'POST') {
      let raw = '';
      req.on('data', (chunk) => { raw += chunk; });
      req.on('end', () => {
        if (mockMode === 'error-502') {
          res.writeHead(502, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: { message: '模拟网关密钥到期错误 (HTTP 502)' } }));
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          id: 'chatcmpl-prose-fallback',
          model: 'mock-flash',
          choices: [{
            index: 0,
            finish_reason: 'stop',
            message: {
              role: 'assistant',
              content: [
                '【GM 场面】失物仓库的雨檐下水滴连成银线，周伯将一张泛黄的旧字条推到你掌心。',
                '【苏青梧 · 眯起眼】「这字迹不是外门执事的，我们得立刻去档案室 B1-13。」',
                '1. 立刻和苏青梧一同潜入档案室 B1-13',
                '2. 先追问周伯字条背后的旧年隐情',
                '3. 悄悄把听雨剑收入袖中并留意门外脚步声',
              ].join('\n'),
            },
          }],
        }));
      });
      return;
    }
    res.writeHead(404);
    res.end();
  });

  await new Promise((resolve) => mockLlm.listen(0, '127.0.0.1', resolve));
  const llmPort = mockLlm.address().port;

  const srv = createTrpgServer({ port: 0, host: '127.0.0.1', dataDir, disableDshDiscovery: true });
  const { port } = await srv.start();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // Configure server LLM pointing at local mock server
    await jsonReq(baseUrl, '/api/llm-config', {
      method: 'POST',
      body: {
        providerPreset: 'custom',
        baseUrl: `http://127.0.0.1:${llmPort}/v1`,
        apiKey: 'sk-mock-v232-9999',
        model: 'mock-flash',
        thinkingMode: 'off',
      },
    });

    // 1. Device A creates & syncs a solo campaign (rev 3)
    const devAState = {
      schemaVersion: 2,
      revision: 3,
      campaign: {
        id: 'yunjin-wenjian',
        presetId: 'yunjin-wenjian',
        title: '开局超豪华 S 级天赋，但怎么我剑谱是空白的？',
        episode: '第一卷',
      },
      scene: {
        id: 'opening-rain',
        act: '第一卷',
        title: '新生报到 · 雨檐初遇',
        summary: '你在雨檐下拿到了一本空白剑谱。',
        choices: ['接过空白剑谱仔细端详', '向旁边的苏青梧打听情况'],
      },
      player: { id: 'pc', name: '沈行舟', hp: 14, maxHp: 14 },
      party: [],
    };

    const hsA = await jsonReq(baseUrl, '/api/sync/handshake', {
      method: 'POST',
      body: {
        clientId: 'device-a-laptop',
        nickname: '沈行舟',
        deviceKind: 'dsh-plugin',
        campaigns: [{ campaignId: 'yunjin-wenjian', presetId: 'yunjin-wenjian', revision: 3, state: devAState }],
      },
    });
    assert.equal(hsA.status, 200);
    assert.equal(hsA.data.results[0].action, 'uploaded_new');
    const soloRoomCode = hsA.data.results[0].roomCode;
    assert.equal(hsA.data.results[0].room.sessionKind, 'solo');

    // 2. Fresh Device B (DIFFERENT clientId, empty campaigns: []) pulls Device A's solo save cleanly!
    const hsB = await jsonReq(baseUrl, '/api/sync/handshake', {
      method: 'POST',
      body: {
        clientId: 'device-b-phone',
        nickname: '手机玩家',
        deviceKind: 'android-apk',
        campaigns: [],
      },
    });
    assert.equal(hsB.status, 200);
    assert.ok(Array.isArray(hsB.data.pulledCampaigns) && hsB.data.pulledCampaigns.length === 1);
    assert.equal(hsB.data.pulledCampaigns[0].action, 'pull_server');
    assert.equal(hsB.data.pulledCampaigns[0].roomCode, soloRoomCode);
    assert.equal(hsB.data.pulledCampaigns[0].revision, 3);
    assert.equal(hsB.data.results[0].action, 'pull_server');
    assert.ok(Array.isArray(hsB.data.vaultSlots) && hsB.data.vaultSlots.length >= 1);
    assert.ok(Array.isArray(hsB.data.rooms) && hsB.data.rooms.length === 1);

    // 3. Fresh Device C sending a newly-created rev=1 starter with random campaignId & matching presetId
    //    MUST pull existing solo room (NOT spawn a duplicate room and NOT return skipped_multiplayer_session!)
    const hsC = await jsonReq(baseUrl, '/api/sync/handshake', {
      method: 'POST',
      body: {
        clientId: 'device-c-tablet',
        nickname: '平板玩家',
        campaigns: [{
          campaignId: 'run-random-starter-999',
          presetId: 'yunjin-wenjian',
          revision: 1,
          localOfflineDirty: false,
          state: { revision: 1, campaign: { id: 'run-random-starter-999', presetId: 'yunjin-wenjian', title: '开局超豪华' } },
        }],
      },
    });
    assert.equal(hsC.status, 200);
    assert.equal(hsC.data.results[0].action, 'pull_server');
    assert.equal(hsC.data.results[0].roomCode, soloRoomCode);
    assert.equal(hsC.data.rooms.length, 1); // ZERO duplicate rooms spawned!

    const deviceCToken = hsC.data.results[0].playerToken;

    // 4. Click a choice when LLM returns PROSE-ONLY (no tool_calls) -> guaranteed Turn 2 commit + cleared pendingChoice!
    mockMode = 'prose-only';
    const subOk = await jsonReq(baseUrl, `/api/rooms/${soloRoomCode}/submit`, {
      method: 'POST',
      headers: { 'x-player-token': deviceCToken },
      body: {
        revision: 3,
        indexes: [0],
        texts: ['接过空白剑谱仔细端详'],
        waitForGm: true,
      },
    });
    assert.equal(subOk.status, 200);
    assert.equal(subOk.data.dispatched, true);
    assert.equal(subOk.data.gmTriggered, true);
    assert.equal(subOk.data.gmRunning, false);
    assert.equal(subOk.data.state.revision, 4);
    assert.equal(subOk.data.state.pendingChoice, undefined);
    assert.equal(subOk.data.room.lastTurnBatch, null);
    assert.equal(subOk.data.room.gmStatus, 'done');
    assert.equal(subOk.data.room.lastGmError, '');
    assert.match(subOk.data.state.scene.context, /失物仓库的雨檐下/);
    assert.equal(subOk.data.state.scene.choices.length, 3);
    assert.match(subOk.data.state.scene.choices[0], /B1-13/);

    // 5. Click a choice when LLM returns HTTP 502 error -> pendingChoice MUST unlock & room.lastGmError MUST be set!
    mockMode = 'error-502';
    const subErr = await jsonReq(baseUrl, `/api/rooms/${soloRoomCode}/submit`, {
      method: 'POST',
      headers: { 'x-player-token': deviceCToken },
      body: {
        revision: 4,
        indexes: [0],
        texts: [subOk.data.state.scene.choices[0]],
      },
    });
    assert.equal(subErr.status, 200);
    assert.equal(subErr.data.dispatched, true);
    assert.equal(subErr.data.gmTriggered, true);

    // Poll GET /api/rooms/:code until async GM run records the error and unlocks pendingChoice
    let errSnap = null;
    for (let i = 0; i < 30; i += 1) {
      await new Promise((r) => setTimeout(r, 80));
      errSnap = await jsonReq(baseUrl, `/api/rooms/${soloRoomCode}`, {
        headers: { 'x-player-token': deviceCToken },
      });
      if (errSnap.data.gmStatus === 'error') break;
    }
    assert.ok(errSnap && errSnap.status === 200);
    assert.equal(errSnap.data.gmRunning, false);
    assert.equal(errSnap.data.gmStatus, 'error');
    assert.match(errSnap.data.lastGmError, /502|密钥到期/);
    assert.equal(errSnap.data.room.lastGmError, errSnap.data.lastGmError);
    assert.equal(errSnap.data.state.pendingChoice, undefined);
    assert.equal(errSnap.data.room.lastTurnBatch, null);
  } finally {
    await srv.close();
    await new Promise((resolve) => mockLlm.close(resolve));
    cleanupDir(dataDir);
  }
});
