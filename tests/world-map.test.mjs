import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  WORLD_MAP_VERSION,
  ZONE_TYPES,
  FOG_STATES,
  MAP_TOPOLOGIES,
  INVITE_APPROACHES,
  LOCATION_ACTION_KINDS,
  GENRE_WORLD_TEMPLATES,
  inferGenreKey,
  buildWorldMapForGenre,
  ensureWorldMap,
  getWorldMapOverview,
  travelToLocation,
  travelToRealm,
  unlockRealm,
  unlockLocationFog,
  exploreCurrentLocation,
  restAtHome,
  registerMapLocation,
  moveActorToLocation,
  performLocationAction,
  inviteCompanionToDungeon,
  enterDungeon,
  returnToBase,
  simulateOffscreenCompanions,
  normalizeOffscreenNarratives,
  compileWorldMapPrompt,
  applyWorldMapAction,
} from '../packages/dsh-trpg-desk/systems/world-map.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const MODULE_PATH = path.resolve(__dirname, '..', 'packages', 'dsh-trpg-desk', 'systems', 'world-map.js');

function makeSeqRng(values) {
  let idx = 0;
  return () => {
    const v = values[idx % values.length];
    idx += 1;
    return v;
  };
}

function makeYunjinState() {
  return {
    revision: 121,
    worldDay: 1,
    clock: { day: 1, label: '第 1 日 · 傍晚' },
    campaign: {
      id: 'run-yunjin-121',
      presetId: 'yunjin-wenjian',
      title: '开局超豪华 S 级天赋，但怎么我剑谱是空白的？',
      genreTag: '青春剑道',
    },
    economy: {
      currencyName: '社团经费',
      currencySymbol: '元',
      balance: 200,
      totalEarned: 200,
      totalSpent: 0,
      ledger: [],
    },
    progression: {
      level: 4,
      skills: [
        { id: 'yj-first-word', name: '先声夺人', level: 3, bonus: 3 },
        { id: 'yj-array-observe', name: '观势望气', level: 2, bonus: 2 },
      ],
    },
    scene: {
      id: 'sc-1',
      title: '旧操场百团广场',
      goal: '招新并寻回听雨剑',
    },
    player: {
      id: 'pc',
      name: '沈行舟',
      hp: 8,
      maxHp: 14,
      qi: 2,
      maxQi: 6,
      attributes: { 根骨: 10, 身法: 12, 悟性: 14, 心性: 16 },
      lifeStatus: 'active',
    },
    party: [
      {
        id: 'wen-jianxia',
        name: '温见夏',
        hp: 10,
        maxHp: 16,
        lifeStatus: 'active',
        faction: 'ally',
        relationship: { affinity: 45, trust: 45, stage: '熟稔', assistBonus: 2, memories: [] },
        traits: [],
      },
      {
        id: 'su-qingwu',
        name: '苏青梧',
        hp: 12,
        maxHp: 12,
        lifeStatus: 'active',
        faction: 'ally',
        relationship: { affinity: 30, trust: 60, stage: '信任', assistBonus: 2, memories: [] },
        traits: [],
      },
      {
        id: 'zhao-keyin',
        name: '赵可茵',
        hp: 12,
        maxHp: 12,
        lifeStatus: 'active',
        faction: 'ally',
        relationship: { affinity: 20, trust: 20, stage: '在意', assistBonus: 1, memories: [] },
        traits: [],
      },
    ],
    clues: [],
    log: [],
  };
}

