/**
 * 跑团台 · 持久规则引擎（骰式判定、角色/场景/线索/日志与选择记录）
 * 纯 Node 模块：读取/写入存档 JSON、掷骰、应用状态变更、生成状态摘要。
 * 不依赖宿主框架包，方便单测，也方便面板与联机桥通过 HTTP 读写同一份存档。
 */
import fs from 'node:fs';
import path from 'node:path';
import { randomInt } from 'node:crypto';

const MAX_DICE = 24;
const MAX_SIDES = 1000;
const MAX_ABS_CONSTANT = 5000;
const MAX_ROLL_LOG = 400;
const RENAME_FALLBACK_CODES = new Set(['EPERM', 'EXDEV', 'EACCES', 'ENOSYS', 'EBUSY']);

/**
 * Android Bionic / FUSE 兼容的同目录原子文本写入：
 * 绝不使用硬链接系统调用；若 fs.renameSync 在沙盒/FUSE 文件系统上返回 EPERM/EXDEV/EACCES/ENOSYS，
 * 自动回退到 copyFileSync + unlinkSync（必要时直接覆盖写入）。
 */
export function atomicWriteText(targetPath, content, options = {}) {
  const dir = path.dirname(targetPath);
  fs.mkdirSync(dir, { recursive: true });
  if (options.keepBackup === true && fs.existsSync(targetPath)) {
    try {
      fs.copyFileSync(targetPath, `${targetPath}.bak`);
    } catch {
      // 备份失败不影响主文件写入
    }
  }
  const tempPath = path.join(
    dir,
    `.${path.basename(targetPath)}.${process.pid}.${Date.now()}.${randomInt(1000, 9999)}.tmp`,
  );
  fs.writeFileSync(tempPath, content, 'utf8');
  const renameFn = typeof options.renameSync === 'function' ? options.renameSync : fs.renameSync;
  try {
    renameFn(tempPath, targetPath);
  } catch (err) {
    if (err && (RENAME_FALLBACK_CODES.has(err.code) || options.renameSync)) {
      try {
        fs.copyFileSync(tempPath, targetPath);
      } catch {
        fs.writeFileSync(targetPath, content, 'utf8');
      } finally {
        try { fs.unlinkSync(tempPath); } catch { /* ignore */ }
      }
    } else {
      try { fs.unlinkSync(tempPath); } catch { /* ignore */ }
      throw err;
    }
  }
}

