/**
 * 跑团台 v2.0.0 · 多团目录、20 套标准剧本一键实例化、AI 自适应创世与四步向导创团
 *
 * <dataDir>/campaigns/index.json   团目录（id → 相对 dataDir 的存档文件）
 * <dataDir>/campaigns/active.json  最近正在查看/使用的团
 *
 * - 若 fallbackStatePath（如 <dataDir>/campaign.json）已存在，首次启动自动无损纳管进目录（不改写 revision）；
 * - 若无任何存档文件（全新安装），自动初始化空目录 { campaigns: [], defaultCampaignId: "" }，绝不抛 STATE_MISSING。
 */
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  atomicWriteJson,
  ensureWorldPresetsLoaded,
  getSceneSnapshotsPath,
  hydrateCampaignState,
  normalizeDirectorConfig,
  readState,
  syncWorldFrameworkToSystems,
  writeState,
} from './engine.js';

const CATALOG_VERSION = 1;
export const DEFAULT_STORY_DIRECTION =
  '以玩家主角为中心展开群像互动跑团。采用正式跑团剧场分镜（【GM 场面】与【角色名 · 动作/神态】「台词」），在场同伴每拍具备自主行动与性格反应，不在场角色不强行插话；恋爱自由但不强行配对，不写露骨内容；登场角色均为成年人。';

export const GENRE_PRESETS = {
  fantasy: {
    label: '奇幻冒险',
    resurrectionLaw: 'mystic-revival',
    revealStyle: 'gradual-iceberg',
    premiseHint: '边境古城近来频现迷雾与失踪委托，一封署名不明的羊皮信将旅人引向废弃钟楼。',
  },
  cyberpunk: {
    label: '赛博都市',
    resurrectionLaw: 'hub-exchange-revive',
    revealStyle: 'gradual-iceberg',
    premiseHint: '霓虹雨夜的下城区，一段加密记忆芯片在黑市流转，巨企安保已封锁第三街区。',
  },
  mystery: {
    label: '悬疑调查',
    resurrectionLaw: 'realistic-no-resurrection',
    revealStyle: 'mystery-box',
    premiseHint: '暴风雨切断了海岛庄园与外界的联络，午夜钟声响起后，收藏室里的关键证物不翼而飞。',
  },
  xianxia: {
    label: '仙侠江湖',
    resurrectionLaw: 'mystic-revival',
    revealStyle: 'gradual-iceberg',
    premiseHint: '山门大比前夕，尘封多年的古碑忽然浮现裂纹，山下客栈聚集了各怀心思的江湖客。',
  },
  space: {
    label: '太空歌剧',
    resurrectionLaw: 'hub-exchange-revive',
    revealStyle: 'open-sandbox',
    premiseHint: '远航勘探船在未知星域接收到古老跃迁信标的求救脉冲，休眠舱逐一唤醒船员。',
  },
  infinite: {
    label: '无限流闯关',
    resurrectionLaw: 'hub-exchange-revive',
    revealStyle: 'infinite-flow',
    premiseHint: '银白中枢空间倒计时归零，传送光柱将小队投向第一场未知试炼副本。',
  },
  cozy: {
    label: '日常养老与恋爱',
    resurrectionLaw: 'story-armor',
    revealStyle: 'detail-microscope',
    premiseHint: '搬进海风或星光环绕的新屋檐第一天，性格迥异的同伴与室友推开了门。',
  },
  custom: {
    label: '自定义题材',
    resurrectionLaw: 'mystic-revival',
    revealStyle: 'gradual-iceberg',
    premiseHint: '',
  },
};

