/**
 * TRPG Desk Standalone Mega-Engine (v2.0.0)
 *
 * Pure JS state reducer, campaign catalog manager, 20-preset & AI world-forging
 * adapter, Fog-of-War masker, and local GM tool executor (`trpg_status`, `trpg_roll`, `trpg_update`).
 * Runs 100% offline inside Android WebView AND in Node.js automated test suites.
 */
import { storageDelete, storageGetJson, storageSetJson } from './bridge.js';
import * as DirectorMod from './systems/director-config.js';
import * as EconomyMod from './systems/items-economy-skills.js';
import * as PresetsMod from './systems/world-presets.js';
import * as TraitsMod from './systems/traits-werewolf.js';
import * as WorldMapMod from './systems/world-map.js';

const STORAGE_CATALOG_KEY = 'campaigns_catalog_v2';
const STORAGE_CAMPAIGN_PREFIX = 'campaign_state_';
const STORAGE_SNAPSHOTS_PREFIX = 'campaign_snapshots_';
const MAX_SCENE_SNAPSHOTS = 8;

function nowIso() {
  return new Date().toISOString();
}

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function makeUid(prefix = 'id') {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

/* -------------------------------------------------------------------------- */
/* 1. Default Blueprint (6 Endings), Romance, Fog-of-War & Resurrection Laws   */
/* -------------------------------------------------------------------------- */

export const DEFAULT_SIX_ENDINGS = [
  {
    id: 'true',
    tier: '真结局',
    title: '真结局 · 破局圆满',
    hint: '集齐核心暗线线索并识破幕后真相，在不牺牲同伴的前提下改写终局。',
    convergence: 15,
    unlocked: false,
  },
  {
    id: 'heroic',
    tier: '王道结局',
    title: '王道结局 · 正面凯旋',
    hint: '以正面实力与坚定意志击溃主线危机，达成明面目标。',
    convergence: 25,
    unlocked: false,
  },
  {
    id: 'bittersweet',
    tier: '代价结局',
    title: '代价结局 · 残阳余烬',
    hint: '虽平息了灾厄，却付出了沉重的抉择代价或留下了未解遗憾。',
    convergence: 15,
    unlocked: false,
  },
  {
    id: 'twist',
    tier: '颠覆结局',
    title: '颠覆结局 · 改写棋局',
    hint: '跳出既定阵营框架，与第三方势力合作或接管核心权柄重定规则。',
    convergence: 15,
    unlocked: false,
  },
  {
    id: 'bond',
    tier: '羁绊结局',
    title: '羁绊专属结局 · 与她同行',
    hint: '与核心同伴的心意与信赖升至顶峰，携手走向属于彼此的远方。',
    convergence: 20,
    unlocked: false,
  },
  {
    id: 'doom',
    tier: '坏结局',
    title: '坏结局 · 终局失守',
    hint: '终局倒计时归零或队伍全灭，世界坠入失控深渊。',
    convergence: 10,
    unlocked: false,
  },
];

export const RESURRECTION_LAWS = {
  'realistic-no-resurrection': {
    id: 'realistic-no-resurrection',
    label: '现实硬核法则（真死不可复活 · 失踪可召回）',
    allowDeadRevive: false,
    allowMiaRecall: true,
    allowHubRevive: false,
    storyArmor: false,
  },
  'mystic-revival': {
    id: 'mystic-revival',
    label: '玄幻诡秘法则（奇遇秘仪/高阶圣物可招魂复活）',
    allowDeadRevive: true,
    allowMiaRecall: true,
    allowHubRevive: false,
    storyArmor: false,
  },
  'hub-exchange-revive': {
    id: 'hub-exchange-revive',
    label: '无限流/意识备份法则（中枢商城可消耗货币兑换复活）',
    allowDeadRevive: true,
    allowMiaRecall: true,
    allowHubRevive: true,
    hubReviveCost: 120,
    storyArmor: false,
  },
  'story-armor': {
    id: 'story-armor',
    label: '轻松群像免死保护（归零仅重伤退场/暂离，永不真死）',
    allowDeadRevive: true,
    allowMiaRecall: true,
    allowHubRevive: true,
    storyArmor: true,
  },
};

export const LIFE_STATUS_BADGES = {
  active: { label: '在场', color: 'slate' },
  incapacitated: { label: '重伤濒危', color: 'amber' },
  mia_exited: { label: '失踪暂离 · 可召回', color: 'cyan' },
  turned_hostile: { label: '已敌对', color: 'rose' },
  dead_permanent: { label: '已阵亡 · 永久逝去', color: 'slate' },
  dead_revivable: { label: '已陨落 · 残魂待召', color: 'purple' },
};

function inferResurrectionLawFromGenre(state) {
  const text = JSON.stringify({
    title: state?.campaign?.title || '',
    edition: state?.campaign?.edition || '',
    genre: state?.directorConfig?.worldAndPacing?.worldLore?.genre || '',
  });
  if (/无限|轮回|赛博|星际|空间/.test(text)) return 'hub-exchange-revive';
  if (/养老|恋爱|日常|校园|御兽|喜剧/.test(text)) return 'story-armor';
  if (/修仙|诡异|玄幻|西幻|仙侠|剑/.test(text)) return 'mystic-revival';
  return 'realistic-no-resurrection';
}

export function ensureExtendedDirectorFields(state) {
  const cfg = DirectorMod.normalizeDirectorConfig(state.directorConfig || {});

  const rawRomance = state.directorConfig?.romanceAndParty || cfg.romanceAndParty || {};
  cfg.romanceAndParty = {
    romanceMode: ['free-organic', 'single-lock', 'shuraba-comedy', 'platonic-only'].includes(rawRomance.romanceMode)
      ? rawRomance.romanceMode
      : 'free-organic',
    romanceWeight: Number.isFinite(Number(rawRomance.romanceWeight)) ? clamp(Math.trunc(Number(rawRomance.romanceWeight)), 0, 100) : 55,
    jealousyTension: Number.isFinite(Number(rawRomance.jealousyTension)) ? clamp(Math.trunc(Number(rawRomance.jealousyTension)), 0, 100) : 45,
    partyAutonomy: Number.isFinite(Number(rawRomance.partyAutonomy)) ? clamp(Math.trunc(Number(rawRomance.partyAutonomy)), 0, 100) : 70,
    campEventFreq: Number.isFinite(Number(rawRomance.campEventFreq)) ? clamp(Math.trunc(Number(rawRomance.campEventFreq)), 1, 10) : 2,
  };

  const rawFog = state.directorConfig?.fogOfWar || cfg.fogOfWar || {};
  cfg.fogOfWar = {
    maskHiddenSecrets: rawFog.maskHiddenSecrets !== false,
    maskExactAffinity: rawFog.maskExactAffinity !== false,
    trustGatedSheet: rawFog.trustGatedSheet !== false,
    trustThresholds: {
      stats: Number.isFinite(Number(rawFog.trustThresholds?.stats)) ? Number(rawFog.trustThresholds.stats) : 25,
      items: Number.isFinite(Number(rawFog.trustThresholds?.items)) ? Number(rawFog.trustThresholds.items) : 45,
      abilities: Number.isFinite(Number(rawFog.trustThresholds?.abilities)) ? Number(rawFog.trustThresholds.abilities) : 65,
    },
  };

  const rawEcology = state.directorConfig?.partyEcology || cfg.partyEcology;
  cfg.partyEcology = ['pure-coop', 'fog-recruitment', 'faction-pvp'].includes(rawEcology)
    ? rawEcology
    : 'pure-coop';

  const rawMortality = state.directorConfig?.mortalityAndReturn || cfg.mortalityAndReturn || {};
  const defaultLaw = inferResurrectionLawFromGenre(state);
  const lawKey = RESURRECTION_LAWS[rawMortality.resurrectionLaw]
    ? rawMortality.resurrectionLaw
    : (RESURRECTION_LAWS[state.directorConfig?.resurrectionLaw] ? state.directorConfig.resurrectionLaw : defaultLaw);
  cfg.mortalityAndReturn = {
    resurrectionLaw: lawKey,
    recallChance: Number.isFinite(Number(rawMortality.recallChance))
      ? clamp(Math.trunc(Number(rawMortality.recallChance)), 0, 100)
      : 45,
  };

  // #54 Duration Mode Engine
  const rawDur = state.directorConfig?.duration || cfg.duration || {};
  cfg.duration = {
    mode: ['short-sprint', 'feature-4h', 'multi-day', 'endless-chapters'].includes(rawDur.mode)
      ? rawDur.mode
      : 'feature-4h',
    targetNodes: Number.isFinite(Number(rawDur.targetNodes)) ? clamp(Math.trunc(Number(rawDur.targetNodes)), 2, 10) : 3,
    currentNode: Number.isFinite(Number(rawDur.currentNode)) ? Math.max(1, Math.trunc(Number(rawDur.currentNode))) : 1,
    chapterIndex: Number.isFinite(Number(rawDur.chapterIndex)) ? Math.max(1, Math.trunc(Number(rawDur.chapterIndex))) : 1,
  };

  // #56 Per-Character Personal Shops & Conditional Refresh Rules
  const rawShopRules = state.directorConfig?.shopRules || cfg.shopRules || {};
  cfg.shopRules = {
    perCharacterShops: rawShopRules.perCharacterShops !== false,
    cooldownTurns: Number.isFinite(Number(rawShopRules.cooldownTurns))
      ? clamp(Math.trunc(Number(rawShopRules.cooldownTurns)), 0, 30)
      : 4,
    autoRefreshEveryDays: Number.isFinite(Number(rawShopRules.autoRefreshEveryDays))
      ? clamp(Math.trunc(Number(rawShopRules.autoRefreshEveryDays)), 0, 30)
      : 3,
    refreshOnCardGain: rawShopRules.refreshOnCardGain !== false,
    refreshByItemOrCondition: rawShopRules.refreshByItemOrCondition !== false,
    allowGoldRefreshAfterCooldown: rawShopRules.allowGoldRefreshAfterCooldown !== false,
    conditionTriggers: Array.isArray(rawShopRules.conditionTriggers)
      ? rawShopRules.conditionTriggers
      : ['act_advance', 'boss_phase', 'clue_milestone', 'bond_stage_up'],
  };

  state.directorConfig = cfg;
  if (typeof TraitsMod.normalizeBoardGameModules === 'function') {
    cfg.boardGameModules = TraitsMod.normalizeBoardGameModules(
      state.directorConfig?.boardGameModules || cfg.boardGameModules,
    );
  } else if (!cfg.boardGameModules || typeof cfg.boardGameModules !== 'object') {
    cfg.boardGameModules = {};
  }
  return cfg;
}

export function ensureBlueprintAndDossiers(state) {
  if (typeof DirectorMod.ensureBlueprint === 'function') {
    DirectorMod.ensureBlueprint(state);
  }
  const rawBp = state.blueprint && typeof state.blueprint === 'object' ? state.blueprint : {};
  const unlockedIds = Array.isArray(rawBp.unlockedEndings) ? rawBp.unlockedEndings.map(String) : [];
  const rawEndings = Array.isArray(rawBp.endings) && rawBp.endings.length > 0
    ? rawBp.endings
    : DEFAULT_SIX_ENDINGS;

  state.blueprint = {
    playthrough: Number.isInteger(rawBp.playthrough) && rawBp.playthrough >= 1 ? rawBp.playthrough : 1,
    corePremise: typeof rawBp.corePremise === 'string' && rawBp.corePremise.trim()
      ? rawBp.corePremise.trim()
      : (state.campaign?.tagline || '待揭晓的宏大世界谜局'),
    centralConflict: typeof rawBp.centralConflict === 'string' && rawBp.centralConflict.trim()
      ? rawBp.centralConflict.trim()
      : '多方势力暗流交汇，主角小队需要在迷雾与抉择中找到破局之路。',
    routeBranches: Array.isArray(rawBp.routeBranches) && rawBp.routeBranches.length > 0
      ? rawBp.routeBranches
      : [
          { id: 'frontline', label: '正面破局线', progress: 20, desc: '直面主线冲突与强敌挑战' },
          { id: 'shadow', label: '暗流调查线', progress: 15, desc: '潜行搜集隐秘情报与幕后弱点' },
          { id: 'faction', label: '阵营纵横线', progress: 10, desc: '周旋于多方势力之间借力打力' },
          { id: 'bond', label: '群像羁绊线', progress: 25, desc: '深耕同伴心意与宿命心结' },
        ],
    unlockedEndings: Array.from(new Set(unlockedIds)),
    endings: rawEndings.map((e, idx) => {
      const id =
        (typeof e.id === 'string' && e.id) ||
        (typeof e.key === 'string' && e.key) ||
        `ending-${idx + 1}`;
      const isUnlocked = Boolean(e.unlocked) || unlockedIds.includes(id);
      const displayTitle = e.title || e.label || `结局 ${idx + 1}`;
      return {
        ...e,
        id,
        key: e.key || id,
        tier: e.tier || '结局分支',
        title: displayTitle,
        label: e.label || displayTitle,
        hint: e.hint || '随剧情抉择与线索收集逐步收敛。',
        epilogue: e.epilogue || '',
        convergence: Number.isFinite(Number(e.convergence)) ? clamp(Math.trunc(Number(e.convergence)), 0, 100) : 15,
        unlocked: isUnlocked,
      };
    }),
  };

  if (!Array.isArray(state.party)) state.party = [];
  for (const member of state.party) {
    if (!member || typeof member !== 'object') continue;
    member.lifeStatus = ['active', 'incapacitated', 'mia_exited', 'turned_hostile', 'dead'].includes(member.lifeStatus)
      ? member.lifeStatus
      : 'active';
    member.publicRole = member.publicRole || member.apparentIdentity || member.role || '同行伙伴';
    member.faction = ['ally', 'neutral-recruitable', 'unrecruitable-rival', 'undercover-traitor', 'hostile'].includes(member.faction)
      ? member.faction
      : 'ally';
    if (!Array.isArray(member.hiddenSecrets)) {
      member.hiddenSecrets = [];
    } else {
      member.hiddenSecrets = member.hiddenSecrets.map((sec, idx) => ({
        id: sec.id || `sec-${idx + 1}`,
        category: sec.category || 'identity',
        hint: sec.hint || '言谈间似乎隐瞒着某段过往。',
        truth: sec.truth || '',
        revealed: Boolean(sec.revealed),
        ...(sec.revealedAt ? { revealedAt: sec.revealedAt } : {}),
      }));
    }
    const rel = member.relationship && typeof member.relationship === 'object' ? member.relationship : {};
    const affinity = Number.isFinite(Number(rel.affinity)) ? clamp(Math.trunc(Number(rel.affinity)), -100, 100) : 25;
    const trust = Number.isFinite(Number(rel.trust)) ? clamp(Math.trunc(Number(rel.trust)), 0, 100) : 35;
    member.relationship = {
      affinity,
      trust,
      stage: rel.stage || computeRomanceStage(affinity, trust),
      assistBonus: computeAssistBonus(affinity, trust),
      memories: Array.isArray(rel.memories) ? rel.memories.map(String).slice(-16) : [],
    };
  }

  if (state.player && typeof state.player === 'object') {
    state.player.lifeStatus = state.player.lifeStatus || 'active';
    if (state.worldFramework && Array.isArray(state.worldFramework.attributesSchema)) {
      if (!state.player.attributes || typeof state.player.attributes !== 'object') {
        state.player.attributes = {};
      }
      for (const attr of state.worldFramework.attributesSchema) {
        if (attr && attr.key && state.player.attributes[attr.key] === undefined) {
          state.player.attributes[attr.key] = Number.isFinite(Number(attr.defaultVal)) ? Number(attr.defaultVal) : 10;
        }
      }
    }
    if (state.worldFramework && Array.isArray(state.worldFramework.vitalsSchema)) {
      if (!Array.isArray(state.player.customStats) || state.player.customStats.length === 0) {
        state.player.customStats = state.worldFramework.vitalsSchema.map((v, i) => ({
          label: v.label || v.key || `资源${i + 1}`,
          value: Number.isFinite(Number(v.defaultVal ?? v.max)) ? Number(v.defaultVal ?? v.max) : 10,
          max: Number.isFinite(Number(v.max)) ? Number(v.max) : 10,
          ...(i === 0 || v.hp ? { hp: true } : {}),
        }));
      }
    }
  }

  if (state.scene && typeof state.scene === 'object') {
    if (!Array.isArray(state.scene.partyBeats)) {
      state.scene.partyBeats = [];
    }
  }
}

function computeRomanceStage(affinity, trust) {
  if (affinity >= 80 && trust >= 75) return '心意相通';
  if (affinity >= 58) return '暧昧拉扯';
  if (affinity >= 38 || trust >= 60) return '在意';
  if (affinity >= 18 || trust >= 35) return '熟稔';
  if (affinity < -25) return '戒备疏离';
  return '初识';
}

function computeAssistBonus(affinity, trust) {
  const combined = Math.max(0, affinity) + trust;
  if (combined >= 150) return 3;
  if (combined >= 95) return 2;
  if (combined >= 50) return 1;
  return 0;
}

function describeObservedAttitude(member) {
  const rel = member.relationship || { affinity: 20, trust: 30 };
  const hasUnrevealed = Array.isArray(member.hiddenSecrets) && member.hiddenSecrets.some((s) => !s.revealed);
  let base = '态度：平淡礼貌';
  if (rel.affinity >= 75) base = '态度：目光炽热 · 全心信赖';
  else if (rel.affinity >= 50) base = '态度：格外关切 · 默契升温';
  else if (rel.affinity >= 25) base = '态度：友善亲近';
  else if (rel.affinity < -20) base = '态度：冷淡防备';
  if (hasUnrevealed) {
    return `${base}（似乎藏有心事）`;
  }
  return base;
}

export function getCharacterLifeBadge(actor, state) {
  const status = actor?.lifeStatus || 'active';
  if (status === 'dead') {
    const lawKey = state?.directorConfig?.mortalityAndReturn?.resurrectionLaw || 'realistic-no-resurrection';
    const law = RESURRECTION_LAWS[lawKey] || RESURRECTION_LAWS['realistic-no-resurrection'];
    return law.allowDeadRevive ? LIFE_STATUS_BADGES.dead_revivable : LIFE_STATUS_BADGES.dead_permanent;
  }
  return LIFE_STATUS_BADGES[status] || LIFE_STATUS_BADGES.active;
}

export function hydrateCampaignState(rawState) {
  const state = rawState && typeof rawState === 'object' ? rawState : {};
  if (!state.campaign || typeof state.campaign !== 'object') {
    state.campaign = {
      id: makeUid('run'),
      title: '新冒险跑团',
      episode: '第一幕',
      edition: 'v2.0 标准规则',
      status: 'playing',
      statusLabel: '进行中',
    };
  }
  if (!state.scene || typeof state.scene !== 'object') {
    state.scene = {
      id: 'opening',
      act: '第一幕',
      title: '序幕开启',
      state: '进行中',
      summary: '',
      goal: '',
      context: '',
      partyBeats: [],
      choices: [],
      choiceContexts: [],
      selectionMode: 'single',
    };
  }
  if (!Array.isArray(state.clues)) state.clues = [];
  if (!Array.isArray(state.log)) state.log = [];
  if (!Array.isArray(state.rolls)) state.rolls = [];
  if (!Array.isArray(state.choiceHistory)) state.choiceHistory = [];
  if (!state.flags || typeof state.flags !== 'object') state.flags = {};

  if (
    typeof PresetsMod.upgradeExistingYunjinSave === 'function' &&
    !state.worldFramework &&
    (state.campaign?.id === 'yunjin-wenjian' || /云津问剑/.test(String(state.campaign?.title || '')))
  ) {
    PresetsMod.upgradeExistingYunjinSave(state);
  }

  ensureExtendedDirectorFields(state);
  EconomyMod.ensureRichSystems(state);
  if (state.worldFramework && typeof EconomyMod.syncWorldFrameworkToSystems === 'function') {
    if (!state.flags._worldFrameworkSynced) {
      EconomyMod.syncWorldFrameworkToSystems(state);
      state.flags._worldFrameworkSynced = true;
    }
  } else {
    applyWorldFrameworkCatalogOverrides(state);
  }
  if (typeof DirectorMod.ensurePartyDossiers === 'function') {
    DirectorMod.ensurePartyDossiers(state);
  }
  ensureBlueprintAndDossiers(state);
  ensureStandaloneCharacterShops(state);
  if (typeof DirectorMod.ensurePerceivedLedger === 'function') {
    DirectorMod.ensurePerceivedLedger(state);
  }
  if (typeof DirectorMod.ensureNpcBoard === 'function') {
    DirectorMod.ensureNpcBoard(state);
  }
  if (typeof WorldMapMod.ensureWorldMap === 'function') {
    WorldMapMod.ensureWorldMap(state);
  }
  return state;
}

function applyWorldFrameworkCatalogOverrides(state) {
  const fw = state.worldFramework;
  if (!fw || typeof fw !== 'object') return;
  const ecoPreset = fw.economyPreset || fw;
  if (ecoPreset.currencyName && state.economy) {
    state.economy.currencyName = ecoPreset.currencyName;
  }
  if (ecoPreset.currencySymbol && state.economy) {
    state.economy.currencySymbol = ecoPreset.currencySymbol;
  }
  if (ecoPreset.tokenName && state.economy) {
    state.economy.tokenName = ecoPreset.tokenName;
  }
  const bespokeItems = Array.isArray(ecoPreset.shopItems)
    ? ecoPreset.shopItems
    : (Array.isArray(fw.shopCatalog) ? fw.shopCatalog : []);
  if (bespokeItems.length > 0 && state.shop && !state.flags._bespokeShopSeeded) {
    state.shop.stock = bespokeItems.map((it, idx) => ({
      shopId: it.shopId || `bespoke-shop-${idx + 1}`,
      tplId: it.tplId || it.id || `bespoke-item-${idx + 1}`,
      name: it.name || `世界特产 #${idx + 1}`,
      category: ['consumable', 'equipment', 'skillbook', 'mystery_pack'].includes(it.category)
        ? it.category
        : 'consumable',
      rarity: ['common', 'rare', 'epic', 'legendary', 'cursed'].includes(it.rarity) ? it.rarity : 'rare',
      price: Number.isFinite(Number(it.price)) ? Math.max(5, Math.trunc(Number(it.price))) : 35,
      stock: Number.isFinite(Number(it.stock)) ? Math.max(1, Math.trunc(Number(it.stock))) : 3,
      rollBonus: Number.isFinite(Number(it.rollBonus)) ? Math.trunc(Number(it.rollBonus)) : 0,
      equipSlot: it.equipSlot || (it.category === 'equipment' ? 'accessory' : null),
      targetSkills: Array.isArray(it.targetSkills) ? it.targetSkills : [],
      effectText: it.effectText || it.desc || '世界专属奇物',
      consumable: it.category !== 'equipment',
    }));
    state.flags._bespokeShopSeeded = true;
  }
}

/**
 * Enforces strict v2.3 perspective isolation (`viewMode: "player" | "director"`, `viewerId`).
 * In Play Mode: only viewer's own shop & traits, perceived-only stats/items for others, zero spoiler labels!
 */
export function maskStateForPlayer(state, options = {}) {
  const viewerId = options.viewerId || state?.player?.id || 'pc';
  const viewMode = options.viewMode === 'director' || options.gmView === true ? 'director' : 'player';
  if (typeof DirectorMod.maskStateForPlayer === 'function') {
    return DirectorMod.maskStateForPlayer(state, { viewerId, viewMode });
  }
  const copy = deepClone(state);
  return copy;
}

/* -------------------------------------------------------------------------- */
/* 2. Persistent Standalone Campaign Catalog (Android Native Bridge Storage)   */
/* -------------------------------------------------------------------------- */

export function loadStandaloneCatalog() {
  const raw = storageGetJson(STORAGE_CATALOG_KEY, null);
  if (raw && Array.isArray(raw.campaigns)) {
    return {
      activeCampaignId: typeof raw.activeCampaignId === 'string' ? raw.activeCampaignId : (raw.campaigns[0]?.id || ''),
      campaigns: raw.campaigns,
    };
  }
  return { activeCampaignId: '', campaigns: [] };
}

function saveStandaloneCatalog(catalog) {
  storageSetJson(STORAGE_CATALOG_KEY, catalog);
}

export function listStandaloneCampaigns() {
  return loadStandaloneCatalog().campaigns;
}

export function getStandaloneCampaign(campaignId) {
  const cat = loadStandaloneCatalog();
  const targetId = campaignId || cat.activeCampaignId || (cat.campaigns[0]?.id || '');
  if (!targetId) return null;
  const raw = storageGetJson(`${STORAGE_CAMPAIGN_PREFIX}${targetId}`, null);
  if (!raw) return null;
  return hydrateCampaignState(raw);
}

export function saveStandaloneCampaign(state, options = {}) {
  const hydrated = hydrateCampaignState(state);
  if (!hydrated.campaign.id) {
    hydrated.campaign.id = makeUid('run');
  }
  if (options.bumpRevision !== false) {
    hydrated.revision = (Number.isInteger(hydrated.revision) ? hydrated.revision : 0) + 1;
  }
  hydrated.updatedAt = nowIso();

  const id = hydrated.campaign.id;
  if (!hydrated.syncMeta || typeof hydrated.syncMeta !== 'object') {
    hydrated.syncMeta = { localOfflineDirty: false };
  }
  if (options.markOfflineDirty === true) {
    hydrated.syncMeta.localOfflineDirty = true;
    hydrated.syncMeta.offlineUpdatedAt = hydrated.updatedAt;
  } else if (options.markOfflineDirty === false) {
    hydrated.syncMeta.localOfflineDirty = false;
    hydrated.syncMeta.lastSyncedRevision = hydrated.revision;
  }
  if (options.roomCode) {
    hydrated.syncMeta.roomCode = options.roomCode;
  }
  if (options.serverUrl) {
    hydrated.syncMeta.serverUrl = options.serverUrl;
  }
  storageSetJson(`${STORAGE_CAMPAIGN_PREFIX}${id}`, hydrated);

  const cat = loadStandaloneCatalog();
  const summary = {
    id,
    title: hydrated.campaign.title || id,
    episode: hydrated.campaign.episode || '第一幕',
    edition: hydrated.campaign.edition || 'v2.0',
    status: hydrated.campaign.status || 'playing',
    statusLabel: hydrated.campaign.statusLabel || '进行中',
    protagonist: hydrated.player?.name || '主角',
    revision: hydrated.revision,
    updatedAt: hydrated.updatedAt,
  };
  const existingIdx = cat.campaigns.findIndex((c) => c.id === id);
  if (existingIdx >= 0) {
    cat.campaigns[existingIdx] = summary;
  } else {
    cat.campaigns.unshift(summary);
  }
  if (options.setActive !== false || !cat.activeCampaignId) {
    cat.activeCampaignId = id;
  }
  saveStandaloneCatalog(cat);
  return hydrated;
}

export function setActiveStandaloneCampaign(campaignId) {
  const cat = loadStandaloneCatalog();
  if (cat.campaigns.some((c) => c.id === campaignId)) {
    cat.activeCampaignId = campaignId;
    saveStandaloneCatalog(cat);
    return getStandaloneCampaign(campaignId);
  }
  return null;
}

export function deleteStandaloneCampaign(campaignId) {
  const cat = loadStandaloneCatalog();
  cat.campaigns = cat.campaigns.filter((c) => c.id !== campaignId);
  if (cat.activeCampaignId === campaignId) {
    cat.activeCampaignId = cat.campaigns[0]?.id || '';
  }
  storageDelete(`${STORAGE_CAMPAIGN_PREFIX}${campaignId}`);
  storageDelete(`${STORAGE_SNAPSHOTS_PREFIX}${campaignId}`);
  saveStandaloneCatalog(cat);
  return cat;
}

export function pushSceneSnapshot(state, label = '') {
  const cid = state?.campaign?.id;
  if (!cid) return;
  const key = `${STORAGE_SNAPSHOTS_PREFIX}${cid}`;
  const list = storageGetJson(key, []);
  const snapshots = Array.isArray(list) ? list : [];
  const snapCopy = deepClone(state);
  const top = snapshots[snapshots.length - 1];
  const curSceneId = snapCopy.scene?.id || '';
  const curSceneTitle = snapCopy.scene?.title || '';
  // Deduplicate same scene beat so 1 player turn = 1 clean rollback step
  if (
    top &&
    top.sceneId === curSceneId &&
    top.sceneTitle === curSceneTitle
  ) {
    return;
  }
  snapshots.push({
    savedAt: nowIso(),
    revision: snapCopy.revision || 0,
    sceneId: curSceneId,
    sceneTitle: label || curSceneTitle || '上一拍',
    state: snapCopy,
  });
  while (snapshots.length > MAX_SCENE_SNAPSHOTS) {
    snapshots.shift();
  }
  storageSetJson(key, snapshots);
}

export function getSceneSnapshotCount(campaignId) {
  if (!campaignId) return 0;
  const list = storageGetJson(`${STORAGE_SNAPSHOTS_PREFIX}${campaignId}`, []);
  return Array.isArray(list) ? list.length : 0;
}

export function rollbackStandaloneScene(campaignId) {
  const current = getStandaloneCampaign(campaignId);
  if (!current) {
    throw new Error('当前没有可撤回的活跃跑团存档。');
  }
  const cid = current.campaign.id;
  const key = `${STORAGE_SNAPSHOTS_PREFIX}${cid}`;
  const list = storageGetJson(key, []);
  const snapshots = Array.isArray(list) ? list : [];

  if (snapshots.length > 0) {
    const popped = snapshots.pop();
    storageSetJson(key, snapshots);
    const restored = saveStandaloneCampaign(popped.state, { setActive: true });
    return {
      ok: true,
      mode: 'snapshot',
      restoredSceneTitle: restored.scene?.title || popped.sceneTitle,
      remainingSnapshots: snapshots.length,
      state: restored,
    };
  }

  if (current.pendingRoll || current.pendingChoice || (current.choiceHistory && current.choiceHistory.length > 0)) {
    current.pendingRoll = null;
    delete current.pendingChoice;
    if (Array.isArray(current.choiceHistory) && current.choiceHistory.length > 0) {
      current.choiceHistory.pop();
    }
    const saved = saveStandaloneCampaign(current, { setActive: true });
    return {
      ok: true,
      mode: 'choice-undo',
      restoredSceneTitle: saved.scene?.title || '当前幕',
      remainingSnapshots: 0,
      state: saved,
    };
  }

  throw new Error('当前已在开场起点，没有可撤回的上一幕记录。');
}

export function deleteStandaloneEntry(state, { kind, seq, id, title } = {}) {
  hydrateCampaignState(state);
  let removed = 0;
  if (kind === 'log') {
    const before = state.log.length;
    state.log = state.log.filter((item) => Number(item?.seq) !== Number(seq));
    removed = before - state.log.length;
  } else if (kind === 'choice') {
    const before = state.choiceHistory.length;
    state.choiceHistory = state.choiceHistory.filter(
      (item) => !(id && item?.id === id) && !(seq !== undefined && Number(item?.seq) === Number(seq)),
    );
    removed = before - state.choiceHistory.length;
    if (state.pendingChoice && (state.pendingChoice.id === id || Number(state.pendingChoice.seq) === Number(seq))) {
      delete state.pendingChoice;
    }
  } else if (kind === 'clue') {
    const before = state.clues.length;
    state.clues = state.clues.filter(
      (item) => !(id && item?.id === id) && !(title && item?.title === title),
    );
    removed = before - state.clues.length;
  } else {
    throw new Error(`不支持删除的记录类型：${String(kind)}`);
  }
  return {
    ok: true,
    kind,
    removed,
    state,
  };
}

export function renameStandaloneCampaign(campaignId, patch = {}) {
  const targetId = String(campaignId || '').trim();
  const state = getStandaloneCampaign(targetId);
  if (!state) throw new Error('未找到目标跑团存档。');
  if (!state.campaign || typeof state.campaign !== 'object') {
    state.campaign = { id: targetId };
  }
  if (typeof patch.title === 'string' && patch.title.trim()) {
    state.campaign.title = patch.title.trim().slice(0, 80);
  }
  if (typeof patch.episode === 'string') {
    state.campaign.episode = patch.episode.trim().slice(0, 80);
  }
  if (typeof patch.edition === 'string') {
    state.campaign.edition = patch.edition.trim().slice(0, 80);
  }
  if (typeof patch.tagline === 'string') {
    state.campaign.tagline = patch.tagline.trim().slice(0, 160);
  }
  state.campaign.id = targetId; // immutable id preserved
  return saveStandaloneCampaign(state, { bumpRevision: true, setActive: false });
}

export function getDefaultPresetId() {
  return PresetsMod.DEFAULT_PRESET_ID || 'yunjin-wenjian';
}

/* -------------------------------------------------------------------------- */
/* 6. Per-Character Personal Shops, Gated Refresh & Duration Scoreboard (#54/#56) */
/* -------------------------------------------------------------------------- */

export const DURATION_MODE_META = {
  'short-sprint': { id: 'short-sprint', label: '⚡ 2～3h 速通竞技短局', shortLabel: '⚡ 速通短局' },
  'feature-4h': { id: 'feature-4h', label: '🎬 3～5h 黄金单话剧场', shortLabel: '🎬 黄金剧场' },
  'multi-day': { id: 'multi-day', label: '🏛 多日长线战役', shortLabel: '🏛 多日长线' },
  'endless-chapters': { id: 'endless-chapters', label: '♾ 无限章节爽玩', shortLabel: '♾ 无限章节' },
};

export function listShopOwners(state) {
  const owners = [];
  const p = state?.player || { id: 'pc', name: '主角', role: '主角' };
  owners.push({
    actorId: p.id || 'pc',
    name: p.name || '主角',
    shopLabel: `${p.name || '主角'}的专属货架`,
    role: p.role || '主角',
    isPc: true,
  });
  for (const m of state?.party || []) {
    if (!m || !m.id) continue;
    owners.push({
      actorId: m.id,
      name: m.name || m.id,
      shopLabel: `${m.name || m.id}的专属铺`,
      role: m.publicRole || m.role || '同伴',
      isPc: false,
    });
  }
  return owners;
}

export function ensureStandaloneCharacterShops(state) {
  if (typeof EconomyMod.ensureCharacterShops === 'function') {
    return EconomyMod.ensureCharacterShops(state);
  }
  if (!Number.isInteger(state.worldDay) || state.worldDay < 1) {
    state.worldDay = 1;
  }
  if (!state.characterShops || typeof state.characterShops !== 'object') {
    state.characterShops = {};
  }
  const baseStock = Array.isArray(state.shop?.stock) ? state.shop.stock : [];
  const owners = listShopOwners(state);
  for (let idx = 0; idx < owners.length; idx += 1) {
    const owner = owners[idx];
    const existing = state.characterShops[owner.actorId];
    if (existing && Array.isArray(existing.stock) && existing.stock.length > 0) {
      existing.ownerName = owner.name;
      existing.shopLabel = existing.shopLabel || owner.shopLabel;
      existing.turnsSinceRefresh = Number.isFinite(Number(existing.turnsSinceRefresh)) ? existing.turnsSinceRefresh : 4;
      existing.cardRefreshCharges = Number.isFinite(Number(existing.cardRefreshCharges)) ? existing.cardRefreshCharges : 0;
      existing.conditionRefreshCharges = Number.isFinite(Number(existing.conditionRefreshCharges)) ? existing.conditionRefreshCharges : 0;
      continue;
    }
    const rotated = baseStock.map((it, i) => ({
      ...deepClone(it),
      shopId: `${owner.actorId}-shop-${i + 1}`,
    }));
    if (idx > 0 && rotated.length > 2) {
      const shift = idx % rotated.length;
      rotated.push(...rotated.splice(0, shift));
    }
    state.characterShops[owner.actorId] = {
      actorId: owner.actorId,
      ownerName: owner.name,
      shopLabel: owner.shopLabel,
      tier: state.shop?.tier || 1,
      refreshCost: state.shop?.refreshCost || 15,
      turnsSinceRefresh: state.directorConfig?.shopRules?.cooldownTurns ?? 4,
      lastRefreshedDay: state.worldDay,
      cardRefreshCharges: 0,
      conditionRefreshCharges: 0,
      stock: rotated,
    };
  }
  return state.characterShops;
}

export function getCharacterShopEligibility(state, actorId = 'pc') {
  hydrateCampaignState(state);
  if (typeof EconomyMod.checkShopRefreshEligibility === 'function') {
    return EconomyMod.checkShopRefreshEligibility(state, actorId);
  }
  const rules = state.directorConfig?.shopRules || {};
  const shop = state.characterShops?.[actorId] || state.characterShops?.pc || state.shop || {};
  const turnsSince = Number(shop.turnsSinceRefresh ?? rules.cooldownTurns ?? 4);
  const cooldown = Number(rules.cooldownTurns ?? 4);
  const turnsRemaining = Math.max(0, cooldown - turnsSince);
  const cardCharges = Number(shop.cardRefreshCharges || 0);
  const condCharges = Number(shop.conditionRefreshCharges || 0);
  const voucherItem = (state.inventory || []).find((it) => /刷新令|引路券|refresh/i.test(`${it.tplId || ''} ${it.name || ''}`) && it.qty > 0);
  const canGoldRefresh = Boolean(rules.allowGoldRefreshAfterCooldown !== false && turnsRemaining === 0);

  return {
    actorId,
    turnsSinceRefresh: turnsSince,
    cooldownTurns: cooldown,
    turnsRemaining,
    canGoldRefresh,
    cardRefreshCharges: cardCharges,
    conditionRefreshCharges: condCharges,
    hasVoucherItem: Boolean(voucherItem),
    voucherItemId: voucherItem?.id || null,
    canRefreshAny: canGoldRefresh || cardCharges > 0 || condCharges > 0 || Boolean(voucherItem),
  };
}

export function refreshCharacterPersonalShop(state, { actorId = 'pc', trigger = 'cooldown-gold' } = {}) {
  hydrateCampaignState(state);
  if (typeof EconomyMod.refreshShop === 'function' && EconomyMod.ensureCharacterShops) {
    return EconomyMod.refreshShop(state, { actorId, trigger });
  }
  const elig = getCharacterShopEligibility(state, actorId);
  const cShop = state.characterShops?.[actorId];

  if (trigger === 'card-charge') {
    if (elig.cardRefreshCharges <= 0) throw new Error('当前角色没有可用的「得卡共鸣刷新」次数（抽卡或开卡包即可获得）！');
    cShop.cardRefreshCharges -= 1;
  } else if (trigger === 'voucher-item') {
    if (elig.conditionRefreshCharges > 0) {
      cShop.conditionRefreshCharges -= 1;
    } else if (elig.voucherItemId) {
      const invIt = state.inventory.find((x) => x.id === elig.voucherItemId);
      if (invIt) {
        invIt.qty -= 1;
        state.inventory = state.inventory.filter((x) => x.qty > 0);
      }
    } else {
      throw new Error('背包中没有「行商刷新令 / 黑市引路券」或条件刷新次数！');
    }
  } else if (trigger !== 'admin-force' && trigger !== 'day-cycle') {
    if (state.directorConfig?.shopRules?.allowGoldRefreshAfterCooldown === false) {
      throw new Error('当前世界开启了严格补货规则：禁止金币强刷，请通过推进天数、抽卡共鸣或使用行商刷新令补货！');
    }
    if (elig.turnsRemaining > 0) {
      throw new Error(`常规补货冷却中：还需推进 ${elig.turnsRemaining} 回合后才可常规刷新！`);
    }
  }

  // Refresh underlying stock and copy into character's personal shop
  EconomyMod.refreshShop(state, trigger === 'cooldown-gold' ? {} : { free: true });
  if (cShop) {
    cShop.stock = (state.shop?.stock || []).map((it, i) => ({
      ...deepClone(it),
      shopId: `${actorId}-shop-${Date.now().toString(36)}-${i}`,
    }));
    cShop.turnsSinceRefresh = 0;
    cShop.lastRefreshedDay = state.worldDay || 1;
  }
  return cShop || state.shop;
}

export function buyFromCharacterPersonalShop(state, itemId, actorId = 'pc') {
  hydrateCampaignState(state);
  if (typeof EconomyMod.buyShopItem === 'function' && EconomyMod.ensureCharacterShops) {
    return EconomyMod.buyShopItem(state, itemId, { actorId });
  }
  const cShop = state.characterShops?.[actorId];
  if (cShop && Array.isArray(cShop.stock)) {
    const prevStock = state.shop.stock;
    state.shop.stock = cShop.stock;
    try {
      const res = EconomyMod.buyShopItem(state, itemId);
      cShop.stock = state.shop.stock;
      if (state.directorConfig?.shopRules?.refreshOnCardGain && res?.openedCards?.length > 0) {
        cShop.cardRefreshCharges = (Number(cShop.cardRefreshCharges) || 0) + 1;
      }
      return res;
    } finally {
      state.shop.stock = prevStock;
    }
  }
  return EconomyMod.buyShopItem(state, itemId);
}

export function grantCardRefreshChargeOnDraw(state, actorId = 'pc') {
  ensureStandaloneCharacterShops(state);
  if (state.directorConfig?.shopRules?.refreshOnCardGain !== false) {
    const cShop = state.characterShops?.[actorId] || state.characterShops?.pc;
    if (cShop) {
      cShop.cardRefreshCharges = (Number(cShop.cardRefreshCharges) || 0) + 1;
    }
  }
}

export function calculateStandaloneScoreboard(state, roomMembers = []) {
  hydrateCampaignState(state);
  if (typeof DirectorMod.calculateRunScoreboard === 'function') {
    return DirectorMod.calculateRunScoreboard(state, roomMembers);
  }
  const eco = state.economy || {};
  const prog = state.progression || {};
  const activeSkills = Object.values(state.skillTree || {}).reduce((acc, s) => acc + (Number(s?.level) || 0), 0);
  const clueCount = (state.clues || []).length;
  const invCount = (state.inventory || []).reduce((acc, i) => acc + (Number(i?.qty) || 0), 0);
  const dur = state.directorConfig?.duration || {};

  const candidates = [];
  if (state.player) {
    candidates.push({
      actor: state.player,
      playerNickname: roomMembers.find((m) => m.claimedActorId === 'pc')?.nickname || '主角玩家',
      isLead: true,
    });
  }
  for (const ally of state.party || []) {
    const claimedBy = roomMembers.find((m) => m.claimedActorId === ally.id || m.claimedActorName === ally.name);
    candidates.push({
      actor: ally,
      playerNickname: claimedBy ? claimedBy.nickname : '同行伙伴',
      isLead: false,
    });
  }

  const scored = candidates.map((entry, idx) => {
    const a = entry.actor;
    const alive = a.lifeStatus !== 'dead';
    const hpRatio = typeof a.maxHp === 'number' && a.maxHp > 0 ? clamp((Number(a.hp) || 0) / a.maxHp, 0, 1) : 1;
    const goldScore = entry.isLead ? Math.round((Number(eco.balance) || 0) * 1.6) : Math.round((Number(eco.balance) || 0) * 1.1 + (a.relationship?.affinity || 20) * 2);
    const hpScore = (alive ? 180 : 30) + Math.round(hpRatio * 140);
    const levelSkillScore = entry.isLead
      ? (Number(prog.level) || 1) * 110 + activeSkills * 45
      : 100 + (a.relationship?.trust || 30) * 3;
    const lootClueScore = clueCount * 40 + invCount * 22;
    const stageBonus = (Number(dur.currentNode) || 1) * 90 + (state.ending ? 220 : 0);
    const totalScore = goldScore + hpScore + levelSkillScore + lootClueScore + stageBonus - idx * 5;
    const grade = totalScore >= 1100 ? 'SSS' : totalScore >= 900 ? 'SS' : totalScore >= 720 ? 'S' : totalScore >= 560 ? 'A' : totalScore >= 400 ? 'B' : 'C';

    return {
      name: a.name || '冒险者',
      playerNickname: entry.playerNickname,
      totalScore,
      grade,
      titleBadge: grade === 'SSS' || grade === 'SS' ? '天命破局魁首' : '稳健通关先锋',
      breakdown: { goldScore, hpScore, levelSkillScore, lootClueScore, stageBonus },
    };
  });

  scored.sort((x, y) => y.totalScore - x.totalScore);
  const medals = ['🥇', '🥈', '🥉'];
  const rankings = scored.map((r, i) => ({
    rank: i + 1,
    medal: medals[i] || `#${i + 1}`,
    ...r,
  }));

  return {
    mode: dur.mode || 'short-sprint',
    campaignTitle: state.campaign?.title || '跑团',
    rankings,
  };
}

export function advanceStandaloneStageOrChapter(state) {
  if (state?.directorConfig?.duration?.mode) {
    state.directorConfig.durationMode = state.directorConfig.duration.mode;
  }
  hydrateCampaignState(state);
  if (typeof DirectorMod.advanceStageOrChapter === 'function') {
    const res = DirectorMod.advanceStageOrChapter(state);
    return {
      ...res,
      finishedSprint: Boolean(res?.sprintCompleted || res?.completed || res?.finishedSprint),
    };
  }
  const dur = state.directorConfig.duration;
  state.worldDay = (Number(state.worldDay) || 1) + 1;
  for (const cShop of Object.values(state.characterShops || {})) {
    cShop.turnsSinceRefresh = (Number(cShop.turnsSinceRefresh) || 0) + 2;
  }

  if (dur.mode === 'short-sprint') {
    if (dur.currentNode >= dur.targetNodes) {
      const board = calculateStandaloneScoreboard(state);
      state.campaign.status = 'finished';
      state.campaign.statusLabel = '速通完赛结算';
      return { finishedSprint: true, scoreboard: board, summary: `⚡ 已完成全部 ${dur.targetNodes} 个速通关卡，生成完赛综合排行榜！` };
    }
    dur.currentNode += 1;
    EconomyMod.adjustCurrency(state, 50, { reason: `速通第 ${dur.currentNode - 1} 节点过关奖励` });
    EconomyMod.grantProgression(state, { xp: 60, skillPoints: 1 });
    return { finishedSprint: false, summary: `⚡ 已推进至速通关卡节点 ${dur.currentNode}/${dur.targetNodes}（奖励 +50 货币、+1 技能点）！` };
  }

  dur.chapterIndex = (Number(dur.chapterIndex) || 1) + 1;
  state.ending = null;
  state.campaign.status = 'playing';
  state.campaign.episode = `第 ${dur.chapterIndex} 章`;
  state.campaign.statusLabel = `第 ${dur.chapterIndex} 章进行中`;
  EconomyMod.adjustCurrency(state, 80, { reason: `第 ${dur.chapterIndex - 1} 章完结犒赏` });
  EconomyMod.grantProgression(state, { xp: 100, skillPoints: 2 });
  for (const actorId of Object.keys(state.characterShops || {})) {
    refreshCharacterPersonalShop(state, { actorId, trigger: 'day-cycle' });
  }
  return {
    finishedSprint: false,
    summary: `♾ 已开启第 ${dur.chapterIndex} 章（发放章节奖励 +80 货币、+2 技能点，全角色专属商店已换季补货）！`,
  };
}

export function verifyCompanionSheetInApp(state, { actorId, aspect = 'items', skillId = '', cardId = '' } = {}, rng = undefined) {
  hydrateCampaignState(state);
  if (typeof DirectorMod.verifyCompanionSheet === 'function') {
    return DirectorMod.verifyCompanionSheet(state, { actorId, aspect, skillId, cardId }, rng);
  }
  const target = (state.party || []).find((m) => m.id === actorId || m.name === actorId);
  if (!target) throw new Error('未找到目标同伴。');

  const dc = Number(target.deception?.deceptionDc) || 13;
  const skillBonus = skillId && state.skillTree?.[skillId] ? Number(state.skillTree[skillId].level || 0) : 1;
  const rVal = typeof rng === 'function' ? Math.floor(rng() * 20) + 1 : Math.floor(Math.random() * 20) + 1;
  const total = rVal + skillBonus;
  const roll = { natural: rVal, skillBonus, total, dc, success: rVal === 20 || (rVal !== 1 && total >= dc) };

  if (!roll.success) {
    if (rVal === 1 && target.relationship) {
      target.relationship.trust = Math.max(0, (Number(target.relationship.trust) || 30) - 4);
    }
    return {
      ok: true,
      roll,
      verdict: 'inconclusive',
      findings: [],
      message: `查验检定 ${rVal} + ${skillBonus} = ${total} vs DC ${dc}：对方神色滴水不漏，未能确认真伪。`,
    };
  }

  const dec = target.deception;
  const hasDeceptionOnAspect =
    Boolean(dec && dec.active) &&
    ((aspect === 'items' && ((dec.hiddenItems?.length || 0) > 0 || (dec.plantedFakeItems?.length || 0) > 0)) ||
      (aspect === 'stats' && Boolean(dec.fakeAttributes)) ||
      (aspect === 'allegiance' && ['undercover-traitor', 'hostile', 'unrecruitable-rival'].includes(target.faction)));

  if (hasDeceptionOnAspect) {
    if (!dec.exposedAspects) dec.exposedAspects = {};
    dec.exposedAspects[aspect] = true;
    const findings = [];
    if (aspect === 'items' && dec.hiddenItems?.length) {
      findings.push(`发现对方暗中藏匿的违禁/隐秘物品：${dec.hiddenItems.join('、')}`);
    }
    if (aspect === 'stats') findings.push('对方真实属性战力与表面伪装不符！');
    if (aspect === 'allegiance') {
      target.factionRevealed = true;
      findings.push(`识破对方真实阵营立场：${target.faction}`);
    }
    state.clues.push({
      id: `clue-verify-${Date.now().toString(36)}`,
      title: `💥 验真识破 · ${target.name}`,
      detail: findings.join('；'),
      status: '已核实',
      time: nowIso(),
    });
    return {
      ok: true,
      roll,
      verdict: 'deception_exposed',
      findings,
      message: `💥 识破伪装！（${total} vs DC ${dc}）${findings.join('；')}`,
      promptForGm: `【技能验真识破伪装】主角通过查验（${total} vs DC ${dc}）当场识破了「${target.name}」的隐瞒：${findings.join('；')}。请推进对质与连锁反应！`,
    };
  }

  if (!target.verifiedAspects) target.verifiedAspects = {};
  target.verifiedAspects[aspect] = true;
  return {
    ok: true,
    roll,
    verdict: 'verified_genuine',
    findings: ['对方在此维度上未发现伪造或藏私痕迹。'],
    message: `✅ 已验真（${total} vs DC ${dc}）：未发现伪造或藏私。`,
  };
}

export function importStandaloneCampaignJson(rawJsonOrObj) {
  const parsed = typeof rawJsonOrObj === 'string' ? JSON.parse(rawJsonOrObj) : deepClone(rawJsonOrObj);
  if (!parsed || typeof parsed !== 'object') {
    throw new Error('导入的不是有效跑团存档 JSON 对象');
  }
  const newId = makeUid('import');
  if (!parsed.campaign || typeof parsed.campaign !== 'object') {
    parsed.campaign = { id: newId, title: '导入存档' };
  } else {
    parsed.campaign.id = newId;
  }
  return saveStandaloneCampaign(parsed, { setActive: true });
}

export function mirrorRemoteStateToLocalStandby(remoteState, meta = {}) {
  if (!remoteState || typeof remoteState !== 'object') return null;
  const copy = deepClone(remoteState);
  if (!copy.campaign || typeof copy.campaign !== 'object') {
    copy.campaign = { id: meta.campaignId || makeUid('cloud'), title: '云端同步跑团' };
  } else if (!copy.campaign.id) {
    copy.campaign.id = meta.campaignId || makeUid('cloud');
  }
  return saveStandaloneCampaign(copy, {
    bumpRevision: false,
    setActive: meta.setActive !== false,
    markOfflineDirty: false,
    roomCode: meta.roomCode,
    serverUrl: meta.serverUrl,
  });
}

export function collectLocalCampaignsForHandshake() {
  const cat = loadStandaloneCatalog();
  const payloads = [];
  for (const summary of cat.campaigns) {
    const st = getStandaloneCampaign(summary.id);
    if (!st) continue;
    payloads.push({
      campaignId: st.campaign.id,
      ...(st.syncMeta?.roomCode ? { roomCode: st.syncMeta.roomCode } : {}),
      gmMode: 'server-engine',
      revision: Number.isInteger(st.revision) ? st.revision : 0,
      updatedAt: st.updatedAt || nowIso(),
      localOfflineDirty: Boolean(st.syncMeta?.localOfflineDirty),
      state: st,
    });
  }
  return {
    activeCampaignId: cat.activeCampaignId || (payloads[0]?.campaignId || ''),
    campaigns: payloads,
  };
}

/* -------------------------------------------------------------------------- */
/* 3. 20 Built-in Standard Campaigns & `+` AI Adaptive World Forging           */
/* -------------------------------------------------------------------------- */

const FALLBACK_PRESETS = [
  {
    id: 'infinite-station',
    genreTag: '无限流',
    title: '终焉轮回站',
    subtitle: '主神中枢大跨度副本闯关 · 轮回点商城 · 基因锁技能树',
    resurrectionLaw: 'hub-exchange-revive',
    revealStyle: 'infinite-flow',
  },
  {
    id: 'urban-romance',
    genreTag: '都市恋爱',
    title: '星光合租屋的四重奏',
    subtitle: '1主角+3鲜活女主高互动追梦群像 · 心动/默契双线',
    resurrectionLaw: 'story-armor',
    revealStyle: 'detail-microscope',
  },
];

export function listBuiltInPresets() {
  if (typeof PresetsMod.listPresetSummaries === 'function') {
    const list = PresetsMod.listPresetSummaries();
    if (Array.isArray(list) && list.length > 0) return list;
  }
  if (Array.isArray(PresetsMod.BUILT_IN_CAMPAIGNS) && PresetsMod.BUILT_IN_CAMPAIGNS.length > 0) {
    return PresetsMod.BUILT_IN_CAMPAIGNS.map((p) => ({
      id: p.id,
      genreTag: p.genreTag || p.genre || '标准剧本',
      title: p.title,
      subtitle: p.subtitle || p.tagline || '',
      resurrectionLaw: p.directorOverrides?.mortalityAndReturn?.resurrectionLaw || p.resurrectionLaw || '',
    }));
  }
  return FALLBACK_PRESETS;
}

export function launchPresetCampaign(presetId, userOverrides = {}) {
  let state = null;
  if (typeof PresetsMod.instantiatePresetCampaign === 'function') {
    state = PresetsMod.instantiatePresetCampaign(presetId, userOverrides);
  }
  if (!state || typeof state !== 'object') {
    const fallback = FALLBACK_PRESETS.find((p) => p.id === presetId) || FALLBACK_PRESETS[0];
    state = {
      campaign: {
        id: makeUid('run'),
        title: userOverrides.title || fallback.title,
        episode: '第一幕',
        edition: `${fallback.genreTag} · 标准剧本`,
        status: 'playing',
        statusLabel: '进行中',
        tagline: fallback.subtitle,
      },
      player: {
        id: 'pc',
        name: userOverrides.playerName || '林澈',
        role: userOverrides.playerRole || '破局者',
        hp: 12,
        maxHp: 12,
        qi: 8,
        maxQi: 8,
        status: '正常',
        items: [],
        skills: [],
        conditions: [],
      },
      scene: {
        id: 'act1-opening',
        act: '第一幕',
        title: `${fallback.title} · 序幕`,
        state: '进行中',
        summary: fallback.subtitle,
        goal: '摸清眼下处境并做出第一拍抉择',
        context: `【GM 场面】你睁开双眼，置身于《${fallback.title}》的序幕现场。四周同伴的目光齐齐汇聚过来。`,
        partyBeats: [
          {
            actorId: 'ally-1',
            name: '苏晚',
            mood: '警觉专注',
            action: '压低声音靠近一步，递来一枚微光信标',
            line: '「先别轻举妄动，前面那扇门后的规则还不清楚——你打算怎么试探？」',
          },
        ],
        choices: [
          '接过苏晚的信标，上前探查门扉后的异常动静',
          '先环顾四周搜集环境线索与遗留物资',
          '低声询问在场同伴各自掌握的情报，试探底细',
        ],
        choiceContexts: [
          '主动推进主线，可能触发感知或潜行检定',
          '稳健搜刮线索与补给，风险较低',
          '开启群像互动与迷雾甄别，提升默契或发现疑点',
        ],
        selectionMode: 'single',
      },
      party: [
        {
          id: 'ally-1',
          name: '苏晚',
          role: '战术观察员',
          publicRole: '冷静果断的同行搭档',
          hp: 10,
          maxHp: 10,
          status: '正常',
          hiddenSecrets: [
            {
              id: 'sec-1',
              category: 'motive',
              hint: '她似乎对这里的徽记格外熟悉。',
              truth: '她曾在一周目残卷中见过这处遗迹的毁灭结局。',
              revealed: false,
            },
          ],
          relationship: { affinity: 30, trust: 40, stage: '熟稔', assistBonus: 1, memories: ['序幕时主动递来信标提醒风险'] },
        },
      ],
    };
  }
  if (!state.campaign) state.campaign = {};
  const existingCat = loadStandaloneCatalog();
  const stableIdTaken = existingCat.campaigns.some((c) => c.id === presetId);
  state.campaign.id = (presetId && !stableIdTaken) ? String(presetId) : makeUid('run');
  if (presetId) state.campaign.presetId = String(presetId);
  if (userOverrides.playerName && state.player) {
    state.player.name = String(userOverrides.playerName).trim();
  }
  if (userOverrides.playerRole && state.player) {
    state.player.role = String(userOverrides.playerRole).trim();
  }
  if (userOverrides.durationMode && ['short-sprint', 'feature-4h', 'multi-day', 'endless-chapters'].includes(userOverrides.durationMode)) {
    if (!state.directorConfig) state.directorConfig = {};
    state.directorConfig.durationMode = userOverrides.durationMode;
    state.directorConfig.duration = {
      ...(state.directorConfig.duration || {}),
      mode: userOverrides.durationMode,
    };
  }
  return saveStandaloneCampaign(state, { setActive: true });
}

export function createCustomWorldCampaign(spec = {}) {
  const title = String(spec.title || '自定义新世界').trim() || '自定义新世界';
  const concept = String(spec.concept || spec.premise || '一段充满未知奇遇的原创冒险。').trim();
  const playerName = String(spec.playerName || '主角').trim() || '主角';
  const playerRole = String(spec.playerRole || '冒险者').trim() || '冒险者';

  const state = hydrateCampaignState({
    campaign: {
      id: makeUid('custom'),
      title,
      episode: '第一幕',
      edition: `${spec.genre || 'AI 自适应世界观'} · 动态锻造`,
      status: 'playing',
      statusLabel: '世界锻造中',
      tagline: concept,
      storyDirection: spec.storyDirection || '以主角与鲜活同伴群像为核心，按世界观自适应驱动属性、商城与多结局收敛。',
    },
    player: {
      id: 'pc',
      name: playerName,
      role: playerRole,
      hp: 12,
      maxHp: 12,
      qi: 8,
      maxQi: 8,
      status: '待开场',
      items: [],
      skills: [],
      conditions: [],
    },
    scene: {
      id: 'forging',
      act: '序幕',
      title: '正在由 AI 主持人锻造专属世界…',
      state: '准备中',
      summary: concept,
      goal: '等待 AI GM 生成专属属性面板、商城货架、技能树、同伴档案与第一幕场景',
      context: `世界构想：${concept}\n\n点击下方「⚡ 立即召唤 AI 主持人锻造世界并开场」即可自动生成全套世界观系统！`,
      partyBeats: [],
      choices: [],
      choiceContexts: [],
      selectionMode: 'single',
    },
    log: [
      {
        seq: 1,
        kind: 'opening',
        title: '创建自定义世界草稿',
        text: `已创建《${title}》：${concept}`,
        time: nowIso(),
      },
    ],
  });

  if (spec.resurrectionLaw && RESURRECTION_LAWS[spec.resurrectionLaw]) {
    state.directorConfig.mortalityAndReturn.resurrectionLaw = spec.resurrectionLaw;
  }
  if (spec.revealStyle) {
    state.directorConfig.worldAndPacing.revealStyle = spec.revealStyle;
  }
  if (spec.partyEcology) {
    state.directorConfig.partyEcology = spec.partyEcology;
  }
  if (spec.durationMode && ['short-sprint', 'feature-4h', 'multi-day', 'endless-chapters'].includes(spec.durationMode)) {
    state.directorConfig.durationMode = spec.durationMode;
    state.directorConfig.duration.mode = spec.durationMode;
  }

  return saveStandaloneCampaign(state, { setActive: true });
}

export function buildCustomWorldForgePrompt(spec = {}) {
  if (typeof PresetsMod.buildAiWorldForgePrompt === 'function') {
    const built = PresetsMod.buildAiWorldForgePrompt(spec);
    if (typeof built === 'string' && built.trim()) return built;
  }
  return [
    '【跑团台 · AI 自适应新世界锻造指令】',
    `玩家刚刚发起了自定义原创剧本《${spec.title || '新世界'}》！`,
    `- 核心世界观脑洞与开场引子：${spec.concept || spec.premise || '自由创造极具代入感的世界'}`,
    `- 主角设定：姓名「${spec.playerName || '主角'}」，身份「${spec.playerRole || '待定'}」`,
    `- 期望同伴/群像构想：${spec.companionHint || '请设计 2~3 位性格反差鲜明、各有迷雾秘密底牌与感情潜力的同行伙伴'}`,
    '',
    '请你作为 AI 主持人立即依次调用工具完成世界锻造与第一幕开场：',
    '1. 调用 `trpg_update` (`action="forge_world"`)：一次性锻造贴合该世界观的专属属性维度 (`attributesSchema`)、专属状态条 (`vitalsSchema`)、世界专属货币与 6~8 件特色商城商品 (`economyPreset`)、专属技能分支 (`skillTreePreset`)、6 大结局宏大蓝图 (`blueprint`) 以及 2~3 名带 `hiddenSecrets`（表象 `hint` + 隐藏 `truth`）的同伴 (`startingParty`)！',
    '2. 调用 `trpg_update` (`action="scene"`)：以正式跑团剧场分镜格式（`【GM 场面】` + `【角色名 · 神态动作】「台词」`）写入第一幕开场 `context`、在场同伴本拍自主行动 `partyBeats`，以及 3~5 个立即可玩的 `choices` 与等长 `choiceContexts`！',
    '3. 最后在对话流中输出极具画面感的第一幕开场演出正文。',
  ].join('\n');
}

/* -------------------------------------------------------------------------- */
/* 4. GM Tool Schemas & Local Tool Execution (`trpg_status/roll/update`)       */
/* -------------------------------------------------------------------------- */

export const TRPG_GM_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'trpg_status',
      description: '读取当前跑团持久存档（overview=全景摘要, player=主角卡, party=同队与感情线, clues=线索, blueprint=6结局蓝图, gm_secrets=含未解锁迷雾底牌真相的GM专享视图, full=完整JSON）。',
      parameters: {
        type: 'object',
        properties: {
          view: {
            type: 'string',
            enum: ['overview', 'player', 'party', 'clues', 'log', 'rolls', 'choices', 'blueprint', 'gm_secrets', 'full'],
          },
          limit: { type: 'integer' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'trpg_roll',
      description: '发起检定或掷骰。在默认手动掷骰模式(manual)下，调用本工具会向玩家画面总览发起可视化待定检定(pendingRoll)，请暂停揭晓结果等待玩家亲手点击掷骰！若传 forceAuto:true 则后台直接掷骰。',
      parameters: {
        type: 'object',
        properties: {
          label: { type: 'string', description: '检定名称，如“潜行撬锁检定”“说服苏晚”' },
          expression: { type: 'string', description: '骰式，如 1d20、2d6、1d100' },
          dc: { type: 'integer', description: '目标难度 DC，如 12、15' },
          actor: { type: 'string', description: '执行检定的角色名，默认主角' },
          skillId: { type: 'string', description: '关联技能 ID（可选）' },
          mode: { type: 'string', enum: ['normal', 'advantage', 'disadvantage'] },
          stakesSuccess: { type: 'string', description: '成功预期收益提示' },
          stakesFail: { type: 'string', description: '失败潜在风险提示' },
          checkPhase: { type: 'string', enum: ['pre_action', 'mid_exchange', 'post_consequence'], description: '检定时机：pre_action(行动前)/mid_exchange(交锋中)/post_consequence(行动后结算)' },
          checkMethod: { type: 'string', enum: ['dice', 'poker_duel', 'coin_gambit', 'verify_duel'], description: '检定方式：dice(掷骰)/poker_duel(扑克比手牌对决)/coin_gambit(硬币)/verify_duel(验真对抗)' },
          forceAuto: { type: 'boolean', description: '仅在纯NPC暗骰或非关键随机时设 true' },
        },
        required: ['label'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'trpg_update',
      description: '更新跑团存档状态。支持 action: scene（更新场景、剧场正文 context、同伴本拍自主行动 partyBeats、平行视角旁白 offscreenNarratives、选项 choices 与等长 choiceContexts）、character（更新主角pc或同伴生命/自定义属性条/世界属性/好感默契记忆/生死退场状态/金钱经验技能点）、clue（线索）、clock（倒计时或Boss终局钟）、flag（旗标）、log（战报）、blueprint（更新6结局收敛度）、reveal（揭晓同伴迷雾隐藏底牌/心意）、forge_world（AI动态锻造新世界属性/商城/技能树/同伴/蓝图）、squad_split（AI动态分队隔离或突发阵营撕裂对峙）、deception（设置/解除/触发同伴伪装假属性假物品或高信赖背叛）、register_event（动态注册突发事件）、social_skill（狼人杀/心理博弈技能）、map_action（非线性双模世界地图移动/跨位面穿梭/驱散迷雾/探索/地点交互/副本邀约与进出/动态注册新地点）、ending（达成结局完结本轮）。',
      parameters: {
        type: 'object',
        properties: {
          action: {
            type: 'string',
            enum: ['scene', 'character', 'clue', 'clock', 'flag', 'log', 'blueprint', 'reveal', 'forge_world', 'squad_split', 'deception', 'register_event', 'social_skill', 'map_action', 'update_perceived', 'npc_upsert', 'trait_draft', 'ending'],
          },
          viewerId: { type: 'string' },
          npcId: { type: 'string' },
          triggerReason: { type: 'string' },
          note: { type: 'string' },
          source: { type: 'string' },
          knownRole: { type: 'string' },
          items: { type: 'array', items: { type: 'string' } },
          abilities: { type: 'array', items: { type: 'object' } },
          destinationId: { type: 'string' },
          locationId: { type: 'string' },
          realmId: { type: 'string' },
          actionId: { type: 'string' },
          approach: { type: 'string', enum: ['affinity', 'trust', 'aura', 'reward'] },
          goldOffer: { type: 'number' },
          location: { type: 'object' },
          offscreenNarratives: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                locationId: { type: 'string' },
                locationName: { type: 'string' },
                actorIds: { type: 'array', items: { type: 'string' } },
                actorNames: { type: 'array', items: { type: 'string' } },
                activityTag: { type: 'string' },
                narration: { type: 'string' },
                clueOrImpact: { type: 'string' },
              },
            },
          },
          category: { type: 'string' },
          hook: { type: 'string' },
          suggestedImpact: { type: 'string' },
          skillId: { type: 'string' },
          targetActorId: { type: 'string' },
          secondaryTargetId: { type: 'string' },
          elixirMode: { type: 'string' },
          subAction: { type: 'string' },
          reason: { type: 'string' },
          groups: { type: 'array', items: { type: 'object' } },
          deceptionDc: { type: 'number' },
          hiddenItems: { type: 'array', items: { type: 'string' } },
          plantedFakeItems: { type: 'array', items: { type: 'string' } },
          fakeAttributes: { type: 'object' },
          canBetrayAtHighTrust: { type: 'boolean' },
          id: { type: 'string' },
          act: { type: 'string' },
          title: { type: 'string' },
          summary: { type: 'string' },
          goal: { type: 'string' },
          state: { type: 'string' },
          context: { type: 'string' },
          partyBeats: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                actorId: { type: 'string' },
                name: { type: 'string' },
                mood: { type: 'string' },
                action: { type: 'string' },
                line: { type: 'string' },
                relationHint: { type: 'string' },
              },
            },
          },
          choices: { type: 'array', items: { type: 'string' } },
          choiceContexts: { type: 'array', items: { type: 'string' } },
          selectionMode: { type: 'string', enum: ['single', 'multiple'] },
          actor: { type: 'string' },
          create: { type: 'boolean' },
          name: { type: 'string' },
          role: { type: 'string' },
          publicRole: { type: 'string' },
          faction: { type: 'string' },
          hp: { type: 'number' },
          maxHp: { type: 'number' },
          hpDelta: { type: 'number' },
          qi: { type: 'number' },
          maxQi: { type: 'number' },
          qiDelta: { type: 'number' },
          status: { type: 'string' },
          lifeStatus: {
            type: 'string',
            enum: ['active', 'incapacitated', 'mia_exited', 'turned_hostile', 'dead'],
          },
          conditions: { type: 'array', items: { type: 'string' } },
          customStats: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                label: { type: 'string' },
                value: { type: 'number' },
                max: { type: 'number' },
                hp: { type: 'boolean' },
              },
            },
          },
          attributes: { type: 'object' },
          addItem: { type: 'string' },
          removeItem: { type: 'string' },
          goldDelta: { type: 'number' },
          xpDelta: { type: 'number' },
          skillPointsDelta: { type: 'number' },
          affinityDelta: { type: 'number' },
          trustDelta: { type: 'number' },
          romanceStage: { type: 'string' },
          addMemory: { type: 'string' },
          hiddenSecrets: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                category: { type: 'string' },
                hint: { type: 'string' },
                truth: { type: 'string' },
              },
            },
          },
          secretId: { type: 'string' },
          revealTitle: { type: 'string' },
          truth: { type: 'string' },
          newPublicRole: { type: 'string' },
          detail: { type: 'string' },
          label: { type: 'string' },
          value: {},
          delta: { type: 'number' },
          max: { type: 'number' },
          target: { type: 'string' },
          key: { type: 'string' },
          kind: { type: 'string' },
          text: { type: 'string' },
          endingId: { type: 'string' },
          convergenceDelta: { type: 'object' },
          worldFramework: { type: 'object' },
        },
        required: ['action'],
      },
    },
  },
];

