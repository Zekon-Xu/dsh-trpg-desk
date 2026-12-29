/**
 * 跑团台 · 多团目录与四步向导创团
 *
 * <dataDir>/campaigns/index.json   团目录（id → 相对 dataDir 的存档文件）
 * <dataDir>/campaigns/active.json  最近正在查看/使用的团
 *
 * - 若 fallbackStatePath（如 <dataDir>/campaign.json）已存在，首次启动自动纳管进目录；
 * - 若无任何存档文件（全新安装），自动初始化空目录 { campaigns: [], defaultCampaignId: "" }，绝不抛 STATE_MISSING。
 */
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { atomicWriteJson, readState, writeState } from './engine.js';

const CATALOG_VERSION = 1;
export const DEFAULT_STORY_DIRECTION =
  '以玩家主角为中心的故事。按场景和在场情况分配戏份，不必每轮所有人都说话；不在场的角色不给台词。恋爱自由但不强行配对，不写露骨内容；角色均为成年人。';

export const GENRE_PRESETS = {
  fantasy: { label: '奇幻冒险', premiseHint: '边境古城近来频现迷雾与失踪委托，一封署名不明的羊皮信将旅人引向废弃钟楼。' },
  cyberpunk: { label: '赛博都市', premiseHint: '霓虹雨夜的下城区，一段加密记忆芯片在黑市流转，巨企安保已封锁第三街区。' },
  mystery: { label: '悬疑调查', premiseHint: '暴风雨切断了海岛庄园与外界的联络，午夜钟声响起后，收藏室里的关键证物不翼而飞。' },
  xianxia: { label: '仙侠江湖', premiseHint: '山门大比前夕，尘封多年的古碑忽然浮现裂纹，山下客栈聚集了各怀心思的江湖客。' },
  space: { label: '太空歌剧', premiseHint: '远航勘探船在未知星域接收到古老跃迁信标的求救脉冲，休眠舱逐一唤醒船员。' },
  custom: { label: '自定义题材', premiseHint: '' },
};

export const RULES_TEMPLATES = {
  narrative: {
    id: 'narrative',
    label: '纯叙事无数值',
    guide: '专注剧情抉择、人物关系与线索推理；角色卡不设生命值与复杂加值，仅在戏剧性悬念处按需进行简单命运掷骰。',
  },
  'd20-light': {
    id: 'd20-light',
    label: 'D20 轻检定 + HP/资源',
    guide: '采用 1d20 + 修正值对比 DC 的轻量检定（支持优势/劣势），角色拥有生命值（HP）与精力/资源条。',
  },
  'custom-bars': {
    id: 'custom-bars',
    label: '自定义属性与资源条',
    guide: '使用自定义资源条（customStats，如生命/理智/灵力/信用点等）记录状态，配合灵活骰式判定。',
  },
};

const PACING_LABELS = {
  fast: '快节奏强推进（迅速切入冲突与关键抉择，少铺垫）',
  balanced: '均衡叙事与探索（剧情张力、线索调查与人物互动兼顾）',
  immersive: '细腻慢热沉浸（注重环境氛围、人物细节与日常余韵）',
};

function nowIso() {
  return new Date().toISOString();
}

function storePaths(dataDir) {
  const root = path.resolve(dataDir);
  const dir = path.join(root, 'campaigns');
  return {
    root,
    dir,
    catalog: path.join(dir, 'index.json'),
    active: path.join(dir, 'active.json'),
  };
}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function cleanText(value, max) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, max);
}

function safeId(value) {
  if (typeof value !== 'string') return '';
  return value.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
}

function normalizeCatalog(raw) {
  if (!raw || raw.schemaVersion !== CATALOG_VERSION || !Array.isArray(raw.campaigns)) return null;
  const seen = new Set();
  const campaigns = [];
  for (const item of raw.campaigns) {
    if (!item || typeof item.id !== 'string' || typeof item.file !== 'string') continue;
    const id = safeId(item.id);
    const file = item.file.trim().replace(/\\/g, '/');
    if (!id || !file || seen.has(id)) continue;
    seen.add(id);
    campaigns.push({ id, file });
  }
  if (campaigns.length === 0) {
    return { schemaVersion: CATALOG_VERSION, defaultCampaignId: '', campaigns: [] };
  }
  const defaultId = seen.has(raw.defaultCampaignId) ? raw.defaultCampaignId : campaigns[0].id;
  return { schemaVersion: CATALOG_VERSION, defaultCampaignId: defaultId, campaigns };
}

