/**
 * Zero-Dependency Server-Side LLM Config Store, Native DSH `cordis.patch.yml` Auto-Discovery,
 * Gateway `/v1/models` Fetcher, Balance Checker & Streaming OpenAI/DeepSeek Client (v2.1.0).
 *
 * - Automatically discovers `~/.dsh/profiles/*\/cordis.patch.yml` (`agent-default-model`, `llm-pi-ai` providers/models,
 *   `compat.thinkingFormat: "deepseek"`, `reasoningEfforts: { low, high, max, off: null }`, and `models: []` suppression)
 *   plus resolves `apiKeyEnv` in RAM from `process.env` or `~/.dsh/.credentials.yaml` `refs`.
 * - Masks API keys as `xxxx****xxxx` / `sk-****xxxx` in all public responses (zero secret leakage).
 * - Defaults `thinkingMode` to `"off"` (`reasoningEffort: "off"` -> `thinking: { type: "disabled" }`, omitting `reasoning_effort`).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomInt } from 'node:crypto';

export const PROVIDER_PRESETS = [
  {
    id: 'deepseek',
    label: 'DeepSeek 官方开放平台 (api.deepseek.com)',
    baseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
    thinkingFormat: 'deepseek',
    requiresApiKey: true,
    supportsBalance: true,
    portalUrl: 'https://platform.deepseek.com/api_keys',
    models: [
      {
        id: 'deepseek-chat',
        name: 'DeepSeek 官方最新对话模型 (deepseek-chat)',
        label: 'DeepSeek 官方最新对话模型 (deepseek-chat) · 极速关闭思考 [推荐默认]',
        contextWindow: 128000,
        maxTokens: 8192,
        input: ['text'],
        supportsThinking: false,
        efforts: ['off'],
      },
      {
        id: 'deepseek-reasoner',
        name: 'DeepSeek 官方深度思考模型 (deepseek-reasoner)',
        label: 'DeepSeek 官方深度思考模型 (deepseek-reasoner)',
        contextWindow: 128000,
        maxTokens: 32768,
        input: ['text'],
        supportsThinking: true,
        reasoningEfforts: { low: 'low', high: 'high', max: 'max', off: null },
        efforts: ['off', 'low', 'high', 'max'],
      },
    ],
  },
  {
    id: 'moonshot',
    label: 'Moonshot Kimi 开放平台',
    baseUrl: 'https://api.moonshot.cn/v1',
    defaultModel: 'kimi-k2.7-code',
    thinkingFormat: 'openai',
    requiresApiKey: true,
    supportsBalance: false,
    models: [
      {
        id: 'kimi-k2.7-code',
        name: 'Kimi-K2.7-Code',
        label: 'Kimi-K2.7-Code（256K 极速逻辑与工具调用）',
        contextWindow: 256000,
        maxTokens: 16000,
        input: ['text', 'image'],
        supportsThinking: false,
        efforts: ['off'],
      },
    ],
  },
  {
    id: 'dashscope',
    label: '阿里云百炼 DashScope',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    defaultModel: 'qwen3.8-27b',
    thinkingFormat: 'deepseek',
    requiresApiKey: true,
    supportsBalance: false,
    models: [
      {
        id: 'qwen3.8-27b',
        name: 'Qwen3.8-27b',
        label: 'Qwen3.8-27b（128K 极速叙事）',
        contextWindow: 128000,
        input: ['text'],
        supportsThinking: false,
        efforts: ['off'],
      },
      {
        id: 'deepseek-v4.1-flash',
        name: 'DeepSeek-V4.1-Flash',
        label: 'DeepSeek-V4.1-Flash（百炼节点）',
        contextWindow: 1000000,
        supportsThinking: false,
        efforts: ['off'],
      },
    ],
  },
  {
    id: 'siliconflow',
    label: '硅基流动 SiliconFlow',
    baseUrl: 'https://api.siliconflow.cn/v1',
    defaultModel: 'deepseek-v4.1-flash',
    thinkingFormat: 'deepseek',
    requiresApiKey: true,
    supportsBalance: false,
    portalUrl: 'https://cloud.siliconflow.cn/',
    models: [
      { id: 'deepseek-v4.1-flash', name: 'DeepSeek-V4.1-Flash', label: 'DeepSeek-V4.1-Flash（极速对话）', contextWindow: 1000000, supportsThinking: false, efforts: ['off'] },
      { id: 'deepseek-v4.1-flash-1214', name: 'DeepSeek-V4.1-Flash-1214', label: 'DeepSeek-V4.1-Flash-1214（可调思考）', contextWindow: 1000000, supportsThinking: true, reasoningEfforts: { low: 'low', high: 'high', max: 'max', off: null }, efforts: ['off', 'low', 'high', 'max'] },
      { id: 'qwen3.8-27b', name: 'Qwen3.8-27b', label: 'Qwen3.8-27b', contextWindow: 128000, supportsThinking: false, efforts: ['off'] },
      { id: 'glm-5.3-flash', name: 'GLM-5.3-Flash', label: 'GLM-5.3-Flash', contextWindow: 128000, supportsThinking: false, efforts: ['off'] },
    ],
  },
  {
    id: 'volcengine',
    label: '火山方舟 Volcengine',
    baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
    defaultModel: 'deepseek-v4.1-flash',
    thinkingFormat: 'deepseek',
    requiresApiKey: true,
    supportsBalance: false,
    models: [
      { id: 'deepseek-v4.1-flash', name: 'DeepSeek-V4.1-Flash', label: 'DeepSeek-V4.1-Flash（火山节点）', contextWindow: 1000000, supportsThinking: false, efforts: ['off'] },
      { id: 'deepseek-v4.1-flash-1214', name: 'DeepSeek-V4.1-Flash-1214', label: 'DeepSeek-V4.1-Flash-1214', contextWindow: 1000000, supportsThinking: true, reasoningEfforts: { low: 'low', high: 'high', max: 'max', off: null }, efforts: ['off', 'low', 'high', 'max'] },
      { id: 'kimi-k2.7-code', name: 'Kimi-K2.7-Code', label: 'Kimi-K2.7-Code', contextWindow: 256000, supportsThinking: false, efforts: ['off'] },
    ],
  },
  {
    id: 'openrouter',
    label: 'OpenRouter 多模型聚合',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'deepseek/deepseek-v4.1-flash',
    thinkingFormat: 'openai',
    requiresApiKey: true,
    supportsBalance: false,
    models: [
      { id: 'deepseek/deepseek-v4.1-flash', name: 'DeepSeek-V4.1-Flash', label: 'DeepSeek-V4.1-Flash', contextWindow: 1000000, supportsThinking: false, efforts: ['off'] },
      { id: 'moonshotai/kimi-k2.7-code', name: 'Kimi-K2.7-Code', label: 'Kimi-K2.7-Code', contextWindow: 256000, supportsThinking: false, efforts: ['off'] },
      { id: 'z-ai/glm-5.3-flash', name: 'GLM-5.3-Flash', label: 'GLM-5.3-Flash', contextWindow: 128000, supportsThinking: false, efforts: ['off'] },
    ],
  },
  {
    id: 'ollama',
    label: '本地 / 局域网 Ollama · LM Studio',
    baseUrl: 'http://127.0.0.1:11434/v1',
    defaultModel: 'qwen3.8:27b',
    thinkingFormat: 'openai',
    requiresApiKey: false,
    supportsBalance: false,
    models: [
      { id: 'qwen3.8:27b', name: 'Qwen3.8 27B (Local)', label: 'Qwen3.8 27B (Local)', contextWindow: 128000, supportsThinking: false, efforts: ['off'] },
      { id: 'glm-5.3-flash:latest', name: 'GLM-5.3-Flash (Local)', label: 'GLM-5.3-Flash (Local)', contextWindow: 128000, supportsThinking: false, efforts: ['off'] },
    ],
  },
  {
    id: 'custom',
    label: '自定义 OpenAI 兼容网关',
    baseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-v4.1-flash',
    thinkingFormat: 'deepseek',
    requiresApiKey: true,
    supportsBalance: false,
    models: [],
  },
];

export function maskApiKey(rawKey) {
  const key = typeof rawKey === 'string' ? rawKey.trim() : '';
  if (!key) return '';
  if (key.length <= 7) return 'sk-****';
  const tail = key.slice(-4);
  if (key.startsWith('sk-')) return `sk-****${tail}`;
  return `${key.slice(0, 4)}****${tail}`;
}

export function normalizeBaseUrl(rawUrl) {
  const trimmed = typeof rawUrl === 'string' ? rawUrl.trim() : '';
  if (!trimmed) return 'https://api.deepseek.com/v1';
  let url = trimmed.replace(/\/+$/, '');
  url = url.replace(/\/chat\/completions$/i, '');
  if (!/^https?:\/\//i.test(url)) {
    url = `https://${url}`;
  }
  return url;
}

function safeWriteJson(filePath, obj) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.${randomInt(1000, 9999)}.tmp`;
  const content = `${JSON.stringify(obj, null, 2)}\n`;
  fs.writeFileSync(tmp, content, 'utf8');
  try {
    fs.renameSync(tmp, filePath);
  } catch {
    fs.copyFileSync(tmp, filePath);
    try { fs.unlinkSync(tmp); } catch { /* ignore */ }
  }
}

