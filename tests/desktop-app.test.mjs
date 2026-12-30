import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  createDesktopHost,
  resolveDesktopDataDir,
  normalizeRemoteEndpoint,
  maskApiKey,
} from '../apps/desktop/local-host.mjs';
import { buildDesktopRelease } from '../apps/desktop/scripts/build-desktop.mjs';
import { compareSemver, parseSha256Sums } from '../apps/desktop/updater.mjs';
import { auditDirectory } from '../scripts/audit-clean.mjs';
import { createTrpgServer } from '../server/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

/**
 * Minimal PKZIP extractor in pure Node.js so we can extract and boot the actual
 * packaged standalone release zip across Windows, macOS, and Linux without external CLIs.
 */
function extractZipArchive(zipPath, destDir) {
  const buf = fs.readFileSync(zipPath);
  assert.equal(buf.readUInt32LE(0), 0x04034b50, 'Expected valid PKZIP local file signature');

  let eocdOffset = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i -= 1) {
    if (buf.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  assert.ok(eocdOffset >= 0, 'Expected PKZIP EOCD record');

  const totalEntries = buf.readUInt16LE(eocdOffset + 10);
  const centralDirOffset = buf.readUInt32LE(eocdOffset + 16);

  const extractedEntries = [];
  let ptr = centralDirOffset;
  for (let idx = 0; idx < totalEntries; idx += 1) {
    assert.equal(buf.readUInt32LE(ptr), 0x02014b50, 'Expected Central Directory entry signature');
    const method = buf.readUInt16LE(ptr + 10);
    const compSize = buf.readUInt32LE(ptr + 20);
    const uncompSize = buf.readUInt32LE(ptr + 24);
    const nameLen = buf.readUInt16LE(ptr + 28);
    const extraLen = buf.readUInt16LE(ptr + 30);
    const commentLen = buf.readUInt16LE(ptr + 32);
    const localHeaderOffset = buf.readUInt32LE(ptr + 42);

    const entryName = buf.subarray(ptr + 46, ptr + 46 + nameLen).toString('utf8');
    ptr += 46 + nameLen + extraLen + commentLen;

    assert.equal(buf.readUInt32LE(localHeaderOffset), 0x04034b50);
    const localNameLen = buf.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = buf.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const compData = buf.subarray(dataStart, dataStart + compSize);

    let fileData;
    if (method === 0) {
      fileData = compData;
    } else if (method === 8) {
      fileData = zlib.inflateRawSync(compData);
    } else {
      throw new Error(`Unsupported zip compression method: ${method}`);
    }
    assert.equal(fileData.length, uncompSize, `Size mismatch extracting ${entryName}`);

    const outPath = path.join(destDir, ...entryName.split('/'));
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, fileData);
    extractedEntries.push(entryName);
  }

  return extractedEntries;
}

test('Desktop data directory isolation & remote endpoint normalization', () => {
  const winDir = resolveDesktopDataDir('', 'win32', { APPDATA: 'C:\\MockAppData' });
  assert.ok(winDir.endsWith(path.join('TRPGDesk', 'data')), `Unexpected win32 dir: ${winDir}`);
  assert.ok(!winDir.toLowerCase().includes('.dsh'));

  const macDir = resolveDesktopDataDir('', 'darwin', {});
  assert.ok(macDir.includes(path.join('Library', 'Application Support', 'TRPGDesk', 'data')));
  assert.ok(!macDir.toLowerCase().includes('.dsh'));

  const linuxDir = resolveDesktopDataDir('', 'linux', { XDG_CONFIG_HOME: '/tmp/mock-xdg' });
  assert.ok(linuxDir.endsWith(path.join('trpg-desk', 'data')));
  assert.ok(!linuxDir.toLowerCase().includes('.dsh'));

  const epLan = normalizeRemoteEndpoint('192.0.2.10:19680');
  assert.ok(epLan);
  assert.equal(epLan.httpBase, 'http://192.0.2.10:19680');
  assert.equal(epLan.wsBase, 'ws://192.0.2.10:19680');

  const epJump = normalizeRemoteEndpoint('http://203.0.113.10/trpg-hub/');
  assert.ok(epJump);
  assert.equal(epJump.httpBase, 'http://203.0.113.10/trpg-hub');
  assert.equal(epJump.wsBase, 'ws://203.0.113.10/trpg-hub');
  assert.equal(epJump.basePath, '/trpg-hub');

  const epTls = normalizeRemoteEndpoint('wss://trpg.example.org/trpg-hub');
  assert.ok(epTls);
  assert.equal(epTls.httpBase, 'https://trpg.example.org/trpg-hub');
  assert.equal(epTls.wsBase, 'wss://trpg.example.org/trpg-hub');
  assert.equal(epTls.isSecure, true);

  assert.equal(normalizeRemoteEndpoint(''), null);
  assert.equal(normalizeRemoteEndpoint('javascript:alert(1)'), null);
  assert.equal(maskApiKey('sk-1234567890abcdef'), 'sk-****cdef');
});

