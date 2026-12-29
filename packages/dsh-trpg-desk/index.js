/**
 * 跑团台 · Host half (@local/dsh-trpg-desk)
 *
 * - 给 AI GM 暴露 trpg_status / trpg_roll / trpg_update 三个工具（作用于当前活跃团）
 * - 默认存档目录为 ~/.dsh/trpg-data（可通过 config.statePath 或 config.dataDir 覆盖）
 * - 通过 /dsh-trpg/state、/dsh-trpg/campaigns* 提供多团存档读取、切换、新建与四步向导创团
 * - 通过 /dsh-trpg/choose 接收面板点选，单人唤醒本地 GM，联机提交到房间
 * - 通过 /dsh-trpg/mp/* 提供联机连接、建房/加房、角色认领/建卡、回合结算与房主代主持同步
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  addRollSummary,
  applyUpdate,
  atomicWriteJson,
  buildStatus,
  readState,
  recordChoice,
  rollAndRecord,
} from './engine.js';
import {
  createCampaign,
  createWizardCampaign,
  ensureCatalog,
  getActiveCampaign,
  getActiveCampaignId,
  getCampaignStatePath,
  listCampaigns,
  setActiveCampaignId,
} from './campaigns.js';
import { createMultiplayerHost } from './mp-host.js';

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
export const CAMPAIGN_ACTIVATE_ENDPOINT = '/dsh-trpg/campaigns/activate';
export const FONT_ENDPOINT = '/dsh-trpg/font/maple';

export const MP_STATUS_ENDPOINT = '/dsh-trpg/mp/status';
export const MP_CONNECT_ENDPOINT = '/dsh-trpg/mp/connect';
export const MP_CREATE_ROOM_ENDPOINT = '/dsh-trpg/mp/create-room';
export const MP_JOIN_ROOM_ENDPOINT = '/dsh-trpg/mp/join-room';
export const MP_LEAVE_ROOM_ENDPOINT = '/dsh-trpg/mp/leave-room';
export const MP_CLAIM_ENDPOINT = '/dsh-trpg/mp/claim';
export const MP_SUBMIT_ENDPOINT = '/dsh-trpg/mp/submit';
export const MP_SETTLE_ENDPOINT = '/dsh-trpg/mp/settle';
export const MP_MODE_ENDPOINT = '/dsh-trpg/mp/mode';
export const MP_TRANSFER_HOST_ENDPOINT = '/dsh-trpg/mp/transfer-host';

const STATUS_VIEWS = ['overview', 'player', 'party', 'clues', 'log', 'rolls', 'choices', 'full'];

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
      '读取当前跑团（跑团台当前活跃团）的持久存档。用户说“开始/继续/看看跑团”，或你需要确认当前场景、角色状态、线索、上一条战报时，先调用它。view=overview（默认）返回摘要；player 返回主角完整卡；party 返回同队完整卡；clues 返回线索簿；log 返回战报（可用 limit）；rolls 返回最近骰点；choices 返回选择记录；full 返回完整 JSON。',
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
        return '当前还没有任何跑团存档。请提示玩家打开左侧「跑团台」面板，用四步创团向导新建一个跑团。';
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
      '为一次检定或伤害掷骰，并把结果写进当前跑团的骰点记录（骰式本身不绑规则）。expression 例：1d20+5、1d8+3、2d6+2。可给 dc 自动判成功/失败（自然20必成，自然1必败）；mode=advantage/disadvantage 是优势/劣势，只适用于单个 1d20 加固定修正的检定式。actor 填角色名，label 写清检定名。',
    parameters: {
      type: 'object',
      properties: {
        expression: { type: 'string', description: '骰式，如 1d20+5、1d8+3、2d6+2。' },
        dc: { type: 'integer', description: '目标值 DC；提供后会判定成功/失败。' },
        actor: { type: 'string', description: '掷骰者。默认当前主角；也可以填队友或其他角色名。' },
        label: { type: 'string', description: '这次检定的名字，如“说服检定”或“重击伤害”。' },
        mode: {
          type: 'string',
          enum: ['normal', 'advantage', 'disadvantage'],
          description: '正常/优势/劣势。默认 normal。',
        },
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
      return addRollSummary(result.entry);
    },
  });
}

function makeUpdateTool(resolveActiveCampaign, rememberAgent, onAfterMutation) {
  return makeTextTool({
    name: 'trpg_update',
    description:
      '修改当前跑团的持久存档：会递增修订号、刷新时间并留上一版备份。一次只做一项 action。\n- log：追加战报。text 必填；title、kind 可选。\n- scene：更新当前场景。title、act、summary、goal、state、choices、selectionMode 任意提供；id 可选。注意：不传 choices 会清空旧选项。choices 最多 7 个；selectionMode=single|multiple，默认 single。若 choices 非空，必须同时提供 context（本幕完整上下文）与等长的 choiceContexts（逐项给依据）。\n- character：改主角(pc / actor="pc")或队友；新团还没有主角卡时，传 create:true 和 name（可加 role、path、school、hp、maxHp、qi、maxQi、customStats、tags、skills 等）创建主角；也可传 create:true 与非 pc 的 actor 创建新队友。可用 hp、qi、maxHp、maxQi、hpDelta、qiDelta、guard、resolve、realm、status、conditions 数组（整组替换）、note、quote、pages 数组、customStats 数组、tags 数组、skills 数组、addItem、removeItem。\n- clue：添加/更新线索。title、detail 必填；status 可选。同标题会更新原线索。\n- clock：倒计时。value 或 delta 可设/推进；label、max、note 可选。\n- flag：记一个剧情旗标。key 必填，value 填字符串（也可以数字/布尔）。\n- ending：标记本话完结；title、text 可选。',
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['log', 'scene', 'character', 'clue', 'clock', 'flag', 'ending'],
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
          description: 'action=scene：single=单选（默认，点一下选项就提交）；multiple=可复选（勾多个再提交）。',
        },
        context: {
          type: 'string',
          description: 'action=scene：本幕的完整上下文（前情、此刻场景、已知事实）。choices 非空时必填，否则会报错。要让玩家不看对话也能理解选项。',
        },
        choiceContexts: {
          type: 'array',
          items: { type: 'string' },
          description: 'action=scene：与 choices 一一对应的依据/提示，等长且非空；说明“选这一项的理由是什么”。choices 非空时必填。',
        },
        actor: { type: 'string', description: 'action=character 的目标：pc（主角），或同队成员的名字 / id。' },
        name: { type: 'string', description: 'action=character：创建或更新角色姓名。' },
        role: { type: 'string', description: 'action=character：身份/职业，例如“侦探”“星舰工程师”。' },
        path: { type: 'string', description: 'action=character：流派 / 专精路线。' },
        school: { type: 'string', description: 'action=character：学院/组织/出身。' },
        hp: { type: 'number', description: 'action=character：生命值（HP）设为该整数。' },
        qi: { type: 'number', description: 'action=character：精力/法力/资源设为该整数。' },
        maxHp: { type: 'number', description: 'action=character：生命值上限。' },
        maxQi: { type: 'number', description: 'action=character：精力/法力上限。' },
        hpDelta: { type: 'number', description: 'action=character：生命值增减量，比如受伤 -4。' },
        qiDelta: { type: 'number', description: 'action=character：精力/法力增减量，比如消耗 -1。' },
        guard: { type: 'number', description: 'action=character：防御/护甲值。' },
        resolve: { type: 'number', description: 'action=character：意志/定力值。' },
        realm: { type: 'string', description: 'action=character：阶位/境界。' },
        status: { type: 'string', description: 'action=character 的处境（也用于 action=clue 的线索状态）。' },
        conditions: {
          type: 'array',
          items: { type: 'string' },
          description: 'action=character：状态列表（整组替换），如 ["负伤", "警觉"]。',
        },
        tags: {
          type: 'array',
          items: { type: 'string' },
          description: 'action=character：角色特质标签数组。',
        },
        skills: {
          type: 'array',
          items: { type: 'string' },
          description: 'action=character：熟练技能数组。',
        },
        note: { type: 'string', description: 'action=character：备注。' },
        create: { type: 'boolean', description: 'action=character：为尚无主角的新团创建主角卡（actor="pc" 或省略），或创建新同队成员（actor 填队友 id）。' },
        quote: { type: 'string', description: 'action=character：口头禅。' },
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
          description: 'action=character：自定义资源/属性条，如 [{label:"生命",value:10,max:10,hp:true},{label:"理智",value:8,max:10}]。整组替换。',
        },
        pages: {
          type: 'array',
          items: { type: 'string' },
          description: 'action=character：特殊卡槽/残页数组。',
        },
        addItem: { type: 'string', description: 'action=character：获得一件物品（有同名则不重复）。' },
        removeItem: { type: 'string', description: 'action=character：移除一件物品。' },
        detail: { type: 'string', description: 'action=clue：线索详情。' },
        value: { description: 'action=clock 的目标值，或 action=flag 的旗标值（可字符串/数值/布尔）。' },
        delta: { type: 'number', description: 'action=clock：倒计时加/减多少。' },
        max: { type: 'number', description: 'action=clock：最大值。' },
        label: { type: 'string', description: 'action=clock：倒计时的名字。' },
        key: { type: 'string', description: 'action=flag：旗标名。' },
      },
      required: ['action'],
      additionalProperties: false,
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
      '【跑团台 · 持久存档】',
      '当前跑团台尚未创建任何本地跑团存档。用户若想开新团，请引导其打开左侧栏「跑团台」面板，通过四步互动创团向导创建新剧本；若收到以“【跑团台 · 新团开场向导】”开头的消息，请按其中指令调用 trpg_status 与 trpg_update 完成建卡与第一幕开场。',
    ].join('\n');
  }
  let title = '当前跑团';
  let episode = '';
  let direction = '';
  try {
    const state = readState(active.statePath);
    const campaign = state.campaign || {};
    title = campaign.title || title;
    episode = campaign.episode || '';
    direction = typeof campaign.storyDirection === 'string' ? campaign.storyDirection.trim() : '';
  } catch {
    // 忽略读取异常，交由 trpg_status 报错
  }
  const mpNote = mpStatus.activeRoom && mpStatus.activeRoom.isHost
    ? `当前正作为联机房间 ${mpStatus.activeRoom.roomCode} 的房主主持：对话中可能出现以“【跑团台 · 联机小队行动】”开头的多人表态汇总消息，每次调用 trpg_update / trpg_roll 后插件会自动同步给所有队友。`
    : '';
  return [
    '【跑团台 · 持久存档】',
    `本插件负责跨会话的跑团存档。当前团是《${title}》${episode ? `（${episode}）` : ''}，存档：${active.statePath}。用户说“继续跑团 / 开始跑团 / 读取存档 / 看看角色卡”时，先调用 trpg_status；掷出任何有意义的检定时调用 trpg_roll；推进后用 trpg_update 写入场景、角色状态、线索和战报。以存档为准，不要只靠对话记忆。`,
    '用户在插件页点选选项或由创团向导唤醒时，对话里会出现以“【跑团台 · 玩家点选】”“【跑团台 · 新团开场向导】”或“【跑团台 · 联机小队行动】”开头的用户消息；请将其作为真实跑团指令直接推进：先以 trpg_update action=scene 写下一拍（有选项时必须同时提供 context 与等长 choiceContexts），让面板立刻刷新；再补充战报、角色、线索、旗标等记录。一次回答只写一次 scene。',
    mpNote,
    `叙事约定：${direction || '以玩家主角为中心；按场景和在场情况分配戏份，不必每轮所有人都有台词。'}`,
    '场景选项最多 7 个；适合一次选多项时把 scene.selectionMode 设为 multiple，否则用 single。',
  ].filter(Boolean).join('\n');
}

/* -------------------------------------------------------------------------- */
/* HTTP 辅助                                                                   */
/* -------------------------------------------------------------------------- */