export const RULES_TEMPLATES = {
  narrative: {
    id: 'narrative',
    label: '纯叙事无数值',
    guide: '专注剧情抉择、人物关系与线索推理；角色卡不设生命值与复杂加值，仅在戏剧性悬念处按需进行命运掷骰。',
  },
  'd20-light': {
    id: 'd20-light',
    label: 'D20 轻检定 + HP/资源',
    guide: '采用 1d20 + 技能/属性修正对比 DC 的可视化检定（支持优势/劣势、能力卡助推与同伴援护），角色拥有生命值与精力条。',
  },
  'custom-bars': {
    id: 'custom-bars',
    label: '自定义属性与资源条',
    guide: '使用专属世界观资源条（customStats，如生命/理智/灵力/惬意值等）记录状态，配合可视化检定。',
  },
};

const PACING_LABELS = {
  fast: '快节奏强推进（迅速切入冲突与关键抉择，少铺垫）',
  balanced: '均衡叙事与探索（剧情张力、线索调查与人物互动兼顾）',
  immersive: '细腻慢热沉浸（注重环境氛围、人物微表情与日常余韵）',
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
 * - 若 fallbackStatePath 存在，将其无损纳管进目录（不改写原存档文件）；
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
      const bp = state.blueprint || {};
      const wf = state.worldFramework || {};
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
        genreTag: wf.genreTag || (state.flags && state.flags.genreLabel) || '',
        presetId: campaign.presetId || (state.flags && state.flags.presetId) || '',
        durationMode: (state.directorConfig && state.directorConfig.duration && state.directorConfig.duration.mode) || '',
        syncMeta: state.syncMeta || null,
        runCount: Number(bp.runCount) || 1,
        unlockedEndingsCount: Array.isArray(bp.unlockedEndings) ? bp.unlockedEndings.length : 0,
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

export function renameCampaign(dataDir, input = {}, fallbackStatePath) {
  const catalog = ensureCatalog(dataDir, fallbackStatePath);
  const targetId = safeId(input.id || getActiveCampaignId(dataDir, fallbackStatePath));
  if (!targetId) {
    const error = new Error('需要指定要重命名的跑团 id。');
    error.code = 'CAMPAIGN_ID_REQUIRED';
    throw error;
  }
  const entry = catalog.campaigns.find((item) => item.id === targetId);
  if (!entry) {
    const error = new Error('找不到要重命名的跑团。');
    error.code = 'CAMPAIGN_NOT_FOUND';
    throw error;
  }
  const targetPath = resolveInDataDir(dataDir, entry.file);
  const state = readState(targetPath);
  state.campaign = state.campaign && typeof state.campaign === 'object' ? { ...state.campaign } : { id: targetId };
  state.campaign.id = targetId; // 严格保留不可变 campaign.id
  if (typeof input.title === 'string') {
    const nextTitle = cleanText(input.title, 80);
    if (!nextTitle) {
      const err = new Error('跑团名称不能为空。');
      err.code = 'CAMPAIGN_TITLE_REQUIRED';
      throw err;
    }
    state.campaign.title = nextTitle;
  }
  if (typeof input.episode === 'string') state.campaign.episode = cleanText(input.episode, 80);
  if (typeof input.edition === 'string') state.campaign.edition = cleanText(input.edition, 80);
  if (typeof input.tagline === 'string') state.campaign.tagline = cleanText(input.tagline, 400);
  const written = writeState(targetPath, state);
  return {
    campaign: {
      id: targetId,
      title: written.campaign.title,
      episode: written.campaign.episode || '',
      edition: written.campaign.edition || '',
      tagline: written.campaign.tagline || '',
    },
    state: written,
  };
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

export function deleteCampaign(dataDir, id, fallbackStatePath) {
  const wanted = safeId(id);
  if (!wanted) {
    const err = new Error('需要指定要删除的跑团 ID。');
    err.code = 'CAMPAIGN_ID_REQUIRED';
    throw err;
  }
  const catalog = ensureCatalog(dataDir, fallbackStatePath);
  const idx = catalog.campaigns.findIndex((item) => item.id === wanted);
  if (idx === -1) {
    const err = new Error('找不到要删除的跑团。');
    err.code = 'CAMPAIGN_NOT_FOUND';
    throw err;
  }

  const [removed] = catalog.campaigns.splice(idx, 1);
  let targetPath = null;
  try {
    targetPath = resolveInDataDir(dataDir, removed.file);
  } catch {
    targetPath = null;
  }

  if (targetPath) {
    for (const fileToDelete of [targetPath, `${targetPath}.bak`, getSceneSnapshotsPath(targetPath)]) {
      try {
        if (fs.existsSync(fileToDelete)) fs.unlinkSync(fileToDelete);
      } catch {
        // ignore cleanup failure
      }
    }
  }

  if (catalog.campaigns.length === 0) {
    catalog.defaultCampaignId = '';
    writeCatalog(dataDir, catalog);
    writeActiveId(dataDir, '');
    return {
      deletedId: wanted,
      activeCampaignId: '',
      campaigns: [],
      empty: true,
    };
  }

  if (!catalog.campaigns.some((item) => item.id === catalog.defaultCampaignId)) {
    catalog.defaultCampaignId = catalog.campaigns[0].id;
  }
  writeCatalog(dataDir, catalog);

  const currentActive = readActiveId(dataDir);
  if (!catalog.campaigns.some((item) => item.id === currentActive)) {
    writeActiveId(dataDir, catalog.defaultCampaignId || catalog.campaigns[0].id);
  }

  return {
    deletedId: wanted,
    activeCampaignId: getActiveCampaignId(dataDir, fallbackStatePath),
    campaigns: listCampaigns(dataDir, fallbackStatePath),
    empty: false,
  };
}

function allocateCampaignId(catalog, prefix = 'run') {
  const cleanPrefix = safeId(prefix) || 'run';
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const candidate = `${cleanPrefix}-${randomUUID().replace(/-/g, '').slice(0, 6)}`;
    if (!catalog.campaigns.some((item) => item.id === candidate)) {
      return candidate;
    }
  }
  throw new Error('新团 id 生成失败，请重试。');
}

/* -------------------------------------------------------------------------- */
/* 20 套内置标准剧本库与 `+` AI 自适应创世                                      */
/* -------------------------------------------------------------------------- */

export async function getDefaultWorldPresetId() {
  const mod = await ensureWorldPresetsLoaded();
  if (mod && typeof mod.DEFAULT_PRESET_ID === 'string' && mod.DEFAULT_PRESET_ID.trim()) {
    return mod.DEFAULT_PRESET_ID.trim();
  }
  return 'yunjin-wenjian';
}

export async function listWorldPresets() {
  const mod = await ensureWorldPresetsLoaded();
  const defId = (mod && typeof mod.DEFAULT_PRESET_ID === 'string' && mod.DEFAULT_PRESET_ID.trim()) || 'yunjin-wenjian';
  if (mod && typeof mod.listPresetSummaries === 'function') {
    return mod.listPresetSummaries().map((p) => ({
      ...p,
      isDefault: Boolean(p.isDefault || p.id === defId),
    }));
  }
  if (mod && Array.isArray(mod.BUILT_IN_CAMPAIGNS)) {
    return mod.BUILT_IN_CAMPAIGNS.map((p) => ({
      id: p.id,
      index: p.index,
      isDefault: Boolean(p.isDefault || p.id === defId),
      genreTag: p.genreTag,
      icon: p.icon,
      badge: p.badge,
      title: p.title,
      subtitle: p.subtitle,
      tagline: p.tagline,
    }));
  }
  return [];
}

export async function createPresetCampaign(dataDir, input = {}, fallbackStatePath) {
  const catalog = ensureCatalog(dataDir, fallbackStatePath);
  const presetId = cleanText(input.presetId || input.id, 64);
  if (!presetId) {
    const err = new Error('请选择要开启的标准剧本（presetId）。');
    err.code = 'PRESET_ID_REQUIRED';
    throw err;
  }

  const mod = await ensureWorldPresetsLoaded();
  if (!mod || typeof mod.instantiatePresetCampaign !== 'function') {
    const err = new Error('内置剧本库模块尚未就绪。');
    err.code = 'PRESET_ENGINE_UNAVAILABLE';
    throw err;
  }

  const id = allocateCampaignId(catalog, presetId.slice(0, 18));
  const protoOverride = {};
  if (cleanText(input.protagonistName, 40)) protoOverride.name = cleanText(input.protagonistName, 40);
  if (cleanText(input.protagonistRole, 40)) protoOverride.role = cleanText(input.protagonistRole, 40);
  const overrides = {
    ...(input.overrides && typeof input.overrides === 'object' ? input.overrides : {}),
    campaignId: id,
    ...(cleanText(input.title, 80) ? { title: cleanText(input.title, 80) } : {}),
    ...(Object.keys(protoOverride).length > 0 ? { protagonist: protoOverride } : {}),
  };

  const state = mod.instantiatePresetCampaign(presetId, overrides);
  if (!state || typeof state !== 'object') {
    const err = new Error(`找不到内置标准剧本：${presetId}`);
    err.code = 'PRESET_NOT_FOUND';
    throw err;
  }

  state.campaign = {
    ...(state.campaign || {}),
    id,
    presetId,
    ...(cleanText(input.title, 80) ? { title: cleanText(input.title, 80) } : {}),
  };

  if (typeof input.durationMode === 'string' && input.durationMode.trim()) {
    state.directorConfig = normalizeDirectorConfig({
      ...(state.directorConfig || {}),
      duration: {
        ...((state.directorConfig && state.directorConfig.duration) || {}),
        mode: input.durationMode.trim(),
        ...(Number.isFinite(Number(input.targetNodes)) ? { targetNodes: Math.max(1, Math.min(20, Math.trunc(Number(input.targetNodes)))) } : {}),
      },
    });
  }

  hydrateCampaignState(state);

  // 应用预设初始技能等级（若预设定义了 initialSkillLevels）
  const initSkillLevels = state.player && state.player.initialSkillLevels;
  if (initSkillLevels && typeof initSkillLevels === 'object' && state.skillTree) {
    for (const [skId, lv] of Object.entries(initSkillLevels)) {
      if (state.skillTree[skId] && Number.isFinite(Number(lv))) {
        const clampedLv = Math.max(0, Math.min(5, Math.trunc(Number(lv))));
        state.skillTree[skId].level = Math.max(state.skillTree[skId].level, clampedLv);
        state.skillTree[skId].bonus = state.skillTree[skId].level;
      }
    }
  }

  const openingPrompt = [
    '【跑团台 · 标准剧本已开场】',
    `玩家已从剧本库一键开启《${state.campaign.title}》（${state.campaign.episode || '第一幕'}），存档内已载入专属世界观属性面板、${state.economy.currencyName}商城、专属技能树、6 大多结局骨架、同伴迷雾底牌与第一幕互动选项。`,
    '请先调用 `trpg_status`（以及需要查看同伴隐藏底牌时调 `trpg_status view="gm_secrets"`）确认当前局面，用正式跑团剧场分镜（【GM 场面】+【角色名 · 神态】「台词」）简短欢迎玩家入场，提醒玩家可直接在「总览」点选第一幕行动！',
  ].join('\n');

  state.flags = {
    ...(state.flags || {}),
    presetId,
    openingPrompt,
  };

  const file = `campaigns/${id}.json`;
  const statePath = resolveInDataDir(dataDir, file);
  const written = writeState(statePath, state);
  catalog.campaigns.push({ id, file });
  if (!catalog.defaultCampaignId) catalog.defaultCampaignId = id;
  writeCatalog(dataDir, catalog);
  writeActiveId(dataDir, id);

  return {
    campaign: {
      id,
      presetId,
      title: written.campaign.title,
      episode: written.campaign.episode,
      edition: written.campaign.edition,
    },
    state: written,
    openingPrompt,
  };
}

export function buildFallbackWorldForgePrompt(input = {}) {
  const title = cleanText(input.title, 60) || 'AI 自适应创世新团';
  const genreTag = cleanText(input.genreTag || input.genre, 30) || '自由脑洞题材';
  const worldIdea = cleanText(input.worldIdea || input.premise, 2400) || '请根据题材构建一个充满张力与探索欲的原创跑团世界。';
  const protoName = cleanText(input.protagonistName, 40);
  const protoRole = cleanText(input.protagonistRole, 40);

  return [
    '【跑团台 · AI 自适应创世与系统锻造指令】',
    `玩家新建了自定义跑团《${title}》（题材：${genreTag}），核心世界脑洞如下：`,
    `「${worldIdea}」`,
    protoName ? `主角设想：${protoName}${protoRole ? `（${protoRole}）` : ''}` : '主角设想：请结合世界观创建一名有代入感的主角卡。',
    '',
    '请作为全景跑团导演（AI GM），按顺序立即调用工具完成【世界观专属系统锻造】与【第一幕剧场开场】：',
    '1. 调用 `trpg_update action="forge_world"`，传入贴合该世界观的 `worldFramework` 对象，至少包含：',
    '   - `worldTitle`、`genreTag`',
    '   - `attributesSchema`：4~5 项世界专属核心属性（`[{ key, label, defaultVal, desc }]`）',
    '   - `vitalsSchema`：2~3 条世界专属状态资源条（`[{ key, label, value, max, hp }]`，决不千篇一律！）',
    '   - `economyPreset`：专属货币 `currencyName`、`currencySymbol`、`startingBalance` 与 8~10 件该世界特色 `shopCatalog` 商品（含 `consumable`、`equipment`、`skillbook`、`mystery_pack`）',
    '   - `skillTreePreset`：4 大贴合世界观的技能分支类别与 12 项具体技能（`[{ id, label, skills: [{ id, name, description }] }]`）',
    '   - `blueprint`：`corePremise`、`centralConflict`、4 条 `routeBranches` 以及 6 大多结局骨架 `endings`（`true`/`heroic`/`bittersweet`/`twist`/`bond`/`doom`）',
    '   - `directorOverrides`：贴合世界法则的 `revealStyle`、`resurrectionLaw`（如写实无复活 `realistic-no-resurrection`、超凡复苏 `mystic-revival`、主神兑换 `hub-exchange-revive` 或日常免死 `story-armor`）、`partyEcology` 与终局 `boss`！',
    '2. 调用 `trpg_update action="character" create=true` 创建主角卡（`actor="pc"`）以及 2~3 位性格鲜明、带有 `publicRole` 与未揭晓战争迷雾底牌 `hiddenSecrets: [{ category, hint, truth, revealed: false }]` 的同行伙伴！',
    '3. 调用 `trpg_update action="scene"` 写入第一幕正式互动场景：',
    '   - `context` 必须采用**正式跑团剧场分镜体**（`【GM 场面】` + `【角色名 · 动作/神态】「台词」`），严禁剧透未解锁的 `hiddenSecrets.truth`！',
    '   - 提供 `partyBeats` 数组呈现每位在场同伴本拍的自主微行动与发言；',
    '   - 提供 4 个高区分度 `choices` 与等长的 `choiceContexts`！',
  ].join('\n');
}

export async function createCustomForgedCampaign(dataDir, input = {}, fallbackStatePath) {
  const catalog = ensureCatalog(dataDir, fallbackStatePath);
  const worldIdea = cleanText(input.worldIdea || input.premise, 2400);
  const genreTag = cleanText(input.genreTag || input.genre, 30) || '自定义世界';
  const title = cleanText(input.title, 60) || (worldIdea ? worldIdea.slice(0, 18) : `${genreTag}新剧本`);
  const episode = cleanText(input.episode, 60) || '第一幕 · 创世序章';

  const mod = await ensureWorldPresetsLoaded();
  const openingPrompt = (mod && typeof mod.buildAiWorldForgePrompt === 'function')
    ? mod.buildAiWorldForgePrompt({ ...input, title, genreTag, worldIdea })
    : buildFallbackWorldForgePrompt({ ...input, title, genreTag, worldIdea });

  const id = allocateCampaignId(catalog, 'forge');
  const file = `campaigns/${id}.json`;
  const statePath = resolveInDataDir(dataDir, file);
  const now = nowIso();

  const protoName = cleanText(input.protagonistName, 40);
  const protoRole = cleanText(input.protagonistRole, 40);

  const directorCfg = normalizeDirectorConfig({
    ...(input.partyEcology ? { partyEcology: input.partyEcology } : {}),
    ...(input.resurrectionLaw ? { resurrectionLaw: input.resurrectionLaw } : {}),
    ...(input.durationMode ? {
      duration: {
        mode: String(input.durationMode).trim(),
        ...(Number.isFinite(Number(input.targetNodes)) ? { targetNodes: Math.max(1, Math.min(20, Math.trunc(Number(input.targetNodes)))) } : {}),
      },
    } : {}),
    worldAndPacing: {
      ...(input.revealStyle ? { revealStyle: input.revealStyle } : {}),
      worldLore: {
        genre: genreTag,
        coreRules: worldIdea || '',
      },
    },
    romanceAndParty: {
      ...(input.romanceMode ? { romanceMode: input.romanceMode } : {}),
    },
  });

  const state = hydrateCampaignState({
    schemaVersion: 1,
    revision: 0,
    createdAt: now,
    campaign: {
      id,
      title,
      episode,
      edition: `${genreTag} · AI 动态锻造规则 v2.0`,
      status: 'draft',
      statusLabel: '待 AI 锻造开场',
      tagline: worldIdea || '等待 AI 主持人按世界观动态锻造专属面板、商城、技能树与第一幕场景。',
      storyDirection: cleanText(input.storyDirection, 1200) || DEFAULT_STORY_DIRECTION,
    },
    directorConfig: directorCfg,
    scene: {
      id: 'forge-opening',
      act: episode,
      title: '正在锻造专属世界法则与第一幕剧场……',
      state: '待开场',
      summary: worldIdea || '已提交自定义世界构想，等待 AI 主持人锻造世界框架并拉开序幕。',
      goal: '由 AI 主持人调用 forge_world 动态生成专属属性、商城与技能树，并开启第一幕群像互动。',
      context: [
        `【世界构想】${worldIdea || title}`,
        '若尚未自动唤醒主持人，可点击上方「复制开场口令」粘贴到对话发送，AI 将立即为你锻造整套专属世界规则、商城货架、技能树、同伴迷雾底牌与第一幕互动场景！',
      ].join('\n\n'),
      partyBeats: [],
      choices: [],
      choiceContexts: [],
      selectionMode: 'single',
    },
    player: protoName ? {
      id: 'pc',
      name: protoName,
      role: protoRole || '主角',
      status: '正常',
      lifeStatus: 'active',
      conditions: [],
      abilities: [],
      items: [],
      skills: [],
      tags: [],
    } : null,
    party: [],
    clues: [],
    clock: null,
    log: [{
      seq: 1,
      kind: 'system',
      title: 'AI 自适应创世立项',
      text: `《${title}》（${genreTag}）已建立，准备动态锻造世界观专属面板、商城与技能树。`,
      time: now,
    }],
    rolls: [],
    flags: {
      forgeMode: true,
      genreLabel: genreTag,
      openingPrompt,
    },
    choiceHistory: [],
    ending: null,
  });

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
      edition: written.campaign.edition,
    },
    state: written,
    openingPrompt,
  };
}

