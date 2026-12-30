/**
 * Multiplayer Room & Authoritative Mega-Engine State Store (v2.1.0).
 * Zero external dependencies — atomic JSON persistence + .bak + snapshot backups.
 * Integrates Director Config, 22 World Presets (#1 Yunjin + #22 Werewolf), Duration Modes & Sprint Leaderboard,
 * Per-Character Gated Shops, Hybrid Sync Handshake, Scene Rollback, Trust-Gated Sheets & Deception,
 * 4,010+ Character Initial Traits, 12 Hot-Swappable Board-Game Modules, and Poker-Hand Duel Checks.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import {
  normalizeDirectorConfig,
  applyDirectorPreset,
  DEFAULT_DIRECTOR_PIN,
  verifyDirectorPin,
  setDirectorPin,
  ensureBlueprint,
  updateBlueprint,
  resetRunKeepEndings,
  normalizePartyBeats,
  normalizeCompanionDossier,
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
  ensureSquadTopology,
  applySquadSplit,
  applyCompanionDeception,
  verifyCompanionSheet,
  listVerificationOptions,
  registerCustomEvent,
  calculateRunScoreboard,
  advanceStageOrChapter,
  sampleCoCreationChips,
  reviveOrRecallCharacter,
  maskStateForPlayer,
  rollRandomEventIfDue,
  createPendingRoll,
  resolveManualRoll,
  DIRECTOR_PRESETS,
  DURATION_MODES,
  DEFAULT_SHOP_RULES,
  DEFAULT_UI_APPEARANCE,
  UI_FONT_PRESETS,
  UI_DENSITY_PRESETS,
  UI_THEME_PRESETS,
  CO_CREATION_INSPIRATION_POOLS,
  CHECK_PHASES,
  CHECK_METHODS,
  EVENT_CATEGORIES,
  DIFFICULTY_TIERS,
  REVEAL_STYLES,
  PACING_SPEED_LABELS,
  BOSS_ARCHETYPES,
  DICE_SYSTEMS,
  ROMANCE_MODES,
  PARTY_ECOLOGY_MODES,
  RESURRECTION_LAWS,
  LIFE_STATUS_META,
  ENDING_ARCHETYPES,
} from './engine-core/director-config.js';
import {
  ensureRichSystems,
  ensureCharacterShops,
  setActiveCharacterShop,
  checkShopRefreshEligibility,
  advanceWorldDay,
  grantShopCardRefreshCharge,
  grantShopConditionRefresh,
  syncWorldFrameworkToSystems,
  setCurrencyPreset,
  buyShopItem,
  sellInventoryItem,
  refreshShop,
  toggleEquipItem,
  useInventoryItem,
  drawPoker,
  discardPoker,
  shufflePoker,
  evaluatePokerHand,
  drawCard,
  playCard,
  resetDeck,
  flipCoin,
  drawFortuneStick,
  spinRoulette,
  allocateSkillPoint,
  grantProgression,
  getEffectiveSkillCatalog,
  getEffectiveItemCatalog,
  CURRENCY_PRESETS,
  SKILL_CATEGORIES,
} from './engine-core/items-economy-skills.js';
import * as worldPresetsModule from './engine-core/world-presets.js';
import {
  BOARD_GAME_MODULES,
  DEFAULT_BOARD_GAME_MODULES,
  WEREWOLF_ROLES,
  TRAIT_CATEGORIES,
  TRAIT_RARITIES,
  POKER_HAND_TIERS,
  INITIAL_CORE_TRAITS,
  getTotalTraitCount,
  getTraitById,
  searchTraits,
  rollRandomTraits,
  rollOpeningTraits,
  drawMidGameTraitChoices,
  rerollTraitDraft,
  claimTraitDraftChoice,
  getPendingTraitDraft,
  listPendingTraitDrafts,
  ensureActorTraits,
  getActorTraitEffects,
  applyCharacterTraits,
  normalizeBoardGameModules,
  toggleBoardGameModule,
  executeBoardGameModuleAction,
  assignSocialRoles,
  useWerewolfSkill,
  castSocialVote,
  resolvePokerDuelCheck,
  advanceSocialRound,
} from './engine-core/traits-werewolf.js';
import {
  ZONE_TYPES,
  FOG_STATES,
  MAP_TOPOLOGIES,
  INVITE_APPROACHES,
  ensureWorldMap,
  getWorldMapOverview,
  applyWorldMapAction,
  normalizeOffscreenNarratives,
} from './engine-core/world-map.js';

const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_SCENE_HISTORY = 10;

function nowIso() {
  return new Date().toISOString();
}

export function cleanString(value, maxLen = 200) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

export function hashSecret(secret) {
  const trimmed = typeof secret === 'string' ? secret.trim() : '';
  if (!trimmed) return '';
  return createHash('sha256').update(trimmed, 'utf8').digest('hex');
}

export function verifyHash(plainText, expectedHexHash) {
  if (!expectedHexHash) return true;
  const candidate = hashSecret(typeof plainText === 'string' ? plainText : String(plainText ?? ''));
  if (!candidate || candidate.length !== expectedHexHash.length) return false;
  try {
    return timingSafeEqual(Buffer.from(candidate, 'utf8'), Buffer.from(expectedHexHash, 'utf8'));
  } catch {
    return false;
  }
}

export function safeCompareStrings(a, b) {
  const sa = Buffer.from(String(a ?? ''), 'utf8');
  const sb = Buffer.from(String(b ?? ''), 'utf8');
  if (sa.length !== sb.length) return false;
  return timingSafeEqual(sa, sb);
}

function generateToken() {
  return randomBytes(24).toString('hex');
}

function getMaxSeq(list) {
  let max = 0;
  if (Array.isArray(list)) {
    for (const item of list) {
      const n = Number(item && item.seq);
      if (Number.isFinite(n) && n > max) max = n;
    }
  }
  return max;
}

function httpError(status, code, message, extra = {}) {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  Object.assign(err, extra);
  return err;
}

export function hydrateCampaignSystems(state) {
  if (!state || typeof state !== 'object') return state;
  if (
    state.campaign?.id === 'yunjin-wenjian'
    && !state.worldFramework
    && typeof worldPresetsModule.upgradeExistingYunjinSave === 'function'
  ) {
    worldPresetsModule.upgradeExistingYunjinSave(state);
  }
  state.directorConfig = normalizeDirectorConfig(state.directorConfig);
  state.directorConfig.boardGameModules = normalizeBoardGameModules(state.directorConfig.boardGameModules);
  if (!Array.isArray(state.customEventPool)) state.customEventPool = [];
  ensureRichSystems(state);
  ensureCharacterShops(state);
  ensureBlueprint(state);
  ensurePartyDossiers(state);
  ensurePerceivedLedger(state);
  ensureNpcBoard(state);
  ensureSquadTopology(state);
  ensureWorldMap(state);
  if (state.player) ensureActorTraits(state.player);
  if (Array.isArray(state.party)) {
    for (const m of state.party) {
      if (m) ensureActorTraits(m);
    }
  }
  if (state.scene && Array.isArray(state.scene.partyBeats)) {
    state.scene.partyBeats = normalizePartyBeats(state.scene.partyBeats, state);
  }
  if (state.scene && Array.isArray(state.scene.offscreenNarratives)) {
    state.scene.offscreenNarratives = normalizeOffscreenNarratives(state.scene.offscreenNarratives, state);
  }
  return state;
}

export function createBlankCampaignState(input = {}) {
  const now = nowIso();
  const id = `mp-${randomUUID().replace(/-/g, '').slice(0, 8)}`;
  const title = cleanString(input.title, 80) || '新建联机跑团';
  const episode = cleanString(input.episode, 60) || '第一话';
  const edition = cleanString(input.edition, 60) || 'D20 轻检定';
  const premise = cleanString(input.premise, 2000) || '';
  const storyDirection =
    cleanString(input.storyDirection, 1000)
    || '小队群像互动跑团。按在场角色、同伴自主行动与玩家抉择协同推进剧情。';

  const draft = {
    schemaVersion: 2,
    revision: 1,
    createdAt: now,
    updatedAt: now,
    campaign: {
      id,
      title,
      episode,
      edition,
      status: 'draft',
      statusLabel: '待开场',
      tagline: premise || '联机房间已就绪，等待小队集结与开场。',
      storyDirection,
    },
    scene: {
      id: 'opening',
      act: '序幕',
      title: '等待开场',
      state: '准备中',
      summary: premise || '联机房间已经建好。队友们可以先认领或新建角色卡，或由 AI 主持人锻造开场第一幕。',
      goal: '认领或创建角色卡，开启第一幕冒险。',
      context:
        '【GM 场面】小队正在集结。你可以在上方认领角色卡、在「主角与技能」中分配初始 4 点技能点、在「商店与卡牌」选购补给，或在下方输入开场行动唤醒 AI 主持人。',
      partyBeats: [],
      choices: [],
      choiceContexts: [],
      selectionMode: 'single',
    },
    player: null,
    party: [],
    clues: [],
    clock: null,
    log: [
      {
        seq: 1,
        kind: 'system',
        title: '联机房间建立',
        text: `《${title}》跑团房间已建立，巨型世界引擎已就绪。`,
        time: now,
      },
    ],
    rolls: [],
    flags: {},
    choiceHistory: [],
    ending: null,
  };

  if (input.directorPreset && DIRECTOR_PRESETS[input.directorPreset]) {
    applyDirectorPreset(draft, input.directorPreset);
  }
  return hydrateCampaignSystems(draft);
}

function normalizeCampaignState(rawState, fallbackOptions = {}) {
  if (!rawState || typeof rawState !== 'object' || Array.isArray(rawState)) {
    return createBlankCampaignState(fallbackOptions);
  }
  const cloned = structuredClone(rawState);
  const now = nowIso();
  if (!Number.isInteger(cloned.schemaVersion)) cloned.schemaVersion = 2;
  if (!Number.isInteger(cloned.revision) || cloned.revision < 0) cloned.revision = 1;
  if (!cloned.createdAt) cloned.createdAt = now;
  if (!cloned.updatedAt) cloned.updatedAt = now;

  if (!cloned.campaign || typeof cloned.campaign !== 'object' || Array.isArray(cloned.campaign)) {
    cloned.campaign = {
      id: `mp-${randomUUID().replace(/-/g, '').slice(0, 8)}`,
      title: cleanString(fallbackOptions.title, 80) || '未命名跑团',
      episode: '第一话',
      edition: '自由规则',
      status: 'playing',
      statusLabel: '进行中',
    };
  } else if (!cloned.campaign.title && fallbackOptions.title) {
    cloned.campaign.title = cleanString(fallbackOptions.title, 80);
  }

  if (!cloned.scene || typeof cloned.scene !== 'object' || Array.isArray(cloned.scene)) {
    cloned.scene = {
      id: 'scene-1',
      act: '当前',
      title: '未命名场景',
      state: '进行中',
      summary: '',
      goal: '',
      context: '',
      partyBeats: [],
      choices: [],
      choiceContexts: [],
      selectionMode: 'single',
    };
  } else {
    if (!Array.isArray(cloned.scene.choices)) cloned.scene.choices = [];
    if (!Array.isArray(cloned.scene.choiceContexts)) cloned.scene.choiceContexts = [];
    if (!Array.isArray(cloned.scene.partyBeats)) cloned.scene.partyBeats = [];
    if (cloned.scene.selectionMode !== 'multiple' && cloned.scene.selectionMode !== 'single') {
      cloned.scene.selectionMode = 'single';
    }
  }

  if (cloned.player !== null && (typeof cloned.player !== 'object' || Array.isArray(cloned.player))) {
    cloned.player = null;
  }
  if (cloned.player && !cloned.player.id) {
    cloned.player.id = 'pc';
  }
  if (!Array.isArray(cloned.party)) cloned.party = [];
  cloned.party = cloned.party
    .map((member, index) => {
      if (!member || typeof member !== 'object') return null;
      return {
        ...member,
        id: cleanString(member.id, 80) || `ally-${index + 1}`,
      };
    })
    .filter(Boolean);

  if (!Array.isArray(cloned.clues)) cloned.clues = [];
  if (!Array.isArray(cloned.log)) cloned.log = [];
  if (!Array.isArray(cloned.rolls)) cloned.rolls = [];
  if (!Array.isArray(cloned.choiceHistory)) cloned.choiceHistory = [];
  if (!cloned.flags || typeof cloned.flags !== 'object' || Array.isArray(cloned.flags)) {
    cloned.flags = {};
  }

  return hydrateCampaignSystems(cloned);
}

/**
 * Preserve unrevealed Fog-of-War `hiddenSecrets[].truth`, unexposed `deception` overlays
 * (and true items/attributes/faction if the incoming payload came from a masked player snapshot),
 * and masked `socialRole` across sync round-trips.
 */
function preserveUnrevealedSecrets(prevState, nextState) {
  if (!prevState || !nextState) return;
  if (prevState.player?.socialRole && nextState.player && !nextState.player.socialRole) {
    nextState.player.socialRole = structuredClone(prevState.player.socialRole);
  }
  if (!Array.isArray(prevState.party) || !Array.isArray(nextState.party)) {
    return;
  }
  const prevById = new Map();
  for (const pm of prevState.party) {
    if (pm && pm.id) prevById.set(pm.id, pm);
  }
  for (const nm of nextState.party) {
    if (!nm || !nm.id) continue;
    const pm = prevById.get(nm.id);
    if (!pm) continue;

    if (Array.isArray(pm.hiddenSecrets) && Array.isArray(nm.hiddenSecrets)) {
      const prevSecrets = new Map(pm.hiddenSecrets.filter((s) => s && s.id).map((s) => [s.id, s]));
      for (const ns of nm.hiddenSecrets) {
        if (!ns || !ns.id) continue;
        const ps = prevSecrets.get(ns.id);
        if (ps && !ns.revealed && !ns.truth && ps.truth) {
          ns.truth = ps.truth;
          delete ns.maskedLabel;
        }
      }
    }

    // Preserve server-side deception object if client sent back a masked player snapshot (which strips `deception`)
    if (pm.deception && !nm.deception) {
      nm.deception = structuredClone(pm.deception);
      const exposed = pm.deception.exposedAspects || {};
      if (pm.deception.active) {
        if (!exposed.items && Array.isArray(pm.items)) {
          nm.items = structuredClone(pm.items);
        }
        if (!exposed.stats) {
          if (pm.attributes && typeof pm.attributes === 'object') {
            nm.attributes = structuredClone(pm.attributes);
          }
          if (Number.isFinite(Number(pm.hp))) nm.hp = pm.hp;
          if (Number.isFinite(Number(pm.maxHp))) nm.maxHp = pm.maxHp;
        }
        if (!exposed.allegiance && pm.faction) {
          nm.faction = pm.faction;
        }
      }
    }

    // Restore trust-locked masked values if client sent masked placeholders (`"??"` or lock banners)
    if (nm.sheetLockState) {
      if (nm.sheetLockState.statsLocked && pm.attributes) {
        nm.attributes = structuredClone(pm.attributes);
        if (Number.isFinite(Number(pm.hp))) nm.hp = pm.hp;
        if (Number.isFinite(Number(pm.maxHp))) nm.maxHp = pm.maxHp;
      }
      if (nm.sheetLockState.itemsLocked && Array.isArray(pm.items)) {
        nm.items = structuredClone(pm.items);
      }
      if (nm.sheetLockState.abilitiesLocked && Array.isArray(pm.abilities)) {
        nm.abilities = structuredClone(pm.abilities);
      }
      delete nm.sheetLockState;
    }

    // Preserve masked socialRole
    if (pm.socialRole && (!nm.socialRole || nm.socialRole.masked === true || !nm.socialRole.roleId)) {
      nm.socialRole = structuredClone(pm.socialRole);
    }
  }
}