function findOrCreateActor(state, query, allowCreate = false) {
  const q = String(query || 'pc').trim();
  const lower = q.toLowerCase();
  const isPc = !q || ['pc', 'player', '主角'].includes(lower);
  if (isPc) {
    if (!state.player) {
      state.player = {
        id: 'pc',
        name: '主角',
        role: '冒险者',
        hp: 12,
        maxHp: 12,
        qi: 8,
        maxQi: 8,
        status: '正常',
        lifeStatus: 'active',
        conditions: [],
        items: [],
        skills: [],
      };
    }
    return { actor: state.player, isPc: true };
  }
  if (!Array.isArray(state.party)) state.party = [];
  let found = state.party.find(
    (m) => m && (String(m.id || '').toLowerCase() === lower || String(m.name || '').toLowerCase() === lower),
  );
  if (!found && lower.length >= 2) {
    found = state.party.find((m) => m && String(m.name || '').toLowerCase().includes(lower));
  }
  if (!found && allowCreate) {
    const safeId = q.replace(/[^a-zA-Z0-9_-]/g, '') || `ally-${state.party.length + 1}`;
    found = {
      id: safeId,
      name: q,
      role: '同行伙伴',
      publicRole: '同行伙伴',
      hp: 10,
      maxHp: 10,
      status: '正常',
      lifeStatus: 'active',
      faction: 'ally',
      conditions: [],
      items: [],
      skills: [],
      hiddenSecrets: [],
      relationship: { affinity: 25, trust: 35, stage: '初识', assistBonus: 1, memories: [] },
    };
    state.party.push(found);
  }
  if (!found) {
    throw new Error(`未找到角色「${q}」。若需新增同伴请传 create: true。`);
  }
  return { actor: found, isPc: false };
}

