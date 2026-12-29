/**
 * 跑团台 v2.0 · 全景导演引擎：
 * - 突发事件生成器（8大类 48+ 种子 + 保底连空机制 + 暂离/超凡复活奇遇钩子）
 * - 世界观铺开速率（无限流副本大跳跃 vs 冰山渐进 vs 沉浸慢炖）与大 Boss 压迫倒计时
 * - 6 大多结局宏观剧本骨架（Blueprint 收敛度 & 保留结局图鉴二周目重开）
 * - 正式跑团剧场发言分镜（partyBeats 同伴每拍自主行动）与深层感情线/修罗场配置
 * - 战争迷雾人物底牌档案（maskStateForPlayer 严防剧透真名/暗恋/内鬼，action=reveal 戏剧揭晓）
 * - 可伸缩队伍生态（纯粹合作 pure-coop / 迷雾拉拢 fog-recruitment / 多阵营对抗 faction-pvp）
 * - 世界观驱动生死与复活/召回法则（现实永久死亡 vs 超凡秘仪复活 vs 中枢兑换复活 vs 喜剧免死）
 * - 总览现场手动可视化检定状态机（含能力卡助推、装备/技能拆解、同伴援护加值、命运重投点）
 *
 * 100% 纯 ES Module（零外部依赖、零 Node 专属内置模块），可同时在 Node、浏览器与 Android WebView 运行。
 */

import {
  defaultRng,
  safeRandom,
  randInt,
  ensureRichSystems,
  adjustCurrency,
  playCard,
  matchSkillForRoll,
  getCharacterSkillBonus,
  getIdentitySkillBonus,
  getEquipmentRollBonus,
  listActiveSkills,
} from './items-economy-skills.js';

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
/* 1. 突发事件 8 大分类与 48 条精编剧情事件种子表 (EVENT_SEEDS)                  */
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
  active: { id: 'active', label: '在队活跃', canAct: true },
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

