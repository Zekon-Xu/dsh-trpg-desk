/**
 * 跑团台 v2.3 · 全景导演引擎：
 * - 突发事件生成器（10大类 120+ 种子 + AI 动态事件池 + 保底连空机制 + 暂离/超凡复活奇遇钩子）
 * - 密码保护导演模式与严格游玩模式视角隔离（directorAuth + trueSheet vs perceivedBy 双层账本）
 * - 世界观铺开速率（无限流副本大跳跃 vs 冰山渐进 vs 沉浸慢炖）与大 Boss 压迫倒计时
 * - 6 大多结局宏观剧本骨架（Blueprint 收敛度 & 保留结局图鉴二周目重开）
 * - 正式跑团剧场发言分镜（partyBeats 同伴每拍自主行动）与深层感情线/修罗场配置
 * - 底牌档案与信任门控（maskStateForPlayer 严防剧透真名/暗恋/内鬼/藏私，action=reveal 戏剧揭晓）
 * - 活态世界 NPC 看板与非主线支线/以物易物交互（ensureNpcBoard / upsertNpc / interactWithNpc）
 * - 多人房间角色接管、稳健保守 AI 托管与离线进度播报（setActorAutopilot / consumeAwayDigest）
 * - 可伸缩队伍生态（纯粹合作 pure-coop / 迷雾拉拢 fog-recruitment / 多阵营对抗 faction-pvp）
 * - 世界观驱动生死与复活/召回法则（现实永久死亡 vs 超凡秘仪复活 vs 中枢兑换复活 vs 喜剧免死）
 * - 总览现场手动可视化检定状态机（含能力卡助推、装备/技能拆解、同伴援护加值、命运重投点、扑克比手牌）
 *
 * 100% 纯 ES Module（零外部依赖、零 Node 专属内置模块），可同时在 Node、浏览器与 Android WebView 运行。
 */

import {
  DEFAULT_SHOP_RULES,
  normalizeShopRules,
  defaultRng,
  safeRandom,
  randInt,
  buildStandard54PokerDeck,
  evaluatePokerHand,
  ensureRichSystems,
  ensureCharacterShops,
  advanceWorldDay,
  grantShopConditionRefresh,
  checkShopRefreshEligibility,
  adjustCurrency,
  grantInventoryItem,
  refreshShop,
  grantProgression,
  playCard,
  matchSkillForRoll,
  getCharacterSkillBonus,
  getIdentitySkillBonus,
  getEquipmentRollBonus,
  listActiveSkills,
  listVerificationOptions,
} from './items-economy-skills.js';

export {
  DEFAULT_SHOP_RULES,
  normalizeShopRules,
  ensureCharacterShops,
  advanceWorldDay,
  grantShopConditionRefresh,
  checkShopRefreshEligibility,
  listVerificationOptions,
};

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function nowIso() {
  return new Date().toISOString();
}

function makeRollUid(prefix = 'roll', rng = defaultRng) {
  const stamp = Date.now().toString(36).slice(-5);
  const rand = Math.floor(safeRandom(rng) * 1679616).toString(36).padStart(4, '0');
  return `${prefix}-${stamp}-${rand}`;
}

function toCleanStr(val, fallback = '', maxLen = 600) {
  if (typeof val !== 'string') return fallback;
  return val.trim().slice(0, maxLen);
}

function toClampedInt(val, fallback, min, max) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return clamp(Math.trunc(n), min, max);
}

function toClampedFloat(val, fallback, min, max) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Number(clamp(n, min, max).toFixed(2));
}

/* -------------------------------------------------------------------------- */
/* 0. 跨平台零依赖纯 JS SHA-256 与导演模式密码认证 (directorAuth)                */
/* -------------------------------------------------------------------------- */

const SHA256_K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

function rotr32(x, n) {
  return (x >>> n) | (x << (32 - n));
}

function utf8Bytes(str) {
  const bytes = [];
  const s = String(str ?? '');
  for (let i = 0; i < s.length; i += 1) {
    let code = s.charCodeAt(i);
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if ((code & 0xfc00) === 0xd800 && i + 1 < s.length && (s.charCodeAt(i + 1) & 0xfc00) === 0xdc00) {
      code = 0x10000 + (((code & 0x3ff) << 10) | (s.charCodeAt(i + 1) & 0x3ff));
      i += 1;
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f),
      );
    } else {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    }
  }
  return bytes;
}

export function sha256Hex(input) {
  const bytes = utf8Bytes(input);
  const bitLen = bytes.length * 8;
  bytes.push(0x80);
  while ((bytes.length % 64) !== 56) bytes.push(0);
  const hiBits = Math.floor(bitLen / 0x100000000);
  const loBits = bitLen >>> 0;
  bytes.push((hiBits >>> 24) & 0xff, (hiBits >>> 16) & 0xff, (hiBits >>> 8) & 0xff, hiBits & 0xff);
  bytes.push((loBits >>> 24) & 0xff, (loBits >>> 16) & 0xff, (loBits >>> 8) & 0xff, loBits & 0xff);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Array(64);
  for (let i = 0; i < bytes.length; i += 64) {
    for (let t = 0; t < 16; t += 1) {
      const off = i + t * 4;
      w[t] = ((bytes[off] << 24) | (bytes[off + 1] << 16) | (bytes[off + 2] << 8) | bytes[off + 3]) >>> 0;
    }
    for (let t = 16; t < 64; t += 1) {
      const s0 = (rotr32(w[t - 15], 7) ^ rotr32(w[t - 15], 18) ^ (w[t - 15] >>> 3)) >>> 0;
      const s1 = (rotr32(w[t - 2], 17) ^ rotr32(w[t - 2], 19) ^ (w[t - 2] >>> 10)) >>> 0;
      w[t] = (w[t - 16] + s0 + w[t - 7] + s1) >>> 0;
    }
    let a = h0; let b = h1; let c = h2; let d = h3;
    let e = h4; let f = h5; let g = h6; let h = h7;
    for (let t = 0; t < 64; t += 1) {
      const S1 = (rotr32(e, 6) ^ rotr32(e, 11) ^ rotr32(e, 25)) >>> 0;
      const ch = ((e & f) ^ ((~e) & g)) >>> 0;
      const temp1 = (h + S1 + ch + SHA256_K[t] + w[t]) >>> 0;
      const S0 = (rotr32(a, 2) ^ rotr32(a, 13) ^ rotr32(a, 22)) >>> 0;
      const maj = ((a & b) ^ (a & c) ^ (b & c)) >>> 0;
      const temp2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + temp1) >>> 0;
      d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
  }
  return [h0, h1, h2, h3, h4, h5, h6, h7].map((v) => v.toString(16).padStart(8, '0')).join('');
}

export const DEFAULT_DIRECTOR_PIN = 'trpg2026';

export function hashDirectorPin(pin) {
  return sha256Hex(`dsh-trpg-director-pin-v2.3:${String(pin ?? '').trim()}`);
}

export const DEFAULT_DIRECTOR_PIN_HASH = hashDirectorPin(DEFAULT_DIRECTOR_PIN);

export function verifyDirectorPin(state, pin) {
  const cfg = normalizeDirectorConfig(state && state.directorConfig);
  if (state && typeof state === 'object') state.directorConfig = cfg;
  const auth = cfg.directorAuth;
  if (!auth.enabled) {
    return { ok: true, viewMode: 'director', message: '导演模式密码保护已关闭，已进入导演模式。' };
  }
  const clean = typeof pin === 'string' ? pin.trim() : '';
  if (!clean) {
    return { ok: false, viewMode: 'player', message: `请输入导演模式密码（${auth.defaultPinHint}）。` };
  }
  const matched = hashDirectorPin(clean) === auth.pinHash;
  return matched
    ? { ok: true, viewMode: 'director', message: '🔐 导演模式密码验证通过，已解锁上帝视角与全部底牌档案。' }
    : { ok: false, viewMode: 'player', message: '密码错误，仍保持【游玩模式】。' };
}

export function setDirectorPin(state, newPin, currentPin) {
  if (!state || typeof state !== 'object') throw new Error('state 必须是合法存档对象。');
  const cfg = normalizeDirectorConfig(state.directorConfig);
  state.directorConfig = cfg;
  if (currentPin !== undefined && currentPin !== null) {
    const check = verifyDirectorPin(state, currentPin);
    if (!check.ok) {
      const err = new Error('原导演密码校验失败，无法修改密码。');
      err.code = 'DIRECTOR_PIN_INVALID';
      throw err;
    }
  }
  const cleanNew = typeof newPin === 'string' ? newPin.trim() : '';
  if (cleanNew.length < 4 || cleanNew.length > 32) {
    const err = new Error('导演模式密码长度需在 4 到 32 个字符之间。');
    err.code = 'DIRECTOR_PIN_FORMAT_INVALID';
    throw err;
  }
  const liveCfg = normalizeDirectorConfig(state.directorConfig);
  state.directorConfig = liveCfg;
  liveCfg.directorAuth.enabled = true;
  liveCfg.directorAuth.pinHash = hashDirectorPin(cleanNew);
  liveCfg.directorAuth.defaultPinHint = '已自定义导演模式密码';
  return {
    ok: true,
    pinHash: liveCfg.directorAuth.pinHash,
    defaultPinHint: liveCfg.directorAuth.defaultPinHint,
    message: '🔐 导演模式密码已更新。',
  };
}

/* -------------------------------------------------------------------------- */
/* 1. 突发事件 10 大分类与 120 条精编剧情事件种子表 (EVENT_SEEDS)                */
/* -------------------------------------------------------------------------- */

export const EVENT_CATEGORIES = {
  opportunity: { id: 'opportunity', label: '奇遇机缘', defaultWeight: 25, desc: '遗落秘宝、前人传承或贵人援手' },
  ambush: { id: 'ambush', label: '突发遭遇', defaultWeight: 20, desc: '伏击截杀、异兽躁动或巡逻撞车' },
  twist: { id: 'twist', label: '剧情反转', defaultWeight: 15, desc: '隐藏势力介入、盟友隐情或意外密报' },
  environment: { id: 'environment', label: '环境剧变', defaultWeight: 15, desc: '机关塌陷、天象异变或封锁升级' },
  merchant: { id: 'merchant', label: '神秘游商', defaultWeight: 15, desc: '黑市限时开启、奇货盲盒或以物易物' },
  dilemma: { id: 'dilemma', label: '限时抉择', defaultWeight: 15, desc: '道德两难、紧急救援或舍车保帅' },
  comic: { id: 'comic', label: '营地羁绊', defaultWeight: 10, desc: '休整夜话、同伴互动与感情升温小剧场' },
  omen: { id: 'omen', label: '终局征兆', defaultWeight: 10, desc: '幕后大 Boss 阴影逼近或倒计时加速' },
  squad_split: { id: 'squad_split', label: '突发分队', defaultWeight: 12, desc: '机关塌方隔离、迷雾冲散或密室单拉，迫使队伍拆成多组异地分头行动' },
  faction_schism: { id: 'faction_schism', label: '阵营撕裂', defaultWeight: 10, desc: '独占秘宝诱惑或紧急站队冲突，迫使角色当场分化对立甚至反目' },
};

export const EVENT_SEEDS = [
  // 1) opportunity (6)
  {
    id: 'ev-opp-01',
    category: 'opportunity',
    title: '暗格中的前人遗匣',
    hook: '墙砖或古树缝隙里露出一只带锁铜匣，似乎是上一批探索者仓促留下的私藏补给。',
    suggestedImpact: '通过巧手开锁或感知检定后，奖励货币、消耗品或抽 1 张奇物卡。',
  },
  {
    id: 'ev-opp-02',
    category: 'opportunity',
    title: '落难高人的指点',
    hook: '一名负伤隐匿的老练行家认出了主角的路数，愿以一招秘诀换取些许掩护或伤药。',
    suggestedImpact: '若伸出援手，可获赠 1 点自由技能点或一张能力战术卡。',
  },
  {
    id: 'ev-opp-03',
    category: 'opportunity',
    title: '意外截获的密道捷径',
    hook: '一张标注着内部巡逻盲区的草图无意间落入视野，恰好通往目标核心侧翼。',
    suggestedImpact: '下一幕潜入或突进检定目标 DC 降低 2~3 点，节省推进时间。',
  },
  {
    id: 'ev-opp-04',
    category: 'opportunity',
    title: '灵脉微光共鸣',
    hook: '周遭场域浮现罕见的能量潮汐或纯净补给点，令疲惫身心为之一振。',
    suggestedImpact: '全队恢复部分生命与精力，主角额外获得少量角色经验。',
  },
  {
    id: 'ev-opp-05',
    category: 'opportunity',
    title: '敌方内讧留下的便宜',
    hook: '前方两拨敌对小队因分赃不均刚刚火并散去，现场遗落了尚未带走的战利品。',
    suggestedImpact: '按战利品掉落倍率发放一笔可观货币或一件未鉴定装备。',
  },
  {
    id: 'ev-opp-06',
    category: 'opportunity',
    title: '宿命硬币的清脆回响',
    hook: '一枚刻有古老星纹的徽记滚落脚边，冥冥之中带来一次改写失误的气运契机。',
    suggestedImpact: '恢复 1 点命运重投点或获赠 1 枚命运徽章。',
  },

  // 2) ambush (6)
  {
    id: 'ev-amb-01',
    category: 'ambush',
    title: '阴影处的精准伏击',
    hook: '必经之路两侧骤然响起机括上弦与脚步包抄声，一支埋伏小队已封住退路！',
    suggestedImpact: '立刻发起侦查感知或守御闪避检定；成功可抢占先机反打，失败承受突袭伤害。',
  },
  {
    id: 'ev-amb-02',
    category: 'ambush',
    title: '异化猎手循味追踪',
    hook: '空气中弥漫起危险腥气，一头被声响吸引的精英异兽/改造猎犬破墙扑出！',
    suggestedImpact: '进入紧张短兵交锋；击败或智取后可获高价值材料与经验奖励。',
  },
  {
    id: 'ev-amb-03',
    category: 'ambush',
    title: '巡逻换岗撞个正着',
    hook: '原本空旷的走廊拐角提前出现了加倍编制的督察队，距离不足十步！',
    suggestedImpact: '需在瞬息间选择欺瞒伪装、潜行藏匿或雷霆制服，检定难度略微上调。',
  },
  {
    id: 'ev-amb-04',
    category: 'ambush',
    title: '悬赏刺客的冷箭',
    hook: '一记刁钻冷枪/暗器擦着衣角钉入梁柱，暗处有人正拿着主角的画像核对赏金。',
    suggestedImpact: '触发远程对狙或追逐战，活捉刺客可拷问出雇主线索。',
  },
  {
    id: 'ev-amb-05',
    category: 'ambush',
    title: '脚下伪装的诱饵圈套',
    hook: '看似安全的歇脚点实则是猎人布下的诱捕网，警铃在踏入瞬间骤响！',
    suggestedImpact: '巧手或守御检定脱困，同时引来附近敌对势力增援。',
  },
  {
    id: 'ev-amb-06',
    category: 'ambush',
    title: '旧怨宿敌半途截道',
    hook: '熟悉而冷冽的声音在前方响起——一名曾有摩擦的劲敌带着帮手专程在此等候。',
    suggestedImpact: '高张力正面交锋或威慑谈判，胜出可大幅挫败敌方派系气焰。',
  },

  // 3) twist (6)
  {
    id: 'ev-twi-01',
    category: 'twist',
    title: '委托背后的双重账本',
    hook: '新发现的密信揭示：最初雇佣或引导你们的中间人，竟隐瞒了真正的目标用途！',
    suggestedImpact: '记入关键反转线索，开启质问雇主、将计就计或倒向第三方的分支选项，颠覆结局收敛度上升。',
  },
  {
    id: 'ev-twi-02',
    category: 'twist',
    title: '第三股神秘势力插手',
    hook: '本该严防死守的据点已被人捷足先登，现场只留下一枚不属于已知阵营的徽记。',
    suggestedImpact: '局势由双边对抗变为三方博弈，可借力打力或追查神秘竞争者。',
  },
  {
    id: 'ev-twi-03',
    category: 'twist',
    title: '身边人的反常微表情',
    hook: '提及某个禁忌地名或旧事时，在场某位同行者指尖微不可察地一颤，似藏着未说的秘密。',
    suggestedImpact: '提供深入试探/观察机会；若检定成功可通过 reveal 解锁一条人物迷雾底牌！',
  },
  {
    id: 'ev-twi-04',
    category: 'twist',
    title: '真假调包的证物',
    hook: '众人苦苦追寻的关键物品入手偏轻——这竟是一件高仿诱饵，真品正在另一条路线转移！',
    suggestedImpact: '立刻更新场景目标，开启限时截获真品的紧迫追击。',
  },
  {
    id: 'ev-twi-05',
    category: 'twist',
    title: '敌方内部传来的求合作密电',
    hook: '对手阵营中的二号人物私下递来密信，开出丰厚条件请求联手除掉其上级。',
    suggestedImpact: '风险与收益并存的结盟提议，可改写中盘路线并提高颠覆结局倾向。',
  },
  {
    id: 'ev-twi-06',
    category: 'twist',
    title: '被尘封记录推翻的常识',
    hook: '一段残存影像/古碑铭文表明，世人畏惧的灾厄其实源于守护机制的失控。',
    suggestedImpact: '解锁非暴力破局路线，大幅推进【真结局】收敛度！',
  },

  // 4) environment (6)
  {
    id: 'ev-env-01',
    category: 'environment',
    title: '突发天象与视野骤降',
    hook: '狂暴雷暴、浓雾或断电黑障席卷全场，十步之外人影难辨，通讯亦受强烈干扰。',
    suggestedImpact: '远程观察受限，但潜行匿踪与近身奇袭获得天然环境掩护。',
  },
  {
    id: 'ev-env-02',
    category: 'environment',
    title: '结构坍塌与退路封死',
    hook: '剧烈震动令身后通道轰然塌落，尘烟弥漫间唯有向更深处另寻出路！',
    suggestedImpact: '场景状态升级为紧迫脱困，需通过求生、工程或超凡手段开辟新路。',
  },
  {
    id: 'ev-env-03',
    category: 'environment',
    title: '古老机关连环激活',
    hook: '地面符文或激光网格逐层亮起，整座大厅正在按固定节拍收缩安全区域！',
    suggestedImpact: '推进场景倒计时 +1，需配合巧手开锁或推理找出中枢开关。',
  },
  {
    id: 'ev-env-04',
    category: 'environment',
    title: '异常灵能/辐射潮汐',
    hook: '空气中泛起奇异涟漪，超自然力量与精密仪器同时出现过载增幅与失控风险。',
    suggestedImpact: '超凡与黑客检定威力倍增，但失败时可能附带精神或反噬冲击。',
  },
  {
    id: 'ev-env-05',
    category: 'environment',
    title: '全城戒严与封锁升级',
    hook: '刺耳警笛或宵禁钟声响彻街区，各主要关卡开始严查通行凭证。',
    suggestedImpact: '公开行动风险上升，黑市渠道、伪造身份与地下暗道价值凸显。',
  },
  {
    id: 'ev-env-06',
    category: 'environment',
    title: '险地奇观浮现',
    hook: '潮水退去或迷雾裂开一道缝隙，显露出一处平时绝难踏足的隐秘遗迹入口。',
    suggestedImpact: '提供限时支线探索入口，蕴含高稀有度装备与世界观伏笔。',
  },

  // 5) merchant (6)
  {
    id: 'ev-mer-01',
    category: 'merchant',
    title: '提灯神秘游商现身',
    hook: '风铃轻响，一名披着斗篷的神秘行商在僻静角落摆开檀木货箱：「只收有缘人的筹码。」',
    suggestedImpact: '提示玩家可打开【商店与卡牌】抢购限时刷新奇货，或通过鉴宝交涉争取额外折扣。',
  },
  {
    id: 'ev-mer-02',
    category: 'merchant',
    title: '地下黑市限时拍卖',
    hook: '收到一枚一次性暗号铜牌，附近暗门后的黑市正在竞拍一批罕见秘籍与盲盒宝匣！',
    suggestedImpact: '商店阶级视同提升，适合购入高阶技能书、史诗装备或禁忌盲匣。',
  },
  {
    id: 'ev-mer-03',
    category: 'merchant',
    title: '怪癖收藏家的以物易物',
    hook: '一位古怪收藏家看中了队伍手头的某件战利品或情报，愿用珍藏卡牌与药剂交换。',
    suggestedImpact: '无需花费金币即可换取能力卡、奇物卡或稀有消耗品。',
  },
  {
    id: 'ev-mer-04',
    category: 'merchant',
    title: '流浪工匠的现场改装摊',
    hook: '移动工坊车停靠路旁，工匠拍着胸脯保证能为随身兵刃或护具做一次强化调校。',
    suggestedImpact: '花费少量货币即可强化现有装备或获得临时检定增益。',
  },
  {
    id: 'ev-mer-05',
    category: 'merchant',
    title: '宿命占卜师的牌桌',
    hook: '帐篷内烛火摇曳，占卜师推来一副扑克与签筒：「抽一张吧，看看今夜谁受眷顾。」',
    suggestedImpact: '引导玩家在随机工具台抽扑克牌/求签，按结果发放运势 Buff 或货币彩头。',
  },
  {
    id: 'ev-mer-06',
    category: 'merchant',
    title: '中枢特惠补给空投',
    hook: '一道微光补给舱或秘密快递精准送达当前安全点，内附限时特惠兑换清单。',
    suggestedImpact: '发放小额货币补贴，并提示玩家可在商城补充消耗品与技能秘籍。',
  },

  // 6) dilemma (6)
  {
    id: 'ev-dil-01',
    category: 'dilemma',
    title: '火场与密档的两难抢救',
    hook: '烈焰与自毁程序同时蔓延：左边是被困的无辜知情人，右边是即将焚毁的唯一铁证！',
    suggestedImpact: '必须在救人赢取声望盟友、夺证锁定真相，或高难度分兵兼顾之间拍板。',
  },
  {
    id: 'ev-dil-02',
    category: 'dilemma',
    title: '暴露位置还是见死不救',
    hook: '潜伏途中目睹一支友方小队陷入重围，出手相救必会暴露己方行踪，袖手旁观则友军覆没。',
    suggestedImpact: '抉择直接改写派系关系与后续决战盟友支援力度。',
  },
  {
    id: 'ev-dil-03',
    category: 'dilemma',
    title: '禁忌力量的诱惑契约',
    hook: '一件散发不祥气息的遗物主动共鸣：接受它可立刻渡过眼下难关，却会加深终局侵蚀。',
    suggestedImpact: '接受可立即获强力诅咒装备/加成，但大 Boss 终局倒计时 +1，代价结局倾向微升。',
  },
  {
    id: 'ev-dil-04',
    category: 'dilemma',
    title: '俘虏口中的真假求饶',
    hook: '被制服的敌方头目声称自己手握解除前方陷阱的唯一口令，只求放他一条生路。',
    suggestedImpact: '考验洞察与决断：放走可能留后患，严拒则需硬闯前方机关。',
  },
  {
    id: 'ev-dil-05',
    category: 'dilemma',
    title: '有限解药的分配抉择',
    hook: '现场仅剩最后一支高纯度中和剂，而两位重要同伴或线人同时出现了侵蚀症状。',
    suggestedImpact: '急救医术高阶可尝试稀释双救，否则取舍将深刻写入同伴「记住的瞬间」！',
  },
  {
    id: 'ev-dil-06',
    category: 'dilemma',
    title: '捷径过路费与尊严底线',
    hook: '把守渡口的地头蛇开出苛刻条件：要么交出半数盘缠，要么派一人接下他的三招赌斗。',
    suggestedImpact: '破财免灾快速通行，或以武艺/社交检定赢回尊重乃至反赚一笔。',
  },

  // 7) comic / camp bond (6)
  {
    id: 'ev-com-01',
    category: 'comic',
    title: '篝火夜话与厨艺翻车',
    hook: '难得的休整间隙，某位同伴自信满满地接过了掌勺重任，锅里很快冒出了奇异色彩的泡泡……',
    suggestedImpact: '触发群像对话与私下搭话选项，增进好感/默契并记入「记住的瞬间」。',
  },
  {
    id: 'ev-com-02',
    category: 'comic',
    title: '微妙视线交锋的小修罗场',
    hook: '两名同伴同时递来替主角准备的补给或护符，目光在半空撞上，气氛顿时微妙而好笑。',
    suggestedImpact: '玩家选择先接谁的或高情商端水，直接影响对应好感度、吃醋张力与【羁绊结局】倾向！',
  },
  {
    id: 'ev-com-03',
    category: 'comic',
    title: '街头传闻里的离谱画像',
    hook: '路过告示栏或茶馆时，听到旁人正绘声绘色吹嘘主角一行的事迹——只是关系被传得八卦十足。',
    suggestedImpact: '同伴脸红或嘴硬吐槽，可顺水推舟互动升温或打听市井情报。',
  },
  {
    id: 'ev-com-04',
    category: 'comic',
    title: '守夜班次的私下谈心',
    hook: '万籁俱寂的守夜时刻，一位平时嘴硬或内敛的同伴主动坐到主角身旁，轻声聊起心底往事。',
    suggestedImpact: '绝佳的感情升温与揭晓过往秘密（reveal past/romance）契机，好感度与信赖显著提升。',
  },
  {
    id: 'ev-com-05',
    category: 'comic',
    title: '同伴间的默契小赌局',
    hook: '在场队友围绕主角接下来会选哪条路悄悄打了赌，眼神频频往这边飘来。',
    suggestedImpact: '触发鲜活同伴自主发言（partyBeats），提升全队默契度与援护加值。',
  },
  {
    id: 'ev-com-06',
    category: 'comic',
    title: '片刻宁静的星空喘息',
    hook: '喧嚣暂歇，晚风拂过屋檐或舷窗，同伴递来一杯热饮，问起风波平息后的去处。',
    suggestedImpact: '深化情感共鸣，恢复心神状态并推进【羁绊专属结局】收敛度。',
  },

  // 8) omen (6)
  {
    id: 'ev-ome-01',
    category: 'omen',
    title: '天幕裂痕与主宰低语',
    hook: '远方天际或监控屏幕闪过一瞬异样波纹，属于幕后主宰的压迫气息令万物噤声半秒。',
    suggestedImpact: '大 Boss 终局降临倒计时 +1，但若通过心智/学识检定可窥见其冰山一角。',
  },
  {
    id: 'ev-ome-02',
    category: 'omen',
    title: '精锐先锋留下的焦痕现场',
    hook: '前方据点已被某种远超寻常层级的力量一击抹平，残留痕迹直指终局强敌的招牌手段。',
    suggestedImpact: '渲染大 Boss 实力压迫感，同时可从残迹中分析出一条针对性弱点线索！',
  },
  {
    id: 'ev-ome-03',
    category: 'omen',
    title: '倒计时沙漏的加速跳动',
    hook: '各地异变频率陡然加快，原本预估的缓冲期正在缩短，终局风暴已在酝酿最后一步。',
    suggestedImpact: '终局降临倒计时 +1，促使队伍加快筹备装备、技能与关键盟友。',
  },
  {
    id: 'ev-ome-04',
    category: 'omen',
    title: '幕后棋手的隔空试探',
    hook: '一枚带有终局 Boss 专属印记的信物摆在必经桌面，仿佛在微笑着审视主角的每一步成长。',
    suggestedImpact: '拉满宿命对手张力，正面回应挑衅可获额外意志激励或命运徽章。',
  },
  {
    id: 'ev-ome-05',
    category: 'omen',
    title: '弃子口中的终局隐秘',
    hook: '一名濒临崩溃的敌方知情者喃喃吐露出幕后主宰正在筹备的第二阶段蜕变计划。',
    suggestedImpact: '揭示 Boss 多阶段机制情报；若允许破防，记入一条已发现弱点。',
  },
  {
    id: 'ev-ome-06',
    category: 'omen',
    title: '世界危机度的警钟长鸣',
    hook: '远方传来标志性的异变轰鸣，各大阵营纷纷进入最高戒备，决战序幕已不可逆转。',
    suggestedImpact: '世界危机度微升，商店与任务奖励同步进入高烈度备战规格。',
  },

  // ---- 扩充批次：每大原有分类再增 6 条（6 -> 12）+ 新增 2 大高戏剧分类各 12 条 = 120 条 ----
  // 1B) opportunity (7..12)
  { id: 'ev-opp-07', category: 'opportunity', title: '无主补给箱的残余密码', hook: '角落里停着一只亮着绿灯的紧急空投箱，只需三次尝试便可解开机械密码锁。', suggestedImpact: '解开后获得高额货币、消耗品或行商刷新令。' },
  { id: 'ev-opp-08', category: 'opportunity', title: '意外收到的匿名线报', hook: '一部公用终端或门缝纸条弹出匿名加密消息，精准标出了下一幕强敌的换班死角。', suggestedImpact: '直接记入关键线索，下一幕潜入或先手检定获优势。' },
  { id: 'ev-opp-09', category: 'opportunity', title: '古老石碑的刹那顿悟', hook: '驻足凝视残破碑文/全息教学录影时，主角脑海忽然贯通了一处久攻不破的招式瓶颈。', suggestedImpact: '立即获得 35~60 经验值或 +1 自由技能点。' },
  { id: 'ev-opp-10', category: 'opportunity', title: '受恩旧友的暗中照拂', hook: '一名曾受过队伍恩惠的底层小人物悄悄留了后门钥匙与热腾腾的伤药。', suggestedImpact: '免去正面硬闯代价并恢复全队少量生命与精力。' },
  { id: 'ev-opp-11', category: 'opportunity', title: '异象残片凝结的奇物', hook: '风波余波散去后，地面竟凝结出一枚流光溢彩的奇异结晶，隐隐与手牌共鸣。', suggestedImpact: '抽取 1 张奇物卡或能力战术卡，并激活当前角色专属商店得卡刷新！' },
  { id: 'ev-opp-12', category: 'opportunity', title: '被遗忘的暗室金库', hook: '挪开倾斜的书架/铁柜后，一道半掩的夹层里堆放着前任主人来不及带走的私房筹码。', suggestedImpact: '按掉落倍率发放丰厚货币与 1 枚命运徽章。' },

  // 2B) ambush (7..12)
  { id: 'ev-amb-07', category: 'ambush', title: '天降无人机/暗哨封锁网', hook: '头顶骤然亮起刺目探照灯，三架巡航哨卫/弓弩手已锁定退路并封锁了出口！', suggestedImpact: '触发远程射击、黑客干扰或守御闪避检定，决定能否无伤突围。' },
  { id: 'ev-amb-08', category: 'ambush', title: '伪装成求救者的伏兵', hook: '前方巷口传来凄厉呼救，靠近刹那，那人袖口寒光骤闪——竟是诱敌深入的陷阱！', suggestedImpact: '侦查感知检定识破伪装可反制先手，失利则陷入贴身缠斗。' },
  { id: 'ev-amb-09', category: 'ambush', title: '剧毒迷烟悄然渗入', hook: '通风口或砖缝飘出甜腻怪味，众人呼吸顿感发沉，暗处的袭击者正等着药效发作。', suggestedImpact: '心智壁垒或急救医术检定抗毒，成功可顺藤摸瓜反堵偷袭者。' },
  { id: 'ev-amb-10', category: 'ambush', title: '暴走失控的守护傀儡', hook: '尘封大厅中央的重甲守卫/安保机甲红灯骤亮，将闯入者一视同仁判定为清除目标！', suggestedImpact: '高烈度精英战；若学识/黑客查明停机口令可智取破关。' },
  { id: 'ev-amb-11', category: 'ambush', title: '夜色屋脊的连环追猎', hook: '身后屋檐瓦片连响，一支训练有素的追猎小队正沿着气味与足迹高速包抄而来！', suggestedImpact: '开启连续逃脱/反伏击追逐戏，考验团队协力与地形利用。' },
  { id: 'ev-amb-12', category: 'ambush', title: '黑市收债人的突然堵门', hook: '刚踏出门口便被数名凶神恶煞的武装债主围住，声称队伍里有人欠了一笔陈年旧账。', suggestedImpact: '可选择威慑硬刚、话术周旋、破财消灾或顺势挖出某同伴的隐藏往事！' },

  // 3B) twist (7..12)
  { id: 'ev-twi-07', category: 'twist', title: '死而复现的“已故”关键人', hook: '档案中明明标注已经遇难的核心证人，竟活生生出现在街对面的人群之中！', suggestedImpact: '颠覆既有时间线推理，推进【真结局】或【颠覆结局】收敛度。' },
  { id: 'ev-twi-08', category: 'twist', title: '监控与证词的致命时间差', hook: '比对两份物证时惊觉：某段看似完美的不在场证明竟然被人为剪接了整整七分钟！', suggestedImpact: '提供绝佳【技能验真】切入点，直指队内或嫌疑人中的伪装者！' },
  { id: 'ev-twi-09', category: 'twist', title: '关键道具竟是双刃追踪器', hook: '众人一直贴身保管的信物突然发出微弱脉冲——它一直在悄悄向敌方泄露己方坐标！', suggestedImpact: '可选择立即销毁、反向嫁祸敌手或借机设局请君入瓮。' },
  { id: 'ev-twi-10', category: 'twist', title: '敌方王牌的临时休战提议', hook: '原本势同水火的劲敌单枪匹马现身，丢下武器提出在更大威胁解决前短暂联手。', suggestedImpact: '高张力心理博弈，可试探对方诚意或伺机拉拢转化为临时助力。' },
  { id: 'ev-twi-11', category: 'twist', title: '密信揭示的冒名顶替', hook: '一封落款笔迹迥异的旧信暴露：眼下主事的某位大人物早已被人悄然掉包替代！', suggestedImpact: '解锁隐藏调查支线，揭示幕后势力的惊天布局。' },
  { id: 'ev-twi-12', category: 'twist', title: '随身物品里多出的陌生纸条', hook: '翻检行囊时摸出一张不知何时被塞进来的折纸，上面写着：「别完全相信离你最近的人。」', suggestedImpact: '瞬间拉满猜忌张力，引导玩家使用【🔍 技能验真】排查同伴随身藏私与立场！' },

  // 4B) environment (7..12)
  { id: 'ev-env-07', category: 'environment', title: '暴雨积水与电路短路', hook: '倾盆大雨倒灌低洼通道，裸露线缆噼啪作响，整片区域化为步步惊心的危地。', suggestedImpact: '移动与近战需防滑防电，但水电环境亦可反过来用来瘫痪敌方装备。' },
  { id: 'ev-env-08', category: 'environment', title: '重力/空间方位骤然错乱', hook: '古老法阵或失控引擎令走廊上下颠倒、门廊首尾相连，方向感瞬间失效！', suggestedImpact: '需通过学识、超凡或推理找到锚点，否则容易在迷宫中消耗补给。' },
  { id: 'ev-env-09', category: 'environment', title: '弥漫全场的炽热火墙', hook: '失控燃料引燃主通道，浓烟与烈焰封锁视线，氧气正在飞速消耗！', suggestedImpact: '限拍逃生或抢救物证，高风险高回报。' },
  { id: 'ev-env-10', category: 'environment', title: '全频段静默与信号屏蔽', hook: '高强度干扰波覆盖方圆三里，通讯耳麦只剩雪花噪音，外界支援彻底断联。', suggestedImpact: '强化孤立无援压迫感，必须依靠在场队友的肉眼观察与默契应对。' },
  { id: 'ev-env-11', category: 'environment', title: '极寒骤降与体温告急', hook: '窗外冰霜以肉眼可见的速度蔓延室内，呼气成雾，铁器冻得粘手。', suggestedImpact: '荒野求生与营地补给价值飙升，适合触发同伴依偎取暖的羁绊互动。' },
  { id: 'ev-env-12', category: 'environment', title: '规则怪谈般的临时禁令', hook: '墙面忽然浮现醒目红字或广播响起诡异播报：违背当前区域三项禁令者将立刻招致惩戒。', suggestedImpact: '要求玩家在选项与检定中巧妙遵守或钻空子破解区域规则。' },

  // 5B) merchant (7..12)
  { id: 'ev-mer-07', category: 'merchant', title: '只收秘密的暗巷情报商', hook: '戴着铜雀面具的商人轻叩桌面：「金币太俗气了——拿一条未公开的情报来换我的稀有货吧。」', suggestedImpact: '可用多余线索换取强力装备、能力卡或行商刷新令。' },
  { id: 'ev-mer-08', category: 'merchant', title: '失物盲盒推车巡游', hook: '吱呀作响的旧木推车路过门口，车上摆满封着火漆的无主盲盒，便宜得让人心痒。', suggestedImpact: '商店盲盒货架限时特惠，开启可触发得卡共鸣刷新！' },
  { id: 'ev-mer-09', category: 'merchant', title: '行脚药师的试药小摊', hook: '背着竹篓的游方药师递来三瓶色泽奇特的新配方：「免费试一瓶，或者低价全包走？」', suggestedImpact: '高收益或附带趣味随机副作用的补给奇遇。' },
  { id: 'ev-mer-10', category: 'merchant', title: '午夜赌坊的扑克对赌台', hook: '金丝绒牌桌后，荷官微笑着亮出两副黑金扑克：「赢我一把手牌，这件史诗奇物归你。」', suggestedImpact: '直接触发【🃏 扑克比手牌检定（poker_duel）】赢取高阶奇物与大量筹码！' },
  { id: 'ev-mer-11', category: 'merchant', title: '专属买手的私密补货通知', hook: '熟识的渠道商悄悄发来暗语：针对队伍里某位核心成员的定制货品已秘密运抵！', suggestedImpact: '为当前活跃角色专属商店赠送 1 次免冷却补货刷新机会！' },
  { id: 'ev-mer-12', category: 'merchant', title: '落魄贵族的紧急变卖', hook: '一名急需路费脱身的贵族愿以五折低价甩卖祖传护符或秘籍残卷。', suggestedImpact: '低成本购入精良/史诗装备或技能秘籍，同时可能附带一份人情因果。' },

  // 6B) dilemma (7..12)
  { id: 'ev-dil-07', category: 'dilemma', title: '揭发内鬼还是暂且利用', hook: '你已掌握某位同行者暗中传信的铁证，但前方机关唯有靠他的专长才能最快打开。', suggestedImpact: '当场摊牌爆发冲突，或秘而不宣反将一军，深刻改写路线分支。' },
  { id: 'ev-dil-08', category: 'dilemma', title: '唯一逃生舱/通道的先后顺序', hook: '撤离通道眼看即将坍塌，一次只能护送一人先行脱险，留后殿后者将直面追兵！', suggestedImpact: '谁先撤谁殿后的决定将剧烈影响同伴好感、信赖与生死存亡。' },
  { id: 'ev-dil-09', category: 'dilemma', title: '毁掉禁物还是占为己有', hook: '眼前这件散发诱人威能的核心遗物若被摧毁可保一方平安，若留作己用则战力暴涨！', suggestedImpact: '在王道结局与代价/颠覆结局之间投下决定性砝码。' },
  { id: 'ev-dil-10', category: 'dilemma', title: '替同伴顶罪还是明哲保身', hook: '守卫/长老追查违规潜入责任，将矛头直指一位平时嘴硬却暗中帮过你的同伴。', suggestedImpact: '挺身而出可大幅推高好感与「记住的瞬间」，但主角需承担惩罚或检定压力。' },
  { id: 'ev-dil-11', category: 'dilemma', title: '真话伤人还是善意隐瞒', hook: '你查明了一段足以令某位同伴信念动摇的残酷往事，此刻她正满怀期待看着你。', suggestedImpact: '坦诚相告可能短暂震荡却通向真结局，善意隐瞒则留下后续定时伏笔。' },
  { id: 'ev-dil-12', category: 'dilemma', title: '用筹码赎人还是劫场硬闯', hook: '关键线人被地下势力扣作人质，对方漫天要价，而营救窗口只剩不到十分钟。', suggestedImpact: '消耗钱包资产稳妥换人，或发动高难突袭保住金币冲击高分。' },

  // 7B) comic / camp bond (7..12)
  { id: 'ev-com-07', category: 'comic', title: '雨檐下的共撑一把伞', hook: '突如其来的阵雨把众人困在屋檐下，唯一完好的伞只够两个人肩并肩挤着走。', suggestedImpact: '决定与谁同行或轮流护送，直接触发高甜细节与微妙吃醋反应！' },
  { id: 'ev-com-08', category: 'comic', title: '意外翻出的幼年/旧日糗照', hook: '整理物品时飘落一张泛黄旧照，平时高冷稳重的同伴瞬间耳根通红伸手来抢！', suggestedImpact: '拉近心理距离，解锁轻松吐槽与好感度/信赖度双升。' },
  { id: 'ev-com-09', category: 'comic', title: '深夜伤药换药的笨拙温柔', hook: '休整时某位同伴拿着绷带和药膏凑过来，嘴上念叨着让你小心点，手下动作却格外轻柔。', suggestedImpact: '恢复 2 点生命并写入一条专属「记住的瞬间」。' },
  { id: 'ev-com-10', category: 'comic', title: '全员扑克消遣与真心话惩罚', hook: '等待天亮的间隙，同伴提议抽扑克比大小，输家必须如实回答一个不能撒谎的问题！', suggestedImpact: '趣味【扑克比手牌】小剧场，赢了甚至能套出对方一条隐藏心事或微弱疑点！' },
  { id: 'ev-com-11', category: 'comic', title: '抢最后一份限定宵夜的暗战', hook: '夜宵盒里只剩最后一块招牌糖醋排骨/热三明治，几双筷子几乎同时悬在了半空。', suggestedImpact: '高互动喜剧修罗场，主角一念之间的分配瞬间定调全队气氛。' },
  { id: 'ev-com-12', category: 'comic', title: '并肩看日出的约定', hook: '历经连番险情后东方泛起鱼肚白，身侧的伙伴轻声许下风波结束后的下一次邀约。', suggestedImpact: '全队士气振奋，【羁绊专属结局】收敛度大幅提升。' },

  // 8B) omen (7..12)
  { id: 'ev-ome-07', category: 'omen', title: '星图/仪盘上的终局赤线', hook: '所有探测罗盘与时钟指针同时停摆三秒，指向同一座潜藏巨厄的核心方位。', suggestedImpact: 'Boss 终局降临倒计时 +1，同时标定最终决战地点坐标。' },
  { id: 'ev-ome-08', category: 'omen', title: '无声抹除的证人名录', hook: '刚刚还保持联络的外围知情者接连断讯，幕后主宰正在迅速清理所有尾巴！', suggestedImpact: '紧迫感拉满，促使队伍加快推进核心节点或提前揭露潜伏者。' },
  { id: 'ev-ome-09', category: 'omen', title: '跨越空间的冷笑广播', hook: '大 Boss 直接借广播/灵识传音叫出了主角的名字，并预告了下一阶段的残酷试炼。', suggestedImpact: 'Boss 威压全开，若心智壁垒检定通过可反推其所在方位。' },
  { id: 'ev-ome-10', category: 'omen', title: '天空异色与万籁俱寂', hook: '飞鸟惊散、街灯齐灭，苍穹染上一层不祥的绛紫余光，终局灾变已近在咫尺。', suggestedImpact: '世界危机度 +10，提示全队抓紧在专属商店备齐最终决战物资。' },
  { id: 'ev-ome-11', category: 'omen', title: '叛逃者的临终血字警告', hook: '一名曾效忠于幕后主宰的逃兵倒在暗巷，临终抓着主角衣袖留下关键弱点只言片语。', suggestedImpact: 'Boss 倒计时 +1，但同时揭示一条可破防弱点线索！' },
  { id: 'ev-ome-12', category: 'omen', title: '镜像幻境里的终局预演', hook: '玻璃与水面短暂映出小队惨败的未来残影，警醒众人切勿落入既定死局。', suggestedImpact: '赋予主角 1 点命运重投直觉，同时敲响终局逼近警钟。' },

  // 9) squad_split (12) —— 突发分队 / 隔离 / 迷雾冲散 / 密室单拉
  { id: 'ev-spl-01', category: 'squad_split', title: '断龙石闸轰然落下', hook: '厚重防爆门/断龙石闸在轰鸣中突然坠落，将走在前后两段的队伍硬生生隔绝在两个独立区域！', suggestedImpact: '请调用 `trpg_update action="squad_split" subAction="split"` 将队伍拆成两组，分别面对机关解锁与正面拖延！' },
  { id: 'ev-spl-02', category: 'squad_split', title: '骤起迷雾冲散行踪', hook: '伸手不见五指的浓雾瞬间吞没街巷，喊声四散回荡，转眼身旁只剩下一名同伴紧握武器！', suggestedImpact: '调用 `squad_split` 进入双人小队与失散组并行探查模式，需借信号或直觉重新汇合。' },
  { id: 'ev-spl-03', category: 'squad_split', title: '失控电梯错层分离', hook: '老旧升降梯半途卡顿并骤然坠向地下夹层，把先一步踏入轿厢的成员带离了主楼层！', suggestedImpact: '调用 `squad_split` 划分上下两层编组，上层寻电闸、下层防伏击，双线联动。' },
  { id: 'ev-spl-04', category: 'squad_split', title: '幻境回廊的强制单拉', hook: '推开同一扇门却踏入了各自不同的镜像房间——唯有某位同伴恰好与主角被分在同一密室！', suggestedImpact: '调用 `squad_split` 制造高密度独处解谜与试探/心动时刻，其余成员在另一密室同步破关。' },
  { id: 'ev-spl-05', category: 'squad_split', title: '兵分两路的限时双点开关', hook: '中枢警报响起：东侧能源阀与西侧主控台必须在三分钟内同步拉下，全员扎堆已绝无可能！', suggestedImpact: '调用 `squad_split` 让玩家决定带谁同行、派谁去另一路（警惕：若派可疑人物单独行动，可能趁机藏私或动手段！）。' },
  { id: 'ev-spl-06', category: 'squad_split', title: '坍塌吊桥切断前后队', hook: '年久失修的钢索吊桥轰然断裂，先过桥的半数队员与对岸众人隔谷相望！', suggestedImpact: '调用 `squad_split` 形成两岸遥相呼应态势，远程掩护与另寻渡口并进。' },
  { id: 'ev-spl-07', category: 'squad_split', title: '暗门翻转吞入一人', hook: '书墙机关无声旋转，瞬间把一名同伴卷入密道深处，墙壁严丝合缝合拢！', suggestedImpact: '调用 `squad_split` 将失陷成员划为孤身脱困组，主队火速寻机关解救。' },
  { id: 'ev-spl-08', category: 'squad_split', title: '追兵包抄迫使诱饵分流', hook: '主力警备队迎面压境，唯有分出一支机动小队引开火力，另一支才能趁隙直插目标点！', suggestedImpact: '调用 `squad_split` 组建「诱饵吸引组」与「核心渗透组」双线推进。' },
  { id: 'ev-spl-09', category: 'squad_split', title: '列车脱钩驶向不同岔道', hook: '刺耳金属断裂声中，后节车厢脱钩并被道岔引向废弃支线，前后车厢越拉越远！', suggestedImpact: '调用 `squad_split` 分开前后车厢编组，各自化解危机并寻找汇合站点。' },
  { id: 'ev-spl-10', category: 'squad_split', title: '贵宾厅的分别传唤问话', hook: '庄园主人或督察官下令将众人分别带入不同偏厅单独问话，严禁彼此串供！', suggestedImpact: '调用 `squad_split` 制造各自孤立博弈场景，极适合心理测谎与秘密交易！' },
  { id: 'ev-spl-11', category: 'squad_split', title: '空间传送阵的随机落点', hook: '残缺传送阵光芒闪烁失稳，全员被抛射到废墟的东南与西北两处角落！', suggestedImpact: '调用 `squad_split` 建立两支异地求生小队，利用线索与信标重新集结。' },
  { id: 'ev-spl-12', category: 'squad_split', title: '暗巷突袭下的紧急冲散', hook: '烟雾弹与震爆光在队伍中央炸开，众人本能滚向不同掩体，被迫在两条平行巷道各自突围！', suggestedImpact: '调用 `squad_split` 切换分队战术编组，完成各自突围后再汇合反杀。' },

  // 10) faction_schism (12) —— 突发阵营撕裂 / 站队对决 / 独占诱惑 / 反目摊牌
  { id: 'ev-sch-01', category: 'faction_schism', title: '独占秘宝的零和诱惑', hook: '祭坛/保险库中央只静静躺着一件足以改命的至宝，规则宣告：唯有唯一认主者可带走它！', suggestedImpact: '非纯粹合作模式下，可调用 `squad_split subAction="faction_standoff"` 触发当场站队对峙或心理摊牌！' },
  { id: 'ev-sch-02', category: 'faction_schism', title: '匿名广播公开的“内鬼悬赏”', hook: '全员通讯器同时收到神秘语音：「你们当中有一人是受雇潜伏者——率先揪出他的人可免除一切惩罚并独得重赏！」', suggestedImpact: '引爆猜忌风暴！引导全员使用【🔍 技能验真】或投票摊牌，随时可能分裂阵营。' },
  { id: 'ev-sch-03', category: 'faction_schism', title: '两大派系使者的现场招安', hook: '势同水火的两股势力同时派人赶到，各自抛出丰厚条件要求在场众人立刻表态站队！', suggestedImpact: '不同背景的同伴意见瞬间撕裂，调用 `faction_standoff` 呈现鲜明派系分立。' },
  { id: 'ev-sch-04', category: 'faction_schism', title: '旧仇真相引爆的拔刀相向', hook: '一页尘封卷宗揭示了两名同行者家族/组织间的血海宿怨，大厅内剑拔弩张一触即发！', suggestedImpact: '主角需在极短时间内说服调解，或被迫站队一方进入阵营冲突。' },
  { id: 'ev-sch-05', category: 'faction_schism', title: '有限撤离名额的冷酷通告', hook: '救生艇/传送门只剩一半载客名额，谁留谁走让脆弱的临时同盟瞬间出现裂痕！', suggestedImpact: '调用 `faction_standoff` 触发拉帮结派、利益谈判甚至高信赖者暗中倒戈！' },
  { id: 'ev-sch-06', category: 'faction_schism', title: '失窃关键物引发的互指搜身', hook: '唯一的通行密钥不翼而飞，有人咬定一定藏在某位同伴的随身行囊里！', suggestedImpact: '完美契合 `deception.hiddenItems` 与 `verifyCompanionSheet`（查验随身道具），当场揪出藏私者！' },
  { id: 'ev-sch-07', category: 'faction_schism', title: '卧底密令的突然激活', hook: '一段特定暗语在空气中回荡，潜伏已久的某位成员眼神骤冷，枪口/兵刃缓缓转向了昔日同伴！', suggestedImpact: '非纯粹合作模式下，可配合 `deception subAction="trigger_betrayal"` 与 `faction_standoff` 爆发高燃反目！' },
  { id: 'ev-sch-08', category: 'faction_schism', title: '激进派与保守派的路线决裂', hook: '面对即将失控的核心装置，一半人主张立刻炸毁绝后患，另一半人坚持冒险夺取控制权！', suggestedImpact: '队伍分裂为两个理念阵营，玩家的选择决定谁与你并肩、谁成为对手。' },
  { id: 'ev-sch-09', category: 'faction_schism', title: '黑市暗标里的互相竞价', hook: '神秘拍卖官宣布每人手头筹码可暗中出价买断队友的一项豁免权或情报，信任底线岌岌可危！', suggestedImpact: '结合钱包金币与心理博弈，可和平结盟共进退，也可暗度陈仓抢占先机。' },
  { id: 'ev-sch-10', category: 'faction_schism', title: '真假队友的镜像冒充危机', hook: '转角竟走出了两位外貌声音一模一样的同伴，彼此指责对方才是怪物/间谍假扮！', suggestedImpact: '需要通过「记住的瞬间」记忆盘问或【🔍 技能验真】识别真伪，否则站错队后果严重！' },
  { id: 'ev-sch-11', category: 'faction_schism', title: '紧急投票放逐的圆桌审判', hook: '封锁室的红色圆桌亮起：唯有全员投票选出一名最可疑者暂时隔离，出口大门才会重新开启！', suggestedImpact: '直接衔接社交推理辩论与 `castSocialVote` 圆桌放逐投票！' },
  { id: 'ev-sch-12', category: 'faction_schism', title: '高信赖盟友的意外倒戈摊牌', hook: '原本你最放心托付后背的伙伴却在最关键的钥匙孔前拦住了去路：「抱歉……这件事我不能让你毁掉。」', suggestedImpact: '终极戏剧张力！在非纯粹合作且具备高信赖背叛条件时，触发震撼阵营摊牌与嘴炮/武力决断！' },
];