export function buildGmStatusText(state, view = 'overview', limit = 20) {
  hydrateCampaignState(state);
  if (view === 'player') return JSON.stringify(state.player, null, 2);
  if (view === 'party') return JSON.stringify(state.party, null, 2);
  if (view === 'clues') return JSON.stringify(state.clues, null, 2);
  if (view === 'log') return JSON.stringify((state.log || []).slice(-clamp(limit, 1, 60)), null, 2);
  if (view === 'rolls') return JSON.stringify((state.rolls || []).slice(-clamp(limit, 1, 60)), null, 2);
  if (view === 'choices') return JSON.stringify((state.choiceHistory || []).slice(-clamp(limit, 1, 40)), null, 2);
  if (view === 'blueprint') return JSON.stringify(state.blueprint, null, 2);
  if (view === 'gm_secrets') {
    return JSON.stringify(
      {
        partySecrets: (state.party || []).map((m) => ({
          id: m.id,
          name: m.name,
          publicRole: m.publicRole,
          faction: m.faction,
          lifeStatus: m.lifeStatus,
          relationship: m.relationship,
          hiddenSecrets: m.hiddenSecrets,
        })),
        blueprint: state.blueprint,
        boss: state.directorConfig?.boss,
      },
      null,
      2,
    );
  }
  if (view === 'full') return JSON.stringify(state, null, 2);

  const c = state.campaign || {};
  const sc = state.scene || {};
  const lines = [
    `《${c.title || '跑团'}》（${c.episode || '第一幕'}）｜规则：${c.edition || 'v2.0'}｜修订 #${state.revision || 0}`,
    `【当前场景】${sc.act ? `${sc.act} · ` : ''}${sc.title || '未命名'} [${sc.state || '进行中'}]`,
  ];
  if (sc.summary) lines.push(`摘要：${sc.summary}`);
  if (sc.goal) lines.push(`目标：${sc.goal}`);
  if (sc.context) lines.push(`场面：\n${sc.context}`);
  if (Array.isArray(sc.partyBeats) && sc.partyBeats.length > 0) {
    lines.push('【本拍同伴动向】');
    for (const b of sc.partyBeats) {
      lines.push(`  - ${b.name}（${b.mood || '在场'}）：${b.action || ''} ${b.line || ''}`);
    }
  }
  if (Array.isArray(sc.choices) && sc.choices.length > 0) {
    lines.push('【当前选项】');
    sc.choices.forEach((ch, idx) => lines.push(`  ${idx + 1}. ${ch}`));
  }
  if (state.player) {
    const p = state.player;
    const stats = Array.isArray(p.customStats) && p.customStats.length
      ? p.customStats.map((s) => `${s.label}:${s.value}/${s.max ?? s.value}`).join(' ')
      : `HP:${p.hp ?? 10}/${p.maxHp ?? 10} 精力:${p.qi ?? 6}/${p.maxQi ?? 6}`;
    const attrs = p.attributes ? Object.entries(p.attributes).map(([k, v]) => `${k}:${v}`).join(' ') : '';
    lines.push(`【主角】${p.name}（${p.role || '冒险者'}）｜${stats}${attrs ? `｜属性 ${attrs}` : ''}｜钱包 ${state.economy?.balance ?? 0}${state.economy?.currencySymbol || 'G'}`);
  }
  if (Array.isArray(state.party) && state.party.length > 0) {
    lines.push('【队伍与关系】');
    for (const m of state.party) {
      const rel = m.relationship || {};
      const badge = getCharacterLifeBadge(m, state).label;
      lines.push(`  - ${m.name}（${m.publicRole || m.role}｜${badge}｜好感 ${rel.affinity ?? 20} 默契 ${rel.trust ?? 30} [${rel.stage || '初识'}]）`);
    }
  }
  if (state.pendingRoll) {
    lines.push(`【待玩家亲手掷骰】${state.pendingRoll.label}（DC ${state.pendingRoll.dc}）`);
  }
  return lines.join('\n');
}