/* -------------------------------------------------------------------------- */
/* Indentation-Aware YAML Subset Parser for `cordis.patch.yml` & Credentials  */
/* -------------------------------------------------------------------------- */

function stripInlineComment(rawLine) {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < rawLine.length; i += 1) {
    const ch = rawLine[i];
    if (ch === "'" && !inDouble) inSingle = !inSingle;
    else if (ch === '"' && !inSingle && rawLine[i - 1] !== '\\') inDouble = !inDouble;
    else if (ch === '#' && !inSingle && !inDouble) {
      if (i === 0 || /\s/.test(rawLine[i - 1])) {
        return rawLine.slice(0, i);
      }
    }
  }
  return rawLine;
}

function parseYamlScalar(rawVal) {
  const s = String(rawVal ?? '').trim();
  if (!s || s === 'null' || s === '~') return null;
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
    return inner.split(',').map((item) => parseYamlScalar(item));
  }
  if (s.startsWith('{') && s.endsWith('}')) {
    const inner = s.slice(1, -1).trim();
    const out = {};
    if (!inner) return out;
    for (const pair of inner.split(',')) {
      const colonIdx = pair.indexOf(':');
      if (colonIdx > 0) {
        const k = parseYamlScalar(pair.slice(0, colonIdx));
        const v = parseYamlScalar(pair.slice(colonIdx + 1));
        if (k !== null && k !== '') out[String(k)] = v;
      }
    }
    return out;
  }
  if (/^-?\d+(?:\.\d+)?$/.test(s)) {
    const n = Number(s);
    if (Number.isFinite(n)) return n;
  }
  return s;
}

function splitKeyVal(text) {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === "'" && !inDouble) inSingle = !inSingle;
    else if (ch === '"' && !inSingle && text[i - 1] !== '\\') inDouble = !inDouble;
    else if (ch === ':' && !inSingle && !inDouble) {
      if (i === text.length - 1 || /\s/.test(text[i + 1])) {
        const rawKey = text.slice(0, i).trim();
        const key = ((rawKey.startsWith('"') && rawKey.endsWith('"')) || (rawKey.startsWith("'") && rawKey.endsWith("'")))
          ? rawKey.slice(1, -1)
          : rawKey;
        const val = text.slice(i + 1).trim();
        return { key, val };
      }
    }
  }
  return null;
}

/**
 * Parse a YAML document (supporting optional outer `[ ... ]` wrapper, block sequences,
 * block mappings, inline flow arrays/objects, and arbitrary indentation levels).
 */
export function parseSimpleYaml(yamlText) {
  if (typeof yamlText !== 'string' || !yamlText.trim()) return null;

  // Clean outer `[ ... ]` wrapper when cordis.patch.yml wraps top-level patch list in brackets
  let cleanedText = yamlText.replace(/^\uFEFF/, '');
  const trimmedWhole = cleanedText.trim();
  if (trimmedWhole.startsWith('[') && trimmedWhole.endsWith(']')) {
    const firstBracket = cleanedText.indexOf('[');
    const lastBracket = cleanedText.lastIndexOf(']');
    if (firstBracket >= 0 && lastBracket > firstBracket) {
      cleanedText = `${cleanedText.slice(0, firstBracket)} ${cleanedText.slice(firstBracket + 1, lastBracket)} `;
    }
  }

  const lines = [];
  for (const rawLine of cleanedText.split(/\r?\n/)) {
    const noComment = stripInlineComment(rawLine);
    const trimmed = noComment.trim();
    if (!trimmed || trimmed === '---' || trimmed === '...') continue;
    // Also tolerate stray standalone `[` or `]` lines
    if (trimmed === '[' || trimmed === ']') continue;
    const indent = noComment.match(/^\s*/)[0].length;
    lines.push({ indent, text: trimmed });
  }

  if (lines.length === 0) return null;

  let idx = 0;

  function parseNode(minIndent) {
    if (idx >= lines.length || lines[idx].indent < minIndent) return null;
    const baseIndent = lines[idx].indent;
    if (lines[idx].text.startsWith('- ') || lines[idx].text === '-') {
      return parseSeq(baseIndent);
    }
    return parseMap(baseIndent);
  }

  function parseSeq(seqIndent) {
    const arr = [];
    while (idx < lines.length) {
      const cur = lines[idx];
      if (cur.indent < seqIndent) break;
      if (cur.indent > seqIndent) break;
      if (!cur.text.startsWith('- ') && cur.text !== '-') break;

      const rest = cur.text === '-' ? '' : cur.text.slice(2).trim();
      idx += 1;

      if (!rest) {
        const child = (idx < lines.length && lines[idx].indent > seqIndent)
          ? parseNode(seqIndent + 1)
          : null;
        arr.push(child);
        continue;
      }

      const kv = splitKeyVal(rest);
      if (kv) {
        const obj = {};
        const itemPropIndent = cur.indent + 2;
        if (kv.val === '') {
          obj[kv.key] = (idx < lines.length && lines[idx].indent > seqIndent)
            ? parseNode(seqIndent + 1)
            : null;
        } else {
          obj[kv.key] = parseYamlScalar(kv.val);
        }
        // Read any sibling properties belonging to this sequence object
        if (idx < lines.length && lines[idx].indent >= itemPropIndent && !lines[idx].text.startsWith('- ')) {
          const sibIndent = lines[idx].indent;
          const extra = parseMap(sibIndent);
          if (extra && typeof extra === 'object') {
            Object.assign(obj, extra);
          }
        } else if (idx < lines.length && lines[idx].indent > seqIndent) {
          const sibIndent = lines[idx].indent;
          if (!lines[idx].text.startsWith('- ')) {
            const extra = parseMap(sibIndent);
            if (extra && typeof extra === 'object') Object.assign(obj, extra);
          }
        }
        arr.push(obj);
      } else {
        arr.push(parseYamlScalar(rest));
      }
    }
    return arr;
  }

  function parseMap(mapIndent) {
    const obj = {};
    while (idx < lines.length) {
      const cur = lines[idx];
      if (cur.indent < mapIndent) break;
      if (cur.indent > mapIndent) {
        // Unexpected deeper indent line; advance safely to avoid infinite loop
        idx += 1;
        continue;
      }
      if (cur.text.startsWith('- ') || cur.text === '-') break;

      const kv = splitKeyVal(cur.text);
      idx += 1;
      if (!kv) continue;

      if (kv.val === '') {
        if (idx < lines.length && lines[idx].indent > mapIndent) {
          obj[kv.key] = parseNode(mapIndent + 1);
        } else {
          obj[kv.key] = null;
        }
      } else {
        obj[kv.key] = parseYamlScalar(kv.val);
      }
    }
    return obj;
  }

  return parseNode(0);
}

/**
 * Parse a DSH `cordis.patch.yml` document into structured providers, models,
 * `agent-default-model`, and `suppressedProviders` (`models: []` / `disabled: true`).
 */