function writeCatalog(dataDir, catalog) {
  const paths = storePaths(dataDir);
  atomicWriteJson(paths.catalog, catalog);
}

function readActiveId(dataDir) {
  const raw = readJson(storePaths(dataDir).active);
  return raw && typeof raw.campaignId === 'string' ? raw.campaignId : '';
}

function writeActiveId(dataDir, campaignId) {
  const paths = storePaths(dataDir);
  atomicWriteJson(paths.active, {
    campaignId: campaignId || '',
    updatedAt: nowIso(),
  });
}

export function resolveInDataDir(dataDir, file) {
  const root = path.resolve(dataDir);
  const full = path.resolve(root, file);
  const relative = path.relative(root, full);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
    const error = new Error('跑团存档路径必须在存档目录里。');
    error.code = 'CAMPAIGN_PATH_INVALID';
    throw error;
  }
  return full;
}

/**
 * 保证团目录存在：
 * - 若已有非空目录，直接加载并校验活跃团；
 * - 若 fallbackStatePath 存在，将其纳管进目录（不改写原存档文件）；
 * - 若尚无任何存档（全新安装），创建空目录 { campaigns: [], defaultCampaignId: "" }。
 */
export function ensureCatalog(dataDir, fallbackStatePath = path.join(dataDir, 'campaign.json')) {
  const paths = storePaths(dataDir);
  const existing = normalizeCatalog(readJson(paths.catalog));

  if (existing && existing.campaigns.length > 0) {
    if (!existing.campaigns.some((item) => item.id === readActiveId(dataDir))) {
      writeActiveId(dataDir, existing.defaultCampaignId);
    }
    return existing;
  }

  if (fallbackStatePath && fs.existsSync(fallbackStatePath)) {
    const fallbackState = readState(fallbackStatePath);
    const fallbackId = safeId(fallbackState.campaign && fallbackState.campaign.id)
      || safeId(path.basename(fallbackStatePath, '.json'))
      || 'campaign';
    const relative = path.relative(path.resolve(dataDir), path.resolve(fallbackStatePath)).replace(/\\/g, '/');
    if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
      const error = new Error('初始存档路径必须在跑团存档目录里，才能建立团目录。');
      error.code = 'CAMPAIGN_PATH_INVALID';
      throw error;
    }
    const catalog = {
      schemaVersion: CATALOG_VERSION,
      defaultCampaignId: fallbackId,
      campaigns: [{ id: fallbackId, file: relative }],
    };
    writeCatalog(dataDir, catalog);
    writeActiveId(dataDir, fallbackId);
    return catalog;
  }

  if (existing) {
    if (!fs.existsSync(paths.active)) writeActiveId(dataDir, '');
    return existing;
  }

  const emptyCatalog = {
    schemaVersion: CATALOG_VERSION,
    defaultCampaignId: '',
    campaigns: [],
  };
  writeCatalog(dataDir, emptyCatalog);
  writeActiveId(dataDir, '');
  return emptyCatalog;
}

export function loadCatalog(dataDir, fallbackStatePath) {
  return ensureCatalog(dataDir, fallbackStatePath);
}

export function listCampaigns(dataDir, fallbackStatePath) {
  const catalog = ensureCatalog(dataDir, fallbackStatePath);
  if (catalog.campaigns.length === 0) return [];
  return catalog.campaigns.map((entry) => {
    try {
      const state = readState(resolveInDataDir(dataDir, entry.file));
      const campaign = state.campaign || {};
      return {
        id: entry.id,
        title: campaign.title || entry.id,
        episode: campaign.episode || '',
        edition: campaign.edition || '',
        status: campaign.status || '',
        statusLabel: campaign.statusLabel || '',
        updatedAt: state.updatedAt || '',
        revision: Number.isInteger(state.revision) ? state.revision : 0,
        protagonist: state.player && state.player.name ? state.player.name : '',
        rulesTemplate: state.flags && state.flags.rulesTemplate ? state.flags.rulesTemplate : '',
      };
    } catch (error) {
      return {
        id: entry.id,
        title: entry.id,
        episode: '',
        edition: '',
        status: 'error',
        statusLabel: '读不出',
        updatedAt: '',
        revision: 0,
        protagonist: '',
        error: error && error.message ? error.message : String(error),
      };
    }
  });
}

