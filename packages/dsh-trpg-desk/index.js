/**
 * 跑团台 v2.3.0 · Host half (@local/dsh-trpg-desk)
 *
 * - 给 AI GM 暴露 trpg_status / trpg_roll / trpg_update 三个全景工具（作用于当前活跃团）
 * - 默认存档目录为 ~/.dsh/trpg-data（可通过 config.statePath、config.dataDir 或环境变量覆盖）
 * - 集成 28 套内置标准剧本库（/dsh-trpg/presets & /dsh-trpg/campaigns/from-preset）与 `+` AI 自适应创世
 * - 集成全景导演配置（/dsh-trpg/director）、密码保护导演模式（/dsh-trpg/director-auth）、
 *   活态世界 NPC 支线与易物看板（/dsh-trpg/npcs）、双层真伪感知账本（/dsh-trpg/perceived）、
 *   手动可视化检定（/dsh-trpg/roll-manual）、经济商城（/dsh-trpg/shop）、卡牌与幸运工具（/dsh-trpg/cards）、技能成长（/dsh-trpg/skills）
 * - 严格执行默认游玩模式视角隔离（GET /dsh-trpg/state 仅在通过导演 PIN 鉴权后才开放导演全知视图）
 * - 顶部原生 DSH 模型供应商选择与「关闭深度思考」极速模式（每次唤醒 GM 前自动强制生效）
 * - 多人联机客户端、房主代主持同步桥、保守 AI 托管与离线摘要（/dsh-trpg/mp/*）
 * - 一键 GitHub Releases 在线自更新（/dsh-trpg/update/check & /dsh-trpg/update/apply）
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  addRollSummary,
  adjustPerceivedVital,
  advanceBossClock,
  advanceCampaignStage,
  allocateSkillPoint,
  applyDeceptionState,
  applyDirectorPreset,
  applySquadSplitState,
  applyUpdate,
  atomicWriteJson,
  buildStatus,
  buyShopItem,
  compileDirectorSystemPrompt,
  computeRunScoreboard,
  consumeAwayDigest,
  createPendingRoll,
  discardPoker,
  drawCard,
  drawFortuneStick,
  drawPoker,
  ensureNpcBoard,
  ensurePartyDossiers,
  ensurePerceivedLedger,
  ensureRichSystems,
  ensureTraitsWerewolfLoaded,
  ensureWorldMapLoaded,
  executeWorldMapActionSync,
  flipCoin,
  getTraitsWerewolfSync,
  getWorldMapSync,
  grantProgression,
  hydrateCampaignState,
  interactWithNpc,
  manageSceneState,
  maybePersistYunjinUpgrade,
  normalizeDirectorConfig,
  playCard,
  projectPlayerState,
  readState,
  recordChoice,
  refreshShop,
  registerCustomEventState,
  resetDeck,
  resetRunKeepEndings,
  resolveManualRoll,
  resolvePokerDuelState,
  reviveOrRecallCharacter,
  rollAndRecord,
  rollRandomEventIfDue,
  sellInventoryItem,
  setActorAutopilot,
  setCurrencyPreset,
  setDirectorPin,
  shufflePoker,
  spinCrisisWheel,
  toggleEquipItem,
  updatePerceivedSheet,
  upsertNpc,
  useInventoryItem,
  verifyCompanionSheetState,
  verifyDirectorPin,
  writeState,
} from './engine.js';
import {
  buildWorldReforgePrompt,
  createCampaign,
  createCustomForgedCampaign,
  createPresetCampaign,
  createWizardCampaign,
  deleteCampaign,
  ensureCatalog,
  getActiveCampaign,
  getActiveCampaignId,
  getCampaignStatePath,
  getDefaultWorldPresetId,
  listCampaigns,
  listWorldPresets,
  renameCampaign,
  setActiveCampaignId,
} from './campaigns.js';
import { createMultiplayerHost } from './mp-host.js';
import { createModelConfigManager } from './model-config.js';
import { applyPluginUpdate, checkPluginUpdate } from './updater.js';

export const inject = ['tools', 'systemPrompt', 'webServer', 'agents', 'skills'];

const PLUGIN_ROOT_DIR = path.dirname(fileURLToPath(import.meta.url));

function resolveDefaultHomeDir(env = process.env) {
  let home = '';
  try {
    home = os.homedir();
  } catch {
    home = '';
  }
  return home || (env && (env.HOME || env.USERPROFILE)) || '.';
}

export function isDirectoryWritable(dirPath) {
  try {
    fs.mkdirSync(dirPath, { recursive: true });
    const probe = path.join(dirPath, `.dsh-trpg-probe-${process.pid}-${Date.now()}`);
    fs.writeFileSync(probe, 'ok', 'utf8');
    fs.unlinkSync(probe);
    return true;
  } catch {
    return false;
  }
}

/**
 * 跑团存档目录解析优先级（兼容桌面端、Linux 服务端、Android APK 沙盒、Termux/PRoot）：
 * 1. config.statePath（或 config.dataDir）显式指定
 * 2. process.env.DSH_TRPG_DATA_DIR
 * 3. process.env.DSH_HOME ? path.join(DSH_HOME, 'trpg-data') : path.join(homedir || HOME || '.', '.dsh', 'trpg-data')
 * 4. 若目标目录在 Android APK 沙盒中只读不可写，自动回退到插件本地 ./data 或 os.tmpdir()/dsh-trpg-data
 */
export function resolveDataPaths(config = {}, env = process.env) {
  const checkWritable = typeof config.isWritable === 'function' ? config.isWritable : isDirectoryWritable;

  if (typeof config.statePath === 'string' && config.statePath.trim()) {
    const configured = config.statePath.trim();
    const statePath = path.isAbsolute(configured) ? path.normalize(configured) : path.resolve(configured);
    const dataDir = path.dirname(statePath);
    return { dataDir, statePath, source: 'config.statePath' };
  }

  if (typeof config.dataDir === 'string' && config.dataDir.trim()) {
    const dataDir = path.resolve(config.dataDir.trim());
    return { dataDir, statePath: path.join(dataDir, 'campaign.json'), source: 'config.dataDir' };
  }

  let preferredDir = '';
  let preferredSource = 'homedir';
  if (env && typeof env.DSH_TRPG_DATA_DIR === 'string' && env.DSH_TRPG_DATA_DIR.trim()) {
    preferredDir = path.resolve(env.DSH_TRPG_DATA_DIR.trim());
    preferredSource = 'env.DSH_TRPG_DATA_DIR';
  } else if (env && typeof env.DSH_HOME === 'string' && env.DSH_HOME.trim()) {
    preferredDir = path.join(path.resolve(env.DSH_HOME.trim()), 'trpg-data');
    preferredSource = 'env.DSH_HOME';
  } else {
    const home = resolveDefaultHomeDir(env);
    preferredDir = path.join(path.resolve(home), '.dsh', 'trpg-data');
  }

  if (checkWritable(preferredDir)) {
    return {
      dataDir: preferredDir,
      statePath: path.join(preferredDir, 'campaign.json'),
      source: preferredSource,
    };
  }

  const fallbacks = Array.isArray(config.fallbackDataDirs) && config.fallbackDataDirs.length > 0
    ? config.fallbackDataDirs.map((d) => path.resolve(d))
    : [
      path.join(PLUGIN_ROOT_DIR, 'data'),
      path.join(os.tmpdir(), 'dsh-trpg-data'),
    ];

  for (const candidate of fallbacks) {
    if (checkWritable(candidate)) {
      return {
        dataDir: candidate,
        statePath: path.join(candidate, 'campaign.json'),
        source: 'sandbox-fallback',
      };
    }
  }

  const tmpFallback = path.join(os.tmpdir(), 'dsh-trpg-data');
  return {
    dataDir: tmpFallback,
    statePath: path.join(tmpFallback, 'campaign.json'),
    source: 'tmpdir-fallback',
  };
}

export const DEFAULT_DATA_DIR = path.join(path.resolve(resolveDefaultHomeDir()), '.dsh', 'trpg-data');
export const DEFAULT_STATE_PATH = path.join(DEFAULT_DATA_DIR, 'campaign.json');

export const STATE_ENDPOINT = '/dsh-trpg/state';
export const CHOICE_ENDPOINT = '/dsh-trpg/choose';
export const CAMPAIGNS_ENDPOINT = '/dsh-trpg/campaigns';
export const CAMPAIGN_CREATE_ENDPOINT = '/dsh-trpg/campaigns/create';
export const CAMPAIGN_WIZARD_ENDPOINT = '/dsh-trpg/campaigns/wizard';
export const CAMPAIGN_FROM_PRESET_ENDPOINT = '/dsh-trpg/campaigns/from-preset';
export const CAMPAIGN_ACTIVATE_ENDPOINT = '/dsh-trpg/campaigns/activate';
export const CAMPAIGN_RENAME_ENDPOINT = '/dsh-trpg/campaigns/rename';
export const CAMPAIGN_DELETE_ENDPOINT = '/dsh-trpg/campaigns/delete';
export const SCENE_MANAGE_ENDPOINT = '/dsh-trpg/scene-manage';
export const PRESETS_ENDPOINT = '/dsh-trpg/presets';
export const DIRECTOR_ENDPOINT = '/dsh-trpg/director';
export const DIRECTOR_AUTH_ENDPOINT = '/dsh-trpg/director-auth';
export const MANUAL_ROLL_ENDPOINT = '/dsh-trpg/roll-manual';
export const SHOP_ENDPOINT = '/dsh-trpg/shop';
export const CARDS_ENDPOINT = '/dsh-trpg/cards';
export const SKILLS_ENDPOINT = '/dsh-trpg/skills';
export const VERIFY_SHEET_ENDPOINT = '/dsh-trpg/verify-sheet';
export const TRAITS_ENDPOINT = '/dsh-trpg/traits';
export const SOCIAL_ENDPOINT = '/dsh-trpg/social';
export const MAP_ENDPOINT = '/dsh-trpg/map';
export const NPCS_ENDPOINT = '/dsh-trpg/npcs';
export const PERCEIVED_ENDPOINT = '/dsh-trpg/perceived';
export const MODEL_CONFIG_ENDPOINT = '/dsh-trpg/model-config';
export const CONFIG_EXPORT_ENDPOINT = '/dsh-trpg/config/export';
export const CONFIG_IMPORT_ENDPOINT = '/dsh-trpg/config/import';
export const UPDATE_CHECK_ENDPOINT = '/dsh-trpg/update/check';
export const UPDATE_APPLY_ENDPOINT = '/dsh-trpg/update/apply';
export const VAULT_ENDPOINT = '/dsh-trpg/vault';
export const VAULT_UPLOAD_ENDPOINT = '/dsh-trpg/vault/upload';
export const VAULT_DOWNLOAD_ENDPOINT = '/dsh-trpg/vault/download';
export const VAULT_DELETE_ENDPOINT = '/dsh-trpg/vault/delete';
export const FONT_ENDPOINT = '/dsh-trpg/font/maple';

export const MP_STATUS_ENDPOINT = '/dsh-trpg/mp/status';
export const MP_CONNECT_ENDPOINT = '/dsh-trpg/mp/connect';
export const MP_RESYNC_ENDPOINT = '/dsh-trpg/mp/resync';
export const MP_CREATE_ROOM_ENDPOINT = '/dsh-trpg/mp/create-room';
export const MP_JOIN_ROOM_ENDPOINT = '/dsh-trpg/mp/join-room';
export const MP_LEAVE_ROOM_ENDPOINT = '/dsh-trpg/mp/leave-room';
export const MP_CLAIM_ENDPOINT = '/dsh-trpg/mp/claim';
export const MP_SUBMIT_ENDPOINT = '/dsh-trpg/mp/submit';
export const MP_SETTLE_ENDPOINT = '/dsh-trpg/mp/settle';
export const MP_MODE_ENDPOINT = '/dsh-trpg/mp/mode';
export const MP_TRANSFER_HOST_ENDPOINT = '/dsh-trpg/mp/transfer-host';
export const MP_AUTOPILOT_ENDPOINT = '/dsh-trpg/mp/autopilot';
export const MP_AWAY_DIGEST_ENDPOINT = '/dsh-trpg/mp/away-digest';

const STATUS_VIEWS = [
  'overview',
  'player',
  'party',
  'gm_secrets',
  'director',
  'economy',
  'skills',
  'blueprint',
  'clues',
  'log',
  'rolls',
  'choices',
  'full',
];

function textOutput(value) {
  return [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value) }];
}

function makeTextTool(definition) {
  return {
    ...definition,
    host: 'independent',
    output: {
      schema: { type: 'string' },
      render: (_args, value) => textOutput(value),
    },
  };
}

function makeStatusTool(resolveActiveCampaign, rememberAgent) {
  return makeTextTool({
    name: 'trpg_status',
    description:
      '读取当前跑团（跑团台当前活跃团）的持久存档。用户说“开始/继续/看看跑团”，或你需要确认当前场景、角色状态、线索、同伴隐藏底牌与结局骨架时，先调用它。view=overview（默认）返回摘要；player 返回主角完整卡；party 返回同队完整卡；gm_secrets 返回仅主持人可见的底牌档案秘密（hiddenSecrets.truth）、真实阵营与 6 大结局条件；director 返回导演规则配置；economy 返回钱包商城背包与手牌；skills 返回等级与技能树；blueprint 返回多结局骨架；clues/log/rolls/choices 返回对应分册；full 返回完整 JSON。',
    parameters: {
      type: 'object',
      properties: {
        view: {
          type: 'string',
          enum: STATUS_VIEWS,
          description: '要读取的视图，默认 overview。',
        },
        limit: {
          type: 'integer',
          description: 'view=log 或 rolls 时返回的最后 N 条；默认 20，最多 100。',
        },
      },
      additionalProperties: false,
    },
    async execute(args, exec) {
      rememberAgent(exec && exec.agent);
      const active = resolveActiveCampaign();
      if (!active) {
        return '当前还没有任何跑团存档。请提示玩家打开左侧「跑团台」面板，从 20 套内置剧本库一键开玩，或用 AI 自适应创世 / 四步创团向导新建跑团。';
      }
      const safeArgs = args && typeof args === 'object' ? args : {};
      return buildStatus(active.statePath, safeArgs);
    },
  });
}

function makeRollTool(resolveActiveCampaign, rememberAgent, onAfterMutation) {
  return makeTextTool({
    name: 'trpg_roll',
    description:
      '发起一次检定或掷骰。在默认手动检定模式（directorConfig.rollConfig.triggerMode="manual"）下，调用本工具会在玩家「总览」面板生成一个可视化待定检定（pendingRoll，自动匹配玩家技能/装备/身份加成），请停在悬念瞬间等待玩家亲手点击掷骰确认结果！若在全自动模式或显式传 forceAuto:true，则立即在后台掷出点数并记入骰点记录。expression 例：1d20、1d20+4、2d6、1d100。',
    parameters: {
      type: 'object',
      properties: {
        expression: { type: 'string', description: '骰式，如 1d20、1d20+5、2d6+2、1d100。默认 1d20。' },
        dc: { type: 'integer', description: '目标值 DC；提供后会判定成功/失败。' },
        actor: { type: 'string', description: '掷骰者。默认当前主角；也可以填队友或其他角色名。' },
        label: { type: 'string', description: '这次检定的名字，如“说服检定”“潜行突袭”或“破译古碑”。' },
        skillId: { type: 'string', description: '可选：指定关联的技能树技能 ID（不填也会按 label 自动匹配）。' },
        mode: {
          type: 'string',
          enum: ['normal', 'advantage', 'disadvantage'],
          description: '正常/优势/劣势。默认 normal。',
        },
        stakesSuccess: { type: 'string', description: '可选：检定成功时的预期收益提示（展示在玩家掷骰面板）。' },
        stakesFail: { type: 'string', description: '可选：检定失败时的潜在风险提示（展示在玩家掷骰面板）。' },
        reason: { type: 'string', description: '可选：发起检定的情境原因。' },
        forceAuto: { type: 'boolean', description: '仅在纯NPC暗骰或非玩家直接检定时传 true 强制后台自动掷骰；玩家检定请保持 false/省略。' },
      },
      required: ['expression'],
      additionalProperties: false,
    },
    async execute(args, exec) {
      rememberAgent(exec && exec.agent);
      const active = resolveActiveCampaign();
      if (!active) {
        throw new Error('当前还没有创建任何跑团，请先在「跑团台」面板创建跑团。');
      }
      const result = rollAndRecord(active.statePath, args && typeof args === 'object' ? args : {});
      await onAfterMutation(active.id, result.state, 'gm-roll');
      return addRollSummary(result);
    },
  });
}

