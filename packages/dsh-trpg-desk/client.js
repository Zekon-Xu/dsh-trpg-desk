window.__ModuleLoader__.load({
  id: '@local/dsh-trpg-desk',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useCallback, useEffect, useState } = React;

    const NS = 'dshTrpgDesk';
    const ENDPOINT = '/dsh-trpg/state';
    const CHOICE_ENDPOINT = '/dsh-trpg/choose';
    const CAMPAIGNS_ENDPOINT = '/dsh-trpg/campaigns';
    const CAMPAIGN_WIZARD_ENDPOINT = '/dsh-trpg/campaigns/wizard';
    const CAMPAIGN_FROM_PRESET_ENDPOINT = '/dsh-trpg/campaigns/from-preset';
    const CAMPAIGN_ACTIVATE_ENDPOINT = '/dsh-trpg/campaigns/activate';
    const CAMPAIGN_RENAME_ENDPOINT = '/dsh-trpg/campaigns/rename';
    const CAMPAIGN_DELETE_ENDPOINT = '/dsh-trpg/campaigns/delete';
    const SCENE_MANAGE_ENDPOINT = '/dsh-trpg/scene-manage';
    const PRESETS_ENDPOINT = '/dsh-trpg/presets';
    const DIRECTOR_ENDPOINT = '/dsh-trpg/director';
    const DIRECTOR_AUTH_ENDPOINT = '/dsh-trpg/director-auth';
    const MANUAL_ROLL_ENDPOINT = '/dsh-trpg/roll-manual';
    const SHOP_ENDPOINT = '/dsh-trpg/shop';
    const CARDS_ENDPOINT = '/dsh-trpg/cards';
    const SKILLS_ENDPOINT = '/dsh-trpg/skills';
    const VERIFY_SHEET_ENDPOINT = '/dsh-trpg/verify-sheet';
    const TRAITS_ENDPOINT = '/dsh-trpg/traits';
    const SOCIAL_ENDPOINT = '/dsh-trpg/social';
    const MAP_ENDPOINT = '/dsh-trpg/map';
    const NPCS_ENDPOINT = '/dsh-trpg/npcs';
    const PERCEIVED_ENDPOINT = '/dsh-trpg/perceived';
    const MODEL_CONFIG_ENDPOINT = '/dsh-trpg/model-config';
    const CONFIG_EXPORT_ENDPOINT = '/dsh-trpg/config/export';
    const CONFIG_IMPORT_ENDPOINT = '/dsh-trpg/config/import';
    const UPDATE_CHECK_ENDPOINT = '/dsh-trpg/update/check';
    const UPDATE_APPLY_ENDPOINT = '/dsh-trpg/update/apply';
    const VAULT_ENDPOINT = '/dsh-trpg/vault';
    const VAULT_UPLOAD_ENDPOINT = '/dsh-trpg/vault/upload';
    const VAULT_DOWNLOAD_ENDPOINT = '/dsh-trpg/vault/download';
    const VAULT_DELETE_ENDPOINT = '/dsh-trpg/vault/delete';
    const FONT_ENDPOINT = '/dsh-trpg/font/maple';

    const MP_STATUS_ENDPOINT = '/dsh-trpg/mp/status';
    const MP_CONNECT_ENDPOINT = '/dsh-trpg/mp/connect';
    const MP_RESYNC_ENDPOINT = '/dsh-trpg/mp/resync';
    const MP_CREATE_ROOM_ENDPOINT = '/dsh-trpg/mp/create-room';
    const MP_JOIN_ROOM_ENDPOINT = '/dsh-trpg/mp/join-room';
    const MP_LEAVE_ROOM_ENDPOINT = '/dsh-trpg/mp/leave-room';
    const MP_CLAIM_ENDPOINT = '/dsh-trpg/mp/claim';
    const MP_SETTLE_ENDPOINT = '/dsh-trpg/mp/settle';
    const MP_MODE_ENDPOINT = '/dsh-trpg/mp/mode';
    const MP_TRANSFER_HOST_ENDPOINT = '/dsh-trpg/mp/transfer-host';
    const MP_AUTOPILOT_ENDPOINT = '/dsh-trpg/mp/autopilot';
    const MP_AWAY_DIGEST_ENDPOINT = '/dsh-trpg/mp/away-digest';

    const RESUME_TEXT = '继续跑团，读取存档。';

    const WIZARD_GENRES = [
      { id: 'fantasy', label: '奇幻冒险', desc: '古城遗迹、迷雾委托与旅途羁绊', hint: '边境古城近来频现迷雾与失踪委托，一封署名不明的羊皮信将旅人引向废弃钟楼。' },
      { id: 'cyberpunk', label: '赛博都市', desc: '霓虹雨夜、义体黑客与巨企暗影', hint: '霓虹雨夜的下城区，一段加密记忆芯片在黑市流转，巨企安保已封锁第三街区。' },
      { id: 'mystery', label: '悬疑调查', desc: '孤岛旧案、封锁现场与蛛丝马迹', hint: '暴风雨切断了海岛庄园与外界的联络，午夜钟声响起后，收藏室里的关键证物不翼而飞。' },
      { id: 'xianxia', label: '仙侠江湖', desc: '山门奇遇、古碑异象与快意恩仇', hint: '山门大比前夕，尘封多年的古碑忽然浮现裂纹，山下客栈聚集了各怀心思的江湖客。' },
      { id: 'space', label: '太空歌剧', desc: '星舰远航、未知星域与古老信标', hint: '远航勘探船在未知星域接收到古老跃迁信标的求救脉冲，休眠舱逐一唤醒船员。' },
      { id: 'infinite', label: '无限流闯关', desc: '主神空间大跳关、轮回商城与支线徽章', hint: '银白中枢空间倒计时归零，传送光柱将小队投向第一场未知试炼副本。' },
      { id: 'cozy', label: '日常养老与恋爱', desc: '治愈慢生活、合租群像与细腻羁绊', hint: '搬进海风或星光环绕的新屋檐第一天，性格迥异的同伴与室友推开了门。' },
      { id: 'custom', label: '自定义', desc: '完全自由的世界观与题材', hint: '' },
    ];

    const WIZARD_RULES = [
      { id: 'narrative', label: '纯叙事无数值', desc: '专注剧情抉择、线索推理与人物关系，不设血条和复杂加值，仅关键悬念按需掷骰。' },
      { id: 'd20-light', label: 'D20 轻检定 + HP/资源', desc: '采用 1d20 + 修正 vs DC 可视化检定（支持能力卡助推与同伴援护），角色自带生命值与精力条。' },
      { id: 'custom-bars', label: '自定义属性与资源条', desc: '自由编辑角色的属性与资源条名称（如生命 / 理智 / 灵力 / 惬意值）及初始上限。' },
    ];

    const TONE_OPTIONS = [
      '悬疑紧凑',
      '轻松幽默',
      '硬核博弈',
      '群像羁绊',
      '恋爱修罗场',
      '探索解谜',
      '热血冒险',
      '细腻日常',
    ];

    const DEFAULT_DIRECTION_TEXT =
      '以玩家主角为中心展开群像互动跑团。采用正式跑团剧场分镜（【GM 场面】与【角色名 · 动作/神态】「台词」），在场同伴每拍具备自主行动与性格反应，不在场角色不强行插话；恋爱自由但不强行配对，不写露骨内容；登场角色均为成年人。';

    const DICT = {
      zh: {
        'nav.label': '跑团台',
        'page.eyebrow': '跑团台 v2.3.2 · 跨设备云同步 · 云端 AI 推演与深度扮演',
        'page.loading': '正在翻存档……',
        'page.errorTitle': '存档没翻出来',
        'page.badResponse': '存档返回的内容不是有效的 JSON。',
        'page.errorHelp': '可以重试，或回到对话检查存档目录（默认 ~/.dsh/trpg-data）。',
        'page.stale': '刷新失败，显示的是上次成功读取的存档。',
        'page.untitled': '未命名跑团',
        'page.retry': '再试一次',
        'page.refresh': '刷新',
        'page.back': '回到对话',
        'page.copy': '复制续玩口令',
        'page.copied': '已复制到剪贴板。粘贴到会话发送，GM 即可接上。',
        'page.copyFail': '复制失败，请手动输入：继续跑团，读取存档。',
        'page.rev': '修订',
        'page.updated': '更新',
        'page.note': '在「总览」点选选项或亲手掷骰即可行动：单人模式唤醒本机 AI 主持人，联机模式自动汇总至房间。',
        'page.fontcredit': '字体：Maple Mono CN SemiBold（SIL OFL 1.1）',
        'tab.overview': '总览',
        'tab.map': '🗺 世界地图',
        'tab.npcs': '🧑‍🤝‍🧑 NPC 看板',
        'tab.player': '主角卡',
        'tab.party': '同队',
        'tab.shop': '商店与卡牌',
        'tab.skills': '技能与成长',
        'tab.director': '导演配置',
        'tab.clues': '线索簿',
        'tab.choices': '选择',
        'tab.log': '战报',
        'tab.rolls': '骰点',
        'tab.mp': '联机',
        'tabs.label': '跑团视图',
        'campaign.current': '当前跑团',
        'campaign.select': '选择跑团',
        'campaign.new': '📚 剧本库 / 创世新团',
        'campaign.cancel': '收起剧本库',
        'campaign.created': '新团已创建并激活！',
        'campaign.switched': '已切到这个团。从下一句话起，GM 会读取它的存档。',
        'campaign.error': '操作未成功，请再试一次。',
        'campaign.titleRequired': '请先在第一步给新团起个名字。',
        'choices.title': '选择记录',
        'choices.empty': '还没走过什么岔路。等你在「总览」点下第一个选项，这里就会留下记录。',
        'choices.instruction': '每一次在「总览」点选或联机汇总的行动都会留在这里。',
        'choices.source.chat': '对话里选的',
        'choices.source.plugin': '面板点选',
        'choices.source.multiplayer': '联机小队汇总',
        'choices.context': '那会儿',
        'choices.errorStale': '选项已经更新，请刷新面板后再选。',
        'choices.errorSend': '点选没送出去，请稍后再试。',
        'choices.errorSession': '没找到接收选择的对话。请先在对话里发一句话，再回来点选。',
        'overview.multiple': '可多选',
        'overview.customPlaceholder': '或者，写一句你想做的事（支持对某位在场同伴说话或试探）……',
        'overview.submit': '说出口',
        'overview.pending': '已经开口了。GM 的回应会出现在对话里，这页也会自动刷新……',
        'kind.system': '系统',
        'kind.opening': '开场',
        'kind.scene': '场景',
        'kind.event': '事件',
        'kind.clue': '线索',
        'kind.choice': '抉择',
        'kind.battle': '战斗',
        'kind.note': '笔记',
        'kind.ending': '完结',
        'overview.scene': '此刻',
        'overview.goal': '眼下目标',
        'overview.choices': '你可以',
        'overview.clock': '倒计时',
        'overview.party': '同队速览',
        'overview.clues': '线索',
        'overview.empty': '这个场景还没有写摘要。',
        'overview.noChoices': '自由行动，或在下方输入你想做的事。',
        'overview.noClock': '暂无倒计时。',
        'label.hp': '生命',
        'label.qi': '精力',
        'label.guard': '防御',
        'label.resolve': '意志',
        'label.attrs': '属性',
        'label.skills': '熟练与特质',
        'label.abilities': '招式与能力',
        'label.items': '装备与物品',
        'label.conditions': '状态',
        'label.note': '备注',
        'label.quote': '口头禅',
        'label.path': '流派 / 专精',
        'label.realm': '阶位 / 境界',
        'label.status': '处境',
        'label.pages': '特殊卡槽',
        'label.cost': '消耗',
        'label.age': '岁',
        'label.noItems': '暂无随身物品。',
        'label.noAbilities': '尚未记录特殊能力。',
        'label.normal': '正常',
        'clues.title': '线索簿',
        'clues.empty': '线索簿还是空白，去故事里探索一番吧。',
        'clues.count': '条线索',
        'log.title': '战报',
        'log.empty': '战报还没开始写。',
        'rolls.title': '骰点记录',
        'rolls.empty': '还没有掷过骰子。',
        'rolls.dc': 'DC',
        'rolls.success': '成功',
        'rolls.failure': '失败',
        'rolls.critical': '大成功',
        'rolls.fumble': '大失败',
        'rolls.adv': '优势',
        'rolls.dis': '劣势',
        'party.title': '同队档案与底牌档案',
        'party.empty': '还没有队友登场。',
        'character.title': '主角卡',
        'character.missing': '这个团还没有主角卡。',
        'actor.ageUnit': '岁',
      },
      en: {
        'nav.label': 'TRPG Desk',
        'page.eyebrow': 'TRPG Desk v2.3.2 · Cross-Device Cloud Sync & Deep Roleplay',
        'page.loading': 'Loading save…',
        'page.errorTitle': 'Could not load save',
        'page.badResponse': 'The endpoint did not return valid JSON.',
        'page.errorHelp': 'Retry, or check the save directory (~/.dsh/trpg-data).',
        'page.stale': 'Refresh failed — showing last loaded save.',
        'page.untitled': 'Untitled campaign',
        'page.retry': 'Try again',
        'page.refresh': 'Refresh',
        'page.back': 'Back to chat',
        'page.copy': 'Copy resume phrase',
        'page.copied': 'Copied to clipboard.',
        'page.copyFail': 'Could not copy automatically.',
        'page.rev': 'rev',
        'page.updated': 'Updated',
        'page.note': 'Pick a choice or roll dice in Overview to act.',
        'page.fontcredit': 'Typeface: Maple Mono CN SemiBold (SIL OFL 1.1)',
        'tab.overview': 'Overview',
        'tab.map': '🗺 World Map',
        'tab.npcs': '🧑‍🤝‍🧑 NPCs',
        'tab.player': 'Hero',
        'tab.party': 'Party',
        'tab.shop': 'Shop & Cards',
        'tab.skills': 'Skills',
        'tab.director': 'Director',
        'tab.clues': 'Clues',
        'tab.choices': 'Choices',
        'tab.log': 'Journal',
        'tab.rolls': 'Rolls',
        'tab.mp': 'Multiplayer',
        'tabs.label': 'TRPG views',
        'campaign.current': 'Current table',
        'campaign.select': 'Choose a table',
        'campaign.new': 'Campaign Library / New',
        'campaign.cancel': 'Close library',
        'campaign.created': 'New campaign created and activated!',
        'campaign.switched': 'Switched active campaign.',
        'campaign.error': 'Action failed. Please try again.',
        'campaign.titleRequired': 'Please enter a campaign title in Step 1.',
        'choices.title': 'Choice history',
        'choices.empty': 'No choices recorded yet.',
        'choices.instruction': 'Every choice submitted from Overview or multiplayer rounds appears here.',
        'choices.source.chat': 'Chat',
        'choices.source.plugin': 'Desk',
        'choices.source.multiplayer': 'Party Sync',
        'choices.context': 'Context',
        'choices.errorStale': 'Options changed. Refresh and pick again.',
        'choices.errorSend': 'Could not submit choice.',
        'choices.errorSession': 'No active chat session found. Say something in chat first.',
        'overview.multiple': 'Multi-select',
        'overview.customPlaceholder': 'Or describe your own action…',
        'overview.submit': 'Act',
        'overview.pending': 'Submitted. Waiting for the GM to advance the scene…',
        'kind.system': 'System',
        'kind.opening': 'Opening',
        'kind.scene': 'Scene',
        'kind.event': 'Event',
        'kind.clue': 'Clue',
        'kind.choice': 'Choice',
        'kind.battle': 'Battle',
        'kind.note': 'Note',
        'kind.ending': 'Ending',
        'overview.scene': 'Now',
        'overview.goal': 'Goal',
        'overview.choices': 'Available Actions',
        'overview.clock': 'Clock',
        'overview.party': 'Party',
        'overview.clues': 'Clues',
        'overview.empty': 'No scene summary yet.',
        'overview.noChoices': 'Act freely or enter a custom action below.',
        'overview.noClock': 'No active countdown.',
        'label.hp': 'HP',
        'label.qi': 'Energy',
        'label.guard': 'Guard',
        'label.resolve': 'Resolve',
        'label.attrs': 'Attributes',
        'label.skills': 'Skills & Traits',
        'label.abilities': 'Abilities',
        'label.items': 'Items',
        'label.conditions': 'Conditions',
        'label.note': 'Notes',
        'label.quote': 'Quote',
        'label.path': 'Path',
        'label.realm': 'Tier',
        'label.status': 'Status',
        'label.pages': 'Special Slots',
        'label.cost': 'Cost',
        'label.age': 'y/o',
        'label.noItems': 'No items carried.',
        'label.noAbilities': 'No abilities recorded yet.',
        'label.normal': 'Normal',
        'clues.title': 'Clues',
        'clues.empty': 'No clues discovered yet.',
        'clues.count': 'clues',
        'log.title': 'Journal',
        'log.empty': 'No journal entries yet.',
        'rolls.title': 'Dice log',
        'rolls.empty': 'No dice rolled yet.',
        'rolls.dc': 'DC',
        'rolls.success': 'Success',
        'rolls.failure': 'Failure',
        'rolls.critical': 'Critical',
        'rolls.fumble': 'Fumble',
        'rolls.adv': 'Advantage',
        'rolls.dis': 'Disadvantage',
        'party.title': 'Party Dossiers',
        'party.empty': 'No companions yet.',
        'character.title': 'Hero sheet',
        'character.missing': 'No hero sheet created yet.',
        'actor.ageUnit': 'y/o',
      },
    };

    let translate = (key) => DICT.zh[key] || key;
    let layoutService = null;

    function tr(key) {
      try {
        const value = translate(key);
        if (value && value !== key) return value;
      } catch (_err) {
        // fallback
      }
      return DICT.zh[key] || key;
    }

    function text(value, fallback) {
      if (value === null || value === undefined || value === '') return fallback === undefined ? '—' : fallback;
      return String(value);
    }

    function fmtTime(value) {
      if (!value) return '—';
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return String(value);
      const pad = (number) => String(number).padStart(2, '0');
      return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
    }

    function pct(value, max) {
      const a = Number(value) || 0;
      const b = Number(max) || 0;
      if (b <= 0) return 0;
      return Math.max(0, Math.min(100, Math.round((a / b) * 100)));
    }

    function actorConditions(actor) {
      if (!actor) return [];
      const list = Array.isArray(actor.conditions) ? actor.conditions.filter(Boolean).map(String) : [];
      const status = typeof actor.status === 'string' ? actor.status.trim() : '';
      if (status && status !== '正常' && !list.includes(status)) list.unshift(status);
      return list;
    }

    function kindLabel(kind) {
      if (!kind) return '';
      const key = `kind.${kind}`;
      const label = tr(key);
      return label && label !== key ? label : String(kind);
    }

    function fallbackExecCommandCopy(str) {
      if (
        typeof document === 'undefined'
        || !document.body
        || typeof document.createElement !== 'function'
        || typeof document.execCommand !== 'function'
      ) {
        return false;
      }
      let textarea = null;
      try {
        textarea = document.createElement('textarea');
        textarea.value = String(str);
        textarea.readOnly = true;
        if (typeof textarea.setAttribute === 'function') textarea.setAttribute('readonly', '');
        if (textarea.style) {
          textarea.style.position = 'fixed';
          textarea.style.top = '-9999px';
          textarea.style.left = '-9999px';
          textarea.style.opacity = '0';
          textarea.style.fontSize = '16px';
        }
        document.body.appendChild(textarea);
        if (typeof textarea.focus === 'function') textarea.focus();
        if (typeof textarea.select === 'function') textarea.select();
        if (typeof textarea.setSelectionRange === 'function') {
          textarea.setSelectionRange(0, textarea.value.length);
        }
        return Boolean(document.execCommand('copy'));
      } catch (_err) {
        return false;
      } finally {
        if (textarea && textarea.parentNode) {
          try { textarea.parentNode.removeChild(textarea); } catch (_e) { /* ignore */ }
        }
      }
    }

    function copyToClipboard(str, onDone) {
      const textToCopy = String(str ?? '');
      try {
        if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          navigator.clipboard.writeText(textToCopy).then(
            () => onDone(true),
            () => onDone(fallbackExecCommandCopy(textToCopy)),
          );
          return;
        }
      } catch (_err) {
        // fallback
      }
      onDone(fallbackExecCommandCopy(textToCopy));
    }

    const FONT_WEIGHT = 600;
    let fontFaceState = 'idle';
    function ensureFontFaceRules() {
      if (fontFaceState !== 'idle' || typeof document === 'undefined') return;
      if (document.getElementById('dsh-trpg-font-maple')) { fontFaceState = 'ready'; return; }
      fontFaceState = 'loading';
      fetch(`${FONT_ENDPOINT}?meta=1`, { cache: 'no-store', credentials: 'same-origin' })
        .then((response) => (response.ok ? response.json() : null))
        .then((meta) => {
          if (!meta || !Array.isArray(meta.chunks)) { fontFaceState = 'error'; return; }
          const rules = meta.chunks.map((chunk) => `@font-face{font-family:"Maple Mono CN";src:url("${FONT_ENDPOINT}?c=${chunk.chunk}") format("woff2");font-style:normal;font-weight:${FONT_WEIGHT};unicode-range:${chunk.unicodeRange}}`);
          const style = document.createElement('style');
          style.id = 'dsh-trpg-font-maple';
          style.textContent = rules.join('\n');
          document.head.appendChild(style);
          fontFaceState = 'ready';
        })
        .catch(() => { fontFaceState = 'error'; });
    }

    const UI_APPEARANCE_KEY = 'dsh-trpg-ui-appearance-v21';
    const DEFAULT_APPEARANCE = {
      fontSize: 13,
      fontFamily: 'system-sans',
      density: 'compact',
      bgTheme: 'starfield-glass',
      cardAlpha: 68,
      glassBlur: true,
    };

    const FONT_FAMILIES = {
      'system-sans': {
        label: '原生清晰无衬线 (默认推荐)',
        stack: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "HarmonyOS Sans SC", "Microsoft YaHei UI", sans-serif',
        weight: 400,
      },
      'maple-mono': {
        label: 'Maple Mono CN 等宽体',
        stack: '"Maple Mono CN", "Cascadia Mono", Consolas, "Microsoft YaHei UI", monospace',
        weight: 500,
      },
      'serif-classic': {
        label: '古典宋刻衬线 (修仙/悬疑风)',
        stack: '"Noto Serif SC", "Songti SC", "STSong", "SimSun", Georgia, serif',
        weight: 400,
      },
      'tech-mono': {
        label: '科幻终端等宽',
        stack: '"JetBrains Mono", "Cascadia Code", "Fira Code", Consolas, monospace',
        weight: 400,
      },
    };

    const BG_THEMES = {
      'starfield-glass': { label: '透出星空极光毛玻璃 (默认)', pageBg: 'transparent', cardRgb: '9, 18, 34', layerRgb: '12, 24, 44', borderCol: 'rgba(110, 212, 255, 0.22)' },
      'transparent-minimal': { label: '纯透极简 (融入宿主底色)', pageBg: 'transparent', cardRgb: '15, 23, 38', layerRgb: '18, 28, 46', borderCol: 'var(--dsw-alias-border-l1)' },
      'abyss-contrast': { label: '深渊纯黑高对比', pageBg: '#060911', cardRgb: '11, 16, 28', layerRgb: '15, 22, 36', borderCol: 'rgba(148, 163, 184, 0.24)' },
      'parchment-gold': { label: '古卷暗金羊皮', pageBg: 'rgba(22, 17, 12, 0.72)', cardRgb: '32, 24, 16', layerRgb: '40, 30, 20', borderCol: 'rgba(217, 175, 102, 0.30)' },
      'cyber-grid': { label: '赛博霓虹网格', pageBg: 'radial-gradient(circle at 20% 0%, rgba(56,189,248,0.12), transparent 55%), rgba(7, 10, 22, 0.72)', cardRgb: '12, 16, 34', layerRgb: '17, 22, 46', borderCol: 'rgba(56, 189, 248, 0.34)' },
    };

    const CO_CREATE_CHIPS = {
      hooks: [
        '暴雨孤岛庄园：六名各怀秘密的继承人与遗嘱失窃案',
        '海底一万米发条潜艇城：美食走私与深渊巨兽低语',
        '主神银白列车：三站速通闯关与隐藏身份心理博弈',
        '赛博霓虹雨夜：失忆黑客与会说谎的义体搭档',
        '仙宗外门灵田：种田摸鱼却卷入古碑剑灵苏醒',
        '海风合租小楼：治愈日常与四位性格反差室友的修罗场',
        '盛唐长安夜市：诡谲百鬼花灯与朝堂暗涌密信',
        '失联星际方舟：休眠舱唤醒后的狼人内鬼生存战',
      ],
      identities: [
        '冷静微表情神探（自带观察+验真直觉）',
        '野路子天才剑修（藏锋暗招+绝境爆发）',
        '黑市情报倒爷（商道折扣+人脉密道）',
        '温和毒舌医修（疗伤救急+看破人心）',
        '失忆机械技师（改装神装+破译机关）',
        '嘴硬心软社团新人（高羁绊成长+修罗场体质）',
      ],
      vibes: [
        '群像高互动 · 羁绊自然升温',
        '悬疑推凶 · 心理博弈狼人杀',
        '爽快闯关 · 速通积分冲榜',
        '轻松轻喜剧 · 治愈修罗场日常',
        '硬核暗黑 · 迷雾求生与阵营对抗',
      ],
    };

    function loadAppearance() {
      try {
        if (typeof localStorage !== 'undefined') {
          const raw = JSON.parse(localStorage.getItem(UI_APPEARANCE_KEY) || 'null');
          if (raw && typeof raw === 'object') {
            return {
              fontSize: Math.max(11, Math.min(20, Number(raw.fontSize) || 13)),
              fontFamily: FONT_FAMILIES[raw.fontFamily] ? raw.fontFamily : 'system-sans',
              density: ['compact', 'balanced', 'relaxed'].includes(raw.density) ? raw.density : 'compact',
              bgTheme: BG_THEMES[raw.bgTheme] ? raw.bgTheme : 'starfield-glass',
              cardAlpha: Math.max(30, Math.min(98, Number(raw.cardAlpha) || 68)),
              glassBlur: raw.glassBlur !== false,
            };
          }
        }
      } catch (_e) { /* ignore */ }
      return { ...DEFAULT_APPEARANCE };
    }

    function saveAppearance(next) {
      try {
        if (typeof localStorage !== 'undefined') {
          localStorage.setItem(UI_APPEARANCE_KEY, JSON.stringify(next));
        }
      } catch (_e) { /* ignore */ }
    }

    function appearanceInlineVars(app) {
      const cfg = app || DEFAULT_APPEARANCE;
      const f = FONT_FAMILIES[cfg.fontFamily] || FONT_FAMILIES['system-sans'];
      const t = BG_THEMES[cfg.bgTheme] || BG_THEMES['starfield-glass'];
      const alpha = (Math.max(30, Math.min(98, Number(cfg.cardAlpha) || 68)) / 100).toFixed(2);
      const layerAlpha = Math.min(0.98, Number(alpha) + 0.08).toFixed(2);
      const pad = cfg.density === 'relaxed' ? '18px 20px' : (cfg.density === 'balanced' ? '14px 16px' : '10px 12px');
      const gap = cfg.density === 'relaxed' ? '14px' : (cfg.density === 'balanced' ? '11px' : '8px');
      const btnPad = cfg.density === 'relaxed' ? '7px 14px' : (cfg.density === 'balanced' ? '6px 12px' : '4px 10px');
      const gridMin = cfg.density === 'relaxed' ? '260px' : (cfg.density === 'balanced' ? '230px' : '205px');
      return {
        '--trpg-base-size': `${cfg.fontSize}px`,
        '--trpg-font-family': f.stack,
        '--trpg-font-weight': String(f.weight),
        '--trpg-page-bg': t.pageBg,
        '--trpg-card-alpha': alpha,
        '--trpg-card-bg': `rgba(${t.cardRgb}, ${alpha})`,
        '--trpg-layer-bg': `rgba(${t.layerRgb}, ${layerAlpha})`,
        '--trpg-card-border': t.borderCol,
        '--trpg-blur': cfg.glassBlur ? 'blur(12px)' : 'none',
        '--trpg-card-pad': pad,
        '--trpg-stack-gap': gap,
        '--trpg-btn-pad': btnPad,
        '--trpg-grid-min': gridMin,
      };
    }

    const CSS = [
      '.dt-page { background: var(--trpg-page-bg, transparent); color: var(--dsw-alias-label-primary); min-height: 100%; overflow-y: auto; overflow-x: hidden; font-size: var(--trpg-base-size, 13px); font-family: var(--trpg-font-family, Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei UI", sans-serif); font-weight: var(--trpg-font-weight, 400); line-height: 1.55; font-variant-numeric: tabular-nums; }',
      '.dt-page button, .dt-page input, .dt-page select, .dt-page textarea { font-family: inherit; }',
      '.dt-page * { box-sizing: border-box; }',
      '.dt-shell { max-width: 1180px; width: 100%; min-width: 0; margin: 0 auto; padding: 14px 18px calc(36px + env(safe-area-inset-bottom, 0px)); }',
      '.dt-head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-start; gap: 10px; margin-bottom: 8px; min-width: 0; max-width: 100%; }',
      '.dt-deskbar { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; justify-content: space-between; border: 1px solid var(--trpg-card-border, var(--dsw-alias-border-l1)); border-radius: 10px; padding: 6px 10px; margin: 8px 0 0; background: var(--trpg-layer-bg, var(--dsw-alias-bg-layer-1)); backdrop-filter: var(--trpg-blur, blur(12px)); -webkit-backdrop-filter: var(--trpg-blur, blur(12px)); min-width: 0; max-width: 100%; }',
      '.dt-deskbar-pick { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; min-width: 0; }',
      '.dt-select { max-width: 100%; border: 1px solid var(--dsw-alias-border-l2); border-radius: 7px; background: var(--trpg-card-bg, var(--dsw-alias-bg-base)); color: var(--dsw-alias-label-primary); padding: 4px 8px; font: inherit; font-size: 1em; }',
      '.dt-wizard { margin: 10px 0; border: 1px solid var(--dsw-alias-border-selected); }',
      '.dt-steps { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; margin: 8px 0 12px; }',
      '.dt-step-btn { appearance: none; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--trpg-card-bg, var(--dsw-alias-bg-base)); color: var(--dsw-alias-label-secondary); padding: 6px 8px; font: inherit; font-size: 0.95em; text-align: left; cursor: pointer; }',
      '.dt-step-btn.dt-on { border-color: var(--dsw-alias-border-selected); background: var(--dsw-alias-interactive-bg-active); color: var(--dsw-alias-label-primary); font-weight: 600; }',
      '.dt-preset-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(var(--trpg-grid-min, 205px), 1fr)); gap: var(--trpg-stack-gap, 8px); margin: 8px 0 10px; }',
      '.dt-preset { appearance: none; border: 1px solid var(--trpg-card-border, var(--dsw-alias-border-l1)); border-radius: 10px; background: var(--trpg-card-bg, var(--dsw-alias-bg-base)); backdrop-filter: var(--trpg-blur, blur(12px)); -webkit-backdrop-filter: var(--trpg-blur, blur(12px)); color: var(--dsw-alias-label-primary); padding: var(--trpg-card-pad, 10px 12px); font: inherit; text-align: left; cursor: pointer; display: flex; flex-direction: column; gap: 4px; transition: transform .12s ease, border-color .12s ease; }',
      '.dt-preset:hover { background: var(--dsw-alias-interactive-bg-hover); }',
      '.dt-preset.dt-on { border-color: var(--dsw-alias-border-selected); background: var(--dsw-alias-interactive-bg-active); }',
      '.dt-preset-title { font-size: 1.06em; font-weight: 600; }',
      '.dt-preset-desc { font-size: 0.92em; color: var(--dsw-alias-label-secondary); line-height: 1.48; }',
      '.dt-spotlight { border: 1px solid var(--dsw-alias-brand-primary); border-radius: 11px; padding: 11px 14px; margin-bottom: 10px; background: linear-gradient(125deg, rgba(56, 189, 248, 0.14), rgba(15, 23, 42, 0.58)); backdrop-filter: var(--trpg-blur, blur(12px)); display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 10px; }',
      '.dt-chip-row { display: flex; flex-wrap: wrap; gap: 6px; margin: 6px 0 8px; }',
      '.dt-chip { appearance: none; border: 1px solid var(--dsw-alias-border-l2); border-radius: 999px; background: var(--trpg-card-bg, var(--dsw-alias-bg-base)); color: var(--dsw-alias-label-secondary); padding: 3px 10px; font: inherit; font-size: 0.92em; cursor: pointer; }',
      '.dt-chip.dt-on { border-color: var(--dsw-alias-border-selected); background: var(--dsw-alias-interactive-bg-active); color: var(--dsw-alias-label-primary); font-weight: 600; }',
      '.dt-stat-editor { display: flex; flex-direction: column; gap: 6px; margin-top: 8px; padding: 9px 11px; border-radius: 9px; border: 1px solid var(--trpg-card-border, var(--dsw-alias-border-l1)); background: var(--trpg-card-bg, var(--dsw-alias-bg-base)); }',
      '.dt-stat-row { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }',
      '.dt-field { display: flex; flex-direction: column; gap: 4px; flex: 1 1 170px; margin-top: 6px; }',
      '.dt-field .dt-input { flex: 0 0 auto; width: 100%; }',
      '.dt-field-row { display: flex; gap: 8px; flex-wrap: wrap; }',
      '.dt-textarea { resize: vertical; min-height: 62px; }',
      '.dt-check-row { display: flex; align-items: center; gap: 6px; margin-top: 6px; font-size: 0.96em; cursor: pointer; }',
      '.dt-eyebrow { font-size: 0.85em; letter-spacing: .1em; text-transform: uppercase; font-weight: 600; color: var(--dsw-alias-label-secondary); }',
      '.dt-title { margin: 3px 0 2px; font-size: 1.55em; line-height: 1.22; letter-spacing: -.01em; font-weight: 650; }',
      '.dt-episode { color: var(--dsw-alias-label-secondary); font-size: 1.02em; margin-top: 1px; }',
      '.dt-toptools { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }',
      '.dt-btn { appearance: none; border: 1px solid var(--dsw-alias-border-l2); border-radius: 7px; background: var(--trpg-layer-bg, var(--dsw-alias-bg-layer-1)); color: var(--dsw-alias-label-primary); padding: var(--trpg-btn-pad, 4px 10px); font: inherit; font-size: 0.94em; line-height: 1.35; cursor: pointer; transition: transform 110ms ease, box-shadow 140ms ease, border-color 140ms ease, background 140ms ease; }',
      '.dt-btn:hover:not(:disabled), .dt-chip:hover:not(:disabled), .dt-tab:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); border-color: rgba(56, 189, 248, 0.68); box-shadow: 0 3px 10px rgba(56, 189, 248, 0.22); transform: translateY(-1px); }',
      '.dt-btn:active:not(:disabled), .dt-chip:active:not(:disabled), .dt-tab:active:not(:disabled), .dt-choice-btn:active:not(:disabled), .dt-preset:active { transform: scale(0.95); box-shadow: 0 0 0 2px rgba(56, 189, 248, 0.65); }',
      '.dt-btn[data-busy="true"], .dt-choice-btn[aria-busy="true"] { opacity: 0.78; cursor: progress; box-shadow: 0 0 0 2px rgba(56, 189, 248, 0.48); }',
      '@keyframes dtFlashOk { 0% { box-shadow: 0 0 0 0 rgba(34, 197, 94, 0.75); } 100% { box-shadow: 0 0 0 10px rgba(34, 197, 94, 0); } }',
      '.is-flash-ok { animation: dtFlashOk 480ms ease-out; border-color: #22c55e !important; }',
      '.dt-global-toast { position: fixed; top: 14px; left: 50%; transform: translateX(-50%); z-index: 99999; max-width: min(92vw, 560px); padding: 9px 16px; border-radius: 999px; border: 1px solid rgba(56, 189, 248, 0.72); background: rgba(9, 18, 34, 0.94); backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px); color: #f8fafc; font-size: 0.96em; font-weight: 600; box-shadow: 0 10px 30px rgba(0, 0, 0, 0.45), 0 0 16px rgba(56, 189, 248, 0.28); pointer-events: none; display: flex; align-items: center; gap: 8px; }',
      '.dt-global-toast.dt-toast-ok { border-color: rgba(34, 197, 94, 0.85); box-shadow: 0 10px 30px rgba(0, 0, 0, 0.45), 0 0 16px rgba(34, 197, 94, 0.3); }',
      '.dt-global-toast.dt-toast-warn { border-color: rgba(245, 158, 11, 0.85); }',
      '.dt-global-toast.dt-toast-err { border-color: rgba(239, 68, 68, 0.85); }',
      '.dt-btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }',
      '.dt-btn:disabled { opacity: .52; cursor: not-allowed; }',
      '.dt-btn.dt-primary { border-color: var(--dsw-alias-border-selected); background: var(--dsw-alias-interactive-bg-active); font-weight: 600; }',
      '.dt-btn.dt-danger { border-color: var(--dsw-alias-state-error-primary); color: var(--dsw-alias-state-error-primary); }',
      '.dt-btn-xs { padding: 2px 7px; font-size: 0.85em; border-radius: 6px; }',
      '.dt-meta { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; font-size: 0.92em; color: var(--dsw-alias-label-secondary); }',
      '.dt-pill { display: inline-flex; align-items: center; gap: 4px; border-radius: 999px; padding: 1px 8px; border: 1px solid var(--dsw-alias-border-l1); background: var(--trpg-layer-bg, var(--dsw-alias-bg-layer-1)); font-size: 0.88em; line-height: 1.5; color: var(--dsw-alias-label-secondary); }',
      '.dt-pill.dt-good { color: var(--dsw-alias-state-success-primary); border-color: var(--dsw-alias-state-success-primary); }',
      '.dt-pill.dt-warn { color: var(--dsw-alias-state-warn-primary); border-color: var(--dsw-alias-state-warn-primary); }',
      '.dt-pill.dt-bad { color: var(--dsw-alias-state-error-primary); border-color: var(--dsw-alias-state-error-primary); }',
      '.dt-pill.dt-accent { color: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-brand-primary); }',
      '.dt-pill.dt-mythic { color: #f472b6; border-color: #f472b6; background: rgba(244, 114, 182, 0.14); font-weight: 600; }',
      '.dt-banner { border: 1px solid var(--dsw-alias-state-warn-primary); color: var(--dsw-alias-label-primary); background: var(--trpg-layer-bg, var(--dsw-alias-bg-layer-1)); backdrop-filter: var(--trpg-blur, blur(12px)); border-radius: 9px; padding: 8px 11px; margin: 8px 0; font-size: 0.96em; display: flex; flex-wrap: wrap; gap: 8px; align-items: center; justify-content: space-between; }',
      '.dt-banner.dt-banner-accent { border-color: var(--dsw-alias-border-selected); }',
      '.dt-banner.dt-banner-good { border-color: var(--dsw-alias-state-success-primary); }',
      '.dt-tabs { display: flex; flex-wrap: wrap; gap: 3px; border-bottom: 1px solid var(--trpg-card-border, var(--dsw-alias-border-l1)); margin: 10px 0 12px; padding-bottom: 5px; }',
      '.dt-tab { appearance: none; border: 1px solid transparent; background: transparent; color: var(--dsw-alias-label-secondary); border-radius: 7px; padding: 5px 10px; font: inherit; font-size: 0.96em; cursor: pointer; }',
      '.dt-tab:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }',
      '.dt-tab.dt-on { background: var(--dsw-alias-interactive-bg-active); border-color: var(--dsw-alias-border-selected); color: var(--dsw-alias-label-primary); font-weight: 600; }',
      '.dt-stack { display: flex; flex-direction: column; gap: var(--trpg-stack-gap, 8px); }',
      '.dt-cols { display: grid; grid-template-columns: repeat(auto-fit, minmax(var(--trpg-grid-min, 205px), 1fr)); gap: var(--trpg-stack-gap, 8px); }',
      '.dt-card { border: 1px solid var(--trpg-card-border, var(--dsw-alias-border-l1)); border-radius: 11px; background: var(--trpg-card-bg, var(--dsw-alias-card-fill)); backdrop-filter: var(--trpg-blur, blur(12px)); -webkit-backdrop-filter: var(--trpg-blur, blur(12px)); padding: var(--trpg-card-pad, 10px 12px); }',
      '.dt-card.dt-scene { border-color: var(--dsw-alias-border-selected); background: var(--trpg-layer-bg, var(--dsw-alias-bg-layer-1)); }',
      '.dt-kicker2 { font-size: 0.86em; letter-spacing: .05em; font-weight: 600; color: var(--dsw-alias-label-secondary); text-transform: uppercase; }',
      '.dt-h2 { font-size: 1.24em; line-height: 1.3; font-weight: 650; margin: 3px 0 6px; }',
      '.dt-h3 { font-size: 1.08em; line-height: 1.32; font-weight: 600; margin: 0 0 6px; }',
      '.dt-p { font-size: 1.02em; line-height: 1.65; color: var(--dsw-alias-label-secondary); margin: 5px 0; }',
      '.dt-context-wrap { border-left: 2px solid var(--dsw-alias-border-selected); padding: 2px 0 2px 11px; margin: 10px 0 0; display: flex; flex-direction: column; gap: 7px; }',
      '.dt-context { white-space: pre-line; font-size: 1.02em; line-height: 1.7; color: var(--dsw-alias-label-secondary); margin: 0; }',
      '.dt-stage-line { padding: 6px 10px; border-radius: 8px; background: var(--trpg-card-bg, var(--dsw-alias-bg-base)); border: 1px solid var(--trpg-card-border, var(--dsw-alias-border-l1)); font-size: 1.02em; line-height: 1.65; }',
      '.dt-stage-line.dt-stage-gm { border-left: 3px solid var(--dsw-alias-brand-primary); color: var(--dsw-alias-label-secondary); }',
      '.dt-stage-line.dt-stage-role { border-left: 3px solid var(--dsw-alias-state-success-primary); color: var(--dsw-alias-label-primary); }',
      '.dt-stage-speaker { font-weight: 600; color: var(--dsw-alias-brand-primary); margin-right: 4px; }',
      '.dt-beats-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 7px; margin-top: 8px; }',
      '.dt-beat-card { border: 1px solid var(--trpg-card-border, var(--dsw-alias-border-l1)); border-radius: 9px; padding: 7px 10px; background: var(--trpg-card-bg, var(--dsw-alias-bg-base)); display: flex; flex-direction: column; gap: 3px; }',
      '.dt-quote { font-size: 1em; line-height: 1.65; color: var(--dsw-alias-label-secondary); border-left: 2px solid var(--dsw-alias-border-selected); padding: 2px 0 2px 10px; margin: 7px 0 0; }',
      '.dt-label { color: var(--dsw-alias-label-secondary); font-size: 0.92em; }',
      '.dt-choices { display: flex; flex-direction: column; gap: 5px; margin: 8px 0 0; padding: 0; list-style: none; }',
      '.dt-choices + .dt-custom { margin-top: 9px; }',
      '.dt-choice { border: 1px solid var(--trpg-card-border, var(--dsw-alias-border-l1)); background: var(--trpg-card-bg, var(--dsw-alias-bg-base)); border-radius: 8px; overflow: hidden; }',
      '.dt-choice-btn { display: flex; width: 100%; gap: 8px; align-items: baseline; border: 0; background: transparent; color: var(--dsw-alias-label-primary); padding: 8px 11px; font: inherit; font-size: 1.02em; line-height: 1.5; text-align: left; cursor: pointer; }',
      '.dt-choice-btn:hover { background: var(--dsw-alias-interactive-bg-hover); }',
      '.dt-choice-btn:disabled { cursor: not-allowed; opacity: .52; }',
      '.dt-choice-context { display: block; margin-top: 2px; color: var(--dsw-alias-label-secondary); font-size: 0.9em; line-height: 1.5; }',
      '.dt-choice-check { display: flex; gap: 8px; align-items: flex-start; padding: 8px 11px; cursor: pointer; color: var(--dsw-alias-label-primary); font-size: 1.02em; line-height: 1.5; }',
      '.dt-choice-check input { flex: 0 0 auto; margin: 3px 0 0; accent-color: var(--dsw-alias-brand-primary); cursor: pointer; }',
      '.dt-choice-check:hover, .dt-choice-check.dt-picked { background: var(--dsw-alias-interactive-bg-hover); }',
      '.dt-choice-check.dt-locked { opacity: .52; cursor: not-allowed; }',
      '.dt-custom { display: flex; gap: 6px; align-items: center; flex-wrap: wrap; margin-top: 7px; }',
      '.dt-input { flex: 1 1 170px; min-width: 0; border: 1px solid var(--dsw-alias-border-l1); border-radius: 7px; padding: 6px 9px; background: var(--trpg-card-bg, var(--dsw-alias-bg-base)); color: var(--dsw-alias-label-primary); font: inherit; font-size: 0.98em; line-height: 1.4; }',
      '.dt-input::placeholder { color: var(--dsw-alias-label-tertiary); }',
      '.dt-input:focus { outline: 2px solid var(--dsw-alias-border-selected); outline-offset: 1px; }',
      '.dt-input:disabled { opacity: .52; }',
      '.dt-choice-n { color: var(--dsw-alias-brand-primary); font-weight: 600; font-variant-numeric: tabular-nums; }',
      '.dt-meters { display: flex; flex-direction: column; gap: 6px; margin: 7px 0; }',
      '.dt-meter-top { display: flex; justify-content: space-between; gap: 6px; font-size: 0.9em; color: var(--dsw-alias-label-secondary); margin-bottom: 3px; font-variant-numeric: tabular-nums; }',
      '.dt-meter-track { height: 8px; border-radius: 99px; background: rgba(255, 255, 255, 0.12); border: 1px solid rgba(255, 255, 255, 0.08); overflow: hidden; }',
      '.dt-meter-fill { height: 100%; border-radius: 99px; background: linear-gradient(90deg, #06b6d4, #2dd4bf); transition: width 260ms ease, opacity 180ms ease; }',
      '.dt-meter-fill.dt-empty-fill { opacity: 0; }',
      '.dt-meter-fill.dt-hp-high { background: linear-gradient(90deg, #22c55e, #4ade80); box-shadow: 0 0 8px rgba(74, 222, 128, 0.35); }',
      '.dt-meter-fill.dt-hp-mid { background: linear-gradient(90deg, #d97706, #f59e0b); box-shadow: 0 0 8px rgba(245, 158, 11, 0.35); }',
      '.dt-meter-fill.dt-hp-low { background: linear-gradient(90deg, #dc2626, #ef4444); box-shadow: 0 0 8px rgba(239, 68, 68, 0.4); }',
      '.dt-meter-fill.dt-stamina { background: linear-gradient(90deg, #10b981, #34d399); box-shadow: 0 0 8px rgba(52, 211, 153, 0.32); }',
      '.dt-meter-fill.dt-qi { background: linear-gradient(90deg, #06b6d4, #2dd4bf); box-shadow: 0 0 8px rgba(45, 212, 191, 0.32); }',
      '.dt-meter-fill.dt-gold { background: linear-gradient(90deg, #f59e0b, #fde047); box-shadow: 0 0 8px rgba(253, 224, 71, 0.35); }',
      '.dt-attr-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(84px, 1fr)); gap: 6px; margin: 7px 0 8px; }',
      '.dt-attr { border: 1px solid var(--trpg-card-border, var(--dsw-alias-border-l1)); border-radius: 8px; padding: 5px 6px; text-align: center; background: var(--trpg-card-bg, var(--dsw-alias-bg-base)); }',
      '.dt-attr-v { font-size: 1.25em; font-weight: 650; line-height: 1.2; }',
      '.dt-attr-k { font-size: 0.88em; color: var(--dsw-alias-label-secondary); }',
      '.dt-tags { display: flex; flex-wrap: wrap; gap: 5px; margin: 6px 0; }',
      '.dt-list { margin: 4px 0 0; padding-left: 1.3em; font-size: 0.98em; line-height: 1.65; color: var(--dsw-alias-label-secondary); }',
      '.dt-ability { border: 1px solid var(--trpg-card-border, var(--dsw-alias-border-l1)); border-radius: 9px; padding: 8px 10px; background: var(--trpg-card-bg, var(--dsw-alias-bg-base)); margin-top: 6px; }',
      '.dt-ability-head { display: flex; flex-wrap: wrap; gap: 6px; align-items: baseline; }',
      '.dt-ability-name { font-weight: 600; font-size: 1.04em; color: var(--dsw-alias-label-primary); }',
      '.dt-ability-text { font-size: 0.94em; line-height: 1.6; color: var(--dsw-alias-label-secondary); margin-top: 3px; }',
      '.dt-clue { display: grid; grid-template-columns: 2.3em minmax(0, 1fr); gap: 8px; }',
      '.dt-clue-n { color: var(--dsw-alias-brand-primary); font-weight: 650; font-size: 1.12em; font-variant-numeric: tabular-nums; }',
      '.dt-log-entry { display: grid; grid-template-columns: 2.8em minmax(0, 1fr); gap: 8px; padding: 9px 0; border-bottom: 1px solid var(--dsw-alias-border-l1); }',
      '.dt-log-entry:last-child { border-bottom: none; }',
      '.dt-log-seq { color: var(--dsw-alias-label-secondary); font-size: 0.92em; font-variant-numeric: tabular-nums; padding-top: 2px; }',
      '.dt-log-title { font-size: 1.08em; font-weight: 600; margin: 0 0 3px; }',
      '.dt-log-text { font-size: 0.98em; line-height: 1.65; color: var(--dsw-alias-label-secondary); margin: 0; }',
      '.dt-log-meta { font-size: 0.86em; color: var(--dsw-alias-label-secondary); margin-top: 4px; display: flex; gap: 7px; flex-wrap: wrap; }',
      '.dt-roll { border: 1px solid var(--trpg-card-border, var(--dsw-alias-border-l1)); border-radius: 10px; background: var(--trpg-card-bg, var(--dsw-alias-card-fill)); padding: 9px 12px; display: grid; grid-template-columns: 3.8em minmax(0, 1fr); gap: 10px; align-items: center; }',
      '.dt-roll-total { font-size: 1.55em; line-height: 1; font-weight: 700; text-align: center; font-variant-numeric: tabular-nums; }',
      '.dt-roll-total.dt-ok { color: var(--dsw-alias-state-success-primary); }',
      '.dt-roll-total.dt-no { color: var(--dsw-alias-state-error-primary); }',
      '.dt-roll-head { display: flex; gap: 6px; align-items: baseline; flex-wrap: wrap; font-size: 1.02em; }',
      '.dt-roll-detail { font-size: 0.92em; color: var(--dsw-alias-label-secondary); line-height: 1.55; margin-top: 2px; font-variant-numeric: tabular-nums; }',
      '.dt-roller-box { border: 2px solid var(--dsw-alias-border-selected); border-radius: 12px; padding: 12px 14px; background: var(--trpg-layer-bg, var(--dsw-alias-bg-layer-1)); backdrop-filter: var(--trpg-blur, blur(12px)); box-shadow: 0 8px 28px rgba(0, 0, 0, 0.16); display: flex; flex-direction: column; gap: 10px; }',
      '.dt-dice-stage { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; padding: 10px 12px; border-radius: 10px; background: var(--trpg-card-bg, var(--dsw-alias-bg-base)); border: 1px solid var(--dsw-alias-border-l1); }',
      '.dt-die-cube { min-width: 4.2em; height: 4.2em; padding: 0 10px; border-radius: 12px; border: 2px solid var(--dsw-alias-brand-primary); background: var(--dsw-alias-interactive-bg-active); display: inline-flex; align-items: center; justify-content: center; font-size: 1.65em; font-weight: 700; font-variant-numeric: tabular-nums; transition: transform .1s ease; }',
      '.dt-die-cube.dt-tumbling { transform: scale(1.08) rotate(-4deg); border-color: var(--dsw-alias-state-warn-primary); }',
      '.dt-die-cube.dt-win { border-color: var(--dsw-alias-state-success-primary); color: var(--dsw-alias-state-success-primary); }',
      '.dt-die-cube.dt-lose { border-color: var(--dsw-alias-state-error-primary); color: var(--dsw-alias-state-error-primary); }',
      '.dt-poker-row { display: flex; flex-wrap: wrap; gap: 6px; margin: 8px 0; }',
      '.dt-poker-card { min-width: 3.8em; padding: 8px 8px; border-radius: 9px; border: 1px solid var(--dsw-alias-border-l2); background: var(--trpg-card-bg, var(--dsw-alias-bg-base)); text-align: center; font-size: 1.15em; font-weight: 700; cursor: pointer; transition: transform 110ms ease; }',
      '.dt-poker-card:active { transform: scale(0.95); }',
      '.dt-poker-card.dt-red { color: #ef4444; border-color: rgba(239, 68, 68, 0.45); }',
      '.dt-secret-card { border: 1px dashed var(--dsw-alias-border-l2); border-radius: 9px; padding: 8px 10px; background: var(--trpg-card-bg, var(--dsw-alias-bg-base)); margin-top: 6px; }',
      '.dt-secret-card.dt-revealed { border-style: solid; border-color: var(--dsw-alias-state-success-primary); }',
      '.dt-slider-row { display: flex; align-items: center; gap: 8px; margin-top: 5px; }',
      '.dt-slider-row input[type="range"] { flex: 1 1 auto; accent-color: var(--dsw-alias-brand-primary); cursor: pointer; }',
      '.dt-pip-row { display: inline-flex; gap: 4px; align-items: center; }',
      '.dt-pip { width: 12px; height: 7px; border-radius: 4px; background: var(--dsw-alias-bg-skeleton); }',
      '.dt-pip.dt-on { background: var(--dsw-alias-brand-primary); }',
      '.dt-mp-roomrow { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 8px; padding: 8px 11px; border: 1px solid var(--trpg-card-border, var(--dsw-alias-border-l1)); border-radius: 9px; background: var(--trpg-card-bg, var(--dsw-alias-bg-base)); }',
      '.dt-mp-bar { border: 1px solid var(--dsw-alias-border-selected); border-radius: 9px; padding: 8px 11px; margin-bottom: 10px; background: var(--trpg-card-bg, var(--dsw-alias-bg-base)); display: flex; flex-direction: column; gap: 6px; }',
      '.dt-iframe-wrap { margin-top: 10px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 10px; overflow: hidden; background: var(--dsw-alias-bg-base); }',
      '.dt-iframe { width: 100%; height: 520px; border: 0; display: block; }',
      '.dt-model-btn { display: inline-flex; align-items: center; gap: 5px; border-color: var(--dsw-alias-border-selected); background: var(--trpg-layer-bg, var(--dsw-alias-bg-layer-1)); max-width: 100%; }',
      '.dt-model-btn-tag { display: inline-flex; align-items: center; border-radius: 999px; padding: 1px 7px; font-size: 0.85em; border: 1px solid var(--dsw-alias-border-selected); color: var(--dsw-alias-brand-primary); background: var(--dsw-alias-interactive-bg-active); white-space: nowrap; }',
      '.dt-modal-backdrop { position: fixed; inset: 0; z-index: 10050; background: rgba(4, 11, 20, 0.66); backdrop-filter: blur(4px); -webkit-backdrop-filter: blur(4px); display: flex; align-items: center; justify-content: center; padding: 16px 12px; overflow-y: auto; }',
      '.dt-modal { position: relative; z-index: 10051; width: 100%; max-width: 680px; max-height: min(86vh, 820px); display: flex; flex-direction: column; border: 1px solid var(--dsw-alias-border-selected); border-radius: 14px; background: var(--trpg-layer-bg, var(--dsw-alias-bg-layer-1)); backdrop-filter: blur(14px); color: var(--dsw-alias-label-primary); box-shadow: 0 20px 48px rgba(0, 0, 0, 0.38); overflow: hidden; }',
      '.dt-swipe-row { display: flex; flex-wrap: nowrap; align-items: center; gap: 6px; overflow-x: auto; overflow-y: hidden; -webkit-overflow-scrolling: touch; scrollbar-width: none; }',
      '.dt-swipe-row::-webkit-scrollbar { display: none; }',
      '.dt-swipe-row > * { flex: 0 0 auto; white-space: nowrap; }',
      '.dt-modal-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; padding: 12px 16px 10px; border-bottom: 1px solid var(--dsw-alias-border-l1); }',
      '.dt-modal-body { padding: 12px 16px; overflow-y: auto; display: flex; flex-direction: column; gap: 12px; }',
      '.dt-modal-foot { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; padding: 10px 16px 12px; border-top: 1px solid var(--dsw-alias-border-l1); background: var(--trpg-card-bg, var(--dsw-alias-bg-base)); }',
      '.dt-think-list { display: flex; flex-direction: column; gap: 6px; margin-top: 5px; }',
      '.dt-think-opt { appearance: none; width: 100%; border: 1px solid var(--dsw-alias-border-l1); border-radius: 9px; background: var(--trpg-card-bg, var(--dsw-alias-bg-base)); color: var(--dsw-alias-label-primary); padding: 8px 11px; font: inherit; text-align: left; cursor: pointer; display: flex; align-items: flex-start; gap: 8px; transition: transform 110ms ease; }',
      '.dt-think-opt:hover { background: var(--dsw-alias-interactive-bg-hover); }',
      '.dt-think-opt:active { transform: scale(0.98); }',
      '.dt-think-opt.dt-on { border-color: var(--dsw-alias-border-selected); background: var(--dsw-alias-interactive-bg-active); }',
      '.dt-check-box { font-family: monospace; font-size: 0.96em; color: var(--dsw-alias-brand-primary); flex: 0 0 auto; margin-top: 1px; }',
      '.dt-model-group { border: 1px solid var(--dsw-alias-border-l1); border-radius: 9px; background: var(--trpg-card-bg, var(--dsw-alias-bg-base)); overflow: hidden; }',
      '.dt-model-group-head { padding: 6px 10px; border-bottom: 1px solid var(--dsw-alias-border-l1); background: var(--trpg-layer-bg, var(--dsw-alias-bg-layer-1)); display: flex; justify-content: space-between; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 0.9em; color: var(--dsw-alias-label-secondary); }',
      '.dt-model-item { appearance: none; width: 100%; border: 0; border-bottom: 1px solid var(--dsw-alias-border-l1); background: transparent; color: var(--dsw-alias-label-primary); padding: 8px 10px; font: inherit; font-size: 0.98em; text-align: left; cursor: pointer; display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }',
      '.dt-model-item:last-child { border-bottom: 0; }',
      '.dt-model-item:hover { background: var(--dsw-alias-interactive-bg-hover); }',
      '.dt-model-item.dt-on { background: var(--dsw-alias-interactive-bg-active); font-weight: 600; }',
      '.dt-footer { margin-top: 14px; padding-top: 10px; border-top: 1px solid var(--dsw-alias-border-l1); font-size: 0.92em; line-height: 1.6; color: var(--dsw-alias-label-secondary); }',
      '.dt-fontcredit { margin-top: 6px; font-size: 0.84em; line-height: 1.45; color: var(--dsw-alias-label-tertiary); }',
      '.dt-loading { min-height: 55vh; display: flex; align-items: center; justify-content: center; flex-direction: column; gap: 10px; color: var(--dsw-alias-label-secondary); font-size: 1.12em; }',
      '.dt-empty { font-size: 1em; line-height: 1.65; color: var(--dsw-alias-label-secondary); margin: 4px 0; }',
      '.dt-details { margin-top: 8px; }',
      '.dt-details > summary { cursor: pointer; font-size: 0.92em; color: var(--dsw-alias-label-secondary); }',
      '@media (max-width: 768px) {',
      '  .dt-shell { padding: 14px 10px calc(24px + env(safe-area-inset-bottom, 0px)); }',
      '  .dt-head { flex-direction: column; align-items: stretch; gap: 8px; }',
      '  .dt-toptools { width: 100%; min-width: 0; display: flex; flex-wrap: nowrap; align-items: center; gap: 6px; overflow-x: auto; overflow-y: hidden; -webkit-overflow-scrolling: touch; scrollbar-width: none; padding: 2px 0 4px; }',
      '  .dt-toptools::-webkit-scrollbar { display: none; }',
      '  .dt-toptools > * { flex: 0 0 auto; white-space: nowrap; }',
      '  .dt-chip-row { display: flex; flex-wrap: nowrap; align-items: center; gap: 6px; overflow-x: auto; overflow-y: hidden; -webkit-overflow-scrolling: touch; scrollbar-width: none; padding-bottom: 4px; }',
      '  .dt-chip-row::-webkit-scrollbar { display: none; }',
      '  .dt-chip-row > * { flex: 0 0 auto; white-space: nowrap; }',
      '  .dt-tags { flex-wrap: nowrap; overflow-x: auto; overflow-y: hidden; -webkit-overflow-scrolling: touch; scrollbar-width: none; }',
      '  .dt-tags::-webkit-scrollbar { display: none; }',
      '  .dt-tags > * { flex: 0 0 auto; white-space: nowrap; }',
      '  .dt-deskbar { flex-direction: column; align-items: stretch; gap: 8px; }',
      '  .dt-deskbar-pick { width: 100%; min-width: 0; flex-wrap: nowrap; overflow-x: auto; overflow-y: hidden; -webkit-overflow-scrolling: touch; scrollbar-width: none; }',
      '  .dt-deskbar-pick::-webkit-scrollbar { display: none; }',
      '  .dt-deskbar-pick > * { flex: 0 0 auto; white-space: nowrap; }',
      '  .dt-deskbar-pick .dt-select { flex: 1 0 160px; min-width: 140px; }',
      '  .dt-tabs { display: flex; flex-wrap: nowrap; align-items: center; overflow-x: auto; overflow-y: hidden; -webkit-overflow-scrolling: touch; white-space: nowrap; scrollbar-width: none; gap: 6px; margin: 10px -4px 12px; padding: 2px 4px 6px; }',
      '  .dt-tabs::-webkit-scrollbar { display: none; }',
      '  .dt-tab { flex: 0 0 auto; white-space: nowrap; min-height: 40px; display: inline-flex; align-items: center; justify-content: center; padding: 7px 13px; touch-action: manipulation; }',
      '  .dt-btn, .dt-choice-btn, .dt-choice-check, .dt-step-btn, .dt-preset, .dt-chip { min-height: 40px; touch-action: manipulation; }',
      '  .dt-input, .dt-select, .dt-textarea { font-size: 16px; min-height: 44px; max-width: 100%; }',
      '  .dt-cols, .dt-preset-grid, .dt-beats-grid { grid-template-columns: 1fr; }',
      '  .dt-steps { grid-template-columns: repeat(2, minmax(0, 1fr)); }',
      '  .dt-field-row { flex-direction: column; gap: 6px; }',
      '  .dt-field { flex: 1 1 auto; width: 100%; min-width: 0; }',
      '  .dt-attr-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }',
      '  .dt-card, .dt-roller-box { min-width: 0; max-width: 100%; padding: 14px 12px; }',
      '  .dt-custom { flex-direction: column; align-items: stretch; padding-bottom: calc(16px + env(safe-area-inset-bottom, 0px)); }',
      '  .dt-custom .dt-btn { width: 100%; }',
      '  .dt-iframe { height: 420px; }',
      '  .dt-model-btn { flex: 0 0 auto; white-space: nowrap; justify-content: center; }',
      '  .dt-modal-backdrop { padding: 10px 8px calc(12px + env(safe-area-inset-bottom, 0px)); align-items: flex-end; }',
      '  .dt-modal { max-height: 90vh; border-radius: 14px; }',
      '  .dt-modal-head, .dt-modal-body, .dt-modal-foot { padding-left: 14px; padding-right: 14px; }',
      '  .dt-modal-foot { flex-wrap: nowrap; overflow-x: auto; overflow-y: hidden; -webkit-overflow-scrolling: touch; scrollbar-width: none; }',
      '  .dt-modal-foot::-webkit-scrollbar { display: none; }',
      '  .dt-modal-foot > * { flex: 0 0 auto; white-space: nowrap; }',
      '  .dt-think-opt, .dt-model-item { min-height: 44px; touch-action: manipulation; }',
      '}',
      '@media (max-width: 480px) {',
      '  .dt-shell { padding: 12px 10px calc(24px + env(safe-area-inset-bottom, 0px)); }',
      '  .dt-title { font-size: 1.45em; word-break: break-word; }',
      '  .dt-episode { font-size: 0.98em; }',
      '  .dt-h2 { font-size: 1.2em; }',
      '  .dt-card { padding: 12px 10px; border-radius: 10px; }',
      '  .dt-steps { grid-template-columns: 1fr; }',
      '  .dt-mp-roomrow { flex-direction: column; align-items: stretch; }',
      '  .dt-mp-roomrow .dt-btn { width: 100%; }',
      '  .dt-roll { grid-template-columns: 3.4em minmax(0, 1fr); gap: 8px; }',
      '  .dt-roll-total { font-size: 1.35em; }',
      '}',
    ].join('\n');

    function Badge(props) {
      return h('span', { className: `dt-pill${props.tone ? ` dt-${props.tone}` : ''}` }, props.children);
    }

    function GlobalToast(props) {
      const msg = props.toast;
      if (!msg || !msg.text) return null;
      const raw = String(msg.text);
      const isErr = /失败|错误|无法|报错|不足|禁|拒绝/.test(raw);
      const isWarn = /警告|冷却|离线|未找到|暂未/.test(raw);
      const hasIcon = /^[✅⚡⚠️❌🎲🗺💞🏆🔥✨🔄🗑📍🤝]/.test(raw);
      const icon = hasIcon ? '' : (isErr ? '❌ ' : (isWarn ? '⚠️ ' : '✅ '));
      const cls = `dt-global-toast${isErr ? ' dt-toast-err' : (isWarn ? ' dt-toast-warn' : ' dt-toast-ok')}`;
      return h('div', { className: cls, role: 'status', 'aria-live': 'polite' }, `${icon}${raw}`);
    }

    function Meter(props) {
      const ratio = pct(props.value, props.max);
      const width = `${ratio}%`;
      const labelStr = String(props.label || '');
      let toneClass = 'dt-qi';
      if (props.kind === 'gold' || /剑谱|页数|xp|经验|进度|好感/i.test(labelStr)) {
        toneClass = 'dt-gold';
      } else if (props.hp || /气血|生命|hp|完整度/i.test(labelStr)) {
        toneClass = ratio < 25 ? 'dt-hp-low' : (ratio <= 55 ? 'dt-hp-mid' : 'dt-hp-high');
      } else if (/精力|体力|stamina|energy/i.test(labelStr)) {
        toneClass = 'dt-stamina';
      } else if (/灵息|灵力|内力|法力|魔力|qi|mp/i.test(labelStr)) {
        toneClass = 'dt-qi';
      }
      return h('div', null,
        h('div', { className: 'dt-meter-top' },
          h('span', null, props.label),
          h('span', null, `${text(props.value, '0')} / ${text(props.max, '0')}`),
        ),
        h('div', { className: 'dt-meter-track' },
          h('div', {
            className: `dt-meter-fill ${toneClass}${ratio <= 0 ? ' dt-empty-fill' : ''}`,
            style: { width },
          }),
        ),
      );
    }

    function lifeTone(lifeStatus) {
      if (lifeStatus === 'dead' || lifeStatus === 'turned_hostile') return 'bad';
      if (lifeStatus === 'incapacitated' || lifeStatus === 'mia_exited') return 'warn';
      return 'good';
    }

    function rarityTone(rarity) {
      if (rarity === 'legendary' || rarity === 'epic') return 'accent';
      if (rarity === 'cursed') return 'bad';
      if (rarity === 'rare') return 'good';
      return undefined;
    }

    function genericStats(actor) {
      if (!actor || typeof actor !== 'object') return [];
      const skip = new Set([
        'name', 'age', 'role', 'publicRole', 'apparentIdentity', 'path', 'realm', 'attributes',
        'hp', 'maxHp', 'qi', 'maxQi', 'guard', 'resolve', 'skills', 'items', 'abilities',
        'tags', 'conditions', 'status', 'lifeStatus', 'lifeStatusLabel', 'faction', 'factionLabel',
        'factionRevealed', 'recruitable', 'hiddenSecrets', 'relationship', 'skillTree',
        'initialSkillLevels', 'note', 'quote', 'pages', 'school', 'id', 'gender', 'title',
        'avatar', 'englishName', 'customStats',
      ]);
      const out = [];
      for (const key of Object.keys(actor)) {
        if (skip.has(key)) continue;
        const value = actor[key];
        if (typeof value === 'number' && Number.isFinite(value) && key === 'experience') {
          out.push({ label: '经验', value });
        }
      }
      if (Array.isArray(actor.customStats)) {
        for (const item of actor.customStats) {
          if (item && typeof item.label === 'string' && item.value !== undefined) {
            out.push({ label: item.label, value: item.value, max: item.max, hp: Boolean(item.hp) });
          }
        }
      }
      if (Array.isArray(actor.pages) && actor.pages.length > 0 && !out.some((s) => /剑谱|页数/.test(String(s.label)))) {
        const inscribed = actor.pages.filter((p) => p && String(p).trim() !== '' && String(p).trim() !== '空白').length;
        out.push({ label: '剑谱页数', value: inscribed, max: actor.pages.length, kind: 'gold' });
      }
      return out;
    }

    function resolveAttributeEntries(actor, worldFramework) {
      const rawAttrs = actor && actor.attributes && typeof actor.attributes === 'object' ? actor.attributes : null;
      const schema = worldFramework && Array.isArray(worldFramework.attributesSchema) ? worldFramework.attributesSchema : [];
      if (!rawAttrs) {
        if (schema.length > 0) {
          return schema.map((def) => ({
            key: def.key || def.label,
            label: def.label || def.key,
            value: def.defaultVal ?? 12,
            desc: def.desc || '',
          }));
        }
        return [];
      }
      const schemaByKey = new Map();
      for (const def of schema) {
        if (def && def.key) schemaByKey.set(def.key, def);
        if (def && def.label) schemaByKey.set(def.label, def);
      }
      return Object.entries(rawAttrs).map(([k, v]) => {
        const matched = schemaByKey.get(k);
        return {
          key: k,
          label: (matched && matched.label) || k,
          value: v,
          desc: (matched && matched.desc) || '',
        };
      });
    }

    function MiniActor(props) {
      const a = props.actor || {};
      const activeConditions = actorConditions(a);
      const hasHp = a.hp !== undefined && a.maxHp !== undefined;
      const hasQi = a.qi !== undefined && a.maxQi !== undefined;
      const extraBars = genericStats(a).filter((s) => s.max !== undefined && s.max !== null);
      const rel = a.relationship || null;
      return h('div', { className: 'dt-card' },
        h('div', { style: { display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap', marginBottom: '4px' } },
          h('div', { className: 'dt-h3', style: { margin: 0 } }, text(a.name)),
          a.lifeStatusLabel ? h(Badge, { tone: lifeTone(a.lifeStatus) }, a.lifeStatusLabel) : null,
          rel && rel.stage ? h(Badge, { tone: 'accent' }, `羁绊·${rel.stage}`) : null,
          rel && rel.assistBonus > 0 ? h(Badge, { tone: 'good' }, `援护 +${rel.assistBonus}`) : null,
          activeConditions.length ? h(Badge, { tone: 'warn' }, activeConditions.join('、')) : null,
        ),
        h('div', { className: 'dt-label', style: { marginBottom: '8px' } },
          [a.publicRole || a.role, a.school, a.path].filter(Boolean).join(' · ') || '—'),
        (hasHp || hasQi || extraBars.length > 0) ? h('div', { className: 'dt-meters' },
          hasHp ? h(Meter, { label: tr('label.hp'), value: a.hp, max: a.maxHp, hp: true }) : null,
          hasQi ? h(Meter, { label: tr('label.qi'), value: a.qi, max: a.maxQi }) : null,
          ...extraBars.slice(0, 3).map((bar, idx) => h(Meter, { key: `mbar-${idx}`, label: bar.label, value: bar.value, max: bar.max, hp: bar.hp })),
        ) : h('div', { className: 'dt-label' }, (Array.isArray(a.tags) && a.tags.length ? a.tags.join(' · ') : (a.note || a.role || '群像角色'))),
        rel && rel.attitudeTag ? h('div', { className: 'dt-label', style: { marginTop: '5px', fontSize: '0.9em' } }, rel.attitudeTag) : null,
      );
    }

    function ExtraStats(props) {
      const a = props.actor || {};
      const list = genericStats(a);
      if (!list.length) return null;
      return h('div', { className: 'dt-meters' },
        ...list.map((stat, i) => {
          if (stat.max !== undefined && stat.max !== null) {
            return h(Meter, { key: `extra-${i}`, label: stat.label, value: stat.value, max: stat.max, hp: stat.hp === true });
          }
          return h('div', { key: `extra-${i}`, className: 'dt-label' }, `${stat.label}　${text(stat.value)}`);
        }),
      );
    }

    function ActorSheet(props) {
      const a = props.actor || {};
      const wf = props.worldFramework || null;
      const isCompanion = Boolean(props.isCompanion);
      const viewMode = props.viewMode || 'player';
      const directorToken = props.directorToken || '';
      const partyList = Array.isArray(props.party) ? props.party : [];
      const traitDraft = props.traitDraft || null;
      const onStateUpdate = props.onStateUpdate;
      const onShowToast = props.onShowToast;
      const attributes = resolveAttributeEntries(a, wf);
      const skills = Array.isArray(a.skills) ? a.skills : [];
      const items = Array.isArray(a.items) ? a.items : [];
      const abilities = Array.isArray(a.abilities) ? a.abilities : [];
      const tags = Array.isArray(a.tags) ? a.tags : [];
      const activeConditions = actorConditions(a);
      const pages = Array.isArray(a.pages) ? a.pages : [];
      const hasHp = a.hp !== undefined && a.maxHp !== undefined;
      const hasQi = a.qi !== undefined && a.maxQi !== undefined;
      const hasDef = a.guard !== undefined || a.resolve !== undefined;
      const hasPathInfo = Boolean(a.path || a.realm);
      const rel = a.relationship || null;
      const secrets = Array.isArray(a.hiddenSecrets) ? a.hiddenSecrets : [];
      const initialTraits = (Array.isArray(a.traits) && a.traits.length > 0)
        ? a.traits
        : (Array.isArray(a.initialTraits) ? a.initialTraits : []);
      const hasLifeDeathBond = initialTraits.some((t) => t && (t.id === 'life-and-death-bond' || t.name === '生死相依'));
      const lockState = a.sheetLockState || null;
      const canManageTraits = !isCompanion || viewMode === 'director';
      const verifiableTargets = partyList.filter((m) => m && m.id && m.id !== (a.id || 'pc'));

      const [verifyOpen, setVerifyOpen] = useState(false);
      const [verifyTargetId, setVerifyTargetId] = useState((verifiableTargets[0] && verifiableTargets[0].id) || '');
      const [verifyAspect, setVerifyAspect] = useState('items');
      const [verifyBusy, setVerifyBusy] = useState(false);
      const [verifyResult, setVerifyResult] = useState(null);

      const [traitOpen, setTraitOpen] = useState(false);
      const [traitScope, setTraitScope] = useState('opening');
      const [traitQuery, setTraitQuery] = useState('');
      const [traitList, setTraitList] = useState([]);
      const [traitTotal, setTraitTotal] = useState(0);
      const [traitBusy, setTraitBusy] = useState(false);

      const effectiveVerifyTargetId = verifiableTargets.some((m) => m.id === verifyTargetId)
        ? verifyTargetId
        : ((verifiableTargets[0] && verifiableTargets[0].id) || '');

      async function runVerify(confrontInChat) {
        if (!effectiveVerifyTargetId || verifyBusy) return;
        setVerifyBusy(true);
        try {
          const res = await fetch(VERIFY_SHEET_ENDPOINT, {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
              'content-type': 'application/json',
              'x-dsh-trpg-action': 'verify-sheet',
              ...(directorToken ? { 'x-dsh-trpg-director-token': directorToken } : {}),
            },
            body: JSON.stringify({
              actorId: effectiveVerifyTargetId,
              aspect: verifyAspect,
              confrontInChat: Boolean(confrontInChat),
            }),
          });
          let data = null;
          try { data = await res.json(); } catch (_e) { data = null; }
          if (!res.ok) throw new Error((data && (data.message || data.error)) || `HTTP ${res.status}`);
          setVerifyResult(data);
          if (data && data.state && typeof onStateUpdate === 'function') onStateUpdate(data.state);
          if (data && data.message && typeof onShowToast === 'function') onShowToast(data.message);
        } catch (err) {
          if (typeof onShowToast === 'function') onShowToast(err && err.message ? err.message : '技能验真失败');
        } finally {
          setVerifyBusy(false);
        }
      }

      async function fetchTraits(opts) {
        setTraitBusy(true);
        try {
          const scope = (opts && opts.scope) || traitScope;
          const qs = scope === 'opening'
            ? (opts && opts.random ? `?opening=1&random=${opts.random}` : '?opening=1&limit=24')
            : (opts && opts.random
              ? `?random=${opts.random}`
              : `?q=${encodeURIComponent(traitQuery.trim())}&limit=16`);
          const res = await fetch(`${TRAITS_ENDPOINT}${qs}`, { cache: 'no-store', credentials: 'same-origin' });
          let data = null;
          try { data = await res.json(); } catch (_e) { data = null; }
          if (res.ok && data && Array.isArray(data.items)) {
            setTraitList(data.items);
            setTraitTotal(data.totalAvailable || data.total || data.items.length);
          }
        } catch (_e) { /* ignore */ } finally {
          setTraitBusy(false);
        }
      }

      async function callTraitPost(payload, fallbackMsg) {
        if (traitBusy) return;
        setTraitBusy(true);
        try {
          const res = await fetch(TRAITS_ENDPOINT, {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
              'content-type': 'application/json',
              'x-dsh-trpg-action': 'apply-traits',
              ...(directorToken ? { 'x-dsh-trpg-director-token': directorToken } : {}),
            },
            body: JSON.stringify({ actorId: a.id || 'pc', ...payload }),
          });
          let data = null;
          try { data = await res.json(); } catch (_e) { data = null; }
          if (!res.ok) throw new Error((data && (data.message || data.error)) || `HTTP ${res.status}`);
          if (data && data.state && typeof onStateUpdate === 'function') onStateUpdate(data.state);
          if (data && data.summary && typeof onShowToast === 'function') onShowToast(data.summary);
        } catch (err) {
          if (typeof onShowToast === 'function') onShowToast(err && err.message ? err.message : fallbackMsg);
        } finally {
          setTraitBusy(false);
        }
      }

      async function equipTrait(traitId) {
        if (!traitId) return;
        await callTraitPost({ subAction: 'apply', traitIds: [traitId], replace: false }, '装备词条失败');
      }

      return h('article', { className: 'dt-card' },
        h('div', { className: 'dt-meta', style: { justifyContent: 'space-between' } },
          h('span', { className: 'dt-kicker2' }, props.kicker || tr('character.title')),
          h('div', { className: 'dt-tags', style: { margin: 0 } },
            hasLifeDeathBond ? h(Badge, { tone: 'mythic' }, '💞 生死相依 · 免验真无保留') : null,
            a.lifeStatusLabel ? h(Badge, { tone: lifeTone(a.lifeStatus) }, a.lifeStatusLabel) : null,
            a.factionLabel ? h(Badge, { tone: a.faction === 'unknown' ? 'warn' : (a.faction === 'hostile' ? 'bad' : 'accent') }, a.factionLabel) : null,
            isCompanion && viewMode === 'player' ? h(Badge, null, '🎭 感知视角') : null,
            activeConditions.length ? h(Badge, { tone: 'warn' }, activeConditions.join('、')) : h(Badge, { tone: 'good' }, tr('label.normal')),
          ),
        ),
        h('div', { style: { display: 'flex', gap: '8px', alignItems: 'baseline', flexWrap: 'wrap', justifyContent: 'space-between' } },
          h('div', { style: { display: 'flex', gap: '8px', alignItems: 'baseline', flexWrap: 'wrap' } },
            h('h2', { className: 'dt-h2', style: { marginBottom: '0' } }, text(a.name)),
            h('span', { className: 'dt-label' }, [a.school, a.age ? `${a.age} ${tr('actor.ageUnit')}` : ''].filter(Boolean).join(' · ')),
          ),
          h('div', { className: 'dt-toptools', style: { width: 'auto' } },
            canManageTraits ? h('button', {
              type: 'button',
              className: 'dt-btn dt-btn-xs',
              onClick: () => {
                const nextOpen = !traitOpen;
                setTraitOpen(nextOpen);
                if (nextOpen && traitList.length === 0) fetchTraits({ scope: 'opening', random: 6 });
              },
            }, '✨ 开局核心词条 / 词条库') : null,
            canManageTraits ? h('button', {
              type: 'button',
              className: 'dt-btn dt-btn-xs dt-primary',
              disabled: traitBusy,
              onClick: () => callTraitPost({ subAction: 'draw-midgame', triggerReason: '局中三选一词条觉醒' }, '触发觉醒抽卡失败'),
            }, '🌟 局中三选一觉醒抽卡') : null,
            !isCompanion && verifiableTargets.length > 0 ? h('button', {
              type: 'button',
              className: `dt-btn dt-btn-xs${verifyOpen ? ' dt-primary' : ''}`,
              onClick: () => setVerifyOpen((v) => !v),
            }, '🔍 技能验真 / 测谎查物') : null,
          ),
        ),
        (a.publicRole || a.role) ? h('div', { className: 'dt-label', style: { marginTop: '3px' } }, `${a.publicRole || a.role}${a.realm ? ` · ${a.realm}` : ''}`) : null,
        initialTraits.length > 0 ? h('div', { className: 'dt-tags' },
          ...initialTraits.map((t, i) => h(Badge, {
            key: (t && t.id) || `tr-${i}`,
            tone: (t && (t.id === 'life-and-death-bond' || t.rarity === 'mythic' || t.rarity === 'legendary')) ? 'mythic' : 'accent',
          }, `✦ ${(t && t.name) || String(t)}`)),
        ) : (isCompanion && viewMode === 'player' ? h('div', { className: 'dt-label', style: { marginTop: '4px' } }, '🔒 他人隐藏词条在游玩模式下不可直接窥探（高信赖或生死相依后可见）') : null),
        tags.length ? h('div', { className: 'dt-tags' }, ...tags.map((tag, i) => h(Badge, { key: `tag-${i}`, tone: i === 0 ? 'accent' : undefined }, tag))) : null,
        hasPathInfo ? h('div', { className: 'dt-label', style: { marginTop: '5px' } }, `${tr('label.path')}　${a.path || '—'}　·　${tr('label.realm')}　${a.realm || '—'}`) : null,

        /* 局中三选一词条觉醒抽卡弹窗区（仅对自己或导演模式可见） */
        canManageTraits && traitDraft && Array.isArray(traitDraft.choices) && traitDraft.choices.length > 0 ? h('div', {
          className: 'dt-stat-editor',
          style: { marginTop: '10px', borderColor: 'var(--dsw-alias-brand-primary)' },
        },
          h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' } },
            h('div', null,
              h('div', { className: 'dt-kicker2' }, `✨ 局中三选一词条觉醒抽卡 · ${traitDraft.reason || '里程碑觉醒'}`),
              h('div', { className: 'dt-label' }, '从以下 3 枚觉醒词条中挑选 1 枚永久装备（他人游玩视角不可见）：'),
            ),
            traitDraft.rerollsLeft > 0 ? h('button', {
              type: 'button',
              className: 'dt-btn dt-btn-xs',
              disabled: traitBusy,
              onClick: () => callTraitPost({ subAction: 'reroll-draft' }, '重抽失败'),
            }, `🎲 重抽卡池（剩 ${traitDraft.rerollsLeft} 次）`) : null,
          ),
          h('div', { className: 'dt-cols', style: { marginTop: '8px' } },
            ...traitDraft.choices.map((ch) => h('div', { key: ch.id, className: 'dt-preset' },
              h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '6px', flexWrap: 'wrap' } },
                h('strong', null, `✦ ${ch.name}`),
                ch.rarity ? h(Badge, { tone: rarityTone(ch.rarity) }, ch.rarity) : null,
              ),
              h('div', { className: 'dt-label', style: { marginTop: '4px', lineHeight: 1.55 } }, ch.description || ch.summary || '特殊觉醒效果'),
              h('div', { style: { marginTop: '8px' } },
                h('button', {
                  type: 'button',
                  className: 'dt-btn dt-btn-xs dt-primary',
                  disabled: traitBusy,
                  onClick: () => callTraitPost({ subAction: 'claim-draft', traitId: ch.id }, '领取觉醒词条失败'),
                }, '✨ 选择此觉醒词条'),
              ),
            )),
          ),
        ) : null,

        /* 感知层与信赖度分层提示 */
        lockState && (lockState.statsLocked || lockState.itemsLocked || lockState.abilitiesLocked) ? h('div', { className: 'dt-banner', style: { marginTop: '7px', marginBottom: 0 } },
          h('span', null,
            `🔒 游玩模式视角隔离：对方真实底细未完全敞开，当前仅展示你在对话中打听到的感知情报（?? 表示尚未打听）。`),
          h('span', { className: 'dt-label' }, '可在「主角卡 → 🔍 技能验真」验证真伪，或在对话中直接询问对方'),
        ) : null,

        /* 内嵌开局核心词条 (56) / 全库词条 (4010+) 抽取搜索面板 */
        canManageTraits && traitOpen ? h('div', { className: 'dt-stat-editor', style: { marginTop: '8px' } },
          h('div', { className: 'dt-chip-row', style: { margin: '0 0 6px' } },
            h('button', {
              type: 'button',
              className: `dt-chip${traitScope === 'opening' ? ' dt-on' : ''}`,
              onClick: () => { setTraitScope('opening'); fetchTraits({ scope: 'opening', random: 6 }); },
            }, '🌟 开局核心词条池 (56 精选)'),
            h('button', {
              type: 'button',
              className: `dt-chip${traitScope === 'all' ? ' dt-on' : ''}`,
              onClick: () => { setTraitScope('all'); fetchTraits({ scope: 'all', random: 6 }); },
            }, '📚 全部词条库 (4010+)'),
          ),
          h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' } },
            traitScope === 'all' ? h('input', {
              type: 'text',
              className: 'dt-input',
              value: traitQuery,
              placeholder: `检索 ${traitTotal || '4010+'} 枚特殊词条（例如：生死相依 / 神探 / 赌徒）`,
              onChange: (e) => setTraitQuery(e.target.value),
            }) : null,
            traitScope === 'all' ? h('button', { type: 'button', className: 'dt-btn dt-btn-xs dt-primary', disabled: traitBusy, onClick: () => fetchTraits({ scope: 'all' }) }, '搜索') : null,
            h('button', { type: 'button', className: 'dt-btn dt-btn-xs', disabled: traitBusy, onClick: () => fetchTraits({ scope: traitScope, random: 6 }) }, '🎲 随机抽 6 枚'),
          ),
          traitList.length > 0 ? h('div', { className: 'dt-chip-row', style: { margin: '4px 0 0' } },
            ...traitList.map((t) => h('button', {
              key: t.id,
              type: 'button',
              className: 'dt-chip',
              disabled: traitBusy,
              title: t.description || t.summary || '',
              onClick: () => equipTrait(t.id),
            }, `+ ${t.name}${t.rarity ? ` [${t.rarity}]` : ''}`)),
          ) : h('div', { className: 'dt-label' }, traitBusy ? '正在检索词条库……' : '点击「随机抽 6 枚」抽取词条。'),
        ) : null,

        /* 主角卡内置：主动技能验真 / 测谎查物交互框（使用我的技能查验任意队友！） */
        !isCompanion && verifiableTargets.length > 0 && verifyOpen ? h('div', { className: 'dt-stat-editor', style: { marginTop: '8px', borderColor: 'var(--dsw-alias-border-selected)' } },
          h('div', { className: 'dt-kicker2' }, '🔍 我的技能验真 / 测谎查物（动用主角的洞察与技能核验任意队友的感知属性、随身物品或真实立场）'),
          h('div', { className: 'dt-field-row', style: { marginTop: '6px' } },
            h('label', { className: 'dt-field', style: { marginTop: 0 } },
              h('span', { className: 'dt-label' }, '选择要查验的目标队友'),
              h('select', {
                className: 'dt-select',
                value: effectiveVerifyTargetId,
                disabled: verifyBusy,
                onChange: (e) => { setVerifyTargetId(e.target.value); setVerifyResult(null); },
              },
                ...verifiableTargets.map((m) => h('option', { key: m.id, value: m.id }, `${m.name || m.id}（${m.publicRole || m.role || '同行者'}）`)),
              ),
            ),
          ),
          h('div', { className: 'dt-chip-row', style: { margin: '6px 0' } },
            ...[
              ['items', '🎒 查验随身道具（核对有没藏私/假道具）'],
              ['stats', '📊 查验感知属性与真实战力'],
              ['allegiance', '🎭 读心查验真实立场与阵营'],
            ].map(([ak, al]) => h('button', {
              key: ak,
              type: 'button',
              className: `dt-chip${verifyAspect === ak ? ' dt-on' : ''}`,
              disabled: verifyBusy,
              onClick: () => setVerifyAspect(ak),
            }, al)),
          ),
          h('div', { className: 'dt-toptools' },
            h('button', {
              type: 'button',
              className: 'dt-btn dt-primary',
              disabled: verifyBusy || !effectiveVerifyTargetId,
              onClick: () => runVerify(false),
            }, verifyBusy ? '正在检定验真……' : '🎲 动用我的技能立即验真'),
            verifyResult && verifyResult.verdict === 'deception_exposed' ? h('button', {
              type: 'button',
              className: 'dt-btn dt-danger',
              disabled: verifyBusy,
              onClick: () => runVerify(true),
            }, '⚡ 当场在对话中戳穿质问！') : null,
          ),
          verifyResult ? h('div', {
            className: `dt-banner${verifyResult.verdict === 'deception_exposed' ? '' : (verifyResult.verdict === 'verified_genuine' ? ' dt-banner-good' : ' dt-banner-accent')}`,
            style: { margin: '4px 0 0' },
          },
            h('span', null, verifyResult.message || '验真完成'),
          ) : null,
        ) : null,

        /* 同伴感情线与羁绊观察面板 */
        rel ? h('div', { className: 'dt-stat-editor', style: { marginTop: '10px' } },
          h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' } },
            h('span', { className: 'dt-kicker2' }, '💕 羁绊与情感关系'),
            h('div', { className: 'dt-tags', style: { margin: 0 } },
              h(Badge, { tone: 'accent' }, `阶段：${rel.stage || '初识'}`),
              h(Badge, { tone: rel.assistBonus > 0 ? 'good' : undefined }, `协力援护骰 +${rel.assistBonus || 0}`),
            ),
          ),
          rel.numericMasked ? h('div', { className: 'dt-stack', style: { gap: '4px', marginTop: '4px' } },
            rel.attitudeTag ? h('div', { className: 'dt-label' }, `· ${rel.attitudeTag}`) : null,
            rel.trustTag ? h('div', { className: 'dt-label' }, `· ${rel.trustTag}`) : null,
            rel.stanceTag ? h('div', { className: 'dt-label' }, `· ${rel.stanceTag}`) : null,
          ) : h('div', { className: 'dt-meters', style: { marginTop: '6px' } },
            h(Meter, { label: `好感度 (${rel.affinity ?? 0})`, value: (Number(rel.affinity) || 0) + 100, max: 200, hp: true }),
            h(Meter, { label: `信赖度 (${rel.trust ?? 0})`, value: Number(rel.trust) || 0, max: 100 }),
          ),
          Array.isArray(rel.memories) && rel.memories.length > 0 ? h('div', { style: { marginTop: '6px' } },
            h('div', { className: 'dt-kicker2', style: { marginBottom: '4px' } }, '💭 记住的瞬间'),
            ...rel.memories.map((mem, idx) => h('div', { key: `mem-${idx}`, className: 'dt-label', style: { lineHeight: 1.6 } }, `✦ ${mem}`)),
          ) : null,
        ) : null,

        (hasHp || hasQi) ? h('div', { className: 'dt-meters' },
          hasHp ? h(Meter, { label: tr('label.hp'), value: a.hp, max: a.maxHp, hp: true }) : null,
          hasQi ? h(Meter, { label: tr('label.qi'), value: a.qi, max: a.maxQi }) : null,
        ) : null,
        h(ExtraStats, { actor: a }),
        hasDef ? h('div', { className: 'dt-meta', style: { gap: '14px', marginBottom: '10px' } },
          a.guard !== undefined ? h('span', null, `${tr('label.guard')} ${text(a.guard)}`) : null,
          a.resolve !== undefined ? h('span', null, `${tr('label.resolve')} ${text(a.resolve)}`) : null,
        ) : null,
        attributes.length ? h('div', null,
          h('div', { className: 'dt-kicker2', style: { marginTop: '12px' } }, tr('label.attrs')),
          h('div', { className: 'dt-attr-grid' },
            ...attributes.map((attrObj) => h('div', { key: attrObj.key, className: 'dt-attr', title: attrObj.desc || '' },
              h('div', { className: 'dt-attr-v' }, text(attrObj.value)),
              h('div', { className: 'dt-attr-k' }, attrObj.label),
            )),
          ),
        ) : null,
        h('div', { className: 'dt-label', style: { marginBottom: '4px', marginTop: '6px' } },
          `${tr('label.skills')}　${skills.length ? skills.join(' · ') : '—'}`),
        pages.length ? h('div', null,
          h('div', { className: 'dt-label', style: { marginTop: '9px', marginBottom: '4px' } }, tr('label.pages')),
          h('div', { className: 'dt-tags' }, ...pages.map((page, i) => h(Badge, { key: `page-${i}`, tone: page === '空白' ? undefined : 'accent' }, `${i + 1}. ${page}`))),
        ) : null,

        /* 底牌档案 */
        secrets.length > 0 ? h('div', { style: { marginTop: '14px' } },
          h('div', { className: 'dt-kicker2' }, '🔒 底牌档案（试探/调查解锁真相）'),
          ...secrets.map((sec, idx) => h('div', {
            key: sec.id || `sec-${idx}`,
            className: `dt-secret-card${sec.revealed ? ' dt-revealed' : ''}`,
          },
            h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px' } },
              h(Badge, { tone: sec.revealed ? 'good' : 'warn' },
                sec.revealed ? '🔓 真相已揭晓' : (sec.maskedLabel || '🔒 未知疑点 · 需试探/调查揭开')),
              sec.category ? h('span', { className: 'dt-label' }, `线索类别：${sec.category}`) : null,
            ),
            sec.hint ? h('div', { className: 'dt-label', style: { marginTop: '6px', lineHeight: 1.65 } }, `表象蛛丝马迹：${sec.hint}`) : null,
            sec.revealed && sec.truth
              ? h('div', { style: { marginTop: '6px', fontWeight: 650, color: 'var(--dsw-alias-state-success-primary)', lineHeight: 1.65 } }, `真实底牌：${sec.truth}`)
              : null,
          )),
        ) : null,

        h('div', { className: 'dt-kicker2', style: { marginTop: '14px' } }, tr('label.abilities')),
        abilities.length ? h('div', null, ...abilities.map((ability, index) => h('div', { key: `ability-${index}`, className: 'dt-ability' },
          h('div', { className: 'dt-ability-head' },
            h('span', { className: 'dt-ability-name' }, text(ability.name)),
            ability.cost ? h(Badge, null, `${tr('label.cost')} ${ability.cost}`) : null,
          ),
          (ability.text || ability.desc) ? h('div', { className: 'dt-ability-text' }, ability.text || ability.desc) : null,
        ))) : h('p', { className: 'dt-empty' }, tr('label.noAbilities')),
        h('div', { className: 'dt-kicker2', style: { marginTop: '14px' } }, tr('label.items')),
        items.length
          ? h('ul', { className: 'dt-list' }, ...items.map((item, i) => h('li', { key: `item-${i}` }, item)))
          : h('p', { className: 'dt-empty' }, tr('label.noItems')),
        a.quote ? h('div', { className: 'dt-quote' }, `“${a.quote}”`) : null,
        a.note ? h('div', { className: 'dt-label', style: { marginTop: '10px', lineHeight: 1.65 } }, `${tr('label.note')} · ${a.note}`) : null,
      );
    }

    /* ---------------------------------------------------------------------- */
    /* 四步互动创团向导 (CampaignWizard)                                        */
    /* ---------------------------------------------------------------------- */

    function createInitialWizardState() {
      return {
        step: 1,
        genre: 'fantasy',
        title: '',
        episode: '第一话',
        premise: WIZARD_GENRES[0].hint,
        rulesTemplate: 'd20-light',
        customStats: [
          { label: '生命', max: 10, hp: true },
          { label: '理智', max: 10, hp: false },
          { label: '灵力', max: 5, hp: false },
        ],
        characterMode: 'gm-interactive',
        protagonist: {
          name: '',
          role: '',
          school: '',
          traits: '',
          note: '',
        },
        companionHint: '',
        toneTags: ['悬疑紧凑', '群像羁绊'],
        pacing: 'balanced',
        storyDirection: DEFAULT_DIRECTION_TEXT,
        wakeGm: true,
        openMultiplayerRoom: false,
        roomPin: '',
        turnMode: 'all-ready',
      };
    }

    function CampaignWizard(props) {
      const { wiz, setWiz, busy, error, mpStatus, onSubmit, onCancel, canCancel } = props;
      const mpConnected = Boolean(mpStatus && mpStatus.connected && mpStatus.serverUrl);

      function updateField(field, value) {
        setWiz((prev) => ({ ...prev, [field]: value }));
      }

      function selectGenre(genreObj) {
        setWiz((prev) => {
          const prevPreset = WIZARD_GENRES.find((g) => g.id === prev.genre);
          const shouldReplacePremise = !prev.premise || (prevPreset && prev.premise === prevPreset.hint);
          return {
            ...prev,
            genre: genreObj.id,
            premise: shouldReplacePremise ? genreObj.hint : prev.premise,
          };
        });
      }

      function updateCustomStat(idx, key, val) {
        setWiz((prev) => {
          const list = prev.customStats.map((item, i) => (i === idx ? { ...item, [key]: val } : item));
          return { ...prev, customStats: list };
        });
      }

      function addCustomStat() {
        setWiz((prev) => {
          if (prev.customStats.length >= 8) return prev;
          return {
            ...prev,
            customStats: [...prev.customStats, { label: `属性${prev.customStats.length + 1}`, max: 10, hp: false }],
          };
        });
      }

      function removeCustomStat(idx) {
        setWiz((prev) => {
          if (prev.customStats.length <= 1) return prev;
          return { ...prev, customStats: prev.customStats.filter((_s, i) => i !== idx) };
        });
      }

      function updateProto(key, val) {
        setWiz((prev) => ({
          ...prev,
          protagonist: { ...prev.protagonist, [key]: val },
        }));
      }

      function toggleTone(tag) {
        setWiz((prev) => {
          const has = prev.toneTags.includes(tag);
          const next = has ? prev.toneTags.filter((t) => t !== tag) : [...prev.toneTags, tag];
          return { ...prev, toneTags: next };
        });
      }

      const stepDefs = [
        [1, '1 · 题材与世界观'],
        [2, '2 · 规则与数值'],
        [3, '3 · 主角与建卡'],
        [4, '4 · 基调与开场'],
      ];

      let stepBody = null;
      if (wiz.step === 1) {
        stepBody = h('div', null,
          h('div', { className: 'dt-kicker2' }, '选择预设题材（可随时改写）'),
          h('div', { className: 'dt-preset-grid' },
            ...WIZARD_GENRES.map((g) => h('button', {
              key: g.id,
              type: 'button',
              className: `dt-preset${wiz.genre === g.id ? ' dt-on' : ''}`,
              disabled: busy,
              onClick: () => selectGenre(g),
            },
              h('span', { className: 'dt-preset-title' }, g.label),
              h('span', { className: 'dt-preset-desc' }, g.desc),
            )),
          ),
          h('div', { className: 'dt-field-row' },
            h('label', { className: 'dt-field', style: { flex: '2 1 240px' } },
              h('span', { className: 'dt-label' }, '团名（必填）'),
              h('input', {
                type: 'text',
                className: 'dt-input',
                value: wiz.title,
                placeholder: '例如：雾港来信 / 深空回响 / 孤山夜雨',
                disabled: busy,
                onChange: (e) => updateField('title', e.target.value),
              }),
            ),
            h('label', { className: 'dt-field', style: { flex: '1 1 140px' } },
              h('span', { className: 'dt-label' }, '起始话数 / 篇章'),
              h('input', {
                type: 'text',
                className: 'dt-input',
                value: wiz.episode,
                placeholder: '第一话',
                disabled: busy,
                onChange: (e) => updateField('episode', e.target.value),
              }),
            ),
          ),
          h('label', { className: 'dt-field' },
            h('span', { className: 'dt-label' }, '世界观与开场引子'),
            h('textarea', {
              className: 'dt-input dt-textarea',
              rows: 3,
              value: wiz.premise,
              placeholder: '写下一两句时代背景、核心悬念或第一幕想从哪里开场……',
              disabled: busy,
              onChange: (e) => updateField('premise', e.target.value),
            }),
          ),
        );
      } else if (wiz.step === 2) {
        stepBody = h('div', null,
          h('div', { className: 'dt-kicker2' }, '选择本团的判定与数值模板'),
          h('div', { className: 'dt-stack', style: { marginTop: '10px' } },
            ...WIZARD_RULES.map((rule) => h('button', {
              key: rule.id,
              type: 'button',
              className: `dt-preset${wiz.rulesTemplate === rule.id ? ' dt-on' : ''}`,
              disabled: busy,
              onClick: () => updateField('rulesTemplate', rule.id),
            },
              h('span', { className: 'dt-preset-title' }, rule.label),
              h('span', { className: 'dt-preset-desc' }, rule.desc),
            )),
          ),
          wiz.rulesTemplate === 'custom-bars' ? h('div', { className: 'dt-stat-editor' },
            h('div', { className: 'dt-meta', style: { justifyContent: 'space-between' } },
              h('span', { className: 'dt-label' }, '自定义角色初始属性与资源条（如 生命 / 理智 / 灵力）'),
              h('button', { type: 'button', className: 'dt-btn', disabled: busy || wiz.customStats.length >= 8, onClick: addCustomStat }, '+ 新增属性条'),
            ),
            ...wiz.customStats.map((st, idx) => h('div', { key: `st-${idx}`, className: 'dt-stat-row' },
              h('input', {
                type: 'text',
                className: 'dt-input',
                style: { flex: '2 1 140px' },
                value: st.label,
                placeholder: '属性名称',
                disabled: busy,
                onChange: (e) => updateCustomStat(idx, 'label', e.target.value),
              }),
              h('span', { className: 'dt-label' }, '上限'),
              h('input', {
                type: 'number',
                className: 'dt-input',
                style: { flex: '0 0 90px' },
                min: 1,
                max: 999,
                value: st.max,
                disabled: busy,
                onChange: (e) => updateCustomStat(idx, 'max', Number(e.target.value) || 10),
              }),
              wiz.customStats.length > 1
                ? h('button', { type: 'button', className: 'dt-btn', disabled: busy, onClick: () => removeCustomStat(idx) }, '删除')
                : null,
            )),
          ) : null,
        );
      } else if (wiz.step === 3) {
        stepBody = h('div', null,
          h('div', { className: 'dt-kicker2' }, '主角与同伴建卡方式'),
          h('div', { className: 'dt-preset-grid' },
            h('button', {
              type: 'button',
              className: `dt-preset${wiz.characterMode === 'gm-interactive' ? ' dt-on' : ''}`,
              disabled: busy,
              onClick: () => updateField('characterMode', 'gm-interactive'),
            },
              h('span', { className: 'dt-preset-title' }, '由 AI GM 开场互动建卡'),
              h('span', { className: 'dt-preset-desc' }, '先进第一幕情境，与主持人边聊边定主角身份、特质与同伴阵容。'),
            ),
            h('button', {
              type: 'button',
              className: `dt-preset${wiz.characterMode === 'prefill' ? ' dt-on' : ''}`,
              disabled: busy,
              onClick: () => updateField('characterMode', 'prefill'),
            },
              h('span', { className: 'dt-preset-title' }, '现在先填主角名 / 身份 / 初始特质'),
              h('span', { className: 'dt-preset-desc' }, '建团时直接写入初始主角卡，开场立刻以该角色切入剧情。'),
            ),
          ),
          wiz.characterMode === 'prefill' ? h('div', { className: 'dt-stat-editor' },
            h('div', { className: 'dt-field-row' },
              h('label', { className: 'dt-field' },
                h('span', { className: 'dt-label' }, '主角姓名'),
                h('input', {
                  type: 'text',
                  className: 'dt-input',
                  value: wiz.protagonist.name,
                  placeholder: '例如：林岚',
                  disabled: busy,
                  onChange: (e) => updateProto('name', e.target.value),
                }),
              ),
              h('label', { className: 'dt-field' },
                h('span', { className: 'dt-label' }, '身份 / 职业'),
                h('input', {
                  type: 'text',
                  className: 'dt-input',
                  value: wiz.protagonist.role,
                  placeholder: '例如：私家侦探 / 航道技师',
                  disabled: busy,
                  onChange: (e) => updateProto('role', e.target.value),
                }),
              ),
              h('label', { className: 'dt-field' },
                h('span', { className: 'dt-label' }, '出身 / 组织（可选）'),
                h('input', {
                  type: 'text',
                  className: 'dt-input',
                  value: wiz.protagonist.school,
                  placeholder: '例如：第七勘探队',
                  disabled: busy,
                  onChange: (e) => updateProto('school', e.target.value),
                }),
              ),
            ),
            h('label', { className: 'dt-field' },
              h('span', { className: 'dt-label' }, '初始特质 / 擅长技能（用顿号或逗号分隔）'),
              h('input', {
                type: 'text',
                className: 'dt-input',
                value: wiz.protagonist.traits,
                placeholder: '例如：冷静观察、机械维修、旧城人脉',
                disabled: busy,
                onChange: (e) => updateProto('traits', e.target.value),
              }),
            ),
            h('label', { className: 'dt-field' },
              h('span', { className: 'dt-label' }, '人物小传或口头禅（可选）'),
              h('input', {
                type: 'text',
                className: 'dt-input',
                value: wiz.protagonist.note,
                placeholder: '一句话性格补充或随身信物……',
                disabled: busy,
                onChange: (e) => updateProto('note', e.target.value),
              }),
            ),
          ) : null,
          h('label', { className: 'dt-field' },
            h('span', { className: 'dt-label' }, '开场同伴构想（可选）'),
            h('input', {
              type: 'text',
              className: 'dt-input',
              value: wiz.companionHint,
              placeholder: '可留空；或写如“希望有两位性格反差鲜明且各怀秘密的搭档同行”',
              disabled: busy,
              onChange: (e) => updateField('companionHint', e.target.value),
            }),
          ),
        );
      } else {
        stepBody = h('div', null,
          h('div', { className: 'dt-kicker2' }, '叙事基调标签（可多选）'),
          h('div', { className: 'dt-chip-row' },
            ...TONE_OPTIONS.map((tag) => h('button', {
              key: tag,
              type: 'button',
              className: `dt-chip${wiz.toneTags.includes(tag) ? ' dt-on' : ''}`,
              disabled: busy,
              onClick: () => toggleTone(tag),
            }, tag)),
          ),
          h('label', { className: 'dt-field' },
            h('span', { className: 'dt-label' }, '推进节奏'),
            h('select', {
              className: 'dt-select',
              value: wiz.pacing,
              disabled: busy,
              onChange: (e) => updateField('pacing', e.target.value),
            },
              h('option', { value: 'fast' }, '快节奏强推进（迅速进入冲突与核心抉择）'),
              h('option', { value: 'balanced' }, '均衡叙事与探索（线索调查与人物互动兼顾）'),
              h('option', { value: 'immersive' }, '细腻慢热沉浸（注重氛围与群像日常细节）'),
            ),
          ),
          h('label', { className: 'dt-field' },
            h('span', { className: 'dt-label' }, '叙事约定与安全边界（写入存档，AI GM 全程遵循）'),
            h('textarea', {
              className: 'dt-input dt-textarea',
              rows: 3,
              value: wiz.storyDirection,
              disabled: busy,
              onChange: (e) => updateField('storyDirection', e.target.value),
            }),
          ),
          h('label', { className: 'dt-check-row' },
            h('input', {
              type: 'checkbox',
              checked: wiz.wakeGm,
              disabled: busy,
              onChange: (e) => updateField('wakeGm', e.target.checked),
            }),
            h('span', null, '创建后立即唤醒当前活跃 DSH 会话中的 AI GM 开场（若暂无会话将提供一键复制开场口令）'),
          ),
          h('label', { className: 'dt-check-row' },
            h('input', {
              type: 'checkbox',
              checked: mpConnected && wiz.openMultiplayerRoom,
              disabled: busy || !mpConnected,
              onChange: (e) => updateField('openMultiplayerRoom', e.target.checked),
            }),
            h('span', null, mpConnected
              ? `建好后同时在已连接的联机服（${mpStatus.serverUrl}）开启联机房间`
              : '建好后同时开启联机房间（可先在「联机」页连接联机服务器后启用，或建团后随时开房）'),
          ),
          mpConnected && wiz.openMultiplayerRoom ? h('div', { className: 'dt-field-row', style: { marginTop: '6px' } },
            h('label', { className: 'dt-field' },
              h('span', { className: 'dt-label' }, '房间 PIN 码（可选，留空为公开房间）'),
              h('input', {
                type: 'text',
                className: 'dt-input',
                value: wiz.roomPin,
                placeholder: '例如 4-8 位口令',
                disabled: busy,
                onChange: (e) => updateField('roomPin', e.target.value),
              }),
            ),
            h('label', { className: 'dt-field' },
              h('span', { className: 'dt-label' }, '联机回合模式'),
              h('select', {
                className: 'dt-select',
                value: wiz.turnMode,
                disabled: busy,
                onChange: (e) => updateField('turnMode', e.target.value),
              },
                h('option', { value: 'all-ready' }, '全员表态后开拍（推荐小队协同）'),
                h('option', { value: 'instant' }, '单人即点即推（任意一人行动立即推进）'),
              ),
            ),
          ) : null,
        );
      }

      return h('section', { className: 'dt-card dt-wizard', 'aria-label': '四步创团向导' },
        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: '10px', flexWrap: 'wrap' } },
          h('div', null,
            h('div', { className: 'dt-kicker2' }, '四步互动创团向导'),
            h('h2', { className: 'dt-h2', style: { marginBottom: '2px' } }, '分步定制你的跑团剧本'),
          ),
          canCancel ? h('button', { type: 'button', className: 'dt-btn', disabled: busy, onClick: onCancel }, tr('campaign.cancel')) : null,
        ),
        h('div', { className: 'dt-steps' },
          ...stepDefs.map(([num, label]) => h('button', {
            key: `wstep-${num}`,
            type: 'button',
            className: `dt-step-btn${wiz.step === num ? ' dt-on' : ''}`,
            disabled: busy,
            onClick: () => updateField('step', num),
          }, label)),
        ),
        stepBody,
        error ? h('div', { className: 'dt-banner', role: 'alert' }, error) : null,
        h('div', { className: 'dt-toptools', style: { marginTop: '16px', justifyContent: 'space-between' } },
          h('div', { className: 'dt-toptools' },
            wiz.step > 1
              ? h('button', { type: 'button', className: 'dt-btn', disabled: busy, onClick: () => updateField('step', wiz.step - 1) }, '← 上一步')
              : null,
            wiz.step < 4
              ? h('button', {
                type: 'button',
                className: 'dt-btn dt-primary',
                disabled: busy,
                onClick: () => {
                  if (wiz.step === 1 && !wiz.title.trim()) {
                    onSubmit('validate-title');
                    return;
                  }
                  updateField('step', wiz.step + 1);
                },
              }, '下一步 →')
              : null,
          ),
          h('div', { className: 'dt-toptools' },
            h('button', {
              type: 'button',
              className: 'dt-btn dt-primary',
              disabled: busy,
              onClick: () => onSubmit('create'),
            }, busy ? '正在创建剧本……' : '完成创建并开启跑团'),
          ),
        ),
      );
    }

    /* ---------------------------------------------------------------------- */
    /* 20 套内置剧本库 + `＋` AI 自适应创世启动器 (CampaignLauncher)            */
    /* ---------------------------------------------------------------------- */

    function CampaignLauncher(props) {
      const {
        presets,
        existingCampaigns,
        activeCampaignId,
        wiz,
        setWiz,
        busy,
        error,
        mpStatus,
        canCancel,
        onCancel,
        onLaunchPreset,
        onForgeWorld,
        onSubmitWizard,
        onActivateCampaign,
        onDeleteCampaign,
      } = props;

      const [launcherMode, setLauncherMode] = useState('library'); // 'library' | 'forge' | 'wizard'
      const [genreFilter, setGenreFilter] = useState('all');
      const [durationFilter, setDurationFilter] = useState('all');
      const [durationOverride, setDurationOverride] = useState('');
      const [customHeroName, setCustomHeroName] = useState('');
      const [selectedPresetId, setSelectedPresetId] = useState('');
      const [openRoomToo, setOpenRoomToo] = useState(false);
      const [confirmDeleteId, setConfirmDeleteId] = useState('');
      const [chipSeed, setChipSeed] = useState(0);

      const [forgeDraft, setForgeDraft] = useState({
        title: '',
        genreTag: '原创奇幻脑洞',
        worldIdea: '',
        protagonistName: '',
        protagonistRole: '',
        durationMode: 'feature-4h',
        resurrectionLaw: 'mystic-revival',
        partyEcology: 'pure-coop',
        revealStyle: 'gradual-iceberg',
        wakeGm: true,
      });

      const mpConnected = Boolean(mpStatus && mpStatus.connected && mpStatus.serverUrl);
      const list = Array.isArray(presets) ? presets : [];
      const defaultPreset = list.find((p) => p && (p.isDefault || p.id === 'yunjin-wenjian')) || list[0] || {
        id: 'yunjin-wenjian',
        title: '开局超豪华 S 级天赋，但怎么我剑谱是空白的？',
        subtitle: '轻小说青春日常 × 轻悬疑小推理 × 高浓度立体恋爱群像',
      };
      const savedList = Array.isArray(existingCampaigns) ? existingCampaigns : [];

      const filterGroups = [
        ['all', `全部剧本 (${list.length || 28})`],
        ['infinite-scifi', '无限流·末世·科幻'],
        ['mystery-occult', '诡秘·克苏鲁·推凶'],
        ['eastern', '剑道·修仙·武侠·历史'],
        ['cozy-romance', '养老·都市恋爱·青春'],
        ['fantasy-pvp', '西幻·蒸汽·阵营博弈'],
      ];

      const durationGroups = [
        ['all', '全部时长'],
        ['short-sprint', '⚡ 2～3h 速通排行'],
        ['feature-4h', '🎬 3～5h 黄金剧场'],
        ['multi-day', '🏛 多日长线战役'],
        ['endless-chapters', '♾ 无限章节爽玩'],
      ];

      function matchesGroup(p, grp) {
        if (grp === 'all') return true;
        const g = `${p.id || ''} ${p.genreTag || ''} ${p.genreCategory || ''} ${p.title || ''}`.toLowerCase();
        if (grp === 'infinite-scifi') return /无限|末世|赛博|星际|太空|infinite|doomsday|cyber|space/.test(g);
        if (grp === 'mystery-occult') return /诡异|克苏鲁|山庄|悬疑|奇案|eerie|cthulhu|manor|detective/.test(g);
        if (grp === 'eastern') return /云津|yunjin|修仙|玄幻|剑|武侠|朝堂|盛唐|长安|xianxia|sword|wuxia|palace|tang/.test(g);
        if (grp === 'cozy-romance') return /云津|yunjin|青春|养老|恋爱|校园|穿书|御兽|cozy|romance|campus|villain|tamer/.test(g);
        if (grp === 'fantasy-pvp') return /西幻|蒸汽|逃杀|方舟|fantasy|steampunk|royale/.test(g);
        return true;
      }

      const filteredPresets = list.filter((p) => {
        if (!matchesGroup(p, genreFilter)) return false;
        if (durationFilter !== 'all' && p.durationMode && p.durationMode !== durationFilter) return false;
        return true;
      });

      function pickRotated(arr, count) {
        if (!Array.isArray(arr) || arr.length === 0) return [];
        const start = (chipSeed * 2) % arr.length;
        const out = [];
        for (let i = 0; i < Math.min(count, arr.length); i += 1) {
          out.push(arr[(start + i) % arr.length]);
        }
        return out;
      }

      return h('section', { className: 'dt-card dt-wizard', 'aria-label': '剧本库与创世台' },
        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '8px' } },
          h('div', null,
            h('div', { className: 'dt-kicker2' }, '跑团台 v2.2 · 28 套内置剧本库、纯文字大世界地图与选项优先创世台'),
            h('h2', { className: 'dt-h2', style: { margin: '2px 0 0' } }, '默认推荐超豪华旗舰剧本，或点选 28 套跨题材/桌游专场剧本开玩'),
          ),
          canCancel ? h('button', { type: 'button', className: 'dt-btn', disabled: busy, onClick: onCancel }, tr('campaign.cancel')) : null,
        ),

        h('div', { className: 'dt-toptools', style: { marginBottom: '10px' } },
          h('button', {
            type: 'button',
            className: `dt-btn${launcherMode === 'library' ? ' dt-primary' : ''}`,
            disabled: busy,
            onClick: () => setLauncherMode('library'),
          }, `📚 ${list.length || 21} 套内置标准剧本`),
          h('button', {
            type: 'button',
            className: `dt-btn${launcherMode === 'forge' ? ' dt-primary' : ''}`,
            disabled: busy,
            onClick: () => setLauncherMode('forge'),
          }, '＋ 自定义新剧本（选项优先 · AI 自适应创造）'),
          h('button', {
            type: 'button',
            className: `dt-btn${launcherMode === 'wizard' ? ' dt-primary' : ''}`,
            disabled: busy,
            onClick: () => setLauncherMode('wizard'),
          }, '🧭 四步精细向导创团'),
        ),

        error ? h('div', { className: 'dt-banner', role: 'alert' }, error) : null,

        launcherMode === 'library' ? h('div', null,
          /* #1 默认主推《云津问剑录》聚光灯卡片 */
          h('div', { className: 'dt-spotlight' },
            h('div', { style: { flex: '1 1 320px', minWidth: 0 } },
              h('div', { className: 'dt-tags', style: { margin: '0 0 4px' } },
                h(Badge, { tone: 'accent' }, '★ #1 默认主推 · 完整多结局精修版'),
                defaultPreset.durationLabel ? h(Badge, { tone: 'good' }, defaultPreset.durationLabel) : null,
              ),
              h('div', { className: 'dt-h3', style: { margin: '2px 0' } }, defaultPreset.title || '《云津问剑录》'),
              h('div', { className: 'dt-label' }, defaultPreset.tagline || defaultPreset.subtitle || '现代高校里侧修仙与群像轻喜剧，开局即可体验完整五幕与六大结局。'),
            ),
            h('button', {
              type: 'button',
              className: 'dt-btn dt-primary',
              disabled: busy,
              onClick: () => onLaunchPreset({
                presetId: defaultPreset.id || 'yunjin-wenjian',
                protagonistName: customHeroName.trim() || undefined,
                durationMode: durationOverride || undefined,
                openMultiplayerRoom: Boolean(mpConnected && openRoomToo),
              }),
            }, busy ? '正在载入……' : `⚔ 默认开启《${defaultPreset.title || '开局超豪华 S 级天赋，但怎么我剑谱是空白的？'}》`),
          ),

          h('div', { className: 'dt-chip-row' },
            ...filterGroups.map(([gid, glabel]) => h('button', {
              key: gid,
              type: 'button',
              className: `dt-chip${genreFilter === gid ? ' dt-on' : ''}`,
              disabled: busy,
              onClick: () => setGenreFilter(gid),
            }, glabel)),
          ),

          h('div', { className: 'dt-chip-row', style: { marginTop: '0' } },
            ...durationGroups.map(([did, dlabel]) => h('button', {
              key: did,
              type: 'button',
              className: `dt-chip${durationFilter === did ? ' dt-on' : ''}`,
              disabled: busy,
              onClick: () => setDurationFilter(did),
            }, dlabel)),
          ),

          h('div', { className: 'dt-field-row', style: { marginBottom: '10px', alignItems: 'center' } },
            h('input', {
              type: 'text',
              className: 'dt-input',
              style: { maxWidth: '260px' },
              value: customHeroName,
              placeholder: '可选：自定义主角名字（留空用剧本默认）',
              disabled: busy,
              onChange: (e) => setCustomHeroName(e.target.value),
            }),
            h('select', {
              className: 'dt-select',
              value: durationOverride,
              disabled: busy,
              'aria-label': '开团时长模式覆写',
              onChange: (e) => setDurationOverride(e.target.value),
            },
              h('option', { value: '' }, '⏱ 时长模式：保持剧本推荐'),
              h('option', { value: 'short-sprint' }, '⚡ 强制 2～3h 速通竞技短局（含排行榜）'),
              h('option', { value: 'feature-4h' }, '🎬 强制 3～5h 黄金单话剧场'),
              h('option', { value: 'multi-day' }, '🏛 强制多日长线战役'),
              h('option', { value: 'endless-chapters' }, '♾ 强制无限章节爽玩模式'),
            ),
            mpConnected ? h('label', { className: 'dt-check-row', style: { marginTop: 0 } },
              h('input', {
                type: 'checkbox',
                checked: openRoomToo,
                disabled: busy,
                onChange: (e) => setOpenRoomToo(e.target.checked),
              }),
              h('span', null, '开团同时创建多人联机房'),
            ) : null,
          ),

          filteredPresets.length > 0 ? h('div', { className: 'dt-preset-grid' },
            ...filteredPresets.map((p) => {
              const expanded = selectedPresetId === p.id;
              return h('div', {
                key: p.id,
                className: `dt-preset${expanded ? ' dt-on' : ''}`,
                onClick: () => setSelectedPresetId(expanded ? '' : p.id),
              },
                h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '4px', flexWrap: 'wrap' } },
                  h(Badge, { tone: 'accent' }, `${p.icon || '🎭'} ${p.genreTag || '标准剧本'}`),
                  p.isDefault ? h(Badge, { tone: 'good' }, '★ 默认主推') : null,
                  p.durationLabel ? h(Badge, null, p.durationLabel) : null,
                ),
                h('div', { className: 'dt-preset-title', style: { marginTop: '2px' } }, p.title || p.id),
                p.subtitle ? h('div', { className: 'dt-preset-desc' }, p.subtitle) : null,
                p.tagline ? h('div', { className: 'dt-label', style: { lineHeight: 1.45, marginTop: '2px' } }, p.tagline) : null,
                h('div', { className: 'dt-tags', style: { marginTop: '4px' } },
                  p.currencyName ? h(Badge, null, `💰 ${p.currencyName}`) : null,
                  (p.partyCount || (Array.isArray(p.partyPreview) && p.partyPreview.length))
                    ? h(Badge, null, `👥 同伴 ${p.partyCount || p.partyPreview.length} 人`)
                    : null,
                  Array.isArray(p.vitalsPreview) && p.vitalsPreview.length > 0
                    ? h(Badge, null, `📊 ${p.vitalsPreview.slice(0, 3).join('/')}`)
                    : null,
                ),
                h('div', { style: { marginTop: 'auto', paddingTop: '6px', display: 'flex', gap: '6px' } },
                  h('button', {
                    type: 'button',
                    className: 'dt-btn dt-primary',
                    style: { width: '100%' },
                    disabled: busy,
                    onClick: (ev) => {
                      ev.stopPropagation();
                      onLaunchPreset({
                        presetId: p.id,
                        protagonistName: customHeroName.trim() || undefined,
                        durationMode: durationOverride || undefined,
                        openMultiplayerRoom: Boolean(mpConnected && openRoomToo),
                      });
                    },
                  }, busy ? '正在载入……' : '🚀 一键开玩此剧本'),
                ),
              );
            }),
          ) : h('div', { className: 'dt-stat-editor' },
            h('p', { className: 'dt-empty' }, '当前筛选下没有匹配的剧本，请切换筛选或使用「＋ 自定义新剧本」立即创世。'),
          ),

          /* 已有本地存档快捷管理（支持直接切换或二次确认删除） */
          savedList.length > 0 && typeof onDeleteCampaign === 'function' ? h('div', { className: 'dt-stat-editor', style: { marginTop: '12px' } },
            h('div', { className: 'dt-kicker2' }, `🗂 已有本地跑团存档管理（共 ${savedList.length} 个）`),
            h('div', { className: 'dt-stack', style: { gap: '6px', marginTop: '4px' } },
              ...savedList.map((item) => h('div', { key: item.id, className: 'dt-mp-roomrow' },
                h('div', null,
                  h('strong', null, `${item.title || item.id}${item.id === activeCampaignId ? '（当前）' : ''}`),
                  h('div', { className: 'dt-label' }, `${item.episode || '进行中'} · 修订 ${item.revision ?? 0}${item.syncMeta && item.syncMeta.localOfflineDirty ? ' · 🟠 本地待同步' : ''}`),
                ),
                h('div', { className: 'dt-toptools', style: { width: 'auto' } },
                  item.id !== activeCampaignId && typeof onActivateCampaign === 'function'
                    ? h('button', { type: 'button', className: 'dt-btn dt-btn-xs', disabled: busy, onClick: () => onActivateCampaign(item.id) }, '切换')
                    : null,
                  confirmDeleteId === item.id
                    ? h('div', { className: 'dt-toptools', style: { width: 'auto' } },
                        h('button', {
                          type: 'button',
                          className: 'dt-btn dt-btn-xs dt-danger',
                          disabled: busy,
                          onClick: () => {
                            setConfirmDeleteId('');
                            onDeleteCampaign(item.id);
                          },
                        }, '确认永久删除'),
                        h('button', { type: 'button', className: 'dt-btn dt-btn-xs', onClick: () => setConfirmDeleteId('') }, '取消'),
                      )
                    : h('button', {
                        type: 'button',
                        className: 'dt-btn dt-btn-xs dt-danger',
                        disabled: busy,
                        onClick: () => setConfirmDeleteId(item.id),
                      }, '🗑 删除'),
                ),
              )),
            ),
          ) : null,
        ) : null,

        launcherMode === 'forge' ? h('div', { className: 'dt-stat-editor' },
          h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' } },
            h('div', { className: 'dt-kicker2' }, '✨ 选项优先 · 零打字点选灵感即刻创世（也可在底部补一句你的奇思妙想）'),
            h('button', {
              type: 'button',
              className: 'dt-btn dt-btn-xs',
              disabled: busy,
              onClick: () => setChipSeed((s) => s + 1),
            }, '🎲 随机换一批灵感'),
          ),
          h('div', { className: 'dt-label', style: { marginTop: '4px' } }, '1 · 点选世界观钩子（可叠加或替换）：'),
          h('div', { className: 'dt-chip-row', style: { margin: '2px 0 6px' } },
            ...pickRotated(CO_CREATE_CHIPS.hooks, 6).map((hk) => h('button', {
              key: hk,
              type: 'button',
              className: `dt-chip${forgeDraft.worldIdea.includes(hk) ? ' dt-on' : ''}`,
              disabled: busy,
              onClick: () => setForgeDraft((p) => ({
                ...p,
                title: p.title || hk.split('：')[0],
                worldIdea: p.worldIdea.includes(hk) ? p.worldIdea : (p.worldIdea ? `${p.worldIdea}\n${hk}` : hk),
              })),
            }, hk)),
          ),
          h('div', { className: 'dt-label' }, '2 · 点选游玩时长赛制：'),
          h('div', { className: 'dt-chip-row', style: { margin: '2px 0 6px' } },
            ...[
              ['short-sprint', '⚡ 2～3h 速通排行短局'],
              ['feature-4h', '🎬 3～5h 黄金单话剧场'],
              ['multi-day', '🏛 多日长线战役'],
              ['endless-chapters', '♾ 无限章节爽玩'],
            ].map(([dm, dl]) => h('button', {
              key: dm,
              type: 'button',
              className: `dt-chip${forgeDraft.durationMode === dm ? ' dt-on' : ''}`,
              disabled: busy,
              onClick: () => setForgeDraft((p) => ({ ...p, durationMode: dm })),
            }, dl)),
          ),
          h('div', { className: 'dt-label' }, '3 · 点选主角开场身份与外挂：'),
          h('div', { className: 'dt-chip-row', style: { margin: '2px 0 6px' } },
            ...pickRotated(CO_CREATE_CHIPS.identities, 6).map((idOpt) => h('button', {
              key: idOpt,
              type: 'button',
              className: `dt-chip${forgeDraft.protagonistRole === idOpt ? ' dt-on' : ''}`,
              disabled: busy,
              onClick: () => setForgeDraft((p) => ({ ...p, protagonistRole: idOpt })),
            }, idOpt)),
          ),
          h('div', { className: 'dt-label' }, '4 · 点选同伴与感情博弈氛围：'),
          h('div', { className: 'dt-chip-row', style: { margin: '2px 0 6px' } },
            ...CO_CREATE_CHIPS.vibes.map((vb) => h('button', {
              key: vb,
              type: 'button',
              className: `dt-chip${forgeDraft.genreTag === vb ? ' dt-on' : ''}`,
              disabled: busy,
              onClick: () => setForgeDraft((p) => ({
                ...p,
                genreTag: vb,
                partyEcology: vb.includes('狼人杀') || vb.includes('阵营') ? 'faction-pvp' : 'pure-coop',
              })),
            }, vb)),
          ),
          h('div', { className: 'dt-field-row' },
            h('label', { className: 'dt-field', style: { flex: '2 1 200px' } },
              h('span', { className: 'dt-label' }, '剧本名称（可留空由 AI 命名）'),
              h('input', {
                type: 'text',
                className: 'dt-input',
                value: forgeDraft.title,
                placeholder: '或者自己取个响亮的名字……',
                disabled: busy,
                onChange: (e) => setForgeDraft((p) => ({ ...p, title: e.target.value })),
              }),
            ),
            h('label', { className: 'dt-field', style: { flex: '1 1 150px' } },
              h('span', { className: 'dt-label' }, '主角姓名（可选）'),
              h('input', {
                type: 'text',
                className: 'dt-input',
                value: forgeDraft.protagonistName,
                placeholder: '留空由 AI 创作',
                disabled: busy,
                onChange: (e) => setForgeDraft((p) => ({ ...p, protagonistName: e.target.value })),
              }),
            ),
          ),
          h('label', { className: 'dt-field' },
            h('span', { className: 'dt-label' }, '或者直接输入你的奇思妙想……（选了上方灵感芯片可直接点开场，无需手打！）'),
            h('textarea', {
              className: 'dt-input dt-textarea',
              rows: 3,
              value: forgeDraft.worldIdea,
              placeholder: '或者直接输入你的奇思妙想、特殊规则反转或同伴构想……',
              disabled: busy,
              onChange: (e) => setForgeDraft((p) => ({ ...p, worldIdea: e.target.value })),
            }),
          ),
          h('div', { className: 'dt-toptools', style: { marginTop: '10px', justifyContent: 'flex-end' } },
            h('button', {
              type: 'button',
              className: 'dt-btn dt-primary',
              disabled: busy || (!forgeDraft.worldIdea.trim() && !forgeDraft.title.trim() && !forgeDraft.protagonistRole.trim()),
              onClick: () => onForgeWorld({
                mode: 'forge',
                ...forgeDraft,
                openMultiplayerRoom: Boolean(mpConnected && openRoomToo),
              }),
            }, busy ? '正在立项并唤醒 AI 创世……' : '✨ 立即锻造专属世界并开场'),
          ),
        ) : null,

        launcherMode === 'wizard' ? h(CampaignWizard, {
          wiz,
          setWiz,
          busy,
          error: '',
          mpStatus,
          canCancel: false,
          onSubmit: onSubmitWizard,
        }) : null,
      );
    }

    /* ---------------------------------------------------------------------- */
    /* 总览内嵌手动可视化掷骰台 (InlineManualRoller)                            */
    /* ---------------------------------------------------------------------- */

    function InlineManualRoller(props) {
      const { state, onStateUpdate, onShowToast, onCopyPrompt } = props;
      const pending = state && state.pendingRoll ? state.pendingRoll : null;
      const lastManual = state && state.lastManualRoll ? state.lastManualRoll : null;
      const cfg = (state && state.directorConfig) || {};
      const rc = cfg.rollConfig || { diceSystem: 'd20', baseDc: 12, fateRerolls: { current: 2, max: 3 } };
      const fateLeft = rc.fateRerolls ? (rc.fateRerolls.current ?? 0) : 0;
      const fateMax = rc.fateRerolls ? (rc.fateRerolls.max ?? 3) : 3;

      const abilityHand = (state && state.randomizers && state.randomizers.decks && state.randomizers.decks.ability && Array.isArray(state.randomizers.decks.ability.hand))
        ? state.randomizers.decks.ability.hand
        : [];
      const assists = (pending && Array.isArray(pending.availableAssists))
        ? pending.availableAssists
        : ((state && state.systemMeta && Array.isArray(state.systemMeta.availableAssists)) ? state.systemMeta.availableAssists : []);
      const skillsList = (state && state.systemMeta && Array.isArray(state.systemMeta.skills)) ? state.systemMeta.skills : [];

      const [pickedAssistId, setPickedAssistId] = useState('');
      const [pickedCardIds, setPickedCardIds] = useState([]);
      const [rollMode, setRollMode] = useState((pending && pending.mode) || 'normal');
      const [adHocLabel, setAdHocLabel] = useState('自主行动检定');
      const [adHocDc, setAdHocDc] = useState(rc.baseDc || 12);
      const [adHocSkillId, setAdHocSkillId] = useState('');
      const [checkMethod, setCheckMethod] = useState((pending && pending.checkMethod) || 'dice');
      const [rollingAnim, setRollingAnim] = useState(false);
      const [tumbleVal, setTumbleVal] = useState('20');
      const [justResolved, setJustResolved] = useState(null);
      const [confirmBusy, setConfirmBusy] = useState(false);

      useEffect(() => {
        if (pending) {
          setRollMode(pending.mode || 'normal');
          setJustResolved(null);
        }
      }, [pending && pending.id]);

      function toggleCard(id) {
        setPickedCardIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
      }

      async function triggerRoll(isReroll) {
        if (rollingAnim || confirmBusy) return;
        setRollingAnim(true);
        const start = Date.now();
        const ticker = setInterval(() => {
          const maxFace = rc.diceSystem === 'd100' ? 100 : (rc.diceSystem === '2d6' ? 12 : 20);
          setTumbleVal(String(Math.floor(Math.random() * maxFace) + 1));
        }, 55);

        try {
          const payload = checkMethod === 'poker_duel'
            ? {
                subAction: 'poker-duel',
                checkMethod: 'poker_duel',
                checkPhase: (pending && pending.checkPhase) || 'mid_exchange',
                label: (pending && pending.label) || adHocLabel.trim() || '扑克比手牌对抗',
                handSize: 5,
              }
            : (pending
              ? {
                  subAction: isReroll ? 'reroll' : 'roll',
                  reroll: Boolean(isReroll),
                  mode: rollMode,
                  assistActorId: pickedAssistId || undefined,
                  abilityCardIds: pickedCardIds,
                }
              : {
                  subAction: isReroll ? 'reroll' : 'roll',
                  reroll: Boolean(isReroll),
                  label: adHocLabel.trim() || '行动检定',
                  dc: Number(adHocDc) || 12,
                  skillId: adHocSkillId || undefined,
                  mode: rollMode,
                  assistActorId: pickedAssistId || undefined,
                  abilityCardIds: pickedCardIds,
                });

          const response = await fetch(MANUAL_ROLL_ENDPOINT, {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
              'content-type': 'application/json',
              'x-dsh-trpg-action': 'manual-roll',
            },
            body: JSON.stringify(payload),
          });
          let data = null;
          try { data = await response.json(); } catch (_e) { data = null; }

          const elapsed = Date.now() - start;
          if (elapsed < 650) {
            await new Promise((r) => setTimeout(r, 650 - elapsed));
          }
          clearInterval(ticker);
          setRollingAnim(false);

          if (!response.ok) {
            throw new Error((data && (data.message || data.error)) || `HTTP ${response.status}`);
          }
          if (data && data.roll) {
            setJustResolved(data.roll);
            setPickedCardIds([]);
          }
          if (data && data.state) {
            onStateUpdate(data.state);
          }
        } catch (err) {
          clearInterval(ticker);
          setRollingAnim(false);
          onShowToast(err && err.message ? err.message : '掷骰失败，请重试。');
        }
      }

      async function confirmAndWakeGm() {
        const activeResult = justResolved || lastManual;
        if (!activeResult || confirmBusy) return;
        setConfirmBusy(true);
        try {
          const response = await fetch(MANUAL_ROLL_ENDPOINT, {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
              'content-type': 'application/json',
              'x-dsh-trpg-action': 'manual-roll',
            },
            body: JSON.stringify({
              subAction: 'confirm-wakeup',
              followupPrompt: activeResult.followupPrompt,
            }),
          });
          let data = null;
          try { data = await response.json(); } catch (_e) { data = null; }
          if (!response.ok) {
            throw new Error((data && (data.message || data.error)) || `HTTP ${response.status}`);
          }
          if (data && data.wokeGm) {
            onShowToast('已将你的亲手掷骰结果送交 AI 主持人（已自动关闭深度思考极速推演）！');
            setJustResolved(null);
          } else if (data && data.followupPrompt) {
            onCopyPrompt(data.followupPrompt);
          }
        } catch (err) {
          onShowToast(err && err.message ? err.message : '发送检定结果失败。');
        } finally {
          setConfirmBusy(false);
        }
      }

      const displayRoll = justResolved || (!pending ? lastManual : null);

      return h('section', { className: 'dt-roller-box', 'aria-label': '手动可视化检定台' },
        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' } },
          h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' } },
            h('span', { className: 'dt-kicker2' }, pending ? '🎲 主持人发起待定检定 · 请亲手掷骰' : '🎲 手动可视化检定台'),
            h(Badge, { tone: 'accent' }, `骰制 ${(rc.diceSystem || 'd20').toUpperCase()}`),
            pending && pending.checkPhase ? h(Badge, null,
              pending.checkPhase === 'pre_action' ? '先置检定'
              : pending.checkPhase === 'post_consequence' ? '后置结算' : '交锋对抗') : null,
            h(Badge, { tone: fateLeft > 0 ? 'good' : undefined }, `✨ 命运重投点 ${fateLeft}/${fateMax}`),
            h('button', {
              type: 'button',
              className: `dt-chip${checkMethod === 'dice' ? ' dt-on' : ''}`,
              disabled: rollingAnim,
              onClick: () => setCheckMethod('dice'),
            }, '🎲 掷骰检定'),
            h('button', {
              type: 'button',
              className: `dt-chip${checkMethod === 'poker_duel' ? ' dt-on' : ''}`,
              disabled: rollingAnim,
              onClick: () => setCheckMethod('poker_duel'),
            }, '🃏 扑克比手牌'),
          ),
          props.onClose && !pending
            ? h('button', { type: 'button', className: 'dt-btn', onClick: props.onClose }, '收起检定台')
            : null,
        ),

        pending ? h('div', null,
          h('h3', { className: 'dt-h3', style: { margin: '2px 0 4px' } },
            `${pending.actor || '主角'} · 「${pending.label}」　目标 DC ${pending.dc}`),
          pending.reason ? h('div', { className: 'dt-label' }, `检定情境：${pending.reason}`) : null,
          (pending.stakesSuccess || pending.stakesFail) ? h('div', { className: 'dt-tags', style: { marginTop: '6px' } },
            pending.stakesSuccess ? h(Badge, { tone: 'good' }, `成功预期：${pending.stakesSuccess}`) : null,
            pending.stakesFail ? h(Badge, { tone: 'warn' }, `失败风险：${pending.stakesFail}`) : null,
          ) : null,
          h('div', { className: 'dt-tags', style: { marginTop: '6px' } },
            pending.skillName ? h(Badge, { tone: 'accent' }, `匹配技能：${pending.skillName} Lv.${pending.skillLevel} (+${pending.skillBonus})`) : null,
            pending.identityBonus ? h(Badge, { tone: 'good' }, `身份·${pending.identityName} (+${pending.identityBonus})`) : null,
            pending.equipmentBonus ? h(Badge, { tone: 'good' }, `装备加成 (+${pending.equipmentBonus})`) : null,
          ),
        ) : h('div', { className: 'dt-field-row' },
          h('label', { className: 'dt-field', style: { flex: '2 1 180px', marginTop: 0 } },
            h('span', { className: 'dt-label' }, '自定义检定项目'),
            h('input', {
              type: 'text',
              className: 'dt-input',
              value: adHocLabel,
              onChange: (e) => setAdHocLabel(e.target.value),
            }),
          ),
          h('label', { className: 'dt-field', style: { flex: '1 1 140px', marginTop: 0 } },
            h('span', { className: 'dt-label' }, '调用技能加成'),
            h('select', {
              className: 'dt-select',
              value: adHocSkillId,
              onChange: (e) => setAdHocSkillId(e.target.value),
            },
              h('option', { value: '' }, '自动匹配技能'),
              ...skillsList.map((sk) => {
                const lv = state && state.skillTree && state.skillTree[sk.id] ? state.skillTree[sk.id].level : 0;
                return h('option', { key: sk.id, value: sk.id }, `${sk.name} (Lv.${lv} / +${lv})`);
              }),
            ),
          ),
          h('label', { className: 'dt-field', style: { flex: '0 0 96px', marginTop: 0 } },
            h('span', { className: 'dt-label' }, '目标 DC'),
            h('input', {
              type: 'number',
              className: 'dt-input',
              min: 2,
              max: 95,
              value: adHocDc,
              onChange: (e) => setAdHocDc(Number(e.target.value) || 12),
            }),
          ),
        ),

        /* 优势/劣势、同伴援护与能力手牌助推选择 */
        h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center' } },
          h('div', { className: 'dt-toptools', style: { width: 'auto' } },
            ...[['normal', '标准掷骰'], ['advantage', '优势 (取高)'], ['disadvantage', '劣势 (取低)']].map(([mKey, mLabel]) => h('button', {
              key: mKey,
              type: 'button',
              className: `dt-chip${rollMode === mKey ? ' dt-on' : ''}`,
              disabled: rollingAnim,
              onClick: () => setRollMode(mKey),
            }, mLabel)),
          ),
          assists.length > 0 ? h('div', { className: 'dt-toptools', style: { width: 'auto' } },
            h('span', { className: 'dt-label' }, '🤝 同伴援护：'),
            ...assists.map((as) => h('button', {
              key: as.actorId,
              type: 'button',
              className: `dt-chip${pickedAssistId === as.actorId ? ' dt-on' : ''}`,
              disabled: rollingAnim,
              onClick: () => setPickedAssistId(pickedAssistId === as.actorId ? '' : as.actorId),
            }, `${as.name} (+${as.assistBonus})`)),
          ) : null,
        ),

        abilityHand.length > 0 ? h('div', null,
          h('div', { className: 'dt-label', style: { marginBottom: '4px' } }, '🃏 可选打出能力手牌助推本次检定：'),
          h('div', { className: 'dt-chip-row', style: { margin: 0 } },
            ...abilityHand.map((card) => {
              const cid = card.instanceId || card.id;
              const on = pickedCardIds.includes(cid);
              return h('button', {
                key: cid,
                type: 'button',
                className: `dt-chip${on ? ' dt-on' : ''}`,
                disabled: rollingAnim,
                title: card.effectText || '',
                onClick: () => toggleCard(cid),
              }, `${on ? '✓ ' : ''}【${card.name}】${card.rollBonus ? `+${card.rollBonus}` : ''}${card.rollMode === 'advantage' ? ' 优势' : ''}${card.dcDelta ? ` DC${card.dcDelta}` : ''}`);
            }),
          ),
        ) : null,

        /* 动画骰面舞台与结果拆解 */
        h('div', { className: 'dt-dice-stage' },
          h('div', {
            className: `dt-die-cube${rollingAnim ? ' dt-tumbling' : (displayRoll ? (displayRoll.success ? ' dt-win' : ' dt-lose') : '')}`,
          }, rollingAnim
            ? tumbleVal
            : (displayRoll ? text(displayRoll.total) : '🎲')),

          h('div', { style: { flex: '1 1 240px', minWidth: 0 } },
            rollingAnim
              ? h('div', { className: 'dt-h3', style: { margin: 0 } }, '骰子正在桌面急旋跳动……')
              : displayRoll
                ? h('div', null,
                    h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' } },
                      h(Badge, { tone: displayRoll.success ? 'good' : 'bad' }, `【${displayRoll.outcomeLabel || (displayRoll.success ? '成功' : '失败')}】`),
                      h('strong', null, `${displayRoll.actor} · ${displayRoll.label}`),
                      displayRoll.rerolledWithFate ? h(Badge, { tone: 'accent' }, '✨ 命运重投') : null,
                    ),
                    h('div', { className: 'dt-roll-detail', style: { marginTop: '4px', color: 'var(--dsw-alias-label-primary)' } },
                      displayRoll.formulaText || displayRoll.detail),
                    Array.isArray(displayRoll.bonusRewards) && displayRoll.bonusRewards.length > 0
                      ? h('div', { className: 'dt-label', style: { color: 'var(--dsw-alias-state-success-primary)', marginTop: '3px' } },
                        `额外奖励：${displayRoll.bonusRewards.join('、')}`)
                      : null,
                  )
                : h('div', { className: 'dt-label' }, '点击右侧【🎲 亲手掷骰！】亲自投出骰点，查看完整加值公式拆解！'),
          ),

          h('div', { className: 'dt-toptools', style: { width: 'auto' } },
            h('button', {
              type: 'button',
              className: 'dt-btn dt-primary',
              disabled: rollingAnim || confirmBusy,
              onClick: () => triggerRoll(false),
            }, rollingAnim ? '掷骰中……' : '🎲 亲手掷骰！'),
            (displayRoll && fateLeft > 0 && !pending) ? h('button', {
              type: 'button',
              className: 'dt-btn',
              disabled: rollingAnim || confirmBusy,
              onClick: () => triggerRoll(true),
            }, `✨ 消耗命运点重投 (${fateLeft})`) : null,
            (justResolved && justResolved.followupPrompt) ? h('button', {
              type: 'button',
              className: 'dt-btn dt-primary',
              disabled: rollingAnim || confirmBusy,
              onClick: confirmAndWakeGm,
            }, confirmBusy ? '提交中……' : '🚀 确认结果并推进剧情') : null,
          ),
        ),
      );
    }

    /* ---------------------------------------------------------------------- */
    /* 正式跑团剧场分镜渲染与同伴微行动卡 (TheatricalContext & PartyBeats)      */
    /* ---------------------------------------------------------------------- */

    function TheatricalContext(props) {
      const raw = typeof props.text === 'string' ? props.text.trim() : '';
      if (!raw) return null;
      const blocks = raw.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
      return h('div', { className: 'dt-context-wrap' },
        ...blocks.map((block, idx) => {
          if (block.startsWith('【GM') || block.startsWith('【场面') || block.startsWith('【旁白')) {
            const closeIdx = block.indexOf('】');
            const tag = closeIdx > 0 ? block.slice(0, closeIdx + 1) : '【GM 场面】';
            const rest = closeIdx > 0 ? block.slice(closeIdx + 1).trim() : block;
            return h('div', { key: `ctx-${idx}`, className: 'dt-stage-line dt-stage-gm' },
              h('span', { className: 'dt-stage-speaker' }, tag),
              h('span', null, rest),
            );
          }
          if (block.startsWith('【') && block.indexOf('】') > 1) {
            const closeIdx = block.indexOf('】');
            const speakerTag = block.slice(0, closeIdx + 1);
            const speech = block.slice(closeIdx + 1).trim();
            return h('div', { key: `ctx-${idx}`, className: 'dt-stage-line dt-stage-role' },
              h('span', { className: 'dt-stage-speaker' }, speakerTag),
              h('span', null, speech),
            );
          }
          return h('div', { key: `ctx-${idx}`, className: 'dt-context' }, block);
        }),
      );
    }

    /* ---------------------------------------------------------------------- */
    /* 纯文字大世界已解锁地图看板、副本邀约判定与地点深度交互面板 (WorldMapPanel) */
    /* ---------------------------------------------------------------------- */

    function WorldMapPanel(props) {
      const { state, onStateUpdate, onShowToast } = props;
      const wm = (state && state.worldMap) || null;
      const party = (state && Array.isArray(state.party)) ? state.party : [];
      const player = (state && state.player) || { id: 'pc', name: '主角' };

      const [zoneFilter, setZoneFilter] = useState('unlocked');
      const [selectedLocId, setSelectedLocId] = useState('');
      const [activeRealmId, setActiveRealmId] = useState('');
      const [inviteTargetId, setInviteTargetId] = useState('');
      const [inviteApproach, setInviteApproach] = useState('affinity');
      const [inviteGold, setInviteGold] = useState(0);
      const [inviteResult, setInviteResult] = useState(null);
      const [busy, setBusy] = useState(false);

      async function callMap(payload) {
        setBusy(true);
        try {
          const res = await fetch(MAP_ENDPOINT, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'content-type': 'application/json', 'x-dsh-trpg-action': 'map-action' },
            body: JSON.stringify(payload),
          });
          let data = null;
          try { data = await res.json(); } catch (_e) { data = null; }
          if (!res.ok) throw new Error((data && (data.message || data.error)) || `HTTP ${res.status}`);
          if (data && data.state && typeof onStateUpdate === 'function') onStateUpdate(data.state);
          if (data && data.summary && typeof onShowToast === 'function') onShowToast(data.summary);
          return data;
        } catch (err) {
          if (typeof onShowToast === 'function') onShowToast(err && err.message ? err.message : '地图操作失败');
          return null;
        } finally {
          setBusy(false);
        }
      }

      if (!wm || !Array.isArray(wm.locations) || wm.locations.length === 0) {
        return h('section', { className: 'dt-card' },
          h('div', { className: 'dt-kicker2' }, '🗺 纯文字大世界地图'),
          h('p', { className: 'dt-empty' }, '当前跑团尚未生成文字大世界地图，点一下即可自动补全！'),
          h('button', {
            type: 'button',
            className: 'dt-btn dt-primary',
            disabled: busy,
            onClick: () => callMap({ subAction: 'explore' }),
          }, '🗺 初始化大世界地图'),
        );
      }

      const locs = wm.locations;
      const actorLocs = wm.actorLocations || {};
      const pcLocId = actorLocs.pc || (locs[0] && locs[0].id) || '';
      const pcLoc = locs.find((l) => l.id === pcLocId) || locs[0];
      const realms = Array.isArray(wm.realms) ? wm.realms : [];
      const curRealm = activeRealmId || wm.currentRealmId || (realms[0] && realms[0].id) || '';
      const expedition = wm.activeExpedition || null;

      const unlockedLocs = locs.filter((l) => l.fogState === 'unlocked' || (!l.fogState && l.discovered !== false));
      const rumoredLocs = locs.filter((l) => l.fogState === 'rumored');
      const pctUnlocked = locs.length > 0 ? Math.round((unlockedLocs.length / locs.length) * 100) : 100;

      const realmFiltered = (wm.mapTopology === 'multi-realm' && curRealm && realms.length > 0)
        ? (() => {
            const rm = realms.find((r) => r.id === curRealm);
            if (!rm || !Array.isArray(rm.locationIds)) return locs;
            return locs.filter((l) => rm.locationIds.includes(l.id));
          })()
        : locs;

      const visibleLocs = realmFiltered.filter((l) => {
        const isUnlocked = l.fogState === 'unlocked' || (!l.fogState && l.discovered !== false);
        if (zoneFilter === 'rumored') return l.fogState === 'rumored';
        if (!isUnlocked) return false;
        if (zoneFilter === 'unlocked') return true;
        return l.zoneType === zoneFilter;
      });

      const activeDetailLoc = locs.find((l) => l.id === selectedLocId) || pcLoc;
      const actorNameById = (aid) => {
        if (aid === 'pc') return player.name || '主角';
        const m = party.find((p) => p && p.id === aid);
        return (m && m.name) || aid;
      };
      const actorsAt = (locId) => Object.entries(actorLocs)
        .filter(([, lid]) => lid === locId)
        .map(([aid]) => ({ id: aid, name: actorNameById(aid) }));

      const zoneLabels = {
        home: '🏠 居住地',
        daily: '☕ 日常场所',
        hub: '🏛 枢纽坊市',
        dungeon: '⚔ 副本禁区',
        secret: '🔮 隐藏秘境',
      };

      const dangerStars = (n) => {
        const count = Math.max(0, Math.min(5, Number(n) || 0));
        return count > 0 ? '★'.repeat(count) : '安全区';
      };

      return h('div', { className: 'dt-stack' },
        /* 顶部地图看板总控条：位面切换 / 迷雾探索进度 / 当前位置与探索/回家 */
        h('section', { className: 'dt-card' },
          h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' } },
            h('div', null,
              h('div', { className: 'dt-kicker2' },
                wm.mapTopology === 'multi-realm' ? '🌀 非线性多位面穿梭地图看板' : '🗺 非线性迷雾大世界 · 已解锁地图看板'),
              h('h2', { className: 'dt-h2', style: { margin: '2px 0 0' } },
                `📍 当前所在：${pcLoc ? pcLoc.name : '未知'}　·　已解锁 ${unlockedLocs.length}/${locs.length} (${pctUnlocked}%)`),
            ),
            h('div', { className: 'dt-toptools', style: { width: 'auto' } },
              h('button', {
                type: 'button',
                className: 'dt-btn dt-primary',
                disabled: busy,
                onClick: () => callMap({ subAction: 'explore' }),
              }, '🔎 实地探索驱散迷雾'),
              h('button', {
                type: 'button',
                className: 'dt-btn',
                disabled: busy,
                onClick: () => callMap({ subAction: 'rest-home' }),
              }, '🏠 回家休整回血'),
            ),
          ),
          h('div', { className: 'dt-meters', style: { marginTop: '6px' } },
            h(Meter, { label: `迷雾探索进度（传闻中 ${rumoredLocs.length} 处）`, value: unlockedLocs.length, max: locs.length, hp: true }),
          ),

          /* 多位面切换条（无限流 / 太空歌剧等 multi-realm 世界） */
          realms.length > 0 ? h('div', { className: 'dt-chip-row', style: { marginBottom: '2px' } },
            ...realms.map((rm) => h('button', {
              key: rm.id,
              type: 'button',
              className: `dt-chip${curRealm === rm.id ? ' dt-on' : ''}`,
              disabled: busy,
              onClick: () => {
                setActiveRealmId(rm.id);
                if (rm.unlocked !== false) callMap({ subAction: 'travel-realm', realmId: rm.id });
              },
            }, `${rm.unlocked === false ? '🔒 ' : '🌐 '}${rm.name}`)),
          ) : null,

          /* 当前远征副本小队条 */
          expedition && expedition.destinationId ? h('div', { className: 'dt-banner dt-banner-accent', style: { margin: '8px 0 0' } },
            h('div', null,
              h('strong', null, `⚔ 副本远征小队：目标「${expedition.destinationName || expedition.destinationId}」(${dangerStars(expedition.dangerStars)})`),
              h('div', { className: 'dt-label', style: { marginTop: '2px' } },
                `当前随行队员（主视角）：${(expedition.squadIds || ['pc']).map(actorNameById).join('、')} · 状态：${expedition.status === 'in_dungeon' ? '副本探索中' : '集结邀约中'}`),
            ),
            h('div', { className: 'dt-toptools', style: { width: 'auto' } },
              expedition.status !== 'in_dungeon' ? h('button', {
                type: 'button',
                className: 'dt-btn dt-primary',
                disabled: busy,
                onClick: () => callMap({ subAction: 'enter-dungeon', destinationId: expedition.destinationId }),
              }, '🚀 率队正式进入副本') : h('button', {
                type: 'button',
                className: 'dt-btn',
                disabled: busy,
                onClick: () => callMap({ subAction: 'return-base' }),
              }, '🏡 撤回安全驻地'),
            ),
          ) : null,
        ),

        /* 区域筛选条 */
        h('div', { className: 'dt-chip-row', style: { margin: 0 } },
          ...[
            ['unlocked', `全部已解锁 (${unlockedLocs.length})`],
            ['home', '🏠 居住地'],
            ['daily', '☕ 日常场所'],
            ['hub', '🏛 枢纽坊市'],
            ['dungeon', '⚔ 副本禁区'],
            ['secret', '🔮 隐藏秘境'],
            ['rumored', `🌫 迷雾传闻 (${rumoredLocs.length})`],
          ].map(([fk, fl]) => h('button', {
            key: fk,
            type: 'button',
            className: `dt-chip${zoneFilter === fk ? ' dt-on' : ''}`,
            onClick: () => setZoneFilter(fk),
          }, fl)),
        ),

        /* 地点卡片网格 */
        visibleLocs.length > 0 ? h('div', { className: 'dt-preset-grid' },
          ...visibleLocs.map((loc) => {
            const here = loc.id === pcLocId;
            const picked = activeDetailLoc && activeDetailLoc.id === loc.id;
            const people = actorsAt(loc.id);
            const isRumored = loc.fogState === 'rumored';
            return h('div', {
              key: loc.id,
              className: `dt-preset${picked ? ' dt-on' : ''}`,
              onClick: () => setSelectedLocId(loc.id),
            },
              h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '4px', flexWrap: 'wrap' } },
                h(Badge, { tone: loc.zoneType === 'dungeon' ? 'bad' : (loc.zoneType === 'home' ? 'good' : 'accent') },
                  isRumored ? '🌫 迷雾传闻' : (zoneLabels[loc.zoneType] || loc.zoneType)),
                h(Badge, { tone: loc.dangerStars >= 3 ? 'warn' : undefined }, dangerStars(loc.dangerStars)),
              ),
              h('div', { className: 'dt-preset-title' }, `${here ? '📍 ' : ''}${loc.name}`),
              h('div', { className: 'dt-preset-desc' }, loc.description || '文字地理区域'),
              people.length > 0 ? h('div', { className: 'dt-tags', style: { marginTop: '2px' } },
                ...people.map((pe) => h(Badge, { key: pe.id, tone: pe.id === 'pc' ? 'good' : 'accent' }, `👤 ${pe.name}`)),
              ) : null,
              h('div', { style: { marginTop: 'auto', paddingTop: '6px', display: 'flex', gap: '6px', flexWrap: 'wrap' } },
                isRumored
                  ? h('button', {
                    type: 'button',
                    className: 'dt-btn dt-btn-xs dt-primary',
                    disabled: busy,
                    onClick: (ev) => {
                      ev.stopPropagation();
                      callMap({ subAction: 'unlock-location', locationId: loc.id, reason: '实地探查驱散迷雾' });
                    },
                  }, '🌫 探查解锁此地')
                  : (!here ? h('button', {
                    type: 'button',
                    className: 'dt-btn dt-btn-xs dt-primary',
                    disabled: busy,
                    onClick: (ev) => {
                      ev.stopPropagation();
                      callMap({ subAction: 'travel', destinationId: loc.id });
                    },
                  }, `📍 前往 (${loc.travelTimeLabel || '片刻'})`) : h(Badge, { tone: 'good' }, '当前位置')),
              ),
            );
          }),
        ) : h('p', { className: 'dt-empty' }, '该分类下暂无地点，可点击「🔎 实地探索驱散迷雾」发现新区域！'),

        /* 选中地点的深度详情与交互操作台 */
        activeDetailLoc ? h('section', { className: 'dt-card dt-scene' },
          h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' } },
            h('div', null,
              h('div', { className: 'dt-kicker2' }, `📍 地点详情与深度交互台 · ${zoneLabels[activeDetailLoc.zoneType] || activeDetailLoc.zoneType}`),
              h('h3', { className: 'dt-h3', style: { margin: '2px 0 0' } }, `${activeDetailLoc.name}（${dangerStars(activeDetailLoc.dangerStars)}）`),
            ),
            activeDetailLoc.id !== pcLocId && activeDetailLoc.fogState !== 'rumored' ? h('button', {
              type: 'button',
              className: 'dt-btn dt-primary',
              disabled: busy,
              onClick: () => callMap({ subAction: 'travel', destinationId: activeDetailLoc.id }),
            }, `📍 立即前往「${activeDetailLoc.name}」`) : null,
          ),
          h('p', { className: 'dt-p' }, activeDetailLoc.description),
          activeDetailLoc.atmosphere ? h('div', { className: 'dt-label' }, `氛围：${activeDetailLoc.atmosphere}`) : null,
          Array.isArray(activeDetailLoc.actions) && activeDetailLoc.actions.length > 0 ? h('div', { style: { marginTop: '8px' } },
            h('div', { className: 'dt-kicker2', style: { marginBottom: '4px' } }, '✨ 本地点专属深度操作'),
            h('div', { className: 'dt-toptools' },
              ...activeDetailLoc.actions.map((act) => h('button', {
                key: act.id || act.label,
                type: 'button',
                className: 'dt-btn dt-primary',
                disabled: busy,
                title: act.desc || '',
                onClick: () => callMap({ subAction: 'location-action', locationId: activeDetailLoc.id, actionId: act.id }),
              }, `${act.label}${act.costGold ? ` (-${act.costGold})` : ''}`)),
            ),
          ) : null,

          /* 副本邀约同伴组队判定台（好感 / 信赖 / 霸气 / 分红；生死相依免检定秒答） */
          party.length > 0 && (activeDetailLoc.zoneType === 'dungeon' || activeDetailLoc.zoneType === 'secret' || activeDetailLoc.dangerStars >= 2) ? h('div', { className: 'dt-stat-editor', style: { marginTop: '10px', borderColor: 'var(--dsw-alias-border-selected)' } },
            h('div', { className: 'dt-kicker2' }, `🤝 邀约同伴同去「${activeDetailLoc.name}」（好感 · 信赖 · 霸气 · 分红判定；生死相依免检定秒答！）`),
            h('div', { className: 'dt-field-row' },
              h('label', { className: 'dt-field' },
                h('span', { className: 'dt-label' }, '选择邀约同伴'),
                h('select', {
                  className: 'dt-select',
                  value: inviteTargetId || (party[0] && party[0].id) || '',
                  onChange: (e) => setInviteTargetId(e.target.value),
                },
                  ...party.map((m) => h('option', { key: m.id, value: m.id }, `${m.name}（${m.publicRole || m.role || '同伴'}）`)),
                ),
              ),
              h('label', { className: 'dt-field' },
                h('span', { className: 'dt-label' }, '说服 / 邀约方式'),
                h('select', {
                  className: 'dt-select',
                  value: inviteApproach,
                  onChange: (e) => setInviteApproach(e.target.value),
                },
                  h('option', { value: 'affinity' }, '💕 凭好感与交情相邀'),
                  h('option', { value: 'trust' }, '🛡 凭信赖与并肩托付'),
                  h('option', { value: 'aura' }, '👑 凭霸气/威望/口才号召'),
                  h('option', { value: 'reward' }, '💰 许诺战利品重金分红'),
                ),
              ),
              inviteApproach === 'reward' ? h('label', { className: 'dt-field', style: { flex: '0 0 110px' } },
                h('span', { className: 'dt-label' }, '出价金额'),
                h('input', {
                  type: 'number',
                  className: 'dt-input',
                  min: 0,
                  value: inviteGold,
                  onChange: (e) => setInviteGold(Number(e.target.value) || 0),
                }),
              ) : null,
            ),
            h('div', { className: 'dt-toptools', style: { marginTop: '8px' } },
              h('button', {
                type: 'button',
                className: 'dt-btn dt-primary',
                disabled: busy,
                onClick: async () => {
                  const res = await callMap({
                    subAction: 'invite-dungeon',
                    targetActorId: inviteTargetId || (party[0] && party[0].id),
                    destinationId: activeDetailLoc.id,
                    approach: inviteApproach,
                    goldOffer: inviteApproach === 'reward' ? inviteGold : 0,
                  });
                  if (res && res.result) setInviteResult(res.result);
                },
              }, '🎲 发起副本组队邀约判定'),
              h('button', {
                type: 'button',
                className: 'dt-btn',
                disabled: busy,
                onClick: () => callMap({ subAction: 'enter-dungeon', destinationId: activeDetailLoc.id }),
              }, '⚔ 率当前小队直接进入此副本'),
            ),
            inviteResult ? h('div', { className: `dt-banner${inviteResult.accepted ? ' dt-banner-good' : ''}`, style: { margin: '6px 0 0' } },
              h('span', null, `${inviteResult.autoAccepted ? '💞 生死相依免检定秒答：' : (inviteResult.accepted ? '✅ 邀约成功：' : '❌ 暂被婉拒：')}${inviteResult.responseLine || inviteResult.summary || ''}`),
            ) : null,
          ) : null,
        ) : null,
      );
    }

    function PartyBeatsSection(props) {
      const beats = Array.isArray(props.beats) ? props.beats : [];
      if (!beats.length) return null;
      return h('div', { style: { marginTop: '14px' } },
        h('div', { className: 'dt-kicker2' }, '🎭 本拍在场同伴动向与互动反应'),
        h('div', { className: 'dt-beats-grid' },
          ...beats.map((b, i) => h('div', { key: `${b.actorId || b.name}-${i}`, className: 'dt-beat-card' },
            h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', flexWrap: 'wrap' } },
              h('strong', { style: { fontSize: '1.02em' } }, b.name || '同伴'),
              b.mood ? h(Badge, { tone: 'accent' }, b.mood) : null,
            ),
            b.action ? h('div', { className: 'dt-label', style: { fontSize: '0.92em', lineHeight: 1.5 } }, `*${b.action}*`) : null,
            b.line ? h('div', { style: { fontSize: '1em', lineHeight: 1.6, color: 'var(--dsw-alias-label-primary)' } }, b.line) : null,
            b.relationHint ? h('div', { className: 'dt-label', style: { fontSize: '12.5px', color: 'var(--dsw-alias-brand-primary)' } }, `↳ ${b.relationHint}`) : null,
          )),
        ),
      );
    }

    /* ---------------------------------------------------------------------- */
    /* 商店与道具卡牌台 (ShopAndCardsPanel)                                     */
    /* ---------------------------------------------------------------------- */

    function ShopAndCardsPanel(props) {
      const { state, onStateUpdate, onShowToast } = props;
      const eco = (state && state.economy) || { currencyName: '金币', currencySymbol: 'G', balance: 0, tokenName: '命运徽章', tokens: 0, ledger: [] };
      const charShops = (state && state.characterShops && typeof state.characterShops === 'object') ? state.characterShops : {};
      const shopActorIds = Object.keys(charShops);
      const [activeShopActorId, setActiveShopActorId] = useState(shopActorIds[0] || 'pc');
      const effectiveShopActor = charShops[activeShopActorId] ? activeShopActorId : (shopActorIds[0] || 'pc');
      const shop = (charShops[effectiveShopActor]) || (state && state.shop) || { tier: 1, refreshCost: 15, stock: [] };
      const eligMap = (state && state.systemMeta && state.systemMeta.shopEligibilityByActor) || {};
      const shopElig = eligMap[effectiveShopActor] || null;
      const worldDay = (state && (state.worldDay || (state.systemMeta && state.systemMeta.worldDay))) || 1;
      const inv = (state && Array.isArray(state.inventory)) ? state.inventory : [];
      const rand = (state && state.randomizers) || {};
      const poker = rand.poker || { drawPile: [], hand: [], discardPile: [], lastEvaluation: null };
      const decks = rand.decks || {};
      const discount = (state && state.systemMeta && state.systemMeta.effectiveShopDiscount) || 1.0;
      const party = (state && Array.isArray(state.party)) ? state.party : [];
      const resurrectionLaw = (state && state.directorConfig && state.directorConfig.resurrectionLaw) || 'mystic-revival';

      const [shelfFilter, setShelfFilter] = useState('all');
      const [busy, setBusy] = useState(false);

      async function callShop(payload) {
        setBusy(true);
        try {
          const res = await fetch(SHOP_ENDPOINT, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'content-type': 'application/json', 'x-dsh-trpg-action': 'shop-action' },
            body: JSON.stringify(payload),
          });
          let data = null;
          try { data = await res.json(); } catch (_e) { data = null; }
          if (!res.ok) throw new Error((data && (data.message || data.error)) || `HTTP ${res.status}`);
          if (data && data.state) onStateUpdate(data.state);
          if (data && data.summary) onShowToast(data.summary);
        } catch (err) {
          onShowToast(err && err.message ? err.message : '商城操作失败');
        } finally {
          setBusy(false);
        }
      }

      async function callCards(payload) {
        setBusy(true);
        try {
          const res = await fetch(CARDS_ENDPOINT, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'content-type': 'application/json', 'x-dsh-trpg-action': 'card-action' },
            body: JSON.stringify(payload),
          });
          let data = null;
          try { data = await res.json(); } catch (_e) { data = null; }
          if (!res.ok) throw new Error((data && (data.message || data.error)) || `HTTP ${res.status}`);
          if (data && data.state) onStateUpdate(data.state);
          if (data && data.summary) onShowToast(data.summary);
        } catch (err) {
          onShowToast(err && err.message ? err.message : '卡牌操作失败');
        } finally {
          setBusy(false);
        }
      }

      const recallableAllies = party.filter((m) => m && (
        m.lifeStatus === 'mia_exited'
        || m.lifeStatus === 'incapacitated'
        || (m.lifeStatus === 'dead' && resurrectionLaw === 'hub-exchange-revive')
      ));

      const filteredStock = (shop.stock || []).filter((item) => shelfFilter === 'all' || item.category === shelfFilter);

      return h('div', { className: 'dt-stack' },
        /* 1. 钱包总览与中枢复活/接应服务 */
        h('section', { className: 'dt-card' },
          h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' } },
            h('div', null,
              h('div', { className: 'dt-kicker2' }, '世界钱包与补给中枢'),
              h('h2', { className: 'dt-h2', style: { margin: '3px 0 0' } },
                `💰 ${eco.balance} ${eco.currencyName} (${eco.currencySymbol})　·　🏅 ${eco.tokens} ${eco.tokenName}`),
            ),
            h('div', { className: 'dt-toptools', style: { width: 'auto' } },
              discount < 1 ? h(Badge, { tone: 'good' }, `享 ${Math.round(discount * 100)}% 折扣`) : null,
              h(Badge, null, `📅 第 ${worldDay} 天`),
              h(Badge, { tone: 'accent' }, `品阶 T${shop.tier || 1}`),
              h('button', {
                type: 'button',
                className: `dt-btn${shopElig && shopElig.canRefreshNow ? ' dt-primary' : ''}`,
                disabled: busy || (shopElig ? !shopElig.canRefreshNow : false),
                onClick: () => callShop({
                  subAction: 'refresh',
                  actorId: effectiveShopActor,
                  trigger: (shopElig && shopElig.recommendedTrigger) || undefined,
                }),
              }, shopElig
                ? (shopElig.cardRefreshReady
                  ? `🃏 得卡共鸣免费刷新 (${shopElig.cardRefreshCharges})`
                  : shopElig.dayCycleReady
                    ? '🌅 满周期免费补货'
                    : shopElig.voucherReady
                      ? `🎫 消耗刷新令 (${shopElig.voucherCount})`
                      : shopElig.canRefreshNow
                        ? `🔄 常规补货 (-${shop.refreshCost || 15} ${eco.currencySymbol})`
                        : (shopElig.turnsRemaining > 0 ? `⏳ 补货冷却中 (${shopElig.turnsRemaining} 回合)` : '🔒 暂不可刷'))
                : `🔄 刷新货架 (-${shop.refreshCost || 15} ${eco.currencySymbol})`),
            ),
          ),

          /* 分角色专属个人商店切换标签栏 */
          shopActorIds.length > 1 ? h('div', { className: 'dt-chip-row', style: { marginTop: '8px', marginBottom: '2px' } },
            ...shopActorIds.map((aid) => {
              const cs = charShops[aid];
              const el = eligMap[aid];
              const hasFree = el && (el.cardRefreshReady || el.dayCycleReady || el.conditionRefreshReady);
              return h('button', {
                key: aid,
                type: 'button',
                className: `dt-chip${effectiveShopActor === aid ? ' dt-on' : ''}`,
                onClick: () => setActiveShopActorId(aid),
              }, `${aid === 'pc' ? '🧑 ' : '✨ '}${(cs && cs.shopTitle) || aid}${hasFree ? ' 🔔' : ''}`);
            }),
          ) : null,

          shopElig && shopElig.statusBadge ? h('div', { className: 'dt-label', style: { marginTop: '4px' } }, shopElig.statusBadge) : null,

          recallableAllies.length > 0 ? h('div', { className: 'dt-banner dt-banner-accent', style: { marginBottom: 0 } },
            h('span', null, '同伴接应 / 中枢重构服务：'),
            h('div', { className: 'dt-toptools', style: { width: 'auto' } },
              ...recallableAllies.map((ally) => h('button', {
                key: ally.id,
                type: 'button',
                className: 'dt-btn dt-primary',
                disabled: busy,
                onClick: () => callShop({
                  subAction: 'hub-revive',
                  actorId: ally.id,
                  payHubCost: ally.lifeStatus === 'dead',
                }),
              }, ally.lifeStatus === 'dead'
                ? `✨ 中枢兑换复活「${ally.name}」`
                : `📡 接应「${ally.name}」归队`)),
            ),
          ) : null,

          Array.isArray(eco.ledger) && eco.ledger.length > 0 ? h('details', { className: 'dt-details' },
            h('summary', null, `查看最近收支流水（${eco.ledger.length} 条）`),
            h('div', { className: 'dt-stack', style: { gap: '4px', marginTop: '8px' } },
              ...eco.ledger.slice(-8).reverse().map((tx) => h('div', { key: tx.id, className: 'dt-label' },
                `${fmtTime(tx.time)} · ${tx.reason}：${tx.delta >= 0 ? `+${tx.delta}` : tx.delta} ${eco.currencyName}（余额 ${tx.balanceAfter}）`)),
            ),
          ) : null,
        ),

        /* 2. 商城四大货架 */
        h('section', { className: 'dt-card' },
          h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' } },
            h('h3', { className: 'dt-h3', style: { margin: 0 } }, '🏪 世界特色商城货架'),
            h('div', { className: 'dt-chip-row', style: { margin: 0 } },
              ...[['all', '全部'], ['consumable', '🧪 补给消耗品'], ['equipment', '⚔️ 武器装备'], ['skillbook', '📖 技能秘籍'], ['mystery_pack', '🎁 盲盒卡包']].map(([cid, clabel]) => h('button', {
                key: cid,
                type: 'button',
                className: `dt-chip${shelfFilter === cid ? ' dt-on' : ''}`,
                onClick: () => setShelfFilter(cid),
              }, clabel)),
            ),
          ),
          h('div', { className: 'dt-preset-grid', style: { marginTop: '12px' } },
            ...filteredStock.map((item) => {
              const finalPrice = Math.max(1, Math.round((Number(item.price) || 10) * discount));
              return h('div', { key: item.stockId || item.tplId, className: 'dt-preset' },
                h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '6px', flexWrap: 'wrap' } },
                  h(Badge, { tone: rarityTone(item.rarity) }, item.rarityLabel || item.rarity),
                  h('span', { className: 'dt-label' }, `${item.categoryLabel || item.category} · 库存 ${item.stock}`),
                ),
                h('div', { className: 'dt-preset-title' }, item.name),
                h('div', { className: 'dt-preset-desc' }, item.effectText),
                item.rollBonus ? h(Badge, { tone: 'good' }, `穿戴检定 +${item.rollBonus}`) : null,
                h('div', { style: { marginTop: 'auto', paddingTop: '8px' } },
                  h('button', {
                    type: 'button',
                    className: 'dt-btn dt-primary',
                    style: { width: '100%' },
                    disabled: busy || item.stock <= 0 || eco.balance < finalPrice,
                    onClick: () => callShop({
                      subAction: 'buy',
                      actorId: effectiveShopActor,
                      stockId: item.stockId || item.tplId,
                      autoEquip: item.category === 'equipment',
                    }),
                  }, item.stock <= 0 ? '已售罄' : `购买 (${finalPrice} ${eco.currencySymbol})`),
                ),
              );
            }),
          ),
        ),

        /* 3. 结构化背包与穿戴管理 */
        h('section', { className: 'dt-card' },
          h('h3', { className: 'dt-h3' }, `🎒 行囊与装备栏（${inv.length} 项）`),
          inv.length > 0 ? h('div', { className: 'dt-cols' },
            ...inv.map((it) => h('div', { key: it.id, className: 'dt-mp-roomrow' },
              h('div', null,
                h('div', { style: { display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' } },
                  h('strong', null, `${it.name}${it.qty > 1 ? ` ×${it.qty}` : ''}`),
                  it.equipped ? h(Badge, { tone: 'good' }, `已装备${it.rollBonus ? ` +${it.rollBonus}` : ''}`) : null,
                  h(Badge, { tone: rarityTone(it.rarity) }, it.rarity),
                ),
                h('div', { className: 'dt-label', style: { marginTop: '3px' } }, it.effectText || '随身物资'),
              ),
              h('div', { className: 'dt-toptools', style: { width: 'auto' } },
                (it.equipSlot || it.category === 'equipment') ? h('button', {
                  type: 'button',
                  className: 'dt-btn dt-primary',
                  disabled: busy,
                  onClick: () => callShop({ subAction: 'equip', itemId: it.id }),
                }, it.equipped ? '卸下' : '装备') : null,
                it.consumable ? h('button', {
                  type: 'button',
                  className: 'dt-btn dt-primary',
                  disabled: busy,
                  onClick: () => callShop({ subAction: 'use', itemId: it.id }),
                }, '使用') : null,
                h('button', {
                  type: 'button',
                  className: 'dt-btn',
                  disabled: busy,
                  onClick: () => callShop({ subAction: 'sell', itemId: it.id, qty: 1 }),
                }, '出售'),
              ),
            )),
          ) : h('p', { className: 'dt-empty' }, '背包还是空的，可以在上方商城选购装备、补给或盲盒。'),
        ),

        /* 4. 54 张宿命扑克牌桌 */
        h('section', { className: 'dt-card' },
          h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' } },
            h('div', null,
              h('div', { className: 'dt-kicker2' }, '多元随机道具台 · 标准 54 张扑克牌（含大小王）'),
              h('h3', { className: 'dt-h3', style: { margin: '2px 0 0' } },
                `🃏 宿命扑克牌桌（牌堆剩余 ${(poker.drawPile || []).length} 张）`),
            ),
            h('div', { className: 'dt-toptools', style: { width: 'auto' } },
              h('button', { type: 'button', className: 'dt-btn dt-primary', disabled: busy, onClick: () => callCards({ subAction: 'poker-draw', count: 1 }) }, '抽 1 张'),
              h('button', { type: 'button', className: 'dt-btn dt-primary', disabled: busy, onClick: () => callCards({ subAction: 'poker-draw', count: 5 }) }, '抽 5 张组牌型'),
              (poker.hand || []).length > 0 ? h('button', { type: 'button', className: 'dt-btn', disabled: busy, onClick: () => callCards({ subAction: 'poker-discard', cardId: 'all' }) }, '全部弃置') : null,
              h('button', { type: 'button', className: 'dt-btn', disabled: busy, onClick: () => callCards({ subAction: 'poker-shuffle' }) }, '重洗 54 张牌'),
            ),
          ),
          (poker.hand || []).length > 0 ? h('div', { className: 'dt-poker-row' },
            ...(poker.hand || []).map((c) => h('button', {
              key: c.id,
              type: 'button',
              className: `dt-poker-card${c.color === 'red' ? ' dt-red' : ''}`,
              title: '点击单张弃牌',
              disabled: busy,
              onClick: () => callCards({ subAction: 'poker-discard', cardId: c.id }),
            }, c.label)),
          ) : h('p', { className: 'dt-empty' }, '点击「抽 1 张」或「抽 5 张组牌型」进行扑克占测（支持同花顺、四条、满堂彩、顺子、大小王破局解算）。'),
          poker.lastEvaluation && poker.lastEvaluation.comboKey !== 'empty' ? h('div', { className: 'dt-banner dt-banner-accent', style: { marginBottom: 0 } },
            h('div', null,
              h('strong', null, `牌型解算：【${poker.lastEvaluation.comboLabel}】`),
              h('div', { className: 'dt-label', style: { marginTop: '2px' } }, poker.lastEvaluation.interpretation),
            ),
          ) : null,
        ),

        /* 5. 三大跑团专属卡组 + 幸运硬币/签筒/轮盘 */
        h('section', { className: 'dt-card' },
          h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' } },
            h('h3', { className: 'dt-h3', style: { margin: 0 } }, '🎴 三大跑团卡组与幸运随机工具'),
            h('div', { className: 'dt-toptools', style: { width: 'auto' } },
              h('button', { type: 'button', className: 'dt-btn', disabled: busy, onClick: () => callCards({ subAction: 'coin' }) }, '🪙 抛命运硬币'),
              h('button', { type: 'button', className: 'dt-btn', disabled: busy, onClick: () => callCards({ subAction: 'fortune-stick' }) }, '🎋 摇签筒解签'),
              h('button', { type: 'button', className: 'dt-btn', disabled: busy, onClick: () => callCards({ subAction: 'wheel', chambers: 6 }) }, '🎡 转危机轮盘'),
            ),
          ),

          rand.activeIdentity ? h('div', { className: 'dt-banner dt-banner-good' },
            h('div', null,
              h('strong', null, `👑 当前觉醒身份卡：【${rand.activeIdentity.name}】`),
              h('div', { className: 'dt-label' }, rand.activeIdentity.effectText || rand.activeIdentity.trait),
            ),
          ) : null,

          (rand.lastCoin || rand.lastFortuneStick || rand.lastWheel || rand.nextRollBuff) ? h('div', { className: 'dt-tags', style: { marginTop: '8px' } },
            rand.nextRollBuff ? h(Badge, { tone: 'good' }, `下次检定吉兆：+${rand.nextRollBuff.rollBonus || 0}`) : null,
            rand.lastCoin ? h(Badge, { tone: 'accent' }, `硬币：${rand.lastCoin.label}`) : null,
            rand.lastFortuneStick ? h(Badge, { tone: 'accent' }, `签筒：${rand.lastFortuneStick.tierLabel}（${rand.lastFortuneStick.poem}）`) : null,
            rand.lastWheel ? h(Badge, { tone: rand.lastWheel.danger ? 'bad' : 'good' }, `轮盘：${rand.lastWheel.label}`) : null,
          ) : null,

          h('div', { className: 'dt-cols', style: { marginTop: '12px' } },
            ...[['identity', '👑 身份卡组'], ['ability', '⚡ 能力/战术卡组'], ['item', '🔮 奇物/道具卡组']].map(([dKey, dTitle]) => {
              const d = decks[dKey] || { drawPile: [], hand: [] };
              return h('div', { key: dKey, className: 'dt-stat-editor', style: { marginTop: 0 } },
                h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' } },
                  h('strong', null, `${dTitle} (余 ${(d.drawPile || []).length})`),
                  h('button', {
                    type: 'button',
                    className: 'dt-btn dt-primary',
                    disabled: busy,
                    onClick: () => callCards({ subAction: 'deck-draw', deckType: dKey, count: 1 }),
                  }, '抽 1 张'),
                ),
                (d.hand || []).length > 0 ? h('div', { className: 'dt-stack', style: { gap: '8px', marginTop: '6px' } },
                  ...(d.hand || []).map((card) => h('div', { key: card.instanceId || card.id, className: 'dt-ability', style: { marginTop: 0 } },
                    h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' } },
                      h('strong', null, card.name),
                      h('button', {
                        type: 'button',
                        className: 'dt-btn dt-primary',
                        disabled: busy,
                        onClick: () => callCards({ subAction: 'deck-play', deckType: dKey, cardId: card.instanceId || card.id }),
                      }, dKey === 'identity' ? '激活身份' : '打出'),
                    ),
                    h('div', { className: 'dt-label', style: { marginTop: '4px' } }, card.effectText),
                  )),
                ) : h('div', { className: 'dt-label', style: { marginTop: '6px' } }, '手牌为空，点击抽牌或开启商城盲盒获取。'),
              );
            }),
          ),
        ),
      );
    }

    /* ---------------------------------------------------------------------- */
    /* 技能树与等级成长面板 (SkillsPanel)                                       */
    /* ---------------------------------------------------------------------- */

    function SkillsPanel(props) {
      const { state, onStateUpdate, onShowToast } = props;
      const prog = (state && state.progression) || { level: 1, xp: 0, nextLevelXp: 100, skillPoints: 4, statPoints: 1 };
      const tree = (state && state.skillTree) || {};
      const meta = (state && state.systemMeta) || {};
      const categories = Array.isArray(meta.skillCategories) ? meta.skillCategories : [];
      const skills = Array.isArray(meta.skills) ? meta.skills : Object.values(tree);
      const attrs = resolveAttributeEntries(state && state.player, state && state.worldFramework);

      const [busy, setBusy] = useState(false);

      async function callSkills(payload) {
        setBusy(true);
        try {
          const res = await fetch(SKILLS_ENDPOINT, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'content-type': 'application/json', 'x-dsh-trpg-action': 'skill-action' },
            body: JSON.stringify(payload),
          });
          let data = null;
          try { data = await res.json(); } catch (_e) { data = null; }
          if (!res.ok) throw new Error((data && (data.message || data.error)) || `HTTP ${res.status}`);
          if (data && data.state) onStateUpdate(data.state);
          if (data && data.summary) onShowToast(data.summary);
        } catch (err) {
          onShowToast(err && err.message ? err.message : '技能加点失败');
        } finally {
          setBusy(false);
        }
      }

      const grouped = categories.length > 0
        ? categories.map((cat) => ({
            ...cat,
            items: skills.filter((s) => s.category === cat.id),
          }))
        : [{ id: 'all', label: '核心专精技能树', items: skills }];

      return h('div', { className: 'dt-stack' },
        h('section', { className: 'dt-card' },
          h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' } },
            h('div', null,
              h('div', { className: 'dt-kicker2' }, '角色等级与自由技能点（点亮立即增加对应检定修正！）'),
              h('h2', { className: 'dt-h2', style: { margin: '3px 0 0' } },
                `🌟 等级 Lv.${prog.level}　·　可用技能点 ${prog.skillPoints}`),
            ),
            h('div', { className: 'dt-tags', style: { margin: 0 } },
              h(Badge, { tone: prog.skillPoints > 0 ? 'good' : undefined }, `技能点剩余 ${prog.skillPoints}`),
              prog.statPoints > 0 ? h(Badge, { tone: 'accent' }, `可分配属性点 ${prog.statPoints}`) : null,
            ),
          ),
          h('div', { className: 'dt-meters', style: { marginTop: '10px' } },
            h(Meter, { label: '成长经验 (XP)', value: prog.xp, max: prog.nextLevelXp, hp: true }),
          ),

          attrs.length > 0 && prog.statPoints > 0 ? h('div', { style: { marginTop: '10px' } },
            h('div', { className: 'dt-label', style: { marginBottom: '6px' } }, `你有 ${prog.statPoints} 点自由属性点可强化基础属性：`),
            h('div', { className: 'dt-chip-row', style: { margin: 0 } },
              ...attrs.map((at) => h('button', {
                key: at.key,
                type: 'button',
                className: 'dt-chip dt-on',
                disabled: busy,
                onClick: () => callSkills({ subAction: 'stat-boost', attrKey: at.label }),
              }, `${at.label} (${at.value}) +1`)),
            ),
          ) : null,
        ),

        ...grouped.map((grp) => h('section', { key: grp.id, className: 'dt-card' },
          h('h3', { className: 'dt-h3' }, grp.label),
          h('div', { className: 'dt-cols' },
            ...grp.items.map((def) => {
              const entry = tree[def.id] || { level: 0, maxLevel: 5, bonus: 0, milestones: def.milestones || {} };
              const lv = Number(entry.level) || 0;
              const ms = entry.milestones || def.milestones || {};
              return h('div', { key: def.id, className: 'dt-stat-editor', style: { marginTop: 0 } },
                h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' } },
                  h('div', null,
                    h('strong', { style: { fontSize: '1.06em' } }, def.name),
                    h('span', { className: 'dt-label', style: { marginLeft: '8px' } }, `Lv.${lv}/5（检定 +${lv}）`),
                  ),
                  h('div', { className: 'dt-pip-row' },
                    ...[1, 2, 3, 4, 5].map((n) => h('span', { key: n, className: `dt-pip${lv >= n ? ' dt-on' : ''}` })),
                  ),
                ),
                (def.description || entry.description)
                  ? h('div', { className: 'dt-label', style: { lineHeight: 1.55 } }, def.description || entry.description)
                  : null,
                ms[3] ? h('div', { className: 'dt-label', style: { fontSize: '12.5px', color: lv >= 3 ? 'var(--dsw-alias-state-success-primary)' : undefined } },
                  `${lv >= 3 ? '✓ ' : '🔒 '}Lv.3：${ms[3]}`) : null,
                ms[5] ? h('div', { className: 'dt-label', style: { fontSize: '12.5px', color: lv >= 5 ? 'var(--dsw-alias-brand-primary)' : undefined } },
                  `${lv >= 5 ? '✓ ' : '🔒 '}Lv.5：${ms[5]}`) : null,
                h('div', { className: 'dt-toptools', style: { marginTop: '6px', justifyContent: 'flex-end' } },
                  lv > 0 ? h('button', {
                    type: 'button',
                    className: 'dt-btn',
                    disabled: busy,
                    onClick: () => callSkills({ subAction: 'allocate', skillId: def.id, delta: -1 }),
                  }, '− 洗点') : null,
                  h('button', {
                    type: 'button',
                    className: 'dt-btn dt-primary',
                    disabled: busy || lv >= 5 || prog.skillPoints <= 0,
                    onClick: () => callSkills({ subAction: 'allocate', skillId: def.id, delta: 1 }),
                  }, lv >= 5 ? '已满级' : `+ 升级 (耗1点)`),
                ),
              );
            }),
          ),
        )),
      );
    }

    /* ---------------------------------------------------------------------- */
    /* 全景导演配置与 6 大结局图鉴面板 (DirectorPanel)                          */
    /* ---------------------------------------------------------------------- */

    function DirectorPanel(props) {
      const { state, onStateUpdate, onShowToast, onCopyPrompt } = props;
      const serverCfg = (state && state.directorConfig) || {};
      const bp = (state && state.blueprint) || { runCount: 1, routeBranches: [], endings: [], unlockedEndings: [] };
      const meta = (state && state.systemMeta) || {};

      const [cfg, setCfg] = useState(serverCfg);
      const [busy, setBusy] = useState(false);

      useEffect(() => {
        if (state && state.directorConfig) setCfg(state.directorConfig);
      }, [state && state.revision]);

      function patchSection(section, key, val) {
        setCfg((prev) => ({
          ...prev,
          [section]: {
            ...(prev[section] || {}),
            [key]: val,
          },
        }));
      }

      async function postDirector(payload) {
        setBusy(true);
        try {
          const res = await fetch(DIRECTOR_ENDPOINT, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'content-type': 'application/json', 'x-dsh-trpg-action': 'update-director' },
            body: JSON.stringify(payload),
          });
          let data = null;
          try { data = await res.json(); } catch (_e) { data = null; }
          if (!res.ok) throw new Error((data && (data.message || data.error)) || `HTTP ${res.status}`);
          if (data && data.state) {
            onStateUpdate(data.state);
            setCfg(data.state.directorConfig || cfg);
          }
          if (data && data.reforgePrompt && data.wakeSkipped) {
            onCopyPrompt(data.reforgePrompt);
          } else if (data && data.summary) {
            onShowToast(data.summary);
          }
        } catch (err) {
          onShowToast(err && err.message ? err.message : '保存导演配置失败');
        } finally {
          setBusy(false);
        }
      }

      const ev = cfg.events || { enabled: true, frequencyTurns: 3, triggerChance: 65, pityMaxMisses: 2, weights: {} };
      const rnd = cfg.randomness || { chaosLevel: 45, difficultyTier: 'balanced', lootMultiplier: 1.0, npcAutonomy: 55, fateProtection: true, mysteryDensity: 50 };
      const wp = cfg.worldAndPacing || { revealStyle: 'gradual-iceberg', pacingSpeed: 3, stageClearRewards: true, worldLore: {} };
      const lore = wp.worldLore || {};
      const rc = cfg.rollConfig || { triggerMode: 'manual', frequencyTurns: 2, diceSystem: 'd20', baseDc: 12, fateRerolls: { current: 2, max: 3 } };
      const boss = cfg.boss || { enabled: true, name: '未知幕后主宰', phases: 2, currentPhase: 1, powerScale: 1.0, doomClock: { label: '终局降临', value: 0, max: 8 }, allowWeaknessBreak: true, discoveredWeaknesses: [] };
      const rp = cfg.romanceAndParty || { romanceMode: 'free-organic', romanceWeight: 45, jealousyTension: 35, partyAutonomy: 75, campEventFreq: 3 };
      const fog = cfg.fogOfWar || { maskHiddenSecrets: true, maskExactAffinity: true, trustGatedSheet: true };
      const dur = cfg.duration || { mode: 'feature-4h', targetNodes: 3, currentNode: 1, chapterIndex: 1 };
      const sr = cfg.shopRules || {
        perCharacterShops: true,
        cooldownTurns: 4,
        autoRefreshEveryDays: 3,
        refreshOnCardGain: true,
        refreshByItemOrCondition: true,
        allowGoldRefreshAfterCooldown: true,
      };

      const eventWeightLabels = [
        ['opportunity', '奇遇机缘'],
        ['ambush', '突发伏击'],
        ['twist', '剧情反转'],
        ['environment', '环境剧变'],
        ['merchant', '神秘游商'],
        ['dilemma', '两难抉择'],
        ['comic', '羁绊小剧场'],
        ['omen', 'Boss征兆'],
      ];

      return h('div', { className: 'dt-stack' },
        /* 顶部预设栏与保存按钮 */
        h('section', { className: 'dt-card' },
          h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' } },
            h('div', null,
              h('div', { className: 'dt-kicker2' }, '全景导演调控台（实时编译注入 AI GM System Prompt）'),
              h('h2', { className: 'dt-h2', style: { margin: '2px 0 0' } }, '🎛 跑团法则、随机引擎、群像感情与终局设置'),
            ),
            h('button', {
              type: 'button',
              className: 'dt-btn dt-primary',
              disabled: busy,
              onClick: () => postDirector({ subAction: 'save', directorConfig: cfg }),
            }, busy ? '保存中……' : '💾 保存全部导演配置'),
          ),
          h('div', { className: 'dt-chip-row', style: { marginBottom: 0 } },
            ...(Array.isArray(meta.directorPresets) ? meta.directorPresets : [
              { id: 'balanced', label: '均衡标准跑团' },
              { id: 'infinite-rush', label: '无限流爽快闯关' },
              { id: 'chaos-shuraba', label: '高随机修罗场乐子团' },
              { id: 'cozy-slowburn', label: '沉浸细节慢炖剧情团' },
              { id: 'hardcore-fog', label: '硬核迷雾绝境团' },
            ]).map((pr) => h('button', {
              key: pr.id,
              type: 'button',
              className: 'dt-chip',
              disabled: busy,
              title: pr.description || '',
              onClick: () => postDirector({ subAction: 'apply-preset', presetId: pr.id }),
            }, `⚡ 一键套用：${pr.label}`)),
          ),
        ),

        /* 区块 1 & 2：突发事件引擎 + 难度与随机烈度 */
        h('div', { className: 'dt-cols' },
          h('section', { className: 'dt-card' },
            h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' } },
              h('h3', { className: 'dt-h3', style: { margin: 0 } }, '1 · ⚡ 突发事件引擎'),
              h('button', {
                type: 'button',
                className: 'dt-btn dt-primary',
                disabled: busy,
                onClick: () => postDirector({ subAction: 'trigger-event' }),
              }, '立即抽取一次突发事件'),
            ),
            h('label', { className: 'dt-check-row' },
              h('input', {
                type: 'checkbox',
                checked: ev.enabled !== false,
                onChange: (e) => patchSection('events', 'enabled', e.target.checked),
              }),
              h('span', null, `启用周期突发事件（当前每 ${ev.frequencyTurns} 拍检定，触发率 ${ev.triggerChance}%，保底 ${ev.pityMaxMisses} 次）`),
            ),
            h('div', { className: 'dt-slider-row' },
              h('span', { className: 'dt-label', style: { minWidth: '115px' } }, `每 ${ev.frequencyTurns} 拍触发`),
              h('input', { type: 'range', min: 1, max: 15, value: ev.frequencyTurns || 3, onChange: (e) => patchSection('events', 'frequencyTurns', Number(e.target.value)) }),
            ),
            h('div', { className: 'dt-slider-row' },
              h('span', { className: 'dt-label', style: { minWidth: '115px' } }, `触发率 ${ev.triggerChance}%`),
              h('input', { type: 'range', min: 0, max: 100, step: 5, value: ev.triggerChance ?? 65, onChange: (e) => patchSection('events', 'triggerChance', Number(e.target.value)) }),
            ),
            h('div', { className: 'dt-kicker2', style: { marginTop: '10px' } }, '8 大事件类型权重比例'),
            ...eventWeightLabels.map(([wKey, wLabel]) => {
              const val = (ev.weights && ev.weights[wKey] !== undefined) ? ev.weights[wKey] : 15;
              return h('div', { key: wKey, className: 'dt-slider-row' },
                h('span', { className: 'dt-label', style: { minWidth: '95px' } }, `${wLabel} (${val})`),
                h('input', {
                  type: 'range',
                  min: 0,
                  max: 100,
                  step: 5,
                  value: val,
                  onChange: (e) => patchSection('events', 'weights', { ...(ev.weights || {}), [wKey]: Number(e.target.value) }),
                }),
              );
            }),
          ),

          h('section', { className: 'dt-card' },
            h('h3', { className: 'dt-h3' }, '2 · 🎲 随机烈度与 Roll 点机制'),
            h('label', { className: 'dt-field', style: { marginTop: 0 } },
              h('span', { className: 'dt-label' }, '检定触发模式（解决后台暗箱掷骰痛点）'),
              h('select', {
                className: 'dt-select',
                value: rc.triggerMode || 'manual',
                onChange: (e) => patchSection('rollConfig', 'triggerMode', e.target.value),
              },
                h('option', { value: 'manual' }, '手动亲手掷骰（默认 · 总览弹出可视化骰台）'),
                h('option', { value: 'semi-auto' }, '半自动（小检定自动，关键生死局玩家亲手掷）'),
                h('option', { value: 'auto' }, '全自动（由 GM 后台直接结算点数）'),
              ),
            ),
            h('div', { className: 'dt-field-row' },
              h('label', { className: 'dt-field' },
                h('span', { className: 'dt-label' }, '核心骰制'),
                h('select', {
                  className: 'dt-select',
                  value: rc.diceSystem || 'd20',
                  onChange: (e) => patchSection('rollConfig', 'diceSystem', e.target.value),
                },
                  h('option', { value: 'd20' }, 'D20 奇幻冒险检定 (1d20+修正 vs DC)'),
                  h('option', { value: '2d6' }, '2D6 叙事驱动检定 (7~9勉强成功/10+全成)'),
                  h('option', { value: 'd100' }, 'D100 百分制调查检定 (越低越好)'),
                  h('option', { value: 'pool-d6' }, 'D6 骰池成功数检定 (≥5计成功)'),
                ),
              ),
              h('label', { className: 'dt-field' },
                h('span', { className: 'dt-label' }, '难度致死率档位'),
                h('select', {
                  className: 'dt-select',
                  value: rnd.difficultyTier || 'balanced',
                  onChange: (e) => patchSection('randomness', 'difficultyTier', e.target.value),
                },
                  h('option', { value: 'relaxed' }, '爽文休闲 (DC -2 · 高容错)'),
                  h('option', { value: 'balanced' }, '标准均衡 (默认)'),
                  h('option', { value: 'hardcore' }, '硬核写实 (DC +2)'),
                  h('option', { value: 'brutal' }, '绝境九死一生 (DC +4)'),
                ),
              ),
            ),
            h('div', { className: 'dt-slider-row' },
              h('span', { className: 'dt-label', style: { minWidth: '130px' } }, `基准 DC (${rc.baseDc || 12})`),
              h('input', { type: 'range', min: 6, max: 24, value: rc.baseDc || 12, onChange: (e) => patchSection('rollConfig', 'baseDc', Number(e.target.value)) }),
            ),
            h('div', { className: 'dt-slider-row' },
              h('span', { className: 'dt-label', style: { minWidth: '130px' } }, `混乱波动度 (${rnd.chaosLevel})`),
              h('input', { type: 'range', min: 0, max: 100, value: rnd.chaosLevel ?? 45, onChange: (e) => patchSection('randomness', 'chaosLevel', Number(e.target.value)) }),
            ),
            h('div', { className: 'dt-slider-row' },
              h('span', { className: 'dt-label', style: { minWidth: '130px' } }, `战利品倍率 (${rnd.lootMultiplier}x)`),
              h('input', { type: 'range', min: 0.5, max: 3.0, step: 0.1, value: rnd.lootMultiplier ?? 1.0, onChange: (e) => patchSection('randomness', 'lootMultiplier', Number(e.target.value)) }),
            ),
            h('label', { className: 'dt-check-row' },
              h('input', {
                type: 'checkbox',
                checked: rnd.fateProtection !== false,
                onChange: (e) => patchSection('randomness', 'fateProtection', e.target.checked),
              }),
              h('span', null, '开启致命一击绝境锁血豁免保护'),
            ),
          ),
        ),

        /* 区块 3 & 4：世界观铺开/无限流跳关 + 群像感情线/阵营生态/生死复活法则/底牌档案 */
        h('div', { className: 'dt-cols' },
          h('section', { className: 'dt-card' },
            h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' } },
              h('h3', { className: 'dt-h3', style: { margin: 0 } }, '3 · 🌍 世界观铺开与剧情推进速率'),
              h('button', {
                type: 'button',
                className: 'dt-btn',
                disabled: busy,
                onClick: () => postDirector({ subAction: 'reforge-world' }),
              }, '✨ AI 按当前世界重铸商城·技能树'),
            ),
            h('label', { className: 'dt-field' },
              h('span', { className: 'dt-label' }, '世界观展开结构'),
              h('select', {
                className: 'dt-select',
                value: wp.revealStyle || 'gradual-iceberg',
                onChange: (e) => patchSection('worldAndPacing', 'revealStyle', e.target.value),
              },
                h('option', { value: 'gradual-iceberg' }, '冰山渐进探索（默认 · 由近及远层层揭秘）'),
                h('option', { value: 'infinite-flow' }, '无限流副本闯关（主神空间 + 大跨度跳关 + 通关评级商城强化）'),
                h('option', { value: 'open-sandbox' }, '自由开放沙盒（多区域非线性探索与多派系互动）'),
                h('option', { value: 'detail-microscope' }, '沉浸细节慢炖（重烟火日常、微表情与情感呼吸感）'),
                h('option', { value: 'mystery-box' }, '箱庭悬疑解谜（高密度线索闭环与不在场证明推理）'),
              ),
            ),
            h('div', { className: 'dt-slider-row' },
              h('span', { className: 'dt-label', style: { minWidth: '140px' } }, `推进档位 (${wp.pacingSpeed || 3}/5 档)`),
              h('input', { type: 'range', min: 1, max: 5, value: wp.pacingSpeed || 3, onChange: (e) => patchSection('worldAndPacing', 'pacingSpeed', Number(e.target.value)) }),
            ),
            h('label', { className: 'dt-check-row' },
              h('input', {
                type: 'checkbox',
                checked: wp.stageClearRewards !== false,
                onChange: (e) => patchSection('worldAndPacing', 'stageClearRewards', e.target.checked),
              }),
              h('span', null, '阶段/副本过关自动结算货币与技能点奖励'),
            ),
            h('label', { className: 'dt-field' },
              h('span', { className: 'dt-label' }, '核心世界法则 / 导演备忘'),
              h('textarea', {
                className: 'dt-input dt-textarea',
                rows: 3,
                value: lore.coreRules || '',
                placeholder: '补充本世界的核心超凡体系、禁忌规则或导演偏好……',
                onChange: (e) => patchSection('worldAndPacing', 'worldLore', { ...lore, coreRules: e.target.value }),
              }),
            ),
          ),

          h('section', { className: 'dt-card' },
            h('h3', { className: 'dt-h3' }, '4 · 💕 感情线 · 阵营生态 · 生死法则 · 底牌档案'),
            h('label', { className: 'dt-field', style: { marginTop: 0 } },
              h('span', { className: 'dt-label' }, '世界观生死与复活法则'),
              h('select', {
                className: 'dt-select',
                value: cfg.resurrectionLaw || 'mystic-revival',
                onChange: (e) => setCfg((p) => ({ ...p, resurrectionLaw: e.target.value })),
              },
                h('option', { value: 'mystic-revival' }, '超凡灵异复苏（阵亡可通过奇遇秘仪/圣物逆命复活）'),
                h('option', { value: 'realistic-no-resurrection' }, '现实硬核无复活（真死永久不可复活，仅暂离可召回）'),
                h('option', { value: 'hub-exchange-revive' }, '主神/意识备份兑换（可在中枢商城消耗货币重构复活）'),
                h('option', { value: 'story-armor' }, '轻松日常免死保护（永不真死，重创转为晕厥或暂离）'),
              ),
            ),
            h('label', { className: 'dt-field' },
              h('span', { className: 'dt-label' }, '队伍阵营生态模式'),
              h('select', {
                className: 'dt-select',
                value: cfg.partyEcology || 'pure-coop',
                onChange: (e) => setCfg((p) => ({ ...p, partyEcology: e.target.value })),
              },
                h('option', { value: 'pure-coop' }, '纯粹合作探求（全员可靠队友零背叛）'),
                h('option', { value: 'fog-recruitment' }, '迷雾甄别与拉拢（立场未明，需试探能否整合）'),
                h('option', { value: 'faction-pvp' }, '多阵营潜伏与对抗（含卧底暗算与阵营冲突）'),
              ),
            ),
            h('label', { className: 'dt-field' },
              h('span', { className: 'dt-label' }, '感情线与修罗场模式'),
              h('select', {
                className: 'dt-select',
                value: rp.romanceMode || 'free-organic',
                onChange: (e) => patchSection('romanceAndParty', 'romanceMode', e.target.value),
              },
                h('option', { value: 'free-organic' }, '自由自然生长（随共患难与倾听自然升温）'),
                h('option', { value: 'shuraba-comedy' }, '高张力修罗场（强化同伴间吃醋较劲与眼神交锋）'),
                h('option', { value: 'platonic-only' }, '纯友谊热血同伴（仅发展生死挚友默契）'),
              ),
            ),
            h('div', { className: 'dt-slider-row' },
              h('span', { className: 'dt-label', style: { minWidth: '140px' } }, `感情戏比重 (${rp.romanceWeight})`),
              h('input', { type: 'range', min: 0, max: 100, value: rp.romanceWeight ?? 45, onChange: (e) => patchSection('romanceAndParty', 'romanceWeight', Number(e.target.value)) }),
            ),
            h('div', { className: 'dt-slider-row' },
              h('span', { className: 'dt-label', style: { minWidth: '140px' } }, `队友自主度 (${rp.partyAutonomy})`),
              h('input', { type: 'range', min: 20, max: 100, value: rp.partyAutonomy ?? 75, onChange: (e) => patchSection('romanceAndParty', 'partyAutonomy', Number(e.target.value)) }),
            ),
            h('label', { className: 'dt-check-row' },
              h('input', {
                type: 'checkbox',
                checked: fog.maskHiddenSecrets !== false,
                onChange: (e) => patchSection('fogOfWar', 'maskHiddenSecrets', e.target.checked),
              }),
              h('span', null, '🔒 开启底牌档案保密（揭晓前隐藏同伴真实底牌与隐藏阵营）'),
            ),
            h('label', { className: 'dt-check-row' },
              h('input', {
                type: 'checkbox',
                checked: fog.maskExactAffinity !== false,
                onChange: (e) => patchSection('fogOfWar', 'maskExactAffinity', e.target.checked),
              }),
              h('span', null, '隐藏精确好感度数字（改用神态微表情观察标签）'),
            ),
            h('label', { className: 'dt-check-row' },
              h('input', {
                type: 'checkbox',
                checked: fog.trustGatedSheet !== false,
                onChange: (e) => patchSection('fogOfWar', 'trustGatedSheet', e.target.checked),
              }),
              h('span', null, '🔒 开启信赖度分层面板锁（Trust 25/45/65 逐步解锁属性/道具/绝技，可配合技能验真破雾）'),
            ),
          ),
        ),

        /* 区块 4B：⏱ 游玩时长赛制热切换 & 🏪 商店刷新规则调控 */
        h('div', { className: 'dt-cols' },
          h('section', { className: 'dt-card' },
            h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px' } },
              h('h3', { className: 'dt-h3', style: { margin: 0 } }, '⏱ 游玩时长与赛制模式（盘中热切换）'),
              h('div', { className: 'dt-toptools', style: { width: 'auto' } },
                h('button', {
                  type: 'button',
                  className: 'dt-btn dt-btn-xs dt-primary',
                  disabled: busy,
                  onClick: () => postDirector({ subAction: 'advance-stage' }),
                }, dur.mode === 'endless-chapters' ? `⏭ 开启第 ${(dur.chapterIndex || 1) + 1} 章` : '⏭ 推进节点/结算'),
                typeof props.onOpenScoreboard === 'function' ? h('button', {
                  type: 'button',
                  className: 'dt-btn dt-btn-xs',
                  disabled: busy,
                  onClick: props.onOpenScoreboard,
                }, '🏆 战绩积分榜') : null,
              ),
            ),
            h('label', { className: 'dt-field' },
              h('span', { className: 'dt-label' }, '当前游玩时长模式'),
              h('select', {
                className: 'dt-select',
                value: dur.mode || 'feature-4h',
                onChange: (e) => {
                  const nextMode = e.target.value;
                  patchSection('duration', 'mode', nextMode);
                  postDirector({ subAction: 'set-duration', mode: nextMode, targetNodes: dur.targetNodes || 3 });
                },
              },
                h('option', { value: 'short-sprint' }, '⚡ 2～3h 速通竞技短局（跑完核心节点即打分排名第1/2/3名）'),
                h('option', { value: 'feature-4h' }, '🎬 3～5h 黄金单话剧场（五幕自然收敛至六大结局）'),
                h('option', { value: 'multi-day' }, '🏛 多日长线战役（跨多日宏大篇章与阵营感情深挖）'),
                h('option', { value: 'endless-chapters' }, '♾ 无限章节模式（无终局封顶 · 第1章→第2章→第N章无限爽玩）'),
              ),
            ),
            dur.mode === 'short-sprint' ? h('div', { className: 'dt-slider-row' },
              h('span', { className: 'dt-label', style: { minWidth: '140px' } }, `速通目标节点数 (${dur.targetNodes || 3})`),
              h('input', {
                type: 'range',
                min: 2,
                max: 8,
                value: dur.targetNodes || 3,
                onChange: (e) => patchSection('duration', 'targetNodes', Number(e.target.value)),
              }),
            ) : null,
            h('div', { className: 'dt-meta', style: { marginTop: '6px' } },
              h(Badge, { tone: 'accent' }, dur.mode === 'endless-chapters' ? `当前第 ${dur.chapterIndex || 1} 章` : `当前第 ${dur.currentNode || 1}/${dur.targetNodes || 3} 节点`),
            ),
          ),

          h('section', { className: 'dt-card' },
            h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px' } },
              h('h3', { className: 'dt-h3', style: { margin: 0 } }, '🏪 分角色商店与刷新法则'),
              h('button', {
                type: 'button',
                className: 'dt-btn dt-btn-xs dt-primary',
                disabled: busy,
                onClick: () => postDirector({ subAction: 'set-shop-rules', shopRules: sr }),
              }, '应用商店规则'),
            ),
            h('div', { className: 'dt-slider-row' },
              h('span', { className: 'dt-label', style: { minWidth: '135px' } }, `常规刷新冷却 (${sr.cooldownTurns ?? 4} 回合)`),
              h('input', { type: 'range', min: 0, max: 20, value: sr.cooldownTurns ?? 4, onChange: (e) => patchSection('shopRules', 'cooldownTurns', Number(e.target.value)) }),
            ),
            h('div', { className: 'dt-slider-row' },
              h('span', { className: 'dt-label', style: { minWidth: '135px' } }, `自动补货周期 (每 ${sr.autoRefreshEveryDays ?? 3} 天)`),
              h('input', { type: 'range', min: 0, max: 15, value: sr.autoRefreshEveryDays ?? 3, onChange: (e) => patchSection('shopRules', 'autoRefreshEveryDays', Number(e.target.value)) }),
            ),
            h('label', { className: 'dt-check-row' },
              h('input', { type: 'checkbox', checked: sr.refreshOnCardGain !== false, onChange: (e) => patchSection('shopRules', 'refreshOnCardGain', e.target.checked) }),
              h('span', null, '🃏 得卡共鸣：抽到/获得新卡牌自动解锁 1 次免费货架刷新'),
            ),
            h('label', { className: 'dt-check-row' },
              h('input', { type: 'checkbox', checked: sr.refreshByItemOrCondition !== false, onChange: (e) => patchSection('shopRules', 'refreshByItemOrCondition', e.target.checked) }),
              h('span', null, '🎫 允许使用「行商刷新令」道具或达成剧情里程碑刷新'),
            ),
            h('label', { className: 'dt-check-row' },
              h('input', { type: 'checkbox', checked: sr.allowGoldRefreshAfterCooldown !== false, onChange: (e) => patchSection('shopRules', 'allowGoldRefreshAfterCooldown', e.target.checked) }),
              h('span', null, '冷却结束后允许消耗货币常规补货（关闭则为纯天数/得卡/道具硬核刷新）'),
            ),
          ),
        ),

        /* 区块 4C：🧩 12 大桌游 / 玩法模块盘中热插拔（关闭不占界面，随时可开可关） */
        h('section', { className: 'dt-card' },
          h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' } },
            h('div', null,
              h('div', { className: 'dt-kicker2' }, '12 大桌游 / 玩法规则模块 · 随时热开关（默认不强制检定/放逐）'),
              h('h3', { className: 'dt-h3', style: { margin: '2px 0 0' } }, '🧩 模块化规则矩阵（开启即激活对应互动面板与导演指令）'),
            ),
          ),
          h('div', { className: 'dt-chip-row', style: { marginTop: '8px', marginBottom: 0 } },
            ...[
              ['werewolfExile', '🐺 狼人杀·昼夜放逐'],
              ['bloodOnClocktower', '🕰 血染钟楼·醉酒遗票'],
              ['avalonSecretRoles', '🛡 阿瓦隆·秘密出征'],
              ['jubenshaClueSearch', '🔎 剧本杀·搜证AP'],
              ['sanguoshaCombat', '⚔ 三国杀·手牌锦囊'],
              ['cocSanity', '👁 CoC·SAN理智'],
              ['dndTactical', '🐉 D&D·先攻法术位'],
              ['deckbuilderRoguelike', '🃏 杀戮尖塔·构筑遗物'],
              ['monopolyTrading', '🏦 大富翁·产业拍卖'],
              ['texasHoldemGambit', '♠ 德州扑克·心理梭哈'],
              ['unoChainReaction', '🌈 UNO·炸弹猫互坑'],
              ['catanResourceWar', '🏰 卡坦岛·版图外交'],
            ].map(([mid, mlabel]) => {
              const mods = (cfg && cfg.boardGameModules) || {};
              const isOn = Boolean(mods[mid] && mods[mid].enabled === true);
              return h('button', {
                key: mid,
                type: 'button',
                className: `dt-chip${isOn ? ' dt-on' : ''}`,
                disabled: busy,
                onClick: () => postDirector({ subAction: 'toggle-module', moduleId: mid, enabled: !isOn }),
              }, `${isOn ? '✓ ' : '+ '}${mlabel}`);
            }),
          ),
        ),

        /* 区块 5：终局大 Boss 设置 */
        h('section', { className: 'dt-card' },
          h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' } },
            h('h3', { className: 'dt-h3', style: { margin: 0 } }, `5 · 👁 终局大 Boss 与危机倒计时（第 ${boss.currentPhase || 1}/${boss.phases || 2} 阶段）`),
            h('div', { className: 'dt-toptools', style: { width: 'auto' } },
              h('button', { type: 'button', className: 'dt-btn', disabled: busy, onClick: () => postDirector({ subAction: 'advance-boss', delta: -1 }) }, '倒计时 -1'),
              h('button', { type: 'button', className: 'dt-btn', disabled: busy, onClick: () => postDirector({ subAction: 'advance-boss', delta: 1 }) }, '倒计时 +1'),
            ),
          ),
          h('div', { className: 'dt-field-row' },
            h('label', { className: 'dt-field' },
              h('span', { className: 'dt-label' }, '大 Boss / 终极危机名称'),
              h('input', {
                type: 'text',
                className: 'dt-input',
                value: boss.name || '',
                onChange: (e) => patchSection('boss', 'name', e.target.value),
              }),
            ),
            h('label', { className: 'dt-field' },
              h('span', { className: 'dt-label' }, '头衔 / 压迫描述'),
              h('input', {
                type: 'text',
                className: 'dt-input',
                value: boss.title || '',
                onChange: (e) => patchSection('boss', 'title', e.target.value),
              }),
            ),
          ),
          boss.doomClock ? h('div', { className: 'dt-meters' },
            h(Meter, { label: boss.doomClock.label || '终局降临倒计时', value: boss.doomClock.value, max: boss.doomClock.max }),
          ) : null,
          Array.isArray(boss.discoveredWeaknesses) && boss.discoveredWeaknesses.length > 0 ? h('div', { className: 'dt-tags' },
            ...boss.discoveredWeaknesses.map((w, i) => h(Badge, { key: `bw-${i}`, tone: 'good' }, `已识破弱点：${w}`)),
          ) : null,
        ),

        /* 区块 6：📜 剧本 6 大多结局图鉴与二周目传承 */
        h('section', { className: 'dt-card' },
          h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' } },
            h('div', null,
              h('div', { className: 'dt-kicker2' }, `多结局收敛剧本骨架 · 当前第 ${bp.runCount || 1} 周目`),
              h('h3', { className: 'dt-h3', style: { margin: '2px 0 0' } },
                `📜 剧本终局图鉴（已点亮 ${(bp.unlockedEndings || []).length}/${(bp.endings || []).length || 6} 个结局）`),
            ),
            h('button', {
              type: 'button',
              className: 'dt-btn dt-primary',
              disabled: busy,
              onClick: () => postDirector({ subAction: 'reset-ng-plus' }),
            }, '🔄 保留结局图鉴 · 开启新周目探索其他路线'),
          ),
          bp.centralConflict ? h('p', { className: 'dt-label', style: { lineHeight: 1.65 } }, `核心矛盾：${bp.centralConflict}`) : null,

          Array.isArray(bp.routeBranches) && bp.routeBranches.length > 0 ? h('div', { className: 'dt-cols', style: { marginTop: '10px' } },
            ...bp.routeBranches.map((rb) => h('div', { key: rb.id, className: 'dt-stat-editor', style: { marginTop: 0 } },
              h(Meter, { label: `路线：${rb.label}`, value: rb.progress || 0, max: 100, hp: true }),
              rb.desc ? h('div', { className: 'dt-label', style: { fontSize: '12.5px' } }, rb.desc) : null,
            )),
          ) : null,

          h('div', { className: 'dt-preset-grid', style: { marginTop: '12px' } },
            ...(bp.endings || []).map((end) => h('div', {
              key: end.key,
              className: `dt-preset${end.unlocked ? ' dt-on' : ''}`,
            },
              h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' } },
                h(Badge, { tone: end.unlocked ? 'good' : 'accent' }, `${end.unlocked ? '🏆 已集齐 · ' : ''}${end.label}`),
                h('span', { className: 'dt-label' }, `当前收敛度 ${end.convergence ?? 0}%`),
              ),
              h('div', { className: 'dt-preset-title' }, end.title || end.label),
              h('div', { className: 'dt-preset-desc' }, end.hint || '待探索解锁'),
              end.unlocked && end.epilogue
                ? h('div', { className: 'dt-label', style: { marginTop: '4px', color: 'var(--dsw-alias-state-success-primary)' } }, `终章尾声：${end.epilogue}`)
                : null,
            )),
          ),
        ),
      );
    }

    /* ---------------------------------------------------------------------- */
    /* 联机面板 (MultiplayerPanel)                                              */
    /* ---------------------------------------------------------------------- */

    function MultiplayerPanel(props) {
      const { state, mpStatus, onRefreshAll, onShowToast } = props;
      const [serverInput, setServerInput] = useState((mpStatus && mpStatus.serverUrl) || '');
      const [nickInput, setNickInput] = useState((mpStatus && mpStatus.nickname) || '');
      const [roomCodeInput, setRoomCodeInput] = useState('');
      const [joinPinInput, setJoinPinInput] = useState('');
      const [createPinInput, setCreatePinInput] = useState('');
      const [createTurnMode, setCreateTurnMode] = useState('all-ready');
      const [showIframe, setShowIframe] = useState(false);
      const [mpBusy, setMpBusy] = useState(false);
      const [mpErr, setMpErr] = useState('');
      const [showCreateChar, setShowCreateChar] = useState(false);
      const [charDraft, setCharDraft] = useState({ name: '', role: '', path: '', school: '', quote: '', note: '' });
      const [vaultSlots, setVaultSlots] = useState([]);
      const [vaultBusy, setVaultBusy] = useState(false);
      const [vaultLabel, setVaultLabel] = useState('');
      const [vaultBranchName, setVaultBranchName] = useState('');

      async function loadVaultSlots() {
        setVaultBusy(true);
        try {
          const res = await fetch(VAULT_ENDPOINT, { cache: 'no-store', credentials: 'same-origin' });
          let data = null;
          try { data = await res.json(); } catch (_e) { data = null; }
          if (res.ok && data && Array.isArray(data.slots)) setVaultSlots(data.slots);
        } catch (_e) { /* ignore */ } finally {
          setVaultBusy(false);
        }
      }

      async function uploadToVault(mode) {
        setVaultBusy(true);
        setMpErr('');
        try {
          const res = await fetch(VAULT_UPLOAD_ENDPOINT, {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
              'content-type': 'application/json',
              'x-dsh-trpg-action': 'vault-upload',
            },
            body: JSON.stringify({
              mode,
              label: vaultLabel.trim() || undefined,
              branchName: mode === 'branch' ? (vaultBranchName.trim() || vaultLabel.trim() || '新平行时空分支') : undefined,
              parentSlotId: state && state.syncMeta && state.syncMeta.branchedFromSlotId ? state.syncMeta.branchedFromSlotId : undefined,
            }),
          });
          let data = null;
          try { data = await res.json(); } catch (_e) { data = null; }
          if (!res.ok) throw new Error((data && (data.message || data.error)) || `HTTP ${res.status}`);
          setVaultLabel('');
          setVaultBranchName('');
          onShowToast((data && data.summary) || '已上传至云端存档库！');
          await loadVaultSlots();
        } catch (err) {
          setMpErr(err && err.message ? err.message : '上传云端存档库失败');
        } finally {
          setVaultBusy(false);
        }
      }

      async function downloadFromVault(slotId) {
        if (!slotId) return;
        setVaultBusy(true);
        setMpErr('');
        try {
          const res = await fetch(VAULT_DOWNLOAD_ENDPOINT, {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
              'content-type': 'application/json',
              'x-dsh-trpg-action': 'vault-download',
            },
            body: JSON.stringify({ slotId, activate: true }),
          });
          let data = null;
          try { data = await res.json(); } catch (_e) { data = null; }
          if (!res.ok) throw new Error((data && (data.message || data.error)) || `HTTP ${res.status}`);
          onShowToast((data && data.summary) || '⬇️ 已下载该云端槽位至本机开玩！');
          onRefreshAll(false);
        } catch (err) {
          setMpErr(err && err.message ? err.message : '下载云端槽位失败');
        } finally {
          setVaultBusy(false);
        }
      }

      async function deleteFromVault(slotId) {
        if (!slotId) return;
        setVaultBusy(true);
        try {
          const res = await fetch(VAULT_DELETE_ENDPOINT, {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
              'content-type': 'application/json',
              'x-dsh-trpg-action': 'vault-delete',
            },
            body: JSON.stringify({ slotId }),
          });
          let data = null;
          try { data = await res.json(); } catch (_e) { data = null; }
          if (!res.ok) throw new Error((data && (data.message || data.error)) || `HTTP ${res.status}`);
          onShowToast('🗑 已删除该云端存档槽位。');
          await loadVaultSlots();
        } catch (err) {
          setMpErr(err && err.message ? err.message : '删除槽位失败');
        } finally {
          setVaultBusy(false);
        }
      }

      useEffect(() => {
        if (mpStatus && mpStatus.connected && mpStatus.serverUrl) {
          loadVaultSlots();
        }
      }, [Boolean(mpStatus && mpStatus.connected), mpStatus && mpStatus.serverUrl]);

      useEffect(() => {
        if (mpStatus && mpStatus.serverUrl && !serverInput) setServerInput(mpStatus.serverUrl);
        if (mpStatus && mpStatus.nickname && !nickInput) setNickInput(mpStatus.nickname);
      }, [mpStatus && mpStatus.serverUrl, mpStatus && mpStatus.nickname]);

      async function callMpPost(url, action, payload) {
        setMpBusy(true);
        setMpErr('');
        try {
          const response = await fetch(url, {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
              'content-type': 'application/json',
              'x-dsh-trpg-action': action,
            },
            body: JSON.stringify(payload || {}),
          });
          let data = null;
          try { data = await response.json(); } catch (_e) { data = null; }
          if (!response.ok) {
            throw new Error((data && (data.message || data.error)) || `HTTP ${response.status}`);
          }
          onRefreshAll(true);
          return data;
        } catch (err) {
          setMpErr(err && err.message ? err.message : String(err));
          return null;
        } finally {
          setMpBusy(false);
        }
      }

      const activeRoom = mpStatus && mpStatus.activeRoom ? mpStatus.activeRoom : null;
      const roomObj = activeRoom && activeRoom.room ? activeRoom.room : null;
      const connected = Boolean(mpStatus && mpStatus.connected && mpStatus.serverUrl);
      const roomsList = mpStatus && Array.isArray(mpStatus.rooms) ? mpStatus.rooms : [];

      const allActors = [];
      if (state && state.player) {
        allActors.push({ id: 'pc', name: state.player.name || '主角', role: state.player.role || '主角' });
      }
      if (state && Array.isArray(state.party)) {
        for (const m of state.party) {
          if (m && m.id) allActors.push({ id: m.id, name: m.name || m.id, role: m.publicRole || m.role || '同伴' });
        }
      }

      const members = roomObj && Array.isArray(roomObj.members) ? roomObj.members : [];
      const roundSubs = roomObj && roomObj.currentRound && Array.isArray(roomObj.currentRound.submissions)
        ? roomObj.currentRound.submissions
        : [];
      const hostMember = members.find((m) => roomObj && m.clientId === roomObj.hostClientId) || null;
      const canTakeOverHost = Boolean(activeRoom && !activeRoom.isHost && hostMember && hostMember.online === false);

      return h('div', { className: 'dt-stack' },
        h('section', { className: 'dt-card' },
          h('div', { className: 'dt-meta', style: { justifyContent: 'space-between', marginBottom: '8px' } },
            h('div', null,
              h('div', { className: 'dt-kicker2' }, '多人联机同步服'),
              h('h2', { className: 'dt-h2', style: { marginBottom: '0' } }, '连接与 Web 跑团控制台'),
            ),
            connected
              ? h(Badge, { tone: 'good' }, `🟢 云端挂载中 · ${mpStatus.serverUrl}`)
              : (mpStatus && mpStatus.offlineDetached
                ? h(Badge, { tone: 'warn' }, '🟠 离线本地运行中（重连自动备份续接）')
                : h(Badge, { tone: 'warn' }, '未连接联机服')),
          ),
          mpStatus && mpStatus.lastSyncBanner ? h('div', { className: `dt-banner${mpStatus.offlineDetached ? '' : ' dt-banner-good'}`, style: { margin: '6px 0' } },
            h('span', null, mpStatus.lastSyncBanner),
            mpStatus.offlineDetached ? h('button', {
              type: 'button',
              className: 'dt-btn dt-btn-xs dt-primary',
              disabled: mpBusy,
              onClick: async () => {
                const res = await callMpPost(MP_RESYNC_ENDPOINT, 'mp-resync', {});
                if (res && res.banner) onShowToast(res.banner);
              },
            }, '🔄 立即重连并同步') : null,
          ) : null,
          h('div', { className: 'dt-field-row' },
            h('label', { className: 'dt-field', style: { flex: '2 1 240px' } },
              h('span', { className: 'dt-label' }, '服务器地址（IP:Port 或 URL）'),
              h('input', {
                type: 'text',
                className: 'dt-input',
                value: serverInput,
                placeholder: '例如 203.0.113.10:19680',
                disabled: mpBusy,
                onChange: (e) => setServerInput(e.target.value),
              }),
            ),
            h('label', { className: 'dt-field', style: { flex: '1 1 160px' } },
              h('span', { className: 'dt-label' }, '我的联机昵称'),
              h('input', {
                type: 'text',
                className: 'dt-input',
                value: nickInput,
                placeholder: '例如 旅人阿林',
                disabled: mpBusy,
                onChange: (e) => setNickInput(e.target.value),
              }),
            ),
          ),
          h('div', { className: 'dt-toptools', style: { marginTop: '12px' } },
            h('button', {
              type: 'button',
              className: 'dt-btn dt-primary',
              disabled: mpBusy,
              onClick: async () => {
                const res = await callMpPost(MP_CONNECT_ENDPOINT, 'mp-connect', {
                  serverUrl: serverInput,
                  nickname: nickInput,
                });
                if (res && res.serverUrl) {
                  setServerInput(res.serverUrl);
                  onShowToast(`已连接联机服务器：${res.serverUrl}`);
                }
              },
            }, mpBusy ? '连接中……' : '测试并连接'),
            connected ? h('button', {
              type: 'button',
              className: 'dt-btn',
              onClick: () => {
                if (typeof window !== 'undefined' && typeof window.open === 'function') {
                  window.open(mpStatus.serverUrl, '_blank', 'noopener,noreferrer');
                }
              },
            }, '打开服务端 Web 管理台 ↗') : null,
            connected ? h('button', {
              type: 'button',
              className: 'dt-btn',
              onClick: () => setShowIframe((v) => !v),
            }, showIframe ? '收起内嵌管理台' : '内嵌预览 Web 管理台') : null,
            connected ? h('button', {
              type: 'button',
              className: 'dt-btn',
              disabled: mpBusy,
              onClick: () => onRefreshAll(true),
            }, '刷新房间列表') : null,
          ),
          mpStatus && mpStatus.serverHealth ? h('div', { className: 'dt-meta', style: { marginTop: '10px' } },
            h('span', null, `服务版本 v${mpStatus.serverHealth.version || '2.0.0'}`),
            h('span', null, `活跃房间 ${mpStatus.serverHealth.roomCount ?? 0}`),
            h('span', null, `在线连接 ${mpStatus.serverHealth.onlineCount ?? 0}`),
          ) : null,
          (mpErr || (mpStatus && mpStatus.lastError)) ? h('div', { className: 'dt-banner', role: 'alert' },
            h('span', null, mpErr || mpStatus.lastError),
          ) : null,
          connected && showIframe ? h('div', { className: 'dt-iframe-wrap' },
            h('iframe', {
              className: 'dt-iframe',
              title: '联机服 Web 管理台',
              src: `${mpStatus.serverUrl}/?embed=1`,
            }),
          ) : null,
        ),

        /* v2.3.0 单人模式 · 游戏级云端多槽位存档库与平行时空分支 */
        connected ? h('section', { className: 'dt-card' },
          h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' } },
            h('div', null,
              h('div', { className: 'dt-kicker2' }, '单人 SOLO 云端存档库 · 多槽位与平行时空（绝不覆盖主线）'),
              h('h3', { className: 'dt-h3', style: { margin: '2px 0 0' } }, `💾 云端存档库与平行时空分支（${vaultSlots.length} 个槽位）`),
            ),
            h('button', {
              type: 'button',
              className: 'dt-btn dt-btn-xs',
              disabled: vaultBusy,
              onClick: loadVaultSlots,
            }, vaultBusy ? '刷新中……' : '🔄 刷新云端槽位'),
          ),
          state && state.syncMeta && state.syncMeta.branchedFromSlotId ? h('div', { className: 'dt-banner dt-banner-accent', style: { margin: '8px 0 0' } },
            h('span', null, `🌿 当前本地进度衍生自云端槽位：${state.syncMeta.branchedFromSlotId}（点击「上传为新平行时空分支」可保留原主线并开辟独立分支！）`),
          ) : null,
          h('div', { className: 'dt-field-row', style: { marginTop: '8px' } },
            h('label', { className: 'dt-field', style: { marginTop: 0 } },
              h('span', { className: 'dt-label' }, '槽位备注名（可选）'),
              h('input', {
                type: 'text',
                className: 'dt-input',
                value: vaultLabel,
                placeholder: '例如：失物仓库分支前',
                disabled: vaultBusy,
                onChange: (e) => setVaultLabel(e.target.value),
              }),
            ),
            h('label', { className: 'dt-field', style: { marginTop: 0 } },
              h('span', { className: 'dt-label' }, '平行时空分支名（上传分支时可选）'),
              h('input', {
                type: 'text',
                className: 'dt-input',
                value: vaultBranchName,
                placeholder: '例如：暗线独行线 / 支线探索线',
                disabled: vaultBusy,
                onChange: (e) => setVaultBranchName(e.target.value),
              }),
            ),
          ),
          h('div', { className: 'dt-toptools', style: { marginTop: '8px' } },
            h('button', {
              type: 'button',
              className: 'dt-btn dt-primary',
              disabled: vaultBusy || !state || state.empty,
              onClick: () => uploadToVault('snapshot'),
            }, '📸 备份当前进度到云端槽位'),
            h('button', {
              type: 'button',
              className: 'dt-btn',
              disabled: vaultBusy || !state || state.empty,
              onClick: () => uploadToVault('branch'),
            }, '🌿 上传当前进度为新平行时空分支'),
          ),
          vaultSlots.length > 0 ? h('div', { className: 'dt-stack', style: { marginTop: '10px' } },
            ...vaultSlots.map((slot) => {
              const kindBadge = slot.slotKind === 'parallel-branch'
                ? '🌿 平行时空'
                : (slot.slotKind === 'auto-sync'
                  ? '☁ 自动同步'
                  : (slot.slotKind === 'pre-overwrite-backup' ? '🛡 覆盖前备份' : '💾 手动存档'));
              return h('div', { key: slot.slotId, className: 'dt-mp-roomrow' },
                h('div', null,
                  h('div', { style: { display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' } },
                    h('strong', null, slot.label || slot.title || slot.campaignId || slot.slotId),
                    h(Badge, { tone: slot.slotKind === 'parallel-branch' ? 'accent' : 'good' }, kindBadge),
                    slot.branchName ? h(Badge, null, `分支：${slot.branchName}`) : null,
                    h(Badge, null, `rev ${slot.revision ?? 0}`),
                  ),
                  h('div', { className: 'dt-label', style: { marginTop: '3px' } },
                    `${slot.title || slot.campaignId || '跑团'} · 场景：${slot.sceneTitle || '—'} · 设备：${slot.sourceDevice || '—'} · ${fmtTime(slot.savedAt)}${slot.parentSlotId ? ` · 父槽位 ${slot.parentSlotId}` : ''}`),
                ),
                h('div', { className: 'dt-toptools', style: { width: 'auto' } },
                  h('button', {
                    type: 'button',
                    className: 'dt-btn dt-btn-xs dt-primary',
                    disabled: vaultBusy,
                    onClick: () => downloadFromVault(slot.slotId),
                  }, '⬇️ 下载到本地覆盖开玩'),
                  h('button', {
                    type: 'button',
                    className: 'dt-btn dt-btn-xs dt-danger',
                    disabled: vaultBusy,
                    onClick: () => deleteFromVault(slot.slotId),
                  }, '🗑 删除槽位'),
                ),
              );
            }),
          ) : h('p', { className: 'dt-empty', style: { marginTop: '8px' } }, '云端存档库暂无槽位，点击「📸 备份当前进度到云端槽位」立即创建首份云端备份！'),
        ) : null,

        connected && !activeRoom ? h('div', { className: 'dt-cols' },
          h('section', { className: 'dt-card' },
            h('div', { className: 'dt-kicker2' }, '我是房主（本机 AI GM 主持）'),
            h('h3', { className: 'dt-h3', style: { marginTop: '4px' } }, '把当前团开成联机房'),
            h('p', { className: 'dt-label', style: { lineHeight: 1.6 } },
              state && !state.empty && state.campaign
                ? `当前将共享跑团：《${state.campaign.title || state.campaign.id}》（修订 ${state.revision ?? 0}）。只需房主一人的 DSH 担任 AI GM，好友可通过插件或浏览器直接参团。`
                : '当前尚未选择本地跑团，建议先从剧本库一键开玩后再开房，或直接创建一个房间。',
            ),
            h('label', { className: 'dt-field' },
              h('span', { className: 'dt-label' }, '房间 PIN 码（可选，留空为公开房间）'),
              h('input', {
                type: 'text',
                className: 'dt-input',
                value: createPinInput,
                placeholder: '留空公开；或设 4-8 位口令',
                disabled: mpBusy,
                onChange: (e) => setCreatePinInput(e.target.value),
              }),
            ),
            h('label', { className: 'dt-field' },
              h('span', { className: 'dt-label' }, '回合推进模式'),
              h('select', {
                className: 'dt-select',
                value: createTurnMode,
                disabled: mpBusy,
                onChange: (e) => setCreateTurnMode(e.target.value),
              },
                h('option', { value: 'all-ready' }, '全员表态后开拍（所有认领角色的在线队友表态后唤醒 GM）'),
                h('option', { value: 'instant' }, '单人即点即推（任意一人提交立即唤醒 GM）'),
              ),
            ),
            h('div', { className: 'dt-toptools', style: { marginTop: '12px' } },
              h('button', {
                type: 'button',
                className: 'dt-btn dt-primary',
                disabled: mpBusy,
                onClick: async () => {
                  const res = await callMpPost(MP_CREATE_ROOM_ENDPOINT, 'mp-create-room', {
                    nickname: nickInput,
                    pin: createPinInput,
                    turnMode: createTurnMode,
                    campaignId: state && state.campaign ? state.campaign.id : undefined,
                  });
                  if (res && res.roomCode) onShowToast(`联机房间 ${res.roomCode} 已开启！`);
                },
              }, '开启联机房间'),
            ),
          ),

          h('section', { className: 'dt-card' },
            h('div', { className: 'dt-kicker2' }, '我是队友（无需本机 API / 会话）'),
            h('h3', { className: 'dt-h3', style: { marginTop: '4px' } }, '输入房间码加入跑团'),
            h('div', { className: 'dt-field-row' },
              h('label', { className: 'dt-field' },
                h('span', { className: 'dt-label' }, '6 位房间码'),
                h('input', {
                  type: 'text',
                  className: 'dt-input',
                  value: roomCodeInput,
                  placeholder: '例如 A8K2F9',
                  disabled: mpBusy,
                  onChange: (e) => setRoomCodeInput(e.target.value.toUpperCase()),
                }),
              ),
              h('label', { className: 'dt-field' },
                h('span', { className: 'dt-label' }, 'PIN 码（若加密）'),
                h('input', {
                  type: 'text',
                  className: 'dt-input',
                  value: joinPinInput,
                  placeholder: '公开房可留空',
                  disabled: mpBusy,
                  onChange: (e) => setJoinPinInput(e.target.value),
                }),
              ),
            ),
            h('div', { className: 'dt-toptools', style: { marginTop: '12px' } },
              h('button', {
                type: 'button',
                className: 'dt-btn dt-primary',
                disabled: mpBusy || !roomCodeInput.trim(),
                onClick: async () => {
                  const res = await callMpPost(MP_JOIN_ROOM_ENDPOINT, 'mp-join-room', {
                    roomCode: roomCodeInput.trim(),
                    nickname: nickInput,
                    pin: joinPinInput,
                  });
                  if (res && res.roomCode) onShowToast(`已加入房间 ${res.roomCode}！`);
                },
              }, '加入房间'),
            ),
            h('div', { className: 'dt-kicker2', style: { marginTop: '16px', marginBottom: '8px' } }, `服务器当前房间（${roomsList.length}）`),
            roomsList.length ? h('div', { className: 'dt-stack' },
              ...roomsList.map((r) => h('div', { key: r.roomCode, className: 'dt-mp-roomrow' },
                h('div', null,
                  h('div', { style: { display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' } },
                    h('strong', null, `[${r.roomCode}] ${r.title || '未命名跑团'}`),
                    r.hasPin ? h(Badge, { tone: 'warn' }, '需 PIN') : h(Badge, { tone: 'good' }, '公开'),
                    h(Badge, null, r.turnMode === 'instant' ? '即点即推' : '全员表态'),
                  ),
                  h('div', { className: 'dt-label', style: { marginTop: '3px' } },
                    `房主：${r.hostNickname || '—'} · 在线 ${r.onlineCount ?? 0}/${r.playerCount ?? 0} · 场景：${r.sceneTitle || '待开场'}`),
                ),
                h('button', {
                  type: 'button',
                  className: 'dt-btn',
                  disabled: mpBusy,
                  onClick: () => {
                    setRoomCodeInput(r.roomCode);
                    if (!r.hasPin) {
                      callMpPost(MP_JOIN_ROOM_ENDPOINT, 'mp-join-room', {
                        roomCode: r.roomCode,
                        nickname: nickInput,
                      });
                    }
                  },
                }, r.hasPin ? '填入房间码' : '直接加入'),
              )),
            ) : h('p', { className: 'dt-empty' }, '服务器上暂时还没有公开房间。'),
          ),
        ) : null,

        activeRoom ? h('section', { className: 'dt-card' },
          h('div', { style: { display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '10px' } },
            h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' } },
              h('h2', { className: 'dt-h2', style: { margin: 0 } }, `房间 ${activeRoom.roomCode}`),
              activeRoom.isHost
                ? h(Badge, { tone: 'accent' }, '我是房主')
                : h(Badge, { tone: 'good' }, '我是联机队员'),
              mpStatus.wsConnected
                ? h(Badge, { tone: 'good' }, 'WS 实时同步')
                : h(Badge, { tone: 'warn' }, 'HTTP 轮询兜底'),
              h(Badge, null, roomObj && roomObj.turnMode === 'instant' ? '单人即点即推' : '全员表态后开拍'),
            ),
            h('div', { className: 'dt-toptools' },
              h('button', {
                type: 'button',
                className: 'dt-btn',
                onClick: () => {
                  const shareText = `联机跑团邀请｜服务器：${mpStatus.serverUrl} ｜房间码：${activeRoom.roomCode} ｜网页直连：${mpStatus.serverUrl}/?room=${activeRoom.roomCode}`;
                  copyToClipboard(shareText, (ok) => onShowToast(ok ? '已复制房间码与网页参团链接！' : `房间码：${activeRoom.roomCode}`));
                },
              }, '复制房间码与参团链接'),
              h('button', {
                type: 'button',
                className: 'dt-btn dt-danger',
                disabled: mpBusy,
                onClick: async () => {
                  await callMpPost(MP_LEAVE_ROOM_ENDPOINT, 'mp-leave-room', {});
                  onShowToast('已离开联机房间。');
                },
              }, '断开联机'),
            ),
          ),

          (activeRoom.isHost || canTakeOverHost) ? h('div', { className: 'dt-toptools', style: { marginTop: '12px', padding: '10px 12px', borderRadius: '10px', background: 'var(--dsw-alias-bg-base)', border: '1px solid var(--dsw-alias-border-l1)' } },
            activeRoom.isHost ? h('span', { className: 'dt-kicker2' }, '房主控制：') : null,
            activeRoom.isHost ? h('button', {
              type: 'button',
              className: 'dt-btn dt-primary',
              disabled: mpBusy,
              onClick: async () => {
                await callMpPost(MP_SETTLE_ENDPOINT, 'mp-settle', {});
                onShowToast('已触发本拍立即结算并唤醒 GM！');
              },
            }, `立即结算本拍（已表态 ${roundSubs.length} 人）`) : null,
            activeRoom.isHost ? h('button', {
              type: 'button',
              className: 'dt-btn',
              disabled: mpBusy,
              onClick: async () => {
                const nextMode = roomObj && roomObj.turnMode === 'instant' ? 'all-ready' : 'instant';
                await callMpPost(MP_MODE_ENDPOINT, 'mp-mode', { turnMode: nextMode });
              },
            }, roomObj && roomObj.turnMode === 'instant' ? '切为：全员表态后开拍' : '切为：单人即点即推') : null,
            canTakeOverHost ? h('button', {
              type: 'button',
              className: 'dt-btn dt-primary',
              disabled: mpBusy,
              onClick: async () => {
                await callMpPost(MP_TRANSFER_HOST_ENDPOINT, 'mp-transfer-host', { targetClientId: mpStatus.clientId });
                onShowToast('已接任房主！');
              },
            }, '原房主离线 · 接任房主主持') : null,
          ) : null,

          mpStatus.lastDispatch && !mpStatus.lastDispatch.wokeGm && mpStatus.lastDispatch.prompt ? h('div', { className: 'dt-banner', role: 'alert' },
            h('span', null, '本拍小队行动已汇总，但未找到活跃的 DSH 对话会话。可一键复制汇总口令粘贴到对话：'),
            h('button', {
              type: 'button',
              className: 'dt-btn dt-primary',
              onClick: () => copyToClipboard(mpStatus.lastDispatch.prompt, (ok) => onShowToast(ok ? '已复制本拍联机汇总口令！' : '复制失败')),
            }, '复制本拍联机口令'),
          ) : null,

          h('div', { className: 'dt-kicker2', style: { marginTop: '16px', marginBottom: '8px' } }, `在线小队成员（${members.length}）`),
          h('div', { className: 'dt-stack' },
            ...members.map((m) => {
              const sub = roundSubs.find((s) => s.clientId === m.clientId);
              const claimedActor = allActors.find((a) => a.id === m.claimedActorId);
              const isMe = m.clientId === mpStatus.clientId;
              const isRoomHost = roomObj && m.clientId === roomObj.hostClientId;
              return h('div', { key: m.clientId, className: 'dt-mp-roomrow' },
                h('div', null,
                  h('div', { style: { display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' } },
                    h('strong', null, `${m.nickname || m.clientId}${isMe ? '（我）' : ''}`),
                    isRoomHost ? h(Badge, { tone: 'accent' }, '房主') : null,
                    m.online !== false ? h(Badge, { tone: 'good' }, '在线') : h(Badge, null, '离线'),
                    claimedActor ? h(Badge, { tone: 'accent' }, `角色：${claimedActor.name}`) : h(Badge, null, '未认领角色'),
                    sub ? h(Badge, { tone: 'good' }, '已表态') : h(Badge, { tone: 'warn' }, '思考中'),
                  ),
                  sub ? h('div', { className: 'dt-label', style: { marginTop: '4px' } },
                    `本拍行动：${[Array.isArray(sub.texts) && sub.texts.length ? sub.texts.join('；') : '', sub.custom ? `自定义：${sub.custom}` : ''].filter(Boolean).join(' ＋ ')}`) : null,
                ),
                (activeRoom.isHost && !isMe) ? h('button', {
                  type: 'button',
                  className: 'dt-btn',
                  disabled: mpBusy,
                  onClick: () => callMpPost(MP_TRANSFER_HOST_ENDPOINT, 'mp-transfer-host', { targetClientId: m.clientId }),
                }, '移交房主') : null,
              );
            }),
          ),

          h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', marginTop: '14px', marginBottom: '8px', gap: '8px' } },
            h('div', null,
              h('div', { className: 'dt-kicker2' }, '我的房间身份（我是 GM / 接管 AI 同伴 / 新建角色卡）'),
              h('div', { className: 'dt-label' }, '离开房间后角色将自动开启「保守型 AI 托管」（防送头、保血保钱），重连时自动弹出离线摘要；联机房间使用独立会话缓存，绝不覆盖单人云存档。'),
            ),
            h('div', { className: 'dt-toptools', style: { width: 'auto' } },
              h('button', {
                type: 'button',
                className: `dt-btn dt-btn-xs${activeRoom.identityMode === 'gm' ? ' dt-primary' : ''}`,
                disabled: mpBusy,
                onClick: async () => {
                  await callMpPost(MP_CLAIM_ENDPOINT, 'mp-claim', { actorId: null, identityMode: 'gm' });
                  onShowToast('已切换房间身份为：我是 GM（主持视角）');
                },
              }, '🎛 我是 GM'),
              h('button', {
                type: 'button',
                className: 'dt-btn dt-btn-xs',
                disabled: mpBusy,
                onClick: () => setShowCreateChar((v) => !v),
              }, showCreateChar ? '收起自建角色卡' : '+ 新建我的角色卡并认领'),
            ),
          ),
          allActors.length ? h('div', { className: 'dt-cols' },
            ...allActors.map((actor) => {
              const holder = members.find((m) => m.claimedActorId === actor.id) || null;
              const heldByMe = holder && holder.clientId === mpStatus.clientId;
              const heldByOther = holder && !heldByMe;
              const apMap = (state && state.autopilot) || {};
              const apEntry = apMap[actor.id];
              const isAutopilot = Boolean(apEntry && apEntry.enabled);
              return h('div', { key: actor.id, className: 'dt-mp-roomrow' },
                h('div', null,
                  h('div', { style: { display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' } },
                    h('strong', null, actor.name),
                    isAutopilot ? h(Badge, { tone: 'warn' }, '🛡 保守 AI 托管中') : null,
                  ),
                  h('div', { className: 'dt-label' }, `${actor.role}${holder ? ` · 操控者：${holder.nickname}` : ' · 当前为 AI 同伴，可直接接管'}`),
                ),
                h('div', { className: 'dt-toptools', style: { width: 'auto' } },
                  heldByMe
                    ? h('button', {
                      type: 'button',
                      className: 'dt-btn dt-btn-xs',
                      disabled: mpBusy,
                      onClick: async () => {
                        await callMpPost(MP_AUTOPILOT_ENDPOINT, 'mp-autopilot', { actorId: actor.id, enabled: !isAutopilot, style: 'conservative' });
                        onShowToast(isAutopilot ? `已关闭「${actor.name}」的保守 AI 托管。` : `已开启「${actor.name}」保守 AI 托管。`);
                      },
                    }, isAutopilot ? '关闭托管' : '🛡 保守托管')
                    : null,
                  heldByMe
                    ? h('button', {
                      type: 'button',
                      className: 'dt-btn dt-btn-xs',
                      disabled: mpBusy,
                      onClick: () => callMpPost(MP_CLAIM_ENDPOINT, 'mp-claim', { actorId: null, identityMode: 'observer' }),
                    }, '交回 AI')
                    : h('button', {
                      type: 'button',
                      className: 'dt-btn dt-btn-xs dt-primary',
                      disabled: mpBusy || Boolean(heldByOther),
                      onClick: async () => {
                        await callMpPost(MP_CLAIM_ENDPOINT, 'mp-claim', { actorId: actor.id, identityMode: 'player', takeoverAi: true });
                        onShowToast(`🤝 已接管「${actor.name}」进入联机扮演！`);
                      },
                    }, heldByOther ? '已被认领' : '🤝 接管此角色'),
                ),
              );
            }),
          ) : h('p', { className: 'dt-empty' }, '存档中暂未建卡，点击右上「+ 新建我的角色卡并认领」可直接创建你的角色！'),

          showCreateChar ? h('div', { className: 'dt-stat-editor', style: { marginTop: '10px' } },
            h('div', { className: 'dt-field-row' },
              h('label', { className: 'dt-field' },
                h('span', { className: 'dt-label' }, '角色姓名（必填）'),
                h('input', {
                  type: 'text',
                  className: 'dt-input',
                  value: charDraft.name,
                  placeholder: '例如：苏沐 / 凯文',
                  disabled: mpBusy,
                  onChange: (e) => setCharDraft((p) => ({ ...p, name: e.target.value })),
                }),
              ),
              h('label', { className: 'dt-field' },
                h('span', { className: 'dt-label' }, '身份 / 职业'),
                h('input', {
                  type: 'text',
                  className: 'dt-input',
                  value: charDraft.role,
                  placeholder: '例如：医师 / 调查员',
                  disabled: mpBusy,
                  onChange: (e) => setCharDraft((p) => ({ ...p, role: e.target.value })),
                }),
              ),
              h('label', { className: 'dt-field' },
                h('span', { className: 'dt-label' }, '专精 / 流派'),
                h('input', {
                  type: 'text',
                  className: 'dt-input',
                  value: charDraft.path,
                  placeholder: '可选',
                  disabled: mpBusy,
                  onChange: (e) => setCharDraft((p) => ({ ...p, path: e.target.value })),
                }),
              ),
            ),
            h('div', { className: 'dt-field-row' },
              h('label', { className: 'dt-field' },
                h('span', { className: 'dt-label' }, '出身 / 组织'),
                h('input', {
                  type: 'text',
                  className: 'dt-input',
                  value: charDraft.school,
                  placeholder: '可选',
                  disabled: mpBusy,
                  onChange: (e) => setCharDraft((p) => ({ ...p, school: e.target.value })),
                }),
              ),
              h('label', { className: 'dt-field' },
                h('span', { className: 'dt-label' }, '人物备注 / 特质'),
                h('input', {
                  type: 'text',
                  className: 'dt-input',
                  value: charDraft.note,
                  placeholder: '一句话介绍你的擅长与性格',
                  disabled: mpBusy,
                  onChange: (e) => setCharDraft((p) => ({ ...p, note: e.target.value })),
                }),
              ),
            ),
            h('div', { className: 'dt-toptools', style: { marginTop: '8px' } },
              h('button', {
                type: 'button',
                className: 'dt-btn dt-primary',
                disabled: mpBusy || !charDraft.name.trim(),
                onClick: async () => {
                  const res = await callMpPost(MP_CLAIM_ENDPOINT, 'mp-claim', {
                    actorId: null,
                    createCharacter: {
                      name: charDraft.name.trim(),
                      role: charDraft.role.trim(),
                      path: charDraft.path.trim(),
                      school: charDraft.school.trim(),
                      quote: charDraft.quote.trim(),
                      note: charDraft.note.trim(),
                    },
                  });
                  if (res && res.ok) {
                    setShowCreateChar(false);
                    setCharDraft({ name: '', role: '', path: '', school: '', quote: '', note: '' });
                    onShowToast('角色卡已创建并认领！');
                  }
                },
              }, '创建角色卡并认领'),
            ),
          ) : null,
        ) : null,
      );
    }

    /* ---------------------------------------------------------------------- */
    /* 总览与其他视图                                                           */
    /* ---------------------------------------------------------------------- */

    function MpOverviewStrip(props) {
      const { mpStatus, onOpenMpTab } = props;
      const activeRoom = mpStatus && mpStatus.activeRoom ? mpStatus.activeRoom : null;
      if (!activeRoom) return null;
      const roomObj = activeRoom.room || {};
      const members = Array.isArray(roomObj.members) ? roomObj.members : [];
      const subs = roomObj.currentRound && Array.isArray(roomObj.currentRound.submissions)
        ? roomObj.currentRound.submissions
        : [];
      const isCloudGmBusy = Boolean(activeRoom.gmRunning || roomObj.gmRunning || activeRoom.gmStatus === 'running' || roomObj.gmStatus === 'running');
      const cloudGmErr = String(activeRoom.lastGmError || roomObj.lastGmError || '').trim();
      return h('div', { className: 'dt-mp-bar' },
        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' } },
          h('div', { style: { display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' } },
            h(Badge, { tone: 'accent' }, `云端房间 ${activeRoom.roomCode}`),
            h(Badge, null, (activeRoom.gmMode === 'server-engine' || roomObj.gmMode === 'server-engine') ? '☁ 云端 AI 托管' : (activeRoom.isHost ? '房主主持' : '队员同步')),
            h(Badge, null, roomObj.turnMode === 'instant' ? '即点即推' : '全员表态'),
          ),
          h('button', { type: 'button', className: 'dt-btn', onClick: onOpenMpTab }, '房间与云存档设置 →'),
        ),
        isCloudGmBusy ? h('div', { className: 'dt-banner dt-banner-accent', role: 'status', style: { margin: '4px 0 0' } },
          h('span', null, '⏳ 云端 AI 正在推演下一回合，请稍候（通常 10–25 秒，完成后将自动刷新画面）…'),
        ) : null,
        cloudGmErr ? h('div', { className: 'dt-banner', role: 'alert', style: { margin: '4px 0 0', borderColor: 'var(--dsw-alias-state-error-primary, #ef4444)', color: 'var(--dsw-alias-state-error-primary, #ef4444)' } },
          h('span', null, `❌ 云端 AI 推演失败：${cloudGmErr}（可直接重新点击选项重试）`),
        ) : null,
        members.length ? h('div', { className: 'dt-tags', style: { margin: 0 } },
          ...members.map((m) => {
            const ready = subs.some((s) => s.clientId === m.clientId);
            return h(Badge, { key: m.clientId, tone: ready ? 'good' : 'warn' },
              `${m.nickname || m.clientId} · ${ready ? '已表态' : '思考中'}`);
          }),
        ) : null,
      );
    }

    function OverviewStatusStrip(props) {
      const { state, rollerOpen, onToggleRoller, onJumpTab, onManageScene, onOpenScoreboard, mpStatus, onResyncMp } = props;
      const [confirmRollback, setConfirmRollback] = useState(false);
      const rolls = state && Array.isArray(state.rolls) ? state.rolls : [];
      const lastRoll = rolls.length > 0 ? rolls[rolls.length - 1] : null;
      const eco = (state && state.economy) || null;
      const prog = (state && state.progression) || null;
      const rc = (state && state.directorConfig && state.directorConfig.rollConfig) || null;
      const ev = (state && state.directorConfig && state.directorConfig.events) || null;
      const turn = (state && state.directorConfig && state.directorConfig.turn) || 0;
      const currentEvent = ev && ev.lastEvent && ev.lastEvent.turn === turn ? ev.lastEvent : null;
      const wm = (state && state.worldMap) || null;
      const curLoc = wm && Array.isArray(wm.locations) && wm.actorLocations
        ? wm.locations.find((l) => l.id === wm.actorLocations.pc)
        : null;

      return h('div', { className: 'dt-deskbar', style: { marginTop: 0 } },
        h('div', { className: 'dt-tags', style: { margin: 0 } },
          curLoc ? h('button', {
            type: 'button',
            className: 'dt-chip dt-on',
            onClick: () => onJumpTab('map'),
          }, `📍 ${curLoc.name}`) : null,
          lastRoll
            ? h(Badge, { tone: lastRoll.success === true ? 'good' : (lastRoll.success === false ? 'bad' : 'accent') },
              `🎲 最近检定：${lastRoll.actor}·${lastRoll.label} = ${lastRoll.total}${lastRoll.dc ? ` vs DC ${lastRoll.dc}` : ''}${lastRoll.outcomeLabel ? `【${lastRoll.outcomeLabel}】` : (lastRoll.success === true ? '【成功】' : (lastRoll.success === false ? '【失败】' : ''))}`)
            : h(Badge, null, '🎲 暂无检定记录'),
          rc && rc.fateRerolls ? h(Badge, { tone: 'accent' }, `✨ 命运点 ${rc.fateRerolls.current}/${rc.fateRerolls.max}`) : null,
          eco ? h('button', {
            type: 'button',
            className: 'dt-chip',
            onClick: () => onJumpTab('shop'),
          }, `💰 ${eco.balance} ${eco.currencyName}`) : null,
          prog ? h('button', {
            type: 'button',
            className: `dt-chip${prog.skillPoints > 0 ? ' dt-on' : ''}`,
            onClick: () => onJumpTab('skills'),
          }, `🌟 Lv.${prog.level}${prog.skillPoints > 0 ? ` (+${prog.skillPoints})` : ''}`) : null,
          currentEvent ? h(Badge, { tone: 'warn' }, `⚡ 本拍突发：${currentEvent.title}`) : null,
          mpStatus && mpStatus.offlineDetached ? h('button', {
            type: 'button',
            className: 'dt-chip dt-on',
            onClick: onResyncMp,
          }, '🟠 离线运行中 · 点击重连同步') : null,
        ),
        h('div', { className: 'dt-toptools', style: { width: 'auto' } },
          h('button', {
            type: 'button',
            className: `dt-btn${(rollerOpen || (state && state.pendingRoll)) ? ' dt-primary' : ''}`,
            onClick: onToggleRoller,
          }, (state && state.pendingRoll) ? '🎲 待亲手掷骰！' : (rollerOpen ? '收起检定台' : '🎲 手动检定台')),
          typeof onManageScene === 'function' ? (
            confirmRollback
              ? h('div', { className: 'dt-toptools', style: { width: 'auto' } },
                  h('button', {
                    type: 'button',
                    className: 'dt-btn dt-danger',
                    onClick: () => {
                      setConfirmRollback(false);
                      onManageScene({ subAction: 'rollback-scene' });
                    },
                  }, '确认回退上一拍？'),
                  h('button', { type: 'button', className: 'dt-btn', onClick: () => setConfirmRollback(false) }, '取消'),
                )
              : h('button', {
                  type: 'button',
                  className: 'dt-btn',
                  onClick: () => setConfirmRollback(true),
                }, '⏪ 撤回本幕场景')
          ) : null,
          typeof onOpenScoreboard === 'function' ? h('button', {
            type: 'button',
            className: 'dt-btn',
            onClick: onOpenScoreboard,
          }, '🏆 积分榜') : null,
          h('button', {
            type: 'button',
            className: 'dt-btn',
            onClick: () => onJumpTab('director'),
          }, '🎛 导演配置'),
        ),
      );
    }

    function SceneCard(props) {
      const s = props.scene || {};
      const choices = Array.isArray(s.choices) ? s.choices : [];
      const choiceContexts = Array.isArray(s.choiceContexts) ? s.choiceContexts : [];
      const partyBeats = Array.isArray(s.partyBeats) ? s.partyBeats : [];
      const offscreenNarratives = Array.isArray(s.offscreenNarratives) ? s.offscreenNarratives : [];
      const multiple = s.selectionMode === 'multiple';
      const selectedIndexes = Array.isArray(props.selectedIndexes) ? props.selectedIndexes : [];
      const customText = typeof props.customText === 'string' ? props.customText : '';
      const sending = props.sending;
      const pendingChoice = props.pendingChoice;
      const mpWaiting = Boolean(props.mpSubmittedWaiting);
      const locked = Boolean(pendingChoice) || sending !== null;
      const onChoose = typeof props.onChoose === 'function' ? props.onChoose : null;
      const onToggleChoice = typeof props.onToggleChoice === 'function' ? props.onToggleChoice : null;
      const onCustomText = typeof props.onCustomText === 'function' ? props.onCustomText : null;
      const onSubmitDraft = typeof props.onSubmitDraft === 'function' ? props.onSubmitDraft : null;
      const hasDraft = multiple ? (selectedIndexes.length > 0 || customText.trim() !== '') : customText.trim() !== '';

      return h('section', { className: 'dt-card dt-scene' },
        h(MpOverviewStrip, { mpStatus: props.mpStatus, onOpenMpTab: props.onOpenMpTab }),
        h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '8px', justifyContent: 'space-between', alignItems: 'center' } },
          h('span', { className: 'dt-kicker2' }, `${tr('overview.scene')}${s.act ? ` · ${s.act}` : ''}`),
          s.state ? h(Badge, { tone: s.state.includes('完') || s.state.includes('已') ? 'good' : s.state.includes('待') ? 'warn' : 'accent' }, s.state) : null,
        ),
        h('h2', { className: 'dt-h2' }, text(s.title, '—')),
        s.summary ? h('p', { className: 'dt-p' }, s.summary) : h('p', { className: 'dt-empty' }, tr('overview.empty')),
        s.goal ? h('div', { className: 'dt-meta', style: { marginTop: '10px' } },
          h('span', { className: 'dt-kicker2' }, tr('overview.goal')),
          h('span', null, s.goal),
        ) : null,
        s.context ? h(TheatricalContext, { text: s.context }) : null,
        h(PartyBeatsSection, { beats: partyBeats }),
        offscreenNarratives.length > 0 ? h('div', { style: { marginTop: '10px' } },
          h('div', { className: 'dt-kicker2' }, '📡 平行视角旁白 · 此时另一边……'),
          h('div', { className: 'dt-beats-grid' },
            ...offscreenNarratives.map((ov, idx) => h('div', { key: `off-${idx}`, className: 'dt-beat-card', style: { borderLeft: '3px solid var(--dsw-alias-brand-primary)' } },
              h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px', flexWrap: 'wrap' } },
                h('strong', null, `📍 ${ov.locationName || '另一处'} · ${(ov.actorNames || []).join('、') || '留守同伴'}`),
                ov.activityTag ? h(Badge, { tone: 'accent' }, ov.activityTag) : null,
              ),
              h('div', { className: 'dt-label', style: { lineHeight: 1.55, color: 'var(--dsw-alias-label-primary)' } }, ov.narration),
              ov.clueOrImpact ? h('div', { className: 'dt-label', style: { color: 'var(--dsw-alias-brand-primary)' } }, `↳ ${ov.clueOrImpact}`) : null,
            )),
          ),
        ) : null,
        h('div', { style: { marginTop: '16px' } },
          h('div', { style: { display: 'flex', alignItems: 'baseline', gap: '8px', flexWrap: 'wrap' } },
            h('div', { className: 'dt-kicker2' }, tr('overview.choices')),
            multiple ? h(Badge, { tone: 'accent' }, tr('overview.multiple')) : null,
          ),
          choices.length
            ? h('ol', { className: 'dt-choices' },
              ...choices.map((choice, i) => {
                if (multiple) {
                  const picked = selectedIndexes.includes(i);
                  return h('li', { key: `choice-${i}`, className: 'dt-choice' },
                    h('label', { className: `dt-choice-check${picked ? ' dt-picked' : ''}${locked ? ' dt-locked' : ''}` },
                      h('input', {
                        type: 'checkbox',
                        checked: picked,
                        disabled: locked,
                        onChange: onToggleChoice ? () => onToggleChoice(i) : undefined,
                      }),
                      h('span', { className: 'dt-choice-n' }, String(i + 1).padStart(2, '0')),
                      h('span', { style: { minWidth: 0 } },
                        h('span', { style: { display: 'block' } }, choice),
                        choiceContexts[i] ? h('span', { className: 'dt-choice-context' }, choiceContexts[i]) : null,
                      ),
                    ),
                  );
                }
                return h('li', { key: `choice-${i}`, className: 'dt-choice' },
                  h('button', {
                    type: 'button',
                    className: 'dt-choice-btn',
                    disabled: !onChoose || locked,
                    'aria-busy': sending === i ? 'true' : undefined,
                    onClick: onChoose ? () => onChoose(i) : undefined,
                  },
                    h('span', { className: 'dt-choice-n' }, String(i + 1).padStart(2, '0')),
                    h('span', { style: { minWidth: 0 } },
                      h('span', { style: { display: 'block' } }, sending === i ? `${choice} …` : choice),
                      choiceContexts[i] ? h('span', { className: 'dt-choice-context' }, choiceContexts[i]) : null,
                    ),
                  ),
                );
              }),
            )
            : h('p', { className: 'dt-empty', style: { marginTop: '12px' } }, tr('overview.noChoices')),
          h('div', { className: 'dt-custom' },
            h('input', {
              type: 'text',
              className: 'dt-input',
              value: customText,
              placeholder: tr('overview.customPlaceholder'),
              disabled: locked,
              'aria-label': tr('overview.customPlaceholder'),
              onChange: onCustomText ? (event) => onCustomText(event && event.target ? event.target.value : '') : undefined,
            }),
            h('button', {
              type: 'button',
              className: 'dt-btn dt-primary',
              disabled: !onSubmitDraft || locked || !hasDraft,
              onClick: onSubmitDraft ? () => onSubmitDraft() : undefined,
            }, sending !== null ? '…' : tr('overview.submit')),
          ),
          pendingChoice
            ? h('div', { className: 'dt-banner', role: 'status', 'aria-live': 'polite', style: { marginBottom: 0 } },
              h('span', null, tr('overview.pending')),
              h('span', { className: 'dt-label' }, pendingChoice.text),
            )
            : mpWaiting
              ? h('div', { className: 'dt-banner dt-banner-accent', role: 'status', style: { marginBottom: 0 } },
                h('span', null, '你已提交本拍联机表态（再次点选可更新表态），等待其余队友就绪或房主结算……'),
              )
              : props.choiceError
                ? h('div', { className: 'dt-banner', role: 'alert', style: { marginBottom: 0 } }, props.choiceError)
                : null,
        ),
      );
    }

    function ClockCard(props) {
      const c = props.clock;
      const boss = props.boss;
      if (!c && !(boss && boss.enabled)) {
        return h('div', { className: 'dt-card' }, h('div', { className: 'dt-kicker2' }, tr('overview.clock')), h('p', { className: 'dt-empty' }, tr('overview.noClock')));
      }
      return h('div', { className: 'dt-cols' },
        c ? h('div', { className: 'dt-card' },
          h('div', { className: 'dt-kicker2' }, tr('overview.clock')),
          h('div', { className: 'dt-h3', style: { marginTop: '5px' } }, text(c.label, tr('overview.clock'))),
          h('div', { className: 'dt-meter-top' }, h('span', null, c.note || ''), h('span', null, `${c.value || 0}/${c.max || 0}`)),
          h('div', { className: 'dt-meter-track' }, h('div', { className: 'dt-meter-fill dt-hp', style: { width: `${pct(c.value, c.max)}%` } })),
        ) : null,
        boss && boss.enabled && boss.doomClock ? h('div', { className: 'dt-card' },
          h('div', { className: 'dt-kicker2' }, `👁 终局主宰 · 第 ${boss.currentPhase || 1}/${boss.phases || 2} 阶段`),
          h('div', { className: 'dt-h3', style: { marginTop: '5px' } }, `${text(boss.name)}${boss.title ? ` · ${boss.title}` : ''}`),
          h('div', { className: 'dt-meter-top' }, h('span', null, boss.doomClock.label || '终局倒计时'), h('span', null, `${boss.doomClock.value || 0}/${boss.doomClock.max || 8}`)),
          h('div', { className: 'dt-meter-track' }, h('div', { className: 'dt-meter-fill', style: { width: `${pct(boss.doomClock.value, boss.doomClock.max)}%` } })),
        ) : null,
      );
    }

    function Overview(props) {
      const state = props.state || {};
      const [rollerOpen, setRollerOpen] = useState(false);
      const members = [state.player, ...(Array.isArray(state.party) ? state.party : [])].filter(Boolean);
      const clues = Array.isArray(state.clues) ? state.clues : [];
      const openingPrompt = (props.pendingOpeningPrompt)
        || (state.campaign && state.campaign.status === 'draft' && state.flags && state.flags.openingPrompt ? state.flags.openingPrompt : '');
      const mpSubmittedWaiting = Boolean(
        props.mpStatus
        && props.mpStatus.activeRoom
        && props.mpStatus.activeRoom.hasSubmittedThisRound
        && !props.pendingChoice,
      );
      const showRoller = Boolean(state.pendingRoll) || rollerOpen;

      return h('div', { className: 'dt-stack' },
        h(OverviewStatusStrip, {
          state,
          rollerOpen: showRoller,
          onToggleRoller: () => setRollerOpen((v) => !v),
          onJumpTab: props.onJumpTab,
          onManageScene: props.onManageScene,
          onOpenScoreboard: props.onOpenScoreboard,
          mpStatus: props.mpStatus,
          onResyncMp: props.onResyncMp,
        }),
        state.squadTopology && state.squadTopology.mode && state.squadTopology.mode !== 'united' && Array.isArray(state.squadTopology.groups) ? h('div', { className: 'dt-banner', style: { margin: 0 } },
          h('div', null,
            h('strong', null, state.squadTopology.mode === 'faction-standoff' ? '⚔️ 突发阵营对峙编组' : '📍 队伍异地分头行动中'),
            state.squadTopology.reason ? h('span', { className: 'dt-label', style: { marginLeft: '8px' } }, state.squadTopology.reason) : null,
            h('div', { className: 'dt-tags', style: { marginTop: '4px' } },
              ...state.squadTopology.groups.map((g) => h(Badge, {
                key: g.id || g.name,
                tone: g.alignment === 'hostile' ? 'bad' : (g.alignment === 'rival' ? 'warn' : 'accent'),
              }, `${g.name} @ ${g.location} (${(g.memberIds || []).join('、')})`)),
            ),
          ),
        ) : null,
        openingPrompt ? h('div', { className: 'dt-banner dt-banner-accent' },
          h('div', null,
            h('strong', null, '新剧本已就绪 · 等待拉开第一幕'),
            h('div', { className: 'dt-label', style: { marginTop: '2px' } },
              props.wakeSkippedNotice
                ? '刚才未检测到活跃的对话会话，请点击右侧一键复制开场口令，粘贴到新对话发送即可让 AI GM 正式开场！'
                : '如果当前会话尚未自动开场，也可复制开场口令粘贴到任意新对话中启动第一幕。'),
          ),
          h('button', {
            type: 'button',
            className: 'dt-btn dt-primary',
            onClick: () => props.onCopyOpeningPrompt(openingPrompt),
          }, '复制开场口令'),
        ) : null,
        showRoller ? h(InlineManualRoller, {
          state,
          onStateUpdate: props.onStateUpdate,
          onShowToast: props.onShowToast,
          onCopyPrompt: props.onCopyOpeningPrompt,
          onClose: () => setRollerOpen(false),
        }) : null,
        h(SceneCard, {
          scene: state.scene,
          onChoose: props.onChoose,
          onToggleChoice: props.onToggleChoice,
          onSubmitDraft: props.onSubmitDraft,
          onCustomText: props.onCustomText,
          selectedIndexes: props.selectedIndexes,
          customText: props.customText,
          sending: props.sending,
          pendingChoice: props.pendingChoice,
          choiceError: props.choiceError,
          mpStatus: props.mpStatus,
          mpSubmittedWaiting,
          onOpenMpTab: props.onOpenMpTab,
        }),
        members.length ? h('div', { className: 'dt-cols' },
          ...members.map((member, i) => h(MiniActor, { key: member.id || `actor-${i}`, actor: member })),
        ) : null,
        clues.length ? h('div', { className: 'dt-card' },
          h('div', { className: 'dt-kicker2' }, tr('overview.clues')),
          h('div', { className: 'dt-meta', style: { marginTop: '6px', color: 'var(--dsw-alias-label-primary)', fontSize: '1.02em', fontWeight: 600 } }, `${clues.length} ${tr('clues.count')}`),
          h('div', { className: 'dt-tags', style: { marginTop: '8px' } }, ...clues.slice(0, 8).map((c, i) => h(Badge, { key: c.id || `clue-${i}` }, c.title))),
        ) : null,
        h(ClockCard, { clock: state.clock, boss: state.directorConfig && state.directorConfig.boss }),
      );
    }

    function ClueList(props) {
      const clues = Array.isArray(props.clues) ? props.clues : [];
      const onManageScene = props.onManageScene;
      if (!clues.length) return h('p', { className: 'dt-empty' }, tr('clues.empty'));
      return h('div', { className: 'dt-stack' },
        ...clues.map((clue, index) => h('article', { key: clue.id || `clue-${index}`, className: 'dt-card' },
          h('div', { className: 'dt-clue' },
            h('div', { className: 'dt-clue-n' }, String(index + 1).padStart(2, '0')),
            h('div', null,
              h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'space-between' } },
                h('div', { style: { display: 'flex', gap: '8px', alignItems: 'baseline', flexWrap: 'wrap' } },
                  h('h3', { className: 'dt-h3', style: { margin: 0 } }, text(clue.title)),
                  clue.status ? h(Badge, { tone: clue.status.includes('关键') ? 'accent' : undefined }, clue.status) : null,
                  clue.foundAt ? h('span', { className: 'dt-label' }, `@ ${clue.foundAt}`) : null,
                ),
                typeof onManageScene === 'function' ? h('button', {
                  type: 'button',
                  className: 'dt-btn dt-btn-xs dt-danger',
                  onClick: () => onManageScene({ subAction: 'delete-clue', id: clue.id, title: clue.title }),
                }, '🗑 删除') : null,
              ),
              h('p', { className: 'dt-p', style: { marginTop: '5px' } }, text(clue.detail)),
            ),
          ),
        )),
      );
    }

    function ChoiceHistory(props) {
      const history = Array.isArray(props.history) ? props.history.slice().reverse() : [];
      const onManageScene = props.onManageScene;
      if (!history.length) {
        return h('div', { className: 'dt-card' },
          h('h2', { className: 'dt-h2' }, tr('choices.title')),
          h('p', { className: 'dt-empty' }, tr('choices.empty')),
          h('p', { className: 'dt-p' }, tr('choices.instruction')),
        );
      }
      return h('div', { className: 'dt-stack' },
        h('p', { className: 'dt-p' }, tr('choices.instruction')),
        ...history.map((entry, i) => {
          const srcKey = entry.source === 'multiplayer'
            ? 'choices.source.multiplayer'
            : (entry.source === 'plugin' ? 'choices.source.plugin' : 'choices.source.chat');
          return h('article', { key: entry.id || `history-${i}`, className: 'dt-card' },
            h('div', { className: 'dt-meta', style: { justifyContent: 'space-between', gap: '8px' } },
              h('div', { style: { display: 'flex', gap: '6px', alignItems: 'center' } },
                h('span', { className: 'dt-kicker2' }, `#${entry.seq ?? '—'}`),
                h(Badge, { tone: entry.source !== 'chat' ? 'accent' : undefined }, tr(srcKey)),
              ),
              typeof onManageScene === 'function' ? h('button', {
                type: 'button',
                className: 'dt-btn dt-btn-xs dt-danger',
                onClick: () => onManageScene({ subAction: 'delete-choice', id: entry.id, seq: entry.seq }),
              }, '🗑 删除') : null,
            ),
            h('p', { className: 'dt-p', style: { margin: '6px 0 4px', color: 'var(--dsw-alias-label-primary)' } }, text(entry.text)),
            entry.choiceContext ? h('p', { className: 'dt-label', style: { lineHeight: 1.55, margin: '0 0 6px' } }, entry.choiceContext) : null,
            entry.context ? h('details', { className: 'dt-details' },
              h('summary', null, tr('choices.context')),
              h('div', { className: 'dt-context' }, entry.context),
            ) : null,
            h('div', { className: 'dt-log-meta' },
              h('span', null, [entry.act, entry.sceneTitle].filter(Boolean).join(' · ')),
              h('span', null, fmtTime(entry.time)),
            ),
          );
        }),
      );
    }

    function LogList(props) {
      const entries = Array.isArray(props.entries) ? props.entries.slice().reverse() : [];
      const onManageScene = props.onManageScene;
      if (!entries.length) return h('p', { className: 'dt-empty' }, tr('log.empty'));
      return h('div', { className: 'dt-card', style: { paddingTop: '4px', paddingBottom: '4px' } },
        ...entries.map((entry) => h('div', { key: entry.seq, className: 'dt-log-entry' },
          h('div', { className: 'dt-log-seq' }, `#${entry.seq}`),
          h('div', null,
            h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
              h('div', { className: 'dt-log-title', style: { margin: 0 } }, entry.title || kindLabel(entry.kind) || ''),
              typeof onManageScene === 'function' ? h('button', {
                type: 'button',
                className: 'dt-btn dt-btn-xs dt-danger',
                onClick: () => onManageScene({ subAction: 'delete-log', seq: entry.seq, title: entry.title }),
              }, '🗑 删除') : null,
            ),
            h('p', { className: 'dt-log-text', style: { marginTop: '4px' } }, text(entry.text)),
            h('div', { className: 'dt-log-meta' },
              entry.kind ? h('span', null, kindLabel(entry.kind)) : null,
              entry.time ? h('span', null, fmtTime(entry.time)) : null,
            ),
          ),
        )),
      );
    }

    function RollList(props) {
      const rolls = Array.isArray(props.rolls) ? props.rolls.slice().reverse() : [];
      if (!rolls.length) return h('p', { className: 'dt-empty' }, tr('rolls.empty'));
      return h('div', { className: 'dt-stack' },
        ...rolls.map((roll) => {
          const tone = roll.success === true ? 'dt-ok' : roll.success === false ? 'dt-no' : '';
          const verdict = roll.outcomeLabel || (roll.success === true
            ? (roll.critical ? tr('rolls.critical') : tr('rolls.success'))
            : roll.success === false
              ? (roll.fumble ? tr('rolls.fumble') : tr('rolls.failure'))
              : '');
          const mode = roll.mode === 'advantage' ? tr('rolls.adv') : roll.mode === 'disadvantage' ? tr('rolls.dis') : '';
          return h('div', { key: roll.id || roll.seq, className: 'dt-roll' },
            h('div', { className: `dt-roll-total ${tone}` }, text(roll.total)),
            h('div', null,
              h('div', { className: 'dt-roll-head' },
                h('strong', null, roll.actor || '—'),
                h('span', { className: 'dt-label' }, roll.label || ''),
                mode ? h(Badge, null, mode) : null,
                roll.dc !== null && roll.dc !== undefined ? h(Badge, null, `${tr('rolls.dc')} ${roll.dc}`) : null,
                verdict ? h(Badge, { tone: roll.success === true ? 'good' : 'bad' }, verdict) : null,
                roll.rerolledWithFate ? h(Badge, { tone: 'accent' }, '✨ 命运重投') : null,
              ),
              h('div', { className: 'dt-roll-detail' }, roll.formulaText || roll.detail || roll.expression || ''),
              h('div', { className: 'dt-log-meta' }, h('span', null, `#${roll.seq ?? '—'} · ${fmtTime(roll.time)}`)),
            ),
          );
        }),
      );
    }

    function StatusBadge(props) {
      const status = props.status || '';
      const tone = status === 'finished' ? 'good' : status === 'playing' ? 'accent' : 'warn';
      return h(Badge, { tone }, props.label || status || '—');
    }

    /* ---------------------------------------------------------------------- */
    /* 原生模型供应商选择与「关闭深度思考」配置组件                              */
    /* ---------------------------------------------------------------------- */

    function shortModelName(modelId) {
      if (!modelId || typeof modelId !== 'string') return '默认';
      const clean = modelId.trim();
      if (!clean) return '默认';
      const parts = clean.split('/');
      const tail = parts[parts.length - 1] || clean;
      return tail.length > 18 ? `${tail.slice(0, 17)}…` : tail;
    }

    function ModelConfigButton(props) {
      const { modelCfg, onClick } = props;
      const saved = (modelCfg && modelCfg.saved) || { providerId: '', modelId: '', thinkingMode: 'off' };
      const activeSession = (modelCfg && modelCfg.activeSession) || null;
      const defaultModel = (modelCfg && modelCfg.defaultModel) || null;
      const displayModel = saved.modelId
        || (activeSession && activeSession.currentModel)
        || (defaultModel && defaultModel.model)
        || '';
      const thinkBadge = saved.thinkingMode === 'off'
        ? '⚡关思考'
        : (saved.thinkingMode === 'on'
          ? `💭${saved.reasoningEffort && saved.reasoningEffort !== 'off' ? saved.reasoningEffort : '开思考'}`
          : '跟随对话');

      return h('button', {
        type: 'button',
        className: 'dt-btn dt-model-btn',
        'data-action': 'open-model-config',
        title: '配置跑团使用的 DSH 模型供应商与关闭深度思考（极速模式）',
        onClick,
      },
        h('span', null, `⚙ 模型配置 · ${shortModelName(displayModel)}`),
        h('span', { className: 'dt-model-btn-tag' }, thinkBadge),
      );
    }

    function ModelConfigModal(props) {
      const { open, modelCfg, busy, onClose, onRefresh, onSave, onImportConfig, onExportConfig } = props;
      const saved = (modelCfg && modelCfg.saved) || { providerId: '', modelId: '', thinkingMode: 'off' };
      const providers = (modelCfg && Array.isArray(modelCfg.providers)) ? modelCfg.providers : [];
      const activeSession = (modelCfg && modelCfg.activeSession) || null;
      const defaultModel = (modelCfg && modelCfg.defaultModel) || null;

      const [providerId, setProviderId] = useState(saved.providerId || '');
      const [modelId, setModelId] = useState(saved.modelId || '');
      const [thinkingMode, setThinkingMode] = useState(saved.thinkingMode || 'off');
      const [reasoningEffort, setReasoningEffort] = useState(saved.reasoningEffort || (saved.thinkingMode === 'off' ? 'off' : 'high'));
      const [showManual, setShowManual] = useState(false);
      const [showPasteImport, setShowPasteImport] = useState(false);
      const [pasteConfigText, setPasteConfigText] = useState('');
      const [importBusy, setImportBusy] = useState(false);
      const fileInputRef = React.useRef ? React.useRef(null) : { current: null };

      async function handleFileSelected(ev) {
        const file = ev && ev.target && ev.target.files && ev.target.files[0];
        if (!file || typeof onImportConfig !== 'function') return;
        setImportBusy(true);
        try {
          const textContent = await file.text();
          await onImportConfig(textContent, file.name || 'config.json');
        } finally {
          setImportBusy(false);
          if (ev && ev.target) ev.target.value = '';
        }
      }

      async function handlePasteImport() {
        if (!pasteConfigText.trim() || typeof onImportConfig !== 'function') return;
        setImportBusy(true);
        try {
          const ok = await onImportConfig(pasteConfigText.trim(), 'pasted-config.json');
          if (ok) {
            setPasteConfigText('');
            setShowPasteImport(false);
          }
        } finally {
          setImportBusy(false);
        }
      }

      useEffect(() => {
        if (!open) return;
        setProviderId(saved.providerId || '');
        setModelId(saved.modelId || '');
        setThinkingMode(saved.thinkingMode || 'off');
        setReasoningEffort(saved.reasoningEffort || (saved.thinkingMode === 'off' ? 'off' : 'high'));
      }, [open, saved.providerId, saved.modelId, saved.thinkingMode, saved.reasoningEffort]);

      useEffect(() => {
        if (!open || typeof window === 'undefined') return undefined;
        const onKey = (ev) => {
          if (ev && ev.key === 'Escape' && !busy) onClose();
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
      }, [open, busy, onClose]);

      if (!open) return null;

      const effectiveProvider = providerId || (activeSession && activeSession.currentProvider) || (defaultModel && defaultModel.provider) || '';
      const effectiveModel = modelId || (activeSession && activeSession.currentModel) || (defaultModel && defaultModel.model) || '';
      const matchedProv = providers.find((p) => p.id === effectiveProvider) || null;
      const matchedModel = matchedProv && Array.isArray(matchedProv.models)
        ? matchedProv.models.find((m) => m.id === effectiveModel) || null
        : null;
      const matchedEfforts = matchedModel && Array.isArray(matchedModel.efforts) ? matchedModel.efforts : [];
      const isNativeFastModel = Boolean(matchedModel && !matchedModel.supportsThinking && matchedEfforts.length === 0);
      const isPureReasonerConflict = Boolean(thinkingMode === 'off' && matchedModel && matchedModel.isReasoningOnly);

      function fmtCtx(n) {
        if (!n || !Number.isFinite(Number(n))) return '';
        const k = Math.round(Number(n) / 1024);
        return k >= 1 ? `${k}K` : String(n);
      }

      const effortLabels = {
        off: 'off（关闭思考 · 推荐极速）',
        low: 'low（轻量思考）',
        medium: 'medium（均衡思考）',
        high: 'high（深度思考）',
        max: 'max（极限推演）',
      };

      const currentDefaultHint = (activeSession && activeSession.currentProvider && activeSession.currentModel)
        ? `当前活跃对话：${activeSession.currentProvider} / ${activeSession.currentModel}`
        : (defaultModel && defaultModel.provider && defaultModel.model
          ? `DSH 默认模型：${defaultModel.provider} / ${defaultModel.model}`
          : '自动沿用当前打开的对话所选模型');

      const thinkingChoices = [
        {
          id: 'off',
          title: '关闭深度思考（推荐 · 点选后秒出下一拍）',
          desc: '每次点选选项、亲手掷骰确认、创团开场或联机汇总唤醒 AI GM 前，自动将思考档位设为 Off，大幅减少等待耗时。',
        },
        {
          id: 'on',
          title: '开启深度思考（适合复杂推演，响应较慢）',
          desc: '唤醒 AI GM 前启用深度思考推理，适合长线悬疑复盘或复杂战斗推演。',
        },
        {
          id: 'inherit',
          title: '跟随当前对话默认设置',
          desc: '不额外覆盖思考档位，保持你在 DSH 聊天输入框里当前的思考开关状态。',
        },
      ];

      return h('div', {
        className: 'dt-modal-backdrop',
        role: 'presentation',
        onClick: (ev) => {
          if (ev.target === ev.currentTarget && !busy) onClose();
        },
      },
        h('div', {
          className: 'dt-modal',
          role: 'dialog',
          'aria-modal': 'true',
          'aria-label': '跑团模型与思考配置',
        },
          h('div', { className: 'dt-modal-head' },
            h('div', null,
              h('div', { className: 'dt-kicker2' }, 'DSH 原生配置联动'),
              h('h2', { className: 'dt-h2', style: { margin: '2px 0 0' } }, '跑团模型与深度思考配置'),
            ),
            h('button', { type: 'button', className: 'dt-btn', disabled: busy, onClick: onClose }, '关闭'),
          ),

          h('div', { className: 'dt-modal-body' },
            h('section', null,
              h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '6px' } },
                h('span', { className: 'dt-kicker2' }, '一键上传导入 / 导出统一配置（dsh-trpg-config-v1 · cordis.patch.yml · 通用 JSON）'),
                h('div', { className: 'dt-toptools', style: { width: 'auto' } },
                  h('input', {
                    ref: fileInputRef,
                    type: 'file',
                    accept: '.json,.yml,.yaml,application/json,text/yaml,text/plain',
                    style: { display: 'none' },
                    onChange: handleFileSelected,
                  }),
                  h('button', {
                    type: 'button',
                    className: 'dt-btn dt-btn-xs dt-primary',
                    disabled: busy || importBusy,
                    onClick: () => {
                      if (fileInputRef && fileInputRef.current) fileInputRef.current.click();
                    },
                  }, importBusy ? '导入中……' : '📥 一键上传导入配置'),
                  h('button', {
                    type: 'button',
                    className: 'dt-btn dt-btn-xs',
                    disabled: busy || importBusy,
                    onClick: () => setShowPasteImport((v) => !v),
                  }, showPasteImport ? '收起粘贴框' : '📋 粘贴配置 JSON'),
                  typeof onExportConfig === 'function' ? h('button', {
                    type: 'button',
                    className: 'dt-btn dt-btn-xs',
                    disabled: busy || importBusy,
                    onClick: onExportConfig,
                  }, '📤 导出配置') : null,
                ),
              ),
              showPasteImport ? h('div', { className: 'dt-stat-editor', style: { marginBottom: '8px' } },
                h('textarea', {
                  className: 'dt-input dt-textarea',
                  rows: 4,
                  value: pasteConfigText,
                  placeholder: '粘贴 dsh-trpg-config-v1 JSON、{ "baseURL": "...", "apiKey": "...", "model": "..." } 或 cordis.patch.yml 内容……',
                  disabled: importBusy,
                  onChange: (e) => setPasteConfigText(e.target.value),
                }),
                h('div', { className: 'dt-toptools', style: { marginTop: '6px' } },
                  h('button', {
                    type: 'button',
                    className: 'dt-btn dt-btn-xs dt-primary',
                    disabled: importBusy || !pasteConfigText.trim(),
                    onClick: handlePasteImport,
                  }, importBusy ? '正在导入……' : '立即解析并导入'),
                ),
              ) : null,
            ),

            h('section', null,
              h('div', { className: 'dt-kicker2' }, '一、深度思考与 reasoningEffort 档位控制'),
              isNativeFastModel ? h('div', { className: 'dt-banner dt-banner-good', style: { margin: '6px 0' } },
                h('span', null, `✓ 当前模型「${matchedModel.label || matchedModel.id}」为原生非思考极速模型，无需关闭思考即可秒速响应！`),
              ) : null,
              matchedEfforts.length > 0 ? h('div', { className: 'dt-chip-row', style: { marginTop: '6px' } },
                ...matchedEfforts.map((ef) => {
                  const isOn = (ef === 'off' && thinkingMode === 'off') || (ef !== 'off' && thinkingMode === 'on' && reasoningEffort === ef);
                  return h('button', {
                    key: ef,
                    type: 'button',
                    className: `dt-chip${isOn ? ' dt-on' : ''}`,
                    disabled: busy,
                    onClick: () => {
                      setReasoningEffort(ef);
                      setThinkingMode(ef === 'off' || ef === 'none' ? 'off' : 'on');
                    },
                  }, effortLabels[ef] || ef);
                }),
                h('button', {
                  type: 'button',
                  className: `dt-chip${thinkingMode === 'inherit' ? ' dt-on' : ''}`,
                  disabled: busy,
                  onClick: () => {
                    setThinkingMode('inherit');
                    setReasoningEffort('');
                  },
                }, '跟随对话默认'),
              ) : h('div', { className: 'dt-think-list' },
                ...thinkingChoices.map((opt) => {
                  const active = thinkingMode === opt.id;
                  return h('button', {
                    key: opt.id,
                    type: 'button',
                    className: `dt-think-opt${active ? ' dt-on' : ''}`,
                    disabled: busy,
                    onClick: () => {
                      setThinkingMode(opt.id);
                      if (opt.id === 'off') setReasoningEffort('off');
                      else if (opt.id === 'on') setReasoningEffort('high');
                      else setReasoningEffort('');
                    },
                  },
                    h('span', { className: 'dt-check-box', 'aria-hidden': 'true' }, active ? '[✓]' : '[ ]'),
                    h('span', { style: { minWidth: 0 } },
                      h('strong', { style: { display: 'block' } }, opt.title),
                      h('span', { className: 'dt-label', style: { display: 'block', marginTop: '2px', lineHeight: 1.5 } }, opt.desc),
                    ),
                  );
                }),
              ),
              isPureReasonerConflict ? h('div', { className: 'dt-banner', role: 'status', style: { marginTop: '10px', marginBottom: 0 } },
                h('span', null, `提示：「${matchedModel.label || matchedModel.id}」是纯推理模型，本身不支持关闭思考。`),
                matchedModel.fastSiblingModelId ? h('button', {
                  type: 'button',
                  className: 'dt-btn dt-primary',
                  disabled: busy,
                  onClick: () => {
                    setProviderId(effectiveProvider);
                    setModelId(matchedModel.fastSiblingModelId);
                  },
                }, `一键切为非思考模型 (${matchedModel.fastSiblingModelId})`) : null,
              ) : null,
            ),

            h('section', null,
              h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '8px' } },
                h('span', { className: 'dt-kicker2' }, '二、模型供应商与模型选择（读取自 DSH 原生配置）'),
                h('div', { className: 'dt-toptools', style: { width: 'auto' } },
                  h('button', {
                    type: 'button',
                    className: 'dt-btn',
                    disabled: busy,
                    onClick: onRefresh,
                  }, '刷新配置'),
                  h('button', {
                    type: 'button',
                    className: 'dt-btn',
                    disabled: busy,
                    onClick: () => setShowManual((v) => !v),
                  }, showManual ? '收起手动输入' : '手动指定 ID'),
                ),
              ),

              h('div', { className: 'dt-stack', style: { gap: '10px' } },
                h('div', { className: 'dt-model-group' },
                  h('button', {
                    type: 'button',
                    className: `dt-model-item${(!providerId && !modelId) ? ' dt-on' : ''}`,
                    disabled: busy,
                    onClick: () => {
                      setProviderId('');
                      setModelId('');
                    },
                  },
                    h('span', { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
                      h('span', { className: 'dt-check-box' }, (!providerId && !modelId) ? '[✓]' : '[ ]'),
                      h('span', null,
                        h('span', { style: { display: 'block' } }, '跟随当前对话默认模型'),
                        h('span', { className: 'dt-label' }, currentDefaultHint),
                      ),
                    ),
                    h(Badge, { tone: 'accent' }, '自动跟随'),
                  ),
                ),

                ...(providers.length > 0
                  ? providers.map((prov) => h('div', { key: prov.id, className: 'dt-model-group' },
                    h('div', { className: 'dt-model-group-head' },
                      h('strong', { style: { color: 'var(--dsw-alias-label-primary)' } }, `${prov.label || prov.id}`),
                      h('span', null, `路由 ID: ${prov.id} · ${(prov.models || []).length} 个模型`),
                    ),
                    ...(Array.isArray(prov.models) && prov.models.length > 0
                      ? prov.models.map((m) => {
                        const picked = providerId === prov.id && modelId === m.id;
                        return h('button', {
                          key: `${prov.id}/${m.id}`,
                          type: 'button',
                          className: `dt-model-item${picked ? ' dt-on' : ''}`,
                          disabled: busy,
                          onClick: () => {
                            setProviderId(prov.id);
                            setModelId(m.id);
                          },
                        },
                          h('span', { style: { display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 } },
                            h('span', { className: 'dt-check-box' }, picked ? '[✓]' : '[ ]'),
                            h('span', { style: { minWidth: 0 } },
                              h('span', { style: { display: 'block' } }, m.label || m.id),
                              m.label && m.label !== m.id ? h('span', { className: 'dt-label' }, m.id) : null,
                            ),
                          ),
                          h('span', { style: { display: 'flex', gap: '4px', flexWrap: 'wrap' } },
                            m.contextWindow ? h(Badge, null, `CTX ${fmtCtx(m.contextWindow)}`) : null,
                            m.maxTokens ? h(Badge, null, `输出 ${fmtCtx(m.maxTokens)}`) : null,
                            Array.isArray(m.input) && m.input.includes('image') ? h(Badge, { tone: 'accent' }, '图文') : null,
                            m.isReasoningOnly
                              ? h(Badge, { tone: 'warn' }, '纯推理')
                              : (Array.isArray(m.efforts) && m.efforts.length > 0
                                ? h(Badge, { tone: 'good' }, `档位:${m.efforts.join('/')}`)
                                : h(Badge, { tone: 'good' }, '⚡原生极速')),
                          ),
                        );
                      })
                      : [h('div', { key: 'empty', className: 'dt-label', style: { padding: '10px 12px' } }, '该供应商暂未列出模型，可用「手动指定 ID」填写。')]),
                  ))
                  : [h('div', { key: 'no-prov', className: 'dt-label' }, '暂未读取到额外供应商列表，将自动使用当前对话默认模型，或点击右上「手动指定 ID」填写。')]),
              ),

              showManual ? h('div', { className: 'dt-stat-editor', style: { marginTop: '10px' } },
                h('div', { className: 'dt-field-row' },
                  h('label', { className: 'dt-field' },
                    h('span', { className: 'dt-label' }, 'Provider 路由 ID'),
                    h('input', {
                      type: 'text',
                      className: 'dt-input',
                      value: providerId,
                      placeholder: '例如 deepseek 或自定义网关 id',
                      disabled: busy,
                      onChange: (e) => setProviderId(e.target.value),
                    }),
                  ),
                  h('label', { className: 'dt-field' },
                    h('span', { className: 'dt-label' }, 'Model 模型 ID'),
                    h('input', {
                      type: 'text',
                      className: 'dt-input',
                      value: modelId,
                      placeholder: '例如 deepseek-v4.1-flash-1214',
                      disabled: busy,
                      onChange: (e) => setModelId(e.target.value),
                    }),
                  ),
                ),
              ) : null,
            ),
          ),

          h('div', { className: 'dt-modal-foot' },
            h('div', { className: 'dt-meta' },
              activeSession && activeSession.sessionId
                ? h(Badge, { tone: activeSession.applied ? 'good' : 'accent' },
                  activeSession.applied ? '已同步至当前对话会话' : '保存后立即同步至当前对话会话')
                : h(Badge, { tone: 'warn' }, '将在下次跑团点选或开场时自动生效'),
            ),
            h('div', { className: 'dt-toptools', style: { width: 'auto' } },
              h('button', { type: 'button', className: 'dt-btn', disabled: busy, onClick: onClose }, '取消'),
              h('button', {
                type: 'button',
                className: 'dt-btn dt-primary',
                disabled: busy,
                onClick: () => onSave({
                  providerId: providerId.trim(),
                  modelId: modelId.trim(),
                  thinkingMode,
                  reasoningEffort: thinkingMode === 'inherit' ? '' : (reasoningEffort || (thinkingMode === 'off' ? 'off' : 'high')),
                }),
              }, busy ? '正在保存……' : '保存并应用'),
            ),
          ),
        ),
      );
    }

    /* ---------------------------------------------------------------------- */
    /* 外观自定义弹窗 (AppearanceModal) 与 速通积分排行榜弹窗 (ScoreboardModal) */
    /* ---------------------------------------------------------------------- */

    function AppearanceModal(props) {
      const { open, appearance, onChange, onClose } = props;
      if (!open) return null;
      const app = appearance || DEFAULT_APPEARANCE;

      function update(patch) {
        const next = { ...app, ...patch };
        if (next.fontFamily === 'maple-mono') ensureFontFaceRules();
        saveAppearance(next);
        onChange(next);
        if (typeof props.onToast === 'function') {
          props.onToast(`🎨 外观已更新（${next.fontSize}px · 通透 ${next.cardAlpha}%）`);
        }
      }

      return h('div', {
        className: 'dt-modal-backdrop',
        role: 'presentation',
        onClick: (ev) => { if (ev.target === ev.currentTarget) onClose(); },
      },
        h('div', { className: 'dt-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': '界面外观与背景通透度设置' },
          h('div', { className: 'dt-modal-head' },
            h('div', null,
              h('div', { className: 'dt-kicker2' }, '视觉与排版定制（实时预览并自动保存）'),
              h('h2', { className: 'dt-h2', style: { margin: '2px 0 0' } }, '🎨 字体字号、密度与星空毛玻璃背景'),
            ),
            h('button', { type: 'button', className: 'dt-btn', onClick: onClose }, '关闭'),
          ),
          h('div', { className: 'dt-modal-body' },
            h('section', null,
              h('div', { className: 'dt-kicker2' }, `一、全局字号（当前 ${app.fontSize}px · 默认 13px 贴合宿主侧栏）`),
              h('div', { className: 'dt-slider-row' },
                h('span', { className: 'dt-label' }, '11px'),
                h('input', {
                  type: 'range',
                  min: 11,
                  max: 20,
                  value: app.fontSize,
                  onChange: (e) => update({ fontSize: Number(e.target.value) || 13 }),
                }),
                h('span', { className: 'dt-label' }, '20px'),
              ),
              h('div', { className: 'dt-chip-row' },
                ...[[12, '紧凑 12px'], [13, '标准 13px [默认]'], [15, '适中 15px'], [17, '大字 17px']].map(([sz, lb]) => h('button', {
                  key: sz,
                  type: 'button',
                  className: `dt-chip${app.fontSize === sz ? ' dt-on' : ''}`,
                  onClick: () => update({ fontSize: sz }),
                }, lb)),
              ),
            ),
            h('section', null,
              h('div', { className: 'dt-kicker2' }, '二、字体风格切换'),
              h('div', { className: 'dt-chip-row' },
                ...Object.entries(FONT_FAMILIES).map(([fk, fv]) => h('button', {
                  key: fk,
                  type: 'button',
                  className: `dt-chip${app.fontFamily === fk ? ' dt-on' : ''}`,
                  onClick: () => update({ fontFamily: fk }),
                }, fv.label)),
              ),
            ),
            h('section', null,
              h('div', { className: 'dt-kicker2' }, '三、排版信息密度'),
              h('div', { className: 'dt-chip-row' },
                ...[['compact', '紧凑高密度 (默认)'], ['balanced', '标准均衡'], ['relaxed', '宽松舒展']].map(([dk, dl]) => h('button', {
                  key: dk,
                  type: 'button',
                  className: `dt-chip${app.density === dk ? ' dt-on' : ''}`,
                  onClick: () => update({ density: dk }),
                }, dl)),
              ),
            ),
            h('section', null,
              h('div', { className: 'dt-kicker2' }, `四、背景主题与卡片通透度（当前不透明度 ${app.cardAlpha}%）`),
              h('div', { className: 'dt-chip-row' },
                ...Object.entries(BG_THEMES).map(([tk, tv]) => h('button', {
                  key: tk,
                  type: 'button',
                  className: `dt-chip${app.bgTheme === tk ? ' dt-on' : ''}`,
                  onClick: () => update({ bgTheme: tk }),
                }, tv.label)),
              ),
              h('div', { className: 'dt-slider-row' },
                h('span', { className: 'dt-label' }, '通透 30%'),
                h('input', {
                  type: 'range',
                  min: 30,
                  max: 98,
                  value: app.cardAlpha,
                  onChange: (e) => update({ cardAlpha: Number(e.target.value) || 68 }),
                }),
                h('span', { className: 'dt-label' }, '实色 98%'),
              ),
              h('label', { className: 'dt-check-row' },
                h('input', {
                  type: 'checkbox',
                  checked: app.glassBlur !== false,
                  onChange: (e) => update({ glassBlur: e.target.checked }),
                }),
                h('span', null, '开启毛玻璃模糊滤镜（透出星空极光背景）'),
              ),
            ),
          ),
          h('div', { className: 'dt-modal-foot' },
            h('button', {
              type: 'button',
              className: 'dt-btn',
              onClick: () => update({ ...DEFAULT_APPEARANCE }),
            }, '恢复默认 (13px 星空毛玻璃)'),
            h('button', { type: 'button', className: 'dt-btn dt-primary', onClick: onClose }, '完成'),
          ),
        ),
      );
    }

    function ScoreboardModal(props) {
      const { open, scoreboard, onClose } = props;
      if (!open) return null;
      const rankings = scoreboard && Array.isArray(scoreboard.rankings) ? scoreboard.rankings : [];
      return h('div', {
        className: 'dt-modal-backdrop',
        role: 'presentation',
        onClick: (ev) => { if (ev.target === ev.currentTarget) onClose(); },
      },
        h('div', { className: 'dt-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': '战绩综合评分排行榜' },
          h('div', { className: 'dt-modal-head' },
            h('div', null,
              h('div', { className: 'dt-kicker2' }, '跑团战绩综合评估（资产 · 存活 · 等级技能 · 线索奇物 · 节点加成）'),
              h('h2', { className: 'dt-h2', style: { margin: '2px 0 0' } }, '🏆 完赛综合评分与第 1 / 第 2 / 第 3 名排行榜'),
            ),
            h('button', { type: 'button', className: 'dt-btn', onClick: onClose }, '关闭'),
          ),
          h('div', { className: 'dt-modal-body' },
            rankings.length > 0 ? h('div', { className: 'dt-stack' },
              ...rankings.map((row) => h('div', { key: row.actorId || row.name, className: 'dt-mp-roomrow' },
                h('div', null,
                  h('div', { style: { display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' } },
                    h('strong', { style: { fontSize: '1.15em' } }, `${row.medal || `#${row.rank}`} ${row.name}`),
                    h(Badge, { tone: 'accent' }, `评级 ${row.grade || 'A'}`),
                    row.titleBadge ? h(Badge, null, row.titleBadge) : null,
                  ),
                  row.breakdown ? h('div', { className: 'dt-label', style: { marginTop: '3px' } },
                    `资产 ${row.breakdown.goldScore} · 存活健康 ${row.breakdown.hpScore} · 等级技能 ${row.breakdown.levelSkillScore} · 线索奇物 ${row.breakdown.lootClueScore} · 节点加成 ${row.breakdown.stageBonus}`) : null,
                ),
                h('strong', { style: { fontSize: '1.25em', color: 'var(--dsw-alias-brand-primary)' } }, `${row.totalScore} 分`),
              )),
            ) : h('p', { className: 'dt-empty' }, '暂无可排行的参赛角色记录。'),
          ),
          h('div', { className: 'dt-modal-foot' },
            h('span', { className: 'dt-label' }, '可在「导演配置」随时切换速通短局或无限章节模式'),
            h('button', { type: 'button', className: 'dt-btn dt-primary', onClick: onClose }, '关闭排行榜'),
          ),
        ),
      );
    }

    /* ---------------------------------------------------------------------- */
    /* v2.3.0 活态世界 NPC 支线与易物看板 (NpcBoardPanel)                        */
    /* ---------------------------------------------------------------------- */

    function NpcBoardPanel(props) {
      const { state, viewMode, directorToken, onStateUpdate, onShowToast } = props;
      const npcs = state && Array.isArray(state.npcs) ? state.npcs : [];
      const wm = (state && state.worldMap) || null;
      const currentLocId = wm && wm.currentLocationId ? wm.currentLocationId : '';
      const locations = (wm && Array.isArray(wm.locations)) ? wm.locations : [];
      const locNameById = {};
      for (const l of locations) {
        if (l && l.id) locNameById[l.id] = l.name || l.id;
      }

      const [onlyHere, setOnlyHere] = useState(false);
      const [busyNpcId, setBusyNpcId] = useState('');
      const [lastReply, setLastReply] = useState(null);

      const visibleNpcs = onlyHere && currentLocId
        ? npcs.filter((n) => n && n.locationId === currentLocId)
        : npcs;

      async function interactNpc(npcId, payload) {
        if (!npcId || busyNpcId) return;
        setBusyNpcId(npcId);
        try {
          const res = await fetch(NPCS_ENDPOINT, {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
              'content-type': 'application/json',
              'x-dsh-trpg-action': 'npc-action',
              ...(directorToken ? { 'x-dsh-trpg-director-token': directorToken } : {}),
            },
            body: JSON.stringify({ subAction: 'interact', npcId, ...payload }),
          });
          let data = null;
          try { data = await res.json(); } catch (_e) { data = null; }
          if (!res.ok) throw new Error((data && (data.message || data.error)) || `HTTP ${res.status}`);
          if (data && data.state && typeof onStateUpdate === 'function') onStateUpdate(data.state);
          if (data && data.summary) {
            setLastReply({ npcId, summary: data.summary, followupPrompt: data.result && data.result.followupPrompt });
            if (typeof onShowToast === 'function') onShowToast(data.summary);
          }
        } catch (err) {
          if (typeof onShowToast === 'function') onShowToast(err && err.message ? err.message : 'NPC 互动失败');
        } finally {
          setBusyNpcId('');
        }
      }

      return h('div', { className: 'dt-stack' },
        h('section', { className: 'dt-card' },
          h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' } },
            h('div', null,
              h('div', { className: 'dt-kicker2' }, '活态世界 NPC 档案 · 自由支线与易物（绝不强推主线）'),
              h('h2', { className: 'dt-h2', style: { margin: '2px 0 0' } }, `🧑‍🤝‍🧑 世界 NPC 看板（共 ${npcs.length} 位）`),
            ),
            h('div', { className: 'dt-toptools', style: { width: 'auto' } },
              currentLocId ? h('button', {
                type: 'button',
                className: `dt-btn dt-btn-xs${onlyHere ? ' dt-primary' : ''}`,
                onClick: () => setOnlyHere((v) => !v),
              }, onlyHere ? `📍 仅看当前地点：${locNameById[currentLocId] || currentLocId}` : '🌍 显示全图 NPC') : null,
            ),
          ),
          lastReply ? h('div', { className: 'dt-banner dt-banner-good', style: { marginTop: '8px', marginBottom: 0 } },
            h('span', null, lastReply.summary),
          ) : null,
        ),
        visibleNpcs.length === 0
          ? h('p', { className: 'dt-empty' }, onlyHere ? '当前地点暂时没有常驻 NPC，可切回「显示全图 NPC」查看其他地点。' : '当前跑团尚未登记活态世界 NPC。')
          : h('div', { className: 'dt-cols' },
            ...visibleNpcs.map((npc) => {
              const funcs = Array.isArray(npc.functions) ? npc.functions : ['chat'];
              const barters = Array.isArray(npc.barterOffers) ? npc.barterOffers : [];
              const quests = Array.isArray(npc.sideQuests) ? npc.sideQuests : [];
              const knownInfo = Array.isArray(npc.knownInfo) ? npc.knownInfo : [];
              const isBusy = busyNpcId === npc.id;
              const locLabel = (npc.locationId && locNameById[npc.locationId]) || npc.locationName || npc.locationId || '游走各处';
              const percAttrs = npc.perceivedAttributes || (viewMode === 'director' ? npc.trueAttributes : null);
              const percAbils = npc.perceivedAbilities || (viewMode === 'director' ? npc.trueAbilities : null);
              return h('article', { key: npc.id || npc.name, className: 'dt-card' },
                h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px' } },
                  h('div', { style: { display: 'flex', gap: '6px', alignItems: 'baseline', flexWrap: 'wrap' } },
                    h('h3', { className: 'dt-h3', style: { margin: 0 } }, npc.name || npc.id),
                    npc.title ? h('span', { className: 'dt-label' }, npc.title) : null,
                  ),
                  h('div', { className: 'dt-tags', style: { margin: 0 } },
                    h(Badge, { tone: 'accent' }, `📍 ${locLabel}`),
                    npc.relationship && npc.relationship.impressionTag
                      ? h(Badge, null, npc.relationship.impressionTag)
                      : null,
                  ),
                ),
                npc.bio ? h('p', { className: 'dt-p', style: { marginTop: '6px', marginBottom: '6px' } }, npc.bio) : null,
                knownInfo.length > 0 ? h('div', { style: { marginTop: '6px' } },
                  h('div', { className: 'dt-kicker2' }, '📋 已知情报'),
                  ...knownInfo.map((info, i) => h('div', { key: `ki-${i}`, className: 'dt-label', style: { lineHeight: 1.55 } }, `· ${info}`)),
                ) : null,
                (percAttrs && Object.keys(percAttrs).length > 0) || (Array.isArray(percAbils) && percAbils.length > 0) ? h('div', { style: { marginTop: '6px' } },
                  h('div', { className: 'dt-kicker2' }, viewMode === 'director' ? '🔓 真实属性与能力（导演视角）' : '🎭 感知到的实力与能力'),
                  percAttrs && Object.keys(percAttrs).length > 0
                    ? h('div', { className: 'dt-label' }, Object.entries(percAttrs).map(([k, v]) => `${k} ${v}`).join(' · '))
                    : null,
                  Array.isArray(percAbils) && percAbils.length > 0
                    ? h('div', { className: 'dt-tags', style: { marginTop: '4px' } },
                      ...percAbils.map((ab, i) => h(Badge, { key: `ab-${i}` }, typeof ab === 'string' ? ab : (ab.name || ''))))
                    : null,
                ) : h('div', { className: 'dt-label', style: { marginTop: '4px' } }, '🎭 实力与底细：未知（?? · 可通过闲聊/切磋或打听了解）'),

                /* 一键非主线互动栏 */
                h('div', { className: 'dt-toptools', style: { marginTop: '10px' } },
                  h('button', {
                    type: 'button',
                    className: 'dt-btn dt-btn-xs dt-primary',
                    disabled: isBusy,
                    onClick: () => interactNpc(npc.id, { actionType: 'chat' }),
                  }, '💬 闲聊（不推主线）'),
                  funcs.includes('intel') ? h('button', {
                    type: 'button',
                    className: 'dt-btn dt-btn-xs',
                    disabled: isBusy,
                    onClick: () => interactNpc(npc.id, { actionType: 'intel' }),
                  }, '🔍 打听情报') : null,
                  funcs.includes('spar') ? h('button', {
                    type: 'button',
                    className: 'dt-btn dt-btn-xs',
                    disabled: isBusy,
                    onClick: () => interactNpc(npc.id, { actionType: 'spar' }),
                  }, '⚔️ 点到为止切磋') : null,
                ),

                /* 易物 / 交换物品 */
                barters.length > 0 ? h('div', { style: { marginTop: '10px' } },
                  h('div', { className: 'dt-kicker2', style: { marginBottom: '4px' } }, '🛒 交换物品 / 易物交易'),
                  h('div', { className: 'dt-stack', style: { gap: '5px' } },
                    ...barters.map((offer) => h('div', { key: offer.id || offer.label, className: 'dt-mp-roomrow', style: { padding: '6px 8px' } },
                      h('div', null,
                        h('strong', null, offer.label || '特色交换'),
                        h('div', { className: 'dt-label' },
                          [offer.costGold ? `需 ${offer.costGold} 货币` : '', offer.needItem ? `需物品：${offer.needItem}` : '', offer.rewardText ? `→ ${offer.rewardText}` : ''].filter(Boolean).join(' · ')),
                      ),
                      h('button', {
                        type: 'button',
                        className: 'dt-btn dt-btn-xs',
                        disabled: isBusy,
                        onClick: () => interactNpc(npc.id, { actionType: 'barter', offerId: offer.id }),
                      }, '🛒 交换'),
                    )),
                  ),
                ) : null,

                /* 独立支线委托 */
                quests.length > 0 ? h('div', { style: { marginTop: '10px' } },
                  h('div', { className: 'dt-kicker2', style: { marginBottom: '4px' } }, '📜 非主线支线委托'),
                  h('div', { className: 'dt-stack', style: { gap: '5px' } },
                    ...quests.map((q) => h('div', { key: q.id || q.title, className: 'dt-mp-roomrow', style: { padding: '6px 8px' } },
                      h('div', null,
                        h('div', { style: { display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' } },
                          h('strong', null, q.title),
                          h(Badge, { tone: q.status === 'done' ? 'good' : (q.status === 'active' ? 'accent' : 'warn') },
                            q.status === 'done' ? '已完成' : (q.status === 'active' ? '进行中' : '可接取')),
                        ),
                        q.desc ? h('div', { className: 'dt-label', style: { marginTop: '2px' } }, q.desc) : null,
                        q.reward ? h('div', { className: 'dt-label' }, `报酬：${q.reward}`) : null,
                      ),
                      q.status !== 'done' ? h('button', {
                        type: 'button',
                        className: 'dt-btn dt-btn-xs dt-primary',
                        disabled: isBusy,
                        onClick: () => interactNpc(npc.id, { actionType: 'side_quest', questId: q.id, complete: q.status === 'active' }),
                      }, q.status === 'active' ? '✅ 交付支线' : '📜 接取支线') : null,
                    )),
                  ),
                ) : null,
              );
            }),
          ),
      );
    }

    function DirectorPinModal(props) {
      const { open, defaultPinHint, busy, error, onSubmit, onClose } = props;
      const [pinInput, setPinInput] = useState('');
      const [localErr, setLocalErr] = useState('');

      useEffect(() => {
        if (open) {
          setPinInput('');
          setLocalErr('');
        }
      }, [open]);

      if (!open) return null;

      function handleConfirm(ev) {
        if (ev && typeof ev.preventDefault === 'function') ev.preventDefault();
        if (busy) return;
        const cleanPin = String(pinInput || '').trim();
        if (!cleanPin) {
          setLocalErr('请先输入导演模式密码（默认 trpg2026）。');
          return;
        }
        setLocalErr('');
        onSubmit(cleanPin);
      }

      const displayError = localErr || error;

      return h('div', {
        className: 'dt-modal-backdrop',
        role: 'presentation',
        onClick: (ev) => { if (ev.target === ev.currentTarget && !busy) onClose(); },
      },
        h('form', {
          className: 'dt-modal',
          role: 'dialog',
          'aria-modal': 'true',
          'aria-label': '解锁导演模式',
          onSubmit: handleConfirm,
        },
          h('div', { className: 'dt-modal-head' },
            h('div', null,
              h('div', { className: 'dt-kicker2' }, '全知视角权限验证（默认严格游玩模式防止剧透）'),
              h('h2', { className: 'dt-h2', style: { margin: '2px 0 0' } }, '🔒 解锁导演模式'),
            ),
            h('button', { type: 'button', className: 'dt-btn', disabled: busy, onClick: onClose }, '关闭'),
          ),
          h('div', { className: 'dt-modal-body' },
            h('p', { className: 'dt-label', style: { lineHeight: 1.6 } },
              '进入导演模式后，可查看所有角色的真实属性、全员个人商店、隐藏词条与底牌档案真相，并修改导演模式密码。'),
            h('label', { className: 'dt-field' },
              h('span', { className: 'dt-label' }, defaultPinHint || '默认密码 trpg2026（可在导演模式修改）'),
              h('input', {
                type: 'password',
                className: 'dt-input',
                autoFocus: true,
                autoComplete: 'current-password',
                value: pinInput,
                placeholder: '请输入导演模式 PIN 密码（默认 trpg2026）',
                disabled: busy,
                onChange: (e) => { setPinInput(e.target.value); if (localErr) setLocalErr(''); },
              }),
            ),
            displayError ? h('div', { className: 'dt-banner', role: 'alert', style: { borderColor: 'var(--dsw-alias-state-error-primary, #ef4444)', color: 'var(--dsw-alias-state-error-primary, #ef4444)' } }, `❌ ${displayError}`) : null,
          ),
          h('div', { className: 'dt-modal-foot' },
            h('button', { type: 'button', className: 'dt-btn', disabled: busy, onClick: onClose }, '保持游玩模式'),
            h('button', {
              type: 'submit',
              'data-action': 'director-pin-confirm',
              className: 'dt-btn dt-primary',
              disabled: busy,
            }, busy ? '校验中……' : '🔓 确认解锁'),
          ),
        ),
      );
    }

    function UpdateModal(props) {
      const { open, updateInfo, checking, applying, result, error, onCheck, onApply, onClose } = props;
      if (!open) return null;
      return h('div', {
        className: 'dt-modal-backdrop',
        role: 'presentation',
        onClick: (ev) => { if (ev.target === ev.currentTarget) onClose(); },
      },
        h('div', { className: 'dt-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'GitHub 一键在线更新' },
          h('div', { className: 'dt-modal-head' },
            h('div', null,
              h('div', { className: 'dt-kicker2' }, 'GitHub Releases 官方发布源 · SHA-256 校验 · DSH 原生 CLI 覆盖升级'),
              h('h2', { className: 'dt-h2', style: { margin: '2px 0 0' } }, '🔄 跑团台插件一键在线更新'),
            ),
            h('button', { type: 'button', className: 'dt-btn', onClick: onClose }, '关闭'),
          ),
          h('div', { className: 'dt-modal-body' },
            updateInfo ? h('div', { className: 'dt-stack' },
              h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' } },
                h(Badge, null, `当前版本 v${updateInfo.currentVersion}`),
                h(Badge, { tone: updateInfo.hasUpdate ? 'good' : 'accent' },
                  updateInfo.hasUpdate ? `🎉 发现新版 v${updateInfo.latestVersion}` : `✅ 已是最新 v${updateInfo.latestVersion}`),
                updateInfo.assets && updateInfo.assets.checksums ? h(Badge, { tone: 'good' }, '🛡 SHA256SUMS 校验就绪') : null,
              ),
              updateInfo.releaseUrl ? h('div', { className: 'dt-label' }, `发布页：${updateInfo.releaseUrl}`) : null,
              updateInfo.releaseNotes ? h('pre', {
                style: {
                  whiteSpace: 'pre-wrap',
                  maxHeight: '220px',
                  overflow: 'auto',
                  padding: '10px',
                  borderRadius: '8px',
                  background: 'var(--dsw-alias-bg-base)',
                  border: '1px solid var(--dsw-alias-border-l1)',
                  fontSize: '0.92em',
                },
              }, updateInfo.releaseNotes) : null,
            ) : h('p', { className: 'dt-label' }, checking ? '正在查询 GitHub Releases 最新版本……' : '点击下方按钮检查最新版本。'),
            error ? h('div', { className: 'dt-banner', role: 'alert' }, error) : null,
            result ? h('div', { className: 'dt-banner dt-banner-good' },
              h('span', null, result.message || `已升级至 v${result.upgradedTo}，请完全退出 DSH（含系统托盘）后重开！`),
            ) : null,
          ),
          h('div', { className: 'dt-modal-foot' },
            h('button', { type: 'button', className: 'dt-btn', disabled: checking || applying, onClick: onCheck }, checking ? '检查中……' : '重新检查'),
            updateInfo && updateInfo.assets && updateInfo.assets.plugin ? h('button', {
              type: 'button',
              className: 'dt-btn dt-primary',
              disabled: checking || applying,
              onClick: onApply,
            }, applying ? '正在下载校验并执行 DSH 升级……' : (updateInfo.hasUpdate ? `⚡ 一键升级至 v${updateInfo.latestVersion}` : `覆盖重装 v${updateInfo.latestVersion}`)) : null,
          ),
        ),
      );
    }

    function AwayDigestModal(props) {
      const { digest, busy, onConfirm } = props;
      if (!digest) return null;
      const entries = Array.isArray(digest.entries) ? digest.entries : (Array.isArray(digest) ? digest : []);
      if (entries.length === 0 && !digest.summary) return null;
      return h('div', { className: 'dt-modal-backdrop', role: 'presentation' },
        h('div', { className: 'dt-modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': '离房期间保守 AI 托管摘要' },
          h('div', { className: 'dt-modal-head' },
            h('div', null,
              h('div', { className: 'dt-kicker2' }, '欢迎重返联机跑团房间！'),
              h('h2', { className: 'dt-h2', style: { margin: '2px 0 0' } }, '📋 你离开期间的剧情推进与保守 AI 托管报告'),
            ),
          ),
          h('div', { className: 'dt-modal-body' },
            digest.summary ? h('p', { className: 'dt-p' }, digest.summary) : null,
            entries.length > 0 ? h('div', { className: 'dt-stack' },
              ...entries.map((item, idx) => h('div', { key: `ad-${idx}`, className: 'dt-mp-roomrow' },
                h('div', null,
                  h('strong', null, item.sceneTitle || `推进节点 #${idx + 1}`),
                  item.summary ? h('div', { className: 'dt-label', style: { marginTop: '3px' } }, `队伍动向：${item.summary}`) : null,
                  item.actorAction ? h('div', { className: 'dt-label' }, `🛡 保守托管行动：${item.actorAction}`) : null,
                  item.stateDelta ? h('div', { className: 'dt-label' }, `状态变化：${item.stateDelta}`) : null,
                ),
              )),
            ) : null,
          ),
          h('div', { className: 'dt-modal-foot' },
            h('button', {
              type: 'button',
              className: 'dt-btn dt-primary',
              disabled: busy,
              onClick: onConfirm,
            }, busy ? '接管中……' : '🤝 确认摘要并重新接管角色'),
          ),
        ),
      );
    }

    /* ---------------------------------------------------------------------- */
    /* 主页面 (Page)                                                            */
    /* ---------------------------------------------------------------------- */

    function Page() {
      const [state, setState] = useState(null);
      const [presets, setPresets] = useState([]);
      const [mpStatus, setMpStatus] = useState(null);
      const [appearance, setAppearance] = useState(loadAppearance);
      const [appearanceOpen, setAppearanceOpen] = useState(false);
      const [scoreboardData, setScoreboardData] = useState(null);
      const [scoreboardOpen, setScoreboardOpen] = useState(false);
      const [confirmDeleteActive, setConfirmDeleteActive] = useState(false);
      const [renameOpen, setRenameOpen] = useState(false);
      const [renameTitle, setRenameTitle] = useState('');
      const [renameEpisode, setRenameEpisode] = useState('');
      const [modelCfg, setModelCfg] = useState({
        saved: { providerId: '', modelId: '', thinkingMode: 'off', reasoningEffort: 'off' },
        activeSession: null,
        defaultModel: null,
        providers: [],
      });
      const [modelModalOpen, setModelModalOpen] = useState(false);
      const [modelBusy, setModelBusy] = useState(false);
      const [viewMode, setViewMode] = useState('player');
      const [directorToken, setDirectorToken] = useState('');
      const [directorModalOpen, setDirectorModalOpen] = useState(false);
      const [directorAuthBusy, setDirectorAuthBusy] = useState(false);
      const [directorAuthErr, setDirectorAuthErr] = useState('');
      const [updateModalOpen, setUpdateModalOpen] = useState(false);
      const [updateInfo, setUpdateInfo] = useState(null);
      const [updateChecking, setUpdateChecking] = useState(false);
      const [updateApplying, setUpdateApplying] = useState(false);
      const [updateResult, setUpdateResult] = useState(null);
      const [updateErr, setUpdateErr] = useState('');
      const [awayDigestBusy, setAwayDigestBusy] = useState(false);
      const [error, setError] = useState('');
      const [loading, setLoading] = useState(true);
      const [tab, setTab] = useState('overview');
      const [nonce, setNonce] = useState(0);
      const [refreshMpRoomsFlag, setRefreshMpRoomsFlag] = useState(false);
      const [copyMsg, setCopyMsg] = useState(null);
      const [sending, setSending] = useState(null);
      const [choiceError, setChoiceError] = useState('');
      const [draft, setDraft] = useState({ selected: [], custom: '' });
      const [wiz, setWiz] = useState(createInitialWizardState);
      const [pendingOpeningPrompt, setPendingOpeningPrompt] = useState('');
      const [wakeSkippedNotice, setWakeSkippedNotice] = useState(false);
      const [desk, setDesk] = useState({
        campaigns: [],
        creating: false,
        busy: false,
        error: '',
        notice: '',
      });

      const showToast = useCallback((msgText) => {
        setCopyMsg({ text: msgText });
      }, []);

      const triggerRefresh = useCallback((alsoRefreshMpRooms) => {
        if (alsoRefreshMpRooms) setRefreshMpRoomsFlag(true);
        setNonce((x) => x + 1);
      }, []);

      useEffect(() => {
        fetch(PRESETS_ENDPOINT, { cache: 'no-store', credentials: 'same-origin' })
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => {
            if (d && Array.isArray(d.presets)) setPresets(d.presets);
          })
          .catch(() => {});
        fetch(UPDATE_CHECK_ENDPOINT, { cache: 'no-store', credentials: 'same-origin' })
          .then((r) => (r.ok ? r.json() : null))
          .then((d) => {
            if (d && d.ok) setUpdateInfo(d);
          })
          .catch(() => {});
      }, []);

      async function checkForPluginUpdate() {
        setUpdateChecking(true);
        setUpdateErr('');
        try {
          const res = await fetch(UPDATE_CHECK_ENDPOINT, { cache: 'no-store', credentials: 'same-origin' });
          let data = null;
          try { data = await res.json(); } catch (_e) { data = null; }
          if (!res.ok) throw new Error((data && (data.message || data.error)) || `HTTP ${res.status}`);
          setUpdateInfo(data);
          if (data && data.hasUpdate) showToast(`🎉 发现新版跑团台 v${data.latestVersion}！`);
          else showToast(`✅ 当前已是最新版本 v${(data && data.currentVersion) || ''}`);
        } catch (err) {
          setUpdateErr(err && err.message ? err.message : '检查更新失败');
        } finally {
          setUpdateChecking(false);
        }
      }

      async function runPluginUpdate() {
        if (updateApplying) return;
        setUpdateApplying(true);
        setUpdateErr('');
        setUpdateResult(null);
        try {
          const res = await fetch(UPDATE_APPLY_ENDPOINT, {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
              'content-type': 'application/json',
              'x-dsh-trpg-action': 'apply-update',
            },
            body: JSON.stringify({}),
          });
          let data = null;
          try { data = await res.json(); } catch (_e) { data = null; }
          if (!res.ok) throw new Error((data && (data.message || data.error)) || `HTTP ${res.status}`);
          setUpdateResult(data);
          showToast((data && data.message) || '✅ 插件升级完成，请退出并重开 DSH！');
        } catch (err) {
          setUpdateErr(err && err.message ? err.message : '在线更新失败');
        } finally {
          setUpdateApplying(false);
        }
      }

      async function unlockDirectorMode(pin) {
        if (directorAuthBusy) return;
        setDirectorAuthBusy(true);
        setDirectorAuthErr('');
        try {
          const res = await fetch(DIRECTOR_AUTH_ENDPOINT, {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
              'content-type': 'application/json',
              'x-dsh-trpg-action': 'director-auth',
            },
            body: JSON.stringify({ subAction: 'unlock', pin }),
          });
          let data = null;
          try { data = await res.json(); } catch (_e) { data = null; }
          if (!res.ok) throw new Error((data && (data.message || data.error)) || '密码错误（默认 trpg2026）');
          setDirectorToken(data.directorToken || '');
          setViewMode('director');
          setDirectorModalOpen(false);
          if (data && data.state) setState(data.state);
          showToast('🔓 已进入导演模式');
          triggerRefresh(false);
        } catch (err) {
          const errText = err && err.message ? err.message : '密码错误';
          setDirectorAuthErr(errText);
          showToast(`❌ 密码错误：${errText}`);
        } finally {
          setDirectorAuthBusy(false);
        }
      }

      async function importUnifiedConfigFromText(contentText, filename) {
        try {
          const res = await fetch(CONFIG_IMPORT_ENDPOINT, {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
              'content-type': 'application/json',
              'x-dsh-trpg-action': 'import-config',
            },
            body: JSON.stringify({ content: contentText, filename: filename || 'config.json' }),
          });
          let data = null;
          try { data = await res.json(); } catch (_e) { data = null; }
          if (!res.ok) throw new Error((data && (data.message || data.error)) || `HTTP ${res.status}`);
          if (data && data.modelConfig) setModelCfg(data.modelConfig);
          showToast((data && data.summary) || '✅ 配置已一键导入并生效！');
          triggerRefresh(true);
          return true;
        } catch (err) {
          showToast(`❌ 导入配置失败：${err && err.message ? err.message : String(err)}`);
          return false;
        }
      }

      async function exportUnifiedConfigDownload() {
        try {
          const res = await fetch(CONFIG_EXPORT_ENDPOINT, { cache: 'no-store', credentials: 'same-origin' });
          let data = null;
          try { data = await res.json(); } catch (_e) { data = null; }
          if (!res.ok || !data) throw new Error((data && (data.message || data.error)) || `HTTP ${res.status}`);
          const textOut = `${JSON.stringify(data, null, 2)}\n`;
          if (typeof Blob !== 'undefined' && typeof URL !== 'undefined' && typeof document !== 'undefined') {
            const blob = new Blob([textOut], { type: 'application/json;charset=utf-8' });
            const href = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = href;
            a.download = `dsh-trpg-config-v1-${new Date().toISOString().slice(0, 10)}.json`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(href), 1500);
          }
          showToast('📤 已导出 dsh-trpg-config-v1 配置文件！');
        } catch (err) {
          showToast(`❌ 导出配置失败：${err && err.message ? err.message : String(err)}`);
        }
      }

      async function lockToPlayerMode() {
        try {
          const res = await fetch(DIRECTOR_AUTH_ENDPOINT, {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
              'content-type': 'application/json',
              'x-dsh-trpg-action': 'director-auth',
              ...(directorToken ? { 'x-dsh-trpg-director-token': directorToken } : {}),
            },
            body: JSON.stringify({ subAction: 'lock' }),
          });
          let data = null;
          try { data = await res.json(); } catch (_e) { data = null; }
          if (data && data.state) setState(data.state);
        } catch (_e) { /* ignore */ }
        setDirectorToken('');
        setViewMode('player');
        showToast('🎭 已切回严格游玩模式（视角隔离已开启）');
        triggerRefresh(false);
      }

      async function confirmAwayDigest() {
        if (awayDigestBusy) return;
        setAwayDigestBusy(true);
        try {
          const claimedId = mpStatus && mpStatus.activeRoom && mpStatus.activeRoom.claimedActorId;
          const res = await fetch(MP_AWAY_DIGEST_ENDPOINT, {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
              'content-type': 'application/json',
              'x-dsh-trpg-action': 'mp-away-digest',
            },
            body: JSON.stringify({ actorId: claimedId || 'pc', disableAutopilot: true }),
          });
          let data = null;
          try { data = await res.json(); } catch (_e) { data = null; }
          if (data && data.state) setState(data.state);
          showToast('🤝 已确认离线摘要并重新接管角色！');
          triggerRefresh(true);
        } catch (_e) { /* ignore */ } finally {
          setAwayDigestBusy(false);
        }
      }

      useEffect(() => {
        let cancelled = false;
        let controller = null;
        let inFlight = false;

        async function load(withRoomsRefresh) {
          if (cancelled || inFlight) return;
          inFlight = true;
          controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
          const sig = controller ? controller.signal : undefined;
          try {
            const mpUrl = withRoomsRefresh ? `${MP_STATUS_ENDPOINT}?refresh=1` : MP_STATUS_ENDPOINT;
            const [listResponse, mpResponse, modelResponse] = await Promise.all([
              fetch(CAMPAIGNS_ENDPOINT, { cache: 'no-store', credentials: 'same-origin', signal: sig }),
              fetch(mpUrl, { cache: 'no-store', credentials: 'same-origin', signal: sig }).catch(() => null),
              fetch(MODEL_CONFIG_ENDPOINT, { cache: 'no-store', credentials: 'same-origin', signal: sig }).catch(() => null),
            ]);

            if (modelResponse && modelResponse.ok) {
              try {
                const mData = await modelResponse.json();
                if (!cancelled && mData && mData.ok) setModelCfg(mData);
              } catch (_e) { /* ignore */ }
            }

            let mpData = null;
            if (mpResponse && mpResponse.ok) {
              try { mpData = await mpResponse.json(); } catch (_e) { mpData = null; }
            }
            if (!cancelled && mpData) {
              setMpStatus(mpData);
            }

            let listData = null;
            try { listData = await listResponse.json(); } catch (_e) { listData = null; }
            if (!listResponse.ok) {
              const detail = listData && (listData.message || listData.error);
              throw new Error(detail || `HTTP ${listResponse.status}`);
            }
            if (!listData || !Array.isArray(listData.campaigns)) throw new Error(tr('page.badResponse'));
            if (!cancelled) {
              setDesk((previous) => ({ ...previous, campaigns: listData.campaigns }));
            }

            const isNonHostRoom = Boolean(mpData && mpData.activeRoom && !mpData.activeRoom.isHost);
            const stateQuery = new URLSearchParams();
            if (!isNonHostRoom && listData.activeCampaignId) stateQuery.set('campaign', listData.activeCampaignId);
            if (viewMode === 'director' && directorToken) stateQuery.set('viewMode', 'director');
            const stateQs = stateQuery.toString();
            const stateUrl = stateQs ? `${ENDPOINT}?${stateQs}` : ENDPOINT;

            const response = await fetch(stateUrl, {
              cache: 'no-store',
              credentials: 'same-origin',
              headers: directorToken ? { 'x-dsh-trpg-director-token': directorToken } : undefined,
              signal: sig,
            });
            let data = null;
            try { data = await response.json(); } catch (_e) { data = null; }

            if (response.status === 404 && data && data.code === 'NO_CAMPAIGN') {
              data = { empty: true, campaigns: listData.campaigns };
            } else if (!response.ok) {
              const detail = data && (data.message || data.error);
              throw new Error(detail || `HTTP ${response.status}`);
            }
            if (!data || typeof data !== 'object') throw new Error(tr('page.badResponse'));

            if (!cancelled) {
              setState(data);
              setError('');
              setLoading(false);
              setChoiceError('');
            }
          } catch (loadError) {
            if (!cancelled && !(loadError && loadError.name === 'AbortError')) {
              setError(loadError && loadError.message ? loadError.message : String(loadError));
              setLoading(false);
            }
          } finally {
            inFlight = false;
            controller = null;
          }
        }

        const wantRooms = refreshMpRoomsFlag;
        if (wantRooms) setRefreshMpRoomsFlag(false);
        load(wantRooms);

        const fastPoll = Boolean(
          (state && state.pendingChoice)
          || (mpStatus && mpStatus.activeRoom)
          || (mpStatus && mpStatus.activeRoom && (mpStatus.activeRoom.gmRunning || mpStatus.activeRoom.gmStatus === 'running')),
        );
        const timer = setInterval(() => {
          if (typeof document === 'undefined' || document.visibilityState !== 'hidden') load(false);
        }, fastPoll ? 1500 : 5000);

        return () => {
          cancelled = true;
          clearInterval(timer);
          if (controller) controller.abort();
        };
      }, [nonce, viewMode, directorToken, Boolean(state && state.pendingChoice), Boolean(mpStatus && mpStatus.activeRoom)]);

      useEffect(() => {
        if (!copyMsg) return undefined;
        const timer = setTimeout(() => setCopyMsg(null), 3200);
        return () => clearTimeout(timer);
      }, [copyMsg]);

      useEffect(() => {
        setDraft({ selected: [], custom: '' });
      }, [state && state.revision]);

      useEffect(() => {
        if (appearance && appearance.fontFamily === 'maple-mono') ensureFontFaceRules();
      }, [appearance && appearance.fontFamily]);

      const onCopyResume = useCallback(() => {
        const title = state && state.campaign && state.campaign.title ? state.campaign.title : '';
        const phrase = title ? `继续跑团，读取《${title}》的存档。` : RESUME_TEXT;
        copyToClipboard(phrase, (ok) => showToast(ok ? tr('page.copied') : tr('page.copyFail')));
      }, [state, showToast]);

      const onCopyOpeningPrompt = useCallback((promptStr) => {
        copyToClipboard(promptStr, (ok) => showToast(ok ? '已复制口令！回到对话粘贴发送即可。' : '复制失败，请检查剪贴板权限。'));
      }, [showToast]);

      const goBack = useCallback(() => {
        try {
          if (layoutService && typeof layoutService.selectPanel === 'function') layoutService.selectPanel(null);
        } catch (_err) {
          // ignore
        }
      }, []);

      const refreshModelConfig = useCallback(async () => {
        setModelBusy(true);
        try {
          const res = await fetch(MODEL_CONFIG_ENDPOINT, { cache: 'no-store', credentials: 'same-origin' });
          if (res.ok) {
            const data = await res.json();
            if (data && data.ok) {
              setModelCfg(data);
              showToast('已刷新 DSH 原生模型供应商列表。');
            }
          }
        } catch (_err) {
          showToast('刷新模型配置失败，请稍后重试。');
        } finally {
          setModelBusy(false);
        }
      }, [showToast]);

      const saveModelConfig = useCallback(async (nextDraft) => {
        setModelBusy(true);
        try {
          const res = await fetch(MODEL_CONFIG_ENDPOINT, {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
              'content-type': 'application/json',
              'x-dsh-trpg-action': 'save-model-config',
            },
            body: JSON.stringify(nextDraft),
          });
          let data = null;
          try { data = await res.json(); } catch (_e) { data = null; }
          if (!res.ok) {
            throw new Error((data && (data.message || data.error)) || `HTTP ${res.status}`);
          }
          if (data && data.ok) setModelCfg(data);
          setModelModalOpen(false);
          const appliedNow = Boolean(data && data.activeSession && data.activeSession.sessionId && data.activeSession.applied);
          showToast(appliedNow
            ? '模型与思考配置已保存，并已同步至当前对话会话！'
            : '模型与思考配置已保存，将在下次跑团点选或开场时自动生效！');
        } catch (err) {
          showToast(err && err.message ? err.message : '保存模型配置失败。');
        } finally {
          setModelBusy(false);
        }
      }, [showToast]);

      async function submitChoice(indexes, custom) {
        if (!state || state.empty || sending !== null) return;
        if (state.pendingChoice) return;
        const safeIndexes = Array.isArray(indexes) ? indexes.slice() : [];
        const customText = typeof custom === 'string' ? custom.trim() : '';
        if (safeIndexes.length === 0 && !customText) return;
        setChoiceError('');
        setSending(safeIndexes.length === 1 ? safeIndexes[0] : 'submit');
        let submitted = false;
        try {
          const sceneChoices = state.scene && Array.isArray(state.scene.choices) ? state.scene.choices : [];
          const payload = {
            revision: state.revision,
            indexes: safeIndexes,
            texts: safeIndexes.map((index) => sceneChoices[index] || ''),
            campaignId: state.campaign && state.campaign.id ? state.campaign.id : undefined,
          };
          if (customText) payload.custom = customText;
          const response = await fetch(CHOICE_ENDPOINT, {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
              'content-type': 'application/json',
              'x-dsh-trpg-action': 'choose',
            },
            body: JSON.stringify(payload),
            signal: typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
              ? AbortSignal.timeout(90000)
              : undefined,
          });
          let data = null;
          try { data = await response.json(); } catch (_e) { data = null; }
          if (!response.ok) {
            const code = data && data.code;
            if (code === 'CHOICE_STALE') throw new Error(tr('choices.errorStale'));
            if (code === 'NO_ACTIVE_SESSION') throw new Error(tr('choices.errorSession'));
            throw new Error((data && data.message) || tr('choices.errorSend'));
          }
          submitted = true;
          if (data && data.multiplayer) {
            if (data.state && typeof data.state === 'object') setState(data.state);
            if (data.lastGmError) {
              showToast(`❌ 云端 AI 推演失败：${data.lastGmError}`);
            } else if (data.gmRunning || data.gmMode === 'server-engine') {
              showToast('⏳ 云端 AI 正在推演下一回合…');
            } else {
              showToast(data.dispatched ? '本拍小队行动已集齐并送交房主 GM！' : '已提交本拍联机表态，等待其余队友……');
            }
          } else if (data && data.choice && Number.isInteger(data.revision)) {
            showToast(`⚡ 已送出行动：「${String(data.choice.text || '').slice(0, 32)}」`);
            setState((previous) => {
              if (!previous) return previous;
              const history = Array.isArray(previous.choiceHistory) ? previous.choiceHistory.slice() : [];
              if (!history.some((entry) => entry.id === data.choice.id)) history.push(data.choice);
              return {
                ...previous,
                revision: data.revision,
                pendingChoice: { ...data.choice, atRevision: data.revision },
                choiceHistory: history,
              };
            });
          }
          setDraft({ selected: [], custom: '' });
          setSending(null);
          triggerRefresh(false);
        } catch (sendError) {
          setSending(null);
          if (submitted) {
            setDraft({ selected: [], custom: '' });
          } else {
            setChoiceError(sendError && sendError.message ? sendError.message : tr('choices.errorSend'));
          }
        }
      }

      function chooseSingle(index) {
        return submitChoice([index], draft.custom);
      }

      function submitDraft() {
        const multiple = Boolean(state && state.scene && state.scene.selectionMode === 'multiple');
        return submitChoice(multiple ? draft.selected : [], draft.custom);
      }

      function toggleDraftChoice(index) {
        setDraft((previous) => {
          const selected = Array.isArray(previous.selected) ? previous.selected : [];
          const next = selected.includes(index)
            ? selected.filter((item) => item !== index)
            : [...selected, index].sort((a, b) => a - b);
          return { ...previous, selected: next };
        });
      }

      function changeDraftText(value) {
        setDraft((previous) => ({ ...previous, custom: value }));
      }

      async function activateCampaign(id) {
        if (!id || desk.busy) return;
        if (state && state.campaign && state.campaign.id === id) return;
        setDesk((previous) => ({ ...previous, busy: true, error: '', notice: '' }));
        try {
          const response = await fetch(CAMPAIGN_ACTIVATE_ENDPOINT, {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
              'content-type': 'application/json',
              'x-dsh-trpg-action': 'activate-campaign',
            },
            body: JSON.stringify({ id }),
          });
          let data = null;
          try { data = await response.json(); } catch (_e) { data = null; }
          if (!response.ok) throw new Error((data && data.message) || tr('campaign.error'));
          setDesk((previous) => ({ ...previous, busy: false, error: '', notice: tr('campaign.switched') }));
          showToast(`✅ ${tr('campaign.switched')}`);
          setPendingOpeningPrompt('');
          setWakeSkippedNotice(false);
          setDraft({ selected: [], custom: '' });
          setChoiceError('');
          setTab('overview');
          setLoading(true);
          triggerRefresh(false);
        } catch (switchError) {
          setDesk((previous) => ({
            ...previous,
            busy: false,
            error: switchError && switchError.message ? switchError.message : tr('campaign.error'),
          }));
        }
      }

      async function launchPresetOrForge(payload, actionHeader) {
        if (desk.busy) return;
        setDesk((previous) => ({ ...previous, busy: true, error: '', notice: '' }));
        try {
          const response = await fetch(CAMPAIGN_FROM_PRESET_ENDPOINT, {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
              'content-type': 'application/json',
              'x-dsh-trpg-action': actionHeader,
            },
            body: JSON.stringify(payload),
          });
          let data = null;
          try { data = await response.json(); } catch (_e) { data = null; }
          if (!response.ok) throw new Error((data && (data.message || data.error)) || tr('campaign.error'));

          const cTitle = (data && data.campaign && data.campaign.title) || payload.title || '新剧本';
          const isForge = data && data.mode === 'forge';
          const noticeMsg = isForge
            ? (data.wokeGm
              ? `《${cTitle}》已建立，并已唤醒当前对话中的 AI 主持人为你动态锻造世界系统！`
              : `《${cTitle}》已建立！点击下方「复制开场口令」粘贴到对话即可让 AI 锻造世界并开场。`)
            : `标准剧本《${cTitle}》已一键载入！第一幕剧场、专属商城、技能树与同伴档案均已就绪，直接在下方点选即可开玩！`;

          setDesk((previous) => ({
            ...previous,
            busy: false,
            creating: false,
            error: '',
            notice: noticeMsg,
          }));
          showToast(`⚡ ${noticeMsg}`);
          setPendingOpeningPrompt(isForge ? ((data && data.openingPrompt) || '') : '');
          setWakeSkippedNotice(Boolean(isForge && data && data.wakeSkipped));
          setDraft({ selected: [], custom: '' });
          setChoiceError('');
          setTab('overview');
          if (data && data.state) setState(data.state);
          triggerRefresh(true);
        } catch (err) {
          setDesk((previous) => ({
            ...previous,
            busy: false,
            error: err && err.message ? err.message : tr('campaign.error'),
          }));
        }
      }

      async function submitWizard(actionType) {
        if (desk.busy) return;
        if (actionType === 'validate-title' || !wiz.title || !wiz.title.trim()) {
          setDesk((previous) => ({ ...previous, error: tr('campaign.titleRequired') }));
          setWiz((prev) => ({ ...prev, step: 1 }));
          return;
        }
        setDesk((previous) => ({ ...previous, busy: true, error: '', notice: '' }));
        try {
          const payload = {
            genre: wiz.genre,
            title: wiz.title.trim(),
            episode: wiz.episode.trim() || '第一话',
            premise: wiz.premise.trim(),
            rulesTemplate: wiz.rulesTemplate,
            customStats: wiz.rulesTemplate === 'custom-bars'
              ? wiz.customStats.map((s, idx) => ({
                label: (s.label || '').trim() || `属性${idx + 1}`,
                value: Number(s.max) || 10,
                max: Number(s.max) || 10,
                hp: idx === 0,
              }))
              : undefined,
            characterMode: wiz.characterMode,
            protagonist: wiz.characterMode === 'prefill' ? wiz.protagonist : undefined,
            companionHint: wiz.companionHint.trim(),
            toneTags: wiz.toneTags,
            pacing: wiz.pacing,
            storyDirection: wiz.storyDirection.trim(),
            wakeGm: wiz.wakeGm,
            openMultiplayerRoom: Boolean(wiz.openMultiplayerRoom && mpStatus && mpStatus.connected),
            roomPin: wiz.roomPin.trim(),
            turnMode: wiz.turnMode,
          };

          const response = await fetch(CAMPAIGN_WIZARD_ENDPOINT, {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
              'content-type': 'application/json',
              'x-dsh-trpg-action': 'wizard-campaign',
            },
            body: JSON.stringify(payload),
          });
          let data = null;
          try { data = await response.json(); } catch (_e) { data = null; }
          if (!response.ok) throw new Error((data && data.message) || tr('campaign.error'));

          const noticeMsg = data && data.wokeGm
            ? `《${payload.title}》已建好，并已自动唤醒当前对话中的 AI GM 拉开第一幕！`
            : `《${payload.title}》已建好！点击下方「复制开场口令」粘贴到新对话即可开场。`;

          setDesk((previous) => ({
            ...previous,
            busy: false,
            creating: false,
            error: '',
            notice: noticeMsg,
          }));
          showToast(`⚡ ${noticeMsg}`);
          setWiz(createInitialWizardState());
          setPendingOpeningPrompt((data && data.openingPrompt) || '');
          setWakeSkippedNotice(Boolean(data && data.wakeSkipped));
          setDraft({ selected: [], custom: '' });
          setChoiceError('');
          setTab('overview');
          if (data && data.state) setState(data.state);
          triggerRefresh(true);
        } catch (createError) {
          setDesk((previous) => ({
            ...previous,
            busy: false,
            error: createError && createError.message ? createError.message : tr('campaign.error'),
          }));
        }
      }

      async function renameActiveCampaign() {
        const cid = state && state.campaign && state.campaign.id;
        if (!cid || !renameTitle.trim() || desk.busy) return;
        setDesk((previous) => ({ ...previous, busy: true, error: '', notice: '' }));
        try {
          const response = await fetch(CAMPAIGN_RENAME_ENDPOINT, {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
              'content-type': 'application/json',
              'x-dsh-trpg-action': 'rename-campaign',
            },
            body: JSON.stringify({
              id: cid,
              title: renameTitle.trim(),
              ...(renameEpisode.trim() ? { episode: renameEpisode.trim() } : {}),
            }),
          });
          let data = null;
          try { data = await response.json(); } catch (_e) { data = null; }
          if (!response.ok) throw new Error((data && (data.message || data.error)) || tr('campaign.error'));
          if (data && data.state) setState(data.state);
          setRenameOpen(false);
          setDesk((previous) => ({ ...previous, busy: false, error: '', notice: `跑团已重命名为《${renameTitle.trim()}》！` }));
          showToast(`✅ 跑团已重命名为《${renameTitle.trim()}》！`);
          triggerRefresh(false);
        } catch (err) {
          setDesk((previous) => ({ ...previous, busy: false, error: err && err.message ? err.message : tr('campaign.error') }));
        }
      }

      async function deleteCampaignById(id) {
        if (!id || desk.busy) return;
        setDesk((previous) => ({ ...previous, busy: true, error: '', notice: '' }));
        try {
          const response = await fetch(CAMPAIGN_DELETE_ENDPOINT, {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
              'content-type': 'application/json',
              'x-dsh-trpg-action': 'delete-campaign',
            },
            body: JSON.stringify({ id }),
          });
          let data = null;
          try { data = await response.json(); } catch (_e) { data = null; }
          if (!response.ok) throw new Error((data && (data.message || data.error)) || tr('campaign.error'));
          setConfirmDeleteActive(false);
          setDesk((previous) => ({
            ...previous,
            busy: false,
            error: '',
            notice: '已永久删除该跑团存档。',
          }));
          showToast('🗑 已永久删除该跑团存档。');
          if (data && data.empty) {
            setState({ empty: true, campaigns: [] });
          }
          triggerRefresh(false);
        } catch (delError) {
          setDesk((previous) => ({
            ...previous,
            busy: false,
            error: delError && delError.message ? delError.message : tr('campaign.error'),
          }));
        }
      }

      async function manageScene(payload) {
        if (!payload || desk.busy) return;
        try {
          const response = await fetch(SCENE_MANAGE_ENDPOINT, {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
              'content-type': 'application/json',
              'x-dsh-trpg-action': 'manage-scene',
            },
            body: JSON.stringify(payload),
          });
          let data = null;
          try { data = await response.json(); } catch (_e) { data = null; }
          if (!response.ok) throw new Error((data && (data.message || data.error)) || '操作失败');
          if (data && data.state) setState(data.state);
          if (data && data.summary) showToast(data.summary);
          triggerRefresh(false);
        } catch (err) {
          showToast(err && err.message ? err.message : '场景/记录操作失败');
        }
      }

      async function resyncMultiplayer() {
        try {
          const response = await fetch(MP_RESYNC_ENDPOINT, {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
              'content-type': 'application/json',
              'x-dsh-trpg-action': 'mp-resync',
            },
            body: JSON.stringify({}),
          });
          let data = null;
          try { data = await response.json(); } catch (_e) { data = null; }
          if (!response.ok) throw new Error((data && (data.message || data.error)) || '重连同步失败');
          showToast((data && data.banner) || '✅ 已重连服务端并完成同步！');
          triggerRefresh(true);
        } catch (err) {
          showToast(err && err.message ? err.message : '服务端仍不可达，继续在本地离线运行。');
        }
      }

      async function openScoreboard() {
        try {
          const response = await fetch(DIRECTOR_ENDPOINT, {
            method: 'POST',
            credentials: 'same-origin',
            headers: {
              'content-type': 'application/json',
              'x-dsh-trpg-action': 'update-director',
            },
            body: JSON.stringify({ subAction: 'scoreboard' }),
          });
          let data = null;
          try { data = await response.json(); } catch (_e) { data = null; }
          if (!response.ok) throw new Error((data && (data.message || data.error)) || '无法生成积分榜');
          if (data && data.scoreboard) {
            setScoreboardData(data.scoreboard);
            setScoreboardOpen(true);
          }
          if (data && data.state) setState(data.state);
        } catch (err) {
          showToast(err && err.message ? err.message : '无法加载战绩排行榜');
        }
      }

      const pageStyle = appearanceInlineVars(appearance);

      if (loading && !state) {
        return h('div', { className: 'dt-page', style: pageStyle }, h('style', null, CSS),
          h('div', { className: 'dt-loading', role: 'status', 'aria-live': 'polite' }, h('div', null, tr('page.loading'))));
      }

      if (!state) {
        return h('div', { className: 'dt-page', style: pageStyle }, h('style', null, CSS),
          h('div', { className: 'dt-shell' },
            h('div', { className: 'dt-card', role: 'alert' },
              h('h2', { className: 'dt-h2' }, tr('page.errorTitle')),
              h('p', { className: 'dt-p' }, error || tr('page.loading')),
              h('p', { className: 'dt-p' }, tr('page.errorHelp')),
              h('div', { className: 'dt-toptools', style: { marginTop: '12px' } },
                h('button', { type: 'button', className: 'dt-btn dt-primary', onClick: () => { setLoading(true); triggerRefresh(false); } }, tr('page.retry')),
                h('button', { type: 'button', className: 'dt-btn', onClick: () => setAppearanceOpen(true) }, '🎨 外观'),
                h(ModelConfigButton, { modelCfg, onClick: () => setModelModalOpen(true) }),
                h('button', { type: 'button', className: 'dt-btn', onClick: goBack }, tr('page.back')),
              ),
            ),
            h(AppearanceModal, { open: appearanceOpen, appearance, onChange: setAppearance, onToast: showToast, onClose: () => setAppearanceOpen(false) }),
            h(ModelConfigModal, {
              open: modelModalOpen,
              modelCfg,
              busy: modelBusy,
              onClose: () => setModelModalOpen(false),
              onRefresh: refreshModelConfig,
              onSave: saveModelConfig,
              onImportConfig: importUnifiedConfigFromText,
              onExportConfig: exportUnifiedConfigDownload,
            }),
          ),
        );
      }

      const isEmptyCatalog = Boolean(state.empty) && desk.campaigns.length === 0 && !(mpStatus && mpStatus.activeRoom);

      if (isEmptyCatalog) {
        return h('div', { className: 'dt-page', style: pageStyle },
          h('style', null, CSS),
          h('div', { className: 'dt-shell' },
            h('header', { className: 'dt-head' },
              h('div', null,
                h('div', { className: 'dt-eyebrow' }, tr('page.eyebrow')),
                h('h1', { className: 'dt-title' }, '欢迎来到跑团台 v2.3.2'),
                h('div', { className: 'dt-episode' }, '默认主推《开局超豪华 S 级天赋，但怎么我剑谱是空白的？》，提供 28 套标准剧本、活态世界 NPC 与云端多槽位存档库。'),
              ),
              h('div', { className: 'dt-toptools' },
                h('button', {
                  type: 'button',
                  className: `dt-btn${tab !== 'mp' ? ' dt-primary' : ''}`,
                  onClick: () => setTab('overview'),
                }, '📚 剧本库与创世'),
                h('button', {
                  type: 'button',
                  className: `dt-btn${tab === 'mp' ? ' dt-primary' : ''}`,
                  onClick: () => setTab('mp'),
                }, '多人联机参团'),
                h('button', {
                  type: 'button',
                  className: `dt-btn${updateInfo && updateInfo.hasUpdate ? ' dt-primary' : ''}`,
                  onClick: () => { setUpdateModalOpen(true); if (!updateInfo) checkForPluginUpdate(); },
                }, updateInfo && updateInfo.hasUpdate ? `🔄 更新 v${updateInfo.latestVersion}` : '🔄 更新'),
                h('button', { type: 'button', className: 'dt-btn', onClick: () => setAppearanceOpen(true) }, '🎨 外观'),
                h(ModelConfigButton, { modelCfg, onClick: () => setModelModalOpen(true) }),
                h('button', { type: 'button', className: 'dt-btn', onClick: goBack }, tr('page.back')),
              ),
            ),
            h(GlobalToast, { toast: copyMsg }),
            copyMsg ? h('div', { className: 'dt-banner dt-banner-accent', role: 'status' }, copyMsg.text) : null,
            tab === 'mp'
              ? h(MultiplayerPanel, {
                state,
                mpStatus,
                onRefreshAll: triggerRefresh,
                onShowToast: showToast,
              })
              : h(CampaignLauncher, {
                presets,
                existingCampaigns: desk.campaigns,
                activeCampaignId: '',
                wiz,
                setWiz,
                busy: desk.busy,
                error: desk.error,
                mpStatus,
                canCancel: false,
                onLaunchPreset: (p) => launchPresetOrForge(p, 'launch-preset'),
                onForgeWorld: (p) => launchPresetOrForge(p, 'forge-campaign'),
                onSubmitWizard: submitWizard,
                onActivateCampaign: activateCampaign,
                onDeleteCampaign: deleteCampaignById,
              }),
            h(AppearanceModal, { open: appearanceOpen, appearance, onChange: setAppearance, onToast: showToast, onClose: () => setAppearanceOpen(false) }),
            h(UpdateModal, {
              open: updateModalOpen,
              updateInfo,
              checking: updateChecking,
              applying: updateApplying,
              result: updateResult,
              error: updateErr,
              onCheck: checkForPluginUpdate,
              onApply: runPluginUpdate,
              onClose: () => setUpdateModalOpen(false),
            }),
            h(ModelConfigModal, {
              open: modelModalOpen,
              modelCfg,
              busy: modelBusy,
              onClose: () => setModelModalOpen(false),
              onRefresh: refreshModelConfig,
              onSave: saveModelConfig,
              onImportConfig: importUnifiedConfigFromText,
              onExportConfig: exportUnifiedConfigDownload,
            }),
            h('div', { className: 'dt-fontcredit' }, tr('page.fontcredit')),
          ),
        );
      }

      const campaign = state.campaign || {};
      const player = state.player || null;
      const party = Array.isArray(state.party) ? state.party : [];
      const clues = Array.isArray(state.clues) ? state.clues : [];
      const choiceHistory = Array.isArray(state.choiceHistory) ? state.choiceHistory : [];
      const logs = Array.isArray(state.log) ? state.log : [];
      const rolls = Array.isArray(state.rolls) ? state.rolls : [];
      const pendingChoice = state && state.pendingChoice ? state.pendingChoice : null;
      const activeMpRoom = mpStatus && mpStatus.activeRoom ? mpStatus.activeRoom : null;
      const spLeft = state.progression ? (state.progression.skillPoints || 0) : 0;

      const tabs = [
        ['overview', `${tr('tab.overview')}${state.pendingRoll ? ' 🎲' : ''}`],
        ['map', tr('tab.map')],
        ['npcs', `${tr('tab.npcs')}${Array.isArray(state.npcs) && state.npcs.length ? ` ${state.npcs.length}` : ''}`],
        ['player', tr('tab.player')],
        ['party', `${tr('tab.party')}${party.length ? ` ${party.length}` : ''}`],
        ['shop', `🏪 ${tr('tab.shop')}`],
        ['skills', `🌟 ${tr('tab.skills')}${spLeft > 0 ? ` (+${spLeft})` : ''}`],
        ['director', `🎛 ${tr('tab.director')}`],
        ['clues', `${tr('tab.clues')}${clues.length ? ` ${clues.length}` : ''}`],
        ['choices', `${tr('tab.choices')}${choiceHistory.length ? ` ${choiceHistory.length}` : ''}`],
        ['log', tr('tab.log')],
        ['rolls', `${tr('tab.rolls')}${rolls.length ? ` ${rolls.length}` : ''}`],
        ['mp', activeMpRoom ? `${tr('tab.mp')} · ${activeMpRoom.roomCode}` : tr('tab.mp')],
      ];

      const traitDraftsMap = (state && state.traitDrafts && typeof state.traitDrafts === 'object') ? state.traitDrafts : {};
      const activeAwayDigest = (mpStatus && mpStatus.pendingAwayDigest) || null;

      let body = null;
      if (tab === 'map') {
        body = h(WorldMapPanel, {
          state,
          onStateUpdate: setState,
          onShowToast: showToast,
        });
      } else if (tab === 'npcs') {
        body = h(NpcBoardPanel, {
          state,
          viewMode,
          directorToken,
          onStateUpdate: setState,
          onShowToast: showToast,
        });
      } else if (tab === 'player') {
        body = player
          ? h(ActorSheet, {
            actor: player,
            party,
            viewMode,
            directorToken,
            traitDraft: traitDraftsMap[player.id || 'pc'] || null,
            worldFramework: state.worldFramework,
            kicker: tr('character.title'),
            onStateUpdate: setState,
            onShowToast: showToast,
          })
          : h('p', { className: 'dt-empty' }, tr('character.missing'));
      } else if (tab === 'party') {
        body = party.length
          ? h('div', { className: 'dt-stack' }, ...party.map((member) => h(ActorSheet, {
            key: member.id || member.name,
            actor: member,
            party,
            isCompanion: true,
            viewMode,
            directorToken,
            traitDraft: viewMode === 'director' ? (traitDraftsMap[member.id] || null) : null,
            worldFramework: state.worldFramework,
            kicker: tr('party.title'),
            onStateUpdate: setState,
            onShowToast: showToast,
          })))
          : h('p', { className: 'dt-empty' }, tr('party.empty'));
      } else if (tab === 'shop') {
        body = h(ShopAndCardsPanel, {
          state,
          onStateUpdate: setState,
          onShowToast: showToast,
        });
      } else if (tab === 'skills') {
        body = h(SkillsPanel, {
          state,
          onStateUpdate: setState,
          onShowToast: showToast,
        });
      } else if (tab === 'director') {
        body = h(DirectorPanel, {
          state,
          onStateUpdate: setState,
          onShowToast: showToast,
          onCopyPrompt: onCopyOpeningPrompt,
          onOpenScoreboard: openScoreboard,
        });
      } else if (tab === 'clues') {
        body = h(ClueList, { clues, onManageScene: manageScene });
      } else if (tab === 'choices') {
        body = h(ChoiceHistory, { history: choiceHistory, onManageScene: manageScene });
      } else if (tab === 'log') {
        body = h(LogList, { entries: logs, onManageScene: manageScene });
      } else if (tab === 'rolls') {
        body = h(RollList, { rolls });
      } else if (tab === 'mp') {
        body = h(MultiplayerPanel, {
          state,
          mpStatus,
          onRefreshAll: triggerRefresh,
          onShowToast: showToast,
        });
      } else {
        body = h(Overview, {
          state,
          onStateUpdate: setState,
          onShowToast: showToast,
          onJumpTab: setTab,
          onChoose: chooseSingle,
          onToggleChoice: toggleDraftChoice,
          onSubmitDraft: submitDraft,
          onCustomText: changeDraftText,
          selectedIndexes: draft.selected,
          customText: draft.custom,
          sending,
          pendingChoice,
          choiceError,
          pendingOpeningPrompt,
          wakeSkippedNotice,
          onCopyOpeningPrompt,
          onManageScene: manageScene,
          onOpenScoreboard: openScoreboard,
          onResyncMp: resyncMultiplayer,
          mpStatus,
          onOpenMpTab: () => setTab('mp'),
        });
      }

      return h('div', { className: 'dt-page', style: pageStyle },
        h('style', null, CSS),
        h('div', { className: 'dt-shell' },
          h('header', { className: 'dt-head' },
            h('div', null,
              h('div', { className: 'dt-eyebrow' }, tr('page.eyebrow')),
              h('h1', { className: 'dt-title' }, text(campaign.title, tr('page.untitled'))),
              h('div', { className: 'dt-episode' }, [campaign.episode, campaign.edition].filter(Boolean).join(' · ')),
              h('div', { className: 'dt-meta', style: { marginTop: '5px' } },
                h(StatusBadge, { status: campaign.status, label: campaign.statusLabel }),
                state.blueprint && state.blueprint.runCount > 1 ? h(Badge, { tone: 'accent' }, `第 ${state.blueprint.runCount} 周目`) : null,
                activeMpRoom ? h(Badge, { tone: mpStatus && mpStatus.offlineDetached ? 'warn' : 'accent' },
                  mpStatus && mpStatus.offlineDetached
                    ? `🟠 离线续玩 · 原房 ${activeMpRoom.roomCode}`
                    : `🟢 联机房 ${activeMpRoom.roomCode}（${activeMpRoom.isHost ? '房主' : '队员'}）`) : null,
                h('span', null, `${tr('page.rev')} ${text(state.revision, '0')}`),
                h('span', null, `${tr('page.updated')} ${fmtTime(state.updatedAt)}`),
              ),
            ),
            h('div', { className: 'dt-toptools' },
              h('button', {
                type: 'button',
                className: `dt-btn${viewMode === 'director' ? ' dt-primary' : ''}`,
                onClick: () => {
                  if (viewMode === 'director') lockToPlayerMode();
                  else { setDirectorAuthErr(''); setDirectorModalOpen(true); }
                },
              }, viewMode === 'director' ? '🔓 导演模式' : '🎭 游玩模式 · 🔒'),
              h('button', {
                type: 'button',
                className: `dt-btn${updateInfo && updateInfo.hasUpdate ? ' dt-primary' : ''}`,
                onClick: () => {
                  setUpdateModalOpen(true);
                  if (!updateInfo) checkForPluginUpdate();
                },
              }, updateInfo && updateInfo.hasUpdate ? `🔄 更新 v${updateInfo.latestVersion}` : '🔄 更新'),
              h('button', { type: 'button', className: 'dt-btn', onClick: () => setAppearanceOpen(true) }, '🎨 外观'),
              h(ModelConfigButton, { modelCfg, onClick: () => setModelModalOpen(true) }),
              h('button', { type: 'button', className: 'dt-btn', onClick: goBack }, tr('page.back')),
              h('button', { type: 'button', className: 'dt-btn', onClick: () => triggerRefresh(false) }, tr('page.refresh')),
              h('button', { type: 'button', className: 'dt-btn dt-primary', onClick: onCopyResume }, tr('page.copy')),
            ),
          ),
          error ? h('div', { className: 'dt-banner', role: 'alert' },
            h('span', null, `${tr('page.stale')} ${error}`),
            h('button', { type: 'button', className: 'dt-btn', onClick: () => triggerRefresh(false) }, tr('page.retry')),
          ) : null,
          h(GlobalToast, { toast: copyMsg }),
          copyMsg ? h('div', { className: 'dt-banner dt-banner-accent', role: 'status', 'aria-live': 'polite' }, copyMsg.text) : null,
          h('section', { className: 'dt-deskbar', 'aria-label': tr('campaign.current') },
            h('div', { className: 'dt-deskbar-pick' },
              h('span', { className: 'dt-kicker2' }, tr('campaign.current')),
              activeMpRoom && !activeMpRoom.isHost && !(mpStatus && mpStatus.offlineDetached)
                ? h(Badge, { tone: 'good' }, `正在同步联机房 ${activeMpRoom.roomCode}`)
                : h('select', {
                  className: 'dt-select',
                  value: campaign.id || '',
                  disabled: desk.busy,
                  'aria-label': tr('campaign.select'),
                  onChange: (event) => activateCampaign(event.target.value),
                },
                  ...(desk.campaigns.length > 0
                    ? desk.campaigns
                    : [{ id: campaign.id || 'current', title: campaign.title, episode: campaign.episode, statusLabel: campaign.statusLabel }]
                  ).map((item) => h('option', { key: item.id, value: item.id },
                    `${text(item.title, item.id)}${item.episode ? ` · ${item.episode}` : ''}${item.statusLabel ? ` · ${item.statusLabel}` : ''}`,
                  )),
                ),
              campaign.id && !(activeMpRoom && !activeMpRoom.isHost && !(mpStatus && mpStatus.offlineDetached)) ? h('button', {
                type: 'button',
                className: 'dt-btn dt-btn-xs',
                disabled: desk.busy,
                onClick: () => {
                  setRenameTitle(campaign.title || '');
                  setRenameEpisode(campaign.episode || '');
                  setRenameOpen((v) => !v);
                },
              }, '✏️ 重命名跑团') : null,
              campaign.id && !(activeMpRoom && !activeMpRoom.isHost && !(mpStatus && mpStatus.offlineDetached)) ? (
                confirmDeleteActive
                  ? h('div', { className: 'dt-toptools', style: { width: 'auto' } },
                      h('button', {
                        type: 'button',
                        className: 'dt-btn dt-btn-xs dt-danger',
                        disabled: desk.busy,
                        onClick: () => deleteCampaignById(campaign.id),
                      }, '确认删除此团'),
                      h('button', { type: 'button', className: 'dt-btn dt-btn-xs', onClick: () => setConfirmDeleteActive(false) }, '取消'),
                    )
                  : h('button', {
                      type: 'button',
                      className: 'dt-btn dt-btn-xs dt-danger',
                      disabled: desk.busy,
                      onClick: () => setConfirmDeleteActive(true),
                    }, '🗑 删除跑团')
              ) : null,
            ),
            h('div', { className: 'dt-toptools' },
              h('button', {
                type: 'button',
                className: 'dt-btn',
                onClick: () => setTab('mp'),
              }, activeMpRoom ? `联机中 (${activeMpRoom.roomCode})` : '多人联机'),
              h('button', {
                type: 'button',
                className: 'dt-btn dt-primary',
                disabled: desk.busy,
                'aria-expanded': desk.creating ? 'true' : 'false',
                onClick: () => setDesk((p) => ({ ...p, creating: !p.creating, error: '', notice: '' })),
              }, desk.creating ? tr('campaign.cancel') : tr('campaign.new')),
            ),
          ),
          desk.notice ? h('div', { className: 'dt-banner dt-banner-accent', role: 'status', 'aria-live': 'polite' }, desk.notice) : null,
          renameOpen ? h('div', { className: 'dt-stat-editor', style: { marginTop: '8px' } },
            h('div', { className: 'dt-field-row', style: { alignItems: 'flex-end' } },
              h('label', { className: 'dt-field', style: { flex: '2 1 200px', marginTop: 0 } },
                h('span', { className: 'dt-label' }, '修改跑团名称（保留原存档 ID 与全部进度）'),
                h('input', {
                  type: 'text',
                  className: 'dt-input',
                  value: renameTitle,
                  onChange: (e) => setRenameTitle(e.target.value),
                }),
              ),
              h('label', { className: 'dt-field', style: { flex: '1 1 160px', marginTop: 0 } },
                h('span', { className: 'dt-label' }, '卷/篇章副标题（可选）'),
                h('input', {
                  type: 'text',
                  className: 'dt-input',
                  value: renameEpisode,
                  onChange: (e) => setRenameEpisode(e.target.value),
                }),
              ),
              h('button', { type: 'button', className: 'dt-btn dt-primary', disabled: desk.busy || !renameTitle.trim(), onClick: renameActiveCampaign }, '保存名称'),
              h('button', { type: 'button', className: 'dt-btn', onClick: () => setRenameOpen(false) }, '取消'),
            ),
          ) : null,
          !desk.creating && desk.error ? h('div', { className: 'dt-banner', role: 'alert' }, desk.error) : null,
          desk.creating ? h(CampaignLauncher, {
            presets,
            existingCampaigns: desk.campaigns,
            activeCampaignId: campaign.id || '',
            wiz,
            setWiz,
            busy: desk.busy,
            error: desk.error,
            mpStatus,
            canCancel: true,
            onCancel: () => setDesk((p) => ({ ...p, creating: false, error: '' })),
            onLaunchPreset: (p) => launchPresetOrForge(p, 'launch-preset'),
            onForgeWorld: (p) => launchPresetOrForge(p, 'forge-campaign'),
            onSubmitWizard: submitWizard,
            onActivateCampaign: activateCampaign,
            onDeleteCampaign: deleteCampaignById,
          }) : null,
          h('nav', { className: 'dt-tabs', 'aria-label': tr('tabs.label') },
            ...tabs.map(([key, label]) => h('button', {
              key,
              type: 'button',
              className: `dt-tab${tab === key ? ' dt-on' : ''}`,
              'aria-current': tab === key ? 'page' : undefined,
              onClick: () => setTab(key),
            }, label)),
          ),
          body,
          h(AppearanceModal, { open: appearanceOpen, appearance, onChange: setAppearance, onToast: showToast, onClose: () => setAppearanceOpen(false) }),
          h(ScoreboardModal, { open: scoreboardOpen, scoreboard: scoreboardData, onClose: () => setScoreboardOpen(false) }),
          h(DirectorPinModal, {
            open: directorModalOpen,
            defaultPinHint: state && state.systemMeta && state.systemMeta.defaultPinHint,
            busy: directorAuthBusy,
            error: directorAuthErr,
            onSubmit: unlockDirectorMode,
            onClose: () => setDirectorModalOpen(false),
          }),
          h(UpdateModal, {
            open: updateModalOpen,
            updateInfo,
            checking: updateChecking,
            applying: updateApplying,
            result: updateResult,
            error: updateErr,
            onCheck: checkForPluginUpdate,
            onApply: runPluginUpdate,
            onClose: () => setUpdateModalOpen(false),
          }),
          h(AwayDigestModal, {
            digest: activeAwayDigest,
            busy: awayDigestBusy,
            onConfirm: confirmAwayDigest,
          }),
          h(ModelConfigModal, {
            open: modelModalOpen,
            modelCfg,
            busy: modelBusy,
            onClose: () => setModelModalOpen(false),
            onRefresh: refreshModelConfig,
            onSave: saveModelConfig,
            onImportConfig: importUnifiedConfigFromText,
            onExportConfig: exportUnifiedConfigDownload,
          }),
          h('div', { className: 'dt-footer' }, tr('page.note')),
          h('div', { className: 'dt-fontcredit' }, tr('page.fontcredit')),
        ),
      );
    }

    function NavIcon(props) {
      const size = props && props.size ? props.size : 22;
      const active = Boolean(props && props.active);
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        'aria-hidden': true,
        focusable: false,
        style: { display: 'block', opacity: active ? 1 : 0.82 },
      },
      h('path', {
        d: 'M15.8 3.4 20.6 8.2 9.1 19.7 4.3 19.9 4.5 15.1 16 3.4Z',
        stroke: 'currentColor', strokeWidth: 1.6, strokeLinejoin: 'round', fill: 'none',
      }),
      h('path', {
        d: 'M13.6 5.8 18.2 10.4',
        stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round',
      }),
      h('path', {
        d: 'M3.2 21c1.6-2 3.4-2.8 5.3-2.5',
        stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round',
      }),
      h('circle', { cx: 19.6, cy: 4.4, r: 1.3, fill: 'currentColor' }),
      );
    }

    return {
      name: 'dsh-trpg-desk-client',
      inject: ['slots', 'locale', 'layout'],
      apply(ctx) {
        const registerLocale = () => ctx.locale.register(NS, DICT);
        if (typeof ctx.effect === 'function') {
          ctx.effect(registerLocale);
        } else {
          registerLocale();
        }
        translate = ctx.locale.bind(NS);
        layoutService = ctx.layout;

        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
          name: 'sidebar.panellist',
          id: 'dsh-trpg-desk',
          order: 25,
          label: () => tr('nav.label'),
        }, NavIcon));

        ctx.slots.inject('main', () => ctx.slots.register({
          name: 'main',
          key: 'dsh-trpg-desk',
        }, Page));
      },
    };
  },
});