export function getCampaignStatePath(dataDir, id, fallbackStatePath) {
  const wanted = safeId(id);
  if (!wanted) return null;
  const catalog = ensureCatalog(dataDir, fallbackStatePath);
  const entry = catalog.campaigns.find((item) => item.id === wanted);
  if (entry) return resolveInDataDir(dataDir, entry.file);
  if (wanted.startsWith('mp-')) {
    const mpPath = resolveInDataDir(dataDir, `campaigns/${wanted}.json`);
    if (fs.existsSync(mpPath)) return mpPath;
  }
  return null;
}

export function getActiveCampaignId(dataDir, fallbackStatePath) {
  const catalog = ensureCatalog(dataDir, fallbackStatePath);
  if (catalog.campaigns.length === 0) return '';
  const id = readActiveId(dataDir);
  if (catalog.campaigns.some((item) => item.id === id)) return id;
  const fallback = catalog.defaultCampaignId || catalog.campaigns[0].id;
  writeActiveId(dataDir, fallback);
  return fallback;
}

export function getActiveCampaign(dataDir, fallbackStatePath) {
  const catalog = ensureCatalog(dataDir, fallbackStatePath);
  if (catalog.campaigns.length === 0) return null;
  const id = getActiveCampaignId(dataDir, fallbackStatePath);
  const entry = catalog.campaigns.find((item) => item.id === id);
  if (!entry) return null;
  return {
    id,
    entry,
    statePath: resolveInDataDir(dataDir, entry.file),
    catalog,
  };
}

export function setActiveCampaignId(dataDir, id, fallbackStatePath) {
  const catalog = ensureCatalog(dataDir, fallbackStatePath);
  const wanted = safeId(id);
  if (!catalog.campaigns.some((item) => item.id === wanted)) {
    const error = new Error('找不到这个跑团。');
    error.code = 'CAMPAIGN_NOT_FOUND';
    throw error;
  }
  writeActiveId(dataDir, wanted);
  return wanted;
}

export function adoptCampaignFile(dataDir, id, relativeFile, fallbackStatePath) {
  const catalog = ensureCatalog(dataDir, fallbackStatePath);
  const cleanId = safeId(id);
  if (!cleanId) throw new Error('无效的跑团 ID。');
  const file = relativeFile.trim().replace(/\\/g, '/');
  resolveInDataDir(dataDir, file);
  if (!catalog.campaigns.some((item) => item.id === cleanId)) {
    catalog.campaigns.push({ id: cleanId, file });
    if (!catalog.defaultCampaignId) catalog.defaultCampaignId = cleanId;
    writeCatalog(dataDir, catalog);
  }
  writeActiveId(dataDir, cleanId);
  return cleanId;
}

function allocateCampaignId(catalog) {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const candidate = `run-${randomUUID().replace(/-/g, '').slice(0, 8)}`;
    if (!catalog.campaigns.some((item) => item.id === candidate)) {
      return candidate;
    }
  }
  throw new Error('新团 id 生成失败，请重试。');
}