function makeUpdateTool(resolveActiveCampaign, rememberAgent, onAfterMutation) {
  return makeTextTool({
    name: 'trpg_update',
    description:
      '修改当前跑团的持久存档（自动递增修订号并备份）。一次做一项 action：\n'
      + '- scene：更新当前场景。choices 最多 7 个；若 choices 非空，必须同时提供 context（正式跑团剧场分镜体：【GM 场面】+【角色名 · 神态】「台词」）与等长 choiceContexts；强烈建议同步提供 partyBeats 数组（[{actorId,name,mood,action,line,relationHint}]）呈现在场同伴自主行动！可附带 goldDelta/xpDelta/skillPointsDelta/doomDelta 结算阶段奖励。\n'
      + '- character：创建或更新主角(actor="pc")或同伴(actor="ally-1" 或姓名)。支持 create:true、hp/qi/maxHp/maxQi/hpDelta/qiDelta、customStats、attributes、publicRole、faction、hiddenSecrets([{category,hint,truth,revealed:false}])、同伴感情线 affinityDelta/trustDelta/romanceStage/addMemory、以及遵循世界观复活法则的 lifeStatus("active"|"incapacitated"|"mia_exited"|"turned_hostile"|"dead") 与 revive/recall:true。\n'
      + '- reveal：当玩家通过试探/调查/检定揭开同伴或NPC的隐藏秘密时调用（传 actor 与 secretId 或 truth + newPublicRole），正式解锁底牌档案！\n'
      + '- update_perceived：当玩家在对话中向同伴/NPC打听属性、物品、实力时（无论对方说真话还是撒谎），将对方声称的信息写入 perceivedBy 感知层，游玩模式面板与演算只以感知层为准！\n'
      + '- npc：新增/更新活态世界 NPC，或结算与 NPC 的闲聊/易物/情报/切磋/支线互动（不强推主线）。\n'
      + '- trait_draft：为角色触发局中三选一词条觉醒抽卡（subAction="draw" / "reroll" / "claim"）。\n'
      + '- autopilot：为暂离联机队友开启/关闭保守 AI 托管或写入离线摘要。\n'
      + '- blueprint：更新 6 大多结局剧本骨架的路线进度 routeBranches 或结局收敛度 convergenceDelta（如 {heroic:10, bond:15}）。\n'
      + '- economy：发放/扣除货币 goldDelta、tokenDelta、经验 xpDelta、技能点 skillPointsDelta、赐予物品 grantItem、抽取卡牌 drawDeck("identity"|"ability"|"item"|"poker")、推进大Boss doomDelta/bossWeakness。\n'
      + '- forge_world：动态锻造自定义世界的专属 worldFramework（attributesSchema、vitalsSchema、economyPreset、skillTreePreset、cardsPreset、blueprint、directorOverrides）。\n'
      + '- clue / clock / flag / log / ending：更新线索簿、倒计时、旗标、战报或标记本话完结（ending 可传 endingKey 点亮 6 大结局图鉴）。',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: [
            'log',
            'scene',
            'character',
            'clue',
            'clock',
            'flag',
            'reveal',
            'blueprint',
            'economy',
            'forge_world',
            'squad_split',
            'deception',
            'register_event',
            'social_skill',
            'map_action',
            'update_perceived',
            'npc',
            'trait_draft',
            'autopilot',
            'director',
            'ending',
          ],
          description: '这次要做的操作。',
        },
        text: { type: 'string', description: 'action=log 或 ending 的正文。' },
        title: { type: 'string', description: 'log/scene/clue/ending 的标题。' },
        kind: { type: 'string', description: 'action=log 的类别：opening、scene、event、clue、choice、battle、note、ending 等。' },
        id: { type: 'string', description: 'action=scene 的场景 id（可选）。' },
        act: { type: 'string', description: 'action=scene 的幕名，如“第一幕”。' },
        summary: { type: 'string', description: 'action=scene 的局面描述。' },
        goal: { type: 'string', description: 'action=scene 的当前目标。' },
        state: { type: 'string', description: 'action=scene 的场景状态，如“进行中”“已解决”。' },
        choices: {
          type: 'array',
          items: { type: 'string' },
          description: 'action=scene 的 1–7 个可选行动；是整组替换。',
        },
        selectionMode: {
          type: 'string',
          enum: ['single', 'multiple'],
          description: 'action=scene：single=单选（默认）；multiple=可复选。',
        },
        context: {
          type: 'string',
          description: 'action=scene：本幕完整上下文（采用【GM 场面】与【角色名 · 神态】「台词」剧场分镜体）。choices 非空时必填。',
        },
        choiceContexts: {
          type: 'array',
          items: { type: 'string' },
          description: 'action=scene：与 choices 一一对应的依据/提示，等长且非空。choices 非空时必填。',
        },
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
          description: 'action=scene：在场同伴本拍的自主微行动与台词反应列表。',
        },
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
          description: 'action=scene：多视角平行旁白（展示此时留守或位于地图其他地点的同伴自主动态）。',
        },
        actor: { type: 'string', description: 'action=character 或 reveal 的目标：pc（主角），或同队成员的名字 / id。' },
        name: { type: 'string', description: 'action=character：创建或更新角色姓名。' },
        role: { type: 'string', description: 'action=character：身份/职业。' },
        publicRole: { type: 'string', description: 'action=character：对玩家公开的表象身份。' },
        faction: { type: 'string', description: 'action=character/reveal：角色阵营（ally/neutral-recruitable/unrecruitable-rival/undercover-traitor/hostile）。' },
        path: { type: 'string', description: 'action=character：流派 / 专精路线。' },
        school: { type: 'string', description: 'action=character：学院/组织/出身。' },
        hp: { type: 'number' },
        qi: { type: 'number' },
        maxHp: { type: 'number' },
        maxQi: { type: 'number' },
        hpDelta: { type: 'number' },
        qiDelta: { type: 'number' },
        guard: { type: 'number' },
        resolve: { type: 'number' },
        realm: { type: 'string' },
        status: { type: 'string' },
        lifeStatus: {
          type: 'string',
          enum: ['active', 'incapacitated', 'mia_exited', 'turned_hostile', 'dead'],
          description: 'action=character：生命与在队状态（受世界观 resurrectionLaw 严格约束）。',
        },
        revive: { type: 'boolean', description: 'action=character：尝试复活或召回离队/阵亡同伴（现实无复活法则下禁止复活 dead，但可召回 mia_exited）。' },
        recall: { type: 'boolean', description: 'action=character：召回失踪暂离（mia_exited）同伴。' },
        payHubCost: { type: 'boolean', description: 'action=character：在主神/中枢兑换复活法则下支付货币复活。' },
        affinityDelta: { type: 'number', description: 'action=character：同伴好感度增减（例如 +8 或 -5）。' },
        trustDelta: { type: 'number', description: 'action=character：同伴信赖度增减（例如 +10）。' },
        romanceStage: { type: 'string', description: 'action=character：感情阶段（初识/熟稔/在意/暧昧拉扯/心意相通/生死挚友/微妙修罗场）。' },
        addMemory: { type: 'string', description: 'action=character：为同伴写入一条「记住的瞬间」羁绊回忆。' },
        hiddenSecrets: {
          type: 'array',
          items: { type: 'object' },
          description: 'action=character：底牌档案隐藏秘密数组 [{id, category, hint, truth, revealed:false}]。',
        },
        secretId: { type: 'string', description: 'action=reveal：要揭晓的秘密 ID。' },
        truth: { type: 'string', description: 'action=reveal：正式揭晓的真实底牌内容。' },
        newPublicRole: { type: 'string', description: 'action=reveal：揭晓秘密后更新的新公开身份。' },
        conditions: { type: 'array', items: { type: 'string' } },
        tags: { type: 'array', items: { type: 'string' } },
        skills: { type: 'array', items: { type: 'string' } },
        attributes: { type: 'object', description: 'action=character：角色属性字典。' },
        note: { type: 'string' },
        create: { type: 'boolean' },
        quote: { type: 'string' },
        customStats: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              key: { type: 'string' },
              label: { type: 'string' },
              value: { type: 'number' },
              max: { type: 'number' },
              hp: { type: 'boolean' },
            },
          },
        },
        pages: { type: 'array', items: { type: 'string' } },
        addItem: { type: 'string' },
        removeItem: { type: 'string' },
        detail: { type: 'string' },
        value: {},
        delta: { type: 'number' },
        max: { type: 'number' },
        label: { type: 'string' },
        key: { type: 'string' },
        goldDelta: { type: 'number', description: '发放或扣除当前世界货币。' },
        tokenDelta: { type: 'number', description: '发放或扣除特殊徽章/支线点数。' },
        xpDelta: { type: 'number', description: '发放经验值（满额自动升级并奖励技能点）。' },
        skillPointsDelta: { type: 'number', description: '直接奖励可用技能点。' },
        grantItem: { description: '赐予物品模板 ID、名称或物品对象。' },
        drawDeck: { type: 'string', description: '为玩家抽取一张卡牌：identity / ability / item / poker。' },
        doomDelta: { type: 'number', description: '推进或消减终局大 Boss 倒计时。' },
        bossWeakness: { type: 'string', description: '记录新识破的大 Boss 弱点。' },
        convergenceDelta: { type: 'object', description: 'action=blueprint：调整 6 大结局收敛度，如 { true: 10, bond: 15 }。' },
        routeBranches: { type: 'array', items: { type: 'object' }, description: 'action=blueprint：更新路线分支进度。' },
        endingKey: { type: 'string', description: 'action=ending：点亮的结局原型 key（true/heroic/bittersweet/twist/bond/doom）。' },
        worldFramework: { type: 'object', description: 'action=forge_world：动态锻造的世界观完整系统定义。' },
      },
      required: ['action'],
      additionalProperties: true,
    },
    async execute(args, exec) {
      rememberAgent(exec && exec.agent);
      const active = resolveActiveCampaign();
      if (!active) {
        throw new Error('当前还没有创建任何跑团，请先在「跑团台」面板创建跑团。');
      }
      const safeArgs = args && typeof args === 'object' ? args : {};
      const result = applyUpdate(active.statePath, safeArgs);
      const source = safeArgs.action === 'scene' || safeArgs.action === 'ending' ? 'gm-scene' : 'gm-update';
      await onAfterMutation(active.id, result.state, source);
      const { state: _omitted, ...summary } = result;
      return JSON.stringify(summary);
    },
  });
}

function stateSectionText(resolveActiveCampaign, mpHost) {
  const active = resolveActiveCampaign();
  const mpStatus = mpHost.getStatus();
  if (!active) {
    return [
      '【跑团台 v2.0 · 持久存档与全景导演引擎】',
      '当前跑团台尚未激活任何本地跑团存档。用户若想开团，请引导其打开左侧栏「跑团台」面板：可从 20 套跨题材内置标准剧本一键开玩，点击「＋ 自定义新剧本（AI 自适应创造）」由你动态锻造世界法则，或通过四步创团向导建团。',
    ].join('\n');
  }
  let title = '当前跑团';
  let episode = '';
  let direction = '';
  let directorPrompt = '';
  let traitsPrompt = '';
  let modulesPrompt = '';
  let worldMapPrompt = '';
  try {
    const state = hydrateCampaignState(readState(active.statePath));
    const campaign = state.campaign || {};
    title = campaign.title || title;
    episode = campaign.episode || '';
    direction = typeof campaign.storyDirection === 'string' ? campaign.storyDirection.trim() : '';
    directorPrompt = compileDirectorSystemPrompt(state);
    const tw = getTraitsWerewolfSync();
    if (tw && typeof tw.compileTraitsPrompt === 'function') {
      traitsPrompt = tw.compileTraitsPrompt(state) || '';
    }
    if (tw && typeof tw.compileBoardGameModulesPrompt === 'function') {
      modulesPrompt = tw.compileBoardGameModulesPrompt(state) || '';
    }
    const wm = getWorldMapSync();
    if (wm && typeof wm.compileWorldMapPrompt === 'function') {
      worldMapPrompt = wm.compileWorldMapPrompt(state) || '';
    }
  } catch {
    // 忽略读取异常，交由 trpg_status 报错
  }
  const mpNote = mpStatus.activeRoom && mpStatus.activeRoom.isHost
    ? `当前正作为联机房间 ${mpStatus.activeRoom.roomCode} 的房主主持：对话中可能出现以“【跑团台 · 联机小队行动】”开头的多人表态汇总消息，每次调用 trpg_update / trpg_roll 后插件会自动同步给所有队友。`
    : '';
  return [
    '【跑团台 v2.2 · 持久存档、世界地图与全景导演指令】',
    `当前活跃跑团：《${title}》${episode ? `（${episode}）` : ''}｜存档路径：${active.statePath}。`,
    '用户说“继续跑团 / 开始跑团 / 读取存档 / 看看角色卡”时，先调用 trpg_status（需核对同伴未公开底牌与真实阵营时调用 trpg_status view="gm_secrets"）。',
    '收到以“【跑团台 · 玩家点选】”“【玩家亲手掷骰结果】”“【跑团台 · AI 自适应创世与系统锻造指令】”“【跑团台 · 新团开场向导】”或“【跑团台 · 联机小队行动】”开头的消息时，请直接作为真实跑团推进指令执行：先用 trpg_update action=scene 写下一拍（有选项时必须提供正式跑团剧场分镜 context、partyBeats 同伴微行动、平行视角 offscreenNarratives 与等长 choiceContexts），让面板立刻刷新；再补充战报、角色好感/记忆、线索、经济奖励或结局收敛度。一次回答只写一次 scene。',
    mpNote,
    `叙事约定：${direction || '以玩家主角为中心；采用正式跑团剧场分镜；恋爱自由自然生长，不写露骨内容；登场角色均为成年人。'}`,
    directorPrompt,
    traitsPrompt,
    modulesPrompt,
    worldMapPrompt,
  ].filter(Boolean).join('\n');
}

/* -------------------------------------------------------------------------- */
/* HTTP 辅助                                                                   */
/* -------------------------------------------------------------------------- */

function readJsonBody(req, limit = 128 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    let overflow = false;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        overflow = true;
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (overflow) {
        const error = new Error('请求内容太长。');
        error.code = 'BODY_TOO_LARGE';
        reject(error);
        return;
      }
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        const value = raw ? JSON.parse(raw) : {};
        if (!value || typeof value !== 'object' || Array.isArray(value)) {
          const error = new Error('请求体必须是 JSON 对象。');
          error.code = 'BAD_JSON';
          reject(error);
          return;
        }
        resolve(value);
      } catch {
        const bad = new Error('请求体不是合法 JSON。');
        bad.code = 'BAD_JSON';
        reject(bad);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, value) {
  if (res.writableEnded) return;
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.end(JSON.stringify(value));
}

