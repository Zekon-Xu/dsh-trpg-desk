/**
 * Standalone Multi-Provider LLM Client, DeepSeek Official Helper &
 * Autonomous Multi-Step Tool-Calling AI GM Agent Runner.
 *
 * Uses `bridge.js` (`corsFreeRequest` / `corsFreeStreamLines`) so inside the
 * Android APK all HTTP & SSE traffic goes through `java.net.HttpURLConnection`
 * with 100% ZERO WebView CORS or Mixed-Content restrictions!
 */
import { corsFreeRequest, corsFreeStreamLines, openExternalUrl, storageGetJson, storageSetJson } from './bridge.js';
import { DirectorMod, TRPG_GM_TOOLS, buildGmStatusText, executeStandaloneGmTool } from './standalone-engine.js';

const LLM_CONFIG_STORAGE_KEY = 'standalone_llm_config_v2';
export const DEEPSEEK_OFFICIAL_KEYS_URL = 'https://platform.deepseek.com/api_keys';
export const DEEPSEEK_OFFICIAL_BALANCE_URL = 'https://api.deepseek.com/user/balance';

export const PROVIDER_PRESETS = [
  {
    id: 'deepseek',
    label: 'DeepSeek 官方开放平台',
    badge: '官方直连 · 支持查余额',
    baseUrl: 'https://api.deepseek.com/v1',
    defaultModel: 'deepseek-chat',
    fastModel: 'deepseek-chat',
    reasoningModel: 'deepseek-reasoner',
    models: [
      { id: 'deepseek-chat', label: 'deepseek-chat (V3 · 极速跑团推荐)', isReasoner: false },
      { id: 'deepseek-reasoner', label: 'deepseek-reasoner (R1 · 深度思考较慢)', isReasoner: true },
    ],
    supportsThinkingParam: true,
    supportsOfficialBalance: true,
  },
  {
    id: 'siliconflow',
    label: '硅基流动 SiliconFlow',
    badge: '高速聚合',
    baseUrl: 'https://api.siliconflow.cn/v1',
    defaultModel: 'deepseek-ai/DeepSeek-V3',
    fastModel: 'deepseek-ai/DeepSeek-V3',
    reasoningModel: 'deepseek-ai/DeepSeek-R1',
    models: [
      { id: 'deepseek-ai/DeepSeek-V3', label: 'DeepSeek-V3 (极速非思考)', isReasoner: false },
      { id: 'Qwen/Qwen2.5-72B-Instruct', label: 'Qwen2.5-72B-Instruct', isReasoner: false },
      { id: 'deepseek-ai/DeepSeek-R1', label: 'DeepSeek-R1 (深度思考)', isReasoner: true },
    ],
    supportsThinkingParam: false,
    supportsOfficialBalance: false,
  },
  {
    id: 'volcengine',
    label: '火山方舟 Volcengine',
    badge: '字节云接口',
    baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
    defaultModel: 'deepseek-v3-250324',
    fastModel: 'deepseek-v3-250324',
    reasoningModel: 'deepseek-r1-250120',
    models: [
      { id: 'deepseek-v3-250324', label: 'deepseek-v3-250324 (极速跑团)', isReasoner: false },
      { id: 'deepseek-r1-250120', label: 'deepseek-r1-250120 (深度思考)', isReasoner: true },
    ],
    supportsThinkingParam: true,
    supportsOfficialBalance: false,
  },
  {
    id: 'dashscope',
    label: '阿里云百炼 DashScope',
    badge: '通义/DeepSeek',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    defaultModel: 'deepseek-v3',
    fastModel: 'deepseek-v3',
    reasoningModel: 'deepseek-r1',
    models: [
      { id: 'deepseek-v3', label: 'deepseek-v3 (极速跑团)', isReasoner: false },
      { id: 'qwen-max', label: 'qwen-max', isReasoner: false },
      { id: 'qwen-plus', label: 'qwen-plus', isReasoner: false },
    ],
    supportsThinkingParam: false,
    supportsOfficialBalance: false,
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    badge: '全球多模型',
    baseUrl: 'https://openrouter.ai/api/v1',
    defaultModel: 'deepseek/deepseek-chat-v3-0324',
    fastModel: 'deepseek/deepseek-chat-v3-0324',
    reasoningModel: 'deepseek/deepseek-r1',
    models: [
      { id: 'deepseek/deepseek-chat-v3-0324', label: 'DeepSeek V3 0324', isReasoner: false },
      { id: 'anthropic/claude-3.7-sonnet', label: 'Claude 3.7 Sonnet', isReasoner: false },
      { id: 'google/gemini-2.5-pro-preview', label: 'Gemini 2.5 Pro', isReasoner: false },
    ],
    supportsThinkingParam: false,
    supportsOfficialBalance: false,
  },
  {
    id: 'moonshot',
    label: 'Moonshot Kimi',
    badge: '长文本剧情',
    baseUrl: 'https://api.moonshot.cn/v1',
    defaultModel: 'kimi-k2-0711-preview',
    fastModel: 'kimi-k2-0711-preview',
    reasoningModel: 'kimi-k2-0711-preview',
    models: [
      { id: 'kimi-k2-0711-preview', label: 'kimi-k2-0711-preview', isReasoner: false },
      { id: 'moonshot-v1-32k', label: 'moonshot-v1-32k', isReasoner: false },
    ],
    supportsThinkingParam: false,
    supportsOfficialBalance: false,
  },
  {
    id: 'custom',
    label: '自定义 OpenAI 兼容 / 局域网 Ollama',
    badge: '支持本地大模型',
    baseUrl: 'http://198.51.100.10:11434/v1',
    defaultModel: 'qwen2.5:14b',
    fastModel: 'qwen2.5:14b',
    reasoningModel: 'qwen2.5:14b',
    models: [
      { id: 'qwen2.5:14b', label: 'qwen2.5:14b (Ollama 示例)', isReasoner: false },
    ],
    supportsThinkingParam: false,
    supportsOfficialBalance: false,
  },
];

