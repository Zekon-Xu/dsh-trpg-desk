/**
 * Standalone Multi-Provider LLM Client, DSH `cordis.patch.yml` Importer,
 * Live `/v1/models` Fetcher, DeepSeek Official Helper &
 * Autonomous Multi-Step Tool-Calling AI GM Agent Runner (`v2.1.0`).
 *
 * Uses `bridge.js` (`corsFreeRequest` / `corsFreeStreamLines`) so inside the
 * Android APK all HTTP & SSE traffic goes through `java.net.HttpURLConnection`
 * with 100% ZERO WebView CORS or Mixed-Content restrictions!
 */
import { corsFreeRequest, corsFreeStreamLines, openExternalUrl, storageGetJson, storageSetJson } from './bridge.js';
import { DirectorMod, TRPG_GM_TOOLS, TraitsMod, WorldMapMod, buildGmStatusText, executeStandaloneGmTool } from './standalone-engine.js';

const LLM_CONFIG_STORAGE_KEY = 'standalone_llm_config_v2';
export const DEEPSEEK_OFFICIAL_KEYS_URL = 'https://platform.deepseek.com/api_keys';
export const DEEPSEEK_OFFICIAL_BALANCE_URL = 'https://api.deepseek.com/user/balance';

export const PROVIDER_PRESETS = [
  {
    id: 'deepseek',
    label: 'DeepSeek 官方开放平台',
    badge: '官方直连 · 支持查余额',
    baseUrl: 'https://api.deepseek.com/v1',
    thinkingFormat: 'deepseek',
    defaultModel: 'deepseek-chat',
    fastModel: 'deepseek-chat',
    models: [
      {
        id: 'deepseek-chat',
        label: 'DeepSeek 官方最新对话模型 (deepseek-chat) · 关闭思考极速，推荐默认',
        supportsThinking: false,
        reasoningEfforts: [],
      },
      {
        id: 'deepseek-reasoner',
        label: 'DeepSeek 官方深度思考模型 (deepseek-reasoner)',
        supportsThinking: true,
        reasoningEfforts: ['off', 'low', 'high'],
      },
    ],
    supportsThinkingParam: true,
    supportsOfficialBalance: true,
  },
  {
    id: 'siliconflow',
    label: '硅基流动 SiliconFlow',
    badge: '高速聚合',
    baseUrl: 'https://api.siliconflow.cn/v1',
    thinkingFormat: 'deepseek',
    defaultModel: 'deepseek-v4.1-flash-1214',
    fastModel: 'deepseek-v4.1-flash',
    models: [
      {
        id: 'deepseek-v4.1-flash-1214',
        label: 'DeepSeek-V4.1-Flash-1214',
        supportsThinking: true,
        reasoningEfforts: ['off', 'low', 'high', 'max'],
      },
      {
        id: 'deepseek-v4.1-flash',
        label: 'DeepSeek-V4.1-Flash (原生极速)',
        supportsThinking: false,
        reasoningEfforts: [],
      },
      {
        id: 'qwen3.8-27b',
        label: 'Qwen3.8-27b (极速非思考)',
        supportsThinking: false,
        reasoningEfforts: [],
      },
      {
        id: 'glm-5.3-flash',
        label: 'GLM-5.3-Flash (极速非思考)',
        supportsThinking: false,
        reasoningEfforts: [],
      },
    ],
    supportsThinkingParam: true,
    supportsOfficialBalance: false,
  },
  {
    id: 'volcengine',
    label: '火山方舟 Volcengine',
    badge: '字节云接口',
    baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
    thinkingFormat: 'deepseek',
    defaultModel: 'deepseek-v4.1-flash-1214',
    fastModel: 'deepseek-v4.1-flash',
    models: [
      {
        id: 'deepseek-v4.1-flash-1214',
        label: 'DeepSeek-V4.1-Flash-1214',
        supportsThinking: true,
        reasoningEfforts: ['off', 'low', 'high', 'max'],
      },
      {
        id: 'deepseek-v4.1-flash',
        label: 'DeepSeek-V4.1-Flash',
        supportsThinking: false,
        reasoningEfforts: [],
      },
    ],
    supportsThinkingParam: true,
    supportsOfficialBalance: false,
  },
  {
    id: 'dashscope',
    label: '阿里云百炼 DashScope',
    badge: '通义/聚合',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    thinkingFormat: '',
    defaultModel: 'qwen3.8-27b',
    fastModel: 'qwen3.8-27b',
    models: [
      { id: 'qwen3.8-27b', label: 'Qwen3.8-27b (极速跑团)', supportsThinking: false, reasoningEfforts: [] },
      { id: 'deepseek-v4.1-flash', label: 'DeepSeek-V4.1-Flash', supportsThinking: false, reasoningEfforts: [] },
    ],
    supportsThinkingParam: false,
    supportsOfficialBalance: false,
  },
  {
    id: 'moonshot',
    label: 'Moonshot Kimi',
    badge: '长文本剧情',
    baseUrl: 'https://api.moonshot.cn/v1',
    thinkingFormat: '',
    defaultModel: 'kimi-k2.7-code',
    fastModel: 'kimi-k2.7-code',
    models: [
      { id: 'kimi-k2.7-code', label: 'Kimi-K2.7-Code (强逻辑与长剧情)', supportsThinking: false, reasoningEfforts: [] },
    ],
    supportsThinkingParam: false,
    supportsOfficialBalance: false,
  },
  {
    id: 'openrouter',
    label: 'OpenRouter / 智谱多模型聚合',
    badge: '全球多模型',
    baseUrl: 'https://openrouter.ai/api/v1',
    thinkingFormat: 'deepseek',
    defaultModel: 'deepseek-v4.1-flash-1214',
    fastModel: 'deepseek-v4.1-flash',
    models: [
      {
        id: 'deepseek-v4.1-flash-1214',
        label: 'DeepSeek-V4.1-Flash-1214',
        supportsThinking: true,
        reasoningEfforts: ['off', 'low', 'high', 'max'],
      },
      { id: 'glm-5.3-flash', label: 'GLM-5.3-Flash', supportsThinking: false, reasoningEfforts: [] },
      { id: 'qwen3.8-27b', label: 'Qwen3.8-27b', supportsThinking: false, reasoningEfforts: [] },
      { id: 'kimi-k2.7-code', label: 'Kimi-K2.7-Code', supportsThinking: false, reasoningEfforts: [] },
    ],
    supportsThinkingParam: false,
    supportsOfficialBalance: false,
  },
  {
    id: 'custom',
    label: '自定义 OpenAI 兼容网关 / 局域网 Ollama',
    badge: '支持自建网关与本地模型',
    baseUrl: 'http://198.51.100.10:11434/v1',
    thinkingFormat: 'deepseek',
    defaultModel: 'deepseek-v4.1-flash-1214',
    fastModel: 'deepseek-v4.1-flash',
    models: [
      {
        id: 'deepseek-v4.1-flash-1214',
        label: 'DeepSeek-V4.1-Flash-1214',
        supportsThinking: true,
        reasoningEfforts: ['off', 'low', 'high', 'max'],
      },
      { id: 'deepseek-v4.1-flash', label: 'DeepSeek-V4.1-Flash', supportsThinking: false, reasoningEfforts: [] },
      { id: 'kimi-k2.7-code', label: 'Kimi-K2.7-Code', supportsThinking: false, reasoningEfforts: [] },
      { id: 'qwen3.8-27b', label: 'Qwen3.8-27b', supportsThinking: false, reasoningEfforts: [] },
      { id: 'glm-5.3-flash', label: 'GLM-5.3-Flash', supportsThinking: false, reasoningEfforts: [] },
    ],
    supportsThinkingParam: true,
    supportsOfficialBalance: false,
  },
];

