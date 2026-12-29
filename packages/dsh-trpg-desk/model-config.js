/**
 * 跑团台 · 原生 DSH 模型供应商发现与「关闭深度思考」极速控制 (model-config.js)
 *
 * - 通过宿主的 ctx.get('llm') / ctx.get('agentDefaultModel') 原生发现已配置的供应商、模型与思考档位（reasoning.efforts）
 * - 辅以零密钥的 ~/.dsh/profiles/<profile>/cordis.patch.yml 只读结构解析兜底（绝不读取 .credentials.yaml 或任何密钥字段）
 * - 持久化跑团模型偏好到 <dataDir>/model-config.json（默认 thinkingMode: "off"，即关闭深度思考）
 * - 在每次唤醒 AI GM（单人点选、四步向导开场、联机小队汇总）前自动对活跃 agent 应用所选模型与思考开关
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { atomicWriteJson } from './engine.js';

export const VALID_THINKING_MODES = new Set(['off', 'on', 'inherit']);

const REASONING_ONLY_ID_RE = /(?:^|[-_/])(?:deepseek-reasoner|reasoner|r1|qwq|o1|o3|o4)(?:$|[-_/.])/i;
const THINKING_CAPABLE_ID_RE = /(?:deepseek|v4|reasoner|r1|qwq|claude-3-[57]|claude-(?:sonnet|opus)-4|gemini-2\.5|gemini-3|o1|o3|o4|gpt-5|glm-[45]|qwen3|kimi-k2)/i;

function getOptionalService(ctx, name) {
  try {
    if (ctx && typeof ctx.get === 'function') {
      const found = ctx.get(name);
      if (found !== undefined && found !== null) return found;
    }
    return ctx && ctx[name] !== undefined ? ctx[name] : undefined;
  } catch {
    return undefined;
  }
}

export function inferIsReasoningOnlyFromId(modelId) {
  if (typeof modelId !== 'string' || !modelId.trim()) return false;
  return REASONING_ONLY_ID_RE.test(modelId.trim());
}

export function inferSupportsThinkingFromId(modelId) {
  if (typeof modelId !== 'string' || !modelId.trim()) return false;
  return THINKING_CAPABLE_ID_RE.test(modelId.trim());
}

function cleanId(value, max = 120) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, max);
}

/**
 * 只读提取 cordis.patch.yml 中的非敏感 provider / model 标识与显示名。
 * 严格忽略并跳过任何包含 key / token / secret / password / auth / credential / header / url 的行。
 */