function buildCharacterCard(id, input = {}, directorConfig = null) {
  const name = cleanString(input.name, 60);
  if (!name) {
    throw httpError(400, 'CHARACTER_NAME_REQUIRED', '创建角色卡时必须填写角色姓名。');
  }
  const hasHp = input.hp !== undefined || input.maxHp !== undefined;
  const maxHpRaw = Number(input.maxHp ?? input.hp ?? 12);
  const maxHp = Number.isFinite(maxHpRaw) && maxHpRaw > 0 ? Math.trunc(maxHpRaw) : 12;
  const hpRaw = Number(input.hp ?? maxHp);
  const hp = Number.isFinite(hpRaw) ? Math.max(0, Math.min(maxHp, Math.trunc(hpRaw))) : maxHp;

  const card = {
    id,
    name,
    role: cleanString(input.role, 60),
    publicRole: cleanString(input.publicRole || input.role, 60),
    path: cleanString(input.path, 60),
    realm: cleanString(input.realm, 60),
    school: cleanString(input.school, 60),
    gender: cleanString(input.gender, 24),
    hp: hasHp ? hp : 12,
    maxHp: hasHp ? maxHp : 12,
    status: '正常',
    lifeStatus: 'active',
    conditions: [],
    skills: Array.isArray(input.skills)
      ? input.skills.map((s) => cleanString(String(s), 40)).filter(Boolean)
      : [],
    abilities: Array.isArray(input.abilities)
      ? input.abilities
          .filter((a) => a && typeof a === 'object' && cleanString(a.name, 60))
          .map((a) => ({
            name: cleanString(a.name, 60),
            ...(a.cost ? { cost: cleanString(String(a.cost), 40) } : {}),
            ...(a.text ? { text: cleanString(String(a.text), 300) } : {}),
          }))
      : [],
    items: Array.isArray(input.items)
      ? input.items.map((s) => cleanString(String(s), 60)).filter(Boolean)
      : [],
    quote: cleanString(input.quote, 200),
    note: cleanString(input.note, 500),
  };

  if (input.age !== undefined && input.age !== null && input.age !== '') {
    const ageNum = Number(input.age);
    if (Number.isFinite(ageNum) && ageNum >= 0) {
      card.age = Math.trunc(ageNum);
    }
  }

  if (input.qi !== undefined || input.maxQi !== undefined) {
    const maxQiRaw = Number(input.maxQi ?? input.qi ?? 6);
    const maxQi = Number.isFinite(maxQiRaw) && maxQiRaw >= 0 ? Math.trunc(maxQiRaw) : 6;
    const qiRaw = Number(input.qi ?? maxQi);
    const qi = Number.isFinite(qiRaw) ? Math.max(0, Math.min(maxQi, Math.trunc(qiRaw))) : maxQi;
    card.qi = qi;
    card.maxQi = maxQi;
  }

  if (Array.isArray(input.customStats)) {
    card.customStats = input.customStats
      .filter((item) => item && typeof item === 'object' && cleanString(item.label, 40) && Number.isFinite(Number(item.value)))
      .map((item) => ({
        label: cleanString(item.label, 40),
        value: Number(item.value),
        ...(Number.isFinite(Number(item.max)) ? { max: Number(item.max) } : {}),
        ...(item.hp === true ? { hp: true } : {}),
      }));
  }

  return id === 'pc' ? card : normalizeCompanionDossier(card, directorConfig);
}

function resolveActorInState(state, actorId) {
  if (!state || !actorId) return null;
  const wanted = String(actorId).trim();
  if (!wanted) return null;
  if (state.player) {
    const playerId = state.player.id || 'pc';
    if (wanted === 'pc' || wanted === playerId || wanted === state.player.name) {
      return { canonicalId: 'pc', actor: state.player };
    }
  }
  if (Array.isArray(state.party)) {
    const found = state.party.find((p) => p && (p.id === wanted || p.name === wanted));
    if (found) {
      return { canonicalId: found.id, actor: found };
    }
  }
  return null;
}