export function atomicWriteJson(targetPath, value, options = {}) {
  atomicWriteText(targetPath, `${JSON.stringify(value, null, 2)}\n`, options);
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function nowIso() {
  return new Date().toISOString();
}

function getMaxSeq(entries) {
  let max = 0;
  if (Array.isArray(entries)) {
    for (const entry of entries) {
      const n = Number(entry && entry.seq);
      if (Number.isFinite(n) && n > max) max = n;
    }
  }
  return max;
}

/* -------------------------------------------------------------------------- */
/* 存档读写                                                                     */
/* -------------------------------------------------------------------------- */

export function readState(statePath) {
  let raw;
  try {
    raw = fs.readFileSync(statePath, 'utf8');
  } catch (error) {
    if (error && error.code === 'ENOENT') {
      const missing = new Error(`还没有找到跑团存档：${statePath}`);
      missing.code = 'STATE_MISSING';
      throw missing;
    }
    const unreadable = new Error(`读不了跑团存档：${error && error.message ? error.message : error}`);
    unreadable.code = 'STATE_UNREADABLE';
    throw unreadable;
  }
  let state;
  try {
    state = JSON.parse(raw);
  } catch (error) {
    const corrupt = new Error(`跑团存档不是合法 JSON：${error && error.message ? error.message : error}`);
    corrupt.code = 'STATE_CORRUPT';
    throw corrupt;
  }
  if (!state || typeof state !== 'object' || Array.isArray(state)) {
    const invalid = new Error('跑团存档的顶层必须是一个对象。');
    invalid.code = 'STATE_INVALID';
    throw invalid;
  }
  return state;
}

export function writeExactState(statePath, state) {
  const next = {
    ...state,
    revision: Number.isInteger(state.revision) ? state.revision : 0,
    updatedAt: state.updatedAt || nowIso(),
  };
  atomicWriteJson(statePath, next, { keepBackup: true });
  return next;
}

export function writeState(statePath, state) {
  const next = {
    ...state,
    revision: (Number.isInteger(state.revision) ? state.revision : 0) + 1,
    updatedAt: nowIso(),
  };
  return writeExactState(statePath, next);
}

/* -------------------------------------------------------------------------- */
/* 骰子                                                                         */
/* -------------------------------------------------------------------------- */

/**
 * 解析骰式：1d20+5、2d6+2、1d20+1d4+3、d20、3 等。
 * 返回 { raw, terms }，terms = [{sign, kind:'dice', count, sides} | {sign, kind:'const', value}]
 */
export function parseNotation(input) {
  if (typeof input !== 'string') throw new Error('骰式必须是字符串，例如 1d20+5。');
  const raw = input.trim().toLowerCase().replace(/\s+/g, '');
  if (!raw) throw new Error('骰式不能为空。');
  if (!/^[+-]?(?:(?:\d*)d\d+|\d+)(?:[+-](?:(?:\d*)d\d+|\d+))*$/.test(raw)) {
    throw new Error(`看不懂这个骰式：${input}。请用类似 1d20+5 或 2d6+2 的写法。`);
  }
  const tokens = raw.match(/[+-]?[^+-]+/g) || [];
  const terms = tokens.map((token) => {
    let sign = 1;
    let body = token;
    if (body[0] === '+') body = body.slice(1);
    else if (body[0] === '-') {
      sign = -1;
      body = body.slice(1);
    }
    if (body.includes('d')) {
      const [countPart, sidesPart] = body.split('d');
      const count = countPart === '' ? 1 : Number(countPart);
      const sides = Number(sidesPart);
      if (!Number.isInteger(count) || count < 1 || count > MAX_DICE) {
        throw new Error(`骰子数量必须在 1 到 ${MAX_DICE} 之间：${token}`);
      }
      if (!Number.isInteger(sides) || sides < 2 || sides > MAX_SIDES) {
        throw new Error(`骰子面数必须在 2 到 ${MAX_SIDES} 之间：${token}`);
      }
      return { sign, kind: 'dice', count, sides };
    }
    const value = Number(body);
    if (!Number.isInteger(value) || Math.abs(value) > MAX_ABS_CONSTANT) {
      throw new Error(`修正值必须是 ${MAX_ABS_CONSTANT} 以内的整数：${token}`);
    }
    return { sign, kind: 'const', value };
  });
  if (terms.length === 0) throw new Error('骰式不能为空。');
  return { raw, terms };
}

function termSum(terms) {
  let sum = 0;
  for (const term of terms) {
    if (term.kind === 'const') sum += term.sign * term.value;
  }
  return sum;
}

function signed(value) {
  return value < 0 ? `-${Math.abs(value)}` : `+${value}`;
}

/**
 * 掷一次骰。mode: normal | advantage | disadvantage
 * 优势/劣势只适用于单个 1d20（可带固定修正）的检定式。
 */
export function rollExpression(expression, mode = 'normal') {
  const { raw, terms } = parseNotation(expression);
  const normalizedMode = String(mode || 'normal').toLowerCase();
  if (!['normal', 'advantage', 'disadvantage'].includes(normalizedMode)) {
    throw new Error('mode 只能是 normal、advantage 或 disadvantage。');
  }

  if (normalizedMode !== 'normal') {
    const d20Terms = terms.filter((t) => t.kind === 'dice' && t.sides === 20 && t.count === 1);
    const otherDice = terms.filter((t) => t.kind === 'dice' && !(t.sides === 20 && t.count === 1));
    if (d20Terms.length !== 1 || otherDice.length > 0) {
      throw new Error('优势/劣势只支持单个 1d20 加固定修正的检定式（例如 1d20+5），不能混别的骰子。');
    }
    const a = randomInt(1, 21);
    const b = randomInt(1, 21);
    const chosen = normalizedMode === 'advantage' ? Math.max(a, b) : Math.min(a, b);
    const modifier = termSum(terms);
    const total = chosen + modifier;
    const label = normalizedMode === 'advantage' ? '优势' : '劣势';
    const modText = modifier === 0 ? '' : ` ${signed(modifier)}`;
    return {
      expression: raw,
      mode: normalizedMode,
      total,
      natural: chosen,
      critical: chosen === 20,
      fumble: chosen === 1,
      detail: `${label} 1d20 [${a}, ${b}] 取 ${chosen}${modText} = ${total}`,
    };
  }

  let total = 0;
  let natural = null;
  const pieces = [];
  for (const term of terms) {
    if (term.kind === 'const') {
      total += term.sign * term.value;
      pieces.push(`${signed(term.sign * term.value)}`);
      continue;
    }
    const rolls = Array.from({ length: term.count }, () => randomInt(1, term.sides + 1));
    const sum = rolls.reduce((acc, n) => acc + n, 0);
    total += term.sign * sum;
    const rollsText = rolls.length === 1 ? `${rolls[0]}` : `[${rolls.join(',')}]`;
    pieces.push(`${term.sign < 0 ? '-' : ''}${term.count}d${term.sides}(${rollsText})`);
    if (term.count === 1 && term.sides === 20) natural = rolls[0];
  }
  return {
    expression: raw,
    mode: 'normal',
    total,
    natural,
    critical: natural === 20,
    fumble: natural === 1,
    detail: `${raw} → ${pieces.join(' ')} = ${total}`,
  };
}

export function rollAndRecord(statePath, args = {}) {
  const state = readState(statePath);
  const expression = args.expression;
  if (typeof expression !== 'string' || !expression.trim()) {
    throw new Error('必须提供 expression，例如 1d20+5。');
  }
  const rolled = rollExpression(expression, args.mode || 'normal');
  const dc = Number.isFinite(args.dc) ? Math.trunc(args.dc) : null;
  let success = null;
  if (dc !== null) {
    if (rolled.natural === 20) success = true;
    else if (rolled.natural === 1) success = false;
    else success = rolled.total >= dc;
  }
  const rolls = Array.isArray(state.rolls) ? state.rolls : [];
  const seq = getMaxSeq(rolls) + 1;
  const actor = typeof args.actor === 'string' && args.actor.trim()
    ? args.actor.trim()
    : (state.player && state.player.name) || '主角';
  const label = typeof args.label === 'string' && args.label.trim() ? args.label.trim() : '检定';
  const entry = {
    id: `roll-${String(seq).padStart(3, '0')}`,
    seq,
    actor,
    label,
    expression: rolled.expression,
    mode: rolled.mode,
    total: rolled.total,
    detail: rolled.detail,
    natural: rolled.natural,
    critical: rolled.critical,
    fumble: rolled.fumble,
    dc,
    success,
    time: nowIso(),
  };
  rolls.push(entry);
  if (rolls.length > MAX_ROLL_LOG) state.rolls = rolls.slice(-MAX_ROLL_LOG);
  else state.rolls = rolls;
  const next = writeState(statePath, state);
  return { entry, revision: next.revision, state: next };
}

/* -------------------------------------------------------------------------- */
/* 状态更新                                                                     */
/* -------------------------------------------------------------------------- */

function requireString(args, key) {
  if (typeof args[key] !== 'string' || !args[key].trim()) {
    throw new Error(`action=${args.action} 需要非空的 ${key} 字段。`);
  }
  return args[key].trim();
}

function findActor(state, query) {
  if (typeof query !== 'string' || !query.trim()) {
    throw new Error('action=character 需要 actor：pc（主角），或队伍中的角色名 / id。');
  }
  const needle = query.trim().toLowerCase();
  const candidates = [];
  if (state.player) {
    candidates.push({
      actor: state.player,
      aliases: ['pc', 'player', '主角', state.player.name, state.player.id, state.player.role, state.player.title].filter(Boolean),
    });
  }
  for (const member of Array.isArray(state.party) ? state.party : []) {
    candidates.push({ actor: member, aliases: [member.id, member.name, member.role, member.title].filter(Boolean) });
  }
  for (const candidate of candidates) {
    for (const alias of candidate.aliases) {
      if (typeof alias === 'string' && alias.toLowerCase() === needle) return candidate.actor;
    }
  }
  if (needle.length >= 2) {
    for (const candidate of candidates) {
      const name = String(candidate.actor.name || '').toLowerCase();
      if (name.includes(needle) || needle.includes(name)) return candidate.actor;
    }
  }
  throw new Error(`找不到角色「${query}」。可用：pc（主角），或队伍中的角色名 / id。`);
}

function toNumber(value, field) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`${field} 必须是数字。`);
  }
  return value;
}