export function getDefaultLlmConfig() {
  return {
    providerId: 'deepseek',
    baseUrl: 'https://api.deepseek.com/v1',
    apiKey: '',
    model: 'deepseek-chat',
    // Default ON: ⚡ 关闭深度思考（极速跑团模式）
    disableThinking: true,
    temperature: 0.85,
    maxToolRounds: 8,
  };
}

export function loadLlmConfig() {
  const saved = storageGetJson(LLM_CONFIG_STORAGE_KEY, null);
  const base = getDefaultLlmConfig();
  if (!saved || typeof saved !== 'object') return base;
  return {
    ...base,
    ...saved,
    disableThinking: saved.disableThinking !== undefined ? Boolean(saved.disableThinking) : true,
  };
}

export function saveLlmConfig(patch = {}) {
  const current = loadLlmConfig();
  const next = {
    ...current,
    ...patch,
  };
  if (patch.providerId && !patch.baseUrl) {
    const preset = PROVIDER_PRESETS.find((p) => p.id === patch.providerId);
    if (preset) {
      next.baseUrl = preset.baseUrl;
      next.model = patch.model || preset.defaultModel;
    }
  }
  next.baseUrl = String(next.baseUrl || 'https://api.deepseek.com/v1').trim().replace(/\/+$/, '');
  next.model = String(next.model || 'deepseek-chat').trim();
  next.disableThinking = Boolean(next.disableThinking);
  storageSetJson(LLM_CONFIG_STORAGE_KEY, next);
  return next;
}

export function openDeepSeekPlatformConsole() {
  return openExternalUrl(DEEPSEEK_OFFICIAL_KEYS_URL);
}

/**
 * Resolves effective model & request body options applying `⚡ 关闭深度思考（极速跑团模式）`.
 */