function readJsonBody(req, limit = 64 * 1024) {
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

  const mpHost = createMultiplayerHost({
    dataDir,
    fallbackStatePath: statePath,
    findCurrentAgent,
    autoReconnect: config.autoReconnect !== false,
  });

  ctx.effect(() => () => mpHost.dispose());

  async function onAfterMutation(campaignId, nextState, source) {
    await mpHost.notifyLocalStateUpdated(campaignId, nextState, source);
  }

  ctx.effect(() => ctx.tools.register(makeStatusTool(resolveActiveCampaign, rememberAgent)));
  ctx.effect(() => ctx.tools.register(makeRollTool(resolveActiveCampaign, rememberAgent, onAfterMutation)));
  ctx.effect(() => ctx.tools.register(makeUpdateTool(resolveActiveCampaign, rememberAgent, onAfterMutation)));

  /* ------------------------------------------------------------------------ */
  /* 存档与多团目录端点                                                         */
  /* ------------------------------------------------------------------------ */

  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: STATE_ENDPOINT,
    auth: 'anonymous',
    resource: async (request) => {
      try {
        const url = new URL(request.url, 'http://localhost');
        const requestedId = url.searchParams.get('campaign');

        // 非房主处于活跃联机房间时，默认返回同步缓存的远端房间状态
        if (mpHost.hasActiveRoom() && !mpHost.isHost()) {
          const mpCid = mpHost.getMpCampaignId();
          if (!requestedId || requestedId === mpCid) {
            const remoteState = mpHost.getRemoteState();
            if (remoteState) {
              return jsonResponse(remoteState);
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
        return jsonResponse(readState(target));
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

        // 联机模式：非房主（或正在当前房间团上的房主）直接把点选提交到联机服房间，由房间统一汇总！
        if (mpHost.hasActiveRoom()) {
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
                turnBatch: submitted.turnBatch,
                revision: submitted.state && Number.isInteger(submitted.state.revision) ? submitted.state.revision : revision,
                room: submitted.room,
                state: submitted.state,
              });
              return;
            } catch (mpErr) {
              const status = mpErr && mpErr.status ? mpErr.status : (mpErr && mpErr.code === 'CHOICE_STALE' ? 409 : 400);
              sendJson(res, status, {
                code: (mpErr && mpErr.code) || 'MP_SUBMIT_FAILED',
                message: mpErr && mpErr.message ? mpErr.message : '联机行动提交失败。',
              });
              return;
            }
          }
        }

        const activeCampaign = resolveActiveCampaign();
        if (!activeCampaign) {
          sendJson(res, 404, { code: 'NO_CAMPAIGN', message: '还没有活跃的跑团，请先用创团向导建团。' });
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

        const choice = recorded.choice;
        const where = `「${[choice.act, choice.sceneTitle].filter(Boolean).join(' · ')}」`;
        const pacing = '处理顺序（玩家在等）：先写下一拍——用 trpg_update action=scene 尽早把新的场景文字和选项写上（有选项时 context 和等长 choiceContexts 不能少），让面板立刻刷新；然后再补 log/clue/flag 等记录。一次回答里 scene 只写一次，之后别重写场景。';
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
  /* 新建团 / 四步向导创团 / 切换活跃团                                          */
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
          const agent = findCurrentAgent();
          if (agent && typeof agent.followup === 'function') {
            try {
              agent.followup({
                id: randomUUID(),
                role: 'user',
                content: [{ type: 'text', text: created.openingPrompt }],
                source: { kind: 'user' },
              });
              wokeGm = true;
              wakeSkipped = false;
            } catch {
              wokeGm = false;
              wakeSkipped = true;
            }
          }
        }

        sendJson(res, 201, {
          ok: true,
          campaign: created.campaign,
          activeCampaignId: created.campaign.id,
          state: created.state,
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
    description: '主持或续跑「跑团台」里的任意一个跑团：支持单人与联机小队主持、向导开场建卡、读当前团存档、按选项推进、写回场景/角色/线索/战报。',
    source: 'bundled',
    path: 'skills/trpg-desk/SKILL.md',
    content: TRPG_DESK_SKILL,
  }));
}