export function createCampaign(dataDir, input = {}, fallbackStatePath) {
  const catalog = ensureCatalog(dataDir, fallbackStatePath);
  const title = cleanText(input.title, 60);
  if (!title) {
    const error = new Error('新团得有个名字。');
    error.code = 'CAMPAIGN_TITLE_REQUIRED';
    throw error;
  }
  const episode = cleanText(input.episode, 60) || '第一话';
  const edition = cleanText(input.edition, 60) || '自由规则';
  const premise = cleanText(input.premise, 2000);
  const storyDirection = cleanText(input.storyDirection, 1000) || DEFAULT_STORY_DIRECTION;
  const id = allocateCampaignId(catalog);

  const file = `campaigns/${id}.json`;
  const statePath = resolveInDataDir(dataDir, file);
  const now = nowIso();
  const state = {
    schemaVersion: 1,
    revision: 0,
    createdAt: now,
    campaign: {
      id,
      title,
      episode,
      edition,
      status: 'draft',
      statusLabel: '待开场',
      tagline: premise || '新团，一场还没开始的故事。',
      storyDirection,
    },
    scene: {
      id: 'opening',
      act: '开场',
      title: '还没有开场',
      state: '待开场',
      summary: premise || '这个故事还没有开场。',
      goal: '先定下主角、队伍和第一件要解决的事。',
      context: [
        '这是一个刚开张的新团。还没有主角，没有队友，也没有线索。故事从哪里开始，还没有定。',
        '可以在下面写一句想怎么开场，或者回到对话里，对 GM 说说你想要一个什么样的故事。',
      ].join('\n\n'),
      choices: [],
      choiceContexts: [],
      selectionMode: 'single',
    },
    player: null,
    party: [],
    clues: [],
    clock: null,
    log: [{
      seq: 1,
      kind: 'system',
      title: '跑团建好',
      text: `《${title}》在跑团台里建好了。还没有主角、队伍和开场。`,
      time: now,
    }],
    rolls: [],
    flags: {},
    choiceHistory: [],
    ending: null,
  };

  const written = writeState(statePath, state);
  catalog.campaigns.push({ id, file });
  if (!catalog.defaultCampaignId) catalog.defaultCampaignId = id;
  writeCatalog(dataDir, catalog);
  writeActiveId(dataDir, id);
  return { campaign: { id, title, episode, edition }, state: written };
}

function normalizeCustomStats(rawStats) {
  const defaults = [
    { label: '生命', value: 10, max: 10, hp: true },
    { label: '理智', value: 10, max: 10 },
    { label: '灵力', value: 5, max: 5 },
  ];
  if (!Array.isArray(rawStats) || rawStats.length === 0) return defaults;
  const out = [];
  for (let i = 0; i < rawStats.length && out.length < 8; i += 1) {
    const item = rawStats[i];
    if (typeof item === 'string') {
      const label = cleanText(item, 24);
      if (label) out.push({ label, value: 10, max: 10, ...(out.length === 0 ? { hp: true } : {}) });
    } else if (item && typeof item === 'object') {
      const label = cleanText(item.label || item.name, 24);
      if (!label) continue;
      const maxNum = Number.isFinite(Number(item.max)) && Number(item.max) > 0 ? Math.trunc(Number(item.max)) : 10;
      const valNum = Number.isFinite(Number(item.value)) ? Math.trunc(Number(item.value)) : maxNum;
      out.push({
        label,
        value: valNum,
        max: maxNum,
        ...(item.hp === true || (item.hp === undefined && out.length === 0) ? { hp: true } : {}),
      });
    }
  }
  return out.length > 0 ? out : defaults;
}

function parseTraitList(raw) {
  if (Array.isArray(raw)) return raw.map((x) => cleanText(String(x), 30)).filter(Boolean).slice(0, 10);
  if (typeof raw !== 'string') return [];
  return raw
    .split(/[,，、;；/|\n]+/)
    .map((s) => cleanText(s, 30))
    .filter(Boolean)
    .slice(0, 10);
}