export function parseCordisPatchYaml(yamlText, profileName = 'desktop') {
  const parsed = parseSimpleYaml(yamlText);
  const entries = Array.isArray(parsed)
    ? parsed
    : (parsed && typeof parsed === 'object' && Array.isArray(parsed.plugins) ? parsed.plugins : []);

  let agentDefault = null;
  const providers = [];
  const suppressedSet = new Set();

  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') continue;
    const id = typeof entry.id === 'string' ? entry.id.trim() : '';
    const name = typeof entry.name === 'string' ? entry.name.trim() : '';
    const cfg = entry.config && typeof entry.config === 'object' ? entry.config : {};

    // 1. Default model entry (`agent-default-model`)
    if (id === 'agent-default-model' || name.includes('dsh-agent-default-model')) {
      if (typeof cfg.provider === 'string' && typeof cfg.model === 'string') {
        agentDefault = {
          provider: cfg.provider.trim(),
          model: cfg.model.trim(),
          reasoningEffort: typeof cfg.reasoningEffort === 'string' ? cfg.reasoningEffort.trim() : null,
        };
      } else if (typeof cfg.model === 'string' && cfg.model.includes('/')) {
        const slash = cfg.model.indexOf('/');
        agentDefault = {
          provider: cfg.model.slice(0, slash).trim(),
          model: cfg.model.slice(slash + 1).trim(),
          reasoningEffort: typeof cfg.reasoningEffort === 'string' ? cfg.reasoningEffort.trim() : null,
        };
      }
      continue;
    }

    // 2. Built-in provider explicitly disabled or `models: []` (e.g. `- id: llm-deepseek`)
    if (id.startsWith('llm-') && id !== 'llm-pi-ai') {
      const modelsEmpty = Array.isArray(cfg.models) && cfg.models.length === 0;
      if (entry.disabled === true || modelsEmpty) {
        suppressedSet.add(id);
        if (id === 'llm-deepseek' || name.includes('deepseek')) {
          suppressedSet.add('deepseek');
        }
      }
      continue;
    }

    // 3. `llm-pi-ai` configured providers
    if (id === 'llm-pi-ai' || name.includes('dsh-llm-pi-ai')) {
      const rawProviders = cfg.providers && typeof cfg.providers === 'object' ? cfg.providers : {};
      for (const [provId, provCfg] of Object.entries(rawProviders)) {
        if (!provCfg || typeof provCfg !== 'object') continue;
        const rawModels = Array.isArray(provCfg.models) ? provCfg.models : [];
        if (rawModels.length === 0 || provCfg.disabled === true) {
          suppressedSet.add(provId);
          continue;
        }

        const thinkingFormat =
          (provCfg.compat && typeof provCfg.compat === 'object' && typeof provCfg.compat.thinkingFormat === 'string')
            ? provCfg.compat.thinkingFormat.trim()
            : 'openai';

        const models = rawModels
          .filter((m) => m && typeof m === 'object' && typeof m.id === 'string' && m.id.trim())
          .map((m) => {
            const mId = m.id.trim();
            const mName = typeof m.name === 'string' && m.name.trim() ? m.name.trim() : mId;
            const hasEffortsObj = Boolean(
              m.reasoningEfforts && typeof m.reasoningEfforts === 'object' && !Array.isArray(m.reasoningEfforts),
            );
            const efforts = hasEffortsObj
              ? ['off', ...Object.keys(m.reasoningEfforts).filter((k) => k !== 'off')]
              : ['off'];
            const ctxWin = Number.isFinite(Number(m.contextWindow)) ? Number(m.contextWindow) : null;
            const maxTok = Number.isFinite(Number(m.maxTokens)) ? Number(m.maxTokens) : null;
            const inputs = Array.isArray(m.input) ? m.input.map(String) : ['text'];

            const badgeParts = [];
            if (ctxWin) badgeParts.push(`${Math.round(ctxWin / 1000)}K ctx`);
            if (maxTok) badgeParts.push(`${Math.round(maxTok / 1000)}K out`);
            if (inputs.includes('image')) badgeParts.push('多模态');
            badgeParts.push(hasEffortsObj ? '可调思考(off/low/high/max)' : '原生极速无思考');

            return {
              id: mId,
              name: mName,
              label: `${mName}（${badgeParts.join(' · ')}）`,
              contextWindow: ctxWin,
              maxTokens: maxTok,
              input: inputs,
              supportsThinking: hasEffortsObj,
              isReasoningOnly: false,
              reasoningEfforts: hasEffortsObj ? m.reasoningEfforts : null,
              efforts,
            };
          });

        if (models.length === 0) {
          suppressedSet.add(provId);
          continue;
        }

        providers.push({
          id: provId,
          label: typeof provCfg.displayName === 'string' && provCfg.displayName.trim()
            ? provCfg.displayName.trim()
            : provId,
          profileName,
          api: typeof provCfg.api === 'string' ? provCfg.api : 'openai-completions',
          baseUrl: typeof provCfg.baseURL === 'string' ? normalizeBaseUrl(provCfg.baseURL) : '',
          apiKeyEnv: typeof provCfg.apiKeyEnv === 'string' ? provCfg.apiKeyEnv.trim() : '',
          thinkingFormat,
          models,
        });
      }
    }
  }

  return {
    agentDefault,
    providers,
    suppressedProviders: Array.from(suppressedSet),
  };
}

/**
 * Parse `~/.dsh/.credentials.yaml` `refs` map strictly in RAM.
 */
export function parseCredentialsRefs(yamlText) {
  const parsed = parseSimpleYaml(yamlText);
  if (!parsed || typeof parsed !== 'object' || !parsed.refs || typeof parsed.refs !== 'object') {
    return {};
  }
  const refs = {};
  for (const [k, v] of Object.entries(parsed.refs)) {
    if (typeof v === 'string' && v.trim()) {
      refs[k.trim()] = v.trim();
    }
  }
  return refs;
}

export function resolveApiKeyFromEnvOrRefs(apiKeyEnv, refsMap = {}) {
  const raw = typeof apiKeyEnv === 'string' ? apiKeyEnv.trim() : '';
  if (!raw) return '';
  const stripped = raw.replace(/^(?:\$?refs[:.])/, '');
  if (process.env[raw] && process.env[raw].trim()) return process.env[raw].trim();
  if (process.env[stripped] && process.env[stripped].trim()) return process.env[stripped].trim();
  if (refsMap[raw]) return refsMap[raw];
  if (refsMap[stripped]) return refsMap[stripped];
  return '';
}

/**
 * Discover all configured `cordis.patch.yml` providers & in-memory `refs` keys from `~/.dsh`.
 */
export function discoverLocalDshModels(options = {}) {
  if (options.disableDshDiscovery === true) {
    return { dshHome: '', agentDefault: null, providers: [], suppressedProviders: [], refsMap: {} };
  }
  const dshHome = options.dshHome
    ? path.resolve(options.dshHome)
    : (process.env.DSH_HOME
      ? path.resolve(process.env.DSH_HOME)
      : path.join(os.homedir() || '.', '.dsh'));

  if (!fs.existsSync(dshHome)) {
    return { dshHome, agentDefault: null, providers: [], suppressedProviders: [], refsMap: {} };
  }

  let refsMap = {};
  const credPath = path.join(dshHome, '.credentials.yaml');
  try {
    if (fs.existsSync(credPath)) {
      refsMap = parseCredentialsRefs(fs.readFileSync(credPath, 'utf8'));
    }
  } catch {
    refsMap = {};
  }

  const profilesDir = path.join(dshHome, 'profiles');
  if (!fs.existsSync(profilesDir)) {
    return { dshHome, agentDefault: null, providers: [], suppressedProviders: [], refsMap };
  }

  let profileNames = [];
  try {
    profileNames = fs.readdirSync(profilesDir).filter((name) => {
      try {
        return fs.statSync(path.join(profilesDir, name)).isDirectory();
      } catch {
        return false;
      }
    });
  } catch {
    profileNames = [];
  }

  // Prioritize `desktop` then `web` then alphabetical
  profileNames.sort((a, b) => {
    const rank = (n) => (n === 'desktop' ? 0 : n === 'web' ? 1 : 2);
    return rank(a) - rank(b) || a.localeCompare(b);
  });

  let primaryAgentDefault = null;
  const providerMap = new Map();
  const suppressedSet = new Set();

  for (const prof of profileNames) {
    const patchFile = path.join(profilesDir, prof, 'cordis.patch.yml');
    if (!fs.existsSync(patchFile)) continue;
    try {
      const parsed = parseCordisPatchYaml(fs.readFileSync(patchFile, 'utf8'), prof);
      if (!primaryAgentDefault && parsed.agentDefault) {
        primaryAgentDefault = parsed.agentDefault;
      }
      for (const s of parsed.suppressedProviders) suppressedSet.add(s);
      for (const p of parsed.providers) {
        if (!providerMap.has(p.id)) {
          const resolvedKey = resolveApiKeyFromEnvOrRefs(p.apiKeyEnv, refsMap);
          providerMap.set(p.id, {
            ...p,
            _resolvedKey: resolvedKey,
          });
        }
      }
    } catch {
      // Skip unreadable profile patch
    }
  }

  return {
    dshHome,
    agentDefault: primaryAgentDefault,
    providers: Array.from(providerMap.values()),
    suppressedProviders: Array.from(suppressedSet),
    refsMap,
  };
}

