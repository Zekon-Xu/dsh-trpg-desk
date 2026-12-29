/**
 * 跑团台 v2.1.0 · 原生 DSH 模型供应商发现与深度思考档位控制 (model-config.js)
 *
 * - 通过宿主的 ctx.get('llm') / ctx.get('agentDefaultModel') 原生发现已配置的供应商、模型与思考档位（reasoning.efforts）
 * - 完整支持真实 DSH ~/.dsh/profiles/<profile>/cordis.patch.yml 结构（支持顶层 [ ... ] 数组包裹或标准 - id: 块序列、
 *   agent-default-model、llm-pi-ai 多模型配置、contextWindow/maxTokens/input/compat.thinkingFormat、
 *   reasoningEfforts: { low, high, max, off: null }，以及 llm-deepseek models: [] 空供应商自动隐藏），
 *   严格只读结构元数据，绝不读取 .credentials.yaml 或任何密钥/baseURL 值
 * - 持久化跑团模型偏好到 <dataDir>/model-config.json（默认跟随 agent-default-model 且 thinkingMode: "off" 关闭思考）
 * - 在每次唤醒 AI GM 前自动对活跃 agent 应用所选模型与思考档位（原生极速无思考模型自动省略 reasoningEffort）
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { atomicWriteJson } from './engine.js';

export const VALID_THINKING_MODES = new Set(['off', 'on', 'inherit']);
export const CANONICAL_EFFORT_ORDER = ['off', 'none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'];

const REASONING_ONLY_ID_RE = /(?:^|[-_/])(?:reasoner|qwq|o1|o3|o4)(?:$|[-_/.])/i;
const THINKING_CAPABLE_ID_RE = /(?:deepseek-v4\.1-flash-1214|reasoner|qwq|claude-3-7|claude-(?:sonnet|opus)-4|gemini-2\.5|gemini-3|o1|o3|o4|gpt-5)/i;
const SENSITIVE_YAML_KEY_RE = /^(?:apiKey|apiKeyEnv|secret|password|authorization|auth|credential|credentials|headers|header|baseURL|endpoint|token|accessToken|refreshToken)$/i;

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

function stripQuotes(raw) {
  if (typeof raw !== 'string') return '';
  const t = raw.trim().replace(/,\s*$/, '').trim();
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) {
    return t.slice(1, -1).trim();
  }
  return t;
}

function canonicalizeEfforts(rawEfforts) {
  if (!Array.isArray(rawEfforts) || rawEfforts.length === 0) return [];
  const lowerSet = new Set(
    rawEfforts
      .map((e) => (typeof e === 'string' ? e.trim().toLowerCase() : ''))
      .filter(Boolean),
  );
  const ordered = [];
  for (const known of CANONICAL_EFFORT_ORDER) {
    if (lowerSet.has(known)) {
      ordered.push(known);
      lowerSet.delete(known);
    }
  }
  for (const extra of lowerSet) ordered.push(extra);
  return ordered;
}

function normalizeModalities(rawList) {
  if (!Array.isArray(rawList)) return ['text'];
  const out = [];
  for (const item of rawList) {
    const v = stripQuotes(String(item || '')).toLowerCase();
    if ((v === 'text' || v === 'image') && !out.includes(v)) out.push(v);
  }
  return out.length > 0 ? out : ['text'];
}

function parseInlineBracketList(rawVal) {
  const m = String(rawVal || '').trim().match(/^\[(.*)\]$/);
  if (!m) return null;
  const inner = m[1].trim();
  if (!inner) return [];
  return inner.split(',').map((part) => stripQuotes(part)).filter(Boolean);
}

function parseInlineBraceKeys(rawVal) {
  const m = String(rawVal || '').trim().match(/^\{(.*)\}$/);
  if (!m) return null;
  const inner = m[1].trim();
  if (!inner) return [];
  const keys = [];
  for (const pair of inner.split(',')) {
    const idx = pair.indexOf(':');
    if (idx > 0) {
      const k = stripQuotes(pair.slice(0, idx)).toLowerCase();
      if (k) keys.push(k);
    }
  }
  return keys;
}

/**
 * 若整个 cordis.patch.yml 被顶层 `[` ... `]` 包裹，安全剥离最外层一对方括号（保留行结构与内部 inline 数组）。
 */