test('build-desktop.mjs builds TRPGDesk.exe (GUI subsystem) & standalone v2.3.2 release zip cleanly', async () => {
  const results = buildDesktopRelease();
  assert.ok(results.length >= 1, 'Expected at least one built desktop target');
  const built = results[0];
  assert.ok(fs.existsSync(built.zipPath), `Expected zip archive at ${built.zipPath}`);
  assert.ok(built.zipPath.endsWith('v2.3.2.zip'), `Expected v2.3.2 zip filename, got ${built.zipPath}`);
  assert.ok(built.zipBytes > 20_000, 'Expected non-trivial release zip archive');

  // Ensure zero compiled .exe binaries leak into tracked apps/desktop/ directory
  const walkAppsDesktop = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walkAppsDesktop(full);
      } else {
        assert.ok(!entry.name.toLowerCase().endsWith('.exe'), `Unexpected .exe inside apps/desktop: ${full}`);
      }
    }
  };
  walkAppsDesktop(path.join(REPO_ROOT, 'apps', 'desktop'));

  const extractDir = fs.mkdtempSync(path.join(os.tmpdir(), 'trpg-desk-unzip-test-'));
  try {
    const entries = extractZipArchive(built.zipPath, extractDir);
    assert.ok(entries.includes('README-DESKTOP.md'));
    assert.ok(entries.includes('desktop/local-host.mjs'));
    assert.ok(entries.includes('desktop/updater.mjs'));
    assert.ok(entries.includes('desktop/desktop-shell.js'));
    assert.ok(entries.includes('desktop/desktop-shell.css'));
    assert.ok(entries.includes('engine/engine.js'));
    assert.ok(entries.includes('server/index.js'));
    assert.ok(entries.includes('server/public/index.html'));

    if (process.platform === 'win32') {
      assert.ok(entries.includes('TRPGDesk.exe'), 'Windows bundle must contain TRPGDesk.exe');
      assert.ok(entries.includes('Start-TRPGDesk.cmd'), 'Windows bundle must contain Start-TRPGDesk.cmd');
      assert.ok(entries.includes('engine/systems/world-presets.js'), 'Bundle must contain 28 world presets module');
      assert.ok(entries.includes('engine/systems/director-config.js'), 'Bundle must contain director-config.js');
      assert.ok(entries.includes('engine/systems/items-economy-skills.js'), 'Bundle must contain items-economy-skills.js');
      assert.ok(entries.includes('engine/systems/traits-werewolf.js'), 'Bundle must contain traits-werewolf.js (4,010+ traits & Werewolf engine)');
      assert.ok(entries.includes('engine/systems/world-map.js'), 'Bundle must contain world-map.js (text world atlas & multi-POV engine)');

      const extractedExe = path.join(extractDir, 'TRPGDesk.exe');
      const exeBuf = fs.readFileSync(extractedExe);
      // Verify PE header Subsystem == 2 (IMAGE_SUBSYSTEM_WINDOWS_GUI — zero console black popup!)
      assert.equal(exeBuf.toString('ascii', 0, 2), 'MZ');
      const peOffset = exeBuf.readUInt32LE(0x3c);
      assert.equal(exeBuf.toString('ascii', peOffset, peOffset + 4), 'PE\0\0');
      const subsystem = exeBuf.readUInt16LE(peOffset + 24 + 68);
      assert.equal(subsystem, 2, 'TRPGDesk.exe must use Windows GUI subsystem (/target:winexe) with no console window');

      // Execute TRPGDesk.exe --smoke-check inside the extracted standalone folder
      const smokeJsonPath = path.join(extractDir, 'smoke-result.json');
      execFileSync(extractedExe, ['--smoke-check', '--smoke-out', smokeJsonPath], {
        cwd: extractDir,
        timeout: 10000,
      });
      const smokeReport = JSON.parse(fs.readFileSync(smokeJsonPath, 'utf8'));
      assert.equal(smokeReport.ok, true);
      assert.equal(smokeReport.jobObjectValid, true, 'Win32 Job Object for zombie prevention must initialize');
      assert.ok(smokeReport.hostScript.endsWith(path.join('desktop', 'local-host.mjs')));

      // Boot the extracted standalone bundle's desktop/local-host.mjs directly to prove zero-repo self-containment!
      const bundledHostMod = await import(
        pathToFileURL(path.join(extractDir, 'desktop', 'local-host.mjs')).href
      );
      const isolatedDataDir = path.join(extractDir, 'isolated-user-data');
      const bundledHost = await bundledHostMod.createDesktopHost({
        host: '127.0.0.1',
        port: 0,
        dataDir: isolatedDataDir,
        baseDir: path.join(extractDir, 'desktop'),
        allowQuitEndpoint: false,
        allowExplorerOpen: false,
      });
      try {
        const info = await bundledHost.start();
        const presetsRes = await fetch(`http://127.0.0.1:${info.port}/api/presets`);
        assert.equal(presetsRes.status, 200);
        const presetsJson = await presetsRes.json();
        assert.equal(presetsJson.ok, true);
        assert.equal(presetsJson.presets.length, 28, 'Extracted bundle must serve all 28 built-in campaigns (#1 yunjin-wenjian + 20 worlds + #22-#28 deluxe board-game scenarios)');
        assert.equal(presetsJson.presets[0].id || presetsJson.presets[0].presetId, 'yunjin-wenjian');
        assert.ok(presetsJson.presets.some((p) => (p.id || p.presetId) === 'blood-moon-werewolf'));
        assert.ok(presetsJson.presets.some((p) => (p.id || p.presetId) === 'spire-labyrinth'));

        // Verify one-click preset instantiation & Fog-of-War masking inside extracted standalone bundle
        const spinRoomRes = await fetch(`http://127.0.0.1:${info.port}/api/rooms`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            nickname: '桌面单人玩家',
            clientId: 'desktop-local-player',
            presetId: 'yunjin-wenjian',
          }),
        });
        assert.equal(spinRoomRes.status, 201);
        const spinRoomJson = await spinRoomRes.json();
        assert.equal(spinRoomJson.ok, true);
        assert.ok(spinRoomJson.roomCode);

        const roomStateRes = await fetch(`http://127.0.0.1:${info.port}/api/rooms/${spinRoomJson.roomCode}`, {
          headers: { 'x-player-token': spinRoomJson.playerToken },
        });
        assert.equal(roomStateRes.status, 200);
        const roomStateJson = await roomStateRes.json();
        assert.equal(roomStateJson.ok, true);
        assert.ok(roomStateJson.state.worldMap && Array.isArray(roomStateJson.state.worldMap.locations) && roomStateJson.state.worldMap.locations.length >= 12, 'Instantiated campaign must include 12+ location text world atlas');
        assert.ok(Array.isArray(roomStateJson.state.npcs) && roomStateJson.state.npcs.length >= 4, 'Instantiated v2.3.0 campaign must include living world NPC board');
        assert.ok(Array.isArray(roomStateJson.state.party) && roomStateJson.state.party.length >= 3);
        // Play Mode Shop Isolation: viewer only sees their own personal shop (pc), not companions' shops
        if (roomStateJson.state.characterShops && typeof roomStateJson.state.characterShops === 'object') {
          const shopKeys = Object.keys(roomStateJson.state.characterShops);
          assert.ok(shopKeys.length <= 1, `Play mode must hide other characters' personal shops, got: ${shopKeys.join(', ')}`);
        }
        for (const member of roomStateJson.state.party) {
          for (const sec of (member.hiddenSecrets || [])) {
            assert.equal(sec.truth, undefined, 'Unrevealed Fog-of-War secret truth must stay masked in player view');
          }
        }
      } finally {
        await bundledHost.close();
      }
    }
  } finally {
    fs.rmSync(extractDir, { recursive: true, force: true });
  }
});

