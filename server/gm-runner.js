/**
 * Server-Side Autonomous Tool-Calling AI GM Engine (`server/gm-runner.js`)
 *
 * Powers `dsh-trpg-server v2.1.0` as a full standalone Mega-Engine Backend:
 * - Multi-step streaming OpenAI / DeepSeek tool-calling loop (`trpg_status`, `trpg_roll`, `trpg_update`).
 * - Enforces `directorConfig` sliders, Duration modes (`short-sprint`..`endless-chapters`),
 *   `rollConfig.triggerMode === "manual"` visual pending rolls (`checkPhase` + `poker_duel`),
 *   Fog-of-War & Trust-Gated sheets + zero-telltale Deception, Squad Splitting, AI Custom Event registration,
 *   4,010+ Character Initial Traits (`life-and-death-bond`), 12 Hot-Swappable Board-Game Modules (incl. Werewolf),
 *   and organic narrative-first rules (Zero Forced Checks / Zero Forced Exile).
 */
import { randomUUID } from 'node:crypto';
import {
  normalizeDirectorConfig,
  ensureBlueprint,
  updateBlueprint,
  unlockEnding,
  normalizePartyBeats,
  normalizeCompanionDossier,
  ensurePartyDossiers,
  ensurePerceivedLedger,
  updatePerceivedSheet,
  adjustPerceivedVital,
  ensureNpcBoard,
  upsertNpc,
  interactWithNpc,
  generateConservativeAutopilotAction,
  recordAwayDigestEntry,
  ensureSquadTopology,
  applySquadSplit,
  applyCompanionDeception,
  registerCustomEvent,
  advanceStageOrChapter,
  updateCompanionRelationship,
  revealCharacterSecret,
  transitionActorLifeStatus,
  reviveOrRecallCharacter,
  maskStateForPlayer,
  advanceTurnCounters,
  advanceBossClock,
  rollRandomEventIfDue,
  createPendingRoll,
  resolveManualRoll,
  compileDirectorSystemPrompt,
} from './engine-core/director-config.js';
import {
  ensureRichSystems,
  ensureCharacterShops,
  syncWorldFrameworkToSystems,
  adjustCurrency,
  grantInventoryItem,
  refreshShop,
  drawCard,
  grantProgression,
  syncPlayerLegacyAliases,
} from './engine-core/items-economy-skills.js';
import * as worldPresetsModule from './engine-core/world-presets.js';
import {
  normalizeBoardGameModules,
  ensureActorTraits,
  compileTraitsPrompt,
  compileBoardGameModulesPrompt,
  drawMidGameTraitChoices,
  assignSocialRoles,
  useWerewolfSkill,
  castSocialVote,
  executeBoardGameModuleAction,
  resolvePokerDuelCheck,
} from './engine-core/traits-werewolf.js';
import {
  ensureWorldMap,
  normalizeOffscreenNarratives,
  compileWorldMapPrompt,
  applyWorldMapAction,
} from './engine-core/world-map.js';
import { streamChatCompletion } from './llm-client.js';

const MAX_TOOL_ROUNDS = 8;
const MAX_ROOM_CHAT_HISTORY = 18;
const MAX_GM_CHAT_LOG = 40;

