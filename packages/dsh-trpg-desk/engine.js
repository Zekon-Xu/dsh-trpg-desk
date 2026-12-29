/**
 * 跑团台 v2.3.0 · 持久规则与全景导演引擎
 * 纯 Node ES 模块：
 * - Android Bionic / FUSE 兼容的同目录原子读写
 * - 全景导演配置、密码保护导演模式 vs 游玩模式视角隔离、双层真伪感知账本、底牌档案、活态世界 NPC 支线看板
 * - 经济商城、结构化背包、54 张宿命扑克、三大跑团卡组、幸运小工具、动态技能树
 * - 手动可视化检定状态机（pendingRoll -> resolveManualRoll）与动态世界观锻造（forge_world）
 */
import fs from 'node:fs';
import path from 'node:path';
import { randomInt } from 'node:crypto';
import {
  BOSS_ARCHETYPES,
  DEFAULT_DIRECTOR_CONFIG,
  DEFAULT_DIRECTOR_PIN,
  DICE_SYSTEMS,
  DIFFICULTY_TIERS,
  DIRECTOR_PRESETS,
  ENDING_ARCHETYPES,
  EVENT_CATEGORIES,
  LIFE_STATUS_META,
  PACING_SPEED_LABELS,
  PARTY_ECOLOGY_MODES,
  RESURRECTION_LAWS,
  REVEAL_STYLES,
  ROMANCE_MODES,
  adjustPerceivedVital,
  advanceBossClock,
  advanceTurnCounters,
  applyDirectorPreset,
  compileDirectorSystemPrompt,
  consumeAwayDigest,
  createPendingRoll,
  ensureBlueprint,
  ensureNpcBoard,
  ensurePartyDossiers,
  ensurePerceivedLedger,
  generateConservativeAutopilotAction,
  interactWithNpc,
  listAvailableCompanionAssists,
  maskStateForPlayer,
  normalizeDirectorConfig,
  normalizePartyBeats,
  recordAwayDigestEntry,
  resetRunKeepEndings,
  resolveManualRoll,
  revealCharacterSecret,
  reviveOrRecallCharacter,
  rollRandomEventIfDue,
  setActorAutopilot,
  setDirectorPin,
  transitionActorLifeStatus,
  unlockEnding,
  updateBlueprint,
  updateCompanionRelationship,
  updatePerceivedSheet,
  upsertNpc,
  verifyDirectorPin,
} from './systems/director-config.js';
import {
  CURRENCY_PRESETS,
  ITEM_CATEGORY_META,
  RARITY_META,
  adjustCurrency,
  allocateSkillPoint,
  buyShopItem,
  discardPoker,
  drawCard,
  drawFortuneStick,
  drawPoker,
  ensureRichSystems,
  evaluatePokerHand,
  flipCoin,
  getEffectiveDeckCatalogs,
  getEffectiveItemCatalog,
  getEffectiveShopDiscount,
  getEffectiveSkillCatalog,
  grantInventoryItem,
  grantProgression,
  listActiveSkills,
  playCard,
  refreshShop,
  resetDeck,
  sellInventoryItem,
  setCurrencyPreset,
  shufflePoker,
  spinCrisisWheel,
  syncPlayerLegacyAliases,
  syncWorldFrameworkToSystems,
  toggleEquipItem,
  useInventoryItem,
} from './systems/items-economy-skills.js';

import * as DirectorSystem from './systems/director-config.js';
import * as EconomySystem from './systems/items-economy-skills.js';
import * as WorldPresets from './systems/world-presets.js';

let cachedTraitsMod = null;
let traitsLoadAttempted = false;

export async function ensureTraitsWerewolfLoaded() {
  if (cachedTraitsMod) return cachedTraitsMod;
  if (traitsLoadAttempted) return null;
  try {
    const mod = await import('./systems/traits-werewolf.js');
    cachedTraitsMod = mod;
    return mod;
  } catch {
    traitsLoadAttempted = true;
    return null;
  }
}

export function getTraitsWerewolfSync() {
  return cachedTraitsMod;
}

export async function refreshTraitsWerewolfCache() {
  traitsLoadAttempted = false;
  return ensureTraitsWerewolfLoaded();
}

// 预热加载 traits-werewolf.js（若已存在则立即就绪，不存在时静默回退）
ensureTraitsWerewolfLoaded().catch(() => {});

let cachedWorldMapMod = null;

export async function ensureWorldMapLoaded() {
  if (cachedWorldMapMod) return cachedWorldMapMod;
  try {
    const mod = await import('./systems/world-map.js');
    cachedWorldMapMod = mod;
    return mod;
  } catch {
    return null;
  }
}

export function getWorldMapSync() {
  return cachedWorldMapMod;
}

// 预热加载 world-map.js（若已存在则立即就绪，不存在时等待按需加载）
ensureWorldMapLoaded().catch(() => {});

export async function ensureWorldPresetsLoaded() {
  return WorldPresets;
}

export function isUnupgradedYunjinSave(state) {
  if (!state || typeof state !== 'object' || state.empty === true) return false;
  if (state.worldFramework && typeof state.worldFramework === 'object') return false;
  const cid = String((state.campaign && state.campaign.id) || '').trim();
  const ctitle = String((state.campaign && state.campaign.title) || '').trim();
  return cid === 'yunjin-wenjian' || cid === 'yunjin' || ctitle.includes('云津问剑录');
}

const MAX_DICE = 24;
const MAX_SIDES = 1000;
const MAX_ABS_CONSTANT = 5000;
const MAX_ROLL_LOG = 400;
const RENAME_FALLBACK_CODES = new Set(['EPERM', 'EXDEV', 'EACCES', 'ENOSYS', 'EBUSY']);

/**
 * Android Bionic / FUSE 兼容的同目录原子文本写入：
 * 绝不使用硬链接系统调用；若 fs.renameSync 在沙盒/FUSE 文件系统上返回 EPERM/EXDEV/EACCES/ENOSYS，
 * 自动回退到 copyFileSync + unlinkSync（必要时直接覆盖写入）。
 */
export function atomicWriteText(targetPath, content, options = {}) {
  const dir = path.dirname(targetPath);
  fs.mkdirSync(dir, { recursive: true });
  if (options.keepBackup === true && fs.existsSync(targetPath)) {
    try {
      fs.copyFileSync(targetPath, `${targetPath}.bak`);
    } catch {
      // 备份失败不影响主文件写入
    }
  }
  const tempPath = path.join(
    dir,
    `.${path.basename(targetPath)}.${process.pid}.${Date.now()}.${randomInt(1000, 9999)}.tmp`,
  );
  fs.writeFileSync(tempPath, content, 'utf8');
  const renameFn = typeof options.renameSync === 'function' ? options.renameSync : fs.renameSync;
  try {
    renameFn(tempPath, targetPath);
  } catch (err) {
    if (err && (RENAME_FALLBACK_CODES.has(err.code) || options.renameSync)) {
      try {
        fs.copyFileSync(tempPath, targetPath);
      } catch {
        fs.writeFileSync(targetPath, content, 'utf8');
      } finally {
        try { fs.unlinkSync(tempPath); } catch { /* ignore */ }
      }
    } else {
      try { fs.unlinkSync(tempPath); } catch { /* ignore */ }
      throw err;
    }
  }
}