export class LlmConfigStore {
  constructor(dataDir, options = {}) {
    this.dataDir = path.resolve(dataDir || './data');
    this.filePath = path.join(this.dataDir, 'server-llm.json');
    this.importedYamlPath = path.join(this.dataDir, 'imported-cordis.json');
    this.dshOptions = options;
    this.importedBundle = this._loadImportedBundle();
    this.config = this._load();
  }

  _defaultConfig() {
    return {
      providerPreset: 'deepseek',
      dshProviderId: '',
      baseUrl: 'https://api.deepseek.com/v1',
      apiKey: '',
      savedKeysByPreset: {},
      model: 'deepseek-chat',
      thinkingMode: 'off',
      reasoningEffort: 'off',
      thinkingFormat: 'deepseek',
      temperature: 0.85,
      maxTokens: 4096,
      manualOverride: false,
      updatedAt: new Date().toISOString(),
    };
  }

  _loadImportedBundle() {
    try {
      if (fs.existsSync(this.importedYamlPath)) {
        const raw = JSON.parse(fs.readFileSync(this.importedYamlPath, 'utf8'));
        if (raw && typeof raw === 'object' && Array.isArray(raw.providers)) {
          return raw;
        }
      }
    } catch { /* ignore */ }
    return null;
  }

  _load() {
    const base = this._defaultConfig();
    try {
      if (fs.existsSync(this.filePath)) {
        const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
        if (parsed && typeof parsed === 'object') {
          return this._normalize(parsed, base, Boolean(parsed.manualOverride !== false));
        }
      }
    } catch {
      // Fallback to default config
    }
    return base;
  }

  getDiscoveredCatalog() {
    const local = discoverLocalDshModels(this.dshOptions);
    const mergedMap = new Map();
    for (const p of local.providers) {
      mergedMap.set(p.id, { ...p, source: `dsh-profile:${p.profileName}` });
    }
    if (this.importedBundle && Array.isArray(this.importedBundle.providers)) {
      for (const ip of this.importedBundle.providers) {
        const resolvedKey = resolveApiKeyFromEnvOrRefs(ip.apiKeyEnv, local.refsMap);
        mergedMap.set(ip.id, {
          ...ip,
          _resolvedKey: resolvedKey,
          source: 'imported-yaml',
        });
      }
    }

    const suppressed = new Set([
      ...(local.suppressedProviders || []),
      ...((this.importedBundle && this.importedBundle.suppressedProviders) || []),
    ]);

    const agentDefault = (this.importedBundle && this.importedBundle.agentDefault)
      || local.agentDefault
      || null;

    return {
      agentDefault,
      providers: Array.from(mergedMap.values()),
      suppressedProviders: Array.from(suppressed),
    };
  }

  getPublicDiscoveredProviders() {
    const cat = this.getDiscoveredCatalog();
    return cat.providers.map((p) => ({
      id: p.id,
      label: p.label,
      profileName: p.profileName || 'custom',
      source: p.source || 'dsh-profile',
      baseUrl: p.baseUrl,
      thinkingFormat: p.thinkingFormat || 'openai',
      apiKeyEnvName: p.apiKeyEnv || '',
      hasResolvedKey: Boolean(p._resolvedKey),
      apiKeyMasked: maskApiKey(p._resolvedKey || ''),
      models: p.models,
    }));
  }

  _normalize(raw, previous, isManual = true) {
    const presetId = typeof raw.providerPreset === 'string' && raw.providerPreset.trim()
      ? raw.providerPreset.trim()
      : (previous.providerPreset || 'deepseek');
    const explicitDsh = typeof raw.dshProviderId === 'string'
      ? raw.dshProviderId.trim()
      : (typeof raw.providerId === 'string' ? raw.providerId.trim() : null);
    let dshProviderId = '';
    if (explicitDsh !== null) {
      dshProviderId = explicitDsh;
    } else if (presetId.startsWith('dsh:')) {
      dshProviderId = presetId.slice(4);
    } else if (presetId === previous.providerPreset) {
      dshProviderId = previous.dshProviderId || '';
    }

    const cat = this.getDiscoveredCatalog();
    const matchedDshProv = dshProviderId
      ? cat.providers.find((p) => p.id === dshProviderId)
      : (presetId !== 'deepseek' ? cat.providers.find((p) => p.id === presetId) : null);
    const matchedPreset = PROVIDER_PRESETS.find((p) => p.id === presetId) || PROVIDER_PRESETS[0];

    const baseUrl = normalizeBaseUrl(
      raw.baseUrl || (matchedDshProv && matchedDshProv.baseUrl) || (presetId !== previous.providerPreset ? matchedPreset.baseUrl : previous.baseUrl) || matchedPreset.baseUrl,
    );
    const model = typeof raw.model === 'string' && raw.model.trim()
      ? raw.model.trim().slice(0, 120)
      : (previous.model || (matchedDshProv?.models?.[0]?.id) || matchedPreset.defaultModel || 'deepseek-chat');

    const rawEffort = typeof raw.reasoningEffort === 'string' ? raw.reasoningEffort.trim().toLowerCase() : '';
    let thinkingMode = raw.thinkingMode === 'on' ? 'on' : (raw.thinkingMode === 'off' ? 'off' : '');
    let reasoningEffort = ['off', 'low', 'high', 'max'].includes(rawEffort) ? rawEffort : '';

    if (reasoningEffort && !thinkingMode) {
      thinkingMode = reasoningEffort === 'off' ? 'off' : 'on';
    } else if (thinkingMode && !reasoningEffort) {
      reasoningEffort = thinkingMode === 'on' ? 'low' : 'off';
    } else if (!thinkingMode && !reasoningEffort) {
      thinkingMode = previous.thinkingMode === 'on' ? 'on' : 'off';
      reasoningEffort = thinkingMode === 'on' ? (previous.reasoningEffort || 'low') : 'off';
    }
    if (thinkingMode === 'off') reasoningEffort = 'off';

    const thinkingFormat = typeof raw.thinkingFormat === 'string' && raw.thinkingFormat.trim()
      ? raw.thinkingFormat.trim()
      : ((matchedDshProv && matchedDshProv.thinkingFormat) || matchedPreset.thinkingFormat || previous.thinkingFormat || 'deepseek');

    const tempNum = Number(raw.temperature);
    const temperature = Number.isFinite(tempNum) ? Math.max(0, Math.min(2, tempNum)) : (previous.temperature ?? 0.85);
    const maxTokNum = Number(raw.maxTokens);
    const maxTokens = Number.isInteger(maxTokNum) && maxTokNum >= 256 && maxTokNum <= 65536
      ? maxTokNum
      : (previous.maxTokens ?? 4096);

    // Per-provider saved API key vault (never wipes DeepSeek Official key when switching to DSH directory!)
    const savedKeysByPreset = {
      ...(previous.savedKeysByPreset && typeof previous.savedKeysByPreset === 'object' ? previous.savedKeysByPreset : {}),
      ...(raw.savedKeysByPreset && typeof raw.savedKeysByPreset === 'object' ? raw.savedKeysByPreset : {}),
    };
    const prevKeySlot = previous.dshProviderId ? `dsh:${previous.dshProviderId}` : (previous.providerPreset || 'deepseek');
    if (previous.apiKey && !savedKeysByPreset[prevKeySlot]) {
      savedKeysByPreset[prevKeySlot] = previous.apiKey;
    }

    const nextKeySlot = (matchedDshProv || dshProviderId)
      ? `dsh:${matchedDshProv ? matchedDshProv.id : dshProviderId}`
      : presetId;

    let apiKey = savedKeysByPreset[nextKeySlot] || (nextKeySlot === prevKeySlot ? (previous.apiKey || '') : '');
    if (raw.clearApiKey === true) {
      apiKey = '';
      delete savedKeysByPreset[nextKeySlot];
    } else if (typeof raw.apiKey === 'string') {
      const candidate = raw.apiKey.trim();
      if (candidate && !candidate.includes('****')) {
        apiKey = candidate;
        savedKeysByPreset[nextKeySlot] = candidate;
      }
    }

    const isBuiltInPreset = PROVIDER_PRESETS.some((p) => p.id === presetId);
    const resolvedPreset = (matchedDshProv || dshProviderId)
      ? (PROVIDER_PRESETS.some((p) => p.id === (matchedDshProv ? matchedDshProv.id : dshProviderId))
        ? (matchedDshProv ? matchedDshProv.id : dshProviderId)
        : 'custom')
      : (isBuiltInPreset ? presetId : 'custom');

    return {
      providerPreset: resolvedPreset,
      dshProviderId: matchedDshProv ? matchedDshProv.id : dshProviderId,
      baseUrl,
      apiKey,
      savedKeysByPreset,
      model,
      thinkingMode,
      reasoningEffort,
      thinkingFormat,
      temperature,
      maxTokens,
      manualOverride: isManual,
      updatedAt: new Date().toISOString(),
    };
  }

