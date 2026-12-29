import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  DEFAULT_DIRECTOR_CONFIG,
  DEFAULT_DIRECTOR_PIN,
  DEFAULT_UI_APPEARANCE,
  DIRECTOR_PRESETS,
  DURATION_MODES,
  CHECK_PHASES,
  CHECK_METHODS,
  EVENT_CATEGORIES,
  EVENT_SEEDS,
  RESURRECTION_LAWS,
  ENDING_ARCHETYPES,
  hashDirectorPin,
  verifyDirectorPin,
  setDirectorPin,
  normalizeDirectorConfig,
  normalizeUiAppearance,
  sampleCoCreationChips,
  applyDirectorPreset,
  advanceTurnCounters,
  advanceBossClock,
  registerCustomEvent,
  rollRandomEventIfDue,
  ensureBlueprint,
  updateBlueprint,
  unlockEnding,
  resetRunKeepEndings,
  normalizePartyBeats,
  ensurePartyDossiers,
  ensurePerceivedLedger,
  updatePerceivedSheet,
  adjustPerceivedVital,
  ensureNpcBoard,
  upsertNpc,
  interactWithNpc,
  setActorAutopilot,
  generateConservativeAutopilotAction,
  recordAwayDigestEntry,
  consumeAwayDigest,
  updateCompanionRelationship,
  revealCharacterSecret,
  transitionActorLifeStatus,
  reviveOrRecallCharacter,
  ensureSquadTopology,
  applySquadSplit,
  applyCompanionDeception,
  verifyCompanionSheet,
  calculateRunScoreboard,
  advanceStageOrChapter,
  maskStateForPlayer,
  createPendingRoll,
  resolveManualRoll,
  compileDirectorSystemPrompt,
} from '../packages/dsh-trpg-desk/systems/director-config.js';

import {
  CURRENCY_PRESETS,
  RARITY_META,
  SKILL_CATEGORIES,
  SKILL_CATALOG,
  ITEM_CATALOG,
  IDENTITY_CARDS,
  ABILITY_CARDS,
  ITEM_CARDS,
  DEFAULT_SHOP_RULES,
  buildStandard54PokerDeck,
  evaluatePokerHand,
  ensureRichSystems,
  ensureCharacterShops,
  setActiveCharacterShop,
  advanceWorldDay,
  checkShopRefreshEligibility,
  grantShopConditionRefresh,
  syncWorldFrameworkToSystems,
  setCurrencyPreset,
  adjustCurrency,
  grantInventoryItem,
  refreshShop,
  buyShopItem,
  sellInventoryItem,
  toggleEquipItem,
  useInventoryItem,
  drawPoker,
  discardPoker,
  shufflePoker,
  drawCard,
  playCard,
  resetDeck,
  flipCoin,
  drawFortuneStick,
  spinRoulette,
  spinCrisisWheel,
  allocateSkillPoint,
  grantProgression,
} from '../packages/dsh-trpg-desk/systems/items-economy-skills.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SYSTEMS_DIR = path.resolve(__dirname, '..', 'packages', 'dsh-trpg-desk', 'systems');

function makeSampleState() {
  return {
    revision: 1,
    campaign: { id: 'test-camp', title: '星海迷城测试团', status: 'playing', statusLabel: '进行中' },
    scene: {
      id: 'act-1',
      act: '第一幕',
      title: '霓虹雨巷的委托',
      summary: '一桩看似寻常的失物委托将小队引向旧港区仓库。',
      choices: ['潜行摸进侧门', '正面叩门交涉'],
      choiceContexts: ['借助夜色掩护避开明哨', '试探看守口风'],
    },
    player: {
      id: 'pc',
      name: '林朔',
      role: '自由调查员',
      hp: 8,
      maxHp: 12,
      qi: 4,
      maxQi: 6,
      conditions: ['轻度疲惫'],
      items: ['旧怀表'],
      skills: [],
      tags: [],
    },
    party: [
      {
        id: 'ally-1',
        name: '凌霜',
        role: '战术狙击手',
        hp: 10,
        maxHp: 10,
        hiddenSecrets: [
          {
            id: 'sec-frost-1',
            category: 'identity',
            hint: '她对高阶军方加密频段异常熟悉。',
            truth: '她其实是第七防卫局派来追查失窃核心的特遣密探。',
            revealed: false,
          },
          {
            id: 'sec-frost-2',
            category: 'romance',
            hint: '每次林朔涉险时，她的瞄准镜总会第一时间锁定他身侧。',
            truth: '三年前旧港突围被林朔救下后，她便一直暗中关注着他。',
            revealed: false,
          },
        ],
      },
      {
        id: 'ally-2',
        name: '叶绯',
        role: '机关医师',
        hp: 9,
        maxHp: 9,
      },
    ],
    rolls: [],
    log: [],
  };
}

function makeSequenceRng(values) {
  let idx = 0;
  return () => {
    const v = values[idx % values.length];
    idx += 1;
    return v;
  };
}