function jsonResponse(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

export function requestIsSameOrigin(req) {
  const headers = (req && req.headers) || {};
  if (String(headers['sec-fetch-site'] || '').toLowerCase() === 'cross-site') return false;
  const origin = headers.origin;
  if (!origin || origin === 'null') return true;
  const originStr = String(origin).trim();
  if (originStr.toLowerCase().startsWith('file://')) return true;
  try {
    const originHost = new URL(originStr).host.toLowerCase();
    const candidates = [];
    if (headers.host) {
      candidates.push(String(headers.host).trim().toLowerCase());
    }
    if (headers['x-forwarded-host']) {
      for (const part of String(headers['x-forwarded-host']).split(',')) {
        const trimmed = part.trim().toLowerCase();
        if (trimmed) candidates.push(trimmed);
      }
    }
    return candidates.includes(originHost);
  } catch {
    return false;
  }
}

export function apply(ctx, config = {}) {
  const resolvedPaths = resolveDataPaths(config);
  const { dataDir, statePath } = resolvedPaths;

  ensureCatalog(dataDir, statePath);
  const activeSessionFile = path.join(dataDir, 'active-session.json');
  const directorSessionTokens = new Set();

  function extractHeader(req, name) {
    if (!req || !req.headers) return '';
    if (typeof req.headers.get === 'function') {
      return String(req.headers.get(name) || '').trim();
    }
    return String(req.headers[name] || req.headers[name.toLowerCase()] || '').trim();
  }

  function resolveViewContext(req, bodyOrUrl = null) {
    let reqViewMode = '';
    let reqViewerId = '';
    let reqToken = extractHeader(req, 'x-dsh-trpg-director-token');

    if (bodyOrUrl && typeof bodyOrUrl === 'object') {
      if (typeof bodyOrUrl.searchParams === 'object' && typeof bodyOrUrl.searchParams.get === 'function') {
        reqViewMode = String(bodyOrUrl.searchParams.get('viewMode') || '').trim();
        reqViewerId = String(bodyOrUrl.searchParams.get('viewerId') || '').trim();
        if (!reqToken) reqToken = String(bodyOrUrl.searchParams.get('directorToken') || '').trim();
      } else {
        if (typeof bodyOrUrl.viewMode === 'string') reqViewMode = bodyOrUrl.viewMode.trim();
        if (typeof bodyOrUrl.viewerId === 'string') reqViewerId = bodyOrUrl.viewerId.trim();
        if (!reqToken && typeof bodyOrUrl.directorToken === 'string') reqToken = bodyOrUrl.directorToken.trim();
      }
    }

    const tokenValid = Boolean(reqToken && directorSessionTokens.has(reqToken));
    const viewMode = (reqViewMode === 'director' && tokenValid) || (reqViewMode !== 'player' && tokenValid)
      ? 'director'
      : 'player';

    let viewerId = reqViewerId;
    if (!viewerId) {
      const mpSt = mpHost ? mpHost.getStatus() : null;
      if (mpSt && mpSt.activeRoom && mpSt.activeRoom.claimedActorId) {
        viewerId = mpSt.activeRoom.claimedActorId;
      } else {
        viewerId = 'pc';
      }
    }
    return { viewMode, viewerId, directorAuthenticated: tokenValid };
  }

  function resolveActiveCampaign() {
    return getActiveCampaign(dataDir, statePath);
  }

  function rememberAgent(agent) {
    if (!agent || !agent.id) return;
    try {
      const sessionId = String(agent.id);
      let previous = null;
      try { previous = JSON.parse(fs.readFileSync(activeSessionFile, 'utf8')).sessionId; } catch { /* first run */ }
      if (previous !== sessionId) {
        atomicWriteJson(activeSessionFile, {
          sessionId,
          updatedAt: new Date().toISOString(),
        });
      }
    } catch (error) {
      console.warn('[dsh-trpg-desk] 记录当前会话失败：', error && error.message ? error.message : error);
    }
  }

  function findCurrentAgent() {
    if (!ctx.agents) return null;
    let savedId = null;
    try { savedId = JSON.parse(fs.readFileSync(activeSessionFile, 'utf8')).sessionId; } catch { /* no saved session */ }
    if (savedId && typeof ctx.agents.get === 'function') {
      const saved = ctx.agents.get(savedId);
      if (saved) return saved;
    }
    const all = typeof ctx.agents.list === 'function' ? ctx.agents.list() : [];
    if (!Array.isArray(all) || all.length === 0) return null;
    const ordinary = all.filter((agent) => {
      const origin = agent && agent.session && agent.session.header ? agent.session.header.origin : undefined;
      return origin === undefined;
    });
    const pool = ordinary.length > 0 ? ordinary : all;
    if (pool.length === 1) return pool[0];
    return pool.slice().sort((a, b) => {
      const at = Number(a && a.session && a.session.header && a.session.header.createdAt) || 0;
      const bt = Number(b && b.session && b.session.header && b.session.header.createdAt) || 0;
      return at - bt;
    })[pool.length - 1] || null;
  }

  const modelConfig = createModelConfigManager({
    ctx,
    dataDir,
    dshHomeDir: config.dshHomeDir,
    findCurrentAgent,
  });

  const mpHost = createMultiplayerHost({
    dataDir,
    fallbackStatePath: statePath,
    findCurrentAgent,
    beforeFollowup: (agent) => modelConfig.applyModelAndThinkingConfig(agent),
    autoReconnect: config.autoReconnect !== false,
    ...(Number.isFinite(Number(config.reconnectHeartbeatMs)) ? { reconnectHeartbeatMs: Number(config.reconnectHeartbeatMs) } : {}),
  });

  ctx.effect(() => () => mpHost.dispose());

  async function onAfterMutation(campaignId, nextState, source) {
    if (mpHost.isOfflineDetached()) {
      mpHost.markCampaignOfflineDirty(campaignId);
      return;
    }
    await mpHost.notifyLocalStateUpdated(campaignId, nextState, source);
  }

  async function wakeActiveAgentWithPrompt(promptText) {
    const agent = findCurrentAgent();
    if (!agent || typeof agent.followup !== 'function') {
      return { wokeGm: false, wakeSkipped: true, queued: false };
    }
    const wasRunning = agent.status === 'running';
    await modelConfig.applyModelAndThinkingConfig(agent);
    agent.followup({
      id: randomUUID(),
      role: 'user',
      content: [{ type: 'text', text: promptText }],
      source: { kind: 'user' },
    });
    return { wokeGm: true, wakeSkipped: false, queued: wasRunning };
  }

  ctx.effect(() => ctx.tools.register(makeStatusTool(resolveActiveCampaign, rememberAgent)));
  ctx.effect(() => ctx.tools.register(makeRollTool(resolveActiveCampaign, rememberAgent, onAfterMutation)));
  ctx.effect(() => ctx.tools.register(makeUpdateTool(resolveActiveCampaign, rememberAgent, onAfterMutation)));

  /* ------------------------------------------------------------------------ */
  /* 存档（严格视角隔离投影）、多团目录与 28 套内置剧本库端点                    */
  /* ------------------------------------------------------------------------ */

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: STATE_ENDPOINT,
    auth: 'anonymous',
    resource: async (request) => {
      try {
        const url = new URL(request.url, 'http://localhost');
        const requestedId = url.searchParams.get('campaign');
        const viewCtx = resolveViewContext(request, url);

        // 联机非房主或云端 AI 托管（server-engine）房间在在线时优先返回最新云端同步状态（断线自动回退本地热备！）
        if (mpHost.hasActiveRoom() && !mpHost.isOfflineDetached()) {
          const isNonHost = !mpHost.isHost();
          const isCloudRoom = mpHost.isCloudEngineRoom();
          const mpCid = mpHost.getMpCampaignId();
          const hostCid = mpHost.getHostCampaignId();
          const matchesRoom = !requestedId || requestedId === mpCid || (hostCid && requestedId === hostCid);
          if ((isNonHost || isCloudRoom) && matchesRoom) {
            const remoteState = mpHost.getRemoteState();
            if (remoteState) {
              return jsonResponse(projectPlayerState(remoteState, viewCtx));
            }
          }
        }

        const campaignId = requestedId || getActiveCampaignId(dataDir, statePath);
        if (!campaignId) {
          return jsonResponse({
            empty: true,
            campaigns: listCampaigns(dataDir, statePath),
          }, 200);
        }
        const target = getCampaignStatePath(dataDir, campaignId, statePath);
        if (!target) {
          return jsonResponse({ error: '找不到这个跑团。', code: 'CAMPAIGN_NOT_FOUND' }, 404);
        }
        maybePersistYunjinUpgrade(target);
        return jsonResponse(projectPlayerState(readState(target), viewCtx));
      } catch (error) {
        const code = error && error.code ? error.code : 'STATE_UNREADABLE';
        const status = code === 'STATE_MISSING' || code === 'CAMPAIGN_NOT_FOUND' ? 404 : 500;
        return jsonResponse({
          error: error && error.message ? error.message : String(error),
          code,
        }, status);
      }
    },
  }));

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: CAMPAIGNS_ENDPOINT,
    auth: 'anonymous',
    resource: async () => {
      try {
        const campaigns = listCampaigns(dataDir, statePath);
        const activeCampaignId = getActiveCampaignId(dataDir, statePath);
        return jsonResponse({
          activeCampaignId,
          campaigns,
          empty: campaigns.length === 0,
        });
      } catch (error) {
        return jsonResponse({
          error: error && error.message ? error.message : String(error),
          code: error && error.code ? error.code : 'CAMPAIGN_LIST_FAILED',
        }, 500);
      }
    },
  }));

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: PRESETS_ENDPOINT,
    auth: 'anonymous',
    resource: async () => {
      try {
        const [presets, defaultPresetId] = await Promise.all([
          listWorldPresets(),
          getDefaultWorldPresetId(),
        ]);
        return jsonResponse({
          ok: true,
          defaultPresetId,
          count: presets.length,
          presets,
        });
      } catch (error) {
        return jsonResponse({
          ok: false,
          error: error && error.message ? error.message : String(error),
          code: error && error.code ? error.code : 'PRESETS_LOAD_FAILED',
        }, 500);
      }
    },
  }));

  /* ------------------------------------------------------------------------ */
  /* 分片字体端点                                                               */
  /* ------------------------------------------------------------------------ */

  const fontDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fonts');
  let fontMetaCache = null;
  let fontMetaMtime = 0;
  function fontMeta() {
    const metaFile = path.join(fontDir, 'maple-mono-cn-semi.meta.json');
    const stat = fs.statSync(metaFile);
    if (!fontMetaCache || stat.mtimeMs !== fontMetaMtime) {
      fontMetaCache = JSON.parse(fs.readFileSync(metaFile, 'utf8'));
      fontMetaMtime = stat.mtimeMs;
    }
    return fontMetaCache;
  }

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: FONT_ENDPOINT,
    auth: 'anonymous',
    handler: async (req, res) => {
      try {
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          res.setHeader('allow', 'GET, HEAD');
          sendJson(res, 405, { code: 'METHOD_NOT_ALLOWED', message: '只能 GET。' });
          return;
        }
        const url = new URL(req.url || '/', 'http://localhost');
        if (url.searchParams.get('meta') === '1') {
          sendJson(res, 200, fontMeta());
          return;
        }
        const chunkNo = Number(url.searchParams.get('c'));
        const meta = fontMeta();
        const chunk = Number.isInteger(chunkNo) ? meta.chunks[chunkNo] : undefined;
        if (!chunk) {
          sendJson(res, 404, { code: 'FONT_CHUNK_NOT_FOUND', message: '没有这个字体分片。' });
          return;
        }
        const binFile = path.join(fontDir, 'maple-mono-cn-semi.bin');
        const fd = fs.openSync(binFile, 'r');
        try {
          const buffer = Buffer.alloc(chunk.length);
          fs.readSync(fd, buffer, 0, chunk.length, chunk.offset);
          res.statusCode = 200;
          res.setHeader('content-type', 'font/woff2');
          res.setHeader('content-length', String(buffer.length));
          res.setHeader('cache-control', 'public, max-age=31536000, immutable');
          res.setHeader('access-control-allow-origin', '*');
          res.setHeader('cross-origin-resource-policy', 'cross-origin');
          res.setHeader('vary', 'Origin');
          res.end(req.method === 'HEAD' ? undefined : buffer);
        } finally {
          fs.closeSync(fd);
        }
      } catch (error) {
        sendJson(res, 500, {
          code: error && error.code ? error.code : 'FONT_FAILED',
          message: error && error.message ? error.message : String(error),
        });
      }
    },
  }));

  /* ------------------------------------------------------------------------ */
  /* POST 写入鉴权辅助                                                          */
  /* ------------------------------------------------------------------------ */

  function checkPostWrite(req, res, expectedActions) {
    if (req.method !== 'POST') {
      res.setHeader('allow', 'POST');
      sendJson(res, 405, { code: 'METHOD_NOT_ALLOWED', message: '只能 POST。' });
      return false;
    }
    const headerVal = String(req.headers['x-dsh-trpg-action'] || '').trim();
    const allowed = Array.isArray(expectedActions) ? expectedActions : [expectedActions];
    if (!headerVal || !allowed.includes(headerVal)) {
      sendJson(res, 403, { code: 'FORBIDDEN', message: '缺少或无效的跑团台动作标记（x-dsh-trpg-action）。' });
      return false;
    }
    if (!requestIsSameOrigin(req)) {
      sendJson(res, 403, { code: 'CROSS_ORIGIN', message: '只接受同源页面送来的操作。' });
      return false;
    }
    if (!/^application\/json\b/i.test(String(req.headers['content-type'] || ''))) {
      sendJson(res, 415, { code: 'UNSUPPORTED_MEDIA_TYPE', message: '请用 application/json。' });
      return false;
    }
    return true;
  }

  /* ------------------------------------------------------------------------ */
  /* 玩家点选：POST /dsh-trpg/choose                                            */
  /* ------------------------------------------------------------------------ */

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: CHOICE_ENDPOINT,
    auth: 'anonymous',
    handler: async (req, res) => {
      try {
        if (!checkPostWrite(req, res, 'choose')) return;

        let body;
        try {
          body = await readJsonBody(req);
        } catch (error) {
          const status = error && error.code === 'BODY_TOO_LARGE' ? 413 : 400;
          sendJson(res, status, {
            code: error && error.code ? error.code : 'BAD_REQUEST',
            message: error && error.message ? error.message : '请求无效。',
          });
          return;
        }

        const revision = Number(body.revision);
        if (!Number.isInteger(revision)) {
          sendJson(res, 400, { code: 'BAD_REQUEST', message: '需要整数 revision。' });
          return;
        }
        if (body.indexes !== undefined && !Array.isArray(body.indexes)) {
          sendJson(res, 400, { code: 'BAD_REQUEST', message: 'indexes 需要是数组。' });
          return;
        }
        if (body.texts !== undefined && !Array.isArray(body.texts)) {
          sendJson(res, 400, { code: 'BAD_REQUEST', message: 'texts 需要是数组。' });
          return;
        }
        if (body.custom !== undefined && typeof body.custom !== 'string') {
          sendJson(res, 400, { code: 'BAD_REQUEST', message: 'custom 需要是字符串。' });
          return;
        }

        const resolvedIndexes = Array.isArray(body.indexes)
          ? body.indexes
          : (Number.isInteger(body.index) ? [body.index] : []);
        const resolvedTexts = Array.isArray(body.texts)
          ? body.texts
          : (typeof body.text === 'string' && resolvedIndexes.length === 1 ? [body.text] : []);

        // 联机模式：未断线时由服务端托管；若网络中断（MP_NETWORK_ERROR），自动无感降级到本地离线续玩！
        if (mpHost.hasActiveRoom() && !mpHost.isOfflineDetached()) {
          const isNonHost = !mpHost.isHost();
          const hostRoomCid = mpHost.getHostCampaignId();
          const activeLocal = resolveActiveCampaign();
          const isHostOnRoomCampaign = mpHost.isHost() && (!hostRoomCid || (activeLocal && activeLocal.id === hostRoomCid));
          if (isNonHost || isHostOnRoomCampaign) {
            try {
              const submitted = await mpHost.submitAction({
                revision,
                indexes: resolvedIndexes,
                texts: resolvedTexts,
                custom: body.custom,
              });
              sendJson(res, 200, {
                ok: true,
                multiplayer: true,
                dispatched: submitted.dispatched,
                gmTriggered: submitted.gmTriggered,
                gmRunning: submitted.gmRunning,
                gmStatus: submitted.gmStatus,
                lastGmError: submitted.lastGmError,
                gmMode: (submitted.room && submitted.room.gmMode) || 'host-dsh',
                turnBatch: submitted.turnBatch,
                revision: submitted.state && Number.isInteger(submitted.state.revision) ? submitted.state.revision : revision,
                room: submitted.room,
                state: submitted.state ? projectPlayerState(submitted.state, resolveViewContext(req, body)) : null,
              });
              return;
            } catch (mpErr) {
              if (mpErr && mpErr.code === 'MP_NETWORK_ERROR') {
                // 断网自动转入本地离线续玩流程，继续向下执行本地记录
              } else {
                const status = mpErr && mpErr.status ? mpErr.status : (mpErr && mpErr.code === 'CHOICE_STALE' ? 409 : 400);
                sendJson(res, status, {
                  code: (mpErr && mpErr.code) || 'MP_SUBMIT_FAILED',
                  message: mpErr && mpErr.message ? mpErr.message : '联机行动提交失败。',
                });
                return;
              }
            }
          }
        }

        const activeCampaign = resolveActiveCampaign();
        if (!activeCampaign) {
          sendJson(res, 404, { code: 'NO_CAMPAIGN', message: '还没有活跃的跑团，请先创建或选择跑团。' });
          return;
        }
        if (body.campaignId !== undefined && String(body.campaignId) !== activeCampaign.id) {
          sendJson(res, 409, {
            code: 'CAMPAIGN_CHANGED',
            message: '跑团台已经切到别的团了。刷新面板，确认当前团再选。',
          });
          return;
        }

        const agent = findCurrentAgent();
        if (!agent) {
          sendJson(res, 503, { code: 'NO_ACTIVE_SESSION', message: '没有找到接收选择的对话。先回到对话说句话，再打开面板点选。' });
          return;
        }
        const wasRunning = agent.status === 'running';

        let recorded;
        try {
          recorded = recordChoice(activeCampaign.statePath, {
            index: body.index,
            indexes: body.indexes,
            revision,
            text: typeof body.text === 'string' ? body.text : undefined,
            texts: body.texts,
            custom: body.custom,
            source: 'plugin',
          });
        } catch (error) {
          if (error && error.code === 'CHOICE_STALE') {
            sendJson(res, 409, { code: 'CHOICE_STALE', message: error.message });
            return;
          }
          if (error && typeof error.code === 'string' && error.code.startsWith('CHOICE_')) {
            const status = error.code === 'CHOICE_MODE_SINGLE' ? 409 : 400;
            sendJson(res, status, { code: error.code, message: error.message });
            return;
          }
          if (error && (error.code === 'STATE_MISSING' || error.code === 'STATE_CORRUPT' || error.code === 'STATE_INVALID')) {
            sendJson(res, 500, { code: error.code, message: error.message });
            return;
          }
          throw error;
        }

        if (mpHost.isOfflineDetached()) {
          mpHost.markCampaignOfflineDirty(activeCampaign.id);
        }

        const choice = recorded.choice;
        const where = `「${[choice.act, choice.sceneTitle].filter(Boolean).join(' · ')}」`;
        const pacing = '处理顺序（玩家在等）：若该行动涉及明显风险挑战且当前为手动检定模式（manual），请先调用 trpg_roll 发起可视化待定检定（pendingRoll）并停在悬念处等待玩家亲手掷骰；若无需检定则直接推进后果——用 trpg_update action=scene 尽早把新的剧场分镜文字（【GM 场面】+【角色名 · 神态】「台词」）、partyBeats 同伴微行动和选项写上（有选项时 context 和等长 choiceContexts 不能少），让面板立刻刷新；然后再补角色好感/记忆、log/clue/economy/blueprint 等记录。一次回答里 scene 只写一次。';
        const selectedLines = Array.isArray(choice.selected)
          ? choice.selected.map((item) => `- 第 ${item.index} 项：${item.text}`)
          : [];
        const prompt = selectedLines.length > 0
          ? [
            '【跑团台 · 玩家点选】',
            `玩家在${where}里${selectedLines.length === 1 ? '选择了' : `选了 ${selectedLines.length} 项`}：`,
            ...selectedLines,
            choice.custom ? `并补了一句自定义行动：「${choice.custom}」` : '',
            `这是玩家在插件面板上实际点选的，已记入存档的 choiceHistory。请把它当作玩家的行动继续主持：需要数据时先调用 trpg_status 核对；直接推进这一行动的后果，不要再问一次同一题。${pacing}`,
          ].filter(Boolean).join('\n')
          : [
            '【跑团台 · 玩家点选】',
            `玩家在${where}里写下了自定义行动：`,
            `「${choice.custom}」`,
            `这是玩家在插件面板上实际提交的，已记入存档的 choiceHistory。请把它当作玩家的行动继续主持：需要数据时先调用 trpg_status 核对；直接推进这一行动的后果，不要再问一次同一题。${pacing}`,
          ].join('\n');

        try {
          await modelConfig.applyModelAndThinkingConfig(agent);
          agent.followup({
            id: randomUUID(),
            role: 'user',
            content: [{ type: 'text', text: prompt }],
            source: { kind: 'user' },
          });
        } catch (error) {
          sendJson(res, 500, {
            code: 'FOLLOWUP_FAILED',
            message: `选择已记下，但没能唤醒 GM：${error && error.message ? error.message : error}`,
          });
          return;
        }

        sendJson(res, 200, {
          ok: true,
          revision: recorded.revision,
          choice,
          campaignId: activeCampaign.id,
          queued: wasRunning,
        });
      } catch (error) {
        sendJson(res, 500, {
          code: 'INTERNAL_ERROR',
          message: error && error.message ? error.message : String(error),
        });
      }
    },
  }));

  /* ------------------------------------------------------------------------ */
  /* 新建团 / 四步向导创团 / 20 套标准剧本一键开玩 / AI 自适应创世 / 切换活跃团   */
  /* ------------------------------------------------------------------------ */

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: CAMPAIGN_CREATE_ENDPOINT,
    auth: 'anonymous',
    handler: async (req, res) => {
      try {
        if (!checkPostWrite(req, res, 'create-campaign')) return;
        let body;
        try {
          body = await readJsonBody(req);
        } catch (error) {
          sendJson(res, error && error.code === 'BODY_TOO_LARGE' ? 413 : 400, {
            code: error && error.code ? error.code : 'BAD_REQUEST',
            message: error && error.message ? error.message : '请求无效。',
          });
          return;
        }
        let created;
        try {
          created = createCampaign(dataDir, body, statePath);
        } catch (error) {
          if (error && error.code === 'CAMPAIGN_TITLE_REQUIRED') {
            sendJson(res, 400, { code: error.code, message: error.message });
            return;
          }
          throw error;
        }
        sendJson(res, 201, {
          ok: true,
          campaign: created.campaign,
          activeCampaignId: created.campaign.id,
        });
      } catch (error) {
        sendJson(res, 500, {
          code: error && error.code ? error.code : 'INTERNAL_ERROR',
          message: error && error.message ? error.message : String(error),
        });
      }
    },
  }));

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: CAMPAIGN_WIZARD_ENDPOINT,
    auth: 'anonymous',
    handler: async (req, res) => {
      try {
        if (!checkPostWrite(req, res, 'wizard-campaign')) return;
        let body;
        try {
          body = await readJsonBody(req);
        } catch (error) {
          sendJson(res, error && error.code === 'BODY_TOO_LARGE' ? 413 : 400, {
            code: error && error.code ? error.code : 'BAD_REQUEST',
            message: error && error.message ? error.message : '请求无效。',
          });
          return;
        }

        let created;
        try {
          created = createWizardCampaign(dataDir, body, statePath);
        } catch (error) {
          if (error && error.code === 'CAMPAIGN_TITLE_REQUIRED') {
            sendJson(res, 400, { code: error.code, message: error.message });
            return;
          }
          throw error;
        }

        let createdRoom = null;
        let roomError = '';
        if (body.openMultiplayerRoom === true && mpHost.getStatus().connected) {
          try {
            const roomRes = await mpHost.createRoom({
              pin: body.roomPin,
              turnMode: body.turnMode,
              state: created.state,
              campaignId: created.campaign.id,
            });
            createdRoom = {
              roomCode: roomRes.roomCode,
              role: roomRes.role,
              room: roomRes.room,
            };
          } catch (err) {
            roomError = err && err.message ? err.message : String(err);
          }
        }

        const shouldWake = body.wakeGm !== false;
        let wokeGm = false;
        let wakeSkipped = true;
        if (shouldWake) {
          try {
            const wakeInfo = await wakeActiveAgentWithPrompt(created.openingPrompt);
            wokeGm = wakeInfo.wokeGm;
            wakeSkipped = wakeInfo.wakeSkipped;
          } catch {
            wokeGm = false;
            wakeSkipped = true;
          }
        }

        sendJson(res, 201, {
          ok: true,
          campaign: created.campaign,
          activeCampaignId: created.campaign.id,
          state: projectPlayerState(created.state),
          openingPrompt: created.openingPrompt,
          wokeGm,
          wakeSkipped,
          room: createdRoom,
          ...(roomError ? { roomError } : {}),
        });
      } catch (error) {
        sendJson(res, 500, {
          code: error && error.code ? error.code : 'INTERNAL_ERROR',
          message: error && error.message ? error.message : String(error),
        });
      }
    },
  }));

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: CAMPAIGN_FROM_PRESET_ENDPOINT,
    auth: 'anonymous',
    handler: async (req, res) => {
      try {
        if (!checkPostWrite(req, res, ['launch-preset', 'forge-campaign'])) return;
        let body;
        try {
          body = await readJsonBody(req);
        } catch (error) {
          sendJson(res, error && error.code === 'BODY_TOO_LARGE' ? 413 : 400, {
            code: error && error.code ? error.code : 'BAD_REQUEST',
            message: error && error.message ? error.message : '请求无效。',
          });
          return;
        }

        const isForgeMode = body.mode === 'forge' || (!body.presetId && Boolean(body.worldIdea || body.title));
        let created;
        try {
          created = isForgeMode
            ? await createCustomForgedCampaign(dataDir, body, statePath)
            : await createPresetCampaign(dataDir, body, statePath);
        } catch (error) {
          if (error && (error.code === 'PRESET_ID_REQUIRED' || error.code === 'PRESET_NOT_FOUND')) {
            sendJson(res, error.code === 'PRESET_NOT_FOUND' ? 404 : 400, { code: error.code, message: error.message });
            return;
          }
          throw error;
        }

        let createdRoom = null;
        let roomError = '';
        if (body.openMultiplayerRoom === true && mpHost.getStatus().connected) {
          try {
            const roomRes = await mpHost.createRoom({
              pin: body.roomPin,
              turnMode: body.turnMode,
              state: created.state,
              campaignId: created.campaign.id,
            });
            createdRoom = {
              roomCode: roomRes.roomCode,
              role: roomRes.role,
              room: roomRes.room,
            };
          } catch (err) {
            roomError = err && err.message ? err.message : String(err);
          }
        }

        // 标准剧本已自带完整第一幕，默认不强制打断对话（传 wakeGm:true 时唤醒）；AI 自适应创世默认立即唤醒 GM 锻造世界！
        const shouldWake = isForgeMode ? (body.wakeGm !== false) : (body.wakeGm === true);
        let wokeGm = false;
        let wakeSkipped = !isForgeMode ? false : true;
        if (shouldWake) {
          try {
            const wakeInfo = await wakeActiveAgentWithPrompt(created.openingPrompt);
            wokeGm = wakeInfo.wokeGm;
            wakeSkipped = wakeInfo.wakeSkipped;
          } catch {
            wokeGm = false;
            wakeSkipped = true;
          }
        }

        sendJson(res, 201, {
          ok: true,
          mode: isForgeMode ? 'forge' : 'preset',
          campaign: created.campaign,
          activeCampaignId: created.campaign.id,
          state: projectPlayerState(created.state),
          openingPrompt: created.openingPrompt,
          wokeGm,
          wakeSkipped,
          room: createdRoom,
          ...(roomError ? { roomError } : {}),
        });
      } catch (error) {
        sendJson(res, 500, {
          code: error && error.code ? error.code : 'INTERNAL_ERROR',
          message: error && error.message ? error.message : String(error),
        });
      }
    },
  }));

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: CAMPAIGN_ACTIVATE_ENDPOINT,
    auth: 'anonymous',
    handler: async (req, res) => {
      try {
        if (!checkPostWrite(req, res, 'activate-campaign')) return;
        let body;
        try {
          body = await readJsonBody(req);
        } catch (error) {
          sendJson(res, error && error.code === 'BODY_TOO_LARGE' ? 413 : 400, {
            code: error && error.code ? error.code : 'BAD_REQUEST',
            message: error && error.message ? error.message : '请求无效。',
          });
          return;
        }
        const id = typeof body.id === 'string' ? body.id.trim() : '';
        if (!id) {
          sendJson(res, 400, { code: 'BAD_REQUEST', message: '需要跑团 id。' });
          return;
        }
        let activeId;
        try {
          activeId = setActiveCampaignId(dataDir, id, statePath);
        } catch (error) {
          if (error && error.code === 'CAMPAIGN_NOT_FOUND') {
            sendJson(res, 404, { code: error.code, message: error.message });
            return;
          }
          throw error;
        }
        sendJson(res, 200, { ok: true, activeCampaignId: activeId });
      } catch (error) {
        sendJson(res, 500, {
          code: error && error.code ? error.code : 'INTERNAL_ERROR',
          message: error && error.message ? error.message : String(error),
        });
      }
    },
  }));

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: CAMPAIGN_RENAME_ENDPOINT,
    auth: 'anonymous',
    handler: async (req, res) => {
      try {
        if (!checkPostWrite(req, res, 'rename-campaign')) return;
        let body;
        try {
          body = await readJsonBody(req);
        } catch (error) {
          sendJson(res, error && error.code === 'BODY_TOO_LARGE' ? 413 : 400, {
            code: error && error.code ? error.code : 'BAD_REQUEST',
            message: error && error.message ? error.message : '请求无效。',
          });
          return;
        }
        try {
          const renamed = renameCampaign(dataDir, body, statePath);
          await onAfterMutation(renamed.campaign.id, renamed.state, 'rename-campaign');
          sendJson(res, 200, {
            ok: true,
            campaign: renamed.campaign,
            state: projectPlayerState(renamed.state),
          });
        } catch (error) {
          const code = (error && error.code) || 'CAMPAIGN_RENAME_FAILED';
          const status = code === 'CAMPAIGN_NOT_FOUND' ? 404 : 400;
          sendJson(res, status, { code, message: error && error.message ? error.message : String(error) });
        }
      } catch (error) {
        sendJson(res, 500, {
          code: error && error.code ? error.code : 'CAMPAIGN_RENAME_FAILED',
          message: error && error.message ? error.message : String(error),
        });
      }
    },
  }));

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: CAMPAIGN_DELETE_ENDPOINT,
    auth: 'anonymous',
    handler: async (req, res) => {
      try {
        if (!checkPostWrite(req, res, 'delete-campaign')) return;
        let body;
        try {
          body = await readJsonBody(req);
        } catch (error) {
          sendJson(res, error && error.code === 'BODY_TOO_LARGE' ? 413 : 400, {
            code: error && error.code ? error.code : 'BAD_REQUEST',
            message: error && error.message ? error.message : '请求无效。',
          });
          return;
        }
        const id = typeof body.id === 'string' ? body.id.trim() : '';
        try {
          const deleted = deleteCampaign(dataDir, id, statePath);
          sendJson(res, 200, {
            ok: true,
            ...deleted,
          });
        } catch (error) {
          if (error && error.code === 'CAMPAIGN_ID_REQUIRED') {
            sendJson(res, 400, { code: error.code, message: error.message });
            return;
          }
          if (error && error.code === 'CAMPAIGN_NOT_FOUND') {
            sendJson(res, 404, { code: error.code, message: error.message });
            return;
          }
          throw error;
        }
      } catch (error) {
        sendJson(res, 500, {
          code: error && error.code ? error.code : 'CAMPAIGN_DELETE_FAILED',
          message: error && error.message ? error.message : String(error),
        });
      }
    },
  }));

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: SCENE_MANAGE_ENDPOINT,
    auth: 'anonymous',
    handler: async (req, res) => {
      try {
        if (!checkPostWrite(req, res, 'manage-scene')) return;
        let body;
        try {
          body = await readJsonBody(req);
        } catch (error) {
          sendJson(res, error && error.code === 'BODY_TOO_LARGE' ? 413 : 400, {
            code: error && error.code ? error.code : 'BAD_REQUEST',
            message: error && error.message ? error.message : '请求无效。',
          });
          return;
        }

        if (mpHost.hasActiveRoom() && !mpHost.isHost() && !mpHost.isOfflineDetached()) {
          try {
            const remoteRes = await mpHost.submitSceneManage(body);
            sendJson(res, 200, {
              ...remoteRes,
              ok: true,
              multiplayer: true,
              state: remoteRes.state ? projectPlayerState(remoteRes.state) : null,
            });
            return;
          } catch (mpErr) {
            if (!mpErr || mpErr.code !== 'MP_NETWORK_ERROR') throw mpErr;
          }
        }

        const active = resolveActiveCampaign();
        if (!active) {
          sendJson(res, 404, { code: 'NO_CAMPAIGN', message: '尚未选择活跃跑团。' });
          return;
        }

        try {
          const managed = manageSceneState(active.statePath, body);
          await onAfterMutation(active.id, managed.state, 'scene-manage');
          sendJson(res, 200, {
            ok: true,
            subAction: managed.subAction,
            source: managed.source,
            deletedCount: managed.deletedCount,
            revision: managed.revision,
            summary: managed.summary,
            state: projectPlayerState(managed.state, resolveViewContext(req, body)),
          });
        } catch (error) {
          const code = (error && error.code) || 'SCENE_MANAGE_FAILED';
          const status = code === 'ENTRY_NOT_FOUND' ? 404 : 400;
          sendJson(res, status, {
            code,
            message: error && error.message ? error.message : String(error),
          });
        }
      } catch (error) {
        sendJson(res, 500, {
          code: error && error.code ? error.code : 'SCENE_MANAGE_FAILED',
          message: error && error.message ? error.message : String(error),
        });
      }
    },
  }));

  /* ------------------------------------------------------------------------ */
  /* v2.0 全景导演配置与终局图鉴端点：GET / POST /dsh-trpg/director             */
  /* ------------------------------------------------------------------------ */

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: DIRECTOR_ENDPOINT,
    auth: 'anonymous',
    handler: async (req, res) => {
      try {
        const active = resolveActiveCampaign();
        if (!active) {
          sendJson(res, 404, { code: 'NO_CAMPAIGN', message: '尚未选择活跃跑团。' });
          return;
        }
        if (req.method === 'GET') {
          const projected = projectPlayerState(readState(active.statePath), resolveViewContext(req));
          sendJson(res, 200, {
            ok: true,
            campaignId: active.id,
            directorConfig: projected.directorConfig,
            blueprint: projected.blueprint,
            systemMeta: projected.systemMeta,
          });
          return;
        }
        if (!checkPostWrite(req, res, 'update-director')) return;

        let body;
        try {
          body = await readJsonBody(req);
        } catch (error) {
          sendJson(res, error && error.code === 'BODY_TOO_LARGE' ? 413 : 400, {
            code: error && error.code ? error.code : 'BAD_REQUEST',
            message: error && error.message ? error.message : '请求无效。',
          });
          return;
        }

        const state = hydrateCampaignState(readState(active.statePath));
        const subAction = typeof body.subAction === 'string' ? body.subAction.trim() : 'save';
        let summary = '导演配置已保存并立即生效！';
        let extra = {};

        if (subAction === 'apply-preset') {
          state.directorConfig = applyDirectorPreset(state.directorConfig, body.presetId || 'balanced');
          ensurePartyDossiers(state);
          ensureRichSystems(state);
          summary = `已套用导演预设「${body.presetId || 'balanced'}」！`;
        } else if (subAction === 'trigger-event') {
          const evtRes = rollRandomEventIfDue(state, {
            force: true,
            ...(body.category ? { category: body.category } : {}),
          });
          if (evtRes && evtRes.triggeredEvent) {
            if (!Array.isArray(state.log)) state.log = [];
            const seq = state.log.reduce((m, x) => Math.max(m, Number(x && x.seq) || 0), 0) + 1;
            state.log.push({
              seq,
              kind: 'event',
              title: `⚡ 突发事件 · ${evtRes.triggeredEvent.title}`,
              text: `【${evtRes.triggeredEvent.categoryLabel}】${evtRes.triggeredEvent.hook}（建议结算：${evtRes.triggeredEvent.suggestedImpact}）`,
              time: new Date().toISOString(),
            });
            summary = `已触发突发事件：【${evtRes.triggeredEvent.categoryLabel}】《${evtRes.triggeredEvent.title}》`;
            extra = { triggeredEvent: evtRes.triggeredEvent };
          }
        } else if (subAction === 'advance-boss') {
          const bossRes = advanceBossClock(state, body.bossPatch || (body.delta ?? 1));
          summary = `大 Boss「${bossRes.boss.name}」第 ${bossRes.boss.currentPhase}/${bossRes.boss.phases} 阶段 · 倒计时 ${bossRes.boss.doomClock.value}/${bossRes.boss.doomClock.max}`;
          extra = { boss: bossRes.boss, phaseAdvanced: bossRes.phaseAdvanced };
        } else if (subAction === 'reset-ng-plus') {
          const ngRes = resetRunKeepEndings(state, body);
          summary = `已开启第 ${ngRes.runCount} 周目！结局图鉴进度（已点亮 ${ngRes.unlockedEndings.length} 个）已完整保留，并获赠 +1 命运徽章！`;
          extra = { runCount: ngRes.runCount, unlockedEndings: ngRes.unlockedEndings };
        } else if (subAction === 'set-duration') {
          state.directorConfig = normalizeDirectorConfig({
            ...state.directorConfig,
            duration: {
              ...(state.directorConfig.duration || {}),
              ...(body.duration && typeof body.duration === 'object' ? body.duration : {}),
              ...(body.mode ? { mode: String(body.mode).trim() } : {}),
              ...(body.targetNodes !== undefined ? { targetNodes: Number(body.targetNodes) } : {}),
            },
          });
          const curDur = state.directorConfig.duration || {};
          summary = `已热切换游玩时长模式为「${curDur.mode || 'feature-4h'}」${curDur.mode === 'short-sprint' ? `（目标 ${curDur.targetNodes || 3} 个核心节点完赛结算）` : ''}`;
          extra = { duration: curDur };
        } else if (subAction === 'advance-stage') {
          const stageRes = advanceCampaignStage(state, {
            roomMembers: mpHost.getStatus().activeRoom && mpHost.getStatus().activeRoom.room
              ? mpHost.getStatus().activeRoom.room.members
              : null,
          });
          summary = stageRes.summary || '已推进关卡/章节进度！';
          extra = { stageResult: stageRes, scoreboard: stageRes.scoreboard || null };
        } else if (subAction === 'scoreboard') {
          const roomObj = mpHost.getStatus().activeRoom && mpHost.getStatus().activeRoom.room;
          const board = computeRunScoreboard(state, roomObj ? roomObj.members : null);
          summary = `已生成战绩综合评分排行榜（共 ${board.rankings.length} 名参赛角色）！`;
          extra = { scoreboard: board };
        } else if (subAction === 'set-shop-rules') {
          state.directorConfig = normalizeDirectorConfig({
            ...state.directorConfig,
            shopRules: {
              ...(state.directorConfig.shopRules || {}),
              ...(body.shopRules && typeof body.shopRules === 'object' ? body.shopRules : {}),
            },
          });
          ensureRichSystems(state);
          summary = '商店刷新与分角色货架规则已保存并即时生效！';
          extra = { shopRules: state.directorConfig.shopRules };
        } else if (subAction === 'squad-split') {
          const splitRes = applySquadSplitState(state, body);
          summary = splitRes.summary;
          extra = { squadTopology: splitRes.squadTopology };
        } else if (subAction === 'register-event') {
          const evRes = registerCustomEventState(state, body);
          summary = evRes.summary;
          extra = { customEvent: evRes.event || evRes };
        } else if (subAction === 'toggle-module' || subAction === 'module-action') {
          const tw = await ensureTraitsWerewolfLoaded();
          if (subAction === 'toggle-module') {
            const moduleId = String(body.moduleId || '').trim();
            const enabled = Boolean(body.enabled);
            if (tw && typeof tw.toggleBoardGameModule === 'function') {
              const resMod = tw.toggleBoardGameModule(state, moduleId, enabled, body.config || {});
              summary = (resMod && resMod.summary) || `桌游模块「${moduleId}」已${enabled ? '开启' : '关闭'}！`;
              extra = { module: resMod };
            } else {
              if (!state.directorConfig.boardGameModules || typeof state.directorConfig.boardGameModules !== 'object') {
                state.directorConfig.boardGameModules = {};
              }
              state.directorConfig.boardGameModules[moduleId] = {
                ...(state.directorConfig.boardGameModules[moduleId] || {}),
                enabled,
              };
              summary = `桌游模块「${moduleId}」已${enabled ? '开启' : '关闭'}！`;
            }
          } else if (tw && typeof tw.executeBoardGameModuleAction === 'function') {
            const resAct = tw.executeBoardGameModuleAction(state, body.moduleId, body.action || body.moduleAction, body.payload || body);
            summary = (resAct && (resAct.summary || resAct.narrativePrompt)) || '桌游模块动作已结算！';
            extra = { moduleResult: resAct };
          } else {
            throw new Error('桌游扩展模块引擎尚未就绪。');
          }
        } else if (subAction === 'reforge-world') {
          const prompt = buildWorldReforgePrompt(state, body.customNote || '');
          let wokeGm = false;
          let wakeSkipped = true;
          if (body.wakeGm !== false) {
            try {
              const w = await wakeActiveAgentWithPrompt(prompt);
              wokeGm = w.wokeGm;
              wakeSkipped = w.wakeSkipped;
            } catch {
              wokeGm = false;
              wakeSkipped = true;
            }
          }
          sendJson(res, 200, {
            ok: true,
            summary: wokeGm
              ? '已唤醒当前对话中的 AI 主持人动态重铸本世界专属商城、技能树与属性面板！'
              : '已生成世界观重铸口令，复制粘贴到对话发送即可让 AI 立即升级世界专属系统。',
            reforgePrompt: prompt,
            wokeGm,
            wakeSkipped,
            state: projectPlayerState(state),
          });
          return;
        } else {
          if (body.presetId) {
            state.directorConfig = applyDirectorPreset(state.directorConfig, body.presetId);
          }
          if (body.directorConfig && typeof body.directorConfig === 'object') {
            state.directorConfig = normalizeDirectorConfig({
              ...state.directorConfig,
              ...body.directorConfig,
            });
          }
          ensurePartyDossiers(state);
          ensureRichSystems(state);
        }

        const written = writeState(active.statePath, state);
        await onAfterMutation(active.id, written, 'director-config');
        sendJson(res, 200, {
          ok: true,
          summary,
          ...extra,
          state: projectPlayerState(written, resolveViewContext(req, body)),
        });
      } catch (error) {
        sendJson(res, 400, {
          code: error && error.code ? error.code : 'DIRECTOR_UPDATE_FAILED',
          message: error && error.message ? error.message : String(error),
        });
      }
    },
  }));

  /* ------------------------------------------------------------------------ */
  /* v2.0 手动可视化检定端点：POST /dsh-trpg/roll-manual                        */
  /* ------------------------------------------------------------------------ */

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: MANUAL_ROLL_ENDPOINT,
    auth: 'anonymous',
    handler: async (req, res) => {
      try {
        if (!checkPostWrite(req, res, 'manual-roll')) return;
        let body;
        try {
          body = await readJsonBody(req);
        } catch (error) {
          sendJson(res, error && error.code === 'BODY_TOO_LARGE' ? 413 : 400, {
            code: error && error.code ? error.code : 'BAD_REQUEST',
            message: error && error.message ? error.message : '请求无效。',
          });
          return;
        }

        // 非房主联机成员在在线时委托房间服务端执行检定；断网自动降级本地执行
        if (mpHost.hasActiveRoom() && !mpHost.isHost() && !mpHost.isOfflineDetached()) {
          try {
            const remoteRes = await mpHost.submitRoomRoll(body);
            sendJson(res, 200, {
              ok: true,
              multiplayer: true,
              roll: remoteRes.roll,
              state: remoteRes.state ? projectPlayerState(remoteRes.state) : null,
            });
            return;
          } catch (mpErr) {
            if (!mpErr || mpErr.code !== 'MP_NETWORK_ERROR') throw mpErr;
          }
        }

        const active = resolveActiveCampaign();
        if (!active) {
          sendJson(res, 404, { code: 'NO_CAMPAIGN', message: '尚未选择活跃跑团。' });
          return;
        }

        const state = hydrateCampaignState(readState(active.statePath));
        const subAction = typeof body.subAction === 'string' ? body.subAction.trim() : 'roll';

        if (subAction === 'create') {
          const pending = createPendingRoll(state, body);
          const written = writeState(active.statePath, state);
          await onAfterMutation(active.id, written, 'pending-roll');
          sendJson(res, 200, {
            ok: true,
            pendingRoll: pending,
            state: projectPlayerState(written),
          });
          return;
        }

        if (subAction === 'cancel') {
          state.pendingRoll = null;
          const written = writeState(active.statePath, state);
          await onAfterMutation(active.id, written, 'cancel-roll');
          sendJson(res, 200, {
            ok: true,
            state: projectPlayerState(written),
          });
          return;
        }

        if (subAction === 'confirm-wakeup') {
          const lastRoll = state.lastManualRoll || (Array.isArray(state.rolls) && state.rolls[state.rolls.length - 1]) || null;
          const followupPrompt = (typeof body.followupPrompt === 'string' && body.followupPrompt.trim())
            || (lastRoll && lastRoll.followupPrompt)
            || (lastRoll ? `【玩家亲手掷骰结果】${lastRoll.actor} 进行「${lastRoll.label}」检定：${lastRoll.detail}。请据此继续推进剧情！` : '');
          if (!followupPrompt) {
            sendJson(res, 400, { code: 'NO_ROLL_TO_CONFIRM', message: '当前没有可提交的检定结果。' });
            return;
          }
          const wakeInfo = await wakeActiveAgentWithPrompt(followupPrompt);
          sendJson(res, 200, {
            ok: true,
            wokeGm: wakeInfo.wokeGm,
            wakeSkipped: wakeInfo.wakeSkipped,
            queued: wakeInfo.queued,
            followupPrompt,
            state: projectPlayerState(state),
          });
          return;
        }

        if (subAction === 'poker-duel' || body.checkMethod === 'poker_duel') {
          const duelRoll = await resolvePokerDuelState(state, body);
          const written = writeState(active.statePath, state);
          await onAfterMutation(active.id, written, 'poker-duel');
          sendJson(res, 200, {
            ok: true,
            roll: duelRoll,
            pokerDuel: duelRoll.pokerDuel,
            summary: duelRoll.detail,
            state: projectPlayerState(written),
          });
          return;
        }

        const isReroll = subAction === 'reroll' || body.reroll === true;
        const result = resolveManualRoll(state, {
          ...body,
          reroll: isReroll,
        });
        const written = writeState(active.statePath, state);
        await onAfterMutation(active.id, written, 'manual-roll');

        let wokeGm = false;
        let wakeSkipped = false;
        if (body.autoWakeGm === true && result.followupPrompt) {
          const wakeInfo = await wakeActiveAgentWithPrompt(result.followupPrompt);
          wokeGm = wakeInfo.wokeGm;
          wakeSkipped = wakeInfo.wakeSkipped;
        }

        const publicRoll = { ...result };
        delete publicRoll._rollContext;

        sendJson(res, 200, {
          ok: true,
          roll: publicRoll,
          wokeGm,
          wakeSkipped,
          state: projectPlayerState(written),
        });
      } catch (error) {
        sendJson(res, 400, {
          code: error && error.code ? error.code : 'MANUAL_ROLL_FAILED',
          message: error && error.message ? error.message : String(error),
        });
      }
    },
  }));

  /* ------------------------------------------------------------------------ */
  /* v2.0 经济与商城端点：POST /dsh-trpg/shop                                   */
  /* ------------------------------------------------------------------------ */

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: SHOP_ENDPOINT,
    auth: 'anonymous',
    handler: async (req, res) => {
      try {
        if (!checkPostWrite(req, res, 'shop-action')) return;
        let body;
        try {
          body = await readJsonBody(req);
        } catch (error) {
          sendJson(res, error && error.code === 'BODY_TOO_LARGE' ? 413 : 400, {
            code: error && error.code ? error.code : 'BAD_REQUEST',
            message: error && error.message ? error.message : '请求无效。',
          });
          return;
        }

        if (mpHost.hasActiveRoom() && !mpHost.isHost() && !mpHost.isOfflineDetached()) {
          try {
            const remoteRes = await mpHost.submitPlayerAction({ domain: 'shop', ...body });
            sendJson(res, 200, {
              ...remoteRes,
              ok: true,
              multiplayer: true,
              state: remoteRes.state ? projectPlayerState(remoteRes.state) : null,
            });
            return;
          } catch (mpErr) {
            if (!mpErr || mpErr.code !== 'MP_NETWORK_ERROR') throw mpErr;
          }
        }

        const active = resolveActiveCampaign();
        if (!active) {
          sendJson(res, 404, { code: 'NO_CAMPAIGN', message: '尚未选择活跃跑团。' });
          return;
        }

        const state = hydrateCampaignState(readState(active.statePath));
        const subAction = typeof body.subAction === 'string' ? body.subAction.trim() : 'buy';
        const actorId = typeof body.actorId === 'string' && body.actorId.trim() ? body.actorId.trim() : undefined;
        let actionResult = {};

        if (subAction === 'buy') {
          actionResult = buyShopItem(state, body.stockId || body.tplId, {
            actorId,
            qty: body.qty,
            autoEquip: body.autoEquip === true,
            autoOpenPack: body.autoOpenPack !== false,
          });
        } else if (subAction === 'sell') {
          actionResult = sellInventoryItem(state, body.itemId, body.qty || 1);
        } else if (subAction === 'equip') {
          actionResult = toggleEquipItem(state, body.itemId, body.equipped);
        } else if (subAction === 'use') {
          actionResult = useInventoryItem(state, body.itemId, { targetActor: body.targetActor });
        } else if (subAction === 'refresh') {
          actionResult = refreshShop(state, {
            actorId: actorId || 'pc',
            trigger: body.trigger,
            free: body.free === true,
            force: body.force === true,
            tier: body.tier,
          });
          actionResult.summary = actionResult.summary
            || `已刷新货架（触发方式：${actionResult.triggerUsed || '常规'}，当前品阶 T${actionResult.tier || 1}，余额 ${state.economy.balance} ${state.economy.currencyName}）`;
        } else if (subAction === 'currency') {
          const eco = setCurrencyPreset(state, body.preset || body);
          actionResult = { economy: eco, summary: `已切换货币设置为 ${eco.currencyName}（${eco.currencySymbol}）` };
        } else if (subAction === 'hub-revive') {
          actionResult = reviveOrRecallCharacter(state, body.actorId, {
            payHubCost: body.payHubCost !== false,
            mutationTrait: body.mutationTrait,
          });
        } else {
          sendJson(res, 400, { code: 'UNKNOWN_SHOP_ACTION', message: `不支持的商城动作：${subAction}` });
          return;
        }

        const written = writeState(active.statePath, state);
        await onAfterMutation(active.id, written, 'shop-action');
        sendJson(res, 200, {
          ok: true,
          result: actionResult,
          summary: actionResult.summary || '操作成功。',
          state: projectPlayerState(written, resolveViewContext(req, body)),
        });
      } catch (error) {
        sendJson(res, 400, {
          code: error && error.code ? error.code : 'SHOP_ACTION_FAILED',
          message: error && error.message ? error.message : String(error),
        });
      }
    },
  }));

  /* ------------------------------------------------------------------------ */
  /* v2.0 54 张扑克、三大跑团卡组与幸运小工具端点：POST /dsh-trpg/cards          */
  /* ------------------------------------------------------------------------ */

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: CARDS_ENDPOINT,
    auth: 'anonymous',
    handler: async (req, res) => {
      try {
        if (!checkPostWrite(req, res, 'card-action')) return;
        let body;
        try {
          body = await readJsonBody(req);
        } catch (error) {
          sendJson(res, error && error.code === 'BODY_TOO_LARGE' ? 413 : 400, {
            code: error && error.code ? error.code : 'BAD_REQUEST',
            message: error && error.message ? error.message : '请求无效。',
          });
          return;
        }

        if (mpHost.hasActiveRoom() && !mpHost.isHost() && !mpHost.isOfflineDetached()) {
          try {
            const remoteRes = await mpHost.submitPlayerAction({ domain: 'cards', ...body });
            sendJson(res, 200, {
              ...remoteRes,
              ok: true,
              multiplayer: true,
              state: remoteRes.state ? projectPlayerState(remoteRes.state) : null,
            });
            return;
          } catch (mpErr) {
            if (!mpErr || mpErr.code !== 'MP_NETWORK_ERROR') throw mpErr;
          }
        }

        const active = resolveActiveCampaign();
        if (!active) {
          sendJson(res, 404, { code: 'NO_CAMPAIGN', message: '尚未选择活跃跑团。' });
          return;
        }

        const state = hydrateCampaignState(readState(active.statePath));
        const subAction = typeof body.subAction === 'string' ? body.subAction.trim() : 'poker-draw';
        let actionResult = {};
        let summary = '';

        if (subAction === 'poker-draw') {
          actionResult = drawPoker(state, body.count || 1);
          summary = `抽得宿命扑克：${actionResult.drawn.map((c) => c.label).join(' ')} → 【${actionResult.evaluation.comboLabel}】`;
        } else if (subAction === 'poker-discard') {
          actionResult = discardPoker(state, body.cardId || 'all');
          summary = `已弃置 ${actionResult.discarded.length} 张扑克牌。`;
        } else if (subAction === 'poker-shuffle') {
          actionResult = shufflePoker(state);
          summary = '54 张宿命扑克已全部收回重洗！';
        } else if (subAction === 'deck-draw') {
          actionResult = drawCard(state, body.deckType || 'ability', body.count || 1);
          summary = `抽得${actionResult.deckLabel}：${actionResult.drawn.map((c) => `【${c.name}】`).join('、')}`;
        } else if (subAction === 'deck-play') {
          actionResult = playCard(state, body.deckType || 'ability', body.cardId, { targetActor: body.targetActor });
          summary = actionResult.summary;
        } else if (subAction === 'deck-reset') {
          actionResult = resetDeck(state, body.deckType || 'all');
          summary = '卡组已重新洗牌就绪。';
        } else if (subAction === 'coin') {
          actionResult = flipCoin(state);
          summary = actionResult.summary;
        } else if (subAction === 'fortune-stick') {
          actionResult = drawFortuneStick(state);
          summary = actionResult.summary;
        } else if (subAction === 'wheel') {
          actionResult = spinCrisisWheel(state, { chambers: body.chambers || 6, sectors: body.sectors });
          summary = actionResult.summary;
        } else {
          sendJson(res, 400, { code: 'UNKNOWN_CARD_ACTION', message: `不支持的卡牌/随机工具动作：${subAction}` });
          return;
        }

        const written = writeState(active.statePath, state);
        await onAfterMutation(active.id, written, 'card-action');
        sendJson(res, 200, {
          ok: true,
          result: actionResult,
          summary,
          state: projectPlayerState(written, resolveViewContext(req, body)),
        });
      } catch (error) {
        sendJson(res, 400, {
          code: error && error.code ? error.code : 'CARD_ACTION_FAILED',
          message: error && error.message ? error.message : String(error),
        });
      }
    },
  }));

  /* ------------------------------------------------------------------------ */
  /* v2.0 技能加点与角色成长端点：POST /dsh-trpg/skills                         */
  /* ------------------------------------------------------------------------ */

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: SKILLS_ENDPOINT,
    auth: 'anonymous',
    handler: async (req, res) => {
      try {
        if (!checkPostWrite(req, res, 'skill-action')) return;
        let body;
        try {
          body = await readJsonBody(req);
        } catch (error) {
          sendJson(res, error && error.code === 'BODY_TOO_LARGE' ? 413 : 400, {
            code: error && error.code ? error.code : 'BAD_REQUEST',
            message: error && error.message ? error.message : '请求无效。',
          });
          return;
        }

        if (mpHost.hasActiveRoom() && !mpHost.isHost() && !mpHost.isOfflineDetached()) {
          try {
            const remoteRes = await mpHost.submitPlayerAction({ domain: 'skills', ...body });
            sendJson(res, 200, {
              ...remoteRes,
              ok: true,
              multiplayer: true,
              state: remoteRes.state ? projectPlayerState(remoteRes.state) : null,
            });
            return;
          } catch (mpErr) {
            if (!mpErr || mpErr.code !== 'MP_NETWORK_ERROR') throw mpErr;
          }
        }

        const active = resolveActiveCampaign();
        if (!active) {
          sendJson(res, 404, { code: 'NO_CAMPAIGN', message: '尚未选择活跃跑团。' });
          return;
        }

        const state = hydrateCampaignState(readState(active.statePath));
        const subAction = typeof body.subAction === 'string' ? body.subAction.trim() : 'allocate';
        let actionResult = {};

        if (subAction === 'allocate') {
          actionResult = allocateSkillPoint(state, body.skillId, body.delta ?? 1);
        } else if (subAction === 'grant') {
          actionResult = grantProgression(state, {
            xp: body.xp,
            skillPoints: body.skillPoints,
            statPoints: body.statPoints,
          });
        } else if (subAction === 'stat-boost') {
          const attrKey = typeof body.attrKey === 'string' ? body.attrKey.trim() : '';
          if (!attrKey || !state.player) {
            sendJson(res, 400, { code: 'ATTR_KEY_REQUIRED', message: '请指定要提升的主角属性。' });
            return;
          }
          if ((state.progression.statPoints || 0) <= 0) {
            sendJson(res, 400, { code: 'INSUFFICIENT_STAT_POINTS', message: '当前没有剩余可分配属性点。' });
            return;
          }
          if (!state.player.attributes || typeof state.player.attributes !== 'object') {
            state.player.attributes = {};
          }
          const prev = Number(state.player.attributes[attrKey]) || 10;
          state.player.attributes[attrKey] = prev + 1;
          state.progression.statPoints -= 1;
          actionResult = {
            attrKey,
            value: state.player.attributes[attrKey],
            statPoints: state.progression.statPoints,
            summary: `属性【${attrKey}】提升至 ${state.player.attributes[attrKey]}（剩余属性点 ${state.progression.statPoints}）`,
          };
        } else {
          sendJson(res, 400, { code: 'UNKNOWN_SKILL_ACTION', message: `不支持的技能动作：${subAction}` });
          return;
        }

        const written = writeState(active.statePath, state);
        await onAfterMutation(active.id, written, 'skill-action');
        sendJson(res, 200, {
          ok: true,
          result: actionResult,
          summary: actionResult.summary || '技能更新成功。',
          state: projectPlayerState(written, resolveViewContext(req, body)),
        });
      } catch (error) {
        sendJson(res, 400, {
          code: error && error.code ? error.code : 'SKILL_ACTION_FAILED',
          message: error && error.message ? error.message : String(error),
        });
      }
    },
  }));

  /* ------------------------------------------------------------------------ */
  /* v2.1.0 技能验真 / 3960+ 词条检索应用 / 心理博弈狼人杀技能端点               */
  /* ------------------------------------------------------------------------ */

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: VERIFY_SHEET_ENDPOINT,
    auth: 'anonymous',
    handler: async (req, res) => {
      try {
        if (!checkPostWrite(req, res, 'verify-sheet')) return;
        let body;
        try {
          body = await readJsonBody(req);
        } catch (error) {
          sendJson(res, error && error.code === 'BODY_TOO_LARGE' ? 413 : 400, {
            code: error && error.code ? error.code : 'BAD_REQUEST',
            message: error && error.message ? error.message : '请求无效。',
          });
          return;
        }
        const active = resolveActiveCampaign();
        if (!active) {
          sendJson(res, 404, { code: 'NO_CAMPAIGN', message: '尚未选择活跃跑团。' });
          return;
        }
        const state = hydrateCampaignState(readState(active.statePath));
        const verifyRes = verifyCompanionSheetState(state, body);
        const written = writeState(active.statePath, state);
        await onAfterMutation(active.id, written, 'verify-sheet');
        let wokeGm = false;
        if (body.confrontInChat === true && verifyRes.promptForGm) {
          const w = await wakeActiveAgentWithPrompt(verifyRes.promptForGm);
          wokeGm = w.wokeGm;
        }
        sendJson(res, 200, {
          ...verifyRes,
          ok: true,
          wokeGm,
          state: projectPlayerState(written, resolveViewContext(req, body)),
        });
      } catch (error) {
        sendJson(res, 400, {
          code: error && error.code ? error.code : 'VERIFY_SHEET_FAILED',
          message: error && error.message ? error.message : String(error),
        });
      }
    },
  }));

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: TRAITS_ENDPOINT,
    auth: 'anonymous',
    handler: async (req, res) => {
      try {
        const tw = await ensureTraitsWerewolfLoaded();
        if (req.method === 'GET') {
          const url = new URL(req.url || '/', 'http://localhost');
          if (!tw) {
            sendJson(res, 200, { ok: true, total: 0, totalAvailable: 0, items: [], categories: [], rarities: [] });
            return;
          }
          const query = url.searchParams.get('q') || '';
          const category = url.searchParams.get('category') || undefined;
          const rarity = url.searchParams.get('rarity') || undefined;
          const limit = Math.max(1, Math.min(80, Number(url.searchParams.get('limit')) || 24));
          const offset = Math.max(0, Number(url.searchParams.get('offset')) || 0);
          const randomCount = Number(url.searchParams.get('random')) || 0;
          const openingOnly = url.searchParams.get('opening') === '1';

          if (openingOnly) {
            const items = randomCount > 0 && typeof tw.rollOpeningTraits === 'function'
              ? tw.rollOpeningTraits(Math.min(12, randomCount), { category })
              : (Array.isArray(tw.INITIAL_CORE_TRAITS) ? tw.INITIAL_CORE_TRAITS.slice(offset, offset + limit) : []);
            sendJson(res, 200, {
              ok: true,
              openingCore: true,
              totalAvailable: Array.isArray(tw.INITIAL_CORE_TRAITS) ? tw.INITIAL_CORE_TRAITS.length : items.length,
              total: Array.isArray(tw.INITIAL_CORE_TRAITS) ? tw.INITIAL_CORE_TRAITS.length : items.length,
              items,
              categories: tw.TRAIT_CATEGORIES || {},
              rarities: tw.TRAIT_RARITIES || {},
            });
            return;
          }

          if (randomCount > 0 && typeof tw.rollRandomTraits === 'function') {
            const rolled = tw.rollRandomTraits(Math.min(12, randomCount), { category });
            sendJson(res, 200, {
              ok: true,
              totalAvailable: typeof tw.getTotalTraitCount === 'function' ? tw.getTotalTraitCount() : rolled.length,
              items: rolled,
              categories: tw.TRAIT_CATEGORIES || {},
              rarities: tw.TRAIT_RARITIES || {},
            });
            return;
          }
          const found = typeof tw.searchTraits === 'function'
            ? tw.searchTraits({ query, category, rarity, limit, offset })
            : { total: 0, items: [] };
          sendJson(res, 200, {
            ok: true,
            totalAvailable: typeof tw.getTotalTraitCount === 'function' ? tw.getTotalTraitCount() : found.total,
            openingCoreCount: Array.isArray(tw.INITIAL_CORE_TRAITS) ? tw.INITIAL_CORE_TRAITS.length : 0,
            total: found.total,
            items: found.items,
            categories: tw.TRAIT_CATEGORIES || {},
            rarities: tw.TRAIT_RARITIES || {},
          });
          return;
        }
        if (!checkPostWrite(req, res, ['apply-traits', 'trait-draft'])) return;
        let body;
        try {
          body = await readJsonBody(req);
        } catch (error) {
          sendJson(res, error && error.code === 'BODY_TOO_LARGE' ? 413 : 400, {
            code: error && error.code ? error.code : 'BAD_REQUEST',
            message: error && error.message ? error.message : '请求无效。',
          });
          return;
        }
        if (!tw || typeof tw.applyCharacterTraits !== 'function') {
          sendJson(res, 503, { code: 'TRAITS_UNAVAILABLE', message: '词条引擎尚未就绪。' });
          return;
        }
        const active = resolveActiveCampaign();
        if (!active) {
          sendJson(res, 404, { code: 'NO_CAMPAIGN', message: '尚未选择活跃跑团。' });
          return;
        }
        const viewCtx = resolveViewContext(req, body);
        const state = hydrateCampaignState(readState(active.statePath));
        const subAction = typeof body.subAction === 'string' ? body.subAction.trim() : 'apply';
        const targetActorId = body.actorId || body.actor || viewCtx.viewerId || 'pc';

        if (subAction === 'draw-midgame') {
          const draft = tw.drawMidGameTraitChoices(state, targetActorId, {
            count: Number(body.count) || 3,
            triggerReason: body.triggerReason || body.reason || '局中觉醒里程碑',
            category: body.category,
            allowCursed: body.allowCursed === true,
            rerollsLeft: body.rerollsLeft !== undefined ? Number(body.rerollsLeft) : 1,
          });
          const written = writeState(active.statePath, state);
          await onAfterMutation(active.id, written, 'trait-draft');
          sendJson(res, 200, {
            ok: true,
            draft,
            summary: `✨ 已为「${draft.actorName || targetActorId}」开启局中三选一词条觉醒抽卡！`,
            state: projectPlayerState(written, viewCtx),
          });
          return;
        }

        if (subAction === 'reroll-draft') {
          const draft = tw.rerollTraitDraft(state, targetActorId, {
            category: body.category,
            allowCursed: body.allowCursed === true,
          });
          const written = writeState(active.statePath, state);
          await onAfterMutation(active.id, written, 'trait-draft');
          sendJson(res, 200, {
            ok: true,
            draft,
            summary: `🎲 已重抽词条觉醒池（剩余重抽次数：${draft.rerollsLeft}）。`,
            state: projectPlayerState(written, viewCtx),
          });
          return;
        }

        if (subAction === 'claim-draft') {
          const claimed = tw.claimTraitDraftChoice(state, targetActorId, body.traitId);
          const written = writeState(active.statePath, state);
          await onAfterMutation(active.id, written, 'trait-draft');
          sendJson(res, 200, {
            ok: true,
            claimed,
            summary: `✨ 觉醒成功！已装备词条【${(claimed.trait && claimed.trait.name) || body.traitId}】！`,
            state: projectPlayerState(written, viewCtx),
          });
          return;
        }

        const applied = tw.applyCharacterTraits(
          state,
          targetActorId,
          Array.isArray(body.traitIds) ? body.traitIds : [],
          { replace: body.replace === true },
        );
        const written = writeState(active.statePath, state);
        await onAfterMutation(active.id, written, 'apply-traits');
        sendJson(res, 200, {
          ok: true,
          applied,
          summary: `已为角色「${(applied.actor && applied.actor.name) || targetActorId}」装备 ${applied.appliedTraits.length} 枚特殊词条！`,
          state: projectPlayerState(written, viewCtx),
        });
      } catch (error) {
        sendJson(res, 400, {
          code: error && error.code ? error.code : 'TRAITS_ACTION_FAILED',
          message: error && error.message ? error.message : String(error),
        });
      }
    },
  }));

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: SOCIAL_ENDPOINT,
    auth: 'anonymous',
    handler: async (req, res) => {
      try {
        const tw = await ensureTraitsWerewolfLoaded();
        if (req.method === 'GET') {
          sendJson(res, 200, {
            ok: true,
            roles: (tw && tw.WEREWOLF_ROLES) || {},
          });
          return;
        }
        if (!checkPostWrite(req, res, 'social-action')) return;
        let body;
        try {
          body = await readJsonBody(req);
        } catch (error) {
          sendJson(res, error && error.code === 'BODY_TOO_LARGE' ? 413 : 400, {
            code: error && error.code ? error.code : 'BAD_REQUEST',
            message: error && error.message ? error.message : '请求无效。',
          });
          return;
        }
        if (!tw) {
          sendJson(res, 503, { code: 'SOCIAL_ENGINE_UNAVAILABLE', message: '心理博弈与狼人杀技能引擎尚未就绪。' });
          return;
        }
        const active = resolveActiveCampaign();
        if (!active) {
          sendJson(res, 404, { code: 'NO_CAMPAIGN', message: '尚未选择活跃跑团。' });
          return;
        }
        const state = hydrateCampaignState(readState(active.statePath));
        const sub = String(body.subAction || 'use_skill').trim();
        let result;
        let summary = '';
        if (sub === 'assign_roles') {
          result = tw.assignSocialRoles(state, body.roleMap || body.roles || 'auto');
          summary = '🐺 已完成本局心理博弈/狼人杀身份牌暗中分配！';
        } else if (sub === 'vote') {
          result = tw.castSocialVote(state, body.votes || {});
          summary = (result && result.summary) || '🗳️ 本轮放逐投票已结算！';
        } else {
          result = tw.useWerewolfSkill(state, {
            actorId: body.actorId || 'pc',
            skillId: body.skillId,
            targetActorId: body.targetActorId,
            secondaryTargetId: body.secondaryTargetId,
            elixirMode: body.elixirMode,
          });
          summary = (result && (result.narrativePrompt || result.summary || result.verdict)) || '🐺 身份技能已发动！';
        }
        const written = writeState(active.statePath, state);
        await onAfterMutation(active.id, written, 'social-action');
        sendJson(res, 200, {
          ok: true,
          result,
          summary,
          state: projectPlayerState(written),
        });
      } catch (error) {
        sendJson(res, 400, {
          code: error && error.code ? error.code : 'SOCIAL_ACTION_FAILED',
          message: error && error.message ? error.message : String(error),
        });
      }
    },
  }));

  /* ------------------------------------------------------------------------ */
  /* v2.2.0 纯文字大世界地图、迷雾探索、副本邀约组队与多视角平行叙事端点         */
  /* ------------------------------------------------------------------------ */

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: MAP_ENDPOINT,
    auth: 'anonymous',
    handler: async (req, res) => {
      try {
        const wm = await ensureWorldMapLoaded();
        const active = resolveActiveCampaign();
        if (!active) {
          sendJson(res, 404, { code: 'NO_CAMPAIGN', message: '尚未选择活跃跑团。' });
          return;
        }
        if (req.method === 'GET') {
          const state = hydrateCampaignState(readState(active.statePath));
          if (wm && typeof wm.ensureWorldMap === 'function') wm.ensureWorldMap(state);
          const projected = projectPlayerState(state, resolveViewContext(req));
          sendJson(res, 200, {
            ok: true,
            worldMap: projected.worldMap || null,
            party: projected.party || [],
            player: projected.player || null,
          });
          return;
        }
        if (!checkPostWrite(req, res, 'map-action')) return;
        let body;
        try {
          body = await readJsonBody(req);
        } catch (error) {
          sendJson(res, error && error.code === 'BODY_TOO_LARGE' ? 413 : 400, {
            code: error && error.code ? error.code : 'BAD_REQUEST',
            message: error && error.message ? error.message : '请求无效。',
          });
          return;
        }
        if (!wm) {
          sendJson(res, 503, { code: 'WORLD_MAP_UNAVAILABLE', message: '大世界地图引擎尚未就绪。' });
          return;
        }
        const state = hydrateCampaignState(readState(active.statePath));
        const subAction = typeof body.subAction === 'string' ? body.subAction.trim() : 'travel';
        const result = executeWorldMapActionSync(wm, state, subAction, body);
        const written = writeState(active.statePath, state);
        await onAfterMutation(active.id, written, 'map-action');
        let wokeGm = false;
        if (body.wakeGm === true && result && result.followupPrompt) {
          const w = await wakeActiveAgentWithPrompt(result.followupPrompt);
          wokeGm = w.wokeGm;
        }
        sendJson(res, 200, {
          ok: true,
          subAction,
          result,
          wokeGm,
          summary: (result && (result.summary || result.responseLine || result.message)) || '地图操作已完成。',
          state: projectPlayerState(written, resolveViewContext(req, body)),
        });
      } catch (error) {
        sendJson(res, 400, {
          code: error && error.code ? error.code : 'MAP_ACTION_FAILED',
          message: error && error.message ? error.message : String(error),
        });
      }
    },
  }));

  /* ------------------------------------------------------------------------ */
  /* v2.3.0 导演模式 PIN 鉴权、活态世界 NPC 看板、双层感知账本与一键在线更新    */
  /* ------------------------------------------------------------------------ */

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: DIRECTOR_AUTH_ENDPOINT,
    auth: 'anonymous',
    handler: async (req, res) => {
      try {
        if (!checkPostWrite(req, res, 'director-auth')) return;
        let body;
        try {
          body = await readJsonBody(req);
        } catch (error) {
          sendJson(res, error && error.code === 'BODY_TOO_LARGE' ? 413 : 400, {
            code: error && error.code ? error.code : 'BAD_REQUEST',
            message: error && error.message ? error.message : '请求无效。',
          });
          return;
        }
        const active = resolveActiveCampaign();
        const subAction = typeof body.subAction === 'string' ? body.subAction.trim() : 'unlock';
        const state = active ? hydrateCampaignState(readState(active.statePath)) : { directorConfig: normalizeDirectorConfig({}) };
        const viewerId = typeof body.viewerId === 'string' && body.viewerId.trim() ? body.viewerId.trim() : 'pc';

        if (subAction === 'lock') {
          const curTok = extractHeader(req, 'x-dsh-trpg-director-token') || (typeof body.directorToken === 'string' ? body.directorToken.trim() : '');
          if (curTok) directorSessionTokens.delete(curTok);
          sendJson(res, 200, {
            ok: true,
            viewMode: 'player',
            message: '已切回严格游玩模式（视角隔离生效）。',
            state: active ? projectPlayerState(state, { viewerId, viewMode: 'player' }) : null,
          });
          return;
        }

        if (subAction === 'change-pin') {
          if (!active) {
            sendJson(res, 404, { code: 'NO_CAMPAIGN', message: '尚未选择活跃跑团。' });
            return;
          }
          const viewCtx = resolveViewContext(req, body);
          const currentPin = typeof body.currentPin === 'string' ? body.currentPin : undefined;
          if (!viewCtx.directorAuthenticated && !currentPin) {
            sendJson(res, 403, { code: 'DIRECTOR_PIN_INVALID', message: '修改导演模式密码需要先解锁导演模式或提供当前密码。' });
            return;
          }
          const changed = setDirectorPin(state, body.newPin, viewCtx.directorAuthenticated ? undefined : currentPin);
          const written = writeState(active.statePath, state);
          await onAfterMutation(active.id, written, 'director-auth');
          sendJson(res, 200, {
            ok: true,
            message: (changed && changed.message) || '导演模式密码已更新！',
            state: projectPlayerState(written, { viewerId, viewMode: 'director' }),
          });
          return;
        }

        const candidatePin = body.pin !== undefined ? body.pin : body.password;
        const verified = verifyDirectorPin(state, candidatePin);
        if (!verified || verified.ok !== true) {
          sendJson(res, 403, {
            ok: false,
            code: 'DIRECTOR_PIN_INVALID',
            message: (verified && verified.message) || '导演模式密码错误（默认密码 trpg2026）。',
          });
          return;
        }
        const token = randomUUID();
        directorSessionTokens.add(token);
        sendJson(res, 200, {
          ok: true,
          viewMode: 'director',
          directorToken: token,
          message: verified.message || '🔓 已解锁导演模式（全知视角已开启）。',
          state: active ? projectPlayerState(state, { viewerId, viewMode: 'director' }) : null,
        });
      } catch (error) {
        const status = error && error.code === 'DIRECTOR_PIN_INVALID' ? 403 : 400;
        sendJson(res, status, {
          ok: false,
          code: (error && error.code) || 'DIRECTOR_AUTH_FAILED',
          message: error && error.message ? error.message : String(error),
        });
      }
    },
  }));

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: NPCS_ENDPOINT,
    auth: 'anonymous',
    handler: async (req, res) => {
      try {
        const active = resolveActiveCampaign();
        if (!active) {
          sendJson(res, 404, { code: 'NO_CAMPAIGN', message: '尚未选择活跃跑团。' });
          return;
        }
        if (req.method === 'GET') {
          const url = new URL(req.url || '/', 'http://localhost');
          const viewCtx = resolveViewContext(req, url);
          const projected = projectPlayerState(readState(active.statePath), viewCtx);
          sendJson(res, 200, {
            ok: true,
            viewMode: viewCtx.viewMode,
            npcs: Array.isArray(projected.npcs) ? projected.npcs : [],
          });
          return;
        }
        if (!checkPostWrite(req, res, 'npc-action')) return;
        let body;
        try {
          body = await readJsonBody(req);
        } catch (error) {
          sendJson(res, error && error.code === 'BODY_TOO_LARGE' ? 413 : 400, {
            code: error && error.code ? error.code : 'BAD_REQUEST',
            message: error && error.message ? error.message : '请求无效。',
          });
          return;
        }
        const viewCtx = resolveViewContext(req, body);
        const state = hydrateCampaignState(readState(active.statePath));
        ensureNpcBoard(state);
        const sub = typeof body.subAction === 'string' ? body.subAction.trim() : 'interact';
        let result;
        let summary = '';
        if (sub === 'upsert') {
          const npc = upsertNpc(state, body.npc || body);
          result = { ok: true, npc, advancesMainPlot: false };
          summary = `已登记活态世界 NPC「${npc.name || npc.id}」`;
        } else {
          result = interactWithNpc(state, {
            npcId: body.npcId || body.id,
            actorId: body.actorId || viewCtx.viewerId || 'pc',
            actionType: body.actionType || 'chat',
            offerId: body.offerId,
            offerItem: body.offerItem,
            offerGold: body.offerGold,
            questId: body.questId,
            complete: body.complete === true,
            note: body.note,
          });
          summary = result.summary || '已完成 NPC 互动（不推进主线）。';
        }
        const written = writeState(active.statePath, state);
        await onAfterMutation(active.id, written, 'npc-action');
        let wokeGm = false;
        if (body.wakeGm === true && result && result.followupPrompt) {
          const w = await wakeActiveAgentWithPrompt(result.followupPrompt);
          wokeGm = w.wokeGm;
        }
        sendJson(res, 200, {
          ok: true,
          result,
          advancesMainPlot: false,
          wokeGm,
          summary,
          state: projectPlayerState(written, viewCtx),
        });
      } catch (error) {
        sendJson(res, 400, {
          code: (error && error.code) || 'NPC_ACTION_FAILED',
          message: error && error.message ? error.message : String(error),
        });
      }
    },
  }));

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: PERCEIVED_ENDPOINT,
    auth: 'anonymous',
    handler: async (req, res) => {
      try {
        if (!checkPostWrite(req, res, 'update-perceived')) return;
        let body;
        try {
          body = await readJsonBody(req);
        } catch (error) {
          sendJson(res, error && error.code === 'BODY_TOO_LARGE' ? 413 : 400, {
            code: error && error.code ? error.code : 'BAD_REQUEST',
            message: error && error.message ? error.message : '请求无效。',
          });
          return;
        }
        const active = resolveActiveCampaign();
        if (!active) {
          sendJson(res, 404, { code: 'NO_CAMPAIGN', message: '尚未选择活跃跑团。' });
          return;
        }
        const viewCtx = resolveViewContext(req, body);
        const state = hydrateCampaignState(readState(active.statePath));
        ensurePerceivedLedger(state);
        const result = (body.hpDelta !== undefined || body.qiDelta !== undefined)
          ? adjustPerceivedVital(state, {
            viewerId: body.viewerId || viewCtx.viewerId || 'pc',
            targetActorId: body.targetActorId || body.actorId,
            hpDelta: body.hpDelta,
            qiDelta: body.qiDelta,
            note: body.note,
          })
          : updatePerceivedSheet(state, {
            viewerId: body.viewerId || viewCtx.viewerId || 'pc',
            targetActorId: body.targetActorId || body.actorId,
            knownRole: body.knownRole,
            knownBio: body.knownBio,
            attributes: body.attributes,
            hp: body.hp,
            maxHp: body.maxHp,
            qi: body.qi,
            maxQi: body.maxQi,
            items: body.items,
            abilities: body.abilities,
            note: body.note,
            source: body.source || 'player-note',
          });
        const written = writeState(active.statePath, state);
        await onAfterMutation(active.id, written, 'update-perceived');
        sendJson(res, 200, {
          ok: true,
          result,
          summary: (result && result.summary) || '已更新角色感知笔记。',
          state: projectPlayerState(written, viewCtx),
        });
      } catch (error) {
        sendJson(res, 400, {
          code: (error && error.code) || 'PERCEIVED_UPDATE_FAILED',
          message: error && error.message ? error.message : String(error),
        });
      }
    },
  }));

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: UPDATE_CHECK_ENDPOINT,
    auth: 'anonymous',
    handler: async (req, res) => {
      try {
        if (req.method !== 'GET') {
          res.setHeader('allow', 'GET');
          sendJson(res, 405, { code: 'METHOD_NOT_ALLOWED', message: '只能 GET。' });
          return;
        }
        const info = await checkPluginUpdate({
          pkgDir: PLUGIN_ROOT_DIR,
          ...(config.updaterOptions && typeof config.updaterOptions === 'object' ? config.updaterOptions : {}),
        });
        sendJson(res, 200, info);
      } catch (error) {
        sendJson(res, 502, {
          ok: false,
          code: (error && error.code) || 'UPDATE_CHECK_FAILED',
          message: error && error.message ? error.message : String(error),
        });
      }
    },
  }));

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: UPDATE_APPLY_ENDPOINT,
    auth: 'anonymous',
    handler: async (req, res) => {
      try {
        if (!checkPostWrite(req, res, 'apply-update')) return;
        let body;
        try {
          body = await readJsonBody(req);
        } catch (error) {
          sendJson(res, error && error.code === 'BODY_TOO_LARGE' ? 413 : 400, {
            code: error && error.code ? error.code : 'BAD_REQUEST',
            message: error && error.message ? error.message : '请求无效。',
          });
          return;
        }
        const result = await applyPluginUpdate({
          pkgDir: PLUGIN_ROOT_DIR,
          dshHomeDir: config.dshHomeDir,
          ...(config.updaterOptions && typeof config.updaterOptions === 'object' ? config.updaterOptions : {}),
          ...(body && body.dshProfile ? { dshProfile: body.dshProfile } : {}),
        });
        sendJson(res, 200, result);
      } catch (error) {
        const status = error && error.code === 'UPDATE_CHECKSUM_MISMATCH' ? 422 : 500;
        sendJson(res, status, {
          ok: false,
          code: (error && error.code) || 'UPDATE_APPLY_FAILED',
          message: error && error.message ? error.message : String(error),
        });
      }
    },
  }));

  /* ------------------------------------------------------------------------ */
  /* v2.3.0 云端多槽位存档库与平行时空分支端点：/dsh-trpg/vault*                 */
  /* ------------------------------------------------------------------------ */

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: VAULT_ENDPOINT,
    auth: 'anonymous',
    handler: async (req, res) => {
      try {
        if (req.method !== 'GET') {
          res.setHeader('allow', 'GET');
          sendJson(res, 405, { code: 'METHOD_NOT_ALLOWED', message: '只能 GET。' });
          return;
        }
        const url = new URL(req.url || '/', 'http://localhost');
        const campaignId = url.searchParams.get('campaignId') || undefined;
        const result = await mpHost.listVaultSlots({ campaignId });
        sendJson(res, 200, result);
      } catch (error) {
        const status = error && error.code === 'MP_NOT_CONFIGURED' ? 400 : 502;
        sendJson(res, status, {
          ok: false,
          code: (error && error.code) || 'VAULT_LIST_FAILED',
          message: error && error.message ? error.message : String(error),
        });
      }
    },
  }));

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: VAULT_UPLOAD_ENDPOINT,
    auth: 'anonymous',
    handler: async (req, res) => {
      try {
        if (!checkPostWrite(req, res, 'vault-upload')) return;
        let body;
        try {
          body = await readJsonBody(req);
        } catch (error) {
          sendJson(res, error && error.code === 'BODY_TOO_LARGE' ? 413 : 400, {
            code: error && error.code ? error.code : 'BAD_REQUEST',
            message: error && error.message ? error.message : '请求无效。',
          });
          return;
        }
        const active = resolveActiveCampaign();
        const cid = (typeof body.campaignId === 'string' && body.campaignId.trim())
          || (active && active.id)
          || '';
        const targetPath = cid ? getCampaignStatePath(dataDir, cid, statePath) : (active && active.statePath);
        if (!targetPath || !fs.existsSync(targetPath)) {
          sendJson(res, 404, { code: 'NO_CAMPAIGN', message: '找不到可上传的本地跑团存档。' });
          return;
        }
        const diskState = hydrateCampaignState(readState(targetPath));
        const uploaded = await mpHost.uploadVaultSlot({
          state: diskState,
          campaignId: cid || (diskState.campaign && diskState.campaign.id),
          label: body.label,
          branchName: body.branchName,
          parentSlotId: body.parentSlotId,
          mode: body.mode || 'snapshot',
          slotKind: body.slotKind,
          targetSlotId: body.targetSlotId,
        });
        sendJson(res, 200, {
          ok: true,
          slot: uploaded.slot,
          summary: body.mode === 'branch'
            ? `🌿 已将当前进度上传为新平行时空分支「${body.branchName || body.label || '平行时空'}」！`
            : `📸 已备份当前进度到云端存档库（rev ${diskState.revision ?? 0}）！`,
        });
      } catch (error) {
        const status = error && error.code === 'MP_NOT_CONFIGURED' ? 400 : 502;
        sendJson(res, status, {
          ok: false,
          code: (error && error.code) || 'VAULT_UPLOAD_FAILED',
          message: error && error.message ? error.message : String(error),
        });
      }
    },
  }));

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: VAULT_DOWNLOAD_ENDPOINT,
    auth: 'anonymous',
    handler: async (req, res) => {
      try {
        if (!checkPostWrite(req, res, 'vault-download')) return;
        let body;
        try {
          body = await readJsonBody(req);
        } catch (error) {
          sendJson(res, error && error.code === 'BODY_TOO_LARGE' ? 413 : 400, {
            code: error && error.code ? error.code : 'BAD_REQUEST',
            message: error && error.message ? error.message : '请求无效。',
          });
          return;
        }
        const viewCtx = resolveViewContext(req, body);
        const downloaded = await mpHost.downloadVaultSlot({
          slotId: body.slotId,
          activate: body.activate !== false,
        });
        sendJson(res, 200, {
          ok: true,
          slot: downloaded.slot,
          campaignId: downloaded.campaignId,
          summary: `⬇️ 已下载云端槽位至本机开玩（分支来源：${downloaded.slot && downloaded.slot.slotId ? downloaded.slot.slotId : body.slotId}）！`,
          state: projectPlayerState(downloaded.state, viewCtx),
        });
      } catch (error) {
        const status = error && (error.code === 'MP_NOT_CONFIGURED' || error.code === 'SLOT_ID_REQUIRED') ? 400 : 502;
        sendJson(res, status, {
          ok: false,
          code: (error && error.code) || 'VAULT_DOWNLOAD_FAILED',
          message: error && error.message ? error.message : String(error),
        });
      }
    },
  }));

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: VAULT_DELETE_ENDPOINT,
    auth: 'anonymous',
    handler: async (req, res) => {
      try {
        if (!checkPostWrite(req, res, 'vault-delete')) return;
        let body;
        try {
          body = await readJsonBody(req);
        } catch (error) {
          sendJson(res, error && error.code === 'BODY_TOO_LARGE' ? 413 : 400, {
            code: error && error.code ? error.code : 'BAD_REQUEST',
            message: error && error.message ? error.message : '请求无效。',
          });
          return;
        }
        const removed = await mpHost.deleteVaultSlot({ slotId: body.slotId });
        sendJson(res, 200, {
          ok: true,
          ...removed,
          summary: '🗑 已删除该云端存档槽位。',
        });
      } catch (error) {
        sendJson(res, 400, {
          ok: false,
          code: (error && error.code) || 'VAULT_DELETE_FAILED',
          message: error && error.message ? error.message : String(error),
        });
      }
    },
  }));

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: CONFIG_EXPORT_ENDPOINT,
    auth: 'anonymous',
    handler: async (req, res) => {
      try {
        if (req.method !== 'GET') {
          res.setHeader('allow', 'GET');
          sendJson(res, 405, { code: 'METHOD_NOT_ALLOWED', message: '只能 GET。' });
          return;
        }
        const url = new URL(req.url || '/', 'http://localhost');
        const includeKeys = url.searchParams.get('includeKeys') === '1';
        const mpSt = mpHost.getStatus();
        const exported = await modelConfig.exportUnifiedConfig({
          serverInfo: {
            serverUrl: mpSt.serverUrl || '',
            lanUrl: mpSt.lanUrl || '',
            publicUrl: mpSt.publicUrl || '',
          },
          includeKeys,
        });
        sendJson(res, 200, exported);
      } catch (error) {
        sendJson(res, 500, {
          ok: false,
          code: (error && error.code) || 'CONFIG_EXPORT_FAILED',
          message: error && error.message ? error.message : String(error),
        });
      }
    },
  }));

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: CONFIG_IMPORT_ENDPOINT,
    auth: 'anonymous',
    handler: async (req, res) => {
      try {
        if (!checkPostWrite(req, res, 'import-config')) return;
        let body;
        try {
          body = await readJsonBody(req, 512 * 1024);
        } catch (error) {
          sendJson(res, error && error.code === 'BODY_TOO_LARGE' ? 413 : 400, {
            code: error && error.code ? error.code : 'BAD_REQUEST',
            message: error && error.message ? error.message : '请求无效。',
          });
          return;
        }
        const rawInput = body.config !== undefined ? body.config : (body.content !== undefined ? body.content : body);
        const imported = modelConfig.importUnifiedConfig(rawInput, typeof body.filename === 'string' ? body.filename : '');
        let serverSaved = null;
        if (imported.server && (imported.server.activeUrl || imported.server.lanUrl || imported.server.publicUrl)) {
          try {
            serverSaved = mpHost.saveServerUrls(imported.server);
          } catch {
            serverSaved = null;
          }
        }
        const currentAgent = findCurrentAgent();
        if (currentAgent) {
          await modelConfig.applyModelAndThinkingConfig(currentAgent);
        }
        const fullModelCfg = await modelConfig.getFullStatus(currentAgent);
        sendJson(res, 200, {
          ok: true,
          formatDetected: imported.formatDetected,
          summary: `✅ 已导入配置（${imported.formatDetected} · ${imported.saved.providerId || '自动'}/${imported.saved.modelId || '自动'}${serverSaved && serverSaved.serverUrl ? ` · 服务器 ${serverSaved.serverUrl}` : ''}）`,
          modelConfig: fullModelCfg,
          server: serverSaved,
        });
      } catch (error) {
        sendJson(res, 400, {
          ok: false,
          code: (error && error.code) || 'CONFIG_IMPORT_FAILED',
          message: error && error.message ? error.message : String(error),
        });
      }
    },
  }));

  /* ------------------------------------------------------------------------ */
  /* 原生模型与深度思考配置端点：GET / POST /dsh-trpg/model-config             */
  /* ------------------------------------------------------------------------ */

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: MODEL_CONFIG_ENDPOINT,
    auth: 'anonymous',
    handler: async (req, res) => {
      try {
        if (req.method === 'GET') {
          const status = await modelConfig.getFullStatus(findCurrentAgent());
          sendJson(res, 200, status);
          return;
        }
        if (req.method !== 'POST') {
          res.setHeader('allow', 'GET, POST');
          sendJson(res, 405, { code: 'METHOD_NOT_ALLOWED', message: '只支持 GET 或 POST。' });
          return;
        }
        if (!checkPostWrite(req, res, 'save-model-config')) return;

        let body;
        try {
          body = await readJsonBody(req);
        } catch (error) {
          sendJson(res, error && error.code === 'BODY_TOO_LARGE' ? 413 : 400, {
            code: error && error.code ? error.code : 'BAD_REQUEST',
            message: error && error.message ? error.message : '请求无效。',
          });
          return;
        }

        try {
          modelConfig.saveConfig({
            providerId: body.providerId,
            modelId: body.modelId,
            thinkingMode: body.thinkingMode,
            ...(body.reasoningEffort !== undefined ? { reasoningEffort: body.reasoningEffort } : {}),
          });
        } catch (error) {
          if (error && error.code === 'INVALID_THINKING_MODE') {
            sendJson(res, 400, { code: error.code, message: error.message });
            return;
          }
          throw error;
        }

        const currentAgent = findCurrentAgent();
        if (currentAgent) {
          await modelConfig.applyModelAndThinkingConfig(currentAgent);
        }
        const updatedStatus = await modelConfig.getFullStatus(currentAgent);
        sendJson(res, 200, updatedStatus);
      } catch (error) {
        sendJson(res, 500, {
          code: error && error.code ? error.code : 'MODEL_CONFIG_FAILED',
          message: error && error.message ? error.message : String(error),
        });
      }
    },
  }));

  /* ------------------------------------------------------------------------ */
  /* 多人联机端点：/dsh-trpg/mp/*                                               */
  /* ------------------------------------------------------------------------ */

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: MP_STATUS_ENDPOINT,
    auth: 'anonymous',
    handler: async (req, res) => {
      try {
        if (req.method !== 'GET') {
          res.setHeader('allow', 'GET');
          sendJson(res, 405, { code: 'METHOD_NOT_ALLOWED', message: '只能 GET。' });
          return;
        }
        const url = new URL(req.url || '/', 'http://localhost');
        if (url.searchParams.get('refresh') === '1') {
          await mpHost.refreshRoomsList();
        }
        sendJson(res, 200, mpHost.getStatus());
      } catch (error) {
        sendJson(res, 500, {
          code: error && error.code ? error.code : 'MP_STATUS_FAILED',
          message: error && error.message ? error.message : String(error),
        });
      }
    },
  }));

  function registerMpPost(endpoint, actionName, fn) {
    const allowedActions = [actionName, actionName.replace(/^mp-/, ''), 'mp'];
    ctx.effect(() => ctx.webServer.register({
      kind: 'exact',
      path: endpoint,
      auth: 'anonymous',
      handler: async (req, res) => {
        try {
          if (!checkPostWrite(req, res, allowedActions)) return;
          let body;
          try {
            body = await readJsonBody(req);
          } catch (error) {
            sendJson(res, error && error.code === 'BODY_TOO_LARGE' ? 413 : 400, {
              code: error && error.code ? error.code : 'BAD_REQUEST',
              message: error && error.message ? error.message : '请求无效。',
            });
            return;
          }
          const result = await fn(body);
          sendJson(res, 200, result);
        } catch (error) {
          const status = error && Number.isInteger(error.status)
            ? error.status
            : (error && (error.code === 'INVALID_SERVER_URL' || error.code === 'ROOM_CODE_REQUIRED' || error.code === 'TARGET_REQUIRED')
              ? 400
              : (error && error.code === 'MP_NETWORK_ERROR' ? 502 : 400));
          sendJson(res, status, {
            code: error && error.code ? error.code : 'MP_ACTION_FAILED',
            message: error && error.message ? error.message : String(error),
          });
        }
      },
    }));
  }

  registerMpPost(MP_CONNECT_ENDPOINT, 'mp-connect', async (body) => mpHost.connectServer(body));
  registerMpPost(MP_RESYNC_ENDPOINT, 'mp-resync', async () => mpHost.reconnectAndSync());

  registerMpPost(MP_CREATE_ROOM_ENDPOINT, 'mp-create-room', async (body) => {
    const requestedCid = typeof body.campaignId === 'string' && body.campaignId.trim()
      ? body.campaignId.trim()
      : getActiveCampaignId(dataDir, statePath);
    let initialState = body.state && typeof body.state === 'object' ? body.state : undefined;
    if (!initialState && requestedCid) {
      const target = getCampaignStatePath(dataDir, requestedCid, statePath);
      if (target && fs.existsSync(target)) {
        initialState = readState(target);
      }
    }
    return mpHost.createRoom({
      nickname: body.nickname,
      pin: body.pin,
      turnMode: body.turnMode,
      gmMode: body.gmMode,
      state: initialState,
      campaignId: requestedCid,
    });
  });

  registerMpPost(MP_JOIN_ROOM_ENDPOINT, 'mp-join-room', async (body) => mpHost.joinRoom(body));
  registerMpPost(MP_LEAVE_ROOM_ENDPOINT, 'mp-leave-room', async () => mpHost.leaveRoom());
  registerMpPost(MP_CLAIM_ENDPOINT, 'mp-claim', async (body) => mpHost.claimActor(body));
  registerMpPost(MP_SUBMIT_ENDPOINT, 'mp-submit', async (body) => mpHost.submitAction(body));
  registerMpPost(MP_SETTLE_ENDPOINT, 'mp-settle', async () => mpHost.settleRound());
  registerMpPost(MP_MODE_ENDPOINT, 'mp-mode', async (body) => mpHost.setTurnMode(body));
  registerMpPost(MP_TRANSFER_HOST_ENDPOINT, 'mp-transfer-host', async (body) => mpHost.transferHost(body));
  registerMpPost(MP_AUTOPILOT_ENDPOINT, 'mp-autopilot', async (body) => {
    if (mpHost.hasActiveRoom() && !mpHost.isOfflineDetached()) {
      return mpHost.setAutopilot(body);
    }
    const active = resolveActiveCampaign();
    if (!active) {
      const err = new Error('当前没有活跃的跑团或联机房间。');
      err.code = 'NO_ACTIVE_ROOM';
      throw err;
    }
    const state = hydrateCampaignState(readState(active.statePath));
    const ap = setActorAutopilot(state, body.actorId || 'pc', {
      enabled: body.enabled !== false,
      style: body.style || 'conservative',
      reason: body.reason,
    });
    const written = writeState(active.statePath, state);
    return { ok: true, autopilot: ap, state: projectPlayerState(written) };
  });
  registerMpPost(MP_AWAY_DIGEST_ENDPOINT, 'mp-away-digest', async (body) => {
    if (mpHost.hasActiveRoom() && !mpHost.isOfflineDetached()) {
      return mpHost.consumeAwayDigest(body);
    }
    await mpHost.consumeAwayDigest(body).catch(() => {});
    const active = resolveActiveCampaign();
    if (!active) return { ok: true, digest: null };
    const state = hydrateCampaignState(readState(active.statePath));
    const digest = consumeAwayDigest(state, body.actorId || 'pc', {
      peek: body.peek === true,
      disableAutopilot: body.disableAutopilot !== false,
    });
    const written = writeState(active.statePath, state);
    return { ok: true, digest, state: projectPlayerState(written) };
  });

  /* ------------------------------------------------------------------------ */
  /* 系统提示与内置主持技能                                                     */
  /* ------------------------------------------------------------------------ */

  ctx.effect(() => ctx.systemPrompt.section({
    name: 'plugin:dsh-trpg-desk:resume',
    order: 860,
    interpolate: false,
    text: () => stateSectionText(resolveActiveCampaign, mpHost),
  }));

  ctx.effect(() => ctx.skills.register({
    name: 'trpg-desk',
    description: '主持或续跑「跑团台 v2.3」里的任意跑团：支持 28 套内置剧本与 AI 自适应创世（forge_world）、正式跑团剧场分镜、双层真伪感知账本（update_perceived）、底牌档案（reveal）、活态世界 NPC 支线互动（npc）、局中三选一词条觉醒抽卡（trait_draft）、手动可视化检定（pendingRoll）、经济商城与 6 大多结局收敛。',
    source: 'bundled',
    path: 'skills/trpg-desk/SKILL.md',
    content: TRPG_DESK_SKILL,
  }));
}