export function atomicWriteJson(targetPath, value, options = {}) {
  atomicWriteText(targetPath, `${JSON.stringify(value, null, 2)}\n`, options);
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function nowIso() {
  return new Date().toISOString();
}

function getMaxSeq(entries) {
  let max = 0;
  if (Array.isArray(entries)) {
    for (const entry of entries) {
      const n = Number(entry && entry.seq);
      if (Number.isFinite(n) && n > max) max = n;
    }
  }
  return max;
}

/* -------------------------------------------------------------------------- */
/* 世界观框架桥接与无损状态水合                                                */
/* -------------------------------------------------------------------------- */

function bridgeWorldFrameworkAliases(state) {
  if (!state || typeof state !== 'object') return;
  const wf = state.worldFramework;
  if (!wf || typeof wf !== 'object') return;

  if (wf.economyPreset && typeof wf.economyPreset === 'object') {
    if (Array.isArray(wf.economyPreset.shopItems) && !Array.isArray(wf.economyPreset.shopCatalog)) {
      wf.economyPreset.shopCatalog = wf.economyPreset.shopItems;
    }
    if (Array.isArray(wf.shopItems) && !Array.isArray(wf.shopCatalog)) {
      wf.shopCatalog = wf.shopItems;
    }
  } else if (Array.isArray(wf.shopItems) && !Array.isArray(wf.shopCatalog)) {
    wf.shopCatalog = wf.shopItems;
  }

  if (!state.directorConfig && wf.directorOverrides && typeof wf.directorOverrides === 'object') {
    const ov = wf.directorOverrides;
    state.directorConfig = normalizeDirectorConfig({
      ...ov,
      worldAndPacing: {
        ...(ov.worldAndPacing || {}),
        ...(ov.revealStyle ? { revealStyle: ov.revealStyle } : {}),
        ...(ov.pacingSpeed !== undefined ? { pacingSpeed: ov.pacingSpeed } : {}),
        ...(ov.stageClearRewards !== undefined ? { stageClearRewards: ov.stageClearRewards } : {}),
        ...(ov.worldLore ? { worldLore: ov.worldLore } : {}),
      },
      randomness: {
        ...(ov.randomness || {}),
        ...(ov.difficultyTier ? { difficultyTier: ov.difficultyTier } : {}),
        ...(ov.chaosLevel !== undefined ? { chaosLevel: ov.chaosLevel } : {}),
      },
    });
  }

  if (state.player && typeof state.player === 'object') {
    if (Array.isArray(wf.attributesSchema) && wf.attributesSchema.length > 0) {
      if (!state.player.attributes || typeof state.player.attributes !== 'object' || Object.keys(state.player.attributes).length === 0) {
        const attrs = {};
        for (const def of wf.attributesSchema) {
          if (!def || typeof def !== 'object') continue;
          const label = String(def.label || def.key || '').trim();
          if (!label) continue;
          attrs[label] = Number.isFinite(Number(def.defaultVal)) ? Math.trunc(Number(def.defaultVal)) : 12;
        }
        if (Object.keys(attrs).length > 0) {
          state.player.attributes = attrs;
        }
      }
    }
    if (Array.isArray(wf.vitalsSchema) && wf.vitalsSchema.length > 0) {
      const hasLegacyHp = state.player.hp !== undefined && state.player.maxHp !== undefined;
      const hasCustom = Array.isArray(state.player.customStats) && state.player.customStats.length > 0;
      if (!hasLegacyHp && !hasCustom) {
        state.player.customStats = wf.vitalsSchema
          .filter((v) => v && typeof v === 'object' && (v.label || v.key))
          .map((v, idx) => {
            const max = Number.isFinite(Number(v.max)) ? Math.trunc(Number(v.max)) : 100;
            const val = Number.isFinite(Number(v.value)) ? Math.trunc(Number(v.value)) : max;
            return {
              key: String(v.key || `vital-${idx + 1}`),
              label: String(v.label || v.key),
              value: val,
              max,
              ...(v.hp === true || idx === 0 ? { hp: true } : {}),
            };
          });
      }
    }
  }
}

/**
 * 幂等无损补齐 v2.0 全部跑团系统字段（不递增 revision，不破坏旧存档任何字段）。
 */
export function hydrateCampaignState(state) {
  if (!state || typeof state !== 'object' || state.empty === true) return state;
  if (isUnupgradedYunjinSave(state) && typeof WorldPresets.upgradeExistingYunjinSave === 'function') {
    WorldPresets.upgradeExistingYunjinSave(state);
  }
  bridgeWorldFrameworkAliases(state);

  // 兼容数组格式的 player.skillTree / state.skillTree 转为按 id 索引的对象树
  const convertArraySkillTree = (arr) => {
    const mapObj = {};
    for (const sk of arr) {
      if (sk && typeof sk === 'object' && sk.id) {
        mapObj[sk.id] = { ...sk };
      }
    }
    return mapObj;
  };
  if (Array.isArray(state.skillTree)) {
    state.skillTree = convertArraySkillTree(state.skillTree);
  } else if (!state.skillTree && state.player && Array.isArray(state.player.skillTree)) {
    state.skillTree = convertArraySkillTree(state.player.skillTree);
  }

  state.directorConfig = normalizeDirectorConfig(state.directorConfig);
  ensureRichSystems(state);
  ensureBlueprint(state);
  ensurePartyDossiers(state);
  ensurePerceivedLedger(state);
  ensureNpcBoard(state);

  // 归一化商城货架字段别名与卡牌动作属性别名
  if (state.shop && Array.isArray(state.shop.stock)) {
    state.shop.stock = state.shop.stock.map((s, idx) => ({
      ...s,
      stockId: s.stockId || s.id || `shop-${s.tplId || idx + 1}`,
      tplId: s.tplId || s.id || `item-${idx + 1}`,
      categoryLabel: s.categoryLabel || (ITEM_CATEGORY_META[s.category] && ITEM_CATEGORY_META[s.category].label) || s.category,
      rarityLabel: s.rarityLabel || (RARITY_META[s.rarity] && RARITY_META[s.rarity].label) || s.rarity,
    }));
  }
  if (state.economy && Array.isArray(state.economy.ledger)) {
    state.economy.ledger = state.economy.ledger.map((tx, idx) => ({
      ...tx,
      id: tx.id || `tx-${idx + 1}`,
      delta: tx.delta !== undefined ? tx.delta : (Number(tx.amount) || 0),
      reason: tx.reason || tx.note || '收支记录',
      balanceAfter: tx.balanceAfter !== undefined ? tx.balanceAfter : state.economy.balance,
    }));
  }
  if (state.randomizers && state.randomizers.decks) {
    const normalizeCardItem = (c) => {
      if (!c || typeof c !== 'object') return c;
      const out = { ...c, tplId: c.tplId || c.id };
      if (out.advantage === true && !out.rollMode) out.rollMode = 'advantage';
      if (out.dcShift !== undefined && out.dcDelta === undefined) out.dcDelta = Number(out.dcShift) || 0;
      if (Number(out.bonusCurrency) > 0 && out.grantGold === undefined) out.grantGold = Number(out.bonusCurrency);
      if (typeof out.bonusSkill === 'string' && out.bonusSkill.trim() && !out.skillBonuses) {
        out.skillBonuses = { [out.bonusSkill.trim()]: 1 };
      }
      return out;
    };
    for (const dKey of ['identity', 'ability', 'item']) {
      const deck = state.randomizers.decks[dKey];
      if (deck && typeof deck === 'object') {
        if (Array.isArray(deck.drawPile)) deck.drawPile = deck.drawPile.map(normalizeCardItem);
        if (Array.isArray(deck.hand)) deck.hand = deck.hand.map(normalizeCardItem);
        if (Array.isArray(deck.discardPile)) deck.discardPile = deck.discardPile.map(normalizeCardItem);
      }
    }
  }

  if (state.scene && typeof state.scene === 'object') {
    if (Array.isArray(state.scene.partyBeats)) {
      state.scene.partyBeats = normalizePartyBeats(state.scene.partyBeats, state);
    } else {
      state.scene.partyBeats = [];
    }
  }
  const wm = getWorldMapSync();
  if (wm && typeof wm.ensureWorldMap === 'function') {
    try {
      wm.ensureWorldMap(state);
    } catch {
      // ignore worldMap hydration failure on minimal stub states
    }
  }
  return state;
}

/**
 * 面向前端的视角隔离与底牌脱敏投影（克隆后处理，绝不污染原对象或磁盘文件）：
 * - viewMode === 'player'（默认游玩模式）：
 *   1. 严格隐藏未解锁的 hiddenSecrets[].truth 与隐藏阵营；
 *   2. 商店严格隔离：仅返回 viewerId 本人的个人商店与刷新资格；
 *   3. 词条严格隔离：剥离非 viewerId 角色的初始词条（高信赖/生死相依除外）并仅保留 viewerId 的局中觉醒抽卡；
 *   4. 双层感知账本：他人未解锁的属性/物品/能力仅展示 perceivedBy[viewerId][actorId]（未打听为 ??/未知）；
 * - viewMode === 'director'（通过 PIN 解锁的导演模式）：
 *   返回完整真实面板、全部个人商店、所有角色词条与底牌档案真相。
 */
export function projectPlayerState(rawState, options = {}) {
  if (!rawState || typeof rawState !== 'object' || rawState.empty === true) return rawState;
  const working = JSON.parse(JSON.stringify(rawState));
  hydrateCampaignState(working);

  const viewerId = typeof options.viewerId === 'string' && options.viewerId.trim() ? options.viewerId.trim() : 'pc';
  const viewMode = options.viewMode === 'director' || options.gmView === true ? 'director' : 'player';

  const endingTitlesByKey = new Map();
  if (working.blueprint && Array.isArray(working.blueprint.endings)) {
    for (const e of working.blueprint.endings) {
      if (e && e.key) endingTitlesByKey.set(e.key, e.title || e.label || e.key);
    }
  }

  const masked = maskStateForPlayer(working, {
    ...options,
    viewerId,
    viewMode,
  });
  if (masked.blueprint && Array.isArray(masked.blueprint.endings)) {
    masked.blueprint.endings = masked.blueprint.endings.map((e) => ({
      ...e,
      title: e.title || endingTitlesByKey.get(e.key) || e.label,
    }));
  }

  const skillCatalog = getEffectiveSkillCatalog(working);
  const tw = getTraitsWerewolfSync();
  masked.systemMeta = {
    viewMode,
    viewerId,
    directorAuthEnabled: Boolean(working.directorConfig && working.directorConfig.directorAuth && working.directorConfig.directorAuth.enabled !== false),
    defaultPinHint: (working.directorConfig && working.directorConfig.directorAuth && working.directorConfig.directorAuth.defaultPinHint)
      || '默认密码 trpg2026（可在导演模式修改）',
    skillCategories: skillCatalog.categories,
    skills: skillCatalog.skills,
    effectiveShopDiscount: getEffectiveShopDiscount(working),
    availableAssists: listAvailableCompanionAssists(working),
    currencyPresets: CURRENCY_PRESETS,
    itemCategories: ITEM_CATEGORY_META,
    rarities: RARITY_META,
    directorPresets: Object.values(DIRECTOR_PRESETS).map((p) => ({
      id: p.id,
      label: p.label,
      description: p.description,
    })),
    eventCategories: EVENT_CATEGORIES,
    difficultyTiers: DIFFICULTY_TIERS,
    revealStyles: REVEAL_STYLES,
    pacingLabels: PACING_SPEED_LABELS,
    bossArchetypes: BOSS_ARCHETYPES,
    diceSystems: DICE_SYSTEMS,
    romanceModes: ROMANCE_MODES,
    partyEcologyModes: PARTY_ECOLOGY_MODES,
    resurrectionLaws: RESURRECTION_LAWS,
    lifeStatusMeta: LIFE_STATUS_META,
    endingArchetypes: ENDING_ARCHETYPES,
    durationModes: DirectorSystem.DURATION_MODES || null,
    shopConditionTriggers: EconomySystem.SHOP_CONDITION_TRIGGERS || ['act_advance', 'boss_phase', 'clue_milestone', 'bond_stage_up'],
    worldDay: working.worldDay || 1,
    initialCoreTraitsCount: tw && Array.isArray(tw.INITIAL_CORE_TRAITS) ? tw.INITIAL_CORE_TRAITS.length : 0,
    totalTraitsCount: tw && typeof tw.getTotalTraitCount === 'function' ? tw.getTotalTraitCount() : 0,
    shopEligibilityByActor: (() => {
      const out = {};
      if (typeof EconomySystem.checkShopRefreshEligibility === 'function') {
        const actorIds = viewMode === 'director'
          ? Object.keys(working.characterShops || {})
          : [viewerId];
        if (viewMode === 'director' && !actorIds.includes('pc')) actorIds.unshift('pc');
        for (const aid of actorIds) {
          try {
            out[aid] = EconomySystem.checkShopRefreshEligibility(working, aid);
          } catch {
            // ignore
          }
        }
      }
      return out;
    })(),
  };

  return masked;
}

export function computeRunScoreboard(state, roomMembers = null) {
  if (typeof DirectorSystem.calculateRunScoreboard === 'function') {
    return DirectorSystem.calculateRunScoreboard(state, roomMembers);
  }
  const eco = state.economy || { balance: 0, tokens: 0 };
  const prog = state.progression || { level: 1, skillPoints: 0 };
  const tree = state.skillTree || {};
  const spentSkills = Object.values(tree).reduce((s, e) => s + (Number(e && e.level) || 0), 0);
  const cluesCount = Array.isArray(state.clues) ? state.clues.length : 0;
  const invCount = Array.isArray(state.inventory) ? state.inventory.length : 0;
  const dur = (state.directorConfig && state.directorConfig.duration) || {};
  const actors = [state.player, ...(Array.isArray(state.party) ? state.party : [])].filter(Boolean);
  const entries = actors.map((a, idx) => {
    const isPc = idx === 0 || a.id === 'pc';
    const hpRatio = (Number(a.maxHp) > 0) ? Math.max(0, Math.min(1, (Number(a.hp) || 0) / Number(a.maxHp))) : 1;
    const aliveBonus = a.lifeStatus === 'dead' ? 0 : 120;
    const goldScore = isPc ? Math.round((Number(eco.balance) || 0) * 1.2 + (Number(eco.tokens) || 0) * 40) : Math.round((Number(eco.balance) || 0) * 0.6);
    const hpScore = Math.round(hpRatio * 180) + aliveBonus;
    const levelSkillScore = (Number(prog.level) || 1) * 80 + (isPc ? spentSkills * 35 : 20);
    const lootClueScore = cluesCount * 35 + (isPc ? invCount * 25 : (Array.isArray(a.items) ? a.items.length * 20 : 0));
    const stageBonus = Math.max(1, Number(dur.currentNode) || 1) * 60 + (state.ending ? 100 : 0);
    const totalScore = goldScore + hpScore + levelSkillScore + lootClueScore + stageBonus;
    const grade = totalScore >= 1200 ? 'SSS' : totalScore >= 950 ? 'SS' : totalScore >= 750 ? 'S' : totalScore >= 550 ? 'A' : totalScore >= 380 ? 'B' : 'C';
    const member = Array.isArray(roomMembers) ? roomMembers.find((m) => m && m.claimedActorId === a.id) : null;
    return {
      actorId: a.id || (isPc ? 'pc' : `ally-${idx}`),
      name: a.name || '无名旅人',
      playerNickname: (member && member.nickname) || (isPc ? '主角' : '同行同伴'),
      totalScore,
      grade,
      titleBadge: isPc ? '核心主角' : (a.publicRole || a.role || '同伴'),
      breakdown: { goldScore, hpScore, levelSkillScore, lootClueScore, stageBonus },
    };
  });
  entries.sort((a, b) => b.totalScore - a.totalScore);
  const medals = ['🥇', '🥈', '🥉'];
  const ranked = entries.map((e, i) => ({ ...e, rank: i + 1, medal: medals[i] || `#${i + 1}` }));
  if (!Array.isArray(state.leaderboard)) state.leaderboard = [];
  if (ranked.length > 0) {
    state.leaderboard.unshift({
      id: `run-${Date.now().toString(36)}`,
      campaignTitle: (state.campaign && state.campaign.title) || '',
      mode: dur.mode || 'feature-4h',
      settledAt: nowIso(),
      rankings: ranked,
    });
    state.leaderboard = state.leaderboard.slice(0, 20);
  }
  return {
    mode: dur.mode || 'feature-4h',
    rankings: ranked,
    leaderboard: state.leaderboard,
  };
}

export function advanceCampaignStage(state, options = {}) {
  if (typeof DirectorSystem.advanceStageOrChapter === 'function') {
    return DirectorSystem.advanceStageOrChapter(state, options);
  }
  state.directorConfig = normalizeDirectorConfig(state.directorConfig || {});
  const dur = state.directorConfig.duration || { mode: 'feature-4h', targetNodes: 3, currentNode: 1, chapterIndex: 1 };
  state.directorConfig.duration = dur;
  if (dur.mode === 'short-sprint') {
    dur.currentNode = (Number(dur.currentNode) || 1) + 1;
    const finished = dur.currentNode > (Number(dur.targetNodes) || 3);
    if (finished) {
      const scoreboard = computeRunScoreboard(state, options.roomMembers);
      state.campaign = state.campaign || {};
      state.campaign.status = 'finished';
      state.campaign.statusLabel = '速通完赛';
      return {
        mode: 'short-sprint',
        finished: true,
        currentNode: dur.currentNode,
        targetNodes: dur.targetNodes,
        scoreboard,
        summary: `⚡ 速通短局全部 ${dur.targetNodes} 个节点已完赛！已生成最终综合战绩排行榜！`,
      };
    }
    return {
      mode: 'short-sprint',
      finished: false,
      currentNode: dur.currentNode,
      targetNodes: dur.targetNodes,
      summary: `⚡ 速通短局推进至第 ${dur.currentNode}/${dur.targetNodes} 节点！`,
    };
  }
  if (dur.mode === 'endless-chapters') {
    dur.chapterIndex = (Number(dur.chapterIndex) || 1) + 1;
    state.ending = null;
    if (state.campaign) {
      state.campaign.status = 'playing';
      state.campaign.statusLabel = `第 ${dur.chapterIndex} 章进行中`;
      state.campaign.episode = `第 ${dur.chapterIndex} 章`;
    }
    adjustCurrency(state, 80, `无限章节第 ${dur.chapterIndex - 1} 章通关奖励`, 1);
    grantProgression(state, { xp: 60, skillPoints: 1 });
    refreshShop(state, { actorId: 'all', free: true, trigger: 'admin-force' });
    return {
      mode: 'endless-chapters',
      chapterIndex: dur.chapterIndex,
      summary: `♾ 第 ${dur.chapterIndex - 1} 章圆满收官！已发放章节货币 + 1 技能点并刷新全员货架，无缝开启第 ${dur.chapterIndex} 章！`,
    };
  }
  dur.currentNode = (Number(dur.currentNode) || 1) + 1;
  return {
    mode: dur.mode,
    currentNode: dur.currentNode,
    summary: `已推进至第 ${dur.currentNode} 阶段节点。`,
  };
}

export function applySquadSplitState(state, spec = {}) {
  if (typeof DirectorSystem.applySquadSplit === 'function') {
    return DirectorSystem.applySquadSplit(state, spec);
  }
  const subAction = String(spec.subAction || 'split').trim();
  const reason = typeof spec.reason === 'string' ? spec.reason.trim() : '';
  if (subAction === 'reunite') {
    const allIds = [state.player && state.player.id, ...(state.party || []).map((m) => m && m.id)].filter(Boolean);
    state.squadTopology = {
      mode: 'united',
      updatedAt: nowIso(),
      reason: reason || '小队重新汇合',
      groups: [{
        id: 'main-party',
        name: '主力全队',
        location: (state.scene && state.scene.title) || '当前场景',
        objective: (state.scene && state.scene.goal) || '协同推进',
        alignment: 'ally',
        memberIds: allIds,
        isPlayerGroup: true,
      }],
    };
    return { squadTopology: state.squadTopology, summary: '🤝 分散小队已重新汇合！' };
  }
  const rawGroups = Array.isArray(spec.groups) ? spec.groups : [];
  const groups = rawGroups.map((g, idx) => {
    const mIds = Array.isArray(g.memberIds) ? g.memberIds.map(String) : [];
    return {
      id: String(g.id || `squad-${idx + 1}`),
      name: String(g.name || `分队 ${idx + 1}`),
      location: String(g.location || '异地区域'),
      objective: String(g.objective || ''),
      alignment: ['ally', 'rival', 'hostile', 'neutral'].includes(g.alignment) ? g.alignment : (subAction === 'faction_standoff' && idx > 0 ? 'rival' : 'ally'),
      memberIds: mIds,
      isPlayerGroup: typeof g.isPlayerGroup === 'boolean' ? g.isPlayerGroup : mIds.includes('pc'),
    };
  });
  state.squadTopology = {
    mode: subAction === 'faction_standoff' ? 'faction-standoff' : 'split-squads',
    updatedAt: nowIso(),
    reason: reason || (subAction === 'faction_standoff' ? '突发阵营对峙' : '突发分头行动'),
    groups,
  };
  return {
    squadTopology: state.squadTopology,
    summary: subAction === 'faction_standoff'
      ? `⚔️ 突发阵营撕裂对峙（${groups.length} 方立场）：${reason || '利益冲突爆发'}`
      : `📍 队伍已临时拆分为 ${groups.length} 支异地分队：${reason || '分头行动'}`,
  };
}

export function applyDeceptionState(state, args = {}) {
  if (typeof DirectorSystem.applyCompanionDeception === 'function') {
    return DirectorSystem.applyCompanionDeception(state, args);
  }
  if (typeof DirectorSystem.applyDeceptionAction === 'function') {
    return DirectorSystem.applyDeceptionAction(state, args);
  }
  const target = findActor(state, args.actor || args.actorId);
  if (!target) {
    throw new Error(`找不到角色：${args.actor || args.actorId || '未指定'}`);
  }
  const subAction = String(args.subAction || 'set').trim();
  if (subAction === 'clear') {
    target.deception = {
      ...(target.deception || {}),
      active: false,
      exposedAspects: { items: true, stats: true, allegiance: true },
    };
    return { actor: target.name, summary: `已清除「${target.name}」的面板伪装。` };
  }
  if (subAction === 'trigger_betrayal') {
    const ecoMode = (state.directorConfig && state.directorConfig.partyEcology) || 'pure-coop';
    if (ecoMode === 'pure-coop') {
      throw new Error('当前为「纯粹合作探求」队伍生态，禁止触发高信赖反目背叛。');
    }
    target.faction = 'hostile';
    target.factionRevealed = true;
    target.lifeStatus = 'turned_hostile';
    target.lifeStatusLabel = '反目敌对';
    if (target.deception) {
      target.deception.exposedAspects = { items: true, stats: true, allegiance: true };
    }
    return { actor: target.name, summary: `🗡️ 突发高信赖反目！「${target.name}」亮出真实立场并转向敌对！` };
  }
  const prev = target.deception && typeof target.deception === 'object' ? target.deception : {};
  target.deception = {
    active: true,
    deceptionDc: Number.isFinite(Number(args.deceptionDc)) ? Math.max(8, Math.min(25, Math.trunc(Number(args.deceptionDc)))) : (prev.deceptionDc || 14),
    canBetrayAtHighTrust: typeof args.canBetrayAtHighTrust === 'boolean' ? args.canBetrayAtHighTrust : Boolean(prev.canBetrayAtHighTrust),
    ...(args.betrayalCondition ? { betrayalCondition: String(args.betrayalCondition) } : {}),
    ...(args.fakeRole ? { fakeRole: String(args.fakeRole) } : {}),
    ...(args.fakeAttributes && typeof args.fakeAttributes === 'object' ? { fakeAttributes: args.fakeAttributes } : {}),
    ...(args.fakeHp !== undefined ? { fakeHp: Number(args.fakeHp) } : {}),
    ...(args.fakeMaxHp !== undefined ? { fakeMaxHp: Number(args.fakeMaxHp) } : {}),
    hiddenItems: Array.isArray(args.hiddenItems) ? args.hiddenItems.map(String) : (prev.hiddenItems || []),
    plantedFakeItems: Array.isArray(args.plantedFakeItems) ? args.plantedFakeItems.map(String) : (prev.plantedFakeItems || []),
    exposedAspects: prev.exposedAspects || { items: false, stats: false, allegiance: false },
  };
  return { actor: target.name, summary: `🎭 已为「${target.name}」设置面板伪装/藏匿底牌（识破 DC ${target.deception.deceptionDc}）。` };
}

export function verifyCompanionSheetState(state, args = {}) {
  if (typeof DirectorSystem.verifyCompanionSheet === 'function') {
    return DirectorSystem.verifyCompanionSheet(state, args);
  }
  const target = findActor(state, args.actorId || args.actor);
  if (!target) {
    const err = new Error('找不到要查验的同伴。');
    err.code = 'ACTOR_NOT_FOUND';
    throw err;
  }
  const aspect = ['items', 'stats', 'allegiance'].includes(args.aspect) ? args.aspect : 'items';
  const dec = target.deception && typeof target.deception === 'object' ? target.deception : null;
  const dc = (dec && Number(dec.deceptionDc)) || 13;
  const d20 = randomInt(1, 21);
  const tree = state.skillTree || {};
  const skBonus = args.skillId && tree[args.skillId] ? (Number(tree[args.skillId].level) || 0) : 2;
  const total = d20 + skBonus + 2;
  const success = d20 === 20 || (d20 !== 1 && total >= dc);
  const roll = { d20, bonus: skBonus + 2, total, dc, success, detail: `1d20(${d20}) + ${skBonus + 2} = ${total} vs DC ${dc}` };

  if (!success) {
    if (d20 === 1 && target.relationship) {
      target.relationship.trust = Math.max(0, (Number(target.relationship.trust) || 0) - 4);
    }
    return {
      ok: true,
      roll,
      aspect,
      actorId: target.id,
      actorName: target.name,
      verdict: 'inconclusive',
      message: `对方滴水不漏，本次查验未能确认「${target.name}」的真伪（${roll.detail}）。`,
      findings: [],
    };
  }

  const hasFakeOnAspect = Boolean(
    dec && dec.active && (
      (aspect === 'items' && ((dec.hiddenItems && dec.hiddenItems.length > 0) || (dec.plantedFakeItems && dec.plantedFakeItems.length > 0)))
      || (aspect === 'stats' && (dec.fakeAttributes || dec.fakeHp !== undefined))
      || (aspect === 'allegiance' && (target.faction === 'undercover-traitor' || target.faction === 'hostile' || dec.canBetrayAtHighTrust))
    ),
  );

  if (hasFakeOnAspect) {
    if (!dec.exposedAspects) dec.exposedAspects = {};
    dec.exposedAspects[aspect] = true;
    const findings = [];
    if (aspect === 'items') {
      if (dec.hiddenItems && dec.hiddenItems.length) findings.push(`暗中藏匿了：${dec.hiddenItems.join('、')}`);
      if (dec.plantedFakeItems && dec.plantedFakeItems.length) findings.push(`伪造摆设：${dec.plantedFakeItems.join('、')}`);
    } else if (aspect === 'stats') {
      findings.push('其对外展示的属性或生命数据存在刻意隐瞒/伪装，真实底细已暴露！');
    } else {
      target.factionRevealed = true;
      findings.push(`真实立场暴露：${target.faction}！`);
    }
    if (!Array.isArray(state.clues)) state.clues = [];
    state.clues.push({
      id: `clue-verify-${Date.now().toString(36)}`,
      title: `💥 识破「${target.name}」的伪装`,
      detail: findings.join('；'),
      status: '关键证据',
      foundAt: (state.scene && state.scene.title) || '面板技能查验',
      time: nowIso(),
    });
    return {
      ok: true,
      roll,
      aspect,
      actorId: target.id,
      actorName: target.name,
      verdict: 'deception_exposed',
      findings,
      message: `💥 识破伪装！「${target.name}」隐瞒了真相：${findings.join('；')}`,
      promptForGm: `【技能验真 · 识破伪装】玩家刚刚对「${target.name}」发起「${aspect}」技能查验并大获成功（${roll.detail}），当场识破：${findings.join('；')}。请呈现对峙反应！`,
    };
  }

  if (!target.verifiedAspects || typeof target.verifiedAspects !== 'object') target.verifiedAspects = {};
  target.verifiedAspects[aspect] = true;
  return {
    ok: true,
    roll,
    aspect,
    actorId: target.id,
    actorName: target.name,
    verdict: 'verified_genuine',
    findings: ['信息真实可信，未发现伪造或藏私痕迹。'],
    message: `✅ 已验真！「${target.name}」在该维度未发现伪造或藏私（${roll.detail}）。`,
  };
}

export function registerCustomEventState(state, spec = {}) {
  if (typeof DirectorSystem.registerCustomEvent === 'function') {
    return DirectorSystem.registerCustomEvent(state, spec);
  }
  if (!Array.isArray(state.customEventPool)) state.customEventPool = [];
  const evt = {
    id: String(spec.id || `custom-ev-${Date.now().toString(36)}`),
    category: String(spec.category || 'twist'),
    title: String(spec.title || '动态剧情突发事件').trim().slice(0, 80),
    hook: String(spec.hook || spec.text || '').trim().slice(0, 500),
    suggestedImpact: String(spec.suggestedImpact || '由主持人按当下局势裁定检定与后果。').trim().slice(0, 300),
    createdAt: nowIso(),
  };
  state.customEventPool.push(evt);
  return { event: evt, totalCustomEvents: state.customEventPool.length, summary: `✨ 已向随机事件池登记自定义事件：《${evt.title}》` };
}

export async function resolvePokerDuelState(state, args = {}) {
  const tw = await ensureTraitsWerewolfLoaded();
  let res;
  if (tw && typeof tw.resolvePokerDuelCheck === 'function') {
    res = tw.resolvePokerDuelCheck(state, args);
  } else {
    const pDraw = drawPoker(state, Number(args.handSize) === 3 ? 3 : 5);
    const pEval = evaluatePokerHand(pDraw.drawn || []);
    const oppTarget = args.opponentDifficulty === 'hard' ? 4 : (args.opponentDifficulty === 'easy' ? 1 : 2);
    const pRankVal = Number(pEval && pEval.rankScore) || 1;
    const win = pRankVal >= oppTarget;
    res = {
      playerHand: pDraw.drawn || [],
      opponentHand: [],
      playerRank: pEval,
      opponentRank: { comboLabel: args.opponentDifficulty === 'hard' ? '强敌暗牌' : '庄家手牌' },
      outcomeTier: win ? 'success' : 'fail',
      outcomeLabel: win ? '比牌胜出' : '比牌惜败',
      summaryText: `🃏 扑克比手牌检定：玩家【${(pEval && pEval.comboLabel) || '高牌'}】→ ${win ? '胜出' : '落败'}`,
      followupPrompt: `【玩家扑克比手牌检定结果】${(pEval && pEval.comboLabel) || '高牌'} → ${win ? '胜出' : '落败'}。请据此推进剧情！`,
    };
  }
  const seq = getMaxSeq(state.rolls) + 1;
  const rollRecord = {
    id: `poker-duel-${seq}`,
    seq,
    checkMethod: 'poker_duel',
    checkPhase: args.checkPhase || 'mid_exchange',
    actor: (state.player && state.player.name) || '主角',
    label: args.label || '扑克比手牌对抗',
    total: res.playerRank && res.playerRank.rankScore ? res.playerRank.rankScore : (res.outcomeTier === 'success' || res.outcomeTier === 'crit-success' ? 20 : 8),
    success: res.outcomeTier === 'success' || res.outcomeTier === 'crit-success' || res.outcomeTier === 'partial',
    outcomeLabel: res.outcomeLabel,
    detail: res.summaryText,
    formulaText: res.summaryText,
    followupPrompt: res.followupPrompt,
    pokerDuel: res,
    time: nowIso(),
  };
  if (!Array.isArray(state.rolls)) state.rolls = [];
  state.rolls.push(rollRecord);
  state.pendingRoll = null;
  state.lastManualRoll = rollRecord;
  return rollRecord;
}

function fallbackApplyWorldFramework(state, rawFramework = {}) {
  const wf = rawFramework && typeof rawFramework === 'object' ? JSON.parse(JSON.stringify(rawFramework)) : {};
  state.worldFramework = {
    ...(state.worldFramework && typeof state.worldFramework === 'object' ? state.worldFramework : {}),
    ...wf,
  };
  if (wf.directorOverrides && typeof wf.directorOverrides === 'object') {
    const ov = wf.directorOverrides;
    state.directorConfig = normalizeDirectorConfig({
      ...(state.directorConfig || {}),
      ...ov,
      worldAndPacing: {
        ...((state.directorConfig && state.directorConfig.worldAndPacing) || {}),
        ...(ov.worldAndPacing || {}),
        ...(ov.revealStyle ? { revealStyle: ov.revealStyle } : {}),
        ...(ov.pacingSpeed !== undefined ? { pacingSpeed: ov.pacingSpeed } : {}),
        ...(ov.worldLore ? { worldLore: ov.worldLore } : {}),
      },
      randomness: {
        ...((state.directorConfig && state.directorConfig.randomness) || {}),
        ...(ov.randomness || {}),
        ...(ov.difficultyTier ? { difficultyTier: ov.difficultyTier } : {}),
        ...(ov.chaosLevel !== undefined ? { chaosLevel: ov.chaosLevel } : {}),
      },
    });
  }
  if (wf.blueprint && typeof wf.blueprint === 'object') {
    ensureBlueprint(state, wf.blueprint);
  }
  if (wf.startingPlayer && typeof wf.startingPlayer === 'object' && !state.player) {
    state.player = {
      id: 'pc',
      status: '正常',
      conditions: [],
      abilities: [],
      items: [],
      skills: [],
      tags: [],
      ...JSON.parse(JSON.stringify(wf.startingPlayer)),
    };
  }
  if (Array.isArray(wf.startingParty) && wf.startingParty.length > 0 && (!Array.isArray(state.party) || state.party.length === 0)) {
    state.party = JSON.parse(JSON.stringify(wf.startingParty));
  }
  if (wf.openingScene && typeof wf.openingScene === 'object') {
    state.scene = {
      ...(state.scene || {}),
      ...JSON.parse(JSON.stringify(wf.openingScene)),
    };
  }
  bridgeWorldFrameworkAliases(state);
  syncWorldFrameworkToSystems(state);
  hydrateCampaignState(state);
  return state;
}

export function maybePersistYunjinUpgrade(statePath) {
  if (!statePath || !fs.existsSync(statePath)) return false;
  if (typeof WorldPresets.upgradeExistingYunjinSave !== 'function') return false;
  try {
    const diskState = readState(statePath);
    if (!isUnupgradedYunjinSave(diskState)) return false;
    const prevRev = Number.isInteger(diskState.revision) ? diskState.revision : 0;
    const prevUpdatedAt = diskState.updatedAt;
    WorldPresets.upgradeExistingYunjinSave(diskState);
    hydrateCampaignState(diskState);
    diskState.revision = prevRev;
    if (prevUpdatedAt) diskState.updatedAt = prevUpdatedAt;
    atomicWriteJson(statePath, diskState, { keepBackup: false });
    return true;
  } catch {
    return false;
  }
}

export function applyDynamicWorldFramework(state, rawFramework, options = {}) {
  const prevSpent = state && state.economy && Number.isFinite(Number(state.economy.totalSpent))
    ? Number(state.economy.totalSpent)
    : 0;
  const hasExplicitStartingBalance = Boolean(
    rawFramework
    && typeof rawFramework === 'object'
    && (
      rawFramework.startingBalance !== undefined
      || (rawFramework.economyPreset && rawFramework.economyPreset.startingBalance !== undefined)
    ),
  );
  const effectiveOptions = {
    ...(prevSpent === 0 && hasExplicitStartingBalance ? { resetBalance: true } : {}),
    ...options,
  };
  if (typeof WorldPresets.applyWorldFramework === 'function') {
    WorldPresets.applyWorldFramework(state, rawFramework, effectiveOptions);
  } else {
    fallbackApplyWorldFramework(state, rawFramework);
  }
  const forgedBespokeStock = state.shop && Array.isArray(state.shop.stock) && state.shop.stock.length > 0
    ? JSON.parse(JSON.stringify(state.shop.stock))
    : null;
  bridgeWorldFrameworkAliases(state);
  syncWorldFrameworkToSystems(state);
  if (forgedBespokeStock && forgedBespokeStock.length > 0) {
    const seenTpls = new Set(forgedBespokeStock.map((s) => s && (s.tplId || s.id)).filter(Boolean));
    const extras = (state.shop.stock || []).filter((s) => s && !seenTpls.has(s.tplId));
    state.shop.stock = forgedBespokeStock.length >= 8
      ? forgedBespokeStock
      : [...forgedBespokeStock, ...extras.slice(0, 8 - forgedBespokeStock.length)];
  }
  hydrateCampaignState(state);
  return state;
}

const MAX_SCENE_SNAPSHOTS = 12;

export function getSceneSnapshotsPath(statePath) {
  return `${statePath}.snapshots.json`;
}

function readSceneSnapshots(statePath) {
  const snapFile = getSceneSnapshotsPath(statePath);
  if (!fs.existsSync(snapFile)) return [];
  try {
    const parsed = JSON.parse(fs.readFileSync(snapFile, 'utf8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeSceneSnapshots(statePath, list) {
  const snapFile = getSceneSnapshotsPath(statePath);
  atomicWriteJson(snapFile, list.slice(-MAX_SCENE_SNAPSHOTS), { keepBackup: false });
}

export function pushSceneSnapshot(statePath, currentState, reason = 'scene') {
  if (!statePath || !currentState || typeof currentState !== 'object') return;
  try {
    const clean = JSON.parse(JSON.stringify(currentState));
    delete clean.pendingChoice;
    clean.pendingRoll = null;
    if (clean.lastManualRoll && clean.lastManualRoll._rollContext) {
      delete clean.lastManualRoll._rollContext;
    }
    const list = readSceneSnapshots(statePath);
    const top = list.length > 0 ? list[list.length - 1] : null;
    const topScene = (top && top.state && top.state.scene) || {};
    const curScene = clean.scene || {};
    const topChoicesLen = Array.isArray(top && top.state && top.state.choiceHistory) ? top.state.choiceHistory.length : -1;
    const curChoicesLen = Array.isArray(clean.choiceHistory) ? clean.choiceHistory.length : 0;
    const isDuplicate = Boolean(
      top
      && topScene.id === curScene.id
      && topScene.title === curScene.title
      && topScene.context === curScene.context
      && topChoicesLen === curChoicesLen,
    );
    if (!isDuplicate) {
      list.push({
        reason,
        savedAt: nowIso(),
        revision: clean.revision || 0,
        state: clean,
      });
      writeSceneSnapshots(statePath, list);
    }
  } catch {
    // 快照写入失败不阻断主存档写入
  }
}

export function manageSceneState(statePath, args = {}) {
  const subAction = typeof args.subAction === 'string' ? args.subAction.trim() : '';
  const state = readState(statePath);
  hydrateCampaignState(state);

  if (subAction === 'rollback-scene') {
    const snaps = readSceneSnapshots(statePath);
    while (snaps.length > 0) {
      const candidate = snaps.pop();
      if (!candidate || !candidate.state || typeof candidate.state !== 'object') continue;
      const candScene = candidate.state.scene || {};
      const curScene = state.scene || {};
      const sameUnchosenScene = !state.pendingChoice
        && candScene.id === curScene.id
        && candScene.title === curScene.title
        && candScene.context === curScene.context
        && JSON.stringify(candScene.choices || []) === JSON.stringify(curScene.choices || []);
      if (sameUnchosenScene && snaps.length > 0) {
        continue;
      }
      writeSceneSnapshots(statePath, snaps);
      const restored = hydrateCampaignState(candidate.state);
      delete restored.pendingChoice;
      restored.pendingRoll = null;
      restored.revision = (Number.isInteger(state.revision) ? state.revision : 0) + 1;
      restored.updatedAt = nowIso();
      atomicWriteJson(statePath, restored, { keepBackup: false });
      return {
        subAction: 'rollback-scene',
        source: 'snapshots',
        revision: restored.revision,
        summary: `已撤回至上一拍场景：「${(restored.scene && restored.scene.title) || '上一幕'}」`,
        state: restored,
      };
    }

    const bakPath = `${statePath}.bak`;
    if (fs.existsSync(bakPath)) {
      let bakState = null;
      try {
        bakState = JSON.parse(fs.readFileSync(bakPath, 'utf8'));
      } catch {
        bakState = null;
      }
      if (bakState && typeof bakState === 'object' && !Array.isArray(bakState)) {
        const restored = hydrateCampaignState(bakState);
        delete restored.pendingChoice;
        restored.pendingRoll = null;
        restored.revision = Math.max(Number(state.revision) || 0, Number(restored.revision) || 0) + 1;
        restored.updatedAt = nowIso();
        atomicWriteJson(statePath, restored, { keepBackup: false });
        try { fs.unlinkSync(bakPath); } catch { /* ignore */ }
        return {
          subAction: 'rollback-scene',
          source: 'bak',
          revision: restored.revision,
          summary: `已从备份撤回场景：「${(restored.scene && restored.scene.title) || '上一拍'}」`,
          state: restored,
        };
      }
    }

    if (state.pendingChoice || (Array.isArray(state.choiceHistory) && state.choiceHistory.length > 0)) {
      delete state.pendingChoice;
      state.pendingRoll = null;
      if (Array.isArray(state.choiceHistory) && state.choiceHistory.length > 0) {
        const lastChoice = state.choiceHistory.pop();
        if (lastChoice && state.scene && typeof state.scene === 'object') {
          if (lastChoice.sceneTitle) state.scene.title = lastChoice.sceneTitle;
          if (lastChoice.act) state.scene.act = lastChoice.act;
          if (lastChoice.context) state.scene.context = lastChoice.context;
        }
      }
      const next = writeState(statePath, state);
      return {
        subAction: 'rollback-scene',
        source: 'choice-history',
        revision: next.revision,
        summary: `已撤回最近一次行动点选，回到「${(next.scene && next.scene.title) || '当前场景'}」`,
        state: next,
      };
    }

    const noSnap = new Error('当前已是最初状态，没有可撤回的上一幕场景。');
    noSnap.code = 'NO_SCENE_SNAPSHOT';
    throw noSnap;
  }

  if (subAction === 'delete-log') {
    const list = Array.isArray(state.log) ? state.log : [];
    const beforeLen = list.length;
    const targetSeq = args.seq !== undefined && args.seq !== null ? Number(args.seq) : NaN;
    const targetTitle = typeof args.title === 'string' ? args.title.trim() : '';
    state.log = list.filter((entry) => {
      if (!entry) return false;
      if (Number.isFinite(targetSeq) && Number(entry.seq) === targetSeq) return false;
      if (!Number.isFinite(targetSeq) && targetTitle && entry.title === targetTitle) return false;
      return true;
    });
    if (state.log.length === beforeLen) {
      const err = new Error('找不到要删除的战报记录。');
      err.code = 'ENTRY_NOT_FOUND';
      throw err;
    }
    const next = writeState(statePath, state);
    return {
      subAction,
      deletedCount: beforeLen - next.log.length,
      revision: next.revision,
      summary: '已删除该条战报记录。',
      state: next,
    };
  }

  if (subAction === 'delete-choice') {
    const list = Array.isArray(state.choiceHistory) ? state.choiceHistory : [];
    const beforeLen = list.length;
    const targetId = typeof args.id === 'string' ? args.id.trim() : '';
    const targetSeq = args.seq !== undefined && args.seq !== null ? Number(args.seq) : NaN;
    state.choiceHistory = list.filter((entry) => {
      if (!entry) return false;
      if (targetId && entry.id === targetId) return false;
      if (Number.isFinite(targetSeq) && Number(entry.seq) === targetSeq) return false;
      return true;
    });
    if (state.pendingChoice) {
      if ((targetId && state.pendingChoice.id === targetId) || (Number.isFinite(targetSeq) && Number(state.pendingChoice.seq) === targetSeq)) {
        delete state.pendingChoice;
      }
    }
    if (state.choiceHistory.length === beforeLen) {
      const err = new Error('找不到要删除的选择记录。');
      err.code = 'ENTRY_NOT_FOUND';
      throw err;
    }
    const next = writeState(statePath, state);
    return {
      subAction,
      deletedCount: beforeLen - next.choiceHistory.length,
      revision: next.revision,
      summary: '已删除该条选择记录。',
      state: next,
    };
  }

  if (subAction === 'delete-clue') {
    const list = Array.isArray(state.clues) ? state.clues : [];
    const beforeLen = list.length;
    const targetId = typeof args.id === 'string' ? args.id.trim() : '';
    const targetTitle = typeof args.title === 'string' ? args.title.trim() : '';
    state.clues = list.filter((clue) => {
      if (!clue) return false;
      if (targetId && clue.id === targetId) return false;
      if (targetTitle && clue.title === targetTitle) return false;
      return true;
    });
    if (state.clues.length === beforeLen) {
      const err = new Error('找不到要删除的线索。');
      err.code = 'ENTRY_NOT_FOUND';
      throw err;
    }
    const next = writeState(statePath, state);
    return {
      subAction,
      deletedCount: beforeLen - next.clues.length,
      revision: next.revision,
      summary: '已从线索簿移除该条线索。',
      state: next,
    };
  }

  const invalid = new Error(`不支持的场景/记录管理动作：${subAction}（可选：rollback-scene、delete-log、delete-choice、delete-clue）`);
  invalid.code = 'INVALID_SCENE_MANAGE_ACTION';
  throw invalid;
}

export function readState(statePath) {
  let raw;
  try {
    raw = fs.readFileSync(statePath, 'utf8');
  } catch (error) {
    if (error && error.code === 'ENOENT') {
      const missing = new Error(`还没有找到跑团存档：${statePath}`);
      missing.code = 'STATE_MISSING';
      throw missing;
    }
    const unreadable = new Error(`读不了跑团存档：${error && error.message ? error.message : error}`);
    unreadable.code = 'STATE_UNREADABLE';
    throw unreadable;
  }
  let state;
  try {
    state = JSON.parse(raw);
  } catch (error) {
    const corrupt = new Error(`跑团存档不是合法 JSON：${error && error.message ? error.message : error}`);
    corrupt.code = 'STATE_CORRUPT';
    throw corrupt;
  }
  if (!state || typeof state !== 'object' || Array.isArray(state)) {
    const invalid = new Error('跑团存档的顶层必须是一个对象。');
    invalid.code = 'STATE_INVALID';
    throw invalid;
  }
  return state;
}

export function writeExactState(statePath, state) {
  const next = {
    ...state,
    revision: Number.isInteger(state.revision) ? state.revision : 0,
    updatedAt: state.updatedAt || nowIso(),
  };
  atomicWriteJson(statePath, next, { keepBackup: true });
  return next;
}

export function writeState(statePath, state) {
  const next = {
    ...state,
    revision: (Number.isInteger(state.revision) ? state.revision : 0) + 1,
    updatedAt: nowIso(),
  };
  return writeExactState(statePath, next);
}

/* -------------------------------------------------------------------------- */
/* 骰子与手动可视化检定                                                         */
/* -------------------------------------------------------------------------- */

/**
 * 解析骰式：1d20+5、2d6+2、1d20+1d4+3、d20、3 等。
 * 返回 { raw, terms }，terms = [{sign, kind:'dice', count, sides} | {sign, kind:'const', value}]
 */
export function parseNotation(input) {
  if (typeof input !== 'string') throw new Error('骰式必须是字符串，例如 1d20+5。');
  const raw = input.trim().toLowerCase().replace(/\s+/g, '');
  if (!raw) throw new Error('骰式不能为空。');
  if (!/^[+-]?(?:(?:\d*)d\d+|\d+)(?:[+-](?:(?:\d*)d\d+|\d+))*$/.test(raw)) {
    throw new Error(`看不懂这个骰式：${input}。请用类似 1d20+5 或 2d6+2 的写法。`);
  }
  const tokens = raw.match(/[+-]?[^+-]+/g) || [];
  const terms = tokens.map((token) => {
    let sign = 1;
    let body = token;
    if (body[0] === '+') body = body.slice(1);
    else if (body[0] === '-') {
      sign = -1;
      body = body.slice(1);
    }
    if (body.includes('d')) {
      const [countPart, sidesPart] = body.split('d');
      const count = countPart === '' ? 1 : Number(countPart);
      const sides = Number(sidesPart);
      if (!Number.isInteger(count) || count < 1 || count > MAX_DICE) {
        throw new Error(`骰子数量必须在 1 到 ${MAX_DICE} 之间：${token}`);
      }
      if (!Number.isInteger(sides) || sides < 2 || sides > MAX_SIDES) {
        throw new Error(`骰子面数必须在 2 到 ${MAX_SIDES} 之间：${token}`);
      }
      return { sign, kind: 'dice', count, sides };
    }
    const value = Number(body);
    if (!Number.isInteger(value) || Math.abs(value) > MAX_ABS_CONSTANT) {
      throw new Error(`修正值必须是 ${MAX_ABS_CONSTANT} 以内的整数：${token}`);
    }
    return { sign, kind: 'const', value };
  });
  if (terms.length === 0) throw new Error('骰式不能为空。');
  return { raw, terms };
}

function termSum(terms) {
  let sum = 0;
  for (const term of terms) {
    if (term.kind === 'const') sum += term.sign * term.value;
  }
  return sum;
}

function signed(value) {
  return value < 0 ? `-${Math.abs(value)}` : `+${value}`;
}

/**
 * 掷一次骰。mode: normal | advantage | disadvantage
 * 优势/劣势只适用于单个 1d20（可带固定修正）的检定式。
 */
export function rollExpression(expression, mode = 'normal') {
  const { raw, terms } = parseNotation(expression);
  const normalizedMode = String(mode || 'normal').toLowerCase();
  if (!['normal', 'advantage', 'disadvantage'].includes(normalizedMode)) {
    throw new Error('mode 只能是 normal、advantage 或 disadvantage。');
  }

  if (normalizedMode !== 'normal') {
    const d20Terms = terms.filter((t) => t.kind === 'dice' && t.sides === 20 && t.count === 1);
    const otherDice = terms.filter((t) => t.kind === 'dice' && !(t.sides === 20 && t.count === 1));
    if (d20Terms.length !== 1 || otherDice.length > 0) {
      throw new Error('优势/劣势只支持单个 1d20 加固定修正的检定式（例如 1d20+5），不能混别的骰子。');
    }
    const a = randomInt(1, 21);
    const b = randomInt(1, 21);
    const chosen = normalizedMode === 'advantage' ? Math.max(a, b) : Math.min(a, b);
    const modifier = termSum(terms);
    const total = chosen + modifier;
    const label = normalizedMode === 'advantage' ? '优势' : '劣势';
    const modText = modifier === 0 ? '' : ` ${signed(modifier)}`;
    return {
      expression: raw,
      mode: normalizedMode,
      total,
      natural: chosen,
      critical: chosen === 20,
      fumble: chosen === 1,
      detail: `${label} 1d20 [${a}, ${b}] 取 ${chosen}${modText} = ${total}`,
    };
  }

  let total = 0;
  let natural = null;
  const pieces = [];
  for (const term of terms) {
    if (term.kind === 'const') {
      total += term.sign * term.value;
      pieces.push(`${signed(term.sign * term.value)}`);
      continue;
    }
    const rolls = Array.from({ length: term.count }, () => randomInt(1, term.sides + 1));
    const sum = rolls.reduce((acc, n) => acc + n, 0);
    total += term.sign * sum;
    const rollsText = rolls.length === 1 ? `${rolls[0]}` : `[${rolls.join(',')}]`;
    pieces.push(`${term.sign < 0 ? '-' : ''}${term.count}d${term.sides}(${rollsText})`);
    if (term.count === 1 && term.sides === 20) natural = rolls[0];
  }
  return {
    expression: raw,
    mode: 'normal',
    total,
    natural,
    critical: natural === 20,
    fumble: natural === 1,
    detail: `${raw} → ${pieces.join(' ')} = ${total}`,
  };
}

export function addRollSummary(entryOrResult) {
  if (!entryOrResult) return '';
  if (entryOrResult.pending === true && entryOrResult.pendingRoll) {
    return entryOrResult.summaryText || `🎲 ${entryOrResult.pendingRoll.actor} · ${entryOrResult.pendingRoll.label}（待玩家在总览亲手掷骰｜DC ${entryOrResult.pendingRoll.dc}）`;
  }
  const entry = entryOrResult.entry || entryOrResult;
  const verdict = entry.success === null || entry.success === undefined
    ? ''
    : entry.success
      ? (entry.critical ? '｜大成功！' : '｜成功')
      : (entry.fumble ? '｜大失败……' : '｜失败');
  const dcText = entry.dc === null || entry.dc === undefined ? '' : `｜DC ${entry.dc}`;
  return `🎲 ${entry.actor} · ${entry.label}\n${entry.detail}${dcText}${verdict}`;
}

export function rollAndRecord(statePath, args = {}) {
  const state = readState(statePath);
  hydrateCampaignState(state);

  const triggerMode = state.directorConfig && state.directorConfig.rollConfig
    ? state.directorConfig.rollConfig.triggerMode
    : 'manual';
  const shouldStageManual = args.forceAuto !== true && (
    args.manual === true
    || triggerMode === 'manual'
    || (triggerMode === 'semi-auto' && args.important === true)
  );

  if (shouldStageManual) {
    if (args.expression !== undefined && (typeof args.expression !== 'string' || !args.expression.trim())) {
      throw new Error('必须提供有效的 expression，例如 1d20+5。');
    }
    if (typeof args.expression === 'string' && args.expression.trim()) {
      parseNotation(args.expression);
    }
    const pending = createPendingRoll(state, args);
    const skillText = pending.skillName ? `｜匹配技能：${pending.skillName} Lv.${pending.skillLevel}(+${pending.skillBonus})` : '';
    const summaryText = [
      `🎲 ${pending.actor} · ${pending.label}（待玩家亲手掷骰｜${pending.expression}｜目标 DC ${pending.dc}${skillText}）`,
      `已向玩家「总览」面板发起手动可视化检定请求（pendingRoll: ${pending.id}）。请在此处停在千钧一发的悬念瞬间，严禁在后台私自替玩家掷出点数或提前判定成败；请提示玩家在「总览」亲手点击【🎲 亲手掷骰！】（可选能力卡助推、同伴援护或命运重投）后再根据确认结果推进剧情！`,
    ].join('\n');
    const next = writeState(statePath, state);
    return {
      pending: true,
      pendingRoll: pending,
      entry: null,
      summaryText,
      revision: next.revision,
      state: next,
    };
  }

  const expression = typeof args.expression === 'string' && args.expression.trim() ? args.expression : '1d20';
  const rolled = rollExpression(expression, args.mode || 'normal');
  const dc = Number.isFinite(args.dc) ? Math.trunc(args.dc) : null;
  let success = null;
  if (dc !== null) {
    if (rolled.natural === 20) success = true;
    else if (rolled.natural === 1) success = false;
    else success = rolled.total >= dc;
  }
  const rolls = Array.isArray(state.rolls) ? state.rolls : [];
  const seq = getMaxSeq(rolls) + 1;
  const actor = typeof args.actor === 'string' && args.actor.trim()
    ? args.actor.trim()
    : (state.player && state.player.name) || '主角';
  const label = typeof args.label === 'string' && args.label.trim() ? args.label.trim() : '检定';
  const entry = {
    id: `roll-${String(seq).padStart(3, '0')}`,
    seq,
    actor,
    label,
    expression: rolled.expression,
    mode: rolled.mode,
    total: rolled.total,
    detail: rolled.detail,
    natural: rolled.natural,
    critical: rolled.critical,
    fumble: rolled.fumble,
    dc,
    success,
    time: nowIso(),
  };
  rolls.push(entry);
  if (rolls.length > MAX_ROLL_LOG) state.rolls = rolls.slice(-MAX_ROLL_LOG);
  else state.rolls = rolls;
  if (state.directorConfig && state.directorConfig.rollConfig) {
    state.directorConfig.rollConfig.turnsSinceLastRoll = 0;
  }
  const next = writeState(statePath, state);
  return { pending: false, entry, summaryText: addRollSummary(entry), revision: next.revision, state: next };
}

/* -------------------------------------------------------------------------- */
/* 状态更新                                                                     */
/* -------------------------------------------------------------------------- */

function requireString(args, key) {
  if (typeof args[key] !== 'string' || !args[key].trim()) {
    throw new Error(`action=${args.action} 需要非空的 ${key} 字段。`);
  }
  return args[key].trim();
}

function findActor(state, query) {
  if (typeof query !== 'string' || !query.trim()) {
    throw new Error('action=character 需要 actor：pc（主角），或队伍中的角色名 / id。');
  }
  const needle = query.trim().toLowerCase();
  const candidates = [];
  if (state.player) {
    candidates.push({
      actor: state.player,
      aliases: ['pc', 'player', '主角', state.player.name, state.player.id, state.player.role, state.player.title].filter(Boolean),
    });
  }
  for (const member of Array.isArray(state.party) ? state.party : []) {
    candidates.push({ actor: member, aliases: [member.id, member.name, member.role, member.publicRole, member.title].filter(Boolean) });
  }
  for (const npc of Array.isArray(state.npcs) ? state.npcs : []) {
    candidates.push({ actor: npc, aliases: [npc.id, npc.name, npc.role, npc.publicRole].filter(Boolean) });
  }
  for (const candidate of candidates) {
    for (const alias of candidate.aliases) {
      if (typeof alias === 'string' && alias.toLowerCase() === needle) return candidate.actor;
    }
  }
  if (needle.length >= 2) {
    for (const candidate of candidates) {
      const name = String(candidate.actor.name || '').toLowerCase();
      if (name.includes(needle) || needle.includes(name)) return candidate.actor;
    }
  }
  throw new Error(`找不到角色「${query}」。可用：pc（主角），或队伍中的角色名 / id。`);
}

function toNumber(value, field) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${field} 必须是数字。`);
  }
  return value;
}

function toInt(value, field) {
  return Math.trunc(toNumber(value, field));
}

function applyCharacter(state, args) {
  const rulesTemplate = state && state.flags && typeof state.flags.rulesTemplate === 'string'
    ? state.flags.rulesTemplate
    : '';
  const actorQuery = typeof args.actor === 'string' && args.actor.trim()
    ? args.actor.trim()
    : (args.create === true ? 'pc' : '');
  const isProtagonistQuery = ['pc', 'player', '主角'].includes(actorQuery.toLowerCase());

  if (!state.player && args.create === true && (isProtagonistQuery || !actorQuery)) {
    const createdName = typeof args.name === 'string' && args.name.trim() ? args.name.trim() : '主角';
    const base = {
      id: 'pc',
      name: createdName,
      role: typeof args.role === 'string' ? args.role.trim() : '',
      path: typeof args.path === 'string' ? args.path.trim() : '',
      realm: typeof args.realm === 'string' ? args.realm.trim() : '',
      school: typeof args.school === 'string' ? args.school.trim() : '',
      status: '正常',
      lifeStatus: 'active',
      conditions: [],
      abilities: [],
      items: [],
      skills: [],
      tags: [],
    };
    if (rulesTemplate !== 'narrative' && rulesTemplate !== 'custom-bars') {
      base.hp = 10;
      base.maxHp = 10;
    }
    state.player = base;
    bridgeWorldFrameworkAliases(state);
  } else if (state.player && args.create === true && actorQuery && !isProtagonistQuery) {
    let existing = null;
    try {
      existing = findActor(state, actorQuery);
    } catch {
      existing = null;
    }
    if (!existing) {
      if (!Array.isArray(state.party)) state.party = [];
      const nextIdx = state.party.length + 1;
      const safePartyId = actorQuery.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) || `ally-${nextIdx}`;
      const memberName = typeof args.name === 'string' && args.name.trim() ? args.name.trim() : actorQuery;
      const member = {
        id: state.party.some((m) => m && m.id === safePartyId) ? `ally-${nextIdx}-${Date.now().toString(36)}` : safePartyId,
        name: memberName,
        role: typeof args.role === 'string' ? args.role.trim() : (typeof args.publicRole === 'string' ? args.publicRole.trim() : ''),
        publicRole: typeof args.publicRole === 'string' ? args.publicRole.trim() : (typeof args.role === 'string' ? args.role.trim() : ''),
        path: typeof args.path === 'string' ? args.path.trim() : '',
        realm: typeof args.realm === 'string' ? args.realm.trim() : '',
        school: typeof args.school === 'string' ? args.school.trim() : '',
        faction: typeof args.faction === 'string' ? args.faction.trim() : 'ally',
        status: '正常',
        lifeStatus: 'active',
        conditions: [],
        abilities: [],
        items: [],
        skills: [],
        tags: [],
        hiddenSecrets: Array.isArray(args.hiddenSecrets) ? args.hiddenSecrets : [],
      };
      if (rulesTemplate !== 'narrative' && rulesTemplate !== 'custom-bars') {
        member.hp = 10;
        member.maxHp = 10;
      }
      state.party.push(member);
    }
  }

  const actor = findActor(state, actorQuery);
  const isPlayerActor = state.player === actor;
  const before = { hp: actor.hp, qi: actor.qi };

  for (const field of ['maxHp', 'maxQi', 'guard', 'resolve']) {
    if (typeof args[field] === 'number') actor[field] = toInt(args[field], field);
  }
  if (typeof args.hp === 'number') actor.hp = toInt(args.hp, 'hp');
  if (typeof args.hpDelta === 'number') actor.hp = (Number(actor.hp) || 0) + toInt(args.hpDelta, 'hpDelta');
  if (typeof args.qi === 'number') actor.qi = toInt(args.qi, 'qi');
  if (typeof args.qiDelta === 'number') actor.qi = (Number(actor.qi) || 0) + toInt(args.qiDelta, 'qiDelta');

  if (typeof actor.maxHp === 'number' && typeof actor.hp === 'number') actor.hp = clamp(Number(actor.hp) || 0, 0, actor.maxHp);
  if (typeof actor.maxQi === 'number' && typeof actor.qi === 'number') actor.qi = clamp(Number(actor.qi) || 0, 0, actor.maxQi);
  if (typeof args.realm === 'string' && args.realm.trim()) actor.realm = args.realm.trim();
  else if (isPlayerActor && typeof args.realm === 'string') actor.realm = '';
  if (typeof args.status === 'string' && args.status.trim()) actor.status = args.status.trim();
  if (typeof args.note === 'string') actor.note = args.note;
  if (Array.isArray(args.conditions)) actor.conditions = args.conditions.map(String);
  if (Array.isArray(args.pages)) actor.pages = args.pages.map(String);
  if (Array.isArray(args.tags)) actor.tags = args.tags.map(String).filter(Boolean);
  if (Array.isArray(args.skills)) actor.skills = args.skills.map(String).filter(Boolean);
  if (args.attributes && typeof args.attributes === 'object' && !Array.isArray(args.attributes)) {
    actor.attributes = { ...(actor.attributes || {}), ...args.attributes };
  }
  if (Array.isArray(args.abilities)) {
    actor.abilities = args.abilities
      .filter((ab) => ab && typeof ab === 'object' && ab.name)
      .map((ab) => ({
        name: String(ab.name).trim(),
        ...(ab.cost ? { cost: String(ab.cost).trim() } : {}),
        ...(ab.text || ab.desc ? { text: String(ab.text || ab.desc).trim() } : {}),
      }));
  }
  if (Array.isArray(args.customStats)) {
    actor.customStats = args.customStats
      .filter((item) => item && typeof item === 'object' && typeof item.label === 'string' && Number.isFinite(Number(item.value)))
      .map((item) => ({
        ...(item.key ? { key: String(item.key) } : {}),
        label: item.label.trim(),
        value: Number(item.value),
        ...(Number.isFinite(Number(item.max)) ? { max: Number(item.max) } : {}),
        ...(item.hp === true ? { hp: true } : {}),
      }))
      .filter((item) => item.label);
  }
  if (typeof args.name === 'string' && args.name.trim()) actor.name = args.name.trim();
  if (typeof args.role === 'string' && args.role.trim()) actor.role = args.role.trim();
  if (typeof args.publicRole === 'string' && args.publicRole.trim()) {
    actor.publicRole = args.publicRole.trim();
    actor.apparentIdentity = actor.publicRole;
    if (!actor.role) actor.role = actor.publicRole;
  }
  if (typeof args.faction === 'string' && args.faction.trim() && !isPlayerActor) {
    actor.faction = args.faction.trim();
  }
  if (Array.isArray(args.hiddenSecrets) && !isPlayerActor) {
    actor.hiddenSecrets = args.hiddenSecrets;
  }
  if (typeof args.path === 'string' && args.path.trim()) actor.path = args.path.trim();
  if (typeof args.school === 'string' && args.school.trim()) actor.school = args.school.trim();
  if (typeof args.quote === 'string') actor.quote = args.quote;

  if (typeof args.addItem === 'string' && args.addItem.trim()) {
    const trimmedItem = args.addItem.trim();
    if (isPlayerActor) {
      grantInventoryItem(state, {
        tplId: `story-${trimmedItem}`,
        name: trimmedItem,
        category: 'equipment',
        rarity: 'common',
        price: 25,
        effectText: '剧情获取物品',
        consumable: false,
      }, 1);
    } else {
      if (!Array.isArray(actor.items)) actor.items = [];
      if (!actor.items.includes(trimmedItem)) actor.items.push(trimmedItem);
    }
  }
  if (typeof args.removeItem === 'string' && args.removeItem.trim()) {
    const rmName = args.removeItem.trim();
    if (isPlayerActor && Array.isArray(state.inventory)) {
      state.inventory = state.inventory.filter((it) => it && it.name !== rmName && it.id !== rmName);
      syncPlayerLegacyAliases(state);
    } else if (Array.isArray(actor.items)) {
      actor.items = actor.items.filter((item) => item !== rmName);
    }
  }

  const parts = [];
  if (before.hp !== actor.hp) parts.push(`生命 ${before.hp ?? '—'}→${actor.hp}`);
  if (before.qi !== actor.qi) parts.push(`精力 ${before.qi ?? '—'}→${actor.qi}`);
  if (args.addItem) parts.push(`获得 ${args.addItem}`);
  if (args.removeItem) parts.push(`移除 ${args.removeItem}`);
  if (args.conditions !== undefined) parts.push(`状态 ${JSON.stringify(actor.conditions || [])}`);
  if (args.status !== undefined) parts.push(`处境 ${actor.status}`);

  // 世界观生死与复活法则校验
  if (args.revive === true || args.recall === true) {
    const revRes = reviveOrRecallCharacter(state, actor.id || actor.name, {
      payHubCost: args.payHubCost === true,
      mutationTrait: args.mutationTrait,
      allowRedeemHostile: args.allowRedeemHostile === true,
    });
    parts.push(revRes.summary);
  } else if (typeof args.lifeStatus === 'string' && args.lifeStatus.trim()) {
    const lifeRes = transitionActorLifeStatus(state, actor.id || actor.name, args.lifeStatus.trim(), {
      payHubCost: args.payHubCost === true,
      mutationTrait: args.mutationTrait,
      reason: args.status,
    });
    parts.push(lifeRes.summary);
  } else {
    ensurePartyDossiers(state);
  }

  // 同伴感情线、信赖度、阶段与「记住的瞬间」更新
  const hasRelPatch = !isPlayerActor && (
    args.affinity !== undefined
    || args.affinityDelta !== undefined
    || args.trust !== undefined
    || args.trustDelta !== undefined
    || args.romanceStage !== undefined
    || args.addMemory !== undefined
  );
  if (hasRelPatch) {
    const relRes = updateCompanionRelationship(state, actor.id || actor.name, args);
    parts.push(relRes.summary);
  }

  return {
    actor: actor.name,
    message: parts.length ? parts.join('；') : '已更新角色卡。',
  };
}

function applyInlineRewardsAndBoss(state, args, notes = []) {
  if (Number.isFinite(Number(args.goldDelta)) && Number(args.goldDelta) !== 0) {
    const tx = adjustCurrency(state, Number(args.goldDelta), {
      reason: args.rewardReason || args.title || '剧情结算',
      allowNegative: true,
    });
    notes.push(`${state.economy.currencyName} ${tx.delta >= 0 ? `+${tx.delta}` : tx.delta}（当前 ${tx.balance}）`);
  }
  if (Number.isFinite(Number(args.tokenDelta)) && Number(args.tokenDelta) !== 0) {
    const tx = adjustCurrency(state, 0, {
      tokenDelta: Number(args.tokenDelta),
      reason: args.rewardReason || args.title || '徽章结算',
      allowNegative: true,
    });
    notes.push(`${state.economy.tokenName} ${tx.tokenDelta >= 0 ? `+${tx.tokenDelta}` : tx.tokenDelta}（当前 ${tx.tokens}）`);
  }
  if (Number(args.xpDelta) > 0 || Number(args.skillPointsDelta) > 0 || Number(args.statPointsDelta) > 0) {
    const prog = grantProgression(state, {
      xp: Number(args.xpDelta) || 0,
      skillPoints: Number(args.skillPointsDelta) || 0,
      statPoints: Number(args.statPointsDelta) || 0,
      reason: args.rewardReason || '剧情成长奖励',
    });
    notes.push(prog.summary);
  }
  if (typeof args.grantItem === 'string' && args.grantItem.trim()) {
    const granted = grantInventoryItem(state, {
      tplId: args.grantItem.trim(),
      name: args.grantItem.trim(),
      category: args.itemCategory || 'consumable',
      rarity: args.itemRarity || 'rare',
      price: Number(args.itemPrice) || 45,
      rollBonus: Number(args.itemRollBonus) || 0,
      effectText: args.itemEffectText || '剧情赐予物品',
      consumable: (args.itemCategory || 'consumable') !== 'equipment',
    }, Number(args.grantQty) || 1);
    notes.push(`获得物品「${granted.name}」`);
  } else if (args.grantItem && typeof args.grantItem === 'object') {
    const granted = grantInventoryItem(state, args.grantItem, Number(args.grantQty) || 1);
    notes.push(`获得物品「${granted.name}」`);
  }
  if (typeof args.drawDeck === 'string' && args.drawDeck.trim()) {
    const drawn = drawCard(state, args.drawDeck.trim(), Number(args.drawCount) || 1);
    notes.push(`抽取${drawn.deckLabel}：${drawn.drawn.map((c) => c.name || c.label).join('、')}`);
  }
  if (args.doomDelta !== undefined || args.bossPhase !== undefined || args.bossWeakness !== undefined || args.bossName !== undefined) {
    const bossRes = advanceBossClock(state, {
      delta: Number(args.doomDelta) || 0,
      currentPhase: args.bossPhase,
      weakness: args.bossWeakness,
      name: args.bossName,
      title: args.bossTitle,
    });
    notes.push(`大Boss「${bossRes.boss.name}」阶段 ${bossRes.boss.currentPhase}/${bossRes.boss.phases}（倒计时 ${bossRes.boss.doomClock.value}/${bossRes.boss.doomClock.max}）`);
  }
  return notes;
}

export function applyUpdate(statePath, args = {}) {
  if (!args || typeof args !== 'object' || Array.isArray(args)) throw new Error('参数必须是一个对象。');
  const action = args.action;
  if (typeof action !== 'string') throw new Error('缺少 action。');
  const state = readState(statePath);
  hydrateCampaignState(state);

  let message = '';
  let extra = {};

  if (action === 'log') {
    const text = requireString(args, 'text');
    if (!Array.isArray(state.log)) state.log = [];
    const seq = getMaxSeq(state.log) + 1;
    const entry = {
      seq,
      kind: typeof args.kind === 'string' && args.kind.trim() ? args.kind.trim() : 'note',
      title: typeof args.title === 'string' ? args.title.trim() : '',
      text,
      time: nowIso(),
    };
    state.log.push(entry);
    message = `已记入战报 #${seq}。`;
    extra = { logSeq: seq };
  } else if (action === 'scene') {
    if (state.scene && (state.scene.title || (Array.isArray(state.scene.choices) && state.scene.choices.length > 0))) {
      pushSceneSnapshot(statePath, state, 'before-scene');
    }
    const prevAct = state.scene && state.scene.act ? state.scene.act : '';
    const scene = state.scene && typeof state.scene === 'object' ? state.scene : {};
    if (args.id !== undefined) scene.id = String(args.id);
    if (args.act !== undefined) scene.act = String(args.act);
    if (args.title !== undefined) scene.title = String(args.title);
    if (args.summary !== undefined) scene.summary = String(args.summary);
    if (args.goal !== undefined) scene.goal = String(args.goal);
    if (args.state !== undefined) scene.state = String(args.state);
    if (Array.isArray(args.choices)) scene.choices = args.choices.map(String);
    else scene.choices = [];
    if (args.selectionMode !== undefined) {
      const mode = String(args.selectionMode);
      if (mode !== 'single' && mode !== 'multiple') {
        throw new Error('selectionMode 只能是 single（单选）或 multiple（多选）。');
      }
      scene.selectionMode = mode;
    } else if (scene.selectionMode !== 'multiple' && scene.selectionMode !== 'single') {
      scene.selectionMode = 'single';
    }
    if (scene.choices.length > 7) {
      throw new Error('choices 最多 7 个选项。');
    }
    if (scene.choices.length > 0) {
      if (typeof args.context !== 'string' || !args.context.trim()) {
        throw new Error('action=scene 传了非空 choices 时，必须同时传 context——这组选项对应的完整上下文。');
      }
      if (
        !Array.isArray(args.choiceContexts)
        || args.choiceContexts.length !== scene.choices.length
        || args.choiceContexts.some((entry) => typeof entry !== 'string' || !entry.trim())
      ) {
        throw new Error('action=scene 传了非空 choices 时，必须同时传等长的 choiceContexts，逐项说明这个选项的依据。');
      }
    }
    if (typeof args.context === 'string') scene.context = args.context;
    if (Array.isArray(args.choiceContexts)) {
      if (args.choiceContexts.length !== scene.choices.length) {
        throw new Error('choiceContexts 的长度必须与 choices 相同。');
      }
      scene.choiceContexts = args.choiceContexts.map(String);
    } else {
      scene.choiceContexts = [];
    }
    if (Array.isArray(args.partyBeats)) {
      scene.partyBeats = normalizePartyBeats(args.partyBeats, state);
    } else if (!args.keepPartyBeats) {
      scene.partyBeats = [];
    }
    const wmForScene = getWorldMapSync();
    if (Array.isArray(args.offscreenNarratives)) {
      if (wmForScene && typeof wmForScene.normalizeOffscreenNarratives === 'function') {
        scene.offscreenNarratives = wmForScene.normalizeOffscreenNarratives(args.offscreenNarratives, state);
      } else {
        scene.offscreenNarratives = args.offscreenNarratives
          .filter((item) => item && typeof item === 'object' && (item.narration || item.text))
          .map((item) => ({
            locationId: String(item.locationId || ''),
            locationName: String(item.locationName || '另一处地点'),
            actorIds: Array.isArray(item.actorIds) ? item.actorIds.map(String) : [],
            actorNames: Array.isArray(item.actorNames) ? item.actorNames.map(String) : [],
            activityTag: String(item.activityTag || '平行动态'),
            narration: String(item.narration || item.text || '').trim(),
            ...(item.clueOrImpact ? { clueOrImpact: String(item.clueOrImpact) } : {}),
          }));
      }
    } else if (wmForScene && typeof wmForScene.simulateOffscreenCompanions === 'function' && state.worldMap) {
      try {
        const sim = wmForScene.simulateOffscreenCompanions(state);
        if (Array.isArray(sim) && sim.length > 0) {
          scene.offscreenNarratives = sim;
        } else if (!args.keepOffscreenNarratives) {
          scene.offscreenNarratives = [];
        }
      } catch {
        // ignore offscreen simulation error
      }
    } else if (!args.keepOffscreenNarratives) {
      scene.offscreenNarratives = [];
    }

    state.scene = scene;
    if (state.campaign && state.campaign.status === 'draft') {
      state.campaign.status = 'playing';
      state.campaign.statusLabel = '进行中';
    }
    delete state.pendingChoice;

    const actChanged = Boolean(prevAct && scene.act && prevAct !== scene.act);
    const turnInfo = advanceTurnCounters(state, {
      turns: 1,
      replenishFateOnAct: actChanged,
    });
    const evtRes = rollRandomEventIfDue(state);
    const rewardNotes = applyInlineRewardsAndBoss(state, args, []);

    const eventSuffix = evtRes && evtRes.triggered && evtRes.triggeredEvent
      ? `｜⚡触发突发事件：【${evtRes.triggeredEvent.categoryLabel}】《${evtRes.triggeredEvent.title}》`
      : '';
    const rewardSuffix = rewardNotes.length ? `｜${rewardNotes.join('；')}` : '';

    message = `当前场景已更新：${scene.title || scene.id || '未命名场景'}${scene.choices && scene.choices.length ? `（${scene.choices.length} 个选项${scene.selectionMode === 'multiple' ? '，可多选' : '，单选'}）` : ''}${eventSuffix}${rewardSuffix}。`;
    extra = {
      sceneId: scene.id || null,
      turn: turnInfo.turn,
      ...(evtRes && evtRes.triggeredEvent ? { triggeredEvent: evtRes.triggeredEvent } : {}),
    };
  } else if (action === 'character') {
    const result = applyCharacter(state, args);
    const rewardNotes = applyInlineRewardsAndBoss(state, args, []);
    message = `已更新 ${result.actor}：${result.message}${rewardNotes.length ? `（${rewardNotes.join('；')}）` : ''}`;
  } else if (action === 'clue') {
    const title = requireString(args, 'title');
    const detail = requireString(args, 'detail');
    if (!Array.isArray(state.clues)) state.clues = [];
    let clue = state.clues.find((c) => c && c.title === title);
    const updated = Boolean(clue);
    if (!clue) {
      const nextNumber = getMaxSeq(state.clues.map((_c, i) => ({ seq: i + 1 }))) + 1;
      clue = { id: `clue-${String(nextNumber).padStart(2, '0')}`, title, detail, status: '线索', foundAt: '' };
      state.clues.push(clue);
    } else {
      clue.detail = detail;
    }
    if (typeof args.status === 'string' && args.status.trim()) clue.status = args.status.trim();
    if (typeof args.foundAt === 'string' && args.foundAt.trim()) clue.foundAt = args.foundAt.trim();
    message = updated ? `线索「${title}」已更新。` : `线索「${title}」已记入线索簿。`;
    extra = { clueId: clue.id, updated };
  } else if (action === 'clock') {
    if (!state.clock || typeof state.clock !== 'object') state.clock = { label: '倒计时', value: 0, max: 4, note: '' };
    const c = state.clock;
    if (typeof args.max === 'number') c.max = Math.max(0, toInt(args.max, 'max'));
    if (typeof args.label === 'string' && args.label.trim()) c.label = args.label.trim();
    if (typeof args.note === 'string') c.note = args.note;
    if (typeof args.value === 'number') c.value = toInt(args.value, 'value');
    else if (typeof args.delta === 'number') c.value = (Number(c.value) || 0) + toInt(args.delta, 'delta');
    if (typeof c.max === 'number' && c.max > 0) c.value = clamp(Number(c.value) || 0, 0, c.max);
    message = `倒计时「${c.label}」= ${c.value}/${c.max}。`;
    extra = { value: c.value, max: c.max };
  } else if (action === 'flag') {
    const key = requireString(args, 'key');
    if (!state.flags || typeof state.flags !== 'object') state.flags = {};
    state.flags[key] = args.value === undefined ? null : args.value;
    message = `已记录旗标 ${key}。`;
  } else if (action === 'reveal') {
    const revealed = revealCharacterSecret(state, args);
    if (!Array.isArray(state.log)) state.log = [];
    const seq = getMaxSeq(state.log) + 1;
    state.log.push({
      seq,
      kind: 'event',
      title: `🔓 身份/心意揭晓 · ${revealed.actor}`,
      text: revealed.banner,
      time: nowIso(),
    });
    message = revealed.banner;
    extra = { revealed };
  } else if (action === 'blueprint') {
    const bp = updateBlueprint(state, args);
    message = `已更新多结局剧本骨架与路线收敛度（已点亮结局 ${bp.unlockedEndings.length}/${bp.endings.length}）。`;
    extra = { unlockedEndings: bp.unlockedEndings };
  } else if (action === 'economy') {
    const notes = [];
    if (args.currencyPreset) {
      const eco = setCurrencyPreset(state, args.currencyPreset);
      notes.push(`货币切换为 ${eco.currencyName}(${eco.currencySymbol})`);
    }
    applyInlineRewardsAndBoss(state, args, notes);
    if (args.refreshShop === true) {
      refreshShop(state, { free: true, tier: args.shopTier });
      notes.push('商店货架已更新');
    }
    message = notes.length ? `已执行经济与成长结算：${notes.join('；')}。` : '经济与成长状态已确认。';
    extra = { balance: state.economy.balance, level: state.progression.level, skillPoints: state.progression.skillPoints };
  } else if (action === 'forge_world') {
    const rawFw = args.worldFramework && typeof args.worldFramework === 'object' ? args.worldFramework : args;
    applyDynamicWorldFramework(state, rawFw);
    if (typeof rawFw.worldTitle === 'string' && rawFw.worldTitle.trim() && state.campaign) {
      if (!state.campaign.title || state.campaign.title === 'AI 自适应创世新团') {
        state.campaign.title = rawFw.worldTitle.trim();
      }
    }
    if (!Array.isArray(state.log)) state.log = [];
    const seq = getMaxSeq(state.log) + 1;
    state.log.push({
      seq,
      kind: 'system',
      title: '✨ 世界观专属系统锻造完成',
      text: `已按世界观动态生成专属属性面板、${state.economy.currencyName}商城货架、专属技能树与 6 大多结局骨架。`,
      time: nowIso(),
    });
    message = `世界观专属框架锻造完成：货币「${state.economy.currencyName}」，商城已上架 ${state.shop.stock.length} 件专属商品，技能树共 ${Object.keys(state.skillTree).length} 项专属技能。`;
    extra = {
      currencyName: state.economy.currencyName,
      shopCount: state.shop.stock.length,
      skillCount: Object.keys(state.skillTree).length,
    };
  } else if (action === 'squad_split') {
    const splitRes = applySquadSplitState(state, args);
    message = splitRes.summary || '分队/阵营拓扑已更新。';
    extra = { squadTopology: splitRes.squadTopology };
  } else if (action === 'deception') {
    const decRes = applyDeceptionState(state, args);
    message = decRes.summary || '角色伪装状态已更新。';
    extra = { deception: decRes };
  } else if (action === 'register_event') {
    const evRes = registerCustomEventState(state, args);
    message = evRes.summary || '自定义事件已登记。';
    extra = { customEvent: evRes.event || evRes };
  } else if (action === 'social_skill') {
    const tw = getTraitsWerewolfSync();
    const sub = String(args.subAction || 'use_skill').trim();
    if (tw && sub === 'assign_roles' && typeof tw.assignSocialRoles === 'function') {
      const assigned = tw.assignSocialRoles(state, args.roleMap || args.roles || 'auto');
      message = '🐺 已完成本局心理博弈/狼人杀身份牌暗中分配。';
      extra = { socialRoles: assigned };
    } else if (tw && sub === 'vote' && typeof tw.castSocialVote === 'function') {
      const voted = tw.castSocialVote(state, args.votes || {});
      message = (voted && voted.summary) || '🗳️ 已完成本轮阵营投票结算。';
      extra = { voteResult: voted };
    } else if (tw && typeof tw.useWerewolfSkill === 'function') {
      const used = tw.useWerewolfSkill(state, {
        actorId: args.actorId || args.actor || 'pc',
        skillId: args.skillId || args.skill,
        targetActorId: args.targetActorId || args.target,
        secondaryTargetId: args.secondaryTargetId,
        elixirMode: args.elixirMode,
      });
      message = (used && (used.narrativePrompt || used.summary || used.verdict)) || '🐺 已发动身份技能。';
      extra = { socialSkillResult: used };
    } else {
      throw new Error('心理博弈/身份技能引擎尚未就绪，请稍后再试。');
    }
  } else if (action === 'map_action') {
    const wm = getWorldMapSync();
    if (!wm) {
      throw new Error('大世界地图引擎（world-map.js）尚未就绪。');
    }
    wm.ensureWorldMap(state);
    const sub = String(args.subAction || 'travel').trim();
    const res = executeWorldMapActionSync(wm, state, sub, args);
    message = res.summary || '世界地图状态已更新。';
    extra = { mapResult: res };
  } else if (action === 'update_perceived') {
    const viewerId = args.viewerId || 'pc';
    const targetActorId = args.targetActorId || args.actor || args.actorId;
    if (args.hpDelta !== undefined || args.qiDelta !== undefined) {
      const adj = adjustPerceivedVital(state, {
        viewerId,
        targetActorId,
        hpDelta: args.hpDelta,
        qiDelta: args.qiDelta,
        note: args.note,
      });
      message = adj.summary || `已更新对「${targetActorId}」的感知状态变化。`;
      extra = { perceived: adj };
    } else {
      const upd = updatePerceivedSheet(state, {
        viewerId,
        targetActorId,
        knownRole: args.knownRole,
        knownBio: args.knownBio,
        attributes: args.attributes,
        hp: args.hp,
        maxHp: args.maxHp,
        qi: args.qi,
        maxQi: args.maxQi,
        items: args.items,
        abilities: args.abilities,
        note: args.note,
        source: args.source || 'dialogue',
      });
      message = upd.summary || `已登记对「${targetActorId}」的对话/观察感知档案。`;
      extra = { perceived: upd };
    }
  } else if (action === 'npc') {
    const sub = String(args.subAction || (args.actionType ? 'interact' : 'upsert')).trim();
    if (sub === 'interact' || args.actionType) {
      const res = interactWithNpc(state, {
        npcId: args.npcId || args.id,
        actorId: args.actorId || 'pc',
        actionType: args.actionType || 'chat',
        offerId: args.offerId,
        offerItem: args.offerItem,
        offerGold: args.offerGold,
        questId: args.questId,
        complete: args.complete === true,
        note: args.note,
      });
      message = res.summary || '已完成 NPC 互动（不强推主线）。';
      extra = { npcResult: res };
    } else {
      const npc = upsertNpc(state, args.npc || args);
      message = `已更新活态世界 NPC「${npc.name || npc.id}」档案。`;
      extra = { npc };
    }
  } else if (action === 'trait_draft') {
    const tw = getTraitsWerewolfSync();
    if (!tw) throw new Error('词条引擎尚未就绪。');
    const sub = String(args.subAction || 'draw').trim();
    const aid = args.actorId || args.actor || 'pc';
    if (sub === 'claim') {
      const claimed = tw.claimTraitDraftChoice(state, aid, args.traitId);
      message = `✨ 角色「${aid}」觉醒并装备了词条【${(claimed.trait && claimed.trait.name) || args.traitId}】！`;
      extra = { claimed };
    } else if (sub === 'reroll') {
      const rerolled = tw.rerollTraitDraft(state, aid, args);
      message = `🎲 已重抽角色「${aid}」的局中词条三选一觉醒卡池（剩余重抽 ${rerolled.rerollsLeft} 次）。`;
      extra = { draft: rerolled };
    } else {
      const draft = tw.drawMidGameTraitChoices(state, aid, {
        count: args.count || 3,
        triggerReason: args.triggerReason || args.reason || '局中里程碑词条觉醒',
        category: args.category,
        allowCursed: args.allowCursed,
        rerollsLeft: args.rerollsLeft !== undefined ? args.rerollsLeft : 1,
      });
      message = `✨ 已为角色「${aid}」生成三选一局中词条觉醒抽卡：${(draft.choices || []).map((c) => c.name).join(' / ')}`;
      extra = { draft };
    }
  } else if (action === 'autopilot') {
    const aid = args.actorId || args.actor;
    if (args.subAction === 'digest') {
      const rec = recordAwayDigestEntry(state, {
        actorId: aid,
        sceneTitle: args.sceneTitle,
        summary: args.summary || args.text || '',
        actorAction: args.actorAction,
        stateDelta: args.stateDelta,
      });
      message = `已为离线角色「${aid}」记录一条离线摘要。`;
      extra = { digest: rec };
    } else {
      const ap = setActorAutopilot(state, aid, {
        enabled: args.enabled !== false,
        style: args.style || 'conservative',
        ownerClientId: args.ownerClientId,
        ownerNickname: args.ownerNickname,
        reason: args.reason,
      });
      message = `角色「${aid}」保守 AI 托管已${ap.enabled ? '开启' : '关闭'}。`;
      extra = { autopilot: ap };
    }
  } else if (action === 'director') {
    if (typeof args.presetId === 'string' && args.presetId.trim()) {
      state.directorConfig = applyDirectorPreset(state.directorConfig, args.presetId.trim());
    }
    if (args.directorConfig && typeof args.directorConfig === 'object') {
      state.directorConfig = normalizeDirectorConfig({
        ...state.directorConfig,
        ...args.directorConfig,
      });
    }
    ensurePartyDossiers(state);
    ensureRichSystems(state);
    message = '导演配置已更新。';
  } else if (action === 'ending') {
    delete state.pendingChoice;
    state.pendingRoll = null;
    state.campaign = state.campaign && typeof state.campaign === 'object' ? state.campaign : {};
    state.campaign.status = 'finished';
    state.campaign.statusLabel = '已完结';
    state.ending = {
      key: typeof args.endingKey === 'string' ? args.endingKey.trim() : 'heroic',
      title: typeof args.title === 'string' ? args.title.trim() : '本话完结',
      text: typeof args.text === 'string' ? args.text.trim() : '',
      time: nowIso(),
    };
    const unlockInfo = unlockEnding(state, args.endingKey || args.endingType || 'heroic', {
      title: state.ending.title,
      epilogue: state.ending.text,
    });
    if (!Array.isArray(state.log)) state.log = [];
    const seq = getMaxSeq(state.log) + 1;
    state.log.push({
      seq,
      kind: 'ending',
      title: state.ending.title,
      text: state.ending.text || '本话完结。',
      time: nowIso(),
    });
    message = `本话已标记为完结，并点亮结局图鉴【${unlockInfo.unlockedKey}】（已收集 ${unlockInfo.unlockedCount}/${unlockInfo.totalEndings}）。`;
    extra = { endingUnlocked: unlockInfo };
  } else {
    throw new Error(`不支持的 action：${action}。可用：log、scene、character、clue、clock、flag、reveal、blueprint、economy、forge_world、squad_split、deception、register_event、social_skill、map_action、update_perceived、npc、trait_draft、autopilot、director、ending。`);
  }

  const next = writeState(statePath, state);
  return { revision: next.revision, message, state: next, ...extra };
}

/**
 * 记录玩家通过对话选项或插件页点选的一次选择，并把 choiceHistory 写进存档。
 */
export function recordChoice(statePath, input = {}) {
  const state = readState(statePath);
  const scene = state.scene || {};
  const choices = Array.isArray(scene.choices) ? scene.choices : [];
  const selectionMode = scene.selectionMode === 'multiple' ? 'multiple' : 'single';

  let rawIndexes = Array.isArray(input.indexes) ? input.indexes.slice() : [];
  if (rawIndexes.length === 0 && input.index !== undefined && input.index !== null) rawIndexes = [input.index];
  const indexes = rawIndexes.map((value) => Number(value));
  if (indexes.some((value) => !Number.isInteger(value) || value < 0 || value >= choices.length)) {
    const invalid = new Error('这个选项已经不在当前场景里了。');
    invalid.code = 'CHOICE_STALE';
    throw invalid;
  }
  if (new Set(indexes).size !== indexes.length) {
    const duplicate = new Error('同一个选项选了两次，请重新选择。');
    duplicate.code = 'CHOICE_DUPLICATE';
    throw duplicate;
  }
  if (input.revision !== undefined && Number(input.revision) !== state.revision) {
    const stale = new Error('选项已经更新，请刷新面板后再选。');
    stale.code = 'CHOICE_STALE';
    throw stale;
  }
  if (selectionMode === 'single' && indexes.length > 1) {
    const singleOnly = new Error('这一拍只能选一个选项。');
    singleOnly.code = 'CHOICE_MODE_SINGLE';
    throw singleOnly;
  }
  if (Array.isArray(input.texts)) {
    const mismatch = input.texts.length !== indexes.length
      || indexes.some((index, position) => input.texts[position] !== choices[index]);
    if (mismatch) {
      const stale = new Error('选项内容已经更新，请刷新面板后再选。');
      stale.code = 'CHOICE_STALE';
      throw stale;
    }
  } else if (typeof input.text === 'string' && indexes.length === 1 && input.text !== choices[indexes[0]]) {
    const stale = new Error('选项内容已经更新，请刷新面板后再选。');
    stale.code = 'CHOICE_STALE';
    throw stale;
  }
  const custom = typeof input.custom === 'string' ? input.custom.trim() : '';
  if (custom.length > 2000) {
    const tooLong = new Error('自定义输入太长了，最多 2000 字。');
    tooLong.code = 'CHOICE_CUSTOM_TOO_LONG';
    throw tooLong;
  }
  if (indexes.length === 0 && !custom) {
    const empty = new Error('请选择一个选项，或者写一句自定义行动。');
    empty.code = 'CHOICE_EMPTY';
    throw empty;
  }
  pushSceneSnapshot(statePath, state, 'before-choice');
  if (!Array.isArray(state.choiceHistory)) state.choiceHistory = [];
  const seq = getMaxSeq(state.choiceHistory) + 1;
  const selected = indexes.map((index) => ({ index: index + 1, text: choices[index] }));
  const selectedText = selected.length === 1
    ? selected[0].text
    : selected.map((item) => `${item.index}. ${item.text}`).join('；');
  const text = selected.length === 0
    ? custom
    : [selectedText, custom ? `自定义：${custom}` : ''].filter(Boolean).join('；');
  const choiceContext = indexes
    .map((index) => Array.isArray(scene.choiceContexts) ? (scene.choiceContexts[index] || '') : '')
    .filter(Boolean)
    .join('；');
  const source = input.source === 'chat' ? 'chat' : (input.source === 'multiplayer' ? 'multiplayer' : 'plugin');
  const entry = {
    id: `choice-${String(seq).padStart(3, '0')}`,
    seq,
    sceneId: scene.id || '',
    act: scene.act || '',
    sceneTitle: scene.title || '',
    index: selected.length === 1 ? selected[0].index : null,
    indexes: selected.map((item) => item.index),
    selected,
    text,
    custom,
    choiceContext,
    context: typeof scene.context === 'string' ? scene.context : '',
    source,
    time: nowIso(),
  };
  state.choiceHistory.push(entry);
  const nextRevision = (Number.isInteger(state.revision) ? state.revision : 0) + 1;
  state.pendingChoice = { ...entry, atRevision: nextRevision };
  const next = writeState(statePath, state);
  return { choice: entry, revision: next.revision, state: next };
}

/* -------------------------------------------------------------------------- */
/* 摘要与 GM 视图                                                               */
/* -------------------------------------------------------------------------- */

function formatActorVitals(actor) {
  const vitals = [];
  if (actor.hp !== undefined && actor.maxHp !== undefined) vitals.push(`生命 ${actor.hp}/${actor.maxHp}`);
  if (actor.qi !== undefined && actor.maxQi !== undefined) vitals.push(`精力 ${actor.qi}/${actor.maxQi}`);
  if (actor.guard !== undefined) vitals.push(`防御 ${actor.guard}`);
  if (actor.resolve !== undefined) vitals.push(`意志 ${actor.resolve}`);
  if (Array.isArray(actor.customStats) && actor.customStats.length) {
    for (const s of actor.customStats) {
      if (s && s.label) {
        vitals.push(s.max !== undefined ? `${s.label} ${s.value}/${s.max}` : `${s.label} ${s.value}`);
      }
    }
  }
  return vitals.join(' · ');
}

function linesForActor(actor) {
  if (!actor) return [];
  const attrs = actor.attributes && typeof actor.attributes === 'object'
    ? Object.entries(actor.attributes).map(([key, value]) => `${key}${value}`).join(' ')
    : '';
  const skills = Array.isArray(actor.skills) && actor.skills.length ? actor.skills.join('、') : '无';
  const conditions = Array.isArray(actor.conditions) && actor.conditions.length ? actor.conditions.join('、') : '正常';
  const abilities = Array.isArray(actor.abilities) ? actor.abilities.map((a) => a.name).filter(Boolean).join('、') : '';
  const vitals = formatActorVitals(actor);
  const headerTags = [actor.role, actor.school, actor.path, actor.realm, actor.lifeStatusLabel || actor.status || '正常'].filter(Boolean).join('｜');
  return [
    `【${actor.name || actor.id}】${headerTags}`,
    vitals ? `  ${vitals}` : '',
    attrs ? `  属性：${attrs}｜熟练：${skills}` : (Array.isArray(actor.skills) && actor.skills.length ? `  特质/技能：${skills}` : ''),
    actor.conditions && actor.conditions.length ? `  状态：${conditions}` : '',
    abilities ? `  能力：${abilities}` : '',
    Array.isArray(actor.pages) && actor.pages.length ? `  特殊卡槽：${actor.pages.join('｜')}` : '',
  ].filter(Boolean);
}

export function buildOverview(rawState) {
  const state = hydrateCampaignState(JSON.parse(JSON.stringify(rawState || {})));
  const campaign = state.campaign || {};
  const scene = state.scene || {};
  const out = [];
  out.push(`《${campaign.title || '未命名跑团'}》${campaign.episode || ''}｜规则：${campaign.edition || '自由规则'}｜修订 ${state.revision ?? 0}｜状态：${campaign.statusLabel || campaign.status || '未设置'}`);
  out.push(`更新时间：${state.updatedAt || '未知'}`);
  if (state.economy && state.progression) {
    const activeSk = listActiveSkills(state).map((s) => `${s.name}Lv.${s.level}(+${s.bonus})`).join('、') || '暂无';
    out.push(`成长与钱包：Lv.${state.progression.level}（XP ${state.progression.xp}/${state.progression.nextLevelXp}，待分配技能点 ${state.progression.skillPoints}）｜${state.economy.balance} ${state.economy.currencyName}(${state.economy.currencySymbol})、${state.economy.tokens} ${state.economy.tokenName}｜专精：${activeSk}`);
  }
  out.push('');
  out.push(`【当前场景】${scene.act ? `${scene.act} · ` : ''}${scene.title || '未命名'}${scene.state ? ` [${scene.state}]` : ''}`);
  if (scene.summary) out.push(scene.summary);
  if (scene.goal) out.push(`目标：${scene.goal}`);
  if (typeof scene.context === 'string' && scene.context.trim()) {
    out.push('【眼下】');
    out.push(scene.context);
  }
  if (Array.isArray(scene.partyBeats) && scene.partyBeats.length) {
    out.push('【本拍同伴动向】');
    for (const beat of scene.partyBeats) {
      out.push(`  · [${beat.name}｜${beat.mood || '在场'}] ${beat.action ? `${beat.action} ` : ''}${beat.line || ''}`);
    }
  }
  if (state.pendingRoll) {
    out.push(`【⏳待玩家亲手掷骰】${state.pendingRoll.actor} · ${state.pendingRoll.label}（${state.pendingRoll.expression} vs DC ${state.pendingRoll.dc}）`);
  }
  if (Array.isArray(scene.choices) && scene.choices.length) {
    out.push(`可选行动${scene.selectionMode === 'multiple' ? '（可多选）' : ''}：`);
    scene.choices.forEach((choice, index) => {
      out.push(`  ${index + 1}. ${choice}`);
      if (Array.isArray(scene.choiceContexts) && scene.choiceContexts[index]) {
        out.push(`     ↳ ${scene.choiceContexts[index]}`);
      }
    });
  }
  if (state.clock) {
    out.push(`倒计时：${state.clock.label || '倒计时'} ${state.clock.value ?? 0}/${state.clock.max ?? 0}${state.clock.note ? `（${state.clock.note}）` : ''}`);
  }
  out.push('');
  if (state.player) out.push(...linesForActor(state.player));
  if (Array.isArray(state.party) && state.party.length) {
    out.push('【队伍】');
    for (const member of state.party) {
      const vitals = formatActorVitals(member);
      const condText = (member.conditions || []).length ? member.conditions.join('、') : (member.lifeStatusLabel || '正常');
      const relText = member.relationship ? `｜羁绊：${member.relationship.stage}(好感${member.relationship.affinity}/信赖${member.relationship.trust}/援护+${member.relationship.assistBonus})` : '';
      out.push(`  · ${member.name}｜${[member.publicRole || member.role, member.path].filter(Boolean).join(' / ') || '同伴'}${vitals ? `｜${vitals}` : ''}｜${condText}${relText}`);
    }
  }
  if (Array.isArray(state.clues) && state.clues.length) {
    out.push(`【线索】${state.clues.length} 条：${state.clues.map((c) => c.title).join(' / ')}`);
  } else {
    out.push('【线索】尚无。');
  }
  if (Array.isArray(state.log) && state.log.length) {
    out.push('【最近战报】');
    for (const entry of state.log.slice(-4)) {
      out.push(`  #${entry.seq} [${entry.kind || 'note'}] ${entry.title ? `${entry.title}：` : ''}${String(entry.text || '').slice(0, 180)}`);
    }
  }
  if (Array.isArray(state.rolls) && state.rolls.length) {
    const last = state.rolls[state.rolls.length - 1];
    out.push(`【最近骰点】${last.detail}${last.dc !== null && last.dc !== undefined ? `｜DC ${last.dc}` : ''}${last.success === true ? '｜成功' : last.success === false ? '｜失败' : ''}`);
  }
  if (Array.isArray(state.choiceHistory) && state.choiceHistory.length) {
    const last = state.choiceHistory[state.choiceHistory.length - 1];
    const srcLabel = last.source === 'multiplayer' ? '联机房间' : (last.source === 'plugin' ? '插件页' : '对话');
    out.push(`【最近选择】#${last.seq} ${last.text}（${srcLabel}）`);
  }
  if (state.pendingChoice) {
    out.push(`【待处理点选】#${state.pendingChoice.seq} ${state.pendingChoice.text}`);
  }
  if (state.flags && Object.keys(state.flags).length) {
    const visibleFlags = { ...state.flags };
    delete visibleFlags.openingPrompt;
    if (Object.keys(visibleFlags).length) out.push(`【旗标】${JSON.stringify(visibleFlags)}`);
  }
  return out.join('\n');
}

export function buildStatus(statePath, args = {}) {
  const rawState = readState(statePath);
  const state = hydrateCampaignState(JSON.parse(JSON.stringify(rawState)));
  const view = typeof args.view === 'string' ? args.view : 'overview';
  const limitRaw = Number.isFinite(args.limit) ? Math.trunc(args.limit) : 20;
  const limit = clamp(limitRaw, 1, 100);
  if (view === 'overview') return buildOverview(state);
  if (view === 'player') return JSON.stringify(state.player ?? null, null, 2);
  if (view === 'party') return JSON.stringify(state.party ?? [], null, 2);
  if (view === 'gm_secrets') {
    return JSON.stringify({
      partyEcology: state.directorConfig.partyEcology,
      resurrectionLaw: state.directorConfig.resurrectionLaw,
      fogOfWar: state.directorConfig.fogOfWar,
      partySecrets: (state.party || []).map((m) => ({
        id: m.id,
        name: m.name,
        publicRole: m.publicRole,
        faction: m.faction,
        factionRevealed: m.factionRevealed,
        lifeStatus: m.lifeStatus,
        relationship: m.relationship,
        hiddenSecrets: m.hiddenSecrets,
      })),
      blueprint: state.blueprint,
    }, null, 2);
  }
  if (view === 'director') return JSON.stringify(state.directorConfig, null, 2);
  if (view === 'economy') {
    return JSON.stringify({
      economy: state.economy,
      shop: state.shop,
      inventory: state.inventory,
      randomizers: {
        activeIdentity: state.randomizers.activeIdentity,
        activeAbilityBoosts: state.randomizers.activeAbilityBoosts,
        pokerHand: state.randomizers.poker.hand,
      },
    }, null, 2);
  }
  if (view === 'skills') {
    return JSON.stringify({
      progression: state.progression,
      skillTree: state.skillTree,
    }, null, 2);
  }
  if (view === 'blueprint') return JSON.stringify(state.blueprint, null, 2);
  if (view === 'clues') return JSON.stringify(state.clues ?? [], null, 2);
  if (view === 'log') return JSON.stringify((state.log || []).slice(-limit), null, 2);
  if (view === 'rolls') return JSON.stringify((state.rolls || []).slice(-limit), null, 2);
  if (view === 'choices') return JSON.stringify(state.choiceHistory ?? [], null, 2);
  if (view === 'full') return JSON.stringify(state, null, 2);
  throw new Error(`view 只能是 overview、player、party、gm_secrets、director、economy、skills、blueprint、clues、log、rolls、choices、full。收到：${view}`);
}

export function executeWorldMapActionSync(wm, state, subAction, args = {}) {
  wm.ensureWorldMap(state);
  const sub = String(subAction || 'travel').trim().toLowerCase().replace(/-/g, '_');
  if (typeof wm.applyWorldMapAction === 'function') {
    return wm.applyWorldMapAction(state, {
      ...args,
      subAction: sub,
      destinationId: args.destinationId || args.locationId,
      locationId: args.locationId || args.destinationId,
      targetActorId: args.targetActorId || args.actorId,
      realmId: args.realmId || (sub === 'travel_realm' ? args.destinationId : undefined),
    });
  }
  if (sub === 'travel') {
    return wm.travelToLocation(state, {
      destinationId: args.destinationId || args.locationId,
      bringExpedition: args.bringExpedition !== false,
    });
  }
  throw new Error(`不支持的地图操作：${subAction}`);
}

export {
  DEFAULT_DIRECTOR_CONFIG,
  DEFAULT_DIRECTOR_PIN,
  DIRECTOR_PRESETS,
  MAX_ROLL_LOG,
  adjustCurrency,
  adjustPerceivedVital,
  advanceBossClock,
  advanceTurnCounters,
  allocateSkillPoint,
  applyDirectorPreset,
  buyShopItem,
  compileDirectorSystemPrompt,
  consumeAwayDigest,
  createPendingRoll,
  discardPoker,
  drawCard,
  drawFortuneStick,
  drawPoker,
  ensureBlueprint,
  ensureNpcBoard,
  ensurePartyDossiers,
  ensurePerceivedLedger,
  ensureRichSystems,
  evaluatePokerHand,
  flipCoin,
  generateConservativeAutopilotAction,
  getEffectiveDeckCatalogs,
  getEffectiveItemCatalog,
  getEffectiveShopDiscount,
  getEffectiveSkillCatalog,
  grantInventoryItem,
  grantProgression,
  interactWithNpc,
  maskStateForPlayer,
  normalizeDirectorConfig,
  playCard,
  recordAwayDigestEntry,
  refreshShop,
  resetDeck,
  resetRunKeepEndings,
  resolveManualRoll,
  revealCharacterSecret,
  reviveOrRecallCharacter,
  rollRandomEventIfDue,
  sellInventoryItem,
  setActorAutopilot,
  setCurrencyPreset,
  setDirectorPin,
  shufflePoker,
  spinCrisisWheel,
  syncWorldFrameworkToSystems,
  toggleEquipItem,
  transitionActorLifeStatus,
  unlockEnding,
  updateBlueprint,
  updateCompanionRelationship,
  updatePerceivedSheet,
  upsertNpc,
  useInventoryItem,
  verifyDirectorPin,
};
