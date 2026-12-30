/**
 * TRPG Desk · 跑团台独立版 v2.1.0 — Main Mobile UI Controller (`app.js`)
 *
 * Includes all v2.1.0 capabilities:
 * - 21 Built-in Standard Campaigns (#1 Default Featured《云津问剑录》) + Duration Tags & Filters
 * - Option-First + Custom Input Co-Creation UX (clickable chips + 🎲 随机换一批灵感 + optional custom twist)
 * - Campaign Deletion, Scene Beat Rollback (`⏪ 撤回本幕`), and Single Entry Deletion (`🗑`)
 * - Top-Bar `🎨 外观` Modal (default `13px` system-sans + `68%` Starfield Glassmorphism, font slider 11-20px, 4 fonts, 3 densities, 5 themes)
 * - Top-Bar `⚙ 模型` Modal (DeepSeek-V4.1-Flash-1214 / V4.1-Flash / Kimi-K2.7-Code / Qwen3.8-27b / GLM-5.3-Flash, `thinking: { type: "disabled" }` default ON, `📋 粘贴 DSH cordis.patch.yml 一键导入`, `🔄 从网关拉取 /v1/models 列表`, DeepSeek Official Balance)
 * - Per-Character Personal Shops (`characterShops[actorId]`) & Multi-Rule Gated Refresh (`shopRules`: cooldown turns, day cycle, `🃏 得卡共鸣刷新`, `🎫 行商刷新令`)
 * - Live Hot-Adjustable Duration Engine (`short-sprint` `🏆 完赛综合评分排行榜` & `endless-chapters` infinite chapters)
 * - Dynamic Hybrid Online/Offline Continuity (`POST /api/sync/handshake`: connect auto-sync -> disconnect auto-fallback to local offline -> reconnect server backup + adopt latest local save)
 */
import {
  checkGithubReleaseUpdate,
  downloadAndInstallApk,
  exportJsonShare,
  getAppInfo,
  installDownloadedApk,
  openExternalUrl,
  pickNativeConfigFile,
  saveJsonToDevice,
  storageGetJson,
  storageSetJson,
} from './bridge.js';
import {
  DURATION_MODE_META,
  DirectorMod,
  EconomyMod,
  RESURRECTION_LAWS,
  TraitsMod,
  advanceStandaloneStageOrChapter,
  applyWorldMapActionInApp,
  assignCharacterTraits,
  assignWerewolfRolesInApp,
  buildCustomWorldForgePrompt,
  buyFromCharacterPersonalShop,
  calculateStandaloneScoreboard,
  castSocialVoteInApp,
  claimTraitDraftChoiceInApp,
  collectLocalCampaignsForHandshake,
  consumeAwayDigestInApp,
  createCustomWorldCampaign,
  deleteStandaloneCampaign,
  deleteStandaloneEntry,
  drawMidGameTraitChoicesInApp,
  enterDungeonInApp,
  executeBoardGameModuleActionInApp,
  exploreCurrentLocationInApp,
  generateConservativeAutopilotActionInApp,
  getActorTraitEffectsInApp,
  getCharacterLifeBadge,
  getCharacterShopEligibility,
  getDefaultPresetId,
  getPendingTraitDraftInApp,
  getSceneSnapshotCount,
  getStandaloneCampaign,
  getTotalTraitsCount,
  getWorldMapOverviewInApp,
  grantCardRefreshChargeOnDraw,
  hubExchangeReviveCharacter,
  hydrateCampaignState,
  importStandaloneCampaignJson,
  interactWithNpcInApp,
  inviteCompanionToDungeonInApp,
  launchPresetCampaign,
  listBoardGameModulesInApp,
  listBuiltInPresets,
  listNpcsInApp,
  listShopOwners,
  listStandaloneCampaigns,
  maskStateForPlayer,
  mirrorRemoteStateToLocalStandby,
  performLocationActionInApp,
  performPlayerManualRoll,
  recordAwayDigestEntryInApp,
  recordPlayerChoice,
  refreshCharacterPersonalShop,
  renameStandaloneCampaign,
  rerollTraitDraftInApp,
  resetRunKeepEndings,
  resolvePokerDuelCheckInApp,
  restAtHomeInApp,
  returnToBaseInApp,
  rollCharacterTraits,
  rollOpeningTraitsInApp,
  rollbackStandaloneScene,
  saveStandaloneCampaign,
  searchCharacterTraits,
  setActiveStandaloneCampaign,
  setActorAutopilotInApp,
  setDirectorPinInApp,
  simulateOffscreenCompanionsInApp,
  toggleBoardGameModuleInApp,
  travelToLocationInApp,
  travelToRealmInApp,
  updatePerceivedSheetInApp,
  useWerewolfSkillInApp,
  verifyCompanionSheetInApp,
  verifyDirectorPinInApp,
} from './standalone-engine.js';
import {
  PROVIDER_PRESETS,
  exportUnifiedConfigObject,
  fetchGatewayModels,
  getAllAvailableProviders,
  importCordisPatchYamlToConfig,
  importUnifiedConfigText,
  loadLlmConfig,
  openDeepSeekPlatformConsole,
  queryDeepSeekBalance,
  resolveEffectiveModelAndThinking,
  runAutonomousGmTurn,
  saveLlmConfig,
} from './ai-gm-runner.js';
import {
  createMultiplayerClient,
  formatMultiplayerBatchPrompt,
  isNetworkUnreachableError,
} from './mp-client.js';

const CHAT_STORAGE_PREFIX = 'chat_history_';
const APPEARANCE_STORAGE_KEY = 'ui_appearance_v21';

/* -------------------------------------------------------------------------- */
/* Option-First Co-Creation Inspiration Pools (#54)                           */
/* -------------------------------------------------------------------------- */

const FORGE_WORLD_HOOK_POOL = [
  { title: '深海蒸汽潜艇：第七海沟遗民', genre: '深海悬疑 · 蒸汽潜航', concept: '地面沉没百年后，你们驾驶老旧的七号蒸汽潜艇潜入万米海沟打捞旧文明信标，声呐里却传来失踪旗舰的摩斯敲击声。', law: 'realistic-no-resurrection' },
  { title: '午夜四号便利店：规则怪谈夜班', genre: '规则怪谈 · 都市灵异', concept: '每逢零点起雾，街角便利店便会迎来不属于阳间的顾客；收银台下压着一张被涂改过半截的夜班守则。', law: 'mystic-revival' },
  { title: '浮空炼金学园：星轨失重社', genre: '学院奇幻 · 青春群像', concept: '悬浮在云海之上的炼金学园即将举行百社星轨试炼，你们的废柴社团意外捡到了一枚会说话的古代星核。', law: 'story-armor' },
  { title: '霓虹灵脉局：赛博修仙缉妖录', genre: '赛博修仙 · 都市异能', concept: '巨企用灵石反应堆点亮不夜城，义体剑修与电子符师在霓虹雨巷追查一段失控渡劫的AI剑灵。', law: 'hub-exchange-revive' },
  { title: '绿洲方舟列车：沙海温室守望者', genre: '末世经营 · 公路求生', concept: '永昼沙暴吞没旧大陆，你们守着最后一节搭载生态温室的装甲列车沿废弃铁轨寻找净水绿洲。', law: 'realistic-no-resurrection' },
  { title: '大唐不良司：鬼市灯笼奇案', genre: '古风探案 · 盛唐诡事', concept: '上元灯会前夕，长安地下鬼市流出能买断明日寿数的红纸灯笼，大理寺与江湖暗桩齐聚西市。', law: 'realistic-no-resurrection' },
  { title: '群星流放号：失忆舰桥苏醒', genre: '太空歌剧 · 星舰解谜', concept: '冷冻舱警报将你们从深空航行中提前唤醒，星图显示飞船已偏离航道三千光年，舰桥留着未发出的警告。', law: 'hub-exchange-revive' },
  { title: '云海牧龙岛：退休魔王的烘焙屋', genre: '田园养老 · 治愈经营', concept: '卸下戎装隐居在四季如春的浮空小岛开面包房，来店里赊账的客人却全是微服私访的勇者与幼龙。', law: 'story-armor' },
  { title: '红雾回廊：十二神明赌局', genre: '无限流 · 智斗闯关', concept: '钟声敲响即被拉入风格迥异的箱庭副本，通关评级可在中枢黑市兑换血统神装与复活契约。', law: 'hub-exchange-revive' },
  { title: '穿成必死反派后的好感破局书', genre: '穿书逆袭 · 权谋轻喜', concept: '睁眼成了原著第三章就会领便当的恶役少主，必须靠谋略与真诚扭转三位关键主角的杀意旗标。', law: 'story-armor' },
  { title: '雾都发条侦探社：蒸汽飞艇劫案', genre: '蒸汽朋克 · 推理冒险', concept: '皇家以太飞艇首航夜失窃了帝国差分机核心，齿轮雾都的各方势力把目光投向你们的小侦探社。', law: 'realistic-no-resurrection' },
  { title: '青岚灵茶山：一壶长生岁月', genre: '修仙种田 · 慢热长生', concept: '不争秘境杀伐，只在云雾半山腰种灵茶、养灵宠、招待过往剑仙，于烟火日常里感悟大道。', law: 'mystic-revival' },
];

const FORGE_PROTAG_POOL = [
  { role: '表面散漫实则藏着底牌的破局者', name: '林澈' },
  { role: '能听见旧物残存记忆的鉴宝师', name: '沈清河' },
  { role: '带着半册无字秘卷的年轻社长', name: '顾行舟' },
  { role: '算无遗策但总心软护短的战术参谋', name: '陆沉' },
  { role: '刚退休只想过安稳日子的前任王牌', name: '江牧' },
  { role: '精通机关巧手与黑市议价的游商向导', name: '苏野' },
  { role: '直觉敏锐、擅长在修罗场圆场的交涉专家', name: '许知远' },
  { role: '身负微弱异常共鸣体质的新晋调查员', name: '陈暮' },
  { role: '料理与急救满点的可靠小队主心骨', name: '温叙' },
];

const FORGE_PARTY_VIBE_POOL = [
  '1主角 + 3位性格反差鲜明女主（傲娇护短 / 冷静腹黑 / 元气直球），纯粹合作无背叛，好感自然升温',
  '欢喜冤家轻喜剧群像：队友嘴上互相拆台吐槽、关键时刻默契拉满，偶有微妙吃醋小修罗场',
  '双人宿命搭档 + 沿途结识神秘新同伴：高默契深度羁绊，彼此藏着与主线相连的往事底牌',
  '5～8人迷雾悬疑群像：有人可拉拢入队、有人暗藏第三方阵营使命，需试探甄别真假盟友',
  '纯粹热血战友情群像：无恋爱锁线，专注战术配合、生死托付与高燃群像破局',
  '治愈温馨邻里小队：重日常烟火、夜聊美食与细腻心事，全员免死保护安心慢玩',
];

function getDefaultAppearance() {
  return {
    fontSize: 13,
    fontFamily: 'system-sans', // 'system-sans' | 'maple-mono' | 'classic-serif' | 'sci-terminal'
    density: 'compact', // 'compact' | 'standard' | 'relaxed'
    theme: 'starfield-glass', // 'starfield-glass' | 'pure-minimal' | 'abyss-contrast' | 'parchment-gold' | 'cyber-grid'
    cardAlphaPct: 68,
    enableBlur: true,
  };
}

function loadAppearance() {
  const saved = storageGetJson(APPEARANCE_STORAGE_KEY, null);
  return { ...getDefaultAppearance(), ...(saved || {}) };
}

function saveAppearance(patch = {}) {
  const next = { ...loadAppearance(), ...patch };
  next.fontSize = Math.max(11, Math.min(20, Number(next.fontSize) || 13));
  next.cardAlphaPct = Math.max(30, Math.min(98, Number(next.cardAlphaPct) || 68));
  storageSetJson(APPEARANCE_STORAGE_KEY, next);
  applyAppearanceToDom(next);
  return next;
}

function applyAppearanceToDom(appCfg) {
  const cfg = appCfg || loadAppearance();
  const rootEl = document.documentElement;
  const shellEl = document.getElementById('app-root');
  if (rootEl) {
    rootEl.style.setProperty('--trpg-font-size', `${cfg.fontSize}px`);
    rootEl.style.setProperty('--trpg-card-alpha', (cfg.cardAlphaPct / 100).toFixed(2));
    rootEl.style.setProperty('--trpg-blur', cfg.enableBlur ? '12px' : '0px');
  }
  if (shellEl) {
    shellEl.dataset.font = cfg.fontFamily || 'system-sans';
    shellEl.dataset.density = cfg.density || 'compact';
    shellEl.dataset.theme = cfg.theme || 'starfield-glass';
  }
}

const ui = {
  mobilePane: 'desk', // 'desk' | 'chat'
  deskTab: 'overview', // 'overview' | 'player' | 'party' | 'shop' | 'cards' | 'skills' | 'director' | 'mp'
  modal: null, // null | 'campaigns' | 'llm' | 'appearance' | 'scoreboard'
  campaignModalTab: 'presets', // 'presets' | 'forge' | 'saves'
  presetSearch: '',
  presetDurationFilter: 'all', // 'all' | 'short-sprint' | 'feature-4h' | 'multi-day' | 'endless-chapters'
  presetDurationOverride: '',
  forgeChipSeed: 0,
  selectedHookIdx: 0,
  selectedProtagIdx: 0,
  selectedVibeIdx: 0,
  selectedForgeDuration: 'feature-4h',
  forgeCustomIdea: '',
  forgeCustomName: '',
  activeShopActorId: 'pc',
  latestScoreboard: null,
  lastVerifyResultByActor: {},
  traitsModalActor: 'pc',
  traitsSearchQuery: '',
  rolledTraitsPreview: [],
  lastWerewolfResult: null,
  mapZoneFilter: 'all',
  selectedMapLocationId: '',
  mapInviteApproach: 'affinity',
  mapInviteGoldOffer: 20,
  lastMapFeedback: '',
  lastMapPrompt: '',
  renameTargetCampaignId: '',
  viewMode: 'player', // 'player' | 'director' (default strictly Play Mode!)
  viewerId: 'pc',
  directorAuthError: '',
  configPasteOpen: false,
  configPasteDraft: '',
  lastNpcFeedback: '',
  lastNpcPrompt: '',
  awayDigestData: null,
  updateInfo: null,
  updateChecking: false,
  updateProgress: null,
  vaultSlots: [],
  vaultLoading: false,
  selectedMultiChoices: new Set(),
  customChoiceDraft: '',
  chatInputDraft: '',
  gmRunning: false,
  cloudGmError: '',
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
  fetchingModels: false,
  yamlImportOpen: false,
  yamlImportDraft: '',
  mpRoomsList: [],
  mpLoading: false,
  toastText: '',
  toastTimer: null,
};

let localState = null;
let chatMessages = [];