export function executeStandaloneGmTool(state, toolName, rawArgs = {}) {
  hydrateCampaignState(state);
  const args = rawArgs && typeof rawArgs === 'object' ? rawArgs : {};

  if (toolName === 'trpg_status') {
    const text = buildGmStatusText(state, args.view || 'overview', args.limit || 20);
    return { mutated: false, pausedForManualRoll: false, outputText: text };
  }

  if (toolName === 'trpg_roll') {
    const mode = state.directorConfig?.rollConfig?.triggerMode || 'manual';
    if (mode === 'manual' && args.forceAuto !== true) {
      const pending = DirectorMod.createPendingRoll(state, {
        label: args.label || '关键检定',
        expression: args.expression || '1d20',
        dc: args.dc,
        actor: args.actor,
        skillId: args.skillId,
        mode: args.mode || 'normal',
        stakesSuccess: args.stakesSuccess || '',
        stakesFail: args.stakesFail || '',
        checkPhase: args.checkPhase || 'mid_exchange',
        checkMethod: args.checkMethod || 'dice',
      });
      return {
        mutated: true,
        pausedForManualRoll: true,
        outputText: JSON.stringify({
          status: 'PENDING_PLAYER_MANUAL_ROLL',
          pendingRollId: pending.id,
          label: pending.label,
          dc: pending.dc,
          instruction: '已向玩家【总览】面板发起可视化手动掷骰请求！请将叙事停在掷骰前的悬念瞬间，切勿自行编造点数或提前判定成败，提示玩家点击面板上的【🎲 亲手掷骰！】。',
        }),
      };
    }

    const pending = DirectorMod.createPendingRoll(state, args);
    const resolved = DirectorMod.resolveManualRoll(state, { pendingId: pending.id });
    return {
      mutated: true,
      pausedForManualRoll: false,
      outputText: `🎲 自动检定完成：${resolved.formulaText}`,
    };
  }

  if (toolName === 'trpg_update') {
    const action = String(args.action || '').trim();
    if (!action) throw new Error('trpg_update 缺少 action 参数');

    if (action === 'scene') {
      pushSceneSnapshot(state);
      const sc = state.scene || {};
      if (args.id !== undefined) sc.id = String(args.id);
      if (args.act !== undefined) sc.act = String(args.act);
      if (args.title !== undefined) sc.title = String(args.title);
      if (args.summary !== undefined) sc.summary = String(args.summary);
      if (args.goal !== undefined) sc.goal = String(args.goal);
      sc.state = args.state ? String(args.state) : '进行中';
      if (typeof args.context === 'string' && args.context.trim()) {
        sc.context = args.context.trim();
      }
      if (Array.isArray(args.partyBeats)) {
        sc.partyBeats = args.partyBeats
          .filter((b) => b && (b.name || b.line || b.action))
          .map((b, idx) => ({
            actorId: b.actorId || `ally-${idx + 1}`,
            name: String(b.name || '同伴'),
            mood: String(b.mood || '在场'),
            action: String(b.action || ''),
            line: String(b.line || ''),
            relationHint: String(b.relationHint || ''),
          }));
      }
      if (Array.isArray(args.choices)) {
        sc.choices = args.choices.map(String).filter(Boolean).slice(0, 7);
        if (Array.isArray(args.choiceContexts) && args.choiceContexts.length === sc.choices.length) {
          sc.choiceContexts = args.choiceContexts.map(String);
        } else {
          sc.choiceContexts = sc.choices.map((c, idx) => (args.choiceContexts && args.choiceContexts[idx]
            ? String(args.choiceContexts[idx])
            : `行动方向 ${idx + 1}：${c.slice(0, 24)}`));
        }
      }
      if (Array.isArray(args.offscreenNarratives)) {
        sc.offscreenNarratives =
          typeof WorldMapMod.normalizeOffscreenNarratives === 'function'
            ? WorldMapMod.normalizeOffscreenNarratives(args.offscreenNarratives, state)
            : args.offscreenNarratives;
      } else if (typeof WorldMapMod.simulateOffscreenCompanions === 'function') {
        const autoOffscreen = WorldMapMod.simulateOffscreenCompanions(state);
        if (Array.isArray(autoOffscreen) && autoOffscreen.length > 0) {
          sc.offscreenNarratives = autoOffscreen;
        }
      }
      sc.selectionMode = args.selectionMode === 'multiple' ? 'multiple' : 'single';
      state.scene = sc;
      state.campaign.status = 'playing';
      state.campaign.statusLabel = '进行中';
      delete state.pendingChoice;

      DirectorMod.advanceTurnCounters(state);
      const triggeredEvent = DirectorMod.rollRandomEventIfDue(state);
      return {
        mutated: true,
        pausedForManualRoll: false,
        outputText: JSON.stringify({
          ok: true,
          action: 'scene',
          title: sc.title,
          choiceCount: (sc.choices || []).length,
          partyBeatsCount: (sc.partyBeats || []).length,
          ...(triggeredEvent ? { nextTurnEventTriggered: triggeredEvent.title } : {}),
        }),
      };
    }

    if (action === 'character') {
      const { actor, isPc } = findOrCreateActor(state, args.actor || 'pc', Boolean(args.create));
      if (typeof args.name === 'string' && args.name.trim()) actor.name = args.name.trim();
      if (typeof args.role === 'string' && args.role.trim()) actor.role = args.role.trim();
      if (typeof args.publicRole === 'string' && args.publicRole.trim()) actor.publicRole = args.publicRole.trim();
      if (typeof args.faction === 'string' && args.faction.trim()) actor.faction = args.faction.trim();
      if (typeof args.maxHp === 'number') actor.maxHp = Math.max(1, Math.trunc(args.maxHp));
      if (typeof args.maxQi === 'number') actor.maxQi = Math.max(0, Math.trunc(args.maxQi));
      if (typeof args.hp === 'number') actor.hp = Math.trunc(args.hp);
      if (typeof args.hpDelta === 'number') actor.hp = (Number(actor.hp) || 0) + Math.trunc(args.hpDelta);
      if (typeof actor.maxHp === 'number' && typeof actor.hp === 'number') {
        actor.hp = clamp(actor.hp, 0, actor.maxHp);
      }
      if (typeof args.qi === 'number') actor.qi = Math.trunc(args.qi);
      if (typeof args.qiDelta === 'number') actor.qi = (Number(actor.qi) || 0) + Math.trunc(args.qiDelta);
      if (typeof actor.maxQi === 'number' && typeof actor.qi === 'number') {
        actor.qi = clamp(actor.qi, 0, actor.maxQi);
      }
      if (typeof args.status === 'string' && args.status.trim()) actor.status = args.status.trim();
      if (Array.isArray(args.conditions)) actor.conditions = args.conditions.map(String);
      if (Array.isArray(args.customStats)) {
        actor.customStats = args.customStats
          .filter((s) => s && s.label)
          .map((s) => ({
            label: String(s.label),
            value: Number(s.value) || 0,
            ...(s.max !== undefined ? { max: Number(s.max) } : {}),
            ...(s.hp ? { hp: true } : {}),
          }));
      }
      if (args.attributes && typeof args.attributes === 'object') {
        actor.attributes = { ...(actor.attributes || {}), ...args.attributes };
      }

      // Worldview Resurrection & Exit Law Enforcement
      let lawNotice = '';
      if (typeof args.lifeStatus === 'string') {
        const lawKey = state.directorConfig?.mortalityAndReturn?.resurrectionLaw || 'realistic-no-resurrection';
        const law = RESURRECTION_LAWS[lawKey] || RESURRECTION_LAWS['realistic-no-resurrection'];
        const prevStatus = actor.lifeStatus || 'active';
        let requested = args.lifeStatus;

        if (law.storyArmor && requested === 'dead') {
          requested = 'incapacitated';
          lawNotice = '（当前世界开启免死保护 story-armor，自动转为重伤退场 incapacitated）';
        } else if (prevStatus === 'dead' && requested === 'active' && !law.allowDeadRevive) {
          requested = 'dead';
          lawNotice = '（当前世界遵循现实硬核法则 realistic-no-resurrection：真死角色不可复活！）';
        }
        actor.lifeStatus = requested;
      }

      if (typeof args.addItem === 'string' && args.addItem.trim()) {
        if (isPc) {
          EconomyMod.grantInventoryItem(state, { name: args.addItem.trim(), category: 'consumable', effectText: '剧情获得物品' }, 1);
        } else {
          if (!Array.isArray(actor.items)) actor.items = [];
          if (!actor.items.includes(args.addItem.trim())) actor.items.push(args.addItem.trim());
        }
      }
      if (typeof args.removeItem === 'string' && args.removeItem.trim()) {
        if (Array.isArray(actor.items)) {
          actor.items = actor.items.filter((i) => i !== args.removeItem.trim());
        }
      }
      if (typeof args.goldDelta === 'number' && args.goldDelta !== 0) {
        EconomyMod.adjustCurrency(state, Math.trunc(args.goldDelta), { reason: '剧情奖励/消耗' });
      }
      if ((typeof args.xpDelta === 'number' && args.xpDelta > 0) || (typeof args.skillPointsDelta === 'number' && args.skillPointsDelta > 0)) {
        EconomyMod.grantProgression(state, {
          xp: Math.max(0, Math.trunc(args.xpDelta || 0)),
          skillPoints: Math.max(0, Math.trunc(args.skillPointsDelta || 0)),
        });
      }

      if (!isPc) {
        if (!actor.relationship) {
          actor.relationship = { affinity: 25, trust: 35, stage: '初识', assistBonus: 1, memories: [] };
        }
        if (typeof args.affinityDelta === 'number') {
          actor.relationship.affinity = clamp(actor.relationship.affinity + Math.trunc(args.affinityDelta), -100, 100);
        }
        if (typeof args.trustDelta === 'number') {
          actor.relationship.trust = clamp(actor.relationship.trust + Math.trunc(args.trustDelta), 0, 100);
        }
        actor.relationship.stage = typeof args.romanceStage === 'string' && args.romanceStage.trim()
          ? args.romanceStage.trim()
          : computeRomanceStage(actor.relationship.affinity, actor.relationship.trust);
        actor.relationship.assistBonus = computeAssistBonus(actor.relationship.affinity, actor.relationship.trust);
        if (typeof args.addMemory === 'string' && args.addMemory.trim()) {
          actor.relationship.memories.push(args.addMemory.trim());
          actor.relationship.memories = actor.relationship.memories.slice(-16);
        }
        if (Array.isArray(args.hiddenSecrets)) {
          actor.hiddenSecrets = args.hiddenSecrets.map((s, i) => ({
            id: s.id || `sec-${i + 1}`,
            category: s.category || 'identity',
            hint: s.hint || '',
            truth: s.truth || '',
            revealed: Boolean(s.revealed),
          }));
        }
      }

      EconomyMod.syncPlayerLegacyAliases(state);
      return {
        mutated: true,
        pausedForManualRoll: false,
        outputText: `已更新角色「${actor.name}」状态${lawNotice}。`,
      };
    }

    if (action === 'reveal') {
      const { actor } = findOrCreateActor(state, args.actor || '', false);
      if (!Array.isArray(actor.hiddenSecrets)) actor.hiddenSecrets = [];
      let targetSec = actor.hiddenSecrets.find((s) => s.id === args.secretId);
      if (!targetSec && actor.hiddenSecrets.length > 0) {
        targetSec = actor.hiddenSecrets.find((s) => !s.revealed) || actor.hiddenSecrets[0];
      }
      if (!targetSec) {
        targetSec = {
          id: args.secretId || makeUid('sec'),
          category: 'identity',
          hint: args.revealTitle || '迷雾揭晓',
          truth: args.truth || '隐藏真相已揭开',
          revealed: true,
          revealedAt: nowIso(),
        };
        actor.hiddenSecrets.push(targetSec);
      } else {
        targetSec.revealed = true;
        targetSec.revealedAt = nowIso();
        if (args.truth) targetSec.truth = String(args.truth);
      }
      if (args.newPublicRole) {
        actor.publicRole = String(args.newPublicRole);
      }
      actor.factionRevealed = true;
      state.log.push({
        seq: state.log.length + 1,
        kind: 'reveal',
        title: `🔓 底牌揭晓 · ${actor.name}`,
        text: targetSec.truth,
        time: nowIso(),
      });
      return {
        mutated: true,
        pausedForManualRoll: false,
        outputText: `已揭晓「${actor.name}」的隐藏底牌：${targetSec.truth}`,
      };
    }

    if (action === 'forge_world') {
      const fw = args.worldFramework && typeof args.worldFramework === 'object' ? args.worldFramework : args;
      if (typeof PresetsMod.applyWorldFramework === 'function') {
        PresetsMod.applyWorldFramework(state, fw);
      } else {
        state.worldFramework = fw;
      }
      state.flags._bespokeShopSeeded = false;
      state.flags._worldFrameworkSynced = false;
      if (typeof EconomyMod.syncWorldFrameworkToSystems === 'function') {
        EconomyMod.syncWorldFrameworkToSystems(state);
        state.flags._worldFrameworkSynced = true;
      }
      hydrateCampaignState(state);
      state.campaign.status = 'playing';
      state.campaign.statusLabel = '进行中';
      return {
        mutated: true,
        pausedForManualRoll: false,
        outputText: '已完成动态世界观锻造（专属属性、商城货架、技能树与多结局蓝图已就绪）。',
      };
    }

    if (action === 'blueprint') {
      ensureBlueprintAndDossiers(state);
      if (typeof args.title === 'string' && args.title.trim()) state.blueprint.corePremise = args.title.trim();
      if (typeof args.text === 'string' && args.text.trim()) state.blueprint.centralConflict = args.text.trim();
      if (args.convergenceDelta && typeof args.convergenceDelta === 'object') {
        for (const [endId, delta] of Object.entries(args.convergenceDelta)) {
          const item = state.blueprint.endings.find((e) => e.id === endId);
          if (item && Number.isFinite(Number(delta))) {
            item.convergence = clamp(item.convergence + Math.trunc(Number(delta)), 0, 100);
          }
        }
      }
      return {
        mutated: true,
        pausedForManualRoll: false,
        outputText: '已更新剧本宏大蓝图与六大结局收敛倾向。',
      };
    }

    if (action === 'clue') {
      const title = String(args.title || '新线索').trim();
      const detail = String(args.detail || args.text || '').trim();
      const existing = state.clues.find((c) => c.title === title);
      if (existing) {
        existing.detail = detail || existing.detail;
        if (args.status) existing.status = String(args.status);
      } else {
        state.clues.push({
          id: `clue-${state.clues.length + 1}`,
          title,
          detail,
          status: args.status || '已发现',
          time: nowIso(),
        });
      }
      return { mutated: true, pausedForManualRoll: false, outputText: `线索「${title}」已记录。` };
    }

    if (action === 'clock') {
      if (args.target === 'boss') {
        DirectorMod.advanceBossClock(state, Number(args.delta) || 1);
        return {
          mutated: true,
          pausedForManualRoll: false,
          outputText: `终局 Boss 倒计时已更新为 ${state.directorConfig.boss.doomClock.value}/${state.directorConfig.boss.doomClock.max}。`,
        };
      }
      if (!state.clock) state.clock = { label: args.label || '倒计时', value: 0, max: Number(args.max) || 6 };
      if (args.label) state.clock.label = String(args.label);
      if (typeof args.max === 'number') state.clock.max = Math.max(1, Math.trunc(args.max));
      if (typeof args.value === 'number') state.clock.value = clamp(Math.trunc(args.value), 0, state.clock.max);
      else if (typeof args.delta === 'number') state.clock.value = clamp(state.clock.value + Math.trunc(args.delta), 0, state.clock.max);
      return {
        mutated: true,
        pausedForManualRoll: false,
        outputText: `场景倒计时「${state.clock.label}」=${state.clock.value}/${state.clock.max}。`,
      };
    }

    if (action === 'flag') {
      const k = String(args.key || '').trim();
      if (k) state.flags[k] = args.value ?? true;
      return { mutated: true, pausedForManualRoll: false, outputText: `已记录旗标 ${k}。` };
    }

    if (action === 'log') {
      const seq = state.log.length + 1;
      state.log.push({
        seq,
        kind: args.kind || 'scene',
        title: args.title || '',
        text: String(args.text || ''),
        time: nowIso(),
      });
      return { mutated: true, pausedForManualRoll: false, outputText: `已追加战报 #${seq}。` };
    }

    if (action === 'squad_split') {
      if (typeof DirectorMod.applySquadSplit === 'function') {
        const res = DirectorMod.applySquadSplit(state, args);
        return {
          mutated: true,
          pausedForManualRoll: false,
          outputText: res?.summary || `队伍编组已切换为 ${state.squadTopology?.mode || 'split-squads'}。`,
        };
      }
      const sub = String(args.subAction || 'split');
      if (sub === 'reunite') {
        state.squadTopology = {
          mode: 'united',
          updatedAt: nowIso(),
          reason: args.reason || '全员重新汇合',
          groups: [],
        };
        return { mutated: true, pausedForManualRoll: false, outputText: '队伍已重新汇合归队。' };
      }
      state.squadTopology = {
        mode: sub === 'faction_standoff' ? 'faction-standoff' : 'split-squads',
        updatedAt: nowIso(),
        reason: args.reason || '局势突变导致分队',
        groups: Array.isArray(args.groups) ? args.groups : [],
      };
      return {
        mutated: true,
        pausedForManualRoll: false,
        outputText: `队伍已动态切换为 ${state.squadTopology.mode}（共 ${state.squadTopology.groups.length} 组）。`,
      };
    }

    if (action === 'deception') {
      const { actor } = findOrCreateActor(state, args.actor || '', false);
      const sub = String(args.subAction || 'set');
      if (sub === 'clear') {
        actor.deception = { active: false, exposedAspects: { items: true, stats: true, allegiance: true } };
        return { mutated: true, pausedForManualRoll: false, outputText: `已解除「${actor.name}」的伪装状态。` };
      }
      if (sub === 'trigger_betrayal') {
        if (state.directorConfig?.partyEcology === 'pure-coop') {
          return { mutated: false, pausedForManualRoll: false, outputText: '当前为纯粹合作模式(pure-coop)，已拦截背叛事件。' };
        }
        actor.lifeStatus = 'turned_hostile';
        actor.faction = 'hostile';
        actor.factionRevealed = true;
        if (actor.deception) {
          actor.deception.exposedAspects = { items: true, stats: true, allegiance: true };
        }
        state.log.push({
          seq: state.log.length + 1,
          kind: 'event',
          title: `🗡 惊天背叛 · ${actor.name}`,
          text: args.reason || `${actor.name}在关键时刻撕下伪装，转向敌对立场！`,
          time: nowIso(),
        });
        return { mutated: true, pausedForManualRoll: false, outputText: `已触发「${actor.name}」的高信赖背叛转折！` };
      }
      actor.deception = {
        active: true,
        deceptionDc: Number.isFinite(Number(args.deceptionDc)) ? Number(args.deceptionDc) : 14,
        canBetrayAtHighTrust: Boolean(args.canBetrayAtHighTrust),
        hiddenItems: Array.isArray(args.hiddenItems) ? args.hiddenItems.map(String) : [],
        plantedFakeItems: Array.isArray(args.plantedFakeItems) ? args.plantedFakeItems.map(String) : [],
        fakeAttributes: args.fakeAttributes && typeof args.fakeAttributes === 'object' ? args.fakeAttributes : undefined,
        exposedAspects: { items: false, stats: false, allegiance: false },
      };
      return { mutated: true, pausedForManualRoll: false, outputText: `已为「${actor.name}」配置隐蔽伪装层（DC ${actor.deception.deceptionDc}）。` };
    }

    if (action === 'register_event') {
      if (typeof DirectorMod.registerCustomEvent === 'function') {
        const reg = DirectorMod.registerCustomEvent(state, args);
        return {
          mutated: true,
          pausedForManualRoll: false,
          outputText: reg?.summary || `已将自定义突发事件《${args.title || '新事件'}》注册入随机事件池！`,
        };
      }
      if (!Array.isArray(state.customEventPool)) state.customEventPool = [];
      const customEv = {
        id: makeUid('cevt'),
        category: args.category || 'twist',
        title: String(args.title || 'AI 原创突发事件'),
        hook: String(args.hook || args.text || '局势发生意外异动。'),
        suggestedImpact: String(args.suggestedImpact || '由主持人结合当前场景裁决后果'),
      };
      state.customEventPool.push(customEv);
      return {
        mutated: true,
        pausedForManualRoll: false,
        outputText: `已将自定义突发事件《${customEv.title}》加入本团动态事件库（共 ${state.customEventPool.length} 条）。`,
      };
    }

    if (action === 'social_skill') {
      if (typeof TraitsMod.useWerewolfSkill === 'function') {
        const res = TraitsMod.useWerewolfSkill(state, {
          actorId: args.actor || 'pc',
          skillId: args.skillId || args.subAction,
          targetActorId: args.targetActorId,
          secondaryTargetId: args.secondaryTargetId,
          elixirMode: args.elixirMode,
        });
        return {
          mutated: true,
          pausedForManualRoll: false,
          outputText: res?.narrativePrompt || JSON.stringify(res),
        };
      }
      return { mutated: false, pausedForManualRoll: false, outputText: '心理博弈身份技能模块尚未就绪。' };
    }

    if (action === 'map_action') {
      if (typeof WorldMapMod.applyWorldMapAction === 'function') {
        const res = WorldMapMod.applyWorldMapAction(state, {
          ...args,
          subAction: args.subAction || 'travel',
        });
        return {
          mutated: Boolean(res?.ok !== false),
          pausedForManualRoll: false,
          outputText: JSON.stringify(res),
        };
      }
      return { mutated: false, pausedForManualRoll: false, outputText: '世界地图引擎模块尚未就绪。' };
    }

    if (action === 'update_perceived') {
      if (typeof DirectorMod.updatePerceivedSheet === 'function') {
        const res = DirectorMod.updatePerceivedSheet(state, {
          viewerId: args.viewerId || state.player?.id || 'pc',
          targetActorId: args.targetActorId || args.actor || args.id,
          knownRole: args.knownRole || args.role,
          attributes: args.attributes,
          hp: args.hp,
          maxHp: args.maxHp,
          qi: args.qi,
          maxQi: args.maxQi,
          items: args.items,
          abilities: args.abilities,
          note: args.note || args.text,
          source: args.source || 'dialogue',
        });
        return { mutated: true, pausedForManualRoll: false, outputText: JSON.stringify(res) };
      }
      return { mutated: false, pausedForManualRoll: false, outputText: '认知账本模块尚未就绪。' };
    }

    if (action === 'npc_upsert') {
      if (typeof DirectorMod.upsertNpc === 'function') {
        const npc = DirectorMod.upsertNpc(state, args);
        return { mutated: true, pausedForManualRoll: false, outputText: `已登记/更新世界 NPC「${npc?.name || args.name || 'NPC'}」。` };
      }
      return { mutated: false, pausedForManualRoll: false, outputText: 'NPC 看板模块尚未就绪。' };
    }

    if (action === 'trait_draft') {
      if (typeof TraitsMod.drawMidGameTraitChoices === 'function') {
        const draft = TraitsMod.drawMidGameTraitChoices(state, args.actor || args.targetActorId || 'pc', {
          count: 3,
          triggerReason: args.triggerReason || args.reason || '局中词条觉醒',
        });
        return { mutated: true, pausedForManualRoll: false, outputText: JSON.stringify(draft) };
      }
      return { mutated: false, pausedForManualRoll: false, outputText: '局中词条抽卡模块尚未就绪。' };
    }

    if (action === 'ending') {
      ensureBlueprintAndDossiers(state);
      const endingId = args.endingId || 'heroic';
      if (typeof DirectorMod.unlockEnding === 'function') {
        DirectorMod.unlockEnding(state, endingId, { title: args.title, epilogue: args.text });
      }
      const matched = state.blueprint.endings.find((e) => (e.id || e.key) === endingId) || state.blueprint.endings[0];
      if (matched) {
        matched.unlocked = true;
        matched.convergence = 100;
        if (args.text) matched.epilogue = String(args.text);
        const mKey = matched.id || matched.key || endingId;
        if (!state.blueprint.unlockedEndings.includes(mKey)) {
          state.blueprint.unlockedEndings.push(mKey);
        }
      }
      state.campaign.status = 'finished';
      state.campaign.statusLabel = '已完结';
      state.ending = {
        endingId: matched ? (matched.id || matched.key) : endingId,
        title: args.title || matched?.title || matched?.label || '本轮完结',
        text: args.text || '',
        time: nowIso(),
      };
      state.log.push({
        seq: state.log.length + 1,
        kind: 'ending',
        title: state.ending.title,
        text: state.ending.text || '达成终局。',
        time: nowIso(),
      });
      return {
        mutated: true,
        pausedForManualRoll: false,
        outputText: `已达成结局【${state.ending.title}】并计入多周目终局图鉴！`,
      };
    }

    throw new Error(`未知的 trpg_update action: ${action}`);
  }

  throw new Error(`未知工具调用: ${toolName}`);
}

