import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  WORLD_PRESETS_VERSION,
  DEFAULT_PRESET_ID,
  DURATION_MODE_META,
  CO_CREATION_INSPIRATIONS,
  sampleCoCreationChips,
  BUILT_IN_CAMPAIGNS,
  BUILT_IN_CAMPAIGN_MAP,
  getPresetById,
  listPresetSummaries,
  normalizeWorldFramework,
  applyWorldFramework,
  instantiatePresetCampaign,
  buildAiWorldForgePrompt,
  upgradeExistingYunjinSave,
} from '../packages/dsh-trpg-desk/systems/world-presets.js';
import { auditDirectory } from '../scripts/audit-clean.mjs';
import {
  maskStateForPlayer,
  compileDirectorSystemPrompt,
  unlockEnding,
  resetRunKeepEndings,
  createPendingRoll,
  resolveManualRoll,
} from '../packages/dsh-trpg-desk/systems/director-config.js';
import {
  ensureRichSystems,
  allocateSkillPoint,
  buyShopItem,
  drawPoker,
} from '../packages/dsh-trpg-desk/systems/items-economy-skills.js';

const TEST_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(TEST_DIR, '..');
const PRESETS_MODULE_PATH = path.join(
  REPO_ROOT,
  'packages',
  'dsh-trpg-desk',
  'systems',
  'world-presets.js',
);

const EXPECTED_28_IDS = [
  'yunjin-wenjian',
  'infinite-station',
  'eerie-revival',
  'doomsday-train',
  'xianxia-farming',
  'cozy-retirement',
  'urban-romance',
  'cyberpunk-edge',
  'cthulhu-1928',
  'manor-mystery',
  'sword-sect',
  'space-opera',
  'fantasy-dungeon',
  'wuxia-inn',
  'campus-occult',
  'palace-intrigue',
  'steampunk-airship',
  'monster-tamer',
  'ark-royale',
  'tang-detective',
  'villain-rewrite',
  'blood-moon-werewolf',
  'clocktower-cathedral',
  'avalon-roundtable',
  'sanguo-stratagem',
  'vegas-gambit',
  'tycoon-archipelago',
  'spire-labyrinth',
];

const WEREWOLF_EXILE_DEFAULT_IDS = new Set(['blood-moon-werewolf', 'clocktower-cathedral']);

const CANONICAL_12_MODULES = [
  'werewolfExile',
  'bloodOnClocktower',
  'avalonSecretRoles',
  'jubenshaClueSearch',
  'sanguoshaCombat',
  'cocSanity',
  'dndTactical',
  'deckbuilderRoguelike',
  'monopolyTrading',
  'texasHoldemGambit',
  'unoChainReaction',
  'catanResourceWar',
];

const EXPECTED_ENDINGS = ['true', 'heroic', 'bittersweet', 'twist', 'bond', 'doom'];
const VALID_DURATION_MODES = new Set(Object.keys(DURATION_MODE_META));