/* -------------------------------------------------------------------------- */
/* 1. DSH `cordis.patch.yml` Parser (Supports `[...]` & Block YAML Sequences) */
/* -------------------------------------------------------------------------- */

function parseScalarYamlValue(rawVal) {
  const s = String(rawVal ?? '').trim();
  if (!s) return '';
  if (s === 'null' || s === '~') return null;
  if (s === 'true') return true;
  if (s === 'false') return false;
  if (s === '[]') return [];
  if (s === '{}') return {};
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    return s.slice(1, -1);
  }
  if (s.startsWith('[') && s.endsWith(']')) {
    const inner = s.slice(1, -1).trim();
    if (!inner) return [];
    return inner.split(',').map((item) => parseScalarYamlValue(item));
  }
  if (s.startsWith('{') && s.endsWith('}')) {
    const inner = s.slice(1, -1).trim();
    const obj = {};
    if (!inner) return obj;
    for (const pair of inner.split(',')) {
      const idx = pair.indexOf(':');
      if (idx !== -1) {
        const k = pair.slice(0, idx).trim().replace(/^['"]|['"]$/g, '');
        const v = parseScalarYamlValue(pair.slice(idx + 1));
        if (k) obj[k] = v;
      }
    }
    return obj;
  }
  if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
  return s;
}

function stripInlineComment(line) {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === "'" && !inDouble) inSingle = !inSingle;
    else if (ch === '"' && !inSingle) inDouble = !inDouble;
    else if (ch === '#' && !inSingle && !inDouble && (i === 0 || /\s/.test(line[i - 1]))) {
      return line.slice(0, i).trimEnd();
    }
  }
  return line;
}

function tokenizeYamlLines(rawText) {
  let text = String(rawText || '').replace(/^\uFEFF/, '').trim();
  // Strip outer `[` ... `]` wrapper used by DSH `cordis.patch.yml`
  if (text.startsWith('[')) text = text.slice(1);
  if (text.endsWith(']')) text = text.slice(0, -1);

  const lines = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const cleaned = stripInlineComment(rawLine).replace(/,\s*$/, '');
    if (!cleaned.trim() || cleaned.trim() === '---') continue;
    const indent = cleaned.match(/^(\s*)/)[1].length;
    lines.push({ indent, text: cleaned.trim() });
  }
  return lines;
}

