/**
 * 跑团台 v2.1 · 三位一体深度玩法引擎：
 * 1. 3,960+ 角色初始特质词条引擎（126 条精编招牌词条 + 24×16×10 组合词条矩阵 = 3,966 独立可玩词条）
 * 2. 12 经典狼人杀心理博弈身份与技能联动引擎（预言家/女巫/猎人/守卫/骑士/白痴/摄梦人/守墓人/丘比特/狼王/隐狼/混血儿）
 * 3. 统一检定时机（行动前/交锋中/行动后）与 54 张完整扑克比手牌对决引擎（含换牌博弈与 10 阶牌型）
 *
 * 100% 纯 ES Module（零外部依赖、零 Node 专属内置模块），可同时在 Node.js、浏览器、桌面端与 Android WebView 运行。
 */

/* -------------------------------------------------------------------------- */
/* 0. 通用纯函数工具                                                            */
/* -------------------------------------------------------------------------- */

function defaultRng() {
  const cryptoObj = typeof globalThis !== 'undefined' ? globalThis.crypto : null;
  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    cryptoObj.getRandomValues(buf);
    return buf[0] / 4294967296;
  }
  return Math.random();
}

function safeRandom(rng = defaultRng) {
  const fn = typeof rng === 'function' ? rng : defaultRng;
  const raw = Number(fn());
  if (!Number.isFinite(raw) || raw < 0) return 0;
  if (raw >= 1) return 0.999999999999;
  return raw;
}

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function nowIso() {
  return new Date().toISOString();
}

function makeUid(prefix = 'tw', rng = defaultRng) {
  const stamp = Date.now().toString(36).slice(-5);
  const rand = Math.floor(safeRandom(rng) * 1679616).toString(36).padStart(4, '0');
  return `${prefix}-${stamp}-${rand}`;
}