/* -------------------------------------------------------------------------- */
/* 2. 枚举常量：难度、节奏、Boss、感情线、队伍生态、生死复活法则、6大结局         */
/* -------------------------------------------------------------------------- */

export const DIFFICULTY_TIERS = {
  relaxed: { id: 'relaxed', label: '爽文休闲', dcOffset: -2, desc: '检定宽松、高正反馈、主角光环充足' },
  balanced: { id: 'balanced', label: '标准均衡（默认）', dcOffset: 0, desc: '挑战与机遇并重，赏罚分明' },
  hardcore: { id: 'hardcore', label: '硬核写实', dcOffset: 2, desc: '资源紧俏、失误有真实代价、讲究战术配合' },
  brutal: { id: 'brutal', label: '绝境九死一生', dcOffset: 4, desc: '高压生存、步步惊心、唯有智勇双全方能破局' },
};

export const REVEAL_STYLES = {
  'gradual-iceberg': {
    id: 'gradual-iceberg',
    label: '冰山渐进探索（默认）',
    desc: '从眼前局部切入，随行动由近及远层层揭开世界全貌，自然沉浸不灌输设定。',
  },
  'infinite-flow': {
    id: 'infinite-flow',
    label: '无限流副本闯关',
    desc: '主神/中枢空间 + 大跨度副本跳关 + 阶段通关 S~C 评级结算进商城强化！',
  },
  'open-sandbox': {
    id: 'open-sandbox',
    label: '自由开放沙盒',
    desc: '多区域非线性自由探索，多阵营声望并存，由玩家自主决定主攻方向。',
  },
  'detail-microscope': {
    id: 'detail-microscope',
    label: '沉浸细节慢炖',
    desc: '放慢镜头倍速，重生活质感、光影氛围、微表情与细腻人际羁绊推演。',
  },
  'mystery-box': {
    id: 'mystery-box',
    label: '箱庭悬疑解谜',
    desc: '高密度线索闭环、不在场证明与时间线严密咬合，抽丝剥茧直抵核心真相。',
  },
};

export const PACING_SPEED_LABELS = {
  1: '1 档 · 极慢细节控（精雕细琢每一幕对话与现场细节）',
  2: '2 档 · 细腻铺垫（注重氛围蓄力与人物关系自然发酵）',
  3: '3 档 · 标准均衡（默认 · 探索、互动与冲突推进节奏适中）',
  4: '4 档 · 紧凑高潮（少过渡寒暄，直奔冲突焦点与高能转折）',
  5: '5 档 · 无限流大跳跃速通（大跨度镜头跳切，高速闯关爽快结算）',
};

export const BOSS_ARCHETYPES = {
  mastermind: { id: 'mastermind', label: '幕后棋手（布局操盘型）' },
  calamity: { id: 'calamity', label: '天灾古神（不可名状压迫型）' },
  'anomaly-lord': { id: 'anomaly-lord', label: '异变君王（规则领域统治型）' },
  rival: { id: 'rival', label: '宿命劲敌（同代争锋成长型）' },
  'dungeon-warden': { id: 'dungeon-warden', label: '副本守关主宰（多机制试炼型）' },
};

export const DICE_SYSTEMS = {
  d20: { id: 'd20', label: 'D20 标准检定（1d20 + 修正 vs DC）' },
  '2d6': { id: '2d6', label: '2D6 叙事检定（2d6 + 修正：10+全成 / 7-9勉强 / ≤6失利）' },
  d100: { id: 'd100', label: 'D100 百分检定（1d100 ≤ 技能目标值）' },
  'pool-d6': { id: 'pool-d6', label: 'D6 骰池检定（投 Nd6 统计 ≥5 的成功骰数）' },
};

export const CHECK_PHASES = {
  pre_action: { id: 'pre_action', label: '行动/对话前先置检定', desc: '先检定成败，再据此演绎行动或台词的最终效果' },
  mid_exchange: { id: 'mid_exchange', label: '交锋对抗中即时检定', desc: '双方你来我往交锋或心理博弈的关键节点插入即时对抗' },
  post_consequence: { id: 'post_consequence', label: '行动/对话后结算检定', desc: '完成大胆行动或关键发言后，结算引发的连锁后果与反响' },
};

export const CHECK_METHODS = {
  dice: { id: 'dice', label: '标准骰子检定（D20/2D6/D100/骰池）' },
  poker_duel: { id: 'poker_duel', label: '🃏 扑克比手牌检定（玩家 vs 对手/庄家牌型对决）' },
  coin_gambit: { id: 'coin_gambit', label: '🪙 命运硬币博弈（吉凶翻面决胜）' },
  verify_duel: { id: 'verify_duel', label: '🔍 心理/验真对抗（识破伪装与藏私）' },
};

export const ROMANCE_MODES = {
  'free-organic': { id: 'free-organic', label: '自由多线自然生长（默认）', desc: '感情线不预设锁死，随互动、救援与夜谈自然升温分流' },
  'single-lock': { id: 'single-lock', label: '纯爱单线收束', desc: '确定心意后专注单一灵魂伴侣深耕羁绊' },
  'shuraba-comedy': { id: 'shuraba-comedy', label: '高互动轻喜剧修罗场', desc: '多位同伴间充满微妙吃醋、眼神交锋与端水修罗场趣味' },
  'platonic-only': { id: 'platonic-only', label: '纯热血群像战友情', desc: '不走恋爱线，专注生死托付的挚友与团队热血羁绊' },
};

export const PARTY_ECOLOGY_MODES = {
  'pure-coop': {
    id: 'pure-coop',
    label: '纯粹合作探求（默认 · 4人小队零背叛）',
    desc: '在队伙伴 100% 彼此信赖、绝无内鬼背刺，齐心协力解谜闯关与培养羁绊。',
  },
  'fog-recruitment': {
    id: 'fog-recruitment',
    label: '迷雾甄别与整合拉拢（5~12人悬疑群像）',
    desc: '登场人物立场藏于迷雾中：有人可通过交涉/利益整合并肩，有人立场相悖不可拉拢。',
  },
  'faction-pvp': {
    id: 'faction-pvp',
    label: '多阵营潜伏与对抗冲突（高烈度博弈）',
    desc: '存在卧底潜伏、派系分化乃至倒戈突袭，需时刻甄别真伪并在阵营摊牌中制胜！',
  },
};

export const RESURRECTION_LAWS = {
  'realistic-no-resurrection': {
    id: 'realistic-no-resurrection',
    label: '现实硬核铁律（真死不可复活 · 暂离可召回）',
    allowDeadRevival: false,
    allowMiaRecall: true,
    preventLethalDeath: false,
    deadBadge: '已阵亡 · 永久逝去',
    desc: '现实都市/历史悬疑法则：真死（dead）永久不可逆，严禁任何复活道具；但重伤住院/失踪暂离（mia_exited）可通过搜救或随机事件回归。',
  },
  'mystic-revival': {
    id: 'mystic-revival',
    label: '超凡秘仪复苏（奇遇/招魂圣物可逆生死）',
    allowDeadRevival: true,
    allowMiaRecall: true,
    preventLethalDeath: false,
    deadBadge: '已陨落 · 残魂待召',
    desc: '仙侠玄幻/诡异复苏/奇幻法则：陨落者可凭高阶返魂圣契、招魂秘仪或罕见奇遇重返人间（往往伴随灵魂印记代价）。',
  },
  'hub-exchange-revive': {
    id: 'hub-exchange-revive',
    label: '中枢/意识备份复活（轮回空间或义体重载）',
    allowDeadRevival: true,
    allowMiaRecall: true,
    preventLethalDeath: false,
    hubReviveCost: 180,
    deadBadge: '已淘汰 · 待中枢重构',
    desc: '无限流主神空间/赛博备份法则：副本内阵亡角色可在中枢结算或诊所消耗高额轮回点/信用点重构复活！',
  },
  'story-armor': {
    id: 'story-armor',
    label: '日常喜剧免死光环（零永久死亡）',
    allowDeadRevival: false,
    allowMiaRecall: true,
    preventLethalDeath: true,
    deadBadge: '力竭退场 · 待休整',
    desc: '田园养老/都市恋爱/青春日常法则：绝不发生残酷死亡，生命归零自动转为晕厥休整或狼狈暂离。',
  },
};

export const LIFE_STATUS_META = {
  active: { id: 'active', label: '在场', canAct: true },
  incapacitated: { id: 'incapacitated', label: '重伤濒危', canAct: false },
  mia_exited: { id: 'mia_exited', label: '失踪暂离 · 可召回', canAct: false },
  turned_hostile: { id: 'turned_hostile', label: '已叛离敌对', canAct: false },
  dead: { id: 'dead', label: '已阵亡', canAct: false },
};

export const ROMANCE_STAGES = [
  '初识',
  '熟稔',
  '在意',
  '暧昧拉扯',
  '心意相通',
  '生死挚友',
  '微妙修罗场',
];

export const ENDING_ARCHETYPES = [
  {
    key: 'true',
    label: '真结局 · 破局圆满',
    defaultHint: '集齐核心真相线索并洞悉幕后根源，以超越表象的破局之法迎来圆满终章。',
  },
  {
    key: 'heroic',
    label: '王道结局 · 正面凯旋',
    defaultHint: '堂堂正正粉碎眼下主要危机，守护同伴与立足之地，赢得众望所归的胜利。',
  },
  {
    key: 'bittersweet',
    label: '代价结局 · 残阳余烬',
    defaultHint: '在沉重取舍或禁忌代价中惨胜破关，黎明虽至却留下了难以磨灭的余响。',
  },
  {
    key: 'twist',
    label: '颠覆结局 · 改写棋局',
    defaultHint: '跳出既定阵营框架，与第三方结盟或接管核心规则，以意想不到的姿态重塑格局。',
  },
  {
    key: 'bond',
    label: '羁绊专属结局 · 与你同行',
    defaultHint: '与某位同行伙伴达成心意相通或生死挚友的至高羁绊，携手走向专属两人的未来。',
  },
  {
    key: 'doom',
    label: '坏结局 · 终局失守',
    defaultHint: '终局降临倒计时归零或全线溃败，世界滑入深渊——但解锁的经验将照亮下一周目。',
  },
];

export const DURATION_MODES = {
  'short-sprint': {
    id: 'short-sprint',
    label: '⚡ 2～3h 速通竞技短局',
    shortBadge: '⚡ 2–3h 速通排行短局',
    defaultTargetNodes: 3,
    desc: '浓缩 2～3 个核心高能关卡节点即完赛结算，按剩余金币、生命健康/存活率、等级技能与线索奇物综合打分排出第 1、2、3 名！',
  },
  'feature-4h': {
    id: 'feature-4h',
    label: '🎬 3～5h 黄金单话剧场',
    shortBadge: '🎬 3–5h 黄金剧场',
    defaultTargetNodes: 5,
    desc: '五幕起承转合多分支剧本，中盘路线自由交织并自然收敛至 6 大结局之一。',
  },
  'multi-day': {
    id: 'multi-day',
    label: '🏛 多日长线战役',
    shortBadge: '🏛 多日长线战役',
    defaultTargetNodes: 12,
    desc: '跨多日宏大史诗篇章，从容深挖阵营纵横、迷雾底牌与长线慢热感情线。',
  },
  'endless-chapters': {
    id: 'endless-chapters',
    label: '♾ 无限章节模式',
    shortBadge: '♾ 无限章节爽玩',
    defaultTargetNodes: 0,
    desc: '无终局封顶！第 1 章 → 第 2 章 → 第 3 章……每章通关发放丰厚奖励、刷新商城并无缝开启下一章，可无限爽玩！',
  },
};

export const CO_CREATION_INSPIRATION_POOLS = {
  worldHooks: [
    '暴雨封锁的浮空飞艇拍卖会，压轴拍品竟是一枚会呼吸的古神心脏',
    '百年仙门灵田突然结出刻满现代代码的仙果，三位师姐各有隐情',
    '午夜零点准时停靠的跨次元地铁，每站都是规则截然不同的试炼箱庭',
    '霓虹义体都市的地下忘忧酒馆，客人们用一段真实记忆换取一次改命委托',
    '剑道社濒临解散的秋日校园，失物仓库深处沉睡着认主的古剑与里侧校规',
    '海风吹拂的退休勇者海岛邮局，每天寄来奇幻大陆旧识的奇妙包裹与访客',
    '孤岛钟楼暴风雪夜宴，十二位受邀宾客中潜伏着改写遗嘱的神秘操盘手',
    '星际远航休眠舰提前苏醒，舰桥外漂浮着三座文明遗留的星环秘境',
    '诡异复苏时代的民俗守夜司，靠旧物封印与纸符在红月街区收容都市怪谈',
    '穿成必死反派少主的第一天，必须在破灭倒计时前把宿敌与红颜变成盟友',
  ],
  durationChoices: [
    { id: 'short-sprint', label: '⚡ 2～3h 速通竞技短局（3节点冲榜排第1/2/3名）' },
    { id: 'feature-4h', label: '🎬 3～5h 黄金单话剧场（5幕多结局有始有终）' },
    { id: 'multi-day', label: '🏛 多日长线战役（宏大阵营与深层羁绊慢炖）' },
    { id: 'endless-chapters', label: '♾ 无限章节爽玩（每章结算进商城，永不封顶）' },
  ],
  openingIdentities: [
    '身怀空白秘典/残缺奇物的破局新人（自带 4 点技能点与奇遇直觉）',
    '人脉通达的地下掮客/社团主理人（初始资金充裕，商城享专属折扣）',
    '隐藏实力的退隐王牌/转校高手（近战或枪械先手优势，气场拉满）',
    '洞察入微的诡秘侦探/灵鉴学者（擅长识破迷雾底牌与隐藏线索）',
    '受气运偏爱的天命赌徒/整活奇才（额外命运重投点，绝境总能出奇迹）',
    '温柔可靠的深夜料理人/战地医师（同伴好感起步高，擅长营地羁绊回血）',
  ],
  partyVibes: [
    '1主角 + 3性格鲜明同伴 · 纯粹合作零背叛 + 自由自然感情线',
    '高互动轻喜剧修罗场 · 同伴抢戏吐槽、微妙吃醋与篝火夜谈拉满',
    '热血生死挚友小队 · 专注战术配合、帅气合击与纯粹战友情谊',
    '迷雾悬疑群像（可拉拢可试探） · 暗藏秘密身份，需凭交涉与推理甄别真意',
    '无限流轮回闯关小队 · 强弱互补、主神空间强化兑换与高压突围',
    '治愈慢节奏日常群像 · 免死光环护体，重在烟火气生活细节与温馨陪伴',
  ],
};

export function sampleCoCreationChips(count = 6, rng = defaultRng) {
  const pickN = (arr, n) => {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(safeRandom(rng) * (i + 1));
      const tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy.slice(0, Math.min(n, copy.length));
  };
  return {
    worldHooks: pickN(CO_CREATION_INSPIRATION_POOLS.worldHooks, count),
    durationChoices: CO_CREATION_INSPIRATION_POOLS.durationChoices.slice(),
    openingIdentities: pickN(CO_CREATION_INSPIRATION_POOLS.openingIdentities, count),
    partyVibes: pickN(CO_CREATION_INSPIRATION_POOLS.partyVibes, count),
  };
}

/* -------------------------------------------------------------------------- */
/* 3. 默认全景导演配置与预设                                                     */
/* -------------------------------------------------------------------------- */

export const UI_FONT_PRESETS = {
  'system-sans': {
    id: 'system-sans',
    label: '原生清晰无衬线（默认推荐）',
    cssStack: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "HarmonyOS Sans SC", "Microsoft YaHei UI", sans-serif',
  },
  'maple-mono': {
    id: 'maple-mono',
    label: 'Maple Mono CN 等宽体',
    cssStack: '"Maple Mono CN", "JetBrains Mono", "Cascadia Mono", monospace',
  },
  'classic-serif': {
    id: 'classic-serif',
    label: '古典宋刻衬线（修仙/悬疑风）',
    cssStack: '"Noto Serif SC", "Source Han Serif SC", "Songti SC", STSong, SimSun, serif',
  },
  'cyber-mono': {
    id: 'cyber-mono',
    label: '科幻终端等宽',
    cssStack: '"JetBrains Mono", Consolas, "Courier New", "PingFang SC", monospace',
  },
};

export const UI_DENSITY_PRESETS = {
  compact: { id: 'compact', label: '紧凑高密度（默认 · 对齐宿主 13px）' },
  balanced: { id: 'balanced', label: '标准均衡' },
  relaxed: { id: 'relaxed', label: '宽松舒展' },
};

export const UI_THEME_PRESETS = {
  'starfield-glass': { id: 'starfield-glass', label: '透出星空极光毛玻璃（默认）', defaultAlpha: 0.68 },
  'pure-minimal': { id: 'pure-minimal', label: '纯透极简（融入宿主底色）', defaultAlpha: 0.42 },
  'abyss-contrast': { id: 'abyss-contrast', label: '深渊纯黑高对比', defaultAlpha: 0.92 },
  'parchment-gold': { id: 'parchment-gold', label: '古卷暗金羊皮', defaultAlpha: 0.78 },
  'cyber-grid': { id: 'cyber-grid', label: '赛博霓虹网格', defaultAlpha: 0.72 },
};

export const DEFAULT_UI_APPEARANCE = Object.freeze({
  fontSize: 13,
  fontFamily: 'system-sans',
  density: 'compact',
  theme: 'starfield-glass',
  cardAlpha: 0.68,
  backdropBlur: true,
});

export function normalizeUiAppearance(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const theme = UI_THEME_PRESETS[src.theme] ? src.theme : 'starfield-glass';
  return {
    fontSize: toClampedInt(src.fontSize, 13, 11, 20),
    fontFamily: UI_FONT_PRESETS[src.fontFamily] ? src.fontFamily : 'system-sans',
    density: UI_DENSITY_PRESETS[src.density] ? src.density : 'compact',
    theme,
    cardAlpha: toClampedFloat(src.cardAlpha, UI_THEME_PRESETS[theme].defaultAlpha, 0.3, 0.98),
    backdropBlur: typeof src.backdropBlur === 'boolean' ? src.backdropBlur : true,
  };
}