function parseYamlBlock(lines, startIdx, minIndent) {
  if (startIdx >= lines.length) return { value: null, nextIdx: startIdx };
  const first = lines[startIdx];
  if (first.indent < minIndent) return { value: null, nextIdx: startIdx };

  if (first.text.startsWith('- ') || first.text === '-') {
    const arr = [];
    let idx = startIdx;
    const seqIndent = first.indent;
    while (idx < lines.length) {
      const cur = lines[idx];
      if (cur.indent < seqIndent) break;
      if (cur.indent > seqIndent) {
        idx += 1;
        continue;
      }
      if (!(cur.text.startsWith('- ') || cur.text === '-')) break;

      const afterDash = cur.text.slice(1).trim();
      idx += 1;
      if (!afterDash) {
        const sub = parseYamlBlock(lines, idx, seqIndent + 1);
        arr.push(sub.value);
        idx = sub.nextIdx;
      } else if (afterDash.includes(':') && !afterDash.startsWith('"') && !afterDash.startsWith("'")) {
        const colonIdx = afterDash.indexOf(':');
        const k = afterDash.slice(0, colonIdx).trim().replace(/^['"]|['"]$/g, '');
        const restVal = afterDash.slice(colonIdx + 1).trim();
        const itemObj = {};
        if (restVal) {
          itemObj[k] = parseScalarYamlValue(restVal);
        } else {
          const nested = parseYamlBlock(lines, idx, seqIndent + 2);
          itemObj[k] = nested.value;
          idx = nested.nextIdx;
        }
        // Absorb sibling keys belonging to this sequence map item
        while (idx < lines.length && lines[idx].indent > seqIndent) {
          const sib = lines[idx];
          if (sib.text.startsWith('- ')) break;
          const sibColon = sib.text.indexOf(':');
          if (sibColon === -1) {
            idx += 1;
            continue;
          }
          const sk = sib.text.slice(0, sibColon).trim().replace(/^['"]|['"]$/g, '');
          const sv = sib.text.slice(sibColon + 1).trim();
          const sibIndent = sib.indent;
          idx += 1;
          if (sv) {
            itemObj[sk] = parseScalarYamlValue(sv);
          } else {
            const sub = parseYamlBlock(lines, idx, sibIndent + 1);
            itemObj[sk] = sub.value;
            idx = sub.nextIdx;
          }
        }
        arr.push(itemObj);
      } else {
        arr.push(parseScalarYamlValue(afterDash));
      }
    }
    return { value: arr, nextIdx: idx };
  }

  const obj = {};
  let idx = startIdx;
  const mapIndent = first.indent;
  while (idx < lines.length) {
    const cur = lines[idx];
    if (cur.indent < mapIndent) break;
    if (cur.indent > mapIndent) {
      idx += 1;
      continue;
    }
    if (cur.text.startsWith('- ') || cur.text === '-') break;
    const colonIdx = cur.text.indexOf(':');
    if (colonIdx === -1) {
      idx += 1;
      continue;
    }
    const key = cur.text.slice(0, colonIdx).trim().replace(/^['"]|['"]$/g, '');
    const rest = cur.text.slice(colonIdx + 1).trim();
    idx += 1;
    if (rest) {
      obj[key] = parseScalarYamlValue(rest);
    } else {
      const sub = parseYamlBlock(lines, idx, mapIndent + 1);
      obj[key] = sub.value;
      idx = sub.nextIdx;
    }
  }
  return { value: obj, nextIdx: idx };
}

/**
 * Parses a DSH `cordis.patch.yml` text (including `[` ... `]` wrapped arrays,
 * `agent-default-model`, `llm-pi-ai` providers, `llm-deepseek` `models: []` suppression,
 * `compat.thinkingFormat`, `contextWindow`, `maxTokens`, and per-model `reasoningEfforts`).
 */
export function parseCordisPatchYamlProviders(rawYaml) {
  const trimmed = String(rawYaml || '').trim();
  if (!trimmed) {
    throw new Error('请粘贴非空的 cordis.patch.yml 配置内容。');
  }

  let parsedRoot = null;
  try {
    parsedRoot = JSON.parse(trimmed);
  } catch {
    const lines = tokenizeYamlLines(trimmed);
    parsedRoot = parseYamlBlock(lines, 0, 0).value;
  }

  const entries = Array.isArray(parsedRoot)
    ? parsedRoot
    : parsedRoot && typeof parsedRoot === 'object'
      ? Array.isArray(parsedRoot.plugins)
        ? parsedRoot.plugins
        : [parsedRoot]
      : [];

  let agentDefault = null;
  const suppressedProviders = new Set();
  const discoveredProviders = [];

  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') continue;
    const id = String(entry.id || '');
    const name = String(entry.name || '');
    const cfg = entry.config && typeof entry.config === 'object' ? entry.config : {};

    if (id === 'agent-default-model' || name.includes('dsh-agent-default-model')) {
      if (cfg.provider || cfg.model) {
        agentDefault = {
          providerId: String(cfg.provider || ''),
          modelId: String(cfg.model || ''),
          reasoningEffort: cfg.reasoningEffort ? String(cfg.reasoningEffort) : 'off',
        };
      }
      continue;
    }

    if (id === 'llm-deepseek' || name.includes('dsh-llm-deepseek')) {
      if (entry.disabled === true || (Array.isArray(cfg.models) && cfg.models.length === 0)) {
        suppressedProviders.add('llm-deepseek');
        suppressedProviders.add('deepseek-builtin');
      }
      continue;
    }

    if (id === 'llm-pi-ai' || name.includes('dsh-llm-pi-ai') || (cfg.providers && typeof cfg.providers === 'object')) {
      const providersObj = cfg.providers && typeof cfg.providers === 'object' ? cfg.providers : {};
      for (const [provId, prov] of Object.entries(providersObj)) {
        if (!prov || typeof prov !== 'object') continue;
        const rawModels = Array.isArray(prov.models) ? prov.models : [];
        if (rawModels.length === 0 || prov.disabled === true) {
          suppressedProviders.add(provId);
          continue;
        }
        const thinkingFormat =
          prov.compat?.thinkingFormat ||
          (/deepseek/i.test(String(prov.baseURL || prov.baseUrl || '')) ? 'deepseek' : '');

        const models = rawModels
          .filter((m) => m && (m.id || typeof m === 'string'))
          .map((m) => {
            if (typeof m === 'string') {
              return {
                id: m,
                label: m,
                name: m,
                contextWindow: null,
                maxTokens: null,
                input: ['text'],
                supportsThinking: false,
                reasoningEfforts: [],
              };
            }
            // Exact cordis.patch.yml rule: ONLY mark supportsThinking=true when `reasoningEfforts` block is declared!
            const rawEffortsObj = m.reasoningEfforts && typeof m.reasoningEfforts === 'object' ? m.reasoningEfforts : null;
            const effortKeys = rawEffortsObj ? Object.keys(rawEffortsObj) : [];
            const hasEfforts = effortKeys.length > 0;
            const orderedEfforts = hasEfforts
              ? ['off', ...effortKeys.filter((k) => k !== 'off')]
              : [];
            const ctxK = Number(m.contextWindow) ? `${Math.round(Number(m.contextWindow) / 1024)}K` : '';
            const displayLabel = [
              m.name && m.name !== m.id ? `${m.name} (${m.id})` : m.id,
              ctxK ? `上下文 ${ctxK}` : '',
              hasEfforts ? '支持思考切换' : '原生极速',
            ]
              .filter(Boolean)
              .join(' · ');

            return {
              id: String(m.id),
              label: displayLabel,
              name: String(m.name || m.id),
              contextWindow: Number(m.contextWindow) || null,
              maxTokens: Number(m.maxTokens) || null,
              input: Array.isArray(m.input) ? m.input.map(String) : ['text'],
              supportsThinking: hasEfforts,
              reasoningEfforts: orderedEfforts,
              effortMap: rawEffortsObj,
            };
          });

        if (models.length > 0) {
          discoveredProviders.push({
            id: provId,
            label: String(prov.displayName || provId),
            badge: 'DSH 配置导入',
            baseUrl: String(prov.baseURL || prov.baseUrl || '').trim().replace(/\/+$/, ''),
            apiKeyEnv: String(prov.apiKeyEnv || ''),
            thinkingFormat,
            defaultModel: models[0].id,
            fastModel: (models.find((x) => !x.supportsThinking) || models[0]).id,
            models,
            supportsThinkingParam: thinkingFormat === 'deepseek' || models.some((x) => x.supportsThinking),
            supportsOfficialBalance: /api\.deepseek\.com/i.test(String(prov.baseURL || '')),
            importedFromYaml: true,
          });
        }
      }
    }
  }

  return {
    agentDefault,
    suppressedProviders: Array.from(suppressedProviders),
    providers: discoveredProviders,
  };
}

export function importCordisPatchYamlToConfig(rawYaml) {
  const parsed = parseCordisPatchYamlProviders(rawYaml);
  if (parsed.providers.length === 0) {
    throw new Error('未在粘贴的 YAML 中解析到任何有效的 llm-pi-ai 模型供应商配置。');
  }

  const current = loadLlmConfig();
  const existingImported = Array.isArray(current.importedProviders) ? current.importedProviders : [];
  const mergedMap = new Map();
  for (const p of existingImported) {
    if (p && p.id && !parsed.suppressedProviders.includes(p.id)) mergedMap.set(p.id, p);
  }
  for (const p of parsed.providers) {
    mergedMap.set(p.id, p);
  }

  let selectedProv = parsed.providers[0];
  if (parsed.agentDefault?.providerId) {
    const defMatch = parsed.providers.find((p) => p.id === parsed.agentDefault.providerId);
    if (defMatch) selectedProv = defMatch;
  }

  let selectedModel = selectedProv.defaultModel;
  if (
    parsed.agentDefault?.modelId &&
    selectedProv.models.some((m) => m.id === parsed.agentDefault.modelId)
  ) {
    selectedModel = parsed.agentDefault.modelId;
  }

  const next = saveLlmConfig({
    providerId: selectedProv.id,
    baseUrl: selectedProv.baseUrl || current.baseUrl,
    model: selectedModel,
    thinkingFormat: selectedProv.thinkingFormat || 'deepseek',
    disableThinking: true,
    reasoningEffort: 'off',
    importedProviders: Array.from(mergedMap.values()),
    suppressedProviders: parsed.suppressedProviders,
  });

  return {
    ok: true,
    importedCount: parsed.providers.length,
    modelCount: parsed.providers.reduce((acc, p) => acc + p.models.length, 0),
    selectedProvider: selectedProv.id,
    selectedModel,
    config: next,
  };
}

/**
 * Unified 1-click config importer supporting:
 * 1) `dsh-trpg-config-v1` JSON (with `llm` + optional `server` URLs + `savedKeysByPreset`)
 * 2) Flat JSON (`{ baseURL / baseUrl, apiKey, model, models? }`)
 * 3) Raw DSH `cordis.patch.yml` / `.yaml`
 */
export function importUnifiedConfigText(rawText, filename = '') {
  const text = String(rawText || '').trim();
  if (!text) {
    throw new Error('配置文件内容为空，请选择有效的 .json 或 .yml 配置文件。');
  }

  let parsedJson = null;
  if (text.startsWith('{') || text.startsWith('[')) {
    try {
      parsedJson = JSON.parse(text);
    } catch {
      parsedJson = null;
    }
  }

  // Case 1: Official `dsh-trpg-config-v1` JSON schema
  if (parsedJson && typeof parsedJson === 'object' && !Array.isArray(parsedJson) && (parsedJson.format === 'dsh-trpg-config-v1' || (parsedJson.llm && typeof parsedJson.llm === 'object'))) {
    const llm = parsedJson.llm && typeof parsedJson.llm === 'object' ? parsedJson.llm : {};
    const current = loadLlmConfig();
    const mergedKeys = {
      ...(current.savedKeysByPreset || {}),
      ...(llm.savedKeysByPreset && typeof llm.savedKeysByPreset === 'object' ? llm.savedKeysByPreset : {}),
    };

    const rawModels = Array.isArray(llm.models) ? llm.models : [];
    const normalizedModels = rawModels
      .map((m) => {
        if (typeof m === 'string') return { id: m.trim(), label: m.trim(), supportsThinking: /1214|reasoner|thinking/i.test(m), reasoningEfforts: [] };
        if (!m || !m.id) return null;
        const id = String(m.id).trim();
        return {
          id,
          label: m.name && m.name !== id ? `${m.name} (${id})` : (m.label || id),
          supportsThinking: Boolean(m.supportsThinking || /1214|reasoner|thinking/i.test(id)),
          reasoningEfforts: Array.isArray(m.reasoningEfforts) ? m.reasoningEfforts : (/1214/i.test(id) ? ['off', 'low', 'high', 'max'] : []),
        };
      })
      .filter(Boolean);

    const baseUrl = String(llm.baseURL || llm.baseUrl || current.baseUrl || 'https://api.deepseek.com/v1').trim().replace(/\/+$/, '');
    const model = String(llm.model || normalizedModels[0]?.id || current.model || 'deepseek-chat').trim();
    const dshProviderId = String(llm.dshProviderId || '').trim();
    const targetProviderId = dshProviderId || String(llm.providerPreset || llm.providerId || 'custom').trim() || 'custom';
    const apiKey = String(
      llm.apiKey ||
      mergedKeys[`dsh:${dshProviderId}`] ||
      mergedKeys[targetProviderId] ||
      '',
    ).trim();

    if (apiKey) {
      mergedKeys[targetProviderId] = apiKey;
      if (dshProviderId) mergedKeys[`dsh:${dshProviderId}`] = apiKey;
    }

    const existingImported = Array.isArray(current.importedProviders) ? current.importedProviders : [];
    const importedMap = new Map(existingImported.map((p) => [p.id, p]));
    if (dshProviderId || normalizedModels.length > 0) {
      const provModels = normalizedModels.length > 0
        ? normalizedModels
        : [{ id: model, label: model, supportsThinking: /1214|reasoner/i.test(model), reasoningEfforts: ['off', 'low', 'high'] }];
      importedMap.set(targetProviderId, {
        id: targetProviderId,
        label: String(llm.providerName || dshProviderId || '导入的自定义网关'),
        badge: '已一键导入',
        baseUrl,
        thinkingFormat: String(llm.thinkingFormat || 'deepseek'),
        defaultModel: model,
        fastModel: provModels.find((m) => !m.supportsThinking)?.id || model,
        models: provModels,
        supportsThinkingParam: (llm.thinkingFormat || 'deepseek') === 'deepseek',
        supportsOfficialBalance: /api\.deepseek\.com/i.test(baseUrl),
        importedFromYaml: Boolean(dshProviderId),
      });
    }

    const disableThinking = llm.thinkingMode !== undefined
      ? String(llm.thinkingMode).toLowerCase() === 'off' || llm.thinkingMode === false
      : (llm.disableThinking !== undefined ? Boolean(llm.disableThinking) : true);

    const next = saveLlmConfig({
      providerId: targetProviderId,
      baseUrl,
      apiKey,
      model,
      thinkingFormat: String(llm.thinkingFormat || 'deepseek'),
      disableThinking,
      reasoningEffort: disableThinking ? 'off' : String(llm.reasoningEffort || 'low'),
      importedProviders: Array.from(importedMap.values()),
      savedKeysByPreset: mergedKeys,
      fetchedModels: normalizedModels,
    });

    const srv = parsedJson.server && typeof parsedJson.server === 'object' ? {
      lanUrl: String(parsedJson.server.lanUrl || '').trim(),
      publicUrl: String(parsedJson.server.publicUrl || '').trim(),
      activeUrl: String(parsedJson.server.activeUrl || parsedJson.server.lanUrl || parsedJson.server.publicUrl || '').trim(),
    } : null;

    return {
      ok: true,
      format: 'dsh-trpg-config-v1',
      filename: filename || 'config.json',
      selectedProvider: targetProviderId,
      selectedModel: model,
      modelCount: normalizedModels.length || 1,
      hasApiKey: Boolean(apiKey),
      config: next,
      server: srv,
    };
  }

  // Case 2: Flat JSON (`{ baseURL / baseUrl, apiKey, model }`)
  if (parsedJson && typeof parsedJson === 'object' && !Array.isArray(parsedJson) && (parsedJson.baseURL || parsedJson.baseUrl || parsedJson.apiKey || parsedJson.model)) {
    return importUnifiedConfigText(
      JSON.stringify({
        format: 'dsh-trpg-config-v1',
        llm: parsedJson,
      }),
      filename,
    );
  }

  // Case 3: Raw DSH `cordis.patch.yml` / `.yaml`
  const yamlRes = importCordisPatchYamlToConfig(text);
  return {
    ...yamlRes,
    format: 'cordis-patch-yaml',
    filename: filename || 'cordis.patch.yml',
    hasApiKey: Boolean(yamlRes.config?.apiKey),
    server: null,
  };
}

export function exportUnifiedConfigObject(serverInfo = {}) {
  const cfg = loadLlmConfig();
  const allProvs = getAllAvailableProviders(cfg);
  const activeProv = allProvs.find((p) => p.id === cfg.providerId) || null;
  const models = (activeProv?.models || cfg.fetchedModels || [{ id: cfg.model, label: cfg.model }]).map((m) => ({
    id: m.id,
    name: m.label || m.id,
  }));
  const isDshImported = Boolean(activeProv?.importedFromYaml);
  return {
    format: 'dsh-trpg-config-v1',
    exportedAt: new Date().toISOString(),
    llm: {
      providerPreset: isDshImported ? 'custom' : cfg.providerId,
      ...(isDshImported ? { dshProviderId: cfg.providerId } : {}),
      providerName: activeProv?.label || cfg.providerId,
      baseURL: cfg.baseUrl,
      apiKey: cfg.apiKey || '',
      model: cfg.model,
      models,
      thinkingMode: cfg.disableThinking ? 'off' : 'on',
      thinkingFormat: cfg.thinkingFormat || 'deepseek',
      savedKeysByPreset: { ...(cfg.savedKeysByPreset || {}) },
    },
    server: {
      lanUrl: String(serverInfo.lanUrl || '').trim(),
      publicUrl: String(serverInfo.publicUrl || '').trim(),
      activeUrl: String(serverInfo.activeUrl || serverInfo.serverUrl || '').trim(),
    },
  };
}

/* -------------------------------------------------------------------------- */
/* 2. Live Gateway `/v1/models` Discovery                                      */
/* -------------------------------------------------------------------------- */

export function buildModelsListUrl(rawBaseUrl) {
  let clean = String(rawBaseUrl || 'https://api.deepseek.com/v1').trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(clean)) {
    clean = `https://${clean}`;
  }
  if (clean.endsWith('/chat/completions')) {
    clean = clean.slice(0, -'/chat/completions'.length);
  }
  if (clean.endsWith('/models')) return clean;
  if (/\/v\d+$/i.test(clean) || clean.endsWith('/compatible-mode/v1')) {
    return `${clean}/models`;
  }
  return `${clean}/v1/models`;
}

export async function fetchGatewayModels(baseUrl, apiKey, options = {}) {
  const url = buildModelsListUrl(baseUrl);
  const headers = { Accept: 'application/json' };
  if (apiKey && String(apiKey).trim()) {
    headers.Authorization = `Bearer ${String(apiKey).trim()}`;
  }

  const resp = await corsFreeRequest({
    url,
    method: 'GET',
    headers,
    timeoutMs: 15000,
    fetchImpl: options.fetchImpl,
  });

  if (!resp.ok) {
    return {
      ok: false,
      status: resp.status,
      error: `拉取模型列表失败 (HTTP ${resp.status || '网络错误'})：${resp.error || resp.body || ''}`,
    };
  }

  try {
    const payload = resp.json();
    const rawList = Array.isArray(payload.data)
      ? payload.data
      : Array.isArray(payload.models)
        ? payload.models
        : [];
    const models = rawList
      .map((item) => {
        const id = typeof item === 'string' ? item : String(item?.id || item?.name || '').trim();
        if (!id) return null;
        return {
          id,
          label: item?.name && item.name !== id ? `${item.name} (${id})` : id,
          contextWindow: Number(item?.context_window || item?.contextWindow) || null,
          maxTokens: Number(item?.max_tokens || item?.maxTokens) || null,
          supportsThinking: Boolean(item?.reasoningEfforts || /1214|thinking/i.test(id)),
          reasoningEfforts: item?.reasoningEfforts ? Object.keys(item.reasoningEfforts) : [],
        };
      })
      .filter(Boolean);

    if (models.length === 0) {
      return { ok: false, error: '网关未返回任何可用模型条目。' };
    }

    const current = loadLlmConfig();
    saveLlmConfig({
      fetchedModels: models,
      model: models.some((m) => m.id === current.model) ? current.model : models[0].id,
    });

    return { ok: true, models };
  } catch (err) {
    return {
      ok: false,
      error: `解析 /models 响应失败：${err && err.message ? err.message : String(err)}`,
    };
  }
}

/* -------------------------------------------------------------------------- */
/* 3. LLM Configuration & `thinking: { type: "disabled" }` Resolution         */
/* -------------------------------------------------------------------------- */

export function getAllAvailableProviders(llmConfig = null) {
  const cfg = llmConfig || loadLlmConfig();
  const imported = Array.isArray(cfg.importedProviders) ? cfg.importedProviders : [];
  const importedIds = new Set(imported.map((p) => p.id));

  // Keep standard presets (including DeepSeek Official) always available in the bottom section
  const presets = PROVIDER_PRESETS.filter((p) => !importedIds.has(p.id));
  return [...imported, ...presets];
}

export function getDefaultLlmConfig() {
  return {
    providerId: 'deepseek',
    baseUrl: 'https://api.deepseek.com/v1',
    apiKey: '',
    savedKeysByPreset: {},
    model: 'deepseek-chat',
    thinkingFormat: 'deepseek',
    // Default ON: ⚡ 关闭深度思考（极速跑团模式）
    disableThinking: true,
    reasoningEffort: 'off',
    temperature: 0.85,
    maxToolRounds: 8,
    importedProviders: [],
    suppressedProviders: [],
    fetchedModels: [],
  };
}

export function loadLlmConfig() {
  const saved = storageGetJson(LLM_CONFIG_STORAGE_KEY, null);
  const base = getDefaultLlmConfig();
  if (!saved || typeof saved !== 'object') return base;
  const disableThinking = saved.disableThinking !== undefined ? Boolean(saved.disableThinking) : true;
  const savedKeysByPreset =
    saved.savedKeysByPreset && typeof saved.savedKeysByPreset === 'object' ? { ...saved.savedKeysByPreset } : {};
  const pid = saved.providerId || base.providerId;
  const apiKey = saved.apiKey !== undefined ? String(saved.apiKey) : (savedKeysByPreset[pid] || '');
  return {
    ...base,
    ...saved,
    apiKey,
    savedKeysByPreset,
    disableThinking,
    reasoningEffort: disableThinking ? 'off' : (saved.reasoningEffort || 'low'),
  };
}

export function saveLlmConfig(patch = {}) {
  const current = loadLlmConfig();
  const savedKeysByPreset = {
    ...(current.savedKeysByPreset || {}),
    ...(patch.savedKeysByPreset || {}),
  };
  // Always preserve current provider's key before switching!
  if (current.providerId && current.apiKey) {
    savedKeysByPreset[current.providerId] = current.apiKey;
  }

  const switchingProvider = Boolean(patch.providerId && patch.providerId !== current.providerId);
  const next = {
    ...current,
    ...patch,
    savedKeysByPreset,
  };

  if (switchingProvider && patch.apiKey === undefined) {
    next.apiKey = savedKeysByPreset[patch.providerId] || '';
  }
  if (next.providerId && next.apiKey !== undefined && String(next.apiKey).trim()) {
    savedKeysByPreset[next.providerId] = String(next.apiKey).trim();
  }

  const allProviders = getAllAvailableProviders(next);
  if (patch.providerId && !patch.baseUrl) {
    const preset = allProviders.find((p) => p.id === patch.providerId);
    if (preset) {
      next.baseUrl = preset.baseUrl;
      next.model = patch.model || preset.defaultModel;
      next.thinkingFormat = preset.thinkingFormat || '';
    }
  }
  next.baseUrl = String(next.baseUrl || 'https://api.deepseek.com/v1').trim().replace(/\/+$/, '');
  next.model = String(next.model || 'deepseek-chat').trim();
  next.disableThinking = Boolean(next.disableThinking);
  next.reasoningEffort = next.disableThinking ? 'off' : (next.reasoningEffort && next.reasoningEffort !== 'off' ? next.reasoningEffort : 'low');
  next.savedKeysByPreset = savedKeysByPreset;
  storageSetJson(LLM_CONFIG_STORAGE_KEY, next);
  return next;
}

export function openDeepSeekPlatformConsole() {
  return openExternalUrl(DEEPSEEK_OFFICIAL_KEYS_URL);
}

/**
 * Resolves effective model & wire body parameters applying `cordis.patch.yml`
 * `compat.thinkingFormat: "deepseek"` and `reasoningEfforts: { off: null }`.
 */
export function resolveEffectiveModelAndThinking(llmConfig) {
  const cfg = { ...getDefaultLlmConfig(), ...(llmConfig || {}) };
  const allProviders = getAllAvailableProviders(cfg);
  const preset = allProviders.find((p) => p.id === cfg.providerId) || null;
  let effectiveModel = cfg.model || preset?.defaultModel || 'deepseek-chat';
  const modelMeta = preset?.models?.find((m) => m.id === effectiveModel) || null;
  const isOfficialDeepSeek = /api\.deepseek\.com/i.test(cfg.baseUrl);
  const isDeepSeekThinkingFormat =
    cfg.thinkingFormat === 'deepseek' ||
    preset?.thinkingFormat === 'deepseek' ||
    preset?.supportsThinkingParam ||
    /deepseek/i.test(effectiveModel) ||
    /api\.deepseek\.com|volces\.com|siliconflow\.cn/i.test(cfg.baseUrl);

  let extraBody = {};
  const thinkingOff = cfg.disableThinking || cfg.reasoningEffort === 'off';

  if (thinkingOff) {
    if (isOfficialDeepSeek && effectiveModel === 'deepseek-reasoner') {
      effectiveModel = 'deepseek-chat';
    }
    // When thinking is OFF, send `thinking: { type: "disabled" }` for DeepSeek-compatible endpoints
    // and OMIT `reasoning_effort` (since `off: null` in cordis.patch.yml maps `off` -> null).
    if (isDeepSeekThinkingFormat) {
      extraBody = { thinking: { type: 'disabled' } };
    }
  } else if (modelMeta?.supportsThinking || isDeepSeekThinkingFormat) {
    const effort = cfg.reasoningEffort && cfg.reasoningEffort !== 'off' ? cfg.reasoningEffort : 'low';
    if (isDeepSeekThinkingFormat) {
      extraBody = { thinking: { type: 'enabled' } };
    } else {
      extraBody = { reasoning_effort: effort };
    }
  }

  return {
    effectiveModel,
    extraBody,
    chatCompletionsUrl: buildChatCompletionsUrl(cfg.baseUrl),
  };
}

export function buildChatCompletionsUrl(rawBaseUrl) {
  let clean = String(rawBaseUrl || 'https://api.deepseek.com/v1').trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(clean)) {
    clean = `https://${clean}`;
  }
  if (clean.endsWith('/chat/completions')) return clean;
  if (/\/v\d+$/i.test(clean) || clean.endsWith('/compatible-mode/v1')) {
    return `${clean}/chat/completions`;
  }
  return `${clean}/v1/chat/completions`;
}

/**
 * Live DeepSeek Official Account Balance Checker (`GET https://api.deepseek.com/user/balance`).
 */
export async function queryDeepSeekBalance(apiKey, options = {}) {
  const key = String(apiKey || '').trim();
  if (!key) {
    return { ok: false, error: '请先填写 DeepSeek API Key 后再查询余额。' };
  }
  const balanceUrl = options.balanceUrl || DEEPSEEK_OFFICIAL_BALANCE_URL;
  const resp = await corsFreeRequest({
    url: balanceUrl,
    method: 'GET',
    headers: {
      Authorization: `Bearer ${key}`,
      Accept: 'application/json',
    },
    timeoutMs: 15000,
    fetchImpl: options.fetchImpl,
  });

  if (!resp.ok) {
    return {
      ok: false,
      status: resp.status,
      error: resp.status === 401
        ? 'API Key 无效或已过期（HTTP 401），请前往 DeepSeek 开放平台核对。'
        : `查询失败（HTTP ${resp.status || '网络错误'}）：${resp.error || resp.body || ''}`,
    };
  }

  try {
    const data = resp.json();
    const infos = Array.isArray(data.balance_infos) ? data.balance_infos : [];
    return {
      ok: true,
      isAvailable: Boolean(data.is_available),
      balances: infos.map((b) => ({
        currency: b.currency || 'CNY',
        totalBalance: String(b.total_balance ?? '0.00'),
        grantedBalance: String(b.granted_balance ?? '0.00'),
        toppedUpBalance: String(b.topped_up_balance ?? '0.00'),
      })),
    };
  } catch (err) {
    return {
      ok: false,
      error: `余额响应解析失败：${err && err.message ? err.message : String(err)}`,
    };
  }
}

export function buildStandaloneGmSystemPrompt(state) {
  const directorRules = DirectorMod.compileDirectorSystemPrompt(state);
  const traitsPrompt = typeof TraitsMod.compileTraitsPrompt === 'function' ? TraitsMod.compileTraitsPrompt(state) : '';
  const modulesPrompt = typeof TraitsMod.compileBoardGameModulesPrompt === 'function' ? TraitsMod.compileBoardGameModulesPrompt(state) : '';
  const worldMapPrompt = typeof WorldMapMod.compileWorldMapPrompt === 'function' ? WorldMapMod.compileWorldMapPrompt(state) : '';
  const overview = buildGmStatusText(state, 'overview');
  const fw = state.worldFramework;
  const fwNote = fw && Array.isArray(fw.attributesSchema)
    ? `【当前世界专属属性维度】${fw.attributesSchema.map((a) => `${a.label}(${a.key})`).join('、')}｜状态条：${(fw.vitalsSchema || []).map((v) => v.label).join('、')}`
    : '';

  return [
    '你是《TRPG Desk · 跑团台独立版 v2.3》的内置自主 AI 跑团主持人（GM）。你拥有直接读写跑团台持久存档的工具：`trpg_status`、`trpg_roll`、`trpg_update`。',
    '',
    '【自然叙事优先、双层认知账本、世界地图与多视角平行旁白规范】',
    '1. 严禁每回合强行发起无意义的检定、战斗或放逐投票！日常对话、探索、NPC 支线闲聊与情感互动自然流畅推进，仅在真正存在风险或对抗时才发起检定。',
    '2. 叙事正文与 `scene.context` 采用正式跑团剧场格式：`【GM 场面】` + `【角色名 · 神态/动作】「鲜活台词」`，填写 `partyBeats` 与 3~5 个 `choices`/`choiceContexts`。',
    '3. 严格遵守【底牌档案与视角隔离法则】：未解锁的 `hiddenSecrets[].truth` 严禁剧透；当玩家在对话中向同伴/NPC 打听属性或物品时（无论对方说真话还是撒谎），调用 `trpg_update action="update_perceived"` 将对方自称的信息写入玩家认知账本！',
    '4. 主视角紧扣主角与当前同地/远征小队；当有同伴留守在其他地图地点时，在 `trpg_update action="scene"` 的 `offscreenNarratives` 中提供 1–2 段精炼的「此时另一边……」平行视角旁白；遇到里程碑/升级时可调用 `trpg_update action="trait_draft"` 发放三选一词条觉醒抽卡。',
    '',
    directorRules,
    traitsPrompt,
    modulesPrompt,
    worldMapPrompt,
    fwNote,
    '',
    '【当前存档实时快照】',
    overview,
  ]
    .filter(Boolean)
    .join('\n');
}

async function callChatCompletionOnce({
  url,
  apiKey,
  model,
  messages,
  tools,
  temperature = 0.85,
  extraBody = {},
  onDelta = null,
  signal = null,
  fetchImpl = undefined,
}) {
  const headers = {};
  if (apiKey && String(apiKey).trim()) {
    headers.Authorization = `Bearer ${String(apiKey).trim()}`;
  }

  const requestBody = {
    model,
    messages,
    temperature,
    stream: true,
    ...(tools && tools.length > 0 ? { tools, tool_choice: 'auto' } : {}),
    ...extraBody,
  };

  let content = '';
  let reasoning = '';
  const toolCallsByIndex = new Map();
  let finishReason = null;

  const processParsedChunk = (parsed) => {
    if (!parsed || typeof parsed !== 'object') return;
    if (Array.isArray(parsed.choices) && parsed.choices[0]?.message) {
      const msg = parsed.choices[0].message;
      if (typeof msg.content === 'string') content += msg.content;
      if (typeof msg.reasoning_content === 'string') reasoning += msg.reasoning_content;
      if (Array.isArray(msg.tool_calls)) {
        msg.tool_calls.forEach((tc, idx) => {
          toolCallsByIndex.set(idx, {
            id: tc.id || `call_${idx}`,
            type: 'function',
            function: {
              name: tc.function?.name || '',
              arguments: typeof tc.function?.arguments === 'string'
                ? tc.function.arguments
                : JSON.stringify(tc.function?.arguments || {}),
            },
          });
        });
      }
      finishReason = parsed.choices[0].finish_reason || 'stop';
      if (onDelta) onDelta({ content, reasoning });
      return;
    }

    const choice = Array.isArray(parsed.choices) ? parsed.choices[0] : null;
    if (!choice) return;
    if (choice.finish_reason) finishReason = choice.finish_reason;
    const delta = choice.delta || {};
    let textChanged = false;

    if (typeof delta.content === 'string' && delta.content) {
      content += delta.content;
      textChanged = true;
    }
    if (typeof delta.reasoning_content === 'string' && delta.reasoning_content) {
      reasoning += delta.reasoning_content;
      textChanged = true;
    }
    if (Array.isArray(delta.tool_calls)) {
      for (const tcDelta of delta.tool_calls) {
        const idx = Number.isInteger(tcDelta.index) ? tcDelta.index : 0;
        let acc = toolCallsByIndex.get(idx);
        if (!acc) {
          acc = {
            id: tcDelta.id || `call_${Date.now()}_${idx}`,
            type: 'function',
            function: { name: '', arguments: '' },
          };
          toolCallsByIndex.set(idx, acc);
        }
        if (tcDelta.id) acc.id = tcDelta.id;
        if (tcDelta.function?.name) acc.function.name += tcDelta.function.name;
        if (typeof tcDelta.function?.arguments === 'string') {
          acc.function.arguments += tcDelta.function.arguments;
        }
      }
    }
    if (textChanged && onDelta) {
      onDelta({ content, reasoning });
    }
  };

  const rawUnparsedLines = [];

  try {
    await corsFreeStreamLines({
      url,
      method: 'POST',
      headers,
      body: requestBody,
      signal,
      fetchImpl,
      onLine(line) {
        const trimmed = line.trim();
        if (!trimmed) return;
        if (trimmed.startsWith('data:')) {
          const payload = trimmed.slice(5).trim();
          if (payload === '[DONE]') return;
          try {
            processParsedChunk(JSON.parse(payload));
          } catch {
            // ignore partial malformed comment
          }
        } else {
          rawUnparsedLines.push(trimmed);
        }
      },
    });
  } catch (err) {
    if (
      err &&
      err.status === 400 &&
      extraBody &&
      Object.keys(extraBody).length > 0 &&
      /thinking|reasoning_effort|unknown|unrecognized|extra/i.test(String(err.message || err.rawBody || ''))
    ) {
      return callChatCompletionOnce({
        url,
        apiKey,
        model,
        messages,
        tools,
        temperature,
        extraBody: {},
        onDelta,
        signal,
        fetchImpl,
      });
    }
    throw err;
  }

  if (rawUnparsedLines.length > 0 && !content && toolCallsByIndex.size === 0) {
    try {
      processParsedChunk(JSON.parse(rawUnparsedLines.join('\n')));
    } catch {
      // ignore
    }
  }

  const toolCalls = Array.from(toolCallsByIndex.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([, tc]) => tc)
    .filter((tc) => tc.function.name);

  return {
    content,
    reasoning,
    toolCalls,
    finishReason,
  };
}

function safeParseToolArgs(rawArgs) {
  if (!rawArgs) return {};
  if (typeof rawArgs === 'object') return rawArgs;
  const trimmed = String(rawArgs).trim();
  if (!trimmed) return {};
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1));
      } catch {
        return {};
      }
    }
    return {};
  }
}