test('local-host.mjs serves 28 built-in campaigns, default Thinking-OFF LLM config, and full Dynamic Hybrid Online/Offline Continuity (connect upload -> disconnect local fallback -> reconnect server backup & adopt)', async () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'trpg-desk-host-test-'));
  const localDataDir = path.join(tempRoot, 'local-appdata');
  const remoteDataDir = path.join(tempRoot, 'remote-server-data');

  const desktopHost = await createDesktopHost({
    host: '127.0.0.1',
    port: 0,
    dataDir: localDataDir,
    allowQuitEndpoint: false,
    allowExplorerOpen: false,
    reconnectIntervalMs: 60000, // deterministic manual resync trigger in test
  });

  let remoteServer = createTrpgServer({
    host: '127.0.0.1',
    port: 0,
    dataDir: remoteDataDir,
  });

  try {
    const desktopInfo = await desktopHost.start();
    const remoteInfo = await remoteServer.start();
    const remotePort = remoteInfo.port;
    const base = `http://127.0.0.1:${desktopInfo.port}`;

    // 1. Verify HTML shell injection & v2.3.2 title
    const htmlResp = await fetch(`${base}/?desktop=1`);
    assert.equal(htmlResp.status, 200);
    const htmlText = await htmlResp.text();
    assert.ok(htmlText.includes('TRPG Desk Desktop · 跑团台独立桌面版 v2.3.2'));
    assert.ok(htmlText.includes('/desktop-shell.css'));
    assert.ok(htmlText.includes('/desktop-shell.js'));

    // 2. Verify /api/health & /api/desktop/status
    const healthResp = await fetch(`${base}/api/health`);
    assert.equal(healthResp.status, 200);
    const healthJson = await healthResp.json();
    assert.equal(healthJson.ok, true);

    const statusResp = await fetch(`${base}/api/desktop/status`);
    assert.equal(statusResp.status, 200);
    const statusJson = await statusResp.json();
    assert.equal(statusJson.ok, true);
    assert.equal(statusJson.version, '2.3.2');
    assert.equal(statusJson.mode, 'local');
    assert.equal(statusJson.localEngine.dataDir, localDataDir);
    assert.equal(statusJson.localEngine.llm.thinkingMode, 'off', 'Fast Thinking-OFF mode must be ON by default');
    assert.equal(statusJson.localEngine.presetCount, 28);

    // 3. Verify all 28 built-in standard campaigns (#1 yunjin-wenjian + #22-#28 deluxe board-game scenarios + duration tags)
    const presetsResp = await fetch(`${base}/api/presets`);
    assert.equal(presetsResp.status, 200);
    const presetsJson = await presetsResp.json();
    assert.equal(presetsJson.ok, true);
    assert.equal(presetsJson.presets.length, 28, 'Must serve all 28 built-in standard campaigns');
    assert.equal(presetsJson.presets[0].id || presetsJson.presets[0].presetId, 'yunjin-wenjian');
    assert.ok(presetsJson.presets.some((p) => (p.id || p.presetId) === 'blood-moon-werewolf'));
    assert.ok(presetsJson.presets.some((p) => (p.id || p.presetId) === 'clocktower-cathedral'));
    assert.ok(presetsJson.presets.some((p) => (p.id || p.presetId) === 'spire-labyrinth'));
    assert.ok(
      presetsJson.presets.every((p) => p.durationMode && p.durationLabel),
      'All 28 presets must carry durationMode and durationLabel tags',
    );

    // 4. Verify API key masking in /api/llm-config with late-2026 model ID
    const saveLlmResp = await fetch(`${base}/api/llm-config`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        providerPreset: 'deepseek',
        baseUrl: 'https://api.deepseek.com/v1',
        apiKey: 'sk-testsecretkey9876',
        model: 'deepseek-v4.1-flash-1214',
        thinkingMode: 'off',
      }),
    });
    assert.equal(saveLlmResp.status, 200);

    const getLlmResp = await fetch(`${base}/api/llm-config`);
    assert.equal(getLlmResp.status, 200);
    const getLlmRaw = await getLlmResp.text();
    assert.ok(!getLlmRaw.includes('sk-testsecretkey9876'), 'Raw API key must never be leaked in GET response');

    // 4b. Verify one-click dsh-trpg-config-v1 config import & export (/api/desktop/config/import & /export)
    const sampleConfigV1 = {
      format: 'dsh-trpg-config-v1',
      exportedAt: '2026-12-30T00:00:00Z',
      llm: {
        providerPreset: 'custom',
        baseURL: 'https://api.example.org/v1',
        apiKey: 'sk-testimportedkey4321',
        model: 'deepseek-v4.1-flash-1214',
        thinkingMode: 'off',
        thinkingFormat: 'deepseek',
      },
      server: {
        lanUrl: 'http://192.0.2.10:19680',
        publicUrl: 'http://203.0.113.10/trpg-hub',
        activeUrl: 'http://192.0.2.10:19680',
      },
    };
    const importCfgResp = await fetch(`${base}/api/desktop/config/import`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-trpg-desktop-action': 'test-config-import',
      },
      body: JSON.stringify({ rawText: JSON.stringify(sampleConfigV1), filename: 'sample-config.json' }),
    });
    assert.equal(importCfgResp.status, 200);
    const importCfgJson = await importCfgResp.json();
    assert.equal(importCfgJson.ok, true);
    assert.equal(importCfgJson.llmApplied, true);
    assert.equal(importCfgJson.llm.model, 'deepseek-v4.1-flash-1214');
    assert.ok(importCfgJson.savedTargets.includes('http://192.0.2.10:19680'));
    assert.ok(importCfgJson.savedTargets.includes('http://203.0.113.10/trpg-hub'));

    const exportCfgResp = await fetch(`${base}/api/desktop/config/export`);
    assert.equal(exportCfgResp.status, 200);
    const exportCfgJson = await exportCfgResp.json();
    assert.equal(exportCfgJson.format, 'dsh-trpg-config-v1');
    assert.equal(exportCfgJson.llm.model, 'deepseek-v4.1-flash-1214');
    assert.ok(!JSON.stringify(exportCfgJson).includes('sk-testimportedkey4321'), 'Default export must mask raw API key');

    // 5. Create BOTH a SOLO local campaign AND a 2-player MULTIPLAYER room locally to verify Solo-Only Cloud Auto-Sync!
    const localCreateResp = await fetch(`${base}/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nickname: '桌面单人玩家',
        clientId: statusJson.continuity.clientId,
        presetId: 'yunjin-wenjian',
      }),
    });
    assert.equal(localCreateResp.status, 201);
    const localCreated = await localCreateResp.json();
    const roomCode = localCreated.roomCode;
    const initialToken = localCreated.playerToken;
    const initialRev = localCreated.state.revision;

    // Create a local multiplayer room (2 members) that MUST NOT be auto-uploaded to solo cloud sync
    const mpCreateResp = await fetch(`${base}/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nickname: '联机房主',
        clientId: 'mp-host-local',
        presetId: 'urban-romance',
      }),
    });
    assert.equal(mpCreateResp.status, 201);
    const mpCreated = await mpCreateResp.json();
    const mpJoinResp = await fetch(`${base}/api/rooms/${mpCreated.roomCode}/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ nickname: '联机队友2', clientId: 'mp-peer-2' }),
    });
    assert.equal(mpJoinResp.status, 200);

    // 6. Connect Desktop to Remote Server (via /trpg-hub subpath) -> Auto-Sync uploads SOLO campaign ONLY!
    const switchRemoteResp = await fetch(`${base}/api/desktop/mode`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-trpg-desktop-action': 'test-switch',
      },
      body: JSON.stringify({
        mode: 'remote',
        remoteUrl: `http://127.0.0.1:${remotePort}/trpg-hub`,
      }),
    });
    assert.equal(switchRemoteResp.status, 200);
    const switchRemoteJson = await switchRemoteResp.json();
    assert.equal(switchRemoteJson.syncStatus, 'online-remote');
    assert.ok(switchRemoteJson.sync && switchRemoteJson.sync.totalSynced === 1, 'Only SOLO save must auto-sync on connect');
    assert.equal(switchRemoteJson.sync.skippedMultiplayerCount, 1, 'Multiplayer rooms must be skipped from solo cloud sync');
    const syncedEntry = switchRemoteJson.sync.results[0];
    const syncedRoomCode = syncedEntry.roomCode || roomCode;

    // Verify /api/rooms routes to Remote Server and WebSocket upgrade tunnels cleanly
    const proxiedRoomsResp = await fetch(`${base}/api/rooms`);
    assert.equal(proxiedRoomsResp.status, 200);
    assert.equal(proxiedRoomsResp.headers.get('x-trpg-desktop-mode'), 'remote');
    const proxiedRoomsJson = await proxiedRoomsResp.json();
    assert.ok(proxiedRoomsJson.rooms.some((r) => r.roomCode === syncedRoomCode));

    const statusAfterSync = await (await fetch(`${base}/api/desktop/status`)).json();
    const syncedToken = (
      Object.values(statusAfterSync.continuity.campaigns)[0] || {}
    ).playerToken || initialToken;

    if (typeof WebSocket === 'function') {
      const helloMsg = await new Promise((resolve, reject) => {
        const ws = new WebSocket(
          `ws://127.0.0.1:${desktopInfo.port}/ws?room=${encodeURIComponent(syncedRoomCode)}&token=${encodeURIComponent(syncedToken)}&clientId=${encodeURIComponent(statusJson.continuity.clientId)}`,
        );
        const timer = setTimeout(() => {
          ws.close();
          reject(new Error('Timed out waiting for tunneled remote WebSocket hello'));
        }, 5000);
        ws.addEventListener('message', (ev) => {
          const parsed = JSON.parse(String(ev.data));
          if (parsed && parsed.type === 'hello') {
            clearTimeout(timer);
            ws.close();
            resolve(parsed);
          }
        });
        ws.addEventListener('error', (err) => {
          clearTimeout(timer);
          reject(err);
        });
      });
      assert.equal(helloMsg.type, 'hello');
      assert.equal(helloMsg.room.roomCode, syncedRoomCode);
    }

    // 7. DISCONNECT TEST: Shut down Remote Server abruptly, then advance gameplay on Desktop!
    await remoteServer.close();
    remoteServer = null;

    const offlineActionResp = await fetch(`${base}/api/rooms/${syncedRoomCode}/player-action`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-player-token': syncedToken,
      },
      body: JSON.stringify({
        action: 'coin-flip',
      }),
    });
    assert.equal(offlineActionResp.status, 200, 'Gameplay must NOT fail when Remote Server drops');
    assert.equal(offlineActionResp.headers.get('x-trpg-desktop-mode'), 'offline-local');
    const offlineActionJson = await offlineActionResp.json();
    assert.equal(offlineActionJson.ok, true);
    const offlineRev = offlineActionJson.state.revision;
    assert.ok(offlineRev > initialRev, `Expected offline revision (${offlineRev}) > initial (${initialRev})`);

    const detachedStatus = await (await fetch(`${base}/api/desktop/status`)).json();
    assert.equal(detachedStatus.syncStatus, 'offline-detached');
    assert.ok(detachedStatus.continuity.dirtyOfflineCount >= 1, 'Offline save must be marked dirty for resync');

    // 8. RECONNECT TEST: Restart Remote Server on same port & dataDir -> resync backs up old server save & adopts client save!
    remoteServer = createTrpgServer({
      host: '127.0.0.1',
      port: remotePort,
      dataDir: remoteDataDir,
    });
    await remoteServer.start();

    const resyncResp = await fetch(`${base}/api/desktop/resync`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-trpg-desktop-action': 'test-resync',
      },
      body: '{}',
    });
    assert.equal(resyncResp.status, 200);
    const resyncJson = await resyncResp.json();
    assert.equal(resyncJson.ok, true);
    assert.equal(resyncJson.syncStatus, 'online-remote');
    assert.equal(resyncJson.dirtyOfflineCount, 0, 'Dirty offline count must clear to 0 after resync');
    assert.ok(
      resyncJson.sync && resyncJson.sync.adoptedOfflineCount >= 1,
      'Remote server must back up pre-resync state and adopt newer offline client save',
    );

    // Verify timestamped pre-resync backup file exists in Remote Server's DATA_DIR/backups/
    const backupsDir = path.join(remoteDataDir, 'backups');
    assert.ok(fs.existsSync(backupsDir), 'Expected DATA_DIR/backups directory on Remote Server');
    const backupFiles = fs.readdirSync(backupsDir);
    assert.ok(
      backupFiles.some((f) => f.includes('pre-resync')),
      `Expected *-pre-resync-*.json backup file in ${backupsDir}, got: ${backupFiles.join(', ')}`,
    );

    // Verify Remote Server now serves the adopted offline revision!
    const resumedRoomResp = await fetch(`${base}/api/rooms/${syncedRoomCode}`, {
      headers: { 'x-player-token': syncedToken },
    });
    assert.equal(resumedRoomResp.status, 200);
    assert.equal(resumedRoomResp.headers.get('x-trpg-desktop-mode'), 'remote');
    const resumedRoomJson = await resumedRoomResp.json();
    assert.ok(resumedRoomJson.state.revision >= offlineRev);

    // 9. Cloud Save Vault & Parallel-Timeline Branching test (/api/desktop/vault/*)
    const vaultListResp = await fetch(`${base}/api/desktop/vault`);
    assert.equal(vaultListResp.status, 200);
    const vaultListJson = await vaultListResp.json();
    assert.equal(vaultListJson.ok, true);
    assert.ok(Array.isArray(vaultListJson.slots) && vaultListJson.slots.length >= 1, 'Expected auto-sync vault slot on server');

    const baseSlotId = vaultListJson.slots[0].slotId;
    const dlSlotResp = await fetch(`${base}/api/desktop/vault/download`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-trpg-desktop-action': 'test-vault-download',
      },
      body: JSON.stringify({ slotId: baseSlotId }),
    });
    assert.equal(dlSlotResp.status, 200);
    const dlSlotJson = await dlSlotResp.json();
    assert.equal(dlSlotJson.ok, true);
    assert.equal(dlSlotJson.branchedFromSlotId, baseSlotId);

    const branchUpResp = await fetch(`${base}/api/desktop/vault/upload`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-trpg-desktop-action': 'test-vault-branch',
      },
      body: JSON.stringify({ mode: 'branch', label: '桌面测试平行时空', branchName: '剑谱分支线' }),
    });
    assert.equal(branchUpResp.status, 200);
    const branchUpJson = await branchUpResp.json();
    assert.equal(branchUpJson.ok, true);
    assert.equal(branchUpJson.slot.slotKind, 'parallel-branch');
    assert.equal(branchUpJson.slot.parentSlotId, baseSlotId);

    // 10. Cross-Device Fresh Desktop PC Pull Test (Device B with 0 local saves pulls solo cloud save!)
    const freshDeviceBDir = path.join(tempRoot, 'fresh-device-b-data');
    const freshDeviceB = await createDesktopHost({
      host: '127.0.0.1',
      port: 0,
      dataDir: freshDeviceBDir,
      allowQuitEndpoint: false,
      allowExplorerOpen: false,
    });
    try {
      const bInfo = await freshDeviceB.start();
      const bBase = `http://127.0.0.1:${bInfo.port}`;
      const bConnectResp = await fetch(`${bBase}/api/desktop/mode`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-trpg-desktop-action': 'test-fresh-pull',
        },
        body: JSON.stringify({
          mode: 'remote',
          remoteUrl: `http://127.0.0.1:${remotePort}/trpg-hub`,
        }),
      });
      assert.equal(bConnectResp.status, 200);
      const bConnectJson = await bConnectResp.json();
      assert.equal(bConnectJson.syncStatus, 'online-remote');
      assert.ok(
        bConnectJson.sync && bConnectJson.sync.totalSynced >= 1,
        `Fresh Device B with 0 local saves must pull existing cloud solo save, got: ${JSON.stringify(bConnectJson.sync)}`,
      );
      // Verify Device B mirrored the pulled cloud room locally into its own fresh localEngine!
      assert.ok(
        freshDeviceB.localEngine.store.getRoomRaw(syncedRoomCode),
        'Fresh Device B must mirror pulled solo cloud save locally for offline continuity',
      );
    } finally {
      await freshDeviceB.close();
    }
  } finally {
    await desktopHost.close();
    if (remoteServer) await remoteServer.close();
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
});

