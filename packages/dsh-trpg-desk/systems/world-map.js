/**
 * 跑团台 v2.2.0 · 文本大世界地图、非线性迷雾/多位面探索、副本邀约判定与多视角平行旁白引擎
 *
 * 100% 纯零依赖自包含 ES Module（零 import、零 Node 专属模块），可无缝运行于
 * Node.js、现代浏览器、独立桌面端（WebView2）与 Android WebView。
 *
 * 核心模块：
 * 1. 非线性双模大世界地图引擎（`mapTopology`: "fog-open-world" 超大迷雾大世界 vs "multi-realm" 无限流/跨星域/多位面穿梭）
 *    - 覆盖全 28 套内置剧本及任意 AI 锻造世界的 14–16 节点网状文本地图
 *    - 完整支持居住地（home）、日常场所（daily）、集散枢纽（hub）、多星级副本禁区（dungeon ★~★★★★★）与隐秘秘境（secret）
 *    - 迷雾探索进度（unlocked / rumored / hidden）、地点专属深度交互动作（performLocationAction）、跨位面穿梭（travelToRealm / unlockRealm）
 *    - 动态地图扩展（registerMapLocation）、自由移动（travelToLocation）、回家休整（restAtHome）
 * 2. 副本邀约组队判定系统（inviteCompanionToDungeon / enterDungeon / returnToBase）
 *    - 支持「生死相依」/「过命之交」/ bypassTrustLock / immuneToBetrayal 特质零检定直接秒同意（autoAccepted）
 *    - 支持四维邀约方式：好感（affinity）、信赖（trust）、霸气/威望/口才（aura）、重赏分红（reward）
 *    - 进本自动协同搬运远征小队（squadIds）并同步更新 squadTopology 分队拓扑
 * 3. 多视角平行旁白引擎（simulateOffscreenCompanions / normalizeOffscreenNarratives / compileWorldMapPrompt）
 *    - 主视角（Primary POV）深度聚焦主角与同行小队，未受邀/留守同伴在地图各处鲜活自主游历
 *    - 自动生成与清洗「📡 平行视角旁白 · 此时另一边……」结构化片段（scene.offscreenNarratives）
 *    - 提供 AI 主持人系统提示词注入（compileWorldMapPrompt）与统一 map_action 调度器（applyWorldMapAction）
 */

export const WORLD_MAP_VERSION = '2.2.0';

/* -------------------------------------------------------------------------- */
/* 0. 通用零依赖纯函数工具                                                      */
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

function cleanStr(val, fallback = '', maxLen = 500) {
  if (typeof val !== 'string') return fallback;
  const t = val.trim();
  return t ? t.slice(0, maxLen) : fallback;
}