const TRPG_DESK_SKILL = [
  '# 跑团主持流程',
  '',
  '## 先读档，以存档为准',
  '1. 用户说「继续跑团」「读取存档」「看看角色卡」「换个团」「开始这个团」，或收到向导开场/联机汇总消息时，先调用 `trpg_status`。view=overview 是当前场景与选项；player / party 是完整角色卡；clues / log / rolls / choices 是分册；full 是完整 JSON。',
  '2. 一切设定、数值规则（`flags.rulesTemplate`：纯叙事 / D20 轻检定 / 自定义资源条）与叙事约定均以当前活跃团的 `campaign.title`、`campaign.storyDirection`、`scene.context` 为准。',
  '3. 新团（`campaign.status=draft`）可能尚无主角卡或正等待开场。收到「【跑团台 · 新团开场向导】」指令时，按其要求调用 `trpg_update action=character create=true` 创建/补全角色卡，并用 `trpg_update action=scene` 写入第一幕与互动选项。',
  '4. 用户说「换个团 / 新建一个团」时，提示用左侧栏「跑团台」顶部的团切换下拉或「向导创团」按钮；数据始终以当前活跃团为准。',
  '',
  '## 必须保留的约定',
  '- 以玩家主角（或联机房间中各位表态角色）为中心；恋爱自由但不强行配对；不替玩家做关键决定。',
  '- 按在场情况分配台词：不要求每轮所有人发言；不在场的角色不说话。',
  '- 不写露骨内容；角色均为成年人。',
  '- 每轮最多 7 个清晰选项，同时欢迎自由输入。适合一次选多项时把 `scene.selectionMode` 设为 `multiple`，否则 `single`。结尾用一句话提醒玩家「新选项已刷新到总览」。',
  '',
  '## 写回存档',
  '- 有意义的检定 → `trpg_roll`（按当前团的规则，actor 填对应角色名）；骰点会自动记入存档。',
  '- 推进剧情 → `trpg_update action=scene`：id / act / title / summary / goal / state / choices / selectionMode。',
  '  - **只要 choices 非空，必须同时给 context 和等长的 choiceContexts**，否则引擎会拒绝写入。',
  '  - context：用自然、有代入感的几段话写清前情、此刻处境与已知事实（让玩家哪怕不翻聊天记录也能直接理解选项）。',
  '  - choiceContexts[i]：每个选项的一句话依据或角色心里念头，与选项一一对应且非空。',
  '  - 不传 choices 会清空旧选项；choices 最多 7 个。',
  '- 角色状态变化 → `trpg_update action=character`（actor 用 pc 或队伍角色名/id；支持 hp/qi 或 customStats 自定义属性条）。',
  '- 线索 → `trpg_update action=clue`（title + detail；同标题自动更新）；倒计时 → `action=clock`；旗标 → `action=flag`。',
  '- 重要选择或一段剧情收束 → `action=log`（title、kind：opening/choice/scene/event/clue/battle/note、text）。',
  '',
  '## 面板点选与联机小队行动',
  '对话里以「【跑团台 · 玩家点选】」或「【跑团台 · 联机小队行动】」开头的用户消息，代表单人玩家或联机小队成员已提交本拍行动（已记入 choiceHistory）。',
  '1. 需要核对细节时先调 `trpg_status`；直接演绎并裁定行动后果，不要重复追问同一道选择题。',
  '2. **先写下一拍**：尽早用 `trpg_update action=scene` 写回新场景与新选项（带齐 context 与 choiceContexts），让本机面板与所有联机队友画面立刻刷新。',
  '3. 然后再补 `action=log` / `clue` / `flag` / `character` 等记录。一次回答只写一次 scene。',
].join('\n');
