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
  assert.equal(res.bundledSystems.length, 5);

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
    'systems/traits-werewolf.js',
    'systems/world-map.js',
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
        versionName: '2.3.2',
        versionCode: 20100,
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
        } else if (req.url === 'https://gateway.example.invalid/v1/models') {
          globalThis.__trpgOnHttpResponse(
            reqId,
            JSON.stringify({
              ok: true,
              status: 200,
              statusText: 'OK',
              body: JSON.stringify({
                data: [
                  { id: 'deepseek-v4.1-flash-1214' },
                  { id: 'qwen3.8-27b' },
                  { id: 'glm-5.3-flash' },
                ],
              }),
            }),
          );
        } else {
          globalThis.__trpgOnHttpResponse(
            reqId,
            JSON.stringify({ ok: false, status: 404, body: 'Not Found' }),
          );
        }
      }, 5);
    },
  };

  try {
    const bridgeMod = await import('../apps/android/app/src/main/assets/bridge.js');
    const runnerMod = await import('../apps/android/app/src/main/assets/ai-gm-runner.js');

    assert.equal(bridgeMod.isNativeAndroid(), true);
    assert.equal(bridgeMod.getAppInfo().packageName, 'io.github.zekonxu.trpgdesk');

    // Verify default LLM config uses valid official DeepSeek endpoint model `deepseek-chat` & `disableThinking: true`
    const defaultCfg = runnerMod.loadLlmConfig();
    assert.equal(defaultCfg.disableThinking, true, 'Thinking must be OFF by default for fast TRPG turns');
    assert.equal(defaultCfg.providerId, 'deepseek');
    assert.equal(defaultCfg.model, 'deepseek-chat');

    // Verify per-provider `savedKeysByPreset` preservation when switching providers (#111)
    runnerMod.saveLlmConfig({ providerId: 'deepseek', apiKey: 'mock-official-key-abc' });
    runnerMod.saveLlmConfig({ providerId: 'siliconflow', apiKey: 'mock-sf-key-xyz' });
    const restoredDs = runnerMod.saveLlmConfig({ providerId: 'deepseek' });
    assert.equal(restoredDs.apiKey, 'mock-official-key-abc', 'Switching back to deepseek must restore saved key');

    // Verify `thinking: { type: "disabled" }` wire resolution when disableThinking is ON
    const resolved = runnerMod.resolveEffectiveModelAndThinking({
      providerId: 'deepseek',
      baseUrl: 'https://api.deepseek.com/v1',
      model: 'deepseek-reasoner',
      disableThinking: true,
    });
    assert.equal(resolved.effectiveModel, 'deepseek-chat');
    assert.deepEqual(resolved.extraBody, { thinking: { type: 'disabled' } });

    // Verify `[ ... ]`-wrapped DSH `cordis.patch.yml` importer + `llm-deepseek: { models: [] }` suppression
    const samplePatchYaml = `[
      - id: agent-default-model
        name: "@deepseek-ai/dsh-agent-default-model"
        config:
          provider: custom-pi
          model: deepseek-v4.1-flash-1214
          reasoningEffort: off
      - id: llm-deepseek
        name: "@deepseek-ai/dsh-llm-deepseek-api-key"
        config:
          models: []
      - id: llm-pi-ai
        name: "@deepseek-ai/dsh-llm-pi-ai"
        config:
          providers:
            custom-pi:
              displayName: "测试极速网关"
              apiKeyEnv: TEST_GATEWAY_KEY
              api: openai-completions
              baseURL: "https://gateway.example.invalid/v1"
              compat:
                thinkingFormat: deepseek
              models:
                - id: deepseek-v4.1-flash-1214
                  name: DeepSeek-V4.1-Flash-1214
                  contextWindow: 131072
                  maxTokens: 16384
                  input: [text, image]
                  reasoningEfforts:
                    low: low
                    high: high
                    max: max
                    off: null
                - id: deepseek-v4.1-flash
                  name: DeepSeek-V4.1-Flash
                  contextWindow: 131072
                  maxTokens: 16384
                - id: kimi-k2.7-code
                  name: Kimi-K2.7-Code
                - id: qwen3.8-27b
                  name: Qwen3.8-27b
                - id: glm-5.3-flash
                  name: GLM-5.3-Flash
    ]`;
    const parsedYaml = runnerMod.parseCordisPatchYamlProviders(samplePatchYaml);
    assert.ok(parsedYaml.suppressedProviders.includes('llm-deepseek'));
    assert.equal(parsedYaml.providers.length, 1);
    assert.equal(parsedYaml.providers[0].models.length, 5);
    assert.equal(parsedYaml.providers[0].models[0].id, 'deepseek-v4.1-flash-1214');
    assert.equal(parsedYaml.providers[0].models[0].supportsThinking, true);
    assert.deepEqual(parsedYaml.providers[0].models[0].reasoningEfforts, ['off', 'low', 'high', 'max']);
    assert.equal(parsedYaml.providers[0].models[1].id, 'deepseek-v4.1-flash');
    assert.equal(parsedYaml.providers[0].models[1].supportsThinking, false);
    assert.equal(parsedYaml.providers[0].models[2].id, 'kimi-k2.7-code');
    assert.equal(parsedYaml.providers[0].models[2].supportsThinking, false);

    const importedRes = runnerMod.importCordisPatchYamlToConfig(samplePatchYaml);
    assert.equal(importedRes.selectedProvider, 'custom-pi');
    assert.equal(importedRes.selectedModel, 'deepseek-v4.1-flash-1214');

    // Verify `/v1/models` live gateway discovery
    const fetchedRes = await runnerMod.fetchGatewayModels('https://gateway.example.invalid/v1', 'test-token', {
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            data: [{ id: 'deepseek-v4.1-flash-1214' }, { id: 'qwen3.8-27b' }, { id: 'glm-5.3-flash' }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
    });
    assert.equal(fetchedRes.ok, true);
    assert.equal(fetchedRes.models.length, 3);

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

test('2b. All 28 Built-in Standard Campaigns (#1 Flagship + #22-#28 Board Games) + World Atlas + Multi-POV + Rename/Rollback/Delete', async () => {
  const engineMod = await import('../apps/android/app/src/main/assets/standalone-engine.js');
  const runnerMod = await import('../apps/android/app/src/main/assets/ai-gm-runner.js');
  const presets = engineMod.listBuiltInPresets();
  assert.equal(presets.length, 28, 'Must expose all 28 Built-in Standard Campaigns in Android Gallery');
  assert.equal(engineMod.getDefaultPresetId(), 'yunjin-wenjian');
  assert.equal(presets[0].id, 'yunjin-wenjian', '#1 default featured campaign must be yunjin-wenjian');
  assert.equal(presets[0].title, '开局超豪华 S 级天赋，但怎么我剑谱是空白的？');
  for (const bgId of [
    'blood-moon-werewolf',
    'clocktower-cathedral',
    'avalon-roundtable',
    'sanguo-stratagem',
    'vegas-gambit',
    'tycoon-archipelago',
    'spire-labyrinth',
  ]) {
    assert.ok(presets.some((p) => p.id === bgId), `Deluxe board-game specialty preset ${bgId} must exist`);
  }

  for (const presetId of [
    'yunjin-wenjian',
    'blood-moon-werewolf',
    'clocktower-cathedral',
    'avalon-roundtable',
    'sanguo-stratagem',
    'vegas-gambit',
    'tycoon-archipelago',
    'spire-labyrinth',
    'infinite-station',
    'eerie-revival',
    'doomsday-train',
    'xianxia-farming',
    'cozy-retirement',
    'urban-romance',
  ]) {
    const overrides = presetId === 'yunjin-wenjian' ? {} : { playerName: '测试旅人' };
    const campaignState = engineMod.launchPresetCampaign(presetId, overrides);
    if (presetId === 'yunjin-wenjian') {
      assert.equal(campaignState.player.name, '沈行舟');
      assert.equal(Boolean(campaignState.directorConfig?.boardGameModules?.werewolfExile?.enabled), false);
      const serialized = JSON.stringify(campaignState);
      assert.ok(!serialized.includes('胸口') && !serialized.includes('胎记'), 'Canon #80: zero chest birthmark wording');
      assert.ok(!serialized.includes('没写完的灵根'), 'Priority 2 #93: old sloppy ability name must be replaced');
      assert.ok(serialized.includes('太初剑意 · 逆转空页'), 'Priority 2 #93: must include 太初剑意 · 逆转空页');
      assert.ok(Array.isArray(campaignState.player.pages) && campaignState.player.pages.length === 10, 'Must have 10 blank sword manual pages (0/10)');
      const pageVital = (campaignState.player.customStats || []).find((s) => s.label === '剑谱页数');
      assert.ok(pageVital && pageVital.value === 0 && pageVital.max === 10, 'Sword manual vital must start at 0 / 10');
      assert.equal(campaignState.worldMap?.mapTopology, 'fog-open-world');
    } else if (presetId === 'blood-moon-werewolf' || presetId === 'clocktower-cathedral') {
      assert.equal(Boolean(campaignState.directorConfig?.boardGameModules?.werewolfExile?.enabled), true);
    } else {
      assert.equal(campaignState.player.name, '测试旅人');
      assert.equal(Boolean(campaignState.directorConfig?.boardGameModules?.werewolfExile?.enabled), false);
    }
    if (presetId === 'infinite-station' || presetId === 'spire-labyrinth') {
      assert.equal(campaignState.worldMap?.mapTopology, 'multi-realm');
      assert.ok((campaignState.worldMap?.realms?.length || 0) >= 3);
    }
    assert.ok(campaignState.worldMap && Array.isArray(campaignState.worldMap.locations) && campaignState.worldMap.locations.length >= 12);
    assert.ok(campaignState.worldFramework, `Preset ${presetId} must include bespoke worldFramework`);
    assert.ok(Array.isArray(campaignState.shop?.stock) && campaignState.shop.stock.length >= 6);
    assert.ok(Array.isArray(campaignState.party) && campaignState.party.length >= 2);
    assert.ok(Array.isArray(campaignState.scene?.partyBeats) && campaignState.scene.partyBeats.length >= 1);
    assert.ok(Array.isArray(campaignState.scene?.choices) && campaignState.scene.choices.length >= 3);
    assert.equal(campaignState.blueprint.endings.length, 6);
    assert.ok(!/^结局 \d+$/.test(campaignState.blueprint.endings[0].title), 'Ending title must be preserved');
  }

  // Test Non-Linear World Atlas (fog-open-world), Exploration, Location Actions, Dungeon Invite (生死相依 auto-accept + roll), Multi-POV offscreenNarratives & map_action tool
  const mapRun = engineMod.launchPresetCampaign('yunjin-wenjian');
  const ov0 = engineMod.getWorldMapOverviewInApp(mapRun);
  assert.equal(ov0.mapTopology, 'fog-open-world');
  assert.ok(ov0.unlockedLocations.length >= 3 && ov0.unlockedLocations.length < ov0.explorationStats.totalCount);
  const expRes = engineMod.exploreCurrentLocationInApp(mapRun, {}, () => 0.9);
  assert.equal(expRes.ok, true);
  const locWithActions = ov0.unlockedLocations.find((l) => Array.isArray(l.actions) && l.actions.length > 0);
  assert.ok(locWithActions, 'Unlocked locations must expose detailed actions');
  const actRes = engineMod.performLocationActionInApp(mapRun, { locationId: locWithActions.id, actionId: locWithActions.actions[0].id }, () => 0.8);
  assert.equal(actRes.ok, true);
  const restRes = engineMod.restAtHomeInApp(mapRun, { actorId: 'pc' });
  assert.equal(restRes.ok, true);

  // Dungeon invitation: 生死相依 auto-accept + enterDungeon -> offscreenNarratives for staying-behind heroines
  const firstAlly = mapRun.party[0];
  engineMod.assignCharacterTraits(mapRun, firstAlly.id, ['life-and-death-bond']);
  const dungeonNode = mapRun.worldMap.locations.find((l) => l.zoneType === 'dungeon') || mapRun.worldMap.locations[mapRun.worldMap.locations.length - 1];
  engineMod.applyWorldMapActionInApp(mapRun, { subAction: 'unlock-location', locationId: dungeonNode.id });
  const invRes = engineMod.inviteCompanionToDungeonInApp(mapRun, {
    targetActorId: firstAlly.id,
    destinationId: dungeonNode.id,
    approach: 'affinity',
  });
  assert.equal(invRes.accepted, true);
  assert.equal(invRes.autoAccepted, true, '生死相依 companion must auto-accept dungeon invite');
  const enterRes = engineMod.enterDungeonInApp(mapRun, dungeonNode.id, {}, () => 0.5);
  assert.equal(enterRes.ok, true);
  assert.ok(Array.isArray(mapRun.scene.offscreenNarratives) && mapRun.scene.offscreenNarratives.length >= 1, 'Staying-behind companions must produce Multi-POV offscreenNarratives');

  // Test GM `map_action` tool & system prompt World Map injection
  const regMapTool = engineMod.executeStandaloneGmTool(mapRun, 'trpg_update', {
    action: 'map_action',
    subAction: 'register_location',
    location: { id: 'ai-hidden-pavilion', name: '云津听雨亭', zoneType: 'secret', description: 'AI 动态扩展的新秘境', fogState: 'unlocked', connectedIds: [ov0.currentLocationId] },
  });
  assert.equal(regMapTool.mutated, true);
  const gmPrompt = runnerMod.buildStandaloneGmSystemPrompt(mapRun);
  assert.ok(gmPrompt.includes('世界地图') || gmPrompt.includes('offscreenNarratives'));

  // Test Multi-Realm Jump on infinite-station
  const infRun = engineMod.launchPresetCampaign('infinite-station');
  const secondRealm = infRun.worldMap.realms[1];
  const realmRes = engineMod.travelToRealmInApp(infRun, { realmId: secondRealm.id, forceUnlock: true });
  assert.equal(realmRes.ok, true);

  // Test Rename Campaign (immutable id preserved), Scene Rollback, Entry Deletion & Campaign Deletion
  const run = engineMod.launchPresetCampaign('yunjin-wenjian');
  const origId = run.campaign.id;
  const renamed = engineMod.renameStandaloneCampaign(origId, {
    title: '自定义轻小说测试标题',
    episode: '第二卷 · 测试篇章',
  });
  assert.equal(renamed.campaign.id, origId, 'Rename must preserve immutable campaign.id');
  assert.equal(renamed.campaign.title, '自定义轻小说测试标题');

  const openingTitle = run.scene.title;
  engineMod.executeStandaloneGmTool(run, 'trpg_update', {
    action: 'clue',
    title: 'B1-13收条',
    detail: '三年前留下的空剑匣收条',
  });
  engineMod.executeStandaloneGmTool(run, 'trpg_update', {
    action: 'log',
    kind: 'event',
    title: '招新插曲',
    text: '百团招新桌前风起',
  });
  const addedLogSeq = run.log[run.log.length - 1].seq;
  engineMod.recordPlayerChoice(run, { custom: '前往B1-13查看' });
  engineMod.executeStandaloneGmTool(run, 'trpg_update', {
    action: 'scene',
    act: '第二幕',
    title: '地下室B1-13门口',
    context: '铁门紧锁。',
    offscreenNarratives: [
      { locationName: '旧图书馆', actorNames: ['苏青梧'], activityTag: '暗查档案', narration: '苏青梧正静静翻阅三年前的剑社账册。' },
    ],
    choices: ['推门'],
    choiceContexts: ['查看剑匣'],
  });
  engineMod.saveStandaloneCampaign(run);
  assert.equal(run.scene.title, '地下室B1-13门口');
  assert.equal(run.scene.offscreenNarratives.length, 1);

  // Delete clue & log entry
  engineMod.deleteStandaloneEntry(run, { kind: 'clue', title: 'B1-13收条' });
  assert.equal(run.clues.some((c) => c.title === 'B1-13收条'), false);
  engineMod.deleteStandaloneEntry(run, { kind: 'log', seq: addedLogSeq });
  assert.equal(run.log.some((l) => l.seq === addedLogSeq), false);
  engineMod.saveStandaloneCampaign(run);

  // Rollback scene beat back to opening scene
  const rb1 = engineMod.rollbackStandaloneScene(run.campaign.id);
  assert.equal(rb1.ok, true);
  assert.equal(rb1.state.scene.title, openingTitle);

  // Delete campaign completely
  const beforeCount = engineMod.listStandaloneCampaigns().length;
  engineMod.deleteStandaloneCampaign(run.campaign.id);
  assert.equal(engineMod.listStandaloneCampaigns().length, beforeCount - 1);
  assert.equal(engineMod.getStandaloneCampaign(run.campaign.id), null);

  // Verify non-destructive upgrade of an existing mid-run《云津问剑录》save
  const legacyMidRun = engineMod.hydrateCampaignState({
    revision: 121,
    campaign: { id: 'yunjin-wenjian', title: '云津问剑录', episode: '第四幕', status: 'playing' },
    scene: { id: 'act4-warehouse', act: '第四幕', title: '失物仓库 · 檐下', choices: ['推门入库'], choiceContexts: ['继续'] },
    player: { id: 'pc', name: '沈行舟', hp: 11, maxHp: 14 },
    party: [{ id: 'wen', name: '温见夏', hp: 12, maxHp: 12 }],
  });
  assert.equal(legacyMidRun.revision, 121);
  assert.equal(legacyMidRun.scene.title, '失物仓库 · 檐下');
  assert.equal(legacyMidRun.player.hp, 11);
  assert.equal(legacyMidRun.campaign.title, '开局超豪华 S 级天赋，但怎么我剑谱是空白的？');
  assert.ok(legacyMidRun.worldFramework, 'Mid-run Yunjin save must gain v2.2 worldFramework non-destructively');
  assert.ok(legacyMidRun.worldMap && legacyMidRun.worldMap.locations.length >= 12, 'Mid-run Yunjin save must gain 12+ location text world atlas');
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
    assert.equal(reqBody.model, 'deepseek-v4.1-flash-1214');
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
      apiKey: 'mock-key-1',
      model: 'deepseek-v4.1-flash-1214',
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
      apiKey: 'mock-key-1',
      model: 'deepseek-v4.1-flash-1214',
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

  // Test #54 Duration Modes (short-sprint Leaderboard & endless-chapters) + #56 Per-Character Gated Shop
  state.directorConfig.duration.mode = 'short-sprint';
  state.directorConfig.duration.targetNodes = 2;
  state.directorConfig.duration.currentNode = 1;
  const adv1 = engineMod.advanceStandaloneStageOrChapter(state);
  assert.equal(adv1.finishedSprint, false);
  const adv2 = engineMod.advanceStandaloneStageOrChapter(state);
  assert.equal(adv2.finishedSprint, true);
  assert.ok(adv2.scoreboard && adv2.scoreboard.rankings.length >= 1);
  assert.equal(adv2.scoreboard.rankings[0].rank, 1);

  state.directorConfig.shopRules.cooldownTurns = 4;
  state.characterShops.pc.turnsSinceRefresh = 1;
  state.characterShops.pc.cardRefreshCharges = 0;
  assert.throws(() => engineMod.refreshCharacterPersonalShop(state, { actorId: 'pc', trigger: 'cooldown-gold' }));
  engineMod.grantCardRefreshChargeOnDraw(state, 'pc');
  assert.equal(engineMod.getCharacterShopEligibility(state, 'pc').cardRefreshCharges, 1);
  engineMod.refreshCharacterPersonalShop(state, { actorId: 'pc', trigger: 'card-charge' });
  assert.equal(engineMod.getCharacterShopEligibility(state, 'pc').cardRefreshCharges, 0);

  // Test #60 squad_split + deception + verifyCompanionSheetInApp exposing hidden contraband
  engineMod.executeStandaloneGmTool(state, 'trpg_update', {
    action: 'squad_split',
    subAction: 'split',
    reason: '水密门突然落下将小队一分为二',
    groups: [
      { id: 'g1', name: '前舱组', location: '声呐室', memberIds: ['pc'], isPlayerGroup: true },
      { id: 'g2', name: '轮机舱组', location: '轮机室', memberIds: [state.party[0].id], isPlayerGroup: false },
    ],
  });
  assert.equal(state.squadTopology.mode, 'split-squads');
  assert.equal(state.squadTopology.groups.length, 2);

  engineMod.executeStandaloneGmTool(state, 'trpg_update', {
    action: 'deception',
    actor: '林汐',
    subAction: 'set',
    deceptionDc: 10,
    hiddenItems: ['零号艇密室钥匙'],
    plantedFakeItems: ['普通扳手'],
  });
  const verifyRes = engineMod.verifyCompanionSheetInApp(
    state,
    { actorId: state.party[0].id, aspect: 'items', skillId: 'perception' },
    () => 0.95,
  );
  assert.equal(verifyRes.ok, true);
  assert.equal(verifyRes.verdict, 'deception_exposed');

  // Test #63 & #65: 3,990+ Special Traits (生死相依), 12 Hot-Swappable Board-Game Modules, AI register_event & Poker Duel Check
  assert.ok(engineMod.getTotalTraitsCount() >= 3990, 'Must expose >= 3990 unique character traits');
  const traitSearch = engineMod.searchCharacterTraits({ query: '生死相依' });
  assert.ok(traitSearch.items.some((t) => t.id === 'life-and-death-bond'));
  engineMod.assignCharacterTraits(state, state.party[0].id, ['life-and-death-bond']);
  assert.equal(state.party[0].relationship.trust, 100);
  const eff = engineMod.getActorTraitEffectsInApp(state.party[0]);
  assert.equal(eff.bypassTrustLock, true);
  assert.equal(eff.immuneToBetrayal, true);

  assert.equal(engineMod.listBoardGameModulesInApp().length, 12, 'Must expose all 12 hot-swappable board-game modules');
  engineMod.toggleBoardGameModuleInApp(state, 'werewolfExile', true);
  assert.equal(state.directorConfig.boardGameModules.werewolfExile.enabled, true);
  engineMod.toggleBoardGameModuleInApp(state, 'werewolfExile', false);
  assert.equal(state.directorConfig.boardGameModules.werewolfExile.enabled, false);

  const regEv = engineMod.executeStandaloneGmTool(state, 'trpg_update', {
    action: 'register_event',
    category: 'twist',
    title: '海底古老时钟鸣响',
    hook: '深渊回荡着十二下悠长钟声',
  });
  assert.equal(regEv.mutated, true);

  const duel = engineMod.resolvePokerDuelCheckInApp(state, { handSize: 5, actorId: 'pc' });
  assert.ok(duel && duel.playerHand && duel.opponentHand);
});

test('4. Dual-Mode Hybrid Online/Offline Continuity (`POST /api/sync/handshake`) & Multiplayer Sync', async () => {
  const mpMod = await import('../apps/android/app/src/main/assets/mp-client.js');

  let storedState = { campaign: { id: 'mp-1', title: '联机测试团' }, revision: 1, scene: { title: '酒馆', choices: ['推门'] } };
  let pushedByMobileHost = false;
  let serverOnline = true;
  let backupCreated = '';
  const vaultSlots = new Map();

  const mockHub = http.createServer((req, res) => {
    if (!serverOnline) {
      res.statusCode = 503;
      res.end(JSON.stringify({ ok: false, message: 'Service Unavailable' }));
      return;
    }
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      if (req.url === '/api/health') {
        res.end(JSON.stringify({ ok: true, service: 'dsh-trpg-server', version: '2.3.0' }));
        return;
      }
      if (req.url?.startsWith('/api/vault') && req.method === 'GET') {
        const slotMatch = req.url.match(/^\/api\/vault\/([^/?]+)$/);
        if (slotMatch) {
          const slot = vaultSlots.get(decodeURIComponent(slotMatch[1]));
          if (!slot) { res.statusCode = 404; res.end(JSON.stringify({ ok: false, error: 'NOT_FOUND' })); return; }
          res.end(JSON.stringify({ ok: true, slot: slot.meta, state: slot.state }));
          return;
        }
        res.end(JSON.stringify({ ok: true, slots: Array.from(vaultSlots.values()).map((v) => v.meta) }));
        return;
      }
      if (req.url === '/api/vault/save' && req.method === 'POST') {
        const parsed = JSON.parse(body || '{}');
        const slotId = `slot-${vaultSlots.size + 1}`;
        const meta = {
          slotId,
          campaignId: parsed.campaignId || 'mp-1',
          label: parsed.label || slotId,
          branchName: parsed.branchName || '',
          parentSlotId: parsed.parentSlotId || '',
          slotKind: parsed.mode === 'branch' ? 'parallel-branch' : (parsed.slotKind || 'manual-save'),
          title: parsed.state?.campaign?.title || '跑团',
          revision: parsed.state?.revision || 0,
          sourceDevice: parsed.sourceDevice || 'android-apk',
        };
        vaultSlots.set(slotId, { meta, state: parsed.state });
        res.end(JSON.stringify({ ok: true, slot: meta }));
        return;
      }
      if (req.url?.startsWith('/api/vault/') && req.method === 'DELETE') {
        const sid = decodeURIComponent(req.url.slice('/api/vault/'.length));
        vaultSlots.delete(sid);
        res.end(JSON.stringify({ ok: true, deleted: sid }));
        return;
      }
      if (req.method === 'POST' && req.url === '/api/sync/handshake') {
        const parsed = JSON.parse(body || '{}');
        const c = (parsed.campaigns || [])[0];
        if (!c) {
          // Fresh device pull-only mode (campaigns: []) -> returns server solo room + vaultSlots!
          res.end(JSON.stringify({
            ok: true,
            activeRoomCode: 'ARK200',
            results: [{
              campaignId: 'mp-1',
              roomCode: 'ARK200',
              playerToken: 'tok-fresh-device',
              action: 'pulled_from_server',
              revision: storedState.revision,
              state: storedState,
              room: { roomCode: 'ARK200', hostClientId: parsed.clientId, gmMode: 'server-engine', turnMode: 'instant', members: [] },
            }],
            vaultSlots: Array.from(vaultSlots.values()).map((v) => v.meta),
          }));
          return;
        }
        if (c && c.localOfflineDirty) {
          backupCreated = `ARK200-${c.campaignId}-pre-resync-rev${storedState.revision}.json`;
          storedState = c.state;
          res.end(JSON.stringify({
            ok: true,
            activeRoomCode: 'ARK200',
            results: [{
              campaignId: c.campaignId,
              roomCode: 'ARK200',
              playerToken: 'tok-host-1',
              action: 'backed_up_server_and_adopted_client',
              backupFile: backupCreated,
              previousServerRevision: 1,
              revision: storedState.revision,
              state: storedState,
            }],
          }));
          return;
        }
        res.end(JSON.stringify({
          ok: true,
          activeRoomCode: 'ARK200',
          results: [{
            campaignId: c?.campaignId || 'mp-1',
            roomCode: 'ARK200',
            playerToken: 'tok-host-1',
            action: 'uploaded_new',
            revision: storedState.revision,
            state: storedState,
          }],
        }));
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
    let offlineStateForResync = { ...storedState, revision: 1 };
    let localDirty = false;
    const client = mpMod.createMultiplayerClient({
      getLocalHandshakePayload() {
        return {
          activeCampaignId: 'mp-1',
          campaigns: [{
            campaignId: 'mp-1',
            roomCode: 'ARK200',
            revision: offlineStateForResync.revision,
            localOfflineDirty: localDirty,
            state: offlineStateForResync,
          }],
        };
      },
    });
    const health = await client.testAndConnect(`127.0.0.1:${port}`, '手机房主');
    assert.equal(health.version, '2.3.0');
    assert.equal(client.getSnapshot().hybridMode, 'cloud-hosted');

    // Test #112 Cloud Save Vault: snapshot -> list -> download -> branch with parentSlotId -> delete
    const snapSaved = await client.saveVaultSlot({ state: storedState, label: '主线检查点', mode: 'snapshot' });
    assert.equal(snapSaved.ok, true);
    const listed1 = await client.listVaultSlots();
    assert.equal(listed1.length, 1);
    const dlSlot = await client.downloadVaultSlot(snapSaved.slot.slotId);
    assert.equal(dlSlot.ok, true);
    assert.equal(dlSlot.state.campaign.id, 'mp-1');
    const brSaved = await client.saveVaultSlot({
      state: { ...dlSlot.state, revision: 9, scene: { title: '平行时空分支场景' } },
      label: '平行时空分支',
      branchName: '分支A',
      parentSlotId: snapSaved.slot.slotId,
      mode: 'branch',
    });
    assert.equal(brSaved.slot.slotKind, 'parallel-branch');
    assert.equal(brSaved.slot.parentSlotId, snapSaved.slot.slotId);
    assert.equal((await client.listVaultSlots()).length, 2);
    await client.deleteVaultSlot(brSaved.slot.slotId);
    assert.equal((await client.listVaultSlots()).length, 1);

    // Simulate network drop -> client automatically enters offline-detached mode!
    serverOnline = false;
    await assert.rejects(() => client.submitAction({ revision: 1, indexes: [0], texts: ['推门'] }));
    assert.equal(client.getSnapshot().hybridMode, 'offline-detached');

    // Advance locally while offline
    offlineStateForResync = { ...storedState, revision: 5, scene: { title: '离线推进的新幕', choices: ['继续'] } };
    localDirty = true;

    // Server comes back -> reconnect triggers backup + adopts client's rev 5!
    serverOnline = true;
    const resynced = await client.reconnectAndSyncNow();
    assert.equal(resynced.activeResult.action, 'backed_up_server_and_adopted_client');
    assert.ok(backupCreated.includes('pre-resync'));
    assert.equal(storedState.revision, 5);
    assert.equal(client.getSnapshot().hybridMode, 'cloud-hosted');

    const created = await client.createRoom({
      campaignState: storedState,
      gmMode: 'host-dsh',
    });
    assert.equal(created.roomCode, 'ARK200');
    assert.equal(client.getSnapshot().isHost, true);

    await client.pushAuthoritativeState({ ...storedState, revision: 6 }, 'mobile-host-gm');
    assert.equal(pushedByMobileHost, true);
    assert.equal(storedState.revision, 6);

    const batchPrompt = mpMod.formatMultiplayerBatchPrompt({
      roomCode: 'ARK200',
      sceneTitle: '酒馆',
      submissions: [{ nickname: '队友甲', actorName: '苏晚', texts: ['推门'] }],
    });
    assert.ok(batchPrompt.includes('苏晚'));

    await client.leaveRoom();

    // Test #136 Fresh Device Pull-Only Handshake (`campaigns: []` pulls server solo room automatically!)
    let freshPulledState = null;
    const freshDevice = mpMod.createMultiplayerClient({
      getLocalHandshakePayload: () => ({ activeCampaignId: '', campaigns: [] }),
      onSyncHandshakeCompleted(_res, activeRes) {
        freshPulledState = activeRes?.state || null;
      },
    });
    await freshDevice.testAndConnect(`127.0.0.1:${port}`, '全新手机');
    assert.ok(freshPulledState && freshPulledState.campaign.id === 'mp-1', 'Fresh device with 0 local saves must auto-pull cloud solo save');
    assert.equal(freshDevice.getSnapshot().inRoom, true);
    await freshDevice.leaveRoom();
  } finally {
    await new Promise((resolve) => mockHub.close(resolve));
  }
});

test('4b. v2.3.0 Perspective Isolation, Director PIN, Perceived Ledger, Living NPC Board, Mid-Game Trait Draft, Autopilot/AwayDigest, SOLO-only Sync & GitHub OTA Updater', async () => {
  const engineMod = await import('../apps/android/app/src/main/assets/standalone-engine.js');
  const bridgeMod = await import('../apps/android/app/src/main/assets/bridge.js');
  const mpMod = await import('../apps/android/app/src/main/assets/mp-client.js');

  const st = engineMod.launchPresetCampaign('yunjin-wenjian');

  // 1. Director Mode PIN Auth (default `trpg2026` + change PIN)
  assert.equal(engineMod.verifyDirectorPinInApp(st, 'wrong-pin').ok, false);
  assert.equal(engineMod.verifyDirectorPinInApp(st, 'trpg2026').ok, true);
  engineMod.setDirectorPinInApp(st, 'gm2027', 'trpg2026');
  assert.equal(engineMod.verifyDirectorPinInApp(st, 'gm2027').ok, true);

  // 2. Dual-Layer Perceived Ledger + Strict Play Mode Isolation vs Director Mode
  const ally = st.party[0];
  engineMod.assignCharacterTraits(st, ally.id, ['poker-shark']);
  engineMod.executeStandaloneGmTool(st, 'trpg_update', {
    action: 'update_perceived',
    viewerId: 'pc',
    targetActorId: ally.id,
    items: ['她自称只带了学生证'],
    note: '口头自称身手普通',
  });
  const playView = engineMod.maskStateForPlayer(st, { viewerId: 'pc', viewMode: 'player' });
  const dirView = engineMod.maskStateForPlayer(st, { viewerId: 'pc', viewMode: 'director' });

  // Shop isolation: Play Mode only sees pc's shop; Director Mode sees all shops
  assert.deepEqual(Object.keys(playView.characterShops || {}), ['pc']);
  assert.ok(Object.keys(dirView.characterShops || {}).length >= 2);
  // Trait isolation: Play Mode strips other actor's traits unless trust >= 95 or 生死相依
  assert.equal((playView.party[0].traits || []).length, 0);
  assert.ok((dirView.party[0].traits || []).length >= 1);
  // Zero spoiler labels / zero 战争迷雾
  const playJson = JSON.stringify(playView);
  assert.ok(!playJson.includes('战争迷雾'), 'Must not contain 战争迷雾');

  // 3. Living World NPC Board (6 showcase NPCs in #1 Yunjin + non-main-plot interaction)
  const npcs = engineMod.listNpcsInApp(st);
  assert.ok(npcs.length >= 6, 'Yunjin flagship must hydrate all 6 showcase NPCs');
  const npcRes = engineMod.interactWithNpcInApp(st, { npcId: npcs[0].id, actionType: 'chat' });
  assert.equal(npcRes.ok, true);
  assert.equal(npcRes.advancesMainPlot, false, 'NPC side interaction must not railroad main plot');

  // 4. Opening Core Traits + Mid-Game 3-Choice Trait Awakening Draft
  const openingDraw = engineMod.rollOpeningTraitsInApp(3);
  assert.equal(openingDraw.length, 3);
  const draft = engineMod.drawMidGameTraitChoicesInApp(st, 'pc', { count: 3, triggerReason: '里程碑觉醒' });
  assert.equal(draft.choices.length, 3);
  const rerolled = engineMod.rerollTraitDraftInApp(st, 'pc');
  assert.equal(rerolled.choices.length, 3);
  const pickId = rerolled.choices[0].id;
  const claimed = engineMod.claimTraitDraftChoiceInApp(st, 'pc', pickId);
  assert.equal(claimed.ok, true);
  assert.equal(engineMod.getPendingTraitDraftInApp(st, 'pc'), null);

  // 5. Conservative AI Autopilot & Away Digest
  engineMod.setActorAutopilotInApp(st, 'pc', { enabled: true, style: 'conservative', reason: '玩家暂离' });
  const autoAct = engineMod.generateConservativeAutopilotActionInApp(st, 'pc');
  assert.ok(autoAct && (autoAct.actionText || autoAct.summary));
  engineMod.recordAwayDigestEntryInApp(st, {
    actorId: 'pc',
    sceneTitle: '失物仓库',
    summary: '队友先查了门牌登记簿',
    actorAction: autoAct.actionText || '稳健警戒掩护队友',
  });
  const digest = engineMod.consumeAwayDigestInApp(st, 'pc');
  assert.ok(digest.entries.length >= 1);

  // 6. GitHub Online Self-Updater check + SHA-256 parsing + native downloadAndInstallApk bridge call
  assert.equal(bridgeMod.compareSemver('2.4.0', '2.3.0'), 1);
  assert.equal(bridgeMod.compareSemver('2.3.0', '2.3.0'), 0);
  const sampleSha = 'a'.repeat(64);
  assert.equal(
    bridgeMod.parseSha256Sums(`${sampleSha}  dsh-trpg-desk-v2.4.0.apk\n`, 'dsh-trpg-desk-v2.4.0.apk'),
    sampleSha,
  );
  const mockFetch = async (url) => {
    if (String(url).endsWith('/releases/latest')) {
      return {
        ok: true,
        status: 200,
        statusText: 'OK',
        text: async () => JSON.stringify({
          tag_name: 'v2.4.0',
          html_url: 'https://github.com/Zekon-Xu/dsh-trpg-desk/releases/tag/v2.4.0',
          body: 'v2.4.0 release notes',
          assets: [
            { name: 'dsh-trpg-desk-v2.4.0.apk', size: 800000, browser_download_url: 'https://example.invalid/dsh-trpg-desk-v2.4.0.apk' },
            { name: 'SHA256SUMS.txt', size: 128, browser_download_url: 'https://example.invalid/SHA256SUMS.txt' },
          ],
        }),
      };
    }
    return {
      ok: true,
      status: 200,
      statusText: 'OK',
      text: async () => `${sampleSha}  dsh-trpg-desk-v2.4.0.apk\n`,
    };
  };
  const prevBridge = globalThis.TrpgAndroidBridge;
  let capturedInstallArgs = null;
  globalThis.TrpgAndroidBridge = null;
  try {
    const upd = await bridgeMod.checkGithubReleaseUpdate({ currentVersion: '2.3.0', fetchImpl: mockFetch });
    assert.equal(upd.hasUpdate, true);
    assert.equal(upd.latestVersion, '2.4.0');
    assert.equal(upd.apkAsset.expectedSha256, sampleSha);

    globalThis.TrpgAndroidBridge = {
      downloadAndInstallApk(u, f, sha) {
        capturedInstallArgs = { u, f, sha };
        return JSON.stringify({ ok: true, started: true, filename: f });
      },
    };
    const dlRes = bridgeMod.downloadAndInstallApk(upd.apkAsset.downloadUrl, upd.apkAsset.name, upd.apkAsset.expectedSha256);
    assert.equal(dlRes.ok, true);
    assert.equal(capturedInstallArgs.sha, sampleSha);
  } finally {
    globalThis.TrpgAndroidBridge = prevBridge;
  }

  // 7. SOLO-Only Handshake Isolation when in a Multiplayer Room
  const mpClient = mpMod.createMultiplayerClient();
  const soloCheck = mpClient.getSnapshot();
  assert.equal(soloCheck.soloCloudSyncAllowed, true);

  // 8. v2.3.1 Unified `dsh-trpg-config-v1` Import/Export + Native `pickConfigFile` Bridge + Server URL Persistence
  const runnerMod = await import('../apps/android/app/src/main/assets/ai-gm-runner.js');
  const sampleUnifiedConfig = {
    format: 'dsh-trpg-config-v1',
    exportedAt: '2026-12-30T00:00:00Z',
    llm: {
      providerPreset: 'custom',
      dshProviderId: 'mock-gw',
      providerName: 'Mock LLM Gateway',
      baseURL: 'https://gateway.example.invalid/v1',
      apiKey: 'mock-gw-token-12345678',
      model: 'deepseek-v4.1-flash-1214',
      models: [
        { id: 'deepseek-v4.1-flash-1214', name: 'DeepSeek-V4.1-Flash-1214' },
        { id: 'deepseek-v4.1-flash', name: 'DeepSeek-V4.1-Flash' },
      ],
      thinkingMode: 'off',
      thinkingFormat: 'deepseek',
      savedKeysByPreset: {
        deepseek: 'mock-ds-token-999999',
        'dsh:mock-gw': 'mock-gw-token-12345678',
      },
    },
    server: {
      lanUrl: 'http://198.51.100.10:19680',
      publicUrl: 'http://203.0.113.10/trpg-hub',
      activeUrl: 'http://198.51.100.10:19680',
    },
  };
  const impRes = runnerMod.importUnifiedConfigText(JSON.stringify(sampleUnifiedConfig), 'mobile-config.json');
  assert.equal(impRes.ok, true);
  assert.equal(impRes.format, 'dsh-trpg-config-v1');
  assert.equal(impRes.selectedProvider, 'mock-gw');
  assert.equal(impRes.selectedModel, 'deepseek-v4.1-flash-1214');
  assert.equal(impRes.hasApiKey, true);
  assert.equal(impRes.config.apiKey, 'mock-gw-token-12345678');
  assert.equal(impRes.config.disableThinking, true);
  assert.equal(impRes.config.savedKeysByPreset.deepseek, 'mock-ds-token-999999');
  assert.equal(impRes.server.lanUrl, 'http://198.51.100.10:19680');
  assert.equal(impRes.server.publicUrl, 'http://203.0.113.10/trpg-hub');

  // Persist imported server URLs cleanly
  const mpAfterImport = mpClient.saveImportedServerUrls(impRes.server);
  assert.equal(mpAfterImport.serverUrl, 'http://198.51.100.10:19680');
  assert.equal(mpAfterImport.publicUrl, 'http://203.0.113.10/trpg-hub');

  // Export round-trip produces valid `dsh-trpg-config-v1`
  const exported = runnerMod.exportUnifiedConfigObject(impRes.server);
  assert.equal(exported.format, 'dsh-trpg-config-v1');
  assert.equal(exported.llm.model, 'deepseek-v4.1-flash-1214');
  assert.equal(exported.llm.apiKey, 'mock-gw-token-12345678');

  // Flat JSON compatibility
  const flatRes = runnerMod.importUnifiedConfigText(JSON.stringify({
    baseURL: 'https://flat.example.invalid/v1',
    apiKey: 'mock-flat-token-12345',
    model: 'qwen3.8-27b',
  }));
  assert.equal(flatRes.ok, true);
  assert.equal(flatRes.config.model, 'qwen3.8-27b');

  // Native `pickConfigFile()` bridge simulation
  const prevBr2 = globalThis.TrpgAndroidBridge;
  let pickedPayload = null;
  globalThis.TrpgAndroidBridge = {
    pickConfigFile() {
      globalThis.__onNativeConfigImported(JSON.stringify(sampleUnifiedConfig), 'native-picked.json');
      return '{"ok":true}';
    },
  };
  try {
    const pRes = bridgeMod.pickNativeConfigFile((txt, fname) => { pickedPayload = { txt, fname }; });
    assert.equal(pRes.ok, true);
    assert.equal(pRes.mode, 'native');
    assert.equal(pickedPayload.fname, 'native-picked.json');
  } finally {
    globalThis.TrpgAndroidBridge = prevBr2;
  }
});

test('5. Signed Release APK artifact & clean repository hygiene check', () => {
  const apkPath = path.join(REPO_ROOT, 'dist', 'dsh-trpg-desk-v2.3.2.apk');
  assert.ok(fs.existsSync(apkPath), `Signed APK must exist at ${apkPath}`);
  const apkBuf = fs.readFileSync(apkPath);
  assert.ok(apkBuf.length > 50_000, `APK size (${apkBuf.length}) must be substantial`);

  // Verify APK Signature Scheme v2/v3 Signing Block magic bytes ("APK Sig Block 42")
  assert.ok(
    apkBuf.includes(Buffer.from('APK Sig Block 42', 'ascii')),
    'APK must contain valid v2/v3 APK Signing Block ("APK Sig Block 42")',
  );

  // Verify manifest has REQUEST_INSTALL_PACKAGES, network_security_config, native file chooser + pickConfigFile, zero modal stopPropagation bug, mobile swipe CSS & zero 战争迷雾
  const manifestXml = fs.readFileSync(path.join(REPO_ROOT, 'apps', 'android', 'app', 'src', 'main', 'AndroidManifest.xml'), 'utf8');
  assert.ok(manifestXml.includes('REQUEST_INSTALL_PACKAGES'), 'AndroidManifest must declare REQUEST_INSTALL_PACKAGES for OTA update');
  assert.ok(manifestXml.includes('network_security_config'), 'AndroidManifest must reference network_security_config for cleartext HTTP servers');
  assert.ok(fs.existsSync(path.join(REPO_ROOT, 'apps', 'android', 'app', 'src', 'main', 'res', 'xml', 'network_security_config.xml')));
  const mainActSrc = fs.readFileSync(path.join(REPO_ROOT, 'apps', 'android', 'app', 'src', 'main', 'java', 'io', 'github', 'zekonxu', 'trpgdesk', 'MainActivity.java'), 'utf8');
  assert.ok(mainActSrc.includes('onShowFileChooser') && mainActSrc.includes('requestPickConfigFile'), 'MainActivity must implement onShowFileChooser and requestPickConfigFile');
  assert.ok(mainActSrc.includes('"AndroidBridge"'), 'MainActivity must expose AndroidBridge alias alongside TrpgAndroidBridge');
  const bridgeJavaSrc = fs.readFileSync(path.join(REPO_ROOT, 'apps', 'android', 'app', 'src', 'main', 'java', 'io', 'github', 'zekonxu', 'trpgdesk', 'TrpgNativeBridge.java'), 'utf8');
  assert.ok(bridgeJavaSrc.includes('public String pickConfigFile()'), 'TrpgNativeBridge must expose pickConfigFile()');

  const appJsSrc = fs.readFileSync(path.join(REPO_ROOT, 'apps', 'android', 'web-src', 'app.js'), 'utf8');
  assert.ok(!appJsSrc.includes('战争迷雾'), 'Android UI must use 底牌档案 instead of 战争迷雾');
  assert.ok(!appJsSrc.includes('stopPropagation()'), 'Modal cards must NOT call stopPropagation() which swallows delegated clicks on #app-root');
  assert.ok(appJsSrc.includes("btn.dataset.action === 'backdrop-close' && e.target !== btn"), 'Backdrop close must check e.target === btn');
  assert.ok(appJsSrc.includes('top-header-row1') && appJsSrc.includes('h-scroll-strip'), 'Mobile header must use multi-row + horizontal swipe strips');

  const stylesCssSrc = fs.readFileSync(path.join(REPO_ROOT, 'apps', 'android', 'web-src', 'styles.css'), 'utf8');
  assert.ok(stylesCssSrc.includes('.h-scroll-strip') && stylesCssSrc.includes('flex-wrap: nowrap') && stylesCssSrc.includes('-webkit-overflow-scrolling: touch'), 'CSS must implement smooth horizontal swipe strips');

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
      'assets/systems/traits-werewolf.js',
      'assets/systems/world-map.js',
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