export function parseSafeProvidersFromPatchYaml(yamlText) {
  if (typeof yamlText !== 'string' || !yamlText.trim()) {
    return { defaultSelection: null, providers: [] };
  }
  const lines = yamlText.split(/\r?\n/);
  let defaultProvider = '';
  let defaultModel = '';
  const providersMap = new Map();

  let section = '';
  let currentProviderId = '';
  let currentProviderIndent = -1;
  let inModelsList = false;
  let modelsIndent = -1;
  let currentModel = null;
  let inReasoningEfforts = false;
  let reasoningEffortsIndent = -1;

  const stripQuotes = (raw) => {
    const t = raw.trim();
    if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) {
      return t.slice(1, -1).trim();
    }
    return t;
  };

  for (const rawLine of lines) {
    const commentStripped = rawLine.replace(/\s+#.*$/, '');
    if (!commentStripped.trim() || commentStripped.trim().startsWith('#')) continue;
    if (/key|token|secret|password|auth|credential|header|baseurl/i.test(commentStripped)) {
      continue;
    }

    const indent = commentStripped.match(/^\s*/)[0].length;
    const trimmed = commentStripped.trim();

    if (indent === 0 && trimmed.startsWith('- ')) {
      section = '';
      currentProviderId = '';
      inModelsList = false;
      currentModel = null;
      inReasoningEfforts = false;
      if (/id:\s*agent-default-model\b/.test(trimmed)) section = 'default-model';
      else if (/id:\s*llm-pi-ai\b/.test(trimmed)) section = 'pi-ai';
      else if (/id:\s*llm-deepseek\b/.test(trimmed)) section = 'deepseek';
      continue;
    }

    if (!section && indent <= 4 && trimmed.startsWith('name:')) {
      const val = stripQuotes(trimmed.slice(5));
      if (val === '@deepseek-ai/dsh-agent-default-model') section = 'default-model';
      else if (val === '@deepseek-ai/dsh-llm-pi-ai') section = 'pi-ai';
      else if (val === '@deepseek-ai/dsh-llm-deepseek') section = 'deepseek';
    }

    if (section === 'default-model') {
      const pm = trimmed.match(/^provider:\s*(.+)$/);
      if (pm) defaultProvider = cleanId(stripQuotes(pm[1]));
      const mm = trimmed.match(/^model:\s*(.+)$/);
      if (mm) defaultModel = cleanId(stripQuotes(mm[1]));
      continue;
    }

    if (section === 'pi-ai') {
      if (/^providers:\s*$/.test(trimmed)) {
        currentProviderIndent = indent + 2;
        currentProviderId = '';
        inModelsList = false;
        currentModel = null;
        continue;
      }
      if (currentProviderIndent > 0 && indent === currentProviderIndent && /^[A-Za-z0-9._-]+:\s*$/.test(trimmed)) {
        currentProviderId = cleanId(trimmed.slice(0, -1));
        inModelsList = false;
        currentModel = null;
        inReasoningEfforts = false;
        if (currentProviderId && !providersMap.has(currentProviderId)) {
          providersMap.set(currentProviderId, {
            id: currentProviderId,
            label: currentProviderId,
            models: [],
          });
        }
        continue;
      }
      if (!currentProviderId) continue;
      const provObj = providersMap.get(currentProviderId);

      if (!inModelsList) {
        if (trimmed.startsWith('displayName:') && provObj) {
          const label = cleanId(stripQuotes(trimmed.slice('displayName:'.length)), 80);
          if (label) provObj.label = label;
        }
        if (/^models:\s*$/.test(trimmed)) {
          inModelsList = true;
          modelsIndent = indent;
          currentModel = null;
          inReasoningEfforts = false;
        }
        continue;
      }

      if (inModelsList && indent <= modelsIndent && !trimmed.startsWith('- ')) {
        inModelsList = false;
        currentModel = null;
        inReasoningEfforts = false;
        continue;
      }

      if (inReasoningEfforts && indent <= reasoningEffortsIndent) {
        inReasoningEfforts = false;
      }

      if (inReasoningEfforts && currentModel) {
        const em = trimmed.match(/^([A-Za-z0-9_-]+):/);
        if (em) {
          currentModel.efforts.push(em[1].toLowerCase());
        }
        continue;
      }

      if (trimmed.startsWith('- ')) {
        currentModel = { id: '', label: '', efforts: [] };
        provObj.models.push(currentModel);
        const inlineId = trimmed.slice(2).trim().match(/^id:\s*(.+)$/);
        if (inlineId) {
          currentModel.id = cleanId(stripQuotes(inlineId[1]));
          currentModel.label = currentModel.id;
        }
        continue;
      }

      if (currentModel) {
        const idMatch = trimmed.match(/^id:\s*(.+)$/);
        if (idMatch) {
          currentModel.id = cleanId(stripQuotes(idMatch[1]));
          if (!currentModel.label) currentModel.label = currentModel.id;
        }
        if (trimmed.startsWith('name:')) {
          currentModel.label = cleanId(stripQuotes(trimmed.slice('name:'.length)), 80) || currentModel.id;
        }
        if (/^reasoningEfforts:\s*$/.test(trimmed)) {
          inReasoningEfforts = true;
          reasoningEffortsIndent = indent;
        }
      }
    }
  }

  const providers = [];
  for (const prov of providersMap.values()) {
    const validModels = prov.models
      .filter((m) => Boolean(m.id))
      .map((m) => {
        const hasEfforts = m.efforts.length > 0;
        const hasOff = m.efforts.includes('off') || m.efforts.includes('none');
        const hasNonOff = m.efforts.some((e) => e !== 'off' && e !== 'none');
        const isReasoningOnly = hasEfforts ? !hasOff : inferIsReasoningOnlyFromId(m.id);
        const supportsThinking = hasEfforts ? hasNonOff : inferSupportsThinkingFromId(m.id);
        return {
          id: m.id,
          label: m.label || m.id,
          supportsThinking,
          isReasoningOnly,
          efforts: m.efforts,
        };
      });
    providers.push({
      id: prov.id,
      label: prov.label || prov.id,
      source: 'dsh-profile',
      models: validModels,
    });
  }

  return {
    defaultSelection: defaultProvider && defaultModel
      ? { provider: defaultProvider, model: defaultModel }
      : null,
    providers,
  };
}