function slugifyId(text, prefix = 'loc') {
  const ascii = String(text || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
  if (ascii && ascii.length >= 2) return ascii;
  const stamp = Date.now().toString(36).slice(-5);
  const rand = Math.floor(safeRandom() * 46656).toString(36).padStart(3, '0');
  return `${prefix}-${stamp}-${rand}`;
}

function pickOne(arr, rng = defaultRng) {
  if (!Array.isArray(arr) || arr.length === 0) return null;
  const idx = Math.floor(safeRandom(rng) * arr.length);
  return arr[clamp(idx, 0, arr.length - 1)];
}

function appendMapLog(state, title, text) {
  if (!state || typeof state !== 'object') return;
  if (!Array.isArray(state.log)) state.log = [];
  const nextSeq = state.log.reduce((m, item) => Math.max(m, Number(item && item.seq) || 0), 0) + 1;
  state.log.push({
    seq: nextSeq,
    kind: 'world-map',
    title,
    text,
    time: nowIso(),
  });
}

function getPcId(state) {
  return (state && state.player && state.player.id) || 'pc';
}

function getPcName(state) {
  return (state && state.player && state.player.name) || '主角';
}

function getActiveParty(state) {
  if (!state || !Array.isArray(state.party)) return [];
  return state.party.filter(
    (m) => m && typeof m === 'object' && m.lifeStatus !== 'dead' && m.lifeStatus !== 'departed',
  );
}

function findActorByQuery(state, query) {
  if (!state || typeof state !== 'object') return null;
  const needle = String(query || '').trim().toLowerCase();
  if (!needle) return null;
  const pcId = getPcId(state);
  if (
    state.player
    && ['pc', 'player', '主角', String(pcId).toLowerCase(), String(state.player.name || '').toLowerCase()].includes(needle)
  ) {
    return { actor: state.player, actorId: pcId, isPlayer: true };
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
  return null;
}

/* -------------------------------------------------------------------------- */
/* 1. 区域类型、迷雾状态、拓扑模式、邀约策略与交互动作常量                        */
/* -------------------------------------------------------------------------- */

export const ZONE_TYPES = Object.freeze({
  home: { id: 'home', label: '居住地', icon: '🏠', desc: '个人宿舍、安全屋与居所，可安心休整回满状态并推进日程' },
  daily: { id: 'daily', label: '日常场所', icon: '☕', desc: '食堂、商铺、酒馆、图书馆与街区等日常互动与补给点' },
  hub: { id: 'hub', label: '集散枢纽', icon: '🧭', desc: '社团活动室、中枢大厅、广场与交通枢纽，四通八达' },
  dungeon: { id: 'dungeon', label: '副本禁区', icon: '⚔️', desc: '蕴藏危机与丰厚回报的探索副本、秘境或敌方核心据点' },
  secret: { id: 'secret', label: '隐秘秘境', icon: '🗝️', desc: '潜藏于深层迷雾中的隐藏密道、秘库或奇遇之地' },
});

export const FOG_STATES = Object.freeze({
  unlocked: { id: 'unlocked', label: '已解锁', icon: '🗺️', desc: '视野明朗，可自由前往并执行地点专属深度交互' },
  rumored: { id: 'rumored', label: '迷雾传闻', icon: '🌫️', desc: '只见轮廓与传闻，可通过探索邻近区域、打探情报或亲自踏入驱散迷雾' },
  hidden: { id: 'hidden', label: '未知深雾', icon: '⬛', desc: '深埋迷雾之中的秘境或禁区，需深入探索邻近已解锁节点或剧情指引方现端倪' },
});

export const MAP_TOPOLOGIES = Object.freeze({
  'fog-open-world': {
    id: 'fog-open-world',
    label: '迷雾大世界',
    icon: '🌫️',
    desc: '超大非线性网状大世界，开局视野仅覆盖附近 4–5 处地点，通过实地探索、查证与传闻逐步驱散迷雾版图',
  },
  'multi-realm': {
    id: 'multi-realm',
    label: '多位面穿梭',
    icon: '🌌',
    desc: '跨星域/主神空间/多位面非线性穿梭架构，支持在主枢纽与多个独立高危副本位面间解锁跃迁',
  },
});

export const INVITE_APPROACHES = Object.freeze({
  affinity: { id: 'affinity', label: '好感邀约', icon: '💗', desc: '以私交感情与默契邀约同行（加值 = 好感 / 15）' },
  trust: { id: 'trust', label: '信赖托付', icon: '🤝', desc: '以彼此信赖与后背相托发出邀请（加值 = 信赖 / 15）' },
  aura: { id: 'aura', label: '霸气威望/口才', icon: '👑', desc: '以主角气场、心性魅力、口才技能与角色等级折服同伴' },
  reward: { id: 'reward', label: '重赏分红', icon: '💰', desc: '以丰厚经费/赏金分红打动同伴入队（加值取决于出价）' },
});

export const LOCATION_ACTION_KINDS = Object.freeze([
  'explore',
  'rest',
  'social',
  'shop',
  'investigate',
  'dungeon',
  'realm_jump',
  'custom',
]);

/* -------------------------------------------------------------------------- */
/* 2. 地点动作与节点构造函数                                                    */
/* -------------------------------------------------------------------------- */

function buildDefaultActionsForLocation(loc) {
  const actions = [];
  const zt = loc.zoneType || 'daily';

  actions.push({
    id: `act-${loc.id}-explore`,
    label: '实地探索驱散迷雾',
    kind: 'explore',
    desc: `仔细勘察「${loc.name}」周边暗径与动静，有机会驱散相邻区域的迷雾并发现隐藏线索。`,
    timeCost: '半刻钟',
  });

  if (zt === 'home') {
    actions.push({
      id: `act-${loc.id}-rest`,
      label: '安心休整过夜',
      kind: 'rest',
      desc: `在「${loc.name}」舒展身心，彻底恢复气血与精力并推进世界日程（+1 天）。`,
      timeCost: '一夜',
    });
    actions.push({
      id: `act-${loc.id}-social`,
      label: '促膝夜谈叙旧',
      kind: 'social',
      desc: `与身处「${loc.name}」的同伴泡茶深聊，增进彼此好感与信赖。`,
      timeCost: '一小时',
    });
  } else if (zt === 'daily') {
    actions.push({
      id: `act-${loc.id}-social`,
      label: '请客小聚互动',
      kind: 'social',
      desc: `在「${loc.name}」与在场同伴共进餐点或闲谈打趣，自然提升好感与默契。`,
      costGold: 15,
      timeCost: '半小时',
    });
    actions.push({
      id: `act-${loc.id}-shop`,
      label: '淘货补给 / 打听传闻',
      kind: 'shop',
      desc: `翻看「${loc.name}」的特色摊位与补给货架，或花点小钱打探周边隐秘去处。`,
      timeCost: '二十分钟',
    });
    actions.push({
      id: `act-${loc.id}-investigate`,
      label: '暗中留心查证',
      kind: 'investigate',
      desc: `留意「${loc.name}」来往行人与旧物细节，进行一次洞察查证检定。`,
      timeCost: '半小时',
    });
  } else if (zt === 'hub') {
    actions.push({
      id: `act-${loc.id}-social`,
      label: '组织简报与交流',
      kind: 'social',
      desc: `在「${loc.name}」与同伴交换情报、商讨下一站路线，稳固小队信赖。`,
      timeCost: '半小时',
    });
    actions.push({
      id: `act-${loc.id}-investigate`,
      label: '查阅布告与线报',
      kind: 'investigate',
      desc: `翻阅「${loc.name}」张贴的最新动向与委托，尝试揭晓周边未知区域。`,
      timeCost: '二十分钟',
    });
  } else if (zt === 'dungeon') {
    actions.push({
      id: `act-${loc.id}-dungeon`,
      label: `率远征小队闯入（${'★'.repeat(Math.max(1, loc.dangerStars || 1))}）`,
      kind: 'dungeon',
      desc: `集结已应邀的远征小队正式踏入「${loc.name}」展开主视角深潜冒险。`,
      timeCost: '数小时',
    });
    actions.push({
      id: `act-${loc.id}-investigate`,
      label: '外围踩点侦察',
      kind: 'investigate',
      desc: `不惊动深处强敌的前提下，先在「${loc.name}」外围摸清巡逻路线与机关破绽。`,
      timeCost: '半小时',
    });
  } else if (zt === 'secret') {
    actions.push({
      id: `act-${loc.id}-investigate`,
      label: '参悟秘境遗痕',
      kind: 'investigate',
      desc: `细细查验「${loc.name}」深处鲜为人知的阵纹、秘匣或尘封记录。`,
      timeCost: '一小时',
    });
    actions.push({
      id: `act-${loc.id}-dungeon`,
      label: '深入秘境核心',
      kind: 'dungeon',
      desc: `携同行小队踏入「${loc.name}」最隐秘的区域，直面秘境考验与奇遇。`,
      timeCost: '两小时',
    });
  }

  return actions;
}

function mkLoc(spec) {
  const zoneType = ZONE_TYPES[spec.zoneType] ? spec.zoneType : 'daily';
  const dangerStars = clamp(Math.trunc(Number(spec.dangerStars) || 0), 0, 5);
  const fogState = FOG_STATES[spec.fogState]
    ? spec.fogState
    : (spec.discovered === true ? 'unlocked' : 'rumored');
  const discovered = fogState === 'unlocked';
  const base = {
    id: cleanStr(spec.id, slugifyId(spec.name || 'loc')),
    name: cleanStr(spec.name, '未知地点', 80),
    zoneType,
    region: cleanStr(spec.region, '核心区域', 60),
    realmId: cleanStr(spec.realmId, 'realm-main', 60),
    ownerActorId: spec.ownerActorId ? cleanStr(String(spec.ownerActorId), '', 60) : null,
    description: cleanStr(spec.description, '一处气息鲜明、等待探索的地点。', 600),
    rumorText: cleanStr(
      spec.rumorText,
      `传闻在「${cleanStr(spec.region, '附近区域')}」深处藏有一处名为「${cleanStr(spec.name, '未知之地')}」的去处，具体细节尚笼罩在迷雾之中。`,
      300,
    ),
    atmosphere: cleanStr(spec.atmosphere, '静谧而暗藏故事感', 120),
    dangerStars,
    recommendedPartySize: clamp(
      Math.trunc(Number(spec.recommendedPartySize) || (dangerStars >= 4 ? 4 : dangerStars >= 2 ? 3 : dangerStars >= 1 ? 2 : 1)),
      1,
      4,
    ),
    connectedIds: Array.isArray(spec.connectedIds)
      ? Array.from(new Set(spec.connectedIds.map((x) => String(x || '').trim()).filter(Boolean)))
      : [],
    travelTimeLabel: cleanStr(spec.travelTimeLabel, dangerStars >= 3 ? '约 25 分钟' : '约 8 分钟', 40),
    discovered,
    fogState,
    lootTags: Array.isArray(spec.lootTags)
      ? spec.lootTags.map((x) => cleanStr(String(x), '', 40)).filter(Boolean)
      : [],
    activities: Array.isArray(spec.activities)
      ? spec.activities.map((x) => cleanStr(String(x), '', 60)).filter(Boolean)
      : [],
    exploredCount: Math.max(0, Math.trunc(Number(spec.exploredCount) || 0)),
  };
  const customActions = Array.isArray(spec.actions) && spec.actions.length > 0
    ? spec.actions.map((a, idx) => ({
        id: cleanStr(a.id, `act-${base.id}-${idx + 1}`, 80),
        label: cleanStr(a.label, '地点交互', 60),
        kind: LOCATION_ACTION_KINDS.includes(a.kind) ? a.kind : 'custom',
        desc: cleanStr(a.desc, '', 240),
        ...(Number.isFinite(Number(a.costGold)) && Number(a.costGold) > 0 ? { costGold: Math.trunc(Number(a.costGold)) } : {}),
        ...(a.timeCost ? { timeCost: cleanStr(a.timeCost, '', 40) } : {}),
        ...(a.targetRealmId ? { targetRealmId: cleanStr(a.targetRealmId, '', 60) } : {}),
      }))
    : [];
  const defaults = buildDefaultActionsForLocation(base);
  const merged = customActions.length > 0 ? customActions.slice() : [];
  const haveKinds = new Set(merged.map((a) => a.kind));
  for (const def of defaults) {
    if (!haveKinds.has(def.kind)) {
      merged.push(def);
      haveKinds.add(def.kind);
    }
  }
  base.actions = merged;
  return base;
}

/**
 * 快捷构建 14 节点标准非线性迷雾大世界模板（确保四通八达、环网互联、5 解锁 + 5 传闻 + 4 深雾）。
 * tuples: [id, name, zoneType, region, dangerStars, fogState, ownerSlot, travelTime, atmosphere, desc, rumor, lootTags, activities, connectedIds, extraActions?]
 */
function buildStandardFogTemplate(genreKey, worldTitle, startId, realmName, realmBadge, realmDesc, defs) {
  const locations = defs.map((d) =>
    mkLoc({
      id: d[0],
      name: d[1],
      zoneType: d[2],
      region: d[3],
      realmId: 'realm-main',
      dangerStars: d[4],
      fogState: d[5],
      ownerActorId: d[6] || null,
      travelTimeLabel: d[7],
      atmosphere: d[8],
      description: d[9],
      rumorText: d[10],
      lootTags: d[11],
      activities: d[12],
      connectedIds: d[13],
      actions: d[14] || [],
    }),
  );
  return {
    genreKey,
    worldTitle,
    mapTopology: 'fog-open-world',
    startLocationId: startId,
    realms: [
      {
        id: 'realm-main',
        name: realmName,
        badge: realmBadge,
        description: realmDesc,
        unlocked: true,
        dangerTier: 3,
        locationIds: locations.map((l) => l.id),
      },
    ],
    locations,
  };
}

/* -------------------------------------------------------------------------- */
/* 3. 全题材精编文本世界地图模板库（17 套独立深度大地图 + 全 28 剧本精准映射）     */
/* -------------------------------------------------------------------------- */

function createYunjinTemplate() {
  return buildStandardFogTemplate(
    'yunjin-wenjian',
    '《开局超豪华 S 级天赋，但怎么我剑谱是空白的？》云津大学全境文本图谱',
    'yj-old-field',
    '云津大学表里双界',
    '⚔️ 青春剑道 · 校园里侧',
    '白日是烤肠香与社团锣鼓齐飞的江畔名校，入夜与雨落时却处处渗出百年剑宗留下的里侧灵韵。',
    [
      [
        'yj-shen-dorm', '沈行舟宿舍', 'home', '北苑宿舍区', 0, 'unlocked', 'pc', '步行 5 分钟',
        '旧电扇嗡嗡轻转，书桌堆满哲学笔记与画歪的横格作业纸符',
        '北苑四楼靠窗的男生寝室，阳台上晾着洗旧的连帽卫衣，书桌摊着哲学笔记与半包没拆封的矿泉水。关上门便能悄悄意念唤出那本外人只见万丈金光、唯独自己看得见满页空白的 S 级无字剑谱，安心补觉、整理战利品，或对着窗外江风复盘今日奇遇。',
        '哲学系大一新生的蜗居。',
        ['作业纸符', '泡面补给', '旧笔记'],
        ['补觉回血', '临摹作业纸符', '整理无字剑谱'],
        ['yj-old-field', 'yj-canteen-3f', 'yj-wen-dorm', 'yj-backstreet-market'],
        [
          { id: 'act-yj-shen-rest', label: '在宿舍补觉休整', kind: 'rest', desc: '关灯拉帘好好睡上一觉，回满气血与灵息，迎来云津大学新的一天。', timeCost: '一夜' },
          { id: 'act-yj-shen-talisman', label: '挑灯画几张作业纸符', kind: 'investigate', desc: '借着台灯微光摩挲无字剑谱，试着在横格纸上复现今日见过的剑意。', timeCost: '半小时' },
        ],
      ],
      [
        'yj-wen-dorm', '温见夏宿舍', 'home', '南苑女生楼', 0, 'unlocked', 'wen-jianxia', '步行 6 分钟',
        '阳台上挂着晒干的竹剑护具与橘子味洗衣液清香，门缝贴着「招新冲鸭」便签',
        '南苑楼下总停着温见夏那辆车铃叮当响的旧单车，宿舍窗台摆着一排手写社团海报与红糖姜茶。这里常能偶遇刚练完晨剑、头发还冒着热气的直球学姐。',
        '藏锋社社长温见夏的寝室楼下。',
        ['竹剑护具', '手绘海报', '红糖姜茶'],
        ['楼下递早饭', '约温见夏晨练', '打听社团旧事'],
        ['yj-shen-dorm', 'yj-canteen-3f', 'yj-old-field', 'yj-tianshu-dojo'],
        [
          { id: 'act-yj-wen-social', label: '楼下送热豆浆聊剑招', kind: 'social', desc: '拎两杯热豆浆在南苑桂花树下等温见夏，聊聊剑道与藏锋社的明天。', costGold: 10, timeCost: '半小时' },
        ],
      ],
      [
        'yj-b1-13', 'B1-13藏锋活动室', 'hub', '旧体育楼地下层', 0, 'unlocked', 'su-qingwu', '步行 4 分钟',
        '独立老空调吹出微凉白风，白板上贴满苏青梧的收支表、粉笔阵图与空置剑匣',
        '挂着歪斜手写木牌的地下活动室，是藏锋社四人最后的秘密基地。墙角立着三柄练习木剑与一张算账折叠桌，最深处的樟木剑匣虽空空如也，却仍留着一缕淡淡雨声。',
        '藏锋社拥有独立空调的地下大本营。',
        ['社团经费账本', '练习木剑', '阵法粉笔', '空樟木剑匣'],
        ['召开藏锋社作战会', '盘点社团经费', '擦拭木剑切磋'],
        ['yj-old-field', 'yj-old-library', 'yj-union-301', 'yj-lost-window', 'yj-bell-tower'],
        [
          { id: 'act-yj-b1-brief', label: '白板战术简报会', kind: 'social', desc: '围在白板前听苏青梧分析账本与局势，给藏锋社全员鼓劲提升默契。', timeCost: '半小时' },
          { id: 'act-yj-b1-rest', label: '吹空调小憩回神', kind: 'rest', desc: '趴在折叠桌上借 B1-13 的冷气打个盹，平复疲惫与灵息波动。', timeCost: '一小时' },
        ],
      ],
      [
        'yj-old-field', '旧操场百团广场', 'hub', '校内中心轴', 0, 'unlocked', null, '起点',
        '塑胶跑道晒出微暖草木气，百顶招新帐篷彩旗猎猎，烤肠香与广播电流交织',
        '九月云津大学最热闹的露天广场，从剑道社到推理社上百个摊位沿跑道排开。角落那块被雨泡歪的「藏锋社」招牌正迎风晃荡，四面八方的校园小路都从这里辐射开去。',
        '百团大战热火朝天的主会场。',
        ['招新矿泉水', '社团传单', '烤肠摊补给'],
        ['看社团招新热闹', '打听校内八卦', '向各区自由出发'],
        ['yj-shen-dorm', 'yj-wen-dorm', 'yj-b1-13', 'yj-canteen-3f', 'yj-old-library', 'yj-union-301', 'yj-tianshu-dojo'],
      ],
      [
        'yj-canteen-3f', '二食堂三楼', 'daily', '校园生活区', 0, 'unlocked', null, '步行 5 分钟',
        '油烟与糖醋里脊的甜香扑面而来，靠窗卡座总被刚下课的社团学生占满',
        '云津大学性价比最高的干饭圣地，三楼铁板窗口的糖醋里脊与冰镇酸梅汤堪称镇楼绝活。花一点社团经费请三位姑娘吃顿热饭，往往比十句漂亮话更能拉近距离。',
        '全校风评最好的糖醋里脊聚集地。',
        ['糖醋里脊', '冰镇酸梅汤', '饭卡余温'],
        ['请同伴吃糖醋里脊', '偷听邻桌八卦', '打包夜宵'],
        ['yj-shen-dorm', 'yj-wen-dorm', 'yj-old-field', 'yj-backstreet-market', 'yj-hospital-gate'],
        [
          { id: 'act-yj-canteen-treat', label: '请同伴吃糖醋里脊', kind: 'social', desc: '豪气刷卡端上三大盘糖醋里脊和酸梅汤，在欢笑声中大幅拉近与在场同伴的好感！', costGold: 24, timeCost: '四十分钟' },
        ],
      ],
      [
        'yj-old-library', '旧图书馆阅览室', 'daily', '教学老区', 1, 'rumored', null, '步行 7 分钟',
        '泛黄古籍与旧木地板散发檀墨香，三楼特藏柜后隐约传来雨滴落纸般的微响',
        '建于上世纪的红砖老馆，平时少有新生踏足，地下档案室却锁着历届青岚杯名录、2023 年旧合照以及关于「云津钟楼封印」的校志残页。',
        '听说旧图书馆三楼特藏室里压着藏锋社三年前的老档案与奇怪借书卡。',
        ['旧校志残页', '青岚杯旧照', '古籍阵图'],
        ['翻查 2023 旧档', '向馆员打听白汀', '借阅符箓典籍'],
        ['yj-old-field', 'yj-b1-13', 'yj-lost-window', 'yj-bell-tower', 'yj-bamboo-path'],
        [
          { id: 'act-yj-lib-search', label: '翻查百年校志与旧档', kind: 'investigate', desc: '钻进红砖特藏架检索白汀、听雨剑与旧钟楼封印的蛛丝马迹。', timeCost: '一小时' },
        ],
      ],
      [
        'yj-backstreet-market', '后街灵物坊市', 'daily', '校外南后街', 1, 'rumored', null, '步行 10 分钟',
        '白日是平平无奇的奶茶文具街，暮色降临后卷帘门半拉，玉简朱砂与旧法器悄然摆摊',
        '云津大学南门外的老后街，只有通晓里侧规矩的修士学生才懂得对上暗号。杂货铺老掌柜手里既有便宜好用的朱砂符纸，也握着不少关于失物深库与黑市的秘闻。',
        '传闻校外南后街天擦黑后会冒出只对暗号的里侧摊位，专卖朱砂符纸和稀奇旧物。',
        ['朱砂符纸', '凝灵玉佩', '里侧暗号手绘地图', '旧剑穗'],
        ['坊市淘货补给', '买一份里侧情报图', '听散修闲话'],
        ['yj-shen-dorm', 'yj-canteen-3f', 'yj-hospital-gate', 'yj-bamboo-path'],
        [
          { id: 'act-yj-market-shop', label: '逛后街灵物摊淘货', kind: 'shop', desc: '对上掌柜的里侧暗号，挑选合手的符纸、剑穗与补给好物。', timeCost: '半小时' },
          { id: 'act-yj-market-rumor', label: '买一盏茶打听隐秘路径', kind: 'explore', desc: '塞给情报贩子一点茶水钱，撬开后山秘径或旧医院后门的迷雾传闻。', costGold: 20, timeCost: '半小时' },
        ],
      ],
      [
        'yj-union-301', '学生活动中心301', 'hub', '行政教学区', 1, 'rumored', null, '步行 6 分钟',
        '走廊贴满年度复核红头文件，会议室门缝飘出保温杯枸杞茶香与严苛敲桌声',
        '校社联年审办公室所在，梁老师坐镇此地把关全校社团存续。这里既决定着藏锋社今晚 19:30 的生死复核，也常有天枢剑社的人前来递交合并申请。',
        '学生活动中心三楼 301 是社联年审复核的必经之地，规矩森严。',
        ['年审复核表', '社联批条', '优秀社团经费凭证'],
        ['提交复核材料', '与梁老师周旋', '查看全校社团榜'],
        ['yj-old-field', 'yj-b1-13', 'yj-lost-window', 'yj-tianshu-dojo'],
      ],
      [
        'yj-lost-window', '失物招领处窗口', 'daily', '行政楼底层', 1, 'rumored', null, '步行 7 分钟',
        '防盗铁栅栏后堆着泛黄登记簿，值班周伯摇着蒲扇眯眼打量每一位来客',
        '看似寻常的半地下铁窗，实则镇守着「无尽失物深库」的表层入口。想要拿回存放三年的听雨剑，必须先在周伯这里验明认领印记，再踏入那扇铁门之后的回廊。',
        '据说行政楼底层的失物招领处堆了十年的旧伞和遗物，门后另有乾坤。',
        ['泛黄认领收条', '旧黑伞', '周伯的茶饼'],
        ['与周伯套近乎', '核对 2023-09-01 登记簿', '叩开深库铁门'],
        ['yj-b1-13', 'yj-old-library', 'yj-union-301', 'yj-lost-vault'],
      ],
      [
        'yj-lost-vault', '无尽失物深库', 'dungeon', '行政楼里侧空间', 3, 'hidden', null, '踏入铁门即达',
        '货架无限延伸至雨雾深处，成千上万件被遗忘的旧物低声呜咽，空中有细密冷雨飘落',
        '【★★★ 副本禁区】失物招领处铁门之后折叠展开的里侧迷宫。每一排货架都按年份收容着校园执念旧物，违背认领规矩者会遭到「催领灵压」与失物傀儡围堵；传闻镇社之宝「听雨剑」正沉睡在 2023-09-01 区域。',
        '周伯铁门背后藏着一座一眼望不到头的雨夜失物迷宫，寻常新生极易迷失其中。',
        ['听雨剑线索', '执念旧物残片', '雨纹灵晶', '失落校徽'],
        ['循粉笔记号闯库', '对抗催领灵压', '认领镇社之宝'],
        ['yj-lost-window', 'yj-bell-tower'],
      ],
      [
        'yj-bell-tower', '旧钟楼封印塔', 'dungeon', '老校西侧禁区', 4, 'hidden', null, '步行 14 分钟',
        '青铜古钟长满墨绿苔痕，铁锁链在无风之夜自行碰撞，塔顶阵纹隐隐泛出赤光',
        '【★★★★ 高危副本】云津大学建校百年来最森严的禁地，底层砖石刻满前代剑修留下的镇压大阵。每逢阴雨子时，钟摆异动便会撕开里侧裂缝，非默契小队切勿轻入。',
        '老校区西边拉着警戒线的荒废钟楼，夜里常有人听见无风自鸣的沉闷钟声。',
        ['镇魂古铜片', '百年剑碑拓片', '赤曜灵髓'],
        ['勘破百年阵眼', '镇压裂缝妖灵', '追寻白汀失踪真相'],
        ['yj-b1-13', 'yj-old-library', 'yj-lost-vault', 'yj-bamboo-path'],
      ],
      [
        'yj-hospital-gate', '云津医院旧后门', 'dungeon', '校外旧医疗区', 3, 'hidden', 'zhao-keyin', '步行 12 分钟',
        '消毒水混着苦涩草药味，铁门锈迹斑斑，值班室窗帘后偶尔掠过提着小白药箱的纤瘦身影',
        '【★★★ 副本禁区】停用多年的旧住院部后门，也是医修世家暗中处置灵伤异变的隐秘通道。阴湿长廊里残存着失控的药气与旧病历执念，赵可茵对这里的暗锁熟得令人起疑。',
        '校外那扇常年挂锁的旧医院后门，半夜却总有微弱白炽灯光闪过。',
        ['祝由银针盒', '秘制止血膏', '旧病历密档'],
        ['探查旧诊室秘档', '净化逸散药瘴', '寻访赵可茵隐秘渊源'],
        ['yj-canteen-3f', 'yj-backstreet-market', 'yj-bamboo-path'],
      ],
      [
        'yj-tianshu-dojo', '天枢剑社道场', 'dungeon', '新体育馆副楼', 2, 'rumored', null, '步行 9 分钟',
        '原木地板擦得反光，数十名剑道部员齐声喝斩，墙上高悬「青岚魁首」金字匾额',
        '【★★ 切磋/踢馆副本】校内第一大剑道社团的豪华道场，由眼高于顶的秦朗带队。这里既是青岚杯劲敌的大本营，也是磨砺剑意、赢取声望与戳穿吞并阴谋的绝佳演武场。',
        '听说新体育馆副楼的天枢剑社财大气粗，近期正四处放话要吞并藏锋社。',
        ['精铁练习剑', '青岚剑谱注疏', '挑战胜者锦旗'],
        ['登门约战切磋', '与秦朗正面交锋', '观摩高阶剑势'],
        ['yj-old-field', 'yj-wen-dorm', 'yj-union-301'],
      ],
      [
        'yj-bamboo-path', '后山竹林秘径', 'secret', '云津后山', 2, 'hidden', null, '步行 15 分钟',
        '翠竹连天，石阶尽头悬着半块残破剑石，山风穿过竹叶竟隐约合着剑鸣拍节',
        '【★★ 隐秘秘境】掩映在后山荒径深处的古剑修试剑坪，寻常游人走三遍都会被天然迷阵绕回山脚。唯有携带无字剑谱或经人引路者，方能窥见前辈刻在青石上的绝学剑痕。',
        '后山竹林深处藏着一处传说会「替人试剑」的石坪，鲜少有人真正找到过入口。',
        ['青竹剑意石拓', '山泉灵露', '失传残式'],
        ['观摩青石剑痕', '林间静修突破', '触发隐秘奇遇'],
        ['yj-old-library', 'yj-backstreet-market', 'yj-bell-tower', 'yj-hospital-gate'],
      ],
    ],
  );
}

function createInfiniteStationTemplate() {
  const locations = [
    // Realm 1: 主神中枢空间 (unlocked)
    mkLoc({
      id: 'inf-hub-room', name: '轮回者私人安全屋', zoneType: 'home', region: '中枢居住环', realmId: 'realm-hub',
      ownerActorId: 'pc', dangerStars: 0, fogState: 'unlocked', travelTimeLabel: '瞬时',
      atmosphere: '纯白光壁可根据心念投影窗景，重力恒定，绝对隔离一切诅咒与追杀',
      description: '主神分配给编号小队的独立居所，室内设有全身修复舱、装备陈列墙与战术推演桌。每次副本九死一生归来后，只有这里能让人真正卸下防备。',
      lootTags: ['修复针剂', '个人存储箱'], activities: ['使用修复舱回血', '盘点支线剧情点', '与同伴复盘'],
      connectedIds: ['inf-hub-plaza', 'inf-hub-dorm'],
    }),
    mkLoc({
      id: 'inf-hub-dorm', name: '小队共用休整舱', zoneType: 'home', region: '中枢居住环', realmId: 'realm-hub',
      dangerStars: 0, fogState: 'unlocked', travelTimeLabel: '步行 2 分钟',
      atmosphere: '暖黄灯带照着几张行军床与战术沙盘，桌上还温着刚冲好的速溶咖啡',
      description: '队友们日常落脚与擦拭武器的共用休息舱，门牌上刻着小队代号。不随你出征的同伴通常会留在这里打理装备或推演下个位面的情报。',
      lootTags: ['战术干粮', '弹药补给'], activities: ['与同伴交流情报', '调校装备'],
      connectedIds: ['inf-hub-room', 'inf-hub-plaza', 'inf-hub-arena'],
    }),
    mkLoc({
      id: 'inf-hub-plaza', name: '主神光球广场', zoneType: 'hub', region: '中枢核心区', realmId: 'realm-hub',
      dangerStars: 0, fogState: 'unlocked', travelTimeLabel: '起点',
      atmosphere: '百米高的纯白光球静静悬浮于星海穹顶下，脚下光柱直通各大位面传送门',
      description: '终焉轮回站的绝对核心，数道通往不同恐怖与奇幻位面的传送光柱环绕广场而立。向光球默念即可开启跨位面跃迁、兑换强化血统或解锁高阶世界坐标。',
      lootTags: ['位面坐标芯片', '主神提示笺'], activities: ['切换目标位面', '查看轮回倒计时', '集结远征队'],
      connectedIds: ['inf-hub-room', 'inf-hub-dorm', 'inf-hub-market', 'inf-hub-arena', 'inf-sub-platform'],
      actions: [
        { id: 'act-inf-jump-sub', label: '跃迁至【丧尸地铁城】', kind: 'realm_jump', targetRealmId: 'realm-subway', desc: '踏入一号光柱，直达生化沦陷的地下轨道世界。', timeCost: '瞬时传送' },
        { id: 'act-inf-jump-sky', label: '跃迁至【蒸汽浮空城】', kind: 'realm_jump', targetRealmId: 'realm-skycity', desc: '踏入二号光柱，前往云端发条齿轮帝国（需先解锁位面）。', timeCost: '瞬时传送' },
      ],
    }),
    mkLoc({
      id: 'inf-hub-market', name: '兑换长廊黑市', zoneType: 'daily', region: '中枢商业环', realmId: 'realm-hub',
      dangerStars: 1, fogState: 'unlocked', travelTimeLabel: '步行 3 分钟',
      atmosphere: '不同世界出身的轮回者披着兜帽低声议价，玻璃柜里浮着法宝与义体',
      description: '绕过主神高额抽成的轮回者地下交易长廊，能用点数淘到稀奇古怪的跨世界消耗品、情报残卷与位面密钥。',
      lootTags: ['高爆手雷', '破魔符', '位面密钥碎片'], activities: ['黑市淘货', '打探位面攻略', '以物易物'],
      connectedIds: ['inf-hub-plaza', 'inf-hub-arena'],
    }),
    mkLoc({
      id: 'inf-hub-arena', name: '全息战术训练场', zoneType: 'daily', region: '中枢演武区', realmId: 'realm-hub',
      dangerStars: 1, fogState: 'rumored', travelTimeLabel: '步行 4 分钟',
      atmosphere: '金属靶场随指令切换成废墟或丛林，空气中弥漫着硝烟与臭氧味',
      description: '可模拟任意已知强敌的全息试炼场，在这里与同伴磨合战术连携不会造成永久死亡。',
      rumorText: '长廊尽头那扇厚重防爆门后是高阶轮回者专用的全息模拟演武场。',
      lootTags: ['战术录像', '实弹演练券'], activities: ['模拟合击演练', '测试新装备'],
      connectedIds: ['inf-hub-plaza', 'inf-hub-dorm', 'inf-hub-market'],
    }),
    // Realm 2: 丧尸地铁城 (unlocked)
    mkLoc({
      id: 'inf-sub-platform', name: '废弃三号线月台', zoneType: 'hub', region: '地铁城表层', realmId: 'realm-subway',
      dangerStars: 2, fogState: 'unlocked', travelTimeLabel: '位面传送',
      atmosphere: '应急红灯一明一灭，倾覆的列车车厢外回荡着零星嘶吼与铁轨滴水声',
      description: '【★★ 位面入口】丧尸病毒爆发三年后的地下换乘月台，幸存者用铁丝网围出了临时防线，三条黑暗隧道分别通往诊所、变异巢穴与密室。',
      lootTags: ['急救绷带', '照明弹', '路线图'], activities: ['侦察隧道动静', '建立前哨'],
      connectedIds: ['inf-hub-plaza', 'inf-sub-clinic', 'inf-sub-nest'],
      actions: [
        { id: 'act-inf-back-hub', label: '激活回城印记返回中枢', kind: 'realm_jump', targetRealmId: 'realm-hub', desc: '激发腕表锚点撤回主神光球广场。', timeCost: '瞬时传送' },
      ],
    }),
    mkLoc({
      id: 'inf-sub-clinic', name: '地下避难诊所', zoneType: 'daily', region: '地铁城防线', realmId: 'realm-subway',
      dangerStars: 1, fogState: 'rumored', travelTimeLabel: '步行 10 分钟',
      atmosphere: '酒精味与发电机的突突声让人稍感心安，铁门后挤着神色警惕的幸存者',
      description: '由前军医改建的地下安全站，可用罐头与纯净水换取抗生素、血清样本与深处巢穴的结构图。',
      rumorText: '月台广播曾断断续续提到西侧维修通道里还有一座仍在运转的地下诊所。',
      lootTags: ['抑制血清', '军用罐头', '通风管蓝图'], activities: ['交易医疗物资', '询问变异体弱点'],
      connectedIds: ['inf-sub-platform', 'inf-sub-nest', 'inf-sub-vault'],
    }),
    mkLoc({
      id: 'inf-sub-nest', name: '变异巢穴换乘站', zoneType: 'dungeon', region: '地铁城深层', realmId: 'realm-subway',
      dangerStars: 3, fogState: 'rumored', travelTimeLabel: '潜行 18 分钟',
      atmosphere: '暗红菌丝爬满自动扶梯，三米高的暴君级母体在售票大厅深处沉重喘息',
      description: '【★★★ 副本禁区】彻底沦陷的枢纽换乘站，盘踞着成群舔食者与暴君首领，击败巢穴核心可夺得高额支线点数与下一位面密钥。',
      rumorText: '东侧主隧道不断传出沉重震动，幸存者称之为绝对不可靠近的「红菌巢穴」。',
      lootTags: ['暴君基因核', 'C级支线剧情', '浮空城坐标密钥'], activities: ['清剿变异巢穴', '夺取基因核心'],
      connectedIds: ['inf-sub-platform', 'inf-sub-clinic', 'inf-sub-vault'],
    }),
    mkLoc({
      id: 'inf-sub-vault', name: '末班车长密室', zoneType: 'secret', region: '地铁城暗轨', realmId: 'realm-subway',
      dangerStars: 3, fogState: 'hidden', travelTimeLabel: '潜行 20 分钟',
      atmosphere: '尘封调度台亮着幽绿屏幕，保险柜内藏着病毒爆发前夜的原始档案',
      description: '【★★★ 隐秘秘境】藏在废弃暗轨尽头的应急调度密室，里头封存着未受污染的初代疫苗与一支军火补给箱。',
      rumorText: '诊所老军医醉后提起，零号暗轨尽头藏着末班车长的防核密室。',
      lootTags: ['初代疫苗', '军用脉冲步枪', '机密黑匣子'], activities: ['破解保险柜', '提取隐藏真相'],
      connectedIds: ['inf-sub-clinic', 'inf-sub-nest'],
    }),
    // Realm 3: 蒸汽浮空城 (locked initially)
    mkLoc({
      id: 'inf-sky-dock', name: '齿轮港飞艇码头', zoneType: 'hub', region: '浮空城外环', realmId: 'realm-skycity',
      dangerStars: 3, fogState: 'hidden', travelTimeLabel: '位面跃迁',
      atmosphere: '滚烫白汽冲向云海，巨大的黄铜飞艇在铁锚锁链间起降鸣笛',
      description: '【★★★ 位面入口】悬于万米云海之上的维多利亚蒸汽巨城，以太飞艇与发条巡警穿梭不息。',
      rumorText: '传说二号位面是一座由巨型黄铜齿轮托举在云端之上的蒸汽浮空帝国。',
      lootTags: ['以太电池', '蒸汽滑翔翼'], activities: ['观察浮空城防务', '招募向导'],
      connectedIds: ['inf-hub-plaza', 'inf-sky-tavern', 'inf-sky-furnace'],
    }),
    mkLoc({
      id: 'inf-sky-tavern', name: '铜雀发条酒馆', zoneType: 'daily', region: '浮空城下城区', realmId: 'realm-skycity',
      dangerStars: 2, fogState: 'hidden', travelTimeLabel: '步行 10 分钟',
      atmosphere: '机械钢琴自动弹奏爵士乐，空贼与发明家举着麦酒低声密谋',
      description: '下城区最鱼龙混杂的情报酒馆，能买到伪造通行证与空中花园的密道钥匙。',
      lootTags: ['伪造贵族徽章', '黑市火药', '机械图纸'], activities: ['套取空贼情报', '采购蒸汽武装'],
      connectedIds: ['inf-sky-dock', 'inf-sky-furnace', 'inf-sky-garden'],
    }),
    mkLoc({
      id: 'inf-sky-furnace', name: '浮空核心大熔炉', zoneType: 'dungeon', region: '浮空城中枢', realmId: 'realm-skycity',
      dangerStars: 4, fogState: 'hidden', travelTimeLabel: '潜行 25 分钟',
      atmosphere: '蓝白以太弧光映照着百丈活塞，重装发条骑士守卫着核心控制室',
      description: '【★★★★ 高危副本】维系整座浮空城不坠落的超级炉心，一旦核心过载整座城市都将倾覆。',
      lootTags: ['以太炉心碎片', 'B级支线剧情', '深海诡船密钥'], activities: ['击破发条骑士团', '夺取炉心能源'],
      connectedIds: ['inf-sky-dock', 'inf-sky-tavern', 'inf-sky-garden'],
    }),
    mkLoc({
      id: 'inf-sky-garden', name: '空中花园密库', zoneType: 'secret', region: '浮空城穹顶', realmId: 'realm-skycity',
      dangerStars: 4, fogState: 'hidden', travelTimeLabel: '攀登 20 分钟',
      atmosphere: '玻璃温室里盛开着晶化奇花，首席大炼金术师的禁断手稿藏于喷泉底座',
      description: '【★★★★ 隐秘秘境】只有少数贵族知晓的云端秘库，藏着能够逆转生死的以太炼金秘药。',
      lootTags: ['以太贤者之石', '禁断炼金手稿'], activities: ['破解温室机关', '搜寻秘药'],
      connectedIds: ['inf-sky-tavern', 'inf-sky-furnace'],
    }),
    // Realm 4: 深海诡船 (locked initially)
    mkLoc({
      id: 'inf-sea-deck', name: '迷雾幽灵甲板', zoneType: 'hub', region: '诡船上层', realmId: 'realm-ghostship',
      dangerStars: 4, fogState: 'hidden', travelTimeLabel: '位面跃迁',
      atmosphere: '黑水无波，百年沉船的甲板上垂落着惨白雾幔，罗盘指针疯狂倒转',
      description: '【★★★★ 终极位面】漂浮在无尽黑海上的诅咒巨轮，船上每一名水手都已与深渊海雾融为一体。',
      lootTags: ['防雾提灯', '诅咒罗盘'], activities: ['勘察船体铭文', '寻找幸存日志'],
      connectedIds: ['inf-hub-plaza', 'inf-sea-cabin', 'inf-sea-altar'],
    }),
    mkLoc({
      id: 'inf-sea-cabin', name: '船长禁闭舱室', zoneType: 'dungeon', region: '诡船中层', realmId: 'realm-ghostship',
      dangerStars: 4, fogState: 'hidden', travelTimeLabel: '潜行 15 分钟',
      atmosphere: '挂钟永远停在午夜十二点，航海日志自行翻页渗出墨黑海水',
      description: '【★★★★ 副本禁区】幽灵船长自我封印的舱室，蕴含着破解整艘诡船时间循环的唯一线索。',
      lootTags: ['船长佩剑', '时间怀表'], activities: ['对决幽灵船长', '翻查航海日志'],
      connectedIds: ['inf-sea-deck', 'inf-sea-altar'],
    }),
    mkLoc({
      id: 'inf-sea-altar', name: '深渊祭坛船底舱', zoneType: 'dungeon', region: '诡船龙骨层', realmId: 'realm-ghostship',
      dangerStars: 5, fogState: 'hidden', travelTimeLabel: '深入 25 分钟',
      atmosphere: '龙骨浸泡在发光黑潮中，古神触须的倒影在船底裂缝间缓缓睁眼',
      description: '【★★★★★ 终焉副本】直面不可名状古神投影的最终试炼场，唯有一心同体的满编王牌小队才有一线生机！',
      lootTags: ['A级支线剧情', '古神遗蜕', '回归现实门票'], activities: ['斩断深渊契约', '决战终焉之影'],
      connectedIds: ['inf-sea-deck', 'inf-sea-cabin'],
    }),
  ];

  return {
    genreKey: 'infinite-station',
    worldTitle: '《终焉轮回站》主神中枢 × 多位面穿梭图谱',
    mapTopology: 'multi-realm',
    startLocationId: 'inf-hub-plaza',
    realms: [
      { id: 'realm-hub', name: '主神中枢空间', badge: '⚪ 安全枢纽', description: '轮回者休整、兑换、训练与跨位面跃迁的永恒中枢。', unlocked: true, dangerTier: 0, locationIds: ['inf-hub-room', 'inf-hub-dorm', 'inf-hub-plaza', 'inf-hub-market', 'inf-hub-arena'] },
      { id: 'realm-subway', name: '丧尸地铁城', badge: '☣️ 副本位面 I', description: '生化危机沦陷后的地下轨道迷城，危机与疫苗并存。', unlocked: true, dangerTier: 3, locationIds: ['inf-sub-platform', 'inf-sub-clinic', 'inf-sub-nest', 'inf-sub-vault'] },
      { id: 'realm-skycity', name: '蒸汽浮空城', badge: '⚙️ 副本位面 II', description: '高悬云端的黄铜齿轮帝国，以太炉心随时可能过载。', unlocked: false, dangerTier: 4, locationIds: ['inf-sky-dock', 'inf-sky-tavern', 'inf-sky-furnace', 'inf-sky-garden'] },
      { id: 'realm-ghostship', name: '深海诡船', badge: '🌊 终焉位面 III', description: '时间凝固在黑海迷雾中的幽灵巨轮，船底沉睡着深渊之眼。', unlocked: false, dangerTier: 5, locationIds: ['inf-sea-deck', 'inf-sea-cabin', 'inf-sea-altar'] },
    ],
    locations,
  };
}

function createSpaceOperaTemplate() {
  const locations = [
    mkLoc({ id: 'sp-captain-cabin', name: '舰长私人舱室', zoneType: 'home', region: '旗舰上层', realmId: 'realm-flagship', ownerActorId: 'pc', dangerStars: 0, fogState: 'unlocked', travelTimeLabel: '步行 2 分钟', atmosphere: '舷窗外群星静静流淌，桌案投映着银河星图与加密日志', description: '群星远航号舰长的私人休息舱，配备量子休眠床与全舰紧急联络终端。', lootTags: ['星图芯片', '营养合剂'], activities: ['休眠恢复', '审阅舰队日志'], connectedIds: ['sp-bridge', 'sp-crew-deck'] }),
    mkLoc({ id: 'sp-crew-deck', name: '船员起居与餐厅', zoneType: 'home', region: '旗舰中层', realmId: 'realm-flagship', dangerStars: 0, fogState: 'unlocked', travelTimeLabel: '步行 3 分钟', atmosphere: '合成咖啡香混着引擎低频震动，同伴们常在此打牌聊天', description: '远航号船员的生活区与公共观景餐厅，是维系舰队士气与同伴羁绊的温馨角落。', lootTags: ['星际咖啡', '维修工具'], activities: ['共进简餐', '谈心提升默契'], connectedIds: ['sp-captain-cabin', 'sp-bridge', 'sp-hangar'] }),
    mkLoc({ id: 'sp-bridge', name: '远航号舰桥指挥室', zoneType: 'hub', region: '旗舰核心', realmId: 'realm-flagship', dangerStars: 0, fogState: 'unlocked', travelTimeLabel: '起点', atmosphere: '全息星盘在穹顶缓缓旋转，跃迁引擎待命嗡鸣', description: '整艘星舰的大脑，可在此向星际联盟通讯、扫描周边星域或启动超空间跃迁前往不同星区。', lootTags: ['跃迁密钥', '星域扫描仪'], activities: ['启动星际跃迁', '制定航线'], connectedIds: ['sp-captain-cabin', 'sp-crew-deck', 'sp-hangar', 'sp-port-dock'], actions: [{ id: 'act-sp-jump-port', label: '跃迁至【自由贸易星港】', kind: 'realm_jump', targetRealmId: 'realm-port', desc: '驶向熙熙攘攘的边疆贸易星港补给淘货。', timeCost: '跃迁 10 分钟' }, { id: 'act-sp-jump-ruins', label: '跃迁至【碎星遗迹带】', kind: 'realm_jump', targetRealmId: 'realm-ruins', desc: '深入充满古代先驱者遗迹的小行星带（需解锁星域）。', timeCost: '跃迁 20 分钟' }] }),
    mkLoc({ id: 'sp-hangar', name: '机库与机甲维修港', zoneType: 'daily', region: '旗舰底层', realmId: 'realm-flagship', dangerStars: 0, fogState: 'unlocked', travelTimeLabel: '电梯 3 分钟', atmosphere: '焊花四溅，护卫艇与登舰外骨骼整装待发', description: '停放穿梭机与动力装甲的重型机库，可在出发探险前加装护盾模组。', lootTags: ['能量电池', '外骨骼护板'], activities: ['改装装备', '检修穿梭机'], connectedIds: ['sp-crew-deck', 'sp-bridge', 'sp-port-dock'] }),
    mkLoc({ id: 'sp-port-dock', name: '霓虹星港停泊坞', zoneType: 'hub', region: '自由星港', realmId: 'realm-port', dangerStars: 1, fogState: 'unlocked', travelTimeLabel: '穿梭机 10 分钟', atmosphere: '全息广告牌映亮钛合金栈桥，各星系商船川流不息', description: '边疆星区最繁忙的自由停泊港，三教九流在此汇聚，也是通往黑市与星盗据点的跳板。', lootTags: ['星港通行证', '情报磁碟'], activities: ['打探星海传闻', '对接商队'], connectedIds: ['sp-bridge', 'sp-hangar', 'sp-port-bar', 'sp-port-market', 'sp-port-station'] }),
    mkLoc({ id: 'sp-port-bar', name: '黑洞边缘酒馆', zoneType: 'daily', region: '自由星港', realmId: 'realm-port', dangerStars: 1, fogState: 'rumored', travelTimeLabel: '步行 6 分钟', atmosphere: '蓝紫霓虹在合成烈酒杯里摇曳，赏金猎人低声交换星图坐标', description: '盛产烈酒与危险委托的星港酒馆，请同伴喝一杯星云鸡尾酒往往能撬出不少秘辛。', lootTags: ['星云烈酒', '赏金悬赏单'], activities: ['饮酒交际', '打听遗迹坐标'], connectedIds: ['sp-port-dock', 'sp-port-market'] }),
    mkLoc({ id: 'sp-port-market', name: '走私者黑市舱', zoneType: 'daily', region: '自由星港下层', realmId: 'realm-port', dangerStars: 2, fogState: 'rumored', travelTimeLabel: '步行 8 分钟', atmosphere: '重力略显不稳，摊主们用加密频段叫卖违禁能源核', description: '游走在联盟律法之外的地下星港集市，能买到军用级护盾与失落星域的跃迁码。', lootTags: ['违禁护盾核', '先驱者星图码'], activities: ['淘换军品', '购买星域坐标'], connectedIds: ['sp-port-dock', 'sp-port-bar', 'sp-port-station'] }),
    mkLoc({ id: 'sp-port-station', name: '废弃轨道监听站', zoneType: 'dungeon', region: '星港外环轨道', realmId: 'realm-port', dangerStars: 2, fogState: 'rumored', travelTimeLabel: '穿梭机 15 分钟', atmosphere: '失重舱室内漂浮着碎裂玻璃，失控防卫炮塔发出红光警告', description: '【★★ 副本禁区】被星盗占领的旧联盟中继站，里面藏着通往碎星遗迹带的解密密钥。', lootTags: ['星盗金库', '遗迹解密密钥'], activities: ['突袭监听站', '夺取解密密钥'], connectedIds: ['sp-port-dock', 'sp-port-market'] }),
    mkLoc({ id: 'sp-ruin-ring', name: '漂浮圣殿外环', zoneType: 'hub', region: '碎星遗迹带', realmId: 'realm-ruins', dangerStars: 3, fogState: 'hidden', travelTimeLabel: '跃迁直达', atmosphere: '巨型黑曜石环绕白矮星缓慢旋转，重力场时强时弱', description: '【★★★ 星域入口】先驱者文明留下的轨道遗迹外圈，静静诉说着十万年前的星海战争。', lootTags: ['黑曜石铭文', '反重力碎片'], activities: ['扫描圣殿结构', '校准护盾'], connectedIds: ['sp-bridge', 'sp-ruin-gate', 'sp-ruin-archive'] }),
    mkLoc({ id: 'sp-ruin-gate', name: '古代跃迁巨门', zoneType: 'dungeon', region: '碎星遗迹带', realmId: 'realm-ruins', dangerStars: 4, fogState: 'hidden', travelTimeLabel: '穿梭机 18 分钟', atmosphere: '青色能量环间歇闪爆，守护机兵在真空中无声滑行', description: '【★★★★ 高危副本】仍在半激活状态的跨河系巨门，击败守门构装体可开启终极星域。', lootTags: ['跃迁核心', '先驱者光刃'], activities: ['迎战古代机兵', '激活跃迁门'], connectedIds: ['sp-ruin-ring', 'sp-ruin-archive'] }),
    mkLoc({ id: 'sp-ruin-archive', name: '先驱者记忆库', zoneType: 'secret', region: '碎星遗迹深处', realmId: 'realm-ruins', dangerStars: 4, fogState: 'hidden', travelTimeLabel: '潜行 20 分钟', atmosphere: '百万枚水晶柱投影出失落文明最后的星海诗篇', description: '【★★★★ 隐秘秘境】完好保存着银河真相与古科技蓝图的隐藏殿堂。', lootTags: ['古文明蓝图', '星灵结晶'], activities: ['下载记忆档案', '领悟古科技'], connectedIds: ['sp-ruin-ring', 'sp-ruin-gate'] }),
    mkLoc({ id: 'sp-hive-nebula', name: '虫族外围星云', zoneType: 'hub', region: '虚空母巢星域', realmId: 'realm-hive', dangerStars: 4, fogState: 'hidden', travelTimeLabel: '跃迁直达', atmosphere: '紫红色尘埃云里游弋着生物战舰的幽暗轮廓', description: '【★★★★ 终极星域】吞噬星系的虚空虫群前哨带，雷达时刻闪烁着密集红点。', lootTags: ['生物甲壳', '星云矿石'], activities: ['规避巡逻群', '寻找母巢缺口'], connectedIds: ['sp-bridge', 'sp-hive-core', 'sp-hive-ark'] }),
    mkLoc({ id: 'sp-hive-core', name: '虚空母巢核心腔', zoneType: 'dungeon', region: '虚空母巢星域', realmId: 'realm-hive', dangerStars: 5, fogState: 'hidden', travelTimeLabel: '突击 25 分钟', atmosphere: '有机脉管发出心跳般的轰鸣，虫群女皇的精神波动笼罩整个星区', description: '【★★★★★ 终焉副本】直捣虚空灾厄源头的决死突击战场！', lootTags: ['母皇神经核', '银河勋章'], activities: ['突击母巢核心', '斩首虫群主脑'], connectedIds: ['sp-hive-nebula', 'sp-hive-ark'] }),
    mkLoc({ id: 'sp-hive-ark', name: '失落方舟残骸', zoneType: 'secret', region: '星云深渊', realmId: 'realm-hive', dangerStars: 5, fogState: 'hidden', travelTimeLabel: '潜行 22 分钟', atmosphere: '人类第一代殖民方舟半嵌在陨石中，冷冻舱仍有微弱生命信号', description: '【★★★★★ 隐秘秘境】失踪千年的传说方舟，藏着足以改写银河命运的终极火种。', lootTags: ['方舟火种核', '初代舰长勋章'], activities: ['唤醒方舟AI', '回收文明火种'], connectedIds: ['sp-hive-nebula', 'sp-hive-core'] }),
  ];
  return {
    genreKey: 'space-opera',
    worldTitle: '《群星远航号》跨星域多维星图',
    mapTopology: 'multi-realm',
    startLocationId: 'sp-bridge',
    realms: [
      { id: 'realm-flagship', name: '群星远航号旗舰', badge: '🚀 移动母舰', description: '主角麾下的星际探索旗舰，集居所、机库与舰桥于一体。', unlocked: true, dangerTier: 0, locationIds: ['sp-captain-cabin', 'sp-crew-deck', 'sp-bridge', 'sp-hangar'] },
      { id: 'realm-port', name: '自由贸易星港', badge: '🛰️ 边疆星区', description: '商旅、黑市与星盗交错的自由空间站集群。', unlocked: true, dangerTier: 2, locationIds: ['sp-port-dock', 'sp-port-bar', 'sp-port-market', 'sp-port-station'] },
      { id: 'realm-ruins', name: '碎星遗迹带', badge: '✨ 先驱星域', description: '十万年前失落文明遗留的星环圣殿与跃迁巨门。', unlocked: false, dangerTier: 4, locationIds: ['sp-ruin-ring', 'sp-ruin-gate', 'sp-ruin-archive'] },
      { id: 'realm-hive', name: '虚空母巢星域', badge: '☄️ 终焉禁区', description: '星海深处最危险的虫群巢穴与失落方舟墓地。', unlocked: false, dangerTier: 5, locationIds: ['sp-hive-nebula', 'sp-hive-core', 'sp-hive-ark'] },
    ],
    locations,
  };
}

function createSpireLabyrinthTemplate() {
  const locations = [
    mkLoc({ id: 'sr-camp-tent', name: '远征者行军帐', zoneType: 'home', region: '塔底大营', realmId: 'realm-camp', ownerActorId: 'pc', dangerStars: 0, fogState: 'unlocked', travelTimeLabel: '步行 2 分钟', atmosphere: '油灯在帆布帐篷里投出温暖光晕，桌面摊开着构筑卡组与圣遗物清单', description: '爬塔远征者在无尽高塔脚下的私人营帐，可安心回血、整理圣遗物与卡组思路。', lootTags: ['回血药水', '卡组手札'], activities: ['营帐休整', '梳理圣遗物构筑'], connectedIds: ['sr-camp-fire', 'sr-camp-bazaar'] }),
    mkLoc({ id: 'sr-camp-fire', name: '同伴营火歇脚处', zoneType: 'home', region: '塔底大营', realmId: 'realm-camp', dangerStars: 0, fogState: 'unlocked', travelTimeLabel: '步行 2 分钟', atmosphere: '松木噼啪作响，烤肉香气与低声笑谈驱散了高塔垂落的寒意', description: '同伴们围坐烤火与擦拭兵器的暖心营火位，休整之余最适合拉近彼此情谊。', lootTags: ['热汤', '磨刀石'], activities: ['围炉夜话', '磨砺武器'], connectedIds: ['sr-camp-tent', 'sr-camp-bazaar', 'sr-camp-forge'] }),
    mkLoc({ id: 'sr-camp-bazaar', name: '尖塔前哨集市', zoneType: 'hub', region: '塔底大营', realmId: 'realm-camp', dangerStars: 0, fogState: 'unlocked', travelTimeLabel: '起点', atmosphere: '高塔巨门高耸入云，形形色色的冒险团与神秘商人在此交换遗物', description: '通往无尽高塔各层塔域的总枢纽，可随时集结小队登塔或向云游商人淘换构筑卡牌。', lootTags: ['遗物盲盒', '爬塔地图'], activities: ['集结爬塔小队', '交换圣遗物'], connectedIds: ['sr-camp-tent', 'sr-camp-fire', 'sr-camp-forge', 'sr-f1-stairs'], actions: [{ id: 'act-sr-go-f1', label: '登塔进入【底层·腐朽回廊】', kind: 'realm_jump', targetRealmId: 'realm-f1', desc: '推开沉重石门踏入高塔第一大层。', timeCost: '步行 5 分钟' }, { id: 'act-sr-go-f2', label: '传送至【中层·发条高城】', kind: 'realm_jump', targetRealmId: 'realm-f2', desc: '经由解锁的塔层传送阵直抵中层（需先解锁）。', timeCost: '瞬时' }] }),
    mkLoc({ id: 'sr-camp-forge', name: '圣遗物铁匠铺', zoneType: 'daily', region: '塔底大营', realmId: 'realm-camp', dangerStars: 0, fogState: 'unlocked', travelTimeLabel: '步行 4 分钟', atmosphere: '风箱鼓动赤红炉火，矮人铁匠正把符文敲进精钢盾牌', description: '提供武器强化、卡牌删改与遗物鉴定的老牌工坊。', lootTags: ['精炼护符', '卡牌精修券'], activities: ['锻造强化', '购置补给'], connectedIds: ['sr-camp-fire', 'sr-camp-bazaar'] }),
    mkLoc({ id: 'sr-f1-stairs', name: '腐朽石阶入口', zoneType: 'hub', region: '底层塔域', realmId: 'realm-f1', dangerStars: 1, fogState: 'unlocked', travelTimeLabel: '登塔 5 分钟', atmosphere: '湿滑石阶布满荧光苔藓，三条分岔长廊通向不同试炼房间', description: '【★ 塔域入口】高塔第一层的非线性分岔口，你可以先逛地精摊再直捣史莱姆王殿。', lootTags: ['荧光药草', '遗落金币'], activities: ['勘察分岔路线', '调整卡组'], connectedIds: ['sr-camp-bazaar', 'sr-f1-goblin', 'sr-f1-boss', 'sr-f1-chest'] }),
    mkLoc({ id: 'sr-f1-goblin', name: '地精游商毯铺', zoneType: 'daily', region: '底层塔域', realmId: 'realm-f1', dangerStars: 1, fogState: 'rumored', travelTimeLabel: '步行 8 分钟', atmosphere: '地毯上摆满五颜六色的药水与未知卷轴，商人笑得露出一口金牙', description: '高塔里唯一讲规矩的地精商贩，偶尔会低价甩卖强力遗物。', lootTags: ['随机圣遗物', '力量药水'], activities: ['购买遗物', '打听密室机关'], connectedIds: ['sr-f1-stairs', 'sr-f1-boss', 'sr-f1-chest'] }),
    mkLoc({ id: 'sr-f1-boss', name: '史莱姆王殿', zoneType: 'dungeon', region: '底层塔域', realmId: 'realm-f1', dangerStars: 2, fogState: 'rumored', travelTimeLabel: '深入 12 分钟', atmosphere: '酸雾弥漫的圆顶石厅中央，戴着皇冠的巨型史莱姆剧烈震颤', description: '【★★ 首层守关副本】击败分裂巨王即可夺取高阶遗物并解锁中层发条高城！', lootTags: ['王冠圣遗物', '中层塔域钥匙'], activities: ['挑战首层首领', '赢取Boss遗物'], connectedIds: ['sr-f1-stairs', 'sr-f1-goblin', 'sr-f1-chest'] }),
    mkLoc({ id: 'sr-f1-chest', name: '石壁宝匣密室', zoneType: 'secret', region: '底层暗道', realmId: 'realm-f1', dangerStars: 2, fogState: 'hidden', travelTimeLabel: '潜行 10 分钟', atmosphere: '机关壁画缓缓退开，三只镀金宝箱在烛火下静静等待', description: '【★★ 隐秘秘境】藏在回廊暗门后的宝箱间，但也需提防拟态怪偷袭。', lootTags: ['镀金圣遗物', '稀有技能书'], activities: ['开启古宝箱', '破解机关锁'], connectedIds: ['sr-f1-stairs', 'sr-f1-goblin', 'sr-f1-boss'] }),
    mkLoc({ id: 'sr-f2-ledge', name: '齿轮休息平台', zoneType: 'hub', region: '中层发条高城', realmId: 'realm-f2', dangerStars: 3, fogState: 'hidden', travelTimeLabel: '传送直达', atmosphere: '巨型钟表齿轮在脚下缓缓咬合，云雾从镂空廊桥间穿行', description: '【★★★ 中层枢纽】进入中层高城后的安全中转平台，连接收藏馆、锻造间与大圣堂。', lootTags: ['发条核心', '休息篝火'], activities: ['点燃营火喘息', '观察机关节拍'], connectedIds: ['sr-camp-bazaar', 'sr-f2-museum', 'sr-f2-forge', 'sr-f2-cathedral'] }),
    mkLoc({ id: 'sr-f2-museum', name: '机械收藏馆', zoneType: 'dungeon', region: '中层发条高城', realmId: 'realm-f2', dangerStars: 3, fogState: 'hidden', travelTimeLabel: '步行 15 分钟', atmosphere: '水晶展柜里陈列着奇异构装体，警报一旦触发整厅展品都会苏醒', description: '【★★★ 副本禁区】收藏着无数失落圣遗物的机关殿堂，步步惊心却满载而归。', lootTags: ['发条怀表遗物', '魔导秘晶'], activities: ['智取展柜遗物', '击溃守卫傀儡'], connectedIds: ['sr-f2-ledge', 'sr-f2-forge', 'sr-f2-cathedral'] }),
    mkLoc({ id: 'sr-f2-forge', name: '秘术锻造密间', zoneType: 'secret', region: '中层暗室', realmId: 'realm-f2', dangerStars: 3, fogState: 'hidden', travelTimeLabel: '潜行 12 分钟', atmosphere: '蓝色星火悬浮于砧台之上，可将寻常招式升华为觉醒神技', description: '【★★★ 隐秘秘境】前代攀塔大师遗留的秘术炉台，能极大跃升全队战力。', lootTags: ['觉醒符文', '双倍构筑卷轴'], activities: ['淬炼核心构筑', '搜寻大师遗笔'], connectedIds: ['sr-f2-ledge', 'sr-f2-museum'] }),
    mkLoc({ id: 'sr-f2-cathedral', name: '铜偶大圣堂', zoneType: 'dungeon', region: '中层塔顶', realmId: 'realm-f2', dangerStars: 4, fogState: 'hidden', travelTimeLabel: '深入 18 分钟', atmosphere: '彩绘玻璃投下万丈金光，三尊青铜圣偶齐齐举剑拦路', description: '【★★★★ 中层守关副本】突破青铜圣偶的联手合击，即可开启通往苍穹心脏的最终传送阵！', lootTags: ['圣偶核心', '顶层塔域钥匙'], activities: ['迎战青铜圣偶', '开启顶层通路'], connectedIds: ['sr-f2-ledge', 'sr-f2-museum'] }),
    mkLoc({ id: 'sr-f3-altar', name: '终焉休整祭坛', zoneType: 'hub', region: '顶层苍穹心脏', realmId: 'realm-f3', dangerStars: 4, fogState: 'hidden', travelTimeLabel: '传送直达', atmosphere: '脚下是无垠星海，最后一座永恒篝火在罡风中熊熊不灭', description: '【★★★★ 顶层枢纽】决战尖塔心脏前的最后整备点，也是见证全队羁绊的誓师台。', lootTags: ['终极圣药', '星辉护符'], activities: ['最后整备誓师', '互托后背'], connectedIds: ['sr-camp-bazaar', 'sr-f3-heart', 'sr-f3-mirror'] }),
    mkLoc({ id: 'sr-f3-heart', name: '尖塔之心密室', zoneType: 'dungeon', region: '顶层苍穹心脏', realmId: 'realm-f3', dangerStars: 5, fogState: 'hidden', travelTimeLabel: '直行 10 分钟', atmosphere: '巨大暗红心脏每次搏动都震碎虚空，万千锁链向穹顶延伸', description: '【★★★★★ 终焉副本】无尽高塔的终极核心，唯有凝聚全队羁绊与构筑极限方可击碎轮回！', lootTags: ['尖塔王冠', '真结局证明'], activities: ['决战尖塔之心', '终结高塔轮回'], connectedIds: ['sr-f3-altar', 'sr-f3-mirror'] }),
    mkLoc({ id: 'sr-f3-mirror', name: '觉醒者之镜厅', zoneType: 'secret', region: '顶层回廊', realmId: 'realm-f3', dangerStars: 5, fogState: 'hidden', travelTimeLabel: '潜行 12 分钟', atmosphere: '百面古镜映出你们在无数平行时间线中并肩奋战的身影', description: '【★★★★★ 隐秘秘境】揭示高塔真正起源的隐藏镜厅，可唤回一份跨越时空的终极祝福。', lootTags: ['平行时空祝福', '传奇圣遗物'], activities: ['凝视命运之镜', '解锁隐藏真相'], connectedIds: ['sr-f3-altar', 'sr-f3-heart'] }),
  ];
  return {
    genreKey: 'spire-labyrinth',
    worldTitle: '《无尽高塔》多塔层圣遗物构筑远征图谱',
    mapTopology: 'multi-realm',
    startLocationId: 'sr-camp-bazaar',
    realms: [
      { id: 'realm-camp', name: '塔底远征大营', badge: '🏕️ 补给大营', description: '高塔脚下的安全营地，提供休整、铁匠铺与集市补给。', unlocked: true, dangerTier: 0, locationIds: ['sr-camp-tent', 'sr-camp-fire', 'sr-camp-bazaar', 'sr-camp-forge'] },
      { id: 'realm-f1', name: '底层 · 腐朽回廊', badge: '⚔️ 第一塔层', description: '幽暗潮湿的石砌迷宫，史莱姆王殿坐镇尽头。', unlocked: true, dangerTier: 2, locationIds: ['sr-f1-stairs', 'sr-f1-goblin', 'sr-f1-boss', 'sr-f1-chest'] },
      { id: 'realm-f2', name: '中层 · 发条高城', badge: '⚙️ 第二塔层', description: '巨型齿轮构筑的空中机械城，青铜圣偶守卫着通天之路。', unlocked: false, dangerTier: 4, locationIds: ['sr-f2-ledge', 'sr-f2-museum', 'sr-f2-forge', 'sr-f2-cathedral'] },
      { id: 'realm-f3', name: '顶层 · 苍穹心脏', badge: '👑 终焉塔顶', description: '直入星海的塔顶禁区，尖塔之心正等待真正的破局者。', unlocked: false, dangerTier: 5, locationIds: ['sr-f3-altar', 'sr-f3-heart', 'sr-f3-mirror'] },
    ],
    locations,
  };
}

function createEerieRevivalTemplate() {
  return buildStandardFogTemplate(
    'eerie-revival', '《红月守夜司》雾城诡异复苏全境图谱', 'er-hq-hall',
    '雾城红月辖区', '🌙 诡异复苏 · 守夜辖区', '红月高悬的现代雾城，表层街市烟火未绝，暗巷与午夜禁区却不断滋生规则怪谈。',
    [
      ['er-pc-apt', '守夜人安全公寓', 'home', '安全区东侧', 0, 'unlocked', 'pc', '步行 5 分钟', '窗框贴着镇魂铜条，桌上温着一杯安神黑茶', '主角的隐蔽居所，布设了基础防污染法阵，可安心稳住理智与伤势。', '安全区内的私人公寓。', ['镇魂符', '安神茶'], ['安眠恢复理智', '整理怪谈笔记'], ['er-hq-hall', 'er-midnight-diner', 'er-ally-dorm']],
      ['er-ally-dorm', '守夜司备勤宿舍', 'home', '守夜司后院', 0, 'unlocked', null, '步行 4 分钟', '走廊亮着暖黄防雾灯，同伴们的武装风衣整齐挂在门口', '守夜司执勤干员轮休的宿舍楼，留守同伴多在此擦拭银弹或复盘档案。', '守夜司后院的干员休息区。', ['银质弹匣', '急救包'], ['探望备勤同伴', '借阅值班日志'], ['er-pc-apt', 'er-hq-hall', 'er-armory']],
      ['er-hq-hall', '红月守夜司大厅', 'hub', '城央警备区', 0, 'unlocked', null, '起点', '青铜预警钟静静悬于挑高穹顶，大屏不断跳动各区诡异污染指数', '雾城对抗诡异复苏的最高行动枢纽，在这里接取紧急警报、集结巡夜小队与调阅档案。', '红月守夜司总厅。', ['封禁档案', '守夜徽章'], ['查看污染警报', '集结巡夜小队'], ['er-pc-apt', 'er-ally-dorm', 'er-midnight-diner', 'er-armory', 'er-old-archive', 'er-subway-404']],
      ['er-midnight-diner', '深夜拉面档口', 'daily', '老城区街角', 0, 'unlocked', null, '步行 6 分钟', '蒸汽扑面，红灯笼在血月雾气中显得格外温暖', '全城唯一敢开到凌晨四点的暖心宵夜摊，请同伴吃碗热拉面能大幅安抚紧绷的神经。', '老城街角烟火气最盛的深夜面摊。', ['热腾豚骨面', '街头秘闻'], ['请同伴吃宵夜', '打听夜间异闻'], ['er-pc-apt', 'er-hq-hall', 'er-antique-lane', 'er-clock-square']],
      ['er-armory', '司部炼金军械库', 'daily', '守夜司地下一层', 0, 'unlocked', null, '步行 3 分钟', '货架整齐码着刻魔左轮、驱雾提灯与便携封鬼匣', '守夜司专属补给库，可用功勋点换取针对规则怪谈的特制武装。', '守夜司的秘密补给库。', ['刻魔子弹', '驱雾灯油', '封鬼匣'], ['购置驱诡装备', '鉴定诡物'], ['er-ally-dorm', 'er-hq-hall', 'er-old-archive']],
      ['er-old-archive', '民俗怪谈档案馆', 'daily', '老城东街', 1, 'rumored', null, '步行 8 分钟', '旧纸卷气息微凉，一排排编号档案记述着雾城近百年的失踪案', '封存着历代守夜人用鲜血换来的规则怪谈破解笔记。', '听说老城东街藏着一座连警署都要借调卷宗的民间档案馆。', ['规则破解笔记', '旧城地图'], ['检索怪谈规则', '核对失踪名单'], ['er-hq-hall', 'er-armory', 'er-abandoned-ward', 'er-red-theater']],
      ['er-antique-lane', '鬼市古玩暗巷', 'daily', '旧城南巷', 1, 'rumored', null, '步行 10 分钟', '灯笼半明半灭，戴着面具的摊主只收灵晶或秘闻', '午夜后才开张的灰色灵异集市，既有救命奇物，也暗藏诅咒赝品。', '老城南巷子时过后会出现一条地图上找不到的鬼市。', ['古铜镜', '替死草人', '禁区暗图'], ['鬼市淘货', '买一份禁区暗图'], ['er-midnight-diner', 'er-clock-square', 'er-mirror-well']],
      ['er-clock-square', '雾钟广场站', 'hub', '旧城十字路口', 1, 'rumored', null, '步行 9 分钟', '四面钟楼浸在淡红雾气里，末班电车空无一人却准点进站', '连接旧城南区与几大高危怪谈禁区的交通节点。', '午夜的雾钟广场总有一班目的地写着空白的幽灵电车。', ['旧电车票', '铜哨'], ['追踪幽灵电车', '侦察红雾流向'], ['er-midnight-diner', 'er-antique-lane', 'er-subway-404', 'er-red-theater']],
      ['er-subway-404', '404号午夜地铁站', 'dungeon', '地下轨道深层', 2, 'rumored', null, '乘车 12 分钟', '电子屏永远显示「下一站：不存在」，车厢倒影里多出一双双苍白眼睛', '【★★ 规则副本】遵守「绝不回应站台呼唤」与「不在红灯时回头」即可深入寻宝，违者将遭诡影缠身。', '据说四号线末班车会误入一座早已封闭的 404 号站台。', ['幽灵车票', '规则结晶'], ['潜入404站台', '破除站台循环'], ['er-hq-hall', 'er-clock-square', 'er-abandoned-ward']],
      ['er-abandoned-ward', '仁爱旧医院四楼', 'dungeon', '城西废区', 3, 'hidden', null, '驱车 18 分钟', '墙皮剥落，空无一人的走廊尽头不断响起推车轮子咯吱声', '【★★★ 高危副本】全城怨念最重的规则禁区之一，四楼手术室封存着红月初降那夜的原始病历。', '城西废弃医院的四楼走廊总在凌晨两点亮起手术绿灯。', ['初代病历', '镇痛圣水', '诅咒手术刀'], ['探索四楼病房', '收容怨灵源头'], ['er-old-archive', 'er-subway-404', 'er-blood-cathedral']],
      ['er-red-theater', '红幕老戏院', 'dungeon', '旧城戏园', 3, 'hidden', null, '步行 16 分钟', '空荡观众席传出雷鸣掌声，红丝绒幕布后提线木偶缓缓起舞', '【★★★ 诡谲副本】一旦落座就必须演完三折诡戏的魅惑剧场，藏着幕后戏班主的真正身份。', '荒废二十年的老戏院每逢月圆夜都会传出锣鼓唱腔。', ['戏班主面具', '赤丝线'], ['登台破戏', '揭穿幕后黑手'], ['er-old-archive', 'er-clock-square', 'er-blood-cathedral', 'er-mirror-well']],
      ['er-blood-cathedral', '猩红教堂地下室', 'dungeon', '城北高地', 4, 'hidden', null, '驱车 22 分钟', '彩窗被红月染透，地下祭坛正缓缓渗出吞噬理智的黑潮', '【★★★★ 灾厄副本】邪教徒企图迎降红月化身的秘密圣坛，危机四伏。', '城北荒废教堂地底传出低沉齐诵，红雾正是从那里源源涌出。', ['圣银十字', '红月契约残页'], ['清剿邪教祭坛', '截断红雾源头'], ['er-abandoned-ward', 'er-red-theater', 'er-moon-core']],
      ['er-moon-core', '红月倒影裂隙', 'dungeon', '雾城上空异界', 5, 'hidden', null, '仪式踏入', '天地颠倒，整座雾城在血色镜面中静静浮沉', '【★★★★★ 终焉副本】直面红月本体的最终禁区，稍有疏忽便会全军覆没。', '唯有集齐三处封禁核心，方能撬开直抵红月倒影的终极裂隙。', ['红月核心', '真结局密钥'], ['终结红月降临', '决战不可名状之影'], ['er-blood-cathedral', 'er-mirror-well']],
      ['er-mirror-well', '古镜枯井密室', 'secret', '老城地下暗河', 2, 'hidden', null, '潜行 15 分钟', '井底并无积水，唯有一面映照前尘往事的青铜水镜', '【★★ 隐秘秘境】初代守夜司长留下的秘密避难所，藏着足以克制红月污染的秘器。', '鬼市传闻老城暗河旁有一口能照出怪谈真名的古镜枯井。', ['照妖古镜', '初代手记'], ['照见怪谈真名', '获取秘传法器'], ['er-antique-lane', 'er-red-theater', 'er-moon-core']],
    ],
  );
}

function createDoomsdayTrainTemplate() {
  return buildStandardFogTemplate(
    'doomsday-train', '《凛冬零号列车》极寒废土铁路网图谱', 'dt-command-car',
    '极寒废土干线', '🚂 末世生存 · 永冻铁道', '永冬覆盖的苍白大陆上，唯有零号装甲列车沿着旧铁道轰鸣前行，一站一死生。',
    [
      ['dt-pc-bunk', '车长私人卧铺间', 'home', '列车前段', 0, 'unlocked', 'pc', '车厢 1 分钟', '暖气管嘶嘶吐着白汽，铁窗凝满冰花，桌灯下摊着燃料账本', '列车上最暖和的私人隔间，可在此休整养伤、盘点全车煤油与粮食配给。', '车长专属卧铺。', ['压缩饼干', '暖手煤炉'], ['休整回血', '复盘行车路线'], ['dt-command-car', 'dt-crew-bunk', 'dt-dining-car']],
      ['dt-crew-bunk', '护卫队休息车厢', 'home', '列车中前段', 0, 'unlocked', null, '车厢 2 分钟', '毛毯与防寒大衣叠得整齐，暖炉上咕嘟咕嘟煮着姜汤', '同伴们擦拭步枪与互相照料的温暖车厢。', '随车护卫队的起居车厢。', ['防寒大衣', '步枪润滑油'], ['围炉叙话', '分发御寒物资'], ['dt-pc-bunk', 'dt-command-car', 'dt-workshop-car']],
      ['dt-command-car', '零号机车驾驶室', 'hub', '列车车头', 0, 'unlocked', null, '起点', '蒸汽压力表齐声震颤，探照灯刺破漫天风雪照亮前方铁轨', '整列末世方舟的心脏，掌控加速冲障、停靠废站与无线电求救信号监听。', '零号列车的装甲驾驶室。', ['铁道调度图', '信号弹'], ['鸣笛启程停靠', '扫描废土电台'], ['dt-pc-bunk', 'dt-crew-bunk', 'dt-dining-car', 'dt-workshop-car', 'dt-frost-depot', 'dt-bridge-pass']],
      ['dt-dining-car', '餐车与热汤吧台', 'daily', '列车中段', 0, 'unlocked', null, '车厢 3 分钟', '炖土豆与黑麦面包的焦香弥漫全车，乘客们借热汤驱散末日寒意', '列车上最有人情味的公共空间，用珍贵罐头请同伴加餐能极大鼓舞士气。', '热气腾腾的末世餐车。', ['热炖肉罐头', '伏特加'], ['请同伴喝热汤', '倾听乘客传闻'], ['dt-pc-bunk', 'dt-command-car', 'dt-workshop-car', 'dt-trade-post']],
      ['dt-workshop-car', '装甲改装工坊车厢', 'daily', '列车中后段', 0, 'unlocked', null, '车厢 4 分钟', '车床轰鸣、焊光四溅，废铁与零件在这里重获新生', '可修复列车装甲、打造防寒武器或与随车工程师交易稀有弹药。', '改装装备的移动工坊。', ['穿甲弹', '雪地防滑链', '修复钢板'], ['强化武装', '采购废土补给'], ['dt-crew-bunk', 'dt-command-car', 'dt-dining-car', 'dt-frost-depot']],
      ['dt-frost-depot', '冰封七号补给站', 'hub', '冻原停靠点', 1, 'rumored', null, '下车 10 分钟', '半埋在积雪里的旧调度站，风雪中隐约可见幸存者升起的炊烟', '沿线仍可停靠补煤的旧铁路中转站，也是徒步探索附近废墟的出发营地。', '电台提到前方三十公里处的七号补给站似乎仍有煤炭库存。', ['高热煤炭', '防冻液'], ['搜集煤炭补给', '勘察雪原足迹'], ['dt-command-car', 'dt-workshop-car', 'dt-trade-post', 'dt-oil-refinery', 'dt-snow-tunnel']],
      ['dt-trade-post', '雪原易物帐篷镇', 'daily', '冻原南坡', 1, 'rumored', null, '雪橇 15 分钟', '用集装箱与兽皮搭起的临时聚落，篝火旁商队大声叫卖毛皮与药品', '废土流浪者自发形成的黑市聚落，能换到珍贵抗生素与禁区坐标。', '传闻冻原南坡背风处聚起了一座热闹的雪原易物营。', ['抗生素', '驯鹿毛皮', '秘库手绘坐标'], ['以物易物', '打探冰原秘闻'], ['dt-dining-car', 'dt-frost-depot', 'dt-raider-fort']],
      ['dt-bridge-pass', '断崖冰桥哨卡', 'daily', '峡谷铁道', 2, 'rumored', null, '行车 20 分钟', '百米深渊上架着结满冰凌的钢桁大桥，风声如狼嚎般尖厉', '通往北方核心区的必经天险，桥头掩体里潜伏着收过路费的武装民兵。', '前方峡谷铁桥据称已被不明武装设卡拦截。', ['军用望远镜', '过桥通行令'], ['与哨卡周旋', '侦察桥下冰径'], ['dt-command-car', 'dt-oil-refinery', 'dt-raider-fort']],
      ['dt-oil-refinery', '冻僵炼油厂废墟', 'dungeon', '工业冻区', 3, 'rumored', null, '雪橇 22 分钟', '巨大输油管冻结成诡异冰雕，雪地变异狼群在厂房阴影里闪烁绿眼', '【★★★ 副本禁区】藏着足够列车跑完整个冬天的航空重油，但已被饥饿的变异兽群占据。', '七号站工人说东边废弃炼油厂的地下储罐里还留着大批高标号燃油。', ['航空重油桶', '防爆护甲'], ['突击抢油', '清剿雪原变异狼'], ['dt-frost-depot', 'dt-bridge-pass', 'dt-bunker-zero']],
      ['dt-snow-tunnel', '雪崩旧隧道', 'dungeon', '冰山腹地', 2, 'rumored', null, '徒步 18 分钟', '手电光柱照出倒悬冰锥，被掩埋的前代救援列车露出一截残骸', '【★★ 副本禁区】半塌方的山体隧道，藏着失踪救援队的黑匣子与应急物资。', '旧地图标示冰山底下有一条被雪崩封堵的捷径隧道。', ['救援队黑匣子', '高能电池'], ['探索残骸车厢', '开辟隧道通道'], ['dt-frost-depot', 'dt-greenhouse-dome']],
      ['dt-raider-fort', '铁锈掠夺者雪堡', 'dungeon', '废土高地', 3, 'hidden', null, '雪橇 25 分钟', '用废旧装甲车堆叠的狂徒据点，探照灯在暴雪中来回扫射', '【★★★ 敌对副本】频频劫掠过往列车的暴徒大本营，端掉军火库可一劳永逸解除沿线威胁。', '商队咬牙切齿地提到，北坡高地上盘踞着一伙专劫列车的雪原掠夺者。', ['重机枪组件', '被劫补给箱'], ['夜袭雪堡', '解救被俘工匠'], ['dt-trade-post', 'dt-bridge-pass', 'dt-bunker-zero']],
      ['dt-bunker-zero', '零号末日地下堡垒', 'dungeon', '极北冰原', 4, 'hidden', null, '深入 30 分钟', '十米厚的防爆铅门半开，冰封大厅内自动化防卫机兵仍在忠实巡逻', '【★★★★ 高危副本】大冰期前建造的最高机密地下避难所，封存着气象逆转装置的核心模块。', '传闻极北冰层下藏着一座从未被攻破的零号国家地堡。', ['地热核心蓝图', '外骨骼装甲'], ['突破防卫机兵', '破解中央主机'], ['dt-oil-refinery', 'dt-raider-fort', 'dt-glacial-core']],
      ['dt-glacial-core', '极寒气象塔核心', 'dungeon', '世界尽头冰峰', 5, 'hidden', null, '冲锋 35 分钟', '千丈冰塔刺破极光苍穹，失控的永冬风暴正从塔顶反应堆呼啸而出', '【★★★★★ 终焉副本】造成永冬降临的真正祸源，全员齐心冲上塔顶才能为世界带回春天！', '零号地堡的数据指向极北尽头那座仍在喷吐寒潮的失控气象巨塔。', ['春日火种核', '终局控制器'], ['关闭永冬风暴', '决战失控守卫'], ['dt-bunker-zero', 'dt-greenhouse-dome']],
      ['dt-greenhouse-dome', '地热玻璃温室秘境', 'secret', '雪山裂谷', 2, 'hidden', null, '潜行 20 分钟', '零下五十度的雪谷深处竟有一座靠地热供暖的翠绿穹顶，满眼青蔬与柑橘花香', '【★★ 隐秘秘境】被世人遗忘的末世桃源，能采集到珍贵鲜果种子与无价医疗草药。', '有老猎手发誓自己在冰山裂谷里见过一片冒着绿光的温暖玻璃穹顶。', ['新鲜柑橘', '生命种子库', '地热晶石'], ['采集鲜果补给', '结识隐居植物学家'], ['dt-snow-tunnel', 'dt-glacial-core']],
    ],
  );
}

function createXianxiaFarmingTemplate() {
  return buildStandardFogTemplate(
    'xianxia-farming', '《青云灵谷》修仙种田百里山河图谱', 'xf-cottage',
    '青云灵谷百里疆域', '🌾 修仙种田 · 洞天灵脉', '晨雾里灵稻飘香，青溪边剑意暗涌；既可安居结庐种田养灵兽，亦可仗剑探秘古宗遗迹。',
    [
      ['xf-cottage', '一亩长生小院', 'home', '灵谷核心', 0, 'unlocked', 'pc', '起点', '青瓦竹篱绕着一口甘甜灵泉，院前灵田正抽出一片莹绿新穗', '主角安身立命的洞天小院，推门可浇灌灵稻、炼制丹药，关门可吐纳打坐回满灵力。', '灵气充沛的田园修仙小院。', ['初阶灵谷', '甘露灵泉'], ['打坐吐纳休整', '照料长生灵田'], ['xf-ally-hut', 'xf-valley-square', 'xf-spirit-pond', 'xf-market-town']],
      ['xf-ally-hut', '竹林客舍小筑', 'home', '灵谷东坡', 0, 'unlocked', null, '步行 4 分钟', '风吹翠竹沙沙作响，檐下挂着几串晒干的灵芝与剑穗', '专供同道挚友与道侣落脚的清雅竹舍，常有茶香飘散林间。', '东坡翠竹环抱的幽静客舍。', ['青竹灵茶', '避瘴香囊'], ['品茗论道', '增进道侣情谊'], ['xf-cottage', 'xf-valley-square', 'xf-herb-hill']],
      ['xf-valley-square', '青云灵谷牌坊广场', 'hub', '灵谷入口', 0, 'unlocked', null, '步行 5 分钟', '石坊刻着「耕道长生」四字，灵鹤偶从云海掠过，山道通向四方坊市与秘境', '灵谷通往外界坊市、药山与各大仙家秘境的总岔口。', '青云灵谷山门广场。', ['传音纸鹤', '灵谷地图'], ['集结寻宝同道', '迎候来访客商'], ['xf-cottage', 'xf-ally-hut', 'xf-spirit-pond', 'xf-market-town', 'xf-herb-hill', 'xf-sword-cliff']],
      ['xf-spirit-pond', '碧波灵泉药圃', 'daily', '灵谷西畔', 0, 'unlocked', null, '步行 4 分钟', '水汽氤氲如仙雾，锦鲤吐泡间岸边灵草舒展嫩叶', '灌溉灵田与培育珍稀仙草的天然泉池，在此垂钓小聚最能舒缓道心。', '灵谷西边的天然聚灵泉池。', ['百年青莲', '灵泉锦鲤'], ['泉边垂钓小聚', '采摘灵草'], ['xf-cottage', 'xf-valley-square', 'xf-mist-swamp']],
      ['xf-market-town', '清风坊市集镇', 'daily', '山下青石镇', 0, 'unlocked', null, '御风 10 分钟', '酒旗招展，丹药铺、灵种阁与散修地摊沿着青石长街一字排开', '方圆百里最热闹的修仙集镇，可出售灵谷灵药换取灵石，或淘买珍稀阵盘与秘境残图。', '山脚下散修云集的清风坊市。', ['上品灵种', '筑基丹材', '秘境残图'], ['赶集淘货买卖', '酒楼请客叙旧'], ['xf-cottage', 'xf-valley-square', 'xf-tea-pavilion', 'xf-bandit-gorge']],
      ['xf-tea-pavilion', '听风茶楼', 'daily', '清风坊二街', 1, 'rumored', null, '步行 12 分钟', '二楼雅间凭栏望山，说书先生正拍案讲着古剑宗秘库传说', '散修与宗门弟子最爱打探消息的茶馆，一壶灵茶便能换来十方风声。', '听说清风坊二街有座消息最灵通的听风茶楼。', ['坊市密报', '上等灵茶'], ['听书打听奇遇', '请同伴品茶'], ['xf-market-town', 'xf-sword-cliff', 'xf-bandit-gorge']],
      ['xf-herb-hill', '百草雾岭', 'daily', '灵谷北山', 1, 'rumored', null, '步行 14 分钟', '云雾漫过梯田般的古药山，偶有通灵雪兔衔着朱果窜过林间', '盛产炼丹灵草的山岭，外围平和，深处却潜伏着护草妖兽。', '北山百草岭每年春深都会冒出珍贵灵芝与百年灵参。', ['赤炎朱果', '百年灵芝', '回春草'], ['采药炼丹', '寻觅灵兽幼崽'], ['xf-ally-hut', 'xf-valley-square', 'xf-mist-swamp', 'xf-beast-den']],
      ['xf-sword-cliff', '试剑断崖', 'hub', '青云东峰', 1, 'rumored', null, '御风 15 分钟', '百丈绝壁剑痕纵横，罡风呼啸却令人灵台一片清明', '感悟剑道与眺望远方秘境气象的险峰高台。', '东峰断崖据说是百年前剑仙练剑留痕之地。', ['剑意石髓', '罡风羽'], ['崖畔悟剑', '遥望秘境异象'], ['xf-valley-square', 'xf-tea-pavilion', 'xf-ancient-sect']],
      ['xf-mist-swamp', '幽泽迷雾沼', 'dungeon', '灵谷西北', 2, 'rumored', null, '御风 18 分钟', '紫雾低垂，千年枯木间闪烁着鬼火般的碧绿毒瘴与灵藕微光', '【★★ 副本禁区】盛产淬体七窍灵藕，但沼底盘踞着嗜血妖鳄与毒瘴阵。', '老药农告诫切莫独闯西北迷雾沼，但里面偏偏长着极品灵藕。', ['七窍灵藕', '妖鳄内丹'], ['联手采藕', '驱散瘴气妖兽'], ['xf-spirit-pond', 'xf-herb-hill', 'xf-beast-den']],
      ['xf-bandit-gorge', '黑风劫修峡', 'dungeon', '坊市外十里', 2, 'rumored', null, '御风 16 分钟', '两侧赤岩夹道，山寨木栅后藏着专劫散修灵石的恶霸团伙', '【★★ 副本禁区】替清风坊除害、抄没劫修赃物灵石的绝佳去处。', '近期清风坊外十里的黑风峡冒出一帮猖狂劫修。', ['劫修灵石箱', '隐匿斗篷'], ['剿灭劫修山寨', '解救被劫商旅'], ['xf-market-town', 'xf-tea-pavilion', 'xf-ancient-sect']],
      ['xf-beast-den', '玄霜妖狼窟', 'dungeon', '北山深谷', 3, 'hidden', null, '御风 24 分钟', '洞口寒气逼人，冰晶洞壁映出成群银毛妖狼的冰冷瞳光', '【★★★ 高危副本】盘踞着金丹期霜狼王的妖窟，深处竟守着一株千年冰心莲。', '百草岭猎户在雪线之上发现了一座散发刺骨妖气的巨大冰洞。', ['千年冰心莲', '霜狼王妖核'], ['讨伐霜狼王', '夺取冰心莲'], ['xf-herb-hill', 'xf-mist-swamp', 'xf-immortal-tomb']],
      ['xf-ancient-sect', '太虚古宗遗迹', 'dungeon', '东峰深渊', 4, 'hidden', null, '御剑 28 分钟', '残破白玉宫阙悬于云海石柱，护山大阵虽残却仍能斩落擅闯者', '【★★★★ 高危副本】覆灭千年的仙门遗藏，藏经阁与炼丹殿皆有稀世奇珍。', '试剑断崖的剑痕指向云海深处一座时隐时现的古宗白玉宫阙。', ['太虚剑诀残篇', '极品聚灵阵盘'], ['破译护山大阵', '探宝古宗藏经阁'], ['xf-sword-cliff', 'xf-bandit-gorge', 'xf-immortal-tomb', 'xf-peach-cave']],
      ['xf-immortal-tomb', '九幽镇魔古冢', 'dungeon', '禁地极深处', 5, 'hidden', null, '御剑 35 分钟', '九道锁魔金链绷得笔直，封印裂隙间翻涌着撼动整片山河的魔威', '【★★★★★ 终焉副本】维系青云百里安宁的最后防线，唯有合道同心之队方可重铸封印。', '古宗典籍记载，百里灵脉之底镇压着一座绝不可破封的太古魔冢。', ['镇魔仙印', '造化神丹'], ['重铸九幽封印', '决战苏醒古魔'], ['xf-beast-den', 'xf-ancient-sect']],
      ['xf-peach-cave', '云隐桃花灵洞', 'secret', '东峰水帘后', 1, 'hidden', null, '潜行 15 分钟', '穿过飞瀑水帘竟别有洞天，十里灼灼桃花绕着一池温润灵髓', '【★ 隐秘秘境】前代隐仙留下的绝美洞天福地，不仅有极品仙种，更是与知己定情的世外桃源。', '传闻东峰瀑布后藏着一处只有有缘人才能踏入的桃花洞天。', ['蟠桃灵种', '洗髓灵露'], ['采集仙桃灵种', '共赏桃花秘境'], ['xf-ancient-sect', 'xf-valley-square']],
    ],
  );
}

function createCozyRetirementTemplate() {
  return buildStandardFogTemplate(
    'cozy-retirement', '《海风慢邮局》退休勇者的海岛余生图谱', 'cr-post-office',
    '蔚蓝海风群岛', '🌊 田园养老 · 海岛慢活', '打倒魔王后的退休勇者与伙伴们定居海岛，寄信、钓鱼、烤面包，顺便处理一点点可爱的小奇遇。',
    [
      ['cr-post-office', '海风慢邮局二楼卧室', 'home', '海湾东角', 0, 'unlocked', 'pc', '起点', '白色木百叶窗迎着咸甜海风，墙上挂着早已生锈却擦得锃亮的勇者旧盾', '一楼是寄送海岛书信的木屋邮局，二楼是面朝大海的温馨卧室，随时可以午睡回血。', '退休勇者的海边慢邮局。', ['贝壳邮票', '柠檬冰茶'], ['海风午睡休整', '整理海岛来信'], ['cr-ally-villa', 'cr-harbor-plaza', 'cr-bakery', 'cr-sunny-beach']],
      ['cr-ally-villa', '向日葵海景小屋', 'home', '花田小坡', 0, 'unlocked', null, '步行 4 分钟', '红瓦白墙被盛开的向日葵簇拥，风铃在阳光下清脆作响', '老战友与挚友们落脚的温馨海景小楼，花园里常飘出烤饼干的甜香。', '花田坡上那栋面朝灯塔的红瓦小屋。', ['手工曲奇', '花茶礼盒'], ['串门喝下午茶', '一起修剪花圃'], ['cr-post-office', 'cr-harbor-plaza', 'cr-orchard']],
      ['cr-harbor-plaza', '白鸥渔港广场', 'hub', '海岛中心', 0, 'unlocked', null, '步行 5 分钟', '海鸥绕着彩色渔船盘旋，石板广场的布告栏贴满居民们可爱的求助小纸条', '整座海岛最悠闲热闹的集散中心，通往市场、海滩、果园与远海小岛。', '白鸥成群的蓝白渔港广场。', ['海岛手绘地图', '新鲜海盐'], ['查看居民委托', '约同伴海岛散步'], ['cr-post-office', 'cr-ally-villa', 'cr-bakery', 'cr-sunny-beach', 'cr-fish-market', 'cr-lighthouse']],
      ['cr-bakery', '海盐黄油面包坊', 'daily', '渔港小街', 0, 'unlocked', null, '步行 5 分钟', '刚出炉的牛角包散发浓郁奶香，橘猫懒洋洋趴在橱窗边晒太阳', '岛上最受欢迎的治愈系小店，买两份热面包请同伴共享，烦恼瞬间一扫而空。', '飘满黄油香气的海岛面包坊。', ['海盐牛角包', '蜂蜜果酱'], ['请同伴吃早茶', '撸店里的胖橘猫'], ['cr-post-office', 'cr-harbor-plaza', 'cr-fish-market']],
      ['cr-sunny-beach', '碎星细沙海湾', 'daily', '岛南海岸', 0, 'unlocked', null, '步行 6 分钟', '浪花轻拍浅金沙滩，夕阳把整片海水染成温柔的橘子汽水色', '适合赶海拾贝、搭遮阳伞发呆或和同伴来一场沙滩野餐的绝美海湾。', '夕阳最美的南岸细沙滩。', ['荧光海螺', '漂流瓶信件'], ['赶海拾漂流瓶', '沙滩野餐聊天'], ['cr-post-office', 'cr-harbor-plaza', 'cr-coral-reef', 'cr-sea-cave']],
      ['cr-fish-market', '晨光渔市集', 'daily', '西侧码头', 0, 'rumored', null, '步行 8 分钟', '老渔夫爽朗地吆喝着今日渔获，竹筐里活蹦乱跳着银鱼与红蟹', '能买到新鲜海味食材、精致钓具以及外海商船带来的远方奇货。', '听说西码头清晨开市的渔市能淘到远方大陆捎来的稀奇纪念品。', ['银鳞海鱼', '精致钓竿', '远方香料'], ['淘买海岛特产', '听老船长讲旧事'], ['cr-harbor-plaza', 'cr-bakery', 'cr-smuggler-cove']],
      ['cr-orchard', '柑橘山坡果园', 'daily', '岛北缓坡', 0, 'rumored', null, '步行 10 分钟', '满山青黄柑橘沉甸甸压弯枝头，风里全是清冽果香', '岛上老人经营的阳光果园，帮忙采摘柑橘常能换来秘制果酒与山间秘闻。', '北坡那片种满甜橘的阳光山坡。', ['阳光甜橘', '柑橘果酒'], ['采摘鲜果', '树荫野餐'], ['cr-ally-villa', 'cr-lighthouse', 'cr-wind-ruins']],
      ['cr-lighthouse', '白岩旧灯塔', 'hub', '海岛东岬', 1, 'rumored', null, '步行 12 分钟', '螺旋铁梯通向玻璃塔顶，站在这里能将整片群岛与远海迷雾尽收眼底', '眺望海面天气、发现漂流神秘孤岛与观星许愿的绝佳高地。', '东岬悬崖上耸立着一座视野极佳的百年白岩灯塔。', ['黄铜望远镜', '守塔人日记'], ['登塔远眺海雾', '共看海岛星空'], ['cr-harbor-plaza', 'cr-orchard', 'cr-coral-reef', 'cr-ghost-islet']],
      ['cr-coral-reef', '彩瑚浅海礁群', 'dungeon', '南岸外海', 1, 'rumored', null, '划船 15 分钟', '清澈海水下彩珊瑚摇曳生姿，调皮的巨螯寄居蟹霸占了一艘旧货船', '【★ 轻度奇遇副本】悠闲又有趣的浅海探险区，驱赶调皮海兽就能打捞沉船旧邮袋。', '渔夫说南岸珊瑚礁底卡着一只贴满旧邮戳的防水铜箱。', ['海底邮袋', '珍珠贝'], ['划船潜水寻宝', '安抚巨螯蟹'], ['cr-sunny-beach', 'cr-lighthouse', 'cr-sea-cave']],
      ['cr-sea-cave', '回声潮汐海洞', 'dungeon', '南崖水下', 2, 'hidden', null, '划船 18 分钟', '退潮时才显露的蓝光溶洞，海水倒映着洞顶天然形成的星辉钟乳', '【★★ 探索副本】藏着百年前老海盗遗留的笑话宝箱与几只爱恶作剧的水元素史莱姆。', '听说南崖下面有一座只有落潮时才能划船进去的蓝光海洞。', ['蓝光水晶', '老海盗宝图'], ['探索蓝光海洞', '智取潮汐宝箱'], ['cr-sunny-beach', 'cr-coral-reef', 'cr-star-lagoon']],
      ['cr-smuggler-cove', '旧风车崖湾', 'dungeon', '西海悬崖', 2, 'rumored', null, '步行 16 分钟', '大风车咿呀转动，几只偷吃面包的哥布林流浪剧团正把崖洞当成排练场', '【★★ 喜剧副本】与其说是危险禁区，不如说是找回被偷走的节日烟花与老勇者披风的欢乐舞台。', '渔市大婶说西崖旧风车附近最近总冒出偷饼干的古怪绿影。', ['节日烟花匣', '勇者纪念徽章'], ['寻回被叼走的烟花', '看流浪剧团整活'], ['cr-fish-market', 'cr-wind-ruins']],
      ['cr-wind-ruins', '古风神殿遗迹', 'dungeon', '岛北高崖', 3, 'hidden', null, '步行 20 分钟', '爬满常春藤的白色石柱间，沉睡着一尊只爱考谜语的古老石像守卫', '【★★★ 遗迹副本】解开风神殿的三道温柔试炼，可为整座海岛唤来一整年的风调雨顺。', '果园爷爷说北崖深处藏着能听见旧时代勇者回声的风神石殿。', ['风神羽饰', '古老祝福石'], ['解答石像谜题', '修复风铃石柱'], ['cr-orchard', 'cr-smuggler-cove', 'cr-ghost-islet']],
      ['cr-ghost-islet', '迷雾回忆孤岛', 'dungeon', '远海雾带', 4, 'hidden', null, '航行 28 分钟', '薄雾散开后浮现出一座开满白玫瑰的静谧孤岛，曾经的宿敌残影正静静等待一场体面的告别', '【★★★★ 终章奇遇副本】放下旧日刀剑、寄出最后那封迟到十年的信件的动人终章舞台。', '灯塔日记最后一页写着：每年初夏，远海薄雾中会浮出一座漂移的玫瑰孤岛。', ['迟到的信件', '白玫瑰胸针'], ['与往昔宿影和解', '寄出最后的慢递信'], ['cr-lighthouse', 'cr-wind-ruins', 'cr-star-lagoon']],
      ['cr-star-lagoon', '星砂秘密泻湖', 'secret', '海洞尽头', 1, 'hidden', null, '划船 20 分钟', '入夜后整片湖水闪烁银河般的荧光蓝星砂，静谧得仿佛世界只剩彼此心跳', '【★ 隐秘秘境】整座海岛最浪漫治愈的秘密角落，来此共度星夜能缔结难忘羁绊。', '海洞最深处据说连着一片会在夜里发光的秘密泻湖。', ['荧光星砂瓶', '海风祈愿贝'], ['泛舟星砂湖', '许下余生心愿'], ['cr-sea-cave', 'cr-ghost-islet']],
    ],
  );
}

function createUrbanRomanceTemplate() {
  return buildStandardFogTemplate(
    'urban-romance', '《星光合租屋》都会恋爱物语全城图谱', 'ur-living-room',
    '星海市核心都会圈', '💖 都市恋爱 · 霓虹物语', '从温暖热闹的星光合租屋出发，漫步樱花河堤、艺术街区与摩天轮夜景，在心动与事业间书写独家物语。',
    [
      ['ur-pc-room', '主角阳光次卧', 'home', '星光合租屋', 0, 'unlocked', 'pc', '屋内 1 分钟', '飘窗晒满午后暖阳，书架摆着黑胶唱片与尚未寄出的明信片', '属于主角的精致小窝，忙碌一天后可以在这里彻底放松、整理穿搭与日程。', '星光合租屋里的阳光卧室。', ['穿搭礼盒', '手账本'], ['休息充电', '准备约会惊喜'], ['ur-living-room', 'ur-rooftop', 'ur-convenience']],
      ['ur-ally-room', '合租屋阁楼套间', 'home', '星光合租屋', 0, 'unlocked', null, '屋内 1 分钟', '串灯绕着原木书柜，空气里飘着淡淡柑橘香薰与轻柔吉他声', '同住合租屋的室友们的私密楼层，敲门借东西或递一杯热可可总能撞见心动瞬间。', '星光合租屋二楼的阁楼走廊。', ['手冲挂耳', '香薰蜡烛'], ['敲门送热饮', '深夜阳台聊心事'], ['ur-living-room', 'ur-rooftop']],
      ['ur-living-room', '星光合租屋大客厅', 'hub', '梧桐里社区', 0, 'unlocked', null, '起点', '超大投影幕布旁摆着暖白沙发，开放式厨房永远留着一盏回家的暖灯', '四重奏日常交汇的核心据点，买菜做饭、看老电影还是约谁出门逛街都在这里定夺。', '充满欢笑与烟火气的合租屋客厅。', ['合租值日表', '精选电影碟'], ['客厅电影之夜', '商量周末出行'], ['ur-pc-room', 'ur-ally-room', 'ur-rooftop', 'ur-convenience', 'ur-cafe-alley', 'ur-cbd-plaza']],
      ['ur-rooftop', '天台星空露台', 'daily', '星光合租屋顶层', 0, 'unlocked', null, '上楼 2 分钟', '晚风拂过爬藤蔷薇，抬头是微亮城际星光，低头是万家灯火', '最适合两人独处吹风、坦露真心话的私密天台。', '合租屋顶层的花园小露台。', ['仙女棒烟花', '冰镇起泡酒'], ['天台看夜景', '吐露心动秘密'], ['ur-pc-room', 'ur-ally-room', 'ur-living-room']],
      ['ur-convenience', '街角24小时便利店', 'daily', '梧桐里街口', 0, 'unlocked', null, '步行 4 分钟', '自动门响起清脆叮咚声，关东煮热气与草莓牛奶香气扑面而来', '下班夜归或突发想吃宵夜时的治愈据点，常能巧遇同样睡不着的室友。', '街口永不熄灯的便利店。', ['热关东煮', '限定草莓奶'], ['买夜宵偶遇', '挑一份小礼物'], ['ur-pc-room', 'ur-living-room', 'ur-cafe-alley', 'ur-sakura-river']],
      ['ur-cafe-alley', '猫爪手作咖啡巷', 'daily', '老洋房街区', 0, 'rumored', null, '步行 10 分钟', '手冲咖啡香混着唱片机沙沙声，窗边小猫眯眼打盹', '文艺氛围拉满的约会胜地，不仅能买到手工饰品，也很适合深度谈心升温感情。', '梧桐里往南走两站，藏着一条极适合约会的手作咖啡巷。', ['手冲豆礼盒', '银质星月手链'], ['双人下午茶', '挑选定情手作'], ['ur-living-room', 'ur-convenience', 'ur-art-museum', 'ur-night-market']],
      ['ur-cbd-plaza', '星海CBD中心广场', 'hub', '中央商务区', 1, 'rumored', null, '地铁 15 分钟', '玻璃幕墙倒映流云，露天喷泉旁人潮川流不息', '通往职场挑战、精品百货与海滨摩天轮的都会枢纽。', '繁华闪耀的星海市中央商务区。', ['高档礼券', '职场名片'], ['逛精品买手店', '应对职场机遇'], ['ur-living-room', 'ur-art-museum', 'ur-studio-pitch', 'ur-ferris-wheel']],
      ['ur-sakura-river', '星川樱花河堤', 'daily', '城西滨河带', 0, 'rumored', null, '单车 12 分钟', '晚霞在河面洒满碎金，微风卷起漫天花瓣落在肩头', '最经典的浪漫漫步路线，并肩散步时连沉默都带着甜意。', '听说城西河堤傍晚时分漫天晚霞美得像电影画面。', ['落樱书签', '拍立得相纸'], ['河堤双人漫步', '拍下纪念合影'], ['ur-convenience', 'ur-night-market', 'ur-observatory']],
      ['ur-art-museum', '光影当代美术馆', 'daily', '艺术园区', 1, 'rumored', null, '地铁 16 分钟', '极简纯白展厅流转着沉浸式星空投影，脚步声轻缓柔和', '高质感约会与灵感碰撞的好去处，偶遇行业贵人或情敌暗涌的修罗场圣地。', '艺术园区正在举办一票难求的「光影星海」特展。', ['特展纪念册', '贵宾邀请函'], ['结伴看光影展', '切磋审美默契'], ['ur-cafe-alley', 'ur-cbd-plaza', 'ur-charity-gala']],
      ['ur-night-market', '港口霓虹夜市', 'daily', '旧港区', 1, 'rumored', null, '地铁 18 分钟', '章鱼烧铁板滋滋作响，套圈摊与街头乐队把夜色点燃', '烟火气最浓的欢乐街区，替心仪之人赢下一只毛绒公仔胜过千言万语。', '旧港区每晚七点开张的霓虹海风夜市。', ['超大星月玩偶', '章鱼烧小吃'], ['玩套圈赢玩偶', '听街头乐队合唱'], ['ur-cafe-alley', 'ur-sakura-river', 'ur-ferris-wheel']],
      ['ur-studio-pitch', '旗舰提案竞标会场', 'dungeon', 'CBD顶层大厦', 3, 'hidden', null, '地铁 20 分钟', '评审席目光犀利，倒计时红字跳动，昔日竞争对手正虎视眈眈', '【★★★ 事业/修罗场副本】决定主角与同伴事业跃升的关键硬仗，需要默契配合顶住压力一战成名！', '下周的旗舰竞标大会云集全城精英，既是绝佳机遇也是险象环生的职场战场。', ['大额项目奖金', '行业金奖'], ['联手登台提案', '见招拆招反击对手'], ['ur-cbd-plaza', 'ur-charity-gala']],
      ['ur-charity-gala', '顶层星光慈善晚宴', 'dungeon', '云端酒店宴会厅', 3, 'hidden', null, '专车 22 分钟', '水晶吊灯璀璨夺目，香槟杯碰撞间暗流与醋意齐飞', '【★★★ 社交修罗场副本】豪门世家与多位心动对象齐聚一堂，稍不留神就会引爆终极修罗场！', '听说拿到邀请函才能踏入星海市最盛大的云端星光晚宴。', ['高定礼服', '名流人脉'], ['共舞一曲华尔兹', '化解修罗场危机'], ['ur-art-museum', 'ur-studio-pitch', 'ur-ferris-wheel']],
      ['ur-ferris-wheel', '海湾极光摩天轮', 'dungeon', '星海游乐园', 2, 'hidden', null, '专车 25 分钟', '座舱缓缓升至一百二十米高空，整座城市的万千灯海尽在脚下绽放', '【★★ 心动终章副本】传说当摩天轮停在最高点、烟花在海面炸开的瞬间告白，便会相守一生。', '海湾尽头那座每逢周末点亮极光灯带的百米摩天轮。', ['摩天轮纪念票', '定情戒指盒'], ['共乘星空座舱', '最高点真情告白'], ['ur-cbd-plaza', 'ur-night-market', 'ur-charity-gala', 'ur-observatory']],
      ['ur-observatory', '山顶秘密天文台', 'secret', '北山观星峰', 1, 'hidden', null, '驾车 30 分钟', '远离城市光害的纯白穹顶缓缓开启，璀璨银河触手可及', '【★ 隐秘秘境】鲜有人知的私人观星台，是逃离喧嚣、见证流星雨与真结局羁绊的秘密圣地。', '老唱片店老板说北山半腰有座只要对上暗号就能借宿观星的秘密天文台。', ['流星许愿签', '绝版黑胶'], ['共赏流星雨', '缔结永恒羁绊'], ['ur-sakura-river', 'ur-ferris-wheel']],
    ],
  );
}

function createCyberpunkEdgeTemplate() {
  return buildStandardFogTemplate(
    'cyberpunk-edge', '《霓虹义体街》夜城边缘人全境图谱', 'cp-safehouse',
    '夜城霓虹大都会', '🦾 赛博朋克 · 霓虹夜城', '酸雨敲打着千层摩天楼的巨幅全息广告，底层义体诊所与云端公司塔之间隔着刀锋与数据流。',
    [
      ['cp-safehouse', '胶囊公寓安全屋', 'home', '沃森下层', 0, 'unlocked', 'pc', '起点', '防弹卷帘隔绝酸雨，冷光屏幕闪烁着加密终端与义体冷却液指示灯', '边缘人在夜城最隐蔽的蜗居，可深度休眠修复义体过载并安全清洗追踪信号。', '沃森下层的隐秘安全屋。', ['神经冷却剂', '加密U盘'], ['深度休眠回血', '清理悬赏追踪'], ['cp-ally-loft', 'cp-neon-plaza', 'cp-ripper-clinic']],
      ['cp-ally-loft', '改装车库据点', 'home', '工业区暗巷', 0, 'unlocked', null, '步行 5 分钟', '机油味混着合成摇滚乐，重型反重力摩托静静停在升降台上', '小队黑客与枪手常聚的私密车库，随时准备加满氮气冲破夜城封锁线。', '同伴藏匿载具与军火的改装车库。', ['氮气加速罐', '电磁脉冲雷'], ['与同伴校验战术', '改装坐骑'], ['cp-safehouse', 'cp-neon-plaza', 'cp-afterlife-bar']],
      ['cp-neon-plaza', '霓虹义体街枢纽', 'hub', '中层步行街', 0, 'unlocked', null, '步行 4 分钟', '巨型全息锦鲤游过雨幕，磁悬浮轻轨从头顶轰鸣掠过', '夜城四通八达的边缘人十字路口，上可直窥公司高塔，下可钻入黑市诊所。', '霓虹永不熄灭的夜城主街。', ['街头芯片', '合成面条'], ['联络中间人', '集结潜入小队'], ['cp-safehouse', 'cp-ally-loft', 'cp-ripper-clinic', 'cp-afterlife-bar', 'cp-black-market', 'cp-transit-hub']],
      ['cp-ripper-clinic', '老鬼义体诊所', 'daily', '义体街二巷', 0, 'unlocked', null, '步行 5 分钟', '无影灯照着铬银手术椅，老义体医生嘴里叼着电子烟熟练调试神经接口', '装卸军用级义体、修复赛博精神病风险与购买神经抑制剂的必经之地。', '口碑最硬的地下义体诊所。', ['军用神经芯片', '免疫抑制剂'], ['升级义体插件', '稳固精神状态'], ['cp-safehouse', 'cp-neon-plaza', 'cp-black-market']],
      ['cp-afterlife-bar', '来生佣兵酒吧', 'daily', '旧剧院地下', 0, 'unlocked', null, '步行 6 分钟', '低音重拍震得酒杯轻颤，顶尖中间人与传奇佣兵在卡座里谈笑生死', '承接高额悬赏、打探巨企内幕以及请同伴喝一杯传奇调酒的绝佳舞台。', '夜城佣兵梦寐以求的传奇酒吧。', ['传奇烈酒', '高阶黑客委托'], ['请同伴小酌', '套取中间人情报'], ['cp-ally-loft', 'cp-neon-plaza', 'cp-transit-hub', 'cp-gang-factory']],
      ['cp-black-market', '电路鬼市地下街', 'daily', '地铁废道', 1, 'rumored', null, '潜行 10 分钟', '成排裸露光纤发出幽蓝微光，走私贩在阴影里兜售未注册的军用黑冰', '夜城最野的黑市交易区，能淘到公司严禁流出的破解程序与重火力装备。', '听说旧地铁废道里藏着专卖军用黑冰与违禁芯片的电路鬼市。', ['破冰协议', '智能手枪', '公司门禁伪造卡'], ['黑市淘货', '买一份安保漏洞图'], ['cp-neon-plaza', 'cp-ripper-clinic', 'cp-net-cafe', 'cp-gang-factory']],
      ['cp-transit-hub', '磁悬浮高架枢纽', 'hub', '城央立交', 1, 'rumored', null, '飙车 8 分钟', '六层高架桥如钢铁巨兽盘踞夜空，公司浮空车拖着尾焰呼啸而过', '快速直达富人区、数据中心与荒坂风格巨企大厦的交通动脉。', '横贯夜城南北的立体交通枢纽。', ['高速通行芯片', '无人机干扰器'], ['劫持交通监控', '高速转移'], ['cp-neon-plaza', 'cp-afterlife-bar', 'cp-net-cafe', 'cp-data-fortress']],
      ['cp-net-cafe', '深网潜行冰浴馆', 'daily', '旧城电玩街', 2, 'rumored', null, '步行 12 分钟', '满屋装满冰块的金属浴缸连着粗大光纤，黑客们将意识沉入赛博空间', '侦查全城网络节点、预演潜入路线与追踪失踪黑客的神秘据点。', '电玩街深处有家专供顶尖黑客深潜旧网的冰浴馆。', ['旧网协议残片', '高级散热片'], ['深潜赛博空间', '定位目标数据'], ['cp-black-market', 'cp-transit-hub', 'cp-old-net-gate']],
      ['cp-gang-factory', '漩涡帮改装屠宰厂', 'dungeon', '北部废工业区', 2, 'rumored', null, '飙车 16 分钟', '铁链悬吊着报废机甲，全身塞满廉价红眼义体的帮派疯子在火光中咆哮', '【★★ 副本禁区】盘踞着暴力义体帮派的废弃食品厂，藏着一台刚从公司车队劫来的军用原型机。', '中间人透露北工业区的漩涡帮截走了一批极其值钱的军用原型货。', ['军用原型芯片', '重型霰弹枪'], ['强攻黑帮工厂', '夺回原型货箱'], ['cp-afterlife-bar', 'cp-black-market', 'cp-data-fortress']],
      ['cp-data-fortress', '海神巨企数据堡垒', 'dungeon', '企业广场地下', 3, 'hidden', null, '潜入 20 分钟', '零下恒温的钛合金服务器阵列如森林般矗立，致命自律机枪隐在天花板后', '【★★★ 高危副本】存储着夜城黑幕账本与市民神经实验档案的核心机房。', '黑客线报指出企业广场地底埋着一座戒备森严的液冷数据堡垒。', ['巨企黑幕账本', '军用义眼'], ['潜入盗取数据', '击溃自律机甲'], ['cp-transit-hub', 'cp-gang-factory', 'cp-corp-tower']],
      ['cp-corp-tower', '荒穹公司百层塔', 'dungeon', '市中心穹顶', 4, 'hidden', null, '强突 25 分钟', '百层落地窗俯瞰整座雨夜霓虹，公司首席改造人护卫正负手立于樱花枯山水庭院', '【★★★★ 决战副本】夜城真正权力的象征，敢于闯进这里的人要么名垂传奇，要么化作楼顶尘埃。', '耸入酸雨云层的百层巨企总塔，顶层传说藏着能够改写生死的意识主机。', ['高管权限卡', '单分子武士刀'], ['突袭公司总塔', '死斗首席改造人'], ['cp-data-fortress', 'cp-orbital-pad']],
      ['cp-orbital-pad', '近地轨道发射平台', 'dungeon', '海湾人工岛', 5, 'hidden', null, '冲锋 30 分钟', '星际穿梭机引擎喷出刺目蓝焰，公司精英部队正封锁登舰栈桥', '【★★★★★ 终焉副本】逃离夜城直飞月球水晶宫、或引爆巨企霸权的最终战场！', '只有拿到顶层权限码，才有可能杀上人工岛抢下最后一张逃离地球的船票。', ['月球单程票', '终极权限密钥'], ['夺取发射平台', '突破封锁升空'], ['cp-corp-tower', 'cp-old-net-gate']],
      ['cp-old-net-gate', '黑墙边缘旧网接口', 'secret', '地下核蔽所', 4, 'hidden', null, '潜行 25 分钟', '无数失控流亡 AI 的低语化作蓝色瀑布在全息墙面倾泻', '【★★★★ 隐秘秘境】游走在人类文明与黑墙之外的禁忌终端，蕴藏着改写命运的失落神级算法。', '深网传说地下核蔽所藏着一座尚未被公司查封的初代黑墙直连接口。', ['黑墙破译代码', '传奇黑客遗产'], ['与流亡AI交易', '窥见旧网真相'], ['cp-net-cafe', 'cp-orbital-pad']],
      ['cp-badlands-camp', '恶土流浪者营地', 'daily', '城外荒漠', 1, 'rumored', null, '飙车 20 分钟', '篝火在破旧房车圈里温暖跳动，星空格外澄澈，远离夜城窒息的霓虹', '城外最讲义气的流浪者车队营地，不仅能改装重装战车，也是绝佳的后路与避风港。', '出了夜城检查站往东开二十公里，就能遇见热情豪爽的流浪者家族。', ['重装战车零件', '荒漠烈酒'], ['拜访流浪者车队', '筹备城外退路'], ['cp-ally-loft', 'cp-transit-hub']],
    ],
  );
}

function createFantasyDungeonTemplate() {
  return buildStandardFogTemplate(
    'fantasy-dungeon', '《灰烬王冠与龙骨酒馆》西幻剑与魔法全境图谱', 'fd-inn-room',
    '艾尔登王国边疆公国', '🐉 西幻冒险 · 剑与魔法', '酒馆壁炉暖光摇曳，冒险者公会悬赏满墙；城外是幽暗精灵林、古代矮人地城与赤龙盘踞的灰烬雪峰。',
    [
      ['fd-inn-room', '龙骨酒馆二楼套房', 'home', '王城旧街', 0, 'unlocked', 'pc', '步行 1 分钟', '橡木床榻铺着暖厚羊毛毯，窗外飘来楼下烤麦饼与吟游诗人的鲁特琴声', '冒险小队长期包下的温暖房间，每次出城凯旋后在此安眠即可彻底恢复体力与魔力。', '龙骨酒馆二楼的专属套房。', ['疗伤药水', '冒险日记'], ['安眠恢复全状态', '清点战利品'], ['fd-tavern-hall', 'fd-ally-quarters', 'fd-guild-hall']],
      ['fd-ally-quarters', '伙伴厢房与马厩院', 'home', '酒馆后院', 0, 'unlocked', null, '步行 2 分钟', '火盆映照着擦得雪亮的板甲与法杖，几匹战马悠闲咀嚼着干草', '同伴们休整整备与喂养坐骑的后院厢房。', '龙骨酒馆后院的伙伴住处。', ['磨刀油', '干粮袋'], ['与伙伴擦拭兵甲', '商讨探索阵容'], ['fd-inn-room', 'fd-tavern-hall', 'fd-blacksmith']],
      ['fd-tavern-hall', '龙骨酒馆大堂', 'hub', '王城广场南侧', 0, 'unlocked', null, '起点', '巨大白龙肋骨横架房梁，麦酒泡沫与哄笑声此起彼伏', '整座王国消息最灵通的冒险者据点，喝一杯蜂蜜酒便能结交豪杰、听遍地下城传说。', '挂着巨龙骸骨招牌的传奇酒馆。', ['蜂蜜麦酒', '酒馆密闻'], ['请同伴痛饮麦酒', '听吟游诗人唱传说'], ['fd-inn-room', 'fd-ally-quarters', 'fd-guild-hall', 'fd-blacksmith', 'fd-magic-shop', 'fd-whisper-woods']],
      ['fd-guild-hall', '冒险者公会大厅', 'hub', '王城中央', 0, 'unlocked', null, '步行 4 分钟', '红木悬赏板贴满讨伐令与失踪搜救委托，柜台小姐正盖着火漆印章', '承接星级副本委托、晋升冒险者等级与集结远征队伍的正规枢纽。', '王城金徽冒险者公会。', ['公会悬赏令', '区域手绘图'], ['接取讨伐委托', '集结远征小队'], ['fd-inn-room', 'fd-tavern-hall', 'fd-magic-shop', 'fd-cathedral', 'fd-goblin-mine']],
      ['fd-blacksmith', '矮人铁砧工坊', 'daily', '城西匠人街', 0, 'unlocked', null, '步行 6 分钟', '铁锤砸落迸出漫天火星，大胡子矮人大师吹嘘着自己的秘银锻技', '购置精钢兵甲、镶嵌魔石与修理破损盾牌的首选工坊。', '王城口碑最好的矮人铁匠铺。', ['秘银长剑', '附魔圆盾'], ['锻造升级兵甲', '采买冒险装备'], ['fd-ally-quarters', 'fd-tavern-hall', 'fd-goblin-mine']],
      ['fd-magic-shop', '星尘魔导书店', 'daily', '法师塔街角', 1, 'rumored', null, '步行 7 分钟', '魔法扫帚自行掸去书架灰尘，漂浮蜡烛映亮卷轴与水晶球', '售卖火球卷轴、解咒圣药以及古代地下城秘闻的奇异小店。', '听说城北法师塔脚下藏着一家连精灵都爱光顾的魔导书店。', ['火球术卷轴', '鉴定眼镜', '古代秘境地图'], ['购置魔法卷轴', '翻阅古遗迹文献'], ['fd-tavern-hall', 'fd-guild-hall', 'fd-cathedral', 'fd-sunken-crypt']],
      ['fd-cathedral', '圣光大教堂', 'daily', '王城北坡', 0, 'rumored', null, '步行 8 分钟', '阳光透过彩绘玻璃洒在祈祷长椅上，风琴声沉静安详', '可接受牧师驱散诅咒、祈求圣光祝福，也隐约藏着王室灰烬王冠的秘辛。', '王城北坡白石筑成的圣光大教堂。', ['圣水瓶', '驱邪圣徽'], ['祈求圣光庇佑', '向大主教打听王冠'], ['fd-guild-hall', 'fd-magic-shop', 'fd-sunken-crypt']],
      ['fd-whisper-woods', '低语精灵古林', 'hub', '王城东郊', 1, 'rumored', null, '骑马 15 分钟', '千年古橡树遮天蔽日，萤火虫在林间石碑周围织成光幕', '通往精灵秘泉与古老地城的外郊枢纽，常有巡林游侠在树梢守望。', '东郊古林深处常能听见精灵游侠吹奏的林间长笛。', ['精灵箭矢', '月光草'], ['与林间游侠交流', '追踪魔物足迹'], ['fd-tavern-hall', 'fd-goblin-mine', 'fd-elven-spring', 'fd-dragon-peak']],
      ['fd-goblin-mine', '废弃矮人金矿', 'dungeon', '西山脚下', 2, 'rumored', null, '骑马 20 分钟', '矿车歪斜在铁轨旁，幽暗坑道里回荡着哥布林萨满的怪笑与敲锣声', '【★★ 新手副本】被哥布林部落霸占的矮人矿坑，深处还锁着一箱未运出的秘银原矿。', '铁匠铺老板悬赏清理西山矿坑里那伙吵闹的哥布林。', ['秘银原矿', '哥布林萨满杖'], ['清剿矿坑哥布林', '夺回秘银矿车'], ['fd-guild-hall', 'fd-blacksmith', 'fd-whisper-woods', 'fd-sunken-crypt']],
      ['fd-sunken-crypt', '沉没骑士地墓', 'dungeon', '北郊荒原', 3, 'hidden', null, '骑马 25 分钟', '潮湿石棺刻着旧王朝纹章，幽蓝魂火在亡灵骑士的空洞头盔里燃起', '【★★★ 进阶副本】埋葬着昔日圆桌护卫的地下陵墓，击败骸骨将军可获传奇圣物。', '魔导书店古籍记载，北郊沼泽下沉没着一座守护灰烬王冠碎片的骑士地墓。', ['圣骑士护符', '王冠碎片'], ['破除亡灵结界', '决斗骸骨骑士长'], ['fd-magic-shop', 'fd-cathedral', 'fd-goblin-mine', 'fd-abyss-keep']],
      ['fd-abyss-keep', '黑曜石魔王堡', 'dungeon', '焦土裂谷', 4, 'hidden', null, '行军 32 分钟', '岩浆护城河翻涌赤焰，黑曜石尖塔顶端的魔眼冷冷俯视整片焦土', '【★★★★ 高危副本】魔族军团的坚固前哨堡垒，危机四伏却藏着直通龙峰的传送石。', '焦土尽头那座永夜笼罩的黑曜石巨堡令无数冒险团折戟。', ['魔铁战甲', '暗影宝石'], ['攻破黑曜石城门', '斩杀魔族统帅'], ['fd-sunken-crypt', 'fd-dragon-peak']],
      ['fd-dragon-peak', '灰烬巨龙火山峰', 'dungeon', '极北雪火山', 5, 'hidden', null, '攀登 40 分钟', '滚烫火山灰与鹅毛大雪交织，百丈古龙蜷伏在金山与灰烬王冠之上发出震天龙吟', '【★★★★★ 终焉副本】剑与魔法世界的最高试炼！唯有并肩同心的传奇小队方能屠龙加冕！', '吟游诗人传唱百年的终极传说：真正的灰烬王冠就枕在火山古龙的爪下。', ['灰烬王冠', '古龙心脏', '屠龙史诗勋章'], ['正面迎战古龙', '夺取灰烬王冠'], ['fd-whisper-woods', 'fd-abyss-keep', 'fd-elven-spring']],
      ['fd-elven-spring', '月影精灵秘泉', 'secret', '古林极深处', 1, 'hidden', null, '寻路 20 分钟', '银白月华凝成清澈泉水，独角兽偶会低头饮水，草木自带治愈魔力', '【★ 隐秘秘境】精灵族守护的古老圣泉，在此休憩可获永久祝福与稀世秘药。', '传闻低语古林最深处藏着一口连龙焰伤痕都能抚平的月影秘泉。', ['精灵圣露', '星光弓弦'], ['饮用圣泉赐福', '结交精灵长老'], ['fd-whisper-woods', 'fd-dragon-peak']],
      ['fd-merchant-caravan', '星辉流浪商队营', 'daily', '王城南大道', 1, 'rumored', null, '步行 10 分钟', '彩绘大篷车围成一圈，异域乐手弹着竖琴，摊位上满是罕见奇物', '每月仅停驻数日的跨国魔法商队，常能用金币换到意想不到的奇珍异宝。', '王城南门大道新来了一支带着神秘宝匣的星辉大篷车队。', ['异域魔药', '幸运骰子'], ['与商队淘换奇珍', '打听远方局势'], ['fd-tavern-hall', 'fd-guild-hall']],
    ],
  );
}

function createWuxiaInnTemplate() {
  return buildStandardFogTemplate(
    'wuxia-inn', '《夜雨江湖录》塞外客栈群侠图谱', 'wx-inn-room',
    '塞外黄沙与中原江湖', '🗡️ 武侠江湖 · 刀光剑影', '大漠孤烟、塞外客栈一盏挑灯；杯中是烈酒相逢，门外是恩怨情仇、绝世秘籍与魔教总坛。',
    [
      ['wx-inn-room', '客栈天字二号房', 'home', '龙门塞外客栈', 0, 'unlocked', 'pc', '上楼 1 分钟', '木窗外大漠夜雨拍打红灯笼，案头青锋长剑隐隐轻鸣', '客栈二楼视野最佳的独间客房，可运功调息恢复内力气血，暗窗亦可直通屋脊脱身。', '塞外客栈二楼天字客房。', ['金创药', '夜行衣'], ['运功打坐回血', '擦剑复盘江湖局势'], ['wx-inn-hall', 'wx-ally-room', 'wx-stable-yard']],
      ['wx-ally-room', '客栈东厢侠客房', 'home', '龙门塞外客栈', 0, 'unlocked', null, '步行 1 分钟', '竹帘半卷，桌案摆着半坛女儿红与几枚飞蝗暗器', '同行江湖知己落脚的厢房，常能撞见擦拭兵刃或暗自疗伤的侠侣同道。', '客栈东侧的厢房走廊。', ['解毒丹', '飞镖袋'], ['把酒论剑', '互通武林秘闻'], ['wx-inn-room', 'wx-inn-hall', 'wx-stable-yard']],
      ['wx-inn-hall', '塞外客栈大堂', 'hub', '大漠官道口', 0, 'unlocked', null, '起点', '老板娘摇着团扇笑盈盈迎客，三教九流按刀而坐，酒坛拍开满堂生香', '整片塞外江湖的风眼中心，大漠马帮、名门弟子与东厂番子皆在此打尖落脚。', '名震江湖的塞外风沙客栈。', ['烧刀子烈酒', '江湖百晓生录'], ['请知己痛饮烈酒', '听茶客议论武林'], ['wx-inn-room', 'wx-ally-room', 'wx-stable-yard', 'wx-bazaar', 'wx-tea-shed', 'wx-desert-ruins']],
      ['wx-stable-yard', '客栈后院马厩', 'daily', '客栈后院', 0, 'unlocked', null, '步行 2 分钟', '骏马喷着白气，老马夫在槽边磨着马掌，墙角暗藏通往荒漠的密道石板', '挑一匹汗血宝马驰骋大漠，或从后院悄然避开大堂耳目。', '客栈后院马厩与柴房。', ['快马缰绳', '干牛肉'], ['照料坐骑', '暗察外来马匹印记'], ['wx-inn-room', 'wx-ally-room', 'wx-inn-hall', 'wx-bazaar']],
      ['wx-bazaar', '边城兵刃集市', 'daily', '玉门边镇', 0, 'unlocked', null, '策马 10 分钟', '胡商驼铃叮当，打铁铺炉火通红，药铺飘出浓烈当归与雄黄气味', '采买百炼兵刃、金创伤药与暗器机关的边塞热闹集镇。', '距客栈十里的玉门关边贸集市。', ['百炼钢剑', '百草解毒丸', '塞外地图'], ['逛集市买兵刃', '寻访隐世郎中'], ['wx-inn-hall', 'wx-stable-yard', 'wx-tea-shed', 'wx-bandit-valley']],
      ['wx-tea-shed', '十里坡老茶棚', 'daily', '官道驿站', 1, 'rumored', null, '策马 12 分钟', '残破布帆在朔风中猎猎作响，斗笠客端碗饮茶却随时准备拔刀', '中原与塞外消息交汇的野茶摊，常有百晓生门人兜售武林密报。', '官道十里坡有座专卖粗茶却专收绝密情报的老茶棚。', ['武林秘闻帖', '粗瓷碗'], ['买消息探虚实', '与过路豪侠切磋'], ['wx-inn-hall', 'wx-bazaar', 'wx-bamboo-manor', 'wx-bandit-valley']],
      ['wx-bamboo-manor', '青竹剑庄外院', 'hub', '绿洲山庄', 1, 'rumored', null, '策马 16 分钟', '绿洲清泉绕着白墙黑瓦，院中剑架林立，侠士们以剑会友', '正道名门驻扎塞外的分舵庄园，可结交名宿、求教剑理，也暗藏门派内斗。', '传闻大漠绿洲深处建有一座雅致非凡的青竹剑庄。', ['剑庄请帖', '碧玉剑穗'], ['登门拜帖切磋', '探查剑庄暗流'], ['wx-tea-shed', 'wx-sword-tomb', 'wx-hidden-spring']],
      ['wx-bandit-valley', '黑沙马贼谷', 'dungeon', '赤岩峡谷', 2, 'rumored', null, '策马 18 分钟', '峡谷两侧箭楼林立，劫掠商队的马贼围着篝火大碗喝酒', '【★★ 江湖副本】拔除祸害边城商旅的马贼窝点，夺回被劫镖银与失传刀谱。', '边城商旅哭诉黑沙谷里的马贼近来截走了数趟重镖。', ['被劫镖银箱', '狂风刀谱'], ['夜袭马贼大营', '解救落难镖师'], ['wx-bazaar', 'wx-tea-shed', 'wx-desert-ruins']],
      ['wx-desert-ruins', '楼兰古城黄沙阵', 'dungeon', '大漠腹地', 3, 'rumored', null, '策马 24 分钟', '风沙半掩千年佛塔，残垣断壁间暗藏西域奇门机关与流沙陷阱', '【★★★ 秘宝副本】江湖传言前朝宝藏与绝世轻功秘籍就埋在这座黄沙迷城之下。', '老驼夫指着落日方向说，风停之时黄沙里会露出一座千年古城。', ['踏雪无痕残卷', '西域宝刀'], ['闯破流沙阵', '寻访前朝密室'], ['wx-inn-hall', 'wx-bandit-valley', 'wx-demon-altar']],
      ['wx-sword-tomb', '绝情断剑崖冢', 'dungeon', '孤峰峭壁', 3, 'hidden', null, '轻功 25 分钟', '百柄前辈名剑插满青岩，阴风掠过剑刃竟齐齐发出清越龙吟', '【★★★ 武学副本】隐世剑魔昔年埋剑试心之地，通过剑阵考验便可悟得盖世绝学。', '青竹剑庄长老叹道：唯有心怀侠骨者，方敢独登孤峰断剑冢。', ['绝世剑意心法', '寒铁名剑'], ['闯百剑心阵', '感悟剑魔遗韵'], ['wx-bamboo-manor', 'wx-demon-altar', 'wx-hidden-spring']],
      ['wx-demon-altar', '血月魔教黑木崖', 'dungeon', '险峰绝顶', 4, 'hidden', null, '潜行 30 分钟', '铁索飞桥横跨万丈深渊，赤黑教旗迎风招展，高手云集杀机四伏', '【★★★★ 决战副本】搅动整个江湖血雨腥风的魔教总坛，唯与挚友并肩杀上绝顶方能平息浩劫。', '武林盟密信指出，魔教教主正在黑木绝顶筹备血洗武林大会的毒计。', ['魔教总坛令牌', '天蚕宝甲'], ['飞渡铁索桥', '决战魔教左右护法'], ['wx-desert-ruins', 'wx-sword-tomb', 'wx-imperial-vault']],
      ['wx-imperial-vault', '秘阁皇陵地宫', 'dungeon', '雪岭深处', 5, 'hidden', null, '潜入 35 分钟', '九重龙门机括森严，东厂大督主率锦衣死士把守着足以颠覆朝野的龙脉密诏', '【★★★★★ 终焉副本】江湖与庙堂交汇的终极死局，一剑定江山在此一举！', '魔教教主临终前冷笑吐露，真正的幕后黑手早已齐聚雪岭地宫。', ['先帝密诏', '天下第一令'], ['破九重地宫机关', '对决终极大督主'], ['wx-demon-altar']],
      ['wx-hidden-spring', '雪莲温泉隐谷', 'secret', '绿洲暗洞后', 1, 'hidden', null, '轻功 18 分钟', '茫茫大漠深处竟藏着一池氤氲碧泉，崖边怒放着通体莹白的天山雪莲', '【★ 隐秘秘境】可彻底化解奇毒、突破内力瓶颈的武林绝世福地。', '传闻断剑崖背面藏着一处只有轻功绝顶者能抵达的雪莲秘谷。', ['天山雪莲', '易筋洗髓露'], ['采摘天山雪莲', '温泉疗伤定情'], ['wx-bamboo-manor', 'wx-sword-tomb']],
      ['wx-medicine-pavilion', '悬壶回春药庐', 'daily', '绿洲南坡', 0, 'rumored', null, '策马 14 分钟', '篱笆晒满草药，怪脾气神医一边捣药一边骂江湖人总爱拼命', '专治奇毒内伤与调配秘药的神医居所，带坛好酒往往能换来起死回生的灵丹。', '绿洲南边有位脾气古怪却医术通神的江湖老怪。', ['九花玉露丸', '续命金丹'], ['求医问药', '以美酒换神丹'], ['wx-bazaar', 'wx-bamboo-manor']],
    ],
  );
}

function createWerewolfCastleTemplate() {
  return buildStandardFogTemplate(
    'blood-moon-werewolf', '《血月古堡 × 午夜钟楼》哥特疑云全境图谱', 'ww-great-hall',
    '血月古堡与雾都钟楼领地', '🐺 狼人杀 / 血染钟楼 · 推理博弈', '暴雨封锁的哥特古堡与雾都钟楼，白日圆桌辩论放逐，入夜神职潜行验人，每间暗室都藏着真相与杀机。',
    [
      ['ww-pc-chamber', '宾客东翼卧房', 'home', '古堡二楼', 0, 'unlocked', 'pc', '上楼 1 分钟', '厚重丝绒帷幔紧闭，壁炉炭火微红，门栓已从内侧落锁', '主角在古堡内的私人寝室，入夜前可在此复盘发言逻辑、整理线索并安稳歇息。', '古堡东翼宾客卧室。', ['银质门闩', '推理手札'], ['复盘投票逻辑', '锁门休整'], ['ww-great-hall', 'ww-guest-wing', 'ww-library']],
      ['ww-guest-wing', '西翼宾客长廊', 'home', '古堡二楼', 0, 'unlocked', null, '步行 2 分钟', '油画上的贵族双眸仿佛随步移动，每一扇橡木门后都藏着一位同伴的秘密', '其他宾客与同伴居住的套房长廊，夜半脚步声与门缝递出的密信常在此发生。', '古堡西翼的宾客住处。', ['蜡封密信', '烛台'], ['私下密谈结盟', '留意夜间脚印'], ['ww-pc-chamber', 'ww-great-hall', 'ww-apothecary']],
      ['ww-great-hall', '血月议事大厅', 'hub', '古堡一楼核心', 0, 'unlocked', null, '起点', '长条橡木圆桌摆满银质烛台，十二张高背椅正对高耸彩绘玫瑰窗', '每日白昼公投辩论、神职起跳对跳与决定放逐人选的核心议事厅。', '古堡最宏伟的议事圆桌大厅。', ['议事投票牌', '银质摇铃'], ['发起圆桌对质', '核查全员不在场证明'], ['ww-pc-chamber', 'ww-guest-wing', 'ww-dining-room', 'ww-library', 'ww-apothecary', 'ww-courtyard']],
      ['ww-dining-room', '烛光宴会餐厅', 'daily', '古堡东厅', 0, 'unlocked', null, '步行 3 分钟', '红酒在水晶杯里泛着暗光，银质餐刀整齐排在白桌布两侧', '宾客共进晚餐、试探微表情与观察谁未动酒杯的绝佳社交场所。', '古堡华丽而诡谲的宴会餐厅。', ['陈年红酒', '银质试毒匙'], ['共进晚宴套话', '查验酒杯残留'], ['ww-great-hall', 'ww-wine-cellar', 'ww-courtyard']],
      ['ww-library', '家族秘史藏书室', 'daily', '古堡二楼北翼', 0, 'unlocked', null, '步行 3 分钟', '高及天花板的胡桃木书架间飘着旧羊皮纸气味，暗格锁着古堡百年诅咒', '查阅神职古籍、比对家族血统与寻找伪装破绽的安静书房。', '藏着古堡旧闻的秘密藏书室。', ['古堡族谱', '银器图鉴'], ['查证身份古籍', '搜寻书架暗格'], ['ww-pc-chamber', 'ww-great-hall', 'ww-bell-belfry', 'ww-secret-passage']],
      ['ww-apothecary', '女巫草药调制室', 'daily', '古堡西塔', 1, 'rumored', null, '步行 5 分钟', '玻璃蒸馏瓶咕嘟冒泡，解药的淡蓝微光与毒药的墨绿寒芒并排而立', '搜寻草药线索、购买银粉护符或勘察昨夜动用魔药痕迹的神秘房间。', '西塔深处飘出奇特药香，据说女巫的配药台就藏在那里。', ['月桂解毒剂', '驱狼银粉'], ['检验药瓶残液', '购置护身银粉'], ['ww-guest-wing', 'ww-great-hall', 'ww-graveyard']],
      ['ww-courtyard', '迷雾玫瑰庭院', 'hub', '古堡前庭', 1, 'rumored', null, '步行 4 分钟', '石像喷泉淌着冷雨，白色玫瑰在血月照耀下染上妖异绯红', '连接古堡主楼、墓园、钟楼与地窖的露天十字庭院，湿泥上常留关键足迹。', '血月笼罩的古堡前庭玫瑰园。', ['沾泥脚印拓片', '玫瑰荆棘'], ['勘验湿泥足迹', '夜巡望风'], ['ww-great-hall', 'ww-dining-room', 'ww-graveyard', 'ww-bell-belfry', 'ww-mist-village']],
      ['ww-mist-village', '雾都鸦鸣镇集', 'daily', '古堡山下', 1, 'rumored', null, '马车 10 分钟', '煤气路灯在浓雾中晕开昏黄光圈，镇民拉紧斗篷低声议论钟楼异变', '可以向说书人、守夜镇民打探外围传闻与购置驱邪银器的雾都小镇。', '山脚下的雾都小镇流传着关于血月恶魔与说书人的古老谣言。', ['银制怀表', '镇民证词'], ['寻访雾都镇民', '采购驱邪道具'], ['ww-courtyard', 'ww-graveyard', 'ww-wine-cellar']],
      ['ww-wine-cellar', '百年橡木酒窖', 'dungeon', '古堡地下层', 2, 'rumored', null, '下行 8 分钟', '陈年酒桶排成幽暗迷宫，角落石砖渗出暗红痕迹与爪印', '【★★ 探索副本】传闻凶手曾借酒窖暗道转移证物，深处藏着被刻意隐瞒的凶器。', '仆人战战兢兢地说，昨晚酒窖深处传出野兽低吼与木桶翻倒声。', ['沾血手套', '地窖钥匙'], ['搜查酒桶暗格', '伏击潜行黑影'], ['ww-dining-room', 'ww-mist-village', 'ww-catacombs']],
      ['ww-graveyard', '鸦羽古墓园', 'dungeon', '古堡西坡', 3, 'hidden', null, '步行 12 分钟', '乌鸦停在倾斜石碑上，新翻的泥土散发着潮湿腐叶味', '【★★★ 诡谲副本】守墓人夜间验尸与追查假死替身的核心险地，潜伏着伺机袭杀的狼影。', '西坡墓园的铁门昨晚被人撬开，一座无名墓碑前留着银色鬃毛。', ['验尸报告', '守墓人提灯'], ['查验新翻墓穴', '对峙暗夜狼影'], ['ww-apothecary', 'ww-courtyard', 'ww-mist-village', 'ww-catacombs']],
      ['ww-bell-belfry', '午夜染血钟楼', 'dungeon', '古堡最高塔', 4, 'hidden', null, '攀登 15 分钟', '巨钟指针逼近零点，狂风卷着血月光辉灌入塔楼，恶魔低语震彻耳膜', '【★★★★ 高危副本】血染钟楼仪式与狼王觉醒的制高点，必须阻止午夜十二响彻底敲完！', '整座领地最高的钟楼指针正在倒转，谁敲响午夜钟声谁便主宰生死。', ['钟楼齿轮钥匙', '圣银短剑'], ['阻止午夜敲钟', '决战血月狼王'], ['ww-library', 'ww-courtyard', 'ww-blood-altar']],
      ['ww-catacombs', '地下骸骨暗道', 'dungeon', '古堡地底', 3, 'hidden', null, '潜行 15 分钟', '两侧墙龛排满古老骷髅，唯有火把能照亮曲折交错的地下石廊', '【★★★ 推理副本】贯通酒窖、墓园与血月祭坛的地下枢纽，藏着真凶往返作案的铁证。', '酒窖与墓园地底似乎被一条中世纪地下骸骨密道悄悄打通。', ['真凶斗篷碎片', '古铜徽记'], ['追踪暗道血迹', '破除地下陷阱'], ['ww-wine-cellar', 'ww-graveyard', 'ww-blood-altar', 'ww-secret-passage']],
      ['ww-blood-altar', '深渊血月祭坛', 'dungeon', '钟楼正下方地底', 5, 'hidden', null, '深入 20 分钟', '猩红阵纹在黑石祭坛上缓缓流转，隐藏最深的终极恶魔终于摘下面具', '【★★★★★ 终焉副本】揭晓一切谎言与伪装、与挚友并肩迎战终极血月恶魔的决战之地！', '所有线索最终汇向钟楼正下方那座以血月为名的禁忌地底祭坛。', ['血月圣杯', '真相判决书'], ['彻底揭穿幕后恶魔', '终结血月诅咒'], ['ww-bell-belfry', 'ww-catacombs']],
      ['ww-secret-passage', '壁炉机关密室', 'secret', '藏书室暗墙后', 1, 'hidden', null, '暗门 4 分钟', '旋转书架后显露出一间满墙监视孔与前任伯爵遗书的狭小密室', '【★ 隐秘秘境】能一眼看穿古堡大半房间秘密通道的绝佳观测点，可获铁证级破案线索。', '藏书室北墙的壁炉雕塑似乎藏着一处不为人知的机关暗室。', ['伯爵遗书', '古堡全暗道图'], ['翻阅伯爵真相遗书', '窥探暗道机关'], ['ww-library', 'ww-catacombs']],
    ],
  );
}

function createAvalonRoundtableTemplate() {
  return buildStandardFogTemplate(
    'avalon-roundtable', '《亚瑟王座：圣杯秘密出征》阿瓦隆不列颠图谱', 'av-roundtable',
    '卡美洛与阿瓦隆迷雾王国', '🛡️ 阿瓦隆 · 圆桌圣杯', '白石圣城卡美洛内圆桌骑士誓言铿锵，城外却是梅林星塔、湖中仙境与莫德雷德潜伏的暗影堡垒。',
    [
      ['av-pc-quarters', '骑士营帐寝殿', 'home', '卡美洛内城', 0, 'unlocked', 'pc', '步行 2 分钟', '盾徽高悬，炉火映照着擦亮的骑士长剑与羊皮出征名册', '主角在圣城内的私人寝殿，可安心休整恢复体力并推演谁是潜伏的爪牙。', '圆桌骑士的私人寝室。', ['白银护甲油', '誓言卷轴'], ['休整回血', '核对任务投票记录'], ['av-roundtable', 'av-knight-barrack', 'av-armory']],
      ['av-knight-barrack', '圆桌骑士营房', 'home', '卡美洛东庭', 0, 'unlocked', null, '步行 3 分钟', '号角与战旗林立，侍从忙着打磨矛尖，骑士们低声交流情报', '诸位圆桌同伴日常驻扎与练习枪术的营房。', '卡美洛东庭的骑士营房。', ['骑士团徽', '干粮补给'], ['与同伴切磋剑术', '私下试探立场'], ['av-pc-quarters', 'av-roundtable', 'av-tourney-field']],
      ['av-roundtable', '卡美洛圆桌大厅', 'hub', '圣城王座核心', 0, 'unlocked', null, '起点', '无分尊卑的巨型圆桌刻满十二骑士名号，窗外阳光洒在誓约金杯上', '商议每次圣杯出征名单、公决队长提案与辨明忠奸的核心王厅。', '亚瑟王座与圆桌议事厅。', ['出征委任状', '王室火漆'], ['组建圣杯出征队', '圆桌公开辩论'], ['av-pc-quarters', 'av-knight-barrack', 'av-armory', 'av-tourney-field', 'av-merlin-tower', 'av-camelot-gate']],
      ['av-armory', '王城圣锻军械坊', 'daily', '内城西侧', 0, 'unlocked', null, '步行 4 分钟', '风箱呼啸，锻炉里正淬炼着刻有湖中祝福铭文的骑士重剑', '采买精良盔甲、圣水护符与补给军粮的后勤重地。', '卡美洛皇家军械坊。', ['精钢骑士剑', '圣光盾徽'], ['购置骑士装备', '强化护甲'], ['av-pc-quarters', 'av-roundtable', 'av-camelot-gate']],
      ['av-tourney-field', '白旗比武演武场', 'daily', '内城南场', 0, 'unlocked', null, '步行 5 分钟', '彩旗猎猎，观众席掌声如雷，长枪木剑交击脆响不绝', '通过堂堂正正的比武切磋赢得同袍敬意与霸气威望的绝佳舞台。', '卡美洛最负盛名的骑士比武场。', ['冠军桂冠', '荣誉锦旗'], ['比武切磋增默契', '切磋立威'], ['av-knight-barrack', 'av-roundtable', 'av-camelot-gate']],
      ['av-merlin-tower', '梅林星象尖塔', 'daily', '圣城最高峰', 1, 'rumored', null, '登塔 8 分钟', '星盘在半空缓缓旋转，猫头鹰站在堆满预言卷轴的窗台眨眼', '聆听大法师晦涩却致命精准的预言指引，但切记切勿暴露梅林真身！', '圣城高塔之巅住着洞悉忠奸却不能明言的大法师梅林。', ['星象预言笺', '洞察水晶'], ['求问星象暗语', '研读古代预言'], ['av-roundtable', 'av-lady-lake', 'av-stonehenge']],
      ['av-camelot-gate', '白石城门商集', 'hub', '圣城外廓', 0, 'rumored', null, '步行 6 分钟', '商队满载蜂蜜酒与丝绸进城，城门守卫细细核查着外来旅人', '离开圣城前往不列颠诸郡执行圣杯任务的出发要道。', '卡美洛巍峨的白石南门与集市。', ['旅途干粮', '边疆军报'], ['打听边疆异动', '采买远征物资'], ['av-roundtable', 'av-armory', 'av-tourney-field', 'av-broceliande', 'av-saxon-camp']],
      ['av-lady-lake', '湖中仙女圣湖', 'daily', '阿瓦隆迷雾畔', 1, 'rumored', null, '策马 14 分钟', '薄雾笼罩如镜湖面，湖心石台上静静映着王者之剑的银辉', '持有「湖中仙女」信物者可在此检验一位同伴的真实阵营！', '传闻迷雾湖心住着能照见人心的湖中仙女。', ['湖中圣水', '验真信物'], ['祈求湖中仙女指引', '净化同伴疑虑'], ['av-merlin-tower', 'av-broceliande', 'av-avalon-isle']],
      ['av-broceliande', '布罗塞利昂德古林', 'dungeon', '王国西境', 2, 'rumored', null, '策马 18 分钟', '古老荆棘林深处回荡着摩根勒菲设下的幻术笛声，路标随雾偏移', '【★★ 圣杯试炼一】穿破妖女幻境、护送圣杯残片回城的第一重危机任务。', '西境古林近日迷雾重重，数支皇家斥候队失联其中。', ['圣杯铭文片', '破幻银铃'], ['穿越幻术古林', '破解妖女陷阱'], ['av-camelot-gate', 'av-lady-lake', 'av-stonehenge']],
      ['av-saxon-camp', '撒克逊铁骑前营', 'dungeon', '东境丘陵', 2, 'rumored', null, '策马 20 分钟', '战马嘶鸣，成排木栅后堆满攻城槌与掠夺来的边民物资', '【★★ 圣杯试炼二】率精锐小队夜袭敌营烧毁攻城器械，阻断外敌进犯卡美洛！', '东境哨探来报，外敌先锋已扎营丘陵企图趁内乱袭城。', ['敌军布防图', '精锻战斧'], ['夜袭烧毁粮草', '正面破阵立功'], ['av-camelot-gate', 'av-mordred-keep']],
      ['av-stonehenge', '巨石阵古祭环', 'dungeon', '北境荒原', 3, 'hidden', null, '策马 24 分钟', '百吨巨石在雷云下泛起蓝色符文，上古德鲁伊阵灵考验着来者的忠诚', '【★★★ 圣杯试炼三】必须集结真正齐心的队友方可点亮石环，若混入破坏者将当场反噬！', '北境巨石环夜里发出直冲云霄的雷光，据说与圣杯降世息息相关。', ['德鲁伊符石', '圣杯线索'], ['齐心点亮古阵', '警惕内鬼破坏'], ['av-merlin-tower', 'av-broceliande', 'av-mordred-keep', 'av-avalon-isle']],
      ['av-mordred-keep', '莫德雷德暗影堡', 'dungeon', '黑石峭壁', 4, 'hidden', null, '行军 30 分钟', '乌云压顶，黑鸦盘旋在铁棘城垛之上，叛逆骑士的暗红战旗迎风翻卷', '【★★★★ 高危副本】直捣叛逆核心堡垒，营救被俘骑士并粉碎刺杀梅林的毒计！', '黑石崖顶那座不祥堡垒正是暗影爪牙秘密集结的巢穴。', ['暗影密令', '黑曜盾牌'], ['强攻暗影堡垒', '挫败刺客阴谋'], ['av-saxon-camp', 'av-stonehenge', 'av-camlan-field']],
      ['av-camlan-field', '卡姆兰终战平原', 'dungeon', '迷雾古战场', 5, 'hidden', null, '决战行军', '号角震天、迷雾蔽日，千军万马对峙于决定卡美洛命运的宿命原野', '【★★★★★ 终焉副本】最终圣杯决战！守护梅林、击败莫德雷德与暗影刺客，改写卡美洛悲剧！', '星象预言卡美洛最终的胜负将在卡姆兰迷雾原野尘埃落定。', ['圣杯真身', '王者之冠'], ['卡姆兰终极会战', '保护梅林斩破宿命'], ['av-mordred-keep', 'av-avalon-isle']],
      ['av-avalon-isle', '阿瓦隆苹果圣岛', 'secret', '迷雾湖极深处', 2, 'hidden', null, '乘舟 22 分钟', '永恒晨曦洒满结满金苹果的静谧果园，湖雾隔绝一切尘世纷争', '【★★ 隐秘秘境】唯有纯洁心灵与深厚羁绊方可乘小舟抵达的传说仙岛，可获王者圣佑。', '湖中仙女轻声吟唱：穿过九重银雾，便可看见永不凋零的阿瓦隆苹果岛。', ['阿瓦隆金苹果', '仙岛剑鞘'], ['乘舟登仙岛', '领取不朽圣佑'], ['av-lady-lake', 'av-stonehenge', 'av-camlan-field']],
    ],
  );
}

function createSanguoStratagemTemplate() {
  return buildStandardFogTemplate(
    'sanguo-stratagem', '《赤壁暗潮：主忠反内锦囊局》三国江东图谱', 'sg-command-tent',
    '赤壁长江南北大营', '🔥 三国杀 · 主忠反内锦囊局', '大江东去，战船连环；军帐内主忠反内暗流涌动，江面上借东风、草船借箭与火烧连营步步惊心。',
    [
      ['sg-pc-tent', '主公/谋士中军寝帐', 'home', '联军主营', 0, 'unlocked', 'pc', '步行 1 分钟', '青铜灯台摇曳，案上摊开长江水文图与三十六计竹简', '主角歇息疗伤、静思忠奸人选与密拟锦囊妙计的私密营帐。', '联军中军寝帐。', ['青囊药包', '兵法竹简'], ['调息休整', '推演主忠反内局势'], ['sg-command-tent', 'sg-generals-tent', 'sg-quartermaster']],
      ['sg-generals-tent', '诸将偏帐与校场', 'home', '联军东营', 0, 'unlocked', null, '步行 2 分钟', '红缨枪林立，战鼓低沉，武将们煮酒擦甲、豪气干云', '随行猛将与谋士落脚切磋的营区，常可登门叙旧巩固袍泽之谊。', '联军诸将居住的东营帐。', ['青梅煮酒', '铁甲片'], ['煮酒论英雄', '演练合击阵法'], ['sg-pc-tent', 'sg-command-tent', 'sg-shipyard']],
      ['sg-command-tent', '赤壁中军议事大帐', 'hub', '联军核心', 0, 'unlocked', null, '起点', '令旗如林，沙盘横陈长江两岸水陆百里，诸侯谋士分列两侧各怀心机', '统筹军务、审视身份疑云、发出锦囊调度与集结奇袭小队的最高帅帐。', '孙刘联军赤壁议事大帐。', ['调兵虎符', '锦囊妙计'], ['升帐议事点将', '集结奇袭偏师'], ['sg-pc-tent', 'sg-generals-tent', 'sg-quartermaster', 'sg-shipyard', 'sg-jiangxia-town', 'sg-seven-star-altar']],
      ['sg-quartermaster', '军需粮草大库', 'daily', '联军西营', 0, 'unlocked', null, '步行 4 分钟', '粮袋堆叠如山，羽箭火油码放整齐，督粮官正一丝不苟盘点账目', '领取杀闪桃酒补给、购置诸葛连弩或暗中查验粮草账本的要害之地。', '全军命脉所系的粮草军械库。', ['桃酒补给', '诸葛连弩', '火攻引信'], ['采买军备锦囊', '核查粮草亏空'], ['sg-pc-tent', 'sg-command-tent', 'sg-jiangxia-town']],
      ['sg-shipyard', '水军造船坞', 'daily', '南岸江湾', 0, 'unlocked', null, '步行 5 分钟', '斧凿敲击战船龙骨声震江岸，数十艘蒙冲斗舰整装待发', '视察草船扎束进度、修整蒙冲快船并安抚江东水师的繁忙船坞。', '南岸热火朝天的水师船坞。', ['蒙冲快舟', '草人靶船'], ['筹备草船借箭', '操练水战默契'], ['sg-generals-tent', 'sg-command-tent', 'sg-fog-river', 'sg-chain-fleet']],
      ['sg-jiangxia-town', '江夏水陆市镇', 'daily', '南岸后方', 1, 'rumored', null, '策马 10 分钟', '酒楼茶肆人声鼎沸，南来北往的细作与商贾都在暗中交换江北风声', '打探曹营虚实、结识隐世名士与请同伴小酌一壶江东米酒的热闹街镇。', '联军后方的江夏市集，据说暗藏多方势力的密探联络点。', ['江东米酒', '江北细作密信'], ['酒楼打听密报', '采买奇门宝物'], ['sg-command-tent', 'sg-quartermaster', 'sg-wu-manor', 'sg-wolong-hut']],
      ['sg-wu-manor', '柴桑世家别院', 'daily', '江东腹地', 1, 'rumored', null, '乘舟 14 分钟', '曲水流觞、古琴叮咚，江东名门世家正暗中权衡战和两派的利害', '纵横捭阖、拉拢江东世家支援粮草与看穿主和派暗线的权谋舞台。', '柴桑水榭之中，江东名门正在密议赤壁战和之策。', ['世家盟书', '玉佩信物'], ['舌战群儒说服世家', '获取额外军资'], ['sg-jiangxia-town', 'sg-seven-star-altar']],
      ['sg-seven-star-altar', '南屏山七星祭台', 'hub', '南岸高岗', 2, 'rumored', null, '登山 12 分钟', '二十八宿旗帜迎风猎猎，香烟直上九霄，天地气流正悄然逆转', '借东风的千古高台，既可观尽江北铁索连舟，也须严防刺客趁乱破坏祭坛！', '南屏山巅一夜之间筑起了一座神秘的七星法台。', ['东南风令旗', '八卦羽扇'], ['登台观天借东风', '守卫祭坛防刺客'], ['sg-command-tent', 'sg-wu-manor', 'sg-fog-river', 'sg-wolong-hut']],
      ['sg-fog-river', '大雾长江水寨', 'dungeon', '江心迷雾带', 2, 'rumored', null, '行舟 15 分钟', '漫天浓雾伸手不见五指，江北擂鼓齐鸣，万箭如飞蝗般破雾袭来', '【★★ 奇谋副本】重演「草船借箭」名场面！顶住箭雨迷雾全身而退，即可收获十万雕翎箭与巨额威望。', '子夜江面必起弥天大雾，正适合胆大心细之辈泛舟借箭。', ['十万羽箭', '水军令箭'], ['草船借箭破雾', '奇袭江面哨船'], ['sg-shipyard', 'sg-seven-star-altar', 'sg-chain-fleet']],
      ['sg-wulin-camp', '乌林北岸先锋营', 'dungeon', '江北前沿', 3, 'hidden', null, '偷渡 22 分钟', '连营十里灯火如龙，铁骑巡哨络绎不绝，反贼与内奸的密信就藏在偏营', '【★★★ 谍战副本】潜入北岸敌营反间离间、夺取水军名册并揭露己方暗桩。', '细作冒死传回消息：乌林先锋营里锁着一封写有己方内奸代号的密函。', ['反间密函', '青釭剑仿锋'], ['潜入反间离间', '窃取水军名册'], ['sg-fog-river', 'sg-chain-fleet', 'sg-huarong-trail']],
      ['sg-chain-fleet', '赤壁铁索连环船', 'dungeon', '江心主战场', 4, 'hidden', null, '冲锋 25 分钟', '千艘巨舰铁索相连如履平地，东南狂风骤起，火船拖着漫天烈焰直扑中军！', '【★★★★ 决战副本】千古绝唱火烧赤壁！率死士小队乘风纵火、硬撼猛将拦江！', '北岸水军已尽数铁索连环，只待东风一起便可一炬焚尽八十万水师！', ['火攻大胜勋印', '古锭宝刀'], ['乘东风火烧连营', '阵斩敌军水师都督'], ['sg-shipyard', 'sg-fog-river', 'sg-wulin-camp', 'sg-huarong-trail']],
      ['sg-huarong-trail', '华容道泥泞险隘', 'dungeon', '北岸撤退山道', 5, 'hidden', null, '追击 30 分钟', '败军残火映红半边夜空，泥泞狭道尽头，最后的重甲亲卫与幕后内奸摊牌对决', '【★★★★★ 终焉副本】堵截败走残军、彻底清算主忠反内终极身份的宿命一战！', '赤壁烈火之后，唯一通往北方的生路便是那条狭长泥泞的华容小道。', ['传国玉玺线索', '终局胜捷诏'], ['华容道伏击截杀', '忠奸终极摊牌'], ['sg-wulin-camp', 'sg-chain-fleet']],
      ['sg-wolong-hut', '江畔隐士茅庐', 'secret', '南山幽谷', 1, 'hidden', null, '寻访 16 分钟', '修竹掩映茅屋，石桌棋局未终，茶炉犹温，隐世奇才正笑看天下三分', '【★ 隐秘秘境】三顾方可求得绝世锦囊妙计的隐士幽居，得其指点可令后续大战事半功倍。', '听说南屏山后幽谷里隐居着一位能一语道破赤壁胜负的奇人。', ['绝密锦囊', '无双谋略书'], ['手谈一局求妙计', '结交隐世高人'], ['sg-jiangxia-town', 'sg-seven-star-altar']],
      ['sg-post-courier', '八百里快马驿栈', 'daily', '官道东口', 1, 'rumored', null, '策马 10 分钟', '驿马换鞍不停，各路探马飞报如雪片般汇聚于此', '抢先截获四方战报、发出假情报迷惑敌军的快马驿站。', '官道东口设有一座昼夜不歇的军情快马驿栈。', ['加急军报', '假传密令'], ['截获各方探报', '散播疑兵假信'], ['sg-jiangxia-town', 'sg-command-tent']],
    ],
  );
}

function createVegasGambitTemplate() {
  return buildStandardFogTemplate(
    'vegas-gambit', '《霓虹赌船：深海千王之夜》公海邮轮全境图谱', 'vg-casino-atrium',
    '深海霓虹游轮·皇家方舟号', '🃏 德州梭哈 × UNO · 智斗赌船', '驶入公海的十二层鎏金巨轮，霓虹筹码翻飞，每张牌桌后都是心理博弈、秘宝豪赌与千王暗战。',
    [
      ['vg-pc-suite', '贵宾海景套房', 'home', '邮轮十层', 0, 'unlocked', 'pc', '电梯 1 分钟', '落地窗外墨黑海面闪烁船灯，冰桶里沉着未开的香槟与加密筹码箱', '主角下榻的豪华海景套房，可随时回来休整养神、清点筹码并推演对手习惯。', '十层贵宾走廊的主角套房。', ['备用筹码匣', '醒酒咖啡'], ['休整养神', '整理千王情报'], ['vg-casino-atrium', 'vg-ally-cabin', 'vg-sky-lounge']],
      ['vg-ally-cabin', '同伴加密客舱', 'home', '邮轮九层', 0, 'unlocked', null, '电梯 2 分钟', '桌面摊开一副反复洗练的扑克与船体通风蓝图', '同行伙伴秘密联络与藏匿底牌的客舱。', '九层同伴落脚的安静套间。', ['标记牌组', '微型耳麦'], ['对暗号磨合默契', '复盘牌局漏洞'], ['vg-pc-suite', 'vg-casino-atrium', 'vg-deck-promenade']],
      ['vg-casino-atrium', '鎏金中庭主赌场', 'hub', '邮轮六层核心', 0, 'unlocked', null, '起点', '百盏水晶灯照得绿绒牌桌熠熠生辉，筹码清脆碰撞声与惊呼声此起彼伏', '整艘赌船的心脏大厅，德州扑克、UNO 连环局与各大 VIP 秘厅入口尽皆汇集于此。', '灯火通明的六层主赌场大厅。', ['贵宾筹码', '免费香槟'], ['上桌试水赢筹码', '集结牌桌搭档'], ['vg-pc-suite', 'vg-ally-cabin', 'vg-sky-lounge', 'vg-deck-promenade', 'vg-chip-cage', 'vg-uno-lounge']],
      ['vg-sky-lounge', '顶层爵士鸡尾酒吧', 'daily', '邮轮十一层', 0, 'unlocked', null, '电梯 2 分钟', '萨克斯风慵懒流淌，调酒师手腕翻飞间酒液泛出蓝金光彩', '最适合请同伴小酌谈心、顺便套取各位豪客底牌癖好的优雅酒廊。', '俯瞰夜海的顶层爵士酒吧。', ['深海马提尼', '豪客花名册'], ['请同伴小酌谈心', '偷听豪客八卦'], ['vg-pc-suite', 'vg-casino-atrium', 'vg-vip-holdem']],
      ['vg-chip-cage', '金库筹码兑换柜', 'daily', '主赌场东侧', 0, 'unlocked', null, '步行 2 分钟', '防弹玻璃后码放着百万面额黑钻筹码与珍稀抵押奇物', '兑换筹码、淘买豪客典当的稀罕道具与查询船上悬赏榜的金融柜台。', '戒备森严的船上筹码总柜台。', ['黑钻筹码', '典当奇物'], ['购置博弈道具', '兑现牌局红利'], ['vg-casino-atrium', 'vg-uno-lounge', 'vg-auction-hall']],
      ['vg-deck-promenade', '海风甲板长廊', 'daily', '邮轮七层外舷', 0, 'rumored', null, '步行 4 分钟', '咸湿海风吹散大厅燥热，救生艇阴影下常有人私下交易密信', '远离监控死角的露天甲板，最适合秘密交接情报或和同伴吹风定情。', '听说七层外舷甲板的夜风最能让人冷静，也最常藏着暗中交易。', ['密探纸条', '夜视单筒镜'], ['甲板吹风独处', '截获暗中交易'], ['vg-ally-cabin', 'vg-casino-atrium', 'vg-crew-corridor']],
      ['vg-uno-lounge', '霓虹UNO反转狂欢厅', 'hub', '邮轮五层', 1, 'rumored', null, '电梯 3 分钟', '红黄蓝绿霓虹在全息桌面疯狂流转，+4 叠牌声让全场心跳飙升', '主打高燃反转与连锁陷阱的 UNO 特色竞技厅，赢下连胜可获通往黑市拍卖的请柬。', '五层那座尖叫与欢呼声震天的霓虹 UNO 竞技厅。', ['万能转色徽章', '拍卖会请柬'], ['挑战UNO连锁局', '结交鬼才牌手'], ['vg-casino-atrium', 'vg-chip-cage', 'vg-auction-hall', 'vg-underground-pit']],
      ['vg-auction-hall', '午夜暗标拍卖厅', 'daily', '邮轮四层', 2, 'rumored', null, '电梯 4 分钟', '红丝绒幕布下展台升起，宾客举着面具号牌竞逐见不得光的绝世秘宝', '可用赢来的筹码拍下关键道具、船长密钥或对手把柄的奢华暗标厅。', '每到午夜四层宴会厅都会变身只认筹码的秘密拍卖场。', ['老千眼镜', '船长通行磁卡'], ['参与午夜暗标', '拍下制胜奇物'], ['vg-chip-cage', 'vg-uno-lounge', 'vg-vip-holdem']],
      ['vg-vip-holdem', '黑桃VIP德州包厢', 'dungeon', '邮轮十二层', 3, 'rumored', null, '专梯 5 分钟', '雪茄烟雾缭绕，国际财阀与老千宗师一掷千金，眼神如刀刃般交锋', '【★★★ 智斗副本】高额盲注的德州梭哈修罗场！不仅拼牌运，更要靠胆识与心理博弈把对手逼上绝路。', '十二层黑桃包厢门禁极严，传闻每局底池都足以买下一座小岛。', ['黑桃千王徽章', '百万黑筹码'], ['入座德州梭哈局', '识破对手老千手法'], ['vg-sky-lounge', 'vg-auction-hall', 'vg-vault-deck']],
      ['vg-crew-corridor', '底层机房暗道', 'dungeon', '邮轮二层', 2, 'hidden', null, '潜行 8 分钟', '巨大涡轮轰鸣震耳，监控盲区里巡逻着荷枪实弹的赌船打手', '【★★ 潜入副本】绕过安保防线直抵监控中枢与黑账密室的惊险通道。', '船员私下议论底层机房藏着一条直通船主金库的维修暗梯。', ['安保排班表', '信号屏蔽器'], ['潜入机房暗道', '瘫痪监控探头'], ['vg-deck-promenade', 'vg-underground-pit', 'vg-captain-bridge']],
      ['vg-underground-pit', '船底无规则地下牌局', 'dungeon', '邮轮最底层', 4, 'hidden', null, '密梯 10 分钟', '铁网围着一张染血红绒桌，这里赌的不只是筹码，更是自由与秘密', '【★★★★ 高危副本】连赌船安保都不愿插手的亡命牌局，藏着幕后船主不可告人的罪证。', 'UNO 厅的老手压低声音说：船底还有一场输了就下不了船的无规则黑局。', ['地下黑账本', '王牌出千袖箭'], ['硬闯地下赌局', '赢回被扣押人质'], ['vg-uno-lounge', 'vg-crew-corridor', 'vg-vault-deck']],
      ['vg-vault-deck', '深海金库保险层', 'dungeon', '邮轮核心舱', 4, 'hidden', null, '突袭 12 分钟', '三重激光网格守护着纯钛金库大门，里面堆积着整艘船的秘密金银与核心契约', '【★★★★ 劫宝副本】配合黑客与搭档上演教科书级别的赌船金库大劫案！', '传闻赌船正中心藏着一座装满公海黑金与绝密契约的海上金库。', ['赌船产权契约', '稀世海蓝钻'], ['破解激光金库', '智取核心契约'], ['vg-vip-holdem', 'vg-underground-pit', 'vg-captain-bridge']],
      ['vg-captain-bridge', '船主终极千王顶阁', 'dungeon', '邮轮最高舰桥', 5, 'hidden', null, '登顶 15 分钟', '暴雨拍打着三百六十度全景玻璃，掌控整艘赌船的传说千王正微笑着缓缓洗牌', '【★★★★★ 终焉副本】赌上一切底牌、羁绊与智慧的终极 All-In 对决！', '唯有集齐顶层密钥，方能直面整艘深海赌船真正的幕后庄家。', ['深海千王之冠', '全船控制权'], ['终极All-In决战', '彻底掀翻黑庄'], ['vg-crew-corridor', 'vg-vault-deck', 'vg-hidden-bar']],
      ['vg-hidden-bar', '船尾秘密观鲸廊', 'secret', '邮轮船尾隐蔽层', 1, 'hidden', null, '潜行 6 分钟', '没有喧嚣与筹码，只有月光下的尾流白浪与偶尔跃出海面的荧光鲸影', '【★ 隐秘秘境】前任千王留下的隐蔽逃生艇与秘密保险箱也藏于此地，亦是浪漫独处的绝佳角落。', '老调酒师说船尾救生门后藏着一处只有传奇赢家才知道的观鲸密廊。', ['逃生快艇钥匙', '前任千王手记'], ['共赏夜海鲸影', '备好完美退路'], ['vg-deck-promenade', 'vg-captain-bridge']],
    ],
  );
}

function createTycoonArchipelagoTemplate() {
  return buildStandardFogTemplate(
    'tycoon-archipelago', '《黄金航路：翡翠群岛大亨》大富翁×卡坦岛全境图谱', 'ta-port-plaza',
    '翡翠群岛黄金海域', '🏝️ 大富翁 × 卡坦岛 · 航海商战', '十二座风貌各异的翡翠岛屿星罗棋布，低买高卖地产资源、组建商船舰队，顺便破解远海海盗与失落宝岛之谜。',
    [
      ['ta-pc-villa', '商行海景庄园', 'home', '翡翠主岛', 0, 'unlocked', 'pc', '步行 3 分钟', '白色回廊绕着热带棕榈与喷泉，书房挂着群岛地产契约与航线图', '主角在翡翠主岛的私人商行府邸，可安心休整、核算每日地产租金与筹划扩张。', '主角麾下的海景庄园。', ['地产地契', '冰镇椰汁'], ['庄园休整回血', '清算商行账目'], ['ta-port-plaza', 'ta-ally-lodge', 'ta-exchange']],
      ['ta-ally-lodge', '航海伙伴公馆', 'home', '主岛棕榈街', 0, 'unlocked', null, '步行 4 分钟', '露台挂满各国航海旗帜，桌上摊着珍稀香料样品与六边形资源盘', '商业合伙人与护航伙伴落脚的温馨公馆。', '合伙人们的棕榈公馆。', ['航海日志', '香料礼盒'], ['与合伙人商议并购', '共进海鲜晚宴'], ['ta-pc-villa', 'ta-port-plaza', 'ta-shipyard']],
      ['ta-port-plaza', '翡翠总港黄金广场', 'hub', '翡翠主岛核心', 0, 'unlocked', null, '起点', '百帆林立、钟楼报时，各国商船卸下丝绸瓷器与璀璨宝石', '翡翠群岛最繁华的商业枢纽，地产拍卖、资源换汇与出海远航皆从这里起锚。', '黄金航路的总港广场。', ['航海通行证', '商业周报'], ['启航巡视群岛', '集结护航舰队'], ['ta-pc-villa', 'ta-ally-lodge', 'ta-exchange', 'ta-shipyard', 'ta-timber-isle', 'ta-spice-bazaar']],
      ['ta-exchange', '卡坦资源交易所', 'daily', '总港金融街', 0, 'unlocked', null, '步行 4 分钟', '木牌行情翻飞，木材、砖石、小麦、矿石与羊绒价格实时起伏', '低买高卖五大地块资源、抢购黄金地段地契与套利致富的核心交易大厅。', '行情瞬息万变的资源与地产交易所。', ['木材地契', '矿石期货', '双倍租金卡'], ['倒卖卡坦资源', '竞拍黄金地产'], ['ta-pc-villa', 'ta-port-plaza', 'ta-spice-bazaar']],
      ['ta-shipyard', '皇家大帆船坞', 'daily', '总港东坞', 0, 'unlocked', null, '步行 5 分钟', '松木与桐油香气扑鼻，三桅快船正加装青铜火炮与超大货舱', '升级商船载货量、加装护航火炮与招募水手的造船圣地。', '总港东侧的巨型帆船工坊。', ['快船帆布', '护航青铜炮'], ['升级旗舰装备', '采买航海补给'], ['ta-ally-lodge', 'ta-port-plaza', 'ta-timber-isle', 'ta-coral-atoll']],
      ['ta-timber-isle', '翠林伐木岛', 'daily', '北翼航线', 1, 'rumored', null, '航行 10 分钟', '参天红木遮云蔽日，水车锯木厂日夜轰鸣，盛产顶级船材', '掌控木材与小麦供应链的富饶岛屿，尽早买下码头便可源源收租。', '北翼航线的翠林岛盛产全海域最紧俏的造船红木。', ['顶级红木', '丰收麦袋'], ['收购木材码头', '视察林场收益'], ['ta-port-plaza', 'ta-shipyard', 'ta-ore-volcano']],
      ['ta-spice-bazaar', '香料玫瑰湾', 'daily', '西翼航线', 1, 'rumored', null, '航行 12 分钟', '彩色帐篷沿阶梯铺向碧海，肉桂、藏红花与丝绸香飘十里', '群岛利润最高的奢侈品贸易港，也是请同伴挑选异域礼物的好去处。', '西翼玫瑰湾的香料集市号称一船货就能翻十倍本金。', ['黄金藏红花', '异域丝巾'], ['倒卖珍稀香料', '请同伴逛异域市集'], ['ta-port-plaza', 'ta-exchange', 'ta-tycoon-club', 'ta-pirate-cove']],
      ['ta-tycoon-club', '金锚大亨俱乐部', 'hub', '明珠度假岛', 1, 'rumored', null, '航行 15 分钟', '大理石露台俯瞰白沙滩，群岛商业巨头们摇晃香槟密谋垄断航线', '获取商战内幕、发起地产并购谈判或与劲敌财团交锋的名利场。', '只有资产过人的商界名流才能获邀踏入明珠岛的金锚俱乐部。', ['商会金卡', '并购密约'], ['与巨头商战博弈', '打探绝密航道'], ['ta-spice-bazaar', 'ta-coral-atoll', 'ta-kraken-strait']],
      ['ta-ore-volcano', '赤铁矿火山岛', 'dungeon', '东北航线', 2, 'rumored', null, '航行 18 分钟', '黑烟轻袅，矿脉深处嵌满熠熠生辉的秘银铁矿，却有熔岩巨蜥盘踞', '【★★ 资源副本】清剿矿道火蜥即可独占全群岛最肥沃的矿石地块，日进斗金！', '东北火山岛富含高纯度矿石，但商队频频遭熔岩怪兽阻拦。', ['高纯度矿石', '火山地契'], ['开辟赤铁矿脉', '击退熔岩兽'], ['ta-timber-isle', 'ta-kraken-strait']],
      ['ta-coral-atoll', '珍珠沉船环礁', 'dungeon', '东南航线', 2, 'rumored', null, '航行 18 分钟', '碧蓝环礁暗藏锋利暗礁，几艘满载金砖的古代宝船半露水面', '【★★ 寻宝副本】险象环生的暗礁航道，成功打捞沉船箱可直接暴富翻盘。', '老水手酒后透露，东南环礁底下躺着三艘上世纪的运金宝船。', ['古代金砖', '南洋黑珍珠'], ['打捞沉船宝藏', '规避暗礁漩涡'], ['ta-shipyard', 'ta-tycoon-club', 'ta-atlantis-reef']],
      ['ta-pirate-cove', '红胡子海盗暗湾', 'dungeon', '西海迷雾岛', 3, 'hidden', null, '航行 24 分钟', '骷髅旗猎猎作响，峭壁洞口隐匿着专劫黄金商船的武装海盗舰队', '【★★★ 海战副本】直捣海盗老巢夺回垄断航路，让整片西海商路从此畅通无阻！', '香料湾商人们苦不堪言，西海迷雾背后藏着一伙神出鬼没的海盗王舰队。', ['海盗王藏宝图', '掠夺金库'], ['炮击海盗暗湾', '单挑红胡子船长'], ['ta-spice-bazaar', 'ta-kraken-strait', 'ta-golden-el-dorado']],
      ['ta-kraken-strait', '海怪风暴海峡', 'dungeon', '深海险道', 4, 'hidden', null, '航行 28 分钟', '乌云翻卷雷电交加，百丈深海巨章鱼的触须正死死缠住通往黄金岛的唯一航道', '【★★★★ 决战副本】突破深海巨怪与竞争对手重炮舰队的双重封锁！', '想称霸整片黄金航路，就必须闯过令所有大亨闻风丧胆的风暴海峡。', ['海怪触须战利品', '霸主航路令'], ['轰退深海巨怪', '冲破商业封锁'], ['ta-tycoon-club', 'ta-ore-volcano', 'ta-pirate-cove', 'ta-golden-el-dorado']],
      ['ta-golden-el-dorado', '失落黄金帝国岛', 'dungeon', '海域尽头', 5, 'hidden', null, '远征 35 分钟', '黄金金字塔在落日下绽放万丈光辉，古老机关守卫着足以买下整个世界的传说宝库', '【★★★★★ 终焉副本】登上群岛首富王座与解开古代黄金航路终极之谜的荣耀圣地！', '集齐藏宝图与商会航线，就能定位传说中漂浮在海尽头的黄金帝国岛。', ['黄金帝国王冠', '首富垄断总契'], ['破解黄金神庙', '加冕黄金航路大亨'], ['ta-pirate-cove', 'ta-kraken-strait', 'ta-atlantis-reef']],
      ['ta-atlantis-reef', '翡翠海神秘境湾', 'secret', '环礁隐秘水洞', 2, 'hidden', null, '潜航 20 分钟', '翡翠色发光海藻映亮古代海神祭坛，风平浪静如世外桃源', '【★★ 隐秘秘境】可获「永不触礁」海神赐福与绝版稀世明珠的秘密海湾。', '传闻珍珠环礁的暗洞尽头藏着一座受海神庇佑的翡翠秘湾。', ['海神顺风螺', '绝世翡翠珠'], ['领取海神赐福', '私藏绝世珍宝'], ['ta-coral-atoll', 'ta-golden-el-dorado']],
    ],
  );
}

/**
 * 通用自适应 14 节点非线性迷雾大世界生成器（覆盖任意 AI 锻造世界或补充细分题材）。
 */
function createAdaptiveWorldTemplate(genreKey, worldTitle, flavor = {}) {
  const f = {
    prefix: flavor.prefix || slugifyId(genreKey || 'world', 'wd'),
    realmName: flavor.realmName || `${worldTitle}全域`,
    realmBadge: flavor.realmBadge || '🗺️ 非线性探索大世界',
    realmDesc: flavor.realmDesc || `围绕「${worldTitle}」展开的非线性立体探索版图，涵括居所、日常街市、核心枢纽、多星级副本与隐藏秘境。`,
    homeName: flavor.homeName || '主角安全居所',
    allyHomeName: flavor.allyHomeName || '同伴落脚住处',
    hubName: flavor.hubName || '核心集散广场',
    daily1Name: flavor.daily1Name || '烟火酒馆/食肆',
    daily2Name: flavor.daily2Name || '奇货补给商坊',
    daily3Name: flavor.daily3Name || '旧档案阅览阁',
    daily4Name: flavor.daily4Name || '暗巷情报茶肆',
    hub2Name: flavor.hub2Name || '外围要道哨站',
    dun1Name: flavor.dun1Name || '外围异变废区',
    dun2Name: flavor.dun2Name || '幽暗密道据点',
    dun3Name: flavor.dun3Name || '高危禁区深渊',
    dun4Name: flavor.dun4Name || '幕后势力核心殿',
    dun5Name: flavor.dun5Name || '终焉宿命圣坛',
    secretName: flavor.secretName || '失落隐秘秘境',
  };
  const p = f.prefix;
  return buildStandardFogTemplate(
    genreKey || 'custom-world',
    `${worldTitle}全境文本图谱`,
    `${p}-hub-main`,
    f.realmName,
    f.realmBadge,
    f.realmDesc,
    [
      [`${p}-home-pc`, f.homeName, 'home', '安全内区', 0, 'unlocked', 'pc', '步行 3 分钟', '灯火安稳，隔绝外界喧嚣与窥伺', '主角的私人落脚居所，可随时回来安心休整回满气血精力，并梳理冒险线索。', '属于主角的私密安全屋。', ['随身补给', '旅途手札'], ['安心休整回血', '复盘今日收获'], [`${p}-hub-main`, `${p}-home-ally`, `${p}-daily-inn`]],
      [`${p}-home-ally`, f.allyHomeName, 'home', '安全内区', 0, 'unlocked', null, '步行 4 分钟', '窗前留着一盏温暖守候的小灯，室内井然有序', '同行伙伴们日常休整与整理行囊的住处，常可登门寒暄拉近羁绊。', '同伴们的落脚住处。', ['伙伴便签', '维护工具'], ['探望同伴叙旧', '商议冒险计划'], [`${p}-home-pc`, `${p}-hub-main`, `${p}-daily-shop`]],
      [`${p}-hub-main`, f.hubName, 'hub', '核心中心区', 0, 'unlocked', null, '起点', '人来人往、旌旗与灯火交映，多条要道由此向四面八方延展', '整片世界最核心的枢纽与出发点，汇聚各方委托、风声传闻与远征同伴。', '四通八达的核心集散枢纽。', ['区域路引', '委托布告'], ['集结远征队伍', '打听各方动向'], [`${p}-home-pc`, `${p}-home-ally`, `${p}-daily-inn`, `${p}-daily-shop`, `${p}-daily-archive`, `${p}-hub-outpost`]],
      [`${p}-daily-inn`, f.daily1Name, 'daily', '市井生活区', 0, 'unlocked', null, '步行 5 分钟', '热气腾腾的美食与欢声笑语交织，是最能卸下防备的地方', '充满烟火气的日常聚餐与社交去处，花一点经费请同伴小聚往往能收获惊喜互动。', '热闹温馨的日常食肆。', ['招牌美食', '街头传闻'], ['请同伴小聚加好感', '倾听邻桌风声'], [`${p}-home-pc`, `${p}-hub-main`, `${p}-daily-alley`]],
      [`${p}-daily-shop`, f.daily2Name, 'daily', '商业街区', 0, 'unlocked', null, '步行 6 分钟', '货架琳琅满目，从实用补给到罕见奇物一应俱全', '补充消耗品、升级装备与淘换隐藏地图线索的商业补给坊。', '门庭若市的奇货补给商坊。', ['特制补给', '装备组件', '区域传闻图'], ['采买实用装备', '打探周边秘闻'], [`${p}-home-ally`, `${p}-hub-main`, `${p}-daily-archive`, `${p}-dun-1`]],
      [`${p}-daily-archive`, f.daily3Name, 'daily', '旧城文史区', 1, 'rumored', null, '步行 8 分钟', '典籍档案散发淡淡墨香，尘封卷宗里藏着往昔真相', '可供细细查证世界观隐情、角色过往与禁区弱点的资料圣地。', `传闻「${f.daily3Name}」藏有破解这片世界核心谜团的珍贵旧档。`, ['旧档残卷', '禁区结构图'], ['翻查尘封档案', '考证关键线索'], [`${p}-hub-main`, `${p}-daily-shop`, `${p}-dun-2`, `${p}-secret`]],
      [`${p}-daily-alley`, f.daily4Name, 'daily', '旧街暗巷', 1, 'rumored', null, '步行 10 分钟', '灯影朦胧，三教九流在此低声交换见不得光的秘密', '灰色地带的情报集散点，只要出得起价码或有足够手腕便能挖出深层秘密。', `有人提起旧街深处的「${f.daily4Name}」暗藏高价值秘密情报。`, ['密探线报', '黑市奇物'], ['打听绝密情报', '灰色淘货'], [`${p}-daily-inn`, `${p}-hub-outpost`, `${p}-dun-2`]],
      [`${p}-hub-outpost`, f.hub2Name, 'hub', '外围边界线', 1, 'rumored', null, '行程 12 分钟', '风声渐紧，远方危险禁区的轮廓在迷雾中若隐若现', '连接安全腹地与外围高危禁区的最前沿哨站。', `出城外围的「${f.hub2Name}」是深入危险禁区前最后的补给站。`, ['哨站路标', '应急火把'], ['侦察前线局势', '整备出征'], [`${p}-hub-main`, `${p}-daily-alley`, `${p}-dun-1`, `${p}-dun-3`]],
      [`${p}-dun-1`, f.dun1Name, 'dungeon', '外围险境', 2, 'rumored', null, '行程 16 分钟', '残破痕迹随处可见，游荡的敌对爪牙正警惕巡逻', '【★★ 探索副本】适合初次磨合远征小队的险境，击破守敌可夺得实用战利品与深处线索。', `商旅频繁在「${f.dun1Name}」遭遇不明威胁，悬赏不菲。`, ['战利品匣', '敌方徽记'], ['清剿外围威胁', '搜刮遗落补给'], [`${p}-daily-shop`, `${p}-hub-outpost`, `${p}-dun-3`]],
      [`${p}-dun-2`, f.dun2Name, 'dungeon', '地下暗区', 3, 'hidden', null, '潜行 20 分钟', '通道幽深曲折，机关陷阱与伏兵交错，空气凝重压抑', '【★★★ 进阶副本】藏匿着关键反派证据与珍贵秘宝的地下据点，切忌孤身冒进。', `档案与线报不约而同指向「${f.dun2Name}」的隐秘据点。`, ['机密证据', '精良奇物'], ['潜入侦破据点', '缴获核心证物'], [`${p}-daily-archive`, `${p}-daily-alley`, `${p}-dun-4`]],
      [`${p}-dun-3`, f.dun3Name, 'dungeon', '核心禁区', 3, 'hidden', null, '深入 24 分钟', '异象能量翻涌不息，强悍精英镇守着通往终局的必经之路', '【★★★ 高危副本】危机与丰厚奇遇并存的深层探索区，需靠小队协同破局。', `外围哨站记录显示，「${f.dun3Name}」近期异动频频。`, ['高阶能源核', '稀有秘典'], ['挑战精英守卫', '突破禁区封锁'], [`${p}-hub-outpost`, `${p}-dun-1`, `${p}-dun-4`, `${p}-secret`]],
      [`${p}-dun-4`, f.dun4Name, 'dungeon', '敌方腹地', 4, 'hidden', null, '强攻 28 分钟', '防卫森严、杀机四伏，幕后势力的主力干将严阵以待', '【★★★★ 决战前哨】粉碎敌方核心阴谋、直逼最终真相的高难度据点。', `深入调查后终于锁定了幕后势力的中枢——「${f.dun4Name}」。`, ['核心密钥', '史诗武装'], ['直捣敌方中枢', '击溃主力干将'], [`${p}-dun-2`, `${p}-dun-3`, `${p}-dun-5`]],
      [`${p}-dun-5`, f.dun5Name, 'dungeon', '世界尽头禁域', 5, 'hidden', null, '决战远征', '天地变色，所有伏笔与命运因果都在此地彻底交汇', '【★★★★★ 终焉副本】直面终极大 Boss 与改写世界结局的最终舞台！', `所有线索最终指向传说中的终极禁域——「${f.dun5Name}」。`, ['终局圣物', '命运冠冕'], ['终极宿命决战', '定鼎世界结局'], [`${p}-dun-4`, `${p}-secret`]],
      [`${p}-secret`, f.secretName, 'secret', '隐秘夹缝', 2, 'hidden', null, '寻径 18 分钟', '远离尘嚣与战火的奇异绝景，隐约封存着失落时代的慷慨馈赠', '【★★ 隐秘秘境】唯有细心探索与解开谜题的冒险者才能踏入的隐藏宝地。', `古老传闻提及一处名为「${f.secretName}」的隐秘去处，至今罕有人迹。`, ['失落秘宝', '隐藏祝福'], ['探索隐秘奇遇', '领取隐藏馈赠'], [`${p}-daily-archive`, `${p}-dun-3`, `${p}-dun-5`]],
    ],
  );
}

/**
 * 细分题材专属风味配置，让 28 套内置剧本中的每一套都拥有量身定制的 14 节点地名体系！
 */
const EXTRA_PRESET_FLAVORS = Object.freeze({
  'clocktower-cathedral': { base: 'blood-moon-werewolf' },
  'manor-mystery': { base: 'blood-moon-werewolf' },
  'cthulhu-1928': {
    prefix: 'coc', realmName: '雾港 1928 调查辖区', realmBadge: '🐙 克苏鲁悬疑 · 雾港旧案',
    homeName: '旧报馆宿舍阁楼', allyHomeName: '调查员安全公寓', hubName: '雾港旧报馆大厅',
    daily1Name: '港口煤油小酒馆', daily2Name: '旧书古董典当行', daily3Name: '密大雾港分馆档案室',
    daily4Name: '码头工人地下茶社', hub2Name: '迷雾灯塔栈桥', dun1Name: '弃船造船厂',
    dun2Name: '圣马可疯人院旧翼', dun3Name: '潮汐渔村祭祠', dun4Name: '黑石教团地下堂',
    dun5Name: '深海拉莱耶倒影礁', secretName: '禁书密藏阁楼',
  },
  'sword-sect': {
    prefix: 'sw', realmName: '天渊剑冢百宗域', realmBadge: '⚔️ 玄幻问道 · 百宗论剑',
    homeName: '问剑峰弟子竹居', allyHomeName: '客卿剑修小院', hubName: '天渊论剑白玉广场',
    daily1Name: '剑泉酒肆', daily2Name: '万剑阁兵甲坊', daily3Name: '藏剑古碑林',
    daily4Name: '散修黑剑市', hub2Name: '断云剑桥', dun1Name: '外渊锈剑谷',
    dun2Name: '残魂剑傀阵', dun3Name: '焚天剑炉废殿', dun4Name: '魔剑宗暗殿',
    dun5Name: '天渊太古剑冢核心', secretName: '洗剑寒潭秘洞',
  },
  'campus-occult': {
    prefix: 'co', realmName: '樱陵学园七大不可思议全境', realmBadge: '🔮 校园奇幻 · 放课后怪谈',
    homeName: '主角学生公寓', allyHomeName: '部员常驻合租屋', hubName: '第七异常调查部活动室',
    daily1Name: '放课后可丽饼甜品屋', daily2Name: '校前旧书与占卜屋', daily3Name: '旧校舍资料室',
    daily4Name: '商店街复古电玩城', hub2Name: '黄昏天台走廊', dun1Name: '午夜音乐教室',
    dun2Name: '镜像生物实验室', dun3Name: '无限循环旧楼梯', dun4Name: '红雾旧泳池底',
    dun5Name: '黄昏时钟塔表里夹缝', secretName: '旧校舍秘密花房',
  },
  'palace-intrigue': {
    prefix: 'pi', realmName: '大昭皇城朱雀长街全境', realmBadge: '🏯 朝堂权谋 · 暗卫风云',
    homeName: '暗卫府私宅院', allyHomeName: '世家盟友偏院', hubName: '朱雀长街御前广场',
    daily1Name: '醉仙楼雅间', daily2Name: '西市奇珍古玩行', daily3Name: '翰林院密档阁',
    daily4Name: '暗市青衣茶坊', hub2Name: '宣武门暗哨', dun1Name: '城郊私兵别庄',
    dun2Name: '宗人府幽暗诏狱', dun3Name: '废后冷宫秘殿', dun4Name: '权臣府邸密室',
    dun5Name: '紫宸宫夜变金銮殿', secretName: '御花园前朝地窖',
  },
  'tang-detective': {
    prefix: 'td', realmName: '盛唐长安一百零八坊图谱', realmBadge: '🏮 历史奇案 · 长安夜未央',
    homeName: '大理寺评事小院', allyHomeName: '同僚书院客舍', hubName: '大理寺正堂公衙',
    daily1Name: '西市胡姬酒肆', daily2Name: '东市百工药铺', daily3Name: '秘阁旧卷宗室',
    daily4Name: '平康坊听曲茶楼', hub2Name: '朱雀大街金吾哨', dun1Name: '城西鬼市暗窖',
    dun2Name: '大慈恩寺诡异地宫', dun3Name: '终南山废弃道观', dun4Name: '不良人秘窟',
    dun5Name: '大明宫上元灯会暗局', secretName: '曲江池畔隐士画舫',
  },
  'steampunk-airship': {
    prefix: 'st', realmName: '发条雾都与以太云航图谱', realmBadge: '⚙️ 蒸汽朋克 · 以太飞艇',
    homeName: '飞艇船长机械舱', allyHomeName: '领航员钟表阁楼', hubName: '雾都中央飞艇总港',
    daily1Name: '铜烟囱热麦酒馆', daily2Name: '以太发明家工坊', daily3Name: '皇家机械学院图书馆',
    daily4Name: '下水道发条黑市', hub2Name: '云海灯塔锚泊站', dun1Name: '失控蒸汽纺织厂',
    dun2Name: '空贼云礁浮岛', dun3Name: '古老发条巨钟内部', dun4Name: '公爵空中钢铁要塞',
    dun5Name: '以太风暴云顶反应核', secretName: '悬浮星象温室',
  },
  'monster-tamer': {
    prefix: 'mt', realmName: '苍穹浮空群岛驯兽图谱', realmBadge: '🦊 幻兽御兽 · 契约训练师',
    homeName: '训练师树屋基地', allyHomeName: '伙伴幻兽牧场', hubName: '苍穹联盟中心广场',
    daily1Name: '树果能量烘焙屋', daily2Name: '契约晶球补给店', daily3Name: '幻兽生态研究所',
    daily4Name: '流浪训练师营火', hub2Name: '浮空索道中转站', dun1Name: '雷鸣风车草原',
    dun2Name: '晶石萤火洞窟', dun3Name: '熔岩龙栖火山口', dun4Name: '暗影猎团浮空基地',
    dun5Name: '苍穹神兽圣殿之巅', secretName: '彩虹幻兽秘泉谷',
  },
  'ark-royale': {
    prefix: 'ar', realmName: '灰烬方舟十二区生存图谱', realmBadge: '🎯 阵营大逃杀 · 十二人困兽局',
    homeName: '隐蔽通风避难室', allyHomeName: '临时同盟安全隔间', hubName: '方舟中央监控大厅',
    daily1Name: '生态水培餐吧', daily2Name: '自动配给物资站', daily3Name: '方舟乘客档案室',
    daily4Name: '底层管道暗交易点', hub2Name: '跨区气闸枢纽', dun1Name: '失压医疗舱段',
    dun2Name: '停电冷藏货舱', dun3Name: '猎杀者伏击兵器库', dun4Name: '毒雾蔓延反应堆层',
    dun5Name: '方舟救生艇最终闸门', secretName: '船长隐藏观察暗室',
  },
  'villain-rewrite': {
    prefix: 'vr', realmName: '圣辉王都与破灭旗标图谱', realmBadge: '👑 穿书逆袭 · 拔除破灭旗标',
    homeName: '公爵千金/反派别院', allyHomeName: '心腹护卫庭院', hubName: '圣辉魔法学园广场',
    daily1Name: '玫瑰庄园下午茶亭', daily2Name: '王都礼服与秘宝街', daily3Name: '皇家禁书阅览厅',
    daily4Name: '暗巷消息掮客馆', hub2Name: '王城马车大道', dun1Name: '原作断罪茶会花园',
    dun2Name: '边境魔兽暴走林', dun3Name: '陷害阴谋地下酒窖', dun4Name: '王宫审判大圣堂',
    dun5Name: '终章灭世魔神祭坛', secretName: '月光玫瑰秘密花房',
  },
});

export const GENRE_WORLD_TEMPLATES = Object.freeze({
  'yunjin-wenjian': createYunjinTemplate,
  'infinite-station': createInfiniteStationTemplate,
  'space-opera': createSpaceOperaTemplate,
  'spire-labyrinth': createSpireLabyrinthTemplate,
  'eerie-revival': createEerieRevivalTemplate,
  'doomsday-train': createDoomsdayTrainTemplate,
  'xianxia-farming': createXianxiaFarmingTemplate,
  'cozy-retirement': createCozyRetirementTemplate,
  'urban-romance': createUrbanRomanceTemplate,
  'cyberpunk-edge': createCyberpunkEdgeTemplate,
  'fantasy-dungeon': createFantasyDungeonTemplate,
  'wuxia-inn': createWuxiaInnTemplate,
  'blood-moon-werewolf': createWerewolfCastleTemplate,
  'avalon-roundtable': createAvalonRoundtableTemplate,
  'sanguo-stratagem': createSanguoStratagemTemplate,
  'vegas-gambit': createVegasGambitTemplate,
  'tycoon-archipelago': createTycoonArchipelagoTemplate,
});

/* -------------------------------------------------------------------------- */
/* 4. 题材识别、地图生成与状态水合（buildWorldMapForGenre / ensureWorldMap）    */
/* -------------------------------------------------------------------------- */

export function inferGenreKey(state) {
  if (!state || typeof state !== 'object') return 'yunjin-wenjian';
  const presetId = cleanStr(
    (state.campaign && (state.campaign.presetId || state.campaign.id))
      || (state.worldFramework && state.worldFramework.id)
      || '',
    '',
    80,
  ).toLowerCase();

  if (GENRE_WORLD_TEMPLATES[presetId] || EXTRA_PRESET_FLAVORS[presetId]) return presetId;
  for (const key of Object.keys(GENRE_WORLD_TEMPLATES)) {
    if (presetId.includes(key)) return key;
  }
  for (const key of Object.keys(EXTRA_PRESET_FLAVORS)) {
    if (presetId.includes(key)) return key;
  }

  const haystack = [
    state.campaign && state.campaign.title,
    state.campaign && state.campaign.genreTag,
    state.campaign && state.campaign.subtitle,
    state.worldFramework && state.worldFramework.title,
    state.worldFramework && state.worldFramework.genre,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();

  if (/云津|问剑|藏锋社|无字剑谱|剑谱.*空白|空白.*剑谱|失物仓库|听雨剑/.test(haystack)) return 'yunjin-wenjian';
  if (/无限流|主神|轮回站/.test(haystack)) return 'infinite-station';
  if (/星际|远航|星海|太空|space/.test(haystack)) return 'space-opera';
  if (/尖塔|杀戮|无尽高塔|圣遗物|spire/.test(haystack)) return 'spire-labyrinth';
  if (/诡异|红月|守夜|怪谈/.test(haystack)) return 'eerie-revival';
  if (/末世|凛冬|列车|丧尸|废土/.test(haystack)) return 'doomsday-train';
  if (/种田|灵谷|长生田|修仙/.test(haystack)) return 'xianxia-farming';
  if (/田园|养老|邮局|海岛|退休/.test(haystack)) return 'cozy-retirement';
  if (/都市|恋爱|合租|星光/.test(haystack)) return 'urban-romance';
  if (/赛博|朋克|义体|夜城|霓虹义体/.test(haystack)) return 'cyberpunk-edge';
  if (/西幻|龙骨|酒馆|灰烬王冠|地下城/.test(haystack)) return 'fantasy-dungeon';
  if (/武侠|江湖|客栈|塞外/.test(haystack)) return 'wuxia-inn';
  if (/狼人|血月|钟楼|血染|山庄/.test(haystack)) return 'blood-moon-werewolf';
  if (/阿瓦隆|亚瑟|圆桌|圣杯|avalon/.test(haystack)) return 'avalon-roundtable';
  if (/三国|赤壁|锦囊|主忠反内|sanguo/.test(haystack)) return 'sanguo-stratagem';
  if (/赌船|德州|梭哈|uno|千王|vegas/.test(haystack)) return 'vegas-gambit';
  if (/大富翁|卡坦|群岛|大亨|黄金航路|tycoon/.test(haystack)) return 'tycoon-archipelago';
  if (/克苏鲁|雾港|1928|cthulhu/.test(haystack)) return 'cthulhu-1928';
  if (/剑冢|百宗|玄幻/.test(haystack)) return 'sword-sect';
  if (/校园|异常调查|放课后/.test(haystack)) return 'campus-occult';
  if (/朝堂|权谋|暗卫|朱雀/.test(haystack)) return 'palace-intrigue';
  if (/长安|盛唐|探案/.test(haystack)) return 'tang-detective';
  if (/蒸汽|飞艇|发条/.test(haystack)) return 'steampunk-airship';
  if (/御兽|幻兽|训练师/.test(haystack)) return 'monster-tamer';
  if (/大逃杀|方舟|困兽/.test(haystack)) return 'ark-royale';
  if (/穿书|逆袭|旗标|反派/.test(haystack)) return 'villain-rewrite';

  return 'custom-world';
}

function recomputeExplorationStats(worldMap) {
  const locs = Array.isArray(worldMap && worldMap.locations) ? worldMap.locations : [];
  let unlockedCount = 0;
  let rumoredCount = 0;
  let hiddenCount = 0;
  for (const loc of locs) {
    if (!loc) continue;
    if (loc.fogState === 'unlocked' || loc.discovered === true) {
      loc.fogState = 'unlocked';
      loc.discovered = true;
      unlockedCount += 1;
    } else if (loc.fogState === 'hidden') {
      loc.discovered = false;
      hiddenCount += 1;
    } else {
      loc.fogState = 'rumored';
      loc.discovered = false;
      rumoredCount += 1;
    }
  }
  const totalCount = locs.length;
  const percent = totalCount > 0 ? Math.round((unlockedCount / totalCount) * 100) : 0;
  worldMap.explorationStats = {
    unlockedCount,
    rumoredCount,
    hiddenCount,
    totalCount,
    percent,
  };
  return worldMap.explorationStats;
}

function ensureBidirectionalLinks(locations) {
  const byId = new Map(locations.map((l) => [l.id, l]));
  for (const loc of locations) {
    loc.connectedIds = Array.from(
      new Set((loc.connectedIds || []).filter((id) => id !== loc.id && byId.has(id))),
    );
  }
  for (const loc of locations) {
    for (const cid of loc.connectedIds) {
      const target = byId.get(cid);
      if (target && !target.connectedIds.includes(loc.id)) {
        target.connectedIds.push(loc.id);
      }
    }
  }
}

function assignHomesAndLocations(worldMap, state) {
  const pcId = getPcId(state);
  const locs = worldMap.locations || [];
  if (locs.length === 0) return;

  const homeLocs = locs.filter((l) => l.zoneType === 'home');
  const hubLocs = locs.filter((l) => l.zoneType === 'hub');
  const unlockedLocs = locs.filter((l) => l.fogState === 'unlocked');

  const pcHome =
    homeLocs.find((l) => l.ownerActorId === pcId || l.ownerActorId === 'pc')
    || homeLocs[0]
    || unlockedLocs[0]
    || locs[0];

  const defaultAllyHome = homeLocs.find((l) => l.id !== pcHome.id) || hubLocs[0] || pcHome;
  const startLoc =
    locs.find((l) => l.id === worldMap.currentLocationId)
    || unlockedLocs.find((l) => l.zoneType === 'hub')
    || unlockedLocs[0]
    || locs[0];

  worldMap.currentLocationId = startLoc.id;
  if (startLoc.realmId) worldMap.currentRealmId = startLoc.realmId;

  if (!worldMap.actorHomes || typeof worldMap.actorHomes !== 'object') {
    worldMap.actorHomes = {};
  }
  if (!worldMap.actorLocations || typeof worldMap.actorLocations !== 'object') {
    worldMap.actorLocations = {};
  }

  if (!worldMap.actorHomes[pcId] || !locs.some((l) => l.id === worldMap.actorHomes[pcId])) {
    worldMap.actorHomes[pcId] = pcHome.id;
  }
  if (pcId !== 'pc') worldMap.actorHomes.pc = worldMap.actorHomes[pcId];

  if (!worldMap.actorLocations[pcId] || !locs.some((l) => l.id === worldMap.actorLocations[pcId])) {
    worldMap.actorLocations[pcId] = startLoc.id;
  }
  if (pcId !== 'pc') worldMap.actorLocations.pc = worldMap.actorLocations[pcId];

  const party = getActiveParty(state);
  party.forEach((member, idx) => {
    const aid = member.id || member.name;
    if (!aid) return;
    if (!worldMap.actorHomes[aid] || !locs.some((l) => l.id === worldMap.actorHomes[aid])) {
      const owned = locs.find((l) => l.ownerActorId && (l.ownerActorId === aid || l.ownerActorId === member.name));
      if (owned) {
        worldMap.actorHomes[aid] = owned.id;
      } else {
        const pool = homeLocs.filter((l) => l.id !== pcHome.id);
        worldMap.actorHomes[aid] = pool.length > 0 ? pool[idx % pool.length].id : defaultAllyHome.id;
      }
    }
    if (!worldMap.actorLocations[aid] || !locs.some((l) => l.id === worldMap.actorLocations[aid])) {
      // 默认开局同伴在主角当前出发枢纽集合（若已有分队则按各自住处/枢纽放置）
      worldMap.actorLocations[aid] = startLoc.id;
    }
  });
}

/**
 * 为任意题材/存档构建完整的 14–16 节点非线性文本大世界地图对象。
 */
export function buildWorldMapForGenre(state = {}, customLocations = null, options = {}) {
  const genreKey = cleanStr(options.genreKey, inferGenreKey(state), 80);
  const worldTitle = cleanStr(
    (state && state.campaign && state.campaign.title)
      || (state && state.worldFramework && state.worldFramework.title)
      || '未知冒险世界',
    '冒险大世界',
    100,
  );

  let template;
  if (GENRE_WORLD_TEMPLATES[genreKey]) {
    template = GENRE_WORLD_TEMPLATES[genreKey]();
  } else if (EXTRA_PRESET_FLAVORS[genreKey]) {
    const fl = EXTRA_PRESET_FLAVORS[genreKey];
    if (fl.base && GENRE_WORLD_TEMPLATES[fl.base]) {
      template = GENRE_WORLD_TEMPLATES[fl.base]();
      template.genreKey = genreKey;
      template.worldTitle = `${worldTitle}全境文本图谱`;
    } else {
      template = createAdaptiveWorldTemplate(genreKey, worldTitle, fl);
    }
  } else {
    template = createAdaptiveWorldTemplate(genreKey, worldTitle);
  }

  let locations = template.locations.map((l) => mkLoc(l));
  let realms = (template.realms || []).map((r) => ({
    ...r,
    locationIds: Array.isArray(r.locationIds) ? r.locationIds.slice() : [],
  }));
  let mapTopology = options.mapTopology || template.mapTopology || 'fog-open-world';
  let startLocationId = template.startLocationId || (locations[0] && locations[0].id);

  if (Array.isArray(customLocations) && customLocations.length > 0) {
    const normalizedCustom = customLocations.map((c) => mkLoc(c));
    if (normalizedCustom.length >= 12) {
      locations = normalizedCustom;
      startLocationId =
        (locations.find((l) => l.fogState === 'unlocked' && l.zoneType === 'hub')
          || locations.find((l) => l.fogState === 'unlocked')
          || locations[0]).id;
      const realmIds = Array.from(new Set(locations.map((l) => l.realmId || 'realm-main')));
      if (realmIds.length > 1) {
        mapTopology = 'multi-realm';
        realms = realmIds.map((rid, idx) => ({
          id: rid,
          name: idx === 0 ? '主枢纽位面' : `探索位面 ${idx}`,
          badge: idx === 0 ? '🧭 核心枢纽' : `🌌 位面 ${idx}`,
          description: `由定制地点群构成的位面区域（${rid}）。`,
          unlocked: idx <= 1,
          dangerTier: clamp(idx + 1, 0, 5),
          locationIds: locations.filter((l) => (l.realmId || 'realm-main') === rid).map((l) => l.id),
        }));
      } else {
        realms = [{
          id: 'realm-main',
          name: `${worldTitle}全域`,
          badge: '🗺️ 探索大世界',
          description: `${worldTitle}的非线性文本探索图谱。`,
          unlocked: true,
          dangerTier: 3,
          locationIds: locations.map((l) => l.id),
        }];
      }
    } else {
      // 少量自定义地点则无缝并入题材大地图
      const existingIds = new Set(locations.map((l) => l.id));
      for (const c of normalizedCustom) {
        if (!existingIds.has(c.id)) {
          if (c.connectedIds.length === 0 && startLocationId) c.connectedIds.push(startLocationId);
          locations.push(c);
          existingIds.add(c.id);
          if (realms[0] && !realms[0].locationIds.includes(c.id)) {
            realms[0].locationIds.push(c.id);
          }
        }
      }
    }
  }

  ensureBidirectionalLinks(locations);

  const isExplicitPreset = Boolean(
    state
    && ((state.campaign && state.campaign.presetId && (GENRE_WORLD_TEMPLATES[state.campaign.presetId] || EXTRA_PRESET_FLAVORS[state.campaign.presetId]))
      || (state.worldFramework && state.worldFramework.id && (GENRE_WORLD_TEMPLATES[state.worldFramework.id] || EXTRA_PRESET_FLAVORS[state.worldFramework.id]))),
  );
  const resolvedWorldTitle = isExplicitPreset && template.worldTitle
    ? template.worldTitle
    : (worldTitle !== '冒险大世界' ? `${worldTitle}全境文本图谱` : (template.worldTitle || `${worldTitle}全境文本图谱`));

  const worldMap = {
    version: WORLD_MAP_VERSION,
    genreKey: template.genreKey || genreKey,
    worldTitle: resolvedWorldTitle,
    mapTopology: MAP_TOPOLOGIES[mapTopology] ? mapTopology : 'fog-open-world',
    currentRealmId: (realms[0] && realms[0].id) || 'realm-main',
    currentLocationId: startLocationId,
    realms,
    locations,
    actorLocations: {},
    actorHomes: {},
    activeExpedition: null,
    explorationStats: { unlockedCount: 0, rumoredCount: 0, hiddenCount: 0, totalCount: 0, percent: 0 },
    travelLog: [],
    updatedAt: nowIso(),
  };

  assignHomesAndLocations(worldMap, state);
  recomputeExplorationStats(worldMap);
  return worldMap;
}

/**
 * 幂等水合 `state.worldMap`：
 * - 若老存档或新世界缺少 `state.worldMap`，立即自动构建 14–16 节点完整文本地图；
 * - 若已存在，无损补齐 v2.2 迷雾/位面/动作/统计/角色位置字段，绝不覆盖已有进度！
 */
export function ensureWorldMap(state, presetLocations = null) {
  if (!state || typeof state !== 'object') {
    const err = new Error('state 必须是合法存档对象。');
    err.code = 'INVALID_STATE';
    throw err;
  }

  if (
    !state.worldMap
    || typeof state.worldMap !== 'object'
    || !Array.isArray(state.worldMap.locations)
    || state.worldMap.locations.length === 0
  ) {
    state.worldMap = buildWorldMapForGenre(state, presetLocations);
    return state.worldMap;
  }

  const wm = state.worldMap;
  wm.version = WORLD_MAP_VERSION;
  if (!wm.genreKey) wm.genreKey = inferGenreKey(state);
  if (!wm.worldTitle) {
    wm.worldTitle = cleanStr((state.campaign && state.campaign.title) || '探索大世界', '探索大世界', 100);
  }
  if (!MAP_TOPOLOGIES[wm.mapTopology]) {
    wm.mapTopology = Array.isArray(wm.realms) && wm.realms.length > 1 ? 'multi-realm' : 'fog-open-world';
  }

  for (let i = 0; i < wm.locations.length; i += 1) {
    const loc = wm.locations[i];
    if (!loc || typeof loc !== 'object' || !Array.isArray(loc.actions) || !FOG_STATES[loc.fogState]) {
      wm.locations[i] = mkLoc(loc || {});
    }
  }
  ensureBidirectionalLinks(wm.locations);

  if (!Array.isArray(wm.realms) || wm.realms.length === 0) {
    wm.realms = [{
      id: 'realm-main',
      name: `${wm.worldTitle}`,
      badge: '🗺️ 探索大世界',
      description: '非线性自由探索文本大世界。',
      unlocked: true,
      dangerTier: 3,
      locationIds: wm.locations.map((l) => l.id),
    }];
  } else {
    const allLocIds = new Set(wm.locations.map((l) => l.id));
    for (const r of wm.realms) {
      r.locationIds = Array.isArray(r.locationIds)
        ? r.locationIds.filter((id) => allLocIds.has(id))
        : wm.locations.filter((l) => l.realmId === r.id).map((l) => l.id);
    }
  }
  if (!wm.currentRealmId || !wm.realms.some((r) => r.id === wm.currentRealmId)) {
    wm.currentRealmId = wm.realms[0].id;
  }

  if (!Array.isArray(wm.travelLog)) wm.travelLog = [];
  if (wm.activeExpedition === undefined) wm.activeExpedition = null;

  assignHomesAndLocations(wm, state);
  recomputeExplorationStats(wm);
  wm.updatedAt = nowIso();
  return wm;
}

/* -------------------------------------------------------------------------- */
/* 5. 地点查找、迷雾探索、位面穿梭、移动、休整、深度动作与动态注册               */
/* -------------------------------------------------------------------------- */

function findLocation(wm, query) {
  if (!wm || !Array.isArray(wm.locations) || !query) return null;
  const q = String(query).trim().toLowerCase();
  if (!q) return null;
  return (
    wm.locations.find((l) => String(l.id).toLowerCase() === q)
    || wm.locations.find((l) => String(l.name).toLowerCase() === q)
    || wm.locations.find((l) => q.length >= 2 && String(l.name).toLowerCase().includes(q))
    || null
  );
}

function getActorsAtLocation(state, locationId) {
  const wm = state.worldMap;
  if (!wm || !wm.actorLocations) return [];
  const res = [];
  const pcId = getPcId(state);
  if (wm.actorLocations[pcId] === locationId || wm.actorLocations.pc === locationId) {
    res.push({ actorId: pcId, name: getPcName(state), isPlayer: true });
  }
  for (const member of getActiveParty(state)) {
    const aid = member.id || member.name;
    if (wm.actorLocations[aid] === locationId) {
      res.push({ actorId: aid, name: member.name || aid, isPlayer: false, actor: member });
    }
  }
  return res;
}

/**
 * 同步更新 `state.squadTopology` 以反映地图上的真实分队/汇合状态。
 */
function syncSquadTopologyFromWorldMap(state, reason = '') {
  const wm = state.worldMap;
  if (!wm) return null;
  const pcId = getPcId(state);
  const pcLocId = wm.actorLocations[pcId] || wm.currentLocationId;
  const pcLoc = findLocation(wm, pcLocId);
  const byLoc = new Map();

  const addMember = (locId, memberId) => {
    if (!byLoc.has(locId)) byLoc.set(locId, []);
    const arr = byLoc.get(locId);
    if (!arr.includes(memberId)) arr.push(memberId);
  };

  addMember(pcLocId, pcId);
  for (const member of getActiveParty(state)) {
    const aid = member.id || member.name;
    const locId = wm.actorLocations[aid] || wm.actorHomes[aid] || pcLocId;
    addMember(locId, aid);
  }

  const groups = [];
  let idx = 1;
  for (const [locId, memberIds] of byLoc.entries()) {
    const loc = findLocation(wm, locId);
    const isPlayerGroup = memberIds.includes(pcId);
    groups.push({
      id: isPlayerGroup
        ? (wm.activeExpedition && wm.activeExpedition.status === 'in_dungeon' ? 'squad-expedition' : 'squad-main')
        : `squad-remote-${idx++}`,
      name: isPlayerGroup
        ? (wm.activeExpedition && wm.activeExpedition.status === 'in_dungeon' ? '远征主视角小队' : '主角同行小队')
        : `异地留守组 · ${loc ? loc.name : locId}`,
      location: loc ? loc.name : locId,
      locationId: locId,
      objective: isPlayerGroup
        ? (wm.activeExpedition && wm.activeExpedition.status === 'in_dungeon'
            ? `深入「${wm.activeExpedition.destinationName}」展开主视角探险`
            : `在「${pcLoc ? pcLoc.name : '当前地点'}」自由探索与推进剧情`)
        : `在「${loc ? loc.name : '异地'}」各自日常活动或暗中调查`,
      alignment: 'ally',
      memberIds,
      isPlayerGroup,
    });
  }

  // 主角组置顶
  groups.sort((a, b) => (b.isPlayerGroup ? 1 : 0) - (a.isPlayerGroup ? 1 : 0));

  state.squadTopology = {
    mode: groups.length <= 1 ? 'united' : 'split-squads',
    updatedAt: nowIso(),
    reason: reason || (groups.length <= 1 ? '全员同处一地同行' : '小队分处世界地图不同地点'),
    groups,
  };
  return state.squadTopology;
}

/**
 * 驱散指定地点的迷雾（hidden -> rumored/unlocked 或 rumored -> unlocked），
 * 并在地点解锁时自动将其邻接的 hidden 地点转为 rumored（非线性前沿拓展）。
 */
export function unlockLocationFog(state, locationId, reason = '', targetFogState = 'unlocked') {
  const wm = ensureWorldMap(state);
  const loc = findLocation(wm, locationId);
  if (!loc) {
    return { ok: false, code: 'LOCATION_NOT_FOUND', error: `地图上找不到地点「${locationId}」。` };
  }
  const desired = targetFogState === 'rumored' ? 'rumored' : 'unlocked';
  const prevFog = loc.fogState;

  if (desired === 'unlocked') {
    loc.fogState = 'unlocked';
    loc.discovered = true;
  } else if (loc.fogState === 'hidden') {
    loc.fogState = 'rumored';
    loc.discovered = false;
  }

  // 若所属位面未解锁且该地点被直接解锁，自动解锁位面
  if (loc.fogState === 'unlocked' && loc.realmId) {
    const realm = wm.realms.find((r) => r.id === loc.realmId);
    if (realm && !realm.unlocked) realm.unlocked = true;
  }

  const newlyRumoredIds = [];
  if (loc.fogState === 'unlocked') {
    for (const cid of loc.connectedIds || []) {
      const nb = findLocation(wm, cid);
      if (nb && nb.fogState === 'hidden') {
        nb.fogState = 'rumored';
        nb.discovered = false;
        newlyRumoredIds.push(nb.id);
      }
    }
  }

  recomputeExplorationStats(wm);
  wm.updatedAt = nowIso();

  const summary =
    prevFog === loc.fogState
      ? `「${loc.name}」早已明朗可见。`
      : `🗺️ 迷雾驱散：「${loc.name}」已转为【${FOG_STATES[loc.fogState].label}】${reason ? `（${reason}）` : ''}${newlyRumoredIds.length > 0 ? `，并新浮现 ${newlyRumoredIds.length} 处邻近迷雾传闻` : ''}。`;

  if (prevFog !== loc.fogState) {
    wm.travelLog.push({ time: nowIso(), type: 'unlock_fog', toId: loc.id, summary });
    if (wm.travelLog.length > 80) wm.travelLog.shift();
    appendMapLog(state, '迷雾解锁', summary);
  }

  return {
    ok: true,
    changed: prevFog !== loc.fogState,
    location: loc,
    newlyRumoredIds,
    explorationStats: wm.explorationStats,
    summary,
  };
}

/**
 * 解锁一个多位面世界的新位面（multi-realm），并点亮该位面的入口枢纽与其相邻传闻节点。
 */
export function unlockRealm(state, realmId, reason = '') {
  const wm = ensureWorldMap(state);
  const realm = wm.realms.find(
    (r) => r.id === realmId || r.name === realmId || String(r.name).includes(String(realmId || '')),
  );
  if (!realm) {
    return { ok: false, code: 'REALM_NOT_FOUND', error: `找不到位面「${realmId}」。` };
  }
  const wasUnlocked = Boolean(realm.unlocked);
  realm.unlocked = true;

  const entryLoc =
    wm.locations.find((l) => l.realmId === realm.id && l.zoneType === 'hub')
    || wm.locations.find((l) => l.realmId === realm.id);

  const newlyUnlockedIds = [];
  const newlyRumoredIds = [];
  if (entryLoc) {
    const res = unlockLocationFog(state, entryLoc.id, reason || `解锁位面「${realm.name}」`, 'unlocked');
    if (res.changed) newlyUnlockedIds.push(entryLoc.id);
    newlyRumoredIds.push(...(res.newlyRumoredIds || []));
  }

  recomputeExplorationStats(wm);
  wm.updatedAt = nowIso();
  const summary = wasUnlocked
    ? `位面「${realm.name}」早已开放。`
    : `🌌 新位面已开启：「${realm.name}」（${realm.badge || '高阶位面'}）${reason ? `——${reason}` : ''}，入口「${entryLoc ? entryLoc.name : '未知'}」现已解锁！`;

  if (!wasUnlocked) {
    wm.travelLog.push({ time: nowIso(), type: 'unlock_realm', toId: realm.id, summary });
    appendMapLog(state, '位面解锁', summary);
  }

  return {
    ok: true,
    changed: !wasUnlocked,
    realm,
    entryLocation: entryLoc || null,
    newlyUnlockedIds,
    newlyRumoredIds,
    explorationStats: wm.explorationStats,
    summary,
  };
}

/**
 * 跨位面穿梭（适用于 multi-realm 无限流/星际/高塔，亦兼容单大世界）。
 */
export function travelToRealm(state, spec = {}, rng = defaultRng) {
  const wm = ensureWorldMap(state);
  const realmQuery = typeof spec === 'string' ? spec : (spec.realmId || spec.targetRealmId || spec.realm);
  const realm = wm.realms.find(
    (r) => r.id === realmQuery || r.name === realmQuery || String(r.name).includes(String(realmQuery || '')),
  );
  if (!realm) {
    return { ok: false, code: 'REALM_NOT_FOUND', error: `找不到目标位面「${realmQuery}」。` };
  }
  if (!realm.unlocked) {
    if (spec && spec.forceUnlock === true) {
      unlockRealm(state, realm.id, '剧情跃迁解锁');
    } else {
      return {
        ok: false,
        code: 'REALM_LOCKED',
        error: `位面「${realm.name}」尚未解锁，请先通过探索、副本推进或密钥开启该位面！`,
        realm,
      };
    }
  }

  const dest =
    (spec && spec.destinationId && findLocation(wm, spec.destinationId))
    || wm.locations.find((l) => l.realmId === realm.id && l.fogState === 'unlocked' && l.zoneType === 'hub')
    || wm.locations.find((l) => l.realmId === realm.id && l.fogState === 'unlocked')
    || wm.locations.find((l) => l.realmId === realm.id);

  if (!dest) {
    return { ok: false, code: 'REALM_EMPTY', error: `位面「${realm.name}」中尚无可落脚的地点。` };
  }

  wm.currentRealmId = realm.id;
  const travelRes = travelToLocation(state, {
    destinationId: dest.id,
    bringExpedition: spec && spec.bringExpedition !== undefined ? spec.bringExpedition : true,
    forceUnlock: true,
  });
  return {
    ...travelRes,
    realm,
    summary: `🌌 跨位面跃迁至【${realm.name} · ${dest.name}】！${travelRes.summary || ''}`,
  };
}

/**
 * 在文本世界地图中自由移动：
 * - 允许前往任意已解锁（unlocked）地点，以及与已解锁地点相邻的迷雾传闻（rumored）地点（踏入后自动解锁迷雾！）；
 * - 若目标处于深层迷雾（hidden）且未传 forceUnlock: true，则返回清晰错误提示先探索周边驱散迷雾。
 */
export function travelToLocation(state, spec = {}) {
  const wm = ensureWorldMap(state);
  const destinationId = typeof spec === 'string' ? spec : (spec.destinationId || spec.locationId || spec.to || spec.name);
  const bringExpedition = spec && typeof spec === 'object' && spec.bringExpedition !== undefined
    ? Boolean(spec.bringExpedition)
    : true;
  const forceUnlock = Boolean(spec && typeof spec === 'object' && spec.forceUnlock === true);

  const dest = findLocation(wm, destinationId);
  if (!dest) {
    return { ok: false, code: 'LOCATION_NOT_FOUND', error: `地图上找不到目的地「${destinationId}」。` };
  }

  // 检查位面权限
  if (dest.realmId) {
    const targetRealm = wm.realms.find((r) => r.id === dest.realmId);
    if (targetRealm && !targetRealm.unlocked && !forceUnlock) {
      return {
        ok: false,
        code: 'REALM_LOCKED',
        error: `「${dest.name}」位于尚未解锁的位面「${targetRealm.name}」，请先解锁对应位面。`,
      };
    }
  }

  if (dest.fogState === 'hidden' && !forceUnlock) {
    return {
      ok: false,
      code: 'LOCATION_HIDDEN',
      error: `「${dest.name}」仍深藏在未知迷雾之中，请先实地探索相邻区域驱散迷雾后再前往！`,
    };
  }

  const pcId = getPcId(state);
  const fromId = wm.currentLocationId;
  const fromLoc = findLocation(wm, fromId);

  let fogUnlocked = false;
  let newlyRumoredIds = [];
  if (dest.fogState !== 'unlocked') {
    const un = unlockLocationFog(state, dest.id, '亲自踏足驱散迷雾', 'unlocked');
    fogUnlocked = Boolean(un.changed);
    newlyRumoredIds = un.newlyRumoredIds || [];
  }

  const movedActorIds = [pcId];
  wm.actorLocations[pcId] = dest.id;
  if (pcId !== 'pc') wm.actorLocations.pc = dest.id;

  if (bringExpedition) {
    if (wm.activeExpedition && Array.isArray(wm.activeExpedition.squadIds) && wm.activeExpedition.squadIds.length > 0) {
      for (const sid of wm.activeExpedition.squadIds) {
        if (sid === pcId || sid === 'pc') continue;
        wm.actorLocations[sid] = dest.id;
        movedActorIds.push(sid);
      }
      if (dest.zoneType === 'dungeon' && wm.activeExpedition.destinationId === dest.id) {
        wm.activeExpedition.status = 'in_dungeon';
      }
    } else if (spec && spec.bringLocalCompanions === true) {
      for (const member of getActiveParty(state)) {
        const aid = member.id || member.name;
        if (wm.actorLocations[aid] === fromId) {
          wm.actorLocations[aid] = dest.id;
          movedActorIds.push(aid);
        }
      }
    }
  }

  wm.currentLocationId = dest.id;
  if (dest.realmId) wm.currentRealmId = dest.realmId;
  wm.updatedAt = nowIso();
  recomputeExplorationStats(wm);

  const squadTopology = syncSquadTopologyFromWorldMap(state, `移动至「${dest.name}」`);
  const summary = `🧭 已从「${fromLoc ? fromLoc.name : '出发点'}」前往「${dest.name}」（${dest.travelTimeLabel || '片刻即达'}，同行 ${movedActorIds.length} 人）${fogUnlocked ? '，顺势驱散了该处迷雾！' : '。'}`;

  wm.travelLog.push({ time: nowIso(), type: 'travel', fromId, toId: dest.id, summary });
  if (wm.travelLog.length > 80) wm.travelLog.shift();
  appendMapLog(state, '自由移动', summary);

  return {
    ok: true,
    fromLocation: fromLoc || null,
    destination: dest,
    movedActorIds,
    fogUnlocked,
    newlyRumoredIds,
    presentActors: getActorsAtLocation(state, dest.id),
    explorationStats: wm.explorationStats,
    squadTopology,
    summary,
  };
}

/**
 * 实地探索当前（或指定）已解锁地点：
 * - 优先解锁一个相邻的 `rumored` 节点（转为 `unlocked` 并扩展其邻居为 `rumored`）；
 * - 若无相邻 `rumored`，则尝试把相邻的 `hidden` 节点显露为 `rumored`；
 * - 若周边皆已解锁，则发现局部环境情报/宝物线索，并增加探索计数！
 */
export function exploreCurrentLocation(state, optionsOrRng = {}, maybeRng = defaultRng) {
  const wm = ensureWorldMap(state);
  const isFn = typeof optionsOrRng === 'function';
  const options = isFn ? {} : (optionsOrRng || {});
  const rng = isFn ? optionsOrRng : maybeRng;

  const targetLoc = options.locationId ? findLocation(wm, options.locationId) : findLocation(wm, wm.currentLocationId);
  if (!targetLoc) {
    return { ok: false, code: 'LOCATION_NOT_FOUND', error: '当前所在地点无效。' };
  }
  if (targetLoc.fogState !== 'unlocked') {
    return { ok: false, code: 'LOCATION_NOT_UNLOCKED', error: `「${targetLoc.name}」尚未解锁，无法直接开展实地深探。` };
  }

  targetLoc.exploredCount = (Number(targetLoc.exploredCount) || 0) + 1;
  const neighbors = (targetLoc.connectedIds || []).map((id) => findLocation(wm, id)).filter(Boolean);
  const rumoredNeighbors = neighbors.filter((n) => n.fogState === 'rumored');
  const hiddenNeighbors = neighbors.filter((n) => n.fogState === 'hidden');

  const revealedLocations = [];
  const newlyUnlockedIds = [];
  const newlyRumoredIds = [];
  let discoveryText = '';
  let clueAdded = null;

  if (rumoredNeighbors.length > 0) {
    const picked = pickOne(rumoredNeighbors, rng);
    const res = unlockLocationFog(state, picked.id, `在「${targetLoc.name}」实地探路发现`, 'unlocked');
    revealedLocations.push(picked);
    if (res.changed) newlyUnlockedIds.push(picked.id);
    newlyRumoredIds.push(...(res.newlyRumoredIds || []));
    discoveryText = `顺着「${targetLoc.name}」周边暗径与行人口风，你彻底摸清了通往「${picked.name}」的路线，将其从迷雾传闻中完整解锁！`;
  } else if (hiddenNeighbors.length > 0) {
    const picked = pickOne(hiddenNeighbors, rng);
    const res = unlockLocationFog(state, picked.id, `在「${targetLoc.name}」意外截获隐秘传闻`, 'rumored');
    revealedLocations.push(picked);
    if (res.changed) newlyRumoredIds.push(picked.id);
    discoveryText = `在「${targetLoc.name}」的角落细节里，你捕捉到一条关于隐秘去处「${picked.name}」的模糊传闻（${picked.rumorText}）！`;
  } else {
    // 也检查全局是否还有未探索的同位面 rumored 地点可顺藤摸瓜发现
    const anyRumored = wm.locations.filter(
      (l) => l.fogState === 'rumored' && (!targetLoc.realmId || l.realmId === targetLoc.realmId),
    );
    if (anyRumored.length > 0 && safeRandom(rng) < 0.65) {
      const picked = pickOne(anyRumored, rng);
      const res = unlockLocationFog(state, picked.id, `在「${targetLoc.name}」拼合多方情报`, 'unlocked');
      revealedLocations.push(picked);
      if (res.changed) newlyUnlockedIds.push(picked.id);
      newlyRumoredIds.push(...(res.newlyRumoredIds || []));
      discoveryText = `在「${targetLoc.name}」梳理过往线索时，你意外拼出了前往「${picked.name}」的准确途径，新区域已解锁！`;
    } else {
      const lootHint = pickOne(targetLoc.lootTags, rng) || '局部环境秘闻';
      discoveryText = `「${targetLoc.name}」周边路径已一览无余，你细查之下又发现了关于「${lootHint}」的实用细节。`;
      if (Array.isArray(state.clues)) {
        const clueText = `【地图探索 · ${targetLoc.name}】勘察发现关于「${lootHint}」的新动向（第 ${targetLoc.exploredCount} 次勘察）。`;
        if (!state.clues.some((c) => (typeof c === 'string' ? c : c && c.text) === clueText)) {
          clueAdded = clueText;
        }
      }
    }
  }

  recomputeExplorationStats(wm);
  wm.updatedAt = nowIso();
  const summary = `🔎 探索「${targetLoc.name}」：${discoveryText}（当前迷雾探索度：${wm.explorationStats.unlockedCount}/${wm.explorationStats.totalCount} · ${wm.explorationStats.percent}%）`;
  wm.travelLog.push({ time: nowIso(), type: 'explore', toId: targetLoc.id, summary });
  if (wm.travelLog.length > 80) wm.travelLog.shift();
  appendMapLog(state, '实地探索', summary);

  return {
    ok: true,
    location: targetLoc,
    revealedLocations,
    newlyUnlockedIds,
    newlyRumoredIds,
    discoveryText,
    clueAdded,
    explorationStats: wm.explorationStats,
    summary,
  };
}

function healActorResources(actor) {
  if (!actor || typeof actor !== 'object') return { healedHp: 0, healedEnergy: 0 };
  let healedHp = 0;
  let healedEnergy = 0;

  if (Number.isFinite(Number(actor.maxHp))) {
    const prev = Number(actor.hp) || 0;
    const target = Number(actor.maxHp);
    healedHp = Math.max(0, target - prev);
    actor.hp = target;
  }
  if (Number.isFinite(Number(actor.maxQi))) {
    const prev = Number(actor.qi) || 0;
    const target = Number(actor.maxQi);
    healedEnergy += Math.max(0, target - prev);
    actor.qi = target;
  }
  if (Number.isFinite(Number(actor.maxMp))) {
    const prev = Number(actor.mp) || 0;
    const target = Number(actor.maxMp);
    healedEnergy += Math.max(0, target - prev);
    actor.mp = target;
  }
  if (Number.isFinite(Number(actor.maxEnergy))) {
    const prev = Number(actor.energy) || 0;
    const target = Number(actor.maxEnergy);
    healedEnergy += Math.max(0, target - prev);
    actor.energy = target;
  }
  if (Number.isFinite(Number(actor.maxSan))) {
    const prev = Number(actor.san) || 0;
    const target = Number(actor.maxSan);
    healedEnergy += Math.max(0, target - prev);
    actor.san = target;
  }
  if (Array.isArray(actor.vitals)) {
    for (const v of actor.vitals) {
      if (!v || typeof v !== 'object') continue;
      if (Number.isFinite(Number(v.max))) {
        const prev = Number(v.value) || 0;
        const delta = Math.max(0, Number(v.max) - prev);
        v.value = Number(v.max);
        if (v.hp === true || /气血|生命|hp/i.test(String(v.key || v.label || ''))) {
          healedHp = Math.max(healedHp, delta);
        } else {
          healedEnergy += delta;
        }
      }
    }
  }
  if (actor.lifeStatus === 'incapacitated') {
    actor.lifeStatus = 'active';
  }
  return { healedHp, healedEnergy };
}

/**
 * 回家休整（restAtHome）：
 * - 自动回到角色居所（或留在当前居住地），回满气血/灵息/精力/vitals，
 * - 若有同居/同地同伴一并休整恢复，干净推进 `state.worldDay += 1`！
 */
export function restAtHome(state, options = {}) {
  const wm = ensureWorldMap(state);
  const actorQuery = (options && options.actorId) || 'pc';
  const resolved = findActorByQuery(state, actorQuery);
  if (!resolved) {
    return { ok: false, code: 'ACTOR_NOT_FOUND', error: `找不到角色「${actorQuery}」。` };
  }
  const { actor, actorId, isPlayer } = resolved;

  const currentLoc = findLocation(wm, wm.actorLocations[actorId] || wm.currentLocationId);
  const preferredHomeId =
    (options && options.locationId && findLocation(wm, options.locationId)?.id)
    || (currentLoc && currentLoc.zoneType === 'home' ? currentLoc.id : null)
    || wm.actorHomes[actorId]
    || (wm.locations.find((l) => l.zoneType === 'home') || wm.locations[0]).id;

  const homeLoc = findLocation(wm, preferredHomeId);
  if (!homeLoc) {
    return { ok: false, code: 'HOME_NOT_FOUND', error: '未能定位有效的休整居所。' };
  }

  if (homeLoc.fogState !== 'unlocked') {
    unlockLocationFog(state, homeLoc.id, '回到安全居所', 'unlocked');
  }

  wm.actorLocations[actorId] = homeLoc.id;
  if (isPlayer) {
    const pcId = getPcId(state);
    wm.actorLocations[pcId] = homeLoc.id;
    if (pcId !== 'pc') wm.actorLocations.pc = homeLoc.id;
    wm.currentLocationId = homeLoc.id;
    if (homeLoc.realmId) wm.currentRealmId = homeLoc.realmId;
  }

  const { healedHp, healedEnergy } = healActorResources(actor);

  // 同地同伴一并休整回复
  const restedCompanionNames = [];
  if (isPlayer) {
    for (const m of getActiveParty(state)) {
      const aid = m.id || m.name;
      if (wm.actorLocations[aid] === homeLoc.id || wm.actorHomes[aid] === homeLoc.id) {
        healActorResources(m);
        restedCompanionNames.push(m.name || aid);
      }
    }
  }

  const shouldAdvanceDay = options.advanceDay !== false;
  const prevDay = Math.max(1, Math.trunc(Number(state.worldDay) || 1));
  if (shouldAdvanceDay) {
    state.worldDay = prevDay + 1;
    if (state.clock && typeof state.clock === 'object') {
      state.clock.day = state.worldDay;
      state.clock.label = `第 ${state.worldDay} 日 · 清晨`;
    }
  }

  wm.updatedAt = nowIso();
  syncSquadTopologyFromWorldMap(state, `在「${homeLoc.name}」安心休整`);

  const summary = `🏠 ${actor.name || actorId} 回到「${homeLoc.name}」安心休整（恢复气血 +${healedHp}，精力/灵息 +${healedEnergy}${restedCompanionNames.length > 0 ? `；同伴 ${restedCompanionNames.join('、')} 亦已养精蓄锐` : ''}）${shouldAdvanceDay ? `，世界日程推进至第 ${state.worldDay} 日。` : '。'}`;
  wm.travelLog.push({ time: nowIso(), type: 'rest_home', toId: homeLoc.id, summary });
  if (wm.travelLog.length > 80) wm.travelLog.shift();
  appendMapLog(state, '居家休整', summary);

  return {
    ok: true,
    actorId,
    homeLocationId: homeLoc.id,
    homeLocationName: homeLoc.name,
    healedHp,
    healedEnergy,
    restedCompanionNames,
    worldDay: state.worldDay || prevDay,
    summary,
  };
}

/**
 * 动态注册或更新地图地点（供 AI GM `trpg_update action="map_action" subAction="register_location"` 使用）。
 */
export function registerMapLocation(state, locationSpec = {}) {
  const wm = ensureWorldMap(state);
  if (!locationSpec || typeof locationSpec !== 'object' || !cleanStr(locationSpec.name, '')) {
    return { ok: false, code: 'INVALID_LOCATION', error: 'registerMapLocation 需要至少提供合法的地点 name。' };
  }

  const desiredId = cleanStr(locationSpec.id, slugifyId(locationSpec.name, 'custom-loc'), 60);
  const existingIdx = wm.locations.findIndex((l) => l.id === desiredId);

  const normalized = mkLoc({
    ...locationSpec,
    id: desiredId,
    realmId: cleanStr(locationSpec.realmId, wm.currentRealmId || (wm.realms[0] && wm.realms[0].id) || 'realm-main', 60),
    fogState: FOG_STATES[locationSpec.fogState]
      ? locationSpec.fogState
      : (locationSpec.discovered === false ? 'rumored' : 'unlocked'),
  });

  if (normalized.connectedIds.length === 0 && wm.currentLocationId && wm.currentLocationId !== normalized.id) {
    normalized.connectedIds.push(wm.currentLocationId);
  }

  let created = false;
  if (existingIdx >= 0) {
    const prev = wm.locations[existingIdx];
    wm.locations[existingIdx] = mkLoc({
      ...prev,
      ...normalized,
      connectedIds: Array.from(new Set([...(prev.connectedIds || []), ...(normalized.connectedIds || [])])),
    });
  } else {
    wm.locations.push(normalized);
    created = true;
  }

  // 关联到位面列表
  const realm = wm.realms.find((r) => r.id === normalized.realmId) || wm.realms[0];
  if (realm) {
    if (!Array.isArray(realm.locationIds)) realm.locationIds = [];
    if (!realm.locationIds.includes(normalized.id)) realm.locationIds.push(normalized.id);
  }

  ensureBidirectionalLinks(wm.locations);
  recomputeExplorationStats(wm);
  wm.updatedAt = nowIso();

  const savedLoc = findLocation(wm, normalized.id);
  const summary = `🗺️ ${created ? '新地点已载入世界图谱' : '地图地点已更新'}：「${savedLoc.name}」（${ZONE_TYPES[savedLoc.zoneType].label} · ${savedLoc.dangerStars > 0 ? '★'.repeat(savedLoc.dangerStars) : '安全'} · ${FOG_STATES[savedLoc.fogState].label}）。`;
  wm.travelLog.push({ time: nowIso(), type: 'register_location', toId: savedLoc.id, summary });
  appendMapLog(state, created ? '新增地图地点' : '更新地图地点', summary);

  return {
    ok: true,
    created,
    location: savedLoc,
    explorationStats: wm.explorationStats,
    summary,
  };
}

/**
 * 移动任意指定角色（NPC/同伴/主角）至指定地点（供 AI GM `move_actor` 调用）。
 */
export function moveActorToLocation(state, spec = {}) {
  const wm = ensureWorldMap(state);
  const resolved = findActorByQuery(state, spec.actorId || spec.actor || spec.name);
  if (!resolved) {
    return { ok: false, code: 'ACTOR_NOT_FOUND', error: `找不到角色「${spec.actorId || spec.actor || ''}」。` };
  }
  const dest = findLocation(wm, spec.locationId || spec.destinationId || spec.location);
  if (!dest) {
    return { ok: false, code: 'LOCATION_NOT_FOUND', error: `找不到目标地点「${spec.locationId || spec.destinationId || ''}」。` };
  }
  const { actor, actorId, isPlayer } = resolved;
  wm.actorLocations[actorId] = dest.id;
  if (isPlayer) {
    const pcId = getPcId(state);
    wm.actorLocations[pcId] = dest.id;
    if (pcId !== 'pc') wm.actorLocations.pc = dest.id;
    wm.currentLocationId = dest.id;
    if (dest.realmId) wm.currentRealmId = dest.realmId;
    if (dest.fogState !== 'unlocked') unlockLocationFog(state, dest.id, '主角抵达', 'unlocked');
  }
  const squadTopology = syncSquadTopologyFromWorldMap(state, spec.reason || `${actor.name || actorId} 移动至「${dest.name}」`);
  wm.updatedAt = nowIso();
  const summary = `📍 ${actor.name || actorId} 已前往「${dest.name}」${spec.reason ? `（${spec.reason}）` : ''}。`;
  return { ok: true, actorId, actorName: actor.name || actorId, destination: dest, squadTopology, summary };
}

/**
 * 执行指定地点的深度交互操作（探索驱雾 / 休整 / 社交请客加好感 / 商店淘货 / 查证检定 / 副本出征 / 跨位面跃迁 / 自定义）。
 */
export function performLocationAction(state, spec = {}, rng = defaultRng) {
  const wm = ensureWorldMap(state);
  const loc = findLocation(wm, spec.locationId || wm.currentLocationId);
  if (!loc) {
    return { ok: false, code: 'LOCATION_NOT_FOUND', error: `找不到地点「${spec.locationId || ''}」。` };
  }
  if (loc.fogState !== 'unlocked') {
    return { ok: false, code: 'LOCATION_NOT_UNLOCKED', error: `「${loc.name}」尚未解锁，请先驱散迷雾。` };
  }

  // 若主角尚不在此地，执行非远征/非跨位面本地操作前自动移动过来
  if (wm.currentLocationId !== loc.id && spec.autoTravel !== false) {
    travelToLocation(state, { destinationId: loc.id, bringExpedition: false });
  }

  const actions = Array.isArray(loc.actions) ? loc.actions : [];
  const action =
    actions.find((a) => a.id === spec.actionId)
    || actions.find((a) => a.kind === spec.actionId || a.kind === spec.kind)
    || actions.find((a) => spec.actionId && String(a.label).includes(String(spec.actionId)))
    || {
      id: cleanStr(spec.actionId, `act-${loc.id}-custom`, 80),
      label: cleanStr(spec.label, '地点深度交互', 60),
      kind: LOCATION_ACTION_KINDS.includes(spec.kind) ? spec.kind : 'custom',
      desc: cleanStr(spec.customNote, `在「${loc.name}」展开互动。`, 240),
      costGold: Number(spec.costGold) || 0,
    };

  const costGold = Math.max(0, Math.trunc(Number(action.costGold) || 0));
  if (costGold > 0 && state.economy && typeof state.economy.balance === 'number') {
    if (state.economy.balance < costGold) {
      return {
        ok: false,
        code: 'INSUFFICIENT_FUNDS',
        error: `执行「${action.label}」需要 ${costGold} ${state.economy.currencyName || '金币'}，当前余额仅 ${state.economy.balance}。`,
        action,
        location: loc,
      };
    }
    state.economy.balance -= costGold;
    state.economy.totalSpent = (Number(state.economy.totalSpent) || 0) + costGold;
    if (Array.isArray(state.economy.ledger)) {
      state.economy.ledger.push({
        id: `map-act-${Date.now().toString(36)}`,
        type: 'spend',
        amount: -costGold,
        currencyName: state.economy.currencyName || '金币',
        note: `【世界地图 · ${loc.name}】${action.label}`,
        time: nowIso(),
      });
    }
  }

  if (action.kind === 'explore') {
    const res = exploreCurrentLocation(state, { locationId: loc.id }, rng);
    return {
      ...res,
      action,
      effects: {
        costGold,
        newlyUnlockedIds: res.newlyUnlockedIds,
        newlyRumoredIds: res.newlyRumoredIds,
      },
      followupPrompt: `【地点深度探索 · ${loc.name}】${res.summary} 请基于此发现推进当前场景！`,
    };
  }

  if (action.kind === 'rest') {
    const isHome = loc.zoneType === 'home';
    const res = restAtHome(state, { actorId: 'pc', locationId: loc.id, advanceDay: isHome });
    return {
      ...res,
      action,
      location: loc,
      effects: { healedHp: res.healedHp, healedEnergy: res.healedEnergy, worldDay: res.worldDay, costGold },
      followupPrompt: `【休整完毕 · ${loc.name}】${res.summary} 请开启休整后的下一幕日常或冒险！`,
    };
  }

  if (action.kind === 'social') {
    const present = getActorsAtLocation(state, loc.id).filter((a) => !a.isPlayer);
    let targets = [];
    if (spec.targetActorId) {
      const found = findActorByQuery(state, spec.targetActorId);
      if (found && !found.isPlayer) targets = [found.actor];
    }
    if (targets.length === 0) {
      targets = present.map((p) => p.actor).filter(Boolean);
    }
    if (targets.length === 0) {
      // 若无同伴刚好在场，可顺邀一位随机在队同伴小聚
      const active = getActiveParty(state);
      if (active.length > 0) targets = [active[0]];
    }

    const affinityDelta = costGold > 0 ? 6 : 4;
    const trustDelta = costGold > 0 ? 4 : 3;
    const affected = [];
    for (const ally of targets) {
      if (!ally.relationship || typeof ally.relationship !== 'object') {
        ally.relationship = { affinity: 20, trust: 20, stage: '初识', assistBonus: 0, memories: [] };
      }
      ally.relationship.affinity = clamp((Number(ally.relationship.affinity) || 0) + affinityDelta, -100, 100);
      ally.relationship.trust = clamp((Number(ally.relationship.trust) || 0) + trustDelta, -100, 100);
      if (!Array.isArray(ally.relationship.memories)) ally.relationship.memories = [];
      ally.relationship.memories.push(`在「${loc.name}」共同经历了「${action.label}」`);
      affected.push({
        actorId: ally.id || ally.name,
        name: ally.name || ally.id,
        affinityDelta,
        trustDelta,
        affinity: ally.relationship.affinity,
        trust: ally.relationship.trust,
      });
    }

    const names = affected.map((a) => a.name).join('、') || '身旁众人';
    const summary = `💬 在「${loc.name}」执行「${action.label}」${costGold > 0 ? `（花费 ${costGold}）` : ''}：与 ${names} 欢谈小聚，好感 +${affinityDelta}、信赖 +${trustDelta}！`;
    wm.travelLog.push({ time: nowIso(), type: 'social', toId: loc.id, summary });
    appendMapLog(state, '地点社交', summary);
    return {
      ok: true,
      action,
      location: loc,
      effects: { costGold, affected },
      summary,
      followupPrompt: `【地点社交 · ${loc.name}】${summary}${spec.customNote ? ` 补充细节：${spec.customNote}` : ''} 请演绎这段生动温馨的同伴互动！`,
    };
  }

  if (action.kind === 'shop') {
    const summary = `🛍️ 已在「${loc.name}」打开当地补给摊位（特色货品：${(loc.lootTags || []).join(' / ') || '综合奇物'}，当前资金：${state.economy ? state.economy.balance : 0}）。`;
    wm.travelLog.push({ time: nowIso(), type: 'shop', toId: loc.id, summary });
    return {
      ok: true,
      action,
      location: loc,
      openShop: true,
      effects: { costGold, featuredLootTags: loc.lootTags || [] },
      summary,
      followupPrompt: `【当地淘货 · ${loc.name}】主角来到「${loc.name}」逛摊寻宝，请描述摊主反应与特色奇物！`,
    };
  }

  if (action.kind === 'investigate') {
    const roll = 1 + Math.floor(safeRandom(rng) * 20);
    const bonus = computePlayerAuraOrInsightBonus(state, 'insight');
    const total = roll + bonus;
    const dc = 11 + Math.max(0, loc.dangerStars || 0);
    const success = total >= dc;
    let revealed = null;
    if (success) {
      const hiddenOrRumored = (loc.connectedIds || [])
        .map((id) => findLocation(wm, id))
        .filter((n) => n && n.fogState !== 'unlocked');
      if (hiddenOrRumored.length > 0) {
        const picked = hiddenOrRumored[0];
        unlockLocationFog(state, picked.id, `在「${loc.name}」查证成功发现`, 'unlocked');
        revealed = picked;
      }
    }
    const summary = `🔍 在「${loc.name}」展开「${action.label}」：1d20(${roll}) + ${bonus} = ${total} vs DC ${dc} → ${success ? '✅ 查证成功' : '⚠️ 收获有限'}${revealed ? `，意外解锁了「${revealed.name}」！` : '。'}`;
    wm.travelLog.push({ time: nowIso(), type: 'investigate', toId: loc.id, summary });
    appendMapLog(state, '地点查证', summary);
    return {
      ok: true,
      action,
      location: loc,
      effects: { costGold, roll, bonus, total, dc, success, revealedLocation: revealed },
      summary,
      followupPrompt: `【地点查证 · ${loc.name}】${summary}${spec.customNote ? ` 查证方向：${spec.customNote}` : ''} 请据此揭晓相应线索与场景细节！`,
    };
  }

  if (action.kind === 'dungeon') {
    const res = enterDungeon(state, loc.id, { squadIds: spec.squadIds });
    return {
      ...res,
      action,
      location: loc,
      effects: { costGold, squadIds: res.squadIds, stayingBehindIds: res.stayingBehindIds },
      followupPrompt: `【率队进入副本 · ${loc.name}】${res.summary} 请以主视角拉开副本深潜大幕，并附带留守同伴的平行视角旁白！`,
    };
  }

  if (action.kind === 'realm_jump') {
    const targetRealmId = action.targetRealmId || spec.targetRealmId || spec.realmId;
    const res = travelToRealm(state, { realmId: targetRealmId, forceUnlock: spec.forceUnlock === true }, rng);
    return {
      ...res,
      action,
      effects: { costGold, targetRealmId },
      followupPrompt: res.ok
        ? `【跨位面跃迁】${res.summary} 请描绘穿梭光柱落地后的全新位面景象！`
        : `【位面尚未解锁】${res.error}`,
    };
  }

  const customNote = cleanStr(spec.customNote, action.desc || '自由互动', 300);
  const summary = `✨ 在「${loc.name}」执行「${action.label}」：${customNote}`;
  wm.travelLog.push({ time: nowIso(), type: 'custom', toId: loc.id, summary });
  appendMapLog(state, '地点互动', summary);
  return {
    ok: true,
    action,
    location: loc,
    effects: { costGold, customNote },
    summary,
    followupPrompt: `【地点自由交互 · ${loc.name}】${summary} 请响应主角的行动并展开剧情！`,
  };
}

/* -------------------------------------------------------------------------- */
/* 6. 副本邀约与组队判定引擎（inviteCompanionToDungeon / enterDungeon / return） */
/* -------------------------------------------------------------------------- */

const AUTO_ACCEPT_TRAIT_IDS = new Set([
  'life-and-death-bond',
  'blood-oath-allies',
  'soul-twins',
  'sworn-protector',
]);

function checkCompanionAutoAcceptBypass(actor) {
  if (!actor || typeof actor !== 'object') return { bypass: false, reason: '' };

  if (actor.traitEffects && typeof actor.traitEffects === 'object') {
    if (actor.traitEffects.bypassTrustLock === true || actor.traitEffects.immuneToBetrayal === true) {
      return { bypass: true, reason: '「生死相依 / 绝对信赖」羁绊生效，零检定无条件应邀同行！' };
    }
  }

  const traitCandidates = [
    ...(Array.isArray(actor.traits) ? actor.traits : []),
    ...(Array.isArray(actor.traitIds) ? actor.traitIds : []),
  ];

  for (const item of traitCandidates) {
    if (typeof item === 'string') {
      const s = item.trim().toLowerCase();
      if (AUTO_ACCEPT_TRAIT_IDS.has(s) || item.includes('生死相依') || item.includes('过命之交')) {
        return { bypass: true, reason: `持有核心羁绊特质「${item}」，无条件与你同生共死！` };
      }
    } else if (item && typeof item === 'object') {
      const id = String(item.id || '').trim().toLowerCase();
      const name = String(item.name || '').trim();
      const eff = item.effects && typeof item.effects === 'object' ? item.effects : {};
      if (
        AUTO_ACCEPT_TRAIT_IDS.has(id)
        || name.includes('生死相依')
        || name.includes('过命之交')
        || eff.bypassTrustLock === true
        || eff.immuneToBetrayal === true
      ) {
        return { bypass: true, reason: `触发特质「${name || id}」（免信赖检定/免疫背叛），当场豪爽应邀！` };
      }
    }
  }

  return { bypass: false, reason: '' };
}

function computePlayerAuraOrInsightBonus(state, mode = 'aura') {
  const player = (state && state.player) || {};
  const attrs = player.attributes && typeof player.attributes === 'object' ? player.attributes : {};
  const auraKeys =
    mode === 'insight'
      ? ['悟性', '感知', '洞察', '智力', '灵感', '侦查', 'int', 'wis', 'per', 'perception', 'insight']
      : ['心性', '魅力', '气魄', '威望', '意志', '气场', '统御', 'cha', 'charisma', 'will', 'presence', 'aura'];

  let bestAttrVal = 0;
  for (const [k, v] of Object.entries(attrs)) {
    const lk = String(k).toLowerCase();
    const num = Number(v);
    if (!Number.isFinite(num)) continue;
    if (auraKeys.some((ak) => lk.includes(ak))) {
      bestAttrVal = Math.max(bestAttrVal, num);
    }
  }
  if (bestAttrVal === 0) {
    const allVals = Object.values(attrs).map(Number).filter(Number.isFinite);
    if (allVals.length > 0) bestAttrVal = Math.max(...allVals);
  }

  // 属性加值：若属性采用 1..20 标准（常见 8..16），折算 (val - 8) / 2 向下取整，下限 0；若采用 1..100 折算 / 15
  let attrBonus = 0;
  if (bestAttrVal > 25) {
    attrBonus = Math.floor(bestAttrVal / 15);
  } else if (bestAttrVal > 0) {
    attrBonus = Math.max(0, Math.floor((bestAttrVal - 8) / 2));
  }

  // 技能加值：检索口才/先声夺人/社联周旋/威慑/说服/洞察/侦查等已点技能
  const skillRegex =
    mode === 'insight'
      ? /洞察|侦查|观势|望气|识微|溯源|考据|破译|推理|感知|审讯/
      : /先声夺人|口才|周旋|唬骗|威慑|说服|交涉|魅力|统御|演说|领袖|气场|鼓舞/;

  let skillBonus = 0;
  const skillPools = [];
  if (state && state.progression && Array.isArray(state.progression.skills)) {
    skillPools.push(...state.progression.skills);
  }
  if (player.skills && typeof player.skills === 'object') {
    if (Array.isArray(player.skills)) {
      skillPools.push(...player.skills);
    } else {
      for (const [k, v] of Object.entries(player.skills)) {
        if (typeof v === 'number') {
          skillPools.push({ name: k, level: v, bonus: v });
        } else if (v && typeof v === 'object') {
          skillPools.push({ name: v.name || k, ...v });
        }
      }
    }
  }
  for (const sk of skillPools) {
    if (!sk) continue;
    const text = `${sk.name || ''} ${sk.id || ''} ${sk.desc || ''}`;
    if (skillRegex.test(text)) {
      const lv = Number(sk.bonus ?? sk.level ?? 0);
      if (Number.isFinite(lv) && lv > 0) {
        skillBonus = Math.max(skillBonus, Math.min(6, Math.trunc(lv)));
      }
    }
  }

  // 等级威望加值
  const level = Math.max(
    1,
    Math.trunc(Number((state && state.progression && state.progression.level) || player.level || 1)),
  );
  const levelBonus = Math.min(5, Math.floor(level / 2));

  return attrBonus + skillBonus + levelBonus;
}

function buildInviteResponseLine(targetName, destName, approach, accepted, autoAccepted, goldOffer, customPitch) {
  if (autoAccepted) {
    return `「去『${destName}』？这种事哪用得着多问——你走前面，后背交给我，生死与共！」`;
  }
  if (accepted) {
    if (approach === 'affinity') {
      return `「既然是你亲自开口邀我去『${destName}』，那就算前面有再大风浪，我也陪你闯这一趟！」`;
    }
    if (approach === 'trust') {
      return `「信得过你的判断。去『${destName}』的装备我这就收拾，咱们并肩把这单拿下！」`;
    }
    if (approach === 'aura') {
      return `「……行，你这股笃定劲儿确实让人没法拒绝。算我一个，『${destName}』我跟定你了！」`;
    }
    return `「${goldOffer > 0 ? `出手这么阔绰（${goldOffer} 分红），` : ''}条件开得够实在！去『${destName}』这趟买卖我接了！」`;
  }
  if (approach === 'affinity') {
    return `「『${destName}』太危险了，我们现在的交情还没到能替你赌命的份上……等更熟些再说吧。」`;
  }
  if (approach === 'trust') {
    return `「不是我推辞，只是对『${destName}』的把握还不够充分，暂时无法放心把后背交出来。」`;
  }
  if (approach === 'aura') {
    return `「光靠气势可压不住『${destName}』里的硬茬子${customPitch ? '，你的说辞还差了点分寸' : ''}，这次我先留在后方接应。」`;
  }
  return `「这点酬劳去『${destName}』冒风险可划不来，要不加码分红，要不你另请高明吧。」`;
}

/**
 * 邀约同伴共闯副本判定（inviteCompanionToDungeon）：
 * - 生死相依（life-and-death-bond）/ 过命之交（blood-oath-allies）/ bypassTrustLock / immuneToBetrayal -> 自动秒同意（autoAccepted: true）！
 * - 否则计算 DC = 10 + dangerStars * 2 + (incapacitated ? 6 : 0) vs 1d20 + 所选邀约方式加值（affinity / trust / aura / reward）。
 * - 成功则加入 `state.worldMap.activeExpedition.squadIds`！
 */
export function inviteCompanionToDungeon(state, spec = {}, rng = defaultRng) {
  const wm = ensureWorldMap(state);
  const targetQuery = spec.targetActorId || spec.actorId || spec.target;
  const resolved = findActorByQuery(state, targetQuery);
  if (!resolved || resolved.isPlayer) {
    return { ok: false, accepted: false, code: 'COMPANION_NOT_FOUND', error: `找不到可邀约的同伴「${targetQuery || ''}」。` };
  }
  const { actor: target, actorId } = resolved;

  if (target.lifeStatus === 'dead' || target.lifeStatus === 'turned_hostile' || target.faction === 'hostile') {
    return {
      ok: false,
      accepted: false,
      code: 'ACTOR_UNAVAILABLE',
      error: `${target.name || actorId} 当前处于无法同行状态（${target.lifeStatus || target.faction}）。`,
    };
  }

  const dest =
    findLocation(wm, spec.destinationId || (wm.activeExpedition && wm.activeExpedition.destinationId))
    || wm.locations.find((l) => l.zoneType === 'dungeon')
    || findLocation(wm, wm.currentLocationId);

  if (!dest) {
    return { ok: false, accepted: false, code: 'DESTINATION_NOT_FOUND', error: '找不到目标副本或地点。' };
  }

  const approach = INVITE_APPROACHES[spec.approach] ? spec.approach : 'affinity';
  const goldOffer = Math.max(0, Math.trunc(Number(spec.goldOffer) || 0));
  const customPitch = cleanStr(spec.customPitch, '', 240);

  if (approach === 'reward' && goldOffer > 0 && state.economy && typeof state.economy.balance === 'number') {
    if (goldOffer > state.economy.balance) {
      return {
        ok: false,
        accepted: false,
        code: 'INSUFFICIENT_FUNDS',
        error: `承诺分红 ${goldOffer} 超过了当前可用资金（${state.economy.balance}）。`,
      };
    }
  }

  const pcId = getPcId(state);
  if (!wm.activeExpedition || wm.activeExpedition.destinationId !== dest.id || wm.activeExpedition.status === 'returned') {
    wm.activeExpedition = {
      destinationId: dest.id,
      destinationName: dest.name,
      dangerStars: dest.dangerStars,
      squadIds: [pcId],
      startedAt: nowIso(),
      status: 'assembling',
      invitedResults: {},
    };
  }
  if (!wm.activeExpedition.squadIds.includes(pcId)) {
    wm.activeExpedition.squadIds.unshift(pcId);
  }
  if (!wm.activeExpedition.invitedResults || typeof wm.activeExpedition.invitedResults !== 'object') {
    wm.activeExpedition.invitedResults = {};
  }

  const dangerStars = clamp(Math.trunc(Number(dest.dangerStars) || 0), 0, 5);
  const dc = 10 + dangerStars * 2 + (target.lifeStatus === 'incapacitated' ? 6 : 0);
  const bypassCheck = checkCompanionAutoAcceptBypass(target);

  let accepted = false;
  let autoAccepted = false;
  let roll = null;
  let modifier = 0;
  let total = null;

  if (bypassCheck.bypass) {
    accepted = true;
    autoAccepted = true;
    roll = 20;
    modifier = 0;
    total = dc;
  } else {
    roll = 1 + Math.floor(safeRandom(rng) * 20);
    const rel = (target.relationship && typeof target.relationship === 'object') ? target.relationship : {};
    if (approach === 'affinity') {
      modifier = Math.floor((Number(rel.affinity) || 0) / 15);
    } else if (approach === 'trust') {
      modifier = Math.floor((Number(rel.trust) || 0) / 15);
    } else if (approach === 'aura') {
      modifier = computePlayerAuraOrInsightBonus(state, 'aura');
    } else if (approach === 'reward') {
      modifier = Math.min(10, Math.floor(goldOffer / 30));
    }
    total = roll + modifier;
    accepted = total >= dc;
  }

  if (accepted) {
    if (!wm.activeExpedition.squadIds.includes(actorId)) {
      wm.activeExpedition.squadIds.push(actorId);
    }
    if (!autoAccepted && approach === 'reward' && goldOffer > 0 && state.economy && typeof state.economy.balance === 'number') {
      state.economy.balance -= goldOffer;
      state.economy.totalSpent = (Number(state.economy.totalSpent) || 0) + goldOffer;
      if (Array.isArray(state.economy.ledger)) {
        state.economy.ledger.push({
          id: `exp-offer-${Date.now().toString(36)}`,
          type: 'spend',
          amount: -goldOffer,
          currencyName: state.economy.currencyName || '金币',
          note: `邀约 ${target.name || actorId} 共赴「${dest.name}」分红预付`,
          time: nowIso(),
        });
      }
    }
  }

  wm.activeExpedition.invitedResults[actorId] = {
    accepted,
    autoAccepted,
    approach,
    roll,
    modifier,
    total,
    dc,
    time: nowIso(),
  };

  const targetName = target.name || actorId;
  const responseLine = buildInviteResponseLine(targetName, dest.name, approach, accepted, autoAccepted, goldOffer, customPitch);
  const approachMeta = INVITE_APPROACHES[approach];
  const checkNote = autoAccepted
    ? `💞 ${bypassCheck.reason}`
    : `${approachMeta.icon} ${approachMeta.label}判定：1d20(${roll}) ${modifier >= 0 ? `+ ${modifier}` : `- ${Math.abs(modifier)}`} = ${total} vs DC ${dc}（危险度 ${'★'.repeat(Math.max(1, dangerStars))}）`;

  const followupPrompt = accepted
    ? `【副本邀约成功 · ${dest.name}】${getPcName(state)}以「${approachMeta.label}」邀约 ${targetName} 同去「${dest.name}」${customPitch ? `（说辞：「${customPitch}」）` : ''}，结果：${checkNote} → ✅ 应邀入队！${targetName}回应：${responseLine} 当前远征小队成员：${wm.activeExpedition.squadIds.join('、')}。`
    : `【副本邀约婉拒 · ${dest.name}】${getPcName(state)}以「${approachMeta.label}」邀约 ${targetName} 同去「${dest.name}」${customPitch ? `（说辞：「${customPitch}」）` : ''}，结果：${checkNote} → ❌ 暂未答应。${targetName}回应：${responseLine} ${targetName}将继续留在原地/日常区域自主活动。`;

  wm.travelLog.push({
    time: nowIso(),
    type: 'invite_dungeon',
    toId: dest.id,
    summary: `${targetName} ${accepted ? (autoAccepted ? '💞 秒同意入队' : '✅ 应邀入队') : '❌ 婉拒邀约'}（${dest.name} · ${checkNote}）`,
  });
  appendMapLog(state, '副本邀约', `${targetName} → 「${dest.name}」：${accepted ? '应邀入队' : '婉拒'}（${checkNote}）`);
  wm.updatedAt = nowIso();

  return {
    ok: true,
    accepted,
    autoAccepted,
    bypassReason: bypassCheck.reason || '',
    roll,
    modifier,
    dc,
    total,
    approach,
    goldOffer,
    targetActorId: actorId,
    targetName,
    destinationId: dest.id,
    destinationName: dest.name,
    dangerStars,
    responseLine,
    squadIds: wm.activeExpedition.squadIds.slice(),
    activeExpedition: wm.activeExpedition,
    followupPrompt,
  };
}

/**
 * 率领远征小队正式进入副本（enterDungeon）：
 * - 将 `activeExpedition.squadIds` 全员同步移至副本节点；
 * - 未入队同伴留在各自原本位置，自动更新 `state.squadTopology` 为分队拓扑；
 * - 立即触发一轮 `simulateOffscreenCompanions` 为留守同伴生成平行视角旁白！
 */
export function enterDungeon(state, destinationId = null, options = {}, rng = defaultRng) {
  const wm = ensureWorldMap(state);
  const destId = destinationId || (wm.activeExpedition && wm.activeExpedition.destinationId);
  const dest = findLocation(wm, destId) || wm.locations.find((l) => l.zoneType === 'dungeon');
  if (!dest) {
    return { ok: false, code: 'DESTINATION_NOT_FOUND', error: `找不到目标副本「${destId || ''}」。` };
  }

  if (dest.fogState !== 'unlocked') {
    unlockLocationFog(state, dest.id, '率队踏入副本', 'unlocked');
  }

  const pcId = getPcId(state);
  let squadIds = [pcId];
  if (Array.isArray(options && options.squadIds) && options.squadIds.length > 0) {
    squadIds = Array.from(new Set([pcId, ...options.squadIds.map(String)]));
  } else if (wm.activeExpedition && wm.activeExpedition.destinationId === dest.id && Array.isArray(wm.activeExpedition.squadIds)) {
    squadIds = Array.from(new Set([pcId, ...wm.activeExpedition.squadIds]));
  }

  wm.activeExpedition = {
    destinationId: dest.id,
    destinationName: dest.name,
    dangerStars: dest.dangerStars,
    squadIds,
    startedAt: (wm.activeExpedition && wm.activeExpedition.startedAt) || nowIso(),
    status: 'in_dungeon',
    invitedResults: (wm.activeExpedition && wm.activeExpedition.invitedResults) || {},
  };

  // 将远征小队成员全部移动至副本节点
  for (const sid of squadIds) {
    wm.actorLocations[sid] = dest.id;
    if (sid === pcId && pcId !== 'pc') wm.actorLocations.pc = dest.id;
  }
  wm.currentLocationId = dest.id;
  if (dest.realmId) wm.currentRealmId = dest.realmId;

  // 确认留守同伴名单（若某留守同伴此前恰巧在同一副本，退回其住处或枢纽以清晰分离 POV）
  const stayingBehindIds = [];
  const fallbackSafeLoc = wm.locations.find((l) => l.zoneType === 'hub' && l.id !== dest.id) || wm.locations[0];
  for (const member of getActiveParty(state)) {
    const aid = member.id || member.name;
    if (!squadIds.includes(aid)) {
      if (wm.actorLocations[aid] === dest.id) {
        wm.actorLocations[aid] = wm.actorHomes[aid] || fallbackSafeLoc.id;
      }
      stayingBehindIds.push(aid);
    }
  }

  const squadTopology = syncSquadTopologyFromWorldMap(state, `率队进入副本「${dest.name}」（主视角 ${squadIds.length} 人，留守 ${stayingBehindIds.length} 人）`);
  const offscreenNarratives = simulateOffscreenCompanions(state, rng);
  wm.updatedAt = nowIso();

  const squadNames = squadIds.map((id) => {
    if (id === pcId || id === 'pc') return getPcName(state);
    const m = getActiveParty(state).find((a) => a.id === id || a.name === id);
    return (m && m.name) || id;
  });

  const summary = `⚔️ 远征小队【${squadNames.join('、')}】正式踏入「${dest.name}」（${'★'.repeat(Math.max(1, dest.dangerStars || 1))}）！${stayingBehindIds.length > 0 ? `其余 ${stayingBehindIds.length} 位留守同伴正于大世界各处自主行动。` : '全员齐出并肩作战！'}`;
  wm.travelLog.push({ time: nowIso(), type: 'enter_dungeon', toId: dest.id, summary });
  appendMapLog(state, '进入副本', summary);

  return {
    ok: true,
    destination: dest,
    squadIds,
    squadNames,
    stayingBehindIds,
    activeExpedition: wm.activeExpedition,
    squadTopology,
    offscreenNarratives,
    summary,
  };
}

/**
 * 从副本凯旋返回据点/居所（returnToBase）。
 */
export function returnToBase(state, options = {}) {
  const wm = ensureWorldMap(state);
  const pcId = getPcId(state);
  const baseLoc =
    (options && options.destinationId && findLocation(wm, options.destinationId))
    || findLocation(wm, wm.actorHomes[pcId])
    || wm.locations.find((l) => l.zoneType === 'hub' && l.fogState === 'unlocked')
    || wm.locations[0];

  if (!baseLoc) {
    return { ok: false, code: 'BASE_NOT_FOUND', error: '找不到可返回的据点。' };
  }

  const squadIds =
    wm.activeExpedition && Array.isArray(wm.activeExpedition.squadIds) && wm.activeExpedition.squadIds.length > 0
      ? wm.activeExpedition.squadIds.slice()
      : [pcId];

  for (const sid of squadIds) {
    wm.actorLocations[sid] = baseLoc.id;
    if (sid === pcId && pcId !== 'pc') wm.actorLocations.pc = baseLoc.id;
  }
  wm.currentLocationId = baseLoc.id;
  if (baseLoc.realmId) wm.currentRealmId = baseLoc.realmId;

  if (wm.activeExpedition) {
    wm.activeExpedition.status = 'returned';
    wm.activeExpedition.returnedAt = nowIso();
  }

  const squadTopology = syncSquadTopologyFromWorldMap(state, `从远征返回「${baseLoc.name}」`);
  wm.updatedAt = nowIso();

  const summary = `🏡 远征小队已安全撤回「${baseLoc.name}」（共 ${squadIds.length} 人归位）。`;
  wm.travelLog.push({ time: nowIso(), type: 'return_base', toId: baseLoc.id, summary });
  appendMapLog(state, '返回据点', summary);

  return {
    ok: true,
    destination: baseLoc,
    squadIds,
    activeExpedition: wm.activeExpedition,
    squadTopology,
    summary,
  };
}

/* -------------------------------------------------------------------------- */
/* 7. 多视角平行旁白引擎（simulateOffscreenCompanions / normalizeOffscreen）    */
/* -------------------------------------------------------------------------- */

const OFFSCREEN_ACTIVITY_TEMPLATES = Object.freeze({
  home: [
    { tag: '日常休整', line: (names, loc) => `${names}留在「${loc.name}」泡了一壶热茶、细细整备随身物件，顺手整理了近来收集到的零碎线索。`, clue: '休整完毕，随时可响应下一次紧急传讯。' },
    { tag: '守家留守', line: (names, loc) => `${names}在「${loc.name}」照看大本营与补给清单，不时朝窗外张望，默默替远行的你留着一盏晚归的灯。`, clue: '大本营一切安稳，补给储备完好。' },
  ],
  daily: [
    { tag: '坊市采买', line: (names, loc) => `${names}顺路拐进「${loc.name}」挑了些实用补给，还在摊位旁顺耳听到了几句耐人寻味的风声。`, clue: (loc) => `带回了关于「${(loc.lootTags && loc.lootTags[0]) || loc.region}」的鲜活市井情报。` },
    { tag: '情报打探', line: (names, loc) => `${names}在「${loc.name}」点了一杯饮品静静旁观来往行人，不动声色地记下了几道可疑身影的去向。`, clue: (loc) => `在「${loc.name}」捕获到一条可后续追查的支线动向。` },
  ],
  hub: [
    { tag: '暗中查证', line: (names, loc) => `${names}守在「${loc.name}」核对最新布告与往来人流，提前替你们画好了撤退与接应路线。`, clue: '已稳住后方枢纽局势，并备妥接应方案。' },
    { tag: '磨砺技艺', line: (names, loc) => `${names}在「${loc.name}」独自复盘过往战局并反复演练起手式，气势比昨日又凝实了几分。`, clue: '下次并肩作战时默契与援护状态更佳。' },
  ],
  dungeon: [
    { tag: '外围侦察', line: (names, loc) => `${names}在「${loc.name}」外围悄然踩点，留下几道只有自己人能看懂的暗记后迅速撤离。`, clue: (loc) => `摸清了「${loc.name}」外围一处巡逻空隙。` },
  ],
  secret: [
    { tag: '秘境寻幽', line: (names, loc) => `${names}循着旧笔记独自探访「${loc.name}」边缘，隐约察觉到一缕异样灵韵波动。`, clue: (loc) => `记录下了「${loc.name}」的奇异异象。` },
  ],
});

/**
 * 清洗与规范化多视角平行旁白列表（支持 AI GM 在 `trpg_update action="scene"` 中直接传入）。
 */
export function normalizeOffscreenNarratives(rawList, state = null) {
  if (!Array.isArray(rawList) || rawList.length === 0) return [];
  const wm = state && state.worldMap && Array.isArray(state.worldMap.locations) ? state.worldMap : null;
  const out = [];

  for (const raw of rawList) {
    if (!raw || typeof raw !== 'object') continue;
    const narration = cleanStr(raw.narration || raw.text || raw.summary || raw.content, '', 420);
    if (!narration) continue;

    let loc = null;
    if (wm) {
      loc = findLocation(wm, raw.locationId || raw.locationName || raw.location);
    }
    const locationId = cleanStr(raw.locationId, (loc && loc.id) || 'offscreen-loc', 80);
    const locationName = cleanStr(raw.locationName || raw.location, (loc && loc.name) || '另一处地点', 80);

    const rawActorIds = Array.isArray(raw.actorIds)
      ? raw.actorIds
      : (raw.actorId ? [raw.actorId] : []);
    const rawActorNames = Array.isArray(raw.actorNames)
      ? raw.actorNames
      : (raw.actorName ? [raw.actorName] : []);

    const actorIds = [];
    const actorNames = [];
    for (const aid of rawActorIds) {
      const s = cleanStr(String(aid || ''), '', 60);
      if (!s) continue;
      actorIds.push(s);
      if (state) {
        const found = findActorByQuery(state, s);
        if (found && found.actor && found.actor.name && !actorNames.includes(found.actor.name)) {
          actorNames.push(found.actor.name);
        }
      }
    }
    for (const nm of rawActorNames) {
      const s = cleanStr(String(nm || ''), '', 60);
      if (!s) continue;
      if (!actorNames.includes(s)) actorNames.push(s);
      if (state && actorIds.length < actorNames.length) {
        const found = findActorByQuery(state, s);
        if (found && found.actorId && !actorIds.includes(found.actorId)) {
          actorIds.push(found.actorId);
        }
      }
    }
    if (actorNames.length === 0 && actorIds.length > 0) {
      actorNames.push(...actorIds);
    }

    const activityTag = cleanStr(raw.activityTag || raw.tag || raw.activity, '平行动态', 40);
    const clueOrImpact = cleanStr(raw.clueOrImpact || raw.clue || raw.impact, '', 200);

    out.push({
      locationId,
      locationName,
      actorIds,
      actorNames,
      activityTag,
      narration,
      ...(clueOrImpact ? { clueOrImpact } : {}),
    });

    if (out.length >= 6) break;
  }
  return out;
}

/**
 * 模拟所有不在主角当前地点的留守/未受邀同伴的自主行动，生成结构化平行视角旁白 `offscreenNarratives`！
 */
export function simulateOffscreenCompanions(state, rng = defaultRng) {
  const wm = ensureWorldMap(state);
  const pcLocId = wm.currentLocationId;
  const party = getActiveParty(state);

  const offscreenActors = [];
  for (const member of party) {
    const aid = member.id || member.name;
    const locId = wm.actorLocations[aid] || wm.actorHomes[aid] || pcLocId;
    if (locId === pcLocId) continue;

    // 45% 概率在自身居所与邻近安全日常/枢纽节点之间自然走动，让整个世界鲜活运转
    let nextLoc = findLocation(wm, locId) || findLocation(wm, wm.actorHomes[aid]);
    if (nextLoc && safeRandom(rng) < 0.45) {
      const safeChoices = (nextLoc.connectedIds || [])
        .map((id) => findLocation(wm, id))
        .filter(
          (n) =>
            n
            && n.id !== pcLocId
            && (n.zoneType === 'home' || n.zoneType === 'daily' || n.zoneType === 'hub'),
        );
      if (safeChoices.length > 0) {
        nextLoc = pickOne(safeChoices, rng);
        wm.actorLocations[aid] = nextLoc.id;
      }
    }
    if (nextLoc) {
      offscreenActors.push({ actor: member, actorId: aid, location: nextLoc });
    }
  }

  if (offscreenActors.length === 0) {
    wm.lastOffscreenNarratives = [];
    if (state.scene && typeof state.scene === 'object') {
      state.scene.offscreenNarratives = [];
    }
    return [];
  }

  // 按所在地点聚合（同处一地的留守同伴合写为一段生动群像旁白）
  const grouped = new Map();
  for (const entry of offscreenActors) {
    const lid = entry.location.id;
    if (!grouped.has(lid)) {
      grouped.set(lid, { location: entry.location, actors: [] });
    }
    grouped.get(lid).actors.push(entry);
  }

  const rawNarratives = [];
  for (const { location, actors } of grouped.values()) {
    const actorIds = actors.map((a) => a.actorId);
    const actorNames = actors.map((a) => a.actor.name || a.actorId);
    const nameJoin = actorNames.join('与');
    const tplPool = OFFSCREEN_ACTIVITY_TEMPLATES[location.zoneType] || OFFSCREEN_ACTIVITY_TEMPLATES.daily;
    const picked = pickOne(tplPool, rng) || tplPool[0];
    const narration = picked.line(nameJoin, location);
    const clueOrImpact = typeof picked.clue === 'function' ? picked.clue(location) : picked.clue;
    rawNarratives.push({
      locationId: location.id,
      locationName: location.name,
      actorIds,
      actorNames,
      activityTag: picked.tag,
      narration,
      clueOrImpact,
    });
  }

  const normalized = normalizeOffscreenNarratives(rawNarratives, state);
  wm.lastOffscreenNarratives = normalized;
  if (state.scene && typeof state.scene === 'object') {
    state.scene.offscreenNarratives = normalized;
  }
  syncSquadTopologyFromWorldMap(state, '更新留守同伴大世界动态');
  wm.updatedAt = nowIso();
  return normalized;
}

/* -------------------------------------------------------------------------- */
/* 8. 前端地图看板摘要、AI GM 提示词编译与统一 map_action 调度器                 */
/* -------------------------------------------------------------------------- */

/**
 * 为前端「🗺 世界地图 · 已解锁地图看板 & 地点深度操作台」生成结构化只读视图快照。
 */
export function getWorldMapOverview(state) {
  const wm = ensureWorldMap(state);
  const currentLocation = findLocation(wm, wm.currentLocationId);
  const currentRealm = wm.realms.find((r) => r.id === wm.currentRealmId) || wm.realms[0] || null;

  const actorWhereabouts = {};
  for (const loc of wm.locations) {
    actorWhereabouts[loc.id] = getActorsAtLocation(state, loc.id).map((a) => ({
      actorId: a.actorId,
      name: a.name,
      isPlayer: a.isPlayer,
    }));
  }

  const unlockedLocations = wm.locations.filter((l) => l.fogState === 'unlocked');
  const rumoredLocations = wm.locations.filter((l) => l.fogState === 'rumored');
  const hiddenCount = wm.locations.filter((l) => l.fogState === 'hidden').length;

  return {
    version: wm.version,
    genreKey: wm.genreKey,
    worldTitle: wm.worldTitle,
    mapTopology: wm.mapTopology,
    currentRealmId: wm.currentRealmId,
    currentRealm,
    realms: wm.realms,
    currentLocationId: wm.currentLocationId,
    currentLocation,
    explorationStats: wm.explorationStats,
    unlockedLocations,
    rumoredLocations,
    hiddenCount,
    actorLocations: { ...wm.actorLocations },
    actorHomes: { ...wm.actorHomes },
    actorWhereabouts,
    activeExpedition: wm.activeExpedition,
    lastOffscreenNarratives: wm.lastOffscreenNarratives || [],
  };
}

/**
 * 编译注入 AI GM 系统提示词的《大世界地图与多视角叙事指令》片段（compileWorldMapPrompt）。
 */
export function compileWorldMapPrompt(state) {
  const wm = ensureWorldMap(state);
  const cur = findLocation(wm, wm.currentLocationId);
  const curRealm = wm.realms.find((r) => r.id === wm.currentRealmId);
  const stats = wm.explorationStats || recomputeExplorationStats(wm);

  const presentHere = cur ? getActorsAtLocation(state, cur.id) : [];
  const presentNames = presentHere.map((a) => a.name).join('、') || getPcName(state);

  const neighbors = cur
    ? (cur.connectedIds || []).map((id) => findLocation(wm, id)).filter(Boolean)
    : [];
  const neighborLines = neighbors
    .map((n) => {
      if (n.fogState === 'unlocked') {
        const star = n.dangerStars > 0 ? ` ${'★'.repeat(n.dangerStars)}` : '';
        return `  - [✅已解锁] ${n.name}（${ZONE_TYPES[n.zoneType].label}${star} · ${n.travelTimeLabel} · id=${n.id}）`;
      }
      if (n.fogState === 'rumored') {
        return `  - [🌫迷雾传闻] ${n.name}（传闻：${n.rumorText} · id=${n.id}）`;
      }
      return `  - [⬛未知深雾] 尚未探明的邻近暗径（需探索解锁）`;
    })
    .join('\n');

  const stayingLines = [];
  for (const member of getActiveParty(state)) {
    const aid = member.id || member.name;
    const lid = wm.actorLocations[aid];
    if (lid && lid !== wm.currentLocationId) {
      const mloc = findLocation(wm, lid);
      stayingLines.push(`  - ${member.name || aid}（id=${aid}）：当前位于「${mloc ? mloc.name : lid}」`);
    }
  }

  const realmBlock =
    wm.mapTopology === 'multi-realm'
      ? `位面拓扑：多位面穿梭（当前位面：${curRealm ? curRealm.name : wm.currentRealmId}；已解锁位面：${wm.realms.filter((r) => r.unlocked).map((r) => r.name).join(' / ')}；未解锁位面：${wm.realms.filter((r) => !r.unlocked).map((r) => r.name).join(' / ') || '无'}）\n`
      : `位面拓扑：非线性迷雾大世界（迷雾探索进度：已解锁 ${stats.unlockedCount} / ${stats.totalCount} · ${stats.percent}%，迷雾传闻 ${stats.rumoredCount} 处）\n`;

  const expBlock =
    wm.activeExpedition && wm.activeExpedition.status !== 'returned'
      ? `当前远征小队（主视角 Primary POV）：目标「${wm.activeExpedition.destinationName}」（${'★'.repeat(Math.max(1, wm.activeExpedition.dangerStars || 1))} · 状态：${wm.activeExpedition.status}）｜同行成员 ID：${wm.activeExpedition.squadIds.join(', ')}\n`
      : '';

  return [
    `### 🗺 文本世界地图与多视角平行叙事规则（World Atlas v${WORLD_MAP_VERSION}）`,
    `世界图谱：${wm.worldTitle}`,
    realmBlock.trim(),
    cur
      ? `当前地点：「${cur.name}」（id=${cur.id} · ${ZONE_TYPES[cur.zoneType].label} · ${cur.dangerStars > 0 ? '★'.repeat(cur.dangerStars) : '安全区'}）｜氛围：${cur.atmosphere}\n当前同地角色（主视角 Primary POV）：${presentNames}`
      : `当前同地角色（主视角 Primary POV）：${presentNames}`,
    expBlock ? expBlock.trim() : null,
    neighborLines ? `邻接路径与周边迷雾：\n${neighborLines}` : null,
    stayingLines.length > 0
      ? `异地留守/未同行同伴（必须通过平行视角旁白呈现，禁止隔空瞬移插话）：\n${stayingLines.join('\n')}`
      : '异地留守同伴：无（当前全员同处一地）。',
    `【GM 必须遵守的地图与多视角铁律】`,
    `1. 主视角（Primary POV）：深入描写主角与当前同地/远征小队成员的细腻互动与战斗，绝不让身处其他地点的同伴无故闪现插话。`,
    `2. 平行视角旁白（offscreenNarratives）：只要存在异地留守同伴，每回合调用 trpg_update action="scene" 时必须附带 1–2 条 offscreenNarratives: [{ locationId, locationName, actorIds, actorNames, activityTag, narration, clueOrImpact }]，用「📡 平行视角旁白 · 此时另一边……」简练交代他们各自的独立动态或收获！`,
    `3. 自由探索与副本邀约：玩家随时可自由在已解锁地点间移动、回家休整恢复状态、探索驱散迷雾，或通过好感/信赖/霸气/分红邀约同伴共闯高星级副本。`,
    `4. 地图状态同步：当剧情发生转场、揭晓新地点、解锁位面或同伴离队走动时，主动调用 trpg_update action="map_action"（subAction 支持 travel / unlock_location / unlock_realm / register_location / move_actor / enter_dungeon / return_base）。`,
  ]
    .filter(Boolean)
    .join('\n');
}

/**
 * 统一地图动作调度器（供 @plugin / @server / @mobile-apk 的 `map_action` 工具与 `/map` 接口直接调用）。
 */
export function applyWorldMapAction(state, spec = {}, rng = defaultRng) {
  ensureWorldMap(state);
  const sub = cleanStr(spec.subAction || spec.action || spec.op, '', 40).toLowerCase().replace(/_/g, '-');

  switch (sub) {
    case 'travel':
      return travelToLocation(state, spec);
    case 'travel-realm':
    case 'realm-jump':
      return travelToRealm(state, spec, rng);
    case 'unlock-location':
    case 'unlock-fog':
      return unlockLocationFog(state, spec.locationId || spec.destinationId || spec.id, spec.reason || '', spec.targetFogState || 'unlocked');
    case 'unlock-realm':
      return unlockRealm(state, spec.realmId || spec.id, spec.reason || '');
    case 'explore':
    case 'explore-location':
      return exploreCurrentLocation(state, spec, rng);
    case 'rest-home':
    case 'rest':
      return restAtHome(state, spec);
    case 'invite-dungeon':
    case 'invite':
      return inviteCompanionToDungeon(state, spec, rng);
    case 'enter-dungeon':
      return enterDungeon(state, spec.destinationId || spec.locationId, spec, rng);
    case 'return-base':
    case 'return':
      return returnToBase(state, spec);
    case 'register-location':
      return registerMapLocation(state, spec.location || spec);
    case 'move-actor':
      return moveActorToLocation(state, spec);
    case 'location-action':
    case 'perform-action':
      return performLocationAction(state, spec, rng);
    case 'simulate-offscreen':
      return { ok: true, offscreenNarratives: simulateOffscreenCompanions(state, rng) };
    default:
      return {
        ok: false,
        code: 'UNKNOWN_MAP_ACTION',
        error: `未知的地图子动作「${sub || '(空)'}」，支持：travel, travel-realm, unlock-location, unlock-realm, explore, rest-home, invite-dungeon, enter-dungeon, return-base, register-location, move-actor, location-action, simulate-offscreen。`,
      };
  }
}