function toInt(value, field) {
  return Math.trunc(toNumber(value, field));
}

function addRollSummary(entry) {
  const verdict = entry.success === null
    ? ''
    : entry.success
      ? (entry.critical ? '｜大成！' : '｜成功')
      : (entry.fumble ? '｜翻车……' : '｜失败');
  const dcText = entry.dc === null ? '' : `｜DC ${entry.dc}`;
  return `🎲 ${entry.actor} · ${entry.label}\n${entry.detail}${dcText}${verdict}`;
}

function applyCharacter(state, args) {
  const rulesTemplate = state && state.flags && typeof state.flags.rulesTemplate === 'string'
    ? state.flags.rulesTemplate
    : '';
  const actorQuery = typeof args.actor === 'string' && args.actor.trim()
    ? args.actor.trim()
    : (args.create === true ? 'pc' : '');
  const isProtagonistQuery = ['pc', 'player', '主角'].includes(actorQuery.toLowerCase());

  if (!state.player && args.create === true && (isProtagonistQuery || !actorQuery)) {
    const createdName = typeof args.name === 'string' && args.name.trim() ? args.name.trim() : '主角';
    const base = {
      id: 'pc',
      name: createdName,
      role: typeof args.role === 'string' ? args.role.trim() : '',
      path: typeof args.path === 'string' ? args.path.trim() : '',
      realm: typeof args.realm === 'string' ? args.realm.trim() : '',
      school: typeof args.school === 'string' ? args.school.trim() : '',
      status: '正常',
      conditions: [],
      abilities: [],
      items: [],
      skills: [],
      tags: [],
    };
    if (rulesTemplate !== 'narrative' && rulesTemplate !== 'custom-bars') {
      base.hp = 10;
      base.maxHp = 10;
    }
    state.player = base;
  } else if (state.player && args.create === true && actorQuery && !isProtagonistQuery) {
    let existing = null;
    try {
      existing = findActor(state, actorQuery);
    } catch {
      existing = null;
    }
    if (!existing) {
      if (!Array.isArray(state.party)) state.party = [];
      const nextIdx = state.party.length + 1;
      const safePartyId = actorQuery.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) || `ally-${nextIdx}`;
      const memberName = typeof args.name === 'string' && args.name.trim() ? args.name.trim() : actorQuery;
      const member = {
        id: state.party.some((m) => m && m.id === safePartyId) ? `ally-${nextIdx}-${Date.now().toString(36)}` : safePartyId,
        name: memberName,
        role: typeof args.role === 'string' ? args.role.trim() : '',
        path: typeof args.path === 'string' ? args.path.trim() : '',
        realm: typeof args.realm === 'string' ? args.realm.trim() : '',
        school: typeof args.school === 'string' ? args.school.trim() : '',
        status: '正常',
        conditions: [],
        abilities: [],
        items: [],
        skills: [],
        tags: [],
      };
      if (rulesTemplate !== 'narrative' && rulesTemplate !== 'custom-bars') {
        member.hp = 10;
        member.maxHp = 10;
      }
      state.party.push(member);
    }
  }

  const actor = findActor(state, actorQuery);
  const before = { hp: actor.hp, qi: actor.qi };
  for (const field of ['maxHp', 'maxQi', 'guard', 'resolve']) {
    if (typeof args[field] === 'number') actor[field] = toInt(args[field], field);
  }
  if (typeof args.hp === 'number') actor.hp = toInt(args.hp, 'hp');
  if (typeof args.hpDelta === 'number') actor.hp = (Number(actor.hp) || 0) + toInt(args.hpDelta, 'hpDelta');
  if (typeof args.qi === 'number') actor.qi = toInt(args.qi, 'qi');
  if (typeof args.qiDelta === 'number') actor.qi = (Number(actor.qi) || 0) + toInt(args.qiDelta, 'qiDelta');

  if (typeof actor.maxHp === 'number' && typeof actor.hp === 'number') actor.hp = clamp(Number(actor.hp) || 0, 0, actor.maxHp);
  if (typeof actor.maxQi === 'number' && typeof actor.qi === 'number') actor.qi = clamp(Number(actor.qi) || 0, 0, actor.maxQi);
  if (typeof args.realm === 'string' && args.realm.trim()) actor.realm = args.realm.trim();
  else if (state.player === actor && typeof args.realm === 'string') actor.realm = '';
  if (typeof args.status === 'string' && args.status.trim()) actor.status = args.status.trim();
  if (typeof args.note === 'string') actor.note = args.note;
  if (Array.isArray(args.conditions)) actor.conditions = args.conditions.map(String);
  if (Array.isArray(args.pages)) actor.pages = args.pages.map(String);
  if (Array.isArray(args.tags)) actor.tags = args.tags.map(String).filter(Boolean);
  if (Array.isArray(args.skills)) actor.skills = args.skills.map(String).filter(Boolean);
  if (Array.isArray(args.customStats)) {
    actor.customStats = args.customStats
      .filter((item) => item && typeof item === 'object' && typeof item.label === 'string' && Number.isFinite(Number(item.value)))
      .map((item) => ({
        label: item.label.trim(),
        value: Number(item.value),
        ...(Number.isFinite(Number(item.max)) ? { max: Number(item.max) } : {}),
        ...(item.hp === true ? { hp: true } : {}),
      }))
      .filter((item) => item.label);
  }
  if (typeof args.name === 'string' && args.name.trim()) actor.name = args.name.trim();
  if (typeof args.role === 'string' && args.role.trim()) actor.role = args.role.trim();
  if (typeof args.path === 'string' && args.path.trim()) actor.path = args.path.trim();
  if (typeof args.school === 'string' && args.school.trim()) actor.school = args.school.trim();
  if (typeof args.quote === 'string') actor.quote = args.quote;

  if (typeof args.addItem === 'string' && args.addItem.trim()) {
    if (!Array.isArray(actor.items)) actor.items = [];
    if (!actor.items.includes(args.addItem.trim())) actor.items.push(args.addItem.trim());
  }
  if (typeof args.removeItem === 'string' && args.removeItem.trim()) {
    if (Array.isArray(actor.items)) actor.items = actor.items.filter((item) => item !== args.removeItem.trim());
  }

  const parts = [];
  if (before.hp !== actor.hp) parts.push(`生命 ${before.hp ?? '—'}→${actor.hp}`);
  if (before.qi !== actor.qi) parts.push(`精力 ${before.qi ?? '—'}→${actor.qi}`);
  if (args.addItem) parts.push(`获得 ${args.addItem}`);
  if (args.removeItem) parts.push(`移除 ${args.removeItem}`);
  if (args.conditions !== undefined) parts.push(`状态 ${JSON.stringify(actor.conditions || [])}`);
  if (args.status !== undefined) parts.push(`处境 ${actor.status}`);
  return {
    actor: actor.name,
    message: parts.length ? parts.join('；') : '已更新角色卡。',
  };
}

