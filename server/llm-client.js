/**
 * Zero-Dependency Server-Side LLM Config Store, Balance Checker & Streaming OpenAI/DeepSeek Client.
 * - Persists server LLM configuration in `DATA_DIR/server-llm.json` (never committed to Git).
 * - Masks API keys as `sk-****xxxx` in all public responses (zero secret leakage).
 * - Defaults `thinkingMode` to `"off"` (极速跑团模式) so TRPG beats respond rapidly.
 * - Supports both SSE (`text/event-stream`) and standard JSON OpenAI-compatible `chat/completions` + `tool_calls`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { randomInt } from 'node:crypto';

export const PROVIDER_PRESETS = [
  {
    id: 'deepseek',
    label: 'DeepSeek 官方开放平台',
    baseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
    requiresApiKey: true,
    supportsBalance: true,
    portalUrl: 'https://platform.deepseek.com/api_keys',
    models: [
      { id: 'deepseek-chat', label: 'DeepSeek-V3 Chat（推荐 · 极速无思考延迟）', isReasoningOnly: false },
      { id: 'deepseek-reasoner', label: 'DeepSeek-R1 Reasoner（深度推演 · 较慢）', isReasoningOnly: true },
    ],
  },
  {
    id: 'siliconflow',
    label: '硅基流动 SiliconFlow',
    baseUrl: 'https://api.siliconflow.cn/v1',
    defaultModel: 'deepseek-ai/DeepSeek-V3',
    requiresApiKey: true,
    supportsBalance: false,
    portalUrl: 'https://cloud.siliconflow.cn/',
    models: [
      { id: 'deepseek-ai/DeepSeek-V3', label: 'DeepSeek-V3（极速对话）', isReasoningOnly: false },
      { id: 'Qwen/Qwen2.5-72B-Instruct', label: 'Qwen2.5-72B-Instruct', isReasoningOnly: false },
      { id: 'deepseek-ai/DeepSeek-R1', label: 'DeepSeek-R1（推理）', isReasoningOnly: true },
    ],
  },
  {
    id: 'volcengine',
    label: '火山方舟 Volcengine',
    baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
    defaultModel: 'deepseek-v3-250324',
    requiresApiKey: true,
    supportsBalance: false,
    models: [
      { id: 'deepseek-v3-250324', label: 'DeepSeek-V3（火山节点）', isReasoningOnly: false },
      { id: 'deepseek-r1-250120', label: 'DeepSeek-R1（火山节点）', isReasoningOnly: true },
    ],
  },
  {
    id: 'dashscope',
    label: '阿里云百炼 DashScope',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    defaultModel: 'deepseek-v3',
    requiresApiKey: true,
    supportsBalance: false,
    models: [
      { id: 'deepseek-v3', label: 'DeepSeek-V3（百炼兼容）', isReasoningOnly: false },
      { id: 'qwen-max', label: '通义千问 Qwen-Max', isReasoningOnly: false },
      { id: 'qwen-plus', label: '通义千问 Qwen-Plus', isReasoningOnly: false },
    ],
  },
  {
    id: 'openrouter',
    label: 'OpenRouter 多模型聚合',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'deepseek/deepseek-chat-v3-0324',
    requiresApiKey: true,
    supportsBalance: false,
    models: [
      { id: 'deepseek/deepseek-chat-v3-0324', label: 'DeepSeek V3 0324', isReasoningOnly: false },
      { id: 'google/gemini-2.5-flash', label: 'Gemini 2.5 Flash', isReasoningOnly: false },
      { id: 'anthropic/claude-3.7-sonnet', label: 'Claude 3.7 Sonnet', isReasoningOnly: false },
    ],
  },
  {
    id: 'moonshot',
    label: 'Moonshot Kimi',
    baseUrl: 'https://api.moonshot.cn/v1',
    defaultModel: 'kimi-k2-0711-preview',
    requiresApiKey: true,
    supportsBalance: false,
    models: [
      { id: 'kimi-k2-0711-preview', label: 'Kimi K2', isReasoningOnly: false },
      { id: 'moonshot-v1-32k', label: 'Moonshot v1 32K', isReasoningOnly: false },
    ],
  },
  {
    id: 'ollama',
    label: '本地 / 局域网 Ollama · LM Studio',
    baseUrl: 'http://127.0.0.1:11434/v1',
    defaultModel: 'qwen2.5:14b',
    requiresApiKey: false,
    supportsBalance: false,
    models: [
      { id: 'qwen2.5:14b', label: 'Qwen 2.5 14B (Local)', isReasoningOnly: false },
      { id: 'llama3.1:8b', label: 'Llama 3.1 8B (Local)', isReasoningOnly: false },
    ],
  },
  {
    id: 'custom',
    label: '自定义 OpenAI 兼容接口',
    baseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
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
  return `sk-****${tail}`;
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

export class LlmConfigStore {
  constructor(dataDir) {
    this.dataDir = path.resolve(dataDir || './data');
    this.filePath = path.join(this.dataDir, 'server-llm.json');
    this.config = this._load();
  }

  _defaultConfig() {
    return {
      providerPreset: 'deepseek',
      baseUrl: 'https://api.deepseek.com/v1',
      apiKey: '',
      model: 'deepseek-chat',
      thinkingMode: 'off', // Default OFF for instant TRPG response
      temperature: 0.85,
      maxTokens: 4096,
      updatedAt: new Date().toISOString(),
    };
  }

  _load() {
    const base = this._defaultConfig();
    try {
      if (fs.existsSync(this.filePath)) {
        const parsed = JSON.parse(fs.readFileSync(this.filePath, 'utf8'));
        if (parsed && typeof parsed === 'object') {
          return this._normalize(parsed, base);
        }
      }
    } catch {
      // Fallback to default config
    }
    return base;
  }

  _normalize(raw, previous) {
    const presetId = typeof raw.providerPreset === 'string' && raw.providerPreset.trim()
      ? raw.providerPreset.trim()
      : (previous.providerPreset || 'deepseek');
    const matchedPreset = PROVIDER_PRESETS.find((p) => p.id === presetId) || PROVIDER_PRESETS[0];

    const baseUrl = normalizeBaseUrl(raw.baseUrl || previous.baseUrl || matchedPreset.baseUrl);
    const model = typeof raw.model === 'string' && raw.model.trim()
      ? raw.model.trim().slice(0, 120)
      : (previous.model || matchedPreset.defaultModel || 'deepseek-chat');
    const thinkingMode = raw.thinkingMode === 'on' ? 'on' : 'off';

    const tempNum = Number(raw.temperature);
    const temperature = Number.isFinite(tempNum) ? Math.max(0, Math.min(2, tempNum)) : (previous.temperature ?? 0.85);
    const maxTokNum = Number(raw.maxTokens);
    const maxTokens = Number.isInteger(maxTokNum) && maxTokNum >= 256 && maxTokNum <= 32768
      ? maxTokNum
      : (previous.maxTokens ?? 4096);

    let apiKey = previous.apiKey || '';
    if (raw.clearApiKey === true) {
      apiKey = '';
    } else if (typeof raw.apiKey === 'string') {
      const candidate = raw.apiKey.trim();
      if (candidate && !candidate.includes('****')) {
        apiKey = candidate;
      }
    }

    return {
      providerPreset: presetId,
      baseUrl,
      apiKey,
      model,
      thinkingMode,
      temperature,
      maxTokens,
      updatedAt: new Date().toISOString(),
    };
  }

  getEffectiveConfig(override = null) {
    const current = { ...this.config };
    if (!current.apiKey) {
      const envKey = process.env.DEEPSEEK_API_KEY || process.env.OPENAI_API_KEY || '';
      if (envKey.trim()) current.apiKey = envKey.trim();
    }
    if (override && typeof override === 'object') {
      if (typeof override.providerPreset === 'string' && override.providerPreset.trim()) {
        current.providerPreset = override.providerPreset.trim();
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
    }
    return current;
  }

  getPublicConfig() {
    const eff = this.getEffectiveConfig();
    return {
      providerPreset: eff.providerPreset,
      baseUrl: eff.baseUrl,
      model: eff.model,
      thinkingMode: eff.thinkingMode,
      temperature: eff.temperature,
      maxTokens: eff.maxTokens,
      hasApiKey: Boolean(eff.apiKey),
      apiKeyMasked: maskApiKey(eff.apiKey),
      updatedAt: this.config.updatedAt,
    };
  }

  updateConfig(patch = {}) {
    this.config = this._normalize(patch, this.config);
    safeWriteJson(this.filePath, this.config);
    return this.getPublicConfig();
  }
}

/**
 * Resolve non-thinking model substitution when `thinkingMode === "off"`.
 */