test('1. Zero-dependency self-contained ES module portability & constants', () => {
  const src = fs.readFileSync(MODULE_PATH, 'utf8');
  assert.equal(/from\s+['"]node:/.test(src), false, 'Must not import node:* modules');
  assert.equal(/^\s*import\s+/m.test(src), false, 'Must be 100% self-contained with zero imports');
  assert.equal(WORLD_MAP_VERSION, '2.2.0');
  assert.ok(ZONE_TYPES.home && ZONE_TYPES.daily && ZONE_TYPES.hub && ZONE_TYPES.dungeon && ZONE_TYPES.secret);
  assert.ok(FOG_STATES.unlocked && FOG_STATES.rumored && FOG_STATES.hidden);
  assert.ok(MAP_TOPOLOGIES['fog-open-world'] && MAP_TOPOLOGIES['multi-realm']);
  assert.ok(INVITE_APPROACHES.affinity && INVITE_APPROACHES.trust && INVITE_APPROACHES.aura && INVITE_APPROACHES.reward);
  assert.ok(LOCATION_ACTION_KINDS.includes('explore') && LOCATION_ACTION_KINDS.includes('realm_jump'));
});

test('2. Curated 14-location Yunjin atlas & non-linear fog-open-world initial state', () => {
  const state = makeYunjinState();
  const wm = ensureWorldMap(state);

  assert.equal(wm.genreKey, 'yunjin-wenjian');
  assert.equal(wm.mapTopology, 'fog-open-world');
  assert.equal(wm.locations.length, 14, 'Yunjin atlas must contain exactly 14 curated locations');

  const expectedNames = [
    '沈行舟宿舍',
    '温见夏宿舍',
    'B1-13藏锋活动室',
    '旧操场百团广场',
    '二食堂三楼',
    '旧图书馆阅览室',
    '后街灵物坊市',
    '学生活动中心301',
    '失物招领处窗口',
    '无尽失物深库',
    '旧钟楼封印塔',
    '云津医院旧后门',
    '天枢剑社道场',
    '后山竹林秘径',
  ];
  const actualNames = wm.locations.map((l) => l.name);
  for (const nm of expectedNames) {
    assert.ok(actualNames.includes(nm), `Expected Yunjin location "${nm}"`);
  }

  // Initial fog-of-war should have 4-5 unlocked, several rumored, several hidden
  assert.equal(wm.explorationStats.unlockedCount, 5);
  assert.ok(wm.explorationStats.rumoredCount >= 4);
  assert.ok(wm.explorationStats.hiddenCount >= 3);
  assert.equal(wm.explorationStats.totalCount, 14);

  // Verify non-linear graph connectivity (all 14 nodes reachable from start via BFS)
  const visited = new Set([wm.currentLocationId]);
  const queue = [wm.currentLocationId];
  const byId = new Map(wm.locations.map((l) => [l.id, l]));
  while (queue.length > 0) {
    const cur = queue.shift();
    for (const nb of byId.get(cur).connectedIds) {
      if (!visited.has(nb)) {
        visited.add(nb);
        queue.push(nb);
      }
    }
  }
  assert.equal(visited.size, 14, 'All 14 locations must be connected in a non-linear graph');

  // Verify actorHomes & actorLocations initialized
  assert.equal(wm.actorHomes.pc, 'yj-shen-dorm');
  assert.equal(wm.actorHomes['wen-jianxia'], 'yj-wen-dorm');
  assert.equal(wm.actorLocations.pc, 'yj-old-field');

  // Every location has structured interactive actions
  for (const loc of wm.locations) {
    assert.ok(Array.isArray(loc.actions) && loc.actions.length >= 2, `Location ${loc.id} must have interactive actions`);
    assert.equal(loc.discovered, loc.fogState === 'unlocked');
  }
});

test('3. All 28 genres + custom AI-forged worlds produce 14-16 interconnected locations (both fog-open-world & multi-realm)', () => {
  const allPresetIds = [
    'yunjin-wenjian', 'infinite-station', 'eerie-revival', 'doomsday-train',
    'xianxia-farming', 'cozy-retirement', 'urban-romance', 'cyberpunk-edge',
    'cthulhu-1928', 'manor-mystery', 'sword-sect', 'space-opera',
    'fantasy-dungeon', 'wuxia-inn', 'campus-occult', 'palace-intrigue',
    'steampunk-airship', 'monster-tamer', 'ark-royale', 'tang-detective',
    'villain-rewrite', 'blood-moon-werewolf', 'clocktower-cathedral',
    'avalon-roundtable', 'sanguo-stratagem', 'vegas-gambit',
    'tycoon-archipelago', 'spire-labyrinth',
  ];

  for (const pid of allPresetIds) {
    const fakeState = {
      campaign: { id: `run-${pid}`, presetId: pid, title: `剧本 ${pid}` },
      player: { id: 'pc', name: '主角' },
      party: [{ id: 'a1', name: '同伴甲', lifeStatus: 'active' }],
    };
    const wm = buildWorldMapForGenre(fakeState);
    assert.ok(wm.locations.length >= 14 && wm.locations.length <= 16, `${pid} should have 14-16 locations, got ${wm.locations.length}`);
    assert.ok(wm.locations.some((l) => l.zoneType === 'home'), `${pid} needs home`);
    assert.ok(wm.locations.some((l) => l.zoneType === 'daily' || l.zoneType === 'hub'), `${pid} needs daily/hub`);
    assert.ok(wm.locations.filter((l) => l.zoneType === 'dungeon').length >= 3, `${pid} needs >= 3 dungeons`);
    assert.ok(wm.locations.some((l) => l.zoneType === 'secret'), `${pid} needs secret zone`);
  }

  // Multi-realm checks for infinite-station, space-opera, spire-labyrinth
  for (const mrId of ['infinite-station', 'space-opera', 'spire-labyrinth']) {
    const wm = buildWorldMapForGenre({ campaign: { presetId: mrId, title: mrId }, player: { id: 'pc', name: '主角' }, party: [] });
    assert.equal(wm.mapTopology, 'multi-realm', `${mrId} must use multi-realm topology`);
    assert.ok(wm.realms.length >= 4, `${mrId} must have >= 4 realms`);
    assert.ok(wm.realms.some((r) => r.unlocked) && wm.realms.some((r) => !r.unlocked), `${mrId} must have both unlocked & locked realms`);
  }

  // Brand-new AI-forged world fallback
  const customState = {
    campaign: { id: 'custom-meow', title: '星际猫咪烘焙帝国' },
    player: { id: 'pc', name: '奶糖' },
    party: [{ id: 'ally-cat', name: '布偶猫骑士', lifeStatus: 'active' }],
  };
  assert.equal(inferGenreKey({ campaign: { title: '开局超豪华 S 级天赋，但怎么我剑谱是空白的？' } }), 'yunjin-wenjian');
  const customWm = ensureWorldMap(customState);
  assert.equal(customWm.locations.length, 14);
  assert.ok(customWm.worldTitle.includes('星际猫咪烘焙帝国'));
});

test('4. Fog exploration, unlockLocationFog, multi-realm travelToRealm & unlockRealm', () => {
  const state = makeYunjinState();
  ensureWorldMap(state);

  // Hidden dungeon cannot be traveled to directly without unlocking
  const blocked = travelToLocation(state, { destinationId: 'yj-bell-tower' });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.code, 'LOCATION_HIDDEN');

  // Explore current location (yj-old-field) lifts fog on an adjacent rumored node
  const beforeUnlocked = state.worldMap.explorationStats.unlockedCount;
  const expRes = exploreCurrentLocation(state, makeSeqRng([0.1]));
  assert.equal(expRes.ok, true);
  assert.equal(expRes.newlyUnlockedIds.length, 1);
  assert.equal(state.worldMap.explorationStats.unlockedCount, beforeUnlocked + 1);

  // Explicit unlockLocationFog on yj-lost-window turns hidden neighbor yj-lost-vault into rumored!
  const unWin = unlockLocationFog(state, 'yj-lost-window', '打听到周伯窗口');
  assert.equal(unWin.ok, true);
  assert.ok(unWin.newlyRumoredIds.includes('yj-lost-vault'));
  const vault = state.worldMap.locations.find((l) => l.id === 'yj-lost-vault');
  assert.equal(vault.fogState, 'rumored');

  // Now traveling to rumored yj-lost-vault succeeds and auto-unlocks it!
  const trVault = travelToLocation(state, { destinationId: 'yj-lost-vault' });
  assert.equal(trVault.ok, true);
  assert.equal(trVault.fogUnlocked, true);
  assert.equal(vault.fogState, 'unlocked');
  assert.equal(vault.discovered, true);

  // Multi-realm unlockRealm & travelToRealm
  const infState = {
    campaign: { presetId: 'infinite-station', title: '终焉轮回站' },
    player: { id: 'pc', name: '郑吒' },
    party: [{ id: 'a1', name: '楚轩', lifeStatus: 'active' }],
    log: [],
  };
  ensureWorldMap(infState);

  const lockedJump = travelToRealm(infState, { realmId: 'realm-skycity' });
  assert.equal(lockedJump.ok, false);
  assert.equal(lockedJump.code, 'REALM_LOCKED');

  const unlockedRealm = unlockRealm(infState, 'realm-skycity', '缴获浮空城坐标密钥');
  assert.equal(unlockedRealm.ok, true);
  assert.equal(unlockedRealm.changed, true);

  const okJump = travelToRealm(infState, { realmId: 'realm-skycity' });
  assert.equal(okJump.ok, true);
  assert.equal(infState.worldMap.currentRealmId, 'realm-skycity');
  assert.equal(infState.worldMap.currentLocationId, 'inf-sky-dock');
});

test('5. Travel, restAtHome (full recovery + worldDay advance), performLocationAction & registerMapLocation', () => {
  const state = makeYunjinState();
  ensureWorldMap(state);

  // Travel to 二食堂三楼 and treat companions (social action with costGold=24)
  const tr = travelToLocation(state, { destinationId: 'yj-canteen-3f', bringLocalCompanions: true });
  assert.equal(tr.ok, true);
  assert.equal(state.worldMap.currentLocationId, 'yj-canteen-3f');

  const prevBalance = state.economy.balance;
  const prevAff = state.party[0].relationship.affinity;
  const socialRes = performLocationAction(state, {
    locationId: 'yj-canteen-3f',
    actionId: 'act-yj-canteen-treat',
  });
  assert.equal(socialRes.ok, true);
  assert.equal(state.economy.balance, prevBalance - 24);
  assert.ok(state.party[0].relationship.affinity > prevAff, 'Treating at canteen boosts companion affinity');

  // Rest at home recovers HP/Qi and advances worldDay
  assert.equal(state.player.hp, 8);
  assert.equal(state.player.qi, 2);
  const restRes = restAtHome(state, { actorId: 'pc' });
  assert.equal(restRes.ok, true);
  assert.equal(restRes.homeLocationId, 'yj-shen-dorm');
  assert.equal(state.player.hp, 14);
  assert.equal(state.player.qi, 6);
  assert.equal(state.worldDay, 2);
  assert.equal(state.worldMap.currentLocationId, 'yj-shen-dorm');

  // Dynamically register a new map location (AI GM map_action)
  const regRes = registerMapLocation(state, {
    id: 'yj-rain-alley',
    name: '雨夜听剑长巷',
    zoneType: 'secret',
    region: '校外老街',
    dangerStars: 3,
    description: '只有落雨的子夜才会显现的青石长巷，巷尾挂着一盏古剑灯笼。',
    connectedIds: ['yj-backstreet-market'],
  });
  assert.equal(regRes.ok, true);
  assert.equal(regRes.created, true);
  assert.equal(state.worldMap.locations.length, 15);
  const market = state.worldMap.locations.find((l) => l.id === 'yj-backstreet-market');
  assert.ok(market.connectedIds.includes('yj-rain-alley'), 'Bi-directional link added automatically');
});

test('6. inviteCompanionToDungeon: 生死相依/blood-oath auto-accept AND affinity/trust/aura/reward rolls', () => {
  const state = makeYunjinState();
  ensureWorldMap(state);

  // Give 温见夏 「生死相依」 trait -> autoAccepted even with roll=0.0!
  state.party[0].traits = [
    {
      id: 'life-and-death-bond',
      name: '生死相依',
      effects: { bypassTrustLock: true, immuneToBetrayal: true, trustFloor: 100 },
    },
  ];
  const autoRes = inviteCompanionToDungeon(
    state,
    { targetActorId: 'wen-jianxia', destinationId: 'yj-bell-tower', approach: 'trust' },
    makeSeqRng([0.0]),
  );
  assert.equal(autoRes.ok, true);
  assert.equal(autoRes.accepted, true);
  assert.equal(autoRes.autoAccepted, true);
  assert.ok(autoRes.squadIds.includes('wen-jianxia'));

  // Give 苏青梧 blood-oath-allies string ID -> autoAccepted too!
  state.party[1].traits = ['blood-oath-allies'];
  const oathRes = inviteCompanionToDungeon(
    state,
    { targetActorId: 'su-qingwu', destinationId: 'yj-bell-tower', approach: 'affinity' },
    makeSeqRng([0.0]),
  );
  assert.equal(oathRes.ok, true);
  assert.equal(oathRes.accepted, true);
  assert.equal(oathRes.autoAccepted, true);
  assert.ok(oathRes.squadIds.includes('su-qingwu'));

  // Remove traits from 苏青梧 and test normal DC check (yj-lost-vault dangerStars=3 -> DC = 16)
  state.party[1].traits = [];
  // Low roll (0.0 -> roll=1) + trust(60)/15=4 -> total=5 < 16 -> fails!
  const failTrust = inviteCompanionToDungeon(
    state,
    { targetActorId: 'su-qingwu', destinationId: 'yj-lost-vault', approach: 'trust' },
    makeSeqRng([0.0]),
  );
  assert.equal(failTrust.ok, true);
  assert.equal(failTrust.accepted, false);
  assert.equal(failTrust.autoAccepted, false);
  assert.equal(failTrust.dc, 16);
  assert.equal(failTrust.roll, 1);
  assert.equal(failTrust.total, 5);
  assert.equal(failTrust.squadIds.includes('su-qingwu'), false);

  // High roll (0.75 -> roll=16) + trust bonus 4 = 20 >= 16 -> succeeds!
  const passTrust = inviteCompanionToDungeon(
    state,
    { targetActorId: 'su-qingwu', destinationId: 'yj-lost-vault', approach: 'trust' },
    makeSeqRng([0.75]),
  );
  assert.equal(passTrust.ok, true);
  assert.equal(passTrust.accepted, true);
  assert.equal(passTrust.total, 20);
  assert.ok(passTrust.squadIds.includes('su-qingwu'));

  // Aura approach on 赵可茵: pc has 心性 16 (+4), 先声夺人 Lv3 (+3), level 4 (+2) => modifier = 9!
  // roll=0.4 -> 9, total = 18 >= 16 -> succeeds!
  const passAura = inviteCompanionToDungeon(
    state,
    { targetActorId: 'zhao-keyin', destinationId: 'yj-lost-vault', approach: 'aura', customPitch: '事关听雨剑，唯有你的银针能兜底！' },
    makeSeqRng([0.4]),
  );
  assert.equal(passAura.ok, true);
  assert.equal(passAura.accepted, true);
  assert.equal(passAura.approach, 'aura');
  assert.ok(passAura.modifier >= 7);
  assert.ok(passAura.squadIds.includes('zhao-keyin'));

  // Reward approach deducts goldOffer when accepted (and fails if goldOffer > balance)
  const poorReward = inviteCompanionToDungeon(
    state,
    { targetActorId: 'zhao-keyin', destinationId: 'yj-bell-tower', approach: 'reward', goldOffer: 9999 },
    makeSeqRng([0.9]),
  );
  assert.equal(poorReward.ok, false);
  assert.equal(poorReward.code, 'INSUFFICIENT_FUNDS');

  const balBefore = state.economy.balance;
  const okReward = inviteCompanionToDungeon(
    state,
    { targetActorId: 'zhao-keyin', destinationId: 'yj-bell-tower', approach: 'reward', goldOffer: 120 },
    makeSeqRng([0.75]), // roll=16 + floor(120/30)=4 => 20 >= DC 18
  );
  assert.equal(okReward.ok, true);
  assert.equal(okReward.accepted, true);
  assert.equal(state.economy.balance, balBefore - 120);
});

test('7. enterDungeon squad movement, squadTopology split, returnToBase & offscreenNarratives', () => {
  const state = makeYunjinState();
  ensureWorldMap(state);

  // Invite ONLY 温见夏 (via 生死相依) to 无尽失物深库; 苏青梧 & 赵可茵 stay behind!
  state.party[0].traits = [{ id: 'life-and-death-bond', name: '生死相依', effects: { bypassTrustLock: true } }];
  inviteCompanionToDungeon(state, { targetActorId: 'wen-jianxia', destinationId: 'yj-lost-vault', approach: 'affinity' });

  const enterRes = enterDungeon(state, 'yj-lost-vault', {}, makeSeqRng([0.1, 0.2, 0.7]));
  assert.equal(enterRes.ok, true);
  assert.deepEqual(enterRes.squadIds, ['pc', 'wen-jianxia']);
  assert.deepEqual(enterRes.stayingBehindIds.sort(), ['su-qingwu', 'zhao-keyin']);
  assert.equal(state.worldMap.currentLocationId, 'yj-lost-vault');
  assert.equal(state.worldMap.actorLocations.pc, 'yj-lost-vault');
  assert.equal(state.worldMap.actorLocations['wen-jianxia'], 'yj-lost-vault');
  assert.notEqual(state.worldMap.actorLocations['su-qingwu'], 'yj-lost-vault');
  assert.notEqual(state.worldMap.actorLocations['zhao-keyin'], 'yj-lost-vault');

  // squadTopology cleanly reflects split-squads
  assert.equal(state.squadTopology.mode, 'split-squads');
  assert.ok(state.squadTopology.groups.some((g) => g.isPlayerGroup && g.memberIds.includes('wen-jianxia')));

  // Offscreen narratives generated for staying-behind companions & applied to scene.offscreenNarratives
  assert.ok(Array.isArray(enterRes.offscreenNarratives) && enterRes.offscreenNarratives.length >= 1);
  assert.deepEqual(state.scene.offscreenNarratives, enterRes.offscreenNarratives);
  const allOffscreenIds = enterRes.offscreenNarratives.flatMap((n) => n.actorIds);
  assert.ok(allOffscreenIds.includes('su-qingwu'));
  assert.ok(allOffscreenIds.includes('zhao-keyin'));
  assert.equal(allOffscreenIds.includes('wen-jianxia'), false);

  // simulateOffscreenCompanions standalone call also produces rich structured blocks
  const sim = simulateOffscreenCompanions(state, makeSeqRng([0.3, 0.5, 0.8]));
  assert.ok(sim.length >= 1);
  for (const item of sim) {
    assert.ok(item.locationId && item.locationName && item.activityTag && item.narration);
    assert.ok(item.actorIds.length > 0 && item.actorNames.length > 0);
  }

  // normalizeOffscreenNarratives cleans flexible AI GM inputs
  const norm = normalizeOffscreenNarratives([
    { location: 'B1-13藏锋活动室', actorId: 'su-qingwu', tag: '查账备援', text: '苏青梧核对完社团余额后顺手画好了撤退粉笔图。', clue: '后路无忧' },
    { narration: '' }, // filtered out
  ], state);
  assert.equal(norm.length, 1);
  assert.equal(norm[0].locationId, 'yj-b1-13');
  assert.equal(norm[0].actorNames[0], '苏青梧');
  assert.equal(norm[0].activityTag, '查账备援');
  assert.equal(norm[0].clueOrImpact, '后路无忧');

  // returnToBase brings expedition squad safely back to base
  const retRes = returnToBase(state);
  assert.equal(retRes.ok, true);
  assert.equal(state.worldMap.activeExpedition.status, 'returned');
  assert.equal(state.worldMap.currentLocationId, 'yj-shen-dorm');
  assert.equal(state.worldMap.actorLocations['wen-jianxia'], 'yj-shen-dorm');
});

test('8. compileWorldMapPrompt, getWorldMapOverview & applyWorldMapAction unified dispatcher', () => {
  const state = makeYunjinState();
  ensureWorldMap(state);
  moveActorToLocation(state, { actorId: 'zhao-keyin', locationId: 'yj-canteen-3f', reason: '去买冰镇酸梅汤' });

  const prompt = compileWorldMapPrompt(state);
  assert.ok(prompt.includes('旧操场百团广场'));
  assert.ok(prompt.includes('主视角（Primary POV）'));
  assert.ok(prompt.includes('offscreenNarratives'));
  assert.ok(prompt.includes('赵可茵') && prompt.includes('二食堂三楼'));
  assert.ok(prompt.includes('trpg_update action="map_action"'));

  const overview = getWorldMapOverview(state);
  assert.equal(overview.currentLocationId, 'yj-old-field');
  assert.equal(overview.unlockedLocations.length, 5);
  assert.ok(overview.actorWhereabouts['yj-canteen-3f'].some((a) => a.actorId === 'zhao-keyin'));

  // Unified dispatcher smoke checks
  const a1 = applyWorldMapAction(state, { subAction: 'unlock_location', locationId: 'yj-old-library', reason: '查阅导览图' });
  assert.equal(a1.ok, true);
  const a2 = applyWorldMapAction(state, { subAction: 'travel', destinationId: 'yj-old-library' });
  assert.equal(a2.ok, true);
  assert.equal(state.worldMap.currentLocationId, 'yj-old-library');
  const bad = applyWorldMapAction(state, { subAction: 'unknown_op' });
  assert.equal(bad.ok, false);
  assert.equal(bad.code, 'UNKNOWN_MAP_ACTION');
});