/* -------------------------------------------------------------------------- */
/* 3. 默认全景导演配置与预设                                                     */
/* -------------------------------------------------------------------------- */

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
    desc: '战争迷雾甄别内鬼、真死不可复活、高密度线索闭环与终局倒计时，步步惊心！',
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
    },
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
  if (merged.mortalityAndReturn && merged.mortalityAndReturn.resurrectionLaw && ! presetIdOrPatch?.resurrectionLaw) {
    merged.resurrectionLaw = merged.mortalityAndReturn.resurrectionLaw;
  } else if (merged.resurrectionLaw) {
    merged.mortalityAndReturn = { ...(merged.mortalityAndReturn || {}), resurrectionLaw: merged.resurrectionLaw };
  }
  const normalized = normalizeDirectorConfig(merged);
  if (state && typeof state === 'object') {
    state.directorConfig = normalized;
    if (Number(state._pendingFateRerollBonus) > 0) {
      state.directorConfig.rollConfig.fateRerolls.current += Number(state._pendingFateRerollBonus);
      delete state._pendingFateRerollBonus;
    }
    ensurePartyDossiers(state);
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
/* 6. 同伴剧场行动、感情线/援护、战争迷雾档案、阵营生态与生死复活法则             */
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

export function normalizeCompanionDossier(member, rawCfg) {
  if (!member || typeof member !== 'object') return member;
  const cfg = rawCfg ? normalizeDirectorConfig(rawCfg) : DEFAULT_DIRECTOR_CONFIG;
  const romMode = cfg.romanceAndParty.romanceMode;

  // 1) Life status (story-armor never allows permanent 'dead')
  let lifeStatus = LIFE_STATUS_META[member.lifeStatus] ? member.lifeStatus : 'active';
  if (lifeStatus === 'dead' && RESURRECTION_LAWS[cfg.resurrectionLaw]?.preventLethalDeath) {
    lifeStatus = 'incapacitated';
  }
  member.lifeStatus = lifeStatus;
  member.lifeStatusLabel = getLifeBadge(lifeStatus, cfg.resurrectionLaw);

  // 2) Public role & Faction under partyEcology
  member.publicRole = toCleanStr(member.publicRole || member.apparentIdentity || member.role, '同行伙伴', 60);
  member.apparentIdentity = member.publicRole;

  if (cfg.partyEcology === 'pure-coop') {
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

  // 4) Relationship & Romance / Trust / Assist Dice / Memories
  const rawRel = member.relationship && typeof member.relationship === 'object' ? member.relationship : {};
  const affinity = toClampedInt(rawRel.affinity, 20, -100, 100);
  const trust = toClampedInt(rawRel.trust, 30, 0, 100);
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
  member.relationship.assistBonus = getCompanionAssistBonus(member);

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
  if (finalStatus === 'turned_hostile' && cfg.partyEcology === 'pure-coop' && !isPlayer) {
    const err = new Error('当前队伍生态为【纯粹合作探求（pure-coop）】，禁止在队同伴叛变敌对！');
    err.code = 'BETRAYAL_FORBIDDEN_IN_PURE_COOP';
    throw err;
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
      summary: `【${actor.name}】当前已在队活跃。`,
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

function maskActorDossier(actor, cfg) {
  const copy = JSON.parse(JSON.stringify(actor));
  const maskSecrets = cfg.fogOfWar.maskHiddenSecrets;
  const maskNums = cfg.fogOfWar.maskExactAffinity;
  const factionMasked = cfg.partyEcology !== 'pure-coop' && copy.factionRevealed !== true;

  if (maskSecrets && Array.isArray(copy.hiddenSecrets)) {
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

  if (factionMasked && maskSecrets) {
    copy.faction = 'unknown';
    copy.factionLabel = '立场未明 · 待甄别';
    delete copy.recruitable;
  } else {
    const factionLabels = {
      ally: '可靠盟友',
      'neutral-recruitable': '中立 · 可尝试拉拢整合',
      'unrecruitable-rival': '异路劲敌 · 立场相悖不可整合',
      'undercover-traitor': '潜伏内鬼（已暴露）',
      hostile: '敌对阵营',
    };
    copy.factionLabel = factionLabels[copy.faction] || '同行者';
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
    copy.relationship.stanceTag = obs.stanceTag;
    if (maskNums) {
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
 * 面向前端 UI 与联机玩家视图的战争迷雾脱敏投影：
 * - 绝不修改原存档对象；
 * - 自动剥离所有 `revealed === false` 的 `hiddenSecrets[].truth` 明文底牌；
 * - 自动按 `fogOfWar.maskExactAffinity` 将精确好感度数值转为自然神态观察标签；
 * - 自动遮罩未解锁结局的剧透尾声与隐藏触发条件（仅展示安全提示与收敛倾向百分比）。
 */
export function maskStateForPlayer(state, options = {}) {
  if (!state || typeof state !== 'object') return state;
  if (options.gmView === true) {
    return JSON.parse(JSON.stringify(state));
  }

  const clone = JSON.parse(JSON.stringify(state));
  const cfg = normalizeDirectorConfig(clone.directorConfig);
  clone.directorConfig = cfg;

  if (clone.lastManualRoll && clone.lastManualRoll._rollContext) {
    delete clone.lastManualRoll._rollContext;
  }

  if (Array.isArray(clone.party)) {
    clone.party = clone.party.map((m) => (m && typeof m === 'object' ? maskActorDossier(m, cfg) : m));
  }
  if (Array.isArray(clone.npcs)) {
    clone.npcs = clone.npcs.map((n) => (n && typeof n === 'object' ? maskActorDossier(n, cfg) : n));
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
  return {
    boss,
    phaseAdvanced,
    doomReachedMax: boss.doomClock.value >= boss.doomClock.max,
  };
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
      chosenCategory = weightedCats[weightedCats.length - 1].key;
      for (const item of weightedCats) {
        threshold -= item.weight;
        if (threshold <= 0) {
          chosenCategory = item.key;
          break;
        }
      }
    }
  }

  const recentSeedIds = new Set((cfg.events.history || []).slice(-6).map((e) => e.seedId));
  const pool = EVENT_SEEDS.filter((s) => s.category === chosenCategory);
  const freshPool = pool.filter((s) => !recentSeedIds.has(s.id));
  const activePool = freshPool.length > 0 ? freshPool : pool;
  const seed = activePool[Math.floor(safeRandom(rng) * activePool.length)] || EVENT_SEEDS[0];
  const catMeta = EVENT_CATEGORIES[seed.category] || EVENT_CATEGORIES.opportunity;

  const triggeredEvent = {
    id: makeRollUid('evt', rng),
    seedId: seed.id,
    category: seed.category,
    categoryLabel: catMeta.label,
    title: seed.title,
    hook: seed.hook,
    suggestedImpact: seed.suggestedImpact,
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

  const pending = {
    id: typeof spec.id === 'string' && spec.id.trim() ? spec.id.trim() : makeRollUid('proll'),
    status: 'pending',
    createdAt: nowIso(),
    turn: cfg.turn,
    actor,
    label,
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
    total = rawNatural + totalModifier;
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
    const targetPct = clamp(baseDc + totalModifier * 5 - (cardDcDelta + tempDcDelta) * 5, 5, 98);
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
      basePool + Math.max(0, totalModifier) + (effectiveMode === 'advantage' ? 1 : (effectiveMode === 'disadvantage' ? -1 : 0)),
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
    total = rawNatural + totalModifier;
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
    totalModifier,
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
/* 9. 动态全景导演 System Prompt 编译器 (compileDirectorSystemPrompt)            */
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

  const lines = ['【跑团导演引擎 · 实时规则与世界调控指令 (v2.0)】'];

  // 1) 世界观铺开与推进节奏
  const wp = cfg.worldAndPacing;
  const styleRule = STYLE_DIRECTIVES[wp.revealStyle] || STYLE_DIRECTIVES['gradual-iceberg'];
  const speedText = PACING_SPEED_LABELS[wp.pacingSpeed] || PACING_SPEED_LABELS[3];
  lines.push(`1. 世界铺开与推进速率：${styleRule}`);
  lines.push(`   - 当前剧情推进档位：${speedText}${wp.stageClearRewards ? '｜【已开启阶段过关奖励】达成小目标或通关时请主动结算货币与技能点/经验！' : ''}`);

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

  // 4) 战争迷雾底牌保密、队伍阵营生态与世界观生死复活铁律
  const ecoMeta = PARTY_ECOLOGY_MODES[cfg.partyEcology] || PARTY_ECOLOGY_MODES['pure-coop'];
  const lawMeta = RESURRECTION_LAWS[cfg.resurrectionLaw] || RESURRECTION_LAWS['mystic-revival'];
  lines.push(
    `4. 战争迷雾、阵营生态与世界观生死铁律：`,
  );
  lines.push(
    `   - 队伍阵营生态：【${ecoMeta.label}】—— ${ecoMeta.desc}`,
  );
  if (cfg.fogOfWar.maskHiddenSecrets) {
    lines.push(
      '   - 🔒【战争迷雾严防剧透铁律】在玩家尚未通过推理质询、深入试探或检定揭穿前，**绝对禁止在旁白或面板公开文本中提前剧透任何角色的未揭晓 `hiddenSecrets.truth`（隐藏真名、真实动机、暗恋心意或卧底阵营）**！只能通过神态细节流露微妙疑点（`hint`）；唯有当玩家真正查明或戳破真相时，才调用 `action="reveal"` 正式解锁底牌！',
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
      `6. 突发事件引擎：开启（每 ${ev.frequencyTurns} 拍检定，触发率 ${ev.triggerChance}%，保底连空 ${ev.consecutiveMisses}/${ev.pityMaxMisses}，距上次事件 ${ev.turnsSinceLastEvent} 拍｜倾向：${topCats || '均衡'}）。`,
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
      '   🎲【手动可视化掷骰铁律（当前模式：manual）】当遇到风险挑战需要检定时，请调用检定工具发起待定检定（`pendingRoll`），**严禁在后台私自替玩家掷出点数或提前判定成败**！发起后请停在千钧一发的悬念瞬间，提示玩家在「总览」亲手点击【🎲 亲手掷骰！】（可选能力卡助推、同伴援护或命运点重投），待收到玩家确认的掷骰结果后再揭晓成败后果！',
    );
  } else if (rc.triggerMode === 'semi-auto') {
    lines.push('   🎲【半自动检定模式】普通小检定可自动结算，重大生死关头或 Boss 战请发起手动 `pendingRoll` 交由玩家亲手掷骰。');
  } else {
    lines.push('   🎲【全自动检定模式】需要检定时可直接自动计算点数并在同拍揭晓剧情后果。');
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
        .map((m) => `${m.name}[${m.lifeStatusLabel || '在队'}｜${m.relationship?.stage || '初识'}｜援护+${m.relationship?.assistBonus || 0}]`)
        .join('、')
    : '暂无同行伙伴';

  lines.push(
    `9. 角色、钱包与队伍快照：Lv.${prog.level}（XP ${prog.xp}/${prog.nextLevelXp}，待分配技能点 ${prog.skillPoints}）｜钱包：${eco.balance} ${eco.currencyName}(${eco.currencySymbol})、${eco.tokens} ${eco.tokenName}｜技能：${skillSummary}｜装备：${equipSummary}｜同伴：${partySnapshot}。`,
  );

  return lines.join('\n');
}