/* -------------------------------------------------------------------------- */
/* 5. Interactive Player Reducers (Manual Roll, Shop, Cards, Skills, NG+)      */
/* -------------------------------------------------------------------------- */

export function recordPlayerChoice(state, { indexes = [], custom = '' } = {}) {
  hydrateCampaignState(state);
  pushSceneSnapshot(state);
  const choices = Array.isArray(state.scene?.choices) ? state.scene.choices : [];
  const picked = indexes
    .map((i) => Number(i))
    .filter((i) => Number.isInteger(i) && i >= 0 && i < choices.length)
    .map((i) => ({ index: i + 1, text: choices[i], context: state.scene?.choiceContexts?.[i] || '' }));

  const customClean = String(custom || '').trim();
  if (picked.length === 0 && !customClean) {
    throw new Error('请选择一项行动或输入自定义行动描述。');
  }

  const summaryParts = [];
  if (picked.length > 0) {
    summaryParts.push(picked.map((p) => `【选项 ${p.index}】${p.text}`).join('；'));
  }
  if (customClean) {
    summaryParts.push(`【自定义行动】${customClean}`);
  }
  const combinedText = summaryParts.join(' ＋ ');

  const seq = (state.choiceHistory?.length || 0) + 1;
  const entry = {
    id: `choice-${seq}`,
    seq,
    act: state.scene?.act || '',
    sceneTitle: state.scene?.title || '',
    selected: picked,
    custom: customClean,
    text: combinedText,
    time: nowIso(),
  };
  state.choiceHistory.push(entry);
  state.pendingChoice = entry;

  const promptLines = [
    `【跑团台 · 玩家点选】第 ${seq} 拍行动`,
    `当前场景：${state.scene?.act ? `${state.scene.act} · ` : ''}${state.scene?.title || ''}`,
    `玩家决定：${combinedText}`,
  ];
  if (picked.some((p) => p.context)) {
    promptLines.push(`行动依据：${picked.map((p) => p.context).filter(Boolean).join('；')}`);
  }
  promptLines.push('请按导演引擎规则推进下一拍：若遇高风险挑战且当前为手动检定模式，请先发起 trpg_roll 待玩家亲手掷骰；否则调用 trpg_update 更新角色/线索/同伴好感与新场景（含剧场分镜 context、在场同伴自主行动 partyBeats、新 choices 与等长 choiceContexts），并输出精彩剧场演出！');

  return {
    entry,
    gmPrompt: promptLines.join('\n'),
  };
}

