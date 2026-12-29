/**
 * 跑团台 v2.0.0 · 20 套内置标准跑团剧本库与 AI 动态世界观锻造引擎
 *
 * 纯零依赖 ES Module（100% 兼容 Node.js、现代浏览器与 Android WebView 独立运行时）：
 * - BUILT_IN_CAMPAIGNS: 20 套完整可即开即玩的跨题材标准剧本（含各自独立属性栏、专属资源条、专属货币与商城货架、
 *   4~5 大系 12~15 项专属技能树、世界专属三系卡牌、导演法则配置、6 大多路线收敛结局骨架、迷雾同伴底牌与本拍剧场动向）
 * - listPresetSummaries(): 供前端剧本库画廊渲染的轻量摘要卡片列表
 * - instantiatePresetCampaign(presetId, userOverrides?): 一键实例化立即可玩的 v2.0.0 完整跑团存档状态
 * - normalizeWorldFramework(rawFramework, fallback?) / applyWorldFramework(state, rawFramework, options?):
 *   供 AI 主持人 `trpg_update action="forge_world"` 动态锻造任意脑洞世界的专属属性面板、商城、技能树与结局骨架
 * - buildAiWorldForgePrompt(input?): 生成引导 AI 主持人一键创世并拉开第一幕互动场景的结构化指令
 */

export const WORLD_PRESETS_VERSION = '2.0.0';

export const ENDING_TYPES = ['true', 'heroic', 'bittersweet', 'twist', 'bond', 'doom'];

export const DEFAULT_STORY_CONVENTION =
  '以玩家主角为核心展开群像互动跑团。采用正式跑团剧场分镜（【GM 场面】与【角色名 · 动作/神态】「台词」），在场同伴每拍具备自主行动与性格反应，不在场角色不强行插话；感情线与阵营关系随互动自然演进，不写露骨内容，登场角色均为成年人。';

/* -------------------------------------------------------------------------- */
/* 跨平台零依赖基础工具                                                         */
/* -------------------------------------------------------------------------- */

function nowIso() {
  return new Date().toISOString();
}

function deepClone(value) {
  if (value === null || typeof value !== 'object') return value;
  if (typeof globalThis.structuredClone === 'function') {
    try {
      return globalThis.structuredClone(value);
    } catch {
      // 回退至递归深拷贝
    }
  }
  if (Array.isArray(value)) return value.map((item) => deepClone(item));
  const out = {};
  for (const key of Object.keys(value)) {
    if (value[key] !== undefined) out[key] = deepClone(value[key]);
  }
  return out;
}

function cleanStr(value, maxLen = 400, fallback = '') {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, maxLen) : fallback;
}

function clampNum(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function safeSlug(value, fallback = 'custom') {
  if (typeof value !== 'string') return fallback;
  const slug = value.trim().replace(/[^a-zA-Z0-9_-]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 64);
  return slug || fallback;
}

function shortRandomId(prefix = 'id') {
  let rand = '';
  if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
    rand = globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 8);
  } else {
    rand = `${Math.random().toString(36).slice(2, 6)}${Date.now().toString(36).slice(-4)}`;
  }
  return `${prefix}-${rand}`;
}

function createStandard54PokerDeck() {
  const suits = [
    { symbol: '♠', key: 'spade', label: '黑桃', color: 'black' },
    { symbol: '♥', key: 'heart', label: '红桃', color: 'red' },
    { symbol: '♣', key: 'club', label: '梅花', color: 'black' },
    { symbol: '♦', key: 'diamond', label: '方片', color: 'red' },
  ];
  const ranks = [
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
  const drawPile = [];
  for (const s of suits) {
    for (const r of ranks) {
      drawPile.push({
        id: `poker-${s.key}-${r.rank}`,
        suit: s.symbol,
        suitKey: s.key,
        suitLabel: s.label,
        color: s.color,
        isJoker: false,
        rank: r.rank,
        value: r.value,
        label: `${s.symbol}${r.rank}`,
      });
    }
  }
  drawPile.push({
    id: 'poker-joker-red',
    suit: '★',
    suitKey: 'joker-red',
    suitLabel: '大王',
    color: 'red',
    isJoker: true,
    rank: 'Red Joker',
    value: 16,
    label: '★ Red Joker（大王）',
  });
  drawPile.push({
    id: 'poker-joker-black',
    suit: '☆',
    suitKey: 'joker-black',
    suitLabel: '小王',
    color: 'black',
    isJoker: true,
    rank: 'Black Joker',
    value: 15,
    label: '☆ Black Joker（小王）',
  });
  return {
    drawPile,
    hand: [],
    discardPile: [],
    lastInterpretation: null,
  };
}

/* -------------------------------------------------------------------------- */
/* 预设构建语法糖（保持每套世界观 100% 独立手写内容，零冗余样板）               */
/* -------------------------------------------------------------------------- */

function attr(key, label, defaultVal, desc) {
  return { key, label, defaultVal, min: 1, max: 20, desc };
}

function vital(key, label, value, max, desc, isHp = false) {
  return {
    key,
    label,
    value,
    max,
    ...(isHp ? { hp: true } : {}),
    desc,
  };
}

function shopItem(tplId, name, category, rarity, price, effectText, extra = {}) {
  const isConsumable =
    extra.consumable !== undefined
      ? Boolean(extra.consumable)
      : category === 'consumable' || category === 'skillbook' || category === 'mystery_pack';
  const defaultStock =
    rarity === 'legendary' || rarity === 'cursed' ? 1 : rarity === 'epic' ? 2 : rarity === 'rare' ? 3 : 5;
  return {
    id: tplId,
    tplId,
    name,
    category,
    rarity,
    price,
    stock: extra.stock ?? defaultStock,
    equipSlot: extra.equipSlot ?? (category === 'equipment' ? 'gear' : null),
    rollBonus: extra.rollBonus ?? 0,
    targetSkills: Array.isArray(extra.targetSkills) ? extra.targetSkills : [],
    effectText,
    desc: extra.desc || effectText,
    consumable: isConsumable,
  };
}

function skillCat(id, label, icon, skillTuples) {
  return {
    id,
    label,
    icon,
    skills: skillTuples.map(([skillId, name, attrKey, desc, milestone3, milestone5]) => ({
      id: skillId,
      name,
      category: id,
      categoryLabel: label,
      attrKey,
      level: 0,
      maxLevel: 5,
      desc,
      milestone3,
      milestone5,
    })),
  };
}

function cardDef(id, deck, name, rarity, effectText, extra = {}) {
  return {
    id,
    deck,
    name,
    rarity,
    effectText,
    desc: extra.desc || effectText,
    rollBonus: extra.rollBonus ?? 0,
    advantage: Boolean(extra.advantage),
    dcShift: extra.dcShift ?? 0,
    passiveTrait: extra.passiveTrait || '',
    bonusSkill: extra.bonusSkill || '',
    bonusCurrency: extra.bonusCurrency ?? 0,
  };
}

function routeDef(id, name, summary) {
  return { id, name, summary, progress: 0 };
}

function endingDef(id, badge, title, hint, epilogue, convergence = 15) {
  return {
    id,
    type: id,
    badge,
    title,
    hint,
    epilogue,
    convergence,
    unlocked: false,
  };
}

function allyDef(spec) {
  const {
    id,
    name,
    publicRole,
    school = '',
    path = '',
    faction = 'ally',
    quote = '',
    note = '',
    skills = [],
    items = [],
    vitals = [],
    secrets = [],
    affinity = 25,
    trust = 35,
    stage = '初识',
    attitudeHint = '态度：友善协作，仍在观察你的行事风格',
    assistBonus = 1,
    memories = [],
  } = spec;
  return {
    id,
    name,
    role: publicRole,
    publicRole,
    apparentIdentity: publicRole,
    school,
    path,
    status: '正常',
    lifeStatus: 'active',
    faction,
    conditions: [],
    abilities: [],
    skills,
    tags: skills.slice(0, 3),
    items,
    quote,
    note,
    customStats: vitals.map((v) => ({ ...v })),
    hiddenSecrets: secrets.map((s, idx) => ({
      id: s.id || `${id}-sec-${idx + 1}`,
      category: s.category || 'identity',
      hint: s.hint,
      truth: s.truth,
      revealed: false,
    })),
    relationship: {
      affinity,
      trust,
      stage,
      attitudeHint,
      assistBonus,
      memories: memories.slice(),
    },
  };
}

/* -------------------------------------------------------------------------- */
/* 内置标准剧本 01 ~ 06（核心旗舰题材）                                         */
/* -------------------------------------------------------------------------- */

const PRESET_01_INFINITE_STATION = {
  id: 'infinite-station',
  index: 1,
  genreTag: '无限流',
  genreCategory: 'scifi-infinite',
  icon: '♾️',
  accentColor: '#7c5cff',
  badge: '主神闯关 · 轮回兑换',
  title: '【无限流】终焉轮回站',
  subtitle: '主神空间大跳跃闯关 · 轮回点商城 · 血统/基因锁技能树',
  episode: '第一副本 · 幽灵磁浮列车的七分钟',
  edition: '无限流主神规则 v2.0',
  tagline: '银白主神光球悬于虚空，倒计时归零之时，唯有挣脱死局者方能兑取神魔血统、叩开基因锁。',
  worldFramework: {
    worldId: 'infinite-station',
    worldTitle: '终焉轮回站',
    genreTag: '无限流',
    attributesSchema: [
      attr('physique', '体魄强度', 12, '决定近身搏杀、肉体抗击打与高负荷血统承受力'),
      attr('reflex', '神经反应', 13, '决定高速闪避、枪械瞬射与生死一线的QTE突围'),
      attr('spirit', '精神感知', 12, '决定能量操控、危机预警、幻术看破与灵魂威压'),
      attr('genelock', '基因意志', 11, '决定绝境开启基因锁的概率与失控反噬豁免'),
      attr('karma', '气运支线', 10, '影响隐藏支线剧情触发率、盲盒血统品质与险死还生'),
    ],
    vitalsSchema: [
      vital('hp', '生命体征', 100, 100, '归零将在副本内阵亡，需由队友在主神空间消耗轮回点复活', true),
      vital('energy', '源能池', 60, 60, '驱动血统异能、符文枪械与战术道具的能量储备'),
      vital('overload', '基因负荷耐受', 80, 100, '开启基因锁或注射高阶强化剂会消耗耐受，见底将陷入狂暴'),
    ],
    economyPreset: {
      currencyName: '轮回点',
      currencySymbol: 'RP',
      startingBalance: 600,
      tokenName: 'D级支线剧情徽章',
      startingTokens: 2,
      shopName: '主神大光球 · 万界兑换中枢',
      shopItems: [
        shopItem('inf-serum-heal', '高纯纳米修复针', 'consumable', 'common', 120, '瞬间恢复 40 点生命体征并止血愈合外伤'),
        shopItem('inf-spirit-amp', '精神力镇静结晶', 'consumable', 'common', 110, '恢复 30 点源能池并平复基因锁过载躁动'),
        shopItem('inf-scapegoat-coin', '替死草人符牌', 'consumable', 'epic', 480, '副本内致命伤害替死一次，化作纸灰瞬移五米'),
        shopItem('inf-gauss-pistol', '高斯破魔手枪·改', 'equipment', 'rare', 350, '银弹与电磁双模切换，射击与驱邪检定 +2', {
          equipSlot: 'weapon',
          rollBonus: 2,
          targetSkills: ['gun-kata', 'bloodline-burst'],
        }),
        shopItem('inf-phase-coat', '相位折光作战风衣', 'equipment', 'rare', 320, '光学偏折涂层，闪避与潜行突袭检定 +2', {
          equipSlot: 'armor',
          rollBonus: 2,
          targetSkills: ['hyper-dodge', 'hazard-radar'],
        }),
        shopItem('inf-ring-void', '亚空间折叠储物戒', 'equipment', 'epic', 520, '内含五立方米静止空间，战术调度与道具投掷检定 +3', {
          equipSlot: 'accessory',
          rollBonus: 3,
          targetSkills: ['team-command'],
        }),
        shopItem('inf-book-genelock', '《一阶基因锁·生死启蒙》', 'skillbook', 'rare', 300, '参悟前辈轮回者手札，立得 +1 技能点并强化危局爆发', {
          targetSkills: ['gene-unlock'],
        }),
        shopItem('inf-book-rule', '《副本死亡规律拆解录》', 'skillbook', 'rare', 280, '总结百场恐怖片生路规律，使用后 +1 技能点', {
          targetSkills: ['rule-decode'],
        }),
        shopItem('inf-pack-bloodline', '未知血统觉醒盲盒', 'mystery_pack', 'epic', 420, '随机抽取血统强化、战术能力卡或跨位面奇物'),
        shopItem('inf-revive-contract', '主神灵魂重构契约', 'consumable', 'legendary', 900, '在主神广场复活一名副本阵亡队友并保留其全部记忆与强化'),
      ],
    },
    skillTreePreset: [
      skillCat('bloodline', '血统与基因锁', '🧬', [
        ['gene-unlock', '基因锁开启', 'genelock', '生死关头解放本能算力与肌肉极限', 'Lv.3 濒死检定自动获得优势', 'Lv.5 短暂进入入微境界，全检定+3'],
        ['bloodline-burst', '异种血统解放', 'physique', '激发兑换血统的狂暴潜能压制强敌', 'Lv.3 爆发伤害与破防效果翻倍', 'Lv.5 觉醒血统第二形态专属必杀'],
        ['energy-circuit', '源能回路统合', 'spirit', '兼容修真、魔力与科技能量的体内循环', 'Lv.3 技能源能消耗降低30%', 'Lv.5 可强行吞噬副本异种能量回补自身'],
      ]),
      skillCat('combat-arts', '轮回无限战技', '⚔️', [
        ['gun-kata', '枪斗术精修', 'reflex', '近身弧线射击与高速换弹压制', 'Lv.3 贴身射击不再受近战干扰劣势', 'Lv.5 单拍可同时锁定两名目标连射'],
        ['close-execution', '寸劲破甲杀招', 'physique', '针对怪物核心与护甲缝隙的致命近战', 'Lv.3 命中弱点时附带震慑僵直', 'Lv.5 大成功直接斩断首领一处部位'],
        ['hyper-dodge', '子弹时间闪避', 'reflex', '预判弹道与扑击轨迹的极限身法', 'Lv.3 每幕首次受袭可免费反击一记', 'Lv.5 闪避大成功时令敌人陷入破绽'],
      ]),
      skillCat('instance-break', '副本破局博弈', '🔍', [
        ['rule-decode', '主线死局破译', 'spirit', '看穿副本隐藏规则、必死陷阱与刷分漏洞', 'Lv.3 可提前识破一条致命禁忌', 'Lv.5 逆向利用副本规则反杀怪物并刷取支线徽章'],
        ['hazard-radar', '恶意直觉雷达', 'karma', '对埋伏、诅咒及资深者暗算的第六感警兆', 'Lv.3 绝不会被突袭先手命中', 'Lv.5 可感知方圆百米内最高价值隐藏宝箱'],
        ['script-hijack', '剧情人物借势', 'karma', '介入副本原住民阵营博弈，撬动大腿助力', 'Lv.3 原住民初始信任度大幅提升', 'Lv.5 可将关键剧情人物短期招募为本场外援'],
      ]),
      skillCat('squad-hub', '小队协同与掠夺', '🛡️', [
        ['team-command', '跨界战术指挥', 'spirit', '统筹新人与资深者的站位、火力与撤退路线', 'Lv.3 同伴援护检定加值额外+1', 'Lv.5 全队在团战首轮共享一次重投机会'],
        ['field-firstaid', '极限战地抢救', 'reflex', '在倒计时与追杀中强行稳住濒死队友生机', 'Lv.3 急救同时清除一层流血或中毒', 'Lv.5 只要残存一息即可将队友从鬼门关拉回'],
        ['bounty-appraisal', '支线遗物鉴宝', 'karma', '辨识副本隐藏奇物的真伪并压榨主神回收价', 'Lv.3 主神商城刷新与购买享九折', 'Lv.5 通关结算额外多获一枚支线徽章'],
      ]),
    ],
    cardsPreset: {
      identity: [
        cardDef('inf-id-veteran', 'identity', '半步基因锁破局者', 'rare', '曾从无解级新人试炼中唯一生还，逆境检定沉稳如铁', {
          passiveTrait: '绝境锁血时首次检定+2',
          bonusSkill: 'gene-unlock',
          bonusCurrency: 100,
        }),
        cardDef('inf-id-analyst', 'identity', '现实世界悬疑架构师', 'rare', '极其擅长拆解恐怖副本底层逻辑与隐藏支线', {
          passiveTrait: '破译副本规则时获得额外线索提示',
          bonusSkill: 'rule-decode',
        }),
        cardDef('inf-id-gambler', 'identity', '主神空间天命赌徒', 'epic', '越是九死一生的支线押注，越能抽出逆天奇物', {
          passiveTrait: '开启盲盒或重投骰点时气运加成',
          bonusSkill: 'bounty-appraisal',
          bonusCurrency: 150,
        }),
      ],
      ability: [
        cardDef('inf-ab-bullet-time', 'ability', '肾上腺子弹时间', 'rare', '神经反射暴涨，本次检定直接获得【优势】并+1', {
          advantage: true,
          rollBonus: 1,
        }),
        cardDef('inf-ab-branch-bet', 'ability', '支线因果强行改写', 'epic', '消耗主神气运偏折死局，本次检定总值 +4', {
          rollBonus: 4,
        }),
        cardDef('inf-ab-weak-scan', 'ability', '主神弱点扫描脉冲', 'common', '洞穿目标构造死穴，使本次检定目标 DC -3', {
          dcShift: -3,
        }),
      ],
      item: [
        cardDef('inf-it-watch', 'item', '染血的黑色轮回腕表', 'rare', '前代队长遗留的腕表，内藏一条通往隐藏奖励关的坐标残片'),
        cardDef('inf-it-vial', 'item', '古神黑血试用原液', 'cursed', '饮下后本幕体魄暴涨+4，但基因负荷耐受直降25点', { rollBonus: 3 }),
        cardDef('inf-it-ticket', 'item', '空白回归免死车票', 'legendary', '可无视任务失败惩罚强行回归主神广场一次'),
      ],
    },
    directorOverrides: {
      revealStyle: 'infinite-flow',
      pacingSpeed: 5,
      difficultyTier: 'hardcore',
      chaosLevel: 60,
      partyEcology: 'fog-recruitment',
      resurrectionLaw: 'hub-exchange-revive',
      fogOfWar: { maskHiddenSecrets: true, maskExactAffinity: true },
      romanceAndParty: {
        romanceMode: 'free-organic',
        romanceWeight: 45,
        jealousyTension: 35,
        partyAutonomy: 80,
        campEventFreq: 2,
      },
      worldLore: {
        genre: '无限流 · 跨位面生死副本闯关',
        powerTier: '基因锁五阶 + 万界血统修真科技混搭',
        coreRules: '主神腕表发布主线存活/猎杀任务，抹杀越界逃兵；击杀异种或挖掘隐藏剧情可获轮回点与支线徽章；副本阵亡者可在回归主神广场后凭轮回点与契约复活。',
        factionsText: '曙光第七小队（主角所在新老混编队）、恶魔轮回队（跨区猎杀队）、主神系统底层异常观察者。',
        worldCrisisLevel: 65,
        customNotes: '节奏凌厉爽快，每个副本场景皆有高张力倒计时、隐藏刷分支线与回主神空间强化购物的爽感循环。',
      },
      boss: {
        enabled: true,
        name: '零号列车长·衔尾蛇融合体',
        title: '吞噬整列幽灵磁浮的空间寄生领主',
        archetype: 'dungeon-warden',
        phases: 3,
        currentPhase: 1,
        powerScale: 1.3,
        doomClock: { label: '列车坠入维度裂隙倒计时', value: 1, max: 7, note: '每推进一节车厢或拖延一拍，裂隙引力便加剧一分' },
        foreshadowing: 'high',
        allowWeaknessBreak: true,
        discoveredWeaknesses: [],
      },
    },
    blueprint: {
      corePremise: '被拉入终焉轮回站的新老轮回者必须在失控的幽灵磁浮列车坠毁前杀穿七节异变车厢，同时防备潜伏在队伍中的跨队卧底与主神系统的异常抹杀协议。',
      centralConflict: '按部就班完成主神保底存活任务，还是冒险掘开隐藏车厢夺取S级创世权限、乃至撕开主神空间圈养轮回者的真相。',
      routeBranches: [
        routeDef('route-assault', '正面对决·狂飙刷分线', '正面强攻异变车厢首领，最大化掠夺轮回点与高阶支线徽章'),
        routeDef('route-rule', '规则破译·隐藏车厢线', '利用车票时间戳漏洞潜入第零号隐藏餐车，窃取主神底层密钥'),
        routeDef('route-faction', '猎杀博弈·反制恶魔队线', '揪出混入新人的跨队暗桩，设局反杀入侵的猎杀者小队'),
        routeDef('route-bond', '生死托付·曙光羁绊线', '在绝境中不抛弃任何同伴，开启小队灵魂共鸣锁链共渡死劫'),
      ],
      endings: [
        endingDef('true', '真结局', '盗火者：主神中枢的逆行神明', '需同时集齐零号车厢密钥并看穿腕表底层协议', '你们不仅以SSS级评价轰穿副本，更截获了主神核心的管理员后门，整座轮回站自此成为你们远征诸天的起点。', 15),
        endingDef('heroic', '王道结局', '全员生还：满载荣光的回归光柱', '正面击溃零号列车长并守护小队主力存活', '白光笼罩残破车头，全队沐浴着海量轮回点奖励回到主神大光球之下，开启脱胎换骨的血统进化。', 25),
        endingDef('bittersweet', '代价结局', '孤狼资深者：染血的S级勋章', '主线通关但有人为断后永远留在了维度裂隙', '你握着滚烫的支线徽章独自站在空旷的主神广场，复活名单上的天价轮回点成了下一场死战唯一的执念。', 15),
        endingDef('twist', '颠覆结局', '恶魔契约：跨入猎杀者暗面', '接受第三方入侵阵营招揽或篡改队伍归属', '腕表由银白转为猩红，你跳出了温室新人的棋盘，直接踏入弱肉强食的恶魔洲际战场。', 10),
        endingDef('bond', '羁绊结局', '双星基因锁：生死相依的无限旅途', '与核心同伴好感信赖达至巅峰并在绝境联手破关', '灵魂链接在基因锁二阶共鸣中永久铭刻，无论下一次传送是仙侠浩劫还是星海虫潮，你们都互为唯一的后背。', 20),
        endingDef('doom', '坏结局', '抹杀协议：坠入无尽虚空的残响', '倒计时归零或全队生命体征耗尽', '冰冷的机械提示音响彻车厢，磁浮列车连同所有未竟的挣扎一同坍缩进维度深渊。', 15),
      ],
    },
  },
  startingPlayer: {
    name: '陆凛',
    role: '新晋破局轮回者',
    school: '曙光第七小队',
    path: '战术推演 / 一阶潜能者',
    realm: '基因锁·未开启（临近临界）',
    quote: '主神给的从来不是绝路，只是把生路藏在了最贵的赌注后面。',
    note: '进入终焉轮回站的第二场正式副本，观察敏锐、下手果决，腕表中尚存600轮回点备用。',
    skills: ['战术速算', '冷静神经', '弱点直觉'],
    abilities: [
      { id: 'ab-tactical-eye', name: '死局推演', desc: '快速扫描环境中的可交互机关与怪物行动规律' },
      { id: 'ab-burst-shot', name: '近距点射', desc: '在十米内拔枪连射打断敌人扑击动作' },
    ],
    items: ['制式战术手枪', '主神黑色通讯腕表', '应急止血喷雾'],
    initialSkillLevels: { 'rule-decode': 1, 'gun-kata': 1 },
  },
  startingParty: [
    allyDef({
      id: 'ally-1',
      name: '凌绯',
      publicRole: '冷艳双刀资深者（经历三场副本的前辈）',
      school: '曙光第七小队',
      path: '血族轻敏血统 · 高频振刀',
      faction: 'ally',
      quote: '别掉队。主神广场的复活费很贵，我可不想替新人垫付。',
      note: '嘴上冷硬却总在怪物扑向后排时第一个拔刀拦截的资深女队员。',
      skills: ['高频双刀斩', '血影瞬步', '副本经验'],
      items: ['高频粒子短刃×2', 'D级血族凝血剂'],
      vitals: [
        vital('hp', '生命体征', 110, 110, '', true),
        vital('energy', '源能池', 70, 70, ''),
        vital('overload', '基因负荷耐受', 85, 100, ''),
      ],
      affinity: 28,
      trust: 40,
      stage: '熟稔',
      attitudeHint: '态度：外冷内热，认可你的判断力',
      assistBonus: 2,
      memories: ['在主神广场传送前主动将一枚备用弹匣抛给了你'],
      secrets: [
        {
          category: 'past',
          hint: '她每次看向主神大光球的复活碑时都会下意识攥紧左手无名指上的空戒圈。',
          truth: '上场团灭副本中她的亲妹妹阵亡，她正拼命攒够3000轮回点与B级支线徽章将其复活，绝不允许本队再重蹈团灭覆辙。',
        },
      ],
    }),
    allyDef({
      id: 'ally-2',
      name: '叶知微',
      publicRole: '天才黑客与符文机械师少女',
      school: '曙光第七小队',
      path: '灵能黑客 · 无人机矩阵',
      faction: 'ally',
      quote: '只要有电路或者阵纹，就算是主神的列车门我也撬给你看！',
      note: '背着改装战术平板的元气技术担当，负责破解电子锁、探测陷阱与后排火力支援。',
      skills: ['灵能破译', '蜂群侦查', '精密改装'],
      items: ['符文战术终端', '蜂鸟侦查无人机'],
      vitals: [
        vital('hp', '生命体征', 85, 85, '', true),
        vital('energy', '源能池', 85, 85, ''),
        vital('overload', '基因负荷耐受', 90, 100, ''),
      ],
      affinity: 35,
      trust: 45,
      stage: '在意',
      attitudeHint: '态度：高度信赖，喜欢贴在你身侧讨论破局点子',
      assistBonus: 1,
      memories: ['刚进传送光罩晕眩时被你一把扶稳'],
      secrets: [
        {
          category: 'identity',
          hint: '她的战术终端偶尔会闪过一串连资深者都没见过的主神底层校验码。',
          truth: '她现实中曾参与过早期量子脑机实验，脑波天生能捕捉主神系统的隐藏补丁漏洞，但也更容易吸引副本首领仇恨。',
        },
      ],
    }),
    allyDef({
      id: 'ally-3',
      name: '顾沉渊',
      publicRole: '西装革履的新人外科医生',
      school: '本场传送接入者',
      path: '精准解剖 · 心理博弈',
      faction: 'neutral-recruitable',
      quote: '别紧张，无论面对的是人还是怪物，只要找到动脉与神经节就很好处理。',
      note: '自称刚被拉进来的外科医生，面对猩红车厢却异常镇定，甚至连保护罩倒计时规则都无师自通。',
      skills: ['外科急救', '解剖弱点', '察言观色'],
      items: ['手术柳叶刀包', '银壳怀表'],
      vitals: [
        vital('hp', '生命体征', 95, 95, '', true),
        vital('energy', '源能池', 55, 55, ''),
        vital('overload', '基因负荷耐受', 80, 100, ''),
      ],
      affinity: 10,
      trust: 20,
      stage: '初识',
      attitudeHint: '态度：礼貌微笑但立场成谜（可试探或拉拢）',
      assistBonus: 1,
      memories: ['苏醒后第一时间打量了在场所有人的腕表型号'],
      secrets: [
        {
          category: 'allegiance',
          hint: '他袖口内侧有一道被刻意烧灼抹平的跨区契约烙印痕迹。',
          truth: '他并非纯新人，而是从溃散猎杀队脱身的独行契约者，持有开启零号餐车的半张暗票——若能赢取其利益信任可化为强力盟友，若翻脸则会独自抢票逃生。',
        },
      ],
    }),
  ],
  startingClues: [
    {
      id: 'clue-01',
      title: '腕表主线任务与抹杀红线',
      detail: '【主线】42分钟内抵达一号车头并制动幽灵磁浮列车（基础奖励1000轮回点）；退回尾车厢外雾区者立即抹杀。',
      status: '核心规则',
      foundAt: '第七号尾车厢',
    },
    {
      id: 'clue-02',
      title: '检票机吐出的倒印黑票',
      detail: '第七车厢检票口卡着半张印有「00:00 零号餐车贵宾席」的焦黑车票，似乎并非所有车厢都按1到7顺序排列。',
      status: '支线疑点',
      foundAt: '车厢连接门',
    },
  ],
  openingScene: {
    id: 'inf-act1-opening',
    act: '第一幕 · 传送降临',
    title: '半透明光罩外的猩红检票员',
    state: '进行中',
    summary: '主神传送半透明保护罩仅剩最后十秒消散，高速疾驰的第七号磁浮车厢连接门外，提着锈蚀剪票钳的高大黑影正贴在玻璃上缓缓抬头。',
    goal: '在保护罩破碎瞬间制定首轮接敌或破门策略，抢占第七车厢主动权并甄别新队员底细。',
    context: [
      '【GM 场面】失重感骤然退去，刺耳的铁轨高频啸叫灌入耳膜。你们站在高速穿行于紫色维度风暴中的第七号车厢尾部，淡金色的主神新手保护罩正在倒数最后十秒——「10、9、8……」。车厢顶灯忽明忽暗，前方的隔断玻璃门后，一具身着深红列车制服、关节反向弯折的「无脸检票员」正拖着滴血的巨型剪票钳逼近，胸口挂牌写着：《无票乘客，一律剪除头颅》。',
      '【凌绯 · 反手按住腰间高频双刀，眸光微寒】「保护罩一碎它就会扑进来。正面硬砍可能触发整节车厢的警报广播，陆凛，你来拍板——是速杀抢它的工牌，还是找车票漏洞蒙混过去？」',
      '【叶知微 · 半跪在地飞快敲击战术终端，抬头急声道】「我扫到检票机底座有隐藏供电线！给我三秒接管闸机，说不定能伪造临时电子票，或者直接把隔断门焊死电击它！」',
      '【顾沉渊 · 推了推金丝眼镜，指尖夹起检票口那半张焦黑旧票】「有意思……诸位不妨看看这张残票背面的血字规则：『检票员绝不攻击正在互相检举逃票者的乘客』。看来主神从第一分钟起就在挑拨内斗呢。」',
    ].join('\n\n'),
    partyBeats: [
      {
        actorId: 'ally-1',
        name: '凌绯',
        mood: '冷冽戒备',
        action: '压低重心踏前一步挡在叶知微斜前方，双刀微出鞘半寸蓄势待发',
        line: '「只要你一声令下，我能在三秒内切碎它的持钳右臂，但你得替我盯紧那个戴眼镜的新人。」',
        relationHint: '信赖你的指挥，同时暗中警惕顾沉渊的异常镇定',
      },
      {
        actorId: 'ally-2',
        name: '叶知微',
        mood: '紧张亢奋',
        action: '放出蜂鸟无人机悬停在检票闸机上方，数据线已扣在接口边缘',
        line: '「还剩五秒！掩护我一下下，我保证能黑进这节车厢的广播表！」',
        relationHint: '满眼期待你的掩护配合',
      },
      {
        actorId: 'ally-3',
        name: '顾沉渊',
        mood: '从容试探',
        action: '不紧不慢地打开柳叶刀皮囊，目光似笑非笑地投向你',
        line: '「需要我配合演一场『检举戏』骗过它的规则判定吗，队长先生？」',
        relationHint: '借规则试探你的底线与胆识',
      },
    ],
    choices: [
      '与凌绯联手强袭：趁保护罩破碎瞬间点射检票员关节，配合她斩落剪票钳速夺工牌（枪斗术/神经反应检定）',
      '掩护叶知微黑入闸机：架枪卡住隔断门缝争取三秒，伪造全队通票并调取列车隐藏车厢图（精神感知/规则破译检定）',
      '顺着顾沉渊的发现反套路规则：接过残票当场设局「假意检举」卡住检票员判定死循环，顺带试探顾沉渊底牌',
      '打开主神随身紧急兑换栏：趁光罩尚未消失先核对小队装备/消耗轮回点补齐克制道具，再正面迎战',
    ],
    choiceContexts: [
      '走强攻刷分路线，若检定成功可直接斩获首只精英怪轮回点奖励并提升凌绯默契，但可能惊动第六车厢巡逻怪。',
      '走技术破局路线，全力配合叶知微获取列车全局拓扑与零号隐藏餐车线索，大幅推进隐藏支线进度。',
      '走规则怪谈智取与试探路线，零损耗卡住检票员行动逻辑，同时近距离观察顾沉渊是否藏有完整的零号暗票。',
      '稳健战术准备路线，充分利用初始 600 轮回点或能力卡做好万全增益后再接敌。',
    ],
    selectionMode: 'single',
  },
};

const PRESET_02_EERIE_REVIVAL = {
  id: 'eerie-revival',
  index: 2,
  genreTag: '诡异复苏',
  genreCategory: 'horror-occult',
  icon: '🩸',
  accentColor: '#e0485c',
  badge: '规则怪谈 · 驾驭诡异',
  title: '【诡异复苏】红月守夜司',
  subtitle: '规则怪谈与诡异收容 · 理智SAN/污染度面板 · 禁忌遗物商城',
  episode: '第一卷 · 第四槐树巷的午夜婚轿',
  edition: '红月收容守则 v2.0',
  tagline: '唯有诡异能对抗诡异。当血月悬过老城钟楼，记住巷口贴着的每一条红纸守则——尤其是被涂黑的那一条。',
  worldFramework: {
    worldId: 'eerie-revival',
    worldTitle: '红月守夜司',
    genreTag: '诡异复苏',
    attributesSchema: [
      attr('spiritsight', '阴瞳灵觉', 13, '看穿诡域伪装、捕捉鬼影真身与阴阳界限波动的感知力'),
      attr('composure', '镇定心防', 13, '直面不可名状异象时维持理智、抵御精神幻听的定力'),
      attr('cursebind', '驭诡契合', 12, '驾驭体内寄宿诡物、压制厉鬼复苏反噬的控制力'),
      attr('deduction', '怪谈破译', 12, '从矛盾血字守则中推理出真假生路与杀人规律的洞察'),
      attr('vitality', '阳火体魄', 10, '自身气血阳火厚度，影响尸毒阴气抗性与肉身承受极限'),
    ],
    vitalsSchema: [
      vital('hp', '阳火气血', 90, 90, '阳火熄灭则肉身沦为诡奴，可借招魂秘仪或替死遗物逆命', true),
      vital('san', '理智SAN', 85, 100, '目睹诡异扭曲或违背守则将损耗理智，过低将产生幻觉误判'),
      vital('taint', '诡异镇压度', 80, 100, '代表对体内寄宿诡物的压制余量，跌至零点将触发厉鬼失控复苏'),
    ],
    economyPreset: {
      currencyName: '功勋阴钞',
      currencySymbol: '冥¥',
      startingBalance: 450,
      tokenName: '红月朱砂封条',
      startingTokens: 2,
      shopName: '守夜司地下三层 · 禁忌遗物库',
      shopItems: [
        shopItem('eer-candle-red', '镇魂红白鬼烛', 'consumable', 'rare', 160, '点燃期间诡异绝不主动袭击持烛者，持续至烛泪燃尽并恢复 20 点镇压度'),
        shopItem('eer-tea-sanity', '孟婆清心苦茶', 'consumable', 'common', 95, '洗去耳畔低语与幻视，立即恢复 25 点理智SAN'),
        shopItem('eer-paper-bride', '扎纸替命童子', 'consumable', 'epic', 420, '触发必死规则杀时替死自燃，免除一次即死判定'),
        shopItem('eer-mirror-bronze', '缺角照骨古铜镜', 'equipment', 'rare', 310, '镜面只照鬼影不照活人，灵觉与怪谈破译检定 +2', {
          equipSlot: 'accessory',
          rollBonus: 2,
          targetSkills: ['rule-autopsy', 'ghost-eye'],
        }),
        shopItem('eer-scissors-rust', '染血裁寿锈剪', 'equipment', 'epic', 460, '可剪断诡域红线与诅咒媒介，驭诡与斩祟检定 +3', {
          equipSlot: 'weapon',
          rollBonus: 3,
          targetSkills: ['curse-suppress', 'relic-slash'],
        }),
        shopItem('eer-coat-ash', '裹尸灰麻守夜氅', 'equipment', 'rare', 290, '遮蔽活人阳气气息，潜入诡域与规避杀人规律检定 +2', {
          equipSlot: 'armor',
          rollBonus: 2,
          targetSkills: ['breath-hide'],
        }),
        shopItem('eer-book-rules', '《百鬼杀人规律档案·丙字卷》', 'skillbook', 'rare', 260, '守夜司先辈用命试出的规律总集，研读后 +1 技能点', {
          targetSkills: ['rule-autopsy'],
        }),
        shopItem('eer-book-anchor', '《黄金心锚冥想法》', 'skillbook', 'rare', 260, '在血月污染下锚定人性认知的秘法，使用后 +1 技能点', {
          targetSkills: ['mind-anchor'],
        }),
        shopItem('eer-pack-urn', '封泥盲盒骨灰坛', 'mystery_pack', 'cursed', 360, '敲碎封泥随机开出禁忌遗物卡、诡术能力卡或特殊守夜身份契约'),
        shopItem('eer-revive-bell', '三更招魂引路铃', 'consumable', 'legendary', 820, '摇响铜铃从黄泉诡隙召回一名陨落队友残魂重塑躯壳，附带一层阴寒印记'),
      ],
    },
    skillTreePreset: [
      skillCat('curse-mastery', '驾驭与复苏压制', '👁️', [
        ['curse-suppress', '厉鬼死机压制', 'cursebind', '以黄金锁链与意志强压体内诡物躁动，榨取更强灵异出力', 'Lv.3 动用诡术时镇压度损耗减半', 'Lv.5 短暂令自身寄宿诡物进入完美死机态，全检定+3'],
        ['domain-clash', '诡域张开对冲', 'cursebind', '撑开局部灵异领域改写周边现实物理法则', 'Lv.3 可强行撕开中低阶诡域一道逃生裂口', 'Lv.5 反客为主覆写敌方诡域的一条次级规则'],
        ['relic-slash', '禁忌遗物共鸣', 'vitality', '激发染血凶器的灵异必中特性斩断无形诅咒', 'Lv.3 攻击灵体与规则媒介无视常规豁免', 'Lv.5 可直接钉死高阶诡异的一具分身'],
      ]),
      skillCat('rule-tales', '规则怪谈破译', '📜', [
        ['rule-autopsy', '真伪守则剥离', 'deduction', '比对污染篡改痕迹，从自相矛盾的告示中筛出唯一真规则', 'Lv.3 自动识别一条伪造诱杀规则', 'Lv.5 找出规则逻辑悖论令怪谈本体当场宕机'],
        ['ghost-eye', '重瞳窥阴术', 'spiritsight', '看穿纸人画皮、幻象走廊与潜伏在影子里的第三只手', 'Lv.3 黑暗与红雾中视觉不受任何遮蔽', 'Lv.5 直视诡异源头真名，削弱其首轮威压'],
        ['omen-trace', '因果媒介溯源', 'deduction', '顺着血脚印、旧照片或哭声锁定诅咒源头信物', 'Lv.3 搜寻封印物检定获得优势', 'Lv.5 可隔空截断针对队友的诅咒锁定链'],
      ]),
      skillCat('sanity-ward', '心锚与收容封禁', '🕯️', [
        ['mind-anchor', '人性黄金心锚', 'composure', '以执念与记忆筑起精神堤坝，抵御不可名状低语', 'Lv.3 理智SAN损失每次减少5点', 'Lv.5 濒临疯狂时反而清明顿悟，检定化劣为优'],
        ['gold-seal', '赤金封棺术', 'vitality', '运用黄金容器与朱砂封条将无法杀死的诡异永久关押', 'Lv.3 收容检定目标DC降低2点', 'Lv.5 成功收容后额外榨取一笔丰厚功勋阴钞'],
        ['breath-hide', '敛阳假死呼吸', 'composure', '屏息敛去活人阳火温度，在群鬼巡街中混同木偶', 'Lv.3 不主动出手时极难触发感官型杀人规律', 'Lv.5 可贴身从厉鬼怀中盗取关键信物'],
      ]),
      skillCat('nightwatch-bond', '守夜同袍救赎', '🏮', [
        ['lantern-link', '提灯守望共鸣', 'composure', '以守夜提灯串联队友神智，分担污染与恐惧冲击', 'Lv.3 可替相邻同伴承受一半理智冲击', 'Lv.5 全队在红月高潮轮免疫一次集体魅惑'],
        ['soul-stitch', '祝由缝魂急救', 'spiritsight', '用红线与阳火缝合被灵异撕裂的伤口与魂魄', 'Lv.3 急救同时恢复阳火气血与理智SAN', 'Lv.5 配合招魂遗物可在诡域现场紧急唤回濒亡同伴'],
        ['underworld-barter', '鬼市阴钞议价', 'deduction', '与游荡纸扎铺、卖货郎等中立诡异进行等价交易而不吃亏', 'Lv.3 鬼市与遗物库消费享八五折', 'Lv.5 可用无用线索向诡商换取保命底牌'],
      ]),
    ],
    cardsPreset: {
      identity: [
        cardDef('eer-id-warden', 'identity', '提灯守夜执剑人', 'rare', '体内封存着一只安静的影子鬼，越在午夜越是冷静', {
          passiveTrait: '夜间与诡域场景镇定检定+2',
          bonusSkill: 'curse-suppress',
          bonusCurrency: 80,
        }),
        cardDef('eer-id-folklorist', 'identity', '民俗禁忌抄书官', 'rare', '熟背百年前县志残卷中的民间冥婚与镇物仪轨', {
          passiveTrait: '考据旧档案与告示时自动揭示一层隐喻',
          bonusSkill: 'rule-autopsy',
        }),
        cardDef('eer-id-medium', 'identity', '半阴命格走阴人', 'epic', '生于中元子时，能听见遗物残存的亡者遗言', {
          passiveTrait: '触碰现场证物可回溯死者最后三秒画面',
          bonusSkill: 'ghost-eye',
          bonusCurrency: 100,
        }),
      ],
      ability: [
        cardDef('eer-ab-redcandle', 'ability', '燃起三寸白鬼烛', 'rare', '烛火逼退阴霾，本次规则或灵异检定获得【优势】', {
          advantage: true,
        }),
        cardDef('eer-ab-overdrive', 'ability', '解开一重黄金封锁', 'epic', '放开体内诡物一角凶威，本次检定总值 +4', {
          rollBonus: 4,
        }),
        cardDef('eer-ab-paradox', 'ability', '指出红纸字迹漏洞', 'common', '抓住规则自相矛盾之处，使本次检定 DC -3', {
          dcShift: -3,
        }),
      ],
      item: [
        cardDef('eer-it-comb', 'item', '滴血的红漆象牙木梳', 'cursed', '梳头三次可向镜中鬼影提问一事，但每次消耗10点理智'),
        cardDef('eer-it-box', 'item', '纯金焊死的小方匣', 'rare', '沉甸甸且内部偶有抓挠声，关键时刻可用来强行关押一件诅咒媒介'),
        cardDef('eer-it-letter', 'item', '大红烫金无名婚书', 'epic', '填上某只诡异的真名即可强行建立不对等契约一幕'),
      ],
    },
    directorOverrides: {
      revealStyle: 'mystery-box',
      pacingSpeed: 3,
      difficultyTier: 'hardcore',
      chaosLevel: 50,
      partyEcology: 'pure-coop',
      resurrectionLaw: 'mystic-revival',
      fogOfWar: { maskHiddenSecrets: true, maskExactAffinity: true },
      romanceAndParty: {
        romanceMode: 'free-organic',
        romanceWeight: 45,
        jealousyTension: 25,
        partyAutonomy: 75,
        campEventFreq: 2,
      },
      worldLore: {
        genre: '东方民俗诡异复苏 · 规则怪谈与都市收容',
        powerTier: '驭诡者（丁级至天灾甲级诡域）+ 黄金封禁法则',
        coreRules: '诡异无法被普通物理手段彻底消灭，唯有用黄金隔绝收容、用另一只诡异压制、或顺应/逆用其杀人规律破局；过度动用灵异力量会导致自身寄宿诡物复苏。',
        factionsText: '红月守夜司第七分部、民间走阴人商会、信奉血月降世的「喜神戏班」。',
        worldCrisisLevel: 72,
        customNotes: '重中式民俗悬疑感与规则推理解谜，同伴之间在冰冷恐怖世界中抱团取暖的人性微光尤为珍贵。',
      },
      boss: {
        enabled: true,
        name: '红盖头无面喜神',
        title: '第四槐树巷甲级冥婚诡域之主',
        archetype: 'anomaly-lord',
        phases: 3,
        currentPhase: 1,
        powerScale: 1.25,
        doomClock: { label: '唢呐迎亲吉时倒计时', value: 1, max: 6, note: '吉时六刻敲满，整条街巷活人皆将被披上嫁衣抬入鬼轿' },
        foreshadowing: 'high',
        allowWeaknessBreak: true,
        discoveredWeaknesses: [],
      },
    },
    blueprint: {
      corePremise: '第四槐树巷在血月夜化作只进不出的民国老宅诡域，巷口石碑浮现五条真假混杂的《迎亲避忌守则》，守夜司三人组必须赶在三更拜堂前找出喜神真身信物并将其封入黄金棺。',
      centralConflict: '谨慎遵循守则苟活撤离，还是以身入局坐上花轿揭开百年前喜神戏班灭门冥婚的怨气源头。',
      routeBranches: [
        routeDef('route-rules', '守则推演·抽丝剥茧线', '逐条验证巷内红白喜事守则，零违规潜入祠堂后院夺取源头灵位'),
        routeDef('route-clash', '以诡制诡·强行封棺线', '解放体内寄宿诡物正面撞碎迎亲仪仗，用黄金锁链硬撼喜神'),
        routeDef('route-market', '纸扎鬼市·暗中易物线', '在巷尾午夜亮灯的纸扎铺与盲眼掌柜交易，换取篡改婚书的秘宝'),
        routeDef('route-heart', '守夜微光·人性锚点线', '在理智濒危之际与同伴互为心锚，唤醒被困故人残魂里应外合'),
      ],
      endings: [
        endingDef('true', '真结局', '金棺落锁：红月下的无声拂晓', '破译第五条涂黑守则并焚毁真婚书原件', '唢呐声在黄金棺盖合拢的一刻戛然而止，槐树巷重归晨雾人间，你们带回了足以改写守夜司研究史的S级封存档案。', 15),
        endingDef('heroic', '王道结局', '斩断红绸：提灯走出老槐巷', '正面压制迎亲花轿并救出被困幸存住户', '虽然喜神本体退回更深层的红月裂隙，但整条街巷数百居民安然获救，破晓阳光照亮了你们染灰的风衣。', 25),
        endingDef('bittersweet', '代价结局', '半身入诡：永夜守门的新牌位', '成功封禁诡域但有人独自承受了厉鬼复苏代价', '槐树巷恢复了平静，只是巷口古祠从此多了一位撑黑伞的沉默守门人，替人间挡住每逢十五的阴风。', 15),
        endingDef('twist', '颠覆结局', '换帖拜堂：百鬼抬轿的新司主', '用空白婚书反向契约驾驭无面喜神', '八抬大轿从此听你号令，你成了守夜司最忌惮也最倚重的禁忌天灾驭诡者。', 10),
        endingDef('bond', '羁绊结局', '共执一灯：永不失控的人性心锚', '与同伴缔结灵魂心锚并在疯狂边缘互相拉回人间', '哪怕体内寄宿着最凶戾的诡物，只要握住彼此温热的手掌，你们便永远不会忘记身为活人的心跳。', 20),
        endingDef('doom', '坏结局', '吉时已到：红绸覆面的第四顶花轿', '理智或镇压度归零，或迎亲倒计时走满', '喜庆而凄厉的唢呐响彻夜空，巷口的石碑上悄悄多出了你们几个人的名字。', 15),
      ],
    },
  },
  startingPlayer: {
    name: '陈烬',
    role: '红月守夜司·丙级执灯调查官',
    school: '守夜司第七分部',
    path: '影烛驭诡 · 规则推演',
    realm: '第一重驾驭（古宅熄影鬼）',
    quote: '鬼不会说谎，但写规则的人未必还是人。',
    note: '左手掌心封存着一缕能吞没烛影的灵异力量，佩戴纯金怀表记录子时分秒。',
    skills: ['守则辨伪', '影缚诡术', '冷静心锚'],
    abilities: [
      { id: 'ab-shadow-nail', name: '影烛钉', desc: '将目标的影子短暂钉在地面三秒，打断诡异扑杀' },
      { id: 'ab-gold-watch', name: '金表校时', desc: '核对诡域时间流速异常，抵御一次认知混淆' },
    ],
    items: ['守夜司纯金收容袋', '防风黄铜提灯', '朱砂封条×3'],
    initialSkillLevels: { 'rule-autopsy': 1, 'curse-suppress': 1 },
  },
  startingParty: [
    allyDef({
      id: 'ally-1',
      name: '秦惊蛰',
      publicRole: '守夜司行动组红衣刀客',
      school: '守夜司第七分部',
      path: '嫁衣借煞 · 斩祟绣春刀',
      faction: 'ally',
      quote: '红纸写的规矩要是讲不通，就换我腰里这把裹金刀跟它讲。',
      note: '飒爽果敢的搭档，大衣下总系着一截镇压自身阴寒体质的赤金锁链。',
      skills: ['赤金刀术', '煞气威慑', '护卫反击'],
      items: ['镀金斩祟长刀', '镇魂红绳'],
      vitals: [
        vital('hp', '阳火气血', 100, 100, '', true),
        vital('san', '理智SAN', 80, 100, ''),
        vital('taint', '诡异镇压度', 75, 100, ''),
      ],
      affinity: 32,
      trust: 48,
      stage: '熟稔',
      attitudeHint: '态度：生死与共的可靠搭档，护短且直率',
      assistBonus: 2,
      memories: ['上次档案室失控事件中替你挡下过一记纸人抓击'],
      secrets: [
        {
          category: 'past',
          hint: '听到巷内传来的旧式唢呐曲牌时，她握刀的手指罕见地颤了一下。',
          truth: '她幼年曾是喜神戏班幸存孤女，体内驾驭的「半截红嫁衣」正是当年从这座诡域逃出时缠上的同源拼图。',
        },
      ],
    }),
    allyDef({
      id: 'ally-2',
      name: '祝南星',
      publicRole: '古籍修复师兼民俗顾问',
      school: '守夜司文献科',
      path: '祝由纸扎 · 签文卜算',
      faction: 'ally',
      quote: '嘘……别踩门槛上的白纸钱，第三条守则的墨迹还是湿的。',
      note: '说话轻柔的旗袍眼镜娘，随身竹箱里装着浆糊、黄表纸与百年县志拓本。',
      skills: ['县志考据', '折纸探路', '祝由安神'],
      items: ['民国县志残卷', '引路纸蝴蝶×5'],
      vitals: [
        vital('hp', '阳火气血', 78, 78, '', true),
        vital('san', '理智SAN', 92, 100, ''),
        vital('taint', '诡异镇压度', 88, 100, ''),
      ],
      affinity: 30,
      trust: 42,
      stage: '在意',
      attitudeHint: '态度：温柔细心，在诡域里习惯紧跟你的衣角',
      assistBonus: 1,
      memories: ['出勤前特意替你在风衣领口缝了一枚辟邪五帝钱'],
      secrets: [
        {
          category: 'motive',
          hint: '她的竹箱夹层里藏着一张泛黄的老宅全家福，其中一人的脸被红笔圈起。',
          truth: '她失踪三年的导师最后留下的口信就在第四槐树巷14号，她主动申请随队是为了确认导师究竟是死是诡。',
        },
      ],
    }),
    allyDef({
      id: 'ally-3',
      name: '盲眼老周头（周更夫）',
      publicRole: '被困巷口的敲梆老更夫',
      school: '槐树巷原住户',
      path: '打更避忌 · 老街活地图',
      faction: 'neutral-recruitable',
      quote: '天干物燥，莫看花轿……进巷子的人呐，千万别应背后叫你名字的声儿。',
      note: '提着破铜锣蹲在石碑下的白翳盲眼老人，对巷子每家每户的门牌如数家珍。',
      skills: ['听风辨位', '打更驱散', '老巷秘径'],
      items: ['缺口黄铜更锣', '半截白蜡灯笼'],
      vitals: [
        vital('hp', '阳火气血', 70, 70, '', true),
        vital('san', '理智SAN', 75, 100, ''),
        vital('taint', '诡异镇压度', 65, 100, ''),
      ],
      affinity: 15,
      trust: 25,
      stage: '初识',
      attitudeHint: '态度：瑟缩神秘，似乎知道巷内捷径却不敢多言',
      assistBonus: 1,
      memories: ['在你们踏入红雾前敲响铜锣提醒莫踩纸钱'],
      secrets: [
        {
          category: 'identity',
          hint: '他的黄铜提灯照在地面上，却没有投出他自己的影子。',
          truth: '他其实是十年前已故的老街巡更人执念残魂，只要不点破其死人身份并赠予一炷清香，他便会一直护送活人避开迎亲正街。',
        },
      ],
    }),
  ],
  startingClues: [
    {
      id: 'clue-01',
      title: '巷口青石碑上的《槐树巷夜行五则》',
      detail: '一、听见唢呐须背对街心站立；二、红灯笼人家可借宿，白灯笼人家莫敲门；三、若花轿停在身侧请递上一封红包；四、【被黑血涂抹难辨】；五、巷内没有穿红衣的同行者，若有请立刻远离！',
      status: '核心规则',
      foundAt: '第四槐树巷牌坊下',
    },
  ],
  openingScene: {
    id: 'eer-act1-opening',
    act: '第一幕 · 诡域入巷',
    title: '第五条守则与身畔的红衣搭档',
    state: '进行中',
    summary: '血月被青黑老槐树枝切割得支离破碎，巷口石碑上的第五条守则赫然指向身着暗红作战风衣的搭档秦惊蛰，而巷子深处已隐隐传来吹吹打打的迎亲唢呐声。',
    goal: '迅速辨明第五条守则是保命警告还是离间陷阱，并在第一波迎亲纸人巡街前选定落脚点。',
    context: [
      '【GM 场面】子时刚过，潮湿的纸灰味顺着青石板巷道扑面而来。身后的现代柏油马路已被浓稠红雾彻底吞没，唯剩牌坊下那块渗着水珠的青石碑，以及巷道两侧挂着一红一白灯笼的民国木门老宅。更渗人的是，石碑末尾新添的一行殷红字迹尚未干透——『五、巷内没有穿红衣的同行者，若有请立刻远离！』而站在你左肩半步外的秦惊蛰，身上穿的正是守夜司行动组的暗红风衣。远处雾中，「嘀嗒——呜哇——」的喜乐声正由远及近！',
      '【秦惊蛰 · 眉头微蹙，毫不避讳地把刀柄递到你手边】「陈烬，这行字墨迹是新的，摆明了想骗我们自断臂膀。你要是信不过，现在可以用黄金锁链先捆住我右手；但要是信我，咱俩就看看是谁在碑上捣鬼。」',
      '【祝南星 · 举起黄铜放大镜凑近石碑第四条黑血处，声音压得极低】「等等！第四条被涂掉的字底下有刻痕，写的好像是『红白颠倒』……如果红白都是反的，那第二条让住红灯笼老宅岂不是送死？！」',
      '【盲眼更夫 · 枯瘦手指敲了敲铜锣，侧耳对着浓雾发抖】「轿子拐过前头柳树湾咯！还有半袋烟工夫就到牌坊，几位官爷要么赶紧挑扇门躲进去，要么备好红包呐！」',
    ].join('\n\n'),
    partyBeats: [
      {
        actorId: 'ally-1',
        name: '秦惊蛰',
        mood: '坦荡凛然',
        action: '主动解下风衣外罩翻面搭在臂弯，露出内衬黑衣与赤金刀鞘',
        line: '「规则说穿红衣，我把红面翻进里头，看这装神弄鬼的东西还怎么挑拨。」',
        relationHint: '把后背与信任完全交给你裁决',
      },
      {
        actorId: 'ally-2',
        name: '祝南星',
        mood: '专注急切',
        action: '从竹箱捻出一只引路纸蝴蝶，准备往左侧挂白灯笼的12号宅院门缝放去',
        line: '「陈烬，让我放只纸蝶先探探白灯笼院子好不好？石碑第二条和第五条肯定有一条是鬼改过的！」',
        relationHint: '希望用民俗祝由术替全队排雷',
      },
      {
        actorId: 'ally-3',
        name: '盲眼老周头（周更夫）',
        mood: '惶恐催促',
        action: '往牌坊阴影里缩了缩，枯手摸索着怀里一叠泛黄冥币红包',
        line: '「官爷若缺喜钱红包，老汉这儿还剩两个旧封儿，只求带老汉一块避避风头……」',
        relationHint: '主动示好递出道具，但脚下无影的异状值得留意',
      },
    ],
    choices: [
      '开启阴瞳灵觉查验石碑刻痕与第五条血字真伪，配合祝南星还原被涂黑的第四条守则（阴瞳灵觉/怪谈破译检定）',
      '无条件信任秦惊蛰：帮她系上朱砂封条遮掩嫁衣同源气息，两人藏入巷侧骑楼高处俯瞰迎亲花轿真容',
      '采纳祝南星的试探方案：放纸蝴蝶潜入白灯笼12号老宅探路，同时观察红灯笼宅院门缝后的动静',
      '向盲眼更夫盘问并接过旧红包：借递烟递香不动声色试探他脚下无影的底细（镇定心防/怪谈破译检定）',
    ],
    choiceContexts: [
      '直击规则怪谈核心谜题，若检定成功可一次性看穿篡改规律，避免后续踩中红白灯笼诱杀陷阱。',
      '大幅加深与秦惊蛰的生死信赖，抢占制高点窥探喜神花轿队列的弱点与抬轿纸人数量。',
      '稳妥低风险排雷，充分发挥祝南星文献与纸扎专长，安全锁定第一处临时据点。',
      '挖掘本土中立灵异NPC的隐藏情报，若妥善对待老更夫可解锁整条老巷的后门暗道。',
    ],
    selectionMode: 'single',
  },
};

const PRESET_03_DOOMSDAY_TRAIN = {
  id: 'doomsday-train',
  index: 3,
  genreTag: '末世生存',
  genreCategory: 'post-apocalyptic',
  icon: '❄️',
  accentColor: '#38bdf8',
  badge: '极寒废土 · 据点求生',
  title: '【末世生存】凛冬零号列车',
  subtitle: '极寒丧尸废土与据点求生 · 饱食/体温/感染度面板 · 废土改装黑市',
  episode: '第一站 · 零下五十二度的风雪粮仓',
  edition: '废土硬核求生规则 v2.0',
  tagline: '冰河纪元吞没旧文明的第三年，永动蒸汽装甲列车是人类最后的移动火种，每一颗子弹与每一块燃煤都重逾性命。',
  worldFramework: {
    worldId: 'doomsday-train',
    worldTitle: '凛冬零号列车',
    genreTag: '末世生存',
    attributesSchema: [
      attr('brawn', '悍勇体魄', 13, '决定重武器挥舞、破冰搬运、抗寒耐力与肉搏挣脱'),
      attr('agility', '废土机动', 12, '决定雪地潜行、废墟攀爬、步枪点射与尸潮突围速度'),
      attr('engineering', '机械改装', 13, '决定列车锅炉维护、枪械外骨骼焊装与燃油发电破译'),
      attr('scavenge', '搜刮侦查', 12, '决定废墟物资搜索效率、冻尸伪装识破与风雪寻路'),
      attr('grit', '求生铁意', 11, '决定饥寒绝境下的意志坚守、恐慌免疫与团队威信'),
    ],
    vitalsSchema: [
      vital('temp_hp', '核心体温与生命', 95, 100, '极寒失温或受创流血均会削减此值，归零将永久阵亡（写实法则不可复活）', true),
      vital('satiety', '饱食热量', 80, 100, '高强度行动与御寒持续消耗热量，低于30点将令全检定承受饥饿疲惫'),
      vital('immunity', '免疫净度（抗感染）', 95, 100, '遭冻尸抓咬或吸入孢子冰雾会降低净度，跌破零点将尸变失控'),
    ],
    economyPreset: {
      currencyName: '军用黄铜弹壳',
      currencySymbol: '弹',
      startingBalance: 240,
      tokenName: '特级无烟燃煤配额',
      startingTokens: 2,
      shopName: '零号列车四号车厢 · 铁砧改装黑市',
      shopItems: [
        shopItem('doom-ration-beef', '战前自热红烧肉罐头', 'consumable', 'common', 45, '滚烫高热量军粮，恢复 35 点饱食热量与 15 点核心体温'),
        shopItem('doom-serum-clean', '广谱抗噬菌体血清针', 'consumable', 'rare', 130, '遏制早期丧尸病毒扩散，恢复 35 点免疫净度'),
        shopItem('doom-flare-therm', '铝热融雪强光信号棒', 'consumable', 'common', 55, '驱散畏光夜行冻尸群并短暂制造五米暖区'),
        shopItem('doom-rifle-heat', '余烬预热霰弹枪', 'equipment', 'rare', 180, '枪管附带电热破冰线圈，近距轰击与突围检定 +2', {
          equipSlot: 'weapon',
          rollBonus: 2,
          targetSkills: ['firearm-tactics', 'breach-melee'],
        }),
        shopItem('doom-suit-fur', '极地防咬加压羽绒甲', 'equipment', 'rare', 170, '凯夫拉内衬配恒温电热丝，抗寒与防抓咬检定 +2', {
          equipSlot: 'armor',
          rollBonus: 2,
          targetSkills: ['blizzard-trek'],
        }),
        shopItem('doom-goggles-ir', '军用微光热成像风镜', 'equipment', 'epic', 260, '穿透暴风雪锁定活体与潜伏变异体，侦查搜刮检定 +3', {
          equipSlot: 'accessory',
          rollBonus: 3,
          targetSkills: ['ruin-scavenge', 'mutant-hunt'],
        }),
        shopItem('doom-book-boiler', '《蒸汽装甲车头抢修手册》', 'skillbook', 'rare', 150, '旧时代铁路总工手绘蓝图，研读后立得 +1 技能点', {
          targetSkills: ['train-craft'],
        }),
        shopItem('doom-book-survive', '《极夜冻土猎人求生录》', 'skillbook', 'rare', 140, '记载雪洞御寒与陷阱布设窍门，使用后 +1 技能点', {
          targetSkills: ['blizzard-trek'],
        }),
        shopItem('doom-pack-crate', '冰封军列空投铁箱', 'mystery_pack', 'epic', 190, '撬开战前密封军需箱，随机获得改装奇物卡、战术卡或稀有补给'),
        shopItem('doom-beacon-rescue', '高频雪地搜救信标枪', 'consumable', 'epic', 280, '发射穿云救援信标，可大幅提升找回重伤失散（MIA暂离）同伴的概率'),
      ],
    },
    skillTreePreset: [
      skillCat('wasteland-combat', '废土火力与处决', '🔫', [
        ['firearm-tactics', '极寒枪械速射', 'agility', '在冻僵环境中保持精准点射、省弹爆头与防卡壳排障', 'Lv.3 远程射击检定忽略风雪遮蔽惩罚', 'Lv.5 单发精准贯穿可同时击倒直线上两只冻尸'],
        ['breach-melee', '破冰重刃搏杀', 'brawn', '运用消防斧、动力撬棍劈碎冰甲变异体头颅', 'Lv.3 近身格挡成功后自动反震击退敌人', 'Lv.5 对护甲型尸王造成毁灭性部位破坏'],
        ['mutant-hunt', '变异生态猎杀', 'scavenge', '熟知夜魔、冰晶尸母的听觉盲区与孢子囊弱点', 'Lv.3 首轮伏击变异体必获优势', 'Lv.5 击杀精英变异体可额外剖取高价血清晶核'],
      ]),
      skillCat('gear-mod', '列车重工与改装', '🔧', [
        ['train-craft', '锅炉装甲焊装', 'engineering', '升级零号列车冲角、蒸汽副炮与车厢供暖管线', 'Lv.3 维修与破拆机械设施检定+2', 'Lv.5 可现场拼装临时自动哨戒机枪塔助战'],
        ['ammo-reload', '火药复装与爆破', 'engineering', '利用废弹壳与化肥手搓高爆雷管、燃烧瓶', 'Lv.3 每次休整免费复装一匣特种弹药', 'Lv.5 定向爆破可人为制造雪崩掩埋整股尸潮'],
        ['field-surgery', '战地清创截毒', 'grit', '在缺医少药条件下迅速缝合冻伤与清除感染腐肉', 'Lv.3 急救同时恢复体温生命与15点免疫净度', 'Lv.5 可在队友濒死失温关头强行吊住性命转入休养'],
      ]),
      skillCat('arctic-survival', '极夜荒野求生', '🏔️', [
        ['blizzard-trek', '暴风雪行军术', 'brawn', '在零下五十度白毛风中保持体温、辨别冰裂暗河', 'Lv.3 户外探索每幕体温与饱食损耗减半', 'Lv.5 极端暴风雪天气下行动反而获得隐蔽加成'],
        ['ruin-scavenge', '废墟暗格搜刮', 'scavenge', '一眼锁定超市冷库、医院药房未被搬空的夹层物资', 'Lv.3 搜刮检定战利品与弹壳产出提升40%', 'Lv.5 必能在废墟中额外摸出一件完好战前奇物'],
        ['camp-cook', '炉火热食烹调', 'grit', '将粗糙罐头与雪水熬制成鼓舞全车士气的滚烫浓汤', 'Lv.3 营地进食额外恢复全队15点体温与好感', 'Lv.5 热汤赋予全队下一幕抗寒与免疫护盾'],
      ]),
      skillCat('outpost-lead', '幸存者据点统御', '🚩', [
        ['iron-command', '危局铁腕调度', 'grit', '压制车厢恐慌哗变，指挥幸存者在绝境中有序死守', 'Lv.3 小队协同检定援护加值+1', 'Lv.5 绝境防守战全队免疫恐慌溃散状态'],
        ['blackmarket-deal', '废土黑市议价', 'scavenge', '与游牧拾荒帮派、地下电台商队交涉换取稀缺燃煤', 'Lv.3 黑市购买物资消耗弹壳减少15%', 'Lv.5 可凭威望赊购高阶军火或收编流民工匠'],
        ['radio-recon', '短波电台破译', 'engineering', '监听旧军方气象卫星余波与绿洲避难所求救频段', 'Lv.3 提前一幕预知寒潮暴击与尸潮动向', 'Lv.5 锁定战前地下种子库与核热电厂精确坐标'],
      ]),
    ],
    cardsPreset: {
      identity: [
        cardDef('doom-id-captain', 'identity', '零号列车先遣队长', 'rare', '在三次寒潮迁徙中带队杀出血路的老练探路者', {
          passiveTrait: '风雪户外指挥与枪械检定+2',
          bonusSkill: 'iron-command',
          bonusCurrency: 50,
        }),
        cardDef('doom-id-mechanic', 'identity', '旧铁道部首席机修师', 'rare', '闭着眼也能听出蒸汽轮机与防爆门锁的齿轮咬合声', {
          passiveTrait: '撬锁、爆破与车辆抢修检定获得优势提示',
          bonusSkill: 'train-craft',
        }),
        cardDef('doom-id-medic', 'identity', '防疫隔离区幸存军医', 'epic', '携带半本噬菌体疫苗配方笔记，对感染征兆极为敏感', {
          passiveTrait: '全队免疫净度上限抗性增强，医疗检定+2',
          bonusSkill: 'field-surgery',
          bonusCurrency: 60,
        }),
      ],
      ability: [
        cardDef('doom-ab-overheat', 'ability', '蒸汽过载喷射推进', 'rare', '消耗备用高压气瓶爆发突进，本次检定获得【优势】', {
          advantage: true,
        }),
        cardDef('doom-ab-headshot', 'ability', '屏息抵肩精准点射', 'epic', '风雪静止的一瞬扣动扳机，本次检定总值 +4', {
          rollBonus: 4,
        }),
        cardDef('doom-ab-flare', 'ability', '投掷镁粉强光弹', 'common', '刺目白光逼退尸群包围圈，使本次突围或搜救 DC -3', {
          dcShift: -3,
        }),
      ],
      item: [
        cardDef('doom-it-lighter', 'item', '永不熄灭的防风黄铜火机', 'rare', '内注特制凝固汽油，关键时刻可点燃陷阱或挽救濒临失温的同伴'),
        cardDef('doom-it-map', 'item', '赤道地下热能绿洲海图', 'legendary', '标注着横跨冰封大陆通往七号地热城的终极铁轨改道开关'),
        cardDef('doom-it-blood', 'item', '半免疫者浓缩血浆管', 'cursed', '注射后本幕彻底免疫尸毒且体魄+3，但会引发剧烈低烧消耗20点饱食'),
      ],
    },
    directorOverrides: {
      revealStyle: 'gradual-iceberg',
      pacingSpeed: 3,
      difficultyTier: 'hardcore',
      chaosLevel: 50,
      partyEcology: 'pure-coop',
      resurrectionLaw: 'realistic-no-resurrection',
      fogOfWar: { maskHiddenSecrets: true, maskExactAffinity: true },
      romanceAndParty: {
        romanceMode: 'free-organic',
        romanceWeight: 45,
        jealousyTension: 20,
        partyAutonomy: 75,
        campEventFreq: 2,
      },
      worldLore: {
        genre: '极寒冰河丧尸废土 · 蒸汽装甲列车经营求生',
        powerTier: '写实冷热兵器与废土外骨骼改装 vs 极寒孢子变异尸潮',
        coreRules: '写实死亡铁律——角色一旦真正阵亡（dead）将永久逝去无法复活，但重伤失散（mia_exited）可通过搜救信标寻回；时刻关注体温、饱食与抗感染净度三大生存红线。',
        factionsText: '凛冬零号列车幸存者共同体、掠夺铁轨物资的「铁狼雪橇帮」、盘踞地下气象站的旧军方残部。',
        worldCrisisLevel: 80,
        customNotes: '突出风雪与炉火的冷暖对比，物资搜刮、改造车厢与车厢篝火分食罐头的战友情极具沉浸感。',
      },
      boss: {
        enabled: true,
        name: '冰骸暴君·三号冷库母体',
        title: '盘踞战略储备粮仓的装甲巨型冻尸领主',
        archetype: 'calamity',
        phases: 3,
        currentPhase: 1,
        powerScale: 1.3,
        doomClock: { label: '列车主锅炉熄火与超级寒潮抵达', value: 1, max: 7, note: '满格时气温骤降至零下八十度且尸潮合围铁轨' },
        foreshadowing: 'medium',
        allowWeaknessBreak: true,
        discoveredWeaknesses: [],
      },
    },
    blueprint: {
      corePremise: '凛冬零号列车因燃煤与粮食见底被迫停靠在废弃的北方战备转运站，先遣小队必须在超级寒潮拍岸前潜入结冰的地下粮仓运回补给，同时应对尾随而至的铁狼掠夺者与苏醒的冷库母体。',
      centralConflict: '只抢够自家车厢活命的口粮立刻拔锚南逃，还是冒险重启转运站道岔与广播塔，接应被困地下的幸存平民并彻底炸毁孢子母巢。',
      routeBranches: [
        routeDef('route-scavenge', '潜行搜刮·满载突围线', '避开尸群主力悄悄搬空二号冷库燃油与军粮，把伤亡压到最低'),
        routeDef('route-fortress', '重工武装·铁甲碾压线', '抢修站台蒸汽装甲铲雪车与轨道火炮，正面轰平母巢与掠夺帮'),
        routeDef('route-rescue', '薪火相传·救援避难线', '打通地下防空洞救援受困科研组，获取抗病毒血清量产样本'),
        routeDef('route-bond', '炉火余温·极夜守望线', '在严酷极夜里守护每一位同伴不掉队，凝聚生死不渝的列车家人羁绊'),
      ],
      endings: [
        endingDef('true', '真结局', '破冰南行：驶向地热黎明的希望专列', '取得血清母本、全歼母体并打通南下干线道岔', '汽笛刺破极夜暴风雪，满载种子、血清与幸存者的零号列车撞碎冰墙，沿着重燃信号灯的干线驶向春暖之地。', 15),
        endingDef('heroic', '王道结局', '烈焰封仓：满载军粮的雪夜凯旋', '炸毁三号冷库母体并带回足额燃煤与罐头', '身后粮仓化作埋葬尸潮的冲天火炬，车厢锅炉重新烧得通红，全车人举着滚烫肉汤欢呼你们归来。', 25),
        endingDef('bittersweet', '代价结局', '风雪孤碑：铁轨旁未带回的铭牌', '列车成功脱困但有同伴永远留在了风雪站台断后', '列车在黎明前冲出包围圈，只是四号车厢炉火旁永远空出了一个座位，唯有挂在车窗上的旧铭牌随车摇晃。', 15),
        endingDef('twist', '颠覆结局', '北方铁王：吞并掠夺帮的冻土霸主', '击溃并收编铁狼雪橇帮武装，将转运站改造成钢铁要塞', '你们不再颠沛流离地逃亡，而是依托地下粮仓与铁道火力建立起统御整片北方冰原的新秩序。', 10),
        endingDef('bond', '羁绊结局', '一罐热汤与余生：零下五十度的滚烫心跳', '与核心同伴在绝境失温中相拥互救并携手通关', '哪怕窗外是冻结世界的漫长冰河，只要小隔间里的煤油灯还亮着、身边那个人还在熟睡，这里就是人间天堂。', 20),
        endingDef('doom', '坏结局', '冰封铁棺：永远停摆在风雪中的零号车', '锅炉彻底熄火或全队失温/尸变覆没', '白毛风掩埋了冰冷的铁轨，零号列车化作一座寂静的白色冰雕，再无汽笛响起。', 15),
      ],
    },
  },
  startingPlayer: {
    name: '霍峥',
    role: '零号列车·外勤先遣队长',
    school: '凛冬零号列车共同体',
    path: '废土战术 / 极地求生',
    realm: '百战幸存者',
    quote: '省着点子弹，但永远别省留给同伴的后路。',
    note: '大衣领口别着列车长托付的道岔总钥匙，背包里还剩最后两听军用肉罐头。',
    skills: ['极寒射击', '废墟侦查', '危局镇定'],
    abilities: [
      { id: 'ab-ice-axe', name: '破冰重劈', desc: '用战术破冰镐猛击冻结门锁或变异体颅骨' },
      { id: 'ab-wind-read', name: '识风辨雪', desc: '通过风向与雪面震动提前察觉尸群与寒潮逼近' },
    ],
    items: ['改装半自动步枪', '战术破冰镐', '浓缩军用牛肉罐头'],
    initialSkillLevels: { 'firearm-tactics': 1, 'ruin-scavenge': 1 },
  },
  startingParty: [
    allyDef({
      id: 'ally-1',
      name: '韩雪柠',
      publicRole: '列车首席战地医官兼狙击手',
      school: '零号列车医疗舱',
      path: '精准狙击 · 防疫外科',
      faction: 'ally',
      quote: '体温低于三十五度立刻报备，谁敢瞒着咬伤硬撑，我亲自把他绑回医疗床。',
      note: '扎着干练高马尾的前战地女军医，背着缠满白布伪装条的老式栓动狙击枪。',
      skills: ['远距狙击', '清创缝合', '感染筛查'],
      items: ['雪地伪装狙击步枪', '恒温急救药箱'],
      vitals: [
        vital('temp_hp', '核心体温与生命', 92, 100, '', true),
        vital('satiety', '饱食热量', 82, 100, ''),
        vital('immunity', '免疫净度（抗感染）', 98, 100, ''),
      ],
      affinity: 34,
      trust: 50,
      stage: '熟稔',
      attitudeHint: '态度：刀子嘴豆腐心，时刻盯着你的体温与伤势',
      assistBonus: 2,
      memories: ['出发前偷偷往你内袋里多塞了一片高能巧克力'],
      secrets: [
        {
          category: 'motive',
          hint: '她对这座战备转运站地下层的通风井分布熟悉得不像初次来访。',
          truth: '灾变爆发首日她曾在此驻防撤离，深知地下实验室封存着一批尚未测试完的噬菌体原液，既渴望取回救世又害怕唤醒当年封死在里面的病变战友。',
        },
      ],
    }),
    allyDef({
      id: 'ally-2',
      name: '铁小满',
      publicRole: '蒸汽机修师兼爆破萝莉（成年矮个子怪力工匠）',
      school: '零号列车锅炉房',
      path: '重工焊装 · 铝热爆破',
      faction: 'ally',
      quote: '只要还有半铲子无烟煤，本大爷……本姑娘就能让车头跑出贴地飞行的动静！',
      note: '二十一岁却长着娃娃脸的怪力女机修师，护目镜上沾满机油，腰挂一排手搓铝热雷管。',
      skills: ['机械破拆', '土制爆破', '动力外骨骼'],
      items: ['液压动力大扳手', '手搓铝热暖炉罐×2'],
      vitals: [
        vital('temp_hp', '核心体温与生命', 98, 100, '', true),
        vital('satiety', '饱食热量', 75, 100, ''),
        vital('immunity', '免疫净度（抗感染）', 92, 100, ''),
      ],
      affinity: 30,
      trust: 45,
      stage: '熟稔',
      attitudeHint: '态度：元气爽朗，把你当最佩服的大哥/大姐头',
      assistBonus: 1,
      memories: ['昨晚连夜替你的步枪枪机涂好了防冻润滑脂'],
      secrets: [
        {
          category: 'past',
          hint: '看到雪地上摩托雪橇的宽履带印时，她咬紧嘴唇把扳手攥得咯咯作响。',
          truth: '她的养父正是被铁狼雪橇帮抢走燃煤活活冻死在铁道旁，一旦遭遇铁狼帮成员她极易怒火上头孤身追击。',
        },
      ],
    }),
    allyDef({
      id: 'ally-3',
      name: '雷恩（老狗）',
      publicRole: '熟悉北方铁道的独行拾荒向导',
      school: '冻土自由电台客',
      path: '陷阱猎杀 · 黑市门路',
      faction: 'ally',
      quote: '听我的，冻死在门口的尸首别急着翻兜——先往眼窝里扎一刀，省得它咬你手腕。',
      note: '用两袋盐巴雇来的沧桑老猎人，牵着一只少了一只耳朵的警觉雪橇犬「煤球」。',
      skills: ['雪地陷阱', '暗道领路', '黑市暗语'],
      items: ['复合猎弩', '烈度烧刀子酒壶'],
      vitals: [
        vital('temp_hp', '核心体温与生命', 96, 100, '', true),
        vital('satiety', '饱食热量', 85, 100, ''),
        vital('immunity', '免疫净度（抗感染）', 90, 100, ''),
      ],
      affinity: 20,
      trust: 30,
      stage: '初识',
      attitudeHint: '态度：务实重诺，只要按规矩分物资就绝不卖队友',
      assistBonus: 1,
      memories: ['靠猎犬提前嗅出了站台塌陷冰坑救了全队一命'],
      secrets: [
        {
          category: 'motive',
          hint: '他的旧怀表盖里贴着一张穿校服小女孩的照片，每到一个车站都会对着广播室发呆。',
          truth: '他在寻找灾变初期乘军列疏散失联的女儿，转运站调度室的行车日志里记着那趟疏散列车的最终去向。',
        },
      ],
    }),
  ],
  startingClues: [
    {
      id: 'clue-01',
      title: '零号列车锅炉余煤告急单',
      detail: '主锅炉剩余燃煤仅够维持车厢供暖6小时，必须从转运站至少带回3吨无烟煤与10箱高热口粮。',
      status: '生存硬指标',
      foundAt: '列车驾驶室',
    },
    {
      id: 'clue-02',
      title: '站台雪地里新鲜的改装雪橇印',
      detail: '通往一号煤场的斜坡上留着带尖刺防滑链的摩托雪橇车辙，油渍尚未冻透，说明另一伙武装活人不到半小时前刚进去。',
      status: '敌情预警',
      foundAt: '转运站北月台',
    },
  ],
  openingScene: {
    id: 'doom-act1-opening',
    act: '第一幕 · 风雪月台',
    title: '冰封卷帘门与煤场枪声',
    state: '进行中',
    summary: '零下五十二度的狂风卷着冰碴抽打防风镜，前方岔路口左通往刚响起沉闷枪声的一号露天煤场，右通往半掩着厚重铁门、飘出奇异白雾的二号地下恒温粮库。',
    goal: '在体温持续流失前选定首轮切入路线，抢夺第一批生存物资并查明站内武装冲突与尸群分布。',
    context: [
      '【GM 场面】蒸汽制动阀喷出最后一口白雾，凛冬零号列车停靠在半埋于三米积雪下的北方战备站台。刚踏出车门，零下五十二度的刀子风便让呼出的白气瞬间结满面罩。就在这时，「砰！砰砰——！」左侧两百米外的一号煤场方向骤然炸响几声粗犷的猎枪轰鸣，紧接着是重物撞翻铁皮棚的嘶吼；而右侧通往地下二号粮库的货运斜坡口，厚达半尺的防爆卷帘门竟被人用液压钳顶开了一道半人高的缝隙，丝丝缕缕带着霉甜气味的灰白雾气正从门缝里往外渗。',
      '【韩雪柠 · 拉动栓动狙击枪枪机架在月台矮墙上，透过瞄准镜沉声报点】「煤场那边是铁狼帮的三辆雪橇车！他们惊动了一群披冰壳的冻尸正被围在铲煤塔上——霍峥，那帮畜生车斗里已经装满了四袋高热无烟煤，要趁乱截胡还是绕开？」',
      '【铁小满 · 一听说铁狼帮顿时按住腰间扳手，又被粮库白雾吸引蹲下嗅了嗅】「妈的，真是铁狼帮的杂碎！不过队长你看右边这道门缝……里头排风扇还在转，说明地下发电机没坏！但那股甜味儿不太对劲，大家先把过滤面罩扣死！」',
      '【雷恩 · 按住低声呜咽竖起背毛的雪橇犬煤球，眯眼指向站台顶上的调度室玻璃楼】「煤球冲着地下粮库夹尾巴，里头怕是有大个头。要不老汉先摸上二楼调度室看看站区监控和道岔开关？」',
    ].join('\n\n'),
    partyBeats: [
      {
        actorId: 'ally-1',
        name: '韩雪柠',
        mood: '冷静果断',
        action: '十字准星稳稳锁定煤场雪橇车的油箱盖，同时检查防毒滤芯余量',
        line: '「只要你点头，我一枪就能点爆他们头车的副油箱制造混乱，绝不浪费第二颗子弹。」',
        relationHint: '随时准备远程火力策应你的战术决断',
      },
      {
        actorId: 'ally-2',
        name: '铁小满',
        mood: '按捺怒火',
        action: '紧咬牙关把液压扳手握得死紧，目光在煤场铁狼帮与地下发电机接口间来回挣扎',
        line: '「队长你下令吧！不管是去砸铁狼帮的狗头抢煤，还是先接通地下电源，我都听你的！」',
        relationHint: '对铁狼帮怀有深仇，但强压冲动服从你的大局指挥',
      },
      {
        actorId: 'ally-3',
        name: '雷恩（老狗）',
        mood: '警觉老辣',
        action: '给复合猎弩搭上一支缠着浸油布条的火箭，轻拍猎犬脊背安抚',
        line: '「风雪半个钟头后还要加大，咱们最好别在露天跟尸群缠斗太久。」',
        relationHint: '经验老到地提示气温损耗风险，暗中留意二楼调度室',
      },
    ],
    choices: [
      '渔翁得利奇袭煤场：让韩雪柠狙击引爆雪橇副油箱，带铁小满趁尸群扑咬铁狼帮时强夺现成无烟煤车（极寒射击/废土机动检定）',
      '谨慎探查地下二号粮库：全员佩戴防毒滤芯，用微光与热源试探门缝霉甜白雾成分后再潜入搜刮口粮（搜刮侦查/机械改装检定）',
      '占领制高点总揽全局：随雷恩先行突入二楼站区调度室，接通电力查看粮库内监控、道岔锁与历史行车日志',
      '安抚并叮嘱铁小满：先在月台背风处布设绊线火雷稳固退路，与她约定绝不盲目涉险后再稳步推进（求生铁意/火药复装检定）',
    ],
    choiceContexts: [
      '高风险高回报正面战术，可最快解决燃煤危机并替铁小满出口恶气，但需小心两面受敌。',
      '直奔高热军粮与医疗物资核心区，提前排查灰白孢子雾可避免全队免疫净度受损。',
      '信息优先策略，既能摸清地下母体位置与南下道岔状态，也能顺带帮雷恩解开寻女心结。',
      '稳扎稳打确保撤回列车的生命线畅通，同时加深与铁小满的信赖度防止她中途暴走。',
    ],
    selectionMode: 'single',
  },
};

const PRESET_04_XIANXIA_FARMING = {
  id: 'xianxia-farming',
  index: 4,
  genreTag: '修仙种田',
  genreCategory: 'xianxia-cozy',
  icon: '🌿',
  accentColor: '#34d399',
  badge: '灵田炼丹 · 苟道长生',
  title: '【修仙种田】青云灵谷：一亩长生田',
  subtitle: '灵植炼丹御兽长生 · 灵气/寿元/道心面板 · 仙家坊市种子丹药商城',
  episode: '第一季 · 惊蛰春雨与枯荣古树种',
  edition: '长生灵田经营规则 v2.0',
  tagline: '外头天骄争霸朝生暮死，不如守着山腰一亩灵田、两尊丹炉、三两知己，看紫芝抽芽、坐看沧海桑田。',
  worldFramework: {
    worldId: 'xianxia-farming',
    worldTitle: '青云灵谷：一亩长生田',
    genreTag: '修仙种田',
    attributesSchema: [
      attr('wood_affinity', '木灵亲和', 14, '决定灵植催熟品质、仙草变异嫁接率与山野灵脉感应'),
      attr('alchemy_fire', '丹火控温', 13, '决定开炉炼丹成丹率、丹纹品阶与灵膳药力锁留'),
      attr('formation', '阵纹推演', 12, '决定聚灵阵、护谷云雾迷阵与节气引雨阵的布置强度'),
      attr('divine_sense', '神识灵觉', 12, '决定御兽通灵、坊市鉴宝捡漏与暗算窥探预警'),
      attr('fortune', '福缘气运', 11, '影响灵田伴生奇珍、古修洞府偶遇与渡劫天眷'),
    ],
    vitalsSchema: [
      vital('lifespan_hp', '气血与寿元本源', 100, 100, '充沛则百病不侵、驻颜长生；受损可借灵丹仙草温养复原', true),
      vital('qi', '丹田灵气', 80, 80, '施展小云雨术、催动地火丹炉与维持护谷阵法的灵力源泉'),
      vital('dao_heart', '澄明道心', 90, 100, '顺遂本心耕读悟道则圆满通透，攀升至满值可水到渠成破境晋升'),
    ],
    economyPreset: {
      currencyName: '下品灵石',
      currencySymbol: '灵石',
      startingBalance: 320,
      tokenName: '青木长生道印',
      startingTokens: 2,
      shopName: '云麓山下 · 百草仙家坊市',
      shopItems: [
        shopItem('xian-seed-jade', '玉髓灵米优等谷种', 'consumable', 'common', 50, '播入灵田一季可收成满仓灵米，烹煮食用恢复 30 点灵气与气血'),
        shopItem('xian-pill-spring', '九露回春玉液丹', 'consumable', 'rare', 135, '清香沁脾的上品木系灵丹，恢复 45 点气血寿元本源并澄澈道心'),
        shopItem('xian-dew-moon', '帝流浆月华玉露', 'consumable', 'epic', 360, '点化灵植或灵兽立即褪去凡胎晋升品阶，亦可用于突破瓶颈'),
        shopItem('xian-hoe-spirit', '青蛟缠枝灵玉锄', 'equipment', 'rare', 220, '松土不伤灵根并自动除秽，灵植培育与采药检定 +2', {
          equipSlot: 'weapon',
          rollBonus: 2,
          targetSkills: ['spirit-planting', 'herb-grafting'],
        }),
        shopItem('xian-furnace-copper', '紫金八卦地火丹炉', 'equipment', 'epic', 390, '炉壁自铭聚火灵纹，炼丹控温与灵膳酿酒检定 +3', {
          equipSlot: 'accessory',
          rollBonus: 3,
          targetSkills: ['pill-refining', 'spirit-brew'],
        }),
        shopItem('xian-robe-cloud', '流云避尘青羽道袍', 'equipment', 'rare', 200, '冬暖夏凉且自带轻身护体灵光，阵法与遁速护身检定 +2', {
          equipSlot: 'armor',
          rollBonus: 2,
          targetSkills: ['mist-array', 'talisman-guard'],
        }),
        shopItem('xian-book-rain', '《四时小云雨诀真解》', 'skillbook', 'rare', 180, '灵植夫必修上乘行云布雨法门，参悟后立得 +1 技能点', {
          targetSkills: ['rain-spell'],
        }),
        shopItem('xian-book-pill', '《百草丹经·文武火候篇》', 'skillbook', 'rare', 190, '详述凝丹收火九法，研读后 +1 技能点', {
          targetSkills: ['pill-refining'],
        }),
        shopItem('xian-pack-gourd', '蒙尘古修储物旧葫芦', 'mystery_pack', 'epic', 260, '抹去残存禁制开启盲盒，随机获得上古灵种、奇物卡或仙缘神通卡'),
        shopItem('xian-revive-lotus', '七宝塑莲养魂丹', 'consumable', 'legendary', 780, '以万年灵莲重塑肉身招引真灵，可令陨落道侣或同门起死回生'),
      ],
    },
    skillTreePreset: [
      skillCat('spirit-farm', '灵植百草长生道', '🌱', [
        ['spirit-planting', '灵田精耕催熟', 'wood_affinity', '梳理灵土肥力与根系灵脉，大幅缩短千年仙草生长周期', 'Lv.3 每季灵植产出与极品率提升50%', 'Lv.5 寻常灵草亦可种出蕴含道韵的通灵仙株'],
        ['rain-spell', '小云雨甘霖术', 'wood_affinity', '凝聚山谷水木精气化作灵雨，润泽百亩并洗净虫害煞气', 'Lv.3 施法消耗灵气减半且附带群体回春', 'Lv.5 灵雨所至之处枯木逢春、邪祟退避'],
        ['herb-grafting', '仙种变异嫁接', 'fortune', '将古残种与山野奇花嫁接培育出失传灵果', 'Lv.3 嫁接检定获得优势', 'Lv.5 可培育出增加寿元上限与属性点的长生道果'],
      ]),
      skillCat('alchemy-feast', '丹鼎灵膳百艺', '⚗️', [
        ['pill-refining', '文武丹火凝丹', 'alchemy_fire', '精准把控药液融合与凝丹丹纹，杜绝炸炉废丹', 'Lv.3 成丹必出双倍数量或上品丹纹', 'Lv.5 可炼制破境结丹与洗髓易经的绝品宝丹'],
        ['spirit-brew', '百果灵酒仙膳', 'alchemy_fire', '以灵米仙果酿造琼浆、烹调药膳，潜移默化增长修为', 'Lv.3 饮宴后全队道心与好感大幅回升', 'Lv.5 百年陈酿一盏即可助人顿悟神通'],
        ['market-eye', '坊市捡漏鉴宝', 'divine_sense', '在散修地摊泥沙俱下的旧物中一眼识出蒙尘古宝灵种', 'Lv.3 坊市采购享八五折且售出丹药溢价30%', 'Lv.5 逛坊市随机触发低价淘到古修秘宝奇遇'],
      ]),
      skillCat('array-ward', '护谷阵法与苟道', '☯️', [
        ['mist-array', '聚灵云雾大阵', 'formation', '引地脉灵气汇聚谷中，同时以九曲幻雾遮蔽外人窥探', 'Lv.3 灵谷日常灵气恢复翻倍', 'Lv.5 大阵全开可令金丹大修亦迷失谷外无功而返'],
        ['talisman-guard', '灵木傀儡符甲', 'formation', '制符点化稻草木人代为巡田、锄草与迎敌护院', 'Lv.3 遇袭时木人自动替主角承受首轮伤害', 'Lv.5 炼成青木甲士军团镇守四方山门'],
        ['karma-avoid', '望气趋吉避凶', 'fortune', '感知因果劫气，远离宗门火并漩涡，稳坐钓鱼台', 'Lv.3 提前察觉登门访客的善恶因果', 'Lv.5 任何致命灾劫降临前皆能提前一步从容化解'],
      ]),
      skillCat('beast-companion', '御兽通灵山居', '🦊', [
        ['beast-tame', '灵兽饲育亲和', 'divine_sense', '喂养点化寻宝灵貂、酿蜜玄蜂与镇宅灵犬', 'Lv.3 灵兽每幕自动帮忙采集山珍或预警', 'Lv.5 契约灵兽觉醒瑞兽血脉并肩作战'],
        ['tea-dao', '煮茶论道养心', 'wood_affinity', '于竹亭烹灵茶与道侣师友清谈，涤荡心魔增进羁绊', 'Lv.3 夜谈互动额外提升同伴信赖与道心', 'Lv.5 双修共参大道时全队额外获得技能点感悟'],
        ['earth-pulse', '梳理地脉灵泉', 'formation', '疏通荒谷暗河泉眼，将贫瘠下等田温养晋升为仙品福地', 'Lv.3 解锁灵泉药浴消除一切负面暗伤', 'Lv.5 灵谷化作洞天福地，自生万年石钟乳'],
      ]),
    ],
    cardsPreset: {
      identity: [
        cardDef('xian-id-farmer', 'identity', '青木长生灵植夫', 'rare', '外门大比主动弃权领了荒僻山谷，却身怀先天乙木灵体', {
          passiveTrait: '灵植催熟与药性辨识检定+2',
          bonusSkill: 'spirit-planting',
          bonusCurrency: 80,
        }),
        cardDef('xian-id-alchemist', 'identity', '隐世丹鼎小传人', 'rare', '随身带着师父留下的半卷残破古丹方，控火细腻入微', {
          passiveTrait: '炼丹与灵膳检定+2',
          bonusSkill: 'pill-refining',
        }),
        cardDef('xian-id-geomancer', 'identity', '寻脉看山阵法师', 'epic', '能听见山川地脉呼吸，最擅把荒沟布成固若金汤的世外桃源', {
          passiveTrait: '阵法推演与坊市捡漏检定获得优势提示',
          bonusSkill: 'mist-array',
          bonusCurrency: 100,
        }),
      ],
      ability: [
        cardDef('xian-ab-spring', 'ability', '乙木甘霖一指春', 'rare', '生机勃发润物无声，本次种田、炼丹或交涉检定获得【优势】', {
          advantage: true,
        }),
        cardDef('xian-ab-epiphany', 'ability', '道心澄明顿悟一刻', 'epic', '心无挂碍天人交感，本次检定总值 +4', {
          rollBonus: 4,
        }),
        cardDef('xian-ab-array', 'ability', '引动护谷阵眼借势', 'common', '借山谷地脉灵压相助，使本次检定目标 DC -3', {
          dcShift: -3,
        }),
      ],
      item: [
        cardDef('xian-it-seed', 'item', '枯荣建木古树残种', 'legendary', '看似焦枯如炭的神秘树种，唯有用四季长生灵水浇灌方能萌发洞天核心'),
        cardDef('xian-it-bee', 'item', '紫金灵玉蜂王巢', 'rare', '安置于灵田畔不仅为灵花授粉增产，每月还可采收延寿百花蜜'),
        cardDef('xian-it-token', 'item', '内门执事讨债玉简', 'cursed', '年底须缴纳三百灵石谷租，若能炼出上品灵丹抵扣反而可结交内门贵人'),
      ],
    },
    directorOverrides: {
      revealStyle: 'detail-microscope',
      pacingSpeed: 2,
      difficultyTier: 'balanced',
      chaosLevel: 40,
      partyEcology: 'pure-coop',
      resurrectionLaw: 'mystic-revival',
      fogOfWar: { maskHiddenSecrets: true, maskExactAffinity: true },
      romanceAndParty: {
        romanceMode: 'free-organic',
        romanceWeight: 60,
        jealousyTension: 30,
        partyAutonomy: 75,
        campEventFreq: 2,
      },
      worldLore: {
        genre: '东方修仙种田 · 灵植炼丹御兽与苟道长生',
        powerTier: '练气→筑基→金丹→元婴（不卷杀伐争霸，以百艺入道坐看风云）',
        coreRules: '春种秋收、炼丹布阵、赶集易物皆可精进修为与道心；外界仙魔大劫与宗门征调会化作风波拍向灵谷，既可闭谷自守亦可暗赠灵丹结善缘改写因果。',
        factionsText: '青云外门灵植司、山下百草散修坊市、落难借住谷中的神秘剑修与灵狐一族。',
        worldCrisisLevel: 35,
        customNotes: '注重四季节气之美、灵草生长细节、丹香茶烟与山居道侣日常温情，兼具种田收获爽感与暗藏仙缘。',
      },
      boss: {
        enabled: true,
        name: '赤煞夺脉真君·黑水宗金丹老祖',
        title: '觊觎青云地脉灵眼的劫修巨擘',
        archetype: 'rival',
        phases: 2,
        currentPhase: 1,
        powerScale: 1.1,
        doomClock: { label: '宗门年底灵租大考与北境兽潮逼近', value: 0, max: 8, note: '八节气轮转期满将迎来灵租核验与兽潮过境考验' },
        foreshadowing: 'low',
        allowWeaknessBreak: true,
        discoveredWeaknesses: [],
      },
    },
    blueprint: {
      corePremise: '你接手了青云宗边缘一座灵泉半涸的荒芜小灵谷，在翻土开荒时意外挖出一枚温热的枯荣古树种，身边汇聚了落魄丹师师姐、受伤化形白狐少女与憨厚剑修邻院，一场慢煮岁月又暗藏洞天造化的长生田园史诗就此展开。',
      centralConflict: '如何在应付宗门苛刻灵租与外界劫修兽潮窥伺的同时，将荒谷经营成自给自足的洞天福地，并参透枯荣古种背后的长生大道。',
      routeBranches: [
        routeDef('route-eden', '万亩洞天·灵植成仙线', '专精疏通灵泉与仙种嫁接，催生建木幼苗将山谷升格为独立随身洞天'),
        routeDef('route-alchemy', '丹香满谷·坊市财神线', '与师姐联手改良古丹方与百果仙酿，垄断山下坊市高阶丹药成隐世巨富'),
        routeDef('route-array', '九曲大阵·苟道无敌线', '层层叠叠布下护谷仙阵与木人傀儡，任尔金丹来犯亦在谷口迷阵饮恨'),
        routeDef('route-romance', '竹庐听风·仙侣长生线', '烹茶酿酒温养羁绊，与心仪道侣共参长生诀，白首共守一谷春色'),
      ],
      endings: [
        endingDef('true', '真结局', '建木撑天：一谷自成不朽小仙界', '种活枯荣古树种并将地脉灵泉晋升至极品', '古树枝叶垂落万缕瑞气将整座灵谷托入云海洞天，沧海桑田宗门更迭，唯有青云灵谷四季如春、与世长存。', 15),
        endingDef('heroic', '王道结局', '百草丹尊：万修朝拜的护山福地', '以极品灵丹与护谷大阵化解兽潮及劫修之祸', '你的灵谷成了整片修真界求丹若渴的圣地，连宗门掌教登门亦须先在竹篱外递帖候茶。', 25),
        endingDef('bittersweet', '代价结局', '散尽灵田：换取故人飞升的一炉仙丹', '耗尽全谷百年地脉灵力炼成逆天续命破境仙丹', '灵谷重归寻常青山翠竹，但抬头望向九天飞升霞光时，你知道那缕仙缘里留着你们共种过的花香。', 10),
        endingDef('twist', '颠覆结局', '买下山门：百草商盟的幕后掌柜', '凭雄厚灵石与丹药人脉反向收购宗门外院产业', '打打杀杀哪有收租长久？昔日催缴谷租的执事如今都成了替你跑腿收购灵种的分号管事。', 15),
        endingDef('bond', '羁绊结局', '神仙眷侣：柴门竹影共长生', '与谷中知己道侣心意相通并共酿百年合卺灵酒', '春耕灵稻、夏采荷露、秋收紫芝、冬围丹炉，漫漫求仙路不再孤寂，每一岁光阴都甜若仙酿。', 25),
        endingDef('doom', '坏结局', '灵脉枯竭：收回田契的散修漂泊', '未能缴清年底灵租或护谷阵破灵田被毁', '灵泉彻底干涸，你只得背起行囊告别竹庐，再度沦为坊市里随波逐流的一介浮萍散修。', 10),
      ],
    },
  },
  startingPlayer: {
    name: '林栖梧',
    role: '青云外门·翠微谷新任灵植夫',
    school: '青云宗外院灵植司',
    path: '乙木长生诀 · 耕读入道',
    realm: '练气四层',
    quote: '争一时锋芒易折，养百年灵根方见长青。',
    note: '刚领下翠微谷三亩荒废灵田与三间青竹庐，怀里揣着开荒翻出的温热古树种。',
    skills: ['小云雨术', '辨识灵草', '文火烹茶'],
    abilities: [
      { id: 'ab-spring-drizzle', name: '指尖春霖', desc: '凝聚乙木灵水滋养幼苗或温养轻伤' },
      { id: 'ab-soil-sense', name: '探脉识土', desc: '掌按泥土即可感知地下虫害、暗泉与埋藏灵物' },
    ],
    items: ['铁木灵锄', '枯荣古树残种', '玉露灵茶一罐'],
    initialSkillLevels: { 'spirit-planting': 1, 'rain-spell': 1 },
  },
  startingParty: [
    allyDef({
      id: 'ally-1',
      name: '叶清欢',
      publicRole: '因炸炉被贬来谷中借住的丹房师姐',
      school: '青云宗丹鼎峰',
      path: '草木丹道 · 药膳灵酿',
      faction: 'ally',
      quote: '这次绝对不会炸炉了！只要你种出三株凝露草，师姐保准给你炼出带丹纹的回春丹！',
      note: '鼻尖偶沾一点炭灰的明媚丹修师姐，炼丹天赋极高却总喜欢大胆改良古方。',
      skills: ['控火炼丹', '百草配伍', '灵果药膳'],
      items: ['青铜小药鼎', '手抄残卷丹方'],
      vitals: [
        vital('lifespan_hp', '气血与寿元本源', 95, 100, '', true),
        vital('qi', '丹田灵气', 85, 85, ''),
        vital('dao_heart', '澄明道心', 88, 100, ''),
      ],
      affinity: 38,
      trust: 45,
      stage: '在意',
      attitudeHint: '态度：亲昵热忱，总拿新熬的灵果羹来竹庐找你试味',
      assistBonus: 2,
      memories: ['搬进翠微谷第一天你主动帮她修好了漏雨的丹房茅顶'],
      secrets: [
        {
          category: 'past',
          hint: '内门丹鼎峰屡次派人传话许诺接她回去，她却一概闭门不见。',
          truth: '她并非真因失误炸炉被贬，而是撞破了内门长老克扣寿元灵药炼制邪丹的丑闻，借炸炉自污躲来偏僻灵谷避祸兼暗研解药。',
        },
      ],
    }),
    allyDef({
      id: 'ally-2',
      name: '涂山白露',
      publicRole: '贪吃灵蜜而留在谷中看田的白衣少女',
      school: '后山云雾岭',
      path: '瑞兽通灵 · 幻雾匿踪',
      faction: 'ally',
      quote: '说好了，我替你赶走偷灵米的山鼠，收成时那坛桃花蜜酿得分我一半！',
      note: '自称山下猎户女儿的娇俏少女，一遇打雷或喝醉灵酒就会不小心冒出一对雪白狐耳。',
      skills: ['寻宝嗅觉', '幻雾迷踪', '灵兽号令'],
      items: ['碧玉小酒葫芦', '亮晶晶的山涧鹅卵石'],
      vitals: [
        vital('lifespan_hp', '气血与寿元本源', 105, 105, '', true),
        vital('qi', '丹田灵气', 90, 90, ''),
        vital('dao_heart', '澄明道心', 92, 100, ''),
      ],
      affinity: 32,
      trust: 40,
      stage: '熟稔',
      attitudeHint: '态度：灵动娇憨，对你的灵茶与手艺毫无抵抗力',
      assistBonus: 1,
      memories: ['偷挖灵薯被阵法绊住脚踝，你不但没责怪还替她包扎喂了蜜糕'],
      secrets: [
        {
          category: 'identity',
          hint: '谷中所有野兔与灵蜂见了她都会乖乖绕道行礼。',
          truth: '她是云雾岭一脉仅存的先天玉面灵狐幼主，因渡化形雷劫受创躲入翠微谷，其本命狐血正是唤醒灵谷深层古木灵脉的引子之一。',
        },
      ],
    }),
    allyDef({
      id: 'ally-3',
      name: '石破山',
      publicRole: '隔壁断剑崖养伤的憨厚体修师兄',
      school: '青云宗重剑堂',
      path: '搬山体修 · 阵石雕刻',
      faction: 'ally',
      quote: '林师弟尽管安心育苗，挑水开渠、打发泼皮执事的粗活包在某家身上！',
      note: '身材魁梧面相憨直却心思细腻的师兄，经脉曾受暗伤，如今最爱蹲在田埂看稻苗抽穗。',
      skills: ['开山垦荒', '重剑护院', '阵基刻石'],
      items: ['无锋玄铁重尺', '青石水缸'],
      vitals: [
        vital('lifespan_hp', '气血与寿元本源', 120, 120, '', true),
        vital('qi', '丹田灵气', 65, 65, ''),
        vital('dao_heart', '澄明道心', 85, 100, ''),
      ],
      affinity: 26,
      trust: 46,
      stage: '熟稔',
      attitudeHint: '态度：义气深重，愿为翠微谷挡在最前头',
      assistBonus: 2,
      memories: ['喝了你泡的温脉灵茶后多年经脉隐痛首次缓解'],
      secrets: [
        {
          category: 'past',
          hint: '他那柄看似普通铁尺的断口处偶有金丹级剑气内敛微鸣。',
          truth: '他曾是宗门十年前天骄榜魁首，为护同门硬接黑水宗老祖一掌致金丹碎裂跌落练气，若得谷中九转温脉灵药重续道基，可一剑惊天。',
        },
      ],
    }),
  ],
  startingClues: [
    {
      id: 'clue-01',
      title: '半涸的灵眼古井与青苔阵盘',
      detail: '竹庐后方的灵泉眼并非天然枯竭，井底卡着一块错位的聚灵青玉阵盘，只要疏通水脉重布阵纹便能令全谷灵气倍增。',
      status: '灵谷建设',
      foundAt: '翠微谷后院泉眼',
    },
    {
      id: 'clue-02',
      title: '惊蛰仙家坊市开集帖',
      detail: '明日山脚百草坊市逢惊蛰大集，不仅优等玉髓灵米种子降价，听说还有散修从古洞府带出了不识货的残损灵器。',
      status: '机缘风闻',
      foundAt: '山门布告栏',
    },
  ],
  openingScene: {
    id: 'xian-act1-opening',
    act: '第一幕 · 惊蛰开荒',
    title: '春雨润灵土，篱外叩门声',
    state: '进行中',
    summary: '惊蛰第一场细雨洒在刚翻垦好的三亩黑灵土上，灵泉井畔的古树种微微发烫；恰在此时，竹篱外既迎来了端着新丹炉的师姐与叼着野灵芝的白露，也远远走来一名神色倨傲的外门灵租管事。',
    goal: '安排惊蛰首播灵田与泉眼修缮计划，并妥善应对登门抽查田契的外门管事。',
    context: [
      '【GM 场面】春雷隐隐滚过远山云海，带着草木清甜的惊蛰灵雨淅淅沥沥落在翠微谷中。你挽起道袍袖口站在田埂边，脚下三亩新翻的松软灵土正饥渴地吞吐着微薄水气，掌心里那枚焦黑的「枯荣古树种」竟随着雨声传来一缕若有若无的心跳温热。竹庐檐下茶烟袅袅，而谷口青石小径尽头，一名身穿锦缎法衣的外门灵植司管事正摇着折扇踱步而来，似乎盯上了翠微谷这块刚清出来的向阳好地。',
      '【叶清欢 · 撑着油纸伞快步走来，压低声音往你手里塞了一只温润药瓶】「栖梧快看！那姓钱的管事惯会借口『春耕未播、荒废灵田』强收双倍押金。我这儿刚成了一炉下品回气散，要么拿丹药堵他的嘴，要么咱们赶在他进篱笆前先把头茬灵种播下去落定田契！」',
      '【涂山白露 · 蹲在古井石栏上晃着白皙小腿，鼻尖微动朝管事方向轻哼】「那胖管事袖袋里揣着一只噬灵虫竹筒呢！他八成想趁没人注意往咱们田里放虫毁苗，要不要我去他脚底下拌个幻雾滑跤？」',
      '【石破山 · 扛着两桶刚挑满的山泉大步踏至篱门内，沉稳抱臂】「林师弟但凭本心行事，按宗门律例新领灵谷有三个月免租期，他敢硬闯篱门放虫，某家替你扭他去执法堂评理！」',
    ].join('\n\n'),
    partyBeats: [
      {
        actorId: 'ally-1',
        name: '叶清欢',
        mood: '关切筹谋',
        action: '替你把油纸伞往头顶倾斜几分，指尖已悄悄扣住一枚提神醒脑的清风符',
        line: '「咱们好不容易才把竹庐拾掇出家的模样，可不能让这俗人坏了惊蛰春雨的好兆头。」',
        relationHint: '早已把翠微谷当作与你共守的安稳归处',
      },
      {
        actorId: 'ally-2',
        name: '涂山白露',
        mood: '狡黠跃跃欲试',
        action: '指尖绕着一缕淡白雾气，眼睛亮晶晶地瞄着钱管事腰间的虫筒与灵石袋',
        line: '「只要你眨眨眼，我保准让他自己把虫筒摔在自己靴子上，谁也瞧不出破绽！」',
        relationHint: '想用狐族小幻术替你出头护田',
      },
      {
        actorId: 'ally-3',
        name: '石破山',
        mood: '渊渟岳峙',
        action: '将重尺往篱门青石旁轻轻一顿，震散积水立起无形威势',
        line: '「有某家在，谁也休想在翠微谷撒野。」',
        relationHint: '可靠的护院门神，随时可为你撑腰震慑宵小',
      },
    ],
    choices: [
      '借惊蛰雨气当场施展小云雨术播下灵米与古树种，以木灵生机触发宗门田契护罩堂堂正正定权（木灵亲和/灵田精耕检定）',
      '与白露默契配合反将一军：正面煮茶笑迎钱管事，暗让白露用幻雾勾破其袖中噬灵虫筒令其自食恶果（神识灵觉/望气避凶检定）',
      '拉叶清欢走丹道人情牌：以新出炉灵丹与后续丹药分成稳住管事，顺势套取明日百草坊市与内门收购情报',
      '先不管谷口俗客，趁春雨涨潮跳入后院古井拨正聚灵阵盘，瞬间引动浓郁灵雾笼罩全谷闭门谢客（阵纹推演/聚灵大阵检定）',
    ],
    choiceContexts: [
      '最契合种田大道的破局法，既能趁惊蛰节气让古树种扎根萌芽，又能按宗门铁律令管事无话可说。',
      '轻松解气的智取路线，揭穿暗算把柄可让钱管事反赔一笔封口灵石，并大幅提升白露好感。',
      '和气生财的苟道经营路线，化阻力为坊市销路渠道，并加深与叶清欢的合作默契。',
      '阵法苟道流开局，一劳永逸修复灵谷灵气根基并开启云雾迷阵，把主动权牢牢握在谷内。',
    ],
    selectionMode: 'single',
  },
};

const PRESET_05_COZY_RETIREMENT = {
  id: 'cozy-retirement',
  index: 5,
  genreTag: '田园养老',
  genreCategory: 'cozy-slice-of-life',
  icon: '📮',
  accentColor: '#fbbf24',
  badge: '治愈海岛 · 慢活羁绊',
  title: '【田园养老】海风慢邮局：退休勇者的海岛余生',
  subtitle: '治愈海岛生活与邻里羁绊 · 惬意值/厨艺/人情面板 · 海岛集市杂货铺',
  episode: '第一封信 · 橘子汽水味的初夏海风',
  edition: '治愈慢活无死保护规则 v2.0',
  tagline: '屠龙圣剑拿来切西瓜刚刚好。卸下拯救世界的盔甲，在鸥鸟盘旋的南风岛当一名送信、钓鱼、烤面包的慢邮差。',
  worldFramework: {
    worldId: 'cozy-retirement',
    worldTitle: '海风慢邮局：退休勇者的海岛余生',
    genreTag: '田园养老',
    attributesSchema: [
      attr('cooking', '料理烘焙', 13, '决定海鲜浓汤、窑烤面包与下午茶甜点抚慰人心的美味度'),
      attr('island_craft', '海钓园艺', 13, '决定潮间带赶海垂钓、邮局小花圃栽种与旧木家具修缮手艺'),
      attr('warmth', '邻里人情', 14, '决定倾听岛民心事、调解街坊小别扭与投递无名旧信的共情力'),
      attr('old_prowess', '旧日身手', 12, '偶尔用来单手扶住被台风吹飞的渔船或吓跑偷瓜野猪的退休余威'),
      attr('serenity', '慢活心境', 13, '决定午后吊床小憩、看云听涛与化解往昔战争疲惫的豁达度'),
    ],
    vitalsSchema: [
      vital('stamina', '今日悠闲精力', 100, 100, '跑腿送信、赶海做饭的日常活力，睡一觉或喝杯冰柠檬茶即满血复活', true),
      vital('coziness', '惬意幸福值', 85, 100, '享受海风阳光与美食时攀升，高惬意值会令日常检定处处顺心如意'),
      vital('island_bond', '海岛人情温度', 75, 100, '岛民街坊对慢邮局的喜爱与眷恋，盈满时全岛都是你的后盾'),
    ],
    economyPreset: {
      currencyName: '海贝银币',
      currencySymbol: '贝',
      startingBalance: 280,
      tokenName: '海风火漆纪念邮票',
      startingTokens: 3,
      shopName: '南风码头 · 鸥鸣早市杂货铺',
      shopItems: [
        shopItem('cozy-soda-orange', '冰镇海盐橘子汽水', 'consumable', 'common', 25, '啵的一声打开初夏清凉，恢复 30 点精力与 15 点惬意幸福值'),
        shopItem('cozy-flour-honey', '风车磨坊金麦面粉与野花蜜', 'consumable', 'common', 40, '烘焙出炉满街飘香的蜂蜜吐司，宴请同伴大幅增进人情与好感'),
        shopItem('cozy-tea-sunset', '晚霞柑橘安神花茶礼盒', 'consumable', 'rare', 95, '在邮局露台共饮，恢复 40 点惬意值并解锁一段温馨夜话回忆'),
        shopItem('cozy-rod-bamboo', '老船长手作斑竹海钓竿', 'equipment', 'rare', 150, '韧性绝佳从不空军，海钓赶海与慢活检定 +2', {
          equipSlot: 'weapon',
          rollBonus: 2,
          targetSkills: ['sea-angling', 'garden-tending'],
        }),
        shopItem('cozy-bike-bell', '漆成薄荷绿的邮差复古单车', 'equipment', 'rare', 180, '车筐能装鲜花与包裹，环岛投递与偶遇奇趣事件检定 +2', {
          equipSlot: 'accessory',
          rollBonus: 2,
          targetSkills: ['letter-sleuth'],
        }),
        shopItem('cozy-apron-linen', '刺绣海鸥亚麻主厨围裙', 'equipment', 'epic', 240, '系上便有家的烟火温柔，料理烘焙与邻里交心检定 +3', {
          equipSlot: 'armor',
          rollBonus: 3,
          targetSkills: ['hearth-cooking', 'heart-listen'],
        }),
        shopItem('cozy-book-fish', '《南风群岛四季潮汐鱼谱》', 'skillbook', 'rare', 130, '记录荧光夜海与传说黄金鲷鱼钓点，翻阅后 +1 技能点', {
          targetSkills: ['sea-angling'],
        }),
        shopItem('cozy-book-bake', '《石窑果木烘焙百味帖》', 'skillbook', 'rare', 130, '教你烤出外酥里软的海盐可颂，使用后 +1 技能点', {
          targetSkills: ['hearth-cooking'],
        }),
        shopItem('cozy-pack-bottle', '海滩冲上来的玻璃漂流瓶', 'mystery_pack', 'epic', 160, '拔开软木塞随机获得远方藏宝小画片、治愈生活卡或奇妙海岛纪念物'),
        shopItem('cozy-bell-party', '海岛篝火晚宴召集铜铃', 'consumable', 'epic', 260, '举办全岛海鲜烧烤音乐夜，邀回外出远航暂离的伙伴并令全队好感暴涨'),
      ],
    },
    skillTreePreset: [
      skillCat('postal-warmth', '慢邮差与解忧信笺', '✉️', [
        ['letter-sleuth', '旧信寻址溯源', 'warmth', '为褪色无名信件拼凑收信人线索，圆解跨越数十年的海岛挂念', 'Lv.3 寻访岛民往事检定必获友善配合', 'Lv.5 每送达一封尘封旧信皆能点亮一处海岛奇迹景观'],
        ['heart-listen', '露台倾听解忧', 'warmth', '在邮局藤椅上泡一壶茶，让心事重重的访客卸下防备敞开心扉', 'Lv.3 同伴与邻里交心好感增幅提升50%', 'Lv.5 可温柔化解来访宿敌的执念，令其也留在岛上养老'],
        ['wax-calligraphy', '火漆代笔传情', 'serenity', '替嘴硬害羞的街坊润色家书与情书，字句温暖动人', 'Lv.3 调解误会与撮合善缘检定+2', 'Lv.5 亲手写下的明信片可化作同伴珍藏一生的专属信物'],
      ]),
      skillCat('island-gourmet', '海风厨房与微醺', '🥐', [
        ['hearth-cooking', '石窑海鲜料理', 'cooking', '将刚上岸的鲜鱼、番茄与迷迭香化作令人幸福眯眼的美味餐桌', 'Lv.3 每日餐点额外恢复全队20点惬意值', 'Lv.5 招牌料理名扬海外，连微服王女与retired魔王都慕名蹭饭'],
        ['cafe-brew', '手冲咖啡与果酒', 'cooking', '调制冰滴咖啡、青梅气泡酒与午后海盐冰淇淋', 'Lv.3 下午茶互动额外触发同伴私密小剧场', 'Lv.5 特调饮品赋予全队整幕幸运顺风加成'],
        ['market-chat', '早市挑鲜人脉', 'warmth', '和渔夫阿婆熟络寒暄，总能拿到刚靠岸的第一网极品鲜货', 'Lv.3 杂货铺采购享八折且常获赠添头蔬果', 'Lv.5 早市闲聊自动收获全岛最新趣闻与寻宝线索'],
      ]),
      skillCat('sea-garden', '赶海垂钓与花房', '🎣', [
        ['sea-angling', '礁石海钓大师', 'island_craft', '伴着落日余晖甩竿听潮，钓起大石斑乃至海底沉船小古董', 'Lv.3 海钓检定获得优势且收获翻倍', 'Lv.5 可在荧光海夜钓时偶遇传说中的温和海灵兽'],
        ['garden-tending', '邮局绣球花圃', 'island_craft', '在白墙蓝窗下种满绣球、柠檬树与薄荷，打造最美转角', 'Lv.3 回到邮局休整自动回满惬意值', 'Lv.5 四季花香吸引珍稀彩蝶与远方旅人驻足留礼'],
        ['wood-repair', '浮木手作木工', 'island_craft', '修补老灯塔木梯、打造摇椅与猫窝的巧手木艺', 'Lv.3 修缮海岛公共设施提升大量人情温度', 'Lv.5 亲手打造的家具与礼物附带永久检定祝福'],
      ]),
      skillCat('hidden-hero', '深藏功名旧勇者', '🏖️', [
        ['casual-might', '不动声色举重若轻', 'old_prowess', '表面说自己腰酸背痛，顺手单臂托住滑坡落石还不洒半滴茶', 'Lv.3 应对台风、塌方等意外危机检定+3', 'Lv.5 以最日常的农具厨具轻松化解一切外界麻烦'],
        ['hammock-nap', '吊床听涛冥想', 'serenity', '在椰林树荫下美美睡个午觉，什么天下大势都不如晚饭吃啥重要', 'Lv.3 免疫一切焦虑、催促与精神施压', 'Lv.5 散漫松弛的气场能感染身边紧绷的同伴一起慢下来'],
        ['pet-whisper', '海鸥橘猫亲和', 'serenity', '岛上的胖橘猫与白海鸥都是你的编外副邮差', 'Lv.3 小动物每幕会叼来贝壳银币或小线索', 'Lv.5 动物伙伴可在关键时刻替你把信送到任何隐秘角落'],
      ]),
    ],
    cardsPreset: {
      identity: [
        cardDef('cozy-id-hero', 'identity', '假死隐退的前任救世勇者', 'epic', '王都广场雕像本人，如今最大的烦恼是邮局屋顶的橘猫又胖了两斤', {
          passiveTrait: '日常掩饰身份与突发救场检定+2',
          bonusSkill: 'casual-might',
          bonusCurrency: 60,
        }),
        cardDef('cozy-id-baker', 'identity', '厌倦宫廷宴席的流浪甜点师', 'rare', '比起金盘银器，更爱看海岛孩子咬下刚出炉菠萝包时的笑脸', {
          passiveTrait: '料理烘焙与茶叙共情检定+2',
          bonusSkill: 'hearth-cooking',
        }),
        cardDef('cozy-id-lighthouse', 'identity', '守望星海的灯塔邮务长', 'rare', '喜欢收集各地邮戳与海螺回声，温柔守护每一封迟到的信', {
          passiveTrait: '旧信寻址与海钓检定获得优势提示',
          bonusSkill: 'letter-sleuth',
        }),
      ],
      ability: [
        cardDef('cozy-ab-breeze', 'ability', '恰到好处的初夏海风', 'rare', '心情舒畅万事顺遂，本次日常或交心检定获得【优势】', {
          advantage: true,
        }),
        cardDef('cozy-ab-reflex', 'ability', '退休勇者的肌肉记忆', 'epic', '看似随手一扶实则快若惊鸿，本次检定总值 +4', {
          rollBonus: 4,
        }),
        cardDef('cozy-ab-treat', 'ability', '递上一块刚烤好的曲奇', 'common', '没有人能拒绝黄油香气，使本次交涉或安抚检定 DC -3', {
          dcShift: -3,
        }),
      ],
      item: [
        cardDef('cozy-it-sword', 'item', '当成切瓜刀的传说圣剑（钝化版）', 'legendary', '被你特意包上木柄放在厨房架子上，切冰镇西瓜笔直不流汁'),
        cardDef('cozy-it-bag', 'item', '装着三十年前未寄出情书的旧邮袋', 'rare', '老局长移交的樟木箱底遗物，藏着南风岛半个世纪前的浪漫往事'),
        cardDef('cozy-it-cat', 'item', '副局长胖橘猫「蛋黄」的铃铛项圈', 'rare', '摇一摇铃铛，蛋黄就会喵喵叫着带你去岛上的秘密观景台'),
      ],
    },
    directorOverrides: {
      revealStyle: 'detail-microscope',
      pacingSpeed: 1,
      difficultyTier: 'relaxed',
      chaosLevel: 30,
      partyEcology: 'pure-coop',
      resurrectionLaw: 'story-armor',
      fogOfWar: { maskHiddenSecrets: true, maskExactAffinity: true },
      romanceAndParty: {
        romanceMode: 'free-organic',
        romanceWeight: 65,
        jealousyTension: 20,
        partyAutonomy: 75,
        campEventFreq: 1,
      },
      worldLore: {
        genre: '奇幻背景治愈田园养老 · 海岛慢生活与温情群像',
        powerTier: '魔王已讨伐完毕的和平年代（满级大佬在海边隐居过日子）',
        coreRules: '免死保护法则（story-armor）全程生效——这里没有残酷厮杀与死亡焦虑，最大的危机不过是夏夜台风过境、傲娇故人找上门催你复出、或是晚霞祭典的烟花受潮。',
        factionsText: '海风慢邮局屋檐下小家庭、南风岛渔村街坊会、偶尔微服登岛度假的王都故旧。',
        worldCrisisLevel: 5,
        customNotes: '极致治愈松弛感，多描写光影、海浪、食物香气、猫咪呼噜声与邻里同伴间自然流露的温柔默契。',
      },
      boss: {
        enabled: true,
        name: '盛夏双子台风与王都复职劝说团',
        title: '试图打破海岛悠闲假期的最大年度风波',
        archetype: 'calamity',
        phases: 2,
        currentPhase: 1,
        powerScale: 0.8,
        doomClock: { label: '仲夏灯塔海神祭筹备进度', value: 1, max: 8, note: '八日后便是全岛最盛大的仲夏海神烟花夜，所有心愿都将在灯塔下揭晓' },
        foreshadowing: 'low',
        allowWeaknessBreak: true,
        discoveredWeaknesses: [],
      },
    },
    blueprint: {
      corePremise: '讨伐完深渊魔王后你悄悄假死功成身退，来到四季温暖的南风岛接手了一间爬满蓝雪花的海风慢邮局。在整理阁楼旧信箱时你发现了几封迟到多年的未投递信件，而岛上的花店姑娘、同样跑来隐居的某位「神秘新邻居」与老灯塔守望人也闯入了你的悠闲余生。',
      centralConflict: '在一封封旧信串联起的海岛温情故事里治愈昔日征战的疲惫，并决定当王都故人循迹找来时，如何守护这片慢下来的海风日常。',
      routeBranches: [
        routeDef('route-letters', '时光邮差·全岛旧信线', '走遍灯塔、渔港与老教堂，将阁楼尘封的未寄之信一一送到收信人手中'),
        routeDef('route-bistro', '海风食堂·烟火美食线', '在邮局一楼增设露台面包咖啡座，用四季海岛料理俘获全岛与远客的胃'),
        routeDef('route-festival', '重修灯塔·仲夏夜祭线', '带领街坊修缮百年老灯塔与海滨步道，办一场点亮整片夜海的烟花盛典'),
        routeDef('route-heart', '落日余生·海边同居线', '与屋檐下朝夕相处的陪伴者看遍潮起潮落，许下不再漂泊的余生约定'),
      ],
      endings: [
        endingDef('true', '真结局', '南风长信：被整个海岛温柔接住的勇者', '送达全部尘封旧信并点亮百年灯塔仲夏烟花', '即使王都使者认出了你，全岛街坊也默契地笑着替你打掩护——世界已经和平，英雄终于拥有了只属于自己的平凡盛夏。', 20),
        endingDef('heroic', '王道结局', '海风无恙：台风夜后的彩虹码头', '在盛夏台风夜守护渔港与老灯塔毫发无损', '雨过天晴的海面架起双道彩虹，你的慢邮局挂满了岛民送来的感谢花环与晒干的甜鱼干。', 25),
        endingDef('bittersweet', '代价结局', '远航明信片：留有一盏灯的港湾', '有人为完成未竟心愿暂时登船远游，约定来年花开归岛', '邮局窗台的风铃随海风轻响，信箱里每月都会准时躺着一张来自远方海岸的手绘明信片。', 10),
        endingDef('twist', '颠覆结局', '勇者与魔王的退休茶话会', '揭开神秘新邻居真身并把昔日宿敌变成邮局长期饭票搭子', '谁能想到当年震动大陆的宿命双雄，如今正坐在同一把太阳伞下为谁洗今天晚饭的碗而猜拳。', 15),
        endingDef('bond', '羁绊结局', '海风与你皆是归途：蓝雪花下的余生契约', '与心仪同伴好感信赖满溢，在灯塔落日下互许心意', '白墙蓝窗的小邮局从此有了两位主人，往后岁岁年年，清晨有烤面包的麦香，傍晚有并肩散步的晚霞。', 25),
        endingDef('doom', '坏结局', '被抓回王都加班的荣誉宰相', '不慎彻底暴露真身且未能说服复职团放手', '看着案头堆积如山的王都礼仪公文，你含泪怀念南风岛吊床上那瓶还没喝完的冰镇橘子汽水。', 5),
      ],
    },
  },
  startingPlayer: {
    name: '安珀',
    role: '海风慢邮局·新任代理局长',
    school: '南风岛邮务所（前黎明讨伐团团长）',
    path: '慢活邮差 / 隐藏满级剑圣',
    realm: '返璞归真·休假中',
    quote: '十万火急的公文别找我，慢递的明信片和刚出炉的柠檬派管够。',
    note: '穿着宽松海魂衫与亚麻短裤的年轻退休勇者，肩头常停着一只爱蹭面包屑的白海鸥。',
    skills: ['石窑烘焙', '礁石海钓', '举重若轻'],
    abilities: [
      { id: 'ab-warm-tea', name: '手冲冰柠茶', desc: '递上一杯恰到好处的清凉饮品，瞬间拉近交谈距离' },
      { id: 'ab-hero-hand', name: '顺手托一把', desc: '看似巧合地稳住任何滑倒的人、翻倒的花盆或失控货车' },
    ],
    items: ['薄荷绿复古邮差包', '老局长留下的阁楼钥匙', '刚烤好的海盐黄油卷×4'],
    initialSkillLevels: { 'hearth-cooking': 1, 'heart-listen': 1 },
  },
  startingParty: [
    allyDef({
      id: 'ally-1',
      name: '苏晴栀',
      publicRole: '邮局隔壁「潮声花房」的园艺店主',
      school: '南风岛花房街',
      path: '草木花语 · 香草甜点',
      faction: 'ally',
      quote: '早安呀安珀局长！今天寄往外岛的信封，要不要也夹一片晒干的蓝雪花瓣？',
      note: '笑起来眼弯如月牙的草帽花店姑娘，把慢邮局外墙的三角梅与绣球打理得生机勃勃。',
      skills: ['四季花艺', '香草果酱', '岛民百事通'],
      items: ['藤编剪花篮', '自制青柠薄荷果酱'],
      vitals: [
        vital('stamina', '今日悠闲精力', 95, 100, '', true),
        vital('coziness', '惬意幸福值', 90, 100, ''),
        vital('island_bond', '海岛人情温度', 88, 100, ''),
      ],
      affinity: 40,
      trust: 50,
      stage: '在意',
      attitudeHint: '态度：明朗温柔，每天清晨都会隔着矮篱笆和你道早安',
      assistBonus: 2,
      memories: ['你登岛第一天帮她把一整车重花泥轻松搬上了石阶'],
      secrets: [
        {
          category: 'past',
          hint: '阁楼那捆未寄出的旧信里，最上面一封收件人姓氏恰与她外婆相同。',
          truth: '她守着花房是为了替年迈外婆等一封四十年前远航灯塔工寄出的回信，却不知那封信当年卡在了旧邮筒夹层里。',
        },
      ],
    }),
    allyDef({
      id: 'ally-2',
      name: '瑟琳娜',
      publicRole: '刚租下海崖白屋的怕晒黑发女画家',
      school: '海崖写生画室',
      path: '风景油画 · 神秘夜游者',
      faction: 'ally',
      quote: '哼，本小姐只是贪图这座小岛的鱼汤勉强能入口罢了……明、明天中午还有烤鲷鱼吗？',
      note: '撑着蕾丝黑阳伞、举止带着几分贵族傲娇气的新邻居，画海景极美却连煤气灶都不太会开。',
      skills: ['色彩写生', '古语辨识', '夜间观星'],
      items: ['旅行油画箱', '遮阳黑蕾丝伞'],
      vitals: [
        vital('stamina', '今日悠闲精力', 90, 100, '', true),
        vital('coziness', '惬意幸福值', 82, 100, ''),
        vital('island_bond', '海岛人情温度', 65, 100, ''),
      ],
      affinity: 32,
      trust: 38,
      stage: '暧昧拉扯',
      attitudeHint: '态度：嘴硬心软，每天傍晚都会借口取包裹溜来邮局蹭晚饭',
      assistBonus: 2,
      memories: ['画架差点被海风吹落悬崖时被你一把捞回，耳根红了一整晚'],
      secrets: [
        {
          category: 'identity',
          hint: '看到你厨房里那把用来切西瓜的钝化长剑时，她端茶杯的手抖得差点泼出来。',
          truth: '她正是半年前同样宣布「退位失踪」的魔族末代年轻女魔王——两人都没摘下面具时的宿敌，如今谁也没认出对方，双双在同一个小岛安心蹭饭养老。',
        },
      ],
    }),
    allyDef({
      id: 'ally-3',
      name: '海伯（林老船长）',
      publicRole: '退休老灯塔守望人兼钓鱼搭子',
      school: '南风港渔业会',
      path: '潮汐航海 · 木雕烟斗',
      faction: 'ally',
      quote: '年轻人别走那么急嘛，信早半天晚半天都在路上，先把这尾刚上钩的黄鸡鱼烤了再说！',
      note: '胡子花白精神矍铄的老海员，熟悉南风群岛每一块暗礁与老一辈岛民的悲欢往事。',
      skills: ['观云识潮', '舢板掌舵', '老岛掌故'],
      items: ['胡桃木老烟斗', '黄铜单筒望远镜'],
      vitals: [
        vital('stamina', '今日悠闲精力', 90, 100, '', true),
        vital('coziness', '惬意幸福值', 95, 100, ''),
        vital('island_bond', '海岛人情温度', 95, 100, ''),
      ],
      affinity: 35,
      trust: 55,
      stage: '熟稔',
      attitudeHint: '态度：慈祥豁达，把你当自家最投缘的晚辈看待',
      assistBonus: 1,
      memories: ['两人在防波堤并肩夜钓，一言不发却默契地钓满了一整桶海鲈'],
      secrets: [
        {
          category: 'past',
          hint: '他早已看穿你单手拎起两百斤船锚绝非普通邮差，却只是笑眯眯地替你保密。',
          truth: '他年轻时曾是皇家远洋舰队领航员，一眼就识破了你的勇者勋章剑茧，暗中串联全岛老街坊立下规矩：谁也不许打扰新邮差大人的安宁假期。',
        },
      ],
    }),
  ],
  startingClues: [
    {
      id: 'clue-01',
      title: '阁楼樟木箱里的三封无名旧信',
      detail: '最上面一封贴着绝版灯塔邮票，信封正面被海水浸模糊只剩「致花房阿栀的……」字样与半枚海螺火漆印。',
      status: '温情委托',
      foundAt: '慢邮局二楼阁楼',
    },
  ],
  openingScene: {
    id: 'cozy-act1-opening',
    act: '第一幕 · 海风初夏',
    title: '烤面包的香气与迟到的第一封信',
    state: '进行中',
    summary: '阳光穿过蓝白格子窗帘洒在邮局原木柜台上，副局长胖橘猫「蛋黄」正趴在刚翻出来的旧信袋旁打呼噜，门外风铃叮当一响，两位熟悉的访客与一位扛着大鱼竿的老友同时聚在了露台前。',
    goal: '开启海风慢邮局营业的第一天，决定上午是先投递旧信、筹备露台早茶，还是出海垂钓。',
    context: [
      '【GM 场面】初夏上午九点的南风岛，海面蓝得像一块刚洗净的琉璃。海风裹着柠檬叶与咸湿浪花的香气吹进慢邮局敞开的木窗，石窑里最后一盘海盐黄油卷刚刚烤出金黄酥脆的焦边。你把阁楼樟木箱里那封海水浸染过的旧信轻轻摆在柜台阳光下晾晒，胖橘猫「蛋黄」睡眼惺忪地伸了个懒腰，用毛茸茸的脑袋蹭了蹭你的手腕。随着门口贝壳风铃「叮铃铃」一串轻响，热闹而悠闲的一天拉开了序幕。',
      '【苏晴栀 · 双手捧着一盆开得正盛的冰蓝绣球花探进门来，鼻尖轻轻一嗅露出灿烂笑意】「哇，隔着半条坡道都闻到安珀局长的黄油卷香啦！这盆绣球放邮筒旁边刚刚好……咦，柜台上那封旧信上的灯塔邮票，怎么那么像我外婆相册里夹着的那张？」',
      '【瑟琳娜 · 撑着黑蕾丝阳伞停在露台台阶下，目光明明黏在面包篮上却偏过头轻咳一声】「我、我只是顺路来问问从王都寄来的颜料包裹到了没有！既然你烤多了吃不完，配一杯冰镇橘子汽水勉强尝一个也不是不行……」',
      '【海伯 · 扛着两根斑竹钓竿乐呵呵地拍了拍邮局木栏杆】「安珀小子！今早东南潮水清得很，浅水湾全是肥美的金线鲷，送完信要不要跟老头子摇船出去甩两竿？中午正好架锅熬鱼汤！」',
    ].join('\n\n'),
    partyBeats: [
      {
        actorId: 'ally-1',
        name: '苏晴栀',
        mood: '惊喜温柔',
        action: '小心翼翼地放下绣球花盆，好奇又屏息地凝视柜台上那封半褪色的旧信封',
        line: '「安珀，这封信……我可以帮你一起辨认上面被海水泡糊的地址吗？」',
        relationHint: '旧信似乎触动了她心底珍藏的家事记忆',
      },
      {
        actorId: 'ally-2',
        name: '瑟琳娜',
        mood: '傲娇期待',
        action: '收起阳伞坐进露台树荫下的藤椅里，悄悄伸手挠了挠胖橘猫蛋黄的下巴',
        line: '「看什么看，本画家画海浪很费体力的，快把汽水端上来啦！」',
        relationHint: '嘴硬蹭吃蹭喝，实则十分享受邮局露台的松弛氛围',
      },
      {
        actorId: 'ally-3',
        name: '海伯（林老船长）',
        mood: '悠然畅快',
        action: '从鱼篓里拎出一瓶冰凉的井水泡青梅递上露台桌面',
        line: '「哈哈，慢邮局第一天开张人气就这么旺，这瓶酸梅酿给大伙儿解解暑！」',
        relationHint: '乐见年轻人热热闹闹聚在一起',
      },
    ],
    choices: [
      '端出热腾腾的海盐黄油卷与冰镇汽水招待大家，在露台阳光下和晴栀一起拼读那封海水旧信（邻里人情/旧信寻址检定）',
      '特意给瑟琳娜调一杯加双倍冰块与薄荷叶的橘子汽水，顺手帮她搬重包裹并逗逗这位不会做饭的傲娇女画家（料理烘焙/露台倾听检定）',
      '应下海伯的邀约：把新鲜面包打包带上小木船，约众人一块去浅水湾海钓金线鲷筹备中午的露天鲜鱼浓汤宴（海钓园艺检定）',
      '骑上薄荷绿邮差单车先绕南风港晨间巡游一圈，给街坊派发开张明信片并去鸥鸣早市淘些新奇食材与漂流瓶',
    ],
    choiceContexts: [
      '温暖开启时光旧信主线，第一时间拉近与苏晴栀的情感距离并揭开四十年前灯塔情书的一角。',
      '高甜欢喜冤家互动线，直戳瑟琳娜傲娇软肋，大幅提升惬意值与她的隐藏心动好感。',
      '悠闲海岛野炊群像线，享受阳光海钓乐趣，用丰盛渔获把全队人情温度烘托得暖洋洋。',
      '自由漫游探索路线，熟悉海岛风土人情与早市货架，随机偶遇趣味邻里支线。',
    ],
    selectionMode: 'single',
  },
};

const PRESET_06_URBAN_ROMANCE = {
  id: 'urban-romance',
  index: 6,
  genreTag: '都市恋爱',
  genreCategory: 'urban-romance',
  icon: '💫',
  accentColor: '#f472b6',
  badge: '合租群像 · 心动四重奏',
  title: '【都市恋爱】星光合租屋的四重奏',
  subtitle: '1主角+3性格鲜明女主高互动都市追梦与恋爱群像 · 心动/精力/灵感面板 · 约会礼物生活馆',
  episode: '第一乐章 · 梅雨季的露台招租夜',
  edition: '都市心动群像规则 v2.0',
  tagline: '江城老洋房顶层的星光露台下，四个怀揣梦想的年轻灵魂撞进同一屋檐——暧昧不预设剧本，每一次深夜煮面与伞下并肩都算数。',
  worldFramework: {
    worldId: 'urban-romance',
    worldTitle: '星光合租屋的四重奏',
    genreTag: '都市恋爱',
    attributesSchema: [
      attr('empathy', '情绪共鸣', 14, '捕捉她欲言又止的微表情、在脆弱时刻给予恰到好处安慰的温柔敏锐度'),
      attr('aesthetics', '穿搭审美', 12, '决定约会氛围营造、礼物挑选眼光与镜头视觉构图品味'),
      attr('culinary', '深夜料理', 13, '决定宵夜煮面、周末早午餐与治愈加班疲惫的居家厨艺魅力'),
      attr('career', '职场破局', 13, '决定独立工作室提案、商业谈判、危机公关与追梦事业推进力'),
      attr('wit', '幽默机敏', 12, '决定轻松接梗、巧妙化解修罗场微妙尴尬与制造心动惊喜的反应力'),
    ],
    vitalsSchema: [
      vital('stamina', '都市精力', 100, 100, '支撑白天打拼与夜晚约会谈心的活力，归零只会累倒在沙发盖毯小睡（免死保护）', true),
      vital('heartbeat', '心动共鸣力', 80, 100, '在高质量陪伴与暧昧拉扯中积蓄，可用于触发专属心动名场面与援护加成'),
      vital('inspiration', '追梦灵感', 75, 100, '碰撞创意、攻克事业难关的核心燃料，满溢时可产出轰动全城的代表作'),
    ],
    economyPreset: {
      currencyName: '星光生活金',
      currencySymbol: '￥',
      startingBalance: 1200,
      tokenName: '江畔摩天轮双人券',
      startingTokens: 3,
      shopName: '星光街角 · 约会礼物与生活美学馆',
      shopItems: [
        shopItem('urb-coffee-latte', '桂花燕麦手冲双杯装', 'consumable', 'common', 68, '深夜赶稿或晨起碰面时的贴心投喂，恢复 25 点都市精力并微增同伴好感'),
        shopItem('urb-vinyl-jazz', '绝版黑胶唱片《雨夜江湾》', 'consumable', 'rare', 260, '在合租屋客厅留声机播放，恢复 35 点追梦灵感并开启微醺夜聊氛围'),
        shopItem('urb-firework-spark', '天台冷焰火仙女棒礼盒', 'consumable', 'rare', 198, '夏夜露台专属浪漫道具，瞬间拉满心动共鸣力并铭刻一条美好回忆'),
        shopItem('urb-camera-film', '复古银盐胶片旁轴相机', 'equipment', 'rare', 480, '定格她不经意回眸的温柔瞬间，穿搭审美与约会互动检定 +2', {
          equipSlot: 'accessory',
          rollBonus: 2,
          targetSkills: ['date-atmosphere', 'creative-spark'],
        }),
        shopItem('urb-suit-casual', '剪裁考究的松弛感风衣套装', 'equipment', 'rare', 520, '商务提案与晚间约会无缝切换，职场交锋与魅力气场检定 +2', {
          equipSlot: 'armor',
          rollBonus: 2,
          targetSkills: ['pitch-breakthrough', 'banter-defuse'],
        }),
        shopItem('urb-pot-enamel', '琥珀色铸铁炖锅与香料组', 'equipment', 'epic', 680, '炖出温暖整栋老洋房的番茄牛腩，深夜料理与合租屋团建检定 +3', {
          equipSlot: 'weapon',
          rollBonus: 3,
          targetSkills: ['midnight-bistro'],
        }),
        shopItem('urb-book-emotion', '《非暴力倾听与亲密关系微表情》', 'skillbook', 'rare', 320, '读懂口是心非背后的真实期待，阅读后立得 +1 技能点', {
          targetSkills: ['micro-empathy'],
        }),
        shopItem('urb-book-studio', '《独立创意人破圈提案手记》', 'skillbook', 'rare', 340, '兼顾艺术理想与商业落地的实战秘籍，使用后 +1 技能点', {
          targetSkills: ['pitch-breakthrough'],
        }),
        shopItem('urb-pack-giftbox', '丝带盲盒·城市浪漫奇遇匣', 'mystery_pack', 'epic', 390, '拆开丝带随机获得隐藏约会地点门票卡、心动时机能力卡或惊喜纪念礼物'),
        shopItem('urb-trip-seaside', '周末临海民宿私奔度假套票', 'consumable', 'legendary', 980, '邀约出差暂离的室友回归或开启专属海边双人/四人假日篇章'),
      ],
    },
    skillTreePreset: [
      skillCat('heart-resonance', '心动拉扯与共情', '💕', [
        ['micro-empathy', '情绪微光捕捉', 'empathy', '一眼看穿强颜欢笑与嘴硬逞强，递上最妥帖的台阶与偏爱', 'Lv.3 单独安慰或夜谈时好感信赖双倍提升', 'Lv.5 解锁读懂隐藏心事暗线的直觉提示'],
        ['date-atmosphere', '约会浪漫造景', 'aesthetics', '从江轮晚风、旧书店躲雨到露台电影，把寻常傍晚变成心动名场面', 'Lv.3 约会与送礼检定获得优势', 'Lv.5 成功触发心动时刻将直接推进一层感情阶段'],
        ['banter-defuse', '微妙修罗场破冰', 'wit', '在三位室友眼神交锋的餐桌上自然接话端水，化尴尬为欢笑高光', 'Lv.3 群像同场互动检定+2且不掉任何一方好感', 'Lv.5 幽默控场让全屋默契与团队凝聚力同步飙升'],
      ]),
      skillCat('home-warmth', '合租屋烟火生活', '🍳', [
        ['midnight-bistro', '深夜治愈食堂', 'culinary', '一碗溏心蛋葱油面或热红酒，精准抚平都市夜归人的所有委屈', 'Lv.3 下厨投喂同时回满全队精力与15点灵感', 'Lv.5 你的餐桌成为她们无论飞得多高都想早归的理由'],
        ['aesthetic-style', '穿搭造型改造', 'aesthetics', '为上台演出、商谈或约会的同伴搭配最惊艳的妆造细节', 'Lv.3 协助同伴出席重要场合时其援护加值+1', 'Lv.5 亲手挑选的配饰将成为她贴身佩戴的定情徽记'],
        ['home-curate', '露台花园布置', 'culinary', '装点串灯、懒人沙发与绿植投影幕，升级星光合租屋温馨等级', 'Lv.3 居家休整事件必定触发高质量羁绊小剧场', 'Lv.5 合租屋化作全城创意青年羡慕的梦想乌托邦'],
      ]),
      skillCat('dream-career', '都市追梦与职场破局', '🚀', [
        ['pitch-breakthrough', '高光提案路演', 'career', '在大牌甲方与苛刻评委面前用实力与感染力拿下关键项目', 'Lv.3 职场交涉与竞标检定+2且生活金收益+30%', 'Lv.5 一战成名打响独立工作室招牌'],
        ['creative-spark', '跨界灵感共创', 'career', '融合音乐、插画、法务与策划，将室友们的才华串联成王炸企划', 'Lv.3 联合创作检定获得优势', 'Lv.5 共创作品直通年度城市艺术盛典最高奖'],
        ['crisis-pr', '舆论危机护航', 'wit', '面对抄袭抹黑、职场刁难与恶评风波时冷静取证漂亮反击', 'Lv.3 替同伴挡下职场明枪暗箭时信赖度暴涨', 'Lv.5 反败为胜将危机转化为口碑破圈契机'],
      ]),
      skillCat('city-wander', '江城夜色与人脉', '🌃', [
        ['city-secret', '宝藏街巷探店', 'aesthetics', '熟知江城独立livehouse、江边秘境天台与凌晨两点还亮灯的爵士吧', 'Lv.3 外出散心额外恢复25点追梦灵感', 'Lv.5 随时能找到独一无二的私密谈心角落'],
        ['social-network', '都市贵人结交', 'wit', '在酒会展映上与制作人、出版商建立真诚合作桥梁', 'Lv.3 生活美学馆消费享八五折', 'Lv.5 关键时刻可摇来业内前辈助阵破局'],
        ['umbrella-tilt', '雨夜伞下绅士度', 'empathy', '润物细无声的细节体贴——倾斜的伞沿、温热的口袋暖宝宝与记得忌口', 'Lv.3 日常细节互动自动累积「她记住的瞬间」', 'Lv.5 细节偏爱将悄然融化最防备的高岭之花'],
      ]),
    ],
    cardsPreset: {
      identity: [
        cardDef('urb-id-director', 'identity', '辞职创业的独立叙事策划人', 'rare', '拒绝大厂流水线套路，立志在江城做出真正打动人心的独立企划', {
          passiveTrait: '跨界灵感共创与提案检定+2',
          bonusSkill: 'creative-spark',
          bonusCurrency: 300,
        }),
        cardDef('urb-id-chef', 'identity', '懂摄影的宝藏生活家室友', 'rare', '既能端出米其林水准的深夜意面，又总能抓拍到室友最动人的笑颜', {
          passiveTrait: '深夜料理与约会造景检定+2',
          bonusSkill: 'midnight-bistro',
        }),
        cardDef('urb-id-mediator', 'identity', '高情商温柔控场王', 'epic', '温和却极有主见，在任何僵局与微妙气氛中都能给出让人安心的答案', {
          passiveTrait: '情绪共鸣与修罗场破冰检定获得优势提示',
          bonusSkill: 'micro-empathy',
          bonusCurrency: 200,
        }),
      ],
      ability: [
        cardDef('urb-ab-eye', 'ability', '恰逢其时的眼神交汇', 'rare', '空气忽然安静半秒的心跳加速，本次情感或互动检定获得【优势】', {
          advantage: true,
        }),
        cardDef('urb-ab-inspiration', 'ability', '彻夜共创的灵感迸发', 'epic', '才华与默契完美咬合，本次事业或演出检定总值 +4', {
          rollBonus: 4,
        }),
        cardDef('urb-ab-coffee', 'ability', '递上记得她口味的热饮', 'common', '三分糖去冰加桂花的专属偏爱，使本次交涉或安慰 DC -3', {
          dcShift: -3,
        }),
      ],
      item: [
        cardDef('urb-it-key', 'item', '星光露台玻璃花房的备用铜钥匙', 'rare', '只有合租屋四个人知道的顶层秘密基地，雨夜赏雾看江景的绝佳去处'),
        cardDef('urb-it-polaroid', 'item', '贴在冰箱门上的四人合租拍立得', 'rare', '搬家第一晚举着汽水碰杯的合照，背面每个人偷偷写了一句今年的心愿'),
        cardDef('urb-it-ticket', 'item', '江湾音乐节VIP后台通行证×2', 'epic', '只有两张票——邀请哪一位室友同去，或许会掀起微妙的涟漪'),
      ],
    },
    directorOverrides: {
      revealStyle: 'detail-microscope',
      pacingSpeed: 2,
      difficultyTier: 'relaxed',
      chaosLevel: 35,
      partyEcology: 'pure-coop',
      resurrectionLaw: 'story-armor',
      fogOfWar: { maskHiddenSecrets: true, maskExactAffinity: true },
      romanceAndParty: {
        romanceMode: 'free-organic',
        romanceWeight: 85,
        jealousyTension: 55,
        partyAutonomy: 85,
        campEventFreq: 1,
      },
      worldLore: {
        genre: '现代都市追梦与高互动恋爱群像（1主角 + 3性格鲜明女主同屋合租）',
        powerTier: '真实细腻的现代都市职场、独立艺术圈与烟火日常生活',
        coreRules: '纯粹合作探求（pure-coop）+ 免死保护（story-armor）：三位女主室友零恶意背叛，各自拥有独立的事业困境、性格反差与未公开的情感秘密；感情线自由生长不强行锁死，细腻呈现眼神拉扯、吃醋小剧场与互相成就的成长感。',
        factionsText: '星光合租屋四人组、江城青年文化艺术节组委会、试图恶意收购独立企划的商业传媒巨头。',
        worldCrisisLevel: 15,
        customNotes: '高密度角色台词互动与日常细节（雨声、餐桌灯光、顺手撩发、微妙吃味），每个选项都切实影响三位女主的心动记忆与事业共创走向。',
      },
      boss: {
        enabled: true,
        name: '房东老洋房拆迁收购案 & 江城年度青年艺术盛典终审',
        title: '决定星光合租屋存续与四人梦想成败的双重终考',
        archetype: 'rival',
        phases: 2,
        currentPhase: 1,
        powerScale: 0.9,
        doomClock: { label: '老洋房租约买断与艺术盛典截稿倒计时', value: 1, max: 8, note: '八周内既要赢下盛典大奖保住老洋房文化空间，也要在盛夏烟花夜直面各自的心意' },
        foreshadowing: 'medium',
        allowWeaknessBreak: true,
        discoveredWeaknesses: [],
      },
    },
    blueprint: {
      corePremise: '梅雨初霁的夜晚，你与高冷毒舌律政佳人、元气独立唱作少女、温柔腹黑自由插画师共同租下了江畔百年老洋房顶层的「星光合租屋」。一纸突如其来的商业收购通知威胁着这处梦想栖息地，四人决定跨界联手打造一场惊艳全城的城市艺术企划——而在朝夕相处的烟火碰撞里，三段截然不同的心动旋律已悄然奏响。',
      centralConflict: '如何在现实职场压力与梦想初心之间杀出重围保住星光合租屋，并在三份真挚而微妙的心意之间做出不负韶华的回应。',
      routeBranches: [
        routeDef('route-project', '跨界共创·星光盛典线', '集结策划、音乐、插画与法务四人之长，打造现象级交互艺术展逆袭资本'),
        routeDef('route-hearth', '屋檐烟火·合租日常线', '在深夜厨房、周末逛展与露台微醺中逐一解开三位女主的隐秘心结'),
        routeDef('route-guardian', '并肩破局·职场护航线', '陪她们分别迎战恶评风波、律所暗箭与截稿危机，成为最可靠的港湾'),
        routeDef('route-confession', '江畔烟花·心动抉择线', '在暧昧拉扯与修罗场试探中明晰真心，于摩天轮或露台迎来终极告白'),
      ],
      endings: [
        endingDef('true', '真结局', '星光长明：买下整座夏天的梦想屋檐', '赢下年度盛典金奖保住老洋房，并解开全员心结', '老洋房正式挂牌为你们四人的独立创意空间，露台串灯彻夜不熄，事业与爱意都在江风里迎来了最璀璨的盛放。', 15),
        endingDef('heroic', '王道结局', '全城热恋企划：破圈绽放的四重奏', '共创艺术展大获成功，四人各自在行业崭露头角', '盛典谢幕礼花洒满舞台，你们在掌声中紧紧相拥，证明理想主义在现实都市里同样能赢一次漂亮的胜仗。', 20),
        endingDef('bittersweet', '代价结局', '散作满天星：搬离老洋房前的最后一餐', '老洋房虽被收回改建，但合租时光已成为彼此一生的铠甲', '搬家货车停在梧桐树下，冰箱上的拍立得被小心收进贴身皮夹，约定无论今后去往哪座城市每年夏天都要重聚。', 10),
        endingDef('twist', '颠覆结局', '微妙平衡：谁也不肯先搬走的无期合租约', '三人好感旗鼓相当，在欢快修罗场中签下十年续租契约', '告白夜最终演变成闹哄哄的露台火锅局，三双眼睛同时盯着你签下「十年内谁也不许退租」的霸王条款，甜蜜的烦恼才刚开始。', 20),
        endingDef('bond', '羁绊结局', '唯一乐章：江风摩天轮顶点的十指相扣', '与一位心仪女主达成心意相通并在烟花夜双向奔赴', '当摩天轮升至江城最高处，漫天烟火映亮她微红的眼眶与笑意，整座城市的霓虹都成了你们私语的背景音。', 30),
        endingDef('doom', '坏结局', '梅雨未歇：遗憾错过的空荡客厅', '企划流产且因长期冷落导致室友陆续退租离开', '空荡的客厅只剩留声机独自空转，直到钥匙交还桌上那一刻，才惊觉有些心动一旦错过便再难重逢。', 5),
      ],
    },
  },
  startingPlayer: {
    name: '顾星河',
    role: '独立文化叙事策划人 · 四号房新室友',
    school: '星光独立创意工作室',
    path: '跨界策划 / 深夜主厨',
    realm: '创业起步期',
    quote: '好故事不在PPT里，在凌晨一点还亮着灯的屋檐下。',
    note: '刚辞去大厂总监职位独立创业的青年策划人，厨艺精湛、善于倾听，今晚刚搬进星光合租屋。',
    skills: ['创意提案', '深夜治愈料理', '情绪共鸣'],
    abilities: [
      { id: 'ab-midnight-noodle', name: '一碗热汤面', desc: '用香气四溢的宵夜瞬间瓦解室友的加班疲惫与防备感' },
      { id: 'ab-gentle-step', name: '高情商接梗', desc: '在微妙气氛中自然递台阶，让在场每个人都感到被妥帖照顾' },
    ],
    items: ['复古银盐胶片相机', '刚采购的新鲜食材袋', '独立艺术节策划草稿本'],
    initialSkillLevels: { 'micro-empathy': 1, 'midnight-bistro': 1 },
  },
  startingParty: [
    allyDef({
      id: 'ally-1',
      name: '纪清越',
      publicRole: '一号房室友 · 律所高冷精英青年律师',
      school: '君合知识产权律所',
      path: '商业法务 · 外冷内软御姐',
      faction: 'ally',
      quote: '合租公约第三条：公共区域十一点后保持安静——不过如果你在煮番茄牛腩面，本条可以临时豁免。',
      note: '白天踩着高跟鞋在法庭上寸步不让的冰山美人，回到家卸下妆发穿真丝睡袍时却是个重度胃弱吃货与生活小迷糊。',
      skills: ['法务破局', '合同排雷', '严密逻辑'],
      items: ['烫金律师函钢笔', '藏在口袋里的胃药盒'],
      vitals: [
        vital('stamina', '都市精力', 88, 100, '', true),
        vital('heartbeat', '心动共鸣力', 75, 100, ''),
        vital('inspiration', '追梦灵感', 80, 100, ''),
      ],
      affinity: 30,
      trust: 38,
      stage: '初识',
      attitudeHint: '态度：表面公事公办立规矩，目光却频频飘向你的料理台',
      assistBonus: 2,
      memories: ['搬家进门时你一眼看出她加班没吃晚饭，顺手递了一杯温水'],
      secrets: [
        {
          category: 'motive',
          hint: '她书房桌上压着一份关于这栋老洋房产权收购方的尽调卷宗，页角被捏得发皱。',
          truth: '此次想强行买断拆迁老洋房的商业巨头正是她所在律所的大客户，她正冒着被合伙人穿小鞋的风险暗中替合租屋寻找历史建筑保护法的破局漏洞。',
        },
        {
          category: 'romance',
          hint: '嘴上嫌弃恋爱耽误办案效率，书架最里层却藏着两本翻旧了的纯爱电影分镜集。',
          truth: '她在感情上极度慢热缺乏安全感，最招架不住有人默默记住她的胃病忌口并在雨夜等她回家。',
        },
      ],
    }),
    allyDef({
      id: 'ally-2',
      name: '夏柠歌',
      publicRole: '二号房室友 · 独立乐队元气主唱兼词曲唱作人',
      school: '「白日彗星」独立乐队',
      path: '吉他唱作 · 直球小太阳',
      faction: 'ally',
      quote: '新室友！快来听听我刚在露台写的副歌——要是觉得好听，今晚宵夜我的荷包蛋要双份！',
      note: '抱一把贴满贴纸木吉他的明媚短发少女，喜怒哀乐全写在亮晶晶的眼睛里，直球又充满生命力。',
      skills: ['现场感染力', '即兴词曲', '街头号召'],
      items: ['木吉他「彗星号」', '写满碎句的五线谱本'],
      vitals: [
        vital('stamina', '都市精力', 96, 100, '', true),
        vital('heartbeat', '心动共鸣力', 86, 100, ''),
        vital('inspiration', '追梦灵感', 88, 100, ''),
      ],
      affinity: 38,
      trust: 44,
      stage: '在意',
      attitudeHint: '态度：热情直球毫无距离感，很喜欢拉你当她新歌的第一个听众',
      assistBonus: 2,
      memories: ['在楼道帮你一起抬行李箱时聊起同一张冷门摇滚专辑瞬间击掌认亲'],
      secrets: [
        {
          category: 'past',
          hint: '每当手机弹出某家大型娱乐经纪公司的未接来电，她灿烂的笑容都会僵硬一秒迅速按掉。',
          truth: '前乐队制作人盗用了她的成名曲DEMO还想逼她签买断霸王约，她孤身退队净身出户，急需在年度艺术盛典用一首全新原创夺回属于自己的声音。',
        },
      ],
    }),
    allyDef({
      id: 'ally-3',
      name: '许知意',
      publicRole: '三号房室友 · 自由绘本插画师兼咖啡拉花师',
      school: '知意视觉画室（大学同届校友）',
      path: '光影插画 · 温柔小狐狸',
      faction: 'ally',
      quote: '好巧呀顾学长，兜兜转转又住进同一屋檐下了呢……这次可别再像大学社团散伙饭那样不声不响溜走哦。',
      note: '挽着松散低发髻、说话总是笑意盈盈的温柔系大美人，看似随和佛系，实则最擅长不着痕迹地制造独处机会。',
      skills: ['视觉插画', '空间策展', '茶咖特调'],
      items: ['数位手绘板', '珍藏的大学摄影社旧徽章'],
      vitals: [
        vital('stamina', '都市精力', 90, 100, '', true),
        vital('heartbeat', '心动共鸣力', 85, 100, ''),
        vital('inspiration', '追梦灵感', 90, 100, ''),
      ],
      affinity: 42,
      trust: 48,
      stage: '暧昧拉扯',
      attitudeHint: '态度：温柔似水却句句带钩子，似乎早就期待你的入住',
      assistBonus: 2,
      memories: ['其实正是她看到你的寻租朋友圈后，悄悄把四号空房链接推给了你'],
      secrets: [
        {
          category: 'romance',
          hint: '她的速写本加密图层里，有许多张某个人在大学图书馆窗边侧脸的旧铅笔画。',
          truth: '大学时她就曾暗恋过同在创意社团的你却未及开口，此次合租招新根本不是巧合，而是她蓄谋已久的重逢开局。',
        },
      ],
    }),
  ],
  startingClues: [
    {
      id: 'clue-01',
      title: '压在玄关鞋柜上的《老洋房产权收购告知函》',
      detail: '星耀商业地产拟于两个月后整体收回拆改本栋江畔历史洋房，除非现租户能获评「江城年度城市文化共创地标」豁免名额。',
      status: '合租屋危机',
      foundAt: '合租屋公共客厅',
    },
    {
      id: 'clue-02',
      title: '冰箱门上的《星光屋值日与深夜投喂公约》',
      detail: '纪清越手书打印的严谨条文旁，被夏柠歌画满了可爱的涂鸦笑脸，许知意则在角落贴了一张暖黄色的欢迎便签。',
      status: '室友点滴',
      foundAt: '开放式厨房',
    },
  ],
  openingScene: {
    id: 'urb-act1-opening',
    act: '第一幕 · 梅雨迎新夜',
    title: '跳闸的雨夜客厅与三束烛光',
    state: '进行中',
    summary: '搬家入住第一晚突逢江城夏夜阵雨，整栋老洋房电路啪地跳闸陷入微暗；暖黄香薰烛光亮起时，三位性格迥异的女室友围坐在飘着料理香气的吧台边，而那封决定合租屋去留的告知函正摊在茶几中央。',
    goal: '在温馨又微妙的迎新烛光夜破冰定调，安抚室友情绪并敲定保卫星光合租屋的共创第一步。',
    context: [
      '【GM 场面】窗外江城夏夜骤雨敲打着老洋房彩绘玻璃窗，「啪嗒」一声轻响，客厅吊灯因老街区雨夜负荷跳闸暗了下去。黑暗只持续了三秒，三点摇曳的暖橘色香薰烛光便依次在开放式吧台边亮起，映出锅里正咕嘟冒着热气的番茄浓汤与三张风格截然不同的动人面庞。雨水顺着露台紫藤花架滑落，茶几上那封印着地产公司红章的《老洋房收回拆改告知函》在烛影里格外醒目。',
      '【纪清越 · 刚从律所冒雨赶回，指尖微凉地拢了拢微湿的西装外套，目光落在告知函上轻抿红唇】「总算赶在你迎新饭开锅前到家了。先说正事——星耀地产那帮人想两个月后推平这里改网红商场，按常规租约硬扛胜算不到两成；但既然新室友是专业策划人，我倒是找到一条文化地标豁免条款，就看你敢不敢接招。」',
      '【夏柠歌 · 盘腿坐在地毯上抱紧木吉他，眼睛在烛光下亮得惊人，抢着举起果汁杯】「接！当然接！我才不要刚住满半年就搬家呢！顾星河，只要你当总策划，主题曲和路演现场我包圆——不过现在我的肚子已经抗议了，你锅里煮的到底是什么，香得我刚才和弦都按错啦！」',
      '【许知意 · 笑着往纪清越肩上披了一条干毛巾，又自然而然地站到你身侧帮忙递来汤碗，眼波流转压低声音】「某位顾大策划大学时最拿手的就是绝境翻盘，对吧？来，总厨大人先决定第一碗热汤递给谁暖手——可要端平哦。」',
    ].join('\n\n'),
    partyBeats: [
      {
        actorId: 'ally-1',
        name: '纪清越',
        mood: '矜持微倦',
        action: '故作镇定地翻看法律条款，左手却不自觉地轻轻按了按隐隐发空的胃部',
        line: '「看我做什么，我晚饭……在律所喝过黑咖啡了，尝半小碗也不是不行。」',
        relationHint: '空腹喝咖啡硬撑加班，嘴硬等着你递台阶照顾',
      },
      {
        actorId: 'ally-2',
        name: '夏柠歌',
        mood: '元气雀跃',
        action: '拨出一个清脆欢快的吉他和弦，捧着空碗眼巴巴凑到吧台最前排',
        line: '「第一口给主唱大人试毒！吃完我就去露台给你弹迎新专属曲！」',
        relationHint: '直球索要偏爱，干劲十足想拉你一起搞大事',
      },
      {
        actorId: 'ally-3',
        name: '许知意',
        mood: '温柔促狭',
        action: '托着腮帮在烛光下含笑看你如何在三位室友间分汤控场，指尖轻点速写本',
        line: '「别紧张呀学长，我今晚刚画了星光屋的海报草图，吃完宵夜要不要单独去露台花房帮你参谋企划？」',
        relationHint: '看似体贴解围，实则悄悄发出了餐后独处邀约',
      },
    ],
    choices: [
      '发挥高情商端水与深夜厨艺：先给胃弱的纪清越盛去浮油暖胃汤、给柠歌加双份溏心蛋、再留一盏桂花特调给知意，一举收服全屋（深夜料理/微妙修罗场破冰检定）',
      '趁烛光热血立项：接过纪清越的豁免条款，当场拍板组建「星光四重奏共创企划」冲击年度城市艺术盛典（职场破局/跨界灵感共创检定）',
      '先拿手电筒去玄关电箱抢修老洋房跳闸线路，顺势邀请主动跟来帮忙照明的那位室友展开一段微暗楼道里的近距离私语（情绪共鸣检定）',
      '用胶片相机在烛光下为四人拍下第一张迎新合照贴上冰箱，随后应许知意或夏柠歌之约登上雨后星光露台畅聊新作品',
    ],
    choiceContexts: [
      '教科书级群像高好感开局，精准戳中纪清越胃弱细节、满足夏柠歌直球期待、回应许知意默契，全员心动升温。',
      '事业与燃向主线强力推进，迅速凝聚四人专长确立破局路线，大幅增长追梦灵感与团队信赖。',
      '制造雨夜停电独处心跳小剧场，可根据互动深入挖掘某一位女主的隐藏心事。',
      '仪式感与浪漫氛围拉满的慢热开局，率先解锁顶层秘密玻璃花房场景与专属回忆拍立得。',
    ],
    selectionMode: 'single',
  },
};

/* -------------------------------------------------------------------------- */
/* 内置标准剧本 07 ~ 13（科幻、悬疑、玄幻、星际、西幻、武侠）                    */
/* -------------------------------------------------------------------------- */

const PRESET_07_CYBERPUNK_EDGE = {
  id: 'cyberpunk-edge',
  index: 7,
  genreTag: '赛博朋克',
  genreCategory: 'cyberpunk',
  icon: '⚡',
  accentColor: '#00f0ff',
  badge: '义体黑客 · 巨企暗战',
  title: '【赛博朋克】霓虹义体街：夜城边缘人',
  subtitle: '义体黑客与巨企暗战 · 算力RAM/人性值面板 · 黑市义体诊所',
  episode: '第一委托 · 酸雨夜的灵魂芯片箱',
  edition: '霓虹边缘跑者规则 v2.0',
  tagline: '高塔顶端巨企垄断永生，霓虹雨巷里边缘人拿命换欧金——只要意识备份还在黑市诊所，就没有人能让你真正闭嘴。',
  worldFramework: {
    worldId: 'cyberpunk-edge',
    worldTitle: '霓虹义体街：夜城边缘人',
    genreTag: '赛博朋克',
    attributesSchema: [
      attr('reflex_syn', '突触反应', 13, '决定斯安威斯坦时停闪避、智能枪械锁头与飞车追逐'),
      attr('net_deck', '黑客矩阵', 14, '决定ICE防火墙破冰、敌方义体过热瘫痪与深网潜航'),
      attr('chrome_load', '义体载荷', 12, '决定军用级螳螂刀、皮下护甲与高负荷改造的肉体兼容度'),
      attr('street_cool', '街头声望', 12, '决定夜总会中间人议价、帮派威慑与霓虹暗巷情报网'),
      attr('tech_rig', '义体技工', 11, '决定无人机改装、EMP雷管拆解与黑市诊所手术调校'),
    ],
    vitalsSchema: [
      vital('hp', '躯体与义体耐久', 100, 100, '损毁归零可在黑市诊所消耗欧金激活意识备份重铸新躯体', true),
      vital('ram', '神经算力RAM', 80, 80, '编译快速破解魔偶、接管安保炮塔与阻断追踪的核心算力'),
      vital('humanity', '赛博人性值', 85, 100, '过度超频军用义体将侵蚀人性，过低将濒临赛博精神病边缘'),
    ],
    economyPreset: {
      currencyName: '欧金信用点',
      currencySymbol: '€$',
      startingBalance: 1500,
      tokenName: '加密军企密钥卡',
      startingTokens: 2,
      shopName: '下城九号巷 · 老维克黑市义体诊所',
      shopItems: [
        shopItem('cyb-inhaler-max', '军用级创伤气雾剂', 'consumable', 'common', 220, '纳米凝血喷雾，瞬间恢复 40 点躯体耐久'),
        shopItem('cyb-ice-coolant', '液氮脑机散热贴', 'consumable', 'common', 200, '清空神经回路余热，恢复 35 点算力RAM'),
        shopItem('cyb-blocker-immuno', '高纯度免疫抑制剂', 'consumable', 'rare', 420, '压制义体排异幻觉，恢复 25 点赛博人性值'),
        shopItem('cyb-blade-thermal', '赤热单分子折叠腕刃', 'equipment', 'rare', 680, '藏于小臂义体内的切铁利刃，近战突袭与处决检定 +2', {
          equipSlot: 'weapon',
          rollBonus: 2,
          targetSkills: ['chrome-overclock', 'mono-combat'],
        }),
        shopItem('cyb-deck-raven', '渡鸦四型军用接入仓', 'equipment', 'epic', 980, '内置双线程破冰协处理器，ICE破冰与电子劫持检定 +3', {
          equipSlot: 'accessory',
          rollBonus: 3,
          targetSkills: ['ice-breaker', 'daemon-upload'],
        }),
        shopItem('cyb-cloak-optic', '光学迷彩合成皮夹克', 'equipment', 'rare', 620, '折射监控探头与激光瞄准，光学潜行与街头脱身检定 +2', {
          equipSlot: 'armor',
          rollBonus: 2,
          targetSkills: ['optic-stealth'],
        }),
        shopItem('cyb-book-net', '《旧网遗留黑墙破冰芯片》', 'skillbook', 'rare', 520, '插槽直读传奇黑客记忆残片，立得 +1 技能点', {
          targetSkills: ['ice-breaker'],
        }),
        shopItem('cyb-book-sandy', '《神经反射超频调校固件》', 'skillbook', 'rare', 520, '解锁突触延迟极限压缩，使用后 +1 技能点', {
          targetSkills: ['chrome-overclock'],
        }),
        shopItem('cyb-pack-shard', '扣押的荒坂加密芯片匣', 'mystery_pack', 'epic', 750, '暴力破解芯片盲盒，随机抽出原型义体卡、魔偶战术卡或中间人黑金'),
        shopItem('cyb-backup-clone', '诊所人格备份义体唤醒仓', 'consumable', 'legendary', 1800, '将任务中损毁阵亡队友的记忆晶片载入全新仿生义体重返街头'),
      ],
    },
    skillTreePreset: [
      skillCat('netrunning', '深网破冰与魔偶', '💻', [
        ['ice-breaker', 'ICE防火墙破冰', 'net_deck', '秒速撕开巨企安保局域网、门禁与加密保险箱', 'Lv.3 电子入侵检定获得优势', 'Lv.5 可无声反向追踪并烧毁敌方黑客脑机'],
        ['daemon-upload', '义体短路魔偶', 'net_deck', '隔空令敌人视觉重启、武器炸膛或机械义肢锁死', 'Lv.3 魔偶上传RAM消耗降低30%', 'Lv.5 单次群发瘫痪整支重装安保小队'],
        ['ghost-trace', '幽灵伪装抹痕', 'net_deck', '篡改全街区监控录像与生物特征识别库', 'Lv.3 潜入行动绝不触发巨企通缉星级上升', 'Lv.5 伪造高管最高通行证大摇大摆进出浮空塔'],
      ]),
      skillCat('chrome-edge', '军用义体与街战', '🦾', [
        ['chrome-overclock', '义体时停超频', 'reflex_syn', '榨干脊柱加速器进入数秒极速领域完成反杀', 'Lv.3 超频期间攻击与闪避检定+2', 'Lv.5 先手一击必杀未开启护盾的精英目标'],
        ['mono-combat', '智能枪刃协同', 'chrome_load', '结合弹道自动制导手枪与单分子刃的立体街战', 'Lv.3 掩体后盲射依然保持全额命中修正', 'Lv.5 近远无缝切换触发双段连击破甲'],
        ['empathy-anchor', '人性神经阻尼', 'chrome_load', '在重度改造下守护真实记忆情感，免疫赛博狂暴', 'Lv.3 人性值损耗永久减半', 'Lv.5 满载传奇义体仍保持绝对冷静与高共情'],
      ]),
      skillCat('night-street', '霓虹暗巷与黑市', '🌃', [
        ['optic-stealth', '光学迷彩潜行', 'reflex_syn', '融于全息广告阴影与酸雨雾气中无声掠过岗哨', 'Lv.3 夜雨与室内暗处潜行检定+2', 'Lv.5 可贴身拔走敌方队长后颈的数据芯片'],
        ['fixer-haggle', '黑市中间人议价', 'street_cool', '洞悉委托背后的买凶黑幕，逼中间人吐出双倍尾款', 'Lv.3 委托报酬欧金+35%且诊所改装享八五折', 'Lv.5 解锁传奇中间人私密军火渠道'],
        ['drone-rig', '蜘蛛无人机改装', 'tech_rig', '操控微型机械蜘蛛钻入通风管侦查或挂载EMP引爆', 'Lv.3 开战前自动标出全部暗哨与陷阱', 'Lv.5 机械蜘蛛可远程接驳物理离线服务器'],
      ]),
      skillCat('crew-runner', '边缘小队生死契', '🍸', [
        ['trauma-hack', '创伤小组频段劫持', 'tech_rig', '在交火现场紧急电击起搏并屏蔽敌方增援信标', 'Lv.3 战地抢救同时恢复躯体耐久与人性稳定', 'Lv.5 抢在躯体彻底报废前即时备份同伴意识晶片'],
        ['afterlife-toast', '来生酒吧传奇声望', 'street_cool', '以干净利落的战绩赢得整条义体街帮派敬畏', 'Lv.3 街头威慑与情报打探检定获得优势', 'Lv.5 可摇来飞车帮或流浪者车队火力接应撤离'],
        ['vehicle-drift', '浮空车极限追逃', 'reflex_syn', '驾驶改装电磁跑车在立体高架车流中甩开浮空炮艇', 'Lv.3 载具追逐与撞击突围检定+3', 'Lv.5 空中劫持巨企装甲押运浮空车'],
      ]),
    ],
    cardsPreset: {
      identity: [
        cardDef('cyb-id-netrunner', 'identity', '黑墙幸存深网潜行者', 'epic', '后颈留着旧网烧灼疤痕的天才黑客，巨企防火墙眼中的幽灵', {
          passiveTrait: 'ICE破冰与电子侦查检定+2',
          bonusSkill: 'ice-breaker',
          bonusCurrency: 300,
        }),
        cardDef('cyb-id-solo', 'identity', '退役公司反恐特勤佣兵', 'rare', '装有定制军用脊柱义体，深谙巨企安保换防的一切死角', {
          passiveTrait: '正面交火与突袭检定+2',
          bonusSkill: 'chrome-overclock',
        }),
        cardDef('cyb-id-techie', 'identity', '霓虹街地下义体鬼才', 'rare', '一把烙铁就能把报废家用机器人改成军用破甲杀器', {
          passiveTrait: '机械改装与黑市交易检定+2',
          bonusSkill: 'drone-rig',
          bonusCurrency: 200,
        }),
      ],
      ability: [
        cardDef('cyb-ab-sandy', 'ability', '斯安威斯坦极速开启', 'epic', '雨滴在视野中悬停静止，本次检定获得【优势】并+1', {
          advantage: true,
          rollBonus: 1,
        }),
        cardDef('cyb-ab-daemon', 'ability', '上传群体致盲魔偶', 'rare', '敌方义眼雪花乱码，本次检定总值 +4', {
          rollBonus: 4,
        }),
        cardDef('cyb-ab-backdoor', 'ability', '激活内鬼预留后门', 'common', '安保协议自动降级，使本次潜入或破译 DC -3', {
          dcShift: -3,
        }),
      ],
      item: [
        cardDef('cyb-it-relic', 'item', '低温休眠的「灵魂回响」原型芯片', 'legendary', '委托人点名要抢的低温手提箱核心，里面似乎封存着某位巨企创始人的反叛AI人格'),
        cardDef('cyb-it-drink', 'item', '来生酒吧特调「银翼余烬」酒牌', 'rare', '亮出此牌可在下城区任意黑帮地盘获得一次中立休整庇护'),
        cardDef('cyb-it-spine', 'item', '未解除限速锁的狂暴军用协处理器', 'cursed', '插入后本幕算力检定+4，但消耗15点人性值'),
      ],
    },
    directorOverrides: {
      revealStyle: 'open-sandbox',
      pacingSpeed: 4,
      difficultyTier: 'hardcore',
      chaosLevel: 55,
      partyEcology: 'pure-coop',
      resurrectionLaw: 'hub-exchange-revive',
      fogOfWar: { maskHiddenSecrets: true, maskExactAffinity: true },
      romanceAndParty: {
        romanceMode: 'free-organic',
        romanceWeight: 50,
        jealousyTension: 30,
        partyAutonomy: 80,
        campEventFreq: 2,
      },
      worldLore: {
        genre: '高浓度赛博朋克 · 霓虹夜城边缘人小队与巨企黑幕',
        powerTier: '军用超频义体 + 深网快速破解魔偶 vs 巨企重装镇暴机动队',
        coreRules: '高科技低生活，每一次委托都伴随中间人算计与巨企反扑；小队成员在黑市义体诊所签有人格备份协议，若躯体在任务中战死，可在诊所间歇消耗高额欧金载入新义体复活。',
        factionsText: '边缘人「棱镜」行动组、天穹生物科技巨企安保部、夜城地下情报女王的「丝绒酒吧」、城外荒原流浪者车队。',
        worldCrisisLevel: 70,
        customNotes: '酸雨霓虹视觉感拉满，兼顾潜行黑客智取与义体火力狂飙两种爽快解法。',
      },
      boss: {
        enabled: true,
        name: '零式镇暴执行官·「铁幕」亚当斯',
        title: '天穹巨企全身义体化猎杀机器',
        archetype: 'mastermind',
        phases: 3,
        currentPhase: 1,
        powerScale: 1.35,
        doomClock: { label: '天穹轨道卫星锁定与重装镇暴队合围', value: 1, max: 7, note: '满格时浮空重装炮艇将封锁整个第九街区空域' },
        foreshadowing: 'high',
        allowWeaknessBreak: true,
        discoveredWeaknesses: [],
      },
    },
    blueprint: {
      corePremise: '一场本该一手交钱一手交货的酒店顶层芯片窃取委托突生变故——雇主当场死于脑机烧毁，你们手里提着全城巨企悬赏千万的低温灵魂芯片箱，必须在镇暴队封锁夜城前杀出血路，查明箱中之物究竟是救世火种还是毁灭诱饵。',
      centralConflict: '将芯片高价卖给竞标黑市换取财富自由全身而退，还是联手箱中觉醒AI掀翻天穹巨企的意识奴役计划。',
      routeBranches: [
        routeDef('route-ghost', '深网幽灵·黑客暗战线', '全程不响一枪，潜入深网数据堡垒揪出烧毁雇主的幕后内鬼'),
        routeDef('route-legend', '霓虹烈火·街头传奇线', '武装到牙齿正面硬刚巨企车队，把名字刻在来生酒吧最高传奇榜上'),
        routeDef('route-nomad', '荒原破晓·流浪突围线', '联络城外流浪者装甲车队炸开城墙关卡，带着芯片奔向自由荒原'),
        routeDef('route-cyberlove', '月球车票·霓虹羁绊线', '在冰冷钢铁都市守住彼此人性温度，攒够船票与挚爱共赴轨道月球城'),
      ],
      endings: [
        endingDef('true', '真结局', '砸碎黑墙：点亮夜城自由黎明的广播', '破译灵魂芯片真身并瘫痪天穹巨企轨道意识中枢', '巨企摩天塔的全息巨幕在同一秒炸成漫天数据烟花，你们活着走出硝烟，改写了整座夜城的底层规则。', 15),
        endingDef('heroic', '王道结局', '来生头牌：全身而退的千万欧金大单', '击退铁幕追兵并漂亮完成反杀交易', '酒吧调酒师以你们小队的名字命名了新一季招牌烈酒，再没有一家公司敢轻易招惹你们的街区。', 25),
        endingDef('bittersweet', '代价结局', '义体余温：留在服务器里的微笑回声', '主线大胜但有人为阻断黑墙追杀化作了深网数字幽灵', '每当夜城下起酸雨，你车载电台的杂音里总会准时响起那首只有你们两个人知道的老歌。', 15),
        endingDef('twist', '颠覆结局', '浮空塔新贵：接管第九区的影子董事', '用芯片黑料要挟天穹董事会换取合法豁免与巨额股权', '昔日被追杀的街头边缘人穿上了定制西装，俯瞰脚下霓虹车流，成了执棋的新玩家。', 10),
        endingDef('bond', '羁绊结局', '静海月光：双人单程月球船票', '与核心同伴人性共鸣满值并带足退休资金登船离城', '穿梭机冲破黄色酸雨云层的一刻，低重力舱窗外蔚蓝地球与洁白月海同时映在你们相握的眼底。', 20),
        endingDef('doom', '坏结局', '赛博神智失守：霓虹雨巷的无名弹孔', '镇暴倒计时走满且备份诊所遭巨企端毁', '冰冷的雨水冲刷着破碎的义眼镜头，夜城明早的新闻甚至不会为边缘人的陨落停留三秒。', 15),
      ],
    },
  },
  startingPlayer: {
    name: 'V·凯恩',
    role: '边缘人小队「棱镜」主脑跑者',
    school: '夜城第九义体街',
    path: '神经黑客 / 突触快枪手',
    realm: '二阶军用脑机接入',
    quote: '在夜城，活人讲信用，死人只剩芯片估值。',
    note: '后颈嵌着经过老维克私改的双槽神经接口，左手提着刚从死亡雇主手边抢下的低温芯片箱。',
    skills: ['ICE快速破冰', '突触拔枪', '街头反追踪'],
    abilities: [
      { id: 'ab-ping-hack', name: '局域网脉冲扫描', desc: '一秒标出十米内全部摄像头、安保无人机与敌方义体型号' },
      { id: 'ab-smart-burst', name: '智能手枪三连发', desc: '微型制导弹头绕过半身掩体精准打击暴露目标' },
    ],
    items: ['智能制导手枪「夜莺」', '低温灵魂芯片手提箱', '黑市诊所VIP复活晶片'],
    initialSkillLevels: { 'ice-breaker': 1, 'chrome-overclock': 1 },
  },
  startingParty: [
    allyDef({
      id: 'ally-1',
      name: '零音（Rei）',
      publicRole: '银发光学迷彩刀客兼贴身保镖',
      school: '前天穹特勤叛逃体',
      path: '斯安威斯坦 · 高频太刀',
      faction: 'ally',
      quote: '电梯井有四名公司重装兵正在索降。把箱子扣在腰上，跟紧我的刀光。',
      note: '眼尾有着淡蓝发光义体纹路的冷峻少女，沉默寡言却会在每一发流弹袭来前横刀挡在你面前。',
      skills: ['时停拔刀斩', '光学隐身', '反特勤战术'],
      items: ['热能高频武士刀', '军用级反射强化脊椎'],
      vitals: [
        vital('hp', '躯体与义体耐久', 105, 105, '', true),
        vital('ram', '神经算力RAM', 60, 60, ''),
        vital('humanity', '赛博人性值', 76, 100, ''),
      ],
      affinity: 35,
      trust: 50,
      stage: '在意',
      attitudeHint: '态度：绝对忠诚的锋刃，唯独在你面前会卸下防备摘掉战术面罩',
      assistBonus: 2,
      memories: ['半年前她在雨巷义体过载昏迷时，是你花光积蓄背她去诊所换了散热芯'],
      secrets: [
        {
          category: 'identity',
          hint: '手提箱表面生物锁闪过绿光时，竟对她的虹膜产生了零点五秒的同源识别响应。',
          truth: '她是天穹巨企「零式完美义体计划」唯一逃脱的初代实验体，手提箱里的芯片存着的正是当年放走她的首席女科学家留下的解除控制母钥。',
        },
      ],
    }),
    allyDef({
      id: 'ally-2',
      name: '塔可（Taco）',
      publicRole: '嚼着泡泡糖的飞车党机械姬技师',
      school: '荒原游隼改装车队',
      path: '浮空车驾驶 · 无人机爆破',
      faction: 'ally',
      quote: '哈喽老大！我的改装电磁跑车就悬停在酒店六十层外墙广告牌底下，敢不敢直接跳窗？！',
      note: '装有一双亮橙色精密机械义手的热辣飞车手，耳机里永远放着震耳欲聋的合成器摇滚。',
      skills: ['浮空车特技', '蜘蛛无人机', 'EMP爆破'],
      items: ['机械蜘蛛「八脚怪」', '高爆EMP手雷×2'],
      vitals: [
        vital('hp', '躯体与义体耐久', 95, 95, '', true),
        vital('ram', '神经算力RAM', 75, 75, ''),
        vital('humanity', '赛博人性值', 88, 100, ''),
      ],
      affinity: 32,
      trust: 45,
      stage: '熟稔',
      attitudeHint: '态度：潇洒不羁的生死损友，随时在楼外接应全队',
      assistBonus: 1,
      memories: ['上次飙车甩掉三架公司警用浮空艇后和你碰拳大笑'],
      secrets: [
        {
          category: 'motive',
          hint: '她接这单活儿分文预付款没要，只要求事成后拷贝一份天穹物流航线表。',
          truth: '她的流浪者家族车队有一批族人被天穹私营监狱扣押在城外矿区，她急需航线表劫囚救人。',
        },
      ],
    }),
    allyDef({
      id: 'ally-3',
      name: '伊芙琳·唐',
      publicRole: '丝绒酒吧挂牌的神秘优雅女中间人',
      school: '夜城情报掮客圈',
      path: '高端交际 · 双面情报网',
      faction: 'neutral-recruitable',
      quote: '亲爱的，死掉的雇主付不了尾款，但我知道城里还有三位买家愿意为这只箱子开出天价。',
      note: '刚通过全息加密耳麦切入小队频道的旗袍义眼美人，消息灵通得可怕，却永远算得清每一分筹码。',
      skills: ['高层公关', '黑料讹诈', '安全屋调度'],
      items: ['加密全息折扇', '外交豁免伪造通行卡'],
      vitals: [
        vital('hp', '躯体与义体耐久', 80, 80, '', true),
        vital('ram', '神经算力RAM', 90, 90, ''),
        vital('humanity', '赛博人性值', 90, 100, ''),
      ],
      affinity: 18,
      trust: 24,
      stage: '初识',
      attitudeHint: '态度：迷人而精明的合作方（若展现出足够筹码可拉入核心阵营）',
      assistBonus: 1,
      memories: ['在雇主暴毙十秒内便掐点打通了你的加密通讯解围'],
      secrets: [
        {
          category: 'allegiance',
          hint: '她居然比酒店自己的安保系统还早十秒知道顶层套房断网。',
          truth: '她代表天穹巨企敌对派系暗中观察你们，若你能证明实力守住芯片，她愿提供安全屋并背刺老东家与你平分天下。',
        },
      ],
    }),
  ],
  startingClues: [
    {
      id: 'clue-01',
      title: '暴毙雇主视网膜残留的乱码警告',
      detail: '雇主脑机并非被酒店保安击毙，而是通过深网远程烧毁，死前最后一行视网膜缓存写着：『别去原定B2车库交接点，有内鬼！』',
      status: '紧急警报',
      foundAt: '翡翠酒店62层总统套房',
    },
  ],
  openingScene: {
    id: 'cyb-act1-opening',
    act: '第一幕 · 霓虹高空',
    title: '六十二层防弹玻璃外的探照灯',
    state: '进行中',
    summary: '翡翠酒店62层总统套房内焦糊味弥漫，套房装甲门外传来天穹特勤破门锤的倒数充能声，而窗外暴雨霓虹中，塔可的改装浮空跑车正悬停在巨型全息艺伎广告牌下方二十米处。',
    goal: '带着低温灵魂芯片箱突破天穹特勤的六十二层封锁，并决定撤往哪一处落脚点拆解芯片秘密。',
    context: [
      '【GM 场面】紫红色的巨型全息霓虹穿透暴雨，将翡翠酒店62层套房照得光怪陆离。地板上原定交接的西装雇主双眼冒着青烟已彻底断气，你手中的银灰低温芯片箱正发出「滴、滴」的零下四十度维持脉冲。走廊防爆门外，天穹巨企特勤小队的磁吸破门炸药已经贴上锁芯，刺目的红光激光束正隔着磨砂门缝扫视屋内！',
      '【零音 · 啪地合上战术半面罩，热能太刀在雨夜微暗中亮起橘红刃线】「门外四名特勤，配重型智能冲锋枪与一名黑客。V，给我五秒开斯安威斯坦或者你先黑掉那个敌方黑客，我们能从正面走廊杀去货运梯——或者信塔可的疯子车技。」',
      '【塔可 · 在全息通讯框里嚼破泡泡糖，操纵机械蜘蛛啪地吸附在落地窗外侧】「老大别走电梯井啦，B2车库早被装甲车堵死喽！我用机械蜘蛛给防弹玻璃贴了定向微爆索，倒数三秒破窗滑翔下来，本姑娘接住你们直接飙上跨海高架！」',
      '【伊芙琳·唐 · 全息投影倚在吧台边轻晃酒杯，嗓音慵懒却急促】「友情赠送一条价值十万欧金的忠告：箱子外壁嵌着天穹的被动定位信标，你们跳窗或进电梯前若不把它剥离黑掉，哪怕飞到平流层也会被重装炮艇咬死哦。」',
    ].join('\n\n'),
    partyBeats: [
      {
        actorId: 'ally-1',
        name: '零音（Rei）',
        mood: '杀意凝练',
        action: '脊柱义体亮起三格冰蓝充能灯，横刀护在你与落地窗之间随时准备格挡弹雨',
        line: '「你专心处理箱子定位器，破门的第一波子弹交给我切开。」',
        relationHint: '毫不犹豫用身体替你争取黑客破译时间',
      },
      {
        actorId: 'ally-2',
        name: '塔可（Taco）',
        mood: '狂飙亢奋',
        action: '拉高浮空跑车反重力引擎轰鸣，车顶弹开缓冲磁力抓钩网对准62层露台',
        line: '「倒数随时听你口令！顺便把微爆索连在套房酒柜上还能送追兵一场烟花秀！」',
        relationHint: '跃跃欲试要上演夜城最疯的高空跳车逃生',
      },
      {
        actorId: 'ally-3',
        name: '伊芙琳·唐',
        mood: '优雅审视',
        action: '通过加密信道发来一串下城区废弃地铁站安全屋的临时坐标',
        line: '「甩掉尾巴后若想听听买家的真实报价，来我的安全屋喝一杯，过时不候。」',
        relationHint: '抛出橄榄枝试探你是否有资格成为她的王牌合作者',
      },
    ],
    choices: [
      '极限高空跳车：一边接入脑机秒拆手提箱定位信标并嫁接到酒店无人机上误导追兵，一边拉着零音破窗跃入塔可的浮空跑车（黑客矩阵/突触反应检定）',
      '反客为主走廊歼灭战：上传群体义体短路魔偶瘫痪门外黑客，配合零音开启时停正面斩碎特勤分队夺取其军用战术终端（义体短路/时停超频检定）',
      '走通风管幽灵暗线：用光学迷彩与EMP制造假破窗假象骗走特勤，实则钻入酒店VIP维修暗道悄然潜出街区（光学潜行/义体技工检定）',
      '接通伊芙琳的后门交易：要求她远程锁死翡翠酒店整层安保闸门三十秒作为诚意投名状，当场压榨她的真实底牌（街头声望/中间人议价检定）',
    ],
    choiceContexts: [
      '最具赛博朋克大片感的狂飙开局，一举解除追踪隐患并与塔可、零音打出行云流水的生死配合。',
      '硬核战斗爽感路线，全歼精英追兵可缴获第一桶欧金战利品与天穹内部追杀名单。',
      '零战损高智商黑客潜行路线，神不知鬼不觉金蝉脱壳，保留最高人性值与算力状态。',
      '情报博弈路线，抢占对神秘中间人伊芙琳的谈判主动权，提前撬动巨企派系内斗暗线。',
    ],
    selectionMode: 'single',
  },
};

const PRESET_08_CTHULHU_1928 = {
  id: 'cthulhu-1928',
  index: 8,
  genreTag: '克苏鲁悬疑',
  genreCategory: 'lovecraft-mystery',
  icon: '🐙',
  accentColor: '#2dd4bf',
  badge: '1928旧港 · 古神调查',
  title: '【克苏鲁悬疑】雾港旧报馆 1928',
  subtitle: '海港迷雾与古神秘教调查 · 意志/灵感/理智SAN面板 · 旧书古董暗铺',
  episode: '第一案 · 礁石灯塔寄来的湿海草底片',
  edition: '1928 古典调查员规则 v2.0',
  tagline: '有些真相一经窥见便再难入眠。1928年深秋的新英格兰雾港，打字机敲响午夜号外，潮水正漫上理智最后的防波堤。',
  worldFramework: {
    worldId: 'cthulhu-1928',
    worldTitle: '雾港旧报馆 1928',
    genreTag: '克苏鲁悬疑',
    attributesSchema: [
      attr('pow', '坚定意志', 14, '决定抵御古神梦境低语、秘教催眠与不可名状恐惧冲击的心神韧性'),
      attr('int_flash', '敏锐灵感', 13, '决定串联碎片的直觉顿悟——但灵感太高有时也会看懂不该看懂的壁画'),
      attr('occult_lore', '神秘学识', 12, '决定拉丁古卷、星象仪轨与异教图腾符号的考据解读能力'),
      attr('spot_hidden', '现场侦查', 13, '决定暗门夹层搜证、血迹脚印追踪与微光暗房显影细节发现'),
      attr('persuade', '交涉话术', 11, '决定撬开排外渔民牙关、警局周旋调档与上流沙龙套话'),
    ],
    vitalsSchema: [
      vital('hp', '凡躯体魄', 85, 85, '血肉之躯面对枪弹与深潜者利爪极为脆弱，重创阵亡将永久长眠（写实不可复活）', true),
      vital('san', '理智SAN', 85, 100, '直面宇宙恐怖真相将不可逆磨损理智，跌破阈值将陷入偏执或疯狂启示'),
      vital('lucidity', '清醒定力', 80, 100, '抵御海雾梦游症与潮汐幻听的精神缓冲，可在报馆壁炉喝热白兰地恢复'),
    ],
    economyPreset: {
      currencyName: '旧港银元',
      currencySymbol: '$',
      startingBalance: 180,
      tokenName: '旧神五芒星封蜡章',
      startingTokens: 2,
      shopName: '煤气灯暗巷 · 密大退学者的古董旧书铺',
      shopItems: [
        shopItem('coc-brandy-flask', '橡木桶陈年热白兰地扁壶', 'consumable', 'common', 22, '驱散海港骨髓寒意，恢复 25 点清醒定力与 10 点理智SAN'),
        shopItem('coc-morphine-kit', '战地急救绷带与镇痛剂', 'consumable', 'common', 28, '迅速包扎枪伤撕裂伤，恢复 30 点凡躯体魄'),
        shopItem('coc-chalk-elder', '摩洛哥星砂驱邪粉笔', 'consumable', 'rare', 65, '在门窗画下旧印阻挡一次眷族夜袭，并平复 20 点理智动摇'),
        shopItem('coc-revolver-38', '柯尔特.38警用左轮手枪', 'equipment', 'rare', 85, '装填银尖铅弹的可靠防身火器，射击与防卫检定 +2', {
          equipSlot: 'weapon',
          rollBonus: 2,
          targetSkills: ['revolver-defense'],
        }),
        shopItem('coc-coat-trench', '防风油布调查员风衣', 'equipment', 'common', 55, '内衬十几个证物暗袋，现场侦查与雨夜潜行检定 +1', {
          equipSlot: 'armor',
          rollBonus: 1,
          targetSkills: ['crime-scene', 'harbor-stealth'],
        }),
        shopItem('coc-lens-silver', '蚀刻卢恩文的纯银放大镜', 'equipment', 'epic', 135, '可映出隐形墨水与非欧几里得折光痕迹，神秘学与侦查检定 +3', {
          equipSlot: 'accessory',
          rollBonus: 3,
          targetSkills: ['forbidden-tome', 'crime-scene'],
        }),
        shopItem('coc-book-latin', '《新英格兰海港异教编年考》', 'skillbook', 'rare', 75, '节选安全的民俗异闻考据，研读后 +1 技能点且不伤理智', {
          targetSkills: ['forbidden-tome'],
        }),
        shopItem('coc-book-psych', '《维也纳精神分析与创伤锚定》', 'skillbook', 'rare', 78, '学会用理性剖析疏导同伴惊恐，使用后 +1 技能点', {
          targetSkills: ['psychoanalysis'],
        }),
        shopItem('coc-pack-trunk', '拍卖行无人认领的船长旧皮箱', 'mystery_pack', 'epic', 95, '撬开铜锁随机获得古董奇物卡、调查员人脉卡或尘封航海手札'),
        shopItem('coc-sanatorium-pass', '圣玛丽疗养院特护接回令', 'consumable', 'epic', 140, '可将因精神崩溃或重伤住院暂离（MIA）的同伴安全接回报馆归队'),
      ],
    },
    skillTreePreset: [
      skillCat('investigation-1928', '报馆调查与取证', '🔎', [
        ['crime-scene', '蛛丝马迹勘查', 'spot_hidden', '从潮湿泥印、烟灰品牌与暗格刮痕还原案发现场真相', 'Lv.3 搜证检定必能额外发现一条隐藏物证', 'Lv.5 一眼看穿伪造现场与密道机关锁扣'],
        ['archive-dig', '图书馆故纸寻踪', 'int_flash', '在发霉的百年海事报刊、教堂洗礼簿与地契中锁定家族黑史', 'Lv.3 查阅文献耗时减半且检定+2', 'Lv.5 从字里行间拼出秘教祭祀的精确朔望周期'],
        ['darkroom-photo', '银盐暗房显影', 'spot_hidden', '冲洗受损胶卷并拍下肉眼无法直视的异界投影铁证', 'Lv.3 透过取景框观察异象可减少一半理智损耗', 'Lv.5 闪光灯爆闪可瞬间惊退畏光深潜眷族'],
      ]),
      skillCat('arcane-forbidden', '禁忌学识与仪轨', '📖', [
        ['forbidden-tome', '古卷符号破译', 'occult_lore', '在不被疯狂吞噬的前提下安全提取拉丁抄本中的反制咒文', 'Lv.3 阅读神秘典籍理智损耗降低5点', 'Lv.5 掌握逆向关闭召唤裂隙的封印诵词'],
        ['star-ritual', '星辰相位推算', 'int_flash', '测算大潮、日食与群星归位节点，预判秘教集会方位', 'Lv.3 提前洞悉Boss降临仪式的薄弱环节', 'Lv.5 可借旧印与星砂布置反制结界瓦解祭坛'],
        ['relic-sense', '古物灵韵辨识', 'occult_lore', '分辨一件青铜绿锈雕像是无害古董还是活体诅咒媒介', 'Lv.3 绝不会误触未鉴定的诅咒陷阱', 'Lv.5 安全激发旧神护符庇佑全队免受一次精神污染'],
      ]),
      skillCat('social-noir', '爵士时代交涉圈', '🎩', [
        ['press-interview', '记者犀利套话', 'persuade', '凭借报馆记者证与巧妙话术让排外船工与警探吐露实情', 'Lv.3 交涉与盘问检定获得优势', 'Lv.5 可说服正派警长调动海岸警卫队火力支援'],
        ['psychoanalysis', '壁炉心理疏导', 'pow', '用温和理性的倾谈抚平同伴噩梦，从疯狂边缘拉回神智', 'Lv.3 每次休整可为全队额外恢复15点理智SAN', 'Lv.5 当场解除同伴一次临时惊恐发作或幻觉'],
        ['harbor-stealth', '浓雾码头潜行', 'spot_hidden', '借海雾与货仓阴影避开黑帮私酒贩与教团巡夜人', 'Lv.3 夜间跟踪与潜入检定+2', 'Lv.5 无声混入秘密集会窃听核心名单'],
      ]),
      skillCat('mortal-grit', '凡人勇气与火器', '🔫', [
        ['revolver-defense', '左轮近距自卫', 'pow', '在颤抖的黑夜里稳住准星，用铅弹与炸药给怪物争取逃生窗口', 'Lv.3 恐慌状态下射击检定不受惩罚', 'Lv.5 精准引爆油桶或吊灯重创巨型眷族'],
        ['iron-will', '唯物怀疑心防', 'pow', '在不可名状的低语面前死死咬住牙关守住人类尊严', 'Lv.3 所有理智豁免检定+2', 'Lv.5 即使直面古神投影亦能保持清醒完成最后一击'],
        ['escape-drive', '老爷车雨夜狂飙', 'int_flash', '驾驶福特T型车冲破海堤塌方与狂热教徒围堵', 'Lv.3 撤离与追逐检定必获先手', 'Lv.5 撞碎祭坛石柱带着全员绝境生还'],
      ]),
    ],
    cardsPreset: {
      identity: [
        cardDef('coc-id-reporter', 'identity', '《雾港纪事报》深度调查主编', 'rare', '手里握着全城三教九流的线人电话簿，只信亲眼拍下的铁证', {
          passiveTrait: '现场侦查与记者套话检定+2',
          bonusSkill: 'crime-scene',
          bonusCurrency: 40,
        }),
        cardDef('coc-id-prof', 'identity', '阿卡姆民俗学客座讲师', 'rare', '书房锁着三本被大学图书馆列为禁书的航海异闻抄本', {
          passiveTrait: '神秘学识与文献检索检定+2',
          bonusSkill: 'forbidden-tome',
        }),
        cardDef('coc-id-detective', 'identity', '一战退伍私家侦探', 'epic', '经历过堑壕战火洗礼，神经粗韧，左轮枪从不离身', {
          passiveTrait: '坚定意志与火器防卫检定+2',
          bonusSkill: 'iron-will',
          bonusCurrency: 50,
        }),
      ],
      ability: [
        cardDef('coc-ab-flash', 'ability', '镁粉闪光灯骤亮', 'rare', '刺破浓雾与幻影，本次侦查或脱身检定获得【优势】', {
          advantage: true,
        }),
        cardDef('coc-ab-rational', 'ability', '人类理性的倔强锚定', 'epic', '深吸一口冷空气稳住心神，本次检定总值 +4', {
          rollBonus: 4,
        }),
        cardDef('coc-ab-press', 'ability', '亮出州长特批采访通行证', 'common', '官方背书震慑守卫，使本次交涉或调档 DC -3', {
          dcShift: -3,
        }),
      ],
      item: [
        cardDef('coc-it-plate', 'item', '显影出海底尖塔轮廓的玻璃干版底片', 'rare', '失踪灯塔看守人寄来的遗物，对着煤气灯细看似乎有黑影在塔尖游动'),
        cardDef('coc-it-stone', 'item', '温热微光的五芒星灰岩旧印', 'legendary', '握在掌心可抵消一次致命精神污染或逼退深潜眷族一步'),
        cardDef('coc-it-idol', 'item', '长满藤壶的青玉蛙鱼雕像', 'cursed', '贴耳倾听可直接获知秘教祭坛方位，但立即损失12点理智SAN'),
      ],
    },
    directorOverrides: {
      revealStyle: 'gradual-iceberg',
      pacingSpeed: 2,
      difficultyTier: 'hardcore',
      chaosLevel: 45,
      partyEcology: 'pure-coop',
      resurrectionLaw: 'realistic-no-resurrection',
      fogOfWar: { maskHiddenSecrets: true, maskExactAffinity: true },
      romanceAndParty: {
        romanceMode: 'free-organic',
        romanceWeight: 40,
        jealousyTension: 15,
        partyAutonomy: 75,
        campEventFreq: 2,
      },
      worldLore: {
        genre: '1928爵士时代克苏鲁古典悬疑 · 海港报馆调查团',
        powerTier: '血肉凡人调查员（智慧、火药与旧印）vs 深海秘教与不可名状眷族',
        coreRules: '冰山渐进式恐怖与写实生死法则（true death永久不可复活，疯癫或重伤住院可疗养召回）；切忌无脑硬刚巨怪，唯有搜集线索、破坏祭祀节点与守护彼此理智方能破局。',
        factionsText: '《雾港纪事报》调查组、海港航运豪门「达贡船业商会」、联邦禁酒令特别稽查队。',
        worldCrisisLevel: 75,
        customNotes: '煤气灯、海雾汽笛、老打字机与爵士留声机的1928年代质感，层层递进的悬疑推理张力。',
      },
      boss: {
        enabled: true,
        name: '黑礁主教·深渊唤潮者奥古斯都',
        title: '试图在血潮朔夜唤醒沉睡海神眷族的船业巨擘',
        archetype: 'anomaly-lord',
        phases: 3,
        currentPhase: 1,
        powerScale: 1.3,
        doomClock: { label: '十一月朔夜黑潮大祭倒计时', value: 1, max: 6, note: '六刻走满大潮将漫过旧港区，海底石塔浮出海面' },
        foreshadowing: 'high',
        allowWeaknessBreak: true,
        discoveredWeaknesses: [],
      },
    },
    blueprint: {
      corePremise: '1928年11月雨雾弥漫的夜晚，雾港旧报馆收到一封来自外海孤礁灯塔的匿名湿包裹——里面是一张显影出诡异水下尖塔的玻璃底片，而寄信的灯塔看守人已在三天前被警方宣布溺亡。你们必须在朔夜大潮降临前揭开笼罩整座海港豪门的百年海底契约。',
      centralConflict: '将真相公之于众唤醒全城撤离与围剿，还是深入海底溶洞亲手炸毁唤潮祭坛阻止不可名状之物睁眼。',
      routeBranches: [
        routeDef('route-press', '铁笔破幕·报业曝光线', '深挖船业豪门走私账本与失踪船员名单，连发头版号外引联邦舰队封港'),
        routeDef('route-occult', '古卷旧印·秘仪反制线', '破译教会地下室禁书，集齐星砂旧印在灯塔顶端逆转唤潮星阵'),
        routeDef('route-harbor', '雾夜潜探·黑礁溶洞线', '买通老渔夫趁退潮潜入灯塔下方海蚀洞，用雷管物理葬送祭坛'),
        routeDef('route-sanity', '壁炉微光·守望人心线', '在恐怖漩涡中紧紧拉住每一位同伴的理智，不让任何人滑入深渊'),
      ],
      endings: [
        endingDef('true', '真结局', '海雾散尽之晨：沉入深渊的碎裂祭坛', '逆转旧印星阵并引爆黑礁海蚀洞阻断唤潮通道', '晨光十年来第一次刺透雾港铅灰色的云层，海底低语重归死寂，你们在报馆壁炉前烧掉了那本不该存于世间的抄本。', 15),
        endingDef('heroic', '王道结局', '头条号外：联邦炮艇封锁的黑礁湾', '集齐铁证引来海岸警卫队重炮轰平秘教船坞', '虽然深海之下仍有暗流涌动，但达贡船业的罪恶网络被连根拔起，雾港迎来了久违的安宁冬日。', 25),
        endingDef('bittersweet', '代价结局', '疯人院窗台的贝壳：无人相信的救世者', '成功阻止大祭但理智重创被当作煤气中毒妄想收容', '世界依旧歌舞升平，只有你们隔着圣玛丽疗养院的铁窗相视一笑，庆幸凡人无需知晓那晚海面下曾浮起过什么。', 15),
        endingDef('twist', '颠覆结局', '守秘结社：雾港旧报馆的地下暗盟', '接管船业商会遗留的古物秘库，将报馆转型为新英格兰神秘守望组织', '打字机表面依旧印着市政新闻，地下暗房却已成了镇守东海岸一切超自然异动的隐秘堡垒。', 10),
        endingDef('bond', '羁绊结局', '煤气灯下的华尔兹：理智尽头的唯一真实', '与核心同伴在深渊凝视下互为精神支柱并全身而退', '留声机缓缓淌出温暖的萨克斯风曲，只要握紧彼此微凉的手指，宇宙再冷酷荒诞也夺不走这一室暖光。', 20),
        endingDef('doom', '坏结局', '黑潮漫港：打字机上未敲完的最后一个词', '朔夜大祭完成或全员陷入永久疯狂/覆没', '墨绿色的海水漫过了报馆二楼台阶，雾笛在空无一人的街道上长鸣不息。', 15),
      ],
    },
  },
  startingPlayer: {
    name: '亚瑟·林恩',
    role: '《雾港纪事报》首席调查记者',
    school: '雾港旧报馆编辑部',
    path: '黑幕调查 / 银盐摄影',
    realm: '资深调查员',
    quote: '只要打字机色带还没干，这城里的鬼魅就休想只手遮天。',
    note: '身穿格纹马甲与防雨风衣的干练记者，桌上摆着刚从暗房冲洗出来的那张诡异海底尖塔底片。',
    skills: ['现场取证', '犀利采访', '暗房显影'],
    abilities: [
      { id: 'ab-press-badge', name: '记者嗅觉', desc: '从受访者闪烁其词的细节里抓出矛盾破绽' },
      { id: 'ab-flash-camera', name: '镁光快门', desc: '定格现场关键证据，或在黑暗中爆闪致盲追兵一瞬' },
    ],
    items: ['折叠镁光灯相机', '柯尔特口袋左轮', '湿海草包裹的灯塔底片'],
    initialSkillLevels: { 'crime-scene': 1, 'press-interview': 1 },
  },
  startingParty: [
    allyDef({
      id: 'ally-1',
      name: '克拉拉·维恩',
      publicRole: '密斯卡托尼克大学古文字学年轻女学者',
      school: '密大图书馆特聘研究员',
      path: '古卷破译 · 心理医学',
      faction: 'ally',
      quote: '底片边缘的螺旋浮雕绝不是自然礁石……亚瑟，这和我在禁书区见过的腓尼基海神祭文一模一样。',
      note: '戴着玳瑁圆框眼镜、气质知性清冷的青年学者，随身公文包里总备着薄荷嗅盐与速写拓印纸。',
      skills: ['拉丁古文字', '精神分析', '星象考据'],
      items: ['古文字对照手账', '镇静薄荷嗅盐瓶'],
      vitals: [
        vital('hp', '凡躯体魄', 75, 75, '', true),
        vital('san', '理智SAN', 90, 100, ''),
        vital('lucidity', '清醒定力', 88, 100, ''),
      ],
      affinity: 35,
      trust: 48,
      stage: '熟稔',
      attitudeHint: '态度：严谨克制却格外信赖你，在恐怖现场会不自觉靠近你半步',
      assistBonus: 2,
      memories: ['去年冬天与你联手揭穿了灵媒欺诈案，成了报馆最默契的学术顾问'],
      secrets: [
        {
          category: 'past',
          hint: '提到雾港豪门「维恩-达贡航运旧股东名册」时，她的脸色苍白得吓人。',
          truth: '她正是百年前逃离雾港的旁系后裔，近半个月每晚都在梦里听见海底潮声呼唤她的姓氏，生怕自己血脉里也埋着深潜印记。',
        },
      ],
    }),
    allyDef({
      id: 'ally-2',
      name: '麦考伊警探',
      publicRole: '被排挤停职的港务局老派硬汉警探',
      school: '雾港警局重案科',
      path: '刑侦痕迹 · 霰弹火力',
      faction: 'ally',
      quote: '溺亡？法医那帮软骨头连尸检都不敢做！老子亲眼看见看守人指甲缝里嵌着像鱼鳞一样的青铜片！',
      note: '叼着未点燃雪茄、脾气火爆却正义感极强的爱尔兰裔警探，因拒签结案报告刚被局长勒令休假。',
      skills: ['法医勘验', '警用火器', '街头线人'],
      items: ['短管双管猎枪（藏于琴盒）', '停尸房备用铜钥匙'],
      vitals: [
        vital('hp', '凡躯体魄', 96, 96, '', true),
        vital('san', '理智SAN', 78, 100, ''),
        vital('lucidity', '清醒定力', 76, 100, ''),
      ],
      affinity: 28,
      trust: 44,
      stage: '熟稔',
      attitudeHint: '态度：把报馆当全城最后讲真话的地方，火力担当毫不含糊',
      assistBonus: 2,
      memories: ['半小时前顶着大雨把警局内部压下的尸检初稿偷送到了你的桌上'],
      secrets: [
        {
          category: 'motive',
          hint: '他右手虎口缠着渗血纱布，显然今晚来报馆前已经在码头和什么东西交过手。',
          truth: '他年轻的巡警搭档昨晚在三号船坞巡逻时人间蒸发，现场只留下一滩腥臭海水与半枚达贡商会袖扣。',
        },
      ],
    }),
    allyDef({
      id: 'ally-3',
      name: '伊莲娜·歌德',
      publicRole: '蓝调爵士俱乐部驻唱女歌手兼情报灵通人士',
      school: '「海妖之歌」地下爵士吧',
      path: '上流沙龙交际 · 塔罗直觉',
      faction: 'ally',
      quote: '船业商会的绅士们喝醉后嘴可松得很——今晚十点他们的私人游艇在三号码头装货，要去听听壁角吗？',
      note: '披着暗绿丝绒披肩的神秘混血爵士名伶，熟悉雾港每一家地下私酒馆与豪门秘辛。',
      skills: ['沙龙套话', '乔装潜入', '神秘塔罗'],
      items: ['镀银口红袖珍手枪', '商会晚宴贵宾请柬'],
      vitals: [
        vital('hp', '凡躯体魄', 78, 78, '', true),
        vital('san', '理智SAN', 84, 100, ''),
        vital('lucidity', '清醒定力', 85, 100, ''),
      ],
      affinity: 30,
      trust: 36,
      stage: '在意',
      attitudeHint: '态度：慵懒迷人，对你写的新闻专栏赞赏有加',
      assistBonus: 1,
      memories: ['你曾撰文替歌女工会发声维权，她一直记着这份人情'],
      secrets: [
        {
          category: 'identity',
          hint: '她锁骨下方戴着一枚与旧书铺封蜡一模一样的微缩五芒星银坠。',
          truth: '她是欧洲古老驱魔守秘会派驻新英格兰的外围观察员，正在寻找值得托付旧印圣物的本土可靠调查团队。',
        },
      ],
    }),
  ],
  startingClues: [
    {
      id: 'clue-01',
      title: '显影出的海底尖塔玻璃底片',
      detail: '在黑礁灯塔正下方三十英尺海面下，竟矗立着一座违反透视法则的巨石尖塔，塔身刻满八角海星状凹槽。',
      status: '超常物证',
      foundAt: '报馆二楼暗房',
    },
    {
      id: 'clue-02',
      title: '麦考伊偷出的看守人尸检草稿',
      detail: '死者肺部积水并非普通海水，而是混有发光深海浮游藻类与某种两栖生物粘液，死亡时间恰逢上一次小潮夜。',
      status: '关键疑点',
      foundAt: '港务局停尸房档案',
    },
  ],
  openingScene: {
    id: 'coc-act1-opening',
    act: '第一幕 · 雾夜报馆',
    title: '暗房红灯与楼下窥伺的湿脚印',
    state: '进行中',
    summary: '煤气路灯在深秋浓雾里晕开惨淡黄光，报馆二楼刚冲洗出惊人底片，一楼木楼梯口却忽然传来湿漉漉的蹼状脚步声与玻璃橱窗被粘稠手指摩挲的轻响。',
    goal: '应对报馆楼下的深夜不速之客，保全灯塔底片铁证并敲定今夜第一站调查方向。',
    context: [
      '【GM 场面】1928年11月9日午夜十一点，浓得化不开的海雾吞没了雾港鹅卵石长街，远处防波堤雾笛发出低沉如巨兽叹息的长鸣。报馆二楼编辑部的壁炉柴火噼啪作响，你刚用竹夹从显影液里夹出那张来自黑礁灯塔的玻璃底片——红灯下，海底倒悬巨塔的诡异轮廓令人后背发凉。就在这一刻，一楼报馆大门的铜铃没有响，走廊老旧木地板却无声渗出一串带着浓烈海腥味的湿脚印，门缝底下缓缓塞进了一张盖着海蛇火漆的黑色警告卡！',
      '【克拉拉·维恩 · 迅速用黑绒布盖住底片收进铁盒，推了推眼镜压低呼吸】「别让外面的东西看见底片反光！亚瑟，底片角落有一串看守人用针尖刻的经纬坐标与教会地下档号，他们一定是来灭口毁证的！」',
      '【麦考伊警探 · 咔哒一声合上双管猎枪保险冲到窗边撩开百叶窗一角，脸色铁青】「街对面煤气灯底下站着三个穿黑油布雨衣的家伙……见鬼，他们走路膝盖弯折的样子根本不像正常船工！记者小子，走后巷我的福特车，还是给他们来一发铅弹教做人？」',
      '【伊莲娜·歌德 · 不慌不忙吹灭桌上最靠近窗户的台灯，亮出两张烫金船坞通行柬】「硬拼只会把整条街被收买的巡警引来。十点半三号船坞的私密装卸船还没开锚，而市政厅停尸房此刻恰巧换班——拿好相机，今夜注定睡不着了。」',
    ].join('\n\n'),
    partyBeats: [
      {
        actorId: 'ally-1',
        name: '克拉拉·维恩',
        mood: '紧绷冷静',
        action: '将古文字手账与底片铁盒紧紧护在怀里，另一只手捻起一小撮摩洛哥星砂粉',
        line: '「楼梯口门槛我洒了驱邪星砂，能拖住它们半分钟，快决定先去哪儿追查源头！」',
        relationHint: '临危不乱用神秘学知识为小队争取先机',
      },
      {
        actorId: 'ally-2',
        name: '麦考伊警探',
        mood: '悍勇戒备',
        action: '守在二楼楼梯转角阴影处，枪口稳稳指着一楼渗水的门缝',
        line: '「我断后！谁敢推开这道门我就把它的腥脑袋轰回海里去！」',
        relationHint: '铁血警探主动揽下最危险的殿后位置',
      },
      {
        actorId: 'ally-3',
        name: '伊莲娜·歌德',
        mood: '镇定神秘',
        action: '推开编辑部通往消防铁梯的后窗，朝后巷停着的黑色福特轿车扬了扬下巴',
        line: '「上车吧大主编，今晚不管是闯船坞还是潜停尸房，我都陪你走一遭。」',
        relationHint: '早已安排好后巷退路与潜入渠道',
      },
    ],
    choices: [
      '捡起门缝黑色警告卡并用镁光相机隔窗抓拍雨衣怪客特征，随后从消防梯撤离直奔港务局停尸房验尸（现场侦查/银盐显影检定）',
      '采纳伊莲娜的情报夜探三号船坞：趁装货未毕潜入达贡商会私人游艇货舱，查明他们往黑礁灯塔运送何种祭品（浓雾潜行/交涉话术检定）',
      '随克拉拉深夜潜入雾港老教堂与密大档案分馆：对照明信片经纬度破译百年前的海神契约与逆转旧印（神秘学识/古卷破译检定）',
      '与麦考伊设伏反击：利用壁炉煤油与猎枪在楼梯口重创一名潜入怪客活捉审讯，扒开油布雨衣看清其真容（坚定意志/左轮自卫检定）',
    ],
    choiceContexts: [
      '经典硬派刑侦开局，锁定法医物证与怪客影像，风险可控且能拿到第一手官方铁证。',
      '直插反派走私核心的黑色潜行线，可提前截获祭祀时间表乃至关键船坞通行密令。',
      '神秘学破局路线，尽早掌握对抗超自然力量的旧印仪式，但需做好理智豁免准备。',
      '高风险正面硬刚路线，直接揭开半深潜者混血教徒的骇人真相，可能触发首次SAN检定但收获巨大。',
    ],
    selectionMode: 'single',
  },
};

const PRESET_09_MANOR_MYSTERY = {
  id: 'manor-mystery',
  index: 9,
  genreTag: '暴风雪山庄',
  genreCategory: 'whodunit-mystery',
  icon: '🕰️',
  accentColor: '#a78bfa',
  badge: '孤岛推凶 · 迷雾拉拢',
  title: '【暴风雪山庄】孤岛钟楼的第七位客人',
  subtitle: '多嫌疑人迷雾推凶与拉拢自保 · 洞察/话术/嫌疑度面板',
  episode: '第一夜 · 断桥后的十二点钟声',
  edition: '迷雾推凶与阵营甄别规则 v2.0',
  tagline: '吊桥坠海，电话线被齐根剪断。白鸦岛钟楼庄园里七位受邀者人人皆有旧罪，而餐桌中央的留声机刚刚念出了第一份死亡预告。',
  worldFramework: {
    worldId: 'manor-mystery',
    worldTitle: '孤岛钟楼的第七位客人',
    genreTag: '暴风雪山庄',
    attributesSchema: [
      attr('insight', '微表情洞察', 14, '识破谎言停顿、瞳孔收缩与伪造不在场证明的审视力'),
      attr('rhetoric', '盘问话术', 13, '设计语言陷阱逼凶手露馅、或在众人猜忌风暴中洗清自身嫌疑'),
      attr('deduction_logic', '不在场推演', 14, '重构钟楼机械诡计、密室锁舌与作案时间线的严密逻辑'),
      attr('forensics', '痕迹取证', 12, '检验毒物残渣、地毯纤维、钟表齿轮机关与密道刮痕'),
      attr('reflex_guard', '防身警觉', 11, '提防毒酒暗箭、夜半敲门杀机与黑暗走廊背刺的自保反应'),
    ],
    vitalsSchema: [
      vital('hp', '生命防卫', 85, 85, '孤岛无外援医疗，遭遇真凶暗杀归零将永久出局（写实不可复活）', true),
      vital('composure', '冷静心防', 90, 100, '在互相指控的恐慌高压下保持头脑清醒，耗尽将丧失辩驳主导权'),
      vital('credibility', '清白公信度（反嫌疑）', 80, 100, '越高越能号召幸存宾客结盟搜证；跌至谷底将被众人当作真凶囚禁孤立'),
    ],
    economyPreset: {
      currencyName: '白鸦金筹码',
      currencySymbol: '枚',
      startingBalance: 120,
      tokenName: '庄园主万能铜钥匙',
      startingTokens: 2,
      shopName: '钟楼二层 · 哑巴老管家的秘密酒水典当柜',
      shopItems: [
        shopItem('man-coffee-black', '锡封手磨蓝山黑咖啡', 'consumable', 'common', 18, '绝对安全的未开封罐装提神饮，恢复 30 点冷静心防'),
        shopItem('man-antidote-kit', '便携银针与活性炭解毒囊', 'consumable', 'rare', 45, '试出酒水氰化物/生物碱并化解一次中毒危机，恢复 25 点生命防卫'),
        shopItem('man-alibi-note', '管家值夜巡更签到簿抄件', 'consumable', 'rare', 50, '核实走廊动静强力自证清白，立即提升 25 点清白公信度'),
        shopItem('man-cane-sword', '藏刃乌木绅士手杖', 'equipment', 'rare', 75, '看似体面礼器实可格挡凶器，防身警觉与夜巡自保检定 +2', {
          equipSlot: 'weapon',
          rollBonus: 2,
          targetSkills: ['night-guard'],
        }),
        shopItem('man-watch-chrono', '瑞士双追针精密怀表', 'equipment', 'epic', 110, '精确到半秒测算钟声延迟诡计，不在场推演与机关识破检定 +3', {
          equipSlot: 'accessory',
          rollBonus: 3,
          targetSkills: ['alibi-crack', 'clockwork-trick'],
        }),
        shopItem('man-glove-silk', '痕检白丝手套与紫光手电', 'equipment', 'rare', 68, '不留指纹提取隐蔽血迹鲁米诺反应，痕迹取证检定 +2', {
          equipSlot: 'armor',
          rollBonus: 2,
          targetSkills: ['poison-trace'],
        }),
        shopItem('man-book-lock', '《维多利亚古堡暗道建筑图集》', 'skillbook', 'rare', 60, '洞悉壁炉转门与双面镜构造，翻阅后立得 +1 技能点', {
          targetSkills: ['clockwork-trick'],
        }),
        shopItem('man-book-interrogate', '《苏格兰场交叉盘问心理术》', 'skillbook', 'rare', 62, '击溃嫌疑人心理防线，使用后 +1 技能点', {
          targetSkills: ['cross-examine'],
        }),
        shopItem('man-pack-envelope', '书房保险柜里的火漆黑信封', 'mystery_pack', 'epic', 80, '拆阅庄园主生前收集的宾客把柄盲盒，随机获得底牌线索卡或辩驳能力卡'),
        shopItem('man-master-bell', '反锁客房紧急破门铜锤', 'consumable', 'epic', 115, '强行救出被软禁或受困密室暂离（MIA）的盟友重返大厅对质'),
      ],
    },
    skillTreePreset: [
      skillCat('logical-sleuth', '密室诡计与推演', '🧩', [
        ['alibi-crack', '不在场证明击穿', 'deduction_logic', '比对钟声、蜡烛燃烧长度与证词矛盾，撕碎凶手时间线伪装', 'Lv.3 时间线推理检定获得优势', 'Lv.5 当众指认时可直接锁死真凶全部狡辩退路'],
        ['clockwork-trick', '钟楼密道机关学', 'forensics', '拆解钓鱼线密室、录音留声机延时装置与壁画窥视孔', 'Lv.3 搜索密室与暗格检定+2', 'Lv.5 反向改写庄园机关设下捕凶陷阱人赃并获'],
        ['poison-trace', '毒理与微量物证', 'forensics', '辨别苦杏仁味、硝烟残迹、泥渍鞋码与左撇子刀痕', 'Lv.3 尸检与物证鉴定必出决定性细节', 'Lv.5 提前识破餐桌与门把手上的一切暗算机关'],
      ]),
      skillCat('mind-game', '迷雾攻心与拉拢', '🎭', [
        ['micro-lie', '测谎微表情读心', 'insight', '从端杯指节发白与视线闪躲判断对方隐瞒的是私情还是杀意', 'Lv.3 试探同伴秘密底牌检定+2', 'Lv.5 无需掀牌即可感知目标属于可拉拢盟友还是潜伏真凶'],
        ['cross-examine', '圆桌交叉质询', 'rhetoric', '在壁炉审判会上引导众人火力，逼迫撒谎者自相矛盾', 'Lv.3 公开辩论提升自身20点公信度', 'Lv.5 一语惊醒梦中人，令摇摆中立宾客倒向你的阵营'],
        ['secret-pact', '私密书房结盟', 'rhetoric', '用交换秘密或承诺保密的方式将有污点但无杀意的客人拉入己方', 'Lv.3 拉拢中立嫌疑人成功率大幅提升', 'Lv.5 已结盟同伴在投票与遇袭时绝对为你作证挡刀'],
      ]),
      skillCat('survival-paranoia', '孤岛黑夜自保', '🕯️', [
        ['night-guard', '反暗杀门锁警戒', 'reflex_guard', '在房门夹发丝、布置铜铃绊线并识破深夜假传口信诱杀', 'Lv.3 夜间绝不会被凶手偷袭得手', 'Lv.5 反制夜袭可直接扯下袭击者袖扣或面具物证'],
        ['calm-aura', '暴风雪定海神针', 'insight', '在接连死人的歇斯底里氛围中镇住场面，防止众人自相残杀', 'Lv.3 全队冷静心防损耗减半', 'Lv.5 阻止私刑暴走并赢得全庄园主导调查权'],
        ['safe-tasting', '饮食器物验毒', 'forensics', '严格把控水源、罐头与医药箱钥匙，切断投毒连环杀路径', 'Lv.3 完全免疫一切饮食接触类毒物', 'Lv.5 顺藤摸瓜锁定拥有毒药渠道的唯一嫌疑人'],
      ]),
      skillCat('dossier-past', '旧案卷宗溯源', '📂', [
        ['cold-case', '五年前悬案拼图', 'deduction_logic', '还原五年前「白鸦号沉船案」七名在场者的真实角色与恩怨', 'Lv.3 每集齐两条线索自动推导出真凶动机链', 'Lv.5 揭穿庄园主假死或借刀杀人的终极顶层布局'],
        ['handwriting-id', '笔迹与打字机鉴定', 'forensics', '比对邀请函缺损字母键与客房私人信笺笔迹', 'Lv.3 文书伪造识破检定获得优势', 'Lv.5 直接找出潜伏在宾客中的匿名邀请人真身'],
        ['escape-signal', '海岸灯语求救', 'reflex_guard', '修复钟楼顶层探照灯向暴风雨外海巡逻船发送摩斯电码', 'Lv.3 提前缩短孤岛封锁倒计时一格', 'Lv.5 引来海警船提前登岛封锁码头瓮中捉鳖'],
      ]),
    ],
    cardsPreset: {
      identity: [
        cardDef('man-id-sleuth', 'identity', '受匿名重金聘请的古典名侦探', 'epic', '七人中唯一没有收到勒索信、而是收到委托支票登岛的破局者', {
          passiveTrait: '不在场推演与公信度初始优势，推理检定+2',
          bonusSkill: 'alibi-crack',
          bonusCurrency: 30,
        }),
        cardDef('man-id-profiler', 'identity', '法庭犯罪心理侧写顾问', 'rare', '任何精心排练的谎言在她/他眼中都满是裂纹', {
          passiveTrait: '微表情洞察与私下结盟检定+2',
          bonusSkill: 'micro-lie',
        }),
        cardDef('man-id-doctor', 'identity', '法医毒理学权威', 'rare', '一嗅便知杯中红酒掺的是苦杏仁还是颠茄碱', {
          passiveTrait: '痕迹取证与验毒防暗杀检定+2',
          bonusSkill: 'poison-trace',
        }),
      ],
      ability: [
        cardDef('man-ab-objection', 'ability', '「证词里有一个致命矛盾！」', 'epic', '当众抛出铁证逆转风向，本次推理或盘问检定总值 +4', {
          rollBonus: 4,
        }),
        cardDef('man-ab-magnify', 'ability', '钟摆停顿的灵光一现', 'rare', '看穿机械延时诡计核心，本次检定获得【优势】', {
          advantage: true,
        }),
        cardDef('man-ab-whisper', 'ability', '承诺替其保守无关私隐', 'common', '卸下受访者戒心，使本次拉拢或套话 DC -3', {
          dcShift: -3,
        }),
      ],
      item: [
        cardDef('man-it-record', 'item', '黑胶留声机上的《七罪审判词》唱片', 'rare', '仔细检查刻纹可发现录音背景里混着庄园某间特定客房的八音盒声'),
        cardDef('man-it-invite', 'item', '缺了字母e边角的打字机邀请函', 'rare', '找出庄园里哪台便携打字机的e键有同样崩口，就能锁定发信人'),
        cardDef('man-it-key7', 'item', '钟楼顶层禁闭室的生锈七号钥匙', 'epic', '据说从未公开露面的庄园主人或真正的第七位复仇者就藏在顶层'),
      ],
    },
    directorOverrides: {
      revealStyle: 'mystery-box',
      pacingSpeed: 3,
      difficultyTier: 'hardcore',
      chaosLevel: 45,
      partyEcology: 'fog-recruitment',
      resurrectionLaw: 'realistic-no-resurrection',
      fogOfWar: { maskHiddenSecrets: true, maskExactAffinity: true },
      romanceAndParty: {
        romanceMode: 'free-organic',
        romanceWeight: 45,
        jealousyTension: 40,
        partyAutonomy: 80,
        campEventFreq: 2,
      },
      worldLore: {
        genre: '古典暴风雪山庄悬疑推理 · 迷雾甄别与阵营拉拢自保',
        powerTier: '零超自然纯正本格机械/心理诡计博弈（一滴毒药或一记闷棍皆可致命）',
        coreRules: '迷雾甄别生态（fog-recruitment）+ 写实永死法则（realistic-no-resurrection）：在场同伴有人是清白可托付后背的真盟友，有人藏着难言私隐但可拉拢自保，亦有人是披着羊皮的复仇布局者！绝不可在未验证底牌前把后背交给所有人。',
        factionsText: '受邀登岛的七位宾客、从未现身的神秘庄园主「U.N.欧文」、五年前白鸦号海难遗属暗影。',
        worldCrisisLevel: 68,
        customNotes: '极致本格密室解谜与人性试探快感，每一条被揭开的 hiddenSecret 都是拼出真凶的关键拼图。',
      },
      boss: {
        enabled: true,
        name: '钟楼复仇执棋人·「第七审判者」',
        title: '潜伏于宾客假面之下连环行凶的幕后真凶',
        archetype: 'mastermind',
        phases: 2,
        currentPhase: 1,
        powerScale: 1.2,
        doomClock: { label: '暴风雨三日黎明与钟楼连环预告倒计时', value: 1, max: 6, note: '每敲响一次午夜钟声若未锁定破绽，便会有下一名宾客遇害' },
        foreshadowing: 'high',
        allowWeaknessBreak: true,
        discoveredWeaknesses: [],
      },
    },
    blueprint: {
      corePremise: '狂风暴雨切断了白鸦岛与陆地的唯一吊桥，七名互不相识却都与五年前「白鸦号游轮沉没案」有千丝万缕关联的客人被困在哥特式钟楼庄园。晚宴留声机突然播放出指控全员罪行的审判录音，紧接着熄灯十秒后，第一桩密室疑云已在眼皮底下发生！',
      centralConflict: '在全员互相猜忌的黑夜里甄别谁是可信盟友、谁在隐瞒私罪、谁是真正的幕后推手，赶在连环杀戮吞没所有人前完成终极指认。',
      routeBranches: [
        routeDef('route-honkaku', '本格破壁·机械密室线', '专注勘验钟楼齿轮、密道与不在场时间差，用无可辩驳的物证钉死凶手'),
        routeDef('route-alliance', '迷雾统战·合纵自保线', '逐一私下试探拉拢清白宾客组建联防巡夜队，孤立并逼出潜伏者'),
        routeDef('route-trap', '引蛇出洞·假饵设局线', '故意散布发现了关键底牌的假消息，在午夜书房设伏活捉行凶黑影'),
        routeDef('route-trust', '暗夜微光·唯一共犯/挚友线', '在人人自危的孤岛上与彻底验明真心的同伴背靠背赌命破局'),
      ],
      endings: [
        endingDef('true', '真结局', '钟摆停驻：零再伤亡的完美黎明指认', '揭穿假死调包诡计、保全所有无辜宾客并在黎明海警登岛前锁住真凶', '壁炉火光映照着真凶颓然垂下的双手，三天暴风雨终告平息，你在绝境孤岛上演绎了一场载入侦探史册的完美推理。', 15),
        endingDef('heroic', '王道结局', '海雾警笛：血色钟楼的幸存证言', '识破连环杀局核心诡计并带领结盟同伴撑到救援船靠岸', '当海岸警卫队的探照灯刺破雨幕，你们互相搀扶着走下钟楼石阶，终于逃出了这场精心编织的审判噩梦。', 25),
        endingDef('bittersweet', '代价结局', '迟来半步的真相：空荡餐桌上的白玫瑰', '成功抓获真凶但未能及时救下中途落单的同伴', '真相大白于天下，可餐桌上已多了两只倒扣的高脚杯，五年前的悲剧终究还是在今夜留下了新的伤痕。', 15),
        endingDef('twist', '颠覆结局', '默许的私刑：沉入白鸦海湾的卷宗', '查明真凶实为海难唯一无辜受害遗孤后，选择销毁恶徒罪证默许其金蝉脱壳', '你在海警笔录上写下了「意外失足」，目送那道单薄背影消失在晨雾小艇中，将审判权留给了大海。', 15),
        endingDef('bond', '羁绊结局', '暴风雨夜的背靠背：唯一无需怀疑的心跳', '彻底解开核心同伴秘密并达成100%生死互信携手破案', '在所有人都在互相举枪猜忌的长夜里，唯有你们敢把盛满热茶的杯子安心递到对方唇边。', 20),
        endingDef('doom', '坏结局', '无人生还：第七声钟响后的死寂庄园', '误信真凶导致公信度崩盘被囚，或倒计时耗尽全员覆没', '三天后救援队破门而入时，大厅留声机仍在空转，餐桌上的七枚白鸦瓷偶已全部碎成两半。', 10),
      ],
    },
  },
  startingPlayer: {
    name: '程述白',
    role: '受匿名支票邀约登岛的独立刑侦顾问',
    school: '白鸦岛第七号受邀客',
    path: '本格推理 / 心理测谎',
    realm: '首席顾问',
    quote: '密室从来困不住真相，困住人的永远是各自心里的鬼。',
    note: '收到一封附带高额汇票与「请来白鸦岛阻止一场悲剧」字条的神秘邀请函登岛，是唯一与沉船案无直接利益瓜葛的局外清醒者。',
    skills: ['不在场推演', '微表情测谎', '痕迹勘验'],
    abilities: [
      { id: 'ab-chrono-check', name: '时间线复盘', desc: '迅速核对在场众人过去十分钟的动向盲区' },
      { id: 'ab-calm-voice', name: '控场质询', desc: '用沉稳清晰的逻辑打断恐慌争吵，稳住众人公信度' },
    ],
    items: ['匿名委托邀请函', '防风黄铜怀表', '随身痕检放大镜'],
    initialSkillLevels: { 'alibi-crack': 1, 'micro-lie': 1 },
  },
  startingParty: [
    allyDef({
      id: 'ally-1',
      name: '冷月凝',
      publicRole: '珠宝鉴定师兼海难幸存钢琴家（三号房客人）',
      school: '皇家室内乐团',
      path: '绝对音感 · 冷静敏锐',
      faction: 'ally',
      quote: '刚才熄灯十秒里，留声机背后的挂钟慢了整整两拍——有人动过钟摆配重。',
      note: '身穿墨绿丝绒晚礼服的清冷女钢琴家，听力敏锐到能分辨每个人在木走廊上的步幅轻重。',
      skills: ['绝对音感辨位', '古典密码学', '敏锐直觉'],
      items: ['银质调音音叉', '海难纪念珍珠胸针'],
      vitals: [
        vital('hp', '生命防卫', 80, 85, '', true),
        vital('composure', '冷静心防', 88, 100, ''),
        vital('credibility', '清白公信度（反嫌疑）', 82, 100, ''),
      ],
      affinity: 24,
      trust: 34,
      stage: '初识',
      attitudeHint: '态度：冷静克制但愿意配合你的逻辑调查（高潜力核心盟友）',
      assistBonus: 2,
      memories: ['晚宴前只有她注意到你并非被勒索而来，主动与你交换了登岛时间情报'],
      secrets: [
        {
          category: 'past',
          hint: '听到留声机提及「白鸦号三等舱被锁死的逃生门」时，她左手小指轻微痉挛。',
          truth: '五年前她也是三等舱受害者之一，为救幼童左手落下了无法再弹大协奏曲的暗伤；她登岛是为了找当年下令锁门的船东讨个说法，但绝非滥杀无辜的凶手。',
        },
      ],
    }),
    allyDef({
      id: 'ally-2',
      name: '乔薇安',
      publicRole: '甜美惊慌的豪门私人女医生（五号房客人）',
      school: '圣心私立诊所',
      path: '临床药理 · 柔弱伪装',
      faction: 'neutral-recruitable',
      quote: '天呐，红酒杯底怎么会有白色沉淀……程先生，今晚我能跟在您身边一起搜查吗？我一个人回房间太害怕了！',
      note: '看上去楚楚可怜、被审判录音吓得眼眶微红的年轻女医生，随身提着一只精致的棕色牛皮出诊箱。',
      skills: ['毒理化验', '伤口缝合', '示弱套话'],
      items: ['私人出诊医药箱', '蕾丝手帕'],
      vitals: [
        vital('hp', '生命防卫', 82, 85, '', true),
        vital('composure', '冷静心防', 76, 100, ''),
        vital('credibility', '清白公信度（反嫌疑）', 75, 100, ''),
      ],
      affinity: 28,
      trust: 25,
      stage: '初识',
      attitudeHint: '态度：主动依附示好，但眼神深处比表面镇定得多（需甄别底细）',
      assistBonus: 1,
      memories: ['熄灯尖叫响起时第一时间抓住了你的衣袖，借此拥有了完美的不在场证明'],
      secrets: [
        {
          category: 'motive',
          hint: '她的出诊箱夹层少了一支镇静剂安瓿瓶，且手腕脉搏在惊呼时平稳得毫未加速。',
          truth: '她是为了销毁自己曾替船东伪造精神鉴定书的把柄而潜入书房偷过档案——她不是连环真凶，但因为做贼心虚极易被真凶栽赃利用，若能拆穿并保下她可化为得力法医助手。',
        },
      ],
    }),
    allyDef({
      id: 'ally-3',
      name: '裴景行',
      publicRole: '温文尔雅的保险精算师兼庄园代理律师（二号房客人）',
      school: '远洋海事保险公估行',
      path: '卷宗掌管 · 严密布局',
      faction: 'undercover-traitor',
      quote: '诸位稍安勿躁，欧文先生既然委托我代发请柬，或许这只是一场恶劣的晚宴恶作剧罢了。',
      note: '举止得体、主动帮大家倒热茶安抚情绪的斯文绅士，似乎对庄园一楼结构颇为熟悉。',
      skills: ['法律辩护', '账目精算', '礼仪控场'],
      items: ['庄园租赁合同副本', '金丝怀表'],
      vitals: [
        vital('hp', '生命防卫', 88, 88, '', true),
        vital('composure', '冷静心防', 95, 100, ''),
        vital('credibility', '清白公信度（反嫌疑）', 85, 100, ''),
      ],
      affinity: 15,
      trust: 20,
      stage: '初识',
      attitudeHint: '态度：滴水不漏地微笑配合，偶尔不动声色将怀疑引向他人',
      assistBonus: 1,
      memories: ['主动提议大家把各自的防身武器集中锁进餐边柜以确保安全'],
      secrets: [
        {
          category: 'identity',
          hint: '他递来的那份庄园租赁合同打印字体，字母e右下角竟也有一道极细微的缺墨白痕。',
          truth: '他正是五年前白鸦号遇难大副的亲弟弟，化名代理律师买下孤岛布下这场审判棋局，企图在三夜内借机关逐一处决当年伪证贪墨的罪人！',
        },
      ],
    }),
  ],
  startingClues: [
    {
      id: 'clue-01',
      title: '熄灯十秒后碎裂的第一尊白鸦瓷偶',
      detail: '餐桌中央摆放着代表七位客人的七尊白鸦瓷偶；熄灯重亮后，一号房航运富商已昏死在反锁的吸烟室门内，桌上第一尊瓷偶断成了两截。',
      status: '第一现场',
      foundAt: '庄园一楼宴会厅与吸烟室',
    },
    {
      id: 'clue-02',
      title: '留声机柜后的发条延时铜线',
      detail: '审判唱片并非有人现场按下唱针，而是用一根连接壁炉余温蜡烛烧断的细铜线自动触发播放。',
      status: '诡计物证',
      foundAt: '宴会厅角落留声机',
    },
  ],
  openingScene: {
    id: 'man-act1-opening',
    act: '第一幕 · 审判钟声',
    title: '反锁的吸烟室与七尊白鸦瓷偶',
    state: '进行中',
    summary: '窗外惊雷劈亮孤岛悬崖下的滔天巨浪，宴会厅吊灯重亮的一瞬，隔壁吸烟室厚重橡木门从内反锁，透过钥匙孔可见航运富商趴在桌上一动不动，而在场众人面面相觑，怀疑的引线已经点燃。',
    goal: '第一时间掌控吸烟室密室破门与现场勘查主导权，防止证据被破坏并观察三位关键宾客的微表情破绽。',
    context: [
      '【GM 场面】午夜十二点的钟楼巨钟轰然敲响第一声，宴会厅水晶吊灯在断电十秒后骤然复明。角落里的黄铜留声机刚刚播完最后一句嘶哑的审判词，刺啦刺啦地空转着。餐桌正中七尊精致的白鸦骨瓷人偶，最左侧那一尊已被齐腰折断；而五步之外的吸烟室雕花木门紧闭，刚才独自进去抽雪茄的一号房航运富商毫无声息，门锁插销赫然是从屋里扣死的！窗外暴雨如注，吊桥早在傍晚便已坠入怒海。',
      '【冷月凝 · 站在钢琴旁纹丝未动，指尖轻叩音叉指向留声机与走廊连接处】「熄灯第4秒时，走廊地板响过一声极轻的金属落地声，紧接着挂钟慢了两拍。程顾问，在任何人碰那扇门之前，最好先看看门缝底下有没有钓鱼线或滑轮痕。」',
      '【乔薇安 · 脸色发白地抓着你的大衣袖口，另一只手拎紧出诊箱急声道】「可、可是万一里面的张老板只是心脏病发作还没断气呢？！我是医生，得赶紧撞开门进去急救呀！程先生您刚才一直握着我的手腕，您能证明我一步都没离开过餐桌对不对？」',
      '【裴景行 · 摘下眼镜擦了擦，一脸沉痛地取出餐边柜铜烛台提议】「乔医生说得有理，救人要紧。不如我们几个男客一起撞开吸烟室木门，再把大伙儿各自身上的钥匙和防身器物都交出来统一保管，免得再生误会？」',
    ].join('\n\n'),
    partyBeats: [
      {
        actorId: 'ally-1',
        name: '冷月凝',
        mood: '清冷审视',
        action: '目光如刀扫过裴景行手里的铜烛台与吸烟室门锁缝隙，微不可察地向你摇了摇头',
        line: '「一旦野蛮撞门，门框上的机关线痕迹就会彻底毁掉。」',
        relationHint: '敏锐提醒你提防有人借救人之名毁灭密室机关物证',
      },
      {
        actorId: 'ally-2',
        name: '乔薇安',
        mood: '惊惶急切',
        action: '紧紧贴在你身侧寻求庇护，手指却下意识按住了出诊箱侧袋搭扣',
        line: '「程先生，我都听您的，只要别让我一个人落单……」',
        relationHint: '极力绑定与你的共同不在场证明以求自保',
      },
      {
        actorId: 'ally-3',
        name: '裴景行',
        mood: '诚恳诱导',
        action: '退后半步摊开双手展示自己并无武器，温和号召众人交出私人物品集中看管',
        line: '「越是这种时候越要团结互信，程顾问以为如何？」',
        relationHint: '看似顾全大局，实则企图缴械众人并撞毁门锁现场',
      },
    ],
    choices: [
      '果断喝止撞门与缴械提议：采纳冷月凝的发现，用痕检放大镜先勘验吸烟室门缝机关线后再从气窗无损开锁（痕迹取证/不在场推演检定）',
      '顺水推舟盯着乔薇安现场验尸：开门后限定只有你与冷月凝在侧监督她检查死者瞳孔与酒杯残毒，顺带观察她出诊箱异样（微表情洞察/毒理物证检定）',
      '反将裴景行一军立下权威：当众驳回集中缴械漏洞，要求全员原地核对邀请函字迹与过去十分钟精确站位（盘问话术/微表情洞察检定）',
      '先与冷月凝建立私密调查同盟：借检查留声机发条铜线之机低声交换听力情报，锁定熄灯十秒内唯一移动过的脚步方向',
    ],
    choiceContexts: [
      '纯正本格名侦探开局，完美保住第一密室机械诡计铁证，令真凶销毁痕迹的企图落空。',
      '精准拿捏乔薇安软肋，既利用其医学技能查明真实死因，又掌握她的心虚把柄便于后续收编。',
      '在圆桌博弈首轮牢牢夺取全场最高清白公信度，并敏锐捕捉裴景行邀请函打字机崩口破绽。',
      '稳固孤岛最可靠的耳目盟友冷月凝，为接下来的黑夜巡防打下坚实信任基础。',
    ],
    selectionMode: 'single',
  },
};

const PRESET_10_SWORD_SECT = {
  id: 'sword-sect',
  index: 10,
  genreTag: '玄幻问道',
  genreCategory: 'xuanhuan-sword',
  icon: '🗡️',
  accentColor: '#60a5fa',
  badge: '百宗论剑 · 秘境争锋',
  title: '【玄幻问道】天渊剑冢：百宗论剑',
  subtitle: '热血宗门秘境争锋 · 根骨/悟性/剑意面板 · 宗门藏宝阁',
  episode: '第一幕 · 落魄北峰与九霄古剑鸣',
  edition: '热血玄幻天骄规则 v2.0',
  tagline: '三千年天渊剑冢重开，百宗天骄踏云争锋。谁言断剑不可鸣九霄？我有一缕不屈剑意，可斩日月星辰。',
  worldFramework: {
    worldId: 'sword-sect',
    worldTitle: '天渊剑冢：百宗论剑',
    genreTag: '玄幻问道',
    attributesSchema: [
      attr('bone_root', '先天根骨', 13, '决定经脉承载真元上限、肉身抗威压与剑体淬炼强度'),
      attr('comprehension', '参玄悟性', 14, '决定剑碑残招顿悟、破招推演与临阵突破境界的灵性'),
      attr('sword_intent', '无双剑意', 14, '决定出剑锋芒、万剑共鸣臣服度与斩碎心魔幻境的锐气'),
      attr('movement', '御风身法', 12, '决定飞剑遁速、凌空换位与秘境绝地闪转腾挪'),
      attr('providence', '秘境机缘', 11, '影响上古剑灵择主、古修传承触发与奇珍异宝现世'),
    ],
    vitalsSchema: [
      vital('hp', '真元气血', 105, 105, '战损耗尽将重伤坠台，可凭九转护心丹或剑魂秘仪逆天续命', true),
      vital('sword_qi', '本命剑意值', 85, 100, '随出剑交锋与问心蓄势攀升，满盈可斩出越阶破敌的惊天一剑'),
      vital('spirit_power', '神魂灵力', 80, 80, '驾驭飞剑法宝、开启护身剑罡与参悟古碑的神识源泉'),
    ],
    economyPreset: {
      currencyName: '宗门贡献玉',
      currencySymbol: '玉',
      startingBalance: 400,
      tokenName: '天渊剑冢试炼令',
      startingTokens: 2,
      shopName: '九霄剑宗 · 外峰藏宝阁',
      shopItems: [
        shopItem('swd-pill-qi', '紫霞回元剑丹', 'consumable', 'common', 80, '瞬间恢复 40 点神魂灵力与 20 点真元气血'),
        shopItem('swd-wine-edge', '醉剑仙烈阳烧', 'consumable', 'rare', 150, '豪饮一口剑气纵横，立即激增 35 点本命剑意值'),
        shopItem('swd-talisman-shield', '玄罡九重护身剑符', 'consumable', 'rare', 180, '捏碎化作九柄光剑环身，抵消一次致命重击'),
        shopItem('swd-blade-star', '陨星寒铁古剑胚', 'equipment', 'rare', 260, '虽未彻底开锋却重若千钧，剑意与正面拼剑检定 +2', {
          equipSlot: 'weapon',
          rollBonus: 2,
          targetSkills: ['heaven-slash', 'sword-soul'],
        }),
        shopItem('swd-pendant-jade', '清心悟道温玉佩', 'equipment', 'rare', 240, '加快神识运转并防备幻音夺魄，参玄悟碑与破幻检定 +2', {
          equipSlot: 'accessory',
          rollBonus: 2,
          targetSkills: ['stele-enlighten'],
        }),
        shopItem('swd-robe-crane', '鹤影流光剑袖衣', 'equipment', 'epic', 380, '御风无痕轻若鸿毛，身法追击与秘境夺宝检定 +3', {
          equipSlot: 'armor',
          rollBonus: 3,
          targetSkills: ['gale-step'],
        }),
        shopItem('swd-book-draw', '《拔剑术·一线天残谱》', 'skillbook', 'rare', 220, '剑未出鞘意已破敌的快剑秘传，参悟后 +1 技能点', {
          targetSkills: ['flash-draw'],
        }),
        shopItem('swd-book-forge', '《养剑葫芦蕴灵真诀》', 'skillbook', 'rare', 220, '以自身精气神温养本命古剑，使用后 +1 技能点', {
          targetSkills: ['sword-soul'],
        }),
        shopItem('swd-pack-scabbard', '剑冢外围拾获的封印古剑匣', 'mystery_pack', 'epic', 300, '以剑气冲开古封印盲盒，随机获得上古剑灵奇物卡、剑招神通卡或天骄命格卡'),
        shopItem('swd-revive-amber', '万年剑魄重塑仙珀', 'consumable', 'legendary', 750, '引天渊浩然剑气重凝魂魄躯体，令秘境陨落同门浴火重归'),
      ],
    },
    skillTreePreset: [
      skillCat('supreme-sword', '无上剑道杀伐', '⚔️', [
        ['flash-draw', '惊鸿拔剑斩', 'sword_intent', '蓄势于鞘、出剑如电，专破护体灵罡与繁复法术前摇', 'Lv.3 首轮先手出剑检定必获优势', 'Lv.5 一剑破万法，无视同阶对手一切防御法宝加成'],
        ['heaven-slash', '重剑破岳式', 'bone_root', '大巧不工以力破巧，正面对轰震裂敌方法器道心', 'Lv.3 正面拼招胜出时令敌方陷入破甲震退', 'Lv.5 可越一整个大境界硬撼强敌神通而不退半步'],
        ['myriad-control', '御剑分化千影', 'comprehension', '以神识同时御使多柄飞剑结成剑阵绞杀群敌', 'Lv.3 群体战与远程追击检定+2', 'Lv.5 万剑归宗齐鸣，单人可挡百名修士围攻'],
      ]),
      skillCat('sword-heart', '剑魄通灵与悟碑', '✨', [
        ['stele-enlighten', '残碑观想顿悟', 'comprehension', '从剑冢断碑与远古战痕中直接还原失传帝经剑意', 'Lv.3 参悟秘境古迹必获额外修为或技能感悟', 'Lv.5 当场领悟克制强敌功法的破招奥义'],
        ['sword-soul', '古剑器灵共鸣', 'sword_intent', '唤醒蒙尘神兵中的沉睡剑灵，达成心剑合一', 'Lv.3 佩剑装备检定加成额外+1', 'Lv.5 剑冢万千无主古剑见你自动俯首让路'],
        ['unyielding-will', '宁折不弯剑心', 'sword_intent', '面对圣地威压、退婚羞辱与大妖气势时剑意反涨', 'Lv.3 承受威压或逆境检定时总值+2', 'Lv.5 濒死绝境直接顿悟破境回满本命剑意'],
      ]),
      skillCat('secret-realm', '秘境夺宝与身法', '🌩️', [
        ['gale-step', '踏云追电步', 'movement', '咫尺天涯的剑修身法，抢先一步掠夺秘境核心仙珍', 'Lv.3 闪避与竞速夺宝检定获得优势', 'Lv.5 御剑破空瞬息百里，任何阵法困锁皆留不住你'],
        ['treasure-qi', '望气寻宝瞳', 'providence', '隔着禁制石壁看穿哪座剑丘下埋着真正的仙品道器', 'Lv.3 探索秘境战利品品质大幅提升', 'Lv.5 必能寻获天渊剑冢最深处的初代剑帝传承'],
        ['lightning-temper', '引雷淬体诀', 'bone_root', '借秘境天雷劫气锤炼剑骨，化雷霆为剑锋附魔', 'Lv.3 雷属性与肉身豁免检定+2', 'Lv.5 剑出自带九天紫雷麻痹邪修妖魔'],
      ]),
      skillCat('sect-fellowship', '北峰同门羁绊', '🏔️', [
        ['dual-sword-array', '两仪合璧剑阵', 'comprehension', '与同门师姐弟剑气交融互补破绽，威力倍增', 'Lv.3 同伴援护检定加值额外+1', 'Lv.5 合璧一击可直接击穿秘境守护巨兽弱点'],
        ['sect-prestige', '论剑台扬威', 'sword_intent', '以堂堂正正的碾压战绩折服各宗天骄，重振北峰声望', 'Lv.3 震慑挑衅者与招揽散修天骄检定+2', 'Lv.5 百宗年轻一代奉你为执牛耳盟主共抗魔劫'],
        ['campfire-wine', '篝火温酒磨剑', 'bone_root', '秘境休整时与同门共饮论剑，平复伤势凝聚向心力', 'Lv.3 营地休整全队额外恢复25点真元与剑意', 'Lv.5 解锁同门专属剑道护道誓言'],
      ]),
    ],
    cardsPreset: {
      identity: [
        cardDef('swd-id-disciple', 'identity', '北峰守剑一脉末代传人', 'epic', '守着只有三位弟子的落魄孤峰，剑骨却曾被神秘锈剑暗中洗礼三年', {
          passiveTrait: '无双剑意与古剑共鸣检定+2',
          bonusSkill: 'flash-draw',
          bonusCurrency: 100,
        }),
        cardDef('swd-id-prodigy', 'identity', '剑道重修的顿悟奇才', 'rare', '任何剑招看一遍便知其气机流转节点，专克花哨世家绝学', {
          passiveTrait: '参玄悟碑与破招检定+2',
          bonusSkill: 'stele-enlighten',
        }),
        cardDef('swd-id-body', 'identity', '先天雷罡剑体', 'rare', '筋骨强横堪比体修妖兽，重剑在手横扫八方', {
          passiveTrait: '正面硬撼与天雷淬体检定+2',
          bonusSkill: 'heaven-slash',
        }),
      ],
      ability: [
        cardDef('swd-ab-intent', 'ability', '剑鸣九霄·一念通天', 'epic', '本命剑意冲霄而起，本次出剑或悟道检定总值 +4', {
          rollBonus: 4,
        }),
        cardDef('swd-ab-insight', 'ability', '洞悉旧招三分破绽', 'rare', '看穿对手真元换气死角，本次检定获得【优势】', {
          advantage: true,
        }),
        cardDef('swd-ab-resonance', 'ability', '冢内万剑低鸣借势', 'common', '满山残剑为你助威压制敌胆，使本次检定 DC -3', {
          dcShift: -3,
        }),
      ],
      item: [
        cardDef('swd-it-rust', 'item', '北峰祖师祠堂不肯出鞘的锈铁剑', 'legendary', '看似凡铁斑驳，一旦饮足纯粹剑意便会褪尽铁锈显露帝兵真容'),
        cardDef('swd-it-map', 'item', '半卷兽皮天渊内冢剑眼图', 'rare', '标注着避开剑气风暴直抵太古剑池的三条捷径'),
        cardDef('swd-it-demon', 'item', '幽冥血剑残片', 'cursed', '握持入战立得检定+3狂暴杀力，但需以澄澈剑心压制嗜血杂念'),
      ],
    },
    directorOverrides: {
      revealStyle: 'gradual-iceberg',
      pacingSpeed: 4,
      difficultyTier: 'balanced',
      chaosLevel: 50,
      partyEcology: 'pure-coop',
      resurrectionLaw: 'mystic-revival',
      fogOfWar: { maskHiddenSecrets: true, maskExactAffinity: true },
      romanceAndParty: {
        romanceMode: 'free-organic',
        romanceWeight: 50,
        jealousyTension: 30,
        partyAutonomy: 80,
        campEventFreq: 2,
      },
      worldLore: {
        genre: '东方热血玄幻问道 · 宗门论剑与上古剑冢秘境争锋',
        powerTier: '凝元→御剑→剑丹→通玄剑尊（剑意品阶凌驾死板境界之上）',
        coreRules: '少年意气风发、快意破局！百宗天骄云集天渊剑冢，既有世家圣子的高傲打压，也有上古剑碑机缘与潜伏剑冢底层破封欲出的域外血魔暗流。',
        factionsText: '九霄剑宗落魄北峰、咄咄逼人的主峰天骄一脉、中州太白圣地论剑团、暗中窃取剑冢封印的幽冥魔教。',
        worldCrisisLevel: 60,
        customNotes: '燃向少年玄幻爽感，打脸逆袭与秘境寻宝、剑灵择主、同门护短并重。',
      },
      boss: {
        enabled: true,
        name: '幽冥戮仙剑魔 & 太白圣子·姬无夜',
        title: '勾结破封古剑魔企图独吞剑帝传承的双重强敌',
        archetype: 'rival',
        phases: 3,
        currentPhase: 1,
        powerScale: 1.25,
        doomClock: { label: '天渊剑池大阵崩解与百宗决战倒计时', value: 1, max: 7, note: '七轮秘境推进后剑池核心封印将彻底开启' },
        foreshadowing: 'high',
        allowWeaknessBreak: true,
        discoveredWeaknesses: [],
      },
    },
    blueprint: {
      corePremise: '九霄剑宗北峰因师尊失踪面临被主峰裁撤吞并之危，唯有在今日开启的「百宗天渊剑冢试炼」夺魁方能保住北峰道统。你背负祠堂那柄无人能拔出的锈铁古剑踏入秘境，却发现这场盛会背后竟藏着献祭百宗天骄破开剑魔封印的惊天阴谋。',
      centralConflict: '在百宗天骄围剿下为北峰正名夺取剑帝传承，并粉碎圣地叛徒与剑魔里应外合的灭世血祭。',
      routeBranches: [
        routeDef('route-tournament', '横扫天骄·一剑扬名线', '一路正面击溃各宗圣子剑首，以无敌姿态登顶天渊论剑榜首'),
        routeDef('route-heritage', '古碑悟道·帝剑择主线', '深入剑冢禁区参透九块太古残碑，唤醒锈铁剑真灵继承剑帝衣钵'),
        routeDef('route-alliance', '同仇敌忾·百宗护道线', '揭穿幽冥血祭阴谋，折服昔日竞争对手结成少年剑盟共斩剑魔'),
        routeDef('route-swordmate', '双剑凌云·红颜问道线', '与倾心相护的师姐/圣女共悟两仪剑意，携手问鼎大道之巅'),
      ],
      endings: [
        endingDef('true', '真结局', '万剑朝宗：重铸天渊封印的少年剑帝', '唤醒帝剑真灵、斩灭剑魔并夺下百宗论剑魁首', '漫天十万古剑齐向北峰新主俯首长鸣，北峰不仅保住了山门，更成为整座九州剑修仰望的至高圣地。', 15),
        endingDef('heroic', '王道结局', '北峰不倒：一剑惊艳九州的魁首荣光', '正面击败太白圣子夺冠，重振北峰声威', '主峰长老在山门前躬身奉回北峰剑印，你们师姐弟并肩立于孤峰云海，少年锋芒初露天下知。', 25),
        endingDef('bittersweet', '代价结局', '折剑封渊：化作镇魔石碑的绝唱', '以崩碎帝剑与百年修为为代价将失控剑魔重新钉死渊底', '秘境化险为夷，只是你腰间只剩半截空鞘，需携同伴浪迹红尘重铸下一缕全新剑意。', 10),
        endingDef('twist', '颠覆结局', '自立新宗：脱离九霄的逍遥剑盟', '看透宗门腐朽内斗，携北峰同门与剑冢群剑另辟浮空剑岛', '既然旧宗门容不下赤诚剑心，你们便直接拔走半座剑冢灵脉，于东海云端立下逍遥万代的新剑门。', 15),
        endingDef('bond', '羁绊结局', '琴剑合鸣：携手御风看遍九州万山', '与心仪同伴剑心交融达至巅峰并双剑夺魁', '论剑台尘埃落定之日，你们谢绝了长老虚位，一壶桃花酒、两道御剑虹光，自此天地广阔任双飞。', 25),
        endingDef('doom', '坏结局', '道统蒙尘：血染剑池的魔劫降世', '剑池封印被破且试炼落败导致北峰被废', '猩红魔气吞没了天渊秘境，残破的北峰牌匾在风雨中坠落山崖。', 10),
      ],
    },
  },
  startingPlayer: {
    name: '萧断云',
    role: '九霄剑宗·北峰大师兄',
    school: '九霄剑宗北峰',
    path: '拔剑快剑 / 古剑养灵',
    realm: '御剑境初期',
    quote: '北峰只剩三个人又如何？守住这一柄剑，便守得住整座山。',
    note: '背负北峰祠堂沉寂百年的锈铁古剑登临天渊入口，眼神清亮锋锐，誓为师门争一口气。',
    skills: ['惊鸿拔剑', '剑碑观想', '沉稳剑心'],
    abilities: [
      { id: 'ab-rust-hum', name: '锈剑低鸣', desc: '激发背上古剑一缕苍茫剑压，震慑宵小飞剑失控一瞬' },
      { id: 'ab-line-slash', name: '一线惊雷', desc: '极致凝练的拔剑突刺，专破花哨护身灵罩' },
    ],
    items: ['北峰祠堂锈铁古剑', '北峰掌峰青玉令', '紫霞回元丹×2'],
    initialSkillLevels: { 'flash-draw': 1, 'unyielding-will': 1 },
  },
  startingParty: [
    allyDef({
      id: 'ally-1',
      name: '慕容清雪',
      publicRole: '外冷内护短的北峰冰系剑修小师叔/师姐',
      school: '九霄剑宗北峰',
      path: '霜天雪舞剑 · 寒玉剑魄',
      faction: 'ally',
      quote: '主峰谁敢动北峰牌匾一寸，先问过我手中霜华剑答不答应。',
      note: '白衣胜雪气质清绝的北峰师姐，对外人冷若冰霜，却把仅剩的积蓄全换成了你的护身剑符。',
      skills: ['霜华剑阵', '寒气封脉', '两仪合击'],
      items: ['上品灵器「霜华剑」', '寒玉护心镜'],
      vitals: [
        vital('hp', '真元气血', 100, 100, '', true),
        vital('sword_qi', '本命剑意值', 90, 100, ''),
        vital('spirit_power', '神魂灵力', 85, 85, ''),
      ],
      affinity: 40,
      trust: 55,
      stage: '在意',
      attitudeHint: '态度：清冷护短，把振兴北峰与你的安危看得比性命更重',
      assistBonus: 2,
      memories: ['入冢前夜在北峰崖顶亲手替你重新缠好了防滑剑柄绳'],
      secrets: [
        {
          category: 'past',
          hint: '太白圣地长老见到她施展剑招时曾露出惊疑神色，她却冷着脸避开了视线。',
          truth: '她本是中州皇族慕容氏不愿联姻太白圣子而自废世家姓氏逃出的明珠，此次入冢必将直面昔日婚约对象的刁难。',
        },
      ],
    }),
    allyDef({
      id: 'ally-2',
      name: '唐小鲤',
      publicRole: '天生剑灵亲和体质的北峰小师妹',
      school: '九霄剑宗北峰',
      path: '万宝通灵 · 阵符辅助',
      faction: 'ally',
      quote: '大师兄快听！前面那座断剑丘底下有个老爷爷剑灵在喊痛，我们去帮它拔掉黑钉子好不好！',
      note: '腰间挂满叮当响小剑穗的活泼小师妹，虽然正面斗剑力气不大，却能听懂秘境一切无主残剑的心声。',
      skills: ['剑灵倾听', '御风剑符', '寻宝直觉'],
      items: ['装满灵果的小乾坤袋', '七彩养剑穗'],
      vitals: [
        vital('hp', '真元气血', 88, 88, '', true),
        vital('sword_qi', '本命剑意值', 75, 100, ''),
        vital('spirit_power', '神魂灵力', 92, 92, ''),
      ],
      affinity: 36,
      trust: 50,
      stage: '熟稔',
      attitudeHint: '态度：崇拜信赖大师兄的开心果，秘境寻宝人形雷达',
      assistBonus: 1,
      memories: ['把省下来的三枚宗门贡献玉偷偷塞进你行囊让你买丹药'],
      secrets: [
        {
          category: 'identity',
          hint: '每次你背上的锈铁古剑微颤时，也只有她能安然伸手摸剑鞘而不被割伤。',
          truth: '她身具千年罕见的「先天剑匣灵胎」，是开启天渊内冢太古剑池禁制唯一不受排斥的钥匙体质。',
        },
      ],
    }),
    allyDef({
      id: 'ally-3',
      name: '谢孤鸿',
      publicRole: '提着酒葫芦独来独往的散修狂剑客',
      school: '塞北无门派散修',
      path: '醉狂重剑 · 豪侠意气',
      faction: 'neutral-recruitable',
      quote: '哈哈哈，圣地那些绣花枕头看着就倒胃口！北峰的兄弟，敢不敢跟谢某比比谁先劈开这道剑气瀑布？',
      note: '衣衫半旧却剑气凛冽的潇洒散修青年，最看不惯大宗门仗势欺人，只要对脾气便能结为生死之交。',
      skills: ['狂风重剑', '拼酒斗气', '破阵强攻'],
      items: ['缺口门板巨剑', '塞北烈酒大葫芦'],
      vitals: [
        vital('hp', '真元气血', 115, 115, '', true),
        vital('sword_qi', '本命剑意值', 88, 100, ''),
        vital('spirit_power', '神魂灵力', 72, 72, ''),
      ],
      affinity: 22,
      trust: 30,
      stage: '初识',
      attitudeHint: '态度：欣赏你的骨气，若能堂堂正正露一手真剑意便可拉拢同行',
      assistBonus: 2,
      memories: ['在山门外替北峰嘲讽了仗势插队的主峰弟子一句'],
      secrets: [
        {
          category: 'motive',
          hint: '他暗中一直在搜寻刻有乌鸦魔纹的黑色断剑残迹。',
          truth: '他师父三年前死于幽冥魔教潜伏在正道高层的内奸暗算，他孤身入冢正是为了揪出与剑魔勾结的正道败类。',
        },
      ],
    }),
  ],
  startingClues: [
    {
      id: 'clue-01',
      title: '天渊外冢入口的试剑天梯碑',
      detail: '踏上九层剑压石阶不跪者可引动古碑赐下一缕太古剑气；主峰弟子正故意堵在第三阶阻拦小宗门与北峰入内。',
      status: '眼前争锋',
      foundAt: '天渊剑冢青铜巨门前',
    },
  ],
  openingScene: {
    id: 'swd-act1-opening',
    act: '第一幕 · 剑门争锋',
    title: '青铜剑门前的刁难与古剑初鸣',
    state: '进行中',
    summary: '百宗飞舟悬满天渊云海，主峰执剑弟子故意横剑封住试剑天梯入口羞辱北峰无人，而你背上的锈铁古剑此刻正与秘境深处传来的苍茫剑鸣遥相呼应！',
    goal: '立威破开主峰弟子的拦路刁难踏入天渊外冢，并决定首轮争夺古碑传承还是救援受损剑灵。',
    context: [
      '【GM 场面】万丈天渊之上罡风猎猎，高达百丈的太古青铜剑门缓缓洞开，门内残剑如林、霞光万道。百宗天骄化作流光争先恐后掠向入口的「九层试剑天梯」，然而九霄剑宗主峰首徒赵凌霄却带着四名御剑境弟子横列第三阶，剑气化作屏障将你们北峰三人硬生生拦在门外，引来四周各宗看客低声嗤笑。恰在此时，天渊深处嗡然传出一声苍凉剑啸，你背上沉寂多年的锈铁古剑竟在鞘中铮然震颤！',
      '【慕容清雪 · 眸凝寒霜踏前一步，霜华剑瞬凝三尺冰莲直指主峰屏障】「赵凌霄，剑冢开启百宗凭本事入内，你主峰扣下北峰试炼丹药便罢，如今还敢当着九州同道的面拦同门路？断云，不必留手，我们直接破障上去！」',
      '【唐小鲤 · 气鼓鼓地握紧小拳头，忽然侧耳贴近天梯右侧一块布满裂纹的无字断碑】「大师兄师姐等等！右边那块没人要的破石碑里头藏着一道好温柔的剑气在朝大师兄招手呢，而且从碑后剑风峡好像能直接抄近道抢在所有人前头！」',
      '【谢孤鸿 · 仰头灌了一大口烈酒坐在青铜门柱上大笑拍掌】「痛快！堂堂九霄主峰就只会以多欺少拦自家师弟？萧兄弟，你要是单剑破了这姓赵的乌龟壳，谢某这壶十年烈阳烧外加一条内冢魔踪情报当场奉送！」',
    ].join('\n\n'),
    partyBeats: [
      {
        actorId: 'ally-1',
        name: '慕容清雪',
        mood: '清傲护短',
        action: '寒玉剑气在脚下凝成霜纹，随时准备与你双剑合璧正面轰碎主峰剑障',
        line: '「今日便让百宗看看，北峰的剑究竟有没有断！」',
        relationHint: '战意凛然，愿与你并肩打出北峰威风',
      },
      {
        actorId: 'ally-2',
        name: '唐小鲤',
        mood: '灵机一动',
        action: '拉了拉你的衣袖悄悄指向右侧无人问津的裂纹古碑与黑钉痕迹',
        line: '「大师兄，那块古碑上的裂痕和你背上锈剑的纹路一模一样呀！」',
        relationHint: '天生剑灵感应发现了全场天骄都错过的太古机缘',
      },
      {
        actorId: 'ally-3',
        name: '谢孤鸿',
        mood: '豪迈观战',
        action: '单手按着门板巨剑，目光灼灼期待你展现真正的剑道锋芒',
        line: '「出剑吧萧兄，若那四条杂鱼敢围攻，谢某帮你接下旁边三个！」',
        relationHint: '只要你展露过硬剑意便会豪爽结交入伙',
      },
    ],
    choices: [
      '一剑立威正名：按住锈铁剑柄引动一缕本命剑意，与慕容清雪合璧斩碎赵凌霄剑障强势踏上九层天梯顶（无双剑意/惊鸿拔剑检定）',
      '剑走偏锋夺头筹：听从唐小鲤灵觉指引按向右侧裂纹无字碑，引共鸣吞吸太古剑气并借近道率先掠入剑冢核心（参玄悟性/残碑顿悟检定）',
      '豪饮结盟共破关：凌空接住谢孤鸿抛来的烈酒一饮而尽，两人重剑快剑联手横扫拦路宵小交换内冢魔踪情报（先天根骨/论剑扬威检定）',
      '借试剑天梯威压反杀：故意引赵凌霄踏上第六层高压石阶，借太古剑压反噬令其当众出丑跌落山门（御风身法/参玄悟性检定）',
    ],
    choiceContexts: [
      '最酣畅淋漓的王道打脸开局，当着百宗面扬威立万，大幅提升慕容清雪默契与本命剑意值。',
      '机缘悟道流开局，抢先唤醒锈铁古剑第一层封印并拿走天梯隐藏馈赠，推进帝剑真结局线。',
      '迅速将强力散修盟友谢孤鸿拉入队伍，并提前获知幽冥魔教潜伏内奸的重要暗线。',
      '智勇双全的四两拨千斤破局法，不费吹灰之力粉碎刁难还能缴获对方遗落的贡献玉袋。',
    ],
    selectionMode: 'single',
  },
};

const PRESET_11_SPACE_OPERA = {
  id: 'space-opera',
  index: 11,
  genreTag: '星际歌剧',
  genreCategory: 'space-opera',
  icon: '🚀',
  accentColor: '#38bdf8',
  badge: '深空星舰 · 先驱遗迹',
  title: '【星际歌剧】群星远航号：深空遗迹',
  subtitle: '星舰指挥与异星文明 · 护盾/跃迁能源/科研面板 · 星港军火舱',
  episode: '第一航段 · 猎户旋臂边缘的戴森残环',
  edition: '星联深空舰长规则 v2.0',
  tagline: '当曲率引擎在未知星云熄火，舷窗外浮现横跨三百万公里的远古环形巨构——全舰三百船员的命运皆系于舰长席的一道口令。',
  worldFramework: {
    worldId: 'space-opera',
    worldTitle: '群星远航号：深空遗迹',
    genreTag: '星际歌剧',
    attributesSchema: [
      attr('command', '星舰战术', 14, '决定舰队齐射调度、偏导护盾分配与危机时刻舰桥决断'),
      attr('xeno_sci', '先驱科研', 13, '决定高等遗迹科技解析、引力波扫描与超光速曲率调谐'),
      attr('diplomacy', '异星外交', 12, '决定第一类接触破译、星际议会博弈与太空海盗招安威慑'),
      attr('eva_pilot', '零重机动', 12, '决定穿梭机极限穿行、动力甲舱外登陆与轨道空战'),
      attr('psionics', '亚空间直觉', 11, '决定超维航道感知、心灵共鸣遗物交互与空间风暴预警'),
    ],
    vitalsSchema: [
      vital('hull_shield', '护盾与装甲完整度', 100, 100, '代表旗舰与登陆队护盾余量，个人阵亡可由医疗克隆舱凭意识矩阵复活', true),
      vital('warp_fuel', '反物质跃迁能源', 80, 100, '驱动主炮充能、紧急短距折跃与深空维生系统的战略能源'),
      vital('morale_sync', '舰桥士气与科研同步', 85, 100, '高昂士气令全舰轮机与火控效率倍增，跌落将引发舱段混乱'),
    ],
    economyPreset: {
      currencyName: '星联信用点',
      currencySymbol: 'CR',
      startingBalance: 900,
      tokenName: '浓缩反物质燃料棒',
      startingTokens: 2,
      shopName: '群星远航号 · 三号军需打印与星港补给舱',
      shopItems: [
        shopItem('spc-shield-cell', '高能偏导护盾电池组', 'consumable', 'common', 140, '瞬间过载回充 40 点护盾与装甲完整度'),
        shopItem('spc-deuterium-pack', '氦三聚变应急燃料匣', 'consumable', 'common', 150, '注入反应堆恢复 35 点反物质跃迁能源'),
        shopItem('spc-probe-swarm', '深空量子测绘探针组', 'consumable', 'rare', 260, '无损扫清一片未知星域迷雾并提升 25 点科研同步'),
        shopItem('spc-rifle-plasma', '星联制式相位脉冲步枪', 'equipment', 'rare', 380, '真空零后坐力高能光束，舱外登陆交火检定 +2', {
          equipSlot: 'weapon',
          rollBonus: 2,
          targetSkills: ['eva-assault', 'fleet-barrage'],
        }),
        shopItem('spc-suit-exo', '天鹅座重装引力外骨骼', 'equipment', 'rare', 420, '自带磁力靴与微型维生盾，零重机动与遗迹探索检定 +2', {
          equipSlot: 'armor',
          rollBonus: 2,
          targetSkills: ['zero-g-pilot'],
        }),
        shopItem('spc-omni-scanner', '先驱光谱全息解算仪', 'equipment', 'epic', 580, '实时翻译远古几何铭文，先驱科研与异星外交检定 +3', {
          equipSlot: 'accessory',
          rollBonus: 3,
          targetSkills: ['relic-decode', 'first-contact'],
        }),
        shopItem('spc-book-tactics', '《新星海战史·引力弹弓战术》', 'skillbook', 'rare', 320, '传奇舰队元帅指挥实录，研读后 +1 技能点', {
          targetSkills: ['fleet-barrage'],
        }),
        shopItem('spc-book-warp', '《亚空间潮汐航行导论》', 'skillbook', 'rare', 320, '掌握无信标盲跳绝技，使用后 +1 技能点', {
          targetSkills: ['warp-jump'],
        }),
        shopItem('spc-pack-capsule', '打捞上来的先驱静滞盲盒舱', 'mystery_pack', 'epic', 460, '解除力场锁随机开出远古奇物卡、星舰战术卡或异星特使身份契约'),
        shopItem('spc-medbay-clone', '医疗舱量子记忆重构许可', 'consumable', 'legendary', 1100, '在旗舰量子医疗舱完美复活一名在舱外任务中牺牲的船员'),
      ],
    },
    skillTreePreset: [
      skillCat('bridge-command', '星舰火控与舰桥统帅', '🛸', [
        ['fleet-barrage', '主炮齐射与护盾偏导', 'command', '精准调配电弧主炮与弦侧护盾扇区，以弱胜强击穿敌舰核心', 'Lv.3 太空舰战检定获得优势', 'Lv.5 锁定敌舰反应堆一发入魂瘫痪旗舰'],
        ['warp-jump', '战术微曲率折跃', 'psionics', '在引力井边缘执行高危短距跳帮或绝境闪避主炮光束', 'Lv.3 折跃消耗跃迁能源降低30%', 'Lv.5 实现贴脸折跃突袭敌方舰队盲区'],
        ['crew-inspire', '舰长全频段演说', 'command', '在警报红光闪烁的舰桥稳定军心，激发全员超常发挥', 'Lv.3 全舰协同检定援护加值+1', 'Lv.5 绝境反击轮自动恢复30点护盾与士气'],
      ]),
      skillCat('precursor-tech', '先驱遗迹与深空科研', '🔭', [
        ['relic-decode', '先驱戴森矩阵破译', 'xeno_sci', '唤醒沉睡亿万年的恒星级熔炉、星门与哨兵协议', 'Lv.3 遗迹科技检定+2且免受自动防卫塔敌视', 'Lv.5 接管一段先驱戴森环轨道炮作为己方火力'],
        ['anomaly-scan', '引力奇点测绘', 'xeno_sci', '利用黑洞吸积盘、脉冲星辐射屏蔽敌方雷达或采集暗物质', 'Lv.3 每次星系扫描额外产出反物质能源或信用点', 'Lv.5 提前洞穿维度折叠中埋伏的机械虫群'],
        ['ai-overclock', '舰载量子AI超频', 'xeno_sci', '与舰载主脑深度并网推演万种弹道与破译密码', 'Lv.3 电子战与防火墙反入侵检定+3', 'Lv.5 反客为主夺取敌方无人舰队控制权'],
      ]),
      skillCat('eva-boarding', '穿梭机与舱外登陆', '👨‍🚀', [
        ['zero-g-pilot', '碎石带极限穿行', 'eva_pilot', '驾驶登陆穿梭机在高速碰撞的小行星带与残骸缝隙中起舞', 'Lv.3 驾驶与规避防空火网检定获得优势', 'Lv.5 单机切入巨型母舰散热管道直捣核心'],
        ['eva-assault', '零重力磁靴突击', 'eva_pilot', '在失重遗迹走廊与真空船壳表面展开三维立体特种作战', 'Lv.3 舱外枪械与爆破检定+2', 'Lv.5 无损夺取敌方完整护卫舰编入远航船团'],
        ['field-seal', '船体破损紧急封堵', 'command', '在失压爆炸瞬间架设力场隔板并抢救暴露真空的同伴', 'Lv.3 损管抢修检定恢复双倍护盾完整度', 'Lv.5 绝不发生弹药库殉爆等致命连锁故障'],
      ]),
      skillCat('galactic-accord', '星海文明与外交', '🌌', [
        ['first-contact', '异星语言心灵破冰', 'diplomacy', '跨越硅基、能量体与古老帝国的思维鸿沟建立和平盟约', 'Lv.3 第一类接触与和平谈判检定获得优势', 'Lv.5 感化高等守护者文明赠予星门最高通行权'],
        ['corsair-parley', '自由星港黑市威望', 'diplomacy', '在无法地带小行星酒馆周旋于走私客与赏金公会之间', 'Lv.3 星港军火补给采购享八五折', 'Lv.5 可雇佣整支私掠船队在决战侧翼奇袭'],
        ['void-empathy', '亚空间灯塔共鸣', 'psionics', '倾听群星回响，在茫茫深空锁定失联殖民船的微弱呼救', 'Lv.3 搜救与导航检定+2', 'Lv.5 在同伴心灵间建立跨越光年的实时感应链'],
      ]),
    ],
    cardsPreset: {
      identity: [
        cardDef('spc-id-captain', 'identity', '星联最年轻的探索级星舰舰长', 'epic', '曾驾驶受损护卫舰穿越超新星冲击波救出整座科研站', {
          passiveTrait: '星舰战术与舰桥威信检定+2',
          bonusSkill: 'fleet-barrage',
          bonusCurrency: 200,
        }),
        cardDef('spc-id-xenologist', 'identity', '先驱考古学首席领航官', 'rare', '脑中熟记十七种灭绝星际文明的几何星图坐标', {
          passiveTrait: '先驱科研与第一类接触检定+2',
          bonusSkill: 'relic-decode',
        }),
        cardDef('spc-id-ace', 'identity', '猎户边境王牌穿梭机飞行员', 'rare', '只要还有一台推进器喷口工作就能把船平安降落在针尖上', {
          passiveTrait: '零重机动与极限闪避检定+2',
          bonusSkill: 'zero-g-pilot',
        }),
      ],
      ability: [
        cardDef('spc-ab-shield', 'ability', '「全功率转入前偏导护盾！」', 'rare', '主轮机轰鸣增压，本次舰战或抗压检定获得【优势】', {
          advantage: true,
        }),
        cardDef('spc-ab-slingshot', 'ability', '脉冲星引力弹弓神级机动', 'epic', '算无遗策的轨道奇迹，本次检定总值 +4', {
          rollBonus: 4,
        }),
        cardDef('spc-ab-hail', 'ability', '发送先驱黄金和平频段码', 'common', '古老识别码令防卫系统迟疑，使本次接触或潜入 DC -3', {
          dcShift: -3,
        }),
      ],
      item: [
        cardDef('spc-it-cube', 'item', '悬浮自转的先驱十二面星图核', 'legendary', '展开后投射出银河系中心一座从未被星联记载的「火种圣殿」跳跃坐标'),
        cardDef('spc-it-drone', 'item', '球形全息维修伴侣机器人「小丸」', 'rare', '能在真空船壳外自动焊接装甲裂口并发出可爱的电子口哨音'),
        cardDef('spc-it-signal', 'item', '三百年前失踪地球殖民船的黑匣子', 'epic', '里面录着人类先驱舰队与戴森环建造者立下的古老契约真相'),
      ],
    },
    directorOverrides: {
      revealStyle: 'open-sandbox',
      pacingSpeed: 3,
      difficultyTier: 'balanced',
      chaosLevel: 50,
      partyEcology: 'pure-coop',
      resurrectionLaw: 'hub-exchange-revive',
      fogOfWar: { maskHiddenSecrets: true, maskExactAffinity: true },
      romanceAndParty: {
        romanceMode: 'free-organic',
        romanceWeight: 50,
        jealousyTension: 25,
        partyAutonomy: 80,
        campEventFreq: 2,
      },
      worldLore: {
        genre: '浪漫硬核兼具的太空歌剧 · 星舰舰桥群像与远古戴森环探索',
        powerTier: '反物质曲率探索舰「群星远航号」vs 铁幕星际霸权舰队 & 吞星机械肃正蜂群',
        coreRules: '舰桥决策与舱外登陆小队双线交织；旗舰拥有第三代量子医疗重构舱，登陆阵亡的船员可在返舰后消耗信用点与反物质配额载入意识矩阵复苏。',
        factionsText: '星联科学探索总署、群星远航号船员团、企图独占遗迹武器的「天鹰军事财团特混舰队」、戴森环休眠守护者。',
        worldCrisisLevel: 65,
        customNotes: '宏大宇宙奇观浪漫感（双星日出、星云极光、古老巨构）与舰桥伙伴唇齿相依的黄金年代科幻魅力。',
      },
      boss: {
        enabled: true,
        name: '肃正协议母舰·「恒星吞噬者」九号节点',
        title: '被财团鲁莽炮击惊醒的先驱机械清道夫旗舰',
        archetype: 'calamity',
        phases: 3,
        currentPhase: 1,
        powerScale: 1.3,
        doomClock: { label: '戴森残环恒星耀斑引爆倒计时', value: 1, max: 7, note: '满格时失控的先驱聚光镜将蒸发整个扇区星域' },
        foreshadowing: 'high',
        allowWeaknessBreak: true,
        discoveredWeaknesses: [],
      },
    },
    blueprint: {
      corePremise: '科考旗舰「群星远航号」循着三百年前失踪人类先驱船的求救脉冲跳入未测绘的青蓝双星系，发现了一座断裂却仍在运转的巨型戴森残环。然而尾随而来的天鹰财团武装巡洋舰正企图强行炸开遗迹中枢，一场关乎银河文明存亡与星海理想的壮阔航程就此启航。',
      centralConflict: '阻止军事财团鲁莽触发先驱灭世防卫协议，解开三百年前失踪殖民船的命运，并为全银河带回和平共享的星门火种。',
      routeBranches: [
        routeDef('route-science', '群星解码·先驱火种线', '深入戴森环零重力控制圣殿，以智慧与善意通过先驱AI的文明试炼'),
        routeDef('route-armada', '星海怒涛·舰队决战线', '利用小行星带与脉冲星磁场以弱胜强，正面击溃财团巡洋舰与机械母舰'),
        routeDef('route-diplomacy', '银河同盟·异星共生线', '唤醒并联合同样被困环区的异星流亡船团，缔结跨越种族的星海新约'),
        routeDef('route-starlight', '观景穹顶·深空恋曲线', '在亿万光年外的星云极光下与舰桥挚友许下共航宇宙尽头的誓言'),
      ],
      endings: [
        endingDef('true', '真结局', '群星开门：照亮全银河的超维星门', '通过先驱文明试炼、平息肃正危机并公开共享星门网络', '戴森残环重燃温和的蔚蓝恒星光辉，群星远航号的名字化作人类迈入高等星海纪元的永恒丰碑。', 15),
        endingDef('heroic', '王道结局', '远航凯旋：满载失落同胞归港的英雄舰', '救出静滞舱内沉睡三百年的先驱殖民者并击退追兵安全折跃归航', '地球轨道星港点亮万盏迎归航灯，三百年的漫长漂流终于在你们护航下抵达故乡。', 25),
        endingDef('bittersweet', '代价结局', '折断曲率翼：守望边疆的孤星灯塔', '为封死机械蜂群跃迁通道，主动炸毁返程星门驻守边疆星域', '虽然暂时回不去繁华内环星区，但群星远航号在这片新疆域扎下根来，成了守护银河边陲的第一座自由前哨。', 15),
        endingDef('twist', '颠覆结局', '无垠远征：驶向河外星系的自由方舟', '拒绝将先驱技术交给腐败议会或财团，率全舰船员启动跨星系大跃迁', '你们把官僚与战火统统甩在仙女座背后的星尘里，去往从未有人类踏足过的真正未知深空。', 15),
        endingDef('bond', '羁绊结局', '双星伴航：舰桥与余生的第一大副', '与核心船员好感信赖满溢，在星云观景穹顶下交换星联指环', '无论是超新星爆发还是平静巡航，舰长席右后方半步永远站着最懂你每一个眼神的那个人。', 20),
        endingDef('doom', '坏结局', '恒星余烬：漂浮于碎石带的静默残骸', '耀斑倒计时归零或旗舰护盾装甲彻底解体', '刺目的恒星风暴席卷星系，唯有自动求救信标仍在寂静真空中重复着最后的航行日志。', 10),
      ],
    },
  },
  startingPlayer: {
    name: '林恩·星澜',
    role: '探索级星舰「群星远航号」代理舰长',
    school: '星联深空探索总署',
    path: '星舰指挥 / 先驱科技研究',
    realm: '少校舰长',
    quote: '我们跨越光年而来，不是为了在群星间复制旧世界的贪婪，而是为了回答那声呼唤。',
    note: '身着深蓝滚金边星联舰长制服立于全息星图台前，刚刚下令全舰退出超光速曲率泡。',
    skills: ['舰队战术调度', '引力波测绘', '第一类接触'],
    abilities: [
      { id: 'ab-red-alert', name: '战术偏导指令', desc: '即时重分配舰船护盾与主炮功率应对突发威胁' },
      { id: 'ab-star-read', name: '深空星图推演', desc: '从异常引力读数中锁定隐藏航道与遗迹入口' },
    ],
    items: ['星联舰长授权密钥', '相位脉冲配枪', '全息腕式星图仪'],
    initialSkillLevels: { 'fleet-barrage': 1, 'relic-decode': 1 },
  },
  startingParty: [
    allyDef({
      id: 'ally-1',
      name: '艾莉亚·诺瓦',
      publicRole: '半灵能星灵混血首席科学官兼大副',
      school: '天狼星高等科学院',
      path: '先驱铭文破译 · 亚空间感应',
      faction: 'ally',
      quote: '舰长，戴森环第三扇区发出的不是杂音……那是一首用质数频率谱写的求救摇篮曲。',
      note: '拥有银蓝星屑般瞳孔的优雅女大副，理性博学，唯独在面对远古文明遗迹时会露出少女般的惊叹微光。',
      skills: ['先驱语法解析', '亚空间感知', '量子模拟'],
      items: ['高维晶体记录仪', '科学官多频扫描棒'],
      vitals: [
        vital('hull_shield', '护盾与装甲完整度', 90, 90, '', true),
        vital('warp_fuel', '反物质跃迁能源', 85, 100, ''),
        vital('morale_sync', '舰桥士气与科研同步', 92, 100, ''),
      ],
      affinity: 36,
      trust: 52,
      stage: '在意',
      attitudeHint: '态度：全舰最默契的左膀右臂，与你在观景台有过无数次深夜观星长谈',
      assistBonus: 2,
      memories: ['前任老舰长负伤休养时，是她力排众议支持你接任代理舰长之位'],
      secrets: [
        {
          category: 'identity',
          hint: '戴森残环的主控信标亮起瞬间，她额角灵能水晶竟自发浮现出与之呼应的古老金色几何纹。',
          truth: '她的母族星灵一脉实为亿万年前戴森环建造者留下的守望后裔，她的基因波长可直接激活遗迹核心，但也可能被遗迹系统挽留成为新一代永恒守门人。',
        },
      ],
    }),
    allyDef({
      id: 'ally-2',
      name: '凯茜·雷诺兹',
      publicRole: '王牌穿梭机机长兼陆战突击队长',
      school: '猎户边境防卫军',
      path: '王牌空战 · 外骨骼突击',
      faction: 'ally',
      quote: '机库一号穿梭机引擎热好啦！不管是钻陨石缝还是去财团战舰脸上贴嘲讽，随时等您翻牌！',
      note: '把飞行夹克系在腰间的飒爽红发女飞行员，驾驶技术狂野精准，是每次高危舱外登陆的第一尖刀。',
      skills: ['极限穿梭驾驶', '零重重火器', '跳帮爆破'],
      items: ['定制磁轨步枪', '幸运骰子飞行挂坠'],
      vitals: [
        vital('hull_shield', '护盾与装甲完整度', 105, 105, '', true),
        vital('warp_fuel', '反物质跃迁能源', 80, 100, ''),
        vital('morale_sync', '舰桥士气与科研同步', 88, 100, ''),
      ],
      affinity: 34,
      trust: 46,
      stage: '熟稔',
      attitudeHint: '态度：热烈直爽，敢把命交给你指挥的王牌尖兵',
      assistBonus: 2,
      memories: ['你曾亲自驾机冲入离子风暴把她故障熄火的侦查机拖回母舰'],
      secrets: [
        {
          category: 'past',
          hint: '雷达识别出尾随者是「天鹰财团黑曜石号巡洋舰」时，她冷笑着咬碎了嘴里的薄荷糖。',
          truth: '黑曜石号舰长正是当年在边境谎报军情害她原属飞行中队背锅解散的旧上司，她憋着一口气要在深空堂堂正正打爆对方的火控雷达。',
        },
      ],
    }),
    allyDef({
      id: 'ally-3',
      name: '「棱镜-7」',
      publicRole: '拥有独立冷幽默人格的仿生轮机长',
      school: '群星远航号主轮机舱',
      path: '电子接管 · 反应堆超频',
      faction: 'ally',
      quote: '友情提示舰长：若将曲率核心超频至130%，我们有91.4%概率甩开追兵，以及8.6%概率变成双星系第三颗小太阳。',
      note: '搭载钛合金精密躯体与毒舌绅士语音包的战术仿生人，对群星远航号的每一颗螺丝钉都视若珍宝。',
      skills: ['反物质炉超频', '网络安全防卫', '真空损管作业'],
      items: ['等离子焊枪机械臂', '星联最高加密协议库'],
      vitals: [
        vital('hull_shield', '护盾与装甲完整度', 110, 110, '', true),
        vital('warp_fuel', '反物质跃迁能源', 95, 100, ''),
        vital('morale_sync', '舰桥士气与科研同步', 85, 100, ''),
      ],
      affinity: 28,
      trust: 48,
      stage: '熟稔',
      attitudeHint: '态度：毒舌但绝对可靠的舰船大管家',
      assistBonus: 1,
      memories: ['你拒绝了总部格式化他独立记忆模块的例行指令，被他写入最高优先级感激扇区'],
      secrets: [
        {
          category: 'motive',
          hint: '他的底层黑匣子存有一段连星联总署都未加密备案的三百年前语音密钥。',
          truth: '前任老舰长暗中赋予他一项最高密令：一旦确认三百年前失踪殖民船与星联高层掩盖的丑闻有关，由你这位新舰长决定是否向全人类广播真相。',
        },
      ],
    }),
  ],
  startingClues: [
    {
      id: 'clue-01',
      title: '卡在戴森环裂缝中的人类古殖民船「黎明方舟号」',
      detail: '长程望远镜捕捉到三百年前失踪的黎明方舟号完好嵌在戴森环三号船坞力场内，船上维生信标竟然还有微弱脉动！',
      status: '主线目标',
      foundAt: '青蓝双星系轨道',
    },
  ],
  openingScene: {
    id: 'spc-act1-opening',
    act: '第一幕 · 双星破晓',
    title: '巨环阴影下的曲率尾迹警报',
    state: '进行中',
    summary: '群星远航号刚刚滑入壮丽绝伦的远古戴森残环轨道，后方亚空间却骤然撕裂——天鹰军事财团的重装巡洋舰「黑曜石号」强行尾随跃出，并蛮横发来最后通牒要求你们交出三号船坞探测权，同时两枚鱼雷已悄然预热！',
    goal: '在财团巡洋舰开火与戴森环防卫阵列苏醒之间做出第一道舰长决断，抢占黎明方舟号所在船坞先机。',
    context: [
      '【GM 场面】蔚蓝色的曲率涟漪散去，群星远航号舰桥巨大的全景装甲舷窗外，一幅令所有人为之屏息的宇宙画卷轰然铺开——青白双子恒星的光芒穿过横跨百万公里的青铜色远古戴森残环，如神明指环般悬浮在绚烂星云之中。然而赞叹尚未落下，舰桥战术台骤然亮起刺目橙红警报！后方十万公里处亚空间裂口强行撑开，天鹰财团涂着黑金鹰徽的武装巡洋舰「黑曜石号」悍然现身，公频广播传来对方傲慢的警告：『科考船立刻关闭引擎让出遗迹航道，否则视同妨碍财团资产回收！』',
      '【艾莉亚·诺瓦 · 指尖在全息星图上飞速划出三条引力轨道，银蓝眼眸沉静而急切】「舰长！黑曜石号的主炮正在借干扰波掩护偷偷充能，他们根本没打算放活口回星联报信！但我刚破译出戴森环外围有一层休眠的引力折射雾，只要对准质数频率发射谐振脉冲就能打开一条仅供一艘船穿入内环船坞的暗门！」',
      '【凯茜·雷诺兹 · 一拳砸在通讯扶手上，戴好飞行头盔转身敬礼】「老冤家送上门了！舰长，给我一个中队的EMP诱饵弹和一号穿梭机，我带突击队借陨石带掩护直接先一步登进那艘三百年前的黎明方舟号，绝不让财团狗腿子碰前辈遗物一根指头！」',
      '【棱镜-7 · 机械复眼闪过一串高速跳动的蓝光参数】「战术评估：正面对轰胜率22%，若利用双星日冕磁暴做引力弹弓侧滑机动，我有把握让对方首轮鱼雷全部射偏并反锁其火控雷达七十秒——请舰长下达航向指令。」',
    ].join('\n\n'),
    partyBeats: [
      {
        actorId: 'ally-1',
        name: '艾莉亚·诺瓦',
        mood: '专注果决',
        action: '将质数谐振波段锁定在主发射阵列上，等待你的最终授权手势',
        line: '「相信我的破译，舰长——戴森环在欢迎科考者，而不是掠夺者。」',
        relationHint: '与你高度心意相通，愿以自身灵能连接先驱谐振频段',
      },
      {
        actorId: 'ally-2',
        name: '凯茜·雷诺兹',
        mood: '战意高昂',
        action: '已经跨上通往机库升降梯的踏板，握着磁轨步枪回头等你的出击令',
        line: '「只要母舰替我吸引三十秒火力，我保证把黎明方舟号的大门给您敲开！」',
        relationHint: '请战心切，渴望在宿敌面前打出一场漂亮突袭',
      },
      {
        actorId: 'ally-3',
        name: '「棱镜-7」',
        mood: '精密毒舌',
        action: '四条辅助机械臂同时接管轮机超频阀与电子干扰荚舱',
        line: '「偏导护盾已充至100%，随时准备教那群财团暴发户什么叫真正的星联航海术。」',
        relationHint: '轮机与电子战全力待命',
      },
    ],
    choices: [
      '谐振叩关直入内环：授权艾莉亚发射先驱质数脉冲开启引力折射暗门，整舰滑入内环船坞并让防卫力场把黑曜石号挡在门外（先驱科研/亚空间直觉检定）',
      '日冕弹弓战术反制：配合棱镜-7利用双星磁暴甩开锁定，主炮精准点射瘫痪黑曜石号引擎给财团一个下马威（星舰战术/电子战检定）',
      '母舰佯动+穿梭机奇袭：舰桥公频严词交涉拖住对方视线，同时秘密弹射凯茜的隐形穿梭机率先登陆古殖民船「黎明方舟号」（零重机动/异星外交检定）',
      '开启先驱遗迹公频转播：将黑曜石号非法开火威胁的铁证通过量子中继信标打包锁死，直接以星联军法与同归于尽威慑逼其投鼠忌器（异星外交/星舰战术检定）',
    ],
    choiceContexts: [
      '发挥科考船核心优势的浪漫科幻解法，第一时间进入戴森环核心并深化艾莉亚身世共鸣线。',
      '酣畅硬核的太空舰战开局，以精妙航海术重挫强敌锐气，全舰士气与护盾主动权拉满。',
      '双线特种登陆开局，最快接触三百年前古殖民船静滞舱秘密并圆凯茜先锋立功心愿。',
      '高智商外交威慑解法，不动一枪一炮捏住财团软肋，争取宝贵的和平勘探窗口。',
    ],
    selectionMode: 'single',
  },
};

const PRESET_12_FANTASY_DUNGEON = {
  id: 'fantasy-dungeon',
  index: 12,
  genreTag: '西幻冒险',
  genreCategory: 'classic-fantasy',
  icon: '🐉',
  accentColor: '#f59e0b',
  badge: '剑与魔法 · 地下城小队',
  title: '【西幻冒险】灰烬王冠与龙骨酒馆',
  subtitle: '剑与魔法地下城小队 · 力量/敏捷/奥术面板 · 公会铁匠铺',
  episode: '第一卷 · 矮人深渊矿道的黑龙余烬',
  edition: '剑与魔法王道规则 v2.0',
  tagline: '龙骨酒馆的麦酒泡沫还未消散，悬赏榜最顶端已钉上染血的秘银徽章——拿起长剑与法杖，地下城深处沉睡着足以买下半个王国的宝藏。',
  worldFramework: {
    worldId: 'fantasy-dungeon',
    worldTitle: '灰烬王冠与龙骨酒馆',
    genreTag: '西幻冒险',
    attributesSchema: [
      attr('str', '勇武力量', 13, '决定重剑破甲、盾牌格挡、撞开石门与巨龙吐息抗衡'),
      attr('dex', '灵巧敏捷', 13, '决定宝箱陷阱拆除、弓弩精准狙射与暗影背刺闪避'),
      attr('arcana', '奥术学识', 13, '决定元素塑能法术、古代精灵符文破译与魔像核心瘫痪'),
      attr('wis', '感知信仰', 12, '决定拟态宝箱怪识破、神圣治愈祈祷与迷宫方位直觉'),
      attr('cha', '领袖魅力', 11, '决定冒险者公会声望、酒馆招募议价与巨龙威压交涉'),
    ],
    vitalsSchema: [
      vital('hp', '生命值HP', 100, 100, '归零重伤倒地，若不幸陨落可赴神殿以复活真言卷轴或圣遗物重返人间', true),
      vital('mana', '奥术法力MP', 75, 75, '吟唱火球、护盾术与圣光祷言的魔力源泉'),
      vital('stamina_torch', '地下城补给与火把', 85, 100, '深渊探索持续消耗照明与干粮耐力，归零将在黑暗迷宫承受全面劣势'),
    ],
    economyPreset: {
      currencyName: '王室狮鹫金币',
      currencySymbol: 'G',
      startingBalance: 300,
      tokenName: '秘银冒险者纹章',
      startingTokens: 2,
      shopName: '龙骨酒馆后巷 · 矮人红胡子铁匠与炼金铺',
      shopItems: [
        shopItem('fan-potion-red', '晨曦红宝石治疗药水', 'consumable', 'common', 55, '甘甜炼金药剂，立即恢复 40 点生命值HP'),
        shopItem('fan-ether-blue', '星辰蓝水晶魔力露', 'consumable', 'common', 60, '充盈奥术回路，恢复 35 点法力MP'),
        shopItem('fan-ration-dwarf', '矮人烤肉干与永明火把包', 'consumable', 'common', 45, '地下城露营必备，恢复 40 点地下城补给与火把度'),
        shopItem('fan-sword-rune', '破魔秘银附魔长剑', 'equipment', 'rare', 190, '剑脊铭刻破甲符文，近战劈砍与屠魔检定 +2', {
          equipSlot: 'weapon',
          rollBonus: 2,
          targetSkills: ['vanguard-blade', 'dragon-slayer'],
        }),
        shopItem('fan-cloak-elf', '幽林精灵灰叶斗篷', 'equipment', 'rare', 175, '融入岩壁阴影无声无息，侦查陷阱与潜行闪避检定 +2', {
          equipSlot: 'armor',
          rollBonus: 2,
          targetSkills: ['trap-disarm', 'shadow-ambush'],
        }),
        shopItem('fan-ring-spell', '大法师奥术储魔指环', 'equipment', 'epic', 280, '增幅法术穿透并稳定咒文，奥术施法与符文破译检定 +3', {
          equipSlot: 'accessory',
          rollBonus: 3,
          targetSkills: ['evocation-blast', 'rune-lore'],
        }),
        shopItem('fan-book-trap', '《宝箱怪的一百种鉴别与撬锁法》', 'skillbook', 'rare', 150, '传奇盗贼手绘迷宫指南，研读后 +1 技能点', {
          targetSkills: ['trap-disarm'],
        }),
        shopItem('fan-book-magic', '《高阶三环塑能法术手札》', 'skillbook', 'rare', 160, '掌握瞬发奥术飞弹技巧，使用后 +1 技能点', {
          targetSkills: ['evocation-blast'],
        }),
        shopItem('fan-pack-chest', '迷宫黄金上锁小宝箱', 'mystery_pack', 'epic', 210, '绝不是拟态怪的正品盲盒，随机开出屠龙圣遗物卡、法术卷轴卡或英雄宿命卡'),
        shopItem('fan-scroll-resurrect', '大圣堂七环真言复活卷轴', 'consumable', 'legendary', 650, '撕开金箔卷轴降下神恩圣光，复活一名在地下城英勇阵亡的同伴'),
      ],
    },
    skillTreePreset: [
      skillCat('martial-valor', '剑盾战技与屠龙', '🛡️', [
        ['vanguard-blade', '圣焰重击剑术', 'str', '大开大合斩碎骷髅重甲与石像鬼外壳', 'Lv.3 近战命中额外附带破甲震慑', 'Lv.5 暴击大成功时一剑劈断巨型魔物肢体'],
        ['aegis-guard', '铁壁举盾援护', 'str', '横盾立于施法者身前，硬接龙息与毒箭齐射', 'Lv.3 替同伴格挡伤害减免50%', 'Lv.5 完美弹反首领重击令其露出致命胸腹破绽'],
        ['dragon-slayer', '巨兽逆鳞猎手', 'dex', '攀援巨龙、九头蛇躯干精准刺入逆鳞核心', 'Lv.3 对大型首领魔物检定+2', 'Lv.5 无视龙威震慑并造成双倍弱点伤害'],
      ]),
      skillCat('dungeon-rogue', '迷宫斥候与开锁', '🗝️', [
        ['trap-disarm', '机关拆解与撬锁', 'dex', '听音辨识毒针宝箱、落石踏板与拟态怪呼吸', 'Lv.3 开锁拆弹检定获得优势且零误触', 'Lv.5 将迷宫致命陷阱反向改造成秒杀魔物的利器'],
        ['shadow-ambush', '火把盲区背刺', 'dex', '借地下城阴影绕后一击割断敌方法师喉咙', 'Lv.3 潜行先手突袭检定+3', 'Lv.5 击倒目标后瞬间重返潜行不惊动相邻守卫'],
        ['dungeon-map', '深渊嗅宝寻路', 'wis', '凭风向水声看穿隐藏墙后宝库与安全露营泉眼', 'Lv.3 迷宫探索补给消耗减半且金币掉落+35%', 'Lv.5 必能找出通往古代王室秘宝库的隐藏暗门'],
      ]),
      skillCat('arcane-divine', '奥术魔法与圣光', '🔮', [
        ['evocation-blast', '元素塑能轰炸', 'arcana', '咏唱连珠火球、闪电链清扫成群哥布林与亡灵', 'Lv.3 群体法术检定+2且不误伤友军', 'Lv.5 瞬发超魔极效洪流蒸发整座魔物巢穴'],
        ['rune-lore', '古精灵符文解咒', 'arcana', '解除魔法封印门、鉴定诅咒魔剑与改写传送阵', 'Lv.3 魔法鉴定与解咒检定获得优势', 'Lv.5 反制敌方巫妖禁咒并夺取其法力护盾'],
        ['holy-prayer', '篝火圣光祝祷', 'wis', '驱散亡灵死气、净化石化诅咒并治愈全队伤痛', 'Lv.3 恢复类效果额外附加圣光护甲', 'Lv.5 对不死族与恶魔造成神圣真实净化重创'],
      ]),
      skillCat('tavern-guild', '酒馆豪情与公会', '🍺', [
        ['guild-renown', '传奇小队声望', 'cha', '在龙骨酒馆一呼百应，承接王室S级机密讨伐委托', 'Lv.3 铁匠铺与炼金铺购买享八五折', 'Lv.5 决战时可召唤公会矮人火枪队或狮鹫骑士助阵'],
        ['camp-feast', '迷宫魔物料理锅', 'wis', '在地下城篝火旁把史莱姆果冻与龙尾肉炖成极品大餐', 'Lv.3 地下城露营回满全队生命法力与好感', 'Lv.5 魔物美食赋予全队下一层全属性检定+1祝福'],
        ['dragon-parley', '古语威仪交涉', 'cha', '以高等精灵语与龙语折服智慧魔物乃至远古巨龙', 'Lv.3 异族交涉与威慑检定+2', 'Lv.5 不战而屈人之兵，说服中立亚龙成为小队契约坐骑'],
      ]),
    ],
    cardsPreset: {
      identity: [
        cardDef('fan-id-leader', 'identity', '银翼冒险团新锐团长', 'rare', '文武双全的小队核心，能把脾气各异的精灵、牧师与盗贼拧成一股绳', {
          passiveTrait: '小队协同与勇武检定+2',
          bonusSkill: 'vanguard-blade',
          bonusCurrency: 80,
        }),
        cardDef('fan-id-spellsword', 'identity', '高塔出走的魔剑士', 'epic', '左手捏奥术法印、右手执附魔长剑，近远皆无死角', {
          passiveTrait: '奥术与剑术检定+2',
          bonusSkill: 'evocation-blast',
        }),
        cardDef('fan-id-delver', 'identity', '深渊百层生还探窟家', 'rare', '对地下城每一块松动砖石与宝箱怪舌头都了如指掌', {
          passiveTrait: '陷阱拆除与寻宝检定获得优势提示',
          bonusSkill: 'trap-disarm',
          bonusCurrency: 100,
        }),
      ],
      ability: [
        cardDef('fan-ab-smite', 'ability', '圣焰附魔斩击', 'rare', '剑刃燃起耀金圣火，本次战斗或破邪检定获得【优势】', {
          advantage: true,
        }),
        cardDef('fan-ab-crit', 'ability', '女神眷顾的二十面金骰', 'epic', '命运女神向你微笑，本次检定总值 +4', {
          rollBonus: 4,
        }),
        cardDef('fan-ab-rogue', 'ability', '提前抹油的万能盗贼撬锁针', 'common', '咔哒一声清脆弹开，使本次机关或潜入 DC -3', {
          dcShift: -3,
        }),
      ],
      item: [
        cardDef('fan-it-crown', 'item', '镶嵌余烬龙晶的矮人王室半截王冠', 'legendary', '指向矮人古都最深处黄金宝库的钥匙信物，握持时能听见红龙沉睡的心跳'),
        cardDef('fan-it-bag', 'item', '无底次元探险背包', 'rare', '无论塞进多少金币、矿石与露营铁锅都只有羽毛般轻盈'),
        cardDef('fan-it-mimic', 'item', '被喂饱驯服的迷你宝箱怪宠物', 'epic', '平时蹲在肩头帮忙吐出备用金币，关键时刻能一口咬断偷袭者的手腕'),
      ],
    },
    directorOverrides: {
      revealStyle: 'gradual-iceberg',
      pacingSpeed: 3,
      difficultyTier: 'balanced',
      chaosLevel: 45,
      partyEcology: 'pure-coop',
      resurrectionLaw: 'mystic-revival',
      fogOfWar: { maskHiddenSecrets: true, maskExactAffinity: true },
      romanceAndParty: {
        romanceMode: 'free-organic',
        romanceWeight: 50,
        jealousyTension: 30,
        partyAutonomy: 80,
        campEventFreq: 2,
      },
      worldLore: {
        genre: '纯正王道西幻剑与魔法 · 冒险者小队地下城探索与巨龙讨伐',
        powerTier: '白银阶精锐冒险小队 → 传奇屠龙英雄（D20经典奇幻风味）',
        coreRules: '王道小队纯合作冒险（pure-coop）+ 神恩秘仪复活法则（mystic-revival）；兼顾机关解谜、迷宫篝火烹饪夜聊、宝箱惊喜与热血屠龙BOSS战。',
        factionsText: '龙骨酒馆冒险者公会、流亡矮人王室铁炉氏族、精灵月影森林使团、盘踞古矿都的灰烬拜龙教。',
        worldCrisisLevel: 55,
        customNotes: '充满奇幻史诗感与小队欢声笑语（精灵法师与圣骑士斗嘴、篝火炖肉香、金灿灿的宝库大门）。',
      },
      boss: {
        enabled: true,
        name: '灾厄红龙·「熔炉吞噬者」伊格尼尔',
        title: '盘踞矮人黄金王座之上的千年古龙',
        archetype: 'dungeon-warden',
        phases: 3,
        currentPhase: 1,
        powerScale: 1.3,
        doomClock: { label: '古龙苏醒熔穿火山地脉倒计时', value: 1, max: 7, note: '满格时红龙将彻底复苏焚毁山脚王都边镇' },
        foreshadowing: 'high',
        allowWeaknessBreak: true,
        discoveredWeaknesses: [],
      },
    },
    blueprint: {
      corePremise: '边境重镇的龙骨酒馆接到紧急委托——沉寂百年的矮人地下古都「黑铁深渊」突然喷涌硫磺龙息，一支先遣商队连同王室秘宝「灰烬王冠」下落不明。你们四人小队举杯立誓，推开尘封的巨石迷宫大门踏上讨伐与寻宝之旅。',
      centralConflict: '穿过布满古代机关与拜龙教徒的地下七层迷宫，赶在灾厄红龙完全苏醒前夺回灰烬王冠，或是发掘矮人王与古龙当年立下的真正誓约。',
      routeBranches: [
        routeDef('route-slayer', '屠龙史诗·正面讨伐线', '重铸矮人屠龙弩炮与破魔圣剑，在黄金王座厅堂堂正正斩落红龙'),
        routeDef('route-treasure', '秘宝迷宫·全图搜刮线', '破解古矮人全部隐藏符文密室与宝箱，满载传奇神装富甲天下'),
        routeDef('route-oath', '古龙真言·重缔盟约线', '查明拜龙教用诅咒锁链折磨古龙的真相，斩断邪链与古龙重签和平契约'),
        routeDef('route-campfire', '篝火星夜·冒险羁绊线', '在迷宫露营美食与生死援护中与同伴结下跨越种族寿元的深厚情谊'),
      ],
      endings: [
        endingDef('true', '真结局', '龙冠重铸：矮人炉火与古龙共鸣的新纪元', '斩灭拜龙教主、解除古龙狂暴诅咒并归还灰烬王冠重燃古都神炉', '红龙振翅掠过雪山向你们低首致意，矮人古都重现万家炉火，你们的小队被镌刻在大陆英雄圣殿最中央。', 15),
        endingDef('heroic', '王道结局', '屠龙凯旋：龙骨酒馆三天三夜的麦酒狂欢', '正面讨伐灾厄红龙并带回满车黄金秘宝', '当硕大的红龙逆鳞摆上酒馆橡木桌，全城冒险者为你举杯高歌，王室亲自授予你们传奇纹章与领地。', 25),
        endingDef('bittersweet', '代价结局', '折翼圣剑：留在深渊王座前的花束', '成功讨伐巨龙挽救边镇，却耗尽了全部复活卷轴未能带回断后者', '酒馆靠窗老位置永远留着一只斟满麦酒的木杯，吟游诗人将那记挡下龙息的背影唱遍了整片大陆。', 10),
        endingDef('twist', '颠覆结局', '地下城领主：坐拥黄金宝库的自由冒险王', '留下灰烬王冠自主接管黑铁深渊工坊，将迷宫改造成独立冒险者城邦', '与其把宝库上交腐败贵族，不如由你们亲自坐镇深渊神炉，开启属于自由冒险者的淘金盛世。', 15),
        endingDef('bond', '羁绊结局', '跨越百年的同行：精灵月光下的誓约指环', '与心仪同伴好感达至心意相通并共享传奇荣耀', '无论是去往精灵森林还是下一座未知迷宫，你们的行囊与余生都已紧紧系在一起。', 25),
        endingDef('doom', '坏结局', '烈焰焚城：化作焦土的龙骨酒馆', '地脉倒计时归零红龙破山而出，或小队全灭于迷宫深处', '赤红龙焰染红了北境夜空，唯有迷宫入口残破的火把还在风中微微摇曳。', 10),
      ],
    },
  },
  startingPlayer: {
    name: '罗兰·晨星',
    role: '银翼冒险小队·年轻团长兼剑士',
    school: '龙骨酒馆白银阶公会',
    path: '附魔剑盾 / 战术统率',
    realm: '白银阶精锐',
    quote: '火把还亮着，药水还满着，就没有我们敲不开的迷宫石门！',
    note: '身披轻便秘银锁子甲的青年团长，腰悬家族传下的晨星长剑，手里握着矮人长老托付的深渊第一层羊皮地图。',
    skills: ['破魔剑术', '迷宫指挥', '危机直觉'],
    abilities: [
      { id: 'ab-rally-cry', name: '团长战吼', desc: '鼓舞全队斗志，驱散恐惧并提升本轮协同守御' },
      { id: 'ab-radiant-edge', name: '微光剑锋', desc: '令长剑亮起破暗微光，照亮潜伏阴影并对邪祟增伤' },
    ],
    items: ['家传精钢长剑', '矮人古矿道羊皮图', '晨曦治疗药水×2'],
    initialSkillLevels: { 'vanguard-blade': 1, 'aegis-guard': 1 },
  },
  startingParty: [
    allyDef({
      id: 'ally-1',
      name: '菲奥娜·月咏',
      publicRole: '毒舌傲娇的高等精灵奥术法师',
      school: '银月森高塔学院',
      path: '元素塑能 · 古代符文学',
      faction: 'ally',
      quote: '人类真是莽撞的短寿种……算了，站在我法杖三步之内，本小姐勉强给你套一层火焰护盾。',
      note: '尖耳金发、披着星纹法师袍的精灵少女，嘴上总挑剔人类的露营伙食，每次你冲锋时她的护盾术却永远第一个落你身上。',
      skills: ['连珠火球', '精灵古符文', '魔力感知'],
      items: ['月桂白银法杖', '精灵薄荷甜饼袋'],
      vitals: [
        vital('hp', '生命值HP', 80, 80, '', true),
        vital('mana', '奥术法力MP', 95, 95, ''),
        vital('stamina_torch', '地下城补给与火把', 85, 100, ''),
      ],
      affinity: 35,
      trust: 46,
      stage: '暧昧拉扯',
      attitudeHint: '态度：典型口嫌体正直的精灵大小姐，极看重你在她面前的表现',
      assistBonus: 2,
      memories: ['上次迷宫塌方你毫不犹豫用盾牌护住她不沾半点灰尘，她记到了现在'],
      secrets: [
        {
          category: 'motive',
          hint: '她法术书扉页夹着一片被龙焰烧焦边缘的银月皇室树叶书签。',
          truth: '百年前失落在黑铁深渊的除了矮人王冠，还有她精灵导师封印红龙所用的「月泪宝珠」，她离乡组队正是为了替导师完成遗愿。',
        },
      ],
    }),
    allyDef({
      id: 'ally-2',
      name: '米娅·圣歌',
      publicRole: '温柔虔诚但抡起战锤意外很猛的晨曦修女',
      school: '黎明大圣堂巡礼团',
      path: '神圣治愈 · 破邪重锤',
      faction: 'ally',
      quote: '愿晨曦女神宽恕你们的罪孽——如果女神没空，我手里的祝福钉头锤也可以代劳哦♪',
      note: '笑容治愈甜美的金发见习圣女，既能温柔包扎伤口炖浓汤，面对不死骷髅时一锤一个毫不含糊。',
      skills: ['圣光治愈', '亡灵超度', '迷宫热汤料理'],
      items: ['白银圣徽与钉头锤', '便携行军炖锅'],
      vitals: [
        vital('hp', '生命值HP', 95, 95, '', true),
        vital('mana', '奥术法力MP', 88, 88, ''),
        vital('stamina_torch', '地下城补给与火把', 90, 100, ''),
      ],
      affinity: 38,
      trust: 50,
      stage: '在意',
      attitudeHint: '态度：温柔体贴的小队治愈核心，常与菲奥娜为你吃谁做的干粮小拌嘴',
      assistBonus: 2,
      memories: ['在酒馆成团第一晚用圣光治好了你手背上的旧剑疤'],
      secrets: [
        {
          category: 'identity',
          hint: '大圣堂枢机主教偶尔寄给她的密封信件竟用着最高规格的教皇厅白金火漆。',
          truth: '她是教廷下任圣女第一顺位候选人，趁正式加冕禁足前偷偷溜出来与你体验一生仅有一次的自由冒险。',
        },
      ],
    }),
    allyDef({
      id: 'ally-3',
      name: '灰影·杰克',
      publicRole: '爱抛金币的半身人混血神偷斥候',
      school: '王都盗贼兄弟会',
      path: '机关撬锁 · 毒匕冷箭',
      faction: 'ally',
      quote: '嘿老大，按老规矩——陷阱归我拆，魔物归你砍，宝箱里最亮的那颗宝石让我先摸一下过过瘾！',
      note: '身手灵活如猫、耳朵能贴墙听出三道石门外宝箱怪心跳的金牌斥候，义气可靠从不独吞团队战利品。',
      skills: ['神级撬锁', '暗影潜行', '手弩点射'],
      items: ['秘银万能开锁工具组', '淬麻痹药手弩'],
      vitals: [
        vital('hp', '生命值HP', 85, 85, '', true),
        vital('mana', '奥术法力MP', 50, 50, ''),
        vital('stamina_torch', '地下城补给与火把', 92, 100, ''),
      ],
      affinity: 30,
      trust: 45,
      stage: '熟稔',
      attitudeHint: '态度：幽默机灵的开路先锋，唯你的战术马首是瞻',
      assistBonus: 1,
      memories: ['被城卫队误抓时是你拿团长纹章作保把他捞了出来'],
      secrets: [
        {
          category: 'past',
          hint: '他对先遣失踪商队领队的徽记格外上心，一路都在留意地上的靴印。',
          truth: '失踪商队的护卫队长正是当年收养他的老盗贼师父，他发誓活要见人死要带回师父的酒壶。',
        },
      ],
    }),
  ],
  startingClues: [
    {
      id: 'clue-01',
      title: '迷宫一层入口尚未熄灭的灰烬篝火',
      detail: '失踪商队两天前曾在此扎营，地上没有血迹却散落着几枚刻有双头黑龙印记的邪教铜币与一条被撬开的暗道滑轮槽。',
      status: '迷宫首线索',
      foundAt: '黑铁深渊一层回廊',
    },
  ],
  openingScene: {
    id: 'fan-act1-opening',
    act: '第一幕 · 深渊回廊',
    title: '双岔石门、符文吊桥与可疑的金宝箱',
    state: '进行中',
    summary: '永明火把照亮黑铁深渊第一层宏伟的矮人石柱大厅，前方横亘着一条下方翻涌暗红熔岩余温的断索石吊桥，桥头左龛摆着一只半掩微光的华丽金边宝箱，右翼黑暗矿道中则传来哥布林巡逻队与铁链拖拽俘虏的声响！',
    goal: '排除了吊桥与宝箱潜藏陷阱，决定首轮营救失踪商队线索还是破解古矮人符文捷径。',
    context: [
      '【GM 场面】沉重的矮人花岗岩大门在身后轰然合拢，潮湿温热的硫磺风顺着深渊阶梯扑面吹来。火把金光映照下，第一层前哨大厅布满百年前巨斧劈砍的壮烈战痕。正前方通往二层升降井的石吊桥铁索已断了一根，桥面刻着一圈幽蓝发光的古精灵警戒符文；桥头左侧壁龛里孤零零卧着一只镶金秘银宝箱，锁扣竟诡异地虚掩着一条缝；而右侧坍塌半边的运矿隧道深处，隐约传来哥布林嘶哑的吆喝与金属铁笼刮擦石地的声响！',
      '【菲奥娜·月咏 · 举起月桂法杖轻点吊桥蓝光，金发在火光下微扬】「别乱踩桥板！这圈符文是精灵与矮人同盟时期留下的敌我识别重力阵，说错通行古语就会整座塌进岩浆沟。给我半分钟对译铭文——还有杰克，管好你的手，那只箱子魔力流动臭得像腐肉！」',
      '【米娅·圣歌 · 侧耳倾听右侧矿道的铁链声，握紧白银钉头锤神色担忧】「罗兰团长，右边隧道里有活人的呼吸声，很可能是失踪商队的幸存护卫被拜龙教的哥布林抓去当苦力了！我们要不要先摸过去救人？」',
      '【灰影·杰克 · 趴在壁龛三步外眯眼瞄着那只镶金宝箱，掏出淬毒手弩嘿嘿低笑】「法师小姐说得对，这箱子锁眼在偷偷喘气呢，十有八九是只攒了一肚子前人装备的肥美宝箱怪！老大，是趁它没醒一剑钉死爆金币，还是我先去右边矿道摸哨？」',
    ].join('\n\n'),
    partyBeats: [
      {
        actorId: 'ally-1',
        name: '菲奥娜·月咏',
        mood: '骄矜专注',
        action: '法杖尖端凝起冰霜奥术微光，一边推演桥面古精灵铭文一边警惕宝箱异动',
        line: '「哼，有本小姐在，这种百年老阵盘还不至于难倒银翼小队。」',
        relationHint: '期待你倚重她的奥术学识优雅过桥',
      },
      {
        actorId: 'ally-2',
        name: '米娅·圣歌',
        mood: '仁慈果敢',
        action: '提前为你的长剑与杰克的弩箭默诵了一道微光祝福祷言',
        line: '「圣光已经在剑刃上就绪啦，不管先打箱子还是救人我都能跟上！」',
        relationHint: '贴心上好团队增益，心系右侧矿道被俘活人',
      },
      {
        actorId: 'ally-3',
        name: '灰影·杰克',
        mood: '手痒兴奋',
        action: '压低身形藏入石柱阴影，眼睛在右侧矿道脚印与宝箱怪之间滴溜溜直转',
        line: '「右道靴印有我师父特制的铁掌钉痕！老大，救人摸宝咱全都要成不成？」',
        relationHint: '发现了老盗贼师父留下的暗号靴印',
      },
    ],
    choices: [
      '潜入右翼矿道突袭救人：随杰克循靴印暗影摸哨，配合米娅圣光雷霆解救被押运的商队俘虏查明拜龙教阴谋（灵巧敏捷/暗影背刺检定）',
      '协同菲奥娜破译符文吊桥：护卫她吟唱高等精灵通行真言重启矮人升降捷径，顺势将吊桥阵法改为己方退路陷阱（奥术学识/古符文解咒检定）',
      '先发制人猎杀拟态宝箱怪：趁其假寐未醒与全队集火钉死锁舌，无损夺取腹中吞藏的前代冒险者精良遗物与金币（勇武力量/圣焰剑术检定）',
      '一石二鸟祸水东引：让杰克用噪音箭把右侧哥布林巡逻队引向桥头拟态宝箱怪，坐山观虎斗后再轻松收割救人（感知信仰/领袖魅力检定）',
    ],
    choiceContexts: [
      '王道救人主线开局，最快获知失踪商队与灰烬王冠下落，大幅提升米娅与杰克的信赖度。',
      '发挥菲奥娜主场高光，安全掌控第一层交通枢纽并解锁矮人王室符文秘库线索，精灵好感大增。',
      '经典地下城开箱爆装爽点，开局即收获丰厚王室金币或稀有奇物卡强化战力。',
      '极具跑团乐子与战术智慧的骚操作，零战损挑起魔物内讧，全队士气与战利品双丰收。',
    ],
    selectionMode: 'single',
  },
};

const PRESET_13_WUXIA_INN = {
  id: 'wuxia-inn',
  index: 13,
  genreTag: '武侠江湖',
  genreCategory: 'classic-wuxia',
  icon: '🍶',
  accentColor: '#d97706',
  badge: '塞外客栈 · 快意恩仇',
  title: '【武侠江湖】夜雨江湖录：塞外客栈',
  subtitle: '快意恩仇与朝堂迷局 · 内力/轻功/侠名面板 · 鬼市兵器谱',
  episode: '第一回 · 风陵古渡的断魂镖箱',
  edition: '新派写实武侠规则 v2.0',
  tagline: '大漠风沙卷过破败客栈的酒旗，三教九流围炉夜饮——桌上一壶烧刀子，桌下三寸夺命刃，只看今夜谁敢先掀这口红绸镖箱。',
  worldFramework: {
    worldId: 'wuxia-inn',
    worldTitle: '夜雨江湖录：塞外客栈',
    genreTag: '武侠江湖',
    attributesSchema: [
      attr('neili_gong', '内功修为', 13, '决定掌力浑厚度、点穴解穴、逼毒疗伤与硬拼内劲胜负'),
      attr('qinggong', '踏雪轻功', 14, '决定飞檐走壁、窄桌闪避暗器与大漠千里追逃身法'),
      attr('martial_skill', '兵刃招式', 13, '决定刀剑拆招精妙度、看破敌方门派路数与一招制敌'),
      attr('jianghu_eye', '江湖眼力', 12, '决定识破易容蒙汗药、黑话切口对答与朝堂暗探辨认'),
      attr('chivalry', '豪侠气魄', 12, '决定绿林威望、杯酒结交豪杰与拔刀相助时的侠义气场'),
    ],
    vitalsSchema: [
      vital('hp', '气血外功', 100, 100, '刀剑无眼血溅五步，写实江湖真正阵亡将马革裹尸永不可复活', true),
      vital('inner_qi', '丹田内力', 85, 85, '催动绝学剑气、踏沙无痕轻功与金针渡穴的内家真气'),
      vital('fame', '江湖侠名', 75, 100, '仗义执言或名动一战则侠名远播，黑白两道皆卖三分薄面'),
    ],
    economyPreset: {
      currencyName: '纹银碎两',
      currencySymbol: '两',
      startingBalance: 220,
      tokenName: '玄铁赏善侠客令',
      startingTokens: 2,
      shopName: '古渡地下暗窖 · 无名鬼市兵器谱',
      shopItems: [
        shopItem('wux-pill-gold', '少林大还金疮散', 'consumable', 'common', 38, '名门内伤圣药，立即恢复 40 点气血外功并止血'),
        shopItem('wux-wine-jade', '三十年女儿红竹筒酒', 'consumable', 'common', 32, '暖胃提气荡涤疲乏，恢复 35 点丹田内力'),
        shopItem('wux-antidote-hundred', '唐门百草解毒丸', 'consumable', 'rare', 85, '立解蒙汗药、悲酥清风与奇门暗器剧毒'),
        shopItem('wux-blade-cold', '百炼寒星雁翎刀', 'equipment', 'rare', 145, '吹毛断发刚柔并济，兵刃拆招与破甲检定 +2', {
          equipSlot: 'weapon',
          rollBonus: 2,
          targetSkills: ['blade-intent', 'counter-parry'],
        }),
        shopItem('wux-vest-silk', '乌蚕金丝软猬内甲', 'equipment', 'epic', 240, '刀枪难入且隔绝毒针暗器，近身防护与反震检定 +3', {
          equipSlot: 'armor',
          rollBonus: 3,
          targetSkills: ['acupoint-seal'],
        }),
        shopItem('wux-dart-sleeve', '机簧袖里乾坤箭筒', 'equipment', 'rare', 130, '抬腕瞬发三枚破风银梭，暗器突袭与救场打穴检定 +2', {
          equipSlot: 'accessory',
          rollBonus: 2,
          targetSkills: ['hidden-weapon'],
        }),
        shopItem('wux-book-step', '《凌波踏沙十八纵手抄卷》', 'skillbook', 'rare', 120, '塞外绝顶轻功法门，习练后立得 +1 技能点', {
          targetSkills: ['roof-leap'],
        }),
        shopItem('wux-book-pulse', '《铜人经络截脉指解》', 'skillbook', 'rare', 125, '认准周身三十六死穴与解穴手法，使用后 +1 技能点', {
          targetSkills: ['acupoint-seal'],
        }),
        shopItem('wux-pack-pouch', '黑吃黑截获的锦衣密匣', 'mystery_pack', 'epic', 160, '挑开铜锁盲盒，随机获得名剑奇物卡、江湖绝招卡或前朝隐秘身份帖'),
        shopItem('wux-token-doctor', '药王谷阎王敌出诊金帖', 'consumable', 'epic', 250, '请动隐世神医救回重伤坠崖暂离（MIA）的江湖挚友归队'),
      ],
    },
    skillTreePreset: [
      skillCat('martial-mastery', '外家兵刃与拆招', '⚔️', [
        ['blade-intent', '快刀断水十三式', 'martial_skill', '于方寸酒桌之间拔刀见血，快狠准封死敌手退路', 'Lv.3 狭小室内近战检定获得优势', 'Lv.5 刀光如匹练一击斩断敌方成名兵刃'],
        ['counter-parry', '借力打力拆招术', 'martial_skill', '看穿各门各派起手破绽，四两拨千斤反制强敌', 'Lv.3 格挡成功后立获一次免费反击检定加成', 'Lv.5 以彼之道还施彼身，完美破尽天下奇门兵器'],
        ['hidden-weapon', '漫天花雨听风镖', 'qinggong', '弹指飞钱、甩手袖箭，黑夜灭烛亦能打落敌手暗器', 'Lv.3 远程截击与暗器对拼检定+2', 'Lv.5 一把铜钱同时封死三名高手大穴'],
      ]),
      skillCat('inner-qinggong', '内家真气与轻功', '🍃', [
        ['acupoint-seal', '隔空拂穴截脉手', 'neili_gong', '以浑厚指力封住死敌气海或替同伴冲开被封穴道', 'Lv.3 生擒活捉与解穴疗伤检定+2', 'Lv.5 指风三尺外无声制敌令其半柱香动弹不得'],
        ['roof-leap', '飞檐踏燕轻身功', 'qinggong', '足尖轻点酒坛竹梢借力腾空，来去如风无人能追', 'Lv.3 追击、逃脱与梁上窃听检定获得优势', 'Lv.5 身若游龙于万军箭雨中毫发无损取上将首级'],
        ['poison-expel', '九阳纯元逼毒功', 'neili_gong', '运功蒸干酒菜奇毒与寒冰掌力，百毒难侵', 'Lv.3 内力恢复加快且毒伤减免一半', 'Lv.5 双掌抵背可替重伤同伴强行续命逼出奇毒'],
      ]),
      skillCat('jianghu-wisdom', '江湖百态与暗桩', '🏮', [
        ['cant-slang', '绿林唇典切口通', 'jianghu_eye', '一眼认出黑店人肉包、盐帮暗记与六扇门便衣手势', 'Lv.3 识破埋伏与江湖盘道检定+2', 'Lv.5 三言两语折服绿林悍匪甘当向导马前卒'],
        ['disguise-eye', '火眼识破易容术', 'jianghu_eye', '看穿人皮面具耳根褶皱、缩骨功步态与假死龟息', 'Lv.3 试探在场可疑人物底牌检定获得优势', 'Lv.5 自己亦可易容改扮混入王府大营如入无人之境'],
        ['wine-brother', '杯酒豪情结义胆', 'chivalry', '大碗喝酒以诚待人，令孤傲游侠亦愿与你肝胆相照', 'Lv.3 同伴信赖与江湖侠名增长提升50%', 'Lv.5 一枚侠客令可招来塞外群豪围攻朝廷鹰犬'],
      ]),
      skillCat('court-conspiracy', '边关迷局与铁证', '📜', [
        ['escort-guard', '护镖押运铁布阵', 'chivalry', '在风沙夜袭中守住核心镖箱与妇孺证人寸步不失', 'Lv.3 护卫同伴与证物检定+2', 'Lv.5 全队结阵防守时免疫一切背刺突袭'],
        ['secret-cipher', '兵部密档勘破', 'jianghu_eye', '破解蜡丸密信、山河布防图与通敌账册暗码', 'Lv.3 搜证与审讯朝堂暗探检定+2', 'Lv.5 揪出朝堂卖国巨奸幕后真身昭告天下'],
        ['horse-archery', '大漠控弦骑射', 'qinggong', '纵马驰骋戈壁沙暴，马背回身一箭定乾坤', 'Lv.3 荒漠行军与追击检定+3', 'Lv.5 千军辟易护送铁证直抵玉门雄关'],
      ]),
    ],
    cardsPreset: {
      identity: [
        cardDef('wux-id-wanderer', 'identity', '替师门护送遗镖的少年游侠', 'rare', '一柄快刀一壶烈酒初出塞外，心怀赤诚侠骨，身法轻灵绝伦', {
          passiveTrait: '踏雪轻功与兵刃拆招检定+2',
          bonusSkill: 'blade-intent',
          bonusCurrency: 60,
        }),
        cardDef('wux-id-constable', 'identity', '挂印潜行的前六扇门金牌名捕', 'epic', '因拒办冤案愤而辞官入江湖，天下武林成名高手的成名绝技尽在胸中', {
          passiveTrait: '江湖眼力与点穴擒拿检定+2',
          bonusSkill: 'disguise-eye',
        }),
        cardDef('wux-id-physician', 'identity', '医毒双绝的逍遥谷传人', 'rare', '左手银针救人、右手毒粉防身，黑店蒙汗药在其面前如同儿戏', {
          passiveTrait: '识毒逼毒与内功检定+2',
          bonusSkill: 'poison-expel',
          bonusCurrency: 50,
        }),
      ],
      ability: [
        cardDef('wux-ab-wine', 'ability', '仰首摔碗·侠气冲霄', 'rare', '豪情顿生刀势无前，本次过招或威慑检定获得【优势】', {
          advantage: true,
        }),
        cardDef('wux-ab-flaw', 'ability', '洞穿旧伤气门一击', 'epic', '一眼抓死对手换气罩门，本次检定总值 +4', {
          rollBonus: 4,
        }),
        cardDef('wux-ab-candle', 'ability', '弹指铜钱打灭堂前红烛', 'common', '客栈骤暗乱敌阵脚，使本次脱身或奇袭 DC -3', {
          dcShift: -3,
        }),
      ],
      item: [
        cardDef('wux-it-box', 'item', '贴着封条的镇远镖局紫檀暗箱', 'legendary', '老总镖头拼死托付的遗镖，里面并非金银，而是边关守将通敌卖城的亲笔血书铁证'),
        cardDef('wux-it-jade', 'item', '大漠鬼市半枚鸳鸯玉佩', 'rare', '凭此玉佩可在塞外任意风沙驿站调动两匹汗血快马与暗道补给'),
        cardDef('wux-it-manual', 'item', '染血的《残阳逆脉功》孤本', 'cursed', '强练一章本幕内功武技检定+3，但经脉灼痛损耗15点气血'),
      ],
    },
    directorOverrides: {
      revealStyle: 'mystery-box',
      pacingSpeed: 3,
      difficultyTier: 'hardcore',
      chaosLevel: 50,
      partyEcology: 'pure-coop',
      resurrectionLaw: 'realistic-no-resurrection',
      fogOfWar: { maskHiddenSecrets: true, maskExactAffinity: true },
      romanceAndParty: {
        romanceMode: 'free-organic',
        romanceWeight: 55,
        jealousyTension: 30,
        partyAutonomy: 80,
        campEventFreq: 2,
      },
      worldLore: {
        genre: '新派电影感武侠江湖 · 塞外黑店风波与边关家国迷局',
        powerTier: '一流江湖高手（飞檐走壁、摘叶飞花、真气过招，但刀剑暗器真实致命）',
        coreRules: '写实武侠生死观（true death永久不可复生，重伤坠崖MIA可借神医金帖寻回）；客栈方寸之地暗流涌动，朝廷东厂番子、西域刀客与绿林黑店老板娘同处一堂，斗智与过招同样惊心动魄。',
        factionsText: '护镖侠客同行团、塞外「风陵渡口」黑店掌柜势力、追缴密档的东厂玄衣督主、玉门关忠良义军。',
        worldCrisisLevel: 65,
        customNotes: '极具《新龙门客栈》式武侠张力：风沙拍窗、筷子夹飞镖、二楼栏杆翻身拔刀、儿女情长与侠之大者交相辉映。',
      },
      boss: {
        enabled: true,
        name: '东厂玄衣大档头·曹千岁义子曹无伤',
        title: '率三百黑骑封锁古渡口欲灭口夺箱的葵花内家高手',
        archetype: 'mastermind',
        phases: 3,
        currentPhase: 1,
        powerScale: 1.3,
        doomClock: { label: '东厂黑骑合围古渡客栈倒计时', value: 1, max: 6, note: '六更天亮前黑骑主力将彻底围死风陵渡水陆两路' },
        foreshadowing: 'high',
        allowWeaknessBreak: true,
        discoveredWeaknesses: [],
      },
    },
    blueprint: {
      corePremise: '黑沙暴封死了出关古道，你护送老镖头临终托付的紫檀镖箱踏入方圆百里唯一的「龙门沙柳客栈」。堂内早已坐满了佯装商贾的东厂暗探与西域刀客，而风情万种的客栈老板娘刚端上蒙汗药酒，二楼便传来一声暗器破空的脆响！',
      centralConflict: '在群狼环伺的塞外孤栈守住关乎边关十万将士性命的通敌铁证，杀出黑骑重围将密信送抵玉门关忠良帅帐。',
      routeBranches: [
        routeDef('route-inn-brawl', '血战孤栈·快刀破局线', '掀桌亮刃将潜伏客栈的先头部队一网打尽，借地道机关反烧黑骑大营'),
        routeDef('route-ghost-market', '大漠鬼市·借道奇袭线', '说服客栈老板娘打开酒窖下的流沙鬼市暗道，携红颜知己奇袭渡口夺船'),
        routeDef('route-intrigue', '祸水东引·驱虎吞狼线', '伪造假镖箱挑起西域雇佣刀客与东厂番子火并，坐收渔利潇洒远遁'),
        routeDef('route-chivalry', '侠之大者·烽火传书线', '号召塞外绿林群豪共襄义举，于玉门关前燃起揭露巨奸的狼烟'),
      ],
      endings: [
        endingDef('true', '真结局', '玉门风清：一骑快刀定边关的无名侠侣', '斩灭曹无伤、送达通敌铁证肃清边患并全身而退归隐江湖', '十万边军得以免遭出卖伏击，朝堂巨奸伏诛；而你们早已辞去封赏，策马并肩消失在江南杏花春雨之中。', 15),
        endingDef('heroic', '王道结局', '侠名满塞北：大漠孤烟里的烈酒凯歌', '血战突围护送密档入关，名震天下武林', '风陵古渡一战成了说书人嘴里最传奇的佳话，塞外群豪凡见你刀穗无不抱拳尊称一声大侠。', 25),
        endingDef('bittersweet', '代价结局', '残旗烈酒：沙丘上独饮的半壶女儿红', '铁证成功送入雄关，却有人为挡下黑骑箭雨长眠大漠胡杨下', '你把半截断刀与一壶好酒埋在看得到关城日出的高坡上，从此江湖多了一位独行千里的孤傲刀客。', 15),
        endingDef('twist', '颠覆结局', '大漠新掌柜：风陵渡口的逍遥王', '全歼追兵后干脆留在大漠接手沙柳客栈与地下鬼市枢纽', '管他朝堂换了哪位天子，这出关第一栈的规矩与酒价，从此由你和老板娘说了算。', 15),
        endingDef('bond', '羁绊结局', '江湖夜雨十年灯：双骑天涯共白首', '与红颜同伴生死相护情定大漠，携手笑傲江湖', '大漠风沙再烈也吹不散马背上相依的暖意，往后天南海北，有她在处便是江湖归宿。', 20),
        endingDef('doom', '坏结局', '黄沙埋骨：燃尽在黎明前的客栈残垣', '黑骑合围倒计时归零且镖箱失守全队覆没', '次日风沙停歇时，古渡口只剩一座烧焦的客栈梁柱，边关战鼓随之轰然震响。', 10),
      ],
    },
  },
  startingPlayer: {
    name: '燕惊风',
    role: '关西快刀游侠 · 护镖托孤客',
    school: '镇远镖局故交传人',
    path: '快刀十三式 / 踏沙轻功',
    realm: '江湖一流高手',
    quote: '受人之托忠人之事，这口箱子只要还在燕某手边一寸，谁碰谁留指头。',
    note: '头戴斗笠身披落满黄沙的青布披风，左手按着包裹油布的紫檀镖箱，右手拇指已悄然顶开刀镡半寸。',
    skills: ['快刀断水', '踏沙轻功', '听风辨器'],
    abilities: [
      { id: 'ab-chopstick-catch', name: '双箸夹镖', desc: '谈笑间以竹筷或刀鞘接下偷袭暗器并反掷回去' },
      { id: 'ab-table-flip', name: '掀桌惊雷斩', desc: '踢翻八仙桌挡箭同时拔刀突进瞬间制住首恶' },
    ],
    items: ['百炼寒铁快刀', '油布包裹的紫檀镖箱', '金疮药瓷瓶'],
    initialSkillLevels: { 'blade-intent': 1, 'roof-leap': 1 },
  },
  startingParty: [
    allyDef({
      id: 'ally-1',
      name: '金镶玉（红袖三娘）',
      publicRole: '八面玲珑又泼辣飒爽的沙柳客栈年轻老板娘',
      school: '大漠风陵鬼市东家',
      path: '柳叶双飞刀 · 暗窖机关',
      faction: 'ally',
      quote: '哟，俊俏小哥顶着黑沙暴进门，是先吃碗热牛肉面呢，还是让姐姐替你打发了角落那桌不长眼的苍蝇？',
      note: '斜倚柜台拨弄算盘的红衣绝色老板娘，看似见钱眼开黑白通吃，实则最敬重守诺硬骨头的真汉子。',
      skills: ['袖里飞刀', '蒙汗辨药', '暗道调度'],
      items: ['纯银算盘暗器匣', '酒窖鬼市总钥'],
      vitals: [
        vital('hp', '气血外功', 92, 92, '', true),
        vital('inner_qi', '丹田内力', 84, 84, ''),
        vital('fame', '江湖侠名', 80, 100, ''),
      ],
      affinity: 34,
      trust: 40,
      stage: '暧昧拉扯',
      attitudeHint: '态度：眼波带笑处处撩拨试探，实则已暗中替你换掉了伙计端来的药酒',
      assistBonus: 2,
      memories: ['你进门一眼看穿门槛暗铃却未拆穿她的生意规矩，还多付了一锭雪花银茶钱'],
      secrets: [
        {
          category: 'past',
          hint: '看到你镖箱角落镇远老镖头的刀痕记号时，她拨算盘的纤指顿了一瞬。',
          truth: '她是当年被东厂冤杀的边关副将遗孤，老镖头十年前曾救过流落塞外的她一命，一旦知晓箱中是扳倒奸党的铁证必会倾尽鬼市之力相助。',
        },
      ],
    }),
    allyDef({
      id: 'ally-2',
      name: '凌霜华',
      publicRole: '抱剑独坐二楼栏杆边的清冷白衣女剑客',
      school: '终南山清风剑派',
      path: '清风细剑 · 金针渡穴',
      faction: 'ally',
      quote: '东边那桌四个皮货商靴底全是京城官靴制式，燕少侠，今夜这间客栈只怕睡不安稳了。',
      note: '沿途在沙暴山口与你萍水相逢同路避风的名门女侠，剑法清灵迅捷，嫉恶如仇且懂岐黄医术。',
      skills: ['清风十三剑', '金针解穴', '剑气截击'],
      items: ['青霜细剑', '银针药囊'],
      vitals: [
        vital('hp', '气血外功', 90, 90, '', true),
        vital('inner_qi', '丹田内力', 90, 90, ''),
        vital('fame', '江湖侠名', 85, 100, ''),
      ],
      affinity: 32,
      trust: 46,
      stage: '在意',
      attitudeHint: '态度：清雅端庄却侠骨热肠，已默契占据二楼制高点为你掠阵',
      assistBonus: 2,
      memories: ['半个时辰前沙暴迷路时你把最后一囊清水让给了她的坐骑与她'],
      secrets: [
        {
          category: 'motive',
          hint: '她剑穗内侧绣着一枚兵部侍郎府的家纹暗记。',
          truth: '她本是兵部清流名臣之女，奉师命暗中出关接应镇远镖局密信，只是尚未完全确认你是否就是老镖头托付的真传人。',
        },
      ],
    }),
    allyDef({
      id: 'ally-3',
      name: '铁算子·韩七',
      publicRole: '蹲在灶台边烤火的落魄独臂老镖师',
      school: '原塞北振威镖局',
      path: '单刀守御 · 戈壁老马识途',
      faction: 'ally',
      quote: '嘿，这风沙天连官道界碑都埋喽，不认得胡杨林死人沟暗路的人，出客栈三里地就得喂狼。',
      note: '啃着干饼喝酒的沧桑独臂老江湖，看似醉醺醺不问世事，左臂单刀却稳如磐石。',
      skills: ['独臂护身刀', '沙暴识途', '车马机关'],
      items: ['厚背鬼头刀', '塞外水脉羊皮图'],
      vitals: [
        vital('hp', '气血外功', 105, 105, '', true),
        vital('inner_qi', '丹田内力', 78, 78, ''),
        vital('fame', '江湖侠名', 70, 100, ''),
      ],
      affinity: 25,
      trust: 42,
      stage: '熟稔',
      attitudeHint: '态度：念及江湖同道情义，对东厂鹰犬恨之入骨',
      assistBonus: 1,
      memories: ['认出你腰间护镖刀穗手法正宗，朝你敬了一碗烧刀子'],
      secrets: [
        {
          category: 'past',
          hint: '他那条断臂切口平滑如镜，正是东厂葵花辟邪快剑所留。',
          truth: '他正是三天前第一批接应老镖头却遭曹无伤伏击仅存的暗线接应人，在客栈苦等携真镖箱的后继侠客汇合。',
        },
      ],
    }),
  ],
  startingClues: [
    {
      id: 'clue-01',
      title: '东边角落「皮货商」桌下的官制马靴与弩机弓弦响',
      detail: '客栈东角四人虽穿羊皮袄，袖口却露着东厂玄衣飞鱼暗纹，且已在桌布下悄悄扣上了神机连弩。',
      status: '杀机暗伏',
      foundAt: '沙柳客栈一楼大堂',
    },
  ],
  openingScene: {
    id: 'wux-act1-opening',
    act: '第一幕 · 夜雨风沙栈',
    title: '一碗蒙汗酒与桌下上弦的连弩',
    state: '进行中',
    summary: '塞外夜雨夹着黄沙狂拍木窗，店伙计刚把一盘热腾腾的熟牛肉与两碗酒摆上你的桌面，东角四名假皮货商已在桌下扣紧东厂神机弩对准你的镖箱，而柜台后的红袖三娘与二楼的凌霜华同时向你投来眼色！',
    goal: '看破酒中玄机与桌下冷箭杀局，在客栈首轮交锋中占尽先机并摸清在场各方底牌。',
    context: [
      '【GM 场面】入夜的戈壁骤落冷雨，狂风卷着沙砾打得「龙门沙柳客栈」的破木窗啪啪乱响。大堂油灯昏黄摇曳，跑堂伙计弓着腰将一碟切得极薄的酱牛肉与一壶烫热的烧刀子摆在你那口油布紫檀镖箱旁。空气在一瞬间绷紧如弓弦——东边角落四名披着羊皮袄的汉子停止了咀嚼，粗糙手指在桌布下齐齐按上机簧；二楼栏杆阴影里寒星一点微闪，柜台后的红衣老板娘则啪地合上银算盘，端着另一壶清酒袅袅婷婷朝你桌边走来！',
      '【红袖三娘 · 水蛇般欺近桌畔，水袖一拂看似不经意撞翻伙计那碗酒，媚眼如丝低语】「蠢伙计拿错陈年酸酒啦，贵客喝姐姐手里这壶干净的！不过小哥儿，东边那四条朝廷恶狗的弩箭可都喂了见血封喉的毒，待会儿打砸坏了桌椅，你赔不赔得起呀？」',
      '【凌霜华 · 自二楼栏杆轻按青霜剑柄，清越嗓音借内力传音入耳】「燕少侠小心脚下！除了东桌四把连弩，地板裂缝底下还藏着一名屏息的东厂矮子杀手正想割你靴底抢箱——你动上盘，楼下暗箭我替你截！」',
      '【铁算子·韩七 · 独臂握紧厚背刀装作醉酒摇晃起身，恰好挡住客栈后厨退路】「嗝……外头马厩拴着六匹喂饱精料的东厂黑马，少侠若想先发制人，老汉这一刀随时能替你劈断东桌顶梁灯绳！」',
    ].join('\n\n'),
    partyBeats: [
      {
        actorId: 'ally-1',
        name: '红袖三娘',
        mood: '娇媚果辣',
        action: '笑吟吟替你斟满真酒，藏在宽袖里的三枚柳叶飞刀已锁死东桌领头番子咽喉',
        line: '「喝了姐姐这杯壮行酒，今夜这黑店规矩就向着少侠开！」',
        relationHint: '当场替你撤掉蒙汗药酒并暗藏飞刀助阵',
      },
      {
        actorId: 'ally-2',
        name: '凌霜华',
        mood: '清冷如剑',
        action: '足尖轻点二楼雕花木栏，剑出三寸蓄势俯冲截击连弩射界',
        line: '「贼子敢尔，清风剑下容不得朝廷鹰犬放肆！」',
        relationHint: '居高临下为你封锁暗算死角',
      },
      {
        actorId: 'ally-3',
        name: '铁算子·韩七',
        mood: '老辣沉稳',
        action: '假意醉倒靠在吊灯麻绳柱旁，单刀随时可斩断油灯制造全堂漆黑',
        line: '「好久没活动这把老骨头喽！」',
        relationHint: '默契卡住全场灯光机关与马厩退路',
      },
    ],
    choices: [
      '杯酒掀桌雷霆先手：仰首饮尽三娘清酒，一脚踢翻八仙桌挡住毒弩并将刀鞘连鞘贯入地板震出潜伏杀手，与凌霜华上下夹击（兵刃招式/快刀十三式检定）',
      '灭灯夜战浑水摸鱼：朝韩七打个眼色斩落堂前大油灯，借全堂漆黑施展踏沙轻功贴身封住番子头目死穴留活口审讯（踏雪轻功/隔空拂穴检定）',
      '以静制动言语破胆：不拔刀只将刀锋隔着油布压在桌角，用江湖黑话一口点破东厂番子与地板杀手行藏，逼其自乱阵脚投鼠忌器（江湖眼力/豪侠气魄检定）',
      '顺势揽住三娘退入柜台暗窖：借泼酒烟雾掩护携镖箱先一步转入风陵鬼市地道，与三娘、凌霜华合议反伏击曹无伤之策（江湖眼力/暗道调度检定）',
    ],
    choiceContexts: [
      '最淋漓尽致的武侠电影打戏开局，正面摧枯拉朽全歼先头暗探，侠名与三娘、霜华好感齐升。',
      '高超轻功点穴流开局，无损活捉东厂小头目审出曹无伤黑骑主力兵力与合围时辰。',
      '宗师级气场压迫开局，谈笑间令刺客冷汗直流不敢妄动，尽显大侠风范。',
      '稳妥智取护镖路线，率先解锁地下鬼市兵器谱与风陵渡水路暗线。',
    ],
    selectionMode: 'single',
  },
};

/* -------------------------------------------------------------------------- */
/* 内置标准剧本 14 ~ 20（校园、权谋、蒸汽、御兽、大逃杀、盛唐、穿书）            */
/* -------------------------------------------------------------------------- */

const PRESET_14_CAMPUS_OCCULT = {
  id: 'campus-occult',
  index: 14,
  genreTag: '校园奇幻',
  genreCategory: 'campus-urban-fantasy',
  icon: '🏫',
  accentColor: '#fb7185',
  badge: '青春社团 · 里世界怪谈',
  title: '【校园奇幻】放课后第七异常调查部',
  subtitle: '青春社团与里世界都市传说 · 灵视/默契/社团经费面板 · 神秘小卖部',
  episode: '第一怪谈 · 逢魔时刻的第十三级旧校舍楼梯',
  edition: '青春怪谈免死轻奇幻规则 v2.0',
  tagline: '下课铃响后的夕阳走廊，推开旧活动室第四扇窗便是颠倒的镜面里学园——社团废部危机与校园七大不可思议，今天也要一并摆平！',
  worldFramework: {
    worldId: 'campus-occult',
    worldTitle: '放课后第七异常调查部',
    genreTag: '校园奇幻',
    attributesSchema: [
      attr('spirit_vision', '阴阳灵视', 13, '决定窥见里学园裂隙、灵体执念心声与结界节点的能力'),
      attr('urban_lore', '怪谈考据', 13, '决定校园论坛传闻溯源、旧校刊检索与都市传说破除仪式'),
      attr('athletics', '社团身手', 12, '决定天台跑酷、剑道竹刀除灵与背着部员逃离暴走魔物的活力'),
      attr('banter_charm', '青春交涉', 13, '决定应付风纪委员查岗、安抚迷途怪谈少女与校园人气的魅力'),
      attr('club_unity', '社团凝聚', 12, '决定部员合体共鸣技威力、学园祭筹备与默契连携'),
    ],
    vitalsSchema: [
      vital('vigor', '放课后活力', 100, 100, '耗尽只会累倒在保健室或活动室沙发补觉（青春免死保护）', true),
      vital('resonance', '灵视共鸣能', 80, 80, '驱动社团除灵校徽、结界展开与净化的青春灵能力量'),
      vital('sync', '部员默契度', 85, 100, '越高越能打出华丽的社团连携必杀并化解废部审查'),
    ],
    economyPreset: {
      currencyName: '社团活动经费',
      currencySymbol: '円',
      startingBalance: 3500,
      tokenName: '七大不可思议纪念章',
      startingTokens: 2,
      shopName: '旧校舍一楼 · 眯眯眼校工大叔的神秘小卖部',
      shopItems: [
        shopItem('cmp-bread-melon', '限定草莓哈密瓜菠萝包', 'consumable', 'common', 350, '小卖部秒杀爆款，恢复 35 点放课后活力并提升同伴好感'),
        shopItem('cmp-milk-coffee', '玻璃瓶冰镇咖啡牛奶', 'consumable', 'common', 300, '澡堂与驱魔后的灵魂饮品，恢复 30 点灵视共鸣能'),
        shopItem('cmp-charm-bell', '神社巫女开光除厄御守', 'consumable', 'rare', 800, '自动挡下一次里世界怪谈恶作剧诅咒并恢复 25 点默契'),
        shopItem('cmp-shinai-seal', '缠满朱印符纸的灵木竹刀', 'equipment', 'rare', 1400, '只斩恶念不伤无辜学生，社团身手与除灵净魂检定 +2', {
          equipSlot: 'weapon',
          rollBonus: 2,
          targetSkills: ['kendo-exorcism'],
        }),
        shopItem('cmp-phone-app', '装有「里世界雷达APP」的翻盖机', 'equipment', 'epic', 2200, '自动拍出灵异波纹与结界入口，阴阳灵视与怪谈考据检定 +3', {
          equipSlot: 'accessory',
          rollBonus: 3,
          targetSkills: ['rumor-trace', 'mirror-breach'],
        }),
        shopItem('cmp-armband-club', '烫金「第七异常部」部长袖章', 'equipment', 'rare', 1200, '戴上便有不可思议的部长威严，青春交涉与社团连携检定 +2', {
          equipSlot: 'armor',
          rollBonus: 2,
          targetSkills: ['student-council-deal', 'combo-resonance'],
        }),
        shopItem('cmp-book-diary', '《昭和六十二年旧怪研部员日记》', 'skillbook', 'rare', 1100, '记录前辈们封印七大怪谈的诀窍，翻阅后 +1 技能点', {
          targetSkills: ['rumor-trace'],
        }),
        shopItem('cmp-book-kendo', '《天台夕阳拔刀流奥义》', 'skillbook', 'rare', 1100, '兼具帅气度与实战除灵效率，使用后 +1 技能点', {
          targetSkills: ['kendo-exorcism'],
        }),
        shopItem('cmp-pack-gacha', '小卖部门口的神秘百元扭蛋机', 'mystery_pack', 'epic', 1300, '拧开彩色蛋壳随机获得都市传说奇物卡、青春合击能力卡或隐藏学园身份卡'),
        shopItem('cmp-pass-festival', '学园祭后夜祭特批篝火券', 'consumable', 'legendary', 2800, '直接召回因补考或家禁暂离的部员，并触发全体部员天台星空告白/交心事件'),
      ],
    },
    skillTreePreset: [
      skillCat('mystery-solve', '都市传说与考据', '📱', [
        ['rumor-trace', '校园匿名版溯源', 'urban_lore', '从学生添油加醋的怪谈帖里扒出最初的执念真相', 'Lv.3 调查校园传闻检定获得优势', 'Lv.5 可通过改写论坛传闻直接削弱怪谈本体的凶性'],
        ['mirror-breach', '逢魔镜界切入', 'spirit_vision', '借黄昏水洼、穿衣镜自由进出表里学园而不迷路', 'Lv.3 里世界探索灵视消耗减半', 'Lv.5 随时开辟天台捷径救出误入怪谈的普通同学'],
        ['gentle-purify', '执念倾听成佛', 'banter_charm', '比起粗暴打散，更擅长解开幽灵学姐未竟的心愿令其温柔释怀', 'Lv.3 净化类检定+2且可收获怪谈赠礼', 'Lv.5 被救赎的校园怪谈将化作调查部的守护吉祥物'],
      ]),
      skillCat('afterschool-action', '放课后除灵战技', '竹', [
        ['kendo-exorcism', '灵光竹刀破魔斩', 'athletics', '将青春灵能灌注竹刀，一击劈碎噩梦结界外壳', 'Lv.3 近身除灵检定+2', 'Lv.5 斩出璀璨夕阳剑气横扫整座里校舍魔影'],
        ['combo-resonance', '部员羁绊合体技', 'club_unity', '部长指挥、巫女结印、学妹增幅的三位一体华丽连携', 'Lv.3 同伴援护检定加值额外+1', 'Lv.5 满默契时释放必中合击直接破除首领一阶段护盾'],
        ['parkour-chase', '走廊天台疾走', 'athletics', '翻越课桌与铁丝网追逐调皮妖精或躲避教导主任巡查', 'Lv.3 追逐与逃脱检定获得优势', 'Lv.5 在崩塌的镜面走廊中带着全员零伤潇洒落地'],
      ]),
      skillCat('campus-life', '青春学园日常力', '🌸', [
        ['student-council-deal', '学生会经费博弈', 'banter_charm', '用完美调查报告让傲娇学生会长心服口服批下双倍社团预算', 'Lv.3 每次完成委托额外多拿40%社团经费', 'Lv.5 彻底解除废部危机并将学生会变成坚实后盾'],
        ['rooftop-lunch', '天台便当分享会', 'club_unity', '午休在微风天台交换玉子烧与心事，青春感拉满', 'Lv.3 午休互动同时回满活力并大幅提升部员好感', 'Lv.5 解锁部员亲手为你制作的专属爱心便当增益'],
        ['exam-cram', '考前突击互助组', 'urban_lore', '就算昨晚通宵除灵，今天随堂测验也绝不挂科被留堂', 'Lv.3 学识与逻辑类检定+2', 'Lv.5 全员年级名列前茅获评模范社团'],
      ]),
      skillCat('occult-craft', '部室炼金与符具', '🔮', [
        ['talisman-fold', '折纸式神侦查', 'spirit_vision', '用草稿纸折出千纸鹤式神替社团盯梢整栋教学楼异动', 'Lv.3 提前预警里世界裂隙爆发位置', 'Lv.5 千纸鹤群可在危急时刻组成灵力护盾'],
        ['tea-clubroom', '旧部室红茶结界', 'club_unity', '在堆满旧书的活动室泡一壶红茶，令此地成为绝对安全的净土', 'Lv.3 回活动室休整清除一切负面惊吓', 'Lv.5 任何闯入部室的怪谈都会乖乖坐下喝茶谈和'],
        ['gacha-luck', '小卖部欧皇手气', 'banter_charm', '深得校工大叔器重，总能抽中隐藏款炒面面包与稀有灵具', 'Lv.3 小卖部购物享八五折', 'Lv.5 开启扭蛋盲盒必出高品质奇物或能力卡'],
      ]),
    ],
    cardsPreset: {
      identity: [
        cardDef('cmp-id-prez', 'identity', '天生阴阳眼的散漫新任部长', 'rare', '看似上课爱看窗外发呆，关键时刻站在全社团最前面的可靠主心骨', {
          passiveTrait: '阴阳灵视与社团连携检定+2',
          bonusSkill: 'mirror-breach',
          bonusCurrency: 800,
        }),
        cardDef('cmp-id-transfer', 'identity', '转学而来的除灵世家叛逆继承人', 'epic', '厌倦家族死板规矩想过普通高中生活，实力却强得犯规', {
          passiveTrait: '灵光竹刀与结界破除检定+2',
          bonusSkill: 'kendo-exorcism',
        }),
        cardDef('cmp-id-hacker', 'identity', '校园新闻部怪谈专栏怪才', 'rare', '全校没有她/他挖不出的旧档案与八卦传闻', {
          passiveTrait: '怪谈考据与交涉检定+2',
          bonusSkill: 'rumor-trace',
          bonusCurrency: 600,
        }),
      ],
      ability: [
        cardDef('cmp-ab-bell', 'ability', '放课后夕阳钟声共鸣', 'rare', '逢魔时刻主场灵力沸腾，本次检定获得【优势】', {
          advantage: true,
        }),
        cardDef('cmp-ab-bond', 'ability', '「这就是第七调查部的羁绊！」', 'epic', '全员热血应援，本次检定总值 +4', {
          rollBonus: 4,
        }),
        cardDef('cmp-ab-bribe', 'ability', '塞给小怪谈一颗草莓牛奶糖', 'common', '甜味瞬间软化戒心，使本次净化或套话 DC -3', {
          dcShift: -3,
        }),
      ],
      item: [
        cardDef('cmp-it-key', 'item', '刻着「旧第七音乐室」的黄铜钥匙', 'rare', '三十年前就已经在平面图上消失的房间钥匙，每逢雨天傍晚会传来钢琴声'),
        cardDef('cmp-it-cat', 'item', '戴领结的黑猫副部长「煤球学长」', 'epic', '常年蹲在活动室窗台晒太阳，其实能听懂人话并在里世界迷宫带路'),
        cardDef('cmp-it-notice', 'item', '学生会下达的《限期废部观察通知书》', 'rare', '只要在本月学园祭前解决三桩校园异常委托，就能转为正式A级社团'),
      ],
    },
    directorOverrides: {
      revealStyle: 'mystery-box',
      pacingSpeed: 3,
      difficultyTier: 'balanced',
      chaosLevel: 45,
      partyEcology: 'pure-coop',
      resurrectionLaw: 'story-armor',
      fogOfWar: { maskHiddenSecrets: true, maskExactAffinity: true },
      romanceAndParty: {
        romanceMode: 'shuraba-comedy',
        romanceWeight: 65,
        jealousyTension: 45,
        partyAutonomy: 85,
        campEventFreq: 1,
      },
      worldLore: {
        genre: '青春校园轻奇幻 · 放课后怪谈调查社团与轻喜剧恋爱群像',
        powerTier: '灵能力高中生社团 vs 校园七大不可思议与三十年前的镜面学园执念',
        coreRules: '纯粹伙伴羁绊（pure-coop）+ 免死青春保护（story-armor）：兼顾解开怪谈背后感人青春旧事的温柔悬疑，以及天台便当、学园祭筹备、傲娇风纪委员查岗的高甜青春互动。',
        factionsText: '放课后第七异常调查部、铁面学生会风纪委员会、旧校舍七大不可思议守护灵。',
        worldCrisisLevel: 30,
        customNotes: '橘色夕阳、蝉鸣、汽水拉环声与里世界华丽奇幻镜面反差感十足，充满少年少女蓬勃朝气。',
      },
      boss: {
        enabled: true,
        name: '第七怪谈·「永不落幕的黄昏毕业礼」镜影校长',
        title: '试图将整座学园永久留驻在学园祭黄昏的千年古镜执念',
        archetype: 'anomaly-lord',
        phases: 2,
        currentPhase: 1,
        powerScale: 1.05,
        doomClock: { label: '学园祭黄昏日食与表里校舍重叠倒计时', value: 1, max: 7, note: '满格时全校师生都将被卷入无限循环的放课后黄昏' },
        foreshadowing: 'medium',
        allowWeaknessBreak: true,
        discoveredWeaknesses: [],
      },
    },
    blueprint: {
      corePremise: '为了保住只剩三名部员的「第七异常调查部」不被学生会废部，你们接下了调查旧校舍傍晚失踪传闻的委托——却意外发现每逢下午五点四十四分，西侧楼梯就会多出通往镜面里学园的第十三级台阶，而三十年前一段未唱完的毕业歌正唤醒整座校园的七大不可思议。',
      centralConflict: '逐一化解校园怪谈的执念危机、赢取傲娇学生会长的认可保住部室，并在学园祭日食到来前揭开第七怪谈的真正心愿。',
      routeBranches: [
        routeDef('route-seven', '七大怪谈·温柔净魂线', '不靠暴力抹杀，而是倾听并圆满每一桩校园传说的百年遗憾'),
        routeDef('route-festival', '学园祭典·王牌社团线', '把怪谈调查办成全校最火的学园祭鬼屋与乐队展演，彻底逆袭废部危机'),
        routeDef('route-mirror', '旧档寻踪·三十年前真相线', '联手初代老社长日记解开古镜封印，为三十年前的毕业礼画上句号'),
        routeDef('route-youth', '天台星空·后夜祭告白线', '在篝火晚会与天台微风中回应青梅学妹或傲娇会长的心跳心意'),
      ],
      endings: [
        endingDef('true', '真结局', '跨越三十年的毕业合唱：重归晴朗的晨光校舍', '解开全部怪谈心结并在礼堂与三十年前的残响共同奏完终曲', '古镜化作漫天樱花消散在晨风里，调查部荣升全校最受欢迎的特优社团，你们的青春故事才刚刚翻开最耀眼的一页。', 20),
        endingDef('heroic', '王道结局', '废部撤回！守护学园日常的无名英雄部', '漂亮击破镜影结界保护全校学园祭圆满落幕', '学生会长红着脸亲自把正式社团铜牌挂上旧活动室大门，放课后的红茶与吵闹日常得以永远延续。', 25),
        endingDef('bittersweet', '代价结局', '毕业季的空课桌：留存在相册里的不可思议', '危机平息但灵视之力随古镜消散，再也看不见曾陪伴你们的怪谈朋友们', '虽然黑猫学长变回了普通猫咪，但每当夕阳洒进旧部室窗台，你们都知道那些温柔的奇迹真实存在过。', 10),
        endingDef('twist', '颠覆结局', '表里共生：怪谈们打工营业的超人气奇幻部', '说服七大怪谈签下和平社团聘书，让幽灵学姐和镜妖成了部室常驻外援', '第七调查部从此成了全城灵异圈都要礼让三分的奇妙据点，每天放课后都热闹得像奇幻嘉年华。', 15),
        endingDef('bond', '羁绊结局', '后夜祭传说：篝火旁紧握双手就会永远在一起', '与心仪部员在学园祭篝火共舞达成校园传说祝福', '校广播站放起最后一首慢舞曲，喧闹操场边缘的树影下，她微烫的指尖轻轻勾住了你的校服第二颗纽扣。', 25),
        endingDef('doom', '坏结局', '活动室钥匙上交：变成自习室的落寞放课后', '未能在限期内化解异常且社团考核失败被强制解散', '搬空纸箱锁上旧部室木门的那天傍晚，走廊似乎再也没有出现过第十三级台阶。', 5),
      ],
    },
  },
  startingPlayer: {
    name: '神崎悠真',
    role: '樱见高中二年级 · 第七异常调查部新任部长',
    school: '私立樱见学园旧校舍304室',
    path: '天眼灵视 / 社团主心骨',
    realm: '二年级生（灵视觉醒者）',
    quote: '不管是难缠的怪谈还是废部通知书，放学铃响之后统统交给我处理吧。',
    note: '校服外套总敞开穿的清爽少年部长，天生能看见黄昏空气里的灵力波纹，正为保住大家最喜欢的部室奔走。',
    skills: ['阴阳灵视', '天台疾走', '温柔吐槽'],
    abilities: [
      { id: 'ab-spirit-gaze', name: '逢魔灵视', desc: '看穿隐藏在镜面与阴影后的怪谈真身及情绪色彩' },
      { id: 'ab-club-call', name: '部长点名号令', desc: '迅速协调部员站位打出一记默契配合' },
    ],
    items: ['第七调查部铜钥匙', '灵木练习竹刀', '小卖部草莓牛奶×2'],
    initialSkillLevels: { 'mirror-breach': 1, 'rumor-trace': 1 },
  },
  startingParty: [
    allyDef({
      id: 'ally-1',
      name: '白石凛音',
      publicRole: '借监督废部之名天天泡在部室的黑长直学生会副会长',
      school: '学生会风纪委员会',
      path: '神社巫女符咒 · 傲娇优等生',
      faction: 'ally',
      quote: '我、我才不是担心你们才跟过来的！只是以风纪委员身份监督你们不许在旧校舍乱搞封建迷信而已！',
      note: '成绩全校第一的清冷黑长直美少女，嘴上天天把「限期废部」挂在嘴边，书包里却偷偷背着一叠为你画好的护身灵符。',
      skills: ['巫女破魔符', '校规交涉', '古文考据'],
      items: ['学生会监督记录板', '手绘桔梗护身符袋'],
      vitals: [
        vital('vigor', '放课后活力', 92, 100, '', true),
        vital('resonance', '灵视共鸣能', 90, 90, ''),
        vital('sync', '部员默契度', 84, 100, ''),
      ],
      affinity: 38,
      trust: 45,
      stage: '暧昧拉扯',
      attitudeHint: '态度：口是心非的重度傲娇，一被你夸奖就会用记录板挡住发红的耳根',
      assistBonus: 2,
      memories: ['嘴上说要查封部室，昨天却偷偷驳回了剑道部抢占304活动室的申请'],
      secrets: [
        {
          category: 'motive',
          hint: '她书包夹层挂着的神社巫女铃铛，其实是只有白石本家除灵巫女才有的法器。',
          truth: '她正是守护本市灵脉的巫女世家大小姐，察觉旧校舍古镜异动怕你一个人涉险，才故意用「废部监督员」借口名正言顺天天粘在你身边护航。',
        },
      ],
    }),
    allyDef({
      id: 'ally-2',
      name: '星野小桃',
      publicRole: '重度中二病但灵感超准的一年级元气学妹部员',
      school: '第七异常调查部宣传委员',
      path: '塔罗占卜 · 灵异摄影',
      faction: 'ally',
      quote: '哼哼，吾之右眼已经感应到第十三阶梯的暗黑波动了！前辈快牵住我的手一起跳进异次元吧！',
      note: '左眼戴着装饰性白色眼罩（其实视力2.0）的可爱双马尾学妹，运营着全校点击量最高的怪谈情报博客。',
      skills: ['论坛情报网', '灵异快拍', '直觉占卜'],
      items: ['贴满水钻的拍立得', '自制魔王封印手账'],
      vitals: [
        vital('vigor', '放课后活力', 98, 100, '', true),
        vital('resonance', '灵视共鸣能', 82, 82, ''),
        vital('sync', '部员默契度', 90, 100, ''),
      ],
      affinity: 40,
      trust: 50,
      stage: '在意',
      attitudeHint: '态度：把前辈当无所不能的大英雄崇拜，常和凛音抢你旁边的沙发位',
      assistBonus: 2,
      memories: ['开学招新只有你认真听完了她的中二设定并笑着邀请她入部'],
      secrets: [
        {
          category: 'past',
          hint: '她手账本最后一页小心贴着一张小时候在旧校舍迷路被人牵出来的模糊涂鸦。',
          truth: '童年学园开放日她曾误入镜面走廊，是一位温柔的幽灵钢琴学姐把她送回现实，她加入调查部正是为了再向那位学姐道一声谢。',
        },
      ],
    }),
    allyDef({
      id: 'ally-3',
      name: '高桥飒太',
      publicRole: '怕鬼却讲义气的田径部王牌死党兼外援部员',
      school: '田径部 / 调查部挂名第三人',
      path: '百米冲刺 · 物理吐槽护卫',
      faction: 'ally',
      quote: '事先声明啊悠真！我只是凑够三个人头帮你们保住活动室蹭红茶的，待会儿真冒出鬼影我可背着器材包先跑——算了算了总不能丢下兄弟！',
      note: '阳光开朗的运动系少年死党，嘴上最怕鬼故事，真遇到危险却会抄起拖把挡在女生和兄弟前头。',
      skills: ['疾跑搬运', '体育系体魄', '小卖部抢购'],
      items: ['加重训练护腕', '装满盐巴的运动水壶'],
      vitals: [
        vital('vigor', '放课后活力', 110, 110, '', true),
        vital('resonance', '灵视共鸣能', 55, 55, ''),
        vital('sync', '部员默契度', 88, 100, ''),
      ],
      affinity: 35,
      trust: 55,
      stage: '熟稔',
      attitudeHint: '态度：最佳损友与气氛助攻王，关键时刻绝对靠得住',
      assistBonus: 1,
      memories: ['为你凑齐社团最低三人挂名人数不惜得罪田径部副教练'],
      secrets: [
        {
          category: 'motive',
          hint: '他对今晚失踪在旧校舍的广播部女生案件异常焦急。',
          truth: '失踪的广播部播音员正是他暗恋了半学期的邻班女生，他正拼命克服怕鬼毛病想亲手把人平安救回来。',
        },
      ],
    }),
  ],
  startingClues: [
    {
      id: 'clue-01',
      title: '下午5:44准时多出来的第十三级木楼梯',
      detail: '旧校舍西侧三楼原本只有十二级台阶，唯有在夕阳染红落地镜的逢魔时刻会浮现出通往倒影走廊的第十三阶，阶上落着一枚广播部徽章。',
      status: '第一怪谈入口',
      foundAt: '旧校舍西楼梯转角',
    },
  ],
  openingScene: {
    id: 'cmp-act1-opening',
    act: '第一幕 · 逢魔时刻',
    title: '夕阳古镜前的第十三级台阶',
    state: '进行中',
    summary: '下午五点四十四分的下课钟余音回荡在橘红色夕阳走廊里，西楼梯转角的大穿衣镜如同水面般泛起涟漪，原本十二级的木阶赫然延伸出了通往颠倒镜面校舍的第十三级，而镜中隐隐传来断续的《仰望师恩》钢琴曲！',
    goal: '赶在夕阳落山镜门闭合前探索第十三级阶梯入口，查明广播部同学失踪去向并化解第一道镜面怪谈考验。',
    context: [
      '【GM 场面】橘红色的晚霞透过樱见高中旧校舍高窗，将尘埃微粒照得如金粉飞舞。「叮咚——当咚——」五点四十四分的清校钟声刚落，走廊尽头那面三十年历史的黄铜框大穿衣镜突然泛起水波般的紫金涟漪！你们眼睁睁看着脚下明明只有十二级的老木楼梯发出「吱呀」轻响，在镜面交界处凭空浮现出了湿润微凉的第十三级台阶，台阶边缘静静躺着一枚亮晶晶的校园广播部领章，而镜子另一侧颠倒的紫暮走廊深处，正飘来一首弹到一半便卡住重来的忧伤钢琴声。',
      '【白石凛音 · 倒吸一口凉气迅速挡在你身侧半步，嘴上还在硬撑却已从袖中滑出一张桔梗灵符】「光、光的折射幻觉居然这么逼真……咳！神崎部长，校规严禁日落后滞留危楼，但既然发现了失踪学生的广播部徽章，本副会长就破例批准你们跟在我后面进去确认三分钟！不许离开我视线半步听到没有！」',
      '【星野小桃 · 激动得双马尾一翘，举起水钻拍立得咔嚓拍向镜面涟漪】「哇啊啊真出现了！第十三阶的黄昏镜界！前辈快看相纸显影——镜子天花板上倒挂着好多纸折风铃，而且钢琴声是从走廊尽头那间根本不存在的『第七音乐室』传出来的！」',
      '【高桥飒太 · 咽了口唾沫把整罐粗盐攥在手心，一咬牙捡起那枚广播部领章】「真是秋月同学的领章！悠真，那丫头肯定是不小心踩进去了……哥们儿今天豁出去了，你说怎么走我就怎么冲！」',
    ].join('\n\n'),
    partyBeats: [
      {
        actorId: 'ally-1',
        name: '白石凛音',
        mood: '傲娇紧绷',
        action: '假装整理袖口，悄悄把一张加护灵符塞进你的校服外袋并捏住衣角防走散',
        line: '「进镜子要是走丢了会很麻烦的，你、你牵着我的记录板边缘走也不是不行！」',
        relationHint: '生怕你在里世界迷失，借监督之名主动结阵护着你',
      },
      {
        actorId: 'ally-2',
        name: '星野小桃',
        mood: '兴奋闪亮',
        action: '翻开怪谈手账比对拍立得照片里的纸风铃阵型，拉住你另一边袖子晃了晃',
        line: '「前辈前辈！论坛传说踏上第十三阶时要倒着念校训才不会被镜妖调换左右方向哦！」',
        relationHint: '精准提供了校园怪谈的通关小窍门',
      },
      {
        actorId: 'ally-3',
        name: '高桥飒太',
        mood: '强装镇定',
        action: '深呼吸拍了拍脸颊鼓劲，把加重护腕扣紧充当开路先锋盾牌',
        line: '「只要悠真你在旁边指挥，就算真有幽灵学姐我也能礼貌鞠躬道歉！」',
        relationHint: '救人心切，全力信任你的带队判断',
      },
    ],
    choices: [
      '开启逢魔灵视牵手同步入镜：采纳小桃的倒念校训口诀，左手护着小桃、右手接过凛音灵符稳稳踏入镜面走廊直奔音乐室（阴阳灵视/逢魔切入检定）',
      '先做万全结界锚点：与白石凛音合作在现实镜框贴上巫女红线返程锚，顺便夸奖她的专业灵符看她脸红超常发挥（社团凝聚/巫女符咒检定）',
      '怪谈考据拆解琴声密码：细听镜中卡住的《仰望师恩》缺失音符，用手机或口哨接上后半句旋律引镜中引路灵主动开门（怪谈考据/温柔净魂检定）',
      '让飒太配合投石探路破除镜像陷阱：用拍立得闪光与粗盐测试走廊倒挂纸风铃的触发规律，迅速救出被困在浅层镜廊的广播部女生（社团身手/疾走检定）',
    ],
    choiceContexts: [
      '王道青春社团全员出击，兼顾两位女部员的互动好感与怪谈规则破译，顺畅切入里学园。',
      '稳固退路并直戳傲娇副会长萌点，不仅获得强力返程护盾加成，凛音好感与默契大幅飙升。',
      '最高雅温柔的解谜路线，不用动武即可与三十年前的音乐室执念建立善意共鸣。',
      '干脆利落的救人行动派路线，帮死党飒太在暗恋女生面前帅气救场，收获广播部全校声援。',
    ],
    selectionMode: 'single',
  },
};

const PRESET_15_PALACE_INTRIGUE = {
  id: 'palace-intrigue',
  index: 15,
  genreTag: '朝堂权谋',
  genreCategory: 'court-intrigue',
  icon: '👑',
  accentColor: '#eab308',
  badge: '派系博弈 · 暗卫谍战',
  title: '【朝堂权谋】朱雀长街：暗卫风云录',
  subtitle: '派系博弈、谍战与红颜 · 城府/武略/权势面板 · 暗桩情报行',
  episode: '第一局 · 雪夜诏狱的半块虎符',
  edition: '权谋谍战迷雾拉拢规则 v2.0',
  tagline: '朱雀街三尺瑞雪盖不住紫宸殿前的暗流。天子病重、储位悬空，你执掌天子亲军北镇抚司暗卫残部，一念落子便是从龙之功或满门抄斩。',
  worldFramework: {
    worldId: 'palace-intrigue',
    worldTitle: '朱雀长街：暗卫风云录',
    genreTag: '朝堂权谋',
    attributesSchema: [
      attr('scheming', '深沉城府', 14, '决定借刀杀人、朝堂奏对布局与看穿政敌连环阳谋的心计'),
      attr('martial_tactics', '暗卫武略', 13, '决定绣春夜袭、贴身护驾、禁军调兵与刑讯防刺'),
      attr('discernment', '识人辩伪', 13, '决定甄别门客忠奸、抓出双面细作与密信字迹真伪'),
      attr('espionage', '密谍布局', 13, '决定京城六部暗桩渗透、黑料罗织与飞鸽密道调度'),
      attr('court_grace', '风仪辞令', 12, '决定曲江夜宴纵横捭阖、拉拢长公主世家与折服清流名士'),
    ],
    vitalsSchema: [
      vital('hp', '性命安危', 95, 95, '冷箭毒酒防不胜防，写实权谋一旦身死族灭将不可复生', true),
      vital('power_influence', '朝堂权势', 75, 100, '调动缇骑、封锁城门与弹劾百官的实权筹码'),
      vital('imperial_trust', '圣眷与人心', 70, 100, '兼顾宫中帝心猜忌与麾下死士归心，失衡将遭兔死狗烹'),
    ],
    economyPreset: {
      currencyName: '内库金叶子',
      currencySymbol: '金',
      startingBalance: 360,
      tokenName: '朱雀玄铁调兵符',
      startingTokens: 2,
      shopName: '平康坊画舫暗阁 · 听风楼情报黑行',
      shopItems: [
        shopItem('pal-wine-imperial', '御赐鹿血暖身贡酒', 'consumable', 'common', 55, '驱散诏狱寒湿并稳固气血，恢复 35 点性命安危'),
        shopItem('pal-dossier-seal', '吏部考功司私密黑账折', 'consumable', 'rare', 110, '拿捏朝臣软肋使其噤声让步，立即恢复 30 点朝堂权势'),
        shopItem('pal-memorial-clean', '都察院清流联名保奏疏', 'consumable', 'rare', 120, '化解御前弹劾猜忌，提升 25 点圣眷与人心'),
        shopItem('pal-blade-brocade', '错金鸾鸟暗卫佩刀', 'equipment', 'rare', 190, '皇权特许先斩后奏，暗卫武略与威慑审讯检定 +2', {
          equipSlot: 'weapon',
          rollBonus: 2,
          targetSkills: ['night-raid', 'imperial-interrogate'],
        }),
        shopItem('pal-cloak-sable', '防箭金丝玄狐大氅', 'equipment', 'epic', 290, '内衬细密精钢鳞甲且气度雍容，遇刺防卫与王侯宴会辞令检定 +3', {
          equipSlot: 'armor',
          rollBonus: 3,
          targetSkills: ['banquet-parley'],
        }),
        shopItem('pal-ring-wax', '火漆密蜡铜印指环', 'equipment', 'rare', 170, '随时伪造或核验六部火票公文，密谍布局与识人辩伪检定 +2', {
          equipSlot: 'accessory',
          rollBonus: 2,
          targetSkills: ['mole-network', 'double-agent'],
        }),
        shopItem('pal-book-guigu', '《鬼谷纵横·揣摩捭阖内篇》', 'skillbook', 'rare', 150, '帝王心术与派系制衡秘要，研读后 +1 技能点', {
          targetSkills: ['faction-divide'],
        }),
        shopItem('pal-book-spy', '《武经密谍·京畿暗桩图》', 'skillbook', 'rare', 150, '详录皇城水关秘道与传信暗语，使用后 +1 技能点', {
          targetSkills: ['mole-network'],
        }),
        shopItem('pal-pack-scroll', '截获的相府蜡封密匣', 'mystery_pack', 'epic', 210, '熔开密蜡盲盒，随机开出王公隐秘把柄卡、权谋杀招卡或前朝遗宝奇物卡'),
        shopItem('pal-edict-pardon', '太后凤印免死特赦手诏', 'consumable', 'legendary', 560, '从大理寺天牢或贬谪途中强行捞回失陷暂离（MIA）的核心羽翼'),
      ],
    },
    skillTreePreset: [
      skillCat('grand-strategy', '帝王心术与纵横', '♟️', [
        ['faction-divide', '二桃杀三士连环计', 'scheming', '挑动东宫、晋王与权相三方互咬，坐收渔翁之利', 'Lv.3 借刀杀人与离间检定获得优势', 'Lv.5 不损一兵一卒令两大敌对权臣同朝倒台'],
        ['banquet-parley', '曲江夜宴舌战群儒', 'court_grace', '在诗词酒宴谈笑间拉拢寒门清流、折服世家贵女', 'Lv.3 拉拢中立朝臣与红颜知己成功率大幅提升', 'Lv.5 一席奏对令天子拍案倚为社稷孤臣'],
        ['scapegoat-shift', '金蝉脱壳移祸江东', 'scheming', '遭遇构陷栽赃时反手将罪证扣回政敌头上', 'Lv.3 朝堂自辩检定+2且不损圣眷', 'Lv.5 绝境翻盘反夺构陷者兵权官印'],
      ]),
      skillCat('shadow-espionage', '暗桩谍网与反间', '🦅', [
        ['mole-network', '京畿百坊听风网', 'espionage', '唤醒潜伏在茶楼、教坊与王府后院的暗桩耳目', 'Lv.3 提前一幕洞悉政敌夜袭与弹劾动向', 'Lv.5 京城之内任何密谈皆在半个时辰内呈于你案头'],
        ['double-agent', '反间策反诛心术', 'discernment', '抓出己方内鬼并喂以假情报反钓幕后黑手', 'Lv.3 甄别同伴与幕僚隐藏阵营检定+3', 'Lv.5 成功策反敌方核心心腹在决战夜倒戈开关'],
        ['forgery-cipher', '摹迹密信破译', 'espionage', '破解梵文数字暗码并惟妙惟肖摹写权贵手书', 'Lv.3 文书伪造与密函破译检定获得优势', 'Lv.5 一纸假调令即可骗开九门城防铁闸'],
      ]),
      skillCat('imperial-blade', '北镇抚司雷霆武略', '🗡️', [
        ['night-raid', '雪夜缇骑破门斩', 'martial_tactics', '率精锐暗卫于宵禁之后闪电抄家擒贼，不走漏半点风声', 'Lv.3 夜战突袭与刺杀反制检定+2', 'Lv.5 万军护卫之中取叛军统帅首级如探囊取物'],
        ['imperial-interrogate', '诏狱攻心审讯', 'discernment', '不靠酷刑屈打成招，仅凭心理威压击溃死士牙关', 'Lv.3 审讯活口必吐出幕后上线真名', 'Lv.5 令被擒刺客彻底折服转为你的死忠暗影'],
        ['bodyguard-formation', '玄甲护驾困龙阵', 'martial_tactics', '在宫变冷箭与火药伏击中筑起滴水不漏的铁壁', 'Lv.3 护卫同伴与要员免遭暗算伤害减半', 'Lv.5 玄武门决战夜以百骑硬撼三千叛军步甲'],
      ]),
      skillCat('power-base', '财权兵符与民心', '🏛️', [
        ['treasury-audit', '盐铁漕运查账', 'scheming', '清查贪墨亏空充实北镇抚司秘密军饷，断政敌财路', 'Lv.3 抄没与查案金叶子收益+40%', 'Lv.5 掌控江南漕运命脉富可敌国'],
        ['elite-recruit', '寒门豪杰招贤馆', 'court_grace', '不拘一格提拔怀才不遇的寒门谋士与江湖奇人', 'Lv.3 已拉拢盟友援护检定加值+1', 'Lv.5 麾下谋臣猛将如云，进可辅政退可裂土'],
        ['city-curfew', '九门金吾戒严令', 'martial_tactics', '借查案之名接管朱雀长街巡防，锁死京师棋盘', 'Lv.3 朝堂权势上限与恢复速度提升', 'Lv.5 宫变之夜一言可定九门开阖谁掌乾坤'],
      ]),
    ],
    cardsPreset: {
      identity: [
        cardDef('pal-id-commander', 'identity', '最年轻的北镇抚司指挥佥事', 'epic', '天子亲手提拔的寒门孤臣，无世家姻亲牵绊，手握诏狱直奏密匣', {
          passiveTrait: '暗卫武略与深沉城府检定+2',
          bonusSkill: 'night-raid',
          bonusCurrency: 100,
        }),
        cardDef('pal-id-strategist', 'identity', '算无遗策的隐世帝师传人', 'rare', '胸藏纵横韬略，入京只为在这盘天下棋局中择明主落子', {
          passiveTrait: '识人辩伪与纵横离间检定+2',
          bonusSkill: 'faction-divide',
        }),
        cardDef('pal-id-spymaster', 'identity', '听风楼幕后少东家', 'rare', '表面是风流纨绔，实则握着半朝重臣在平康坊的私密画押账', {
          passiveTrait: '密谍布局与风仪辞令检定+2',
          bonusSkill: 'mole-network',
          bonusCurrency: 120,
        }),
      ],
      ability: [
        cardDef('pal-ab-decree', 'ability', '亮出御赐便宜行事金牌', 'epic', '皇命如山百官辟易，本次威慑或调兵检定总值 +4', {
          rollBonus: 4,
        }),
        cardDef('pal-ab-chess', 'ability', '提前三步埋下的暗桩活棋', 'rare', '早有后手接应，本次权谋或潜入检定获得【优势】', {
          advantage: true,
        }),
        cardDef('pal-ab-blackmail', 'ability', '轻飘飘点出对方小妾私宅账目', 'common', '一句话令政敌冷汗湿透朝服，使本次交涉或逼退 DC -3', {
          dcShift: -3,
        }),
      ],
      item: [
        cardDef('pal-it-tally', 'item', '染血的玄铁京营左半虎符', 'legendary', '前任指挥使遇刺身亡前死死攥在掌心的兵符，集齐右半即可调动城外五万北大营铁骑'),
        cardDef('pal-it-list', 'item', '半卷被火烧残的《癸巳宫变同党录》', 'epic', '隐约可见三个当朝一品大员的字号偏旁，是所有人欲除之而后快的催命符'),
        cardDef('pal-it-hairpin', 'item', '长公主府私赐的凤尾白玉簪', 'rare', '持此玉簪可在宵禁后畅通无阻踏入昭阳长公主别院密议'),
      ],
    },
    directorOverrides: {
      revealStyle: 'gradual-iceberg',
      pacingSpeed: 3,
      difficultyTier: 'hardcore',
      chaosLevel: 45,
      partyEcology: 'fog-recruitment',
      resurrectionLaw: 'realistic-no-resurrection',
      fogOfWar: { maskHiddenSecrets: true, maskExactAffinity: true },
      romanceAndParty: {
        romanceMode: 'free-organic',
        romanceWeight: 55,
        jealousyTension: 45,
        partyAutonomy: 80,
        campEventFreq: 2,
      },
      worldLore: {
        genre: '架空古典朝堂权谋与暗卫谍战 · 派系纵横与红颜乱世棋局',
        powerTier: '庙堂权术 + 顶尖暗卫刺客交锋（一步踏错万劫不复的高智商权谋）',
        coreRules: '迷雾甄别拉拢（fog-recruitment）+ 写实永死铁律（realistic-no-resurrection）：满朝朱紫无人绝对纯粹，长公主、教坊花魁与副千户各有政治诉求与隐秘底牌，能识人善用者可得天下倾心相助。',
        factionsText: '北镇抚司孤臣暗卫、野心勃勃的权相严党、手握清流人脉的昭阳长公主府、窥伺九五之尊的晋王藩邸。',
        worldCrisisLevel: 74,
        customNotes: '重台词机锋、政治利益交换、雪夜宫灯意境与「乱世权谋中唯一真心」的高张力情感拉扯。',
      },
      boss: {
        enabled: true,
        name: '当朝首辅严嵩渊 & 晋王玄甲死士营',
        title: '企图趁元宵大朝会矫诏逼宫夺位的权臣藩王合流集团',
        archetype: 'mastermind',
        phases: 3,
        currentPhase: 1,
        powerScale: 1.3,
        doomClock: { label: '上元灯节宫变与天子病危倒计时', value: 1, max: 7, note: '满格时上元夜九门落锁，逼宫叛军将直扑紫宸殿' },
        foreshadowing: 'high',
        allowWeaknessBreak: true,
        discoveredWeaknesses: [],
      },
    },
    blueprint: {
      corePremise: '腊月大雪夜，你的恩师兼前任北镇抚司指挥使在押送「京营左半虎符」回宫途中遭蒙面死士截杀，临终将半块虎符与一份烧残的叛党名册交到你手中。次日早朝权相反诬北镇抚司监守自盗限七日破案，你必须在各方势力绞杀的朱雀长街杀出一条翻天之路。',
      centralConflict: '追查另一半虎符下落粉碎上元夜逼宫阴谋，并在皇权更迭的滔天巨浪中择定你与挚爱红颜的最终立场——做扶大厦之将倾的忠臣、拥立新君的权臣，还是携手归隐的幕后执棋人。',
      routeBranches: [
        routeDef('route-regent', '从龙辅政·拥立明主线', '与昭阳长公主结成政治与情感铁盟，肃清严党晋王扶新政登基'),
        routeDef('route-spynet', '无间暗影·只手遮天线', '织就笼罩六部与平康坊的听风大网，不流血策反叛军内应反戈一击'),
        routeDef('route-justice', '白衣铁血·清朗乾坤线', '联手寒门御史与北营忠勇将士，于金銮殿当众呈上铁证诛杀国贼'),
        routeDef('route-retreat', '假死扁舟·烟雨江南线', '平定宫变大局后在功高震主前金蝉脱壳，携知己泛舟江南不问朝事'),
      ],
      endings: [
        endingDef('true', '真结局', '紫宸日出：执掌天下棋局的摄政柱石', '合璧双虎符平定上元宫变，肃清奸党并开创海晏河清之世', '上元灯火重明朱雀长街，百官于丹墀下躬身听命，你守住了恩师遗志，也握住了护佑苍生与身边人的无上权柄。', 15),
        endingDef('heroic', '王道结局', '血洗玄武门：一刀定乾坤的护国功臣', '率北镇抚司与勤王铁骑正面挫败逼宫叛军保住社稷', '天子亲解御袍覆于你染血玄甲之上，北镇抚司威名震慑四夷，奸佞再不敢窥伺神器。', 25),
        endingDef('bittersweet', '代价结局', '孤臣高处不胜寒：雪满长安的无字碑', '赢下所有权谋棋局位极人臣，却在猜忌漩涡中失去了最纯粹的旧友', '站在紫宸殿最高处的玉阶回望，朱雀长街万家灯火辉煌，却再无人唤你当年初入京城时的表字。', 15),
        endingDef('twist', '颠覆结局', '凤鸣九天：托举女帝临朝的幕后执剑人', '助昭阳长公主以雷霆手腕废黜昏庸诸王登临大宝', '日月当空改换新天，龙椅之上的新帝与阶下执刀的你隔着百官相视而笑，共享万里江山。', 15),
        endingDef('bond', '羁绊结局', '扁舟入画：朱雀雪尽后的江南桃花坞', '在巅峰急流勇退假死脱身，与生死倾心的红颜共赴烟水人间', '朝堂史书只记指挥使于宫变夜焚楼殉职，唯有太湖烟波画舫上多了一对煮茶听曲的璧人。', 20),
        endingDef('doom', '坏结局', '诏狱寒灰：午门风雪中的折断绣春刀', '权势与圣眷崩盘沦为弃子，或上元宫变失守满盘皆输', '大雪无声覆盖了午门石阶，史笔由胜利者任意涂改，往事成空。', 10),
      ],
    },
  },
  startingPlayer: {
    name: '谢长缨',
    role: '北镇抚司新任掌印佥事',
    school: '天子亲军北镇抚司',
    path: '诡道权谋 / 暗卫刀术',
    realm: '正四品亲军掌印',
    quote: '朱雀街的雪越白，底下的血就越热。想拿北镇抚司当替罪羊，先看看牙口够不够硬。',
    note: '身披墨色金绣暗卫大氅立于诏狱廊下，怀揣恩师染血的左半玄铁虎符，面对朝堂限期七日的催命金牌面色沉静。',
    skills: ['揣摩帝心', '雪夜快刀', '暗桩反间'],
    abilities: [
      { id: 'ab-cold-gaze', name: '鹰视诛心', desc: '仅凭眼神与半句敲打便令心虚下属露出马脚' },
      { id: 'ab-shadow-whistle', name: '玄鸟暗哨', desc: '召唤潜伏街巷的北镇抚司暗哨递送急报或封锁后巷' },
    ],
    items: ['错金暗卫佩刀', '染血的京营左半虎符', '北镇抚司掌印牙牌'],
    initialSkillLevels: { 'faction-divide': 1, 'double-agent': 1 },
  },
  startingParty: [
    allyDef({
      id: 'ally-1',
      name: '萧明凰（昭阳长公主）',
      publicRole: '深居简出却执掌宗室清流话语权的皇姐长公主',
      school: '昭阳长公主府',
      path: '帝王权术 · 世家纵横',
      faction: 'neutral-recruitable',
      quote: '谢佥事，父皇病榻前如今只剩群狼环伺。本宫借你一把东宫旧部暗剑，你拿什么诚意还本宫一片朗朗乾坤？',
      note: '雍容冷艳、气度不输帝王的当朝嫡长公主，昨夜刚秘密派女官送来白玉簪邀你雪亭对弈。',
      skills: ['皇室威仪', '朝局制衡', '清流号召'],
      items: ['凤纹暖手铜炉', '先皇后遗诏密印'],
      vitals: [
        vital('hp', '性命安危', 85, 85, '', true),
        vital('power_influence', '朝堂权势', 92, 100, ''),
        vital('imperial_trust', '圣眷与人心', 88, 100, ''),
      ],
      affinity: 24,
      trust: 30,
      stage: '初识',
      attitudeHint: '态度：居高临下审视你的锋芒与器量（若展露破局大才可结为最强同盟与知己）',
      assistBonus: 2,
      memories: ['殿前奏对时唯有你不卑不亢顶回了首辅严嵩渊的发难，令她在珠帘后多看了两眼'],
      secrets: [
        {
          category: 'motive',
          hint: '她书案上的《资治通鉴》常年翻在女主临朝称制那一卷，并非只做诸弟争储的看客。',
          truth: '她早已看透东宫软弱与晋王残暴，心中藏着亲自摄政乃至问鼎至高皇权的宏图，正在寻找一位寒门出身、可托付兵权与真心的执剑重臣。',
        },
      ],
    }),
    allyDef({
      id: 'ally-2',
      name: '燕惊鸿',
      publicRole: '平康坊第一琵琶名伎 · 听风楼情报主事',
      school: '平康坊玉茗画舫',
      path: '琵琶杀音 · 烟花谍网',
      faction: 'ally',
      quote: '大人今夜来画舫是听奴家弹《十面埋伏》呢，还是想知道昨夜晋王世子在隔壁雅间给哪位兵部侍郎塞了十万两银票？',
      note: '千娇百媚却心细如发的红颜谍首，借名伎身份游走于王公夜宴，是你在暗面最敏锐的眼睛。',
      skills: ['宴席窃密', '易容乔装', '弦音暗器'],
      items: ['藏刃紫檀琵琶', '百官私密画押册'],
      vitals: [
        vital('hp', '性命安危', 86, 86, '', true),
        vital('power_influence', '朝堂权势', 78, 100, ''),
        vital('imperial_trust', '圣眷与人心', 75, 100, ''),
      ],
      affinity: 38,
      trust: 46,
      stage: '暧昧拉扯',
      attitudeHint: '态度：风情万种下藏着唯独对你的赤诚，宁肯得罪相府也要替你递消息',
      assistBonus: 2,
      memories: ['三年前是你亲手斩断教坊恶霸将她赎为自由籍，她甘愿留掌听风楼为你织网'],
      secrets: [
        {
          category: 'past',
          hint: '每逢提及十年前河西军饷冤案的苦主名单，她调弦的指尖总会渗出一丝血痕。',
          truth: '她本是十年前被首辅严嵩渊构陷抄家的户部侍郎幼女，平生唯二心愿便是亲眼看严党覆灭，以及在尘埃落定后与你远离京华是非之地。',
        },
      ],
    }),
    allyDef({
      id: 'ally-3',
      name: '陆沉舟',
      publicRole: '北镇抚司留守副千户（恩师旧部师兄）',
      school: '北镇抚司诏狱司',
      path: '铁腕刑名 · 重弩布防',
      faction: 'neutral-recruitable',
      quote: '师弟，老大人尸骨未寒，诏狱里关着的那名活口刺客刚才差点被狱卒灭口——司里已经有内鬼了！',
      note: '面容冷硬带刀疤的实权副千户，掌控诏狱三百缇骑，对你既有一门同出的情分，也因掌印之位旁落有一丝复杂心结。',
      skills: ['缇骑统率', '诏狱布防', '重刀搏杀'],
      items: ['诏狱三层铁门总钥', '神臂破甲弩'],
      vitals: [
        vital('hp', '性命安危', 108, 108, '', true),
        vital('power_influence', '朝堂权势', 80, 100, ''),
        vital('imperial_trust', '圣眷与人心', 72, 100, ''),
      ],
      affinity: 20,
      trust: 32,
      stage: '初识',
      attitudeHint: '态度：正处于忠义与相府威逼的摇摆边缘（若以诚御下可彻底收心，若猜忌过甚恐生变故）',
      assistBonus: 2,
      memories: ['昨夜冒雪替你收殓了恩师遗体并第一时间封锁了诏狱活口牢房'],
      secrets: [
        {
          category: 'allegiance',
          hint: '相府管家昨夜曾秘密往陆家老宅送过一匣名贵续命参药。',
          truth: '严党抓了他病重的老母变相要挟他交出诏狱活口——他至今仍咬牙硬扛尚未背叛师门，只要你帮他暗中转移家眷，他必为你肝脑涂地死战到底！',
        },
      ],
    }),
  ],
  startingClues: [
    {
      id: 'clue-01',
      title: '诏狱水牢仅存的一名断舌死士活口',
      detail: '昨夜伏击前任指挥使的三十名玄甲死士仅此一人重伤被擒，虽自断舌头，虎口老茧却是边军精锐制式重弩手独有。',
      status: '核心突破口',
      foundAt: '北镇抚司诏狱丙字水牢',
    },
    {
      id: 'clue-02',
      title: '同时送抵案头的两封风雪夜帖',
      detail: '一封是昭阳长公主邀你子时赴城郊梅林别院独弈，另一封是燕惊鸿急报相府大公子今夜在平康坊密会京营副将。',
      status: '分身抉择',
      foundAt: '北镇抚司签押房',
    },
  ],
  openingScene: {
    id: 'pal-act1-opening',
    act: '第一幕 · 风雪镇抚司',
    title: '诏狱劫囚警讯与朱雀街的三方棋局',
    state: '进行中',
    summary: '鹅毛大雪压弯北镇抚司飞檐，签押房炭盆微红。陆沉舟刚禀报水牢发现毒杀活口的内鬼端倪，门外忽报首辅严党派大理寺少卿持尚方钧令强行上门提审那名唯一活口，而长公主别院与平康坊画舫的密报亦在案头待决！',
    goal: '保住诏狱唯一刺客活口不落入严党灭口之手，并在首夜敲定揪出司内细作与结盟借势的第一步落子。',
    context: [
      '【GM 场面】大雪纷飞的黄昏，朱雀长街宵禁暮鼓沉沉擂响。北镇抚司签押房内烛火摇晃，案头并排摆着恩师染血的左半玄铁虎符与两封烫手密帖。忽然前院传来杂沓马蹄与甲叶碰撞声——首辅严嵩渊竟抢先发难，指使大理寺少卿带着五十名兵马司甲士堵在镇抚司大门外，打着「三司会审」的幌子要立刻提走水牢里那名唯一的刺客活口，摆明了要在半路杀人灭口！',
      '【陆沉舟 · 按刀大步跨入堂内，肩头积雪未化，沉声抱拳】「掌印师弟！大理寺姓郭的狗官已经闯进仪门了，水牢当值狱丞刚刚畏罪服毒，说明严党在我们司里还不止一条暗线。你只要一句话，师兄我就算拼掉顶上乌纱也替你拔刀把他们顶回去！」',
      '【萧明凰（借随行女官密传凤笺与口谕立于侧廊屏风后） · 清冷威严的女声隔屏传来】「谢佥事若此刻与三司硬拼动刀，明日早朝严党便有借口参你抗旨谋逆。本宫的车驾就在后巷——把活口换上宫婢衣裳塞进本宫仪仗带去梅林别院密审，不知谢大人敢不敢赌本宫这份诚意？」',
      '【燕惊鸿（飞鸽密筒刚由暗哨呈上，附一枚胭脂香囊）】「大人亲启：相府大公子此刻正在奴家画舫顶层与京营副将交割右半虎符拓印！严党去镇抚司提人是声东击西，若大人能分身或设调虎离山计来平康坊一趟，今夜或可人赃并获！」',
    ].join('\n\n'),
    partyBeats: [
      {
        actorId: 'ally-1',
        name: '萧明凰（昭阳长公主）',
        mood: '雍容执棋',
        action: '亲乘凤辇停驻北镇抚司后巷风雪中，隔着屏风静观你如何在绝境下第一子',
        line: '「本宫只看重能借势破局的聪明人，谢长缨，别让本宫失望。」',
        relationHint: '亲自冒险以皇室仪仗为你解围，既是大恩亦是考校',
      },
      {
        actorId: 'ally-2',
        name: '燕惊鸿',
        mood: '兰心急智',
        action: '已在平康坊玉茗画舫备好醒酒汤改换迷香，拖住相府公子与京营副将等候你的后手',
        line: '「琵琶曲奴家能替大人多弹三巡，只盼大人平安破局。」',
        relationHint: '孤身在风月场替你拖住另一条虎符大鱼',
      },
      {
        actorId: 'ally-3',
        name: '陆沉舟',
        mood: '沉毅待命',
        action: '右手紧握刀柄守在签押房阶前，三百镇抚司缇骑皆看你们师兄弟二人脸色行事',
        line: '「北镇抚司的门槛要是让外人随便踩，今后兄弟们还怎么替老大人报仇！」',
        relationHint: '渴望你给予绝对信任，同时也承受着家眷受胁的隐痛',
      },
    ],
    choices: [
      '李代桃僵借凤辇脱壳：将服毒死去的叛徒狱丞易容成活口抬给大理寺交差反咬严党劫狱，真活口随长公主凤辇秘密押赴梅林共审（深沉城府/风仪辞令检定）',
      '声东击西夜袭平康坊：命陆沉舟持掌印牙牌在前堂按律拖住大理寺两个时辰，自己换便衣潜入玉茗画舫与燕惊鸿里应外合截获虎符密账（密谍布局/暗卫武略检定）',
      '关门抓鬼先安内攘外：当堂用恩师旧情与敏锐洞察点破陆沉舟家眷受胁隐忧，派精锐抢先接走陆母彻底收服三百缇骑死心，再堂皇震退来犯官兵（识人辩伪/风仪辞令检定）',
      '诏狱攻心速审真凶：在大理寺进门前一刻亲自下水牢用边军虎符与军饷冤情击穿断舌死士心理防线，令其当场指认幕后买凶主使（识人辩伪/诏狱攻心检定）',
    ],
    choiceContexts: [
      '殿堂级权谋妙手，一举把灭口黑锅反扣给大理寺，并顺势登上长公主凤辇开启皇姐强强联手线。',
      '谍战奇袭高收益路线，识破严党调虎离山诡计，直扑画舫与红颜知己燕惊鸿联手拿到右半虎符关键线索。',
      '帝王御下收心神来之笔，彻底拔除内部隐患将陆沉舟变为生死不叛的铁血左膀右臂，朝堂权势大涨。',
      '快刀斩乱麻直取核心口供，在三司会审当场把证据拍在大理寺少卿脸上立威扬名。',
    ],
    selectionMode: 'single',
  },
};

const PRESET_16_STEAMPUNK_AIRSHIP = {
  id: 'steampunk-airship',
  index: 16,
  genreTag: '蒸汽朋克',
  genreCategory: 'steampunk',
  icon: '⚙️',
  accentColor: '#d97706',
  badge: '齿轮雾都 · 以太飞艇',
  title: '【蒸汽朋克】发条雾都：以太飞艇团',
  subtitle: '齿轮炼金与空贼飞艇 · 以太压/机械学/声望面板 · 皇家工坊',
  episode: '第一航程 · 大钟塔浓雾上的黄金浮岛图',
  edition: '维多利亚蒸汽飞艇规则 v2.0',
  tagline: '黄铜齿轮咬合着滚烫蒸汽，苍穹云海之上空贼与皇家铁甲舰齐飞——拉响汽笛，我们的飞艇只向天空与自由脱帽！',
  worldFramework: {
    worldId: 'steampunk-airship',
    worldTitle: '发条雾都：以太飞艇团',
    genreTag: '蒸汽朋克',
    attributesSchema: [
      attr('clockwork', '精密机械学', 14, '决定差分机破译、发条自动人偶改造与飞艇涡轮抢修'),
      attr('aether_alchemy', '以太炼金', 13, '决定高纯青金以太调配、炼金炸弹合成与云海雷暴引流'),
      attr('helmsman', '飞艇操舵', 13, '决定云层穿行规避防空炮、撞角接舷与气流急转机动'),
      attr('duelist', '火枪剑术', 12, '决定燧发转轮铳连射、护手刺剑甲板决斗与抓钩荡索'),
      attr('gentry_flair', '绅士名流度', 11, '决定皇家博览会交际、空贼黑港威望与赞助商谈判'),
    ],
    vitalsSchema: [
      vital('hp', '护甲与生命', 95, 95, '高空坠落与火枪铅弹致命无情，写实法则阵亡不可复生', true),
      vital('aether_bar', '以太锅炉压力', 85, 100, '驱动飞艇加力螺旋桨、电弧副炮与炼金外骨骼的蒸汽压能'),
      vital('sky_reputation', '云海传奇声望', 75, 100, '名震雾都与空贼群岛的船团声誉，决定港口补给特权与盟友响应'),
    ],
    economyPreset: {
      currencyName: '皇家齿轮金先令',
      currencySymbol: '￡',
      startingBalance: 260,
      tokenName: '皇家学会专利金章',
      startingTokens: 2,
      shopName: '泰晤士空中三号码头 · 发条匠与皇家炼金工坊',
      shopItems: [
        shopItem('stm-tonic-gin', '薄荷以太提神金酒药剂', 'consumable', 'common', 38, '雾都水手急救良药，立即恢复 35 点护甲与生命'),
        shopItem('stm-coal-aether', '高浓缩苍蓝以太晶炭盒', 'consumable', 'common', 42, '投入随身炉芯瞬间恢复 40 点以太锅炉压力'),
        shopItem('stm-bomb-smoke', '炼金浓雾致盲铜球弹', 'consumable', 'rare', 85, '在甲板或街道炸开金色蒸汽云，脱身或接舷突袭稳操胜券'),
        shopItem('stm-pistol-tesla', '双管电弧转轮燧发铳', 'equipment', 'rare', 155, '兼具铅弹与高压电弧击晕，火枪剑术与甲板接舷检定 +2', {
          equipSlot: 'weapon',
          rollBonus: 2,
          targetSkills: ['deck-duel', 'broadside-cannon'],
        }),
        shopItem('stm-goggles-brass', '多镜片黄铜差分瞄准风镜', 'equipment', 'epic', 230, '看穿云雾风速与机械齿轮卡点，机械学与飞艇操舵检定 +3', {
          equipSlot: 'accessory',
          rollBonus: 3,
          targetSkills: ['airship-ace', 'automaton-hack'],
        }),
        shopItem('stm-coat-steam', '气压缓冲绅士猎装风衣', 'equipment', 'rare', 145, '内藏微型降落气囊与抓钩发射器，高空跳帮与防卫检定 +2', {
          equipSlot: 'armor',
          rollBonus: 2,
          targetSkills: ['grappling-board'],
        }),
        shopItem('stm-book-babbage', '《巴贝奇三阶差分密码机手稿》', 'skillbook', 'rare', 130, '雾都机械密码学圣经，研读后 +1 技能点', {
          targetSkills: ['automaton-hack'],
        }),
        shopItem('stm-book-cloud', '《风暴眼平流层季风海图》', 'skillbook', 'rare', 130, '掌握借雷暴洋流高速滑翔秘技，使用后 +1 技能点', {
          targetSkills: ['airship-ace'],
        }),
        shopItem('stm-pack-box', '皇家学会封存的发条八音密码匣', 'mystery_pack', 'epic', 175, '拧满发条开启盲盒，随机获得古炼金奇物卡、蒸汽战术卡或贵族私掠许可证'),
        shopItem('stm-balloon-rescue', '自动寻标高空救生飞艇信标', 'consumable', 'epic', 240, '从云海孤岛接回因坠舰跳伞暂离（MIA）的船员重返母舰'),
      ],
    },
    skillTreePreset: [
      skillCat('sky-navigation', '飞艇空战与操舵', '🎈', [
        ['airship-ace', '雷暴云海极限操舵', 'helmsman', '驾驭以太飞艇贴着大钟塔尖与雷云翻滚机动甩开铁甲舰', 'Lv.3 飞艇追逐与规避炮火检定获得优势', 'Lv.5 借积雨云闪电直接为全船以太炉瞬间回满超频'],
        ['broadside-cannon', '弦侧蒸汽排炮齐射', 'clockwork', '精准测算风偏提前量轰碎敌舰气囊与螺旋桨舵机', 'Lv.3 舰炮射击检定+2', 'Lv.5 一轮链弹齐射无损瘫痪皇家主力巡空舰'],
        ['grappling-board', '飞索荡舷跳帮战', 'duelist', '抓钩锁死敌舰栏杆率水手凌空荡过云海夺占甲板', 'Lv.3 高空机动与跳帮突袭检定+2', 'Lv.5 如入无人之境生擒敌方舰长夺船而归'],
      ]),
      skillCat('gear-alchemy', '发条工造与炼金', '⚙️', [
        ['automaton-hack', '差分机与人偶改写', 'clockwork', '拆解黄铜守卫自动人偶的打孔纸带指令令其倒戈', 'Lv.3 机械开锁与机关瘫痪检定获得优势', 'Lv.5 现场拼装一台忠心耿耿的发条骑士人偶协同作战'],
        ['aether-brew', '青金以太超压调合', 'aether_alchemy', '调配高爆炼金火油、防腐酸雾与护盾电离层', 'Lv.3 以太消耗降低30%且炼金道具威力倍增', 'Lv.5 炼出传说级贤者之石核心赋予飞艇永久浮空力'],
        ['boiler-mend', '战火轮机带压抢修', 'clockwork', '在蒸汽泄漏的灼热机舱三锤两扳手堵死裂管恢复动力', 'Lv.3 抢修检定额外恢复30点护甲与炉压', 'Lv.5 绝境超压运转亦绝不发生炸炉事故'],
      ]),
      skillCat('fog-gentleman', '雾都绅士与决斗', '🎩', [
        ['deck-duel', '手杖刺剑与转轮快枪', 'duelist', '左手电弧火铳破防、右手绅士刺剑挑落对手礼帽', 'Lv.3 单挑决斗与近距射击检定+2', 'Lv.5 优雅一击缴械敌方王牌军官赢得全场喝彩'],
        ['salon-wit', '世博沙龙机锋交际', 'gentry_flair', '在煤气灯晚宴上与公爵夫人、大发明家谈笑换取机密', 'Lv.3 上流社会交涉与拉拢赞助检定获得优势', 'Lv.5 拿到女王亲署皇家私掠特许状合法横行云海'],
        ['corsair-code', '空贼浮港义气盟约', 'gentry_flair', '遵守云海盗亦有道准则，折服自由空贼团为你开路', 'Lv.3 皇家工坊与黑港补给享八五折', 'Lv.5 决战时召唤十艘自由空贼快艇组成狼群助阵'],
      ]),
      skillCat('sky-ruins', '天空遗迹探险学', '🧭', [
        ['laputa-compass', '磁暴浮岛罗盘定位', 'aether_alchemy', '穿透永不消散的高空白雾锁定远古失落天空城方位', 'Lv.3 探索云海遗迹必获额外金先令与以太晶', 'Lv.5 找出直抵天空城核心太阳炉的秘密风道'],
        ['parachute-save', '气压翼紧急救援', 'helmsman', '在甲板崩裂坠落千钧一发之际俯冲接住失足同伴', 'Lv.3 同伴高空遇险豁免检定+3', 'Lv.5 全团拥有绝对制空保障零坠亡隐患'],
        ['tea-cabin', '舰长室下午茶时光', 'gentry_flair', '哪怕窗外炮火连天，红茶司康饼也要配银茶具优雅慢品', 'Lv.3 船舱茶叙大幅提升船员好感与士气声望', 'Lv.5 镇定自若的绅士风度令全团免疫恐慌与眩晕'],
      ]),
    ],
    cardsPreset: {
      identity: [
        cardDef('stm-id-captain', 'identity', '驾驶「信天翁号」的绅士空贼船长', 'epic', '只劫贪腐东印度飞艇从不伤平民的雾都怪盗传奇', {
          passiveTrait: '飞艇操舵与云海声望检定+2',
          bonusSkill: 'airship-ace',
          bonusCurrency: 70,
        }),
        cardDef('stm-id-inventor', 'identity', '被皇家学会除名的天才炼金机械师', 'rare', '因为提出永动以太炉构想触动煤炭寡头利益而自己造船追梦', {
          passiveTrait: '精密机械与以太炼金检定+2',
          bonusSkill: 'automaton-hack',
        }),
        cardDef('stm-id-agent', 'identity', '女王陛下秘密航空署退役特工', 'rare', '手杖里藏着纯银刺剑，礼帽下藏着半个帝国的军事航线图', {
          passiveTrait: '火枪剑术与沙龙交际检定+2',
          bonusSkill: 'deck-duel',
          bonusCurrency: 60,
        }),
      ],
      ability: [
        cardDef('stm-ab-valve', 'ability', '「拉开三号以太超压总阀！」', 'epic', '青蓝蒸汽喷涌螺旋桨狂啸，本次检定总值 +4', {
          rollBonus: 4,
        }),
        cardDef('stm-ab-monocle', 'ability', '黄铜差分镜精密锁死齿轮缝', 'rare', '机械运转轨迹纤毫毕现，本次检定获得【优势】', {
          advantage: true,
        }),
        cardDef('stm-ab-hat', 'ability', '优雅脱帽行礼分散守卫视线', 'common', '无懈可击的维多利亚礼仪，使本次潜入或交涉 DC -3', {
          dcShift: -3,
        }),
      ],
      item: [
        cardDef('stm-it-compass', 'item', '指针永远朝向天顶的青金石浮岛罗盘', 'legendary', '传奇探险家遗留的唯一真品，唯有靠近传说中的古代天空浮岛时才会剧烈旋转'),
        cardDef('stm-it-owl', 'item', '发条黄铜机械猫头鹰「阿基米德」', 'rare', '拧紧发条可飞出五英里替船团侦查防空铁甲舰动向'),
        cardDef('stm-it-core', 'item', '不稳定的高压赤红炼金炉芯', 'cursed', '装入飞艇本幕全机动与火炮检定+3，但锅炉压力剧烈震荡损耗20点'),
      ],
    },
    directorOverrides: {
      revealStyle: 'open-sandbox',
      pacingSpeed: 3,
      difficultyTier: 'balanced',
      chaosLevel: 50,
      partyEcology: 'pure-coop',
      resurrectionLaw: 'realistic-no-resurrection',
      fogOfWar: { maskHiddenSecrets: true, maskExactAffinity: true },
      romanceAndParty: {
        romanceMode: 'free-organic',
        romanceWeight: 50,
        jealousyTension: 25,
        partyAutonomy: 80,
        campEventFreq: 2,
      },
      worldLore: {
        genre: '维多利亚蒸汽朋克 · 齿轮雾都、以太炼金与云海空贼大冒险',
        powerTier: '高速改装以太飞艇「信天翁号」vs 帝国煤炭寡头空中无畏舰队',
        coreRules: '写实冒险法则（true death永久不可复活，跳伞失踪MIA可乘救生艇接回）；浪漫瑰丽的黄铜发条美学、万国工业博览会阴谋与冲破煤烟乌云寻找天空浮岛的自由情怀。',
        factionsText: '信天翁号飞艇探险团、垄断能源的「黑烟铁砧财阀」舰队、自由云海空贼联盟、皇家科学学会改良派。',
        worldCrisisLevel: 55,
        customNotes: '汽笛轰鸣、黄铜茶具、礼帽风镜与万丈云海日出的浪漫工业幻想曲。',
      },
      boss: {
        enabled: true,
        name: '空中无畏铁甲舰「利维坦号」提督·斯特林勋爵',
        title: '企图夺取天空浮岛太阳炉铸造灭国空中炮台的军工寡头',
        archetype: 'mastermind',
        phases: 3,
        currentPhase: 1,
        powerScale: 1.25,
        doomClock: { label: '利维坦号主炮充能与浮岛坐标暴露倒计时', value: 1, max: 7, note: '满格时无畏舰队将抢先轰开天空浮岛外层云障' },
        foreshadowing: 'medium',
        allowWeaknessBreak: true,
        discoveredWeaknesses: [],
      },
    },
    blueprint: {
      corePremise: '万国蒸汽博览会开幕夜，你们驾驶改装轻型飞艇「信天翁号」从军工寡头斯特林勋爵的私人展柜夺回了被窃的「青金石浮岛罗盘」。此刻雾都上空探照灯交错、防空汽笛长鸣，一场穿越雷暴云海直抵传说黄金浮岛的壮丽航程正式拉满风帆！',
      centralConflict: '赶在钢铁无畏舰「利维坦号」之前找到云端之上的失落炼金浮岛，阻止清洁太阳炉沦为军工寡头统治天空的毁灭兵器。',
      routeBranches: [
        routeDef('route-laputa', '云端破晓·黄金浮岛线', '破解差分海图穿越风暴眼，唤醒古代浮岛清洁以太炉泽被雾都百姓'),
        routeDef('route-corsair', '自由黑旗·空贼纵横线', '联合云海七大空贼团以快打慢，在平流层上演史诗跳帮战夺取无畏舰'),
        routeDef('route-expo', '皇家专利·雾都翻盘线', '收集勋爵私通军火铁证带回万国博览会当众揭露，赢得女王特赦与爵位'),
        routeDef('route-voyage', '白鸥伴飞·舰桥下午茶线', '与生死相伴的大副/发条少女共赴云海尽头，开启永不停歇的浪漫环游'),
      ],
      endings: [
        endingDef('true', '真结局', '散尽煤烟的蓝天：照耀雾都的太阳浮岛', '唤醒浮岛清洁以太能源并击溃利维坦号阴谋', '笼罩雾都百年的黑煤烟雾被纯净蔚蓝的以太暖风吹散，信天翁号迎着朝阳飞向下一片未知云海，成了自由时代的象征。', 15),
        endingDef('heroic', '王道结局', '云海传奇：令无畏舰折戟的信天翁号', '以精妙空战战术重创利维坦号并守护浮岛秘宝不落恶人之手', '全帝国的报纸头版都印着信天翁号穿过炮火的潇洒剪影，云海之上再无人不知你们的大名。', 25),
        endingDef('bittersweet', '代价结局', '沉入云海的齿轮：最后一次超压冲角', '以爱船信天翁号撞毁敌舰主炮同归于尽，全员乘救生翼平安迫降', '虽然陪伴多年的老飞艇化作云海流星，但看着机库里大伙儿凑钱重绘的新船龙骨蓝图，冒险远未结束。', 10),
        endingDef('twist', '颠覆结局', '皇家私掠伯爵：执掌天空航线的双面船王', '用浮岛外围科技与女王达成秘密盟约，合法接管帝国全部高空航线', '昔日被通缉的空贼如今挂着皇家金章出入白金汉宫酒会，黑白两道的天空尽在掌握。', 15),
        endingDef('bond', '羁绊结局', '永动发条之心：跨越云海的双人舵轮', '与核心伙伴好感满溢，在平流层极光甲板上交换黄铜齿轮指环', '只要两人的手还共同握着这面木舵轮，天涯海角每一缕季风都是顺风。', 25),
        endingDef('doom', '坏结局', '折翼坠雾：泰晤士河畔的破碎气囊', '利维坦号主炮命中或以太锅炉耗尽坠毁', '冰冷的河雾吞没了熄火的黄铜引擎，天空重新落回钢铁寡头的阴影之下。', 10),
      ],
    },
  },
  startingPlayer: {
    name: '亚历克斯·霍克',
    role: '高速以太飞艇「信天翁号」年轻船长',
    school: '自由云海探险家协会',
    path: '王牌操舵 / 绅士火铳',
    realm: '传奇飞艇长',
    quote: '抓稳栏杆女士们先生们，我们要借大钟塔顶的上升气流冲进平流层了！',
    note: '头戴黄铜风镜礼帽、身穿深棕飞艇长风衣立于舵轮前，怀里刚揣好夺回的青金石浮岛罗盘。',
    skills: ['极限操舵', '电弧快枪', '绅士风度'],
    abilities: [
      { id: 'ab-full-steam', name: '全速喷射过载', desc: '拉响铜汽笛令飞艇短距爆发冲出防空探照灯锁定圈' },
      { id: 'ab-hook-swing', name: '抓钩回荡', desc: '射出袖口气压抓钩在高空桅杆与钟楼间灵巧摆荡' },
    ],
    items: ['电弧转轮手铳', '青金石浮岛罗盘', '黄铜单筒航海镜'],
    initialSkillLevels: { 'airship-ace': 1, 'deck-duel': 1 },
  },
  startingParty: [
    allyDef({
      id: 'ally-1',
      name: '温蒂·齿轮（温蒂·克劳）',
      publicRole: '满手油污却天才横溢的飞艇首席女轮机长',
      school: '前皇家工学院优等退学生',
      path: '以太锅炉超频 · 炼金爆破',
      faction: 'ally',
      quote: '别心疼那点以太晶炭啦船长！只要我给二号涡轮喂一颗青金增压弹，皇家巡逻艇连咱们的尾气都闻不着！',
      note: '扎着麻花辫、背着巨大黄铜工具包的活力机械师少女，对信天翁号引擎的脾气比谁都熟。',
      skills: ['锅炉超频', '炼金炸弹', '带压抢修'],
      items: ['蒸汽动力铆钉枪', '高纯以太晶瓶×2'],
      vitals: [
        vital('hp', '护甲与生命', 92, 92, '', true),
        vital('aether_bar', '以太锅炉压力', 95, 100, ''),
        vital('sky_reputation', '云海传奇声望', 78, 100, ''),
      ],
      affinity: 38,
      trust: 50,
      stage: '在意',
      attitudeHint: '态度：开朗直率，把你和信天翁号当成全世界最重要的宝贝',
      assistBonus: 2,
      memories: ['第一天一起从废船场拼好信天翁号引擎时，你们在机翼上碰杯喝了半瓶苹果酒'],
      secrets: [
        {
          category: 'past',
          hint: '青金石浮岛罗盘底盖刻着的设计师缩写「W.C.」，恰与她失踪父亲的名字一致。',
          truth: '她正是十年前拒绝为斯特林勋爵制造武器而驾船消失在云海的大发明家克劳博士独女，找到浮岛也意味着揭开父亲当年的下落。',
        },
      ],
    }),
    allyDef({
      id: 'ally-2',
      name: '爱丽丝-IX（九号机偶少女）',
      publicRole: '拥有高雅淑女礼仪与精密差分核心的发条自动人偶领航员',
      school: '克劳工坊秘制遗产',
      path: '弹道精算 · 护手剑防卫',
      faction: 'ally',
      quote: '风速东南偏东十七节，防空高射炮仰角存在3.4度死角——船长，红茶已经泡好了，建议向右满舵顺便饮用。',
      note: '外表如瓷娃娃般精致的银发发条淑女，胸口嵌着温暖搏动的青金以太心核，正努力学习人类所谓「心动」的含义。',
      skills: ['差分弹道解算', '发条刺剑术', '密码破译'],
      items: ['银钢阳伞刺剑', '红茶保温银壶'],
      vitals: [
        vital('hp', '护甲与生命', 105, 105, '', true),
        vital('aether_bar', '以太锅炉压力', 90, 100, ''),
        vital('sky_reputation', '云海传奇声望', 75, 100, ''),
      ],
      affinity: 35,
      trust: 52,
      stage: '熟稔',
      attitudeHint: '态度：绝对温柔从容，每次你冒险跳帮时她的以太心核转速都会异常加快',
      assistBonus: 2,
      memories: ['你从不把她当机械工具，每次靠岸都会给她买一条新的丝绒发带'],
      secrets: [
        {
          category: 'identity',
          hint: '每当浮岛罗盘发出嗡鸣，她胸口的以太心核也会同步投射出微弱的古代星象纹。',
          truth: '她的核心其实是用天空浮岛坠落的一枚导航圣晶打造，她本人就是开启浮岛中枢大门的唯一活体钥匙。',
        },
      ],
    }),
    allyDef({
      id: 'ally-3',
      name: '蒙哥马利·格雷爵士',
      publicRole: '戴单片眼镜的落魄贵族神枪手兼投资人',
      school: '雾都皇家地理俱乐部',
      path: '远距狙击 · 贵族交际',
      faction: 'ally',
      quote: '拿整个爵位押注这趟云海探险，可比在议会听老头子们打瞌睡刺激多了！左弦那艘警备艇的气阀交给我点名！',
      note: '厌倦上流虚伪生活变卖家产入股飞艇团的潇洒青年爵士，一手定制步枪指哪打哪。',
      skills: ['步枪精准点射', '贵族沙龙周旋', '古地图鉴赏'],
      items: ['皇家定制膛线长铳', '俱乐部纯金怀表'],
      vitals: [
        vital('hp', '护甲与生命', 90, 90, '', true),
        vital('aether_bar', '以太锅炉压力', 78, 100, ''),
        vital('sky_reputation', '云海传奇声望', 85, 100, ''),
      ],
      affinity: 28,
      trust: 42,
      stage: '熟稔',
      attitudeHint: '态度：风趣优雅的生死牌友，负责火力掩护与上流社会打点',
      assistBonus: 1,
      memories: ['在博览会展厅替你们优雅拦住了保安队长整整三分钟'],
      secrets: [
        {
          category: 'motive',
          hint: '他暗中保留着与女王私人秘书处的加密信鸽联络。',
          truth: '他其实是受女王改良派密托暗中资助并保护你们，只要能拿回斯特林勋爵窃国铁证，他便可替全船团洗白通缉令。',
        },
      ],
    }),
  ],
  startingClues: [
    {
      id: 'clue-01',
      title: '博览会穹顶外合围的两艘铁砧装甲警备艇',
      detail: '斯特林勋爵的私军警备艇封锁了泰晤士河正面低空航道，但大钟塔北侧正有一团罕见的低压雷暴云正在积聚上升气流。',
      status: '空战态势',
      foundAt: '雾都万国博览会夜空',
    },
  ],
  openingScene: {
    id: 'stm-act1-opening',
    act: '第一幕 · 雾都夜航',
    title: '探照灯光柱中的信天翁号起锚',
    state: '进行中',
    summary: '水晶宫博览会玻璃穹顶在下方灯火通明，十几道巨型电弧探照灯光柱刺破伦敦黄雾锁定了刚刚升空的「信天翁号」，两艘挂载抓钩链弹的铁砧装甲警备艇左右包抄逼近，大钟塔午夜钟声轰然敲响！',
    goal: '驾驶信天翁号冲破雾都低空封锁网，并在首轮空战中保护气囊与浮岛罗盘安全升入高空云海。',
    context: [
      '【GM 场面】「呜——！！」滚烫的白色蒸汽从黄铜烟囱喷薄而出，轻型高速飞艇「信天翁号」扯断系留缆绳冲入雾都煤烟弥漫的夜空！下方水晶宫博览会警笛大作，十二道惨白的巨型电弧探照灯光柱如利剑般在浓雾中交错扫射，瞬间照亮了你们银蓝色的气囊。左前方与右上方云层里，两艘涂着黑铁砧徽记的蒸汽装甲警备艇轰隆隆压低高度，艇首捕鲸抓钩炮已瞄准信天翁号的尾舵，广播喇叭传来嚣张的喝令：『交出浮岛罗盘，否则立刻击穿气囊！』',
      '【温蒂·齿轮 · 半个身子探出轮机舱升降口，晃着扳手满脸兴奋的红晕】「船长！二号青金增压阀我已经拧到底啦！只要你敢往大钟塔尖那股雷暴上升气流里钻，我再往尾管丢两颗炼金金雾弹，保准把后面那两头蠢铁猪晃撞到一块儿去！」',
      '【爱丽丝-IX · 银发在夜风中纹丝不乱，单手扶住差分测距仪精准报数】「测算完毕：左弦警备艇的一号排气管护板未扣紧，若以火铳或副炮精准命中该处，其蒸汽压将在四秒内失衡偏航。船长，舵轮请向右微调十二度。」',
      '【蒙哥马利爵士 · 把定制长铳架在船舷黄铜栏杆上，潇洒吹散枪口余烟】「或者更绅士一点——他们左艇甲板上挂着一箱还没来得及锁进底舱的皇家以太燃料罐，要不要来场刺激的擦肩接舷顺手牵羊，替咱们远航省笔油钱？」',
    ].join('\n\n'),
    partyBeats: [
      {
        actorId: 'ally-1',
        name: '温蒂·齿轮',
        mood: '亢奋狂热',
        action: '死死扳住超压拉杆随时听候口令释放苍蓝以太尾焰，腰间挂满炼金烟雾铜弹',
        line: '「让那帮烧劣质黑煤的混蛋见识一下克劳工坊真传的涡轮转速！」',
        relationHint: '干劲爆棚，渴望与你的操舵配合打出神级机动',
      },
      {
        actorId: 'ally-2',
        name: '爱丽丝-IX（九号机偶少女）',
        mood: '沉静优雅',
        action: '阳伞刺剑已弹出护盾偏折网守在舵轮旁，差分镜实时投射最佳穿云航线',
        line: '「无论多么剧烈的颠簸，爱丽丝都会稳稳守在船长身侧。」',
        relationHint: '精准提供敌舰弱点坐标与贴身防卫',
      },
      {
        actorId: 'ally-3',
        name: '蒙哥马利·格雷爵士',
        mood: '潇洒从容',
        action: '单片眼镜十字锁定左艇甲板油料箱与抓钩炮手',
        line: '「随时可以开火，霍克船长，今晚的头条新闻归我们了！」',
        relationHint: '远程狙击与跳帮火力已就位',
      },
    ],
    choices: [
      '擦着大钟塔尖穿入雷暴云：配合温蒂释放炼金金雾弹诱敌相撞，借雷暴上升气流一举跃升至万尺平流层甩开追兵（飞艇操舵/精密机械检定）',
      '精准点穴重创敌艇：采纳爱丽丝的差分测算，操舵侧滑同时与蒙哥马利集火打爆左艇排气管护板瘫痪包围网（火枪剑术/弦侧排炮检定）',
      '大胆绅士空贼接舷劫掠：贴近左弦警备艇盲区射出气压抓钩，荡过去顺走整箱皇家高纯以太燃料并留下一张礼貌谢卡（飞索跳帮/绅士名流检定）',
      '激活青金石浮岛罗盘与爱丽丝共鸣：借高空磁暴脉冲短暂瘫痪全场电弧探照灯与敌舰电子罗盘，从容隐入夜云（以太炼金/浮岛罗盘检定）',
    ],
    choiceContexts: [
      '最经典的蒸汽飞艇穿云高光戏，零损伤冲破包围并大幅提升温蒂好感与云海传奇声望。',
      '战术精准打击路线，干净利落打疼铁砧私军，展现爱丽丝与爵士的完美火力配合。',
      '高收益浪漫怪盗路线，开局白嫖一笔丰厚以太能源与金先令战利品，爽感拉满。',
      '提前揭开浮岛罗盘与机偶少女爱丽丝心核共鸣的神秘面纱，直指天空城主线坐标。',
    ],
    selectionMode: 'single',
  },
};

const PRESET_17_MONSTER_TAMER = {
  id: 'monster-tamer',
  index: 17,
  genreTag: '幻兽御兽',
  genreCategory: 'monster-tamer',
  icon: '🐾',
  accentColor: '#10b981',
  badge: '灵宠进化 · 群岛联赛',
  title: '【幻兽御兽】苍穹群岛：契约训练师',
  subtitle: '灵宠收服进化与联赛 · 统御力/羁绊/体力面板 · 饲育屋扭蛋铺',
  episode: '第一徽章 · 翡翠风车岛的闪光雷鸣幼兽',
  edition: '王道御兽进化免死规则 v2.0',
  tagline: '从一枚温热的星纹幻兽蛋开始，跨越火山、珊瑚海与天空遗迹——真正的进化从来不是靠锁链，而是训练师与搭档共鸣的心跳！',
  worldFramework: {
    worldId: 'monster-tamer',
    worldTitle: '苍穹群岛：契约训练师',
    genreTag: '幻兽御兽',
    attributesSchema: [
      attr('command_aura', '幻兽统御力', 13, '决定道馆对战临场变阵、属性克制连携与高阶神兽折服威信'),
      attr('breeding_care', '生态培育学', 13, '决定能量方块调配、性格潜能挖掘与分支进化条件解锁'),
      attr('elemental_tac', '属性战术', 13, '决定风火水雷光暗六系场地利用、天气改写与绝招组合'),
      attr('wild_track', '秘境追踪', 12, '决定稀有闪光幻兽栖息地寻访、树果采集与偷猎团反制'),
      attr('soul_empathy', '灵魂感召', 14, '决定安抚暴走野生幻兽、无伤缔结伙伴契约与超进化羁绊突破'),
    ],
    vitalsSchema: [
      vital('stamina', '训练师与搭档体力', 100, 100, '对战与野外跋涉消耗体力，归零自动撤回群岛饲育中心休整（免死保护）', true),
      vital('bond_gauge', '契约羁绊槽', 80, 100, '随摸头喂食与并肩逆转积蓄，满值可开启跨越种族极限的【同调超进化】'),
      vital('resonance_mp', '星纹共鸣力', 80, 80, '投掷契约星晶球、释放训练师指挥战技与共感护盾的精神能量'),
    ],
    economyPreset: {
      currencyName: '御兽联盟晶币',
      currencySymbol: '◇',
      startingBalance: 600,
      tokenName: '虹彩道馆挑战纹章',
      startingTokens: 2,
      shopName: '翡翠港 · 乔伊饲育屋与星晶扭蛋铺',
      shopItems: [
        shopItem('mon-berry-sweet', '特级黄金蜜桃树果篮', 'consumable', 'common', 90, '搭档最爱的香甜补给，恢复 40 点训练师与搭档体力'),
        shopItem('mon-cube-prism', '七彩高能营养方块盒', 'consumable', 'rare', 180, '全方位梳理幻兽毛发与潜能，立即提升 30 点契约羁绊槽'),
        shopItem('mon-orb-star', '高捕获率「极光契约星晶球」', 'consumable', 'rare', 210, '诚意共鸣型契约球，收服稀有野生幻兽或安抚失控首领时大幅加成'),
        shopItem('mon-glove-sync', '虹光超进化共鸣护腕', 'equipment', 'epic', 420, '镶嵌钥石的训练师护腕，灵魂感召与对战统御检定 +3', {
          equipSlot: 'accessory',
          rollBonus: 3,
          targetSkills: ['mega-bond', 'type-counter'],
        }),
        shopItem('mon-charm-bell', '清脆安抚亲密风铃', 'equipment', 'rare', 260, '佩戴于主力幻兽颈间，生态培育与羁绊积累检定 +2', {
          equipSlot: 'weapon',
          rollBonus: 2,
          targetSkills: ['berry-cuisine', 'gentle-tame'],
        }),
        shopItem('mon-jacket-wind', '全地形御风探险夹克', 'equipment', 'rare', 240, '防火防水且内设树果保温袋，秘境追踪与野外闪避检定 +2', {
          equipSlot: 'armor',
          rollBonus: 2,
          targetSkills: ['shiny-hunt'],
        }),
        shopItem('mon-book-evo', '《群岛幻兽隐藏分支进化图鉴》', 'skillbook', 'rare', 220, '大木博士亲笔批注版，翻阅后立得 +1 技能点', {
          targetSkills: ['evo-awaken'],
        }),
        shopItem('mon-book-battle', '《冠军联赛双打天气战术精讲》', 'skillbook', 'rare', 220, '掌握顺风、雨天与电场连携，使用后 +1 技能点', {
          targetSkills: ['type-counter'],
        }),
        shopItem('mon-pack-egg', '饲育屋神秘星纹幻兽蛋盲盒', 'mystery_pack', 'epic', 320, '孵化温热彩蛋或开启扭蛋，随机获得珍稀幻兽伙伴卡、绝招技能卡或古代进化石奇物'),
        shopItem('mon-whistle-sky', '苍穹飞龙接应银笛', 'consumable', 'epic', 450, '吹响清越笛音立即唤回外出特训暂离的伙伴并全员状态回满'),
      ],
    },
    skillTreePreset: [
      skillCat('league-tactics', '道馆对战与超进化', '🏆', [
        ['type-counter', '属性克制瞬时变阵', 'elemental_tac', '精准预判对手换宠与招式属性，利用场地环境打出双倍克制', 'Lv.3 道馆与联赛对战检定获得优势', 'Lv.5 逆属性劣势亦可借地形连招完成丝血反杀'],
        ['mega-bond', '心灵同调超进化', 'soul_empathy', '与本命搭档心跳完全同步，短暂突破种族值天花板绽放虹光形态', 'Lv.3 羁绊爆发轮全检定+3', 'Lv.5 觉醒独一无二的羁绊专属奥义绝招'],
        ['double-combo', '双打合击交响曲', 'command_aura', '指挥自身幻兽与同行伙伴幻兽打出水电交融或风火缭乱合体技', 'Lv.3 同伴援护检定加值额外+1', 'Lv.5 合击直接瓦解敌方护盾并震慑全场'],
      ]),
      skillCat('tame-empathy', '温柔收服与通灵', '💖', [
        ['gentle-tame', '零暴力诚意契约', 'soul_empathy', '不靠重创打服，而是看懂野生幻兽护崽或受伤缘由赢得真心追随', 'Lv.3 收服与安抚狂暴幻兽检定+2', 'Lv.5 连传说中的古代守护神兽亦愿主动碰触你的星晶球'],
        ['shiny-hunt', '闪光秘境寻踪', 'wild_track', '辨别特殊花蜜香与脚印光泽，找到常人终生难遇的异色闪光个体', 'Lv.3 野外探索必遇高潜能稀有幻兽或珍果', 'Lv.5 解锁苍穹群岛云上彩虹巢穴隐藏地图'],
        ['beast-speech', '幻兽情绪倾听', 'soul_empathy', '从叫声尾音与耳朵角度完全读懂每一只灵宠的喜怒与警告', 'Lv.3 野外零偷袭且可获野生小兽主动指路', 'Lv.5 一语唤醒被暗黑装置洗脑暴走的巨型幻兽'],
      ]),
      skillCat('breeder-craft', '饲育料理与进化', '🍎', [
        ['berry-cuisine', '星级能量方块手作', 'breeding_care', '按每只幻兽口味烤制松饼与能量糖果，毛色亮泽斗志昂扬', 'Lv.3 露营喂食回满全队体力并+20羁绊槽', 'Lv.5 极品料理令搭档在下一场大战自带免控护盾'],
        ['evo-awaken', '血脉潜能进化引导', 'breeding_care', '精准把握进化契机与进化石共鸣，不拔苗助长激发最完美形态', 'Lv.3 搭档技能威力与成长收益提升40%', 'Lv.5 解锁图鉴未记载的远古瑞兽觉醒分支'],
        ['herb-heal', '森林草药伤病护理', 'breeding_care', '现场调配解麻痹、烧伤与暗黑污染的天然树果喷雾', 'Lv.3 立即清除一切异常状态且不耗回合', 'Lv.5 饲育手艺享誉群岛，各大饲育屋消费享八折'],
      ]),
      skillCat('ranger-justice', '群岛巡护与遗迹', '🏝️', [
        ['ride-soar', '海陆空骑乘破浪', 'wild_track', '骑乘水系或飞行搭档冲浪潜海、翱翔风暴岛链', 'Lv.3 跨岛机动与竞速检定+3', 'Lv.5 无视一切地形阻碍直捣偷猎集团空中母舰'],
        ['poacher-bust', '反偷猎铁捕网', 'command_aura', '与搭档默契拆除电磁捕兽笼，将非法暗黑猎人团一网打尽', 'Lv.3 对抗反派组织检定获得优势', 'Lv.5 解救的幻兽群将在决战组成百兽大军报恩助阵'],
        ['ancient-tablet', '天空神殿石板解读', 'elemental_tac', '读懂群岛创世三神兽留下的壁画乐谱，平息自然气候失衡', 'Lv.3 遗迹解谜检定+2', 'Lv.5 吹响海皇与天空之龙的调和圣歌'],
      ]),
    ],
    cardsPreset: {
      identity: [
        cardDef('mon-id-trainer', 'identity', '真新风车镇出发的天生共感训练师', 'epic', '从小就能听见幻兽蛋里的心跳声，搭档对你的信赖度突破天际', {
          passiveTrait: '灵魂感召与超进化羁绊检定+2',
          bonusSkill: 'gentle-tame',
          bonusCurrency: 150,
        }),
        cardDef('mon-id-tactician', 'identity', '道馆世家出身的天才对战策士', 'rare', '熟记三百种属性克制与场地天气变化公式', {
          passiveTrait: '属性战术与道馆对战检定+2',
          bonusSkill: 'type-counter',
        }),
        cardDef('mon-id-breeder', 'identity', '五星级幻兽料理饲育家', 'rare', '口袋里永远揣着香喷喷的手工树果方块，没有灵宠能拒绝你的投喂', {
          passiveTrait: '生态培育与露营恢复检定+2',
          bonusSkill: 'berry-cuisine',
          bonusCurrency: 120,
        }),
      ],
      ability: [
        cardDef('mon-ab-sync', 'ability', '「回应我的心跳吧·羁绊同调！」', 'epic', '虹彩进化光辉冲天而起，本次对战或感召检定总值 +4', {
          rollBonus: 4,
        }),
        cardDef('mon-ab-dodge', 'ability', '「快避开并借场地反击！」', 'rare', '人宠合一的绝妙反应，本次检定获得【优势】', {
          advantage: true,
        }),
        cardDef('mon-ab-berry', 'ability', '递出刚烤好的蜜桃能量方块', 'common', '野生幻兽馋得放下戒备，使本次收服或亲近 DC -3', {
          dcShift: -3,
        }),
      ],
      item: [
        cardDef('mon-it-partner', 'item', '初始搭档「雷光云绒狐（闪光幼体）」契约章', 'legendary', '蹲在你肩头啪啪冒着金色小电花的稀有幼兽，拥有进化为九天雷神狐的无限潜能'),
        cardDef('mon-it-feather', 'item', '散发七彩暖光的苍穹神鸟尾羽', 'epic', '传说只有被天空神兽认可的纯洁少年少女才能捡到的虹色之羽'),
        cardDef('mon-it-dex', 'item', '博士升级版全息生态图鉴Pro', 'rare', '扫一扫即可显示野生幻兽的性格喜好与未解锁进化提示'),
      ],
    },
    directorOverrides: {
      revealStyle: 'open-sandbox',
      pacingSpeed: 3,
      difficultyTier: 'balanced',
      chaosLevel: 45,
      partyEcology: 'pure-coop',
      resurrectionLaw: 'story-armor',
      fogOfWar: { maskHiddenSecrets: true, maskExactAffinity: true },
      romanceAndParty: {
        romanceMode: 'free-organic',
        romanceWeight: 50,
        jealousyTension: 25,
        partyAutonomy: 85,
        campEventFreq: 2,
      },
      worldLore: {
        genre: '阳光王道幻兽御兽冒险 · 灵宠收服进化、八岛道馆联赛与反偷猎守护',
        powerTier: '新手契约训练师 & 初始幼兽 → 群岛冠军大师 & 同调超进化神兽伙伴',
        coreRules: '纯粹伙伴冒险（pure-coop）+ 免死保护（story-armor）：幻兽是并肩成长的家人而非冰冷工具；既有收集稀有灵宠、解锁进化形态与挑战特色道馆馆主的爽感，也有粉碎暗黑科技团强行改造神兽阴谋的热血主线。',
        factionsText: '苍穹群岛御兽联盟、主角三人旅行小队、企图用声波枷锁控制传说海神兽的「深渊齿轮团」。',
        worldCrisisLevel: 40,
        customNotes: '明快鲜活的少年冒险感，多写小幻兽叫声卖萌互动、属性技能碰撞特效与露营野餐欢乐时光。',
      },
      boss: {
        enabled: true,
        name: '深渊齿轮团首领·冥王 & 被暗黑枷锁暴走的沧海古龙',
        title: '企图在冠军大会决赛日强控古龙淹没群岛的野心家',
        archetype: 'rival',
        phases: 3,
        currentPhase: 1,
        powerScale: 1.2,
        doomClock: { label: '群岛彩云杯冠军大会与古龙苏醒倒计时', value: 1, max: 8, note: '八站岛屿巡礼后将在天空竞技场迎来巅峰冠军战与最终守护之战' },
        foreshadowing: 'medium',
        allowWeaknessBreak: true,
        discoveredWeaknesses: [],
      },
    },
    blueprint: {
      corePremise: '十八岁启程礼当天，你在翡翠风车岛后山救下了一只被深渊齿轮团追捕的异色「雷光云绒狐」，并与立志成为顶尖华丽大赛协调家的青梅竹马、追寻古代神兽壁画的神秘道馆继承人结伴扬帆，踏上挑战八大岛屿徽章、问鼎彩云杯冠军的蔚蓝群岛大冒险！',
      centralConflict: '用羁绊培育灵宠突破进化极限赢取冠军奖杯，同时击碎深渊齿轮团奴役传说幻兽的野心，证明人与幻兽心灵共鸣的真正力量。',
      routeBranches: [
        routeDef('route-champion', '八徽问鼎·联盟冠军线', '逐一击败风、水、火、龙各系王牌道馆馆主，堂堂正正登上群岛最强王座'),
        routeDef('route-pokedex', '生态奇遇·全图鉴传说线', '踏遍隐藏彩虹巢穴与海底神殿，与珍稀闪光幻兽及古代神兽结下深厚友谊'),
        routeDef('route-ranger', '破碎枷锁·护卫神兽线', '追踪并捣毁深渊齿轮团秘密基地，在暴风雨中用灵魂感召唤醒暴走沧海古龙'),
        routeDef('route-journey', '星空露营·旅途良伴线', '与一路同行的伙伴及各自灵宠共享树果篝火，让青春旅途开出最甜的羁绊之花'),
      ],
      endings: [
        endingDef('true', '真结局', '虹彩共鸣：被神兽与全群岛喝彩的传奇大师', '唤醒沧海古龙粉碎齿轮团，并在彩云杯决赛以同调超进化夺得总冠军', '漫天礼花与传说神鸟的七彩虹光交相辉映，你与肩头的本命搭档共同捧起冠军圣杯，开启通往更辽阔新大陆的航线。', 20),
        endingDef('heroic', '王道结局', '荣耀殿堂：载入联盟史册的最强小队', '正面赢得彩云杯冠军联赛并守护群岛和平', '你们与每一只幻兽搭档的合影被永久镌刻在群岛冠军殿堂中央，成了无数新人训练师憧憬的偶像。', 25),
        endingDef('bittersweet', '代价结局', '归于苍穹的约定：重返云海的传说搭档', '平息生态浩劫后，为维持群岛气候平衡忍痛放归共同奋战的神兽挚友', '虽然它飞回了万米高空云端，但每当海风吹响你胸前的银笛，云层上总会传来那声最熟悉欢快的回应长鸣。', 10),
        endingDef('twist', '颠覆结局', '梦幻生态岛主：买下无人岛的百兽乐园', '婉拒联盟冠军官职，在风景绝美的彩虹礁建立自由幻兽保护区与特级道馆', '全世界的挑战者都要乘船来你的乐园求战，而你们每天躺在草坪上被几十只毛茸茸稀有灵宠包围晒太阳。', 15),
        endingDef('bond', '羁绊结局', '双打一辈子的搭档：风车花海下的永恒旅伴', '与心仪同行伙伴好感满值，两人的主力幻兽也结成一对欢喜眷属', '从初出茅庐的新手路到群岛尽头的落日海岬，你们和两只紧紧依偎的灵宠相视大笑，约定下一段旅程也绝不分开。', 25),
        endingDef('doom', '坏结局', '折戟资格赛：重返饲育屋的来年再战', '未能集齐徽章且错失阻止齿轮团先机被迫撤离休整', '看着电视转播里的赛场灯火，你摸了摸搭档不甘心竖起的耳朵，暗下决心从头特训明年卷土重来。', 5),
      ],
    },
  },
  startingPlayer: {
    name: '夏风',
    role: '翡翠风车镇新晋契约训练师',
    school: '苍穹御兽联盟新人组',
    path: '心灵同调 / 雷系快攻战术',
    realm: '见习一星训练师（初始搭档：闪光雷光云绒狐）',
    quote: '上吧云绒狐！只要我们两个配合，就没有冲不破的风暴！',
    note: '戴着红白遮阳帽的阳光青年训练师，肩头趴着刚结下救命情谊的异色金色小电狐，腰间别着三枚空星晶球。',
    skills: ['心灵同调', '属性克制直觉', '树果烤饼'],
    abilities: [
      { id: 'ab-volt-dash', name: '云绒狐·金光一闪', desc: '指挥肩头搭档化作金色电弧高速突进或截断敌方陷阱' },
      { id: 'ab-calm-touch', name: '温和抚摸共感', desc: '用毫无敌意的精神波长安抚受惊或受伤的野生幻兽' },
    ],
    items: ['全息生态图鉴Pro', '极光星晶球×3', '手作蜜桃能量方块'],
    initialSkillLevels: { 'gentle-tame': 1, 'type-counter': 1 },
  },
  startingParty: [
    allyDef({
      id: 'ally-1',
      name: '林小葵',
      publicRole: '立志夺得群岛华丽大赛优胜的青梅竹马饲育少女（搭档：泡泡水灵兔）',
      school: '翡翠镇饲育世家',
      path: '水系华丽控场 · 顶级幻兽料理',
      faction: 'ally',
      quote: '哼，别以为先收服了闪光云绒狐就能甩开我！我的泡泡兔水幕护盾可是专门练来掩护你乱冲的！',
      note: '背着嫩黄色野餐料理包、怀里抱着雪白水灵兔的活泼青梅，嘴上和你比谁先拿奖杯，每天却准时给你和你的狐狸烤双份松饼。',
      skills: ['水系华丽连招', '五星能量方块', '伤病草药护理'],
      items: ['便携树果烤箱', '水灵珠发卡'],
      vitals: [
        vital('stamina', '训练师与搭档体力', 96, 100, '', true),
        vital('bond_gauge', '契约羁绊槽', 90, 100, ''),
        vital('resonance_mp', '星纹共鸣力', 84, 84, ''),
      ],
      affinity: 42,
      trust: 55,
      stage: '在意',
      attitudeHint: '态度：十年青梅默契满分，连她的泡泡兔都最喜欢贴着你的云绒狐睡觉',
      assistBonus: 2,
      memories: ['十岁那年两人在树林迷路，是一起分吃一颗甜桃树果立下要结伴环游群岛的约定'],
      secrets: [
        {
          category: 'romance',
          hint: '她亲手编织的那对训练师平安腕绳，藏在背包最里层迟迟没找借口送出另一只。',
          truth: '她原本收到了王都高等饲育学院的免试保送函，为了履行十岁那年陪你一起旅行夺冠的约定才悄悄申请延期一年随你出海。',
        },
      ],
    }),
    allyDef({
      id: 'ally-2',
      name: '希尔薇·龙吟',
      publicRole: '微服游历考察古代遗迹的冷艳龙系名门大姐（搭档：苍蓝幼龙）',
      school: '天空龙脉神殿一族',
      path: '龙系威压强攻 · 古代神殿石板学',
      faction: 'ally',
      quote: '能让警戒心极强的闪光云绒狐第一眼就主动蹭你的手心……有意思，我就顺路看看你能走到哪座道馆吧。',
      note: '披着深蓝龙纹斗篷的高挑银发少女，肩头立着一只骄傲的小苍龙，对战眼光毒辣却是重度路痴。',
      skills: ['龙息破阵', '古代碑文解读', '天空骑乘'],
      items: ['龙牙共鸣笛', '神殿拓印卷轴'],
      vitals: [
        vital('stamina', '训练师与搭档体力', 105, 105, '', true),
        vital('bond_gauge', '契约羁绊槽', 82, 100, ''),
        vital('resonance_mp', '星纹共鸣力', 88, 88, ''),
      ],
      affinity: 30,
      trust: 40,
      stage: '初识',
      attitudeHint: '态度：表面高冷酷飒的前辈范儿，一走到岔路口就会悄悄等你在前头带路',
      assistBonus: 2,
      memories: ['刚才在山道迷路转了三圈，被你体贴地假装顺路带回了正道而没拆穿她'],
      secrets: [
        {
          category: 'identity',
          hint: '各地道馆裁判见到她斗篷内侧的银龙暗徽时都会暗暗倒吸一口凉气。',
          truth: '她其实是苍穹群岛第八座终极龙之道馆馆主的亲妹妹兼联盟暗访搜查官，专门微服追查深渊齿轮团盗取海神逆鳞一案。',
        },
      ],
    }),
    allyDef({
      id: 'ally-3',
      name: '洛奇',
      publicRole: '带着风镜护林犬的热血群岛巡护员少年',
      school: '群岛生态巡护队',
      path: '野外追踪 · 捕网拆除救援',
      faction: 'ally',
      quote: '前面风车谷地有三个深渊齿轮团的杂兵架了声波诱捕器！兄弟，咱们来场双打把那些铁笼子全拆了！',
      note: '晒成健康小麦色的爽朗巡护员搭档，熟知每座海岛的近道、树果林与野生群落分布。',
      skills: ['气味追踪', '机械陷阱拆除', '岩系掩护'],
      items: ['巡护员回旋飞梭', '野生树果地图'],
      vitals: [
        vital('stamina', '训练师与搭档体力', 102, 102, '', true),
        vital('bond_gauge', '契约羁绊槽', 85, 100, ''),
        vital('resonance_mp', '星纹共鸣力', 76, 76, ''),
      ],
      affinity: 32,
      trust: 46,
      stage: '熟稔',
      attitudeHint: '态度：热血义气的开路好兄弟，最佩服你与幻兽沟通的本事',
      assistBonus: 1,
      memories: ['与你合力剪断了困住云绒狐的高压电网'],
      secrets: [
        {
          category: 'past',
          hint: '他护林犬右前爪有一道旧声波灼伤疤痕，一听见齿轮团的频率就会低吼。',
          truth: '他哥哥原是海上巡护队长，半年前追踪齿轮团潜艇时失踪在暴风海沟，他立誓要捣毁齿轮团找回哥哥与搭档巨翅飞鱼。',
        },
      ],
    }),
  ],
  startingClues: [
    {
      id: 'clue-01',
      title: '风车花谷深处传来的刺耳次声波脉冲',
      detail: '深渊齿轮团外围猎手正在花谷风车塔下开启次声波装置，企图逼迫隐藏在花海中的稀有草系领主与幼兽群自投罗网。',
      status: '紧急生态危机',
      foundAt: '一号公路风车花海坡顶',
    },
  ],
  openingScene: {
    id: 'mon-act1-opening',
    act: '第一幕 · 启程花海',
    title: '金色电弧与风车塔下的偷猎铁笼',
    state: '进行中',
    summary: '碧海蓝天下的白色大风车在蒲公英花海中缓缓旋转，你肩头的闪光云绒狐忽然竖起金色耳朵——坡下三名穿黑灰制服的深渊齿轮团猎手正用次声波发射器围捕一只护着幼崽的「翠叶花灵鹿」，四周野生小幻兽痛苦瑟缩！',
    goal: '与伙伴及初始搭档打出启程第一场漂亮双打配合，捣毁次声波偷猎器解救野生幻兽群，赢取通往第一座道馆的声望与契机。',
    context: [
      '【GM 场面】蔚蓝海风吹拂着翡翠岛一望无际的金色蒲公英花坡，巨大的白色木风车在晴空下吱呀转动。你刚调整好手腕上的全息图鉴，趴在肩头的闪光雷光云绒狐便「啾咪！」一声炸起蓬松金毛，脸颊电囊跃动耀眼电弧！顺着它的目光望向花谷凹地，三名身穿深渊齿轮团黑制服的偷猎者正架起一台嗡嗡作响的紫黑次声波塔，三只凶悍的机械钳蝎将一只浑身伤痕却死死护住身后两只幼崽的「翠叶花灵鹿」逼到了悬崖岩壁边！',
      '【林小葵 · 抱紧怀里气得鼓起腮帮子的泡泡水灵兔，把树果背包带子一紧看向你】「太过分了，居然用违规声波欺负刚生小鹿的花灵鹿妈妈！夏风，就像小时候演练过一百遍那样——我的泡泡兔用水雾折射导电，你的云绒狐来一记麻痹电击怎么样？」',
      '【希尔薇·龙吟 · 抱臂立在高坡风车阴影下，肩头苍蓝幼龙鼻孔喷出一缕威严白气】「那台次声波发生器的电池仓露在背面，不过那个戴护目镜的偷猎小队长手里捏着自毁遥控器。新人，要是能在不惊吓到幼鹿的前提下先手废掉遥控器，本小姐的幼龙就替你们把退路封死。」',
      '【洛奇 · 压低帽檐拍了拍身边蓄势待发的岩甲护林犬】「我从左边草丛摸过去剪铁笼锁！夏风你来喊开火口号，今天非把这帮偷猎贼打包送进翡翠道馆警署不可！」',
    ].join('\n\n'),
    partyBeats: [
      {
        actorId: 'ally-1',
        name: '林小葵',
        mood: '默契昂扬',
        action: '泡泡水灵兔轻盈跃出草丛，随时准备吐出漫天导电水汽泡泡配合你的电系搭档',
        line: '「水加电的群攻感电连携，让他们尝尝翡翠镇青梅组合的厉害！」',
        relationHint: '期待与你打出启程首战的青梅合击高光',
      },
      {
        actorId: 'ally-2',
        name: '希尔薇·龙吟',
        mood: '审视助阵',
        action: '苍蓝幼龙振翅悬停半空封住偷猎者越野车退路，静看你的临场指挥水准',
        line: '「让我看看你和那只闪光小狐狸的羁绊究竟有几分成色吧。」',
        relationHint: '只要你指挥漂亮便会彻底认可你的队长实力',
      },
      {
        actorId: 'ally-3',
        name: '洛奇',
        mood: '热血潜伏',
        action: '带着护林犬借高草掩护迂回至铁笼侧后方，回旋飞梭已瞄准声波天线',
        line: '「数到三我就切断接地线，上吧兄弟！」',
        relationHint: '侧翼救援与断电配合完全就绪',
      },
    ],
    choices: [
      '青梅水电交响合击：指挥云绒狐踩着小葵泡泡兔的水雾弹跳突进，一记连锁金色雷光同时瘫痪三只机械钳蝎与偷猎队长手里的遥控器（属性战术/双打合击检定）',
      '心灵同调闪光奇袭：与云绒狐心意合一借风车叶片阴影从天而降，精准击碎次声波塔核心并挡在花灵鹿母子身前（灵魂感召/幻兽统御检定）',
      '温柔感召百兽反击：用灵魂共感安抚并唤醒花谷四周受惊的野生风铃鸟与花灵鹿，引导顺风花瓣暴风雪瞬间掀翻整个偷猎营地（灵魂感召/温柔契约检定）',
      '全小队精密战术包饺子：洛奇断天线、小葵水幕护住幼鹿、你与希尔薇龙雷齐发正面秒杀敌方主力缴获齿轮团加密通讯器（幻兽统御/反偷猎检定）',
    ],
    choiceContexts: [
      '王道热血水电合体技开局，视觉爽感爆棚，大幅提升小葵好感与搭档契约羁绊槽。',
      '本命闪光云绒狐个人高光秀，可能直接领悟新电系绝招并赢得花灵鹿一族赠予珍稀进化树果。',
      '展现天生共感训练师独特魅力的温柔破局法，甚至可能吸引一只高潜能野生风系/草系新搭档主动求收服！',
      '四人大团战完美配合，不仅赢得希尔薇由衷赞赏，还能直接缴获深渊齿轮团在翡翠岛的秘密据点情报。',
    ],
    selectionMode: 'single',
  },
};

const PRESET_18_ARK_ROYALE = {
  id: 'ark-royale',
  index: 18,
  genreTag: '阵营大逃杀',
  genreCategory: 'battle-royale-pvp',
  icon: '🎯',
  accentColor: '#ef4444',
  badge: '十二困兽 · 缩圈博弈',
  title: '【阵营大逃杀】灰烬方舟：十二人困兽局',
  subtitle: '多阵营结盟背叛与缩圈对抗 · 警觉/体能/筹码面板 · 空投黑市终端',
  episode: '第一圈层 · 废弃海上钻井平台的六小时红雾',
  edition: '多阵营潜伏与对抗攻击规则 v2.0',
  tagline: '十二枚颈环、六扇逐步灌满红雾毒气的扇区闸门、仅限三席的逃生潜艇舱——盟约写在纸上，匕首藏在袖中，活到终圈的人才有资格质问主办方。',
  worldFramework: {
    worldId: 'ark-royale',
    worldTitle: '灰烬方舟：十二人困兽局',
    genreTag: '阵营大逃杀',
    attributesSchema: [
      attr('vigilance', '危机警觉', 14, '决定察觉草丛狙击镜反光、盟友背后抽刀异动与缩圈毒雾风向'),
      attr('cqc_lethal', '近身搏杀', 13, '决定战术匕首缴械、空投箱争夺战与狭小舱室生死肉搏'),
      attr('mind_bluff', '心理博弈', 14, '决定跨阵营虚实谈判、假情报诱敌火并与识破伪装投诚'),
      attr('trap_craft', '陷阱诡雷', 12, '决定阔剑地雷布设、通风管电网改造与颈环信号屏蔽拆解'),
      attr('zone_sprint', '缩圈机动', 12, '决定毒雾合拢前跨桥滑索抢占安全高地与极限闪避弹幕'),
    ],
    vitalsSchema: [
      vital('hp', '生存体能', 100, 100, '残酷困兽场一旦被处决归零即永久淘汰（写实无复活铁律）', true),
      vital('armor_plate', '战术插板护甲', 80, 100, '吸收冷枪与破片冲击的防弹插板，可在空投终端更换修补'),
      vital('zone_filter', '红雾滤毒与安全余量', 90, 100, '滞留缩圈毒雾区或遭受毒气陷阱将快速侵蚀此值'),
    ],
    economyPreset: {
      currencyName: '方舟淘汰筹码',
      currencySymbol: '◈',
      startingBalance: 200,
      tokenName: '红色空投最高权限卡',
      startingTokens: 2,
      shopName: '扇区无人机 · 灰烬空投黑市终端',
      shopItems: [
        shopItem('ark-plate-kevlar', '快拆复合陶瓷防弹插板', 'consumable', 'common', 45, '三秒滑入战术背心，立即恢复 45 点战术插板护甲'),
        shopItem('ark-syringe-stim', '军用复合肾上腺急救针', 'consumable', 'common', 50, '强行止血镇痛，恢复 40 点生存体能'),
        shopItem('ark-filter-can', '高效红雾活性炭滤毒罐', 'consumable', 'common', 40, '允许在缩圈毒雾边缘短暂停留穿插，恢复 45 点滤毒安全余量'),
        shopItem('ark-smg-silenced', '消音微声战术冲锋枪', 'equipment', 'rare', 130, '开火不暴露声纹雷达红点，近距交火与伏击检定 +2', {
          equipSlot: 'weapon',
          rollBonus: 2,
          targetSkills: ['silent-takedown', 'airdrop-contest'],
        }),
        shopItem('ark-radar-wrist', '短距心跳声呐腕表', 'equipment', 'epic', 195, '穿透一堵舱壁显示十五米内活体红点，危机警觉与反背刺检定 +3', {
          equipSlot: 'accessory',
          rollBonus: 3,
          targetSkills: ['betrayal-sense', 'ambush-counter'],
        }),
        shopItem('ark-ghillie-urban', '热光学伪装战术斗篷', 'equipment', 'rare', 120, '屏蔽无人机红外直播镜头，缩圈转移与设伏检定 +2', {
          equipSlot: 'armor',
          rollBonus: 2,
          targetSkills: ['zone-rotation'],
        }),
        shopItem('ark-book-collar', '《灰烬颈环电磁锁底层电路图》', 'skillbook', 'rare', 110, '主办方叛逃工程师留下的拆环指南，研读后 +1 技能点', {
          targetSkills: ['collar-hack'],
        }),
        shopItem('ark-book-game', '《囚徒困境与多方博弈破局法》', 'skillbook', 'rare', 105, '精准操控敌对小队互斗，使用后 +1 技能点', {
          targetSkills: ['coalition-forge'],
        }),
        shopItem('ark-pack-drop', '冒着红烟的黄金空投补给箱', 'mystery_pack', 'epic', 150, '解锁高危空投盲盒，随机开出重型神装奇物卡、绝境反杀战术卡或赞助商豁免内幕卡'),
        shopItem('ark-jammer-evac', '扇区闸门强行液压撑杆', 'consumable', 'epic', 180, '顶开封死的安全区隔离闸门，接应被红雾隔绝暂离（MIA）的真盟友汇合'),
      ],
    },
    skillTreePreset: [
      skillCat('royale-combat', '困兽猎杀与夺箱', '🔫', [
        ['silent-takedown', '消音摸哨与缴械', 'cqc_lethal', '无声制服落单对手夺取其筹码腕表而不引来劝架黄雀', 'Lv.3 伏击与近身格斗检定获得优势', 'Lv.5 一招锁喉夺枪并伪装成敌对阵营内讧现场'],
        ['airdrop-contest', '空投修罗场控场', 'cqc_lethal', '在三方混战的空投烟雾区精准架枪封烟抢箱全身而退', 'Lv.3 正面交火与抢夺空投检定+2', 'Lv.5 以一敌多反杀蹲守空投的猎杀组全取双倍筹码'],
        ['ambush-counter', '第六感反狙闪避', 'vigilance', '捕捉激光红点与风声异动，在狙击枪响前零点二秒侧扑规避', 'Lv.3 免疫一切暗处首轮偷袭暴击', 'Lv.5 顺着弹道一眼锁死高塔狙击手位置反手爆头'],
      ]),
      skillCat('faction-gambit', '多阵营合纵与防叛', '🃏', [
        ['coalition-forge', '利益捆绑临时盟约', 'mind_bluff', '用筹码分成与共同强敌威胁将中立参赛者绑上你的战车', 'Lv.3 说服可拉拢中立角色入队检定+3', 'Lv.5 令原本互相敌视的两名高手同时听命于你的战术调度'],
        ['betrayal-sense', '背刺杀意嗅觉', 'vigilance', '敏锐察觉临时同伴何时手指摸向拔栓手雷或悄悄落后半步', 'Lv.3 甄别卧底与不可调和死敌检定获得优势', 'Lv.5 在叛徒发难前抢先半秒反扣其扳机将其淘汰'],
        ['false-flag', '借刀驱狼祸水计', 'mind_bluff', '伪造无线电求救或故意泄露霸主小队坐标引发两虎相争', 'Lv.3 挑拨敌对阵营火并成功率大幅提升', 'Lv.5 不费一发子弹坐看两大满编猎杀组同归于尽'],
      ]),
      skillCat('zone-tech', '缩圈机关与破环', '💣', [
        ['zone-rotation', '毒雾切线卡圈术', 'zone_sprint', '永远提前半拍占住下一阶段安全区唯一咽喉高地卡死后来者', 'Lv.3 缩圈转移零毒雾损耗且地形优势+2', 'Lv.5 控制平台吊桥升降开关逼敌方绕行毒区慢性覆没'],
        ['booby-trap', '诡雷诱饵布防', 'trap_craft', '在空医疗箱与必经门后布设绊线震撼弹与电击网', 'Lv.3 陷阱制作与拆弹检定+2', 'Lv.5 精心布置的连环陷阱可直接重创不可力敌的屠夫Boss'],
        ['collar-hack', '爆炸颈环破解术', 'trap_craft', '收集淘汰者芯片逆向攻破主办方控制塔，拔除仅限三人逃生的死锁', 'Lv.3 电子终端黑入检定获得优势', 'Lv.5 彻底解除全队颈环炸药，反攻顶层VIP观战室掀翻棋盘'],
      ]),
      skillCat('lone-trust', '血色微光真同伴', '🤝', [
        ['back-to-back', '生死后背交叉火力', 'vigilance', '与唯一确认100%可靠的挚友组成360度无死角双人防线', 'Lv.3 真盟友援护检定加值额外+1', 'Lv.5 两人并肩时免疫包夹劣势且共享护甲缓冲'],
        ['field-patch', '弹雨掩体快手包扎', 'zone_sprint', '在集装箱掩体后十秒内替负伤同伴打针换板恢复战力', 'Lv.3 战地急救额外恢复20点插板护甲', 'Lv.5 关键扑救替核心同伴挡下致命狙击锁血生还'],
        ['sponsor-hack', '直播打赏筹码榨取', 'mind_bluff', '利用精彩反杀操作博取暗网观众空投打赏翻倍收益', 'Lv.3 每次战斗胜出额外多获50%方舟筹码', 'Lv.5 截断暗网直播金流反手曝光所有幕后富豪名单'],
      ]),
    ],
    cardsPreset: {
      identity: [
        cardDef('ark-id-tactician', 'identity', '编号07·前特种危机谈判与反恐教官', 'epic', '既能三招夺下雇佣兵的刀，也能三句话让猎杀同盟当场猜忌分裂', {
          passiveTrait: '危机警觉与心理博弈检定+2',
          bonusSkill: 'betrayal-sense',
          bonusCurrency: 60,
        }),
        cardDef('ark-id-sapper', 'identity', '编号04·曾参与钻井平台建造的爆破工程师', 'rare', '整座海上平台的通风管与承重盲区都在你脑海的蓝图里', {
          passiveTrait: '陷阱诡雷与颈环破解检定+2',
          bonusSkill: 'collar-hack',
        }),
        cardDef('ark-id-hunter', 'identity', '编号11·冷血精准的都市赏金猎手', 'rare', '枪法快准狠，只要你不想被人找到，就能化作钢铁丛林里的影子', {
          passiveTrait: '近身搏杀与缩圈机动检定+2',
          bonusSkill: 'silent-takedown',
          bonusCurrency: 50,
        }),
      ],
      ability: [
        cardDef('ark-ab-flashbang', 'ability', '脚尖踢回震撼弹反手突入', 'rare', '攻守瞬间易位，本次交火或突围检定获得【优势】', {
          advantage: true,
        }),
        cardDef('ark-ab-read', 'ability', '早已看穿的空城底牌', 'epic', '对方每一步算计皆在预料之中，本次检定总值 +4', {
          rollBonus: 4,
        }),
        cardDef('ark-ab-smoke', 'ability', '拉响封路热烟雾罐', 'common', '切断敌方狙击视野，使本次转移或救援 DC -3', {
          dcShift: -3,
        }),
      ],
      item: [
        cardDef('ark-it-map', 'item', '带血的B区水下检修管草图', 'rare', '标注着一条不经过中央大桥直通终圈停机坪塔楼的密道'),
        cardDef('ark-it-chip', 'item', '零号测试员遗留的颈环主控屏蔽母片', 'legendary', '只要再集齐两块信号放大器，就能让你们全队脱离三席名额限制集体生还'),
        cardDef('ark-it-stim', 'item', '实验型狂战神经兴奋针', 'cursed', '注射后本幕近身搏杀检定+4，但呼吸急促导致滤毒余量立减20点'),
      ],
    },
    directorOverrides: {
      revealStyle: 'mystery-box',
      pacingSpeed: 4,
      difficultyTier: 'hardcore',
      chaosLevel: 60,
      partyEcology: 'faction-pvp',
      resurrectionLaw: 'realistic-no-resurrection',
      fogOfWar: { maskHiddenSecrets: true, maskExactAffinity: true },
      romanceAndParty: {
        romanceMode: 'free-organic',
        romanceWeight: 45,
        jealousyTension: 35,
        partyAutonomy: 85,
        campEventFreq: 2,
      },
      worldLore: {
        genre: '高智商多阵营大逃杀 · 缩圈求生、结盟背叛与掀翻主办方棋盘',
        powerTier: '现代特种战术火器、陷阱黑客与残酷人性心理博弈',
        coreRules: '多阵营潜伏与对抗攻击生态（faction-pvp）+ 写实永死铁律（realistic-no-resurrection）：全岛12名参赛者分属不同立场——身边人里有生死不渝的真同伴（ally）、有可凭利益拉拢的摇摆独行客（neutral-recruitable），更有绝不可调和、随时会在缩圈决战暴起发难的潜伏死敌（unrecruitable-rival / undercover-traitor）！',
        factionsText: '主角破局小队、主办方安插清场的「处决者猎杀组」、为争夺仅存3个潜艇席位不择手段的独行狼参赛者、暗网观战董事会。',
        worldCrisisLevel: 85,
        customNotes: '步步惊心的缩圈广播压迫感、空投箱争夺战与「谁能把后背托付到最后一圈」的极致戏剧张力。',
      },
      boss: {
        enabled: true,
        name: '零号卫冕冠军·「屠夫」雷泽 & 方舟典狱长主机',
        title: '身披重甲手持转管机枪镇守终圈停机坪的主办方清道夫',
        archetype: 'rival',
        phases: 3,
        currentPhase: 1,
        powerScale: 1.35,
        doomClock: { label: '全平台六扇区红雾终极缩圈倒计时', value: 1, max: 6, note: '每推进一格将永久毒封一个扇区，第6格仅剩中央塔顶十米决战圈' },
        foreshadowing: 'high',
        allowWeaknessBreak: true,
        discoveredWeaknesses: [],
      },
    },
    blueprint: {
      corePremise: '废弃公海钻井平台「灰烬方舟」在轰鸣中拉响第一轮红雾缩圈警报，十二名被锁上感应颈环的参赛者分散于六大扇区。广播冷酷宣布：六小时后唯有不超过三人能登上逃生潜艇——而你在六号货柜区醒来时，身边已聚拢了三名立场莫测的同行者！',
      centralConflict: '在步步紧逼的毒雾与多方猎杀中识破叛徒、凝聚真盟友，是顺从血腥规则杀入前三席，还是破解颈环直捣顶层控制塔让主办方血债血偿。',
      routeBranches: [
        routeDef('route-rebel', '破环掀桌·反攻控制塔线', '集齐屏蔽母片黑入典狱长主机，解除全员颈环炸药杀上VIP观战层'),
        routeDef('route-tactical', '卡圈猎手·智取巅峰线', '利用平台地形与空投诡雷借刀杀人，以最小代价淘汰所有敌对猎杀组'),
        routeDef('route-faction', '合纵破盟·心理暗战线', '精准揪出队伍里的潜伏内鬼并策反摇摆高手，瓦解屠夫的清场同盟'),
        routeDef('route-promise', '三席生死让·绝境羁绊线', '在残酷人性试炼场守住底线与真心，与挚友背靠背杀穿终圈重围'),
      ],
      endings: [
        endingDef('true', '真结局', '方舟起义：葬送暗网赌局的海上破晓', '成功破解颈环死锁、击毙屠夫并占领顶层控制塔向公海巡逻舰曝光暗网坐标', '所有幸存真盟友无需自相残杀集体登上直升机，灰烬方舟的罪恶金主名单在一夜之间引爆全球头条。', 15),
        endingDef('heroic', '王道结局', '终圈幸存者：冲出红雾地狱的三张船票', '正面击败所有敌对阵营守住逃生潜艇三席名额，与两位生死同伴平安离岛', '潜艇舱门合拢下潜入蔚蓝深海，你们脱力靠在舱壁上看着彼此劫后余生的狼狈笑脸，终于活过了这漫长一夜。', 25),
        endingDef('bittersweet', '代价结局', '独行冠军：浸血筹码换来的孤身自由', '杀穿全岛十二人独自站上终圈塔顶，身边却已空无一人', '直升机放下了唯一一条软梯，海风吹散红雾，你攥着同伴留下的铭牌发誓总有一天要回来彻底炸沉这座炼狱。', 15),
        endingDef('twist', '颠覆结局', '新庄家登台：接管灰烬终端的影子裁决官', '反客为主挟持控制室主办人夺取暗网百亿资金池控制权', '猎物在一夜间变成了持枪指着庄家脑袋的新主人，这场游戏的规则从此改由你来书写。', 15),
        endingDef('bond', '羁绊结局', '同生共死锁：宁可拆环共爆也不放开的手', '在终圈名额抉择关头拒绝牺牲对方，以极限黑客同步解除两人颈环携手突围', '当颈环绿灯同时熄灭脱落坠海，你们在朝阳甲板上紧紧相拥，赢下了连庄家都赌输的人性奇迹。', 20),
        endingDef('doom', '坏结局', '扇区封死：吞没在第六圈红雾里的盲音', '遭潜伏死敌背刺得手或缩圈倒计时耗尽被困毒区', '冰冷的淘汰计数广播跳动了一格，海浪依旧拍打着锈蚀的钢铁桩柱。', 10),
      ],
    },
  },
  startingPlayer: {
    name: '秦野',
    role: '07号参赛者 · 前特种危机谈判与战术教官',
    school: '第六货柜扇区起始点',
    path: '反伏击战术 / 心理博弈',
    realm: 'A级高危种子选手',
    quote: '想在我的队伍里玩背后捅刀那一套，最好先算算自己拔枪有没有我快。',
    note: '左颈扣着编号07的钛合金感应环，手里握着开局补给包里的战术折刀与一把半满弹匣手枪，眼神冷静如鹰。',
    skills: ['杀意警觉', '近身夺刃', '利益谈判'],
    abilities: [
      { id: 'ab-threat-scan', name: '战术视线扫描', desc: '快速评估周围掩体射界与同行者的持枪戒备姿态' },
      { id: 'ab-disarm-lock', name: '闪电反关节缴械', desc: '近身瞬间卸掉突袭者手中火器或冷兵器' },
    ],
    items: ['9mm战术手枪（7发）', '零号屏蔽母片残件', '防毒半面罩'],
    initialSkillLevels: { 'betrayal-sense': 1, 'silent-takedown': 1 },
  },
  startingParty: [
    allyDef({
      id: 'ally-1',
      name: '苏晚音（03号）',
      publicRole: '冷静果决的战地急救医生兼无线电黑客',
      school: '第六扇区同批苏醒者',
      path: '战地急救 · 颈环电子破解',
      faction: 'ally',
      quote: '潜艇只有三个座位是主办方挑拨互杀的阳谋——秦野，只要你护住我黑进两座中继站，我能把我们的颈环一起拆掉！',
      note: '扎着利落低马尾的清冷女军医，开局主动替你包扎了擦伤并坦诚展示了她手里半套拆环解码器，是全场罕见的纯粹破局派真盟友。',
      skills: ['弹雨急救', '颈环解码', '毒雾防护'],
      items: ['微型信号示波器', '复合止血缝合包'],
      vitals: [
        vital('hp', '生存体能', 88, 100, '', true),
        vital('armor_plate', '战术插板护甲', 75, 100, ''),
        vital('zone_filter', '红雾滤毒与安全余量', 95, 100, ''),
      ],
      affinity: 32,
      trust: 45,
      stage: '熟稔',
      attitudeHint: '态度：真诚可靠的生死盟友，把破环共生的希望完全押在你身上',
      assistBonus: 2,
      memories: ['苏醒第一分钟两人被自动机枪塔扫射时，你把她扑进集装箱死角救了她一命'],
      secrets: [
        {
          category: 'motive',
          hint: '她对灰烬方舟颈环的固件版本号脱口而出，绝非普通医院医生。',
          truth: '她妹妹曾作为上一届被迫参赛的医疗测试员死在这座平台上，她是故意伪造简历混入名单，誓要从内部瘫痪整套方舟颈环系统救出幸存者。',
        },
      ],
    }),
    allyDef({
      id: 'ally-2',
      name: '银狐·叶琳娜（09号）',
      publicRole: '背着复合弓的独行雇佣兵狙击手',
      school: '东欧自由佣兵团',
      path: '无声弓弩 · 制高点架枪',
      faction: 'neutral-recruitable',
      quote: '别用那种眼神防着我，教官先生。在干掉拿重机枪的「屠夫」之前，跟你们两个聪明人组队显然划算得多。',
      note: '占据集装箱顶层制高点的金发女狙击手，明码标价讲规矩，只要利益一致与实力受认可便能整合为强力队友，若觉得你软弱则会独自脱队。',
      skills: ['高台狙射', '索降机动', '战场搜刮'],
      items: ['战术碳纤复合弓', '高倍测距望远镜'],
      vitals: [
        vital('hp', '生存体能', 95, 100, '', true),
        vital('armor_plate', '战术插板护甲', 85, 100, ''),
        vital('zone_filter', '红雾滤毒与安全余量', 90, 100, ''),
      ],
      affinity: 18,
      trust: 26,
      stage: '初识',
      attitudeHint: '态度：实用主义摇摆观望（分配空投公平且展现指挥力即可彻底拉拢入队）',
      assistBonus: 2,
      memories: ['刚才一箭射爆了偷窥你们的主办方直播无人机以示结盟诚意'],
      secrets: [
        {
          category: 'motive',
          hint: '她每次看腕表筹码余额时都在默算距离一百万美金赎金还差多少。',
          truth: '她并非嗜杀狂徒，而是为凑齐重病幼弟的器官移植天价手术费才签下卖身参赛契约；只要承诺帮她拿足空投赏金或逃生席位，她便绝不背叛。',
        },
      ],
    }),
    allyDef({
      id: 'ally-3',
      name: '韩笑（12号）',
      publicRole: '挂着人畜无害笑容的热心大学生跑酷主播',
      school: '第六扇区偶遇投靠者',
      path: '攀爬跑酷 · 暗藏毒刃',
      faction: 'unrecruitable-rival',
      quote: '哥！姐！太好了终于遇到好人了，我手里刚捡到一张五号区空投密码卡，带我一个我给你们当探路工兵行不行！',
      note: '穿着连帽卫衣一脸阳光讨好的年轻小伙，嘴甜勤快主动帮忙背水袋，实则眼底深处偶闪过一丝嗜血算计的寒光。',
      skills: ['钢架跑酷', '伪装示弱', '背刺飞刀'],
      items: ['五号区空投预告卡', '袖口弹簧三棱刺（藏匿）'],
      vitals: [
        vital('hp', '生存体能', 96, 100, '', true),
        vital('armor_plate', '战术插板护甲', 82, 100, ''),
        vital('zone_filter', '红雾滤毒与安全余量', 88, 100, ''),
      ],
      affinity: -15,
      trust: 10,
      stage: '初识',
      attitudeHint: '态度：表面热情顺从，站位却总习惯性绕向队友侧后盲区（高危预警！）',
      assistBonus: 1,
      memories: ['自称一路躲在通风管没杀过人，鞋底却沾着五号区油库才有的暗红血迹'],
      secrets: [
        {
          category: 'allegiance',
          hint: '全平台淘汰广播刚响起「08号选手出局」不久，他卫衣拉链内侧的筹码表竟悄悄多跳了100点击杀赏金。',
          truth: '他是主办方秘密签约的「猎杀激励内鬼（不可调和死敌）」，每在暗中背刺害死一名临时队友可拿双倍奖金——他递出的五号区空投卡正是联合屠夫设下的伏击陷阱！',
        },
      ],
    }),
  ],
  startingClues: [
    {
      id: 'clue-01',
      title: '第一轮缩圈广播与坠落在五号栈桥的红烟空投',
      detail: '【全岛广播】剩余存活11/12人；第六货柜区将在15分钟后注入致命红雾！连接五号安全区的栈桥正中央刚降下一只高级军火空投箱。',
      status: '缩圈倒计时',
      foundAt: '第六货柜扇区广播塔',
    },
  ],
  openingScene: {
    id: 'ark-act1-opening',
    act: '第一幕 · 红雾初临',
    title: '栈桥红烟空投与身后的笑脸同行者',
    state: '进行中',
    summary: '海风裹挟着刺耳的防空缩圈警报掠过生锈钻井平台，六号区边缘的通风口已开始嘶嘶喷出猩红毒雾！前方通往五号安全区的钢铁栈桥中央冒着诱人的空投红烟，而刚投靠过来的12号韩笑正热情催促大家快冲过去开箱！',
    goal: '在毒雾封锁六号区前完成安全转移，甄别身边三名同行者的忠奸底细并决定如何处置栈桥空投诱饵。',
    context: [
      '【GM 场面】铅灰色的公海怒涛拍打着百米高的钻井钢铁桩柱，头顶巨型全息计分屏冷酷闪烁着猩红数字——『ALIVE: 11 / 12』。随着第一轮缩圈汽笛轰然拉响，你们所在的六号货柜区北侧管道阀门齐齐爆开，翻涌的暗红神经毒雾正以肉眼可见的速度向南吞噬！唯一通往五号安全区的悬空钢铁栈桥中段，一具挂着降落伞的黄金空投箱刚刚砸落冒起滚滚红烟，桥对岸的油罐阴影里却静得连一只海鸥都没有。',
      '【苏晚音（03号） · 蹲在掩体后飞快扫了一眼示波器，扯了扯你的战术背心压低声音】「秦野，桥头右侧有一座主办方的颈环信号中继箱，给我四十秒就能拷走第一份密钥！另外……小心那个刚凑过来的12号小子，他呼吸频率太稳了，根本不像被吓坏的大学生。」',
      '【银狐·叶琳娜（09号） · 单膝跪在三层高货柜顶拉满复合弓，冷笑一声通过耳麦报点】「桥对岸二楼油罐后面至少趴着两把步枪在钓空投鱼呢。教官，想吃这口空投肥肉就得有人拉枪线、有人绕下层检修管反摸他们屁股——战利品四六开，你指挥我就跟。」',
      '【韩笑（12号） · 满脸天真热切地晃了晃手里的密码卡，主动站到你和苏晚音侧后方半步】「哥！毒雾还有十分钟就漫过来了，别耽搁啦！我有免读条秒开空投的密码卡，你和医生姐姐走前头掩护，我在后头帮你们盯着退路呗！」',
    ].join('\n\n'),
    partyBeats: [
      {
        actorId: 'ally-1',
        name: '苏晚音（03号）',
        mood: '警觉坚定',
        action: '一边将数据探针插入桥头中继箱接口，一边右手悄悄按住防身手术刀防备韩笑靠近',
        line: '「密钥读条已到40%，秦野，千万别让不熟的人站我们背后！」',
        relationHint: '全心推进破环大计，并敏锐向你发出内鬼预警',
      },
      {
        actorId: 'ally-2',
        name: '银狐·叶琳娜（09号）',
        mood: '冷酷专业',
        action: '复合弓箭头稳稳在桥对岸伏击点与桥下韩笑之间微调，等你下达清晰分赃与战术指令',
        line: '「快做决定教官，毒雾可不等人。」',
        relationHint: '专业火力支点，看重你的战术魄力与契约精神',
      },
      {
        actorId: 'ally-3',
        name: '韩笑（12号）',
        mood: '伪善催促',
        action: '笑容满面地催你先上无遮挡栈桥，揣在卫衣兜里的右手已悄然勾住了三棱刺指环',
        line: '「快冲呀秦哥，空投里肯定有防弹衣和满配步枪！」',
        relationHint: '极力诱骗你们踏入桥面交叉火网以便背后发难',
      },
    ],
    choices: [
      '先发制人揪出内鬼：假意转身迈步，实则闪电反关节夺下韩笑卫衣兜里的凶器与筹码表当场制服，逼他自己走最前头去开空投趟雷（危机警觉/近身搏杀检定）',
      '联手叶琳娜反蹲伏击圈：承诺空投武器优先分她，让她在高台压制桥对岸枪手，你护着苏晚音拷完颈环密钥后走桥下检修管绕后反杀伏兵（心理博弈/缩圈机动检定）',
      '驱虎吞狼隔岸观火：用空投黑市终端发射假求救烟雾弹把附近另一支游荡猎杀组引上栈桥，趁桥头两伙人火并时稳稳收割渔翁之利（心理博弈/陷阱诡雷检定）',
      '破环优先稳健卡圈：不贪高危诱饵空投，全力护卫苏晚音拔下第一块中继芯片并提前抢占五号区制高通风塔架设诡雷防线（陷阱诡雷/生死后背检定）',
    ],
    choiceContexts: [
      '极其解气的反背刺神操作！开局直接废掉不可调和内鬼的暗算并拿他当肉盾诱饵，全队安全感与叶琳娜敬畏度拉满。',
      '确立三人精英铁三角同盟，既彻底收编强力狙击手叶琳娜，又不耽误苏晚音的破环主线进度。',
      '大逃杀高智商控场玩法，兵不血刃消耗场内竞争对手人数并白捡满地淘汰筹码箱。',
      '直奔真结局破环掀桌路线，牢牢掌控五号安全区地形咽喉，把苏晚音信赖度推至最高。',
    ],
    selectionMode: 'single',
  },
};

const PRESET_19_TANG_DETECTIVE = {
  id: 'tang-detective',
  index: 19,
  genreTag: '历史奇案',
  genreCategory: 'historical-detective',
  icon: '🏮',
  accentColor: '#f97316',
  badge: '盛唐烟火 · 诡谲奇案',
  title: '【历史奇案】长安夜未央：盛唐探案录',
  subtitle: '盛唐烟火与诡谲奇案 · 武艺/才学/官威面板 · 东西市胡商铺',
  episode: '第一案 · 上元万国灯会的幻术金吾血案',
  edition: '盛唐大理寺诡案实录规则 v2.0',
  tagline: '百千灯火照长安，胡姬酒肆笑语喧。当西市胡商献上的吞刀幻戏变成金吾卫将军离奇自燃之谜，唯有大理寺铁笔与横刀可破鬼神妄言！',
  worldFramework: {
    worldId: 'tang-detective',
    worldTitle: '长安夜未央：盛唐探案录',
    genreTag: '历史奇案',
    attributesSchema: [
      attr('tang_martial', '盛唐武艺', 13, '决定唐横刀格斗、纵马追凶于一百零八坊与破除机关暗器'),
      attr('classic_erudition', '经史博物', 14, '决定西域幻术机关拆解、唐律断罪、胡汉典籍与诗词暗语考据'),
      attr('coroner_eye', '仵作勘验', 13, '决定验骨辨毒、磷火自燃伪装识破与案发现场微痕还原'),
      attr('magistrate_awe', '大理寺官威', 12, '决定升堂喝问、震慑勋贵豪奴与调动不良人封坊协查'),
      attr('bazaar_ties', '东西市人脉', 12, '决定波斯胡商套话、地下鬼市寻踪与三教九流暗线打探'),
    ],
    vitalsSchema: [
      vital('hp', '气血体魄', 95, 95, '刺客伏杀与奇毒凶险异常，写实历史奇案一旦殉职将青史留名不可复生', true),
      vital('clarity', '神思清明', 90, 100, '抵御西域迷魂幻香、障眼鬼戏与连夜阅卷的精神定力'),
      vital('authority', '朝野官威', 80, 100, '办案公允神速则百姓称颂、圣心嘉许；受勋贵掣肘挫败将面临停职夺印'),
    ],
    economyPreset: {
      currencyName: '开元通宝',
      currencySymbol: '贯',
      startingBalance: 240,
      tokenName: '大理寺银鱼符',
      startingTokens: 2,
      shopName: '长安西市波斯邸店 · 胡商万宝奇珍铺',
      shopItems: [
        shopItem('tng-wine-grape', '凉州琥珀葡萄酒与胡饼', 'consumable', 'common', 35, '西市胡姬酒肆招牌美馔，恢复 35 点气血体魄'),
        shopItem('tng-incense-wake', '天竺龙脑醒神鼻烟壶', 'consumable', 'common', 40, '一嗅即破幻术迷香障眼法，恢复 35 点神思清明'),
        shopItem('tng-warrant-drum', '尚书省协查通关红牒', 'consumable', 'rare', 95, '无视王侯府邸门房阻拦依法搜证，立即恢复 25 点朝野官威'),
        shopItem('tng-saber-heng', '宿铁百炼错银唐横刀', 'equipment', 'rare', 150, '直刃破甲凛然生威，盛唐武艺与捉贼缉凶检定 +2', {
          equipSlot: 'weapon',
          rollBonus: 2,
          targetSkills: ['hengdao-arrest', 'rooftop-pursuit'],
        }),
        shopItem('tng-kit-coroner', '银针醋伞洗冤勘验箱', 'equipment', 'epic', 220, '内备红油纸伞验骨与百毒试纸，仵作勘验与拆穿鬼戏检定 +3', {
          equipSlot: 'accessory',
          rollBonus: 3,
          targetSkills: ['bone-autopsy', 'illusion-debunk'],
        }),
        shopItem('tng-robe-purple', '绯色獬豸暗纹官袍内甲', 'equipment', 'rare', 140, '外显司法铁面威仪内衬护心软革，官威审讯与防刺检定 +2', {
          equipSlot: 'armor',
          rollBonus: 2,
          targetSkills: ['court-gavel'],
        }),
        shopItem('tng-book-law', '《唐律疏议·断狱折冲注》', 'skillbook', 'rare', 120, '引经据典令皇亲国戚亦无从抵赖，研读后 +1 技能点', {
          targetSkills: ['court-gavel'],
        }),
        shopItem('tng-book-magic', '《西域幻戏机关揭秘图谱》', 'skillbook', 'rare', 125, '拆解吞火、空箱藏人与磷粉鬼火把戏，使用后 +1 技能点', {
          targetSkills: ['illusion-debunk'],
        }),
        shopItem('tng-pack-camel', '丝路驼队密封的撒马尔罕锦匣', 'mystery_pack', 'epic', 165, '挑开火漆盲盒，随机获得异域奇物卡、神探断案能力卡或长安隐秘人脉名刺'),
        shopItem('tng-imperial-doctor', '太医署圣手急诊金牌', 'consumable', 'epic', 240, '调动宫廷御医救回重伤休养或落入暗牢暂离（MIA）的办案同僚'),
      ],
    },
    skillTreePreset: [
      skillCat('forensic-truth', '洗冤勘验与破妄', '🔍', [
        ['bone-autopsy', '红伞验骨辨毒术', 'coroner_eye', '借日光红油伞查验隐蔽骨裂、水银奇毒与假死换尸诡计', 'Lv.3 验尸与物证勘验检定获得优势', 'Lv.5 死人开口说话，从一缕灰烬直接锁定凶手职业与产地'],
        ['illusion-debunk', '揭穿鬼神障眼戏', 'classic_erudition', '用化学药理与滑轮光学当众拆穿所谓天谴鬼火与神仙索', 'Lv.3 免疫一切幻香迷障且破诡检定+2', 'Lv.5 当众复现凶手幻术手法令全城谣言不攻自破'],
        ['ward-map', '长安百八坊沙盘推演', 'classic_erudition', '熟稔坊墙水渠、宵禁鼓点与暗市车辙，锁死嫌犯逃窜时间差', 'Lv.3 追踪凶徒藏匿点检定+2', 'Lv.5 算准时辰提前在暗渠出口守株待兔瓮中捉鳖'],
      ]),
      skillCat('dalisi-sword', '大理寺横刀与缉捕', '⚔️', [
        ['hengdao-arrest', '金吾破阵横刀术', 'tang_martial', '大唐军阵快刀结合擒拿锁扣，专克江湖死士与西域弯刀客', 'Lv.3 近身缉凶与招架检定+2', 'Lv.5 生擒敌方首脑毫发无损押上公堂画押'],
        ['rooftop-pursuit', '跃马踏坊追风术', 'tang_martial', '纵骏马穿街过巷、借灯棚飞索追击夜行飞贼', 'Lv.3 追逐战与高处闪避检定获得优势', 'Lv.5 万盏花灯长街之上百步飞刀击落刺客弩机'],
        ['crossbow-guard', '不良人伏弩列阵', 'magistrate_awe', '调度坊间不良人与捕快结阵合围，防备劫狱灭口', 'Lv.3 小队协防与反伏击检定+2', 'Lv.5 设下请君入瓮局全歼幕后灭口死士团'],
      ]),
      skillCat('imperial-law', '铁面升堂与博弈', '⚖️', [
        ['court-gavel', '惊堂木雷霆断狱', 'magistrate_awe', '引大唐律例字字诛心，任凭老奸巨猾或王孙贵胄亦当堂破防', 'Lv.3 升堂审讯与驳斥权贵检定获得优势', 'Lv.5 御前对质铁证如山，获圣人亲赐尚方金印'],
        ['poetry-cipher', '翰林诗谶雅集破译', 'classic_erudition', '在曲江诗会与平康乐坊看破藏头诗暗语及前朝密图', 'Lv.3 文人雅集交涉与字画鉴定检定+2', 'Lv.5 一首即兴佳作名动长安，清流名士尽为助力'],
        ['underworld-informant', '鬼市不良帅暗线', 'bazaar_ties', '收服东西两市地下蛇头与波斯商队，重金悬赏买通关节', 'Lv.3 西市胡商铺购置奇物享八五折', 'Lv.5 半个长安城的三教九流皆成了你的办案耳目'],
      ]),
      skillCat('changan-fellows', '花萼楼烟火同僚', '🍷', [
        ['night-supper', '东市毕罗炙肉夜宵', 'bazaar_ties', '查案间隙请同僚吃一顿热腾腾的水盆羊肉与胡麻饼，士气大振', 'Lv.3 休整用餐回满全队神思并大幅增进同僚好感', 'Lv.5 烟火温情凝聚出生死不弃的盛唐探案铁三角'],
        ['team-deduction', '签押房连夜合议', 'classic_erudition', '汇总仵作、武侯与胡商向导的视角盲区，拼出惊天大案全貌', 'Lv.3 同伴援护检定加值额外+1', 'Lv.5 每集齐三项旁证自动洞悉幕后真凶动机'],
        ['imperial-grace', '万民伞清誉护身', 'magistrate_awe', '屡破奇案为民申冤，长安百姓自发拥护令奸佞不敢暗害', 'Lv.3 朝野官威绝不因权贵施压下跌', 'Lv.5 万民请命直达天听，破格擢升大理寺卿'],
      ]),
    ],
    cardsPreset: {
      identity: [
        cardDef('tng-id-judge', 'identity', '新科进士出身的大理寺少卿司直', 'epic', '既有状元之才又曾随边军习得一手凌厉横刀，专破诡谲悬案', {
          passiveTrait: '经史博物与大理寺官威检定+2',
          bonusSkill: 'illusion-debunk',
          bonusCurrency: 60,
        }),
        cardDef('tng-id-coroner', 'identity', '家传洗冤秘录的断骨神探', 'rare', '验尸千具从无错漏，一切装神弄鬼在你的勘验箱前皆无所遁形', {
          passiveTrait: '仵作勘验与识毒检定+2',
          bonusSkill: 'bone-autopsy',
        }),
        cardDef('tng-id-marshal', 'identity', '出身不良人世家的长安活地图', 'rare', '东西两市一百零八坊哪家墙根有狗洞、哪家胡商卖禁药门儿清', {
          passiveTrait: '东西市人脉与盛唐武艺检定+2',
          bonusSkill: 'underworld-informant',
          bonusCurrency: 70,
        }),
      ],
      ability: [
        cardDef('tng-ab-debunk', 'ability', '「此乃白磷遇风自燃，何来鬼神天谴！」', 'epic', '当众戳穿幻术谎言震慑全场，本次推理或审讯检定总值 +4', {
          rollBonus: 4,
        }),
        cardDef('tng-ab-blade', 'ability', '横刀出鞘寒光照花灯', 'rare', '大唐司法威严加持，本次缉凶或威慑检定获得【优势】', {
          advantage: true,
        }),
        cardDef('tng-ab-coin', 'ability', '抛给波斯酒保一串开元通宝', 'common', '金银开道知无不言，使本次打探或搜查 DC -3', {
          dcShift: -3,
        }),
      ],
      item: [
        cardDef('tng-it-lamp', 'item', '金吾将军灰烬旁残留的鎏金幻兽香球', 'rare', '内层机括采用罕见的波斯陀螺平衡环，残留着混有白磷与龙涎香的奇特粉末'),
        cardDef('tng-it-pass', 'item', '上元夜皇城诸坊彻夜通行银鱼符', 'epic', '圣人特旨赐予查案组的通行信物，可在上元三夜自由进出宵禁坊市与宫城夹道'),
        cardDef('tng-it-map', 'item', '前朝隋大兴城地下暗渠残图', 'legendary', '揭开幻术师如何在众目睽睽下凭空消失于花灯高台之下的终极地理秘密'),
      ],
    },
    directorOverrides: {
      revealStyle: 'mystery-box',
      pacingSpeed: 3,
      difficultyTier: 'balanced',
      chaosLevel: 45,
      partyEcology: 'pure-coop',
      resurrectionLaw: 'realistic-no-resurrection',
      fogOfWar: { maskHiddenSecrets: true, maskExactAffinity: true },
      romanceAndParty: {
        romanceMode: 'free-organic',
        romanceWeight: 50,
        jealousyTension: 25,
        partyAutonomy: 80,
        campEventFreq: 2,
      },
      worldLore: {
        genre: '盛唐历史诡谲探案（狄仁杰/唐朝诡事录风味）· 万国烟火与奇技幻术破谜',
        powerTier: '写实盛唐武艺与机关幻术化学诡计（外表妖异如神鬼，内核皆是人心算计与奇巧机关）',
        coreRules: '纯粹同僚探案（pure-coop）+ 写实生死法则（realistic-no-resurrection）：一切看似妖魔索命的诡案背后皆有精密的物理/毒理/幻戏手法与朝野恩怨，严禁真神鬼机械降神，让玩家享受剥开鬼神外衣直指人心的破案快感！',
        factionsText: '大理寺特命探案司、西市胡商幻戏团「火祆百戏班」、掌管京城防务的金吾卫勋贵、觊觎边关兵甲账册的幕后黑手。',
        worldCrisisLevel: 58,
        customNotes: '极尽盛唐气象之美：上元二十丈灯轮、胡旋舞、胡麻饼羊肉香与诡谲波斯幻术的华丽碰撞。',
      },
      boss: {
        enabled: true,
        name: '幻戏宗师「火祆幻王」阿罗憾 & 兵部蛀虫郑国公世子',
        title: '借上元天火鬼神异象掩盖焚毁边军劣质甲胄铁证并谋刺圣驾的阴谋双首脑',
        archetype: 'mastermind',
        phases: 3,
        currentPhase: 1,
        powerScale: 1.25,
        doomClock: { label: '上元三夜花萼相辉楼御前献艺倒计时', value: 1, max: 6, note: '第6格三更灯轮最高潮时，装满猛火油的巨型机关凤灯将直扑御楼' },
        foreshadowing: 'high',
        allowWeaknessBreak: true,
        discoveredWeaknesses: [],
      },
    },
    blueprint: {
      corePremise: '开元盛世上元佳节，长安撤宵禁三夜，万盏花灯如昼。然而就在西市二十丈灯轮亮起的一瞬，登台巡视的右金吾卫郎将竟在万民仰望下口吐青蓝鬼火离奇「天谴自燃」，临死前直指空无一人的灯轮顶端高喊『火凤索命』！圣人震怒，命你们大理寺探案组限三夜灯会落幕前勘破妖言真凶。',
      centralConflict: '拨开笼罩长安的火凤鬼神恐慌，查明假死掉包与磷火猛火油幻戏诡计，在三更御前大献艺前阻止针对花萼相辉楼的惊天火攻刺驾案。',
      routeBranches: [
        routeDef('route-autopsy', '洗冤破妄·科学拆诡线', '从焦尸牙齿与香球白磷入手，当众拆穿天谴把戏还原假死灭口链条'),
        routeDef('route-bazaar', '西市暗渠·胡商寻踪线', '深入波斯胡肆与地下隋代暗水道，直捣火祆百戏班的猛火油机关工坊'),
        routeDef('route-noble', '铁面弹劾·勋贵查账线', '顺着金吾郎将生前暗查的边军劣甲贪墨账，揪出买凶造神的国公世子'),
        routeDef('route-lantern', '灯火良宵·长安佳话线', '在破案奔波的上元花灯夜与倾心同僚共赏火树银花，留下盛唐浪漫佳话'),
      ],
      endings: [
        endingDef('true', '真结局', '万灯无恙照盛唐：花萼楼前的雷霆破局', '识破假死调包、截停猛火油机关巨凤并于御前将国公世子与幻王一网打尽', '二十丈灯轮璀璨依旧，圣人于花萼楼凭栏赐酒，长安百万百姓欢声雷动，你们的名字化作开元盛世最耀眼的神探传奇。', 15),
        endingDef('heroic', '王道结局', '铁笔破鬼神：名震长安的大理寺青天', '及时摧毁火攻阴谋护卫圣驾周全，令鬼神谣言烟消云散', '金吾卫与大理寺旗帜迎风招展，西市重归胡汉通商繁华，你获赐绯袍金鱼袋名满京华。', 25),
        endingDef('bittersweet', '代价结局', '残灯余烬：烧毁在暗渠里的半册贪墨账', '成功救下花萼楼万民性命，但国公府抢先弃车保帅自尽断了顶层铁证', '虽然未能连根拔除勋贵老树，但边军将士总算换上了好甲，你们在曲江畔饮酒立誓来日必讨尽余孽。', 15),
        endingDef('twist', '颠覆结局', '西市奇技司：收编幻戏班的大唐暗探头领', '策反并非真心谋逆的波斯幻术匠人戴罪立功，组建专破异域奇案的特种奇技署', '从此大唐多了一支精通机关光学与西域秘术的神秘探案奇兵，丝路万里奇案皆归你辖制。', 10),
        endingDef('bond', '羁绊结局', '火树银花合：朱雀桥边的猜灯谜之约', '大案告破恰逢上元尾夜，与生死同行的红颜知己在灯河下互赠同心结', '褪去官袍威严，你们并肩走过洒满月光与花灯倒影的曲江石桥，盛世烟火皆在彼此含笑眼眸之中。', 25),
        endingDef('doom', '坏结局', '火凤焚楼：惊扰盛世繁华的上元长夜', '三夜限期耗尽未能截获机关凤灯，花萼楼火起酿成朝野巨震', '焦烟遮蔽了长安明月，大理寺大印被收回，盛世阴影自此悄然滋生。', 10),
      ],
    },
  },
  startingPlayer: {
    name: '裴玄度',
    role: '大理寺特命司直（正六品主办探案官）',
    school: '大理寺少卿详断署',
    path: '洗冤推演 / 唐横刀术',
    realm: '新锐神断官',
    quote: '世间从无凭空燃起的鬼火，若有，定是有人先在暗处浇满了贪婪的油。',
    note: '身着青绿圆领澜衫官服、腰悬宿铁唐横刀与银鱼符，正立于西市二十丈大灯轮高台案发现场勘验青蓝灰烬。',
    skills: ['现场推演', '唐律断狱', '横刀防身'],
    abilities: [
      { id: 'ab-law-awe', name: '奉旨勘案', desc: '亮出大理寺银鱼符镇住骚动百姓与推诿军士，接管现场' },
      { id: 'ab-ash-sniff', name: '辨灰识药', desc: '从火焰颜色与残灰气味精准辨认火药、白磷或西域油脂成分' },
    ],
    items: ['宿铁唐横刀', '大理寺通行银鱼符', '鎏金幻兽残破香球'],
    initialSkillLevels: { 'illusion-debunk': 1, 'bone-autopsy': 1 },
  },
  startingParty: [
    allyDef({
      id: 'ally-1',
      name: '谢灵犀',
      publicRole: '大理寺特聘女神医兼天才女仵作',
      school: '太医署杏林世家',
      path: '红伞验骨 · 百毒药理',
      faction: 'ally',
      quote: '裴司直请看死者咽喉——气管内并无烟灰呛入！这人在起火之前早就已经死了至少半个时辰！',
      note: '不畏世俗偏见执掌验尸银刀的清丽奇女子，戴着素白绢手套蹲在尸身旁时专注得发亮，下值后却最爱拉你去东市尝新出的樱桃毕罗。',
      skills: ['红伞验尸', '奇毒辨析', '金针急救'],
      items: ['紫檀洗冤勘验箱', '辟秽龙脑香囊'],
      vitals: [
        vital('hp', '气血体魄', 84, 84, '', true),
        vital('clarity', '神思清明', 95, 100, ''),
        vital('authority', '朝野官威', 78, 100, ''),
      ],
      affinity: 38,
      trust: 52,
      stage: '在意',
      attitudeHint: '态度：办案时心有灵犀的最佳拍档，私下对你极尽温柔细心',
      assistBonus: 2,
      memories: ['满朝文武皆嫌女仵作晦气时，唯独你力排众议正式上表聘她入大理寺同堂办案'],
      secrets: [
        {
          category: 'past',
          hint: '查验死者腰间那枚边军甲胄验收铜牌时，她的银针微不可察地停顿了一瞬。',
          truth: '她兄长两年前在陇右边关因朝廷配发的劣质脆铁甲被吐蕃冷箭射穿殉国，她入大理寺正是为了有朝一日查清军械贪墨大案。',
        },
      ],
    }),
    allyDef({
      id: 'ally-2',
      name: '阿史那明珠（波斯胡商向导娜娜）',
      publicRole: '西市如意酒肆胡旋舞头牌兼粟特商帮小东家',
      school: '西市丝路胡商会',
      path: '西域幻戏揭秘 · 九姓胡语人脉',
      faction: 'ally',
      quote: '大人明鉴！那种烧起来冒青蓝冷光还不烫手的把戏叫『波斯冷焰油』，整个长安西市只有三家暗铺配得出来，奴家这就带您去堵门！',
      note: '碧眼卷发、足腕系着金铃铛的明艳混血胡商少女，精通七国胡语与西域杂技门道，为了洗清西市胡商冤屈主动请缨带路。',
      skills: ['幻戏拆招', '胡商暗市交涉', '飞索轻身舞'],
      items: ['西市九姓商帮金筹', '波斯琉璃望远筒'],
      vitals: [
        vital('hp', '气血体魄', 88, 88, '', true),
        vital('clarity', '神思清明', 86, 100, ''),
        vital('authority', '朝野官威', 72, 100, ''),
      ],
      affinity: 34,
      trust: 42,
      stage: '熟稔',
      attitudeHint: '态度：热情大方敢爱敢恨，钦佩你不拿胡商当替罪羊的公道胸襟',
      assistBonus: 2,
      memories: ['金吾卫副将企图不分青红皂白抓捕整条街无辜胡商充数时，被你横刀拦下秉公阻止'],
      secrets: [
        {
          category: 'motive',
          hint: '她对「火祆百戏班」班主阿罗憾的手势暗号似乎格外熟悉又忌惮。',
          truth: '阿罗憾其实是背叛她父亲商队盗走皇家贡品猛火油秘方的师叔，她急于助你破案清理门户夺回家族清誉。',
        },
      ],
    }),
    allyDef({
      id: 'ally-3',
      name: '秦烈',
      publicRole: '拨归大理寺听用的前左骁卫猛将不良帅',
      school: '长安万年县不良人总捕',
      path: '陌刀破甲 · 百坊缉凶',
      faction: 'ally',
      quote: '裴大人只管断案，不管是国公府的恶奴还是飞檐走壁的幻术刺客，某家一刀连人带刀给您拍在地上！',
      note: '虎背熊腰、忠肝义胆的军伍硬汉捕头，手下管着长安城几十名眼明手快的不良人兄弟。',
      skills: ['重刀镇场', '坊门封锁', '暗渠追踪'],
      items: ['短柄铁锏与锁链', '长安百八坊巡夜铜锣'],
      vitals: [
        vital('hp', '气血体魄', 112, 112, '', true),
        vital('clarity', '神思清明', 80, 100, ''),
        vital('authority', '朝野官威', 85, 100, ''),
      ],
      affinity: 30,
      trust: 48,
      stage: '熟稔',
      attitudeHint: '态度：对你心服口服的铁血护卫，指哪打哪绝不含糊',
      assistBonus: 1,
      memories: ['曾被权贵诬陷殴打皇亲，是你查明真相保住了他的差事与军籍'],
      secrets: [
        {
          category: 'past',
          hint: '他认出死者焦黑护腕内侧刻着的刀铭并非右金吾郎将本人惯用佩刀。',
          truth: '死者生前曾是他在陇右军中的老战友，昨夜刚私下约他上元节后一起向御史台举报兵部甲胄弊案，这桩自燃案分明是杀人灭口甚或李代桃僵！',
        },
      ],
    }),
  ],
  startingClues: [
    {
      id: 'clue-01',
      title: '未呛入烟灰的咽喉与错配的佩刀铭文',
      detail: '灯轮高台上的焦尸在起火前早已气绝，且身高指骨与金吾郎将档案略有出入——真郎将极可能被掳走灭口或调包假死！',
      status: '惊人验尸发现',
      foundAt: '西市二十丈大灯轮高台',
    },
  ],
  openingScene: {
    id: 'tng-act1-opening',
    act: '第一幕 · 上元惊变',
    title: '二十丈花灯轮下的青蓝冷焰',
    state: '进行中',
    summary: '长安西市万盏琉璃宫灯亮如星海，二十丈高的机括大灯轮高台上余烟袅袅，围观百姓因「火凤天谴」惊呼跪拜；而金吾卫副将竟急不可耐要强行抬走尸身火化结案，灯轮底座暗渠盖板下却刚闪过一道黑衣幻术师的残影！',
    goal: '当众稳住西市民心并喝退企图毁尸灭迹的金吾副将，锁定第一夜追查暗渠凶影还是夜审西市冷焰油黑铺。',
    context: [
      '【GM 场面】开元二十三年正月十五上元夜，长安西市火树银花合，星桥铁锁开。高达二十丈的巨型水转百戏花灯轮在夜空中流光溢彩，然而高台栏杆边却横着一具尚在飘散幽幽青蓝火苗的焦黑尸身，空气里弥漫着刺鼻的鱼腥蒜臭与异域龙涎浓香。台下数千赏灯百姓吓得纷纷跪倒高呼『火凤降怒』，更蹊跷的是，死者的副手——右金吾卫周副将竟带着二十名甲兵冲上高台，不许大理寺细验便要拿麻袋裹尸拉去城外乱葬岗焚毁避邪！',
      '【谢灵犀 · 撑开红油验骨纸伞稳稳挡在尸身前，清眸微凛转向你】「裴司直，绝对不能让他抬走尸首！死者舌下含着西域龟息麻药残渣且气管干净，这是先毒毙替身、再用白磷冷焰油烧脸毁容的移花接木之计！真的金吾郎将此刻说不定还活着被囚在某处！」',
      '【阿史那明珠 · 足腕金铃轻响跃上灯轮横梁，举起琉璃望远筒指向高台下方】「裴大人快看！灯轮转轴底下的隋代排水暗渠铁栅刚被人从里头钩上了，水面上漂着火祆百戏班独有的金孔雀翎毛——那群装神弄鬼的混蛋刚钻进暗渠往东边崇仁坊跑了！」',
      '【秦烈 · 铁塔般横跨一步按住周副将伸向尸身的佩刀手腕，声若洪钟】「瞎了你的狗眼！圣人钦命裴司直主办此案，谁敢动现场一根汗毛，先吃某家一记铁锏！大人，是先把这鬼鬼祟祟的周副将拿下审问，还是末将随您下暗渠追贼？」',
    ].join('\n\n'),
    partyBeats: [
      {
        actorId: 'ally-1',
        name: '谢灵犀',
        mood: '清冷笃定',
        action: '用银镊夹起香球残片蘸水复燃出一缕冷蓝磷火，随时准备配合你当众演示破除天谴谣言',
        line: '「只要大人当众点破白磷遇风自燃之理，百姓恐慌立解，那周副将也就没了强行焚尸的借口。」',
        relationHint: '已备好科学破妄的决定性实验物证',
      },
      {
        actorId: 'ally-2',
        name: '阿史那明珠（波斯胡商向导娜娜）',
        mood: '明快急切',
        action: '从腰间解下浸油火折与西市水道草图，灵巧地守在暗渠入口上方',
        line: '「暗渠通往三家卖冷焰油的胡商暗铺，趁他们还没洗掉身上的磷粉味儿，带奴家追吧！」',
        relationHint: '熟门熟路锁定幻戏班逃窜水道',
      },
      {
        actorId: 'ally-3',
        name: '秦烈',
        mood: '虎威凛凛',
        action: '单手死死钳住心虚冒汗的金吾副将，身后十余名不良人已持弩封住高台阶梯',
        line: '「这姓周的靴底也沾着暗渠青苔泥！准是里应外合的内鬼！」',
        relationHint: '一眼抓出周副将靴底青苔破绽',
      },
    ],
    choices: [
      '当众破妄立威擒内鬼：在二十丈高台接过谢灵犀的白磷冷焰当着万民复现「鬼火把戏」粉碎天谴谣言，顺势指出周副将靴底青苔将其当场锁拿突审（经史博物/大理寺官威检定）',
      '横刀入渠穷追幻术师：留秦烈封锁现场看押副将，自己携明珠与灵犀潜入灯轮下隋代暗渠追踪金孔雀翎毛，直捣冷焰油工坊救真郎将（盛唐武艺/长安沙盘检定）',
      '引蛇出洞秘访西市胡肆：故意对外宣布「确系天谴结案」麻痹幕后黑手，微服随阿史那明珠夜探三家波斯冷焰暗铺抓捕采买上线（东西市人脉/幻戏揭秘检定）',
      '细验替身尸体追索兵部账册：与谢灵犀、秦烈合力核验焦尸真实身份及郎将书房暗格，抢在国公府灭口前截获陇右劣质甲胄铁证（仵作勘验/现场推演检定）',
    ],
    choiceContexts: [
      '极具狄公神断风采的高光开局，万民喝彩令朝野官威暴涨，并直接从周副将嘴里撬出第一手同党供词。',
      '紧凑刺激的盛唐夜追动作线，最快机会救下尚未被灭口的真金吾郎将活人证。',
      '欲擒故纵的高明谍探解法，充分发挥胡商少女明珠的西市主场优势摸清火祆百戏班老巢。',
      '直击贪墨皇亲要害的硬派刑侦路线，极大触动谢灵犀与秦烈两位同僚的故人忠魂心结，羁绊深厚。',
    ],
    selectionMode: 'single',
  },
};

const PRESET_20_VILLAIN_REWRITE = {
  id: 'villain-rewrite',
  index: 20,
  genreTag: '穿书逆袭',
  genreCategory: 'isekai-villain-rewrite',
  icon: '📖',
  accentColor: '#c084fc',
  badge: '拔除死旗 · 反派改命',
  title: '【穿书逆袭】破灭旗标拔除计划',
  subtitle: '穿成必死反派靠智谋与好感改命 · 破灭度/魅力/谋略面板 · 商会奇珍阁',
  episode: '第一旗标 · 皇立学院的退婚断剑日',
  edition: '穿书先知与迷雾攻略规则 v2.0',
  tagline: '睁开眼成了原著第三卷必定身败名裂被流放处决的恶役公爵次子——好消息是距离死期还有九十天，更好的消息是全书隐藏机缘与反派女配的悲剧剧本都在你脑子里！',
  worldFramework: {
    worldId: 'villain-rewrite',
    worldTitle: '破灭旗标拔除计划',
    genreTag: '穿书逆袭',
    attributesSchema: [
      attr('plot_scheming', '破局谋略', 14, '决定利用先知信息差截胡机缘、化解原著栽赃陷阱与商业布局'),
      attr('noble_charm', '反派魅力', 13, '决定颠覆恶少刻板印象、优雅反差圈粉与刷爆关键角色好感'),
      attr('canon_foresight', '原著先知', 14, '决定回忆隐藏支线设定、提前掌握魔灾时间点与角色心结软肋'),
      attr('secret_magic', '暗藏修为', 12, '决定摆脱纨绔废柴体质、私下苦练暗影剑魔双修的真实战力'),
      attr('acting_grace', '影帝伪装', 12, '决定维持表面傲慢恶役人设不触发世界修正力、暗地救人于无形'),
    ],
    vitalsSchema: [
      vital('hp', '命格气血', 95, 95, '免死光环庇护下败北只会触发狼狈退场或禁闭（story-armor），但破灭旗标满格将迎来处刑结局', true),
      vital('anti_doom', '逆命气运（抗破灭度）', 70, 100, '越高代表拔除死亡Flag越彻底；跌至零点将被原著世界线强行推上断头台'),
      vital('butterfly_rate', '原著剧情偏离度', 65, 100, '随改写关键角色命运而攀升，可用于施展打破剧本宿命的逆天操作'),
    ],
    economyPreset: {
      currencyName: '公爵领狮心金克朗',
      currencySymbol: 'Kr',
      startingBalance: 800,
      tokenName: '金剪刀破旗徽章',
      startingTokens: 3,
      shopName: '王都星辰商业街 · 提前入股的四海奇珍商会',
      shopItems: [
        shopItem('vil-tea-calm', '皇室伯爵红茶与马卡龙下午茶篮', 'consumable', 'common', 110, '优雅维持贵族体面，恢复 35 点命格气血并提升在场角色好感印象'),
        shopItem('vil-quill-rewrite', '因果纠偏鹅毛金笔墨水', 'consumable', 'rare', 240, '悄然抹平一桩原身早年留下的荒唐恶行把柄，提升 25 点逆命气运'),
        shopItem('vil-potion-marrow', '黑市截胡的月华洗髓秘药', 'consumable', 'epic', 420, '原著男主第二卷才捡到的体质神药，饮下大幅精进修为并恢复 35 点剧情偏离度'),
        shopItem('vil-rapier-shadow', '藏于白银手杖内的秘银魔导细剑', 'equipment', 'rare', 320, '平时扮纨绔公子、拔出即剑气惊人，暗藏修为与决斗检定 +2', {
          equipSlot: 'weapon',
          rollBonus: 2,
          targetSkills: ['hidden-trump', 'duel-reversal'],
        }),
        shopItem('vil-monocle-flag', '「死亡Flag透视」炼金单片镜', 'equipment', 'epic', 480, '观察对话者头顶的恶意陷害与悲剧宿命线，原著先知与破局谋略检定 +3', {
          equipSlot: 'accessory',
          rollBonus: 3,
          targetSkills: ['flag-snip', 'opportunity-snatch'],
        }),
        shopItem('vil-cloak-duke', '黑天鹅绒公爵次子礼装披风', 'equipment', 'rare', 290, '颜值与反差贵族气场拉满，反派魅力与影帝伪装检定 +2', {
          equipSlot: 'armor',
          rollBonus: 2,
          targetSkills: ['gap-moe-charm'],
        }),
        shopItem('vil-book-lore', '《手写默背的原著设定集全卷》', 'skillbook', 'rare', 260, '唤醒穿越前二刷评论区的细节记忆，研读后 +1 技能点', {
          targetSkills: ['opportunity-snatch'],
        }),
        shopItem('vil-book-invest', '《大陆魔晶矿脉暴涨前夜抄底指南》', 'skillbook', 'rare', 260, '用先知搞钱买下整座王都商会，使用后 +1 技能点', {
          targetSkills: ['wealth-crush'],
        }),
        shopItem('vil-pack-auction', '地下拍卖会蒙尘压轴盲盒拍品', 'mystery_pack', 'epic', 350, '凭先知眼光捡漏盲盒，随机开出原著神级奇物卡、反转打脸能力卡或隐藏阵营盟约卡'),
        shopItem('vil-pardon-duke', '公爵本家空白外交豁免调令', 'consumable', 'epic', 520, '将因剧情风波被停学或外派暂离（MIA）的重要同伴立刻调回学院身边'),
      ],
    },
    skillTreePreset: [
      skillCat('flag-breaker', '死亡旗标拔除术', '✂️', [
        ['flag-snip', '恶意栽赃预判拆招', 'canon_foresight', '在绿茶伪君子或幕后黑手设局陷害前一天提前留好留影水晶铁证', 'Lv.3 识破陷害与洗清恶名检定获得优势', 'Lv.5 当众反向曝光构陷者令其替你承受原著身败名裂结局'],
        ['opportunity-snatch', '原著隐藏机缘截胡', 'canon_foresight', '抢先一步拿走迷宫古戒、治愈未来黑化大BOSS的童年暗伤', 'Lv.3 寻宝与触发奇遇收益翻倍', 'Lv.5 把原著终极灭世反派提前养成对你唯命是从的贴身死忠'],
        ['butterfly-storm', '世界修正力对抗', 'plot_scheming', '打破原著强行降智光环，将必死死局改写为全员救赎新剧本', 'Lv.3 每次成功改写剧情额外+20逆命气运', 'Lv.5 彻底挣脱恶役宿命成为新世界线真正的气运之子'],
      ]),
      skillCat('gap-charm', '恶役反差魅力学', '🌹', [
        ['gap-moe-charm', '嘴硬心软傲娇救赎', 'noble_charm', '表面冷哼「别弄脏本少爷领地」，背地全额资助平民孤儿院与落魄女主', 'Lv.3 同伴发现你暗中善举时好感与信赖暴涨双倍', 'Lv.5 全学院风评180度惊天逆转，昔日厌恶者尽数化作死忠拥趸'],
        ['tsundere-act', '恶役影帝体面退婚', 'acting_grace', '不哭不闹主动潇洒撕毁工具人婚书，反而让原本看不起你的未婚妻彻底慌了神', 'Lv.3 社交博弈与装腔控场检定+2', 'Lv.5 欲擒故纵令高傲皇女反过来追着求你别解除婚约'],
        ['villainess-ally', '同病相怜恶役同盟', 'noble_charm', '拯救书里同样注定凄惨下场的反派大小姐与魔族质子，抱团改命', 'Lv.3 拉拢迷雾角色入队成功率大幅提升', 'Lv.5 组建横扫原著主角团的「反派救赎者天团」'],
      ]),
      skillCat('secret-power', '藏拙苦修与钞能力', '💎', [
        ['hidden-trump', '深夜剑魔双修藏拙', 'secret_magic', '白天装病弱纨绔麻痹刺客，关键时刻一剑秒杀高阶魔兽震惊四座', 'Lv.3 隐藏实力突袭检定+3', 'Lv.5 真实战力凌驾学院导师之上，关键救场一鸣惊人'],
        ['duel-reversal', '学院竞技场优雅打脸', 'secret_magic', '在万众瞩目的魔导决斗中用教科书级微操击败不可一世的原著天骄', 'Lv.3 决斗与比试检定获得优势', 'Lv.5 零伤挑落对手武器并留下一句风靡王都的名台词'],
        ['wealth-crush', '先知商会钞能力碾压', 'plot_scheming', '提前囤积抗魔药材与飞空石矿，用绝对财力买通关节武装全队', 'Lv.3 商会奇珍阁购物享八折且每幕分红', 'Lv.5 富可敌国直接买下皇立学院董事会一票否决权'],
      ]),
      skillCat('estate-fief', '边陲领地种田退路', '🏰', [
        ['fief-develop', '流放领地提前基建', 'plot_scheming', '把原著流放苦寒之地提前改造成魔导工业与温泉度假天堂', 'Lv.3 每次阶段结算额外获得丰厚金克朗与技能感悟', 'Lv.5 哪怕真辞爵回领地也比王都皇宫更繁华惬意'],
        ['maid-intelligence', '贴身女仆暗影情报网', 'acting_grace', '培养忠心耿耿的暗影女仆团掌控王都贵族圈一切风吹草动', 'Lv.3 试探他人隐藏秘密检定+2', 'Lv.5 任何针对公爵府的阴谋在萌芽期即被女仆长连根剪除'],
        ['salon-tea', '温室花房私密茶会', 'noble_charm', '以异界新奇甜点与真诚倾听化解同伴黑化心魔', 'Lv.3 茶会互动清除全队负面压力并提升援护加值', 'Lv.5 解锁全员无黑化圆满羁绊线'],
      ]),
    ],
    cardsPreset: {
      identity: [
        cardDef('vil-id-reader', 'identity', '熟背全书百万字伏笔的满级考据党穿书者', 'epic', '连第47章花园第三块砖底下埋着什么古神器都记得一清二楚', {
          passiveTrait: '原著先知与破局谋略检定+2',
          bonusSkill: 'flag-snip',
          bonusCurrency: 200,
        }),
        cardDef('vil-id-aristocrat', 'identity', '颜值犯规却外冷内热的公爵次子', 'rare', '只要不作死摆臭脸，那张神颜配上一丝慵懒苦笑就能让半个学院心跳漏拍', {
          passiveTrait: '反派魅力与影帝伪装检定+2',
          bonusSkill: 'gap-moe-charm',
        }),
        cardDef('vil-id-grinder', 'identity', '偷偷卷成六边形战士的幕后大佬', 'rare', '别人谈恋爱时你在后山挥剑一万次，只为绝对掌握自己的性命', {
          passiveTrait: '暗藏修为与决斗打脸检定+2',
          bonusSkill: 'hidden-trump',
          bonusCurrency: 150,
        }),
      ],
      ability: [
        cardDef('vil-ab-spoiler', 'ability', '「抱歉，这一招我在原著第三章就看过了」', 'epic', '先知预判精准截击，本次检定总值 +4', {
          rollBonus: 4,
        }),
        cardDef('vil-ab-gap', 'ability', '不经意流露的温柔反差暴击', 'rare', '彻底击碎众人对恶少的偏见，本次社交或拉拢检定获得【优势】', {
          advantage: true,
        }),
        cardDef('vil-ab-gold', 'ability', '拍出四海商会黑金股东支票', 'common', '钞能力让刁难者秒变笑脸，使本次交涉或摆平风波 DC -3', {
          dcShift: -3,
        }),
      ],
      item: [
        cardDef('vil-it-notebook', 'item', '用中文加密写满《九十天拔旗日程表》的皮面手账', 'legendary', '外国人完全看不懂的神秘天书，详细列着接下来三大死亡Flag的精确触发时辰'),
        cardDef('vil-it-engagement', 'item', '烫金皇室第三皇女婚约解除协议书', 'rare', '原身死缠烂打不肯签的催命符，如今在你手里却是全身而退反赚一笔赔偿的王牌'),
        cardDef('vil-it-ring', 'item', '在旧校舍杂物摊十金克朗捡漏的古贤者魔戒', 'epic', '尚未唤醒器灵的蒙尘至宝，原著男主原本要在下周才会买走的外挂'),
      ],
    },
    directorOverrides: {
      revealStyle: 'gradual-iceberg',
      pacingSpeed: 3,
      difficultyTier: 'balanced',
      chaosLevel: 50,
      partyEcology: 'fog-recruitment',
      resurrectionLaw: 'story-armor',
      fogOfWar: { maskHiddenSecrets: true, maskExactAffinity: true },
      romanceAndParty: {
        romanceMode: 'shuraba-comedy',
        romanceWeight: 70,
        jealousyTension: 55,
        partyAutonomy: 85,
        campEventFreq: 1,
      },
      worldLore: {
        genre: '西幻学院穿书逆袭 · 恶役少爷拔旗改命、反差圈粉与欢快修罗场',
        powerTier: '皇立圣剑魔导学院（剑术与魔法交织，智谋先知碾压莽夫光环）',
        coreRules: '迷雾甄别攻略（fog-recruitment）+ 免死剧情护甲（story-armor）：在场角色既有死忠贴身女仆，也有对你印象极差却会因你潇洒退婚而真香倒追的未婚妻皇女、以及表面圣洁实则暗藏心机的原著剧情人物！用先知与反差魅力改写所有人的命运！',
        factionsText: '公爵次子改命小团体、原著主角光环阵营、皇室二皇子夺嫡阴谋派、潜伏学院制造魔灾的深渊教团。',
        worldCrisisLevel: 45,
        customNotes: '极具轻小说爽点与反差萌喜剧张力：退婚真香、暗中做好事掉马甲时的全场震惊、以及恶役联盟逆袭救世！',
      },
      boss: {
        enabled: true,
        name: '伪善幕后黑手·二皇子莱因哈特 & 学院祭深渊魔龙灾厄',
        title: '原著里一直拿原身当替罪羊背锅并企图献祭学院的真正元凶',
        archetype: 'mastermind',
        phases: 3,
        currentPhase: 1,
        powerScale: 1.2,
        doomClock: { label: '九十天公爵家断罪审判与学院祭魔灾倒计时', value: 1, max: 7, note: '若未能在第7格前攒够逆命气运并揪出二皇子真凶，原著处刑线将强行收束' },
        foreshadowing: 'high',
        allowWeaknessBreak: true,
        discoveredWeaknesses: [],
      },
    },
    blueprint: {
      corePremise: '你一觉醒来穿成了奇幻轻小说《圣剑黎明》里人人喊打的恶役纨绔——兰斯洛特公爵次子洛伦佐。更要命的是，此刻你正站在皇立学院大礼堂聚光灯下，高傲的未婚妻第三皇女正当众宣布与你退婚，而原著男主与伪善二皇子就站在台下等着看你暴怒出丑、踩进第一个致命死亡Flag！',
      centralConflict: '用体面潇洒的惊人反应打碎第一个退婚死旗，借原著先知截胡机缘、洗刷冤屈、拯救同样命运悲惨的反派女配，彻底掀翻二皇子拿公爵家背锅的毒计。',
      routeBranches: [
        routeDef('route-clear', '完美拔旗·幕后救世线', '表面继续扮演慵懒贵公子，暗地拔除全部魔灾隐患，掉马甲那一刻惊艳整个王国'),
        routeDef('route-tycoon', '商会霸主·领地逍遥线', '潇洒退婚拿赔偿金抄底大陆经济，把北境封地建成令王室眼红的魔导天堂'),
        routeDef('route-villainess', '恶役同盟·反派逆袭线', '联手原著悲情反派千金与忠犬女仆，在学院大比堂堂正正碾压原著主角团'),
        routeDef('route-shuraba', '退婚真香·修罗场全收线', '反差魅力拉满，让后悔莫及的前未婚妻皇女与恶役大小姐为你争风吃醋'),
      ],
      endings: [
        endingDef('true', '真结局', '改写终章：无一人破灭的璀璨新世界', '揭穿二皇子全部阴谋、平息学院祭魔灾并在掉马甲后赢得举国敬仰', '原著那本悲惨的破灭剧本在风中化作飞灰，公爵家的狮心旗帜高悬王都，所有人都在你亲手改写的新故事里迎来了圆满未来。', 20),
        endingDef('heroic', '王道结局', '无冕学院王：逆袭登顶的最强贵公子', '在皇家大比与魔灾保卫战中以压倒性实力拯救学院', '昔日骂你纨绔的贵族子弟如今争相模仿你的披风穿搭，王室亲自为你颁发最高守护勋章。', 25),
        endingDef('bittersweet', '代价结局', '优雅流放：北境温泉乡的隐世公爵', '成功保住全族与同伴性命，但为避开王都烂摊子主动假装认罚搬去富饶北境享福', '王都那些人还以为你在冰天雪地受苦，殊不知你正泡在魔导露天温泉里喝着冰葡萄汁听女仆念王都寄来的求归信。', 10),
        endingDef('twist', '颠覆结局', '买下王冠：架空皇室的四海财阀教父', '用先知商业帝国掌控全国魔晶命脉，连国王加冕都要看你的商会脸色', '谁还稀罕什么皇子皇女婚约？如今整个帝国的国库账本都攥在你这位二少爷手心里。', 15),
        endingDef('bond', '羁绊结局', '只属于反派的童话：蔷薇花廊下的真香誓约', '与生死相依的灵魂伴侣达成满好感，在学院舞会聚光灯下共跳开场第一支舞', '不论她是追悔倾心的皇女、并肩改命的红玫瑰千金还是永不背叛的银发女仆，这一次你选定的结局里只有彼此。', 25),
        endingDef('doom', '坏结局', '世界线收束：没能逃过的断罪修道院', '逆命气运跌空且未能洗脱二皇子嫁祸，被送往边境修道院禁足反省', '马车摇摇晃晃驶出王都城门，看来二周目得更早一点把二皇子的假账本掀出来了。', 5),
      ],
    },
  },
  startingPlayer: {
    name: '洛伦佐·兰斯洛特',
    role: '兰斯洛特公爵家次子 · 穿书觉醒者',
    school: '帝国皇立圣剑魔导学院二年级贵族班',
    path: '原著先知布局 / 暗影魔剑藏拙',
    realm: '表面魔力F级纨绔（实则已截胡古魔戒暗修中）',
    quote: '婚约解除协议？好极了，正好省得本少爷亲自起草——麻烦把违约赔偿金结一下，祝二位锁死。',
    note: '拥有一头耀眼黑发与紫罗兰眼眸的俊美恶役少爷，三分钟前刚穿进这具身体，手里正捏着新鲜出炉的退婚羊皮纸。',
    skills: ['原著剧情先知', '贵族优雅反差', '暗影细剑术'],
    abilities: [
      { id: 'ab-plot-recall', name: '二刷记忆检索', desc: '瞬间回想起当前场景人物在原著里的隐藏弱点、机缘或阴谋下一步' },
      { id: 'ab-noble-bow', name: '无可挑剔的贵族风度', desc: '以极致优雅从容的回应让等着看你发疯的挑衅者一拳打在棉花上' },
    ],
    items: ['藏剑白银绅士手杖', '未觉醒的古贤者魔戒', '加密中文拔旗手账'],
    initialSkillLevels: { 'flag-snip': 1, 'gap-moe-charm': 1 },
  },
  startingParty: [
    allyDef({
      id: 'ally-1',
      name: '薇尔莉特·夜歌',
      publicRole: '全学院唯一无论原身多混账都誓死护主的银发贴身女仆兼护卫',
      school: '兰斯洛特公爵府暗影卫',
      path: '双匕暗杀 · 全能女仆长',
      faction: 'ally',
      quote: '洛伦佐少爷若觉得礼堂里这些苍蝇吵闹，薇尔莉特今晚就去把他们的门牙和族谱一起拔掉。',
      note: '身穿黑白古典长裙女仆装的三无银发美少女，战力恐怖且护主狂魔，发现你今天突然变得温柔睿智后眼底闪烁着惊喜欢欣的光。',
      skills: ['暗影瞬步', '贵族茶点伺候', '潜入搜证'],
      items: ['裙摆暗藏秘银餐刀×6', '少爷专用怀表与手帕'],
      vitals: [
        vital('hp', '命格气血', 100, 100, '', true),
        vital('anti_doom', '逆命气运（抗破灭度）', 85, 100, ''),
        vital('butterfly_rate', '原著剧情偏离度', 75, 100, ''),
      ],
      affinity: 65,
      trust: 80,
      stage: '生死挚友',
      attitudeHint: '态度：100%死忠偏爱你的头号护卫，哪怕与全世界为敌也会站在你身前',
      assistBonus: 3,
      memories: ['原著里原身被流放时只有她孤身劫囚战死雪地——这一世你暗暗发誓绝不让她再流一滴血'],
      secrets: [
        {
          category: 'past',
          hint: '她耳后有一道极淡的半魔族契约封印纹，只对兰斯洛特血脉温顺。',
          truth: '幼年饥荒濒死时正是七岁的原身随手分了她半块白面包带回公爵府，她其实具备觉醒「暗影魔女」皇血的潜能，是你手中最强的隐藏底牌。',
        },
      ],
    }),
    allyDef({
      id: 'ally-2',
      name: '塞西莉亚·冯·玫瑰',
      publicRole: '同样被主角团排挤的原著头号恶役千金（红玫瑰侯爵独女）',
      school: '皇立学院贵族派首席才女',
      path: '烈焰高阶魔导 · 毒舌高傲千金',
      faction: 'neutral-recruitable',
      quote: '呵，兰斯洛特家的笨蛋今天居然没在礼堂掀桌子大吼大叫？那本小姐倒要高看你一眼了。',
      note: '拥有华丽金红色卷发的冰火美人，原著里因痴迷二皇子被利用完后惨遭抄家，此刻尚未陷深，是最佳的「恶役改命同盟」合伙人！',
      skills: ['红莲魔导炮', '宫廷社交手腕', '商会投资'],
      items: ['红宝石折扇法杖', '玫瑰商会优先认购权'],
      vitals: [
        vital('hp', '命格气血', 88, 95, '', true),
        vital('anti_doom', '逆命气运（抗破灭度）', 60, 100, ''),
        vital('butterfly_rate', '原著剧情偏离度', 70, 100, ''),
      ],
      affinity: 20,
      trust: 28,
      stage: '初识',
      attitudeHint: '态度：惊讶于你今日脱胎换骨的从容气度（点破二皇子虚伪即可拉入核心同盟！）',
      assistBonus: 2,
      memories: ['刚才在大礼堂二楼雅座原本准备看你笑话，却被你淡定微笑的侧脸晃了神'],
      secrets: [
        {
          category: 'motive',
          hint: '二皇子刚才借口向她家族借调边境魔晶矿抵押章时，她眼底闪过一丝不易察觉的犹豫。',
          truth: '她其实并非恋爱脑，只是为了替体弱的侯爵父亲稳住皇室靠山才勉强迎合二皇子；若你能用先知帮玫瑰家族识破骗矿陷阱，她将对你彻底倾心倒戈。',
        },
      ],
    }),
    allyDef({
      id: 'ally-3',
      name: '艾莉诺拉·奥古斯都',
      publicRole: '当众提出退婚的天才冰系剑姬 · 帝国第三皇女',
      school: '皇立学院学生会剑术首席',
      path: '冰凰圣剑术 · 骄傲直女皇女',
      faction: 'neutral-recruitable',
      quote: '洛伦佐，我已经受够你往日的纠缠与无能了，签了这张婚约解除书……等等，你、你为什么笑得这么开心就签字了？！',
      note: '厌恶原身往日死缠烂打而当众退婚的金发凛然皇女，本以为你会哭闹发疯，却在看到你爽快签字转身就走后陷入了前所未有的自我怀疑与真香倒追循环。',
      skills: ['冰凰圣剑斩', '皇室骑士团号令', '刚正不阿'],
      items: ['皇女佩剑「凛冬之誓」', '刚被你爽快签完字的退婚书'],
      vitals: [
        vital('hp', '命格气血', 98, 98, '', true),
        vital('anti_doom', '逆命气运（抗破灭度）', 78, 100, ''),
        vital('butterfly_rate', '原著剧情偏离度', 80, 100, ''),
      ],
      affinity: 5,
      trust: 22,
      stage: '初识',
      attitudeHint: '态度：原本厌烦戒备，此刻因你反常的潇洒风度而彻底怔住动摇（真香预警！）',
      assistBonus: 2,
      memories: ['你签退婚书时不仅没纠缠半句，甚至礼貌提醒她剑鞘宝石松了小心刮伤手'],
      secrets: [
        {
          category: 'romance',
          hint: '她其实根本没有喜欢上原著平民男主，退婚纯粹是被二皇兄挑唆误以为你派人欺负了平民特招生。',
          truth: '她骨子里极度欣赏光明磊落、风度翩翩的强者；一旦发现当年雪山救过幼年她的蒙面少年其实是公爵家剑术而非二皇子，她的愧疚与好感将如火山爆发。',
        },
      ],
    }),
  ],
  startingClues: [
    {
      id: 'clue-01',
      title: '原著第一死旗：礼堂退婚激将陷阱',
      detail: '按原著剧本，二皇子故意安排第三皇女在开学礼堂当众退婚，就等原身恼羞成怒拔剑误伤平民特招生，从而名正言顺剥夺你的学院席位并扣押公爵府三成矿产！',
      status: '先知破局点',
      foundAt: '皇立学院水晶大礼堂',
    },
  ],
  openingScene: {
    id: 'vil-act1-opening',
    act: '第一幕 · 礼堂拔旗',
    title: '聚光灯下的退婚书与全场屏息',
    state: '进行中',
    summary: '皇立学院水晶吊灯下鸦雀无声，数百名贵族学子与导师齐刷刷盯着礼堂中央——第三皇女艾莉诺拉剑尖微垂，将烫金退婚协议拍在你面前的讲台上，而台下二皇子正挂着虚伪温和的微笑，只等你像原著蠢货那样暴怒拔剑自寻死路！',
    goal: '用最惊艳优雅的穿书先知操作完美粉碎「退婚激将Flag」，不仅全身而退反薅一笔赔偿，还要当众把火烧回伪善二皇子身上！',
    context: [
      '【GM 场面】璀璨的魔导水晶灯照亮皇立圣剑学院开学大礼堂，空气里满是等着看笑话的窃窃私语。你揉了揉刚融合完记忆的眉心，看清了眼前的修罗开局——金色高马尾的第三皇女艾莉诺拉正冷着俏脸站在你三步外，一纸盖着皇室印章的《婚约解除协议》飘落在你手边；她身后站着一脸正义凛然的原著男主，而贵宾席上的二皇子莱因哈特正端着红酒杯微不可察地朝执法导师使眼色，只要你敢像原著恶少那样掀桌拔剑，十名执法骑士就会立刻冲上来将你当场锁拿！',
      '【艾莉诺拉皇女 · 握紧冰凰剑柄，按照准备好的台词冷声宣布，眼神却因你过于平静的姿态闪过一丝讶异】「洛伦佐·兰斯洛特！你纵容跟班欺压特招生、不思进取，配不上皇室婚约！今日我正式宣布解除婚约——你就算搬出公爵家哭闹纠缠也绝无可能！」',
      '【薇尔莉特 · 无声踏前一步站在你斜后方，银发下的冰冷紫眸扫过全场嘲笑者，声音轻柔却杀气四溢】「少爷，执法队在侧门埋伏好了，分明是有人设局羞辱公爵府。只要少爷吩咐，女仆现在就可以打断礼堂所有人的腿带您回家喝红茶。」',
      '【塞西莉亚·冯·玫瑰 · 在二楼贵宾露台啪地合上红宝石折扇，挑眉饶有兴致地俯视着你】「喂，兰斯洛特家的次子，二皇子殿下可是赌你三秒钟之内就会像疯狗一样冲上去决斗呢——你该不会真蠢到跳进这么低级的坑里吧？」',
    ].join('\n\n'),
    partyBeats: [
      {
        actorId: 'ally-1',
        name: '薇尔莉特·夜歌',
        mood: '护主凛然',
        action: '双手交叠于洁白女仆围裙前优雅侍立，实则六把秘银飞刀已扣在指缝随时听令掀场',
        line: '「无论少爷做什么决定，薇尔莉特永远是您的剑与盾。」',
        relationHint: '满腔死忠信赖，随时配合你的任何影帝演出',
      },
      {
        actorId: 'ally-2',
        name: '塞西莉亚·冯·玫瑰',
        mood: '玩味审视',
        action: '斜倚二楼雕花栏杆托腮旁观，折扇轻摇等待看你如何收场',
        line: '「要是你能让楼下那位假笑殿下吃次瘪，本小姐倒不介意请你喝杯下午茶。」',
        relationHint: '只要你漂亮破局打脸二皇子，恶役大小姐立刻对你刮目相看',
      },
      {
        actorId: 'ally-3',
        name: '艾莉诺拉·奥古斯都',
        mood: '紧绷狐疑',
        action: '原本做好格挡你暴怒出剑的防御架势，却被你云淡风轻的眼神看得心里莫名发虚',
        line: '「你……你那副松了一口气的表情是什么意思？！」',
        relationHint: '完全偏离预期的反应即将击碎她对你的全部固有偏见',
      },
    ],
    choices: [
      '教科书级绅士潇洒签字+反薅违约金：微笑着借金笔一秒签完退婚书祝皇女自由，顺手按帝国商法向挑头的二皇子索要十万金克朗单方悔婚名誉赔偿（反派魅力/影帝伪装检定）',
      '先知留影铁证当众反转：拍掌让薇尔莉特放出提前截获的留影水晶——曝光所谓「欺压特招生」实为二皇子侍从冒充公爵家徽栽赃，令皇女当场愧疚呆立（原著先知/破局谋略检定）',
      '向二楼恶役千金抛出同盟橄榄枝：签完退婚书后转身朝露台上的塞西莉亚优雅行礼邀约商谈魔晶矿合作，一句话点破二皇子骗矿隐患气歪幕后黑手（破局谋略/恶役同盟检定）',
      '深藏不露弹指震碎暗算魔弹：不动声色用古魔戒剑气弹飞二皇子暗桩射来激怒你的偷袭风刃，留下一句高深莫测的台词携女仆潇洒离场去旧校舍截胡神装（暗藏修为/原著先知检定）',
    ],
    choiceContexts: [
      '极致轻小说爽感开局！不仅一剪刀剪断头号死亡Flag、白赚大笔启动资金，更让艾莉诺拉皇女当场陷入「他怎么一点都不留恋我」的真香震动。',
      '智商碾压打脸流开局，当着全院师生的面把栽赃黑锅原封不动扣回二皇子脸上，逆命气运与全院风评暴涨！',
      '迅速开启「双恶役豪门强强联手」路线，截断二皇子财路并赢得红玫瑰千金塞西莉亚的高好感青睐。',
      '扮猪吃虎实力派路线，给全场高手留下深不可测的震撼悬念，并第一时间把原著核心外挂彻底焊在自己手上。',
    ],
    selectionMode: 'single',
  },
};

/* -------------------------------------------------------------------------- */
/* 20 套内置标准剧本总表与索引                                                   */
/* -------------------------------------------------------------------------- */

export const BUILT_IN_CAMPAIGNS = [
  PRESET_01_INFINITE_STATION,
  PRESET_02_EERIE_REVIVAL,
  PRESET_03_DOOMSDAY_TRAIN,
  PRESET_04_XIANXIA_FARMING,
  PRESET_05_COZY_RETIREMENT,
  PRESET_06_URBAN_ROMANCE,
  PRESET_07_CYBERPUNK_EDGE,
  PRESET_08_CTHULHU_1928,
  PRESET_09_MANOR_MYSTERY,
  PRESET_10_SWORD_SECT,
  PRESET_11_SPACE_OPERA,
  PRESET_12_FANTASY_DUNGEON,
  PRESET_13_WUXIA_INN,
  PRESET_14_CAMPUS_OCCULT,
  PRESET_15_PALACE_INTRIGUE,
  PRESET_16_STEAMPUNK_AIRSHIP,
  PRESET_17_MONSTER_TAMER,
  PRESET_18_ARK_ROYALE,
  PRESET_19_TANG_DETECTIVE,
  PRESET_20_VILLAIN_REWRITE,
];

export const BUILT_IN_CAMPAIGN_MAP = Object.fromEntries(
  BUILT_IN_CAMPAIGNS.map((preset) => [preset.id, preset]),
);

export function getPresetById(presetId) {
  if (typeof presetId !== 'string') return null;
  return BUILT_IN_CAMPAIGN_MAP[presetId.trim()] || null;
}

/**
 * 返回供前端「📚 剧本库画廊」渲染的 20 套轻量摘要卡片列表
 */
export function listPresetSummaries() {
  return BUILT_IN_CAMPAIGNS.map((preset) => {
    const fw = preset.worldFramework || {};
    const econ = fw.economyPreset || {};
    const dir = fw.directorOverrides || {};
    const bp = fw.blueprint || {};
    const skillCats = Array.isArray(fw.skillTreePreset) ? fw.skillTreePreset : [];
    const totalSkills = skillCats.reduce(
      (sum, cat) => sum + (Array.isArray(cat.skills) ? cat.skills.length : 0),
      0,
    );
    return {
      id: preset.id,
      index: preset.index,
      genreTag: preset.genreTag,
      genreCategory: preset.genreCategory,
      icon: preset.icon,
      accentColor: preset.accentColor,
      badge: preset.badge,
      title: preset.title,
      subtitle: preset.subtitle,
      episode: preset.episode,
      edition: preset.edition,
      tagline: preset.tagline,
      difficultyTier: dir.difficultyTier || 'balanced',
      revealStyle: dir.revealStyle || 'gradual-iceberg',
      pacingSpeed: dir.pacingSpeed ?? 3,
      partyEcology: dir.partyEcology || 'pure-coop',
      resurrectionLaw: dir.resurrectionLaw || 'mystic-revival',
      romanceMode: (dir.romanceAndParty && dir.romanceAndParty.romanceMode) || 'free-organic',
      currencyName: econ.currencyName || '金币',
      currencySymbol: econ.currencySymbol || 'G',
      startingBalance: econ.startingBalance ?? 200,
      tokenName: econ.tokenName || '命运徽章',
      shopName: econ.shopName || '世界商城',
      shopItemCount: Array.isArray(econ.shopItems) ? econ.shopItems.length : 0,
      attributesPreview: (fw.attributesSchema || []).map((a) => a.label),
      vitalsPreview: (fw.vitalsSchema || []).map((v) => v.label),
      skillCategoriesPreview: skillCats.map((c) => c.label),
      skillCount: totalSkills,
      endingCount: Array.isArray(bp.endings) ? bp.endings.length : 6,
      protagonistDefault: preset.startingPlayer
        ? {
            name: preset.startingPlayer.name,
            role: preset.startingPlayer.role,
            path: preset.startingPlayer.path,
          }
        : null,
      partyCount: Array.isArray(preset.startingParty) ? preset.startingParty.length : 0,
      partyPreview: (preset.startingParty || []).map((m) => ({
        id: m.id,
        name: m.name,
        publicRole: m.publicRole || m.role,
        faction: m.faction || 'ally',
      })),
      bossName: (dir.boss && dir.boss.name) || '未知终局主宰',
      doomClockLabel: (dir.boss && dir.boss.doomClock && dir.boss.doomClock.label) || '终局倒计时',
    };
  });
}

/* -------------------------------------------------------------------------- */
/* 动态世界观校验与归一化（兼容预设格式与 AI `forge_world` 自由生成格式）         */
/* -------------------------------------------------------------------------- */

const VALID_SHOP_CATEGORIES = new Set(['consumable', 'equipment', 'skillbook', 'mystery_pack']);
const VALID_RARITIES = new Set(['common', 'rare', 'epic', 'legendary', 'cursed']);
const VALID_REVEAL_STYLES = new Set([
  'gradual-iceberg',
  'infinite-flow',
  'open-sandbox',
  'detail-microscope',
  'mystery-box',
]);
const VALID_DIFFICULTIES = new Set(['relaxed', 'balanced', 'hardcore', 'brutal']);
const VALID_PARTY_ECOLOGIES = new Set(['pure-coop', 'fog-recruitment', 'faction-pvp']);
const VALID_RESURRECTION_LAWS = new Set([
  'realistic-no-resurrection',
  'mystic-revival',
  'hub-exchange-revive',
  'story-armor',
]);
const VALID_ROMANCE_MODES = new Set([
  'free-organic',
  'single-lock',
  'shuraba-comedy',
  'platonic-only',
]);
const VALID_FACTIONS = new Set([
  'ally',
  'neutral-recruitable',
  'unrecruitable-rival',
  'undercover-traitor',
  'hostile',
]);
const VALID_SECRET_CATEGORIES = new Set(['identity', 'motive', 'romance', 'allegiance', 'past']);

const DEFAULT_ATTRIBUTES_FALLBACK = [
  attr('might', '体魄行动力', 12, '正面对抗、耐力与肢体执行能力'),
  attr('agility', '敏锐反应', 12, '闪避、机动与突发危机应对速度'),
  attr('insight', '洞察学识', 12, '调查推理、技术破译与规则理解'),
  attr('presence', '交涉魅力', 12, '说服拉拢、气场威慑与情绪共鸣'),
];

const DEFAULT_VITALS_FALLBACK = [
  vital('hp', '生命状态', 100, 100, '核心生存状态，归零将陷入重伤或退场危机', true),
  vital('energy', '行动源能', 80, 80, '施展专长能力与高强度行动的资源储备'),
];

const ENDING_META_DEFAULTS = {
  true: { badge: '真结局', title: '破局圆满 · 真相彼岸', hint: '需解开世界核心隐藏真相并击破终局危机弱点' },
  heroic: { badge: '王道结局', title: '正面凯旋 · 荣耀新篇', hint: '堂堂正正击败终局强敌并达成主线目标' },
  bittersweet: { badge: '代价结局', title: '残阳余烬 · 沉重胜利', hint: '虽平息浩劫但付出了难以挽回的牺牲代价' },
  twist: { badge: '颠覆结局', title: '改写棋局 · 另立新天', hint: '打破既有阵营规则或执掌幕后权柄重塑秩序' },
  bond: { badge: '羁绊结局', title: '生死同行 · 唯一归处', hint: '与核心同伴好感信赖达至巅峰并携手走到最后' },
  doom: { badge: '坏结局', title: '终局失守 · 黯然落幕', hint: '终局倒计时耗尽或全队覆没未能扭转宿命' },
};

function normalizeAttributesSchema(rawList, fallbackList) {
  const source = Array.isArray(rawList) && rawList.length > 0 ? rawList : fallbackList || DEFAULT_ATTRIBUTES_FALLBACK;
  const seen = new Set();
  const out = [];
  for (let i = 0; i < source.length && out.length < 8; i += 1) {
    const item = source[i];
    if (!item) continue;
    if (typeof item === 'string') {
      const label = cleanStr(item, 24);
      const key = safeSlug(`attr-${i + 1}`, `attr_${i + 1}`).replace(/-/g, '_');
      if (!label || seen.has(key)) continue;
      seen.add(key);
      out.push(attr(key, label, 12, `${label}综合能力检定属性`));
      continue;
    }
    if (typeof item === 'object') {
      const label = cleanStr(item.label || item.name || item.key, 24);
      if (!label) continue;
      const rawKey = cleanStr(item.key || item.id, 32, `attr_${i + 1}`);
      const key = rawKey.replace(/[^a-zA-Z0-9_]/g, '_') || `attr_${i + 1}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const defaultVal = Math.trunc(clampNum(item.defaultVal ?? item.value, 1, 30, 12));
      const desc = cleanStr(item.desc || item.description, 160, `${label}检定与对抗属性`);
      out.push({
        key,
        label,
        defaultVal,
        min: Math.trunc(clampNum(item.min, 0, 10, 1)),
        max: Math.trunc(clampNum(item.max, 10, 100, 20)),
        desc,
      });
    }
  }
  return out.length > 0 ? out : deepClone(DEFAULT_ATTRIBUTES_FALLBACK);
}

function normalizeVitalsSchema(rawList, fallbackList) {
  const source = Array.isArray(rawList) && rawList.length > 0 ? rawList : fallbackList || DEFAULT_VITALS_FALLBACK;
  const out = [];
  const seen = new Set();
  for (let i = 0; i < source.length && out.length < 5; i += 1) {
    const item = source[i];
    if (!item) continue;
    if (typeof item === 'string') {
      const label = cleanStr(item, 24);
      if (!label) continue;
      const key = `vital_${i + 1}`;
      out.push(vital(key, label, 100, 100, `${label}状态资源条`, out.length === 0));
      continue;
    }
    if (typeof item === 'object') {
      const label = cleanStr(item.label || item.name || item.key, 24);
      if (!label) continue;
      const key = cleanStr(item.key || item.id, 32, `vital_${i + 1}`).replace(/[^a-zA-Z0-9_]/g, '_');
      if (seen.has(key)) continue;
      seen.add(key);
      const max = Math.trunc(clampNum(item.max ?? item.maxVal, 1, 9999, 100));
      const value = Math.trunc(clampNum(item.value ?? item.defaultVal ?? max, 0, max, max));
      const desc = cleanStr(item.desc || item.description, 160, `${label}动态资源槽`);
      out.push({
        key,
        label,
        value,
        max,
        ...(item.hp === true ? { hp: true } : {}),
        desc,
      });
    }
  }
  if (out.length === 0) return deepClone(DEFAULT_VITALS_FALLBACK);
  if (!out.some((v) => v.hp === true)) {
    out[0].hp = true;
  }
  return out;
}

function normalizeShopCatalog(rawItems, worldId = 'custom') {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    return [
      shopItem(`${worldId}-heal-1`, '应急恢复补给剂', 'consumable', 'common', 50, '立即恢复 35 点主生存资源条'),
      shopItem(`${worldId}-energy-1`, '高能精神凝露', 'consumable', 'common', 55, '立即恢复 30 点副资源条'),
      shopItem(`${worldId}-gear-1`, '精工战术主武器', 'equipment', 'rare', 160, '装备后核心行动检定 +2', {
        equipSlot: 'weapon',
        rollBonus: 2,
      }),
      shopItem(`${worldId}-armor-1`, '特制防护外装', 'equipment', 'rare', 150, '装备后守御与潜行检定 +2', {
        equipSlot: 'armor',
        rollBonus: 2,
      }),
      shopItem(`${worldId}-book-1`, '《世界实战进阶手札》', 'skillbook', 'rare', 140, '研读后立即获得 +1 技能点'),
      shopItem(`${worldId}-pack-1`, '未知奇遇盲盒匣', 'mystery_pack', 'epic', 180, '开启随机抽取世界专属奇物卡或战术能力卡'),
    ];
  }
  const seen = new Set();
  const out = [];
  for (let i = 0; i < rawItems.length && out.length < 24; i += 1) {
    const raw = rawItems[i];
    if (!raw || typeof raw !== 'object') continue;
    const name = cleanStr(raw.name || raw.title, 40);
    if (!name) continue;
    const tplId = safeSlug(raw.tplId || raw.id || `${worldId}-item-${i + 1}`, `${worldId}-item-${i + 1}`);
    if (seen.has(tplId)) continue;
    seen.add(tplId);
    const category = VALID_SHOP_CATEGORIES.has(raw.category) ? raw.category : 'consumable';
    const rarity = VALID_RARITIES.has(raw.rarity) ? raw.rarity : 'common';
    const price = Math.trunc(clampNum(raw.price ?? raw.cost, 1, 999999, 80));
    const effectText = cleanStr(raw.effectText || raw.desc || raw.effect, 200, `${name}专属效果`);
    out.push(
      shopItem(tplId, name, category, rarity, price, effectText, {
        stock: Number.isFinite(Number(raw.stock)) ? Math.max(1, Math.trunc(Number(raw.stock))) : undefined,
        equipSlot: raw.equipSlot,
        rollBonus: Math.trunc(clampNum(raw.rollBonus, -5, 10, 0)),
        targetSkills: Array.isArray(raw.targetSkills) ? raw.targetSkills.map((s) => cleanStr(String(s), 40)).filter(Boolean) : [],
        desc: cleanStr(raw.desc || effectText, 200, effectText),
        consumable: raw.consumable,
      }),
    );
  }
  return out;
}

function normalizeSkillTreePreset(rawTree, attributesSchema, worldId = 'custom') {
  const defaultAttrKey = (attributesSchema && attributesSchema[0] && attributesSchema[0].key) || 'might';
  let rawCats = [];
  if (Array.isArray(rawTree)) {
    const looksCategorized = rawTree.some((item) => item && typeof item === 'object' && Array.isArray(item.skills));
    if (looksCategorized) {
      rawCats = rawTree;
    } else {
      // 平铺技能数组自动按 category 聚合为分类树
      const grouped = new Map();
      for (let i = 0; i < rawTree.length; i += 1) {
        const sk = rawTree[i];
        if (!sk || typeof sk !== 'object') continue;
        const catId = safeSlug(sk.category || 'core', 'core');
        const catLabel = cleanStr(sk.categoryLabel || sk.category || '核心专长', 24, '核心专长');
        if (!grouped.has(catId)) {
          grouped.set(catId, { id: catId, label: catLabel, icon: '✦', skills: [] });
        }
        grouped.get(catId).skills.push(sk);
      }
      rawCats = Array.from(grouped.values());
    }
  } else if (rawTree && typeof rawTree === 'object' && Array.isArray(rawTree.categories)) {
    rawCats = rawTree.categories;
  }

  const categories = [];
  const seenSkills = new Set();
  for (let c = 0; c < rawCats.length && categories.length < 8; c += 1) {
    const cat = rawCats[c];
    if (!cat || typeof cat !== 'object') continue;
    const catId = safeSlug(cat.id || cat.key || `cat-${c + 1}`, `cat-${c + 1}`);
    const catLabel = cleanStr(cat.label || cat.name || catId, 28, `专长分支 ${c + 1}`);
    const icon = cleanStr(cat.icon, 8, '✦');
    const rawSkills = Array.isArray(cat.skills) ? cat.skills : [];
    const skills = [];
    for (let s = 0; s < rawSkills.length && skills.length < 6; s += 1) {
      const sk = rawSkills[s];
      if (!sk) continue;
      if (typeof sk === 'string') {
        const name = cleanStr(sk, 28);
        const id = safeSlug(`${catId}-sk-${s + 1}`, `${worldId}-sk-${c}-${s}`);
        if (!name || seenSkills.has(id)) continue;
        seenSkills.add(id);
        skills.push({
          id,
          name,
          category: catId,
          categoryLabel: catLabel,
          attrKey: defaultAttrKey,
          level: 0,
          maxLevel: 5,
          desc: `${name}专项行动检定加成`,
          milestone3: `Lv.3 ${name}相关检定获得进阶优势`,
          milestone5: `Lv.5 解锁${name}大师级破局特权`,
        });
        continue;
      }
      if (typeof sk === 'object') {
        const name = cleanStr(sk.name || sk.label, 28);
        if (!name) continue;
        const id = safeSlug(sk.id || sk.key || `${catId}-sk-${s + 1}`, `${worldId}-sk-${c}-${s}`);
        if (seenSkills.has(id)) continue;
        seenSkills.add(id);
        const maxLevel = Math.trunc(clampNum(sk.maxLevel, 1, 10, 5));
        const level = Math.trunc(clampNum(sk.level, 0, maxLevel, 0));
        skills.push({
          id,
          name,
          category: catId,
          categoryLabel: catLabel,
          attrKey: cleanStr(sk.attrKey || sk.attribute, 32, defaultAttrKey),
          level,
          maxLevel,
          desc: cleanStr(sk.desc || sk.description, 160, `${name}专项行动检定加成`),
          milestone3: cleanStr(sk.milestone3 || sk.perk3, 120, `Lv.3 ${name}关键检定强化`),
          milestone5: cleanStr(sk.milestone5 || sk.perk5, 120, `Lv.5 ${name}终极奥义解锁`),
        });
      }
    }
    if (skills.length > 0) {
      categories.push({ id: catId, label: catLabel, icon, skills });
    }
  }

  if (categories.length === 0) {
    categories.push(
      skillCat('core-action', '核心战术与对抗', '⚔️', [
        [`${worldId}-strike`, '正面破局交锋', defaultAttrKey, '直面强敌与危机的核心对抗技术', 'Lv.3 正面对抗检定获得优势', 'Lv.5 爆发必杀一击瓦解强敌防线'],
        [`${worldId}-evade`, '极限机动闪避', defaultAttrKey, '高速规避致命陷阱与突袭', 'Lv.3 闪避成功后可顺势反制', 'Lv.5 绝境穿梭毫发无损'],
        [`${worldId}-endure`, '逆境心神壁垒', defaultAttrKey, '承受高压冲击与异常侵蚀的定力', 'Lv.3 负面损耗减半', 'Lv.5 濒危之际触发锁血顿悟'],
      ]),
      skillCat('core-mind', '调查破译与交涉', '🔍', [
        [`${worldId}-investigate`, '蛛丝马迹勘查', defaultAttrKey, '发掘隐藏线索、弱点与机关规律', 'Lv.3 搜证必出额外关键细节', 'Lv.5 一眼洞穿幕后真相核心'],
        [`${worldId}-parley`, '纵横拉拢话术', defaultAttrKey, '说服摇摆势力、黑市议价与安抚同伴', 'Lv.3 社交与交易享额外优待', 'Lv.5 化敌为友扭转阵营格局'],
        [`${worldId}-craft`, '奇物调校应用', defaultAttrKey, '改造世界特殊器物与战场环境', 'Lv.3 道具效果提升40%', 'Lv.5 现场锻造逆转战局的奇物'],
      ]),
    );
  }

  const flatSkills = [];
  for (const cat of categories) {
    for (const sk of cat.skills) {
      flatSkills.push({ ...sk });
    }
  }
  return { categories, flatSkills };
}

function normalizeCardsPreset(rawCards, worldId = 'custom') {
  const buckets = { identity: [], ability: [], item: [] };
  if (Array.isArray(rawCards)) {
    for (let i = 0; i < rawCards.length; i += 1) {
      const c = rawCards[i];
      if (!c || typeof c !== 'object') continue;
      const deckKey = ['identity', 'ability', 'item'].includes(c.deck || c.type || c.category)
        ? c.deck || c.type || c.category
        : 'item';
      buckets[deckKey].push(c);
    }
  } else if (rawCards && typeof rawCards === 'object') {
    if (Array.isArray(rawCards.identity)) buckets.identity = rawCards.identity;
    if (Array.isArray(rawCards.ability)) buckets.ability = rawCards.ability;
    if (Array.isArray(rawCards.item)) buckets.item = rawCards.item;
  }

  const normalizeDeck = (list, deckName, fallbackCards) => {
    const out = [];
    for (let i = 0; i < list.length && out.length < 16; i += 1) {
      const c = list[i];
      if (!c || typeof c !== 'object') continue;
      const name = cleanStr(c.name || c.title, 36);
      if (!name) continue;
      const id = safeSlug(c.id || `${worldId}-${deckName}-${i + 1}`, `${worldId}-${deckName}-${i + 1}`);
      const rarity = VALID_RARITIES.has(c.rarity) ? c.rarity : 'rare';
      const effectText = cleanStr(c.effectText || c.desc || c.effect, 180, `${name}专属卡牌效果`);
      out.push(
        cardDef(id, deckName, name, rarity, effectText, {
          desc: cleanStr(c.desc || effectText, 180, effectText),
          rollBonus: Math.trunc(clampNum(c.rollBonus, -5, 10, deckName === 'ability' ? 2 : 0)),
          advantage: Boolean(c.advantage),
          dcShift: Math.trunc(clampNum(c.dcShift, -10, 10, 0)),
          passiveTrait: cleanStr(c.passiveTrait, 100),
          bonusSkill: cleanStr(c.bonusSkill, 40),
          bonusCurrency: Math.trunc(clampNum(c.bonusCurrency, 0, 10000, 0)),
        }),
      );
    }
    return out.length > 0 ? out : fallbackCards;
  };

  return {
    identity: normalizeDeck(buckets.identity, 'identity', [
      cardDef(`${worldId}-id-1`, 'identity', '天命破局先行者', 'rare', '初入世界便洞悉一线先机，核心检定沉着稳定', {
        passiveTrait: '关键危机豁免检定+2',
        bonusCurrency: 50,
      }),
    ]),
    ability: normalizeDeck(buckets.ability, 'ability', [
      cardDef(`${worldId}-ab-1`, 'ability', '灵光一闪破绽直击', 'rare', '抓住转瞬即逝的战机，本次检定获得【优势】', {
        advantage: true,
      }),
      cardDef(`${worldId}-ab-2`, 'ability', '孤注一掷潜能爆发', 'epic', '倾注全部信念改写定数，本次检定总值 +4', {
        rollBonus: 4,
      }),
    ]),
    item: normalizeDeck(buckets.item, 'item', [
      cardDef(`${worldId}-it-1`, 'item', '刻满古纹的命运信物', 'rare', '似乎与本世界终局秘密息息相关的关键遗物'),
    ]),
  };
}

function normalizeBlueprint(rawBp, worldTitle = '未知世界') {
  const bp = rawBp && typeof rawBp === 'object' ? rawBp : {};
  const corePremise = cleanStr(
    bp.corePremise || bp.premise,
    1200,
    `在《${worldTitle}》的风云变局之中，主角与同伴们卷入了一场足以改写命运走向的核心漩涡。`,
  );
  const centralConflict = cleanStr(
    bp.centralConflict || bp.conflict,
    800,
    '在步步紧逼的终局危机降临前查明真相、凝聚同伴，并在多条截然不同的破局道路间做出抉择。',
  );

  const rawRoutes = Array.isArray(bp.routeBranches) ? bp.routeBranches : [];
  const routeBranches = [];
  for (let i = 0; i < rawRoutes.length && routeBranches.length < 6; i += 1) {
    const r = rawRoutes[i];
    if (!r) continue;
    if (typeof r === 'string') {
      routeBranches.push(routeDef(`route-${i + 1}`, cleanStr(r, 40), cleanStr(r, 160)));
    } else if (typeof r === 'object') {
      const name = cleanStr(r.name || r.title || r.label, 40);
      if (!name) continue;
      const summary = cleanStr(r.summary || r.desc, 200, name);
      routeBranches.push({
        id: safeSlug(r.id || `route-${i + 1}`, `route-${i + 1}`),
        name,
        label: name,
        summary,
        desc: summary,
        progress: Math.trunc(clampNum(r.progress, 0, 100, 0)),
      });
    }
  }
  if (routeBranches.length === 0) {
    routeBranches.push(
      routeDef('route-front', '正面攻坚·王道破局线', '以堂堂正正的实力与行动击溃阻碍，直面终局核心挑战'),
      routeDef('route-secret', '暗流寻踪·真相挖掘线', '抽丝剥茧搜集隐秘线索，揭开掩藏在表象之下的深层阴谋'),
      routeDef('route-faction', '纵横借势·阵营博弈线', '巧妙撬动各方势力平衡，化阻力为助力改写棋盘规则'),
      routeDef('route-bond', '人心微光·生死羁绊线', '守护同伴心结与信赖，以羁绊共鸣开启独一无二的同行结局'),
    );
  }
  for (const rb of routeBranches) {
    if (!rb.label) rb.label = rb.name;
    if (!rb.desc) rb.desc = rb.summary;
  }

  const rawEndings = Array.isArray(bp.endings) ? bp.endings : [];
  const byType = new Map();
  for (const e of rawEndings) {
    if (!e || typeof e !== 'object') continue;
    const key = cleanStr(e.key || e.type || e.id, 24).toLowerCase();
    if (ENDING_TYPES.includes(key) && !byType.has(key)) {
      byType.set(key, e);
    }
  }

  const endings = ENDING_TYPES.map((typeKey) => {
    const rawEnd = byType.get(typeKey) || {};
    const meta = ENDING_META_DEFAULTS[typeKey];
    const badge = cleanStr(rawEnd.badge || rawEnd.label, 20, meta.badge);
    return {
      key: typeKey,
      id: typeKey,
      type: typeKey,
      label: badge,
      badge,
      title: cleanStr(rawEnd.title, 60, meta.title),
      hint: cleanStr(rawEnd.hint, 200, meta.hint),
      epilogue: cleanStr(rawEnd.epilogue || rawEnd.summary || rawEnd.text, 400, meta.hint),
      convergence: Math.trunc(clampNum(rawEnd.convergence, 0, 100, typeKey === 'heroic' ? 20 : 15)),
      unlocked: Boolean(rawEnd.unlocked),
    };
  });

  const unlockedEndings = Array.isArray(bp.unlockedEndings)
    ? bp.unlockedEndings.map((x) => cleanStr(String(x), 40)).filter(Boolean)
    : [];

  return {
    runCount: Math.max(1, Math.trunc(Number(bp.runCount) || 1)),
    corePremise,
    centralConflict,
    routeBranches,
    endings,
    unlockedEndings,
    unlockedEndingRecords: Array.isArray(bp.unlockedEndingRecords) ? deepClone(bp.unlockedEndingRecords) : [],
  };
}

function normalizeDirectorOverrides(rawDir, genreTag = '自定义世界观', worldTitle = '自定义世界') {
  const dir = rawDir && typeof rawDir === 'object' ? rawDir : {};
  const revealStyle = VALID_REVEAL_STYLES.has(dir.revealStyle) ? dir.revealStyle : 'gradual-iceberg';
  const pacingSpeed = Math.trunc(clampNum(dir.pacingSpeed, 1, 5, 3));
  const difficultyTier = VALID_DIFFICULTIES.has(dir.difficultyTier) ? dir.difficultyTier : 'balanced';
  const chaosLevel = Math.trunc(clampNum(dir.chaosLevel, 0, 100, 45));
  const partyEcology = VALID_PARTY_ECOLOGIES.has(dir.partyEcology) ? dir.partyEcology : 'pure-coop';
  const resurrectionLaw = VALID_RESURRECTION_LAWS.has(dir.resurrectionLaw)
    ? dir.resurrectionLaw
    : 'mystic-revival';

  const rawFog = dir.fogOfWar && typeof dir.fogOfWar === 'object' ? dir.fogOfWar : {};
  const fogOfWar = {
    maskHiddenSecrets: rawFog.maskHiddenSecrets !== false,
    maskExactAffinity: rawFog.maskExactAffinity !== false,
  };

  const rawRom = dir.romanceAndParty && typeof dir.romanceAndParty === 'object' ? dir.romanceAndParty : {};
  const romanceAndParty = {
    romanceMode: VALID_ROMANCE_MODES.has(rawRom.romanceMode) ? rawRom.romanceMode : 'free-organic',
    romanceWeight: Math.trunc(clampNum(rawRom.romanceWeight, 0, 100, 55)),
    jealousyTension: Math.trunc(clampNum(rawRom.jealousyTension, 0, 100, 35)),
    partyAutonomy: Math.trunc(clampNum(rawRom.partyAutonomy, 0, 100, 75)),
    campEventFreq: Math.trunc(clampNum(rawRom.campEventFreq, 1, 10, 2)),
  };

  const rawLore = dir.worldLore && typeof dir.worldLore === 'object' ? dir.worldLore : {};
  const worldLore = {
    genre: cleanStr(rawLore.genre, 120, genreTag),
    powerTier: cleanStr(rawLore.powerTier, 160, '动态自适应世界力量层级'),
    coreRules: cleanStr(rawLore.coreRules, 500, '遵循本世界独特物理/超凡法则与生死规约推进剧情检定。'),
    factionsText: cleanStr(rawLore.factionsText, 400, `${worldTitle}各方活跃阵营与潜伏势力。`),
    worldCrisisLevel: Math.trunc(clampNum(rawLore.worldCrisisLevel, 0, 100, 50)),
    customNotes: cleanStr(rawLore.customNotes, 500, ''),
  };

  const rawBoss = dir.boss && typeof dir.boss === 'object' ? dir.boss : {};
  const rawClock = rawBoss.doomClock && typeof rawBoss.doomClock === 'object' ? rawBoss.doomClock : {};
  const maxClock = Math.trunc(clampNum(rawClock.max, 2, 20, 7));
  const boss = {
    enabled: rawBoss.enabled !== false,
    name: cleanStr(rawBoss.name, 60, '未知幕后主宰'),
    title: cleanStr(rawBoss.title, 100, `笼罩《${worldTitle}》的终局阴影`),
    archetype: cleanStr(rawBoss.archetype, 32, 'mastermind'),
    phases: Math.trunc(clampNum(rawBoss.phases, 1, 4, 2)),
    currentPhase: Math.trunc(clampNum(rawBoss.currentPhase, 1, 4, 1)),
    powerScale: Number(clampNum(rawBoss.powerScale, 0.5, 3.0, 1.15).toFixed(2)),
    doomClock: {
      label: cleanStr(rawClock.label, 60, '终局危机降临倒计时'),
      value: Math.trunc(clampNum(rawClock.value, 0, maxClock, 1)),
      max: maxClock,
      note: cleanStr(rawClock.note, 200, '随关键回合推进与失误累积逼近终局高潮'),
    },
    foreshadowing: ['low', 'medium', 'high'].includes(rawBoss.foreshadowing) ? rawBoss.foreshadowing : 'medium',
    allowWeaknessBreak: rawBoss.allowWeaknessBreak !== false,
    discoveredWeaknesses: Array.isArray(rawBoss.discoveredWeaknesses)
      ? rawBoss.discoveredWeaknesses.map((w) => cleanStr(String(w), 80)).filter(Boolean)
      : [],
  };

  return {
    revealStyle,
    pacingSpeed,
    difficultyTier,
    chaosLevel,
    partyEcology,
    resurrectionLaw,
    fogOfWar,
    romanceAndParty,
    worldLore,
    boss,
  };
}

/**
 * 校验并归一化任意预设或 AI 生成的 `worldFramework`
 */
export function normalizeWorldFramework(rawFramework, fallback = null) {
  const raw = rawFramework && typeof rawFramework === 'object' ? rawFramework : {};
  const fb = fallback && typeof fallback === 'object' ? fallback : {};

  const worldId = safeSlug(raw.worldId || raw.id || fb.worldId || 'custom-world', 'custom-world');
  const worldTitle = cleanStr(raw.worldTitle || raw.title || fb.worldTitle, 80, '自定义跑团世界');
  const genreTag = cleanStr(raw.genreTag || raw.genre || fb.genreTag, 32, '自定义世界观');

  const attributesSchema = normalizeAttributesSchema(
    raw.attributesSchema || raw.attributes,
    fb.attributesSchema,
  );
  const vitalsSchema = normalizeVitalsSchema(raw.vitalsSchema || raw.vitals, fb.vitalsSchema);

  const rawEcon = raw.economyPreset && typeof raw.economyPreset === 'object' ? raw.economyPreset : {};
  const fbEcon = fb.economyPreset && typeof fb.economyPreset === 'object' ? fb.economyPreset : {};
  const currencyName = cleanStr(
    rawEcon.currencyName || raw.currencyName || fbEcon.currencyName,
    24,
    '金币',
  );
  const currencySymbol = cleanStr(
    rawEcon.currencySymbol || raw.currencySymbol || fbEcon.currencySymbol,
    10,
    'G',
  );
  const startingBalance = Math.trunc(
    clampNum(rawEcon.startingBalance ?? raw.startingBalance ?? fbEcon.startingBalance, 0, 9999999, 250),
  );
  const tokenName = cleanStr(
    rawEcon.tokenName || raw.tokenName || fbEcon.tokenName,
    28,
    '命运徽章',
  );
  const startingTokens = Math.trunc(
    clampNum(rawEcon.startingTokens ?? raw.startingTokens ?? fbEcon.startingTokens, 0, 99, 2),
  );
  const shopName = cleanStr(
    rawEcon.shopName || raw.shopName || fbEcon.shopName,
    60,
    `${worldTitle} · 专属行商货架`,
  );
  const shopItems = normalizeShopCatalog(
    raw.shopCatalog || rawEcon.shopItems || raw.shopItems || fbEcon.shopItems,
    worldId,
  );

  const { categories: skillTreePreset, flatSkills: skillTree } = normalizeSkillTreePreset(
    raw.skillTreePreset || raw.skillTree || fb.skillTreePreset,
    attributesSchema,
    worldId,
  );

  const cardsPreset = normalizeCardsPreset(
    raw.cardsPreset || raw.customCards || fb.cardsPreset,
    worldId,
  );

  const directorOverrides = normalizeDirectorOverrides(
    raw.directorOverrides || raw.directorConfig || fb.directorOverrides,
    genreTag,
    worldTitle,
  );

  const blueprint = normalizeBlueprint(raw.blueprint || fb.blueprint, worldTitle);

  return {
    version: WORLD_PRESETS_VERSION,
    worldId,
    worldTitle,
    genreTag,
    attributesSchema,
    vitalsSchema,
    currencyName,
    currencySymbol,
    tokenName,
    shopName,
    economyPreset: {
      currencyName,
      currencySymbol,
      startingBalance,
      tokenName,
      startingTokens,
      shopName,
      shopItems,
    },
    shopCatalog: deepClone(shopItems),
    skillTreePreset,
    skillTree,
    cardsPreset,
    customCards: deepClone(cardsPreset),
    directorOverrides,
    blueprint,
  };
}

/* -------------------------------------------------------------------------- */
/* 将 worldFramework 动态应用到任意跑团存档（预设实例化 + `forge_world` 共用）   */
/* -------------------------------------------------------------------------- */

function buildFullDirectorConfig(existingConfig, overrides) {
  const prev = existingConfig && typeof existingConfig === 'object' ? existingConfig : {};
  const prevEvents = prev.events && typeof prev.events === 'object' ? prev.events : {};
  const prevRand = prev.randomness && typeof prev.randomness === 'object' ? prev.randomness : {};
  const prevWorld = prev.worldAndPacing && typeof prev.worldAndPacing === 'object' ? prev.worldAndPacing : {};
  const prevRoll = prev.rollConfig && typeof prev.rollConfig === 'object' ? prev.rollConfig : {};

  return {
    events: {
      enabled: prevEvents.enabled !== false,
      frequencyTurns: Math.trunc(clampNum(prevEvents.frequencyTurns, 1, 20, 3)),
      turnsSinceLastEvent: Math.trunc(clampNum(prevEvents.turnsSinceLastEvent, 0, 99, 0)),
      triggerChance: Math.trunc(clampNum(prevEvents.triggerChance, 0, 100, 65)),
      pityMaxMisses: Math.trunc(clampNum(prevEvents.pityMaxMisses, 1, 10, 2)),
      consecutiveMisses: Math.trunc(clampNum(prevEvents.consecutiveMisses, 0, 20, 0)),
      weights: {
        opportunity: 25,
        ambush: 20,
        twist: 15,
        environment: 15,
        merchant: 15,
        dilemma: 15,
        comic: 10,
        omen: 10,
        ...(prevEvents.weights && typeof prevEvents.weights === 'object' ? prevEvents.weights : {}),
      },
    },
    randomness: {
      chaosLevel: overrides.chaosLevel ?? prevRand.chaosLevel ?? 45,
      difficultyTier: overrides.difficultyTier || prevRand.difficultyTier || 'balanced',
      lootMultiplier: Number(clampNum(prevRand.lootMultiplier, 0.5, 3.0, 1.0).toFixed(2)),
      npcAutonomy: Math.trunc(clampNum(prevRand.npcAutonomy, 0, 100, 65)),
      fateProtection: prevRand.fateProtection !== false,
      mysteryDensity: Math.trunc(clampNum(prevRand.mysteryDensity, 0, 100, 55)),
    },
    worldAndPacing: {
      revealStyle: overrides.revealStyle || prevWorld.revealStyle || 'gradual-iceberg',
      pacingSpeed: overrides.pacingSpeed ?? prevWorld.pacingSpeed ?? 3,
      stageClearRewards: prevWorld.stageClearRewards !== false,
      worldLore: deepClone(overrides.worldLore),
    },
    rollConfig: {
      triggerMode: ['manual', 'semi-auto', 'auto'].includes(prevRoll.triggerMode)
        ? prevRoll.triggerMode
        : 'manual',
      frequencyTurns: Math.trunc(clampNum(prevRoll.frequencyTurns, 0, 15, 2)),
      turnsSinceLastRoll: Math.trunc(clampNum(prevRoll.turnsSinceLastRoll, 0, 99, 0)),
      diceSystem: ['d20', '2d6', 'd100', 'd6-pool'].includes(prevRoll.diceSystem) ? prevRoll.diceSystem : 'd20',
      baseDc: Math.trunc(clampNum(prevRoll.baseDc, 5, 30, 12)),
      critSuccessAt: Math.trunc(clampNum(prevRoll.critSuccessAt, 18, 20, 20)),
      critFailAt: Math.trunc(clampNum(prevRoll.critFailAt, 1, 3, 1)),
      fateRerolls: {
        current: Math.trunc(clampNum(prevRoll.fateRerolls && prevRoll.fateRerolls.current, 0, 10, 2)),
        max: Math.trunc(clampNum(prevRoll.fateRerolls && prevRoll.fateRerolls.max, 0, 10, 2)),
      },
    },
    fogOfWar: deepClone(overrides.fogOfWar),
    partyEcology: overrides.partyEcology,
    resurrectionLaw: overrides.resurrectionLaw,
    mortalityAndReturn: {
      resurrectionLaw: overrides.resurrectionLaw,
      recallChance: overrides.resurrectionLaw === 'story-armor' ? 85 : 50,
    },
    romanceAndParty: deepClone(overrides.romanceAndParty),
    boss: deepClone(overrides.boss),
  };
}

function hydratePlayerWithFramework(existingPlayer, rawPlayerSpec, fw) {
  const base = existingPlayer && typeof existingPlayer === 'object' ? deepClone(existingPlayer) : {};
  const spec = rawPlayerSpec && typeof rawPlayerSpec === 'object' ? rawPlayerSpec : {};

  const attributes = {};
  const attributeLabels = {};
  for (const a of fw.attributesSchema) {
    const specVal =
      (spec.attributes && Number.isFinite(Number(spec.attributes[a.key])))
        ? Number(spec.attributes[a.key])
        : (base.attributes && Number.isFinite(Number(base.attributes[a.key])))
          ? Number(base.attributes[a.key])
          : a.defaultVal;
    attributes[a.key] = Math.trunc(clampNum(specVal, a.min ?? 1, a.max ?? 30, a.defaultVal));
    attributeLabels[a.key] = a.label;
  }

  const customStats = fw.vitalsSchema.map((v, idx) => {
    const specVital = Array.isArray(spec.customStats)
      ? spec.customStats.find((s) => s && (s.key === v.key || s.label === v.label))
      : null;
    const prevVital = Array.isArray(base.customStats)
      ? base.customStats.find((s) => s && (s.key === v.key || s.label === v.label))
      : null;
    const max = Math.trunc(clampNum(specVital?.max ?? prevVital?.max ?? v.max, 1, 9999, v.max));
    const value = Math.trunc(clampNum(specVital?.value ?? prevVital?.value ?? v.value, 0, max, v.value));
    return {
      key: v.key,
      label: v.label,
      value,
      max,
      ...(v.hp === true || idx === 0 ? { hp: true } : {}),
    };
  });

  const primaryVital = customStats.find((s) => s.hp) || customStats[0];
  const secondaryVital = customStats[1] || null;

  const initialLevels =
    spec.initialSkillLevels && typeof spec.initialSkillLevels === 'object'
      ? spec.initialSkillLevels
      : {};
  const prevSkillMap = new Map();
  if (Array.isArray(base.skillTree)) {
    for (const sk of base.skillTree) {
      if (sk && sk.id) prevSkillMap.set(sk.id, Number(sk.level) || 0);
    }
  } else if (base.skillTree && typeof base.skillTree === 'object') {
    for (const [k, sk] of Object.entries(base.skillTree)) {
      if (sk && typeof sk === 'object') prevSkillMap.set(sk.id || k, Number(sk.level) || 0);
    }
  }
  const skillTree = {};
  for (const sk of fw.skillTree) {
    const lvl = prevSkillMap.has(sk.id)
      ? prevSkillMap.get(sk.id)
      : Number.isFinite(Number(initialLevels[sk.id]))
        ? Math.trunc(clampNum(initialLevels[sk.id], 0, sk.maxLevel, 0))
        : sk.level || 0;
    const unlockedMilestones = [];
    if (lvl >= 3) unlockedMilestones.push(sk.milestone3);
    if (lvl >= 5) unlockedMilestones.push(sk.milestone5);
    skillTree[sk.id] = {
      ...sk,
      description: sk.desc,
      level: lvl,
      bonus: lvl,
      milestones: { 3: sk.milestone3, 5: sk.milestone5 },
      unlockedMilestones,
    };
  }

  const skillsList = Array.isArray(spec.skills)
    ? spec.skills.map((s) => cleanStr(String(s), 36)).filter(Boolean)
    : Array.isArray(base.skills)
      ? base.skills
      : [];
  const itemsList = Array.isArray(spec.items)
    ? spec.items.map((s) => cleanStr(String(s), 60)).filter(Boolean)
    : Array.isArray(base.items)
      ? base.items
      : [];
  const abilitiesList = Array.isArray(spec.abilities)
    ? deepClone(spec.abilities)
    : Array.isArray(base.abilities)
      ? base.abilities
      : [];

  return {
    ...base,
    id: cleanStr(spec.id || base.id, 32, 'pc'),
    name: cleanStr(spec.name || base.name, 40, '主角'),
    role: cleanStr(spec.role || base.role, 50, `${fw.genreTag}探索者`),
    school: cleanStr(spec.school ?? base.school, 50, ''),
    path: cleanStr(spec.path ?? base.path, 50, ''),
    realm: cleanStr(spec.realm ?? base.realm, 50, ''),
    status: cleanStr(spec.status || base.status, 30, '正常'),
    lifeStatus: cleanStr(spec.lifeStatus || base.lifeStatus, 24, 'active'),
    quote: cleanStr(spec.quote ?? base.quote, 160, ''),
    note: cleanStr(spec.note ?? base.note, 500, ''),
    hp: primaryVital ? primaryVital.value : 100,
    maxHp: primaryVital ? primaryVital.max : 100,
    ...(secondaryVital
      ? { qi: secondaryVital.value, maxQi: secondaryVital.max }
      : {}),
    attributes,
    attributeLabels,
    customStats,
    conditions: Array.isArray(base.conditions) ? base.conditions : [],
    abilities: abilitiesList,
    items: itemsList,
    skills: skillsList,
    tags: Array.isArray(spec.tags)
      ? spec.tags.map((s) => cleanStr(String(s), 32)).filter(Boolean)
      : skillsList.slice(0, 4),
    skillTree,
  };
}

function hydratePartyMember(rawMember, idx, fw) {
  const m = rawMember && typeof rawMember === 'object' ? rawMember : {};
  const id = safeSlug(m.id || `ally-${idx + 1}`, `ally-${idx + 1}`);
  const name = cleanStr(m.name, 40, `同伴${idx + 1}`);
  const publicRole = cleanStr(m.publicRole || m.apparentIdentity || m.role, 80, '同行伙伴');
  const faction = VALID_FACTIONS.has(m.faction) ? m.faction : 'ally';

  const rawVitals = Array.isArray(m.customStats) && m.customStats.length > 0
    ? m.customStats
    : Array.isArray(m.vitals) && m.vitals.length > 0
      ? m.vitals
      : fw.vitalsSchema;
  const customStats = rawVitals.map((v, vIdx) => {
    const max = Math.trunc(clampNum(v.max, 1, 9999, 100));
    const value = Math.trunc(clampNum(v.value ?? max, 0, max, max));
    return {
      key: cleanStr(v.key, 32, `vital_${vIdx + 1}`),
      label: cleanStr(v.label || v.name, 24, `状态${vIdx + 1}`),
      value,
      max,
      ...(v.hp === true || vIdx === 0 ? { hp: true } : {}),
    };
  });
  const primary = customStats[0];

  const rawSecrets = Array.isArray(m.hiddenSecrets)
    ? m.hiddenSecrets
    : Array.isArray(m.secrets)
      ? m.secrets
      : [];
  const hiddenSecrets = rawSecrets
    .filter((s) => s && typeof s === 'object' && (s.hint || s.truth))
    .map((s, sIdx) => ({
      id: safeSlug(s.id || `${id}-sec-${sIdx + 1}`, `${id}-sec-${sIdx + 1}`),
      category: VALID_SECRET_CATEGORIES.has(s.category) ? s.category : 'identity',
      hint: cleanStr(s.hint, 240, '言行间似乎隐瞒着某段不为人知的过往'),
      truth: cleanStr(s.truth, 400, cleanStr(s.hint, 240, '尚待深入试探揭晓的隐藏底牌')),
      revealed: Boolean(s.revealed),
      ...(s.revealedAt ? { revealedAt: s.revealedAt } : {}),
    }));
  if (hiddenSecrets.length === 0) {
    hiddenSecrets.push({
      id: `${id}-sec-1`,
      category: 'motive',
      hint: `${name}偶尔会独自凝视远方，似乎怀有未曾明言的私人心愿。`,
      truth: `${name}加入此行除了表面职责外，还想在旅途中了结一桩多年前的旧诺言。`,
      revealed: false,
    });
  }

  const rawRel = m.relationship && typeof m.relationship === 'object' ? m.relationship : {};
  const affinity = Math.trunc(clampNum(rawRel.affinity ?? m.affinity, -100, 100, 25));
  const trust = Math.trunc(clampNum(rawRel.trust ?? m.trust, 0, 100, 35));
  const stage = cleanStr(rawRel.stage || m.stage, 24, '初识');
  const assistBonus = Math.trunc(
    clampNum(rawRel.assistBonus ?? (trust >= 50 || affinity >= 40 ? 2 : 1), 0, 4, 1),
  );
  const attitudeHint = cleanStr(
    rawRel.attitudeHint,
    100,
    affinity >= 35
      ? '态度：亲近信赖，愿意在关键时刻主动援护你'
      : affinity < 0
        ? '态度：言笑之下暗藏戒备，需留心试探真实立场'
        : '态度：友善协作，仍在观察你的决断风格',
  );
  const memories = Array.isArray(rawRel.memories)
    ? rawRel.memories.map((mem) => cleanStr(String(mem), 160)).filter(Boolean)
    : [];

  const skills = Array.isArray(m.skills)
    ? m.skills.map((s) => cleanStr(String(s), 36)).filter(Boolean)
    : [];
  const items = Array.isArray(m.items)
    ? m.items.map((s) => cleanStr(String(s), 60)).filter(Boolean)
    : [];

  return {
    id,
    name,
    role: publicRole,
    publicRole,
    apparentIdentity: publicRole,
    school: cleanStr(m.school, 50, ''),
    path: cleanStr(m.path, 50, ''),
    status: cleanStr(m.status, 30, '正常'),
    lifeStatus: cleanStr(m.lifeStatus, 24, 'active'),
    faction,
    hp: primary ? primary.value : 90,
    maxHp: primary ? primary.max : 90,
    customStats,
    conditions: Array.isArray(m.conditions) ? m.conditions.map(String) : [],
    abilities: Array.isArray(m.abilities) ? deepClone(m.abilities) : [],
    skills,
    tags: skills.slice(0, 3),
    items,
    quote: cleanStr(m.quote, 180, ''),
    note: cleanStr(m.note, 400, ''),
    hiddenSecrets,
    relationship: {
      affinity,
      trust,
      stage,
      attitudeHint,
      assistBonus,
      memories,
    },
  };
}

function hydrateOpeningScene(rawScene, partyList, worldTitle) {
  const sc = rawScene && typeof rawScene === 'object' ? rawScene : {};
  const rawChoices = Array.isArray(sc.choices)
    ? sc.choices.map((c) => cleanStr(String(c), 240)).filter(Boolean).slice(0, 7)
    : [];
  const choices =
    rawChoices.length > 0
      ? rawChoices
      : [
          '环顾四周查验现场最可疑的线索痕迹（洞察检定）',
          '主动与身旁的同伴商议本轮分工并试探其态度',
          '清点随身行囊与商城补给，做好迎敌或交涉准备',
          '果断迈出第一步推开眼前的事件大门推进局势',
        ];

  const rawContexts = Array.isArray(sc.choiceContexts) ? sc.choiceContexts : [];
  const choiceContexts = choices.map((choiceText, idx) =>
    cleanStr(
      rawContexts[idx],
      240,
      `围绕「${choiceText.slice(0, 24)}」展开行动，推进当前场景局势与同伴互动。`,
    ),
  );

  const rawBeats = Array.isArray(sc.partyBeats) ? sc.partyBeats : [];
  let partyBeats = rawBeats
    .filter((b) => b && typeof b === 'object' && (b.name || b.line || b.action))
    .map((b, idx) => ({
      actorId: cleanStr(b.actorId || b.id, 32, (partyList[idx] && partyList[idx].id) || `ally-${idx + 1}`),
      name: cleanStr(b.name, 40, (partyList[idx] && partyList[idx].name) || `同伴${idx + 1}`),
      mood: cleanStr(b.mood, 24, '专注待命'),
      action: cleanStr(b.action, 160, '留意着四周动静，准备随时策应你的行动'),
      line: cleanStr(b.line, 200, '「接下来怎么走，听你拿主意。」'),
      relationHint: cleanStr(b.relationHint, 120, '等待与你在第一幕打出配合'),
    }));

  if (partyBeats.length === 0 && Array.isArray(partyList) && partyList.length > 0) {
    partyBeats = partyList.slice(0, 3).map((ally) => ({
      actorId: ally.id,
      name: ally.name,
      mood: '警觉关注',
      action: `以${ally.publicRole}的姿态观察现场局势，向你投来征询目光`,
      line: ally.quote ? `「${ally.quote}」` : '「准备好了，随时可以行动。」',
      relationHint: ally.relationship?.attitudeHint || '在场等待协同行动',
    }));
  }

  return {
    id: safeSlug(sc.id || 'act1-opening', 'act1-opening'),
    act: cleanStr(sc.act, 40, '第一幕 · 序章'),
    title: cleanStr(sc.title, 60, `${worldTitle} · 序幕拉开`),
    state: cleanStr(sc.state, 24, '进行中'),
    summary: cleanStr(sc.summary, 400, `《${worldTitle}》的第一幕正式开启，危机与机缘并存。`),
    goal: cleanStr(sc.goal, 240, '确立首轮破局策略并与在场同伴展开协同行动。'),
    context: cleanStr(
      sc.context,
      6000,
      `【GM 场面】《${worldTitle}》的帷幕徐徐拉开，命运的第一道抉择已摆在你们面前。`,
    ),
    partyBeats,
    choices,
    choiceContexts,
    selectionMode: sc.selectionMode === 'multiple' ? 'multiple' : 'single',
  };
}

function syncStructuredInventory(existingInventory, playerItems, worldId) {
  const current = Array.isArray(existingInventory) ? deepClone(existingInventory) : [];
  const existingNames = new Set(current.map((it) => it && it.name).filter(Boolean));
  if (Array.isArray(playerItems)) {
    for (let i = 0; i < playerItems.length; i += 1) {
      const itemName = cleanStr(String(playerItems[i]), 60);
      if (!itemName || existingNames.has(itemName)) continue;
      existingNames.add(itemName);
      current.push({
        id: `${worldId}-starter-${i + 1}`,
        tplId: `${worldId}-starter-${i + 1}`,
        name: itemName,
        category: 'equipment',
        rarity: 'common',
        qty: 1,
        price: 40,
        equipSlot: null,
        equipped: false,
        rollBonus: 0,
        targetSkills: [],
        effectText: `开场随身携带的「${itemName}」`,
        consumable: false,
        legacyRaw: true,
      });
    }
  }
  return current;
}

/**
 * 将 `rawFramework`（含 AI `trpg_update action="forge_world"` 生成的动态世界架构）校验并挂载到存档 `state` 上。
 * 原地更新 `state` 并返回 `state`，完整构建该世界的专属属性面板、专属货币商城、专属技能树、专属卡组、6大结局与迷雾同伴档案！
 */
export function applyWorldFramework(state, rawFramework, options = {}) {
  if (!state || typeof state !== 'object' || Array.isArray(state)) {
    throw new Error('applyWorldFramework 需要传入有效的跑团 state 对象。');
  }
  if (!rawFramework || typeof rawFramework !== 'object') {
    throw new Error('applyWorldFramework 需要传入有效的 worldFramework 对象。');
  }

  const now = options.now || nowIso();
  const fw = normalizeWorldFramework(rawFramework, state.worldFramework || null);
  state.worldFramework = fw;

  // 1. 导演与世界法则配置
  state.directorConfig = buildFullDirectorConfig(state.directorConfig, fw.directorOverrides);

  // 2. 同步终局倒计时到顶层 state.clock（若尚无倒计时或显式要求同步）
  if ((!state.clock || options.overwriteClock === true) && fw.directorOverrides.boss?.doomClock) {
    state.clock = deepClone(fw.directorOverrides.boss.doomClock);
  }

  // 3. 宏观剧本蓝图与 6 大结局（保留跨周目已解锁的结局图鉴！）
  const prevUnlocked = new Set([
    ...(Array.isArray(state.blueprint?.unlockedEndings) ? state.blueprint.unlockedEndings : []),
    ...fw.blueprint.unlockedEndings,
  ]);
  state.blueprint = {
    ...deepClone(fw.blueprint),
    endings: fw.blueprint.endings.map((e) => ({
      ...e,
      unlocked: Boolean(e.unlocked || prevUnlocked.has(e.id)),
    })),
    unlockedEndings: Array.from(prevUnlocked),
  };

  // 4. 专属经济与四大货架商城
  const prevEcon = state.economy && typeof state.economy === 'object' ? state.economy : null;
  const shouldSetInitialBalance =
    !prevEcon || options.resetBalance === true || (prevEcon.totalSpent === 0 && rawFramework.startingBalance !== undefined);
  const balance = shouldSetInitialBalance
    ? fw.economyPreset.startingBalance
    : Math.max(0, Number(prevEcon.balance) || 0);

  state.economy = {
    currencyName: fw.economyPreset.currencyName,
    currencySymbol: fw.economyPreset.currencySymbol,
    balance,
    tokenName: fw.economyPreset.tokenName,
    tokens: prevEcon && !options.resetBalance
      ? Math.max(0, Number(prevEcon.tokens) ?? fw.economyPreset.startingTokens)
      : fw.economyPreset.startingTokens,
    totalEarned: prevEcon && !options.resetBalance ? Math.max(balance, Number(prevEcon.totalEarned) || balance) : balance,
    totalSpent: prevEcon && !options.resetBalance ? Math.max(0, Number(prevEcon.totalSpent) || 0) : 0,
    discountRate: prevEcon && Number.isFinite(Number(prevEcon.discountRate)) ? Number(prevEcon.discountRate) : 1.0,
    ledger: prevEcon && Array.isArray(prevEcon.ledger) && !options.resetBalance
      ? prevEcon.ledger
      : [
          {
            id: 'ledger-init',
            type: 'init',
            amount: balance,
            currencyName: fw.economyPreset.currencyName,
            note: `初始世界资金配发（${fw.economyPreset.shopName}）`,
            time: now,
          },
        ],
  };

  state.shop = {
    name: fw.economyPreset.shopName,
    tier: (state.shop && Number(state.shop.tier)) || 1,
    refreshCost: Math.max(10, Math.round(fw.economyPreset.startingBalance * 0.08)),
    lastRefreshedAt: now,
    catalog: deepClone(fw.shopCatalog),
    stock: fw.shopCatalog.map((item, idx) => ({
      ...deepClone(item),
      stockId: `shop-${item.tplId}-${idx + 1}`,
    })),
  };

  // 5. 主角属性、资源条与专属技能树（若中途重铸技能树，自动退还旧树已投入的自由技能点以免损失！）
  const prevProg = state.progression && typeof state.progression === 'object' ? state.progression : null;
  let previouslyAllocatedPoints = 0;
  const oldTreeRaw = state.skillTree || state.player?.skillTree;
  if (prevProg && oldTreeRaw) {
    const oldEntries = Array.isArray(oldTreeRaw) ? oldTreeRaw : Object.values(oldTreeRaw);
    for (const oldSk of oldEntries) {
      if (oldSk && Number(oldSk.level) > 0 && !fw.skillTree.some((newSk) => newSk.id === oldSk.id)) {
        previouslyAllocatedPoints += Number(oldSk.level);
      }
    }
  }

  const rawPlayerSpec =
    rawFramework.startingPlayer || options.startingPlayer || (state.player ? null : { name: '旅行者' });
  if (rawPlayerSpec || state.player) {
    state.player = hydratePlayerWithFramework(
      options.overwritePlayer === true ? null : state.player,
      rawPlayerSpec,
      fw,
    );
  }

  state.skillTree = state.player ? deepClone(state.player.skillTree) : {};

  const baseSkillPoints = prevProg ? Math.max(0, Number(prevProg.skillPoints) || 0) : 4;
  state.progression = {
    level: prevProg ? Math.max(1, Number(prevProg.level) || 1) : 1,
    xp: prevProg ? Math.max(0, Number(prevProg.xp) || 0) : 0,
    nextLevelXp: prevProg ? Math.max(50, Number(prevProg.nextLevelXp) || 100) : 100,
    skillPoints: baseSkillPoints + previouslyAllocatedPoints,
    statPoints: prevProg ? Math.max(0, Number(prevProg.statPoints) || 1) : 1,
    categories: deepClone(fw.skillTreePreset),
    skills: state.player ? Object.values(deepClone(state.player.skillTree)) : deepClone(fw.skillTree),
  };

  // 同步结构化背包
  state.inventory = syncStructuredInventory(
    state.inventory,
    state.player ? state.player.items : [],
    fw.worldId,
  );

  // 6. 54 张标准扑克牌桌 + 世界专属三系跑团卡组
  const prevRand = state.randomizers && typeof state.randomizers === 'object' ? state.randomizers : {};
  const poker =
    prevRand.poker && Array.isArray(prevRand.poker.drawPile)
      ? prevRand.poker
      : createStandard54PokerDeck();

  const buildDeckState = (prevDeck, presetCards) => {
    const existingHand = prevDeck && Array.isArray(prevDeck.hand) ? prevDeck.hand : [];
    const existingDiscard = prevDeck && Array.isArray(prevDeck.discardPile) ? prevDeck.discardPile : [];
    return {
      drawPile: deepClone(presetCards),
      hand: existingHand.length > 0 ? existingHand : deepClone(presetCards.slice(0, 1)),
      discardPile: existingDiscard,
      ...(prevDeck && prevDeck.equipped ? { equipped: prevDeck.equipped } : {}),
    };
  };

  state.randomizers = {
    poker,
    decks: {
      identity: buildDeckState(prevRand.decks?.identity, fw.cardsPreset.identity),
      ability: buildDeckState(prevRand.decks?.ability, fw.cardsPreset.ability),
      item: buildDeckState(prevRand.decks?.item, fw.cardsPreset.item),
    },
    lastCoin: prevRand.lastCoin || null,
    lastFortuneStick: prevRand.lastFortuneStick || null,
    lastWheel: prevRand.lastWheel || null,
  };

  // 7. 同队迷雾档案与感情线（若提供 startingParty）
  const rawParty = rawFramework.startingParty || options.startingParty;
  if (Array.isArray(rawParty) && (options.overwriteParty === true || !Array.isArray(state.party) || state.party.length === 0)) {
    state.party = rawParty.map((m, idx) => hydratePartyMember(m, idx, fw));
  } else if (!Array.isArray(state.party)) {
    state.party = [];
  }

  // 8. 初始线索簿
  const rawClues = rawFramework.startingClues || options.startingClues;
  if (Array.isArray(rawClues) && rawClues.length > 0) {
    if (!Array.isArray(state.clues)) state.clues = [];
    for (let i = 0; i < rawClues.length; i += 1) {
      const c = rawClues[i];
      if (!c || typeof c !== 'object' || !c.title) continue;
      if (!state.clues.some((existing) => existing && existing.title === c.title)) {
        state.clues.push({
          id: cleanStr(c.id, 32, `clue-${String(state.clues.length + 1).padStart(2, '0')}`),
          title: cleanStr(c.title, 80),
          detail: cleanStr(c.detail, 500),
          status: cleanStr(c.status, 32, '线索'),
          foundAt: cleanStr(c.foundAt, 60, ''),
        });
      }
    }
  } else if (!Array.isArray(state.clues)) {
    state.clues = [];
  }

  // 9. 开场剧场场景与本拍同伴动向（若提供 openingScene）
  const rawScene = rawFramework.openingScene || options.openingScene;
  if (rawScene && options.applyScene !== false) {
    state.scene = hydrateOpeningScene(rawScene, state.party, fw.worldTitle);
    if (!state.blueprint.openingSnapshot || options.overwriteParty === true) {
      state.blueprint.openingSnapshot = deepClone(state.scene);
    }
    if (state.campaign && typeof state.campaign === 'object' && state.campaign.status === 'draft') {
      state.campaign.status = 'playing';
      state.campaign.statusLabel = '进行中';
    }
  }

  // 10. 标记世界观元数据
  if (!state.flags || typeof state.flags !== 'object') state.flags = {};
  state.flags.rulesTemplate = 'custom-bars';
  state.flags.worldId = fw.worldId;
  state.flags.genreLabel = fw.genreTag;
  state.flags.customStatDefs = fw.vitalsSchema.map((v) => ({
    key: v.key,
    label: v.label,
    value: v.value,
    max: v.max,
    ...(v.hp ? { hp: true } : {}),
  }));
  state.flags.worldForgedAt = now;

  state.updatedAt = now;
  return state;
}

/* -------------------------------------------------------------------------- */
/* 一键实例化内置标准跑团存档（立即可玩 v2.0.0 完整状态）                       */
/* -------------------------------------------------------------------------- */

export function instantiatePresetCampaign(presetId, userOverrides = {}) {
  const preset = getPresetById(presetId);
  if (!preset) {
    const err = new Error(`找不到内置剧本预设「${presetId}」。可选预设共 ${BUILT_IN_CAMPAIGNS.length} 套。`);
    err.code = 'PRESET_NOT_FOUND';
    throw err;
  }

  const overrides = userOverrides && typeof userOverrides === 'object' ? userOverrides : {};
  const now = overrides.now || nowIso();
  const campaignId = safeSlug(
    overrides.campaignId || overrides.id || shortRandomId(`run-${preset.id.slice(0, 12)}`),
    shortRandomId('run'),
  );

  const title = cleanStr(overrides.title, 80, preset.title);
  const episode = cleanStr(overrides.episode, 80, preset.episode);
  const edition = cleanStr(overrides.edition, 80, preset.edition);
  const storyDirection = cleanStr(overrides.storyDirection, 1200, DEFAULT_STORY_CONVENTION);

  const state = {
    schemaVersion: 2,
    engineVersion: WORLD_PRESETS_VERSION,
    revision: 1,
    createdAt: now,
    updatedAt: now,
    campaign: {
      id: campaignId,
      presetId: preset.id,
      title,
      subtitle: preset.subtitle,
      genreTag: preset.genreTag,
      episode,
      edition,
      status: 'playing',
      statusLabel: '进行中',
      tagline: cleanStr(overrides.tagline, 400, preset.tagline),
      storyDirection,
    },
    scene: null,
    player: null,
    party: [],
    clues: [],
    clock: null,
    log: [],
    rolls: [],
    pendingRoll: null,
    flags: {
      presetId: preset.id,
      genre: preset.genreCategory,
      genreLabel: preset.genreTag,
    },
    choiceHistory: [],
    ending: null,
  };

  // 合并用户对主角与导演参数的自定义覆盖
  const mergedFrameworkPayload = deepClone(preset.worldFramework);
  if (overrides.startingBalance !== undefined && Number.isFinite(Number(overrides.startingBalance))) {
    mergedFrameworkPayload.economyPreset.startingBalance = Math.max(0, Math.trunc(Number(overrides.startingBalance)));
  }
  const dirPatch = overrides.directorOverrides || overrides.directorConfig;
  if (dirPatch && typeof dirPatch === 'object') {
    mergedFrameworkPayload.directorOverrides = {
      ...mergedFrameworkPayload.directorOverrides,
      ...dirPatch,
      fogOfWar: {
        ...mergedFrameworkPayload.directorOverrides.fogOfWar,
        ...(dirPatch.fogOfWar || {}),
      },
      romanceAndParty: {
        ...mergedFrameworkPayload.directorOverrides.romanceAndParty,
        ...(dirPatch.romanceAndParty || {}),
      },
      boss: {
        ...mergedFrameworkPayload.directorOverrides.boss,
        ...(dirPatch.boss || {}),
      },
    };
  }

  const rawPlayerOverride = overrides.protagonist || overrides.player;
  const mergedPlayer = deepClone(preset.startingPlayer);
  if (rawPlayerOverride && typeof rawPlayerOverride === 'object') {
    for (const field of ['name', 'role', 'school', 'path', 'realm', 'quote', 'note']) {
      if (typeof rawPlayerOverride[field] === 'string' && rawPlayerOverride[field].trim()) {
        mergedPlayer[field] = rawPlayerOverride[field].trim();
      }
    }
    if (Array.isArray(rawPlayerOverride.traits) && rawPlayerOverride.traits.length > 0) {
      mergedPlayer.skills = rawPlayerOverride.traits.map((t) => cleanStr(String(t), 32)).filter(Boolean);
    } else if (Array.isArray(rawPlayerOverride.skills) && rawPlayerOverride.skills.length > 0) {
      mergedPlayer.skills = rawPlayerOverride.skills.map((t) => cleanStr(String(t), 32)).filter(Boolean);
    }
    if (rawPlayerOverride.attributes && typeof rawPlayerOverride.attributes === 'object') {
      mergedPlayer.attributes = { ...(mergedPlayer.attributes || {}), ...rawPlayerOverride.attributes };
    }
  }

  applyWorldFramework(state, mergedFrameworkPayload, {
    now,
    startingPlayer: mergedPlayer,
    startingParty: deepClone(preset.startingParty),
    startingClues: deepClone(preset.startingClues),
    openingScene: deepClone(preset.openingScene),
    overwritePlayer: true,
    overwriteParty: true,
    overwriteClock: true,
    resetBalance: true,
  });

  state.log.push({
    seq: 1,
    kind: 'opening',
    title: `剧本开启 · ${state.scene.title}`,
    text: `《${title}》（${episode}）已就绪！主角「${state.player.name}」与 ${state.party.length} 位在场人物已踏入第一幕舞台，可在总览直接点选行动或发起手动检定。`,
    time: now,
  });

  return state;
}

/* -------------------------------------------------------------------------- */
/* `＋` 自定义脑洞 AI 自适应创世提示词构建器                                    */
/* -------------------------------------------------------------------------- */

export function buildAiWorldForgePrompt(input = {}) {
  const spec = typeof input === 'string' ? { idea: input } : input && typeof input === 'object' ? input : {};
  const title = cleanStr(spec.title, 80, '未命名自定义新团');
  const idea = cleanStr(
    spec.idea || spec.premise || spec.worldIdea,
    2400,
    '由主持人结合标题自由构思一个机制独特、张力十足的原创跑团世界观。',
  );
  const genreHint = cleanStr(spec.genreHint || spec.genreLabel || spec.genre, 40, 'AI 自适应原创题材');
  const proto = spec.protagonist && typeof spec.protagonist === 'object' ? spec.protagonist : null;
  const companionHint = cleanStr(spec.companionHint, 400, '塑造 2~3 位性格鲜明、拥有表象身份与迷雾隐藏底牌（hiddenSecrets）的在场同伴');
  const partyEcology = VALID_PARTY_ECOLOGIES.has(spec.partyEcology) ? spec.partyEcology : 'pure-coop';
  const resurrectionLaw = VALID_RESURRECTION_LAWS.has(spec.resurrectionLaw)
    ? spec.resurrectionLaw
    : 'auto-by-worldview';
  const romanceMode = VALID_ROMANCE_MODES.has(spec.romanceMode) ? spec.romanceMode : 'free-organic';
  const toneText = Array.isArray(spec.toneTags) && spec.toneTags.length > 0
    ? spec.toneTags.join(' · ')
    : cleanStr(spec.tone, 120, '高沉浸剧场群像 · 强自由度抉择');

  const protoDesc =
    proto && proto.name
      ? `玩家指定主角：「${proto.name}」${proto.role ? `（身份：${proto.role}）` : ''}${proto.note ? `｜补充：${proto.note}` : ''}`
      : '玩家未锁定主角模板，请在创世时自动生成一位契合该世界核心冲突的默认主角（允许玩家后续改名微调）。';

  return [
    '【跑团台 v2.0 · AI 动态世界观创世指令（forge_world）】',
    `玩家发起了「＋ 自定义新剧本（AI 自适应创造）」：《${title}》（题材方向：${genreHint}）。`,
    '严禁使用千篇一律的通用西幻模板敷衍！你必须根据玩家的脑洞法则，为这个世界量身锻造专属的属性栏、专属资源条、专属货币与商城货架、专属技能树、迷雾同伴档案与 6 大多路线收敛结局骨架！',
    '',
    '【一、玩家脑洞与创世诉求】',
    `- 核心世界观构想：${idea}`,
    `- 主角设定：${protoDesc}`,
    `- 同伴与群像诉求：${companionHint}`,
    `- 队伍生态模式：${partyEcology}（pure-coop=纯粹合作 / fog-recruitment=迷雾甄别拉拢 / faction-pvp=多阵营潜伏对抗）`,
    `- 生死复活法则：${resurrectionLaw === 'auto-by-worldview' ? '请按该世界观底层逻辑自动择定（realistic-no-resurrection / mystic-revival / hub-exchange-revive / story-armor）' : resurrectionLaw}`,
    `- 感情与互动基调：${romanceMode}｜风格标签：${toneText}`,
    '',
    '【二、请立即按顺序执行的工具调用步骤】',
    '1. 第一步：调用 `trpg_update`（设置 `action: "forge_world"`），在 `worldFramework` 参数中一次性提交完整的定制世界架构：',
    '   - `worldId`、`worldTitle`、`genreTag`；',
    '   - `attributesSchema`：4~5 项高度贴合该世界特色的核心属性（`[{ key, label, defaultVal, desc }]`）；',
    '   - `vitalsSchema`：2~3 条该世界独有的动态资源条（如 气血/灵力、体力/理智SAN、义体耐久/算力RAM、精力/心动值 等，`[{ key, label, value, max, hp }]`）；',
    '   - `currencyName`、`currencySymbol`、`startingBalance`、`tokenName`、`shopName`，以及 `shopCatalog`（8~12 件该世界专属商品，覆盖 `consumable`、`equipment`、`skillbook`、`mystery_pack` 四大货架）；',
    '   - `skillTree`：4~5 个该世界主题分支 × 每支 3 项具体可加点技能（共 12~15 项专属技能，绝不照搬套路名！）；',
    '   - `customCards`：该世界专属的 `identity`（身份卡）、`ability`（能力助推卡）、`item`（奇物卡）；',
    '   - `directorOverrides`：匹配该世界的 `revealStyle`、`pacingSpeed`、`partyEcology`、`resurrectionLaw`、`romanceAndParty` 以及终局危机 `boss`（含 `doomClock`）；',
    '   - `blueprint`：`corePremise`、`centralConflict`、4 条中期路线 `routeBranches`，以及完整的 6 大主题结局 `endings`（`true`、`heroic`、`bittersweet`、`twist`、`bond`、`doom`，含防剧透 `hint`）；',
    '   - `startingPlayer`（默认主角卡）与 `startingParty`（2~3 位鲜活在场同伴，每人必须包含表象身份 `publicRole`、战争迷雾下的 `hiddenSecrets: [{ category, hint, truth }]` 以及初始 `relationship`）。',
    '2. 第二步：调用 `trpg_update`（设置 `action: "scene"`）正式拉开第一幕第一场可玩互动场景：',
    '   - `context` 必须采用正式跑团剧场发言分镜格式（`【GM 场面】...` + `【同伴名 · 动作/神态】「台词」`）；',
    '   - 附上 `partyBeats`（`[{ actorId, name, mood, action, line, relationHint }]`）展现本拍在场同伴的自主微行动与主张；',
    '   - 给出 4 个张力十足的 `choices`（兼顾行动检定、环境调查与回应同伴提议）及等长的 `choiceContexts`。',
    '3. 第三步：调用 `trpg_update`（设置 `action: "log"`, `kind: "opening"`）记入创世开场战报，并在回复中以极具沉浸感的剧场演出欢迎玩家开团！',
  ].join('\n');
}
