import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  WORLD_PRESETS_VERSION,
  BUILT_IN_CAMPAIGNS,
  BUILT_IN_CAMPAIGN_MAP,
  getPresetById,
  listPresetSummaries,
  normalizeWorldFramework,
  applyWorldFramework,
  instantiatePresetCampaign,
  buildAiWorldForgePrompt,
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

const EXPECTED_20_IDS = [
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
];

const EXPECTED_ENDINGS = ['true', 'heroic', 'bittersweet', 'twist', 'bond', 'doom'];

test('world-presets.js is a pure zero-dependency ES module portable across Node, Browser, and Android WebView', () => {
  const source = fs.readFileSync(PRESETS_MODULE_PATH, 'utf8');
  assert.equal(WORLD_PRESETS_VERSION, '2.0.0');
  // Must not import node:* builtins or external packages
  assert.equal(/from\s+['"]node:/i.test(source), false, 'Must not import node:* modules');
  assert.equal(/import\s*\(\s*['"]node:/i.test(source), false, 'Must not dynamic-import node:* modules');
  assert.equal(/\brequire\s*\(/.test(source), false, 'Must not use CommonJS require()');
});

test('BUILT_IN_CAMPAIGNS & listPresetSummaries expose all 20 distinct genres and gallery cards', () => {
  assert.equal(BUILT_IN_CAMPAIGNS.length, 20);
  assert.deepEqual(
    BUILT_IN_CAMPAIGNS.map((p) => p.id),
    EXPECTED_20_IDS,
  );

  const summaries = listPresetSummaries();
  assert.equal(summaries.length, 20);

  const titles = new Set();
  const genres = new Set();
  const currencies = new Set();

  for (const card of summaries) {
    assert.ok(BUILT_IN_CAMPAIGN_MAP[card.id], `Map entry missing for ${card.id}`);
    assert.equal(getPresetById(card.id)?.id, card.id);
    assert.ok(card.title.length >= 6, `Title too short for ${card.id}`);
    assert.ok(card.subtitle.length >= 10, `Subtitle too short for ${card.id}`);
    assert.ok(card.genreTag.length >= 2);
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

    titles.add(card.title);
    genres.add(card.genreTag);
    currencies.add(card.currencyName);
  }

  assert.equal(titles.size, 20, 'All 20 campaign titles must be unique');
  assert.equal(genres.size, 20, 'All 20 genre tags must be unique');
  assert.equal(currencies.size, 20, 'All 20 campaigns should have world-distinct currency names');
});

test('All 20 presets instantiate into complete v2.0.0 states with bespoke attributes, shops, skills, 6 endings, Fog-of-War secrets, and partyBeats', () => {
  const attributeSignatures = new Set();
  const globalShopTplIds = new Set();
  const globalSkillIds = new Set();

  for (const presetId of EXPECTED_20_IDS) {
    const state = instantiatePresetCampaign(presetId);

    assert.equal(state.schemaVersion, 2);
    assert.equal(state.engineVersion, '2.0.0');
    assert.equal(state.revision, 1);
    assert.equal(state.campaign.presetId, presetId);
    assert.equal(state.campaign.status, 'playing');

    // 1. World-specific Attributes & Vitals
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

    // 2. Bespoke Economy & Shop (8..12 items across all 4 shelves)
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

    // 3. Bespoke Skill Tree (4..6 categories x 3 skills = 12..18 skills) & 4 free skill points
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
    assert.equal(state.progression.skills.length, fw.skillTree.length);
    for (const sk of fw.skillTree) {
      assert.ok(state.skillTree[sk.id], `${presetId}: missing skill "${sk.id}" in state.skillTree map`);
      assert.equal(
        globalSkillIds.has(sk.id),
        false,
        `${presetId}: duplicate skill id "${sk.id}"`,
      );
      globalSkillIds.add(sk.id);
    }

    // 4. Poker (54 cards) & Bespoke World Card Decks
    assert.equal(state.randomizers.poker.drawPile.length, 54);
    assert.ok(state.randomizers.decks.identity.drawPile.length >= 2);
    assert.ok(state.randomizers.decks.ability.drawPile.length >= 3);
    assert.ok(state.randomizers.decks.item.drawPile.length >= 3);

    // 5. Blueprint: 4 routes + 6 thematic endings
    assert.equal(state.blueprint.routeBranches.length, 4, `${presetId}: must have 4 routeBranches`);
    assert.equal(state.blueprint.endings.length, 6, `${presetId}: must have 6 endings`);
    assert.deepEqual(
      state.blueprint.endings.map((e) => e.id),
      EXPECTED_ENDINGS,
    );
    for (const ending of state.blueprint.endings) {
      assert.ok(ending.title.length >= 4);
      assert.ok(ending.hint.length >= 6);
      assert.ok(ending.epilogue.length >= 10);
      assert.equal(ending.unlocked, false);
    }

    // 6. Director Config, Fog-of-War, Boss & Doom Clock
    assert.equal(state.directorConfig.fogOfWar.maskHiddenSecrets, true);
    assert.equal(state.directorConfig.fogOfWar.maskExactAffinity, true);
    assert.equal(state.directorConfig.rollConfig.triggerMode, 'manual');
    assert.ok(state.directorConfig.boss.enabled);
    assert.ok(state.clock && state.clock.max >= 4);

    // 7. Companions: Fog-of-War hiddenSecrets + relationship
    assert.ok(state.party.length >= 2 && state.party.length <= 3, `${presetId}: party count=${state.party.length}`);
    for (const ally of state.party) {
      assert.ok(ally.publicRole && ally.publicRole.length >= 2);
      assert.equal(ally.lifeStatus, 'active');
      assert.ok(Array.isArray(ally.hiddenSecrets) && ally.hiddenSecrets.length >= 1);
      for (const sec of ally.hiddenSecrets) {
        assert.equal(sec.revealed, false, `${presetId}/${ally.name}: secret must start unrevealed`);
        assert.ok(sec.hint.length >= 6, `${presetId}/${ally.name}: secret hint too short`);
        assert.ok(sec.truth.length >= 10, `${presetId}/${ally.name}: secret truth too short`);
        assert.notEqual(sec.hint, sec.truth, `${presetId}/${ally.name}: hint must not leak raw truth verbatim`);
      }
      assert.equal(typeof ally.relationship.affinity, 'number');
      assert.equal(typeof ally.relationship.trust, 'number');
      assert.ok(ally.relationship.stage.length >= 2);
      assert.ok(ally.relationship.assistBonus >= 1);
    }

    // 8. Theatrical Opening Scene + partyBeats + 4 choices & choiceContexts
    assert.ok(state.scene.context.includes('【GM 场面】'), `${presetId}: opening context must use theatrical format`);
    assert.ok(
      Array.isArray(state.scene.partyBeats) && state.scene.partyBeats.length >= 2,
      `${presetId}: opening scene missing partyBeats`,
    );
    for (const beat of state.scene.partyBeats) {
      assert.ok(beat.name && beat.action && beat.line);
    }
    assert.equal(state.scene.choices.length, 4, `${presetId}: opening scene must offer 4 immediate choices`);
    assert.equal(state.scene.choiceContexts.length, 4, `${presetId}: choiceContexts must match choices length`);
  }
});

test('Genre-specific resurrectionLaw, partyEcology, and ensemble casts match worldview specifications', () => {
  const station = instantiatePresetCampaign('infinite-station');
  assert.equal(station.directorConfig.resurrectionLaw, 'hub-exchange-revive');
  assert.equal(station.directorConfig.worldAndPacing.revealStyle, 'infinite-flow');

  const eerie = instantiatePresetCampaign('eerie-revival');
  assert.equal(eerie.directorConfig.resurrectionLaw, 'mystic-revival');

  const train = instantiatePresetCampaign('doomsday-train');
  assert.equal(train.directorConfig.resurrectionLaw, 'realistic-no-resurrection');

  const farming = instantiatePresetCampaign('xianxia-farming');
  assert.equal(farming.directorConfig.resurrectionLaw, 'mystic-revival');

  const retirement = instantiatePresetCampaign('cozy-retirement');
  assert.equal(retirement.directorConfig.resurrectionLaw, 'story-armor');

  const romance = instantiatePresetCampaign('urban-romance');
  assert.equal(romance.directorConfig.partyEcology, 'pure-coop');
  assert.equal(romance.directorConfig.resurrectionLaw, 'story-armor');
  assert.equal(romance.party.length, 3, 'urban-romance must have 3 heroines');
  assert.ok(romance.party.every((m) => m.faction === 'ally'));

  const manor = instantiatePresetCampaign('manor-mystery');
  assert.equal(manor.directorConfig.partyEcology, 'fog-recruitment');
  assert.equal(manor.directorConfig.resurrectionLaw, 'realistic-no-resurrection');

  const royale = instantiatePresetCampaign('ark-royale');
  assert.equal(royale.directorConfig.partyEcology, 'faction-pvp');
  assert.ok(royale.party.some((m) => m.faction === 'unrecruitable-rival'));

  const palace = instantiatePresetCampaign('palace-intrigue');
  assert.equal(palace.directorConfig.partyEcology, 'fog-recruitment');

  const villain = instantiatePresetCampaign('villain-rewrite');
  assert.equal(villain.directorConfig.partyEcology, 'fog-recruitment');
});

test('instantiatePresetCampaign supports userOverrides without mutating built-in preset objects', () => {
  const originalName = getPresetById('xianxia-farming').startingPlayer.name;
  const customState = instantiatePresetCampaign('xianxia-farming', {
    campaignId: 'run-custom-farm',
    title: '青云种田二周目',
    startingBalance: 1888,
    protagonist: {
      name: '墨长青',
      role: '隐世灵植丹师',
      traits: ['百草通灵', '稳健苟道'],
    },
    directorOverrides: {
      pacingSpeed: 1,
      difficultyTier: 'relaxed',
    },
  });

  assert.equal(customState.campaign.id, 'run-custom-farm');
  assert.equal(customState.campaign.title, '青云种田二周目');
  assert.equal(customState.player.name, '墨长青');
  assert.equal(customState.player.role, '隐世灵植丹师');
  assert.deepEqual(customState.player.skills, ['百草通灵', '稳健苟道']);
  assert.equal(customState.economy.balance, 1888);
  assert.equal(customState.directorConfig.worldAndPacing.pacingSpeed, 1);
  assert.equal(customState.directorConfig.randomness.difficultyTier, 'relaxed');

  // Built-in preset remains untouched
  assert.equal(getPresetById('xianxia-farming').startingPlayer.name, originalName);

  assert.throws(
    () => instantiatePresetCampaign('non-existent-preset-id'),
    (err) => err && err.code === 'PRESET_NOT_FOUND',
  );
});

test('applyWorldFramework & buildAiWorldForgePrompt power custom `+` AI Adaptive World Forging', () => {
  const prompt = buildAiWorldForgePrompt({
    title: '深渊一万米：潜艇怪兽食堂',
    idea: '在深海一万米蒸汽潜艇里猎杀克苏鲁海怪并做成米其林料理抚慰船员理智的奇幻经营冒险',
    genreHint: '深海美食探险',
    protagonist: { name: '林主厨', role: '深潜铁锅舰长' },
    partyEcology: 'pure-coop',
    resurrectionLaw: 'mystic-revival',
  });

  assert.ok(prompt.includes('forge_world'));
  assert.ok(prompt.includes('深渊一万米：潜艇怪兽食堂'));
  assert.ok(prompt.includes('attributesSchema'));
  assert.ok(prompt.includes('vitalsSchema'));
  assert.ok(prompt.includes('shopCatalog'));
  assert.ok(prompt.includes('skillTree'));
  assert.ok(prompt.includes('hiddenSecrets'));
  assert.ok(prompt.includes('partyBeats'));

  // Blank draft campaign state before AI `forge_world`
  const draftState = {
    schemaVersion: 2,
    revision: 1,
    campaign: {
      id: 'run-abyss-bistro',
      title: '深渊一万米：潜艇怪兽食堂',
      status: 'draft',
      statusLabel: '待开场',
    },
    scene: { id: 'opening', choices: [], choiceContexts: [] },
    player: null,
    party: [],
    clues: [],
    log: [],
    blueprint: {
      unlockedEndings: ['heroic'], // Should be preserved across re-forges!
    },
  };

  // Simulated AI GM payload for `trpg_update action="forge_world"` (using flat skillTree & customCards shorthand)
  const aiGeneratedFramework = {
    worldId: 'abyss-bistro',
    worldTitle: '深渊一万米：潜艇怪兽食堂',
    genreTag: '深海怪兽料理',
    attributesSchema: [
      { key: 'knife_art', label: '深海解牛刀工', defaultVal: 14, desc: '剖解巨型甲壳海怪食材' },
      { key: 'sonar_nav', label: '声呐潜航', defaultVal: 13, desc: '海沟暗流操控与潜猎' },
      { key: 'umami_magic', label: '古神鲜味调和', defaultVal: 14, desc: '化不可名状毒素为绝顶鲜美汤底' },
      { key: 'pressure_will', label: '万米抗压心智', defaultVal: 12, desc: '深渊幽闭与海妖歌声抗性' },
    ],
    vitalsSchema: [
      { key: 'hull', label: '潜艇耐压壳与体魄', value: 110, max: 110, hp: true },
      { key: 'aroma', label: '厨神灵感火候', value: 85, max: 100 },
      { key: 'abyss_san', label: '深海清明度', value: 90, max: 100 },
    ],
    currencyName: '发光深海珍珠',
    currencySymbol: '珠',
    startingBalance: 520,
    tokenName: '黄金主厨汤杓章',
    shopName: '海沟灯笼鱼黑市补给站',
    shopCatalog: [
      { id: 'ab-salt', name: '热泉硫磺海盐罐', category: 'consumable', rarity: 'common', price: 60, effectText: '恢复30点深海清明度' },
      { id: 'ab-cleaver', name: '陨铁破甲斩骨厨刀', category: 'equipment', rarity: 'epic', price: 260, rollBonus: 3, effectText: '刀工检定+3' },
      { id: 'ab-manual', name: '《海怪刺生去毒百解》', category: 'skillbook', rarity: 'rare', price: 180, effectText: '+1技能点' },
      { id: 'ab-blindbox', name: '沉船密封腌菜陶罐', category: 'mystery_pack', rarity: 'epic', price: 200, effectText: '随机食谱奇物卡' },
    ],
    // Flat skillTree list to verify auto-categorization in normalizeWorldFramework
    skillTree: [
      { id: 'sashimi-cut', name: '触手刺身极速改刀', category: 'culinary', categoryLabel: '深渊厨艺', attrKey: 'knife_art' },
      { id: 'broth-purify', name: '热泉高汤净毒术', category: 'culinary', categoryLabel: '深渊厨艺', attrKey: 'umami_magic' },
      { id: 'harpoon-hunt', name: '鱼叉主炮精准捕猎', category: 'submarine', categoryLabel: '潜艇捕猎', attrKey: 'sonar_nav' },
      { id: 'silent-dive', name: '静音潜航避鲸术', category: 'submarine', categoryLabel: '潜艇捕猎', attrKey: 'sonar_nav' },
    ],
    customCards: [
      { id: 'card-chef', deck: 'identity', name: '深渊三星铁厨', rarity: 'epic', effectText: '料理检定+2' },
      { id: 'card-flame', deck: 'ability', name: '猛火颠勺爆香', rarity: 'rare', advantage: true, effectText: '本次检定获得优势' },
      { id: 'card-pot', deck: 'item', name: '永沸火山石汤锅', rarity: 'legendary', effectText: '炖煮任何海怪肉皆可回满全船精力' },
    ],
    directorOverrides: {
      revealStyle: 'open-sandbox',
      pacingSpeed: 3,
      partyEcology: 'pure-coop',
      resurrectionLaw: 'mystic-revival',
      boss: {
        name: '一万米海沟巨兽·利维坦帝王蟹',
        doomClock: { label: '深渊海沟晚宴开席倒计时', value: 1, max: 6 },
      },
    },
    blueprint: {
      corePremise: '驾驶潜艇餐车征服一万米海沟食谱！',
      endings: [
        { type: 'true', title: '深海食神：征服古神胃袋的传奇盛宴', hint: '做出传说中的七彩帝王蟹浓汤' },
      ],
    },
    startingPlayer: {
      name: '林主厨',
      role: '深潜铁锅号舰长兼主厨',
      items: ['家传玄铁炒勺', '海沟食谱笔记'],
    },
    startingParty: [
      {
        id: 'ally-mermaid',
        name: '珊朵拉',
        publicRole: '贪吃人类炸虾的深海人鱼声呐员',
        secrets: [
          {
            category: 'identity',
            hint: '深海巨兽听见她的哼唱都会乖乖浮出暗礁。',
            truth: '她是海沟皇族逃婚小公主，为了吃遍陆地美食才瞒着身份上船打工。',
          },
        ],
        affinity: 40,
        trust: 45,
      },
    ],
    openingScene: {
      title: '热泉喷口前的巨型雪蟹影',
      context: '【GM 场面】一万米黑曜海沟热泉翻涌，声呐屏亮起巨大的甲壳红点！\n\n【珊朵拉 · 扒着舷窗流口水】「舰长快看！那只大钳子拿来清蒸一定超甜！」',
      choices: ['发射捕蟹网鱼叉正面捕获（声呐潜航检定）', '先用黄油蒜蓉香气诱饵引它出洞（古神鲜味检定）'],
      choiceContexts: ['正面狩猎获取新鲜蟹钳食材', '智取诱捕降低潜艇碰撞风险'],
    },
  };

  const forged = applyWorldFramework(draftState, aiGeneratedFramework);

  assert.equal(forged.campaign.status, 'playing');
  assert.equal(forged.worldFramework.currencyName, '发光深海珍珠');
  assert.equal(forged.economy.balance, 520);
  assert.equal(forged.shop.stock.length, 4);
  assert.equal(forged.player.name, '林主厨');
  assert.equal(forged.player.attributes.knife_art, 14);
  assert.equal(forged.player.customStats[0].label, '潜艇耐压壳与体魄');
  assert.equal(forged.progression.categories.length, 2, 'Flat skillTree auto-grouped into 2 categories');
  assert.equal(Object.keys(forged.player.skillTree).length, 4);
  assert.equal(forged.party.length, 1);
  assert.equal(forged.party[0].hiddenSecrets[0].revealed, false);
  assert.equal(forged.blueprint.endings.length, 6, 'All 6 canonical ending slots hydrated');
  assert.equal(
    forged.blueprint.endings.find((e) => e.id === 'heroic')?.unlocked,
    true,
    'Previously unlocked ending preserved across forge_world',
  );
  assert.equal(forged.scene.partyBeats.length, 1, 'Auto-generated partyBeat for present companion');
  assert.equal(forged.clock.label, '深渊海沟晚宴开席倒计时');

  // Verify skill point refund when AI re-forges a brand-new skill tree mid-campaign
  forged.player.skillTree['sashimi-cut'].level = 2;
  forged.skillTree['sashimi-cut'].level = 2;
  forged.progression.skillPoints = 2;
  const normalizedReforge = normalizeWorldFramework({
    worldId: 'abyss-bistro-v2',
    worldTitle: '深渊二万米',
    skillTree: [{ id: 'brand-new-skill', name: '次元料理斩', category: 'apex', categoryLabel: '终极厨道' }],
  });
  applyWorldFramework(forged, normalizedReforge, { applyScene: false });
  assert.equal(forged.progression.skillPoints, 4, '2 spent points on replaced skill refunded back to pool (2+2=4)');
});

test('Seamless interoperability with director-config.js and items-economy-skills.js across preset worlds', () => {
  const state = instantiatePresetCampaign('cyberpunk-edge');
  ensureRichSystems(state);

  // Bespoke skill allocation & starter levels preserved
  assert.equal(state.skillTree['ice-breaker'].level, 1, 'Starter Lv.1 skill preserved through ensureRichSystems');
  allocateSkillPoint(state, 'ice-breaker', 1);
  assert.equal(state.skillTree['ice-breaker'].level, 2);
  assert.equal(state.progression.skillPoints, 3);

  // Bespoke shop purchase & poker draw
  const firstStock = state.shop.stock[0];
  assert.ok(firstStock.stockId);
  buyShopItem(state, firstStock.stockId);
  const pokerRes = drawPoker(state, 3);
  assert.equal(pokerRes.hand.length, 3);

  // Fog-of-War masking strips unrevealed companion secret truth
  const masked = maskStateForPlayer(state);
  assert.equal(masked.party[0].hiddenSecrets[0].truth, undefined);
  assert.ok(masked.party[0].hiddenSecrets[0].hint.length > 0);

  // Manual pending roll auto-matches bespoke world skill
  createPendingRoll(state, {
    label: '黑入天穹安保ICE防火墙',
    dc: 14,
    skillId: 'ice-breaker',
  });
  const rollRes = resolveManualRoll(state, {});
  assert.equal(rollRes.skillBonus, 2);

  // Director prompt & NG+ reset preserving unlocked endings
  const prompt = compileDirectorSystemPrompt(state);
  assert.ok(prompt.includes('欧金信用点'));
  unlockEnding(state, 'true', {});
  const resetRes = resetRunKeepEndings(state);
  assert.equal(resetRes.runCount, 2);
  assert.deepEqual(resetRes.unlockedEndings, ['true']);
});

test('world-presets.js and presets.test.mjs pass repository desensitization & hygiene audit (zero forbidden tokens)', () => {
  const { violations: pkgViolations } = auditDirectory(
    path.join(REPO_ROOT, 'packages', 'dsh-trpg-desk'),
  );
  assert.deepEqual(pkgViolations, [], `Forbidden tokens found in packages/dsh-trpg-desk: ${JSON.stringify(pkgViolations)}`);

  const { violations: testViolations } = auditDirectory(path.join(REPO_ROOT, 'tests'));
  assert.deepEqual(testViolations, [], `Forbidden tokens found in tests/: ${JSON.stringify(testViolations)}`);
});