export function resolveEffectiveModelAndThinking(llmConfig) {
  const cfg = { ...getDefaultLlmConfig(), ...(llmConfig || {}) };
  const preset = PROVIDER_PRESETS.find((p) => p.id === cfg.providerId) || null;
  let effectiveModel = cfg.model || preset?.defaultModel || 'deepseek-chat';
  let extraBody = {};

  if (cfg.disableThinking) {
    if (effectiveModel === 'deepseek-reasoner') {
      effectiveModel = 'deepseek-chat';
    } else if (effectiveModel === 'deepseek-ai/DeepSeek-R1') {
      effectiveModel = 'deepseek-ai/DeepSeek-V3';
    } else if (preset && effectiveModel === preset.reasoningModel && preset.fastModel) {
      effectiveModel = preset.fastModel;
    }
    if (preset?.supportsThinkingParam || /api\.deepseek\.com|volces\.com/i.test(cfg.baseUrl)) {
      extraBody = { thinking: { type: 'disabled' } };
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
  const overview = buildGmStatusText(state, 'overview');
  const fw = state.worldFramework;
  const fwNote = fw && Array.isArray(fw.attributesSchema)
    ? `【当前世界专属属性维度】${fw.attributesSchema.map((a) => `${a.label}(${a.key})`).join('、')}｜状态条：${(fw.vitalsSchema || []).map((v) => v.label).join('、')}`
    : '';

  return [
    '你是《TRPG Desk · 跑团台独立版 v2.0》的内置自主 AI 跑团主持人（GM）。你拥有直接读写跑团台持久存档的工具：`trpg_status`、`trpg_roll`、`trpg_update`。',
    '',
    '【正式跑团剧场发言与群像互动规范】',
    '1. 叙事正文与 `scene.context` 请采用富有画面感的正式跑团剧场格式：',
    '   - `【GM 场面】` 描绘环境光影、危机压迫感与局势变化；',
    '   - `【角色名 · 神态/动作】「鲜活角色台词」` 赋予在场每位同伴独特的性格声线与自主行动！',
    '2. 在场同伴绝不是沉默背景板！每次调用 `trpg_update` (`action="scene"`) 时，请同时填写 `partyBeats` 数组（记录在场同伴本拍的自主微行动、吐槽、援护、争执或私下暗示），并在 `choices` 中至少留出 1~2 项能与同伴互动/配合/试探的行动选项。',
    '3. 严格遵守【迷雾底牌法则】：同伴未解锁的 `hiddenSecrets[].truth` 严禁在剧情和选项中直接剧透白给，只能通过微表情与 `hint` 埋下伏笔；只有当玩家成功试探/调查突破时，才调用 `trpg_update` (`action="reveal"`) 正式揭晓！',
    '4. 每次推进剧情时：',
    '   - 若遇到需要掷骰检定的高风险行动且当前为手动检定模式 (`manual`)，请调用 `trpg_roll` 发起 `pendingRoll`，然后立即停在掷骰前的悬念瞬间，等待玩家亲手点击掷骰！',
    '   - 若无需等待掷骰（或已收到玩家掷骰结果），请先调用 `trpg_update` 更新角色状态/好感记忆/线索/结局收敛度，并**务必调用一次 `trpg_update` (`action="scene"`) 写入最新场景、剧场 `context`、`partyBeats` 以及 3~5 个 `choices` 与等长 `choiceContexts`**，最后在对话流输出生动的本拍剧场演出正文。',
    '',
    directorRules,
    fwNote,
    '',
    '【当前存档实时快照】',
    overview,
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * Executes a single streaming (or JSON fallback) chat completion call and reconstructs
 * assistant `content`, `reasoning_content`, and `tool_calls`.
 */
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
    // Handle full non-streaming ChatCompletion response fallback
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

  let rawUnparsedLines = [];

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
    // Transparent fallback if strict OpenAI-compatible proxy rejects `thinking` parameter
    if (
      err &&
      err.status === 400 &&
      extraBody &&
      Object.keys(extraBody).length > 0 &&
      /thinking|unknown|unrecognized|extra/i.test(String(err.message || err.rawBody || ''))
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
    // Attempt extracting JSON object substring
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

/**
 * Runs the full Autonomous Multi-Step Tool-Calling AI GM Agent Loop right on the phone!
 */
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

    // Refresh system prompt snapshot so subsequent rounds see updated state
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