export function buildWorldReforgePrompt(state, customNote = '') {
  const title = (state && state.campaign && state.campaign.title) || '当前跑团';
  const lore = (state && state.directorConfig && state.directorConfig.worldAndPacing && state.directorConfig.worldAndPacing.worldLore) || {};
  const tagline = (state && state.campaign && state.campaign.tagline) || '';
  return [
    '【跑团台 · 按当前世界观重铸商城·技能树·属性面板】',
    `请针对当前跑团《${title}》（题材：${lore.genre || '当前世界'}｜核心设定：${lore.coreRules || tagline || '以当前存档剧情为准'}${customNote ? `｜玩家补充要求：${customNote}` : ''}），立即调用 \`trpg_update action="forge_world"\` 动态升级贴合本世界观的 \`worldFramework\`：`,
    '- 定制 4~5 项贴合世界设定的 `attributesSchema` 与 2~3 条 `vitalsSchema`；',
    '- 定制该世界专属货币名称 `economyPreset.currencyName` 及 8~10 件特色商品 `economyPreset.shopCatalog`；',
    '- 定制 4 大分支共 12 项贴合世界背景的 `skillTreePreset`（系统会自动保留/退还玩家已有技能点）；',
    '- 保留现有剧情进度、线索与同伴记忆不变，完成后简短汇报新锻造的世界专属商城与技能树亮点！',
  ].join('\n');
}

