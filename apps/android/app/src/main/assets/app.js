/**
 * TRPG Desk · 跑团台独立版 v2.0.0 — Main Mobile UI Controller (`app.js`)
 */
import {
  exportJsonShare,
  getAppInfo,
  openExternalUrl,
  saveJsonToDevice,
  storageGetJson,
  storageSetJson,
} from './bridge.js';
import {
  DirectorMod,
  EconomyMod,
  RESURRECTION_LAWS,
  buildCustomWorldForgePrompt,
  createCustomWorldCampaign,
  deleteStandaloneCampaign,
  getCharacterLifeBadge,
  getStandaloneCampaign,
  hubExchangeReviveCharacter,
  hydrateCampaignState,
  importStandaloneCampaignJson,
  launchPresetCampaign,
  listBuiltInPresets,
  listStandaloneCampaigns,
  maskStateForPlayer,
  performPlayerManualRoll,
  recordPlayerChoice,
  resetRunKeepEndings,
  saveStandaloneCampaign,
  setActiveStandaloneCampaign,
} from './standalone-engine.js';
import {
  PROVIDER_PRESETS,
  loadLlmConfig,
  openDeepSeekPlatformConsole,
  queryDeepSeekBalance,
  resolveEffectiveModelAndThinking,
  runAutonomousGmTurn,
  saveLlmConfig,
} from './ai-gm-runner.js';
import { createMultiplayerClient, formatMultiplayerBatchPrompt } from './mp-client.js';

const CHAT_STORAGE_PREFIX = 'chat_history_';

const ui = {
  mobilePane: 'desk', // 'desk' | 'chat'
  deskTab: 'overview', // 'overview' | 'player' | 'party' | 'shop' | 'cards' | 'skills' | 'director' | 'mp'
  modal: null, // null | 'campaigns' | 'llm'
  campaignModalTab: 'presets', // 'presets' | 'forge' | 'saves'
  presetSearch: '',
  selectedMultiChoices: new Set(),
  customChoiceDraft: '',
  chatInputDraft: '',
  gmRunning: false,
  gmAbortController: null,
  streamingText: '',
  streamingReasoning: '',
  streamingTools: [],
  diceRolling: false,
  dicePreviewFace: '20',
  selectedAbilityCardId: '',
  selectedAssistActorId: '',
  adHocRollOpen: false,
  balanceLoading: false,
  balanceResult: null,
  remoteLlmInfo: null,
  mpRoomsList: [],
  mpLoading: false,
  toastText: '',
  toastTimer: null,
};

let localState = null;
let chatMessages = [];

const mpClient = createMultiplayerClient({
  onStatusChange(_snap, reason) {
    if (reason !== 'poll') renderApp();
  },
  onRemoteStateUpdated(newState) {
    hydrateCampaignState(newState);
    renderApp();
  },
  onRemoteGmStream(msg) {
    if (msg.done) {
      if (ui.streamingText) {
        appendChatMessage({ role: 'assistant', content: ui.streamingText });
      }
      ui.streamingText = '';
      ui.gmRunning = false;
    } else {
      ui.gmRunning = true;
      ui.streamingText = String(msg.content || msg.text || '');
    }
    renderApp();
  },
  async onPhoneHostTurnDispatched(turnBatch) {
    const prompt = formatMultiplayerBatchPrompt(turnBatch);
    showToast(`收到房间 ${turnBatch.roomCode} 全队行动，手机房主 AI GM 正在结算…`);
    await triggerLocalAiGmTurn(prompt, { pushToMpRoom: true });
  },
  onRoomClosed(code) {
    showToast(`联机房间 ${code} 已关闭，已切回本机存档。`);
    renderApp();
  },
});

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function showToast(msg, durationMs = 2800) {
  ui.toastText = String(msg || '');
  if (ui.toastTimer) clearTimeout(ui.toastTimer);
  renderApp();
  ui.toastTimer = setTimeout(() => {
    ui.toastText = '';
    renderApp();
  }, durationMs);
}

function getActiveRawState() {
  const mpSnap = mpClient.getSnapshot();
  if (mpSnap.inRoom && mpSnap.remoteState) {
    return hydrateCampaignState(mpSnap.remoteState);
  }
  return localState;
}

function loadChatForCurrentCampaign(campaignId) {
  if (!campaignId) {
    chatMessages = [];
    return;
  }
  const saved = storageGetJson(`${CHAT_STORAGE_PREFIX}${campaignId}`, null);
  chatMessages = Array.isArray(saved) ? saved : [];
}