function nowIso() {
  return new Date().toISOString();
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function getMaxSeq(entries) {
  let max = 0;
  if (Array.isArray(entries)) {
    for (const item of entries) {
      const n = Number(item && item.seq);
      if (Number.isFinite(n) && n > max) max = n;
    }
  }
  return max;
}

/**
 * Hydrate all v2.1.0 Mega-Engine subsystems onto a campaign state safely and idempotently.
 */
export function hydrateMegaEngineState(state) {
  if (!state || typeof state !== 'object') return state;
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
  return state;
}

function findActorRef(state, query) {
  if (!query || typeof query !== 'string') return null;
  const needle = query.trim().toLowerCase();
  if (!needle) return null;

  if (state.player) {
    const aliases = ['pc', 'player', '主角', state.player.id, state.player.name, state.player.role]
      .filter(Boolean)
      .map((s) => String(s).toLowerCase());
    if (aliases.includes(needle)) return { isPlayer: true, actor: state.player };
  }

  const party = Array.isArray(state.party) ? state.party : [];
  for (const member of party) {
    if (!member) continue;
    const aliases = [member.id, member.name, member.publicRole, member.role]
      .filter(Boolean)
      .map((s) => String(s).toLowerCase());
    if (aliases.includes(needle)) return { isPlayer: false, actor: member };
  }

  if (needle.length >= 2) {
    if (state.player && String(state.player.name || '').toLowerCase().includes(needle)) {
      return { isPlayer: true, actor: state.player };
    }
    for (const member of party) {
      if (member && String(member.name || '').toLowerCase().includes(needle)) {
        return { isPlayer: false, actor: member };
      }
    }
  }
  return null;
}

export function buildGmOverviewText(state) {
  hydrateMegaEngineState(state);
  const c = state.campaign || {};
  const s = state.scene || {};
  const eco = state.economy || {};
  const prog = state.progression || {};
  const lines = [
    `《${c.title || '未命名剧本'}》${c.episode || ''}｜规则：${c.edition || '自由规则'}｜修订 rev ${state.revision ?? 0}`,
    `【当前场景】${s.act ? `${s.act} · ` : ''}${s.title || '待开场'} [${s.state || '进行中'}]`,
  ];
  if (s.summary) lines.push(`场景摘要：${s.summary}`);
  if (s.goal) lines.push(`眼下目标：${s.goal}`);
  if (s.context) lines.push(`场面正文：\n${s.context}`);
  if (Array.isArray(s.choices) && s.choices.length > 0) {
    lines.push(`当前选项（${s.selectionMode === 'multiple' ? '可多选' : '单选'}）：`);
    s.choices.forEach((ch, i) => lines.push(`  ${i + 1}. ${ch}`));
  }

  if (state.player) {
    const p = state.player;
    lines.push(
      `【主角】${p.name || '主角'}｜${p.role || ''}｜HP ${p.hp ?? 10}/${p.maxHp ?? 10}${p.qi !== undefined ? ` · 能量 ${p.qi}/${p.maxQi}` : ''}｜Lv.${prog.level ?? 1}（可用技能点 ${prog.skillPoints ?? 0}）｜钱包 ${eco.balance ?? 0} ${eco.currencyName || '金币'}`,
    );
  }

  if (Array.isArray(state.party) && state.party.length > 0) {
    lines.push('【同队与群像（含 GM 可见底牌）】');
    for (const m of state.party) {
      const rel = m.relationship || {};
      const unrevealedCount = Array.isArray(m.hiddenSecrets)
        ? m.hiddenSecrets.filter((sec) => sec && !sec.revealed).length
        : 0;
      lines.push(
        `  · ${m.name}（id:${m.id}）｜表象身份：${m.publicRole || m.role || '同伴'}｜真实立场：${m.faction || 'ally'}｜生死状态：${m.lifeStatus || 'active'}｜HP ${m.hp ?? 10}/${m.maxHp ?? 10}｜好感 ${rel.affinity ?? 20}/信赖 ${rel.trust ?? 30} [${rel.stage || '初识'}]｜未揭晓秘密 ${unrevealedCount} 条`,
      );
    }
  }

  if (state.pendingRoll) {
    lines.push(`【挂起中的手动检定】${state.pendingRoll.actor} · ${state.pendingRoll.label} (DC ${state.pendingRoll.dc})`);
  }
  if (state.lastManualRoll) {
    const lr = state.lastManualRoll;
    lines.push(`【最近一次手动掷骰结果】${lr.actor} · ${lr.label}：${lr.formulaText || lr.detail} => ${lr.outcomeLabel} (总值 ${lr.total} vs DC ${lr.dc})`);
  }
  return lines.join('\n');
}

/**
 * Execute `trpg_status`, `trpg_roll`, or `trpg_update` against an in-memory `room.state`.
 * Returns `{ textResult, stateMutated, sceneUpdated, pendingRollCreated }`.
 */
export function executeGmToolCall(state, toolName, rawArgs = {}, hooks = {}) {
  hydrateMegaEngineState(state);
  const args = rawArgs && typeof rawArgs === 'object' ? rawArgs : {};

  if (toolName === 'trpg_status') {
    const view = typeof args.view === 'string' ? args.view : 'overview';
    const limit = clamp(Number.isFinite(Number(args.limit)) ? Math.trunc(Number(args.limit)) : 20, 1, 100);
    if (view === 'overview') return { textResult: buildGmOverviewText(state), stateMutated: false };
    if (view === 'player') return { textResult: JSON.stringify({ player: state.player, progression: state.progression, skillTree: state.skillTree }, null, 2), stateMutated: false };
    if (view === 'party') return { textResult: JSON.stringify(maskStateForPlayer(state, { gmView: true }).party || [], null, 2), stateMutated: false };
    if (view === 'gm_secrets') {
      const secretsView = {
        blueprint: state.blueprint,
        boss: state.directorConfig?.boss,
        squadTopology: state.squadTopology,
        customEventPool: state.customEventPool || [],
        partySecrets: (state.party || []).map((m) => ({
          id: m.id,
          name: m.name,
          publicRole: m.publicRole || m.role,
          trueFaction: m.faction,
          lifeStatus: m.lifeStatus,
          relationship: m.relationship,
          deception: m.deception || null,
          socialRole: m.socialRole || null,
          traits: m.traits || [],
          hiddenSecrets: m.hiddenSecrets || [],
        })),
      };
      return { textResult: JSON.stringify(secretsView, null, 2), stateMutated: false };
    }
    if (view === 'blueprint') return { textResult: JSON.stringify(state.blueprint || {}, null, 2), stateMutated: false };
    if (view === 'shop') return { textResult: JSON.stringify({ economy: state.economy, shop: state.shop, inventory: state.inventory }, null, 2), stateMutated: false };
    if (view === 'clues') return { textResult: JSON.stringify(state.clues || [], null, 2), stateMutated: false };
    if (view === 'log') return { textResult: JSON.stringify((state.log || []).slice(-limit), null, 2), stateMutated: false };
    if (view === 'rolls') return { textResult: JSON.stringify((state.rolls || []).slice(-limit), null, 2), stateMutated: false };
    if (view === 'choices') return { textResult: JSON.stringify((state.choiceHistory || []).slice(-limit), null, 2), stateMutated: false };
    return { textResult: JSON.stringify(state, null, 2), stateMutated: false };
  }

  if (toolName === 'trpg_roll') {
    const triggerMode = state.directorConfig?.rollConfig?.triggerMode || 'manual';
    const checkPhase = typeof args.checkPhase === 'string' && args.checkPhase.trim()
      ? args.checkPhase.trim()
      : 'pre_action';
    const checkMethod = typeof args.checkMethod === 'string' && args.checkMethod.trim()
      ? args.checkMethod.trim()
      : 'dice';
    const spec = {
      actor: typeof args.actor === 'string' && args.actor.trim()
        ? args.actor.trim()
        : (state.player?.name || '主角'),
      label: typeof args.label === 'string' && args.label.trim() ? args.label.trim() : '行动检定',
      expression: typeof args.expression === 'string' ? args.expression.trim() : undefined,
      dc: Number.isFinite(Number(args.dc)) ? Math.trunc(Number(args.dc)) : undefined,
      skillId: typeof args.skillId === 'string' ? args.skillId.trim() : undefined,
      mode: typeof args.mode === 'string' ? args.mode : 'normal',
      checkPhase,
      checkMethod,
      handSize: Number.isFinite(Number(args.handSize)) ? Math.trunc(Number(args.handSize)) : undefined,
      opponentDifficulty: typeof args.opponentDifficulty === 'string' ? args.opponentDifficulty : undefined,
      stakesSuccess: typeof args.stakesSuccess === 'string' ? args.stakesSuccess : '',
      stakesFail: typeof args.stakesFail === 'string' ? args.stakesFail : '',
      reason: typeof args.reason === 'string' ? args.reason : '',
    };

    const pending = createPendingRoll(state, spec);
    if (triggerMode === 'manual' && args.forceAuto !== true) {
      const methodLabel = checkMethod === 'poker_duel' ? '♠ 扑克比手牌' : '🎲 掷骰检定';
      return {
        textResult: `已向玩家总览面板发起手动可视化检定请求（${methodLabel} · 时机：${checkPhase}）：「${pending.label}」（角色：${pending.actor}，目标 DC ${pending.dc}，匹配技能：${pending.skillName || '通用'} +${pending.skillBonus || 0}）。请立即调用 trpg_update(action="scene") 呈现检定前的紧张定格画面，切勿提前揭晓成败结果，等待玩家亲自完成检定后再演绎后果！`,
        stateMutated: true,
        pendingRollCreated: true,
      };
    }

    if (checkMethod === 'poker_duel') {
      const duel = resolvePokerDuelCheck(state, {
        actorId: 'pc',
        handSize: spec.handSize || 5,
        opponentDifficulty: spec.opponentDifficulty || 'normal',
        checkPhase,
      });
      state.pendingRoll = null;
      return {
        textResult: `♠ 扑克比手牌自动检定完成：${duel.summaryText || duel.outcomeLabel}`,
        stateMutated: true,
        pendingRollCreated: false,
      };
    }

    const resolved = resolveManualRoll(state, { mode: spec.mode, checkPhase, checkMethod });
    return {
      textResult: `🎲 自动检定完成：${resolved.actor} · ${resolved.label}｜${resolved.formulaText || resolved.detail}｜DC ${resolved.dc} => 【${resolved.outcomeLabel}】`,
      stateMutated: true,
      pendingRollCreated: false,
    };
  }

  if (toolName === 'trpg_update') {
    const action = typeof args.action === 'string' ? args.action.trim() : '';
    if (!action) {
      throw new Error('trpg_update 缺少 action 参数。');
    }

    if (action === 'scene') {
      if (typeof hooks.onBeforeSceneChange === 'function') {
        hooks.onBeforeSceneChange();
      }
      const scene = state.scene && typeof state.scene === 'object' ? state.scene : {};
      if (args.id !== undefined) scene.id = String(args.id);
      if (args.act !== undefined) scene.act = String(args.act);
      if (args.title !== undefined) scene.title = String(args.title);
      if (args.summary !== undefined) scene.summary = String(args.summary);
      if (args.goal !== undefined) scene.goal = String(args.goal);
      if (args.state !== undefined) scene.state = String(args.state);
      if (typeof args.context === 'string') scene.context = args.context;

      if (Array.isArray(args.choices)) {
        scene.choices = args.choices.slice(0, 7).map((c) => String(c));
      } else if (!Array.isArray(scene.choices)) {
        scene.choices = [];
      }

      if (Array.isArray(args.choiceContexts)) {
        scene.choiceContexts = scene.choices.map((_, idx) =>
          String(args.choiceContexts[idx] || '审慎权衡局势后采取这一行动。'),
        );
      } else {
        scene.choiceContexts = scene.choices.map((_, idx) =>
          (Array.isArray(scene.choiceContexts) && scene.choiceContexts[idx]) || '根据当前场面做出的抉择。',
        );
      }

      scene.selectionMode = args.selectionMode === 'multiple' ? 'multiple' : 'single';
      if (Array.isArray(args.partyBeats)) {
        scene.partyBeats = normalizePartyBeats(args.partyBeats, state);
      } else if (!Array.isArray(scene.partyBeats)) {
        scene.partyBeats = [];
      }

      if (Array.isArray(args.offscreenNarratives)) {
        scene.offscreenNarratives = normalizeOffscreenNarratives(args.offscreenNarratives, state);
        if (state.worldMap) state.worldMap.lastOffscreenNarratives = scene.offscreenNarratives;
      } else if (!Array.isArray(scene.offscreenNarratives)) {
        scene.offscreenNarratives = [];
      }

      state.scene = scene;
      delete state.pendingChoice;
      if (state.campaign && state.campaign.status === 'draft') {
        state.campaign.status = 'playing';
        state.campaign.statusLabel = '进行中';
      }

      advanceTurnCounters(state, { turns: 1 });
      let eventNotice = '';
      const dueEvt = rollRandomEventIfDue(state);
      if (dueEvt && dueEvt.triggered && dueEvt.event) {
        state.lastTriggeredEvent = dueEvt.event;
        eventNotice = `（🎲 导演引擎触发了本拍随机突发事件：【${dueEvt.event.categoryLabel} · ${dueEvt.event.title}】${dueEvt.event.hook} —— 可在下一拍自然融入剧情！）`;
      }

      // Record conservative AI autopilot digest entries for any currently away/autopiloted actors
      if (state.autopilot && typeof state.autopilot === 'object') {
        for (const [aid, ap] of Object.entries(state.autopilot)) {
          if (ap && ap.enabled) {
            const autoAct = generateConservativeAutopilotAction(state, aid);
            recordAwayDigestEntry(state, {
              actorId: aid,
              sceneTitle: scene.title || '',
              summary: scene.summary || '线上小队推进了新一幕剧情。',
              actorAction: autoAct?.actionText || autoAct?.summary || '保持稳妥防卫、照应队友并节省资源',
            });
          }
        }
      }

      return {
        textResult: `场景已更新为「${scene.act ? `${scene.act} · ` : ''}${scene.title || '新场景'}」（${scene.choices.length} 个选项，同伴分镜 ${scene.partyBeats.length} 条）。${eventNotice}`,
        stateMutated: true,
        sceneUpdated: true,
      };
    }

    if (action === 'character') {
      const targetName = typeof args.actor === 'string' && args.actor.trim()
        ? args.actor.trim()
        : (typeof args.name === 'string' && args.name.trim() ? args.name.trim() : 'pc');

      let found = findActorRef(state, targetName);
      if (!found && args.create === true) {
        if (!state.player || targetName.toLowerCase() === 'pc' || args.isProtagonist === true) {
          state.player = {
            id: 'pc',
            name: typeof args.name === 'string' && args.name.trim() ? args.name.trim() : '主角',
            role: typeof args.role === 'string' ? args.role.trim() : '',
            path: typeof args.path === 'string' ? args.path.trim() : '',
            realm: typeof args.realm === 'string' ? args.realm.trim() : '',
            school: typeof args.school === 'string' ? args.school.trim() : '',
            hp: Number.isFinite(Number(args.maxHp)) ? Math.trunc(Number(args.maxHp)) : 12,
            maxHp: Number.isFinite(Number(args.maxHp)) ? Math.trunc(Number(args.maxHp)) : 12,
            status: '正常',
            conditions: [],
            abilities: [],
            items: [],
            skills: [],
          };
          found = { isPlayer: true, actor: state.player };
        } else {
          if (!Array.isArray(state.party)) state.party = [];
          const newId = typeof args.id === 'string' && args.id.trim()
            ? args.id.trim()
            : `ally-${randomUUID().replace(/-/g, '').slice(0, 6)}`;
          const dossier = normalizeCompanionDossier(
            {
              id: newId,
              name: typeof args.name === 'string' && args.name.trim() ? args.name.trim() : targetName,
              role: args.role || args.publicRole || '同伴',
              publicRole: args.publicRole || args.role || '同伴',
              path: args.path || '',
              school: args.school || '',
              gender: args.gender || '',
              age: args.age,
              hp: Number.isFinite(Number(args.maxHp)) ? Math.trunc(Number(args.maxHp)) : 12,
              maxHp: Number.isFinite(Number(args.maxHp)) ? Math.trunc(Number(args.maxHp)) : 12,
              faction: args.faction || 'ally',
              hiddenSecrets: Array.isArray(args.hiddenSecrets) ? args.hiddenSecrets : [],
              quote: args.quote || '',
              note: args.note || '',
            },
            state.directorConfig,
          );
          state.party.push(dossier);
          found = { isPlayer: false, actor: dossier };
        }
      }

      if (!found) {
        throw new Error(`找不到角色「${targetName}」（如需新建请传 create: true）。`);
      }

      const actor = found.actor;
      for (const field of ['maxHp', 'maxQi', 'guard', 'resolve']) {
        if (typeof args[field] === 'number' && Number.isFinite(args[field])) {
          actor[field] = Math.trunc(args[field]);
        }
      }
      if (typeof args.hp === 'number' && Number.isFinite(args.hp)) actor.hp = Math.trunc(args.hp);
      if (typeof args.hpDelta === 'number' && Number.isFinite(args.hpDelta)) {
        actor.hp = (Number(actor.hp) || 0) + Math.trunc(args.hpDelta);
      }
      if (typeof args.qi === 'number' && Number.isFinite(args.qi)) actor.qi = Math.trunc(args.qi);
      if (typeof args.qiDelta === 'number' && Number.isFinite(args.qiDelta)) {
        actor.qi = (Number(actor.qi) || 0) + Math.trunc(args.qiDelta);
      }
      if (typeof actor.maxHp === 'number' && actor.maxHp > 0) {
        actor.hp = clamp(Number(actor.hp) || 0, 0, actor.maxHp);
      }
      if (typeof actor.maxQi === 'number' && actor.maxQi > 0) {
        actor.qi = clamp(Number(actor.qi) || 0, 0, actor.maxQi);
      }

      for (const strKey of ['name', 'role', 'publicRole', 'path', 'realm', 'school', 'status', 'quote', 'note']) {
        if (typeof args[strKey] === 'string' && args[strKey].trim()) {
          actor[strKey] = args[strKey].trim();
        }
      }
      if (args.attributes && typeof args.attributes === 'object' && !Array.isArray(args.attributes)) {
        actor.attributes = { ...(actor.attributes || {}), ...args.attributes };
      }
      if (Array.isArray(args.customStats)) {
        actor.customStats = args.customStats;
      }
      if (Array.isArray(args.conditions)) {
        actor.conditions = args.conditions.map(String);
      }
      if (typeof args.addItem === 'string' && args.addItem.trim()) {
        if (found.isPlayer) {
          grantInventoryItem(state, { name: args.addItem.trim(), category: 'consumable' }, 1);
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

      const notes = [`已更新角色「${actor.name}」`];

      if (!found.isPlayer && (
        args.affinityDelta !== undefined
        || args.trustDelta !== undefined
        || args.romanceStage !== undefined
        || args.addMemory !== undefined
      )) {
        const relRes = updateCompanionRelationship(state, actor.id || actor.name, {
          affinityDelta: args.affinityDelta,
          trustDelta: args.trustDelta,
          romanceStage: args.romanceStage,
          addMemory: args.addMemory,
        });
        if (relRes && relRes.summary) notes.push(relRes.summary);
      }

      if (typeof args.lifeStatus === 'string' && args.lifeStatus.trim()) {
        const targetStatus = args.lifeStatus.trim();
        if (targetStatus === 'active' && actor.lifeStatus && actor.lifeStatus !== 'active') {
          const revRes = reviveOrRecallCharacter(state, actor.id || actor.name, {
            reason: args.reason || '剧情回归',
          });
          notes.push(revRes.summary || `状态变为 ${actor.lifeStatus}`);
        } else {
          const trRes = transitionActorLifeStatus(state, actor.id || actor.name, targetStatus, {
            reason: args.reason || '',
          });
          notes.push(trRes.summary || `生死状态 -> ${trRes.lifeStatus || targetStatus}`);
        }
      }

      if (typeof args.goldDelta === 'number' && args.goldDelta !== 0) {
        const cur = adjustCurrency(state, args.goldDelta, { reason: args.reason || '剧情变动' });
        notes.push(cur.summary || `货币变动 ${args.goldDelta}`);
      }
      if (args.xpDelta || args.skillPointsDelta || args.statPointsDelta) {
        const prg = grantProgression(state, {
          xp: Number(args.xpDelta) || 0,
          skillPoints: Number(args.skillPointsDelta) || 0,
          statPoints: Number(args.statPointsDelta) || 0,
        });
        if (prg && prg.summary) notes.push(prg.summary);
      }

      syncPlayerLegacyAliases(state);
      return { textResult: notes.join('；'), stateMutated: true };
    }

    if (action === 'reveal') {
      const revealed = revealCharacterSecret(state, {
        actor: args.actor,
        secretId: args.secretId,
        revealTitle: args.revealTitle,
        category: args.category,
        truth: args.truth,
        newPublicRole: args.newPublicRole,
        faction: args.faction || args.revealedFaction,
      });
      if (!Array.isArray(state.log)) state.log = [];
      const seq = getMaxSeq(state.log) + 1;
      state.log.push({
        seq,
        kind: 'clue',
        title: `🔓 底牌揭晓 · ${revealed.actorName || args.actor || ''}`,
        text: revealed.summary || args.truth || '隐藏的秘密已被揭开。',
        time: nowIso(),
      });
      return {
        textResult: revealed.summary || '已揭晓该角色的隐藏底牌。',
        stateMutated: true,
      };
    }

    if (action === 'blueprint') {
      const bp = updateBlueprint(state, args);
      if (typeof args.unlockEnding === 'string' && args.unlockEnding.trim()) {
        unlockEnding(state, args.unlockEnding.trim(), {
          title: args.endingTitle,
          epilogue: args.epilogue,
        });
      }
      return {
        textResult: `宏观剧本骨架与 6 结局收敛度已更新（当前主冲突：${bp.centralConflict || '已记录'}）。`,
        stateMutated: true,
      };
    }

    if (action === 'forge_world') {
      const rawFw = args.worldFramework && typeof args.worldFramework === 'object'
        ? args.worldFramework
        : args;
      if (typeof worldPresetsModule.applyWorldFramework === 'function') {
        worldPresetsModule.applyWorldFramework(state, rawFw);
      } else {
        state.worldFramework = rawFw;
        syncWorldFrameworkToSystems(state);
      }
      hydrateMegaEngineState(state);
      return {
        textResult: `✨ 世界观锻造完成！已为《${state.campaign?.title || '新剧本'}》动态装载专属属性、货币「${state.economy?.currencyName || '金币'}」、专属商城货架与专属技能树。`,
        stateMutated: true,
        sceneUpdated: Boolean(rawFw.openingScene),
      };
    }

    if (action === 'economy') {
      const summaries = [];
      const delta = Number(args.goldDelta ?? args.amount ?? 0);
      if (Number.isFinite(delta) && delta !== 0) {
        const res = adjustCurrency(state, delta, { reason: args.reason || 'GM 奖惩' });
        summaries.push(res.summary || `货币 ${delta > 0 ? `+${delta}` : delta}`);
      }
      if (args.grantItem) {
        const gi = grantInventoryItem(state, args.grantItem, Number(args.qty) || 1);
        summaries.push(gi.summary || '已发放道具');
      }
      if (typeof args.drawDeck === 'string' && args.drawDeck.trim()) {
        const dcRes = drawCard(state, args.drawDeck.trim(), Number(args.count) || 1);
        summaries.push(dcRes.summary || `已抽取 ${args.drawDeck} 卡牌`);
      }
      if (args.xp || args.skillPoints || args.statPoints) {
        const gp = grantProgression(state, {
          xp: Number(args.xp) || 0,
          skillPoints: Number(args.skillPoints) || 0,
          statPoints: Number(args.statPoints) || 0,
        });
        summaries.push(gp.summary || '已发放成长奖励');
      }
      if (args.refreshShop === true) {
        refreshShop(state, { free: true });
        summaries.push('商城货架已刷新');
      }
      return {
        textResult: summaries.join('；') || '经济与奖励状态已更新。',
        stateMutated: true,
      };
    }

    if (action === 'boss') {
      const boss = state.directorConfig.boss;
      if (typeof args.name === 'string' && args.name.trim()) boss.name = args.name.trim();
      if (typeof args.title === 'string') boss.title = args.title.trim();
      if (typeof args.currentPhase === 'number') boss.currentPhase = clamp(Math.trunc(args.currentPhase), 1, boss.phases || 4);
      if (typeof args.addWeakness === 'string' && args.addWeakness.trim()) {
        if (!Array.isArray(boss.discoveredWeaknesses)) boss.discoveredWeaknesses = [];
        if (!boss.discoveredWeaknesses.includes(args.addWeakness.trim())) {
          boss.discoveredWeaknesses.push(args.addWeakness.trim());
        }
      }
      if (args.doomDelta !== undefined || args.doomValue !== undefined) {
        advanceBossClock(
          state,
          args.doomValue !== undefined ? { value: Number(args.doomValue) } : Number(args.doomDelta) || 1,
        );
      }
      return {
        textResult: `大 Boss「${boss.name}」状态已更新（阶段 P${boss.currentPhase}/${boss.phases}，终局倒计时 ${boss.doomClock.value}/${boss.doomClock.max}）。`,
        stateMutated: true,
      };
    }

    if (action === 'clue') {
      const title = String(args.title || '').trim();
      const detail = String(args.detail || '').trim();
      if (!title || !detail) throw new Error('action=clue 需要非空的 title 与 detail。');
      if (!Array.isArray(state.clues)) state.clues = [];
      let clue = state.clues.find((c) => c && c.title === title);
      const existed = Boolean(clue);
      if (!clue) {
        clue = {
          id: `clue-${String(state.clues.length + 1).padStart(2, '0')}`,
          title,
          detail,
          status: typeof args.status === 'string' && args.status.trim() ? args.status.trim() : '线索',
        };
        state.clues.push(clue);
      } else {
        clue.detail = detail;
        if (typeof args.status === 'string' && args.status.trim()) clue.status = args.status.trim();
      }
      return {
        textResult: existed ? `线索「${title}」已更新。` : `新线索「${title}」已记入线索簿。`,
        stateMutated: true,
      };
    }

    if (action === 'clock') {
      if (!state.clock || typeof state.clock !== 'object') {
        state.clock = { label: '局势倒计时', value: 0, max: 4, note: '' };
      }
      if (typeof args.label === 'string' && args.label.trim()) state.clock.label = args.label.trim();
      if (typeof args.max === 'number' && args.max > 0) state.clock.max = Math.trunc(args.max);
      if (typeof args.note === 'string') state.clock.note = args.note;
      if (typeof args.value === 'number') state.clock.value = Math.trunc(args.value);
      else if (typeof args.delta === 'number') state.clock.value = (Number(state.clock.value) || 0) + Math.trunc(args.delta);
      state.clock.value = clamp(Number(state.clock.value) || 0, 0, state.clock.max || 4);
      return {
        textResult: `倒计时「${state.clock.label}」= ${state.clock.value}/${state.clock.max}。`,
        stateMutated: true,
      };
    }

    if (action === 'flag') {
      const key = String(args.key || '').trim();
      if (!key) throw new Error('action=flag 需要非空 key。');
      if (!state.flags || typeof state.flags !== 'object') state.flags = {};
      state.flags[key] = args.value === undefined ? true : args.value;
      return { textResult: `已记录剧情旗标 ${key}。`, stateMutated: true };
    }

    if (action === 'log') {
      const text = String(args.text || '').trim();
      if (!text) throw new Error('action=log 需要非空 text。');
      if (!Array.isArray(state.log)) state.log = [];
      const seq = getMaxSeq(state.log) + 1;
      state.log.push({
        seq,
        kind: typeof args.kind === 'string' && args.kind.trim() ? args.kind.trim() : 'note',
        title: typeof args.title === 'string' ? args.title.trim() : '',
        text,
        time: nowIso(),
      });
      return { textResult: `已记入战报 #${seq}。`, stateMutated: true };
    }

    if (action === 'ending') {
      delete state.pendingChoice;
      if (!state.campaign || typeof state.campaign !== 'object') state.campaign = {};
      state.campaign.status = 'finished';
      state.campaign.statusLabel = '已完结';
      const endingKey = typeof args.endingKey === 'string' && args.endingKey.trim() ? args.endingKey.trim() : 'heroic';
      const title = typeof args.title === 'string' && args.title.trim() ? args.title.trim() : '本话完结';
      const text = typeof args.text === 'string' ? args.text.trim() : '';
      state.ending = { endingKey, title, text, time: nowIso() };
      unlockEnding(state, endingKey, { title, epilogue: text });
      if (!Array.isArray(state.log)) state.log = [];
      state.log.push({
        seq: getMaxSeq(state.log) + 1,
        kind: 'ending',
        title,
        text: text || '故事落下帷幕。',
        time: nowIso(),
      });
      return { textResult: `已达成结局【${title}】（已点亮终局图鉴 ${endingKey}）。`, stateMutated: true };
    }

    if (action === 'squad_split') {
      const topo = applySquadSplit(state, args);
      return {
        textResult: `小队分队/阵营拓扑已更新（模式：${topo.mode}，当前编组 ${Array.isArray(topo.groups) ? topo.groups.length : 0} 组）。`,
        stateMutated: true,
      };
    }

    if (action === 'deception') {
      const dec = applyCompanionDeception(state, args);
      return {
        textResult: dec?.summary || `已更新角色伪装/藏私状态（${args.subAction || 'set'}）。`,
        stateMutated: true,
      };
    }

    if (action === 'register_event') {
      const reg = registerCustomEvent(state, args);
      return {
        textResult: reg?.summary || `已将自定义动态事件「${args.title || '未命名事件'}」注入本局随机事件池。`,
        stateMutated: true,
      };
    }

    if (action === 'social_skill') {
      const sub = typeof args.subAction === 'string' ? args.subAction.trim().toLowerCase() : '';
      if (sub === 'assign') {
        const res = assignSocialRoles(state, args.roleMap || 'auto');
        return {
          textResult: res?.summary || '已为角色分配心理博弈/狼人杀暗牌身份。',
          stateMutated: true,
        };
      }
      if (sub === 'vote') {
        const res = castSocialVote(state, args.votes || {});
        return {
          textResult: res?.narrativePrompt || res?.summary || '已完成放逐投票结算。',
          stateMutated: true,
        };
      }
      if (sub === 'board_module' && args.moduleId) {
        const res = executeBoardGameModuleAction(state, args.moduleId, args.moduleAction || args.skillId || 'act', args.params || args);
        return {
          textResult: res?.narrativePrompt || res?.summary || `已执行桌游模块 ${args.moduleId} 指令。`,
          stateMutated: true,
        };
      }
      const res = useWerewolfSkill(state, args);
      return {
        textResult: res?.narrativePrompt || res?.summary || '已结算神职/狼人杀技能效果。',
        stateMutated: true,
      };
    }

    if (action === 'stage_advance') {
      const adv = advanceStageOrChapter(state, args);
      return {
        textResult: adv?.summary || '已推进关卡节点 / 章节进度。',
        stateMutated: true,
      };
    }

    if (action === 'map_action') {
      const mapRes = applyWorldMapAction(state, args);
      return {
        textResult: mapRes?.summary || `已执行世界地图指令（${args.subAction || 'travel'}）。`,
        stateMutated: true,
      };
    }

    if (action === 'update_perceived') {
      let res;
      if ((args.hpDelta !== undefined || args.qiDelta !== undefined) && !args.attributes && !args.items) {
        res = adjustPerceivedVital(state, args);
      } else {
        res = updatePerceivedSheet(state, args);
      }
      return {
        textResult: res?.summary || '已更新玩家视角的认知档案（perceivedBy）。',
        stateMutated: true,
      };
    }

    if (action === 'npc_action') {
      const sub = typeof args.subAction === 'string' ? args.subAction.trim().toLowerCase() : 'interact';
      const res = sub === 'upsert' ? upsertNpc(state, args.npc || args) : interactWithNpc(state, args);
      return {
        textResult: res?.summary || '已更新活态世界 NPC 互动状态。',
        stateMutated: true,
      };
    }

    if (action === 'trait_draft') {
      const res = drawMidGameTraitChoices(state, args.actorId || 'pc', {
        count: Number(args.count) || 3,
        triggerReason: args.triggerReason || args.reason || '局中里程碑觉醒',
        category: args.category || undefined,
      });
      return {
        textResult: res?.summary || '已为角色派发局中三选一词条觉醒抽卡！',
        stateMutated: true,
      };
    }

    throw new Error(`不支持的 trpg_update action: ${action}`);
  }

  throw new Error(`未知的跑团工具：${toolName}`);
}

export const GM_TOOL_DEFINITIONS = [
  {
    type: 'function',
    function: {
      name: 'trpg_status',
      description: '读取当前跑团权威存档状态（包含主角、同队、线索、战报、骰点、商店与 GM 专属隐藏迷雾底牌 gm_secrets）。',
      parameters: {
        type: 'object',
        properties: {
          view: {
            type: 'string',
            enum: ['overview', 'player', 'party', 'gm_secrets', 'blueprint', 'shop', 'clues', 'log', 'rolls', 'choices', 'full'],
            description: '要查看的存档切片，查看同伴隐藏身份/好感真值请用 gm_secrets。',
          },
          limit: { type: 'integer', description: '日志条数上限（默认 20）。' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'trpg_roll',
      description: '发起一次跑团行动检定。在默认手动检定模式（triggerMode=manual）下，会向玩家总览面板弹出可视化掷骰台等待玩家亲手点击掷骰。',
      parameters: {
        type: 'object',
        properties: {
          actor: { type: 'string', description: '执行检定的角色名。' },
          label: { type: 'string', description: '检定名称，例如「潜行撬锁」「洞察谎言」「剑术格挡」。' },
          dc: { type: 'integer', description: '目标难度 DC（D20 标准为 10~18）。' },
          skillId: { type: 'string', description: '可选匹配的技能 ID。' },
          mode: { type: 'string', enum: ['normal', 'advantage', 'disadvantage'] },
          checkPhase: {
            type: 'string',
            enum: ['pre_action', 'mid_exchange', 'post_consequence'],
            description: '检定与对话/行动的逻辑时机：pre_action(行动前先置)、mid_exchange(交锋中即时对抗)、post_consequence(行动后结算)。切勿强行每回合检定！',
          },
          checkMethod: {
            type: 'string',
            enum: ['dice', 'poker_duel', 'coin_gambit', 'verify_duel'],
            description: '检定手段：dice(常规掷骰) 或 poker_duel(54张扑克比手牌对决) 等。',
          },
          stakesSuccess: { type: 'string', description: '检定成功时的预期收益简述。' },
          stakesFail: { type: 'string', description: '检定失败时的风险代价简述。' },
          forceAuto: { type: 'boolean', description: '仅用于纯环境暗骰时设为 true；玩家行动检定请保持 false 让玩家亲手投骰！' },
        },
        required: ['label'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'trpg_update',
      description: '更新跑团存档：推进场景与选项(scene，含同伴自主分镜 partyBeats 与多视角平行旁白 offscreenNarratives)、更新角色/好感/生死(character)、揭晓迷雾秘密(reveal)、更新6结局骨架(blueprint)、动态锻造自定义新世界(forge_world)、发放货币道具经验(economy)、推进Boss倒计时(boss)、突发分队/阵营撕裂(squad_split)、设置隐藏伪装/高信赖背刺(deception)、注册自定义动态随机事件(register_event)、执行狼人杀/桌游模块技能(social_skill)、推进速通节点或无限章节(stage_advance)、世界地图移动/解锁迷雾/解锁位面/注册新地点/进出副本(map_action)、线索(clue)、倒计时(clock)、战报(log)、完结(ending)。',
      parameters: {
        type: 'object',
        properties: {
          action: {
            type: 'string',
            enum: [
              'scene', 'character', 'reveal', 'blueprint', 'forge_world', 'economy', 'boss',
              'squad_split', 'deception', 'register_event', 'social_skill', 'stage_advance', 'map_action',
              'update_perceived', 'npc_action', 'trait_draft',
              'clue', 'clock', 'flag', 'log', 'ending',
            ],
          },
          subAction: { type: 'string', description: '用于 squad_split / deception / social_skill / map_action / npc_action(upsert|interact)。' },
          viewerId: { type: 'string', description: 'update_perceived 的观察者角色 ID（默认 pc）。' },
          npcId: { type: 'string' },
          actionType: { type: 'string', enum: ['chat', 'barter', 'intel', 'side_quest', 'spar'] },
          triggerReason: { type: 'string' },
          destinationId: { type: 'string' },
          locationId: { type: 'string' },
          realmId: { type: 'string' },
          location: { type: 'object', description: 'map_action register_location 时的新地点配置对象。' },
          offscreenNarratives: {
            type: 'array',
            description: '多视角平行旁白：当部分同伴未与主角同行而留在其他地点时，用 1~2 条简明旁白交代她们此时在世界另一边的自主行动。',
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
          groups: { type: 'array', description: 'squad_split 的分队/阵营分组数组。', items: { type: 'object' } },
          deceptionDc: { type: 'integer' },
          hiddenItems: { type: 'array', items: { type: 'string' } },
          plantedFakeItems: { type: 'array', items: { type: 'string' } },
          canBetrayAtHighTrust: { type: 'boolean' },
          category: { type: 'string' },
          hook: { type: 'string' },
          suggestedImpact: { type: 'string' },
          moduleId: { type: 'string' },
          skillId: { type: 'string' },
          targetActorId: { type: 'string' },
          votes: { type: 'object' },
          id: { type: 'string' },
          act: { type: 'string', description: '幕次名称，如「第一幕」。' },
          title: { type: 'string', description: '场景/线索/战报/结局标题。' },
          state: { type: 'string', description: '场景状态短标签，如「调查中」「危机交锋」「夜谈休整」。' },
          summary: { type: 'string', description: '一句话场景摘要。' },
          goal: { type: 'string', description: '眼下小队目标。' },
          context: {
            type: 'string',
            description: '正式跑团剧场场面正文！请采用【GM 场面】环境描写 + 【角色名 · 动作神态】「台词」的立体剧场格式。',
          },
          partyBeats: {
            type: 'array',
            description: '本拍在场同伴的自主行动与发言列表（每幕推荐给出 1~3 条，让队友鲜活主动参与而非木头桩子！）。',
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
          choices: {
            type: 'array',
            description: '给玩家的 3~5 个行动选项（其中至少 1~2 项可与在场同伴的自主提议配合、制止或互动）。',
            items: { type: 'string' },
          },
          choiceContexts: {
            type: 'array',
            description: '与 choices 等长的逐项依据/风险提示。',
            items: { type: 'string' },
          },
          selectionMode: { type: 'string', enum: ['single', 'multiple'] },
          actor: { type: 'string', description: '目标角色 ID 或名字（主角填 pc）。' },
          create: { type: 'boolean' },
          name: { type: 'string' },
          role: { type: 'string' },
          publicRole: { type: 'string' },
          faction: { type: 'string', enum: ['ally', 'neutral-recruitable', 'unrecruitable-rival', 'undercover-traitor', 'hostile'] },
          lifeStatus: { type: 'string', enum: ['active', 'incapacitated', 'mia_exited', 'turned_hostile', 'dead'] },
          hp: { type: 'integer' },
          hpDelta: { type: 'integer' },
          maxHp: { type: 'integer' },
          qi: { type: 'integer' },
          qiDelta: { type: 'integer' },
          maxQi: { type: 'integer' },
          affinityDelta: { type: 'integer', description: '好感度/心动值变化（如 +5 或 -3）。' },
          trustDelta: { type: 'integer', description: '信赖默契变化。' },
          romanceStage: { type: 'string' },
          addMemory: { type: 'string', description: '写入「她记住的瞬间」的一句话具体回忆。' },
          addItem: { type: 'string' },
          removeItem: { type: 'string' },
          secretId: { type: 'string' },
          truth: { type: 'string' },
          newPublicRole: { type: 'string' },
          goldDelta: { type: 'integer' },
          xpDelta: { type: 'integer' },
          skillPointsDelta: { type: 'integer' },
          doomDelta: { type: 'integer' },
          detail: { type: 'string' },
          text: { type: 'string' },
          kind: { type: 'string' },
          endingKey: { type: 'string', enum: ['true', 'heroic', 'bittersweet', 'twist', 'bond', 'doom'] },
          convergence: { type: 'object', description: '6 结局收敛倾向调整，例如 { "true": 45, "bond": 60 }。' },
          worldFramework: { type: 'object', description: 'action=forge_world 时传入的完整世界观专属属性/货币/商城/技能树/同伴与开场配置。' },
        },
        required: ['action'],
      },
    },
  },
];

function buildServerGmSystemPrompt(state) {
  hydrateMegaEngineState(state);
  const directorBlock = compileDirectorSystemPrompt(state);
  const traitsBlock = compileTraitsPrompt(state);
  const modulesBlock = compileBoardGameModulesPrompt(state);
  const mapBlock = compileWorldMapPrompt(state);
  const stateBlock = buildGmOverviewText(state);

  return [
    '你是《跑团台 · TRPG Desk v2.3》服务端巨型游戏引擎的专属 AI 主持人（AI GM）。',
    '你通过调用工具 `trpg_status`、`trpg_roll`、`trpg_update` 直接驱动权威跑团存档与所有联机玩家的实时画面。',
    '',
    '【核心主持铁律】',
    '1. 正式跑团剧场分镜：在 `scene.context` 与回复正文中，采用高沉浸度的【GM 场面】环境镜头 + 【角色名 · 神态/小动作】「角色个性化台词」，绝不把跑团写成只有主角一个人自言自语的单机小说！',
    '2. 同伴自主行动 (`partyBeats`) 与平行视角旁白 (`offscreenNarratives`)：每次调用 `trpg_update(action="scene")` 时，为在场同伴填写 `partyBeats`；若有未同行同伴身处世界地图其他地点，填写 1~2 条 `offscreenNarratives` 展现此时另一边正在发生的事！',
    '3. 叙事流畅优先 · 绝不强迫每回合掷骰或放逐：纯对话、情感升温、探索与日常场景请自然推进，仅在真正高风险或强对抗动作时才按逻辑时机 (`pre_action` / `mid_exchange` / `post_consequence`) 发起 `trpg_roll`（支持常规掷骰或 `poker_duel` 扑克比手牌）。合作剧本严禁强行发动放逐投票！',
    '4. 底牌档案与严格视角隔离：在玩家通过信赖度解锁、技能验真或剧情推理揭开真相前，严禁剧透同伴尚未解锁的 `hiddenSecrets.truth`、`deception` 或潜伏阵营！当同伴在对话中向玩家透露或谎报自身属性/随身物品时，调用 `trpg_update(action="update_perceived")` 将其声称的数值写入玩家认知账本 (`perceivedBy`)！',
    '5. 活态世界支线与局中觉醒：尊重玩家与世界 NPC 的闲聊/换物/支线任务 (`npc_action`) 而不强推主线；在角色突破里程碑时可调用 `trait_draft` 发放三选一词条觉醒抽卡；对离线托管角色执行稳妥保守策略！',
    '',
    directorBlock,
    traitsBlock || '',
    modulesBlock || '',
    mapBlock || '',
    '',
    '【当前权威存档快照（含 GM 专属未遮罩视角）】',
    stateBlock,
  ].filter(Boolean).join('\n');
}

function safeParseToolArgs(rawArgs) {
  if (!rawArgs) return {};
  if (typeof rawArgs === 'object') return rawArgs;
  const text = String(rawArgs).trim();
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    const stripped = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
    try {
      return JSON.parse(stripped);
    } catch {
      const start = stripped.indexOf('{');
      const end = stripped.lastIndexOf('}');
      if (start >= 0 && end > start) {
        try {
          return JSON.parse(stripped.slice(start, end + 1));
        } catch {
          return {};
        }
      }
      return {};
    }
  }
}

/**
 * Fallback synthesizer when an LLM finishes a turn with prose or embedded JSON
 * without explicitly calling `trpg_update(action="scene")`, guaranteeing the
 * next turn ALWAYS commits (`revision++`), clears `pendingChoice`, and displays choices.
 */
function extractFallbackSceneFromText(rawText, currentScene = {}) {
  const cleanText = String(rawText || '').trim();
  const baseScene = currentScene && typeof currentScene === 'object' ? currentScene : {};

  // 1. Try extracting embedded JSON block (e.g. ```json { title, context, choices } ```)
  const fenceMatch = cleanText.match(/```(?:json)?\s*(\{[\s\S]*?\})\s*```/i);
  const jsonCandidate = fenceMatch
    ? fenceMatch[1]
    : (cleanText.startsWith('{') && cleanText.endsWith('}') ? cleanText : '');
  if (jsonCandidate) {
    try {
      const parsed = JSON.parse(jsonCandidate);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const sc = (parsed.scene && typeof parsed.scene === 'object') ? parsed.scene : parsed;
        if (sc.context || sc.summary || (Array.isArray(sc.choices) && sc.choices.length > 0)) {
          const choices = Array.isArray(sc.choices) && sc.choices.length > 0
            ? sc.choices.slice(0, 6).map((c) => String(c))
            : (Array.isArray(baseScene.choices) && baseScene.choices.length > 0
              ? baseScene.choices.slice(0, 5)
              : ['继续深入探索眼前的线索', '与在场同伴商议下一步对策', '谨慎戒备并观察四周动静']);
          return {
            act: typeof sc.act === 'string' && sc.act.trim() ? sc.act.trim() : (baseScene.act || '进行中'),
            title: typeof sc.title === 'string' && sc.title.trim() ? sc.title.trim() : (baseScene.title || '剧情推进'),
            state: typeof sc.state === 'string' && sc.state.trim() ? sc.state.trim() : '推进中',
            summary: typeof sc.summary === 'string' && sc.summary.trim()
              ? sc.summary.trim().slice(0, 180)
              : String(sc.context || cleanText).replace(/\s+/g, ' ').slice(0, 120),
            goal: typeof sc.goal === 'string' && sc.goal.trim() ? sc.goal.trim() : (baseScene.goal || '应对眼下的新局势'),
            context: typeof sc.context === 'string' && sc.context.trim() ? sc.context.trim() : cleanText,
            choices,
            choiceContexts: Array.isArray(sc.choiceContexts) ? sc.choiceContexts : undefined,
            partyBeats: Array.isArray(sc.partyBeats) ? sc.partyBeats : undefined,
            offscreenNarratives: Array.isArray(sc.offscreenNarratives) ? sc.offscreenNarratives : undefined,
          };
        }
      }
    } catch { /* fall through to prose extraction */ }
  }

  // 2. Extract numbered / lettered choices from narrative prose if present
  const lines = cleanText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const extractedChoices = [];
  const narrativeLines = [];
  for (const line of lines) {
    const optMatch = line.match(/^(?:[1-6][.、)\]]|[A-F][.、)\]]|选项\s*[1-6A-F][:：.\s])\s*(.+)$/i);
    if (optMatch && optMatch[1] && optMatch[1].trim().length >= 2 && optMatch[1].trim().length <= 160) {
      extractedChoices.push(optMatch[1].trim());
    } else {
      narrativeLines.push(line);
    }
  }

  const narrative = (narrativeLines.join('\n\n') || cleanText || '局势随着你的抉择悄然发生了变化。').slice(0, 4000);
  const firstSentence = narrative.split(/[。！？\n]/).map((s) => s.trim()).find((s) => s.length >= 4) || narrative.slice(0, 80);
  const choices = extractedChoices.length >= 2
    ? extractedChoices.slice(0, 5)
    : [
        '顺着当前线索继续追查细节',
        '与身旁的同伴交换意见并制定下一步计划',
        '提高警惕，先观察周围环境与动静',
      ];

  const prevTitle = String(baseScene.title || '剧情展开').replace(/\s*·\s*后续(?:（\d+）)?$/, '');
  return {
    act: baseScene.act || '进行中',
    title: `${prevTitle} · 后续`,
    state: '推进中',
    summary: firstSentence.slice(0, 140),
    goal: baseScene.goal || '根据最新局势做出下一步行动',
    context: narrative,
    choices,
  };
}

export class ServerGmRunner {
  constructor({ store, llmStore, broadcastToRoom }) {
    this.store = store;
    this.llmStore = llmStore;
    this.broadcastToRoom = broadcastToRoom;
    this.activeRuns = new Map(); // roomCode -> runId
  }

  isRunning(roomCode) {
    return this.activeRuns.has(String(roomCode || '').toUpperCase());
  }

  /**
   * Run a full multi-step AI GM turn for `roomCode` with `userPrompt`.
   */
  async runTurn(roomCode, userPrompt, options = {}) {
    const code = String(roomCode || '').toUpperCase();
    const room = this.store.requireRoom(code);

    if (this.activeRuns.has(code)) {
      const err = new Error('AI 主持人正在推演当前拍次，请稍候片刻…');
      err.status = 409;
      err.code = 'GM_ALREADY_RUNNING';
      throw err;
    }

    const runId = `gmrun-${randomUUID().slice(0, 8)}`;
    this.activeRuns.set(code, runId);

    const llmConfig = this.llmStore.getEffectiveConfig(options.llmOverride || null);
    if (typeof this.store.setRoomGmState === 'function') {
      this.store.setRoomGmState(code, {
        gmStatus: 'running',
        gmStatusDetail: 'AI 主持人正在构思与调度世界引擎…',
        lastGmError: '',
      });
    }
    this.broadcastToRoom(code, {
      type: 'gm_status',
      roomCode: code,
      runId,
      status: 'running',
      detail: 'AI 主持人正在构思与调度世界引擎…',
      room: this.store.toPublicRoom(room),
    });

    try {
      if (!Array.isArray(room.gmMessages)) room.gmMessages = [];
      if (!Array.isArray(room.gmChatLog)) room.gmChatLog = [];

      const cleanUserText = String(userPrompt || '').trim() || '请继续推进下一幕跑团场景。';
      room.gmChatLog.push({
        id: `msg-${randomUUID().slice(0, 8)}`,
        role: 'user',
        text: cleanUserText,
        time: nowIso(),
      });
      if (room.gmChatLog.length > MAX_GM_CHAT_LOG) {
        room.gmChatLog = room.gmChatLog.slice(-MAX_GM_CHAT_LOG);
      }

      const workingHistory = [
        ...room.gmMessages.slice(-MAX_ROOM_CHAT_HISTORY),
        { role: 'user', content: cleanUserText },
      ];

      let finalAssistantText = '';
      const executedTools = [];
      let anySceneUpdatedThisTurn = false;
      let anyPendingRollCreated = false;

      for (let step = 0; step < MAX_TOOL_ROUNDS; step += 1) {
        const systemPrompt = buildServerGmSystemPrompt(room.state);
        const messages = [
          { role: 'system', content: systemPrompt },
          ...workingHistory,
        ];

        let streamedStepText = '';
        const completion = await streamChatCompletion(llmConfig, {
          messages,
          tools: GM_TOOL_DEFINITIONS,
          timeoutMs: options.timeoutMs ?? 90_000,
          onTextDelta: (delta, accText) => {
            streamedStepText = accText;
            this.broadcastToRoom(code, {
              type: 'gm_stream',
              roomCode: code,
              runId,
              step,
              delta,
              fullText: finalAssistantText ? `${finalAssistantText}\n\n${accText}` : accText,
            });
          },
        });

        if (completion.content && completion.content.trim()) {
          finalAssistantText = finalAssistantText
            ? `${finalAssistantText}\n\n${completion.content.trim()}`
            : completion.content.trim();
        } else if (streamedStepText.trim()) {
          finalAssistantText = finalAssistantText
            ? `${finalAssistantText}\n\n${streamedStepText.trim()}`
            : streamedStepText.trim();
        }

        if (!completion.toolCalls || completion.toolCalls.length === 0) {
          workingHistory.push({
            role: 'assistant',
            content: completion.content || '',
          });
          break;
        }

        workingHistory.push({
          role: 'assistant',
          content: completion.content || null,
          tool_calls: completion.toolCalls,
        });

        let anyMutated = false;
        let anySceneUpdated = false;

        for (const tc of completion.toolCalls) {
          const fnName = tc.function.name;
          const parsedArgs = safeParseToolArgs(tc.function.arguments);

          const toolDetail = `正在执行引擎指令：${fnName}${parsedArgs.action ? ` (${parsedArgs.action})` : ''}…`;
          if (typeof this.store.setRoomGmState === 'function') {
            this.store.setRoomGmState(code, { gmStatus: 'running', gmStatusDetail: toolDetail }, { persist: false });
          }
          this.broadcastToRoom(code, {
            type: 'gm_status',
            roomCode: code,
            runId,
            status: 'tool',
            toolName: fnName,
            detail: toolDetail,
          });

          let toolOutput = '';
          try {
            const execRes = executeGmToolCall(room.state, fnName, parsedArgs, {
              onBeforeSceneChange: () => {
                if (typeof this.store.captureSceneSnapshot === 'function') {
                  this.store.captureSceneSnapshot(room);
                }
              },
            });
            toolOutput = execRes.textResult;
            if (execRes.stateMutated) anyMutated = true;
            if (execRes.sceneUpdated) {
              anySceneUpdated = true;
              anySceneUpdatedThisTurn = true;
            }
            if (execRes.pendingRollCreated) anyPendingRollCreated = true;
            executedTools.push({
              name: fnName,
              action: parsedArgs.action || null,
              ok: true,
              summary: toolOutput.slice(0, 160),
            });
          } catch (toolErr) {
            toolOutput = `工具执行报错：${toolErr && toolErr.message ? toolErr.message : String(toolErr)}`;
            executedTools.push({
              name: fnName,
              action: parsedArgs.action || null,
              ok: false,
              summary: toolOutput,
            });
          }

          workingHistory.push({
            role: 'tool',
            tool_call_id: tc.id,
            content: toolOutput,
          });
        }

        if (anyMutated) {
          this.store.commitDirectStateMutation(code, { resetRound: anySceneUpdated || anyPendingRollCreated });
          const maskedState = this.store.getMaskedState(room);
          const pubRoom = this.store.toPublicRoom(room);
          this.broadcastToRoom(code, {
            type: 'state_updated',
            room: pubRoom,
            state: maskedState,
            source: 'server-gm',
          });
          this.broadcastToRoom(code, {
            type: 'room_updated',
            room: pubRoom,
          });
        }
      }

      // Guaranteed Turn Advancement Fallback:
      // If the LLM returned narrative prose or JSON text without invoking `trpg_update(action="scene")`
      // (and did not pause for a manual roll), synthesize & commit the next scene automatically so
      // `revision++`, `pendingChoice` clears, and every connected device renders the next turn!
      if (!anySceneUpdatedThisTurn && !anyPendingRollCreated && finalAssistantText.trim()) {
        const fallbackSceneArgs = extractFallbackSceneFromText(finalAssistantText, room.state?.scene);
        const execRes = executeGmToolCall(
          room.state,
          'trpg_update',
          { action: 'scene', ...fallbackSceneArgs },
          {
            onBeforeSceneChange: () => {
              if (typeof this.store.captureSceneSnapshot === 'function') {
                this.store.captureSceneSnapshot(room);
              }
            },
          },
        );
        anySceneUpdatedThisTurn = Boolean(execRes.sceneUpdated);
        executedTools.push({
          name: 'trpg_update',
          action: 'scene',
          ok: true,
          fallbackSynthesized: true,
          summary: (execRes.textResult || '已自动将叙事正文同步为下一回合场景').slice(0, 160),
        });
        this.store.commitDirectStateMutation(code, { resetRound: true });
        const maskedState = this.store.getMaskedState(room);
        const pubRoom = this.store.toPublicRoom(room);
        this.broadcastToRoom(code, {
          type: 'state_updated',
          room: pubRoom,
          state: maskedState,
          source: 'server-gm-fallback',
        });
        this.broadcastToRoom(code, {
          type: 'room_updated',
          room: pubRoom,
        });
      }

      // Persist compact conversation memory (only user + final assistant text turns to keep token usage lean)
      room.gmMessages.push({ role: 'user', content: cleanUserText });
      if (finalAssistantText) {
        room.gmMessages.push({ role: 'assistant', content: finalAssistantText });
        room.gmChatLog.push({
          id: `msg-${randomUUID().slice(0, 8)}`,
          role: 'assistant',
          text: finalAssistantText,
          tools: executedTools,
          time: nowIso(),
        });
      }
      if (room.gmMessages.length > MAX_ROOM_CHAT_HISTORY) {
        room.gmMessages = room.gmMessages.slice(-MAX_ROOM_CHAT_HISTORY);
      }
      if (room.gmChatLog.length > MAX_GM_CHAT_LOG) {
        room.gmChatLog = room.gmChatLog.slice(-MAX_GM_CHAT_LOG);
      }
      if (typeof this.store.setRoomGmState === 'function') {
        this.store.setRoomGmState(code, {
          gmStatus: 'done',
          gmStatusDetail: '本拍推演完成',
          lastGmError: '',
          lastGmAt: nowIso(),
          clearPendingChoice: !anyPendingRollCreated,
        });
      } else {
        this.store.persistRoomDirect(room);
      }

      const pubRoom = this.store.toPublicRoom(room);
      const maskedState = this.store.getMaskedState(room);
      this.broadcastToRoom(code, {
        type: 'gm_status',
        roomCode: code,
        runId,
        status: 'done',
        detail: '本拍推演完成',
        text: finalAssistantText,
        tools: executedTools,
        room: pubRoom,
        state: maskedState,
      });

      return {
        ok: true,
        runId,
        text: finalAssistantText,
        tools: executedTools,
        room: pubRoom,
        state: maskedState,
      };
    } catch (err) {
      const message = err && err.message ? err.message : String(err);
      if (typeof this.store.setRoomGmState === 'function') {
        this.store.setRoomGmState(code, {
          gmStatus: 'error',
          gmStatusDetail: message,
          lastGmError: message,
          lastGmAt: nowIso(),
          clearPendingChoice: true,
        });
      }
      const pubRoom = this.store.toPublicRoom(room);
      const maskedState = this.store.getMaskedState(room);
      this.broadcastToRoom(code, {
        type: 'state_updated',
        room: pubRoom,
        state: maskedState,
        source: 'server-gm-error-unlock',
      });
      this.broadcastToRoom(code, {
        type: 'room_updated',
        room: pubRoom,
      });
      this.broadcastToRoom(code, {
        type: 'gm_status',
        roomCode: code,
        runId,
        status: 'error',
        detail: message,
        error: message,
        room: pubRoom,
        state: maskedState,
      });
      throw err;
    } finally {
      this.activeRuns.delete(code);
    }
  }
}
