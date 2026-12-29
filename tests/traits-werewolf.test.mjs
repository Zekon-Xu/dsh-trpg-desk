import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  TRAIT_CATEGORIES,
  TRAIT_RARITIES,
  CURATED_SIGNATURE_TRAITS,
  INITIAL_CORE_TRAITS,
  TRAIT_MATRIX,
  getTotalTraitCount,
  getTraitById,
  searchTraits,
  rollRandomTraits,
  rollOpeningTraits,
  ensureActorTraits,
  applyCharacterTraits,
  getActorTraitEffects,
  collectTraitEventTriggers,
  getPendingTraitDraft,
  listPendingTraitDrafts,
  drawMidGameTraitChoices,
  rerollTraitDraft,
  claimTraitDraftChoice,
  compileTraitsPrompt,
  WEREWOLF_ROLES,
  assignSocialRoles,
  maskSocialRolesForPlayer,
  advanceSocialRound,
  useWerewolfSkill,
  resolveWerewolfSkill,
  castSocialVote,
  CHECK_PHASES,
  CHECK_METHODS,
  POKER_HAND_TIERS,
  evaluateDuelPokerHand,
  resolvePokerDuelCheck,
  BOARD_GAME_MODULES,
  DEFAULT_BOARD_GAME_MODULES,
  normalizeBoardGameModules,
  toggleBoardGameModule,
  executeBoardGameModuleAction,
  compileBoardGameModulesPrompt,
} from '../packages/dsh-trpg-desk/systems/traits-werewolf.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const MODULE_PATH = path.resolve(__dirname, '..', 'packages', 'dsh-trpg-desk', 'systems', 'traits-werewolf.js');

function makeState() {
  return {
    revision: 1,
    directorConfig: {
      resurrectionLaw: 'mystic-revival',
      rollConfig: { fateRerolls: { current: 2, max: 2 } },
      boardGameModules: normalizeBoardGameModules({}),
    },
    economy: {
      currencyName: '金币',
      currencySymbol: 'G',
      balance: 200,
      totalEarned: 200,
      totalSpent: 0,
      discountRate: 1.0,
    },
    characterShops: {
      pc: { actorId: 'pc', cooldownDelta: 0, conditionRefreshCharges: 0 },
    },
    player: {
      id: 'pc',
      name: '林朔',
      hp: 10,
      maxHp: 10,
      qi: 6,
      maxQi: 6,
      lifeStatus: 'active',
    },
    party: [
      {
        id: 'ally-1',
        name: '温见夏',
        hp: 10,
        maxHp: 10,
        lifeStatus: 'active',
        faction: 'ally',
        relationship: { affinity: 20, trust: 25, stage: '初识', assistBonus: 0, memories: [] },
        hiddenSecrets: [
          { id: 'sec-1', category: 'identity', hint: '袖口沾有冷梅香', truth: '曾是玄剑门首席暗桩', revealed: false },
        ],
        items: ['加密令牌'],
      },
      {
        id: 'ally-2',
        name: '苏青梧',
        hp: 10,
        maxHp: 10,
        lifeStatus: 'active',
        faction: 'ally',
        relationship: { affinity: 25, trust: 30, stage: '初识', assistBonus: 0, memories: [] },
      },
      {
        id: 'ally-3',
        name: '赵可茵',
        hp: 9,
        maxHp: 9,
        lifeStatus: 'active',
        faction: 'ally',
        relationship: { affinity: 30, trust: 30, stage: '初识', assistBonus: 0, memories: [] },
      },
      {
        id: 'ally-4',
        name: '顾玄',
        hp: 10,
        maxHp: 10,
        lifeStatus: 'active',
        faction: 'neutral-recruitable',
        relationship: { affinity: 10, trust: 15, stage: '初识', assistBonus: 0, memories: [] },
      },
      {
        id: 'ally-5',
        name: '沈辞',
        hp: 10,
        maxHp: 10,
        lifeStatus: 'active',
        faction: 'ally',
        relationship: { affinity: 15, trust: 20, stage: '初识', assistBonus: 0, memories: [] },
      },
    ],
    rolls: [],
    log: [],
    customEventPool: [],
  };
}

function makeSeqRng(vals) {
  let i = 0;
  return () => {
    const v = vals[i % vals.length];
    i += 1;
    return v;
  };
}