export function applyUpdate(statePath, args = {}) {
  if (!args || typeof args !== 'object' || Array.isArray(args)) throw new Error('参数必须是一个对象。');
  const action = args.action;
  if (typeof action !== 'string') throw new Error('缺少 action。');
  const state = readState(statePath);
  let message = '';
  let extra = {};

  if (action === 'log') {
    const text = requireString(args, 'text');
    if (!Array.isArray(state.log)) state.log = [];
    const seq = getMaxSeq(state.log) + 1;
    const entry = {
      seq,
      kind: typeof args.kind === 'string' && args.kind.trim() ? args.kind.trim() : 'note',
      title: typeof args.title === 'string' ? args.title.trim() : '',
      text,
      time: nowIso(),
    };
    state.log.push(entry);
    message = `已记入战报 #${seq}。`;
    extra = { logSeq: seq };
  } else if (action === 'scene') {
    const scene = state.scene && typeof state.scene === 'object' ? state.scene : {};
    if (args.id !== undefined) scene.id = String(args.id);
    if (args.act !== undefined) scene.act = String(args.act);
    if (args.title !== undefined) scene.title = String(args.title);
    if (args.summary !== undefined) scene.summary = String(args.summary);
    if (args.goal !== undefined) scene.goal = String(args.goal);
    if (args.state !== undefined) scene.state = String(args.state);
    if (Array.isArray(args.choices)) scene.choices = args.choices.map(String);
    else scene.choices = [];
    if (args.selectionMode !== undefined) {
      const mode = String(args.selectionMode);
      if (mode !== 'single' && mode !== 'multiple') {
        throw new Error('selectionMode 只能是 single（单选）或 multiple（多选）。');
      }
      scene.selectionMode = mode;
    } else if (scene.selectionMode !== 'multiple' && scene.selectionMode !== 'single') {
      scene.selectionMode = 'single';
    }
    if (scene.choices.length > 7) {
      throw new Error('choices 最多 7 个选项。');
    }
    if (scene.choices.length > 0) {
      if (typeof args.context !== 'string' || !args.context.trim()) {
        throw new Error('action=scene 传了非空 choices 时，必须同时传 context——这组选项对应的完整上下文。');
      }
      if (
        !Array.isArray(args.choiceContexts)
        || args.choiceContexts.length !== scene.choices.length
        || args.choiceContexts.some((entry) => typeof entry !== 'string' || !entry.trim())
      ) {
        throw new Error('action=scene 传了非空 choices 时，必须同时传等长的 choiceContexts，逐项说明这个选项的依据。');
      }
    }
    if (typeof args.context === 'string') scene.context = args.context;
    if (Array.isArray(args.choiceContexts)) {
      if (args.choiceContexts.length !== scene.choices.length) {
        throw new Error('choiceContexts 的长度必须与 choices 相同。');
      }
      scene.choiceContexts = args.choiceContexts.map(String);
    } else {
      scene.choiceContexts = [];
    }
    state.scene = scene;
    if (state.campaign && state.campaign.status === 'draft') {
      state.campaign.status = 'playing';
      state.campaign.statusLabel = '进行中';
    }
    delete state.pendingChoice;
    message = `当前场景已更新：${scene.title || scene.id || '未命名场景'}${scene.choices && scene.choices.length ? `（${scene.choices.length} 个选项${scene.selectionMode === 'multiple' ? '，可多选' : '，单选'}）` : ''}。`;
    extra = { sceneId: scene.id || null };
  } else if (action === 'character') {
    const result = applyCharacter(state, args);
    message = `已更新 ${result.actor}：${result.message}`;
  } else if (action === 'clue') {
    const title = requireString(args, 'title');
    const detail = requireString(args, 'detail');
    if (!Array.isArray(state.clues)) state.clues = [];
    let clue = state.clues.find((c) => c && c.title === title);
    const updated = Boolean(clue);
    if (!clue) {
      const nextNumber = getMaxSeq(state.clues.map((_c, i) => ({ seq: i + 1 }))) + 1;
      clue = { id: `clue-${String(nextNumber).padStart(2, '0')}`, title, detail, status: '线索', foundAt: '' };
      state.clues.push(clue);
    } else {
      clue.detail = detail;
    }
    if (typeof args.status === 'string' && args.status.trim()) clue.status = args.status.trim();
    message = updated ? `线索「${title}」已更新。` : `线索「${title}」已记入线索簿。`;
    extra = { clueId: clue.id, updated };
  } else if (action === 'clock') {
    if (!state.clock || typeof state.clock !== 'object') state.clock = { label: '倒计时', value: 0, max: 4, note: '' };
    const c = state.clock;
    if (typeof args.max === 'number') c.max = Math.max(0, toInt(args.max, 'max'));
    if (typeof args.label === 'string' && args.label.trim()) c.label = args.label.trim();
    if (typeof args.note === 'string') c.note = args.note;
    if (typeof args.value === 'number') c.value = toInt(args.value, 'value');
    else if (typeof args.delta === 'number') c.value = (Number(c.value) || 0) + toInt(args.delta, 'delta');
    if (typeof c.max === 'number' && c.max > 0) c.value = clamp(Number(c.value) || 0, 0, c.max);
    message = `倒计时「${c.label}」= ${c.value}/${c.max}。`;
    extra = { value: c.value, max: c.max };
  } else if (action === 'flag') {
    const key = requireString(args, 'key');
    if (!state.flags || typeof state.flags !== 'object') state.flags = {};
    state.flags[key] = args.value === undefined ? null : args.value;
    message = `已记录旗标 ${key}。`;
  } else if (action === 'ending') {
    delete state.pendingChoice;
    state.campaign = state.campaign && typeof state.campaign === 'object' ? state.campaign : {};
    state.campaign.status = 'finished';
    state.campaign.statusLabel = '已完结';
    state.ending = {
      title: typeof args.title === 'string' ? args.title.trim() : '本话完结',
      text: typeof args.text === 'string' ? args.text.trim() : '',
      time: nowIso(),
    };
    if (!Array.isArray(state.log)) state.log = [];
    const seq = getMaxSeq(state.log) + 1;
    state.log.push({
      seq,
      kind: 'ending',
      title: state.ending.title,
      text: state.ending.text || '本话完结。',
      time: nowIso(),
    });
    message = '本话已标记为完结。';
  } else {
    throw new Error(`不支持的 action：${action}。可用：log、scene、character、clue、clock、flag、ending。`);
  }

  const next = writeState(statePath, state);
  return { revision: next.revision, message, state: next, ...extra };
}