export function buildWizardOpeningPrompt(spec) {
  const {
    title,
    episode,
    genreLabel,
    premise,
    rulesInfo,
    customStats,
    characterMode,
    protagonist,
    companionHint,
    toneTags,
    pacingLabel,
    storyDirection,
  } = spec;

  const rulesLines = [`- 规则模板：${rulesInfo.label}（${rulesInfo.id}）——${rulesInfo.guide}`];
  if (rulesInfo.id === 'custom-bars' && customStats.length > 0) {
    const statDesc = customStats.map((s) => `${s.label}(${s.value}/${s.max})`).join('、');
    rulesLines.push(`- 自定义属性/资源条：${statDesc}（更新角色时通过 trpg_update action=character 的 customStats 维护）。`);
  }

  const charLines = [];
  if (characterMode === 'prefill' && protagonist && protagonist.name) {
    charLines.push(`- 玩家已预填主角卡草稿：姓名「${protagonist.name}」${protagonist.role ? `｜身份/职业「${protagonist.role}」` : ''}${protagonist.school ? `｜出身/组织「${protagonist.school}」` : ''}${protagonist.traits.length ? `｜初始特质：${protagonist.traits.join('、')}` : ''}${protagonist.note ? `｜备注：${protagonist.note}` : ''}。`);
    charLines.push('- 请先调用 `trpg_status` 核对存档，并用 `trpg_update action=character actor="pc"`（若存档尚无主角则带 `create=true`）补全或润色主角的开场物品、招式能力或背景细节。');
  } else {
    charLines.push('- 建卡方式：由 AI GM 开场互动建卡。请结合世界观引子给出鲜活的开场切入，并用 `trpg_update action=character create=true actor="pc"` 创建/完善主角卡（或在第一幕选项中让玩家拍板姓名、身份与特质）。');
  }
  if (companionHint) {
    charLines.push(`- 同伴构想：${companionHint}（需要登场时可用 trpg_update action=character create=true actor="ally-1" 创建同队角色）。`);
  }

  return [
    '【跑团台 · 新团开场向导】',
    `新跑团《${title}》（${episode}）已通过四步向导创建并设为当前活跃团。请作为 AI 主持人（GM）正式拉开第一幕序幕！`,
    '',
    '【一、题材与世界观】',
    `- 题材方向：${genreLabel}`,
    `- 世界观与开场引子：${premise || '自由发挥，从一个具体而富有悬念的场面切入。'}`,
    '',
    '【二、规则与数值模板】',
    ...rulesLines,
    '',
    '【三、主角与同伴建卡】',
    ...charLines,
    '',
    '【四、叙事基调与安全约定】',
    toneTags.length ? `- 基调标签：${toneTags.join(' · ')}` : '- 基调标签：沉浸剧情 · 自由抉择',
    `- 叙事节奏：${pacingLabel}`,
    `- 叙事约定：${storyDirection}`,
    '',
    '【请立即执行的开场步骤】',
    '1. 调用 `trpg_status` 读取当前新团存档；',
    '2. 按上面的建卡方式，调用 `trpg_update action=character create=true` 创建或完善主角卡（以及在场同伴，如有）；',
    '3. 调用 `trpg_update action=scene` 写入第一幕的正式互动场景（含 `act`、`title`、`summary`、`goal`、`state:"进行中"`，以及 3–5 个鲜明的可选行动 `choices`，**必须同时提供详实的 `context` 与等长的 `choiceContexts`**）；',
    '4. 调用 `trpg_update action=log kind="opening"` 记下第一条开场战报，并在对话中呈现富有画面感的开场演出，最后提示玩家可在左侧「跑团台 · 总览」直接点选行动。',
  ].join('\n');
}

/**
 * 四步互动向导创团
 */