export const DEFAULT_DIRECTOR_CONFIG = Object.freeze({
  turn: 0,
  presetId: 'balanced',
  events: Object.freeze({
    enabled: true,
    frequencyTurns: 3,
    turnsSinceLastEvent: 0,
    lastCheckedAtTurns: 0,
    triggerChance: 65,
    pityMaxMisses: 2,
    consecutiveMisses: 0,
    weights: Object.freeze({
      opportunity: 25,
      ambush: 20,
      twist: 15,
      environment: 15,
      merchant: 15,
      dilemma: 15,
      comic: 10,
      omen: 10,
      squad_split: 12,
      faction_schism: 10,
    }),
    lastEvent: null,
    history: Object.freeze([]),
  }),
  randomness: Object.freeze({
    chaosLevel: 45,
    difficultyTier: 'balanced',
    lootMultiplier: 1.0,
    npcAutonomy: 55,
    fateProtection: true,
    mysteryDensity: 50,
  }),
  worldAndPacing: Object.freeze({
    revealStyle: 'gradual-iceberg',
    pacingSpeed: 3,
    stageClearRewards: true,
    worldLore: Object.freeze({
      genre: '',
      powerTier: '',
      coreRules: '',
      factionsText: '',
      worldCrisisLevel: 20,
      customNotes: '',
    }),
  }),
  boss: Object.freeze({
    enabled: true,
    name: '未知幕后主宰',
    title: '',
    archetype: 'mastermind',
    phases: 2,
    currentPhase: 1,
    powerScale: 1.0,
    doomClock: Object.freeze({
      label: '终局降临',
      value: 0,
      max: 8,
    }),
    foreshadowing: 'medium',
    allowWeaknessBreak: true,
    discoveredWeaknesses: Object.freeze([]),
  }),
  rollConfig: Object.freeze({
    triggerMode: 'manual',
    frequencyTurns: 2,
    turnsSinceLastRoll: 0,
    diceSystem: 'd20',
    baseDc: 12,
    dynamicDc: true,
    critSuccess: 20,
    critFail: 1,
    fateRerolls: Object.freeze({
      current: 2,
      max: 2,
    }),
  }),
  romanceAndParty: Object.freeze({
    romanceMode: 'free-organic',
    romanceWeight: 55,
    jealousyTension: 45,
    partyAutonomy: 70,
    campEventFreq: 2,
  }),
  partyEcology: 'pure-coop',
  resurrectionLaw: 'mystic-revival',
  mortalityAndReturn: Object.freeze({
    resurrectionLaw: 'mystic-revival',
    recallChance: 45,
    hubReviveCost: 180,
  }),
  fogOfWar: Object.freeze({
    maskHiddenSecrets: true,
    maskExactAffinity: true,
    trustGatedSheet: true,
    trustThresholds: Object.freeze({
      stats: 25,
      items: 45,
      abilities: 65,
    }),
  }),
  durationMode: 'feature-4h',
  duration: Object.freeze({
    mode: 'feature-4h',
    label: '🎬 3～5h 黄金单话剧场',
    targetNodes: 5,
    currentNode: 1,
    chapterIndex: 1,
    chapterTitle: '第一章',
    completedChapters: 0,
    sprintCompleted: false,
    lastSettledAt: null,
  }),
  shopRules: DEFAULT_SHOP_RULES,
  uiAppearance: DEFAULT_UI_APPEARANCE,
  directorAuth: Object.freeze({
    enabled: true,
    pinHash: DEFAULT_DIRECTOR_PIN_HASH,
    defaultPinHint: '默认密码 trpg2026（可在导演模式修改）',
  }),
  boardGameModules: Object.freeze({
    werewolfExile: Object.freeze({ enabled: false }),
    bloodOnClocktower: Object.freeze({ enabled: false }),
    avalonSecretRoles: Object.freeze({ enabled: false }),
    jubenshaClueSearch: Object.freeze({ enabled: false }),
    sanguoshaCombat: Object.freeze({ enabled: false }),
    cocSanity: Object.freeze({ enabled: false }),
    dndTactical: Object.freeze({ enabled: false }),
    deckbuilderRoguelike: Object.freeze({ enabled: false }),
    monopolyTrading: Object.freeze({ enabled: false }),
    texasHoldemGambit: Object.freeze({ enabled: false }),
    unoChainReaction: Object.freeze({ enabled: false }),
    catanResourceWar: Object.freeze({ enabled: false }),
  }),
});

export const DIRECTOR_PRESETS = {
  balanced: {
    id: 'balanced',
    label: '均衡标准跑团（默认）',
    desc: '每 3 拍一次随机突发奇遇/遭遇，总览手动掷骰，纯粹合作小队 + 自由自然感情线。',
    patch: {
      presetId: 'balanced',
      events: { enabled: true, frequencyTurns: 3, triggerChance: 65, pityMaxMisses: 2 },
      randomness: { chaosLevel: 45, difficultyTier: 'balanced', lootMultiplier: 1.0, npcAutonomy: 55, fateProtection: true, mysteryDensity: 50 },
      worldAndPacing: { revealStyle: 'gradual-iceberg', pacingSpeed: 3, stageClearRewards: true },
      rollConfig: { triggerMode: 'manual', frequencyTurns: 2, diceSystem: 'd20', baseDc: 12, fateRerolls: { current: 2, max: 2 } },
      romanceAndParty: { romanceMode: 'free-organic', romanceWeight: 55, jealousyTension: 45, partyAutonomy: 70, campEventFreq: 2 },
      partyEcology: 'pure-coop',
    },
  },
  'infinite-flow': {
    id: 'infinite-flow',
    label: '无限流爽快闯关',
    desc: '中枢结算空间 + 大跨度副本跳关 + 中枢兑换复活 + 通关评级商城强化！',
    patch: {
      presetId: 'infinite-flow',
      events: {
        enabled: true,
        frequencyTurns: 2,
        triggerChance: 75,
        pityMaxMisses: 1,
        weights: { opportunity: 30, ambush: 25, twist: 15, environment: 15, merchant: 25, dilemma: 15, comic: 10, omen: 15 },
      },
      randomness: { chaosLevel: 60, difficultyTier: 'balanced', lootMultiplier: 1.8, npcAutonomy: 60, fateProtection: true, mysteryDensity: 45 },
      worldAndPacing: { revealStyle: 'infinite-flow', pacingSpeed: 5, stageClearRewards: true },
      boss: { enabled: true, archetype: 'dungeon-warden', phases: 3, powerScale: 1.3 },
      rollConfig: { triggerMode: 'manual', frequencyTurns: 2, diceSystem: 'd20', baseDc: 12, fateRerolls: { current: 3, max: 3 } },
      resurrectionLaw: 'hub-exchange-revive',
    },
  },
  'chaos-fun': {
    id: 'chaos-fun',
    label: '高随机修罗场乐子团',
    desc: '高频奇遇游商、高互动轻喜剧修罗场与同伴抢戏，欢乐免死保护拉满！',
    patch: {
      presetId: 'chaos-fun',
      events: {
        enabled: true,
        frequencyTurns: 2,
        triggerChance: 85,
        pityMaxMisses: 1,
        weights: { opportunity: 30, ambush: 12, twist: 25, environment: 18, merchant: 25, dilemma: 15, comic: 30, omen: 8 },
      },
      randomness: { chaosLevel: 85, difficultyTier: 'relaxed', lootMultiplier: 2.0, npcAutonomy: 80, fateProtection: true, mysteryDensity: 60 },
      worldAndPacing: { revealStyle: 'open-sandbox', pacingSpeed: 4, stageClearRewards: true },
      rollConfig: { triggerMode: 'manual', frequencyTurns: 2, diceSystem: 'd20', baseDc: 11, critSuccess: 19, fateRerolls: { current: 3, max: 3 } },
      romanceAndParty: { romanceMode: 'shuraba-comedy', romanceWeight: 75, jealousyTension: 80, partyAutonomy: 85, campEventFreq: 2 },
      resurrectionLaw: 'story-armor',
    },
  },
  'slow-immersive': {
    id: 'slow-immersive',
    label: '沉浸慢节奏群像剧情团',
    desc: '细腻慢炖生活质感与深层人物心事，2D6 叙事检定，重在感情与人际弧光。',
    patch: {
      presetId: 'slow-immersive',
      events: {
        enabled: true,
        frequencyTurns: 5,
        triggerChance: 55,
        pityMaxMisses: 2,
        weights: { opportunity: 20, ambush: 8, twist: 18, environment: 12, merchant: 15, dilemma: 18, comic: 28, omen: 8 },
      },
      randomness: { chaosLevel: 25, difficultyTier: 'relaxed', lootMultiplier: 1.0, npcAutonomy: 75, fateProtection: true, mysteryDensity: 65 },
      worldAndPacing: { revealStyle: 'detail-microscope', pacingSpeed: 2, stageClearRewards: true },
      rollConfig: { triggerMode: 'manual', frequencyTurns: 3, diceSystem: '2d6', baseDc: 10, fateRerolls: { current: 2, max: 2 } },
      romanceAndParty: { romanceMode: 'free-organic', romanceWeight: 75, jealousyTension: 50, partyAutonomy: 80, campEventFreq: 2 },
    },
  },
  'hardcore-abyss': {
    id: 'hardcore-abyss',
    label: '硬核迷雾悬疑绝境',
    desc: '底牌档案甄别内鬼、真死不可复活、高密度线索闭环与终局倒计时，步步惊心！',
    patch: {
      presetId: 'hardcore-abyss',
      events: {
        enabled: true,
        frequencyTurns: 3,
        triggerChance: 75,
        pityMaxMisses: 1,
        weights: { opportunity: 10, ambush: 25, twist: 24, environment: 22, merchant: 10, dilemma: 25, comic: 6, omen: 25 },
      },
      randomness: { chaosLevel: 65, difficultyTier: 'hardcore', lootMultiplier: 0.9, npcAutonomy: 75, fateProtection: false, mysteryDensity: 90 },
      worldAndPacing: { revealStyle: 'mystery-box', pacingSpeed: 3, stageClearRewards: true },
      boss: { enabled: true, archetype: 'calamity', phases: 3, powerScale: 1.6, foreshadowing: 'high', doomClock: { label: '终局灾变', value: 1, max: 6 } },
      rollConfig: { triggerMode: 'manual', frequencyTurns: 2, diceSystem: 'd100', baseDc: 14, fateRerolls: { current: 1, max: 1 } },
      partyEcology: 'fog-recruitment',
      resurrectionLaw: 'realistic-no-resurrection',
      fogOfWar: { maskHiddenSecrets: true, maskExactAffinity: true },
    },
  },
};

/* -------------------------------------------------------------------------- */
/* 4. 配置归一化与预设套用                                                       */
/* -------------------------------------------------------------------------- */

export function inferResurrectionLawByGenre(genre = '') {
  const g = String(genre || '').toLowerCase();
  if (['mystery', 'detective', 'doomsday', 'historical', 'wuxia', 'steampunk'].some((k) => g.includes(k))) {
    return 'realistic-no-resurrection';
  }
  if (['infinite', 'cyberpunk', 'space'].some((k) => g.includes(k))) {
    return 'hub-exchange-revive';
  }
  if (['cozy', 'romance', 'retirement', 'campus', 'daily'].some((k) => g.includes(k))) {
    return 'story-armor';
  }
  return 'mystic-revival';
}

export function normalizeDirectorConfig(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const evSrc = src.events && typeof src.events === 'object' ? src.events : {};
  const wSrc = evSrc.weights && typeof evSrc.weights === 'object' ? evSrc.weights : {};
  const rndSrc = src.randomness && typeof src.randomness === 'object' ? src.randomness : {};
  const wpSrc = src.worldAndPacing && typeof src.worldAndPacing === 'object' ? src.worldAndPacing : {};
  const loreSrc = wpSrc.worldLore && typeof wpSrc.worldLore === 'object' ? wpSrc.worldLore : {};
  const bossSrc = src.boss && typeof src.boss === 'object' ? src.boss : {};
  const doomSrc = bossSrc.doomClock && typeof bossSrc.doomClock === 'object' ? bossSrc.doomClock : {};
  const rollSrc = src.rollConfig && typeof src.rollConfig === 'object' ? src.rollConfig : {};
  const fateSrc = rollSrc.fateRerolls && typeof rollSrc.fateRerolls === 'object' ? rollSrc.fateRerolls : {};
  const romSrc = src.romanceAndParty && typeof src.romanceAndParty === 'object' ? src.romanceAndParty : {};
  const mortSrc = src.mortalityAndReturn && typeof src.mortalityAndReturn === 'object' ? src.mortalityAndReturn : {};
  const fogSrc = src.fogOfWar && typeof src.fogOfWar === 'object' ? src.fogOfWar : {};

  const weights = {};
  for (const key of Object.keys(EVENT_CATEGORIES)) {
    weights[key] = toClampedInt(wSrc[key], DEFAULT_DIRECTOR_CONFIG.events.weights[key], 0, 100);
  }

  const turnsSinceLastEvent = toClampedInt(evSrc.turnsSinceLastEvent, 0, 0, 9999);
  const lastCheckedAtTurns = evSrc.lastCheckedAtTurns !== undefined
    ? toClampedInt(evSrc.lastCheckedAtTurns, 0, 0, turnsSinceLastEvent)
    : 0;

  const phases = toClampedInt(bossSrc.phases, DEFAULT_DIRECTOR_CONFIG.boss.phases, 1, 4);
  const doomMax = toClampedInt(doomSrc.max, DEFAULT_DIRECTOR_CONFIG.boss.doomClock.max, 2, 24);
  const fateMax = toClampedInt(fateSrc.max, DEFAULT_DIRECTOR_CONFIG.rollConfig.fateRerolls.max, 0, 10);

  const rawLaw = src.resurrectionLaw || mortSrc.resurrectionLaw;
  const resurrectionLaw = RESURRECTION_LAWS[rawLaw]
    ? rawLaw
    : (loreSrc.genre ? inferResurrectionLawByGenre(loreSrc.genre) : 'mystic-revival');

  const rawEcology = src.partyEcology || romSrc.partyEcology;
  const partyEcology = PARTY_ECOLOGY_MODES[rawEcology] ? rawEcology : 'pure-coop';

  const durSrc = src.duration && typeof src.duration === 'object' ? src.duration : {};
  const rawDurMode = src.durationMode || durSrc.mode;
  const durMode = DURATION_MODES[rawDurMode] ? rawDurMode : 'feature-4h';
  const durMeta = DURATION_MODES[durMode];
  const defaultTargetNodes = durMeta.defaultTargetNodes;
  const targetNodes = durMode === 'endless-chapters'
    ? 0
    : toClampedInt(durSrc.targetNodes, defaultTargetNodes, 2, 30);
  const chapterIndex = toClampedInt(durSrc.chapterIndex, 1, 1, 9999);

  return {
    turn: toClampedInt(src.turn, 0, 0, 999999),
    presetId: toCleanStr(src.presetId, 'balanced', 40) || 'balanced',
    events: {
      enabled: typeof evSrc.enabled === 'boolean' ? evSrc.enabled : true,
      frequencyTurns: toClampedInt(evSrc.frequencyTurns, 3, 1, 20),
      turnsSinceLastEvent,
      lastCheckedAtTurns,
      triggerChance: toClampedInt(evSrc.triggerChance, 65, 0, 100),
      pityMaxMisses: toClampedInt(evSrc.pityMaxMisses, 2, 0, 10),
      consecutiveMisses: toClampedInt(evSrc.consecutiveMisses, 0, 0, 100),
      weights,
      lastEvent: evSrc.lastEvent && typeof evSrc.lastEvent === 'object' ? { ...evSrc.lastEvent } : null,
      history: Array.isArray(evSrc.history) ? evSrc.history.slice(-20) : [],
    },
    randomness: {
      chaosLevel: toClampedInt(rndSrc.chaosLevel, 45, 0, 100),
      difficultyTier: DIFFICULTY_TIERS[rndSrc.difficultyTier] ? rndSrc.difficultyTier : 'balanced',
      lootMultiplier: toClampedFloat(rndSrc.lootMultiplier, 1.0, 0.5, 3.0),
      npcAutonomy: toClampedInt(rndSrc.npcAutonomy, 55, 0, 100),
      fateProtection: typeof rndSrc.fateProtection === 'boolean' ? rndSrc.fateProtection : true,
      mysteryDensity: toClampedInt(rndSrc.mysteryDensity, 50, 0, 100),
    },
    worldAndPacing: {
      revealStyle: REVEAL_STYLES[wpSrc.revealStyle] ? wpSrc.revealStyle : 'gradual-iceberg',
      pacingSpeed: toClampedInt(wpSrc.pacingSpeed, 3, 1, 5),
      stageClearRewards: typeof wpSrc.stageClearRewards === 'boolean' ? wpSrc.stageClearRewards : true,
      worldLore: {
        genre: toCleanStr(loreSrc.genre, '', 80),
        powerTier: toCleanStr(loreSrc.powerTier, '', 120),
        coreRules: toCleanStr(loreSrc.coreRules, '', 1200),
        factionsText: toCleanStr(loreSrc.factionsText, '', 1200),
        worldCrisisLevel: toClampedInt(loreSrc.worldCrisisLevel, 20, 0, 100),
        customNotes: toCleanStr(loreSrc.customNotes, '', 1200),
      },
    },
    boss: {
      enabled: typeof bossSrc.enabled === 'boolean' ? bossSrc.enabled : true,
      name: toCleanStr(bossSrc.name, '未知幕后主宰', 60) || '未知幕后主宰',
      title: toCleanStr(bossSrc.title, '', 80),
      archetype: BOSS_ARCHETYPES[bossSrc.archetype] ? bossSrc.archetype : 'mastermind',
      phases,
      currentPhase: toClampedInt(bossSrc.currentPhase, 1, 1, phases),
      powerScale: toClampedFloat(bossSrc.powerScale, 1.0, 0.5, 3.0),
      doomClock: {
        label: toCleanStr(doomSrc.label, '终局降临', 40) || '终局降临',
        value: toClampedInt(doomSrc.value, 0, 0, doomMax),
        max: doomMax,
      },
      foreshadowing: ['low', 'medium', 'high'].includes(bossSrc.foreshadowing) ? bossSrc.foreshadowing : 'medium',
      allowWeaknessBreak: typeof bossSrc.allowWeaknessBreak === 'boolean' ? bossSrc.allowWeaknessBreak : true,
      discoveredWeaknesses: Array.isArray(bossSrc.discoveredWeaknesses)
        ? Array.from(new Set(bossSrc.discoveredWeaknesses.map((w) => toCleanStr(String(w), '', 120)).filter(Boolean)))
        : [],
    },
    rollConfig: {
      triggerMode: ['manual', 'semi-auto', 'auto'].includes(rollSrc.triggerMode) ? rollSrc.triggerMode : 'manual',
      frequencyTurns: toClampedInt(rollSrc.frequencyTurns, 2, 0, 15),
      turnsSinceLastRoll: toClampedInt(rollSrc.turnsSinceLastRoll, 0, 0, 9999),
      diceSystem: DICE_SYSTEMS[rollSrc.diceSystem] ? rollSrc.diceSystem : 'd20',
      baseDc: toClampedInt(rollSrc.baseDc, 12, 5, 30),
      dynamicDc: typeof rollSrc.dynamicDc === 'boolean' ? rollSrc.dynamicDc : true,
      critSuccess: toClampedInt(rollSrc.critSuccess, 20, 15, 20),
      critFail: toClampedInt(rollSrc.critFail, 1, 1, 5),
      fateRerolls: {
        current: toClampedInt(fateSrc.current, fateMax, 0, Math.max(10, fateMax + 3)),
        max: fateMax,
      },
    },
    romanceAndParty: {
      romanceMode: ROMANCE_MODES[romSrc.romanceMode] ? romSrc.romanceMode : 'free-organic',
      romanceWeight: toClampedInt(romSrc.romanceWeight, 55, 0, 100),
      jealousyTension: toClampedInt(romSrc.jealousyTension, 45, 0, 100),
      partyAutonomy: toClampedInt(romSrc.partyAutonomy, 70, 0, 100),
      campEventFreq: toClampedInt(romSrc.campEventFreq, 2, 1, 10),
    },
    partyEcology,
    resurrectionLaw,
    mortalityAndReturn: {
      resurrectionLaw,
      recallChance: toClampedInt(mortSrc.recallChance, 45, 0, 100),
      hubReviveCost: toClampedInt(mortSrc.hubReviveCost, 180, 10, 5000),
    },
    fogOfWar: {
      maskHiddenSecrets: typeof fogSrc.maskHiddenSecrets === 'boolean' ? fogSrc.maskHiddenSecrets : true,
      maskExactAffinity: typeof fogSrc.maskExactAffinity === 'boolean' ? fogSrc.maskExactAffinity : true,
      trustGatedSheet: typeof fogSrc.trustGatedSheet === 'boolean' ? fogSrc.trustGatedSheet : true,
      trustThresholds: {
        stats: toClampedInt(fogSrc.trustThresholds && fogSrc.trustThresholds.stats, 25, 0, 100),
        items: toClampedInt(fogSrc.trustThresholds && fogSrc.trustThresholds.items, 45, 0, 100),
        abilities: toClampedInt(fogSrc.trustThresholds && fogSrc.trustThresholds.abilities, 65, 0, 100),
      },
    },
    durationMode: durMode,
    duration: {
      mode: durMode,
      label: durMeta.label,
      targetNodes,
      currentNode: toClampedInt(durSrc.currentNode, 1, 1, 9999),
      chapterIndex,
      chapterTitle: toCleanStr(durSrc.chapterTitle, `第 ${chapterIndex} 章`, 80) || `第 ${chapterIndex} 章`,
      completedChapters: toClampedInt(durSrc.completedChapters, 0, 0, 9999),
      sprintCompleted: Boolean(durSrc.sprintCompleted),
      lastSettledAt: typeof durSrc.lastSettledAt === 'string' ? durSrc.lastSettledAt : null,
    },
    shopRules: normalizeShopRules(src.shopRules),
    uiAppearance: normalizeUiAppearance(src.uiAppearance),
    directorAuth: (() => {
      const aSrc = src.directorAuth && typeof src.directorAuth === 'object' ? src.directorAuth : {};
      const pinHash = typeof aSrc.pinHash === 'string' && /^[a-f0-9]{64}$/i.test(aSrc.pinHash.trim())
        ? aSrc.pinHash.trim().toLowerCase()
        : DEFAULT_DIRECTOR_PIN_HASH;
      return {
        enabled: typeof aSrc.enabled === 'boolean' ? aSrc.enabled : true,
        pinHash,
        defaultPinHint: toCleanStr(aSrc.defaultPinHint, '默认密码 trpg2026（可在导演模式修改）', 100)
          || '默认密码 trpg2026（可在导演模式修改）',
      };
    })(),
    boardGameModules: (() => {
      const base = {};
      for (const k of Object.keys(DEFAULT_DIRECTOR_CONFIG.boardGameModules)) {
        const prev = src.boardGameModules && typeof src.boardGameModules[k] === 'object' ? src.boardGameModules[k] : null;
        base[k] = prev ? { ...prev, enabled: Boolean(prev.enabled) } : { enabled: false };
      }
      if (src.boardGameModules && typeof src.boardGameModules === 'object') {
        for (const [k, v] of Object.entries(src.boardGameModules)) {
          if (!base[k] && v && typeof v === 'object') base[k] = { ...v, enabled: Boolean(v.enabled) };
        }
      }
      return base;
    })(),
  };
}