function unwrapOuterYamlBrackets(yamlText) {
  const rawLines = yamlText.split(/\r?\n/);
  let firstIdx = -1;
  let lastIdx = -1;
  for (let i = 0; i < rawLines.length; i += 1) {
    const cleaned = rawLines[i].replace(/\s+#.*$/, '').trim();
    if (!cleaned || cleaned.startsWith('#')) continue;
    if (firstIdx === -1) firstIdx = i;
    lastIdx = i;
  }
  if (firstIdx === -1 || lastIdx === -1) return rawLines;
  const firstTrim = rawLines[firstIdx].replace(/\s+#.*$/, '').trim();
  const lastTrim = rawLines[lastIdx].replace(/\s+#.*$/, '').trim();
  if (firstTrim.startsWith('[') && lastTrim.endsWith(']')) {
    // 防止误剥单行键值（只有顶层整个文档以 [ 开头且以 ] 结尾时才剥离）
    const openPos = rawLines[firstIdx].indexOf('[');
    if (openPos >= 0) {
      rawLines[firstIdx] = `${rawLines[firstIdx].slice(0, openPos)} ${rawLines[firstIdx].slice(openPos + 1)}`;
    }
    const lineNoComment = rawLines[lastIdx].replace(/\s+#.*$/, '');
    const closePos = lineNoComment.lastIndexOf(']');
    if (closePos >= 0) {
      rawLines[lastIdx] = `${rawLines[lastIdx].slice(0, closePos)} ${rawLines[lastIdx].slice(closePos + 1)}`;
    }
  }
  return rawLines;
}

/**
 * 只读提取 cordis.patch.yml 中的非敏感 provider / model 元数据、默认模型与空供应商屏蔽列表。
 * 绝不提取 apiKey / apiKeyEnv / baseURL / headers / secret 等敏感连接字段。
 */
export function parseSafeProvidersFromPatchYaml(yamlText) {
  if (typeof yamlText !== 'string' || !yamlText.trim()) {
    return { defaultSelection: null, providers: [], suppressedProviders: [] };
  }

  const lines = unwrapOuterYamlBrackets(yamlText);
  let defaultProvider = '';
  let defaultModel = '';
  let defaultEffort = '';
  const providersMap = new Map();
  const suppressedSet = new Set();

  let topEntryIndent = null;
  let section = '';
  let deepseekEntryDisabled = false;
  let providersBlockIndent = -1;
  let currentProviderIndent = -1;
  let currentProviderId = '';
  let inModelsList = false;
  let modelsIndent = -1;
  let modelItemIndent = -1;
  let currentModel = null;
  let inReasoningEfforts = false;
  let reasoningEffortsIndent = -1;
  let inInputList = false;
  let inputIndent = -1;

  const detectSectionFromId = (idVal) => {
    if (idVal === 'agent-default-model') return 'default-model';
    if (idVal === 'llm-pi-ai') return 'pi-ai';
    if (idVal === 'llm-deepseek' || idVal === 'llm-deepseek-api-key' || idVal === 'deepseek') return 'deepseek';
    return '';
  };

  const detectSectionFromPkgName = (pkgVal) => {
    if (pkgVal === '@deepseek-ai/dsh-agent-default-model') return 'default-model';
    if (pkgVal === '@deepseek-ai/dsh-llm-pi-ai') return 'pi-ai';
    if (
      pkgVal === '@deepseek-ai/dsh-llm-deepseek-api-key'
      || pkgVal === '@deepseek-ai/dsh-llm-deepseek'
      || pkgVal === '@deepseek-ai/dsh-llm-deepseek-account'
    ) {
      return 'deepseek';
    }
    return '';
  };

  const flushDeepseekSuppression = () => {
    if (section === 'deepseek' && deepseekEntryDisabled) {
      suppressedSet.add('deepseek');
      suppressedSet.add('deepseek-official');
      suppressedSet.add('llm-deepseek');
      suppressedSet.add('llm-deepseek-api-key');
    }
  };

  for (const rawLine of lines) {
    const commentStripped = rawLine.replace(/(^|\s)#.*$/, '$1');
    const trimmed = commentStripped.trim().replace(/,\s*$/, '').trim();
    if (!trimmed) continue;

    const indent = commentStripped.match(/^\s*/)[0].length;
    const isDashItem = trimmed === '-' || trimmed.startsWith('- ');

    // 识别顶层插件条目（兼容任意缩进，如 [ ... ] 内部缩进 0/2/4 空格，但绝不误判 models: 下的子项）
    if (isDashItem && !inInputList && (!inModelsList || (topEntryIndent !== null && indent <= topEntryIndent))) {
      if (topEntryIndent === null || indent <= topEntryIndent) {
        flushDeepseekSuppression();
        topEntryIndent = indent;
        section = '';
        deepseekEntryDisabled = false;
        providersBlockIndent = -1;
        currentProviderIndent = -1;
        currentProviderId = '';
        inModelsList = false;
        modelsIndent = -1;
        modelItemIndent = -1;
        currentModel = null;
        inReasoningEfforts = false;
        inInputList = false;

        const afterDash = trimmed === '-' ? '' : trimmed.slice(2).trim();
        const idMatch = afterDash.match(/^id:\s*(.+)$/);
        if (idMatch) {
          section = detectSectionFromId(stripQuotes(idMatch[1]));
        }
        const nameMatch = afterDash.match(/^name:[ \t]*(.+)$/);
        if (!section && nameMatch) {
          section = detectSectionFromPkgName(stripQuotes(nameMatch[1]));
        }
        continue;
      }
    }

    // 剥离敏感键（按 YAML key 精确拦截，绝不误伤 maxTokens / contextWindow / model ID）
    const keyProbe = (isDashItem ? trimmed.slice(1).trim() : trimmed).match(/^([A-Za-z0-9._-]+)\s*:/);
    if (keyProbe && SENSITIVE_YAML_KEY_RE.test(keyProbe[1])) {
      continue;
    }

    // 顶层条目紧随其后的 id: / name: / disabled: 识别
    if (topEntryIndent !== null && !inModelsList && indent <= topEntryIndent + 4) {
      if (!section && trimmed.startsWith('id:')) {
        section = detectSectionFromId(stripQuotes(trimmed.slice(3)));
      } else if (!section && trimmed.startsWith('name:')) {
        section = detectSectionFromPkgName(stripQuotes(trimmed.slice(5)));
      }
    }

    if (section === 'default-model') {
      const pm = trimmed.match(/^provider:\s*(.+)$/);
      if (pm) defaultProvider = cleanId(stripQuotes(pm[1]));
      const mm = trimmed.match(/^model:\s*(.+)$/);
      if (mm) defaultModel = cleanId(stripQuotes(mm[1]));
      const em = trimmed.match(/^reasoningEffort:\s*(.+)$/);
      if (em) {
        const val = stripQuotes(em[1]);
        if (val && val !== 'null' && val !== '~') defaultEffort = cleanId(val, 32).toLowerCase();
      }
      continue;
    }

    if (section === 'deepseek') {
      if (/^disabled:\s*true$/i.test(trimmed) || /^enabled:\s*false$/i.test(trimmed)) {
        deepseekEntryDisabled = true;
      }
      if (/^models:\s*\[\s*\]$/.test(trimmed)) {
        deepseekEntryDisabled = true;
      }
      continue;
    }

    if (section === 'pi-ai') {
      if (/^providers:\s*$/.test(trimmed)) {
        providersBlockIndent = indent;
        currentProviderIndent = -1;
        currentProviderId = '';
        inModelsList = false;
        currentModel = null;
        inReasoningEfforts = false;
        inInputList = false;
        continue;
      }

      if (providersBlockIndent >= 0) {
        // 识别 providers 下的直接子键 <providerId>:
        const isProvHeader = /^[A-Za-z0-9._-]+:\s*$/.test(trimmed)
          && !/^(?:compat|models|modelOverrides|retryPolicy|reasoningEfforts|input):\s*$/.test(trimmed);
        if (
          isProvHeader
          && indent > providersBlockIndent
          && (currentProviderIndent === -1 || indent === currentProviderIndent)
          && (!inModelsList || indent <= modelsIndent)
        ) {
          currentProviderIndent = indent;
          currentProviderId = cleanId(trimmed.slice(0, -1));
          inModelsList = false;
          modelsIndent = -1;
          modelItemIndent = -1;
          currentModel = null;
          inReasoningEfforts = false;
          inInputList = false;
          if (currentProviderId && !providersMap.has(currentProviderId)) {
            providersMap.set(currentProviderId, {
              id: currentProviderId,
              label: currentProviderId,
              thinkingFormat: null,
              disabled: false,
              explicitEmptyModels: false,
              models: [],
            });
          }
          continue;
        }
      }

      if (!currentProviderId) continue;
      const provObj = providersMap.get(currentProviderId);
      if (!provObj) continue;

      if (inModelsList && indent <= modelsIndent && !isDashItem) {
        inModelsList = false;
        currentModel = null;
        inReasoningEfforts = false;
        inInputList = false;
      }

      if (!inModelsList) {
        if (trimmed.startsWith('displayName:')) {
          const label = cleanId(stripQuotes(trimmed.slice('displayName:'.length)), 80);
          if (label) provObj.label = label;
        } else if (/^disabled:\s*true$/i.test(trimmed) || /^enabled:\s*false$/i.test(trimmed)) {
          provObj.disabled = true;
        } else if (trimmed.startsWith('thinkingFormat:')) {
          const tf = cleanId(stripQuotes(trimmed.slice('thinkingFormat:'.length)), 40);
          if (tf) provObj.thinkingFormat = tf;
        } else if (trimmed.startsWith('compat:')) {
          const tfInline = trimmed.match(/thinkingFormat:\s*([A-Za-z0-9_-]+)/);
          if (tfInline) provObj.thinkingFormat = cleanId(tfInline[1], 40);
        } else if (/^models:\s*\[\s*\]$/.test(trimmed)) {
          provObj.explicitEmptyModels = true;
          provObj.models = [];
        } else if (/^models:\s*$/.test(trimmed)) {
          inModelsList = true;
          modelsIndent = indent;
          modelItemIndent = -1;
          currentModel = null;
          inReasoningEfforts = false;
          inInputList = false;
        }
        continue;
      }

      // 处理 input 多行列表（例如 - text / - image）
      if (inInputList) {
        if (indent > inputIndent && isDashItem && currentModel) {
          const mod = stripQuotes(trimmed.slice(1)).toLowerCase();
          if ((mod === 'text' || mod === 'image') && !currentModel.input.includes(mod)) {
            currentModel.input.push(mod);
          }
          continue;
        }
        if (indent <= inputIndent && !(isDashItem && modelItemIndent >= 0 && indent > modelItemIndent)) {
          inInputList = false;
        } else if (isDashItem && modelItemIndent >= 0 && indent > modelItemIndent && currentModel) {
          const mod = stripQuotes(trimmed.slice(1)).toLowerCase();
          if ((mod === 'text' || mod === 'image') && !currentModel.input.includes(mod)) {
            currentModel.input.push(mod);
          }
          continue;
        }
      }

      if (inReasoningEfforts && indent <= reasoningEffortsIndent) {
        inReasoningEfforts = false;
      }

      if (inReasoningEfforts && currentModel && !isDashItem) {
        const em = trimmed.match(/^([A-Za-z0-9_-]+)\s*:/);
        if (em) {
          const effKey = em[1].toLowerCase();
          if (!currentModel.efforts.includes(effKey)) currentModel.efforts.push(effKey);
        }
        continue;
      }

      // models: 列表中的单个模型项 `- id: xxx`
      if (isDashItem && (modelItemIndent === -1 || indent === modelItemIndent)) {
        modelItemIndent = indent;
        inReasoningEfforts = false;
        inInputList = false;
        currentModel = {
          id: '',
          label: '',
          contextWindow: null,
          maxTokens: null,
          input: [],
          thinkingFormat: null,
          efforts: [],
          explicitReasoningFalse: false,
        };
        provObj.models.push(currentModel);
        const afterDash = trimmed === '-' ? '' : trimmed.slice(2).trim();
        const inlineId = afterDash.match(/^id:\s*(.+)$/);
        if (inlineId) {
          currentModel.id = cleanId(stripQuotes(inlineId[1]));
          currentModel.label = currentModel.id;
        }
        const inlineName = afterDash.match(/^name:[ \t]*(.+)$/);
        if (inlineName) {
          currentModel.label = cleanId(stripQuotes(inlineName[1]), 80);
        }
        continue;
      }

      if (currentModel) {
        const idMatch = trimmed.match(/^id:\s*(.+)$/);
        if (idMatch) {
          currentModel.id = cleanId(stripQuotes(idMatch[1]));
          if (!currentModel.label) currentModel.label = currentModel.id;
          continue;
        }
        if (trimmed.startsWith('name:')) {
          currentModel.label = cleanId(stripQuotes(trimmed.slice('name:'.length)), 80) || currentModel.id;
          continue;
        }
        const cwMatch = trimmed.match(/^contextWindow:\s*(\d+)/);
        if (cwMatch) {
          const n = Number(cwMatch[1]);
          if (Number.isSafeInteger(n) && n > 0) currentModel.contextWindow = n;
          continue;
        }
        const mtMatch = trimmed.match(/^maxTokens:\s*(\d+)/);
        if (mtMatch) {
          const n = Number(mtMatch[1]);
          if (Number.isSafeInteger(n) && n > 0) currentModel.maxTokens = n;
          continue;
        }
        if (trimmed.startsWith('thinkingFormat:')) {
          const tf = cleanId(stripQuotes(trimmed.slice('thinkingFormat:'.length)), 40);
          if (tf) currentModel.thinkingFormat = tf;
          continue;
        }
        if (trimmed.startsWith('input:')) {
          const rest = trimmed.slice('input:'.length).trim();
          if (!rest) {
            inInputList = true;
            inputIndent = indent;
          } else {
            const parsedInput = parseInlineBracketList(rest);
            if (parsedInput) currentModel.input = normalizeModalities(parsedInput);
          }
          continue;
        }
        if (trimmed.startsWith('reasoningEfforts:')) {
          const rest = trimmed.slice('reasoningEfforts:'.length).trim();
          if (!rest) {
            inReasoningEfforts = true;
            reasoningEffortsIndent = indent;
          } else if (/^false$/i.test(rest)) {
            currentModel.explicitReasoningFalse = true;
            currentModel.efforts = [];
          } else {
            const inlineEfforts = parseInlineBraceKeys(rest);
            if (inlineEfforts) {
              currentModel.efforts = canonicalizeEfforts(inlineEfforts);
            }
          }
        }
      }
    }
  }

  flushDeepseekSuppression();

  const providers = [];
  for (const prov of providersMap.values()) {
    const validModels = prov.models
      .filter((m) => Boolean(m.id))
      .map((m) => {
        const efforts = m.explicitReasoningFalse ? [] : canonicalizeEfforts(m.efforts);
        const hasEfforts = efforts.length > 0;
        const hasOff = efforts.includes('off') || efforts.includes('none');
        const hasNonOff = efforts.some((e) => e !== 'off' && e !== 'none');
        // cordis.patch.yml 为权威模型声明：未配置 reasoningEfforts 的模型均为原生极速非思考模型，不做正则误判！
        const supportsThinking = hasEfforts ? hasNonOff : false;
        const isReasoningOnly = hasEfforts ? (hasNonOff && !hasOff) : false;
        return {
          id: m.id,
          label: m.label || m.id,
          contextWindow: m.contextWindow || null,
          maxTokens: m.maxTokens || null,
          input: normalizeModalities(m.input),
          thinkingFormat: m.thinkingFormat || prov.thinkingFormat || null,
          supportsThinking,
          isReasoningOnly,
          efforts,
          fromPatch: true,
        };
      });

    if (prov.disabled || prov.explicitEmptyModels || validModels.length === 0) {
      suppressedSet.add(prov.id);
      continue;
    }

    providers.push({
      id: prov.id,
      label: prov.label || prov.id,
      thinkingFormat: prov.thinkingFormat || null,
      source: 'dsh-profile',
      models: validModels,
    });
  }

  return {
    defaultSelection: defaultProvider && defaultModel
      ? {
        provider: defaultProvider,
        model: defaultModel,
        ...(defaultEffort ? { reasoningEffort: defaultEffort } : {}),
      }
      : null,
    providers,
    suppressedProviders: Array.from(suppressedSet),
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
      const chatCand = nonReasoning.find((c) => c.id.toLowerCase().includes('flash') || c.id.toLowerCase().includes('chat'));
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
  return rawProviders
    .map((p) => ({
      id: String(p.id),
      label: String(p.label || p.id),
      source: String(p.source || 'dsh-runtime'),
      ...(p.thinkingFormat ? { thinkingFormat: String(p.thinkingFormat) } : {}),
      models: attachFastSiblings(
        (Array.isArray(p.models) ? p.models : [])
          .filter((m) => m && typeof m.id === 'string' && m.id.trim())
          .map((m) => ({
            id: String(m.id).trim(),
            label: String(m.label || m.name || m.id).trim(),
            contextWindow: Number.isSafeInteger(m.contextWindow) && m.contextWindow > 0 ? m.contextWindow : null,
            maxTokens: Number.isSafeInteger(m.maxTokens) && m.maxTokens > 0 ? m.maxTokens : null,
            input: normalizeModalities(m.input),
            ...(m.thinkingFormat ? { thinkingFormat: String(m.thinkingFormat) } : {}),
            supportsThinking: Boolean(m.supportsThinking),
            isReasoningOnly: Boolean(m.isReasoningOnly),
            efforts: canonicalizeEfforts(m.efforts),
          })),
      ),
    }))
    .filter((p) => p.models.length > 0);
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

  let currentThinking = 'off';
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

export function parseUnifiedConfigInput(rawInput, filename = '') {
  let obj = null;
  let formatDetected = 'unknown';

  if (rawInput && typeof rawInput === 'object' && !Array.isArray(rawInput)) {
    obj = rawInput;
  } else if (typeof rawInput === 'string') {
    const trimmed = rawInput.trim();
    if (!trimmed) {
      const err = new Error('配置内容为空，请上传有效的 JSON 或 cordis.patch.yml 文件。');
      err.code = 'EMPTY_CONFIG';
      throw err;
    }
    try {
      const parsedJson = JSON.parse(trimmed);
      if (parsedJson && typeof parsedJson === 'object' && !Array.isArray(parsedJson)) {
        obj = parsedJson;
      }
    } catch {
      obj = null;
    }

    if (!obj) {
      // 尝试按 cordis.patch.yml / YAML 解析
      const yamlRes = parseSafeProvidersFromPatchYaml(trimmed);
      if (yamlRes && (yamlRes.providers.length > 0 || yamlRes.defaultSelection)) {
        const firstProv = yamlRes.providers[0] || null;
        const firstModel = firstProv && firstProv.models && firstProv.models[0] ? firstProv.models[0] : null;
        const providerId = (yamlRes.defaultSelection && yamlRes.defaultSelection.provider) || (firstProv && firstProv.id) || '';
        const modelId = (yamlRes.defaultSelection && yamlRes.defaultSelection.model) || (firstModel && firstModel.id) || '';
        return {
          formatDetected: 'cordis-patch-yaml',
          llm: {
            providerPreset: 'custom',
            dshProviderId: providerId,
            providerName: (firstProv && firstProv.label) || providerId,
            baseURL: '',
            apiKey: '',
            model: modelId,
            models: firstProv && Array.isArray(firstProv.models)
              ? firstProv.models.map((m) => ({ id: m.id, name: m.label || m.id }))
              : (modelId ? [{ id: modelId, name: modelId }] : []),
            thinkingMode: 'off',
            thinkingFormat: (firstProv && firstProv.thinkingFormat) || '',
            savedKeysByPreset: {},
          },
          server: null,
          extraProviders: yamlRes.providers,
        };
      }
      const err = new Error(`无法解析配置文件${filename ? `（${filename}）` : ''}：请提供 dsh-trpg-config-v1 JSON、通用 { baseURL, apiKey, model } JSON 或 cordis.patch.yml。`);
      err.code = 'INVALID_CONFIG_FORMAT';
      throw err;
    }
  } else {
    const err = new Error('无效的配置输入。');
    err.code = 'INVALID_CONFIG_FORMAT';
    throw err;
  }

  // 格式 A：统一 dsh-trpg-config-v1
  if (obj.format === 'dsh-trpg-config-v1' || (obj.llm && typeof obj.llm === 'object')) {
    formatDetected = 'dsh-trpg-config-v1';
    const llm = obj.llm && typeof obj.llm === 'object' ? obj.llm : {};
    const srv = obj.server && typeof obj.server === 'object' ? obj.server : null;
    const providerId = cleanId(llm.dshProviderId || llm.providerId || llm.providerPreset || 'custom', 64);
    const modelId = cleanId(llm.model || llm.modelId || '', 120);
    const models = Array.isArray(llm.models)
      ? llm.models
        .filter((m) => m && (typeof m === 'string' || typeof m.id === 'string'))
        .map((m) => (typeof m === 'string' ? { id: cleanId(m, 120), name: cleanId(m, 120) } : { id: cleanId(m.id, 120), name: cleanId(m.name || m.label || m.id, 120) }))
        .filter((m) => m.id)
      : (modelId ? [{ id: modelId, name: modelId }] : []);
    const savedKeys = llm.savedKeysByPreset && typeof llm.savedKeysByPreset === 'object' && !Array.isArray(llm.savedKeysByPreset)
      ? Object.fromEntries(
        Object.entries(llm.savedKeysByPreset)
          .filter(([k, v]) => typeof k === 'string' && typeof v === 'string' && v.trim())
          .map(([k, v]) => [k.trim(), v.trim()]),
      )
      : {};
    const tMode = ['off', 'on', 'inherit'].includes(llm.thinkingMode) ? llm.thinkingMode : 'off';
    return {
      formatDetected,
      llm: {
        providerPreset: cleanId(llm.providerPreset || 'custom', 64) || 'custom',
        dshProviderId: cleanId(llm.dshProviderId || providerId, 64),
        providerName: cleanId(llm.providerName || llm.dshProviderId || providerId || '导入网关', 80),
        baseURL: typeof llm.baseURL === 'string' ? llm.baseURL.trim() : '',
        apiKey: typeof llm.apiKey === 'string' ? llm.apiKey.trim() : '',
        model: modelId,
        models,
        thinkingMode: tMode,
        reasoningEffort: typeof llm.reasoningEffort === 'string' ? llm.reasoningEffort.trim() : (tMode === 'off' ? 'off' : ''),
        thinkingFormat: cleanId(llm.thinkingFormat || '', 40),
        savedKeysByPreset: savedKeys,
      },
      server: srv ? {
        lanUrl: typeof srv.lanUrl === 'string' ? srv.lanUrl.trim() : '',
        publicUrl: typeof srv.publicUrl === 'string' ? srv.publicUrl.trim() : '',
        activeUrl: typeof srv.activeUrl === 'string' ? srv.activeUrl.trim() : (typeof srv.lanUrl === 'string' ? srv.lanUrl.trim() : ''),
      } : null,
      extraProviders: [],
    };
  }

  // 格式 B：扁平 { baseURL, apiKey, model } JSON
  if (obj.baseURL || obj.apiKey || obj.model || obj.modelId || obj.providerId) {
    formatDetected = 'flat-json';
    const providerId = cleanId(obj.dshProviderId || obj.providerId || obj.providerPreset || 'custom', 64) || 'custom';
    const modelId = cleanId(obj.model || obj.modelId || '', 120);
    const tMode = ['off', 'on', 'inherit'].includes(obj.thinkingMode) ? obj.thinkingMode : 'off';
    return {
      formatDetected,
      llm: {
        providerPreset: cleanId(obj.providerPreset || 'custom', 64) || 'custom',
        dshProviderId: providerId,
        providerName: cleanId(obj.providerName || providerId, 80),
        baseURL: typeof obj.baseURL === 'string' ? obj.baseURL.trim() : '',
        apiKey: typeof obj.apiKey === 'string' ? obj.apiKey.trim() : '',
        model: modelId,
        models: modelId ? [{ id: modelId, name: modelId }] : [],
        thinkingMode: tMode,
        reasoningEffort: tMode === 'off' ? 'off' : '',
        thinkingFormat: cleanId(obj.thinkingFormat || '', 40),
        savedKeysByPreset: {},
      },
      server: obj.serverUrl ? { activeUrl: String(obj.serverUrl).trim(), lanUrl: '', publicUrl: '' } : null,
      extraProviders: [],
    };
  }

  const err = new Error('JSON 中未找到可识别的 llm 或 model/baseURL/apiKey 字段。');
  err.code = 'INVALID_CONFIG_FORMAT';
  throw err;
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
  const importedConfigFile = path.join(dataDir, 'imported-config.json');

  function loadImportedMetaRaw() {
    try {
      const raw = JSON.parse(fs.readFileSync(importedConfigFile, 'utf8'));
      return raw && typeof raw === 'object' ? raw : null;
    } catch {
      return null;
    }
  }

  function loadImportedMetaPublic() {
    const raw = loadImportedMetaRaw();
    if (!raw || !raw.llm) return null;
    const llm = raw.llm;
    const savedKeys = llm.savedKeysByPreset && typeof llm.savedKeysByPreset === 'object' ? llm.savedKeysByPreset : {};
    return {
      format: 'dsh-trpg-config-v1',
      importedAt: raw.importedAt || '',
      providerPreset: llm.providerPreset || 'custom',
      dshProviderId: llm.dshProviderId || '',
      providerName: llm.providerName || llm.dshProviderId || '',
      baseURL: llm.baseURL || '',
      model: llm.model || '',
      models: Array.isArray(llm.models) ? llm.models : [],
      thinkingMode: llm.thinkingMode || 'off',
      thinkingFormat: llm.thinkingFormat || '',
      hasApiKey: Boolean(llm.apiKey && String(llm.apiKey).trim()),
      savedPresetsWithKey: Object.keys(savedKeys),
      server: raw.server || null,
    };
  }

  function importUnifiedConfig(rawInput, filename = '') {
    const parsed = parseUnifiedConfigInput(rawInput, filename);
    const llm = parsed.llm;
    const existingRaw = loadImportedMetaRaw();
    const prevSavedKeys = (existingRaw && existingRaw.llm && existingRaw.llm.savedKeysByPreset) || {};
    const mergedKeys = {
      ...prevSavedKeys,
      ...(llm.savedKeysByPreset || {}),
    };
    if (llm.apiKey) {
      const keySlot = llm.dshProviderId ? `dsh:${llm.dshProviderId}` : (llm.providerPreset || 'custom');
      mergedKeys[keySlot] = llm.apiKey;
    }
    const persisted = {
      format: 'dsh-trpg-config-v1',
      importedAt: new Date().toISOString(),
      llm: {
        ...llm,
        savedKeysByPreset: mergedKeys,
      },
      server: parsed.server || (existingRaw && existingRaw.server) || null,
    };
    fs.mkdirSync(dataDir, { recursive: true });
    atomicWriteJson(importedConfigFile, persisted);
    try { fs.chmodSync(importedConfigFile, 0o600); } catch { /* Windows ignores chmod */ }

    const saved = saveConfig({
      providerId: llm.dshProviderId || llm.providerPreset || '',
      modelId: llm.model || '',
      thinkingMode: llm.thinkingMode || 'off',
      reasoningEffort: llm.reasoningEffort || (llm.thinkingMode === 'off' ? 'off' : ''),
    });

    return {
      ok: true,
      formatDetected: parsed.formatDetected,
      saved,
      imported: loadImportedMetaPublic(),
      server: parsed.server,
    };
  }

  async function exportUnifiedConfig({ serverInfo = null, includeKeys = false } = {}) {
    const saved = loadSaved();
    const rawImp = loadImportedMetaRaw();
    const catalog = await discoverCatalog();
    const activeProvId = saved.providerId || (rawImp && rawImp.llm && rawImp.llm.dshProviderId) || (catalog.defaultModel && catalog.defaultModel.provider) || '';
    const activeModelId = saved.modelId || (rawImp && rawImp.llm && rawImp.llm.model) || (catalog.defaultModel && catalog.defaultModel.model) || '';
    const matchedProv = catalog.publicProviders.find((p) => p.id === activeProvId) || null;
    const exportedModels = matchedProv && Array.isArray(matchedProv.models) && matchedProv.models.length > 0
      ? matchedProv.models.map((m) => ({ id: m.id, name: m.label || m.id }))
      : (rawImp && rawImp.llm && Array.isArray(rawImp.llm.models) && rawImp.llm.models.length > 0
        ? rawImp.llm.models
        : (activeModelId ? [{ id: activeModelId, name: activeModelId }] : []));

    const out = {
      format: 'dsh-trpg-config-v1',
      exportedAt: new Date().toISOString(),
      llm: {
        providerPreset: (rawImp && rawImp.llm && rawImp.llm.providerPreset) || 'custom',
        dshProviderId: activeProvId,
        providerName: (matchedProv && matchedProv.label) || (rawImp && rawImp.llm && rawImp.llm.providerName) || activeProvId || 'DSH Provider',
        baseURL: (rawImp && rawImp.llm && rawImp.llm.baseURL) || '',
        ...(includeKeys && rawImp && rawImp.llm && rawImp.llm.apiKey ? { apiKey: rawImp.llm.apiKey } : {}),
        model: activeModelId,
        models: exportedModels,
        thinkingMode: saved.thinkingMode || 'off',
        thinkingFormat: (rawImp && rawImp.llm && rawImp.llm.thinkingFormat) || '',
        ...(includeKeys && rawImp && rawImp.llm && rawImp.llm.savedKeysByPreset ? { savedKeysByPreset: rawImp.llm.savedKeysByPreset } : {}),
      },
      server: {
        lanUrl: (serverInfo && serverInfo.lanUrl) || (rawImp && rawImp.server && rawImp.server.lanUrl) || '',
        publicUrl: (serverInfo && serverInfo.publicUrl) || (rawImp && rawImp.server && rawImp.server.publicUrl) || '',
        activeUrl: (serverInfo && serverInfo.serverUrl) || (rawImp && rawImp.server && rawImp.server.activeUrl) || '',
      },
    };
    return out;
  }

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
    const rawEffort = raw && typeof raw.reasoningEffort === 'string'
      ? cleanId(raw.reasoningEffort, 24).toLowerCase()
      : (thinkingMode === 'off' ? 'off' : '');
    return {
      providerId: cleanId(raw && raw.providerId ? raw.providerId : ''),
      modelId: cleanId(raw && raw.modelId ? raw.modelId : ''),
      thinkingMode,
      reasoningEffort: rawEffort,
    };
  }

  function saveConfig(input = {}) {
    const current = loadSaved();
    let requestedEffort = input.reasoningEffort !== undefined
      ? cleanId(String(input.reasoningEffort || ''), 24).toLowerCase()
      : current.reasoningEffort;

    let nextThinking = input.thinkingMode !== undefined
      ? String(input.thinkingMode).trim()
      : current.thinkingMode;

    if (input.reasoningEffort !== undefined && input.thinkingMode === undefined) {
      if (requestedEffort === 'off' || requestedEffort === 'none') {
        nextThinking = 'off';
      } else if (requestedEffort === 'inherit') {
        nextThinking = 'inherit';
        requestedEffort = '';
      } else if (requestedEffort) {
        nextThinking = 'on';
      }
    }

    if (!VALID_THINKING_MODES.has(nextThinking)) {
      const err = new Error('thinkingMode 只能是 off、on 或 inherit。');
      err.code = 'INVALID_THINKING_MODE';
      throw err;
    }

    if (nextThinking === 'off') {
      requestedEffort = 'off';
    } else if (nextThinking === 'inherit') {
      requestedEffort = '';
    } else if (nextThinking === 'on' && (!requestedEffort || requestedEffort === 'off' || requestedEffort === 'none')) {
      requestedEffort = 'high';
    }

    const providerId = input.providerId !== undefined ? cleanId(String(input.providerId)) : current.providerId;
    const modelId = input.modelId !== undefined ? cleanId(String(input.modelId)) : current.modelId;
    const next = {
      providerId: modelId ? providerId : (providerId || ''),
      modelId,
      thinkingMode: nextThinking,
      reasoningEffort: requestedEffort,
      updatedAt: new Date().toISOString(),
    };
    atomicWriteJson(configFile, next);
    return {
      providerId: next.providerId,
      modelId: next.modelId,
      thinkingMode: next.thinkingMode,
      reasoningEffort: next.reasoningEffort,
    };
  }

  function resolveDshRootCandidates() {
    if (typeof dshHomeDir === 'string' && dshHomeDir.trim()) {
      return [path.resolve(dshHomeDir.trim())];
    }
    const roots = [];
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
    const suppressedSet = new Set();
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
      // 优先读取 desktop profile，保证与桌面端一致
      entries.sort((a, b) => (a.name === 'desktop' ? -1 : (b.name === 'desktop' ? 1 : a.name.localeCompare(b.name))));
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const patchFile = path.join(profilesDir, entry.name, 'cordis.patch.yml');
        if (!fs.existsSync(patchFile)) continue;
        try {
          const parsed = parseSafeProvidersFromPatchYaml(fs.readFileSync(patchFile, 'utf8'));
          if (!patchDefault && parsed.defaultSelection) {
            patchDefault = parsed.defaultSelection;
          }
          for (const sup of parsed.suppressedProviders || []) {
            suppressedSet.add(sup);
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

    // 若某 provider 在有效列表中真的有模型，不屏蔽它
    for (const validId of mergedMap.keys()) {
      suppressedSet.delete(validId);
    }

    return {
      defaultSelection: patchDefault,
      providers: Array.from(mergedMap.values()),
      suppressedProviders: Array.from(suppressedSet),
    };
  }

  async function inspectModelReasoning(llm, providerId, modelId, fallbackHint = null) {
    let resolvedContextWindow = fallbackHint && fallbackHint.contextWindow ? fallbackHint.contextWindow : null;
    let resolvedMaxTokens = fallbackHint && fallbackHint.maxTokens ? fallbackHint.maxTokens : null;
    let resolvedInput = fallbackHint && Array.isArray(fallbackHint.input) ? normalizeModalities(fallbackHint.input) : ['text'];
    const resolvedThinkingFormat = (fallbackHint && fallbackHint.thinkingFormat) || null;

    if (llm && typeof llm.resolveModelInfo === 'function') {
      try {
        const info = await llm.resolveModelInfo(providerId, modelId);
        if (info) {
          if (info.context && Number.isSafeInteger(info.context.contextWindow) && info.context.contextWindow > 0) {
            resolvedContextWindow = info.context.contextWindow;
          }
          if (Number.isSafeInteger(info.defaultMaxTokens) && info.defaultMaxTokens > 0) {
            resolvedMaxTokens = info.defaultMaxTokens;
          }
          if (Array.isArray(info.inputModalities) && info.inputModalities.length > 0) {
            resolvedInput = normalizeModalities(info.inputModalities);
          }
          const reasoning = info.reasoning;
          if (reasoning && Array.isArray(reasoning.efforts) && reasoning.efforts.length > 0) {
            const efforts = canonicalizeEfforts(
              reasoning.efforts.map((e) => String(e && e.id !== undefined ? e.id : e).toLowerCase()),
            );
            const offEffort = efforts.find((e) => e === 'off' || e === 'none') || null;
            const nonOff = efforts.filter((e) => e !== 'off' && e !== 'none');
            const defaultEff = reasoning.defaultEffort ? String(reasoning.defaultEffort).toLowerCase() : '';
            const onEffort = (defaultEff && defaultEff !== 'off' && defaultEff !== 'none' ? defaultEff : null)
              || nonOff.find((e) => e === 'high' || e === 'medium' || e === 'low')
              || nonOff[0]
              || null;
            return {
              contextWindow: resolvedContextWindow,
              maxTokens: resolvedMaxTokens,
              input: resolvedInput,
              thinkingFormat: resolvedThinkingFormat,
              supportsThinking: nonOff.length > 0,
              isReasoningOnly: offEffort === null && nonOff.length > 0,
              offEffort,
              onEffort,
              efforts,
            };
          }
          // llm.resolveModelInfo 成功解析且无 reasoning：若 cordis.patch.yml 也没有声明 efforts，则为权威非思考极速模型
          if (!fallbackHint || !Array.isArray(fallbackHint.efforts) || fallbackHint.efforts.length === 0) {
            return {
              contextWindow: resolvedContextWindow,
              maxTokens: resolvedMaxTokens,
              input: resolvedInput,
              thinkingFormat: resolvedThinkingFormat,
              supportsThinking: false,
              isReasoningOnly: false,
              offEffort: null,
              onEffort: null,
              efforts: [],
            };
          }
        }
      } catch {
        // fall back to patch hints
      }
    }

    if (fallbackHint && fallbackHint.fromPatch) {
      const efforts = canonicalizeEfforts(fallbackHint.efforts || []);
      const offEffort = efforts.find((e) => e === 'off' || e === 'none') || null;
      const nonOff = efforts.filter((e) => e !== 'off' && e !== 'none');
      return {
        contextWindow: resolvedContextWindow,
        maxTokens: resolvedMaxTokens,
        input: resolvedInput,
        thinkingFormat: resolvedThinkingFormat,
        supportsThinking: nonOff.length > 0,
        isReasoningOnly: offEffort === null && nonOff.length > 0,
        offEffort,
        onEffort: nonOff.find((e) => e === 'high' || e === 'medium' || e === 'low') || nonOff[0] || null,
        efforts,
      };
    }

    if (fallbackHint && Array.isArray(fallbackHint.efforts) && fallbackHint.efforts.length > 0) {
      const efforts = canonicalizeEfforts(fallbackHint.efforts);
      const offEffort = efforts.find((e) => e === 'off' || e === 'none') || null;
      const nonOff = efforts.filter((e) => e !== 'off' && e !== 'none');
      return {
        contextWindow: resolvedContextWindow,
        maxTokens: resolvedMaxTokens,
        input: resolvedInput,
        thinkingFormat: resolvedThinkingFormat,
        supportsThinking: nonOff.length > 0,
        isReasoningOnly: offEffort === null && nonOff.length > 0,
        offEffort,
        onEffort: nonOff.find((e) => e === 'high' || e === 'medium' || e === 'low') || nonOff[0] || null,
        efforts,
      };
    }

    const isReasoningOnly = inferIsReasoningOnlyFromId(modelId);
    const supportsThinking = isReasoningOnly || inferSupportsThinkingFromId(modelId);
    return {
      contextWindow: resolvedContextWindow,
      maxTokens: resolvedMaxTokens,
      input: resolvedInput,
      thinkingFormat: resolvedThinkingFormat,
      supportsThinking,
      isReasoningOnly,
      offEffort: supportsThinking && !isReasoningOnly ? 'off' : null,
      onEffort: supportsThinking ? 'high' : null,
      efforts: supportsThinking ? (isReasoningOnly ? ['high'] : ['off', 'low', 'high']) : [],
    };
  }

  async function discoverCatalog(activeAgent = null) {
    const llm = getOptionalService(ctx, 'llm');
    const agentDefaultSvc = getOptionalService(ctx, 'agentDefaultModel');
    const patchInfo = readProfilePatchProviders();
    const patchByProvider = new Map(patchInfo.providers.map((p) => [p.id, p]));
    const suppressedSet = new Set(patchInfo.suppressedProviders || []);

    let defaultModel = null;
    if (agentDefaultSvc && typeof agentDefaultSvc.currentSelection === 'function') {
      try {
        const sel = agentDefaultSvc.currentSelection();
        if (sel && sel.provider && sel.model) {
          defaultModel = {
            provider: String(sel.provider),
            model: String(sel.model),
            ...(sel.reasoningEffort ? { reasoningEffort: String(sel.reasoningEffort) } : {}),
          };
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
        if (suppressedSet.has(pid) && !patchByProvider.has(pid)) continue;

        const patchProv = patchByProvider.get(pid);
        const label = (patchProv && patchProv.label && patchProv.label !== pid ? patchProv.label : '')
          || prov.name
          || configurableNames.get(pid)
          || pid;

        let listedModels = [];
        if (typeof llm.listModels === 'function') {
          try {
            listedModels = await llm.listModels(pid);
          } catch {
            listedModels = [];
          }
        }
        const modelEntries = [];
        const seenModels = new Set();

        for (const m of Array.isArray(listedModels) ? listedModels : []) {
          if (!m || typeof m.id !== 'string' || !m.id.trim()) continue;
          const mid = m.id.trim();
          if (seenModels.has(mid)) continue;
          seenModels.add(mid);
          const patchHint = patchProv ? patchProv.models.find((pm) => pm.id === mid) : null;
          const hintWithRuntime = {
            ...(patchHint || {}),
            ...(Array.isArray(m.inputModalities) ? { input: m.inputModalities } : {}),
            ...(Number.isSafeInteger(m.contextWindow) ? { contextWindow: m.contextWindow } : {}),
            ...(Number.isSafeInteger(m.maxTokens) ? { maxTokens: m.maxTokens } : {}),
          };
          const caps = await inspectModelReasoning(llm, pid, mid, patchHint ? { ...hintWithRuntime, fromPatch: true } : hintWithRuntime);
          modelEntries.push({
            id: mid,
            label: m.name || (patchHint && patchHint.label) || mid,
            contextWindow: caps.contextWindow,
            maxTokens: caps.maxTokens,
            input: caps.input,
            thinkingFormat: caps.thinkingFormat || (patchProv && patchProv.thinkingFormat) || null,
            supportsThinking: caps.supportsThinking,
            isReasoningOnly: caps.isReasoningOnly,
            offEffort: caps.offEffort,
            onEffort: caps.onEffort,
            efforts: caps.efforts,
          });
        }

        if (patchProv) {
          for (const pm of patchProv.models) {
            if (!seenModels.has(pm.id)) {
              seenModels.add(pm.id);
              const caps = await inspectModelReasoning(llm, pid, pm.id, pm);
              modelEntries.push({
                id: pm.id,
                label: pm.label || pm.id,
                contextWindow: caps.contextWindow,
                maxTokens: caps.maxTokens,
                input: caps.input,
                thinkingFormat: caps.thinkingFormat || patchProv.thinkingFormat || null,
                supportsThinking: caps.supportsThinking,
                isReasoningOnly: caps.isReasoningOnly,
                offEffort: caps.offEffort,
                onEffort: caps.onEffort,
                efforts: caps.efforts,
              });
            }
          }
        }

        if (modelEntries.length > 0) {
          providerMap.set(pid, {
            id: pid,
            label,
            thinkingFormat: (patchProv && patchProv.thinkingFormat) || null,
            source: 'dsh-runtime',
            models: modelEntries,
          });
        }
      }
    }

    // 合并 cordis.patch.yml 中尚未出现在 runtime 列表里的有效供应商
    for (const patchProv of patchInfo.providers) {
      if (!providerMap.has(patchProv.id) && !suppressedSet.has(patchProv.id)) {
        const mappedModels = [];
        for (const pm of patchProv.models) {
          const caps = await inspectModelReasoning(llm, patchProv.id, pm.id, pm);
          mappedModels.push({
            id: pm.id,
            label: pm.label || pm.id,
            contextWindow: caps.contextWindow,
            maxTokens: caps.maxTokens,
            input: caps.input,
            thinkingFormat: caps.thinkingFormat || patchProv.thinkingFormat || null,
            supportsThinking: caps.supportsThinking,
            isReasoningOnly: caps.isReasoningOnly,
            offEffort: caps.offEffort,
            onEffort: caps.onEffort,
            efforts: caps.efforts,
          });
        }
        if (mappedModels.length > 0) {
          providerMap.set(patchProv.id, {
            id: patchProv.id,
            label: patchProv.label || configurableNames.get(patchProv.id) || patchProv.id,
            thinkingFormat: patchProv.thinkingFormat || null,
            source: 'dsh-profile',
            models: mappedModels,
          });
        }
      }
    }

    // 确保 defaultModel 与当前活跃会话所选模型出现在列表中（除非该 provider 被显式禁用且无此模型）
    const agentState = readAgentModelState(activeAgent);
    for (const extra of [
      defaultModel,
      agentState.currentProvider && agentState.currentModel
        ? { provider: agentState.currentProvider, model: agentState.currentModel }
        : null,
    ]) {
      if (!extra || !extra.provider || !extra.model) continue;
      if (suppressedSet.has(extra.provider) && (!defaultModel || extra.provider !== defaultModel.provider)) continue;
      if (!providerMap.has(extra.provider)) {
        const caps = await inspectModelReasoning(llm, extra.provider, extra.model, null);
        providerMap.set(extra.provider, {
          id: extra.provider,
          label: configurableNames.get(extra.provider) || extra.provider,
          source: 'dsh-session',
          models: [{
            id: extra.model,
            label: extra.model,
            contextWindow: caps.contextWindow,
            maxTokens: caps.maxTokens,
            input: caps.input,
            thinkingFormat: caps.thinkingFormat,
            supportsThinking: caps.supportsThinking,
            isReasoningOnly: caps.isReasoningOnly,
            offEffort: caps.offEffort,
            onEffort: caps.onEffort,
            efforts: caps.efforts,
          }],
        });
      } else {
        const prov = providerMap.get(extra.provider);
        if (!prov.models.some((m) => m.id === extra.model)) {
          const caps = await inspectModelReasoning(llm, extra.provider, extra.model, null);
          prov.models.push({
            id: extra.model,
            label: extra.model,
            contextWindow: caps.contextWindow,
            maxTokens: caps.maxTokens,
            input: caps.input,
            thinkingFormat: caps.thinkingFormat,
            supportsThinking: caps.supportsThinking,
            isReasoningOnly: caps.isReasoningOnly,
            offEffort: caps.offEffort,
            onEffort: caps.onEffort,
            efforts: caps.efforts,
          });
        }
      }
    }

    return {
      defaultModel,
      suppressedProviders: Array.from(suppressedSet),
      internalProviders: Array.from(providerMap.values()),
      publicProviders: sanitizeProviderList(Array.from(providerMap.values())),
    };
  }

  /**
   * 在唤醒 AI GM 前，将跑团模型配置与思考档位（默认关闭思考 off）同步应用到活跃 DSH 会话 Agent。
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

    let targetProvider = saved.providerId || (catalog.defaultModel && catalog.defaultModel.provider) || beforeState.currentProvider || '';
    if (saved.providerId) {
      targetProvider = saved.providerId;
    } else if (beforeState.currentProvider && !catalog.suppressedProviders.includes(beforeState.currentProvider)) {
      targetProvider = beforeState.currentProvider;
    }

    let targetModel = saved.modelId;
    if (!targetModel) {
      if (saved.providerId && saved.providerId !== beforeState.currentProvider) {
        const provEntry = catalog.internalProviders.find((p) => p.id === saved.providerId);
        targetModel = (provEntry && provEntry.models[0] && provEntry.models[0].id) || '';
      } else if (beforeState.currentModel && beforeState.currentProvider === targetProvider) {
        targetModel = beforeState.currentModel;
      } else {
        targetModel = (catalog.defaultModel && catalog.defaultModel.model) || beforeState.currentModel || '';
      }
    }
    if (!targetProvider && targetModel) {
      const owning = catalog.internalProviders.find((p) => p.models.some((m) => m.id === targetModel));
      if (owning) targetProvider = owning.id;
    }

    if (!saved.providerId && !saved.modelId && saved.thinkingMode === 'inherit') {
      return {
        applied: true,
        mode: 'inherit',
        saved,
        activeSession: { ...beforeState, applied: true },
      };
    }

    const provEntry = catalog.internalProviders.find((p) => p.id === targetProvider);
    const pubProvEntry = catalog.publicProviders.find((p) => p.id === targetProvider);
    let modelMeta = provEntry ? provEntry.models.find((m) => m.id === targetModel) : null;
    const pubModelMeta = pubProvEntry ? pubProvEntry.models.find((m) => m.id === targetModel) : null;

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
      ? await inspectModelReasoning(llm, targetProvider, targetModel, modelMeta ? { ...modelMeta, fromPatch: true } : null)
      : { supportsThinking: false, isReasoningOnly: false, offEffort: null, onEffort: null, efforts: [] };

    let desiredEffort;
    if (saved.thinkingMode === 'off') {
      if (caps.isReasoningOnly || (!caps.supportsThinking && (!caps.efforts || caps.efforts.length === 0))) {
        // 原生非思考极速模型或纯推理模型：省略 reasoningEffort，避免 UNSUPPORTED_REASONING_EFFORT
        desiredEffort = undefined;
      } else {
        desiredEffort = caps.offEffort || 'off';
      }
    } else if (saved.thinkingMode === 'on') {
      if (!caps.supportsThinking && (!caps.efforts || caps.efforts.length === 0)) {
        desiredEffort = undefined;
      } else if (saved.reasoningEffort && saved.reasoningEffort !== 'off' && (!caps.efforts.length || caps.efforts.includes(saved.reasoningEffort))) {
        desiredEffort = saved.reasoningEffort;
      } else {
        desiredEffort = caps.onEffort || 'high';
      }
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

    const importedPub = loadImportedMetaPublic();
    if (importedPub && importedPub.dshProviderId && Array.isArray(importedPub.models) && importedPub.models.length > 0) {
      const existing = catalog.publicProviders.find((p) => p.id === importedPub.dshProviderId);
      if (!existing) {
        catalog.publicProviders.push({
          id: importedPub.dshProviderId,
          label: importedPub.providerName || importedPub.dshProviderId,
          models: importedPub.models.map((m) => ({
            id: m.id,
            label: m.name || m.id,
            supportsThinking: false,
            isReasoningOnly: false,
            efforts: [],
          })),
        });
      }
    }

    return {
      ok: true,
      saved,
      imported: importedPub,
      defaultModel: catalog.defaultModel,
      suppressedProviders: catalog.suppressedProviders,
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
    importUnifiedConfig,
    exportUnifiedConfig,
    discoverCatalog,
    applyModelAndThinkingConfig,
    getFullStatus,
  };
}