function shuffleArray(list, rng = defaultRng) {
  const arr = list.slice();
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(safeRandom(rng) * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function resolveActorEntry(state, actorQuery) {
  if (!state || typeof state !== 'object') {
    const err = new Error('state 必须是合法存档对象。');
    err.code = 'INVALID_STATE';
    throw err;
  }
  const needle = String(actorQuery || '').trim().toLowerCase();
  if (!needle) {
    const err = new Error('需要指定目标角色 ID 或姓名。');
    err.code = 'ACTOR_REQUIRED';
    throw err;
  }
  if (
    state.player
    && [
      'pc',
      'player',
      '主角',
      String(state.player.id || '').toLowerCase(),
      String(state.player.name || '').toLowerCase(),
    ].includes(needle)
  ) {
    return { actor: state.player, actorId: state.player.id || 'pc', isPlayer: true };
  }
  const pools = [
    ...(Array.isArray(state.party) ? state.party : []),
    ...(Array.isArray(state.npcs) ? state.npcs : []),
  ];
  for (const m of pools) {
    if (!m || typeof m !== 'object') continue;
    if (String(m.id || '').toLowerCase() === needle || String(m.name || '').toLowerCase() === needle) {
      return { actor: m, actorId: m.id || m.name, isPlayer: false };
    }
  }
  for (const m of pools) {
    if (!m || typeof m !== 'object') continue;
    const nm = String(m.name || '').toLowerCase();
    if (needle.length >= 2 && (nm.includes(needle) || needle.includes(nm))) {
      return { actor: m, actorId: m.id || m.name, isPlayer: false };
    }
  }
  const err = new Error(`找不到目标角色「${actorQuery}」。`);
  err.code = 'ACTOR_NOT_FOUND';
  throw err;
}

function getAllActors(state, includeNpcs = false) {
  const list = [];
  if (state && state.player && typeof state.player === 'object') {
    list.push({ actor: state.player, actorId: state.player.id || 'pc', isPlayer: true });
  }
  if (state && Array.isArray(state.party)) {
    for (const m of state.party) {
      if (m && typeof m === 'object') {
        list.push({ actor: m, actorId: m.id || m.name || 'ally', isPlayer: false });
      }
    }
  }
  if (includeNpcs && state && Array.isArray(state.npcs)) {
    for (const n of state.npcs) {
      if (n && typeof n === 'object') {
        list.push({ actor: n, actorId: n.id || n.name || 'npc', isPlayer: false });
      }
    }
  }
  return list;
}

function appendStateLog(state, kind, title, text) {
  if (!state || typeof state !== 'object') return;
  if (!Array.isArray(state.log)) state.log = [];
  const nextSeq = state.log.reduce((m, item) => Math.max(m, Number(item && item.seq) || 0), 0) + 1;
  state.log.push({
    seq: nextSeq,
    kind,
    title,
    text,
    time: nowIso(),
  });
}

/* -------------------------------------------------------------------------- */
/* 1. 3,960+ 角色初始特质词条引擎 (CURATED_SIGNATURE_TRAITS + TRAIT_MATRIX)    */
/* -------------------------------------------------------------------------- */

export const TRAIT_CATEGORIES = Object.freeze({
  bond: { id: 'bond', label: '羁绊关系', icon: '💞', desc: '影响信赖、好感底线、援护默契、背叛免疫与情感修罗场' },
  origin: { id: 'origin', label: '出身背景', icon: '🏛️', desc: '来自门阀、旧组织、异界流亡或特殊血脉的先天资本与社会身份' },
  psychology: { id: 'psychology', label: '心理博弈', icon: '🎭', desc: '左右微表情识破、验真加成、反验真防线与伪装欺瞒张力' },
  fortune: { id: 'fortune', label: '检定赌运', icon: '🃏', desc: '强化掷骰检定、扑克换牌、暴击阈值与命运重投气运' },
  economy: { id: 'economy', label: '商道财源', icon: '💰', desc: '带来初始资金、商店折扣、黑市刷新冷却缩减与稀缺渠道' },
  combat: { id: 'combat', label: '战斗生存', icon: '⚔️', desc: '提升体魄灵力、险境单挑、绝地保命与致命伤害豁免' },
  destiny: { id: 'destiny', label: '宿命奇遇', icon: '✨', desc: '改写剧情奇遇倾向、引动终局因果线与罕世奇遇' },
  werewolf_role: { id: 'werewolf_role', label: '狼人神职天赋', icon: '🐺', desc: '将 12 经典狼人杀神职/潜伏身份直接绑定为角色初始天赋技能' },
  event_trigger: { id: 'event_trigger', label: '专属事件体质', icon: '🎲', desc: '自带专属剧情事件种子，在冒险途中持续触发宿敌悬赏、遗产、桃花劫等个性化事件' },
});

export const TRAIT_RARITIES = Object.freeze({
  common: { id: 'common', label: '普通', weight: 42, color: '#94a3b8' },
  rare: { id: 'rare', label: '精良', weight: 30, color: '#38bdf8' },
  epic: { id: 'epic', label: '史诗', weight: 16, color: '#c084fc' },
  legendary: { id: 'legendary', label: '传说', weight: 7, color: '#fbbf24' },
  mythic: { id: 'mythic', label: '神话', weight: 2, color: '#f43f5e' },
  cursed: { id: 'cursed', label: '诡谲', weight: 3, color: '#a855f7' },
});

function mkTrait(id, name, category, rarity, icon, summary, effects, storyHook, badge, eventTrigger = null) {
  const cat = TRAIT_CATEGORIES[category] || TRAIT_CATEGORIES.destiny;
  const rar = TRAIT_RARITIES[rarity] || TRAIT_RARITIES.common;
  const base = {
    id,
    name,
    category: cat.id,
    categoryLabel: cat.label,
    rarity: rar.id,
    rarityLabel: rar.label,
    icon: icon || cat.icon,
    badge: badge || `${icon || cat.icon} ${name}`,
    summary,
    effects: Object.freeze({ ...(effects || {}) }),
    storyHook,
    curated: true,
  };
  if (eventTrigger && typeof eventTrigger === 'object') {
    base.eventTrigger = Object.freeze({
      ...(eventTrigger.everyTurns ? { everyTurns: eventTrigger.everyTurns } : {}),
      ...(eventTrigger.triggerCondition ? { triggerCondition: eventTrigger.triggerCondition } : {}),
      eventSeed: Object.freeze({ ...(eventTrigger.eventSeed || {}) }),
    });
  }
  return Object.freeze(base);
}

export const CURATED_SIGNATURE_TRAITS = Object.freeze([
  // ==================== A. 羁绊关系 bond (18) ====================
  mkTrait(
    'life-and-death-bond',
    '生死相依',
    'bond',
    'mythic',
    '💞',
    '信赖锁死 100、好感保底 85，人物卡零保留全开放，免疫一切背叛与验真门槛，协同检定 +2，危难时刻可触发同生共死替挡。',
    {
      trustFloor: 100,
      affinityFloor: 85,
      bypassTrustLock: true,
      immuneToBetrayal: true,
      skipVerificationNeeded: true,
      assistBonus: 2,
      sharedFateSacrifice: true,
    },
    '无论陷入何种迷雾与绝境，你们早已将后背与性命毫无保留地交付彼此，绝不猜忌，亦绝不背叛。',
    '💞 生死相依 · 免验真无保留',
  ),
  mkTrait(
    'childhood-sweethearts',
    '青梅竹马',
    'bond',
    'legendary',
    '🌸',
    '自幼相伴的默契，好感保底 70、信赖保底 75，援护检定 +2，跳过初识试探直接进入熟稔羁绊。',
    { trustFloor: 75, affinityFloor: 70, assistBonus: 2 },
    '彼此一个眼神就能读懂未出口的潜台词，总能在险境中想起童年共同许下的旧约。',
  ),
  mkTrait(
    'blood-oath-allies',
    '过命之交',
    'bond',
    'epic',
    '🩸',
    '曾共历九死一生的铁血战友，信赖保底 80，彻底免疫背叛，关键合击援护 +1。',
    { trustFloor: 80, immuneToBetrayal: true, assistBonus: 1 },
    '曾在绝境里互相背着对方杀出血路，再厚的迷雾也无法动摇这份血盟信赖。',
  ),
  mkTrait(
    'soul-twins',
    '命运双生',
    'bond',
    'mythic',
    '🔮',
    '灵魂频率天然共振，信赖保底 95、好感保底 80，跳过信赖锁与验真门槛，共享生死誓约且检定 +1。',
    {
      trustFloor: 95,
      affinityFloor: 80,
      bypassTrustLock: true,
      skipVerificationNeeded: true,
      sharedFateSacrifice: true,
      assistBonus: 2,
      rollBonus: 1,
    },
    '仿佛两枚严丝合缝的宿命残片，哪怕隔着人群也能感知对方心跳与危机。',
    '🔮 命运双生 · 灵魂共振',
  ),
  mkTrait(
    'fated-rivals',
    '相爱相杀',
    'bond',
    'epic',
    '⚡',
    '亦敌亦友的炽烈羁绊，好感保底 45，正面交锋检定 +1、验真洞察 +1，自带 +2 反验真气场。',
    { affinityFloor: 45, rollBonus: 1, verifyBonus: 1, antiVerifyDc: 2 },
    '嘴上从不认输、处处针锋相对，可当外敌逼近时却第一个挡在你身前。',
  ),
  mkTrait(
    'secret-crush-tsundere',
    '口是心非的偏爱',
    'bond',
    'rare',
    '💢',
    '嘴硬心软的隐秘偏爱，好感保底 60，援护 +1，但在表露真意前自带 +2 反验真防线。',
    { affinityFloor: 60, assistBonus: 1, antiVerifyDc: 2 },
    '一边冷哼着「才不是为了帮你」，一边早已把最好的补给悄悄塞进你的行囊。',
  ),
  mkTrait(
    'shuraba-magnet',
    '修罗场磁铁',
    'bond',
    'epic',
    '🔥',
    '极易引燃多位同伴争风吃醋的微妙张力，好感保底 50，修罗场剧情权重显著提升，援护 +1。',
    { affinityFloor: 50, shurabaTriggerBonus: 2, assistBonus: 1 },
    '每次营地休整或递交信物，四周总会同时投来数道意味深长的炙热视线。',
  ),
  mkTrait(
    'sworn-protector',
    '誓约骑士盾',
    'bond',
    'legendary',
    '🛡️',
    '以性命起誓守护挚友或挚爱，信赖保底 90、免疫背叛、跳过信赖锁，生命上限 +2 且援护 +2。',
    { trustFloor: 90, immuneToBetrayal: true, bypassTrustLock: true, assistBonus: 2, hpBonus: 2 },
    '只要你尚在风暴中心，他的盾牌与脊梁就绝不会后退半步。',
  ),
  mkTrait(
    'mentor-legacy',
    '师徒薪火',
    'bond',
    'rare',
    '📜',
    '亦师亦友的传承情谊，信赖保底 65，关键指点使协同检定 +1、验真 +1。',
    { trustFloor: 65, assistBonus: 1, verifyBonus: 1 },
    '一句轻描淡写的提点，往往能让你在千钧一发之际顿悟破局招式。',
  ),
  mkTrait(
    'debt-of-gratitude',
    '救命之恩',
    'bond',
    'rare',
    '🕊️',
    '铭记昔日相救之恩，信赖保底 70、免疫背叛，愿意在关键回合倾囊相助。',
    { trustFloor: 70, immuneToBetrayal: true, assistBonus: 1 },
    '曾受过你一饭或一命之恩，这份人情早已刻进骨髓。',
  ),
  mkTrait(
    'star-crossed-lovers',
    '宿命红线牵',
    'bond',
    'legendary',
    '🎀',
    '天定良缘的强烈吸引，好感保底 78、信赖保底 72，附带丘比特羁绊天赋与援护 +2。',
    { affinityFloor: 78, trustFloor: 72, assistBonus: 2, sharedFateSacrifice: true },
    '即便阵营与世界规则试图拆散彼此，命运红线仍会一次次将你们拉回身畔。',
  ),
  mkTrait(
    'campfire-confidant',
    '夜话知己',
    'bond',
    'common',
    '🔥',
    '擅长在休整时倾听心事，好感保底 38、信赖保底 45，营地互动更容易揭开往事。',
    { affinityFloor: 38, trustFloor: 45, assistBonus: 1 },
    '炉火微明时，他总能用一杯热饮让你卸下整日的防备。',
  ),
  mkTrait(
    'protective-older-sibling',
    '长辈式护短',
    'bond',
    'rare',
    '☂️',
    '对己方小队极为护短，信赖保底 68、免疫背叛，遭遇刁难时援护 +1。',
    { trustFloor: 68, immuneToBetrayal: true, assistBonus: 1 },
    '外人休想动自家队员一根毫毛，真要算账也只准自己关起门来说。',
  ),
  mkTrait(
    'unspoken-tacit',
    '无声默契',
    'bond',
    'common',
    '🤝',
    '无需多言即可完成战术呼应，信赖保底 50，协同检定 +1。',
    { trustFloor: 50, assistBonus: 1 },
    '哪怕身处静音潜行状态，一个手势便足以完成精准夹击。',
  ),
  mkTrait(
    'obsessive-devotion',
    '偏执深情',
    'bond',
    'cursed',
    '🥀',
    '近乎炽烈到失控的独占爱意：好感保底 82、援护 +2、绝不背叛你，但极易引发吃醋修罗场与对他人猜疑。',
    { affinityFloor: 82, immuneToBetrayal: true, assistBonus: 2, shurabaTriggerBonus: 3, antiVerifyDc: 2 },
    '目光几乎片刻不离你左右，任何试图靠近你的外人都会感受到刺骨寒意。',
  ),
  mkTrait(
    'contracted-familiar',
    '灵魂契约侍从',
    'bond',
    'epic',
    '⛓️',
    '以古老主仆或共生契约相连，信赖保底 88、跳过信赖锁与验真，免疫背叛。',
    { trustFloor: 88, bypassTrustLock: true, skipVerificationNeeded: true, immuneToBetrayal: true, assistBonus: 1 },
    '契约纹章在手背隐隐发烫，你的安危高于其自身一切得失。',
  ),
  mkTrait(
    'lost-reunion',
    '久别重逢故人',
    'bond',
    'rare',
    '🌙',
    '失散多年后的奇迹重逢，好感保底 55、信赖保底 60，藏着等待续写的旧日篇章。',
    { affinityFloor: 55, trustFloor: 60, assistBonus: 1 },
    '当年未及说出口的告别，如今终于在新的风暴里迎来了重逢。',
  ),
  mkTrait(
    'gentle-peacemaker',
    '端水大师',
    'bond',
    'common',
    '⚖️',
    '极善调和队内紧张情绪，在修罗场与分歧抉择中降低冲突代价，援护 +1。',
    { trustFloor: 45, assistBonus: 1 },
    '三言两语便能化解剑拔弩张的微妙空气，让全队重新凝为一股绳。',
  ),

  // ==================== B. 出身背景 origin (18) ====================
  mkTrait(
    'fallen-aristocrat',
    '没落贵族遗脉',
    'origin',
    'rare',
    '👑',
    '虽家道中落仍保留礼仪教养与旧日人脉，初始资金 +45，社交谈判检定 +1。',
    { goldBonus: 45, rollBonus: 1 },
    '袖口磨损的家族纹章，在上流宴会或黑市古董商眼中依旧分量十足。',
  ),
  mkTrait(
    'guild-heir',
    '秘社继承人',
    'origin',
    'epic',
    '🏛️',
    '隐秘结社核心嫡传，初始资金 +80、商店 9 折，查验密闻时洞察 +1。',
    { goldBonus: 80, shopDiscountDelta: -0.1, verifyBonus: 1 },
    '只需亮出指环内侧的刻痕，各地暗桩便会为你敞开偏门。',
  ),
  mkTrait(
    'street-urchin-king',
    '贫民窟情报王',
    'origin',
    'rare',
    '🗝️',
    '从小在市井暗巷摸爬滚打，验真 +1、反验真 +2，黑市刷新冷却 -1 回合。',
    { verifyBonus: 1, antiVerifyDc: 2, cooldownDelta: -1 },
    '没有一条流言能瞒过你在街头巷尾织就的耳目网。',
  ),
  mkTrait(
    'exiled-general',
    '流亡铁血名将',
    'origin',
    'epic',
    '🎖️',
    '曾统领精锐的落魄将才，生命上限 +3，危局指挥与正面检定 +1、援护 +1。',
    { hpBonus: 3, rollBonus: 1, assistBonus: 1 },
    '哪怕身着布衣，抬眼扫视战场的刹那仍能令宵小胆寒。',
  ),
  mkTrait(
    'forbidden-archive-keeper',
    '禁书馆守秘人',
    'origin',
    'legendary',
    '📚',
    '熟读世间被抹去的禁忌典籍，精力上限 +2、验真洞察 +2、检定 +1。',
    { qiBonus: 2, verifyBonus: 2, rollBonus: 1 },
    '旁人眼中的未知异象，在你脑海的藏书目录里或许早有批注。',
  ),
  mkTrait(
    'apothecary-heir',
    '秘药世家传人',
    'origin',
    'epic',
    '🧪',
    '精通毒理与救命秘药，精力上限 +1、生命上限 +1，天生亲和狼人杀【女巫】身份。',
    { hpBonus: 1, qiBonus: 1, socialRoleGrant: 'witch' },
    '腰间总是备着两只颜色截然不同的琉璃小瓶，一瓶生机，一瓶断魂。',
  ),
  mkTrait(
    'oracle-bloodline',
    '先知灵视血脉',
    'origin',
    'legendary',
    '🔮',
    '天生能窥见阵营气场与灵光虚实，验真 +2，天生亲和狼人杀【预言家】身份。',
    { verifyBonus: 2, qiBonus: 1, socialRoleGrant: 'seer' },
    '你的双瞳常在月色下泛起微芒，谎言在你眼前会化作扭曲的雾影。',
  ),
  mkTrait(
    'moon-knight-vow',
    '银月骑士团旧部',
    'origin',
    'epic',
    '⚔️',
    '恪守公开决斗荣誉的铁血骑士，生命上限 +2、检定 +1，天生亲和【骑士】身份。',
    { hpBonus: 2, rollBonus: 1, socialRoleGrant: 'knight' },
    '不屑背后暗算，一旦拔剑亮明身份，便要在众目睽睽下决出生死真伪。',
  ),
  mkTrait(
    'shadow-sentinel',
    '暗夜御林守卫',
    'origin',
    'rare',
    '🛡️',
    '曾护卫要员的隐秘盾卫，生命上限 +2、援护 +1，天生亲和【守卫】身份。',
    { hpBonus: 2, assistBonus: 1, socialRoleGrant: 'guard' },
    '习惯在众人入眠后静立阴影，替最重要的人挡下无声袭来的冷刃。',
  ),
  mkTrait(
    'red-thread-weaver',
    '红线织命师',
    'origin',
    'epic',
    '💘',
    '司掌姻缘与羁绊丝线的秘术传人，好感保底 55，天生亲和【丘比特】身份。',
    { affinityFloor: 55, assistBonus: 1, socialRoleGrant: 'cupid' },
    '指尖缠绕着常人不可见的绯红丝线，轻轻一系便可令两人命运休戚与共。',
  ),
  mkTrait(
    'wandering-chef',
    '深夜食堂主理人',
    'origin',
    'common',
    '🍜',
    '一手抚慰灵魂的好厨艺，好感保底 35、生命上限 +1，营地休整更容易拉满好感。',
    { affinityFloor: 35, hpBonus: 1 },
    '世间没有一碗热汤解不开的心结，如果有，那就再加一盘秘制小菜。',
  ),
  mkTrait(
    'clockwork-artisan',
    '发条工坊奇匠',
    'origin',
    'rare',
    '⚙️',
    '精通机关与精密改装，商店享受 92 折优惠，巧手/工程检定常驻 +1。',
    { shopDiscountDelta: -0.08, rollBonus: 1 },
    '任何看似密不透风的锁芯与装置，在你眼里都只是会唱歌的齿轮。',
  ),
  mkTrait(
    'coroner-guild',
    '提灯验尸官',
    'origin',
    'rare',
    '🕯️',
    '与亡者遗痕打交道的冷静行家，验真 +2，天生亲和【守墓人】身份。',
    { verifyBonus: 2, socialRoleGrant: 'gravekeeper' },
    '活人会撒谎，但残留在亡者衣襟与伤口上的痕迹永远诚实。',
  ),
  mkTrait(
    'cyber-drifter',
    '义体边缘浪客',
    'origin',
    'common',
    '🦾',
    '适应高压都市丛林的改造游侠，生命上限 +1、精力上限 +1。',
    { hpBonus: 1, qiBonus: 1 },
    '义眼闪过一行行冰冷的数据流，你早已习惯在霓虹暗巷里独当一面。',
  ),
  mkTrait(
    'sect-outer-prodigy',
    '仙门藏锋真传',
    'origin',
    'epic',
    '🗡️',
    '深藏不露的宗门异才，精力上限 +3、检定 +1、反验真 +2。',
    { qiBonus: 3, rollBonus: 1, antiVerifyDc: 2 },
    '平日收敛锋芒如寻常弟子，唯有绝境亮剑方惊动四座。',
  ),
  mkTrait(
    'amnesiac-vessel',
    '失忆宿命载体',
    'origin',
    'cursed',
    '🌫️',
    '记忆空白却背负惊人潜能：反验真 +3、命运重投 +1，但过往真相隐藏巨大危机。',
    { antiVerifyDc: 3, fateRerollBonus: 1, qiBonus: 1 },
    '每当触碰古老遗物，脑海便会闪过不属于今生的破碎低语。',
  ),
  mkTrait(
    'royal-courier',
    '御前密使',
    'origin',
    'common',
    '📨',
    '熟悉各地驿站与暗道，初始资金 +30、商店冷却 -1 回合。',
    { goldBonus: 30, cooldownDelta: -1 },
    '无论宵禁多严，你总能找到一条绕过关卡的捷径。',
  ),
  mkTrait(
    'cursed-blood-heir',
    '禁忌血裔',
    'origin',
    'cursed',
    '🩸',
    '流淌着被世界排斥的异种血脉：检定 +2、生命上限 +2，但更容易招致猜忌与反噬。',
    { rollBonus: 2, hpBonus: 2, antiVerifyDc: 2 },
    '血脉沸腾时赐予你超凡伟力，却也让四周的警钟隐隐作响。',
  ),

  // ==================== C. 心理博弈 psychology (18) ====================
  mkTrait(
    'master-detective',
    '微表情神探',
    'psychology',
    'legendary',
    '🔍',
    '对眼神闪躲、语调迟疑与指尖微颤了如指掌：验真洞察 +3，常规调查检定 +1。',
    { verifyBonus: 3, rollBonus: 1 },
    '任何精心排练的托词，在你抽丝剥茧的注视下都会在三秒内露出破绽。',
  ),
  mkTrait(
    'mind-reader',
    '读心术士',
    'psychology',
    'mythic',
    '🧠',
    '直抵潜意识表层的惊世灵觉：验真 +3，且每幕获得 1 次免费免冷却验真特权！',
    { verifyBonus: 3, freeVerifyPerAct: 1, skipVerifyCooldown: true },
    '哪怕对方一言不发，心底翻涌的杀意或愧疚也如潮水般映入你脑海。',
    '🧠 读心术士 · 每幕免冷却验真',
  ),
  mkTrait(
    'poker-face',
    '扑克脸',
    'psychology',
    'rare',
    '🗿',
    '喜怒不形于色的铁壁心防：对手试图验真或读心时难度 DC +4！',
    { antiVerifyDc: 4 },
    '哪怕底牌早已翻天覆地，你的眉梢与呼吸节奏依旧纹丝不动。',
  ),
  mkTrait(
    'smiling-backstabber',
    '笑面藏刀',
    'psychology',
    'cursed',
    '🎭',
    '表面春风化雨、好感保底 65，实则自带极强伪装（反验真 DC +5、欺瞒 +3）与高危背刺触发！',
    { affinityFloor: 65, antiVerifyDc: 5, deceptionBonus: 3, betrayalRisk: true, highDisguise: true },
    '笑得越温柔体贴，藏在袖底的匕首就磨得越锋利——切忌只凭表象轻信。',
    '🎭 笑面藏刀 · 高危伪装',
  ),
  mkTrait(
    'cold-interrogator',
    '冷面审讯官',
    'psychology',
    'epic',
    '⚖️',
    '擅长以沉默与心理落差击溃防线：验真 +2、威慑与对抗检定 +1。',
    { verifyBonus: 2, rollBonus: 1 },
    '无需动刑，仅凭三句精准戳中软肋的追问便能让伪装者阵脚大乱。',
  ),
  mkTrait(
    'empathic-mirror',
    '共情之镜',
    'psychology',
    'rare',
    '🪞',
    '能精准映照他人情绪波动：验真 +2、好感保底 35。',
    { verifyBonus: 2, affinityFloor: 35 },
    '因为真心懂得对方的痛处，所以总能比旁人更早听出话里的颤音。',
  ),
  mkTrait(
    'double-agent-training',
    '双面间谍素养',
    'psychology',
    'epic',
    '🕶️',
    '历经反审讯特训：反验真 DC +5、欺瞒 +2，同时自身验真 +1。',
    { antiVerifyDc: 5, deceptionBonus: 2, verifyBonus: 1, highDisguise: true },
    '你甚至能先骗过自己的心跳，再骗过最精明的测谎师。',
  ),
  mkTrait(
    'truth-serum-instinct',
    '测谎直觉',
    'psychology',
    'common',
    '👁️',
    '对逻辑矛盾极其敏感：验真洞察 +1。',
    { verifyBonus: 1 },
    '只要前后两次措辞相差一个字，你便能敏锐揪出猫腻。',
  ),
  mkTrait(
    'silver-tongued-actor',
    '千面戏骨',
    'psychology',
    'epic',
    '🎪',
    '瞬间切入任意人设毫无破绽：反验真 DC +4、欺瞒 +2、检定 +1。',
    { antiVerifyDc: 4, deceptionBonus: 2, rollBonus: 1 },
    '落泪、惊恐、愤怒皆可信手拈来，世人分不清哪一张才是你的真容。',
  ),
  mkTrait(
    'gaslight-weaver',
    '迷雾诱导者',
    'psychology',
    'cursed',
    '🌀',
    '擅长反向植入怀疑：反验真 DC +4、欺瞒 +3，但过度操弄容易反噬自身信赖。',
    { antiVerifyDc: 4, deceptionBonus: 3, betrayalRisk: true },
    '只需轻飘飘抛出一句半真半假的暗示，整支队伍便会开始彼此猜忌。',
  ),
  mkTrait(
    'iron-nerves',
    '泰山崩前不变色',
    'psychology',
    'rare',
    '🧊',
    '极端高压下依然保持绝对冷静：反验真 DC +3、检定 +1。',
    { antiVerifyDc: 3, rollBonus: 1 },
    '哪怕枪口抵住额头，你的脉搏也不会多跳半拍。',
  ),
  mkTrait(
    'sharp-listener',
    '顺风耳细听',
    'psychology',
    'common',
    '👂',
    '能从嘈杂背景中捕捉窃窃私语与声调异样：验真 +1。',
    { verifyBonus: 1 },
    '隔着半间大厅的屏风，你依然听清了那句压低嗓音的密谋。',
  ),
  mkTrait(
    'bluff-master',
    '心理诈唬专家',
    'psychology',
    'rare',
    '🃏',
    '极擅在牌桌与谈判桌上以弱胜强：扑克可换 1 张牌，反验真 DC +2。',
    { pokerSwaps: 1, antiVerifyDc: 2 },
    '哪怕手里只有一对杂牌，你的眼神也能让对手以为你握着同花顺。',
  ),
  mkTrait(
    'paranoid-sentinel',
    '多疑哨兵',
    'psychology',
    'common',
    '🔦',
    '从不轻信任何巧合：验真 +2，但自身反验真 DC +1（较难敞开心扉）。',
    { verifyBonus: 2, antiVerifyDc: 1 },
    '进门前先看退路，落座前先查杯沿，小心驶得万年船。',
  ),
  mkTrait(
    'soul-confessor',
    '忏悔室倾听者',
    'psychology',
    'epic',
    '🕯️',
    '令人不自觉吐露秘密的神秘亲和力：验真 +2、好感保底 40，每幕首次验真无冷却。',
    { verifyBonus: 2, affinityFloor: 40, skipVerifyCooldown: true },
    '人们总觉得只要告诉你真相，胸口压着的巨石就能轻上一分。',
  ),
  mkTrait(
    'wolf-in-sheep',
    '披羊皮的潜狼',
    'psychology',
    'legendary',
    '🐺',
    '完美隐藏阵营气息：反验真 DC +6、欺瞒 +2，天生亲和【隐狼】身份！',
    { antiVerifyDc: 6, deceptionBonus: 2, highDisguise: true, socialRoleGrant: 'hidden_wolf' },
    '你在人群中看起来比任何人都无辜诚恳，连先知的初窥都难觅破绽。',
  ),
  mkTrait(
    'social-chameleon',
    '群像变色龙',
    'psychology',
    'rare',
    '🦎',
    '迅速模仿强势人物的立场与气场：反验真 DC +3，天生亲和【混血儿】身份。',
    { antiVerifyDc: 3, socialRoleGrant: 'mixed_blood' },
    '你不执着于既定阵营，只在暗中追随那位最令你折服的榜样。',
  ),
  mkTrait(
    'guileless-fool',
    '大智若愚',
    'psychology',
    'rare',
    '🤡',
    '以装傻充愣化解危机：反验真 DC +2、命运重投 +1，天生亲和【白痴】身份。',
    { antiVerifyDc: 2, fateRerollBonus: 1, socialRoleGrant: 'idiot' },
    '旁人总把你当成无关紧要的糊涂蛋，直到放逐表决那刻才恍然大悟。',
  ),

  // ==================== D. 检定赌运 fortune (18) ====================
  mkTrait(
    'poker-shark',
    '天选赌徒',
    'fortune',
    'legendary',
    '🃏',
    '牌桌与命运的绝对宠儿：比手牌检定可免费换 1 张牌，命运重投上限 +1，检定 +1！',
    { pokerSwaps: 1, fateRerollBonus: 1, rollBonus: 1 },
    '当所有人都在祈祷底牌翻盘时，你的指尖早已捻住了那张改命王牌。',
    '🃏 天选赌徒 · 换牌+重投',
  ),
  mkTrait(
    'lucky-star',
    '天命锦鲤',
    'fortune',
    'legendary',
    '🌟',
    '走路都能捡到机缘的逆天气运：所有检定 +2、命运重投 +1、大成功范围拓宽 +1！',
    { rollBonus: 2, fateRerollBonus: 1, critRangeBonus: 1 },
    '流弹总在最后一寸擦肩而过，紧锁的宝箱偏偏留着半截钥匙。',
  ),
  mkTrait(
    'ace-up-sleeve',
    '袖中藏王牌',
    'fortune',
    'epic',
    '♠️',
    '扑克比手牌检定可换 2 张手牌，且自带 +2 反验真手法隐蔽。',
    { pokerSwaps: 2, antiVerifyDc: 2 },
    '谁说命运不能微调？只要手法够快，烂牌也能翻成同花顺。',
  ),
  mkTrait(
    'loaded-fate-dice',
    '灌铅宿命骰',
    'fortune',
    'cursed',
    '🎲',
    '以诡谲契约换取爆发气运：检定 +3、大成功范围 +1，但伴随高危反噬隐患。',
    { rollBonus: 3, critRangeBonus: 1, hpBonus: -1 },
    '每一次惊天逆转都在暗中标好了筹码，你敢不敢继续加注？',
  ),
  mkTrait(
    'coin-whisperer',
    '硬币双面师',
    'fortune',
    'rare',
    '🪙',
    '擅长硬币博弈与险中求胜：命运重投 +1、检定 +1。',
    { fateRerollBonus: 1, rollBonus: 1 },
    '硬币旋转在半空的半秒里，你仿佛已听见命运偏向你的轻响。',
  ),
  mkTrait(
    'clutch-miracle',
    '绝境翻盘手',
    'fortune',
    'epic',
    '💥',
    '越是危急时刻越能爆发奇迹：大成功范围 +2、命运重投 +1。',
    { critRangeBonus: 2, fateRerollBonus: 1 },
    '常规局里平平无奇，一旦只剩最后一口气却屡屡掷出逆天骰面。',
  ),
  mkTrait(
    'serendipity-walker',
    '奇遇漫步者',
    'fortune',
    'rare',
    '🍀',
    '总能误打误撞撞进隐藏秘境或游商摊位：检定 +1、初始资金 +35。',
    { rollBonus: 1, goldBonus: 35 },
    '哪怕迷了路，拐角处等着你的也往往是前人遗落的补给箱。',
  ),
  mkTrait(
    'joker-blessing',
    '大小王眷顾',
    'fortune',
    'mythic',
    '🃏',
    '受宿命双王偏爱：扑克比手牌可换 2 张牌、命运重投 +2、检定 +1！',
    { pokerSwaps: 2, fateRerollBonus: 2, rollBonus: 1 },
    '翻牌前牌背便隐约透出红黑王冠的微光，庄家见你也要皱眉。',
  ),
  mkTrait(
    'minor-clover',
    '四叶草护身',
    'fortune',
    'common',
    '☘️',
    '朴实而稳妥的好运气：检定 +1。',
    { rollBonus: 1 },
    '书签里夹着一株风干的四叶草，常在紧要关头替你多添一分胜算。',
  ),
  mkTrait(
    'card-counter',
    '记牌大师',
    'fortune',
    'rare',
    '🂡',
    '精准推算剩余牌堆概率：扑克比手牌可换 1 张牌，验真洞察 +1。',
    { pokerSwaps: 1, verifyBonus: 1 },
    '发到第三轮时，对手手里可能藏着什么牌型你已心知肚明。',
  ),
  mkTrait(
    'steady-hand',
    '稳健老手',
    'fortune',
    'common',
    '🎯',
    '极少在常规动作中失手：检定 +1，稳扎稳打。',
    { rollBonus: 1 },
    '不赌玄学，只靠千锤百炼的肌肉记忆稳稳过关。',
  ),
  mkTrait(
    'double-or-nothing',
    '孤注一掷',
    'fortune',
    'cursed',
    '🔥',
    '疯狂的梭哈气质：扑克换牌 +1、大成功范围 +2、初始资金 +60，但危机波动剧增。',
    { pokerSwaps: 1, critRangeBonus: 2, goldBonus: 60 },
    '要么满载而归，要么一无所有——平庸的结局从来不在你的词典里。',
  ),
  mkTrait(
    'fate-weaver-eye',
    '星轨窥运眼',
    'fortune',
    'epic',
    '🔭',
    '提前半息看见骰子落点：命运重投 +1、验真 +1、检定 +1。',
    { fateRerollBonus: 1, verifyBonus: 1, rollBonus: 1 },
    '你总能在灾难真正落下前，先一步把棋子挪开半寸。',
  ),
  mkTrait(
    'blessed-beginner',
    '新手光环',
    'fortune',
    'common',
    '🐣',
    '莫名其妙总能蒙对关键选项：命运重投 +1。',
    { fateRerollBonus: 1 },
    '连老练导师都看不懂你的操作，偏偏每次都能误打误撞大获全胜。',
  ),
  mkTrait(
    'karma-rebound',
    '否极泰来',
    'fortune',
    'rare',
    '☯️',
    '失利后必有厚报的气运循环：命运重投 +1、精力上限 +1。',
    { fateRerollBonus: 1, qiBonus: 1 },
    '每次吃瘪过后，下一幕总会出现双倍补偿的绝佳契机。',
  ),
  mkTrait(
    'roulette-dancer',
    '轮盘舞者',
    'fortune',
    'epic',
    '🎡',
    '在刀尖与转盘间从容起舞：大成功范围 +1、检定 +1、扑克换牌 +1。',
    { critRangeBonus: 1, rollBonus: 1, pokerSwaps: 1 },
    '左轮转盘咔哒作响的瞬间，你反倒露出了最惬意的微笑。',
  ),
  mkTrait(
    'omen-defier',
    '逆天改命人',
    'fortune',
    'legendary',
    '☄️',
    '专克厄运与绝望倒计时：命运重投 +2、检定 +1、大成功范围 +1。',
    { fateRerollBonus: 2, rollBonus: 1, critRangeBonus: 1 },
    '越是注定毁灭的剧本，越激起你亲手撕碎命运草稿的斗志。',
  ),
  mkTrait(
    'penny-luck',
    '幸运铜板',
    'fortune',
    'common',
    '🪙',
    '随身带着一枚摩挲发亮的旧硬币：初始资金 +25、检定 +1。',
    { goldBonus: 25, rollBonus: 1 },
    '拿不定主意时抛一抛它，结果往往意外靠谱。',
  ),

  // ==================== E. 商道财源 economy (18) ====================
  mkTrait(
    'shop-tycoon',
    '商业鬼才',
    'economy',
    'epic',
    '💼',
    '天生的议价与资本大师：商店常驻 8 折（-20%），且初始资金 +50%（+75 起步）！',
    { shopDiscountDelta: -0.2, goldBonusPct: 50, goldBonus: 75 },
    '哪怕是黑市里最铁石心肠的掌柜，聊上三句也会乖乖给你按批发价结算。',
    '💼 商业鬼才 · 商店8折+资金+50%',
  ),
  mkTrait(
    'black-market-vip',
    '黑市贵宾',
    'economy',
    'epic',
    '💳',
    '持有地下黑市金卡：商店刷新冷却 -2 回合，购物 9 折，并额外附赠 1 次免冷却刷新！',
    { cooldownDelta: -2, shopDiscountDelta: -0.1, extraRefreshCharge: 1 },
    '敲三长两短的暗门暗号，老板会直接从柜台底下端出不对外卖的压箱珍品。',
    '💳 黑市贵宾 · 冷却-2回合',
  ),
  mkTrait(
    'midas-touch',
    '点石成金手',
    'economy',
    'mythic',
    '👑',
    '泼天富贵随身相伴：商店 75 折、初始资金 +160、刷新冷却 -2 回合！',
    { shopDiscountDelta: -0.25, goldBonus: 160, goldBonusPct: 60, cooldownDelta: -2 },
    '别人为几枚筹码精打细算时，你已经在考虑要不要把整座拍卖行盘下来。',
  ),
  mkTrait(
    'shrewd-bargainer',
    '砍价小能手',
    'economy',
    'common',
    '🏷️',
    '精打细算从不吃亏：商店常驻 92 折。',
    { shopDiscountDelta: -0.08 },
    '「老板，这成色抹个零头不过分吧？」每次结账都能省下一笔补给费。',
  ),
  mkTrait(
    'smuggler-network',
    '走私渠道商',
    'economy',
    'rare',
    '📦',
    '掌握灰色补给线：商店刷新冷却 -1 回合、初始资金 +50、反验真 +1。',
    { cooldownDelta: -1, goldBonus: 50, antiVerifyDc: 1 },
    '哪怕全城戒严，你的货箱依然能准时出现在码头暗仓里。',
  ),
  mkTrait(
    'antique-appraiser',
    '金瞳鉴宝师',
    'economy',
    'rare',
    '💎',
    '一眼识破赝品与宝物真价：商店 9 折、验真 +1、初始资金 +40。',
    { shopDiscountDelta: -0.1, verifyBonus: 1, goldBonus: 40 },
    '别人当成废铜烂铁的旧物，转手到你手里就能卖出十倍天价。',
  ),
  mkTrait(
    'trust-fund-heir',
    '信托巨富少主',
    'economy',
    'legendary',
    '🏦',
    '背后有庞大财团兜底：初始资金 +200、商店 88 折！',
    { goldBonus: 200, shopDiscountDelta: -0.12 },
    '「能用预算解决的麻烦，就别让同伴去冒险。」',
  ),
  mkTrait(
    'pawnshop-boss',
    '典当行掌柜',
    'economy',
    'rare',
    '⚖️',
    '深谙以物易物与典当门道：商店 9 折、额外赠送 1 次补货刷新。',
    { shopDiscountDelta: -0.1, extraRefreshCharge: 1 },
    '世上没有卖不掉的筹码，只有还没遇到急用它的买家。',
  ),
  mkTrait(
    'caravan-patron',
    '商队大东家',
    'economy',
    'epic',
    '🐪',
    '游商见你必献珍品：商店刷新冷却 -2 回合、初始资金 +90。',
    { cooldownDelta: -2, goldBonus: 90 },
    '你的商队徽记就是通商路上的金字招牌，沿途补给源源不断。',
  ),
  mkTrait(
    'coupon-hoarder',
    '优惠券猎人',
    'economy',
    'common',
    '🎟️',
    '总能翻出过期前最后一张折扣券：商店 9 折。',
    { shopDiscountDelta: -0.1 },
    '兜里永远揣着一叠密密麻麻的抵扣券，连游商都要佩服你的耐心。',
  ),
  mkTrait(
    'bounty-broker',
    '赏金掮客',
    'economy',
    'rare',
    '📜',
    '擅长从悬赏与委托中榨出最高报酬：初始资金 +65、检定 +1。',
    { goldBonus: 65, rollBonus: 1 },
    '接单前先谈好加急费与危险津贴，是职业掮客的基本修养。',
  ),
  mkTrait(
    'cursed-greed-ledger',
    '贪婪黄金账本',
    'economy',
    'cursed',
    '📒',
    '诡异的生财黑契：初始资金 +180、商店 85 折，但易招惹贪婪觊觎与额外危机。',
    { goldBonus: 180, shopDiscountDelta: -0.15, antiVerifyDc: -1 },
    '账本上的数字越涨越快，暗处盯上你钱包的目光也越来越多。',
  ),
  mkTrait(
    'guild-supplier',
    '后勤军需官',
    'economy',
    'common',
    '🎒',
    '擅长统筹队伍物资：初始资金 +40、商店冷却 -1 回合。',
    { goldBonus: 40, cooldownDelta: -1 },
    '全队的干粮、弹药与伤药永远井井有条，从不断档。',
  ),
  mkTrait(
    'auction-whale',
    '拍卖场头号金主',
    'economy',
    'legendary',
    '🔨',
    '挥金如土的贵宾席常客：初始资金 +150、商店 82 折、刷新冷却 -1 回合。',
    { goldBonus: 150, shopDiscountDelta: -0.18, cooldownDelta: -1 },
    '只需轻轻举起号牌，压轴奇物便已稳稳收入囊中。',
  ),
  mkTrait(
    'alchemical-mint',
    '炼金造币秘术',
    'economy',
    'epic',
    '⚗️',
    '能将战利品残渣点化为通货：初始资金 +100、精力上限 +1。',
    { goldBonus: 100, qiBonus: 1 },
    '旁人眼里的废料边角，经你坩埚一炼便成闪亮通货。',
  ),
  mkTrait(
    'scavenger-eye',
    '拾荒寻宝眼',
    'economy',
    'common',
    '🔦',
    '绝不放过角落里的值钱碎银：初始资金 +30、验真 +1。',
    { goldBonus: 30, verifyBonus: 1 },
    '战场打扫完毕后，你总能从瓦砾缝里多摸出一笔意外横财。',
  ),
  mkTrait(
    'favor-banker',
    '人情债主',
    'economy',
    'rare',
    '🤝',
    '把恩情当成最稳健的货币投资：商店 9 折、好感保底 35、初始资金 +35。',
    { shopDiscountDelta: -0.1, affinityFloor: 35, goldBonus: 35 },
    '四海之内欠你人情的人数不胜数，关键时刻都能折现救场。',
  ),
  mkTrait(
    'tax-exempt-noble',
    '免税特许令',
    'economy',
    'common',
    '📜',
    '持有官方通商特许：商店 92 折、初始资金 +25。',
    { shopDiscountDelta: -0.08, goldBonus: 25 },
    '一纸盖着火漆的特许令，省去了无数关卡苛捐杂税。',
  ),

  // ==================== F. 战斗生存 combat (18) ====================
  mkTrait(
    'phoenix-spark',
    '不死鸟余烬',
    'combat',
    'mythic',
    '🔥',
    '胸口潜藏一缕不灭涅槃火种：每局豁免致命击杀 1 次（残血逆生），生命上限 +2！',
    { deathSaveOnce: true, resistFatal: 1, hpBonus: 2 },
    '当死神镰刀落下的刹那，赤金余烬自心口轰然燃起，将你从鬼门关硬生生拽回人间！',
    '🔥 不死鸟余烬 · 致命豁免×1',
  ),
  mkTrait(
    'lone-wolf',
    '孤狼独行',
    'combat',
    'rare',
    '🐺',
    '习惯独自直面群敌的凛冽气魄：常规检定 +2、单人行动加值 +2、反验真 +2。',
    { rollBonus: 2, soloBonus: 2, antiVerifyDc: 2 },
    '即便孤身陷入重围、无人支援，你的刀锋反而比平时更加精准狠辣。',
  ),
  mkTrait(
    'last-bullet-hunter',
    '临终猎手直觉',
    'combat',
    'epic',
    '🔫',
    '即便倒下也要拉敌手垫背：生命上限 +2、检定 +1，天生亲和【猎人】身份！',
    { hpBonus: 2, rollBonus: 1, socialRoleGrant: 'hunter' },
    '扳机永远扣着最后一颗刻名银弹——谁敢让你出局，就做好同归于尽的觉悟。',
  ),
  mkTrait(
    'apex-wolf-fang',
    '霜原狼王獠牙',
    'combat',
    'legendary',
    '🦷',
    '凶悍霸道的掠食者压迫：生命上限 +3、检定 +2，天生亲和【狼王】身份！',
    { hpBonus: 3, rollBonus: 2, socialRoleGrant: 'wolf_king' },
    '纵使身陷绝境，头狼临死前的反扑也足以咬断最傲慢敌人的咽喉。',
  ),
  mkTrait(
    'iron-body',
    '铜筋铁骨',
    'combat',
    'common',
    '💪',
    '皮糙肉厚极其抗揍：生命上限 +3。',
    { hpBonus: 3 },
    '寻常皮外伤在你眼里不过是挠痒痒，包扎两圈照样生龙活虎。',
  ),
  mkTrait(
    'blade-dancer',
    '寒芒剑舞者',
    'combat',
    'epic',
    '⚔️',
    '身法飘逸出剑如电：检定 +2、大成功范围 +1。',
    { rollBonus: 2, critRangeBonus: 1 },
    '剑锋尚未出鞘，寒气已先一步封住了对手所有闪避角度。',
  ),
  mkTrait(
    'battlefield-medic',
    '战地白衣圣手',
    'combat',
    'rare',
    '🩹',
    '炮火纷飞间亦能稳住伤员脉搏：生命上限 +1、精力上限 +2、援护 +1。',
    { hpBonus: 1, qiBonus: 2, assistBonus: 1 },
    '只要还有一口气在，你就绝不允许身边的同伴死在自己眼前。',
  ),
  mkTrait(
    'berserker-blood',
    '狂战沸血',
    'combat',
    'cursed',
    '🩸',
    '伤势越重攻势越狂暴：检定 +3、大成功范围 +1，但更容易深陷险境。',
    { rollBonus: 3, critRangeBonus: 1, hpBonus: 1 },
    '鲜血溅上眼角的那一刻，理智退场，唯有摧毁一切阻拦者的野性苏醒。',
  ),
  mkTrait(
    'shadow-step',
    '影步绝尘',
    'combat',
    'rare',
    '🌑',
    '来去无踪的暗夜身法：检定 +1、反验真 +2、单人行动加值 +1。',
    { rollBonus: 1, antiVerifyDc: 2, soloBonus: 1 },
    '灯光眨眼间，你已悄无声息出现在敌方警戒线的正后方。',
  ),
  mkTrait(
    'unyielding-will',
    '百折不挠',
    'combat',
    'rare',
    '🔥',
    '绝境中意志如钢：生命上限 +2、精力上限 +2。',
    { hpBonus: 2, qiBonus: 2 },
    '你可以被击倒十次，但第十一次站起来时眼神依然清亮如初。',
  ),
  mkTrait(
    'sniper-patience',
    '狙击手静息',
    'combat',
    'rare',
    '🎯',
    '极致的呼吸控制与一击必中：检定 +1、大成功范围 +1。',
    { rollBonus: 1, critRangeBonus: 1 },
    '风速、湿度、心跳间隙尽在掌握，扣动扳机便已定局。',
  ),
  mkTrait(
    'tactical-commander',
    '战场指挥官',
    'combat',
    'epic',
    '🧭',
    '洞悉全局站位与配合时机：援护 +2、信赖保底 55、检定 +1。',
    { assistBonus: 2, trustFloor: 55, rollBonus: 1 },
    '只需两声干脆利落的口令，各自为战的队员便能化作精密齿轮。',
  ),
  mkTrait(
    'venom-immune',
    '百毒不侵体',
    'combat',
    'epic',
    '🐍',
    '从小以百草奇毒淬体：生命上限 +2、致命豁免抵抗 +1。',
    { hpBonus: 2, resistFatal: 1 },
    '剧毒酒液入喉不过微苦，反而让你察觉了暗算者的拙劣把戏。',
  ),
  mkTrait(
    'quick-draw',
    '快枪先手',
    'combat',
    'common',
    '⚡',
    '拔械反应快人半拍：检定 +1。',
    { rollBonus: 1 },
    '冲突爆发的第一瞬，你的武器总比对手先一步指住要害。',
  ),
  mkTrait(
    'martial-ascetic',
    '苦修武痴',
    'combat',
    'common',
    '🥋',
    '日复一日打磨根基：生命上限 +2、精力上限 +1。',
    { hpBonus: 2, qiBonus: 1 },
    '不求花哨招式，一拳一脚皆有千钧沉稳之势。',
  ),
  mkTrait(
    'aegis-barrier',
    '灵能壁垒',
    'combat',
    'epic',
    '🔷',
    '周身常驻无形护盾：生命上限 +2、精力上限 +3。',
    { hpBonus: 2, qiBonus: 3 },
    '突袭袭来时，一层淡蓝涟漪在身前自行张开，卸去大半冲击。',
  ),
  mkTrait(
    'wilderness-survivor',
    '荒野求生专家',
    'combat',
    'common',
    '🏕️',
    '在任何险地都能活下来：生命上限 +1、单人行动加值 +1。',
    { hpBonus: 1, soloBonus: 1 },
    '辨草木、寻水源、避野兽，恶劣环境反而是你的天然主场。',
  ),
  mkTrait(
    'glass-cannon-genius',
    '焚命奇才',
    'combat',
    'cursed',
    '☄️',
    '以单薄体魄换取惊世锋芒：检定 +3、精力上限 +3、大成功范围 +1，但生命上限 -2。',
    { rollBonus: 3, qiBonus: 3, critRangeBonus: 1, hpBonus: -2 },
    '每一次全力出手都璀璨如流星，只是绝不能让敌人近身半步。',
  ),

  // ==================== G. 宿命奇遇 destiny (18) ====================
  mkTrait(
    'dream-walker-seal',
    '摄梦织境印',
    'destiny',
    'epic',
    '🌙',
    '能在沉睡与清醒的夹缝护佑他人：精力上限 +2、援护 +1，天生亲和【摄梦人】身份！',
    { qiBonus: 2, assistBonus: 1, socialRoleGrant: 'dreamweaver' },
    '每当夜色沉降，你便化作提灯引路者，将挚友护入无风无浪的安宁梦乡。',
  ),
  mkTrait(
    'time-looper-dejavu',
    '轮回既视感',
    'destiny',
    'mythic',
    '⏳',
    '仿佛曾无数次走过同一条悲剧时间线：命运重投 +2、验真 +2、大成功范围 +1！',
    { fateRerollBonus: 2, verifyBonus: 2, critRangeBonus: 1 },
    '「等等——这一幕我见过，三秒后那扇门会炸开！」你早已背熟了死亡的脚本。',
  ),
  mkTrait(
    'world-protagonist-halo',
    '位面气运之子',
    'destiny',
    'mythic',
    '☀️',
    '整个世界意志隐隐偏爱的传奇命格：检定 +2、命运重投 +1、初始资金 +80、生命 +2、精力 +2！',
    { rollBonus: 2, fateRerollBonus: 1, goldBonus: 80, hpBonus: 2, qiBonus: 2 },
    '危机总会恰好化作垫脚石，传奇的故事线正围绕着你缓缓合拢。',
  ),
  mkTrait(
    'transmigrator-notes',
    '穿越者备忘录',
    'destiny',
    'legendary',
    '📓',
    '脑中留存着似曾相识的异界常识与剧本直觉：验真 +2、检定 +1、命运重投 +1。',
    { verifyBonus: 2, rollBonus: 1, fateRerollBonus: 1 },
    '别人还在摸索世界规则，你已隐约猜到了反派的底层套路。',
  ),
  mkTrait(
    'abyss-gazer',
    '凝视深渊者',
    'destiny',
    'cursed',
    '👁️',
    '直视不可名状真相而未疯：验真 +3、精力上限 +3、反验真 +2，但常引来终局注视。',
    { verifyBonus: 3, qiBonus: 3, antiVerifyDc: 2 },
    '当你凝视深渊时，深渊不仅回望了你，还悄悄递来了一张底牌。',
  ),
  mkTrait(
    'relic-resonator',
    '古物共鸣体',
    'destiny',
    'epic',
    '🏺',
    '沉睡的古代奇物总会对你主动发声：商店 9 折、精力上限 +2、检定 +1。',
    { shopDiscountDelta: -0.1, qiBonus: 2, rollBonus: 1 },
    '指尖轻触锈迹斑斑的残片，古老铭文便为你重新亮起。',
  ),
  mkTrait(
    'prophecy-breaker',
    '破谶逆命者',
    'destiny',
    'legendary',
    '⚡',
    '专门打破既定死局的异数：致命豁免抵抗 +1、命运重投 +1、检定 +1。',
    { resistFatal: 1, fateRerollBonus: 1, rollBonus: 1 },
    '石碑上刻着必败的预言，你却笑着在末尾添上了自己的名字。',
  ),
  mkTrait(
    'star-compass',
    '星海罗盘心',
    'destiny',
    'rare',
    '🧭',
    '冥冥中总能指向正确线索方向：验真 +1、检定 +1。',
    { verifyBonus: 1, rollBonus: 1 },
    '迷雾最浓处，心口那一缕微弱引力永远指向真相所在。',
  ),
  mkTrait(
    'spirit-whisperer',
    '万物聆音者',
    'destiny',
    'epic',
    '🍃',
    '风声、器灵与残影皆愿向你低语：验真 +2、精力上限 +2。',
    { verifyBonus: 2, qiBonus: 2 },
    '寂静走廊里的一缕穿堂风，或许正轻声吐露凶手离去的方向。',
  ),
  mkTrait(
    'karmic-mirror',
    '因果律之镜',
    'destiny',
    'legendary',
    '🪞',
    '善恶与背叛皆会即时回弹：免疫背叛、反验真 +3、验真 +2。',
    { immuneToBetrayal: true, antiVerifyDc: 3, verifyBonus: 2 },
    '凡对你挥出的冷箭，往往会在因果流转中先一步刺伤暗算者自己。',
  ),
  mkTrait(
    'wandering-omen',
    '风暴引雷针',
    'destiny',
    'cursed',
    '🌩️',
    '走到哪儿哪里就爆发大事件：检定 +2、初始资金 +60，极易卷入惊天反转！',
    { rollBonus: 2, goldBonus: 60 },
    '你只是想安安静静喝杯茶，结果整座城市的幕后黑手偏偏选在隔壁接头。',
  ),
  mkTrait(
    'celestial-debtor',
    '天道欠条持有者',
    'destiny',
    'epic',
    '📜',
    '不知为何命运似乎欠你一份人情：命运重投 +1、商店 9 折、初始资金 +50。',
    { fateRerollBonus: 1, shopDiscountDelta: -0.1, goldBonus: 50 },
    '每当濒临绝境，冥冥中总有一场恰到好处的巧合替你兑现利息。',
  ),
  mkTrait(
    'echo-of-heroes',
    '英灵余响',
    'destiny',
    'rare',
    '🏛️',
    '先贤英灵的微弱加护：生命上限 +1、精力上限 +1、援护 +1。',
    { hpBonus: 1, qiBonus: 1, assistBonus: 1 },
    '紧握兵刃的瞬间，仿佛有一双来自远古的沉稳大手与你并肩发力。',
  ),
  mkTrait(
    'moonlight-pilgrim',
    '月影朝圣者',
    'destiny',
    'common',
    '🌒',
    '夜幕降临时心神格外澄明：精力上限 +2。',
    { qiBonus: 2 },
    '越是月黑风高，你的思绪越是清澈如镜。',
  ),
  mkTrait(
    'dawn-herald',
    '破晓启明者',
    'destiny',
    'rare',
    '🌅',
    '驱散绝望阴霾的希望灯塔：信赖保底 55、援护 +1、检定 +1。',
    { trustFloor: 55, assistBonus: 1, rollBonus: 1 },
    '只要你还没放弃，再沉重的夜幕也挡不住天边第一缕微光。',
  ),
  mkTrait(
    'forgotten-monarch',
    '失落王座余威',
    'destiny',
    'legendary',
    '👑',
    '曾统御旧纪元的模糊王气：检定 +2、信赖保底 60、初始资金 +90。',
    { rollBonus: 2, trustFloor: 60, goldBonus: 90 },
    '无须高声呵斥，你仅仅站在原地，便让古老遗址的大门自行洞开。',
  ),
  mkTrait(
    'crimson-eclipse',
    '红月蚀印',
    'destiny',
    'cursed',
    '🌑',
    '诡谲红月赐予的禁忌烙印：检定 +2、精力上限 +2、扑克换牌 +1，但伴随诡异低语。',
    { rollBonus: 2, qiBonus: 2, pokerSwaps: 1 },
    '每逢血色月光洒落，烙印便会为你揭示一条危险却高效的捷径。',
  ),
  mkTrait(
    'serene-wanderer',
    '红尘逍遥客',
    'destiny',
    'common',
    '🎐',
    '随遇而安的豁达心境：好感保底 30、精力上限 +1。',
    { affinityFloor: 30, qiBonus: 1 },
    '世事如棋局局新，偏你笑看风云、步履轻盈。',
  ),

  // ==================== H. 12 狼人神职绑定词条 werewolf_role (12) ====================
  mkTrait(
    'ww-role-seer',
    '预言家之瞳',
    'werewolf_role',
    'legendary',
    '🔮',
    '赋予【预言家】身份与「灵视查验」技能，验真洞察 +2，可洞穿迷雾中的金水与查杀。',
    { socialRoleGrant: 'seer', verifyBonus: 2 },
    '双瞳在暗夜中泛起微光，能直视他人阵营底色，却也最容易成为暗处猎手的首要目标。',
    '🔮 预言家之瞳 · 灵视查验',
  ),
  mkTrait(
    'ww-role-witch',
    '双瓶女巫',
    'werewolf_role',
    'legendary',
    '🧪',
    '赋予【女巫】身份与「限量解药/毒药」双药瓶，生命 +1、精力 +1，一念救生、一念夺命。',
    { socialRoleGrant: 'witch', hpBonus: 1, qiBonus: 1 },
    '袖中藏着翠绿解药与深紫剧毒两只小瓶，何时出手全凭你对人心真伪的判断。',
    '🧪 双瓶女巫 · 解药/毒药',
  ),
  mkTrait(
    'ww-role-hunter',
    '猎人绝命枪',
    'werewolf_role',
    'epic',
    '🔫',
    '赋予【猎人】身份与「临终一枪」，生命 +2、检定 +1；非毒杀出局时必拉一名强敌垫背。',
    { socialRoleGrant: 'hunter', hpBonus: 2, rollBonus: 1 },
    '枪膛里永远留着最后一发银弹，谁敢让你退场，谁就得先掂量自己的项上人头。',
    '🔫 猎人绝命枪 · 临终反击',
  ),
  mkTrait(
    'ww-role-guard',
    '暗夜守卫',
    'werewolf_role',
    'epic',
    '🛡️',
    '赋予【守卫】身份与「暗夜守护」，生命 +2、援护 +1，可每拍守护一人免受暗算（不可连守同人）。',
    { socialRoleGrant: 'guard', hpBonus: 2, assistBonus: 1 },
    '你习惯在灯火熄灭后守在门廊阴影处，用宽阔铁盾替重要之人挡下致命一击。',
    '🛡️ 暗夜守卫 · 护佑不连守',
  ),
  mkTrait(
    'ww-role-knight',
    '白昼骑士',
    'werewolf_role',
    'legendary',
    '⚔️',
    '赋予【骑士】身份与「当众决斗」，检定 +2、生命 +1；公开亮剑可击穿隐狼伪装，误伤则以身谢罪。',
    { socialRoleGrant: 'knight', rollBonus: 2, hpBonus: 1 },
    '烈日之下亮明佩剑，直指怀疑对象——真相将在剑锋相交的刹那水落石出！',
    '⚔️ 白昼骑士 · 当众决斗',
  ),
  mkTrait(
    'ww-role-idiot',
    '豁免白痴',
    'werewolf_role',
    'rare',
    '🤡',
    '赋予【白痴】身份与「豁免放逐」，命运重投 +1、反验真 +2；首次被投票放逐时亮牌免死但失投票权。',
    { socialRoleGrant: 'idiot', fateRerollBonus: 1, antiVerifyDc: 2 },
    '平日里嬉笑怒骂装糊涂，真到被众人推上断头台时却亮出一张令人啼笑皆非的免死底牌。',
    '🤡 豁免白痴 · 免逐一次',
  ),
  mkTrait(
    'ww-role-dreamweaver',
    '梦境摄梦人',
    'werewolf_role',
    'epic',
    '🌙',
    '赋予【摄梦人】身份与「梦境连结」，精力 +2、援护 +1；护佑梦中人，但连梦两夜或自身出局将牵连梦中人。',
    { socialRoleGrant: 'dreamweaver', qiBonus: 2, assistBonus: 1 },
    '梦境是最温柔的庇护所，也是最危险的锁链——一荣俱荣，一损俱损。',
    '🌙 梦境摄梦人 · 梦境连结',
  ),
  mkTrait(
    'ww-role-gravekeeper',
    '守墓验尸官',
    'werewolf_role',
    'rare',
    '🕯️',
    '赋予【守墓人】身份与「验尸查底」，验真 +2，可查验已出局/阵亡角色的真实底牌与隐藏物品。',
    { socialRoleGrant: 'gravekeeper', verifyBonus: 2 },
    '每当有人倒下，你提着油灯走近遗物，从寂静无声的细节里还原出真正的阵营底色。',
    '🕯️ 守墓验尸官 · 验尸查底',
  ),
  mkTrait(
    'ww-role-cupid',
    '丘比特红线',
    'werewolf_role',
    'legendary',
    '💘',
    '赋予【丘比特】身份与「红线连结」，好感保底 55、援护 +1，可令两名角色命运同生共死。',
    { socialRoleGrant: 'cupid', affinityFloor: 55, assistBonus: 1 },
    '你轻笑着拨动无形红线，把两个原本陌路甚至对立的灵魂系成同生共死的宿命连结。',
    '💘 丘比特红线 · 命运连结',
  ),
  mkTrait(
    'ww-role-wolf-king',
    '血月狼王',
    'werewolf_role',
    'legendary',
    '🐺',
    '赋予【狼王】身份与「绝命反咬」，生命 +3、检定 +2、欺瞒 +2；非毒杀出局时可拉一名目标垫背。',
    { socialRoleGrant: 'wolf_king', hpBonus: 3, rollBonus: 2, deceptionBonus: 2 },
    '红月升起时獠牙微露，哪怕身份败露，临终反扑也足以撕碎最棘手的劲敌。',
    '🐺 血月狼王 · 绝命反咬',
  ),
  mkTrait(
    'ww-role-hidden-wolf',
    '隐狼潜伏',
    'werewolf_role',
    'mythic',
    '🕶️',
    '赋予【隐狼】身份与「深度潜伏」，反验真 DC +6、欺瞒 +3；免疫预言家首次常规查验，唯惧骑士决斗与高阶验真。',
    { socialRoleGrant: 'hidden_wolf', antiVerifyDc: 6, deceptionBonus: 3, highDisguise: true },
    '完美隐藏一切阵营波动，在人群中表现得比圣人更清白，静候最致命的摊牌一刻。',
    '🕶️ 隐狼潜伏 · 抗首验伪装',
  ),
  mkTrait(
    'ww-role-mixed-blood',
    '混血效忠',
    'werewolf_role',
    'epic',
    '🦎',
    '赋予【混血儿】身份与「暗认榜样」，反验真 DC +3、援护 +1；开局秘密选定榜样并跟随其真实阵营胜负。',
    { socialRoleGrant: 'mixed_blood', antiVerifyDc: 3, assistBonus: 1 },
    '你不在乎世俗正邪，只在心底悄悄效忠那位令你倾佩的榜样，与之共赴最终结局。',
    '🦎 混血效忠 · 暗认榜样',
  ),

  // ==================== I. 32 专属事件触发词条 event_trigger (32) ====================
  mkTrait(
    'ev-trait-rival-bounty',
    '宿敌悬赏',
    'event_trigger',
    'rare',
    '🎯',
    '你的项上人头挂在地下赏金榜上：战斗检定 +1、初始资金 +40，且每数拍自动触发赏金猎人或宿敌追踪事件！',
    { rollBonus: 1, goldBonus: 40 },
    '各地酒馆暗墙上都贴着你的通缉令——虽然麻烦不断，但也总能从猎手身上缴获丰厚战利品。',
    '🎯 宿敌悬赏 · 专属追踪事件',
    {
      everyTurns: 4,
      triggerCondition: '进入新街区或休整露面时',
      eventSeed: {
        category: 'ambush',
        title: '宿敌悬赏令的追踪猎手',
        hook: '暗巷高处传来上膛轻响——一名手持你画像的赏金猎人冷笑着封住了前路：「悬赏翻倍了，跟我们走一趟吧。」',
        suggestedImpact: '击退或智取猎手可缴获赏金定金与雇主情报，若失利则陷入追杀围堵。',
      },
    },
  ),
  mkTrait(
    'ev-trait-lost-inheritance',
    '失落遗产继承人',
    'event_trigger',
    'epic',
    '🗝️',
    '神秘远亲留下一笔分散各地的密钥遗产：初始资金 +60，并持续触发公证密函与遗产寻宝事件！',
    { goldBonus: 60, verifyBonus: 1 },
    '每隔一段旅程，总会有提着黑箱的律师或古怪信使找上门，递来另一把通往未知金库的钥匙。',
    '🗝️ 失落遗产 · 寻宝事件',
    {
      everyTurns: 5,
      triggerCondition: '推进至新章节或安全据点时',
      eventSeed: {
        category: 'opportunity',
        title: '黑漆封缄的遗产公证函',
        hook: '一名身穿旧式礼服的公证使者精准找到了你，递来刻着你姓氏纹章的鎏金密码匣与一份附加试炼遗嘱。',
        suggestedImpact: '解开匣锁或完成遗嘱小条件，即可领取高额货币、稀有装备或秘藏线索！',
      },
    },
  ),
  mkTrait(
    'ev-trait-paranormal-magnet',
    '易招灵异体质',
    'event_trigger',
    'cursed',
    '👻',
    '极易吸引幽影、怪谈与异界低语：精力上限 +2、验真 +2，并周期性触发超自然灵异奇遇事件！',
    { qiBonus: 2, verifyBonus: 2 },
    '走廊尽头的路灯总在你经过时闪烁两下——阴影里的存在似乎很想找你聊几句。',
    '👻 易招灵异 · 怪谈事件',
    {
      everyTurns: 4,
      triggerCondition: '夜幕降临或踏入幽闭场所时',
      eventSeed: {
        category: 'environment',
        title: '镜中回眸的异常低语',
        hook: '水洼或玻璃倒影中的你比现实慢了半拍抬眼，耳畔响起一段只有你能听见的幽冥暗号与警告！',
        suggestedImpact: '通过心智/超凡检定可从怪谈处套出隐藏真相或秘宝坐标，失败则精神受创。',
      },
    },
  ),
  mkTrait(
    'ev-trait-peach-blossom-storm',
    '天降桃花劫',
    'event_trigger',
    'epic',
    '🌸',
    '魅力过于耀眼以至于桃花与修罗场接踵而至：好感保底 55、修罗场权重 +3，触发高能情感纠葛事件！',
    { affinityFloor: 55, shurabaTriggerBonus: 3, assistBonus: 1 },
    '明明只想专心推进主线，偏偏旧识、倾慕者与在队同伴总在同一间茶馆狭路相逢。',
    '🌸 天降桃花劫 · 修罗场事件',
    {
      everyTurns: 4,
      triggerCondition: '营地休整或热闹街市互动时',
      eventSeed: {
        category: 'comic',
        title: '不期而遇的倾慕信物与修罗场',
        hook: '一名风姿绰约的神秘爱慕者当众递来香囊或情笺，身旁同伴的眼神瞬间冷了三度，空气弥漫起酸溜溜的火花！',
        suggestedImpact: '高情商周旋可收获额外人脉与好感，处理失当则引爆爆笑吃醋修罗场！',
      },
    },
  ),
  mkTrait(
    'ev-trait-mysterious-creditor',
    '神秘债主',
    'event_trigger',
    'cursed',
    '📜',
    '曾向深不可测的大人物借过一笔改命之债：初始资金 +110，但神秘债主会随时派人上门讨要人情或奇物！',
    { goldBonus: 110, shopDiscountDelta: -0.05 },
    '那张泛黄借据上没有写金额，只写着「他日相逢，须替我办三件事」。',
    '📜 神秘债主 · 讨债事件',
    {
      everyTurns: 5,
      triggerCondition: '大额交易或获得稀缺奇物后',
      eventSeed: {
        category: 'dilemma',
        title: '微笑讨债人的临时契约',
        hook: '戴着礼帽的债主代理人彬彬有礼地拦住去路：「利息到期了——付出一笔筹码，或顺手帮主家办一件棘手私事？」',
        suggestedImpact: '选择破财消灾、完成隐秘支线，或赌上气势与债主正面议价反转主客关系！',
      },
    },
  ),
  mkTrait(
    'ev-trait-time-loop-echo',
    '时间循环残留者',
    'event_trigger',
    'mythic',
    '⏳',
    '保留着上一轮崩坏时间线的残破记忆：命运重投 +1、验真 +2，周期触发「未来残影预警」事件！',
    { fateRerollBonus: 1, verifyBonus: 2 },
    '怀表指针偶尔会逆跳三格，向你闪现十分钟后本该发生的惨剧画面。',
    '⏳ 时间循环残留 · 预警事件',
    {
      everyTurns: 4,
      triggerCondition: '陷入生死危机或重大抉择前',
      eventSeed: {
        category: 'twist',
        title: '十分钟后的崩坏既视感',
        hook: '剧烈耳鸣骤响，你瞬间看见了十分钟后某位同伴踩中陷阱的画面——这一次，你还有机会改写时间线！',
        suggestedImpact: '提前规避致命伏击或直接解锁隐藏破局路线，大幅提升真结局收敛度！',
      },
    },
  ),
  mkTrait(
    'ev-trait-black-market-invite',
    '黑市贵宾邀请函',
    'event_trigger',
    'epic',
    '🎟️',
    '口袋里永远藏着通往秘密拍卖会的烫金邀请函：商店冷却 -1、9 折，周期触发神秘游商特卖事件！',
    { cooldownDelta: -1, shopDiscountDelta: -0.1 },
    '午夜钟响时，烫金信封上的隐形墨水会自动浮现出下一场地下秘会的暗门坐标。',
    '🎟️ 黑市邀请函 · 秘会事件',
    {
      everyTurns: 4,
      triggerCondition: '进入城镇或完成阶段任务后',
      eventSeed: {
        category: 'merchant',
        title: '午夜密阁的贵宾私拍场',
        hook: '信封微微发烫，指引小队穿过暗门进入只对贵宾开放的限时黑市私拍会，三件罕见奇物正静待落槌！',
        suggestedImpact: '解锁一次免冷却高阶商店刷新与专属议价折扣！',
      },
    },
  ),
  mkTrait(
    'ev-trait-ancient-bloodline',
    '远古血脉共鸣',
    'event_trigger',
    'legendary',
    '🐉',
    '体内沉睡着古老纪元的血脉印记：生命 +2、精力 +2，途经遗迹或绝境时触发血脉觉醒奇遇！',
    { hpBonus: 2, qiBonus: 2 },
    '古老石碑与禁忌圣物会在你靠近时自行低鸣，仿佛在向失落已久的血脉后裔致敬。',
    '🐉 远古血脉 · 共鸣事件',
    {
      everyTurns: 5,
      triggerCondition: '探索遗迹或生命垂危时',
      eventSeed: {
        category: 'opportunity',
        title: '沉睡血脉的远古碑文共鸣',
        hook: '你手背浮现灼热金纹，周遭沉寂千年的残碑轰然亮起，向你倾注一段尘封战技与隐藏秘境坐标！',
        suggestedImpact: '恢复状态并获得自由技能点、经验或强力临时检定加护！',
      },
    },
  ),
  mkTrait(
    'ev-trait-hitlist-target',
    '暗杀名单目标',
    'event_trigger',
    'cursed',
    '🗡️',
    '你的名字排在神秘杀手组织榜单前列：反验真 +3、检定 +2，但随时可能遭遇刺客暗算事件！',
    { antiVerifyDc: 3, rollBonus: 2 },
    '每一杯端上桌的酒、每一道背后的脚步声，都可能是杀手公会递来的死亡请柬。',
    '🗡️ 暗杀名单 · 刺客事件',
    {
      everyTurns: 4,
      triggerCondition: '独处、夜宿或放松警惕时',
      eventSeed: {
        category: 'ambush',
        title: '无声逼近的银牌刺客',
        hook: '窗棂无风自开，一道黑影如鬼魅般贴近你的咽喉，刀锋映出杀手公会的血色徽记！',
        suggestedImpact: '成功反制可活捉刺客审出幕后买凶真凶，失手则承受突袭重创。',
      },
    },
  ),
  mkTrait(
    'ev-trait-stray-cat-blessing',
    '流浪猫主子的偏爱',
    'event_trigger',
    'rare',
    '🐱',
    '全城猫猫都对你格外亲昵：好感保底 35、幸运检定 +1，常有猫咪叼来钥匙、情报与神秘小宝物！',
    { affinityFloor: 35, rollBonus: 1 },
    '无论走到哪个世界，总有一只眼神睿智的三花或黑猫迈着优雅猫步，为你衔来意想不到的线索。',
    '🐱 猫主子偏爱 · 寻物事件',
    {
      everyTurns: 3,
      triggerCondition: '街巷探索或营地歇脚时',
      eventSeed: {
        category: 'opportunity',
        title: '黑猫衔来的闪亮小秘密',
        hook: '一只油光水滑的流浪猫轻巧跳上你膝头，「喵」了一声吐出一枚带编号的旧钥匙与半张密信！',
        suggestedImpact: '免费收获隐藏线索、小额货币或一条通往捷径的猫道入口！',
      },
    },
  ),
  mkTrait(
    'ev-trait-secret-fanclub',
    '民间后援会',
    'event_trigger',
    'common',
    '📣',
    '你的冒险事迹在市井广为流传：初始资金 +30、好感保底 30，常触发热心粉丝送补给或通风报信！',
    { goldBonus: 30, affinityFloor: 30 },
    '连茶馆说书人都在编排你的英勇段子，总有热情崇拜者悄悄替你打掩护。',
    '📣 民间后援会 · 声援事件',
    {
      everyTurns: 5,
      triggerCondition: '进入人声鼎沸的集市或酒馆时',
      eventSeed: {
        category: 'comic',
        title: '狂热小粉丝的暖心补给包',
        hook: '几名眼冒星光的年轻崇拜者认出了你，激动地塞来一篮热腾腾的补给与一张手绘的城防换班时间表！',
        suggestedImpact: '全队小幅回血回蓝，并获取当地巡逻/八卦情报。',
      },
    },
  ),
  mkTrait(
    'ev-trait-cursed-compass',
    '指向麻烦的罗盘',
    'event_trigger',
    'rare',
    '🧭',
    '随身古罗盘从不指北，专指最值钱也最危险的秘密：验真 +1、检定 +1，频繁触发隐藏秘室事件！',
    { verifyBonus: 1, rollBonus: 1 },
    '指针疯狂打转的那一刻，你就知道前面既有掉脑袋的陷阱，也有让人发大财的宝藏。',
    '🧭 麻烦罗盘 · 秘室事件',
    {
      everyTurns: 4,
      triggerCondition: '探索未知区域时',
      eventSeed: {
        category: 'opportunity',
        title: '罗盘锁定的夹墙暗室',
        hook: '罗盘指针猛地定格在一面看似普通的浮雕墙面，咔哒声后一道尘封密门悄然滑开！',
        suggestedImpact: '开启高风险高回报的支线秘室探索，可能获得稀有装备或核心线索。',
      },
    },
  ),
  mkTrait(
    'ev-trait-amnesia-stranger',
    '旧日熟人的错认',
    'event_trigger',
    'rare',
    '🎭',
    '总有素未谋面的神秘人物喊出你的旧日化名：反验真 +2、验真 +1，周期触发身份反转奇遇！',
    { antiVerifyDc: 2, verifyBonus: 1 },
    '「好久不见，老规矩还是三杯烈酒？」对方熟稔的笑容让你背后微微发凉。',
    '🎭 旧日化名 · 反转事件',
    {
      everyTurns: 5,
      triggerCondition: '与新阵营接触时',
      eventSeed: {
        category: 'twist',
        title: '神秘旧识递来的密语暗号',
        hook: '一名素昧平生的精干人物擦肩而过，低声吐出你的神秘代号并塞来一枚单程加密通行牌！',
        suggestedImpact: '可顺水推舟借假身份套取敌方情报，或追查自己被遗忘的往日渊源。',
      },
    },
  ),
  mkTrait(
    'ev-trait-forbidden-grimoire',
    '会说话的禁忌魔典',
    'event_trigger',
    'epic',
    '📖',
    '行囊里藏着一本爱吐槽的残缺古书：精力 +2、验真 +1，关键时刻会用毒舌换取禁忌秘术线索！',
    { qiBonus: 2, verifyBonus: 1 },
    '书页无风自动，沙哑却欠揍的声音在你脑海里点评着眼前敌人的弱点。',
    '📖 毒舌魔典 · 秘闻事件',
    {
      everyTurns: 4,
      triggerCondition: '遭遇超自然谜题或强敌时',
      eventSeed: {
        category: 'twist',
        title: '禁忌魔典的交易提案',
        hook: '行囊里的魔典突然啪地翻开新页：「愚蠢的宿主，喂我一点灵力或秘密，我告诉你怎么一招破掉前面那座大阵！」',
        suggestedImpact: '接受交易可获得关键弱点提示或大幅检定加成，但可能招致一丝诡谲代价。',
      },
    },
  ),
  mkTrait(
    'ev-trait-gambler-nemesis',
    '赌神宿约',
    'event_trigger',
    'epic',
    '🃏',
    '与传说级千王立下巡回牌局之约：扑克换牌 +1、初始资金 +50，周期触发高筹码扑克对决事件！',
    { pokerSwaps: 1, goldBonus: 50 },
    '一张红桃 A 突然钉在门框上，背面龙飞凤舞写着：「今晚九点，赌你的下一份线索。」',
    '🃏 赌神宿约 · 牌局事件',
    {
      everyTurns: 4,
      triggerCondition: '到达城镇或驿站休整时',
      eventSeed: {
        category: 'merchant',
        title: '千王门徒的限时扑克赌局',
        hook: '神秘牌手优雅洗开一副鎏金扑克，推出双倍筹码与一件稀缺奇物：「敢不敢用一局比手牌定输赢？」',
        suggestedImpact: '可立即发动【扑克比手牌检定（poker_duel）】赢取丰厚资金与能力卡！',
      },
    },
  ),
  mkTrait(
    'ev-trait-rain-bringer',
    '暴雨招致体',
    'event_trigger',
    'common',
    '🌧️',
    '每到重要剧情节点天色必骤变风雨：检定 +1、反验真 +1，周期触发天象环境剧变事件！',
    { rollBonus: 1, antiVerifyDc: 1 },
    '乌云仿佛专程跟着你的脚步移动，暴雨既洗去了足迹，也拉满了戏剧张力。',
    '🌧️ 暴雨招致体 · 天象事件',
    {
      everyTurns: 5,
      triggerCondition: '户外推进或潜行行动时',
      eventSeed: {
        category: 'environment',
        title: '倾盆骤雨与视野遮蔽',
        hook: '豆大暴雨毫无征兆地倾泻而下，雷声掩盖了一切脚步动静，同时冲毁了原本畅通的道路！',
        suggestedImpact: '潜行匿踪与突袭获得天然掩护，但远程射击与赶路难度上升。',
      },
    },
  ),
  mkTrait(
    'ev-trait-royal-mistaken',
    '酷似王室失踪继承人',
    'event_trigger',
    'legendary',
    '👑',
    '你的眉眼与失踪已久的尊贵继承人惊人相似：初始资金 +70、反验真 +2，引发宫廷密探与忠臣双重事件！',
    { goldBonus: 70, antiVerifyDc: 2 },
    '老骑士跪地热泪盈眶，刺客则在屋檐上举起了淬毒长弓——你甚至还没搞清自己到底是谁。',
    '👑 王室谜影 · 身份事件',
    {
      everyTurns: 5,
      triggerCondition: '出入权贵场合或大城关卡时',
      eventSeed: {
        category: 'twist',
        title: '老近卫的密室叩拜',
        hook: '一名白发老侍卫在僻静走廊突然单膝跪地，颤声掏出半枚王室印玺：「殿下，旧部已候命多时！」',
        suggestedImpact: '借势调动强力盟友支援，或婉拒卷入高层权斗风暴。',
      },
    },
  ),
  mkTrait(
    'ev-trait-alchemical-mishap',
    '炼金炸炉奇才',
    'event_trigger',
    'rare',
    '⚗️',
    '调制秘药时总伴随意外惊喜或彩烟爆炸：精力 +1、商店 92 折，周期触发奇异药剂事件！',
    { qiBonus: 1, shopDiscountDelta: -0.08 },
    '虽然坩埚偶尔冒出紫红色蘑菇云，但炸出来的副产品往往比原配方好用十倍。',
    '⚗️ 炼金奇才 · 奇药事件',
    {
      everyTurns: 4,
      triggerCondition: '营地休整或调配补给时',
      eventSeed: {
        category: 'opportunity',
        title: '意外诞生的虹光变异合剂',
        hook: '一声闷响伴随缤纷彩烟散去，瓶底竟凝结出一滴散发奇异清香的罕见变异灵液！',
        suggestedImpact: '获得一瓶强效临时增益药剂，或以高价转卖给路过游商。',
      },
    },
  ),
  mkTrait(
    'ev-trait-debt-collector-ally',
    '地下医馆终身会员',
    'event_trigger',
    'rare',
    '🩹',
    '与神秘怪医交情匪浅：生命上限 +2，重伤危急时易触发黑市医馆紧急救援事件！',
    { hpBonus: 2 },
    '那位毒舌怪医一边骂你不要命，一边用堪比神迹的缝合术把你拉回满状态。',
    '🩹 怪医熟客 · 救援事件',
    {
      everyTurns: 5,
      triggerCondition: '队伍负伤或资源告急时',
      eventSeed: {
        category: 'opportunity',
        title: '暗巷怪医的限时急救摊',
        hook: '挂着蓝灯笼的移动诊疗马车恰好停在拐角，怪医掀帘招手：「老主顾打折，进来缝两针顺便带走两支试验药！」',
        suggestedImpact: '全队低价恢复大量生命与异常状态，并可试药换取额外增益。',
      },
    },
  ),
  mkTrait(
    'ev-trait-prophetic-dreams',
    '预知梦行者',
    'event_trigger',
    'epic',
    '💤',
    '入睡时偶尔瞥见终局片段与隐藏暗门：精力 +2、验真 +1，周期触发预言梦境事件！',
    { qiBonus: 2, verifyBonus: 1 },
    '清晨惊醒时，你手心仍残留着梦里那把钥匙的冰冷触感。',
    '💤 预知梦行者 · 梦兆事件',
    {
      everyTurns: 4,
      triggerCondition: '夜宿休整或跨幕转场时',
      eventSeed: {
        category: 'omen',
        title: '清晨惊醒的碎镜预言梦',
        hook: '你在冷汗中睁开眼，梦里清晰浮现出幕后主使的一件贴身信物与下一幕致命机关的解法！',
        suggestedImpact: '记录一条指向真相或 Boss 弱点的关键线索，降低后续核心检定难度。',
      },
    },
  ),
  mkTrait(
    'ev-trait-wanted-master-thief',
    '怪盗预告函体质',
    'event_trigger',
    'epic',
    '🎩',
    '与传奇怪盗惺惺相惜又彼此较劲：扑克换牌 +1、商店 92 折，周期触发怪盗交锋或赠礼事件！',
    { pokerSwaps: 1, shopDiscountDelta: -0.08 },
    '白鸽衔来一朵折纸玫瑰，上面写着：「那件宝物我先借走看看，追得上我就送你！」',
    '🎩 怪盗预告函 · 竞逐事件',
    {
      everyTurns: 5,
      triggerCondition: '接近宝库或珍稀目标时',
      eventSeed: {
        category: 'twist',
        title: '月下怪盗的玫瑰预告函',
        hook: '一张散发淡香的预告卡片飘落桌面，传奇怪盗竟也盯上了你们此行的关键目标，并邀你赛跑！',
        suggestedImpact: '智胜怪盗可双收目标与怪盗秘宝，或达成临时合作共闯严密防线！',
      },
    },
  ),
  mkTrait(
    'ev-trait-lost-pet-spirit',
    '契约灵兽随行',
    'event_trigger',
    'rare',
    '🦊',
    '一只爱闯祸却极有灵性的小灵兽赖上了你：援护 +1、验真 +1，周期触发灵兽寻宝或示警事件！',
    { assistBonus: 1, verifyBonus: 1 },
    '它总爱趴在你的肩头打盹，可一旦嗅到毒药或暗格味道就会猛地竖起耳朵。',
    '🦊 灵兽随行 · 示警事件',
    {
      everyTurns: 4,
      triggerCondition: '探索险境或面对伪装者时',
      eventSeed: {
        category: 'opportunity',
        title: '小灵兽竖耳嗅出的异常气息',
        hook: '肩头的小灵兽突然冲着角落暗柜或某位可疑人士低呜，用爪子拍了拍你的衣领示警！',
        suggestedImpact: '提前察觉陷阱、藏毒或暗藏违禁品，使下一次侦查/验真检定获得显著加值！',
      },
    },
  ),
  mkTrait(
    'ev-trait-secret-sponsor',
    '匿名天使投资人',
    'event_trigger',
    'legendary',
    '💎',
    '某位隐藏在幕后的神秘大人物默默资助你的旅程：初始资金 +90，周期送来匿名空投补给！',
    { goldBonus: 90, shopDiscountDelta: -0.05 },
    '包裹上从不留寄件人姓名，只有一句优雅的钢笔字：「继续演下去，我很期待你的下一幕。」',
    '💎 匿名金主 · 空投事件',
    {
      everyTurns: 5,
      triggerCondition: '完成精彩破局或高能名场面后',
      eventSeed: {
        category: 'merchant',
        title: '匿名金主的鎏金空投箱',
        hook: '一只没有署名的精致手提箱悄然送达落脚点，内附可观活动经费与一张神秘任务提示卡。',
        suggestedImpact: '获得货币补贴或稀缺消耗品，但也埋下追查这位匿名赞助者真实身份的伏笔！',
      },
    },
  ),
  mkTrait(
    'ev-trait-battle-maniac-rival',
    '武痴切磋宿敌',
    'event_trigger',
    'rare',
    '🥋',
    '一名光明磊落的武道狂人认定你是毕生劲敌：生命 +2、检定 +1，周期跳出来发起堂堂正正切磋！',
    { hpBonus: 2, rollBonus: 1 },
    '「先别管反派了，接我新悟出的第三式再走！」——不过打完架他倒是常帮你顺手清杂兵。',
    '🥋 武痴劲敌 · 切磋事件',
    {
      everyTurns: 5,
      triggerCondition: '刚结束恶战或长途跋涉时',
      eventSeed: {
        category: 'dilemma',
        title: '屋檐跃下的武痴切磋邀战',
        hook: '熟悉的爽朗大笑声自半空炸响，那位执着的武痴抱拳拦路：「三招之内不倒，我这瓶秘传伤药归你！」',
        suggestedImpact: '应战获胜可赢得大量角色经验、技能感悟与珍稀补给，智取脱身亦别有妙趣。',
      },
    },
  ),
  mkTrait(
    'ev-trait-rumor-mill',
    '八卦情报风暴眼',
    'event_trigger',
    'common',
    '🗞️',
    '无论走到哪里都能莫名听到最劲爆的秘辛：验真 +1，周期触发酒馆密闻与阵营丑闻事件！',
    { verifyBonus: 1 },
    '你只是坐下来点了一杯柠檬水，隔壁桌的密探偏偏就开始吐露机密接头时间。',
    '🗞️ 八卦风暴眼 · 密闻事件',
    {
      everyTurns: 3,
      triggerCondition: '路过人群或酒馆驿站时',
      eventSeed: {
        category: 'twist',
        title: '隔壁屏风后的走漏机密',
        hook: '隔着一道雕花木屏风，两名压低声音的线人不小心提到了你们正在追查的禁忌代号与交易暗号！',
        suggestedImpact: '免费解锁一条高质量阵营或人物底牌线索！',
      },
    },
  ),
  mkTrait(
    'ev-trait-doomsday-clock-sense',
    '终局钟声敏感者',
    'event_trigger',
    'epic',
    '🔔',
    '能提前听见世界危机与大 Boss 苏醒的闷响：命运重投 +1、精力 +1，周期触发终局预兆与破防线索事件！',
    { fateRerollBonus: 1, qiBonus: 1 },
    '每当幕后主宰挪动棋子，你耳边便会响起沉闷的古铜钟鸣。',
    '🔔 终局钟鸣 · 弱点事件',
    {
      everyTurns: 5,
      triggerCondition: '大 Boss 倒计时推进时',
      eventSeed: {
        category: 'omen',
        title: '钟鸣指引的主宰破绽残迹',
        hook: '胸口一阵微颤，古铜钟声引导你发现了幕后大 Boss 留下的能量残渣与克制规律！',
        suggestedImpact: '提早记录一条针对终局强敌的弱点情报，决战时大幅降低难度！',
      },
    },
  ),
  mkTrait(
    'ev-trait-bargain-flea-market',
    '跳蚤市场捡漏王',
    'event_trigger',
    'rare',
    '🏺',
    '总能在地摊杂物堆里翻出蒙尘真品：商店 9 折、初始资金 +35，周期触发古玩捡漏事件！',
    { shopDiscountDelta: -0.1, goldBonus: 35 },
    '摊主当成镇纸卖的破石头，洗掉泥巴后竟是刻满符文的古代奇物。',
    '🏺 捡漏王 · 地摊事件',
    {
      everyTurns: 4,
      triggerCondition: '途径集市或旧货街区时',
      eventSeed: {
        category: 'merchant',
        title: '地摊角落的蒙尘真品',
        hook: '杂货摊最底层的旧木盒里，一件沾满灰尘的古怪挂坠正对着你隐隐发烫，摊主只开价几枚碎银！',
        suggestedImpact: '通过鉴宝或幸运检定即可低价收入一件高稀有度装备或奇物卡！',
      },
    },
  ),
  mkTrait(
    'ev-trait-oathbound-messenger',
    '跨界信鸽驿站',
    'event_trigger',
    'common',
    '🕊️',
    '常收到来自远方盟友或平行世界的神秘飞鸽传书：信赖保底 45、援护 +1，周期触发远程支援事件！',
    { trustFloor: 45, assistBonus: 1 },
    '洁白信鸽稳稳停在窗台，脚环上绑着远方老友寄来的地图补丁与鼓励字条。',
    '🕊️ 飞鸽传书 · 远程支援',
    {
      everyTurns: 4,
      triggerCondition: '推进新场景或陷入迷茫时',
      eventSeed: {
        category: 'opportunity',
        title: '远方故友的紧急飞鸽密信',
        hook: '一阵扑棱翅声落下，老友寄来的加急密信里附着一份安全屋坐标与关键人物背景档案！',
        suggestedImpact: '获得额外安全休整点、线索提示或同伴信任提升。',
      },
    },
  ),
  mkTrait(
    'ev-trait-mirror-doppelganger',
    '镜面替身悬案',
    'event_trigger',
    'cursed',
    '🪞',
    '世上某处游荡着一名与你长得一模一样的冒牌货：反验真 +3、欺瞒 +2，周期触发「替身背锅/反杀」反转事件！',
    { antiVerifyDc: 3, deceptionBonus: 2 },
    '守卫举着通缉画大喊你昨晚洗劫了金库——可昨晚你明明整夜都跟同伴待在营地！',
    '🪞 镜面冒牌货 · 悬案事件',
    {
      everyTurns: 5,
      triggerCondition: '进入新城镇或遭遇权威盘查时',
      eventSeed: {
        category: 'twist',
        title: '冒牌替身留下的案发现场',
        hook: '一桩刚刚发生的离奇劫案，所有目击者都指认凶手长着你的脸——而现场留下了一张专给你的挑衅字条！',
        suggestedImpact: '揭穿冒牌货可赢得官方清白嘉奖与敌方秘宝，处理不当则会陷入被通缉窘境。',
      },
    },
  ),
  mkTrait(
    'ev-trait-starlit-bard',
    '星下吟游歌者',
    'event_trigger',
    'rare',
    '🎵',
    '你的歌声与故事总能抚平创伤、唤醒羁绊：好感保底 45、精力 +1，周期触发温馨夜话升温事件！',
    { affinityFloor: 45, qiBonus: 1 },
    '夜风轻拂，琴弦拨动的那一刻，就连最冷硬的同伴也悄悄放下了戒备。',
    '🎵 星下吟游 · 羁绊事件',
    {
      everyTurns: 4,
      triggerCondition: '营地休整或大战过后',
      eventSeed: {
        category: 'comic',
        title: '星火与乐声中的心防卸下',
        hook: '一段悠扬旋律在夜色里流淌，某位同伴轻轻靠在身旁，主动吐露了一段尘封已久的心事与秘密！',
        suggestedImpact: '全队恢复精力，指定同伴好感与信赖大幅跃升，并可触发秘密揭晓契机！',
      },
    },
  ),
  mkTrait(
    'ev-trait-forbidden-relic-curse',
    '贪吃魔剑/奇物共生',
    'event_trigger',
    'legendary',
    '⚔️',
    '一件拥有自我意识的强大奇物认你为主：检定 +2、大成功范围 +1，周期触发奇物索要献祭或爆发觉醒事件！',
    { rollBonus: 2, critRangeBonus: 1 },
    '兵刃在鞘中嗡嗡低鸣，仿佛催促着你去寻找更强的对手与更珍稀的灵材。',
    '⚔️ 器灵共生 · 觉醒事件',
    {
      everyTurns: 5,
      triggerCondition: '遭遇强敌或获得奇珍材料时',
      eventSeed: {
        category: 'dilemma',
        title: '共生器灵的贪婪觉醒请求',
        hook: '随身器灵突然在脑海发出兴奋震颤：「把那件战利品喂给我，下一战我帮你直接斩破Boss护盾！」',
        suggestedImpact: '投喂少量资源换取下一次核心检定强力爆发，或以意志压制保持稳健。',
      },
    },
  ),
  mkTrait(
    'ev-trait-festival-fireworks',
    '庆典烟火之约',
    'event_trigger',
    'rare',
    '🎆',
    '冥冥中总能赶上盛大庆典与浪漫烟火夜：好感保底 50、幸运重投 +1，周期触发限定庆典奇遇事件！',
    { affinityFloor: 50, fateRerollBonus: 1 },
    '漫天烟火绽放的刹那，吵闹的世界仿佛按下静音键，只剩身旁人被火光映亮的侧脸。',
    '🎆 烟火庆典 · 浪漫奇遇',
    {
      everyTurns: 5,
      triggerCondition: '章节过渡或胜利休整时',
      eventSeed: {
        category: 'comic',
        title: '漫天烟火下的限定夜市之约',
        hook: '恰逢当地盛大灯火夜祭，漫天烟花轰然绽放，同伴红着耳根拉住你的衣袖：「去那边逛一会儿吧！」',
        suggestedImpact: '绝佳的感情线推进与【羁绊专属结局】收敛契机，还能在夜市捞到限定小奇物！',
      },
    },
  ),
]);

/* -------------------------------------------------------------------------- */
/* 1.2 组合词条矩阵 TRAIT_MATRIX (24 × 16 × 10 = 3,840 独立确定性词条)          */
/* -------------------------------------------------------------------------- */

export const TRAIT_MATRIX = Object.freeze({
  prefixes: Object.freeze([
    { code: 'dawn', label: '晨曦', rarityBias: 'common', effects: { rollBonus: 1 }, hook: '带着破晓般的澄明锐气' },
    { code: 'frost', label: '霜月', rarityBias: 'rare', effects: { antiVerifyDc: 1 }, hook: '如凛冬霜月般冷静克制' },
    { code: 'ember', label: '余烬', rarityBias: 'rare', effects: { hpBonus: 1 }, hook: '心底常燃不熄的倔强余烬' },
    { code: 'star', label: '星穹', rarityBias: 'epic', effects: { qiBonus: 1, fateRerollBonus: 1 }, hook: '仿佛受遥远星轨暗中牵引' },
    { code: 'mist', label: '迷雾', rarityBias: 'common', effects: { antiVerifyDc: 2 }, hook: '身形与思绪总隔着一层薄雾' },
    { code: 'jade', label: '青玉', rarityBias: 'common', effects: { affinityFloor: 30 }, hook: '温润如玉却暗藏锋骨' },
    { code: 'crimson', label: '绯红', rarityBias: 'epic', effects: { rollBonus: 1, critRangeBonus: 1 }, hook: '每逢决断皆闪耀炽烈绯光' },
    { code: 'obsidian', label: '黑曜', rarityBias: 'rare', effects: { hpBonus: 1, antiVerifyDc: 1 }, hook: '沉静如黑曜石般难以撼动' },
    { code: 'gilded', label: '鎏金', rarityBias: 'rare', effects: { goldBonus: 35 }, hook: '举手投足自带丰饶贵气' },
    { code: 'silver', label: '银辉', rarityBias: 'common', effects: { verifyBonus: 1 }, hook: '眼眸清亮得能照出纤毫破绽' },
    { code: 'storm', label: '雷霆', rarityBias: 'epic', effects: { rollBonus: 1, soloBonus: 1 }, hook: '行事如疾风骤雨般果决雷厉' },
    { code: 'lotus', label: '青莲', rarityBias: 'common', effects: { qiBonus: 1 }, hook: '身处浊世仍守住灵台清明' },
    { code: 'velvet', label: '天鹅绒', rarityBias: 'rare', effects: { shopDiscountDelta: -0.05, affinityFloor: 35 }, hook: '以优雅从容化解所有尖锐锋芒' },
    { code: 'iron', label: '玄铁', rarityBias: 'common', effects: { hpBonus: 2 }, hook: '筋骨意志历经千锤百炼' },
    { code: 'phantom', label: '幽影', rarityBias: 'epic', effects: { antiVerifyDc: 3 }, hook: '宛若穿梭光影夹缝的游魂' },
    { code: 'cinnabar', label: '朱砂', rarityBias: 'rare', effects: { trustFloor: 45 }, hook: '立誓如朱砂落纸，一诺千金' },
    { code: 'aurora', label: '极光', rarityBias: 'legendary', effects: { rollBonus: 1, qiBonus: 2 }, hook: '周身流转着罕见的极光异彩' },
    { code: 'amber', label: '琥珀', rarityBias: 'common', effects: { goldBonus: 20, trustFloor: 35 }, hook: '将过往记忆与经验封存得滴水不漏' },
    { code: 'void', label: '虚空', rarityBias: 'cursed', effects: { qiBonus: 2, antiVerifyDc: 2 }, hook: '凝望虚无后换来异于常人的洞察' },
    { code: 'plum', label: '寒梅', rarityBias: 'rare', effects: { resistFatal: 1 }, hook: '愈是霜雪严寒愈能傲然挺立' },
    { code: 'compass', label: '罗盘', rarityBias: 'common', effects: { verifyBonus: 1 }, hook: '总能在混乱十字路口锁定正途' },
    { code: 'mirage', label: '蜃景', rarityBias: 'cursed', effects: { deceptionBonus: 2, antiVerifyDc: 2 }, hook: '真假虚实皆在谈笑间悄然颠倒' },
    { code: 'crown', label: '冠冕', rarityBias: 'legendary', effects: { assistBonus: 1, goldBonus: 55 }, hook: '天生带着令人信服的领袖威仪' },
    { code: 'echo', label: '回响', rarityBias: 'rare', effects: { assistBonus: 1 }, hook: '一言一行总能激起同伴深层共鸣' },
  ]),

  domains: Object.freeze([
    { code: 'blade', label: '剑意', category: 'combat', icon: '⚔️', effects: { rollBonus: 1 }, hook: '近身锋芒令强敌难以近身' },
    { code: 'aegis', label: '守御', category: 'combat', icon: '🛡️', effects: { hpBonus: 2 }, hook: '危急时刻总能稳稳护住要害' },
    { code: 'sniper', label: '狙影', category: 'combat', icon: '🎯', effects: { critRangeBonus: 1 }, hook: '擅长千里之外一击锁死战局' },
    { code: 'insight', label: '察微', category: 'psychology', icon: '🔍', effects: { verifyBonus: 2 }, hook: '不放过任何一丝微表情波动' },
    { code: 'mask', label: '假面', category: 'psychology', icon: '🎭', effects: { antiVerifyDc: 2, deceptionBonus: 1 }, hook: '能将真实念头藏于重重微笑之下' },
    { code: 'oath', label: '誓约', category: 'bond', icon: '💞', effects: { trustFloor: 55, assistBonus: 1 }, hook: '一旦许诺同行便绝不轻言背弃' },
    { code: 'heart', label: '倾心', category: 'bond', icon: '🌸', effects: { affinityFloor: 48, assistBonus: 1 }, hook: '细节里的温柔最易打动同行之人' },
    { code: 'ledger', label: '商策', category: 'economy', icon: '💰', effects: { shopDiscountDelta: -0.08, goldBonus: 30 }, hook: '总能把每一枚通货花出双倍价值' },
    { code: 'market', label: '暗市', category: 'economy', icon: '💳', effects: { cooldownDelta: -1, goldBonus: 25 }, hook: '熟稔各地地下补给与秘货暗道' },
    { code: 'card', label: '牌术', category: 'fortune', icon: '🃏', effects: { pokerSwaps: 1 }, hook: '在扑克对决与筹码博弈中游刃有余' },
    { code: 'dice', label: '气运', category: 'fortune', icon: '🎲', effects: { fateRerollBonus: 1 }, hook: '关键掷骰总有冥冥之中的偏爱' },
    { code: 'archive', label: '秘典', category: 'origin', icon: '📜', effects: { verifyBonus: 1, qiBonus: 1 }, hook: '博闻强记，常能道破陈年秘辛' },
    { code: 'guild', label: '门阀', category: 'origin', icon: '🏛️', effects: { goldBonus: 45 }, hook: '旧日渊源与人脉遍布四方要津' },
    { code: 'astral', label: '星卜', category: 'destiny', icon: '✨', effects: { qiBonus: 1, verifyBonus: 1 }, hook: '善从天象与巧合中窥见吉凶先兆' },
    { code: 'karma', label: '因果', category: 'destiny', icon: '☯️', effects: { rollBonus: 1, trustFloor: 40 }, hook: '举动常在无意间牵动宏大命运线' },
    { code: 'medic', label: '岐黄', category: 'combat', icon: '🧪', effects: { hpBonus: 1, qiBonus: 1 }, hook: '精通药理救急，绝境亦能续命' },
  ]),

  archetypes: Object.freeze([
    { code: 'awakening', label: '觉醒', rarityStep: 0, effects: { rollBonus: 1 }, desc: '关键回合主动激发潜能' },
    { code: 'resonance', label: '共鸣', rarityStep: 0, effects: { assistBonus: 1 }, desc: '与同伴协同行动时额外增幅' },
    { code: 'counter', label: '反制', rarityStep: 1, effects: { verifyBonus: 1, antiVerifyDc: 1 }, desc: '在对手试探或突袭时顺势反击' },
    { code: 'gambit', label: '博弈', rarityStep: 1, effects: { pokerSwaps: 1 }, desc: '在赌局与高风险检定中赢得先手换牌' },
    { code: 'sanctuary', label: '庇护', rarityStep: 1, effects: { hpBonus: 1, trustFloor: 45 }, desc: '替身侧伙伴分担危机与压力' },
    { code: 'broker', label: '生财', rarityStep: 0, effects: { goldBonus: 30, shopDiscountDelta: -0.05 }, desc: '顺手化危为机并斩获额外经济回报' },
    { code: 'eclipse', label: '诡契', rarityStep: 2, forceCursed: true, effects: { rollBonus: 2, antiVerifyDc: 2 }, desc: '以险峻诡谲之势强行扭转局面' },
    { code: 'vanguard', label: '先声', rarityStep: 0, effects: { soloBonus: 1, rollBonus: 1 }, desc: '在每幕开场或行动先置阶段抢占先机' },
    { code: 'miracle', label: '奇遇', rarityStep: 2, effects: { fateRerollBonus: 1, critRangeBonus: 1 }, desc: '于山穷水尽处触发意外翻盘契机' },
    { code: 'sovereign', label: '绝巅', rarityStep: 3, effects: { rollBonus: 1, verifyBonus: 1, assistBonus: 1 }, desc: '登峰造极的罕世造诣，全方位震慑全场' },
  ]),
});

const RARITY_LADDER = ['common', 'rare', 'epic', 'legendary', 'mythic'];

function mergeEffectsObj(base, add) {
  const out = { ...(base || {}) };
  for (const [k, v] of Object.entries(add || {})) {
    if (typeof v === 'boolean') {
      out[k] = Boolean(out[k] || v);
    } else if (typeof v === 'number') {
      if (k === 'trustFloor' || k === 'affinityFloor') {
        out[k] = out[k] == null ? v : Math.max(out[k], v);
      } else {
        out[k] = Number(((out[k] || 0) + v).toFixed(3));
      }
    } else if (v != null) {
      out[k] = v;
    }
  }
  return out;
}

function summarizeEffectsConcise(eff) {
  const parts = [];
  if (eff.trustFloor) parts.push(`信赖保底${eff.trustFloor}`);
  if (eff.affinityFloor != null) parts.push(`好感保底${eff.affinityFloor}`);
  if (eff.bypassTrustLock) parts.push('跳过信赖锁');
  if (eff.immuneToBetrayal) parts.push('免疫背叛');
  if (eff.skipVerificationNeeded) parts.push('免验真全开放');
  if (eff.rollBonus) parts.push(`检定${eff.rollBonus > 0 ? '+' : ''}${eff.rollBonus}`);
  if (eff.verifyBonus) parts.push(`验真+${eff.verifyBonus}`);
  if (eff.antiVerifyDc) parts.push(`反验真DC+${eff.antiVerifyDc}`);
  if (eff.assistBonus) parts.push(`援护+${eff.assistBonus}`);
  if (eff.pokerSwaps) parts.push(`比牌换牌+${eff.pokerSwaps}`);
  if (eff.fateRerollBonus) parts.push(`重投+${eff.fateRerollBonus}`);
  if (eff.critRangeBonus) parts.push(`暴击范围+${eff.critRangeBonus}`);
  if (eff.shopDiscountDelta) parts.push(`商店${Math.round((1 + eff.shopDiscountDelta) * 100)}%折`);
  if (eff.goldBonus) parts.push(`初始资金+${eff.goldBonus}`);
  if (eff.cooldownDelta) parts.push(`商店冷却${eff.cooldownDelta}回合`);
  if (eff.hpBonus) parts.push(`生命${eff.hpBonus > 0 ? '+' : ''}${eff.hpBonus}`);
  if (eff.qiBonus) parts.push(`精力${eff.qiBonus > 0 ? '+' : ''}${eff.qiBonus}`);
  if (eff.soloBonus) parts.push(`独行+${eff.soloBonus}`);
  if (eff.resistFatal || eff.deathSaveOnce) parts.push('绝境抗致命');
  if (eff.deceptionBonus) parts.push(`欺瞒+${eff.deceptionBonus}`);
  return parts.length ? parts.join(' · ') : '专属叙事与局势加护';
}

function buildMatrixTrait(pIdx, dIdx, tIdx) {
  const p = TRAIT_MATRIX.prefixes[pIdx];
  const d = TRAIT_MATRIX.domains[dIdx];
  const t = TRAIT_MATRIX.archetypes[tIdx];
  if (!p || !d || !t) return null;

  let rarity = 'common';
  if (t.forceCursed || p.rarityBias === 'cursed') {
    rarity = 'cursed';
  } else {
    const baseIdx = Math.max(0, RARITY_LADDER.indexOf(p.rarityBias));
    const bonusIdx = (pIdx + dIdx + tIdx) % 7 === 0 ? 1 : 0;
    const step = clamp(baseIdx + Math.floor((t.rarityStep + bonusIdx) / 2), 0, RARITY_LADDER.length - 1);
    rarity = RARITY_LADDER[step];
  }

  let effects = mergeEffectsObj(p.effects, d.effects);
  effects = mergeEffectsObj(effects, t.effects);
  if (effects.shopDiscountDelta != null) {
    effects.shopDiscountDelta = clamp(effects.shopDiscountDelta, -0.35, 0);
  }
  if (effects.pokerSwaps != null) {
    effects.pokerSwaps = clamp(effects.pokerSwaps, 0, 2);
  }

  const cat = TRAIT_CATEGORIES[d.category] || TRAIT_CATEGORIES.destiny;
  const rar = TRAIT_RARITIES[rarity] || TRAIT_RARITIES.common;
  const id = `tx-${p.code}-${d.code}-${t.code}`;
  const name = `${p.label}${d.label}·${t.label}`;
  const summary = `${t.desc}（${summarizeEffectsConcise(effects)}）。`;
  const storyHook = `${p.hook}，${d.hook}，在关键节点常引动「${name}」专属变数。`;

  return {
    id,
    name,
    category: cat.id,
    categoryLabel: cat.label,
    rarity: rar.id,
    rarityLabel: rar.label,
    icon: d.icon,
    badge: `${d.icon} ${name}`,
    summary,
    effects,
    storyHook,
    curated: false,
  };
}

let _cachedAllTraits = null;
let _cachedTraitMap = null;
const _prefixIndex = new Map(TRAIT_MATRIX.prefixes.map((p, i) => [p.code, i]));
const _domainIndex = new Map(TRAIT_MATRIX.domains.map((d, i) => [d.code, i]));
const _archetypeIndex = new Map(TRAIT_MATRIX.archetypes.map((t, i) => [t.code, i]));
const _curatedMap = new Map(CURATED_SIGNATURE_TRAITS.map((t) => [t.id, t]));

function ensureTraitCatalogCache() {
  if (_cachedAllTraits && _cachedTraitMap) {
    return { list: _cachedAllTraits, map: _cachedTraitMap };
  }
  const list = CURATED_SIGNATURE_TRAITS.slice();
  const map = new Map(_curatedMap);
  const pLen = TRAIT_MATRIX.prefixes.length;
  const dLen = TRAIT_MATRIX.domains.length;
  const tLen = TRAIT_MATRIX.archetypes.length;
  for (let p = 0; p < pLen; p += 1) {
    for (let d = 0; d < dLen; d += 1) {
      for (let t = 0; t < tLen; t += 1) {
        const trait = buildMatrixTrait(p, d, t);
        list.push(trait);
        map.set(trait.id, trait);
      }
    }
  }
  _cachedAllTraits = list;
  _cachedTraitMap = map;
  return { list, map };
}

export function getTotalTraitCount() {
  return (
    CURATED_SIGNATURE_TRAITS.length
    + TRAIT_MATRIX.prefixes.length * TRAIT_MATRIX.domains.length * TRAIT_MATRIX.archetypes.length
  );
}

export function getTraitById(id) {
  if (typeof id !== 'string' || !id.trim()) return null;
  const key = id.trim();
  if (_curatedMap.has(key)) return _curatedMap.get(key);
  if (_cachedTraitMap && _cachedTraitMap.has(key)) return _cachedTraitMap.get(key);

  if (key.startsWith('tx-')) {
    const parts = key.split('-');
    if (parts.length === 4) {
      const pIdx = _prefixIndex.has(parts[1]) ? _prefixIndex.get(parts[1]) : Number(parts[1]);
      const dIdx = _domainIndex.has(parts[2]) ? _domainIndex.get(parts[2]) : Number(parts[2]);
      const tIdx = _archetypeIndex.has(parts[3]) ? _archetypeIndex.get(parts[3]) : Number(parts[3]);
      if (Number.isInteger(pIdx) && Number.isInteger(dIdx) && Number.isInteger(tIdx)) {
        return buildMatrixTrait(pIdx, dIdx, tIdx);
      }
    }
  }
  return null;
}

export function searchTraits(options = {}) {
  const { list } = ensureTraitCatalogCache();
  const query = typeof options.query === 'string' ? options.query.trim().toLowerCase() : '';
  const category = typeof options.category === 'string' ? options.category.trim().toLowerCase() : '';
  const rarity = typeof options.rarity === 'string' ? options.rarity.trim().toLowerCase() : '';
  const curatedOnly = options.curatedOnly === true;
  const limit = clamp(Math.trunc(Number(options.limit ?? 30) || 30), 1, 200);
  const offset = Math.max(0, Math.trunc(Number(options.offset ?? 0) || 0));

  const matched = [];
  for (let i = 0; i < list.length; i += 1) {
    const tr = list[i];
    if (curatedOnly && !tr.curated) continue;
    if (category && tr.category !== category) continue;
    if (rarity && tr.rarity !== rarity) continue;

    if (query) {
      const nameL = tr.name.toLowerCase();
      const idL = tr.id.toLowerCase();
      const hitExact = nameL === query || idL === query;
      const hitPrefix = !hitExact && (nameL.includes(query) || idL.includes(query));
      const hitText = hitExact || hitPrefix
        || tr.summary.toLowerCase().includes(query)
        || tr.storyHook.toLowerCase().includes(query)
        || tr.categoryLabel.toLowerCase().includes(query)
        || tr.rarityLabel.toLowerCase().includes(query);
      if (!hitText) continue;
      const score = (hitExact ? 100 : 0) + (hitPrefix ? 40 : 10) + (tr.curated ? 25 : 0);
      matched.push({ tr, score });
    } else {
      matched.push({ tr, score: tr.curated ? 10 : 0 });
    }
  }

  if (query) {
    matched.sort((a, b) => b.score - a.score);
  }

  const total = matched.length;
  const items = matched.slice(offset, offset + limit).map((x) => x.tr);
  return { total, offset, limit, items };
}

export function rollRandomTraits(count = 3, options = {}, rng = defaultRng) {
  const targetCount = clamp(Math.trunc(Number(count) || 3), 1, 20);
  const opts = options && typeof options === 'object' ? options : {};
  const category = typeof opts.category === 'string' && opts.category.trim() ? opts.category.trim() : '';
  const allowCursed = opts.allowCursed !== false;
  const excludeSet = new Set(Array.isArray(opts.excludeIds) ? opts.excludeIds.map(String) : []);
  const curatedBias = Number.isFinite(Number(opts.curatedBias)) ? clamp(Number(opts.curatedBias), 0, 1) : 0.35;

  const { list } = ensureTraitCatalogCache();
  const byRarity = new Map();
  for (const rKey of Object.keys(TRAIT_RARITIES)) {
    if (!allowCursed && rKey === 'cursed') continue;
    byRarity.set(rKey, { curated: [], matrix: [] });
  }

  for (let i = 0; i < list.length; i += 1) {
    const tr = list[i];
    if (excludeSet.has(tr.id)) continue;
    if (category && tr.category !== category) continue;
    if (!allowCursed && tr.rarity === 'cursed') continue;
    const bucket = byRarity.get(tr.rarity);
    if (!bucket) continue;
    if (tr.curated) bucket.curated.push(tr);
    else bucket.matrix.push(tr);
  }

  const picked = [];
  const pickedIds = new Set(excludeSet);

  for (let n = 0; n < targetCount; n += 1) {
    const activeRarities = [];
    let totalWeight = 0;
    for (const [rKey, bucket] of byRarity.entries()) {
      if (bucket.curated.length + bucket.matrix.length === 0) continue;
      const w = TRAIT_RARITIES[rKey]?.weight || 1;
      activeRarities.push({ rKey, bucket, weight: w });
      totalWeight += w;
    }
    if (activeRarities.length === 0) break;

    let roll = safeRandom(rng) * totalWeight;
    let chosen = activeRarities[activeRarities.length - 1];
    for (const entry of activeRarities) {
      roll -= entry.weight;
      if (roll <= 0) {
        chosen = entry;
        break;
      }
    }

    const useCurated = chosen.bucket.curated.length > 0
      && (chosen.bucket.matrix.length === 0 || safeRandom(rng) < curatedBias);
    const pool = useCurated ? chosen.bucket.curated : chosen.bucket.matrix;
    const idx = Math.floor(safeRandom(rng) * pool.length);
    const trait = pool.splice(idx, 1)[0];
    if (trait && !pickedIds.has(trait.id)) {
      pickedIds.add(trait.id);
      picked.push(trait);
    }
  }

  return picked;
}

export function getActorTraitEffects(actor) {
  const empty = {
    traitIds: [],
    traitNames: [],
    badges: [],
    trustFloor: 0,
    affinityFloor: null,
    bypassTrustLock: false,
    immuneToBetrayal: false,
    skipVerificationNeeded: false,
    sharedFateSacrifice: false,
    betrayalRisk: false,
    highDisguise: false,
    verifyBonus: 0,
    freeVerifyPerAct: 0,
    skipVerifyCooldown: false,
    antiVerifyDc: 0,
    rollBonus: 0,
    soloBonus: 0,
    deceptionBonus: 0,
    pokerSwaps: 0,
    fateRerollBonus: 0,
    critRangeBonus: 0,
    shopDiscountDelta: 0,
    goldBonus: 0,
    goldBonusPct: 0,
    cooldownDelta: 0,
    extraRefreshCharge: 0,
    assistBonus: 0,
    hpBonus: 0,
    qiBonus: 0,
    deathSaveOnce: false,
    resistFatal: 0,
    shurabaTriggerBonus: 0,
    socialRoleGrant: null,
    storyHooks: [],
  };

  if (!actor || typeof actor !== 'object' || !Array.isArray(actor.traits)) {
    return empty;
  }

  const acc = { ...empty, traitIds: [], traitNames: [], badges: [], storyHooks: [] };

  for (const raw of actor.traits) {
    const tr = typeof raw === 'string'
      ? getTraitById(raw)
      : (raw && typeof raw === 'object' ? (raw.effects ? raw : getTraitById(raw.id)) : null);
    if (!tr) continue;

    acc.traitIds.push(tr.id);
    acc.traitNames.push(tr.name);
    if (tr.badge) acc.badges.push(tr.badge);
    if (tr.storyHook) acc.storyHooks.push(`【${tr.name}】${tr.storyHook}`);

    const eff = tr.effects || {};
    if (Number.isFinite(Number(eff.trustFloor))) {
      acc.trustFloor = Math.max(acc.trustFloor, Math.trunc(Number(eff.trustFloor)));
    }
    if (Number.isFinite(Number(eff.affinityFloor))) {
      acc.affinityFloor = acc.affinityFloor == null
        ? Math.trunc(Number(eff.affinityFloor))
        : Math.max(acc.affinityFloor, Math.trunc(Number(eff.affinityFloor)));
    }
    if (eff.bypassTrustLock) acc.bypassTrustLock = true;
    if (eff.immuneToBetrayal) acc.immuneToBetrayal = true;
    if (eff.skipVerificationNeeded) acc.skipVerificationNeeded = true;
    if (eff.sharedFateSacrifice) acc.sharedFateSacrifice = true;
    if (eff.betrayalRisk) acc.betrayalRisk = true;
    if (eff.highDisguise) acc.highDisguise = true;
    if (eff.skipVerifyCooldown) acc.skipVerifyCooldown = true;
    if (eff.deathSaveOnce) acc.deathSaveOnce = true;

    acc.verifyBonus += Number(eff.verifyBonus) || 0;
    acc.freeVerifyPerAct += Number(eff.freeVerifyPerAct) || 0;
    acc.antiVerifyDc += Number(eff.antiVerifyDc) || 0;
    acc.rollBonus += Number(eff.rollBonus) || 0;
    acc.soloBonus += Number(eff.soloBonus) || 0;
    acc.deceptionBonus += Number(eff.deceptionBonus) || 0;
    acc.pokerSwaps += Number(eff.pokerSwaps) || 0;
    acc.fateRerollBonus += Number(eff.fateRerollBonus) || 0;
    acc.critRangeBonus += Number(eff.critRangeBonus) || 0;
    acc.shopDiscountDelta = Number((acc.shopDiscountDelta + (Number(eff.shopDiscountDelta) || 0)).toFixed(3));
    acc.goldBonus += Number(eff.goldBonus) || 0;
    acc.goldBonusPct += Number(eff.goldBonusPct) || 0;
    acc.cooldownDelta += Number(eff.cooldownDelta) || 0;
    acc.extraRefreshCharge += Number(eff.extraRefreshCharge) || 0;
    acc.assistBonus += Number(eff.assistBonus) || 0;
    acc.hpBonus += Number(eff.hpBonus) || 0;
    acc.qiBonus += Number(eff.qiBonus) || 0;
    acc.resistFatal += Number(eff.resistFatal) || 0;
    acc.shurabaTriggerBonus += Number(eff.shurabaTriggerBonus) || 0;
    if (!acc.socialRoleGrant && typeof eff.socialRoleGrant === 'string' && eff.socialRoleGrant) {
      acc.socialRoleGrant = eff.socialRoleGrant;
    }
  }

  // 免疫背叛优先覆盖背刺风险
  if (acc.immuneToBetrayal) {
    acc.betrayalRisk = false;
  }
  acc.shopDiscountDelta = clamp(acc.shopDiscountDelta, -0.45, 0.25);
  return acc;
}

export function ensureActorTraits(actor) {
  if (!actor || typeof actor !== 'object') return actor;
  const rawList = Array.isArray(actor.traits) ? actor.traits : [];
  const seen = new Set();
  const normalized = [];

  for (const item of rawList) {
    const resolved = typeof item === 'string'
      ? getTraitById(item)
      : (item && typeof item === 'object' ? (getTraitById(item.id) || item) : null);
    if (!resolved || !resolved.id || seen.has(resolved.id)) continue;
    seen.add(resolved.id);
    normalized.push({
      id: resolved.id,
      name: resolved.name || resolved.id,
      category: resolved.category || 'destiny',
      categoryLabel: resolved.categoryLabel || TRAIT_CATEGORIES[resolved.category]?.label || '宿命奇遇',
      rarity: resolved.rarity || 'common',
      rarityLabel: resolved.rarityLabel || TRAIT_RARITIES[resolved.rarity]?.label || '普通',
      icon: resolved.icon || '✨',
      badge: resolved.badge || `${resolved.icon || '✨'} ${resolved.name || resolved.id}`,
      summary: resolved.summary || '',
      effects: { ...(resolved.effects || {}) },
      storyHook: resolved.storyHook || '',
      curated: Boolean(resolved.curated),
      ...(resolved.eventTrigger && typeof resolved.eventTrigger === 'object'
        ? {
            eventTrigger: {
              ...(resolved.eventTrigger.everyTurns ? { everyTurns: resolved.eventTrigger.everyTurns } : {}),
              ...(resolved.eventTrigger.triggerCondition ? { triggerCondition: resolved.eventTrigger.triggerCondition } : {}),
              eventSeed: { ...(resolved.eventTrigger.eventSeed || {}) },
            },
          }
        : {}),
    });
  }

  actor.traits = normalized;
  const aggregated = getActorTraitEffects(actor);
  actor.traitEffects = aggregated;
  actor.traitFlags = {
    bypassTrustLock: aggregated.bypassTrustLock,
    immuneToBetrayal: aggregated.immuneToBetrayal,
    skipVerificationNeeded: aggregated.skipVerificationNeeded,
    sharedFateSacrifice: aggregated.sharedFateSacrifice,
    betrayalRisk: aggregated.betrayalRisk,
    highDisguise: aggregated.highDisguise,
    deathSaveOnce: aggregated.deathSaveOnce,
  };
  return actor;
}

export function applyCharacterTraits(state, actorQuery, traitIds, options = {}) {
  const { actor, actorId, isPlayer } = resolveActorEntry(state, actorQuery);
  const replace = options.replace === true;
  const applyOneTimeBonuses = options.applyOneTimeBonuses !== false;

  const rawIds = Array.isArray(traitIds)
    ? traitIds
    : (typeof traitIds === 'string' ? traitIds.split(',').map((s) => s.trim()).filter(Boolean) : []);

  ensureActorTraits(actor);
  const existingIds = replace ? [] : actor.traits.map((t) => t.id);
  const nextList = replace ? [] : actor.traits.slice();
  const seen = new Set(existingIds);
  const newlyApplied = [];

  for (const item of rawIds) {
    const tr = typeof item === 'string'
      ? getTraitById(item)
      : (item && typeof item === 'object' ? (getTraitById(item.id) || item) : null);
    if (!tr || !tr.id || seen.has(tr.id)) continue;
    seen.add(tr.id);
    nextList.push(tr);
    newlyApplied.push(tr);
  }

  actor.traits = nextList;
  ensureActorTraits(actor);
  const eff = actor.traitEffects;

  // 1) 关系信赖/好感底线与生死相依无保留机制
  if (!isPlayer) {
    if (!actor.relationship || typeof actor.relationship !== 'object') {
      actor.relationship = { affinity: 20, trust: 30, stage: '初识', assistBonus: 0, memories: [] };
    }
    if (eff.trustFloor > 0) {
      actor.relationship.trust = clamp(Math.max(Number(actor.relationship.trust) || 0, eff.trustFloor), 0, 100);
    }
    if (eff.affinityFloor != null) {
      actor.relationship.affinity = clamp(Math.max(Number(actor.relationship.affinity) || 0, eff.affinityFloor), -100, 100);
    }
    if (eff.bypassTrustLock || eff.trustFloor >= 100) {
      actor.relationship.trust = Math.max(actor.relationship.trust, eff.trustFloor || 100);
      actor.relationship.bypassTrustLock = true;
      actor.relationship.trustLocked = false;
      actor.sheetOpen = true;
    }
    if (eff.immuneToBetrayal) {
      actor.faction = 'ally';
      actor.factionRevealed = true;
      actor.recruitable = true;
      actor.relationship.immuneToBetrayal = true;
    }
    if (eff.skipVerificationNeeded) {
      actor.relationship.skipVerificationNeeded = true;
      actor.sheetOpen = true;
    }
    if (eff.sharedFateSacrifice) {
      actor.relationship.sharedFateSacrifice = true;
      if (actor.relationship.stage === '初识' || actor.relationship.stage === '熟稔') {
        actor.relationship.stage = '生死挚友';
      }
    }
    if (eff.assistBonus > 0) {
      actor.relationship.traitAssistBonus = eff.assistBonus;
      const baseAssist = Number(actor.relationship.assistBonus) || 0;
      actor.relationship.assistBonus = Math.min(5, Math.max(baseAssist, eff.assistBonus));
    }
  }

  // 2) 伪装与反验真面板同步 (actor.deception)
  if (!actor.deception || typeof actor.deception !== 'object') {
    actor.deception = {};
  }
  const baseAnti = Number.isFinite(Number(actor.deception.baseAntiVerifyDc))
    ? Number(actor.deception.baseAntiVerifyDc)
    : (Number(actor.deception.antiVerifyDc) || 0);
  actor.deception.baseAntiVerifyDc = baseAnti;
  actor.deception.traitAntiVerifyDc = eff.antiVerifyDc;
  actor.deception.antiVerifyDc = Math.max(0, baseAnti + eff.antiVerifyDc);
  actor.deception.deceptionBonus = eff.deceptionBonus;
  actor.deception.highDisguise = eff.highDisguise;
  actor.deception.betrayalRisk = eff.betrayalRisk;
  actor.deception.immuneToBetrayal = eff.immuneToBetrayal;
  actor.deception.bypassTrustLock = eff.bypassTrustLock;
  actor.deception.skipVerificationNeeded = eff.skipVerificationNeeded;
  if (eff.skipVerificationNeeded || eff.bypassTrustLock) {
    actor.deception.verified = true;
    actor.deception.sheetVerified = true;
  }
  if (eff.immuneToBetrayal) {
    actor.deception.isTraitor = false;
    actor.deception.canBetray = false;
  }

  // 3) 经济折扣、商店冷却、一次性资金/生命/精力/命运重投加值（防重复叠加）
  actor.shopDiscountDelta = eff.shopDiscountDelta;
  actor.shopCooldownDelta = eff.cooldownDelta;

  if (!actor._appliedTraitBonuses || typeof actor._appliedTraitBonuses !== 'object') {
    actor._appliedTraitBonuses = {};
  }

  if (applyOneTimeBonuses) {
    for (const tr of actor.traits) {
      if (actor._appliedTraitBonuses[tr.id]) continue;
      actor._appliedTraitBonuses[tr.id] = true;
      const te = tr.effects || {};

      if ((Number(te.goldBonus) || Number(te.goldBonusPct)) && state.economy && typeof state.economy === 'object') {
        const baseBal = Number(state.economy.balance) || 150;
        const pctAdd = Number(te.goldBonusPct) ? Math.round(baseBal * (Number(te.goldBonusPct) / 100)) : 0;
        const flatAdd = Number(te.goldBonus) || 0;
        const totalGoldAdd = Math.max(flatAdd, pctAdd);
        if (totalGoldAdd > 0) {
          state.economy.balance = (Number(state.economy.balance) || 0) + totalGoldAdd;
          state.economy.totalEarned = (Number(state.economy.totalEarned) || 0) + totalGoldAdd;
        }
      }

      if (Number(te.hpBonus) && Number.isFinite(Number(actor.maxHp))) {
        const dHp = Math.trunc(Number(te.hpBonus));
        actor.maxHp = Math.max(1, Number(actor.maxHp) + dHp);
        if (Number.isFinite(Number(actor.hp))) {
          actor.hp = clamp(Number(actor.hp) + dHp, 1, actor.maxHp);
        }
      }

      if (Number(te.qiBonus) && Number.isFinite(Number(actor.maxQi))) {
        const dQi = Math.trunc(Number(te.qiBonus));
        actor.maxQi = Math.max(0, Number(actor.maxQi) + dQi);
        if (Number.isFinite(Number(actor.qi))) {
          actor.qi = clamp(Number(actor.qi) + dQi, 0, actor.maxQi);
        }
      }

      if (isPlayer && Number(te.fateRerollBonus) && state.directorConfig?.rollConfig?.fateRerolls) {
        const fr = state.directorConfig.rollConfig.fateRerolls;
        const add = Math.trunc(Number(te.fateRerollBonus));
        fr.max = Math.max(0, (Number(fr.max) || 2) + add);
        fr.current = Math.max(0, (Number(fr.current) || 0) + add);
      }

      if (Number(te.extraRefreshCharge) && state.characterShops && state.characterShops[actorId]) {
        const cShop = state.characterShops[actorId];
        cShop.conditionRefreshCharges = (Number(cShop.conditionRefreshCharges) || 0) + Math.trunc(Number(te.extraRefreshCharge));
      }
    }
  }

  // 商店折扣率同步（幂等基于 _baseDiscountRate）
  if (isPlayer && state.economy && typeof state.economy === 'object') {
    if (!Number.isFinite(Number(state.economy._baseDiscountRate))) {
      state.economy._baseDiscountRate = Number(state.economy.discountRate) || 1.0;
    }
    state.economy.discountRate = clamp(
      Number((state.economy._baseDiscountRate + eff.shopDiscountDelta).toFixed(3)),
      0.5,
      1.5,
    );
  }

  if (state.characterShops && state.characterShops[actorId]) {
    state.characterShops[actorId].cooldownDelta = eff.cooldownDelta;
  }

  // 4) 天赋授予狼人杀身份（若尚未分配）
  if (eff.socialRoleGrant && WEREWOLF_ROLES[eff.socialRoleGrant] && !actor.socialRole) {
    attachSocialRoleToActor(actor, eff.socialRoleGrant);
  }

  // 5) 自动将事件触发型词条 (event_trigger) 的 eventSeed 注入 state.customEventPool[]（防重）
  const registeredEventIds = [];
  if (state && typeof state === 'object') {
    for (const tr of actor.traits) {
      const seed = tr.eventTrigger && tr.eventTrigger.eventSeed;
      if (!seed || !seed.title) continue;
      if (!Array.isArray(state.customEventPool)) state.customEventPool = [];
      const customId = `trait-ev-${actorId}-${tr.id}`;
      if (!state.customEventPool.some((e) => e && (e.id === customId || e.seedId === customId))) {
        state.customEventPool.push({
          id: customId,
          seedId: customId,
          category: seed.category || 'twist',
          title: seed.title,
          hook: seed.hook || tr.storyHook,
          suggestedImpact: seed.suggestedImpact || tr.summary,
          weight: 22,
          oneShot: false,
          sourceTraitId: tr.id,
          sourceActorId: actorId,
          everyTurns: tr.eventTrigger.everyTurns || null,
          triggerCondition: tr.eventTrigger.triggerCondition || '',
        });
        registeredEventIds.push(customId);
      }
    }
  }

  return {
    ok: true,
    actor,
    actorId,
    isPlayer,
    appliedTraits: actor.traits.slice(),
    newlyApplied,
    aggregatedEffects: eff,
    registeredEventIds,
    summary: `【${actor.name || actorId}】已装备 ${actor.traits.length} 项初始特质：${actor.traits.map((t) => `「${t.name}」`).join('、')}`,
  };
}

export function collectTraitEventTriggers(state) {
  if (!state || typeof state !== 'object') return [];
  const triggers = [];
  for (const { actor, actorId } of getAllActors(state, true)) {
    if (!actor || !Array.isArray(actor.traits)) continue;
    for (const tr of actor.traits) {
      if (tr && tr.eventTrigger && tr.eventTrigger.eventSeed) {
        triggers.push({
          actorId,
          actorName: actor.name || actorId,
          traitId: tr.id,
          traitName: tr.name,
          everyTurns: tr.eventTrigger.everyTurns || null,
          triggerCondition: tr.eventTrigger.triggerCondition || '',
          eventSeed: { ...tr.eventTrigger.eventSeed },
        });
      }
    }
  }
  return triggers;
}

/* -------------------------------------------------------------------------- */
/* 1.3 开局核心词条池 (INITIAL_CORE_TRAITS) 与局中三选一词条觉醒抽卡系统        */
/* -------------------------------------------------------------------------- */

const INITIAL_CORE_TRAIT_ID_LIST = Object.freeze([
  // 羁绊核心 (8)
  'life-and-death-bond',
  'childhood-sweethearts',
  'blood-oath-allies',
  'soul-twins',
  'fated-rivals',
  'secret-crush-tsundere',
  'shuraba-magnet',
  'sworn-protector',
  // 出身核心 (8)
  'fallen-aristocrat',
  'guild-heir',
  'street-urchin-king',
  'exiled-general',
  'forbidden-archive-keeper',
  'clockwork-artisan',
  'sect-outer-prodigy',
  'amnesiac-vessel',
  // 心理博弈核心 (7)
  'master-detective',
  'mind-reader',
  'poker-face',
  'smiling-backstabber',
  'cold-interrogator',
  'double-agent-training',
  'silver-tongued-actor',
  // 检定赌运核心 (6)
  'poker-shark',
  'lucky-star',
  'ace-up-sleeve',
  'coin-whisperer',
  'clutch-miracle',
  'joker-blessing',
  // 商道财源核心 (6)
  'shop-tycoon',
  'black-market-vip',
  'midas-touch',
  'trust-fund-heir',
  'antique-appraiser',
  'caravan-patron',
  // 战斗生存核心 (6)
  'phoenix-spark',
  'lone-wolf',
  'blade-dancer',
  'tactical-commander',
  'venom-immune',
  'aegis-barrier',
  // 宿命奇遇核心 (6)
  'time-looper-dejavu',
  'world-protagonist-halo',
  'transmigrator-notes',
  'abyss-gazer',
  'prophecy-breaker',
  'karmic-mirror',
  // 专属事件体质核心 (9)
  'ev-trait-rival-bounty',
  'ev-trait-lost-inheritance',
  'ev-trait-paranormal-magnet',
  'ev-trait-peach-blossom-storm',
  'ev-trait-mysterious-creditor',
  'ev-trait-time-loop-echo',
  'ev-trait-black-market-invite',
  'ev-trait-ancient-bloodline',
  'ev-trait-stray-cat-blessing',
]);

export const INITIAL_CORE_TRAITS = Object.freeze(
  INITIAL_CORE_TRAIT_ID_LIST
    .map((id) => _curatedMap.get(id))
    .filter(Boolean)
    .map((tr) => Object.freeze({ ...tr, openingCore: true })),
);

const _openingCoreIdSet = new Set(INITIAL_CORE_TRAITS.map((t) => t.id));

export function rollOpeningTraits(count = 3, options = {}, rng = defaultRng) {
  const targetCount = clamp(Math.trunc(Number(count) || 3), 1, 12);
  const opts = options && typeof options === 'object' ? options : {};
  const category = typeof opts.category === 'string' && opts.category.trim() ? opts.category.trim() : '';
  const allowCursed = opts.allowCursed !== false;
  const excludeSet = new Set(Array.isArray(opts.excludeIds) ? opts.excludeIds.map(String) : []);

  const pool = INITIAL_CORE_TRAITS.filter((tr) => {
    if (excludeSet.has(tr.id)) return false;
    if (category && tr.category !== category) return false;
    if (!allowCursed && tr.rarity === 'cursed') return false;
    return true;
  });

  const remaining = pool.slice();
  const picked = [];
  for (let n = 0; n < targetCount && remaining.length > 0; n += 1) {
    let totalWeight = 0;
    for (const tr of remaining) {
      totalWeight += TRAIT_RARITIES[tr.rarity]?.weight || 10;
    }
    let roll = safeRandom(rng) * totalWeight;
    let chosenIdx = remaining.length - 1;
    for (let i = 0; i < remaining.length; i += 1) {
      roll -= TRAIT_RARITIES[remaining[i].rarity]?.weight || 10;
      if (roll <= 0) {
        chosenIdx = i;
        break;
      }
    }
    picked.push(remaining.splice(chosenIdx, 1)[0]);
  }
  return picked;
}

function ensureTraitDraftStore(state) {
  if (!state.traitDrafts || typeof state.traitDrafts !== 'object') {
    state.traitDrafts = {};
  }
  if (!Array.isArray(state.traitDraftHistory)) {
    state.traitDraftHistory = [];
  }
  return state.traitDrafts;
}

export function getPendingTraitDraft(state, actorId = 'pc') {
  if (!state || typeof state !== 'object' || !state.traitDrafts) return null;
  let resolvedId = String(actorId || 'pc');
  try {
    resolvedId = resolveActorEntry(state, actorId).actorId;
  } catch {
    // keep raw key fallback
  }
  const draft = state.traitDrafts[resolvedId] || state.traitDrafts[actorId] || null;
  return draft && draft.status === 'pending' ? draft : null;
}

export function listPendingTraitDrafts(state) {
  if (!state || typeof state !== 'object' || !state.traitDrafts) return [];
  return Object.values(state.traitDrafts).filter((d) => d && d.status === 'pending');
}

export function drawMidGameTraitChoices(state, actorId = 'pc', options = {}, rng = defaultRng) {
  if (!state || typeof state !== 'object') {
    throw new Error('state 必须是合法存档对象。');
  }
  const { actor, actorId: resolvedId } = resolveActorEntry(state, actorId);
  ensureActorTraits(actor);
  const drafts = ensureTraitDraftStore(state);
  const opts = options && typeof options === 'object' ? options : {};

  const count = clamp(Math.trunc(Number(opts.count) || 3), 1, 6);
  const triggerReason = typeof opts.triggerReason === 'string' && opts.triggerReason.trim()
    ? opts.triggerReason.trim()
    : (typeof opts.reason === 'string' && opts.reason.trim() ? opts.reason.trim() : '局中觉醒里程碑');
  const rerollsLeft = Number.isFinite(Number(opts.rerollsLeft))
    ? clamp(Math.trunc(Number(opts.rerollsLeft)), 0, 5)
    : 1;

  const ownedIds = (actor.traits || []).map((t) => t.id);
  const extraExclude = Array.isArray(opts.excludeIds) ? opts.excludeIds.map(String) : [];
  const excludeIds = [...new Set([
    ...ownedIds,
    ...extraExclude,
    ...(opts.excludeOpeningCore === true ? [..._openingCoreIdSet] : []),
  ])];

  // 局中词条觉醒：从全量 4,010 词条库抽取，略微提高精编/稀缺事件词条出现权重，保证每次三选一极具惊喜感
  let choices = rollRandomTraits(
    count,
    {
      category: opts.category,
      allowCursed: opts.allowCursed !== false,
      excludeIds,
      curatedBias: Number.isFinite(Number(opts.curatedBias)) ? Number(opts.curatedBias) : 0.45,
    },
    rng,
  );

  // 若过滤后不足 count，回退放宽 excludeOpeningCore 补足
  if (choices.length < count) {
    const more = rollRandomTraits(
      count - choices.length,
      {
        category: opts.category,
        allowCursed: opts.allowCursed !== false,
        excludeIds: [...new Set([...ownedIds, ...choices.map((c) => c.id)])],
      },
      rng,
    );
    choices = choices.concat(more);
  }

  const draft = {
    draftId: makeUid('tdraft', rng),
    actorId: resolvedId,
    actorName: actor.name || resolvedId,
    reason: triggerReason,
    choices,
    rerollsLeft,
    createdAt: nowIso(),
    status: 'pending',
  };

  drafts[resolvedId] = draft;
  const summary = `✨ 【词条觉醒 · 三选一】「${draft.actorName}」因「${triggerReason}」获得 ${choices.length} 选 1 局中词条觉醒：${choices.map((c) => `「${c.name}」`).join(' / ')}（剩余重随 ${rerollsLeft} 次）`;
  appendStateLog(state, 'trait-draft', `词条觉醒抽卡 · ${draft.actorName}`, summary);

  return {
    ok: true,
    actorId: resolvedId,
    actorName: draft.actorName,
    draft,
    choices: draft.choices,
    rerollsLeft: draft.rerollsLeft,
    summary,
  };
}

export function rerollTraitDraft(state, actorId = 'pc', options = {}, rng = defaultRng) {
  if (!state || typeof state !== 'object') {
    throw new Error('state 必须是合法存档对象。');
  }
  const { actorId: resolvedId } = resolveActorEntry(state, actorId);
  const existing = getPendingTraitDraft(state, resolvedId);
  if (!existing) {
    return {
      ok: false,
      code: 'NO_PENDING_DRAFT',
      summary: `角色「${resolvedId}」当前没有待领取的词条觉醒抽卡。`,
    };
  }
  if ((Number(existing.rerollsLeft) || 0) <= 0) {
    return {
      ok: false,
      code: 'NO_DRAFT_REROLLS',
      draft: existing,
      summary: `本轮词条觉醒的重随次数已耗尽，请从当前候选中三选一领取。`,
    };
  }

  const prevIds = (existing.choices || []).map((c) => c.id);
  const res = drawMidGameTraitChoices(
    state,
    resolvedId,
    {
      ...(options && typeof options === 'object' ? options : {}),
      count: existing.choices.length || 3,
      triggerReason: existing.reason,
      rerollsLeft: existing.rerollsLeft - 1,
      excludeIds: [...prevIds, ...(Array.isArray(options?.excludeIds) ? options.excludeIds : [])],
    },
    rng,
  );
  res.rerolled = true;
  return res;
}

export function claimTraitDraftChoice(state, actorId = 'pc', traitId) {
  if (!state || typeof state !== 'object') {
    throw new Error('state 必须是合法存档对象。');
  }
  const { actor, actorId: resolvedId } = resolveActorEntry(state, actorId);
  const drafts = ensureTraitDraftStore(state);
  const draft = drafts[resolvedId];
  if (!draft || draft.status !== 'pending' || !Array.isArray(draft.choices) || draft.choices.length === 0) {
    return {
      ok: false,
      code: 'NO_PENDING_DRAFT',
      summary: `【${actor.name || resolvedId}】当前没有待领取的局中词条觉醒抽卡。`,
    };
  }

  let chosen = null;
  if (typeof traitId === 'number' && Number.isInteger(traitId)) {
    chosen = draft.choices[traitId] || null;
  } else {
    const key = String(traitId || '').trim();
    chosen = draft.choices.find((c) => c && (c.id === key || c.name === key)) || null;
  }

  if (!chosen) {
    return {
      ok: false,
      code: 'INVALID_DRAFT_CHOICE',
      availableChoiceIds: draft.choices.map((c) => c.id),
      summary: `词条「${String(traitId)}」不在本轮觉醒候选中（可选：${draft.choices.map((c) => `${c.name}[${c.id}]`).join('、')}）。`,
    };
  }

  const appliedResult = applyCharacterTraits(state, resolvedId, [chosen.id]);
  const archived = {
    draftId: draft.draftId,
    actorId: resolvedId,
    actorName: actor.name || resolvedId,
    reason: draft.reason,
    claimedTraitId: chosen.id,
    claimedTraitName: chosen.name,
    skippedIds: draft.choices.filter((c) => c.id !== chosen.id).map((c) => c.id),
    claimedAt: nowIso(),
  };
  state.traitDraftHistory.push(archived);
  if (state.traitDraftHistory.length > 40) {
    state.traitDraftHistory = state.traitDraftHistory.slice(-40);
  }
  delete drafts[resolvedId];

  const summary = `🌟 【词条觉醒完成】「${actor.name || resolvedId}」从「${draft.reason}」三选一中觉醒了新特质：【${chosen.name}】（${chosen.rarityLabel}·${chosen.categoryLabel}）！`;
  appendStateLog(state, 'trait-claim', `觉醒新词条 · ${chosen.name}`, summary);

  return {
    ok: true,
    actorId: resolvedId,
    actorName: actor.name || resolvedId,
    draftId: draft.draftId,
    reason: draft.reason,
    claimedTrait: chosen,
    appliedResult,
    summary,
  };
}

export function compileTraitsPrompt(state) {
  if (!state || typeof state !== 'object') return '';
  const actors = getAllActors(state, true);
  const lines = [];
  const activePacts = [];

  for (const { actor, isPlayer } of actors) {
    if (!actor || !Array.isArray(actor.traits) || actor.traits.length === 0) continue;
    ensureActorTraits(actor);
    const eff = actor.traitEffects;
    const roleTag = isPlayer ? '主角' : '同伴/NPC';
    const traitList = actor.traits
      .map((t) => `【${t.name}】(${t.rarityLabel}/${t.categoryLabel})：${t.summary}`)
      .join('；');
    lines.push(`- ${actor.name || actor.id}（${roleTag}）：${traitList}`);

    if (eff.bypassTrustLock && eff.immuneToBetrayal && eff.sharedFateSacrifice) {
      activePacts.push(
        `💞 铁律誓约【${actor.name} · 生死相依/命运双生】：信赖锁死 ${eff.trustFloor}，角色面板零保留全透明、绝不可背叛主角、无需验真，危难时刻会挺身替主角挡灾，协同检定 +${eff.assistBonus}！`,
      );
    } else if (eff.betrayalRisk && eff.highDisguise) {
      activePacts.push(
        `🎭 暗流警示【${actor.name} · 笑面藏刀】：表面亲近温柔（高好感伪装），实则反验真防线 DC+${eff.antiVerifyDc}，剧情中埋藏高张力反转与背刺暗线！`,
      );
    }
    if (eff.freeVerifyPerAct > 0) {
      activePacts.push(`🧠 读心特权【${actor.name}】：每幕可免费免冷却发起 ${eff.freeVerifyPerAct} 次深层验真读心！`);
    }
    if (eff.deathSaveOnce) {
      activePacts.push(`🔥 涅槃火种【${actor.name}】：遭遇致命击杀时触发一次残血涅槃豁免！`);
    }
    if (eff.storyHooks.length > 0) {
      lines.push(`  ↳ 叙事钩子：${eff.storyHooks.slice(0, 3).join(' ')}`);
    }
  }

  // 丘比特红线连结注入
  if (state.socialDeduction && Array.isArray(state.socialDeduction.loverPair) && state.socialDeduction.loverPair.length === 2) {
    const [idA, idB] = state.socialDeduction.loverPair;
    const a = actors.find((x) => x.actorId === idA)?.actor;
    const b = actors.find((x) => x.actorId === idB)?.actor;
    if (a && b) {
      activePacts.push(`💘 丘比特红线【${a.name} ⇄ ${b.name}】：两人已绑定命运连结，同生共死、休戚与共！`);
    }
  }

  const pendingDrafts = listPendingTraitDrafts(state);
  if (pendingDrafts.length > 0) {
    activePacts.push(
      `✨ 待领取局中词条觉醒：${pendingDrafts.map((d) => `${d.actorName}（${d.reason} · ${d.choices.length}选1）`).join('、')}。`,
    );
  }

  if (lines.length === 0 && activePacts.length === 0) return '';

  return [
    '【角色特质词条与生效誓约（含开局核心词条与局中觉醒词条，持续影响对话、检定与结局走向）】',
    ...lines,
    ...(activePacts.length ? ['【重点生效羁绊/心理法则】', ...activePacts] : []),
    '导演指引：请在剧情对话、微表情描写、检定提示与结局收束中自然呼应以上角色词条；在升级、破关或重大情感里程碑时，可自然奖励一次局中三选一词条觉醒抽卡！',
  ].join('\n');
}

/* -------------------------------------------------------------------------- */
/* 2. 12 经典狼人杀身份与心理博弈技能联动引擎 (WEREWOLF_ROLES)                  */
/* -------------------------------------------------------------------------- */

export const WEREWOLF_ROLES = Object.freeze({
  seer: {
    id: 'seer',
    name: '预言家',
    camp: 'good',
    campLabel: '好人阵营',
    icon: '🔮',
    skillId: 'seer_inspect',
    skillName: '灵视查验',
    defaultCharges: 5,
    description: '查验一名目标的阵营底牌（金水/查杀）；隐狼首验可伪装为金水，二验或高阶验真方可识破。',
  },
  witch: {
    id: 'witch',
    name: '女巫',
    camp: 'good',
    campLabel: '好人阵营',
    icon: '🧪',
    skillId: 'witch_elixir',
    skillName: '双药瓶（解药/毒药）',
    defaultCharges: 2,
    saveCharges: 1,
    poisonCharges: 1,
    description: '拥有限量 1 瓶解药（捞救濒死目标，可配同守同救奶穿规则）与 1 瓶毒药（暗杀并封印猎人/狼王临终反击）。',
  },
  hunter: {
    id: 'hunter',
    name: '猎人',
    camp: 'good',
    campLabel: '好人阵营',
    icon: '🔫',
    skillId: 'hunter_shot',
    skillName: '临终一枪',
    defaultCharges: 1,
    description: '非毒杀出局时可立刻开枪反击带走一名目标；若遭女巫毒杀则无法开枪。',
  },
  guard: {
    id: 'guard',
    name: '守卫',
    camp: 'good',
    campLabel: '好人阵营',
    icon: '🛡️',
    skillId: 'guard_protect',
    skillName: '暗夜守护',
    defaultCharges: 5,
    description: '暗中守护一名目标免遭本轮暗算，但严禁连续两拍守护同一人。',
  },
  knight: {
    id: 'knight',
    name: '骑士',
    camp: 'good',
    campLabel: '好人阵营',
    icon: '⚔️',
    skillId: 'knight_duel',
    skillName: '当众决斗',
    defaultCharges: 1,
    description: '公开亮明骑士底牌发起单挑验真：击穿隐狼伪装！验中狼人/内鬼立毙，误伤好人则自身受罚出局。',
  },
  idiot: {
    id: 'idiot',
    name: '白痴',
    camp: 'good',
    campLabel: '好人阵营',
    icon: '🤡',
    skillId: 'idiot_pardon',
    skillName: '豁免放逐',
    defaultCharges: 1,
    description: '首次被投票放逐时亮出底牌免疫出局 1 次，但此后失去投票权。',
  },
  dreamweaver: {
    id: 'dreamweaver',
    name: '摄梦人',
    camp: 'good',
    campLabel: '好人阵营',
    icon: '🌙',
    skillId: 'dreamweaver_dream',
    skillName: '梦境连结',
    defaultCharges: 5,
    description: '庇护梦中人免疫暗夜伤害；但连续两夜连结同一人会致其梦魇噬魂出局，自身出局亦会连带梦中人。',
  },
  gravekeeper: {
    id: 'gravekeeper',
    name: '守墓人',
    camp: 'good',
    campLabel: '好人阵营',
    icon: '🕯️',
    skillId: 'gravekeeper_autopsy',
    skillName: '验尸查底',
    defaultCharges: 5,
    description: '查验已出局/阵亡角色的真实身份、隐藏底牌与随身秘物。',
  },
  cupid: {
    id: 'cupid',
    name: '丘比特',
    camp: 'good',
    campLabel: '好人/第三方连结',
    icon: '💘',
    skillId: 'cupid_link',
    skillName: '红线连结',
    defaultCharges: 1,
    description: '绑定两名角色命运同生共死并赋予「命运连结」词条；若跨阵营绑定则开启第三方人狼恋！',
  },
  wolf_king: {
    id: 'wolf_king',
    name: '狼王',
    camp: 'wolf',
    campLabel: '狼人/潜伏阵营',
    icon: '🐺',
    skillId: 'wolf_king_bite',
    skillName: '绝命反咬',
    defaultCharges: 1,
    description: '非毒杀出局时可悍然反扑拉一名目标垫背；被女巫毒杀则无法发动。',
  },
  hidden_wolf: {
    id: 'hidden_wolf',
    name: '隐狼',
    camp: 'wolf',
    campLabel: '狼人/潜伏阵营',
    icon: '🕶️',
    skillId: 'hidden_wolf_veil',
    skillName: '深度潜伏',
    defaultCharges: 1,
    description: '自带首验伪装屏障：对预言家首次常规查验免疫并显示为金水，但会被骑士当众决斗或高阶验真击穿。',
  },
  mixed_blood: {
    id: 'mixed_blood',
    name: '混血儿',
    camp: 'neutral',
    campLabel: '阵营追随者',
    icon: '🦎',
    skillId: 'mixed_blood_idol',
    skillName: '暗认榜样',
    defaultCharges: 1,
    description: '开局暗中认一名角色为榜样，隐秘跟随其真实阵营胜负，但表面查验仍显露为友方金水。',
  },
});

function ensureSocialDeductionState(state) {
  if (!state.socialDeduction || typeof state.socialDeduction !== 'object') {
    state.socialDeduction = {
      enabled: true,
      round: 1,
      rules: { sameGuardSaveKills: true },
      nightActions: {
        guardedTargetId: null,
        guardActorId: null,
        savedTargetId: null,
        poisonedTargetId: null,
        dreamedTargetId: null,
        dreamweaverId: null,
      },
      loverPair: null,
      loverCamp: null,
      eliminatedIds: [],
      pendingRetaliation: null,
      history: [],
    };
  }
  const sd = state.socialDeduction;
  if (!sd.rules || typeof sd.rules !== 'object') sd.rules = { sameGuardSaveKills: true };
  if (typeof sd.rules.sameGuardSaveKills !== 'boolean') sd.rules.sameGuardSaveKills = true;
  if (!sd.nightActions || typeof sd.nightActions !== 'object') sd.nightActions = {};
  if (!Array.isArray(sd.eliminatedIds)) sd.eliminatedIds = [];
  if (!Array.isArray(sd.history)) sd.history = [];
  if (!Number.isFinite(Number(sd.round)) || Number(sd.round) < 1) sd.round = 1;
  return sd;
}

function attachSocialRoleToActor(actor, roleId) {
  const def = WEREWOLF_ROLES[roleId];
  if (!def) {
    const err = new Error(`未知狼人杀身份：${String(roleId)}`);
    err.code = 'UNKNOWN_WEREWOLF_ROLE';
    throw err;
  }
  const charges = {};
  if (roleId === 'witch') {
    charges.witch_save = def.saveCharges;
    charges.witch_poison = def.poisonCharges;
  } else {
    charges[def.skillId] = def.defaultCharges;
  }
  actor.socialRole = {
    roleId: def.id,
    name: def.name,
    camp: def.camp,
    campLabel: def.campLabel,
    icon: def.icon,
    skillId: def.skillId,
    skillName: def.skillName,
    description: def.description,
    revealed: false,
    charges,
    veilCharges: roleId === 'hidden_wolf' ? 1 : 0,
    votingRights: true,
    pardonUsed: false,
    idolActorId: null,
    followingCamp: def.camp,
    lastTargetId: null,
    activeDreamTargetId: null,
    exitCause: null,
    canRetaliateOnExit: roleId === 'hunter' || roleId === 'wolf_king',
  };
  return actor.socialRole;
}

function isActorTrueWolf(actor) {
  if (!actor || typeof actor !== 'object') return false;
  if (actor.traitEffects?.immuneToBetrayal || actor.traitFlags?.immuneToBetrayal) return false;
  const sr = actor.socialRole;
  if (sr && (sr.camp === 'wolf' || sr.roleId === 'wolf_king' || sr.roleId === 'hidden_wolf')) {
    return true;
  }
  if (actor.faction === 'undercover-traitor' || actor.faction === 'hostile') {
    return true;
  }
  return false;
}

function isActorEliminated(actor) {
  if (!actor || typeof actor !== 'object') return false;
  return actor.lifeStatus === 'dead' || actor.lifeStatus === 'mia_exited' || actor.lifeStatus === 'incapacitated';
}

function eliminateActorInSocial(state, actor, cause = 'eliminated') {
  const sd = ensureSocialDeductionState(state);
  const law = state.directorConfig?.resurrectionLaw || 'mystic-revival';
  const preventLethal = law === 'story-armor';
  const targetStatus = preventLethal ? 'incapacitated' : 'dead';

  actor.lifeStatus = targetStatus;
  actor.hp = preventLethal ? Math.max(1, Number(actor.hp) || 1) : 0;
  actor.status = cause === 'voted_out'
    ? '已放逐出局'
    : (cause === 'poisoned' ? '中毒身亡' : (cause === 'knight_duel' ? '决斗伏诛' : '已出局'));

  if (actor.socialRole && typeof actor.socialRole === 'object') {
    actor.socialRole.exitCause = cause;
  }

  const aid = actor.id || actor.name;
  if (!sd.eliminatedIds.includes(aid)) {
    sd.eliminatedIds.push(aid);
  }

  // 检查联带出局（丘比特红线 & 摄梦人梦中人）
  const chainEliminations = [];
  const allActors = getAllActors(state, true);

  if (Array.isArray(sd.loverPair) && sd.loverPair.includes(aid)) {
    const partnerId = sd.loverPair.find((x) => x !== aid);
    const partner = allActors.find((x) => x.actorId === partnerId)?.actor;
    if (partner && !isActorEliminated(partner)) {
      partner.lifeStatus = targetStatus;
      partner.hp = preventLethal ? Math.max(1, Number(partner.hp) || 1) : 0;
      partner.status = '殉情连带出局（丘比特红线）';
      if (partner.socialRole) partner.socialRole.exitCause = 'lover_chain';
      if (!sd.eliminatedIds.includes(partnerId)) sd.eliminatedIds.push(partnerId);
      chainEliminations.push({
        actorId: partnerId,
        name: partner.name || partnerId,
        reason: '丘比特红线同生共死殉情连带出局',
      });
    }
  }

  if (actor.socialRole?.roleId === 'dreamweaver' && actor.socialRole.activeDreamTargetId) {
    const dreamId = actor.socialRole.activeDreamTargetId;
    const dreamer = allActors.find((x) => x.actorId === dreamId)?.actor;
    if (dreamer && !isActorEliminated(dreamer)) {
      dreamer.lifeStatus = targetStatus;
      dreamer.hp = preventLethal ? Math.max(1, Number(dreamer.hp) || 1) : 0;
      dreamer.status = '梦境崩塌连带出局（摄梦人牵连）';
      if (dreamer.socialRole) dreamer.socialRole.exitCause = 'dream_chain';
      if (!sd.eliminatedIds.includes(dreamId)) sd.eliminatedIds.push(dreamId);
      chainEliminations.push({
        actorId: dreamId,
        name: dreamer.name || dreamId,
        reason: '摄梦人出局导致梦中人连带出局',
      });
    }
  }

  // 检查猎人/狼王临终反击触发权
  let pendingRetaliation = null;
  if (
    actor.socialRole
    && (actor.socialRole.roleId === 'hunter' || actor.socialRole.roleId === 'wolf_king')
    && cause !== 'poisoned'
  ) {
    const skillId = actor.socialRole.skillId;
    if ((actor.socialRole.charges?.[skillId] || 0) > 0) {
      pendingRetaliation = {
        actorId: aid,
        name: actor.name || aid,
        roleId: actor.socialRole.roleId,
        skillId,
        skillName: actor.socialRole.skillName,
      };
      sd.pendingRetaliation = pendingRetaliation;
    }
  }

  return { eliminatedId: aid, lifeStatus: actor.lifeStatus, cause, chainEliminations, pendingRetaliation };
}

export function advanceSocialRound(state) {
  const sd = ensureSocialDeductionState(state);
  sd.round += 1;
  sd.nightActions = {
    guardedTargetId: null,
    guardActorId: null,
    savedTargetId: null,
    poisonedTargetId: null,
    dreamedTargetId: null,
    dreamweaverId: null,
  };
  return { round: sd.round };
}

export function assignSocialRoles(state, roleMapOrAuto = 'auto', rng = defaultRng) {
  if (!state || typeof state !== 'object') {
    throw new Error('state 必须是合法存档对象。');
  }
  const sd = ensureSocialDeductionState(state);
  const assigned = [];

  if (roleMapOrAuto && typeof roleMapOrAuto === 'object' && roleMapOrAuto.mode !== 'auto') {
    for (const [actorKey, roleId] of Object.entries(roleMapOrAuto)) {
      if (!WEREWOLF_ROLES[roleId]) {
        const err = new Error(`不支持的狼人杀身份：${String(roleId)}`);
        err.code = 'UNKNOWN_WEREWOLF_ROLE';
        throw err;
      }
      const { actor, actorId } = resolveActorEntry(state, actorKey);
      // 免疫背叛的生死相依角色禁止被分配为狼人阵营
      if (actor.traitEffects?.immuneToBetrayal && WEREWOLF_ROLES[roleId].camp === 'wolf') {
        const err = new Error(`「${actor.name || actorId}」拥有免疫背叛誓约，无法分配狼人阵营身份！`);
        err.code = 'IMMUNE_TO_BETRAYAL_ROLE_CONFLICT';
        throw err;
      }
      const sr = attachSocialRoleToActor(actor, roleId);
      assigned.push({ actorId, name: actor.name || actorId, roleId: sr.roleId, roleName: sr.name, camp: sr.camp });
    }
  } else {
    const includeNpcs = Boolean(roleMapOrAuto && roleMapOrAuto.includeNpcs);
    const actors = getAllActors(state, includeNpcs);
    const total = actors.length;
    const wolfCount = total >= 7 ? 2 : (total >= 3 ? 1 : 0);
    const wolfPool = shuffleArray(['hidden_wolf', 'wolf_king'], rng);
    const goodPool = shuffleArray(
      ['seer', 'witch', 'guard', 'knight', 'hunter', 'idiot', 'dreamweaver', 'gravekeeper', 'cupid', 'mixed_blood'],
      rng,
    );

    // 免疫背叛角色优先拿好人身份
    const eligibleForWolf = actors.filter((a) => !(a.actor.traitEffects?.immuneToBetrayal || a.actor.traitFlags?.immuneToBetrayal));
    const shuffledWolfCandidates = shuffleArray(eligibleForWolf, rng);
    const chosenWolfIds = new Set(shuffledWolfCandidates.slice(0, wolfCount).map((a) => a.actorId));

    let wIdx = 0;
    let gIdx = 0;
    for (const entry of actors) {
      let roleId;
      if (chosenWolfIds.has(entry.actorId)) {
        roleId = wolfPool[wIdx % wolfPool.length];
        wIdx += 1;
      } else {
        roleId = goodPool[gIdx % goodPool.length];
        gIdx += 1;
      }
      const sr = attachSocialRoleToActor(entry.actor, roleId);
      assigned.push({
        actorId: entry.actorId,
        name: entry.actor.name || entry.actorId,
        roleId: sr.roleId,
        roleName: sr.name,
        camp: sr.camp,
      });
    }
  }

  sd.history.push({
    id: makeUid('sr', rng),
    round: sd.round,
    action: 'assign_roles',
    count: assigned.length,
    time: nowIso(),
  });

  return {
    ok: true,
    round: sd.round,
    assigned,
    summary: `已秘密分发 ${assigned.length} 份心理博弈底牌（迷雾遮蔽，仅 GM 与角色本人可见）。`,
  };
}

export function maskSocialRolesForPlayer(state, options = {}) {
  if (!state || typeof state !== 'object') return state;
  if (options.gmView === true) return state;
  const viewerActorId = String(options.viewerActorId || 'pc').toLowerCase();

  const maskOne = (actor) => {
    if (!actor || typeof actor !== 'object' || !actor.socialRole) return;
    const aid = String(actor.id || '').toLowerCase();
    const isSelf = aid === viewerActorId || (viewerActorId === 'pc' && actor === state.player);
    if (isSelf || actor.socialRole.revealed === true) return;
    actor.socialRole = {
      roleId: 'unknown',
      name: '🔒 迷雾底牌',
      camp: 'unknown',
      campLabel: '阵营未明',
      icon: '❓',
      revealed: false,
      votingRights: actor.socialRole.votingRights !== false,
    };
  };

  if (state.player) maskOne(state.player);
  if (Array.isArray(state.party)) state.party.forEach(maskOne);
  if (Array.isArray(state.npcs)) state.npcs.forEach(maskOne);
  return state;
}

export function useWerewolfSkill(state, params = {}, rng = defaultRng) {
  if (!state || typeof state !== 'object') {
    throw new Error('state 必须是合法存档对象。');
  }
  const sd = ensureSocialDeductionState(state);
  const { actor, actorId } = resolveActorEntry(state, params.actorId || params.actor);
  const sr = actor.socialRole;
  if (!sr || !WEREWOLF_ROLES[sr.roleId]) {
    return {
      ok: false,
      code: 'NO_SOCIAL_ROLE',
      verdict: 'no_role',
      narrativePrompt: `【${actor.name || actorId}】尚未分配狼人心理博弈身份，无法发动身份技能。`,
      stateDelta: {},
    };
  }

  let skillId = String(params.skillId || sr.skillId || '').trim();
  if (sr.roleId === 'witch' && (skillId === 'witch_elixir' || !skillId)) {
    skillId = params.elixirMode === 'poison' ? 'witch_poison' : 'witch_save';
  }

  // 允许猎人/狼王在刚出局时发动临终技能，其余角色出局后禁止主动发动
  const isRetaliationSkill = skillId === 'hunter_shot' || skillId === 'wolf_king_bite';
  if (isActorEliminated(actor) && !isRetaliationSkill) {
    return {
      ok: false,
      code: 'ACTOR_ELIMINATED',
      verdict: 'actor_eliminated',
      narrativePrompt: `【${actor.name || actorId}】已出局，无法发动「${sr.skillName}」。`,
      stateDelta: {},
    };
  }

  const targetEntry = params.targetActorId
    ? resolveActorEntry(state, params.targetActorId)
    : null;
  const target = targetEntry ? targetEntry.actor : null;
  const targetId = targetEntry ? targetEntry.actorId : null;

  const recordSkillHistory = (entry) => {
    sd.history.push({ id: makeUid('wsk', rng), round: sd.round, actorId, skillId, targetId, ...entry, time: nowIso() });
    appendStateLog(state, 'social-skill', `狼人博弈 · ${sr.name}`, entry.narrativePrompt);
  };

  // ---- 1) 预言家：灵视查验 (seer_inspect) ----
  if (skillId === 'seer_inspect') {
    if (!target) {
      return { ok: false, code: 'TARGET_REQUIRED', verdict: 'target_required', narrativePrompt: '预言家查验需要指定一名目标。', stateDelta: {} };
    }
    const left = Number(sr.charges.seer_inspect ?? 0);
    if (left <= 0) {
      return { ok: false, code: 'NO_CHARGES', verdict: 'no_charges', narrativePrompt: '预言家本局灵视查验次数已耗尽。', stateDelta: {} };
    }
    sr.charges.seer_inspect = left - 1;

    const highTierVerify = params.highTierVerify === true;
    const isHiddenWolf = target.socialRole?.roleId === 'hidden_wolf';
    let appearedCamp = isActorTrueWolf(target) ? 'wolf' : 'good';
    let veilAbsorbed = false;

    if (isHiddenWolf && !highTierVerify && (Number(target.socialRole.veilCharges) || 0) > 0) {
      target.socialRole.veilCharges -= 1;
      appearedCamp = 'good';
      veilAbsorbed = true;
    }

    const verdict = appearedCamp === 'wolf' ? 'wolf_kill' : 'gold_water';
    const verdictLabel = appearedCamp === 'wolf' ? '查杀（狼人/潜伏敌对阵营）' : '金水（友方好人阵营）';
    const narrativePrompt = veilAbsorbed
      ? `🔮 【${actor.name}（预言家）】暗中查验「${target.name}」，灵视回馈为【金水（友方）】——但隐狼的深度潜伏屏障已悄然消耗（下次查验或骑士决斗将直接识破）！`
      : `🔮 【${actor.name}（预言家）】对「${target.name}」施展灵视查验，结果明确显示：【${verdictLabel}】！`;

    const res = {
      ok: true,
      verdict,
      verdictLabel,
      appearedCamp,
      veilAbsorbed,
      remainingCharges: sr.charges.seer_inspect,
      narrativePrompt,
      stateDelta: { inspectedTargetId: targetId, verdict, veilAbsorbed },
    };
    recordSkillHistory(res);
    return res;
  }

  // ---- 2) 女巫：解药 (witch_save) ----
  if (skillId === 'witch_save') {
    if (!target) {
      return { ok: false, code: 'TARGET_REQUIRED', verdict: 'target_required', narrativePrompt: '使用解药需要指定救治目标。', stateDelta: {} };
    }
    const left = Number(sr.charges.witch_save ?? 0);
    if (left <= 0) {
      return { ok: false, code: 'NO_ELIXIR_SAVE', verdict: 'no_charges', narrativePrompt: '女巫的解药已经用尽。', stateDelta: {} };
    }
    sr.charges.witch_save = left - 1;
    sd.nightActions.savedTargetId = targetId;

    // 同守同救奶穿规则检查
    const guardedSameTarget = sd.nightActions.guardedTargetId === targetId;
    if (guardedSameTarget && sd.rules.sameGuardSaveKills) {
      const elim = eliminateActorInSocial(state, target, 'double_protect_backfire');
      const narrativePrompt = `🧪💥 【同守同救 · 奶穿反噬！】女巫「${actor.name}」的解药与守卫的暗夜守护在「${target.name}」体内剧烈冲突，反而导致「${target.name}」当场失衡出局！`;
      const res = {
        ok: true,
        verdict: 'double_protect_backfire',
        backfireKill: true,
        remainingCharges: sr.charges.witch_save,
        narrativePrompt,
        stateDelta: { targetId, ...elim },
      };
      recordSkillHistory(res);
      return res;
    }

    target.lifeStatus = 'active';
    if (Number.isFinite(Number(target.maxHp))) {
      target.hp = Math.max(Math.ceil(Number(target.maxHp) * 0.5), Number(target.hp) || 1);
    }
    target.status = '女巫解药救回';
    const narrativePrompt = `🧪✨ 【${actor.name}（女巫）】倾倒限量解药，成功将濒危的「${target.name}」从鬼门关捞回！`;
    const res = {
      ok: true,
      verdict: 'saved',
      backfireKill: false,
      remainingCharges: sr.charges.witch_save,
      narrativePrompt,
      stateDelta: { targetId, lifeStatus: 'active', hp: target.hp },
    };
    recordSkillHistory(res);
    return res;
  }

  // ---- 3) 女巫：毒药 (witch_poison) ----
  if (skillId === 'witch_poison') {
    if (!target) {
      return { ok: false, code: 'TARGET_REQUIRED', verdict: 'target_required', narrativePrompt: '使用毒药需要指定暗杀目标。', stateDelta: {} };
    }
    const left = Number(sr.charges.witch_poison ?? 0);
    if (left <= 0) {
      return { ok: false, code: 'NO_ELIXIR_POISON', verdict: 'no_charges', narrativePrompt: '女巫的毒药已经用尽。', stateDelta: {} };
    }
    sr.charges.witch_poison = left - 1;
    sd.nightActions.poisonedTargetId = targetId;

    const elim = eliminateActorInSocial(state, target, 'poisoned');
    const narrativePrompt = `☠️ 【${actor.name}（女巫）】暗中投下致命剧毒，「${target.name}」无声倒下（若为猎人或狼王，临终反击技能已被剧毒封印）！`;
    const res = {
      ok: true,
      verdict: 'poisoned_kill',
      remainingCharges: sr.charges.witch_poison,
      narrativePrompt,
      stateDelta: { targetId, ...elim },
    };
    recordSkillHistory(res);
    return res;
  }

  // ---- 4) 守卫：暗夜守护 (guard_protect) ----
  if (skillId === 'guard_protect') {
    if (!target) {
      return { ok: false, code: 'TARGET_REQUIRED', verdict: 'target_required', narrativePrompt: '守卫需要指定本拍守护对象。', stateDelta: {} };
    }
    if (sr.lastTargetId && sr.lastTargetId === targetId) {
      return {
        ok: false,
        code: 'GUARD_NO_CONSECUTIVE_SAME_TARGET',
        verdict: 'rejected_repeat',
        narrativePrompt: `🛡️ 守卫铁律禁止连续两拍守护同一人（「${target.name}」上一拍已受守护，请另择目标）。`,
        stateDelta: { lastTargetId: sr.lastTargetId },
      };
    }
    const left = Number(sr.charges.guard_protect ?? 0);
    if (left <= 0) {
      return { ok: false, code: 'NO_CHARGES', verdict: 'no_charges', narrativePrompt: '守卫本局暗夜守护次数已耗尽。', stateDelta: {} };
    }
    sr.charges.guard_protect = left - 1;
    sr.lastTargetId = targetId;
    sd.nightActions.guardedTargetId = targetId;
    sd.nightActions.guardActorId = actorId;

    // 若女巫本轮已对同一人提前下了解药，且开启同守奶穿，也触发检查
    if (sd.nightActions.savedTargetId === targetId && sd.rules.sameGuardSaveKills) {
      const elim = eliminateActorInSocial(state, target, 'double_protect_backfire');
      const narrativePrompt = `🛡️💥 【同守同救 · 奶穿反噬！】守卫「${actor.name}」与女巫解药同时作用于「${target.name}」，药力与护盾冲突致其出局！`;
      const res = {
        ok: true,
        verdict: 'double_protect_backfire',
        backfireKill: true,
        narrativePrompt,
        stateDelta: { targetId, ...elim },
      };
      recordSkillHistory(res);
      return res;
    }

    const narrativePrompt = `🛡️ 【${actor.name}（守卫）】隐入夜幕，为「${target.name}」筑起本拍暗夜守护（下拍不可重复守护此人）。`;
    const res = {
      ok: true,
      verdict: 'protected',
      remainingCharges: sr.charges.guard_protect,
      narrativePrompt,
      stateDelta: { guardedTargetId: targetId, lastTargetId: targetId },
    };
    recordSkillHistory(res);
    return res;
  }

  // ---- 5) 骑士：当众决斗 (knight_duel) ----
  if (skillId === 'knight_duel') {
    if (!target) {
      return { ok: false, code: 'TARGET_REQUIRED', verdict: 'target_required', narrativePrompt: '骑士当众决斗需要指定挑战目标。', stateDelta: {} };
    }
    const left = Number(sr.charges.knight_duel ?? 0);
    if (left <= 0) {
      return { ok: false, code: 'NO_CHARGES', verdict: 'no_charges', narrativePrompt: '骑士的当众决斗已发动过。', stateDelta: {} };
    }
    sr.charges.knight_duel = left - 1;
    sr.revealed = true;

    // 骑士决斗无视隐狼首验屏障，直击真实阵营！
    const targetIsWolf = isActorTrueWolf(target);
    if (targetIsWolf) {
      if (target.socialRole) target.socialRole.revealed = true;
      target.factionRevealed = true;
      const elim = eliminateActorInSocial(state, target, 'knight_duel');
      const narrativePrompt = `⚔️🔥 【骑士亮剑 · 当众伏诛！】「${actor.name}」当众翻开【骑士】底牌拔剑直指「${target.name}」——寒芒撕裂一切伪装，潜伏者「${target.name}」（${target.socialRole?.name || '内鬼'}）当场伏诛出局！`;
      const res = {
        ok: true,
        verdict: 'duel_hit_traitor',
        targetWasTraitor: true,
        narrativePrompt,
        stateDelta: { knightRevealed: true, eliminatedTarget: elim },
      };
      recordSkillHistory(res);
      return res;
    }

    // 误伤好人：骑士自身受罚出局，目标洗清嫌疑
    target.clearedByKnight = true;
    const elimSelf = eliminateActorInSocial(state, actor, 'knight_misfire');
    const narrativePrompt = `⚔️💔 【骑士误伤 · 以死谢罪！】「${actor.name}」亮牌决斗「${target.name}」，但「${target.name}」乃清白友方！骑士折剑受罚当场出局，「${target.name}」彻底洗清嫌疑！`;
    const res = {
      ok: true,
      verdict: 'duel_misfire_knight_falls',
      targetWasTraitor: false,
      narrativePrompt,
      stateDelta: { knightRevealed: true, clearedTargetId: targetId, eliminatedKnight: elimSelf },
    };
    recordSkillHistory(res);
    return res;
  }

  // ---- 6) 猎人 / 狼王：临终一枪 / 绝命反咬 (hunter_shot / wolf_king_bite) ----
  if (skillId === 'hunter_shot' || skillId === 'wolf_king_bite') {
    if (!target) {
      return { ok: false, code: 'TARGET_REQUIRED', verdict: 'target_required', narrativePrompt: '临终反击需要指定带走的目标。', stateDelta: {} };
    }
    if (sr.exitCause === 'poisoned') {
      return {
        ok: false,
        code: 'BLOCKED_BY_POISON',
        verdict: 'blocked_by_poison',
        narrativePrompt: `☠️ 「${actor.name}」因遭女巫剧毒暗杀，临终反击技能已被彻底封印，无法开枪/反咬！`,
        stateDelta: {},
      };
    }
    const left = Number(sr.charges[skillId] ?? 0);
    if (left <= 0) {
      return { ok: false, code: 'NO_CHARGES', verdict: 'no_charges', narrativePrompt: '临终反击次数已用尽。', stateDelta: {} };
    }
    sr.charges[skillId] = left - 1;
    sr.revealed = true;
    if (sd.pendingRetaliation && sd.pendingRetaliation.actorId === actorId) {
      sd.pendingRetaliation = null;
    }

    const elim = eliminateActorInSocial(state, target, skillId);
    const label = skillId === 'hunter_shot' ? '🔫 【猎人临终一枪】' : '🐺 【狼王绝命反咬】';
    const narrativePrompt = `${label}「${actor.name}」在倒下前悍然发动反击，精准带走「${target.name}」共同出局！`;
    const res = {
      ok: true,
      verdict: skillId === 'hunter_shot' ? 'hunter_revenge_kill' : 'wolf_king_bite_kill',
      narrativePrompt,
      stateDelta: { targetId, ...elim },
    };
    recordSkillHistory(res);
    return res;
  }

  // ---- 7) 白痴：主动/触发亮牌豁免 (idiot_pardon) ----
  if (skillId === 'idiot_pardon') {
    if (sr.pardonUsed || (sr.charges.idiot_pardon ?? 0) <= 0) {
      return { ok: false, code: 'PARDON_ALREADY_USED', verdict: 'no_charges', narrativePrompt: '白痴的豁免放逐机会已耗尽。', stateDelta: {} };
    }
    sr.pardonUsed = true;
    sr.charges.idiot_pardon = 0;
    sr.revealed = true;
    sr.votingRights = false;
    actor.lifeStatus = 'active';
    const narrativePrompt = `🤡 【白痴亮牌 · 豁免放逐！】「${actor.name}」摊开白痴底牌免疫本次放逐，保住性命但此后失去投票权！`;
    const res = {
      ok: true,
      verdict: 'idiot_pardoned',
      narrativePrompt,
      stateDelta: { actorId, revealed: true, votingRights: false },
    };
    recordSkillHistory(res);
    return res;
  }

  // ---- 8) 摄梦人：梦境连结 (dreamweaver_dream) ----
  if (skillId === 'dreamweaver_dream') {
    if (!target) {
      return { ok: false, code: 'TARGET_REQUIRED', verdict: 'target_required', narrativePrompt: '摄梦人需要指定梦境连结目标。', stateDelta: {} };
    }
    const left = Number(sr.charges.dreamweaver_dream ?? 0);
    if (left <= 0) {
      return { ok: false, code: 'NO_CHARGES', verdict: 'no_charges', narrativePrompt: '摄梦人梦境连结次数已耗尽。', stateDelta: {} };
    }
    sr.charges.dreamweaver_dream = left - 1;
    const isConsecutive = sr.lastTargetId === targetId;
    sr.lastTargetId = targetId;
    sr.activeDreamTargetId = targetId;
    sd.nightActions.dreamedTargetId = targetId;
    sd.nightActions.dreamweaverId = actorId;

    if (isConsecutive) {
      const elim = eliminateActorInSocial(state, target, 'dream_overload');
      sr.activeDreamTargetId = null;
      const narrativePrompt = `🌙💀 【连梦噬魂！】摄梦人「${actor.name}」连续两夜将「${target.name}」拉入深层梦境，梦境过载导致「${target.name}」沉睡不醒而出局！`;
      const res = {
        ok: true,
        verdict: 'dream_overload_kill',
        consecutiveDreamKill: true,
        narrativePrompt,
        stateDelta: { targetId, ...elim },
      };
      recordSkillHistory(res);
      return res;
    }

    const narrativePrompt = `🌙✨ 【${actor.name}（摄梦人）】将「${target.name}」接入安宁梦境，本轮免受暗夜伤害（若下拍再次连结此人将触发连梦噬魂）！`;
    const res = {
      ok: true,
      verdict: 'dream_shielded',
      consecutiveDreamKill: false,
      narrativePrompt,
      stateDelta: { dreamedTargetId: targetId },
    };
    recordSkillHistory(res);
    return res;
  }

  // ---- 9) 守墓人：验尸查底 (gravekeeper_autopsy) ----
  if (skillId === 'gravekeeper_autopsy') {
    if (!target) {
      return { ok: false, code: 'TARGET_REQUIRED', verdict: 'target_required', narrativePrompt: '守墓人需要指定一名已出局/阵亡目标进行验尸查底。', stateDelta: {} };
    }
    if (!isActorEliminated(target)) {
      return {
        ok: false,
        code: 'TARGET_NOT_ELIMINATED',
        verdict: 'target_still_alive',
        narrativePrompt: `🕯️ 「${target.name}」仍在队存活，守墓人仅能对已出局/阵亡角色进行验尸查底。`,
        stateDelta: {},
      };
    }
    const left = Number(sr.charges.gravekeeper_autopsy ?? 0);
    if (left <= 0) {
      return { ok: false, code: 'NO_CHARGES', verdict: 'no_charges', narrativePrompt: '守墓人验尸次数已耗尽。', stateDelta: {} };
    }
    sr.charges.gravekeeper_autopsy = left - 1;
    if (target.socialRole) target.socialRole.revealed = true;
    target.factionRevealed = true;
    const revealedSecrets = [];
    if (Array.isArray(target.hiddenSecrets)) {
      for (const s of target.hiddenSecrets) {
        if (s && typeof s === 'object') {
          s.revealed = true;
          revealedSecrets.push(s.truth || s.hint);
        }
      }
    }
    const hiddenItems = Array.isArray(target.items) ? target.items.slice() : [];
    const roleName = target.socialRole?.name || '无特殊身份';
    const campLabel = target.socialRole?.campLabel || target.faction || '未知';
    const narrativePrompt = `🕯️ 【守墓人验尸查底】「${actor.name}」查验已出局的「${target.name}」，确认其真实底牌为【${roleName}（${campLabel}）】${revealedSecrets.length ? `，并揭出隐藏秘辛：${revealedSecrets.join('；')}` : ''}！`;
    const res = {
      ok: true,
      verdict: 'autopsy_revealed',
      revealedRole: target.socialRole ? { ...target.socialRole } : null,
      revealedSecrets,
      hiddenItems,
      narrativePrompt,
      stateDelta: { targetId, roleName, campLabel, revealedSecrets, hiddenItems },
    };
    recordSkillHistory(res);
    return res;
  }

  // ---- 10) 丘比特：红线连结 (cupid_link) ----
  if (skillId === 'cupid_link') {
    if (!target || !params.secondaryTargetId) {
      return { ok: false, code: 'TWO_TARGETS_REQUIRED', verdict: 'targets_required', narrativePrompt: '丘比特红线连结需要指定两名不同角色。', stateDelta: {} };
    }
    const secondEntry = resolveActorEntry(state, params.secondaryTargetId);
    const second = secondEntry.actor;
    const secondId = secondEntry.actorId;
    if (targetId === secondId) {
      return { ok: false, code: 'SAME_TARGET', verdict: 'same_target', narrativePrompt: '红线连结的两名角色不能是同一人。', stateDelta: {} };
    }
    const left = Number(sr.charges.cupid_link ?? 0);
    if (left <= 0) {
      return { ok: false, code: 'NO_CHARGES', verdict: 'no_charges', narrativePrompt: '丘比特的红线已经系出。', stateDelta: {} };
    }
    sr.charges.cupid_link = left - 1;

    const fateLinkTrait = {
      id: 'cupid-fate-link',
      name: '命运连结',
      category: 'bond',
      categoryLabel: '羁绊关系',
      rarity: 'legendary',
      rarityLabel: '传说',
      icon: '💘',
      badge: '💘 命运连结 · 丘比特红线',
      summary: `由丘比特红线与「${second.name}」/「${target.name}」绑定同生共死，好感保底 75，援护 +1。`,
      effects: { affinityFloor: 75, assistBonus: 1, sharedFateSacrifice: true },
      storyHook: '红线牵动彼此心跳，一人出局则另一人亦会随之殉情共赴命运。',
      curated: true,
    };

    applyCharacterTraits(state, targetId, [fateLinkTrait]);
    applyCharacterTraits(state, secondId, [fateLinkTrait]);

    const crossCamp = isActorTrueWolf(target) !== isActorTrueWolf(second);
    sd.loverPair = [targetId, secondId];
    sd.loverCamp = crossCamp ? 'third_party_lovers' : (isActorTrueWolf(target) ? 'wolf' : 'good');

    const narrativePrompt = crossCamp
      ? `💘 【丘比特红线 · 人狼跨阵营恋！】「${target.name}」与「${second.name}」被红线绑定「命运连结」，同生共死并秘密组成第三方情侣阵营！`
      : `💘 【丘比特红线 · 命运连结！】「${target.name}」与「${second.name}」被绯红丝线绑定，双双获得「命运连结」词条，从此休戚与共、同生共死！`;
    const res = {
      ok: true,
      verdict: crossCamp ? 'cupid_cross_camp_lovers' : 'cupid_linked',
      loverPair: [targetId, secondId],
      crossCamp,
      narrativePrompt,
      stateDelta: { loverPair: [targetId, secondId], loverCamp: sd.loverCamp },
    };
    recordSkillHistory(res);
    return res;
  }

  // ---- 11) 隐狼：深度潜伏 (hidden_wolf_veil) ----
  if (skillId === 'hidden_wolf_veil') {
    const left = Number(sr.charges.hidden_wolf_veil ?? 0);
    if (left <= 0) {
      return { ok: false, code: 'NO_CHARGES', verdict: 'no_charges', narrativePrompt: '隐狼的深度潜伏充能已用尽。', stateDelta: {} };
    }
    sr.charges.hidden_wolf_veil = left - 1;
    sr.veilCharges = Math.max(1, (Number(sr.veilCharges) || 0) + 1);
    const narrativePrompt = `🕶️ 【隐狼深度潜伏】「${actor.name}」收敛全部杀意，加固反灵视伪装屏障（当前可抗 ${sr.veilCharges} 次预言家普通查验）。`;
    const res = {
      ok: true,
      verdict: 'veil_reinforced',
      veilCharges: sr.veilCharges,
      narrativePrompt,
      stateDelta: { actorId, veilCharges: sr.veilCharges },
    };
    recordSkillHistory(res);
    return res;
  }

  // ---- 12) 混血儿：暗认榜样 (mixed_blood_idol) ----
  if (skillId === 'mixed_blood_idol') {
    if (!target || targetId === actorId) {
      return { ok: false, code: 'TARGET_REQUIRED', verdict: 'target_required', narrativePrompt: '混血儿需要暗中指定另一名角色作为榜样。', stateDelta: {} };
    }
    const left = Number(sr.charges.mixed_blood_idol ?? 0);
    if (left <= 0) {
      return { ok: false, code: 'NO_CHARGES', verdict: 'no_charges', narrativePrompt: '混血儿已选定榜样，无法更改。', stateDelta: {} };
    }
    sr.charges.mixed_blood_idol = left - 1;
    sr.idolActorId = targetId;
    sr.followingCamp = isActorTrueWolf(target) ? 'wolf' : 'good';
    const narrativePrompt = `🦎 【混血儿暗认榜样】「${actor.name}」已悄悄选定「${target.name}」作为榜样，从此隐秘跟随其真实阵营（${sr.followingCamp === 'wolf' ? '潜伏狼人侧' : '友方好人侧'}）共进退！`;
    const res = {
      ok: true,
      verdict: 'idol_bound',
      idolActorId: targetId,
      followingCamp: sr.followingCamp,
      narrativePrompt,
      stateDelta: { actorId, idolActorId: targetId, followingCamp: sr.followingCamp },
    };
    recordSkillHistory(res);
    return res;
  }

  return {
    ok: false,
    code: 'UNKNOWN_SKILL',
    verdict: 'unknown_skill',
    narrativePrompt: `未知的狼人心理博弈技能：${skillId}。`,
    stateDelta: {},
  };
}

export const resolveWerewolfSkill = useWerewolfSkill;

export function castSocialVote(state, votes) {
  if (!state || typeof state !== 'object') {
    throw new Error('state 必须是合法存档对象。');
  }
  const sd = ensureSocialDeductionState(state);
  const votePairs = [];

  if (Array.isArray(votes)) {
    for (const v of votes) {
      if (v && v.voterId && v.targetId) {
        votePairs.push({ voterId: v.voterId, targetId: v.targetId, weight: Number(v.weight) || 1 });
      }
    }
  } else if (votes && typeof votes === 'object') {
    for (const [voterId, targetId] of Object.entries(votes)) {
      if (targetId) votePairs.push({ voterId, targetId, weight: 1 });
    }
  }

  const tally = new Map();
  const validVotes = [];
  const ignoredVotes = [];

  for (const vp of votePairs) {
    let voter;
    let target;
    try {
      voter = resolveActorEntry(state, vp.voterId);
      target = resolveActorEntry(state, vp.targetId);
    } catch {
      ignoredVotes.push({ ...vp, reason: 'invalid_actor' });
      continue;
    }

    if (isActorEliminated(voter.actor)) {
      ignoredVotes.push({ voterId: voter.actorId, targetId: target.actorId, reason: 'voter_eliminated' });
      continue;
    }
    if (voter.actor.socialRole && voter.actor.socialRole.votingRights === false) {
      ignoredVotes.push({ voterId: voter.actorId, targetId: target.actorId, reason: 'no_voting_rights' });
      continue;
    }

    const w = Math.max(0.5, Number(vp.weight) || 1);
    tally.set(target.actorId, (tally.get(target.actorId) || 0) + w);
    validVotes.push({ voterId: voter.actorId, targetId: target.actorId, weight: w });
  }

  const tallyObj = Object.fromEntries(tally.entries());
  if (tally.size === 0) {
    return {
      ok: true,
      verdict: 'no_valid_votes',
      tally: tallyObj,
      validVotes,
      ignoredVotes,
      eliminated: null,
      narrativePrompt: '本轮放逐表决无有效票数，无人出局。',
    };
  }

  const sorted = [...tally.entries()].sort((a, b) => b[1] - a[1]);
  const topScore = sorted[0][1];
  const topCandidates = sorted.filter(([, sc]) => sc === topScore);

  if (topCandidates.length > 1) {
    const names = topCandidates.map(([id]) => resolveActorEntry(state, id).actor.name || id).join('、');
    const narrativePrompt = `⚖️ 【平票僵持】${names} 同获 ${topScore} 票，本轮放逐流局，无人出局！`;
    sd.history.push({ id: makeUid('vote'), round: sd.round, action: 'vote', verdict: 'vote_tie', tally: tallyObj, time: nowIso() });
    return {
      ok: true,
      verdict: 'vote_tie',
      tie: true,
      topCandidates: topCandidates.map(([id]) => id),
      tally: tallyObj,
      validVotes,
      ignoredVotes,
      eliminated: null,
      narrativePrompt,
    };
  }

  const targetId = topCandidates[0][0];
  const { actor: target } = resolveActorEntry(state, targetId);

  // 白痴首次被放逐：自动翻牌免死 1 次但失去投票权！
  if (target.socialRole && target.socialRole.roleId === 'idiot' && !target.socialRole.pardonUsed) {
    target.socialRole.pardonUsed = true;
    target.socialRole.charges.idiot_pardon = 0;
    target.socialRole.revealed = true;
    target.socialRole.votingRights = false;
    const narrativePrompt = `🤡 【白痴豁免放逐！】「${target.name}」以 ${topScore} 票成为众矢之的，却当众翻开【白痴】底牌触发豁免！他免疫本次放逐继续留场，但此后失去投票权！`;
    sd.history.push({ id: makeUid('vote'), round: sd.round, action: 'vote', verdict: 'idiot_pardoned', targetId, tally: tallyObj, time: nowIso() });
    appendStateLog(state, 'social-vote', '放逐投票 · 白痴豁免', narrativePrompt);
    return {
      ok: true,
      verdict: 'idiot_pardoned',
      pardonedActorId: targetId,
      tally: tallyObj,
      validVotes,
      ignoredVotes,
      eliminated: null,
      pendingRetaliation: null,
      narrativePrompt,
    };
  }

  const elim = eliminateActorInSocial(state, target, 'voted_out');
  const retaliationHint = elim.pendingRetaliation
    ? ` ⚠️ 「${target.name}」触发了【${elim.pendingRetaliation.skillName}】，可立即选择一名目标反击带走！`
    : '';
  const chainHint = elim.chainEliminations.length
    ? ` 💔 连带出局：${elim.chainEliminations.map((c) => `${c.name}（${c.reason}）`).join('、')}！`
    : '';
  const narrativePrompt = `🗳️ 【放逐结算】「${target.name}」以 ${topScore} 票被众人表决放逐出局！${retaliationHint}${chainHint}`;

  sd.history.push({ id: makeUid('vote'), round: sd.round, action: 'vote', verdict: 'voted_out', targetId, tally: tallyObj, time: nowIso() });
  appendStateLog(state, 'social-vote', '放逐投票结算', narrativePrompt);

  return {
    ok: true,
    verdict: 'voted_out',
    tally: tallyObj,
    validVotes,
    ignoredVotes,
    eliminated: {
      actorId: targetId,
      name: target.name || targetId,
      lifeStatus: elim.lifeStatus,
      cause: 'voted_out',
    },
    chainEliminations: elim.chainEliminations,
    pendingRetaliation: elim.pendingRetaliation,
    narrativePrompt,
  };
}

/* -------------------------------------------------------------------------- */
/* 3. 统一检定时机 (CHECK_PHASES / CHECK_METHODS) 与 54 张扑克比手牌检定引擎     */
/* -------------------------------------------------------------------------- */

export const CHECK_PHASES = Object.freeze({
  pre_action: {
    id: 'pre_action',
    label: '先置检定（行动/对话前）',
    shortLabel: '行动前先置',
    desc: '在关键行动或对话展开前先行判定先机、察觉度、站位优势或心理防线。',
  },
  mid_exchange: {
    id: 'mid_exchange',
    label: '交锋对抗（行动/对话中）',
    shortLabel: '交锋中对抗',
    desc: '在针锋相对的谈判博弈、短兵交手或危机爆发当刻进行即时对抗检定。',
  },
  post_consequence: {
    id: 'post_consequence',
    label: '后置结算（行动/对话后）',
    shortLabel: '行动后结算',
    desc: '在发言或抉择落地后，统一结算余波后果、隐秘代价与阵营演进。',
  },
});

export const CHECK_METHODS = Object.freeze({
  dice: {
    id: 'dice',
    label: '骰子检定',
    icon: '🎲',
    desc: '标准 D20 / 2D6 / D100 / D6骰池 检定。',
  },
  poker_duel: {
    id: 'poker_duel',
    label: '扑克比手牌检定',
    icon: '🃏',
    desc: '从 54 张完整扑克牌堆抽牌比拼牌型大小（支持天选赌徒/能力卡换牌博弈）。',
  },
  coin_gambit: {
    id: 'coin_gambit',
    label: '命运硬币博弈',
    icon: '🪙',
    desc: '抛掷宿命硬币押注正反面，极高张力的命运二选一。',
  },
  verify_duel: {
    id: 'verify_duel',
    label: '心理/验真对抗',
    icon: '👁️',
    desc: '结合微表情洞察与扑克脸防线展开的心理读心与底牌验真对抗。',
  },
});

const POKER_SUITS = Object.freeze([
  { id: 'spades', symbol: '♠', label: '黑桃', order: 4 },
  { id: 'hearts', symbol: '♥', label: '红桃', order: 3 },
  { id: 'clubs', symbol: '♣', label: '梅花', order: 2 },
  { id: 'diamonds', symbol: '♦', label: '方块', order: 1 },
]);

const POKER_RANKS = Object.freeze([
  { label: '2', value: 2 },
  { label: '3', value: 3 },
  { label: '4', value: 4 },
  { label: '5', value: 5 },
  { label: '6', value: 6 },
  { label: '7', value: 7 },
  { label: '8', value: 8 },
  { label: '9', value: 9 },
  { label: '10', value: 10 },
  { label: 'J', value: 11 },
  { label: 'Q', value: 12 },
  { label: 'K', value: 13 },
  { label: 'A', value: 14 },
]);

export const POKER_HAND_TIERS = Object.freeze([
  { tier: 0, key: 'high_card', label: '高牌' },
  { tier: 1, key: 'one_pair', label: '一对' },
  { tier: 2, key: 'two_pair', label: '两对' },
  { tier: 3, key: 'three_kind', label: '三条' },
  { tier: 4, key: 'straight', label: '顺子' },
  { tier: 5, key: 'flush', label: '同花' },
  { tier: 6, key: 'full_house', label: '葫芦' },
  { tier: 7, key: 'four_kind', label: '炸弹' },
  { tier: 8, key: 'straight_flush', label: '同花顺' },
  { tier: 9, key: 'double_joker', label: '王炸' },
]);

function buildDuel54Deck() {
  const deck = [];
  for (const suit of POKER_SUITS) {
    for (const r of POKER_RANKS) {
      deck.push({
        id: `poker-${suit.id}-${r.label.toLowerCase()}`,
        suit: suit.id,
        symbol: suit.symbol,
        rank: r.label,
        value: r.value,
        isJoker: false,
        label: `${suit.symbol}${r.label}`,
      });
    }
  }
  deck.push({
    id: 'poker-joker-black',
    suit: 'joker',
    symbol: '🃏',
    rank: 'BJ',
    value: 16,
    isJoker: true,
    jokerKind: 'black',
    label: '小王',
  });
  deck.push({
    id: 'poker-joker-red',
    suit: 'joker',
    symbol: '🃏',
    rank: 'RJ',
    value: 17,
    isJoker: true,
    jokerKind: 'red',
    label: '大王',
  });
  return deck;
}

function compareScoreVectors(a, b) {
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i += 1) {
    const av = a[i] || 0;
    const bv = b[i] || 0;
    if (av !== bv) return av > bv ? 1 : -1;
  }
  return 0;
}

function detectStraightHigh(valuesDesc, expectedLen) {
  const unique = [...new Set(valuesDesc)].sort((a, b) => b - a);
  if (unique.length !== expectedLen) return 0;
  if (unique[0] - unique[unique.length - 1] === expectedLen - 1) {
    return unique[0];
  }
  // A-low wheel straight: e.g. A-5-4-3-2 -> high 5, or A-3-2 -> high 3
  if (unique[0] === 14) {
    const wheel = unique.slice(1).concat(1).sort((a, b) => b - a);
    if (wheel[0] - wheel[wheel.length - 1] === expectedLen - 1) {
      return wheel[0];
    }
  }
  return 0;
}

function evaluateNoJokerHand(cards) {
  const n = cards.length;
  const valuesDesc = cards.map((c) => Number(c.value) || 2).sort((a, b) => b - a);
  const countMap = new Map();
  for (const v of valuesDesc) {
    countMap.set(v, (countMap.get(v) || 0) + 1);
  }
  // 按出现次数降序，再按点数降序排列
  const groups = [...countMap.entries()].sort((a, b) => (b[1] - a[1]) || (b[0] - a[0]));
  const counts = groups.map((g) => g[1]);
  const groupRanks = groups.map((g) => g[0]);

  const isFlush = n >= 3 && cards.every((c) => c.suit === cards[0].suit);
  const straightHigh = n >= 3 ? detectStraightHigh(valuesDesc, n) : 0;
  const isStraight = straightHigh > 0;

  let tier = 0;
  let scoreVector;

  if (isFlush && isStraight) {
    tier = 8; // 同花顺
    scoreVector = [8, straightHigh];
  } else if (counts[0] === 4) {
    tier = 7; // 炸弹
    scoreVector = [7, ...groupRanks];
  } else if (counts[0] === 3 && counts[1] === 2) {
    tier = 6; // 葫芦
    scoreVector = [6, ...groupRanks];
  } else if (isFlush) {
    tier = 5; // 同花
    scoreVector = [5, ...valuesDesc];
  } else if (isStraight) {
    tier = 4; // 顺子
    scoreVector = [4, straightHigh];
  } else if (counts[0] === 3) {
    tier = 3; // 三条
    scoreVector = [3, ...groupRanks];
  } else if (counts[0] === 2 && counts[1] === 2) {
    tier = 2; // 两对
    scoreVector = [2, ...groupRanks];
  } else if (counts[0] === 2) {
    tier = 1; // 一对
    scoreVector = [1, ...groupRanks];
  } else {
    tier = 0; // 高牌
    scoreVector = [0, ...valuesDesc];
  }

  const meta = POKER_HAND_TIERS[tier];
  return {
    tier,
    key: meta.key,
    label: meta.label,
    scoreVector,
  };
}

export function evaluateDuelPokerHand(cards) {
  if (!Array.isArray(cards) || cards.length === 0) {
    return { tier: 0, key: 'high_card', label: '高牌', scoreVector: [0] };
  }
  const jokers = cards.filter((c) => c && c.isJoker);
  const normals = cards.filter((c) => c && !c.isJoker);

  if (jokers.length >= 2) {
    const highKicker = normals.length ? Math.max(...normals.map((c) => Number(c.value) || 0)) : 17;
    return {
      tier: 9,
      key: 'double_joker',
      label: '王炸',
      scoreVector: [9, 17, highKicker],
    };
  }

  if (jokers.length === 1) {
    // 单王充当百搭牌：穷举 52 张替身牌取最强牌型！
    let best = null;
    for (const suit of POKER_SUITS) {
      for (const r of POKER_RANKS) {
        const candidate = normals.concat({
          suit: suit.id,
          value: r.value,
          isJoker: false,
        });
        const ev = evaluateNoJokerHand(candidate);
        if (!best || compareScoreVectors(ev.scoreVector, best.scoreVector) > 0) {
          best = ev;
        }
      }
    }
    return best;
  }

  return evaluateNoJokerHand(normals);
}

function chooseBestSubHand(cards, handSize) {
  if (cards.length <= handSize) {
    return { hand: cards.slice(), rank: evaluateDuelPokerHand(cards) };
  }
  let bestHand = null;
  let bestRank = null;
  const pick = [];

  function dfs(start) {
    if (pick.length === handSize) {
      const rank = evaluateDuelPokerHand(pick);
      if (!bestRank || compareScoreVectors(rank.scoreVector, bestRank.scoreVector) > 0) {
        bestRank = rank;
        bestHand = pick.slice();
      }
      return;
    }
    for (let i = start; i <= cards.length - (handSize - pick.length); i += 1) {
      pick.push(cards[i]);
      dfs(i + 1);
      pick.pop();
    }
  }

  dfs(0);
  return { hand: bestHand, rank: bestRank };
}

function formatHandText(cards) {
  return cards.map((c) => c.label || `${c.symbol || ''}${c.rank || ''}`).join(' ');
}

export function resolvePokerDuelCheck(state, options = {}, rng = defaultRng) {
  const opts = options && typeof options === 'object' ? options : {};
  const handSize = Number(opts.handSize) === 3 ? 3 : 5;
  const opponentDifficulty = ['easy', 'normal', 'hard', 'boss'].includes(opts.opponentDifficulty)
    ? opts.opponentDifficulty
    : 'normal';
  const checkPhase = CHECK_PHASES[opts.checkPhase] ? opts.checkPhase : 'mid_exchange';
  const actorQuery = opts.actorId || 'pc';
  const label = typeof opts.label === 'string' && opts.label.trim() ? opts.label.trim() : '扑克比手牌检定';

  let actor = null;
  let actorId = String(actorQuery);
  let actorName = '主角';
  if (state && typeof state === 'object') {
    try {
      const entry = resolveActorEntry(state, actorQuery);
      actor = entry.actor;
      actorId = entry.actorId;
      actorName = actor.name || actorId;
    } catch {
      actor = state.player || null;
      actorName = (actor && actor.name) || '主角';
    }
  }

  const traitEff = actor ? getActorTraitEffects(actor) : { pokerSwaps: 0 };
  const abilitySwaps = Array.isArray(state?.randomizers?.activeAbilityBoosts)
    ? state.randomizers.activeAbilityBoosts.reduce((acc, b) => acc + (Number(b && b.pokerSwaps) || 0), 0)
    : 0;
  const extraSwaps = Math.max(0, Math.trunc(Number(opts.allowExtraSwaps) || 0));
  const maxAllowedSwaps = (Number(traitEff.pokerSwaps) || 0) + abilitySwaps + extraSwaps;

  const deck = shuffleArray(buildDuel54Deck(), rng);
  let playerHand;
  let opponentHand;

  if (Array.isArray(opts.preDealtPlayerHand) && opts.preDealtPlayerHand.length === handSize) {
    playerHand = opts.preDealtPlayerHand.slice();
    const usedIds = new Set(playerHand.map((c) => c.id));
    for (let i = deck.length - 1; i >= 0; i -= 1) {
      if (usedIds.has(deck[i].id)) deck.splice(i, 1);
    }
  } else {
    playerHand = deck.splice(0, handSize);
  }

  // 处理玩家换牌博弈（需持有换牌词条/能力卡或显式 forceAllowSwap）
  const requestedSwaps = Array.isArray(opts.swapIndices)
    ? [...new Set(opts.swapIndices.map((x) => Math.trunc(Number(x))).filter((i) => i >= 0 && i < handSize))]
    : [];
  const effectiveSwapCap = opts.forceAllowSwap === true ? Math.max(maxAllowedSwaps, requestedSwaps.length) : maxAllowedSwaps;
  const swappedCards = [];
  for (const idx of requestedSwaps.slice(0, effectiveSwapCap)) {
    if (deck.length === 0) break;
    const oldCard = playerHand[idx];
    const newCard = deck.shift();
    playerHand[idx] = newCard;
    swappedCards.push({ index: idx, out: oldCard, in: newCard });
  }

  // 对手/庄家摸牌（按难度决定多摸选优张数）
  if (Array.isArray(opts.preDealtOpponentHand) && opts.preDealtOpponentHand.length === handSize) {
    opponentHand = opts.preDealtOpponentHand.slice();
  } else {
    const extraDraw = opponentDifficulty === 'boss' ? 2 : (opponentDifficulty === 'hard' ? 1 : 0);
    const rawOppPool = deck.splice(0, handSize + extraDraw);
    opponentHand = extraDraw > 0 ? chooseBestSubHand(rawOppPool, handSize).hand : rawOppPool;
  }

  const playerRank = evaluateDuelPokerHand(playerHand);
  const opponentRank = evaluateDuelPokerHand(opponentHand);
  const cmp = compareScoreVectors(playerRank.scoreVector, opponentRank.scoreVector);
  const tierDiff = playerRank.tier - opponentRank.tier;

  let winner = 'draw';
  let outcomeTier = 'partial';
  let outcomeLabel = '平分秋色 · 勉强僵持';

  if (cmp > 0) {
    winner = 'player';
    if (playerRank.tier >= 7 || tierDiff >= 2) {
      outcomeTier = 'crit-success';
      outcomeLabel = '牌局大胜 · 绝杀压制';
    } else {
      outcomeTier = 'success';
      outcomeLabel = '牌局胜出';
    }
  } else if (cmp < 0) {
    winner = 'opponent';
    if (opponentRank.tier >= 7 || tierDiff <= -2) {
      outcomeTier = 'crit-fail';
      outcomeLabel = '牌局惨败 · 全面落风';
    } else {
      outcomeTier = 'fail';
      outcomeLabel = '牌局惜败';
    }
  }

  const swapNote = swappedCards.length > 0 ? `（发动换牌 ×${swappedCards.length}）` : '';
  const summaryText = `🃏 【${label} · ${CHECK_PHASES[checkPhase].shortLabel}】${actorName}${swapNote}亮出【${playerRank.label}】(${formatHandText(playerHand)}) vs 庄家/对手【${opponentRank.label}】(${formatHandText(opponentHand)}) → ${outcomeLabel}！`;

  const followupPrompt = [
    `本幕【${CHECK_PHASES[checkPhase].label}】采用了扑克比手牌检定（${handSize} 张，难度 ${opponentDifficulty}）：`,
    summaryText,
    `请严格依据结果档位「${outcomeTier} / ${outcomeLabel}」推进后续剧情描写，禁止私自改判牌型胜负！`,
  ].join('\n');

  const result = {
    ok: true,
    checkMethod: 'poker_duel',
    checkPhase,
    checkPhaseLabel: CHECK_PHASES[checkPhase].label,
    actorId,
    actorName,
    label,
    handSize,
    opponentDifficulty,
    playerHand,
    opponentHand,
    swappedCards,
    swapsUsed: swappedCards.length,
    maxAllowedSwaps,
    playerRank,
    opponentRank,
    winner,
    outcomeTier,
    outcomeLabel,
    summaryText,
    followupPrompt,
    time: nowIso(),
  };

  if (state && typeof state === 'object') {
    state.lastPokerDuel = result;
    if (Array.isArray(state.rolls)) {
      const nextSeq = state.rolls.reduce((m, r) => Math.max(m, Number(r && r.seq) || 0), 0) + 1;
      state.rolls.push({
        seq: nextSeq,
        actor: actorName,
        label,
        checkMethod: 'poker_duel',
        checkPhase,
        expression: `poker-${handSize}`,
        total: playerRank.tier,
        outcomeTier,
        outcomeLabel,
        summary: summaryText,
        time: result.time,
      });
    }
  }

  return result;
}

/* -------------------------------------------------------------------------- */
/* 4. 12 套热插拔桌游 / 规则模组引擎 (BOARD_GAME_MODULES)                       */
/*    全模块默认关闭（仅专场预设按需开启），开局与局中随时可热开关 ON ⇄ OFF！     */
/* -------------------------------------------------------------------------- */

export const BOARD_GAME_MODULES = Object.freeze({
  werewolfExile: {
    id: 'werewolfExile',
    name: '狼人杀 · 昼夜放逐与神职博弈',
    icon: '🐺',
    shortLabel: '狼人放逐',
    category: 'social-deduction',
    description: '昼夜节拍、警徽发言、12神职暗夜技能与投票放逐；默认仅 #22 狼人杀专场开启，合作团绝不强行放逐，局中随时可热开关！',
    actions: ['toggle_phase', 'assign_sheriff', 'assign_roles', 'use_skill', 'cast_vote'],
    defaultConfig: Object.freeze({ enabled: false, phase: 'night', sameGuardSaveKills: true }),
    gmDirective: '已启用【狼人杀昼夜放逐模组】：仅在约定的表决或夜晚节点自然触发神职技能、警徽发言与投票放逐（非每回合强塞）。',
  },
  bloodOnClocktower: {
    id: 'bloodOnClocktower',
    name: '血染钟楼 · 醉酒中毒与亡灵遗票',
    icon: '🕰',
    shortLabel: '血染钟楼',
    category: 'social-deduction',
    description: '亡灵出局后保留唯一一次关键遗票，且角色可能处于「醉酒/中毒」状态导致查验信息出现微妙偏差。',
    actions: ['set_status', 'clear_status', 'use_ghost_vote'],
    defaultConfig: Object.freeze({ enabled: false }),
    gmDirective: '已启用【血染钟楼模组】：醉酒或中毒角色的查验/线索可能被说书人暗中误导；出局亡灵仍握有唯一一次遗票影响终局表决。',
  },
  avalonSecretRoles: {
    id: 'avalonSecretRoles',
    name: '阿瓦隆 / 抵抗组织 · 秘密出征与暗投成败',
    icon: '🛡',
    shortLabel: '阿瓦隆任务',
    category: 'social-deduction',
    description: '队长提名秘密出征小队，全员公投表决通过后，出征队员匿名投出「任务成功」或「暗中破坏」，先满 3 胜定局。',
    actions: ['propose_team', 'vote_team', 'mission_vote'],
    defaultConfig: Object.freeze({ enabled: false, totalMissions: 5 }),
    gmDirective: '已启用【阿瓦隆秘密出征模组】：在关键小队派遣节点引入提名公投及暗投任务卡，制造高张力怀疑与信任博弈。',
  },
  jubenshaClueSearch: {
    id: 'jubenshaClueSearch',
    name: '剧本杀 · 搜证行动点(AP)与还原指认',
    icon: '🔎',
    shortLabel: '剧本杀搜证',
    category: 'mystery',
    description: '每幕分配搜证行动点（AP），可自由搜查场景角落、与同伴私聊交换隐秘线索，并在最终公聊阶段还原手法与指认真凶。',
    actions: ['grant_ap', 'search_clue', 'private_tip', 'accuse'],
    defaultConfig: Object.freeze({ enabled: false, defaultAp: 3 }),
    gmDirective: '已启用【剧本杀搜证模组】：玩家消耗 AP 搜证可揭露现场物证与不在场证明漏洞，并在收束幕开启还原指认。',
  },
  sanguoshaCombat: {
    id: 'sanguoshaCombat',
    name: '三国杀 · 主忠反内与手牌锦囊决斗',
    icon: '⚔',
    shortLabel: '三国杀锦囊',
    category: 'tactical-card',
    description: '主公/忠臣/反贼/内奸隐藏身份格局，结合【杀/闪/桃/无懈可击/借刀杀人】手牌锦囊进行节奏明快的回合对抗！',
    actions: ['assign_identities', 'draw_cards', 'play_card'],
    defaultConfig: Object.freeze({ enabled: false }),
    gmDirective: '已启用【三国杀锦囊模组】：冲突对抗中穿插身份立场博弈与杀/闪/桃/无懈可击等手牌锦囊见招拆招。',
  },
  cocSanity: {
    id: 'cocSanity',
    name: '克苏鲁 CoC · 理智 SAN 检定与疯狂症状',
    icon: '👁',
    shortLabel: 'CoC 理智 SAN',
    category: 'horror-rpg',
    description: '直面不可名状异象时触发 1d100 理智（SAN）检定，单次剧烈掉 SAN 将抽取临时/不定性疯狂症状表。',
    actions: ['san_check', 'recover_san'],
    defaultConfig: Object.freeze({ enabled: false, defaultSan: 65 }),
    gmDirective: '已启用【CoC 理智 SAN 模组】：仅在目睹禁忌异象或深渊真相时触发 SAN 检定，疯狂症状将真实渗透角色的感知与台词。',
  },
  dndTactical: {
    id: 'dndTactical',
    name: 'D&D 战术模式 · 先攻顺位与短长休',
    icon: '🐉',
    shortLabel: 'D&D 战术',
    category: 'tactical-rpg',
    description: '正式遭遇战投掷先攻顺位（Initiative），管理法术/战技位消耗，并通过短休/长休精准统筹队伍续航！',
    actions: ['roll_initiative', 'spend_slot', 'short_rest', 'long_rest'],
    defaultConfig: Object.freeze({ enabled: false, maxSlots: 4 }),
    gmDirective: '已启用【D&D 战术模组】：遇战按先攻顺位逐一结算站位与法术/战技位，鼓励队伍善用短休与长休筹备决战。',
  },
  deckbuilderRoguelike: {
    id: 'deckbuilderRoguelike',
    name: '构筑肉鸽[杀戮尖塔] · 三选一加卡与遗物',
    icon: '🃏',
    shortLabel: '肉鸽构筑',
    category: 'roguelike',
    description: '每次遭遇或节点突破后触发「战后三选一」卡组构筑，并收集被动遗物形成流派连锁联动！',
    actions: ['offer_draft', 'pick_card', 'add_relic'],
    defaultConfig: Object.freeze({ enabled: false }),
    gmDirective: '已启用【构筑肉鸽模组】：战后或过关自然提供三选一战术卡与被动遗物，鼓励玩家打造专属构筑连招。',
  },
  monopolyTrading: {
    id: 'monopolyTrading',
    name: '大富翁 / 黑市拍卖 · 产业收租与机会格',
    icon: '🏦',
    shortLabel: '产业拍卖',
    category: 'economy',
    description: '购置据点产业按拍收租、触发机会/命运格奇遇，并可在黑市拍卖行展开自由议价竞拍！',
    actions: ['acquire_property', 'collect_rent', 'draw_chance', 'auction_bid'],
    defaultConfig: Object.freeze({ enabled: false }),
    gmDirective: '已启用【大富翁/黑市拍卖模组】：商战与领地节点融入据点收租、机会命运格与公开竞拍博弈。',
  },
  texasHoldemGambit: {
    id: 'texasHoldemGambit',
    name: '德州扑克 / 心理梭哈 · 公共牌下注与全押',
    icon: '♠',
    shortLabel: '德州梭哈',
    category: 'gambling',
    description: '2 张底牌 + 翻牌/转牌/河牌 5 张公共牌，围绕加注、诈唬、跟注与全押（All-In）展开心跳加速的筹码博弈！',
    actions: ['start_hand', 'advance_street', 'bet', 'fold', 'showdown'],
    defaultConfig: Object.freeze({ enabled: false, ante: 15 }),
    gmDirective: '已启用【德州扑克梭哈模组】：在赌局、谈判桌或暗市押注中，通过翻牌/转牌/河牌与加注诈唬决定筹码与秘密归属。',
  },
  unoChainReaction: {
    id: 'unoChainReaction',
    name: 'UNO / 炸弹猫 · 反转跳过与惩罚叠加',
    icon: '🌈',
    shortLabel: 'UNO 派对互坑',
    category: 'party',
    description: '轻松欢乐的派对互坑规则：反转顺位、跳过行动、+2/+4 惩罚叠加转移与危机拆弹猫！',
    actions: ['draw_uno', 'play_uno'],
    defaultConfig: Object.freeze({ enabled: false }),
    gmDirective: '已启用【UNO/炸弹猫派对模组】：在轻喜剧或派对场景中穿插反转、跳过与 +2/+4 连锁互坑，笑点与反转拉满！',
  },
  catanResourceWar: {
    id: 'catanResourceWar',
    name: '卡坦岛 / 权游版图 · 领地控制与外交结盟',
    icon: '🏰',
    shortLabel: '版图外交',
    category: 'strategy',
    description: '争夺区域版图控制度、掷 2d6 结算领地资源产出，并展开阵营贸易、秘密结盟或公开宣战！',
    actions: ['claim_region', 'produce_resources', 'diplomacy'],
    defaultConfig: Object.freeze({ enabled: false }),
    gmDirective: '已启用【卡坦岛/权游版图模组】：权谋与阵营拉锯同步反映为区域控制度、资源产出与外交盟约变化。',
  },
});

export const DEFAULT_BOARD_GAME_MODULES = Object.freeze(
  Object.fromEntries(
    Object.entries(BOARD_GAME_MODULES).map(([id, meta]) => [id, Object.freeze({ ...meta.defaultConfig })]),
  ),
);

export function normalizeBoardGameModules(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = {};
  for (const [id, meta] of Object.entries(BOARD_GAME_MODULES)) {
    const val = src[id];
    if (typeof val === 'boolean') {
      out[id] = { ...meta.defaultConfig, enabled: val };
    } else if (val && typeof val === 'object') {
      out[id] = { ...meta.defaultConfig, ...val, enabled: Boolean(val.enabled) };
    } else {
      out[id] = { ...meta.defaultConfig, enabled: false };
    }
  }
  return out;
}

function ensureBoardGameRuntime(state, moduleId) {
  if (!state.boardGameState || typeof state.boardGameState !== 'object') {
    state.boardGameState = {};
  }
  if (!state.boardGameState[moduleId] || typeof state.boardGameState[moduleId] !== 'object') {
    const defaults = {
      werewolfExile: { phase: 'night', dayCount: 1, sheriffActorId: null },
      bloodOnClocktower: { statuses: {}, ghostVotesUsed: [] },
      avalonSecretRoles: { missionNumber: 1, goodWins: 0, evilWins: 0, proposedTeam: [], leaderActorId: 'pc', teamApproved: false, missionLog: [] },
      jubenshaClueSearch: { ap: 3, maxAp: 3, searchedLocations: [], cluesFound: [], accusations: [] },
      sanguoshaCombat: { identities: {}, hands: {}, discard: [] },
      cocSanity: { san: 65, maxSan: 99, madnessSymptoms: [], checksHistory: [] },
      dndTactical: { round: 1, initiativeOrder: [], spellSlots: { current: 4, max: 4 }, shortRests: 0, longRests: 0 },
      deckbuilderRoguelike: { deck: ['基础打击', '稳健防御', '战术洞察'], relics: [], pendingDraft: [] },
      monopolyTrading: { properties: [], totalRentCollected: 0, chanceHistory: [], auctions: [] },
      texasHoldemGambit: { active: false, street: 'idle', pot: 0, playerHole: [], opponentHole: [], community: [], deck: [], lastResult: null },
      unoChainReaction: { direction: 1, penaltyStack: 0, hands: {}, topCard: null, skippedNext: false },
      catanResourceWar: { regions: {}, resources: { grain: 2, ore: 2, timber: 2, leyline: 1 }, treaties: [] },
    };
    state.boardGameState[moduleId] = JSON.parse(JSON.stringify(defaults[moduleId] || {}));
  }
  return state.boardGameState[moduleId];
}

export function toggleBoardGameModule(state, moduleId, enabled, configPatch = {}) {
  if (!state || typeof state !== 'object') {
    throw new Error('state 必须是合法存档对象。');
  }
  const meta = BOARD_GAME_MODULES[moduleId];
  if (!meta) {
    const err = new Error(`未知桌游规则模组：${String(moduleId)}`);
    err.code = 'UNKNOWN_BOARD_GAME_MODULE';
    throw err;
  }
  if (!state.directorConfig || typeof state.directorConfig !== 'object') {
    state.directorConfig = {};
  }
  state.directorConfig.boardGameModules = normalizeBoardGameModules(state.directorConfig.boardGameModules);
  const current = state.directorConfig.boardGameModules[moduleId];
  const nextEnabled = typeof enabled === 'boolean' ? enabled : !current.enabled;
  const nextCfg = {
    ...current,
    ...(configPatch && typeof configPatch === 'object' ? configPatch : {}),
    enabled: nextEnabled,
  };
  state.directorConfig.boardGameModules[moduleId] = nextCfg;
  const runtimeState = nextEnabled ? ensureBoardGameRuntime(state, moduleId) : (state.boardGameState?.[moduleId] || null);

  const summary = nextEnabled
    ? `${meta.icon} 已热启用【${meta.name}】（局中随时可关闭，绝不强行每回合插检定）`
    : `${meta.icon} 已热关闭【${meta.name}】（进度已安全封存，随时可重新开启）`;
  appendStateLog(state, 'board-module', `模组热切换 · ${meta.shortLabel}`, summary);

  return {
    ok: true,
    moduleId,
    name: meta.name,
    enabled: nextEnabled,
    moduleConfig: { ...nextCfg },
    runtimeState,
    summary,
  };
}

const COC_MADNESS_TABLE = Object.freeze([
  '失忆症：暂时忘记最近数小时内发生的诡异细节，只记得刺骨寒意。',
  '偏执猜疑：坚信身旁某位同行者正暗中监视着自己。',
  '幻听低语：耳边不断回响着深渊潮汐般的节律呓语，难以集中注意。',
  '强迫仪式：必须反复清点随身物品或门窗锁扣才敢迈出下一步。',
  '惊恐僵直：下一次直面异象源头时气场动摇，亟需同伴安抚。',
  '诡异亢奋：面对不可名状真相反生出病态好奇，执意凑近查探。',
]);

const SANGUOSHA_CARD_POOL = Object.freeze([
  { id: 'sha', name: '杀', type: 'attack', desc: '对目标造成 1 点伤害（可被【闪】抵消）' },
  { id: 'shan', name: '闪', type: 'defense', desc: '抵消一次【杀】攻击' },
  { id: 'tao', name: '桃', type: 'heal', desc: '立即恢复 2 点生命值' },
  { id: 'wuxie', name: '无懈可击', type: 'counter', desc: '反制抵消一张锦囊牌效果' },
  { id: 'jiedao', name: '借刀杀人', type: 'trick', desc: '令目标将火力或怀疑转向指定第三者' },
  { id: 'guohe', name: '过河拆桥', type: 'trick', desc: '拆毁目标一张防备牌或掩护道具' },
  { id: 'shunshou', name: '顺手牵羊', type: 'trick', desc: '顺手摸取目标一件线索或手牌' },
]);

const ROGUELIKE_CARD_POOL = Object.freeze([
  { id: 'rl-twin-strike', name: '连环双斩', rarity: 'common', desc: '突袭连击，下一场战斗检定 +2' },
  { id: 'rl-iron-wave', name: '铁壁反震', rarity: 'common', desc: '攻守兼备，恢复 2 点生命并获护盾' },
  { id: 'rl-mind-spike', name: '灵能穿刺', rarity: 'rare', desc: '洞穿对手防线，验真或超凡检定 +3' },
  { id: 'rl-gamble-draw', name: '命运抽滤', rarity: 'rare', desc: '弃旧换新，扑克比牌换牌次数 +1' },
  { id: 'rl-apotheosis', name: '神化升格', rarity: 'epic', desc: '本幕全属性共鸣，检定 +2 且大成功范围 +1' },
  { id: 'rl-blood-pact', name: '血契爆发', rarity: 'cursed', desc: '消耗 2 生命换取瞬间 +4 爆发压制' },
]);

const MONOPOLY_CHANCE_CARDS = Object.freeze([
  { title: '商路大畅通', goldDelta: 65, desc: '沿线商队提前到港，额外分红 +65 货币！' },
  { title: '黑市关税稽查', goldDelta: -30, desc: '临时抽检补缴手续费 -30 货币。' },
  { title: '黄金地段升值', goldDelta: 90, desc: '名下据点客流暴涨，意外进账 +90 货币！' },
  { title: '匿名奇货盲拍', goldDelta: 40, desc: '顺手倒手一件冷门古玩，净赚 +40 货币！' },
]);

const UNO_CARDS = Object.freeze([
  { code: 'red-7', color: '红', label: '红 7', kind: 'number' },
  { code: 'blue-reverse', color: '蓝', label: '蓝 · 反转', kind: 'reverse' },
  { code: 'green-skip', color: '绿', label: '绿 · 跳过', kind: 'skip' },
  { code: 'yellow-plus2', color: '黄', label: '黄 · +2', kind: 'plus2', penalty: 2 },
  { code: 'wild-plus4', color: '万色', label: '王牌 · +4', kind: 'plus4', penalty: 4 },
  { code: 'defuse-cat', color: '秘宝', label: '拆弹猫薄荷', kind: 'defuse' },
  { code: 'exploding-cat', color: '危', label: '炸弹猫！', kind: 'bomb' },
]);

export function executeBoardGameModuleAction(state, moduleId, action, params = {}, rng = defaultRng) {
  if (!state || typeof state !== 'object') {
    throw new Error('state 必须是合法存档对象。');
  }
  const meta = BOARD_GAME_MODULES[moduleId];
  if (!meta) {
    return { ok: false, code: 'UNKNOWN_BOARD_GAME_MODULE', narrativePrompt: `未知桌游模组：${String(moduleId)}` };
  }

  if (!state.directorConfig || typeof state.directorConfig !== 'object') state.directorConfig = {};
  state.directorConfig.boardGameModules = normalizeBoardGameModules(state.directorConfig.boardGameModules);
  const modCfg = state.directorConfig.boardGameModules[moduleId];

  if (!modCfg.enabled) {
    if (params.autoEnable === true) {
      toggleBoardGameModule(state, moduleId, true);
    } else {
      return {
        ok: false,
        code: 'MODULE_DISABLED',
        moduleId,
        narrativePrompt: `【${meta.name}】当前处于关闭状态；若需启用，请在导演配置中随时热开启。`,
      };
    }
  }

  const rt = ensureBoardGameRuntime(state, moduleId);

  // ---- 1) werewolfExile ----
  if (moduleId === 'werewolfExile') {
    if (action === 'toggle_phase') {
      rt.phase = rt.phase === 'night' ? 'day' : 'night';
      if (rt.phase === 'day') rt.dayCount = (Number(rt.dayCount) || 1);
      else {
        rt.dayCount = (Number(rt.dayCount) || 1) + 1;
        advanceSocialRound(state);
      }
      const prompt = rt.phase === 'day'
        ? `☀️ 【第 ${rt.dayCount} 天 · 白昼议事】天亮了，众人围绕昨夜异动展开自由发言（放逐表决仅在气氛凝聚时自主发起）。`
        : `🌙 【第 ${rt.dayCount} 夜 · 暗夜降临】夜幕合拢，持有神职与潜伏身份的角色各自暗中行动！`;
      appendStateLog(state, 'board-module', '狼人杀昼夜切换', prompt);
      return { ok: true, moduleId, action, phase: rt.phase, dayCount: rt.dayCount, narrativePrompt: prompt };
    }
    if (action === 'assign_sheriff') {
      const { actor, actorId } = resolveActorEntry(state, params.actorId || 'pc');
      rt.sheriffActorId = actorId;
      const prompt = `🎖️ 【警徽归属】「${actor.name}」获颁警徽（放逐投票权重 1.5 票并主持发言顺序）！`;
      return { ok: true, moduleId, action, sheriffActorId: actorId, narrativePrompt: prompt };
    }
    if (action === 'assign_roles') return assignSocialRoles(state, params.roles || 'auto', rng);
    if (action === 'use_skill') return useWerewolfSkill(state, params, rng);
    if (action === 'cast_vote') return castSocialVote(state, params.votes || {});
  }

  // ---- 2) bloodOnClocktower ----
  if (moduleId === 'bloodOnClocktower') {
    if (action === 'set_status' || action === 'clear_status') {
      const { actor, actorId } = resolveActorEntry(state, params.actorId || 'pc');
      if (action === 'clear_status') {
        delete rt.statuses[actorId];
        return { ok: true, moduleId, action, actorId, narrativePrompt: `🕰 「${actor.name}」已从醉酒/中毒迷雾中恢复清醒！` };
      }
      const status = params.status === 'drunk' ? 'drunk' : 'poisoned';
      rt.statuses[actorId] = status;
      const label = status === 'drunk' ? '醉酒' : '中毒';
      return {
        ok: true,
        moduleId,
        action,
        actorId,
        status,
        narrativePrompt: `🕰 【血染钟楼 · ${label}标记】「${actor.name}」暗中陷入「${label}」状态：其本轮技能查验信息可能出现说书人误导偏差！`,
      };
    }
    if (action === 'use_ghost_vote') {
      const { actor, actorId } = resolveActorEntry(state, params.actorId || 'pc');
      if (rt.ghostVotesUsed.includes(actorId)) {
        return { ok: false, code: 'GHOST_VOTE_SPENT', narrativePrompt: `🕰 「${actor.name}」唯一的亡灵遗票已经使用过。` };
      }
      rt.ghostVotesUsed.push(actorId);
      const targetName = params.targetActorId ? resolveActorEntry(state, params.targetActorId).actor.name : '关键议题';
      const prompt = `👻 【亡灵遗票生效！】已出局的「${actor.name}」耗尽此生最后一张亡灵遗票，坚定投向「${targetName}」！`;
      appendStateLog(state, 'board-module', '血染钟楼 · 亡灵遗票', prompt);
      return { ok: true, moduleId, action, actorId, targetActorId: params.targetActorId || null, narrativePrompt: prompt };
    }
  }

  // ---- 3) avalonSecretRoles ----
  if (moduleId === 'avalonSecretRoles') {
    if (action === 'propose_team') {
      const team = Array.isArray(params.teamActorIds) ? params.teamActorIds.map(String) : [];
      rt.proposedTeam = team;
      rt.teamApproved = false;
      const prompt = `🛡 【阿瓦隆第 ${rt.missionNumber} 轮出征提名】队长提议由 [${team.join(', ')}] 执行秘密任务，等待全员公投表决！`;
      return { ok: true, moduleId, action, proposedTeam: team, narrativePrompt: prompt };
    }
    if (action === 'vote_team') {
      const votes = params.votes && typeof params.votes === 'object' ? Object.values(params.votes) : [];
      const yes = votes.filter((v) => v === true || v === 'approve' || v === 'yes').length;
      const no = votes.length - yes;
      rt.teamApproved = yes > no;
      const prompt = rt.teamApproved
        ? `🛡 【出征公投通过】（${yes} 赞成 / ${no} 反对）秘密小队启程，进入任务暗投环节！`
        : `🛡 【出征公投否决】（${yes} 赞成 / ${no} 反对）众人对阵容存疑，由下一位顺位队长重新组队！`;
      return { ok: true, moduleId, action, approved: rt.teamApproved, yes, no, narrativePrompt: prompt };
    }
    if (action === 'mission_vote') {
      const ballots = Array.isArray(params.ballots) ? params.ballots : [];
      const sabotageCount = ballots.filter((b) => b === 'sabotage' || b === 'fail').length;
      const successCount = ballots.length - sabotageCount;
      const failThreshold = Number(params.failThreshold) || 1;
      const missionSuccess = sabotageCount < failThreshold;
      if (missionSuccess) rt.goodWins += 1;
      else rt.evilWins += 1;
      const entry = { mission: rt.missionNumber, successCount, sabotageCount, missionSuccess };
      rt.missionLog.push(entry);
      rt.missionNumber += 1;
      rt.proposedTeam = [];
      rt.teamApproved = false;
      const prompt = missionSuccess
        ? `🛡✨ 【阿瓦隆任务成功！】暗票翻开：${successCount} 成功 / ${sabotageCount} 破坏（当前比分：正义 ${rt.goodWins} : ${rt.evilWins} 暗影）！`
        : `🛡💥 【阿瓦隆任务遭破坏！】暗票惊现 ${sabotageCount} 张破坏卡（当前比分：正义 ${rt.goodWins} : ${rt.evilWins} 暗影）——小队中必有卧底！`;
      appendStateLog(state, 'board-module', '阿瓦隆任务结算', prompt);
      return { ok: true, moduleId, action, ...entry, goodWins: rt.goodWins, evilWins: rt.evilWins, narrativePrompt: prompt };
    }
  }

  // ---- 4) jubenshaClueSearch ----
  if (moduleId === 'jubenshaClueSearch') {
    if (action === 'grant_ap') {
      const add = Math.max(1, Math.trunc(Number(params.amount) || rt.maxAp || 3));
      rt.ap = add;
      return { ok: true, moduleId, action, ap: rt.ap, narrativePrompt: `🔎 【搜证阶段开启】本幕获得 ${rt.ap} 点搜证行动点（AP）！` };
    }
    if (action === 'search_clue') {
      if ((Number(rt.ap) || 0) <= 0) {
        return { ok: false, code: 'NO_SEARCH_AP', narrativePrompt: '🔎 本轮搜证行动点（AP）已耗尽，可转入公聊推理或等待下一幕刷新。' };
      }
      rt.ap -= 1;
      const location = String(params.location || '案发现场暗格').trim();
      const clueText = String(params.clueText || `在「${location}」发现了关键时间线矛盾物证`).trim();
      rt.searchedLocations.push(location);
      rt.cluesFound.push({ location, clueText, time: nowIso() });
      const prompt = `🔎 【剧本杀搜证 · AP 剩余 ${rt.ap}】搜查「${location}」获证：${clueText}`;
      appendStateLog(state, 'board-module', '剧本杀搜证', prompt);
      return { ok: true, moduleId, action, apRemaining: rt.ap, location, clueText, narrativePrompt: prompt };
    }
    if (action === 'accuse') {
      const suspect = String(params.suspect || params.targetActorId || '未知嫌犯');
      const theory = String(params.theory || '结合核心时间线与作案动机锁定真凶');
      const rec = { suspect, theory, time: nowIso() };
      rt.accusations.push(rec);
      const prompt = `🔎⚖️ 【公聊还原指认】正式指认「${suspect}」为真凶！推演核心：${theory}`;
      appendStateLog(state, 'board-module', '剧本杀指认', prompt);
      return { ok: true, moduleId, action, accusation: rec, narrativePrompt: prompt };
    }
  }

  // ---- 5) sanguoshaCombat ----
  if (moduleId === 'sanguoshaCombat') {
    if (action === 'assign_identities') {
      const actors = getAllActors(state, false);
      const idPool = shuffleArray(['主公', '忠臣', '反贼', '内奸', '反贼', '忠臣'].slice(0, actors.length), rng);
      actors.forEach((a, idx) => { rt.identities[a.actorId] = idPool[idx] || '忠臣'; });
      return { ok: true, moduleId, action, identities: { ...rt.identities }, narrativePrompt: `⚔ 【三国杀格局开启】已为 ${actors.length} 位登场角色分发主/忠/反/内身份！` };
    }
    if (action === 'draw_cards') {
      const aid = String(params.actorId || 'pc');
      const count = clamp(Math.trunc(Number(params.count) || 2), 1, 6);
      if (!Array.isArray(rt.hands[aid])) rt.hands[aid] = [];
      const drawn = [];
      for (let i = 0; i < count; i += 1) {
        const card = SANGUOSHA_CARD_POOL[Math.floor(safeRandom(rng) * SANGUOSHA_CARD_POOL.length)];
        const inst = { ...card, instanceId: makeUid('sgs', rng) };
        rt.hands[aid].push(inst);
        drawn.push(inst);
      }
      return { ok: true, moduleId, action, actorId: aid, drawn, hand: rt.hands[aid], narrativePrompt: `⚔ 摸取锦囊手牌：${drawn.map((c) => `【${c.name}】`).join('、')}。` };
    }
    if (action === 'play_card') {
      const aid = String(params.actorId || 'pc');
      const cardName = String(params.cardName || '杀');
      const targetName = params.targetActorId ? resolveActorEntry(state, params.targetActorId).actor.name : '目标';
      if (Array.isArray(rt.hands[aid])) {
        const idx = rt.hands[aid].findIndex((c) => c.name === cardName || c.id === cardName || c.instanceId === params.cardId);
        if (idx !== -1) rt.hands[aid].splice(idx, 1);
      }
      if (cardName === '桃' && state.player && Number.isFinite(Number(state.player.hp))) {
        state.player.hp = Math.min(Number(state.player.maxHp) || 12, Number(state.player.hp) + 2);
      }
      const prompt = `⚔ 【三国杀出牌】发动【${cardName}】指向「${targetName}」——见招拆招！`;
      return { ok: true, moduleId, action, cardName, targetName, narrativePrompt: prompt };
    }
  }

  // ---- 6) cocSanity ----
  if (moduleId === 'cocSanity') {
    if (action === 'san_check') {
      const roll = Math.floor(safeRandom(rng) * 100) + 1;
      const currentSan = Number.isFinite(Number(rt.san)) ? Number(rt.san) : 65;
      const success = roll <= currentSan;
      const loss = success
        ? Math.max(0, Math.trunc(Number(params.successLoss ?? 1)))
        : Math.max(1, Math.trunc(Number(params.failLoss ?? (Math.floor(safeRandom(rng) * 6) + 2))));
      rt.san = clamp(currentSan - loss, 0, rt.maxSan || 99);
      let madness = null;
      if (loss >= 5 || rt.san <= 20) {
        madness = COC_MADNESS_TABLE[Math.floor(safeRandom(rng) * COC_MADNESS_TABLE.length)];
        rt.madnessSymptoms.push({ symptom: madness, sanAfter: rt.san, time: nowIso() });
      }
      const prompt = `👁 【CoC 理智检定】1d100 = ${roll} vs SAN ${currentSan} → ${success ? '理智稳固' : '理智受创'}（SAN -${loss}，剩余 ${rt.san}）${madness ? `｜⚠️ 触发疯狂症状：${madness}` : ''}`;
      appendStateLog(state, 'board-module', 'CoC 理智 SAN 检定', prompt);
      return { ok: true, moduleId, action, roll, success, sanLoss: loss, sanAfter: rt.san, madness, narrativePrompt: prompt };
    }
    if (action === 'recover_san') {
      const gain = Math.max(1, Math.trunc(Number(params.amount) || 5));
      rt.san = clamp((Number(rt.san) || 65) + gain, 0, rt.maxSan || 99);
      return { ok: true, moduleId, action, sanAfter: rt.san, narrativePrompt: `👁 【理智平复】SAN 恢复 +${gain}（当前 ${rt.san}）。` };
    }
  }

  // ---- 7) dndTactical ----
  if (moduleId === 'dndTactical') {
    if (action === 'roll_initiative') {
      const actors = getAllActors(state, false);
      const order = actors.map((a) => ({
        actorId: a.actorId,
        name: a.actor.name || a.actorId,
        initiative: Math.floor(safeRandom(rng) * 20) + 1,
      }));
      if (Array.isArray(params.enemies)) {
        for (const en of params.enemies) {
          order.push({ actorId: `enemy-${en}`, name: String(en), initiative: Math.floor(safeRandom(rng) * 20) + 1, isEnemy: true });
        }
      }
      order.sort((a, b) => b.initiative - a.initiative);
      rt.initiativeOrder = order;
      rt.round = 1;
      const prompt = `🐉 【D&D 先攻顺位】${order.map((o, i) => `${i + 1}.${o.name}(${o.initiative})`).join(' → ')}`;
      return { ok: true, moduleId, action, initiativeOrder: order, narrativePrompt: prompt };
    }
    if (action === 'spend_slot') {
      if ((rt.spellSlots?.current || 0) <= 0) {
        return { ok: false, code: 'NO_SPELL_SLOTS', narrativePrompt: '🐉 当前法术/战技位已耗尽，请先短休或长休恢复！' };
      }
      rt.spellSlots.current -= 1;
      return { ok: true, moduleId, action, spellSlots: { ...rt.spellSlots }, narrativePrompt: `🐉 消耗 1 格法术/战技位（剩余 ${rt.spellSlots.current}/${rt.spellSlots.max}）。` };
    }
    if (action === 'short_rest' || action === 'long_rest') {
      const isLong = action === 'long_rest';
      if (isLong) {
        rt.longRests += 1;
        rt.spellSlots.current = rt.spellSlots.max;
        if (state.player && Number.isFinite(Number(state.player.maxHp))) state.player.hp = state.player.maxHp;
        if (state.player && Number.isFinite(Number(state.player.maxQi))) state.player.qi = state.player.maxQi;
      } else {
        rt.shortRests += 1;
        rt.spellSlots.current = Math.min(rt.spellSlots.max, rt.spellSlots.current + 1);
        if (state.player && Number.isFinite(Number(state.player.maxHp))) {
          state.player.hp = Math.min(state.player.maxHp, (Number(state.player.hp) || 0) + Math.ceil(state.player.maxHp * 0.35));
        }
      }
      const prompt = isLong
        ? `🐉🏕️ 【长休完成】生命、精力与全部法术/战技位（${rt.spellSlots.current}/${rt.spellSlots.max}）已完全回满！`
        : `🐉⛺ 【短休完成】包扎整备恢复部分生命，并回充 1 格战技位（${rt.spellSlots.current}/${rt.spellSlots.max}）！`;
      return { ok: true, moduleId, action, spellSlots: { ...rt.spellSlots }, narrativePrompt: prompt };
    }
  }

  // ---- 8) deckbuilderRoguelike ----
  if (moduleId === 'deckbuilderRoguelike') {
    if (action === 'offer_draft') {
      const picks = shuffleArray(ROGUELIKE_CARD_POOL, rng).slice(0, 3);
      rt.pendingDraft = picks;
      const prompt = `🃏 【战后三选一构筑】请择一加入流派卡组：${picks.map((c, i) => `${i + 1}.【${c.name}】(${c.desc})`).join(' ｜ ')}`;
      return { ok: true, moduleId, action, choices: picks, narrativePrompt: prompt };
    }
    if (action === 'pick_card') {
      const choice = rt.pendingDraft.find((c) => c.id === params.cardId || c.name === params.cardName) || rt.pendingDraft[Number(params.index) || 0];
      if (!choice) return { ok: false, code: 'NO_DRAFT_CARD', narrativePrompt: '当前没有待选的肉鸽构筑卡牌。' };
      rt.deck.push(choice.name);
      rt.pendingDraft = [];
      return { ok: true, moduleId, action, picked: choice, deck: rt.deck.slice(), narrativePrompt: `🃏 已将【${choice.name}】纳入构筑卡组（当前共 ${rt.deck.length} 张）！` };
    }
    if (action === 'add_relic') {
      const relicName = String(params.name || '星辉怀表遗物').trim();
      const relicDesc = String(params.desc || '每幕首张战术卡效果增幅 +1').trim();
      const relic = { name: relicName, desc: relicDesc };
      rt.relics.push(relic);
      return { ok: true, moduleId, action, relic, relics: rt.relics.slice(), narrativePrompt: `🏺 获得被动遗物【${relicName}】：${relicDesc}` };
    }
  }

  // ---- 9) monopolyTrading ----
  if (moduleId === 'monopolyTrading') {
    if (action === 'acquire_property') {
      const name = String(params.name || '旧港商栈据点').trim();
      const rent = Math.max(5, Math.trunc(Number(params.rent) || 35));
      const cost = Math.max(0, Math.trunc(Number(params.cost) || 80));
      if (state.economy && Number(state.economy.balance) >= cost) {
        state.economy.balance -= cost;
        state.economy.totalSpent = (Number(state.economy.totalSpent) || 0) + cost;
      }
      const prop = { id: makeUid('prop', rng), name, rent, level: 1 };
      rt.properties.push(prop);
      return { ok: true, moduleId, action, property: prop, narrativePrompt: `🏦 【产业入手】购得据点「${name}」（每周期收租 +${rent}）！` };
    }
    if (action === 'collect_rent') {
      const totalRent = rt.properties.reduce((acc, p) => acc + (Number(p.rent) || 0), 0);
      rt.totalRentCollected += totalRent;
      if (state.economy) {
        state.economy.balance = (Number(state.economy.balance) || 0) + totalRent;
        state.economy.totalEarned = (Number(state.economy.totalEarned) || 0) + totalRent;
      }
      return { ok: true, moduleId, action, totalRent, narrativePrompt: `🏦💰 【据点收租结算】名下 ${rt.properties.length} 处产业共入账 +${totalRent} 货币！` };
    }
    if (action === 'draw_chance') {
      const card = MONOPOLY_CHANCE_CARDS[Math.floor(safeRandom(rng) * MONOPOLY_CHANCE_CARDS.length)];
      if (state.economy) {
        state.economy.balance = Math.max(0, (Number(state.economy.balance) || 0) + card.goldDelta);
      }
      rt.chanceHistory.push({ ...card, time: nowIso() });
      return { ok: true, moduleId, action, card, narrativePrompt: `🏦🎲 【机会命运格 · ${card.title}】${card.desc}` };
    }
    if (action === 'auction_bid') {
      const item = String(params.item || '黑市压轴奇货');
      const bid = Math.max(1, Math.trunc(Number(params.bid) || 100));
      rt.auctions.push({ item, bid, winner: params.bidder || 'pc', time: nowIso() });
      return { ok: true, moduleId, action, item, bid, narrativePrompt: `🏦🔨 【黑市拍卖落槌】「${item}」以 ${bid} 筹码成交！` };
    }
  }

  // ---- 10) texasHoldemGambit ----
  if (moduleId === 'texasHoldemGambit') {
    if (action === 'start_hand') {
      const deck = shuffleArray(buildDuel54Deck().filter((c) => !c.isJoker), rng);
      const ante = Math.max(5, Math.trunc(Number(params.ante) || modCfg.ante || 15));
      rt.active = true;
      rt.street = 'preflop';
      rt.pot = ante * 2;
      rt.playerHole = deck.splice(0, 2);
      rt.opponentHole = deck.splice(0, 2);
      rt.community = [];
      rt.deck = deck;
      rt.lastResult = null;
      return {
        ok: true,
        moduleId,
        action,
        street: rt.street,
        pot: rt.pot,
        playerHole: rt.playerHole,
        narrativePrompt: `♠ 【德州梭哈开局 · 底池 ${rt.pot}】你摸到底牌 ${formatHandText(rt.playerHole)}，准备进入翻牌博弈！`,
      };
    }
    if (action === 'advance_street') {
      if (!rt.active) return { ok: false, code: 'NO_ACTIVE_HOLDEM', narrativePrompt: '♠ 请先开局发牌（start_hand）。' };
      if (rt.street === 'preflop') {
        rt.community.push(...rt.deck.splice(0, 3));
        rt.street = 'flop';
      } else if (rt.street === 'flop') {
        rt.community.push(...rt.deck.splice(0, 1));
        rt.street = 'turn';
      } else if (rt.street === 'turn') {
        rt.community.push(...rt.deck.splice(0, 1));
        rt.street = 'river';
      }
      return {
        ok: true,
        moduleId,
        action,
        street: rt.street,
        community: rt.community.slice(),
        pot: rt.pot,
        narrativePrompt: `♠ 【德州公共牌 · ${rt.street}】桌面公共牌：${formatHandText(rt.community)}（底池 ${rt.pot}）`,
      };
    }
    if (action === 'bet') {
      const amount = Math.max(5, Math.trunc(Number(params.amount) || 25));
      rt.pot += amount * 2;
      return { ok: true, moduleId, action, pot: rt.pot, narrativePrompt: `♠💰 加注 ${amount}（对手跟注，底池升至 ${rt.pot}）！` };
    }
    if (action === 'fold') {
      rt.active = false;
      rt.street = 'folded';
      return { ok: true, moduleId, action, narrativePrompt: `♠ 审慎弃牌保住剩余筹码，本手结束。` };
    }
    if (action === 'showdown') {
      if (!rt.active) return { ok: false, code: 'NO_ACTIVE_HOLDEM', narrativePrompt: '♠ 当前无进行中的德州牌局。' };
      while (rt.community.length < 5 && rt.deck.length > 0) rt.community.push(rt.deck.shift());
      const pBest = chooseBestSubHand(rt.playerHole.concat(rt.community), 5);
      const oBest = chooseBestSubHand(rt.opponentHole.concat(rt.community), 5);
      const cmp = compareScoreVectors(pBest.rank.scoreVector, oBest.rank.scoreVector);
      const winner = cmp > 0 ? 'player' : (cmp < 0 ? 'opponent' : 'draw');
      rt.active = false;
      rt.street = 'showdown';
      rt.lastResult = { winner, pot: rt.pot, playerRank: pBest.rank, opponentRank: oBest.rank };
      if (winner === 'player' && state.economy) {
        state.economy.balance = (Number(state.economy.balance) || 0) + rt.pot;
      }
      const prompt = `♠🔥 【德州摊牌决胜 · 底池 ${rt.pot}】你组合出【${pBest.rank.label}】(${formatHandText(pBest.hand)}) vs 对手【${oBest.rank.label}】(${formatHandText(oBest.hand)}) → ${winner === 'player' ? '你豪取全部底池！' : (winner === 'draw' ? '平分底池！' : '对手收走底池！')}`;
      return { ok: true, moduleId, action, winner, pot: rt.pot, playerRank: pBest.rank, opponentRank: oBest.rank, narrativePrompt: prompt };
    }
  }

  // ---- 11) unoChainReaction ----
  if (moduleId === 'unoChainReaction') {
    if (action === 'draw_uno') {
      const aid = String(params.actorId || 'pc');
      const drawCount = Math.max(1, Number(params.count) || (rt.penaltyStack > 0 ? rt.penaltyStack : 1));
      if (!Array.isArray(rt.hands[aid])) rt.hands[aid] = [];
      const drawn = [];
      for (let i = 0; i < drawCount; i += 1) {
        const card = UNO_CARDS[Math.floor(safeRandom(rng) * UNO_CARDS.length)];
        rt.hands[aid].push(card);
        drawn.push(card);
      }
      const wasPenalty = rt.penaltyStack > 0;
      rt.penaltyStack = 0;
      const bombHit = drawn.some((c) => c.kind === 'bomb');
      return {
        ok: true,
        moduleId,
        action,
        drawn,
        bombHit,
        narrativePrompt: `🌈 ${wasPenalty ? `吃下叠加惩罚摸 ${drawCount} 张：` : '摸牌：'}${drawn.map((c) => `【${c.label}】`).join('、')}${bombHit ? ' 💥 抽中炸弹猫！快亮出拆弹猫薄荷！' : ''}`,
      };
    }
    if (action === 'play_uno') {
      const cardCode = String(params.cardCode || 'yellow-plus2');
      const card = UNO_CARDS.find((c) => c.code === cardCode || c.label === cardCode) || UNO_CARDS[3];
      rt.topCard = card;
      if (card.kind === 'reverse') rt.direction *= -1;
      if (card.kind === 'skip') rt.skippedNext = true;
      if (card.penalty) rt.penaltyStack += card.penalty;
      return {
        ok: true,
        moduleId,
        action,
        card,
        direction: rt.direction,
        penaltyStack: rt.penaltyStack,
        narrativePrompt: `🌈 【UNO 连锁出牌】甩出【${card.label}】（当前顺位：${rt.direction === 1 ? '顺时针' : '逆时针'}，待吃惩罚叠加 +${rt.penaltyStack}）！`,
      };
    }
  }

  // ---- 12) catanResourceWar ----
  if (moduleId === 'catanResourceWar') {
    if (action === 'claim_region') {
      const region = String(params.region || '旧港贸易区').trim();
      const delta = Math.trunc(Number(params.controlDelta) || 25);
      const resourceType = ['grain', 'ore', 'timber', 'leyline'].includes(params.resourceType) ? params.resourceType : 'ore';
      const cur = rt.regions[region] || { name: region, control: 0, resourceType, diceNumber: Math.floor(safeRandom(rng) * 9) + 3 };
      cur.control = clamp(cur.control + delta, 0, 100);
      rt.regions[region] = cur;
      return { ok: true, moduleId, action, region: cur, narrativePrompt: `🏰 【版图扩张】「${region}」控制度升至 ${cur.control}%（产出：${cur.resourceType}）！` };
    }
    if (action === 'produce_resources') {
      const roll = (Math.floor(safeRandom(rng) * 6) + 1) + (Math.floor(safeRandom(rng) * 6) + 1);
      const gained = {};
      for (const reg of Object.values(rt.regions)) {
        if (reg.control >= 20) {
          const amt = reg.control >= 60 ? 2 : 1;
          rt.resources[reg.resourceType] = (rt.resources[reg.resourceType] || 0) + amt;
          gained[reg.resourceType] = (gained[reg.resourceType] || 0) + amt;
        }
      }
      return { ok: true, moduleId, action, diceTotal: roll, gained, resources: { ...rt.resources }, narrativePrompt: `🏰🎲 【领地产出结算 · 2d6=${roll}】资源收获：${Object.entries(gained).map(([k, v]) => `${k}+${v}`).join('、') || '暂无已控领地产出'}！` };
    }
    if (action === 'diplomacy') {
      const faction = String(params.faction || '铁炉商会');
      const stance = ['alliance', 'trade', 'truce', 'war'].includes(params.stance) ? params.stance : 'alliance';
      const rec = { faction, stance, time: nowIso() };
      rt.treaties.push(rec);
      const labels = { alliance: '缔结军事同盟', trade: '签署自由贸易协定', truce: '达成停战密约', war: '正式公开宣战' };
      return { ok: true, moduleId, action, treaty: rec, narrativePrompt: `🏰📜 【版图外交】与「${faction}」${labels[stance]}！` };
    }
  }

  return {
    ok: false,
    code: 'UNSUPPORTED_MODULE_ACTION',
    moduleId,
    action,
    narrativePrompt: `模组【${meta.name}】暂不支持动作「${String(action)}」。`,
  };
}

export function compileBoardGameModulesPrompt(state) {
  const raw = state && state.directorConfig ? state.directorConfig.boardGameModules : null;
  const mods = normalizeBoardGameModules(raw);
  const enabledList = Object.entries(mods)
    .filter(([, cfg]) => cfg && cfg.enabled === true)
    .map(([id, cfg]) => ({ id, meta: BOARD_GAME_MODULES[id], cfg }))
    .filter((x) => Boolean(x.meta));

  const lines = [
    '【有机叙事优先铁律（严禁机械强插检定与强行放逐）】',
    '- 绝不每回合强迫玩家掷骰、比扑克牌、强制验物、强行开战或强行投票放逐！纯角色扮演、探索闲聊、日常互动与感情升温必须丝滑流畅推进；仅当玩家主动发起真正高风险/对抗性行动时，再按逻辑在行动前（pre_action）/交锋中（mid_exchange）/行动后（post_consequence）发起检定。',
    '- 放逐投票（werewolfExile）绝不硬编码进合作冒险团；仅当玩家主动开启【狼人杀放逐模组】时生效，且局中任何时刻均可热关闭或重新开启。',
  ];

  if (enabledList.length === 0) {
    lines.push('【当前热插拔桌游模组】全部处于静默关闭状态（纯正沉浸式跑团叙事）。');
  } else {
    lines.push(`【已启用的热插拔桌游模组（共 ${enabledList.length} 项，仅启用项生效）】`);
    for (const item of enabledList) {
      lines.push(`- ${item.meta.icon} ${item.meta.name}：${item.meta.gmDirective}`);
    }
  }

  return lines.join('\n');
}