/* -------------------------------------------------------------------------- */
/* 基础新建团与四步向导创团                                                     */
/* -------------------------------------------------------------------------- */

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
  const state = hydrateCampaignState({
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
      partyBeats: [],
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
  });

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
    charLines.push(`- 同伴构想：${companionHint}（需要登场时可用 trpg_update action=character create=true actor="ally-1" 创建同队角色，并为同伴写入表象身份 publicRole 与战争迷雾底牌 hiddenSecrets）。`);
  } else {
    charLines.push('- 群像同伴：建议安排 1~3 位性格鲜明、有独立动机与未揭晓迷雾底牌（hiddenSecrets）的同行伙伴登场，避免主角唱独角戏。');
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
    '1. 调用 `trpg_status` 读取当前新团存档（可选调用 `trpg_update action="forge_world"` 或 `action="blueprint"` 设定贴合本世界的专属货币商城、技能树与 6 大结局骨架）；',
    '2. 按上面的建卡方式，调用 `trpg_update action=character create=true` 创建或完善主角卡及在场同伴（同伴若有隐藏秘密请写入 `hiddenSecrets` 并保持 `revealed:false`，切勿在正文提前剧透！）；',
    '3. 调用 `trpg_update action=scene` 写入第一幕的正式互动场景：采用正式跑团剧场分镜（`【GM 场面】` + `【角色名 · 动作/神态】「台词」`），同步附上 `partyBeats` 在场同伴微行动数组，以及 3–5 个鲜明的可选行动 `choices`（**必须同时提供详实的 `context` 与等长的 `choiceContexts`**）；',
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
      lifeStatus: 'active',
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

  const pacingSpeedNum = pacingKey === 'fast' ? 4 : (pacingKey === 'immersive' ? 2 : 3);
  const directorCfg = normalizeDirectorConfig({
    resurrectionLaw: input.resurrectionLaw || genrePreset.resurrectionLaw || 'mystic-revival',
    partyEcology: input.partyEcology || 'pure-coop',
    ...(input.durationMode ? {
      duration: {
        mode: String(input.durationMode).trim(),
        ...(Number.isFinite(Number(input.targetNodes)) ? { targetNodes: Math.max(1, Math.min(20, Math.trunc(Number(input.targetNodes)))) } : {}),
      },
    } : {}),
    worldAndPacing: {
      revealStyle: input.revealStyle || genrePreset.revealStyle || 'gradual-iceberg',
      pacingSpeed: pacingSpeedNum,
      worldLore: {
        genre: genreLabel,
        coreRules: premise,
      },
    },
  });

  const state = hydrateCampaignState({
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
    directorConfig: directorCfg,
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
      partyBeats: [],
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
  });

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