const mpClient = createMultiplayerClient({
  getLocalHandshakePayload() {
    return collectLocalCampaignsForHandshake();
  },
  onSyncHandshakeCompleted(res, activeRes, snap) {
    if (Array.isArray(res?.vaultSlots) && res.vaultSlots.length > 0) {
      ui.vaultSlots = res.vaultSlots;
    }
    if (activeRes && activeRes.state) {
      const hadNoLocal = !localState;
      localState = mirrorRemoteStateToLocalStandby(activeRes.state, {
        campaignId: activeRes.campaignId,
        roomCode: activeRes.roomCode,
        serverUrl: snap.serverUrl,
      });
      loadChatForCurrentCampaign(localState?.campaign?.id || '');
      if (hadNoLocal) {
        ui.deskTab = 'overview';
      }
      if (activeRes.action === 'backed_up_server_and_adopted_client') {
        showToast(
          `✅ 已重连服务端：云端旧档已备份，已用本地最新进度（修订 #${activeRes.revision}）无缝接管至服务端继续运行！`,
          4200,
        );
      } else if (activeRes.action === 'uploaded_new') {
        showToast(`🟢 本地存档已自动上传挂载至云端房间 ${activeRes.roomCode}！`);
      } else {
        showToast(`🟢 已从云端同步最新存档《${localState?.campaign?.title || ''}》（房间 ${activeRes.roomCode} · 修订 #${activeRes.revision ?? localState?.revision ?? 0}）！`, 4000);
      }
    }
    renderApp();
  },
  onOfflineDetached() {
    if (localState) {
      localState = saveStandaloneCampaign(localState, { bumpRevision: false, markOfflineDirty: true });
    }
    ui.gmRunning = false;
    showToast('🟠 服务端连接中断：已无缝切换至手机本地离线续玩模式（重连后自动备份云端并续接）！', 4200);
    renderApp();
  },
  onStatusChange(_snap, reason) {
    if (reason !== 'poll') renderApp();
  },
  onRemoteGmStatus(room) {
    const running = Boolean(room?.gmRunning || room?.gmStatus === 'running');
    ui.gmRunning = running;
    if (room?.gmStatus === 'error' || room?.lastGmError) {
      ui.gmRunning = false;
      ui.cloudGmError = String(room.lastGmError || '云端 AI 推演遇到错误，请重试');
      showToast(`❌ 云端 AI 报错：${ui.cloudGmError.slice(0, 60)}`, 4500);
    } else if (running) {
      ui.cloudGmError = '';
      if (!ui.streamingText) ui.streamingText = '⏳ 云端 AI 主持人正在推演下一回合…';
    }
    renderApp();
  },
  onRemoteStateUpdated(newState, room) {
    const prevRev = localState?.revision;
    const prevSceneCtx = localState?.scene?.context || '';
    hydrateCampaignState(newState);
    localState = mirrorRemoteStateToLocalStandby(newState, {
      campaignId: newState?.campaign?.id,
      roomCode: room?.roomCode || mpClient.getSnapshot().activeRoom?.roomCode,
      serverUrl: mpClient.getSnapshot().serverUrl,
    });
    if (newState?.revision !== prevRev) {
      ui.gmRunning = false;
      ui.streamingText = '';
      ui.cloudGmError = '';
      if (newState?.scene?.context && newState.scene.context !== prevSceneCtx) {
        appendChatMessage({
          role: 'assistant',
          content: `【${newState.scene.title || '下一回合'}】\n${newState.scene.context}`,
        });
      }
      showToast(`✅ 云端 AI 已推演至下一回合（修订 #${newState.revision}）！`, 3400);
    }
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

function applyImportedConfigText(rawText, filename = 'config.json') {
  const res = importUnifiedConfigText(rawText, filename);
  if (res.server && (res.server.activeUrl || res.server.lanUrl || res.server.publicUrl)) {
    mpClient.saveImportedServerUrls(res.server);
  }
  const keyTag = res.hasApiKey ? '含密钥' : '未含密钥';
  const srvTag = res.server?.activeUrl ? ' · 联机地址已就绪' : '';
  showToast(
    `✅ 已导入配置（${res.selectedProvider} / ${res.selectedModel} · ${keyTag}${srvTag}）！`,
    4200,
  );
  renderApp();
  return res;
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
      try {
        await mpClient.pushAuthoritativeState(mutatedState, source);
        localState = mirrorRemoteStateToLocalStandby(mutatedState, {
          campaignId: mutatedState?.campaign?.id,
          roomCode: mpSnap.activeRoom?.roomCode,
          serverUrl: mpSnap.serverUrl,
        });
        return;
      } catch (err) {
        if (!isNetworkUnreachableError(err)) throw err;
        // Network dropped mid-push -> fall through to offline-dirty local save!
      }
    } else {
      return;
    }
  }
  const isOfflineDetached = mpClient.getSnapshot().hybridMode === 'offline-detached';
  localState = saveStandaloneCampaign(mutatedState, {
    markOfflineDirty: isOfflineDetached ? true : undefined,
  });
}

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
        // Advance shop cooldown counters on scene updates
        if (meta.toolName === 'trpg_update' && meta.args?.action === 'scene') {
          for (const cShop of Object.values(updatedState.characterShops || {})) {
            cShop.turnsSinceRefresh = (Number(cShop.turnsSinceRefresh) || 0) + 1;
          }
        }
        await persistActiveStateMutation(updatedState, `gm-${meta.toolName}`);
      },
    });

    appendChatMessage({
      role: 'assistant',
      content: result.assistantText,
      tools: ui.streamingTools.slice(),
    });
    if (options.pushToMpRoom && mpClient.getSnapshot().inRoom) {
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
      el.textContent =
        ui.streamingText ||
        (ui.streamingReasoning
          ? `💭 思考中：${ui.streamingReasoning.slice(-160)}`
          : '⚡ AI 主持人正在组织剧场分镜与工具调用…');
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
  const shortModel = (eff.effectiveModel || 'v4.1-flash').split('/').pop().slice(0, 14);
  const title = rawState?.campaign?.title || '选择或创建跑团剧本';

  let sub = `${rawState?.campaign?.episode || '本机离线引擎'} · 修订 #${rawState?.revision ?? 0}`;
  let hybridBtnText = '📱 本机';
  let hybridBtnClass = '';
  if (mpSnap.hybridMode === 'cloud-hosted') {
    sub = `🟢 云端托管 ${mpSnap.activeRoom.roomCode} · 修订 #${rawState?.revision ?? 0}`;
    hybridBtnText = `🟢 ${esc(mpSnap.activeRoom.roomCode)}`;
    hybridBtnClass = 'remote-on';
  } else if (mpSnap.hybridMode === 'offline-detached') {
    sub = `🟠 离线续玩中 (重连自动备份续接) · 修订 #${rawState?.revision ?? 0}`;
    hybridBtnText = '🟠 离线·重连';
  }

  return `
    <header class="top-header">
      <div class="top-header-row1">
        <div class="brand-group">
          <div class="brand-logo" title="TRPG Desk v2.3.1">🎲</div>
          <button type="button" class="campaign-picker-btn" data-action="open-campaigns-modal">
            <span class="campaign-picker-title">📚 ${esc(title)} ▾</span>
            <span class="campaign-picker-sub">${esc(sub)}</span>
          </button>
        </div>
        ${rawState ? `<button type="button" class="pill-btn" data-action="open-rename-modal" data-id="${esc(rawState.campaign?.id || '')}" title="重命名当前跑团">✏️</button>` : ''}
      </div>
      <div class="header-actions h-scroll-strip">
        <button type="button" class="pill-btn ${ui.viewMode === 'director' ? 'remote-on' : ''}" data-action="open-director-auth-modal" title="切换游玩模式 / 密码保护导演模式">
          ${ui.viewMode === 'director' ? '🔓 导演模式' : '🎭 游玩模式'}
        </button>
        <button type="button" class="pill-btn accent" data-action="open-llm-modal">
          ⚙ ${esc(shortModel)} · ${llmCfg.disableThinking ? '⚡关' : '🧠开'}
        </button>
        <button type="button" class="pill-btn" data-action="import-config-file" title="一键上传导入配置 (.json/.yml)">
          📥 导入配置
        </button>
        <button type="button" class="pill-btn ${hybridBtnClass}" data-action="${mpSnap.hybridMode === 'offline-detached' ? 'mp-reconnect-now' : 'jump-mp-tab'}">
          ${hybridBtnText}
        </button>
        <button type="button" class="pill-btn" data-action="open-appearance-modal" title="外观字号与星空通透度">
          🎨 外观
        </button>
        <button type="button" class="pill-btn ${ui.updateInfo?.hasUpdate ? 'remote-on' : ''}" data-action="open-update-modal" title="检查 GitHub Releases 在线更新">
          🔄${ui.updateInfo?.hasUpdate ? ' 发现新版' : ' 更新'}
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
  const assistAllies = (rawState.party || []).filter(
    (m) => m.lifeStatus === 'active' && ((m.relationship?.assistBonus || 0) > 0 || DirectorMod.getCompanionAssistBonus?.(m) > 0),
  );
  const dur = rawState.directorConfig?.duration || { mode: 'feature-4h', currentNode: 1, targetNodes: 3, chapterIndex: 1 };
  const durTag =
    dur.mode === 'short-sprint'
      ? `⚡ 速通关卡 ${dur.currentNode}/${dur.targetNodes}`
      : dur.mode === 'endless-chapters'
        ? `♾ 无限第 ${dur.chapterIndex || 1} 章`
        : DURATION_MODE_META[dur.mode]?.shortLabel || '🎬 黄金剧场';

  const topStrip = `
    <div style="display:flex;flex-direction:column;gap:6px">
      <div class="h-scroll-strip">
        <span class="badge cyan">${esc(durTag)}</span>
        <span class="badge gold">✨ 命运重投 ${fateLeft}/${fateMax}</span>
        ${lastRoll ? `<span class="badge ${lastRoll.success ? 'emerald' : 'rose'}">最近：${esc(lastRoll.label)} = ${esc(lastRoll.total)} (${esc(lastRoll.outcomeLabel || (lastRoll.success ? '成功' : '失败'))})</span>` : ''}
      </div>
      <div class="h-scroll-strip">
        <button type="button" class="btn sm gold" data-action="open-scoreboard">🏆 战绩榜</button>
        <button type="button" class="btn sm primary" data-action="execute-poker-duel" ${ui.gmRunning ? 'disabled' : ''}>🃏 扑克对决检定</button>
        ${!pending ? `<button type="button" class="btn sm" data-action="toggle-adhoc-roll">${ui.adHocRollOpen ? '收起掷骰' : '🎲 自由检定'}</button>` : ''}
      </div>
    </div>
  `;

  if (!pending && !ui.adHocRollOpen && !rawState.lastManualRoll && !rawState.lastPokerDuel) {
    return `<div class="hud-card">${topStrip}</div>`;
  }

  const phaseLabels = {
    pre_action: '行动前先置检定',
    mid_exchange: '交锋中即时对抗',
    post_consequence: '行动后结算检定',
  };

  return `
    <div class="hud-card ${pending ? 'glow-gold' : 'glow-cyan'}">
      <div style="margin-bottom:7px">${topStrip}</div>
      ${pending ? `
        <div class="section-title">
          <span>🎲 待亲手检定：${esc(pending.label)}</span>
          <div class="tag-row">
            ${pending.checkPhase ? `<span class="badge purple">${esc(phaseLabels[pending.checkPhase] || pending.checkPhase)}</span>` : ''}
            <span class="badge gold">${pending.checkMethod === 'poker_duel' ? '🃏 扑克比手牌' : `DC ${esc(pending.dc)} · ${esc(String(pending.diceSystem || 'd20').toUpperCase())}`}</span>
          </div>
        </div>
        <div class="tag-row" style="margin-bottom:7px">
          <span class="badge cyan">执行者：${esc(pending.actor)}</span>
          ${pending.skillName ? `<span class="badge emerald">${esc(pending.skillName)} Lv.${pending.skillLevel} (+${pending.skillBonus})</span>` : ''}
          ${pending.equipmentBonus ? `<span class="badge purple">装备 +${pending.equipmentBonus}</span>` : ''}
        </div>
        ${pending.stakesSuccess || pending.stakesFail ? `
          <div style="font-size:0.9em;color:var(--text-muted);margin-bottom:7px">
            ${pending.stakesSuccess ? `<div>✅ 成功预期：${esc(pending.stakesSuccess)}</div>` : ''}
            ${pending.stakesFail ? `<div>⚠️ 失败风险：${esc(pending.stakesFail)}</div>` : ''}
          </div>
        ` : ''}
      ` : ui.adHocRollOpen ? `
        <div class="section-title"><span>🎲 发起自由可视化检定</span></div>
        <div style="display:grid;grid-template-columns:1fr 84px;gap:6px;margin-bottom:7px">
          <input id="adhoc-roll-label" class="input" placeholder="检定名（如：洞察微表情）" value="自由行动检定" />
          <input id="adhoc-roll-dc" class="input" type="number" min="2" max="95" value="${rawState.directorConfig?.rollConfig?.baseDc || 12}" placeholder="DC" />
        </div>
      ` : ''}

      ${(pending || ui.adHocRollOpen) ? `
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:7px;margin-bottom:7px">
          <div>
            <label style="font-size:0.84em;color:var(--text-muted)">🃏 打出能力卡助推</label>
            <select id="roll-ability-select" class="select">
              <option value="">不使用能力卡</option>
              ${abilityHand.map((c) => `<option value="${esc(c.instanceId || c.id)}" ${ui.selectedAbilityCardId === (c.instanceId || c.id) ? 'selected' : ''}>${esc(c.name)} (${esc(c.effectText || `+${c.rollBonus || 0}`)})</option>`).join('')}
            </select>
          </div>
          <div>
            <label style="font-size:0.84em;color:var(--text-muted)">💕 同伴默契援护</label>
            <select id="roll-assist-select" class="select">
              <option value="">单人独立检定</option>
              ${assistAllies.map((a) => {
                const bVal = a.relationship?.assistBonus ?? DirectorMod.getCompanionAssistBonus?.(a) ?? 1;
                return `<option value="${esc(a.id)}" ${ui.selectedAssistActorId === a.id ? 'selected' : ''}>${esc(a.name)} (+${bVal})</option>`;
              }).join('')}
            </select>
          </div>
        </div>
        <div class="dice-stage">
          <div class="dice-cube ${ui.diceRolling ? 'rolling' : ''}">${esc(ui.dicePreviewFace)}</div>
          <button class="btn gold block" style="margin-top:8px;padding:9px" data-action="execute-visual-roll" ${ui.diceRolling ? 'disabled' : ''}>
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
          <div style="font-size:0.9em;color:#cbd5e1;margin-top:6px;text-align:center">
            ${esc(rawState.lastManualRoll.formulaText)}
          </div>
          <div style="display:flex;gap:7px;width:100%;margin-top:8px">
            ${fateLeft > 0 ? `
              <button class="btn" style="flex:1" data-action="reroll-with-fate" ${ui.diceRolling || ui.gmRunning ? 'disabled' : ''}>
                ✨ 命运重投 (${fateLeft})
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

      ${rawState.lastPokerDuel ? `
        <div class="dice-stage" style="margin-top:8px">
          <div style="font-weight:700;color:var(--accent-gold);margin-bottom:4px">🃏 扑克比手牌对决结果</div>
          <div class="roll-outcome-banner ${esc(rawState.lastPokerDuel.outcomeTier || 'success')}">
            【${esc(rawState.lastPokerDuel.outcomeLabel || '对决完成')}】
          </div>
          <div style="font-size:0.88em;color:#cbd5e1;margin-top:6px;text-align:center">
            ${esc(rawState.lastPokerDuel.summaryText || '')}
          </div>
          ${(!mpSnap.inRoom || mpSnap.isHost) && rawState.lastPokerDuel.followupPrompt ? `
            <button class="btn sm primary" style="margin-top:7px" data-action="send-poker-duel-to-gm" ${ui.gmRunning ? 'disabled' : ''}>
              ⚡ 确认扑克对决结果并推进剧情
            </button>
          ` : ''}
        </div>
      ` : ''}
    </div>
  `;
}

function renderOverviewTab(rawState, maskedState, mpSnap) {
  const sc = maskedState.scene || {};
  const choices = Array.isArray(sc.choices) ? sc.choices : [];
  const partyBeats = Array.isArray(sc.partyBeats) ? sc.partyBeats : [];
  const offscreenNarratives = Array.isArray(sc.offscreenNarratives) ? sc.offscreenNarratives : [];
  const isMulti = sc.selectionMode === 'multiple';
  const boss = maskedState.directorConfig?.boss;
  const triggeredEvent = maskedState.directorConfig?.events?.lastEvent;
  const snapCount = !mpSnap.inRoom ? getSceneSnapshotCount(rawState?.campaign?.id) : 0;
  const mapOverview = getWorldMapOverviewInApp(rawState);

  return `
    ${mpSnap.hybridMode === 'offline-detached' ? `
      <div class="hud-card glow-gold" style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
        <span style="font-size:0.92em;color:#fde68a">🟠 当前处于<b>离线本地续玩模式</b>（所有推进已实时存盘，重连后将自动备份云端旧档并用本机最新进度接管）</span>
        <button class="btn sm gold" data-action="mp-reconnect-now">🔄 立即重连并同步</button>
      </div>
    ` : ''}

    ${mapOverview?.currentLocation ? `
      <div class="hud-card" style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;padding:8px 10px">
        <div class="tag-row">
          <span class="badge cyan">📍 ${esc(mapOverview.currentLocation.name)}</span>
          ${mapOverview.currentRealm ? `<span class="badge purple">🌌 ${esc(mapOverview.currentRealm.name)}</span>` : ''}
          <span class="badge emerald">🗺 迷雾 ${mapOverview.explorationStats?.unlockedCount ?? mapOverview.explorationStats?.unlocked ?? 0}/${mapOverview.explorationStats?.totalCount ?? mapOverview.explorationStats?.total ?? 0} (${mapOverview.explorationStats?.percent || 0}%)</span>
        </div>
        <button class="btn sm primary" data-action="set-tab" data-tab="map">🗺 世界地图看板</button>
      </div>
    ` : ''}

    ${maskedState.squadTopology && maskedState.squadTopology.mode && maskedState.squadTopology.mode !== 'united' ? `
      <div class="hud-card glow-gold">
        <div class="section-title">
          <span>📍 当前分队 / 阵营编组：${maskedState.squadTopology.mode === 'faction-standoff' ? '⚔ 突发阵营对峙' : '🧭 分头行动编组'}</span>
          <span class="badge gold">${(maskedState.squadTopology.groups || []).length} 组</span>
        </div>
        ${maskedState.squadTopology.reason ? `<div style="font-size:0.88em;color:#fde68a;margin-bottom:5px">${esc(maskedState.squadTopology.reason)}</div>` : ''}
        <div class="tag-row">
          ${(maskedState.squadTopology.groups || []).map((g) => `
            <span class="badge ${g.isPlayerGroup ? 'cyan' : (g.alignment === 'hostile' ? 'rose' : 'amber')}">
              ${esc(g.name || g.id)} @ ${esc(g.location || '未知区域')} (${(g.memberIds || []).length}人)
            </span>
          `).join('')}
        </div>
      </div>
    ` : ''}

    ${renderManualDiceRollerCard(rawState, mpSnap)}

    <div class="hud-card">
      <div class="section-title">
        <span>🎬 ${esc(sc.act ? `${sc.act} · ` : '')}${esc(sc.title || '当前场面')}</span>
        <div style="display:flex;align-items:center;gap:5px">
          <button class="btn sm danger" data-action="rollback-scene" title="撤回本幕回退至上一拍" ${ui.gmRunning ? 'disabled' : ''}>
            ⏪ 撤回本幕${snapCount > 0 ? ` (${snapCount})` : ''}
          </button>
          <span class="badge cyan">${esc(sc.state || '进行中')}</span>
        </div>
      </div>
      ${sc.goal ? `<div style="font-size:0.92em;color:var(--accent-gold);margin-bottom:7px">🎯 当前目标：${esc(sc.goal)}</div>` : ''}
      ${triggeredEvent && triggeredEvent.turn === maskedState.directorConfig?.turn ? `
        <div style="padding:7px 9px;border-radius:7px;background:rgba(168,85,247,0.16);border:1px solid rgba(168,85,247,0.42);margin-bottom:8px;font-size:0.94em">
          ⚡ <b>突发事件【${esc(triggeredEvent.categoryLabel)}】《${esc(triggeredEvent.title)}》</b>：${esc(triggeredEvent.hook)}
        </div>
      ` : ''}
      <div class="scene-context-text">${esc(sc.context || sc.summary || '故事等待揭幕…')}</div>

      ${maskedState.clock || (boss && boss.enabled) ? `
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:8px;margin-top:10px">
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
            <div style="display:flex;justify-content:space-between;align-items:center;font-size:0.95em;font-weight:600;color:#f9a8d4">
              <span>${esc(b.name)}</span>
              <span class="badge pink">${esc(b.mood || '在场')}</span>
            </div>
            ${b.action ? `<div style="font-size:0.88em;color:var(--text-muted);margin-top:2px">*${esc(b.action)}*</div>` : ''}
            ${b.line ? `<div style="font-size:0.98em;color:#f8fafc;margin-top:2px">${esc(b.line)}</div>` : ''}
          </div>
        `).join('')}
      </div>
    ` : ''}

    ${offscreenNarratives.length > 0 ? `
      <div class="hud-card glow-cyan">
        <div class="section-title">
          <span>📡 平行视角旁白 · 此时另一边……</span>
          <span class="badge cyan">留守同伴动态</span>
        </div>
        ${offscreenNarratives.map((ov) => `
          <div class="party-beat-card" style="border-left-color:var(--accent-cyan)">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;font-size:0.92em;font-weight:600;color:#67e8f9">
              <span>📍 ${esc(ov.locationName || ov.locationId || '别处')} · ${esc((ov.actorNames || []).join('、') || '留守同伴')}</span>
              ${ov.activityTag ? `<span class="badge cyan">${esc(ov.activityTag)}</span>` : ''}
            </div>
            <div style="font-size:0.95em;color:#e2e8f0;margin-top:3px">${esc(ov.narration || '')}</div>
            ${ov.clueOrImpact ? `<div style="font-size:0.86em;color:#fde68a;margin-top:3px">↳ ${esc(ov.clueOrImpact)}</div>` : ''}
          </div>
        `).join('')}
      </div>
    ` : ''}

    <div class="hud-card">
      <div class="section-title">
        <span>⚔ 你的抉择 ${isMulti ? '（可多选组合）' : '（点选即推演）'}</span>
        ${ui.gmRunning ? '<span class="badge gold">⏳ AI 推演下一回合中…</span>' : ''}
      </div>
      ${ui.gmRunning ? `
        <div class="hud-card glow-gold" style="padding:9px 11px;margin-bottom:8px;font-size:0.92em;color:#fde68a">
          ⏳ ${esc(mpSnap.inRoom ? '云端服务器 AI 主持人正在推演下一回合，通常需 8–20 秒，请稍候…' : '本机 AI 主持人正在推演下一回合…')}
        </div>
      ` : ''}
      ${ui.cloudGmError ? `
        <div class="inline-error-box" style="margin-bottom:8px">
          ⚠️ 云端 AI 推演报错：${esc(ui.cloudGmError)}
        </div>
      ` : ''}
      ${choices.length === 0 ? `
        <div style="font-size:0.94em;color:var(--text-muted);margin-bottom:9px">
          当前场景尚未生成固定选项，可在下方输入你的开场指令或点击召唤 AI 主持人推进！
        </div>
        <button class="btn primary block" style="margin-bottom:9px" data-action="kickoff-opening" ${ui.gmRunning ? 'disabled' : ''}>
          ⚡ 召唤 AI 主持人生成开场 / 下一幕选项
        </button>
      ` : choices.map((ch, idx) => {
        const selected = ui.selectedMultiChoices.has(idx);
        const hint = sc.choiceContexts?.[idx] || '';
        return `
          <button class="choice-btn ${selected ? 'selected' : ''}" data-action="click-choice" data-idx="${idx}" ${ui.gmRunning ? 'disabled' : ''}>
            <div style="font-weight:600">${idx + 1}. ${esc(ch)}</div>
            ${hint ? `<span class="choice-hint">↳ ${esc(hint)}</span>` : ''}
          </button>
        `;
      }).join('')}

      <div style="margin-top:7px;display:flex;gap:6px">
        <input id="overview-custom-input" class="input" placeholder="或者直接输入你的自定义行动 / 对同伴说的话…" value="${esc(ui.customChoiceDraft)}" />
        <button class="btn primary" data-action="submit-custom-or-multi" ${ui.gmRunning ? 'disabled' : ''}>
          发送
        </button>
      </div>
    </div>
  `;
}

function renderMapTab(rawState) {
  const ov = getWorldMapOverviewInApp(rawState);
  const rawStats = ov.explorationStats || {};
  const stats = {
    unlocked: rawStats.unlockedCount ?? rawStats.unlocked ?? 0,
    total: rawStats.totalCount ?? rawStats.total ?? 0,
    percent: rawStats.percent ?? 0,
  };
  const unlocked = Array.isArray(ov.unlockedLocations) ? ov.unlockedLocations : [];
  const rumored = Array.isArray(ov.rumoredLocations) ? ov.rumoredLocations : [];
  const realms = Array.isArray(ov.realms) ? ov.realms : [];
  const exp = ov.activeExpedition;
  const zoneLabels = {
    home: '🏠 居住地',
    daily: '☕ 日常场所',
    hub: '🏛 枢纽/坊市',
    dungeon: '⚔ 副本禁区',
    secret: '🔮 隐秘区域',
  };

  const selectedId = ui.selectedMapLocationId || ov.currentLocationId || unlocked[0]?.id || '';
  const selectedLoc = unlocked.find((l) => l.id === selectedId) || ov.currentLocation || unlocked[0] || null;
  const allKnownById = new Map([...unlocked, ...rumored].map((l) => [l.id, l]));

  const actorsAt = (locId) => (ov.actorWhereabouts || []).filter((w) => w.locationId === locId);
  const filteredCards = ui.mapZoneFilter === 'rumored'
    ? rumored
    : unlocked.filter((l) => ui.mapZoneFilter === 'all' || l.zoneType === ui.mapZoneFilter);

  const dungeonTargetId =
    (selectedLoc && (selectedLoc.zoneType === 'dungeon' || selectedLoc.dangerStars > 0) ? selectedLoc.id : '') ||
    unlocked.find((l) => l.zoneType === 'dungeon')?.id ||
    selectedLoc?.id ||
    '';
  const dungeonTargetLoc = allKnownById.get(dungeonTargetId) || selectedLoc;
  const allies = (rawState.party || []).filter((m) => m && m.lifeStatus !== 'dead' && m.lifeStatus !== 'turned_hostile');

  return `
    <div class="hud-card glow-cyan">
      <div class="section-title">
        <span>🗺 已解锁世界地图看板（${ov.mapTopology === 'multi-realm' ? '🌌 多位面穿梭' : '🌫 非线性迷雾大世界'}）</span>
        <span class="badge emerald">已解锁 ${stats.unlocked}/${stats.total} · ${stats.percent}%</span>
      </div>
      <div class="stat-bar-wrap" style="margin-bottom:8px">
        <div class="stat-bar-head">
          <span>📍 当前位于：<b>${esc(ov.currentLocation?.name || '未知')}</b></span>
          <span>🌫 传闻 ${rumored.length} · ⬛ 深层未知 ${ov.hiddenCount || 0}</span>
        </div>
        <div class="stat-bar-track"><div class="stat-bar-fill" style="width:${Math.min(100, stats.percent || 0)}%"></div></div>
      </div>

      ${ov.mapTopology === 'multi-realm' && realms.length > 0 ? `
        <div style="margin-bottom:8px">
          <div style="font-size:0.86em;color:var(--text-muted);margin-bottom:4px">🌌 位面/副本世界切换器：</div>
          <div class="tag-row">
            ${realms.map((rm) => `
              <button class="btn sm ${ov.currentRealm?.id === rm.id ? 'gold' : (rm.unlocked ? 'primary' : '')}" data-action="map-realm-jump" data-realm="${esc(rm.id)}">
                ${rm.unlocked ? '🌌' : '🔒'} ${esc(rm.name)} ${rm.badge ? `(${esc(rm.badge)})` : ''}
              </button>
            `).join('')}
          </div>
        </div>
      ` : ''}

      <div class="h-scroll-strip" style="margin-bottom:8px">
        <button type="button" class="btn sm primary" data-action="map-explore" data-loc="${esc(ov.currentLocationId || '')}">🧭 实地探索驱散迷雾</button>
        <button type="button" class="btn sm emerald" data-action="map-rest-home">🏠 回家休整回血</button>
        ${exp && exp.status === 'in_dungeon'
          ? `<button type="button" class="btn sm gold" data-action="map-return-base">🏕 结束远征返回据点</button>`
          : (dungeonTargetLoc ? `<button type="button" class="btn sm gold" data-action="map-enter-dungeon" data-loc="${esc(dungeonTargetLoc.id)}">⚔ 率队踏入「${esc(dungeonTargetLoc.name)}」</button>` : '')}
      </div>

      ${exp ? `
        <div style="padding:7px 9px;border-radius:7px;background:rgba(245,158,11,0.12);border:1px solid rgba(245,158,11,0.35);font-size:0.88em;margin-bottom:8px">
          <b>⚔ 当前远征编队（${esc(exp.status === 'in_dungeon' ? '副本推进中' : '集结中')}）：</b>
          目标「${esc(exp.destinationName || exp.destinationId)}」(${'★'.repeat(Math.max(1, exp.dangerStars || 1))}) ·
          同队 ${(exp.squadIds || ['pc']).length} 人
        </div>
      ` : ''}

      ${ui.lastMapFeedback ? `
        <div style="padding:7px 9px;border-radius:7px;background:rgba(56,189,248,0.12);border:1px solid rgba(56,189,248,0.35);font-size:0.88em;margin-bottom:8px;display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
          <span>${esc(ui.lastMapFeedback)}</span>
          ${ui.lastMapPrompt ? `<button class="btn sm primary" data-action="map-send-feedback-gm" ${ui.gmRunning ? 'disabled' : ''}>⚡ 发给 AI 主持人演绎</button>` : ''}
        </div>
      ` : ''}

      <div class="h-scroll-strip">
        ${[
          ['all', `全部已解锁 (${unlocked.length})`],
          ['home', '🏠 居住地'],
          ['daily', '☕ 日常场所'],
          ['hub', '🏛 枢纽'],
          ['dungeon', '⚔ 副本禁区'],
          ['rumored', `🌫 迷雾传闻 (${rumored.length})`],
        ].map(([k, lbl]) => `
          <button type="button" class="btn sm ${ui.mapZoneFilter === k ? 'primary' : ''}" data-action="map-filter" data-zone="${k}">${lbl}</button>
        `).join('')}
      </div>
    </div>

    <div class="grid-2" style="margin-bottom:10px">
      ${filteredCards.length === 0
        ? '<div class="hud-card" style="color:var(--text-muted)">此分类下暂无已解锁地点，试试先「🧭 实地探索驱散迷雾」！</div>'
        : filteredCards.map((loc) => {
            const isHere = loc.id === ov.currentLocationId;
            const isSel = selectedLoc && loc.id === selectedLoc.id;
            const present = actorsAt(loc.id);
            const stars = loc.dangerStars > 0 ? '★'.repeat(loc.dangerStars) : '安全';
            if (loc.fogState === 'rumored') {
              return `
                <div class="hud-card" style="padding:10px;border-style:dashed;opacity:0.9">
                  <div class="tag-row" style="margin-bottom:4px">
                    <span class="badge amber">🌫 迷雾传闻</span>
                    <span class="badge purple">${esc(zoneLabels[loc.zoneType] || loc.zoneType)}</span>
                  </div>
                  <div style="font-weight:700">${esc(loc.name)}</div>
                  <div style="font-size:0.86em;color:var(--text-muted);margin:4px 0 8px">${esc(loc.rumorText || loc.rumor || loc.description || '隐约听闻此处藏着未知机缘。')}</div>
                  <button class="btn sm gold block" data-action="map-unlock-rumor" data-loc="${esc(loc.id)}">🔓 实地查证并驱散迷雾</button>
                </div>
              `;
            }
            return `
              <div class="hud-card ${isSel ? 'glow-gold' : (isHere ? 'glow-cyan' : '')}" style="padding:10px;cursor:pointer" data-action="map-select-loc" data-loc="${esc(loc.id)}">
                <div class="tag-row" style="margin-bottom:4px">
                  ${isHere ? '<span class="badge cyan">📍 当前所在</span>' : ''}
                  <span class="badge purple">${esc(zoneLabels[loc.zoneType] || loc.zoneType)}</span>
                  <span class="badge ${loc.dangerStars >= 3 ? 'rose' : (loc.dangerStars > 0 ? 'amber' : 'emerald')}">${esc(stars)}</span>
                </div>
                <div style="font-weight:700;color:#f8fafc">${esc(loc.name)}</div>
                <div style="font-size:0.84em;color:var(--text-muted);margin:3px 0">${esc((loc.description || '').slice(0, 68))}</div>
                <div class="tag-row" style="margin-top:4px">
                  ${loc.travelTimeLabel ? `<span class="badge">${esc(loc.travelTimeLabel)}</span>` : ''}
                  ${present.map((w) => `<span class="badge ${w.actorId === 'pc' ? 'cyan' : 'pink'}">${esc(w.name)}</span>`).join('')}
                </div>
              </div>
            `;
          }).join('')}
    </div>

    ${selectedLoc ? `
      <div class="hud-card glow-gold">
        <div class="section-title">
          <span>📍 地点深度交互操作台：${esc(selectedLoc.name)}</span>
          ${selectedLoc.id !== ov.currentLocationId
            ? `<button class="btn sm primary" data-action="map-travel" data-loc="${esc(selectedLoc.id)}">🚶 立即前往此地</button>`
            : '<span class="badge cyan">你正身处此处</span>'}
        </div>
        <div style="font-size:0.93em;color:#e2e8f0;margin-bottom:6px">${esc(selectedLoc.description || '')}</div>
        ${selectedLoc.atmosphere ? `<div style="font-size:0.86em;color:var(--text-muted);margin-bottom:6px">✨ 氛围：${esc(selectedLoc.atmosphere)}</div>` : ''}

        <div class="tag-row" style="margin-bottom:8px">
          <span style="font-size:0.86em;color:var(--text-muted)">在场人物：</span>
          ${actorsAt(selectedLoc.id).length === 0
            ? '<span class="badge">暂时无人</span>'
            : actorsAt(selectedLoc.id).map((w) => `<span class="badge ${w.actorId === 'pc' ? 'cyan' : 'pink'}">${esc(w.name)}</span>`).join('')}
        </div>

        ${Array.isArray(selectedLoc.actions) && selectedLoc.actions.length > 0 ? `
          <div style="margin-bottom:10px">
            <div style="font-size:0.86em;color:var(--accent-gold);margin-bottom:5px">⚡ 地点专属深度操作：</div>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:6px">
              ${selectedLoc.actions.map((act) => `
                <button class="btn sm" style="text-align:left;padding:7px 9px" data-action="map-loc-action" data-loc="${esc(selectedLoc.id)}" data-act="${esc(act.id)}">
                  <div style="font-weight:600">${esc(act.label)}${act.costGold ? ` (-${act.costGold}💰)` : ''}</div>
                  <div style="font-size:0.82em;color:var(--text-muted)">${esc(act.desc || '')}</div>
                </button>
              `).join('')}
            </div>
          </div>
        ` : ''}

        ${Array.isArray(selectedLoc.connectedIds) && selectedLoc.connectedIds.length > 0 ? `
          <div style="margin-bottom:10px">
            <div style="font-size:0.86em;color:var(--text-muted);margin-bottom:4px">🧭 连通路线：</div>
            <div class="tag-row">
              ${selectedLoc.connectedIds.map((cid) => {
                const nb = allKnownById.get(cid);
                if (!nb) return `<span class="badge">⬛ 未知通道</span>`;
                if (nb.fogState === 'rumored') {
                  return `<button class="btn sm" data-action="map-unlock-rumor" data-loc="${esc(nb.id)}">🌫 查证「${esc(nb.name)}」</button>`;
                }
                return `<button class="btn sm primary" data-action="map-travel" data-loc="${esc(nb.id)}">➡️ 前往「${esc(nb.name)}」</button>`;
              }).join('')}
            </div>
          </div>
        ` : ''}

        ${allies.length > 0 && dungeonTargetLoc ? `
          <div style="padding-top:8px;border-top:1px solid var(--border-subtle)">
            <div class="section-title" style="margin-bottom:6px">
              <span>🤝 邀约同伴同去「${esc(dungeonTargetLoc.name)}」</span>
              <span class="badge gold">DC ${10 + (dungeonTargetLoc.dangerStars || 1) * 2} · 生死相依自动同意</span>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:7px">
              <select id="map-invite-approach" class="select" style="max-width:170px">
                <option value="affinity" ${ui.mapInviteApproach === 'affinity' ? 'selected' : ''}>💕 凭好感邀约</option>
                <option value="trust" ${ui.mapInviteApproach === 'trust' ? 'selected' : ''}>🛡 凭信赖邀约</option>
                <option value="aura" ${ui.mapInviteApproach === 'aura' ? 'selected' : ''}>👑 凭霸气/威望感召</option>
                <option value="reward" ${ui.mapInviteApproach === 'reward' ? 'selected' : ''}>💰 悬赏分红招募</option>
              </select>
              ${ui.mapInviteApproach === 'reward' ? `<input id="map-invite-gold" class="input" type="number" min="0" max="500" value="${ui.mapInviteGoldOffer}" style="width:90px" placeholder="分红金额" />` : ''}
            </div>
            <div class="tag-row">
              ${allies.map((ally) => {
                const inSquad = Boolean(exp?.squadIds?.includes(ally.id));
                return `
                  <button class="btn sm ${inSquad ? 'emerald' : 'gold'}" data-action="map-invite-companion" data-target="${esc(ally.id)}" data-loc="${esc(dungeonTargetLoc.id)}">
                    ${inSquad ? '✅ 已入远征队' : '🤝 邀约'} ${esc(ally.name)}
                  </button>
                `;
              }).join('')}
            </div>
          </div>
        ` : ''}
      </div>
    ` : ''}
  `;
}