  getEffectiveConfig(override = null) {
    const cat = this.getDiscoveredCatalog();
    let current = { ...this.config };
    let source = current.manualOverride ? 'manual' : 'default';

    // When no manual override exists yet, auto-adopt discovered DSH `agent-default-model` + `thinkingMode: "off"`!
    if (!current.manualOverride && cat.providers.length > 0) {
      const defProvId = cat.agentDefault?.provider;
      const chosenProv = (defProvId && cat.providers.find((p) => p.id === defProvId)) || cat.providers[0];
      const defModelId = (cat.agentDefault?.model && chosenProv.models.some((m) => m.id === cat.agentDefault.model))
        ? cat.agentDefault.model
        : chosenProv.models[0].id;

      current = {
        ...current,
        providerPreset: PROVIDER_PRESETS.some((p) => p.id === chosenProv.id) ? chosenProv.id : 'custom',
        dshProviderId: chosenProv.id,
        baseUrl: chosenProv.baseUrl || current.baseUrl,
        apiKey: current.apiKey || chosenProv._resolvedKey || '',
        model: defModelId,
        thinkingMode: 'off',
        reasoningEffort: 'off',
        thinkingFormat: chosenProv.thinkingFormat || 'deepseek',
      };
      source = chosenProv.source || 'dsh-profile';
    } else if (current.dshProviderId || current.providerPreset.startsWith('dsh:')) {
      const pid = current.dshProviderId || current.providerPreset.slice(4);
      const matched = cat.providers.find((p) => p.id === pid);
      if (matched) {
        if (!current.apiKey && matched._resolvedKey) {
          current.apiKey = matched._resolvedKey;
        }
        if (!current.thinkingFormat && matched.thinkingFormat) {
          current.thinkingFormat = matched.thinkingFormat;
        }
        source = current.manualOverride ? `manual+dsh:${matched.id}` : (matched.source || 'dsh-profile');
      }
    }

    if (!current.apiKey) {
      const envKey = process.env.DEEPSEEK_API_KEY || process.env.OPENAI_API_KEY || '';
      if (envKey.trim()) current.apiKey = envKey.trim();
    }

    // Attach matched model metadata (`supportsThinking`, `reasoningEfforts`, `contextWindow`, `maxTokens`)
    let modelMeta = null;
    for (const p of cat.providers) {
      const found = p.models.find((m) => m.id === current.model);
      if (found) {
        modelMeta = found;
        break;
      }
    }
    if (!modelMeta) {
      for (const p of PROVIDER_PRESETS) {
        const found = (p.models || []).find((m) => m.id === current.model);
        if (found) {
          modelMeta = found;
          break;
        }
      }
    }

    if (override && typeof override === 'object') {
      if (typeof override.providerPreset === 'string' && override.providerPreset.trim()) {
        current.providerPreset = override.providerPreset.trim();
      }
      if (typeof override.dshProviderId === 'string' && override.dshProviderId.trim()) {
        current.dshProviderId = override.dshProviderId.trim();
        const mp = cat.providers.find((p) => p.id === current.dshProviderId);
        if (mp && !override.apiKey && !current.apiKey && mp._resolvedKey) {
          current.apiKey = mp._resolvedKey;
        }
      }
      if (typeof override.baseUrl === 'string' && override.baseUrl.trim()) {
        current.baseUrl = normalizeBaseUrl(override.baseUrl);
      }
      if (typeof override.apiKey === 'string' && override.apiKey.trim() && !override.apiKey.includes('****')) {
        current.apiKey = override.apiKey.trim();
      }
      if (typeof override.model === 'string' && override.model.trim()) {
        current.model = override.model.trim();
      }
      if (override.thinkingMode === 'on' || override.thinkingMode === 'off') {
        current.thinkingMode = override.thinkingMode;
      }
      if (typeof override.reasoningEffort === 'string' && ['off', 'low', 'high', 'max'].includes(override.reasoningEffort)) {
        current.reasoningEffort = override.reasoningEffort;
        current.thinkingMode = override.reasoningEffort === 'off' ? 'off' : 'on';
      }
      if (typeof override.thinkingFormat === 'string' && override.thinkingFormat.trim()) {
        current.thinkingFormat = override.thinkingFormat.trim();
      }
    }

    return {
      ...current,
      source,
      modelMeta,
    };
  }

  getPublicConfig() {
    const eff = this.getEffectiveConfig();
    const savedMap = this.config.savedKeysByPreset && typeof this.config.savedKeysByPreset === 'object'
      ? this.config.savedKeysByPreset
      : {};
    const savedPresetsWithKey = [];
    const savedPresetKeyMasks = {};
    for (const [k, v] of Object.entries(savedMap)) {
      if (typeof v === 'string' && v.trim()) {
        savedPresetsWithKey.push(k);
        savedPresetKeyMasks[k] = maskApiKey(v);
      }
    }
    return {
      providerPreset: eff.providerPreset,
      dshProviderId: eff.dshProviderId || '',
      baseUrl: eff.baseUrl,
      model: eff.model,
      thinkingMode: eff.thinkingMode,
      reasoningEffort: eff.reasoningEffort || (eff.thinkingMode === 'on' ? 'low' : 'off'),
      thinkingFormat: eff.thinkingFormat || 'deepseek',
      temperature: eff.temperature,
      maxTokens: eff.maxTokens,
      contextWindow: eff.modelMeta?.contextWindow || null,
      supportsThinking: Boolean(eff.modelMeta?.supportsThinking),
      efforts: eff.modelMeta?.efforts || ['off', 'low', 'high', 'max'],
      hasApiKey: Boolean(eff.apiKey),
      apiKeyMasked: maskApiKey(eff.apiKey),
      savedPresetsWithKey,
      savedPresetKeyMasks,
      source: eff.source,
      updatedAt: this.config.updatedAt,
    };
  }

