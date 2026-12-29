import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

import {
  createDesktopHost,
  resolveDesktopDataDir,
  normalizeRemoteEndpoint,
  maskApiKey,
} from '../apps/desktop/local-host.mjs';
import { buildDesktopRelease } from '../apps/desktop/scripts/build-desktop.mjs';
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

  // Locate End of Central Directory (EOCD) record from end of buffer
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

test('build-desktop.mjs builds TRPGDesk.exe (GUI subsystem) & standalone release zip cleanly', async () => {
  const results = buildDesktopRelease();
  assert.ok(results.length >= 1, 'Expected at least one built desktop target');
  const built = results[0];
  assert.ok(fs.existsSync(built.zipPath), `Expected zip archive at ${built.zipPath}`);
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
    assert.ok(entries.includes('desktop/desktop-shell.js'));
    assert.ok(entries.includes('desktop/desktop-shell.css'));
    assert.ok(entries.includes('engine/engine.js'));
    assert.ok(entries.includes('server/index.js'));
    assert.ok(entries.includes('server/public/index.html'));

    if (process.platform === 'win32') {
      assert.ok(entries.includes('TRPGDesk.exe'), 'Windows bundle must contain TRPGDesk.exe');
      assert.ok(entries.includes('Start-TRPGDesk.cmd'), 'Windows bundle must contain Start-TRPGDesk.cmd');
      assert.ok(entries.includes('engine/systems/world-presets.js'), 'Bundle must contain 20 world presets module');
      assert.ok(entries.includes('engine/systems/director-config.js'), 'Bundle must contain director-config.js');
      assert.ok(entries.includes('engine/systems/items-economy-skills.js'), 'Bundle must contain items-economy-skills.js');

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
        assert.equal(presetsJson.presets.length, 20, 'Extracted bundle must serve all 20 built-in campaigns');

        // Verify one-click preset instantiation & Fog-of-War masking inside extracted standalone bundle
        const spinRoomRes = await fetch(`http://127.0.0.1:${info.port}/api/rooms`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            nickname: '桌面单人玩家',
            clientId: 'desktop-local-player',
            presetId: 'urban-romance',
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
        assert.ok(Array.isArray(roomStateJson.state.party) && roomStateJson.state.party.length >= 3);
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

test('local-host.mjs serves 20 built-in campaigns, default Thinking-OFF LLM config, and switches seamlessly to remote Mega-Engine over HTTP + WebSocket', async () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'trpg-desk-host-test-'));
  const localDataDir = path.join(tempRoot, 'local-appdata');
  const remoteDataDir = path.join(tempRoot, 'remote-server-data');

  const desktopHost = await createDesktopHost({
    host: '127.0.0.1',
    port: 0,
    dataDir: localDataDir,
    allowQuitEndpoint: false,
    allowExplorerOpen: false,
  });

  const remoteServer = createTrpgServer({
    host: '127.0.0.1',
    port: 0,
    dataDir: remoteDataDir,
  });

  try {
    const desktopInfo = await desktopHost.start();
    const remoteInfo = await remoteServer.start();
    const base = `http://127.0.0.1:${desktopInfo.port}`;

    // 1. Verify HTML shell injection
    const htmlResp = await fetch(`${base}/?desktop=1`);
    assert.equal(htmlResp.status, 200);
    const htmlText = await htmlResp.text();
    assert.ok(htmlText.includes('TRPG Desk Desktop · 跑团台独立桌面版 v2.0.0'));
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
    assert.equal(statusJson.mode, 'local');
    assert.equal(statusJson.localEngine.dataDir, localDataDir);
    assert.equal(statusJson.localEngine.llm.thinkingMode, 'off', 'Fast Thinking-OFF mode must be ON by default');
    assert.equal(statusJson.localEngine.presetCount, 20);
    assert.ok(statusJson.providersCatalog.some((p) => p.id === 'deepseek'));
    assert.ok(statusJson.providersCatalog.some((p) => p.id === 'ollama'));

    // 3. Verify all 20 built-in standard campaigns on /api/presets
    const presetsResp = await fetch(`${base}/api/presets`);
    assert.equal(presetsResp.status, 200);
    const presetsJson = await presetsResp.json();
    assert.equal(presetsJson.ok, true);
    assert.ok(Array.isArray(presetsJson.presets));
    assert.equal(presetsJson.presets.length, 20, 'Must serve all 20 built-in standard campaigns');

    const presetIds = new Set(presetsJson.presets.map((p) => p.id || p.presetId));
    for (const requiredId of [
      'infinite-station',
      'eerie-revival',
      'doomsday-train',
      'xianxia-farming',
      'cozy-retirement',
      'urban-romance',
    ]) {
      assert.ok(presetIds.has(requiredId), `Missing expected built-in campaign preset: ${requiredId}`);
    }

    // 4. Verify API key masking in /api/llm-config
    const saveLlmResp = await fetch(`${base}/api/llm-config`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        providerPreset: 'deepseek',
        baseUrl: 'https://api.deepseek.com/v1',
        apiKey: 'sk-testsecretkey9876',
        model: 'deepseek-chat',
        thinkingMode: 'off',
      }),
    });
    assert.equal(saveLlmResp.status, 200);

    const getLlmResp = await fetch(`${base}/api/llm-config`);
    assert.equal(getLlmResp.status, 200);
    const getLlmRaw = await getLlmResp.text();
    assert.ok(!getLlmRaw.includes('sk-testsecretkey9876'), 'Raw API key must never be leaked in GET response');
    assert.ok(getLlmRaw.includes('9876'), 'Masked API key tail should be shown');

    // 5. Seed a room on the remote Mega-Engine server and hot-switch Desktop Host to Remote Mode (with /trpg-hub subpath!)
    const remoteCreateResp = await fetch(`http://127.0.0.1:${remoteInfo.port}/trpg-hub/api/rooms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        nickname: '远端房主',
        clientId: 'remote-host-client-1',
        turnMode: 'instant',
        state: {
          campaign: { id: 'remote-test', title: '远端星海冒险团' },
          scene: { act: '第一幕', title: '星港集合', choices: ['登船'] },
          revision: 1,
        },
      }),
    });
    assert.equal(remoteCreateResp.status, 201);
    const remoteCreated = await remoteCreateResp.json();
    assert.equal(remoteCreated.ok, true);
    const remoteRoomCode = remoteCreated.roomCode;

    // Probe remote server via Desktop Control API
    const probeResp = await fetch(`${base}/api/desktop/probe-remote`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-trpg-desktop-action': 'test-probe',
      },
      body: JSON.stringify({
        remoteUrl: `127.0.0.1:${remoteInfo.port}/trpg-hub`,
      }),
    });
    assert.equal(probeResp.status, 200);
    const probeJson = await probeResp.json();
    assert.equal(probeJson.ok, true);
    assert.equal(probeJson.roomCount, 1);

    // Switch Desktop Host to Remote Mega-Engine Mode
    const switchRemoteResp = await fetch(`${base}/api/desktop/mode`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-trpg-desktop-action': 'test-switch',
      },
      body: JSON.stringify({
        mode: 'remote',
        remoteUrl: `http://127.0.0.1:${remoteInfo.port}/trpg-hub`,
      }),
    });
    assert.equal(switchRemoteResp.status, 200);

    // Verify /api/rooms on Desktop Host now routes transparently to the Remote Mega-Engine!
    const proxiedRoomsResp = await fetch(`${base}/api/rooms`);
    assert.equal(proxiedRoomsResp.status, 200);
    assert.equal(proxiedRoomsResp.headers.get('x-trpg-desktop-mode'), 'remote');
    const proxiedRoomsJson = await proxiedRoomsResp.json();
    assert.equal(proxiedRoomsJson.rooms.length, 1);
    assert.equal(proxiedRoomsJson.rooms[0].roomCode, remoteRoomCode);

    // Verify real-time WebSocket tunnel through Desktop Host to Remote Mega-Engine (/trpg-hub/ws)
    if (typeof WebSocket === 'function') {
      const helloMsg = await new Promise((resolve, reject) => {
        const ws = new WebSocket(
          `ws://127.0.0.1:${desktopInfo.port}/ws?room=${encodeURIComponent(remoteRoomCode)}&token=${encodeURIComponent(remoteCreated.playerToken)}&clientId=remote-host-client-1`,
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
      assert.equal(helloMsg.room.roomCode, remoteRoomCode);
    }

    // Switch back to Local Embedded Mega-Engine Mode and verify isolation
    const switchLocalResp = await fetch(`${base}/api/desktop/mode`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-trpg-desktop-action': 'test-switch-local',
      },
      body: JSON.stringify({ mode: 'local' }),
    });
    assert.equal(switchLocalResp.status, 200);

    const localRoomsResp = await fetch(`${base}/api/rooms`);
    assert.equal(localRoomsResp.status, 200);
    assert.equal(localRoomsResp.headers.get('x-trpg-desktop-mode'), 'local');
    const localRoomsJson = await localRoomsResp.json();
    assert.equal(localRoomsJson.rooms.length, 0, 'Local embedded engine rooms must remain isolated from remote server');
  } finally {
    await desktopHost.close();
    await remoteServer.close();
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
});

test('Repository passes audit-clean desensitization & hygiene scan', () => {
  const { scannedFiles, violations } = auditDirectory(REPO_ROOT);
  assert.ok(scannedFiles > 10);
  assert.deepEqual(violations, [], `Found forbidden tokens: ${JSON.stringify(violations, null, 2)}`);
});
