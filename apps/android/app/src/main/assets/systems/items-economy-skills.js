/**
 * 跑团台 v2.0 · 经济商城、54张扑克与三大跑团卡组、幸运工具箱、动态世界观技能树与角色成长系统
 *
 * 100% 纯 ES Module（零外部依赖、零 Node 专属内置模块），可同时在 Node 宿主、联机服务端、桌面独立版与 Android WebView 直接运行。
 */

export function defaultRng() {
  const cryptoObj = typeof globalThis !== 'undefined' ? globalThis.crypto : null;
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    cryptoObj.getRandomValues(buf);
    return buf[0] / 4294967296;
  }
  return Math.random();
}

export function safeRandom(rng = defaultRng) {
  const fn = typeof rng === 'function' ? rng : defaultRng;
  const raw = Number(fn());
  if (!Number.isFinite(raw) || raw < 0) return 0;
  if (raw >= 1) return 0.999999999999;
  return raw;
}

export function randInt(min, maxInclusive, rng = defaultRng) {
  const lo = Math.ceil(Math.min(min, maxInclusive));
  const hi = Math.floor(Math.max(min, maxInclusive));
  if (hi <= lo) return lo;
  return lo + Math.floor(safeRandom(rng) * (hi - lo + 1));
}

function nowIso() {
  return new Date().toISOString();
}