  getFullModalPayload() {
    const cat = this.getDiscoveredCatalog();
    // Always keep ALL bottom standard presets (incl. DeepSeek Official API with `deepseek-chat`/`deepseek-reasoner`)
    // alongside top DSH `discoveredProviders` so users can 1-click switch between both sections!
    return {
      config: this.getPublicConfig(),
      discoveredProviders: this.getPublicDiscoveredProviders(),
      agentDefault: cat.agentDefault,
      suppressedProviders: cat.suppressedProviders,
      presets: PROVIDER_PRESETS,
    };
  }

  updateConfig(patch = {}) {
    if (patch.resetToAutoDsh === true) {
      this.config = this._defaultConfig();
      try {
        if (fs.existsSync(this.filePath)) fs.unlinkSync(this.filePath);
      } catch { /* ignore */ }
      return this.getPublicConfig();
    }
    this.config = this._normalize(patch, this.config, true);
    safeWriteJson(this.filePath, this.config);
    return this.getPublicConfig();
  }

  importCordisYaml(yamlText, options = {}) {
    if (typeof yamlText !== 'string' || !yamlText.trim()) {
      const err = new Error('请粘贴有效的 cordis.patch.yml 配置内容。');
      err.status = 400;
      err.code = 'EMPTY_YAML';
      throw err;
    }
    const parsed = parseCordisPatchYaml(yamlText, 'imported');
    if (parsed.providers.length === 0 && !parsed.agentDefault) {
      const err = new Error('未在 YAML 中识别到 llm-pi-ai 供应商或模型列表，请检查格式。');
      err.status = 400;
      err.code = 'NO_PROVIDERS_IN_YAML';
      throw err;
    }
    this.importedBundle = {
      importedAt: new Date().toISOString(),
      agentDefault: parsed.agentDefault,
      providers: parsed.providers,
      suppressedProviders: parsed.suppressedProviders,
    };
    safeWriteJson(this.importedYamlPath, this.importedBundle);

    if (options.applyDefault !== false && parsed.providers.length > 0) {
      const defProv = (parsed.agentDefault?.provider && parsed.providers.find((p) => p.id === parsed.agentDefault.provider))
        || parsed.providers[0];
      const defModel = (parsed.agentDefault?.model && defProv.models.some((m) => m.id === parsed.agentDefault.model))
        ? parsed.agentDefault.model
        : defProv.models[0].id;
      this.updateConfig({
        providerPreset: `dsh:${defProv.id}`,
        dshProviderId: defProv.id,
        baseUrl: defProv.baseUrl,
        model: defModel,
        thinkingMode: 'off',
        reasoningEffort: 'off',
        thinkingFormat: defProv.thinkingFormat || 'deepseek',
      });
    }

    return this.getFullModalPayload();
  }

  /**
   * Export unified `dsh-trpg-config-v1` JSON bundle for 1-click import on Android APK / Desktop / Plugin.
   */
  exportPortableConfig(options = {}) {
    const eff = this.getEffectiveConfig();
    const cat = this.getDiscoveredCatalog();
    const activeProv = eff.dshProviderId
      ? cat.providers.find((p) => p.id === eff.dshProviderId)
      : null;

    const savedKeys = {
      ...(this.config.savedKeysByPreset && typeof this.config.savedKeysByPreset === 'object'
        ? this.config.savedKeysByPreset
        : {}),
    };
    if (eff.apiKey) {
      const slot = eff.dshProviderId ? `dsh:${eff.dshProviderId}` : (eff.providerPreset || 'deepseek');
      if (!savedKeys[slot]) savedKeys[slot] = eff.apiKey;
    }

    const redact = options.redactKeys === true;
    const finalSavedKeys = {};
    for (const [k, v] of Object.entries(savedKeys)) {
      if (typeof v === 'string' && v.trim()) {
        finalSavedKeys[k] = redact ? maskApiKey(v) : v;
      }
    }

    const modelsList = activeProv && Array.isArray(activeProv.models) && activeProv.models.length
      ? activeProv.models.map((m) => ({
          id: m.id,
          name: m.name || m.id,
          ...(m.contextWindow ? { contextWindow: m.contextWindow } : {}),
          ...(m.maxTokens ? { maxTokens: m.maxTokens } : {}),
          ...(m.supportsThinking ? { supportsThinking: true, reasoningEfforts: m.reasoningEfforts || { low: 'low', high: 'high', max: 'max', off: null } } : {}),
        }))
      : [{ id: eff.model, name: eff.model }];

    return {
      format: 'dsh-trpg-config-v1',
      exportedAt: new Date().toISOString(),
      llm: {
        providerPreset: eff.providerPreset || (eff.dshProviderId ? 'custom' : 'deepseek'),
        dshProviderId: eff.dshProviderId || '',
        providerName: activeProv ? (activeProv.label || activeProv.id) : (eff.providerPreset || 'Custom Gateway'),
        baseURL: eff.baseUrl,
        apiKey: redact ? maskApiKey(eff.apiKey || '') : (eff.apiKey || ''),
        model: eff.model,
        models: modelsList,
        thinkingMode: eff.thinkingMode || 'off',
        reasoningEffort: eff.reasoningEffort || 'off',
        thinkingFormat: eff.thinkingFormat || 'deepseek',
        savedKeysByPreset: finalSavedKeys,
      },
      ...(options.serverUrls ? { server: options.serverUrls } : {}),
    };
  }

  /**
   * Import unified `dsh-trpg-config-v1` JSON, flat `{ baseURL, apiKey, model }` JSON,
   * OR raw `cordis.patch.yml` YAML seamlessly!
   */
  importPortableConfig(rawInput) {
    let payload = rawInput;
    if (typeof rawInput === 'string') {
      const trimmed = rawInput.trim();
      if (!trimmed) {
        const err = new Error('导入的配置内容为空。');
        err.status = 400;
        err.code = 'EMPTY_CONFIG';
        throw err;
      }
      if (trimmed.startsWith('{')) {
        try {
          payload = JSON.parse(trimmed);
        } catch {
          const err = new Error('配置文件 JSON 解析失败，请检查格式。');
          err.status = 400;
          err.code = 'INVALID_CONFIG_JSON';
          throw err;
        }
      } else {
        return { format: 'cordis-yaml', ...this.importCordisYaml(trimmed, { applyDefault: true }) };
      }
    }

    if (payload && typeof payload === 'object') {
      if (typeof payload.yaml === 'string' && payload.yaml.trim()) {
        return { format: 'cordis-yaml', ...this.importCordisYaml(payload.yaml, { applyDefault: true }) };
      }
      if (typeof payload.rawText === 'string' && payload.rawText.trim()) {
        return this.importPortableConfig(payload.rawText);
      }
      if (typeof payload.jsonText === 'string' && payload.jsonText.trim()) {
        return this.importPortableConfig(payload.jsonText);
      }
    }

    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      const err = new Error('导入配置格式无效（需为 dsh-trpg-config-v1 JSON、扁平 JSON 或 cordis.patch.yml）。');
      err.status = 400;
      err.code = 'INVALID_CONFIG_OBJECT';
      throw err;
    }

    const llm = (payload.llm && typeof payload.llm === 'object') ? payload.llm : payload;
    const baseUrl = normalizeBaseUrl(llm.baseURL || llm.baseUrl || '');
    const model = typeof llm.model === 'string' && llm.model.trim() ? llm.model.trim() : '';
    const dshProviderId = typeof llm.dshProviderId === 'string' ? llm.dshProviderId.trim() : '';
    const providerPreset = typeof llm.providerPreset === 'string' && llm.providerPreset.trim()
      ? llm.providerPreset.trim()
      : (dshProviderId ? 'custom' : 'deepseek');
    const thinkingMode = llm.thinkingMode === 'on' ? 'on' : 'off';
    const reasoningEffort = typeof llm.reasoningEffort === 'string' ? llm.reasoningEffort.trim() : (thinkingMode === 'on' ? 'low' : 'off');
    const thinkingFormat = typeof llm.thinkingFormat === 'string' && llm.thinkingFormat.trim()
      ? llm.thinkingFormat.trim()
      : 'deepseek';

