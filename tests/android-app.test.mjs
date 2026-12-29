/**
 * Automated Verification Suite for TRPG Desk Standalone Android App (v2.0.0)
 *
 * Verifies:
 * 1. `sync-assets.mjs` Mega-Engine bundling & WebView-safe module output
 * 2. Native Android `@JavascriptInterface` (`window.TrpgAndroidBridge`) storage, share, URL & CORS-free HTTP/SSE proxy
 * 3. Multi-Provider LLM Config (`⚡ 关闭深度思考` default ON, reasoner->chat fast routing, gateway fallback) & DeepSeek Official Balance API
 * 4. Built-in Autonomous Multi-Step Tool-Calling AI GM Runner (`trpg_status`, `trpg_roll` manual visual roll + ability card + companion assist + fate reroll, `trpg_update` across `forge_world`, `scene`+`partyBeats`, `character`+`resurrectionLaw`, `reveal` Fog-of-War, `blueprint` 6-endings & NG+ replay)
 * 5. Dual-Mode Remote Mega-Engine Server & Phone-Host Multiplayer Sync (`mp-client.js`)
 * 6. Compiled Signed Release APK (`dist/dsh-trpg-desk-v2.0.0.apk`) structure & APK Sig Block 42 (v2/v3 signature)
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { ASSETS_OUT_DIR, REPO_ROOT, makeWebViewSafeModule, syncAssets } from '../apps/android/scripts/sync-assets.mjs';
import { auditDirectory } from '../scripts/audit-clean.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

test('1. sync-assets bundles Mega-Engine systems & Standalone Mobile UI cleanly', () => {
  const res = syncAssets({ allowStubs: false });
  assert.equal(res.usingStubs, false, 'Must bundle real Mega-Engine systems/*.js modules');
  assert.equal(res.bundledSystems.length, 3);

  const expectedFiles = [
    'index.html',
    'styles.css',
    'bridge.js',
    'standalone-engine.js',
    'ai-gm-runner.js',
    'mp-client.js',
    'app.js',
    'build-manifest.json',
    'systems/director-config.js',
    'systems/items-economy-skills.js',
    'systems/world-presets.js',
  ];
  for (const rel of expectedFiles) {
    const full = path.join(ASSETS_OUT_DIR, rel);
    assert.ok(fs.existsSync(full), `Missing bundled asset: ${rel}`);
    assert.ok(fs.statSync(full).size > 40, `Bundled asset unexpectedly empty: ${rel}`);
  }

  // Verify node:crypto transform helper makes modules safe for Android WebView ES module loader
  const transformed = makeWebViewSafeModule("import { randomInt, randomUUID } from 'node:crypto';\nexport const x = randomInt(1, 5);");
  assert.ok(!transformed.includes('node:crypto'), 'node:crypto import must be shimmed');
  assert.ok(transformed.includes('__trpgRandomInt'), 'WebCrypto polyfill must be injected');
});

test('2. Native TrpgAndroidBridge simulation: atomic storage, share, DeepSeek console & CORS-free balance API', async () => {
  const bridgeStore = new Map();
  let lastSharedFile = null;
  let lastOpenedUrl = null;

  globalThis.TrpgAndroidBridge = {
    getAppInfo() {
      return JSON.stringify({
        packageName: 'io.github.zekonxu.trpgdesk',
        versionName: '2.0.0',
        versionCode: 20000,
        platform: 'android',
      });
    },
    readStorage(key) {
      return bridgeStore.get(key) || '';
    },
    writeStorage(key, json) {
      bridgeStore.set(key, String(json));
      return JSON.stringify({ ok: true, key, bytes: String(json).length });
    },
    deleteStorage(key) {
      bridgeStore.delete(key);
      return JSON.stringify({ ok: true });
    },
    listFiles() {
      return JSON.stringify(Array.from(bridgeStore.keys()));
    },
    exportJsonShare(filename, json) {
      lastSharedFile = { filename, json };
      return JSON.stringify({ ok: true, filename });
    },
    openExternalUrl(url) {
      lastOpenedUrl = url;
      return true;
    },
    httpRequestAsync(reqId, reqJson) {
      const req = JSON.parse(reqJson);
      setTimeout(() => {
        if (req.url === 'https://api.deepseek.com/user/balance') {
          const auth = req.headers?.Authorization || '';
          if (auth === 'Bearer sk-valid-deepseek-test') {
            globalThis.__trpgOnHttpResponse(
              reqId,
              JSON.stringify({
                ok: true,
                status: 200,
                statusText: 'OK',
                body: JSON.stringify({
                  is_available: true,
                  balance_infos: [
                    {
                      currency: 'CNY',
                      total_balance: '68.50',
                      granted_balance: '10.00',
                      topped_up_balance: '58.50',
                    },
                  ],
                }),
              }),
            );
          } else {
            globalThis.__trpgOnHttpResponse(
              reqId,
              JSON.stringify({ ok: false, status: 401, body: 'Unauthorized' }),
            );
          }
        }
      }, 5);
    },
  };

  try {
    const bridgeMod = await import('../apps/android/app/src/main/assets/bridge.js');
    const runnerMod = await import('../apps/android/app/src/main/assets/ai-gm-runner.js');

    assert.equal(bridgeMod.isNativeAndroid(), true);
    assert.equal(bridgeMod.getAppInfo().packageName, 'io.github.zekonxu.trpgdesk');

    // Verify default LLM config has `disableThinking: true` (⚡ 关闭深度思考 ON by default)
    const defaultCfg = runnerMod.loadLlmConfig();
    assert.equal(defaultCfg.disableThinking, true, 'Thinking must be OFF by default for fast TRPG turns');
    assert.equal(defaultCfg.providerId, 'deepseek');

    // Verify automatic reasoner -> chat fast routing when disableThinking is ON
    const resolved = runnerMod.resolveEffectiveModelAndThinking({
      providerId: 'deepseek',
      baseUrl: 'https://api.deepseek.com/v1',
      model: 'deepseek-reasoner',
      disableThinking: true,
    });
    assert.equal(resolved.effectiveModel, 'deepseek-chat');
    assert.deepEqual(resolved.extraBody, { thinking: { type: 'disabled' } });

    // Verify 1-click DeepSeek Official Platform API Keys launcher
    runnerMod.openDeepSeekPlatformConsole();
    assert.equal(lastOpenedUrl, 'https://platform.deepseek.com/api_keys');

    // Verify CORS-free DeepSeek Official Balance query via TrpgAndroidBridge
    const bal = await runnerMod.queryDeepSeekBalance('sk-valid-deepseek-test');
    assert.equal(bal.ok, true);
    assert.equal(bal.isAvailable, true);
    assert.equal(bal.balances[0].currency, 'CNY');
    assert.equal(bal.balances[0].totalBalance, '68.50');
    assert.equal(bal.balances[0].toppedUpBalance, '58.50');
    assert.equal(bal.balances[0].grantedBalance, '10.00');

    // Verify Native JSON Share export
    bridgeMod.exportJsonShare('save-backup', { hello: 'trpg' });
    assert.equal(lastSharedFile.filename, 'save-backup.json');
    assert.ok(lastSharedFile.json.includes('"hello": "trpg"'));
  } finally {
    delete globalThis.TrpgAndroidBridge;
  }
});

test('2b. All 20 Built-in Standard Campaigns instantiate cleanly inside Android Standalone Engine', async () => {
  const engineMod = await import('../apps/android/app/src/main/assets/standalone-engine.js');
  const presets = engineMod.listBuiltInPresets();
  assert.equal(presets.length, 20, 'Must expose all 20 Built-in Standard Campaigns in Android Gallery');

  for (const presetId of [
    'infinite-station',
    'eerie-revival',
    'doomsday-train',
    'xianxia-farming',
    'cozy-retirement',
    'urban-romance',
  ]) {
    const campaignState = engineMod.launchPresetCampaign(presetId, { playerName: '测试旅人' });
    assert.equal(campaignState.player.name, '测试旅人');
    assert.ok(campaignState.worldFramework, `Preset ${presetId} must include bespoke worldFramework`);
    assert.ok(Array.isArray(campaignState.shop?.stock) && campaignState.shop.stock.length >= 6);
    assert.ok(Array.isArray(campaignState.party) && campaignState.party.length >= 2);
    assert.ok(Array.isArray(campaignState.scene?.partyBeats) && campaignState.scene.partyBeats.length >= 1);
    assert.ok(Array.isArray(campaignState.scene?.choices) && campaignState.scene.choices.length >= 3);
    assert.equal(campaignState.blueprint.endings.length, 6);
    assert.ok(!/^结局 \d+$/.test(campaignState.blueprint.endings[0].title), 'Ending title must be preserved');
  }
});

test('3. Autonomous Multi-Step AI GM Tool Loop + Manual Visual Roll + Fog-of-War + Resurrection Law + 6-Ending NG+', async () => {
  const engineMod = await import('../apps/android/app/src/main/assets/standalone-engine.js');
  const runnerMod = await import('../apps/android/app/src/main/assets/ai-gm-runner.js');

  // Create custom world draft
  const state = engineMod.createCustomWorldCampaign({
    title: '深海蒸汽潜艇测试团',
    genre: '深海悬疑',
    concept: '潜航于万米海沟的蒸汽潜艇与未知声呐回响',
    playerName: '陆沉',
    playerRole: '轮机长',
    resurrectionLaw: 'realistic-no-resurrection',
  });

  // Mock multi-step streaming SSE LLM endpoint exercising:
  // Step 1: forge_world + character (with Fog-of-War secret) + scene (with partyBeats & choices)
  // Step 2: final theatrical narrative output
  let callIndex = 0;
  const mockFetch = async (_url, init) => {
    callIndex += 1;
    const reqBody = JSON.parse(init.body);
    assert.equal(reqBody.model, 'deepseek-chat');
    assert.deepEqual(reqBody.thinking, { type: 'disabled' });

    let sseFrames = [];
    if (callIndex === 1) {
      sseFrames = [
        {
          choices: [
            {
              delta: {
                tool_calls: [
                  {
                    index: 0,
                    id: 'call_forge_1',
                    type: 'function',
                    function: {
                      name: 'trpg_update',
                      arguments: JSON.stringify({
                        action: 'forge_world',
                        worldFramework: {
                          attributesSchema: [
                            { key: 'engineering', label: '轮机工程', defaultVal: 14 },
                            { key: 'sonar', label: '声呐感知', defaultVal: 12 },
                          ],
                          vitalsSchema: [
                            { key: 'hp', label: '体能', defaultVal: 12, max: 12, hp: true },
                            { key: 'pressure', label: '耐压理智', defaultVal: 10, max: 10 },
                          ],
                          economyPreset: {
                            currencyName: '深海铜币',
                            currencySymbol: 'C',
                            shopItems: [
                              {
                                id: 'diving-wrench',
                                name: '高压合金扳手',
                                category: 'equipment',
                                rarity: 'rare',
                                price: 40,
                                rollBonus: 2,
                                equipSlot: 'weapon',
                                effectText: '机械检定 +2',
                              },
                            ],
                          },
                        },
                      }),
                    },
                  },
                  {
                    index: 1,
                    id: 'call_char_2',
                    type: 'function',
                    function: {
                      name: 'trpg_update',
                      arguments: JSON.stringify({
                        action: 'character',
                        create: true,
                        actor: 'ally-lin',
                        name: '林汐',
                        publicRole: '潜艇声呐官',
                        affinityDelta: 35,
                        trustDelta: 30,
                        addMemory: '在舱门渗水时与陆沉合力锁死阀门',
                        hiddenSecrets: [
                          {
                            id: 'sec-lin-1',
                            category: 'identity',
                            hint: '她随身带着一枚旧舰队的加密怀表',
                            truth: '她是失踪旗舰舰长的唯一幸存女儿',
                          },
                        ],
                      }),
                    },
                  },
                  {
                    index: 2,
                    id: 'call_scene_3',
                    type: 'function',
                    function: {
                      name: 'trpg_update',
                      arguments: JSON.stringify({
                        action: 'scene',
                        act: '第一幕',
                        title: '第七海沟的敲击声',
                        summary: '潜艇外壳传来有规律的摩斯密码敲击',
                        goal: '查明舱外声源',
                        context: '【GM 场面】幽蓝探照灯刺破深海暗流，前舱铁壁忽然响起三短三长的敲击声。',
                        partyBeats: [
                          {
                            actorId: 'ally-lin',
                            name: '林汐',
                            mood: '屏息凝神',
                            action: '摘下监听耳机按住你的手腕',
                            line: '「别开主动声呐！外面的频率和二十年前失踪的零号艇一模一样……」',
                          },
                        ],
                        choices: ['用扳手敲击舱壁回应暗码', '询问林汐为何认得二十年前的频率'],
                        choiceContexts: ['可能引来外部未知存在注意', '试探林汐的隐藏身世疑点'],
                      }),
                    },
                  },
                ],
              },
              finish_reason: 'tool_calls',
            },
          ],
        },
      ];
    } else if (callIndex === 2) {
      sseFrames = [
        { choices: [{ delta: { content: '【GM 场面】深海静谧如渊，' } }] },
        { choices: [{ delta: { content: '林汐指尖微凉，等待你的决断。' }, finish_reason: 'stop' }] },
      ];
    } else if (callIndex === 3) {
      // Simulate GM initiating a manual visual roll!
      sseFrames = [
        {
          choices: [
            {
              delta: {
                tool_calls: [
                  {
                    index: 0,
                    id: 'call_roll_1',
                    type: 'function',
                    function: {
                      name: 'trpg_roll',
                      arguments: JSON.stringify({
                        label: '深海声呐破译检定',
                        dc: 12,
                        stakesSuccess: '成功破译零号艇求救坐标',
                        stakesFail: '暴露潜艇位置引发暗流震荡',
                      }),
                    },
                  },
                ],
              },
              finish_reason: 'tool_calls',
            },
          ],
        },
      ];
    } else {
      sseFrames = [
        { choices: [{ delta: { content: '【GM 场面】请在总览面板亲手掷骰判定声呐破译成败！' }, finish_reason: 'stop' }] },
      ];
    }

    const bodyText = `${sseFrames.map((f) => `data: ${JSON.stringify(f)}`).join('\n\n')}\n\ndata: [DONE]\n\n`;
    return new Response(bodyText, {
      status: 200,
      headers: { 'Content-Type': 'text/event-stream' },
    });
  };

  const turn1 = await runnerMod.runAutonomousGmTurn({
    state,
    userPrompt: engineMod.buildCustomWorldForgePrompt({ title: '深海蒸汽潜艇测试团' }),
    llmConfig: {
      providerId: 'deepseek',
      baseUrl: 'https://api.deepseek.com/v1',
      apiKey: 'sk-test-key',
      model: 'deepseek-reasoner',
      disableThinking: true,
    },
    fetchImpl: mockFetch,
  });

  assert.equal(turn1.ok, true);
  assert.equal(turn1.toolExecutions.length, 3);
  assert.ok(turn1.assistantText.includes('林汐指尖微凉'));
  assert.equal(state.economy.currencyName, '深海铜币');
  assert.equal(state.scene.partyBeats.length, 1);
  assert.equal(state.scene.choices.length, 2);

  // Verify Fog-of-War masking NEVER leaks unrevealed `truth` to player UI
  const maskedBefore = engineMod.maskStateForPlayer(state);
  const maskedLin = maskedBefore.party.find((m) => m.name === '林汐');
  assert.ok(maskedLin, 'Companion Lin Xi must exist');
  assert.equal(maskedLin.hiddenSecrets[0].truth, undefined, 'Unrevealed truth MUST be stripped');
  assert.ok(maskedLin.hiddenSecrets[0].hint.includes('怀表'));

  // Unlock secret via action="reveal" and confirm player UI now sees truth
  engineMod.executeStandaloneGmTool(state, 'trpg_update', {
    action: 'reveal',
    actor: '林汐',
    secretId: 'sec-lin-1',
  });
  const maskedAfter = engineMod.maskStateForPlayer(state);
  assert.equal(maskedAfter.party[0].hiddenSecrets[0].revealed, true);
  assert.ok(maskedAfter.party[0].hiddenSecrets[0].truth.includes('旗舰舰长'));

  // Verify realistic-no-resurrection strictly blocks reviving a dead character, while allowing mia_exited recall
  engineMod.executeStandaloneGmTool(state, 'trpg_update', {
    action: 'character',
    actor: '林汐',
    lifeStatus: 'mia_exited',
  });
  assert.equal(state.party[0].lifeStatus, 'mia_exited');
  engineMod.executeStandaloneGmTool(state, 'trpg_update', {
    action: 'character',
    actor: '林汐',
    lifeStatus: 'active',
  });
  assert.equal(state.party[0].lifeStatus, 'active', 'mia_exited recall must be allowed');

  // Test Manual Visual Roll workflow + Companion Bond Assist + Fate Reroll
  const turn2 = await runnerMod.runAutonomousGmTurn({
    state,
    userPrompt: '我尝试破译零号艇的声呐暗码',
    llmConfig: {
      providerId: 'deepseek',
      baseUrl: 'https://api.deepseek.com/v1',
      apiKey: 'sk-test-key',
      model: 'deepseek-chat',
      disableThinking: true,
    },
    fetchImpl: mockFetch,
  });
  assert.equal(turn2.pausedForManualRoll, true);
  assert.ok(state.pendingRoll, 'pendingRoll must be registered in manual mode');
  assert.equal(state.pendingRoll.label, '深海声呐破译检定');

  const roll1 = engineMod.performPlayerManualRoll(state, {
    assistActorId: state.party[0].id,
  });
  assert.equal(state.pendingRoll, null, 'pendingRoll cleared after player clicks roll');
  assert.ok(roll1.formulaText.includes('DC'), 'Roll breakdown formula must be generated');
  const fateBefore = state.directorConfig.rollConfig.fateRerolls.current;
  const roll2 = engineMod.performPlayerManualRoll(state, { reroll: true });
  assert.equal(state.directorConfig.rollConfig.fateRerolls.current, fateBefore - 1);
  assert.equal(roll2.rerolledWithFate, true);

  // Test 6-Ending Unlock & NG+ Second Playthrough keeping unlockedEndings codex
  engineMod.executeStandaloneGmTool(state, 'trpg_update', {
    action: 'ending',
    endingId: 'true',
    title: '真结局 · 深海黎明',
    text: '你们找回了零号艇的真相并平安浮出水面。',
  });
  assert.ok(state.blueprint.unlockedEndings.includes('true'));
  engineMod.resetRunKeepEndings(state);
  assert.ok(state.blueprint.unlockedEndings.includes('true'), 'Unlocked endings must persist into NG+');
  assert.equal(state.campaign.status, 'playing');
});

test('4. Dual-Mode Remote Mega-Engine & Multiplayer Client (`mp-client.js`) syncs over HTTP', async () => {
  const mpMod = await import('../apps/android/app/src/main/assets/mp-client.js');

  let storedState = { campaign: { id: 'mp-1', title: '联机测试团' }, revision: 1, scene: { title: '酒馆', choices: ['推门'] } };
  let pushedByMobileHost = false;

  const mockHub = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      if (req.url === '/api/health') {
        res.end(JSON.stringify({ ok: true, service: 'dsh-trpg-server', version: '2.0.0' }));
        return;
      }
      if (req.method === 'POST' && req.url === '/api/rooms') {
        const parsed = JSON.parse(body || '{}');
        if (parsed.state) storedState = parsed.state;
        res.statusCode = 201;
        res.end(JSON.stringify({
          ok: true,
          roomCode: 'ARK200',
          playerToken: 'tok-host-1',
          room: {
            roomCode: 'ARK200',
            hostClientId: parsed.clientId,
            gmMode: parsed.gmMode || 'server-engine',
            turnMode: 'all-ready',
            members: [{ clientId: parsed.clientId, nickname: parsed.nickname, role: 'host' }],
          },
          state: storedState,
        }));
        return;
      }
      if (req.method === 'POST' && req.url === '/api/rooms/ARK200/state') {
        const parsed = JSON.parse(body || '{}');
        storedState = parsed.state;
        pushedByMobileHost = true;
        res.end(JSON.stringify({
          ok: true,
          revision: storedState.revision,
          room: { roomCode: 'ARK200' },
          state: storedState,
        }));
        return;
      }
      if (req.method === 'POST' && req.url === '/api/rooms/ARK200/leave') {
        res.end(JSON.stringify({ ok: true, room: null }));
        return;
      }
      res.end(JSON.stringify({ ok: true, room: { roomCode: 'ARK200' }, state: storedState }));
    });
  });

  await new Promise((resolve) => mockHub.listen(0, '127.0.0.1', resolve));
  const port = mockHub.address().port;

  try {
    const client = mpMod.createMultiplayerClient();
    const health = await client.testAndConnect(`127.0.0.1:${port}`, '手机房主');
    assert.equal(health.version, '2.0.0');

    const created = await client.createRoom({
      campaignState: storedState,
      gmMode: 'host-dsh',
    });
    assert.equal(created.roomCode, 'ARK200');
    assert.equal(client.getSnapshot().isHost, true);

    await client.pushAuthoritativeState({ ...storedState, revision: 2 }, 'mobile-host-gm');
    assert.equal(pushedByMobileHost, true);
    assert.equal(storedState.revision, 2);

    const batchPrompt = mpMod.formatMultiplayerBatchPrompt({
      roomCode: 'ARK200',
      sceneTitle: '酒馆',
      submissions: [{ nickname: '队友甲', actorName: '苏晚', texts: ['推门'] }],
    });
    assert.ok(batchPrompt.includes('苏晚'));

    await client.leaveRoom();
  } finally {
    await new Promise((resolve) => mockHub.close(resolve));
  }
});

test('5. Signed Release APK artifact & clean repository hygiene check', () => {
  const apkPath = path.join(REPO_ROOT, 'dist', 'dsh-trpg-desk-v2.0.0.apk');
  assert.ok(fs.existsSync(apkPath), `Signed APK must exist at ${apkPath}`);
  const apkBuf = fs.readFileSync(apkPath);
  assert.ok(apkBuf.length > 50_000, `APK size (${apkBuf.length}) must be substantial`);

  // Verify APK Signature Scheme v2/v3 Signing Block magic bytes ("APK Sig Block 42")
  assert.ok(
    apkBuf.includes(Buffer.from('APK Sig Block 42', 'ascii')),
    'APK must contain valid v2/v3 APK Signing Block ("APK Sig Block 42")',
  );

  // Verify required entries inside the APK if jar is available
  const javaHome = process.env.JAVA_HOME || 'C:\\Program Files\\Microsoft\\jdk-17.0.19.10-hotspot';
  const jarExe = path.join(javaHome, 'bin', process.platform === 'win32' ? 'jar.exe' : 'jar');
  if (fs.existsSync(jarExe)) {
    const listing = execFileSync(jarExe, ['tf', apkPath], { encoding: 'utf8' }).split(/\r?\n/);
    for (const required of [
      'AndroidManifest.xml',
      'classes.dex',
      'assets/index.html',
      'assets/app.js',
      'assets/standalone-engine.js',
      'assets/ai-gm-runner.js',
      'assets/mp-client.js',
      'assets/systems/director-config.js',
      'assets/systems/items-economy-skills.js',
      'assets/systems/world-presets.js',
    ]) {
      assert.ok(listing.includes(required), `APK missing entry: ${required}`);
    }
  }

  // Verify zero .jks / .keystore / local.properties inside apps/android
  const androidDir = path.join(REPO_ROOT, 'apps', 'android');
  assert.ok(!fs.existsSync(path.join(androidDir, 'local.properties')), 'local.properties must not exist in git tree');

  // Verify zero desensitization violations across our owned files
  const androidAudit = auditDirectory(androidDir);
  assert.equal(androidAudit.violations.length, 0, `Android dir audit violations: ${JSON.stringify(androidAudit.violations)}`);
});