const TRPG_DESK_SKILL = [
  '# 跑团台 v2.3 · 全景导演与深度扮演主持流程',
  '',
  '## 先读档，以存档与导演引擎为准',
  '1. 用户说「继续跑团」「读取存档」「看看角色卡」，或收到开场/掷骰结果/联机汇总消息时，先调用 `trpg_status`。需要查看同伴未揭晓的隐藏底牌与真实阵营时，调用 `trpg_status view="gm_secrets"`。',
  '2. 一切世界法则、推进速率、生死复活铁律（`resurrectionLaw`）、队伍阵营生态（`partyEcology`）、手动检定模式均遵循系统提示中的【跑团导演引擎 · 实时规则与世界调控指令 (v2.3)】。',
  '3. 收到「【跑团台 · AI 自适应创世与系统锻造指令】」时，先调用 `trpg_update action="forge_world"` 动态构建专属属性栏、货币商城、技能树与 6 大结局骨架，再建主角与同伴，最后用 `action="scene"` 拉开第一幕剧场！',
  '',
  '## 正式跑团剧场分镜、双层感知账本与底牌档案',
  '- `scene.context` 与对话演出必须使用**正式跑团剧场分镜体**：',
  '  - `【GM 场面】` 交代环境光影、局势变化与悬念；',
  '  - `【角色名 · 动作/微表情】「角色台词」` 呈现每位在场同伴鲜明的主张与反应！',
  '- 每次 `trpg_update action="scene"` 请同步提供 `partyBeats` 数组记录在场同伴本拍的自主微行动，并在 `choices`（最多 7 项，必填等长 `choiceContexts`）中留出与同伴互动、配合或试探的选项。',
  '- 🎭 **双层真伪感知账本（`update_perceived`）**：当玩家在对话中询问队友/NPC 的实力、属性、物品时（无论对方如实回答还是撒谎隐瞒），必须调用 `trpg_update action="update_perceived"` 将对方声称的值写入玩家感知层！',
  '- 🔒 **底牌档案防剧透铁律**：严禁在公开文本中提前剧透任何角色 `revealed: false` 的 `hiddenSecrets.truth`！仅通过细节流露 `hint`；唯有玩家真正查明或戳破时才调用 `trpg_update action="reveal"` 解锁底牌。',
  '- 🧑‍🤝‍🧑 **活态世界 NPC 支线**：玩家与世界 NPC 闲聊、以物易物或做支线时（`action="npc"`），享受纯自由探索与生活感，绝不强行推回主线！',
  '- ✨ **局中三选一词条觉醒**：在升级、通关副本或重大节点时，可调用 `trpg_update action="trait_draft" subAction="draw"` 为角色派发三选一词条觉醒抽卡！',
  '- ⚖️ **世界观生死法则**：严格遵守当前团的 `resurrectionLaw`（现实无复活法则下 `dead` 永久不可复活，仅 `mia_exited` 失踪暂离可召回；超凡复苏/主神兑换/免死保护按各自法则运作）。',
  '',
  '## 手动可视化掷骰与经济成长反馈',
  '- 当 `triggerMode="manual"` 时，遇到风险挑战请调用 `trpg_roll` 发起 `pendingRoll`，**严禁后台替玩家掷点或提前判定成败**！停在悬念一刻，待收到「【玩家亲手掷骰结果】」后再揭晓成败后果！',
  '- 达成阶段目标、副本过关或奇遇胜出时，用 `trpg_update action="economy"`（或 `scene` 附带 `goldDelta` / `xpDelta` / `skillPointsDelta`）主动发放货币、经验与技能点，并用 `action="blueprint"` 动态推进 6 大结局收敛度！',
].join('\n');