    const rawModels = Array.isArray(llm.models) ? llm.models : [];
    if (dshProviderId && rawModels.length > 0) {
      const normalizedModels = rawModels
        .filter((m) => m && typeof m === 'object' && typeof m.id === 'string' && m.id.trim())
        .map((m) => {
          const hasEff = Boolean(m.reasoningEfforts && typeof m.reasoningEfforts === 'object') || m.supportsThinking === true;
          return {
            id: m.id.trim(),
            name: (typeof m.name === 'string' && m.name.trim()) ? m.name.trim() : m.id.trim(),
            label: (typeof m.label === 'string' && m.label.trim()) ? m.label.trim() : ((typeof m.name === 'string' && m.name.trim()) ? m.name.trim() : m.id.trim()),
            contextWindow: Number.isFinite(Number(m.contextWindow)) ? Number(m.contextWindow) : null,
            maxTokens: Number.isFinite(Number(m.maxTokens)) ? Number(m.maxTokens) : null,
            input: Array.isArray(m.input) ? m.input.map(String) : ['text'],
            supportsThinking: hasEff,
            reasoningEfforts: hasEff ? (m.reasoningEfforts || { low: 'low', high: 'high', max: 'max', off: null }) : null,
            efforts: hasEff ? ['off', 'low', 'high', 'max'] : ['off'],
          };
        });

      if (normalizedModels.length > 0) {
        const existingProviders = Array.isArray(this.importedBundle?.providers) ? this.importedBundle.providers.slice() : [];
        const provEntry = {
          id: dshProviderId,
          label: (typeof llm.providerName === 'string' && llm.providerName.trim()) ? llm.providerName.trim() : dshProviderId,
          profileName: 'imported-config',
          api: 'openai-completions',
          baseUrl,
          apiKeyEnv: '',
          thinkingFormat,
          models: normalizedModels,
        };
        const idx = existingProviders.findIndex((p) => p && p.id === dshProviderId);
        if (idx >= 0) existingProviders[idx] = provEntry;
        else existingProviders.push(provEntry);

        this.importedBundle = {
          importedAt: new Date().toISOString(),
          agentDefault: { provider: dshProviderId, model: model || normalizedModels[0].id, reasoningEffort: null },
          providers: existingProviders,
          suppressedProviders: Array.isArray(this.importedBundle?.suppressedProviders) ? this.importedBundle.suppressedProviders : [],
        };
        safeWriteJson(this.importedYamlPath, this.importedBundle);
      }
    }

    const updated = this.updateConfig({
      providerPreset,
      dshProviderId,
      baseUrl,
      apiKey: typeof llm.apiKey === 'string' ? llm.apiKey : undefined,
      savedKeysByPreset: (llm.savedKeysByPreset && typeof llm.savedKeysByPreset === 'object') ? llm.savedKeysByPreset : undefined,
      model: model || undefined,
      thinkingMode,
      reasoningEffort,
      thinkingFormat,
    });

    return {
      format: payload.format || 'dsh-trpg-config-v1',
      modelCount: rawModels.length || 1,
      server: (payload.server && typeof payload.server === 'object') ? payload.server : null,
      config: updated,
    };
  }
}

/**
 * Fetch live `/models` list from any OpenAI-compatible gateway (`POST /api/llm-fetch-models`).
 */
export async function fetchGatewayModels(llmConfig) {
  const baseUrl = normalizeBaseUrl(llmConfig.baseUrl);
  const url = `${baseUrl}/models`;
  const headers = { Accept: 'application/json' };
  if (llmConfig.apiKey) {
    headers.Authorization = `Bearer ${llmConfig.apiKey}`;
  }
  const signal = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
    ? AbortSignal.timeout(10_000)
    : undefined;

  const res = await fetch(url, { method: 'GET', headers, signal });
  let data = null;
  try { data = await res.json(); } catch { data = null; }

  if (!res.ok) {
    const detail = data?.error?.message || data?.message || `HTTP ${res.status}`;
    const err = new Error(`拉取网关 /models 列表失败：${detail}`);
    err.status = res.status === 401 ? 401 : 502;
    err.code = 'FETCH_MODELS_FAILED';
    throw err;
  }

  const rawList = Array.isArray(data?.data) ? data.data : (Array.isArray(data?.models) ? data.models : []);
  const models = rawList
    .filter((m) => m && typeof m.id === 'string' && m.id.trim())
    .map((m) => ({
      id: m.id.trim(),
      label: m.name || m.id.trim(),
      ownedBy: m.owned_by || '',
    }));

  return { ok: true, baseUrl, models };
}

/**
 * Resolve non-thinking model substitution when `thinkingMode === "off"`.
 */
export function resolveModelForThinkingMode(model, thinkingMode) {
  const m = String(model || 'deepseek-v4.1-flash').trim();
  if (thinkingMode !== 'off') return { effectiveModel: m, switchedReasoner: false };
  if (m === 'deepseek-reasoner') {
    return { effectiveModel: 'deepseek-chat', switchedReasoner: true };
  }
  return { effectiveModel: m, switchedReasoner: false };
}

/**
 * Query DeepSeek Official `/user/balance` API (or local mock server equivalent).
 */
export async function queryDeepSeekBalance(llmConfig) {
  const apiKey = typeof llmConfig.apiKey === 'string' ? llmConfig.apiKey.trim() : '';
  if (!apiKey) {
    const err = new Error('尚未配置 API Key，请先在模型配置中填入密钥或同步 DSH 配置。');
    err.status = 400;
    err.code = 'API_KEY_MISSING';
    throw err;
  }

  let balanceUrl = 'https://api.deepseek.com/user/balance';
  if (llmConfig.baseUrl) {
    try {
      const parsed = new URL(normalizeBaseUrl(llmConfig.baseUrl));
      if (parsed.hostname.includes('deepseek.com') || parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost') {
        const cleanPath = parsed.pathname.replace(/\/v1$/i, '').replace(/\/+$/, '');
        balanceUrl = `${parsed.origin}${cleanPath}/user/balance`;
      }
    } catch { /* keep official URL */ }
  }

  const signal = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
    ? AbortSignal.timeout(10_000)
    : undefined;

  const res = await fetch(balanceUrl, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    signal,
  });

  let data = null;
  try { data = await res.json(); } catch { data = null; }

  if (!res.ok) {
    const detail = (data && (data.error?.message || data.message)) || `HTTP ${res.status}`;
    const err = new Error(`查询 DeepSeek 账号余额失败：${detail}`);
    err.status = res.status === 401 ? 401 : 502;
    err.code = 'BALANCE_QUERY_FAILED';
    throw err;
  }

  const infos = Array.isArray(data && data.balance_infos) ? data.balance_infos : [];
  return {
    ok: true,
    isAvailable: Boolean(data && data.is_available),
    balances: infos.map((b) => ({
      currency: b.currency || 'CNY',
      totalBalance: String(b.total_balance ?? '0.00'),
      grantedBalance: String(b.granted_balance ?? '0.00'),
      toppedUpBalance: String(b.topped_up_balance ?? '0.00'),
    })),
  };
}

/**
 * Execute one OpenAI / DeepSeek compatible `POST /chat/completions` turn (streaming SSE or JSON).
 * Properly handles `thinkingFormat: "deepseek"` (`thinking: { type: "disabled" }`) and `off: null` (`reasoning_effort` omitted).
 */