/**
 * 记录玩家通过对话选项或插件页点选的一次选择，并把 choiceHistory 写进存档。
 * 插件页的 POST /dsh-trpg/choose 会用它；对话或联机结算也可复用。
 */
export function recordChoice(statePath, input = {}) {
  const state = readState(statePath);
  const scene = state.scene || {};
  const choices = Array.isArray(scene.choices) ? scene.choices : [];
  const selectionMode = scene.selectionMode === 'multiple' ? 'multiple' : 'single';

  let rawIndexes = Array.isArray(input.indexes) ? input.indexes.slice() : [];
  if (rawIndexes.length === 0 && input.index !== undefined && input.index !== null) rawIndexes = [input.index];
  const indexes = rawIndexes.map((value) => Number(value));
  if (indexes.some((value) => !Number.isInteger(value) || value < 0 || value >= choices.length)) {
    const invalid = new Error('这个选项已经不在当前场景里了。');
    invalid.code = 'CHOICE_STALE';
    throw invalid;
  }
  if (new Set(indexes).size !== indexes.length) {
    const duplicate = new Error('同一个选项选了两次，请重新选择。');
    duplicate.code = 'CHOICE_DUPLICATE';
    throw duplicate;
  }
  if (input.revision !== undefined && Number(input.revision) !== state.revision) {
    const stale = new Error('选项已经更新，请刷新面板后再选。');
    stale.code = 'CHOICE_STALE';
    throw stale;
  }
  if (selectionMode === 'single' && indexes.length > 1) {
    const singleOnly = new Error('这一拍只能选一个选项。');
    singleOnly.code = 'CHOICE_MODE_SINGLE';
    throw singleOnly;
  }
  if (Array.isArray(input.texts)) {
    const mismatch = input.texts.length !== indexes.length
      || indexes.some((index, position) => input.texts[position] !== choices[index]);
    if (mismatch) {
      const stale = new Error('选项内容已经更新，请刷新面板后再选。');
      stale.code = 'CHOICE_STALE';
      throw stale;
    }
  } else if (typeof input.text === 'string' && indexes.length === 1 && input.text !== choices[indexes[0]]) {
    const stale = new Error('选项内容已经更新，请刷新面板后再选。');
    stale.code = 'CHOICE_STALE';
    throw stale;
  }
  const custom = typeof input.custom === 'string' ? input.custom.trim() : '';
  if (custom.length > 2000) {
    const tooLong = new Error('自定义输入太长了，最多 2000 字。');
    tooLong.code = 'CHOICE_CUSTOM_TOO_LONG';
    throw tooLong;
  }
  if (indexes.length === 0 && !custom) {
    const empty = new Error('请选择一个选项，或者写一句自定义行动。');
    empty.code = 'CHOICE_EMPTY';
    throw empty;
  }
  if (!Array.isArray(state.choiceHistory)) state.choiceHistory = [];
  const seq = getMaxSeq(state.choiceHistory) + 1;
  const selected = indexes.map((index) => ({ index: index + 1, text: choices[index] }));
  const selectedText = selected.length === 1
    ? selected[0].text
    : selected.map((item) => `${item.index}. ${item.text}`).join('；');
  const text = selected.length === 0
    ? custom
    : [selectedText, custom ? `自定义：${custom}` : ''].filter(Boolean).join('；');
  const choiceContext = indexes
    .map((index) => Array.isArray(scene.choiceContexts) ? (scene.choiceContexts[index] || '') : '')
    .filter(Boolean)
    .join('；');
  const source = input.source === 'chat' ? 'chat' : (input.source === 'multiplayer' ? 'multiplayer' : 'plugin');
  const entry = {
    id: `choice-${String(seq).padStart(3, '0')}`,
    seq,
    sceneId: scene.id || '',
    act: scene.act || '',
    sceneTitle: scene.title || '',
    index: selected.length === 1 ? selected[0].index : null,
    indexes: selected.map((item) => item.index),
    selected,
    text,
    custom,
    choiceContext,
    context: typeof scene.context === 'string' ? scene.context : '',
    source,
    time: nowIso(),
  };
  state.choiceHistory.push(entry);
  const nextRevision = (Number.isInteger(state.revision) ? state.revision : 0) + 1;
  state.pendingChoice = { ...entry, atRevision: nextRevision };
  const next = writeState(statePath, state);
  return { choice: entry, revision: next.revision, state: next };
}