function classifyVitalBarClass(st, pct) {
  const lbl = String(st?.label || '');
  if (st?.hp || /气血|生命|HP|血量/i.test(lbl)) {
    if (pct <= 28) return 'hp-low';
    if (pct <= 60) return 'hp-mid';
    return 'hp-healthy';
  }
  if (/剑谱|页数|经验|成长|进度/i.test(lbl)) return 'gold';
  if (/精力|体力|耐力/i.test(lbl)) return 'stamina';
  if (/灵息|灵力|法力|理智|SAN/i.test(lbl)) return 'qi';
  return 'qi';
}

function renderPlayerTab(rawState) {
  const p = rawState.player || { name: '尚未建卡', role: '冒险者', hp: 10, maxHp: 10 };
  const life = getCharacterLifeBadge(p, rawState);
  const fwAttrs = rawState.worldFramework?.attributesSchema || [];
  const attrs = p.attributes || {};
  const baseStats = Array.isArray(p.customStats) && p.customStats.length
    ? p.customStats.slice()
    : [
        { label: '气血 / 生命', value: p.hp ?? 10, max: p.maxHp ?? 10, hp: true },
        ...(p.maxQi ? [{ label: '灵息 / 灵力', value: p.qi ?? 6, max: p.maxQi }] : []),
      ];
  if (Array.isArray(p.pages) && p.pages.length > 0 && !baseStats.some((s) => /剑谱|页数/.test(String(s.label || '')))) {
    const inscribed = p.pages.filter((pg) => pg && pg !== '空白').length;
    baseStats.push({ label: '剑谱页数', value: inscribed, max: p.pages.length || 10 });
  }
  const customStats = baseStats;
  const activeId = rawState.randomizers?.activeIdentity;
  const viewerId = ui.viewerId || p.id || 'pc';
  const pendingDraft = getPendingTraitDraftInApp(rawState, viewerId);
  const partyAllies = (rawState.party || []).filter((m) => m && m.id);
  const effectiveSkills = typeof EconomyMod.getEffectiveSkillCatalog === 'function'
    ? (EconomyMod.getEffectiveSkillCatalog(rawState)?.skills || [])
    : (EconomyMod.SKILL_CATALOG || []);
  const verifySkills = effectiveSkills.filter(
    (s) => s.canVerifySheet || /侦查|洞察|逻辑|推理|灵视|读心|感知|鉴微|审讯|识微/.test(`${s.name || ''} ${s.desc || ''}`),
  );

  return `
    <div class="hud-card glow-cyan">
      <div class="section-title">
        <span>🛡 ${esc(p.name)} · ${esc(p.role || '主角')}</span>
        <span class="badge ${esc(life.color)}">${esc(life.label)}</span>
      </div>
      <div class="tag-row" style="margin-bottom:8px">
        <span class="badge gold">Lv.${rawState.progression?.level || 1} (XP ${rawState.progression?.xp || 0}/${rawState.progression?.nextLevelXp || 100})</span>
        <span class="badge cyan">钱包 ${rawState.economy?.balance || 0} ${esc(rawState.economy?.currencyName || '金币')}</span>
        ${activeId ? `<span class="badge purple">身份卡：${esc(activeId.name)}</span>` : ''}
        <button class="btn sm gold" data-action="open-traits-modal" data-actor="pc">✨ 词条库 (${getTotalTraitsCount()}+)</button>
      </div>
      ${Array.isArray(p.traits) && p.traits.length > 0 ? `
        <div class="tag-row" style="margin-bottom:8px">
          ${p.traits.map((tr) => `<span class="badge ${tr.id === 'life-and-death-bond' ? 'pink' : 'purple'}">✨ ${esc(tr.name || tr.id)}</span>`).join('')}
        </div>
      ` : ''}

      ${customStats.map((st) => {
        const max = Math.max(1, Number(st.max ?? 10) || 10);
        const val = Math.max(0, Number(st.value ?? 0) || 0);
        const pct = val <= 0 ? 0 : Math.min(100, Math.round((val / max) * 100));
        const fillClass = classifyVitalBarClass(st, pct);
        return `
          <div class="stat-bar-wrap">
            <div class="stat-bar-head"><span>${esc(st.label)}</span><span>${val} / ${max}</span></div>
            <div class="stat-bar-track"><div class="stat-bar-fill ${fillClass}" style="width:${pct}%"></div></div>
          </div>
        `;
      }).join('')}

      ${Array.isArray(p.abilities) && p.abilities.length > 0 ? `
        <div style="margin-top:9px;display:grid;gap:6px">
          ${p.abilities.map((ab) => `
            <div style="padding:7px 9px;border-radius:8px;background:rgba(14,116,144,0.14);border:1px solid rgba(56,189,248,0.28)">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;font-weight:600;color:#bae6fd">
                <span>⚡ ${esc(ab.name || '专属能力')}</span>
                ${ab.cost ? `<span class="badge gold">${esc(ab.cost)}</span>` : ''}
              </div>
              <div style="font-size:0.88em;color:#cbd5e1;margin-top:3px">${esc(ab.text || '')}</div>
            </div>
          `).join('')}
        </div>
      ` : ''}

      ${(fwAttrs.length > 0 || Object.keys(attrs).length > 0) ? `
        <div style="margin-top:10px">
          <div style="font-size:0.88em;color:var(--text-muted);margin-bottom:5px">
            🌐 世界观专属属性 ${rawState.progression?.statPoints > 0 ? `<span class="badge gold">可分配属性点: ${rawState.progression.statPoints}</span>` : ''}
          </div>
          <div class="attr-grid">
            ${(fwAttrs.length > 0 ? fwAttrs : Object.keys(attrs).map((k) => ({ key: k, label: k }))).map((a) => `
              <div class="attr-box">
                <div style="font-size:0.86em;color:var(--text-muted)">${esc(a.label)}</div>
                <div class="attr-val">${esc(attrs[a.key] ?? a.defaultVal ?? 10)}</div>
                ${rawState.progression?.statPoints > 0 ? `<button class="btn sm primary" style="margin-top:3px" data-action="alloc-stat" data-key="${esc(a.key)}">+1</button>` : ''}
              </div>
            `).join('')}
          </div>
        </div>
      ` : ''}
    </div>

    <div class="hud-card glow-gold">
      <div class="section-title">
        <span>✨ 词条觉醒抽卡（我的隐藏词条仅自己可见）</span>
        <div style="display:flex;gap:5px">
          <button class="btn sm primary" data-action="draw-midgame-trait">🎲 局中三选一觉醒</button>
          <button class="btn sm" data-action="open-traits-modal" data-actor="pc">📖 词条库</button>
        </div>
      </div>
      ${pendingDraft && Array.isArray(pendingDraft.choices) && pendingDraft.choices.length > 0 ? `
        <div style="font-size:0.88em;color:#fde68a;margin-bottom:7px">
          ⚡ 触发契机：${esc(pendingDraft.reason || '局中词条觉醒')}（剩余重随：${pendingDraft.rerollsLeft ?? 0} 次）
          ${(pendingDraft.rerollsLeft ?? 0) > 0 ? `<button class="btn sm" style="margin-left:6px" data-action="reroll-midgame-trait">🔄 重随三选一</button>` : ''}
        </div>
        <div style="display:grid;gap:6px">
          ${pendingDraft.choices.map((ch) => `
            <div style="padding:8px 10px;border-radius:8px;background:rgba(15,23,42,0.72);border:1px solid rgba(251,191,36,0.42);display:flex;justify-content:space-between;align-items:center;gap:8px">
              <div>
                <div style="font-weight:700;color:#fef08a">✨ ${esc(ch.name || ch.id)} <span class="badge purple">${esc(ch.rarity || ch.category || '觉醒')}</span></div>
                <div style="font-size:0.86em;color:#cbd5e1;margin-top:2px">${esc(ch.desc || ch.effectText || '')}</div>
              </div>
              <button class="btn sm gold" data-action="claim-midgame-trait" data-id="${esc(ch.id)}">觉醒此词条</button>
            </div>
          `).join('')}
        </div>
      ` : `
        <div style="font-size:0.88em;color:var(--text-muted)">
          升级、副本通关或重大里程碑可触发「三选一词条觉醒抽卡」，也可随时点击上方按钮体验一轮局中觉醒。
        </div>
      `}
    </div>

    ${partyAllies.length > 0 ? `
      <div class="hud-card glow-cyan">
        <div class="section-title">
          <span>🔍 技能验真 / 测谎查物（用我的技能检验他人认知档案）</span>
          <span class="badge cyan">我的主动查验</span>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:6px">
          <select id="pc-verify-target" class="select">
            ${partyAllies.map((a) => `<option value="${esc(a.id)}">目标：${esc(a.name)}</option>`).join('')}
          </select>
          <select id="pc-verify-aspect" class="select">
            <option value="items">查验随身道具 (测是否藏私)</option>
            <option value="stats">查验真实属性战力</option>
            <option value="allegiance">洞察真实立场动机</option>
          </select>
        </div>
        <div style="display:grid;grid-template-columns:1fr auto;gap:6px">
          <select id="pc-verify-skill" class="select">
            ${verifySkills.length > 0
              ? verifySkills.map((s) => `<option value="${esc(s.id)}">${esc(s.name)} Lv.${rawState.skillTree?.[s.id]?.level || 0}</option>`).join('')
              : '<option value="perception">侦查感知</option>'}
          </select>
          <button class="btn sm gold" data-action="verify-sheet-from-pc">🔍 发动技能验真</button>
        </div>
        ${Object.entries(ui.lastVerifyResultByActor || {}).slice(-2).map(([aid, vr]) => `
          <div style="margin-top:7px;padding:7px 9px;border-radius:7px;background:rgba(15,23,42,0.75);border:1px solid ${vr.verdict === 'deception_exposed' ? 'var(--accent-rose)' : 'var(--accent-emerald)'};font-size:0.88em">
            <div>${esc(vr.message || '')}</div>
            ${vr.promptForGm ? `<button class="btn sm danger" style="margin-top:5px" data-action="confront-verify" data-actor="${esc(aid)}">💬 当面对质并推进剧情</button>` : ''}
          </div>
        `).join('')}
      </div>
    ` : ''}

    <div class="hud-card">
      <div class="section-title"><span>🔎 线索簿 (${rawState.clues?.length || 0})</span></div>
      ${(rawState.clues || []).length === 0
        ? '<div style="font-size:0.92em;color:var(--text-muted)">暂未发现关键线索。</div>'
        : rawState.clues.map((c) => `
          <div style="padding:7px 0;border-bottom:1px solid rgba(148,163,184,0.12);display:flex;justify-content:space-between;align-items:flex-start;gap:8px">
            <div>
              <div style="font-weight:600;color:var(--accent-cyan)">📌 ${esc(c.title)} <span class="badge">${esc(c.status || '线索')}</span></div>
              <div style="font-size:0.92em;color:#cbd5e1;margin-top:2px">${esc(c.detail)}</div>
            </div>
            <button class="btn sm danger" data-action="del-entry" data-kind="clue" data-id="${esc(c.id || '')}" data-title="${esc(c.title || '')}">🗑</button>
          </div>
        `).join('')}
    </div>

    <div class="hud-card">
      <div class="section-title"><span>🧭 选择记录 (${rawState.choiceHistory?.length || 0})</span></div>
      ${(rawState.choiceHistory || []).length === 0
        ? '<div style="font-size:0.92em;color:var(--text-muted)">暂无点选记录。</div>'
        : (rawState.choiceHistory || []).slice(-8).reverse().map((ch) => `
          <div style="padding:6px 0;border-bottom:1px solid rgba(148,163,184,0.1);font-size:0.92em;display:flex;justify-content:space-between;align-items:flex-start;gap:8px">
            <div>
              <span class="badge cyan">#${ch.seq}</span> <b>${esc(ch.sceneTitle || ch.act || '')}</b>
              <div style="color:#cbd5e1;margin-top:2px">${esc(ch.text)}</div>
            </div>
            <button class="btn sm danger" data-action="del-entry" data-kind="choice" data-id="${esc(ch.id || '')}" data-seq="${esc(ch.seq)}">🗑</button>
          </div>
        `).join('')}
    </div>

    <div class="hud-card">
      <div class="section-title"><span>📜 最近战报记录 (${rawState.log?.length || 0})</span></div>
      ${(rawState.log || []).slice(-10).reverse().map((l) => `
        <div style="padding:6px 0;border-bottom:1px solid rgba(148,163,184,0.1);font-size:0.92em;display:flex;justify-content:space-between;align-items:flex-start;gap:8px">
          <div>
            <span class="badge">#${l.seq} ${esc(l.kind)}</span> <b>${esc(l.title || '')}</b>
            <div style="color:#cbd5e1;margin-top:2px">${esc(l.text)}</div>
          </div>
          <button class="btn sm danger" data-action="del-entry" data-kind="log" data-seq="${esc(l.seq)}">🗑</button>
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
  const effectiveSkills = typeof EconomyMod.getEffectiveSkillCatalog === 'function'
    ? (EconomyMod.getEffectiveSkillCatalog(rawState)?.skills || [])
    : (EconomyMod.SKILL_CATALOG || []);
  const verifySkills = effectiveSkills.filter(
    (s) => s.canVerifySheet || /侦查|洞察|逻辑|推理|灵视|读心|感知|鉴微|审讯|识微/.test(`${s.name || ''} ${s.desc || ''}`),
  );
  const topo = maskedState.squadTopology;
  const bgMods = rawState.directorConfig?.boardGameModules || {};
  const werewolfEnabled = Boolean(bgMods.werewolfExile?.enabled);
  const activeBgMods = listBoardGameModulesInApp().filter((m) => bgMods[m.id]?.enabled);

  return `
    <div class="hud-card">
      <div class="tag-row" style="margin-bottom:${werewolfEnabled || activeBgMods.length ? '7px' : '0'}">
        <span class="badge cyan">队伍生态：${ecology === 'pure-coop' ? '纯粹合作探求' : (ecology === 'fog-recruitment' ? '迷雾甄别与整合拉拢' : '多阵营潜伏对抗')}</span>
        <span class="badge purple">生死法则：${esc(law.label)}</span>
        ${topo && topo.mode !== 'united' ? `<span class="badge gold">📍 ${topo.mode === 'faction-standoff' ? '阵营对峙中' : '异地分队中'}</span>` : ''}
      </div>
      ${werewolfEnabled ? `
        <div style="display:flex;gap:6px;flex-wrap:wrap">
          <button class="btn sm primary" data-action="assign-werewolf-roles">🐺 分配狼人杀心理博弈身份</button>
          <button class="btn sm danger" data-action="cast-social-vote">🗳 发起放逐公投</button>
        </div>
      ` : ''}
      ${activeBgMods.length > 0 ? `
        <div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:6px">
          ${activeBgMods.map((mod) => `
            <button class="btn sm gold" data-action="run-bg-module" data-mod="${esc(mod.id)}">🧩 触发 ${esc(mod.shortLabel || mod.label || mod.id)}</button>
          `).join('')}
        </div>
      ` : ''}
      ${ui.lastWerewolfResult ? `
        <div style="margin-top:7px;padding:7px 9px;border-radius:7px;background:rgba(15,23,42,0.72);border:1px solid var(--border-bright);font-size:0.88em">
          🎲 ${esc(ui.lastWerewolfResult)}
        </div>
      ` : ''}
    </div>

    ${party.length === 0 ? `
      <div class="hud-card" style="color:var(--text-muted)">当前尚无同行人物登场。推进剧情或通过 AI 世界锻造将自动结识鲜活人物！</div>
    ` : party.map((m, idx) => {
      const rawMember = rawState.party?.[idx] || m;
      const isDirector = ui.viewMode === 'director';
      const life = isDirector ? getCharacterLifeBadge(rawMember, rawState) : { label: m.lifeStatusLabel || '在场', color: 'slate' };
      const rel = m.relationship || {};
      const showNumbers = isDirector || (!rel.masked && !rel.numericMasked);
      const attitudeDisplay = m.impressionTag || m.attitudeTag || rel.attitudeTag || '印象：同行者（尚在了解）';
      const assistVal = rel.assistBonus ?? (isDirector && typeof DirectorMod.getCompanionAssistBonus === 'function' ? DirectorMod.getCompanionAssistBonus(rawMember) : 0);
      const visibleTraits = Array.isArray(m.traits) ? m.traits : [];
      const hasLifeDeathBond = visibleTraits.some((t) => (t.id || t) === 'life-and-death-bond');
      const canHubRevive = law.allowHubRevive && (rawMember.lifeStatus === 'dead' || rawMember.lifeStatus === 'incapacitated' || rawMember.lifeStatus === 'mia_exited');

      return `
        <div class="hud-card glow-pink">
          <div class="section-title">
            <span>👤 ${esc(m.name)} · <span style="font-weight:500;color:var(--accent-cyan)">${esc(m.publicRole || m.role || '同行者')}</span></span>
            <div style="display:flex;gap:5px;align-items:center">
              ${isDirector ? `<button class="btn sm" data-action="open-traits-modal" data-actor="${esc(rawMember.id)}">✨ 词条</button>` : ''}
              <span class="badge ${esc(life.color)}">${esc(life.label)}</span>
            </div>
          </div>
          <div class="tag-row" style="margin-bottom:7px">
            ${hasLifeDeathBond ? '<span class="badge pink">💞 生死相依 · 免验真无保留</span>' : ''}
            <span class="badge pink">💕 阶段：${esc(rel.stage || '初识')}</span>
            ${assistVal > 0 ? `<span class="badge emerald">🎲 默契援护 +${assistVal}</span>` : ''}
            <span class="badge">${esc(attitudeDisplay)}</span>
            ${(m.apparentFaction || m.factionLabel) ? `<span class="badge amber">${esc(m.apparentFaction || m.factionLabel)}</span>` : ''}
            ${visibleTraits.filter((t) => (t.id || t) !== 'life-and-death-bond').map((t) => `<span class="badge purple">✨ ${esc(t.name || t.id || t)}</span>`).join('')}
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
            <div style="margin-top:8px">
              <div style="font-size:0.9em;font-weight:600;color:#cbd5e1;margin-bottom:4px">🕵️ 底牌档案与身份线索</div>
              ${m.hiddenSecrets.map((s) => `
                <div style="padding:6px 8px;border-radius:7px;background:rgba(7,16,32,0.65);border:1px solid rgba(148,163,184,0.16);margin-bottom:4px;font-size:0.9em">
                  ${s.revealed
                    ? `<div style="color:var(--accent-gold);font-weight:600">🔓 已揭晓底牌：${esc(s.truth)}</div>`
                    : `<div style="color:var(--text-muted)">${esc(s.maskedLabel || '🔒 未知底牌')}</div><div style="color:#e2e8f0;margin-top:2px">微弱疑点：${esc(s.hint)}</div>`}
                </div>
              `).join('')}
            </div>
          ` : ''}

          ${Array.isArray(rel.memories) && rel.memories.length > 0 ? `
            <div style="margin-top:8px;font-size:0.9em">
              <div style="color:var(--accent-pink);font-weight:600">💭 她记住的瞬间：</div>
              ${rel.memories.slice(-4).map((mem) => `<div style="color:#cbd5e1;margin-top:2px">· ${esc(mem)}</div>`).join('')}
            </div>
          ` : ''}

          ${m.sheetLockState ? `
            <div style="margin-top:8px;padding:7px 9px;border-radius:7px;background:rgba(7,16,32,0.58);border:1px solid rgba(56,189,248,0.22);font-size:0.86em">
              <div style="font-weight:600;color:var(--accent-cyan);margin-bottom:4px">🔐 信赖度分层档案解锁进度</div>
              <div class="tag-row">
                <span class="badge ${m.sheetLockState.statsLocked ? 'slate' : 'emerald'}">${m.sheetLockState.statsLocked ? `🔒 属性数值 (需信赖≥${m.sheetLockState.requiredTrust?.stats ?? 25})` : '🔓 属性已解锁'}</span>
                <span class="badge ${m.sheetLockState.itemsLocked ? 'slate' : 'emerald'}">${m.sheetLockState.itemsLocked ? `🔒 随身物品 (需信赖≥${m.sheetLockState.requiredTrust?.items ?? 45})` : '🔓 随身物品已可见'}</span>
                <span class="badge ${m.sheetLockState.abilitiesLocked ? 'slate' : 'emerald'}">${m.sheetLockState.abilitiesLocked ? `🔒 核心能力 (需信赖≥${m.sheetLockState.requiredTrust?.abilities ?? 65})` : '🔓 能力已解锁'}</span>
              </div>
            </div>
          ` : ''}

          ${Array.isArray(m.items) && m.items.length > 0 ? `
            <div style="margin-top:7px;font-size:0.88em;color:#cbd5e1">
              🎒 <b>${isDirector ? '真实随身物品' : '我所认知的随身物品'}：</b>${esc(m.items.join('、'))}
            </div>
          ` : (!isDirector ? '<div style="margin-top:7px;font-size:0.85em;color:var(--text-muted)">🎒 随身物品与数值：??（可在对话中打听或切到「🛡 我的角色卡」发动技能验真）</div>' : '')}

          ${werewolfEnabled ? `
            <div style="margin-top:9px;padding-top:8px;border-top:1px solid rgba(148,163,184,0.16)">
              <div style="font-size:0.86em;color:var(--accent-gold);font-weight:600;margin-bottom:5px">🐺 狼人杀身份技能对目标施放</div>
              <div style="display:flex;gap:5px;flex-wrap:wrap">
                <button class="btn sm" data-action="cast-werewolf-skill" data-skill="seer_check" data-target="${esc(rawMember.id)}">🔮 预言查验</button>
                <button class="btn sm danger" data-action="cast-werewolf-skill" data-skill="knight_duel" data-target="${esc(rawMember.id)}">⚔ 骑士当众决斗</button>
                <button class="btn sm emerald" data-action="cast-werewolf-skill" data-skill="guard_protect" data-target="${esc(rawMember.id)}">🛡 守卫暗夜守护</button>
              </div>
            </div>
          ` : ''}

          ${canHubRevive ? `
            <button class="btn emerald block" style="margin-top:9px" data-action="hub-revive" data-actor="${esc(rawMember.id)}">
              ✨ 中枢空间兑换修复/召回 (${law.hubReviveCost || 120} ${esc(rawState.economy?.currencyName || '货币')})
            </button>
          ` : ''}
        </div>
      `;
    }).join('')}
  `;
}

function renderNpcsTab(rawState, maskedState) {
  const npcs = Array.isArray(maskedState.npcs) ? maskedState.npcs : [];
  const locsById = new Map((rawState.worldMap?.locations || []).map((l) => [l.id, l.name]));
  const isDirector = ui.viewMode === 'director';

  return `
    <div class="hud-card glow-cyan">
      <div class="section-title">
        <span>🧑‍🤝‍🧑 活态世界 NPC 与支线看板 (${npcs.length})</span>
        <span class="badge emerald">自由交互 · 不强推主线</span>
      </div>
      <div style="font-size:0.88em;color:var(--text-muted)">
        随时与各地 NPC 闲聊、打听情报、以物易物、切磋或承接独立支线任务，绝不强制推进主线剧情！
      </div>
      ${ui.lastNpcFeedback ? `
        <div style="margin-top:8px;padding:7px 9px;border-radius:7px;background:rgba(56,189,248,0.14);border:1px solid rgba(56,189,248,0.38);font-size:0.88em;display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap">
          <span>${esc(ui.lastNpcFeedback)}</span>
          ${ui.lastNpcPrompt ? `<button class="btn sm primary" data-action="npc-send-feedback-gm" ${ui.gmRunning ? 'disabled' : ''}>💬 让 AI 主持人接着演</button>` : ''}
        </div>
      ` : ''}
    </div>

    ${npcs.length === 0 ? `
      <div class="hud-card" style="color:var(--text-muted)">当前剧本暂无已登记的世界 NPC。</div>
    ` : npcs.map((npc) => {
      const locName = locsById.get(npc.locationId) || npc.locationId || '各地游走';
      const fns = Array.isArray(npc.functions) ? npc.functions : ['chat'];
      const barters = Array.isArray(npc.barterOffers) ? npc.barterOffers : [];
      const quests = Array.isArray(npc.sideQuests) ? npc.sideQuests : [];
      return `
        <div class="hud-card">
          <div class="section-title">
            <span>🧑 ${esc(npc.name)} · <span style="font-weight:500;color:var(--accent-gold)">${esc(npc.title || '世界人物')}</span></span>
            <span class="badge cyan">📍 ${esc(locName)}</span>
          </div>
          <div style="font-size:0.9em;color:#cbd5e1;margin-bottom:7px">${esc(npc.bio || '')}</div>

          ${isDirector && npc.trueAttributes ? `
            <div class="tag-row" style="margin-bottom:6px">
              <span class="badge gold">🎬 导演真实属性：${esc(Object.entries(npc.trueAttributes).map(([k, v]) => `${k}:${v}`).join(' · '))}</span>
            </div>
          ` : ''}

          <div style="display:flex;gap:5px;flex-wrap:wrap;margin-bottom:7px">
            <button class="btn sm primary" data-action="npc-interact" data-npc="${esc(npc.id)}" data-kind="chat">💬 闲聊</button>
            ${fns.includes('intel') ? `<button class="btn sm" data-action="npc-interact" data-npc="${esc(npc.id)}" data-kind="intel">🔎 打听情报</button>` : ''}
            ${fns.includes('spar') ? `<button class="btn sm gold" data-action="npc-interact" data-npc="${esc(npc.id)}" data-kind="spar">⚔ 点到为止切磋</button>` : ''}
          </div>

          ${barters.length > 0 ? `
            <div style="margin-top:6px;padding-top:6px;border-top:1px solid rgba(148,163,184,0.14)">
              <div style="font-size:0.84em;color:var(--accent-gold);margin-bottom:4px">🛒 交换 / 以物易物：</div>
              <div style="display:flex;gap:5px;flex-wrap:wrap">
                ${barters.map((bf) => `
                  <button class="btn sm emerald" data-action="npc-barter" data-npc="${esc(npc.id)}" data-offer="${esc(bf.id || '')}">
                    🛒 ${esc(bf.label || '交换')}${bf.costGold ? ` (-${bf.costGold}💰)` : ''}
                  </button>
                `).join('')}
              </div>
            </div>
          ` : ''}

          ${quests.length > 0 ? `
            <div style="margin-top:6px;padding-top:6px;border-top:1px solid rgba(148,163,184,0.14)">
              <div style="font-size:0.84em;color:var(--accent-cyan);margin-bottom:4px">📜 独立支线（不推主线）：</div>
              ${quests.map((q) => `
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;padding:4px 0;font-size:0.88em">
                  <div>
                    <b>${esc(q.title)}</b> <span class="badge ${q.status === 'done' ? 'emerald' : (q.status === 'active' ? 'gold' : 'slate')}">${q.status === 'done' ? '已完成' : (q.status === 'active' ? '进行中' : '可接取')}</span>
                    <div style="font-size:0.88em;color:var(--text-muted)">${esc(q.desc || '')}</div>
                  </div>
                  ${q.status !== 'done' ? `
                    <button class="btn sm primary" data-action="npc-quest" data-npc="${esc(npc.id)}" data-quest="${esc(q.id || '')}" data-complete="${q.status === 'active' ? '1' : '0'}">
                      ${q.status === 'active' ? '✅ 交付支线' : '📜 接取支线'}
                    </button>
                  ` : ''}
                </div>
              `).join('')}
            </div>
          ` : ''}
        </div>
      `;
    }).join('')}
  `;
}

function renderShopTab(rawState, maskedState) {
  const eco = rawState.economy || { balance: 0, currencyName: '金币', currencySymbol: 'G', tokens: 0, tokenName: '徽章' };
  const isDirector = ui.viewMode === 'director';
  const viewerId = ui.viewerId || rawState.player?.id || 'pc';
  const allOwners = listShopOwners(rawState);
  // Strict Play Mode shop isolation: ONLY show viewer's own personal shop!
  const owners = isDirector ? allOwners : allOwners.filter((o) => o.actorId === viewerId || o.isPc);
  if (!owners.some((o) => o.actorId === ui.activeShopActorId)) {
    ui.activeShopActorId = owners[0]?.actorId || viewerId;
  }
  const activeActorId = ui.activeShopActorId;
  const perChar = rawState.directorConfig?.shopRules?.perCharacterShops !== false;
  const sourceShops = isDirector ? rawState.characterShops : (maskedState?.characterShops || { [viewerId]: rawState.characterShops?.[viewerId] });
  const activeCharShop = perChar && sourceShops?.[activeActorId]
    ? sourceShops[activeActorId]
    : rawState.shop;
  const stock = activeCharShop?.stock || rawState.shop?.stock || [];
  const elig = getCharacterShopEligibility(rawState, activeActorId);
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
        <div class="tag-row">
          <span class="badge cyan">📅 第 ${rawState.worldDay || 1} 天</span>
          <span class="badge gold">🏅 ${esc(eco.tokens)} ${esc(eco.tokenName)}</span>
        </div>
      </div>

      ${perChar && owners.length > 0 ? `
        <div style="margin:6px 0 8px">
          <div style="font-size:0.85em;color:var(--text-muted);margin-bottom:4px">切换角色个人专属货架：</div>
          <div style="display:flex;gap:5px;flex-wrap:wrap">
            ${owners.map((o) => `
              <button class="btn sm ${o.actorId === activeActorId ? 'primary' : ''}" data-action="switch-char-shop" data-actor="${esc(o.actorId)}">
                ${o.isPc ? '🧑' : '👤'} ${esc(o.shopLabel)}
              </button>
            `).join('')}
          </div>
        </div>
      ` : ''}

      <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
        ${elig.cardRefreshCharges > 0 ? `
          <button class="btn sm emerald" data-action="shop-refresh" data-trigger="card-charge">
            🃏 得卡共鸣免费刷新 (×${elig.cardRefreshCharges})
          </button>
        ` : ''}
        ${elig.hasVoucherItem || elig.conditionRefreshCharges > 0 ? `
          <button class="btn sm primary" data-action="shop-refresh" data-trigger="voucher-item">
            🎫 使用刷新令/条件补货
          </button>
        ` : ''}
        ${rawState.directorConfig?.shopRules?.allowGoldRefreshAfterCooldown === false ? `
          <span class="badge slate">🔒 已禁金币强刷（限按天数/抽卡共鸣/刷新令补货）</span>
        ` : elig.turnsRemaining > 0 ? `
          <button class="btn sm" disabled>⏳ 距常规补货还需 ${elig.turnsRemaining} 回合</button>
        ` : `
          <button class="btn sm gold" data-action="shop-refresh" data-trigger="cooldown-gold">
            🔄 常规补货 (${activeCharShop?.refreshCost || 15} ${esc(eco.currencySymbol)})
          </button>
        `}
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
              <div style="padding:8px;border-radius:9px;background:rgba(7,16,32,0.62);border:1px solid var(--border-subtle)">
                <div style="display:flex;justify-content:space-between;font-weight:600">
                  <span>${esc(it.name)}</span>
                  <span class="badge gold">${it.price} ${esc(eco.currencySymbol)}</span>
                </div>
                <div style="font-size:0.86em;color:var(--text-muted);margin:3px 0 6px">${esc(it.effectText || '')} ${it.rollBonus ? `(检定+${it.rollBonus})` : ''}</div>
                <button class="btn sm primary block" data-action="shop-buy" data-id="${esc(it.shopId || it.tplId)}" data-actor="${esc(activeActorId)}" ${(it.stock !== undefined && it.stock <= 0) ? 'disabled' : ''}>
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
      ${inv.length === 0 ? '<div style="font-size:0.92em;color:var(--text-muted)">背包空空如也。</div>' : `
        <div class="grid-2">
          ${inv.map((it) => `
            <div style="padding:8px;border-radius:9px;background:rgba(7,16,32,0.62);border:1px solid ${it.equipped ? 'var(--accent-emerald)' : 'var(--border-subtle)'}">
              <div style="display:flex;justify-content:space-between;font-weight:600">
                <span>${esc(it.name)} ×${it.qty}</span>
                ${it.equipped ? '<span class="badge emerald">已穿戴</span>' : ''}
              </div>
              <div style="font-size:0.86em;color:var(--text-muted);margin:3px 0 6px">${esc(it.effectText || '')}</div>
              <div style="display:flex;gap:5px">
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
      <div style="display:flex;gap:6px;flex-wrap:wrap">
        <button class="btn sm primary" data-action="poker-draw" data-count="1">抽 1 张</button>
        <button class="btn sm gold" data-action="poker-draw" data-count="5">五张凑牌</button>
        <button class="btn sm" data-action="poker-shuffle">洗牌重置</button>
      </div>
      <div class="poker-hand-row">
        ${(poker.hand || []).length === 0
          ? '<span style="font-size:0.9em;color:var(--text-muted)">点击上方抽牌抽取命运手牌（点击牌面可单张弃牌）</span>'
          : poker.hand.map((c) => {
              const isRed = c.suit === '♥' || c.suit === '♦' || c.rank === 'Red Joker';
              return `<div class="playing-card ${isRed ? 'red' : ''}" data-action="poker-discard" data-id="${esc(c.id)}">${esc(c.label || `${c.suit || ''}${c.rank || ''}`)}</div>`;
            }).join('')}
      </div>
      ${evalInfo && poker.hand?.length > 0 ? `
        <div style="font-size:0.92em;color:var(--accent-gold)">✨ 牌型解读：<b>${esc(evalInfo.label || evalInfo.rankName || '散牌')}</b> — ${esc(evalInfo.fortune || evalInfo.desc || '')}</div>
      ` : ''}
    </div>

    ${[
      { key: 'identity', title: '🪪 身份觉醒卡组', btn: '抽身份卡 (+商店共鸣)' },
      { key: 'ability', title: '⚡ 战术能力助推卡组', btn: '抽能力卡 (+商店共鸣)' },
      { key: 'item', title: '🔮 奇物遗物卡组', btn: '抽奇物卡 (+商店共鸣)' },
    ].map((d) => {
      const deck = decks[d.key] || { hand: [], drawPile: [] };
      return `
        <div class="hud-card">
          <div class="section-title">
            <span>${d.title} (手牌 ${deck.hand?.length || 0})</span>
            <button class="btn sm primary" data-action="deck-draw" data-deck="${d.key}">${d.btn}</button>
          </div>
          ${(deck.hand || []).length === 0
            ? '<div style="font-size:0.9em;color:var(--text-muted)">暂无手牌，抽卡不仅能获得卡牌，还会解锁角色专属商店 1 次得卡共鸣刷新！</div>'
            : `<div class="grid-2">${deck.hand.map((c) => `
                <div style="padding:8px;border-radius:8px;background:rgba(7,16,32,0.62);border:1px solid var(--border-subtle)">
                  <div style="font-weight:600;color:var(--accent-cyan)">${esc(c.name)}</div>
                  <div style="font-size:0.86em;color:#cbd5e1;margin:3px 0 6px">${esc(c.effectText || c.desc || '')}</div>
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
      <div style="display:flex;gap:7px;flex-wrap:wrap;margin-bottom:7px">
        <button class="btn sm primary" data-action="tool-coin">🪙 抛命运硬币</button>
        <button class="btn sm gold" data-action="tool-stick">🎋 摇签筒求签</button>
        <button class="btn sm danger" data-action="tool-wheel">🎡 转动危机轮盘</button>
      </div>
      <div style="font-size:0.92em;color:#e2e8f0">
        ${rand.lastCoin ? `<div>🪙 硬币：<b>${esc(rand.lastCoin.label || rand.lastCoin.face)}</b> — ${esc(rand.lastCoin.summary || rand.lastCoin.effectText || '')}</div>` : ''}
        ${rand.lastFortuneStick ? `<div>🎋 灵签：<b>${esc(rand.lastFortuneStick.tierLabel || rand.lastFortuneStick.title)}</b> — ${esc(rand.lastFortuneStick.poem || rand.lastFortuneStick.effectText || '')}</div>` : ''}
        ${rand.lastWheel ? `<div>🎡 轮盘：<b>${esc(rand.lastWheel.label || rand.lastWheel.outcome)}</b> — ${esc(rand.lastWheel.outcome || rand.lastWheel.desc || '')}</div>` : ''}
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
  const categories = effective?.categories || EconomyMod.SKILL_CATEGORIES || [];
  const catalog = effective?.skills || EconomyMod.SKILL_CATALOG || [];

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
                <div style="padding:8px;border-radius:9px;background:rgba(7,16,32,0.62);border:1px solid ${lv > 0 ? 'var(--accent-cyan)' : 'var(--border-subtle)'}">
                  <div style="display:flex;justify-content:space-between;align-items:center">
                    <b>${esc(sk.name)}</b>
                    <span class="badge ${lv > 0 ? 'cyan' : 'slate'}">Lv.${lv}/5 (+${lv})</span>
                  </div>
                  <div style="font-size:0.86em;color:var(--text-muted);margin:3px 0 6px">${esc(sk.desc || '')}</div>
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
  const dur = cfg.duration || { mode: 'feature-4h', targetNodes: 3, currentNode: 1, chapterIndex: 1 };
  const sRules = cfg.shopRules || {};

  return `
    <div class="hud-card glow-cyan">
      <div class="section-title">
        <span>⏱ 游玩时长与赛制模式（热切换实时生效）</span>
        <span class="badge gold">${esc(DURATION_MODE_META[dur.mode]?.shortLabel || '黄金剧场')}</span>
      </div>
      <div style="display:grid;grid-template-columns:1fr 96px;gap:7px;margin-bottom:8px">
        <select id="dir-duration-mode" class="select" data-action="dir-change">
          ${Object.values(DURATION_MODE_META).map((m) => `<option value="${esc(m.id)}" ${dur.mode === m.id ? 'selected' : ''}>${esc(m.label)}</option>`).join('')}
        </select>
        <input id="dir-sprint-nodes" class="input" type="number" min="2" max="10" value="${dur.targetNodes || 3}" title="速通目标关卡数" data-action="dir-change" />
      </div>
      <div style="display:flex;gap:7px;flex-wrap:wrap">
        <button class="btn sm emerald" data-action="advance-stage-chapter">
          ⏭ ${dur.mode === 'short-sprint' ? `推进速通节点 (${dur.currentNode}/${dur.targetNodes})` : `完结本章并开启第 ${(dur.chapterIndex || 1) + 1} 章`}
        </button>
        <button class="btn sm gold" data-action="open-scoreboard">🏆 查看 / 结算完赛综合排行榜</button>
      </div>
    </div>

    <div class="hud-card">
      <div class="section-title"><span>🏪 角色专属商店与补货刷新规则 (shopRules)</span></div>
      <div style="display:grid;gap:7px">
        <div style="display:flex;gap:12px;flex-wrap:wrap;font-size:0.92em">
          <label><input id="dir-shop-perchar" type="checkbox" ${sRules.perCharacterShops !== false ? 'checked' : ''} data-action="dir-change" /> 每名角色独立专属商店</label>
          <label><input id="dir-shop-cardgain" type="checkbox" ${sRules.refreshOnCardGain !== false ? 'checked' : ''} data-action="dir-change" /> 🃏 得卡解锁免费共鸣刷新</label>
          <label><input id="dir-shop-allowgold" type="checkbox" ${sRules.allowGoldRefreshAfterCooldown !== false ? 'checked' : ''} data-action="dir-change" /> 允许冷却后金币补货</label>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr auto;gap:7px;align-items:end">
          <div>
            <label style="font-size:0.84em;color:var(--text-muted)">常规补货冷却回合 (${sRules.cooldownTurns ?? 4})</label>
            <input id="dir-shop-cooldown" type="range" min="0" max="15" value="${sRules.cooldownTurns ?? 4}" style="width:100%" data-action="dir-change" />
          </div>
          <div>
            <label style="font-size:0.84em;color:var(--text-muted)">自动换季天数 (${sRules.autoRefreshEveryDays ?? 3}天)</label>
            <input id="dir-shop-days" type="range" min="1" max="15" value="${sRules.autoRefreshEveryDays ?? 3}" style="width:100%" data-action="dir-change" />
          </div>
          <button class="btn sm gold" data-action="dir-force-restock">⚡ 强制全员补货</button>
        </div>
      </div>
    </div>

    <div class="hud-card glow-gold">
      <div class="section-title">
        <span>📜 剧本六大终局图鉴（第 ${bp.playthrough || 1} 周目）</span>
        <span class="badge gold">已收集 ${bp.unlockedEndings?.length || 0}/${bp.endings?.length || 6}</span>
      </div>
      ${(bp.endings || []).map((e) => `
        <div style="padding:6px 0;border-bottom:1px solid rgba(148,163,184,0.12)">
          <div style="display:flex;justify-content:space-between;font-size:0.95em;font-weight:600">
            <span>${e.unlocked ? '🏆' : '🔒'} ${esc(e.title || e.label)}</span>
            <span class="badge ${e.unlocked ? 'gold' : 'cyan'}">收敛度 ${e.convergence}%</span>
          </div>
          <div style="font-size:0.86em;color:var(--text-muted);margin-top:2px">${esc(e.unlocked && e.epilogue ? e.epilogue : e.hint)}</div>
          <div class="stat-bar-track" style="margin-top:3px"><div class="stat-bar-fill ${e.unlocked ? 'gold' : ''}" style="width:${e.convergence}%"></div></div>
        </div>
      `).join('')}
      <button class="btn gold block" style="margin-top:9px" data-action="ngplus-reset">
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
      <div class="section-title"><span>🌐 世界铺开 · 阵营生态 · 生死法则 · 迷雾与检定</span></div>
      <div style="display:grid;gap:8px">
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:7px">
          <select id="dir-reveal-style" class="select" data-action="dir-change">
            ${Object.entries(DirectorMod.REVEAL_STYLES || {}).map(([k, v]) => `<option value="${esc(k)}" ${cfg.worldAndPacing?.revealStyle === k ? 'selected' : ''}>${esc(v.label || k)}</option>`).join('')}
          </select>
          <select id="dir-party-ecology" class="select" data-action="dir-change">
            <option value="pure-coop" ${cfg.partyEcology === 'pure-coop' ? 'selected' : ''}>纯粹合作探求</option>
            <option value="fog-recruitment" ${cfg.partyEcology === 'fog-recruitment' ? 'selected' : ''}>迷雾甄别与拉拢</option>
            <option value="faction-pvp" ${cfg.partyEcology === 'faction-pvp' ? 'selected' : ''}>多阵营潜伏对抗</option>
          </select>
        </div>
        <select id="dir-resurrection-law" class="select" data-action="dir-change">
          ${Object.values(RESURRECTION_LAWS).map((l) => `<option value="${esc(l.id)}" ${cfg.mortalityAndReturn?.resurrectionLaw === l.id ? 'selected' : ''}>${esc(l.label)}</option>`).join('')}
        </select>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:7px">
          <select id="dir-roll-trigger" class="select" data-action="dir-change">
            <option value="manual" ${cfg.rollConfig?.triggerMode === 'manual' ? 'selected' : ''}>玩家亲手掷骰 (推荐)</option>
            <option value="semi-auto" ${cfg.rollConfig?.triggerMode === 'semi-auto' ? 'selected' : ''}>半自动检定</option>
            <option value="auto" ${cfg.rollConfig?.triggerMode === 'auto' ? 'selected' : ''}>AI 全自动掷骰</option>
          </select>
          <select id="dir-dice-sys" class="select" data-action="dir-change">
            ${Object.entries(DirectorMod.DICE_SYSTEMS || {}).map(([k, v]) => `<option value="${esc(k)}" ${cfg.rollConfig?.diceSystem === k ? 'selected' : ''}>${esc(v.label || k)}</option>`).join('')}
          </select>
        </div>
        <div style="display:flex;gap:12px;flex-wrap:wrap;font-size:0.92em">
          <label><input id="dir-fog-secrets" type="checkbox" ${cfg.fogOfWar?.maskHiddenSecrets !== false ? 'checked' : ''} data-action="dir-change" /> 🔒 迷雾遮蔽隐藏底牌</label>
          <label><input id="dir-fog-affinity" type="checkbox" ${cfg.fogOfWar?.maskExactAffinity !== false ? 'checked' : ''} data-action="dir-change" /> 🎭 隐藏精确好感数值</label>
          <label><input id="dir-fog-trustgate" type="checkbox" ${cfg.fogOfWar?.trustGatedSheet !== false ? 'checked' : ''} data-action="dir-change" /> 🔐 信赖度分层解锁档案</label>
          <button class="btn sm gold" data-action="dir-test-event">⚡ 抽取突发事件</button>
        </div>
      </div>
    </div>

    <div class="hud-card glow-cyan">
      <div class="section-title">
        <span>🧩 12 大桌游 / 跑团玩法模块自由热插拔（局中随时可开关）</span>
        <span class="badge cyan">已启用 ${listBoardGameModulesInApp().filter((m) => cfg.boardGameModules?.[m.id]?.enabled).length} 项</span>
      </div>
      <div style="font-size:0.86em;color:var(--text-muted);margin-bottom:7px">
        未开启的模块零界面打扰；狼人杀昼夜放逐仅在 #22 狼人杀专场默认开启，任意剧本均可在局中随时开启或关闭！
      </div>
      <div class="grid-2">
        ${listBoardGameModulesInApp().map((mod) => {
          const isOn = Boolean(cfg.boardGameModules?.[mod.id]?.enabled);
          return `
            <label style="display:flex;align-items:flex-start;gap:7px;padding:7px 8px;border-radius:8px;background:rgba(7,16,32,0.62);border:1px solid ${isOn ? 'var(--accent-cyan)' : 'var(--border-subtle)'};cursor:pointer">
              <input type="checkbox" data-action="toggle-bg-mod" data-mod="${esc(mod.id)}" ${isOn ? 'checked' : ''} style="margin-top:2px" />
              <div>
                <div style="font-weight:600;color:${isOn ? '#f0f9ff' : '#cbd5e1'}">${esc(mod.label || mod.name || mod.id)}</div>
                <div style="font-size:0.82em;color:var(--text-muted)">${esc(mod.desc || mod.summary || '')}</div>
              </div>
            </label>
          `;
        }).join('')}
      </div>
    </div>

    <div class="hud-card glow-pink">
      <div class="section-title"><span>💕 感情线与群像互动 · 👁 大 Boss 设定</span></div>
      <div style="display:grid;gap:8px">
        <select id="dir-romance-mode" class="select" data-action="dir-change">
          <option value="free-organic" ${cfg.romanceAndParty?.romanceMode === 'free-organic' ? 'selected' : ''}>自由多线自然生长（默认推荐）</option>
          <option value="single-lock" ${cfg.romanceAndParty?.romanceMode === 'single-lock' ? 'selected' : ''}>纯爱单线专注收束</option>
          <option value="shuraba-comedy" ${cfg.romanceAndParty?.romanceMode === 'shuraba-comedy' ? 'selected' : ''}>高互动轻喜剧修罗场</option>
          <option value="platonic-only" ${cfg.romanceAndParty?.romanceMode === 'platonic-only' ? 'selected' : ''}>纯热血战友情（无恋爱线）</option>
        </select>
        <div style="display:grid;grid-template-columns:1fr 80px;gap:7px">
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
        <span>🔄 动态前后端云端托管 & 多人联机大厅</span>
        <span class="badge ${mpSnap.hybridMode === 'cloud-hosted' ? 'emerald' : mpSnap.hybridMode === 'offline-detached' ? 'gold' : 'slate'}">
          ${mpSnap.hybridMode === 'cloud-hosted' ? '🟢 云端挂载运行中' : mpSnap.hybridMode === 'offline-detached' ? '🟠 离线本地运行中' : '📱 纯本地独立运行'}
        </span>
      </div>
      <div style="font-size:0.9em;color:var(--text-muted);margin-bottom:8px">
        连接远端服务端后，本机存档将<b>自动上传并交由服务端托管运行</b>；若断网自动无缝切回手机本地续玩，重连后服务端自动先备份云端旧档，再用你手机上的最新进度无缝续接！
      </div>
      <div style="display:grid;gap:7px">
        <input id="mp-server-url" class="input" placeholder="例如 203.0.113.10:19680 或 http://203.0.113.10/trpg-hub" value="${esc(mpSnap.serverUrl)}" />
        <div style="display:grid;grid-template-columns:1fr auto;gap:7px">
          <input id="mp-nickname" class="input" placeholder="你的昵称" value="${esc(mpSnap.nickname)}" />
          <button type="button" class="btn primary" data-action="mp-connect" ${ui.mpLoading ? 'disabled' : ''}>⚡ 连接并自动同步上云</button>
        </div>
        ${(mpSnap.lanUrl || mpSnap.publicUrl) ? `
          <div class="h-scroll-strip">
            ${mpSnap.lanUrl ? `<button type="button" class="btn sm emerald" data-action="mp-use-preset-url" data-url="${esc(mpSnap.lanUrl)}">🏠 局域网直连</button>` : ''}
            ${mpSnap.publicUrl ? `<button type="button" class="btn sm cyan" data-action="mp-use-preset-url" data-url="${esc(mpSnap.publicUrl)}">🌐 公网隧道</button>` : ''}
          </div>
        ` : ''}
        ${mpSnap.hybridMode === 'offline-detached' ? `
          <button class="btn gold block" data-action="mp-reconnect-now">🔄 立即重连服务端（备份云端旧档并上传本地最新进度）</button>
        ` : ''}
        ${mpSnap.serverUrl ? `
          <button class="btn sm" data-action="mp-open-web">🌐 在系统浏览器打开服务端 Web 管理台</button>
        ` : ''}
      </div>
    </div>

    ${(mpSnap.connectedHealth || mpSnap.inRoom) ? `
      <div class="hud-card glow-gold">
        <div class="section-title">
          <span>💾 云端存档库（多槽位 & 平行时空分支）</span>
          <button class="btn sm" data-action="vault-refresh" ${ui.vaultLoading ? 'disabled' : ''}>${ui.vaultLoading ? '拉取中…' : '🔄 刷新存档库'}</button>
        </div>
        <div style="font-size:0.86em;color:var(--text-muted);margin-bottom:7px">
          可随时从云端下载任意历史槽位到手机离线开玩，玩出不同路线后再以「🌿 平行时空分支」上传回服务端，绝不覆盖主时间线！
          ${rawState?.syncMeta?.branchedFromSlotId ? `<br/><span style="color:#fde68a">🌿 当前本地存档分岔自云端槽位：<code>${esc(rawState.syncMeta.branchedFromSlotId)}</code></span>` : ''}
        </div>
        ${rawState ? `
          <div style="display:grid;gap:6px;margin-bottom:8px">
            <input id="vault-label-input" class="input" placeholder="可选备注 / 分支名（例如：失物仓库分支前 / 温见夏独处线）" />
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              <button class="btn sm primary" data-action="vault-upload-snapshot">📸 备份当前进度到云端槽位</button>
              <button class="btn sm emerald" data-action="vault-upload-branch">🌿 上传为新平行时空分支</button>
            </div>
          </div>
        ` : ''}
        ${ui.vaultSlots.length === 0
          ? '<div style="font-size:0.86em;color:var(--text-muted)">点击「🔄 刷新存档库」查看电脑/服务端上传的全部历史存档槽位与平行时空分支。</div>'
          : ui.vaultSlots.slice(0, 20).map((slot) => {
              const kindBadge =
                slot.slotKind === 'parallel-branch'
                  ? '<span class="badge emerald">🌿 平行时空</span>'
                  : slot.slotKind === 'auto-sync'
                    ? '<span class="badge cyan">☁ 自动同步</span>'
                    : '<span class="badge gold">💾 手动存档</span>';
              return `
                <div style="padding:7px 0;border-bottom:1px solid rgba(148,163,184,0.14);display:flex;justify-content:space-between;align-items:flex-start;gap:8px">
                  <div style="min-width:0">
                    <div style="font-weight:600">${kindBadge} ${esc(slot.label || slot.branchName || slot.title || slot.slotId)}</div>
                    <div style="font-size:0.84em;color:var(--text-muted);margin-top:2px">
                      ${esc(slot.title || '')} · ${esc(slot.sceneTitle || slot.episode || '')} · rev #${slot.revision ?? 0} · ${esc(slot.sourceDevice || '')}
                      ${slot.parentSlotId ? ` · 分岔自 ${esc(String(slot.parentSlotId).slice(0, 12))}` : ''}
                    </div>
                  </div>
                  <div style="display:flex;gap:4px;flex-shrink:0">
                    <button class="btn sm primary" data-action="vault-download-slot" data-slot="${esc(slot.slotId)}">⬇️ 下载离线玩</button>
                    <button class="btn sm danger" data-action="vault-delete-slot" data-slot="${esc(slot.slotId)}">🗑</button>
                  </div>
                </div>
              `;
            }).join('')}
      </div>
    ` : ''}

    ${mpSnap.inRoom ? `
      <div class="hud-card glow-gold">
        <div class="section-title">
          <span>🏠 云端房间：${esc(mpSnap.activeRoom.roomCode)}</span>
          <span class="badge ${mpSnap.wsConnected ? 'emerald' : 'cyan'}">${mpSnap.wsConnected ? 'WS 实时同步' : 'HTTP 轮询同步'}</span>
        </div>
        <div class="tag-row" style="margin-bottom:7px">
          <span class="badge gold">${mpSnap.roomInfo?.gmMode === 'server-engine' ? '🖥 服务端巨型引擎托管' : (mpSnap.isHost ? '📱 本手机担任房主 AI GM' : '👥 联机队员')}</span>
          <span class="badge cyan">模式：${mpSnap.roomInfo?.turnMode === 'instant' ? '单人即点即推' : '全员表态结算'}</span>
        </div>

        <div style="font-size:0.92em;margin-bottom:8px">
          <b>在线小队成员 (${mpSnap.roomInfo?.members?.length || 1})：</b>
          ${(mpSnap.roomInfo?.members || []).map((m) => `
            <div style="padding:3px 0;color:#cbd5e1">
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

        <div style="display:flex;gap:7px;flex-wrap:wrap;margin-bottom:8px">
          <span class="badge ${mpSnap.isMultiplayerSession ? 'purple' : 'emerald'}">
            ${mpSnap.isMultiplayerSession ? '👥 多人联机独立会话（不覆盖单人云端存档）' : '🧑 单人云端自动同步模式'}
          </span>
        </div>

        <div style="display:flex;gap:7px;flex-wrap:wrap">
          <button class="btn sm primary" data-action="mp-toggle-autopilot">🤖 开启/关闭离线保守 AI 托管</button>
          <button class="btn sm gold" data-action="mp-show-away-digest">📋 查看离线托管战报简报</button>
          ${mpSnap.isHost ? `
            <button class="btn sm gold" data-action="mp-force-settle">⚡ 立即结算本拍</button>
            <button class="btn sm" data-action="mp-toggle-mode">切换回合模式</button>
            <button class="btn sm danger" data-action="mp-delete-room">🗑 删除此跑团房间</button>
          ` : ''}
          <button class="btn sm danger" data-action="mp-leave">断开切回纯本地</button>
        </div>
      </div>
    ` : mpSnap.connectedHealth ? `
      <div class="hud-card">
        <div class="section-title"><span>🚀 手动新建独立联机房间</span></div>
        <div style="display:grid;gap:7px">
          <button class="btn emerald block" data-action="mp-create-server-room">
            🌐 服务端巨型引擎托管建房（把当前存档交由服务端 AI 主持）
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
        <div style="display:grid;grid-template-columns:1fr 84px auto;gap:6px;margin-bottom:7px">
          <input id="mp-join-code" class="input" placeholder="输入房间号" />
          <input id="mp-join-pin" class="input" placeholder="口令(可选)" />
          <button class="btn sm primary" data-action="mp-join-code-btn">加入</button>
        </div>
        ${ui.mpRoomsList.map((r) => `
          <div style="display:flex;justify-content:space-between;align-items:center;padding:6px 0;border-bottom:1px solid rgba(148,163,184,0.12)">
            <div>
              <b>[${esc(r.roomCode)}] ${esc(r.campaignTitle || '跑团房间')}</b>
              <div style="font-size:0.86em;color:var(--text-muted)">在线 ${r.onlineCount}/${r.memberCount} · ${r.hasPin ? '🔒需口令' : '公开房'}</div>
            </div>
            <button class="btn sm primary" data-action="mp-quick-join" data-code="${esc(r.roomCode)}">加入</button>
          </div>
        `).join('')}
      </div>
    ` : ''}
  `;
}

function renderChatPane() {
  return `
    <section class="pane-chat">
      <div id="chat-scroll-box" class="chat-messages">
        ${chatMessages.length === 0 ? `
          <div class="hud-card" style="margin:auto 0;text-align:center">
            <div style="font-size:1.08em;font-weight:600;color:var(--accent-cyan)">💬 内置自主 AI 跑团主持人已就绪</div>
            <div style="font-size:0.92em;color:var(--text-muted);margin-top:5px">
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
        <input id="chat-free-input" class="input" placeholder="直接对 AI 主持人说话…" value="${esc(ui.chatInputDraft)}" />
        ${ui.gmRunning
          ? '<button class="btn danger" data-action="abort-gm">⏹ 停止</button>'
          : '<button class="btn primary" data-action="send-chat">发送</button>'}
      </div>
    </section>
  `;
}

function renderAppearanceModal() {
  const appCfg = loadAppearance();
  return `
    <div class="modal-backdrop" data-action="backdrop-close">
      <div class="modal-card">
        <div class="modal-header">
          <div style="font-weight:700;font-size:1.08em">🎨 界面字号 · 字体 · 星空极光毛玻璃通透度</div>
          <button class="btn sm" data-action="close-modal">✕ 关闭</button>
        </div>
        <div class="modal-body">
          <div class="hud-card glow-cyan">
            <div class="section-title">
              <span>🔠 基准字号：${appCfg.fontSize}px（默认推荐 13px 高密度）</span>
              <button class="btn sm" data-action="reset-appearance">恢复默认</button>
            </div>
            <input id="app-font-slider" type="range" min="11" max="20" value="${appCfg.fontSize}" style="width:100%" />
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:7px">
              ${[
                { size: 12, label: '紧凑 12px' },
                { size: 13, label: '标准 13px (默认)' },
                { size: 15, label: '适中 15px' },
                { size: 17, label: '大字 17px' },
              ].map((p) => `
                <button class="btn sm ${appCfg.fontSize === p.size ? 'primary' : ''}" data-action="set-font-size" data-size="${p.size}">${p.label}</button>
              `).join('')}
            </div>
          </div>

          <div class="hud-card">
            <div class="section-title"><span>✒️ 字体风格与排版密度</span></div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">
              ${[
                { id: 'system-sans', label: '原生清晰无衬线 (默认推荐)' },
                { id: 'maple-mono', label: 'Maple Mono 等宽风' },
                { id: 'classic-serif', label: '古典宋刻衬线' },
                { id: 'sci-terminal', label: '科幻终端等宽' },
              ].map((f) => `
                <button class="btn sm ${appCfg.fontFamily === f.id ? 'primary' : ''}" data-action="set-font-family" data-font="${f.id}">${f.label}</button>
              `).join('')}
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              ${[
                { id: 'compact', label: '紧凑高密度 (默认)' },
                { id: 'standard', label: '标准均衡' },
                { id: 'relaxed', label: '宽松舒展' },
              ].map((d) => `
                <button class="btn sm ${appCfg.density === d.id ? 'gold' : ''}" data-action="set-density" data-density="${d.id}">${d.label}</button>
              `).join('')}
            </div>
          </div>

          <div class="hud-card">
            <div class="section-title"><span>🌌 背景主题与卡片毛玻璃通透度 (${appCfg.cardAlphaPct}%)</span></div>
            <input id="app-alpha-slider" type="range" min="30" max="98" value="${appCfg.cardAlphaPct}" style="width:100%;margin-bottom:8px" />
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">
              ${[
                { id: 'starfield-glass', label: '透出星空极光毛玻璃 (默认)' },
                { id: 'pure-minimal', label: '纯透极简' },
                { id: 'abyss-contrast', label: '深渊纯黑高对比' },
                { id: 'parchment-gold', label: '古卷暗金羊皮' },
                { id: 'cyber-grid', label: '赛博霓虹网格' },
              ].map((t) => `
                <button class="btn sm ${appCfg.theme === t.id ? 'primary' : ''}" data-action="set-theme" data-theme="${t.id}">${t.label}</button>
              `).join('')}
            </div>
            <label style="font-size:0.92em;cursor:pointer">
              <input id="app-blur-chk" type="checkbox" ${appCfg.enableBlur ? 'checked' : ''} /> 开启卡片背景毛玻璃模糊 (backdrop-filter)
            </label>
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderTraitsModal(rawState) {
  const total = getTotalTraitsCount();
  const searchRes = searchCharacterTraits({ query: ui.traitsSearchQuery, limit: 18 });
  const items = ui.rolledTraitsPreview.length > 0 && !ui.traitsSearchQuery ? ui.rolledTraitsPreview : searchRes.items;
  const targetActorName =
    ui.traitsModalActor === 'pc'
      ? (rawState?.player?.name || '主角')
      : ((rawState?.party || []).find((m) => m.id === ui.traitsModalActor)?.name || ui.traitsModalActor);

  return `
    <div class="modal-backdrop" data-action="backdrop-close">
      <div class="modal-card">
        <div class="modal-header">
          <div style="font-weight:700;font-size:1.08em">✨ 特殊初始词条库 (共 ${total} 条) · 赋予「${esc(targetActorName)}」</div>
          <button class="btn sm" data-action="close-modal">✕ 关闭</button>
        </div>
        <div class="modal-body">
          <div style="display:flex;gap:6px;flex-wrap:wrap">
            <input id="traits-search-input" class="input" style="flex:1" placeholder="搜索 生死相依 / 读心 / 神探 / 赌徒 / 商道…" value="${esc(ui.traitsSearchQuery)}" />
            <button class="btn sm gold" data-action="roll-random-traits">🎲 随机抽取 3 条</button>
            <button class="btn sm primary" data-action="apply-trait-to-actor" data-id="life-and-death-bond">💞 一键赋予【生死相依】</button>
          </div>
          <div class="grid-2">
            ${(items || []).map((t) => `
              <div class="hud-card" style="padding:9px">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:4px">
                  <b>${esc(t.name)}</b>
                  <span class="badge ${t.rarity === 'mythic' || t.rarity === 'legendary' ? 'gold' : 'purple'}">${esc(t.rarity || 'rare')}</span>
                </div>
                <div style="font-size:0.86em;color:var(--text-muted);margin:4px 0 7px">${esc(t.desc || t.summary || '')}</div>
                <button class="btn sm primary block" data-action="apply-trait-to-actor" data-id="${esc(t.id)}">＋ 赋予给 ${esc(targetActorName)}</button>
              </div>
            `).join('')}
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderScoreboardModal(rawState, mpSnap) {
  const board = ui.latestScoreboard || calculateStandaloneScoreboard(rawState, mpSnap.roomInfo?.members || []);
  return `
    <div class="modal-backdrop" data-action="backdrop-close">
      <div class="modal-card">
        <div class="modal-header">
          <div style="font-weight:700;font-size:1.08em">🏆 《${esc(board.campaignTitle || rawState?.campaign?.title || '跑团')}》综合评分排行榜</div>
          <button class="btn sm" data-action="close-modal">✕ 关闭</button>
        </div>
        <div class="modal-body">
          <div style="font-size:0.9em;color:var(--text-muted)">
            评分维度：剩余金币资产 + 生命健康存活率 + 角色等级与技能专精 + 线索/装备/卡牌收集 + 关卡结局加成
          </div>
          ${(board.rankings || []).map((r) => `
            <div class="hud-card ${r.rank === 1 ? 'glow-gold' : r.rank === 2 ? 'glow-cyan' : ''}">
              <div style="display:flex;justify-content:space-between;align-items:center">
                <div style="font-size:1.08em;font-weight:700">
                  ${esc(r.medal)} 第 ${r.rank} 名 · ${esc(r.name)}
                  <span class="badge">${esc(r.playerNickname || '')}</span>
                </div>
                <div class="tag-row">
                  <span class="badge gold">评级 ${esc(r.grade)}</span>
                  <span class="badge cyan">${r.totalScore} 分</span>
                </div>
              </div>
              <div style="font-size:0.86em;color:var(--text-muted);margin-top:5px">
                称号：【${esc(r.titleBadge || '破局先锋')}】｜资产 ${r.breakdown?.goldScore ?? 0} + 存活 ${r.breakdown?.hpScore ?? 0} + 成长 ${r.breakdown?.levelSkillScore ?? 0} + 收集 ${r.breakdown?.lootClueScore ?? 0} + 进度 ${r.breakdown?.stageBonus ?? 0}
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    </div>
  `;
}

function renderLlmModal(llmCfg, mpSnap) {
  const allProviders = getAllAvailableProviders(llmCfg);
  const activePreset = allProviders.find((p) => p.id === llmCfg.providerId) || allProviders[0] || PROVIDER_PRESETS[0];
  const fetched = Array.isArray(llmCfg.fetchedModels) ? llmCfg.fetchedModels : [];
  const mergedModels = [...(activePreset.models || [])];
  for (const fm of fetched) {
    if (fm && fm.id && !mergedModels.some((m) => m.id === fm.id)) {
      mergedModels.push(fm);
    }
  }
  const activeModelMeta = mergedModels.find((m) => m.id === llmCfg.model) || null;
  const isDeepSeek = llmCfg.providerId === 'deepseek' || /api\.deepseek\.com/i.test(llmCfg.baseUrl || '');

  return `
    <div class="modal-backdrop" data-action="backdrop-close">
      <div class="modal-card">
        <div class="modal-header">
          <div style="font-weight:700;font-size:1.08em">⚙ 模型供应商 · DSH 配置导入与极速思考控制</div>
          <button class="btn sm" data-action="close-modal">✕ 关闭</button>
        </div>
        <div class="modal-body">
          <div class="hud-card glow-cyan">
            <div class="section-title"><span>📦 一键上传导入 / 导出完整配置 (dsh-trpg-config-v1)</span></div>
            <div style="font-size:0.86em;color:#cbd5e1;margin-bottom:7px">
              支持直接上传含 Key 的 <code>.json</code> 配置（<code>dsh-trpg-config-v1</code> 或扁平 JSON）及 <code>cordis.patch.yml</code>，一次性导入模型、密钥与联机服务端地址！
            </div>
            <div class="h-scroll-strip">
              <button type="button" class="btn sm primary" data-action="import-config-file">📥 一键上传导入配置文件</button>
              <button type="button" class="btn sm gold" data-action="toggle-config-paste">📋 ${ui.configPasteOpen ? '收起粘贴框' : '粘贴配置 JSON / YAML'}</button>
              <button type="button" class="btn sm emerald" data-action="export-config-file">📤 导出当前配置</button>
            </div>
            ${ui.configPasteOpen ? `
              <div style="margin-top:8px;display:grid;gap:6px">
                <textarea id="config-paste-textarea" class="textarea" placeholder="粘贴 dsh-trpg-config-v1 JSON 或 cordis.patch.yml 内容…">${esc(ui.configPasteDraft)}</textarea>
                <button type="button" class="btn sm primary block" data-action="apply-config-paste">⚡ 解析并一键应用此配置</button>
              </div>
            ` : ''}
          </div>

          <div class="hud-card glow-gold">
            <label style="display:flex;align-items:flex-start;gap:9px;cursor:pointer">
              <input id="llm-disable-thinking" type="checkbox" ${llmCfg.disableThinking ? 'checked' : ''} style="margin-top:3px;transform:scale(1.15)" />
              <div>
                <div style="font-weight:700;color:var(--accent-gold)">⚡ 关闭深度思考（极速跑团模式 · 默认开启）</div>
                <div style="font-size:0.88em;color:#cbd5e1;margin-top:2px">
                  默认置为 <code>off</code> 极速对话并传入 <code>thinking: { type: "disabled" }</code>，点击选项秒出下一拍剧情！
                </div>
              </div>
            </label>
            ${activeModelMeta?.supportsThinking && Array.isArray(activeModelMeta.reasoningEfforts) && activeModelMeta.reasoningEfforts.length > 0 ? `
              <div style="margin-top:8px;padding-top:7px;border-top:1px solid rgba(251,191,36,0.25);display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
                <span style="font-size:0.88em;color:#fde68a">模型思考档位 (<code>reasoningEfforts</code>)：</span>
                <select id="llm-reasoning-effort" class="select" style="width:auto;min-width:165px">
                  ${activeModelMeta.reasoningEfforts.map((eff) => `
                    <option value="${esc(eff)}" ${(llmCfg.disableThinking ? 'off' : (llmCfg.reasoningEffort || 'off')) === eff ? 'selected' : ''}>
                      ${eff === 'off' ? 'off (关闭思考 · 极速推荐)' : `${esc(eff)} (开启思考 · ${esc(eff)})`}
                    </option>
                  `).join('')}
                </select>
              </div>
            ` : ''}
          </div>

          <div class="hud-card">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:6px">
              <span style="font-size:0.88em;font-weight:600;color:var(--accent-cyan)">📂 上方 · DSH 真实配置目录（cordis.patch.yml 导入）</span>
              <button class="btn sm gold" data-action="toggle-yaml-import">
                📋 ${ui.yamlImportOpen ? '收起 YAML 导入框' : '粘贴 DSH cordis.patch.yml 一键导入'}
              </button>
            </div>
            ${ui.yamlImportOpen ? `
              <div style="margin-bottom:8px">
                <div style="font-size:0.86em;color:#cbd5e1;margin-bottom:5px">
                  将 <code>~/.dsh/profiles/desktop/cordis.patch.yml</code> 内容粘贴到下方（支持 <code>[ ... ]</code> 数组包裹与多模型 <code>llm-pi-ai</code>），一键同步模型列表！
                </div>
                <textarea id="llm-yaml-textarea" class="textarea" placeholder="粘贴 cordis.patch.yml 内容…">${esc(ui.yamlImportDraft)}</textarea>
                <button class="btn sm primary block" style="margin-top:6px" data-action="apply-yaml-import">⚡ 解析并导入 DSH 配置目录</button>
              </div>
            ` : ''}
            ${allProviders.some((p) => p.importedFromYaml) ? `
              <div style="display:flex;flex-wrap:wrap;gap:5px">
                ${allProviders.filter((p) => p.importedFromYaml).map((p) => `
                  <button class="btn sm ${llmCfg.providerId === p.id ? 'primary' : ''}" data-action="select-provider" data-provider="${esc(p.id)}">
                    ${llmCfg.providerId === p.id ? '✓ 当前生效 · ' : '★ '}${esc(p.label)}${llmCfg.savedKeysByPreset?.[p.id] ? ' 🔑' : ''}
                  </button>
                `).join('')}
              </div>
            ` : '<div style="font-size:0.84em;color:var(--text-muted)">尚未导入 DSH 配置文件，可点击右上角粘贴导入，或直接使用下方标准供应商预设（切换时各自密钥互不覆盖）。</div>'}
          </div>

          <div class="hud-card">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:6px">
              <span style="font-size:0.88em;font-weight:600;color:var(--accent-gold)">🌐 下方 · 标准模型供应商预设（各供应商密钥独立保存，切换不丢失）</span>
              ${activePreset.importedFromYaml ? '<span class="badge cyan">自定义 OpenAI 兼容网关（上方 DSH 目录生效中）</span>' : ''}
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:5px">
              ${allProviders.filter((p) => !p.importedFromYaml).map((p) => {
                const isSelected = activePreset.importedFromYaml ? p.id === 'custom' : llmCfg.providerId === p.id;
                return `
                  <button class="btn sm ${isSelected ? 'primary' : ''}" data-action="select-provider" data-provider="${esc(p.id)}">
                    ${esc(p.label)}${llmCfg.savedKeysByPreset?.[p.id] ? ' 🔑' : ''}
                  </button>
                `;
              }).join('')}
            </div>
          </div>

          <div style="display:grid;gap:8px">
            <div>
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">
                <label style="font-size:0.88em;color:var(--text-muted)">API 接口地址 (Base URL)</label>
                <button class="btn sm" data-action="fetch-gateway-models" ${ui.fetchingModels ? 'disabled' : ''}>
                  ${ui.fetchingModels ? '拉取中…' : '🔄 从网关拉取 /v1/models 列表'}
                </button>
              </div>
              <input id="llm-base-url" class="input" value="${esc(llmCfg.baseUrl)}" placeholder="https://api.deepseek.com/v1" />
            </div>
            <div>
              <label style="font-size:0.88em;color:var(--text-muted)">API Key 密钥${activePreset.apiKeyEnv ? ` (${esc(activePreset.apiKeyEnv)})` : ''}（仅保存在本机安全沙盒）</label>
              <input id="llm-api-key" class="input" type="password" value="${esc(llmCfg.apiKey)}" placeholder="输入 API Key…" />
            </div>
            <div>
              <label style="font-size:0.88em;color:var(--text-muted)">勾选或输入模型 ID (${mergedModels.length} 个可选)</label>
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">
                <select id="llm-model-select" class="select">
                  ${mergedModels.map((m) => `<option value="${esc(m.id)}" ${llmCfg.model === m.id ? 'selected' : ''}>${esc(m.label || m.id)}</option>`).join('')}
                </select>
                <input id="llm-model-custom" class="input" value="${esc(llmCfg.model)}" placeholder="自定义模型名" />
              </div>
            </div>
          </div>

          ${isDeepSeek ? `
            <div class="hud-card glow-cyan">
              <div class="section-title"><span>🐋 DeepSeek 官方开放平台快捷助手</span></div>
              <div style="display:flex;gap:7px;flex-wrap:wrap">
                <button class="btn sm primary" data-action="open-deepseek-console">
                  🔑 登录 DeepSeek 官方开放平台获取 API Key
                </button>
                <button class="btn sm gold" data-action="check-deepseek-balance" ${ui.balanceLoading ? 'disabled' : ''}>
                  ${ui.balanceLoading ? '查询中…' : '💰 查询 DeepSeek 账号余额'}
                </button>
              </div>
              ${ui.balanceResult ? `
                <div style="margin-top:7px;font-size:0.92em">
                  ${ui.balanceResult.ok
                    ? ui.balanceResult.balances.map((b) => `
                        <div style="color:var(--accent-emerald);font-weight:600">
                          ✅ 可用总余额：${esc(b.totalBalance)} ${esc(b.currency)}
                          <span style="font-weight:400;color:#cbd5e1">（充值 ${esc(b.toppedUpBalance)} + 赠金 ${esc(b.grantedBalance)}）</span>
                        </div>
                      `).join('')
                    : `<div style="color:var(--accent-rose)">⚠️ ${esc(ui.balanceResult.error)}</div>`}
                </div>
              ` : ''}
            </div>
          ` : ''}

          <button class="btn primary block" style="padding:10px" data-action="save-llm-config">
            💾 保存本机模型与极速思考配置
          </button>

          ${mpSnap.connectedHealth ? `
            <button class="btn sm emerald block" data-action="sync-llm-to-server">
              ☁️ 同时将此模型配置同步至已连接的远端巨型服务端
            </button>
          ` : ''}
        </div>
      </div>
    </div>
  `;
}

function getVisibleForgeChips() {
  const seed = ui.forgeChipSeed;
  const pickSlice = (pool, count) => {
    const out = [];
    for (let i = 0; i < count; i += 1) {
      const realIdx = (seed * 3 + i) % pool.length;
      out.push({ item: pool[realIdx], realIdx });
    }
    return out;
  };
  return {
    hooks: pickSlice(FORGE_WORLD_HOOK_POOL, 6),
    protags: pickSlice(FORGE_PROTAG_POOL, 6),
    vibes: FORGE_PARTY_VIBE_POOL.map((item, realIdx) => ({ item, realIdx })),
  };
}

function renderCampaignsModal() {
  const presets = listBuiltInPresets();
  const defaultPresetId = getDefaultPresetId();
  const featuredDefault = presets.find((p) => p.id === defaultPresetId || p.isDefault) || presets[0];
  const saves = listStandaloneCampaigns();
  const q = ui.presetSearch.trim().toLowerCase();

  const filtered = presets.filter((p) => {
    if (ui.presetDurationFilter !== 'all') {
      const pDur = p.durationMode || 'feature-4h';
      if (pDur !== ui.presetDurationFilter) return false;
    }
    if (!q) return true;
    return `${p.genreTag} ${p.title} ${p.subtitle} ${p.durationLabel || ''}`.toLowerCase().includes(q);
  });

  const forgeChips = getVisibleForgeChips();

  return `
    <div class="modal-backdrop" data-action="backdrop-close">
      <div class="modal-card">
        <div class="modal-header">
          <div style="font-weight:700;font-size:1.08em">📚 剧本画廊 (${presets.length}套标准世界) · 点选共创 · 存档管理</div>
          <button class="btn sm" data-action="close-modal">✕ 关闭</button>
        </div>
        <div style="display:flex;gap:6px;padding:7px 12px;border-bottom:1px solid var(--border-subtle);flex-wrap:wrap">
          <button class="btn sm ${ui.campaignModalTab === 'presets' ? 'primary' : ''}" data-action="camp-tab" data-tab="presets">🌟 ${presets.length}套内置标准剧本</button>
          <button class="btn sm ${ui.campaignModalTab === 'forge' ? 'gold' : ''}" data-action="camp-tab" data-tab="forge">＋ 点选共创 AI 新剧本</button>
          <button class="btn sm ${ui.campaignModalTab === 'saves' ? 'primary' : ''}" data-action="camp-tab" data-tab="saves">💾 本机存档与删除 (${saves.length})</button>
        </div>

        <div class="modal-body">
          ${ui.campaignModalTab === 'presets' ? `
            ${featuredDefault && !q && ui.presetDurationFilter === 'all' ? `
              <div class="hud-card glow-gold" style="padding:10px">
                <div class="tag-row" style="margin-bottom:4px">
                  <span class="badge gold">🏆 #1 默认主推精修长篇</span>
                  <span class="badge cyan">${esc(featuredDefault.genreTag || '青春剑道')}</span>
                  <span class="badge emerald">${esc(featuredDefault.durationLabel || '⏱ 3–4h 黄金剧场')}</span>
                </div>
                <div style="font-weight:700;font-size:1.08em;color:#fef08a">${esc(featuredDefault.title)}</div>
                <div style="font-size:0.88em;color:#e2e8f0;margin:3px 0 8px">${esc(featuredDefault.subtitle || featuredDefault.tagline || '')}</div>
                <button class="btn gold block" data-action="launch-preset" data-id="${esc(featuredDefault.id)}">⚔ 默认开启《云津问剑录》（五幕有始有终完整版）</button>
              </div>
            ` : ''}

            <div style="display:flex;gap:5px;flex-wrap:wrap">
              ${[
                { id: 'all', label: `全部 (${presets.length})` },
                { id: 'short-sprint', label: '⚡ 2-3h 速通排行' },
                { id: 'feature-4h', label: '🎬 3-5h 黄金剧场' },
                { id: 'multi-day', label: '🏛 多日长线' },
                { id: 'endless-chapters', label: '♾ 无限章节' },
              ].map((f) => `
                <button class="btn sm ${ui.presetDurationFilter === f.id ? 'primary' : ''}" data-action="filter-preset-dur" data-dur="${f.id}">${f.label}</button>
              `).join('')}
            </div>

            <div style="display:grid;grid-template-columns:1fr 120px 135px;gap:6px">
              <input id="preset-search-input" class="input" placeholder="搜索剧本名或题材…" value="${esc(ui.presetSearch)}" />
              <input id="preset-player-name" class="input" placeholder="主角名(可选)" />
              <select id="preset-dur-override" class="select">
                <option value="">按剧本推荐时长</option>
                ${Object.values(DURATION_MODE_META).map((m) => `<option value="${esc(m.id)}" ${ui.presetDurationOverride === m.id ? 'selected' : ''}>改为 ${esc(m.shortLabel)}</option>`).join('')}
              </select>
            </div>

            <div class="grid-2">
              ${filtered.map((p) => {
                const durLabel = p.durationLabel || DURATION_MODE_META[p.durationMode]?.shortLabel || '⏱ 3-4h 黄金剧场';
                return `
                  <div class="hud-card ${p.id === defaultPresetId ? 'glow-gold' : ''}" style="padding:10px">
                    <div class="tag-row" style="margin-bottom:4px">
                      ${p.id === defaultPresetId ? '<span class="badge gold">默认主推</span>' : ''}
                      <span class="badge cyan">${esc(p.genreTag || p.genre || '标准剧本')}</span>
                      <span class="badge emerald">${esc(durLabel)}</span>
                    </div>
                    <div style="font-weight:700;color:#f8fafc">${esc(p.title)}</div>
                    <div style="font-size:0.86em;color:var(--text-muted);margin:4px 0 8px">${esc(p.subtitle || p.tagline || '')}</div>
                    <button class="btn sm ${p.id === defaultPresetId ? 'gold' : 'primary'} block" data-action="launch-preset" data-id="${esc(p.id)}">⚡ 一键开启此剧本</button>
                  </div>
                `;
              }).join('')}
            </div>
          ` : ui.campaignModalTab === 'forge' ? `
            <div class="hud-card glow-gold">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px">
                <span style="font-weight:700">✨ 零填表点选共创 — 点几下灵感标签即可由 AI 锻造全套世界！</span>
                <button class="btn sm gold" data-action="shuffle-forge-chips">🎲 随机换一批灵感</button>
              </div>

              <div style="display:grid;gap:9px">
                <div>
                  <div style="font-size:0.86em;color:var(--accent-cyan);margin-bottom:4px">1. 点选世界观脑洞引子：</div>
                  <div class="chip-grid">
                    ${forgeChips.hooks.map(({ item, realIdx }) => `
                      <button class="idea-chip ${ui.selectedHookIdx === realIdx ? 'selected' : ''}" data-action="pick-forge-hook" data-idx="${realIdx}">
                        <b>《${esc(item.title)}》</b> · ${esc(item.genre)}
                      </button>
                    `).join('')}
                  </div>
                </div>

                <div>
                  <div style="font-size:0.86em;color:var(--accent-cyan);margin-bottom:4px">2. 点选游玩时长与赛制：</div>
                  <div class="chip-grid">
                    ${Object.values(DURATION_MODE_META).map((m) => `
                      <button class="idea-chip ${ui.selectedForgeDuration === m.id ? 'selected' : ''}" data-action="pick-forge-dur" data-dur="${esc(m.id)}">
                        ${esc(m.label)}
                      </button>
                    `).join('')}
                  </div>
                </div>

                <div>
                  <div style="font-size:0.86em;color:var(--accent-cyan);margin-bottom:4px">3. 点选主角开局人设与天赋：</div>
                  <div class="chip-grid">
                    ${forgeChips.protags.map(({ item, realIdx }) => `
                      <button class="idea-chip ${ui.selectedProtagIdx === realIdx ? 'selected' : ''}" data-action="pick-forge-protag" data-idx="${realIdx}">
                        ${esc(item.name)} · ${esc(item.role)}
                      </button>
                    `).join('')}
                  </div>
                </div>

                <div>
                  <div style="font-size:0.86em;color:var(--accent-cyan);margin-bottom:4px">4. 点选同伴群像与感情氛围：</div>
                  <div class="chip-grid">
                    ${forgeChips.vibes.map(({ item, realIdx }) => `
                      <button class="idea-chip ${ui.selectedVibeIdx === realIdx ? 'selected' : ''}" data-action="pick-forge-vibe" data-idx="${realIdx}">
                        ${esc(item)}
                      </button>
                    `).join('')}
                  </div>
                </div>

                <div style="padding-top:6px;border-top:1px solid var(--border-subtle);display:grid;gap:6px">
                  <input id="forge-custom-name" class="input" placeholder="自定义主角姓名（不填则自动采用所选人设姓名）" value="${esc(ui.forgeCustomName)}" />
                  <textarea id="forge-custom-idea" class="textarea" placeholder="或者直接输入你的奇思妙想 / 额外自定义世界补充（可选，不填也能直接开玩！）">${esc(ui.forgeCustomIdea)}</textarea>
                </div>

                <button class="btn gold block" style="padding:10px" data-action="submit-ai-forge">
                  ⚡ 一键召唤 AI 主持人动态锻造专属世界并开场！
                </button>
              </div>
            </div>
          ` : `
            <div style="display:flex;gap:7px;flex-wrap:wrap">
              <button class="btn sm primary" data-action="import-save-btn">📥 导入外部 JSON 存档</button>
              ${localState ? `
                <button class="btn sm primary" data-action="open-rename-modal" data-id="${esc(localState.campaign?.id)}">✏️ 重命名当前跑团</button>
                <button class="btn sm gold" data-action="share-current-save">📤 分享/备份当前存档</button>
                <button class="btn sm emerald" data-action="save-device-current">💾 另存当前存档到手机</button>
                <button class="btn sm danger" data-action="delete-save" data-id="${esc(localState.campaign?.id)}">🗑 删除当前跑团</button>
              ` : ''}
            </div>
            ${saves.length === 0
              ? '<div style="color:var(--text-muted)">暂无本机存档，可从 28 套标准剧本一键开玩！</div>'
              : saves.map((s) => `
                  <div class="hud-card" style="padding:9px;display:flex;justify-content:space-between;align-items:center;gap:8px">
                    <div>
                      <div style="font-weight:600">${esc(s.title)} ${localState?.campaign?.id === s.id ? '<span class="badge emerald">当前活跃</span>' : ''}</div>
                      <div style="font-size:0.86em;color:var(--text-muted)">${esc(s.episode)} · 主角 ${esc(s.protagonist || '主角')} · 修订 #${s.revision}</div>
                    </div>
                    <div style="display:flex;gap:5px">
                      <button class="btn sm primary" data-action="switch-save" data-id="${esc(s.id)}">载入</button>
                      <button class="btn sm" data-action="open-rename-modal" data-id="${esc(s.id)}" title="重命名">✏️</button>
                      <button class="btn sm danger" data-action="delete-save" data-id="${esc(s.id)}">🗑 删除</button>
                    </div>
                  </div>
                `).join('')}
          `}
        </div>
      </div>
    </div>
  `;
}

function renderRenameModal(rawState) {
  const targetId = ui.renameTargetCampaignId || rawState?.campaign?.id || '';
  const targetState =
    (rawState && rawState.campaign?.id === targetId ? rawState : getStandaloneCampaign(targetId)) || rawState;
  const c = targetState?.campaign || {};
  return `
    <div class="modal-backdrop" data-action="backdrop-close">
      <div class="modal-card" style="max-width:460px">
        <div class="modal-header">
          <div style="font-weight:700;font-size:1.06em">✏️ 重命名跑团（保持存档 ID 不变）</div>
          <button class="btn sm" data-action="close-modal">✕ 关闭</button>
        </div>
        <div class="modal-body" style="display:grid;gap:9px">
          <div>
            <label style="font-size:0.86em;color:var(--text-muted)">跑团主标题</label>
            <input id="rename-title-input" class="input" value="${esc(c.title || '')}" placeholder="输入新的跑团名称…" />
          </div>
          <div>
            <label style="font-size:0.86em;color:var(--text-muted)">当前卷/章副标题</label>
            <input id="rename-episode-input" class="input" value="${esc(c.episode || '')}" placeholder="例如：第一卷 · 失物仓库与会叹气的剑" />
          </div>
          <div>
            <label style="font-size:0.86em;color:var(--text-muted)">规则版本/风格标注</label>
            <input id="rename-edition-input" class="input" value="${esc(c.edition || '')}" placeholder="例如：轻小说青春恋爱悬疑" />
          </div>
          <div>
            <label style="font-size:0.86em;color:var(--text-muted)">一句话简介</label>
            <input id="rename-tagline-input" class="input" value="${esc(c.tagline || '')}" placeholder="可选" />
          </div>
          <button class="btn primary block" style="padding:10px" data-action="submit-rename-campaign" data-id="${esc(targetId)}">
            💾 保存新标题
          </button>
        </div>
      </div>
    </div>
  `;
}

function renderDirectorAuthModal(rawState) {
  const isDirector = ui.viewMode === 'director';
  const hint = rawState?.directorConfig?.directorAuth?.defaultPinHint || '默认密码 trpg2026（可在导演模式修改）';
  return `
    <div class="modal-backdrop" data-action="backdrop-close">
      <div class="modal-card" style="max-width:440px">
        <div class="modal-header">
          <div style="font-weight:700;font-size:1.06em">${isDirector ? '🎬 当前：导演上帝视角模式' : '🔒 解锁导演模式（默认游玩视角隔离）'}</div>
          <button class="btn sm" data-action="close-modal">✕ 关闭</button>
        </div>
        <div class="modal-body" style="display:grid;gap:9px">
          ${isDirector ? `
            <div style="font-size:0.9em;color:#6ee7b7">
              ✅ 已进入导演模式：可查看所有角色真实底牌、全部个人商店、隐藏词条与世界后台参数。
            </div>
            <button class="btn primary block" data-action="switch-to-play-mode">🎭 切回严格游玩模式（恢复视角隔离）</button>
            <div style="padding-top:8px;border-top:1px solid var(--border-subtle);display:grid;gap:6px">
              <div style="font-size:0.86em;color:var(--text-muted)">修改导演密码（至少 4 位）：</div>
              <input id="director-old-pin" class="input" type="password" placeholder="当前导演密码（默认 trpg2026）" />
              <input id="director-new-pin" class="input" type="password" placeholder="输入新导演密码…" />
              <button class="btn sm gold block" data-action="change-director-pin">🔑 更新导演密码</button>
            </div>
          ` : `
            <div style="font-size:0.9em;color:#cbd5e1">
              当前处于<b>严格游玩模式</b>：仅显示你的个人专属商城与隐藏词条，他人底牌与真实数值严格隔离。输入导演密码可切换至上帝视角：
            </div>
            <div style="font-size:0.84em;color:#fde68a">💡 ${esc(hint)}</div>
            ${ui.directorAuthError ? `<div class="inline-error-box">${esc(ui.directorAuthError)}</div>` : ''}
            <input id="director-pin-input" class="input" type="password" autocomplete="off" placeholder="输入导演密码（默认 trpg2026）" />
            <button type="button" class="btn gold block" style="padding:10px" data-action="verify-director-pin">🔓 确认解锁导演模式</button>
          `}
        </div>
      </div>
    </div>
  `;
}

function renderUpdateModal() {
  const info = ui.updateInfo;
  const prog = ui.updateProgress;
  const appInfo = getAppInfo();
  return `
    <div class="modal-backdrop" data-action="backdrop-close">
      <div class="modal-card" style="max-width:480px">
        <div class="modal-header">
          <div style="font-weight:700;font-size:1.06em">🔄 在线检查与一键更新（GitHub Releases）</div>
          <button class="btn sm" data-action="close-modal">✕ 关闭</button>
        </div>
        <div class="modal-body" style="display:grid;gap:9px">
          <div class="tag-row">
            <span class="badge cyan">当前版本：v${esc(appInfo.versionName || '2.3.0')}</span>
            ${info ? `<span class="badge ${info.hasUpdate ? 'gold' : 'emerald'}">最新版本：v${esc(info.latestVersion)}</span>` : ''}
          </div>
          <button class="btn primary block" data-action="check-github-update" ${ui.updateChecking ? 'disabled' : ''}>
            ${ui.updateChecking ? '⏳ 正在连接 GitHub Releases 检查…' : '🔍 立即检查最新版本'}
          </button>

          ${info ? `
            <div class="hud-card ${info.hasUpdate ? 'glow-gold' : ''}">
              <div style="font-weight:700;margin-bottom:4px">
                ${info.hasUpdate ? `🎉 发现新版本 v${esc(info.latestVersion)}！` : '✅ 当前已是最新版本！'}
              </div>
              ${info.apkAsset ? `
                <div style="font-size:0.86em;color:var(--text-muted);margin-bottom:6px">
                  安装包：<code>${esc(info.apkAsset.name)}</code> (${Math.round((info.apkAsset.size || 0) / 1024)} KB)
                  ${info.apkAsset.expectedSha256 ? `<br/>SHA-256：<code>${esc(info.apkAsset.expectedSha256.slice(0, 16))}…</code>` : ''}
                </div>
                <button class="btn gold block" data-action="download-install-apk">
                  ⬇️ 一键下载更新包并拉起安卓系统安装
                </button>
              ` : `
                <button class="btn sm block" data-action="open-release-page">🌐 打开 GitHub Release 下载页</button>
              `}
              ${info.releaseNotes ? `<div style="margin-top:8px;max-height:140px;overflow-y:auto;font-size:0.84em;white-space:pre-wrap;color:#cbd5e1">${esc(info.releaseNotes.slice(0, 800))}</div>` : ''}
            </div>
          ` : ''}

          ${prog ? `
            <div class="hud-card glow-cyan">
              <div style="font-size:0.88em;margin-bottom:5px">${esc(prog.message || prog.phase)}</div>
              <div class="stat-bar-track"><div class="stat-bar-fill gold" style="width:${Math.min(100, Math.max(0, prog.percent || 0))}%"></div></div>
              ${(prog.phase === 'permission_required' || prog.phase === 'installing') && prog.filename ? `
                <button class="btn sm emerald block" style="margin-top:7px" data-action="retrigger-apk-install" data-file="${esc(prog.filename)}">
                  📦 授权完成后点击：重新拉起系统安装
                </button>
              ` : ''}
            </div>
          ` : ''}
        </div>
      </div>
    </div>
  `;
}

function renderAwayDigestModal() {
  const dig = ui.awayDigestData || { entries: [], summary: '你离线期间暂无新动态。' };
  const entries = Array.isArray(dig.entries) ? dig.entries : [];
  return `
    <div class="modal-backdrop" data-action="backdrop-close">
      <div class="modal-card" style="max-width:480px">
        <div class="modal-header">
          <div style="font-weight:700;font-size:1.06em">📋 离线保守托管战报简报（Away Digest）</div>
          <button class="btn sm" data-action="close-modal">✕ 知道了</button>
        </div>
        <div class="modal-body" style="display:grid;gap:8px">
          <div style="font-size:0.9em;color:#fde68a">${esc(dig.summary || '欢迎回到跑团房间！')}</div>
          ${entries.length === 0
            ? '<div style="font-size:0.88em;color:var(--text-muted)">离线期间无托管行动记录。</div>'
            : entries.map((e) => `
              <div class="hud-card" style="padding:8px">
                <div style="font-weight:600;color:var(--accent-cyan)">🎬 ${esc(e.sceneTitle || '推进节点')}</div>
                <div style="font-size:0.88em;color:#e2e8f0;margin-top:3px">${esc(e.summary || '')}</div>
                ${e.actorAction ? `<div style="font-size:0.85em;color:#6ee7b7;margin-top:2px">🤖 你的角色保守托管行动：${esc(e.actorAction)}</div>` : ''}
              </div>
            `).join('')}
        </div>
      </div>
    </div>
  `;
}

function renderApp() {
  const root = document.getElementById('app-root');
  if (!root) return;
  applyAppearanceToDom();

  const mpSnap = mpClient.getSnapshot();
  const llmCfg = loadLlmConfig();
  const rawState = getActiveRawState();
  const maskedState = rawState
    ? maskStateForPlayer(rawState, { viewerId: ui.viewerId || rawState.player?.id || 'pc', viewMode: ui.viewMode })
    : null;

  const pendingBadge = rawState?.pendingRoll ? '<span class="desk-tab-badge">!</span>' : '';
  const spCount = rawState?.progression?.skillPoints || 0;
  const skillBadge = spCount > 0 ? `<span class="desk-tab-badge">${spCount}</span>` : '';

  let deskBodyHtml = '';
  if (!rawState) {
    deskBodyHtml = `
      <div class="hud-card glow-cyan" style="text-align:center;padding:24px 14px">
        <div style="font-size:1.25em;font-weight:700;color:var(--accent-cyan)">欢迎来到 TRPG Desk · 跑团台独立版 v2.3</div>
        <div style="font-size:0.94em;color:var(--text-muted);margin:9px 0 16px">
          100% 独立运行 · 28 套世界观剧本库 + 严格视角隔离底牌档案 + 活态 NPC 支线看板 + 局中三选一词条觉醒 + GitHub 一键在线更新
        </div>
        <div style="display:grid;gap:9px;max-width:340px;margin:0 auto">
          <button class="btn gold block" style="padding:10px" data-action="launch-preset" data-id="${esc(getDefaultPresetId())}">⚔ 开启 #1 旗舰剧本（S 级空白剑谱）</button>
          <button class="btn primary block" style="padding:10px" data-action="open-campaigns-modal">📚 浏览全部 28 套标准剧本</button>
          <button class="btn block" style="padding:10px" data-action="open-forge-direct">＋ 点选共创 AI 新世界剧本</button>
          <button class="btn block" style="padding:10px" data-action="open-llm-modal">⚙ 配置模型与极速关思考</button>
        </div>
      </div>
    `;
  } else if (ui.deskTab === 'overview') {
    deskBodyHtml = renderOverviewTab(rawState, maskedState, mpSnap);
  } else if (ui.deskTab === 'map') {
    deskBodyHtml = renderMapTab(rawState, mpSnap);
  } else if (ui.deskTab === 'player') {
    deskBodyHtml = renderPlayerTab(rawState);
  } else if (ui.deskTab === 'party') {
    deskBodyHtml = renderPartyTab(rawState, maskedState);
  } else if (ui.deskTab === 'npcs') {
    deskBodyHtml = renderNpcsTab(rawState, maskedState);
  } else if (ui.deskTab === 'shop') {
    deskBodyHtml = renderShopTab(rawState, maskedState);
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
      ${renderChatPane()}

      <section class="pane-desk">
        <nav class="desk-tabs-strip">
          <button class="desk-tab-btn ${ui.deskTab === 'overview' ? 'active' : ''}" data-action="set-tab" data-tab="overview">🎬 总览${pendingBadge}</button>
          <button class="desk-tab-btn ${ui.deskTab === 'map' ? 'active' : ''}" data-action="set-tab" data-tab="map">🗺 地图</button>
          <button class="desk-tab-btn ${ui.deskTab === 'player' ? 'active' : ''}" data-action="set-tab" data-tab="player">🛡 角色</button>
          <button class="desk-tab-btn ${ui.deskTab === 'party' ? 'active' : ''}" data-action="set-tab" data-tab="party">💕 同队 (${rawState?.party?.length || 0})</button>
          <button class="desk-tab-btn ${ui.deskTab === 'npcs' ? 'active' : ''}" data-action="set-tab" data-tab="npcs">🧑‍🤝‍🧑 NPC (${maskedState?.npcs?.length || 0})</button>
          <button class="desk-tab-btn ${ui.deskTab === 'shop' ? 'active' : ''}" data-action="set-tab" data-tab="shop">🏪 商城</button>
          <button class="desk-tab-btn ${ui.deskTab === 'cards' ? 'active' : ''}" data-action="set-tab" data-tab="cards">🃏 卡牌</button>
          <button class="desk-tab-btn ${ui.deskTab === 'skills' ? 'active' : ''}" data-action="set-tab" data-tab="skills">🌟 技能${skillBadge}</button>
          <button class="desk-tab-btn ${ui.deskTab === 'director' ? 'active' : ''}" data-action="set-tab" data-tab="director">🎛 导演与终局</button>
          <button class="desk-tab-btn ${ui.deskTab === 'mp' ? 'active' : ''}" data-action="set-tab" data-tab="mp">🌐 云端/联机</button>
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
    ${ui.modal === 'rename' ? renderRenameModal(rawState) : ''}
    ${ui.modal === 'director-auth' ? renderDirectorAuthModal(rawState) : ''}
    ${ui.modal === 'update' ? renderUpdateModal() : ''}
    ${ui.modal === 'away-digest' ? renderAwayDigestModal() : ''}
    ${ui.modal === 'appearance' ? renderAppearanceModal() : ''}
    ${ui.modal === 'traits' && rawState ? renderTraitsModal(rawState) : ''}
    ${ui.modal === 'scoreboard' && rawState ? renderScoreboardModal(rawState, mpSnap) : ''}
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
    else if (t.id === 'llm-yaml-textarea') ui.yamlImportDraft = t.value;
    else if (t.id === 'config-paste-textarea') ui.configPasteDraft = t.value;
    else if (t.id === 'director-pin-input') ui.directorAuthError = '';
    else if (t.id === 'forge-custom-idea') ui.forgeCustomIdea = t.value;
    else if (t.id === 'forge-custom-name') ui.forgeCustomName = t.value;
    else if (t.id === 'traits-search-input') {
      ui.traitsSearchQuery = t.value;
      ui.rolledTraitsPreview = [];
      renderApp();
      const el = document.getElementById('traits-search-input');
      if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
    }
    else if (t.id === 'app-font-slider') {
      saveAppearance({ fontSize: Number(t.value) });
      renderApp();
    } else if (t.id === 'app-alpha-slider') {
      saveAppearance({ cardAlphaPct: Number(t.value) });
      renderApp();
    } else if (t.id === 'preset-search-input') {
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
    else if (t.id === 'roll-assist-select') ui.selectedAssistActorId = t.value;
    else if (t.id === 'map-invite-approach') {
      ui.mapInviteApproach = t.value;
      renderApp();
    } else if (t.id === 'map-invite-gold') {
      ui.mapInviteGoldOffer = Math.max(0, Number(t.value) || 0);
    } else if (t.id === 'preset-dur-override') ui.presetDurationOverride = t.value;
    else if (t.id === 'app-blur-chk') {
      saveAppearance({ enableBlur: Boolean(t.checked) });
      renderApp();
    } else if (t.id === 'llm-reasoning-effort') {
      const chk = document.getElementById('llm-disable-thinking');
      if (chk) chk.checked = t.value === 'off';
    } else if (t.id === 'llm-disable-thinking') {
      const effSel = document.getElementById('llm-reasoning-effort');
      if (effSel) effSel.value = t.checked ? 'off' : 'low';
    } else if (t.dataset?.action === 'dir-change') {
      await applyDirectorFormChanges();
    } else if (t.dataset?.action === 'toggle-bg-mod') {
      const stNow = getActiveRawState();
      if (stNow) {
        toggleBoardGameModuleInApp(stNow, t.dataset.mod, Boolean(t.checked));
        await persistActiveStateMutation(stNow, 'toggle-boardgame-module');
        showToast(`${t.checked ? '✅ 已启用' : '⏸ 已关闭'}模块 ${t.dataset.mod}`);
        renderApp();
      }
    }
  });

  root.addEventListener('keydown', async (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      if (e.target?.id === 'chat-free-input') {
        e.preventDefault();
        handleSendFreeChat();
      } else if (e.target?.id === 'overview-custom-input') {
        e.preventDefault();
        handleSubmitChoiceOrCustom();
      } else if (e.target?.id === 'director-pin-input') {
        e.preventDefault();
        try {
          await dispatchUiAction('verify-director-pin', e.target);
        } catch (err) {
          showToast(`❌ ${err && err.message ? err.message : String(err)}`, 3600);
        }
      }
    }
  });

  root.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    // Backdrop closes modal ONLY when clicking the outer backdrop itself (not inside .modal-card)
    if (btn.dataset.action === 'backdrop-close' && e.target !== btn) return;
    btn.setAttribute('data-busy', 'true');
    try {
      await dispatchUiAction(btn.dataset.action, btn);
      if (btn.isConnected) {
        btn.classList.add('is-flash-ok');
        setTimeout(() => btn.classList.remove('is-flash-ok'), 320);
      }
    } catch (err) {
      showToast(`❌ ${err && err.message ? err.message : String(err)}`, 3800);
    } finally {
      if (btn.isConnected) btn.removeAttribute('data-busy');
    }
  });

  const configInput = document.getElementById('import-config-input');
  if (configInput) {
    configInput.addEventListener('change', async () => {
      const file = configInput.files && configInput.files[0];
      if (!file) return;
      try {
        const text = await file.text();
        applyImportedConfigText(text, file.name);
      } catch (err) {
        showToast(`❌ 导入配置失败：${err.message || err}`, 3800);
      } finally {
        configInput.value = '';
      }
    });
  }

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

  if (val('dir-duration-mode')) {
    cfg.durationMode = val('dir-duration-mode');
    cfg.duration.mode = val('dir-duration-mode');
  }
  if (val('dir-sprint-nodes')) cfg.duration.targetNodes = Math.max(2, Math.min(10, Number(val('dir-sprint-nodes')) || 3));
  if (document.getElementById('dir-shop-perchar')) cfg.shopRules.perCharacterShops = chk('dir-shop-perchar');
  if (document.getElementById('dir-shop-cardgain')) cfg.shopRules.refreshOnCardGain = chk('dir-shop-cardgain');
  if (document.getElementById('dir-shop-allowgold')) cfg.shopRules.allowGoldRefreshAfterCooldown = chk('dir-shop-allowgold');
  if (val('dir-shop-cooldown') !== undefined) cfg.shopRules.cooldownTurns = Number(val('dir-shop-cooldown'));
  if (val('dir-shop-days') !== undefined) cfg.shopRules.autoRefreshEveryDays = Number(val('dir-shop-days'));

  if (val('dir-reveal-style')) cfg.worldAndPacing.revealStyle = val('dir-reveal-style');
  if (val('dir-party-ecology')) cfg.partyEcology = val('dir-party-ecology');
  if (val('dir-resurrection-law')) cfg.mortalityAndReturn.resurrectionLaw = val('dir-resurrection-law');
  if (val('dir-roll-trigger')) cfg.rollConfig.triggerMode = val('dir-roll-trigger');
  if (val('dir-dice-sys')) cfg.rollConfig.diceSystem = val('dir-dice-sys');
  if (document.getElementById('dir-fog-secrets')) cfg.fogOfWar.maskHiddenSecrets = chk('dir-fog-secrets');
  if (document.getElementById('dir-fog-affinity')) cfg.fogOfWar.maskExactAffinity = chk('dir-fog-affinity');
  if (document.getElementById('dir-fog-trustgate')) cfg.fogOfWar.trustGatedSheet = chk('dir-fog-trustgate');
  if (val('dir-romance-mode')) cfg.romanceAndParty.romanceMode = val('dir-romance-mode');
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
    const prevRev = st.revision;
    ui.gmRunning = true;
    ui.cloudGmError = '';
    ui.streamingText = '⏳ 云端 AI 主持人正在推演下一回合…';
    renderApp();
    try {
      const res = await mpClient.submitAction({
        revision: st.revision,
        indexes,
        texts,
        custom,
      });
      if (res.state && res.state.revision > prevRev) {
        ui.gmRunning = false;
        ui.streamingText = '';
        localState = mirrorRemoteStateToLocalStandby(res.state, {
          campaignId: res.state?.campaign?.id,
          roomCode: mpSnap.activeRoom?.roomCode,
          serverUrl: mpSnap.serverUrl,
        });
        showToast(`✅ 云端 AI 已推演至下一回合（修订 #${res.state.revision}）！`, 3400);
      } else if (res.gmTriggered || res.gmRunning || res.dispatched) {
        mpClient.triggerFastPollNow(90000);
        showToast('⏳ 已提交给云端服务器，AI 正在推演下一回合…', 3400);
      } else {
        ui.gmRunning = false;
        ui.streamingText = '';
        showToast(res.gmSkipReason ? `⚠️ ${res.gmSkipReason}` : '✅ 已提交本拍表态，等待队友确认…');
      }
      renderApp();
      return;
    } catch (err) {
      ui.gmRunning = false;
      ui.streamingText = '';
      if (!isNetworkUnreachableError(err)) {
        ui.cloudGmError = err?.message || String(err);
        renderApp();
        throw err;
      }
      // Seamless automatic fallback to local offline execution!
    }
  }

  const offlineState = getActiveRawState();
  const { gmPrompt } = recordPlayerChoice(offlineState, { indexes, custom });
  localState = saveStandaloneCampaign(offlineState, {
    markOfflineDirty: mpClient.getSnapshot().hybridMode === 'offline-detached' ? true : undefined,
  });
  await triggerLocalAiGmTurn(gmPrompt);
}

async function handleSendFreeChat() {
  const text = ui.chatInputDraft.trim();
  if (!text) return;
  ui.chatInputDraft = '';
  const mpSnap = mpClient.getSnapshot();
  const st = getActiveRawState();
  if (mpSnap.inRoom && st && mpSnap.roomInfo?.gmMode !== 'host-dsh') {
    appendChatMessage({ role: 'user', content: text });
    ui.customChoiceDraft = text;
    await handleSubmitChoiceOrCustom(null);
    return;
  }
  await triggerLocalAiGmTurn(text);
}

async function mutatePlayerSystemWithRemoteSupport(remotePayload, localMutatorFn, toastMsg) {
  const st = getActiveRawState();
  if (!st) return;
  const mpSnap = mpClient.getSnapshot();
  if (mpSnap.inRoom && !mpSnap.isHost) {
    try {
      await mpClient.submitRemotePlayerAction(remotePayload);
      if (toastMsg) showToast(toastMsg);
      renderApp();
      return;
    } catch (err) {
      if (!isNetworkUnreachableError(err)) throw err;
      // Disconnected -> fall through to local offline execution seamlessly!
    }
  }
  const activeSt = getActiveRawState();
  localMutatorFn(activeSt);
  await persistActiveStateMutation(activeSt, remotePayload.type || 'player-action');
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
  if (action === 'open-appearance-modal') {
    ui.modal = 'appearance';
    renderApp();
    return;
  }
  if (action === 'open-traits-modal') {
    ui.traitsModalActor = btn.dataset.actor || 'pc';
    ui.traitsSearchQuery = '';
    ui.rolledTraitsPreview = [];
    ui.modal = 'traits';
    renderApp();
    return;
  }
  if (action === 'roll-random-traits') {
    ui.traitsSearchQuery = '';
    ui.rolledTraitsPreview = rollCharacterTraits(3);
    renderApp();
    return;
  }
  if (action === 'apply-trait-to-actor' && st) {
    const traitId = btn.dataset.id;
    const actor = ui.traitsModalActor || 'pc';
    assignCharacterTraits(st, actor, [traitId]);
    await persistActiveStateMutation(st, 'apply-trait');
    ui.modal = null;
    showToast(`✨ 已赋予词条「${traitId}」并同步生效！`);
    renderApp();
    return;
  }
  if (action === 'execute-poker-duel' && st) {
    const duelRes = resolvePokerDuelCheckInApp(st, { handSize: 5, actorId: 'pc' });
    await persistActiveStateMutation(st, 'poker-duel');
    showToast(`🃏 扑克对决：${duelRes.outcomeLabel || '完成'}`);
    renderApp();
    return;
  }
  if (action === 'send-poker-duel-to-gm' && st?.lastPokerDuel?.followupPrompt) {
    await triggerLocalAiGmTurn(st.lastPokerDuel.followupPrompt, { pushToMpRoom: mpSnap.inRoom && mpSnap.isHost });
    return;
  }
  if (action === 'assign-werewolf-roles' && st) {
    assignWerewolfRolesInApp(st, 'auto');
    await persistActiveStateMutation(st, 'assign-social-roles');
    ui.lastWerewolfResult = '已为全体在场角色隐秘分配狼人杀心理博弈身份（迷雾保护中）！';
    showToast('🐺 已分配狼人杀身份！');
    renderApp();
    return;
  }
  if (action === 'cast-werewolf-skill' && st) {
    const skillId = btn.dataset.skill;
    const targetActorId = btn.dataset.target;
    const res = useWerewolfSkillInApp(st, { actorId: 'pc', skillId, targetActorId });
    await persistActiveStateMutation(st, 'werewolf-skill');
    ui.lastWerewolfResult = res?.narrativePrompt || res?.summary || JSON.stringify(res);
    showToast('🐺 已发动心理博弈技能！');
    renderApp();
    return;
  }
  if (action === 'run-bg-module' && st) {
    const modId = btn.dataset.mod;
    const res = executeBoardGameModuleActionInApp(st, modId, { actorId: 'pc' });
    await persistActiveStateMutation(st, `bgmod-${modId}`);
    ui.lastWerewolfResult = res?.summary || res?.narrativePrompt || `已触发模块 ${modId}`;
    showToast(ui.lastWerewolfResult.slice(0, 60));
    renderApp();
    return;
  }
  if (action === 'cast-social-vote' && st) {
    const firstAlly = (st.party || [])[0];
    const votes = firstAlly ? { pc: firstAlly.id } : {};
    const res = castSocialVoteInApp(st, votes);
    await persistActiveStateMutation(st, 'social-vote');
    ui.lastWerewolfResult = res?.summary || res?.narrativePrompt || '公投结算完成。';
    showToast('🗳 公投已结算！');
    renderApp();
    return;
  }
  if (action === 'open-scoreboard' && st) {
    ui.latestScoreboard = calculateStandaloneScoreboard(st, mpSnap.roomInfo?.members || []);
    ui.modal = 'scoreboard';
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

  // Appearance Modal actions
  if (action === 'set-font-size') {
    saveAppearance({ fontSize: Number(btn.dataset.size) });
    renderApp();
    return;
  }
  if (action === 'set-font-family') {
    saveAppearance({ fontFamily: btn.dataset.font });
    renderApp();
    return;
  }
  if (action === 'set-density') {
    saveAppearance({ density: btn.dataset.density });
    renderApp();
    return;
  }
  if (action === 'set-theme') {
    saveAppearance({ theme: btn.dataset.theme });
    renderApp();
    return;
  }
  if (action === 'reset-appearance') {
    saveAppearance(getDefaultAppearance());
    renderApp();
    return;
  }

  // LLM Config Modal actions
  if (action === 'select-provider') {
    const pid = btn.dataset.provider;
    const allProvs = getAllAvailableProviders();
    const preset = allProvs.find((p) => p.id === pid);
    if (preset) {
      saveLlmConfig({
        providerId: preset.id,
        baseUrl: preset.baseUrl,
        model: preset.defaultModel,
        thinkingFormat: preset.thinkingFormat || '',
        fetchedModels: [],
      });
      ui.balanceResult = null;
      renderApp();
    }
    return;
  }
  if (action === 'toggle-yaml-import') {
    ui.yamlImportOpen = !ui.yamlImportOpen;
    renderApp();
    return;
  }
  if (action === 'apply-yaml-import') {
    const raw = document.getElementById('llm-yaml-textarea')?.value || ui.yamlImportDraft;
    const res = importCordisPatchYamlToConfig(raw);
    ui.yamlImportOpen = false;
    ui.yamlImportDraft = '';
    showToast(`✅ 成功导入 ${res.importedCount} 个供应商与 ${res.modelCount} 个模型（默认：${res.selectedModel}）`);
    renderApp();
    return;
  }
  if (action === 'fetch-gateway-models') {
    const baseUrl = document.getElementById('llm-base-url')?.value || loadLlmConfig().baseUrl;
    const apiKey = document.getElementById('llm-api-key')?.value || loadLlmConfig().apiKey;
    ui.fetchingModels = true;
    renderApp();
    try {
      const res = await fetchGatewayModels(baseUrl, apiKey);
      showToast(
        res.ok
          ? `✅ 从网关拉取到 ${res.models.length} 个可用模型！`
          : 'ℹ️ 当前网关未开放 /v1/models 列表接口，不影响正常对话，直接使用上方配置目录里的模型即可',
        4200,
      );
    } finally {
      ui.fetchingModels = false;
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
    const effortVal = document.getElementById('llm-reasoning-effort')?.value;
    const chkOff = Boolean(document.getElementById('llm-disable-thinking')?.checked);
    const disableThinking = effortVal ? effortVal === 'off' : chkOff;
    const reasoningEffort = disableThinking ? 'off' : (effortVal || 'low');
    saveLlmConfig({ baseUrl, apiKey, model, disableThinking, reasoningEffort });
    ui.modal = null;
    showToast(`✅ 模型已保存 (${disableThinking ? '⚡极速关思考已开启' : `思考档位: ${reasoningEffort}`})`);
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

  // Campaign Gallery, Option-First Co-Creation & Save Management
  if (action === 'filter-preset-dur') {
    ui.presetDurationFilter = btn.dataset.dur || 'all';
    renderApp();
    return;
  }
  if (action === 'shuffle-forge-chips') {
    ui.forgeChipSeed += 1;
    const nextVisible = getVisibleForgeChips();
    ui.selectedHookIdx = nextVisible.hooks[0].realIdx;
    ui.selectedProtagIdx = nextVisible.protags[0].realIdx;
    renderApp();
    return;
  }
  if (action === 'pick-forge-hook') {
    ui.selectedHookIdx = Number(btn.dataset.idx) || 0;
    renderApp();
    return;
  }
  if (action === 'pick-forge-dur') {
    ui.selectedForgeDuration = btn.dataset.dur || 'feature-4h';
    renderApp();
    return;
  }
  if (action === 'pick-forge-protag') {
    ui.selectedProtagIdx = Number(btn.dataset.idx) || 0;
    renderApp();
    return;
  }
  if (action === 'pick-forge-vibe') {
    ui.selectedVibeIdx = Number(btn.dataset.idx) || 0;
    renderApp();
    return;
  }
  if (action === 'launch-preset') {
    const presetId = btn.dataset.id;
    const playerName = document.getElementById('preset-player-name')?.value?.trim() || '';
    const durOverride = document.getElementById('preset-dur-override')?.value || ui.presetDurationOverride || '';
    if (mpSnap.inRoom) await mpClient.leaveRoom();
    localState = launchPresetCampaign(presetId, {
      ...(playerName ? { playerName } : {}),
      ...(durOverride ? { durationMode: durOverride } : {}),
    });
    loadChatForCurrentCampaign(localState.campaign.id);
    ui.modal = null;
    ui.deskTab = 'overview';
    showToast(`🎬 已开启《${localState.campaign.title}》！`);
    return;
  }
  if (action === 'submit-ai-forge') {
    const hook = FORGE_WORLD_HOOK_POOL[ui.selectedHookIdx] || FORGE_WORLD_HOOK_POOL[0];
    const protag = FORGE_PROTAG_POOL[ui.selectedProtagIdx] || FORGE_PROTAG_POOL[0];
    const vibe = FORGE_PARTY_VIBE_POOL[ui.selectedVibeIdx] || FORGE_PARTY_VIBE_POOL[0];
    const customTwist = (document.getElementById('forge-custom-idea')?.value || ui.forgeCustomIdea || '').trim();
    const customName = (document.getElementById('forge-custom-name')?.value || ui.forgeCustomName || '').trim();

    const spec = {
      title: customTwist && customTwist.length <= 20 ? customTwist : hook.title,
      genre: hook.genre,
      concept: [hook.concept, customTwist ? `【玩家额外奇思妙想】${customTwist}` : ''].filter(Boolean).join('\n'),
      playerName: customName || protag.name,
      playerRole: protag.role,
      companionHint: vibe,
      resurrectionLaw: hook.law || 'mystic-revival',
      durationMode: ui.selectedForgeDuration,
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
  if (action === 'open-director-auth-modal') {
    ui.directorAuthError = '';
    ui.modal = 'director-auth';
    renderApp();
    return;
  }
  if (action === 'verify-director-pin') {
    const pin = String(document.getElementById('director-pin-input')?.value || '').trim();
    let res = { ok: false, message: '密码错误' };
    if (mpSnap.inRoom) {
      try {
        res = await mpClient.verifyRemoteDirectorPin(pin);
      } catch (err) {
        res = { ok: false, message: err?.message || '远端验证密码失败' };
      }
    } else if (st) {
      res = verifyDirectorPinInApp(st, pin);
    } else {
      res = { ok: pin === 'trpg2026', message: pin === 'trpg2026' ? 'ok' : '导演密码错误（默认 trpg2026）' };
    }
    if (!res?.ok) {
      ui.directorAuthError = `❌ ${res?.message || '密码错误，请重试（默认密码 trpg2026）'}`;
      renderApp();
      showToast('❌ 密码错误', 3200);
      return;
    }
    ui.directorAuthError = '';
    ui.viewMode = 'director';
    ui.modal = null;
    showToast('🔓 已进入导演模式', 3200);
    renderApp();
    return;
  }
  if (action === 'switch-to-play-mode') {
    ui.directorAuthError = '';
    ui.viewMode = 'player';
    ui.modal = null;
    showToast('🎭 已切回严格游玩模式（恢复视角隔离）！');
    renderApp();
    return;
  }
  if (action === 'import-config-file') {
    const nativeRes = pickNativeConfigFile((text, filename) => {
      try {
        applyImportedConfigText(text, filename);
      } catch (err) {
        showToast(`❌ 导入配置失败：${err && err.message ? err.message : String(err)}`, 4000);
      }
    });
    if (!nativeRes.ok) {
      document.getElementById('import-config-input')?.click();
    }
    return;
  }
  if (action === 'toggle-config-paste') {
    ui.configPasteOpen = !ui.configPasteOpen;
    renderApp();
    return;
  }
  if (action === 'apply-config-paste') {
    const raw = document.getElementById('config-paste-textarea')?.value || ui.configPasteDraft;
    applyImportedConfigText(raw, 'pasted-config');
    ui.configPasteOpen = false;
    ui.configPasteDraft = '';
    renderApp();
    return;
  }
  if (action === 'export-config-file') {
    const exported = exportUnifiedConfigObject({
      lanUrl: mpSnap.lanUrl,
      publicUrl: mpSnap.publicUrl,
      activeUrl: mpSnap.serverUrl,
    });
    exportJsonShare('trpg-desk-config-v1.json', exported);
    showToast('📤 已导出 dsh-trpg-config-v1 配置文件！');
    return;
  }
  if (action === 'mp-use-preset-url') {
    const targetUrl = btn.dataset.url || '';
    const urlInput = document.getElementById('mp-server-url');
    if (urlInput && targetUrl) urlInput.value = targetUrl;
    if (targetUrl) {
      mpClient.saveImportedServerUrls({ activeUrl: targetUrl });
      showToast(`🌐 已切换目标服务端：${targetUrl}`);
      renderApp();
    }
    return;
  }
  if (action === 'change-director-pin' && st) {
    const oldPin = document.getElementById('director-old-pin')?.value || '';
    const newPin = document.getElementById('director-new-pin')?.value || '';
    setDirectorPinInApp(st, newPin, oldPin);
    await persistActiveStateMutation(st, 'set-director-pin');
    showToast('🔑 导演模式密码已更新！');
    ui.modal = null;
    renderApp();
    return;
  }

  // GitHub Online Self-Update actions
  if (action === 'open-update-modal') {
    ui.modal = 'update';
    renderApp();
    if (!ui.updateInfo && !ui.updateChecking) {
      ui.updateChecking = true;
      renderApp();
      try {
        ui.updateInfo = await checkGithubReleaseUpdate();
      } catch (err) {
        showToast(`⚠️ ${err.message || err}`);
      } finally {
        ui.updateChecking = false;
        renderApp();
      }
    }
    return;
  }
  if (action === 'check-github-update') {
    ui.updateChecking = true;
    renderApp();
    try {
      ui.updateInfo = await checkGithubReleaseUpdate();
      showToast(ui.updateInfo.hasUpdate ? `🎉 发现新版本 v${ui.updateInfo.latestVersion}！` : '✅ 当前已是最新版本！');
    } finally {
      ui.updateChecking = false;
      renderApp();
    }
    return;
  }
  if (action === 'download-install-apk' && ui.updateInfo?.apkAsset) {
    const asset = ui.updateInfo.apkAsset;
    downloadAndInstallApk(asset.downloadUrl, asset.name, asset.expectedSha256 || '', (evt) => {
      ui.updateProgress = evt;
      renderApp();
    });
    showToast('⬇️ 已开始下载最新安装包，下载完成后自动拉起系统安装界面！');
    return;
  }
  if (action === 'retrigger-apk-install') {
    const res = installDownloadedApk(btn.dataset.file || ui.updateInfo?.apkAsset?.name || '');
    if (!res?.ok) throw new Error(res?.error || '未找到已下载的安装包');
    showToast('📦 正在重新拉起系统安装界面…');
    return;
  }
  if (action === 'open-release-page' && ui.updateInfo?.releaseUrl) {
    openExternalUrl(ui.updateInfo.releaseUrl);
    return;
  }

  // Mid-Game 3-Choice Trait Awakening Draft & PC-side Skill Verification
  if (action === 'draw-midgame-trait' && st) {
    const viewerId = ui.viewerId || st.player?.id || 'pc';
    if (mpSnap.inRoom) {
      await mpClient.claimRemoteTraitDraft({ subAction: 'draw', actorId: viewerId });
    } else {
      drawMidGameTraitChoicesInApp(st, viewerId, { count: 3, triggerReason: '玩家主动触发觉醒抽卡' });
      await persistActiveStateMutation(st, 'trait-draft-draw');
    }
    showToast('✨ 已生成三选一词条觉醒抽卡！');
    renderApp();
    return;
  }
  if (action === 'reroll-midgame-trait' && st) {
    const viewerId = ui.viewerId || st.player?.id || 'pc';
    if (mpSnap.inRoom) {
      await mpClient.claimRemoteTraitDraft({ subAction: 'reroll', actorId: viewerId });
    } else {
      rerollTraitDraftInApp(st, viewerId);
      await persistActiveStateMutation(st, 'trait-draft-reroll');
    }
    showToast('🎲 已重随三选一词条选项！');
    renderApp();
    return;
  }
  if (action === 'claim-midgame-trait' && st) {
    const viewerId = ui.viewerId || st.player?.id || 'pc';
    const traitId = btn.dataset.id;
    if (mpSnap.inRoom) {
      await mpClient.claimRemoteTraitDraft({ subAction: 'claim', actorId: viewerId, traitId });
    } else {
      claimTraitDraftChoiceInApp(st, viewerId, traitId);
      await persistActiveStateMutation(st, 'trait-draft-claim');
    }
    showToast('✨ 词条觉醒成功！已记入我的隐藏词条库！');
    renderApp();
    return;
  }
  if (action === 'verify-sheet-from-pc' && st) {
    const targetActorId = document.getElementById('pc-verify-target')?.value || st.party?.[0]?.id;
    const aspect = document.getElementById('pc-verify-aspect')?.value || 'items';
    const skillId = document.getElementById('pc-verify-skill')?.value || 'perception';
    const res = verifyCompanionSheetInApp(st, { actorId: targetActorId, aspect, skillId });
    ui.lastVerifyResultByActor[targetActorId] = res;
    await persistActiveStateMutation(st, 'verify-sheet');
    showToast(res.message || '技能验真完成！');
    renderApp();
    return;
  }

  // Living World NPC Interactions (strictly non-main-plot!)
  if (action === 'npc-interact' && st) {
    const npcId = btn.dataset.npc;
    const actionType = btn.dataset.kind || 'chat';
    const res = mpSnap.inRoom
      ? await mpClient.interactRemoteNpc({ npcId, actionType })
      : interactWithNpcInApp(st, { npcId, actionType });
    if (!mpSnap.inRoom) await persistActiveStateMutation(st, `npc-${actionType}`);
    ui.lastNpcFeedback = res?.summary || 'NPC 互动完成（不推进主线）';
    ui.lastNpcPrompt = res?.followupPrompt || '';
    showToast(ui.lastNpcFeedback.slice(0, 60));
    renderApp();
    return;
  }
  if (action === 'npc-barter' && st) {
    const npcId = btn.dataset.npc;
    const offerId = btn.dataset.offer;
    const res = mpSnap.inRoom
      ? await mpClient.interactRemoteNpc({ npcId, actionType: 'barter', offerId })
      : interactWithNpcInApp(st, { npcId, actionType: 'barter', offerId });
    if (!mpSnap.inRoom) await persistActiveStateMutation(st, 'npc-barter');
    ui.lastNpcFeedback = res?.summary || '物品交换完成！';
    ui.lastNpcPrompt = res?.followupPrompt || '';
    showToast(ui.lastNpcFeedback.slice(0, 60));
    renderApp();
    return;
  }
  if (action === 'npc-quest' && st) {
    const npcId = btn.dataset.npc;
    const questId = btn.dataset.quest;
    const complete = btn.dataset.complete === '1';
    const res = mpSnap.inRoom
      ? await mpClient.interactRemoteNpc({ npcId, actionType: 'side_quest', questId, complete })
      : interactWithNpcInApp(st, { npcId, actionType: 'side_quest', questId, complete });
    if (!mpSnap.inRoom) await persistActiveStateMutation(st, 'npc-quest');
    ui.lastNpcFeedback = res?.summary || (complete ? '支线已交付！' : '已接取支线！');
    ui.lastNpcPrompt = res?.followupPrompt || '';
    showToast(ui.lastNpcFeedback.slice(0, 60));
    renderApp();
    return;
  }
  if (action === 'npc-send-feedback-gm' && ui.lastNpcPrompt) {
    const prompt = ui.lastNpcPrompt;
    ui.lastNpcPrompt = '';
    await triggerLocalAiGmTurn(prompt, { pushToMpRoom: mpSnap.inRoom && mpSnap.isHost });
    return;
  }

  // Cloud Save Vault & Parallel-Timeline Branching actions (#112)
  if (action === 'vault-refresh') {
    ui.vaultLoading = true;
    renderApp();
    try {
      ui.vaultSlots = await mpClient.listVaultSlots();
      showToast(`💾 已拉取 ${ui.vaultSlots.length} 个云端存档槽位！`);
    } finally {
      ui.vaultLoading = false;
      renderApp();
    }
    return;
  }
  if ((action === 'vault-upload-snapshot' || action === 'vault-upload-branch') && st) {
    const label = document.getElementById('vault-label-input')?.value?.trim() || '';
    const isBranch = action === 'vault-upload-branch';
    const res = await mpClient.saveVaultSlot({
      state: st,
      campaignId: st.campaign?.id || '',
      label: label || (isBranch ? `平行时空 · ${st.scene?.title || '分支'}` : `手动快照 · rev #${st.revision || 0}`),
      branchName: isBranch ? (label || `分支-${new Date().toLocaleTimeString('zh-CN', { hour12: false })}`) : '',
      parentSlotId: st.syncMeta?.branchedFromSlotId || '',
      mode: isBranch ? 'branch' : 'snapshot',
    });
    ui.vaultSlots = await mpClient.listVaultSlots();
    showToast(isBranch ? `🌿 已上传为新平行时空分支（${res?.slot?.slotId || '成功'}）！` : '📸 已备份当前进度到云端存档库！');
    renderApp();
    return;
  }
  if (action === 'vault-download-slot') {
    const slotId = btn.dataset.slot;
    if (!slotId) return;
    const res = await mpClient.downloadVaultSlot(slotId);
    if (!res?.state) throw new Error('云端存档数据为空');
    const downloaded = res.state;
    downloaded.syncMeta = {
      ...(downloaded.syncMeta || {}),
      branchedFromSlotId: slotId,
      localOfflineDirty: false,
    };
    if (mpSnap.inRoom) await mpClient.leaveRoom();
    localState = saveStandaloneCampaign(downloaded, { bumpRevision: false, setActive: true });
    loadChatForCurrentCampaign(localState.campaign.id);
    ui.deskTab = 'overview';
    showToast(`⬇️ 已下载云端槽位《${localState.campaign.title}》(rev #${localState.revision}) 到手机离线开玩！`, 3800);
    renderApp();
    return;
  }
  if (action === 'vault-delete-slot') {
    const slotId = btn.dataset.slot;
    if (!slotId) return;
    await mpClient.deleteVaultSlot(slotId);
    ui.vaultSlots = await mpClient.listVaultSlots();
    showToast('🗑 已删除该云端槽位');
    renderApp();
    return;
  }

  // Multiplayer Conservative AI Autopilot & Away Digest
  if (action === 'mp-toggle-autopilot' && st) {
    const actorId = ui.viewerId || st.player?.id || 'pc';
    const currentlyOn = Boolean(st.autopilot?.[actorId]?.enabled);
    if (mpSnap.inRoom) {
      await mpClient.setRemoteAutopilot({ actorId, enabled: !currentlyOn, style: 'conservative' });
    } else {
      setActorAutopilotInApp(st, actorId, { enabled: !currentlyOn, style: 'conservative' });
      await persistActiveStateMutation(st, 'toggle-autopilot');
    }
    showToast(!currentlyOn ? '🤖 已开启离线保守 AI 托管（优先防御支援与保命）！' : '✅ 已关闭 AI 托管，恢复手动操控！');
    renderApp();
    return;
  }
  if (action === 'mp-show-away-digest' && st) {
    const actorId = ui.viewerId || st.player?.id || 'pc';
    ui.awayDigestData = mpSnap.inRoom
      ? await mpClient.consumeRemoteAwayDigest(actorId)
      : consumeAwayDigestInApp(st, actorId, { peek: true });
    ui.modal = 'away-digest';
    renderApp();
    return;
  }

  if (action === 'open-rename-modal') {
    ui.renameTargetCampaignId = btn.dataset.id || st?.campaign?.id || '';
    ui.modal = 'rename';
    renderApp();
    return;
  }
  if (action === 'submit-rename-campaign') {
    const targetId = btn.dataset.id || ui.renameTargetCampaignId || st?.campaign?.id || '';
    const title = document.getElementById('rename-title-input')?.value?.trim() || '';
    const episode = document.getElementById('rename-episode-input')?.value?.trim() || '';
    const edition = document.getElementById('rename-edition-input')?.value?.trim() || '';
    const tagline = document.getElementById('rename-tagline-input')?.value?.trim() || '';
    if (!title) throw new Error('请输入新的跑团主标题');
    if (mpSnap.inRoom && st && targetId === st.campaign?.id) {
      await mpClient.renameRemoteRoom({ title, episode, edition, tagline });
    } else {
      const renamed = renameStandaloneCampaign(targetId, { title, episode, edition, tagline });
      if (localState && localState.campaign?.id === targetId) localState = renamed;
    }
    ui.modal = null;
    showToast(`✏️ 已重命名为《${title}》！`);
    renderApp();
    return;
  }

  // World Map Dashboard & Dungeon Invite actions
  if (action === 'map-filter') {
    ui.mapZoneFilter = btn.dataset.zone || 'all';
    renderApp();
    return;
  }
  if (action === 'map-select-loc') {
    ui.selectedMapLocationId = btn.dataset.loc || '';
    renderApp();
    return;
  }
  if (action === 'map-travel' && st) {
    const destinationId = btn.dataset.loc;
    const res = mpSnap.inRoom
      ? await mpClient.submitRemoteMapAction({ subAction: 'travel', destinationId })
      : travelToLocationInApp(st, { destinationId });
    if (!mpSnap.inRoom) await persistActiveStateMutation(st, 'map-travel');
    ui.selectedMapLocationId = destinationId;
    ui.lastMapFeedback = res?.summary || res?.message || `已前往目标地点`;
    ui.lastMapPrompt = res?.followupPrompt || '';
    showToast(ui.lastMapFeedback.slice(0, 60));
    renderApp();
    return;
  }
  if (action === 'map-realm-jump' && st) {
    const realmId = btn.dataset.realm;
    const res = mpSnap.inRoom
      ? await mpClient.submitRemoteMapAction({ subAction: 'travel-realm', realmId, forceUnlock: true })
      : travelToRealmInApp(st, { realmId, forceUnlock: true });
    if (!mpSnap.inRoom) await persistActiveStateMutation(st, 'map-realm-jump');
    ui.selectedMapLocationId = st.worldMap?.currentLocationId || '';
    ui.lastMapFeedback = res?.summary || res?.message || `已跃迁至新位面`;
    ui.lastMapPrompt = res?.followupPrompt || '';
    showToast(ui.lastMapFeedback.slice(0, 60));
    renderApp();
    return;
  }
  if (action === 'map-explore' && st) {
    const locationId = btn.dataset.loc || st.worldMap?.currentLocationId;
    const res = mpSnap.inRoom
      ? await mpClient.submitRemoteMapAction({ subAction: 'explore', locationId })
      : exploreCurrentLocationInApp(st, { locationId });
    if (!mpSnap.inRoom) await persistActiveStateMutation(st, 'map-explore');
    ui.lastMapFeedback = res?.summary || res?.message || '已完成周边实地探索！';
    ui.lastMapPrompt = res?.followupPrompt || '';
    showToast(ui.lastMapFeedback.slice(0, 60));
    renderApp();
    return;
  }
  if (action === 'map-unlock-rumor' && st) {
    const locationId = btn.dataset.loc;
    const res = mpSnap.inRoom
      ? await mpClient.submitRemoteMapAction({ subAction: 'unlock-location', locationId, reason: '实地查证传闻' })
      : applyWorldMapActionInApp(st, { subAction: 'unlock-location', locationId, reason: '实地查证传闻' });
    if (!mpSnap.inRoom) await persistActiveStateMutation(st, 'map-unlock');
    ui.mapZoneFilter = 'all';
    ui.selectedMapLocationId = locationId;
    ui.lastMapFeedback = res?.summary || res?.message || '已驱散迷雾并解锁新地点！';
    ui.lastMapPrompt = res?.followupPrompt || '';
    showToast(ui.lastMapFeedback.slice(0, 60));
    renderApp();
    return;
  }
  if (action === 'map-rest-home' && st) {
    const res = mpSnap.inRoom
      ? await mpClient.submitRemoteMapAction({ subAction: 'rest-home', actorId: 'pc' })
      : restAtHomeInApp(st, { actorId: 'pc' });
    if (!mpSnap.inRoom) await persistActiveStateMutation(st, 'map-rest-home');
    ui.selectedMapLocationId = st.worldMap?.currentLocationId || '';
    ui.lastMapFeedback = res?.summary || res?.message || '已返回住处休整，状态回满！';
    ui.lastMapPrompt = res?.followupPrompt || '';
    showToast(ui.lastMapFeedback.slice(0, 60));
    renderApp();
    return;
  }
  if (action === 'map-loc-action' && st) {
    const locationId = btn.dataset.loc;
    const actionId = btn.dataset.act;
    const res = mpSnap.inRoom
      ? await mpClient.submitRemoteMapAction({ subAction: 'location-action', locationId, actionId })
      : performLocationActionInApp(st, { locationId, actionId });
    if (!mpSnap.inRoom) await persistActiveStateMutation(st, 'map-loc-action');
    ui.lastMapFeedback = res?.summary || res?.error || '地点深度交互完成！';
    ui.lastMapPrompt = res?.followupPrompt || '';
    showToast(ui.lastMapFeedback.slice(0, 60));
    renderApp();
    return;
  }
  if (action === 'map-invite-companion' && st) {
    const targetActorId = btn.dataset.target;
    const destinationId = btn.dataset.loc;
    const payload = {
      subAction: 'invite-dungeon',
      targetActorId,
      destinationId,
      approach: ui.mapInviteApproach,
      goldOffer: ui.mapInviteApproach === 'reward' ? ui.mapInviteGoldOffer : 0,
    };
    const res = mpSnap.inRoom
      ? await mpClient.submitRemoteMapAction(payload)
      : inviteCompanionToDungeonInApp(st, payload);
    if (!mpSnap.inRoom) await persistActiveStateMutation(st, 'map-invite');
    ui.lastMapFeedback = res?.responseLine || res?.summary || (res?.accepted ? '同伴欣然应允同行！' : '同伴婉拒了邀约。');
    ui.lastMapPrompt = res?.followupPrompt || '';
    showToast(`${res?.accepted ? '✅' : '⚠️'} ${ui.lastMapFeedback.slice(0, 60)}`);
    renderApp();
    return;
  }
  if (action === 'map-enter-dungeon' && st) {
    const destinationId = btn.dataset.loc;
    const res = mpSnap.inRoom
      ? await mpClient.submitRemoteMapAction({ subAction: 'enter-dungeon', destinationId })
      : enterDungeonInApp(st, destinationId);
    if (!mpSnap.inRoom) await persistActiveStateMutation(st, 'map-enter-dungeon');
    ui.selectedMapLocationId = destinationId;
    ui.lastMapFeedback = res?.summary || '已率领远征队踏入副本！留守同伴已触发平行视角动态。';
    ui.lastMapPrompt = res?.followupPrompt || '';
    showToast(ui.lastMapFeedback.slice(0, 60));
    renderApp();
    return;
  }
  if (action === 'map-return-base' && st) {
    const res = mpSnap.inRoom
      ? await mpClient.submitRemoteMapAction({ subAction: 'return-base' })
      : returnToBaseInApp(st);
    if (!mpSnap.inRoom) await persistActiveStateMutation(st, 'map-return-base');
    ui.selectedMapLocationId = st.worldMap?.currentLocationId || '';
    ui.lastMapFeedback = res?.summary || '已安全返回据点！';
    ui.lastMapPrompt = res?.followupPrompt || '';
    showToast(ui.lastMapFeedback.slice(0, 60));
    renderApp();
    return;
  }
  if (action === 'map-send-feedback-gm' && ui.lastMapPrompt) {
    const prompt = ui.lastMapPrompt;
    ui.lastMapPrompt = '';
    await triggerLocalAiGmTurn(prompt, { pushToMpRoom: mpSnap.inRoom && mpSnap.isHost });
    return;
  }

  if (action === 'delete-save') {
    const targetId = btn.dataset.id;
    if (!targetId) return;
    if (typeof window.confirm === 'function' && !window.confirm('确认彻底删除该跑团存档吗？（删除前建议先分享导出备份）')) {
      return;
    }
    const cat = deleteStandaloneCampaign(targetId);
    localState = cat.activeCampaignId ? getStandaloneCampaign(cat.activeCampaignId) : null;
    loadChatForCurrentCampaign(localState?.campaign?.id || '');
    showToast('🗑 已删除跑团存档');
    renderApp();
    return;
  }
  if (action === 'rollback-scene' && st) {
    if (mpSnap.inRoom) {
      await mpClient.manageRemoteScene({ subAction: 'rollback-scene' });
      showToast('⏪ 已撤回云端房间本幕场景，回退至上一拍！');
      renderApp();
      return;
    }
    const res = rollbackStandaloneScene(st.campaign?.id);
    localState = res.state;
    showToast(`⏪ 已撤回本幕，恢复至「${res.restoredSceneTitle}」！`);
    renderApp();
    return;
  }
  if (action === 'del-entry' && st) {
    const kind = btn.dataset.kind;
    const seq = btn.dataset.seq !== undefined ? Number(btn.dataset.seq) : undefined;
    const id = btn.dataset.id || undefined;
    const title = btn.dataset.title || undefined;
    if (mpSnap.inRoom) {
      await mpClient.manageRemoteScene({
        subAction: `delete-${kind}`,
        seq,
        id,
        title,
      });
      showToast('🗑 已删除该条记录');
      renderApp();
      return;
    }
    deleteStandaloneEntry(st, { kind, seq, id, title });
    await persistActiveStateMutation(st, 'delete-entry');
    showToast('🗑 已删除该条记录');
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
        try {
          const remoteRes = await mpClient.submitRemoteManualRoll({
            abilityCardId,
            assistActorId,
            ...(adhocLabel ? { label: adhocLabel } : {}),
            ...(Number.isFinite(adhocDc) ? { dc: adhocDc } : {}),
          });
          return remoteRes.roll || remoteRes.state?.lastManualRoll;
        } catch (err) {
          if (!isNetworkUnreachableError(err)) throw err;
        }
      }
      const activeSt = getActiveRawState();
      const res = performPlayerManualRoll(activeSt, {
        abilityCardId,
        assistActorId,
        ...(!activeSt.pendingRoll && adhocLabel ? { label: adhocLabel } : {}),
        ...(!activeSt.pendingRoll && Number.isFinite(adhocDc) ? { dc: adhocDc } : {}),
      });
      await persistActiveStateMutation(activeSt, 'manual-roll');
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

  // Per-Character Personal Shop, Cards, Skills, Duration & NG+
  if (action === 'switch-char-shop') {
    ui.activeShopActorId = btn.dataset.actor || 'pc';
    renderApp();
    return;
  }
  if (action === 'shop-buy' && st) {
    const id = btn.dataset.id;
    const actorId = btn.dataset.actor || ui.activeShopActorId || 'pc';
    await mutatePlayerSystemWithRemoteSupport(
      { type: 'shop-buy', itemId: id, actorId },
      (s) => buyFromCharacterPersonalShop(s, id, actorId),
      '🛍 购买成功，已收入随身背包！',
    );
    return;
  }
  if (action === 'shop-refresh' && st) {
    const trigger = btn.dataset.trigger || 'cooldown-gold';
    const actorId = ui.activeShopActorId || 'pc';
    await mutatePlayerSystemWithRemoteSupport(
      { type: 'shop-refresh', actorId, trigger },
      (s) => refreshCharacterPersonalShop(s, { actorId, trigger }),
      '🔄 该角色的专属货架已完成补货！',
    );
    return;
  }
  if (action === 'dir-force-restock' && st) {
    await mutatePlayerSystemWithRemoteSupport(
      { type: 'shop-refresh', actorId: 'all', trigger: 'admin-force' },
      (s) => {
        for (const o of listShopOwners(s)) {
          refreshCharacterPersonalShop(s, { actorId: o.actorId, trigger: 'admin-force' });
        }
      },
      '⚡ 已强制为全队所有角色的专属商店刷新补货！',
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
    const actorId = ui.activeShopActorId || 'pc';
    await mutatePlayerSystemWithRemoteSupport(
      { type: 'deck-draw', deckType: deck, actorId },
      (s) => {
        EconomyMod.drawCard(s, deck, 1);
        grantCardRefreshChargeOnDraw(s, actorId);
      },
      '🎴 抽卡入库！同时解锁了 1 次「🃏 得卡共鸣商店刷新」！',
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
  if (action === 'verify-sheet' && st) {
    const actorId = btn.dataset.actor;
    const aspect = document.getElementById(`verify-aspect-${actorId}`)?.value || 'items';
    const skillId = document.getElementById(`verify-skill-${actorId}`)?.value || '';
    if (mpSnap.inRoom && !mpSnap.isHost) {
      const remoteRes = await mpClient.submitRemotePlayerAction({
        type: 'verify-sheet',
        actorId,
        aspect,
        skillId,
      });
      ui.lastVerifyResultByActor[actorId] = remoteRes.result || remoteRes;
      showToast(remoteRes.result?.message || remoteRes.summary || '已完成技能验真');
      renderApp();
      return;
    }
    const res = verifyCompanionSheetInApp(st, { actorId, aspect, skillId });
    ui.lastVerifyResultByActor[actorId] = res;
    await persistActiveStateMutation(st, 'verify-sheet');
    showToast(res.message || '技能验真完成');
    renderApp();
    return;
  }
  if (action === 'confront-verify') {
    const actorId = btn.dataset.actor;
    const prompt = ui.lastVerifyResultByActor[actorId]?.promptForGm;
    if (prompt) {
      await triggerLocalAiGmTurn(prompt, { pushToMpRoom: mpSnap.inRoom && mpSnap.isHost });
    }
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
  if (action === 'advance-stage-chapter' && st) {
    const res = advanceStandaloneStageOrChapter(st);
    await persistActiveStateMutation(st, 'advance-stage');
    if (res.finishedSprint && res.scoreboard) {
      ui.latestScoreboard = res.scoreboard;
      ui.modal = 'scoreboard';
    }
    showToast(res.summary || '已推进关卡/章节！');
    renderApp();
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
    showToast(evt?.triggeredEvent ? `⚡ 触发突发事件：《${evt.triggeredEvent.title}》` : '⚡ 已抽取突发事件');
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

  // Dynamic Hybrid Sync & Multiplayer actions
  if (action === 'mp-connect') {
    const url = document.getElementById('mp-server-url')?.value || '';
    const nick = document.getElementById('mp-nickname')?.value || '';
    ui.mpLoading = true;
    renderApp();
    try {
      await mpClient.testAndConnect(url, nick);
      const [rooms, slots] = await Promise.all([
        mpClient.listRooms().catch(() => []),
        mpClient.listVaultSlots().catch(() => []),
      ]);
      ui.mpRoomsList = rooms;
      ui.vaultSlots = slots;
      const snapAfter = mpClient.getSnapshot();
      if (!snapAfter.inRoom && slots.length > 0) {
        showToast(`✅ 已连接服务器！发现 ${slots.length} 个云端存档槽位，可一键下载开玩！`, 3800);
      } else if (!snapAfter.inRoom) {
        showToast('✅ 已连接云端服务器！');
      }
    } finally {
      ui.mpLoading = false;
      renderApp();
    }
    return;
  }
  if (action === 'mp-reconnect-now') {
    ui.mpLoading = true;
    renderApp();
    try {
      await mpClient.reconnectAndSyncNow();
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
    const baseState = localState || launchPresetCampaign(getDefaultPresetId());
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
    const baseState = localState || launchPresetCampaign(getDefaultPresetId());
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
  if (action === 'mp-delete-room') {
    if (typeof window.confirm === 'function' && !window.confirm('确认彻底删除该服务端跑团房间吗？')) {
      return;
    }
    await mpClient.deleteRemoteRoom();
    showToast('🗑 已删除服务端跑团房间并切回本机模式');
    renderApp();
    return;
  }
  if (action === 'mp-leave') {
    await mpClient.leaveRoom();
    showToast('已退出云端房间，切回纯本地运行');
    return;
  }
}

/* -------------------------------------------------------------------------- */
/* App Bootstrap                                                              */
/* -------------------------------------------------------------------------- */

async function bootstrap() {
  getAppInfo();
  applyAppearanceToDom();
  localState = getStandaloneCampaign();
  if (!localState) {
    const presets = listBuiltInPresets();
    const defaultId = getDefaultPresetId();
    const first = presets.find((p) => p.id === defaultId) || presets[0];
    if (first) {
      localState = launchPresetCampaign(first.id);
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