test('One-click GitHub online self-updater checks releases, verifies SHA-256 (rejecting tampering), extracts zip, and runs TRPGDesk.exe --apply-update cleanly', async () => {
  assert.equal(compareSemver('2.4.0', '2.3.0'), 1);
  assert.equal(compareSemver('v2.3.0', '2.3.0'), 0);
  assert.equal(compareSemver('2.2.9', '2.3.0'), -1);

  const builtZipPath = path.join(REPO_ROOT, 'dist', 'dsh-trpg-desk-desktop-win-x64-v2.3.2.zip');
  assert.ok(fs.existsSync(builtZipPath), 'Expected built v2.3.2 desktop zip before updater test');
  const zipBuf = fs.readFileSync(builtZipPath);
  const realSha = crypto.createHash('sha256').update(zipBuf).digest('hex');

  const parsedSums = parseSha256Sums(`${realSha}  dsh-trpg-desk-desktop-win-x64-v2.4.0.zip\n`);
  assert.equal(parsedSums.get('dsh-trpg-desk-desktop-win-x64-v2.4.0.zip'), realSha);

  let serveBadChecksum = false;
  const mockServer = http.createServer((req, res) => {
    if (req.url === '/releases/latest') {
      const addr = mockServer.address();
      const origin = `http://127.0.0.1:${addr.port}`;
      const body = JSON.stringify({
        tag_name: 'v2.4.0',
        name: 'TRPG Desk v2.4.0',
        body: '## Highlights\n- Faster update check\n- New quests',
        html_url: 'https://github.com/Zekon-Xu/dsh-trpg-desk/releases/tag/v2.4.0',
        published_at: '2026-12-30T02:00:00Z',
        assets: [
          {
            name: 'dsh-trpg-desk-desktop-win-x64-v2.4.0.zip',
            size: zipBuf.length,
            browser_download_url: `${origin}/download/desktop.zip`,
          },
          {
            name: 'SHA256SUMS.txt',
            size: 120,
            browser_download_url: `${origin}/download/SHA256SUMS.txt`,
          },
        ],
      });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(body);
      return;
    }
    if (req.url === '/download/desktop.zip') {
      res.writeHead(302, { Location: '/cdn/desktop-real.zip' });
      res.end();
      return;
    }
    if (req.url === '/cdn/desktop-real.zip') {
      res.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Length': zipBuf.length });
      res.end(zipBuf);
      return;
    }
    if (req.url === '/download/SHA256SUMS.txt') {
      const hashToSend = serveBadChecksum ? '0'.repeat(64) : realSha;
      res.writeHead(200, { 'Content-Type': 'text/plain' });
      res.end(`${hashToSend}  dsh-trpg-desk-desktop-win-x64-v2.4.0.zip\n`);
      return;
    }
    res.writeHead(404);
    res.end('Not Found');
  });

  await new Promise((resolve) => mockServer.listen(0, '127.0.0.1', resolve));
  const mockPort = mockServer.address().port;
  const mockApiUrl = `http://127.0.0.1:${mockPort}/releases/latest`;

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'trpg-desk-updater-test-'));
  const desktopHost = await createDesktopHost({
    host: '127.0.0.1',
    port: 0,
    dataDir: path.join(tempDir, 'user-data'),
    updateApiUrl: mockApiUrl,
    dryRunUpdate: true,
    allowQuitEndpoint: false,
    allowExplorerOpen: false,
  });

  let stageRootToClean = null;
  try {
    const info = await desktopHost.start();
    const base = `http://127.0.0.1:${info.port}`;

    // 1. Check for update
    const checkResp = await fetch(`${base}/api/desktop/update/check`);
    assert.equal(checkResp.status, 200);
    const checkJson = await checkResp.json();
    assert.equal(checkJson.ok, true);
    assert.equal(checkJson.currentVersion, '2.3.2');
    assert.equal(checkJson.latestVersion, '2.4.0');
    assert.equal(checkJson.hasUpdate, true);
    assert.ok(checkJson.asset && checkJson.asset.name.includes('v2.4.0.zip'));

    // 2. Verify SHA-256 mismatch is strictly rejected
    serveBadChecksum = true;
    const badApplyResp = await fetch(`${base}/api/desktop/update/apply`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-trpg-desktop-action': 'test-update-bad',
      },
      body: JSON.stringify({ dryRun: true }),
    });
    assert.equal(badApplyResp.status, 422);
    const badApplyJson = await badApplyResp.json();
    assert.equal(badApplyJson.ok, false);
    assert.equal(badApplyJson.code, 'CHECKSUM_MISMATCH');

    // 3. Valid SHA-256 download + redirect follow + safe extraction
    serveBadChecksum = false;
    const applyResp = await fetch(`${base}/api/desktop/update/apply`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-trpg-desktop-action': 'test-update-ok',
      },
      body: JSON.stringify({ dryRun: true }),
    });
    assert.equal(applyResp.status, 200);
    const applyJson = await applyResp.json();
    assert.equal(applyJson.ok, true);
    assert.equal(applyJson.sha256Verified, true);
    assert.equal(applyJson.sha256, realSha);
    assert.ok(applyJson.extractedFileCount >= 30);
    stageRootToClean = applyJson.stageRoot;

    // 4. On Windows, verify compiled TRPGDesk.exe --apply-update --silent-test overlays files cleanly!
    if (process.platform === 'win32') {
      const targetInstallDir = path.join(REPO_ROOT, 'dist', `.updater-smoke-target-${Date.now()}`);
      fs.mkdirSync(targetInstallDir, { recursive: true });
      try {
        const distExe = path.join(REPO_ROOT, 'dist', 'TRPGDesk.exe');
        execFileSync(
          distExe,
          [
            '--apply-update',
            '--silent-test',
            '--source', applyJson.extractedDir,
            '--target', targetInstallDir,
            '--version', '2.4.0',
          ],
          { timeout: 15000 },
        );
        assert.ok(fs.existsSync(path.join(targetInstallDir, 'TRPGDesk.exe')));
        assert.ok(fs.existsSync(path.join(targetInstallDir, 'desktop', 'updater.mjs')));
        assert.ok(fs.existsSync(path.join(targetInstallDir, 'server', 'index.js')));
      } finally {
        fs.rmSync(targetInstallDir, { recursive: true, force: true });
      }
    }
  } finally {
    await desktopHost.close();
    await new Promise((resolve) => mockServer.close(resolve));
    if (stageRootToClean) fs.rmSync(stageRootToClean, { recursive: true, force: true });
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

test('Repository passes audit-clean desensitization & hygiene scan', () => {
  const { scannedFiles, violations } = auditDirectory(REPO_ROOT);
  assert.ok(scannedFiles > 10);
  assert.deepEqual(violations, [], `Found forbidden tokens: ${JSON.stringify(violations, null, 2)}`);
});