function attachFastSiblings(models) {
  const nonReasoning = models.filter((m) => !m.isReasoningOnly);
  return models.map((m) => {
    if (!m.isReasoningOnly) {
      return { ...m, fastSiblingModelId: null };
    }
    let sibling = null;
    const lower = m.id.toLowerCase();
    if (lower.includes('reasoner')) {
      const chatCand = nonReasoning.find((c) => c.id.toLowerCase().includes('chat') || c.id.toLowerCase().includes('flash'));
      if (chatCand) sibling = chatCand.id;
    }
    if (!sibling && nonReasoning.length > 0) {
      sibling = nonReasoning[0].id;
    }
    return {
      ...m,
      fastSiblingModelId: sibling,
    };
  });
}

function sanitizeProviderList(rawProviders) {
  return rawProviders.map((p) => ({
    id: String(p.id),
    label: String(p.label || p.id),
    source: String(p.source || 'dsh-runtime'),
    models: attachFastSiblings(
      (Array.isArray(p.models) ? p.models : [])
        .filter((m) => m && typeof m.id === 'string' && m.id.trim())
        .map((m) => ({
          id: String(m.id).trim(),
          label: String(m.label || m.name || m.id).trim(),
          supportsThinking: Boolean(m.supportsThinking),
          isReasoningOnly: Boolean(m.isReasoningOnly),
        })),
    ),
  }));
}

export function readAgentModelState(agent) {
  if (!agent || typeof agent !== 'object') {
    return {
      sessionId: null,
      currentProvider: '',
      currentModel: '',
      currentThinking: 'unknown',
      reasoningEffort: null,
    };
  }

  let sel = null;
  try {
    if (agent.model && typeof agent.model.current === 'function') {
      sel = agent.model.current();
    }
  } catch {
    sel = null;
  }

  if (!sel && agent.session && typeof agent.session.requestHeader === 'function') {
    try {
      const hdr = agent.session.requestHeader();
      if (hdr && hdr.config) sel = hdr.config;
    } catch {
      sel = null;
    }
  }

  if (!sel && agent.options && typeof agent.options === 'object') {
    sel = agent.options;
  }

  const currentProvider = cleanId(sel && sel.provider ? String(sel.provider) : '');
  const currentModel = cleanId(sel && sel.model ? String(sel.model) : '');
  const rawEffort = sel && sel.reasoningEffort !== undefined && sel.reasoningEffort !== null
    ? String(sel.reasoningEffort)
    : null;

  let currentThinking = 'default';
  if (rawEffort === 'off' || rawEffort === 'none' || agent.thinking === false || agent.enableThinking === false) {
    currentThinking = 'off';
  } else if (rawEffort && rawEffort !== 'off' && rawEffort !== 'none') {
    currentThinking = 'on';
  } else if (agent.thinking === true || agent.enableThinking === true || inferIsReasoningOnlyFromId(currentModel)) {
    currentThinking = 'on';
  }

  return {
    sessionId: agent.id ? String(agent.id) : null,
    currentProvider,
    currentModel,
    currentThinking,
    reasoningEffort: rawEffort,
  };
}