function appendChatMessage(msg) {
  const st = getActiveRawState();
  const cid = st?.campaign?.id || 'default';
  chatMessages.push({
    id: `m-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    role: msg.role || 'assistant',
    content: String(msg.content || ''),
    tools: Array.isArray(msg.tools) ? msg.tools : [],
    time: new Date().toLocaleTimeString(),
  });
  if (chatMessages.length > 80) {
    chatMessages = chatMessages.slice(-80);
  }
  storageSetJson(`${CHAT_STORAGE_PREFIX}${cid}`, chatMessages);
}

async function persistActiveStateMutation(mutatedState, source = 'mobile-ui') {
  const mpSnap = mpClient.getSnapshot();
  if (mpSnap.inRoom) {
    if (mpSnap.isHost) {
      await mpClient.pushAuthoritativeState(mutatedState, source);
    }
    return;
  }
  localState = saveStandaloneCampaign(mutatedState);
}

/* -------------------------------------------------------------------------- */
/* Hardware Back Button Handler (`MainActivity.onBackPressed`)                */
/* -------------------------------------------------------------------------- */

window.__trpgHandleBack = () => {
  if (ui.modal) {
    ui.modal = null;
    renderApp();
    return 'handled';
  }
  if (ui.adHocRollOpen) {
    ui.adHocRollOpen = false;
    renderApp();
    return 'handled';
  }
  if (ui.deskTab !== 'overview') {
    ui.deskTab = 'overview';
    renderApp();
    return 'handled';
  }
  if (ui.mobilePane === 'chat') {
    ui.mobilePane = 'desk';
    renderApp();
    return 'handled';
  }
  return 'unhandled';
};

/* -------------------------------------------------------------------------- */
/* Autonomous AI GM Execution Flow                                            */
/* -------------------------------------------------------------------------- */

async function triggerLocalAiGmTurn(userPrompt, options = {}) {
  if (ui.gmRunning) {
    showToast('AI 主持人正在推演中，请稍候或点击停止…');
    return;
  }
  const targetState = getActiveRawState();
  if (!targetState) {
    ui.modal = 'campaigns';
    renderApp();
    return;
  }

  const llmCfg = loadLlmConfig();
  appendChatMessage({ role: 'user', content: userPrompt });
  ui.gmRunning = true;
  ui.streamingText = '';
  ui.streamingReasoning = '';
  ui.streamingTools = [];
  ui.gmAbortController = new AbortController();
  renderApp();

  try {
    const result = await runAutonomousGmTurn({
      state: targetState,
      userPrompt,
      chatHistory: chatMessages.slice(0, -1),
      llmConfig: llmCfg,
      signal: ui.gmAbortController.signal,
      onStreamDelta(delta) {
        ui.streamingText = delta.content || '';
        ui.streamingReasoning = delta.reasoning || '';
        scheduleStreamDomPatch();
      },
      onToolExecuted(rec) {
        ui.streamingTools.push(`${rec.name}${rec.args?.action ? `:${rec.args.action}` : ''}`);
        renderApp();
      },
      async onStateMutated(updatedState, meta) {
        await persistActiveStateMutation(updatedState, `gm-${meta.toolName}`);
      },
    });

    appendChatMessage({
      role: 'assistant',
      content: result.assistantText,
      tools: ui.streamingTools.slice(),
    });
    if (options.pushToMpRoom) {
      await mpClient.pushAuthoritativeState(targetState, 'mobile-host-gm');
    }
    if (result.pausedForManualRoll) {
      ui.mobilePane = 'desk';
      ui.deskTab = 'overview';
      showToast('🎲 AI 主持人发起了检定！请亲手点击掷骰！');
    }
  } catch (err) {
    if (err && err.name === 'AbortError') {
      appendChatMessage({ role: 'system', content: '⏹ 已手动中止本轮 AI 推演。' });
    } else {
      const msg = err && err.message ? err.message : String(err);
      appendChatMessage({ role: 'system', content: `⚠️ 推演异常：${msg}` });
      showToast(msg, 4000);
      if (/API Key/i.test(msg)) {
        ui.modal = 'llm';
      }
    }
  } finally {
    ui.gmRunning = false;
    ui.gmAbortController = null;
    ui.streamingText = '';
    ui.streamingReasoning = '';
    ui.streamingTools = [];
    renderApp();
  }
}

let streamRafPending = false;
function scheduleStreamDomPatch() {
  if (streamRafPending) return;
  streamRafPending = true;
  requestAnimationFrame(() => {
    streamRafPending = false;
    const el = document.getElementById('live-stream-bubble');
    if (el) {
      el.textContent = ui.streamingText || (ui.streamingReasoning ? `💭 思考中：${ui.streamingReasoning.slice(-160)}` : '⚡ AI 主持人正在组织剧场分镜与工具调用…');
      const box = document.getElementById('chat-scroll-box');
      if (box) box.scrollTop = box.scrollHeight;
    } else {
      renderApp();
    }
  });
}

/* -------------------------------------------------------------------------- */
/* Rendering Views                                                            */
/* -------------------------------------------------------------------------- */

function renderHeader(rawState, mpSnap, llmCfg) {
  const eff = resolveEffectiveModelAndThinking(llmCfg);
  const shortModel = (eff.effectiveModel || 'deepseek-chat').split('/').pop().slice(0, 16);
  const title = rawState?.campaign?.title || '选择或创建跑团剧本';
  const sub = mpSnap.inRoom
    ? `🌐 房间 ${mpSnap.activeRoom.roomCode} · ${mpSnap.roomInfo?.gmMode === 'server-engine' ? '服务端引擎' : (mpSnap.isHost ? '手机房主GM' : '联机队员')}`
    : `${rawState?.campaign?.episode || '本机离线巨型引擎'} · 修订 #${rawState?.revision ?? 0}`;

  return `
    <header class="top-header">
      <div class="brand-group">
        <div class="brand-logo" title="TRPG Desk v2.0.0">🎲</div>
        <button class="campaign-picker-btn" data-action="open-campaigns-modal">
          <span class="campaign-picker-title">📚 ${esc(title)} ▾</span>
          <span class="campaign-picker-sub">${esc(sub)}</span>
        </button>
      </div>
      <div class="header-actions">
        <button class="pill-btn ${mpSnap.inRoom ? 'remote-on' : ''}" data-action="jump-mp-tab">
          ${mpSnap.inRoom ? `🌐 ${esc(mpSnap.activeRoom.roomCode)}` : '📱 本机 / 联机'}
        </button>
        <button class="pill-btn accent" data-action="open-llm-modal">
          ⚙ ${esc(shortModel)} · ${llmCfg.disableThinking ? '⚡关思考' : '🧠开思考'}
        </button>
      </div>
    </header>
  `;
}

function renderManualDiceRollerCard(rawState, mpSnap) {
  const pending = rawState.pendingRoll;
  const lastRoll = rawState.lastManualRoll || (rawState.rolls?.length ? rawState.rolls[rawState.rolls.length - 1] : null);
  const fateLeft = rawState.directorConfig?.rollConfig?.fateRerolls?.current ?? 2;
  const fateMax = rawState.directorConfig?.rollConfig?.fateRerolls?.max ?? 2;
  const abilityHand = rawState.randomizers?.decks?.ability?.hand || [];
  const assistAllies = (rawState.party || []).filter((m) => m.lifeStatus === 'active' && (m.relationship?.assistBonus || 0) > 0);

  const topStrip = `
    <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:6px">
      <div class="tag-row">
        <span class="badge gold">✨ 命运重投点 ${fateLeft}/${fateMax}</span>
        ${lastRoll ? `<span class="badge ${lastRoll.success ? 'emerald' : 'rose'}">最近：${esc(lastRoll.label)} = ${esc(lastRoll.total)} (${esc(lastRoll.outcomeLabel || (lastRoll.success ? '成功' : '失败'))})</span>` : '<span class="badge slate">本幕尚无掷骰记录</span>'}
      </div>
      ${!pending ? `<button class="btn sm" data-action="toggle-adhoc-roll">${ui.adHocRollOpen ? '收起自由掷骰' : '🎲 自由检定'}</button>` : ''}
    </div>
  `;

  if (!pending && !ui.adHocRollOpen && !rawState.lastManualRoll) {
    return `<div class="hud-card">${topStrip}</div>`;
  }

  return `
    <div class="hud-card ${pending ? 'glow-gold' : 'glow-cyan'}">
      ${topStrip}
      ${pending ? `
        <div class="section-title">
          <span>🎲 待亲手检定：${esc(pending.label)}</span>
          <span class="badge gold">目标 DC ${esc(pending.dc)} · ${esc(String(pending.diceSystem || 'd20').toUpperCase())}</span>
        </div>
        <div class="tag-row" style="margin-bottom:8px">
          <span class="badge cyan">执行者：${esc(pending.actor)}</span>
          ${pending.skillName ? `<span class="badge emerald">匹配技能：${esc(pending.skillName)} Lv.${pending.skillLevel} (+${pending.skillBonus})</span>` : ''}
          ${pending.equipmentBonus ? `<span class="badge purple">装备修正 +${pending.equipmentBonus}</span>` : ''}
        </div>
        ${pending.stakesSuccess || pending.stakesFail ? `
          <div style="font-size:12px;color:var(--text-muted);margin-bottom:8px">
            ${pending.stakesSuccess ? `<div>✅ 成功预期：${esc(pending.stakesSuccess)}</div>` : ''}
            ${pending.stakesFail ? `<div>⚠️ 失败风险：${esc(pending.stakesFail)}</div>` : ''}
          </div>
        ` : ''}
      ` : ui.adHocRollOpen ? `
        <div class="section-title"><span>🎲 发起自由可视化检定</span></div>
        <div style="display:grid;grid-template-columns:1fr 90px;gap:6px;margin-bottom:8px">
          <input id="adhoc-roll-label" class="input" placeholder="检定名（如：洞察微表情 / 破门）" value="自由行动检定" />
          <input id="adhoc-roll-dc" class="input" type="number" min="2" max="95" value="${rawState.directorConfig?.rollConfig?.baseDc || 12}" placeholder="DC" />
        </div>
      ` : ''}

      ${(pending || ui.adHocRollOpen) ? `
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px">
          <div>
            <label style="font-size:11px;color:var(--text-muted)">🃏 打出能力卡助推</label>
            <select id="roll-ability-select" class="select">
              <option value="">不使用能力卡</option>
              ${abilityHand.map((c) => `<option value="${esc(c.instanceId || c.id)}" ${ui.selectedAbilityCardId === (c.instanceId || c.id) ? 'selected' : ''}>${esc(c.name)} (${esc(c.effectText || `+${c.rollBonus || 0}`)})</option>`).join('')}
            </select>
          </div>
          <div>
            <label style="font-size:11px;color:var(--text-muted)">💕 同伴默契援护</label>
            <select id="roll-assist-select" class="select">
              <option value="">单人独立检定</option>
              ${assistAllies.map((a) => `<option value="${esc(a.id)}" ${ui.selectedAssistActorId === a.id ? 'selected' : ''}>${esc(a.name)} 援护 (+${a.relationship.assistBonus})</option>`).join('')}
            </select>
          </div>
        </div>
        <div class="dice-stage">
          <div class="dice-cube ${ui.diceRolling ? 'rolling' : ''}">${esc(ui.dicePreviewFace)}</div>
          <button class="btn gold block" style="margin-top:10px;font-size:15px;padding:11px" data-action="execute-visual-roll" ${ui.diceRolling ? 'disabled' : ''}>
            ${ui.diceRolling ? '🎲 骰子翻滚判定中…' : '🎲 亲手掷骰！'}
          </button>
        </div>
      ` : ''}

      ${!pending && rawState.lastManualRoll ? `
        <div class="dice-stage">
          <div class="dice-cube">${esc(rawState.lastManualRoll.total)}</div>
          <div class="roll-outcome-banner ${esc(rawState.lastManualRoll.outcomeTier || 'success')}">
            【${esc(rawState.lastManualRoll.outcomeLabel)}】 ${esc(rawState.lastManualRoll.label)}
          </div>
          <div style="font-size:12px;color:#cbd5e1;margin-top:7px;text-align:center">
            ${esc(rawState.lastManualRoll.formulaText)}
            ${rawState.lastManualRoll.assistNote ? `<div style="color:var(--accent-pink);margin-top:3px">💕 ${esc(rawState.lastManualRoll.assistNote)}</div>` : ''}
          </div>
          <div style="display:flex;gap:8px;width:100%;margin-top:10px">
            ${fateLeft > 0 ? `
              <button class="btn" style="flex:1" data-action="reroll-with-fate" ${ui.diceRolling || ui.gmRunning ? 'disabled' : ''}>
                ✨ 消耗命运点重投 (${fateLeft})
              </button>
            ` : ''}
            ${(!mpSnap.inRoom || mpSnap.isHost) ? `
              <button class="btn primary" style="flex:2" data-action="send-roll-to-gm" ${ui.gmRunning ? 'disabled' : ''}>
                ⚡ 确认结果并推进剧情
              </button>
            ` : ''}
          </div>
        </div>
      ` : ''}
    </div>
  `;
}

function renderOverviewTab(rawState, maskedState, mpSnap) {
  const sc = maskedState.scene || {};
  const choices = Array.isArray(sc.choices) ? sc.choices : [];
  const partyBeats = Array.isArray(sc.partyBeats) ? sc.partyBeats : [];
  const isMulti = sc.selectionMode === 'multiple';
  const boss = maskedState.directorConfig?.boss;
  const triggeredEvent = maskedState.directorConfig?.events?.lastEvent;

  return `
    ${renderManualDiceRollerCard(rawState, mpSnap)}

    <div class="hud-card">
      <div class="section-title">
        <span>🎬 ${esc(sc.act ? `${sc.act} · ` : '')}${esc(sc.title || '当前场面')}</span>
        <span class="badge cyan">${esc(sc.state || '进行中')}</span>
      </div>
      ${sc.goal ? `<div style="font-size:12px;color:var(--accent-gold);margin-bottom:8px">🎯 当前目标：${esc(sc.goal)}</div>` : ''}
      ${triggeredEvent && triggeredEvent.turn === maskedState.directorConfig?.turn ? `
        <div style="padding:8px 10px;border-radius:8px;background:rgba(168,85,247,0.18);border:1px solid rgba(168,85,247,0.45);margin-bottom:9px;font-size:12.5px">
          ⚡ <b>突发事件【${esc(triggeredEvent.categoryLabel)}】《${esc(triggeredEvent.title)}》</b>：${esc(triggeredEvent.hook)}
        </div>
      ` : ''}
      <div class="scene-context-text">${esc(sc.context || sc.summary || '故事等待揭幕…')}</div>

      ${maskedState.clock || (boss && boss.enabled) ? `
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:8px;margin-top:11px">
          ${maskedState.clock ? `
            <div class="stat-bar-wrap">
              <div class="stat-bar-head"><span>⏱ ${esc(maskedState.clock.label)}</span><span>${maskedState.clock.value}/${maskedState.clock.max}</span></div>
              <div class="stat-bar-track"><div class="stat-bar-fill gold" style="width:${Math.min(100, Math.round(((maskedState.clock.value || 0) / Math.max(1, maskedState.clock.max || 4)) * 100))}%"></div></div>
            </div>
          ` : ''}
          ${boss && boss.enabled ? `
            <div class="stat-bar-wrap">
              <div class="stat-bar-head"><span>👁 ${esc(boss.doomClock?.label || '终局降临')}（${esc(boss.name)} P${boss.currentPhase}/${boss.phases}）</span><span>${boss.doomClock?.value || 0}/${boss.doomClock?.max || 8}</span></div>
              <div class="stat-bar-track"><div class="stat-bar-fill purple" style="width:${Math.min(100, Math.round(((boss.doomClock?.value || 0) / Math.max(1, boss.doomClock?.max || 8)) * 100))}%"></div></div>
            </div>
          ` : ''}
        </div>
      ` : ''}
    </div>

    ${partyBeats.length > 0 ? `
      <div class="hud-card glow-pink">
        <div class="section-title">
          <span>🎭 本拍同伴动向与发言</span>
          <span class="badge pink">群像自主行动</span>
        </div>
        ${partyBeats.map((b) => `
          <div class="party-beat-card">
            <div style="display:flex;justify-content:space-between;align-items:center;font-size:12.5px;font-weight:700;color:#f9a8d4">
              <span>${esc(b.name)}</span>
              <span class="badge pink">${esc(b.mood || '在场')}</span>
            </div>
            ${b.action ? `<div style="font-size:12px;color:var(--text-muted);margin-top:3px">*${esc(b.action)}*</div>` : ''}
            ${b.line ? `<div style="font-size:13.5px;color:#f8fafc;margin-top:3px">${esc(b.line)}</div>` : ''}
          </div>
        `).join('')}
      </div>
    ` : ''}

    <div class="hud-card">
      <div class="section-title">
        <span>⚔ 你的抉择 ${isMulti ? '（可多选组合）' : '（点选即推演）'}</span>
        ${ui.gmRunning ? '<span class="badge gold">⚡ AI 推演中…</span>' : ''}
      </div>
      ${choices.length === 0 ? `
        <div style="font-size:13px;color:var(--text-muted);margin-bottom:10px">
          当前场景尚未生成固定选项，可在下方输入你的开场指令或点击召唤 AI 主持人推进！
        </div>
        <button class="btn primary block" style="margin-bottom:10px" data-action="kickoff-opening" ${ui.gmRunning ? 'disabled' : ''}>
          ⚡ 召唤 AI 主持人生成开场 / 下一幕选项
        </button>
      ` : choices.map((ch, idx) => {
        const selected = ui.selectedMultiChoices.has(idx);
        const hint = sc.choiceContexts?.[idx] || '';
        return `
          <button class="choice-btn ${selected ? 'selected' : ''}" data-action="click-choice" data-idx="${idx}" ${ui.gmRunning ? 'disabled' : ''}>
            <div style="font-weight:700;font-size:13.5px">${idx + 1}. ${esc(ch)}</div>
            ${hint ? `<span class="choice-hint">↳ ${esc(hint)}</span>` : ''}
          </button>
        `;
      }).join('')}

      <div style="margin-top:8px;display:flex;gap:7px">
        <input id="overview-custom-input" class="input" placeholder="或输入自定义破局行动 / 对同伴说的话…" value="${esc(ui.customChoiceDraft)}" />
        <button class="btn primary" data-action="submit-custom-or-multi" ${ui.gmRunning ? 'disabled' : ''}>
          发送行动
        </button>
      </div>
    </div>
  `;
}

function renderPlayerTab(rawState) {
  const p = rawState.player || { name: '尚未建卡', role: '冒险者', hp: 10, maxHp: 10 };
  const life = getCharacterLifeBadge(p, rawState);
  const fwAttrs = rawState.worldFramework?.attributesSchema || [];
  const attrs = p.attributes || {};
  const customStats = Array.isArray(p.customStats) && p.customStats.length
    ? p.customStats
    : [
        { label: '生命 HP', value: p.hp ?? 10, max: p.maxHp ?? 10, hp: true },
        ...(p.maxQi ? [{ label: '精力 / 灵力', value: p.qi ?? 6, max: p.maxQi }] : []),
      ];
  const activeId = rawState.randomizers?.activeIdentity;

  return `
    <div class="hud-card glow-cyan">
      <div class="section-title">
        <span>🛡 ${esc(p.name)} · ${esc(p.role || '主角')}</span>
        <span class="badge ${esc(life.color)}">${esc(life.label)}</span>
      </div>
      <div class="tag-row" style="margin-bottom:10px">
        <span class="badge gold">Lv.${rawState.progression?.level || 1} (XP ${rawState.progression?.xp || 0}/${rawState.progression?.nextLevelXp || 100})</span>
        <span class="badge cyan">钱包 ${rawState.economy?.balance || 0} ${esc(rawState.economy?.currencyName || '金币')}</span>
        ${activeId ? `<span class="badge purple">身份卡：${esc(activeId.name)}</span>` : ''}
      </div>

      ${customStats.map((st) => {
        const max = st.max || Math.max(10, st.value || 10);
        const pct = Math.min(100, Math.max(0, Math.round(((st.value || 0) / Math.max(1, max)) * 100)));
        return `
          <div class="stat-bar-wrap">
            <div class="stat-bar-head"><span>${esc(st.label)}</span><span>${st.value} / ${max}</span></div>
            <div class="stat-bar-track"><div class="stat-bar-fill ${st.hp ? 'hp' : ''}" style="width:${pct}%"></div></div>
          </div>
        `;
      }).join('')}

      ${(fwAttrs.length > 0 || Object.keys(attrs).length > 0) ? `
        <div style="margin-top:12px">
          <div style="font-size:12px;color:var(--text-muted);margin-bottom:6px">
            🌐 世界观专属属性 ${rawState.progression?.statPoints > 0 ? `<span class="badge gold">可分配属性点: ${rawState.progression.statPoints}</span>` : ''}
          </div>
          <div class="attr-grid">
            ${(fwAttrs.length > 0 ? fwAttrs : Object.keys(attrs).map((k) => ({ key: k, label: k }))).map((a) => `
              <div class="attr-box">
                <div style="font-size:11.5px;color:var(--text-muted)">${esc(a.label)}</div>
                <div class="attr-val">${esc(attrs[a.key] ?? a.defaultVal ?? 10)}</div>
                ${rawState.progression?.statPoints > 0 ? `<button class="btn sm primary" style="margin-top:4px" data-action="alloc-stat" data-key="${esc(a.key)}">+1 强化</button>` : ''}
              </div>
            `).join('')}
          </div>
        </div>
      ` : ''}
    </div>

    <div class="hud-card">
      <div class="section-title"><span>🔎 线索簿 (${rawState.clues?.length || 0})</span></div>
      ${(rawState.clues || []).length === 0
        ? '<div style="font-size:12.5px;color:var(--text-muted)">暂未发现关键线索。</div>'
        : rawState.clues.map((c) => `
          <div style="padding:8px 0;border-bottom:1px solid rgba(148,163,184,0.12)">
            <div style="font-weight:700;color:var(--accent-cyan)">📌 ${esc(c.title)} <span class="badge">${esc(c.status || '线索')}</span></div>
            <div style="font-size:12.5px;color:#cbd5e1;margin-top:3px">${esc(c.detail)}</div>
          </div>
        `).join('')}
    </div>

    <div class="hud-card">
      <div class="section-title"><span>📜 最近战报记录</span></div>
      ${(rawState.log || []).slice(-10).reverse().map((l) => `
        <div style="padding:7px 0;border-bottom:1px solid rgba(148,163,184,0.1);font-size:12.5px">
          <span class="badge">#${l.seq} ${esc(l.kind)}</span> <b>${esc(l.title || '')}</b>
          <div style="color:#cbd5e1;margin-top:3px">${esc(l.text)}</div>
        </div>
      `).join('')}
    </div>
  `;
}

function renderPartyTab(rawState, maskedState) {
  const party = maskedState.party || [];
  const lawKey = rawState.directorConfig?.mortalityAndReturn?.resurrectionLaw || 'realistic-no-resurrection';
  const law = RESURRECTION_LAWS[lawKey] || RESURRECTION_LAWS['realistic-no-resurrection'];
  const ecology = rawState.directorConfig?.partyEcology || 'pure-coop';

  return `
    <div class="hud-card">
      <div class="tag-row">
        <span class="badge cyan">队伍生态：${ecology === 'pure-coop' ? '纯粹合作探求' : (ecology === 'fog-recruitment' ? '迷雾甄别与整合拉拢' : '多阵营潜伏对抗')}</span>
        <span class="badge purple">生死法则：${esc(law.label)}</span>
      </div>
    </div>

    ${party.length === 0 ? `
      <div class="hud-card" style="color:var(--text-muted)">当前尚无同行伙伴登场。推进剧情或通过 AI 世界锻造将自动结识鲜活同伴！</div>
    ` : party.map((m, idx) => {
      const rawMember = rawState.party?.[idx] || m;
      const life = getCharacterLifeBadge(rawMember, rawState);
      const rel = m.relationship || {};
      const showNumbers = !rel.masked && !rel.numericMasked;
      const attitudeDisplay = m.attitudeTag || rel.attitudeTag || '态度友善';
      const assistVal = rel.assistBonus ?? (typeof DirectorMod.getCompanionAssistBonus === 'function' ? DirectorMod.getCompanionAssistBonus(rawMember) : 0);
      const canHubRevive = law.allowHubRevive && (rawMember.lifeStatus === 'dead' || rawMember.lifeStatus === 'incapacitated' || rawMember.lifeStatus === 'mia_exited');

      return `
        <div class="hud-card glow-pink">
          <div class="section-title">
            <span>👤 ${esc(m.name)} · <span style="font-weight:500;color:var(--accent-cyan)">${esc(m.publicRole || m.role || '同伴')}</span></span>
            <span class="badge ${esc(life.color)}">${esc(life.label)}</span>
          </div>
          <div class="tag-row" style="margin-bottom:8px">
            <span class="badge pink">💕 阶段：${esc(rel.stage || '初识')}</span>
            <span class="badge emerald">🎲 默契援护 +${assistVal}</span>
            <span class="badge">${esc(attitudeDisplay)}</span>
            ${(m.apparentFaction || m.factionLabel) ? `<span class="badge amber">${esc(m.apparentFaction || m.factionLabel)}</span>` : ''}
          </div>

          ${showNumbers ? `
            <div class="stat-bar-wrap">
              <div class="stat-bar-head"><span>💗 好感/心动值</span><span>${rawMember.relationship?.affinity ?? 25} / 100</span></div>
              <div class="stat-bar-track"><div class="stat-bar-fill pink" style="width:${Math.min(100, Math.max(0, ((rawMember.relationship?.affinity ?? 25) + 100) / 2))}%"></div></div>
            </div>
            <div class="stat-bar-wrap">
              <div class="stat-bar-head"><span>🤝 信赖默契度</span><span>${rawMember.relationship?.trust ?? 35} / 100</span></div>
              <div class="stat-bar-track"><div class="stat-bar-fill" style="width:${rawMember.relationship?.trust ?? 35}%"></div></div>
            </div>
          ` : ''}

          ${Array.isArray(m.hiddenSecrets) && m.hiddenSecrets.length > 0 ? `
            <div style="margin-top:10px">
              <div style="font-size:12px;font-weight:700;color:#cbd5e1;margin-bottom:4px">🕵️ 迷雾档案与身份线索</div>
              ${m.hiddenSecrets.map((s) => `
                <div style="padding:7px 9px;border-radius:8px;background:rgba(7,16,32,0.75);border:1px solid rgba(148,163,184,0.18);margin-bottom:5px;font-size:12px">
                  ${s.revealed
                    ? `<div style="color:var(--accent-gold);font-weight:700">🔓 已揭晓底牌：${esc(s.truth)}</div>`
                    : `<div style="color:var(--text-muted)">${esc(s.maskedLabel || '🔒 未知底牌')}</div><div style="color:#e2e8f0;margin-top:2px">微弱疑点：${esc(s.hint)}</div>`}
                </div>
              `).join('')}
            </div>
          ` : ''}

          ${Array.isArray(rel.memories) && rel.memories.length > 0 ? `
            <div style="margin-top:9px;font-size:12px">
              <div style="color:var(--accent-pink);font-weight:700">💭 她记住的瞬间：</div>
              ${rel.memories.slice(-4).map((mem) => `<div style="color:#cbd5e1;margin-top:2px">· ${esc(mem)}</div>`).join('')}
            </div>
          ` : ''}

          ${canHubRevive ? `
            <button class="btn emerald block" style="margin-top:10px" data-action="hub-revive" data-actor="${esc(rawMember.id)}">
              ✨ 中枢空间兑换修复/召回 (${law.hubReviveCost || 120} ${esc(rawState.economy?.currencyName || '货币')})
            </button>
          ` : ''}
        </div>
      `;
    }).join('')}
  `;
}

function renderShopTab(rawState) {
  const eco = rawState.economy || { balance: 0, currencyName: '金币', currencySymbol: 'G', tokens: 0, tokenName: '徽章' };
  const stock = rawState.shop?.stock || [];
  const inv = rawState.inventory || [];
  const catNames = {
    consumable: '🧪 补给消耗品',
    equipment: '⚔️ 武器防具装备',
    skillbook: '📘 技能秘籍书',
    mystery_pack: '🎁 随机盲盒卡包',
  };

  return `
    <div class="hud-card glow-gold">
      <div class="section-title">
        <span>💰 ${esc(eco.balance)} ${esc(eco.currencyName)} (${esc(eco.currencySymbol)})</span>
        <span class="badge gold">🏅 ${esc(eco.tokens)} ${esc(eco.tokenName)}</span>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn sm gold" data-action="shop-refresh">🔄 刷新货架 (${rawState.shop?.refreshCost || 15} ${esc(eco.currencySymbol)})</button>
        ${Object.keys(EconomyMod.CURRENCY_PRESETS || {}).map((k) => `
          <button class="btn sm" data-action="set-currency" data-preset="${esc(k)}">${esc(EconomyMod.CURRENCY_PRESETS[k].currencyName)}</button>
        `).join('')}
      </div>
    </div>

    ${['consumable', 'equipment', 'skillbook', 'mystery_pack'].map((cat) => {
      const items = stock.filter((s) => s.category === cat);
      if (items.length === 0) return '';
      return `
        <div class="hud-card">
          <div class="section-title"><span>${catNames[cat]}</span></div>
          <div class="grid-2">
            ${items.map((it) => `
              <div style="padding:9px;border-radius:10px;background:rgba(7,16,32,0.75);border:1px solid var(--border-subtle)">
                <div style="display:flex;justify-content:space-between;font-weight:700">
                  <span>${esc(it.name)}</span>
                  <span class="badge gold">${it.price} ${esc(eco.currencySymbol)}</span>
                </div>
                <div style="font-size:11.5px;color:var(--text-muted);margin:4px 0">${esc(it.effectText || '')} ${it.rollBonus ? `(检定+${it.rollBonus})` : ''}</div>
                <button class="btn sm primary block" data-action="shop-buy" data-id="${esc(it.shopId || it.tplId)}" ${(it.stock !== undefined && it.stock <= 0) ? 'disabled' : ''}>
                  ${it.stock !== undefined && it.stock <= 0 ? '已售罄' : `购买 (余 ${it.stock ?? 1})`}
                </button>
              </div>
            `).join('')}
          </div>
        </div>
      `;
    }).join('')}

    <div class="hud-card">
      <div class="section-title"><span>🎒 随身背包 (${inv.length})</span></div>
      ${inv.length === 0 ? '<div style="font-size:12.5px;color:var(--text-muted)">背包空空如也。</div>' : `
        <div class="grid-2">
          ${inv.map((it) => `
            <div style="padding:9px;border-radius:10px;background:rgba(7,16,32,0.75);border:1px solid ${it.equipped ? 'var(--accent-emerald)' : 'var(--border-subtle)'}">
              <div style="display:flex;justify-content:space-between;font-weight:700">
                <span>${esc(it.name)} ×${it.qty}</span>
                ${it.equipped ? '<span class="badge emerald">已穿戴</span>' : ''}
              </div>
              <div style="font-size:11.5px;color:var(--text-muted);margin:4px 0">${esc(it.effectText || '')}</div>
              <div style="display:flex;gap:6px;margin-top:6px">
                ${it.equipSlot ? `<button class="btn sm emerald" style="flex:1" data-action="inv-equip" data-id="${esc(it.id)}">${it.equipped ? '卸下' : '穿戴'}</button>` : ''}
                ${it.consumable ? `<button class="btn sm primary" style="flex:1" data-action="inv-use" data-id="${esc(it.id)}">使用</button>` : ''}
                <button class="btn sm danger" data-action="inv-sell" data-id="${esc(it.id)}">出售</button>
              </div>
            </div>
          `).join('')}
        </div>
      `}
    </div>
  `;
}

function renderCardsTab(rawState) {
  const rand = rawState.randomizers || {};
  const poker = rand.poker || { hand: [], drawPile: [] };
  const evalInfo = poker.lastEvaluation || EconomyMod.evaluatePokerHand(poker.hand);
  const decks = rand.decks || {};

  return `
    <div class="hud-card glow-cyan">
      <div class="section-title">
        <span>🃏 54 张标准扑克命运牌桌</span>
        <span class="badge cyan">牌堆余 ${poker.drawPile?.length || 0} 张</span>
      </div>
      <div style="display:flex;gap:7px;flex-wrap:wrap">
        <button class="btn sm primary" data-action="poker-draw" data-count="1">抽 1 张</button>
        <button class="btn sm gold" data-action="poker-draw" data-count="5">五张凑牌</button>
        <button class="btn sm" data-action="poker-shuffle">洗牌重置</button>
      </div>
      <div class="poker-hand-row">
        ${(poker.hand || []).length === 0
          ? '<span style="font-size:12px;color:var(--text-muted)">点击上方抽牌抽取命运手牌（点击牌面可单张弃牌）</span>'
          : poker.hand.map((c) => {
              const isRed = c.suit === '♥' || c.suit === '♦' || c.rank === 'Red Joker';
              return `<div class="playing-card ${isRed ? 'red' : ''}" data-action="poker-discard" data-id="${esc(c.id)}">${esc(c.label || `${c.suit || ''}${c.rank || ''}`)}</div>`;
            }).join('')}
      </div>
      ${evalInfo && poker.hand?.length > 0 ? `
        <div style="font-size:12.5px;color:var(--accent-gold)">✨ 牌型解读：<b>${esc(evalInfo.label || evalInfo.rankName || '散牌')}</b> — ${esc(evalInfo.fortune || evalInfo.desc || '')}</div>
      ` : ''}
    </div>

    ${[
      { key: 'identity', title: '🪪 身份觉醒卡组', btn: '抽取身份卡' },
      { key: 'ability', title: '⚡ 战术能力助推卡组', btn: '抽取能力卡' },
      { key: 'item', title: '🔮 奇物遗物卡组', btn: '抽取奇物卡' },
    ].map((d) => {
      const deck = decks[d.key] || { hand: [], drawPile: [] };
      return `
        <div class="hud-card">
          <div class="section-title">
            <span>${d.title} (手牌 ${deck.hand?.length || 0})</span>
            <button class="btn sm primary" data-action="deck-draw" data-deck="${d.key}">${d.btn}</button>
          </div>
          ${(deck.hand || []).length === 0
            ? '<div style="font-size:12px;color:var(--text-muted)">暂无手牌，点击右上角抽取。</div>'
            : `<div class="grid-2">${deck.hand.map((c) => `
                <div style="padding:8px;border-radius:9px;background:rgba(7,16,32,0.75);border:1px solid var(--border-subtle)">
                  <div style="font-weight:700;color:var(--accent-cyan)">${esc(c.name)}</div>
                  <div style="font-size:11.5px;color:#cbd5e1;margin:4px 0">${esc(c.effectText || c.desc || '')}</div>
                  <button class="btn sm gold block" data-action="deck-play" data-deck="${d.key}" data-id="${esc(c.instanceId || c.id)}">
                    ${d.key === 'identity' ? '装备此身份' : '打出/激活'}
                  </button>
                </div>
              `).join('')}</div>`}
        </div>
      `;
    }).join('')}

    <div class="hud-card">
      <div class="section-title"><span>🎡 命运硬币 · 签筒 · 危机轮盘</span></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:8px">
        <button class="btn sm primary" data-action="tool-coin">🪙 抛命运硬币</button>
        <button class="btn sm gold" data-action="tool-stick">🎋 摇签筒求签</button>
        <button class="btn sm danger" data-action="tool-wheel">🎡 转动危机轮盘</button>
      </div>
      <div style="font-size:12.5px;color:#e2e8f0">
        ${rand.lastCoin ? `<div>🪙 硬币：<b>${esc(rand.lastCoin.label || rand.lastCoin.face)}</b> — ${esc(rand.lastCoin.effectText || '')}</div>` : ''}
        ${rand.lastFortuneStick ? `<div>🎋 灵签：<b>${esc(rand.lastFortuneStick.tierLabel || rand.lastFortuneStick.title)}</b> — ${esc(rand.lastFortuneStick.poem || rand.lastFortuneStick.effectText || '')}</div>` : ''}
        ${rand.lastWheel ? `<div>🎡 轮盘：<b>${esc(rand.lastWheel.label || rand.lastWheel.outcome)}</b> — ${esc(rand.lastWheel.desc || rand.lastWheel.effectText || '')}</div>` : ''}
      </div>
    </div>
  `;
}

function renderSkillsTab(rawState) {
  const prog = rawState.progression || { level: 1, xp: 0, nextLevelXp: 100, skillPoints: 4 };
  const effective = typeof EconomyMod.getEffectiveSkillCatalog === 'function'
    ? EconomyMod.getEffectiveSkillCatalog(rawState)
    : null;
  const tree = rawState.skillTree || {};

  let categories = effective?.categories || EconomyMod.SKILL_CATEGORIES || [];
  let catalog = effective?.skills || EconomyMod.SKILL_CATALOG || [];

  return `
    <div class="hud-card glow-gold">
      <div class="section-title">
        <span>🌟 角色成长 Lv.${prog.level}</span>
        <span class="badge gold">可用技能点：${prog.skillPoints} 点</span>
      </div>
      <div class="stat-bar-wrap">
        <div class="stat-bar-head"><span>经验值 XP</span><span>${prog.xp} / ${prog.nextLevelXp}</span></div>
        <div class="stat-bar-track"><div class="stat-bar-fill gold" style="width:${Math.min(100, Math.round((prog.xp / Math.max(1, prog.nextLevelXp)) * 100))}%"></div></div>
      </div>
    </div>

    ${categories.map((cat) => {
      const catId = cat.id || cat.key;
      const skills = catalog.filter((s) => s.category === catId);
      if (skills.length === 0) return '';
      return `
        <div class="hud-card">
          <div class="section-title"><span>${esc(cat.label || cat.name)}</span></div>
          <div class="grid-2">
            ${skills.map((sk) => {
              const node = tree[sk.id] || { level: 0 };
              const lv = Number(node.level) || 0;
              return `
                <div style="padding:9px;border-radius:10px;background:rgba(7,16,32,0.75);border:1px solid ${lv > 0 ? 'var(--accent-cyan)' : 'var(--border-subtle)'}">
                  <div style="display:flex;justify-content:space-between;align-items:center">
                    <b>${esc(sk.name)}</b>
                    <span class="badge ${lv > 0 ? 'cyan' : 'slate'}">Lv.${lv}/5 (+${lv})</span>
                  </div>
                  <div style="font-size:11.5px;color:var(--text-muted);margin:4px 0">${esc(sk.desc || '')}</div>
                  <button class="btn sm ${prog.skillPoints > 0 && lv < 5 ? 'primary' : ''} block" data-action="skill-up" data-id="${esc(sk.id)}" ${prog.skillPoints <= 0 || lv >= 5 ? 'disabled' : ''}>
                    ${lv >= 5 ? '已满级 MAX' : '＋ 点亮升级 (1技能点)'}
                  </button>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      `;
    }).join('')}
  `;
}

function renderDirectorTab(rawState) {
  const cfg = rawState.directorConfig || {};
  const bp = rawState.blueprint || { endings: [], unlockedEndings: [] };

  return `
    <div class="hud-card glow-gold">
      <div class="section-title">
        <span>📜 剧本六大终局图鉴（第 ${bp.playthrough || 1} 周目）</span>
        <span class="badge gold">已收集 ${bp.unlockedEndings?.length || 0}/${bp.endings?.length || 6}</span>
      </div>
      <div style="font-size:12px;color:var(--text-muted);margin-bottom:8px">核心冲突：${esc(bp.centralConflict || '')}</div>
      ${(bp.endings || []).map((e) => `
        <div style="padding:7px 0;border-bottom:1px solid rgba(148,163,184,0.12)">
          <div style="display:flex;justify-content:space-between;font-size:12.5px;font-weight:700">
            <span>${e.unlocked ? '🏆' : '🔒'} ${esc(e.title || e.label)}</span>
            <span class="badge ${e.unlocked ? 'gold' : 'cyan'}">收敛度 ${e.convergence}%</span>
          </div>
          <div style="font-size:11.5px;color:var(--text-muted);margin-top:2px">${esc(e.unlocked && e.epilogue ? e.epilogue : e.hint)}</div>
          <div class="stat-bar-track" style="margin-top:4px"><div class="stat-bar-fill ${e.unlocked ? 'gold' : ''}" style="width:${e.convergence}%"></div></div>
        </div>
      `).join('')}
      <button class="btn gold block" style="margin-top:10px" data-action="ngplus-reset">
        🔄 保留已解锁结局图鉴 · 开启新周目探索其他路线
      </button>
    </div>

    <div class="hud-card">
      <div class="section-title"><span>🎛 一键套用导演预设风格</span></div>
      <div style="display:flex;flex-wrap:wrap;gap:6px">
        ${Object.entries(DirectorMod.DIRECTOR_PRESETS || {}).map(([k, p]) => `
          <button class="btn sm primary" data-action="director-preset" data-preset="${esc(k)}">${esc(p.label || k)}</button>
        `).join('')}
      </div>
    </div>

    <div class="hud-card">
      <div class="section-title"><span>🌐 世界铺开 · 阵营生态 · 生死复活法则</span></div>
      <div style="display:grid;gap:9px">
        <div>
          <label style="font-size:12px;color:var(--text-muted)">世界铺开节奏模式</label>
          <select id="dir-reveal-style" class="select" data-action="dir-change">
            ${Object.entries(DirectorMod.REVEAL_STYLES || {}).map(([k, v]) => `<option value="${esc(k)}" ${cfg.worldAndPacing?.revealStyle === k ? 'selected' : ''}>${esc(v.label || k)}</option>`).join('')}
          </select>
        </div>
        <div>
          <label style="font-size:12px;color:var(--text-muted)">剧情推进倍速 (${cfg.worldAndPacing?.pacingSpeed || 3}/5 档)</label>
          <input id="dir-pacing-speed" type="range" min="1" max="5" value="${cfg.worldAndPacing?.pacingSpeed || 3}" style="width:100%" data-action="dir-change" />
        </div>
        <div>
          <label style="font-size:12px;color:var(--text-muted)">队伍阵营生态 (partyEcology)</label>
          <select id="dir-party-ecology" class="select" data-action="dir-change">
            <option value="pure-coop" ${cfg.partyEcology === 'pure-coop' ? 'selected' : ''}>纯粹合作探求（全员可信零背叛）</option>
            <option value="fog-recruitment" ${cfg.partyEcology === 'fog-recruitment' ? 'selected' : ''}>迷雾甄别与整合拉拢（5-12人群像）</option>
            <option value="faction-pvp" ${cfg.partyEcology === 'faction-pvp' ? 'selected' : ''}>多阵营潜伏与对抗博弈</option>
          </select>
        </div>
        <div>
          <label style="font-size:12px;color:var(--text-muted)">世界观退场与死亡复活法则 (resurrectionLaw)</label>
          <select id="dir-resurrection-law" class="select" data-action="dir-change">
            ${Object.values(RESURRECTION_LAWS).map((l) => `<option value="${esc(l.id)}" ${cfg.mortalityAndReturn?.resurrectionLaw === l.id ? 'selected' : ''}>${esc(l.label)}</option>`).join('')}
          </select>
        </div>
      </div>
    </div>

    <div class="hud-card">
      <div class="section-title"><span>🎲 检定机制 · 迷雾隐藏 · 突发事件</span></div>
      <div style="display:grid;gap:9px">
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
          <div>
            <label style="font-size:12px;color:var(--text-muted)">掷骰触发方式</label>
            <select id="dir-roll-trigger" class="select" data-action="dir-change">
              <option value="manual" ${cfg.rollConfig?.triggerMode === 'manual' ? 'selected' : ''}>玩家亲手点击掷骰 (推荐)</option>
              <option value="semi-auto" ${cfg.rollConfig?.triggerMode === 'semi-auto' ? 'selected' : ''}>半自动（关键检定手动）</option>
              <option value="auto" ${cfg.rollConfig?.triggerMode === 'auto' ? 'selected' : ''}>AI 全自动掷骰</option>
            </select>
          </div>
          <div>
            <label style="font-size:12px;color:var(--text-muted)">骰制系统</label>
            <select id="dir-dice-sys" class="select" data-action="dir-change">
              ${Object.entries(DirectorMod.DICE_SYSTEMS || {}).map(([k, v]) => `<option value="${esc(k)}" ${cfg.rollConfig?.diceSystem === k ? 'selected' : ''}>${esc(v.label || k)}</option>`).join('')}
            </select>
          </div>
        </div>

        <div style="display:flex;gap:14px;flex-wrap:wrap;font-size:12.5px">
          <label><input id="dir-fog-secrets" type="checkbox" ${cfg.fogOfWar?.maskHiddenSecrets !== false ? 'checked' : ''} data-action="dir-change" /> 🔒 迷雾遮蔽同伴隐藏底牌</label>
          <label><input id="dir-fog-affinity" type="checkbox" ${cfg.fogOfWar?.maskExactAffinity !== false ? 'checked' : ''} data-action="dir-change" /> 🎭 隐藏精确好感数值（显示态度观察）</label>
        </div>

        <div>
          <label style="font-size:12px;color:var(--text-muted)">突发事件频率：每 ${cfg.events?.frequencyTurns || 3} 拍 · 触发率 ${cfg.events?.triggerChance ?? 65}%</label>
          <div style="display:flex;gap:8px;margin-top:4px">
            <input id="dir-event-freq" type="range" min="1" max="10" value="${cfg.events?.frequencyTurns || 3}" style="flex:1" data-action="dir-change" />
            <button class="btn sm gold" data-action="dir-test-event">⚡ 立即抽取突发事件</button>
          </div>
        </div>
      </div>
    </div>

    <div class="hud-card glow-pink">
      <div class="section-title"><span>💕 感情线与群像修罗场参数 · 👁 大 Boss 设定</span></div>
      <div style="display:grid;gap:9px">
        <div>
          <label style="font-size:12px;color:var(--text-muted)">感情线模式</label>
          <select id="dir-romance-mode" class="select" data-action="dir-change">
            <option value="free-organic" ${cfg.romanceAndParty?.romanceMode === 'free-organic' ? 'selected' : ''}>自由多线自然生长（默认推荐）</option>
            <option value="single-lock" ${cfg.romanceAndParty?.romanceMode === 'single-lock' ? 'selected' : ''}>纯爱单线专注收束</option>
            <option value="shuraba-comedy" ${cfg.romanceAndParty?.romanceMode === 'shuraba-comedy' ? 'selected' : ''}>高互动轻喜剧修罗场 / 吃醋交锋</option>
            <option value="platonic-only" ${cfg.romanceAndParty?.romanceMode === 'platonic-only' ? 'selected' : ''}>纯热血战友情（无恋爱线）</option>
          </select>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
          <div>
            <label style="font-size:11.5px;color:var(--text-muted)">感情细腻度 ${cfg.romanceAndParty?.romanceWeight ?? 55}%</label>
            <input id="dir-romance-weight" type="range" min="0" max="100" value="${cfg.romanceAndParty?.romanceWeight ?? 55}" style="width:100%" data-action="dir-change" />
          </div>
          <div>
            <label style="font-size:11.5px;color:var(--text-muted)">同伴自主抢戏度 ${cfg.romanceAndParty?.partyAutonomy ?? 70}%</label>
            <input id="dir-party-autonomy" type="range" min="0" max="100" value="${cfg.romanceAndParty?.partyAutonomy ?? 70}" style="width:100%" data-action="dir-change" />
          </div>
        </div>
        <div style="display:grid;grid-template-columns:1fr 90px;gap:8px">
          <input id="dir-boss-name" class="input" value="${esc(cfg.boss?.name || '未知幕后主宰')}" placeholder="终局大Boss名称" data-action="dir-change" />
          <input id="dir-boss-phases" class="input" type="number" min="1" max="4" value="${cfg.boss?.phases || 2}" title="Boss阶段数" data-action="dir-change" />
        </div>
      </div>
    </div>
  `;
}

function renderMpTab(rawState, mpSnap) {
  return `
    <div class="hud-card glow-cyan">
      <div class="section-title">
        <span>🌐 直连远端巨型引擎 / 多人联机大厅</span>
        <span class="badge ${mpSnap.connectedHealth ? 'emerald' : 'slate'}">${mpSnap.connectedHealth ? `在线 v${esc(mpSnap.connectedHealth.version || '2.0')}` : '未连接'}</span>
      </div>
      <div style="font-size:12px;color:var(--text-muted);margin-bottom:9px">
        可连接家里局域网服务端、回家 VPN/WireGuard 隧道地址，或公网跳板机地址，即刻游玩服务端巨型引擎或与好友实时联机！
      </div>
      <div style="display:grid;gap:8px">
        <input id="mp-server-url" class="input" placeholder="例如 203.0.113.10:19680 或 http://203.0.113.10/trpg-hub" value="${esc(mpSnap.serverUrl)}" />
        <div style="display:grid;grid-template-columns:1fr auto;gap:8px">
          <input id="mp-nickname" class="input" placeholder="你的联机昵称" value="${esc(mpSnap.nickname)}" />
          <button class="btn primary" data-action="mp-connect" ${ui.mpLoading ? 'disabled' : ''}>⚡ 测试并连接</button>
        </div>
        ${mpSnap.serverUrl ? `
          <button class="btn sm" data-action="mp-open-web">🌐 在系统浏览器打开服务端 Web 控制台</button>
        ` : ''}
      </div>
    </div>

    ${mpSnap.inRoom ? `
      <div class="hud-card glow-gold">
        <div class="section-title">
          <span>🏠 已在房间：${esc(mpSnap.activeRoom.roomCode)}</span>
          <span class="badge ${mpSnap.wsConnected ? 'emerald' : 'cyan'}">${mpSnap.wsConnected ? 'WS 实时同步' : 'HTTP 轮询同步'}</span>
        </div>
        <div class="tag-row" style="margin-bottom:8px">
          <span class="badge gold">${mpSnap.roomInfo?.gmMode === 'server-engine' ? '🖥 服务端巨型引擎主持' : (mpSnap.isHost ? '📱 本手机担任房主 AI GM' : '👥 联机队员')}</span>
          <span class="badge cyan">模式：${mpSnap.roomInfo?.turnMode === 'instant' ? '单人即点即推' : '全员表态结算'}</span>
        </div>

        <div style="font-size:12.5px;margin-bottom:10px">
          <b>在线小队成员 (${mpSnap.roomInfo?.members?.length || 1})：</b>
          ${(mpSnap.roomInfo?.members || []).map((m) => `
            <div style="padding:4px 0;color:#cbd5e1">
              · ${esc(m.nickname)} ${m.role === 'host' ? '<span class="badge gold">房主</span>' : ''}
              ${m.claimedActorName ? `<span class="badge cyan">扮演：${esc(m.claimedActorName)}</span>` : ''}
              <span class="badge ${m.submitted ? 'emerald' : 'slate'}">${m.submitted ? '✓ 已表态' : '思考中'}</span>
            </div>
          `).join('')}
        </div>

        <div style="display:grid;grid-template-columns:1fr auto;gap:6px;margin-bottom:8px">
          <input id="mp-claim-name" class="input" placeholder="输入新角色姓名创建并认领我的专属卡" />
          <button class="btn sm emerald" data-action="mp-create-char">认领/建卡</button>
        </div>

        <div style="display:flex;gap:8px;flex-wrap:wrap">
          ${mpSnap.isHost ? `
            <button class="btn sm gold" data-action="mp-force-settle">⚡ 立即结算本拍</button>
            <button class="btn sm" data-action="mp-toggle-mode">切换回合模式</button>
          ` : ''}
          <button class="btn sm danger" data-action="mp-leave">断开退出房间</button>
        </div>
      </div>
    ` : mpSnap.connectedHealth ? `
      <div class="hud-card">
        <div class="section-title"><span>🚀 在服务端开启新跑团房间</span></div>
        <div style="display:grid;gap:8px">
          <button class="btn emerald block" data-action="mp-create-server-room">
            🌐 服务端巨型引擎托管建房（把当前选中剧本交由服务端 AI 主持）
          </button>
          <button class="btn primary block" data-action="mp-create-phone-host-room">
            📱 把当前手机存档开成联机房（由本手机内置 AI GM 当房主主持）
          </button>
        </div>
      </div>

      <div class="hud-card">
        <div class="section-title">
          <span>📋 服务端活跃房间列表 (${ui.mpRoomsList.length})</span>
          <button class="btn sm" data-action="mp-refresh-rooms">刷新</button>
        </div>
        <div style="display:grid;grid-template-columns:1fr 90px auto;gap:6px;margin-bottom:8px">
          <input id="mp-join-code" class="input" placeholder="输入房间号" />
          <input id="mp-join-pin" class="input" placeholder="口令(可选)" />
          <button class="btn sm primary" data-action="mp-join-code-btn">加入</button>
        </div>
        ${ui.mpRoomsList.map((r) => `
          <div style="display:flex;justify-content:space-between;align-items:center;padding:7px 0;border-bottom:1px solid rgba(148,163,184,0.12)">
            <div>
              <b>[${esc(r.roomCode)}] ${esc(r.campaignTitle || '跑团房间')}</b>
              <div style="font-size:11.5px;color:var(--text-muted)">在线 ${r.onlineCount}/${r.memberCount} · ${r.hasPin ? '🔒需口令' : '公开房'}</div>
            </div>
            <button class="btn sm primary" data-action="mp-quick-join" data-code="${esc(r.roomCode)}">加入</button>
          </div>
        `).join('')}
      </div>
    ` : ''}
  `;
}

function renderChatPane(rawState) {
  return `
    <section class="pane-chat">
      <div id="chat-scroll-box" class="chat-messages">
        ${chatMessages.length === 0 ? `
          <div class="hud-card" style="margin:auto 0;text-align:center">
            <div style="font-size:15px;font-weight:700;color:var(--accent-cyan)">💬 内置自主 AI 跑团主持人已就绪</div>
            <div style="font-size:12.5px;color:var(--text-muted);margin-top:6px">
              你可以在「⚔ 跑团面板 · 总览」直接点击选项推进剧情，也可以在这里自由向 AI 主持人提问、扮演角色对话或微调剧情走向。
            </div>
          </div>
        ` : chatMessages.map((m) => `
          <div class="chat-bubble ${esc(m.role)}">
            ${Array.isArray(m.tools) && m.tools.length > 0 ? `
              <div class="tool-pill-list">${m.tools.map((t) => `<span class="tool-pill">🔧 ${esc(t)}</span>`).join('')}</div>
            ` : ''}
            <div>${esc(m.content)}</div>
          </div>
        `).join('')}

        ${ui.gmRunning ? `
          <div class="chat-bubble assistant">
            ${ui.streamingTools.length > 0 ? `
              <div class="tool-pill-list">${ui.streamingTools.map((t) => `<span class="tool-pill">🔧 ${esc(t)}</span>`).join('')}</div>
            ` : ''}
            <div id="live-stream-bubble">${esc(ui.streamingText || '⚡ AI 主持人正在推演剧场分镜与更新跑团面板…')}</div>
          </div>
        ` : ''}
      </div>

      <div class="chat-composer">
        <input id="chat-free-input" class="input" placeholder="直接对 AI 主持人说话（如：我悄悄观察苏晚的神情…）" value="${esc(ui.chatInputDraft)}" />
        ${ui.gmRunning
          ? '<button class="btn danger" data-action="abort-gm">⏹ 停止</button>'
          : '<button class="btn primary" data-action="send-chat">发送</button>'}
      </div>
    </section>
  `;
}

function renderLlmModal(llmCfg, mpSnap) {
  const activePreset = PROVIDER_PRESETS.find((p) => p.id === llmCfg.providerId) || PROVIDER_PRESETS[0];
  const isDeepSeek = llmCfg.providerId === 'deepseek' || /api\.deepseek\.com/i.test(llmCfg.baseUrl || '');

  return `
    <div class="modal-backdrop" data-action="backdrop-close">
      <div class="modal-card" onclick="event.stopPropagation()">
        <div class="modal-header">
          <div style="font-weight:800;font-size:15px">⚙ 模型供应商与 DeepSeek 官方账号配置</div>
          <button class="btn sm" data-action="close-modal">✕ 关闭</button>
        </div>
        <div class="modal-body">
          <div class="hud-card glow-gold">
            <label style="display:flex;align-items:flex-start;gap:9px;cursor:pointer">
              <input id="llm-disable-thinking" type="checkbox" ${llmCfg.disableThinking ? 'checked' : ''} style="margin-top:3px;transform:scale(1.2)" />
              <div>
                <div style="font-weight:800;color:var(--accent-gold)">⚡ 关闭深度思考（极速跑团模式 · 默认强烈推荐）</div>
                <div style="font-size:12px;color:#cbd5e1;margin-top:2px">
                  开启后自动路由至非思考极速对话模式并传入 <code>thinking: { type: "disabled" }</code>，点击跑团选项后秒出下一拍剧情与选项，告别漫长推理等待！
                </div>
              </div>
            </label>
          </div>

          <div>
            <div style="font-size:12px;color:var(--text-muted);margin-bottom:6px">选择大模型服务商预设（原生桥接 100% 零跨域限制）：</div>
            <div style="display:flex;flex-wrap:wrap;gap:6px">
              ${PROVIDER_PRESETS.map((p) => `
                <button class="btn sm ${llmCfg.providerId === p.id ? 'primary' : ''}" data-action="select-provider" data-provider="${esc(p.id)}">
                  ${esc(p.label)}
                </button>
              `).join('')}
            </div>
          </div>

          <div style="display:grid;gap:9px">
            <div>
              <label style="font-size:12px;color:var(--text-muted)">API 接口地址 (Base URL)</label>
              <input id="llm-base-url" class="input" value="${esc(llmCfg.baseUrl)}" placeholder="https://api.deepseek.com/v1" />
            </div>
            <div>
              <label style="font-size:12px;color:var(--text-muted)">API Key 密钥（仅安全保存在手机本地沙盒，绝不外泄）</label>
              <input id="llm-api-key" class="input" type="password" value="${esc(llmCfg.apiKey)}" placeholder="sk-..." />
            </div>
            <div>
              <label style="font-size:12px;color:var(--text-muted)">选择或输入模型 ID</label>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:7px">
                <select id="llm-model-select" class="select">
                  ${(activePreset.models || []).map((m) => `<option value="${esc(m.id)}" ${llmCfg.model === m.id ? 'selected' : ''}>${esc(m.label)}</option>`).join('')}
                </select>
                <input id="llm-model-custom" class="input" value="${esc(llmCfg.model)}" placeholder="自定义模型名" />
              </div>
            </div>
          </div>

          ${isDeepSeek ? `
            <div class="hud-card glow-cyan">
              <div class="section-title"><span>🐋 DeepSeek 官方开放平台快捷助手</span></div>
              <div style="display:flex;gap:8px;flex-wrap:wrap">
                <button class="btn sm primary" data-action="open-deepseek-console">
                  🔑 登录 DeepSeek 官方开放平台获取 API Key
                </button>
                <button class="btn sm gold" data-action="check-deepseek-balance" ${ui.balanceLoading ? 'disabled' : ''}>
                  ${ui.balanceLoading ? '查询中…' : '💰 查询 DeepSeek 账号余额'}
                </button>
              </div>
              ${ui.balanceResult ? `
                <div style="margin-top:8px;font-size:12.5px">
                  ${ui.balanceResult.ok
                    ? ui.balanceResult.balances.map((b) => `
                        <div style="color:var(--accent-emerald);font-weight:700">
                          ✅ 可用总余额：${esc(b.totalBalance)} ${esc(b.currency)}
                          <span style="font-weight:400;color:#cbd5e1">（充值余额 ${esc(b.toppedUpBalance)} + 赠金 ${esc(b.grantedBalance)}）</span>
                        </div>
                      `).join('')
                    : `<div style="color:var(--accent-rose)">⚠️ ${esc(ui.balanceResult.error)}</div>`}
                </div>
              ` : ''}
            </div>
          ` : ''}

          <button class="btn primary block" style="padding:11px;font-size:14px" data-action="save-llm-config">
            💾 保存本机模型与极速思考配置
          </button>

          ${mpSnap.connectedHealth ? `
            <div class="hud-card">
              <div class="section-title"><span>🌐 同步配置至已连接的远端巨型服务端</span></div>
              <div style="font-size:12px;color:var(--text-muted);margin-bottom:8px">
                当前已连接远端服务端 <code>${esc(mpSnap.serverUrl)}</code>，可将上方填写的模型与极速关思考设置一键同步为服务端引擎默认配置。
              </div>
              <button class="btn sm emerald" data-action="sync-llm-to-server">☁️ 同步模型配置到远端服务端</button>
            </div>
          ` : ''}
        </div>
      </div>
    </div>
  `;
}

function renderCampaignsModal() {
  const presets = listBuiltInPresets();
  const saves = listStandaloneCampaigns();
  const q = ui.presetSearch.trim().toLowerCase();
  const filtered = q
    ? presets.filter((p) => `${p.genreTag} ${p.title} ${p.subtitle}`.toLowerCase().includes(q))
    : presets;

  return `
    <div class="modal-backdrop" data-action="backdrop-close">
      <div class="modal-card" onclick="event.stopPropagation()">
        <div class="modal-header">
          <div style="font-weight:800;font-size:15px">📚 剧本画廊 (20套标准世界) · AI创世 · 存档库</div>
          <button class="btn sm" data-action="close-modal">✕ 关闭</button>
        </div>
        <div style="display:flex;gap:6px;padding:8px 14px;border-bottom:1px solid var(--border-subtle)">
          <button class="btn sm ${ui.campaignModalTab === 'presets' ? 'primary' : ''}" data-action="camp-tab" data-tab="presets">🌟 20套内置标准剧本 (${presets.length})</button>
          <button class="btn sm ${ui.campaignModalTab === 'forge' ? 'gold' : ''}" data-action="camp-tab" data-tab="forge">＋ AI 自适应创造新剧本</button>
          <button class="btn sm ${ui.campaignModalTab === 'saves' ? 'primary' : ''}" data-action="camp-tab" data-tab="saves">💾 本机存档与导入导出 (${saves.length})</button>
        </div>

        <div class="modal-body">
          ${ui.campaignModalTab === 'presets' ? `
            <div style="display:grid;grid-template-columns:1fr 130px;gap:8px">
              <input id="preset-search-input" class="input" placeholder="搜索无限流 / 诡异复苏 / 修仙种田 / 都市恋爱 / 赛博…" value="${esc(ui.presetSearch)}" />
              <input id="preset-player-name" class="input" placeholder="自定义主角名(可选)" />
            </div>
            <div class="grid-2">
              ${filtered.map((p) => `
                <div class="hud-card" style="padding:11px">
                  <div class="tag-row" style="margin-bottom:5px">
                    <span class="badge cyan">${esc(p.genreTag || p.genre || '标准剧本')}</span>
                  </div>
                  <div style="font-weight:800;font-size:14px;color:#f8fafc">${esc(p.title)}</div>
                  <div style="font-size:12px;color:var(--text-muted);margin:5px 0 9px">${esc(p.subtitle || p.tagline || '')}</div>
                  <button class="btn sm primary block" data-action="launch-preset" data-id="${esc(p.id)}">⚡ 一键开启此剧本</button>
                </div>
              `).join('')}
            </div>
          ` : ui.campaignModalTab === 'forge' ? `
            <div class="hud-card glow-gold">
              <div style="font-weight:700;margin-bottom:8px">✨ 输入任意世界观脑洞 — AI 自动锻造专属属性面板、专属商城、专属技能树、迷雾同伴与 6 大结局！</div>
              <div style="display:grid;gap:9px">
                <input id="forge-title" class="input" placeholder="新剧本名称（例如：深海蒸汽潜艇：第七海沟遗民）" />
                <input id="forge-genre" class="input" placeholder="题材标签（例如：深海克苏鲁 + 蒸汽潜艇经营）" />
                <textarea id="forge-concept" class="textarea" placeholder="描述你想要的世界核心设定、力量体系、开场处境或特殊规则…"></textarea>
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
                  <input id="forge-player-name" class="input" placeholder="主角姓名（如：陆沉）" />
                  <input id="forge-player-role" class="input" placeholder="主角初始身份（如：潜艇轮机长）" />
                </div>
                <input id="forge-companions" class="input" placeholder="期望同伴设定（可选，如：三位性格各异且各怀秘密的船员女主）" />
                <select id="forge-law" class="select">
                  ${Object.values(RESURRECTION_LAWS).map((l) => `<option value="${esc(l.id)}">${esc(l.label)}</option>`).join('')}
                </select>
                <button class="btn gold block" style="padding:11px;font-size:14px" data-action="submit-ai-forge">
                  ⚡ 创建并召唤 AI 主持人动态锻造全套世界观！
                </button>
              </div>
            </div>
          ` : `
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              <button class="btn sm primary" data-action="import-save-btn">📥 导入外部 JSON 存档</button>
              ${localState ? `
                <button class="btn sm gold" data-action="share-current-save">📤 分享/备份当前存档 (Android Share)</button>
                <button class="btn sm emerald" data-action="save-device-current">💾 另存当前存档到手机目录</button>
              ` : ''}
            </div>
            ${saves.length === 0
              ? '<div style="color:var(--text-muted);font-size:13px">暂无本机存档，可从 20 套标准剧本一键开玩！</div>'
              : saves.map((s) => `
                  <div class="hud-card" style="padding:10px;display:flex;justify-content:space-between;align-items:center;gap:8px">
                    <div>
                      <div style="font-weight:700">${esc(s.title)} ${localState?.campaign?.id === s.id ? '<span class="badge emerald">当前活跃</span>' : ''}</div>
                      <div style="font-size:11.5px;color:var(--text-muted)">${esc(s.episode)} · 主角 ${esc(s.protagonist || '主角')} · 修订 #${s.revision}</div>
                    </div>
                    <div style="display:flex;gap:6px">
                      <button class="btn sm primary" data-action="switch-save" data-id="${esc(s.id)}">载入</button>
                      <button class="btn sm danger" data-action="delete-save" data-id="${esc(s.id)}">删</button>
                    </div>
                  </div>
                `).join('')}
          `}
        </div>
      </div>
    </div>
  `;
}

function renderApp() {
  const root = document.getElementById('app-root');
  if (!root) return;

  const mpSnap = mpClient.getSnapshot();
  const llmCfg = loadLlmConfig();
  const rawState = getActiveRawState();
  const maskedState = rawState ? maskStateForPlayer(rawState) : null;

  const pendingBadge = rawState?.pendingRoll ? '<span class="desk-tab-badge">!</span>' : '';
  const spCount = rawState?.progression?.skillPoints || 0;
  const skillBadge = spCount > 0 ? `<span class="desk-tab-badge">${spCount}</span>` : '';

  let deskBodyHtml = '';
  if (!rawState) {
    deskBodyHtml = `
      <div class="hud-card glow-cyan" style="text-align:center;padding:26px 16px">
        <div style="font-size:18px;font-weight:800;color:var(--accent-cyan)">欢迎来到 TRPG Desk · 跑团台独立版 v2.0</div>
        <div style="font-size:13px;color:var(--text-muted);margin:10px 0 18px">
          100% 独立运行 · 内置 20 套完整世界观标准剧本 + AI 动态世界锻造 + 可视化手动掷骰 + 扑克/三卡组 + 迷雾感情线 + 远端巨型服务端直连
        </div>
        <div style="display:grid;gap:10px;max-width:340px;margin:0 auto">
          <button class="btn primary block" style="padding:12px" data-action="open-campaigns-modal">📚 从 20 套标准剧本一键开玩</button>
          <button class="btn gold block" style="padding:12px" data-action="open-forge-direct">＋ AI 自适应创造全新世界剧本</button>
          <button class="btn block" data-action="open-llm-modal">⚙ 配置 DeepSeek 模型与极速关思考</button>
        </div>
      </div>
    `;
  } else if (ui.deskTab === 'overview') {
    deskBodyHtml = renderOverviewTab(rawState, maskedState, mpSnap);
  } else if (ui.deskTab === 'player') {
    deskBodyHtml = renderPlayerTab(rawState);
  } else if (ui.deskTab === 'party') {
    deskBodyHtml = renderPartyTab(rawState, maskedState);
  } else if (ui.deskTab === 'shop') {
    deskBodyHtml = renderShopTab(rawState);
  } else if (ui.deskTab === 'cards') {
    deskBodyHtml = renderCardsTab(rawState);
  } else if (ui.deskTab === 'skills') {
    deskBodyHtml = renderSkillsTab(rawState);
  } else if (ui.deskTab === 'director') {
    deskBodyHtml = renderDirectorTab(rawState);
  } else if (ui.deskTab === 'mp') {
    deskBodyHtml = renderMpTab(rawState, mpSnap);
  }

  root.innerHTML = `
    ${renderHeader(rawState, mpSnap, llmCfg)}

    <main class="workspace-body" data-mobile-pane="${esc(ui.mobilePane)}">
      ${renderChatPane(rawState)}

      <section class="pane-desk">
        <nav class="desk-tabs-strip">
          <button class="desk-tab-btn ${ui.deskTab === 'overview' ? 'active' : ''}" data-action="set-tab" data-tab="overview">🎬 总览${pendingBadge}</button>
          <button class="desk-tab-btn ${ui.deskTab === 'player' ? 'active' : ''}" data-action="set-tab" data-tab="player">🛡 角色</button>
          <button class="desk-tab-btn ${ui.deskTab === 'party' ? 'active' : ''}" data-action="set-tab" data-tab="party">💕 同队 (${rawState?.party?.length || 0})</button>
          <button class="desk-tab-btn ${ui.deskTab === 'shop' ? 'active' : ''}" data-action="set-tab" data-tab="shop">🏪 商城</button>
          <button class="desk-tab-btn ${ui.deskTab === 'cards' ? 'active' : ''}" data-action="set-tab" data-tab="cards">🃏 卡牌</button>
          <button class="desk-tab-btn ${ui.deskTab === 'skills' ? 'active' : ''}" data-action="set-tab" data-tab="skills">🌟 技能${skillBadge}</button>
          <button class="desk-tab-btn ${ui.deskTab === 'director' ? 'active' : ''}" data-action="set-tab" data-tab="director">🎛 导演与终局</button>
          <button class="desk-tab-btn ${ui.deskTab === 'mp' ? 'active' : ''}" data-action="set-tab" data-tab="mp">🌐 远端/联机</button>
        </nav>
        <div class="desk-scroll-area">
          ${deskBodyHtml}
        </div>
      </section>
    </main>

    <footer class="mobile-bottom-nav">
      <button class="bottom-nav-btn ${ui.mobilePane === 'desk' ? 'active' : ''}" data-action="switch-pane" data-pane="desk">
        ⚔ 跑团台全功能面板 ${rawState?.pendingRoll ? '🎲' : ''}
      </button>
      <button class="bottom-nav-btn ${ui.mobilePane === 'chat' ? 'active' : ''}" data-action="switch-pane" data-pane="chat">
        💬 AI 主持人剧情对话流 ${ui.gmRunning ? '⚡' : ''}
      </button>
    </footer>

    ${ui.modal === 'llm' ? renderLlmModal(llmCfg, mpSnap) : ''}
    ${ui.modal === 'campaigns' ? renderCampaignsModal() : ''}
    ${ui.toastText ? `<div class="toast-banner">${esc(ui.toastText)}</div>` : ''}
  `;
}

/* -------------------------------------------------------------------------- */
/* Event Delegation & Interactive Handlers                                    */
/* -------------------------------------------------------------------------- */

function wireGlobalEvents() {
  const root = document.getElementById('app-root');

  root.addEventListener('input', (e) => {
    const t = e.target;
    if (!t) return;
    if (t.id === 'overview-custom-input') ui.customChoiceDraft = t.value;
    else if (t.id === 'chat-free-input') ui.chatInputDraft = t.value;
    else if (t.id === 'preset-search-input') {
      ui.presetSearch = t.value;
      renderApp();
      const input = document.getElementById('preset-search-input');
      if (input) {
        input.focus();
        input.setSelectionRange(input.value.length, input.value.length);
      }
    } else if (t.id === 'llm-model-select') {
      const customInput = document.getElementById('llm-model-custom');
      if (customInput) customInput.value = t.value;
    }
  });

  root.addEventListener('change', async (e) => {
    const t = e.target;
    if (!t) return;
    if (t.id === 'roll-ability-select') ui.selectedAbilityCardId = t.value;
    if (t.id === 'roll-assist-select') ui.selectedAssistActorId = t.value;
    if (t.dataset?.action === 'dir-change') {
      await applyDirectorFormChanges();
    }
  });

  root.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      if (e.target?.id === 'chat-free-input') {
        e.preventDefault();
        handleSendFreeChat();
      } else if (e.target?.id === 'overview-custom-input') {
        e.preventDefault();
        handleSubmitChoiceOrCustom();
      }
    }
  });

  root.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;

    try {
      await dispatchUiAction(action, btn);
    } catch (err) {
      showToast(err && err.message ? err.message : String(err), 3800);
    }
  });

  const fileInput = document.getElementById('import-json-input');
  if (fileInput) {
    fileInput.addEventListener('change', async () => {
      const file = fileInput.files && fileInput.files[0];
      if (!file) return;
      try {
        const text = await file.text();
        localState = importStandaloneCampaignJson(text);
        loadChatForCurrentCampaign(localState.campaign.id);
        ui.modal = null;
        showToast(`✅ 成功导入存档《${localState.campaign.title}》！`);
      } catch (err) {
        showToast(`导入失败：${err.message || err}`);
      } finally {
        fileInput.value = '';
      }
    });
  }
}

async function applyDirectorFormChanges() {
  const st = getActiveRawState();
  if (!st) return;
  const cfg = st.directorConfig;
  const val = (id) => document.getElementById(id)?.value;
  const chk = (id) => Boolean(document.getElementById(id)?.checked);

  if (val('dir-reveal-style')) cfg.worldAndPacing.revealStyle = val('dir-reveal-style');
  if (val('dir-pacing-speed')) cfg.worldAndPacing.pacingSpeed = Number(val('dir-pacing-speed'));
  if (val('dir-party-ecology')) cfg.partyEcology = val('dir-party-ecology');
  if (val('dir-resurrection-law')) cfg.mortalityAndReturn.resurrectionLaw = val('dir-resurrection-law');
  if (val('dir-roll-trigger')) cfg.rollConfig.triggerMode = val('dir-roll-trigger');
  if (val('dir-dice-sys')) cfg.rollConfig.diceSystem = val('dir-dice-sys');
  if (document.getElementById('dir-fog-secrets')) cfg.fogOfWar.maskHiddenSecrets = chk('dir-fog-secrets');
  if (document.getElementById('dir-fog-affinity')) cfg.fogOfWar.maskExactAffinity = chk('dir-fog-affinity');
  if (val('dir-event-freq')) cfg.events.frequencyTurns = Number(val('dir-event-freq'));
  if (val('dir-romance-mode')) cfg.romanceAndParty.romanceMode = val('dir-romance-mode');
  if (val('dir-romance-weight')) cfg.romanceAndParty.romanceWeight = Number(val('dir-romance-weight'));
  if (val('dir-party-autonomy')) cfg.romanceAndParty.partyAutonomy = Number(val('dir-party-autonomy'));
  if (val('dir-boss-name')) cfg.boss.name = val('dir-boss-name');
  if (val('dir-boss-phases')) cfg.boss.phases = Math.max(1, Math.min(4, Number(val('dir-boss-phases')) || 2));

  await persistActiveStateMutation(st, 'director-config');
  renderApp();
}

async function runVisualDiceAnimation(executeRollFn) {
  if (ui.diceRolling) return;
  ui.diceRolling = true;
  renderApp();

  await new Promise((resolve) => {
    let ticks = 0;
    const interval = setInterval(() => {
      ticks += 1;
      ui.dicePreviewFace = String(1 + Math.floor(Math.random() * 20));
      const cube = document.querySelector('.dice-cube');
      if (cube) cube.textContent = ui.dicePreviewFace;
      if (ticks >= 7) {
        clearInterval(interval);
        resolve();
      }
    }, 90);
  });

  const rollResult = await executeRollFn();
  ui.diceRolling = false;
  ui.adHocRollOpen = false;
  ui.selectedAbilityCardId = '';
  if (rollResult && rollResult.total !== undefined) {
    ui.dicePreviewFace = String(rollResult.total);
  }
  renderApp();
}

async function handleSubmitChoiceOrCustom(singleIndex = null) {
  const st = getActiveRawState();
  if (!st) return;
  const mpSnap = mpClient.getSnapshot();

  const indexes = singleIndex !== null
    ? [singleIndex]
    : Array.from(ui.selectedMultiChoices).sort((a, b) => a - b);
  const custom = ui.customChoiceDraft.trim();
  const choices = st.scene?.choices || [];
  const texts = indexes.map((i) => choices[i]).filter(Boolean);

  ui.selectedMultiChoices.clear();
  ui.customChoiceDraft = '';

  if (mpSnap.inRoom) {
    const res = await mpClient.submitAction({
      revision: st.revision,
      indexes,
      texts,
      custom,
    });
    showToast(res.dispatched ? '⚡ 全队行动已齐备，正在推进下一拍！' : '✅ 已提交本拍表态，等待队友确认…');
    renderApp();
    return;
  }

  const { gmPrompt } = recordPlayerChoice(st, { indexes, custom });
  localState = saveStandaloneCampaign(st);
  await triggerLocalAiGmTurn(gmPrompt);
}

async function handleSendFreeChat() {
  const text = ui.chatInputDraft.trim();
  if (!text) return;
  ui.chatInputDraft = '';
  await triggerLocalAiGmTurn(text);
}

async function mutatePlayerSystemWithRemoteSupport(remotePayload, localMutatorFn, toastMsg) {
  const st = getActiveRawState();
  if (!st) return;
  const mpSnap = mpClient.getSnapshot();
  if (mpSnap.inRoom && !mpSnap.isHost) {
    await mpClient.submitRemotePlayerAction(remotePayload);
    if (toastMsg) showToast(toastMsg);
    renderApp();
    return;
  }
  localMutatorFn(st);
  await persistActiveStateMutation(st, remotePayload.type || 'player-action');
  if (toastMsg) showToast(toastMsg);
  renderApp();
}

async function dispatchUiAction(action, btn) {
  const st = getActiveRawState();
  const mpSnap = mpClient.getSnapshot();

  if (action === 'switch-pane') {
    ui.mobilePane = btn.dataset.pane || 'desk';
    renderApp();
    return;
  }
  if (action === 'set-tab') {
    ui.deskTab = btn.dataset.tab || 'overview';
    ui.mobilePane = 'desk';
    renderApp();
    return;
  }
  if (action === 'jump-mp-tab') {
    ui.deskTab = 'mp';
    ui.mobilePane = 'desk';
    renderApp();
    return;
  }
  if (action === 'open-llm-modal') {
    ui.modal = 'llm';
    renderApp();
    return;
  }
  if (action === 'open-campaigns-modal') {
    ui.modal = 'campaigns';
    renderApp();
    return;
  }
  if (action === 'open-forge-direct') {
    ui.modal = 'campaigns';
    ui.campaignModalTab = 'forge';
    renderApp();
    return;
  }
  if (action === 'close-modal' || action === 'backdrop-close') {
    ui.modal = null;
    renderApp();
    return;
  }
  if (action === 'camp-tab') {
    ui.campaignModalTab = btn.dataset.tab || 'presets';
    renderApp();
    return;
  }

  // LLM Config Modal actions
  if (action === 'select-provider') {
    const pid = btn.dataset.provider;
    const preset = PROVIDER_PRESETS.find((p) => p.id === pid);
    if (preset) {
      saveLlmConfig({
        providerId: preset.id,
        baseUrl: preset.baseUrl,
        model: preset.defaultModel,
      });
      ui.balanceResult = null;
      renderApp();
    }
    return;
  }
  if (action === 'open-deepseek-console') {
    openDeepSeekPlatformConsole();
    return;
  }
  if (action === 'check-deepseek-balance') {
    const keyInput = document.getElementById('llm-api-key');
    const key = keyInput ? keyInput.value.trim() : loadLlmConfig().apiKey;
    ui.balanceLoading = true;
    renderApp();
    ui.balanceResult = await queryDeepSeekBalance(key);
    ui.balanceLoading = false;
    renderApp();
    return;
  }
  if (action === 'save-llm-config') {
    const baseUrl = document.getElementById('llm-base-url')?.value || '';
    const apiKey = document.getElementById('llm-api-key')?.value || '';
    const model = document.getElementById('llm-model-custom')?.value || document.getElementById('llm-model-select')?.value || '';
    const disableThinking = Boolean(document.getElementById('llm-disable-thinking')?.checked);
    saveLlmConfig({ baseUrl, apiKey, model, disableThinking });
    ui.modal = null;
    showToast(`✅ 模型已保存 (${disableThinking ? '⚡极速关思考已开启' : '深度思考开启'})`);
    return;
  }
  if (action === 'sync-llm-to-server') {
    const baseUrl = document.getElementById('llm-base-url')?.value || '';
    const apiKey = document.getElementById('llm-api-key')?.value || '';
    const model = document.getElementById('llm-model-custom')?.value || '';
    const disableThinking = Boolean(document.getElementById('llm-disable-thinking')?.checked);
    const saved = saveLlmConfig({ baseUrl, apiKey, model, disableThinking });
    await mpClient.saveServerLlmConfig({
      providerPreset: saved.providerId,
      baseUrl: saved.baseUrl,
      apiKey: saved.apiKey,
      model: saved.model,
      thinkingMode: saved.disableThinking ? 'off' : 'on',
    });
    showToast('☁️ 已将模型与极速关思考配置同步至远端巨型服务端！');
    return;
  }

  // Campaign Preset / AI Forge / Save Management
  if (action === 'launch-preset') {
    const presetId = btn.dataset.id;
    const playerName = document.getElementById('preset-player-name')?.value?.trim() || '';
    if (mpSnap.inRoom) await mpClient.leaveRoom();
    localState = launchPresetCampaign(presetId, playerName ? { playerName } : {});
    loadChatForCurrentCampaign(localState.campaign.id);
    ui.modal = null;
    ui.deskTab = 'overview';
    showToast(`🎬 已开启《${localState.campaign.title}》！`);
    return;
  }
  if (action === 'submit-ai-forge') {
    const spec = {
      title: document.getElementById('forge-title')?.value?.trim() || '原创奇境冒险',
      genre: document.getElementById('forge-genre')?.value?.trim() || '原创世界观',
      concept: document.getElementById('forge-concept')?.value?.trim() || '充满未知秘密与奇遇的全新跑团世界',
      playerName: document.getElementById('forge-player-name')?.value?.trim() || '主角',
      playerRole: document.getElementById('forge-player-role')?.value?.trim() || '探索者',
      companionHint: document.getElementById('forge-companions')?.value?.trim() || '',
      resurrectionLaw: document.getElementById('forge-law')?.value || 'realistic-no-resurrection',
    };
    if (mpSnap.inRoom) await mpClient.leaveRoom();
    localState = createCustomWorldCampaign(spec);
    loadChatForCurrentCampaign(localState.campaign.id);
    ui.modal = null;
    ui.deskTab = 'overview';
    const prompt = buildCustomWorldForgePrompt(spec);
    await triggerLocalAiGmTurn(prompt);
    return;
  }
  if (action === 'switch-save') {
    if (mpSnap.inRoom) await mpClient.leaveRoom();
    const loaded = setActiveStandaloneCampaign(btn.dataset.id);
    if (loaded) {
      localState = loaded;
      loadChatForCurrentCampaign(localState.campaign.id);
      ui.modal = null;
      showToast(`已切换至《${localState.campaign.title}》`);
    }
    return;
  }
  if (action === 'delete-save') {
    const cat = deleteStandaloneCampaign(btn.dataset.id);
    localState = cat.activeCampaignId ? getStandaloneCampaign(cat.activeCampaignId) : null;
    loadChatForCurrentCampaign(localState?.campaign?.id || '');
    renderApp();
    return;
  }
  if (action === 'import-save-btn') {
    document.getElementById('import-json-input')?.click();
    return;
  }
  if (action === 'share-current-save' && st) {
    const fname = `${st.campaign?.title || 'trpg'}-rev${st.revision || 0}.json`;
    exportJsonShare(fname, st);
    showToast('📤 已调起系统分享备份存档 JSON');
    return;
  }
  if (action === 'save-device-current' && st) {
    const fname = `${st.campaign?.title || 'trpg'}-rev${st.revision || 0}.json`;
    saveJsonToDevice(fname, st);
    return;
  }

  // Overview Choices & Manual Roll
  if (action === 'click-choice' && st) {
    const idx = Number(btn.dataset.idx);
    if (st.scene?.selectionMode === 'multiple') {
      if (ui.selectedMultiChoices.has(idx)) ui.selectedMultiChoices.delete(idx);
      else ui.selectedMultiChoices.add(idx);
      renderApp();
    } else {
      await handleSubmitChoiceOrCustom(idx);
    }
    return;
  }
  if (action === 'submit-custom-or-multi') {
    await handleSubmitChoiceOrCustom(null);
    return;
  }
  if (action === 'kickoff-opening' && st) {
    await triggerLocalAiGmTurn(
      `请作为 AI 主持人为《${st.campaign?.title || '当前跑团'}》正式生成当前幕的场景演出，调用 trpg_update (action="scene") 写入带剧场分镜 context、在场同伴自主行动 partyBeats、以及 4 个可选行动 choices 与 choiceContexts！`,
    );
    return;
  }
  if (action === 'send-chat') {
    await handleSendFreeChat();
    return;
  }
  if (action === 'abort-gm') {
    if (ui.gmAbortController) ui.gmAbortController.abort();
    return;
  }

  // Visual Manual Dice Rolling
  if (action === 'toggle-adhoc-roll') {
    ui.adHocRollOpen = !ui.adHocRollOpen;
    renderApp();
    return;
  }
  if (action === 'execute-visual-roll' && st) {
    const adhocLabel = document.getElementById('adhoc-roll-label')?.value?.trim();
    const adhocDc = Number(document.getElementById('adhoc-roll-dc')?.value);
    const abilityCardId = ui.selectedAbilityCardId;
    const assistActorId = ui.selectedAssistActorId;

    await runVisualDiceAnimation(async () => {
      if (mpSnap.inRoom && !mpSnap.isHost) {
        const remoteRes = await mpClient.submitRemoteManualRoll({
          abilityCardId,
          assistActorId,
          ...(adhocLabel ? { label: adhocLabel } : {}),
          ...(Number.isFinite(adhocDc) ? { dc: adhocDc } : {}),
        });
        return remoteRes.roll || remoteRes.state?.lastManualRoll;
      }
      const res = performPlayerManualRoll(st, {
        abilityCardId,
        assistActorId,
        ...(!st.pendingRoll && adhocLabel ? { label: adhocLabel } : {}),
        ...(!st.pendingRoll && Number.isFinite(adhocDc) ? { dc: adhocDc } : {}),
      });
      await persistActiveStateMutation(st, 'manual-roll');
      return res;
    });
    return;
  }
  if (action === 'reroll-with-fate' && st) {
    await runVisualDiceAnimation(async () => {
      const res = performPlayerManualRoll(st, { reroll: true });
      await persistActiveStateMutation(st, 'fate-reroll');
      return res;
    });
    return;
  }
  if (action === 'send-roll-to-gm' && st?.lastManualRoll) {
    const prompt = st.lastManualRoll.followupPrompt;
    await triggerLocalAiGmTurn(prompt, { pushToMpRoom: mpSnap.inRoom && mpSnap.isHost });
    return;
  }

  // Shop, Inventory, Poker, Cards, Skills, NG+
  if (action === 'shop-buy' && st) {
    const id = btn.dataset.id;
    await mutatePlayerSystemWithRemoteSupport(
      { type: 'shop-buy', itemId: id },
      (s) => EconomyMod.buyShopItem(s, id),
      '🛍 购买成功，已收入随身背包！',
    );
    return;
  }
  if (action === 'shop-refresh' && st) {
    await mutatePlayerSystemWithRemoteSupport(
      { type: 'shop-refresh' },
      (s) => EconomyMod.refreshShop(s),
      '🔄 商城货架已刷新！',
    );
    return;
  }
  if (action === 'set-currency' && st) {
    const preset = btn.dataset.preset;
    await mutatePlayerSystemWithRemoteSupport(
      { type: 'currency-preset', preset },
      (s) => EconomyMod.setCurrencyPreset(s, preset),
      '💰 已切换货币体系',
    );
    return;
  }
  if (action === 'inv-equip' && st) {
    const id = btn.dataset.id;
    await mutatePlayerSystemWithRemoteSupport(
      { type: 'inv-equip', itemId: id },
      (s) => EconomyMod.toggleEquipItem(s, id),
      '⚔ 装备穿戴状态已更新',
    );
    return;
  }
  if (action === 'inv-use' && st) {
    const id = btn.dataset.id;
    await mutatePlayerSystemWithRemoteSupport(
      { type: 'inv-use', itemId: id },
      (s) => EconomyMod.useInventoryItem(s, id),
      '✨ 已使用物品！',
    );
    return;
  }
  if (action === 'inv-sell' && st) {
    const id = btn.dataset.id;
    await mutatePlayerSystemWithRemoteSupport(
      { type: 'inv-sell', itemId: id },
      (s) => EconomyMod.sellInventoryItem(s, id, 1),
      '💰 已出售物品回收货币',
    );
    return;
  }
  if (action === 'poker-draw' && st) {
    const count = Number(btn.dataset.count) || 1;
    await mutatePlayerSystemWithRemoteSupport(
      { type: 'poker-draw', count },
      (s) => EconomyMod.drawPoker(s, count),
      `🃏 抽取了 ${count} 张扑克手牌`,
    );
    return;
  }
  if (action === 'poker-discard' && st) {
    const id = btn.dataset.id;
    await mutatePlayerSystemWithRemoteSupport(
      { type: 'poker-discard', cardId: id },
      (s) => EconomyMod.discardPoker(s, id),
    );
    return;
  }
  if (action === 'poker-shuffle' && st) {
    await mutatePlayerSystemWithRemoteSupport(
      { type: 'poker-shuffle' },
      (s) => EconomyMod.shufflePoker(s),
      '🃏 54 张扑克牌堆已重新洗牌',
    );
    return;
  }
  if (action === 'deck-draw' && st) {
    const deck = btn.dataset.deck;
    await mutatePlayerSystemWithRemoteSupport(
      { type: 'deck-draw', deckType: deck },
      (s) => EconomyMod.drawCard(s, deck, 1),
      '🎴 抽卡入库！',
    );
    return;
  }
  if (action === 'deck-play' && st) {
    const deck = btn.dataset.deck;
    const id = btn.dataset.id;
    await mutatePlayerSystemWithRemoteSupport(
      { type: 'deck-play', deckType: deck, cardId: id },
      (s) => EconomyMod.playCard(s, deck, id),
      '✨ 卡牌效果已生效！',
    );
    return;
  }
  if (action === 'tool-coin' && st) {
    await mutatePlayerSystemWithRemoteSupport(
      { type: 'tool-coin' },
      (s) => EconomyMod.flipCoin(s),
      '🪙 命运硬币已落下！',
    );
    return;
  }
  if (action === 'tool-stick' && st) {
    await mutatePlayerSystemWithRemoteSupport(
      { type: 'tool-stick' },
      (s) => EconomyMod.drawFortuneStick(s),
      '🎋 已抽出一支命运灵签！',
    );
    return;
  }
  if (action === 'tool-wheel' && st) {
    await mutatePlayerSystemWithRemoteSupport(
      { type: 'tool-wheel' },
      (s) => EconomyMod.spinCrisisWheel(s),
      '🎡 危机轮盘已定格！',
    );
    return;
  }
  if (action === 'skill-up' && st) {
    const skillId = btn.dataset.id;
    await mutatePlayerSystemWithRemoteSupport(
      { type: 'skill-allocate', skillId, delta: 1 },
      (s) => {
        if (s.skillTree && s.skillTree[skillId]) {
          EconomyMod.allocateSkillPoint(s, skillId, 1);
        } else if (s.progression?.skillPoints > 0) {
          if (!s.skillTree) s.skillTree = {};
          const cur = s.skillTree[skillId]?.level || 0;
          if (cur >= 5) throw new Error('该技能已达最高等级');
          s.skillTree[skillId] = { id: skillId, level: cur + 1 };
          s.progression.skillPoints -= 1;
        }
      },
      '🌟 技能等级已提升，检定修正立即生效！',
    );
    return;
  }
  if (action === 'alloc-stat' && st) {
    const key = btn.dataset.key;
    await mutatePlayerSystemWithRemoteSupport(
      { type: 'stat-allocate', key },
      (s) => {
        if ((s.progression?.statPoints || 0) <= 0) throw new Error('没有剩余属性点');
        if (!s.player.attributes) s.player.attributes = {};
        s.player.attributes[key] = (Number(s.player.attributes[key]) || 10) + 1;
        s.progression.statPoints -= 1;
      },
      '💪 世界属性已强化 +1！',
    );
    return;
  }
  if (action === 'hub-revive' && st) {
    const actorId = btn.dataset.actor;
    await mutatePlayerSystemWithRemoteSupport(
      { type: 'hub-revive', actorId },
      (s) => hubExchangeReviveCharacter(s, actorId),
      '✨ 同伴已由中枢空间成功召回修复！',
    );
    return;
  }
  if (action === 'director-preset' && st) {
    const preset = btn.dataset.preset;
    DirectorMod.applyDirectorPreset(st, preset);
    await persistActiveStateMutation(st, 'director-preset');
    showToast('🎛 已套用导演风格预设！');
    renderApp();
    return;
  }
  if (action === 'dir-test-event' && st) {
    const evt = DirectorMod.rollRandomEventIfDue(st, { force: true });
    await persistActiveStateMutation(st, 'director-event');
    showToast(evt ? `⚡ 触发突发事件：《${evt.title}》` : '已抽取突发事件');
    renderApp();
    return;
  }
  if (action === 'ngplus-reset' && st) {
    resetRunKeepEndings(st);
    await persistActiveStateMutation(st, 'ngplus-reset');
    ui.deskTab = 'overview';
    showToast('🔄 已保留终局图鉴并开启新周目第一幕！');
    renderApp();
    return;
  }

  // Multiplayer & Remote Mega-Engine Server actions
  if (action === 'mp-connect') {
    const url = document.getElementById('mp-server-url')?.value || '';
    const nick = document.getElementById('mp-nickname')?.value || '';
    ui.mpLoading = true;
    renderApp();
    try {
      await mpClient.testAndConnect(url, nick);
      ui.mpRoomsList = await mpClient.listRooms();
      showToast('✅ 成功连接远端巨型引擎服务端！');
    } finally {
      ui.mpLoading = false;
      renderApp();
    }
    return;
  }
  if (action === 'mp-open-web') {
    if (mpSnap.serverUrl) openExternalUrl(mpSnap.serverUrl);
    return;
  }
  if (action === 'mp-refresh-rooms') {
    ui.mpRoomsList = await mpClient.listRooms();
    renderApp();
    return;
  }
  if (action === 'mp-create-server-room') {
    const baseState = localState || launchPresetCampaign(listBuiltInPresets()[0]?.id || 'infinite-station');
    const res = await mpClient.createRoom({
      campaignState: baseState,
      gmMode: 'server-engine',
      turnMode: 'instant',
    });
    ui.deskTab = 'overview';
    showToast(`🌐 已创建服务端托管房间 ${res.roomCode}！`);
    renderApp();
    return;
  }
  if (action === 'mp-create-phone-host-room') {
    const baseState = localState || launchPresetCampaign(listBuiltInPresets()[0]?.id || 'infinite-station');
    const res = await mpClient.createRoom({
      campaignState: baseState,
      gmMode: 'host-dsh',
      turnMode: 'all-ready',
    });
    showToast(`📱 已开启联机房 ${res.roomCode}（本手机担任房主 AI GM）！`);
    renderApp();
    return;
  }
  if (action === 'mp-join-code-btn') {
    const code = document.getElementById('mp-join-code')?.value || '';
    const pin = document.getElementById('mp-join-pin')?.value || '';
    await mpClient.joinRoom({ roomCode: code, pin });
    ui.deskTab = 'overview';
    showToast(`✅ 已加入房间 ${code.toUpperCase()}！`);
    renderApp();
    return;
  }
  if (action === 'mp-quick-join') {
    const code = btn.dataset.code;
    const pin = document.getElementById('mp-join-pin')?.value || '';
    await mpClient.joinRoom({ roomCode: code, pin });
    ui.deskTab = 'overview';
    showToast(`✅ 已加入房间 ${code}！`);
    renderApp();
    return;
  }
  if (action === 'mp-create-char') {
    const name = document.getElementById('mp-claim-name')?.value?.trim();
    if (!name) throw new Error('请输入要创建的角色姓名');
    await mpClient.claimCharacter({
      createCharacter: { name, role: '联机同行者' },
    });
    showToast(`🛡 已创建并认领角色「${name}」！`);
    return;
  }
  if (action === 'mp-force-settle') {
    await mpClient.forceSettle();
    showToast('⚡ 已强制结算本拍队伍行动');
    return;
  }
  if (action === 'mp-toggle-mode') {
    const cur = mpSnap.roomInfo?.turnMode || 'all-ready';
    const next = cur === 'all-ready' ? 'instant' : 'all-ready';
    await mpClient.setTurnMode(next);
    showToast(`已切换为 ${next === 'instant' ? '单人即点即推' : '全员表态后开拍'}`);
    return;
  }
  if (action === 'mp-leave') {
    await mpClient.leaveRoom();
    showToast('已退出联机房间，回到本机存档');
    return;
  }
}

/* -------------------------------------------------------------------------- */
/* App Bootstrap                                                              */
/* -------------------------------------------------------------------------- */

async function bootstrap() {
  getAppInfo();
  localState = getStandaloneCampaign();
  if (!localState) {
    // Auto-bootstrap first campaign from the 20 Built-in Standard Campaigns so first launch is immediately playable!
    const presets = listBuiltInPresets();
    if (presets.length > 0) {
      localState = launchPresetCampaign(presets[0].id);
    }
  }
  if (localState?.campaign?.id) {
    loadChatForCurrentCampaign(localState.campaign.id);
  }
  wireGlobalEvents();
  renderApp();
  await mpClient.resumeSavedSessionIfAny();
}

bootstrap();