test('world-presets.js is a pure zero-dependency ES module portable across Node, Browser, Desktop, and Android WebView', () => {
  const source = fs.readFileSync(PRESETS_MODULE_PATH, 'utf8');
  assert.equal(WORLD_PRESETS_VERSION, '2.3.0');
  assert.equal(DEFAULT_PRESET_ID, 'yunjin-wenjian');
  assert.equal(/from\s+['"]node:/i.test(source), false, 'Must not import node:* modules');
  assert.equal(/import\s*\(\s*['"]node:/i.test(source), false, 'Must not dynamic-import node:* modules');
  assert.equal(/\brequire\s*\(/.test(source), false, 'Must not use CommonJS require()');
  assert.equal(source.includes('战争迷雾'), false, 'Must use clean 底牌档案 wording with zero 战争迷雾 strings');
});

test('BUILT_IN_CAMPAIGNS & listPresetSummaries expose 28 distinct campaigns (#1 yunjin-wenjian default, #22-#28 deluxe board-game scenarios) and boardGameModules badges', () => {
  assert.equal(BUILT_IN_CAMPAIGNS.length, 28);
  assert.deepEqual(
    BUILT_IN_CAMPAIGNS.map((p) => p.id),
    EXPECTED_28_IDS,
  );
  assert.equal(BUILT_IN_CAMPAIGNS[0].id, 'yunjin-wenjian');
  assert.equal(BUILT_IN_CAMPAIGNS[0].isDefault, true);
  assert.equal(BUILT_IN_CAMPAIGNS[21].id, 'blood-moon-werewolf');
  assert.equal(BUILT_IN_CAMPAIGNS[27].id, 'spire-labyrinth');
  assert.equal(BUILT_IN_CAMPAIGNS[27].index, 28);
  assert.deepEqual(
    BUILT_IN_CAMPAIGNS.map((p) => p.index),
    Array.from({ length: 28 }, (_, i) => i + 1),
  );

  const summaries = listPresetSummaries();
  assert.equal(summaries.length, 28);
  assert.equal(summaries[0].id, 'yunjin-wenjian');
  assert.equal(summaries[0].isDefault, true);
  assert.equal(summaries.filter((s) => s.isDefault).length, 1);

  const titles = new Set();
  const genres = new Set();
  const currencies = new Set();
  const seenDurationModes = new Set();
  const coveredBoardModules = new Set();

  for (const card of summaries) {
    assert.ok(BUILT_IN_CAMPAIGN_MAP[card.id], `Map entry missing for ${card.id}`);
    assert.equal(getPresetById(card.id)?.id, card.id);
    assert.ok(card.title.length >= 6, `Title too short for ${card.id}`);
    assert.ok(card.subtitle.length >= 10, `Subtitle too short for ${card.id}`);
    assert.ok(card.genreTag.length >= 2);
    assert.ok(VALID_DURATION_MODES.has(card.durationMode), `${card.id} invalid durationMode=${card.durationMode}`);
    assert.ok(card.durationLabel && card.durationLabel.length >= 4, `${card.id} missing durationLabel`);
    assert.ok(card.attributesPreview.length >= 4 && card.attributesPreview.length <= 5);
    assert.ok(card.vitalsPreview.length >= 2 && card.vitalsPreview.length <= 3);
    assert.ok(card.shopItemCount >= 8 && card.shopItemCount <= 12, `${card.id} shopItemCount=${card.shopItemCount}`);
    assert.ok(
      card.skillCategoriesPreview.length >= 4 && card.skillCategoriesPreview.length <= 6,
      `${card.id} skillCategories=${card.skillCategoriesPreview.length}`,
    );
    assert.ok(card.skillCount >= 12 && card.skillCount <= 18, `${card.id} skillCount=${card.skillCount}`);
    assert.equal(card.endingCount, 6);
    assert.ok(card.partyCount >= 2 && card.partyCount <= 4);
    assert.ok(card.bossName.length >= 2);
    // werewolfExile enabled by default ONLY on #22 blood-moon-werewolf & #23 clocktower-cathedral
    assert.equal(
      card.boardGameModules.werewolfExile.enabled,
      WEREWOLF_EXILE_DEFAULT_IDS.has(card.id),
      `${card.id}: werewolfExile default mismatch`,
    );
    for (const modId of card.enabledBoardGameModules || []) {
      coveredBoardModules.add(modId);
    }

    titles.add(card.title);
    genres.add(card.genreTag);
    currencies.add(card.currencyName);
    seenDurationModes.add(card.durationMode);
  }

  assert.equal(titles.size, 28, 'All 28 campaign titles must be unique');
  assert.equal(genres.size, 28, 'All 28 genre tags must be unique');
  assert.equal(currencies.size, 28, 'All 28 campaigns must have world-distinct currency names');
  assert.equal(seenDurationModes.size, 4, 'All 4 duration modes should be represented across the 28 presets');
  assert.equal(coveredBoardModules.size, 12, 'All 12 hot-swappable boardGameModules must be showcased across the 28 presets');

  // Option-first co-creation inspiration chips
  const sampled = sampleCoCreationChips(6);
  assert.equal(sampled.worldHooks.length, 6);
  assert.equal(sampled.durationModes.length, 4);
  assert.ok(CO_CREATION_INSPIRATIONS.openingIdentities.length >= 5);
  assert.ok(CO_CREATION_INSPIRATIONS.partyVibes.length >= 5);
});

test('#1 Default Featured Campaign yunjin-wenjian instantiates with authentic 藏锋问剑 stats, 12 shop items, 3 heroines, and personal characterShops', () => {
  // Omitting presetId defaults to DEFAULT_PRESET_ID ('yunjin-wenjian')
  const state = instantiatePresetCampaign();
  assert.equal(state.campaign.presetId, 'yunjin-wenjian');
  assert.equal(state.campaign.title, '开局超豪华 S 级天赋，但怎么我剑谱是空白的？');
  assert.ok(state.campaign.episode.includes('第一卷 · 失物仓库与会叹气的剑'));
  assert.equal(state.directorConfig.romanceAndParty.romanceWeight, 78);
  assert.equal(state.directorConfig.romanceAndParty.jealousyTension, 58);
  assert.equal(state.directorConfig.romanceAndParty.partyAutonomy, 80);
  assert.equal(state.directorConfig.romanceAndParty.campEventFreq, 2);
  assert.equal(state.directorConfig.randomness.mysteryDensity, 50);
  assert.equal(state.player.name, '沈行舟');
  assert.deepEqual(state.player.attributes, { 根骨: 2, 身法: 3, 悟性: 3, 心性: 1 });
  assert.equal(state.player.hp, 14);
  assert.equal(state.player.qi, 5);
  assert.equal(state.player.pages.length, 10);
  assert.ok(state.player.pages.every((p) => p === '空白'));
  assert.deepEqual(
    state.player.customStats.map((s) => `${s.label}:${s.value}/${s.max}`),
    ['气血:14/14', '灵息:5/5', '剑谱页数:0/10'],
  );
  assert.ok(
    state.player.abilities.some((ab) => ab.name === '太初剑意 · 逆转空页' && ab.cost === '每场一次 · 1 灵息'),
    'yunjin-wenjian must replace old ability with 太初剑意 · 逆转空页',
  );
  assert.equal(
    state.player.abilities.some((ab) => String(ab.name || '').includes('没写完的灵根')),
    false,
    'yunjin-wenjian must not contain 没写完的灵根',
  );

  assert.equal(state.economy.currencyName, '社团经费');
  assert.equal(state.economy.currencySymbol, '元');
  assert.equal(state.economy.tokenName, '剑意签');
  assert.equal(state.shop.stock.length, 12);

  // Per-character personal shops (#56)
  assert.equal(state.characterShops.pc.shopTitle, '沈行舟的专属货架');
  assert.equal(state.characterShops['wen-jianxia'].shopTitle, '温见夏的剑匣铺');
  assert.equal(state.characterShops['su-qingwu'].shopTitle, '苏青梧的阵算行');
  assert.equal(state.characterShops['zhao-keyin'].shopTitle, '赵可茵的药庐暗柜');
  assert.equal(state.directorConfig.shopRules.perCharacterShops, true);
  assert.equal(state.directorConfig.shopRules.cooldownTurns, 4);
  assert.equal(state.directorConfig.durationMode, 'feature-4h');

  // 3 heroines with layered Fog-of-War hiddenSecrets
  assert.deepEqual(
    state.party.map((m) => m.name),
    ['温见夏', '苏青梧', '赵可茵'],
  );
  for (const heroine of state.party) {
    assert.ok(heroine.hiddenSecrets.length >= 2);
    assert.ok(heroine.hiddenSecrets.every((s) => s.revealed === false));
  }

  // #1 Yunjin Living World NPC Board (6 bespoke NPCs with barter & side quests)
  assert.equal(state.npcs.length, 6);
  const yjNpcNames = state.npcs.map((n) => n.name);
  for (const expectedNpc of ['周伯', '白汀', '梁老师', '秦朗', '二食堂林姨', '后街奇物老板（老陈）']) {
    assert.ok(yjNpcNames.includes(expectedNpc), `yunjin-wenjian missing NPC ${expectedNpc}`);
  }
  assert.ok(state.npcs.every((n) => n.sideQuests.length >= 1 && n.barterOffers.length >= 1));
  assert.ok(state.perceivedBy && typeof state.perceivedBy.pc === 'object');

  // #80 Canon verification: ZERO 胸口 / 胎记 anywhere in yunjin-wenjian (summonable golden spirit tome only!)
  const serializedYunjin = JSON.stringify(state);
  assert.equal(serializedYunjin.includes('胸口'), false, 'yunjin-wenjian must not contain 胸口');
  assert.equal(serializedYunjin.includes('胎记'), false, 'yunjin-wenjian must not contain 胎记');
  assert.ok(serializedYunjin.includes('实体金光'), 'yunjin-wenjian must describe summonable golden spirit tome');
});

test('All 28 presets instantiate into complete v2.2.0 states with bespoke attributes, shops, personal characterShops, skills, 6 endings, Fog-of-War secrets, boardGameModules, and partyBeats', () => {
  const attributeSignatures = new Set();
  const globalShopTplIds = new Set();
  const globalSkillIds = new Set();

  for (const presetId of EXPECTED_28_IDS) {
    const state = instantiatePresetCampaign(presetId);

    assert.equal(state.schemaVersion, 2);
    assert.equal(state.engineVersion, '2.3.0');
    assert.equal(state.revision, 1);
    assert.equal(state.campaign.presetId, presetId);
    assert.equal(state.campaign.status, 'playing');

    const fw = state.worldFramework;
    assert.ok(fw, `${presetId}: worldFramework missing`);
    assert.ok(
      fw.attributesSchema.length >= 4 && fw.attributesSchema.length <= 5,
      `${presetId}: attributesSchema count out of 4..5`,
    );
    const attrSig = fw.attributesSchema.map((a) => a.label).join('|');
    assert.equal(
      attributeSignatures.has(attrSig),
      false,
      `${presetId}: duplicate attribute panel signature "${attrSig}"`,
    );
    attributeSignatures.add(attrSig);

    assert.ok(
      fw.vitalsSchema.length >= 2 && fw.vitalsSchema.length <= 3,
      `${presetId}: vitalsSchema count out of 2..3`,
    );
    assert.ok(fw.vitalsSchema.some((v) => v.hp === true), `${presetId}: vitalsSchema needs an hp primary bar`);
    assert.equal(state.player.customStats.length, fw.vitalsSchema.length);
    for (const a of fw.attributesSchema) {
      assert.equal(typeof state.player.attributes[a.key], 'number');
    }

    // Economy, 4-shelf Shop & Personal Character Shops
    assert.equal(state.economy.currencyName, fw.economyPreset.currencyName);
    assert.ok(state.economy.balance > 0, `${presetId}: starting balance should be > 0`);
    assert.ok(
      state.shop.stock.length >= 8 && state.shop.stock.length <= 12,
      `${presetId}: shop stock length=${state.shop.stock.length}`,
    );
    const categoriesInShop = new Set(state.shop.stock.map((item) => item.category));
    for (const requiredShelf of ['consumable', 'equipment', 'skillbook', 'mystery_pack']) {
      assert.ok(
        categoriesInShop.has(requiredShelf),
        `${presetId}: shop missing required shelf category "${requiredShelf}"`,
      );
    }
    for (const item of state.shop.stock) {
      assert.equal(
        globalShopTplIds.has(item.tplId),
        false,
        `${presetId}: duplicate shop item tplId "${item.tplId}"`,
      );
      globalShopTplIds.add(item.tplId);
    }

    assert.ok(state.characterShops && state.characterShops.pc, `${presetId}: missing pc personal shop`);
    for (const ally of state.party) {
      assert.ok(state.characterShops[ally.id], `${presetId}: missing personal shop for ${ally.id}`);
      assert.ok(state.characterShops[ally.id].stock.length >= 6);
    }

    // Bespoke Skill Tree (4..6 categories x 3 skills = 12..18 skills) & 4 free skill points
    assert.equal(state.progression.skillPoints, 4);
    assert.ok(
      fw.skillTreePreset.length >= 4 && fw.skillTreePreset.length <= 6,
      `${presetId}: skillTreePreset categories=${fw.skillTreePreset.length}`,
    );
    for (const cat of fw.skillTreePreset) {
      assert.equal(cat.skills.length, 3, `${presetId} category ${cat.id} must have 3 concrete skills`);
    }
    assert.ok(fw.skillTree.length >= 12 && fw.skillTree.length <= 18);
    assert.equal(Object.keys(state.player.skillTree).length, fw.skillTree.length);
    assert.equal(Object.keys(state.skillTree).length, fw.skillTree.length);
    const verifySkillCount = fw.skillTree.filter((sk) => sk.canVerifySheet === true).length;
    assert.ok(
      verifySkillCount >= 2,
      `${presetId}: must have >= 2 skills with canVerifySheet=true (got ${verifySkillCount})`,
    );
    for (const sk of fw.skillTree) {
      assert.ok(state.skillTree[sk.id], `${presetId}: missing skill "${sk.id}" in state.skillTree map`);
      assert.equal(
        globalSkillIds.has(sk.id),
        false,
        `${presetId}: duplicate skill id "${sk.id}"`,
      );
      globalSkillIds.add(sk.id);
    }

    // Poker (54 cards) & Bespoke World Card Decks
    assert.equal(state.randomizers.poker.drawPile.length, 54);
    assert.ok(state.randomizers.decks.identity.drawPile.length >= 2);
    assert.ok(state.randomizers.decks.ability.drawPile.length >= 3);
    assert.ok(state.randomizers.decks.item.drawPile.length >= 3);

    // Blueprint: 4 routes + 6 thematic endings
    assert.equal(state.blueprint.routeBranches.length, 4, `${presetId}: must have 4 routeBranches`);
    assert.equal(state.blueprint.endings.length, 6, `${presetId}: must have 6 endings`);
    assert.deepEqual(
      state.blueprint.endings.map((e) => e.id),
      EXPECTED_ENDINGS,
    );

    // Director Config, Duration, Fog-of-War (incl. trustGatedSheet), Boss, Doom Clock & Squad Topology
    assert.ok(VALID_DURATION_MODES.has(state.directorConfig.durationMode));
    assert.equal(state.directorConfig.fogOfWar.maskHiddenSecrets, true);
    assert.equal(state.directorConfig.fogOfWar.maskExactAffinity, true);
    assert.equal(state.directorConfig.fogOfWar.trustGatedSheet, true);
    assert.deepEqual(state.directorConfig.fogOfWar.trustThresholds, { stats: 25, items: 45, abilities: 65 });
    assert.equal(state.directorConfig.rollConfig.triggerMode, 'manual');
    assert.ok(state.directorConfig.boss.enabled);
    assert.ok(state.clock && state.clock.max >= 4);
    assert.ok(state.directorConfig.boardGameModules && typeof state.directorConfig.boardGameModules === 'object');
    for (const modId of CANONICAL_12_MODULES) {
      assert.equal(
        typeof state.directorConfig.boardGameModules[modId]?.enabled,
        'boolean',
        `${presetId}: missing boolean boardGameModules.${modId}.enabled`,
      );
    }
    assert.equal(
      state.directorConfig.boardGameModules.werewolfExile.enabled,
      WEREWOLF_EXILE_DEFAULT_IDS.has(presetId),
      `${presetId}: werewolfExile should only default true on blood-moon-werewolf & clocktower-cathedral`,
    );
    assert.equal(state.squadTopology.mode, 'united');
    assert.equal(state.squadTopology.groups.length, 1);
    assert.ok(state.squadTopology.groups[0].memberIds.includes(state.player.id));
    for (const ally of state.party) {
      assert.ok(
        state.squadTopology.groups[0].memberIds.includes(ally.id),
        `${presetId}: squadTopology missing ally ${ally.id}`,
      );
    }

    // Non-linear Text World Atlas (#74/#75/#76)
    assert.ok(state.worldMap && Array.isArray(state.worldMap.locations), `${presetId}: missing state.worldMap`);
    assert.ok(
      state.worldMap.locations.length >= 12,
      `${presetId}: expected >= 12 text map locations, got ${state.worldMap.locations.length}`,
    );
    assert.ok(
      ['fog-open-world', 'multi-realm'].includes(state.worldMap.mapTopology),
      `${presetId}: invalid mapTopology=${state.worldMap.mapTopology}`,
    );
    assert.ok(
      state.worldMap.actorLocations && state.worldMap.actorLocations[state.player.id],
      `${presetId}: missing player location in worldMap.actorLocations`,
    );

    // Living World NPC & Side-Quest Board (#103)
    const mapLocIds = new Set(state.worldMap.locations.map((l) => l.id));
    assert.ok(Array.isArray(state.npcs) && state.npcs.length >= 3, `${presetId}: expected >= 3 starting NPCs`);
    for (const npc of state.npcs) {
      assert.ok(npc.id && npc.name && npc.bio, `${presetId}: malformed NPC`);
      assert.ok(mapLocIds.has(npc.locationId), `${presetId}: NPC ${npc.id} locationId=${npc.locationId} not in worldMap`);
      assert.ok(Array.isArray(npc.functions) && npc.functions.length >= 2);
    }
    assert.ok(
      state.npcs.some((n) => Array.isArray(n.barterOffers) && n.barterOffers.length >= 1),
      `${presetId}: at least one NPC must have barterOffers`,
    );
    assert.ok(
      state.npcs.some((n) => Array.isArray(n.sideQuests) && n.sideQuests.length >= 1),
      `${presetId}: at least one NPC must have sideQuests`,
    );
    assert.ok(state.perceivedBy && typeof state.perceivedBy === 'object');

    // Companions: Fog-of-War hiddenSecrets + relationship
    assert.ok(state.party.length >= 2 && state.party.length <= 3, `${presetId}: party count=${state.party.length}`);
    for (const ally of state.party) {
      assert.ok(ally.publicRole && ally.publicRole.length >= 2);
      assert.equal(ally.lifeStatus, 'active');
      assert.ok(Array.isArray(ally.hiddenSecrets) && ally.hiddenSecrets.length >= 1);
      for (const sec of ally.hiddenSecrets) {
        assert.equal(sec.revealed, false);
        assert.ok(sec.hint.length >= 6);
        assert.ok(sec.truth.length >= 10);
        assert.notEqual(sec.hint, sec.truth);
      }
    }

    // Theatrical Opening Scene + partyBeats + 4 choices & choiceContexts
    assert.ok(state.scene.context.includes('【GM 场面】'), `${presetId}: opening context must use theatrical format`);
    assert.ok(Array.isArray(state.scene.partyBeats) && state.scene.partyBeats.length >= 2);
    assert.equal(state.scene.choices.length, 4);
    assert.equal(state.scene.choiceContexts.length, 4);
  }
});

test('upgradeExistingYunjinSave non-destructively upgrades an active Act 4 rev>=121 live save without losing any progress', () => {
  const mockLiveSave = {
    schemaVersion: 1,
    revision: 121,
    updatedAt: '2026-12-29T14:48:31.946Z',
    campaign: {
      id: 'yunjin-wenjian',
      title: '云津问剑录',
      episode: '第一话 · 开学第一剑',
      edition: '《藏锋问剑》规则 v1.0',
      status: 'playing',
      statusLabel: '跑团中',
    },
    scene: {
      id: 'act4-05',
      act: '第四幕',
      title: '失物仓库 · 檐下',
      state: '纸盒里的旧识自称“檐下”，深处雨声骤紧。',
      summary: '沈行舟报上四人来历，追问纸盒里的旧识姓名与等在这里的缘故。',
      goal: '19:30 前带听雨剑到学生活动中心 301。',
      context: '“檐下。”它报了指代名字的两个字……【时间】年审 4/4。',
      choices: [
        '顺着苏青梧的粉笔记号，四人原路退回出口找周伯核实。',
        '先请苏青梧观势，看“檐下”和逼近的雨气到底是不是同一件事。',
        '循着近处那声金属轻吟继续往里去，但四个人彼此照应、只看不拿。',
      ],
      choiceContexts: ['回出口核验', '观势查异动', '循轻吟深入'],
      selectionMode: 'single',
    },
    clock: { label: '社团年审', value: 4, max: 4, note: '已进入失物仓库' },
    player: {
      id: 'pc',
      name: '沈行舟',
      attributes: { 根骨: 2, 身法: 3, 悟性: 3, 心性: 1 },
      hp: 13,
      maxHp: 14,
      qi: 4,
      maxQi: 5,
      guard: 13,
      resolve: 11,
      pages: ['空白', '仿式·玄微护步', '空白'],
      note: '旧版残留胸口胎记设定应被自动清理替换为意念召唤金光剑谱。',
      abilities: [
        { id: 'yj-ab-book', name: '无字剑谱', cost: '3 页空白', text: '抄录一阶仿式' },
        { id: 'yj-ab-root', name: '没写完的灵根', cost: '每场一次', text: '旧版技能文案' },
      ],
      items: ['练习剑（1d6+身法）', '一叠作业纸符', '校园卡'],
      skills: ['剑术', '符法', '口才'],
    },
    party: [
      { id: 'wen-jianxia', name: '温见夏', role: '代理社长', hp: 15, maxHp: 16, qi: 3, maxQi: 4, items: ['赤霞剑（1d6+1）'] },
      { id: 'su-qingwu', name: '苏青梧', role: '军师 · 社团财务', hp: 12, maxHp: 12, qi: 4, maxQi: 5, items: ['阵盘'] },
      { id: 'zhao-keyin', name: '赵可茵', role: '学妹 · 社团医生', hp: 12, maxHp: 12, qi: 5, maxQi: 5, items: ['小白药箱'] },
    ],
    clues: [
      { id: 'clue-01', title: '停社通知', detail: '19:30前复核', status: '关键' },
      { id: 'clue-07', title: '赵可茵的推荐人', detail: '推荐人写着听雨', status: '关键' },
    ],
    log: [{ seq: 1, kind: 'note', title: '入库', text: '进入失物仓库' }],
    rolls: [{ id: 'roll-001', seq: 1, total: 17 }],
    choiceHistory: [{ id: 'choice-023', seq: 23, text: '向纸盒里的旧识追问' }],
    flags: { customLiveFlag: 'keep-me' },
    ending: null,
  };

  const upgraded = upgradeExistingYunjinSave(mockLiveSave);

  // Zero data loss checks
  assert.equal(upgraded.revision, 121, 'Must preserve exact live revision 121');
  assert.equal(upgraded.updatedAt, '2026-12-29T14:48:31.946Z');
  assert.equal(upgraded.scene.id, 'act4-05');
  assert.equal(upgraded.scene.title, '失物仓库 · 檐下');
  assert.equal(upgraded.scene.choices.length, 3);
  assert.equal(upgraded.choiceHistory.length, 1);
  assert.equal(upgraded.choiceHistory[0].id, 'choice-023');
  assert.equal(upgraded.clues.length, 2);
  assert.equal(upgraded.log.length, 1);
  assert.equal(upgraded.rolls.length, 1);
  assert.equal(upgraded.clock.value, 4);
  assert.equal(upgraded.flags.customLiveFlag, 'keep-me');
  assert.equal(upgraded.flags.yunjinV21Upgraded, true);
  assert.equal(upgraded.flags.yunjinV22Upgraded, true);
  assert.equal(upgraded.flags.sRankBlankManualSecret, true);
  assert.equal(upgraded.campaign.title, '开局超豪华 S 级天赋，但怎么我剑谱是空白的？');
  assert.equal(upgraded.directorConfig.romanceAndParty.romanceWeight, 78);
  assert.equal(upgraded.directorConfig.romanceAndParty.jealousyTension, 58);
  assert.equal(upgraded.directorConfig.randomness.mysteryDensity, 50);
  const serializedUpgraded = JSON.stringify(upgraded);
  assert.equal(serializedUpgraded.includes('胸口'), false, 'upgradeExistingYunjinSave must leave zero 胸口 anywhere in upgraded save');
  assert.equal(serializedUpgraded.includes('胎记'), false, 'upgradeExistingYunjinSave must leave zero 胎记 anywhere in upgraded save');
  assert.equal(upgraded.player.hp, 13, 'Must preserve live HP 13/14');
  assert.equal(upgraded.player.qi, 4, 'Must preserve live Qi 4/5');
  assert.equal(upgraded.player.pages.length, 10, 'Upgraded pages expanded from 3 to 10 slots');
  assert.equal(upgraded.player.pages[1], '仿式·玄微护步', 'Already-inscribed page preserved');
  assert.deepEqual(upgraded.player.items, ['练习剑（1d6+身法）', '一叠作业纸符', '校园卡']);

  // v2.2 enrichment checks
  assert.equal(upgraded.worldFramework.worldId, 'yunjin-wenjian');
  assert.equal(upgraded.player.customStats[2].key, 'sword_pages');
  assert.equal(upgraded.player.customStats[2].label, '剑谱页数');
  assert.equal(upgraded.player.customStats[2].value, 1, '1 inscribed page out of 10');
  assert.equal(upgraded.player.customStats[2].max, 10);
  assert.ok(
    upgraded.player.abilities.some((ab) => ab.name === '太初剑意 · 逆转空页' && ab.cost === '每场一次 · 1 灵息'),
    'upgradeExistingYunjinSave must replace 没写完的灵根 with 太初剑意 · 逆转空页',
  );
  assert.equal(
    serializedUpgraded.includes('没写完的灵根'),
    false,
    'upgradeExistingYunjinSave must scrub 没写完的灵根 completely',
  );
  assert.equal(upgraded.shop.stock.length, 12);
  assert.equal(upgraded.characterShops['zhao-keyin'].shopTitle, '赵可茵的药庐暗柜');
  assert.equal(upgraded.blueprint.endings.length, 6);
  assert.ok(upgraded.blueprint.endings.find((e) => e.id === 'true').convergence >= 50, 'Mid-game Act 4 convergence tuned');
  assert.equal(upgraded.scene.partyBeats.length, 3, 'Contextual Act 4 warehouse partyBeats injected');
  assert.equal(upgraded.squadTopology.mode, 'united');
  assert.deepEqual(upgraded.squadTopology.groups[0].memberIds, ['pc', 'wen-jianxia', 'su-qingwu', 'zhao-keyin']);
  assert.ok(upgraded.worldMap && upgraded.worldMap.locations.length >= 14, 'Upgraded live save gets full 14+ node Yunjin world atlas');
  assert.equal(upgraded.worldMap.mapTopology, 'fog-open-world');
  assert.ok(upgraded.worldMap.actorLocations.pc);
  assert.equal(upgraded.npcs.length, 6, 'Upgraded live save hydrates all 6 Yunjin showcase NPCs');
  assert.ok(upgraded.npcs.some((n) => n.name === '周伯' && n.locationId === 'yj-lost-window'));
  assert.ok(upgraded.perceivedBy && typeof upgraded.perceivedBy.pc === 'object');
  assert.ok(upgraded.party[2].relationship.memories.some((m) => m.includes('檐下')));
  assert.ok(upgraded.party[2].hiddenSecrets.some((s) => s.id === 'zhao-sec-hospital-12' && s.revealed === false));

  // Masking hides unrevealed deeper secrets from player UI
  const masked = maskStateForPlayer(upgraded);
  assert.equal(masked.party[2].hiddenSecrets[0].truth, undefined);

  // Idempotence check on second call
  const secretCountBefore = upgraded.party[2].hiddenSecrets.length;
  const memCountBefore = upgraded.party[2].relationship.memories.length;
  const npcCountBefore = upgraded.npcs.length;
  upgradeExistingYunjinSave(upgraded);
  assert.equal(upgraded.party[2].hiddenSecrets.length, secretCountBefore);
  assert.equal(upgraded.party[2].relationship.memories.length, memCountBefore);
  assert.equal(upgraded.npcs.length, npcCountBefore);
  assert.equal(upgraded.revision, 121);
});

test('Genre-specific resurrectionLaw, partyEcology, duration override, and userOverrides work without mutating templates', () => {
  const originalName = getPresetById('xianxia-farming').startingPlayer.name;
  const customState = instantiatePresetCampaign('xianxia-farming', {
    campaignId: 'run-custom-farm',
    title: '青云种田速通赛',
    durationMode: 'short-sprint',
    targetNodes: 3,
    startingBalance: 1888,
    protagonist: {
      name: '墨长青',
      role: '隐世灵植丹师',
      traits: ['百草通灵', '稳健苟道'],
    },
  });

  assert.equal(customState.campaign.id, 'run-custom-farm');
  assert.equal(customState.player.name, '墨长青');
  assert.equal(customState.economy.balance, 1888);
  assert.equal(customState.directorConfig.durationMode, 'short-sprint');
  assert.equal(customState.directorConfig.duration.targetNodes, 3);
  assert.equal(getPresetById('xianxia-farming').startingPlayer.name, originalName);

  const royale = instantiatePresetCampaign('ark-royale');
  assert.equal(royale.directorConfig.partyEcology, 'faction-pvp');
  assert.equal(royale.directorConfig.durationMode, 'short-sprint');

  assert.throws(
    () => instantiatePresetCampaign('non-existent-preset-id'),
    (err) => err && err.code === 'PRESET_NOT_FOUND',
  );
});

test('applyWorldFramework & buildAiWorldForgePrompt power custom `+` AI Adaptive World Forging', () => {
  const prompt = buildAiWorldForgePrompt({
    title: '深渊一万米：潜艇怪兽食堂',
    idea: '在深海一万米蒸汽潜艇里猎杀克苏鲁海怪并做成米其林料理抚慰船员理智的奇幻经营冒险',
  });
  assert.ok(prompt.includes('forge_world'));

  const draftState = {
    schemaVersion: 2,
    revision: 1,
    campaign: { id: 'run-abyss-bistro', title: '深渊一万米：潜艇怪兽食堂', status: 'draft' },
    scene: { id: 'opening', choices: [], choiceContexts: [] },
    player: null,
    party: [],
    clues: [],
    log: [],
    blueprint: { unlockedEndings: ['heroic'] },
  };

  const forged = applyWorldFramework(draftState, {
    worldId: 'abyss-bistro',
    worldTitle: '深渊一万米：潜艇怪兽食堂',
    genreTag: '深海怪兽料理',
    attributesSchema: [
      { key: 'knife_art', label: '深海解牛刀工', defaultVal: 14 },
      { key: 'sonar_nav', label: '声呐潜航', defaultVal: 13 },
      { key: 'umami_magic', label: '古神鲜味调和', defaultVal: 14 },
      { key: 'pressure_will', label: '万米抗压心智', defaultVal: 12 },
    ],
    vitalsSchema: [
      { key: 'hull', label: '潜艇耐压壳与体魄', value: 110, max: 110, hp: true },
      { key: 'aroma', label: '厨神灵感火候', value: 85, max: 100 },
    ],
    currencyName: '发光深海珍珠',
    startingBalance: 520,
    skillTree: [
      { id: 'sashimi-cut', name: '触手刺身极速改刀', category: 'culinary', categoryLabel: '深渊厨艺' },
      { id: 'harpoon-hunt', name: '鱼叉主炮精准捕猎', category: 'submarine', categoryLabel: '潜艇捕猎' },
    ],
    startingPlayer: { name: '林主厨', role: '深潜铁锅号舰长兼主厨' },
    startingParty: [{ id: 'ally-mermaid', name: '珊朵拉', publicRole: '深海人鱼声呐员' }],
    openingScene: {
      title: '热泉喷口前的巨型雪蟹影',
      context: '【GM 场面】一万米黑曜海沟热泉翻涌！',
      choices: ['发射鱼叉捕获', '黄油香气诱捕'],
      choiceContexts: ['正面狩猎', '智取诱捕'],
    },
  });

  assert.equal(forged.campaign.status, 'playing');
  assert.equal(forged.economy.balance, 520);
  assert.ok(forged.characterShops.pc);
  assert.ok(forged.characterShops['ally-mermaid']);
  assert.equal(forged.blueprint.endings.find((e) => e.id === 'heroic')?.unlocked, true);

  forged.player.skillTree['sashimi-cut'].level = 2;
  forged.skillTree['sashimi-cut'].level = 2;
  forged.progression.skillPoints = 2;
  applyWorldFramework(
    forged,
    normalizeWorldFramework({
      worldId: 'abyss-bistro-v2',
      skillTree: [{ id: 'brand-new-skill', name: '次元料理斩', category: 'apex' }],
    }),
    { applyScene: false },
  );
  assert.equal(forged.progression.skillPoints, 4, 'Refunded 2 spent points on replaced skill tree');
});

test('Seamless interoperability with director-config.js and items-economy-skills.js on yunjin-wenjian & cyberpunk-edge', () => {
  const yunjin = instantiatePresetCampaign('yunjin-wenjian');
  ensureRichSystems(yunjin);
  assert.equal(yunjin.skillTree['yj-peak-sword'].level, 1);
  allocateSkillPoint(yunjin, 'yj-peak-sword', 1);
  assert.equal(yunjin.skillTree['yj-peak-sword'].level, 2);

  buyShopItem(yunjin, yunjin.shop.stock[0].stockId);
  const pokerRes = drawPoker(yunjin, 3);
  assert.equal(pokerRes.hand.length, 3);

  createPendingRoll(yunjin, { label: '持练习剑试招', dc: 12, skillId: 'yj-peak-sword' });
  const rollRes = resolveManualRoll(yunjin, {});
  assert.equal(rollRes.skillBonus, 2);

  const prompt = compileDirectorSystemPrompt(yunjin);
  assert.ok(prompt.includes('社团经费'));
  unlockEnding(yunjin, 'true', {});
  const resetRes = resetRunKeepEndings(yunjin);
  assert.equal(resetRes.runCount, 2);
  assert.deepEqual(resetRes.unlockedEndings, ['true']);
});

test('Social-deduction trust ranges, deception overlays, contraband injection, and progressive co-op trust gating (#60)', () => {
  // Mystery & Battle-Royale presets start companions under trust-lock (< 25) with active deception overlays
  const manor = instantiatePresetCampaign('manor-mystery');
  for (const ally of manor.party) {
    assert.ok(
      ally.relationship.trust <= 20,
      `manor-mystery ${ally.id} should start trust-locked (<=20), got ${ally.relationship.trust}`,
    );
  }
  const manorRedHerring = manor.party.find((m) => m.id === 'ally-2');
  assert.equal(manorRedHerring.deception.active, true);
  assert.equal(manorRedHerring.deception.canBetrayAtHighTrust, false);
  assert.ok(manorRedHerring.deception.hiddenItems.length >= 2);
  assert.ok(manorRedHerring.items.includes(manorRedHerring.deception.hiddenItems[0]));

  const manorMastermind = manor.party.find((m) => m.id === 'ally-3');
  assert.equal(manorMastermind.deception.active, true);
  assert.equal(manorMastermind.deception.canBetrayAtHighTrust, true);
  assert.ok(manorMastermind.deception.fakeAttributes && typeof manorMastermind.deception.fakeAttributes === 'object');
  assert.ok(manorMastermind.deception.hiddenItems.length >= 3);
  assert.ok(manorMastermind.deception.plantedFakeItems.length >= 1);
  assert.deepEqual(manorMastermind.deception.exposedAspects, { items: false, stats: false, allegiance: false });
  for (const contraband of manorMastermind.deception.hiddenItems) {
    assert.ok(
      manorMastermind.items.includes(contraband),
      `manor-mystery ally-3 real items must contain contraband "${contraband}"`,
    );
  }

  const ark = instantiatePresetCampaign('ark-royale');
  for (const ally of ark.party) {
    assert.ok(ally.relationship.trust <= 20, `ark-royale ${ally.id} trust should be <=20`);
  }
  const arkTraitor = ark.party.find((m) => m.id === 'ally-3');
  assert.equal(arkTraitor.deception.active, true);
  assert.equal(arkTraitor.deception.canBetrayAtHighTrust, true);
  assert.ok(arkTraitor.deception.fakeAttributes && typeof arkTraitor.deception.fakeAttributes === 'object');
  assert.ok(arkTraitor.items.includes(arkTraitor.deception.hiddenItems[0]));

  // Palace intrigue, infinite-station, cyberpunk-edge, villain-rewrite also have active deception overlays
  for (const [presetId, allyId] of [
    ['palace-intrigue', 'ally-1'],
    ['infinite-station', 'ally-3'],
    ['cyberpunk-edge', 'ally-3'],
    ['villain-rewrite', 'ally-3'],
  ]) {
    const st = instantiatePresetCampaign(presetId);
    const target = st.party.find((m) => m.id === allyId);
    assert.ok(target && target.deception && target.deception.active === true, `${presetId}/${allyId} missing deception`);
    assert.ok(target.deception.hiddenItems.length >= 1);
    assert.ok(target.items.includes(target.deception.hiddenItems[0]));
  }

  // Cozy co-op presets start in progressive unlocking range (25..40) so stats open while deeper items/abilities unlock over time
  for (const cozyId of ['yunjin-wenjian', 'urban-romance', 'cozy-retirement']) {
    const st = instantiatePresetCampaign(cozyId);
    for (const ally of st.party) {
      assert.ok(
        ally.relationship.trust >= 25 && ally.relationship.trust <= 40,
        `${cozyId}/${ally.id} trust expected in 25..40, got ${ally.relationship.trust}`,
      );
    }
  }
});

test('#22 Dedicated Werewolf Campaign (blood-moon-werewolf) & 12 hot-swappable boardGameModules defaults (#65)', () => {
  const ww = instantiatePresetCampaign('blood-moon-werewolf');
  assert.equal(ww.campaign.presetId, 'blood-moon-werewolf');
  assert.equal(ww.directorConfig.partyEcology, 'faction-pvp');
  assert.equal(ww.directorConfig.durationMode, 'short-sprint');
  assert.equal(ww.directorConfig.boardGameModules.werewolfExile.enabled, true);
  assert.equal(ww.directorConfig.boardGameModules.bloodOnClocktower.enabled, false);
  assert.deepEqual(
    ww.worldFramework.attributesSchema.map((a) => a.label),
    ['洞察', '演技', '镇定', '威望'],
  );
  // Bespoke castle shop contains 银弹 / 窥镜 / 真言酒 / 加密密信
  const shopNames = ww.shop.stock.map((s) => s.name).join('|');
  for (const keyItem of ['银弹', '窥镜', '真言酒', '加密密信']) {
    assert.ok(shopNames.includes(keyItem), `blood-moon-werewolf shop missing ${keyItem}`);
  }
  // Multi-suspect low-trust cast with active deception on undercover wolf
  for (const suspect of ww.party) {
    assert.ok(suspect.relationship.trust <= 20, `blood-moon-werewolf ${suspect.id} trust should be <=20`);
  }
  const undercoverWolf = ww.party.find((m) => m.id === 'ally-3');
  assert.equal(undercoverWolf.deception.active, true);
  assert.equal(undercoverWolf.deception.canBetrayAtHighTrust, true);
  assert.ok(undercoverWolf.items.includes('血月狼王召令银戒'));

  // Users can toggle werewolfExile OFF and bloodOnClocktower ON at campaign creation (or mid-game!)
  const customWw = instantiatePresetCampaign('blood-moon-werewolf', {
    boardGameModules: {
      werewolfExile: { enabled: false },
      bloodOnClocktower: { enabled: true },
    },
  });
  assert.equal(customWw.directorConfig.boardGameModules.werewolfExile.enabled, false);
  assert.equal(customWw.directorConfig.boardGameModules.bloodOnClocktower.enabled, true);

  // Thematic defaults on #23-#28 Deluxe Board-Game Specialty Flagships (#75)
  const ct = instantiatePresetCampaign('clocktower-cathedral');
  assert.equal(ct.directorConfig.boardGameModules.bloodOnClocktower.enabled, true);
  assert.equal(ct.directorConfig.boardGameModules.werewolfExile.enabled, true);
  assert.equal(ct.directorConfig.durationMode, 'short-sprint');
  assert.equal(ct.party.find((m) => m.id === 'ally-3').deception.canBetrayAtHighTrust, true);

  const av = instantiatePresetCampaign('avalon-roundtable');
  assert.equal(av.directorConfig.boardGameModules.avalonSecretRoles.enabled, true);
  assert.equal(av.directorConfig.boardGameModules.catanResourceWar.enabled, true);
  assert.equal(av.directorConfig.durationMode, 'short-sprint');
  assert.equal(av.party.find((m) => m.id === 'ally-3').deception.active, true);

  const sg = instantiatePresetCampaign('sanguo-stratagem');
  assert.equal(sg.directorConfig.boardGameModules.sanguoshaCombat.enabled, true);
  assert.equal(sg.directorConfig.boardGameModules.catanResourceWar.enabled, true);
  assert.equal(sg.directorConfig.durationMode, 'feature-4h');
  assert.equal(sg.party.find((m) => m.id === 'ally-3').deception.canBetrayAtHighTrust, true);

  const vg = instantiatePresetCampaign('vegas-gambit');
  assert.equal(vg.directorConfig.boardGameModules.texasHoldemGambit.enabled, true);
  assert.equal(vg.directorConfig.boardGameModules.unoChainReaction.enabled, true);
  assert.equal(vg.directorConfig.boardGameModules.monopolyTrading.enabled, true);
  assert.equal(vg.directorConfig.durationMode, 'short-sprint');

  const ty = instantiatePresetCampaign('tycoon-archipelago');
  assert.equal(ty.directorConfig.boardGameModules.monopolyTrading.enabled, true);
  assert.equal(ty.directorConfig.boardGameModules.catanResourceWar.enabled, true);
  assert.equal(ty.directorConfig.durationMode, 'endless-chapters');

  const sp = instantiatePresetCampaign('spire-labyrinth');
  assert.equal(sp.directorConfig.boardGameModules.deckbuilderRoguelike.enabled, true);
  assert.equal(sp.directorConfig.boardGameModules.dndTactical.enabled, true);
  assert.equal(sp.directorConfig.durationMode, 'endless-chapters');
  assert.equal(sp.worldMap.mapTopology, 'multi-realm');
  assert.ok(Array.isArray(sp.worldMap.realms) && sp.worldMap.realms.length >= 3);

  // Thematic defaults on classic genres (all freely toggleable, werewolfExile OFF on all other 26)
  assert.equal(instantiatePresetCampaign('yunjin-wenjian').directorConfig.boardGameModules.werewolfExile.enabled, false);
  assert.equal(instantiatePresetCampaign('cthulhu-1928').directorConfig.boardGameModules.cocSanity.enabled, true);
  assert.equal(instantiatePresetCampaign('manor-mystery').directorConfig.boardGameModules.jubenshaClueSearch.enabled, true);
  assert.equal(instantiatePresetCampaign('fantasy-dungeon').directorConfig.boardGameModules.dndTactical.enabled, true);
  assert.equal(instantiatePresetCampaign('infinite-station').directorConfig.boardGameModules.deckbuilderRoguelike.enabled, true);
  assert.equal(instantiatePresetCampaign('palace-intrigue').directorConfig.boardGameModules.catanResourceWar.enabled, true);
});

test('world-presets.js and presets.test.mjs pass repository machine/IP/secret hygiene audit (zero forbidden tokens)', () => {
  const { violations: pkgViolations } = auditDirectory(
    path.join(REPO_ROOT, 'packages', 'dsh-trpg-desk', 'systems'),
  );
  assert.deepEqual(pkgViolations, [], `Forbidden tokens found in systems/: ${JSON.stringify(pkgViolations)}`);

  const { violations: testViolations } = auditDirectory(path.join(REPO_ROOT, 'tests'));
  assert.deepEqual(testViolations, [], `Forbidden tokens found in tests/: ${JSON.stringify(testViolations)}`);
});