/* -------------------------------------------------------------------------- */
/* 摘要                                                                         */
/* -------------------------------------------------------------------------- */

function formatActorVitals(actor) {
  const vitals = [];
  if (actor.hp !== undefined && actor.maxHp !== undefined) vitals.push(`生命 ${actor.hp}/${actor.maxHp}`);
  if (actor.qi !== undefined && actor.maxQi !== undefined) vitals.push(`精力 ${actor.qi}/${actor.maxQi}`);
  if (actor.guard !== undefined) vitals.push(`防御 ${actor.guard}`);
  if (actor.resolve !== undefined) vitals.push(`意志 ${actor.resolve}`);
  if (Array.isArray(actor.customStats) && actor.customStats.length) {
    for (const s of actor.customStats) {
      if (s && s.label) {
        vitals.push(s.max !== undefined ? `${s.label} ${s.value}/${s.max}` : `${s.label} ${s.value}`);
      }
    }
  }
  return vitals.join(' · ');
}

function linesForActor(actor) {
  if (!actor) return [];
  const attrs = actor.attributes && typeof actor.attributes === 'object'
    ? Object.entries(actor.attributes).map(([key, value]) => `${key}${value}`).join(' ')
    : '';
  const skills = Array.isArray(actor.skills) && actor.skills.length ? actor.skills.join('、') : '无';
  const conditions = Array.isArray(actor.conditions) && actor.conditions.length ? actor.conditions.join('、') : '正常';
  const abilities = Array.isArray(actor.abilities) ? actor.abilities.map((a) => a.name).filter(Boolean).join('、') : '';
  const vitals = formatActorVitals(actor);
  const headerTags = [actor.role, actor.school, actor.path, actor.realm, actor.status || '正常'].filter(Boolean).join('｜');
  return [
    `【${actor.name || actor.id}】${headerTags}`,
    vitals ? `  ${vitals}` : '',
    attrs ? `  属性：${attrs}｜熟练：${skills}` : (Array.isArray(actor.skills) && actor.skills.length ? `  特质/技能：${skills}` : ''),
    actor.conditions && actor.conditions.length ? `  状态：${conditions}` : '',
    abilities ? `  能力：${abilities}` : '',
    Array.isArray(actor.pages) && actor.pages.length ? `  残页卡槽：${actor.pages.join('｜')}` : '',
  ].filter(Boolean);
}