function atomicWriteJson(filePath, data, keepBak = true) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  if (keepBak && fs.existsSync(filePath)) {
    try {
      fs.copyFileSync(filePath, `${filePath}.bak`);
    } catch {
      // Non-fatal backup error
    }
  }
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.${randomInt(1000, 9999)}.tmp`;
  fs.writeFileSync(tmpPath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  try {
    fs.renameSync(tmpPath, filePath);
  } catch {
    fs.copyFileSync(tmpPath, filePath);
    try { fs.unlinkSync(tmpPath); } catch { /* ignore */ }
  }
}

function sceneSignature(scene) {
  if (!scene || typeof scene !== 'object') return '';
  return JSON.stringify({
    id: scene.id || '',
    act: scene.act || '',
    title: scene.title || '',
    summary: scene.summary || '',
    context: scene.context || '',
    choices: Array.isArray(scene.choices) ? scene.choices : [],
    selectionMode: scene.selectionMode || 'single',
  });
}

export class RoomStore {
  constructor(options = {}) {
    this.dataDir = path.resolve(options.dataDir || './data');
    this.roomsDir = path.join(this.dataDir, 'rooms');
    this.backupsDir = path.join(this.dataDir, 'backups');
    this.rooms = new Map();
    this._ensureDirs();
    this._loadPersistedRooms();
  }

  _ensureDirs() {
    fs.mkdirSync(this.roomsDir, { recursive: true });
    fs.mkdirSync(this.backupsDir, { recursive: true });
  }

  _roomFilePath(roomCode) {
    return path.join(this.roomsDir, `${roomCode}.json`);
  }

  _loadPersistedRooms() {
    let entries = [];
    try {
      entries = fs.readdirSync(this.roomsDir);
    } catch {
      return;
    }
    for (const file of entries) {
      if (!file.endsWith('.json')) continue;
      const fullPath = path.join(this.roomsDir, file);
      try {
        const raw = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
        if (!raw || typeof raw !== 'object' || typeof raw.roomCode !== 'string') continue;
        const code = raw.roomCode.toUpperCase();
        raw.roomCode = code;
        raw.gmMode = raw.gmMode === 'host-dsh' ? 'host-dsh' : 'server-engine';
        raw.state = normalizeCampaignState(raw.state, { title: raw.title });
        raw.members = Array.isArray(raw.members)
          ? raw.members.map((m) => ({
              ...m,
              online: false, // Reset transient online state on cold boot until WS/HTTP reconnects
            }))
          : [];
        raw.sessionKind = raw.sessionKind === 'multiplayer'
          ? 'multiplayer'
          : (raw.sessionKind === 'solo' ? 'solo' : (raw.members.length > 1 ? 'multiplayer' : 'solo'));
        raw.gmStatus = raw.gmStatus === 'error' || raw.gmStatus === 'done' ? raw.gmStatus : 'idle';
        raw.gmStatusDetail = typeof raw.gmStatusDetail === 'string' ? raw.gmStatusDetail : '';
        raw.lastGmError = typeof raw.lastGmError === 'string' ? raw.lastGmError : '';
        raw.lastGmAt = raw.lastGmAt || null;
        if (!raw.currentRound || typeof raw.currentRound !== 'object') {
          raw.currentRound = {
            revision: raw.state.revision,
            submissions: [],
            dispatchedAt: null,
          };
        }
        if (!Array.isArray(raw.currentRound.submissions)) {
          raw.currentRound.submissions = [];
        }
        if (raw.lastTurnBatch === undefined) raw.lastTurnBatch = null;
        if (!Array.isArray(raw.gmMessages)) raw.gmMessages = [];
        if (!Array.isArray(raw.gmChatLog)) raw.gmChatLog = [];
        if (!Array.isArray(raw.sceneHistory)) raw.sceneHistory = [];
        if (!raw.originCampaignId && raw.state?.campaign?.id) {
          raw.originCampaignId = raw.state.campaign.id;
        }
        this.rooms.set(code, raw);
      } catch {
        // Ignore corrupt files on boot
      }
    }
  }

  _persistRoom(room) {
    room.updatedAt = nowIso();
    atomicWriteJson(this._roomFilePath(room.roomCode), room, true);
  }

  persistRoomDirect(room) {
    this._persistRoom(room);
  }

  setRoomGmState(roomCode, patch = {}, options = {}) {
    const room = this.getRoomRaw(roomCode);
    if (!room) return null;
    if (patch.gmStatus !== undefined) {
      room.gmStatus = ['idle', 'running', 'done', 'error'].includes(patch.gmStatus) ? patch.gmStatus : 'idle';
    }
    if (patch.gmStatusDetail !== undefined) {
      room.gmStatusDetail = cleanString(patch.gmStatusDetail, 400);
    }
    if (patch.lastGmError !== undefined) {
      room.lastGmError = cleanString(patch.lastGmError, 600);
    }
    if (patch.lastGmAt !== undefined) {
      room.lastGmAt = patch.lastGmAt || null;
    }
    if (patch.clearPendingChoice === true) {
      if (room.state && typeof room.state === 'object') {
        delete room.state.pendingChoice;
      }
      room.lastTurnBatch = null;
      room.currentRound = {
        revision: Number.isInteger(room.state?.revision) ? room.state.revision : 0,
        submissions: [],
        dispatchedAt: null,
      };
    }
    if (options.persist !== false) {
      this._persistRoom(room);
    }
    return room;
  }

  captureSceneSnapshot(room) {
    if (!room || !room.state) return;
    if (!Array.isArray(room.sceneHistory)) room.sceneHistory = [];
    const currentSig = sceneSignature(room.state.scene);
    const lastEntry = room.sceneHistory[room.sceneHistory.length - 1];
    if (lastEntry && lastEntry.sceneSig === currentSig && lastEntry.revision === room.state.revision) {
      return;
    }
    room.sceneHistory.push({
      revision: room.state.revision || 0,
      sceneSig: currentSig,
      sceneTitle: room.state.scene?.title || '',
      capturedAt: nowIso(),
      state: structuredClone(room.state),
    });
    if (room.sceneHistory.length > MAX_SCENE_HISTORY) {
      room.sceneHistory = room.sceneHistory.slice(-MAX_SCENE_HISTORY);
    }
  }

  commitDirectStateMutation(roomCode, options = {}) {
    const room = this.requireRoom(roomCode);
    hydrateCampaignSystems(room.state);
    room.state.revision = (Number.isInteger(room.state.revision) ? room.state.revision : 0) + 1;
    room.state.updatedAt = nowIso();
    room.title = room.state.campaign?.title || room.title;

    if (options.resetRound) {
      room.currentRound = {
        revision: room.state.revision,
        submissions: [],
        dispatchedAt: null,
      };
      room.lastTurnBatch = null;
    } else if (room.currentRound && !room.currentRound.dispatchedAt) {
      room.currentRound.revision = room.state.revision;
    }
    this._persistRoom(room);
    return room;
  }

  getMaskedState(room, options = {}) {
    if (!room || !room.state) return null;
    const viewMode = (options.viewMode === 'director' || options.gmView === true) ? 'director' : 'player';
    const viewerId = cleanString(options.viewerId || 'pc', 60) || 'pc';
    const masked = maskStateForPlayer(room.state, {
      viewerId,
      viewMode,
      gmView: viewMode === 'director',
    });
    // Attach dynamic skill, perspective-isolated shop eligibility, verification, trait draft & map metadata
    const effSkills = getEffectiveSkillCatalog(room.state);
    const shopEligibility = {};
    const actorIds = viewMode === 'director'
      ? ['pc', ...(Array.isArray(room.state.party) ? room.state.party.map((m) => m && m.id).filter(Boolean) : [])]
      : [viewerId];
    for (const aid of actorIds) {
      try {
        shopEligibility[aid] = checkShopRefreshEligibility(room.state, aid);
      } catch { /* ignore */ }
    }
    let verificationOptions = null;
    try {
      verificationOptions = listVerificationOptions(room.state);
    } catch { /* ignore */ }
    let worldMapOverview = null;
    try {
      worldMapOverview = getWorldMapOverview(room.state);
    } catch { /* ignore */ }
    const pendingTraitDraft = getPendingTraitDraft(room.state, viewerId);
    const awayDigestCount = Array.isArray(room.state.awayDigests?.[viewerId])
      ? room.state.awayDigests[viewerId].length
      : 0;

    masked._catalogMeta = {
      viewMode,
      viewerId,
      skills: Array.isArray(effSkills) ? effSkills : (Array.isArray(effSkills?.skills) ? effSkills.skills : []),
      skillCategories: Array.isArray(effSkills?.categories) ? effSkills.categories : SKILL_CATEGORIES,
      pokerEvaluation: room.state.randomizers?.poker?.hand
        ? evaluatePokerHand(room.state.randomizers.poker.hand)
        : null,
      shopEligibility,
      verificationOptions,
      worldMapOverview,
      pendingTraitDraft,
      pendingTraitDrafts: viewMode === 'director' ? listPendingTraitDrafts(room.state) : (pendingTraitDraft ? [pendingTraitDraft] : []),
      awayDigestCount,
      autopilot: room.state.autopilot || {},
      totalTraitCount: getTotalTraitCount(),
      openingCoreTraitCount: Array.isArray(INITIAL_CORE_TRAITS) ? INITIAL_CORE_TRAITS.length : 0,
    };
    return masked;
  }

  getEngineMetadata() {
    const presets = typeof worldPresetsModule.listPresetSummaries === 'function'
      ? worldPresetsModule.listPresetSummaries()
      : [];
    return {
      defaultPresetId: worldPresetsModule.DEFAULT_PRESET_ID || 'yunjin-wenjian',
      presets,
      coCreationInspirations: worldPresetsModule.CO_CREATION_INSPIRATIONS || CO_CREATION_INSPIRATION_POOLS,
      directorPresets: DIRECTOR_PRESETS,
      durationModes: DURATION_MODES,
      defaultShopRules: DEFAULT_SHOP_RULES,
      defaultUiAppearance: DEFAULT_UI_APPEARANCE,
      uiFontPresets: UI_FONT_PRESETS,
      uiDensityPresets: UI_DENSITY_PRESETS,
      uiThemePresets: UI_THEME_PRESETS,
      boardGameModules: BOARD_GAME_MODULES,
      werewolfRoles: WEREWOLF_ROLES,
      traitCategories: TRAIT_CATEGORIES,
      traitRarities: TRAIT_RARITIES,
      totalTraitCount: getTotalTraitCount(),
      checkPhases: CHECK_PHASES,
      checkMethods: CHECK_METHODS,
      pokerHandTiers: POKER_HAND_TIERS,
      mapMeta: {
        zoneTypes: ZONE_TYPES,
        fogStates: FOG_STATES,
        mapTopologies: MAP_TOPOLOGIES,
        inviteApproaches: INVITE_APPROACHES,
      },
      eventCategories: EVENT_CATEGORIES,
      difficultyTiers: DIFFICULTY_TIERS,
      revealStyles: REVEAL_STYLES,
      pacingSpeedLabels: PACING_SPEED_LABELS,
      bossArchetypes: BOSS_ARCHETYPES,
      diceSystems: DICE_SYSTEMS,
      romanceModes: ROMANCE_MODES,
      partyEcologyModes: PARTY_ECOLOGY_MODES,
      resurrectionLaws: RESURRECTION_LAWS,
      lifeStatusMeta: LIFE_STATUS_META,
      endingArchetypes: ENDING_ARCHETYPES,
      currencyPresets: CURRENCY_PRESETS,
      skillCategories: SKILL_CATEGORIES,
    };
  }

  searchTraitsCatalog(options = {}) {
    const res = searchTraits(options);
    return {
      ok: true,
      totalCount: getTotalTraitCount(),
      categories: TRAIT_CATEGORIES,
      rarities: TRAIT_RARITIES,
      ...res,
    };
  }

  listPresets() {
    if (typeof worldPresetsModule.listPresetSummaries === 'function') {
      return worldPresetsModule.listPresetSummaries();
    }
    return [];
  }

  _generateRoomCode(preferredCode = '') {
    const cleanPreferred = cleanString(preferredCode, 12).toUpperCase();
    if (/^[A-Z0-9]{6}$/.test(cleanPreferred) && !this.rooms.has(cleanPreferred)) {
      return cleanPreferred;
    }
    for (let attempt = 0; attempt < 200; attempt += 1) {
      let code = '';
      for (let i = 0; i < 6; i += 1) {
        code += ROOM_CODE_ALPHABET[randomInt(0, ROOM_CODE_ALPHABET.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
    throw httpError(500, 'ROOM_CODE_EXHAUSTED', '无法生成唯一房间码，请稍后重试。');
  }

  getRoomRaw(roomCode) {
    if (typeof roomCode !== 'string') return null;
    return this.rooms.get(roomCode.trim().toUpperCase()) || null;
  }

  requireRoom(roomCode) {
    const room = this.getRoomRaw(roomCode);
    if (!room) {
      throw httpError(404, 'ROOM_NOT_FOUND', `找不到房间 ${cleanString(roomCode, 16).toUpperCase() || ''}。`);
    }
    return room;
  }

  findMemberByToken(room, token) {
    if (!room || typeof token !== 'string' || !token.trim()) return null;
    const clean = token.trim();
    return room.members.find((m) => m.playerToken && safeCompareStrings(m.playerToken, clean)) || null;
  }

  toPublicMember(room, member) {
    const submittedIds = new Set((room.currentRound?.submissions || []).map((s) => s.clientId));
    const resolved = member.claimedActorId ? resolveActorInState(room.state, member.claimedActorId) : null;
    return {
      clientId: member.clientId,
      nickname: member.nickname,
      role: member.role,
      claimedActorId: member.claimedActorId || null,
      claimedActorName: resolved ? (resolved.actor.name || resolved.canonicalId) : '',
      online: Boolean(member.online),
      ready: submittedIds.has(member.clientId),
      joinedAt: member.joinedAt,
      lastSeenAt: member.lastSeenAt || member.joinedAt,
    };
  }

  toPublicRoom(room) {
    const state = room.state || {};
    const hostMember = room.members.find((m) => m.clientId === room.hostClientId)
      || room.members.find((m) => m.role === 'host')
      || null;
    const onlineCount = room.members.filter((m) => m.online).length;
    const duration = state.directorConfig?.duration || {};
    return {
      roomCode: room.roomCode,
      originCampaignId: room.originCampaignId || state.campaign?.id || '',
      title: state.campaign?.title || room.title || '未命名跑团',
      episode: state.campaign?.episode || '',
      edition: state.campaign?.edition || '',
      presetId: room.presetId || state.campaign?.presetId || '',
      durationMode: duration.mode || 'feature-4h',
      durationLabel: duration.label || DURATION_MODES[duration.mode]?.label || '🎬 3–5h 黄金单话剧场',
      hasPin: Boolean(room.pinHash),
      sessionKind: room.sessionKind === 'multiplayer' ? 'multiplayer' : 'solo',
      turnMode: room.turnMode === 'instant' ? 'instant' : 'all-ready',
      gmMode: room.gmMode === 'host-dsh' ? 'host-dsh' : 'server-engine',
      gmRunning: room.gmStatus === 'running',
      gmStatus: room.gmStatus || 'idle',
      gmStatusDetail: room.gmStatusDetail || '',
      lastGmError: room.lastGmError || '',
      lastGmAt: room.lastGmAt || null,
      hostClientId: room.hostClientId,
      hostNickname: hostMember ? hostMember.nickname : '',
      hostOnline: Boolean(hostMember && hostMember.online),
      playerCount: room.members.length,
      onlineCount,
      revision: Number.isInteger(state.revision) ? state.revision : 0,
      sceneTitle: state.scene?.title || '',
      sceneAct: state.scene?.act || '',
      sceneHistoryCount: Array.isArray(room.sceneHistory) ? room.sceneHistory.length : 0,
      hasPendingRoll: Boolean(state.pendingRoll),
      hasPendingChoice: Boolean(state.pendingChoice || room.lastTurnBatch),
      members: room.members.map((m) => this.toPublicMember(room, m)),
      currentRound: {
        revision: room.currentRound?.revision ?? (state.revision || 0),
        submissions: (room.currentRound?.submissions || []).map((s) => ({
          clientId: s.clientId,
          nickname: s.nickname,
          actorId: s.actorId || null,
          actorName: s.actorName || '',
          indexes: Array.isArray(s.indexes) ? s.indexes : [],
          texts: Array.isArray(s.texts) ? s.texts : [],
          custom: s.custom || '',
          submittedAt: s.submittedAt,
        })),
        dispatchedAt: room.currentRound?.dispatchedAt || null,
      },
      lastTurnBatch: room.lastTurnBatch || null,
      gmChatLog: Array.isArray(room.gmChatLog) ? room.gmChatLog.slice(-25) : [],
      createdAt: room.createdAt,
      updatedAt: room.updatedAt,
    };
  }

  toRoomSummary(room) {
    const pub = this.toPublicRoom(room);
    return {
      roomCode: pub.roomCode,
      originCampaignId: pub.originCampaignId,
      title: pub.title,
      episode: pub.episode,
      edition: pub.edition,
      presetId: pub.presetId,
      durationMode: pub.durationMode,
      durationLabel: pub.durationLabel,
      hasPin: pub.hasPin,
      sessionKind: pub.sessionKind,
      hostNickname: pub.hostNickname,
      hostOnline: pub.hostOnline,
      turnMode: pub.turnMode,
      gmMode: pub.gmMode,
      gmRunning: pub.gmRunning,
      gmStatus: pub.gmStatus,
      lastGmError: pub.lastGmError,
      playerCount: pub.playerCount,
      onlineCount: pub.onlineCount,
      revision: pub.revision,
      sceneTitle: pub.sceneTitle,
      updatedAt: pub.updatedAt,
    };
  }

  getStats() {
    let onlineCount = 0;
    for (const room of this.rooms.values()) {
      for (const m of room.members) {
        if (m.online) onlineCount += 1;
      }
    }
    return {
      roomCount: this.rooms.size,
      onlineCount,
    };
  }

  listRooms() {
    return Array.from(this.rooms.values())
      .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')))
      .map((room) => this.toRoomSummary(room));
  }

  createRoom(input = {}) {
    const nickname = cleanString(input.nickname, 40);
    if (!nickname) {
      throw httpError(400, 'NICKNAME_REQUIRED', '创建房间必须提供房主昵称（nickname）。');
    }
    const clientId = cleanString(input.clientId, 80) || `client-${randomUUID().slice(0, 12)}`;
    const turnMode = input.turnMode === 'instant' ? 'instant' : 'all-ready';
    const gmMode = input.gmMode === 'host-dsh' ? 'host-dsh' : 'server-engine';
    const pinHash = input.pin ? hashSecret(String(input.pin)) : '';
    const presetId = cleanString(input.presetId, 80);

    let state;
    if (presetId && typeof worldPresetsModule.instantiatePresetCampaign === 'function') {
      const instantiated = worldPresetsModule.instantiatePresetCampaign(presetId, {
        title: input.title,
        episode: input.episode,
        playerName: input.playerName,
        storyDirection: input.storyDirection,
        durationMode: input.durationMode,
        boardGameModules: input.boardGameModules,
      });
      state = normalizeCampaignState(instantiated, { title: input.title });
    } else {
      state = normalizeCampaignState(input.state, {
        title: input.title,
        episode: input.episode,
        edition: input.edition,
        premise: input.premise,
        storyDirection: input.storyDirection,
        directorPreset: input.directorPreset,
      });
      if (input.durationMode && DURATION_MODES[input.durationMode]) {
        applyDirectorPreset(state, { duration: { mode: input.durationMode } });
      }
      if (input.boardGameModules && typeof input.boardGameModules === 'object') {
        state.directorConfig.boardGameModules = normalizeBoardGameModules({
          ...(state.directorConfig.boardGameModules || {}),
          ...input.boardGameModules,
        });
      }
    }

    if (Array.isArray(input.initialTraits) && input.initialTraits.length > 0 && state.player) {
      applyCharacterTraits(state, 'pc', input.initialTraits, { replace: false });
    } else if (input.initialTraits && typeof input.initialTraits === 'object') {
      for (const [actorKey, traitIds] of Object.entries(input.initialTraits)) {
        if (Array.isArray(traitIds) && traitIds.length > 0) {
          try {
            applyCharacterTraits(state, actorKey, traitIds, { replace: false });
          } catch { /* ignore unknown actor */ }
        }
      }
    }

    const roomCode = this._generateRoomCode(input.preferredRoomCode);
    const now = nowIso();
    const playerToken = generateToken();
    const originCampaignId = cleanString(input.originCampaignId || state.campaign?.id || '', 100);

    const hostMember = {
      clientId,
      nickname,
      role: 'host',
      playerToken,
      claimedActorId: (presetId || state.player) && state.player ? 'pc' : null,
      online: true,
      joinedAt: now,
      lastSeenAt: now,
    };

    const room = {
      roomCode,
      originCampaignId,
      title: state.campaign?.title || cleanString(input.title, 80) || '新建联机跑团',
      presetId: presetId || state.campaign?.presetId || '',
      pinHash,
      sessionKind: (input.sessionKind === 'multiplayer' || input.mode === 'multiplayer') ? 'multiplayer' : 'solo',
      turnMode,
      gmMode,
      gmStatus: 'idle',
      gmStatusDetail: '',
      lastGmError: '',
      lastGmAt: null,
      hostClientId: clientId,
      members: [hostMember],
      state,
      sceneHistory: [],
      currentRound: {
        revision: state.revision,
        submissions: [],
        dispatchedAt: null,
      },
      lastTurnBatch: null,
      gmMessages: [],
      gmChatLog: [],
      createdAt: now,
      updatedAt: now,
    };

    this.rooms.set(roomCode, room);
    this._persistRoom(room);

    return {
      roomCode,
      playerToken,
      clientId,
      role: 'host',
      member: this.toPublicMember(room, hostMember),
      room: this.toPublicRoom(room),
      state: this.getMaskedState(room),
    };
  }

  joinRoom(roomCode, input = {}) {
    const room = this.requireRoom(roomCode);
    const tokenCandidate = cleanString(input.playerToken, 128);
    const clientIdCandidate = cleanString(input.clientId, 80);
    const nicknameCandidate = cleanString(input.nickname, 40);

    let member = tokenCandidate ? this.findMemberByToken(room, tokenCandidate) : null;

    if (room.pinHash && !member) {
      const providedPin = input.pin !== undefined && input.pin !== null ? String(input.pin) : '';
      if (!verifyHash(providedPin, room.pinHash)) {
        throw httpError(403, 'PIN_INVALID', '房间口令（PIN）不正确。');
      }
    }

    if (!member && clientIdCandidate) {
      member = room.members.find((m) => m.clientId === clientIdCandidate) || null;
    }

    const now = nowIso();
    let awayDigest = null;
    if (member) {
      if (nicknameCandidate) member.nickname = nicknameCandidate;
      if (clientIdCandidate && !room.members.some((m) => m !== member && m.clientId === clientIdCandidate)) {
        const oldId = member.clientId;
        member.clientId = clientIdCandidate;
        if (room.hostClientId === oldId) room.hostClientId = clientIdCandidate;
      }
      member.online = true;
      member.lastSeenAt = now;
      if (member.claimedActorId) {
        try {
          const consumed = consumeAwayDigest(room.state, member.claimedActorId, { disableAutopilot: true });
          if (consumed && Array.isArray(consumed.entries) && consumed.entries.length > 0) {
            awayDigest = consumed;
          }
        } catch { /* ignore */ }
      }
    } else {
      if (!nicknameCandidate) {
        throw httpError(400, 'NICKNAME_REQUIRED', '加入房间必须填写昵称（nickname）。');
      }
      const clientId = clientIdCandidate || `client-${randomUUID().slice(0, 12)}`;
      member = {
        clientId,
        nickname: nicknameCandidate,
        role: 'player',
        playerToken: generateToken(),
        claimedActorId: null,
        online: true,
        joinedAt: now,
        lastSeenAt: now,
      };
      room.members.push(member);
      if (input.isSoloDeviceSync !== true && room.members.length > 1) {
        room.sessionKind = 'multiplayer';
      }
    }

    this._persistRoom(room);
    return {
      roomCode: room.roomCode,
      playerToken: member.playerToken,
      role: member.role,
      member: this.toPublicMember(room, member),
      awayDigest,
      room: this.toPublicRoom(room),
      state: this.getMaskedState(room, { viewerId: member.claimedActorId || 'pc', viewMode: 'player' }),
    };
  }

  leaveRoom(roomCode, playerToken, options = {}) {
    const room = this.requireRoom(roomCode);
    const member = this.findMemberByToken(room, playerToken);
    if (!member) {
      throw httpError(401, 'UNAUTHORIZED', '无效的玩家凭证（x-player-token）。');
    }
    const leavingClientId = member.clientId;
    if (member.claimedActorId && room.members.length > 1) {
      try {
        setActorAutopilot(room.state, member.claimedActorId, {
          enabled: true,
          style: 'conservative',
          ownerClientId: member.clientId,
          ownerNickname: member.nickname,
          reason: '玩家离席，已自动开启稳妥保守 AI 托管',
        });
      } catch { /* ignore */ }
    }
    if (member.role === 'host' || member.clientId === room.hostClientId || options.markOfflineOnly || options.keepSlotForAutopilot) {
      member.online = false;
      member.lastSeenAt = nowIso();
    } else {
      room.members = room.members.filter((m) => m.clientId !== leavingClientId);
      room.currentRound.submissions = (room.currentRound.submissions || []).filter(
        (s) => s.clientId !== leavingClientId,
      );
    }
    this._persistRoom(room);
    return {
      leftClientId: leavingClientId,
      room: this.toPublicRoom(room),
    };
  }

  setMemberOnline(roomCode, clientId, online) {
    const room = this.getRoomRaw(roomCode);
    if (!room) return null;
    const member = room.members.find((m) => m.clientId === clientId);
    if (!member) return null;
    const nextOnline = Boolean(online);
    const changed = Boolean(member.online) !== nextOnline;
    member.online = nextOnline;
    member.lastSeenAt = nowIso();
    let awayDigest = null;
    if (changed && member.claimedActorId) {
      if (!nextOnline && room.members.length > 1) {
        try {
          setActorAutopilot(room.state, member.claimedActorId, {
            enabled: true,
            style: 'conservative',
            ownerClientId: member.clientId,
            ownerNickname: member.nickname,
            reason: '玩家离线暂离，已切入稳妥保守 AI 托管',
          });
        } catch { /* ignore */ }
      } else if (nextOnline) {
        try {
          const consumed = consumeAwayDigest(room.state, member.claimedActorId, { disableAutopilot: true });
          if (consumed && Array.isArray(consumed.entries) && consumed.entries.length > 0) {
            awayDigest = consumed;
          }
        } catch { /* ignore */ }
      }
    }
    if (changed) {
      this._persistRoom(room);
    }
    return { changed, awayDigest, room: this.toPublicRoom(room) };
  }

  claimCharacter(roomCode, playerToken, body = {}) {
    const room = this.requireRoom(roomCode);
    const member = this.findMemberByToken(room, playerToken);
    if (!member) {
      throw httpError(401, 'UNAUTHORIZED', '无效的玩家凭证（x-player-token）。');
    }

    let stateModified = false;
    const now = nowIso();

    if (body.createCharacter && typeof body.createCharacter === 'object' && !Array.isArray(body.createCharacter)) {
      let targetActorId;
      if (!room.state.player) {
        targetActorId = 'pc';
        room.state.player = buildCharacterCard('pc', body.createCharacter, room.state.directorConfig);
      } else {
        let candidateId = '';
        for (let i = 0; i < 20; i += 1) {
          const next = `ally-${randomUUID().replace(/-/g, '').slice(0, 6)}`;
          if (!room.state.party.some((p) => p.id === next)) {
            candidateId = next;
            break;
          }
        }
        targetActorId = candidateId || `ally-${Date.now()}`;
        const created = buildCharacterCard(targetActorId, body.createCharacter, room.state.directorConfig);
        room.state.party.push(created);
      }

      hydrateCampaignSystems(room.state);
      room.state.revision = (Number.isInteger(room.state.revision) ? room.state.revision : 0) + 1;
      room.state.updatedAt = now;
      if (!room.currentRound.dispatchedAt) {
        room.currentRound.revision = room.state.revision;
      }
      member.claimedActorId = targetActorId;
      stateModified = true;
    } else if (body.actorId === null || body.actorId === '') {
      member.claimedActorId = null;
    } else if (typeof body.actorId === 'string') {
      const resolved = resolveActorInState(room.state, body.actorId);
      if (!resolved) {
        throw httpError(404, 'ACTOR_NOT_FOUND', `存档中不存在角色「${cleanString(body.actorId, 40)}」。`);
      }
      const conflict = room.members.find(
        (m) =>
          m.clientId !== member.clientId
          && m.claimedActorId
          && (
            m.claimedActorId === resolved.canonicalId
            || (resolved.canonicalId === 'pc' && room.state.player && m.claimedActorId === room.state.player.id)
          ),
      );
      if (conflict) {
        throw httpError(409, 'ACTOR_TAKEN', `该角色已被队友「${conflict.nickname}」认领。`);
      }
      member.claimedActorId = resolved.canonicalId;
    } else {
      throw httpError(400, 'INVALID_CLAIM_BODY', '请提供 actorId 或 createCharacter。');
    }

    const pendingSub = (room.currentRound.submissions || []).find((s) => s.clientId === member.clientId);
    if (pendingSub) {
      const resolved = member.claimedActorId ? resolveActorInState(room.state, member.claimedActorId) : null;
      pendingSub.actorId = member.claimedActorId || null;
      pendingSub.actorName = resolved ? (resolved.actor.name || resolved.canonicalId) : '';
    }

    member.lastSeenAt = now;
    this._persistRoom(room);

    return {
      stateModified,
      claimedActorId: member.claimedActorId,
      room: this.toPublicRoom(room),
      state: this.getMaskedState(room),
    };
  }

  _shouldAutoDispatch(room) {
    const submissions = room.currentRound?.submissions || [];
    if (submissions.length === 0) return false;
    if (room.turnMode === 'instant') return true;

    const submittedIds = new Set(submissions.map((s) => s.clientId));
    const onlineMembers = room.members.filter((m) => m.online);
    const onlineClaimed = onlineMembers.filter((m) => Boolean(m.claimedActorId));

    if (onlineClaimed.length > 0) {
      return onlineClaimed.every((m) => submittedIds.has(m.clientId));
    }

    const onlineNonHost = onlineMembers.filter((m) => m.role !== 'host' && m.clientId !== room.hostClientId);
    if (onlineNonHost.length > 0) {
      return onlineNonHost.every((m) => submittedIds.has(m.clientId));
    }

    return onlineMembers.length > 0 ? onlineMembers.every((m) => submittedIds.has(m.clientId)) : true;
  }

  _dispatchCurrentRound(room) {
    const submissions = (room.currentRound?.submissions || []).map((s) => ({ ...s }));
    if (submissions.length === 0) {
      throw httpError(400, 'NO_SUBMISSIONS', '当前没有待结算的玩家行动。');
    }

    const now = nowIso();
    const state = room.state;
    const scene = state.scene || {};

    // Auto-append conservative AI autopilot actions for away/offline claimed characters
    if (state.autopilot && typeof state.autopilot === 'object') {
      const submittedActorIds = new Set(submissions.map((s) => s.actorId).filter(Boolean));
      for (const [aid, ap] of Object.entries(state.autopilot)) {
        if (!ap || !ap.enabled || submittedActorIds.has(aid)) continue;
        try {
          const autoAct = generateConservativeAutopilotAction(state, aid);
          const resolved = resolveActorInState(state, aid);
          const actorName = resolved ? (resolved.actor.name || aid) : aid;
          submissions.push({
            clientId: ap.ownerClientId || `autopilot-${aid}`,
            nickname: `${ap.ownerNickname || actorName}（🤖稳妥托管）`,
            actorId: aid,
            actorName,
            indexes: [],
            texts: [],
            custom: autoAct?.actionText || autoAct?.summary || '保持稳妥防卫、保护队友并节省资源。',
            autopilot: true,
            submittedAt: now,
          });
          recordAwayDigestEntry(state, {
            actorId: aid,
            sceneTitle: scene.title || '',
            summary: `小队在「${scene.title || '当前场景'}」推进了一拍行动。`,
            actorAction: autoAct?.actionText || autoAct?.summary || '稳妥保守托管行动',
          });
        } catch { /* ignore */ }
      }
    }

    const turnBatch = {
      batchId: randomUUID(),
      roomCode: room.roomCode,
      revision: state.revision,
      act: scene.act || '',
      sceneTitle: scene.title || '',
      submissions,
      dispatchedAt: now,
    };

    const summaryParts = submissions.map((sub) => {
      const who = sub.actorName ? `${sub.nickname}（${sub.actorName}）` : sub.nickname;
      const choiceText = Array.isArray(sub.texts) && sub.texts.length > 0
        ? (
            sub.texts.length === 1
              ? sub.texts[0]
              : sub.texts.map((t, idx) => `${(sub.indexes[idx] ?? idx) + 1}. ${t}`).join('；')
          )
        : '';
      const actionDesc = [choiceText, sub.custom ? `自定义：${sub.custom}` : ''].filter(Boolean).join('；');
      return `${who}：${actionDesc}`;
    });

    if (!Array.isArray(state.choiceHistory)) state.choiceHistory = [];
    const seq = getMaxSeq(state.choiceHistory) + 1;
    const historyEntry = {
      id: `choice-${String(seq).padStart(3, '0')}`,
      seq,
      batchId: turnBatch.batchId,
      sceneId: scene.id || '',
      act: scene.act || '',
      sceneTitle: scene.title || '',
      index: null,
      indexes: [],
      selected: [],
      submissions,
      text: summaryParts.join(' ｜ '),
      custom: '',
      choiceContext: '',
      context: typeof scene.context === 'string' ? scene.context : '',
      source: 'multiplayer',
      time: now,
    };
    state.choiceHistory.push(historyEntry);
    state.pendingChoice = { ...historyEntry, atRevision: state.revision };
    state.updatedAt = now;

    room.lastTurnBatch = turnBatch;
    room.currentRound = {
      revision: state.revision,
      submissions: [],
      dispatchedAt: now,
    };

    this._persistRoom(room);
    return turnBatch;
  }

  submitAction(roomCode, playerToken, body = {}) {
    const room = this.requireRoom(roomCode);
    const member = this.findMemberByToken(room, playerToken);
    if (!member) {
      throw httpError(401, 'UNAUTHORIZED', '无效的玩家凭证（x-player-token）。');
    }

    const state = room.state;
    if (body.revision === undefined || Number(body.revision) !== state.revision) {
      throw httpError(409, 'CHOICE_STALE', '场景或存档已更新，请刷新后再提交行动。', {
        currentRevision: state.revision,
      });
    }

    const scene = state.scene || {};
    const sceneChoices = Array.isArray(scene.choices) ? scene.choices : [];
    const selectionMode = scene.selectionMode === 'multiple' ? 'multiple' : 'single';

    let rawIndexes = [];
    if (Array.isArray(body.indexes)) {
      rawIndexes = body.indexes.slice();
    } else if (body.index !== undefined && body.index !== null) {
      rawIndexes = [body.index];
    }

    const indexes = rawIndexes.map((v) => Number(v));
    if (indexes.some((v) => !Number.isInteger(v) || v < 0 || v >= sceneChoices.length)) {
      throw httpError(409, 'CHOICE_STALE', '所选选项已不在当前场景中，请刷新面板。');
    }
    if (new Set(indexes).size !== indexes.length) {
      throw httpError(400, 'CHOICE_DUPLICATE', '同一个选项不能重复选择。');
    }
    if (selectionMode === 'single' && indexes.length > 1) {
      throw httpError(400, 'CHOICE_MODE_SINGLE', '当前场景只能单选一个选项。');
    }

    if (Array.isArray(body.texts) && body.texts.length > 0) {
      if (
        body.texts.length !== indexes.length
        || indexes.some((idx, pos) => body.texts[pos] !== sceneChoices[idx])
      ) {
        throw httpError(409, 'CHOICE_STALE', '选项文字已变化，请刷新后再选。');
      }
    }

    const texts = indexes.map((idx) => sceneChoices[idx]);
    const custom = typeof body.custom === 'string' ? body.custom.trim() : '';
    if (custom.length > 2000) {
      throw httpError(400, 'CHOICE_CUSTOM_TOO_LONG', '自定义行动最多 2000 字。');
    }
    if (indexes.length === 0 && !custom) {
      throw httpError(400, 'CHOICE_EMPTY', '请至少选择一个选项，或填写一句自定义行动。');
    }

    const now = nowIso();
    member.online = true;
    member.lastSeenAt = now;

    const resolvedActor = member.claimedActorId ? resolveActorInState(state, member.claimedActorId) : null;
    const submission = {
      clientId: member.clientId,
      nickname: member.nickname,
      actorId: member.claimedActorId || null,
      actorName: resolvedActor ? (resolvedActor.actor.name || resolvedActor.canonicalId) : '',
      indexes,
      texts,
      custom,
      submittedAt: now,
    };

    if (!room.currentRound || room.currentRound.revision !== state.revision) {
      room.currentRound = {
        revision: state.revision,
        submissions: [],
        dispatchedAt: null,
      };
    }

    const existingIdx = room.currentRound.submissions.findIndex((s) => s.clientId === member.clientId);
    if (existingIdx >= 0) {
      room.currentRound.submissions[existingIdx] = submission;
    } else {
      room.currentRound.submissions.push(submission);
    }

    let turnBatch = null;
    if (this._shouldAutoDispatch(room)) {
      turnBatch = this._dispatchCurrentRound(room);
    } else {
      this._persistRoom(room);
    }

    return {
      dispatched: Boolean(turnBatch),
      turnBatch,
      room: this.toPublicRoom(room),
      state: this.getMaskedState(room),
    };
  }

  /**
   * Manual Visual Roll endpoint (`POST /api/rooms/:code/roll`):
   * Supports `action` OR `subAction` (`create`, `cancel`, `reroll`, `confirm`, `confirm-wakeup`),
   * `dispatchToGm` OR `autoWakeGm`, and returns both `roll` and `rollResult` for cross-client compatibility.
   */
  rollManualAction(roomCode, playerToken, body = {}) {
    const room = this.requireRoom(roomCode);
    const member = this.findMemberByToken(room, playerToken);
    if (!member) {
      throw httpError(401, 'UNAUTHORIZED', '无效的玩家凭证（x-player-token）。');
    }

    hydrateCampaignSystems(room.state);
    const resolvedActor = member.claimedActorId ? resolveActorInState(room.state, member.claimedActorId) : null;
    const defaultActorName = resolvedActor
      ? (resolvedActor.actor.name || resolvedActor.canonicalId)
      : (room.state.player?.name || member.nickname || '主角');

    const rawAction = cleanString(body.action || body.subAction, 40).toLowerCase().replace(/_/g, '-');
    let rollResult = null;
    let turnBatch = null;

    if (rawAction === 'create' || body.createOnly === true) {
      const pending = createPendingRoll(room.state, {
        actor: cleanString(body.actor, 60) || defaultActorName,
        label: cleanString(body.label, 80) || '现场检定',
        dc: Number.isFinite(Number(body.dc)) ? Math.trunc(Number(body.dc)) : undefined,
        skillId: cleanString(body.skillId, 60) || undefined,
        mode: body.mode || 'normal',
        checkPhase: cleanString(body.checkPhase, 40) || undefined,
        checkMethod: cleanString(body.checkMethod, 40) || undefined,
        handSize: Number.isFinite(Number(body.handSize)) ? Math.trunc(Number(body.handSize)) : undefined,
        opponentDifficulty: cleanString(body.opponentDifficulty, 40) || undefined,
        expression: cleanString(body.expression, 40) || undefined,
        stakesSuccess: cleanString(body.stakesSuccess, 200) || undefined,
        stakesFail: cleanString(body.stakesFail, 200) || undefined,
      });
      this.commitDirectStateMutation(roomCode, { resetRound: false });
      return {
        ok: true,
        action: 'create',
        pendingRoll: pending,
        roll: null,
        rollResult: null,
        dispatched: false,
        turnBatch: null,
        room: this.toPublicRoom(room),
        state: this.getMaskedState(room),
      };
    }

    if (rawAction === 'cancel') {
      room.state.pendingRoll = null;
      this.commitDirectStateMutation(roomCode, { resetRound: false });
      return {
        ok: true,
        action: 'cancel',
        pendingRoll: null,
        roll: null,
        rollResult: null,
        dispatched: false,
        turnBatch: null,
        room: this.toPublicRoom(room),
        state: this.getMaskedState(room),
      };
    }

    const isConfirm = rawAction === 'confirm' || rawAction === 'confirm-wakeup';
    const isReroll = rawAction === 'reroll' || Boolean(body.reroll);
    const effectiveMethod = cleanString(
      body.checkMethod || room.state.pendingRoll?.checkMethod || 'dice',
      40,
    ).toLowerCase();

    if (isConfirm) {
      rollResult =
        room.state.lastManualRoll
        || (Array.isArray(room.state.rolls) && room.state.rolls[room.state.rolls.length - 1])
        || null;
      if (!rollResult && !(typeof body.followupPrompt === 'string' && body.followupPrompt.trim())) {
        throw httpError(400, 'NO_ROLL_TO_CONFIRM', '当前没有待确认的手动掷骰结果。');
      }
    } else if (effectiveMethod === 'poker_duel' && !isReroll) {
      try {
        const duel = resolvePokerDuelCheck(room.state, {
          actorId: member.claimedActorId || 'pc',
          handSize: Number.isFinite(Number(body.handSize))
            ? Math.trunc(Number(body.handSize))
            : (room.state.pendingRoll?.handSize || 5),
          swapIndices: Array.isArray(body.swapIndices) ? body.swapIndices : [],
          opponentDifficulty: cleanString(
            body.opponentDifficulty || room.state.pendingRoll?.opponentDifficulty || 'normal',
            40,
          ),
          checkPhase: cleanString(body.checkPhase || room.state.pendingRoll?.checkPhase || 'mid_exchange', 40),
          label: cleanString(body.label || room.state.pendingRoll?.label || '扑克比手牌对决', 80),
        });
        const seq = getMaxSeq(room.state.rolls) + 1;
        const playerTier = duel.playerRank?.tier ?? duel.playerRank?.score ?? 0;
        const oppTier = duel.opponentRank?.tier ?? duel.opponentRank?.score ?? 0;
        rollResult = {
          seq,
          actor: cleanString(body.actor, 60) || defaultActorName,
          label: cleanString(body.label || room.state.pendingRoll?.label || '♠ 扑克比手牌对决', 80),
          checkPhase: duel.checkPhase || cleanString(body.checkPhase, 40) || 'mid_exchange',
          checkMethod: 'poker_duel',
          total: playerTier,
          dc: oppTier,
          success: duel.outcomeTier === 'crit-success' || duel.outcomeTier === 'success' || duel.outcomeTier === 'partial',
          outcomeTier: duel.outcomeTier,
          outcomeLabel: duel.outcomeLabel,
          formulaText: duel.summaryText,
          detail: duel.summaryText,
          followupPrompt: duel.followupPrompt,
          pokerDuel: duel,
          time: nowIso(),
        };
        if (!Array.isArray(room.state.rolls)) room.state.rolls = [];
        room.state.rolls.push(rollResult);
        room.state.lastManualRoll = rollResult;
        room.state.pendingRoll = null;
      } catch (err) {
        throw httpError(400, err.code || 'POKER_DUEL_ERROR', err.message || '扑克比手牌检定执行失败。');
      }
      this.commitDirectStateMutation(roomCode, { resetRound: false });
    } else {
      try {
        rollResult = resolveManualRoll(room.state, {
          actor: cleanString(body.actor, 60) || defaultActorName,
          label: cleanString(body.label, 80) || undefined,
          dc: Number.isFinite(Number(body.dc)) ? Math.trunc(Number(body.dc)) : undefined,
          skillId: cleanString(body.skillId, 60) || undefined,
          mode: body.mode || undefined,
          checkPhase: cleanString(body.checkPhase, 40) || undefined,
          checkMethod: effectiveMethod,
          swapIndices: Array.isArray(body.swapIndices) ? body.swapIndices : undefined,
          abilityCardId: body.abilityCardId,
          abilityCardIds: body.abilityCardIds,
          assistActorId: body.assistActorId,
          customModifier: Number.isFinite(Number(body.customModifier)) ? Number(body.customModifier) : 0,
          reroll: isReroll,
        });
      } catch (err) {
        throw httpError(400, err.code || 'ROLL_ERROR', err.message || '手动掷骰执行失败。');
      }
      this.commitDirectStateMutation(roomCode, { resetRound: false });
    }

    const shouldDispatch = isConfirm
      ? body.dispatchToGm !== false
      : (body.dispatchToGm === true || body.autoWakeGm === true);

    if (shouldDispatch) {
      const promptText =
        cleanString(body.followupPrompt, 4000)
        || (rollResult && rollResult.followupPrompt)
        || (rollResult
          ? `【手动检定结果】${rollResult.actor} 进行「${rollResult.label}」检定：${rollResult.formulaText || rollResult.detail}，总值 ${rollResult.total} vs DC ${rollResult.dc} => 【${rollResult.outcomeLabel}】。请根据此检定成败推进下一幕剧情！`
          : '');

      if (promptText) {
        room.currentRound = {
          revision: room.state.revision,
          submissions: [
            {
              clientId: member.clientId,
              nickname: member.nickname,
              actorId: member.claimedActorId || null,
              actorName: defaultActorName,
              indexes: [],
              texts: [],
              custom: promptText,
              submittedAt: nowIso(),
            },
          ],
          dispatchedAt: null,
        };
        turnBatch = this._dispatchCurrentRound(room);
      }
    }

    let publicRoll = null;
    if (rollResult && typeof rollResult === 'object') {
      publicRoll = { ...rollResult };
      delete publicRoll._rollContext;
    }

    return {
      ok: true,
      action: isConfirm ? 'confirm' : (isReroll ? 'reroll' : 'resolve'),
      roll: publicRoll,
      rollResult: publicRoll,
      wokeGm: Boolean(turnBatch),
      dispatched: Boolean(turnBatch),
      turnBatch,
      room: this.toPublicRoom(room),
      state: this.getMaskedState(room),
    };
  }

  _normalizePlayerActionName(body = {}) {
    let raw = cleanString(body.action || body.type, 60).toLowerCase().replace(/_/g, '-');
    if (!raw && body.domain) {
      const dom = cleanString(body.domain, 40).toLowerCase();
      const sub = cleanString(body.subAction, 60).toLowerCase().replace(/_/g, '-');
      if (dom === 'shop') {
        if (!sub || sub === 'buy') raw = 'shop-buy';
        else if (sub === 'sell') raw = 'shop-sell';
        else if (sub === 'equip') raw = 'item-equip';
        else if (sub === 'use') raw = 'item-use';
        else if (sub === 'refresh') raw = 'shop-refresh';
        else if (sub === 'currency') raw = 'currency-preset';
        else if (sub === 'hub-revive') raw = 'hub-revive';
        else raw = sub;
      } else if (dom === 'cards') {
        if (!sub) raw = 'poker-draw';
        else if (sub === 'coin') raw = 'coin-flip';
        else if (sub === 'wheel') raw = 'crisis-wheel';
        else raw = sub;
      } else if (dom === 'skills') {
        if (!sub || sub === 'allocate') raw = 'skill-allocate';
        else if (sub === 'stat-boost') raw = 'stat-allocate';
        else if (sub === 'grant') raw = 'skill-grant';
        else raw = sub;
      } else if (dom === 'director') {
        raw = sub || 'director-update';
      }
    }

    const aliasMap = {
      buy: 'shop-buy',
      sell: 'shop-sell',
      'inv-sell': 'shop-sell',
      equip: 'item-equip',
      'inv-equip': 'item-equip',
      use: 'item-use',
      'inv-use': 'item-use',
      refresh: 'shop-refresh',
      currency: 'currency-preset',
      coin: 'coin-flip',
      'tool-coin': 'coin-flip',
      stick: 'fortune-stick',
      'tool-stick': 'fortune-stick',
      wheel: 'crisis-wheel',
      'tool-wheel': 'crisis-wheel',
      allocate: 'skill-allocate',
      'stat-boost': 'stat-allocate',
      'alloc-stat': 'stat-allocate',
      grant: 'skill-grant',
    };
    return aliasMap[raw] || raw;
  }

  /**
   * Unified Multiplayer Player & Director Action Handler (`POST /api/rooms/:code/player-action`):
   * Accepts `{ action }` (Web/Desktop), `{ domain, subAction }` (DSH Plugin), and `{ type }` (Android APK),
   * plus underscore variants.
   */
  executePlayerAction(roomCode, authContext, body = {}) {
    const room = this.requireRoom(roomCode);
    const action = this._normalizePlayerActionName(body);
    if (!action) {
      throw httpError(400, 'ACTION_REQUIRED', '必须指定要执行的 action / type / domain+subAction 类型。');
    }

    hydrateCampaignSystems(room.state);
    const state = room.state;
    const isHostOrAdmin = Boolean(authContext && authContext.isHostOrAdmin);

    const hostOnlyActions = new Set([
      'director-update',
      'duration-update',
      'shop-rules-update',
      'advance-stage',
      'event-roll',
      'register-event',
      'squad-split',
      'deception-update',
      'update-perceived',
      'npc-upsert',
      'board-module-toggle',
      'social-assign',
      'blueprint-update',
      'new-game-plus',
      'currency-preset',
      'forge-framework',
      'skill-grant',
    ]);
    if (hostOnlyActions.has(action) && !isHostOrAdmin) {
      throw httpError(403, 'FORBIDDEN', `操作「${action}」仅限房间房主、导演或管理员执行。`);
    }

    const viewMode = authContext?.viewMode === 'director' ? 'director' : 'player';
    const viewerId = cleanString(
      authContext?.viewerId || authContext?.member?.claimedActorId || 'pc',
      60,
    ) || 'pc';
    const activeActorId = viewMode === 'director'
      ? (cleanString(body.actorId || viewerId || state.shop?.activeActorId || 'pc', 60) || 'pc')
      : viewerId;

    let result = null;
    let resetRound = false;

    try {
      switch (action) {
        case 'shop-buy':
          result = buyShopItem(state, body.stockId || body.itemId || body.tplId, {
            actorId: activeActorId,
            qty: Number(body.qty) || 1,
            autoEquip: body.autoEquip === true,
            autoOpenPack: body.autoOpenPack !== false,
          });
          break;
        case 'shop-sell':
          result = sellInventoryItem(state, body.itemId, Number(body.qty) || 1);
          break;
        case 'shop-switch-actor':
          result = setActiveCharacterShop(state, activeActorId);
          break;
        case 'shop-refresh': {
          const trigger = cleanString(body.trigger, 40)
            || (body.free && isHostOrAdmin ? 'admin-force' : 'cooldown-gold');
          result = refreshShop(state, {
            actorId: activeActorId,
            trigger,
            free: Boolean((body.free || trigger === 'admin-force') && isHostOrAdmin),
            tier: body.tier,
            voucherItemId: body.voucherItemId,
          });
          break;
        }
        case 'shop-rules-update':
          result = applyDirectorPreset(state, { shopRules: body.shopRules || body.patch || body });
          ensureCharacterShops(state);
          break;
        case 'duration-update': {
          const patch = body.duration && typeof body.duration === 'object'
            ? body.duration
            : {
                ...(body.mode || body.durationMode ? { mode: body.mode || body.durationMode } : {}),
                ...(body.targetNodes !== undefined ? { targetNodes: Number(body.targetNodes) } : {}),
                ...(body.chapterIndex !== undefined ? { chapterIndex: Number(body.chapterIndex) } : {}),
              };
          result = applyDirectorPreset(state, { duration: patch });
          break;
        }
        case 'advance-stage':
          result = advanceStageOrChapter(state, body);
          break;
        case 'scoreboard-settle':
          result = calculateRunScoreboard(state, room.members, { persist: true, ...body });
          break;
        case 'verify-sheet':
          result = verifyCompanionSheet(state, body);
          break;
        case 'squad-split':
          result = applySquadSplit(state, body);
          break;
        case 'deception-update':
          result = applyCompanionDeception(state, body);
          break;
        case 'register-event':
          result = registerCustomEvent(state, body);
          break;
        case 'traits-apply':
          result = applyCharacterTraits(
            state,
            body.actorId || body.actor || activeActorId,
            Array.isArray(body.traitIds) ? body.traitIds : (body.traitId ? [body.traitId] : []),
            { replace: body.replace === true },
          );
          break;
        case 'traits-roll': {
          const drawn = rollRandomTraits(Number(body.count) || 3, {
            category: body.category || undefined,
            allowCursed: body.allowCursed !== false,
            excludeIds: Array.isArray(body.excludeIds) ? body.excludeIds : undefined,
          });
          if (body.apply === true) {
            result = applyCharacterTraits(
              state,
              body.actorId || body.actor || activeActorId,
              drawn.map((t) => t.id),
              { replace: body.replace === true },
            );
            result.drawnTraits = drawn;
          } else {
            result = { drawnTraits: drawn, summary: `已抽取 ${drawn.length} 个候选词条` };
          }
          break;
        }
        case 'traits-roll-opening': {
          const drawn = rollOpeningTraits(Number(body.count) || 3, {
            category: body.category || undefined,
            allowCursed: body.allowCursed !== false,
            excludeIds: Array.isArray(body.excludeIds) ? body.excludeIds : undefined,
          });
          if (body.apply === true) {
            result = applyCharacterTraits(
              state,
              activeActorId,
              drawn.map((t) => t.id),
              { replace: body.replace === true },
            );
            result.drawnTraits = drawn;
          } else {
            result = { drawnTraits: drawn, summary: `已从开局核心词条池抽取 ${drawn.length} 个候选词条` };
          }
          break;
        }
        case 'trait-draft-draw':
          result = drawMidGameTraitChoices(state, activeActorId, {
            count: Number(body.count) || 3,
            triggerReason: cleanString(body.triggerReason || body.reason, 120) || '局中词条觉醒抽卡',
            category: body.category || undefined,
            allowCursed: body.allowCursed !== false,
          });
          break;
        case 'trait-draft-reroll':
          result = rerollTraitDraft(state, activeActorId, body);
          break;
        case 'trait-draft-claim':
          result = claimTraitDraftChoice(state, activeActorId, cleanString(body.traitId, 80));
          break;
        case 'update-perceived':
          result = (body.hpDelta !== undefined || body.qiDelta !== undefined) && !body.attributes && !body.items
            ? adjustPerceivedVital(state, body)
            : updatePerceivedSheet(state, body);
          break;
        case 'npc-upsert':
          result = upsertNpc(state, body.npc || body);
          break;
        case 'npc-interact':
          result = interactWithNpc(state, { ...body, actorId: activeActorId });
          break;
        case 'board-module-toggle':
          result = toggleBoardGameModule(
            state,
            body.moduleId,
            Boolean(body.enabled),
            body.configPatch || body.config || {},
          );
          break;
        case 'board-module-action':
          result = executeBoardGameModuleAction(
            state,
            body.moduleId,
            body.moduleAction || body.subAction || 'act',
            body.params || body,
          );
          break;
        case 'social-assign':
          result = assignSocialRoles(state, body.roleMap || 'auto');
          break;
        case 'social-skill':
          result = useWerewolfSkill(state, { ...body, actorId: body.actorId || activeActorId });
          break;
        case 'social-vote':
          result = castSocialVote(state, body.votes || {});
          break;
        case 'social-advance-round':
          result = advanceSocialRound(state);
          break;
        case 'world-day-advance':
          result = advanceWorldDay(state, Number(body.days) || 1);
          break;
        case 'item-equip':
          result = toggleEquipItem(state, body.itemId, body.equipped);
          break;
        case 'item-use':
          result = useInventoryItem(state, body.itemId, body);
          break;
        case 'currency-preset':
          result = setCurrencyPreset(state, body.preset || body);
          break;
        case 'poker-draw':
          result = drawPoker(state, Number(body.count) || 1);
          break;
        case 'poker-discard':
          result = discardPoker(state, body.cardId || 'all');
          break;
        case 'poker-shuffle':
          result = shufflePoker(state);
          break;
        case 'deck-draw':
          result = drawCard(state, body.deckType || 'ability', Number(body.count) || 1);
          break;
        case 'deck-play':
          result = playCard(state, body.deckType || 'ability', body.cardId, body);
          break;
        case 'deck-reset':
          result = resetDeck(state, body.deckType || 'all');
          break;
        case 'coin-flip':
          result = flipCoin(state);
          break;
        case 'fortune-stick':
          result = drawFortuneStick(state);
          break;
        case 'crisis-wheel':
          result = spinRoulette(state, body);
          break;
        case 'skill-allocate':
          result = allocateSkillPoint(state, body.skillId, Number(body.delta) || 1);
          break;
        case 'stat-allocate': {
          const attrKey = cleanString(body.attrKey || body.key, 60);
          if (!attrKey || !state.player) {
            throw httpError(400, 'ATTR_KEY_REQUIRED', '请指定要提升的主角属性（attrKey / key）。');
          }
          if ((state.progression?.statPoints || 0) <= 0) {
            throw httpError(400, 'INSUFFICIENT_STAT_POINTS', '当前没有剩余可分配属性点。');
          }
          if (!state.player.attributes || typeof state.player.attributes !== 'object') {
            state.player.attributes = {};
          }
          const prev = Number(state.player.attributes[attrKey]) || 10;
          state.player.attributes[attrKey] = prev + 1;
          state.progression.statPoints -= 1;
          result = {
            attrKey,
            value: state.player.attributes[attrKey],
            statPoints: state.progression.statPoints,
            summary: `属性【${attrKey}】提升至 ${state.player.attributes[attrKey]}（剩余属性点 ${state.progression.statPoints}）`,
          };
          break;
        }
        case 'skill-grant':
          result = grantProgression(state, {
            xp: Number(body.xp) || 0,
            skillPoints: Number(body.skillPoints) || 0,
            statPoints: Number(body.statPoints) || 0,
          });
          break;
        case 'hub-revive':
          result = reviveOrRecallCharacter(state, body.actorId || body.actor, {
            ...body,
            payHubCost: body.payHubCost !== false,
          });
          break;
        case 'revive-character':
          result = reviveOrRecallCharacter(state, body.actorId || body.actor, body);
          break;
        case 'director-update':
          result = applyDirectorPreset(
            state,
            body.presetId ? body.presetId : (body.directorConfig || body.patch || body),
          );
          break;
        case 'event-roll':
          result = rollRandomEventIfDue(state, { force: true, category: body.category || undefined });
          if (result && result.event) state.lastTriggeredEvent = result.event;
          break;
        case 'blueprint-update':
          result = updateBlueprint(state, body.patch || body);
          break;
        case 'new-game-plus':
          result = resetRunKeepEndings(state, body);
          resetRound = true;
          room.gmMessages = [];
          break;
        case 'forge-framework':
          if (typeof worldPresetsModule.applyWorldFramework === 'function') {
            result = worldPresetsModule.applyWorldFramework(state, body.worldFramework || body);
          } else {
            state.worldFramework = body.worldFramework || body;
            result = syncWorldFrameworkToSystems(state);
          }
          hydrateCampaignSystems(state);
          break;
        default:
          throw httpError(400, 'UNKNOWN_PLAYER_ACTION', `不支持的行动指令：${action}`);
      }
    } catch (err) {
      if (err && err.status) throw err;
      throw httpError(400, err.code || 'ACTION_FAILED', err.message || '执行失败');
    }

    this.commitDirectStateMutation(roomCode, { resetRound });
    return {
      ok: true,
      action,
      result,
      summary: (result && typeof result === 'object' && result.summary) ? result.summary : '',
      room: this.toPublicRoom(room),
      state: this.getMaskedState(room, { viewerId, viewMode }),
    };
  }

  forceSettle(roomCode) {
    const room = this.requireRoom(roomCode);
    const turnBatch = this._dispatchCurrentRound(room);
    return {
      dispatched: true,
      turnBatch,
      room: this.toPublicRoom(room),
      state: this.getMaskedState(room),
    };
  }

  setRoomModes(roomCode, patch = {}) {
    const room = this.requireRoom(roomCode);
    if (patch.turnMode !== undefined) {
      if (patch.turnMode !== 'all-ready' && patch.turnMode !== 'instant') {
        throw httpError(400, 'INVALID_TURN_MODE', 'turnMode 只能是 "all-ready" 或 "instant"。');
      }
      room.turnMode = patch.turnMode;
    }
    if (patch.gmMode !== undefined) {
      if (patch.gmMode !== 'server-engine' && patch.gmMode !== 'host-dsh') {
        throw httpError(400, 'INVALID_GM_MODE', 'gmMode 只能是 "server-engine" 或 "host-dsh"。');
      }
      room.gmMode = patch.gmMode;
    }
    this._persistRoom(room);
    return {
      turnMode: room.turnMode,
      gmMode: room.gmMode,
      room: this.toPublicRoom(room),
    };
  }

  setTurnMode(roomCode, turnMode) {
    return this.setRoomModes(roomCode, { turnMode });
  }

  updateAuthoritativeState(roomCode, incomingState, source = '') {
    const room = this.requireRoom(roomCode);
    if (!incomingState || typeof incomingState !== 'object' || Array.isArray(incomingState)) {
      throw httpError(400, 'INVALID_STATE', '必须提供合法的存档对象 state。');
    }

    const prevState = room.state || {};
    const prevRev = Number.isInteger(prevState.revision) ? prevState.revision : 0;
    const nextState = normalizeCampaignState(incomingState, { title: room.title });

    const campaignSwitched = Boolean(
      prevState.campaign?.id
      && nextState.campaign?.id
      && prevState.campaign.id !== nextState.campaign.id,
    );

    if (!campaignSwitched) {
      preserveUnrevealedSecrets(prevState, nextState);
    }

    const incomingRev = Number.isInteger(incomingState.revision) ? incomingState.revision : 0;
    nextState.revision = campaignSwitched
      ? Math.max(1, incomingRev)
      : (incomingRev > prevRev ? incomingRev : prevRev + 1);
    nextState.updatedAt = nowIso();

    if (!campaignSwitched && Array.isArray(prevState.choiceHistory) && prevState.choiceHistory.length > 0) {
      const existingIds = new Set(
        nextState.choiceHistory.map((item) => item && (item.batchId || item.id)).filter(Boolean),
      );
      const missingMultiplayerEntries = prevState.choiceHistory.filter(
        (item) => item && item.source === 'multiplayer' && !existingIds.has(item.batchId || item.id),
      );
      if (missingMultiplayerEntries.length > 0) {
        nextState.choiceHistory = [...nextState.choiceHistory, ...missingMultiplayerEntries];
      }
    }

    const sceneChanged = sceneSignature(prevState.scene) !== sceneSignature(nextState.scene);
    const pendingChoiceCleared = Boolean(prevState.pendingChoice) && !nextState.pendingChoice;
    const resetRound =
      sceneChanged
      || pendingChoiceCleared
      || source === 'gm-scene'
      || source === 'import'
      || campaignSwitched;

    if (sceneChanged || campaignSwitched || source === 'gm-scene' || source === 'import') {
      this.captureSceneSnapshot(room);
    }

    room.state = nextState;
    room.title = nextState.campaign?.title || room.title;

    for (const m of room.members) {
      if (m.claimedActorId && !resolveActorInState(nextState, m.claimedActorId)) {
        m.claimedActorId = null;
      }
    }

    if (resetRound) {
      room.currentRound = {
        revision: nextState.revision,
        submissions: [],
        dispatchedAt: null,
      };
      room.lastTurnBatch = null;
    } else if (room.currentRound) {
      room.currentRound.revision = nextState.revision;
    }

    this._persistRoom(room);
    return {
      resetRound,
      room: this.toPublicRoom(room),
      state: this.getMaskedState(room),
    };
  }

  transferHost(roomCode, targetClientId) {
    const room = this.requireRoom(roomCode);
    const cleanTarget = cleanString(targetClientId, 80);
    if (!cleanTarget) {
      throw httpError(400, 'TARGET_REQUIRED', '必须指定要移交的成员 targetClientId。');
    }
    const target = room.members.find((m) => m.clientId === cleanTarget);
    if (!target) {
      throw httpError(404, 'MEMBER_NOT_FOUND', '房间中找不到目标成员。');
    }

    room.hostClientId = target.clientId;
    for (const m of room.members) {
      m.role = m.clientId === target.clientId ? 'host' : 'player';
    }
    this._persistRoom(room);
    return {
      hostClientId: room.hostClientId,
      room: this.toPublicRoom(room),
    };
  }

  kickMember(roomCode, targetClientId) {
    const room = this.requireRoom(roomCode);
    const cleanTarget = cleanString(targetClientId, 80);
    if (!cleanTarget) {
      throw httpError(400, 'TARGET_REQUIRED', '必须指定要移除的成员 targetClientId。');
    }
    const target = room.members.find((m) => m.clientId === cleanTarget);
    if (!target) {
      throw httpError(404, 'MEMBER_NOT_FOUND', '房间中找不到目标成员。');
    }
    if (target.role === 'host' || target.clientId === room.hostClientId) {
      throw httpError(400, 'CANNOT_KICK_HOST', '不能直接踢出当前房主，请先移交房主或关闭房间。');
    }

    room.members = room.members.filter((m) => m.clientId !== cleanTarget);
    room.currentRound.submissions = (room.currentRound.submissions || []).filter(
      (s) => s.clientId !== cleanTarget,
    );
    this._persistRoom(room);
    return {
      kickedClientId: cleanTarget,
      room: this.toPublicRoom(room),
    };
  }

  deleteRoom(roomCode) {
    const room = this.requireRoom(roomCode);
    const code = room.roomCode;
    this.rooms.delete(code);
    const filePath = this._roomFilePath(code);
    for (const target of [filePath, `${filePath}.bak`]) {
      try {
        if (fs.existsSync(target)) fs.unlinkSync(target);
      } catch {
        // Ignore unlink errors
      }
    }
    return { deletedRoomCode: code };
  }

  exportRoomBundle(roomCode, options = {}) {
    const room = this.requireRoom(roomCode);
    const exportedState = options.includeSecrets === false
      ? this.getMaskedState(room)
      : room.state;
    return {
      exportedAt: nowIso(),
      service: 'dsh-trpg-server',
      version: '2.3.2',
      roomMeta: {
        roomCode: room.roomCode,
        title: room.state?.campaign?.title || room.title || '',
        presetId: room.presetId || '',
        turnMode: room.turnMode,
        gmMode: room.gmMode || 'server-engine',
        hasPin: Boolean(room.pinHash),
        createdAt: room.createdAt,
        updatedAt: room.updatedAt,
      },
      state: exportedState,
    };
  }

  importSave(payload = {}, options = {}) {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      throw httpError(400, 'INVALID_IMPORT_PAYLOAD', '导入数据必须是合法的 JSON 对象。');
    }

    let extractedState = null;
    let roomMeta = {};
    if (payload.bundle && typeof payload.bundle === 'object') {
      extractedState = payload.bundle.state || payload.bundle;
      roomMeta = payload.bundle.roomMeta || {};
    } else if (payload.state && typeof payload.state === 'object' && !Array.isArray(payload.state)) {
      extractedState = payload.state;
      roomMeta = payload.roomMeta || {};
    } else if (payload.campaign && typeof payload.campaign === 'object') {
      extractedState = payload;
    }

    if (!extractedState || typeof extractedState !== 'object' || Array.isArray(extractedState)) {
      throw httpError(400, 'INVALID_IMPORT_STATE', '导入 JSON 中没有找到有效的跑团存档 state。');
    }

    const wantedCode = cleanString(
      payload.targetRoomCode || payload.roomCode || options.targetRoomCode || '',
      12,
    ).toUpperCase();

    if (wantedCode && this.rooms.has(wantedCode)) {
      const updated = this.updateAuthoritativeState(wantedCode, extractedState, 'import');
      if (payload.turnMode === 'all-ready' || payload.turnMode === 'instant') {
        this.setTurnMode(wantedCode, payload.turnMode);
      }
      const latest = this.requireRoom(wantedCode);
      return {
        mode: 'updated',
        roomCode: wantedCode,
        room: this.toPublicRoom(latest),
        state: this.getMaskedState(latest),
        resetRound: updated.resetRound,
      };
    }

    const created = this.createRoom({
      nickname: cleanString(payload.nickname, 40) || '房主',
      clientId: cleanString(payload.clientId, 80) || undefined,
      pin: payload.pin || '',
      turnMode: payload.turnMode || roomMeta.turnMode || 'all-ready',
      gmMode: payload.gmMode || roomMeta.gmMode || 'server-engine',
      preferredRoomCode: wantedCode || roomMeta.roomCode || '',
      title: payload.title || roomMeta.title || extractedState.campaign?.title || '导入跑团',
      state: extractedState,
    });

    return {
      mode: 'created',
      ...created,
    };
  }

  createBackup(roomCode, note = '') {
    const room = this.requireRoom(roomCode);
    this._ensureDirs();
    const now = new Date();
    const pad = (n, w = 2) => String(n).padStart(w, '0');
    const stamp = [
      now.getUTCFullYear(),
      pad(now.getUTCMonth() + 1),
      pad(now.getUTCDate()),
      '-',
      pad(now.getUTCHours()),
      pad(now.getUTCMinutes()),
      pad(now.getUTCSeconds()),
      '-',
      pad(now.getUTCMilliseconds(), 3),
    ].join('');
    const snapshotId = `${room.roomCode}-${stamp}`;
    const fileName = `${snapshotId}.json`;
    const fullPath = path.join(this.backupsDir, fileName);

    const payload = {
      snapshotId,
      roomCode: room.roomCode,
      createdAt: now.toISOString(),
      note: cleanString(note, 120),
      revision: room.state?.revision || 0,
      title: room.state?.campaign?.title || room.title || '',
      sceneTitle: room.state?.scene?.title || '',
      roomMeta: {
        roomCode: room.roomCode,
        turnMode: room.turnMode,
        gmMode: room.gmMode || 'server-engine',
        playerCount: room.members.length,
      },
      state: room.state,
    };

    atomicWriteJson(fullPath, payload, false);
    const stat = fs.statSync(fullPath);

    return {
      snapshotId,
      fileName,
      roomCode: room.roomCode,
      revision: payload.revision,
      title: payload.title,
      sceneTitle: payload.sceneTitle,
      note: payload.note,
      sizeBytes: stat.size,
      createdAt: payload.createdAt,
    };
  }

  listBackups(roomCode) {
    const room = this.requireRoom(roomCode);
    const prefix = `${room.roomCode}-`;
    this._ensureDirs();
    let files = [];
    try {
      files = fs.readdirSync(this.backupsDir);
    } catch {
      return [];
    }

    const backups = [];
    for (const fileName of files) {
      if (!fileName.startsWith(prefix) || !fileName.endsWith('.json')) continue;
      const fullPath = path.join(this.backupsDir, fileName);
      try {
        const stat = fs.statSync(fullPath);
        const raw = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
        backups.push({
          snapshotId: raw.snapshotId || fileName.replace(/\.json$/, ''),
          fileName,
          roomCode: room.roomCode,
          revision: Number.isInteger(raw.revision) ? raw.revision : (raw.state?.revision || 0),
          title: raw.title || raw.state?.campaign?.title || '',
          sceneTitle: raw.sceneTitle || raw.state?.scene?.title || '',
          note: raw.note || '',
          sizeBytes: stat.size,
          createdAt: raw.createdAt || stat.mtime.toISOString(),
        });
      } catch {
        // Skip unreadable backup file
      }
    }

    backups.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    return backups;
  }

  /**
   * Restore a room's state from an existing snapshot in `DATA_DIR/backups/`.
   */
  restoreBackup(roomCode, snapshotIdOrFile) {
    const room = this.requireRoom(roomCode);
    const cleanName = cleanString(snapshotIdOrFile, 180);
    if (!cleanName) {
      throw httpError(400, 'BACKUP_ID_REQUIRED', '必须指定要恢复的快照名或 snapshotId。');
    }
    const fileName = cleanName.endsWith('.json') ? cleanName : `${cleanName}.json`;
    if (fileName.includes('/') || fileName.includes('\\') || fileName.includes('..') || !fileName.startsWith(`${room.roomCode}-`)) {
      throw httpError(400, 'INVALID_BACKUP_NAME', '非法的快照文件名。');
    }
    const fullPath = path.join(this.backupsDir, fileName);
    if (!fs.existsSync(fullPath)) {
      throw httpError(404, 'BACKUP_NOT_FOUND', `找不到快照文件 ${fileName}。`);
    }
    const parsed = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
    const backupState = parsed && parsed.state ? parsed.state : parsed;
    if (!backupState || typeof backupState !== 'object') {
      throw httpError(400, 'CORRUPT_BACKUP', '快照文件不包含有效的存档数据。');
    }
    this.captureSceneSnapshot(room);
    const nextRev = Math.max(Number(room.state?.revision) || 0, Number(backupState.revision) || 0) + 1;
    const restored = normalizeCampaignState(backupState, { title: room.title });
    restored.revision = nextRev;
    restored.updatedAt = nowIso();
    room.state = restored;
    room.title = restored.campaign?.title || room.title;
    room.currentRound = {
      revision: nextRev,
      submissions: [],
      dispatchedAt: null,
    };
    room.lastTurnBatch = null;
    this._persistRoom(room);
    return {
      ok: true,
      restoredFrom: fileName,
      revision: nextRev,
      room: this.toPublicRoom(room),
      state: this.getMaskedState(room),
    };
  }

  /**
   * Scene & History Management (`POST /api/rooms/:code/scene-manage`):
   * Supports `rollback-scene`, `delete-log`, `delete-choice`, `delete-clue`, `delete-roll`.
   */
  manageScene(roomCode, body = {}) {
    const room = this.requireRoom(roomCode);
    const action = cleanString(body.action || body.subAction, 40).toLowerCase().replace(/_/g, '-');
    if (!action) {
      throw httpError(400, 'ACTION_REQUIRED', '必须指定 scene-manage 的 action（rollback-scene / delete-log / delete-choice / delete-clue / delete-roll）。');
    }

    if (action === 'rollback-scene') {
      let restoredState = null;
      let sourceLabel = 'sceneHistory';

      if (Array.isArray(room.sceneHistory) && room.sceneHistory.length > 0) {
        const snap = room.sceneHistory.pop();
        if (snap && snap.state) restoredState = snap.state;
      }

      if (!restoredState) {
        const bakPath = `${this._roomFilePath(room.roomCode)}.bak`;
        if (fs.existsSync(bakPath)) {
          try {
            const bakRaw = JSON.parse(fs.readFileSync(bakPath, 'utf8'));
            if (bakRaw && bakRaw.state && typeof bakRaw.state === 'object') {
              restoredState = bakRaw.state;
              sourceLabel = '.bak';
            }
          } catch { /* ignore */ }
        }
      }

      if (!restoredState) {
        throw httpError(400, 'NO_ROLLBACK_SNAPSHOT', '当前没有可撤回的上一幕快照。');
      }

      const nextRev = (Number.isInteger(room.state?.revision) ? room.state.revision : 0) + 1;
      const hydrated = normalizeCampaignState(restoredState, { title: room.title });
      hydrated.revision = nextRev;
      hydrated.updatedAt = nowIso();
      delete hydrated.pendingChoice;
      room.state = hydrated;
      room.title = hydrated.campaign?.title || room.title;
      room.currentRound = {
        revision: nextRev,
        submissions: [],
        dispatchedAt: null,
      };
      room.lastTurnBatch = null;
      this._persistRoom(room);

      return {
        ok: true,
        action: 'rollback-scene',
        source: sourceLabel,
        restoredSceneTitle: hydrated.scene?.title || '',
        revision: nextRev,
        room: this.toPublicRoom(room),
        state: this.getMaskedState(room),
      };
    }

    hydrateCampaignSystems(room.state);
    let removedCount = 0;

    if (action === 'delete-log') {
      const targetSeq = body.seq !== undefined ? Number(body.seq) : null;
      const targetIdx = body.index !== undefined ? Number(body.index) : null;
      const before = room.state.log.length;
      if (Number.isFinite(targetSeq)) {
        room.state.log = room.state.log.filter((e) => Number(e && e.seq) !== targetSeq);
      } else if (Number.isInteger(targetIdx) && targetIdx >= 0 && targetIdx < before) {
        room.state.log.splice(targetIdx, 1);
      }
      removedCount = before - room.state.log.length;
    } else if (action === 'delete-choice') {
      const targetId = cleanString(body.id, 80);
      const targetSeq = body.seq !== undefined ? Number(body.seq) : null;
      const before = room.state.choiceHistory.length;
      room.state.choiceHistory = room.state.choiceHistory.filter((item) => {
        if (!item) return false;
        if (targetId && (item.id === targetId || item.batchId === targetId)) return false;
        if (Number.isFinite(targetSeq) && Number(item.seq) === targetSeq) return false;
        return true;
      });
      removedCount = before - room.state.choiceHistory.length;
      if (room.state.pendingChoice) {
        const pc = room.state.pendingChoice;
        if ((targetId && (pc.id === targetId || pc.batchId === targetId))
          || (Number.isFinite(targetSeq) && Number(pc.seq) === targetSeq)) {
          delete room.state.pendingChoice;
          room.lastTurnBatch = null;
        }
      }
    } else if (action === 'delete-clue') {
      const targetId = cleanString(body.id, 80);
      const targetTitle = cleanString(body.title, 120);
      const before = room.state.clues.length;
      room.state.clues = room.state.clues.filter((c) => {
        if (!c) return false;
        if (targetId && c.id === targetId) return false;
        if (targetTitle && c.title === targetTitle) return false;
        return true;
      });
      removedCount = before - room.state.clues.length;
    } else if (action === 'delete-roll') {
      const targetSeq = body.seq !== undefined ? Number(body.seq) : null;
      const before = room.state.rolls.length;
      if (Number.isFinite(targetSeq)) {
        room.state.rolls = room.state.rolls.filter((rl) => Number(rl && rl.seq) !== targetSeq);
      }
      removedCount = before - room.state.rolls.length;
    } else {
      throw httpError(400, 'UNKNOWN_SCENE_ACTION', `不支持的 scene-manage 操作：${action}`);
    }

    if (removedCount === 0) {
      throw httpError(404, 'ENTRY_NOT_FOUND', '未找到要删除的目标条目。');
    }

    this.commitDirectStateMutation(roomCode, { resetRound: false });
    return {
      ok: true,
      action,
      removedCount,
      room: this.toPublicRoom(room),
      state: this.getMaskedState(room),
    };
  }

  /**
   * Compute Sprint / Run Scoreboard (`GET|POST /api/rooms/:code/scoreboard`).
   */
  getScoreboard(roomCode, options = {}) {
    const room = this.requireRoom(roomCode);
    hydrateCampaignSystems(room.state);
    const scoreboard = calculateRunScoreboard(room.state, room.members, options);
    if (options.persist !== false) {
      this._persistRoom(room);
    }
    return {
      ok: true,
      roomCode: room.roomCode,
      scoreboard,
      room: this.toPublicRoom(room),
      state: this.getMaskedState(room),
    };
  }

  /**
   * Active Companion Sheet Verification (`POST /api/rooms/:code/verify-sheet`).
   */
  verifySheetAction(roomCode, playerToken, body = {}) {
    const room = this.requireRoom(roomCode);
    const member = this.findMemberByToken(room, playerToken);
    if (!member) {
      throw httpError(401, 'UNAUTHORIZED', '执行技能验真需要房间成员凭证（x-player-token）。');
    }
    hydrateCampaignSystems(room.state);
    const verification = verifyCompanionSheet(room.state, body);
    this.commitDirectStateMutation(roomCode, { resetRound: false });

    let turnBatch = null;
    if (body.dispatchToGm === true && verification && verification.promptForGm) {
      const resolvedActor = member.claimedActorId ? resolveActorInState(room.state, member.claimedActorId) : null;
      const actorName = resolvedActor ? (resolvedActor.actor.name || resolvedActor.canonicalId) : member.nickname;
      room.currentRound = {
        revision: room.state.revision,
        submissions: [
          {
            clientId: member.clientId,
            nickname: member.nickname,
            actorId: member.claimedActorId || null,
            actorName,
            indexes: [],
            texts: [],
            custom: verification.promptForGm,
            submittedAt: nowIso(),
          },
        ],
        dispatchedAt: null,
      };
      turnBatch = this._dispatchCurrentRound(room);
    }

    return {
      ok: true,
      verification,
      dispatched: Boolean(turnBatch),
      turnBatch,
      room: this.toPublicRoom(room),
      state: this.getMaskedState(room),
    };
  }

  /**
   * World Atlas Overview (`GET /api/rooms/:code/map`).
   */
  getWorldMapSnapshot(roomCode) {
    const room = this.requireRoom(roomCode);
    hydrateCampaignSystems(room.state);
    const mapOverview = getWorldMapOverview(room.state);
    return {
      ok: true,
      roomCode: room.roomCode,
      mapOverview,
      worldMap: room.state.worldMap,
      room: this.toPublicRoom(room),
      state: this.getMaskedState(room),
    };
  }

  /**
   * Execute World Map / Exploration / Home Rest / Dungeon Invite / Multi-POV action (`POST /api/rooms/:code/map`).
   */
  executeMapAction(roomCode, authContext, body = {}) {
    const room = this.requireRoom(roomCode);
    hydrateCampaignSystems(room.state);

    const rawSub = cleanString(body.subAction || body.action, 50).toLowerCase().replace(/-/g, '_');
    const subAlias = {
      perform_action: 'location_action',
      rest: 'rest_home',
      invite: 'invite_dungeon',
      enter: 'enter_dungeon',
      return: 'return_base',
      register: 'register_location',
      unlock: 'unlock_location',
    };
    const subAction = subAlias[rawSub] || rawSub || 'explore';

    const hostOnlyMapActions = new Set(['register_location', 'move_actor']);
    if (hostOnlyMapActions.has(subAction) && !(authContext && authContext.isHostOrAdmin)) {
      throw httpError(403, 'FORBIDDEN', `地图操作「${subAction}」仅限房主或管理员执行。`);
    }

    let result;
    try {
      result = applyWorldMapAction(room.state, { ...body, subAction });
    } catch (err) {
      throw httpError(400, err.code || 'MAP_ACTION_FAILED', err.message || '世界地图操作失败。');
    }

    if (result && result.ok === false) {
      throw httpError(400, result.code || 'MAP_ACTION_FAILED', result.message || result.summary || '世界地图操作失败。');
    }

    // Sync offscreen narratives to scene if generated by enter_dungeon / simulate_offscreen
    if (result && Array.isArray(result.offscreenNarratives) && room.state.scene) {
      room.state.scene.offscreenNarratives = result.offscreenNarratives;
    }

    this.commitDirectStateMutation(roomCode, { resetRound: false });
    const mapOverview = getWorldMapOverview(room.state);

    let turnBatch = null;
    if (body.dispatchToGm === true && result && (result.followupPrompt || result.summary)) {
      const member = authContext?.member || room.members.find((m) => m.clientId === room.hostClientId) || room.members[0];
      if (member) {
        room.currentRound = {
          revision: room.state.revision,
          submissions: [
            {
              clientId: member.clientId,
              nickname: member.nickname,
              actorId: member.claimedActorId || 'pc',
              actorName: room.state.player?.name || member.nickname,
              indexes: [],
              texts: [],
              custom: result.followupPrompt || result.summary,
              submittedAt: nowIso(),
            },
          ],
          dispatchedAt: null,
        };
        turnBatch = this._dispatchCurrentRound(room);
      }
    }

    return {
      ok: true,
      subAction,
      result,
      summary: (result && result.summary) || '',
      mapOverview,
      dispatched: Boolean(turnBatch),
      turnBatch,
      room: this.toPublicRoom(room),
      state: this.getMaskedState(room),
    };
  }

  /**
   * 1-Click Campaign / Room Rename (`POST /api/rooms/:code/rename`, preserves immutable `campaign.id`).
   */
  renameRoom(roomCode, body = {}) {
    const room = this.requireRoom(roomCode);
    hydrateCampaignSystems(room.state);
    const nextTitle = cleanString(body.title, 80);
    if (!nextTitle && body.episode === undefined && body.edition === undefined && body.tagline === undefined) {
      throw httpError(400, 'RENAME_FIELDS_REQUIRED', '请至少填写新的跑团标题（title）、话数（episode）、规则版本或副标题。');
    }
    if (!room.state.campaign || typeof room.state.campaign !== 'object') {
      room.state.campaign = { id: room.originCampaignId || `mp-${room.roomCode.toLowerCase()}` };
    }
    if (nextTitle) {
      room.state.campaign.title = nextTitle;
      room.title = nextTitle;
    }
    if (typeof body.episode === 'string') {
      room.state.campaign.episode = cleanString(body.episode, 80);
    }
    if (typeof body.edition === 'string') {
      room.state.campaign.edition = cleanString(body.edition, 80);
    }
    if (typeof body.tagline === 'string') {
      room.state.campaign.tagline = cleanString(body.tagline, 300);
    }
    this.commitDirectStateMutation(roomCode, { resetRound: false });
    return {
      ok: true,
      roomCode: room.roomCode,
      campaignId: room.state.campaign.id,
      title: room.state.campaign.title,
      room: this.toPublicRoom(room),
      state: this.getMaskedState(room),
    };
  }

  /**
   * Director Mode Password Auth (`POST /api/rooms/:code/director-auth`).
   */
  handleDirectorAuth(roomCode, body = {}) {
    const room = this.requireRoom(roomCode);
    hydrateCampaignSystems(room.state);
    const act = cleanString(body.action || 'verify', 30).toLowerCase();
    const rawPin = body.pin !== undefined ? body.pin : body.password;
    if (act === 'set-pin' || act === 'change-pin') {
      try {
        const res = setDirectorPin(
          room.state,
          body.newPin !== undefined ? body.newPin : rawPin,
          body.currentPin !== undefined ? body.currentPin : body.oldPin,
        );
        this._persistRoom(room);
        return { ok: true, action: 'set-pin', ...res };
      } catch (err) {
        throw httpError(403, err.code || 'DIRECTOR_PIN_INVALID', err.message || '导演密码校验失败。');
      }
    }
    const ver = verifyDirectorPin(room.state, rawPin || '');
    if (!ver.ok) {
      throw httpError(403, 'DIRECTOR_PIN_INVALID', ver.message || '导演密码错误。');
    }
    return {
      ok: true,
      action: 'verify',
      viewMode: 'director',
      message: ver.message || '已通过密码验证，切换至导演模式。',
      state: this.getMaskedState(room, { viewMode: 'director' }),
    };
  }

  /**
   * Living World NPC Board (`GET|POST /api/rooms/:code/npcs`).
   */
  getNpcBoard(roomCode, viewOptions = {}) {
    const room = this.requireRoom(roomCode);
    hydrateCampaignSystems(room.state);
    const masked = this.getMaskedState(room, viewOptions);
    return {
      ok: true,
      roomCode: room.roomCode,
      npcs: Array.isArray(masked.npcs) ? masked.npcs : [],
      room: this.toPublicRoom(room),
      state: masked,
    };
  }

  executeNpcAction(roomCode, authContext, body = {}) {
    const room = this.requireRoom(roomCode);
    hydrateCampaignSystems(room.state);
    const sub = cleanString(body.subAction || body.action || 'interact', 30).toLowerCase();
    const viewMode = authContext?.viewMode === 'director' ? 'director' : 'player';
    const viewerId = cleanString(authContext?.viewerId || authContext?.member?.claimedActorId || 'pc', 60) || 'pc';

    let result;
    try {
      if (sub === 'upsert') {
        if (!(authContext && authContext.isHostOrAdmin)) {
          throw httpError(403, 'FORBIDDEN', '新建/修改世界 NPC 仅限房主、导演或管理员操作。');
        }
        result = upsertNpc(room.state, body.npc || body);
      } else {
        result = interactWithNpc(room.state, {
          ...body,
          actorId: viewerId,
          actionType: body.actionType || body.kind || 'chat',
        });
      }
    } catch (err) {
      if (err && err.status) throw err;
      throw httpError(400, err.code || 'NPC_ACTION_FAILED', err.message || 'NPC 互动执行失败。');
    }

    this.commitDirectStateMutation(roomCode, { resetRound: false });
    const masked = this.getMaskedState(room, { viewerId, viewMode });
    return {
      ok: true,
      subAction: sub,
      result,
      summary: (result && result.summary) || '',
      npcs: Array.isArray(masked.npcs) ? masked.npcs : [],
      room: this.toPublicRoom(room),
      state: masked,
    };
  }

  /**
   * Away Digest & Conservative AI Autopilot Control (`GET|POST /api/rooms/:code/away-digest`).
   */
  handleAwayDigest(roomCode, authContext, body = {}) {
    const room = this.requireRoom(roomCode);
    hydrateCampaignSystems(room.state);
    const actorId = cleanString(
      body.actorId || authContext?.member?.claimedActorId || 'pc',
      60,
    ) || 'pc';
    const act = cleanString(body.action || 'consume', 30).toLowerCase();

    if (act === 'set-autopilot') {
      const res = setActorAutopilot(room.state, actorId, {
        enabled: body.enabled !== false,
        style: 'conservative',
        ownerClientId: authContext?.member?.clientId,
        ownerNickname: authContext?.member?.nickname,
        reason: cleanString(body.reason, 120) || '手动切换稳妥保守 AI 托管',
      });
      this.commitDirectStateMutation(roomCode, { resetRound: false });
      return { ok: true, action: 'set-autopilot', autopilot: res, room: this.toPublicRoom(room), state: this.getMaskedState(room, { viewerId: actorId }) };
    }

    const peek = act === 'peek';
    const digest = consumeAwayDigest(room.state, actorId, {
      peek,
      disableAutopilot: !peek && body.disableAutopilot !== false,
    });
    if (!peek) this._persistRoom(room);
    return {
      ok: true,
      action: peek ? 'peek' : 'consume',
      actorId,
      digest,
      autopilot: room.state.autopilot?.[actorId] || null,
      room: this.toPublicRoom(room),
    };
  }

  findRoomByCampaignOrCode({ roomCode = '', campaignId = '' } = {}) {
    const cleanCode = cleanString(roomCode, 16).toUpperCase();
    if (cleanCode && this.rooms.has(cleanCode)) {
      return this.rooms.get(cleanCode);
    }
    const cleanCid = cleanString(campaignId, 100);
    if (!cleanCid) return null;
    for (const room of this.rooms.values()) {
      if (room.originCampaignId === cleanCid || room.state?.campaign?.id === cleanCid) {
        return room;
      }
    }
    return null;
  }

  _createPreResyncBackup(room, campaignId) {
    this._ensureDirs();
    const safeCid = (cleanString(campaignId || room.originCampaignId || room.state?.campaign?.id || 'campaign', 60) || 'campaign')
      .replace(/[^A-Za-z0-9_-]/g, '_');
    const safeIso = nowIso().replace(/[:.]/g, '-');
    const serverRev = Number.isInteger(room.state?.revision) ? room.state.revision : 0;
    const snapshotId = `${room.roomCode}-${safeCid}-pre-resync-${safeIso}-rev${serverRev}`;
    const fileName = `${snapshotId}.json`;
    const fullPath = path.join(this.backupsDir, fileName);

    const payload = {
      snapshotId,
      roomCode: room.roomCode,
      campaignId: campaignId || room.originCampaignId || room.state?.campaign?.id || '',
      createdAt: nowIso(),
      note: `pre-resync backup before adopting offline client save (server rev ${serverRev})`,
      revision: serverRev,
      title: room.state?.campaign?.title || room.title || '',
      sceneTitle: room.state?.scene?.title || '',
      roomMeta: {
        roomCode: room.roomCode,
        turnMode: room.turnMode,
        gmMode: room.gmMode || 'server-engine',
        playerCount: room.members.length,
      },
      state: room.state,
    };

    atomicWriteJson(fullPath, payload, false);
    return {
      snapshotId,
      fileName,
      fullPath,
      previousServerRevision: serverRev,
    };
  }

  _ensureSyncMember(room, { clientId, nickname, pin }) {
    let member = room.members.find((m) => m.clientId === clientId) || null;
    const now = nowIso();
    if (member) {
      if (nickname) member.nickname = nickname;
      member.online = true;
      member.lastSeenAt = now;
      return member;
    }
    if (room.pinHash && !verifyHash(pin || '', room.pinHash)) {
      throw httpError(403, 'PIN_INVALID', `同步房间 ${room.roomCode} 需要正确的房间口令（PIN）。`);
    }
    // Cross-device SOLO continuity: reuse the sole host seat so Device B seamlessly
    // shares the same valid token & single-player auto-dispatch without flipping to multiplayer!
    if (room.sessionKind !== 'multiplayer' && room.members.length === 1) {
      const soloSeat = room.members[0];
      soloSeat.clientId = clientId;
      if (nickname) soloSeat.nickname = nickname;
      soloSeat.online = true;
      soloSeat.lastSeenAt = now;
      if (!soloSeat.claimedActorId && room.state?.player) soloSeat.claimedActorId = 'pc';
      room.hostClientId = clientId;
      return soloSeat;
    }
    member = {
      clientId,
      nickname: nickname || '同步玩家',
      role: room.members.length === 0 ? 'host' : 'player',
      playerToken: generateToken(),
      claimedActorId: room.members.length === 0 && room.state?.player ? 'pc' : null,
      online: true,
      joinedAt: now,
      lastSeenAt: now,
    };
    if (member.role === 'host') room.hostClientId = member.clientId;
    room.members.push(member);
    return member;
  }

  _findMatchingSoloRoomForFreshDevice({ presetId = '', minRevision = 0 } = {}) {
    const cleanPreset = cleanString(presetId, 80);
    const soloRooms = Array.from(this.rooms.values())
      .filter((r) => r && r.sessionKind !== 'multiplayer')
      .sort((a, b) => {
        const revDiff = (Number(b.state?.revision) || 0) - (Number(a.state?.revision) || 0);
        if (revDiff !== 0) return revDiff;
        return String(b.updatedAt || '').localeCompare(String(a.updatedAt || ''));
      });
    if (cleanPreset) {
      const byPreset = soloRooms.find(
        (r) => (r.presetId === cleanPreset || r.state?.campaign?.presetId === cleanPreset || r.originCampaignId === cleanPreset),
      );
      if (byPreset && (Number(byPreset.state?.revision) || 0) >= minRevision) return byPreset;
    }
    return soloRooms.find((r) => (Number(r.state?.revision) || 0) > 1) || null;
  }

  /**
   * Dynamic Hybrid Frontend/Backend Continuity Handshake (`POST /api/sync/handshake`).
   * - Supports empty `campaigns: []` (pull-only mode for fresh devices!)
   * - Tracks explicit `room.sessionKind` (`'solo'` vs `'multiplayer'`) so Device B (`clientId != A`)
   *   syncing a solo save is NEVER misclassified as `skipped_multiplayer_session`!
   * - Always returns `{ ok, results, pulledCampaigns, rooms, vaultSlots, activeRoomCode }`.
   */
  syncHandshake(body = {}, options = {}) {
    const vaultStore = options.vaultStore || null;
    const clientId = cleanString(body.clientId, 80) || `sync-${randomUUID().slice(0, 12)}`;
    const nickname = cleanString(body.nickname, 40) || '同步玩家';
    const activeCampaignId = cleanString(body.activeCampaignId, 100);
    const defaultPin = typeof body.pin === 'string' ? body.pin : '';
    const campaigns = Array.isArray(body.campaigns) ? body.campaigns : [];

    const results = [];
    const seenRoomCodes = new Set();
    let activeRoomCode = '';

    for (const item of campaigns) {
      if (!item || typeof item !== 'object') continue;
      const incomingState = item.state && typeof item.state === 'object' ? item.state : null;
      const campaignId = cleanString(item.campaignId || incomingState?.campaign?.id || '', 100)
        || `camp-${randomUUID().slice(0, 8)}`;
      const itemPresetId = cleanString(item.presetId || incomingState?.campaign?.presetId || '', 80);
      const clientRev = Number.isFinite(Number(item.revision))
        ? Math.trunc(Number(item.revision))
        : (Number.isInteger(incomingState?.revision) ? incomingState.revision : 0);
      const isOfflineDirty = item.localOfflineDirty === true || incomingState?.syncMeta?.localOfflineDirty === true;

      let existingRoom = this.findRoomByCampaignOrCode({
        roomCode: item.roomCode || '',
        campaignId,
      });

      // v2.3.2: Strictly limit Cloud<->Local Auto-Sync to SOLO mode ONLY using explicit `room.sessionKind`
      // (NOT `clientId !== existingMember.clientId`, which previously blocked Device B!).
      const isExplicitMultiplayer =
        String(body.mode || item.mode || item.sessionKind || '').toLowerCase() === 'multiplayer'
        || Boolean(existingRoom && existingRoom.sessionKind === 'multiplayer');
      if (isExplicitMultiplayer) {
        if (existingRoom) seenRoomCodes.add(existingRoom.roomCode);
        results.push({
          campaignId,
          roomCode: existingRoom ? existingRoom.roomCode : cleanString(item.roomCode || '', 16).toUpperCase(),
          action: 'skipped_multiplayer_session',
          message: '联机多人房间采用按局实时同步，不覆盖单人云端存档。',
          shouldBroadcast: false,
        });
        continue;
      }

      // v2.3.2: Fresh-device smart match — if a brand-new device sends a clean `rev <= 1` starter campaign
      // while a solo cloud room (or Vault slot) already exists with matching presetId or `revision > 1`,
      // prefer pulling the cloud save (`pull_server`) instead of spawning duplicate rooms!
      if (!existingRoom && clientRev <= 1 && !isOfflineDirty) {
        const matchedSolo = this._findMatchingSoloRoomForFreshDevice({
          presetId: itemPresetId || campaignId,
          minRevision: 1,
        });
        if (matchedSolo) {
          const member = this._ensureSyncMember(matchedSolo, { clientId, nickname, pin: item.pin || defaultPin });
          this._persistRoom(matchedSolo);
          seenRoomCodes.add(matchedSolo.roomCode);
          const entry = {
            campaignId: matchedSolo.originCampaignId || matchedSolo.state?.campaign?.id || campaignId,
            requestedCampaignId: campaignId,
            roomCode: matchedSolo.roomCode,
            playerToken: member.playerToken,
            action: 'pull_server',
            revision: matchedSolo.state.revision,
            title: matchedSolo.state?.campaign?.title || matchedSolo.title || '',
            presetId: matchedSolo.presetId || matchedSolo.state?.campaign?.presetId || '',
            room: this.toPublicRoom(matchedSolo),
            state: this.getMaskedState(matchedSolo),
            shouldBroadcast: false,
          };
          results.push(entry);
          if (!activeRoomCode || campaignId === activeCampaignId) activeRoomCode = matchedSolo.roomCode;
          continue;
        }
        if (vaultStore) {
          const vSlots = vaultStore.listSlots();
          const matchedSlot = vSlots.find((s) =>
            (s.campaignId && s.campaignId === campaignId)
            || (itemPresetId && s.presetId === itemPresetId)
            || (Number(s.revision) || 0) > 1,
          );
          if (matchedSlot) {
            try {
              const fullSlot = vaultStore.getSlot(matchedSlot.slotId);
              const created = this.createRoom({
                nickname,
                clientId,
                pin: item.pin || defaultPin,
                sessionKind: 'solo',
                gmMode: 'server-engine',
                turnMode: 'all-ready',
                originCampaignId: fullSlot.slot.campaignId || campaignId,
                title: fullSlot.slot.title,
                state: fullSlot.state,
              });
              const createdRoom = this.requireRoom(created.roomCode);
              seenRoomCodes.add(created.roomCode);
              const entry = {
                campaignId: createdRoom.originCampaignId || campaignId,
                requestedCampaignId: campaignId,
                roomCode: created.roomCode,
                playerToken: created.playerToken,
                action: 'pull_server',
                fromVaultSlotId: matchedSlot.slotId,
                revision: createdRoom.state.revision,
                title: createdRoom.state?.campaign?.title || createdRoom.title || '',
                presetId: createdRoom.presetId || createdRoom.state?.campaign?.presetId || '',
                room: this.toPublicRoom(createdRoom),
                state: this.getMaskedState(createdRoom),
                shouldBroadcast: false,
              };
              results.push(entry);
              if (!activeRoomCode || campaignId === activeCampaignId) activeRoomCode = created.roomCode;
              continue;
            } catch { /* fall through to upload */ }
          }
        }
      }

      // Case A: No matching room on server yet -> upload as new solo room
      if (!existingRoom) {
        const created = this.createRoom({
          nickname,
          clientId,
          pin: item.pin || defaultPin,
          sessionKind: 'solo',
          gmMode: item.gmMode || 'server-engine',
          turnMode: item.turnMode || 'all-ready',
          preferredRoomCode: item.roomCode || '',
          originCampaignId: campaignId,
          title: incomingState?.campaign?.title || item.title || '同步跑团',
          state: incomingState || undefined,
        });
        const createdRoom = this.requireRoom(created.roomCode);
        if (createdRoom.state.syncMeta && typeof createdRoom.state.syncMeta === 'object') {
          createdRoom.state.syncMeta.localOfflineDirty = false;
          createdRoom.state.syncMeta.lastSyncedAt = nowIso();
          this._persistRoom(createdRoom);
        }
        seenRoomCodes.add(created.roomCode);
        const entry = {
          campaignId,
          roomCode: created.roomCode,
          playerToken: created.playerToken,
          action: 'uploaded_new',
          revision: createdRoom.state.revision,
          room: this.toPublicRoom(createdRoom),
          state: this.getMaskedState(createdRoom),
          shouldBroadcast: false,
        };
        results.push(entry);
        if (!activeRoomCode || campaignId === activeCampaignId) activeRoomCode = created.roomCode;
        continue;
      }

      const member = this._ensureSyncMember(existingRoom, { clientId, nickname, pin: item.pin || defaultPin });
      const serverRev = Number.isInteger(existingRoom.state?.revision) ? existingRoom.state.revision : 0;
      seenRoomCodes.add(existingRoom.roomCode);

      // Case B: Client has offline changes OR newer revision -> MANDATORY backup first, then adopt client state
      if (incomingState && (isOfflineDirty || clientRev > serverRev)) {
        const backupInfo = this._createPreResyncBackup(existingRoom, campaignId);
        this.captureSceneSnapshot(existingRoom);

        const prevState = existingRoom.state;
        const nextState = normalizeCampaignState(incomingState, { title: existingRoom.title });
        preserveUnrevealedSecrets(prevState, nextState);

        nextState.revision = Math.max(clientRev, serverRev + 1);
        nextState.updatedAt = nowIso();
        nextState.syncMeta = {
          ...(nextState.syncMeta && typeof nextState.syncMeta === 'object' ? nextState.syncMeta : {}),
          localOfflineDirty: false,
          lastSyncedAt: nowIso(),
          lastResyncBackupFile: backupInfo.fileName,
        };

        existingRoom.originCampaignId = existingRoom.originCampaignId || campaignId;
        existingRoom.state = nextState;
        existingRoom.title = nextState.campaign?.title || existingRoom.title;
        existingRoom.currentRound = {
          revision: nextState.revision,
          submissions: [],
          dispatchedAt: null,
        };
        existingRoom.lastTurnBatch = null;
        this._persistRoom(existingRoom);

        const entry = {
          campaignId,
          roomCode: existingRoom.roomCode,
          playerToken: member.playerToken,
          action: 'backed_up_server_and_adopted_client',
          backupFile: backupInfo.fileName,
          previousServerRevision: backupInfo.previousServerRevision,
          revision: nextState.revision,
          room: this.toPublicRoom(existingRoom),
          state: this.getMaskedState(existingRoom),
          shouldBroadcast: true,
        };
        results.push(entry);
        if (!activeRoomCode || campaignId === activeCampaignId) activeRoomCode = existingRoom.roomCode;
        continue;
      }

      // Case C: Server is already latest & client is not offline-dirty -> attach to server latest
      this._persistRoom(existingRoom);
      const entry = {
        campaignId,
        roomCode: existingRoom.roomCode,
        playerToken: member.playerToken,
        action: 'attached_to_server_latest',
        revision: existingRoom.state.revision,
        room: this.toPublicRoom(existingRoom),
        state: this.getMaskedState(existingRoom),
        shouldBroadcast: false,
      };
      results.push(entry);
      if (!activeRoomCode || campaignId === activeCampaignId) activeRoomCode = existingRoom.roomCode;
    }

    // Pull-discovery for fresh/secondary devices: expose ALL active solo cloud rooms not yet matched
    const pulledCampaigns = [];
    const activeSoloRooms = Array.from(this.rooms.values())
      .filter((r) => r && r.sessionKind !== 'multiplayer' && !seenRoomCodes.has(r.roomCode))
      .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));

    for (const soloRoom of activeSoloRooms) {
      if (soloRoom.pinHash && !verifyHash(defaultPin, soloRoom.pinHash)) {
        continue;
      }
      const member = this._ensureSyncMember(soloRoom, { clientId, nickname, pin: defaultPin });
      this._persistRoom(soloRoom);
      const pulledEntry = {
        campaignId: soloRoom.originCampaignId || soloRoom.state?.campaign?.id || soloRoom.roomCode,
        roomCode: soloRoom.roomCode,
        playerToken: member.playerToken,
        action: 'pull_server',
        revision: soloRoom.state.revision,
        title: soloRoom.state?.campaign?.title || soloRoom.title || '',
        presetId: soloRoom.presetId || soloRoom.state?.campaign?.presetId || '',
        room: this.toPublicRoom(soloRoom),
        state: this.getMaskedState(soloRoom),
        shouldBroadcast: false,
      };
      pulledCampaigns.push(pulledEntry);
      if (campaigns.length === 0) {
        results.push(pulledEntry);
      }
      if (!activeRoomCode) activeRoomCode = soloRoom.roomCode;
    }

    // Also include already-matched `pull_server` / `attached_to_server_latest` entries in `pulledCampaigns`
    for (const r of results) {
      if ((r.action === 'pull_server' || r.action === 'attached_to_server_latest') && !pulledCampaigns.some((p) => p.roomCode === r.roomCode)) {
        pulledCampaigns.push(r);
      }
    }

    return {
      ok: true,
      results,
      pulledCampaigns,
      rooms: this.listRooms(),
      vaultSlots: vaultStore ? vaultStore.listSlots() : [],
      activeRoomCode,
    };
  }
}