export async function streamChatCompletion(llmConfig, options = {}) {
  const preset = PROVIDER_PRESETS.find((p) => p.id === llmConfig.providerPreset);
  const requiresKey = preset ? preset.requiresApiKey !== false : true;
  const baseUrl = normalizeBaseUrl(llmConfig.baseUrl);
  const isLocalHost = /^https?:\/\/(?:127\.0\.0\.1|localhost|192\.168\.|10\.|172\.)/i.test(baseUrl);

  if (requiresKey && !isLocalHost && !llmConfig.apiKey) {
    const err = new Error('服务端尚未配置大模型 API Key，请点击顶部「⚙ 模型配置」同步本机 DSH 配置或填入密钥。');
    err.status = 400;
    err.code = 'LLM_KEY_REQUIRED';
    throw err;
  }

  const isOff = llmConfig.thinkingMode !== 'on' || llmConfig.reasoningEffort === 'off';
  const { effectiveModel } = resolveModelForThinkingMode(llmConfig.model, isOff ? 'off' : 'on');
  const endpoint = `${baseUrl}/chat/completions`;
  const thinkingFormat = llmConfig.thinkingFormat || 'deepseek';
  const modelMeta = llmConfig.modelMeta || null;

  const buildPayload = (includeExtraThinking) => {
    const body = {
      model: effectiveModel,
      messages: options.messages || [],
      stream: options.stream !== false,
      temperature: llmConfig.temperature ?? 0.85,
      max_tokens: Math.min(llmConfig.maxTokens ?? 4096, 32768),
    };
    if (Array.isArray(options.tools) && options.tools.length > 0) {
      body.tools = options.tools;
      body.tool_choice = options.toolChoice || 'auto';
    }
    if (includeExtraThinking) {
      if (isOff) {
        // When `thinkingFormat === "deepseek"` or DeepSeek V4.x / hybrid models, send `thinking: { type: "disabled" }`
        // and omit `reasoning_effort` (`off: null` in cordis.patch.yml).
        if (
          thinkingFormat === 'deepseek'
          || Boolean(modelMeta?.supportsThinking)
          || /(?:deepseek-v4|glm-5|qwen3)/i.test(effectiveModel)
        ) {
          body.thinking = { type: 'disabled' };
        }
      } else {
        const effKey = ['low', 'high', 'max'].includes(llmConfig.reasoningEffort)
          ? llmConfig.reasoningEffort
          : 'low';
        if (thinkingFormat === 'deepseek') {
          body.thinking = { type: 'enabled' };
        }
        const mappedEffort = modelMeta?.reasoningEfforts
          ? modelMeta.reasoningEfforts[effKey]
          : effKey;
        if (mappedEffort) {
          body.reasoning_effort = mappedEffort;
        }
      }
    }
    return body;
  };

  const headers = {
    'Content-Type': 'application/json',
    Accept: 'text/event-stream, application/json',
  };
  if (llmConfig.apiKey) {
    headers.Authorization = `Bearer ${llmConfig.apiKey}`;
  }

  const firstPayload = buildPayload(true);
  const sentExtraThinking = Boolean(firstPayload.thinking || firstPayload.reasoning_effort);

  const timeoutMs = Number.isFinite(Number(options.timeoutMs)) && Number(options.timeoutMs) > 0
    ? Number(options.timeoutMs)
    : 90_000;
  let effectiveSignal = options.signal;
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    const timeoutSig = AbortSignal.timeout(timeoutMs);
    if (effectiveSignal && typeof AbortSignal.any === 'function') {
      effectiveSignal = AbortSignal.any([effectiveSignal, timeoutSig]);
    } else if (!effectiveSignal) {
      effectiveSignal = timeoutSig;
    }
  }

  let res;
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(firstPayload),
      signal: effectiveSignal,
    });

    // Graceful fallback if an OpenAI-strict upstream rejects `thinking` / `reasoning_effort`
    if (!res.ok && res.status === 400 && sentExtraThinking) {
      res = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify(buildPayload(false)),
        signal: effectiveSignal,
      });
    }
  } catch (fetchErr) {
    const isTimeout = fetchErr && (fetchErr.name === 'TimeoutError' || fetchErr.name === 'AbortError');
    const err = new Error(
      isTimeout
        ? `云端大模型响应超时（超过 ${Math.round(timeoutMs / 1000)} 秒），请重试或切换更快的模型。`
        : `连接大模型网关失败 (${effectiveModel})：${fetchErr && fetchErr.message ? fetchErr.message : String(fetchErr)}`,
    );
    err.status = isTimeout ? 504 : 502;
    err.code = isTimeout ? 'LLM_TIMEOUT' : 'LLM_NETWORK_ERROR';
    throw err;
  }

  if (!res.ok) {
    let errText = '';
    try { errText = await res.text(); } catch { errText = ''; }
    let detail = `HTTP ${res.status}`;
    try {
      const parsedErr = JSON.parse(errText);
      detail = parsedErr?.error?.message || parsedErr?.message || detail;
    } catch {
      if (errText) detail = errText.slice(0, 220);
    }
    const err = new Error(`大模型接口调用失败 (${effectiveModel})：${detail}`);
    err.status = 502;
    err.code = 'LLM_UPSTREAM_ERROR';
    throw err;
  }

  const contentType = String(res.headers.get('content-type') || '').toLowerCase();

  if (!contentType.includes('text/event-stream')) {
    const json = await res.json();
    const choice = json && Array.isArray(json.choices) ? json.choices[0] : null;
    const msg = (choice && choice.message) || {};
    const content = typeof msg.content === 'string' ? msg.content : '';
    if (content && typeof options.onTextDelta === 'function') {
      options.onTextDelta(content, content);
    }
    const toolCalls = Array.isArray(msg.tool_calls)
      ? msg.tool_calls.map((tc, idx) => ({
          id: tc.id || `call_${idx}`,
          type: 'function',
          function: {
            name: tc.function?.name || '',
            arguments: typeof tc.function?.arguments === 'string'
              ? tc.function.arguments
              : JSON.stringify(tc.function?.arguments || {}),
          },
        }))
      : [];
    return {
      role: 'assistant',
      content,
      reasoningContent: typeof msg.reasoning_content === 'string' ? msg.reasoning_content : '',
      toolCalls,
      finishReason: choice?.finish_reason || 'stop',
      model: json?.model || effectiveModel,
    };
  }

  const decoder = new TextDecoder('utf-8');
  const reader = res.body.getReader();
  let sseBuffer = '';
  let fullContent = '';
  let fullReasoning = '';
  let finishReason = 'stop';
  let responseModel = effectiveModel;
  const toolCallsByIndex = new Map();

  function processSseLine(line) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith(':') || !trimmed.startsWith('data:')) return;
    const dataStr = trimmed.slice(5).trim();
    if (!dataStr || dataStr === '[DONE]') return;

    let chunk;
    try { chunk = JSON.parse(dataStr); } catch { return; }
    if (chunk.model) responseModel = chunk.model;
    const choice = Array.isArray(chunk.choices) ? chunk.choices[0] : null;
    if (!choice) return;
    if (choice.finish_reason) finishReason = choice.finish_reason;

    const delta = choice.delta || choice.message || {};
    if (typeof delta.reasoning_content === 'string' && delta.reasoning_content) {
      fullReasoning += delta.reasoning_content;
    }
    if (typeof delta.content === 'string' && delta.content) {
      fullContent += delta.content;
      if (typeof options.onTextDelta === 'function') {
        options.onTextDelta(delta.content, fullContent);
      }
    }

    if (Array.isArray(delta.tool_calls)) {
      for (const tc of delta.tool_calls) {
        const idx = Number.isInteger(tc.index) ? tc.index : 0;
        let acc = toolCallsByIndex.get(idx);
        if (!acc) {
          acc = {
            id: tc.id || `call_${idx}_${Date.now()}`,
            type: 'function',
            function: { name: '', arguments: '' },
          };
          toolCallsByIndex.set(idx, acc);
        } else if (tc.id) {
          acc.id = tc.id;
        }
        if (tc.function) {
          if (typeof tc.function.name === 'string') acc.function.name += tc.function.name;
          if (typeof tc.function.arguments === 'string') acc.function.arguments += tc.function.arguments;
        }
      }
    }
  }

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    sseBuffer += decoder.decode(value, { stream: true });
    let newlineIdx;
    while ((newlineIdx = sseBuffer.indexOf('\n')) !== -1) {
      const line = sseBuffer.slice(0, newlineIdx);
      sseBuffer = sseBuffer.slice(newlineIdx + 1);
      processSseLine(line);
    }
  }
  sseBuffer += decoder.decode();
  if (sseBuffer.trim()) {
    for (const line of sseBuffer.split('\n')) {
      processSseLine(line);
    }
  }

  const toolCalls = Array.from(toolCallsByIndex.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([, tc]) => tc)
    .filter((tc) => tc.function.name);

  return {
    role: 'assistant',
    content: fullContent,
    reasoningContent: fullReasoning,
    toolCalls,
    finishReason,
    model: responseModel,
  };
}