function makeUid(prefix = 'id', rng = defaultRng) {
  const stamp = Date.now().toString(36).slice(-5);
  const rand = Math.floor(safeRandom(rng) * 1679616).toString(36).padStart(4, '0');
  return `${prefix}-${stamp}-${rand}`;
}

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function shuffleArray(items, rng = defaultRng) {
  const arr = items.slice();
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(safeRandom(rng) * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function pickWeighted(candidates, weightFn, rng = defaultRng) {
  if (!Array.isArray(candidates) || candidates.length === 0) return null;
  const weights = candidates.map((item) => Math.max(0, Number(weightFn(item)) || 0));
  const total = weights.reduce((acc, w) => acc + w, 0);
  if (total <= 0) {
    return candidates[Math.floor(safeRandom(rng) * candidates.length)];
  }
  let threshold = safeRandom(rng) * total;
  for (let i = 0; i < candidates.length; i += 1) {
    threshold -= weights[i];
    if (threshold <= 0) return candidates[i];
  }
  return candidates[candidates.length - 1];
}

/* -------------------------------------------------------------------------- */
/* 1. 货币预设、稀有度与商品分类元数据                                            */
/* -------------------------------------------------------------------------- */

export const CURRENCY_PRESETS = {
  gold: {
    id: 'gold',
    label: '奇幻冒险 · 金币',
    currencyName: '金币',
    currencySymbol: 'G',
    tokenName: '命运徽章',
  },
  credits: {
    id: 'credits',
    label: '赛博科幻 · 信用点',
    currencyName: '信用点',
    currencySymbol: 'CR',
    tokenName: '黑客密匙',
  },
  samsara: {
    id: 'samsara',
    label: '无限流 · 轮回点',
    currencyName: '轮回点',
    currencySymbol: 'SP',
    tokenName: '支线剧情徽章',
  },
  spirit_stone: {
    id: 'spirit_stone',
    label: '东方修行 · 灵石',
    currencyName: '灵石',
    currencySymbol: '灵石',
    tokenName: '天机玉简',
  },
  silver: {
    id: 'silver',
    label: '近代悬疑 · 银元',
    currencyName: '银元',
    currencySymbol: '银元',
    tokenName: '密社印章',
  },
};

export const RARITY_META = {
  common: { id: 'common', label: '普通', badge: '普通', priceMult: 1.0, shopWeight: 44 },
  rare: { id: 'rare', label: '精良', badge: '精良', priceMult: 1.8, shopWeight: 31 },
  epic: { id: 'epic', label: '史诗', badge: '史诗', priceMult: 3.2, shopWeight: 15 },
  legendary: { id: 'legendary', label: '传说', badge: '传说', priceMult: 5.5, shopWeight: 5 },
  cursed: { id: 'cursed', label: '诡谲', badge: '诅咒/诡谲', priceMult: 2.0, shopWeight: 5 },
};

export const ITEM_CATEGORY_META = {
  consumable: { id: 'consumable', label: '补给消耗品', desc: '即用型恢复药剂、战术投掷物、刷新信物、搜救信标与一次性增益补给' },
  equipment: { id: 'equipment', label: '武器防具装备', desc: '穿戴后常驻提供对应技能检定加成的兵器、护甲与奇巧工具' },
  skillbook: { id: 'skillbook', label: '技能秘籍书', desc: '研读后直接提升对应技能等级或获得自由技能点' },
  mystery_pack: { id: 'mystery_pack', label: '随机盲盒卡包', desc: '购买即开包抽取奇物卡、能力卡、身份契约或宿命扑克' },
};

export const SHOP_CONDITION_TRIGGERS = ['act_advance', 'boss_phase', 'clue_milestone', 'bond_stage_up'];

export const DEFAULT_SHOP_RULES = Object.freeze({
  perCharacterShops: true,
  cooldownTurns: 4,
  autoRefreshEveryDays: 3,
  refreshOnCardGain: true,
  refreshByItemOrCondition: true,
  conditionTriggers: Object.freeze(['act_advance', 'boss_phase', 'clue_milestone', 'bond_stage_up']),
  allowGoldRefreshAfterCooldown: true,
});

export function normalizeShopRules(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const rawTriggers = Array.isArray(src.conditionTriggers)
    ? src.conditionTriggers.filter((t) => SHOP_CONDITION_TRIGGERS.includes(t))
    : SHOP_CONDITION_TRIGGERS.slice();
  return {
    perCharacterShops: typeof src.perCharacterShops === 'boolean' ? src.perCharacterShops : true,
    cooldownTurns: Number.isFinite(Number(src.cooldownTurns)) ? clamp(Math.trunc(Number(src.cooldownTurns)), 0, 30) : 4,
    autoRefreshEveryDays: Number.isFinite(Number(src.autoRefreshEveryDays))
      ? clamp(Math.trunc(Number(src.autoRefreshEveryDays)), 0, 30)
      : 3,
    refreshOnCardGain: typeof src.refreshOnCardGain === 'boolean' ? src.refreshOnCardGain : true,
    refreshByItemOrCondition: typeof src.refreshByItemOrCondition === 'boolean' ? src.refreshByItemOrCondition : true,
    conditionTriggers: rawTriggers,
    allowGoldRefreshAfterCooldown: typeof src.allowGoldRefreshAfterCooldown === 'boolean'
      ? src.allowGoldRefreshAfterCooldown
      : true,
  };
}

function getEffectiveShopRules(state) {
  return normalizeShopRules(state && state.directorConfig && state.directorConfig.shopRules);
}

/* -------------------------------------------------------------------------- */
/* 2. 6 大系 18 项具体通用技能树定义（支持 worldFramework 动态覆盖）              */
/* -------------------------------------------------------------------------- */

export const SKILL_CATEGORIES = [
  { id: 'combat', label: '战斗武艺' },
  { id: 'investigation', label: '调查洞察' },
  { id: 'social', label: '社交博弈' },
  { id: 'stealth_craft', label: '潜行技艺' },
  { id: 'arcane_tech', label: '超凡科技' },
  { id: 'survival_luck', label: '生存气运' },
];

export const SKILL_CATALOG = [
  // 1) combat
  {
    id: 'melee',
    name: '近战搏击',
    category: 'combat',
    categoryLabel: '战斗武艺',
    description: '刀剑兵刃、拳脚擒拿与贴身格斗对抗。',
    keywords: ['近战', '搏击', '格斗', '挥砍', '剑', '刀', '拳', '擒拿', '劈', '刺', '肉搏'],
    milestones: {
      3: '破势追击：近战检定自然骰面 ≥ 19 即视为大成功突破',
      5: '无双乱舞：近战检定额外再获 +1 宗师气势，大成功可顺势震慑周围次要敌手',
    },
  },
  {
    id: 'ranged',
    name: '远程射击',
    category: 'combat',
    categoryLabel: '战斗武艺',
    description: '枪械、弓弩、飞掷暗器与远距离精准狙击。',
    keywords: ['远程', '射击', '开枪', '弓', '弩', '狙击', '投掷', '瞄准', '弹道', '枪法'],
    milestones: {
      3: '鹰眼锁定：无视轻度掩体与远距离环境干扰',
      5: '致命狙击：远程检定大成功时直接击穿护甲或破坏敌方关键部件',
    },
  },
  {
    id: 'defense',
    name: '守御闪避',
    category: 'combat',
    categoryLabel: '战斗武艺',
    description: '格挡招架、翻滚腾挪、护卫同伴与危机反应。',
    keywords: ['守御', '闪避', '防御', '格挡', '招架', '躲避', '反应', '护卫', '掩护', '脱险'],
    milestones: {
      3: '卸力化劲：受击防御检定即使失利也可减免半数冲击代价',
      5: '绝对守御：每幕首次遭遇致命重创时自动偏转要害',
    },
  },

  // 2) investigation
  {
    id: 'perception',
    name: '侦查感知',
    category: 'investigation',
    categoryLabel: '调查洞察',
    canVerifySheet: true,
    description: '搜索现场细节、察觉伏击暗哨、捕捉微弱声光异动与人物微表情破绽。',
    keywords: ['侦查', '感知', '观察', '搜索', '察觉', '警戒', '聆听', '搜寻', '眼力', '审视'],
    milestones: {
      3: '微迹捕捉：自动识破常规暗门、脚印与浅层埋伏征兆',
      5: '全景直觉：洞穿幻象伪装，更容易锁定隐藏线索与敌人破绽',
    },
  },
  {
    id: 'lore',
    name: '学识秘闻',
    category: 'investigation',
    categoryLabel: '调查洞察',
    canVerifySheet: true,
    description: '历史典籍、民俗禁忌、异界法则与前沿科学常识。',
    keywords: ['学识', '秘闻', '历史', '知识', '古籍', '典籍', '考据', '民俗', '文献', '辨识'],
    milestones: {
      3: '博古通今：可解读残缺古文字、加密符号与罕见流派来历',
      5: '真名破译：检定成功时可额外洞悉怪物或幕后 Boss 的一条机制情报',
    },
  },
  {
    id: 'deduction',
    name: '逻辑推理',
    category: 'investigation',
    categoryLabel: '调查洞察',
    canVerifySheet: true,
    description: '串联矛盾证词、还原案发时间线、测谎识破伪装与布局陷阱。',
    keywords: ['逻辑', '推理', '分析', '推演', '破案', '判断', '解谜', '线索', '时间线', '洞察'],
    milestones: {
      3: '抽丝剥茧：将两条关联线索拼接时可推导出隐藏支线方向',
      5: '思维宫殿：高压迷局中可直接锁定伪证漏洞与幕后主使动机',
    },
  },

  // 3) social
  {
    id: 'persuasion',
    name: '说服交涉',
    category: 'social',
    categoryLabel: '社交博弈',
    description: '谈判结盟、化解干戈、争取派系支持与鼓舞人心。',
    keywords: ['说服', '交涉', '谈判', '劝说', '安抚', '外交', '结盟', '请求', '沟通', '游说'],
    milestones: {
      3: '诚挚共鸣：中立 NPC 更容易放下戒心并给出实质支援',
      5: '一言九鼎：关键交涉成功时可动摇敌对阵营次要人物倒戈相助',
    },
  },
  {
    id: 'deception',
    name: '欺瞒话术',
    category: 'social',
    categoryLabel: '社交博弈',
    description: '伪装身份、编造谎言、转移视线与心理诱导。',
    keywords: ['欺瞒', '话术', '欺骗', '伪装', '撒谎', '忽悠', '易容', '诈术', '掩饰', '套话'],
    milestones: {
      3: '面不改色：谎言出现小破绽时获得一次即兴圆场补救余地',
      5: '千面诡辩：精心编织的假身份极难被常规盘查与测谎识破',
    },
  },
  {
    id: 'intimidation',
    name: '威慑气场',
    category: 'social',
    categoryLabel: '社交博弈',
    description: '气势压迫、审讯逼问、喝退宵小与高压对峙。',
    keywords: ['威慑', '气场', '恐吓', '审讯', '逼问', '震慑', '威压', '喝退', '施压'],
    milestones: {
      3: '寒芒夺魄：正面威慑成功可直接令杂兵丧失斗志让开道路',
      5: '王者威压：对峙检定大成功时迫使强敌失态暴露致命弱点',
    },
  },

  // 4) stealth_craft
  {
    id: 'stealth',
    name: '潜行匿踪',
    category: 'stealth_craft',
    categoryLabel: '潜行技艺',
    description: '隐匿气息、尾随跟踪、潜入禁区与暗处脱身。',
    keywords: ['潜行', '匿踪', '隐匿', '潜入', '尾随', '跟踪', '悄悄', '躲藏', '暗影'],
    milestones: {
      3: '夜行无声：昏暗或嘈杂环境中潜行不易触发外围警戒',
      5: '幻影随形：脱离视线即可迅速清除追兵锁定状态',
    },
  },
  {
    id: 'sleight',
    name: '巧手开锁',
    category: 'stealth_craft',
    categoryLabel: '潜行技艺',
    description: '撬锁破障、拆除机关陷阱、妙手摘取与精密装配。',
    keywords: ['巧手', '开锁', '撬锁', '机关', '陷阱', '拆除', '偷窃', '手法', '装配', '解锁'],
    milestones: {
      3: '精密拆解：解除常规机械锁与触发式陷阱时不留痕迹',
      5: '神乎其技：可在瞬息交错间摘取目标随身信物或逆转机关归属',
    },
  },
  {
    id: 'medicine',
    name: '急救医术',
    category: 'stealth_craft',
    categoryLabel: '潜行技艺',
    description: '战地包扎、药理毒理辨识、伤势调理与外科救治。',
    keywords: ['急救', '医术', '医疗', '治疗', '包扎', '解毒', '药理', '救治', '诊断', '验尸'],
    milestones: {
      3: '战地妙手：使用治疗补给或实施急救时额外恢复 +2 生命',
      5: '起死回生：可稳住濒死伤员并彻底拔除顽固毒素或侵蚀状态',
    },
  },

  // 5) arcane_tech
  {
    id: 'arcane',
    name: '超凡灵能',
    category: 'arcane_tech',
    categoryLabel: '超凡科技',
    canVerifySheet: true,
    description: '法术仪式、灵力操控、灵视读心术与超自然共鸣。',
    keywords: ['超凡', '灵能', '法术', '奥术', '魔法', '阵法', '仪式', '内力', '真气', '异能', '施法'],
    milestones: {
      3: '灵脉共鸣：敏锐感知超自然波动，施展秘术更稳健',
      5: '法则干涉：超凡检定大成功时可改写局部场域环境为己方造势',
    },
  },
  {
    id: 'hacking',
    name: '机械黑客',
    category: 'arcane_tech',
    categoryLabel: '超凡科技',
    description: '网络入侵、电子门禁破译、载具驾驶与机械义体改造。',
    keywords: ['机械', '黑客', '入侵', '终端', '电脑', '破译', '驾驶', '工程', '电子', '无人机', '维修'],
    milestones: {
      3: '协议接管：快速旁路电子门禁、监控探头与加密通讯',
      5: '幽灵主宰：可反制敌方自动化武装或植入伪造管理权限',
    },
  },
  {
    id: 'willpower',
    name: '心智壁垒',
    category: 'arcane_tech',
    categoryLabel: '超凡科技',
    canVerifySheet: true,
    description: '抵御精神污染、恐惧幻觉、催眠魅惑并反制心智欺瞒。',
    keywords: ['心智', '壁垒', '意志', '理智', '精神', '定力', '抵抗', '抗压', '清醒', '冥想'],
    milestones: {
      3: '心如止水：面对惊悚异象与魅惑低语时稳固心神',
      5: '不灭心灯：绝境下免疫心智崩溃，并可反震精神窥探者',
    },
  },

  // 6) survival_luck
  {
    id: 'survival',
    name: '荒野求生',
    category: 'survival_luck',
    categoryLabel: '生存气运',
    description: '极端天象跋涉、寻水觅食、追踪猎物与体能耐力。',
    keywords: ['荒野', '求生', '生存', '跋涉', '体能', '耐力', '攀爬', '游泳', '追踪', '露营'],
    milestones: {
      3: '风餐露宿：恶劣天象与险恶地形下不易累积疲劳减值',
      5: '万境适应：在绝地险境中反能借助地利转化为战术优势',
    },
  },
  {
    id: 'appraisal',
    name: '鉴宝交易',
    category: 'survival_luck',
    categoryLabel: '生存气运',
    canVerifySheet: true,
    description: '辨别奇物真伪、搜身验物识破藏私、看穿诅咒代价与黑市议价。',
    keywords: ['鉴宝', '交易', '鉴定', '讨价', '议价', '商贸', '估价', '搜刮', '寻宝'],
    milestones: {
      3: '慧眼识珠：商店购物额外享受 9 折议价优惠，并可看穿伪劣陷阱',
      5: '点石成金：商店享受 85 折优惠，搜刮与开盲盒更易获高阶奇珍',
    },
  },
  {
    id: 'fortune',
    name: '幸运直觉',
    category: 'survival_luck',
    categoryLabel: '生存气运',
    description: '冥冥之中的第六感、绝处逢生机缘与赌局气运。',
    keywords: ['幸运', '直觉', '气运', '运气', '赌博', '机缘', '祈祷', '宿命', '盲猜'],
    milestones: {
      3: '逢凶化吉：随机突发事件更易导向奇遇机缘与游商刷新',
      5: '天命眷顾：任何提高大失败范围的诅咒对你无效（仅自然 1 算大失败）',
    },
  },
];

/* -------------------------------------------------------------------------- */
/* 3. 54 件全品类跨题材主商品图鉴 (ITEM_CATALOG，含召回与复活专属圣物)           */
/* -------------------------------------------------------------------------- */

export const ITEM_CATALOG = [
  // ---- A. 补给消耗品 (consumable: 17) ----
  {
    tplId: 'cons-heal-potion',
    name: '应急治疗药剂',
    category: 'consumable',
    rarity: 'common',
    price: 25,
    consumable: true,
    rollBonus: 0,
    targetSkills: [],
    effect: { hpDelta: 4 },
    effectText: '饮用后立即恢复 4 点生命值。',
  },
  {
    tplId: 'cons-spirit-ration',
    name: '高能灵能补给',
    category: 'consumable',
    rarity: 'common',
    price: 25,
    consumable: true,
    rollBonus: 0,
    targetSkills: [],
    effect: { qiDelta: 3 },
    effectText: '服用后立即恢复 3 点精力/灵力。',
  },
  {
    tplId: 'cons-camp-feast',
    name: '行商风味热餐',
    category: 'consumable',
    rarity: 'common',
    price: 35,
    consumable: true,
    rollBonus: 0,
    targetSkills: [],
    effect: { hpDelta: 3, qiDelta: 2 },
    effectText: '热腾腾的营地补给，恢复 3 点生命与 2 点精力。',
  },
  {
    tplId: 'cons-smoke-bomb',
    name: '战术烟雾弹',
    category: 'consumable',
    rarity: 'common',
    price: 30,
    consumable: true,
    rollBonus: 2,
    targetSkills: ['stealth', 'defense'],
    effect: { nextRollBonus: 2, targetSkills: ['stealth', 'defense'] },
    effectText: '拉环释放浓烟，使下一次潜行或守御闪避检定 +2。',
  },
  {
    tplId: 'cons-adrenaline',
    name: '肾上腺素针剂',
    category: 'consumable',
    rarity: 'rare',
    price: 55,
    consumable: true,
    rollBonus: 2,
    targetSkills: ['melee', 'ranged', 'defense'],
    effect: { hpDelta: 3, nextRollBonus: 2, targetSkills: ['melee', 'ranged', 'defense'] },
    effectText: '立即恢复 3 点生命，并使下一次战斗检定 +2。',
  },
  {
    tplId: 'cons-lucky-clover',
    name: '幸运四叶草标本',
    category: 'consumable',
    rarity: 'rare',
    price: 60,
    consumable: true,
    rollBonus: 0,
    targetSkills: ['fortune'],
    effect: { fateRerollDelta: 1 },
    effectText: '捏碎祈愿后立即恢复 1 点【命运重投点】。',
  },
  {
    tplId: 'cons-holy-water',
    name: '解咒净灵圣水',
    category: 'consumable',
    rarity: 'rare',
    price: 50,
    consumable: true,
    rollBonus: 0,
    targetSkills: ['willpower'],
    effect: { hpDelta: 2, clearConditions: true },
    effectText: '净化全队诅咒/负面异常状态，并恢复主角 2 点生命。',
  },
  {
    tplId: 'cons-truth-incense',
    name: '微光真言熏香',
    category: 'consumable',
    rarity: 'rare',
    price: 60,
    consumable: true,
    rollBonus: 3,
    targetSkills: ['persuasion', 'intimidation', 'deduction'],
    effect: { nextRollBonus: 3, targetSkills: ['persuasion', 'intimidation', 'deduction'] },
    effectText: '松弛紧绷防线，下一次社交交涉或推理审讯检定 +3。',
  },
  {
    tplId: 'cons-overclock-cell',
    name: '超频灵能电池',
    category: 'consumable',
    rarity: 'rare',
    price: 55,
    consumable: true,
    rollBonus: 2,
    targetSkills: ['arcane', 'hacking'],
    effect: { qiDelta: 4, nextRollBonus: 2, targetSkills: ['arcane', 'hacking'] },
    effectText: '恢复 4 点精力，并使下一次超凡灵能或黑客检定 +2。',
  },
  {
    tplId: 'cons-clairvoyance-drop',
    name: '明视之瞳滴剂',
    category: 'consumable',
    rarity: 'epic',
    price: 95,
    consumable: true,
    rollBonus: 3,
    targetSkills: ['perception', 'lore', 'deduction'],
    effect: { nextRollBonus: 3, targetSkills: ['perception', 'lore', 'deduction'] },
    effectText: '视觉与思维敏锐度倍增，下一次调查类检定 +3。',
  },
  {
    tplId: 'cons-memory-shard',
    name: '先驱记忆结晶',
    category: 'consumable',
    rarity: 'epic',
    price: 100,
    consumable: true,
    rollBonus: 0,
    targetSkills: [],
    effect: { xpDelta: 55 },
    effectText: '汲取历战者感悟，立即获得 55 点角色经验值。',
  },
  {
    tplId: 'cons-decoy-puppet',
    name: '替身机关木偶',
    category: 'consumable',
    rarity: 'epic',
    price: 115,
    consumable: true,
    rollBonus: 2,
    targetSkills: ['defense', 'stealth'],
    effect: { hpDelta: 5, grantTag: '替身护佑', nextRollBonus: 2 },
    effectText: '恢复 5 点生命，附加「替身护佑」标记并使下次检定 +2。',
  },
  {
    tplId: 'cons-refresh-voucher',
    name: '行商刷新令',
    category: 'consumable',
    rarity: 'rare',
    price: 35,
    consumable: true,
    rollBonus: 0,
    targetSkills: ['appraisal'],
    effect: { grantShopRefreshCharge: 1 },
    effectText: '黑市引路信物：立即为指定角色专属商店解锁 1 次免冷却补货刷新机会（或直接作为刷新券消耗）！',
  },
  {
    tplId: 'cons-rescue-flare',
    name: '紧急搜救联络信标',
    category: 'consumable',
    rarity: 'epic',
    price: 110,
    consumable: true,
    rollBonus: 0,
    targetSkills: ['survival'],
    effect: { recallMiaAlly: true },
    effectText: '向失踪暂离或重伤退场（mia_exited / incapacitated）的同伴发送接应坐标，将其召回归队！',
  },
  {
    tplId: 'cons-soul-return-elixir',
    name: '返魂重构圣契',
    category: 'consumable',
    rarity: 'legendary',
    price: 260,
    consumable: true,
    requiresDeadRevivalLaw: true,
    rollBonus: 0,
    targetSkills: ['arcane'],
    effect: { reviveDeadAlly: true },
    effectText: '仅限超凡复苏或中枢兑换法则生效：逆转生死法则，复活一名已陨落同伴（现实无复活法则下禁用）！',
  },
  {
    tplId: 'cons-blood-draught',
    name: '猩红狂暴秘药',
    category: 'consumable',
    rarity: 'cursed',
    price: 45,
    consumable: true,
    rollBonus: 5,
    targetSkills: ['melee', 'intimidation'],
    effect: { hpDelta: -2, nextRollBonus: 5 },
    effectText: '诡谲秘药：损耗 2 点生命，换取下一次检定 +5 狂暴加成！',
  },
  {
    tplId: 'cons-phoenix-ash',
    name: '涅槃火羽圣灰',
    category: 'consumable',
    rarity: 'legendary',
    price: 210,
    consumable: true,
    rollBonus: 0,
    targetSkills: [],
    effect: { hpDelta: 10, qiDelta: 5, clearConditions: true },
    effectText: '传说级救命圣物：恢复 10 点生命、5 点精力并清除所有异常状态。',
  },
  {
    tplId: 'cons-time-sand',
    name: '逆时沙漏微粒',
    category: 'consumable',
    rarity: 'legendary',
    price: 230,
    consumable: true,
    rollBonus: 0,
    targetSkills: ['fortune'],
    effect: { fateRerollDelta: 2, tokenDelta: 1 },
    effectText: '拨回命运指针：恢复 2 点命运重投点，并获 1 枚命运徽章。',
  },

  // ---- B. 武器防具装备 (equipment: 16) ----
  {
    tplId: 'eq-steel-blade',
    name: '精钢制式兵刃',
    category: 'equipment',
    rarity: 'common',
    price: 60,
    equipSlot: 'weapon',
    consumable: false,
    rollBonus: 1,
    targetSkills: ['melee'],
    effectText: '装备后：近战搏击检定常驻 +1。',
  },
  {
    tplId: 'eq-tactical-vest',
    name: '轻型复合护甲',
    category: 'equipment',
    rarity: 'common',
    price: 65,
    equipSlot: 'armor',
    consumable: false,
    rollBonus: 1,
    targetSkills: ['defense', 'survival'],
    effectText: '装备后：守御闪避与荒野求生检定常驻 +1。',
  },
  {
    tplId: 'eq-lockpick-kit',
    name: '精密万能工具组',
    category: 'equipment',
    rarity: 'common',
    price: 55,
    equipSlot: 'tool',
    consumable: false,
    rollBonus: 1,
    targetSkills: ['sleight', 'hacking'],
    effectText: '装备后：巧手开锁与机械黑客检定常驻 +1。',
  },
  {
    tplId: 'eq-med-kit',
    name: '便携战地医疗箱',
    category: 'equipment',
    rarity: 'common',
    price: 55,
    equipSlot: 'tool',
    consumable: false,
    rollBonus: 1,
    targetSkills: ['medicine'],
    effectText: '装备后：急救医术检定常驻 +1。',
  },
  {
    tplId: 'eq-optical-cloak',
    name: '光学迷彩斗篷',
    category: 'equipment',
    rarity: 'rare',
    price: 130,
    equipSlot: 'armor',
    consumable: false,
    rollBonus: 2,
    targetSkills: ['stealth', 'defense'],
    effectText: '装备后：潜行匿踪与守御闪避检定常驻 +2。',
  },
  {
    tplId: 'eq-silver-revolver',
    name: '破魔雕纹银铳',
    category: 'equipment',
    rarity: 'rare',
    price: 140,
    equipSlot: 'weapon',
    consumable: false,
    rollBonus: 2,
    targetSkills: ['ranged', 'arcane'],
    effectText: '装备后：远程射击与超凡灵能检定常驻 +2。',
  },
  {
    tplId: 'eq-rune-amulet',
    name: '古符文护心符',
    category: 'equipment',
    rarity: 'rare',
    price: 125,
    equipSlot: 'accessory',
    consumable: false,
    rollBonus: 2,
    targetSkills: ['willpower', 'arcane'],
    effectText: '装备后：心智壁垒与超凡灵能检定常驻 +2。',
  },
  {
    tplId: 'eq-jade-tongue-ring',
    name: '巧言翡翠指环',
    category: 'equipment',
    rarity: 'rare',
    price: 120,
    equipSlot: 'accessory',
    consumable: false,
    rollBonus: 2,
    targetSkills: ['persuasion', 'deception'],
    effectText: '装备后：说服交涉与欺瞒话术检定常驻 +2。',
  },
  {
    tplId: 'eq-truesight-monocle',
    name: '真视单眼镜',
    category: 'equipment',
    rarity: 'epic',
    price: 195,
    equipSlot: 'tool',
    consumable: false,
    rollBonus: 2,
    targetSkills: ['perception', 'deduction', 'appraisal'],
    effectText: '装备后：侦查感知、逻辑推理与鉴宝交易检定常驻 +2。',
  },
  {
    tplId: 'eq-neural-accel',
    name: '神经反射加速器',
    category: 'equipment',
    rarity: 'epic',
    price: 210,
    equipSlot: 'accessory',
    consumable: false,
    rollBonus: 2,
    targetSkills: ['melee', 'ranged', 'sleight'],
    effectText: '装备后：近战搏击、远程射击与巧手开锁检定常驻 +2。',
  },
  {
    tplId: 'eq-spatial-pack',
    name: '折叠次元行囊',
    category: 'equipment',
    rarity: 'epic',
    price: 185,
    equipSlot: 'tool',
    consumable: false,
    rollBonus: 2,
    targetSkills: ['survival', 'appraisal', 'fortune'],
    effectText: '装备后：荒野求生、鉴宝交易与幸运直觉检定常驻 +2。',
  },
  {
    tplId: 'eq-quantum-deck',
    name: '深渊量子接入仓',
    category: 'equipment',
    rarity: 'epic',
    price: 220,
    equipSlot: 'tool',
    consumable: false,
    rollBonus: 3,
    targetSkills: ['hacking', 'lore'],
    effectText: '装备后：机械黑客与学识秘闻检定常驻 +3。',
  },
  {
    tplId: 'eq-whisper-mask',
    name: '无面千幻假面',
    category: 'equipment',
    rarity: 'cursed',
    price: 150,
    equipSlot: 'accessory',
    consumable: false,
    rollBonus: 3,
    targetSkills: ['deception', 'stealth', 'intimidation'],
    effectText: '诡谲遗物：欺瞒、潜行与威慑检定常驻 +3，散发莫名寒意。',
  },
  {
    tplId: 'eq-gambler-dice',
    name: '灌铅宿命骨骰',
    category: 'equipment',
    rarity: 'cursed',
    price: 140,
    equipSlot: 'accessory',
    consumable: false,
    rollBonus: 3,
    targetSkills: ['fortune', 'sleight'],
    effectText: '诡谲奇物：幸运直觉与巧手开锁检定常驻 +3。',
  },
  {
    tplId: 'eq-aegis-coat',
    name: '星辰守望大衣',
    category: 'equipment',
    rarity: 'legendary',
    price: 340,
    equipSlot: 'armor',
    consumable: false,
    rollBonus: 3,
    targetSkills: ['defense', 'willpower', 'survival'],
    effectText: '传说防具：守御闪避、心智壁垒与荒野求生检定常驻 +3。',
  },
  {
    tplId: 'eq-astral-edge',
    name: '裂界星陨战刃',
    category: 'equipment',
    rarity: 'legendary',
    price: 360,
    equipSlot: 'weapon',
    consumable: false,
    rollBonus: 3,
    targetSkills: ['melee', 'intimidation', 'arcane'],
    effectText: '传说神兵：近战搏击、威慑气场与超凡灵能检定常驻 +3。',
  },

  // ---- C. 技能秘籍书 (skillbook: 13) ----
  {
    tplId: 'book-melee-manual',
    name: '《破军格斗心得》',
    category: 'skillbook',
    rarity: 'rare',
    price: 90,
    consumable: true,
    rollBonus: 0,
    targetSkills: ['melee'],
    effect: { grantSkillLevel: 'melee' },
    effectText: '研读后【近战搏击】等级 +1（若已满级则转为 +1 自由技能点）。',
  },
  {
    tplId: 'book-marksmanship',
    name: '《弹道与呼吸法》',
    category: 'skillbook',
    rarity: 'rare',
    price: 90,
    consumable: true,
    rollBonus: 0,
    targetSkills: ['ranged'],
    effect: { grantSkillLevel: 'ranged' },
    effectText: '研读后【远程射击】等级 +1（若已满级则转为 +1 自由技能点）。',
  },
  {
    tplId: 'book-stealth-scroll',
    name: '《夜行潜踪秘卷》',
    category: 'skillbook',
    rarity: 'rare',
    price: 90,
    consumable: true,
    rollBonus: 0,
    targetSkills: ['stealth'],
    effect: { grantSkillLevel: 'stealth' },
    effectText: '研读后【潜行匿踪】等级 +1（若已满级则转为 +1 自由技能点）。',
  },
  {
    tplId: 'book-rhetoric-guide',
    name: '《交涉话术指南》',
    category: 'skillbook',
    rarity: 'rare',
    price: 90,
    consumable: true,
    rollBonus: 0,
    targetSkills: ['persuasion'],
    effect: { grantSkillLevel: 'persuasion' },
    effectText: '研读后【说服交涉】等级 +1（若已满级则转为 +1 自由技能点）。',
  },
  {
    tplId: 'book-hacker-chip',
    name: '《神经黑客攻防芯片》',
    category: 'skillbook',
    rarity: 'rare',
    price: 95,
    consumable: true,
    rollBonus: 0,
    targetSkills: ['hacking'],
    effect: { grantSkillLevel: 'hacking' },
    effectText: '接入后【机械黑客】等级 +1（若已满级则转为 +1 自由技能点）。',
  },
  {
    tplId: 'book-arcane-notes',
    name: '《以太奥术手札》',
    category: 'skillbook',
    rarity: 'rare',
    price: 95,
    consumable: true,
    rollBonus: 0,
    targetSkills: ['arcane'],
    effect: { grantSkillLevel: 'arcane' },
    effectText: '研读后【超凡灵能】等级 +1（若已满级则转为 +1 自由技能点）。',
  },
  {
    tplId: 'book-detective-codex',
    name: '《现场痕迹推理录》',
    category: 'skillbook',
    rarity: 'rare',
    price: 90,
    consumable: true,
    rollBonus: 0,
    targetSkills: ['deduction'],
    effect: { grantSkillLevel: 'deduction' },
    effectText: '研读后【逻辑推理】等级 +1（若已满级则转为 +1 自由技能点）。',
  },
  {
    tplId: 'book-locksmith-atlas',
    name: '《精密机关图谱》',
    category: 'skillbook',
    rarity: 'rare',
    price: 85,
    consumable: true,
    rollBonus: 0,
    targetSkills: ['sleight'],
    effect: { grantSkillLevel: 'sleight' },
    effectText: '研读后【巧手开锁】等级 +1（若已满级则转为 +1 自由技能点）。',
  },
  {
    tplId: 'book-field-surgery',
    name: '《战地急救实录》',
    category: 'skillbook',
    rarity: 'rare',
    price: 85,
    consumable: true,
    rollBonus: 0,
    targetSkills: ['medicine'],
    effect: { grantSkillLevel: 'medicine' },
    effectText: '研读后【急救医术】等级 +1（若已满级则转为 +1 自由技能点）。',
  },
  {
    tplId: 'book-iron-will',
    name: '《冥想与心智壁垒》',
    category: 'skillbook',
    rarity: 'rare',
    price: 90,
    consumable: true,
    rollBonus: 0,
    targetSkills: ['willpower'],
    effect: { grantSkillLevel: 'willpower' },
    effectText: '研读后【心智壁垒】等级 +1（若已满级则转为 +1 自由技能点）。',
  },
  {
    tplId: 'book-merchant-ledger',
    name: '《奇货鉴宝暗语录》',
    category: 'skillbook',
    rarity: 'rare',
    price: 85,
    consumable: true,
    rollBonus: 0,
    targetSkills: ['appraisal'],
    effect: { grantSkillLevel: 'appraisal' },
    effectText: '研读后【鉴宝交易】等级 +1（若已满级则转为 +1 自由技能点）。',
  },
  {
    tplId: 'book-omni-scroll',
    name: '《万象悟道残卷》',
    category: 'skillbook',
    rarity: 'epic',
    price: 165,
    consumable: true,
    rollBonus: 0,
    targetSkills: [],
    effect: { grantSkillPoints: 1 },
    effectText: '参悟后直接获得 +1 自由可用技能点，可任意分配！',
  },
  {
    tplId: 'book-grandmaster-codex',
    name: '《宗师传承秘典》',
    category: 'skillbook',
    rarity: 'legendary',
    price: 300,
    consumable: true,
    rollBonus: 0,
    targetSkills: [],
    effect: { grantSkillPoints: 2, xpDelta: 50 },
    effectText: '传说秘典：直接获得 +2 自由技能点与 50 点角色经验！',
  },

  // ---- D. 随机盲盒卡包 (mystery_pack: 8) ----
  {
    tplId: 'pack-item-blindbox',
    name: '奇物道具卡盲盒',
    category: 'mystery_pack',
    rarity: 'common',
    price: 45,
    consumable: true,
    rollBonus: 0,
    targetSkills: [],
    effect: { packDraws: [{ deck: 'item', count: 1 }] },
    effectText: '购买即开包：随机抽取 1 张【奇物/道具卡】入库！',
  },
  {
    tplId: 'pack-fortune-pouch',
    name: '行商招财福袋',
    category: 'mystery_pack',
    rarity: 'common',
    price: 40,
    consumable: true,
    rollBonus: 0,
    targetSkills: [],
    effect: { packDraws: [{ deck: 'ability', count: 1 }], bonusGoldRange: [15, 75] },
    effectText: '购买即开包：抽取 1 张【能力卡】并随机返还 15~75 货币彩头！',
  },
  {
    tplId: 'pack-ability-booster',
    name: '战术能力卡补充包',
    category: 'mystery_pack',
    rarity: 'rare',
    price: 70,
    consumable: true,
    rollBonus: 0,
    targetSkills: [],
    effect: { packDraws: [{ deck: 'ability', count: 2 }] },
    effectText: '购买即开包：连抽 2 张【能力/战术卡】加入手牌，随时助推检定！',
  },
  {
    tplId: 'pack-poker-fate-box',
    name: '宿命王牌魔术匣',
    category: 'mystery_pack',
    rarity: 'rare',
    price: 60,
    consumable: true,
    rollBonus: 0,
    targetSkills: [],
    effect: { packPokerCount: 3, fateRerollDelta: 1 },
    effectText: '购买即开包：连抽 3 张宿命扑克牌组合牌型，并恢复 1 点命运重投点！',
  },
  {
    tplId: 'pack-identity-contract',
    name: '身份觉醒契约卷',
    category: 'mystery_pack',
    rarity: 'epic',
    price: 120,
    consumable: true,
    rollBonus: 0,
    targetSkills: [],
    effect: { packDraws: [{ deck: 'identity', count: 1 }] },
    effectText: '购买即开包：抽取 1 张【身份卡】，可激活专属被动特质与技能加成！',
  },
  {
    tplId: 'pack-cursed-relinquary',
    name: '禁忌黑市盲匣',
    category: 'mystery_pack',
    rarity: 'cursed',
    price: 80,
    consumable: true,
    rollBonus: 0,
    targetSkills: [],
    effect: { packDraws: [{ deck: 'item', count: 2 }] },
    effectText: '购买即开包：从黑市暗格连抽 2 张【奇物/道具卡】（可能开出禁忌遗物）！',
  },
  {
    tplId: 'pack-trinity-chest',
    name: '万界轮回补给箱',
    category: 'mystery_pack',
    rarity: 'epic',
    price: 160,
    consumable: true,
    rollBonus: 0,
    targetSkills: [],
    effect: {
      packDraws: [
        { deck: 'identity', count: 1 },
        { deck: 'ability', count: 1 },
        { deck: 'item', count: 1 },
      ],
    },
    effectText: '豪华三连开：一次集齐 1 张身份卡 + 1 张能力卡 + 1 张奇物卡！',
  },
  {
    tplId: 'pack-legend-vault',
    name: '中枢黄金荣耀宝匣',
    category: 'mystery_pack',
    rarity: 'legendary',
    price: 280,
    consumable: true,
    rollBonus: 0,
    targetSkills: [],
    effect: {
      packDraws: [
        { deck: 'identity', count: 1 },
        { deck: 'ability', count: 2 },
        { deck: 'item', count: 1 },
      ],
      grantSkillPoints: 1,
    },
    effectText: '传说至宝匣：开出身份卡×1、能力卡×2、奇物卡×1，再赠 +1 自由技能点！',
  },
];

/* -------------------------------------------------------------------------- */
/* 4. 三大跑团专用卡组 (身份卡 16 + 能力战术卡 20 + 奇物道具卡 20)                  */
/* -------------------------------------------------------------------------- */

export const IDENTITY_CARDS = [
  {
    tplId: 'id-exiled-noble',
    deck: 'identity',
    name: '流亡贵族',
    rarity: 'rare',
    trait: '落魄不失礼仪气度，熟悉上流权贵暗语与潜规则。',
    skillBonuses: { persuasion: 1, lore: 1 },
    grantGold: 40,
    effectText: '激活后：说服交涉 +1、学识秘闻 +1，并获 40 初始私房钱补贴。',
  },
  {
    tplId: 'id-shadow-hacker',
    deck: 'identity',
    name: '暗影黑客',
    rarity: 'rare',
    trait: '游走于数据深网与暗巷之间，擅长无痕渗透。',
    skillBonuses: { hacking: 1, stealth: 1 },
    effectText: '激活后：机械黑客 +1、潜行匿踪 +1。',
  },
  {
    tplId: 'id-occult-investigator',
    deck: 'identity',
    name: '诡秘调查员',
    rarity: 'rare',
    trait: '见惯不可名状异象，善于从蛛丝马迹拼凑真相。',
    skillBonuses: { perception: 1, deduction: 1 },
    effectText: '激活后：侦查感知 +1、逻辑推理 +1。',
  },
  {
    tplId: 'id-samsara-veteran',
    deck: 'identity',
    name: '无限流资深轮回者',
    rarity: 'epic',
    trait: '历经多重生死副本洗礼，深谙存活法则与支线博弈。',
    skillBonuses: { survival: 1, defense: 1 },
    grantTokens: 1,
    effectText: '激活后：荒野求生 +1、守御闪避 +1，额外获赠 1 枚命运徽章。',
  },
  {
    tplId: 'id-blackmarket-broker',
    deck: 'identity',
    name: '黑市掮客',
    rarity: 'epic',
    trait: '掌握地下流通渠道，万物皆有价码。',
    skillBonuses: { appraisal: 1, deception: 1 },
    discountRate: 0.88,
    effectText: '激活后：鉴宝交易 +1、欺瞒话术 +1，且商店购物享 88 折渠道特权。',
  },
  {
    tplId: 'id-pact-warlock',
    deck: 'identity',
    name: '契约术士',
    rarity: 'rare',
    trait: '与古老存在缔结微妙契约，灵觉异于常人。',
    skillBonuses: { arcane: 1, willpower: 1 },
    effectText: '激活后：超凡灵能 +1、心智壁垒 +1。',
  },
  {
    tplId: 'id-wandering-swordsman',
    deck: 'identity',
    name: '流浪剑客',
    rarity: 'rare',
    trait: '孤身仗剑天涯，出招干脆利落绝不拖泥带水。',
    skillBonuses: { melee: 2 },
    effectText: '激活后：近战搏击常驻 +2。',
  },
  {
    tplId: 'id-combat-medic',
    deck: 'identity',
    name: '战地军医',
    rarity: 'rare',
    trait: '硝烟中练就的稳健双手，救人亦能自保。',
    skillBonuses: { medicine: 2 },
    effectText: '激活后：急救医术常驻 +2。',
  },
  {
    tplId: 'id-clockwork-artisan',
    deck: 'identity',
    name: '机关工匠',
    rarity: 'common',
    trait: '痴迷齿轮与精密结构，任何锁具皆如积木。',
    skillBonuses: { sleight: 1, hacking: 1 },
    effectText: '激活后：巧手开锁 +1、机械黑客 +1。',
  },
  {
    tplId: 'id-bounty-hunter',
    deck: 'identity',
    name: '赏金猎人',
    rarity: 'rare',
    trait: '锁定目标绝不失手，眼神自带凛冽压迫感。',
    skillBonuses: { ranged: 1, intimidation: 1 },
    effectText: '激活后：远程射击 +1、威慑气场 +1。',
  },
  {
    tplId: 'id-folklore-scholar',
    deck: 'identity',
    name: '民俗学者',
    rarity: 'common',
    trait: '遍访古村遗迹，熟稔失传仪式与地方传说。',
    skillBonuses: { lore: 2 },
    effectText: '激活后：学识秘闻常驻 +2。',
  },
  {
    tplId: 'id-star-navigator',
    deck: 'identity',
    name: '星海领航员',
    rarity: 'rare',
    trait: '习惯在未知风暴中校准航向，危机嗅觉极准。',
    skillBonuses: { perception: 1, survival: 1 },
    effectText: '激活后：侦查感知 +1、荒野求生 +1。',
  },
  {
    tplId: 'id-phantom-magician',
    deck: 'identity',
    name: '欺诈魔术师',
    rarity: 'rare',
    trait: '聚光灯下的误导大师，真假尽在指尖翻转。',
    skillBonuses: { sleight: 1, deception: 1 },
    effectText: '激活后：巧手开锁 +1、欺瞒话术 +1。',
  },
  {
    tplId: 'id-night-watcher',
    deck: 'identity',
    name: '守夜人',
    rarity: 'common',
    trait: '长夜驻守边墙，练就钢铁般的耐性与定力。',
    skillBonuses: { defense: 1, willpower: 1 },
    effectText: '激活后：守御闪避 +1、心智壁垒 +1。',
  },
  {
    tplId: 'id-alchemy-apprentice',
    deck: 'identity',
    name: '炼金学徒',
    rarity: 'common',
    trait: '随身携带瓶瓶罐罐，兼具药理与神秘学底子。',
    skillBonuses: { arcane: 1, medicine: 1 },
    effectText: '激活后：超凡灵能 +1、急救医术 +1。',
  },
  {
    tplId: 'id-fated-gambler',
    deck: 'identity',
    name: '天命赌徒',
    rarity: 'legendary',
    trait: '越是悬崖边缘越能掷出奇迹点数，受气运偏爱。',
    skillBonuses: { fortune: 2 },
    grantFateReroll: 1,
    effectText: '激活后：幸运直觉常驻 +2，并立即获赠 1 点命运重投点！',
  },
];

export const ABILITY_CARDS = [
  {
    tplId: 'ab-first-strike',
    deck: 'ability',
    name: '先声夺人',
    rarity: 'common',
    rollMode: 'advantage',
    rollBonus: 1,
    dcDelta: 0,
    effectText: '打出后：本次检定获得【优势】（双骰取高）且总值 +1。',
  },
  {
    tplId: 'ab-fate-rewrite',
    deck: 'ability',
    name: '命运改写',
    rarity: 'rare',
    rollBonus: 4,
    dcDelta: 0,
    effectText: '打出后：本次检定总值直接 +4！',
  },
  {
    tplId: 'ab-flash-insight',
    deck: 'ability',
    name: '灵光一闪',
    rarity: 'rare',
    rollBonus: 0,
    dcDelta: -3,
    effectText: '打出后：寻获破局捷径，本次检定目标难度 DC 降低 3 点！',
  },
  {
    tplId: 'ab-desperate-counter',
    deck: 'ability',
    name: '绝境反击',
    rarity: 'rare',
    rollBonus: 3,
    dcDelta: 0,
    targetSkills: ['melee', 'ranged', 'defense'],
    effectText: '打出后：本次检定 +3（战斗交锋中成功可顺势反制敌手）。',
  },
  {
    tplId: 'ab-weakness-sight',
    deck: 'ability',
    name: '洞察弱点',
    rarity: 'epic',
    rollBonus: 3,
    dcDelta: 0,
    revealBossWeakness: true,
    effectText: '打出后：本次检定 +3；若检定成功且 Boss 允许破防，将揭示一条弱点！',
  },
  {
    tplId: 'ab-smoke-escape',
    deck: 'ability',
    name: '烟幕脱身',
    rarity: 'common',
    rollMode: 'advantage',
    rollBonus: 2,
    dcDelta: 0,
    effectText: '打出后：本次检定获得【优势】且总值 +2。',
  },
  {
    tplId: 'ab-silver-tongue',
    deck: 'ability',
    name: '巧舌如簧',
    rarity: 'common',
    rollBonus: 3,
    dcDelta: 0,
    targetSkills: ['persuasion', 'deception', 'intimidation'],
    effectText: '打出后：本次检定总值 +3（尤其契合社交话术交锋）。',
  },
  {
    tplId: 'ab-overload-burst',
    deck: 'ability',
    name: '超载爆发',
    rarity: 'epic',
    rollBonus: 5,
    dcDelta: 0,
    qiDelta: -1,
    effectText: '打出后：消耗 1 点精力，换取本次检定总值 +5 超强爆发！',
  },
  {
    tplId: 'ab-phantom-scapegoat',
    deck: 'ability',
    name: '替罪幻影',
    rarity: 'epic',
    rollBonus: 2,
    dcDelta: 0,
    preventFailConsequence: true,
    effectText: '打出后：本次检定 +2；即使失利也可化为【勉强成功】免除致命后果！',
  },
  {
    tplId: 'ab-double-down',
    deck: 'ability',
    name: '双倍押注',
    rarity: 'rare',
    rollBonus: 3,
    dcDelta: 0,
    onSuccessGold: 45,
    effectText: '打出后：本次检定 +3；若检定成功，额外赢得 45 货币彩金！',
  },
  {
    tplId: 'ab-calm-analysis',
    deck: 'ability',
    name: '冷静剖析',
    rarity: 'common',
    rollBonus: 2,
    dcDelta: -1,
    effectText: '打出后：本次检定 +2 且目标难度 DC -1。',
  },
  {
    tplId: 'ab-adrenaline-surge',
    deck: 'ability',
    name: '热血激涌',
    rarity: 'common',
    rollBonus: 2,
    dcDelta: 0,
    hpDelta: 2,
    effectText: '打出后：立即恢复 2 点生命，且本次检定 +2。',
  },
  {
    tplId: 'ab-lucky-ricochet',
    deck: 'ability',
    name: '幸运跳弹',
    rarity: 'rare',
    rollMode: 'advantage',
    rollBonus: 0,
    dcDelta: 0,
    fateRerollDelta: 1,
    effectText: '打出后：本次检定获得【优势】，并立即恢复 1 点命运重投点！',
  },
  {
    tplId: 'ab-team-synergy',
    deck: 'ability',
    name: '羁绊合击',
    rarity: 'rare',
    rollBonus: 3,
    dcDelta: -1,
    effectText: '打出后：借同伴呼应掩护，本次检定 +3 且目标 DC -1。',
  },
  {
    tplId: 'ab-shadow-ambush',
    deck: 'ability',
    name: '暗处奇袭',
    rarity: 'common',
    rollBonus: 3,
    dcDelta: 0,
    targetSkills: ['stealth', 'sleight', 'melee'],
    effectText: '打出后：出其不意攻其无备，本次检定 +3。',
  },
  {
    tplId: 'ab-iron-bastion',
    deck: 'ability',
    name: '不动如山',
    rarity: 'common',
    rollBonus: 3,
    dcDelta: 0,
    targetSkills: ['defense', 'willpower', 'survival'],
    effectText: '打出后：稳守阵脚，本次检定 +3。',
  },
  {
    tplId: 'ab-arcane-amplify',
    deck: 'ability',
    name: '灵能共鸣',
    rarity: 'rare',
    rollBonus: 3,
    dcDelta: 0,
    qiDelta: 2,
    effectText: '打出后：恢复 2 点精力，且本次检定 +3。',
  },
  {
    tplId: 'ab-zero-day',
    deck: 'ability',
    name: '漏洞直击',
    rarity: 'epic',
    rollBonus: 1,
    dcDelta: -3,
    effectText: '打出后：绕开正面壁垒，目标 DC 降低 3 点且检定 +1。',
  },
  {
    tplId: 'ab-kings-decree',
    deck: 'ability',
    name: '气势夺人',
    rarity: 'common',
    rollBonus: 3,
    dcDelta: 0,
    effectText: '打出后：气场全开压制场面，本次检定 +3。',
  },
  {
    tplId: 'ab-miracle-reversal',
    deck: 'ability',
    name: '奇迹逆转',
    rarity: 'legendary',
    rollMode: 'advantage',
    rollBonus: 3,
    dcDelta: -2,
    effectText: '传说战术卡：本次检定获【优势】、总值 +3 且目标 DC 降低 2 点！',
  },
];

export const ITEM_CARDS = [
  {
    tplId: 'ic-chronos-watch',
    deck: 'item',
    name: '停滞一秒的怀表',
    rarity: 'epic',
    effect: { fateRerollDelta: 1, nextRollBonus: 2 },
    effectText: '使用后：恢复 1 点命运重投点，且下一次检定 +2。',
  },
  {
    tplId: 'ic-abyssal-compass',
    deck: 'item',
    name: '深渊寻秘罗盘',
    rarity: 'rare',
    effect: { nextRollBonus: 3 },
    effectText: '使用后：指针锁定暗藏玄机，下一次检定 +3。',
  },
  {
    tplId: 'ic-golden-invite',
    deck: 'item',
    name: '鎏金黑市请柬',
    rarity: 'epic',
    effect: { goldDelta: 80, freeShopRefresh: true },
    effectText: '使用后：立即获得 80 货币，并免费刷新一次当前商店货架！',
  },
  {
    tplId: 'ic-soul-lantern',
    deck: 'item',
    name: '幽微引魂提灯',
    rarity: 'rare',
    effect: { qiDelta: 4, nextRollBonus: 2 },
    effectText: '使用后：恢复 4 点精力，并使下一次检定 +2。',
  },
  {
    tplId: 'ic-cursed-idol',
    deck: 'item',
    name: '诡笑黑曜石像',
    rarity: 'cursed',
    effect: { goldDelta: 120, hpDelta: -2, nextRollBonus: 2 },
    effectText: '诅咒奇物：立即获得 120 货币与下次检定 +2，但损耗 2 点生命。',
  },
  {
    tplId: 'ic-starlight-vial',
    deck: 'item',
    name: '星辉凝露小瓶',
    rarity: 'rare',
    effect: { hpDelta: 6, qiDelta: 3 },
    effectText: '使用后：立即恢复 6 点生命与 3 点精力。',
  },
  {
    tplId: 'ic-ghost-masterkey',
    deck: 'item',
    name: '幽灵万能钥匙',
    rarity: 'rare',
    effect: { nextDcDelta: -4 },
    effectText: '使用后：无视一道繁琐封锁，使下一次检定目标 DC 降低 4 点！',
  },
  {
    tplId: 'ic-truth-mirror',
    deck: 'item',
    name: '照影古铜镜',
    rarity: 'rare',
    effect: { nextRollBonus: 3, xpDelta: 25 },
    effectText: '使用后：获得 25 点角色经验，且下一次检定 +3。',
  },
  {
    tplId: 'ic-samsara-medallion',
    deck: 'item',
    name: '中枢免死金牌',
    rarity: 'legendary',
    effect: { tokenDelta: 1, hpDelta: 5, grantTag: '免死金牌护体' },
    effectText: '传说奇物：获 1 枚命运徽章、恢复 5 点生命并附加「免死金牌护体」。',
  },
  {
    tplId: 'ic-dragon-scale',
    deck: 'item',
    name: '古龙逆鳞护片',
    rarity: 'epic',
    effect: { hpDelta: 4, nextRollBonus: 3 },
    effectText: '使用后：恢复 4 点生命，并使下一次检定 +3。',
  },
  {
    tplId: 'ic-sage-chalk',
    deck: 'item',
    name: '贤者绘阵粉笔',
    rarity: 'common',
    effect: { nextRollBonus: 2, qiDelta: 2 },
    effectText: '使用后：恢复 2 点精力，且下一次检定 +2。',
  },
  {
    tplId: 'ic-merchant-abacus',
    deck: 'item',
    name: '招财紫金算盘',
    rarity: 'epic',
    effect: { goldDelta: 65, extraDiscount: 0.95 },
    effectText: '使用后：立即获得 65 货币，且商店购物永久再享 95 折叠加！',
  },
  {
    tplId: 'ic-memory-cassette',
    deck: 'item',
    name: '空白技艺磁带',
    rarity: 'legendary',
    effect: { grantSkillPoints: 1, xpDelta: 30 },
    effectText: '传说奇物：转录先贤技艺，立即获得 +1 自由技能点与 30 点经验！',
  },
  {
    tplId: 'ic-blood-silver-coin',
    deck: 'item',
    name: '染血宿命银币',
    rarity: 'cursed',
    effect: { fateRerollDelta: 2, hpDelta: -1 },
    effectText: '诅咒奇物：损耗 1 点生命，立即恢复 2 点命运重投点！',
  },
  {
    tplId: 'ic-astral-chart',
    deck: 'item',
    name: '群星航图残页',
    rarity: 'rare',
    effect: { xpDelta: 60, nextRollBonus: 1 },
    effectText: '使用后：开拓认知边界，获得 60 点经验并使下次检定 +1。',
  },
  {
    tplId: 'ic-clockwork-owl',
    deck: 'item',
    name: '发条侦察夜枭',
    rarity: 'epic',
    effect: { grantEquipmentTpl: 'eq-truesight-monocle' },
    effectText: '激活后：化为精良侦查装备（等同真视单眼镜）直接穿戴入库！',
  },
  {
    tplId: 'ic-pandora-cube',
    deck: 'item',
    name: '潘多拉幸运魔方',
    rarity: 'rare',
    effect: { randomGoldRange: [45, 135], nextRollBonus: 2 },
    effectText: '转动魔方：随机开出 45~135 货币，并使下一次检定 +2！',
  },
  {
    tplId: 'ic-phoenix-plume',
    deck: 'item',
    name: '不死鸟赤金尾羽',
    rarity: 'legendary',
    effect: { hpDelta: 8, qiDelta: 4, clearConditions: true },
    effectText: '传说奇物：恢复 8 点生命、4 点精力并净化所有负面状态。',
  },
  {
    tplId: 'ic-void-dagger-card',
    deck: 'item',
    name: '虚空折跃兵匣',
    rarity: 'epic',
    effect: { grantEquipmentTpl: 'eq-neural-accel' },
    effectText: '激活后：展开为高阶战术装备（神经反射加速器）直接入库！',
  },
  {
    tplId: 'ic-crown-of-thorns',
    deck: 'item',
    name: '荆棘荣光冠冕',
    rarity: 'cursed',
    effect: { grantSkillPoints: 1, nextRollBonus: 4, hpDelta: -2 },
    effectText: '诅咒传说：损耗 2 点生命，立即获得 +1 自由技能点且下次检定 +4！',
  },
];

export const DECK_CATALOGS = {
  identity: IDENTITY_CARDS,
  ability: ABILITY_CARDS,
  item: ITEM_CARDS,
};

/* -------------------------------------------------------------------------- */
/* 5. 动态世界观框架适配器 (state.worldFramework -> 专属技能树/商城/卡组)         */
/* -------------------------------------------------------------------------- */

function getResurrectionLawFromState(state) {
  const dc = state && state.directorConfig;
  if (dc && typeof dc.resurrectionLaw === 'string') return dc.resurrectionLaw;
  if (dc && dc.mortalityAndReturn && typeof dc.mortalityAndReturn.resurrectionLaw === 'string') {
    return dc.mortalityAndReturn.resurrectionLaw;
  }
  const wf = state && state.worldFramework;
  if (wf && wf.directorOverrides && typeof wf.directorOverrides.resurrectionLaw === 'string') {
    return wf.directorOverrides.resurrectionLaw;
  }
  return 'mystic-revival';
}

export function isDeadRevivalAllowed(state) {
  const law = getResurrectionLawFromState(state);
  return law === 'mystic-revival' || law === 'hub-exchange-revive';
}

export function getEffectiveSkillCatalog(state) {
  const wf = state && state.worldFramework && typeof state.worldFramework === 'object'
    ? state.worldFramework
    : null;
  const rawSkillPreset = wf && (wf.skillTreePreset || wf.skillTree);
  if (!rawSkillPreset) {
    return { categories: SKILL_CATEGORIES, skills: SKILL_CATALOG };
  }

  const categories = [];
  const catMap = new Map();
  const skills = [];

  const registerSkill = (rawSk, fallbackCatId, fallbackCatLabel) => {
    if (!rawSk || typeof rawSk !== 'object') return;
    const id = String(rawSk.id || rawSk.key || '').trim();
    const name = String(rawSk.name || rawSk.label || id).trim();
    if (!id || !name) return;
    const catId = String(rawSk.category || fallbackCatId || 'general').trim();
    const catLabel = String(rawSk.categoryLabel || catMap.get(catId) || fallbackCatLabel || catId).trim();
    if (!catMap.has(catId)) {
      catMap.set(catId, catLabel);
      categories.push({ id: catId, label: catLabel });
    }
    const rawMilestones = rawSk.milestones && typeof rawSk.milestones === 'object' ? rawSk.milestones : {};
    const descText = typeof rawSk.description === 'string' ? rawSk.description : (rawSk.desc || '');
    const kws = Array.isArray(rawSk.keywords) && rawSk.keywords.length
      ? rawSk.keywords.map(String)
      : [name, ...(name.match(/[\u4e00-\u9fa5]{2}/g) || [])];
    const verifyRegex = /侦查|感知|洞察|推理|审讯|读心|灵视|测谎|微表情|识破|验物|鉴宝|望气|观势|搜查|识微|心理学|共情|剖析|逻辑|溯源|辨伪/;
    const canVerifySheet = typeof rawSk.canVerifySheet === 'boolean'
      ? rawSk.canVerifySheet
      : verifyRegex.test(`${name} ${descText} ${kws.join(' ')}`);
    skills.push({
      id,
      name,
      category: catId,
      categoryLabel: catLabel,
      attrKey: rawSk.attrKey || '',
      canVerifySheet,
      description: descText,
      keywords: kws,
      milestones: {
        3: rawMilestones[3] || rawSk.milestone3 || `专精突破：${name}检定展现老练造诣并解锁进阶技巧`,
        5: rawMilestones[5] || rawSk.milestone5 || `宗师圆满：${name}臻至化境，大成功触发额外压制或奇效`,
      },
    });
  };

  if (Array.isArray(rawSkillPreset)) {
    // 既支持 [{ id, label, skills: [...] }] 分类嵌套数组，也支持扁平技能数组
    for (const entry of rawSkillPreset) {
      if (entry && Array.isArray(entry.skills)) {
        const cId = String(entry.id || entry.key || `cat-${categories.length + 1}`).trim();
        const cLabel = String(entry.label || entry.name || cId).trim();
        if (!catMap.has(cId)) {
          catMap.set(cId, cLabel);
          categories.push({ id: cId, label: cLabel });
        }
        for (const sk of entry.skills) registerSkill(sk, cId, cLabel);
      } else {
        registerSkill(entry, 'general', '核心技艺');
      }
    }
  } else if (typeof rawSkillPreset === 'object') {
    if (Array.isArray(rawSkillPreset.categories)) {
      for (const c of rawSkillPreset.categories) {
        if (!c || typeof c !== 'object') continue;
        const cId = String(c.id || c.key || `cat-${categories.length + 1}`).trim();
        const cLabel = String(c.label || c.name || cId).trim();
        if (!catMap.has(cId)) {
          catMap.set(cId, cLabel);
          categories.push({ id: cId, label: cLabel });
        }
        if (Array.isArray(c.skills)) {
          for (const sk of c.skills) registerSkill(sk, cId, cLabel);
        }
      }
    }
    if (Array.isArray(rawSkillPreset.skills)) {
      for (const sk of rawSkillPreset.skills) registerSkill(sk, sk && sk.category, sk && sk.categoryLabel);
    }
  }

  if (skills.length === 0) {
    return { categories: SKILL_CATEGORIES, skills: SKILL_CATALOG };
  }
  return { categories, skills };
}

function normalizeCustomCatalogItem(raw, idx) {
  if (!raw || typeof raw !== 'object' || !raw.name) return null;
  const category = ITEM_CATEGORY_META[raw.category] ? raw.category : 'consumable';
  const rarity = RARITY_META[raw.rarity] ? raw.rarity : 'common';
  const tplId = String(raw.tplId || raw.id || `wf-item-${idx + 1}`).trim();
  let effect = raw.effect && typeof raw.effect === 'object' ? { ...raw.effect } : {};
  if (category === 'skillbook' && !effect.grantSkillLevel && !effect.grantSkillPoints) {
    if (Array.isArray(raw.targetSkills) && raw.targetSkills[0]) {
      effect = { ...effect, grantSkillLevel: raw.targetSkills[0] };
    } else {
      effect = { ...effect, grantSkillPoints: 1 };
    }
  }
  if (category === 'mystery_pack' && !effect.packDraws && !effect.packPokerCount) {
    effect = { ...effect, packDraws: [{ deck: raw.packDeck || 'item', count: Number(raw.packCount) || 1 }] };
  }
  return {
    tplId,
    name: String(raw.name).trim(),
    category,
    rarity,
    price: Number.isFinite(Number(raw.price)) ? Math.max(1, Math.trunc(Number(raw.price))) : 45,
    equipSlot: category === 'equipment' ? (raw.equipSlot || 'accessory') : (raw.equipSlot || null),
    consumable: category !== 'equipment' ? (raw.consumable !== false) : Boolean(raw.consumable),
    requiresDeadRevivalLaw: Boolean(raw.requiresDeadRevivalLaw || (effect && effect.reviveDeadAlly)),
    rollBonus: Number.isFinite(Number(raw.rollBonus)) ? Math.trunc(Number(raw.rollBonus)) : 0,
    targetSkills: Array.isArray(raw.targetSkills) ? raw.targetSkills.map(String) : [],
    effect,
    effectText: typeof raw.effectText === 'string' && raw.effectText.trim()
      ? raw.effectText.trim()
      : (typeof raw.desc === 'string' ? raw.desc.trim() : '世界专属特色物资'),
  };
}

export function getEffectiveItemCatalog(state) {
  const wf = state && state.worldFramework && typeof state.worldFramework === 'object'
    ? state.worldFramework
    : null;
  const rawList = wf && (
    (Array.isArray(wf.shopCatalog) && wf.shopCatalog)
    || (wf.economyPreset && Array.isArray(wf.economyPreset.shopCatalog) && wf.economyPreset.shopCatalog)
    || (wf.economyPreset && Array.isArray(wf.economyPreset.items) && wf.economyPreset.items)
  );

  const allowDeadRevive = isDeadRevivalAllowed(state);
  let pool = ITEM_CATALOG;

  if (Array.isArray(rawList) && rawList.length > 0) {
    const customItems = rawList.map(normalizeCustomCatalogItem).filter(Boolean);
    const seenIds = new Set(customItems.map((i) => i.tplId));
    // 保留世界专属商品为主，同时补充通用功能型盲盒/搜救信标以便四大货架随时充沛可刷新
    const supplements = ITEM_CATALOG.filter((i) => !seenIds.has(i.tplId));
    pool = [...customItems, ...supplements];
  }

  return pool.filter((item) => !item.requiresDeadRevivalLaw || allowDeadRevive);
}

export function getEffectiveDeckCatalogs(state) {
  const wf = state && state.worldFramework && typeof state.worldFramework === 'object'
    ? state.worldFramework
    : null;
  const rawCards = wf && (wf.cardsPreset || wf.customCards);
  if (!rawCards || typeof rawCards !== 'object') {
    return DECK_CATALOGS;
  }

  const grouped = Array.isArray(rawCards)
    ? {
        identity: rawCards.filter((c) => c && c.deck === 'identity'),
        ability: rawCards.filter((c) => c && c.deck === 'ability'),
        item: rawCards.filter((c) => c && c.deck === 'item'),
      }
    : rawCards;

  const mergeDeck = (deckType, fallback) => {
    const custom = Array.isArray(grouped[deckType]) ? grouped[deckType] : [];
    if (custom.length === 0) return fallback;
    const normalized = custom
      .filter((c) => c && typeof c === 'object' && c.name)
      .map((c, idx) => {
        const skillBonuses = c.skillBonuses && typeof c.skillBonuses === 'object'
          ? { ...c.skillBonuses }
          : (typeof c.bonusSkill === 'string' && c.bonusSkill.trim() ? { [c.bonusSkill.trim()]: 1 } : undefined);
        const dcRaw = c.dcDelta !== undefined ? c.dcDelta : c.dcShift;
        const goldRaw = c.grantGold !== undefined ? c.grantGold : c.bonusCurrency;
        return {
          tplId: String(c.tplId || c.id || `wf-${deckType}-${idx + 1}`),
          deck: deckType,
          name: String(c.name).trim(),
          rarity: RARITY_META[c.rarity] ? c.rarity : 'rare',
          trait: c.trait || c.passiveTrait || '',
          skillBonuses,
          ...(Number(goldRaw) > 0 ? { grantGold: Math.trunc(Number(goldRaw)) } : {}),
          rollMode: c.rollMode || (c.advantage === true ? 'advantage' : undefined),
          rollBonus: Number.isFinite(Number(c.rollBonus)) ? Math.trunc(Number(c.rollBonus)) : 0,
          dcDelta: Number.isFinite(Number(dcRaw)) ? Math.trunc(Number(dcRaw)) : 0,
          effect: c.effect && typeof c.effect === 'object' ? { ...c.effect } : undefined,
          effectText: c.effectText || c.desc || `${c.name}专属卡牌效果`,
        };
      });
    return normalized.length >= 6 ? normalized : [...normalized, ...fallback];
  };

  return {
    identity: mergeDeck('identity', IDENTITY_CARDS),
    ability: mergeDeck('ability', ABILITY_CARDS),
    item: mergeDeck('item', ITEM_CARDS),
  };
}

/* -------------------------------------------------------------------------- */
/* 6. 标准 54 张扑克牌生成与牌型运势解算                                         */
/* -------------------------------------------------------------------------- */

const POKER_SUITS = [
  { suit: '♠', suitKey: 'spade', suitLabel: '黑桃', domain: '锋芒破障·战斗突袭' },
  { suit: '♥', suitKey: 'heart', suitLabel: '红桃', domain: '人心羁绊·社交恢复' },
  { suit: '♣', suitKey: 'club', suitLabel: '梅花', domain: '奇巧生机·技艺求生' },
  { suit: '♦', suitKey: 'diamond', suitLabel: '方片', domain: '财运奇珍·调查交易' },
];

const POKER_RANKS = [
  { rank: 'A', value: 14 },
  { rank: '2', value: 2 },
  { rank: '3', value: 3 },
  { rank: '4', value: 4 },
  { rank: '5', value: 5 },
  { rank: '6', value: 6 },
  { rank: '7', value: 7 },
  { rank: '8', value: 8 },
  { rank: '9', value: 9 },
  { rank: '10', value: 10 },
  { rank: 'J', value: 11 },
  { rank: 'Q', value: 12 },
  { rank: 'K', value: 13 },
];

export function buildStandard54PokerDeck() {
  const cards = [];
  for (const s of POKER_SUITS) {
    for (const r of POKER_RANKS) {
      cards.push({
        id: `poker-${s.suitKey}-${r.rank}`,
        suit: s.suit,
        suitKey: s.suitKey,
        suitLabel: s.suitLabel,
        rank: r.rank,
        value: r.value,
        isJoker: false,
        color: s.suitKey === 'heart' || s.suitKey === 'diamond' ? 'red' : 'black',
        label: `${s.suit}${r.rank}`,
        domain: s.domain,
      });
    }
  }
  cards.push({
    id: 'poker-joker-red',
    suit: '★',
    suitKey: 'joker-red',
    suitLabel: '大王',
    rank: 'Red Joker',
    value: 16,
    isJoker: true,
    color: 'red',
    label: '★ Red Joker（大王）',
    domain: '赤日王牌·逆转乾坤',
  });
  cards.push({
    id: 'poker-joker-black',
    suit: '☆',
    suitKey: 'joker-black',
    suitLabel: '小王',
    rank: 'Black Joker',
    value: 15,
    isJoker: true,
    color: 'black',
    label: '☆ Black Joker（小王）',
    domain: '暗月王牌·诡道奇袭',
  });
  return cards;
}

export function evaluatePokerHand(hand = []) {
  if (!Array.isArray(hand) || hand.length === 0) {
    return {
      comboKey: 'empty',
      comboLabel: '尚未抽牌',
      bonus: 0,
      suitSummary: '',
      interpretation: '抽取扑克牌可占测当前行动运势或组合牌型。',
    };
  }
  const jokers = hand.filter((c) => c && c.isJoker);
  const normals = hand.filter((c) => c && !c.isJoker);

  const rankCounts = new Map();
  const suitCounts = new Map();
  for (const c of normals) {
    rankCounts.set(c.value, (rankCounts.get(c.value) || 0) + 1);
    suitCounts.set(c.suit, (suitCounts.get(c.suit) || 0) + 1);
  }
  const countsDesc = Array.from(rankCounts.values()).sort((a, b) => b - a);
  const maxSameSuit = suitCounts.size ? Math.max(...suitCounts.values()) : 0;

  const uniqueVals = Array.from(new Set(normals.map((c) => Number(c.value)).filter(Number.isFinite))).sort((a, b) => a - b);
  if (uniqueVals.includes(14)) uniqueVals.unshift(1);
  let longestRun = uniqueVals.length > 0 ? 1 : 0;
  let curRun = 1;
  for (let i = 1; i < uniqueVals.length; i += 1) {
    if (uniqueVals[i] === uniqueVals[i - 1] + 1) {
      curRun += 1;
      if (curRun > longestRun) longestRun = curRun;
    } else {
      curRun = 1;
    }
  }

  const straightThreshold = hand.length >= 5 ? 5 : (hand.length >= 3 ? 3 : 99);
  const flushThreshold = hand.length >= 5 ? 5 : (hand.length >= 3 ? 3 : 99);
  const isFlush = (maxSameSuit + jokers.length) >= flushThreshold && hand.length >= 3;
  const isStraight = (longestRun + jokers.length) >= straightThreshold && hand.length >= 3;

  const suitText = Array.from(suitCounts.entries())
    .map(([s, n]) => `${s}×${n}`)
    .concat(jokers.length ? [`王牌×${jokers.length}`] : [])
    .join(' ');

  if (jokers.length >= 2) {
    return {
      comboKey: 'double-joker',
      comboLabel: '双王齐聚 · 天命主宰',
      bonus: 5,
      suitSummary: suitText,
      interpretation: '大小王同现手牌！宿命天平彻底倾斜，当前场面可触发奇迹级破局转机（运势 +5）。',
    };
  }
  if (isFlush && isStraight) {
    return {
      comboKey: 'straight-flush',
      comboLabel: '同花顺 · 奇迹连珠',
      bonus: 5,
      suitSummary: suitText,
      interpretation: '花色与点数完美贯通，天时地利人和皆聚于此（运势 +5）。',
    };
  }
  if ((countsDesc[0] || 0) + jokers.length >= 4) {
    return {
      comboKey: 'four-of-a-kind',
      comboLabel: '四条炸弹 · 雷霆破阵',
      bonus: 4,
      suitSummary: suitText,
      interpretation: '四重同点共振，适合正面强攻或一锤定音的决断（运势 +4）。',
    };
  }
  if (countsDesc.length >= 2 && (countsDesc[0] + jokers.length >= 3) && countsDesc[1] >= 2) {
    return {
      comboKey: 'full-house',
      comboLabel: '满堂彩（葫芦） · 攻守兼备',
      bonus: 4,
      suitSummary: suitText,
      interpretation: '主次呼应圆满无缺，团队协作与周密计划大吉（运势 +4）。',
    };
  }
  if (isFlush) {
    return {
      comboKey: 'flush',
      comboLabel: '同花 · 气脉贯通',
      bonus: 3,
      suitSummary: suitText,
      interpretation: '同源花色汇聚成势，顺应花色领域行动事半功倍（运势 +3）。',
    };
  }
  if (isStraight) {
    return {
      comboKey: 'straight',
      comboLabel: '顺子 · 行云流水',
      bonus: 3,
      suitSummary: suitText,
      interpretation: '步步递进毫无滞涩，适合连续追击、潜入或层层推理（运势 +3）。',
    };
  }
  if (jokers.length === 1) {
    return {
      comboKey: 'joker-wild',
      comboLabel: '王牌降临 · 鬼牌破局',
      bonus: 3,
      suitSummary: suitText,
      interpretation: `${jokers[0].label}入局！常规之外的奇招将带来意外惊喜（运势 +3）。`,
    };
  }
  if ((countsDesc[0] || 0) >= 3) {
    return {
      comboKey: 'three-of-a-kind',
      comboLabel: '三条 · 三才聚顶',
      bonus: 3,
      suitSummary: suitText,
      interpretation: '三点一线稳固强悍，关键检定底气十足（运势 +3）。',
    };
  }
  if ((countsDesc[0] || 0) >= 2 && (countsDesc[1] || 0) >= 2) {
    return {
      comboKey: 'two-pair',
      comboLabel: '两对 · 双星拱照',
      bonus: 2,
      suitSummary: suitText,
      interpretation: '双线并进皆有斩获，适合多管齐下或结伴行动（运势 +2）。',
    };
  }
  if ((countsDesc[0] || 0) >= 2) {
    return {
      comboKey: 'one-pair',
      comboLabel: '对子 · 好事成双',
      bonus: 1,
      suitSummary: suitText,
      interpretation: '成双呼应小有吉兆，稳扎稳打易得助力（运势 +1）。',
    };
  }

  const topCard = normals.slice().sort((a, b) => b.value - a.value)[0] || hand[0];
  const highBonus = topCard && topCard.value >= 13 ? 1 : 0;
  return {
    comboKey: 'high-card',
    comboLabel: `高牌（${topCard ? topCard.label : ''}）· ${topCard ? topCard.domain : '单骑突进'}`,
    bonus: highBonus,
    suitSummary: suitText,
    interpretation: `以 ${topCard ? topCard.label : '单牌'} 主导局势，宜契合【${topCard ? topCard.domain : '随机应变'}】方向切入。`,
  };
}

/* -------------------------------------------------------------------------- */
/* 7. 状态初始化、世界观热重铸与旧存档无缝升级                                    */
/* -------------------------------------------------------------------------- */

function buildSkillTreeForState(state, rawTree) {
  const { skills } = getEffectiveSkillCatalog(state);
  const tree = {};
  for (const def of skills) {
    const prev = rawTree && typeof rawTree === 'object' ? rawTree[def.id] : null;
    const level = prev && Number.isFinite(Number(prev.level))
      ? clamp(Math.trunc(Number(prev.level)), 0, 5)
      : 0;
    const unlockedMilestones = [];
    if (level >= 3) unlockedMilestones.push(def.milestones[3]);
    if (level >= 5) unlockedMilestones.push(def.milestones[5]);
    tree[def.id] = {
      id: def.id,
      name: def.name,
      category: def.category,
      categoryLabel: def.categoryLabel,
      canVerifySheet: Boolean(def.canVerifySheet),
      description: def.description || '',
      level,
      maxLevel: 5,
      bonus: level,
      milestones: { ...def.milestones },
      unlockedMilestones,
    };
  }
  return tree;
}

function buildFreshDeckState(state, deckType, rng = defaultRng) {
  const catalogs = getEffectiveDeckCatalogs(state);
  const catalog = catalogs[deckType] || [];
  const drawPile = shuffleArray(
    catalog.map((c, idx) => ({
      ...c,
      id: `${c.tplId}-${idx + 1}`,
      ...(c.skillBonuses ? { skillBonuses: { ...c.skillBonuses } } : {}),
      ...(c.effect ? { effect: { ...c.effect } } : {}),
    })),
    rng,
  );
  return {
    deckType,
    drawPile,
    hand: [],
    discardPile: [],
  };
}

function buildFreshPokerState(rng = defaultRng) {
  const drawPile = shuffleArray(buildStandard54PokerDeck(), rng);
  return {
    drawPile,
    hand: [],
    discardPile: [],
    lastEvaluation: evaluatePokerHand([]),
  };
}

function inferOwnerShopMeta(actor, isProtagonist, skillsCatalog) {
  const name = (actor && actor.name) ? String(actor.name).trim() : (isProtagonist ? '主角' : '同行伙伴');
  const roleBlob = [
    actor && actor.role,
    actor && actor.publicRole,
    actor && actor.path,
    actor && actor.school,
    ...(Array.isArray(actor && actor.skills) ? actor.skills : []),
    ...(Array.isArray(actor && actor.tags) ? actor.tags : []),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  const specialtySet = new Set();
  for (const sk of skillsCatalog || []) {
    if (!sk) continue;
    if (roleBlob.includes(String(sk.id).toLowerCase()) || roleBlob.includes(String(sk.name).toLowerCase())) {
      specialtySet.add(sk.id);
      continue;
    }
    for (const kw of sk.keywords || []) {
      if (kw && roleBlob.includes(String(kw).toLowerCase())) {
        specialtySet.add(sk.id);
        break;
      }
    }
  }

  let shopSuffix = '的专属货架';
  let shopIcon = isProtagonist ? '🧑' : '🎒';
  let domainKeywords = [];

  if (/剑|刀|武|战|搏|狙|枪|猎|护卫/.test(roleBlob)) {
    shopSuffix = /枪|狙/.test(roleBlob) ? '的战术军械台' : '的剑匣兵铺';
    shopIcon = /枪|狙/.test(roleBlob) ? '🎯' : '⚔️';
    domainKeywords = ['剑', '刃', '兵', '铳', '甲', '战斗', '格斗', '弹道', '护'];
  } else if (/医|药|丹|疗|厨|料理|食/.test(roleBlob)) {
    shopSuffix = /厨|料理/.test(roleBlob) ? '的深夜料理铺' : '的药庐暗柜';
    shopIcon = /厨|料理/.test(roleBlob) ? '🍲' : '💉';
    domainKeywords = ['药', '疗', '医', '生命', '圣水', '针', '餐', '丹', '散'];
  } else if (/阵|符|法|术|灵|奥|学|律|策|调查|推理/.test(roleBlob)) {
    shopSuffix = /律|策|调查/.test(roleBlob) ? '的情报书斋' : '的奇门阵算行';
    shopIcon = /律|策|调查/.test(roleBlob) ? '📐' : '🔮';
    domainKeywords = ['符', '灵', '奥术', '推理', '秘', '镜', '手札', '残卷'];
  } else if (/黑客|机械|工|义体|飞艇|锁|潜/.test(roleBlob)) {
    shopSuffix = '的改装暗铺';
    shopIcon = '🔧';
    domainKeywords = ['黑客', '芯片', '工具', '机关', '迷彩', '烟雾', '量子'];
  } else if (/商|掮客|赌|歌|画|艺/.test(roleBlob)) {
    shopSuffix = '的私藏奇珍屋';
    shopIcon = '✨';
    domainKeywords = ['盲盒', '福袋', '交涉', '翡翠', '幸运', '契约'];
  }

  return {
    ownerName: name,
    ownerRole: (actor && (actor.publicRole || actor.role)) || (isProtagonist ? '主角' : '同伴'),
    shopTitle: `${name}${shopSuffix}`,
    shopIcon,
    specialtySkills: Array.from(specialtySet),
    domainKeywords,
  };
}

function pickShopStock(state, tier = 1, count = 8, rng = defaultRng, ownerOptions = {}) {
  const catalog = getEffectiveItemCatalog(state);
  const wf = state && state.worldFramework && typeof state.worldFramework === 'object' ? state.worldFramework : null;
  const bespokeList = wf && (
    (Array.isArray(wf.shopCatalog) && wf.shopCatalog)
    || (wf.economyPreset && Array.isArray(wf.economyPreset.shopCatalog) && wf.economyPreset.shopCatalog)
    || (wf.economyPreset && Array.isArray(wf.economyPreset.items) && wf.economyPreset.items)
  );
  const bespokeIds = new Set(
    Array.isArray(bespokeList)
      ? bespokeList.map((x, idx) => String((x && (x.tplId || x.id)) || `wf-item-${idx + 1}`).trim())
      : [],
  );

  const actorPrefix = ownerOptions.actorId ? `${ownerOptions.actorId}-` : '';
  const specialtySkills = new Set(Array.isArray(ownerOptions.specialtySkills) ? ownerOptions.specialtySkills : []);
  const domainKeywords = Array.isArray(ownerOptions.domainKeywords) ? ownerOptions.domainKeywords : [];

  const consumables = catalog.filter((i) => i.category === 'consumable');
  const equipments = catalog.filter((i) => i.category === 'equipment');
  const books = catalog.filter((i) => i.category === 'skillbook');
  const packs = catalog.filter((i) => i.category === 'mystery_pack');

  const weightFor = (item) => {
    let base = (RARITY_META[item.rarity] && RARITY_META[item.rarity].shopWeight) || 10;
    if (bespokeIds.has(item.tplId)) base *= 3.0;
    const itemTargets = Array.isArray(item.targetSkills) ? item.targetSkills : [];
    if (itemTargets.some((sk) => specialtySkills.has(sk))) {
      base *= 3.6;
    } else if (domainKeywords.length > 0) {
      const text = `${item.name} ${item.effectText || ''}`;
      if (domainKeywords.some((kw) => text.includes(kw))) base *= 2.6;
    }
    if (tier >= 3 && (item.rarity === 'epic' || item.rarity === 'legendary')) return base * 2.2;
    if (tier === 2 && item.rarity === 'rare') return base * 1.5;
    if (tier <= 1 && item.rarity === 'legendary') return base * 0.5;
    return base;
  };

  const chosen = [];
  const usedTpl = new Set();
  const pickFromPool = (pool, needed) => {
    for (let k = 0; k < needed; k += 1) {
      const avail = pool.filter((item) => !usedTpl.has(item.tplId));
      if (avail.length === 0) break;
      const item = pickWeighted(avail, weightFor, rng);
      if (item) {
        usedTpl.add(item.tplId);
        chosen.push(item);
      }
    }
  };

  pickFromPool(consumables, 2);
  pickFromPool(equipments, 2);
  pickFromPool(books, 2);
  pickFromPool(packs, 2);

  while (chosen.length < count) {
    const avail = catalog.filter((item) => !usedTpl.has(item.tplId));
    if (avail.length === 0) break;
    const extra = pickWeighted(avail, weightFor, rng);
    if (!extra) break;
    usedTpl.add(extra.tplId);
    chosen.push(extra);
  }

  return chosen.map((tpl, idx) => ({
    stockId: `shop-${actorPrefix}${tpl.tplId}-${idx + 1}`,
    ownerActorId: ownerOptions.actorId || 'pc',
    tplId: tpl.tplId,
    name: tpl.name,
    category: tpl.category,
    categoryLabel: ITEM_CATEGORY_META[tpl.category] ? ITEM_CATEGORY_META[tpl.category].label : tpl.category,
    rarity: tpl.rarity,
    rarityLabel: RARITY_META[tpl.rarity] ? RARITY_META[tpl.rarity].label : tpl.rarity,
    price: tpl.price,
    stock: tpl.rarity === 'legendary' ? 1 : (tpl.category === 'consumable' || tpl.category === 'mystery_pack' ? 3 : 1),
    equipSlot: tpl.equipSlot || null,
    rollBonus: tpl.rollBonus || 0,
    targetSkills: Array.isArray(tpl.targetSkills) ? tpl.targetSkills.slice() : [],
    effectText: tpl.effectText || '',
    consumable: Boolean(tpl.consumable),
  }));
}

function listShopOwners(state) {
  const owners = [];
  const pcId = (state.player && state.player.id) ? String(state.player.id) : 'pc';
  owners.push({ actorId: pcId, actor: state.player || { id: pcId, name: '主角' }, isProtagonist: true });
  if (Array.isArray(state.party)) {
    for (let i = 0; i < state.party.length; i += 1) {
      const m = state.party[i];
      if (!m || typeof m !== 'object') continue;
      if (m.faction === 'hostile' || m.lifeStatus === 'turned_hostile') continue;
      const aid = m.id ? String(m.id) : `ally-${i + 1}`;
      if (!owners.some((o) => o.actorId === aid)) {
        owners.push({ actorId: aid, actor: m, isProtagonist: false });
      }
    }
  }
  return owners;
}

function resolveShopActorId(state, requestedActorId) {
  const shops = state && state.characterShops && typeof state.characterShops === 'object' ? state.characterShops : {};
  const pcId = (state && state.player && state.player.id) ? String(state.player.id) : 'pc';
  if (!requestedActorId || requestedActorId === 'pc' || requestedActorId === 'player' || requestedActorId === '主角') {
    return shops[pcId] ? pcId : (Object.keys(shops)[0] || 'pc');
  }
  const req = String(requestedActorId).trim();
  if (shops[req]) return req;
  const lower = req.toLowerCase();
  for (const [key, entry] of Object.entries(shops)) {
    if (key.toLowerCase() === lower || String((entry && entry.ownerName) || '').toLowerCase() === lower) {
      return key;
    }
  }
  return shops[pcId] ? pcId : req;
}

export function ensureCharacterShops(state, rng = defaultRng) {
  if (!state || typeof state !== 'object') {
    throw new Error('state 必须是合法存档对象。');
  }
  state.worldDay = Number.isFinite(Number(state.worldDay)) ? Math.max(1, Math.trunc(Number(state.worldDay))) : 1;
  const allowDeadRevive = isDeadRevivalAllowed(state);
  const { skills } = getEffectiveSkillCatalog(state);
  const rules = getEffectiveShopRules(state);

  const rawShop = state.shop && typeof state.shop === 'object' ? state.shop : {};
  const baseTier = Number.isFinite(Number(rawShop.tier)) ? clamp(Math.trunc(Number(rawShop.tier)), 1, 5) : 1;
  const baseRefreshCost = Number.isFinite(Number(rawShop.refreshCost)) ? Math.max(0, Math.trunc(Number(rawShop.refreshCost))) : 15;

  if (!state.characterShops || typeof state.characterShops !== 'object' || Array.isArray(state.characterShops)) {
    state.characterShops = {};
  }

  const owners = listShopOwners(state);
  const validIds = new Set(owners.map((o) => o.actorId));

  for (const { actorId, actor, isProtagonist } of owners) {
    const prev = state.characterShops[actorId] && typeof state.characterShops[actorId] === 'object'
      ? state.characterShops[actorId]
      : (isProtagonist ? rawShop : {});
    // 若调用方直接覆写了 state.shop.stock（单测或旧逻辑），主角货架同步采用最新 stock
    const rawStockSource = (isProtagonist && rawShop !== prev && Array.isArray(rawShop.stock) && rawShop.stock.length > 0)
      ? rawShop.stock
      : prev.stock;

    const meta = inferOwnerShopMeta(actor, isProtagonist, skills);
    const tier = Number.isFinite(Number(prev.tier)) ? clamp(Math.trunc(Number(prev.tier)), 1, 5) : baseTier;
    const refreshCost = Number.isFinite(Number(prev.refreshCost)) ? Math.max(0, Math.trunc(Number(prev.refreshCost))) : baseRefreshCost;
    const existingStock = Array.isArray(rawStockSource)
      ? rawStockSource.filter((s) => allowDeadRevive || s.tplId !== 'cons-soul-return-elixir')
      : [];

    const cardCharges = Number.isFinite(Number(prev.cardRefreshCharges))
      ? Math.max(0, Math.trunc(Number(prev.cardRefreshCharges)))
      : 0;
    const condCharges = Number.isFinite(Number(prev.conditionRefreshCharges))
      ? Math.max(0, Math.trunc(Number(prev.conditionRefreshCharges)))
      : 0;
    const voucherCharges = Number.isFinite(Number(prev.voucherRefreshCharges))
      ? Math.max(0, Math.trunc(Number(prev.voucherRefreshCharges)))
      : 0;
    const turnsSinceRefresh = Number.isFinite(Number(prev.turnsSinceRefresh))
      ? Math.max(0, Math.trunc(Number(prev.turnsSinceRefresh)))
      : 0;
    const lastRefreshedDay = Number.isFinite(Number(prev.lastRefreshedDay))
      ? Math.max(1, Math.trunc(Number(prev.lastRefreshedDay)))
      : state.worldDay;

    const nextShopObj = {
      actorId,
      isProtagonist,
      ownerName: meta.ownerName,
      ownerRole: meta.ownerRole,
      ownerLifeStatus: (actor && actor.lifeStatus) || 'active',
      shopTitle: typeof prev.shopTitle === 'string' && prev.shopTitle.trim() && prev._customTitle
        ? prev.shopTitle.trim()
        : meta.shopTitle,
      shopIcon: meta.shopIcon,
      specialtySkills: meta.specialtySkills,
      domainKeywords: meta.domainKeywords,
      tier,
      refreshCost,
      turnsSinceRefresh,
      lastRefreshedDay,
      lastRefreshedAt: typeof prev.lastRefreshedAt === 'string' && prev.lastRefreshedAt ? prev.lastRefreshedAt : nowIso(),
      cardRefreshCharges: cardCharges,
      conditionRefreshCharges: condCharges,
      voucherRefreshCharges: voucherCharges,
      cardRefreshReady: Boolean(rules.refreshOnCardGain && cardCharges > 0),
      conditionRefreshReady: Boolean(rules.refreshByItemOrCondition && condCharges > 0),
      dayCycleReady: Boolean(rules.autoRefreshEveryDays > 0 && (state.worldDay - lastRefreshedDay) >= rules.autoRefreshEveryDays),
      stock: existingStock.length > 0
        ? existingStock
        : pickShopStock(state, tier, 8, rng, {
            actorId,
            specialtySkills: meta.specialtySkills,
            domainKeywords: meta.domainKeywords,
          }),
    };
    if (state.characterShops[actorId] && typeof state.characterShops[actorId] === 'object') {
      Object.assign(state.characterShops[actorId], nextShopObj);
    } else {
      state.characterShops[actorId] = nextShopObj;
    }
  }

  for (const existingKey of Object.keys(state.characterShops)) {
    if (!validIds.has(existingKey) && state.characterShops[existingKey]?.ownerLifeStatus === 'turned_hostile') {
      delete state.characterShops[existingKey];
    }
  }

  const pcId = owners[0] ? owners[0].actorId : 'pc';
  const activeId = (typeof state.activeShopActorId === 'string' && state.characterShops[state.activeShopActorId])
    ? state.activeShopActorId
    : pcId;
  state.activeShopActorId = activeId;

  const primaryShop = state.characterShops[activeId] || state.characterShops[pcId];
  if (primaryShop) {
    state.shop = primaryShop;
  }

  return state.characterShops;
}

export function setActiveCharacterShop(state, actorId, rng = defaultRng) {
  ensureRichSystems(state, rng);
  const resolved = resolveShopActorId(state, actorId);
  if (!state.characterShops[resolved]) {
    const err = new Error(`找不到角色「${String(actorId)}」的专属商店。`);
    err.code = 'CHARACTER_SHOP_NOT_FOUND';
    throw err;
  }
  state.activeShopActorId = resolved;
  state.shop = state.characterShops[resolved];
  return {
    activeShopActorId: resolved,
    shop: state.shop,
    eligibility: checkShopRefreshEligibility(state, resolved),
  };
}

export function advanceWorldDay(state, days = 1, options = {}, rng = defaultRng) {
  ensureRichSystems(state, rng);
  const delta = Math.max(0, Math.trunc(Number(days) || 0));
  state.worldDay = Math.max(1, (Number(state.worldDay) || 1) + delta);
  const rules = getEffectiveShopRules(state);
  const restockedActors = [];

  for (const [aid, cShop] of Object.entries(state.characterShops || {})) {
    if (!cShop) continue;
    const due = rules.autoRefreshEveryDays > 0
      && (state.worldDay - (cShop.lastRefreshedDay || 1)) >= rules.autoRefreshEveryDays;
    cShop.dayCycleReady = due;
    if (due && options.autoRestock === true) {
      refreshShop(state, { actorId: aid, trigger: 'day-cycle' }, rng);
      restockedActors.push(aid);
    }
  }
  return {
    worldDay: state.worldDay,
    restockedActors,
  };
}

export function grantShopCardRefreshCharge(state, actorId, charges = 1) {
  if (!state || typeof state !== 'object') return null;
  ensureCharacterShops(state);
  const rules = getEffectiveShopRules(state);
  if (!rules.refreshOnCardGain) return null;
  const resolved = resolveShopActorId(state, actorId || state.activeShopActorId || 'pc');
  const cShop = state.characterShops[resolved];
  if (!cShop) return null;
  const add = Math.max(1, Math.trunc(Number(charges) || 1));
  cShop.cardRefreshCharges = (Number(cShop.cardRefreshCharges) || 0) + add;
  cShop.cardRefreshReady = true;
  return { actorId: resolved, cardRefreshCharges: cShop.cardRefreshCharges };
}

export function grantShopConditionRefresh(state, conditionType, actorId) {
  if (!state || typeof state !== 'object') return [];
  ensureCharacterShops(state);
  const rules = getEffectiveShopRules(state);
  if (!rules.refreshByItemOrCondition) return [];
  if (conditionType && !rules.conditionTriggers.includes(conditionType)) return [];

  const targetIds = actorId && actorId !== 'all'
    ? [resolveShopActorId(state, actorId)]
    : Object.keys(state.characterShops || {});

  const granted = [];
  for (const aid of targetIds) {
    const cShop = state.characterShops[aid];
    if (!cShop) continue;
    cShop.conditionRefreshCharges = (Number(cShop.conditionRefreshCharges) || 0) + 1;
    cShop.conditionRefreshReady = true;
    granted.push(aid);
  }
  return granted;
}

export function checkShopRefreshEligibility(state, actorId) {
  ensureRichSystems(state);
  const rules = getEffectiveShopRules(state);
  const resolved = resolveShopActorId(state, actorId || state.activeShopActorId || 'pc');
  const cShop = state.characterShops[resolved] || state.shop;

  const turnsSinceRefresh = Math.max(0, Math.trunc(Number(cShop.turnsSinceRefresh) || 0));
  const cooldownTurns = rules.cooldownTurns;
  const turnsRemaining = Math.max(0, cooldownTurns - turnsSinceRefresh);

  const worldDay = Math.max(1, Math.trunc(Number(state.worldDay) || 1));
  const lastRefreshedDay = Math.max(1, Math.trunc(Number(cShop.lastRefreshedDay) || 1));
  const daysSinceRefresh = Math.max(0, worldDay - lastRefreshedDay);
  const daysRemaining = rules.autoRefreshEveryDays > 0
    ? Math.max(0, rules.autoRefreshEveryDays - daysSinceRefresh)
    : null;
  const dayCycleReady = Boolean(rules.autoRefreshEveryDays > 0 && daysSinceRefresh >= rules.autoRefreshEveryDays);

  const cardRefreshCharges = Math.max(0, Math.trunc(Number(cShop.cardRefreshCharges) || 0));
  const cardRefreshReady = Boolean(rules.refreshOnCardGain && cardRefreshCharges > 0);

  const conditionRefreshCharges = Math.max(0, Math.trunc(Number(cShop.conditionRefreshCharges) || 0));
  const conditionRefreshReady = Boolean(rules.refreshByItemOrCondition && conditionRefreshCharges > 0);

  const invVouchers = (state.inventory || [])
    .filter((it) => it && Number(it.qty) > 0 && (it.tplId === 'cons-refresh-voucher' || (it.effect && it.effect.grantShopRefreshCharge)))
    .reduce((acc, it) => acc + Number(it.qty), 0);
  const storedVouchers = Math.max(0, Math.trunc(Number(cShop.voucherRefreshCharges) || 0));
  const voucherCount = invVouchers + storedVouchers;
  const voucherReady = Boolean(rules.refreshByItemOrCondition && voucherCount > 0);

  const goldUnlockedByTurns = Boolean(rules.allowGoldRefreshAfterCooldown && turnsRemaining === 0);
  const refreshCost = Math.max(0, Math.trunc(Number(cShop.refreshCost) || 15));
  const balance = state.economy.balance;
  const goldCooldownReady = Boolean(goldUnlockedByTurns && balance >= refreshCost);

  let recommendedTrigger = null;
  if (dayCycleReady) recommendedTrigger = 'day-cycle';
  else if (cardRefreshReady) recommendedTrigger = 'card-charge';
  else if (conditionRefreshReady) recommendedTrigger = 'condition-charge';
  else if (voucherReady) recommendedTrigger = 'voucher-item';
  else if (goldCooldownReady) recommendedTrigger = 'cooldown-gold';

  const canRefreshNow = recommendedTrigger !== null;

  let statusBadge = '';
  if (dayCycleReady) {
    statusBadge = `🌅 已满 ${rules.autoRefreshEveryDays} 日周期 · 可免费补货刷新`;
  } else if (cardRefreshReady) {
    statusBadge = `🃏 得卡共鸣 · 可免费刷新货架（剩余 ${cardRefreshCharges} 次）`;
  } else if (conditionRefreshReady) {
    statusBadge = `✨ 剧情里程碑达成 · 可免费刷新货架（剩余 ${conditionRefreshCharges} 次）`;
  } else if (voucherReady) {
    statusBadge = `🎫 可消耗「行商刷新令」立即补货（持有 ${voucherCount}）`;
  } else if (!rules.allowGoldRefreshAfterCooldown) {
    statusBadge = `🔒 已禁金币强刷（需得卡 / 满 ${rules.autoRefreshEveryDays} 日 / 刷新令 / 达成里程碑）`;
  } else if (turnsRemaining > 0) {
    statusBadge = `⏳ 距下次常规补货还需 ${turnsRemaining} 回合（得卡或持刷新令可即刻刷新）`;
  } else if (balance < refreshCost) {
    statusBadge = `💰 冷却已就绪，但余额不足（需 ${refreshCost} ${state.economy.currencyName}）`;
  } else {
    statusBadge = `🔄 冷却已就绪 · 可花费 ${refreshCost} ${state.economy.currencyName}补货`;
  }

  cShop.cardRefreshReady = cardRefreshReady;
  cShop.conditionRefreshReady = conditionRefreshReady;
  cShop.dayCycleReady = dayCycleReady;

  return {
    actorId: resolved,
    shopTitle: cShop.shopTitle || '专属货架',
    canRefreshNow,
    recommendedTrigger,
    turnsSinceRefresh,
    cooldownTurns,
    turnsRemaining,
    worldDay,
    lastRefreshedDay,
    daysSinceRefresh,
    daysRemaining,
    dayCycleReady,
    cardRefreshCharges,
    cardRefreshReady,
    conditionRefreshCharges,
    conditionRefreshReady,
    voucherCount,
    voucherReady,
    allowGoldRefreshAfterCooldown: rules.allowGoldRefreshAfterCooldown,
    goldUnlockedByTurns,
    goldCooldownReady,
    refreshCost,
    balance,
    statusBadge,
  };
}

function formatLegacyItemLabel(invItem) {
  if (!invItem || !invItem.name) return '';
  if (invItem.legacyRaw && invItem.qty === 1 && !invItem.equipped) {
    return invItem.name;
  }
  const suffixParts = [];
  if (invItem.equipped) {
    suffixParts.push(invItem.rollBonus ? `已装备 +${invItem.rollBonus}` : '已装备');
  }
  if (Number(invItem.qty) > 1) {
    suffixParts.push(`×${invItem.qty}`);
  }
  return suffixParts.length ? `${invItem.name} [${suffixParts.join(' ')}]` : invItem.name;
}

export function syncPlayerLegacyAliases(state) {
  if (!state || typeof state !== 'object') return;
  if (state.player && typeof state.player === 'object') {
    if (Array.isArray(state.inventory)) {
      state.player.items = state.inventory
        .filter((it) => it && it.name && Number(it.qty) > 0)
        .map(formatLegacyItemLabel);
    }
    if (state.skillTree && typeof state.skillTree === 'object') {
      state.player.skillTree = state.skillTree;
    }
  }
}

function inferGenreCurrencyPreset(state) {
  const wfEco = state && state.worldFramework && (state.worldFramework.economyPreset || state.worldFramework);
  if (wfEco && typeof wfEco.currencyName === 'string' && wfEco.currencyName.trim()) {
    return {
      currencyName: wfEco.currencyName.trim(),
      currencySymbol: (typeof wfEco.currencySymbol === 'string' && wfEco.currencySymbol.trim()) || wfEco.currencyName.trim(),
      tokenName: (typeof wfEco.tokenName === 'string' && wfEco.tokenName.trim()) || '命运徽章',
      startingBalance: Number.isFinite(Number(wfEco.startingBalance)) ? Math.max(0, Math.trunc(Number(wfEco.startingBalance))) : 150,
    };
  }
  const genre = state && state.flags && typeof state.flags.genre === 'string' ? state.flags.genre : '';
  if (genre === 'cyberpunk' || genre === 'space') return { ...CURRENCY_PRESETS.credits, startingBalance: 150 };
  if (genre === 'xianxia') return { ...CURRENCY_PRESETS.spirit_stone, startingBalance: 150 };
  if (genre === 'mystery') return { ...CURRENCY_PRESETS.silver, startingBalance: 150 };
  return { ...CURRENCY_PRESETS.gold, startingBalance: 150 };
}

/**
 * 幂等补齐所有 v2.0 经济、商店、结构化背包、扑克/三卡组随机台、技能树与等级成长字段。
 * 完全兼容动态 `state.worldFramework`，并无损保留旧存档的全部原有字段与主角物品！
 */
export function ensureRichSystems(state, rng = defaultRng) {
  if (!state || typeof state !== 'object') {
    throw new Error('state 必须是合法存档对象。');
  }

  // 1) Economy
  const preset = inferGenreCurrencyPreset(state);
  const rawEco = state.economy && typeof state.economy === 'object' ? state.economy : {};
  const defaultBal = Number.isFinite(Number(preset.startingBalance)) ? preset.startingBalance : 150;
  const balance = Number.isFinite(Number(rawEco.balance)) ? Math.max(0, Math.trunc(Number(rawEco.balance))) : defaultBal;
  state.economy = {
    currencyName: typeof rawEco.currencyName === 'string' && rawEco.currencyName.trim()
      ? rawEco.currencyName.trim()
      : preset.currencyName,
    currencySymbol: typeof rawEco.currencySymbol === 'string' && rawEco.currencySymbol.trim()
      ? rawEco.currencySymbol.trim()
      : preset.currencySymbol,
    balance,
    tokenName: typeof rawEco.tokenName === 'string' && rawEco.tokenName.trim()
      ? rawEco.tokenName.trim()
      : preset.tokenName,
    tokens: Number.isFinite(Number(rawEco.tokens)) ? Math.max(0, Math.trunc(Number(rawEco.tokens))) : 2,
    totalEarned: Number.isFinite(Number(rawEco.totalEarned)) ? Math.max(balance, Math.trunc(Number(rawEco.totalEarned))) : balance,
    totalSpent: Number.isFinite(Number(rawEco.totalSpent)) ? Math.max(0, Math.trunc(Number(rawEco.totalSpent))) : 0,
    discountRate: Number.isFinite(Number(rawEco.discountRate))
      ? clamp(Number(rawEco.discountRate), 0.5, 1.5)
      : 1.0,
    ledger: Array.isArray(rawEco.ledger) ? rawEco.ledger.slice(-60) : [],
  };

  // 2) Structured Inventory (preserving any legacy player.items strings!)
  if (!Array.isArray(state.inventory)) {
    state.inventory = [];
    const legacyItems = state.player && Array.isArray(state.player.items) ? state.player.items : [];
    for (let i = 0; i < legacyItems.length; i += 1) {
      const rawName = typeof legacyItems[i] === 'string' ? legacyItems[i].trim() : '';
      if (!rawName) continue;
      state.inventory.push({
        id: `inv-legacy-${i + 1}`,
        tplId: 'legacy-item',
        name: rawName,
        category: 'equipment',
        rarity: 'common',
        qty: 1,
        price: 20,
        equipSlot: null,
        equipped: false,
        rollBonus: 0,
        targetSkills: [],
        effectText: '剧情随身物品',
        consumable: false,
        legacyRaw: true,
      });
    }
  } else {
    state.inventory = state.inventory
      .filter((it) => it && typeof it === 'object' && typeof it.name === 'string' && Number(it.qty) > 0)
      .map((it, idx) => ({
        id: typeof it.id === 'string' && it.id ? it.id : `inv-${idx + 1}`,
        tplId: typeof it.tplId === 'string' && it.tplId ? it.tplId : 'custom-item',
        name: it.name.trim(),
        category: ITEM_CATEGORY_META[it.category] ? it.category : 'consumable',
        rarity: RARITY_META[it.rarity] ? it.rarity : 'common',
        qty: Math.max(1, Math.trunc(Number(it.qty) || 1)),
        price: Math.max(0, Math.trunc(Number(it.price) || 0)),
        equipSlot: it.equipSlot || null,
        equipped: Boolean(it.equipped),
        rollBonus: Number.isFinite(Number(it.rollBonus)) ? Math.trunc(Number(it.rollBonus)) : 0,
        targetSkills: Array.isArray(it.targetSkills) ? it.targetSkills.map(String) : [],
        effectText: typeof it.effectText === 'string' ? it.effectText : '',
        consumable: Boolean(it.consumable),
        ...(it.effect && typeof it.effect === 'object' ? { effect: { ...it.effect } } : {}),
        ...(it.legacyRaw ? { legacyRaw: true } : {}),
      }));
  }

  // 3) Per-Character Personal Shops & Legacy Primary Shop Alias
  const rawProgPre = state.progression && typeof state.progression === 'object' ? state.progression : {};
  const level = Number.isFinite(Number(rawProgPre.level)) ? Math.max(1, Math.trunc(Number(rawProgPre.level))) : 1;
  state.progression = {
    level,
    xp: Number.isFinite(Number(rawProgPre.xp)) ? Math.max(0, Math.trunc(Number(rawProgPre.xp))) : 0,
    nextLevelXp: Number.isFinite(Number(rawProgPre.nextLevelXp)) && Number(rawProgPre.nextLevelXp) > 0
      ? Math.trunc(Number(rawProgPre.nextLevelXp))
      : Math.round(100 * (1 + (level - 1) * 0.35)),
    skillPoints: Number.isFinite(Number(rawProgPre.skillPoints)) ? Math.max(0, Math.trunc(Number(rawProgPre.skillPoints))) : 4,
    statPoints: Number.isFinite(Number(rawProgPre.statPoints)) ? Math.max(0, Math.trunc(Number(rawProgPre.statPoints))) : 1,
  };

  const existingTreeSource = (state.skillTree && typeof state.skillTree === 'object')
    ? state.skillTree
    : (state.player && state.player.skillTree && typeof state.player.skillTree === 'object'
      ? state.player.skillTree
      : null);
  state.skillTree = buildSkillTreeForState(state, existingTreeSource);

  ensureCharacterShops(state, rng);

  // 4) Randomizers (54-card Poker + 3 TRPG card decks + Coin/Stick/Wheel)
  const rawRand = state.randomizers && typeof state.randomizers === 'object' ? state.randomizers : {};
  const rawPoker = rawRand.poker && typeof rawRand.poker === 'object' ? rawRand.poker : null;
  const poker = rawPoker && Array.isArray(rawPoker.drawPile) && Array.isArray(rawPoker.hand)
    ? {
        drawPile: rawPoker.drawPile,
        hand: rawPoker.hand,
        discardPile: Array.isArray(rawPoker.discardPile) ? rawPoker.discardPile : [],
        lastEvaluation: rawPoker.lastEvaluation || evaluatePokerHand(rawPoker.hand),
      }
    : buildFreshPokerState(rng);

  const rawDecks = rawRand.decks && typeof rawRand.decks === 'object' ? rawRand.decks : {};
  const decks = {};
  for (const deckType of ['identity', 'ability', 'item']) {
    const d = rawDecks[deckType];
    if (d && Array.isArray(d.drawPile) && Array.isArray(d.hand)) {
      decks[deckType] = {
        deckType,
        drawPile: d.drawPile,
        hand: d.hand,
        discardPile: Array.isArray(d.discardPile) ? d.discardPile : [],
      };
    } else {
      decks[deckType] = buildFreshDeckState(state, deckType, rng);
    }
  }

  state.randomizers = {
    poker,
    decks,
    activeIdentity: rawRand.activeIdentity && typeof rawRand.activeIdentity === 'object'
      ? rawRand.activeIdentity
      : null,
    activeAbilityBoosts: Array.isArray(rawRand.activeAbilityBoosts) ? rawRand.activeAbilityBoosts : [],
    nextRollBuff: rawRand.nextRollBuff && typeof rawRand.nextRollBuff === 'object'
      ? rawRand.nextRollBuff
      : null,
    lastCoin: rawRand.lastCoin || null,
    lastFortuneStick: rawRand.lastFortuneStick || null,
    lastWheel: rawRand.lastWheel || null,
    history: Array.isArray(rawRand.history) ? rawRand.history.slice(-40) : [],
  };

  syncPlayerLegacyAliases(state);
  return state;
}

/**
 * 当 `state.worldFramework` 被预设载入或 AI `forge_world` 动态重铸后，
 * 一键同步刷新货币名称、专属商城货架、专属技能树（自动退还旧技能树已投入点数）与三大专属卡组！
 */
export function syncWorldFrameworkToSystems(state, rng = defaultRng) {
  if (!state || typeof state !== 'object') return state;
  const prevTree = (state.skillTree && typeof state.skillTree === 'object')
    ? state.skillTree
    : (state.player && state.player.skillTree && typeof state.player.skillTree === 'object' ? state.player.skillTree : null);
  const oldSpent = Object.values(prevTree || {}).reduce((acc, sk) => acc + (Number(sk && sk.level) || 0), 0);

  ensureRichSystems(state, rng);
  const preset = inferGenreCurrencyPreset(state);
  state.economy.currencyName = preset.currencyName;
  state.economy.currencySymbol = preset.currencySymbol;
  state.economy.tokenName = preset.tokenName;

  // 退还不在新技能树中的旧技能已分配点数，保证玩家技能点不流失
  const nextTree = buildSkillTreeForState(state, prevTree);
  const newKept = Object.values(nextTree).reduce((acc, sk) => acc + (Number(sk && sk.level) || 0), 0);
  if (oldSpent > newKept) {
    state.progression.skillPoints += (oldSpent - newKept);
  }
  state.skillTree = nextTree;

  for (const [aid, cShop] of Object.entries(state.characterShops || {})) {
    if (!cShop) continue;
    cShop.stock = pickShopStock(state, cShop.tier || 1, 8, rng, {
      actorId: aid,
      specialtySkills: cShop.specialtySkills,
      domainKeywords: cShop.domainKeywords,
    });
    cShop.lastRefreshedAt = nowIso();
  }
  ensureCharacterShops(state, rng);

  for (const deckType of ['identity', 'ability', 'item']) {
    state.randomizers.decks[deckType] = buildFreshDeckState(state, deckType, rng);
  }
  syncPlayerLegacyAliases(state);
  return state;
}

/* -------------------------------------------------------------------------- */
/* 8. 经济与商城操作函数                                                         */
/* -------------------------------------------------------------------------- */

export function setCurrencyPreset(state, presetOrCustom = {}) {
  ensureRichSystems(state);
  if (typeof presetOrCustom === 'string' && CURRENCY_PRESETS[presetOrCustom]) {
    const p = CURRENCY_PRESETS[presetOrCustom];
    state.economy.currencyName = p.currencyName;
    state.economy.currencySymbol = p.currencySymbol;
    state.economy.tokenName = p.tokenName;
    return state.economy;
  }
  if (presetOrCustom && typeof presetOrCustom === 'object') {
    if (typeof presetOrCustom.preset === 'string' && CURRENCY_PRESETS[presetOrCustom.preset]) {
      const p = CURRENCY_PRESETS[presetOrCustom.preset];
      state.economy.currencyName = p.currencyName;
      state.economy.currencySymbol = p.currencySymbol;
      state.economy.tokenName = p.tokenName;
    }
    if (typeof presetOrCustom.currencyName === 'string' && presetOrCustom.currencyName.trim()) {
      state.economy.currencyName = presetOrCustom.currencyName.trim().slice(0, 20);
    }
    if (typeof presetOrCustom.currencySymbol === 'string' && presetOrCustom.currencySymbol.trim()) {
      state.economy.currencySymbol = presetOrCustom.currencySymbol.trim().slice(0, 10);
    }
    if (typeof presetOrCustom.tokenName === 'string' && presetOrCustom.tokenName.trim()) {
      state.economy.tokenName = presetOrCustom.tokenName.trim().slice(0, 20);
    }
  }
  return state.economy;
}

export function getEffectiveShopDiscount(state) {
  ensureRichSystems(state);
  let rate = Number(state.economy.discountRate) || 1.0;
  const appraisalLv = state.skillTree && state.skillTree.appraisal ? state.skillTree.appraisal.level : 0;
  if (appraisalLv >= 5) rate *= 0.85;
  else if (appraisalLv >= 3) rate *= 0.9;
  const activeId = state.randomizers && state.randomizers.activeIdentity;
  if (activeId && Number.isFinite(Number(activeId.discountRate))) {
    rate *= Number(activeId.discountRate);
  }
  return clamp(Number(rate.toFixed(3)), 0.4, 1.5);
}

export function adjustCurrency(state, delta = 0, options = {}) {
  ensureRichSystems(state);
  const amount = Math.trunc(Number(delta) || 0);
  const tokenDelta = Math.trunc(Number(options.tokenDelta) || 0);
  const allowNegative = options.allowNegative === true;

  if (!allowNegative && amount < 0 && state.economy.balance + amount < 0) {
    const err = new Error(`余额不足：当前拥有 ${state.economy.balance} ${state.economy.currencyName}，需要 ${Math.abs(amount)} ${state.economy.currencyName}。`);
    err.code = 'INSUFFICIENT_FUNDS';
    throw err;
  }
  if (!allowNegative && tokenDelta < 0 && state.economy.tokens + tokenDelta < 0) {
    const err = new Error(`${state.economy.tokenName}不足：当前 ${state.economy.tokens}，需要 ${Math.abs(tokenDelta)}。`);
    err.code = 'INSUFFICIENT_TOKENS';
    throw err;
  }

  state.economy.balance = allowNegative ? (state.economy.balance + amount) : Math.max(0, state.economy.balance + amount);
  state.economy.tokens = allowNegative ? (state.economy.tokens + tokenDelta) : Math.max(0, state.economy.tokens + tokenDelta);

  if (amount > 0) state.economy.totalEarned += amount;
  else if (amount < 0) state.economy.totalSpent += Math.abs(amount);

  const entry = {
    id: makeUid('tx'),
    delta: amount,
    tokenDelta,
    balanceAfter: state.economy.balance,
    tokensAfter: state.economy.tokens,
    reason: typeof options.reason === 'string' && options.reason.trim()
      ? options.reason.trim()
      : (amount >= 0 ? '收入结算' : '消费支出'),
    time: nowIso(),
  };
  if (amount !== 0 || tokenDelta !== 0 || options.reason) {
    state.economy.ledger.push(entry);
    if (state.economy.ledger.length > 60) {
      state.economy.ledger = state.economy.ledger.slice(-60);
    }
  }

  return {
    balance: state.economy.balance,
    tokens: state.economy.tokens,
    delta: amount,
    tokenDelta,
    entry,
  };
}

function findItemTemplate(state, tplIdOrSpec) {
  const effective = getEffectiveItemCatalog(state);
  if (typeof tplIdOrSpec === 'string') {
    return effective.find((x) => x.tplId === tplIdOrSpec)
      || ITEM_CATALOG.find((x) => x.tplId === tplIdOrSpec)
      || null;
  }
  if (tplIdOrSpec && typeof tplIdOrSpec === 'object') {
    if (tplIdOrSpec.tplId) {
      const found = effective.find((x) => x.tplId === tplIdOrSpec.tplId)
        || ITEM_CATALOG.find((x) => x.tplId === tplIdOrSpec.tplId);
      if (found) return found;
    }
    return tplIdOrSpec;
  }
  return null;
}

export function grantInventoryItem(state, tplIdOrSpec, qty = 1, rng = defaultRng) {
  ensureRichSystems(state, rng);
  const count = Math.max(1, Math.trunc(Number(qty) || 1));
  const tpl = findItemTemplate(state, tplIdOrSpec);

  if (!tpl || !tpl.name) {
    const err = new Error(`找不到物品模板：${String(tplIdOrSpec)}`);
    err.code = 'ITEM_NOT_FOUND';
    throw err;
  }
  if ((tpl.requiresDeadRevivalLaw || (tpl.effect && tpl.effect.reviveDeadAlly)) && !isDeadRevivalAllowed(state)) {
    const err = new Error('当前世界观生死法则禁止亡者复活类圣物现世。');
    err.code = 'RESURRECTION_FORBIDDEN_BY_LAW';
    throw err;
  }

  const tplId = tpl.tplId || 'custom-item';
  const stackable = Boolean(tpl.consumable) || tpl.category === 'consumable' || tpl.category === 'skillbook' || tpl.category === 'mystery_pack';
  let existing = stackable ? state.inventory.find((it) => it.tplId === tplId && !it.legacyRaw) : null;

  if (existing) {
    existing.qty += count;
  } else {
    existing = {
      id: makeUid('inv', rng),
      tplId,
      name: tpl.name,
      category: tpl.category || 'consumable',
      rarity: tpl.rarity || 'common',
      qty: count,
      price: Number.isFinite(Number(tpl.price)) ? Math.trunc(Number(tpl.price)) : 30,
      equipSlot: tpl.equipSlot || null,
      equipped: Boolean(tpl.autoEquip) && Boolean(tpl.equipSlot),
      rollBonus: Number.isFinite(Number(tpl.rollBonus)) ? Math.trunc(Number(tpl.rollBonus)) : 0,
      targetSkills: Array.isArray(tpl.targetSkills) ? tpl.targetSkills.slice() : [],
      effectText: tpl.effectText || '',
      consumable: Boolean(tpl.consumable),
      ...(tpl.effect && typeof tpl.effect === 'object' ? { effect: { ...tpl.effect } } : {}),
    };
    if (existing.equipped && existing.equipSlot) {
      for (const other of state.inventory) {
        if (other.equipSlot === existing.equipSlot) other.equipped = false;
      }
    }
    state.inventory.push(existing);
  }

  syncPlayerLegacyAliases(state);
  return existing;
}

export function refreshShop(state, options = {}, rng = defaultRng) {
  ensureRichSystems(state, rng);
  const count = Number.isFinite(Number(options.count)) ? clamp(Math.trunc(Number(options.count)), 4, 16) : 8;

  // 支持一次性强制刷新全员专属商店（如无限章节过关结算或后台运维全刷）
  if (options.actorId === 'all' && (options.free === true || options.force === true || options.trigger === 'admin-force')) {
    for (const [aid, cShop] of Object.entries(state.characterShops || {})) {
      if (!cShop) continue;
      if (Number.isFinite(Number(options.tier))) {
        cShop.tier = clamp(Math.trunc(Number(options.tier)), 1, 5);
      }
      cShop.stock = pickShopStock(state, cShop.tier, count, rng, {
        actorId: aid,
        specialtySkills: cShop.specialtySkills,
        domainKeywords: cShop.domainKeywords,
      });
      cShop.turnsSinceRefresh = 0;
      cShop.lastRefreshedDay = Math.max(1, Math.trunc(Number(state.worldDay) || 1));
      cShop.dayCycleReady = false;
      cShop.lastRefreshedAt = nowIso();
    }
    return {
      actorId: 'all',
      triggerUsed: 'admin-force',
      costPaid: 0,
      tier: state.shop.tier,
      stock: state.shop.stock,
      characterShops: state.characterShops,
      balance: state.economy.balance,
    };
  }

  const resolvedId = resolveShopActorId(state, options.actorId || state.activeShopActorId || 'pc');
  const isForceFree = options.free === true || options.force === true || options.trigger === 'admin-force';
  const elig = checkShopRefreshEligibility(state, resolvedId);
  const cShop = state.characterShops[resolvedId] || state.shop;
  if (options.actorId) {
    state.activeShopActorId = resolvedId;
    state.shop = cShop;
  }

  if (Number.isFinite(Number(options.tier))) {
    cShop.tier = clamp(Math.trunc(Number(options.tier)), 1, 5);
  }

  const requestedTrigger = isForceFree
    ? 'admin-force'
    : (typeof options.trigger === 'string' && options.trigger.trim() ? options.trigger.trim() : elig.recommendedTrigger);

  let costPaid = 0;

  if (requestedTrigger === 'admin-force') {
    costPaid = 0;
  } else if (requestedTrigger === 'day-cycle') {
    if (!elig.dayCycleReady) {
      const err = new Error(`尚未到达周期补货天数（还需 ${elig.daysRemaining ?? 1} 日）。`);
      err.code = 'SHOP_DAY_CYCLE_NOT_READY';
      throw err;
    }
    costPaid = 0;
  } else if (requestedTrigger === 'card-charge') {
    if (!elig.cardRefreshReady) {
      const err = new Error('当前没有可用的「得卡共鸣刷新」次数，抽取或赢得新卡牌后即可解锁！');
      err.code = 'SHOP_NO_CARD_REFRESH_CHARGE';
      throw err;
    }
    cShop.cardRefreshCharges = Math.max(0, (Number(cShop.cardRefreshCharges) || 1) - 1);
    costPaid = 0;
  } else if (requestedTrigger === 'condition-charge') {
    if (!elig.conditionRefreshReady) {
      const err = new Error('当前没有可用的剧情里程碑刷新次数。');
      err.code = 'SHOP_NO_CONDITION_REFRESH_CHARGE';
      throw err;
    }
    cShop.conditionRefreshCharges = Math.max(0, (Number(cShop.conditionRefreshCharges) || 1) - 1);
    costPaid = 0;
  } else if (requestedTrigger === 'voucher-item') {
    if (!elig.voucherReady) {
      const err = new Error('背包中没有「行商刷新令」或可用刷新券。');
      err.code = 'SHOP_NO_REFRESH_VOUCHER';
      throw err;
    }
    if ((Number(cShop.voucherRefreshCharges) || 0) > 0) {
      cShop.voucherRefreshCharges -= 1;
    } else {
      const vIdx = state.inventory.findIndex(
        (it) => it && Number(it.qty) > 0 && (it.tplId === 'cons-refresh-voucher' || (it.effect && it.effect.grantShopRefreshCharge)),
      );
      if (vIdx !== -1) {
        state.inventory[vIdx].qty -= 1;
        if (state.inventory[vIdx].qty <= 0) state.inventory.splice(vIdx, 1);
        syncPlayerLegacyAliases(state);
      }
    }
    costPaid = 0;
  } else if (requestedTrigger === 'cooldown-gold') {
    if (!elig.allowGoldRefreshAfterCooldown) {
      const err = new Error(elig.statusBadge);
      err.code = 'SHOP_GOLD_REFRESH_DISABLED';
      throw err;
    }
    if (elig.turnsRemaining > 0) {
      const err = new Error(elig.statusBadge);
      err.code = 'SHOP_REFRESH_COOLDOWN';
      throw err;
    }
    costPaid = cShop.refreshCost;
    if (costPaid > 0) {
      adjustCurrency(state, -costPaid, { reason: `刷新「${cShop.shopTitle}」货架` });
    }
  } else {
    // 无可用免费次数且常规金币刷新处于冷却或被禁
    const err = new Error(elig.statusBadge);
    err.code = elig.allowGoldRefreshAfterCooldown ? 'SHOP_REFRESH_COOLDOWN' : 'SHOP_GOLD_REFRESH_DISABLED';
    throw err;
  }

  cShop.stock = pickShopStock(state, cShop.tier, count, rng, {
    actorId: resolvedId,
    specialtySkills: cShop.specialtySkills,
    domainKeywords: cShop.domainKeywords,
  });
  cShop.turnsSinceRefresh = 0;
  cShop.lastRefreshedDay = Math.max(1, Math.trunc(Number(state.worldDay) || 1));
  cShop.lastRefreshedAt = nowIso();
  state.characterShops[resolvedId] = cShop;
  state.shop = state.characterShops[state.activeShopActorId] || cShop;

  const nextEligibility = checkShopRefreshEligibility(state, resolvedId);
  return {
    actorId: resolvedId,
    shopTitle: cShop.shopTitle,
    triggerUsed: requestedTrigger,
    costPaid,
    tier: cShop.tier,
    stock: cShop.stock,
    balance: state.economy.balance,
    eligibility: nextEligibility,
  };
}

function executeMysteryPackEffect(state, effect, sourceName, rng = defaultRng) {
  const drawnCards = [];
  const notes = [];
  let bonusGold = 0;

  if (Array.isArray(effect.packDraws)) {
    for (const spec of effect.packDraws) {
      const res = drawCard(state, spec.deck, spec.count || 1, rng);
      drawnCards.push(...res.drawn);
      if (res.drawn.length) {
        notes.push(`抽得${res.deckLabel}：${res.drawn.map((c) => `【${c.name}】`).join('、')}`);
      }
    }
  }
  if (Number(effect.packPokerCount) > 0) {
    const pRes = drawPoker(state, effect.packPokerCount, rng);
    notes.push(`抽得扑克：${pRes.drawn.map((c) => c.label).join(' ')}（${pRes.evaluation.comboLabel}）`);
  }
  if (Array.isArray(effect.bonusGoldRange) && effect.bonusGoldRange.length === 2) {
    bonusGold = randInt(effect.bonusGoldRange[0], effect.bonusGoldRange[1], rng);
    adjustCurrency(state, bonusGold, { reason: `${sourceName}开包彩金` });
    notes.push(`开出彩金 +${bonusGold} ${state.economy.currencyName}`);
  }
  if (Number(effect.fateRerollDelta) > 0 && state.directorConfig && state.directorConfig.rollConfig) {
    const fr = state.directorConfig.rollConfig.fateRerolls;
    fr.current = Math.min(Math.max(fr.max, fr.current + effect.fateRerollDelta), fr.max + 3);
    notes.push(`命运重投点 +${effect.fateRerollDelta}`);
  }
  if (Number(effect.grantSkillPoints) > 0) {
    grantProgression(state, { skillPoints: effect.grantSkillPoints, reason: sourceName });
    notes.push(`自由技能点 +${effect.grantSkillPoints}`);
  }
  return { drawnCards, bonusGold, summary: notes.join('；') || `已开启 ${sourceName}` };
}

export function buyShopItem(state, shopIdOrTplId, options = {}, rng = defaultRng) {
  ensureRichSystems(state, rng);
  const qty = Math.max(1, Math.trunc(Number(options.qty) || 1));

  let targetActorId = resolveShopActorId(state, options.actorId || state.activeShopActorId || 'pc');
  let targetShop = state.characterShops[targetActorId] || state.shop;
  let stockEntry = Array.isArray(targetShop && targetShop.stock)
    ? targetShop.stock.find((s) => s.stockId === shopIdOrTplId || s.tplId === shopIdOrTplId)
    : null;

  // 若未显式传 actorId 或传入了其他角色专属货架的唯一 stockId，自动跨全员专属商店定位
  if (!stockEntry && !options.actorId) {
    if (Array.isArray(state.shop && state.shop.stock)) {
      stockEntry = state.shop.stock.find((s) => s.stockId === shopIdOrTplId || s.tplId === shopIdOrTplId) || null;
    }
    if (!stockEntry && state.characterShops) {
      for (const [aid, cShop] of Object.entries(state.characterShops)) {
        const hit = Array.isArray(cShop && cShop.stock)
          ? cShop.stock.find((s) => s.stockId === shopIdOrTplId || s.tplId === shopIdOrTplId)
          : null;
        if (hit) {
          targetActorId = aid;
          targetShop = cShop;
          stockEntry = hit;
          break;
        }
      }
    }
  }

  if (!stockEntry) {
    const err = new Error(`当前商店货架上找不到该商品：${String(shopIdOrTplId)}`);
    err.code = 'SHOP_ITEM_NOT_FOUND';
    throw err;
  }
  if (stockEntry.stock < qty) {
    const err = new Error(`「${stockEntry.name}」库存不足（剩余 ${stockEntry.stock}）。`);
    err.code = 'SHOP_OUT_OF_STOCK';
    throw err;
  }

  const tpl = findItemTemplate(state, stockEntry.tplId) || stockEntry;
  if ((tpl.requiresDeadRevivalLaw || (tpl.effect && tpl.effect.reviveDeadAlly)) && !isDeadRevivalAllowed(state)) {
    const err = new Error('当前世界观为现实无复活法则，不可购买亡者复活圣物。');
    err.code = 'RESURRECTION_FORBIDDEN_BY_LAW';
    throw err;
  }

  const discount = getEffectiveShopDiscount(state);
  const unitPrice = Math.max(1, Math.round(stockEntry.price * discount));
  const totalCost = unitPrice * qty;

  adjustCurrency(state, -totalCost, { reason: `购买「${stockEntry.name}」×${qty}` });
  stockEntry.stock -= qty;

  const autoOpenPack = options.autoOpenPack !== false;

  if (tpl.category === 'mystery_pack' && autoOpenPack && tpl.effect) {
    const packResults = [];
    const allDrawn = [];
    for (let i = 0; i < qty; i += 1) {
      const opened = executeMysteryPackEffect(state, tpl.effect, tpl.name, rng);
      packResults.push(opened.summary);
      allDrawn.push(...opened.drawnCards);
    }
    return {
      bought: stockEntry.name,
      category: tpl.category,
      qty,
      unitPrice,
      totalCost,
      discountApplied: discount,
      balance: state.economy.balance,
      openedPack: true,
      drawnCards: allDrawn,
      item: null,
      summary: `花费 ${totalCost} ${state.economy.currencyName}购买并开启「${stockEntry.name}」×${qty}：${packResults.join(' ｜ ')}`,
    };
  }

  const invItem = grantInventoryItem(state, tpl, qty, rng);
  if (tpl.category === 'equipment' && options.autoEquip === true && invItem.equipSlot) {
    toggleEquipItem(state, invItem.id, true);
  }

  return {
    bought: stockEntry.name,
    category: tpl.category,
    qty,
    unitPrice,
    totalCost,
    discountApplied: discount,
    balance: state.economy.balance,
    openedPack: false,
    drawnCards: [],
    item: invItem,
    summary: `花费 ${totalCost} ${state.economy.currencyName}购入「${stockEntry.name}」×${qty}。`,
  };
}

export function sellInventoryItem(state, itemId, qty = 1) {
  ensureRichSystems(state);
  const count = Math.max(1, Math.trunc(Number(qty) || 1));
  const idx = state.inventory.findIndex((it) => it.id === itemId || it.tplId === itemId);
  if (idx === -1) {
    const err = new Error(`背包中找不到要出售的物品：${String(itemId)}`);
    err.code = 'INVENTORY_ITEM_NOT_FOUND';
    throw err;
  }
  const item = state.inventory[idx];
  if (item.qty < count) {
    const err = new Error(`「${item.name}」数量不足（拥有 ${item.qty}，欲售 ${count}）。`);
    err.code = 'INVENTORY_QTY_INSUFFICIENT';
    throw err;
  }

  const appraisalLv = state.skillTree && state.skillTree.appraisal ? state.skillTree.appraisal.level : 0;
  const sellRatio = appraisalLv >= 3 ? 0.65 : 0.5;
  const unitRefund = Math.max(1, Math.round((Number(item.price) || 20) * sellRatio));
  const refund = unitRefund * count;

  item.qty -= count;
  if (item.qty <= 0) {
    state.inventory.splice(idx, 1);
  }

  adjustCurrency(state, refund, { reason: `出售「${item.name}」×${count}` });
  syncPlayerLegacyAliases(state);

  return {
    sold: item.name,
    qty: count,
    refund,
    balance: state.economy.balance,
    summary: `出售「${item.name}」×${count}，回收 ${refund} ${state.economy.currencyName}。`,
  };
}

export function toggleEquipItem(state, itemId, forceEquipped) {
  ensureRichSystems(state);
  const item = state.inventory.find((it) => it.id === itemId || it.tplId === itemId);
  if (!item) {
    const err = new Error(`背包中找不到装备：${String(itemId)}`);
    err.code = 'INVENTORY_ITEM_NOT_FOUND';
    throw err;
  }
  const nextEquipped = typeof forceEquipped === 'boolean' ? forceEquipped : !item.equipped;
  if (nextEquipped && item.equipSlot) {
    for (const other of state.inventory) {
      if (other.id !== item.id && other.equipSlot === item.equipSlot) {
        other.equipped = false;
      }
    }
  }
  item.equipped = nextEquipped;
  syncPlayerLegacyAliases(state);
  return {
    item,
    equipped: item.equipped,
    summary: item.equipped
      ? `已装备「${item.name}」（${item.effectText || `+${item.rollBonus}`}）`
      : `已卸下「${item.name}」`,
  };
}

function findPartyTarget(state, targetActor, predicate) {
  const party = Array.isArray(state.party) ? state.party : [];
  if (typeof targetActor === 'string' && targetActor.trim()) {
    const needle = targetActor.trim().toLowerCase();
    const matched = party.find((m) => m && (
      String(m.id || '').toLowerCase() === needle
      || String(m.name || '').toLowerCase() === needle
    ));
    if (matched) return matched;
  }
  return party.find((m) => m && predicate(m)) || null;
}

function applyImmediateEffect(state, effect = {}, sourceName = '道具', options = {}, rng = defaultRng) {
  const notes = [];
  const player = state.player && typeof state.player === 'object' ? state.player : null;
  const medLv = state.skillTree && state.skillTree.medicine ? state.skillTree.medicine.level : 0;

  if (effect.reviveDeadAlly === true) {
    if (!isDeadRevivalAllowed(state)) {
      const err = new Error('当前世界观为现实无复活法则（realistic-no-resurrection），已阵亡角色不可复活！');
      err.code = 'RESURRECTION_FORBIDDEN_BY_LAW';
      throw err;
    }
    const target = findPartyTarget(state, options.targetActor, (m) => m.lifeStatus === 'dead');
    if (!target) {
      const err = new Error('队伍中当前没有处于已阵亡（dead）状态的同伴可供复活。');
      err.code = 'NO_DEAD_ALLY_TARGET';
      throw err;
    }
    target.lifeStatus = 'active';
    target.status = '重获新生';
    if (typeof target.maxHp === 'number') target.hp = Math.max(1, Math.ceil(target.maxHp * 0.6));
    const law = getResurrectionLawFromState(state);
    if (law === 'mystic-revival') {
      if (!Array.isArray(target.tags)) target.tags = [];
      if (!target.tags.includes('逆命归来·灵痕')) target.tags.push('逆命归来·灵痕');
    }
    notes.push(`成功将【${target.name}】从死亡彼岸唤回归队`);
  }

  if (effect.recallMiaAlly === true) {
    const target = findPartyTarget(
      state,
      options.targetActor,
      (m) => m.lifeStatus === 'mia_exited' || m.lifeStatus === 'incapacitated',
    );
    if (!target) {
      const err = new Error('队伍中当前没有失踪暂离（mia_exited）或重伤退场（incapacitated）的同伴。');
      err.code = 'NO_MIA_ALLY_TARGET';
      throw err;
    }
    target.lifeStatus = 'active';
    target.status = '接应归队';
    if (typeof target.maxHp === 'number') target.hp = Math.max(1, Math.ceil(target.maxHp * 0.75));
    notes.push(`已接应【${target.name}】重返队伍`);
  }

  if (Number.isFinite(Number(effect.hpDelta)) && Number(effect.hpDelta) !== 0) {
    let delta = Math.trunc(Number(effect.hpDelta));
    if (delta > 0 && medLv >= 3) delta += 2;
    if (player) {
      const before = Number.isFinite(Number(player.hp)) ? Number(player.hp) : 10;
      const maxHp = Number.isFinite(Number(player.maxHp)) ? Number(player.maxHp) : Math.max(10, before + Math.max(0, delta));
      player.hp = clamp(before + delta, 0, maxHp);
      notes.push(`生命 ${before}→${player.hp}`);
    } else {
      notes.push(`生命 ${delta > 0 ? `+${delta}` : delta}`);
    }
  }

  if (Number.isFinite(Number(effect.qiDelta)) && Number(effect.qiDelta) !== 0) {
    const delta = Math.trunc(Number(effect.qiDelta));
    if (player) {
      const before = Number.isFinite(Number(player.qi)) ? Number(player.qi) : 6;
      const maxQi = Number.isFinite(Number(player.maxQi)) ? Number(player.maxQi) : Math.max(6, before + Math.max(0, delta));
      player.qi = clamp(before + delta, 0, maxQi);
      notes.push(`精力 ${before}→${player.qi}`);
    } else {
      notes.push(`精力 ${delta > 0 ? `+${delta}` : delta}`);
    }
  }

  if (effect.clearConditions === true) {
    if (player && Array.isArray(player.conditions)) player.conditions = [];
    if (Array.isArray(state.party)) {
      for (const ally of state.party) {
        if (ally && Array.isArray(ally.conditions)) ally.conditions = [];
      }
    }
    notes.push('已净化负面异常状态');
  }

  if (typeof effect.grantTag === 'string' && effect.grantTag.trim()) {
    if (player) {
      if (!Array.isArray(player.tags)) player.tags = [];
      if (!player.tags.includes(effect.grantTag)) player.tags.push(effect.grantTag);
    }
    notes.push(`获得护持「${effect.grantTag}」`);
  }

  if (Number.isFinite(Number(effect.goldDelta)) && Number(effect.goldDelta) !== 0) {
    const gd = Math.trunc(Number(effect.goldDelta));
    adjustCurrency(state, gd, { reason: sourceName, allowNegative: true });
    notes.push(`${state.economy.currencyName} ${gd > 0 ? `+${gd}` : gd}`);
  }

  if (Array.isArray(effect.randomGoldRange) && effect.randomGoldRange.length === 2) {
    const rg = randInt(effect.randomGoldRange[0], effect.randomGoldRange[1], rng);
    adjustCurrency(state, rg, { reason: sourceName });
    notes.push(`随机获得 +${rg} ${state.economy.currencyName}`);
  }

  if (Number.isFinite(Number(effect.tokenDelta)) && Number(effect.tokenDelta) !== 0) {
    const td = Math.trunc(Number(effect.tokenDelta));
    adjustCurrency(state, 0, { tokenDelta: td, reason: sourceName, allowNegative: true });
    notes.push(`${state.economy.tokenName} ${td > 0 ? `+${td}` : td}`);
  }

  if (Number.isFinite(Number(effect.fateRerollDelta)) && Number(effect.fateRerollDelta) !== 0) {
    const fd = Math.trunc(Number(effect.fateRerollDelta));
    if (state.directorConfig && state.directorConfig.rollConfig && state.directorConfig.rollConfig.fateRerolls) {
      const fr = state.directorConfig.rollConfig.fateRerolls;
      fr.current = clamp(fr.current + fd, 0, Math.max(fr.max + 3, fr.current + fd));
    } else {
      state._pendingFateRerollBonus = (Number(state._pendingFateRerollBonus) || 0) + fd;
    }
    notes.push(`命运重投点 ${fd > 0 ? `+${fd}` : fd}`);
  }

  if (typeof effect.grantSkillLevel === 'string') {
    const sk = state.skillTree ? state.skillTree[effect.grantSkillLevel] : null;
    const { skills } = getEffectiveSkillCatalog(state);
    const def = skills.find((s) => s.id === effect.grantSkillLevel);
    if (sk && def && sk.level < sk.maxLevel) {
      sk.level += 1;
      sk.bonus = sk.level;
      sk.unlockedMilestones = [];
      if (sk.level >= 3) sk.unlockedMilestones.push(def.milestones[3]);
      if (sk.level >= 5) sk.unlockedMilestones.push(def.milestones[5]);
      notes.push(`【${sk.name}】提升至 Lv.${sk.level}（检定 +${sk.bonus}）`);
    } else {
      state.progression.skillPoints += 1;
      notes.push(`获得 +1 自由可用技能点`);
    }
  }

  if (Number(effect.grantSkillPoints) > 0 || Number(effect.xpDelta) > 0) {
    const progRes = grantProgression(state, {
      xp: Number(effect.xpDelta) || 0,
      skillPoints: Number(effect.grantSkillPoints) || 0,
      reason: sourceName,
    });
    notes.push(progRes.summary);
  }

  if (Number.isFinite(Number(effect.nextRollBonus)) && Number(effect.nextRollBonus) !== 0) {
    const prev = state.randomizers.nextRollBuff || { rollBonus: 0, dcDelta: 0, sources: [] };
    prev.rollBonus = (Number(prev.rollBonus) || 0) + Math.trunc(Number(effect.nextRollBonus));
    prev.sources = [...(prev.sources || []), sourceName];
    if (Array.isArray(effect.targetSkills) && effect.targetSkills.length) {
      prev.targetSkills = effect.targetSkills.slice();
    }
    state.randomizers.nextRollBuff = prev;
    notes.push(`下次检定 +${Math.trunc(Number(effect.nextRollBonus))}`);
  }

  if (Number.isFinite(Number(effect.nextDcDelta)) && Number(effect.nextDcDelta) !== 0) {
    const prev = state.randomizers.nextRollBuff || { rollBonus: 0, dcDelta: 0, sources: [] };
    prev.dcDelta = (Number(prev.dcDelta) || 0) + Math.trunc(Number(effect.nextDcDelta));
    prev.sources = [...(prev.sources || []), sourceName];
    state.randomizers.nextRollBuff = prev;
    notes.push(`下次检定目标 DC ${Math.trunc(Number(effect.nextDcDelta))}`);
  }

  if (Number(effect.grantShopRefreshCharge) > 0) {
    const targetAid = resolveShopActorId(state, options.actorId || state.activeShopActorId || 'pc');
    const cShop = state.characterShops[targetAid];
    const add = Math.max(1, Math.trunc(Number(effect.grantShopRefreshCharge)));
    if (cShop) {
      cShop.voucherRefreshCharges = (Number(cShop.voucherRefreshCharges) || 0) + add;
    }
    if (options.autoRefresh === true) {
      refreshShop(state, { actorId: targetAid, trigger: 'voucher-item' }, rng);
      notes.push(`已使用信物立即补货刷新「${cShop ? cShop.shopTitle : '专属商店'}」`);
    } else {
      notes.push(`为「${cShop ? cShop.shopTitle : '专属商店'}」解锁 +${add} 次免冷却刷新机会`);
    }
  }

  if (effect.freeShopRefresh === true) {
    refreshShop(state, { actorId: options.actorId, free: true }, rng);
    notes.push('商店货架已免费刷新');
  }

  if (Number.isFinite(Number(effect.extraDiscount))) {
    state.economy.discountRate = clamp(state.economy.discountRate * Number(effect.extraDiscount), 0.5, 1.5);
    notes.push('商店永久额外折扣已生效');
  }

  if (typeof effect.grantEquipmentTpl === 'string') {
    const granted = grantInventoryItem(state, effect.grantEquipmentTpl, 1, rng);
    toggleEquipItem(state, granted.id, true);
    notes.push(`获得并穿戴装备「${granted.name}」`);
  }

  return notes;
}

export function useInventoryItem(state, itemId, options = {}, rng = defaultRng) {
  ensureRichSystems(state, rng);
  const idx = state.inventory.findIndex((it) => it.id === itemId || it.tplId === itemId);
  if (idx === -1) {
    const err = new Error(`背包中找不到该物品：${String(itemId)}`);
    err.code = 'INVENTORY_ITEM_NOT_FOUND';
    throw err;
  }
  const item = state.inventory[idx];

  if (item.category === 'equipment' && !item.consumable) {
    const toggled = toggleEquipItem(state, item.id, options.equipped);
    return {
      used: item.name,
      category: item.category,
      consumed: false,
      equipped: toggled.equipped,
      summary: toggled.summary,
    };
  }

  const tpl = findItemTemplate(state, item.tplId) || item;
  const effect = item.effect || tpl.effect || {};
  let summary = '';
  let packResult = null;

  if (item.category === 'mystery_pack') {
    packResult = executeMysteryPackEffect(state, effect, item.name, rng);
    summary = `开启「${item.name}」：${packResult.summary}`;
  } else {
    const notes = applyImmediateEffect(state, effect, item.name, options, rng);
    summary = `使用「${item.name}」：${notes.join('；') || item.effectText || '已生效'}`;
  }

  item.qty -= 1;
  if (item.qty <= 0) {
    state.inventory.splice(idx, 1);
  }
  syncPlayerLegacyAliases(state);

  return {
    used: item.name,
    category: item.category,
    consumed: true,
    ...(packResult ? { drawnCards: packResult.drawnCards } : {}),
    summary,
  };
}

/* -------------------------------------------------------------------------- */
/* 9. 54 张扑克牌与三大跑团卡组操作                                              */
/* -------------------------------------------------------------------------- */

const DECK_LABELS = {
  identity: '身份卡',
  ability: '能力/战术卡',
  item: '奇物/道具卡',
  poker: '宿命扑克',
};

export function shufflePoker(state, rng = defaultRng) {
  ensureRichSystems(state, rng);
  const poker = state.randomizers.poker;
  const all = [...poker.drawPile, ...poker.discardPile, ...poker.hand];
  poker.drawPile = all.length === 54 ? shuffleArray(all, rng) : shuffleArray(buildStandard54PokerDeck(), rng);
  poker.hand = [];
  poker.discardPile = [];
  poker.lastEvaluation = evaluatePokerHand([]);
  return {
    drawCount: poker.drawPile.length,
    handCount: 0,
    discardCount: 0,
    evaluation: poker.lastEvaluation,
  };
}

export function drawPoker(state, count = 1, rng = defaultRng) {
  ensureRichSystems(state, rng);
  const poker = state.randomizers.poker;
  const n = clamp(Math.trunc(Number(count) || 1), 1, 10);
  const drawn = [];

  for (let i = 0; i < n; i += 1) {
    if (poker.drawPile.length === 0) {
      if (poker.discardPile.length === 0) break;
      poker.drawPile = shuffleArray(poker.discardPile, rng);
      poker.discardPile = [];
    }
    const card = poker.drawPile.pop();
    if (card) {
      poker.hand.push(card);
      drawn.push(card);
    }
  }

  poker.lastEvaluation = evaluatePokerHand(poker.hand);
  state.randomizers.history.push({
    kind: 'poker-draw',
    summary: `抽取扑克 ${drawn.map((c) => c.label).join(' ')} → ${poker.lastEvaluation.comboLabel}`,
    time: nowIso(),
  });

  return {
    drawn,
    hand: poker.hand,
    remaining: poker.drawPile.length,
    evaluation: poker.lastEvaluation,
  };
}

export function discardPoker(state, cardId) {
  ensureRichSystems(state);
  const poker = state.randomizers.poker;
  const discarded = [];

  if (!cardId || cardId === 'all') {
    discarded.push(...poker.hand);
    poker.discardPile.push(...poker.hand);
    poker.hand = [];
  } else {
    const ids = Array.isArray(cardId) ? new Set(cardId) : new Set([cardId]);
    const keep = [];
    for (const c of poker.hand) {
      if (ids.has(c.id) || ids.has(c.label)) {
        discarded.push(c);
        poker.discardPile.push(c);
      } else {
        keep.push(c);
      }
    }
    poker.hand = keep;
  }

  poker.lastEvaluation = evaluatePokerHand(poker.hand);
  return {
    discarded,
    hand: poker.hand,
    discardCount: poker.discardPile.length,
    evaluation: poker.lastEvaluation,
  };
}

export function drawCard(state, deckType = 'ability', count = 1, rng = defaultRng) {
  ensureRichSystems(state, rng);
  if (deckType === 'poker') {
    const res = drawPoker(state, count, rng);
    return {
      deckType: 'poker',
      deckLabel: DECK_LABELS.poker,
      drawn: res.drawn,
      hand: res.hand,
      remaining: res.remaining,
      evaluation: res.evaluation,
    };
  }
  const deck = state.randomizers.decks[deckType];
  if (!deck) {
    const err = new Error(`不支持的卡组类型：${String(deckType)}（可选：identity、ability、item、poker）`);
    err.code = 'INVALID_DECK_TYPE';
    throw err;
  }

  const n = clamp(Math.trunc(Number(count) || 1), 1, 10);
  const drawn = [];
  for (let i = 0; i < n; i += 1) {
    if (deck.drawPile.length === 0) {
      if (deck.discardPile.length > 0) {
        deck.drawPile = shuffleArray(deck.discardPile, rng);
        deck.discardPile = [];
      } else {
        const fresh = buildFreshDeckState(state, deckType, rng);
        deck.drawPile = fresh.drawPile;
      }
    }
    const card = deck.drawPile.pop();
    if (card) {
      const instance = { ...card, instanceId: makeUid(deckType.slice(0, 2), rng) };
      deck.hand.push(instance);
      drawn.push(instance);
    }
  }

  let autoActivatedIdentity = null;
  if (deckType === 'identity' && !state.randomizers.activeIdentity && drawn.length > 0) {
    const act = playCard(state, 'identity', drawn[0].instanceId || drawn[0].id);
    autoActivatedIdentity = act.card;
  }

  // 获得身份卡/能力卡/奇物卡时，若开启了 refreshOnCardGain，自动为当前角色商店解锁 1 次得卡共鸣刷新！
  let grantedShopRefresh = null;
  if (drawn.length > 0) {
    grantedShopRefresh = grantShopCardRefreshCharge(state, state.activeShopActorId || 'pc', 1);
  }

  state.randomizers.history.push({
    kind: `draw-${deckType}`,
    summary: `抽取${DECK_LABELS[deckType]}：${drawn.map((c) => `【${c.name}】`).join('、')}${grantedShopRefresh ? '（已激活🃏得卡商店刷新！）' : ''}`,
    time: nowIso(),
  });

  return {
    deckType,
    deckLabel: DECK_LABELS[deckType],
    drawn,
    hand: deck.hand,
    remaining: deck.drawPile.length,
    autoActivatedIdentity,
    grantedShopRefresh,
  };
}

export function playCard(state, deckType, cardId, options = {}) {
  ensureRichSystems(state);
  if (deckType === 'poker') {
    const res = discardPoker(state, cardId);
    return {
      deckType: 'poker',
      card: res.discarded[0] || null,
      summary: `打出扑克 ${res.discarded.map((c) => c.label).join(' ')}`,
    };
  }

  const deck = state.randomizers.decks[deckType];
  if (!deck) {
    const err = new Error(`不支持的卡组类型：${String(deckType)}`);
    err.code = 'INVALID_DECK_TYPE';
    throw err;
  }

  const idx = deck.hand.findIndex(
    (c) => c.instanceId === cardId || c.id === cardId || c.tplId === cardId || c.name === cardId,
  );
  if (idx === -1) {
    const err = new Error(`手牌中找不到该${DECK_LABELS[deckType]}：${String(cardId)}`);
    err.code = 'CARD_NOT_IN_HAND';
    throw err;
  }

  const [card] = deck.hand.splice(idx, 1);
  let summary = '';

  if (deckType === 'identity') {
    if (state.randomizers.activeIdentity) {
      deck.discardPile.push(state.randomizers.activeIdentity);
    }
    state.randomizers.activeIdentity = card;
    const bonusParts = [];
    if (!card._rewardClaimed) {
      card._rewardClaimed = true;
      if (Number(card.grantGold) > 0) {
        adjustCurrency(state, card.grantGold, { reason: `觉醒身份「${card.name}」` });
        bonusParts.push(`+${card.grantGold} ${state.economy.currencyName}`);
      }
      if (Number(card.grantTokens) > 0) {
        adjustCurrency(state, 0, { tokenDelta: card.grantTokens, reason: `觉醒身份「${card.name}」` });
        bonusParts.push(`+${card.grantTokens} ${state.economy.tokenName}`);
      }
      if (Number(card.grantFateReroll) > 0 && state.directorConfig && state.directorConfig.rollConfig) {
        const fr = state.directorConfig.rollConfig.fateRerolls;
        fr.current += card.grantFateReroll;
        fr.max = Math.max(fr.max, fr.current);
        bonusParts.push(`+${card.grantFateReroll} 命运重投点`);
      }
    }
    summary = `已激活身份卡【${card.name}】：${card.effectText}${bonusParts.length ? `（${bonusParts.join('、')}）` : ''}`;
  } else if (deckType === 'ability') {
    deck.discardPile.push(card);
    const immediateNotes = applyImmediateEffect(
      state,
      {
        hpDelta: card.hpDelta || 0,
        qiDelta: card.qiDelta || 0,
        fateRerollDelta: card.fateRerollDelta || 0,
      },
      `能力卡·${card.name}`,
      options,
    );
    const boost = {
      id: card.instanceId || card.id,
      tplId: card.tplId,
      name: card.name,
      rollBonus: Number(card.rollBonus) || 0,
      dcDelta: Number(card.dcDelta) || 0,
      rollMode: card.rollMode || null,
      targetSkills: Array.isArray(card.targetSkills) ? card.targetSkills.slice() : [],
      preventFailConsequence: Boolean(card.preventFailConsequence),
      revealBossWeakness: Boolean(card.revealBossWeakness),
      onSuccessGold: Number(card.onSuccessGold) || 0,
    };
    if (state.pendingRoll && typeof state.pendingRoll === 'object' && options.consumeImmediately !== true) {
      if (!Array.isArray(state.pendingRoll.stagedCards)) state.pendingRoll.stagedCards = [];
      state.pendingRoll.stagedCards.push(boost);
    } else if (options.consumeImmediately !== true) {
      state.randomizers.activeAbilityBoosts.push(boost);
    }
    summary = `打出能力卡【${card.name}】：${card.effectText}${immediateNotes.length ? `（${immediateNotes.join('、')}）` : ''}`;
  } else if (deckType === 'item') {
    deck.discardPile.push(card);
    const notes = applyImmediateEffect(state, card.effect || {}, `奇物卡·${card.name}`, options);
    summary = `激发奇物卡【${card.name}】：${notes.join('；') || card.effectText}`;
  }

  state.randomizers.history.push({
    kind: `play-${deckType}`,
    summary,
    time: nowIso(),
  });
  syncPlayerLegacyAliases(state);

  return {
    deckType,
    card,
    summary,
  };
}

export function resetDeck(state, deckType = 'all', rng = defaultRng) {
  ensureRichSystems(state, rng);
  if (deckType === 'poker') {
    return shufflePoker(state, rng);
  }
  if (deckType === 'all') {
    shufflePoker(state, rng);
    for (const key of ['identity', 'ability', 'item']) {
      state.randomizers.decks[key] = buildFreshDeckState(state, key, rng);
    }
    return { reset: ['poker', 'identity', 'ability', 'item'] };
  }
  if (!['identity', 'ability', 'item'].includes(deckType)) {
    const err = new Error(`不支持重置的卡组类型：${String(deckType)}`);
    err.code = 'INVALID_DECK_TYPE';
    throw err;
  }
  state.randomizers.decks[deckType] = buildFreshDeckState(state, deckType, rng);
  return {
    reset: [deckType],
    drawCount: state.randomizers.decks[deckType].drawPile.length,
  };
}

/* -------------------------------------------------------------------------- */
/* 10. 非骰子幸运随机小工具：命运硬币 / 签筒解签 / 危机轮盘                        */
/* -------------------------------------------------------------------------- */

export function flipCoin(stateOrRng, maybeRng) {
  const hasState = Boolean(stateOrRng && typeof stateOrRng === 'object');
  const rng = typeof stateOrRng === 'function' ? stateOrRng : (maybeRng || defaultRng);
  const isHeads = safeRandom(rng) < 0.5;
  const result = isHeads
    ? {
        side: 'heads',
        label: '正面【吉 · 顺风加成】',
        rollBonus: 1,
        lootHint: '顺势推进易获正反馈',
        summary: '硬币稳稳停在【正面 · 吉】：天时顺遂，下次检定获 +1 顺风吉兆！',
        time: nowIso(),
      }
    : {
        side: 'tails',
        label: '反面【凶 · 险中求富】',
        rollBonus: 0,
        lootHint: '风浪虽急，破局战利品更丰厚',
        summary: '硬币翻落至【反面 · 凶】：暗流涌动，但也潜藏高额险中奇遇！',
        time: nowIso(),
      };

  if (hasState) {
    ensureRichSystems(stateOrRng, rng);
    stateOrRng.randomizers.lastCoin = result;
    if (result.rollBonus > 0) {
      const prev = stateOrRng.randomizers.nextRollBuff || { rollBonus: 0, dcDelta: 0, sources: [] };
      if (!(prev.sources || []).includes('命运硬币')) {
        prev.rollBonus = (Number(prev.rollBonus) || 0) + 1;
        prev.sources = [...(prev.sources || []), '命运硬币'];
        stateOrRng.randomizers.nextRollBuff = prev;
      }
    }
    stateOrRng.randomizers.history.push({ kind: 'coin', summary: result.summary, time: result.time });
  }
  return result;
}

const FORTUNE_STICKS = [
  { tier: 'supreme', tierLabel: '上上签', weight: 15, rollBonus: 2, poem: '长风破浪会有时，直挂风帆济沧海。', buffText: '大吉大利，下次检定 +2！' },
  { tier: 'supreme', tierLabel: '上上签', weight: 12, rollBonus: 2, poem: '久旱逢甘霖，绝处现仙踪。', buffText: '贵人暗助，下次检定 +2！' },
  { tier: 'good', tierLabel: '上吉签', weight: 28, rollBonus: 1, poem: '拨开迷雾见星辰，前路虽曲终有门。', buffText: '诸事顺遂，下次检定 +1。' },
  { tier: 'good', tierLabel: '上吉签', weight: 20, rollBonus: 1, poem: '奇货入怀莫迟疑，良机就在转身时。', buffText: '机缘临门，下次检定 +1。' },
  { tier: 'neutral', tierLabel: '中平签', weight: 18, rollBonus: 0, poem: '按兵不动观风色，稳扎稳打自无虞。', buffText: '平稳过渡，宜步步为营。' },
  { tier: 'ominous', tierLabel: '下凶签', weight: 7, rollBonus: 0, poem: '山雨欲来风满楼，深渊之下有重宝。', buffText: '危机四伏，但突破险境必有重赏！' },
];

export function drawFortuneStick(stateOrRng, maybeRng) {
  const hasState = Boolean(stateOrRng && typeof stateOrRng === 'object');
  const rng = typeof stateOrRng === 'function' ? stateOrRng : (maybeRng || defaultRng);
  const picked = pickWeighted(FORTUNE_STICKS, (s) => s.weight, rng) || FORTUNE_STICKS[2];
  const result = {
    tier: picked.tier,
    tierLabel: picked.tierLabel,
    poem: picked.poem,
    rollBonus: picked.rollBonus,
    buffText: picked.buffText,
    summary: `摇出【${picked.tierLabel}】：「${picked.poem}」—— ${picked.buffText}`,
    time: nowIso(),
  };

  if (hasState) {
    ensureRichSystems(stateOrRng, rng);
    stateOrRng.randomizers.lastFortuneStick = result;
    if (result.rollBonus > 0) {
      const prev = stateOrRng.randomizers.nextRollBuff || { rollBonus: 0, dcDelta: 0, sources: [] };
      if (!(prev.sources || []).includes('命运签筒')) {
        prev.rollBonus = (Number(prev.rollBonus) || 0) + result.rollBonus;
        prev.sources = [...(prev.sources || []), '命运签筒'];
        stateOrRng.randomizers.nextRollBuff = prev;
      }
    }
    stateOrRng.randomizers.history.push({ kind: 'fortune-stick', summary: result.summary, time: result.time });
  }
  return result;
}

const DEFAULT_WHEEL_SECTORS = [
  { key: 'jackpot', label: '天降横财', outcome: '奇遇大奖：意外收获补给或线索先机', danger: false },
  { key: 'safe-breeze', label: '有惊无险', outcome: '危机擦肩而过，全员毫发无伤', danger: false },
  { key: 'insight', label: '灵光破局', outcome: '看穿对手破绽，局面转向有利', danger: false },
  { key: 'complication', label: '节外生枝', outcome: '出现小波折或时间紧迫度上升', danger: true },
  { key: 'ambush', label: '暗流突袭', outcome: '触发警戒或遭遇突发阻截', danger: true },
  { key: 'critical-crisis', label: '绝境膛线', outcome: '撞上正面危机！需立刻决断应对', danger: true },
];

export function spinRoulette(stateOrOptions, optionsOrRng, maybeRng) {
  let state = null;
  let opts = {};
  let rng = defaultRng;

  if (typeof stateOrOptions === 'number' || Array.isArray(stateOrOptions)) {
    opts = typeof stateOrOptions === 'number' ? { chambers: stateOrOptions } : { sectors: stateOrOptions };
    if (typeof optionsOrRng === 'function') rng = optionsOrRng;
  } else if (stateOrOptions && typeof stateOrOptions === 'object') {
    if ('economy' in stateOrOptions || 'campaign' in stateOrOptions || 'scene' in stateOrOptions || 'randomizers' in stateOrOptions || 'player' in stateOrOptions) {
      state = stateOrOptions;
      if (typeof optionsOrRng === 'number') opts = { chambers: optionsOrRng };
      else if (Array.isArray(optionsOrRng)) opts = { sectors: optionsOrRng };
      else if (optionsOrRng && typeof optionsOrRng === 'object') opts = optionsOrRng;
      else if (typeof optionsOrRng === 'function') rng = optionsOrRng;
      if (typeof maybeRng === 'function') rng = maybeRng;
    } else {
      opts = stateOrOptions;
      if (typeof optionsOrRng === 'function') rng = optionsOrRng;
    }
  } else if (typeof stateOrOptions === 'function') {
    rng = stateOrOptions;
  }

  let sectors;
  if (Array.isArray(opts.sectors) && opts.sectors.length >= 2) {
    sectors = opts.sectors.map((s, idx) => (typeof s === 'string'
      ? { key: `sec-${idx + 1}`, label: s, outcome: s, danger: idx === opts.sectors.length - 1 }
      : s));
  } else {
    const chambers = clamp(Math.trunc(Number(opts.chambers) || 6), 2, 12);
    if (chambers === 6) {
      sectors = DEFAULT_WHEEL_SECTORS;
    } else {
      sectors = Array.from({ length: chambers }, (_, idx) => {
        const isHit = idx === chambers - 1;
        const isBonus = idx === 0;
        return {
          key: isHit ? 'crisis-hit' : (isBonus ? 'lucky-chamber' : `safe-${idx + 1}`),
          label: isHit ? `第 ${idx + 1} 格 · 危机击发！` : (isBonus ? `第 ${idx + 1} 格 · 幸运眷顾` : `第 ${idx + 1} 格 · 空膛安全`),
          outcome: isHit ? '轮盘停在危机格，险情正式爆发！' : (isBonus ? '幸运空膛并获额外先机！' : '空膛咔哒一声，安然渡过一劫。'),
          danger: isHit,
        };
      });
    }
  }

  const hitIndex = Math.floor(safeRandom(rng) * sectors.length);
  const sector = sectors[hitIndex];
  const result = {
    chamberCount: sectors.length,
    hitIndex,
    sector,
    label: sector.label,
    outcome: sector.outcome,
    danger: Boolean(sector.danger),
    summary: `危机轮盘（共 ${sectors.length} 扇区）停在【${sector.label}】：${sector.outcome}`,
    time: nowIso(),
  };

  if (state) {
    ensureRichSystems(state, rng);
    state.randomizers.lastWheel = result;
    state.randomizers.history.push({ kind: 'wheel', summary: result.summary, time: result.time });
  }
  return result;
}

export const spinCrisisWheel = spinRoulette;

/* -------------------------------------------------------------------------- */
/* 11. 技能加点、成长升级与检定修正查询                                          */
/* -------------------------------------------------------------------------- */

export function allocateSkillPoint(state, skillId, delta = 1) {
  ensureRichSystems(state);
  const { skills } = getEffectiveSkillCatalog(state);
  const def = skills.find((s) => s.id === skillId);
  if (!def || !state.skillTree[skillId]) {
    const err = new Error(`未知的技能 ID：${String(skillId)}`);
    err.code = 'INVALID_SKILL_ID';
    throw err;
  }

  const step = Math.trunc(Number(delta) || 0);
  if (step === 0) {
    return { skill: state.skillTree[skillId], skillPoints: state.progression.skillPoints };
  }

  const entry = state.skillTree[skillId];
  const targetLv = entry.level + step;
  if (targetLv < 0 || targetLv > entry.maxLevel) {
    const err = new Error(`技能【${def.name}】等级必须在 0 到 ${entry.maxLevel} 之间（当前 Lv.${entry.level}）。`);
    err.code = 'SKILL_LEVEL_OUT_OF_RANGE';
    throw err;
  }
  if (step > 0 && state.progression.skillPoints < step) {
    const err = new Error(`可用技能点不足：当前剩余 ${state.progression.skillPoints} 点，升级需要 ${step} 点。`);
    err.code = 'INSUFFICIENT_SKILL_POINTS';
    throw err;
  }

  entry.level = targetLv;
  entry.bonus = targetLv;
  entry.unlockedMilestones = [];
  if (entry.level >= 3) entry.unlockedMilestones.push(def.milestones[3]);
  if (entry.level >= 5) entry.unlockedMilestones.push(def.milestones[5]);

  state.progression.skillPoints -= step;
  syncPlayerLegacyAliases(state);

  return {
    skill: { ...entry },
    skillPoints: state.progression.skillPoints,
    summary: step > 0
      ? `【${def.name}】提升至 Lv.${entry.level}（对应检定 +${entry.bonus}），剩余技能点 ${state.progression.skillPoints}`
      : `【${def.name}】回调至 Lv.${entry.level}，返还 ${Math.abs(step)} 点技能点（剩余 ${state.progression.skillPoints}）`,
  };
}

export function grantProgression(state, reward = {}) {
  ensureRichSystems(state);
  const xpGain = Math.max(0, Math.trunc(Number(reward.xp) || 0));
  const spGain = Math.max(0, Math.trunc(Number(reward.skillPoints) || 0));
  const statGain = Math.max(0, Math.trunc(Number(reward.statPoints) || 0));

  const prog = state.progression;
  prog.xp += xpGain;
  prog.skillPoints += spGain;
  prog.statPoints += statGain;

  let levelsGained = 0;
  while (prog.xp >= prog.nextLevelXp) {
    prog.xp -= prog.nextLevelXp;
    prog.level += 1;
    levelsGained += 1;
    prog.skillPoints += 2;
    prog.statPoints += 1;
    prog.nextLevelXp = Math.round(100 * (1 + (prog.level - 1) * 0.35));
  }

  const parts = [];
  if (xpGain > 0) parts.push(`经验 +${xpGain}`);
  if (levelsGained > 0) parts.push(`升级至 Lv.${prog.level}（技能点 +${levelsGained * 2}）`);
  if (spGain > 0) parts.push(`额外技能点 +${spGain}`);
  if (statGain > 0) parts.push(`属性点 +${statGain}`);

  syncPlayerLegacyAliases(state);
  return {
    leveledUp: levelsGained > 0,
    levelsGained,
    level: prog.level,
    xp: prog.xp,
    nextLevelXp: prog.nextLevelXp,
    skillPoints: prog.skillPoints,
    statPoints: prog.statPoints,
    summary: parts.join('，') || `当前 Lv.${prog.level}（可用技能点 ${prog.skillPoints}）`,
  };
}

export function getCharacterSkillBonus(state, skillId) {
  ensureRichSystems(state);
  const entry = skillId && state.skillTree ? state.skillTree[skillId] : null;
  if (!entry) {
    return { skillId: null, name: '', level: 0, bonus: 0, unlockedMilestones: [] };
  }
  const extraMastery = entry.id === 'melee' && entry.level >= 5 ? 1 : 0;
  return {
    skillId: entry.id,
    name: entry.name,
    level: entry.level,
    bonus: entry.bonus + extraMastery,
    unlockedMilestones: entry.unlockedMilestones.slice(),
  };
}

export function getIdentitySkillBonus(state, skillId) {
  ensureRichSystems(state);
  const active = state.randomizers && state.randomizers.activeIdentity;
  if (!active || !skillId || !active.skillBonuses) {
    return { bonus: 0, identityName: active ? active.name : '', cardId: active ? active.tplId : null };
  }
  const bonus = Math.trunc(Number(active.skillBonuses[skillId]) || 0);
  return {
    bonus,
    identityName: active.name,
    cardId: active.tplId,
  };
}

export function getEquipmentRollBonus(state, skillId) {
  ensureRichSystems(state);
  const matchedItems = [];
  let total = 0;
  for (const it of state.inventory) {
    if (!it.equipped || !Number(it.rollBonus)) continue;
    const targets = Array.isArray(it.targetSkills) ? it.targetSkills : [];
    if (targets.length === 0 || (skillId && targets.includes(skillId))) {
      total += Number(it.rollBonus);
      matchedItems.push({ id: it.id, name: it.name, rollBonus: Number(it.rollBonus) });
    }
  }
  return { bonus: total, items: matchedItems };
}

export function matchSkillForRoll(state, spec = {}) {
  ensureRichSystems(state);
  const { skills } = getEffectiveSkillCatalog(state);
  if (typeof spec.skillId === 'string') {
    const wanted = spec.skillId.trim();
    const def = skills.find((s) => s.id === wanted);
    if (def) {
      return { skillDef: def, ...getCharacterSkillBonus(state, def.id) };
    }
  }

  const text = [spec.skill, spec.label, spec.reason].filter((x) => typeof x === 'string').join(' ').toLowerCase();
  if (!text.trim()) return null;

  for (const def of skills) {
    if (text.includes(def.name.toLowerCase()) || text.includes(def.id.toLowerCase())) {
      return { skillDef: def, ...getCharacterSkillBonus(state, def.id) };
    }
  }
  let bestDef = null;
  let bestHits = 0;
  for (const def of skills) {
    let hits = 0;
    for (const kw of def.keywords || []) {
      if (kw && text.includes(String(kw).toLowerCase())) hits += 1;
    }
    if (hits > bestHits) {
      bestHits = hits;
      bestDef = def;
    }
  }
  if (!bestDef) return null;
  return { skillDef: bestDef, ...getCharacterSkillBonus(state, bestDef.id) };
}

export function listActiveSkills(state) {
  ensureRichSystems(state);
  const { skills } = getEffectiveSkillCatalog(state);
  return skills
    .map((def) => state.skillTree[def.id])
    .filter((entry) => entry && entry.level > 0);
}

export function listVerificationOptions(state) {
  ensureRichSystems(state);
  const { skills } = getEffectiveSkillCatalog(state);
  const verifySkills = skills
    .filter((def) => def.canVerifySheet)
    .map((def) => {
      const st = state.skillTree[def.id];
      return {
        skillId: def.id,
        name: def.name,
        categoryLabel: def.categoryLabel,
        level: st ? st.level : 0,
        bonus: st ? st.bonus : 0,
      };
    });
  // 若某自定义世界观未匹配到关键词，兜底暴露前 2 项技能用于基础观察查验
  if (verifySkills.length === 0 && skills.length > 0) {
    for (const def of skills.slice(0, 2)) {
      const st = state.skillTree[def.id];
      verifySkills.push({
        skillId: def.id,
        name: def.name,
        categoryLabel: def.categoryLabel,
        level: st ? st.level : 0,
        bonus: st ? st.bonus : 0,
      });
    }
  }

  const truthCardIds = new Set(['ab-weakness-sight', 'ab-calm-analysis', 'ab-flash-insight', 'ic-truth-mirror', 'ic-abyssal-compass']);
  const verifyCards = [];
  for (const deckType of ['ability', 'item']) {
    const hand = state.randomizers && state.randomizers.decks && state.randomizers.decks[deckType]
      ? state.randomizers.decks[deckType].hand
      : [];
    for (const c of hand) {
      if (!c) continue;
      if (c.canVerifySheet || truthCardIds.has(c.tplId) || /真|洞察|剖析|照影|灵视|读心/.test(`${c.name} ${c.effectText || ''}`)) {
        verifyCards.push({
          deckType,
          cardId: c.instanceId || c.id,
          name: c.name,
          bonus: Math.max(2, Number(c.rollBonus) || 2),
          effectText: c.effectText || '',
        });
      }
    }
  }

  const verifyItems = (state.inventory || [])
    .filter((it) => it && Number(it.qty) > 0 && (
      it.tplId === 'cons-truth-incense'
      || it.tplId === 'cons-clairvoyance-drop'
      || it.tplId === 'eq-truesight-monocle'
      || /真言|明视|真视|照影|测谎|灵鉴/.test(`${it.name} ${it.effectText || ''}`)
    ))
    .map((it) => ({
      itemId: it.id,
      name: it.name,
      equipped: Boolean(it.equipped),
      bonus: Math.max(2, Number(it.rollBonus) || 2),
      consumable: Boolean(it.consumable),
    }));

  return { skills: verifySkills, cards: verifyCards, items: verifyItems };
}
