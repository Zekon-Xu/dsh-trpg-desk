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
    const CAMPAIGN_CREATE_ENDPOINT = '/dsh-trpg/campaigns/create';
    const CAMPAIGN_WIZARD_ENDPOINT = '/dsh-trpg/campaigns/wizard';
    const CAMPAIGN_ACTIVATE_ENDPOINT = '/dsh-trpg/campaigns/activate';
    const FONT_ENDPOINT = '/dsh-trpg/font/maple';

    const MP_STATUS_ENDPOINT = '/dsh-trpg/mp/status';
    const MP_CONNECT_ENDPOINT = '/dsh-trpg/mp/connect';
    const MP_CREATE_ROOM_ENDPOINT = '/dsh-trpg/mp/create-room';
    const MP_JOIN_ROOM_ENDPOINT = '/dsh-trpg/mp/join-room';
    const MP_LEAVE_ROOM_ENDPOINT = '/dsh-trpg/mp/leave-room';
    const MP_CLAIM_ENDPOINT = '/dsh-trpg/mp/claim';
    const MP_SETTLE_ENDPOINT = '/dsh-trpg/mp/settle';
    const MP_MODE_ENDPOINT = '/dsh-trpg/mp/mode';
    const MP_TRANSFER_HOST_ENDPOINT = '/dsh-trpg/mp/transfer-host';

    const RESUME_TEXT = '继续跑团，读取存档。';

    const WIZARD_GENRES = [
      { id: 'fantasy', label: '奇幻冒险', desc: '古城遗迹、迷雾委托与旅途羁绊', hint: '边境古城近来频现迷雾与失踪委托，一封署名不明的羊皮信将旅人引向废弃钟楼。' },
      { id: 'cyberpunk', label: '赛博都市', desc: '霓虹雨夜、义体黑客与巨企暗影', hint: '霓虹雨夜的下城区，一段加密记忆芯片在黑市流转，巨企安保已封锁第三街区。' },
      { id: 'mystery', label: '悬疑调查', desc: '孤岛旧案、封锁现场与蛛丝马迹', hint: '暴风雨切断了海岛庄园与外界的联络，午夜钟声响起后，收藏室里的关键证物不翼而飞。' },
      { id: 'xianxia', label: '仙侠江湖', desc: '山门奇遇、古碑异象与快意恩仇', hint: '山门大比前夕，尘封多年的古碑忽然浮现裂纹，山下客栈聚集了各怀心思的江湖客。' },
      { id: 'space', label: '太空歌剧', desc: '星舰远航、未知星域与古老信标', hint: '远航勘探船在未知星域接收到古老跃迁信标的求救脉冲，休眠舱逐一唤醒船员。' },
      { id: 'custom', label: '自定义', desc: '完全自由的世界观与题材', hint: '' },
    ];

    const WIZARD_RULES = [
      { id: 'narrative', label: '纯叙事无数值', desc: '专注剧情抉择、线索推理与人物关系，不设血条和复杂加值，仅关键悬念按需掷骰。' },
      { id: 'd20-light', label: 'D20 轻检定 + HP/资源', desc: '采用 1d20 + 修正 vs DC 轻检定（支持优势/劣势），角色自带生命值与精力条。' },
      { id: 'custom-bars', label: '自定义属性与资源条', desc: '自由编辑角色的属性与资源条名称（如生命 / 理智 / 灵力 / 信用点）及初始上限。' },
    ];

    const TONE_OPTIONS = [
      '悬疑紧凑',
      '轻松幽默',
      '硬核博弈',
      '群像羁绊',
      '探索解谜',
      '热血冒险',
      '诡秘怪谈',
      '细腻日常',
    ];

    const DEFAULT_DIRECTION_TEXT =
      '以玩家主角为中心的故事。按场景和在场情况分配戏份，不必每轮所有人都说话；不在场的角色不给台词。恋爱自由但不强行配对，不写露骨内容；角色均为成年人。';

    const DICT = {
      zh: {
        'nav.label': '跑团台',
        'page.eyebrow': '跑团台 · 持久存档与多人联机',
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
        'page.note': '在「总览」点选选项即可行动：单人模式唤醒本机 AI 主持人，联机模式自动汇总至房间。',
        'page.fontcredit': '字体：Maple Mono CN SemiBold（SIL OFL 1.1）',
        'tab.overview': '总览',
        'tab.player': '主角卡',
        'tab.party': '同队',
        'tab.clues': '线索簿',
        'tab.choices': '选择',
        'tab.log': '战报',
        'tab.rolls': '骰点',
        'tab.mp': '联机',
        'tabs.label': '跑团视图',
        'campaign.current': '当前跑团',
        'campaign.select': '选择跑团',
        'campaign.new': '向导创团 / 新建团',
        'campaign.cancel': '收起向导',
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
        'overview.customPlaceholder': '或者，写一句你想做的事……',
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
        'party.title': '同队',
        'party.empty': '还没有队友。',
        'character.title': '主角卡',
        'character.missing': '这个团还没有主角卡。',
        'actor.ageUnit': '岁',
      },
      en: {
        'nav.label': 'TRPG Desk',
        'page.eyebrow': 'TRPG Desk · Persistent Saves & Multiplayer',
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
        'page.note': 'Pick a choice in Overview to act: solo mode wakes your local AI GM; multiplayer submits to your party room.',
        'page.fontcredit': 'Typeface: Maple Mono CN SemiBold (SIL OFL 1.1)',
        'tab.overview': 'Overview',
        'tab.player': 'Hero',
        'tab.party': 'Party',
        'tab.clues': 'Clues',
        'tab.choices': 'Choices',
        'tab.log': 'Journal',
        'tab.rolls': 'Rolls',
        'tab.mp': 'Multiplayer',
        'tabs.label': 'TRPG views',
        'campaign.current': 'Current table',
        'campaign.select': 'Choose a table',
        'campaign.new': 'Campaign Wizard / New',
        'campaign.cancel': 'Close wizard',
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
        'party.title': 'Party',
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
        // fall through to textarea + execCommand fallback for Android WebView & non-HTTPS LAN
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

    const CSS = [
      '.dt-page { background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); min-height: 100%; overflow-y: auto; overflow-x: hidden; }',
      '.dt-font-maple, .dt-font-maple button, .dt-font-maple input, .dt-font-maple select, .dt-font-maple textarea { font-family: "Maple Mono CN", "Cascadia Mono", "Cascadia Code", Consolas, "Microsoft YaHei", monospace; }',
      '.dt-font-maple { font-weight: 600; }',
      '.dt-page * { box-sizing: border-box; }',
      '.dt-shell { max-width: 1100px; width: 100%; min-width: 0; margin: 0 auto; padding: 26px 28px calc(48px + env(safe-area-inset-bottom, 0px)); }',
      '.dt-head { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-start; gap: 16px; margin-bottom: 12px; min-width: 0; max-width: 100%; }',
      '.dt-deskbar { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; justify-content: space-between; border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px; padding: 8px 12px; margin: 10px 0 0; background: var(--dsw-alias-bg-layer-1); min-width: 0; max-width: 100%; }',
      '.dt-deskbar-pick { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; min-width: 0; }',
      '.dt-select { max-width: 100%; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); padding: 8px 10px; font: inherit; font-size: 15px; }',
      '.dt-wizard { margin: 14px 0; border: 1px solid var(--dsw-alias-border-selected); }',
      '.dt-steps { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; margin: 12px 0 16px; }',
      '.dt-step-btn { appearance: none; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-secondary); padding: 9px 10px; font: inherit; font-size: 14px; text-align: left; cursor: pointer; }',
      '.dt-step-btn.dt-on { border-color: var(--dsw-alias-border-selected); background: var(--dsw-alias-interactive-bg-active); color: var(--dsw-alias-label-primary); }',
      '.dt-preset-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(165px, 1fr)); gap: 10px; margin: 10px 0 14px; }',
      '.dt-preset { appearance: none; border: 1px solid var(--dsw-alias-border-l1); border-radius: 11px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); padding: 11px 12px; font: inherit; text-align: left; cursor: pointer; display: flex; flex-direction: column; gap: 4px; }',
      '.dt-preset:hover { background: var(--dsw-alias-interactive-bg-hover); }',
      '.dt-preset.dt-on { border-color: var(--dsw-alias-border-selected); background: var(--dsw-alias-interactive-bg-active); }',
      '.dt-preset-title { font-size: 16px; font-weight: 650; }',
      '.dt-preset-desc { font-size: 13px; color: var(--dsw-alias-label-secondary); line-height: 1.5; }',
      '.dt-chip-row { display: flex; flex-wrap: wrap; gap: 8px; margin: 8px 0 12px; }',
      '.dt-chip { appearance: none; border: 1px solid var(--dsw-alias-border-l2); border-radius: 999px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-secondary); padding: 5px 13px; font: inherit; font-size: 14px; cursor: pointer; }',
      '.dt-chip.dt-on { border-color: var(--dsw-alias-border-selected); background: var(--dsw-alias-interactive-bg-active); color: var(--dsw-alias-label-primary); }',
      '.dt-stat-editor { display: flex; flex-direction: column; gap: 8px; margin-top: 10px; padding: 12px; border-radius: 10px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-base); }',
      '.dt-stat-row { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }',
      '.dt-field { display: flex; flex-direction: column; gap: 5px; flex: 1 1 180px; margin-top: 9px; }',
      '.dt-field .dt-input { flex: 0 0 auto; width: 100%; }',
      '.dt-field-row { display: flex; gap: 10px; flex-wrap: wrap; }',
      '.dt-textarea { resize: vertical; min-height: 76px; }',
      '.dt-check-row { display: flex; align-items: center; gap: 8px; margin-top: 10px; font-size: 15px; cursor: pointer; }',
      '.dt-eyebrow { font-size: 13px; letter-spacing: .12em; text-transform: uppercase; font-weight: 650; color: var(--dsw-alias-label-secondary); }',
      '.dt-title { margin: 6px 0 4px; font-size: 34px; line-height: 1.2; letter-spacing: -.02em; font-weight: 650; }',
      '.dt-episode { color: var(--dsw-alias-label-secondary); font-size: 17px; margin-top: 2px; }',
      '.dt-toptools { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }',
      '.dt-btn { appearance: none; border: 1px solid var(--dsw-alias-border-l2); border-radius: 9px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); padding: 8px 14px; font: inherit; font-size: 14px; line-height: 1.4; cursor: pointer; }',
      '.dt-btn:hover { background: var(--dsw-alias-interactive-bg-hover); }',
      '.dt-btn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }',
      '.dt-btn:disabled { opacity: .55; cursor: not-allowed; }',
      '.dt-btn.dt-primary { border-color: var(--dsw-alias-border-selected); background: var(--dsw-alias-interactive-bg-active); font-weight: 650; }',
      '.dt-btn.dt-danger { border-color: var(--dsw-alias-state-error-primary); color: var(--dsw-alias-state-error-primary); }',
      '.dt-meta { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; font-size: 14px; color: var(--dsw-alias-label-secondary); }',
      '.dt-pill { display: inline-flex; align-items: center; gap: 5px; border-radius: 999px; padding: 2px 10px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); font-size: 13px; line-height: 1.6; color: var(--dsw-alias-label-secondary); }',
      '.dt-pill.dt-good { color: var(--dsw-alias-state-success-primary); border-color: var(--dsw-alias-state-success-primary); }',
      '.dt-pill.dt-warn { color: var(--dsw-alias-state-warn-primary); border-color: var(--dsw-alias-state-warn-primary); }',
      '.dt-pill.dt-bad { color: var(--dsw-alias-state-error-primary); border-color: var(--dsw-alias-state-error-primary); }',
      '.dt-pill.dt-accent { color: var(--dsw-alias-brand-primary); border-color: var(--dsw-alias-brand-primary); }',
      '.dt-banner { border: 1px solid var(--dsw-alias-state-warn-primary); color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-1); border-radius: 10px; padding: 11px 14px; margin: 12px 0; font-size: 15px; display: flex; flex-wrap: wrap; gap: 10px; align-items: center; justify-content: space-between; }',
      '.dt-banner.dt-banner-accent { border-color: var(--dsw-alias-border-selected); }',
      '.dt-tabs { display: flex; flex-wrap: wrap; gap: 3px; border-bottom: 1px solid var(--dsw-alias-border-l1); margin: 14px 0 18px; padding-bottom: 7px; }',
      '.dt-tab { appearance: none; border: 1px solid transparent; background: transparent; color: var(--dsw-alias-label-secondary); border-radius: 9px; padding: 8px 14px; font: inherit; font-size: 15px; cursor: pointer; }',
      '.dt-tab:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }',
      '.dt-tab.dt-on { background: var(--dsw-alias-interactive-bg-active); border-color: var(--dsw-alias-border-selected); color: var(--dsw-alias-label-primary); font-weight: 650; }',
      '.dt-stack { display: flex; flex-direction: column; gap: 14px; }',
      '.dt-cols { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 14px; }',
      '.dt-card { border: 1px solid var(--dsw-alias-border-l1); border-radius: 14px; background: var(--dsw-alias-card-fill); padding: 18px 20px; }',
      '.dt-card.dt-scene { border-color: var(--dsw-alias-border-selected); background: var(--dsw-alias-bg-layer-1); }',
      '.dt-kicker2 { font-size: 13px; letter-spacing: .06em; font-weight: 650; color: var(--dsw-alias-label-secondary); text-transform: uppercase; }',
      '.dt-h2 { font-size: 23px; line-height: 1.35; font-weight: 650; margin: 5px 0 8px; }',
      '.dt-h3 { font-size: 18px; line-height: 1.35; font-weight: 650; margin: 0 0 8px; }',
      '.dt-p { font-size: 17px; line-height: 1.8; color: var(--dsw-alias-label-secondary); margin: 7px 0; }',
      '.dt-context-wrap { border-left: 2px solid var(--dsw-alias-border-selected); padding: 2px 0 2px 14px; margin: 14px 0 0; }',
      '.dt-context { white-space: pre-line; font-size: 17px; line-height: 1.9; color: var(--dsw-alias-label-secondary); margin: 0; }',
      '.dt-quote { font-size: 16px; line-height: 1.8; color: var(--dsw-alias-label-secondary); border-left: 2px solid var(--dsw-alias-border-selected); padding: 2px 0 2px 12px; margin: 10px 0 0; }',
      '.dt-label { color: var(--dsw-alias-label-secondary); font-size: 14px; }',
      '.dt-choices { display: flex; flex-direction: column; gap: 6px; margin: 10px 0 0; padding: 0; list-style: none; }',
      '.dt-choices + .dt-custom { margin-top: 12px; }',
      '.dt-choice { border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-base); border-radius: 10px; overflow: hidden; }',
      '.dt-choice-btn { display: flex; width: 100%; gap: 10px; align-items: baseline; border: 0; background: transparent; color: var(--dsw-alias-label-primary); padding: 11px 14px; font: inherit; font-size: 17px; line-height: 1.65; text-align: left; cursor: pointer; }',
      '.dt-choice-btn:hover { background: var(--dsw-alias-interactive-bg-hover); }',
      '.dt-choice-btn:disabled { cursor: not-allowed; opacity: .55; }',
      '.dt-choice-context { display: block; margin-top: 4px; color: var(--dsw-alias-label-secondary); font-size: 14px; line-height: 1.65; }',
      '.dt-choice-check { display: flex; gap: 10px; align-items: flex-start; padding: 11px 14px; cursor: pointer; color: var(--dsw-alias-label-primary); font-size: 17px; line-height: 1.65; }',
      '.dt-choice-check input { flex: 0 0 auto; margin: 4px 0 0; accent-color: var(--dsw-alias-brand-primary); cursor: pointer; }',
      '.dt-choice-check:hover, .dt-choice-check.dt-picked { background: var(--dsw-alias-interactive-bg-hover); }',
      '.dt-choice-check.dt-locked { opacity: .55; cursor: not-allowed; }',
      '.dt-custom { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin-top: 8px; }',
      '.dt-input { flex: 1 1 180px; min-width: 0; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; padding: 9px 12px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font: inherit; font-size: 15px; line-height: 1.5; }',
      '.dt-input::placeholder { color: var(--dsw-alias-label-tertiary); }',
      '.dt-input:focus { outline: 2px solid var(--dsw-alias-border-selected); outline-offset: 1px; }',
      '.dt-input:disabled { opacity: .55; }',
      '.dt-choice-n { color: var(--dsw-alias-brand-primary); font-weight: 650; font-variant-numeric: tabular-nums; }',
      '.dt-meters { display: flex; flex-direction: column; gap: 6px; margin: 10px 0; }',
      '.dt-meter-top { display: flex; justify-content: space-between; gap: 8px; font-size: 14px; color: var(--dsw-alias-label-secondary); margin-bottom: 3px; }',
      '.dt-meter-track { height: 7px; border-radius: 99px; background: var(--dsw-alias-bg-skeleton); overflow: hidden; }',
      '.dt-meter-fill { height: 100%; border-radius: 99px; background: var(--dsw-alias-brand-primary); }',
      '.dt-meter-fill.dt-hp { background: var(--dsw-alias-state-success-primary); }',
      '.dt-attr-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; margin: 10px 0 12px; }',
      '.dt-attr { border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; padding: 7px 8px; text-align: center; background: var(--dsw-alias-bg-base); }',
      '.dt-attr-v { font-size: 21px; font-weight: 650; line-height: 1.2; }',
      '.dt-attr-k { font-size: 13px; color: var(--dsw-alias-label-secondary); }',
      '.dt-tags { display: flex; flex-wrap: wrap; gap: 6px; margin: 7px 0; }',
      '.dt-list { margin: 5px 0 0; padding-left: 18px; font-size: 16px; line-height: 1.75; color: var(--dsw-alias-label-secondary); }',
      '.dt-ability { border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; padding: 9px 11px; background: var(--dsw-alias-bg-base); margin-top: 6px; }',
      '.dt-ability-head { display: flex; flex-wrap: wrap; gap: 7px; align-items: baseline; }',
      '.dt-ability-name { font-weight: 650; font-size: 16px; color: var(--dsw-alias-label-primary); }',
      '.dt-ability-text { font-size: 15px; line-height: 1.7; color: var(--dsw-alias-label-secondary); margin-top: 4px; }',
      '.dt-clue { display: grid; grid-template-columns: 34px minmax(0, 1fr); gap: 10px; }',
      '.dt-clue-n { color: var(--dsw-alias-brand-primary); font-weight: 650; font-size: 17px; font-variant-numeric: tabular-nums; }',
      '.dt-log-entry { display: grid; grid-template-columns: 42px minmax(0, 1fr); gap: 10px; padding: 12px 0; border-bottom: 1px solid var(--dsw-alias-border-l1); }',
      '.dt-log-entry:last-child { border-bottom: none; }',
      '.dt-log-seq { color: var(--dsw-alias-label-secondary); font-size: 14px; font-variant-numeric: tabular-nums; padding-top: 3px; }',
      '.dt-log-title { font-size: 17px; font-weight: 650; margin: 0 0 4px; }',
      '.dt-log-text { font-size: 16px; line-height: 1.75; color: var(--dsw-alias-label-secondary); margin: 0; }',
      '.dt-log-meta { font-size: 13px; color: var(--dsw-alias-label-secondary); margin-top: 5px; display: flex; gap: 8px; flex-wrap: wrap; }',
      '.dt-roll { border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px; background: var(--dsw-alias-card-fill); padding: 12px 14px; display: grid; grid-template-columns: 60px minmax(0, 1fr); gap: 12px; align-items: center; }',
      '.dt-roll-total { font-size: 24px; line-height: 1; font-weight: 650; text-align: center; font-variant-numeric: tabular-nums; }',
      '.dt-roll-total.dt-ok { color: var(--dsw-alias-state-success-primary); }',
      '.dt-roll-total.dt-no { color: var(--dsw-alias-state-error-primary); }',
      '.dt-roll-head { display: flex; gap: 7px; align-items: baseline; flex-wrap: wrap; font-size: 16px; }',
      '.dt-roll-detail { font-size: 14px; color: var(--dsw-alias-label-secondary); line-height: 1.6; margin-top: 3px; font-variant-numeric: tabular-nums; }',
      '.dt-mp-roomrow { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 10px; padding: 11px 13px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-base); }',
      '.dt-mp-bar { border: 1px solid var(--dsw-alias-border-selected); border-radius: 11px; padding: 10px 13px; margin-bottom: 12px; background: var(--dsw-alias-bg-base); display: flex; flex-direction: column; gap: 7px; }',
      '.dt-iframe-wrap { margin-top: 12px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 12px; overflow: hidden; background: var(--dsw-alias-bg-base); }',
      '.dt-iframe { width: 100%; height: 540px; border: 0; display: block; }',
      '.dt-footer { margin-top: 20px; padding-top: 12px; border-top: 1px solid var(--dsw-alias-border-l1); font-size: 14px; line-height: 1.65; color: var(--dsw-alias-label-secondary); }',
      '.dt-fontcredit { margin-top: 8px; font-size: 12px; line-height: 1.5; color: var(--dsw-alias-label-tertiary); }',
      '.dt-loading { min-height: 55vh; display: flex; align-items: center; justify-content: center; flex-direction: column; gap: 12px; color: var(--dsw-alias-label-secondary); font-size: 17px; }',
      '.dt-empty { font-size: 16px; line-height: 1.75; color: var(--dsw-alias-label-secondary); margin: 5px 0; }',
      '.dt-details { margin-top: 10px; }',
      '.dt-details > summary { cursor: pointer; font-size: 14px; color: var(--dsw-alias-label-secondary); }',
      '@media (max-width: 768px) {',
      '  .dt-shell { padding: 16px 12px calc(24px + env(safe-area-inset-bottom, 0px)); }',
      '  .dt-head { flex-direction: column; align-items: stretch; gap: 10px; }',
      '  .dt-toptools { width: 100%; min-width: 0; }',
      '  .dt-deskbar { flex-direction: column; align-items: stretch; gap: 8px; }',
      '  .dt-deskbar-pick { width: 100%; min-width: 0; }',
      '  .dt-deskbar-pick .dt-select { flex: 1 1 auto; width: 100%; min-width: 0; }',
      '  .dt-tabs { flex-wrap: nowrap; overflow-x: auto; -webkit-overflow-scrolling: touch; white-space: nowrap; scrollbar-width: none; gap: 6px; margin: 12px -4px 14px; padding: 2px 4px 8px; }',
      '  .dt-tabs::-webkit-scrollbar { display: none; }',
      '  .dt-tab { flex: 0 0 auto; min-height: 44px; display: inline-flex; align-items: center; justify-content: center; padding: 8px 14px; touch-action: manipulation; }',
      '  .dt-btn, .dt-choice-btn, .dt-choice-check, .dt-step-btn, .dt-preset, .dt-chip { min-height: 44px; touch-action: manipulation; }',
      '  .dt-input, .dt-select, .dt-textarea { font-size: 16px; min-height: 44px; max-width: 100%; }',
      '  .dt-cols, .dt-preset-grid { grid-template-columns: 1fr; }',
      '  .dt-steps { grid-template-columns: repeat(2, minmax(0, 1fr)); }',
      '  .dt-field-row { flex-direction: column; gap: 6px; }',
      '  .dt-field { flex: 1 1 auto; width: 100%; min-width: 0; }',
      '  .dt-attr-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }',
      '  .dt-card { min-width: 0; max-width: 100%; padding: 16px 14px; }',
      '  .dt-custom { flex-direction: column; align-items: stretch; padding-bottom: calc(16px + env(safe-area-inset-bottom, 0px)); }',
      '  .dt-custom .dt-btn { width: 100%; }',
      '  .dt-iframe { height: 420px; }',
      '}',
      '@media (max-width: 480px) {',
      '  .dt-shell { padding: 12px 10px calc(24px + env(safe-area-inset-bottom, 0px)); }',
      '  .dt-title { font-size: 24px; word-break: break-word; }',
      '  .dt-episode { font-size: 15px; }',
      '  .dt-h2 { font-size: 20px; }',
      '  .dt-card { padding: 14px 12px; border-radius: 12px; }',
      '  .dt-steps { grid-template-columns: 1fr; }',
      '  .dt-mp-roomrow { flex-direction: column; align-items: stretch; }',
      '  .dt-mp-roomrow .dt-btn { width: 100%; }',
      '  .dt-roll { grid-template-columns: 50px minmax(0, 1fr); gap: 10px; }',
      '  .dt-roll-total { font-size: 20px; }',
      '}',
    ].join('\n');

    function Badge(props) {
      return h('span', { className: `dt-pill${props.tone ? ` dt-${props.tone}` : ''}` }, props.children);
    }

    function Meter(props) {
      const width = `${pct(props.value, props.max)}%`;
      return h('div', null,
        h('div', { className: 'dt-meter-top' },
          h('span', null, props.label),
          h('span', null, `${text(props.value, '0')} / ${text(props.max, '0')}`),
        ),
        h('div', { className: 'dt-meter-track' },
          h('div', { className: `dt-meter-fill${props.hp ? ' dt-hp' : ''}`, style: { width } }),
        ),
      );
    }

    function genericStats(actor) {
      if (!actor || typeof actor !== 'object') return [];
      const skip = new Set([
        'name', 'age', 'role', 'path', 'realm', 'attributes', 'hp', 'maxHp', 'qi', 'maxQi',
        'guard', 'resolve', 'skills', 'items', 'abilities', 'tags', 'conditions', 'status',
        'note', 'quote', 'pages', 'school', 'id', 'gender', 'title', 'avatar', 'englishName', 'customStats',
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
      return out;
    }

    function MiniActor(props) {
      const a = props.actor || {};
      const activeConditions = actorConditions(a);
      const hasHp = a.hp !== undefined && a.maxHp !== undefined;
      const hasQi = a.qi !== undefined && a.maxQi !== undefined;
      const extraBars = genericStats(a).filter((s) => s.max !== undefined && s.max !== null);
      return h('div', { className: 'dt-card' },
        h('div', { style: { display: 'flex', gap: '8px', alignItems: 'baseline', flexWrap: 'wrap', marginBottom: '2px' } },
          h('div', { className: 'dt-h3' }, text(a.name)),
          a.role ? h('span', { className: 'dt-label' }, a.role) : null,
          activeConditions.length ? h(Badge, { tone: 'warn' }, activeConditions.join('、')) : null,
        ),
        h('div', { className: 'dt-label', style: { marginBottom: '8px' } }, [a.school, a.path].filter(Boolean).join(' · ') || '—'),
        (hasHp || hasQi || extraBars.length > 0) ? h('div', { className: 'dt-meters' },
          hasHp ? h(Meter, { label: tr('label.hp'), value: a.hp, max: a.maxHp, hp: true }) : null,
          hasQi ? h(Meter, { label: tr('label.qi'), value: a.qi, max: a.maxQi }) : null,
          ...extraBars.map((bar, idx) => h(Meter, { key: `mbar-${idx}`, label: bar.label, value: bar.value, max: bar.max, hp: bar.hp })),
        ) : h('div', { className: 'dt-label' }, (Array.isArray(a.tags) && a.tags.length ? a.tags.join(' · ') : (a.note || a.role || '纯叙事角色'))),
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
      const attributes = a.attributes && typeof a.attributes === 'object' ? Object.entries(a.attributes) : [];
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

      return h('article', { className: 'dt-card' },
        h('div', { className: 'dt-meta', style: { justifyContent: 'space-between' } },
          h('span', { className: 'dt-kicker2' }, props.kicker || tr('character.title')),
          activeConditions.length ? h(Badge, { tone: 'warn' }, activeConditions.join('、')) : h(Badge, { tone: 'good' }, tr('label.normal')),
        ),
        h('div', { style: { display: 'flex', gap: '10px', alignItems: 'baseline', flexWrap: 'wrap' } },
          h('h2', { className: 'dt-h2', style: { marginBottom: '0' } }, text(a.name)),
          h('span', { className: 'dt-label' }, [a.school, a.age ? `${a.age} ${tr('actor.ageUnit')}` : ''].filter(Boolean).join(' · ')),
        ),
        a.role ? h('div', { className: 'dt-label', style: { marginTop: '3px' } }, `${a.role}${a.realm ? ` · ${a.realm}` : ''}`) : null,
        tags.length ? h('div', { className: 'dt-tags' }, ...tags.map((tag, i) => h(Badge, { key: `tag-${i}`, tone: i === 0 ? 'accent' : undefined }, tag))) : null,
        hasPathInfo ? h('div', { className: 'dt-label', style: { marginTop: '6px' } }, `${tr('label.path')}　${a.path || '—'}　·　${tr('label.realm')}　${a.realm || '—'}`) : null,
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
            ...attributes.map(([key, value]) => h('div', { key, className: 'dt-attr' },
              h('div', { className: 'dt-attr-v' }, text(value)),
              h('div', { className: 'dt-attr-k' }, key),
            )),
          ),
        ) : null,
        h('div', { className: 'dt-label', style: { marginBottom: '4px', marginTop: '6px' } },
          `${tr('label.skills')}　${skills.length ? skills.join(' · ') : '—'}`),
        pages.length ? h('div', null,
          h('div', { className: 'dt-label', style: { marginTop: '9px', marginBottom: '4px' } }, tr('label.pages')),
          h('div', { className: 'dt-tags' }, ...pages.map((page, i) => h(Badge, { key: `page-${i}`, tone: page === '空白' ? undefined : 'accent' }, `${i + 1}. ${page}`))),
        ) : null,
        h('div', { className: 'dt-kicker2', style: { marginTop: '14px' } }, tr('label.abilities')),
        abilities.length ? h('div', null, ...abilities.map((ability, index) => h('div', { key: `ability-${index}`, className: 'dt-ability' },
          h('div', { className: 'dt-ability-head' },
            h('span', { className: 'dt-ability-name' }, text(ability.name)),
            ability.cost ? h(Badge, null, `${tr('label.cost')} ${ability.cost}`) : null,
          ),
          ability.text ? h('div', { className: 'dt-ability-text' }, ability.text) : null,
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
        toneTags: ['悬疑紧凑', '探索解谜'],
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
              h('span', { className: 'dt-preset-desc' }, '先进第一幕情境，与主持人边聊边定主角身份、特质与能力。'),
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
              placeholder: '可留空；或写如“希望开场有一位熟悉当地情报的搭档同行”',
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
            h('h2', { className: 'dt-h2', style: { marginBottom: '2px' } }, '从零定制你的跑团剧本'),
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
          if (m && m.id) allActors.push({ id: m.id, name: m.name || m.id, role: m.role || '同伴' });
        }
      }

      const members = roomObj && Array.isArray(roomObj.members) ? roomObj.members : [];
      const roundSubs = roomObj && roomObj.currentRound && Array.isArray(roomObj.currentRound.submissions)
        ? roomObj.currentRound.submissions
        : [];
      const hostMember = members.find((m) => roomObj && m.clientId === roomObj.hostClientId) || null;
      const canTakeOverHost = Boolean(activeRoom && !activeRoom.isHost && hostMember && hostMember.online === false);

      return h('div', { className: 'dt-stack' },
        /* 1. 服务器连接与 Web 管理台入口 */
        h('section', { className: 'dt-card' },
          h('div', { className: 'dt-meta', style: { justifyContent: 'space-between', marginBottom: '8px' } },
            h('div', null,
              h('div', { className: 'dt-kicker2' }, '多人联机同步服'),
              h('h2', { className: 'dt-h2', style: { marginBottom: '0' } }, '连接与 Web 管理控制台'),
            ),
            connected
              ? h(Badge, { tone: 'good' }, `已连接 · ${mpStatus.serverUrl}`)
              : h(Badge, { tone: 'warn' }, '未连接联机服'),
          ),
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
            h('span', null, `服务版本 v${mpStatus.serverHealth.version || '1.2.0'}`),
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

        /* 2. 未在房间时：创建联机房 或 加入已有房间 */
        connected && !activeRoom ? h('div', { className: 'dt-cols' },
          h('section', { className: 'dt-card' },
            h('div', { className: 'dt-kicker2' }, '我是房主（本机 AI GM 主持）'),
            h('h3', { className: 'dt-h3', style: { marginTop: '4px' } }, '把当前团开成联机房'),
            h('p', { className: 'dt-label', style: { lineHeight: 1.6 } },
              state && !state.empty && state.campaign
                ? `当前将共享跑团：《${state.campaign.title || state.campaign.id}》（修订 ${state.revision ?? 0}）。只需房主一人的 DSH 担任 AI GM，好友可通过插件或浏览器直接参团。`
                : '当前尚未选择本地跑团，建议先用上方四步向导创团后再开房，或直接创建一个空白房间。',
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

        /* 3. 已在房间内：房间控制台、队友状态、认领/自建角色卡 */
        activeRoom ? h('section', { className: 'dt-card' },
          h('div', { style: { display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '10px' } },
            h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' } },
              h('h2', { className: 'dt-h2', style: { margin: 0 } }, `房间 ${activeRoom.roomCode}`),
              activeRoom.isHost
                ? h(Badge, { tone: 'accent' }, '我是房主（本机 AI GM 主持）')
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

          /* 房主控制栏 */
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

          /* 小队成员与本拍表态状态 */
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

          /* 角色认领与自建角色卡 */
          h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', marginTop: '18px', marginBottom: '8px', gap: '8px' } },
            h('div', { className: 'dt-kicker2' }, '角色认领与新建我的角色卡'),
            h('button', {
              type: 'button',
              className: 'dt-btn',
              disabled: mpBusy,
              onClick: () => setShowCreateChar((v) => !v),
            }, showCreateChar ? '收起自建角色卡' : '+ 新建我的角色卡并认领'),
          ),
          allActors.length ? h('div', { className: 'dt-cols' },
            ...allActors.map((actor) => {
              const holder = members.find((m) => m.claimedActorId === actor.id) || null;
              const heldByMe = holder && holder.clientId === mpStatus.clientId;
              const heldByOther = holder && !heldByMe;
              return h('div', { key: actor.id, className: 'dt-mp-roomrow' },
                h('div', null,
                  h('strong', null, actor.name),
                  h('div', { className: 'dt-label' }, `${actor.role}${holder ? ` · 操控者：${holder.nickname}` : ' · 空闲可认领'}`),
                ),
                heldByMe
                  ? h('button', {
                    type: 'button',
                    className: 'dt-btn',
                    disabled: mpBusy,
                    onClick: () => callMpPost(MP_CLAIM_ENDPOINT, 'mp-claim', { actorId: null }),
                  }, '取消认领')
                  : h('button', {
                    type: 'button',
                    className: 'dt-btn dt-primary',
                    disabled: mpBusy || Boolean(heldByOther),
                    onClick: () => callMpPost(MP_CLAIM_ENDPOINT, 'mp-claim', { actorId: actor.id }),
                  }, heldByOther ? '已被认领' : '认领角色'),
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
      return h('div', { className: 'dt-mp-bar' },
        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' } },
          h('div', { style: { display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' } },
            h(Badge, { tone: 'accent' }, `联机房 ${activeRoom.roomCode}`),
            h(Badge, null, activeRoom.isHost ? '房主主持' : '队员同步'),
            h(Badge, null, roomObj.turnMode === 'instant' ? '即点即推' : '全员表态'),
          ),
          h('button', { type: 'button', className: 'dt-btn', onClick: onOpenMpTab }, '房间与角色设置 →'),
        ),
        members.length ? h('div', { className: 'dt-tags', style: { margin: 0 } },
          ...members.map((m) => {
            const ready = subs.some((s) => s.clientId === m.clientId);
            return h(Badge, { key: m.clientId, tone: ready ? 'good' : 'warn' },
              `${m.nickname || m.clientId} · ${ready ? '已表态' : '思考中'}`);
          }),
        ) : null,
      );
    }

    function SceneCard(props) {
      const s = props.scene || {};
      const choices = Array.isArray(s.choices) ? s.choices : [];
      const choiceContexts = Array.isArray(s.choiceContexts) ? s.choiceContexts : [];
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
        s.context ? h('div', { className: 'dt-context-wrap' },
          h('div', { className: 'dt-context' }, s.context),
        ) : null,
        h('div', { style: { marginTop: '14px' } },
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
      if (!c) return h('div', { className: 'dt-card' }, h('div', { className: 'dt-kicker2' }, tr('overview.clock')), h('p', { className: 'dt-empty' }, tr('overview.noClock')));
      const value = Number(c.value) || 0;
      const max = Number(c.max) || 0;
      const width = `${pct(value, max)}%`;
      return h('div', { className: 'dt-card' },
        h('div', { className: 'dt-kicker2' }, tr('overview.clock')),
        h('div', { className: 'dt-h3', style: { marginTop: '5px' } }, text(c.label, tr('overview.clock'))),
        h('div', { className: 'dt-meter-top' }, h('span', null, c.note || ''), h('span', null, `${value}/${max}`)),
        h('div', { className: 'dt-meter-track' }, h('div', { className: 'dt-meter-fill dt-hp', style: { width } })),
      );
    }

    function Overview(props) {
      const state = props.state || {};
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

      return h('div', { className: 'dt-stack' },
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
          h('div', { className: 'dt-meta', style: { marginTop: '7px', color: 'var(--dsw-alias-label-primary)', fontSize: '15px', fontWeight: 600 } }, `${clues.length} ${tr('clues.count')}`),
          h('div', { className: 'dt-tags', style: { marginTop: '8px' } }, ...clues.slice(0, 8).map((c, i) => h(Badge, { key: c.id || `clue-${i}` }, c.title))),
        ) : null,
        h(ClockCard, { clock: state.clock }),
      );
    }

    function ClueList(props) {
      const clues = Array.isArray(props.clues) ? props.clues : [];
      if (!clues.length) return h('p', { className: 'dt-empty' }, tr('clues.empty'));
      return h('div', { className: 'dt-stack' },
        ...clues.map((clue, index) => h('article', { key: clue.id || `clue-${index}`, className: 'dt-card' },
          h('div', { className: 'dt-clue' },
            h('div', { className: 'dt-clue-n' }, String(index + 1).padStart(2, '0')),
            h('div', null,
              h('div', { style: { display: 'flex', gap: '8px', alignItems: 'baseline', flexWrap: 'wrap' } },
                h('h3', { className: 'dt-h3', style: { margin: 0 } }, text(clue.title)),
                clue.status ? h(Badge, { tone: clue.status.includes('关键') ? 'accent' : undefined }, clue.status) : null,
              ),
              h('p', { className: 'dt-p', style: { marginTop: '5px' } }, text(clue.detail)),
            ),
          ),
        )),
      );
    }

    function ChoiceHistory(props) {
      const history = Array.isArray(props.history) ? props.history.slice().reverse() : [];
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
              h('span', { className: 'dt-kicker2' }, `#${entry.seq ?? '—'}`),
              h(Badge, { tone: entry.source !== 'chat' ? 'accent' : undefined }, tr(srcKey)),
            ),
            h('p', { className: 'dt-p', style: { margin: '8px 0 4px', color: 'var(--dsw-alias-label-primary)', fontSize: '15px' } }, text(entry.text)),
            entry.choiceContext ? h('p', { className: 'dt-label', style: { lineHeight: 1.6, margin: '0 0 6px' } }, entry.choiceContext) : null,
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
      if (!entries.length) return h('p', { className: 'dt-empty' }, tr('log.empty'));
      return h('div', { className: 'dt-card', style: { paddingTop: '4px', paddingBottom: '4px' } },
        ...entries.map((entry) => h('div', { key: entry.seq, className: 'dt-log-entry' },
          h('div', { className: 'dt-log-seq' }, `#${entry.seq}`),
          h('div', null,
            h('div', { className: 'dt-log-title' }, entry.title || kindLabel(entry.kind) || ''),
            h('p', { className: 'dt-log-text' }, text(entry.text)),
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
          const verdict = roll.success === true
            ? (roll.critical ? tr('rolls.critical') : tr('rolls.success'))
            : roll.success === false
              ? (roll.fumble ? tr('rolls.fumble') : tr('rolls.failure'))
              : '';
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
              ),
              h('div', { className: 'dt-roll-detail' }, roll.detail || roll.expression || ''),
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
    /* 主页面 (Page)                                                            */
    /* ---------------------------------------------------------------------- */

    function Page() {
      const [state, setState] = useState(null);
      const [mpStatus, setMpStatus] = useState(null);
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
            const [listResponse, mpResponse] = await Promise.all([
              fetch(CAMPAIGNS_ENDPOINT, { cache: 'no-store', credentials: 'same-origin', signal: sig }),
              fetch(mpUrl, { cache: 'no-store', credentials: 'same-origin', signal: sig }).catch(() => null),
            ]);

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
            const stateUrl = (!isNonHostRoom && listData.activeCampaignId)
              ? `${ENDPOINT}?campaign=${encodeURIComponent(listData.activeCampaignId)}`
              : ENDPOINT;

            const response = await fetch(stateUrl, { cache: 'no-store', credentials: 'same-origin', signal: sig });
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
          || (mpStatus && mpStatus.activeRoom),
        );
        const timer = setInterval(() => {
          if (typeof document === 'undefined' || document.visibilityState !== 'hidden') load(false);
        }, fastPoll ? 1500 : 5000);

        return () => {
          cancelled = true;
          clearInterval(timer);
          if (controller) controller.abort();
        };
      }, [nonce, Boolean(state && state.pendingChoice), Boolean(mpStatus && mpStatus.activeRoom)]);

      useEffect(() => {
        if (!copyMsg) return undefined;
        const timer = setTimeout(() => setCopyMsg(null), 3200);
        return () => clearTimeout(timer);
      }, [copyMsg]);

      useEffect(() => {
        setDraft({ selected: [], custom: '' });
      }, [state && state.revision]);

      useEffect(() => { ensureFontFaceRules(); }, []);

      const onCopyResume = useCallback(() => {
        const title = state && state.campaign && state.campaign.title ? state.campaign.title : '';
        const phrase = title ? `继续跑团，读取《${title}》的存档。` : RESUME_TEXT;
        copyToClipboard(phrase, (ok) => showToast(ok ? tr('page.copied') : tr('page.copyFail')));
      }, [state, showToast]);

      const onCopyOpeningPrompt = useCallback((promptStr) => {
        copyToClipboard(promptStr, (ok) => showToast(ok ? '已复制开场口令！回到对话粘贴发送即可开场。' : '复制失败，请检查剪贴板权限。'));
      }, [showToast]);

      const goBack = useCallback(() => {
        try {
          if (layoutService && typeof layoutService.selectPanel === 'function') layoutService.selectPanel(null);
        } catch (_err) {
          // ignore
        }
      }, []);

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
              ? AbortSignal.timeout(15000)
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
            showToast(data.dispatched ? '本拍小队行动已集齐并送交房主 GM！' : '已提交本拍联机表态，等待其余队友……');
          } else if (data && data.choice && Number.isInteger(data.revision)) {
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

      if (loading && !state) {
        return h('div', { className: 'dt-page dt-font-maple' }, h('style', null, CSS),
          h('div', { className: 'dt-loading', role: 'status', 'aria-live': 'polite' }, h('div', null, tr('page.loading'))));
      }

      if (!state) {
        return h('div', { className: 'dt-page dt-font-maple' }, h('style', null, CSS),
          h('div', { className: 'dt-shell' },
            h('div', { className: 'dt-card', role: 'alert' },
              h('h2', { className: 'dt-h2' }, tr('page.errorTitle')),
              h('p', { className: 'dt-p' }, error || tr('page.loading')),
              h('p', { className: 'dt-p' }, tr('page.errorHelp')),
              h('div', { className: 'dt-toptools', style: { marginTop: '12px' } },
                h('button', { type: 'button', className: 'dt-btn dt-primary', onClick: () => { setLoading(true); triggerRefresh(false); } }, tr('page.retry')),
                h('button', { type: 'button', className: 'dt-btn', onClick: goBack }, tr('page.back')),
              ),
            ),
          ),
        );
      }

      const isEmptyCatalog = Boolean(state.empty) && desk.campaigns.length === 0 && !(mpStatus && mpStatus.activeRoom);

      // 全新安装、尚无任何本地存档且未在联机房时：直接呈现四步创团向导 + 联机参团切换！
      if (isEmptyCatalog) {
        return h('div', { className: 'dt-page dt-font-maple' },
          h('style', null, CSS),
          h('div', { className: 'dt-shell' },
            h('header', { className: 'dt-head' },
              h('div', null,
                h('div', { className: 'dt-eyebrow' }, tr('page.eyebrow')),
                h('h1', { className: 'dt-title' }, '欢迎来到跑团台'),
                h('div', { className: 'dt-episode' }, '通过下方四步向导从零定制你的第一个跑团剧本，或直接连接好友的联机房间参团。'),
              ),
              h('div', { className: 'dt-toptools' },
                h('button', {
                  type: 'button',
                  className: `dt-btn${tab !== 'mp' ? ' dt-primary' : ''}`,
                  onClick: () => setTab('overview'),
                }, '向导创团'),
                h('button', {
                  type: 'button',
                  className: `dt-btn${tab === 'mp' ? ' dt-primary' : ''}`,
                  onClick: () => setTab('mp'),
                }, '多人联机参团'),
                h('button', { type: 'button', className: 'dt-btn', onClick: goBack }, tr('page.back')),
              ),
            ),
            copyMsg ? h('div', { className: 'dt-banner dt-banner-accent', role: 'status' }, copyMsg.text) : null,
            tab === 'mp'
              ? h(MultiplayerPanel, {
                state,
                mpStatus,
                onRefreshAll: triggerRefresh,
                onShowToast: showToast,
              })
              : h(CampaignWizard, {
                wiz,
                setWiz,
                busy: desk.busy,
                error: desk.error,
                mpStatus,
                canCancel: false,
                onSubmit: submitWizard,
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

      const tabs = [
        ['overview', tr('tab.overview')],
        ['player', tr('tab.player')],
        ['party', `${tr('tab.party')}${party.length ? ` ${party.length}` : ''}`],
        ['clues', `${tr('tab.clues')}${clues.length ? ` ${clues.length}` : ''}`],
        ['choices', `${tr('tab.choices')}${choiceHistory.length ? ` ${choiceHistory.length}` : ''}`],
        ['log', tr('tab.log')],
        ['rolls', `${tr('tab.rolls')}${rolls.length ? ` ${rolls.length}` : ''}`],
        ['mp', activeMpRoom ? `${tr('tab.mp')} · ${activeMpRoom.roomCode}` : tr('tab.mp')],
      ];

      let body = null;
      if (tab === 'player') {
        body = player
          ? h(ActorSheet, { actor: player, kicker: tr('character.title') })
          : h('p', { className: 'dt-empty' }, tr('character.missing'));
      } else if (tab === 'party') {
        body = party.length
          ? h('div', { className: 'dt-stack' }, ...party.map((member) => h(ActorSheet, { key: member.id || member.name, actor: member, kicker: tr('party.title') })))
          : h('p', { className: 'dt-empty' }, tr('party.empty'));
      } else if (tab === 'clues') {
        body = h(ClueList, { clues });
      } else if (tab === 'choices') {
        body = h(ChoiceHistory, { history: choiceHistory });
      } else if (tab === 'log') {
        body = h(LogList, { entries: logs });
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
          mpStatus,
          onOpenMpTab: () => setTab('mp'),
        });
      }

      return h('div', { className: 'dt-page dt-font-maple' },
        h('style', null, CSS),
        h('div', { className: 'dt-shell' },
          h('header', { className: 'dt-head' },
            h('div', null,
              h('div', { className: 'dt-eyebrow' }, tr('page.eyebrow')),
              h('h1', { className: 'dt-title' }, text(campaign.title, tr('page.untitled'))),
              h('div', { className: 'dt-episode' }, [campaign.episode, campaign.edition].filter(Boolean).join(' · ')),
              h('div', { className: 'dt-meta', style: { marginTop: '9px' } },
                h(StatusBadge, { status: campaign.status, label: campaign.statusLabel }),
                activeMpRoom ? h(Badge, { tone: 'accent' }, `联机房 ${activeMpRoom.roomCode}（${activeMpRoom.isHost ? '房主' : '队员'}）`) : null,
                h('span', null, `${tr('page.rev')} ${text(state.revision, '0')}`),
                h('span', null, `${tr('page.updated')} ${fmtTime(state.updatedAt)}`),
              ),
            ),
            h('div', { className: 'dt-toptools' },
              h('button', { type: 'button', className: 'dt-btn', onClick: goBack }, tr('page.back')),
              h('button', { type: 'button', className: 'dt-btn', onClick: () => triggerRefresh(false) }, tr('page.refresh')),
              h('button', { type: 'button', className: 'dt-btn dt-primary', onClick: onCopyResume }, tr('page.copy')),
            ),
          ),
          error ? h('div', { className: 'dt-banner', role: 'alert' },
            h('span', null, `${tr('page.stale')} ${error}`),
            h('button', { type: 'button', className: 'dt-btn', onClick: () => triggerRefresh(false) }, tr('page.retry')),
          ) : null,
          copyMsg ? h('div', { className: 'dt-banner dt-banner-accent', role: 'status', 'aria-live': 'polite' }, copyMsg.text) : null,
          h('section', { className: 'dt-deskbar', 'aria-label': tr('campaign.current') },
            h('div', { className: 'dt-deskbar-pick' },
              h('span', { className: 'dt-kicker2' }, tr('campaign.current')),
              activeMpRoom && !activeMpRoom.isHost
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
          !desk.creating && desk.error ? h('div', { className: 'dt-banner', role: 'alert' }, desk.error) : null,
          desk.creating ? h(CampaignWizard, {
            wiz,
            setWiz,
            busy: desk.busy,
            error: desk.error,
            mpStatus,
            canCancel: true,
            onCancel: () => setDesk((p) => ({ ...p, creating: false, error: '' })),
            onSubmit: submitWizard,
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