export function performPlayerManualRoll(state, options = {}) {
  hydrateCampaignState(state);
  return DirectorMod.resolveManualRoll(state, options);
}

export function hubExchangeReviveCharacter(state, actorId) {
  hydrateCampaignState(state);
  const lawKey = state.directorConfig?.mortalityAndReturn?.resurrectionLaw;
  const law = RESURRECTION_LAWS[lawKey] || RESURRECTION_LAWS['realistic-no-resurrection'];
  if (!law.allowHubRevive) {
    throw new Error('当前世界观法则不支持中枢商城直接兑换复活。');
  }
  const ally = (state.party || []).find((m) => m.id === actorId);
  if (!ally) throw new Error('找不到目标同伴。');
  const cost = law.hubReviveCost || 120;
  if ((state.economy?.balance || 0) < cost) {
    throw new Error(`${state.economy?.currencyName || '货币'}不足（需要 ${cost}）。`);
  }
  EconomyMod.adjustCurrency(state, -cost, { reason: `中枢兑换召回/复活「${ally.name}」` });
  ally.lifeStatus = 'active';
  if (typeof ally.maxHp === 'number') ally.hp = ally.maxHp;
  ally.status = '已重返队伍';
  state.log.push({
    seq: state.log.length + 1,
    kind: 'event',
    title: `✨ 中枢召回 · ${ally.name}`,
    text: `消耗 ${cost} ${state.economy.currencyName}，${ally.name}已修复重返小队！`,
    time: nowIso(),
  });
  return ally;
}

