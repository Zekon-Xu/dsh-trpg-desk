/* ==========================================================================
   DSH TRPG Desk v2.0 · Mega-Engine Web Console, 20-World Launcher & Play Table
   Zero external dependencies · Works at /, /trpg-hub/, ?embed=1, ?desktop=1
   ========================================================================== */
(function () {
  'use strict';

  const STORAGE_KEYS = {
    CLIENT_ID: 'dsh_trpg_client_id',
    NICKNAME: 'dsh_trpg_nickname',
    TOKENS: 'dsh_trpg_room_tokens',
    ADMIN_PIN: 'dsh_trpg_admin_pin',
  };

  const pathname = window.location.pathname || '/';
  const basePath = pathname === '/trpg-hub' || pathname.startsWith('/trpg-hub/') ? '/trpg-hub' : '';
  const searchParams = new URLSearchParams(window.location.search || '');
  if (searchParams.get('embed') === '1') {
    document.body.setAttribute('data-embed', '1');
  }

  function apiPath(rel) {
    return `./api/${String(rel || '').replace(/^\/+/, '')}`;
  }

  function buildWsUrl(queryObj) {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const qs = new URLSearchParams(queryObj).toString();
    return `${proto}//${window.location.host}${basePath}/ws?${qs}`;
  }

  function buildPlayInviteUrl(roomCode) {
    const rootPath = basePath ? `${basePath}/` : '/';
    return `${window.location.origin}${rootPath}?room=${encodeURIComponent(roomCode)}`;
  }

  function buildConnectSnippet(roomCode) {
    return `${window.location.host}${basePath} ｜ 房间码: ${roomCode}`;
  }

  function getOrCreateClientId() {
    try {
      let id = localStorage.getItem(STORAGE_KEYS.CLIENT_ID);
      if (!id) {
        const rand = (window.crypto && window.crypto.randomUUID)
          ? window.crypto.randomUUID().replace(/-/g, '').slice(0, 12)
          : Math.random().toString(36).slice(2, 14);
        id = `web-${rand}`;
        localStorage.setItem(STORAGE_KEYS.CLIENT_ID, id);
      }
      return id;
    } catch {
      return `web-${Math.random().toString(36).slice(2, 12)}`;
    }
  }

  function loadStoredTokens() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.TOKENS);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  function saveRoomToken(roomCode, token) {
    if (!roomCode) return;
    try {
      const map = loadStoredTokens();
      if (token) map[roomCode.toUpperCase()] = token;
      else delete map[roomCode.toUpperCase()];
      localStorage.setItem(STORAGE_KEYS.TOKENS, JSON.stringify(map));
    } catch { /* ignore */ }
  }

  function getRoomToken(roomCode) {
    if (!roomCode) return '';
    return loadStoredTokens()[roomCode.toUpperCase()] || '';
  }

  function getAdminPin() {
    try { return sessionStorage.getItem(STORAGE_KEYS.ADMIN_PIN) || ''; } catch { return ''; }
  }

  function setAdminPin(pin) {
    try {
      if (pin) sessionStorage.setItem(STORAGE_KEYS.ADMIN_PIN, pin);
      else sessionStorage.removeItem(STORAGE_KEYS.ADMIN_PIN);
    } catch { /* ignore */ }
  }

  function esc(val) {
    if (val === null || val === undefined) return '';
    return String(val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fmtTime(iso) {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }

  function fmtUptime(sec) {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    const pad = (n) => String(n).padStart(2, '0');
    return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
  }

  function pct(val, max) {
    const a = Number(val) || 0;
    const b = Number(max) || 0;
    if (b <= 0) return 0;
    return Math.max(0, Math.min(100, Math.round((a / b) * 100)));
  }

  function showToast(msg, isError = false) {
    const stack = document.getElementById('toast-stack');
    if (!stack) return;
    const item = document.createElement('div');
    item.className = `toast${isError ? ' err' : ''}`;
    item.textContent = msg;
    stack.appendChild(item);
    setTimeout(() => {
      if (item.parentNode) item.parentNode.removeChild(item);
    }, 3400);
  }

  async function copyText(str, okMsg = '已复制到剪贴板') {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(str);
        showToast(okMsg);
        return;
      }
    } catch { /* fallback */ }
    const ta = document.createElement('textarea');
    ta.value = str;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      showToast(okMsg);
    } catch {
      showToast(`请手动复制：${str}`, true);
    } finally {
      document.body.removeChild(ta);
    }
  }

  // Global App State
  const app = {
    mode: 'library', // 'library' | 'play' | 'console'
    clientId: getOrCreateClientId(),
    nickname: (() => {
      try { return localStorage.getItem(STORAGE_KEYS.NICKNAME) || ''; } catch { return ''; }
    })(),
    health: null,
    llmConfig: null,
    llmPresets: [],
    presets: [],
    engineMeta: {},
    presetFilterTag: 'ALL',
    presetSearchQuery: '',
    rooms: [],

    inspectedRoomCode: '',
    inspectedDetail: null,
    inspectedBackups: [],

    // Active Play Room State
    activeRoomCode: '',
    playerToken: '',
    spectatePin: '',
    room: null,
    state: null,
    pendingDispatch: null,
    ws: null,
    wsConnected: false,
    wsReconnectTimer: null,

    claimDrawerOpen: false,
    gmDrawerOpen: false,
    gmRunning: false,
    gmStatusDetail: '',
    gmStreamText: '',

    manualRollerOpen: false,
    diceTumbling: false,
    diceDisplayValue: '20',
    lastRolledResult: null,
    lastRandomToolBanner: '',
    shopCategoryFilter: 'all',

    trpgTab: 'overview',
    draftIndexes: [],
    draftCustom: '',
    submittingChoice: false,
    lastDraftRevision: -1,
  };

  async function apiRequest(relPath, options = {}) {
    const headers = { ...(options.headers || {}) };
    if (options.body && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }
    const adminPin = getAdminPin();
    if (adminPin && !headers['x-admin-pin']) {
      headers['x-admin-pin'] = adminPin;
    }
    if (options.playerToken && !headers['x-player-token']) {
      headers['x-player-token'] = options.playerToken;
    }

    const res = await fetch(apiPath(relPath), {
      method: options.method || 'GET',
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
      credentials: 'same-origin',
      cache: 'no-store',
    });

    let data = null;
    try { data = await res.json(); } catch { data = null; }
    if (!res.ok) {
      const err = new Error((data && data.message) || `请求失败 (HTTP ${res.status})`);
      err.status = res.status;
      err.code = data && data.code;
      throw err;
    }
    return data;
  }

  /* ------------------------------------------------------------------------ */
  /* Modal Helpers                                                             */
  /* ------------------------------------------------------------------------ */

  function openModal(title, htmlContent, onMount) {
    const backdrop = document.getElementById('modal-backdrop');
    document.getElementById('modal-title').textContent = title;
    const bodyEl = document.getElementById('modal-body');
    bodyEl.innerHTML = htmlContent;
    backdrop.classList.remove('hidden');
    if (typeof onMount === 'function') onMount(bodyEl);
  }

  function closeModal() {
    document.getElementById('modal-backdrop').classList.add('hidden');
    document.getElementById('modal-body').innerHTML = '';
  }

  document.getElementById('modal-close').addEventListener('click', closeModal);
  document.getElementById('modal-backdrop').addEventListener('click', (e) => {
    if (e.target && e.target.id === 'modal-backdrop') closeModal();
  });

  /* ------------------------------------------------------------------------ */
  /* Navigation Modes                                                          */
  /* ------------------------------------------------------------------------ */

  function setMode(nextMode) {
    app.mode = ['library', 'play', 'console'].includes(nextMode) ? nextMode : 'library';
    document.getElementById('view-library').classList.toggle('hidden', app.mode !== 'library');
    document.getElementById('view-play').classList.toggle('hidden', app.mode !== 'play');
    document.getElementById('view-console').classList.toggle('hidden', app.mode !== 'console');

    ['library', 'play', 'console'].forEach((m) => {
      const btn = document.getElementById(`nav-${m}-btn`);
      if (btn) {
        btn.classList.toggle('active', app.mode === m);
        btn.setAttribute('aria-selected', String(app.mode === m));
      }
    });

    if (app.mode === 'library') {
      renderLibraryView();
    } else if (app.mode === 'play') {
      renderQuickRooms();
      renderPlayWorkspace();
    } else {
      refreshServerOverview();
    }
  }

  document.getElementById('nav-library-btn').addEventListener('click', () => setMode('library'));
  document.getElementById('nav-play-btn').addEventListener('click', () => setMode('play'));
  document.getElementById('nav-console-btn').addEventListener('click', () => setMode('console'));

  /* ------------------------------------------------------------------------ */
  /* Top-Bar Model & Thinking-Off Config Modal (`⚙ 模型配置`)                  */
  /* ------------------------------------------------------------------------ */

  function updateTopLlmPill() {
    const pill = document.getElementById('top-llm-pill');
    if (!pill || !app.llmConfig) return;
    const shortModel = String(app.llmConfig.model || '默认').split('/').pop().slice(0, 16);
    const thinkTag = app.llmConfig.thinkingMode === 'on' ? '🧠开思考' : '⚡关思考';
    pill.textContent = `${shortModel} · ${thinkTag}`;
    pill.className = `hud-badge ${app.llmConfig.thinkingMode === 'on' ? 'hud-badge--warn' : 'hud-badge--accent'}`;
  }

  async function loadLlmConfig() {
    try {
      const res = await apiRequest('llm-config');
      app.llmConfig = res.config;
      app.llmPresets = Array.isArray(res.presets) ? res.presets : [];
      updateTopLlmPill();
    } catch { /* ignore */ }
  }

  document.getElementById('btn-llm-config').addEventListener('click', async () => {
    await loadLlmConfig();
    const cfg = app.llmConfig || {
      providerPreset: 'deepseek',
      baseUrl: 'https://api.deepseek.com/v1',
      model: 'deepseek-chat',
      thinkingMode: 'off',
      hasApiKey: false,
      apiKeyMasked: '',
    };

    const presetOptions = app.llmPresets.map((p) =>
      `<option value="${esc(p.id)}" ${p.id === cfg.providerPreset ? 'selected' : ''}>${esc(p.label)}</option>`,
    ).join('');

    openModal('⚙ 跑团模型与极速无思考配置（服务端引擎）', `
      <form id="modal-llm-form">
        <div class="hud-banner" style="margin-top:0;margin-bottom:14px;">
          <div class="kicker" style="margin-bottom:6px;">FAST TRPG MODE · 深度思考开关（强烈推荐关闭）</div>
          <label style="display:flex;align-items:center;gap:8px;cursor:pointer;margin-bottom:6px;font-weight:600;color:var(--good);">
            <input type="radio" name="thinkingMode" value="off" ${cfg.thinkingMode !== 'on' ? 'checked' : ''} />
            <span>⚡ 关闭深度思考（默认推荐 · 点选后秒出下一拍剧情与选项）</span>
          </label>
          <label style="display:flex;align-items:center;gap:8px;cursor:pointer;color:var(--text-secondary);">
            <input type="radio" name="thinkingMode" value="on" ${cfg.thinkingMode === 'on' ? 'checked' : ''} />
            <span>🧠 开启深度思考（适合超复杂长线推凶，每拍耗时较长）</span>
          </label>
        </div>

        <div class="form-grid-2">
          <div class="form-field">
            <label>模型供应商</label>
            <select class="hud-select" id="llm-preset-select" name="providerPreset">${presetOptions}</select>
          </div>
          <div class="form-field">
            <label>接口地址 (Base URL)</label>
            <input type="text" class="hud-input mono" id="llm-baseurl-input" name="baseUrl" value="${esc(cfg.baseUrl)}" required />
          </div>
        </div>

        <div class="form-grid-2">
          <div class="form-field">
            <label>推荐模型速选</label>
            <select class="hud-select" id="llm-model-quick"></select>
          </div>
          <div class="form-field">
            <label>模型 ID（可手填任意模型名）</label>
            <input type="text" class="hud-input mono" id="llm-model-input" name="model" value="${esc(cfg.model)}" required />
          </div>
        </div>

        <div class="form-field">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;">
            <label style="margin:0;">API Key ${cfg.hasApiKey ? `<span class="hud-badge hud-badge--good">已保存 ${esc(cfg.apiKeyMasked)}</span>` : '<span class="hud-badge hud-badge--warn">未配置密钥</span>'}</label>
            <a href="https://platform.deepseek.com/api_keys" target="_blank" rel="noopener" style="font-size:12px;color:var(--cyan-bright);">🔑 打开 DeepSeek 官方开放平台获取 Key ↗</a>
          </div>
          <input type="password" class="hud-input mono" id="llm-apikey-input" name="apiKey" placeholder="${cfg.hasApiKey ? `留空保持现有密钥 (${cfg.apiKeyMasked}) 不变` : '粘贴 sk-... 密钥（仅加密保存在服务端本地 data 目录）'}" />
        </div>

        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin:10px 0 14px;">
          <button type="button" class="btn btn-sm" id="btn-check-ds-balance">💰 查询 DeepSeek 官方账号余额</button>
          <span id="ds-balance-output" style="font-size:12.5px;color:var(--cyan-bright);"></span>
        </div>

        <div style="display:flex;justify-content:space-between;gap:8px;margin-top:14px;">
          <button type="button" class="btn btn-sm btn-danger ${cfg.hasApiKey ? '' : 'hidden'}" id="btn-clear-llm-key">清除已存密钥</button>
          <div style="display:flex;gap:8px;margin-left:auto;">
            <button type="button" class="btn btn-ghost" id="btn-llm-cancel">取消</button>
            <button type="submit" class="btn btn-primary">保存模型与思考配置</button>
          </div>
        </div>
      </form>
    `, (box) => {
      const presetSel = box.querySelector('#llm-preset-select');
      const baseInput = box.querySelector('#llm-baseurl-input');
      const quickSel = box.querySelector('#llm-model-quick');
      const modelInput = box.querySelector('#llm-model-input');
      const keyInput = box.querySelector('#llm-apikey-input');
      const balOut = box.querySelector('#ds-balance-output');

      function populateQuickModels(presetId, keepCurrentModel = false) {
        const p = app.llmPresets.find((x) => x.id === presetId) || app.llmPresets[0];
        if (!p) return;
        if (!keepCurrentModel) {
          baseInput.value = p.baseUrl;
          modelInput.value = p.defaultModel || '';
        }
        const models = Array.isArray(p.models) ? p.models : [];
        quickSel.innerHTML = models.length
          ? models.map((m) => `<option value="${esc(m.id)}" ${m.id === modelInput.value ? 'selected' : ''}>${esc(m.label)}</option>`).join('')
          : '<option value="">自定义输入右侧模型 ID</option>';
      }

      populateQuickModels(cfg.providerPreset, true);
      presetSel.onchange = () => populateQuickModels(presetSel.value, false);
      quickSel.onchange = () => {
        if (quickSel.value) modelInput.value = quickSel.value;
      };

      box.querySelector('#btn-llm-cancel').onclick = closeModal;

      const clearBtn = box.querySelector('#btn-clear-llm-key');
      if (clearBtn) {
        clearBtn.onclick = async () => {
          try {
            const res = await apiRequest('llm-config', { method: 'POST', body: { clearApiKey: true } });
            app.llmConfig = res.config;
            updateTopLlmPill();
            closeModal();
            showToast('已清除服务端保存的 API Key');
          } catch (err) {
            showToast(err.message, true);
          }
        };
      }

      box.querySelector('#btn-check-ds-balance').onclick = async () => {
        balOut.textContent = '正在查询官方余额…';
        try {
          const tempKey = keyInput.value.trim();
          const res = await apiRequest('llm-balance', {
            method: 'POST',
            body: {
              baseUrl: baseInput.value.trim(),
              ...(tempKey ? { apiKey: tempKey } : {}),
            },
          });
          const list = (res.balances || []).map((b) =>
            `${b.currency}: ${b.totalBalance}（充值 ${b.toppedUpBalance} + 赠金 ${b.grantedBalance}）`,
          );
          balOut.textContent = list.length ? `✅ 余额可用 · ${list.join(' ｜ ')}` : '✅ 接口连通（无余额明细）';
        } catch (err) {
          balOut.textContent = `❌ ${err.message}`;
        }
      };

      box.querySelector('#modal-llm-form').onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const thinkingMode = String(fd.get('thinkingMode') || 'off');
        let model = String(fd.get('model') || '').trim();
        if (thinkingMode === 'off' && model === 'deepseek-reasoner') {
          model = 'deepseek-chat';
          showToast('已自动将 pure-reasoner 切换为极速无思考模型 deepseek-chat');
        }
        try {
          const res = await apiRequest('llm-config', {
            method: 'POST',
            body: {
              providerPreset: String(fd.get('providerPreset') || 'deepseek'),
              baseUrl: String(fd.get('baseUrl') || '').trim(),
              model,
              thinkingMode,
              apiKey: String(fd.get('apiKey') || '').trim() || undefined,
            },
          });
          app.llmConfig = res.config;
          updateTopLlmPill();
          closeModal();
          showToast(`模型配置已保存（${res.config.model} · ${res.config.thinkingMode === 'off' ? '已关闭深度思考' : '开启深度思考'}）`);
          refreshServerOverview();
        } catch (err) {
          showToast(err.message, true);
        }
      };
    });
  });

  /* ------------------------------------------------------------------------ */
  /* Library View: 20 Built-in Standard Campaigns & `+` AI Custom Forge        */
  /* ------------------------------------------------------------------------ */

  async function loadPresetsCatalog() {
    try {
      const res = await apiRequest('presets');
      app.presets = Array.isArray(res.presets) ? res.presets : [];
      app.engineMeta = res.meta || {};
      document.getElementById('preset-count-label').textContent = String(app.presets.length);
      renderLibraryView();
    } catch { /* ignore */ }
  }

  function renderLibraryView() {
    // Active rooms strip
    const activeCard = document.getElementById('library-active-rooms-card');
    const activeList = document.getElementById('library-active-rooms-list');
    if (app.rooms.length > 0) {
      activeCard.classList.remove('hidden');
      activeList.innerHTML = app.rooms.map((r) => `
        <div class="preset-card" style="padding:13px 15px;">
          <div>
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <span class="mono" style="color:var(--cyan-bright);font-weight:700;">${esc(r.roomCode)}</span>
              <span class="hud-badge ${r.gmMode === 'host-dsh' ? '' : 'hud-badge--accent'}">${r.gmMode === 'host-dsh' ? 'DSH房主' : '🤖 服务端AI'}</span>
            </div>
            <div style="font-weight:650;margin:5px 0 3px;">${esc(r.title)}</div>
            <div style="font-size:12px;color:var(--text-secondary);">场景：${esc(r.sceneTitle || '待开场')} · 在线 ${r.onlineCount}/${r.playerCount}</div>
          </div>
          <div style="margin-top:10px;display:flex;gap:6px;">
            <button type="button" class="btn btn-sm btn-primary" data-join-active="${esc(r.roomCode)}">进入跑团台</button>
            <button type="button" class="btn btn-sm btn-ghost" data-copy-active="${esc(r.roomCode)}">复制链接</button>
          </div>
        </div>
      `).join('');
    } else {
      activeCard.classList.add('hidden');
    }

    // Genre filter chips
    const genres = ['ALL', ...Array.from(new Set(app.presets.map((p) => p.genreTag || p.genre || p.category || '').filter(Boolean)))];
    const chipBar = document.getElementById('preset-filter-chips');
    chipBar.innerHTML = genres.map((g) => `
      <button type="button" class="filter-chip${app.presetFilterTag === g ? ' active' : ''}" data-genre-chip="${esc(g)}">
        ${g === 'ALL' ? `全部题材 (${app.presets.length})` : esc(g)}
      </button>
    `).join('');

    const q = app.presetSearchQuery.trim().toLowerCase();
    const filtered = app.presets.filter((p) => {
      const g = p.genreTag || p.genre || p.category || '';
      if (app.presetFilterTag !== 'ALL' && g !== app.presetFilterTag) return false;
      if (!q) return true;
      const hay = [
        p.title,
        p.subtitle,
        g,
        p.badge,
        p.tagline,
        p.currencyName,
        p.shopName,
        ...(Array.isArray(p.tags) ? p.tags : []),
        ...(Array.isArray(p.attributesPreview) ? p.attributesPreview : []),
        ...(Array.isArray(p.vitalsPreview) ? p.vitalsPreview : [p.vitalsPreview]),
      ].filter(Boolean).join(' ').toLowerCase();
      return hay.includes(q);
    });

    const grid = document.getElementById('presets-gallery-grid');
    if (!filtered.length) {
      grid.innerHTML = `<div class="empty-box" style="grid-column:1/-1;"><p class="empty-title">没有匹配的内置剧本</p><p class="empty-desc">可清空筛选词，或点击上方「✨ ＋ AI 自适应创造新剧本」用一句话锻造你的专属世界！</p></div>`;
      return;
    }

    grid.innerHTML = filtered.map((p) => {
      const genreLabel = p.genreTag || p.genre || '标准剧本';
      const vitalsPreview = Array.isArray(p.vitalsPreview)
        ? p.vitalsPreview.join('/')
        : (Array.isArray(p.vitals) ? p.vitals.join('/') : (p.vitalsPreview || ''));
      const attrsPreview = Array.isArray(p.attributesPreview)
        ? p.attributesPreview.slice(0, 4).join('·')
        : '';
      return `
        <article class="preset-card">
          <div>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
              <span class="hud-badge hud-badge--accent">${esc(p.icon ? `${p.icon} ${genreLabel}` : genreLabel)}</span>
              ${p.currencyName ? `<span class="hud-badge">💰 ${esc(p.currencyName)}</span>` : ''}
            </div>
            <h3 class="preset-title">${esc(p.title)}</h3>
            <p class="preset-tagline">${esc(p.tagline || p.subtitle || p.summary || '')}</p>
            <div class="preset-tags">
              ${vitalsPreview ? `<span class="hud-badge hud-badge--violet">状态：${esc(vitalsPreview)}</span>` : ''}
              ${attrsPreview ? `<span class="hud-badge">属性：${esc(attrsPreview)}</span>` : ''}
              ${p.shopName ? `<span class="hud-badge">🏪 ${esc(p.shopName)}</span>` : ''}
            </div>
          </div>
          <div style="display:flex;gap:8px;margin-top:6px;">
            <button type="button" class="btn btn-sm btn-primary" style="flex:1;" data-launch-preset="${esc(p.id)}" data-preset-title="${esc(p.title)}">
              🚀 一键开团游玩
            </button>
          </div>
        </article>
      `;
    }).join('');
  }

  document.getElementById('preset-search-input').addEventListener('input', (e) => {
    app.presetSearchQuery = e.target.value || '';
    renderLibraryView();
  });

  document.getElementById('preset-filter-chips').addEventListener('click', (e) => {
    const chip = e.target.closest('[data-genre-chip]');
    if (!chip) return;
    app.presetFilterTag = chip.getAttribute('data-genre-chip');
    renderLibraryView();
  });

  document.getElementById('library-active-rooms-list').addEventListener('click', (e) => {
    const joinBtn = e.target.closest('[data-join-active]');
    if (joinBtn) {
      openRoomInPlayTable(joinBtn.getAttribute('data-join-active'));
      return;
    }
    const copyBtn = e.target.closest('[data-copy-active]');
    if (copyBtn) {
      copyText(buildPlayInviteUrl(copyBtn.getAttribute('data-copy-active')), '已复制房间直连邀请链接');
    }
  });

  document.getElementById('presets-gallery-grid').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-launch-preset]');
    if (!btn) return;
    const presetId = btn.getAttribute('data-launch-preset');
    const presetTitle = btn.getAttribute('data-preset-title');

    openModal(`🚀 开启剧本：${presetTitle}`, `
      <form id="modal-launch-preset-form">
        <div class="form-grid-2">
          <div class="form-field">
            <label>你的昵称 *</label>
            <input type="text" class="hud-input" name="nickname" value="${esc(app.nickname || '冒险者')}" maxlength="40" required />
          </div>
          <div class="form-field">
            <label>主角姓名（留空使用剧本默认主角）</label>
            <input type="text" class="hud-input" name="playerName" maxlength="40" placeholder="可自定义主角名" />
          </div>
        </div>
        <div class="form-grid-2">
          <div class="form-field">
            <label>AI 主持人驱动引擎</label>
            <select class="hud-select" name="gmMode">
              <option value="server-engine">🤖 服务端巨型引擎自主主持（单人/手机/桌面直玩）</option>
              <option value="host-dsh">💻 由房主 DeepSeek Harness 客户端主持</option>
            </select>
          </div>
          <div class="form-field">
            <label>联机回合结算模式</label>
            <select class="hud-select" name="turnMode">
              <option value="all-ready">全员表态后开拍（单人时点选即开拍）</option>
              <option value="instant">单人即点即推</option>
            </select>
          </div>
        </div>
        <div class="form-field">
          <label>房间口令 PIN（可选，单人私密玩可设口令，公开联机留空）</label>
          <input type="text" class="hud-input" name="pin" maxlength="32" placeholder="公开房间留空" />
        </div>
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px;">
          <button type="button" class="btn btn-ghost" id="btn-lp-cancel">取消</button>
          <button type="submit" class="btn btn-primary">立即载入世界并进入第一幕</button>
        </div>
      </form>
    `, (box) => {
      box.querySelector('#btn-lp-cancel').onclick = closeModal;
      box.querySelector('#modal-launch-preset-form').onsubmit = async (ev) => {
        ev.preventDefault();
        const fd = new FormData(ev.target);
        const nickname = String(fd.get('nickname') || '').trim();
        if (!nickname) return;
        try {
          const created = await apiRequest('rooms', {
            method: 'POST',
            body: {
              presetId,
              nickname,
              clientId: app.clientId,
              playerName: String(fd.get('playerName') || '').trim() || undefined,
              gmMode: String(fd.get('gmMode') || 'server-engine'),
              turnMode: String(fd.get('turnMode') || 'all-ready'),
              pin: String(fd.get('pin') || '').trim(),
            },
          });
          app.nickname = nickname;
          try { localStorage.setItem(STORAGE_KEYS.NICKNAME, nickname); } catch {}
          saveRoomToken(created.roomCode, created.playerToken);
          closeModal();
          showToast(`已装载《${created.room.title}》！房间码：${created.roomCode}`);
          await refreshServerOverview();
          activatePlaySession(created.roomCode, created.playerToken, created.room, created.state);
          setMode('play');
        } catch (err) {
          showToast(err.message, true);
        }
      };
    });
  });

  // `+` AI Dynamic Custom World Forging Modal
  document.getElementById('btn-open-ai-forge').addEventListener('click', () => {
    openModal('✨ ＋ AI 自适应创造全新剧本世界', `
      <p style="margin-top:0;font-size:13px;color:var(--text-secondary);">
        写下任何天马行空的题材与脑洞！服务端 AI 引擎将自动调用 <code class="mono">forge_world</code> 为该世界量身定制<strong>专属属性与状态条、专属货币与商城货架、专属技能树、带战争迷雾底牌的鲜活同伴与 6 大结局骨架</strong>！
      </p>
      <form id="modal-ai-forge-form">
        <div class="form-grid-2">
          <div class="form-field">
            <label>新剧本标题 *</label>
            <input type="text" class="hud-input" name="title" placeholder="例如：深海潜渊号 / 浮空仙厨录" maxlength="80" required />
          </div>
          <div class="form-field">
            <label>你的昵称 *</label>
            <input type="text" class="hud-input" name="nickname" value="${esc(app.nickname || '创世玩家')}" maxlength="40" required />
          </div>
        </div>
        <div class="form-field">
          <label>世界观题材与核心脑洞 *</label>
          <textarea class="hud-textarea" name="idea" placeholder="描述你想玩的世界规则、风格基调、核心悬念或同伴设定（例如：在海底一万米的蒸汽潜艇都市经营深夜食堂，调查深渊古神低语，配有三位性格迥异的船员同伴…）" required></textarea>
        </div>
        <div class="form-grid-2">
          <div class="form-field">
            <label>主角设定（可选）</label>
            <input type="text" class="hud-input" name="protagonist" placeholder="例如：失忆的前任舰长兼厨师" />
          </div>
          <div class="form-field">
            <label>生死复活法则倾向</label>
            <select class="hud-select" name="directorPreset">
              <option value="balanced">标准均衡跑团（默认）</option>
              <option value="infinite-flow">无限流主神大跨度闯关</option>
              <option value="slow-immersive">细腻慢炖生活与群像羁绊</option>
              <option value="chaos-fun">高随机奇遇混沌乐子团</option>
              <option value="hardcore-abyss">硬核写实绝境求生</option>
            </select>
          </div>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px;">
          <button type="button" class="btn btn-ghost" id="btn-af-cancel">取消</button>
          <button type="submit" class="btn btn-primary" id="btn-af-submit">✨ 创建房间并启动 AI 创世锻造</button>
        </div>
      </form>
    `, (box) => {
      box.querySelector('#btn-af-cancel').onclick = closeModal;
      box.querySelector('#modal-ai-forge-form').onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const title = String(fd.get('title') || '').trim();
        const nickname = String(fd.get('nickname') || '').trim();
        const idea = String(fd.get('idea') || '').trim();
        if (!title || !nickname || !idea) return;

        const submitBtn = box.querySelector('#btn-af-submit');
        submitBtn.disabled = true;
        submitBtn.textContent = '正在创建房间…';

        try {
          const created = await apiRequest('rooms', {
            method: 'POST',
            body: {
              nickname,
              clientId: app.clientId,
              title,
              premise: idea,
              gmMode: 'server-engine',
              directorPreset: String(fd.get('directorPreset') || 'balanced'),
            },
          });
          app.nickname = nickname;
          try { localStorage.setItem(STORAGE_KEYS.NICKNAME, nickname); } catch {}
          saveRoomToken(created.roomCode, created.playerToken);
          closeModal();
          activatePlaySession(created.roomCode, created.playerToken, created.room, created.state);
          app.gmDrawerOpen = true;
          setMode('play');
          showToast('已进入跑团台，正在唤醒服务端 AI 主持人实时锻造世界观与第一幕…');

          apiRequest(`rooms/${created.roomCode}/forge-world`, {
            method: 'POST',
            playerToken: created.playerToken,
            body: {
              title,
              idea,
              protagonist: String(fd.get('protagonist') || '').trim(),
            },
          }).catch((err) => {
            showToast(`AI 创世调用提示：${err.message}`, true);
          });
        } catch (err) {
          submitBtn.disabled = false;
          submitBtn.textContent = '✨ 创建房间并启动 AI 创世锻造';
          showToast(err.message, true);
        }
      };
    });
  });

  document.getElementById('btn-quick-join-modal').addEventListener('click', () => {
    setMode('play');
    document.getElementById('input-join-code').focus();
  });

  /* ------------------------------------------------------------------------ */
  /* Admin Console Logic                                                       */
  /* ------------------------------------------------------------------------ */

  async function refreshServerOverview() {
    const pill = document.getElementById('global-health-pill');
    try {
      const [health, roomsRes] = await Promise.all([
        apiRequest('health'),
        apiRequest('rooms'),
      ]);
      app.health = health;
      app.rooms = Array.isArray(roomsRes.rooms) ? roomsRes.rooms : [];

      pill.textContent = `在线 · v${health.version}`;
      pill.className = 'conn-pill ok';

      document.getElementById('stat-status').textContent = health.serverEngineReady ? 'AI 引擎就绪' : '联机中枢运行中';
      document.getElementById('stat-version').textContent = `${health.service} v${health.version} · ${health.presetCount || 20} 套世界`;
      document.getElementById('stat-uptime').textContent = fmtUptime(health.uptimeSec);
      document.getElementById('stat-endpoint').textContent = `${window.location.host}${basePath || '/'}`;
      document.getElementById('stat-rooms').textContent = String(health.roomCount ?? app.rooms.length);
      document.getElementById('stat-online').textContent = String(health.onlineCount ?? 0);

      renderRoomsTable();
      renderQuickRooms();
      if (app.mode === 'library') renderLibraryView();

      if (app.inspectedRoomCode) {
        if (app.rooms.some((r) => r.roomCode === app.inspectedRoomCode)) {
          await loadInspectedRoom(app.inspectedRoomCode, true);
        } else {
          app.inspectedRoomCode = '';
          document.getElementById('admin-inspector').classList.add('hidden');
        }
      }
    } catch {
      pill.textContent = '连接异常';
      pill.className = 'conn-pill err';
    }
  }

  function renderRoomsTable() {
    const emptyEl = document.getElementById('rooms-empty');
    const tableEl = document.getElementById('rooms-table');
    const tbody = document.getElementById('rooms-tbody');

    if (!app.rooms.length) {
      emptyEl.classList.remove('hidden');
      tableEl.classList.add('hidden');
      tbody.innerHTML = '';
      return;
    }

    emptyEl.classList.add('hidden');
    tableEl.classList.remove('hidden');

    tbody.innerHTML = app.rooms.map((r) => {
      const modeLabel = r.turnMode === 'instant' ? '即点即推' : '全员表态';
      const gmLabel = r.gmMode === 'host-dsh' ? '💻 房主DSH' : '🤖 服务端AI';
      return `
        <tr>
          <td>
            <div style="display:flex;align-items:center;gap:6px;">
              <strong class="mono" style="font-size:14px;color:var(--cyan-bright);">${esc(r.roomCode)}</strong>
              ${r.hasPin ? '<span class="hud-badge hud-badge--warn">口令锁</span>' : '<span class="hud-badge">公开</span>'}
            </div>
          </td>
          <td>
            <div style="font-weight:600;">${esc(r.title || '未命名跑团')}</div>
            <div style="font-size:12px;color:var(--text-secondary);">场景：${esc(r.sceneTitle || '—')}</div>
          </td>
          <td>
            <span>${esc(r.hostNickname || '—')}</span>
            <span class="hud-badge ${r.hostOnline ? 'hud-badge--good' : ''}">${r.hostOnline ? '在线' : '离线'}</span>
            <span class="hud-badge hud-badge--accent">${gmLabel}</span>
          </td>
          <td><span class="hud-badge">${modeLabel}</span></td>
          <td class="mono">${r.onlineCount} / ${r.playerCount}</td>
          <td class="mono">rev ${r.revision}</td>
          <td style="font-size:12px;color:var(--text-secondary);">${esc(fmtTime(r.updatedAt))}</td>
          <td class="col-actions">
            <div class="row-actions">
              <button type="button" class="btn btn-sm btn-primary" data-act="enter-play" data-code="${esc(r.roomCode)}">进入跑团台</button>
              <button type="button" class="btn btn-sm" data-act="copy-addr" data-code="${esc(r.roomCode)}">复制地址+码</button>
              <button type="button" class="btn btn-sm" data-act="copy-url" data-code="${esc(r.roomCode)}">网页直连</button>
              <button type="button" class="btn btn-sm" data-act="inspect" data-code="${esc(r.roomCode)}">管理</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  document.getElementById('rooms-tbody').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-act]');
    if (!btn) return;
    const act = btn.getAttribute('data-act');
    const code = btn.getAttribute('data-code');
    if (act === 'copy-addr') copyText(buildConnectSnippet(code), `已复制联机地址与房间码 (${code})`);
    else if (act === 'copy-url') copyText(buildPlayInviteUrl(code), `已复制网页直连地址 (${code})`);
    else if (act === 'enter-play') openRoomInPlayTable(code);
    else if (act === 'inspect') loadInspectedRoom(code, false);
  });

  async function loadInspectedRoom(roomCode, silent = false) {
    app.inspectedRoomCode = roomCode;
    const panel = document.getElementById('admin-inspector');
    const token = getRoomToken(roomCode);
    try {
      const detail = await apiRequest(`rooms/${encodeURIComponent(roomCode)}`, { playerToken: token || undefined });
      let backups = [];
      try {
        const bkRes = await apiRequest(`rooms/${encodeURIComponent(roomCode)}/backups`, { playerToken: token || undefined });
        backups = Array.isArray(bkRes.backups) ? bkRes.backups : [];
      } catch { backups = []; }
      app.inspectedDetail = detail;
      app.inspectedBackups = backups;
      panel.classList.remove('hidden');
      renderInspector();
      if (!silent) panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } catch (err) {
      if (!silent) showToast(err.message, true);
    }
  }

  function renderInspector() {
    const detail = app.inspectedDetail;
    if (!detail || !detail.room) return;
    const r = detail.room;
    const st = detail.state || {};
    const token = getRoomToken(r.roomCode);

    document.getElementById('insp-title').textContent = `房间 ${r.roomCode} · 《${r.title}》 (rev ${r.revision})`;
    document.getElementById('insp-top-actions').innerHTML = `
      <button type="button" class="btn btn-sm btn-primary" id="insp-btn-play">打开跑团台</button>
      <button type="button" class="btn btn-sm" id="insp-btn-mode">切换：${r.turnMode === 'instant' ? '全员表态' : '即点即推'}</button>
      <button type="button" class="btn btn-sm" id="insp-btn-settle">立即结算本拍</button>
      <button type="button" class="btn btn-sm" id="insp-btn-backup">创建快照备份</button>
      <button type="button" class="btn btn-sm" id="insp-btn-export">导出 JSON</button>
      <button type="button" class="btn btn-sm btn-danger" id="insp-btn-delete">关闭房间</button>
      <button type="button" class="btn btn-sm btn-ghost" id="insp-btn-close">收起</button>
    `;

    const membersHtml = (r.members || []).map((m) => `
      <div class="member-row">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <span class="status-dot ${m.online ? 'online' : ''}"></span>
          <strong>${esc(m.nickname)}</strong>
          ${m.role === 'host' ? '<span class="hud-badge hud-badge--accent">房主</span>' : '<span class="hud-badge">队员</span>'}
          ${m.claimedActorName ? `<span class="hud-badge">${esc(m.claimedActorName)}</span>` : ''}
          ${m.ready ? '<span class="hud-badge hud-badge--good">已表态</span>' : '<span class="hud-badge">思考中</span>'}
        </div>
        <div style="display:flex;gap:6px;">
          ${m.role !== 'host' ? `<button type="button" class="btn btn-sm" data-insp-transfer="${esc(m.clientId)}">设为房主</button>` : ''}
          ${m.role !== 'host' ? `<button type="button" class="btn btn-sm btn-danger" data-insp-kick="${esc(m.clientId)}">移出</button>` : ''}
        </div>
      </div>
    `).join('');

    const backupsHtml = app.inspectedBackups.length
      ? app.inspectedBackups.slice(0, 8).map((b) => `
          <div style="display:flex;justify-content:space-between;padding:5px 0;border-bottom:1px solid var(--border-l1);font-size:12px;">
            <span class="mono">${esc(b.snapshotId)}</span>
            <span style="color:var(--text-secondary);">rev ${b.revision} · ${esc(b.sceneTitle || '—')}</span>
          </div>
        `).join('')
      : '<div style="color:var(--text-muted);font-size:12.5px;">暂无快照备份。</div>';

    document.getElementById('insp-body').innerHTML = `
      <div class="insp-box">
        <h3>房间成员 (${r.onlineCount}/${r.playerCount} 在线)</h3>
        <div class="member-list">${membersHtml}</div>
      </div>
      <div class="insp-box">
        <h3>存档与历史快照 (${app.inspectedBackups.length})</h3>
        <div style="font-size:12.5px;color:var(--text-secondary);margin-bottom:8px;">
          主角：${esc(st.player?.name || '未建')} ｜ 同队：${Array.isArray(st.party) ? st.party.length : 0} 人 ｜ 货币：${esc(st.economy?.balance ?? 0)} ${esc(st.economy?.currencyName || '')}
        </div>
        <div>${backupsHtml}</div>
      </div>
    `;

    document.getElementById('insp-btn-play').onclick = () => openRoomInPlayTable(r.roomCode);
    document.getElementById('insp-btn-close').onclick = () => {
      app.inspectedRoomCode = '';
      document.getElementById('admin-inspector').classList.add('hidden');
    };
    document.getElementById('insp-btn-mode').onclick = async () => {
      const next = r.turnMode === 'instant' ? 'all-ready' : 'instant';
      try {
        await apiRequest(`rooms/${r.roomCode}/mode`, { method: 'POST', playerToken: token || undefined, body: { turnMode: next } });
        showToast('已切换回合模式');
        refreshServerOverview();
      } catch (err) { showToast(err.message, true); }
    };
    document.getElementById('insp-btn-settle').onclick = async () => {
      try {
        await apiRequest(`rooms/${r.roomCode}/settle`, { method: 'POST', playerToken: token || undefined, body: {} });
        showToast('已强制结算并派发本拍');
        refreshServerOverview();
      } catch (err) { showToast(err.message, true); }
    };
    document.getElementById('insp-btn-backup').onclick = async () => {
      try {
        const res = await apiRequest(`rooms/${r.roomCode}/backup`, { method: 'POST', playerToken: token || undefined, body: {} });
        showToast(`已生成快照：${res.backup.snapshotId}`);
        loadInspectedRoom(r.roomCode, true);
      } catch (err) { showToast(err.message, true); }
    };
    document.getElementById('insp-btn-export').onclick = async () => {
      try {
        const bundle = await apiRequest(`rooms/${r.roomCode}/export`, { playerToken: token || undefined });
        const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `trpg-room-${r.roomCode}-rev${r.revision}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      } catch (err) { showToast(err.message, true); }
    };
    document.getElementById('insp-btn-delete').onclick = async () => {
      try {
        await apiRequest(`rooms/${r.roomCode}`, { method: 'DELETE', playerToken: token || undefined });
        showToast(`房间 ${r.roomCode} 已关闭`);
        if (app.activeRoomCode === r.roomCode) disconnectActiveRoom(true);
        app.inspectedRoomCode = '';
        document.getElementById('admin-inspector').classList.add('hidden');
        refreshServerOverview();
      } catch (err) { showToast(err.message, true); }
    };

    const inspBody = document.getElementById('insp-body');
    inspBody.querySelectorAll('[data-insp-transfer]').forEach((b) => {
      b.onclick = async () => {
        try {
          await apiRequest(`rooms/${r.roomCode}/transfer-host`, {
            method: 'POST', playerToken: token || undefined,
            body: { targetClientId: b.getAttribute('data-insp-transfer') },
          });
          showToast('已移交房主');
          refreshServerOverview();
        } catch (err) { showToast(err.message, true); }
      };
    });
    inspBody.querySelectorAll('[data-insp-kick]').forEach((b) => {
      b.onclick = async () => {
        try {
          await apiRequest(`rooms/${r.roomCode}/kick`, {
            method: 'POST', playerToken: token || undefined,
            body: { targetClientId: b.getAttribute('data-insp-kick') },
          });
          showToast('已移出该成员');
          refreshServerOverview();
        } catch (err) { showToast(err.message, true); }
      };
    });
  }

  document.getElementById('btn-refresh-console').addEventListener('click', () => refreshServerOverview());

  document.getElementById('btn-admin-pin').addEventListener('click', () => {
    const current = getAdminPin();
    openModal('设置管理员口令 (ADMIN_PIN)', `
      <div class="form-field">
        <label>管理员口令（若服务端设置了 ADMIN_PIN）</label>
        <input type="password" class="hud-input" id="modal-admin-pin-input" value="${esc(current)}" placeholder="留空表示清除" />
      </div>
      <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px;">
        <button type="button" class="btn btn-ghost" id="modal-pin-cancel">取消</button>
        <button type="button" class="btn btn-primary" id="modal-pin-save">保存</button>
      </div>
    `, (box) => {
      box.querySelector('#modal-pin-cancel').onclick = closeModal;
      box.querySelector('#modal-pin-save').onclick = () => {
        const val = box.querySelector('#modal-admin-pin-input').value.trim();
        setAdminPin(val);
        closeModal();
        showToast(val ? '管理员口令已保存' : '已清除管理员口令');
        refreshServerOverview();
      };
    });
  });

  document.getElementById('btn-open-create-room').addEventListener('click', () => {
    const presetOpts = `<option value="">空白自由草稿团</option>` + app.presets.map((p) =>
      `<option value="${esc(p.id)}">[${esc(p.genre || '标准')}] ${esc(p.title)}</option>`,
    ).join('');
    openModal('创建新的联机跑团房间', `
      <form id="modal-create-room-form">
        <div class="form-field">
          <label>选择内置标准世界模板（或留空建自由草稿）</label>
          <select class="hud-select" name="presetId" id="cr-preset-sel">${presetOpts}</select>
        </div>
        <div class="form-grid-2">
          <div class="form-field">
            <label>房主昵称 *</label>
            <input type="text" class="hud-input" name="nickname" value="${esc(app.nickname || '房主')}" maxlength="40" required />
          </div>
          <div class="form-field">
            <label>房间口令 PIN（可选）</label>
            <input type="text" class="hud-input" name="pin" maxlength="32" placeholder="留空为公开房间" />
          </div>
        </div>
        <div class="form-grid-2">
          <div class="form-field">
            <label>跑团名称（选模板时可留空用模板名）</label>
            <input type="text" class="hud-input" name="title" placeholder="例如：雾港来信" maxlength="80" />
          </div>
          <div class="form-field">
            <label>主持引擎</label>
            <select class="hud-select" name="gmMode">
              <option value="server-engine">🤖 服务端 AI 自主主持</option>
              <option value="host-dsh">💻 房主 DSH 客户端主持</option>
            </select>
          </div>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px;">
          <button type="button" class="btn btn-ghost" id="modal-cr-cancel">取消</button>
          <button type="submit" class="btn btn-primary">创建并进入跑团台</button>
        </div>
      </form>
    `, (box) => {
      box.querySelector('#modal-cr-cancel').onclick = closeModal;
      box.querySelector('#modal-create-room-form').onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const presetId = String(fd.get('presetId') || '').trim();
        const nickname = String(fd.get('nickname') || '').trim();
        const title = String(fd.get('title') || '').trim();
        if (!presetId && !title) {
          showToast('空白建房请填写跑团名称，或直接选择一个标准世界模板', true);
          return;
        }
        try {
          const created = await apiRequest('rooms', {
            method: 'POST',
            body: {
              presetId: presetId || undefined,
              nickname,
              clientId: app.clientId,
              pin: String(fd.get('pin') || '').trim(),
              title: title || undefined,
              gmMode: String(fd.get('gmMode') || 'server-engine'),
            },
          });
          app.nickname = nickname;
          try { localStorage.setItem(STORAGE_KEYS.NICKNAME, nickname); } catch {}
          saveRoomToken(created.roomCode, created.playerToken);
          closeModal();
          await refreshServerOverview();
          activatePlaySession(created.roomCode, created.playerToken, created.room, created.state);
          setMode('play');
        } catch (err) { showToast(err.message, true); }
      };
    });
  });

  document.getElementById('btn-open-import-save').addEventListener('click', () => {
    openModal('导入 JSON 跑团存档', `
      <form id="modal-import-form">
        <div class="form-field">
          <label>选择本地 .json 存档文件</label>
          <input type="file" class="hud-input" id="import-file-input" accept=".json,application/json" />
        </div>
        <div class="form-grid-2">
          <div class="form-field">
            <label>目标房间码（留空新建）</label>
            <input type="text" class="hud-input mono upper" name="targetRoomCode" maxlength="12" />
          </div>
          <div class="form-field">
            <label>房主昵称</label>
            <input type="text" class="hud-input" name="nickname" value="${esc(app.nickname || '房主')}" maxlength="40" />
          </div>
        </div>
        <div class="form-field">
          <label>或粘贴 JSON 内容</label>
          <textarea class="hud-textarea mono" id="import-json-text" style="min-height:120px;font-size:12px;"></textarea>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:14px;">
          <button type="button" class="btn btn-ghost" id="modal-imp-cancel">取消</button>
          <button type="submit" class="btn btn-primary">确认导入</button>
        </div>
      </form>
    `, (box) => {
      box.querySelector('#modal-imp-cancel').onclick = closeModal;
      const fileInput = box.querySelector('#import-file-input');
      const textArea = box.querySelector('#import-json-text');
      fileInput.onchange = () => {
        const f = fileInput.files && fileInput.files[0];
        if (!f) return;
        const r = new FileReader();
        r.onload = () => { textArea.value = String(r.result || ''); };
        r.readAsText(f, 'utf-8');
      };
      box.querySelector('#modal-import-form').onsubmit = async (e) => {
        e.preventDefault();
        let parsed;
        try { parsed = JSON.parse(textArea.value.trim()); } catch { showToast('JSON 格式不合法', true); return; }
        const fd = new FormData(e.target);
        const targetRoomCode = String(fd.get('targetRoomCode') || '').trim().toUpperCase();
        const existingToken = targetRoomCode ? getRoomToken(targetRoomCode) : '';
        try {
          const res = await apiRequest('rooms/import', {
            method: 'POST',
            playerToken: existingToken || undefined,
            body: {
              ...(parsed.state ? parsed : { state: parsed }),
              targetRoomCode: targetRoomCode || undefined,
              nickname: String(fd.get('nickname') || '房主').trim(),
              clientId: app.clientId,
            },
          });
          if (res.playerToken) saveRoomToken(res.roomCode, res.playerToken);
          closeModal();
          showToast(`已导入至房间 ${res.roomCode}`);
          refreshServerOverview();
        } catch (err) { showToast(err.message, true); }
      };
    });
  });

  /* ------------------------------------------------------------------------ */
  /* Play Mode — Join, Spectate & WebSocket Sync                               */
  /* ------------------------------------------------------------------------ */

  function renderQuickRooms() {
    const wrap = document.getElementById('play-quick-rooms');
    if (!wrap) return;
    if (!app.rooms.length) { wrap.innerHTML = ''; return; }
    wrap.innerHTML = `<span style="font-size:12px;color:var(--text-secondary);">活跃房间速选：</span>` + app.rooms.slice(0, 6).map((r) => `
      <button type="button" class="btn btn-sm btn-ghost" data-quick-code="${esc(r.roomCode)}">
        <span class="mono" style="color:var(--cyan-bright);">${esc(r.roomCode)}</span>
        <span>${esc(r.title)}</span>
        ${r.hasPin ? '🔒' : ''}
      </button>
    `).join('');
  }

  document.getElementById('play-quick-rooms').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-quick-code]');
    if (!btn) return;
    document.getElementById('input-join-code').value = btn.getAttribute('data-quick-code');
  });

  async function openRoomInPlayTable(roomCode) {
    const cleanCode = String(roomCode || '').trim().toUpperCase();
    if (!cleanCode) return;
    document.getElementById('input-join-code').value = cleanCode;
    if (app.nickname) document.getElementById('input-join-nick').value = app.nickname;
    setMode('play');

    const savedToken = getRoomToken(cleanCode);
    if (savedToken) {
      try {
        const joined = await apiRequest(`rooms/${encodeURIComponent(cleanCode)}/join`, {
          method: 'POST',
          body: { nickname: app.nickname || undefined, clientId: app.clientId, playerToken: savedToken },
        });
        saveRoomToken(joined.roomCode, joined.playerToken);
        activatePlaySession(joined.roomCode, joined.playerToken, joined.room, joined.state);
        return;
      } catch {
        saveRoomToken(cleanCode, '');
      }
    }

    try {
      const snap = await apiRequest(`rooms/${encodeURIComponent(cleanCode)}`);
      activatePlaySession(cleanCode, '', snap.room, snap.state, snap.pendingDispatch);
      showToast(`已打开房间 ${cleanCode} 旁观，上方输入昵称点「加入」即可参团`);
    } catch {
      document.getElementById('input-join-nick').focus();
    }
  }

  document.getElementById('play-join-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = document.getElementById('input-join-code').value.trim().toUpperCase();
    const nick = document.getElementById('input-join-nick').value.trim();
    const pin = document.getElementById('input-join-pin').value.trim();
    if (!code || !nick) return;
    try {
      const joined = await apiRequest(`rooms/${encodeURIComponent(code)}/join`, {
        method: 'POST',
        body: {
          nickname: nick,
          clientId: app.clientId,
          pin: pin || undefined,
          playerToken: getRoomToken(code) || undefined,
        },
      });
      app.nickname = nick;
      app.spectatePin = pin;
      try { localStorage.setItem(STORAGE_KEYS.NICKNAME, nick); } catch {}
      saveRoomToken(joined.roomCode, joined.playerToken);
      activatePlaySession(joined.roomCode, joined.playerToken, joined.room, joined.state);
      showToast(`已加入房间 ${joined.roomCode}！`);
    } catch (err) { showToast(err.message, true); }
  });

  document.getElementById('btn-spectate-room').addEventListener('click', async () => {
    const code = document.getElementById('input-join-code').value.trim().toUpperCase();
    const pin = document.getElementById('input-join-pin').value.trim();
    if (!code) return;
    try {
      const qs = pin ? `?pin=${encodeURIComponent(pin)}` : '';
      const snap = await apiRequest(`rooms/${encodeURIComponent(code)}${qs}`);
      app.spectatePin = pin;
      activatePlaySession(code, '', snap.room, snap.state, snap.pendingDispatch);
    } catch (err) { showToast(err.message, true); }
  });

  function activatePlaySession(roomCode, playerToken, room, state, pendingDispatch = null) {
    const changed = app.activeRoomCode !== roomCode || app.playerToken !== playerToken;
    app.activeRoomCode = roomCode;
    app.playerToken = playerToken || '';
    app.room = room;
    app.state = state;
    app.pendingDispatch = pendingDispatch || (room && room.lastTurnBatch) || null;
    app.lastRolledResult = null;

    const pill = document.getElementById('nav-active-room-pill');
    pill.textContent = roomCode;
    pill.classList.remove('hidden');

    try {
      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.set('room', roomCode);
      window.history.replaceState({}, '', nextUrl.toString());
    } catch { /* ignore */ }

    if (changed) connectRoomWebSocket();
    renderPlayWorkspace();
  }

  function disconnectActiveRoom(clearUrl = true) {
    if (app.wsReconnectTimer) { clearTimeout(app.wsReconnectTimer); app.wsReconnectTimer = null; }
    if (app.ws) { const old = app.ws; app.ws = null; try { old.close(); } catch {} }
    app.wsConnected = false;
    app.activeRoomCode = '';
    app.playerToken = '';
    app.room = null;
    app.state = null;
    app.pendingDispatch = null;
    document.getElementById('nav-active-room-pill').classList.add('hidden');
    document.getElementById('play-workspace').classList.add('hidden');
    if (clearUrl) {
      try {
        const nextUrl = new URL(window.location.href);
        nextUrl.searchParams.delete('room');
        window.history.replaceState({}, '', nextUrl.toString());
      } catch {}
    }
  }

  function connectRoomWebSocket() {
    if (app.wsReconnectTimer) { clearTimeout(app.wsReconnectTimer); app.wsReconnectTimer = null; }
    if (app.ws) { const prev = app.ws; app.ws = null; try { prev.close(); } catch {} }
    if (!app.activeRoomCode) return;

    const query = { room: app.activeRoomCode, clientId: app.clientId };
    if (app.playerToken) query.token = app.playerToken;
    else if (app.spectatePin) query.pin = app.spectatePin;

    let socket;
    try { socket = new WebSocket(buildWsUrl(query)); } catch {
      app.wsConnected = false;
      scheduleWsReconnect();
      return;
    }
    app.ws = socket;

    socket.onopen = () => {
      if (app.ws !== socket) return;
      app.wsConnected = true;
      updateWsBadge();
    };

    socket.onmessage = (event) => {
      if (app.ws !== socket) return;
      let msg;
      try { msg = JSON.parse(event.data); } catch { return; }
      if (!msg || typeof msg !== 'object') return;

      if (msg.type === 'hello') {
        if (msg.room) app.room = msg.room;
        if (msg.state) app.state = msg.state;
        app.gmRunning = Boolean(msg.gmRunning);
        app.pendingDispatch = msg.turnBatch || (msg.room && msg.room.lastTurnBatch) || null;
        renderPlayWorkspace();
      } else if (msg.type === 'room_updated' || msg.type === 'submission_updated') {
        if (msg.room) app.room = msg.room;
        renderPlayHeaderAndRoster();
        if (app.trpgTab === 'overview') renderTrpgTabContent();
      } else if (msg.type === 'state_updated') {
        if (msg.room) app.room = msg.room;
        if (msg.state) app.state = msg.state;
        if (msg.rollResult) app.lastRolledResult = msg.rollResult;
        app.pendingDispatch = (msg.room && msg.room.lastTurnBatch) || null;
        renderPlayWorkspace();
      } else if (msg.type === 'turn_dispatched') {
        if (msg.room) app.room = msg.room;
        if (msg.state) app.state = msg.state;
        app.pendingDispatch = msg.turnBatch || null;
        renderPlayWorkspace();
      } else if (msg.type === 'gm_status') {
        app.gmRunning = msg.status === 'running' || msg.status === 'tool';
        app.gmStatusDetail = msg.detail || '';
        if (msg.room) app.room = msg.room;
        if (msg.status === 'running') {
          app.gmStreamText = '';
          app.gmDrawerOpen = true;
        }
        if (msg.status === 'error') {
          showToast(`AI 主持人提示：${msg.detail}`, true);
        }
        renderGmTheatreDrawer();
      } else if (msg.type === 'gm_stream') {
        app.gmRunning = true;
        app.gmStreamText = msg.fullText || '';
        renderGmTheatreDrawer();
      } else if (msg.type === 'kicked') {
        showToast('你已被移出房间', true);
        saveRoomToken(app.activeRoomCode, '');
        disconnectActiveRoom(true);
      } else if (msg.type === 'room_closed') {
        showToast('房间已关闭', true);
        disconnectActiveRoom(true);
      }
    };

    socket.onclose = () => {
      if (app.ws !== socket) return;
      app.wsConnected = false;
      updateWsBadge();
      scheduleWsReconnect();
    };
  }

  function scheduleWsReconnect() {
    if (!app.activeRoomCode || app.wsReconnectTimer) return;
    app.wsReconnectTimer = setTimeout(() => {
      app.wsReconnectTimer = null;
      if (app.activeRoomCode) connectRoomWebSocket();
    }, 3000);
  }

  function updateWsBadge() {
    const el = document.getElementById('play-ws-badge');
    if (!el) return;
    el.textContent = app.wsConnected ? '实时同步中' : '重连中';
    el.className = `hud-badge ${app.wsConnected ? 'hud-badge--good' : 'hud-badge--warn'}`;
  }

  async function pollActiveRoomFallback() {
    if (!app.activeRoomCode || app.wsConnected) return;
    try {
      const qs = !app.playerToken && app.spectatePin ? `?pin=${encodeURIComponent(app.spectatePin)}` : '';
      const snap = await apiRequest(`rooms/${encodeURIComponent(app.activeRoomCode)}${qs}`, {
        playerToken: app.playerToken || undefined,
      });
      app.room = snap.room;
      app.state = snap.state;
      app.gmRunning = Boolean(snap.gmRunning);
      app.pendingDispatch = snap.pendingDispatch || null;
      renderPlayWorkspace();
    } catch { /* ignore */ }
  }

  /* ------------------------------------------------------------------------ */
  /* Play Workspace Header, Roster, AI GM Drawer & Claim Drawer                */
  /* ------------------------------------------------------------------------ */

  function getSelfMember() {
    if (!app.room || !Array.isArray(app.room.members) || !app.playerToken) return null;
    return app.room.members.find((m) => m.clientId === app.clientId) || null;
  }

  function isSelfHost() {
    const self = getSelfMember();
    return Boolean(self && (self.role === 'host' || (app.room && app.room.hostClientId === self.clientId)));
  }

  function renderPlayWorkspace() {
    const wsEl = document.getElementById('play-workspace');
    if (!app.room || !app.state) {
      wsEl.classList.add('hidden');
      return;
    }
    wsEl.classList.remove('hidden');

    const rev = Number(app.state.revision) || 0;
    if (app.lastDraftRevision !== rev) {
      app.lastDraftRevision = rev;
      app.draftIndexes = [];
      app.draftCustom = '';
    }

    if (app.state.pendingRoll) {
      app.manualRollerOpen = true;
    }

    renderPlayHeaderAndRoster();
    renderGmTheatreDrawer();
    renderClaimDrawer();
    renderTrpgTabsBar();
    renderTrpgTabContent();
  }

  function renderPlayHeaderAndRoster() {
    const r = app.room;
    const st = app.state;
    if (!r || !st) return;
    const camp = st.campaign || {};
    const self = getSelfMember();
    const hostMode = isSelfHost();

    document.getElementById('play-campaign-kicker').textContent = [
      camp.episode || '第一话',
      camp.edition || '自由规则',
      `rev ${st.revision ?? 0}`,
      self ? `身份：${self.nickname}${hostMode ? '（房主）' : ''}` : '旁观模式',
    ].join(' · ');

    document.getElementById('play-campaign-title').textContent = camp.title || r.title || '未命名跑团';
    document.getElementById('play-room-badge').textContent = `房间 ${r.roomCode}`;

    const gmBadge = document.getElementById('play-gm-mode-badge');
    gmBadge.textContent = r.gmMode === 'host-dsh' ? '💻 房主 DSH 主持' : '🤖 服务端 AI 主持';
    gmBadge.className = `hud-badge ${r.gmMode === 'host-dsh' ? '' : 'hud-badge--violet'}`;

    const modeBadge = document.getElementById('play-mode-badge');
    modeBadge.textContent = r.turnMode === 'instant' ? '即点即推' : '全员表态';
    modeBadge.className = `hud-badge ${r.turnMode === 'instant' ? 'hud-badge--warn' : 'hud-badge--accent'}`;
    updateWsBadge();

    document.getElementById('play-campaign-tagline').textContent = camp.tagline || '';

    document.getElementById('btn-host-settle').classList.toggle('hidden', !hostMode);
    document.getElementById('btn-host-mode').classList.toggle('hidden', !hostMode);
    document.getElementById('btn-host-gmmode').classList.toggle('hidden', !hostMode);

    const strip = document.getElementById('play-roster-strip');
    const canTakeover = Boolean(self && !hostMode && !r.hostOnline);
    strip.innerHTML = (r.members || []).map((m) => {
      const isMe = Boolean(self && m.clientId === self.clientId);
      return `
        <div class="teammate-chip${isMe ? ' is-self' : ''}">
          <span class="status-dot${m.online ? ' online' : ''}"></span>
          <strong>${esc(m.nickname)}${isMe ? ' (你)' : ''}</strong>
          ${m.role === 'host' ? '<span class="hud-badge hud-badge--warn">房主</span>' : ''}
          ${m.claimedActorName ? `<span class="hud-badge hud-badge--accent">${esc(m.claimedActorName)}</span>` : '<span class="hud-badge">未领卡</span>'}
          ${m.ready ? '<span class="hud-badge hud-badge--good">已表态</span>' : '<span class="hud-badge">思考中</span>'}
        </div>
      `;
    }).join('') + (canTakeover ? `<button type="button" class="btn btn-sm" id="btn-takeover-host">接管房主</button>` : '');

    const tb = document.getElementById('btn-takeover-host');
    if (tb && self) {
      tb.onclick = async () => {
        try {
          await apiRequest(`rooms/${r.roomCode}/transfer-host`, {
            method: 'POST', playerToken: app.playerToken, body: { targetClientId: self.clientId },
          });
          showToast('已接管房主');
        } catch (err) { showToast(err.message, true); }
      };
    }
  }

  function renderGmTheatreDrawer() {
    const drawer = document.getElementById('play-gm-drawer');
    if (!app.gmDrawerOpen && !app.gmRunning) {
      drawer.classList.add('hidden');
      return;
    }
    drawer.classList.remove('hidden');

    const logs = (app.room && Array.isArray(app.room.gmChatLog)) ? app.room.gmChatLog : [];
    const lastAssistant = [...logs].reverse().find((m) => m.role === 'assistant');
    const liveText = app.gmRunning
      ? (app.gmStreamText || app.gmStatusDetail || 'AI 主持人正在推演世界…')
      : (app.gmStreamText || (lastAssistant && lastAssistant.text) || '点击右侧「唤醒 AI 主持人推演」或直接在下方「总览」点选行动即可实时驱动剧情。');

    drawer.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
        <div style="display:flex;align-items:center;gap:8px;">
          <span class="kicker">AI GM LIVE THEATRE · 服务端主持人实况推演流</span>
          ${app.gmRunning
            ? `<span class="hud-badge hud-badge--warn">${esc(app.gmStatusDetail || '实时生成中…')}</span>`
            : '<span class="hud-badge hud-badge--good">待命就绪</span>'
          }
        </div>
        <div style="display:flex;gap:6px;">
          <button type="button" class="btn btn-sm btn-primary" id="btn-wake-server-gm" ${app.gmRunning ? 'disabled' : ''}>
            🤖 唤醒 AI 主持人推演本幕
          </button>
          <button type="button" class="btn btn-sm btn-ghost" id="btn-hide-gm-drawer">收起</button>
        </div>
      </div>
      <div class="gm-stream-box">${esc(liveText)}</div>
    `;

    const hideBtn = drawer.querySelector('#btn-hide-gm-drawer');
    if (hideBtn) {
      hideBtn.onclick = () => {
        app.gmDrawerOpen = false;
        renderGmTheatreDrawer();
      };
    }

    const wakeBtn = drawer.querySelector('#btn-wake-server-gm');
    if (wakeBtn) {
      wakeBtn.onclick = async () => {
        if (!app.activeRoomCode) return;
        app.gmRunning = true;
        app.gmStreamText = '';
        app.gmStatusDetail = '正在呼叫服务端 AI 主持人…';
        renderGmTheatreDrawer();
        try {
          await apiRequest(`rooms/${app.activeRoomCode}/gm-turn`, {
            method: 'POST',
            playerToken: app.playerToken || undefined,
            body: {},
          });
        } catch (err) {
          app.gmRunning = false;
          renderGmTheatreDrawer();
          showToast(err.message, true);
        }
      };
    }
  }

  document.getElementById('btn-toggle-gm-drawer').addEventListener('click', () => {
    app.gmDrawerOpen = !app.gmDrawerOpen;
    renderGmTheatreDrawer();
  });

  document.getElementById('btn-copy-play-link').addEventListener('click', () => {
    if (app.activeRoomCode) copyText(buildPlayInviteUrl(app.activeRoomCode), '已复制邀请链接');
  });

  document.getElementById('btn-toggle-claim-panel').addEventListener('click', () => {
    if (!app.playerToken) {
      showToast('请先在上方填写昵称加入房间后再认领或新建角色卡', true);
      return;
    }
    app.claimDrawerOpen = !app.claimDrawerOpen;
    renderClaimDrawer();
  });

  document.getElementById('btn-host-settle').addEventListener('click', async () => {
    if (!app.activeRoomCode) return;
    try {
      await apiRequest(`rooms/${app.activeRoomCode}/settle`, { method: 'POST', playerToken: app.playerToken, body: {} });
      showToast('已结算并派发当前回合');
    } catch (err) { showToast(err.message, true); }
  });

  document.getElementById('btn-host-mode').addEventListener('click', async () => {
    if (!app.room) return;
    const next = app.room.turnMode === 'instant' ? 'all-ready' : 'instant';
    try {
      await apiRequest(`rooms/${app.room.roomCode}/mode`, { method: 'POST', playerToken: app.playerToken, body: { turnMode: next } });
      showToast(`回合模式已切换为：${next === 'instant' ? '即点即推' : '全员表态'}`);
    } catch (err) { showToast(err.message, true); }
  });

  document.getElementById('btn-host-gmmode').addEventListener('click', async () => {
    if (!app.room) return;
    const next = app.room.gmMode === 'host-dsh' ? 'server-engine' : 'host-dsh';
    try {
      await apiRequest(`rooms/${app.room.roomCode}/mode`, { method: 'POST', playerToken: app.playerToken, body: { gmMode: next } });
      showToast(`主持源已切换为：${next === 'host-dsh' ? '房主 DSH 客户端' : '服务端自主 AI 引擎'}`);
    } catch (err) { showToast(err.message, true); }
  });

  document.getElementById('btn-leave-room').addEventListener('click', async () => {
    if (app.activeRoomCode && app.playerToken) {
      try {
        await apiRequest(`rooms/${app.activeRoomCode}/leave`, { method: 'POST', playerToken: app.playerToken, body: {} });
      } catch {}
      if (!isSelfHost()) saveRoomToken(app.activeRoomCode, '');
    }
    disconnectActiveRoom(true);
    setMode('library');
  });

  function renderClaimDrawer() {
    const drawer = document.getElementById('play-claim-drawer');
    if (!app.claimDrawerOpen || !app.room || !app.state || !app.playerToken) {
      drawer.classList.add('hidden');
      drawer.innerHTML = '';
      return;
    }
    drawer.classList.remove('hidden');

    const st = app.state;
    const self = getSelfMember();
    const allActors = [
      ...(st.player ? [{ id: 'pc', label: '主角', actor: st.player }] : []),
      ...(Array.isArray(st.party) ? st.party.map((p) => ({ id: p.id, label: '同队', actor: p })) : []),
    ];

    const slotsHtml = allActors.length
      ? allActors.map((item) => {
          const holder = (app.room.members || []).find(
            (m) => m.claimedActorId === item.id || (item.id === 'pc' && st.player && m.claimedActorId === st.player.id),
          );
          const isMine = holder && self && holder.clientId === self.clientId;
          const isTaken = holder && !isMine;
          return `
            <div class="claim-slot">
              <div>
                <strong>${esc(item.actor.name || item.id)}</strong>
                <span class="hud-badge">${esc(item.label)}</span>
                <span style="font-size:12px;color:var(--text-secondary);">${esc(item.actor.publicRole || item.actor.role || '')}</span>
                <div style="font-size:11.5px;color:var(--text-muted);">HP ${item.actor.hp ?? '—'}/${item.actor.maxHp ?? '—'} · ${holder ? `控制者：${esc(holder.nickname)}` : '可认领'}</div>
              </div>
              <div>
                ${isMine
                  ? `<button type="button" class="btn btn-sm btn-ghost" data-claim-id="">取消认领</button>`
                  : isTaken
                    ? `<button type="button" class="btn btn-sm" disabled>已被认领</button>`
                    : `<button type="button" class="btn btn-sm btn-primary" data-claim-id="${esc(item.id)}">认领</button>`
                }
              </div>
            </div>
          `;
        }).join('')
      : '<div style="color:var(--text-muted);font-size:13px;">尚无现成角色卡，可在右侧直接创建！</div>';

    drawer.innerHTML = `
      <div class="claim-grid">
        <div>
          <div class="kicker" style="margin-bottom:8px;">CLAIM CHARACTER · 认领在场角色</div>
          <div class="claim-slot-list">${slotsHtml}</div>
        </div>
        <div>
          <div class="kicker" style="margin-bottom:8px;">CREATE CHARACTER · 新建并认领角色卡</div>
          <form id="browser-create-char-form">
            <div class="form-grid-2">
              <div class="form-field"><label>姓名 *</label><input type="text" class="hud-input" name="name" maxlength="60" required /></div>
              <div class="form-field"><label>身份 / 定位</label><input type="text" class="hud-input" name="role" maxlength="60" /></div>
            </div>
            <div class="form-grid-2">
              <div class="form-field"><label>专长流派</label><input type="text" class="hud-input" name="path" maxlength="60" /></div>
              <div class="form-field"><label>生命上限 / 能量上限</label>
                <div style="display:flex;gap:6px;">
                  <input type="number" class="hud-input" name="maxHp" value="12" min="1" />
                  <input type="number" class="hud-input" name="maxQi" value="6" min="0" />
                </div>
              </div>
            </div>
            <div class="form-field"><label>角色台词 / 性格备注</label><input type="text" class="hud-input" name="quote" maxlength="160" /></div>
            <div style="display:flex;justify-content:flex-end;gap:8px;">
              <button type="button" class="btn btn-sm btn-ghost" id="btn-close-claim-drawer">收起</button>
              <button type="submit" class="btn btn-sm btn-primary">创建并认领</button>
            </div>
          </form>
        </div>
      </div>
    `;

    drawer.querySelector('#btn-close-claim-drawer').onclick = () => {
      app.claimDrawerOpen = false;
      renderClaimDrawer();
    };
    drawer.querySelectorAll('[data-claim-id]').forEach((btn) => {
      btn.onclick = async () => {
        const id = btn.getAttribute('data-claim-id');
        try {
          await apiRequest(`rooms/${app.activeRoomCode}/claim`, {
            method: 'POST', playerToken: app.playerToken, body: { actorId: id || null },
          });
          showToast(id ? '认领成功' : '已取消认领');
        } catch (err) { showToast(err.message, true); }
      };
    });
    drawer.querySelector('#browser-create-char-form').onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const maxHp = Number(fd.get('maxHp')) || 12;
      const maxQi = Number(fd.get('maxQi')) || 6;
      try {
        await apiRequest(`rooms/${app.activeRoomCode}/claim`, {
          method: 'POST',
          playerToken: app.playerToken,
          body: {
            createCharacter: {
              name: String(fd.get('name') || '').trim(),
              role: String(fd.get('role') || '').trim(),
              path: String(fd.get('path') || '').trim(),
              hp: maxHp, maxHp, qi: maxQi, maxQi,
              quote: String(fd.get('quote') || '').trim(),
            },
          },
        });
        app.claimDrawerOpen = false;
        showToast('角色卡已创建并认领！');
      } catch (err) { showToast(err.message, true); }
    };
  }

  /* ------------------------------------------------------------------------ */
  /* 9 Mega-Engine Views Implementation                                        */
  /* ------------------------------------------------------------------------ */

  document.getElementById('trpg-tabs').addEventListener('click', (e) => {
    const tabBtn = e.target.closest('.trpg-tab[data-tab]');
    if (!tabBtn) return;
    app.trpgTab = tabBtn.getAttribute('data-tab');
    renderTrpgTabsBar();
    renderTrpgTabContent();
  });

  function renderTrpgTabsBar() {
    const st = app.state || {};
    const sp = st.progression && Number.isInteger(st.progression.skillPoints) ? st.progression.skillPoints : 0;
    const labels = {
      overview: st.pendingRoll ? '🎲 总览(待掷骰!)' : '总览与检定',
      player: sp > 0 ? `主角与技能 (+${sp}点)` : '主角与技能',
      party: `同队与迷雾 (${Array.isArray(st.party) ? st.party.length : 0})`,
      shop: `商店与卡牌 (${st.economy?.balance ?? 0}${st.economy?.currencySymbol || 'G'})`,
      director: '导演与终局',
      clues: `线索簿 (${Array.isArray(st.clues) ? st.clues.length : 0})`,
      choices: `选择记录 (${Array.isArray(st.choiceHistory) ? st.choiceHistory.length : 0})`,
      log: `战报 (${Array.isArray(st.log) ? st.log.length : 0})`,
      rolls: `骰点 (${Array.isArray(st.rolls) ? st.rolls.length : 0})`,
    };
    document.querySelectorAll('#trpg-tabs .trpg-tab').forEach((btn) => {
      const k = btn.getAttribute('data-tab');
      btn.classList.toggle('active', k === app.trpgTab);
      if (labels[k]) btn.textContent = labels[k];
    });
  }

  function renderMeter(label, val, max, toneClass = '') {
    if (val === undefined || val === null) return '';
    const hasMax = max !== undefined && max !== null && Number(max) > 0;
    const width = hasMax ? pct(val, max) : 100;
    return `
      <div class="meter-box">
        <div class="meter-top">
          <span>${esc(label)}</span>
          <span class="mono">${esc(val)}${hasMax ? ` / ${esc(max)}` : ''}</span>
        </div>
        <div class="meter-track">
          <div class="meter-fill ${toneClass}" style="width:${width}%;"></div>
        </div>
      </div>
    `;
  }

  async function runPlayerAction(action, payload = {}, okMsg = '') {
    if (!app.activeRoomCode) return null;
    try {
      const res = await apiRequest(`rooms/${app.activeRoomCode}/player-action`, {
        method: 'POST',
        playerToken: app.playerToken || undefined,
        body: { action, ...payload },
      });
      app.room = res.room;
      app.state = res.state;
      if (okMsg || (res.result && res.result.summary)) {
        showToast(okMsg || res.result.summary);
      }
      renderPlayWorkspace();
      return res;
    } catch (err) {
      showToast(err.message, true);
      return null;
    }
  }

  function renderTrpgTabContent() {
    const panel = document.getElementById('trpg-tab-panel');
    if (!app.state || !app.room) { panel.innerHTML = ''; return; }
    const st = app.state;
    const r = app.room;

    switch (app.trpgTab) {
      case 'overview': renderOverviewTab(panel, st, r); break;
      case 'player': renderPlayerAndSkillsTab(panel, st, r); break;
      case 'party': renderPartyDossiersTab(panel, st, r); break;
      case 'shop': renderShopAndCardsTab(panel, st, r); break;
      case 'director': renderDirectorAndEndingsTab(panel, st, r); break;
      case 'clues': renderCluesTab(panel, st); break;
      case 'choices': renderChoicesTab(panel, st); break;
      case 'log': renderLogTab(panel, st); break;
      case 'rolls': renderRollsTab(panel, st); break;
      default: renderOverviewTab(panel, st, r);
    }
  }

  /* ---- Tab 1: Overview + Inline Visual Manual Dice Roller + Party Beats --- */

  function renderOverviewTab(panel, st, r) {
    const scene = st.scene || {};
    const choices = Array.isArray(scene.choices) ? scene.choices : [];
    const choiceContexts = Array.isArray(scene.choiceContexts) ? scene.choiceContexts : [];
    const partyBeats = Array.isArray(scene.partyBeats) ? scene.partyBeats : [];
    const isMultiple = scene.selectionMode === 'multiple';
    const self = getSelfMember();

    const eco = st.economy || {};
    const rollCfg = st.directorConfig?.rollConfig || {};
    const fateCur = rollCfg.fateRerolls?.current ?? 2;
    const fateMax = rollCfg.fateRerolls?.max ?? 2;
    const latestRoll = app.lastRolledResult || st.lastManualRoll || (Array.isArray(st.rolls) && st.rolls.length ? st.rolls[st.rolls.length - 1] : null);

    // Top Floating Roll & Economy HUD Strip
    const hudStripHtml = `
      <div class="overview-HudStrip">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <span class="kicker">🎲 最近检定</span>
          ${latestRoll
            ? `<span style="font-size:13px;">
                <strong>${esc(latestRoll.actor || '主角')}</strong> · ${esc(latestRoll.label || '检定')}：
                <span class="mono" style="color:var(--cyan-bright);">${esc(latestRoll.formulaText || latestRoll.detail || latestRoll.total)}</span>
                ${latestRoll.outcomeLabel ? `<span class="hud-badge ${latestRoll.success ? 'hud-badge--good' : 'hud-badge--bad'}">${esc(latestRoll.outcomeLabel)}</span>` : ''}
              </span>`
            : '<span style="font-size:12.5px;color:var(--text-muted);">本幕尚未掷骰</span>'
          }
        </div>
        <div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap;">
          <span class="hud-badge hud-badge--violet">✨ 命运重投 ${fateCur}/${fateMax}</span>
          <span class="hud-badge hud-badge--warn">💰 ${esc(eco.balance ?? 0)} ${esc(eco.currencyName || '金币')}</span>
          <button type="button" class="btn btn-sm ${st.pendingRoll ? 'btn-gold' : ''}" id="btn-toggle-inline-roller">
            ${st.pendingRoll ? '🎲 待亲手掷骰！' : (app.manualRollerOpen ? '收起检定台' : '🎲 手动检定台')}
          </button>
        </div>
      </div>
    `;

    // Inline Visual Manual Dice Roller Stage
    const pending = st.pendingRoll;
    const showRoller = Boolean(pending || app.manualRollerOpen || app.lastRolledResult);
    let rollerHtml = '';
    if (showRoller) {
      const abilityHand = st.randomizers?.decks?.ability?.hand || [];
      const activePartners = (st.party || []).filter((m) => m && m.lifeStatus === 'active' && m.faction !== 'hostile');
      const shownRoll = !pending ? (app.lastRolledResult || st.lastManualRoll) : null;
      const cubeTone = shownRoll
        ? (shownRoll.success ? 'crit-ok' : 'crit-bad')
        : (app.diceTumbling ? 'tumbling' : '');
      const cubeVal = app.diceTumbling
        ? app.diceDisplayValue
        : (shownRoll ? String(shownRoll.total) : '?');

      rollerHtml = `
        <section class="manual-roll-stage">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <div>
              <div class="kicker" style="color:var(--warn);">INLINE VISUAL DICE CHECK · 现场手动可视化检定台</div>
              <h3 style="margin:3px 0 0;font-size:17px;">
                ${pending
                  ? `🎯 待检定：${esc(pending.actor)} · 「${esc(pending.label)}」 (目标 DC ${esc(pending.dc)})`
                  : (shownRoll ? `🎲 检定揭晓：${esc(shownRoll.actor)} · 「${esc(shownRoll.label)}」` : '🎲 发起自由手动检定')
                }
              </h3>
            </div>
            <span class="hud-badge mono">骰制：${esc((pending?.diceSystem || rollCfg.diceSystem || 'd20').toUpperCase())}</span>
          </div>

          ${pending && (pending.stakesSuccess || pending.stakesFail) ? `
            <div style="margin-top:8px;font-size:12.5px;color:var(--text-secondary);">
              ${pending.stakesSuccess ? `✅ 成功预期：${esc(pending.stakesSuccess)}　` : ''}
              ${pending.stakesFail ? `⚠️ 失败风险：${esc(pending.stakesFail)}` : ''}
            </div>
          ` : ''}

          ${!pending && !shownRoll ? `
            <div class="form-grid-2" style="margin-top:10px;">
              <input type="text" class="hud-input" id="adhoc-roll-label" placeholder="检定行动名（如：潜行撬锁 / 洞察微表情）" value="现场行动检定" />
              <input type="number" class="hud-input mono" id="adhoc-roll-dc" placeholder="目标 DC" value="${esc(rollCfg.baseDc || 12)}" min="2" max="40" />
            </div>
          ` : ''}

          <div class="form-grid-2" style="margin-top:10px;">
            <div>
              <label style="font-size:12px;color:var(--text-secondary);display:block;margin-bottom:4px;">🃏 打出能力战术卡助推（可选）</label>
              <select class="hud-select" id="roll-ability-card-sel">
                <option value="">不使用能力卡</option>
                ${abilityHand.map((c) => `<option value="${esc(c.instanceId || c.id)}">${esc(c.name)}（${esc(c.effectText || `+${c.rollBonus || 0}`)}）</option>`).join('')}
              </select>
            </div>
            <div>
              <label style="font-size:12px;color:var(--text-secondary);display:block;margin-bottom:4px;">💕 请求在场同伴默契援护（可选）</label>
              <select class="hud-select" id="roll-assist-partner-sel">
                <option value="">独立完成（不请求援护）</option>
                ${activePartners.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}（援护加值 +${esc(p.assistBonus ?? p.relationship?.assistBonus ?? 1)}）</option>`).join('')}
              </select>
            </div>
          </div>

          <div class="dice-display-row">
            <div class="big-die-cube ${cubeTone}" id="visual-die-cube">${esc(cubeVal)}</div>
            <div style="flex:1;min-width:220px;">
              ${pending ? `
                <div style="font-size:13px;color:var(--text-secondary);margin-bottom:6px;">
                  自动匹配技能：<strong style="color:var(--cyan-bright);">${esc(pending.skillName || '通用检定')} Lv.${esc(pending.skillLevel ?? 0)} (+${esc(pending.skillBonus ?? 0)})</strong>
                  ${pending.equipmentBonus ? ` · 装备加成 +${esc(pending.equipmentBonus)}` : ''}
                </div>
              ` : ''}

              ${shownRoll ? `
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                  <span class="hud-badge ${shownRoll.success ? 'hud-badge--good' : 'hud-badge--bad'}" style="font-size:13.5px;padding:4px 11px;">
                    【${esc(shownRoll.outcomeLabel)}】 总值 ${esc(shownRoll.total)} vs DC ${esc(shownRoll.dc)}
                  </span>
                  <span class="mono" style="font-size:12.5px;color:var(--cyan-bright);">${esc(shownRoll.formulaText || shownRoll.detail)}</span>
                </div>
                ${Array.isArray(shownRoll.breakdown) && shownRoll.breakdown.length ? `
                  <div class="breakdown-chips">
                    ${shownRoll.breakdown.map((b) => `<span class="hud-badge mono">${esc(b.label)}: ${b.value >= 0 ? `+${b.value}` : b.value}</span>`).join('')}
                  </div>
                ` : ''}
              ` : ''}

              <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;">
                <button type="button" class="btn btn-gold" id="btn-execute-visual-roll" ${app.diceTumbling ? 'disabled' : ''}>
                  🎲 ${pending ? '亲手掷骰！' : '立即投掷新检定'}
                </button>
                ${shownRoll && fateCur > 0 ? `
                  <button type="button" class="btn" id="btn-fate-reroll" ${app.diceTumbling ? 'disabled' : ''}>
                    ✨ 消耗命运点重投 (剩 ${fateCur})
                  </button>
                ` : ''}
                ${shownRoll ? `
                  <button type="button" class="btn btn-primary" id="btn-confirm-roll-to-gm" ${app.diceTumbling ? 'disabled' : ''}>
                    ⚡ 确认结果并唤醒 GM 推进剧情
                  </button>
                ` : ''}
              </div>
            </div>
          </div>
        </section>
      `;
    }

    // Autonomous Companion Party Beats (`🎭 本拍同伴动向与发言`)
    const partyBeatsHtml = partyBeats.length
      ? `
        <div class="party-beats-wrap">
          <div class="kicker" style="color:#c4b5fd;">🎭 PARTY AUTONOMOUS BEATS · 本拍在场同伴动向与发言</div>
          <div class="party-beats-grid">
            ${partyBeats.map((b) => `
              <div class="party-beat-card">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                  <strong style="color:var(--cyan-bright);">${esc(b.name)}</strong>
                  ${b.mood ? `<span class="hud-badge hud-badge--violet">${esc(b.mood)}</span>` : ''}
                </div>
                ${b.action ? `<div style="font-size:12.5px;color:var(--text-secondary);margin-top:4px;">*${esc(b.action)}*</div>` : ''}
                ${b.line ? `<div style="font-size:13.5px;color:var(--text-primary);margin-top:5px;font-weight:500;">${esc(b.line)}</div>` : ''}
                ${b.relationHint ? `<div style="font-size:11.5px;color:#f9a8d4;margin-top:5px;">💭 ${esc(b.relationHint)}</div>` : ''}
              </div>
            `).join('')}
          </div>
        </div>
      `
      : '';

    const mySubmission = self && r.currentRound && Array.isArray(r.currentRound.submissions)
      ? r.currentRound.submissions.find((s) => s.clientId === self.clientId)
      : null;
    const roundDispatched = Boolean(st.pendingChoice || app.pendingDispatch);
    const locked = app.submittingChoice || (roundDispatched && r.turnMode !== 'instant');

    const choicesHtml = choices.length
      ? `<ol class="choices-list">${choices.map((ch, idx) => {
          const subCtx = choiceContexts[idx] ? `<span class="choice-sub">${esc(choiceContexts[idx])}</span>` : '';
          if (isMultiple) {
            const checked = app.draftIndexes.includes(idx);
            return `
              <li>
                <label class="choice-check-label${checked ? ' picked' : ''}">
                  <input type="checkbox" data-toggle-idx="${idx}" ${checked ? 'checked' : ''} ${locked ? 'disabled' : ''} />
                  <span class="choice-num">${String(idx + 1).padStart(2, '0')}</span>
                  <span><span>${esc(ch)}</span>${subCtx}</span>
                </label>
              </li>
            `;
          }
          const picked = mySubmission && Array.isArray(mySubmission.indexes) && mySubmission.indexes.includes(idx);
          return `
            <li>
              <button type="button" class="choice-btn${picked ? ' picked' : ''}" data-pick-idx="${idx}" ${locked ? 'disabled' : ''}>
                <span class="choice-num">${String(idx + 1).padStart(2, '0')}</span>
                <span><span>${esc(ch)}</span>${subCtx}</span>
              </button>
            </li>
          `;
        }).join('')}</ol>`
      : '<div style="margin:10px 0;font-size:13px;color:var(--text-muted);">当前场景可自由行动，请在下方输入你的角色台词或行动方案。</div>';

    const partyActors = [
      ...(st.player ? [{ id: 'pc', tag: '主角', actor: st.player }] : []),
      ...(Array.isArray(st.party) ? st.party.map((p) => ({ id: p.id, tag: p.publicRole || '同伴', actor: p })) : []),
    ];
    const miniPartyHtml = partyActors.length
      ? `<div class="mini-grid">${partyActors.map((item) => {
          const a = item.actor;
          const rel = a.relationship || {};
          const lifeBadge = a.lifeStatus && a.lifeStatus !== 'active'
            ? `<span class="hud-badge hud-badge--bad">${esc(a.lifeStatusLabel || a.lifeStatus)}</span>`
            : '';
          const relBadge = item.id !== 'pc'
            ? `<span class="hud-badge hud-badge--pink">💕 ${esc(rel.attitudeLabel || rel.stage || '初识')}</span>`
            : '';
          return `
            <div class="hud-card" style="padding:13px 15px;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
                <strong>${esc(a.name || item.id)}</strong>
                <div style="display:flex;gap:4px;flex-wrap:wrap;">
                  ${lifeBadge}
                  ${relBadge}
                  <span class="hud-badge">${esc(item.tag)}</span>
                </div>
              </div>
              ${a.hp !== undefined ? `<div style="margin-top:8px;">${renderMeter('生命 HP', a.hp, a.maxHp, 'is-hp')}</div>` : ''}
            </div>
          `;
        }).join('')}</div>`
      : '';

    const evtBanner = st.lastTriggeredEvent
      ? `<div class="hud-banner hud-banner--warn" style="margin-top:0;">
          <strong>⚡ 突发事件触发【${esc(st.lastTriggeredEvent.categoryLabel)} · ${esc(st.lastTriggeredEvent.title)}】</strong>：${esc(st.lastTriggeredEvent.hook)}
        </div>`
      : '';

    panel.innerHTML = `
      <div class="trpg-stack">
        ${hudStripHtml}
        ${evtBanner}
        ${rollerHtml}

        <section class="hud-card trpg-card">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <span class="kicker">STAGE SCENE · ${esc(scene.act || '当前幕')}</span>
            ${scene.state ? `<span class="hud-badge hud-badge--accent">${esc(scene.state)}</span>` : ''}
          </div>
          <h3 class="scene-title">${esc(scene.title || '等待开场')}</h3>
          ${scene.summary ? `<p class="scene-summary">${esc(scene.summary)}</p>` : ''}
          ${scene.goal ? `<div class="scene-goal"><span class="kicker">眼下目标</span><span>${esc(scene.goal)}</span></div>` : ''}
          ${scene.context ? `<div class="scene-context">${esc(scene.context)}</div>` : ''}

          ${partyBeatsHtml}

          <div style="margin-top:12px;">
            <span class="kicker">YOUR ACTION · 选择或输入你的行动 ${isMultiple ? '（支持多选）' : ''}</span>
            ${choicesHtml}
            <div class="custom-action-bar">
              <input type="text" class="hud-input" id="overview-custom-input" maxlength="2000"
                value="${esc(app.draftCustom)}"
                placeholder="${self ? '或者，写一句你的角色台词 / 自由行动 / 与同伴私下互动…' : '先在上方加入房间后即可提交行动…'}"
                ${locked ? 'disabled' : ''} />
              <button type="button" class="btn btn-primary" id="overview-submit-btn" ${locked ? 'disabled' : ''}>提交行动</button>
            </div>

            ${mySubmission ? `
              <div class="hud-banner">
                <strong>你已表态：</strong> ${esc([...(mySubmission.texts || []), mySubmission.custom ? `自由行动：${mySubmission.custom}` : ''].filter(Boolean).join('；'))}
              </div>
            ` : ''}

            ${roundDispatched ? `
              <div class="hud-banner hud-banner--warn">
                <strong>本拍行动已汇总派发！</strong>
                <span>${app.gmRunning ? '服务端 AI 主持人正在实时推演下一幕…' : '等待 AI 主持人更新下一幕场景…'}</span>
              </div>
            ` : ''}
          </div>
        </section>

        ${miniPartyHtml}
      </div>
    `;

    // Wire roller events
    const toggleRollerBtn = panel.querySelector('#btn-toggle-inline-roller');
    if (toggleRollerBtn) {
      toggleRollerBtn.onclick = () => {
        app.manualRollerOpen = !app.manualRollerOpen;
        if (!app.manualRollerOpen) app.lastRolledResult = null;
        renderOverviewTab(panel, st, r);
      };
    }

    const execRollBtn = panel.querySelector('#btn-execute-visual-roll');
    if (execRollBtn) {
      execRollBtn.onclick = () => performAnimatedManualRoll(panel, false);
    }
    const rerollBtn = panel.querySelector('#btn-fate-reroll');
    if (rerollBtn) {
      rerollBtn.onclick = () => performAnimatedManualRoll(panel, true);
    }
    const confirmToGmBtn = panel.querySelector('#btn-confirm-roll-to-gm');
    if (confirmToGmBtn) {
      confirmToGmBtn.onclick = async () => {
        if (!app.playerToken) { showToast('请先加入房间', true); return; }
        try {
          const res = await apiRequest(`rooms/${app.activeRoomCode}/roll`, {
            method: 'POST',
            playerToken: app.playerToken,
            body: { action: 'confirm', dispatchToGm: true },
          });
          app.room = res.room;
          app.state = res.state;
          app.lastRolledResult = null;
          app.manualRollerOpen = false;
          showToast('检定结果已发送给 AI 主持人推进剧情！');
          renderPlayWorkspace();
        } catch (err) { showToast(err.message, true); }
      };
    }

    // Wire choice events
    const customInput = panel.querySelector('#overview-custom-input');
    if (customInput) {
      customInput.oninput = () => { app.draftCustom = customInput.value; };
      customInput.onkeydown = (ev) => {
        if (ev.key === 'Enter') {
          ev.preventDefault();
          submitOverviewAction(isMultiple ? app.draftIndexes : [], app.draftCustom);
        }
      };
    }
    panel.querySelectorAll('[data-pick-idx]').forEach((btn) => {
      btn.onclick = () => submitOverviewAction([Number(btn.getAttribute('data-pick-idx'))], app.draftCustom);
    });
    panel.querySelectorAll('[data-toggle-idx]').forEach((chk) => {
      chk.onchange = () => {
        const idx = Number(chk.getAttribute('data-toggle-idx'));
        if (chk.checked && !app.draftIndexes.includes(idx)) app.draftIndexes.push(idx);
        else if (!chk.checked) app.draftIndexes = app.draftIndexes.filter((x) => x !== idx);
        renderOverviewTab(panel, st, r);
      };
    });
    const submitBtn = panel.querySelector('#overview-submit-btn');
    if (submitBtn) {
      submitBtn.onclick = () => submitOverviewAction(isMultiple ? app.draftIndexes : [], app.draftCustom);
    }
  }

  async function performAnimatedManualRoll(panel, isReroll) {
    if (!app.playerToken) {
      showToast('请先在上方填写昵称加入房间后再亲手掷骰', true);
      return;
    }
    const cardSel = panel.querySelector('#roll-ability-card-sel');
    const assistSel = panel.querySelector('#roll-assist-partner-sel');
    const adhocLabel = panel.querySelector('#adhoc-roll-label');
    const adhocDc = panel.querySelector('#adhoc-roll-dc');

    const payload = {
      reroll: Boolean(isReroll),
      abilityCardId: cardSel && cardSel.value ? cardSel.value : undefined,
      assistActorId: assistSel && assistSel.value ? assistSel.value : undefined,
      label: adhocLabel && adhocLabel.value ? adhocLabel.value.trim() : undefined,
      dc: adhocDc && adhocDc.value ? Number(adhocDc.value) : undefined,
    };

    app.diceTumbling = true;
    renderOverviewTab(panel, app.state, app.room);

    const tumbleInterval = setInterval(() => {
      const cube = document.getElementById('visual-die-cube');
      if (cube) cube.textContent = String(Math.floor(Math.random() * 20) + 1);
    }, 65);

    try {
      const [res] = await Promise.all([
        apiRequest(`rooms/${app.activeRoomCode}/roll`, {
          method: 'POST',
          playerToken: app.playerToken,
          body: payload,
        }),
        new Promise((r) => setTimeout(r, 620)),
      ]);
      clearInterval(tumbleInterval);
      app.diceTumbling = false;
      app.room = res.room;
      app.state = res.state;
      app.lastRolledResult = res.rollResult;
      showToast(`🎲 掷出 ${res.rollResult.total} vs DC ${res.rollResult.dc} · 【${res.rollResult.outcomeLabel}】！`);
      renderPlayWorkspace();
    } catch (err) {
      clearInterval(tumbleInterval);
      app.diceTumbling = false;
      renderPlayWorkspace();
      showToast(err.message, true);
    }
  }

  async function submitOverviewAction(indexes, custom) {
    if (!app.activeRoomCode || !app.state) return;
    if (!app.playerToken) {
      showToast('请先填写昵称加入房间后再提交行动', true);
      document.getElementById('input-join-nick').focus();
      return;
    }
    const safeIndexes = Array.isArray(indexes) ? indexes : [];
    const cleanCustom = String(custom || '').trim();
    if (!safeIndexes.length && !cleanCustom) {
      showToast('请选择一个选项或输入自由行动', true);
      return;
    }
    const sceneChoices = Array.isArray(app.state.scene?.choices) ? app.state.scene.choices : [];
    app.submittingChoice = true;
    try {
      const res = await apiRequest(`rooms/${app.activeRoomCode}/submit`, {
        method: 'POST',
        playerToken: app.playerToken,
        body: {
          revision: app.state.revision,
          indexes: safeIndexes,
          texts: safeIndexes.map((i) => sceneChoices[i] || ''),
          custom: cleanCustom,
        },
      });
      app.room = res.room;
      app.state = res.state;
      app.draftIndexes = [];
      app.draftCustom = '';
      if (res.dispatched) {
        app.pendingDispatch = res.turnBatch;
        showToast('行动已派发，AI 主持人即将推进下一幕！');
      } else {
        showToast('行动已记录，等待其他队友表态…');
      }
    } catch (err) {
      showToast(err.message, true);
    } finally {
      app.submittingChoice = false;
      renderPlayWorkspace();
    }
  }

  /* ---- Tab 2: Protagonist Sheet & Dynamic Worldview Skill Tree ------------ */

  function renderPlayerAndSkillsTab(panel, st) {
    const p = st.player;
    const prog = st.progression || { level: 1, xp: 0, nextLevelXp: 100, skillPoints: 4 };
    const skillTree = st.skillTree || {};
    const catalog = (st._catalogMeta && Array.isArray(st._catalogMeta.skills)) ? st._catalogMeta.skills : [];

    const meters = [];
    if (p) {
      if (p.hp !== undefined) meters.push(renderMeter('生命 / 气血', p.hp, p.maxHp, 'is-hp'));
      if (p.qi !== undefined) meters.push(renderMeter('能量 / 灵息', p.qi, p.maxQi, ''));
      if (Array.isArray(p.customStats)) {
        for (const cs of p.customStats) {
          if (cs && cs.label) meters.push(renderMeter(cs.label, cs.value, cs.max, cs.hp ? 'is-hp' : ''));
        }
      }
    }
    const attrs = p && p.attributes && typeof p.attributes === 'object' ? Object.entries(p.attributes) : [];

    const heroHtml = p
      ? `
        <article class="hud-card trpg-card">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
            <span class="kicker">PROTAGONIST · 主角状态与专属世界观属性</span>
            <span class="hud-badge hud-badge--accent">Lv.${esc(prog.level ?? 1)} · XP ${esc(prog.xp ?? 0)}/${esc(prog.nextLevelXp ?? 100)}</span>
          </div>
          <h3 style="margin:6px 0 4px;font-size:20px;">${esc(p.name)} <span style="font-size:13.5px;color:var(--text-secondary);font-weight:400;">${esc([p.role, p.path, p.school].filter(Boolean).join(' · '))}</span></h3>
          ${meters.length ? `<div class="meters-grid">${meters.join('')}</div>` : ''}
          ${attrs.length ? `
            <div class="kicker" style="margin-top:8px;">WORLD ATTRIBUTES · 世界观核心属性</div>
            <div class="attr-grid">${attrs.map(([k, v]) => `<div class="attr-cell"><div class="attr-val">${esc(v)}</div><div class="attr-key">${esc(k)}</div></div>`).join('')}</div>
          ` : ''}
          ${p.quote ? `<div class="quote-block">“${esc(p.quote)}”</div>` : ''}
        </article>
      `
      : `<div class="hud-card trpg-card empty-box"><p class="empty-title">尚未创建主角卡</p><p class="empty-desc">点击顶部「👤 角色认领 / 建卡」即可一键创建。</p></div>`;

    const skillsByCat = new Map();
    for (const sk of catalog) {
      const cat = sk.categoryLabel || sk.category || '核心技能';
      if (!skillsByCat.has(cat)) skillsByCat.set(cat, []);
      skillsByCat.get(cat).push(sk);
    }

    const skillsHtml = Array.from(skillsByCat.entries()).map(([catName, list]) => `
      <div style="margin-top:14px;">
        <div class="kicker" style="margin-bottom:8px;">${esc(catName)}</div>
        <div class="skill-grid">
          ${list.map((sk) => {
            const node = skillTree[sk.id] || {};
            const lv = Number(node.level ?? sk.level ?? 0);
            const maxLv = Number(sk.maxLevel || 5);
            return `
              <div class="skill-card">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                  <strong>${esc(sk.name)}</strong>
                  <span class="hud-badge ${lv > 0 ? 'hud-badge--accent' : ''}">Lv.${lv}/${maxLv} (检定 +${lv})</span>
                </div>
                <div style="font-size:12px;color:var(--text-secondary);margin:5px 0 8px;">${esc(sk.description || '')}</div>
                <div style="display:flex;justify-content:space-between;align-items:center;">
                  <span style="font-size:11.5px;color:var(--text-muted);">${lv >= 3 && sk.milestones?.['3'] ? `★ ${esc(sk.milestones['3'])}` : 'Lv.3 解锁专精词条'}</span>
                  <button type="button" class="btn btn-sm ${prog.skillPoints > 0 && lv < maxLv ? 'btn-primary' : ''}"
                    data-skill-up="${esc(sk.id)}"
                    ${!app.playerToken || prog.skillPoints <= 0 || lv >= maxLv ? 'disabled' : ''}>
                    +1 升级
                  </button>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `).join('');

    panel.innerHTML = `
      <div class="trpg-stack">
        ${heroHtml}
        <section class="hud-card trpg-card">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
            <div>
              <div class="kicker">SKILL TREE & PROGRESSION · 专属技能树与加点</div>
              <h3 style="margin:4px 0 0;">可用技能点：<span class="mono" style="color:var(--warn);">${esc(prog.skillPoints ?? 0)}</span> 点</h3>
            </div>
            <span style="font-size:12.5px;color:var(--text-secondary);">点亮技能后，在总览进行对应手动检定时将自动叠加 +Lv 修正！</span>
          </div>
          ${skillsHtml}
        </section>
      </div>
    `;

    panel.querySelectorAll('[data-skill-up]').forEach((btn) => {
      btn.onclick = () => runPlayerAction('skill-allocate', { skillId: btn.getAttribute('data-skill-up'), delta: 1 });
    });
  }

  /* ---- Tab 3: Companions, Romance Progress & Fog-of-War Secret Dossiers --- */

  function renderPartyDossiersTab(panel, st, r) {
    const party = Array.isArray(st.party) ? st.party : [];
    if (!party.length) {
      panel.innerHTML = `<div class="hud-card trpg-card empty-box"><p class="empty-title">当前还没有同伴入队</p></div>`;
      return;
    }

    const resLaw = st.directorConfig?.mortalityAndReturn?.resurrectionLaw || 'mystic-revival';

    panel.innerHTML = `<div class="trpg-stack">${party.map((m) => {
      const holder = (r.members || []).find((mem) => mem.claimedActorId === m.id);
      const rel = m.relationship || {};
      const memories = Array.isArray(rel.memories) ? rel.memories : [];
      const secrets = Array.isArray(m.hiddenSecrets) ? m.hiddenSecrets : [];
      const life = m.lifeStatus || 'active';
      const canAttemptReturn = life === 'mia_exited' || (life === 'dead' && resLaw !== 'realistic-no-resurrection');

      return `
        <article class="hud-card trpg-card">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <span class="kicker">COMPANION DOSSIER · ${esc(m.publicRole || m.role || '同伴档案')}</span>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              ${holder ? `<span class="hud-badge hud-badge--accent">操控者：${esc(holder.nickname)}</span>` : ''}
              <span class="hud-badge ${life === 'active' ? 'hud-badge--good' : 'hud-badge--bad'}">${esc(m.lifeStatusLabel || life)}</span>
              <span class="hud-badge hud-badge--violet">立场：${esc(m.factionLabel || m.faction || '同行者')}</span>
              <span class="hud-badge hud-badge--pink">援护检定 +${esc(m.assistBonus ?? rel.assistBonus ?? 1)}</span>
            </div>
          </div>

          <div style="display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:10px;margin-top:6px;">
            <h3 style="margin:0;font-size:19px;">${esc(m.name)} <span style="font-size:13px;color:var(--text-secondary);font-weight:400;">${esc([m.gender, m.age ? `${m.age}岁` : '', m.school, m.path].filter(Boolean).join(' · '))}</span></h3>
            ${canAttemptReturn ? `<button type="button" class="btn btn-sm btn-gold" data-revive-actor="${esc(m.id)}">✨ 尝试召回 / 复活</button>` : ''}
          </div>

          <div class="meters-grid">
            ${renderMeter('生命 HP', m.hp ?? 10, m.maxHp ?? 10, 'is-hp')}
            ${rel.affinity !== undefined && !rel.maskedExact
              ? renderMeter(`💕 好感/心动 (${rel.stage || '初识'})`, rel.affinity + 100, 200, 'is-pink')
              : `<div class="meter-box"><div class="meter-top"><span>💕 感情与态度观察</span><span class="hud-badge hud-badge--pink">${esc(rel.stage || '初识')}</span></div><div style="font-size:12.5px;color:var(--text-primary);">${esc(rel.attitudeLabel || rel.behavioralHint || '态度自然，仍在观察你的为人')}</div></div>`
            }
            ${rel.trust !== undefined && !rel.maskedExact
              ? renderMeter('🤝 信赖与默契', rel.trust, 100, '')
              : ''
            }
          </div>

          ${memories.length ? `
            <div class="kicker" style="margin:10px 0 6px;color:#f9a8d4;">💭 MEMORIES · 她/他记住的瞬间</div>
            <div style="display:flex;flex-direction:column;gap:5px;margin-bottom:10px;">
              ${memories.map((mem) => `<div style="font-size:12.8px;padding:6px 10px;border-radius:6px;background:rgba(244,114,182,0.08);border-left:3px solid var(--pink);">“${esc(mem)}”</div>`).join('')}
            </div>
          ` : ''}

          <div class="kicker" style="margin:10px 0 6px;">🕵️ FOG-OF-WAR DOSSIER · 迷雾身份与心事底牌 (${secrets.length})</div>
          ${secrets.length
            ? secrets.map((sec) => `
                <div class="secret-dossier-item ${sec.revealed ? 'revealed' : ''}">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                    <strong>${sec.revealed ? '🔓 已揭晓真相' : esc(sec.maskedLabel || '🔒 未知疑点 · 需试探/调查揭开')}</strong>
                    <span class="hud-badge">${esc(sec.category || 'secret')}</span>
                  </div>
                  ${sec.hint ? `<div style="font-size:12.5px;color:var(--text-secondary);margin-top:4px;">表象疑点：${esc(sec.hint)}</div>` : ''}
                  ${sec.revealed && sec.truth ? `<div style="font-size:13px;color:var(--good);margin-top:5px;font-weight:600;">真相底牌：${esc(sec.truth)}</div>` : ''}
                </div>
              `).join('')
            : '<div style="font-size:12.5px;color:var(--text-muted);">暂无可疑底牌记录。</div>'
          }

          ${m.quote ? `<div class="quote-block">“${esc(m.quote)}”</div>` : ''}
        </article>
      `;
    }).join('')}</div>`;

    panel.querySelectorAll('[data-revive-actor]').forEach((btn) => {
      btn.onclick = () => runPlayerAction('revive-character', { actorId: btn.getAttribute('data-revive-actor') });
    });
  }

  /* ---- Tab 4: Shop, Inventory, 54-Card Poker & 3 TRPG Card Decks ---------- */

  function renderShopAndCardsTab(panel, st) {
    const eco = st.economy || {};
    const shop = st.shop || { stock: [] };
    const inv = Array.isArray(st.inventory) ? st.inventory : [];
    const rnd = st.randomizers || {};
    const poker = rnd.poker || { hand: [], drawPileCount: 54 };
    const decks = rnd.decks || {};
    const pokerEval = st._catalogMeta?.pokerEvaluation;

    const cats = [
      { id: 'all', label: '全部货架' },
      { id: 'consumable', label: '🧪 补给消耗品' },
      { id: 'equipment', label: '⚔ 武器防具' },
      { id: 'skillbook', label: '📘 技能秘籍' },
      { id: 'mystery_pack', label: '🎁 随机盲盒卡包' },
    ];
    const stock = (shop.stock || []).filter((it) => app.shopCategoryFilter === 'all' || it.category === app.shopCategoryFilter);

    panel.innerHTML = `
      <div class="trpg-stack">
        <!-- Wallet & 4-Shelf Shop -->
        <section class="hud-card trpg-card">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:12px;">
            <div>
              <div class="kicker">WORLD EMPORIUM · 世界商城与行囊</div>
              <h3 style="margin:4px 0 0;">
                💰 余额：<span class="mono" style="color:var(--warn);">${esc(eco.balance ?? 0)}</span> ${esc(eco.currencyName || '金币')}
                <span class="hud-badge hud-badge--violet" style="margin-left:8px;">${esc(eco.tokenName || '命运徽章')}: ${esc(eco.tokens ?? 0)}</span>
              </h3>
            </div>
            <button type="button" class="btn btn-sm" id="btn-shop-refresh">🔄 刷新货架 (${esc(shop.refreshCost ?? 15)} ${esc(eco.currencySymbol || 'G')})</button>
          </div>

          <div class="chip-bar">
            ${cats.map((c) => `<button type="button" class="filter-chip${app.shopCategoryFilter === c.id ? ' active' : ''}" data-shop-cat="${c.id}">${c.label}</button>`).join('')}
          </div>

          <div class="shop-grid">
            ${stock.map((item) => `
              <div class="shop-item-card">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                  <strong>${esc(item.name)}</strong>
                  <span class="hud-badge">${esc(item.rarityLabel || item.rarity || '普通')}</span>
                </div>
                <div style="font-size:12px;color:var(--text-secondary);margin:5px 0 8px;">${esc(item.effectText || '')}</div>
                <div style="display:flex;justify-content:space-between;align-items:center;">
                  <span class="mono" style="color:var(--warn);font-weight:700;">${esc(item.price)} ${esc(eco.currencySymbol || 'G')} <span style="color:var(--text-muted);font-weight:400;">(余 ${esc(item.stock ?? 1)})</span></span>
                  <button type="button" class="btn btn-sm btn-primary" data-buy-stock="${esc(item.stockId || item.tplId)}" ${(item.stock ?? 1) <= 0 ? 'disabled' : ''}>购买</button>
                </div>
              </div>
            `).join('')}
          </div>

          <div class="kicker" style="margin:18px 0 8px;">MY INVENTORY · 当前小队背包 (${inv.length})</div>
          ${inv.length
            ? `<div class="shop-grid">${inv.map((it) => `
                <div class="shop-item-card">
                  <div style="display:flex;justify-content:space-between;align-items:center;">
                    <strong>${esc(it.name)} ×${esc(it.qty ?? 1)}</strong>
                    ${it.equipped ? '<span class="hud-badge hud-badge--good">已装备</span>' : ''}
                  </div>
                  <div style="font-size:12px;color:var(--text-secondary);margin:4px 0 8px;">${esc(it.effectText || '')}</div>
                  <div style="display:flex;gap:6px;flex-wrap:wrap;">
                    ${it.equipSlot ? `<button type="button" class="btn btn-sm" data-inv-equip="${esc(it.id)}">${it.equipped ? '卸下' : '穿戴'}</button>` : ''}
                    ${it.consumable || it.category === 'skillbook' || it.category === 'mystery_pack' ? `<button type="button" class="btn btn-sm btn-primary" data-inv-use="${esc(it.id)}">使用</button>` : ''}
                    <button type="button" class="btn btn-sm btn-ghost" data-inv-sell="${esc(it.id)}">出售</button>
                  </div>
                </div>
              `).join('')}</div>`
            : '<div style="font-size:12.5px;color:var(--text-muted);">背包暂无道具。</div>'
          }
        </section>

        <!-- 54-Card Standard Poker Table & Random Fortune Tools -->
        <section class="hud-card trpg-card">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
            <div>
              <div class="kicker">54-CARD POKER & FORTUNE TOOLS · 命运扑克桌与随机道具箱</div>
              <h3 style="margin:4px 0 0;">标准 54 张扑克牌组 ${pokerEval && pokerEval.label ? `<span class="hud-badge hud-badge--gold">${esc(pokerEval.label)}</span>` : ''}</h3>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button type="button" class="btn btn-sm btn-primary" id="btn-poker-draw1">🃏 抽 1 张扑克</button>
              <button type="button" class="btn btn-sm" id="btn-poker-draw5">🃏 抽 5 张组牌</button>
              <button type="button" class="btn btn-sm btn-ghost" id="btn-poker-shuffle">洗牌重置</button>
              <button type="button" class="btn btn-sm" id="btn-tool-coin">🪙 抛命运硬币</button>
              <button type="button" class="btn btn-sm" id="btn-tool-stick">🎋 摇签筒解签</button>
              <button type="button" class="btn btn-sm" id="btn-tool-wheel">🎡 危机轮盘</button>
            </div>
          </div>

          ${app.lastRandomToolBanner ? `<div class="hud-banner hud-banner--good">${esc(app.lastRandomToolBanner)}</div>` : ''}

          <div class="poker-hand">
            ${(poker.hand || []).length
              ? poker.hand.map((c) => {
                  const isRed = c.suit === '♥' || c.suit === '♦' || String(c.rank || c.label).includes('Red') || String(c.label).includes('大王');
                  return `
                    <div class="poker-card${isRed ? ' red' : ''}">
                      <div style="font-size:15px;">${esc(c.label || `${c.suit || ''}${c.rank || ''}`)}</div>
                      <button type="button" class="btn btn-sm btn-ghost" style="margin-top:4px;padding:1px 6px;font-size:11px;color:#334155;" data-poker-discard="${esc(c.id)}">弃</button>
                    </div>
                  `;
                }).join('')
              : '<div style="font-size:12.5px;color:var(--text-muted);">手牌为空，点击右上角抽牌体验扑克判定与牌型运势加成！</div>'
            }
          </div>

          <!-- Three Dedicated TRPG Card Decks -->
          <div class="kicker" style="margin:16px 0 8px;">TRPG CARD DECKS · 三大专属卡组（身份卡 / 能力战术卡 / 奇物道具卡）</div>
          <div class="shop-grid">
            ${[
              { key: 'identity', title: '🎭 身份觉醒卡组', desc: '赋予角色被动身世特质与技能修正' },
              { key: 'ability', title: '⚡ 能力战术卡组', desc: '可在手动检定台打出获得优势或总值加成' },
              { key: 'item', title: '🔮 奇物遗物卡组', desc: '特殊奇物与秘宝卡牌' },
            ].map((dk) => {
              const hand = decks[dk.key]?.hand || [];
              return `
                <div class="shop-item-card">
                  <div style="display:flex;justify-content:space-between;align-items:center;">
                    <strong>${dk.title}</strong>
                    <button type="button" class="btn btn-sm btn-primary" data-deck-draw="${dk.key}">抽 1 张</button>
                  </div>
                  <div style="font-size:12px;color:var(--text-secondary);margin:4px 0 8px;">${dk.desc}</div>
                  ${hand.length
                    ? hand.map((card) => `
                        <div style="padding:6px 8px;border-radius:6px;background:var(--bg-input);margin-bottom:5px;display:flex;justify-content:space-between;align-items:center;gap:6px;">
                          <div>
                            <div style="font-weight:600;font-size:12.5px;">${esc(card.name)}</div>
                            <div style="font-size:11.5px;color:var(--text-secondary);">${esc(card.effectText || card.description || '')}</div>
                          </div>
                          <button type="button" class="btn btn-sm" data-deck-play="${dk.key}" data-card-id="${esc(card.instanceId || card.id)}">激活</button>
                        </div>
                      `).join('')
                    : '<div style="font-size:12px;color:var(--text-muted);">暂无手牌</div>'
                  }
                </div>
              `;
            }).join('')}
          </div>
        </section>
      </div>
    `;

    panel.querySelectorAll('[data-shop-cat]').forEach((b) => {
      b.onclick = () => { app.shopCategoryFilter = b.getAttribute('data-shop-cat'); renderShopAndCardsTab(panel, app.state); };
    });
    panel.querySelector('#btn-shop-refresh').onclick = () => runPlayerAction('shop-refresh');
    panel.querySelectorAll('[data-buy-stock]').forEach((b) => {
      b.onclick = () => runPlayerAction('shop-buy', { stockId: b.getAttribute('data-buy-stock') });
    });
    panel.querySelectorAll('[data-inv-equip]').forEach((b) => {
      b.onclick = () => runPlayerAction('item-equip', { itemId: b.getAttribute('data-inv-equip') });
    });
    panel.querySelectorAll('[data-inv-use]').forEach((b) => {
      b.onclick = () => runPlayerAction('item-use', { itemId: b.getAttribute('data-inv-use') });
    });
    panel.querySelectorAll('[data-inv-sell]').forEach((b) => {
      b.onclick = () => runPlayerAction('shop-sell', { itemId: b.getAttribute('data-inv-sell'), qty: 1 });
    });

    panel.querySelector('#btn-poker-draw1').onclick = () => runPlayerAction('poker-draw', { count: 1 });
    panel.querySelector('#btn-poker-draw5').onclick = () => runPlayerAction('poker-draw', { count: 5 });
    panel.querySelector('#btn-poker-shuffle').onclick = () => runPlayerAction('poker-shuffle');
    panel.querySelectorAll('[data-poker-discard]').forEach((b) => {
      b.onclick = () => runPlayerAction('poker-discard', { cardId: b.getAttribute('data-poker-discard') });
    });

    panel.querySelector('#btn-tool-coin').onclick = async () => {
      const r = await runPlayerAction('coin-flip');
      if (r && r.result) { app.lastRandomToolBanner = r.result.summary || `硬币结果：${r.result.face}`; renderPlayWorkspace(); }
    };
    panel.querySelector('#btn-tool-stick').onclick = async () => {
      const r = await runPlayerAction('fortune-stick');
      if (r && r.result) { app.lastRandomToolBanner = r.result.summary || `灵签：${r.result.grade}`; renderPlayWorkspace(); }
    };
    panel.querySelector('#btn-tool-wheel').onclick = async () => {
      const r = await runPlayerAction('crisis-wheel');
      if (r && r.result) { app.lastRandomToolBanner = r.result.summary || '轮盘已揭晓'; renderPlayWorkspace(); }
    };

    panel.querySelectorAll('[data-deck-draw]').forEach((b) => {
      b.onclick = () => runPlayerAction('deck-draw', { deckType: b.getAttribute('data-deck-draw'), count: 1 });
    });
    panel.querySelectorAll('[data-deck-play]').forEach((b) => {
      b.onclick = () => runPlayerAction('deck-play', {
        deckType: b.getAttribute('data-deck-play'),
        cardId: b.getAttribute('data-card-id'),
      });
    });
  }

  /* ---- Tab 5: Director Sliders (6 Blocks) & 6-Ending Codex + NG+ ---------- */

  function renderDirectorAndEndingsTab(panel, st) {
    const cfg = st.directorConfig || {};
    const ev = cfg.events || {};
    const rnd = cfg.randomness || {};
    const wp = cfg.worldAndPacing || {};
    const rc = cfg.rollConfig || {};
    const rp = cfg.romanceAndParty || {};
    const fog = cfg.fogOfWar || {};
    const mort = cfg.mortalityAndReturn || {};
    const boss = cfg.boss || { doomClock: { value: 0, max: 8 } };
    const bp = st.blueprint || {};
    const endings = bp.endings && typeof bp.endings === 'object' ? Object.entries(bp.endings) : [];
    const unlockedList = Array.isArray(bp.unlockedEndings) ? bp.unlockedEndings : [];
    const canEdit = isSelfHost();

    panel.innerHTML = `
      <div class="trpg-stack">
        <!-- 5 One-Click Director Presets -->
        <section class="hud-card trpg-card">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
            <div>
              <div class="kicker">DIRECTOR PRESETS · 导演风格一键预设</div>
              <h3 style="margin:3px 0 0;">全景世界参数与随机节奏控制 ${canEdit ? '' : '<span class="hud-badge">仅房主可修改</span>'}</h3>
            </div>
            <button type="button" class="btn btn-sm btn-gold" id="btn-test-random-event" ${canEdit ? '' : 'disabled'}>⚡ 立即抽取一次突发事件</button>
          </div>
          <div class="chip-bar" style="margin-bottom:0;">
            ${[
              ['balanced', '⚖ 均衡标准跑团 (默认)'],
              ['infinite-flow', '🚀 无限流大跨度闯关'],
              ['chaos-fun', '🎲 高随机混沌乐子团'],
              ['slow-immersive', '🍵 沉浸慢炖生活羁绊'],
              ['hardcore-abyss', '💀 硬核绝境求生'],
            ].map(([id, label]) => `<button type="button" class="btn btn-sm ${cfg.presetId === id ? 'btn-primary' : ''}" data-dir-preset="${id}" ${canEdit ? '' : 'disabled'}>${label}</button>`).join('')}
          </div>
        </section>

        <!-- 6 Detailed Configuration Blocks -->
        <form id="director-config-form" class="director-grid">
          <div class="hud-card trpg-card">
            <div class="kicker" style="margin-bottom:8px;">1 · 突发事件引擎 (EVENTS)</div>
            <div class="slider-row"><span>每 N 回合判定</span><input type="range" name="ev_freq" min="1" max="12" value="${esc(ev.frequencyTurns ?? 3)}" ${canEdit ? '' : 'disabled'} /><span class="mono">${esc(ev.frequencyTurns ?? 3)}拍</span></div>
            <div class="slider-row"><span>触发概率</span><input type="range" name="ev_chance" min="0" max="100" value="${esc(ev.triggerChance ?? 65)}" ${canEdit ? '' : 'disabled'} /><span class="mono">${esc(ev.triggerChance ?? 65)}%</span></div>
            <div class="slider-row"><span>奇遇机缘权重</span><input type="range" name="w_opportunity" min="0" max="100" value="${esc(ev.weights?.opportunity ?? 25)}" ${canEdit ? '' : 'disabled'} /></div>
            <div class="slider-row"><span>突发伏击权重</span><input type="range" name="w_ambush" min="0" max="100" value="${esc(ev.weights?.ambush ?? 20)}" ${canEdit ? '' : 'disabled'} /></div>
            <div class="slider-row"><span>神秘游商权重</span><input type="range" name="w_merchant" min="0" max="100" value="${esc(ev.weights?.merchant ?? 15)}" ${canEdit ? '' : 'disabled'} /></div>
          </div>

          <div class="hud-card trpg-card">
            <div class="kicker" style="margin-bottom:8px;">2 · 世界观铺开与推进速率 (WORLD & PACING)</div>
            <div class="form-field">
              <label>世界铺开结构</label>
              <select class="hud-select" name="revealStyle" ${canEdit ? '' : 'disabled'}>
                <option value="gradual-iceberg" ${wp.revealStyle === 'gradual-iceberg' ? 'selected' : ''}>冰山渐进探索（默认）</option>
                <option value="infinite-flow" ${wp.revealStyle === 'infinite-flow' ? 'selected' : ''}>无限流副本大跳跃 + 商城强化</option>
                <option value="open-sandbox" ${wp.revealStyle === 'open-sandbox' ? 'selected' : ''}>自由开放沙盒</option>
                <option value="detail-microscope" ${wp.revealStyle === 'detail-microscope' ? 'selected' : ''}>沉浸细节慢炖</option>
                <option value="mystery-box" ${wp.revealStyle === 'mystery-box' ? 'selected' : ''}>箱庭悬疑推凶</option>
              </select>
            </div>
            <div class="slider-row"><span>推进速率 (1慢~5极速)</span><input type="range" name="pacingSpeed" min="1" max="5" value="${esc(wp.pacingSpeed ?? 3)}" ${canEdit ? '' : 'disabled'} /><span class="mono">${esc(wp.pacingSpeed ?? 3)}档</span></div>
            <div class="slider-row"><span>混沌波动度</span><input type="range" name="chaosLevel" min="0" max="100" value="${esc(rnd.chaosLevel ?? 45)}" ${canEdit ? '' : 'disabled'} /><span class="mono">${esc(rnd.chaosLevel ?? 45)}</span></div>
          </div>

          <div class="hud-card trpg-card">
            <div class="kicker" style="margin-bottom:8px;">3 · 检定机制与骰制 (ROLL SYSTEM)</div>
            <div class="form-grid-2">
              <div class="form-field">
                <label>检定触发方式</label>
                <select class="hud-select" name="triggerMode" ${canEdit ? '' : 'disabled'}>
                  <option value="manual" ${rc.triggerMode !== 'auto' ? 'selected' : ''}>🎲 玩家总览亲手掷骰 (默认)</option>
                  <option value="auto" ${rc.triggerMode === 'auto' ? 'selected' : ''}>⚡ AI 自动后台结算</option>
                </select>
              </div>
              <div class="form-field">
                <label>核心骰制</label>
                <select class="hud-select" name="diceSystem" ${canEdit ? '' : 'disabled'}>
                  <option value="d20" ${rc.diceSystem === 'd20' ? 'selected' : ''}>D20 经典检定</option>
                  <option value="2d6" ${rc.diceSystem === '2d6' ? 'selected' : ''}>2D6 叙事检定</option>
                  <option value="d100" ${rc.diceSystem === 'd100' ? 'selected' : ''}>D100 百分检定</option>
                  <option value="pool-d6" ${rc.diceSystem === 'pool-d6' ? 'selected' : ''}>D6 骰池计数</option>
                </select>
              </div>
            </div>
            <div class="slider-row"><span>基准难度 DC</span><input type="range" name="baseDc" min="6" max="24" value="${esc(rc.baseDc ?? 12)}" ${canEdit ? '' : 'disabled'} /><span class="mono">DC ${esc(rc.baseDc ?? 12)}</span></div>
          </div>

          <div class="hud-card trpg-card">
            <div class="kicker" style="margin-bottom:8px;color:#f9a8d4;">4 · 💕 感情线、队伍生态与生死复活法则</div>
            <div class="form-grid-2">
              <div class="form-field">
                <label>感情线模式</label>
                <select class="hud-select" name="romanceMode" ${canEdit ? '' : 'disabled'}>
                  <option value="free-organic" ${rp.romanceMode === 'free-organic' ? 'selected' : ''}>自由多线自然升温 (默认)</option>
                  <option value="shuraba-comedy" ${rp.romanceMode === 'shuraba-comedy' ? 'selected' : ''}>高互动轻喜剧修罗场</option>
                  <option value="single-lock" ${rp.romanceMode === 'single-lock' ? 'selected' : ''}>纯爱单线收束</option>
                  <option value="platonic-only" ${rp.romanceMode === 'platonic-only' ? 'selected' : ''}>纯热血战友情</option>
                </select>
              </div>
              <div class="form-field">
                <label>队伍阵营生态</label>
                <select class="hud-select" name="partyEcology" ${canEdit ? '' : 'disabled'}>
                  <option value="pure-coop" ${cfg.partyEcology === 'pure-coop' ? 'selected' : ''}>纯粹合作探求 (4人小队默认)</option>
                  <option value="fog-recruitment" ${cfg.partyEcology === 'fog-recruitment' ? 'selected' : ''}>迷雾甄别与拉拢</option>
                  <option value="faction-pvp" ${cfg.partyEcology === 'faction-pvp' ? 'selected' : ''}>多阵营潜伏对抗</option>
                </select>
              </div>
            </div>
            <div class="form-field">
              <label>世界观退场与复活法则</label>
              <select class="hud-select" name="resurrectionLaw" ${canEdit ? '' : 'disabled'}>
                <option value="realistic-no-resurrection" ${mort.resurrectionLaw === 'realistic-no-resurrection' ? 'selected' : ''}>现实写实：真死永久逝去，仅失踪暂离可召回</option>
                <option value="mystic-revival" ${mort.resurrectionLaw === 'mystic-revival' ? 'selected' : ''}>诡秘仙侠奇幻：奇遇秘仪与高阶圣物可逆天招魂</option>
                <option value="hub-exchange-revive" ${mort.resurrectionLaw === 'hub-exchange-revive' ? 'selected' : ''}>无限流/赛博：中枢空间轮回点或意识备份复活</option>
                <option value="story-armor" ${mort.resurrectionLaw === 'story-armor' ? 'selected' : ''}>日常群像免死保护：零血重伤暂退不真死</option>
              </select>
            </div>
            <label style="display:flex;align-items:center;gap:8px;font-size:12.5px;cursor:pointer;">
              <input type="checkbox" name="maskExactAffinity" ${fog.maskExactAffinity !== false ? 'checked' : ''} ${canEdit ? '' : 'disabled'} />
              <span>战争迷雾：隐藏精确好感度数字（仅展示自然神态观察评语）</span>
            </label>
          </div>

          <div class="hud-card trpg-card">
            <div class="kicker" style="margin-bottom:8px;">5 · 👑 大 Boss 与终局压迫 (FINAL BOSS)</div>
            <div class="form-grid-2">
              <div class="form-field"><label>幕后主宰名号</label><input type="text" class="hud-input" name="bossName" value="${esc(boss.name || '未知幕后主宰')}" ${canEdit ? '' : 'disabled'} /></div>
              <div class="form-field"><label>阶段数</label><input type="number" class="hud-input mono" name="bossPhases" min="1" max="4" value="${esc(boss.phases ?? 2)}" ${canEdit ? '' : 'disabled'} /></div>
            </div>
            ${renderMeter(`终局降临 (${boss.doomClock?.label || '危机'})`, boss.doomClock?.value ?? 0, boss.doomClock?.max ?? 8, '')}
            ${canEdit ? `<button type="submit" class="btn btn-primary" style="width:100%;margin-top:12px;">💾 保存全部导演参数</button>` : ''}
          </div>
        </form>

        <!-- 6-Ending Macro Blueprint Codex & NG+ Replay -->
        <section class="hud-card trpg-card">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:12px;">
            <div>
              <div class="kicker">6-ENDING CONVERGENCE CODEX · 宏观剧本终局图鉴（已点亮 ${unlockedList.length}/6）</div>
              <h3 style="margin:4px 0 0;">多路线收敛倾向与多周目继承</h3>
            </div>
            ${canEdit ? `<button type="button" class="btn btn-sm btn-gold" id="btn-ng-plus-reset">🔄 保留已解锁结局图鉴 · 开启二周目新路线</button>` : ''}
          </div>

          <div class="shop-grid">
            ${endings.map(([key, endObj]) => {
              const isUnlocked = Boolean(endObj.unlocked || unlockedList.some((u) => (u.key || u) === key));
              return `
                <div class="shop-item-card" style="${isUnlocked ? 'border-color:var(--good);' : ''}">
                  <div style="display:flex;justify-content:space-between;align-items:center;">
                    <strong>${esc(isUnlocked ? (endObj.title || endObj.label || key) : (endObj.label || key))}</strong>
                    <span class="hud-badge ${isUnlocked ? 'hud-badge--good' : ''}">${isUnlocked ? '🏆 已达成解锁' : `倾向 ${esc(endObj.convergence ?? 0)}%`}</span>
                  </div>
                  <div style="margin:8px 0;">${renderMeter('路线收敛度', endObj.convergence ?? 0, 100, isUnlocked ? 'is-hp' : '')}</div>
                  <div style="font-size:12px;color:var(--text-secondary);">${esc(isUnlocked && endObj.epilogue ? endObj.epilogue : (endObj.hint || '继续探索不同分支以收束此终局…'))}</div>
                </div>
              `;
            }).join('')}
          </div>
        </section>
      </div>
    `;

    panel.querySelectorAll('[data-dir-preset]').forEach((b) => {
      b.onclick = () => runPlayerAction('director-update', { presetId: b.getAttribute('data-dir-preset') }, '已套用导演预设！');
    });

    const testEvtBtn = panel.querySelector('#btn-test-random-event');
    if (testEvtBtn) {
      testEvtBtn.onclick = () => runPlayerAction('event-roll', {}, '已抽取突发事件！');
    }

    const dirForm = panel.querySelector('#director-config-form');
    if (dirForm && canEdit) {
      dirForm.onsubmit = (e) => {
        e.preventDefault();
        const fd = new FormData(dirForm);
        runPlayerAction('director-update', {
          patch: {
            partyEcology: String(fd.get('partyEcology') || 'pure-coop'),
            events: {
              frequencyTurns: Number(fd.get('ev_freq')) || 3,
              triggerChance: Number(fd.get('ev_chance')) || 65,
              weights: {
                opportunity: Number(fd.get('w_opportunity')) || 25,
                ambush: Number(fd.get('w_ambush')) || 20,
                merchant: Number(fd.get('w_merchant')) || 15,
              },
            },
            worldAndPacing: {
              revealStyle: String(fd.get('revealStyle') || 'gradual-iceberg'),
              pacingSpeed: Number(fd.get('pacingSpeed')) || 3,
            },
            randomness: {
              chaosLevel: Number(fd.get('chaosLevel')) || 45,
            },
            rollConfig: {
              triggerMode: String(fd.get('triggerMode') || 'manual'),
              diceSystem: String(fd.get('diceSystem') || 'd20'),
              baseDc: Number(fd.get('baseDc')) || 12,
            },
            romanceAndParty: {
              romanceMode: String(fd.get('romanceMode') || 'free-organic'),
            },
            mortalityAndReturn: {
              resurrectionLaw: String(fd.get('resurrectionLaw') || 'mystic-revival'),
            },
            fogOfWar: {
              maskHiddenSecrets: true,
              maskExactAffinity: fd.get('maskExactAffinity') === 'on',
            },
            boss: {
              name: String(fd.get('bossName') || '').trim(),
              phases: Number(fd.get('bossPhases')) || 2,
            },
          },
        }, '导演与世界配置已保存！');
      };
    }

    const ngBtn = panel.querySelector('#btn-ng-plus-reset');
    if (ngBtn) {
      ngBtn.onclick = () => runPlayerAction('new-game-plus', {}, '已保留结局图鉴并开启二周目第 1 幕！');
    }
  }

  /* ---- Tabs 6-9: Clues, Choices, Journal Log, Dice Rolls ------------------ */

  function renderCluesTab(panel, st) {
    const clues = Array.isArray(st.clues) ? st.clues : [];
    if (!clues.length) {
      panel.innerHTML = `<div class="hud-card trpg-card empty-box"><p class="empty-title">线索簿目前还是空白</p></div>`;
      return;
    }
    panel.innerHTML = `<div class="trpg-stack">${clues.map((c, idx) => `
      <article class="hud-card trpg-card">
        <div class="clue-row">
          <div class="seq-pill">${String(idx + 1).padStart(2, '0')}</div>
          <div>
            <strong>${esc(c.title)}</strong>
            ${c.status ? `<span class="hud-badge hud-badge--accent">${esc(c.status)}</span>` : ''}
            <p style="margin:6px 0 0;color:var(--text-secondary);">${esc(c.detail)}</p>
          </div>
        </div>
      </article>
    `).join('')}</div>`;
  }

  function renderChoicesTab(panel, st) {
    const history = Array.isArray(st.choiceHistory) ? st.choiceHistory.slice().reverse() : [];
    if (!history.length) {
      panel.innerHTML = `<div class="hud-card trpg-card empty-box"><p class="empty-title">还没有抉择与行动记录</p></div>`;
      return;
    }
    panel.innerHTML = `<div class="trpg-stack">${history.map((item) => `
      <article class="hud-card trpg-card">
        <div style="display:flex;justify-content:space-between;gap:8px;">
          <span class="kicker">#${esc(item.seq ?? '—')} · ${esc([item.act, item.sceneTitle].filter(Boolean).join(' · '))}</span>
          <span class="hud-badge">${esc(fmtTime(item.time))}</span>
        </div>
        <p style="margin:8px 0 0;font-size:14.5px;">${esc(item.text || '')}</p>
      </article>
    `).join('')}</div>`;
  }

  function renderLogTab(panel, st) {
    const entries = Array.isArray(st.log) ? st.log.slice().reverse() : [];
    if (!entries.length) {
      panel.innerHTML = `<div class="hud-card trpg-card empty-box"><p class="empty-title">战报尚未开启</p></div>`;
      return;
    }
    panel.innerHTML = `<div class="hud-card trpg-card">${entries.map((e) => `
      <div class="log-row">
        <div class="seq-pill">#${esc(e.seq ?? '—')}</div>
        <div>
          <strong>${esc(e.title || e.kind || '记录')}</strong>
          <span style="font-size:12px;color:var(--text-muted);margin-left:8px;">${esc(fmtTime(e.time))}</span>
          <p style="margin:5px 0 0;white-space:pre-wrap;">${esc(e.text || '')}</p>
        </div>
      </div>
    `).join('')}</div>`;
  }

  function renderRollsTab(panel, st) {
    const rolls = Array.isArray(st.rolls) ? st.rolls.slice().reverse() : [];
    if (!rolls.length) {
      panel.innerHTML = `<div class="hud-card trpg-card empty-box"><p class="empty-title">还没有掷骰检定记录</p></div>`;
      return;
    }
    panel.innerHTML = `<div class="trpg-stack">${rolls.map((rl) => `
      <article class="hud-card trpg-card">
        <div class="roll-row">
          <div class="roll-total ${rl.success === true ? 'ok' : rl.success === false ? 'no' : ''}">${esc(rl.total)}</div>
          <div>
            <div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap;">
              <strong>${esc(rl.actor || '主角')}</strong>
              <span style="color:var(--text-secondary);">${esc(rl.label || '')}</span>
              ${rl.dc !== null && rl.dc !== undefined ? `<span class="hud-badge mono">DC ${esc(rl.dc)}</span>` : ''}
              ${rl.outcomeLabel ? `<span class="hud-badge ${rl.success ? 'hud-badge--good' : 'hud-badge--bad'}">${esc(rl.outcomeLabel)}</span>` : ''}
            </div>
            <div class="mono" style="margin-top:4px;font-size:13px;color:var(--cyan-bright);">${esc(rl.formulaText || rl.detail || rl.expression || '')}</div>
            <div style="margin-top:4px;font-size:12px;color:var(--text-muted);">#${esc(rl.seq ?? '—')} · ${esc(fmtTime(rl.time))}</div>
          </div>
        </div>
      </article>
    `).join('')}</div>`;
  }

  /* ------------------------------------------------------------------------ */
  /* Bootstrap                                                                 */
  /* ------------------------------------------------------------------------ */

  async function init() {
    if (app.nickname) {
      document.getElementById('input-join-nick').value = app.nickname;
    }
    await Promise.all([
      loadLlmConfig(),
      loadPresetsCatalog(),
      refreshServerOverview(),
    ]);

    const initialRoom = searchParams.get('room');
    if (initialRoom) {
      await openRoomInPlayTable(initialRoom);
    }

    setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      if (app.mode === 'console' || app.mode === 'library') {
        refreshServerOverview();
      } else {
        pollActiveRoomFallback();
      }
    }, 4500);
  }

  init();
})();