test('1. Pure ES Module portability: zero imports, zero node:* built-ins', () => {
  const src = fs.readFileSync(MODULE_PATH, 'utf8');
  assert.equal(/from\s+['"]node:/.test(src), false, 'Must not import node:* modules');
  assert.equal(/^\s*import\s+/m.test(src), false, 'Must be 100% self-contained with zero imports');
  assert.equal(resolveWerewolfSkill, useWerewolfSkill, 'resolveWerewolfSkill alias exported');
});

test('2. Trait Engine Scale & Uniqueness: >= 150 curated (incl. 12 werewolf_role + 30+ event_trigger) + 3,840 matrix = >= 3,990 unique playable traits', () => {
  assert.ok(CURATED_SIGNATURE_TRAITS.length >= 150, `Expected >= 150 curated traits, got ${CURATED_SIGNATURE_TRAITS.length}`);
  assert.equal(TRAIT_MATRIX.prefixes.length, 24);
  assert.equal(TRAIT_MATRIX.domains.length, 16);
  assert.equal(TRAIT_MATRIX.archetypes.length, 10);

  const total = getTotalTraitCount();
  assert.ok(total >= 3990, `Expected >= 3990 total traits, got ${total}`);
  assert.equal(total, CURATED_SIGNATURE_TRAITS.length + 24 * 16 * 10);

  // Verify 12 Werewolf role-bound traits and >= 30 event-trigger traits
  const wwTraits = CURATED_SIGNATURE_TRAITS.filter((t) => t.category === 'werewolf_role');
  assert.equal(wwTraits.length, 12, 'Must include all 12 Werewolf role-bound curated traits');
  const wwRoleSet = new Set(wwTraits.map((t) => t.effects.socialRoleGrant));
  assert.equal(wwRoleSet.size, 12, 'Each werewolf_role trait must bind a unique Werewolf role');

  const evTraits = CURATED_SIGNATURE_TRAITS.filter((t) => t.category === 'event_trigger');
  assert.ok(evTraits.length >= 30, `Expected >= 30 event_trigger traits, got ${evTraits.length}`);
  for (const et of evTraits) {
    assert.ok(et.eventTrigger && et.eventTrigger.eventSeed && et.eventTrigger.eventSeed.title, `Event trigger trait ${et.id} must have eventSeed`);
  }

  // Verify all IDs across the entire 4,000+ catalog are strictly unique
  const allRes = searchTraits({ limit: 200, offset: 0 });
  assert.equal(allRes.total, total);
  const fullIds = new Set();
  for (let off = 0; off < total; off += 200) {
    const page = searchTraits({ limit: 200, offset: off });
    for (const item of page.items) fullIds.add(item.id);
  }
  assert.equal(fullIds.size, total, 'Every single trait ID across curated + matrix must be unique');

  // Verify O(1) getTraitById for both curated & matrix IDs
  const bond = getTraitById('life-and-death-bond');
  assert.equal(bond.name, '生死相依');
  const matrixSample = getTraitById('tx-dawn-blade-awakening');
  assert.ok(matrixSample && matrixSample.id === 'tx-dawn-blade-awakening');
  assert.equal(getTraitById('tx-0-0-0').id, 'tx-dawn-blade-awakening');
});

test('3. Trait Search, Random Draw, and Iconic Trait Effects (生死相依 / 商业鬼才 / 笑面藏刀 / 事件触发词条)', () => {
  // Search finds 生死相依 right at the top
  const res = searchTraits({ query: '生死相依' });
  assert.ok(res.total >= 1);
  assert.equal(res.items[0].id, 'life-and-death-bond');
  assert.equal(res.items[0].effects.trustFloor, 100);
  assert.equal(res.items[0].effects.affinityFloor, 85);
  assert.equal(res.items[0].effects.bypassTrustLock, true);
  assert.equal(res.items[0].effects.immuneToBetrayal, true);
  assert.equal(res.items[0].effects.skipVerificationNeeded, true);
  assert.equal(res.items[0].effects.assistBonus, 2);
  assert.equal(res.items[0].effects.sharedFateSacrifice, true);

  // Random draw respects count, allowCursed=false, category & excludeIds
  const drawn = rollRandomTraits(5, { allowCursed: false, excludeIds: ['life-and-death-bond'] }, makeSeqRng([0.1, 0.4, 0.7, 0.2, 0.85, 0.33, 0.61]));
  assert.equal(drawn.length, 5);
  assert.equal(new Set(drawn.map((t) => t.id)).size, 5);
  assert.equal(drawn.some((t) => t.rarity === 'cursed'), false);
  assert.equal(drawn.some((t) => t.id === 'life-and-death-bond'), false);

  const bondDraw = rollRandomTraits(3, { category: 'bond', allowCursed: false }, makeSeqRng([0.2, 0.5, 0.8]));
  assert.ok(bondDraw.every((t) => t.category === 'bond'));

  // Apply life-and-death-bond to ally-1 -> enforces trust=100, affinity>=85, bypassTrustLock, immuneToBetrayal, skipVerificationNeeded!
  const state = makeState();
  const applyBond = applyCharacterTraits(state, 'ally-1', ['life-and-death-bond']);
  assert.equal(applyBond.ok, true);
  assert.equal(state.party[0].relationship.trust, 100);
  assert.ok(state.party[0].relationship.affinity >= 85);
  assert.equal(state.party[0].relationship.bypassTrustLock, true);
  assert.equal(state.party[0].relationship.immuneToBetrayal, true);
  assert.equal(state.party[0].relationship.skipVerificationNeeded, true);
  assert.equal(state.party[0].sheetOpen, true);
  assert.equal(state.party[0].deception.verified, true);
  assert.equal(state.party[0].deception.immuneToBetrayal, true);

  // Apply smiling-backstabber to ally-4 -> high affinity + antiVerifyDc +5 + betrayalRisk!
  applyCharacterTraits(state, 'ally-4', ['smiling-backstabber']);
  assert.ok(state.party[3].relationship.affinity >= 65);
  assert.equal(state.party[3].deception.antiVerifyDc, 5);
  assert.equal(state.party[3].deception.betrayalRisk, true);
  assert.equal(state.party[3].deception.highDisguise, true);

  // Apply shop-tycoon + black-market-vip + ev-trait-rival-bounty + ww-role-seer to PC
  const balBefore = state.economy.balance;
  const applyPc = applyCharacterTraits(state, 'pc', ['shop-tycoon', 'black-market-vip', 'ev-trait-rival-bounty', 'ww-role-seer']);
  assert.equal(applyPc.ok, true);
  assert.ok(state.economy.balance > balBefore, 'shop-tycoon + rival-bounty boosted starting gold');
  assert.equal(state.economy.discountRate, 0.7, 'shop-tycoon (-0.2) + black-market-vip (-0.1) => 0.7');
  assert.equal(state.characterShops.pc.cooldownDelta, -2);
  assert.equal(state.characterShops.pc.conditionRefreshCharges, 1);
  assert.equal(state.player.socialRole.roleId, 'seer', 'ww-role-seer trait auto-grants seer socialRole');
  assert.equal(applyPc.registeredEventIds.length, 1, 'event_trigger trait auto-registered into state.customEventPool[]');
  assert.equal(state.customEventPool.length, 1);
  assert.equal(state.customEventPool[0].title, '宿敌悬赏令的追踪猎手');
  assert.equal(collectTraitEventTriggers(state).length, 1);

  // Re-applying same traits is idempotent (no infinite gold compounding!)
  const balAfterFirst = state.economy.balance;
  applyCharacterTraits(state, 'pc', ['shop-tycoon']);
  assert.equal(state.economy.balance, balAfterFirst);

  // Prompt compilation reflects 生死相依 & 笑面藏刀 & hooks
  const prompt = compileTraitsPrompt(state);
  assert.ok(prompt.includes('生死相依'));
  assert.ok(prompt.includes('笑面藏刀'));
  assert.ok(prompt.includes('商业鬼才'));

  // ensureActorTraits normalizes raw string trait IDs cleanly
  const rawActor = { id: 'tmp', traits: ['poker-shark', 'poker-face'] };
  ensureActorTraits(rawActor);
  const eff = getActorTraitEffects(rawActor);
  assert.equal(eff.pokerSwaps, 1);
  assert.equal(eff.antiVerifyDc, 4);
});

test('4. Werewolf 12 Roles & Skill Combos: Seer vs Hidden Wolf, Knight Duel, Witch Save/Poison + Guard No-Repeat & Double-Protect, Cupid Link, Idiot Pardon, Hunter/WolfKing, Gravekeeper, Dreamweaver, MixedBlood', () => {
  assert.equal(Object.keys(WEREWOLF_ROLES).length, 12);

  // 4A. Seer vs Hidden Wolf (first check shows gold_water & burns veil; second check exposes wolf_kill!) + Knight Duel pierces veil!
  const s1 = makeState();
  assignSocialRoles(s1, {
    pc: 'seer',
    'ally-1': 'hidden_wolf',
    'ally-2': 'knight',
    'ally-3': 'gravekeeper',
    'ally-4': 'mixed_blood',
  });

  // Fog-of-war masking hides other roles from player view
  const maskedCopy = maskSocialRolesForPlayer(JSON.parse(JSON.stringify(s1)), { viewerActorId: 'pc' });
  assert.equal(maskedCopy.player.socialRole.roleId, 'seer');
  assert.equal(maskedCopy.party[0].socialRole.roleId, 'unknown');

  // Mixed-blood picks hidden_wolf as idol -> secretly joins wolf camp!
  const mbRes = useWerewolfSkill(s1, { actorId: 'ally-4', skillId: 'mixed_blood_idol', targetActorId: 'ally-1' });
  assert.equal(mbRes.ok, true);
  assert.equal(mbRes.followingCamp, 'wolf');

  // Seer 1st check on Hidden Wolf -> gold_water (veil absorbed!)
  const seer1 = useWerewolfSkill(s1, { actorId: 'pc', skillId: 'seer_inspect', targetActorId: 'ally-1' });
  assert.equal(seer1.ok, true);
  assert.equal(seer1.verdict, 'gold_water');
  assert.equal(seer1.veilAbsorbed, true);

  // Seer 2nd check on Hidden Wolf -> exposed as wolf_kill!
  const seer2 = useWerewolfSkill(s1, { actorId: 'pc', skillId: 'seer_inspect', targetActorId: 'ally-1' });
  assert.equal(seer2.ok, true);
  assert.equal(seer2.verdict, 'wolf_kill');

  // Re-cloak hidden_wolf and verify Knight Duel STILL pierces veil & eliminates hidden_wolf!
  useWerewolfSkill(s1, { actorId: 'ally-1', skillId: 'hidden_wolf_veil' });
  assert.equal(s1.party[0].socialRole.veilCharges, 1);
  const knightHit = useWerewolfSkill(s1, { actorId: 'ally-2', skillId: 'knight_duel', targetActorId: 'ally-1' });
  assert.equal(knightHit.ok, true);
  assert.equal(knightHit.verdict, 'duel_hit_traitor');
  assert.equal(s1.party[0].lifeStatus, 'dead');
  assert.equal(s1.party[1].socialRole.revealed, true);

  // Gravekeeper autopsies dead ally-1 -> reveals role, secrets & hidden items!
  const autopsy = useWerewolfSkill(s1, { actorId: 'ally-3', skillId: 'gravekeeper_autopsy', targetActorId: 'ally-1' });
  assert.equal(autopsy.ok, true);
  assert.equal(autopsy.verdict, 'autopsy_revealed');
  assert.equal(autopsy.revealedRole.roleId, 'hidden_wolf');
  assert.ok(autopsy.revealedSecrets[0].includes('玄剑门'));
  assert.deepEqual(autopsy.hiddenItems, ['加密令牌']);

  // 4B. Knight misfire on innocent good ally -> Knight falls, target cleared!
  const s2 = makeState();
  assignSocialRoles(s2, { pc: 'knight', 'ally-1': 'seer' });
  const misfire = useWerewolfSkill(s2, { actorId: 'pc', skillId: 'knight_duel', targetActorId: 'ally-1' });
  assert.equal(misfire.verdict, 'duel_misfire_knight_falls');
  assert.equal(s2.player.lifeStatus, 'dead');
  assert.equal(s2.party[0].clearedByKnight, true);

  // 4C. Guard no-repeat + Witch Save vs Guard double-protect backfire + Witch Poison blocks Hunter last-shot!
  const s3 = makeState();
  assignSocialRoles(s3, {
    pc: 'guard',
    'ally-1': 'witch',
    'ally-2': 'hunter',
    'ally-3': 'wolf_king',
  });
  const g1 = useWerewolfSkill(s3, { actorId: 'pc', skillId: 'guard_protect', targetActorId: 'ally-2' });
  assert.equal(g1.ok, true);
  assert.equal(g1.verdict, 'protected');

  // Guard cannot protect same target consecutively!
  const gRepeat = useWerewolfSkill(s3, { actorId: 'pc', skillId: 'guard_protect', targetActorId: 'ally-2' });
  assert.equal(gRepeat.ok, false);
  assert.equal(gRepeat.code, 'GUARD_NO_CONSECUTIVE_SAME_TARGET');

  // Witch saves ally-2 on same night while guarded & sameGuardSaveKills=true -> double_protect_backfire!
  const wSave = useWerewolfSkill(s3, { actorId: 'ally-1', skillId: 'witch_elixir', elixirMode: 'save', targetActorId: 'ally-2' });
  assert.equal(wSave.verdict, 'double_protect_backfire');
  assert.equal(s3.party[1].lifeStatus, 'dead');

  // Witch poisons wolf_king -> wolf_king's final bite is BLOCKED by poison!
  const wPoison = useWerewolfSkill(s3, { actorId: 'ally-1', skillId: 'witch_poison', targetActorId: 'ally-3' });
  assert.equal(wPoison.verdict, 'poisoned_kill');
  const blockedBite = useWerewolfSkill(s3, { actorId: 'ally-3', skillId: 'wolf_king_bite', targetActorId: 'pc' });
  assert.equal(blockedBite.ok, false);
  assert.equal(blockedBite.verdict, 'blocked_by_poison');

  // 4D. Cupid Link + Idiot Pardon + Vote + Hunter Retaliation + Lover Chain Elimination + Dreamweaver Consecutive Kill!
  const s4 = makeState();
  assignSocialRoles(s4, {
    pc: 'cupid',
    'ally-1': 'idiot',
    'ally-2': 'hunter',
    'ally-3': 'wolf_king',
    'ally-4': 'dreamweaver',
    'ally-5': 'seer',
  });
  const cup = useWerewolfSkill(s4, { actorId: 'pc', skillId: 'cupid_link', targetActorId: 'ally-2', secondaryTargetId: 'ally-3' });
  assert.equal(cup.ok, true);
  assert.equal(cup.crossCamp, true);
  assert.equal(cup.verdict, 'cupid_cross_camp_lovers');
  assert.ok(s4.party[1].traits.some((t) => t.id === 'cupid-fate-link'));

  // Vote out Idiot -> Idiot pardons once & loses voting rights!
  const vIdiot = castSocialVote(s4, { pc: 'ally-1', 'ally-2': 'ally-1', 'ally-3': 'ally-1', 'ally-1': 'ally-3' });
  assert.equal(vIdiot.verdict, 'idiot_pardoned');
  assert.equal(s4.party[0].lifeStatus, 'active');
  assert.equal(s4.party[0].socialRole.votingRights, false);

  // Vote out Hunter (ally-2) -> Idiot's vote is ignored; Hunter dies, Lover (ally-3) chain-dies, Hunter gets pendingRetaliation!
  const vHunter = castSocialVote(s4, { pc: 'ally-2', 'ally-1': 'ally-4', 'ally-4': 'ally-2', 'ally-5': 'ally-2' });
  assert.equal(vHunter.verdict, 'voted_out');
  assert.equal(vHunter.ignoredVotes.some((v) => v.voterId === 'ally-1' && v.reason === 'no_voting_rights'), true);
  assert.equal(vHunter.eliminated.actorId, 'ally-2');
  assert.equal(vHunter.chainEliminations.length, 1);
  assert.equal(vHunter.chainEliminations[0].actorId, 'ally-3');
  assert.equal(vHunter.pendingRetaliation.skillId, 'hunter_shot');

  // Hunter fires final shot at ally-5!
  const hShot = useWerewolfSkill(s4, { actorId: 'ally-2', skillId: 'hunter_shot', targetActorId: 'ally-5' });
  assert.equal(hShot.ok, true);
  assert.equal(hShot.verdict, 'hunter_revenge_kill');
  assert.equal(s4.party[4].lifeStatus, 'dead');

  // Dreamweaver dreaming same target 2 nights in a row triggers dream_overload_kill!
  const d1 = useWerewolfSkill(s4, { actorId: 'ally-4', skillId: 'dreamweaver_dream', targetActorId: 'pc' });
  assert.equal(d1.verdict, 'dream_shielded');
  advanceSocialRound(s4);
  const d2 = useWerewolfSkill(s4, { actorId: 'ally-4', skillId: 'dreamweaver_dream', targetActorId: 'pc' });
  assert.equal(d2.verdict, 'dream_overload_kill');
  assert.equal(s4.player.lifeStatus, 'dead');
});

test('5. Unified Check Phases/Methods & Poker-Hand Duel Check (All 10 Hand Tiers + Trait Swaps)', () => {
  assert.deepEqual(Object.keys(CHECK_PHASES), ['pre_action', 'mid_exchange', 'post_consequence']);
  assert.deepEqual(Object.keys(CHECK_METHODS), ['dice', 'poker_duel', 'coin_gambit', 'verify_duel']);
  assert.equal(POKER_HAND_TIERS.length, 10);

  // Verify exact 10-tier poker ranking order: 高牌 < 一对 < 两对 < 三条 < 顺子 < 同花 < 葫芦 < 炸弹 < 同花顺 < 王炸
  const c = (suit, value, rank) => ({ id: `${suit}-${rank}`, suit, value, rank, isJoker: false, label: `${suit}${rank}` });
  const bj = { id: 'poker-joker-black', suit: 'joker', value: 16, isJoker: true, label: '小王' };
  const rj = { id: 'poker-joker-red', suit: 'joker', value: 17, isJoker: true, label: '大王' };

  const sampleHands = [
    [c('spades', 2, '2'), c('hearts', 5, '5'), c('clubs', 8, '8'), c('diamonds', 11, 'J'), c('spades', 14, 'A')], // 高牌
    [c('spades', 9, '9'), c('hearts', 9, '9'), c('clubs', 3, '3'), c('diamonds', 7, '7'), c('spades', 13, 'K')], // 一对
    [c('spades', 9, '9'), c('hearts', 9, '9'), c('clubs', 4, '4'), c('diamonds', 4, '4'), c('spades', 13, 'K')], // 两对
    [c('spades', 7, '7'), c('hearts', 7, '7'), c('clubs', 7, '7'), c('diamonds', 2, '2'), c('spades', 11, 'J')], // 三条
    [c('spades', 5, '5'), c('hearts', 6, '6'), c('clubs', 7, '7'), c('diamonds', 8, '8'), c('spades', 9, '9')], // 顺子
    [c('hearts', 2, '2'), c('hearts', 5, '5'), c('hearts', 8, '8'), c('hearts', 11, 'J'), c('hearts', 14, 'A')], // 同花
    [c('spades', 10, '10'), c('hearts', 10, '10'), c('clubs', 10, '10'), c('diamonds', 6, '6'), c('spades', 6, '6')], // 葫芦
    [c('spades', 12, 'Q'), c('hearts', 12, 'Q'), c('clubs', 12, 'Q'), c('diamonds', 12, 'Q'), c('spades', 3, '3')], // 炸弹
    [c('spades', 10, '10'), c('spades', 11, 'J'), c('spades', 12, 'Q'), c('spades', 13, 'K'), c('spades', 14, 'A')], // 同花顺
    [bj, rj, c('spades', 2, '2'), c('hearts', 5, '5'), c('clubs', 8, '8')], // 王炸
  ];

  const expectedLabels = ['高牌', '一对', '两对', '三条', '顺子', '同花', '葫芦', '炸弹', '同花顺', '王炸'];
  for (let i = 0; i < sampleHands.length; i += 1) {
    const ev = evaluateDuelPokerHand(sampleHands[i]);
    assert.equal(ev.tier, i, `Expected tier ${i} (${expectedLabels[i]}), got ${ev.tier} (${ev.label})`);
    assert.equal(ev.label, expectedLabels[i]);
  }

  // Test resolvePokerDuelCheck with 王炸 vs 葫芦 -> crit-success
  const state = makeState();
  applyCharacterTraits(state, 'pc', ['poker-shark']); // grants pokerSwaps: 1
  const critWin = resolvePokerDuelCheck(state, {
    handSize: 5,
    checkPhase: 'pre_action',
    preDealtPlayerHand: sampleHands[9],
    preDealtOpponentHand: sampleHands[6],
  });
  assert.equal(critWin.winner, 'player');
  assert.equal(critWin.outcomeTier, 'crit-success');
  assert.equal(critWin.checkPhase, 'pre_action');
  assert.ok(critWin.summaryText.includes('王炸'));
  assert.ok(critWin.followupPrompt.includes('crit-success'));

  // Test swapIndices powered by poker-shark trait (swaps 1 card out of 5 from real 54-card deck)
  const swapDuel = resolvePokerDuelCheck(
    state,
    {
      handSize: 5,
      swapIndices: [0, 2], // poker-shark allows 1 swap -> cleanly caps at 1!
      opponentDifficulty: 'hard',
      actorId: 'pc',
    },
    makeSeqRng([0.11, 0.23, 0.37, 0.51, 0.67, 0.79, 0.89, 0.05]),
  );
  assert.equal(swapDuel.playerHand.length, 5);
  assert.equal(swapDuel.opponentHand.length, 5);
  assert.equal(swapDuel.maxAllowedSwaps, 1);
  assert.equal(swapDuel.swapsUsed, 1);
  assert.equal(swapDuel.swappedCards.length, 1);
  // Zero duplicate cards between player and opponent hands
  const allCardIds = new Set([...swapDuel.playerHand, ...swapDuel.opponentHand].map((x) => x.id));
  assert.equal(allCardIds.size, 10, 'All 10 dealt cards across player and opponent must be distinct');

  // Test 3-card duel mode
  const duel3 = resolvePokerDuelCheck(state, { handSize: 3, opponentDifficulty: 'boss' }, makeSeqRng([0.2, 0.4, 0.6, 0.8]));
  assert.equal(duel3.playerHand.length, 3);
  assert.equal(duel3.opponentHand.length, 3);
});

test('6. 12 Hot-Swappable Board-Game Modules: Toggle ON -> OFF -> ON, Zero Forced Checks/Exile Prompt & Playable Actions', () => {
  assert.equal(Object.keys(BOARD_GAME_MODULES).length, 12);
  assert.equal(Object.keys(DEFAULT_BOARD_GAME_MODULES).length, 12);
  for (const mod of Object.values(DEFAULT_BOARD_GAME_MODULES)) {
    assert.equal(mod.enabled, false, 'Every board-game module must default to disabled for organic narrative first');
  }

  const state = makeState();

  // Disabled module rejects intrusive actions & produces zero clutter in prompt
  const blocked = executeBoardGameModuleAction(state, 'cocSanity', 'san_check');
  assert.equal(blocked.ok, false);
  assert.equal(blocked.code, 'MODULE_DISABLED');

  const idlePrompt = compileBoardGameModulesPrompt(state);
  assert.ok(idlePrompt.includes('有机叙事优先铁律'));
  assert.ok(idlePrompt.includes('绝不每回合强迫'));
  assert.ok(idlePrompt.includes('全部处于静默关闭状态'));

  // Hot-toggle ON -> execute -> toggle OFF -> toggle ON again (preserves runtime state!)
  const onCoc = toggleBoardGameModule(state, 'cocSanity', true);
  assert.equal(onCoc.enabled, true);
  const sanRes = executeBoardGameModuleAction(state, 'cocSanity', 'san_check', { failLoss: 6 }, () => 0.95);
  assert.equal(sanRes.ok, true);
  assert.equal(sanRes.success, false);
  assert.equal(sanRes.sanAfter, 59);
  assert.ok(sanRes.madness, 'SAN loss >= 5 triggers madness symptom');

  toggleBoardGameModule(state, 'cocSanity', false);
  assert.equal(state.directorConfig.boardGameModules.cocSanity.enabled, false);
  toggleBoardGameModule(state, 'cocSanity', true);
  assert.equal(state.boardGameState.cocSanity.san, 59, 'Runtime state preserved across OFF -> ON hot toggle!');

  // Exercise all other 11 modules cleanly!
  toggleBoardGameModule(state, 'werewolfExile', true);
  assert.equal(executeBoardGameModuleAction(state, 'werewolfExile', 'toggle_phase').phase, 'day');

  toggleBoardGameModule(state, 'bloodOnClocktower', true);
  assert.equal(executeBoardGameModuleAction(state, 'bloodOnClocktower', 'set_status', { actorId: 'ally-1', status: 'drunk' }).status, 'drunk');
  assert.equal(executeBoardGameModuleAction(state, 'bloodOnClocktower', 'use_ghost_vote', { actorId: 'ally-1', targetActorId: 'ally-2' }).ok, true);
  assert.equal(executeBoardGameModuleAction(state, 'bloodOnClocktower', 'use_ghost_vote', { actorId: 'ally-1' }).code, 'GHOST_VOTE_SPENT');

  toggleBoardGameModule(state, 'avalonSecretRoles', true);
  executeBoardGameModuleAction(state, 'avalonSecretRoles', 'propose_team', { teamActorIds: ['pc', 'ally-1'] });
  const avMission = executeBoardGameModuleAction(state, 'avalonSecretRoles', 'mission_vote', { ballots: ['success', 'sabotage'] });
  assert.equal(avMission.missionSuccess, false);
  assert.equal(avMission.evilWins, 1);

  toggleBoardGameModule(state, 'jubenshaClueSearch', true);
  const jSearch = executeBoardGameModuleAction(state, 'jubenshaClueSearch', 'search_clue', { location: '书房暗格', clueText: '半张烧焦的密信' });
  assert.equal(jSearch.apRemaining, 2);

  toggleBoardGameModule(state, 'sanguoshaCombat', true);
  assert.equal(executeBoardGameModuleAction(state, 'sanguoshaCombat', 'draw_cards', { actorId: 'pc', count: 2 }).drawn.length, 2);

  toggleBoardGameModule(state, 'dndTactical', true);
  assert.ok(executeBoardGameModuleAction(state, 'dndTactical', 'roll_initiative', { enemies: ['影狼'] }).initiativeOrder.length >= 2);
  assert.equal(executeBoardGameModuleAction(state, 'dndTactical', 'spend_slot').spellSlots.current, 3);
  assert.equal(executeBoardGameModuleAction(state, 'dndTactical', 'long_rest').spellSlots.current, 4);

  toggleBoardGameModule(state, 'deckbuilderRoguelike', true);
  const draft = executeBoardGameModuleAction(state, 'deckbuilderRoguelike', 'offer_draft');
  assert.equal(draft.choices.length, 3);
  assert.equal(executeBoardGameModuleAction(state, 'deckbuilderRoguelike', 'pick_card', { index: 0 }).ok, true);

  toggleBoardGameModule(state, 'monopolyTrading', true);
  executeBoardGameModuleAction(state, 'monopolyTrading', 'acquire_property', { name: '星港茶楼', rent: 40, cost: 50 });
  assert.equal(executeBoardGameModuleAction(state, 'monopolyTrading', 'collect_rent').totalRent, 40);

  toggleBoardGameModule(state, 'texasHoldemGambit', true);
  assert.equal(executeBoardGameModuleAction(state, 'texasHoldemGambit', 'start_hand').playerHole.length, 2);
  assert.equal(executeBoardGameModuleAction(state, 'texasHoldemGambit', 'advance_street').community.length, 3);
  assert.equal(executeBoardGameModuleAction(state, 'texasHoldemGambit', 'showdown').ok, true);

  toggleBoardGameModule(state, 'unoChainReaction', true);
  assert.equal(executeBoardGameModuleAction(state, 'unoChainReaction', 'play_uno', { cardCode: 'wild-plus4' }).penaltyStack, 4);

  toggleBoardGameModule(state, 'catanResourceWar', true);
  executeBoardGameModuleAction(state, 'catanResourceWar', 'claim_region', { region: '黑铁矿脉', controlDelta: 65, resourceType: 'ore' });
  assert.equal(executeBoardGameModuleAction(state, 'catanResourceWar', 'produce_resources').gained.ore, 2);

  const activePrompt = compileBoardGameModulesPrompt(state);
  assert.ok(activePrompt.includes('共 12 项'));
  assert.ok(activePrompt.includes('狼人杀'));
  assert.ok(activePrompt.includes('克苏鲁 CoC'));
});

test('7. v2.3.0 Opening Core Traits vs Ongoing Mid-Game 3-Choice Trait Awakening Drafts (draw -> reroll -> claim)', () => {
  // INITIAL_CORE_TRAITS is a high-impact subset of CURATED_SIGNATURE_TRAITS suitable for opening
  assert.ok(INITIAL_CORE_TRAITS.length >= 40 && INITIAL_CORE_TRAITS.length < CURATED_SIGNATURE_TRAITS.length);
  assert.ok(INITIAL_CORE_TRAITS.some((t) => t.id === 'life-and-death-bond' && t.openingCore === true));
  assert.ok(INITIAL_CORE_TRAITS.some((t) => t.id === 'shop-tycoon'));
  assert.ok(INITIAL_CORE_TRAITS.some((t) => t.id === 'ev-trait-rival-bounty'));

  // rollOpeningTraits draws distinct opening traits & respects allowCursed=false
  const opening3 = rollOpeningTraits(3, { allowCursed: false }, makeSeqRng([0.1, 0.45, 0.8]));
  assert.equal(opening3.length, 3);
  assert.equal(new Set(opening3.map((t) => t.id)).size, 3);
  assert.equal(opening3.some((t) => t.rarity === 'cursed'), false);

  // Mid-game 3-choice Trait Awakening Draft lifecycle on state.traitDrafts[actorId]
  const state = makeState();
  applyCharacterTraits(state, 'pc', ['poker-shark']);
  assert.equal(getPendingTraitDraft(state, 'pc'), null);

  // Draw 3 mid-game choices on level-up (excludes already-owned 'poker-shark')
  const draftRes = drawMidGameTraitChoices(
    state,
    'pc',
    { count: 3, triggerReason: '突破 Lv.3 里程碑觉醒', rerollsLeft: 1 },
    makeSeqRng([0.12, 0.27, 0.44, 0.63, 0.78, 0.91]),
  );
  assert.equal(draftRes.ok, true);
  assert.equal(draftRes.choices.length, 3);
  assert.equal(draftRes.rerollsLeft, 1);
  assert.equal(draftRes.choices.some((c) => c.id === 'poker-shark'), false, 'Must exclude already owned traits');
  assert.equal(state.traitDrafts.pc.draftId, draftRes.draft.draftId);
  assert.equal(listPendingTraitDrafts(state).length, 1);
  assert.ok(compileTraitsPrompt(state).includes('突破 Lv.3 里程碑觉醒'));

  // Reroll consumes the 1 reroll and yields 3 fresh non-overlapping choices
  const firstBatchIds = new Set(draftRes.choices.map((c) => c.id));
  const rerollRes = rerollTraitDraft(state, 'pc', {}, makeSeqRng([0.19, 0.35, 0.52, 0.68, 0.83, 0.95]));
  assert.equal(rerollRes.ok, true);
  assert.equal(rerollRes.rerolled, true);
  assert.equal(rerollRes.rerollsLeft, 0);
  assert.equal(rerollRes.choices.length, 3);
  assert.equal(rerollRes.choices.some((c) => firstBatchIds.has(c.id)), false, 'Reroll offers fresh unseen choices');

  // Second reroll cleanly blocked with NO_DRAFT_REROLLS
  const blockedReroll = rerollTraitDraft(state, 'pc');
  assert.equal(blockedReroll.ok, false);
  assert.equal(blockedReroll.code, 'NO_DRAFT_REROLLS');

  // Invalid traitId rejected cleanly
  const badClaim = claimTraitDraftChoice(state, 'pc', 'non-existent-trait-xyz');
  assert.equal(badClaim.ok, false);
  assert.equal(badClaim.code, 'INVALID_DRAFT_CHOICE');

  // Claim 2nd offered trait -> applied to PC, cleared from state.traitDrafts.pc, archived in traitDraftHistory!
  const chosen = rerollRes.choices[1];
  const claimRes = claimTraitDraftChoice(state, 'pc', chosen.id);
  assert.equal(claimRes.ok, true);
  assert.equal(claimRes.claimedTrait.id, chosen.id);
  assert.equal(state.player.traits.some((t) => t.id === chosen.id), true);
  assert.equal(state.traitDrafts.pc, undefined, 'Pending draft cleared after claim');
  assert.equal(listPendingTraitDrafts(state).length, 0);
  assert.equal(state.traitDraftHistory.length, 1);
  assert.equal(state.traitDraftHistory[0].claimedTraitId, chosen.id);

  // Claiming again when no pending draft returns NO_PENDING_DRAFT
  const repeatClaim = claimTraitDraftChoice(state, 'pc', chosen.id);
  assert.equal(repeatClaim.ok, false);
  assert.equal(repeatClaim.code, 'NO_PENDING_DRAFT');
});