export async function runAutonomousGmTurn({
  state,
  userPrompt,
  chatHistory = [],
  llmConfig = null,
  onStreamDelta = null,
  onToolExecuted = null,
  onStateMutated = null,
  signal = null,
  fetchImpl = undefined,
}) {
  const cfg = llmConfig || loadLlmConfig();
  const isLocalEndpoint = /^https?:\/\/(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|198\.51\.100\.)/i.test(
    cfg.baseUrl || '',
  );
  if (!String(cfg.apiKey || '').trim() && !isLocalEndpoint) {
    throw new Error('尚未配置大模型 API Key！请点击顶部「⚙ 模型与账号」填写 DeepSeek 或兼容接口密钥。');
  }

  const { effectiveModel, extraBody, chatCompletionsUrl } = resolveEffectiveModelAndThinking(cfg);
  const maxRounds = clampRound(cfg.maxToolRounds || 8);

  const recentConversation = (chatHistory || [])
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .slice(-10)
    .map((m) => ({ role: m.role, content: m.content }));

  const messages = [
    { role: 'system', content: buildStandaloneGmSystemPrompt(state) },
    ...recentConversation,
    { role: 'user', content: String(userPrompt || '').trim() },
  ];

  const toolExecutions = [];
  let finalAssistantText = '';
  let pausedForManualRoll = false;
  let sceneUpdatedInTurn = false;

  for (let round = 1; round <= maxRounds; round += 1) {
    const step = await callChatCompletionOnce({
      url: chatCompletionsUrl,
      apiKey: cfg.apiKey,
      model: effectiveModel,
      messages,
      tools: TRPG_GM_TOOLS,
      temperature: Number.isFinite(Number(cfg.temperature)) ? Number(cfg.temperature) : 0.85,
      extraBody,
      signal,
      fetchImpl,
      onDelta: (delta) => {
        if (onStreamDelta) {
          onStreamDelta({
            round,
            content: delta.content,
            reasoning: delta.reasoning,
            model: effectiveModel,
          });
        }
      },
    });

    if (step.content && step.content.trim()) {
      finalAssistantText = step.content.trim();
    }

    if (!step.toolCalls || step.toolCalls.length === 0) {
      break;
    }

    messages.push({
      role: 'assistant',
      content: step.content || '',
      tool_calls: step.toolCalls,
    });

    for (const tc of step.toolCalls) {
      const fnName = tc.function.name;
      const fnArgs = safeParseToolArgs(tc.function.arguments);
      let toolResultText = '';

      try {
        const execRes = executeStandaloneGmTool(state, fnName, fnArgs);
        toolResultText = execRes.outputText;
        if (fnName === 'trpg_update' && fnArgs.action === 'scene') {
          sceneUpdatedInTurn = true;
        }
        if (execRes.pausedForManualRoll) {
          pausedForManualRoll = true;
        }
        if (execRes.mutated && onStateMutated) {
          await onStateMutated(state, { toolName: fnName, args: fnArgs });
        }
      } catch (toolErr) {
        toolResultText = `工具执行错误：${toolErr && toolErr.message ? toolErr.message : String(toolErr)}`;
      }

      const record = {
        round,
        id: tc.id,
        name: fnName,
        args: fnArgs,
        result: toolResultText,
      };
      toolExecutions.push(record);
      if (onToolExecuted) {
        onToolExecuted(record, state);
      }

      messages.push({
        role: 'tool',
        tool_call_id: tc.id,
        content: toolResultText,
      });
    }

    messages[0] = { role: 'system', content: buildStandaloneGmSystemPrompt(state) };

    if (pausedForManualRoll && finalAssistantText) {
      break;
    }
  }

  if (!finalAssistantText) {
    if (pausedForManualRoll && state.pendingRoll) {
      finalAssistantText = `【GM 场面】局势来到关键节点！请前往面板总览完成 **「${state.pendingRoll.label}」（DC ${state.pendingRoll.dc}）** 的亲手掷骰，掷出点数后剧情将立即揭晓！`;
    } else if (sceneUpdatedInTurn && state.scene?.context) {
      finalAssistantText = state.scene.context;
    } else {
      finalAssistantText = '【GM 场面】跑团台状态已同步更新，请在面板查看最新局势与行动选项。';
    }
  }

  return {
    ok: true,
    model: effectiveModel,
    thinkingDisabled: Boolean(cfg.disableThinking),
    assistantText: finalAssistantText,
    toolExecutions,
    pausedForManualRoll,
    sceneUpdatedInTurn,
    state,
  };
}

function clampRound(val) {
  const n = Math.trunc(Number(val) || 8);
  return Math.max(2, Math.min(12, n));
}