export function createModelConfigManager(options) {
  const {
    ctx,
    dataDir,
    dshHomeDir,
    env = process.env,
    findCurrentAgent,
  } = options;

  const configFile = path.join(dataDir, 'model-config.json');

  function loadSaved() {
    let raw = null;
    try {
      raw = JSON.parse(fs.readFileSync(configFile, 'utf8'));
    } catch {
      raw = null;
    }
    const thinkingMode = raw && typeof raw.thinkingMode === 'string' && VALID_THINKING_MODES.has(raw.thinkingMode)
      ? raw.thinkingMode
      : 'off';
    return {
      providerId: cleanId(raw && raw.providerId ? raw.providerId : ''),
      modelId: cleanId(raw && raw.modelId ? raw.modelId : ''),
      thinkingMode,
    };
  }

  function saveConfig(input = {}) {
    const current = loadSaved();
    const nextThinking = input.thinkingMode !== undefined
      ? String(input.thinkingMode).trim()
      : current.thinkingMode;
    if (!VALID_THINKING_MODES.has(nextThinking)) {
      const err = new Error('thinkingMode 只能是 off、on 或 inherit。');
      err.code = 'INVALID_THINKING_MODE';
      throw err;
    }
    const providerId = input.providerId !== undefined ? cleanId(String(input.providerId)) : current.providerId;
    const modelId = input.modelId !== undefined ? cleanId(String(input.modelId)) : current.modelId;
    const next = {
      providerId: modelId ? providerId : (providerId || ''),
      modelId,
      thinkingMode: nextThinking,
      updatedAt: new Date().toISOString(),
    };
    atomicWriteJson(configFile, next);
    return {
      providerId: next.providerId,
      modelId: next.modelId,
      thinkingMode: next.thinkingMode,
    };
  }

  function resolveDshRootCandidates() {
    const roots = [];
    if (typeof dshHomeDir === 'string' && dshHomeDir.trim()) {
      roots.push(path.resolve(dshHomeDir.trim()));
    }
    if (env && typeof env.DSH_HOME === 'string' && env.DSH_HOME.trim()) {
      roots.push(path.resolve(env.DSH_HOME.trim()));
    }
    const parentOfData = path.dirname(path.resolve(dataDir));
    if (path.basename(parentOfData) === '.dsh' || fs.existsSync(path.join(parentOfData, 'profiles'))) {
      roots.push(parentOfData);
    }
    try {
      const home = os.homedir() || (env && (env.HOME || env.USERPROFILE)) || '';
      if (home) roots.push(path.join(path.resolve(home), '.dsh'));
    } catch {
      // ignore
    }
    return Array.from(new Set(roots));
  }

  function readProfilePatchProviders() {
    const mergedMap = new Map();
    let patchDefault = null;

    for (const root of resolveDshRootCandidates()) {
      const profilesDir = path.join(root, 'profiles');
      if (!fs.existsSync(profilesDir)) continue;
      let entries = [];
      try {
        entries = fs.readdirSync(profilesDir, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const patchFile = path.join(profilesDir, entry.name, 'cordis.patch.yml');
        if (!fs.existsSync(patchFile)) continue;
        try {
          const parsed = parseSafeProvidersFromPatchYaml(fs.readFileSync(patchFile, 'utf8'));
          if (!patchDefault && parsed.defaultSelection) {
            patchDefault = parsed.defaultSelection;
          }
          for (const prov of parsed.providers) {
            if (!mergedMap.has(prov.id)) {
              mergedMap.set(prov.id, { ...prov, models: [...prov.models] });
            } else {
              const existing = mergedMap.get(prov.id);
              const seenIds = new Set(existing.models.map((m) => m.id));
              for (const m of prov.models) {
                if (!seenIds.has(m.id)) {
                  existing.models.push(m);
                  seenIds.add(m.id);
                }
              }
            }
          }
        } catch {
          // ignore unreadable profile patch
        }
      }
    }

    return {
      defaultSelection: patchDefault,
      providers: Array.from(mergedMap.values()),
    };
  }

  async function inspectModelReasoning(llm, providerId, modelId, fallbackHint = null) {
    if (llm && typeof llm.resolveModelInfo === 'function') {
      try {
        const info = await llm.resolveModelInfo(providerId, modelId);
        const reasoning = info && info.reasoning;
        if (reasoning && Array.isArray(reasoning.efforts) && reasoning.efforts.length > 0) {
          const efforts = reasoning.efforts.map((e) => String(e && e.id !== undefined ? e.id : e).toLowerCase());
          const offEffort = efforts.find((e) => e === 'off' || e === 'none') || null;
          const nonOff = efforts.filter((e) => e !== 'off' && e !== 'none');
          const defaultEff = reasoning.defaultEffort ? String(reasoning.defaultEffort).toLowerCase() : '';
          const onEffort = (defaultEff && defaultEff !== 'off' && defaultEff !== 'none' ? defaultEff : null)
            || nonOff.find((e) => e === 'high' || e === 'medium')
            || nonOff[0]
            || null;
          return {
            supportsThinking: nonOff.length > 0,
            isReasoningOnly: offEffort === null && nonOff.length > 0,
            offEffort,
            onEffort,
            efforts,
          };
        }
      } catch {
        // fall back to static hints
      }
    }

    if (fallbackHint && Array.isArray(fallbackHint.efforts) && fallbackHint.efforts.length > 0) {
      const efforts = fallbackHint.efforts;
      const offEffort = efforts.find((e) => e === 'off' || e === 'none') || null;
      const nonOff = efforts.filter((e) => e !== 'off' && e !== 'none');
      return {
        supportsThinking: nonOff.length > 0,
        isReasoningOnly: offEffort === null && nonOff.length > 0,
        offEffort,
        onEffort: nonOff.find((e) => e === 'high' || e === 'medium') || nonOff[0] || null,
        efforts,
      };
    }

    const isReasoningOnly = inferIsReasoningOnlyFromId(modelId);
    const supportsThinking = isReasoningOnly || inferSupportsThinkingFromId(modelId);
    return {
      supportsThinking,
      isReasoningOnly,
      offEffort: isReasoningOnly ? null : 'off',
      onEffort: supportsThinking ? 'high' : null,
      efforts: [],
    };
  }

  async function discoverCatalog(activeAgent = null) {
    const llm = getOptionalService(ctx, 'llm');
    const agentDefaultSvc = getOptionalService(ctx, 'agentDefaultModel');
    const patchInfo = readProfilePatchProviders();
    const patchByProvider = new Map(patchInfo.providers.map((p) => [p.id, p]));

    let defaultModel = null;
    if (agentDefaultSvc && typeof agentDefaultSvc.currentSelection === 'function') {
      try {
        const sel = agentDefaultSvc.currentSelection();
        if (sel && sel.provider && sel.model) {
          defaultModel = { provider: String(sel.provider), model: String(sel.model) };
        }
      } catch {
        defaultModel = null;
      }
    }
    if (!defaultModel && patchInfo.defaultSelection) {
      defaultModel = patchInfo.defaultSelection;
    }

    const providerMap = new Map();
    const configurableNames = new Map();

    if (llm && typeof llm.listConfigurableProviders === 'function') {
      try {
        const dirs = await llm.listConfigurableProviders();
        if (Array.isArray(dirs)) {
          for (const d of dirs) {
            if (d && d.provider && d.displayName) {
              configurableNames.set(String(d.provider), String(d.displayName));
            }
          }
        }
      } catch {
        // ignore
      }
    }

    if (llm && typeof llm.listProviders === 'function') {
      let runtimeProviders = [];
      try {
        runtimeProviders = await llm.listProviders();
      } catch {
        runtimeProviders = [];
      }
      for (const prov of Array.isArray(runtimeProviders) ? runtimeProviders : []) {
        if (!prov || typeof prov.id !== 'string' || !prov.id.trim()) continue;
        const pid = prov.id.trim();
        const label = prov.name || configurableNames.get(pid) || (patchByProvider.get(pid) && patchByProvider.get(pid).label) || pid;
        let listedModels = [];
        if (typeof llm.listModels === 'function') {
          try {
            listedModels = await llm.listModels(pid);
          } catch {
            listedModels = [];
          }
        }
        const patchProv = patchByProvider.get(pid);
        const modelEntries = [];
        const seenModels = new Set();

        for (const m of Array.isArray(listedModels) ? listedModels : []) {
          if (!m || typeof m.id !== 'string' || !m.id.trim()) continue;
          const mid = m.id.trim();
          if (seenModels.has(mid)) continue;
          seenModels.add(mid);
          const patchHint = patchProv ? patchProv.models.find((pm) => pm.id === mid) : null;
          const caps = await inspectModelReasoning(llm, pid, mid, patchHint);
          modelEntries.push({
            id: mid,
            label: m.name || (patchHint && patchHint.label) || mid,
            supportsThinking: caps.supportsThinking,
            isReasoningOnly: caps.isReasoningOnly,
            offEffort: caps.offEffort,
            onEffort: caps.onEffort,
          });
        }

        // Merge any extra models configured in cordis.patch.yml for this provider
        if (patchProv) {
          for (const pm of patchProv.models) {
            if (!seenModels.has(pm.id)) {
              seenModels.add(pm.id);
              const caps = await inspectModelReasoning(llm, pid, pm.id, pm);
              modelEntries.push({
                id: pm.id,
                label: pm.label || pm.id,
                supportsThinking: caps.supportsThinking,
                isReasoningOnly: caps.isReasoningOnly,
                offEffort: caps.offEffort,
                onEffort: caps.onEffort,
              });
            }
          }
        }

        providerMap.set(pid, {
          id: pid,
          label,
          source: 'dsh-runtime',
          models: modelEntries,
        });
      }
    }

    // Merge providers from cordis.patch.yml that were not yet in runtime list
    for (const patchProv of patchInfo.providers) {
      if (!providerMap.has(patchProv.id)) {
        providerMap.set(patchProv.id, {
          id: patchProv.id,
          label: configurableNames.get(patchProv.id) || patchProv.label || patchProv.id,
          source: 'dsh-profile',
          models: patchProv.models.map((pm) => ({
            id: pm.id,
            label: pm.label || pm.id,
            supportsThinking: pm.supportsThinking,
            isReasoningOnly: pm.isReasoningOnly,
            offEffort: pm.isReasoningOnly ? null : 'off',
            onEffort: pm.supportsThinking ? 'high' : null,
          })),
        });
      }
    }

    // Ensure defaultModel and activeSession's model appear in the list
    const agentState = readAgentModelState(activeAgent);
    for (const extra of [
      defaultModel,
      agentState.currentProvider && agentState.currentModel
        ? { provider: agentState.currentProvider, model: agentState.currentModel }
        : null,
    ]) {
      if (!extra || !extra.provider || !extra.model) continue;
      if (!providerMap.has(extra.provider)) {
        const caps = await inspectModelReasoning(llm, extra.provider, extra.model, null);
        providerMap.set(extra.provider, {
          id: extra.provider,
          label: configurableNames.get(extra.provider) || extra.provider,
          source: 'dsh-session',
          models: [{
            id: extra.model,
            label: extra.model,
            supportsThinking: caps.supportsThinking,
            isReasoningOnly: caps.isReasoningOnly,
            offEffort: caps.offEffort,
            onEffort: caps.onEffort,
          }],
        });
      } else {
        const prov = providerMap.get(extra.provider);
        if (!prov.models.some((m) => m.id === extra.model)) {
          const caps = await inspectModelReasoning(llm, extra.provider, extra.model, null);
          prov.models.push({
            id: extra.model,
            label: extra.model,
            supportsThinking: caps.supportsThinking,
            isReasoningOnly: caps.isReasoningOnly,
            offEffort: caps.offEffort,
            onEffort: caps.onEffort,
          });
        }
      }
    }

    return {
      defaultModel,
      internalProviders: Array.from(providerMap.values()),
      publicProviders: sanitizeProviderList(Array.from(providerMap.values())),
    };
  }

  /**
   * 在唤醒 AI GM 前，将跑团模型配置与思考开关（默认关闭思考 reasoningEffort: "off"）
   * 同步应用到当前活跃 DSH 会话 Agent。
   */
  async function applyModelAndThinkingConfig(agent = (typeof findCurrentAgent === 'function' ? findCurrentAgent() : null)) {
    const saved = loadSaved();
    if (!agent || typeof agent !== 'object') {
      return {
        applied: false,
        reason: 'NO_ACTIVE_SESSION',
        saved,
        activeSession: readAgentModelState(null),
      };
    }

    const llm = getOptionalService(ctx, 'llm');
    const catalog = await discoverCatalog(agent);
    const beforeState = readAgentModelState(agent);

    let targetProvider = saved.providerId || beforeState.currentProvider || (catalog.defaultModel && catalog.defaultModel.provider) || '';
    let targetModel = saved.modelId;
    if (!targetModel) {
      if (saved.providerId && saved.providerId !== beforeState.currentProvider) {
        const provEntry = catalog.internalProviders.find((p) => p.id === saved.providerId);
        targetModel = (provEntry && provEntry.models[0] && provEntry.models[0].id) || '';
      } else {
        targetModel = beforeState.currentModel || (catalog.defaultModel && catalog.defaultModel.model) || '';
      }
    }
    if (!targetProvider && targetModel) {
      const owning = catalog.internalProviders.find((p) => p.models.some((m) => m.id === targetModel));
      if (owning) targetProvider = owning.id;
    }

    // 若既没有显式指定模型、也处于 inherit 模式，无需覆写会话原本设置
    if (!saved.providerId && !saved.modelId && saved.thinkingMode === 'inherit') {
      return {
        applied: true,
        mode: 'inherit',
        saved,
        activeSession: { ...beforeState, applied: true },
      };
    }

    let desiredEffort;
    const provEntry = catalog.internalProviders.find((p) => p.id === targetProvider);
    const pubProvEntry = catalog.publicProviders.find((p) => p.id === targetProvider);
    let modelMeta = provEntry ? provEntry.models.find((m) => m.id === targetModel) : null;
    const pubModelMeta = pubProvEntry ? pubProvEntry.models.find((m) => m.id === targetModel) : null;

    // 当用户要求关闭思考、且未锁死纯推理模型时，若当前默认模型为纯推理模型且同源存在非思考兄弟模型，自动切至非思考模型
    if (
      saved.thinkingMode === 'off'
      && !saved.modelId
      && pubModelMeta
      && pubModelMeta.isReasoningOnly
      && pubModelMeta.fastSiblingModelId
    ) {
      targetModel = pubModelMeta.fastSiblingModelId;
      modelMeta = provEntry ? provEntry.models.find((m) => m.id === targetModel) : null;
    }

    const caps = targetProvider && targetModel
      ? await inspectModelReasoning(llm, targetProvider, targetModel, modelMeta)
      : { supportsThinking: true, isReasoningOnly: false, offEffort: 'off', onEffort: 'high' };

    if (saved.thinkingMode === 'off') {
      desiredEffort = caps.isReasoningOnly ? undefined : (caps.offEffort || 'off');
    } else if (saved.thinkingMode === 'on') {
      desiredEffort = caps.onEffort || 'high';
    } else {
      desiredEffort = undefined;
    }

    let selection = targetProvider && targetModel
      ? {
        provider: targetProvider,
        model: targetModel,
        ...(desiredEffort !== undefined ? { reasoningEffort: desiredEffort } : {}),
      }
      : null;

    if (selection && llm && typeof llm.resolveCallConfig === 'function') {
      try {
        await llm.resolveCallConfig(selection);
      } catch {
        // 若适配器不接受该 reasoningEffort（例如不识别 off 参数的第三方自定义模型），回退为仅路由 provider+model
        if (selection.reasoningEffort !== undefined) {
          const fallbackSel = { provider: selection.provider, model: selection.model };
          try {
            await llm.resolveCallConfig(fallbackSel);
            selection = fallbackSel;
          } catch {
            // keep best-effort selection
          }
        }
      }
    }

    let applied = false;
    try {
      const thinkingBool = saved.thinkingMode === 'off' ? false : (saved.thinkingMode === 'on' ? true : undefined);
      if (selection && agent.model && typeof agent.model.select === 'function') {
        agent.model.select(selection);
        applied = true;
      } else if (selection && typeof agent.selectModel === 'function') {
        await agent.selectModel(selection);
        applied = true;
      } else if (typeof agent.setModel === 'function') {
        await agent.setModel({
          ...(selection || {}),
          ...(thinkingBool !== undefined ? { thinking: thinkingBool, enableThinking: thinkingBool } : {}),
        });
        applied = true;
      } else if (typeof agent.configure === 'function') {
        await agent.configure({
          ...(selection || {}),
          ...(thinkingBool !== undefined ? { thinking: thinkingBool, enableThinking: thinkingBool } : {}),
        });
        applied = true;
      } else if (selection && agent.session && typeof agent.session.append === 'function') {
        agent.session.append('model/selection', selection);
        applied = true;
      } else if (agent.options && typeof agent.options === 'object') {
        if (selection) {
          agent.options.provider = selection.provider;
          agent.options.model = selection.model;
          if (selection.reasoningEffort !== undefined) {
            agent.options.reasoningEffort = selection.reasoningEffort;
          } else {
            delete agent.options.reasoningEffort;
          }
        }
        if (thinkingBool !== undefined) {
          agent.thinking = thinkingBool;
          agent.enableThinking = thinkingBool;
        }
        applied = true;
      }

      if (typeof agent.setThinking === 'function' && saved.thinkingMode !== 'inherit') {
        await agent.setThinking(saved.thinkingMode === 'on');
        applied = true;
      }
    } catch {
      applied = false;
    }

    const afterState = readAgentModelState(agent);
    return {
      applied,
      selection,
      saved,
      activeSession: {
        ...afterState,
        applied,
      },
    };
  }

  async function getFullStatus(agent = (typeof findCurrentAgent === 'function' ? findCurrentAgent() : null)) {
    const saved = loadSaved();
    const catalog = await discoverCatalog(agent);
    const sessionState = readAgentModelState(agent);
    const matchesModel = (!saved.providerId || saved.providerId === sessionState.currentProvider)
      && (!saved.modelId || saved.modelId === sessionState.currentModel);
    const matchesThinking = saved.thinkingMode === 'inherit'
      || (saved.thinkingMode === 'off' && sessionState.currentThinking === 'off')
      || (saved.thinkingMode === 'on' && sessionState.currentThinking === 'on');

    return {
      ok: true,
      saved,
      defaultModel: catalog.defaultModel,
      activeSession: {
        sessionId: sessionState.sessionId,
        currentProvider: sessionState.currentProvider,
        currentModel: sessionState.currentModel,
        currentThinking: sessionState.currentThinking,
        reasoningEffort: sessionState.reasoningEffort,
        applied: Boolean(sessionState.sessionId && matchesModel && matchesThinking),
      },
      providers: catalog.publicProviders,
    };
  }

  return {
    getSavedConfig: loadSaved,
    saveConfig,
    discoverCatalog,
    applyModelAndThinkingConfig,
    getFullStatus,
  };
}