export function createWizardCampaign(dataDir, input = {}, fallbackStatePath) {
  const catalog = ensureCatalog(dataDir, fallbackStatePath);
  const title = cleanText(input.title, 60);
  if (!title) {
    const error = new Error('新团得有个名字。');
    error.code = 'CAMPAIGN_TITLE_REQUIRED';
    throw error;
  }

  const genreKey = typeof input.genre === 'string' && GENRE_PRESETS[input.genre] ? input.genre : 'custom';
  const genrePreset = GENRE_PRESETS[genreKey];
  const genreLabel = cleanText(input.genreLabel, 30) || genrePreset.label;
  const episode = cleanText(input.episode, 60) || '第一话';

  const templateKey = typeof input.rulesTemplate === 'string' && RULES_TEMPLATES[input.rulesTemplate]
    ? input.rulesTemplate
    : 'd20-light';
  const rulesInfo = RULES_TEMPLATES[templateKey];
  const customStats = templateKey === 'custom-bars' ? normalizeCustomStats(input.customStats) : [];

  const editionInput = cleanText(input.edition, 60);
  const edition = editionInput || `${genreLabel} · ${rulesInfo.label}`;
  const premise = cleanText(input.premise, 2400) || genrePreset.premiseHint || '一场全新的冒险即将展开。';

  const toneTags = parseTraitList(input.toneTags);
  const pacingKey = typeof input.pacing === 'string' && PACING_LABELS[input.pacing] ? input.pacing : 'balanced';
  const pacingLabel = PACING_LABELS[pacingKey];

  const baseDirection = cleanText(input.storyDirection, 1200) || DEFAULT_STORY_DIRECTION;
  const directionParts = [baseDirection];
  if (toneTags.length) directionParts.push(`基调：${toneTags.join('、')}。`);
  directionParts.push(`节奏：${pacingLabel}。`);
  const storyDirection = directionParts.join(' ');

  const rawProto = input.protagonist && typeof input.protagonist === 'object' ? input.protagonist : {};
  const protoName = cleanText(rawProto.name, 40);
  const characterMode = input.characterMode === 'prefill' || protoName ? 'prefill' : 'gm-interactive';
  const protoTraits = parseTraitList(rawProto.traits);
  const protagonistSpec = {
    name: protoName,
    role: cleanText(rawProto.role, 40),
    school: cleanText(rawProto.school, 40),
    path: cleanText(rawProto.path, 40),
    traits: protoTraits,
    quote: cleanText(rawProto.quote, 120),
    note: cleanText(rawProto.note, 400),
  };
  const companionHint = cleanText(input.companionHint, 300);

  let player = null;
  if (characterMode === 'prefill' && protagonistSpec.name) {
    player = {
      id: 'pc',
      name: protagonistSpec.name,
      role: protagonistSpec.role || '主角',
      path: protagonistSpec.path || '',
      realm: '',
      school: protagonistSpec.school || '',
      status: '正常',
      conditions: [],
      abilities: [],
      items: [],
      skills: protagonistSpec.traits,
      tags: protagonistSpec.traits,
      quote: protagonistSpec.quote || '',
      note: protagonistSpec.note || '',
    };
    if (templateKey === 'd20-light') {
      player.hp = 12;
      player.maxHp = 12;
      player.qi = 6;
      player.maxQi = 6;
      player.guard = 12;
      player.resolve = 12;
    } else if (templateKey === 'custom-bars') {
      player.customStats = customStats.map((s) => ({ ...s }));
    }
  }

  const openingPrompt = buildWizardOpeningPrompt({
    title,
    episode,
    genreLabel,
    premise,
    rulesInfo,
    customStats,
    characterMode,
    protagonist: protagonistSpec,
    companionHint,
    toneTags,
    pacingLabel,
    storyDirection: baseDirection,
  });

  const id = allocateCampaignId(catalog);
  const file = `campaigns/${id}.json`;
  const statePath = resolveInDataDir(dataDir, file);
  const now = nowIso();

  const state = {
    schemaVersion: 1,
    revision: 0,
    createdAt: now,
    campaign: {
      id,
      title,
      episode,
      edition,
      status: 'draft',
      statusLabel: '待开场',
      tagline: premise,
      storyDirection,
    },
    scene: {
      id: 'opening',
      act: '第一幕 · 序章',
      title: '等待主持人拉开序幕',
      state: '待开场',
      summary: premise,
      goal: player
        ? `以「${player.name}」的视角切入第一幕，确立眼下的第一桩委托或危机。`
        : '与 AI 主持人一起完成主角建卡，拉开第一幕场景。',
      context: [
        premise,
        player
          ? `主角「${player.name}」（${player.role}）已准备就绪，正在等待主持人写入第一幕互动选项。`
          : '已通过创团向导设定世界观与规则。若尚未自动唤醒主持人，可点击上方「复制开场口令」粘贴到对话中立刻开场。',
      ].join('\n\n'),
      choices: [],
      choiceContexts: [],
      selectionMode: 'single',
    },
    player,
    party: [],
    clues: [],
    clock: null,
    log: [{
      seq: 1,
      kind: 'system',
      title: '向导创团完成',
      text: `《${title}》（${edition}）已创建${player ? `，初始主角：${player.name}` : '，待开场互动建卡'}。`,
      time: now,
    }],
    rolls: [],
    flags: {
      rulesTemplate: templateKey,
      genre: genreKey,
      genreLabel,
      characterMode,
      pacing: pacingKey,
      ...(toneTags.length ? { toneTags } : {}),
      ...(customStats.length ? { customStatDefs: customStats } : {}),
      ...(companionHint ? { companionHint } : {}),
      openingPrompt,
    },
    choiceHistory: [],
    ending: null,
  };

  const written = writeState(statePath, state);
  catalog.campaigns.push({ id, file });
  if (!catalog.defaultCampaignId) catalog.defaultCampaignId = id;
  writeCatalog(dataDir, catalog);
  writeActiveId(dataDir, id);

  return {
    campaign: {
      id,
      title,
      episode,
      edition,
      rulesTemplate: templateKey,
    },
    state: written,
    openingPrompt,
  };
}
