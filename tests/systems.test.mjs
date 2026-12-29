import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  DEFAULT_DIRECTOR_CONFIG,
  DIRECTOR_PRESETS,
  EVENT_CATEGORIES,
  EVENT_SEEDS,
  RESURRECTION_LAWS,
  ENDING_ARCHETYPES,
  normalizeDirectorConfig,
  applyDirectorPreset,
  advanceTurnCounters,
  advanceBossClock,
  rollRandomEventIfDue,
  ensureBlueprint,
  updateBlueprint,
  unlockEnding,
  resetRunKeepEndings,
  normalizePartyBeats,
  ensurePartyDossiers,
  updateCompanionRelationship,
  revealCharacterSecret,
  transitionActorLifeStatus,
  reviveOrRecallCharacter,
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
  buildStandard54PokerDeck,
  evaluatePokerHand,
  ensureRichSystems,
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

test('2. Catalog richness verification: 48+ items, 48+ event seeds, 54 poker cards, 16+ identity, 20+ ability, 20+ item cards, 18 skills', () => {
  assert.equal(Object.keys(EVENT_CATEGORIES).length, 8);
  assert.ok(EVENT_SEEDS.length >= 48, `Expected >=48 event seeds, got ${EVENT_SEEDS.length}`);
  for (const catKey of Object.keys(EVENT_CATEGORIES)) {
    const count = EVENT_SEEDS.filter((s) => s.category === catKey).length;
    assert.ok(count >= 5, `Category ${catKey} should have >=5 seeds`);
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
      weights: { opportunity: 0, ambush: 0, twist: 0, environment: 0, merchant: 0, dilemma: 0, comic: 0, omen: 100 },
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

  // Refresh shop
  const refreshed = refreshShop(state, { tier: 3 });
  assert.equal(refreshed.tier, 3);
  assert.equal(refreshed.stock.length, 8);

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