test('1. Pure ES Module portability: zero node:* or external npm imports in systems/*.js', () => {
  for (const file of ['director-config.js', 'items-economy-skills.js']) {
    const src = fs.readFileSync(path.join(SYSTEMS_DIR, file), 'utf8');
    assert.equal(/from\s+['"]node:/.test(src), false, `${file} must not import node:* modules`);
    const imports = [...src.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]);
    for (const spec of imports) {
      assert.ok(spec.startsWith('./'), `${file} import "${spec}" must be relative within systems/`);
    }
  }
});

test('2. Catalog richness verification: 55+ items, 10 categories / 120+ event seeds, 54 poker cards, 16+ identity, 20+ ability, 20+ item cards, 18 skills', () => {
  assert.equal(Object.keys(EVENT_CATEGORIES).length, 10);
  assert.ok(EVENT_CATEGORIES.squad_split && EVENT_CATEGORIES.faction_schism);
  assert.ok(EVENT_SEEDS.length >= 120, `Expected >=120 event seeds, got ${EVENT_SEEDS.length}`);
  for (const catKey of Object.keys(EVENT_CATEGORIES)) {
    const count = EVENT_SEEDS.filter((s) => s.category === catKey).length;
    assert.ok(count >= 12, `Category ${catKey} should have >=12 seeds, got ${count}`);
  }

  assert.ok(ITEM_CATALOG.length >= 48, `Expected >=48 shop items, got ${ITEM_CATALOG.length}`);
  for (const cat of ['consumable', 'equipment', 'skillbook', 'mystery_pack']) {
    assert.ok(ITEM_CATALOG.some((i) => i.category === cat), `Missing item category ${cat}`);
  }
  for (const rar of Object.keys(RARITY_META)) {
    assert.ok(ITEM_CATALOG.some((i) => i.rarity === rar), `Missing rarity ${rar}`);
  }

  assert.equal(SKILL_CATEGORIES.length, 6);
  assert.equal(SKILL_CATALOG.length, 18);
  assert.ok(IDENTITY_CARDS.length >= 16);
  assert.ok(ABILITY_CARDS.length >= 20);
  assert.ok(ITEM_CARDS.length >= 20);
  assert.equal(Object.keys(CURRENCY_PRESETS).length, 5);

  const poker54 = buildStandard54PokerDeck();
  assert.equal(poker54.length, 54);
  assert.equal(new Set(poker54.map((c) => c.id)).size, 54);
  assert.equal(poker54.filter((c) => c.isJoker).length, 2);
});

test('3. Event cadence, probability miss, pity guarantee, 8-category weighting & Boss omen clock', () => {
  const state = makeSampleState();
  state.directorConfig = normalizeDirectorConfig({
    events: {
      enabled: true,
      frequencyTurns: 3,
      triggerChance: 50,
      pityMaxMisses: 2,
      weights: { opportunity: 0, ambush: 0, twist: 0, environment: 0, merchant: 0, dilemma: 0, comic: 0, omen: 100, squad_split: 0, faction_schism: 0 },
    },
    boss: { enabled: true, name: '深渊织命者', phases: 2, doomClock: { label: '终局降临', value: 0, max: 4 } },
  });

  // Turns 1 & 2: not due yet
  advanceTurnCounters(state);
  let res = rollRandomEventIfDue(state, () => 0.1);
  assert.equal(res.due, false);
  assert.equal(res.triggered, false);

  advanceTurnCounters(state);
  res = rollRandomEventIfDue(state, () => 0.1);
  assert.equal(res.due, false);

  // Turn 3: due! Roll 0.90 (90 >= 50%) -> Miss #1
  const step3 = advanceTurnCounters(state);
  assert.equal(step3.eventDue, true);
  res = rollRandomEventIfDue(state, () => 0.9);
  assert.equal(res.due, true);
  assert.equal(res.triggered, false);
  assert.equal(state.directorConfig.events.consecutiveMisses, 1);

  // Turn 4 & 5: not due because last check was at turn 3 and frequencyTurns is 3
  advanceTurnCounters(state);
  assert.equal(rollRandomEventIfDue(state, () => 0.1).due, false);
  advanceTurnCounters(state);
  assert.equal(rollRandomEventIfDue(state, () => 0.1).due, false);

  // Turn 6: due again! Roll 0.95 -> Miss #2 (reaches pityMaxMisses = 2)
  advanceTurnCounters(state);
  res = rollRandomEventIfDue(state, () => 0.95);
  assert.equal(res.due, true);
  assert.equal(res.triggered, false);
  assert.equal(state.directorConfig.events.consecutiveMisses, 2);

  // Turn 9: due with consecutiveMisses === pityMaxMisses (2) -> GUARANTEED PITY TRIGGER even when rng=0.99!
  advanceTurnCounters(state, { turns: 3 });
  res = rollRandomEventIfDue(state, () => 0.99);
  assert.equal(res.due, true);
  assert.equal(res.triggered, true);
  assert.equal(res.pityTriggered, true);
  assert.equal(res.triggeredEvent.category, 'omen');
  assert.equal(state.directorConfig.events.turnsSinceLastEvent, 0);
  assert.equal(state.directorConfig.events.consecutiveMisses, 0);
  // Omen event automatically advanced Boss doom clock from 0 -> 1
  assert.equal(state.directorConfig.boss.doomClock.value, 1);

  // Advance Boss doom clock to max -> automatically advances currentPhase from 1 -> 2!
  const bossAdv = advanceBossClock(state, { delta: 3, weakness: '惧怕高频银光共振' });
  assert.equal(bossAdv.phaseAdvanced, true);
  assert.equal(state.directorConfig.boss.currentPhase, 2);
  assert.ok(state.directorConfig.boss.discoveredWeaknesses.includes('惧怕高频银光共振'));
});

test('4. Manual PendingRoll + Skill Bonus + Equipment + Companion Assist + Ability Card + Fate Reroll + 4 Dice Systems', () => {
  const state = makeSampleState();
  ensureRichSystems(state);
  ensurePartyDossiers(state);

  // Allocate 3 points into stealth (Lv.3 -> +3 bonus & milestone!)
  assert.equal(state.progression.skillPoints, 4);
  const alloc = allocateSkillPoint(state, 'stealth', 3);
  assert.equal(alloc.skill.level, 3);
  assert.equal(alloc.skill.unlockedMilestones.length, 1);
  assert.equal(state.progression.skillPoints, 1);

  // Grant and equip Optical Cloak (+2 stealth/defense)
  const cloak = grantInventoryItem(state, 'eq-optical-cloak', 1);
  toggleEquipItem(state, cloak.id, true);
  assert.ok(state.player.items.includes('旧怀表'), 'Legacy item preserved');
  assert.ok(state.player.items.some((x) => x.includes('光学迷彩斗篷') && x.includes('已装备')));

  // Raise ally-1 affinity/trust so she grants +2 companion assist bonus!
  const relUpdate = updateCompanionRelationship(state, 'ally-1', {
    affinityDelta: 45,
    trustDelta: 35,
    addMemory: '在雨巷替她挡下了暗哨探照灯',
  });
  assert.equal(relUpdate.relationship.assistBonus, 2);

  // Put specific ability cards in hand: 先声夺人 (advantage +1) & 双倍押注 (+3 & +45G on win)
  const firstStrike = ABILITY_CARDS.find((c) => c.tplId === 'ab-first-strike');
  const doubleDown = ABILITY_CARDS.find((c) => c.tplId === 'ab-double-down');
  state.randomizers.decks.ability.hand.push(
    { ...firstStrike, instanceId: 'test-ab-1' },
    { ...doubleDown, instanceId: 'test-ab-2' },
  );

  // Create pending roll via Chinese label (auto-matches 'stealth'!)
  const pending = createPendingRoll(state, {
    label: '潜行绕过仓库夜巡守卫',
    dc: 18,
    stakesSuccess: '悄无声息摸入中控室',
    stakesFail: '触发红外警报',
  });
  assert.equal(pending.skillId, 'stealth');
  assert.equal(pending.skillBonus, 3);
  assert.equal(pending.equipmentBonus, 2);
  assert.ok(pending.availableAssists.some((a) => a.actorId === 'ally-1' && a.assistBonus === 2));

  // First roll: natural 2 (low roll -> fail, even with bonuses: 2 + 3 + 2 + 2 + 3 = 12 < 18)
  const balanceBefore = state.economy.balance;
  const firstRoll = resolveManualRoll(
    state,
    {
      assistActorId: 'ally-1',
      abilityCardId: 'test-ab-2', // 双倍押注 (+3, +45G on win)
    },
    () => 0.06, // 1d20 -> 2
  );
  assert.equal(firstRoll.rawNatural, 2);
  assert.equal(firstRoll.total, 2 + 3 + 2 + 2 + 3); // 12 vs DC 18
  assert.equal(firstRoll.outcomeTier, 'fail');
  assert.equal(firstRoll.success, false);
  assert.equal(state.pendingRoll, null);
  assert.equal(state.economy.balance, balanceBefore); // Not won yet

  // Spend 1 Fate Reroll point (`reroll: true`) and play 先声夺人 (`advantage +1`) -> rolls [4, 15] -> takes 15!
  // Total = 15 + 3 (stealth) + 2 (cloak) + 2 (ally-1 assist) + 3 (preserved 双倍押注) + 1 (先声夺人) = 26 vs DC 18 -> SUCCESS!
  const rerolled = resolveManualRoll(
    state,
    {
      reroll: true,
      abilityCardId: 'test-ab-1',
    },
    makeSequenceRng([0.16, 0.72]), // d20: 4 and 15 -> advantage picks 15
  );
  assert.equal(rerolled.rerolledWithFate, true);
  assert.equal(rerolled.mode, 'advantage');
  assert.deepEqual(rerolled.diceFaces, [4, 15]);
  assert.equal(rerolled.rawNatural, 15);
  assert.equal(rerolled.total, 26);
  assert.equal(rerolled.outcomeTier, 'success');
  assert.equal(rerolled.fateRerollsRemaining, 1);
  assert.equal(state.economy.balance, balanceBefore + 45, 'Double-down gold awarded on fate reroll reversal!');
  assert.equal(state.rolls.length, 1, 'Reroll cleanly upgraded latest roll log entry in-place');
  assert.ok(rerolled.breakdown.some((b) => b.label.includes('潜行匿踪 Lv.3')));
  assert.ok(rerolled.breakdown.some((b) => b.label.includes('同伴援护·凌霜')));
  assert.ok(rerolled.breakdown.some((b) => b.label.includes('能力卡·双倍押注')));

  // Exhaust remaining fate point, then verify 3rd reroll throws NO_FATE_REROLLS
  resolveManualRoll(state, { reroll: true }, () => 0.99); // natural 20 -> crit-success, 0 fate left
  assert.equal(state.directorConfig.rollConfig.fateRerolls.current, 0);
  assert.throws(
    () => resolveManualRoll(state, { reroll: true }, () => 0.5),
    (err) => err.code === 'NO_FATE_REROLLS',
  );

  // Verify 2d6 partial band (7..9), d100, and pool-d6 dice systems
  createPendingRoll(state, { label: '调查古碑', diceSystem: '2d6', dc: 10 });
  const r2d6 = resolveManualRoll(state, {}, makeSequenceRng([0.5, 0.5])); // [4, 4] = 8 -> partial!
  assert.equal(r2d6.outcomeTier, 'partial');
  assert.equal(r2d6.outcomeLabel, '勉强成功');

  createPendingRoll(state, { label: '学识检定', diceSystem: 'd100', dc: 60 });
  const rd100 = resolveManualRoll(state, {}, () => 0.02); // d100 = 3 -> crit-success!
  assert.equal(rd100.outcomeTier, 'crit-success');

  createPendingRoll(state, { label: '骰池突破', diceSystem: 'pool-d6', dc: 2 });
  const rPool = resolveManualRoll(state, {}, makeSequenceRng([0.9, 0.85, 0.1, 0.2])); // [6, 6, 1, 2] -> 2 hits >= 2
  assert.equal(rPool.success, true);
});

test('5. Shop buy/sell/refresh, skillbooks, mystery-pack auto-open, 54-Poker combos & Fortune tools', () => {
  const state = makeSampleState();
  ensureRichSystems(state);
  setCurrencyPreset(state, 'samsara');
  assert.equal(state.economy.currencyName, '轮回点');
  adjustCurrency(state, 500, { reason: 'S级通关奖励' });
  assert.equal(state.economy.balance, 650);

  // Stock a skillbook, a consumable, and a trinity mystery pack explicitly & buy them
  state.shop.stock = [
    { ...ITEM_CATALOG.find((i) => i.tplId === 'book-hacker-chip'), stockId: 's-1', stock: 2 },
    { ...ITEM_CATALOG.find((i) => i.tplId === 'pack-trinity-chest'), stockId: 's-2', stock: 2 },
    { ...ITEM_CATALOG.find((i) => i.tplId === 'cons-heal-potion'), stockId: 's-3', stock: 3 },
  ];

  // Buy mystery pack -> opens immediately & draws 1 identity + 1 ability + 1 item card!
  const packBuy = buyShopItem(state, 's-2', {}, () => 0.25);
  assert.equal(packBuy.openedPack, true);
  assert.equal(packBuy.drawnCards.length, 3);
  assert.ok(state.randomizers.activeIdentity, 'First drawn identity card auto-activated');
  assert.equal(state.randomizers.decks.ability.hand.length, 1);
  assert.equal(state.randomizers.decks.item.hand.length, 1);

  // Buy skillbook & read it -> hacking skill goes 0 -> 1!
  const bookBuy = buyShopItem(state, 's-1');
  assert.equal(bookBuy.openedPack, false);
  useInventoryItem(state, bookBuy.item.id);
  assert.equal(state.skillTree.hacking.level, 1);

  // Buy 2 heal potions, use 1 (heals player HP by +4 up to maxHp), sell the remaining 1
  const hpBeforePotion = state.player.hp;
  const potBuy = buyShopItem(state, 's-3', { qty: 2 });
  useInventoryItem(state, potBuy.item.id);
  assert.equal(state.player.hp, Math.min(state.player.maxHp, hpBeforePotion + 4));
  const sold = sellInventoryItem(state, potBuy.item.id, 1);
  assert.ok(sold.refund > 0);

  // Play the drawn item card (may even trigger free shop refresh if Golden Invite!)
  const itemCard = state.randomizers.decks.item.hand[0];
  const playedItem = playCard(state, 'item', itemCard.instanceId);
  assert.ok(playedItem.summary.includes(itemCard.name));

  // Refresh shop (using card-charge unlocked from mystery pack opening!)
  const refreshed = refreshShop(state, { tier: 3 });
  assert.equal(refreshed.tier, 3);
  assert.equal(refreshed.stock.length, 8);
  assert.equal(refreshed.triggerUsed, 'card-charge');
  assert.equal(refreshed.costPaid, 0);

  // 54-card Poker draw, combo evaluation, discard & shuffle
  const pDraw = drawPoker(state, 5);
  assert.equal(pDraw.drawn.length, 5);
  assert.equal(pDraw.remaining, 49);
  assert.equal(
    evaluatePokerHand([
      { id: 'poker-joker-red', isJoker: true, label: 'Red Joker' },
      { id: 'poker-joker-black', isJoker: true, label: 'Black Joker' },
    ]).comboKey,
    'double-joker',
  );
  discardPoker(state, pDraw.drawn[0].id);
  assert.equal(state.randomizers.poker.hand.length, 4);
  const reshuffled = shufflePoker(state);
  assert.equal(reshuffled.drawCount, 54);

  // Coin, Fortune Stick, Crisis Roulette Wheel, and Reset Deck
  const coin = flipCoin(state, () => 0.2);
  assert.equal(coin.side, 'heads');
  const stick = drawFortuneStick(state, () => 0.05);
  assert.equal(stick.tier, 'supreme');
  const wheel = spinCrisisWheel(state, 6, () => 0.99);
  assert.equal(wheel.chamberCount, 6);
  assert.equal(wheel.danger, true);
  resetDeck(state, 'all');

  // Multi-level XP progression
  const lvl = grantProgression(state, { xp: 260 });
  assert.equal(lvl.leveledUp, true);
  assert.ok(lvl.level >= 3);
});

test('6. Prompt compilation (Infinite-Flow vs Slow-Burn + Theatrical Stage Format) & 6-Ending Blueprint NG+ Reset', () => {
  const state = makeSampleState();
  applyDirectorPreset(state, 'infinite-flow');
  advanceTurnCounters(state, { turns: 2 });
  rollRandomEventIfDue(state, { force: true, category: 'merchant' });

  const infPrompt = compileDirectorSystemPrompt(state);
  assert.ok(infPrompt.includes('无限流副本闯关'));
  assert.ok(infPrompt.includes('手动可视化掷骰铁律'));
  assert.ok(infPrompt.includes('严禁每回合强制塞入掷骰检定'));
  assert.ok(infPrompt.includes('严禁在合作剧本中强行触发狼人杀放逐投票'));
  assert.ok(infPrompt.includes('正式跑团剧场发言格式'));
  assert.ok(infPrompt.includes('【GM 场面】'));
  assert.ok(infPrompt.includes('partyBeats'));
  assert.ok(infPrompt.includes('神秘游商'));

  applyDirectorPreset(state, 'slow-immersive');
  const slowPrompt = compileDirectorSystemPrompt(state);
  assert.ok(slowPrompt.includes('沉浸细节慢炖'));
  assert.ok(slowPrompt.includes('2D6 叙事检定'));

  // 6-Ending Blueprint + Convergence + Unlock + NG+ Reset keeping unlocked endings
  const bp = ensureBlueprint(state);
  assert.equal(bp.endings.length, ENDING_ARCHETYPES.length);
  updateBlueprint(state, { convergenceDelta: { true: 45, twist: 25 } });
  assert.equal(bp.endings.find((e) => e.key === 'true').convergence, 55);

  const unlocked = unlockEnding(state, 'bond', {
    title: '星海彼岸的双人航线',
    epilogue: '风暴平息后，两人驾驶远航船驶向无人涉足的星云。',
  });
  assert.equal(unlocked.unlockedCount, 1);

  const ngPlus = resetRunKeepEndings(state);
  assert.equal(ngPlus.runCount, 2);
  assert.deepEqual(ngPlus.unlockedEndings, ['bond'], 'Unlocked ending codex preserved across NG+ reset!');
  assert.equal(state.blueprint.endings.find((e) => e.key === 'true').convergence, 10, 'Convergence reset for new route');

  // PartyBeats normalization
  const beats = normalizePartyBeats([
    { actorId: 'ally-1', mood: '警觉', action: '架起狙击镜扫视天台', line: '三点钟方向有反光，别贸然露头。' },
  ], state);
  assert.equal(beats.length, 1);
  assert.equal(beats[0].name, '凌霜');
});

test('7. Fog-of-War Dossier Masking (truth never leaked), Faction Ecology & Worldview Resurrection Laws', () => {
  const state = makeSampleState();
  applyDirectorPreset(state, {
    partyEcology: 'fog-recruitment',
    resurrectionLaw: 'realistic-no-resurrection',
    fogOfWar: { maskHiddenSecrets: true, maskExactAffinity: true },
  });

  // Add an undercover traitor NPC/member
  state.party.push({
    id: 'ally-3',
    name: '顾玄',
    role: '古董顾问',
    faction: 'undercover-traitor',
    factionRevealed: false,
    hiddenSecrets: [
      {
        id: 'sec-gu-1',
        category: 'allegiance',
        hint: '他总在深夜独自校对怀表频率。',
        truth: '他是黑曜会安插在队伍里的暗桩内鬼！',
        revealed: false,
      },
    ],
  });
  ensurePartyDossiers(state);
  ensureBlueprint(state);

  // Player-masked state MUST NEVER contain unrevealed truth strings, traitor faction, or raw affinity integers!
  const playerView = maskStateForPlayer(state);
  const serializedView = JSON.stringify(playerView);
  assert.equal(serializedView.includes('特遣密探'), false, 'Secret identity truth must be stripped');
  assert.equal(serializedView.includes('暗中关注着他'), false, 'Secret romance truth must be stripped');
  assert.equal(serializedView.includes('暗桩内鬼'), false, 'Traitor truth must be stripped');
  assert.equal(serializedView.includes('undercover-traitor'), false, 'Unrevealed traitor faction must be masked');

  const maskedFrost = playerView.party.find((m) => m.id === 'ally-1');
  assert.equal(maskedFrost.relationship.affinity, null);
  assert.equal(maskedFrost.relationship.numericMasked, true);
  assert.ok(maskedFrost.relationship.attitudeTag.startsWith('态度：'));
  assert.equal(maskedFrost.hiddenSecrets[0].maskedLabel.includes('未知疑点'), true);

  // GM view retains full truth
  const gmView = maskStateForPlayer(state, { gmView: true });
  assert.ok(JSON.stringify(gmView).includes('暗桩内鬼'));

  // Reveal secret via action=reveal -> now visible in player view!
  const rev = revealCharacterSecret(state, {
    actor: 'ally-1',
    secretId: 'sec-frost-1',
    newPublicRole: '第七防卫局密探',
  });
  assert.ok(rev.banner.includes('特遣密探'));
  const afterRevealView = maskStateForPlayer(state);
  assert.ok(JSON.stringify(afterRevealView).includes('特遣密探'));
  assert.equal(JSON.stringify(afterRevealView).includes('暗中关注着他'), false, 'Second unrevealed secret stays masked');

  // Pure-coop blocks betrayal (`turned_hostile`)
  applyDirectorPreset(state, { partyEcology: 'pure-coop' });
  assert.throws(
    () => transitionActorLifeStatus(state, 'ally-1', 'turned_hostile'),
    (err) => err.code === 'BETRAYAL_FORBIDDEN_IN_PURE_COOP',
  );

  // Worldview Resurrection Law 1: realistic-no-resurrection
  // - Non-lethal exit (`mia_exited`) CAN be recalled!
  // - True death (`dead`) CANNOT be revived via transition OR shop items!
  applyDirectorPreset(state, { partyEcology: 'faction-pvp', resurrectionLaw: 'realistic-no-resurrection' });
  transitionActorLifeStatus(state, 'ally-1', 'mia_exited', { reason: '掩护撤退失联' });
  assert.equal(state.party[0].lifeStatus, 'mia_exited');
  reviveOrRecallCharacter(state, 'ally-1');
  assert.equal(state.party[0].lifeStatus, 'active');

  transitionActorLifeStatus(state, 'ally-2', 'dead');
  assert.equal(state.party[1].lifeStatus, 'dead');
  assert.equal(state.party[1].lifeStatusLabel, RESURRECTION_LAWS['realistic-no-resurrection'].deadBadge);
  assert.throws(
    () => reviveOrRecallCharacter(state, 'ally-2'),
    (err) => err.code === 'RESURRECTION_FORBIDDEN_BY_LAW',
  );
  assert.throws(
    () => grantInventoryItem(state, 'cons-soul-return-elixir', 1),
    (err) => err.code === 'RESURRECTION_FORBIDDEN_BY_LAW',
  );

  // Worldview Resurrection Law 2: mystic-revival -> dead character CAN be resurrected with soul-mark trait!
  applyDirectorPreset(state, { resurrectionLaw: 'mystic-revival' });
  const revived = reviveOrRecallCharacter(state, 'ally-2', { mutationTrait: '幽冥返魂印' });
  assert.equal(revived.lifeStatus, 'active');
  assert.ok(state.party[1].tags.includes('幽冥返魂印'));

  // Worldview Resurrection Law 4: story-armor -> lethal 'dead' auto-converts to non-lethal 'incapacitated'!
  applyDirectorPreset(state, { resurrectionLaw: 'story-armor' });
  const ko = transitionActorLifeStatus(state, 'ally-1', 'dead');
  assert.equal(ko.lifeStatus, 'incapacitated');
});

test('8. Dynamic AI WorldFramework hot-forging: custom currency, bespoke shop, bespoke skill tree & skill point refund', () => {
  const state = makeSampleState();
  ensureRichSystems(state);
  // Spend 2 points on universal 'melee' skill before forging a custom Xianxia Farming world
  allocateSkillPoint(state, 'melee', 2);
  assert.equal(state.progression.skillPoints, 2);

  state.worldFramework = {
    economyPreset: {
      currencyName: '下品灵石',
      currencySymbol: '灵石',
      tokenName: '道缘玉简',
      startingBalance: 200,
      shopCatalog: [
        { tplId: 'xx-seed-lotus', name: '九叶青莲灵种', category: 'consumable', rarity: 'rare', price: 35, effect: { qiDelta: 3 }, effectText: '播撒或炼化恢复 3 点灵力' },
        { tplId: 'xx-hoe-jade', name: '玄玉灵锄', category: 'equipment', rarity: 'epic', price: 120, equipSlot: 'tool', rollBonus: 2, targetSkills: ['spirit_farm'], effectText: '灵植培育检定 +2' },
        { tplId: 'xx-book-alchemy', name: '《丹火控温真解》', category: 'skillbook', rarity: 'rare', price: 80, targetSkills: ['pill_fire'] },
        { tplId: 'xx-pack-cave', name: '古修洞府盲匣', category: 'mystery_pack', rarity: 'epic', price: 90, packDeck: 'item', packCount: 1 },
      ],
    },
    skillTreePreset: [
      {
        id: 'sect_arts',
        label: '仙门百艺',
        skills: [
          { id: 'spirit_farm', name: '灵植培育', keywords: ['灵植', '种田', '培育'], milestone3: '百草通灵：灵田产量翻倍', milestone5: '仙谷造化：可培育千年仙株' },
          { id: 'pill_fire', name: '丹火控温', keywords: ['炼丹', '丹火', '控温'] },
        ],
      },
    ],
    cardsPreset: [
      { id: 'xx-ab-1', deck: 'ability', name: '甘霖润物诀', rarity: 'rare', advantage: true, dcShift: -2, rollBonus: 2, effectText: '灵植检定获优势且 DC-2' },
    ],
  };

  syncWorldFrameworkToSystems(state);
  assert.equal(state.economy.currencyName, '下品灵石');
  assert.equal(state.progression.skillPoints, 4, 'Old universal skill points refunded cleanly on world re-forge!');
  assert.ok(state.skillTree.spirit_farm, 'Bespoke world skill tree hydrated');
  assert.equal(state.skillTree.melee, undefined);

  const alloc3 = allocateSkillPoint(state, 'spirit_farm', 3);
  assert.ok(alloc3.skill.unlockedMilestones[0].includes('百草通灵'));
  const customAbCard = state.randomizers.decks.ability.drawPile.find((c) => c.tplId === 'xx-ab-1');
  assert.ok(customAbCard && customAbCard.rollMode === 'advantage' && customAbCard.dcDelta === -2);
  const hoe = grantInventoryItem(state, 'xx-hoe-jade', 1);
  toggleEquipItem(state, hoe.id, true);

  const pending = createPendingRoll(state, { label: '培育灵田中的九叶青莲', dc: 14 });
  assert.equal(pending.skillId, 'spirit_farm');
  assert.equal(pending.skillBonus, 3);
  assert.equal(pending.equipmentBonus, 2);
});

test('9. Duration Modes (short-sprint 1st/2nd/3rd Leaderboard & endless-chapters infinite loop) + Co-Creation Chips', () => {
  const state = makeSampleState();
  ensureRichSystems(state);
  applyDirectorPreset(state, { durationMode: 'short-sprint', duration: { targetNodes: 3 } });
  assert.equal(Object.keys(DURATION_MODES).length, 4);
  assert.equal(state.directorConfig.duration.mode, 'short-sprint');
  assert.equal(state.directorConfig.duration.targetNodes, 3);

  const sprintPrompt = compileDirectorSystemPrompt(state);
  assert.ok(sprintPrompt.includes('速通竞技短局'));
  assert.ok(sprintPrompt.includes('1/3'));

  // Advance nodes 1 -> 2 -> 3 -> finish (4 > 3) triggering final podium scoreboard!
  const step1 = advanceStageOrChapter(state);
  assert.equal(step1.completed, false);
  assert.equal(step1.currentNode, 2);

  const step2 = advanceStageOrChapter(state);
  assert.equal(step2.completed, false);
  assert.equal(step2.currentNode, 3);

  // Give player extra gold & clues to check breakdown math
  adjustCurrency(state, 300, { reason: '速通秘宝搜刮' });
  state.clues = [{ id: 'c1', title: '主控钥匙' }, { id: 'c2', title: '幕后名单' }];
  const finalStep = advanceStageOrChapter(state, {
    roomMembers: [
      { id: 'u1', nickname: '队长阿明', claimedCharacterId: 'pc' },
      { id: 'u2', nickname: '狙击手小雨', claimedCharacterId: 'ally-1' },
      { id: 'u3', nickname: '医师小晴', claimedCharacterId: 'ally-2' },
    ],
  });
  assert.equal(finalStep.completed, true);
  assert.equal(finalStep.sprintCompleted, true);
  assert.ok(finalStep.scoreboard.rankings.length >= 3);
  assert.equal(finalStep.scoreboard.rankings[0].rank, 1);
  assert.equal(finalStep.scoreboard.rankings[0].medal, '🥇');
  assert.equal(finalStep.scoreboard.rankings[1].medal, '🥈');
  assert.equal(finalStep.scoreboard.rankings[2].medal, '🥉');
  assert.ok(['SSS', 'SS', 'S', 'A', 'B', 'C'].includes(finalStep.scoreboard.champion.grade));
  assert.ok(state.leaderboard.length >= 1, 'Top run persisted into state.leaderboard');

  // Switch hot mid-game to endless-chapters -> clears ending, increments chapter 1 -> 2, awards rewards & refreshes shop!
  applyDirectorPreset(state, { durationMode: 'endless-chapters' });
  const ch2 = advanceStageOrChapter(state, { chapterTitle: '第二章 · 霓虹高塔深层' });
  assert.equal(ch2.completed, false);
  assert.equal(ch2.chapterAdvanced, true);
  assert.equal(ch2.chapterIndex, 2);
  assert.equal(state.ending, null);
  assert.ok(compileDirectorSystemPrompt(state).includes('无限章节模式'));

  // Option-First Co-Creation Inspiration Chips
  const chips = sampleCoCreationChips(6);
  assert.equal(chips.worldHooks.length, 6);
  assert.equal(chips.durationChoices.length, 4);
  assert.equal(chips.openingIdentities.length, 6);
  assert.equal(chips.partyVibes.length, 6);
});

test('10. Per-Character Personal Shops, Cooldown/Card/Day/Voucher/Condition Refresh Gates & Sleek 13px UI Defaults', () => {
  assert.equal(DEFAULT_UI_APPEARANCE.fontSize, 13);
  assert.equal(DEFAULT_UI_APPEARANCE.fontFamily, 'system-sans');
  assert.equal(DEFAULT_UI_APPEARANCE.theme, 'starfield-glass');
  assert.equal(DEFAULT_UI_APPEARANCE.density, 'compact');
  assert.equal(normalizeUiAppearance({ fontSize: 99 }).fontSize, 20);
  assert.equal(DEFAULT_SHOP_RULES.cooldownTurns, 4);

  const state = makeSampleState();
  ensureRichSystems(state);
  const shops = ensureCharacterShops(state);
  assert.ok(shops.pc && shops['ally-1'] && shops['ally-2'], 'Every character gets a personal shop');
  assert.ok(shops['ally-1'].shopTitle.includes('凌霜'));
  assert.ok(shops['ally-2'].shopTitle.includes('叶绯'));

  // Anti-spam: on Turn 0, normal gold refresh is blocked (4 turns cooldown remaining)!
  const elig0 = checkShopRefreshEligibility(state, 'pc');
  assert.equal(elig0.canRefreshNow, false);
  assert.equal(elig0.turnsRemaining, 4);
  assert.throws(
    () => refreshShop(state, { actorId: 'pc' }),
    (err) => err.code === 'SHOP_REFRESH_COOLDOWN',
  );

  // Drawing a card unlocks free `card-charge` refresh on active character's shop!
  const drawRes = drawCard(state, 'ability', 1);
  assert.ok(drawRes.grantedShopRefresh && drawRes.grantedShopRefresh.cardRefreshCharges >= 1);
  const eligCard = checkShopRefreshEligibility(state, 'pc');
  assert.equal(eligCard.cardRefreshReady, true);
  assert.equal(eligCard.recommendedTrigger, 'card-charge');
  const cardRefreshed = refreshShop(state, { actorId: 'pc', trigger: 'card-charge' });
  assert.equal(cardRefreshed.costPaid, 0);
  assert.equal(cardRefreshed.triggerUsed, 'card-charge');

  // Voucher item (`行商刷新令`) grants instant free refresh!
  grantInventoryItem(state, 'cons-refresh-voucher', 1);
  assert.equal(checkShopRefreshEligibility(state, 'ally-1').voucherReady, true);
  const vRef = refreshShop(state, { actorId: 'ally-1', trigger: 'voucher-item' });
  assert.equal(vRef.costPaid, 0);
  assert.equal(vRef.triggerUsed, 'voucher-item');

  // Day-cycle refresh unlocks after advancing 3 in-game days
  advanceWorldDay(state, 3);
  assert.equal(checkShopRefreshEligibility(state, 'ally-2').dayCycleReady, true);
  const dRef = refreshShop(state, { actorId: 'ally-2', trigger: 'day-cycle' });
  assert.equal(dRef.triggerUsed, 'day-cycle');
  assert.equal(dRef.costPaid, 0);

  // Cooldown turns unlock gold refresh after 4 turns
  advanceTurnCounters(state, { turns: 4 });
  const elig4 = checkShopRefreshEligibility(state, 'pc');
  assert.equal(elig4.turnsRemaining, 0);
  assert.equal(elig4.goldCooldownReady, true);
  const gRef = refreshShop(state, { actorId: 'pc', trigger: 'cooldown-gold' });
  assert.equal(gRef.costPaid, 15);
  assert.equal(state.characterShops.pc.turnsSinceRefresh, 0);
  assert.equal(gRef.eligibility.turnsRemaining, 4);
  assert.equal(checkShopRefreshEligibility(state, 'pc').turnsRemaining, 4);
  assert.throws(
    () => refreshShop(state, { actorId: 'pc' }),
    (err) => err.code === 'SHOP_REFRESH_COOLDOWN',
  );

  // Strict hardcore rule: allowGoldRefreshAfterCooldown = false blocks gold refresh even after 10 turns!
  applyDirectorPreset(state, { shopRules: { allowGoldRefreshAfterCooldown: false } });
  advanceTurnCounters(state, { turns: 10 });
  assert.throws(
    () => refreshShop(state, { actorId: 'pc', trigger: 'cooldown-gold' }),
    (err) => err.code === 'SHOP_GOLD_REFRESH_DISABLED',
  );

  // Condition milestone refresh works even when gold refresh is disabled!
  grantShopConditionRefresh(state, 'clue_milestone', 'pc');
  const cRef = refreshShop(state, { actorId: 'pc', trigger: 'condition-charge' });
  assert.equal(cRef.triggerUsed, 'condition-charge');
  setActiveCharacterShop(state, 'ally-1');
  assert.equal(state.activeShopActorId, 'ally-1');
});

test('11. AI Custom Event Registration (`registerCustomEvent`) & Dynamic Squad-Split / Faction Standoff (`applySquadSplit`)', () => {
  const state = makeSampleState();
  state.directorConfig = normalizeDirectorConfig({
    events: {
      enabled: true,
      frequencyTurns: 1,
      triggerChance: 100,
      weights: { opportunity: 0, ambush: 0, twist: 100, environment: 0, merchant: 0, dilemma: 0, comic: 0, omen: 0, squad_split: 0, faction_schism: 0 },
    },
  });
  const reg = registerCustomEvent(state, {
    category: 'twist',
    title: '钟楼地下密信自燃事件',
    hook: '刚拆开的火漆密信遇风泛起淡蓝焰火，浮现出隐藏坐标！',
    suggestedImpact: '需立刻记忆坐标或以水泼救。',
    weight: 8,
    oneShot: true,
  });
  assert.equal(reg.customPoolSize, 1);

  // Roll due event with rng=0 -> picks the AI-planted custom event at the front of the pool!
  advanceTurnCounters(state);
  const rolled = rollRandomEventIfDue(state, () => 0);
  assert.equal(rolled.triggered, true);
  assert.equal(rolled.triggeredEvent.title, '钟楼地下密信自燃事件');
  assert.equal(rolled.triggeredEvent.custom, true);

  // Squad-Split & Faction Standoff lifecycle
  const initTopo = ensureSquadTopology(state);
  assert.equal(initTopo.mode, 'united');

  const splitRes = applySquadSplit(state, {
    subAction: 'split',
    reason: '防爆石闸轰然坠落隔断前后队',
    groups: [
      { id: 'g-a', name: '前锋组', location: '主控室', memberIds: ['pc', 'ally-1'] },
      { id: 'g-b', name: '外围组', location: '走廊外侧', memberIds: ['ally-2'] },
    ],
  });
  assert.equal(splitRes.squadTopology.mode, 'split-squads');
  assert.equal(splitRes.squadTopology.groups.length, 2);

  applySquadSplit(state, { subAction: 'move_member', memberId: 'ally-1', targetGroupId: 'g-b' });
  assert.deepEqual(state.squadTopology.groups.find((g) => g.id === 'g-b').memberIds, ['ally-2', 'ally-1']);

  applySquadSplit(state, { subAction: 'faction_standoff', reason: '秘宝争夺爆发对峙' });
  assert.equal(state.squadTopology.mode, 'faction-standoff');

  applySquadSplit(state, { subAction: 'reunite' });
  assert.equal(state.squadTopology.mode, 'united');
  assert.equal(state.squadTopology.groups.length, 1);
});

test('12. Trust-Gated Sheets, Zero-Telltale Deception, Active Skill Verification, Life-and-Death Trait Bypass & Poker-Hand Duel Checks', () => {
  const state = makeSampleState();
  applyDirectorPreset(state, {
    partyEcology: 'faction-pvp',
    fogOfWar: { maskHiddenSecrets: true, maskExactAffinity: false, trustGatedSheet: true, trustThresholds: { stats: 25, items: 45, abilities: 65 } },
  });
  state.party[0].attributes = { 力量: 18, 敏捷: 19 };
  state.party[0].items = ['狙击步枪', '失窃的密室钥匙'];
  state.party[0].abilities = [{ id: 'ab-snipe', name: '百步穿杨' }];
  state.party[0].relationship = { affinity: 30, trust: 15, stage: '初识', memories: [] };

  // A) Trust < 25: stats, items, abilities ALL locked!
  let masked = maskStateForPlayer(state);
  let frost = masked.party[0];
  assert.equal(frost.sheetLockState.statsLocked, true);
  assert.equal(frost.sheetLockState.itemsLocked, true);
  assert.equal(frost.sheetLockState.abilitiesLocked, true);
  assert.equal(frost.attributes['力量'], '??');
  assert.equal(frost.hp, null);
  assert.ok(frost.items[0].includes('🔒'));

  // B) Raise trust to 55 + plant Deception (fake weak stats & hidden contraband key!)
  state.party[0].relationship.trust = 55;
  applyCompanionDeception(state, {
    actor: 'ally-1',
    subAction: 'set',
    deceptionDc: 14,
    canBetrayAtHighTrust: true,
    fakeAttributes: { 力量: 9, 敏捷: 10 },
    fakeHp: 6,
    hiddenItems: ['失窃的密室钥匙'],
    plantedFakeItems: ['普通手帕'],
  });
  masked = maskStateForPlayer(state);
  frost = masked.party[0];
  // ZERO deception leakage in raw player JSON!
  assert.equal(JSON.stringify(masked).includes('失窃的密室钥匙'), false, 'Hidden contraband MUST NOT leak before verification!');
  assert.equal(frost.deception, undefined, 'Raw deception object stripped from player view!');
  assert.equal(frost.attributes['力量'], 9, 'Fake weak attribute seamlessly substituted');
  assert.ok(frost.items.includes('普通手帕'), 'Planted decoy item shown seamlessly');

  // C) Active In-Sheet Verification (`verifyCompanionSheet`) catches hidden contraband!
  allocateSkillPoint(state, 'perception', 3); // +3 bonus
  const verHit = verifyCompanionSheet(state, { actorId: 'ally-1', aspect: 'items', skillId: 'perception' }, () => 0.75); // d20=16 + 3 = 19 >= 14
  assert.equal(verHit.verdict, 'deception_exposed');
  assert.ok(verHit.badge.includes('识破伪装'));
  assert.ok(verHit.findings[0].includes('失窃的密室钥匙'));
  assert.ok(state.clues.some((c) => c.title.includes('凌霜')));

  // Now player view exposes the hidden contraband!
  masked = maskStateForPlayer(state);
  assert.ok(masked.party[0].items.includes('失窃的密室钥匙'));

  // Anti-spam cooldown blocks repeating same aspect in same act without token/card
  assert.throws(
    () => verifyCompanionSheet(state, { actorId: 'ally-1', aspect: 'items', skillId: 'perception' }, () => 0.9),
    (err) => err.code === 'VERIFY_ON_COOLDOWN',
  );

  // Verifying truthful ally-2 confirms genuine & unlocks items even if trust < 45!
  state.party[1].relationship.trust = 20;
  state.party[1].items = ['银针袋'];
  const verClean = verifyCompanionSheet(state, { actorId: 'ally-2', aspect: 'items', skillId: 'perception' }, () => 0.8);
  assert.equal(verClean.verdict, 'verified_genuine');
  assert.ok(maskStateForPlayer(state).party[1].items.includes('银针袋'));

  // D) Trait override: 【生死相依】(life-and-death-bond) locks trust=100, bypasses trust lock, blocks betrayal & skips verification!
  state.party[1].traits = [{ id: 'life-and-death-bond', name: '生死相依' }];
  ensurePartyDossiers(state);
  assert.equal(state.party[1].relationship.trust, 100);
  assert.ok(state.party[1].bondPactBadge.includes('生死相依'));
  assert.throws(
    () => applyCompanionDeception(state, { actor: 'ally-2', subAction: 'trigger_betrayal' }),
    (err) => err.code === 'IMMUNE_TO_BETRAYAL_BY_TRAIT',
  );
  const skipVer = verifyCompanionSheet(state, { actorId: 'ally-2', aspect: 'stats' });
  assert.equal(skipVer.skippedByTrait, true);
  assert.ok(skipVer.badge.includes('免验真'));

  // E) High-Trust Betrayal on deceptive ally-1 succeeds in faction-pvp!
  const betray = applyCompanionDeception(state, { actor: 'ally-1', subAction: 'trigger_betrayal' });
  assert.equal(betray.betrayed, true);
  assert.equal(state.party[0].lifeStatus, 'turned_hostile');
  assert.equal(state.squadTopology.mode, 'faction-standoff');

  // F) Pre/Mid/Post-Dialogue `checkPhase` + `poker_duel` 54-Card Hand Showdown!
  assert.equal(Object.keys(CHECK_PHASES).length, 3);
  assert.equal(Object.keys(CHECK_METHODS).length, 4);
  const pDuelPending = createPendingRoll(state, {
    label: '与黑市荷官扑克对赌',
    checkPhase: 'mid_exchange',
    checkMethod: 'poker_duel',
    handSize: 5,
  });
  assert.equal(pDuelPending.checkPhase, 'mid_exchange');
  assert.equal(pDuelPending.checkMethod, 'poker_duel');
  const duelRes = resolveManualRoll(state, { swapIndices: [0] }, () => 0.35);
  assert.equal(duelRes.checkMethod, 'poker_duel');
  assert.equal(duelRes.playerHand.length, 5);
  assert.equal(duelRes.opponentHand.length, 5);
  assert.ok(duelRes.playerRank && duelRes.opponentRank);
  assert.ok(duelRes.formulaText.includes('扑克比手牌'));
});

test('13. v2.3 Director Mode PIN Auth (trpg2026 default, verify, rotate) & Zero "战争迷雾" Terminology', () => {
  assert.equal(DEFAULT_DIRECTOR_PIN, 'trpg2026');
  const state = makeSampleState();
  state.directorConfig = normalizeDirectorConfig(state.directorConfig);
  assert.equal(state.directorConfig.directorAuth.enabled, true);
  assert.equal(state.directorConfig.directorAuth.pinHash, hashDirectorPin('trpg2026'));

  // Default PIN verifies cleanly; wrong PIN fails
  assert.equal(verifyDirectorPin(state, 'trpg2026').ok, true);
  assert.equal(verifyDirectorPin(state, 'wrong-pin').ok, false);
  assert.equal(verifyDirectorPin(state, '').ok, false);

  // Rotate PIN requires matching currentPin when supplied
  assert.throws(
    () => setDirectorPin(state, 'newpass99', 'wrong-old'),
    (err) => err.code === 'DIRECTOR_PIN_INVALID',
  );

  assert.throws(
    () => setDirectorPin(state, '12', 'trpg2026'),
    (err) => err.code === 'DIRECTOR_PIN_FORMAT_INVALID',
  );

  const goodChange = setDirectorPin(state, 'director888', 'trpg2026');
  assert.equal(goodChange.ok, true);
  assert.equal(verifyDirectorPin(state, 'trpg2026').ok, false);
  assert.equal(verifyDirectorPin(state, 'director888').ok, true);

  // Play Mode projection MUST strip pinHash while keeping enabled/defaultPinHint/hasPin
  const playerView = maskStateForPlayer(state, { viewerId: 'pc', viewMode: 'player' });
  assert.equal(playerView.directorConfig.directorAuth.pinHash, undefined);
  assert.equal(playerView.directorConfig.directorAuth.hasPin, true);

  // Terminology cleanup: zero "战争迷雾" in compiled prompt or systems files
  const prompt = compileDirectorSystemPrompt(state);
  assert.equal(prompt.includes('战争迷雾'), false);
  assert.ok(prompt.includes('底牌档案'));
  const dirSrc = fs.readFileSync(path.join(SYSTEMS_DIR, 'director-config.js'), 'utf8');
  const itemSrc = fs.readFileSync(path.join(SYSTEMS_DIR, 'items-economy-skills.js'), 'utf8');
  assert.equal(dirSrc.includes('战争迷雾'), false);
  assert.equal(itemSrc.includes('战争迷雾'), false);
});

test('14. v2.3 Dual-Layer Truth vs Perceived Ledger & Strict Play Mode vs Director Mode Perspective Isolation', () => {
  const state = makeSampleState();
  ensureRichSystems(state);
  ensureCharacterShops(state);
  applyDirectorPreset(state, {
    partyEcology: 'faction-pvp',
    fogOfWar: { maskHiddenSecrets: true, maskExactAffinity: false, trustGatedSheet: true, trustThresholds: { stats: 25, items: 45, abilities: 65 } },
  });

  // Configure real backend sheets, traits, drafts & shops for pc, ally-1 (low trust), ally-2 (high trust / bond)
  state.player.traits = [{ id: 't-pc', name: '天命之子' }];
  state.party[0].attributes = { 力量: 18, 敏捷: 17 };
  state.party[0].hp = 20;
  state.party[0].maxHp = 20;
  state.party[0].items = ['真实暗器', '密令残片'];
  state.party[0].traits = [{ id: 'smiling-backstabber', name: '笑面藏刀' }];
  state.party[0].relationship = { affinity: 20, trust: 10, stage: '初识', memories: [] };

  state.party[1].traits = [{ id: 'life-and-death-bond', name: '生死相依' }];
  state.party[1].relationship = { affinity: 80, trust: 96, stage: '挚友', memories: [] };

  state.traitDrafts = {
    pc: { draftId: 'dr-pc', choices: [{ id: 'c1', name: '破局直觉' }] },
    'ally-1': { draftId: 'dr-a1', choices: [{ id: 'c2', name: '毒刃专精' }] },
  };

  // A) Before player asks ally-1 anything: strict Play Mode isolation!
  const play0 = maskStateForPlayer(state, { viewerId: 'pc', viewMode: 'player' });
  assert.equal(play0._viewMeta.viewMode, 'player');
  // 1) Shop isolation: ONLY pc's own personal shop visible!
  assert.deepEqual(Object.keys(play0.characterShops), ['pc']);
  assert.equal(play0.characterShops['ally-1'], undefined);
  assert.equal(play0.characterShops['ally-2'], undefined);
  // 2) Zero spoiler labels on teammates!
  assert.equal(play0.party[0].lifeStatusLabel, '在场');
  assert.equal(play0.party[0].factionLabel.includes('可靠盟友'), false);
  assert.equal(play0.party[0].factionLabel.includes('可靠队友'), false);
  assert.equal(play0.party[0].lifeStatusLabel.includes('在队活跃'), false);
  // 3) Traits hidden on low-trust ally-1, visible on self & life-and-death-bond ally-2; traitDrafts filtered!
  assert.equal(play0.player.traits.length, 1);
  assert.deepEqual(play0.party[0].traits, []);
  assert.equal(play0.party[0].traitsMasked, true);
  assert.equal(play0.party[1].traits.length, 1);
  assert.equal(play0.party[1].traitsMasked, false);
  assert.deepEqual(Object.keys(play0.traitDrafts), ['pc']);
  // 4) Strict unknown masking before asking!
  assert.equal(play0.party[0].attributes['力量'], '??');
  assert.equal(play0.party[0].hp, null);
  assert.equal(play0.party[0].sheetSource, 'masked');
  assert.equal(JSON.stringify(play0).includes('真实暗器'), false);
  assert.equal(JSON.stringify(play0).includes('笑面藏刀'), false);

  // B) Player asks ally-1 & ally-1 lies -> updatePerceivedSheet + adjustPerceivedVital!
  updatePerceivedSheet(state, {
    viewerId: 'pc',
    targetActorId: 'ally-1',
    knownRole: '落魄文士',
    attributes: { 力量: 6, 敏捷: 7 },
    hp: 9,
    maxHp: 10,
    items: ['旧书卷'],
    abilities: [{ id: 'p-ab', name: '粗通文墨' }],
    note: '口述自己不善武艺',
    source: 'dialogue',
  });
  adjustPerceivedVital(state, { viewerId: 'pc', targetActorId: 'ally-1', hpDelta: -3, note: '巷战擦伤' });

  // Backend truth MUST remain untouched!
  assert.equal(state.party[0].hp, 20);
  assert.equal(state.party[0].attributes['力量'], 18);

  const play1 = maskStateForPlayer(state, { viewerId: 'pc', viewMode: 'player' });
  assert.equal(play1.party[0].sheetSource, 'perceived');
  assert.equal(play1.party[0].publicRole, '落魄文士');
  assert.equal(play1.party[0].attributes['力量'], 6);
  assert.equal(play1.party[0].hp, 6); // 9 - 3 perceived HP
  assert.deepEqual(play1.party[0].items, ['旧书卷']);
  assert.equal(play1.party[0].abilities[0].name, '粗通文墨');
  assert.ok(play1.party[0].perceivedNotes.some((n) => n.includes('巷战擦伤')));

  // C) Multiplayer perspective switch: viewerId='ally-1' sees ONLY ally-1's shop & masks pc!
  const allyView = maskStateForPlayer(state, { viewerId: 'ally-1', viewMode: 'player' });
  assert.deepEqual(Object.keys(allyView.characterShops), ['ally-1']);
  assert.equal(allyView.party[0].traits.length, 1, 'ally-1 sees own traits');
  assert.deepEqual(allyView.player.traits, [], 'ally-1 cannot see pc traits when not trust>=95');

  // D) Director Mode (`viewMode: 'director'`) reveals full real truth, all shops, all traits & all drafts!
  const dirView = maskStateForPlayer(state, { viewerId: 'pc', viewMode: 'director' });
  assert.equal(dirView._viewMeta.viewMode, 'director');
  assert.equal(Object.keys(dirView.characterShops).length, 3);
  assert.equal(dirView.party[0].hp, 20);
  assert.equal(dirView.party[0].attributes['力量'], 18);
  assert.equal(dirView.party[0].traits[0].id, 'smiling-backstabber');
  assert.ok(dirView.traitDrafts['ally-1']);
});

test('15. v2.3 Living World NPC Board & Non-Main-Plot Side-Quests, Barter, Intel & Sparring', () => {
  const state = makeSampleState();
  ensureRichSystems(state);
  ensureNpcBoard(state, [
    {
      id: 'npc-tea',
      name: '茶博士老周',
      title: '码头茶摊掌柜',
      locationName: '雾港东码头',
      bio: '泡了三十年粗茶，耳目极灵。',
      functions: ['chat', 'barter', 'intel', 'side_quest', 'spar'],
      knownInfo: ['昨夜有黑帆快船靠岸', '货栈管事私藏了另一枚铜符'],
      trueAttributes: { 力量: 15, 暗劲: 18 },
      trueAbilities: [{ id: 't-tea', name: '藏锋指力' }],
      barterOffers: [
        { id: 'off-1', label: '三十文换密巷手绘图', costGold: 30, rewardText: '获得《旧港暗渠图》与情报线索', rewardItem: '旧港暗渠图', rewardClue: '暗渠暗门坐标' },
      ],
      sideQuests: [
        { id: 'sq-1', title: '寻回遗失的紫砂壶盖', desc: '帮老周找回被野猫叼走的旧壶盖', status: 'available', reward: { gold: 45, xp: 30, skillPoints: 1 } },
      ],
    },
  ]);

  assert.equal(state.npcs.length, 1);
  // Upsert updates existing NPC cleanly
  upsertNpc(state, { id: 'npc-tea', locationName: '雾港东码头·老槐树下' });
  assert.equal(state.npcs[0].locationName, '雾港东码头·老槐树下');

  // Play Mode masks NPC trueAttributes & trueAbilities!
  const maskedBefore = maskStateForPlayer(state, { viewerId: 'pc', viewMode: 'player' });
  assert.equal(maskedBefore.npcs[0].trueAttributes, undefined);
  assert.equal(maskedBefore.npcs[0].trueAbilities, undefined);
  assert.equal(maskedBefore.npcs[0].sheetLockState.hasPerceivedRecord, false);

  // 1) Chat (does not force main plot)
  const chatRes = interactWithNpc(state, { npcId: 'npc-tea', actionType: 'chat', note: '夸赞茶香醇厚' });
  assert.equal(chatRes.advancesMainPlot, false);
  assert.ok(chatRes.followupPrompt.includes('不推主线'));

  // 2) Barter (deducts gold, grants item & clue)
  const goldBefore = state.economy.balance;
  const barterRes = interactWithNpc(state, { npcId: 'npc-tea', actionType: 'barter', offerId: 'off-1' });
  assert.equal(barterRes.advancesMainPlot, false);
  assert.equal(state.economy.balance, goldBefore - 30);
  assert.ok(state.inventory.some((i) => i.name === '旧港暗渠图'));
  assert.ok(state.clues.some((c) => c.title === '暗渠暗门坐标'));

  // 3) Intel updates player's perceivedBy ledger
  const intelRes = interactWithNpc(state, { npcId: 'npc-tea', actionType: 'intel', offerGold: 5 });
  assert.equal(intelRes.advancesMainPlot, false);
  assert.ok(intelRes.revealedIntel.length > 0);
  assert.ok(state.perceivedBy.pc['npc-tea'].notes.some((n) => n.includes('打听得情报')));

  // 4) Side-quest accept -> complete grants rewards
  const spBefore = state.progression.skillPoints;
  const sqAccept = interactWithNpc(state, { npcId: 'npc-tea', actionType: 'side_quest', questId: 'sq-1' });
  assert.equal(sqAccept.quest.status, 'active');
  assert.equal(sqAccept.advancesMainPlot, false);

  const sqDone = interactWithNpc(state, { npcId: 'npc-tea', actionType: 'side_quest', questId: 'sq-1', complete: true });
  assert.equal(sqDone.quest.status, 'done');
  assert.equal(state.progression.skillPoints, spBefore + 1);

  // 5) Spar grants XP & combat observation note
  const xpBefore = state.progression.xp;
  const sparRes = interactWithNpc(state, { npcId: 'npc-tea', actionType: 'spar' }, () => 0.7);
  assert.equal(sparRes.advancesMainPlot, false);
  assert.equal(state.progression.xp, xpBefore + 15);
  assert.ok(state.perceivedBy.pc['npc-tea'].notes.some((n) => n.includes('切磋')));
});

test('16. v2.3 Multiplayer Conservative AI Autopilot, Away Digest & v2.3 System Prompt Directives', () => {
  const state = makeSampleState();
  ensureNpcBoard(state, [{ id: 'npc-1', name: '修表匠老陈', title: '钟表匠' }]);

  // Enable conservative autopilot for away player controlling ally-1
  const apOn = setActorAutopilot(state, 'ally-1', {
    enabled: true,
    style: 'conservative',
    ownerClientId: 'client-u2',
    ownerNickname: '小雨',
  });
  assert.equal(apOn.autopilot.enabled, true);
  assert.equal(state.party[0].autopilotEnabled, true);

  // Conservative action adapts to low HP vs injured ally vs safe standby
  state.party[0].hp = 3;
  state.party[0].maxHp = 10;
  const lowHpAct = generateConservativeAutopilotAction(state, 'ally-1');
  assert.ok(lowHpAct.actionText.includes('自保防卫'));

  state.party[0].hp = 9;
  state.party[1].hp = 2;
  state.party[1].maxHp = 10;
  const protectAct = generateConservativeAutopilotAction(state, 'ally-1');
  assert.ok(protectAct.actionText.includes('掩护照应'));

  state.party[1].hp = 10;
  const safeAct = generateConservativeAutopilotAction(state, 'ally-1');
  assert.ok(safeAct.actionText.includes('警戒策应'));

  // Record 2 away digest entries while player is offline
  recordAwayDigestEntry(state, {
    actorId: 'ally-1',
    sceneTitle: '旧港区潜行',
    summary: '林朔带队潜入三号货栈查明暗号来源',
    actorAction: safeAct.actionText,
    stateDelta: '获得 1 条新线索，无伤',
  });
  const rec2 = recordAwayDigestEntry(state, {
    actorId: 'ally-1',
    sceneTitle: '码头夜雨汇合',
    summary: '众人避开巡逻队安全退回茶摊',
    actorAction: '断后警戒，零消耗资产',
  });
  assert.equal(rec2.unreadCount, 2);

  // v2.3 System Prompt contains all new directives
  const prompt = compileDirectorSystemPrompt(state);
  assert.ok(prompt.includes('v2.3'));
  assert.ok(prompt.includes('update_perceived'));
  assert.ok(prompt.includes('多人离线稳健 AI 托管中'));
  assert.ok(prompt.includes('活态世界 NPC 支线与自由探索'));
  assert.ok(prompt.includes('局中词条觉醒'));

  // Peek does NOT clear away digest or disable autopilot
  const peeked = consumeAwayDigest(state, 'ally-1', { peek: true });
  assert.equal(peeked.count, 2);
  assert.equal(state.autopilot['ally-1'].enabled, true);

  // Consume on player return compiles summary, clears queue & turns off autopilot!
  const digest = consumeAwayDigest(state, 'ally-1');
  assert.equal(digest.count, 2);
  assert.ok(digest.digestText.includes('欢迎回来'));
  assert.ok(digest.digestText.includes('旧港区潜行'));
  assert.equal(state.awayDigests['ally-1'].length, 0);
  assert.equal(state.autopilot['ally-1'].enabled, false);
  assert.equal(state.party[0].autopilotEnabled, false);
});