export function resetRunKeepEndings(state) {
  hydrateCampaignState(state);
  if (typeof DirectorMod.resetRunKeepEndings === 'function') {
    return DirectorMod.resetRunKeepEndings(state);
  }
  const unlocked = Array.from(new Set(state.blueprint?.unlockedEndings || []));
  const nextPlaythrough = (state.blueprint?.playthrough || 1) + 1;
  state.campaign.status = 'playing';
  state.campaign.statusLabel = `第 ${nextPlaythrough} 周目进行中`;
  state.campaign.episode = `第 ${nextPlaythrough} 周目 · 第一幕`;
  state.ending = null;
  state.pendingRoll = null;
  state.pendingChoice = null;
  state.clues = [];
  state.rolls = [];
  state.choiceHistory = [];
  state.directorConfig.turn = 1;
  state.directorConfig.boss.currentPhase = 1;
  state.directorConfig.boss.doomClock.value = 0;
  state.blueprint.playthrough = nextPlaythrough;
  state.blueprint.unlockedEndings = unlocked;
  for (const e of state.blueprint.endings) {
    e.unlocked = unlocked.includes(e.id);
    e.convergence = 15;
  }
  for (const m of state.party || []) {
    m.lifeStatus = 'active';
    if (typeof m.maxHp === 'number') m.hp = m.maxHp;
    for (const s of m.hiddenSecrets || []) {
      s.revealed = false;
    }
  }
  if (state.player && typeof state.player.maxHp === 'number') {
    state.player.hp = state.player.maxHp;
  }
  state.scene = {
    id: `ngplus-${nextPlaythrough}-opening`,
    act: `第 ${nextPlaythrough} 周目 · 第一幕`,
    title: '命运分岔的起点',
    state: '进行中',
    summary: `保留了 ${unlocked.length} 项已解锁终局图鉴记忆，故事重新回到第一幕的分岔路口。`,
    goal: '尝试截然不同的路线分支、阵营抉择或同伴羁绊线，解锁新的终局！',
    context: `【GM 场面】时光的指针逆流回溯，熟悉的风声再次掠过耳畔。这一次，你站在《${state.campaign.title}》第 ${nextPlaythrough} 周目的开端，眼前浮现出与前次截然不同的破局契机。`,
    partyBeats: (state.party || []).slice(0, 2).map((m) => ({
      actorId: m.id,
      name: m.name,
      mood: '似曾相识',
      action: '微微一怔，目光投向你的方向',
      line: '「奇怪……明明是第一次并肩出发，却总觉得你心里已经有了大胆的盘算。」',
    })),
    choices: [
      '走上一条与前周目截然不同的激进调查/暗流路线',
      '主动靠近核心同伴开启深度交谈，试探她隐藏的心事',
      '先前往黑市或周边搜罗情报与奇物，布局第三方势力',
    ],
    choiceContexts: [
      '快速切入新中盘分支，改变结局收敛方向',
      '重点推进群像羁绊与迷雾底牌揭晓',
      '偏向颠覆线与经济装备积累',
    ],
    selectionMode: 'single',
  };
  state.log.push({
    seq: state.log.length + 1,
    kind: 'opening',
    title: `🔄 开启第 ${nextPlaythrough} 周目新路线`,
    text: `已保留 ${unlocked.length}/6 终局图鉴，重返第一幕探索全新分支！`,
    time: nowIso(),
  });
  return state;
}