export function resolveModelForThinkingMode(model, thinkingMode) {
  const m = String(model || 'deepseek-chat').trim();
  if (thinkingMode !== 'off') return { effectiveModel: m, switchedReasoner: false };

  // Automatic fast-chat sibling mapping when user turns off Deep Thinking
  if (m === 'deepseek-reasoner') {
    return { effectiveModel: 'deepseek-chat', switchedReasoner: true };
  }
  if (/deepseek-ai\/DeepSeek-R1$/i.test(m)) {
    return { effectiveModel: 'deepseek-ai/DeepSeek-V3', switchedReasoner: true };
  }
  return { effectiveModel: m, switchedReasoner: false };
}

/**
 * Query DeepSeek Official `/user/balance` API (or local mock server equivalent).
 */
export async function queryDeepSeekBalance(llmConfig) {
  const apiKey = typeof llmConfig.apiKey === 'string' ? llmConfig.apiKey.trim() : '';
  if (!apiKey) {
    const err = new Error('尚未配置 DeepSeek API Key，请先在模型配置中填入密钥。');
    err.status = 400;
    err.code = 'API_KEY_MISSING';
    throw err;
  }

  let balanceUrl = 'https://api.deepseek.com/user/balance';
  if (llmConfig.baseUrl) {
    try {
      const parsed = new URL(normalizeBaseUrl(llmConfig.baseUrl));
      // Use custom host if pointing to DeepSeek or a local test mock
      if (parsed.hostname.includes('deepseek.com') || parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost') {
        const cleanPath = parsed.pathname.replace(/\/v1$/i, '').replace(/\/+$/, '');
        balanceUrl = `${parsed.origin}${cleanPath}/user/balance`;
      }
    } catch {
      // Keep official URL
    }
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
  try {
    data = await res.json();
  } catch {
    data = null;
  }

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
 * Execute one OpenAI / DeepSeek compatible `POST /chat/completions` turn (streaming SSE or JSON),
 * returning assistant text + accumulated `tool_calls`.
 */
export async function streamChatCompletion(llmConfig, options = {}) {
  const preset = PROVIDER_PRESETS.find((p) => p.id === llmConfig.providerPreset);
  const requiresKey = preset ? preset.requiresApiKey !== false : true;
  const baseUrl = normalizeBaseUrl(llmConfig.baseUrl);
  const isLocalHost = /^https?:\/\/(?:127\.0\.0\.1|localhost|192\.168\.|10\.|172\.)/i.test(baseUrl);

  if (requiresKey && !isLocalHost && !llmConfig.apiKey) {
    const err = new Error('服务端尚未配置大模型 API Key，请点击顶部「⚙ 模型与引擎配置」填入 DeepSeek 或兼容接口密钥。');
    err.status = 400;
    err.code = 'LLM_KEY_REQUIRED';
    throw err;
  }

  const { effectiveModel } = resolveModelForThinkingMode(llmConfig.model, llmConfig.thinkingMode);
  const endpoint = `${baseUrl}/chat/completions`;

  const buildPayload = (includeThinkingField) => {
    const body = {
      model: effectiveModel,
      messages: options.messages || [],
      stream: options.stream !== false,
      temperature: llmConfig.temperature ?? 0.85,
      max_tokens: llmConfig.maxTokens ?? 4096,
    };
    if (Array.isArray(options.tools) && options.tools.length > 0) {
      body.tools = options.tools;
      body.tool_choice = options.toolChoice || 'auto';
    }
    if (includeThinkingField && llmConfig.thinkingMode === 'off') {
      body.thinking = { type: 'disabled' };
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

  // Only send explicit `thinking: { type: "disabled" }` to hybrid endpoints that support it;
  // `deepseek-chat` on official DeepSeek is natively non-thinking, avoiding unnecessary retries.
  const tryWithThinkingParam =
    llmConfig.thinkingMode === 'off'
    && !baseUrl.includes('api.deepseek.com')
    && /(?:v3-25|qwen3|glm-4\.5|doubao|seed)/i.test(effectiveModel);

  let res = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(buildPayload(tryWithThinkingParam)),
    signal: options.signal,
  });

  if (!res.ok && res.status === 400 && tryWithThinkingParam) {
    res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(buildPayload(false)),
      signal: options.signal,
    });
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

  // Case 1: Standard non-streaming JSON response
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

  // Case 2: Streaming Server-Sent Events (SSE)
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
    if (!trimmed || trimmed.startsWith(':')) return;
    if (!trimmed.startsWith('data:')) return;
    const dataStr = trimmed.slice(5).trim();
    if (!dataStr || dataStr === '[DONE]') return;

    let chunk;
    try {
      chunk = JSON.parse(dataStr);
    } catch {
      return;
    }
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
          if (typeof tc.function.name === 'string') {
            acc.function.name += tc.function.name;
          }
          if (typeof tc.function.arguments === 'string') {
            acc.function.arguments += tc.function.arguments;
          }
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