function deepMergeConfig(base, patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return base;
  const out = { ...base };
  for (const [k, v] of Object.entries(patch)) {
    if (v && typeof v === 'object' && !Array.isArray(v) && base[k] && typeof base[k] === 'object' && !Array.isArray(base[k])) {
      out[k] = deepMergeConfig(base[k], v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

export function applyDirectorPreset(state, presetIdOrPatch) {
  const current = normalizeDirectorConfig(state && state.directorConfig);
  let merged = current;
  if (typeof presetIdOrPatch === 'string' && DIRECTOR_PRESETS[presetIdOrPatch]) {
    merged = deepMergeConfig(current, DIRECTOR_PRESETS[presetIdOrPatch].patch);
  } else if (presetIdOrPatch && typeof presetIdOrPatch === 'object') {
    if (typeof presetIdOrPatch.presetId === 'string' && DIRECTOR_PRESETS[presetIdOrPatch.presetId]) {
      merged = deepMergeConfig(merged, DIRECTOR_PRESETS[presetIdOrPatch.presetId].patch);
    }
    merged = deepMergeConfig(merged, presetIdOrPatch);
  }
  if (merged.mortalityAndReturn && merged.mortalityAndReturn.resurrectionLaw && !presetIdOrPatch?.resurrectionLaw) {
    merged.resurrectionLaw = merged.mortalityAndReturn.resurrectionLaw;
  } else if (merged.resurrectionLaw) {
    merged.mortalityAndReturn = { ...(merged.mortalityAndReturn || {}), resurrectionLaw: merged.resurrectionLaw };
  }
  if (presetIdOrPatch && typeof presetIdOrPatch === 'object') {
    if (presetIdOrPatch.duration && presetIdOrPatch.duration.mode && !presetIdOrPatch.durationMode) {
      merged.durationMode = presetIdOrPatch.duration.mode;
      if (!presetIdOrPatch.duration.targetNodes && DURATION_MODES[merged.durationMode]) {
        merged.duration = {
          ...merged.duration,
          targetNodes: DURATION_MODES[merged.durationMode].defaultTargetNodes,
        };
      }
    } else if (presetIdOrPatch.durationMode && DURATION_MODES[presetIdOrPatch.durationMode]) {
      merged.duration = {
        ...(merged.duration || {}),
        mode: presetIdOrPatch.durationMode,
        ...(presetIdOrPatch.duration && presetIdOrPatch.duration.targetNodes !== undefined
          ? {}
          : { targetNodes: DURATION_MODES[presetIdOrPatch.durationMode].defaultTargetNodes }),
      };
    }
  }
  const normalized = normalizeDirectorConfig(merged);
  if (state && typeof state === 'object') {
    state.directorConfig = normalized;
    if (Number(state._pendingFateRerollBonus) > 0) {
      state.directorConfig.rollConfig.fateRerolls.current += Number(state._pendingFateRerollBonus);
      delete state._pendingFateRerollBonus;
    }
    ensurePartyDossiers(state);
    if (state.characterShops || state.shop) {
      ensureCharacterShops(state);
    }
  }
  return normalized;
}

/* -------------------------------------------------------------------------- */
/* 5. 宏观剧本骨架、6大多结局收敛度与保留图鉴二周目重开 (state.blueprint)          */
/* -------------------------------------------------------------------------- */

const DEFAULT_ROUTE_BRANCHES = [
  { id: 'frontline', label: '正面破局线', desc: '迎难而上直击核心矛盾与主线对抗', progress: 15 },
  { id: 'underworld', label: '暗巷潜查线', desc: '借黑市、密道与隐秘情报从侧翼抽丝剥茧', progress: 10 },
  { id: 'faction', label: '阵营纵横线', desc: '周旋于多方势力之间合纵连横改写天平', progress: 10 },
  { id: 'anomaly', label: '奇遇秘境线', desc: '深挖异常遗迹与世界底层隐秘获取破格奇珍', progress: 5 },
  { id: 'bond', label: '群像羁绊线', desc: '解开同行伙伴心结与秘密，凝聚生死情谊', progress: 15 },
];

export function ensureBlueprint(state, overrides) {
  if (!state || typeof state !== 'object') {
    throw new Error('state 必须是合法存档对象。');
  }
  const wfBp = state.worldFramework && state.worldFramework.blueprint && typeof state.worldFramework.blueprint === 'object'
    ? state.worldFramework.blueprint
    : null;
  const raw = overrides && typeof overrides === 'object'
    ? overrides
    : ((state.blueprint && typeof state.blueprint === 'object') ? state.blueprint : (wfBp || {}));

  const unlockedSet = new Set(Array.isArray(raw.unlockedEndings) ? raw.unlockedEndings.map(String) : []);
  const unlockedRecords = Array.isArray(raw.unlockedEndingRecords) ? raw.unlockedEndingRecords.slice() : [];

  // 兼容数组或对象形式的 endings 定义
  const rawEndingsByKey = new Map();
  if (Array.isArray(raw.endings)) {
    for (const e of raw.endings) {
      if (e && typeof e === 'object') {
        const k = String(e.key || e.id || e.type || '').trim();
        if (k) rawEndingsByKey.set(k, e);
      }
    }
  } else if (raw.endings && typeof raw.endings === 'object') {
    for (const [k, e] of Object.entries(raw.endings)) {
      if (e && typeof e === 'object') rawEndingsByKey.set(k, e);
    }
  }

  const endings = ENDING_ARCHETYPES.map((arch) => {
    const prev = rawEndingsByKey.get(arch.key) || {};
    const unlocked = Boolean(prev.unlocked || unlockedSet.has(arch.key));
    if (unlocked) unlockedSet.add(arch.key);
    return {
      key: arch.key,
      label: toCleanStr(prev.label || prev.badge, arch.label, 80) || arch.label,
      title: toCleanStr(prev.title || prev.label, arch.label, 100) || arch.label,
      hint: toCleanStr(prev.hint, arch.defaultHint, 300) || arch.defaultHint,
      secretCondition: toCleanStr(prev.secretCondition || prev.condition, '', 400),
      epilogue: toCleanStr(prev.epilogue || prev.summary, '', 1200),
      convergence: toClampedInt(prev.convergence, arch.key === 'heroic' ? 20 : 10, 0, 100),
      unlocked,
      unlockedAt: prev.unlockedAt || null,
    };
  });

  const routeBranches = Array.isArray(raw.routeBranches) && raw.routeBranches.length > 0
    ? raw.routeBranches.slice(0, 6).map((b, idx) => ({
        id: toCleanStr(b && (b.id || b.key), `route-${idx + 1}`, 40),
        label: toCleanStr(b && (b.label || b.name), `路线 ${idx + 1}`, 60),
        desc: toCleanStr(b && (b.desc || b.description || b.summary), '', 240),
        progress: toClampedInt(b && b.progress, 10, 0, 100),
      }))
    : DEFAULT_ROUTE_BRANCHES.map((b) => ({ ...b }));

  const openingSnapshot = raw.openingSnapshot && typeof raw.openingSnapshot === 'object'
    ? raw.openingSnapshot
    : (state.scene && (state.revision || 0) <= 2
      ? JSON.parse(JSON.stringify(state.scene))
      : null);

  const nextBp = {
    corePremise: toCleanStr(
      raw.corePremise,
      (state.campaign && state.campaign.tagline) || '表象危机之下潜藏着足以改写各方命运的深层真相。',
      800,
    ),
    centralConflict: toCleanStr(
      raw.centralConflict,
      '在倒计时归零前查明幕后棋局，在阵营利益、伙伴羁绊与破局代价之间走出属于自己的终章。',
      800,
    ),
    runCount: toClampedInt(raw.runCount, 1, 1, 9999),
    routeBranches,
    endings,
    unlockedEndings: Array.from(unlockedSet),
    unlockedEndingRecords: unlockedRecords,
    openingSnapshot,
  };
  if (state.blueprint && typeof state.blueprint === 'object' && !Array.isArray(state.blueprint)) {
    Object.assign(state.blueprint, nextBp);
  } else {
    state.blueprint = nextBp;
  }
  return state.blueprint;
}

export function updateBlueprint(state, patch = {}) {
  const bp = ensureBlueprint(state);
  if (typeof patch.corePremise === 'string' && patch.corePremise.trim()) {
    bp.corePremise = patch.corePremise.trim().slice(0, 800);
  }
  if (typeof patch.centralConflict === 'string' && patch.centralConflict.trim()) {
    bp.centralConflict = patch.centralConflict.trim().slice(0, 800);
  }
  if (Array.isArray(patch.routeBranches) && patch.routeBranches.length) {
    for (const rb of patch.routeBranches) {
      if (!rb || typeof rb !== 'object') continue;
      const target = bp.routeBranches.find((x) => x.id === rb.id || x.label === rb.label);
      if (target) {
        if (typeof rb.label === 'string' && rb.label.trim()) target.label = rb.label.trim();
        if (typeof rb.desc === 'string') target.desc = rb.desc.trim();
        if (Number.isFinite(Number(rb.progress))) target.progress = clamp(Math.trunc(Number(rb.progress)), 0, 100);
        if (Number.isFinite(Number(rb.delta))) target.progress = clamp(target.progress + Math.trunc(Number(rb.delta)), 0, 100);
      } else if (bp.routeBranches.length < 6 && rb.label) {
        bp.routeBranches.push({
          id: toCleanStr(rb.id, `route-${bp.routeBranches.length + 1}`, 40),
          label: toCleanStr(rb.label, '新分支路线', 60),
          desc: toCleanStr(rb.desc, '', 240),
          progress: toClampedInt(rb.progress, 15, 0, 100),
        });
      }
    }
  }
  if (patch.convergence && typeof patch.convergence === 'object') {
    for (const [key, val] of Object.entries(patch.convergence)) {
      const ending = bp.endings.find((e) => e.key === key);
      if (ending && Number.isFinite(Number(val))) {
        ending.convergence = clamp(Math.trunc(Number(val)), 0, 100);
      }
    }
  }
  if (patch.convergenceDelta && typeof patch.convergenceDelta === 'object') {
    for (const [key, delta] of Object.entries(patch.convergenceDelta)) {
      const ending = bp.endings.find((e) => e.key === key);
      if (ending && Number.isFinite(Number(delta))) {
        ending.convergence = clamp(ending.convergence + Math.trunc(Number(delta)), 0, 100);
      }
    }
  }
  if (Array.isArray(patch.endings)) {
    for (const item of patch.endings) {
      if (!item || typeof item !== 'object') continue;
      const ending = bp.endings.find((e) => e.key === (item.key || item.id));
      if (!ending) continue;
      if (typeof item.label === 'string' && item.label.trim()) ending.label = item.label.trim();
      if (typeof item.title === 'string' && item.title.trim()) ending.title = item.title.trim();
      if (typeof item.hint === 'string' && item.hint.trim()) ending.hint = item.hint.trim();
      if (typeof item.epilogue === 'string') ending.epilogue = item.epilogue.trim();
      if (typeof item.secretCondition === 'string') ending.secretCondition = item.secretCondition.trim();
      if (Number.isFinite(Number(item.convergence))) {
        ending.convergence = clamp(Math.trunc(Number(item.convergence)), 0, 100);
      }
    }
  }
  if (patch.unlockEnding) {
    unlockEnding(state, patch.unlockEnding, patch);
  }
  return bp;
}

export function unlockEnding(state, endingKey, details = {}) {
  const bp = ensureBlueprint(state);
  const key = ENDING_ARCHETYPES.some((a) => a.key === endingKey) ? endingKey : 'heroic';
  const ending = bp.endings.find((e) => e.key === key);
  const now = nowIso();
  if (ending) {
    ending.unlocked = true;
    ending.unlockedAt = now;
    ending.convergence = 100;
    if (typeof details.title === 'string' && details.title.trim()) ending.title = details.title.trim();
    if (typeof details.epilogue === 'string' && details.epilogue.trim()) ending.epilogue = details.epilogue.trim();
  }
  if (!bp.unlockedEndings.includes(key)) {
    bp.unlockedEndings.push(key);
  }
  bp.unlockedEndingRecords.push({
    key,
    title: (ending && ending.title) || details.title || key,
    epilogue: (ending && ending.epilogue) || details.epilogue || '',
    runCount: bp.runCount,
    unlockedAt: now,
  });
  return {
    unlockedKey: key,
    ending,
    unlockedCount: bp.unlockedEndings.length,
    totalEndings: bp.endings.length,
  };
}

/**
 * 同剧本新周目重置：100% 保留已解锁结局图鉴（unlockedEndings）与二周目命运徽章奖励，
 * 重置第一幕场景、Boss 倒计时、队伍存活状态与迷雾揭示标记，供玩家走全新中盘路线探索未解锁结局！
 */
export function resetRunKeepEndings(state, options = {}) {
  ensureRichSystems(state);
  const cfg = normalizeDirectorConfig(state.directorConfig);
  const bp = ensureBlueprint(state);

  bp.runCount += 1;
  for (const e of bp.endings) {
    e.convergence = e.key === 'heroic' ? 20 : 10;
  }
  for (const r of bp.routeBranches) {
    r.progress = 10;
  }

  cfg.turn = 0;
  cfg.events.turnsSinceLastEvent = 0;
  cfg.events.lastCheckedAtTurns = 0;
  cfg.events.consecutiveMisses = 0;
  cfg.events.lastEvent = null;
  cfg.rollConfig.turnsSinceLastRoll = 0;
  cfg.rollConfig.fateRerolls.current = cfg.rollConfig.fateRerolls.max;
  cfg.boss.currentPhase = 1;
  cfg.boss.doomClock.value = 0;
  if (options.keepWeaknesses !== true) {
    cfg.boss.discoveredWeaknesses = [];
  }
  state.directorConfig = cfg;

  state.ending = null;
  delete state.pendingChoice;
  state.pendingRoll = null;
  state.lastManualRoll = null;
  if (state.clock) state.clock.value = 0;

  if (state.campaign && typeof state.campaign === 'object') {
    state.campaign.status = 'playing';
    state.campaign.statusLabel = `第 ${bp.runCount} 周目进行中`;
  }

  if (state.player && typeof state.player === 'object') {
    state.player.lifeStatus = 'active';
    state.player.status = '正常';
    state.player.conditions = [];
    if (typeof state.player.maxHp === 'number') state.player.hp = state.player.maxHp;
    if (typeof state.player.maxQi === 'number') state.player.qi = state.player.maxQi;
  }

  if (Array.isArray(state.party)) {
    for (const member of state.party) {
      if (!member || typeof member !== 'object') continue;
      member.lifeStatus = 'active';
      member.status = '正常';
      member.conditions = [];
      if (typeof member.maxHp === 'number') member.hp = member.maxHp;
      if (typeof member.maxQi === 'number') member.qi = member.maxQi;
      if (options.keepRelationships !== true && member.relationship) {
        member.relationship.affinity = 20;
        member.relationship.trust = 30;
        member.relationship.stage = '初识';
        member.relationship.assistBonus = 0;
        member.relationship.memories = [];
      }
      if (options.keepRevealedSecrets !== true && Array.isArray(member.hiddenSecrets)) {
        for (const sec of member.hiddenSecrets) {
          if (sec && typeof sec === 'object') {
            sec.revealed = false;
            delete sec.revealedAt;
          }
        }
        if (cfg.partyEcology !== 'pure-coop' && member.faction !== 'ally') {
          member.factionRevealed = false;
        }
      }
    }
  }

  if (bp.openingSnapshot && typeof bp.openingSnapshot === 'object') {
    state.scene = JSON.parse(JSON.stringify(bp.openingSnapshot));
  } else if (state.scene && typeof state.scene === 'object') {
    state.scene = {
      ...state.scene,
      id: 'ng-plus-opening',
      act: `第 ${bp.runCount} 周目 · 第一幕`,
      state: '进行中',
    };
  }

  // 新周目赠送 1 枚命运徽章鼓励尝试新路线
  adjustCurrency(state, 0, { tokenDelta: 1, reason: `开启第 ${bp.runCount} 周目传承奖励` });

  if (!Array.isArray(state.log)) state.log = [];
  const nextSeq = state.log.reduce((m, x) => Math.max(m, Number(x && x.seq) || 0), 0) + 1;
  state.log.push({
    seq: nextSeq,
    kind: 'system',
    title: `开启第 ${bp.runCount} 周目`,
    text: `已保留结局图鉴（已点亮 ${bp.unlockedEndings.length}/${bp.endings.length} 个结局），回到起点开启全新路线探索！`,
    time: nowIso(),
  });

  ensurePartyDossiers(state);
  return {
    runCount: bp.runCount,
    unlockedEndings: bp.unlockedEndings.slice(),
    blueprint: bp,
  };
}

/* -------------------------------------------------------------------------- */
/* 6. 同伴剧场行动、感情线/援护、底牌档案、双层认知账本、阵营生态与生死复活法则    */
/* -------------------------------------------------------------------------- */

export function normalizePartyBeats(rawBeats, state) {
  if (!Array.isArray(rawBeats)) return [];
  const party = state && Array.isArray(state.party) ? state.party : [];
  const out = [];
  for (const item of rawBeats.slice(0, 8)) {
    if (!item || typeof item !== 'object') continue;
    const rawName = toCleanStr(item.name || item.actor || item.actorId, '', 40);
    const matched = party.find((m) => m && (m.id === item.actorId || m.name === rawName));
    const name = (matched && matched.name) || rawName;
    if (!name) continue;
    out.push({
      actorId: (matched && matched.id) || toCleanStr(item.actorId, name, 40),
      name,
      mood: toCleanStr(item.mood, '专注', 30),
      action: toCleanStr(item.action, '', 200),
      line: toCleanStr(item.line || item.dialogue || item.quote, '', 360),
      relationHint: toCleanStr(item.relationHint, '', 120),
    });
  }
  return out;
}

export function computeRomanceStage(affinity = 20, trust = 30, romanceMode = 'free-organic', currentStage = '') {
  if (currentStage === '微妙修罗场' && romanceMode === 'shuraba-comedy') return '微妙修罗场';
  if (romanceMode === 'platonic-only') {
    if (trust >= 80 || affinity >= 75) return '生死挚友';
    if (trust >= 50 || affinity >= 45) return '熟稔';
    return '初识';
  }
  if (affinity >= 80 && trust >= 70) return '心意相通';
  if (affinity >= 58) return '暧昧拉扯';
  if (affinity >= 38) return '在意';
  if (trust >= 80) return '生死挚友';
  if (affinity >= 22 || trust >= 35) return '熟稔';
  return '初识';
}

export function getCompanionAssistBonus(member) {
  if (!member || typeof member !== 'object') return 0;
  if (member.lifeStatus && member.lifeStatus !== 'active') return 0;
  if (member.faction === 'hostile' || member.faction === 'turned_hostile') return 0;
  const rel = member.relationship && typeof member.relationship === 'object' ? member.relationship : {};
  const aff = Number(rel.affinity) || 0;
  const trust = Number(rel.trust) || 0;
  const peak = Math.max(aff, trust);
  if (peak >= 85) return 3;
  if (peak >= 60) return 2;
  if (peak >= 35) return 1;
  return 0;
}

function getLifeBadge(lifeStatus, resurrectionLaw) {
  const lawMeta = RESURRECTION_LAWS[resurrectionLaw] || RESURRECTION_LAWS['mystic-revival'];
  if (lifeStatus === 'dead') return lawMeta.deadBadge;
  return LIFE_STATUS_META[lifeStatus]?.label || LIFE_STATUS_META.active.label;
}

const SECRET_CATEGORIES = new Set(['identity', 'motive', 'romance', 'allegiance', 'past']);
const FACTION_TYPES = new Set(['ally', 'neutral-recruitable', 'unrecruitable-rival', 'undercover-traitor', 'hostile']);

export function extractActorTraitEffects(actor) {
  const out = {
    trustFloor: 0,
    affinityFloor: -100,
    bypassTrustLock: false,
    immuneToBetrayal: false,
    skipVerificationNeeded: false,
    freeVerifyPerAct: false,
    verifyBonus: 0,
    antiVerifyDc: 0,
    rollBonus: 0,
    assistBonus: 0,
    pokerSwaps: 0,
    storyHooks: [],
    traitNames: [],
  };
  if (!actor || typeof actor !== 'object') return out;

  const mergeEff = (eff) => {
    if (!eff || typeof eff !== 'object') return;
    if (Number.isFinite(Number(eff.trustFloor))) out.trustFloor = Math.max(out.trustFloor, Math.trunc(Number(eff.trustFloor)));
    if (Number.isFinite(Number(eff.affinityFloor))) out.affinityFloor = Math.max(out.affinityFloor, Math.trunc(Number(eff.affinityFloor)));
    if (eff.bypassTrustLock === true) out.bypassTrustLock = true;
    if (eff.immuneToBetrayal === true) out.immuneToBetrayal = true;
    if (eff.skipVerificationNeeded === true) out.skipVerificationNeeded = true;
    if (eff.freeVerifyPerAct === true) out.freeVerifyPerAct = true;
    if (Number.isFinite(Number(eff.verifyBonus))) out.verifyBonus += Math.trunc(Number(eff.verifyBonus));
    if (Number.isFinite(Number(eff.antiVerifyDc))) out.antiVerifyDc += Math.trunc(Number(eff.antiVerifyDc));
    if (Number.isFinite(Number(eff.rollBonus))) out.rollBonus += Math.trunc(Number(eff.rollBonus));
    if (Number.isFinite(Number(eff.assistBonus))) out.assistBonus += Math.trunc(Number(eff.assistBonus));
    if (Number.isFinite(Number(eff.pokerSwaps))) out.pokerSwaps += Math.trunc(Number(eff.pokerSwaps));
    if (Array.isArray(eff.storyHooks)) {
      for (const h of eff.storyHooks) {
        if (typeof h === 'string' && h.trim() && !out.storyHooks.includes(h.trim())) out.storyHooks.push(h.trim());
      }
    }
  };

  if (actor.traitEffects && typeof actor.traitEffects === 'object') {
    mergeEff(actor.traitEffects);
  }
  if (Array.isArray(actor.traits)) {
    for (const t of actor.traits) {
      if (!t || typeof t !== 'object') continue;
      if (typeof t.name === 'string' && t.name.trim()) out.traitNames.push(t.name.trim());
      if (t.id === 'life-and-death-bond' || t.name === '生死相依') {
        mergeEff({
          trustFloor: 100,
          affinityFloor: 85,
          bypassTrustLock: true,
          immuneToBetrayal: true,
          skipVerificationNeeded: true,
          assistBonus: 2,
        });
      } else if (t.id === 'mind-reader' || t.name === '读心术士') {
        mergeEff({ freeVerifyPerAct: true, verifyBonus: 2 });
      }
      if (!actor.traitEffects && t.effects && typeof t.effects === 'object') {
        mergeEff(t.effects);
      }
      if (typeof t.storyHook === 'string' && t.storyHook.trim() && !out.storyHooks.includes(t.storyHook.trim())) {
        out.storyHooks.push(t.storyHook.trim());
      }
    }
  }
  return out;
}

export function normalizeCompanionDossier(member, rawCfg) {
  if (!member || typeof member !== 'object') return member;
  const cfg = rawCfg ? normalizeDirectorConfig(rawCfg) : DEFAULT_DIRECTOR_CONFIG;
  const romMode = cfg.romanceAndParty.romanceMode;
  const traitFx = extractActorTraitEffects(member);

  // 1) Life status (story-armor never allows permanent 'dead')
  let lifeStatus = LIFE_STATUS_META[member.lifeStatus] ? member.lifeStatus : 'active';
  if (lifeStatus === 'dead' && RESURRECTION_LAWS[cfg.resurrectionLaw]?.preventLethalDeath) {
    lifeStatus = 'incapacitated';
  }
  if (lifeStatus === 'turned_hostile' && traitFx.immuneToBetrayal) {
    lifeStatus = 'active';
  }
  member.lifeStatus = lifeStatus;
  member.lifeStatusLabel = getLifeBadge(lifeStatus, cfg.resurrectionLaw);

  // 2) Public role & Faction under partyEcology
  member.publicRole = toCleanStr(member.publicRole || member.apparentIdentity || member.role, '同行伙伴', 60);
  member.apparentIdentity = member.publicRole;

  if (cfg.partyEcology === 'pure-coop' || traitFx.immuneToBetrayal) {
    member.faction = 'ally';
    member.factionRevealed = true;
    member.recruitable = true;
  } else {
    member.faction = FACTION_TYPES.has(member.faction) ? member.faction : 'ally';
    member.factionRevealed = typeof member.factionRevealed === 'boolean'
      ? member.factionRevealed
      : (member.faction === 'ally');
    member.recruitable = typeof member.recruitable === 'boolean'
      ? member.recruitable
      : (member.faction === 'ally' || member.faction === 'neutral-recruitable');
  }

  // 3) Hidden secrets (Fog of War dossiers)
  if (!Array.isArray(member.hiddenSecrets)) {
    member.hiddenSecrets = [];
  } else {
    member.hiddenSecrets = member.hiddenSecrets
      .filter((s) => s && typeof s === 'object' && (s.truth || s.hint))
      .map((s, idx) => ({
        id: toCleanStr(s.id, `sec-${member.id || 'npc'}-${idx + 1}`, 40),
        category: SECRET_CATEGORIES.has(s.category) ? s.category : 'identity',
        hint: toCleanStr(s.hint, '言谈举止间似乎藏着未曾吐露的隐情。', 300),
        truth: toCleanStr(s.truth, '', 600),
        revealed: Boolean(s.revealed),
        ...(s.revealedAt ? { revealedAt: s.revealedAt } : {}),
      }));
  }

  // 4) Relationship & Romance / Trust / Assist Dice / Memories (honoring trait floors!)
  const rawRel = member.relationship && typeof member.relationship === 'object' ? member.relationship : {};
  let affinity = toClampedInt(rawRel.affinity, 20, -100, 100);
  let trust = toClampedInt(rawRel.trust, 30, 0, 100);
  if (traitFx.trustFloor > 0) trust = Math.max(trust, traitFx.trustFloor);
  if (traitFx.affinityFloor > -100) affinity = Math.max(affinity, traitFx.affinityFloor);

  const explicitStage = ROMANCE_STAGES.includes(rawRel.stage) ? rawRel.stage : '';
  const stage = explicitStage || computeRomanceStage(affinity, trust, romMode, rawRel.stage);
  const memories = Array.isArray(rawRel.memories)
    ? rawRel.memories.map((m) => toCleanStr(String(m), '', 200)).filter(Boolean).slice(-20)
    : [];

  member.relationship = {
    affinity,
    trust,
    stage,
    assistBonus: 0,
    memories,
  };
  member.relationship.assistBonus = Math.min(5, getCompanionAssistBonus(member) + Math.max(0, traitFx.assistBonus));

  if (traitFx.bypassTrustLock && traitFx.skipVerificationNeeded) {
    member.bondPactBadge = '💞 生死相依 · 免验真无保留';
    if (member.deception && member.deception.active) {
      member.deception.active = false;
    }
  }

  return member;
}

export function ensurePartyDossiers(state) {
  if (!state || typeof state !== 'object') return state;
  const cfg = normalizeDirectorConfig(state.directorConfig);
  state.directorConfig = cfg;

  if (state.player && typeof state.player === 'object') {
    let pLife = LIFE_STATUS_META[state.player.lifeStatus] ? state.player.lifeStatus : 'active';
    if (pLife === 'dead' && RESURRECTION_LAWS[cfg.resurrectionLaw]?.preventLethalDeath) {
      pLife = 'incapacitated';
    }
    state.player.lifeStatus = pLife;
    state.player.lifeStatusLabel = getLifeBadge(pLife, cfg.resurrectionLaw);
  }

  if (Array.isArray(state.party)) {
    for (const member of state.party) {
      normalizeCompanionDossier(member, cfg);
    }
  }
  if (Array.isArray(state.npcs)) {
    for (const npc of state.npcs) {
      normalizeCompanionDossier(npc, cfg);
    }
  }
  return state;
}

function findDossierActor(state, actorQuery) {
  const needle = String(actorQuery || '').trim().toLowerCase();
  if (!needle) {
    const err = new Error('需要指定目标角色名或 ID。');
    err.code = 'ACTOR_REQUIRED';
    throw err;
  }
  if (state.player && ['pc', 'player', '主角', String(state.player.id || '').toLowerCase(), String(state.player.name || '').toLowerCase()].includes(needle)) {
    return { actor: state.player, isPlayer: true };
  }
  const pools = [
    ...(Array.isArray(state.party) ? state.party : []),
    ...(Array.isArray(state.npcs) ? state.npcs : []),
  ];
  for (const m of pools) {
    if (!m) continue;
    if (String(m.id || '').toLowerCase() === needle || String(m.name || '').toLowerCase() === needle) {
      return { actor: m, isPlayer: false };
    }
  }
  for (const m of pools) {
    if (!m) continue;
    const nm = String(m.name || '').toLowerCase();
    if (needle.length >= 2 && (nm.includes(needle) || needle.includes(nm))) {
      return { actor: m, isPlayer: false };
    }
  }
  const err = new Error(`找不到角色「${actorQuery}」。`);
  err.code = 'ACTOR_NOT_FOUND';
  throw err;
}

export function updateCompanionRelationship(state, actorQuery, patch = {}) {
  ensurePartyDossiers(state);
  const cfg = state.directorConfig;
  const { actor, isPlayer } = findDossierActor(state, actorQuery);
  if (isPlayer) {
    return { actor: actor.name, relationship: null, summary: '主角无需维护对自身的好感度。' };
  }
  normalizeCompanionDossier(actor, cfg);
  const rel = actor.relationship;
  const prevStage = rel.stage;

  if (Number.isFinite(Number(patch.affinity))) {
    rel.affinity = clamp(Math.trunc(Number(patch.affinity)), -100, 100);
  }
  if (Number.isFinite(Number(patch.affinityDelta))) {
    rel.affinity = clamp(rel.affinity + Math.trunc(Number(patch.affinityDelta)), -100, 100);
  }
  if (Number.isFinite(Number(patch.trust))) {
    rel.trust = clamp(Math.trunc(Number(patch.trust)), 0, 100);
  }
  if (Number.isFinite(Number(patch.trustDelta))) {
    rel.trust = clamp(rel.trust + Math.trunc(Number(patch.trustDelta)), 0, 100);
  }

  if (typeof patch.romanceStage === 'string' && ROMANCE_STAGES.includes(patch.romanceStage.trim())) {
    rel.stage = patch.romanceStage.trim();
  } else {
    rel.stage = computeRomanceStage(rel.affinity, rel.trust, cfg.romanceAndParty.romanceMode, '');
  }

  if (typeof patch.addMemory === 'string' && patch.addMemory.trim()) {
    const mem = patch.addMemory.trim().slice(0, 200);
    if (!rel.memories.includes(mem)) {
      rel.memories.push(mem);
      if (rel.memories.length > 20) rel.memories = rel.memories.slice(-20);
    }
  }

  rel.assistBonus = getCompanionAssistBonus(actor);

  // 同伴感情阶段升温时，解锁该同伴专属商店的里程碑条件刷新！
  if (rel.stage !== prevStage && state.characterShops) {
    grantShopConditionRefresh(state, 'bond_stage_up', actor.id);
  }

  // 当同伴感情阶段升至「心意相通」或「生死挚友」时，自动推高【羁绊专属结局】收敛度！
  if (rel.stage === '心意相通' || rel.stage === '生死挚友') {
    const bp = ensureBlueprint(state);
    const bondEnding = bp.endings.find((e) => e.key === 'bond');
    if (bondEnding && bondEnding.convergence < 65) {
      bondEnding.convergence = Math.max(bondEnding.convergence, 65);
    }
  }

  return {
    actor: actor.name,
    relationship: { ...rel, memories: rel.memories.slice() },
    summary: `【${actor.name}】感情/羁绊更新：阶段「${rel.stage}」（好感 ${rel.affinity} / 信赖 ${rel.trust}，援护骰 +${rel.assistBonus}）`,
  };
}

export function revealCharacterSecret(state, args = {}) {
  ensurePartyDossiers(state);
  const { actor } = findDossierActor(state, args.actor || args.actorId || args.name);
  if (!Array.isArray(actor.hiddenSecrets)) actor.hiddenSecrets = [];

  let targetSecret = null;
  if (typeof args.secretId === 'string' && args.secretId.trim()) {
    targetSecret = actor.hiddenSecrets.find((s) => s.id === args.secretId.trim());
  }
  if (!targetSecret && typeof args.category === 'string') {
    targetSecret = actor.hiddenSecrets.find((s) => !s.revealed && s.category === args.category);
  }
  if (!targetSecret && !args.truth) {
    targetSecret = actor.hiddenSecrets.find((s) => !s.revealed) || actor.hiddenSecrets[0] || null;
  }

  const now = nowIso();
  if (targetSecret) {
    targetSecret.revealed = true;
    targetSecret.revealedAt = now;
    if (typeof args.truth === 'string' && args.truth.trim()) {
      targetSecret.truth = args.truth.trim().slice(0, 600);
    }
  } else {
    targetSecret = {
      id: toCleanStr(args.secretId, makeRollUid('sec'), 40),
      category: SECRET_CATEGORIES.has(args.category) ? args.category : 'identity',
      hint: toCleanStr(args.hint || args.revealTitle, '已查明的隐藏真相', 300),
      truth: toCleanStr(args.truth || args.revealTitle, '隐藏底牌已揭晓', 600),
      revealed: true,
      revealedAt: now,
    };
    actor.hiddenSecrets.push(targetSecret);
  }

  if (typeof args.newPublicRole === 'string' && args.newPublicRole.trim()) {
    actor.publicRole = args.newPublicRole.trim().slice(0, 60);
    actor.apparentIdentity = actor.publicRole;
    actor.role = actor.publicRole;
  }
  if (typeof args.faction === 'string' && FACTION_TYPES.has(args.faction)) {
    actor.faction = args.faction;
  }
  if (args.revealFaction === true || targetSecret.category === 'allegiance' || targetSecret.category === 'identity') {
    actor.factionRevealed = true;
  }

  const banner = `🔓 迷雾底牌揭晓 · 【${actor.name}】：${targetSecret.truth}`;
  return {
    actor: actor.name,
    secret: { ...targetSecret },
    publicRole: actor.publicRole,
    faction: actor.faction,
    banner,
  };
}

export function transitionActorLifeStatus(state, actorQuery, targetStatus, options = {}) {
  ensurePartyDossiers(state);
  const cfg = state.directorConfig;
  const law = RESURRECTION_LAWS[cfg.resurrectionLaw] || RESURRECTION_LAWS['mystic-revival'];
  const { actor, isPlayer } = findDossierActor(state, actorQuery);

  if (!LIFE_STATUS_META[targetStatus]) {
    const err = new Error(`不支持的生命/在队状态：${String(targetStatus)}`);
    err.code = 'INVALID_LIFE_STATUS';
    throw err;
  }

  const prevStatus = actor.lifeStatus || 'active';

  // 从 dead 试图恢复为在队/存活时，严格执行世界观复活法则！
  if (prevStatus === 'dead' && targetStatus !== 'dead') {
    if (!law.allowDeadRevival) {
      const err = new Error(
        `当前世界观适用【${law.label}】：「${actor.name}」已永久阵亡（dead），严禁复活！（仅 mia_exited 失踪暂离角色可被召回）`,
      );
      err.code = 'RESURRECTION_FORBIDDEN_BY_LAW';
      throw err;
    }
    if (cfg.resurrectionLaw === 'hub-exchange-revive' && options.payHubCost === true) {
      const cost = cfg.mortalityAndReturn.hubReviveCost || 180;
      adjustCurrency(state, -cost, { reason: `中枢重构复活「${actor.name}」` });
    }
    if (cfg.resurrectionLaw === 'mystic-revival') {
      const costTrait = toCleanStr(options.mutationTrait, '逆命返魂·灵脉印记', 40);
      if (!Array.isArray(actor.tags)) actor.tags = [];
      if (costTrait && !actor.tags.includes(costTrait)) actor.tags.push(costTrait);
    }
  }

  let finalStatus = targetStatus;
  if (finalStatus === 'dead' && law.preventLethalDeath) {
    // 轻松日常/喜剧免死法则下，永不真死，自动转为重伤晕厥或狼狈暂离
    finalStatus = options.preferExitOnKnockout === true ? 'mia_exited' : 'incapacitated';
  }
  if (finalStatus === 'turned_hostile' && !isPlayer) {
    const traitFx = extractActorTraitEffects(actor);
    if (traitFx.immuneToBetrayal) {
      const err = new Error(`「${actor.name}」持有【生死相依/免背叛】词条，免疫任何叛变与敌对转化！`);
      err.code = 'IMMUNE_TO_BETRAYAL_BY_TRAIT';
      throw err;
    }
    if (cfg.partyEcology === 'pure-coop') {
      const err = new Error('当前队伍生态为【纯粹合作探求（pure-coop）】，禁止在队同伴叛变敌对！');
      err.code = 'BETRAYAL_FORBIDDEN_IN_PURE_COOP';
      throw err;
    }
  }

  actor.lifeStatus = finalStatus;
  actor.lifeStatusLabel = getLifeBadge(finalStatus, cfg.resurrectionLaw);
  if (finalStatus === 'turned_hostile') {
    actor.faction = 'hostile';
    actor.factionRevealed = true;
    actor.status = '叛离敌对';
  } else if (finalStatus === 'dead') {
    actor.hp = 0;
    actor.status = actor.lifeStatusLabel;
  } else if (finalStatus === 'mia_exited') {
    actor.status = typeof options.reason === 'string' && options.reason.trim()
      ? options.reason.trim()
      : '失踪暂离';
  } else if (finalStatus === 'incapacitated') {
    actor.status = '重伤濒危';
  } else if (finalStatus === 'active' && prevStatus !== 'active') {
    actor.status = prevStatus === 'dead' ? '重获新生' : '重返队伍';
    if (typeof actor.maxHp === 'number' && (!actor.hp || actor.hp <= 0)) {
      actor.hp = Math.max(1, Math.ceil(actor.maxHp * 0.6));
    }
  }

  if (!isPlayer) {
    actor.relationship.assistBonus = getCompanionAssistBonus(actor);
  }

  return {
    actor: actor.name,
    previousStatus: prevStatus,
    lifeStatus: actor.lifeStatus,
    lifeStatusLabel: actor.lifeStatusLabel,
    resurrectionLaw: cfg.resurrectionLaw,
    summary: `【${actor.name}】状态变更为「${actor.lifeStatusLabel}」`,
  };
}

export function reviveOrRecallCharacter(state, actorQuery, options = {}) {
  ensurePartyDossiers(state);
  const { actor } = findDossierActor(state, actorQuery);
  const prev = actor.lifeStatus || 'active';
  if (prev === 'active') {
    return {
      actor: actor.name,
      previousStatus: 'active',
      lifeStatus: 'active',
      lifeStatusLabel: actor.lifeStatusLabel,
      summary: `【${actor.name}】当前已在场。`,
    };
  }
  if (prev === 'turned_hostile' && options.allowRedeemHostile !== true) {
    const err = new Error(`「${actor.name}」已叛离敌对，无法通过普通召回直接归队。`);
    err.code = 'HOSTILE_CANNOT_DIRECT_RECALL';
    throw err;
  }
  return transitionActorLifeStatus(state, actorQuery, 'active', {
    payHubCost: options.payHubCost === true,
    mutationTrait: options.mutationTrait,
  });
}

function describeMaskedAttitude(affinity = 20, trust = 30, stage = '初识', factionMasked = false) {
  let attitudeTag = '态度：礼貌克制，仍在观察你的行事风格';
  if (affinity >= 75) attitudeTag = '态度：目光温柔灼热，几乎掩饰不住对你的偏爱';
  else if (affinity >= 50) attitudeTag = '态度：暗生情愫，总是不自觉靠近你身侧';
  else if (affinity >= 30) attitudeTag = '态度：友善亲近，愿意听取你的主意';
  else if (affinity <= -40) attitudeTag = '态度：冷若冰霜，言辞间透着明显抵触';
  else if (affinity < 5) attitudeTag = '态度：疏离戒备，保持着安全距离';

  let trustTag = '默契：初步磨合';
  if (trust >= 80) trustTag = '默契：生死相托，一个眼神便能心领神会';
  else if (trust >= 55) trustTag = '默契：配合娴熟，关键时刻值得托付后背';
  else if (trust < 20) trustTag = '默契：心存疑虑，有所保留';

  const stanceTag = factionMasked
    ? '立场：迷雾未明（需通过试探、交涉或调查甄别能否真正整合）'
    : '立场：明确同行伙伴';

  return { attitudeTag, trustTag, stanceTag, stageHint: stage };
}

function describeVitalQualitative(actor) {
  if (!actor || typeof actor !== 'object') return '状态未知';
  if (actor.lifeStatus === 'dead') return '已无生息';
  if (actor.lifeStatus === 'incapacitated') return '重伤垂危';
  if (actor.lifeStatus === 'mia_exited') return '行踪不明';
  let ratio = 1;
  if (typeof actor.hp === 'number' && typeof actor.maxHp === 'number' && actor.maxHp > 0) {
    ratio = actor.hp / actor.maxHp;
  } else if (Array.isArray(actor.customStats) && actor.customStats.length > 0) {
    const hpBar = actor.customStats.find((s) => s && s.hp) || actor.customStats[0];
    if (hpBar && Number(hpBar.max) > 0) ratio = Number(hpBar.value) / Number(hpBar.max);
  }
  if (ratio >= 0.85) return '气息平稳 · 精神饱满';
  if (ratio >= 0.5) return '略有消耗 · 仍具战力';
  if (ratio >= 0.25) return '带伤微喘 · 状态吃紧';
  return '伤势沉重 · 摇摇欲坠';
}

/* -------------------------------------------------------------------------- */
/* 6B. 双层真实/认知账本 (trueSheet vs perceivedBy[viewerId][targetId])         */
/* -------------------------------------------------------------------------- */

export function ensurePerceivedLedger(state) {
  if (!state || typeof state !== 'object') throw new Error('state 必须是合法存档对象。');
  if (!state.perceivedBy || typeof state.perceivedBy !== 'object' || Array.isArray(state.perceivedBy)) {
    state.perceivedBy = {};
  }
  return state.perceivedBy;
}

export function updatePerceivedSheet(state, spec = {}) {
  const ledger = ensurePerceivedLedger(state);
  const viewerId = toCleanStr(spec.viewerId, (state.player && state.player.id) || 'pc', 60) || 'pc';
  const targetId = toCleanStr(spec.targetActorId || spec.targetId || spec.actorId || spec.actor, '', 60);
  if (!targetId) {
    const err = new Error('updatePerceivedSheet 需要指定 targetActorId。');
    err.code = 'TARGET_ACTOR_REQUIRED';
    throw err;
  }
  if (!ledger[viewerId] || typeof ledger[viewerId] !== 'object') {
    ledger[viewerId] = {};
  }
  const prev = ledger[viewerId][targetId] && typeof ledger[viewerId][targetId] === 'object'
    ? ledger[viewerId][targetId]
    : { notes: [] };

  const next = {
    ...prev,
    notes: Array.isArray(prev.notes) ? prev.notes.slice() : [],
    source: toCleanStr(spec.source, prev.source || 'dialogue', 40) || 'dialogue',
    updatedAt: nowIso(),
  };

  if (typeof spec.knownRole === 'string' && spec.knownRole.trim()) next.knownRole = spec.knownRole.trim().slice(0, 80);
  if (typeof spec.knownBio === 'string' && spec.knownBio.trim()) next.knownBio = spec.knownBio.trim().slice(0, 600);
  if (spec.attributes && typeof spec.attributes === 'object' && !Array.isArray(spec.attributes)) {
    next.attributes = { ...(prev.attributes || {}), ...spec.attributes };
  }
  if (Number.isFinite(Number(spec.hp))) next.hp = Math.trunc(Number(spec.hp));
  if (Number.isFinite(Number(spec.maxHp))) next.maxHp = Math.max(1, Math.trunc(Number(spec.maxHp)));
  if (Number.isFinite(Number(spec.qi))) next.qi = Math.trunc(Number(spec.qi));
  if (Number.isFinite(Number(spec.maxQi))) next.maxQi = Math.max(0, Math.trunc(Number(spec.maxQi)));
  if (Array.isArray(spec.customStats)) {
    next.customStats = spec.customStats.map((s) => (s && typeof s === 'object' ? { ...s } : s)).filter(Boolean);
  }
  if (Array.isArray(spec.items)) {
    next.items = spec.items.map((x) => toCleanStr(String(x), '', 120)).filter(Boolean);
  }
  if (Array.isArray(spec.abilities)) {
    next.abilities = spec.abilities.map((a) => (typeof a === 'string'
      ? { id: `p-ab-${next.notes.length + 1}`, name: a, desc: '口述/观察记录' }
      : { ...a }));
  }
  if (typeof spec.note === 'string' && spec.note.trim()) {
    const cleanNote = spec.note.trim().slice(0, 240);
    if (!next.notes.includes(cleanNote)) {
      next.notes.push(cleanNote);
      if (next.notes.length > 20) next.notes = next.notes.slice(-20);
    }
  }

  ledger[viewerId][targetId] = next;
  return {
    viewerId,
    targetActorId: targetId,
    perceived: next,
  };
}

export function adjustPerceivedVital(state, spec = {}) {
  const ledger = ensurePerceivedLedger(state);
  const viewerId = toCleanStr(spec.viewerId, (state.player && state.player.id) || 'pc', 60) || 'pc';
  const targetId = toCleanStr(spec.targetActorId || spec.targetId || spec.actorId, '', 60);
  if (!targetId) {
    const err = new Error('adjustPerceivedVital 需要指定 targetActorId。');
    err.code = 'TARGET_ACTOR_REQUIRED';
    throw err;
  }
  if (!ledger[viewerId]) ledger[viewerId] = {};
  const rec = ledger[viewerId][targetId] && typeof ledger[viewerId][targetId] === 'object'
    ? ledger[viewerId][targetId]
    : { notes: [], source: 'observation' };

  if (Number.isFinite(Number(spec.hpDelta)) && Number(spec.hpDelta) !== 0) {
    const delta = Math.trunc(Number(spec.hpDelta));
    const curHp = Number.isFinite(Number(rec.hp)) ? Number(rec.hp) : (Number.isFinite(Number(rec.maxHp)) ? Number(rec.maxHp) : 10);
    const maxHp = Number.isFinite(Number(rec.maxHp)) ? Number(rec.maxHp) : Math.max(10, curHp + Math.max(0, delta));
    rec.maxHp = maxHp;
    rec.hp = clamp(curHp + delta, 0, maxHp);
  }
  if (Number.isFinite(Number(spec.qiDelta)) && Number(spec.qiDelta) !== 0) {
    const delta = Math.trunc(Number(spec.qiDelta));
    const curQi = Number.isFinite(Number(rec.qi)) ? Number(rec.qi) : (Number.isFinite(Number(rec.maxQi)) ? Number(rec.maxQi) : 5);
    const maxQi = Number.isFinite(Number(rec.maxQi)) ? Number(rec.maxQi) : Math.max(5, curQi + Math.max(0, delta));
    rec.maxQi = maxQi;
    rec.qi = clamp(curQi + delta, 0, maxQi);
  }
  if (typeof spec.note === 'string' && spec.note.trim()) {
    if (!Array.isArray(rec.notes)) rec.notes = [];
    rec.notes.push(spec.note.trim().slice(0, 240));
    if (rec.notes.length > 20) rec.notes = rec.notes.slice(-20);
  }
  rec.updatedAt = nowIso();
  ledger[viewerId][targetId] = rec;
  return {
    viewerId,
    targetActorId: targetId,
    hp: rec.hp,
    maxHp: rec.maxHp,
    qi: rec.qi,
    maxQi: rec.maxQi,
    perceived: rec,
  };
}

function maskActorDossier(actor, cfg, viewerContext = {}) {
  const copy = JSON.parse(JSON.stringify(actor));
  const viewerId = viewerContext.viewerId || 'pc';
  const isSelf = Boolean(copy.id && String(copy.id) === String(viewerId));
  const hasNonEmptyOverrides = copy.perceivedOverrides
    && typeof copy.perceivedOverrides === 'object'
    && Object.keys(copy.perceivedOverrides).length > 0;
  const perceived = (!isSelf && viewerContext.viewerLedger && copy.id && viewerContext.viewerLedger[copy.id])
    ? viewerContext.viewerLedger[copy.id]
    : (hasNonEmptyOverrides ? copy.perceivedOverrides : null);

  const maskSecrets = cfg.fogOfWar.maskHiddenSecrets;
  const maskNums = cfg.fogOfWar.maskExactAffinity;
  const trustGated = cfg.fogOfWar.trustGatedSheet !== false;
  const thresholds = cfg.fogOfWar.trustThresholds || { stats: 25, items: 45, abilities: 65 };

  const rawTrust = Number(copy.relationship && copy.relationship.trust) || 0;
  const traitFx = extractActorTraitEffects(copy);
  const rawDeception = copy.deception && typeof copy.deception === 'object' ? copy.deception : null;
  const exposed = (rawDeception && rawDeception.exposedAspects && typeof rawDeception.exposedAspects === 'object')
    ? rawDeception.exposedAspects
    : {};
  const verified = (copy.verifiedAspects && typeof copy.verifiedAspects === 'object')
    ? copy.verifiedAspects
    : {};

  // 严防泄露：游玩模式前端投影永远不包含原始 deception 对象、trueAttributes 与 trueAbilities！
  delete copy.deception;
  if (!isSelf) {
    delete copy.trueAttributes;
    delete copy.trueAbilities;
  }

  // 游玩模式下：对非本人角色（actor.id !== viewerId）隐藏初始词条，除非信赖度 ≥ 95 或缔结【生死相依】(bypassTrustLock)！
  const traitsVisible = isSelf || Boolean(traitFx.bypassTrustLock) || rawTrust >= 95;
  if (!traitsVisible) {
    copy.traits = [];
    delete copy.traitEffects;
    copy.traitsMasked = true;
    copy.traitsMaskedHint = '🔒 需极高信赖度 (≥95) 或缔结【生死相依】方可洞悉对方词条';
  } else {
    copy.traitsMasked = false;
  }

  // 狼人杀隐藏职业底牌在未公开前受底牌档案保护
  if (maskSecrets && !isSelf && copy.socialRole && typeof copy.socialRole === 'object' && !copy.socialRole.revealed && !traitFx.bypassTrustLock) {
    copy.socialRole = {
      assigned: true,
      revealed: false,
      maskedLabel: '🐺 未知隐藏身份牌（需技能验真或决斗亮牌）',
    };
  }

  const bypassAll = isSelf || Boolean(traitFx.bypassTrustLock);
  const statsUnlocked = bypassAll || !trustGated || rawTrust >= thresholds.stats || Boolean(exposed.stats) || Boolean(verified.stats);
  const itemsUnlocked = bypassAll || !trustGated || rawTrust >= thresholds.items || Boolean(exposed.items) || Boolean(verified.items);
  const abilitiesUnlocked = bypassAll || !trustGated || rawTrust >= thresholds.abilities || Boolean(exposed.stats) || Boolean(verified.stats);

  copy.sheetLockState = {
    isSelf,
    trustGated,
    bypassedByTrait: Boolean(traitFx.bypassTrustLock),
    skipVerificationNeeded: Boolean(traitFx.skipVerificationNeeded),
    bondPactBadge: traitFx.bypassTrustLock && traitFx.skipVerificationNeeded ? '💞 生死相依 · 免验真无保留' : (copy.bondPactBadge || ''),
    statsLocked: !statsUnlocked,
    itemsLocked: !itemsUnlocked,
    abilitiesLocked: !abilitiesUnlocked,
    traitsLocked: !traitsVisible,
    hasPerceivedRecord: Boolean(perceived),
    requiredTrust: { ...thresholds },
    exposedAspects: {
      items: Boolean(exposed.items),
      stats: Boolean(exposed.stats),
      allegiance: Boolean(exposed.allegiance),
    },
    verifiedAspects: {
      items: Boolean(verified.items),
      stats: Boolean(verified.stats),
      allegiance: Boolean(verified.allegiance),
    },
  };

  // 若存在未识破的欺骗伪装（且非本人、未被免验真词条豁免），无缝替换为伪造外观，绝不露出丝毫破绽标记！
  const deceptionActive = Boolean(rawDeception && rawDeception.active && !bypassAll);
  if (deceptionActive) {
    if (rawDeception.fakeRole && !exposed.allegiance) {
      copy.publicRole = rawDeception.fakeRole;
      copy.apparentIdentity = rawDeception.fakeRole;
      copy.role = rawDeception.fakeRole;
    }
    if (statsUnlocked && !exposed.stats) {
      if (rawDeception.fakeAttributes && typeof rawDeception.fakeAttributes === 'object') {
        copy.attributes = { ...rawDeception.fakeAttributes };
      }
      if (Number.isFinite(Number(rawDeception.fakeHp))) copy.hp = Number(rawDeception.fakeHp);
      if (Number.isFinite(Number(rawDeception.fakeMaxHp))) copy.maxHp = Number(rawDeception.fakeMaxHp);
      if (abilitiesUnlocked && Array.isArray(rawDeception.fakeAbilities)) {
        copy.abilities = JSON.parse(JSON.stringify(rawDeception.fakeAbilities));
      }
    }
    if (itemsUnlocked && !exposed.items) {
      const hiddenSet = new Set(Array.isArray(rawDeception.hiddenItems) ? rawDeception.hiddenItems.map(String) : []);
      const baseItems = Array.isArray(copy.items) ? copy.items.filter((it) => !hiddenSet.has(String(it))) : [];
      const planted = Array.isArray(rawDeception.plantedFakeItems) ? rawDeception.plantedFakeItems.map(String) : [];
      copy.items = Array.from(new Set([...baseItems, ...planted]));
    }
    if (exposed.items && Array.isArray(rawDeception.hiddenItems) && rawDeception.hiddenItems.length > 0) {
      copy.discoveredContraband = rawDeception.hiddenItems.slice();
    }
  }

  // 信赖度门控 + 双层认知账本遮罩：未解锁前绝不透出后端真实数值，仅展示玩家在对话/观察中记录到的 perceivedBy 账本（若未询问则为 ?? / 未知）！
  if (!statsUnlocked) {
    copy.vitalHint = describeVitalQualitative(actor);
    copy.sheetSource = perceived ? 'perceived' : 'masked';
    if (perceived && perceived.knownRole) {
      copy.publicRole = perceived.knownRole;
      copy.apparentIdentity = perceived.knownRole;
    }
    if (perceived && perceived.attributes && typeof perceived.attributes === 'object') {
      copy.attributes = { ...perceived.attributes };
    } else if (copy.attributes && typeof copy.attributes === 'object') {
      const maskedAttrs = {};
      for (const k of Object.keys(copy.attributes)) maskedAttrs[k] = '??';
      copy.attributes = maskedAttrs;
    }
    if (perceived && Number.isFinite(Number(perceived.hp))) {
      copy.hp = Number(perceived.hp);
      copy.maxHp = Number.isFinite(Number(perceived.maxHp)) ? Number(perceived.maxHp) : null;
    } else {
      if (copy.hp !== undefined) copy.hp = null;
      if (copy.maxHp !== undefined) copy.maxHp = null;
    }
    if (perceived && Number.isFinite(Number(perceived.qi))) {
      copy.qi = Number(perceived.qi);
      copy.maxQi = Number.isFinite(Number(perceived.maxQi)) ? Number(perceived.maxQi) : null;
    } else {
      if (copy.qi !== undefined) copy.qi = null;
      if (copy.maxQi !== undefined) copy.maxQi = null;
    }
    if (perceived && Array.isArray(perceived.customStats)) {
      copy.customStats = JSON.parse(JSON.stringify(perceived.customStats));
    } else if (Array.isArray(copy.customStats)) {
      copy.customStats = copy.customStats.map((s) => ({
        ...s,
        value: '??',
        max: '??',
        qualitative: describeVitalQualitative(actor),
      }));
    }
  } else {
    copy.sheetSource = deceptionActive ? 'claimed' : 'verified';
  }

  if (!itemsUnlocked) {
    if (perceived && Array.isArray(perceived.items)) {
      copy.items = perceived.items.slice();
    } else {
      copy.items = [`🔒 需信赖度 ≥ ${thresholds.items}、对话询问或使用【🔍 技能验真】探知随身物品`];
    }
  }
  if (!abilitiesUnlocked) {
    if (perceived && Array.isArray(perceived.abilities)) {
      copy.abilities = JSON.parse(JSON.stringify(perceived.abilities));
    } else {
      copy.abilities = [{
        id: 'locked-ability',
        name: '🔒 未公开底牌招式',
        desc: `需信赖度 ≥ ${thresholds.abilities} 或【🔍 技能验真】解锁`,
      }];
    }
  }
  if (perceived && Array.isArray(perceived.notes) && perceived.notes.length > 0) {
    copy.perceivedNotes = perceived.notes.slice();
  }

  const factionMasked = !isSelf && cfg.partyEcology !== 'pure-coop' && copy.factionRevealed !== true && !exposed.allegiance && !bypassAll;

  if (maskSecrets && Array.isArray(copy.hiddenSecrets) && !bypassAll) {
    copy.hiddenSecrets = copy.hiddenSecrets.map((s) => {
      if (s && s.revealed === true) return s;
      return {
        id: s ? s.id : 'sec-masked',
        category: s ? s.category : 'identity',
        hint: (s && s.hint) || '言行细节间似乎藏着未公开的秘密。',
        revealed: false,
        maskedLabel: '🔒 未知疑点 · 需试探/调查揭开',
      };
    });
  }

  // 零剧透中立状态与印象标签：游玩模式绝不预设盖章「可靠队友 / 可靠盟友 / 在队活跃」
  if (!isSelf && copy.lifeStatus === 'active') {
    copy.lifeStatusLabel = '在场';
  }

  if (factionMasked && maskSecrets) {
    copy.faction = 'unknown';
    copy.factionLabel = '印象：尚在观察（立场未明）';
    delete copy.recruitable;
  } else if (isSelf) {
    copy.factionLabel = '本人主控';
  } else if (traitFx.bypassTrustLock) {
    copy.factionLabel = '羁绊同行者';
  } else if (exposed.allegiance || verified.allegiance) {
    const revealedFactionLabels = {
      ally: '已验明立场：同路人',
      'neutral-recruitable': '已验明立场：中立可争取',
      'unrecruitable-rival': '已验明立场：异路劲敌',
      'undercover-traitor': '潜伏内鬼（已暴露）',
      hostile: '敌对阵营',
    };
    copy.factionLabel = revealedFactionLabels[copy.faction] || '同行者';
  } else if (copy.faction === 'hostile' || copy.faction === 'undercover-traitor') {
    copy.factionLabel = copy.faction === 'hostile' ? '敌对阵营' : '潜伏内鬼（已暴露）';
  } else {
    copy.factionLabel = rawTrust >= 75
      ? '印象：彼此信任'
      : (rawTrust >= 45 ? '印象：相处融洽' : '印象：同行者（尚在了解）');
  }

  if (copy.relationship && typeof copy.relationship === 'object') {
    const obs = describeMaskedAttitude(
      copy.relationship.affinity,
      copy.relationship.trust,
      copy.relationship.stage,
      factionMasked && maskSecrets,
    );
    copy.relationship.attitudeTag = obs.attitudeTag;
    copy.relationship.trustTag = obs.trustTag;
    copy.relationship.stanceTag = copy.factionLabel;
    if (maskNums && !bypassAll) {
      copy.relationship.affinity = null;
      copy.relationship.trust = null;
      copy.relationship.numericMasked = true;
    } else {
      copy.relationship.numericMasked = false;
    }
  }

  return copy;
}

/**
 * 面向前端 UI 与联机玩家视图的双模式（游玩模式 / 导演模式）底牌档案脱敏投影：
 * - viewMode === "director"（或 gmView === true）：返回完整后端真实 trueSheet、全员专属商店、全部词条与底牌真相；
 * - viewMode === "player"（默认游玩模式）：
 *   1) 商店隔离：仅保留当前视角 viewerId 自己的专属商店，隐藏其他角色商店；
 *   2) 零剧透标签：对他人使用中立「在场 / 印象：同行者（尚在了解）」，绝不预设盖章「可靠队友」；
 *   3) 隐藏他人词条：除信赖度 ≥ 95 或缔结【生死相依】外，剥离他人 traits 与 traitDrafts；
 *   4) 严格双层认知账本：他人未解锁属性/物品仅显示 perceivedBy[viewerId][actorId] 口述/观察记录（未问则为 ?? / 未知）。
 */
export function maskStateForPlayer(state, options = {}) {
  if (!state || typeof state !== 'object') return state;
  const pcId = (state.player && state.player.id) || 'pc';
  const viewerId = toCleanStr(options.viewerId, pcId, 60) || pcId;
  const viewMode = (options.viewMode === 'director' || options.gmView === true) ? 'director' : 'player';

  const clone = JSON.parse(JSON.stringify(state));
  const cfg = normalizeDirectorConfig(clone.directorConfig);
  clone.directorConfig = cfg;

  if (viewMode === 'director') {
    clone._viewMeta = { viewMode: 'director', viewerId };
    return clone;
  }

  if (clone.lastManualRoll && clone.lastManualRoll._rollContext) {
    delete clone.lastManualRoll._rollContext;
  }

  // 游玩模式绝不向客户端暴露导演模式 PIN 哈希
  if (clone.directorConfig && clone.directorConfig.directorAuth) {
    clone.directorConfig.directorAuth = {
      enabled: Boolean(clone.directorConfig.directorAuth.enabled),
      defaultPinHint: clone.directorConfig.directorAuth.defaultPinHint,
      hasPin: Boolean(clone.directorConfig.directorAuth.pinHash),
    };
  }

  const viewerLedger = (clone.perceivedBy && typeof clone.perceivedBy === 'object' && clone.perceivedBy[viewerId])
    ? clone.perceivedBy[viewerId]
    : {};

  // 1) 商店视角隔离：游玩模式下仅暴露 viewerId 自己的专属商店
  if (clone.characterShops && typeof clone.characterShops === 'object') {
    const ownShopKey = clone.characterShops[viewerId]
      ? viewerId
      : (clone.characterShops[pcId] ? pcId : Object.keys(clone.characterShops)[0]);
    if (ownShopKey && clone.characterShops[ownShopKey]) {
      clone.characterShops = { [ownShopKey]: clone.characterShops[ownShopKey] };
      clone.activeShopActorId = ownShopKey;
      clone.shop = clone.characterShops[ownShopKey];
    } else {
      clone.characterShops = {};
    }
  }

  // 2) 若联机玩家认领的是某位同伴 (viewerId !== pcId)，也对主角 pc 执行同样严格视角隔离；否则主角本人保持完全可见
  if (clone.player && typeof clone.player === 'object' && String(clone.player.id || 'pc') !== String(viewerId)) {
    clone.player = maskActorDossier(clone.player, cfg, { viewerId, viewerLedger });
  }

  if (Array.isArray(clone.party)) {
    clone.party = clone.party.map((m) => (m && typeof m === 'object'
      ? maskActorDossier(m, cfg, { viewerId, viewerLedger })
      : m));
  }
  if (Array.isArray(clone.npcs)) {
    clone.npcs = clone.npcs.map((n) => (n && typeof n === 'object'
      ? maskActorDossier(n, cfg, { viewerId, viewerLedger })
      : n));
  }

  // 3) 仅保留 viewerId 自己的认知账本与三选一词条觉醒草稿
  if (clone.perceivedBy && typeof clone.perceivedBy === 'object') {
    clone.perceivedBy = { [viewerId]: viewerLedger };
  }
  if (clone.traitDrafts && typeof clone.traitDrafts === 'object') {
    clone.traitDrafts = clone.traitDrafts[viewerId] ? { [viewerId]: clone.traitDrafts[viewerId] } : {};
  }

  if (clone.blueprint && Array.isArray(clone.blueprint.endings) && cfg.fogOfWar.maskHiddenSecrets) {
    clone.blueprint.endings = clone.blueprint.endings.map((e) => {
      if (e && e.unlocked) return e;
      return {
        key: e.key,
        label: e.label,
        hint: e.hint,
        convergence: e.convergence,
        unlocked: false,
        unlockedAt: null,
      };
    });
  }

  clone._viewMeta = { viewMode: 'player', viewerId };
  return clone;
}

/* -------------------------------------------------------------------------- */
/* 7. 回合拍数推进、突发事件抽取（含暂离召回/超凡复活契机）与 Boss 倒计时         */
/* -------------------------------------------------------------------------- */

export function advanceTurnCounters(state, options = {}) {
  if (!state || typeof state !== 'object') {
    throw new Error('state 必须是合法存档对象。');
  }
  const cfg = normalizeDirectorConfig(state.directorConfig);
  const step = Math.max(0, Math.trunc(Number(options.turns ?? 1)));

  cfg.turn += step;

  if (options.eventOccurred === true) {
    cfg.events.turnsSinceLastEvent = 0;
    cfg.events.lastCheckedAtTurns = 0;
    cfg.events.consecutiveMisses = 0;
  } else {
    cfg.events.turnsSinceLastEvent += step;
  }

  if (options.rollOccurred === true) {
    cfg.rollConfig.turnsSinceLastRoll = 0;
  } else {
    cfg.rollConfig.turnsSinceLastRoll += step;
  }

  if (options.replenishFateOnAct === true) {
    cfg.rollConfig.fateRerolls.current = Math.max(
      cfg.rollConfig.fateRerolls.current,
      cfg.rollConfig.fateRerolls.max,
    );
  }

  state.directorConfig = cfg;

  // 推进全员专属商店的回合冷却计数，必要时推进游戏内天数
  if (step > 0 && state.characterShops && typeof state.characterShops === 'object') {
    for (const cShop of Object.values(state.characterShops)) {
      if (cShop && typeof cShop === 'object') {
        cShop.turnsSinceRefresh = (Number(cShop.turnsSinceRefresh) || 0) + step;
      }
    }
  }
  if (Number(options.daysDelta) > 0) {
    advanceWorldDay(state, Number(options.daysDelta));
  }

  const eventDue = cfg.events.enabled
    && cfg.events.turnsSinceLastEvent >= cfg.events.frequencyTurns
    && (cfg.events.turnsSinceLastEvent - cfg.events.lastCheckedAtTurns) >= cfg.events.frequencyTurns;

  const rollDue = cfg.rollConfig.frequencyTurns > 0
    && cfg.rollConfig.turnsSinceLastRoll >= cfg.rollConfig.frequencyTurns;

  return {
    turn: cfg.turn,
    turnsSinceLastEvent: cfg.events.turnsSinceLastEvent,
    turnsSinceLastRoll: cfg.rollConfig.turnsSinceLastRoll,
    eventDue,
    rollDue,
  };
}

export function advanceBossClock(state, deltaOrOptions = 1) {
  const cfg = normalizeDirectorConfig(state.directorConfig);
  const opts = typeof deltaOrOptions === 'number' ? { delta: deltaOrOptions } : (deltaOrOptions || {});
  const boss = cfg.boss;

  if (typeof opts.name === 'string' && opts.name.trim()) boss.name = opts.name.trim();
  if (typeof opts.title === 'string') boss.title = opts.title.trim();
  if (typeof opts.weakness === 'string' && opts.weakness.trim() && boss.allowWeaknessBreak) {
    const w = opts.weakness.trim();
    if (!boss.discoveredWeaknesses.includes(w)) boss.discoveredWeaknesses.push(w);
  }

  const delta = Math.trunc(Number(opts.delta ?? 0));
  let phaseAdvanced = false;
  if (delta !== 0) {
    boss.doomClock.value = clamp(boss.doomClock.value + delta, 0, boss.doomClock.max);
    if (boss.doomClock.value >= boss.doomClock.max && boss.currentPhase < boss.phases) {
      boss.currentPhase += 1;
      boss.doomClock.value = 0;
      phaseAdvanced = true;
    }
  }
  if (Number.isFinite(Number(opts.currentPhase))) {
    boss.currentPhase = clamp(Math.trunc(Number(opts.currentPhase)), 1, boss.phases);
  }

  state.directorConfig = cfg;
  if (phaseAdvanced && state.characterShops) {
    grantShopConditionRefresh(state, 'boss_phase', 'all');
  }
  return {
    boss,
    phaseAdvanced,
    doomReachedMax: boss.doomClock.value >= boss.doomClock.max,
  };
}

export function registerCustomEvent(state, spec = {}) {
  if (!state || typeof state !== 'object') {
    throw new Error('state 必须是合法存档对象。');
  }
  const title = toCleanStr(spec.title, '', 100);
  const hook = toCleanStr(spec.hook || spec.description, '', 400);
  if (!title || !hook) {
    const err = new Error('registerCustomEvent 需要非空的 title 与 hook。');
    err.code = 'INVALID_CUSTOM_EVENT';
    throw err;
  }
  const category = EVENT_CATEGORIES[spec.category] ? spec.category : 'twist';
  const catMeta = EVENT_CATEGORIES[category];
  if (!Array.isArray(state.customEventPool)) state.customEventPool = [];
  const entry = {
    id: toCleanStr(spec.id, makeRollUid('cevt'), 50),
    seedId: toCleanStr(spec.seedId || spec.id, makeRollUid('cseed'), 50),
    category,
    categoryLabel: catMeta.label,
    title,
    hook,
    suggestedImpact: toCleanStr(spec.suggestedImpact, '结合当前剧情自由展开结算或发起关键检定。', 300),
    weight: toClampedInt(spec.weight, 3, 1, 10),
    oneShot: spec.oneShot !== false,
    used: false,
    custom: true,
    createdAt: nowIso(),
  };
  state.customEventPool.push(entry);
  if (state.customEventPool.length > 80) {
    state.customEventPool = state.customEventPool.slice(-80);
  }
  return { event: entry, customPoolSize: state.customEventPool.length };
}

export function rollRandomEventIfDue(state, optionsOrRng, maybeRng) {
  if (!state || typeof state !== 'object') {
    throw new Error('state 必须是合法存档对象。');
  }
  ensureRichSystems(state);
  ensurePartyDossiers(state);
  const cfg = normalizeDirectorConfig(state.directorConfig);
  state.directorConfig = cfg;

  const opts = (optionsOrRng && typeof optionsOrRng === 'object') ? optionsOrRng : {};
  const rng = typeof optionsOrRng === 'function' ? optionsOrRng : (maybeRng || defaultRng);
  const force = opts.force === true;

  if (!force && !cfg.events.enabled) {
    return { due: false, triggered: false, reason: 'disabled', triggeredEvent: null };
  }

  const windowReached = cfg.events.turnsSinceLastEvent >= cfg.events.frequencyTurns
    && (cfg.events.turnsSinceLastEvent - cfg.events.lastCheckedAtTurns) >= cfg.events.frequencyTurns;

  if (!force && !windowReached) {
    return {
      due: false,
      triggered: false,
      reason: 'not-due',
      turnsRemaining: Math.max(1, cfg.events.frequencyTurns - (cfg.events.turnsSinceLastEvent - cfg.events.lastCheckedAtTurns)),
      triggeredEvent: null,
    };
  }

  const pityActive = cfg.events.consecutiveMisses >= cfg.events.pityMaxMisses;
  const chanceRoll = safeRandom(rng) * 100;
  const hit = force || pityActive || chanceRoll < cfg.events.triggerChance;

  if (!hit) {
    cfg.events.consecutiveMisses += 1;
    cfg.events.lastCheckedAtTurns = cfg.events.turnsSinceLastEvent;
    return {
      due: true,
      triggered: false,
      pityTriggered: false,
      consecutiveMisses: cfg.events.consecutiveMisses,
      reason: 'chance-miss',
      triggeredEvent: null,
    };
  }

  // 检查是否存在失踪暂离 (mia_exited) 或允许超凡复活 (mystic-revival + dead) 的同伴可触发回归奇遇！
  const party = Array.isArray(state.party) ? state.party : [];
  const miaAlly = party.find((m) => m && m.lifeStatus === 'mia_exited');
  const mysticDeadAlly = cfg.resurrectionLaw === 'mystic-revival'
    ? party.find((m) => m && m.lifeStatus === 'dead')
    : null;

  if (!opts.category && (miaAlly || mysticDeadAlly)) {
    const recallRoll = safeRandom(rng) * 100;
    if (miaAlly && recallRoll < cfg.mortalityAndReturn.recallChance) {
      const recallEvt = {
        id: makeRollUid('evt', rng),
        seedId: 'ev-special-mia-recall',
        category: 'opportunity',
        categoryLabel: '同伴回归契机',
        title: `失散同伴「${miaAlly.name}」的踪迹信标`,
        hook: `前方传来熟悉的暗号与打斗痕迹——此前暂离失散的「${miaAlly.name}」正被困在附近或设法与队伍汇合！`,
        suggestedImpact: `完成接应互动或检定后，可将「${miaAlly.name}」的 lifeStatus 恢复为 active 重返队伍！`,
        targetActorId: miaAlly.id,
        recallType: 'mia_recall',
        turn: cfg.turn,
        pityTriggered: !force && pityActive,
        time: nowIso(),
      };
      cfg.events.turnsSinceLastEvent = 0;
      cfg.events.lastCheckedAtTurns = 0;
      cfg.events.consecutiveMisses = 0;
      cfg.events.lastEvent = recallEvt;
      cfg.events.history.push(recallEvt);
      return { due: true, triggered: true, pityTriggered: recallEvt.pityTriggered, triggeredEvent: recallEvt };
    }
    if (mysticDeadAlly && recallRoll < Math.min(35, cfg.mortalityAndReturn.recallChance)) {
      const reviveEvt = {
        id: makeRollUid('evt', rng),
        seedId: 'ev-special-mystic-revive',
        category: 'opportunity',
        categoryLabel: '超凡返魂奇遇',
        title: `引魂古坛与「${mysticDeadAlly.name}」的残魂回响`,
        hook: `幽冥裂隙或古老祭坛泛起微光，已陨落的「${mysticDeadAlly.name}」残魂与之产生强烈共鸣，一线逆命契机近在眼前！`,
        suggestedImpact: `在超凡复苏法则下完成秘仪代价检定，可将「${mysticDeadAlly.name}」复活归队（附带返魂灵痕特质）！`,
        targetActorId: mysticDeadAlly.id,
        recallType: 'mystic_revive',
        turn: cfg.turn,
        pityTriggered: !force && pityActive,
        time: nowIso(),
      };
      cfg.events.turnsSinceLastEvent = 0;
      cfg.events.lastCheckedAtTurns = 0;
      cfg.events.consecutiveMisses = 0;
      cfg.events.lastEvent = reviveEvt;
      cfg.events.history.push(reviveEvt);
      return { due: true, triggered: true, pityTriggered: reviveEvt.pityTriggered, triggeredEvent: reviveEvt };
    }
  }

  const fortuneLv = getCharacterSkillBonus(state, 'fortune').level;
  const catKeys = Object.keys(EVENT_CATEGORIES);
  let chosenCategory = opts.category && EVENT_CATEGORIES[opts.category] ? opts.category : null;

  if (!chosenCategory) {
    const weightedCats = catKeys.map((key) => {
      let w = Number(cfg.events.weights[key]) || 0;
      if (key === 'omen' && !cfg.boss.enabled) w = 0;
      if (fortuneLv >= 3 && (key === 'opportunity' || key === 'merchant') && w > 0) {
        w = Math.round(w * 1.25);
      }
      if (key === 'comic' && cfg.romanceAndParty.romanceWeight >= 70 && w > 0) {
        w = Math.round(w * 1.35);
      }
      return { key, weight: Math.max(0, w) };
    });
    const totalWeight = weightedCats.reduce((acc, c) => acc + c.weight, 0);
    if (totalWeight <= 0) {
      chosenCategory = catKeys[Math.floor(safeRandom(rng) * catKeys.length)];
    } else {
      let threshold = safeRandom(rng) * totalWeight;
      chosenCategory = weightedCats.find((c) => c.weight > 0)?.key || weightedCats[weightedCats.length - 1].key;
      for (const item of weightedCats) {
        if (item.weight <= 0) continue;
        threshold -= item.weight;
        if (threshold <= 0) {
          chosenCategory = item.key;
          break;
        }
      }
    }
  }

  const recentSeedIds = new Set((cfg.events.history || []).slice(-6).map((e) => e.seedId));
  const customCandidates = Array.isArray(state.customEventPool)
    ? state.customEventPool.filter((ce) => ce && ce.category === chosenCategory && !(ce.oneShot && ce.used))
    : [];
  const builtInPool = EVENT_SEEDS.filter((s) => s.category === chosenCategory);
  // 优先提高 AI 动态注册的剧情定制事件出现权重，确保伏笔及时引爆！
  const expandedCustom = [];
  for (const ce of customCandidates) {
    const reps = clamp(Math.trunc(Number(ce.weight) || 3), 1, 8);
    for (let k = 0; k < reps; k += 1) expandedCustom.push(ce);
  }
  const pool = [...expandedCustom, ...builtInPool];
  const freshPool = pool.filter((s) => !recentSeedIds.has(s.seedId || s.id));
  const activePool = freshPool.length > 0 ? freshPool : pool;
  const seed = activePool[Math.floor(safeRandom(rng) * activePool.length)] || EVENT_SEEDS[0];
  if (seed && seed.custom && seed.oneShot) {
    seed.used = true;
  }
  const catMeta = EVENT_CATEGORIES[seed.category] || EVENT_CATEGORIES.opportunity;

  const triggeredEvent = {
    id: makeRollUid('evt', rng),
    seedId: seed.seedId || seed.id,
    category: seed.category,
    categoryLabel: catMeta.label,
    title: seed.title,
    hook: seed.hook,
    suggestedImpact: seed.suggestedImpact,
    custom: Boolean(seed.custom),
    turn: cfg.turn,
    pityTriggered: !force && pityActive,
    time: nowIso(),
  };

  cfg.events.turnsSinceLastEvent = 0;
  cfg.events.lastCheckedAtTurns = 0;
  cfg.events.consecutiveMisses = 0;
  cfg.events.lastEvent = triggeredEvent;
  cfg.events.history.push(triggeredEvent);
  if (cfg.events.history.length > 20) {
    cfg.events.history = cfg.events.history.slice(-20);
  }

  if (triggeredEvent.category === 'omen' && cfg.boss.enabled && opts.advanceDoomOnOmen !== false) {
    advanceBossClock(state, 1);
  }

  return {
    due: true,
    triggered: true,
    pityTriggered: triggeredEvent.pityTriggered,
    triggeredEvent,
  };
}

/* -------------------------------------------------------------------------- */
/* 8. 手动可视化检定状态机：createPendingRoll & resolveManualRoll               */
/* -------------------------------------------------------------------------- */

function parseExpressionHint(expression) {
  if (typeof expression !== 'string' || !expression.trim()) {
    return { constMod: 0, diceCount: null, diceSides: null };
  }
  const clean = expression.trim().toLowerCase().replace(/\s+/g, '');
  const tokens = clean.match(/[+-]?[^+-]+/g) || [];
  let constMod = 0;
  let diceCount = null;
  let diceSides = null;
  for (const tok of tokens) {
    let sign = 1;
    let body = tok;
    if (body[0] === '+') body = body.slice(1);
    else if (body[0] === '-') {
      sign = -1;
      body = body.slice(1);
    }
    if (body.includes('d')) {
      const [cStr, sStr] = body.split('d');
      const c = cStr === '' ? 1 : Number(cStr);
      const s = Number(sStr);
      if (Number.isInteger(c) && Number.isInteger(s) && diceSides === null) {
        diceCount = c;
        diceSides = s;
      }
    } else {
      const val = Number(body);
      if (Number.isFinite(val)) constMod += sign * Math.trunc(val);
    }
  }
  return { constMod, diceCount, diceSides };
}

function resolveAttributeBonus(state, spec = {}, parsedExprMod = 0) {
  if (Number.isFinite(Number(spec.attributeBonus))) {
    return {
      attributeName: typeof spec.attributeName === 'string' ? spec.attributeName.trim() : '属性修正',
      attributeBonus: Math.trunc(Number(spec.attributeBonus)),
    };
  }
  const player = state && state.player;
  if (player && player.attributes && typeof player.attributes === 'object' && typeof spec.attribute === 'string') {
    const rawVal = Number(player.attributes[spec.attribute]);
    if (Number.isFinite(rawVal)) {
      const mod = rawVal > 8 ? Math.floor((rawVal - 10) / 2) : Math.trunc(rawVal);
      return { attributeName: spec.attribute, attributeBonus: mod };
    }
  }
  if (parsedExprMod !== 0) {
    return { attributeName: '基础修正', attributeBonus: parsedExprMod };
  }
  return { attributeName: '', attributeBonus: 0 };
}

function computeDefaultTargetDc(cfg, diceSystem, totalBonus) {
  if (diceSystem === '2d6') return 10;
  if (diceSystem === 'd100') return clamp(55 + totalBonus * 6, 15, 92);
  if (diceSystem === 'pool-d6') {
    const tierOffset = DIFFICULTY_TIERS[cfg.randomness.difficultyTier]?.dcOffset || 0;
    return clamp(2 + Math.round(tierOffset / 2), 1, 5);
  }
  let dc = cfg.rollConfig.baseDc;
  if (cfg.rollConfig.dynamicDc) {
    dc += DIFFICULTY_TIERS[cfg.randomness.difficultyTier]?.dcOffset || 0;
  }
  return clamp(dc, 5, 30);
}

function normalizeDcForSystem(rawDc, cfg, diceSystem, totalBonus) {
  if (!Number.isFinite(Number(rawDc))) {
    return computeDefaultTargetDc(cfg, diceSystem, totalBonus);
  }
  const n = Math.trunc(Number(rawDc));
  if (diceSystem === 'pool-d6' && n > 8) {
    return clamp(Math.round((n - 6) / 4), 1, 5);
  }
  if (diceSystem === 'd100' && n <= 30) {
    return clamp(100 - (n - 5) * 4 + totalBonus * 5, 15, 95);
  }
  return clamp(n, 1, 100);
}

export function listAvailableCompanionAssists(state) {
  ensurePartyDossiers(state);
  const party = Array.isArray(state.party) ? state.party : [];
  return party
    .filter((m) => m && m.lifeStatus === 'active' && m.faction !== 'hostile' && getCompanionAssistBonus(m) > 0)
    .map((m) => ({
      actorId: m.id,
      name: m.name,
      stage: m.relationship ? m.relationship.stage : '熟稔',
      assistBonus: getCompanionAssistBonus(m),
    }));
}

export function createPendingRoll(state, spec = {}) {
  if (!state || typeof state !== 'object') {
    throw new Error('state 必须是合法存档对象。');
  }
  ensureRichSystems(state);
  ensurePartyDossiers(state);
  const cfg = normalizeDirectorConfig(state.directorConfig);
  state.directorConfig = cfg;

  const diceSystem = DICE_SYSTEMS[spec.diceSystem] ? spec.diceSystem : cfg.rollConfig.diceSystem;
  const parsedExpr = parseExpressionHint(spec.expression);
  const matchedSkill = matchSkillForRoll(state, spec);
  const skillId = matchedSkill ? matchedSkill.skillId : null;
  const skillName = matchedSkill ? matchedSkill.name : '';
  const skillLevel = matchedSkill ? matchedSkill.level : 0;
  const skillBonus = matchedSkill ? matchedSkill.bonus : 0;

  const idBonusInfo = getIdentitySkillBonus(state, skillId);
  const eqBonusInfo = getEquipmentRollBonus(state, skillId);
  const { attributeName, attributeBonus } = resolveAttributeBonus(state, spec, parsedExpr.constMod);

  const staticBonus = attributeBonus + skillBonus + idBonusInfo.bonus + eqBonusInfo.bonus;
  const baseDc = normalizeDcForSystem(spec.dc ?? spec.target, cfg, diceSystem, staticBonus);

  const preStaged = Array.isArray(state.randomizers.activeAbilityBoosts)
    ? state.randomizers.activeAbilityBoosts.splice(0)
    : [];

  const mode = ['normal', 'advantage', 'disadvantage'].includes(spec.mode) ? spec.mode : 'normal';
  const actor = typeof spec.actor === 'string' && spec.actor.trim()
    ? spec.actor.trim()
    : ((state.player && state.player.name) || '主角');
  const label = typeof spec.label === 'string' && spec.label.trim()
    ? spec.label.trim()
    : (skillName ? `${skillName}检定` : '行动检定');

  const defaultExpr = diceSystem === '2d6'
    ? '2d6'
    : (diceSystem === 'd100'
      ? '1d100'
      : (diceSystem === 'pool-d6' ? `${Math.max(2, 3 + skillLevel)}d6` : '1d20'));

  const checkPhase = CHECK_PHASES[spec.checkPhase] ? spec.checkPhase : 'pre_action';
  const checkMethod = CHECK_METHODS[spec.checkMethod] ? spec.checkMethod : 'dice';

  const pending = {
    id: typeof spec.id === 'string' && spec.id.trim() ? spec.id.trim() : makeRollUid('proll'),
    status: 'pending',
    createdAt: nowIso(),
    turn: cfg.turn,
    actor,
    label,
    checkPhase,
    checkPhaseLabel: CHECK_PHASES[checkPhase].label,
    checkMethod,
    checkMethodLabel: CHECK_METHODS[checkMethod].label,
    handSize: spec.handSize === 3 ? 3 : 5,
    opponentDifficulty: ['easy', 'normal', 'hard', 'boss'].includes(spec.opponentDifficulty) ? spec.opponentDifficulty : 'normal',
    diceSystem,
    expression: typeof spec.expression === 'string' && spec.expression.trim() ? spec.expression.trim() : defaultExpr,
    mode,
    dc: baseDc,
    baseDc,
    skillId,
    skillName,
    skillLevel,
    skillBonus,
    attributeName,
    attributeBonus,
    identityBonus: idBonusInfo.bonus,
    identityName: idBonusInfo.identityName,
    equipmentBonus: eqBonusInfo.bonus,
    equipmentItems: eqBonusInfo.items,
    availableAssists: listAvailableCompanionAssists(state),
    stagedCards: preStaged,
    stakesSuccess: toCleanStr(spec.stakesSuccess, '', 300),
    stakesFail: toCleanStr(spec.stakesFail, '', 300),
    reason: toCleanStr(spec.reason, '', 300),
  };

  state.pendingRoll = pending;
  return pending;
}

const OUTCOME_LABELS = {
  'crit-success': '大成功',
  success: '检定成功',
  partial: '勉强成功',
  fail: '检定失败',
  'crit-fail': '大失败',
};

function getNextRollSeq(rolls) {
  let max = 0;
  if (Array.isArray(rolls)) {
    for (const r of rolls) {
      const n = Number(r && r.seq);
      if (Number.isFinite(n) && n > max) max = n;
    }
  }
  return max + 1;
}

function formatSigned(n) {
  return n >= 0 ? `+${n}` : `${n}`;
}

export function resolveManualRoll(state, input = {}, rng = defaultRng) {
  if (!state || typeof state !== 'object') {
    throw new Error('state 必须是合法存档对象。');
  }
  ensureRichSystems(state, rng);
  ensurePartyDossiers(state);
  const cfg = normalizeDirectorConfig(state.directorConfig);
  state.directorConfig = cfg;

  const isReroll = input && input.reroll === true;
  if (isReroll) {
    if (cfg.rollConfig.fateRerolls.current <= 0) {
      const err = new Error('命运重投点已耗尽，无法再次重投。');
      err.code = 'NO_FATE_REROLLS';
      throw err;
    }
    cfg.rollConfig.fateRerolls.current -= 1;
  }

  let pending = state.pendingRoll;
  let preservedContext = null;

  if (!pending && isReroll && state.lastManualRoll && state.lastManualRoll._rollContext) {
    preservedContext = state.lastManualRoll._rollContext;
    pending = { ...preservedContext, stagedCards: (preservedContext.stagedCards || []).slice() };
  } else if (!pending) {
    pending = createPendingRoll(state, input);
  }

  const freshSkill = pending.skillId
    ? getCharacterSkillBonus(state, pending.skillId)
    : matchSkillForRoll(state, { label: pending.label, skillId: input.skillId });

  const skillId = freshSkill && freshSkill.skillId ? freshSkill.skillId : pending.skillId;
  const skillName = freshSkill && freshSkill.name ? freshSkill.name : pending.skillName;
  const skillLevel = freshSkill ? freshSkill.level : (pending.skillLevel || 0);
  const skillBonus = freshSkill ? freshSkill.bonus : (pending.skillBonus || 0);

  const idBonusInfo = getIdentitySkillBonus(state, skillId);
  const eqBonusInfo = getEquipmentRollBonus(state, skillId);

  // 同伴援护加值（assistActorId，重投时自动保留同一次援护）
  const assistQuery = input.assistActorId || (preservedContext && preservedContext.assistActorId) || '';
  let assistBonus = 0;
  let assistPartnerName = '';
  if (assistQuery) {
    const party = Array.isArray(state.party) ? state.party : [];
    const partner = party.find((m) => m && (m.id === assistQuery || m.name === assistQuery));
    if (partner && partner.lifeStatus === 'active' && partner.faction !== 'hostile') {
      assistBonus = getCompanionAssistBonus(partner);
      assistPartnerName = partner.name;
    }
  }

  const cardIdsToPlay = [];
  if (typeof input.abilityCardId === 'string' && input.abilityCardId.trim()) {
    cardIdsToPlay.push(input.abilityCardId.trim());
  }
  if (Array.isArray(input.abilityCardIds)) {
    for (const cid of input.abilityCardIds) {
      if (typeof cid === 'string' && cid.trim()) cardIdsToPlay.push(cid.trim());
    }
  }
  for (const cid of cardIdsToPlay) {
    const played = playCard(state, 'ability', cid, { consumeImmediately: true });
    if (played && played.card) {
      const c = played.card;
      const boost = {
        id: c.instanceId || c.id,
        tplId: c.tplId,
        name: c.name,
        rollBonus: Number(c.rollBonus) || 0,
        dcDelta: Number(c.dcDelta) || 0,
        rollMode: c.rollMode || null,
        preventFailConsequence: Boolean(c.preventFailConsequence),
        revealBossWeakness: Boolean(c.revealBossWeakness),
        onSuccessGold: Number(c.onSuccessGold) || 0,
      };
      if (!Array.isArray(pending.stagedCards)) pending.stagedCards = [];
      pending.stagedCards.push(boost);
    }
  }

  if (Array.isArray(state.randomizers.activeAbilityBoosts) && state.randomizers.activeAbilityBoosts.length > 0) {
    if (!Array.isArray(pending.stagedCards)) pending.stagedCards = [];
    pending.stagedCards.push(...state.randomizers.activeAbilityBoosts.splice(0));
  }

  const stagedCards = Array.isArray(pending.stagedCards) ? pending.stagedCards : [];

  let tempBuff = preservedContext ? preservedContext.consumedTempBuff : null;
  if (!tempBuff && state.randomizers.nextRollBuff) {
    const cand = state.randomizers.nextRollBuff;
    const targets = Array.isArray(cand.targetSkills) ? cand.targetSkills : [];
    if (targets.length === 0 || !skillId || targets.includes(skillId)) {
      tempBuff = { ...cand };
      state.randomizers.nextRollBuff = null;
    }
  }

  const customModifier = Number.isFinite(Number(input.customModifier)) ? Math.trunc(Number(input.customModifier)) : 0;
  const attributeBonus = Number(pending.attributeBonus) || 0;

  let cardRollBonus = 0;
  let cardDcDelta = 0;
  let cardModeOverride = null;
  let preventFailConsequence = false;
  let revealBossWeakness = false;
  let onSuccessGold = 0;

  for (const c of stagedCards) {
    cardRollBonus += Number(c.rollBonus) || 0;
    cardDcDelta += Number(c.dcDelta) || 0;
    if (c.rollMode === 'advantage') cardModeOverride = 'advantage';
    if (c.preventFailConsequence) preventFailConsequence = true;
    if (c.revealBossWeakness) revealBossWeakness = true;
    onSuccessGold += Number(c.onSuccessGold) || 0;
  }

  const tempRollBonus = tempBuff ? (Number(tempBuff.rollBonus) || 0) : 0;
  const tempDcDelta = tempBuff ? (Number(tempBuff.dcDelta) || 0) : 0;

  const bossWeaknessBonus = (input.againstBoss === true && cfg.boss.enabled && cfg.boss.allowWeaknessBreak)
    ? Math.min(3, cfg.boss.discoveredWeaknesses.length)
    : 0;

  const itemAndCardBonus = idBonusInfo.bonus + eqBonusInfo.bonus + cardRollBonus + tempRollBonus + bossWeaknessBonus + assistBonus;
  const totalModifier = attributeBonus + skillBonus + itemAndCardBonus + customModifier;

  let effectiveMode = ['normal', 'advantage', 'disadvantage'].includes(input.mode) ? input.mode : (pending.mode || 'normal');
  if (cardModeOverride === 'advantage') {
    effectiveMode = effectiveMode === 'disadvantage' ? 'normal' : 'advantage';
  }

  const diceSystem = DICE_SYSTEMS[input.diceSystem] ? input.diceSystem : (pending.diceSystem || cfg.rollConfig.diceSystem);
  const checkPhase = CHECK_PHASES[input.checkPhase] ? input.checkPhase : (pending.checkPhase || 'pre_action');
  const checkMethod = CHECK_METHODS[input.checkMethod] ? input.checkMethod : (pending.checkMethod || 'dice');
  const playerTraitFx = extractActorTraitEffects(state.player);
  const traitRollBonus = Number(playerTraitFx.rollBonus) || 0;

  // 若选择「🃏 扑克比手牌检定 (poker_duel)」，直接与对手/庄家展开 54 张实牌手牌牌型对决！
  if (checkMethod === 'poker_duel') {
    const handSize = (input.handSize === 3 || pending.handSize === 3) ? 3 : 5;
    const deck = buildStandard54PokerDeck();
    for (let i = deck.length - 1; i > 0; i -= 1) {
      const j = Math.floor(safeRandom(rng) * (i + 1));
      const tmp = deck[i];
      deck[i] = deck[j];
      deck[j] = tmp;
    }
    const playerHand = deck.splice(0, handSize);
    const opponentHand = deck.splice(0, handSize);

    // 支持天选赌徒词条或能力卡换牌 (swapIndices)
    const maxSwaps = Math.max(0, playerTraitFx.pokerSwaps + (stagedCards.length > 0 ? 1 : 0));
    const swapIdxList = Array.isArray(input.swapIndices)
      ? Array.from(new Set(input.swapIndices.map((x) => Math.trunc(Number(x))).filter((i) => i >= 0 && i < handSize))).slice(0, Math.max(1, maxSwaps))
      : [];
    const swappedCards = [];
    for (const idx of swapIdxList) {
      const replacement = deck.pop();
      if (replacement) {
        swappedCards.push({ index: idx, out: playerHand[idx].label, in: replacement.label });
        playerHand[idx] = replacement;
      }
    }

    const POKER_TIER_ORDER = {
      'high-card': 1,
      'one-pair': 2,
      'two-pair': 3,
      'three-of-a-kind': 4,
      straight: 5,
      flush: 6,
      'joker-wild': 6,
      'full-house': 7,
      'four-of-a-kind': 8,
      'straight-flush': 9,
      'double-joker': 10,
    };
    const pEval = evaluatePokerHand(playerHand);
    const oEval = evaluatePokerHand(opponentHand);
    const pTier = POKER_TIER_ORDER[pEval.comboKey] || 1;
    const oTier = POKER_TIER_ORDER[oEval.comboKey] || 1;
    const pHigh = Math.max(...playerHand.map((c) => c.value || 0));
    const oHigh = Math.max(...opponentHand.map((c) => c.value || 0));
    const diffBoost = Math.floor((totalModifier + traitRollBonus) / 4);
    const oppDiffPenalty = input.opponentDifficulty === 'boss' ? 2 : (input.opponentDifficulty === 'hard' ? 1 : 0);
    const pScore = pTier * 20 + pHigh + diffBoost * 10;
    const oScore = oTier * 20 + oHigh + oppDiffPenalty * 10;

    let outcomeTier = 'fail';
    if (pTier >= 8 || pScore >= oScore + 35) outcomeTier = 'crit-success';
    else if (pScore > oScore) outcomeTier = 'success';
    else if (Math.abs(pScore - oScore) <= 6 || preventFailConsequence) outcomeTier = 'partial';
    else if (oScore >= pScore + 40) outcomeTier = 'crit-fail';
    else outcomeTier = 'fail';

    const isSuccess = outcomeTier === 'crit-success' || outcomeTier === 'success' || outcomeTier === 'partial';
    const outcomeLabel = OUTCOME_LABELS[outcomeTier];
    const formulaText = `🃏 扑克比手牌（${CHECK_PHASES[checkPhase].label}）：我方 [${playerHand.map((c) => c.label).join(' ')}]（${pEval.comboLabel}） vs 对手 [${opponentHand.map((c) => c.label).join(' ')}]（${oEval.comboLabel}）→ 【${outcomeLabel}】`;

    if (!Array.isArray(state.rolls)) state.rolls = [];
    const seq = getNextRollSeq(state.rolls);
    const entryId = `roll-${String(seq).padStart(3, '0')}`;
    const duelResult = {
      id: entryId,
      seq,
      pendingId: pending.id,
      actor: pending.actor,
      label: pending.label,
      checkPhase,
      checkPhaseLabel: CHECK_PHASES[checkPhase].label,
      checkMethod: 'poker_duel',
      diceSystem: 'poker_duel',
      expression: `${handSize}-card poker duel`,
      mode: effectiveMode,
      diceFaces: playerHand.map((c) => c.label),
      playerHand,
      opponentHand,
      playerRank: pEval,
      opponentRank: oEval,
      swappedCards,
      total: pScore,
      dc: oScore,
      success: isSuccess,
      outcomeTier,
      outcomeLabel,
      breakdown: [
        { label: `我方手牌 (${pEval.comboLabel})`, value: pScore, display: playerHand.map((c) => c.label).join(' ') },
        { label: `对手手牌 (${oEval.comboLabel})`, value: oScore, display: opponentHand.map((c) => c.label).join(' ') },
      ],
      detail: formulaText,
      formulaText,
      rerolledWithFate: isReroll,
      fateRerollsRemaining: cfg.rollConfig.fateRerolls.current,
      followupPrompt: `【玩家亲手扑克比手牌结果｜${CHECK_PHASES[checkPhase].label}】${pending.actor} 进行「${pending.label}」扑克对决：${formulaText}。请严格依据此【${outcomeLabel}】结果继续推进剧场演出！`,
      time: nowIso(),
      _rollContext: { ...pending, checkPhase, checkMethod: 'poker_duel', assistActorId: assistQuery, stagedCards, consumedTempBuff: tempBuff },
    };
    const pub = { ...duelResult };
    delete pub._rollContext;
    state.rolls.push(pub);
    state.lastManualRoll = duelResult;
    state.pendingRoll = null;
    cfg.rollConfig.turnsSinceLastRoll = 0;
    return duelResult;
  }

  const effectiveTotalMod = totalModifier + traitRollBonus;
  const baseDc = Number.isFinite(Number(input.dc))
    ? normalizeDcForSystem(input.dc, cfg, diceSystem, attributeBonus + skillBonus)
    : pending.dc;
  const effectiveDc = clamp(baseDc + cardDcDelta + tempDcDelta, diceSystem === 'pool-d6' ? 1 : 2, 100);

  let diceFaces = [];
  let rawNatural = 0;
  let total = 0;
  let outcomeTier = 'fail';
  let diceStepLabel = '';

  const fortuneLv = getCharacterSkillBonus(state, 'fortune').level;
  const effectiveCritFail = fortuneLv >= 5 ? 1 : cfg.rollConfig.critFail;
  const effectiveCritSuccess = (skillId === 'melee' && skillLevel >= 3)
    ? Math.min(cfg.rollConfig.critSuccess, 19)
    : cfg.rollConfig.critSuccess;

  if (diceSystem === '2d6') {
    if (effectiveMode === 'advantage' || effectiveMode === 'disadvantage') {
      const d1 = randInt(1, 6, rng);
      const d2 = randInt(1, 6, rng);
      const d3 = randInt(1, 6, rng);
      diceFaces = [d1, d2, d3];
      const sorted = diceFaces.slice().sort((a, b) => a - b);
      rawNatural = effectiveMode === 'advantage' ? (sorted[1] + sorted[2]) : (sorted[0] + sorted[1]);
      diceStepLabel = `${effectiveMode === 'advantage' ? '优势' : '劣势'} 3d6 [${diceFaces.join(', ')}] 取二`;
    } else {
      const d1 = randInt(1, 6, rng);
      const d2 = randInt(1, 6, rng);
      diceFaces = [d1, d2];
      rawNatural = d1 + d2;
      diceStepLabel = `骰面 2d6 [${d1}, ${d2}]`;
    }
    total = rawNatural + effectiveTotalMod;
    const partialFloor = effectiveDc - 3;
    if (rawNatural === 12 || total >= effectiveDc + 3) outcomeTier = 'crit-success';
    else if (rawNatural === 2) outcomeTier = 'crit-fail';
    else if (total >= effectiveDc) outcomeTier = 'success';
    else if (total >= partialFloor) outcomeTier = 'partial';
    else outcomeTier = preventFailConsequence ? 'partial' : 'fail';
  } else if (diceSystem === 'd100') {
    if (effectiveMode !== 'normal') {
      const r1 = randInt(1, 100, rng);
      const r2 = randInt(1, 100, rng);
      diceFaces = [r1, r2];
      rawNatural = effectiveMode === 'advantage' ? Math.min(r1, r2) : Math.max(r1, r2);
      diceStepLabel = `${effectiveMode === 'advantage' ? '优势' : '劣势'} D100 [${r1}, ${r2}] 取 ${rawNatural}`;
    } else {
      const r1 = randInt(1, 100, rng);
      diceFaces = [r1];
      rawNatural = r1;
      diceStepLabel = '骰面 1d100';
    }
    const targetPct = clamp(baseDc + effectiveTotalMod * 5 - (cardDcDelta + tempDcDelta) * 5, 5, 98);
    total = rawNatural;
    if (rawNatural <= Math.max(5, Math.floor(targetPct / 5))) outcomeTier = 'crit-success';
    else if (rawNatural >= 96) outcomeTier = 'crit-fail';
    else if (rawNatural <= targetPct) outcomeTier = 'success';
    else if (rawNatural <= targetPct + 5 || preventFailConsequence) outcomeTier = 'partial';
    else outcomeTier = 'fail';
  } else if (diceSystem === 'pool-d6') {
    const parsed = parseExpressionHint(pending.expression);
    const basePool = parsed.diceSides === 6 && parsed.diceCount ? parsed.diceCount : 3;
    const poolSize = clamp(
      basePool + Math.max(0, effectiveTotalMod) + (effectiveMode === 'advantage' ? 1 : (effectiveMode === 'disadvantage' ? -1 : 0)),
      1,
      18,
    );
    diceFaces = Array.from({ length: poolSize }, () => randInt(1, 6, rng));
    const hits = diceFaces.filter((f) => f >= 5).length;
    const ones = diceFaces.filter((f) => f === 1).length;
    rawNatural = hits;
    total = hits;
    diceStepLabel = `骰池 ${poolSize}d6 [${diceFaces.join(', ')}] (≥5 成功数)`;
    if (hits >= effectiveDc + 2) outcomeTier = 'crit-success';
    else if (hits >= effectiveDc) outcomeTier = 'success';
    else if (hits > 0 && hits >= effectiveDc - 1) outcomeTier = 'partial';
    else if (hits === 0 && ones >= Math.ceil(poolSize / 2)) outcomeTier = 'crit-fail';
    else outcomeTier = preventFailConsequence ? 'partial' : 'fail';
  } else {
    if (effectiveMode === 'advantage' || effectiveMode === 'disadvantage') {
      const a = randInt(1, 20, rng);
      const b = randInt(1, 20, rng);
      diceFaces = [a, b];
      rawNatural = effectiveMode === 'advantage' ? Math.max(a, b) : Math.min(a, b);
      diceStepLabel = `${effectiveMode === 'advantage' ? '优势' : '劣势'} 1d20 [${a}, ${b}] 取 ${rawNatural}`;
    } else {
      const a = randInt(1, 20, rng);
      diceFaces = [a];
      rawNatural = a;
      diceStepLabel = '骰面 1d20';
    }
    total = rawNatural + effectiveTotalMod;
    if (rawNatural >= effectiveCritSuccess) outcomeTier = 'crit-success';
    else if (rawNatural <= effectiveCritFail) outcomeTier = 'crit-fail';
    else if (total >= effectiveDc) outcomeTier = 'success';
    else if (preventFailConsequence) outcomeTier = 'partial';
    else outcomeTier = 'fail';
  }

  const isSuccess = outcomeTier === 'crit-success' || outcomeTier === 'success' || outcomeTier === 'partial';
  const outcomeLabel = OUTCOME_LABELS[outcomeTier] || '检定完成';

  const breakdown = [
    { label: diceStepLabel, value: rawNatural, display: `${rawNatural}` },
  ];
  if (attributeBonus !== 0) {
    breakdown.push({
      label: pending.attributeName || '基础修正',
      value: attributeBonus,
      display: formatSigned(attributeBonus),
    });
  }
  if (skillBonus !== 0 && skillName) {
    breakdown.push({
      label: `${skillName} Lv.${skillLevel}`,
      value: skillBonus,
      display: formatSigned(skillBonus),
    });
  }
  if (idBonusInfo.bonus !== 0 && idBonusInfo.identityName) {
    breakdown.push({
      label: `身份·${idBonusInfo.identityName}`,
      value: idBonusInfo.bonus,
      display: formatSigned(idBonusInfo.bonus),
    });
  }
  for (const eq of eqBonusInfo.items) {
    breakdown.push({
      label: `装备·${eq.name}`,
      value: eq.rollBonus,
      display: formatSigned(eq.rollBonus),
    });
  }
  if (assistBonus !== 0 && assistPartnerName) {
    breakdown.push({
      label: `同伴援护·${assistPartnerName}`,
      value: assistBonus,
      display: formatSigned(assistBonus),
    });
  }
  for (const c of stagedCards) {
    const tags = [];
    if (c.rollBonus) tags.push(formatSigned(c.rollBonus));
    if (c.rollMode === 'advantage') tags.push('优势');
    if (c.dcDelta) tags.push(`DC${formatSigned(c.dcDelta)}`);
    breakdown.push({
      label: `能力卡·${c.name}`,
      value: Number(c.rollBonus) || 0,
      display: tags.join(' ') || '特效触发',
    });
  }
  if (tempBuff && (tempRollBonus !== 0 || tempDcDelta !== 0)) {
    const srcName = Array.isArray(tempBuff.sources) && tempBuff.sources.length ? tempBuff.sources.join('+') : '临时增益';
    breakdown.push({
      label: srcName,
      value: tempRollBonus,
      display: tempRollBonus !== 0 ? formatSigned(tempRollBonus) : `DC${formatSigned(tempDcDelta)}`,
    });
  }
  if (bossWeaknessBonus !== 0) {
    breakdown.push({
      label: 'Boss弱点破防',
      value: bossWeaknessBonus,
      display: formatSigned(bossWeaknessBonus),
    });
  }
  if (traitRollBonus !== 0) {
    breakdown.push({
      label: '角色初始词条加成',
      value: traitRollBonus,
      display: formatSigned(traitRollBonus),
    });
  }
  if (customModifier !== 0) {
    breakdown.push({
      label: '临时情境修正',
      value: customModifier,
      display: formatSigned(customModifier),
    });
  }

  const finalTargetDisplay = diceSystem === 'd100'
    ? `目标 ≤ ${clamp(baseDc + totalModifier * 5 - (cardDcDelta + tempDcDelta) * 5, 5, 98)}%`
    : (diceSystem === 'pool-d6' ? `需要 ${effectiveDc} 成功` : `DC ${effectiveDc}`);

  const formulaParts = breakdown.map((step, idx) => (idx === 0
    ? `${step.label} (${step.value})`
    : `${step.label} (${step.display})`));
  const formulaText = `${formulaParts.join(' + ')} = ${total} vs ${finalTargetDisplay} → 【${outcomeLabel}】`;

  const bonusRewards = [];
  const firstWinThisCheck = isSuccess && (!isReroll || (state.lastManualRoll && !state.lastManualRoll.success));
  if (firstWinThisCheck) {
    if (onSuccessGold > 0) {
      adjustCurrency(state, onSuccessGold, { reason: `检定「${pending.label}」双倍押注胜出` });
      bonusRewards.push(`+${onSuccessGold} ${state.economy.currencyName}`);
    }
    if (revealBossWeakness && cfg.boss.enabled && cfg.boss.allowWeaknessBreak) {
      const hint = `在「${pending.label}」中洞悉的破绽 #${cfg.boss.discoveredWeaknesses.length + 1}`;
      advanceBossClock(state, { delta: 0, weakness: hint });
      bonusRewards.push(`识破大Boss弱点：「${hint}」`);
    }
  }

  if (!Array.isArray(state.rolls)) state.rolls = [];
  const seq = isReroll && state.rolls.length > 0 && state.lastManualRoll && state.rolls[state.rolls.length - 1].id === state.lastManualRoll.id
    ? state.rolls[state.rolls.length - 1].seq
    : getNextRollSeq(state.rolls);
  const entryId = `roll-${String(seq).padStart(3, '0')}`;

  const result = {
    id: entryId,
    seq,
    pendingId: pending.id,
    actor: pending.actor,
    label: pending.label,
    checkPhase,
    checkPhaseLabel: CHECK_PHASES[checkPhase].label,
    checkMethod,
    diceSystem,
    expression: pending.expression,
    mode: effectiveMode,
    diceFaces,
    natural: rawNatural,
    rawNatural,
    attributeBonus,
    skillId,
    skillName,
    skillLevel,
    skillBonus,
    assistPartnerName,
    assistBonus,
    itemAndCardBonus,
    totalModifier: effectiveTotalMod,
    total,
    dc: effectiveDc,
    baseDc,
    critical: outcomeTier === 'crit-success',
    fumble: outcomeTier === 'crit-fail',
    success: isSuccess,
    outcomeTier,
    outcomeLabel,
    breakdown,
    detail: formulaText,
    formulaText,
    playedCards: stagedCards.map((c) => c.name),
    bonusRewards,
    rerolledWithFate: isReroll,
    fateRerollsRemaining: cfg.rollConfig.fateRerolls.current,
    stakesSuccess: pending.stakesSuccess || '',
    stakesFail: pending.stakesFail || '',
    followupPrompt: `【玩家亲手掷骰结果】${pending.actor} 进行「${pending.label}」检定${assistPartnerName ? `（由 ${assistPartnerName} 协力援护 +${assistBonus}）` : ''}${isReroll ? '（已消耗 1 点命运点重投）' : ''}：${formulaText}${bonusRewards.length ? `（触发额外效果：${bonusRewards.join('、')}）` : ''}。请严格依据此【${outcomeLabel}】结果继续推进剧场演出并更新跑团台状态！`,
    time: nowIso(),
    _rollContext: {
      ...pending,
      assistActorId: assistQuery,
      stagedCards,
      consumedTempBuff: tempBuff,
    },
  };

  const publicRollRecord = { ...result };
  delete publicRollRecord._rollContext;
  if (isReroll && state.rolls.length > 0 && state.rolls[state.rolls.length - 1].id === entryId) {
    state.rolls[state.rolls.length - 1] = publicRollRecord;
  } else {
    state.rolls.push(publicRollRecord);
    if (state.rolls.length > 400) state.rolls = state.rolls.slice(-400);
  }

  state.lastManualRoll = result;
  state.pendingRoll = null;
  cfg.rollConfig.turnsSinceLastRoll = 0;

  return result;
}

/* -------------------------------------------------------------------------- */
/* 9. 突发分队编组 (squadTopology)、伪装欺骗 (deception) 与主动技能验真         */
/* -------------------------------------------------------------------------- */

export function ensureSquadTopology(state) {
  if (!state || typeof state !== 'object') throw new Error('state 必须是合法存档对象。');
  const pcId = (state.player && state.player.id) || 'pc';
  const activeMembers = [
    pcId,
    ...(Array.isArray(state.party)
      ? state.party.filter((m) => m && m.lifeStatus !== 'dead' && m.lifeStatus !== 'turned_hostile').map((m) => m.id)
      : []),
  ];
  if (!state.squadTopology || typeof state.squadTopology !== 'object' || !Array.isArray(state.squadTopology.groups) || state.squadTopology.groups.length === 0) {
    state.squadTopology = {
      mode: 'united',
      updatedAt: nowIso(),
      reason: '全员同行汇合',
      groups: [{
        id: 'squad-main',
        name: '主力同行小队',
        location: (state.scene && state.scene.title) || '当前场景',
        objective: (state.scene && state.scene.goal) || '共同推进当前调查与冒险',
        alignment: 'ally',
        memberIds: Array.from(new Set(activeMembers)),
        isPlayerGroup: true,
      }],
    };
  }
  return state.squadTopology;
}

export function applySquadSplit(state, spec = {}) {
  ensurePartyDossiers(state);
  const topo = ensureSquadTopology(state);
  const pcId = (state.player && state.player.id) || 'pc';
  const subAction = toCleanStr(spec.subAction || spec.mode, 'split', 30);
  const reason = toCleanStr(spec.reason, '', 240);

  if (subAction === 'reunite' || subAction === 'united') {
    const allIds = [
      pcId,
      ...(Array.isArray(state.party)
        ? state.party.filter((m) => m && m.lifeStatus === 'active' && m.faction !== 'hostile').map((m) => m.id)
        : []),
    ];
    state.squadTopology = {
      mode: 'united',
      updatedAt: nowIso(),
      reason: reason || '各路分队成功重新汇合',
      groups: [{
        id: 'squad-main',
        name: '全员汇合小队',
        location: toCleanStr(spec.location, (state.scene && state.scene.title) || '汇合点', 80),
        objective: toCleanStr(spec.objective, (state.scene && state.scene.goal) || '齐心推进主线', 200),
        alignment: 'ally',
        memberIds: Array.from(new Set(allIds)),
        isPlayerGroup: true,
      }],
    };
    return { squadTopology: state.squadTopology, summary: `队伍已重新汇合（${allIds.length} 人同行）。` };
  }

  if (subAction === 'move_member') {
    const memberId = toCleanStr(spec.memberId || spec.actorId, '', 60);
    const targetGroupId = toCleanStr(spec.targetGroupId, '', 60);
    if (!memberId || !targetGroupId) {
      throw new Error('move_member 需要指定 memberId 与 targetGroupId。');
    }
    for (const g of topo.groups) {
      g.memberIds = (g.memberIds || []).filter((id) => id !== memberId);
    }
    let dest = topo.groups.find((g) => g.id === targetGroupId);
    if (!dest) {
      dest = {
        id: targetGroupId,
        name: toCleanStr(spec.targetGroupName, `编组 ${targetGroupId}`, 60),
        location: toCleanStr(spec.location, '未知区域', 80),
        objective: toCleanStr(spec.objective, '分头行动', 200),
        alignment: ['ally', 'rival', 'hostile', 'neutral'].includes(spec.alignment) ? spec.alignment : 'ally',
        memberIds: [],
        isPlayerGroup: memberId === pcId,
      };
      topo.groups.push(dest);
    }
    dest.memberIds.push(memberId);
    topo.groups = topo.groups.filter((g) => g.memberIds.length > 0);
    for (const g of topo.groups) g.isPlayerGroup = g.memberIds.includes(pcId);
    topo.mode = topo.groups.length <= 1 ? 'united' : (topo.groups.some((g) => g.alignment === 'hostile' || g.alignment === 'rival') ? 'faction-standoff' : 'split-squads');
    topo.updatedAt = nowIso();
    if (reason) topo.reason = reason;
    return { squadTopology: topo, summary: `已将成员 ${memberId} 调入编组「${dest.name}」。` };
  }

  const isStandoff = subAction === 'faction_standoff' || subAction === 'faction-standoff';
  const rawGroups = Array.isArray(spec.groups) && spec.groups.length > 0 ? spec.groups : null;
  let groups;

  if (rawGroups) {
    groups = rawGroups.slice(0, 6).map((g, idx) => {
      const mIds = Array.isArray(g.memberIds) ? g.memberIds.map(String).filter(Boolean) : [];
      return {
        id: toCleanStr(g.id, `squad-${idx + 1}`, 40),
        name: toCleanStr(g.name, isStandoff ? `阵营 ${idx + 1}` : `分队 ${idx + 1}`, 60),
        location: toCleanStr(g.location, (state.scene && state.scene.title) || '隔离区域', 80),
        objective: toCleanStr(g.objective, isStandoff ? '争夺主导权或阵营目标' : '各自突破隔离险境', 200),
        alignment: ['ally', 'rival', 'hostile', 'neutral'].includes(g.alignment)
          ? g.alignment
          : (isStandoff && !mIds.includes(pcId) ? 'rival' : 'ally'),
        memberIds: Array.from(new Set(mIds)),
        isPlayerGroup: typeof g.isPlayerGroup === 'boolean' ? g.isPlayerGroup : mIds.includes(pcId),
      };
    });
  } else {
    const allIds = [
      pcId,
      ...(Array.isArray(state.party) ? state.party.filter((m) => m && m.lifeStatus === 'active').map((m) => m.id) : []),
    ];
    const mid = Math.max(1, Math.ceil(allIds.length / 2));
    groups = [
      {
        id: 'squad-alpha',
        name: isStandoff ? '主角方阵营' : '前锋分队 A',
        location: toCleanStr(spec.locationA, '主通道内侧', 80),
        objective: isStandoff ? '守住己方底线并化解冲突' : '正面破局并寻找汇合开关',
        alignment: 'ally',
        memberIds: allIds.slice(0, mid),
        isPlayerGroup: true,
      },
      {
        id: 'squad-beta',
        name: isStandoff ? '对峙方阵营' : '隔离分队 B',
        location: toCleanStr(spec.locationB, '侧翼隔离区', 80),
        objective: isStandoff ? '坚持截然不同的利益立场' : '从外侧接应或寻找绕行密道',
        alignment: isStandoff ? 'rival' : 'ally',
        memberIds: allIds.slice(mid),
        isPlayerGroup: false,
      },
    ].filter((g) => g.memberIds.length > 0);
  }

  state.squadTopology = {
    mode: isStandoff ? 'faction-standoff' : 'split-squads',
    updatedAt: nowIso(),
    reason: reason || (isStandoff ? '突发利益冲突引发阵营对峙' : '突发变故导致队伍拆分行动'),
    groups,
  };
  return {
    squadTopology: state.squadTopology,
    summary: `${isStandoff ? '⚠️ 阵营撕裂对峙' : '📍 队伍突发分队'}（共 ${groups.length} 组）：${groups.map((g) => `${g.name}[${g.memberIds.join(',')}]`).join(' ｜ ')}`,
  };
}

export function applyCompanionDeception(state, spec = {}) {
  ensurePartyDossiers(state);
  const cfg = state.directorConfig;
  const { actor, isPlayer } = findDossierActor(state, spec.actor || spec.actorId || spec.name);
  if (isPlayer) {
    throw new Error('不能对主角设置同伴伪装档案。');
  }
  const traitFx = extractActorTraitEffects(actor);
  const subAction = toCleanStr(spec.subAction, 'set', 30);

  if (subAction === 'clear') {
    if (actor.deception && typeof actor.deception === 'object') {
      actor.deception.active = false;
    }
    return { actor: actor.name, deceptionActive: false, summary: `已清除「${actor.name}」的面板伪装。` };
  }

  if (subAction === 'trigger_betrayal') {
    if (traitFx.immuneToBetrayal) {
      const err = new Error(`「${actor.name}」持有【生死相依/免背叛】词条，免疫任何背叛触发！`);
      err.code = 'IMMUNE_TO_BETRAYAL_BY_TRAIT';
      throw err;
    }
    if (cfg.partyEcology === 'pure-coop') {
      const err = new Error('当前队伍生态为【纯粹合作探求（pure-coop）】，不允许触发同伴背叛！');
      err.code = 'BETRAYAL_FORBIDDEN_IN_PURE_COOP';
      throw err;
    }
    transitionActorLifeStatus(state, actor.id, 'turned_hostile');
    if (actor.deception && typeof actor.deception === 'object') {
      actor.deception.exposedAspects = { items: true, stats: true, allegiance: true };
    }
    for (const s of actor.hiddenSecrets || []) {
      if (s && (s.category === 'allegiance' || s.category === 'motive')) {
        s.revealed = true;
        s.revealedAt = nowIso();
      }
    }
    const pcId = (state.player && state.player.id) || 'pc';
    const allies = [
      pcId,
      ...(Array.isArray(state.party) ? state.party.filter((m) => m && m.id !== actor.id && m.lifeStatus === 'active').map((m) => m.id) : []),
    ];
    applySquadSplit(state, {
      subAction: 'faction_standoff',
      reason: spec.reason || `「${actor.name}」撕下伪装发动高信赖背刺！`,
      groups: [
        { id: 'squad-main', name: '主角方阵营', alignment: 'ally', memberIds: allies, isPlayerGroup: true },
        { id: `squad-betrayer-${actor.id}`, name: `${actor.name}（叛离敌对）`, alignment: 'hostile', memberIds: [actor.id], isPlayerGroup: false },
      ],
    });
    return {
      actor: actor.name,
      betrayed: true,
      banner: `🗡️ 惊变背刺！「${actor.name}」撕下伪装反戈一击！`,
    };
  }

  // subAction === 'set'
  if (traitFx.immuneToBetrayal || traitFx.skipVerificationNeeded) {
    const err = new Error(`「${actor.name}」持有【生死相依/免验真】词条，不会对主角伪造面板或藏私！`);
    err.code = 'IMMUNE_TO_DECEPTION_BY_TRAIT';
    throw err;
  }

  const prev = actor.deception && typeof actor.deception === 'object' ? actor.deception : {};
  const hiddenItems = Array.isArray(spec.hiddenItems) ? spec.hiddenItems.map(String).filter(Boolean) : (prev.hiddenItems || []);
  // 确保被藏私的违禁物品确实存在于真实 actor.items 中（maskStateForPlayer 会在暴露前将其藏起）
  if (!Array.isArray(actor.items)) actor.items = [];
  for (const h of hiddenItems) {
    if (!actor.items.includes(h)) actor.items.push(h);
  }

  actor.deception = {
    active: true,
    deceptionDc: toClampedInt(spec.deceptionDc, prev.deceptionDc || 14, 8, 28),
    canBetrayAtHighTrust: typeof spec.canBetrayAtHighTrust === 'boolean' ? spec.canBetrayAtHighTrust : Boolean(prev.canBetrayAtHighTrust),
    betrayalCondition: toCleanStr(spec.betrayalCondition, prev.betrayalCondition || '', 240),
    fakeRole: spec.fakeRole !== undefined ? toCleanStr(spec.fakeRole, '', 60) : (prev.fakeRole || ''),
    fakeAttributes: spec.fakeAttributes && typeof spec.fakeAttributes === 'object' ? { ...spec.fakeAttributes } : prev.fakeAttributes,
    fakeHp: Number.isFinite(Number(spec.fakeHp)) ? Math.trunc(Number(spec.fakeHp)) : prev.fakeHp,
    fakeMaxHp: Number.isFinite(Number(spec.fakeMaxHp)) ? Math.trunc(Number(spec.fakeMaxHp)) : prev.fakeMaxHp,
    hiddenItems,
    plantedFakeItems: Array.isArray(spec.plantedFakeItems) ? spec.plantedFakeItems.map(String).filter(Boolean) : (prev.plantedFakeItems || []),
    fakeAbilities: Array.isArray(spec.fakeAbilities) ? spec.fakeAbilities : prev.fakeAbilities,
    exposedAspects: {
      items: Boolean(prev.exposedAspects && prev.exposedAspects.items),
      stats: Boolean(prev.exposedAspects && prev.exposedAspects.stats),
      allegiance: Boolean(prev.exposedAspects && prev.exposedAspects.allegiance),
    },
    verifyCooldownAct: prev.verifyCooldownAct && typeof prev.verifyCooldownAct === 'object' ? { ...prev.verifyCooldownAct } : {},
  };

  return {
    actor: actor.name,
    deceptionActive: true,
    deceptionDc: actor.deception.deceptionDc,
    summary: `已秘密写入「${actor.name}」的迷雾伪装档案（DC ${actor.deception.deceptionDc}，仅 GM 可见）。`,
  };
}

export function verifyCompanionSheet(state, input = {}, rng = defaultRng) {
  if (!state || typeof state !== 'object') throw new Error('state 必须是合法存档对象。');
  ensureRichSystems(state, rng);
  ensurePartyDossiers(state);
  const cfg = state.directorConfig;

  const { actor, isPlayer } = findDossierActor(state, input.actorId || input.actor || input.name);
  if (isPlayer) {
    throw new Error('不能对自己执行同伴面板验真。');
  }
  const aspect = ['items', 'stats', 'allegiance'].includes(input.aspect) ? input.aspect : 'items';
  const aspectLabels = { items: '随身物品查验', stats: '真实战力与属性查验', allegiance: '读心与立场底牌查验' };

  const targetTraitFx = extractActorTraitEffects(actor);
  if (targetTraitFx.skipVerificationNeeded || targetTraitFx.bypassTrustLock) {
    if (!actor.verifiedAspects || typeof actor.verifiedAspects !== 'object') actor.verifiedAspects = {};
    actor.verifiedAspects[aspect] = true;
    return {
      ok: true,
      actorId: actor.id,
      actorName: actor.name,
      aspect,
      skippedByTrait: true,
      verdict: 'verified_genuine',
      badge: '💞 生死相依 · 免验真无保留',
      findings: [`「${actor.name}」与你缔结【生死相依】羁绊，对你毫无隐瞒，无需检定即可查看全部真实档案！`],
      roll: null,
      promptForGm: `【羁绊免验真】${actor.name} 持有【生死相依】词条，向主角坦诚展示一切。`,
    };
  }

  const playerTraitFx = extractActorTraitEffects(state.player);
  const actKey = `${(state.scene && (state.scene.act || state.scene.id)) || 'act-1'}`;
  if (!actor._verifyCooldown) actor._verifyCooldown = {};
  if (!actor._freeVerifyUsedAct) actor._freeVerifyUsedAct = '';

  const hasCardBypass = Boolean(input.cardId);
  const wantsTokenBypass = input.spendFateToken === true;
  const canUseFreeMindRead = playerTraitFx.freeVerifyPerAct && actor._freeVerifyUsedAct !== actKey;

  if (actor._verifyCooldown[aspect] === actKey && !hasCardBypass && !wantsTokenBypass && !canUseFreeMindRead) {
    const err = new Error(`本幕已对「${actor.name}」执行过「${aspectLabels[aspect]}」，推进至下一幕、打出洞察卡或消耗 1 枚命运徽章后可再次查验。`);
    err.code = 'VERIFY_ON_COOLDOWN';
    throw err;
  }

  if (actor._verifyCooldown[aspect] === actKey) {
    if (canUseFreeMindRead && !hasCardBypass && !wantsTokenBypass) {
      actor._freeVerifyUsedAct = actKey;
    } else if (wantsTokenBypass) {
      adjustCurrency(state, 0, { tokenDelta: -1, reason: `消耗命运徽章破例验真「${actor.name}」` });
    }
  }

  // 解析玩家选用的验真技能与洞察卡
  const verOpts = listVerificationOptions(state);
  const chosenSkill = (typeof input.skillId === 'string' && state.skillTree[input.skillId])
    ? { skillId: input.skillId, name: state.skillTree[input.skillId].name, bonus: state.skillTree[input.skillId].bonus }
    : (verOpts.skills[0] || { skillId: 'perception', name: '侦查感知', bonus: 0 });

  let cardBonus = 0;
  let cardName = '';
  if (typeof input.cardId === 'string' && input.cardId.trim()) {
    const matchCard = verOpts.cards.find((c) => c.cardId === input.cardId.trim());
    if (matchCard) {
      playCard(state, matchCard.deckType, matchCard.cardId, { consumeImmediately: true });
      cardBonus = matchCard.bonus;
      cardName = matchCard.name;
    }
  }

  const eqBonus = getEquipmentRollBonus(state, chosenSkill.skillId).bonus;
  let attrBonus = 0;
  if (state.player && state.player.attributes && typeof state.player.attributes === 'object') {
    const mentalKey = ['悟性', 'spirit', 'insight', 'int', 'wis', '感知', '洞察'].find((k) => state.player.attributes[k] !== undefined);
    if (mentalKey) {
      const rawV = Number(state.player.attributes[mentalKey]);
      if (Number.isFinite(rawV)) attrBonus = rawV > 8 ? Math.floor((rawV - 10) / 2) : Math.trunc(rawV);
    }
  }

  const baseDc = (actor.deception && actor.deception.active && Number(actor.deception.deceptionDc))
    ? Number(actor.deception.deceptionDc)
    : 13;
  const targetDc = clamp(baseDc + targetTraitFx.antiVerifyDc, 8, 28);

  const natural = randInt(1, 20, rng);
  const totalMod = chosenSkill.bonus + attrBonus + eqBonus + cardBonus + playerTraitFx.verifyBonus;
  const total = natural + totalMod;
  const success = natural === 20 || (natural !== 1 && total >= targetDc);

  actor._verifyCooldown[aspect] = actKey;
  if (actor.deception && actor.deception.verifyCooldownAct) {
    actor.deception.verifyCooldownAct[aspect] = actKey;
  }

  const roll = {
    natural,
    diceFaces: [natural],
    skillId: chosenSkill.skillId,
    skillName: chosenSkill.name,
    skillBonus: chosenSkill.bonus,
    attributeBonus: attrBonus,
    equipmentBonus: eqBonus,
    cardName,
    cardBonus,
    traitVerifyBonus: playerTraitFx.verifyBonus,
    totalModifier: totalMod,
    total,
    dc: targetDc,
    success,
    fumble: natural === 1,
    formulaText: `1d20(${natural}) + ${chosenSkill.name}(+${chosenSkill.bonus})${attrBonus ? ` + 属性(${formatSigned(attrBonus)})` : ''}${eqBonus ? ` + 装备(+${eqBonus})` : ''}${cardBonus ? ` + 卡牌·${cardName}(+${cardBonus})` : ''}${playerTraitFx.verifyBonus ? ` + 词条(+${playerTraitFx.verifyBonus})` : ''} = ${total} vs DC ${targetDc}`,
  };

  if (!success) {
    let message = '对方神色镇定滴水不漏，本次查验未能确认真伪。';
    if (natural === 1 && actor.relationship) {
      actor.relationship.trust = clamp((Number(actor.relationship.trust) || 0) - 4, 0, 100);
      message = `大失败！你的查验举动被「${actor.name}」当场察觉（信赖度 -4），对方立刻提高了戒心！`;
    }
    return {
      ok: true,
      actorId: actor.id,
      actorName: actor.name,
      aspect,
      roll,
      verdict: 'inconclusive',
      badge: natural === 1 ? '⚠️ 试探败露（信赖 -4）' : '❓ 查验未果',
      message,
      findings: [],
      promptForGm: `【技能验真未果】主角对「${actor.name}」进行「${aspectLabels[aspect]}」（${roll.formulaText}）未能识破${natural === 1 ? '，且因自然 1 失手被对方察觉试探！' : '。'}`,
    };
  }

  // 检定成功：判定该维度是否存在隐藏欺骗/藏私
  const dec = actor.deception && actor.deception.active ? actor.deception : null;
  const findings = [];
  let deceptionFound = false;

  if (aspect === 'items' && dec && ((dec.hiddenItems && dec.hiddenItems.length > 0) || (dec.plantedFakeItems && dec.plantedFakeItems.length > 0))) {
    deceptionFound = true;
    dec.exposedAspects.items = true;
    if (dec.hiddenItems && dec.hiddenItems.length > 0) {
      findings.push(`查出暗中藏私物品：${dec.hiddenItems.map((x) => `「${x}」`).join('、')}！`);
    }
    if (dec.plantedFakeItems && dec.plantedFakeItems.length > 0) {
      findings.push(`识破摆在明面的障眼假货：${dec.plantedFakeItems.map((x) => `「${x}」`).join('、')}。`);
    }
  } else if (aspect === 'stats' && dec && (dec.fakeAttributes || dec.fakeHp !== undefined || dec.fakeMaxHp !== undefined || dec.fakeAbilities)) {
    deceptionFound = true;
    dec.exposedAspects.stats = true;
    findings.push(`识破战力伪装！「${actor.name}」此前隐藏了真实属性与底牌实力，真实面板已强制揭开！`);
  } else if (aspect === 'allegiance') {
    const hasFakeAllegiance = Boolean(dec && dec.fakeRole)
      || ['undercover-traitor', 'hostile', 'unrecruitable-rival'].includes(actor.faction)
      || (Array.isArray(actor.hiddenSecrets) && actor.hiddenSecrets.some((s) => !s.revealed && (s.category === 'allegiance' || s.category === 'identity')));
    if (hasFakeAllegiance) {
      deceptionFound = true;
      if (dec) dec.exposedAspects.allegiance = true;
      actor.factionRevealed = true;
      const secretHit = (actor.hiddenSecrets || []).find((s) => !s.revealed && (s.category === 'allegiance' || s.category === 'identity'));
      if (secretHit) {
        secretHit.revealed = true;
        secretHit.revealedAt = nowIso();
        findings.push(`识破隐藏身份/立场底牌：${secretHit.truth}`);
      } else {
        findings.push(`查明「${actor.name}」真实立场为【${actor.faction}】！`);
      }
    }
  }

  if (deceptionFound) {
    if (!Array.isArray(state.log)) state.log = [];
    const nextLogSeq = state.log.reduce((m, x) => Math.max(m, Number(x && x.seq) || 0), 0) + 1;
    const summaryText = `💥 识破伪装！主角通过「${chosenSkill.name}」验真「${actor.name}」（${aspectLabels[aspect]}）：${findings.join(' ')}`;
    state.log.push({
      seq: nextLogSeq,
      kind: 'verify-expose',
      title: `💥 识破「${actor.name}」伪装`,
      text: summaryText,
      time: nowIso(),
    });
    if (!Array.isArray(state.clues)) state.clues = [];
    const clueTitle = `验真铁证 · ${actor.name}（${aspectLabels[aspect]}）`;
    if (!state.clues.some((c) => c && c.title === clueTitle)) {
      state.clues.push({
        id: `clue-ver-${state.clues.length + 1}`,
        title: clueTitle,
        detail: findings.join(' '),
        status: '铁证',
        foundAt: (state.scene && state.scene.title) || '现场查验',
      });
    }
    return {
      ok: true,
      actorId: actor.id,
      actorName: actor.name,
      aspect,
      roll,
      verdict: 'deception_exposed',
      badge: '💥 识破伪装！',
      findings,
      promptForGm: `${summaryText}（检定：${roll.formulaText}）请立即演出「${actor.name}」被当场戳破伪装后的神态反应与后续对峙！`,
    };
  }

  if (!actor.verifiedAspects || typeof actor.verifiedAspects !== 'object') actor.verifiedAspects = {};
  actor.verifiedAspects[aspect] = true;
  if (aspect === 'allegiance') actor.factionRevealed = true;
  const cleanMsg = `「${actor.name}」在「${aspectLabels[aspect]}」上言行一致，未发现伪造或藏私，对应信息已为你敞开。`;
  return {
    ok: true,
    actorId: actor.id,
    actorName: actor.name,
    aspect,
    roll,
    verdict: 'verified_genuine',
    badge: '✅ 已验真（未发现伪造或藏私）',
    findings: [cleanMsg],
    promptForGm: `【技能验真通过】主角以「${chosenSkill.name}」（${roll.formulaText}）查验「${actor.name}」的${aspectLabels[aspect]}，确认对方坦诚无伪！`,
  };
}

/* -------------------------------------------------------------------------- */
/* 10. 游玩时长引擎：2~3h 速通综合评分排行榜 & 无限章节无缝续章                   */
/* -------------------------------------------------------------------------- */

function getActorHpRatio(actor) {
  if (!actor || typeof actor !== 'object') return 1;
  if (actor.lifeStatus === 'dead') return 0;
  if (typeof actor.hp === 'number' && typeof actor.maxHp === 'number' && actor.maxHp > 0) {
    return clamp(actor.hp / actor.maxHp, 0, 1);
  }
  if (Array.isArray(actor.customStats) && actor.customStats.length > 0) {
    const bar = actor.customStats.find((s) => s && s.hp) || actor.customStats[0];
    if (bar && Number(bar.max) > 0) return clamp(Number(bar.value) / Number(bar.max), 0, 1);
  }
  return 0.85;
}

function gradeForScore(totalScore) {
  if (totalScore >= 1600) return { grade: 'SSS', titleBadge: '天命破局宗师' };
  if (totalScore >= 1300) return { grade: 'SS', titleBadge: '传奇无双先锋' };
  if (totalScore >= 1000) return { grade: 'S', titleBadge: '王牌破关行者' };
  if (totalScore >= 750) return { grade: 'A', titleBadge: '历战精英干将' };
  if (totalScore >= 500) return { grade: 'B', titleBadge: '稳健幸存旅人' };
  return { grade: 'C', titleBadge: '绝境挣扎新锐' };
}

export function calculateRunScoreboard(state, roomMembersOrOptions, maybeOptions = {}) {
  if (!state || typeof state !== 'object') throw new Error('state 必须是合法存档对象。');
  ensureRichSystems(state);
  ensurePartyDossiers(state);
  const bp = ensureBlueprint(state);
  const cfg = normalizeDirectorConfig(state.directorConfig);
  state.directorConfig = cfg;

  let roomMembers = [];
  let opts = maybeOptions || {};
  if (Array.isArray(roomMembersOrOptions)) {
    roomMembers = roomMembersOrOptions;
  } else if (roomMembersOrOptions && typeof roomMembersOrOptions === 'object') {
    opts = roomMembersOrOptions;
    if (Array.isArray(opts.members)) roomMembers = opts.members;
  }

  const eco = state.economy;
  const prog = state.progression;
  const activeSkills = listActiveSkills(state);
  const totalSkillLevels = activeSkills.reduce((acc, s) => acc + (Number(s.level) || 0), 0);
  const totalMilestones = activeSkills.reduce((acc, s) => acc + (Array.isArray(s.unlockedMilestones) ? s.unlockedMilestones.length : 0), 0);
  const cluesCount = Array.isArray(state.clues) ? state.clues.length : 0;
  const equippedCount = (state.inventory || []).filter((i) => i && i.equipped).length;
  const invCount = (state.inventory || []).length;
  const cardHandCount = state.randomizers && state.randomizers.decks
    ? (state.randomizers.decks.ability.hand.length + state.randomizers.decks.item.hand.length + (state.randomizers.activeIdentity ? 1 : 0))
    : 0;
  const revealedSecretsCount = (Array.isArray(state.party) ? state.party : []).reduce(
    (acc, m) => acc + ((m && Array.isArray(m.hiddenSecrets)) ? m.hiddenSecrets.filter((s) => s && s.revealed).length : 0),
    0,
  );

  const dur = cfg.duration;
  const completedNodes = Math.max(0, (dur.sprintCompleted ? dur.targetNodes : Math.max(0, dur.currentNode - 1)));
  const diffBonusMap = { relaxed: 0, balanced: 60, hardcore: 150, brutal: 260 };
  const diffBonus = diffBonusMap[cfg.randomness.difficultyTier] ?? 60;
  const endingBonus = dur.sprintCompleted ? 200 : (state.ending ? 180 : 0);
  const sharedStageBonus = completedNodes * 90 + (dur.completedChapters || 0) * 140 + endingBonus + diffBonus;

  const scoreParticipant = ({ actor, isProtagonist, playerNickname, personalGold }) => {
    const life = (actor && actor.lifeStatus) || 'active';
    const hpRatio = getActorHpRatio(actor);
    let hpScore = 0;
    if (life === 'active') hpScore = 180 + Math.round(hpRatio * 220);
    else if (life === 'incapacitated') hpScore = 90 + Math.round(hpRatio * 80);
    else if (life === 'mia_exited') hpScore = 60;
    else if (life === 'turned_hostile') hpScore = 20;
    else hpScore = 0;

    const goldBase = Number.isFinite(Number(personalGold))
      ? Number(personalGold)
      : (isProtagonist
        ? eco.balance
        : Math.round(eco.balance * 0.72) + ((actor && Array.isArray(actor.items) ? actor.items.length : 0) * 20));
    const goldScore = Math.max(0, Math.round(goldBase * 1.2 + (isProtagonist ? eco.tokens * 45 : Math.floor(eco.tokens * 20))));

    const levelSkillScore = isProtagonist
      ? (prog.level * 100 + totalSkillLevels * 45 + totalMilestones * 40)
      : (prog.level * 85
        + ((actor && Array.isArray(actor.skills) ? actor.skills.length : 0) * 35)
        + ((actor && Array.isArray(actor.abilities) ? actor.abilities.length : 0) * 30)
        + ((actor && actor.relationship ? (actor.relationship.assistBonus || 0) : 0) * 55));

    const lootClueScore = isProtagonist
      ? (cluesCount * 40 + equippedCount * 55 + invCount * 20 + cardHandCount * 30 + revealedSecretsCount * 45)
      : (Math.round(cluesCount * 30)
        + ((actor && Array.isArray(actor.items) ? actor.items.length : 0) * 35)
        + ((actor && actor.relationship && Array.isArray(actor.relationship.memories) ? actor.relationship.memories.length : 0) * 30)
        + Math.round(((actor && actor.relationship ? (actor.relationship.trust || 0) : 0)) * 1.2));

    const stageBonus = sharedStageBonus + (bp.unlockedEndings.length * 30);
    const totalScore = goldScore + hpScore + levelSkillScore + lootClueScore + stageBonus;
    const { grade, titleBadge } = gradeForScore(totalScore);

    return {
      actorId: (actor && actor.id) || (isProtagonist ? 'pc' : makeRollUid('p')),
      name: (actor && actor.name) || playerNickname || '冒险者',
      playerNickname: playerNickname || (isProtagonist ? '玩家主控' : 'AI 同行伙伴'),
      isProtagonist,
      lifeStatus: life,
      lifeStatusLabel: (actor && actor.lifeStatusLabel) || getLifeBadge(life, cfg.resurrectionLaw),
      totalScore,
      grade,
      titleBadge,
      breakdown: {
        goldScore,
        hpScore,
        levelSkillScore,
        lootClueScore,
        stageBonus,
      },
    };
  };

  const candidates = [];
  const usedActorIds = new Set();

  if (roomMembers.length > 0) {
    for (let i = 0; i < roomMembers.length; i += 1) {
      const rm = roomMembers[i];
      if (!rm || typeof rm !== 'object') continue;
      const claimedId = rm.claimedCharacterId || rm.characterId || rm.actorId || '';
      let actor = null;
      let isProtagonist = false;
      if (state.player && (claimedId === 'pc' || claimedId === state.player.id || (i === 0 && !claimedId))) {
        actor = state.player;
        isProtagonist = true;
      } else if (Array.isArray(state.party) && claimedId) {
        actor = state.party.find((m) => m && (m.id === claimedId || m.name === claimedId)) || null;
      }
      if (!actor) {
        actor = { id: claimedId || rm.id || `member-${i + 1}`, name: rm.nickname || rm.name || `玩家 ${i + 1}`, lifeStatus: 'active', hp: 10, maxHp: 10, items: [], skills: [] };
      }
      usedActorIds.add(actor.id);
      candidates.push(scoreParticipant({
        actor,
        isProtagonist,
        playerNickname: rm.nickname || rm.name || actor.name,
        personalGold: rm.gold,
      }));
    }
  } else {
    const pcActor = state.player || { id: 'pc', name: '主角', lifeStatus: 'active', hp: 10, maxHp: 10 };
    usedActorIds.add(pcActor.id);
    candidates.push(scoreParticipant({
      actor: pcActor,
      isProtagonist: true,
      playerNickname: opts.playerNickname || '玩家主控',
    }));
  }

  // 补齐同队其余在场同伴以呈现完整第 1/2/3 名群像排名
  for (const ally of Array.isArray(state.party) ? state.party : []) {
    if (!ally || usedActorIds.has(ally.id)) continue;
    usedActorIds.add(ally.id);
    candidates.push(scoreParticipant({
      actor: ally,
      isProtagonist: false,
      playerNickname: 'AI 同行伙伴',
    }));
  }

  candidates.sort((a, b) => (
    (b.totalScore - a.totalScore)
    || (b.breakdown.hpScore - a.breakdown.hpScore)
    || (b.breakdown.goldScore - a.breakdown.goldScore)
    || (Number(b.isProtagonist) - Number(a.isProtagonist))
  ));

  const rankings = candidates.map((item, idx) => ({
    rank: idx + 1,
    medal: idx === 0 ? '🥇' : (idx === 1 ? '🥈' : (idx === 2 ? '🥉' : `#${idx + 1}`)),
    ...item,
  }));

  const settledAt = nowIso();
  if (!Array.isArray(state.leaderboard)) state.leaderboard = [];
  if (opts.persist !== false && rankings.length > 0) {
    const top = rankings[0];
    state.leaderboard.push({
      id: makeRollUid('lb'),
      runCount: bp.runCount,
      mode: dur.mode,
      campaignTitle: (state.campaign && state.campaign.title) || '当前跑团',
      championName: top.name,
      playerNickname: top.playerNickname,
      totalScore: top.totalScore,
      grade: top.grade,
      titleBadge: top.titleBadge,
      rankings: rankings.slice(0, 5),
      settledAt,
    });
    state.leaderboard.sort((a, b) => (b.totalScore || 0) - (a.totalScore || 0));
    if (state.leaderboard.length > 20) state.leaderboard = state.leaderboard.slice(0, 20);
  }

  const podiumText = rankings
    .slice(0, 3)
    .map((r) => `${r.medal} 第${r.rank}名 ${r.name}（${r.totalScore}分 · ${r.grade}级·${r.titleBadge}）`)
    .join(' ｜ ');

  return {
    mode: dur.mode,
    modeLabel: DURATION_MODES[dur.mode]?.label || dur.label,
    currentNode: dur.currentNode,
    targetNodes: dur.targetNodes,
    chapterIndex: dur.chapterIndex,
    sprintCompleted: dur.sprintCompleted,
    settledAt,
    champion: rankings[0] || null,
    runnerUp: rankings[1] || null,
    thirdPlace: rankings[2] || null,
    rankings,
    leaderboard: state.leaderboard,
    summaryText: `🏆 综合战绩排行榜：${podiumText}`,
  };
}

export function advanceStageOrChapter(state, options = {}, rng = defaultRng) {
  if (!state || typeof state !== 'object') throw new Error('state 必须是合法存档对象。');
  ensureRichSystems(state, rng);
  ensurePartyDossiers(state);
  ensureBlueprint(state);

  const cfg = normalizeDirectorConfig(state.directorConfig);
  if (options.modeOverride && DURATION_MODES[options.modeOverride]) {
    cfg.duration.mode = options.modeOverride;
    cfg.durationMode = options.modeOverride;
    cfg.duration.label = DURATION_MODES[options.modeOverride].label;
    if (options.modeOverride === 'endless-chapters') cfg.duration.targetNodes = 0;
    else if (!cfg.duration.targetNodes) cfg.duration.targetNodes = DURATION_MODES[options.modeOverride].defaultTargetNodes;
  }
  state.directorConfig = cfg;
  const dur = cfg.duration;

  // 推进一幕/节点时顺便推进 1 天游戏时间并解锁 act_advance 条件刷新
  advanceWorldDay(state, Number.isFinite(Number(options.daysDelta)) ? Number(options.daysDelta) : 1, {}, rng);
  grantShopConditionRefresh(state, 'act_advance', 'all');

  if (dur.mode === 'short-sprint') {
    dur.currentNode += 1;
    const reachedEnd = options.forceSettle === true || dur.currentNode > dur.targetNodes;
    if (reachedEnd) {
      dur.sprintCompleted = true;
      dur.lastSettledAt = nowIso();
      const scoreboard = calculateRunScoreboard(state, options.roomMembers, { persist: true });
      state.lastScoreboard = scoreboard;
      if (state.campaign && typeof state.campaign === 'object' && options.keepPlaying !== true) {
        state.campaign.status = 'finished';
        state.campaign.statusLabel = '速通完赛已结算';
      }
      if (!state.ending && options.keepPlaying !== true) {
        state.ending = {
          title: '⚡ 速通竞技短局完赛结算',
          text: scoreboard.summaryText,
          time: dur.lastSettledAt,
        };
      }
      return {
        mode: 'short-sprint',
        completed: true,
        sprintCompleted: true,
        currentNode: dur.currentNode,
        targetNodes: dur.targetNodes,
        scoreboard,
        rewards: null,
        summary: `⚡ 速通短局（${dur.targetNodes} 节点）已完赛！${scoreboard.summaryText}`,
      };
    }

    const goldGain = Number.isFinite(Number(options.goldReward)) ? Math.trunc(Number(options.goldReward)) : Math.round(60 * cfg.randomness.lootMultiplier);
    const xpGain = Number.isFinite(Number(options.xpReward)) ? Math.trunc(Number(options.xpReward)) : 35;
    const spGain = Number.isFinite(Number(options.skillPointReward)) ? Math.trunc(Number(options.skillPointReward)) : 1;
    if (cfg.worldAndPacing.stageClearRewards) {
      adjustCurrency(state, goldGain, { reason: `速通节点 #${dur.currentNode - 1} 通关奖励` });
      grantProgression(state, { xp: xpGain, skillPoints: spGain });
    }
    const scoreboard = calculateRunScoreboard(state, options.roomMembers, { persist: false });
    return {
      mode: 'short-sprint',
      completed: false,
      sprintCompleted: false,
      currentNode: dur.currentNode,
      targetNodes: dur.targetNodes,
      rewards: cfg.worldAndPacing.stageClearRewards ? { gold: goldGain, xp: xpGain, skillPoints: spGain } : null,
      scoreboard,
      summary: `⚡ 速通短局推进至第 ${dur.currentNode}/${dur.targetNodes} 节点！`,
    };
  }

  if (dur.mode === 'endless-chapters') {
    const prevChapter = dur.chapterIndex;
    dur.completedChapters += 1;
    dur.chapterIndex += 1;
    dur.currentNode = 1;
    dur.chapterTitle = toCleanStr(options.chapterTitle, `第 ${dur.chapterIndex} 章`, 80) || `第 ${dur.chapterIndex} 章`;
    dur.sprintCompleted = false;

    const goldGain = Number.isFinite(Number(options.goldReward)) ? Math.trunc(Number(options.goldReward)) : Math.round(120 * cfg.randomness.lootMultiplier);
    const xpGain = Number.isFinite(Number(options.xpReward)) ? Math.trunc(Number(options.xpReward)) : 80;
    const spGain = Number.isFinite(Number(options.skillPointReward)) ? Math.trunc(Number(options.skillPointReward)) : 2;
    adjustCurrency(state, goldGain, { tokenDelta: 1, reason: `无限章节 · 第 ${prevChapter} 章通关结算` });
    const progRes = grantProgression(state, { xp: xpGain, skillPoints: spGain });

    const nextTier = Math.min(5, (state.shop.tier || 1) + (dur.chapterIndex % 2 === 0 ? 1 : 0));
    refreshShop(state, { actorId: 'all', free: true, tier: nextTier }, rng);
    cfg.rollConfig.fateRerolls.current = cfg.rollConfig.fateRerolls.max;
    cfg.boss.doomClock.value = 0;

    // 无限章节绝不强制完结，清空 ending 并开启下一章！
    state.ending = null;
    if (state.campaign && typeof state.campaign === 'object') {
      state.campaign.status = 'playing';
      state.campaign.statusLabel = `无限章节 · ${dur.chapterTitle}进行中`;
    }
    if (state.scene && typeof state.scene === 'object') {
      state.scene.act = dur.chapterTitle;
      state.scene.state = '进行中';
    }
    const scoreboard = calculateRunScoreboard(state, options.roomMembers, { persist: false });
    return {
      mode: 'endless-chapters',
      completed: false,
      chapterAdvanced: true,
      previousChapter: prevChapter,
      chapterIndex: dur.chapterIndex,
      chapterTitle: dur.chapterTitle,
      completedChapters: dur.completedChapters,
      rewards: { gold: goldGain, tokens: 1, xp: xpGain, skillPoints: spGain, progression: progRes },
      shopTier: nextTier,
      scoreboard,
      summary: `♾ 第 ${prevChapter} 章完结！发放 ${goldGain} ${state.economy.currencyName} + ${spGain} 技能点 + 1 徽章并刷新全员货架，无缝开启【${dur.chapterTitle}】！`,
    };
  }

  // feature-4h / multi-day
  dur.currentNode += 1;
  if (options.advanceChapter === true) {
    dur.completedChapters += 1;
    dur.chapterIndex += 1;
    dur.chapterTitle = toCleanStr(options.chapterTitle, `第 ${dur.chapterIndex} 章`, 80);
  }
  const goldGain = Number.isFinite(Number(options.goldReward)) ? Math.trunc(Number(options.goldReward)) : Math.round(80 * cfg.randomness.lootMultiplier);
  const xpGain = Number.isFinite(Number(options.xpReward)) ? Math.trunc(Number(options.xpReward)) : 45;
  const spGain = Number.isFinite(Number(options.skillPointReward)) ? Math.trunc(Number(options.skillPointReward)) : 1;
  if (cfg.worldAndPacing.stageClearRewards) {
    adjustCurrency(state, goldGain, { reason: `阶段节点推进奖励` });
    grantProgression(state, { xp: xpGain, skillPoints: spGain });
  }
  const scoreboard = calculateRunScoreboard(state, options.roomMembers, { persist: Boolean(options.forceSettle) });
  if (options.forceSettle) state.lastScoreboard = scoreboard;
  return {
    mode: dur.mode,
    completed: Boolean(options.forceSettle),
    currentNode: dur.currentNode,
    targetNodes: dur.targetNodes,
    chapterIndex: dur.chapterIndex,
    rewards: cfg.worldAndPacing.stageClearRewards ? { gold: goldGain, xp: xpGain, skillPoints: spGain } : null,
    scoreboard,
    summary: `🎬 剧情推进至第 ${dur.currentNode} 节点（${dur.label}）。`,
  };
}

/* -------------------------------------------------------------------------- */
/* 10B. 活态世界 NPC 看板与非主线支线/交换引擎 (state.npcs[])                    */
/* -------------------------------------------------------------------------- */

const NPC_FUNCTIONS = new Set(['chat', 'barter', 'intel', 'side_quest', 'spar']);

function normalizeNpcRecord(raw, idx = 0) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const id = toCleanStr(src.id, `npc-${idx + 1}`, 60) || `npc-${idx + 1}`;
  const name = toCleanStr(src.name, `NPC #${idx + 1}`, 60) || `NPC #${idx + 1}`;
  const functions = Array.isArray(src.functions) && src.functions.length
    ? Array.from(new Set(src.functions.filter((f) => NPC_FUNCTIONS.has(f))))
    : ['chat', 'intel'];
  const rel = src.relationship && typeof src.relationship === 'object' ? src.relationship : {};
  const barterOffers = Array.isArray(src.barterOffers)
    ? src.barterOffers.filter((o) => o && typeof o === 'object').map((o, oIdx) => ({
        id: toCleanStr(o.id, `${id}-offer-${oIdx + 1}`, 50),
        label: toCleanStr(o.label, '物品交换', 100),
        costGold: Number.isFinite(Number(o.costGold)) ? Math.max(0, Math.trunc(Number(o.costGold))) : 0,
        needItem: toCleanStr(o.needItem, '', 80),
        rewardText: toCleanStr(o.rewardText, '实用物资或情报', 200),
        rewardItem: o.rewardItem || null,
        rewardClue: o.rewardClue || null,
        repeatable: Boolean(o.repeatable),
        claimed: Boolean(o.claimed),
      }))
    : [];
  const sideQuests = Array.isArray(src.sideQuests)
    ? src.sideQuests.filter((q) => q && typeof q === 'object').map((q, qIdx) => ({
        id: toCleanStr(q.id, `${id}-sq-${qIdx + 1}`, 50),
        title: toCleanStr(q.title, `支线委托 #${qIdx + 1}`, 100),
        desc: toCleanStr(q.desc || q.description, '', 400),
        status: ['available', 'active', 'done'].includes(q.status) ? q.status : 'available',
        reward: q.reward && typeof q.reward === 'object' ? { ...q.reward } : { text: toCleanStr(String(q.reward || ''), '货币与好感奖励', 160) },
      }))
    : [];

  return {
    ...src,
    id,
    name,
    title: toCleanStr(src.title || src.role || src.publicRole, '当地人物', 80),
    publicRole: toCleanStr(src.publicRole || src.title || src.role, '当地人物', 80),
    locationId: toCleanStr(src.locationId, '', 80),
    locationName: toCleanStr(src.locationName, '', 80),
    bio: toCleanStr(src.bio || src.note, '', 600),
    functions,
    knownInfo: Array.isArray(src.knownInfo) ? src.knownInfo.map((x) => toCleanStr(String(x), '', 240)).filter(Boolean) : [],
    unlockedInfoCount: toClampedInt(src.unlockedInfoCount, 1, 0, 50),
    trueAttributes: src.trueAttributes && typeof src.trueAttributes === 'object' ? { ...src.trueAttributes } : (src.attributes ? { ...src.attributes } : {}),
    trueAbilities: Array.isArray(src.trueAbilities) ? src.trueAbilities.slice() : (Array.isArray(src.abilities) ? src.abilities.slice() : []),
    barterOffers,
    sideQuests,
    relationship: {
      affinity: toClampedInt(rel.affinity, 15, -100, 100),
      trust: toClampedInt(rel.trust, 20, 0, 100),
      stage: ROMANCE_STAGES.includes(rel.stage) ? rel.stage : '初识',
      memories: Array.isArray(rel.memories) ? rel.memories.map(String).slice(-15) : [],
    },
    perceivedOverrides: src.perceivedOverrides && typeof src.perceivedOverrides === 'object' ? { ...src.perceivedOverrides } : {},
    hiddenSecrets: Array.isArray(src.hiddenSecrets) ? src.hiddenSecrets : [],
    lifeStatus: LIFE_STATUS_META[src.lifeStatus] ? src.lifeStatus : 'active',
  };
}

export function ensureNpcBoard(state, presetNpcs) {
  if (!state || typeof state !== 'object') throw new Error('state 必须是合法存档对象。');
  if (!Array.isArray(state.npcs)) state.npcs = [];
  state.npcs = state.npcs.filter((n) => n && typeof n === 'object').map((n, idx) => normalizeNpcRecord(n, idx));

  const incoming = Array.isArray(presetNpcs)
    ? presetNpcs
    : (state.worldFramework && Array.isArray(state.worldFramework.startingNpcs) ? state.worldFramework.startingNpcs : []);

  for (let i = 0; i < incoming.length; i += 1) {
    const cand = incoming[i];
    if (!cand || typeof cand !== 'object') continue;
    const norm = normalizeNpcRecord(cand, state.npcs.length + i);
    if (!state.npcs.some((n) => n.id === norm.id || n.name === norm.name)) {
      state.npcs.push(norm);
    }
  }
  return state.npcs;
}

export function upsertNpc(state, spec = {}) {
  ensureNpcBoard(state);
  const needleId = toCleanStr(spec.id, '', 60);
  const needleName = toCleanStr(spec.name, '', 60);
  if (!needleId && !needleName) {
    throw new Error('upsertNpc 需要提供 id 或 name。');
  }
  const idx = state.npcs.findIndex((n) => (needleId && n.id === needleId) || (needleName && n.name === needleName));
  if (idx !== -1) {
    const merged = normalizeNpcRecord({ ...state.npcs[idx], ...spec }, idx);
    state.npcs[idx] = merged;
    return merged;
  }
  const created = normalizeNpcRecord(spec, state.npcs.length);
  state.npcs.push(created);
  return created;
}

export function interactWithNpc(state, input = {}, rng = defaultRng) {
  if (!state || typeof state !== 'object') throw new Error('state 必须是合法存档对象。');
  ensureRichSystems(state, rng);
  ensureNpcBoard(state);
  ensurePerceivedLedger(state);

  const npcQuery = toCleanStr(input.npcId || input.id || input.name, '', 80);
  const npc = state.npcs.find((n) => n.id === npcQuery || n.name === npcQuery);
  if (!npc) {
    const err = new Error(`NPC 看板中找不到「${npcQuery}」。`);
    err.code = 'NPC_NOT_FOUND';
    throw err;
  }
  const actorId = toCleanStr(input.actorId, (state.player && state.player.id) || 'pc', 60) || 'pc';
  const actionType = NPC_FUNCTIONS.has(input.actionType) ? input.actionType : 'chat';
  const note = toCleanStr(input.note, '', 240);

  if (actionType === 'chat') {
    npc.relationship.affinity = clamp(npc.relationship.affinity + 3, -100, 100);
    npc.relationship.trust = clamp(npc.relationship.trust + 2, 0, 100);
    if (note) npc.relationship.memories.push(note);
    const summary = `与「${npc.name}」（${npc.title}）闲聊寒暄，关系略微拉近（不强推主线）。`;
    return {
      ok: true,
      npc,
      actionType: 'chat',
      advancesMainPlot: false,
      summary,
      followupPrompt: `【NPC 日常闲聊·不推主线】主角主动与「${npc.name}」（${npc.title}）闲聊${note ? `：「${note}」` : ''}。请呈现一段生动有烟火气的日常对话与角色性格细节，无需强行推进主线倒计时！`,
    };
  }

  if (actionType === 'barter') {
    const offer = input.offerId
      ? npc.barterOffers.find((o) => o.id === input.offerId)
      : npc.barterOffers.find((o) => !o.claimed || o.repeatable);

    const costGold = offer ? offer.costGold : Math.max(0, Math.trunc(Number(input.offerGold) || 0));
    const needItem = offer ? offer.needItem : toCleanStr(input.offerItem, '', 80);

    if (offer && offer.claimed && !offer.repeatable) {
      const err = new Error(`该交换项「${offer.label}」已经完成过了。`);
      err.code = 'NPC_OFFER_ALREADY_CLAIMED';
      throw err;
    }
    if (costGold > 0) {
      adjustCurrency(state, -costGold, { reason: `与「${npc.name}」交换：${(offer && offer.label) || '以物易物'}` });
    }
    if (needItem) {
      const invIdx = state.inventory.findIndex((it) => it && (it.name === needItem || it.tplId === needItem || it.id === needItem));
      if (invIdx === -1) {
        const err = new Error(`交换需要物品「${needItem}」，但当前背包中没有。`);
        err.code = 'BARTER_ITEM_MISSING';
        throw err;
      }
      state.inventory[invIdx].qty -= 1;
      if (state.inventory[invIdx].qty <= 0) state.inventory.splice(invIdx, 1);
    }

    let grantedItem = null;
    if (offer && offer.rewardItem) {
      grantedItem = grantInventoryItem(
        state,
        typeof offer.rewardItem === 'string'
          ? { tplId: `npc-rw-${offer.id}`, name: offer.rewardItem, category: 'consumable', rarity: 'rare', price: Math.max(30, costGold), effectText: offer.rewardText }
          : offer.rewardItem,
        1,
        rng,
      );
    }
    if (offer && offer.rewardClue) {
      if (!Array.isArray(state.clues)) state.clues = [];
      const cTitle = typeof offer.rewardClue === 'string' ? offer.rewardClue : offer.rewardClue.title;
      const cDetail = typeof offer.rewardClue === 'string' ? offer.rewardText : (offer.rewardClue.detail || offer.rewardText);
      if (cTitle && !state.clues.some((c) => c && c.title === cTitle)) {
        state.clues.push({ id: `clue-npc-${state.clues.length + 1}`, title: cTitle, detail: cDetail, status: 'NPC情报', foundAt: npc.name });
      }
    }
    if (offer && !offer.repeatable) offer.claimed = true;
    npc.relationship.trust = clamp(npc.relationship.trust + 4, 0, 100);

    const summary = `与「${npc.name}」完成交换「${(offer && offer.label) || '以物易物'}」：获得 ${(offer && offer.rewardText) || '约定回礼'}！`;
    return {
      ok: true,
      npc,
      actionType: 'barter',
      advancesMainPlot: false,
      offer: offer || null,
      grantedItem,
      summary,
      followupPrompt: `【NPC 交换物品·支线互动】${summary} 请简短演绎交易过程与「${npc.name}」的反应（保持自由探索节奏，不强制推进主线）。`,
    };
  }

  if (actionType === 'intel') {
    const tipGold = Math.max(0, Math.trunc(Number(input.offerGold) || 0));
    if (tipGold > 0) {
      adjustCurrency(state, -tipGold, { reason: `向「${npc.name}」打听情报茶钱` });
    }
    const nextIdx = Math.min(npc.knownInfo.length, Math.max(0, npc.unlockedInfoCount));
    const revealedIntel = npc.knownInfo[nextIdx] || npc.knownInfo[npc.knownInfo.length - 1] || `${npc.name} 分享了附近流传的市井近况。`;
    if (npc.unlockedInfoCount < npc.knownInfo.length) npc.unlockedInfoCount += 1;
    npc.relationship.trust = clamp(npc.relationship.trust + 2, 0, 100);
    updatePerceivedSheet(state, {
      viewerId: actorId,
      targetActorId: npc.id,
      knownRole: npc.title,
      note: `打听得情报：${revealedIntel}`,
      source: 'dialogue',
    });
    const summary = `向「${npc.name}」打听到一条情报：${revealedIntel}`;
    return {
      ok: true,
      npc,
      actionType: 'intel',
      advancesMainPlot: false,
      revealedIntel,
      summary,
      followupPrompt: `【NPC 打听情报】主角向「${npc.name}」打听消息${note ? `（询问：${note}）` : ''}，对方透露：「${revealedIntel}」。请自然展开这段情报交流！`,
    };
  }

  if (actionType === 'side_quest') {
    const quest = input.questId
      ? npc.sideQuests.find((q) => q.id === input.questId)
      : (input.complete === true
        ? npc.sideQuests.find((q) => q.status === 'active')
        : npc.sideQuests.find((q) => q.status === 'available' || q.status === 'active'));
    if (!quest) {
      const err = new Error(`「${npc.name}」目前没有可接取或可交付的支线委托。`);
      err.code = 'NPC_SIDE_QUEST_NOT_FOUND';
      throw err;
    }

    if (quest.status === 'available' && input.complete !== true) {
      quest.status = 'active';
      npc.relationship.trust = clamp(npc.relationship.trust + 3, 0, 100);
      const summary = `已接取「${npc.name}」的支线委托【${quest.title}】（不影响主线进度）！`;
      return {
        ok: true,
        npc,
        actionType: 'side_quest',
        advancesMainPlot: false,
        quest,
        summary,
        followupPrompt: `【接取 NPC 支线·不强推主线】主角接下「${npc.name}」的支线委托【${quest.title}】（${quest.desc}）。请演绎交接细节并给出自由处理此支线的选项！`,
      };
    }

    if (quest.status !== 'done') {
      quest.status = 'done';
      const rw = quest.reward || {};
      if (Number(rw.gold) > 0) adjustCurrency(state, Number(rw.gold), { reason: `完成支线「${quest.title}」` });
      if (Number(rw.xp) > 0 || Number(rw.skillPoints) > 0) {
        grantProgression(state, { xp: Number(rw.xp) || 0, skillPoints: Number(rw.skillPoints) || 0 });
      }
      if (rw.item) grantInventoryItem(state, rw.item, 1, rng);
      npc.relationship.affinity = clamp(npc.relationship.affinity + 10, -100, 100);
      npc.relationship.trust = clamp(npc.relationship.trust + 10, 0, 100);
      const summary = `完成「${npc.name}」的支线委托【${quest.title}】并领取酬谢！`;
      return {
        ok: true,
        npc,
        actionType: 'side_quest',
        advancesMainPlot: false,
        quest,
        summary,
        followupPrompt: `【支线交付完结】主角完成并交付了「${npc.name}」的支线委托【${quest.title}】，请演绎对方致谢与后续余韵！`,
      };
    }
    return { ok: true, npc, actionType: 'side_quest', advancesMainPlot: false, quest, summary: `支线【${quest.title}】已完结。`, followupPrompt: '' };
  }

  // spar (切磋试手 / 观察认知实力)
  const sparRoll = randInt(1, 20, rng);
  grantProgression(state, { xp: 15, reason: `与「${npc.name}」切磋演练` });
  npc.relationship.trust = clamp(npc.relationship.trust + 3, 0, 100);
  const obsNote = sparRoll >= 12
    ? `切磋中（掷出 ${sparRoll}）摸清了「${npc.name}」几分真实身手与套路。`
    : `切磋中（掷出 ${sparRoll}）「${npc.name}」游刃有余，似仍有所保留。`;
  updatePerceivedSheet(state, {
    viewerId: actorId,
    targetActorId: npc.id,
    knownRole: npc.title,
    note: obsNote,
    source: 'combat',
  });
  return {
    ok: true,
    npc,
    actionType: 'spar',
    advancesMainPlot: false,
    sparRoll,
    summary: `与「${npc.name}」点到为止切磋试手（XP +15）：${obsNote}`,
    followupPrompt: `【NPC 切磋试手·非主线】主角与「${npc.name}」友好切磋（随机势头 ${sparRoll}/20）：${obsNote} 请写一段精彩短打互动！`,
  };
}

/* -------------------------------------------------------------------------- */
/* 10C. 多人角色接管、稳健保守 AI 托管与离线进度播报 (autopilot & awayDigests)    */
/* -------------------------------------------------------------------------- */

export function setActorAutopilot(state, actorId, options = {}) {
  if (!state || typeof state !== 'object') throw new Error('state 必须是合法存档对象。');
  const aid = toCleanStr(actorId, '', 60);
  if (!aid) throw new Error('setActorAutopilot 需要非空的 actorId。');
  if (!state.autopilot || typeof state.autopilot !== 'object') state.autopilot = {};

  const enabled = options.enabled !== false;
  const style = options.style === 'conservative' || !options.style ? 'conservative' : toCleanStr(options.style, 'conservative', 30);
  const entry = {
    actorId: aid,
    enabled,
    style,
    ownerClientId: toCleanStr(options.ownerClientId, '', 80),
    ownerNickname: toCleanStr(options.ownerNickname, '', 60),
    reason: toCleanStr(options.reason, enabled ? '玩家暂离，转交稳健保守 AI 托管' : '玩家已归来接管控制权', 160),
    updatedAt: nowIso(),
  };
  state.autopilot[aid] = entry;

  // 同步标记角色卡上的托管标识
  const targetActor = (state.player && state.player.id === aid)
    ? state.player
    : (Array.isArray(state.party) ? state.party.find((m) => m && m.id === aid) : null);
  if (targetActor) {
    targetActor.autopilotEnabled = enabled;
  }

  return {
    actorId: aid,
    autopilot: entry,
    summary: enabled
      ? `🤖 已为「${(targetActor && targetActor.name) || aid}」开启稳健保守 AI 托管（优先保全血量与资产）。`
      : `🎮 玩家已重新接管「${(targetActor && targetActor.name) || aid}」，关闭 AI 托管。`,
  };
}

export function generateConservativeAutopilotAction(state, actorId) {
  if (!state || typeof state !== 'object') throw new Error('state 必须是合法存档对象。');
  const aid = toCleanStr(actorId, 'pc', 60);
  const actor = (state.player && (state.player.id === aid || aid === 'pc'))
    ? state.player
    : (Array.isArray(state.party) ? state.party.find((m) => m && (m.id === aid || m.name === aid)) : null);
  const actorName = (actor && actor.name) || aid;
  const hpRatio = getActorHpRatio(actor);

  const injuredAlly = (Array.isArray(state.party) ? state.party : []).find(
    (m) => m && m.id !== aid && m.lifeStatus !== 'dead' && (m.lifeStatus === 'incapacitated' || getActorHpRatio(m) < 0.5),
  );

  let actionText = '';
  if (hpRatio < 0.5) {
    actionText = `【稳健托管·自保防卫】${actorName} 依托掩体稳健后撤防守并简单包扎，优先保全自身生命值，不冒进追击、不挥霍稀有物资。`;
  } else if (injuredAlly) {
    actionText = `【稳健托管·掩护照应】${actorName} 守在「${injuredAlly.name}」身侧提供稳妥掩护与基础照应，协助队伍保持阵型安全。`;
  } else {
    actionText = `【稳健托管·警戒策应】${actorName} 保持冷静警戒，在安全侧翼观察局势并稳健配合在线队友的决定（不擅自消费金币或触发高危赌局）。`;
  }

  return {
    actorId: aid,
    actorName,
    style: 'conservative',
    actionText,
    safetyGuarantees: [
      '优先保全自身与队友生命值',
      '绝不擅自挥霍金币、命运徽章或高稀有度底牌',
      '绝不擅自触发高危背刺、决斗或不可逆剧情分支',
    ],
    promptInstruction: `（离线玩家稳健托管指令）请让「${actorName}」本拍执行保守策应：${actionText}`,
  };
}

export function recordAwayDigestEntry(state, spec = {}) {
  if (!state || typeof state !== 'object') throw new Error('state 必须是合法存档对象。');
  const aid = toCleanStr(spec.actorId, '', 60);
  if (!aid) throw new Error('recordAwayDigestEntry 需要指定 actorId。');
  if (!state.awayDigests || typeof state.awayDigests !== 'object') state.awayDigests = {};
  if (!Array.isArray(state.awayDigests[aid])) state.awayDigests[aid] = [];

  const list = state.awayDigests[aid];
  const entry = {
    id: makeRollUid('dig'),
    seq: list.length + 1,
    sceneTitle: toCleanStr(spec.sceneTitle, (state.scene && state.scene.title) || '当前幕', 100),
    summary: toCleanStr(spec.summary, '在线队友推进了一拍剧情。', 400),
    actorAction: toCleanStr(spec.actorAction, '稳健掩护与警戒策应', 240),
    stateDelta: toCleanStr(spec.stateDelta, '', 200),
    time: nowIso(),
  };
  list.push(entry);
  if (list.length > 30) state.awayDigests[aid] = list.slice(-30);
  return {
    actorId: aid,
    entry,
    unreadCount: state.awayDigests[aid].length,
  };
}

export function consumeAwayDigest(state, actorId, options = {}) {
  if (!state || typeof state !== 'object') throw new Error('state 必须是合法存档对象。');
  const aid = toCleanStr(actorId, '', 60);
  if (!aid) throw new Error('consumeAwayDigest 需要指定 actorId。');
  const actor = (state.player && state.player.id === aid)
    ? state.player
    : (Array.isArray(state.party) ? state.party.find((m) => m && m.id === aid) : null);
  const actorName = (actor && actor.name) || aid;

  const entries = (state.awayDigests && Array.isArray(state.awayDigests[aid]))
    ? state.awayDigests[aid].slice()
    : [];

  if (options.peek !== true && state.awayDigests && state.awayDigests[aid]) {
    state.awayDigests[aid] = [];
  }
  if (options.peek !== true && options.disableAutopilot !== false && state.autopilot && state.autopilot[aid]) {
    setActorAutopilot(state, aid, { enabled: false, reason: '玩家已重连归队并查看离线播报' });
  }

  const digestText = entries.length === 0
    ? `欢迎回来！在你暂离期间，你的角色「${actorName}」安然无恙，暂无新的离线推进记录。`
    : [
        `📬 欢迎回来！在你暂离期间，在线队友共推进了 ${entries.length} 拍，稳健 AI 托管妥善守护了「${actorName}」：`,
        ...entries.map((e, i) => `  ${i + 1}. 【${e.sceneTitle}】${e.summary}｜你的角色行动：${e.actorAction}${e.stateDelta ? `（变化：${e.stateDelta}）` : ''}`),
      ].join('\n');

  return {
    actorId: aid,
    actorName,
    count: entries.length,
    entries,
    digestText,
  };
}

/* -------------------------------------------------------------------------- */
/* 11. 动态全景导演 System Prompt 编译器 (compileDirectorSystemPrompt)           */
/* -------------------------------------------------------------------------- */

const STYLE_DIRECTIVES = {
  'gradual-iceberg': '【冰山渐进探索】从眼下具体场景与人物切入，随玩家调查由近及远层层揭开世界秘密；严禁一次性倾倒长篇设定集。',
  'infinite-flow': '【无限流副本闯关】采用「主神/中枢结算空间 + 大跨度副本世界跳关」结构！无需赘述冗长赶路过渡，大胆进行高燃幕间镜头跳切；每完成一个阶段或副本关卡时，请给出通关评级（S/A/B/C），主动发放货币/轮回点、经验/技能点，并引导玩家前往【商店与卡牌】强化装备与抽取盲盒！',
  'open-sandbox': '【自由开放沙盒】提供多区域非线性探索方向与多阵营声望互动，不把玩家锁死在单一线性轨道上，世界各派系按自主逻辑同步运转。',
  'detail-microscope': '【沉浸细节慢炖】放慢叙事倍速，细腻描摹环境质感、日常烟火、人物微表情与同伴间的情感余韵，给足角色扮演呼吸感。',
  'mystery-box': '【箱庭悬疑解谜】维持严密线索闭环、不在场证明与时间线逻辑一致性；所有伏笔与可疑细节均需指向可推理验证的真相。',
};

export function compileDirectorSystemPrompt(state) {
  const safeState = state && typeof state === 'object' ? state : {};
  ensureRichSystems(safeState);
  ensurePartyDossiers(safeState);
  const bp = ensureBlueprint(safeState);
  const cfg = normalizeDirectorConfig(safeState.directorConfig);

  const lines = ['【跑团导演引擎 · 实时规则与世界调控指令 (v2.3)】'];

  // 1) 世界观铺开、游玩时长赛制与推进节奏
  const wp = cfg.worldAndPacing;
  const dur = cfg.duration;
  const styleRule = STYLE_DIRECTIVES[wp.revealStyle] || STYLE_DIRECTIVES['gradual-iceberg'];
  const speedText = PACING_SPEED_LABELS[wp.pacingSpeed] || PACING_SPEED_LABELS[3];
  lines.push(`1. 世界铺开与推进速率：${styleRule}`);
  lines.push(`   - 当前剧情推进档位：${speedText}${wp.stageClearRewards ? '｜【已开启阶段过关奖励】达成小目标或通关时请主动结算货币与技能点/经验！' : ''}`);
  if (dur.mode === 'short-sprint') {
    lines.push(
      `   - ⏱【游玩时长赛制：⚡ 2～3h 速通竞技短局（当前第 ${dur.currentNode}/${dur.targetNodes} 核心节点）】请保持高能紧凑，将核心矛盾浓缩在 ${dur.targetNodes} 个大节点内干脆推进，鼓励玩家冲刺金币、血量、线索与奇物高分，第 ${dur.targetNodes} 节点解决即刻完赛排行结算！`,
    );
  } else if (dur.mode === 'endless-chapters') {
    lines.push(
      `   - ⏱【游玩时长赛制：♾ 无限章节模式（当前：${dur.chapterTitle}，已通关 ${dur.completedChapters} 章）】本团无终局封顶！每当本章核心危机解决时请做酣畅通关奖励结算并立刻抛出新悬念进入下一章，绝不强制完结！`,
    );
  } else if (dur.mode === 'multi-day') {
    lines.push(
      `   - ⏱【游玩时长赛制：🏛 多日长线战役（第 ${dur.chapterIndex} 篇章 · 节点 ${dur.currentNode}）】从容铺展宏大世界观、多派系暗战与长线深层感情线，无需急于收尾。`,
    );
  } else {
    lines.push(
      `   - ⏱【游玩时长赛制：🎬 3～5h 黄金单话剧场（第 ${dur.currentNode}/${dur.targetNodes} 幕）】按起承转合五幕剧结构稳健推进，在终幕自然收敛至 6 大结局之一。`,
    );
  }

  const lore = wp.worldLore;
  const loreBits = [];
  if (lore.genre) loreBits.push(`题材：${lore.genre}`);
  if (lore.powerTier) loreBits.push(`战力层级：${lore.powerTier}`);
  loreBits.push(`世界危机度：${lore.worldCrisisLevel}/100`);
  lines.push(`   - 世界参数：${loreBits.join('｜')}`);
  if (lore.coreRules) lines.push(`   - 核心世界法则：${lore.coreRules}`);
  if (lore.factionsText) lines.push(`   - 势力阵营格局：${lore.factionsText}`);
  if (lore.customNotes) lines.push(`   - 导演补充备忘：${lore.customNotes}`);

  // 2) 宏观多结局剧本架构
  const topEndings = bp.endings
    .slice()
    .sort((a, b) => b.convergence - a.convergence)
    .slice(0, 3)
    .map((e) => `${e.label}(${e.convergence}%${e.unlocked ? '·已集齐' : ''})`)
    .join('、');
  lines.push(
    `2. 宏观多结局收敛骨架（当前第 ${bp.runCount} 周目，图鉴已点亮 ${bp.unlockedEndings.length}/${bp.endings.length}）：围绕核心矛盾「${bp.centralConflict}」提供差异鲜明的中盘路线（${bp.routeBranches.map((r) => r.label).join(' / ')}），并随玩家重大抉择动态调整 6 大结局收敛度（当前领先倾向：${topEndings}）。严禁无目标流水账游荡！`,
  );

  // 3) 正式跑团剧场发言分镜 + 群像自主行动 + 感情线/修罗场
  const rp = cfg.romanceAndParty;
  const romMeta = ROMANCE_MODES[rp.romanceMode] || ROMANCE_MODES['free-organic'];
  lines.push(
    '3. 正式跑团剧场发言格式与队友自主行动（告别独角戏核心铁律！）：',
  );
  lines.push(
    '   - 叙事正文与 `scene.context` 必须采用**正式跑团剧场分镜体**：使用 `【GM 场面】` 交代环境与悬念转折，使用 `【角色名 · 动作/微表情】「角色台词」` 呈现每位在场同伴极具辨识度的发言与主张！',
  );
  lines.push(
    `   - 在场同伴绝不是站桩背景板（队友自主活跃度 ${rp.partyAutonomy}/100）：每次更新场景（\`action=scene\`）时，请同步提供 \`partyBeats\` 数组记录在场同伴本拍的自主微行动、争执提议、护短挡刀或调侃，并在可选行动 \`choices\` 中至少留出 1~2 项供主角回应、配合、劝阻或私下与某位同伴互动！`,
  );
  lines.push(
    `   - 感情线与群像互动：模式【${romMeta.label}】｜感情戏细腻度 ${rp.romanceWeight}/100｜同伴吃醋/眼神交锋修罗场张力 ${rp.jealousyTension}/100｜每隔约 ${rp.campEventFreq} 幕可穿插篝火/夜谈/休整羁绊时刻。当玩家做出触动同伴的选择时，请及时更新同伴的 \`affinityDelta\`、\`trustDelta\` 与 \`addMemory\`（「记住的瞬间」）！`,
  );

  // 4) 底牌档案保密、双层认知账本、队伍阵营生态与世界观生死复活铁律
  const ecoMeta = PARTY_ECOLOGY_MODES[cfg.partyEcology] || PARTY_ECOLOGY_MODES['pure-coop'];
  const lawMeta = RESURRECTION_LAWS[cfg.resurrectionLaw] || RESURRECTION_LAWS['mystic-revival'];
  lines.push(
    '4. 底牌档案、双层认知账本、阵营生态与世界观生死铁律：',
  );
  lines.push(
    `   - 队伍阵营生态：【${ecoMeta.label}】—— ${ecoMeta.desc}`,
  );
  if (cfg.fogOfWar.maskHiddenSecrets) {
    lines.push(
      '   - 🔒【底牌档案与双层认知铁律】在玩家尚未通过信赖度解锁、推理质询或【🔍 技能验真】戳破前，**绝对禁止在旁白中提前剧透任何角色的未揭晓 `hiddenSecrets.truth`、`deception` 暗藏违禁物/伪装实力、他人词条或隐藏狼人杀身份牌**！当玩家在对话中向同伴或 NPC 询问属性、随身物品或来历时（无论对方说真话还是撒谎），请调用 `action="update_perceived"` 将对方口述/表露的声称值写入玩家的认知账本（`perceivedBy`）！',
    );
  }
  const activeAutopilots = safeState.autopilot && typeof safeState.autopilot === 'object'
    ? Object.values(safeState.autopilot).filter((a) => a && a.enabled)
    : [];
  if (activeAutopilots.length > 0) {
    lines.push(
      `   - 🤖【多人离线稳健 AI 托管中】以下玩家角色当前由稳健保守 AI 托管：${activeAutopilots.map((a) => a.actorId).join('、')}。请务必让其以防御、掩护、保血保资产的保守方式协同行动，绝不替暂离玩家挥霍金币或做不可逆高危决断，并清晰交代其行动供离线播报！`,
    );
  }
  if (Array.isArray(safeState.npcs) && safeState.npcs.length > 0) {
    lines.push(
      `   - 🧑‍🤝‍🧑【活态世界 NPC 支线与自由探索】当前世界登记有 ${safeState.npcs.length} 位可交互 NPC（${safeState.npcs.slice(0, 6).map((n) => `${n.name}·${n.title}`).join('、')}）。玩家发起 NPC 闲聊、以物易物、打听情报或支线委托时，请专注演绎该支线烟火气，**切勿强行把支线闲聊硬掰回主线赶进度**！`,
    );
  }
  lines.push(
    '   - ✨【局中词条觉醒】除开局大词条外，当角色升级、通关章节/副本或达成重大剧情里程碑时，可为其触发一次【✨ 三选一词条觉醒抽卡】奖励成长！',
  );
  const topo = safeState.squadTopology;
  if (topo && topo.mode !== 'united' && Array.isArray(topo.groups)) {
    lines.push(
      `   - 📍【当前分队/阵营编组：${topo.mode}（${topo.reason || ''}）】${topo.groups.map((g) => `${g.name}@${g.location}[${g.memberIds.join(',')}]`).join(' ｜ ')}。`,
    );
  } else {
    lines.push(
      '   - 📍【AI 编组调度权限】当剧情或突发事件触发隔离、兵分两路或突发利益对峙时，你可随时调用 `trpg_update action="squad_split"` 拆分小队或拉起阵营对峙，并在汇合后 `reunite`！',
    );
  }
  lines.push(
    `   - ⚖️【世界观生死与复活法则：${lawMeta.label}】${lawMeta.desc}`,
  );

  // 5) 随机烈度、突发事件与终局大 Boss
  const rnd = cfg.randomness;
  const diffMeta = DIFFICULTY_TIERS[rnd.difficultyTier] || DIFFICULTY_TIERS.balanced;
  lines.push(
    `5. 难度与随机参数：档位【${diffMeta.label}】｜混乱波动度 ${rnd.chaosLevel}/100｜战利品掉落倍率 ${rnd.lootMultiplier}x｜NPC自主活跃度 ${rnd.npcAutonomy}/100｜伏笔支线密度 ${rnd.mysteryDensity}/100｜绝境锁血保护：${rnd.fateProtection ? '开启' : '关闭'}。`,
  );

  const ev = cfg.events;
  if (!ev.enabled) {
    lines.push('6. 突发事件引擎：已关闭。');
  } else {
    const topCats = Object.entries(ev.weights)
      .filter(([, w]) => w > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([k, w]) => `${EVENT_CATEGORIES[k]?.label || k}(${w})`)
      .join('、');
    const isCurrentTurnEvent = ev.lastEvent && ev.lastEvent.turn === cfg.turn;
    const dueNow = ev.turnsSinceLastEvent >= ev.frequencyTurns
      && (ev.turnsSinceLastEvent - ev.lastCheckedAtTurns) >= ev.frequencyTurns;
    lines.push(
      `6. 突发事件引擎（10大类120+事件 + AI动态事件池 ${Array.isArray(safeState.customEventPool) ? safeState.customEventPool.length : 0} 条）：开启（每 ${ev.frequencyTurns} 拍检定，触发率 ${ev.triggerChance}%，保底连空 ${ev.consecutiveMisses}/${ev.pityMaxMisses}，距上次事件 ${ev.turnsSinceLastEvent} 拍｜倾向：${topCats || '均衡'}；你可随时调用 \`action="register_event"\` 往随机事件池埋入贴合当前剧情的定制伏笔事件！）。`,
    );
    if (isCurrentTurnEvent) {
      lines.push(
        `   ⚡【本拍已触发突发事件 · 请自然融入本幕演出】类别：【${ev.lastEvent.categoryLabel}】《${ev.lastEvent.title}》—— ${ev.lastEvent.hook}（建议结算：${ev.lastEvent.suggestedImpact}）`,
      );
    } else if (dueNow) {
      lines.push('   ⚡【本拍已达突发事件窗口】请在推进本幕剧情时结合高权重倾向穿插一桩奇遇、变故、羁绊小剧场或神秘游商事件！');
    }
  }

  const boss = cfg.boss;
  if (boss.enabled) {
    const archLabel = BOSS_ARCHETYPES[boss.archetype]?.label || boss.archetype;
    const urgent = boss.doomClock.value >= boss.doomClock.max - 1;
    const weaknessText = boss.allowWeaknessBreak
      ? (boss.discoveredWeaknesses.length
        ? `已识破弱点（${boss.discoveredWeaknesses.join('；')}）`
        : '允许通过调查/能力卡识破弱点（暂未识破）')
      : '不可弱点破防';
    lines.push(
      `7. 终局大 Boss：「${boss.name}」${boss.title ? `（${boss.title}）` : ''}｜${archLabel}｜第 ${boss.currentPhase}/${boss.phases} 阶段（${boss.powerScale}x）｜${boss.doomClock.label}倒计时：${boss.doomClock.value}/${boss.doomClock.max}${urgent ? '【⚠️ 临界警报！】' : ''}｜${weaknessText}。`,
    );
  }

  // 8) Roll 点机制与手动可视化掷骰铁律
  const rc = cfg.rollConfig;
  const sysLabel = DICE_SYSTEMS[rc.diceSystem]?.label || rc.diceSystem;
  const rollDue = rc.frequencyTurns > 0 && rc.turnsSinceLastRoll >= rc.frequencyTurns;
  lines.push(
    `8. 检定（Roll 点）机制：${sysLabel}｜基准 DC ${rc.baseDc}｜节奏：${rc.frequencyTurns > 0 ? `每 ${rc.frequencyTurns} 拍（距上次 ${rc.turnsSinceLastRoll} 拍${rollDue ? '，【本拍建议发起检定】' : ''}）` : '按需'}｜命运重投点：${rc.fateRerolls.current}/${rc.fateRerolls.max}。`,
  );
  if (rc.triggerMode === 'manual') {
    lines.push(
      '   🎲【手动可视化掷骰铁律与自然叙事优先（当前模式：manual）】**严禁每回合强制塞入掷骰检定、扑克对决、验真、战斗或放逐投票！** 纯剧情扮演、探索、群像拌嘴与情感升温请自然顺畅流淌；唯有角色面临真正具风险、对抗或悬念的抉择时，才按合理因果时机（`checkPhase`：`pre_action` 行动/对话前先置检定｜`mid_exchange` 交锋对抗中即时检定｜`post_consequence` 行动/对话后结算检定）选用 `dice` 或 `poker_duel` 发起 `pendingRoll`，并**严禁后台私自掷出点数或提前判定成败**，停在悬念一刻等待玩家在总览亲手操作！',
    );
  } else if (rc.triggerMode === 'semi-auto') {
    lines.push('   🎲【半自动检定模式】普通小检定可自动结算，重大生死关头或 Boss 战请发起手动 `pendingRoll` 交由玩家亲手掷骰（严禁无故每回合强塞检定）。');
  } else {
    lines.push('   🎲【全自动检定模式】仅在遇到真实风险挑战时自动计算点数并在同拍揭晓剧情后果（严禁无故每回合强塞检定）。');
  }
  const activeBgMods = Object.entries(cfg.boardGameModules || {})
    .filter(([, m]) => m && m.enabled === true)
    .map(([id]) => id);
  if (activeBgMods.length > 0) {
    lines.push(`   🧩【已启用桌游规则模块】${activeBgMods.join('、')}（仅启用模块生效；未启用模块绝不强行触发，局中随时可热开关）。`);
  } else {
    lines.push('   🧩【桌游拓展模块】当前未启用放逐投票或额外桌游规则（如 `werewolfExile` 为关闭状态），严禁在合作剧本中强行触发狼人杀放逐投票！');
  }
  if (safeState.pendingRoll) {
    lines.push(`   ⏳【等待玩家亲手掷骰中】「${safeState.pendingRoll.label}」（目标 DC ${safeState.pendingRoll.dc}）。`);
  }

  // 9) 角色成长、钱包、技能与同伴羁绊快照
  const eco = safeState.economy;
  const prog = safeState.progression;
  const activeSkills = listActiveSkills(safeState);
  const skillSummary = activeSkills.length
    ? activeSkills.map((s) => `${s.name} Lv.${s.level}(+${s.bonus})`).join('、')
    : '暂无已点亮专精技能';
  const equippedItems = (safeState.inventory || []).filter((it) => it.equipped);
  const equipSummary = equippedItems.length
    ? equippedItems.map((it) => `${it.name}(+${it.rollBonus})`).join('、')
    : '无加成装备';
  const partySnapshot = Array.isArray(safeState.party) && safeState.party.length
    ? safeState.party
        .map((m) => {
          const tfx = extractActorTraitEffects(m);
          const traitPart = tfx.traitNames.length ? `｜词条:${tfx.traitNames.join('/')}` : '';
          return `${m.name}[${m.lifeStatusLabel || '在队'}｜${m.relationship?.stage || '初识'}｜援护+${m.relationship?.assistBonus || 0}${traitPart}]`;
        })
        .join('、')
    : '暂无同行伙伴';
  const pcTraits = extractActorTraitEffects(safeState.player);
  const shopRules = cfg.shopRules || DEFAULT_SHOP_RULES;

  lines.push(
    `9. 角色、词条、钱包、专属商店与队伍快照：第 ${safeState.worldDay || 1} 日｜Lv.${prog.level}（XP ${prog.xp}/${prog.nextLevelXp}，待分配技能点 ${prog.skillPoints}）${pcTraits.traitNames.length ? `｜主角初始词条：${pcTraits.traitNames.join('、')}` : ''}｜钱包：${eco.balance} ${eco.currencyName}(${eco.currencySymbol})、${eco.tokens} ${eco.tokenName}｜全员专属商店冷却 ${shopRules.cooldownTurns} 回合/${shopRules.autoRefreshEveryDays} 日周期（得卡刷新:${shopRules.refreshOnCardGain ? '开' : '关'}）｜技能：${skillSummary}｜装备：${equipSummary}｜同伴：${partySnapshot}。`,
  );

  return lines.join('\n');
}