export function getTotalTraitsCount() {
  return typeof TraitsMod.getTotalTraitCount === 'function' ? TraitsMod.getTotalTraitCount() : 0;
}

export function searchCharacterTraits(opts = {}) {
  if (typeof TraitsMod.searchTraits === 'function') {
    return TraitsMod.searchTraits(opts);
  }
  return { total: 0, items: [] };
}

export function rollCharacterTraits(count = 3, opts = {}, rng = undefined) {
  if (typeof TraitsMod.rollRandomTraits === 'function') {
    return TraitsMod.rollRandomTraits(count, opts, rng);
  }
  return [];
}

export function assignCharacterTraits(state, actorQuery, traitIds, opts = {}) {
  hydrateCampaignState(state);
  if (typeof TraitsMod.applyCharacterTraits === 'function') {
    return TraitsMod.applyCharacterTraits(state, actorQuery, traitIds, opts);
  }
  return { ok: false, appliedTraits: [] };
}

export function getActorTraitEffectsInApp(actor) {
  if (typeof TraitsMod.getActorTraitEffects === 'function') {
    return TraitsMod.getActorTraitEffects(actor);
  }
  return {};
}

export function assignWerewolfRolesInApp(state, roleMapOrAuto = 'auto', rng = undefined) {
  hydrateCampaignState(state);
  if (typeof TraitsMod.assignSocialRoles === 'function') {
    return TraitsMod.assignSocialRoles(state, roleMapOrAuto, rng);
  }
  return { ok: false };
}

export function useWerewolfSkillInApp(state, input = {}, rng = undefined) {
  hydrateCampaignState(state);
  if (typeof TraitsMod.useWerewolfSkill === 'function') {
    return TraitsMod.useWerewolfSkill(state, input, rng);
  }
  return { ok: false };
}

export function castSocialVoteInApp(state, votes = {}) {
  hydrateCampaignState(state);
  if (typeof TraitsMod.castSocialVote === 'function') {
    return TraitsMod.castSocialVote(state, votes);
  }
  return { ok: false };
}

export function resolvePokerDuelCheckInApp(state, opts = {}, rng = undefined) {
  hydrateCampaignState(state);
  if (typeof TraitsMod.resolvePokerDuelCheck === 'function') {
    const res = TraitsMod.resolvePokerDuelCheck(state, opts, rng);
    state.lastPokerDuel = res;
    if (state.pendingRoll && state.pendingRoll.checkMethod === 'poker_duel') {
      state.pendingRoll = null;
    }
    return res;
  }
  throw new Error('扑克比手牌检定模块尚未就绪。');
}

export function listBoardGameModulesInApp() {
  if (TraitsMod.BOARD_GAME_MODULES && typeof TraitsMod.BOARD_GAME_MODULES === 'object') {
    return Array.isArray(TraitsMod.BOARD_GAME_MODULES)
      ? TraitsMod.BOARD_GAME_MODULES
      : Object.entries(TraitsMod.BOARD_GAME_MODULES).map(([id, m]) => ({ id, ...m }));
  }
  return [];
}

export function toggleBoardGameModuleInApp(state, moduleId, enabled) {
  hydrateCampaignState(state);
  if (typeof TraitsMod.toggleBoardGameModule === 'function') {
    return TraitsMod.toggleBoardGameModule(state, moduleId, enabled);
  }
  if (!state.directorConfig.boardGameModules) state.directorConfig.boardGameModules = {};
  state.directorConfig.boardGameModules[moduleId] = {
    ...(state.directorConfig.boardGameModules[moduleId] || {}),
    enabled: Boolean(enabled),
  };
  return state.directorConfig.boardGameModules[moduleId];
}

export function executeBoardGameModuleActionInApp(state, moduleId, actionPayload = {}, rng = undefined) {
  hydrateCampaignState(state);
  if (typeof TraitsMod.executeBoardGameModuleAction === 'function') {
    return TraitsMod.executeBoardGameModuleAction(state, moduleId, actionPayload, rng);
  }
  return { ok: false, summary: '桌游模块未就绪' };
}

export function getWorldMapOverviewInApp(state) {
  hydrateCampaignState(state);
  if (typeof WorldMapMod.getWorldMapOverview === 'function') {
    return WorldMapMod.getWorldMapOverview(state);
  }
  return {
    mapTopology: 'fog-open-world',
    realms: [],
    unlockedLocations: [],
    rumoredLocations: [],
    hiddenCount: 0,
    explorationStats: { unlocked: 0, total: 0, percent: 0 },
    actorWhereabouts: [],
    activeExpedition: null,
  };
}

export function applyWorldMapActionInApp(state, spec = {}, rng = undefined) {
  hydrateCampaignState(state);
  if (typeof WorldMapMod.applyWorldMapAction === 'function') {
    return WorldMapMod.applyWorldMapAction(state, spec, rng);
  }
  return { ok: false, error: '世界地图引擎未就绪' };
}

export function travelToLocationInApp(state, spec = {}) {
  hydrateCampaignState(state);
  return WorldMapMod.travelToLocation(state, spec);
}

export function travelToRealmInApp(state, spec = {}, rng = undefined) {
  hydrateCampaignState(state);
  return WorldMapMod.travelToRealm(state, spec, rng);
}

export function exploreCurrentLocationInApp(state, spec = {}, rng = undefined) {
  hydrateCampaignState(state);
  return WorldMapMod.exploreCurrentLocation(state, spec, rng);
}

export function restAtHomeInApp(state, spec = {}) {
  hydrateCampaignState(state);
  return WorldMapMod.restAtHome(state, spec);
}

export function performLocationActionInApp(state, spec = {}, rng = undefined) {
  hydrateCampaignState(state);
  return WorldMapMod.performLocationAction(state, spec, rng);
}

export function inviteCompanionToDungeonInApp(state, spec = {}, rng = undefined) {
  hydrateCampaignState(state);
  return WorldMapMod.inviteCompanionToDungeon(state, spec, rng);
}

export function enterDungeonInApp(state, destinationId, options = {}, rng = undefined) {
  hydrateCampaignState(state);
  return WorldMapMod.enterDungeon(state, destinationId, options, rng);
}

export function returnToBaseInApp(state, options = {}) {
  hydrateCampaignState(state);
  return WorldMapMod.returnToBase(state, options);
}

export function simulateOffscreenCompanionsInApp(state, rng = undefined) {
  hydrateCampaignState(state);
  const items = WorldMapMod.simulateOffscreenCompanions(state, rng);
  if (state.scene && Array.isArray(items)) {
    state.scene.offscreenNarratives = items;
  }
  return items;
}

export function verifyDirectorPinInApp(state, pin) {
  hydrateCampaignState(state);
  if (typeof DirectorMod.verifyDirectorPin === 'function') {
    return DirectorMod.verifyDirectorPin(state, pin);
  }
  return { ok: String(pin || '').trim() === 'trpg2026', viewMode: 'director' };
}

export function setDirectorPinInApp(state, newPin, currentPin) {
  hydrateCampaignState(state);
  if (typeof DirectorMod.setDirectorPin === 'function') {
    return DirectorMod.setDirectorPin(state, newPin, currentPin);
  }
  return { ok: true };
}

export function updatePerceivedSheetInApp(state, spec = {}) {
  hydrateCampaignState(state);
  return DirectorMod.updatePerceivedSheet(state, spec);
}

export function adjustPerceivedVitalInApp(state, spec = {}) {
  hydrateCampaignState(state);
  return DirectorMod.adjustPerceivedVital(state, spec);
}

export function listNpcsInApp(state) {
  hydrateCampaignState(state);
  return Array.isArray(state.npcs) ? state.npcs : [];
}

export function interactWithNpcInApp(state, spec = {}, rng = undefined) {
  hydrateCampaignState(state);
  return DirectorMod.interactWithNpc(state, spec, rng);
}

export function rollOpeningTraitsInApp(count = 3, opts = {}, rng = undefined) {
  if (typeof TraitsMod.rollOpeningTraits === 'function') {
    return TraitsMod.rollOpeningTraits(count, opts, rng);
  }
  return rollCharacterTraits(count, opts, rng);
}

export function drawMidGameTraitChoicesInApp(state, actorId = 'pc', opts = {}, rng = undefined) {
  hydrateCampaignState(state);
  return TraitsMod.drawMidGameTraitChoices(state, actorId, opts, rng);
}

export function rerollTraitDraftInApp(state, actorId = 'pc', opts = {}, rng = undefined) {
  hydrateCampaignState(state);
  return TraitsMod.rerollTraitDraft(state, actorId, opts, rng);
}

export function claimTraitDraftChoiceInApp(state, actorId = 'pc', traitId) {
  hydrateCampaignState(state);
  return TraitsMod.claimTraitDraftChoice(state, actorId, traitId);
}

export function getPendingTraitDraftInApp(state, actorId = 'pc') {
  hydrateCampaignState(state);
  if (typeof TraitsMod.getPendingTraitDraft === 'function') {
    return TraitsMod.getPendingTraitDraft(state, actorId);
  }
  return state.traitDrafts?.[actorId] || null;
}

export function setActorAutopilotInApp(state, actorId, spec = {}) {
  hydrateCampaignState(state);
  return DirectorMod.setActorAutopilot(state, actorId, spec);
}

export function generateConservativeAutopilotActionInApp(state, actorId) {
  hydrateCampaignState(state);
  return DirectorMod.generateConservativeAutopilotAction(state, actorId);
}

export function recordAwayDigestEntryInApp(state, spec = {}) {
  hydrateCampaignState(state);
  return DirectorMod.recordAwayDigestEntry(state, spec);
}

export function consumeAwayDigestInApp(state, actorId, opts = {}) {
  hydrateCampaignState(state);
  return DirectorMod.consumeAwayDigest(state, actorId, opts);
}

export { DirectorMod, EconomyMod, PresetsMod, TraitsMod, WorldMapMod };