export function buildOverview(state) {
  const campaign = state.campaign || {};
  const scene = state.scene || {};
  const out = [];
  out.push(`《${campaign.title || '未命名跑团'}》${campaign.episode || ''}｜规则：${campaign.edition || '自由规则'}｜修订 ${state.revision ?? 0}｜状态：${campaign.statusLabel || campaign.status || '未设置'}`);
  out.push(`更新时间：${state.updatedAt || '未知'}`);
  out.push('');
  out.push(`【当前场景】${scene.act ? `${scene.act} · ` : ''}${scene.title || '未命名'}${scene.state ? ` [${scene.state}]` : ''}`);
  if (scene.summary) out.push(scene.summary);
  if (scene.goal) out.push(`目标：${scene.goal}`);
  if (typeof scene.context === 'string' && scene.context.trim()) {
    out.push('【眼下】');
    out.push(scene.context);
  }
  if (Array.isArray(scene.choices) && scene.choices.length) {
    out.push(`可选行动${scene.selectionMode === 'multiple' ? '（可多选）' : ''}：`);
    scene.choices.forEach((choice, index) => {
      out.push(`  ${index + 1}. ${choice}`);
      if (Array.isArray(scene.choiceContexts) && scene.choiceContexts[index]) {
        out.push(`     ↳ ${scene.choiceContexts[index]}`);
      }
    });
  }
  if (state.clock) {
    out.push(`倒计时：${state.clock.label || '倒计时'} ${state.clock.value ?? 0}/${state.clock.max ?? 0}${state.clock.note ? `（${state.clock.note}）` : ''}`);
  }
  out.push('');
  if (state.player) out.push(...linesForActor(state.player));
  if (Array.isArray(state.party) && state.party.length) {
    out.push('【队伍】');
    for (const member of state.party) {
      const vitals = formatActorVitals(member);
      const condText = (member.conditions || []).length ? member.conditions.join('、') : '正常';
      out.push(`  · ${member.name}｜${[member.role, member.path].filter(Boolean).join(' / ') || '同伴'}${vitals ? `｜${vitals}` : ''}｜${condText}`);
    }
  }
  if (Array.isArray(state.clues) && state.clues.length) {
    out.push(`【线索】${state.clues.length} 条：${state.clues.map((c) => c.title).join(' / ')}`);
  } else {
    out.push('【线索】尚无。');
  }
  if (Array.isArray(state.log) && state.log.length) {
    out.push('【最近战报】');
    for (const entry of state.log.slice(-4)) {
      out.push(`  #${entry.seq} [${entry.kind || 'note'}] ${entry.title ? `${entry.title}：` : ''}${String(entry.text || '').slice(0, 180)}`);
    }
  }
  if (Array.isArray(state.rolls) && state.rolls.length) {
    const last = state.rolls[state.rolls.length - 1];
    out.push(`【最近骰点】${last.detail}${last.dc !== null && last.dc !== undefined ? `｜DC ${last.dc}` : ''}${last.success === true ? '｜成功' : last.success === false ? '｜失败' : ''}`);
  }
  if (Array.isArray(state.choiceHistory) && state.choiceHistory.length) {
    const last = state.choiceHistory[state.choiceHistory.length - 1];
    const srcLabel = last.source === 'multiplayer' ? '联机房间' : (last.source === 'plugin' ? '插件页' : '对话');
    out.push(`【最近选择】#${last.seq} ${last.text}（${srcLabel}）`);
  }
  if (state.pendingChoice) {
    out.push(`【待处理点选】#${state.pendingChoice.seq} ${state.pendingChoice.text}`);
  }
  if (state.flags && Object.keys(state.flags).length) {
    const visibleFlags = { ...state.flags };
    delete visibleFlags.openingPrompt;
    if (Object.keys(visibleFlags).length) out.push(`【旗标】${JSON.stringify(visibleFlags)}`);
  }
  return out.join('\n');
}

export function buildStatus(statePath, args = {}) {
  const state = readState(statePath);
  const view = typeof args.view === 'string' ? args.view : 'overview';
  const limitRaw = Number.isFinite(args.limit) ? Math.trunc(args.limit) : 20;
  const limit = clamp(limitRaw, 1, 100);
  if (view === 'overview') return buildOverview(state);
  if (view === 'player') return JSON.stringify(state.player ?? null, null, 2);
  if (view === 'party') return JSON.stringify(state.party ?? [], null, 2);
  if (view === 'clues') return JSON.stringify(state.clues ?? [], null, 2);
  if (view === 'log') return JSON.stringify((state.log || []).slice(-limit), null, 2);
  if (view === 'rolls') return JSON.stringify((state.rolls || []).slice(-limit), null, 2);
  if (view === 'choices') return JSON.stringify(state.choiceHistory ?? [], null, 2);
  if (view === 'full') return JSON.stringify(state, null, 2);
  throw new Error(`view 只能是 overview、player、party、clues、log、rolls、choices、full。收到：${view}`);
}

export { addRollSummary, MAX_ROLL_LOG };
