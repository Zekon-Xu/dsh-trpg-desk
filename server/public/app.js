/* ==========================================================================
   DSH TRPG Desk v2.1 · Mega-Engine Web Console, 22-World Launcher & Play Table
   Zero external dependencies · Works at /, /trpg-hub/, ?embed=1, ?desktop=1
   ========================================================================== */
(function () {
  'use strict';

  const STORAGE_KEYS = {
    CLIENT_ID: 'dsh_trpg_client_id',
    NICKNAME: 'dsh_trpg_nickname',
    TOKENS: 'dsh_trpg_room_tokens',
    ADMIN_PIN: 'dsh_trpg_admin_pin',
    DIRECTOR_PIN: 'dsh_trpg_director_pin',
    UI_APPEARANCE: 'dsh_trpg_ui_appearance',
  };

  const DEFAULT_APPEARANCE = {
    fontSize: 13,
    fontFamily: 'system-sans',
    density: 'compact',
    theme: 'starfield-glass',
    cardAlpha: 0.68,
    backdropBlur: true,
  };

  function loadUiAppearance() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.UI_APPEARANCE);
      const parsed = raw ? JSON.parse(raw) : {};
      return {
        fontSize: Math.max(11, Math.min(20, Number(parsed.fontSize) || DEFAULT_APPEARANCE.fontSize)),
        fontFamily: ['system-sans', 'maple-mono', 'classic-serif', 'sci-terminal'].includes(parsed.fontFamily)
          ? parsed.fontFamily
          : DEFAULT_APPEARANCE.fontFamily,
        density: ['compact', 'standard', 'spacious'].includes(parsed.density)
          ? parsed.density
          : DEFAULT_APPEARANCE.density,
        theme: ['starfield-glass', 'transparent-minimal', 'abyss-contrast', 'parchment-dark', 'cyber-grid'].includes(parsed.theme)
          ? parsed.theme
          : DEFAULT_APPEARANCE.theme,
        cardAlpha: Math.max(0.3, Math.min(0.98, Number(parsed.cardAlpha) || DEFAULT_APPEARANCE.cardAlpha)),
        backdropBlur: parsed.backdropBlur !== false,
      };
    } catch {
      return { ...DEFAULT_APPEARANCE };
    }
  }

  function applyUiAppearance(cfg, persist = true) {
    const safe = {
      ...DEFAULT_APPEARANCE,
      ...(cfg || {}),
    };
    safe.fontSize = Math.max(11, Math.min(20, Number(safe.fontSize) || 13));
    safe.cardAlpha = Math.max(0.3, Math.min(0.98, Number(safe.cardAlpha) || 0.68));
    document.body.setAttribute('data-font', safe.fontFamily);
    document.body.setAttribute('data-density', safe.density);
    document.body.setAttribute('data-theme', safe.theme);
    document.documentElement.style.setProperty('--trpg-font-size', `${safe.fontSize}px`);
    document.documentElement.style.setProperty('--trpg-card-alpha', String(safe.cardAlpha));
    document.documentElement.style.setProperty('--trpg-blur', safe.backdropBlur ? '12px' : '0px');
    if (persist) {
      try { localStorage.setItem(STORAGE_KEYS.UI_APPEARANCE, JSON.stringify(safe)); } catch {}
    }
    return safe;
  }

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

  function getDirectorPin() {
    try { return sessionStorage.getItem(STORAGE_KEYS.DIRECTOR_PIN) || ''; } catch { return ''; }
  }

  function setDirectorPinStored(pin) {
    try {
      if (pin) sessionStorage.setItem(STORAGE_KEYS.DIRECTOR_PIN, pin);
      else sessionStorage.removeItem(STORAGE_KEYS.DIRECTOR_PIN);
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
    const raw = String(msg || '').trim();
    if (!raw) return;
    const kind = isError === true ? 'err' : (typeof isError === 'string' ? isError : 'ok');
    const hasIcon = /^[✅⚡⚠️❌🎲✨🔍🗑⏪🔄🏆📍💕🤝🤖💻🔑📋]/.test(raw);
    const prefix = hasIcon ? '' : (kind === 'err' ? '❌ ' : (kind === 'warn' ? '⚠️ ' : '✅ '));
    const item = document.createElement('div');
    item.className = `toast ${kind}`;
    item.textContent = `${prefix}${raw}`;
    stack.appendChild(item);
    while (stack.children.length > 4) {
      stack.removeChild(stack.firstChild);
    }
    setTimeout(() => {
      if (item.parentNode) item.parentNode.removeChild(item);
    }, 3400);
  }

  function flashButtonOk(el) {
    if (!el || !el.classList) return;
    el.classList.remove('is-flash-ok');
    void el.offsetWidth;
    el.classList.add('is-flash-ok');
    setTimeout(() => el.classList.remove('is-flash-ok'), 600);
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
    viewMode: 'player', // 'player' | 'director'
    latestUpdateInfo: null,
    uiAppearance: applyUiAppearance(loadUiAppearance(), false),
    llmConfig: null,
    llmDiscoveredProviders: [],
    llmAgentDefault: null,
    llmSuppressedProviders: [],
    llmPresets: [],
    presets: [],
    defaultPresetId: 'yunjin-wenjian',
    engineMeta: {},
    presetFilterTag: 'ALL',
    presetDurationFilter: 'ALL',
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
    lastGmError: '',
    gmStreamText: '',
    gmFastPollTimer: null,

    manualRollerOpen: false,
    diceTumbling: false,
    diceDisplayValue: '20',
    lastRolledResult: null,
    rollCheckPhase: 'pre_action',
    rollCheckMethod: 'dice',
    lastRandomToolBanner: '',
    shopCategoryFilter: 'all',
    activeShopActorId: 'pc',
    mapZoneFilter: 'all',
    selectedMapLocationId: '',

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
    if (app.viewMode === 'director') {
      headers['x-view-mode'] = 'director';
      const dirPin = getDirectorPin();
      if (dirPin && !headers['x-director-pin']) {
        headers['x-director-pin'] = dirPin;
      }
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
  /* Top-Bar View Mode (`🎭 游玩模式 / 🔓 导演模式`) & One-Click Self-Update    */
  /* ------------------------------------------------------------------------ */

  function updateViewModeButton() {
    const btn = document.getElementById('btn-view-mode');
    if (!btn) return;
    if (app.viewMode === 'director') {
      btn.textContent = '🔓 导演模式';
      btn.className = 'btn btn-sm btn-gold';
    } else {
      btn.textContent = '🎭 游玩模式';
      btn.className = 'btn btn-sm';
    }
  }

  async function reloadActiveRoomWithViewMode() {
    if (!app.activeRoomCode) return;
    try {
      const qs = app.viewMode === 'director' ? '?view=director' : '';
      const snap = await apiRequest(`rooms/${encodeURIComponent(app.activeRoomCode)}${qs}`, {
        playerToken: app.playerToken || undefined,
      });
      app.room = snap.room;
      app.state = snap.state;
      renderPlayWorkspace();
    } catch { /* ignore */ }
  }

  const viewModeBtn = document.getElementById('btn-view-mode');
  if (viewModeBtn) {
    viewModeBtn.addEventListener('click', () => {
      if (app.viewMode === 'director') {
        openModal('🔓 当前处于导演模式（完整真值视角）', `
          <p style="margin-top:0;font-size:12.5px;color:var(--text-secondary);">
            导演模式可查看全部角色真实底牌档案、所有角色专属商店、全部特质词条与 NPC 真值。切回游玩模式可重新获得纯净防剧透体验！
          </p>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px;">
            <button type="button" class="btn btn-primary" id="btn-switch-to-player">🎭 切回游玩模式（严格视角隔离）</button>
          </div>
          ${app.activeRoomCode ? `
            <form id="form-change-dir-pin" style="border-top:1px solid var(--border-l1);padding-top:10px;">
              <div class="kicker" style="margin-bottom:6px;">修改本房间导演密码</div>
              <div class="form-grid-2">
                <input type="password" class="hud-input" name="currentPin" placeholder="当前密码（默认 trpg2026）" value="${esc(getDirectorPin())}" required />
                <input type="password" class="hud-input" name="newPin" placeholder="新密码（4~32位）" minlength="4" maxlength="32" required />
              </div>
              <div style="display:flex;justify-content:flex-end;margin-top:8px;">
                <button type="submit" class="btn btn-sm">更新导演密码</button>
              </div>
            </form>
          ` : ''}
        `, (box) => {
          box.querySelector('#btn-switch-to-player').onclick = async () => {
            app.viewMode = 'player';
            updateViewModeButton();
            closeModal();
            showToast('🎭 已切回游玩模式（严格视角隔离）');
            await reloadActiveRoomWithViewMode();
          };
          const chForm = box.querySelector('#form-change-dir-pin');
          if (chForm) {
            chForm.onsubmit = async (e) => {
              e.preventDefault();
              const fd = new FormData(e.target);
              const newPin = String(fd.get('newPin') || '').trim();
              try {
                await apiRequest(`rooms/${app.activeRoomCode}/director-auth`, {
                  method: 'POST',
                  body: { action: 'set-pin', currentPin: String(fd.get('currentPin') || '').trim(), newPin },
                });
                setDirectorPinStored(newPin);
                closeModal();
                showToast('导演密码已更新！');
              } catch (err) { showToast(err.message, true); }
            };
          }
        });
        return;
      }

      openModal('🔒 验证密码进入导演模式', `
        <form id="form-verify-dir-pin" novalidate>
          <p style="margin-top:0;font-size:0.95em;color:var(--text-secondary);">
            游玩模式默认严格隐藏他人专属商店、他人词条与未揭晓底牌。输入导演密码可切换至导演全景视角（默认密码 <code class="mono">trpg2026</code>）。
          </p>
          <div class="form-field">
            <label for="input-verify-dir-pin">导演密码</label>
            <input type="password" class="hud-input" id="input-verify-dir-pin" name="pin" value="${esc(getDirectorPin())}" placeholder="输入导演密码（默认 trpg2026）" autocomplete="current-password" />
          </div>
          <div id="dir-pin-error-box" class="hud-banner hidden" style="margin:6px 0 8px;border-color:var(--bad);background:var(--bad-soft);color:#ffb4b4;"></div>
          <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px;">
            <button type="button" class="btn btn-ghost" id="btn-dp-cancel">取消</button>
            <button type="button" class="btn btn-gold" id="btn-dp-confirm">🔓 确认解锁导演模式</button>
          </div>
        </form>
      `, (box) => {
        const formEl = box.querySelector('#form-verify-dir-pin');
        const pinInput = box.querySelector('#input-verify-dir-pin');
        const errBox = box.querySelector('#dir-pin-error-box');
        const confirmBtn = box.querySelector('#btn-dp-confirm');
        box.querySelector('#btn-dp-cancel').onclick = closeModal;
        let submitting = false;

        function showPinErr(msg) {
          if (errBox) {
            errBox.textContent = `❌ ${msg}`;
            errBox.classList.remove('hidden');
          }
          showToast(msg, true);
        }

        async function doVerifyDirectorPin() {
          if (submitting) return;
          const pin = String((pinInput && pinInput.value) || '').trim();
          if (!pin) {
            showPinErr('请输入导演密码（默认 trpg2026）');
            return;
          }
          if (errBox) errBox.classList.add('hidden');
          submitting = true;
          confirmBtn.disabled = true;
          confirmBtn.setAttribute('data-busy', 'true');
          try {
            if (app.activeRoomCode) {
              const res = await apiRequest(`rooms/${app.activeRoomCode}/director-auth`, {
                method: 'POST',
                body: { action: 'verify', pin },
              });
              setDirectorPinStored(pin);
              app.viewMode = 'director';
              updateViewModeButton();
              if (res.state) app.state = res.state;
              closeModal();
              showToast('🔓 已进入导演模式（全景真值视角）');
              renderPlayWorkspace();
            } else {
              if (pin !== 'trpg2026' && (!getAdminPin() || pin !== getAdminPin())) {
                showPinErr('密码错误，请重新输入（默认 trpg2026）');
                return;
              }
              setDirectorPinStored(pin);
              app.viewMode = 'director';
              updateViewModeButton();
              closeModal();
              showToast('🔓 已进入导演模式');
            }
          } catch (err) {
            showPinErr(err.message || '导演密码错误');
          } finally {
            submitting = false;
            confirmBtn.disabled = false;
            confirmBtn.removeAttribute('data-busy');
          }
        }

        confirmBtn.addEventListener('click', doVerifyDirectorPin);
        formEl.addEventListener('submit', (ev) => {
          ev.preventDefault();
          doVerifyDirectorPin();
        });
        if (pinInput) {
          pinInput.addEventListener('keydown', (ev) => {
            if (ev.key === 'Enter') {
              ev.preventDefault();
              doVerifyDirectorPin();
            }
          });
          setTimeout(() => { try { pinInput.focus(); } catch {} }, 40);
        }
      });
    });
  }

  async function checkServerGithubUpdate(silent = true) {
    try {
      const info = await apiRequest('update/check');
      app.latestUpdateInfo = info;
      const badge = document.getElementById('update-avail-badge');
      if (badge) badge.classList.toggle('hidden', !info.updateAvailable);
      return info;
    } catch (err) {
      if (!silent) showToast(err.message, true);
      return null;
    }
  }

  async function openServerUpdateModal() {
    openModal('🔄 GitHub 在线更新服务端内核', `<div style="padding:12px 0;color:var(--text-secondary);">正在查询 GitHub Releases 最新版本…</div>`);
    const info = await checkServerGithubUpdate(false);
    if (!info) {
      closeModal();
      return;
    }
    openModal('🔄 GitHub 在线更新服务端内核', `
      <div class="hud-banner ${info.updateAvailable ? 'hud-banner--warn' : 'hud-banner--good'}" style="margin-top:0;margin-bottom:10px;">
        <strong>${info.updateAvailable ? `⚡ 发现新版本 v${esc(info.latestVersion)}！` : `✅ 当前已是最新版本 v${esc(info.currentVersion)}`}</strong>
        <div style="font-size:12px;margin-top:3px;">当前内核：v${esc(info.currentVersion)} ｜ 最新 Release：${esc(info.tagName || info.latestVersion)} ｜ 仓库：${esc(info.repo)}</div>
      </div>
      ${info.releaseNotes ? `<div class="gm-stream-box" style="max-height:150px;margin-bottom:10px;">${esc(info.releaseNotes.slice(0, 1200))}</div>` : ''}
      <form id="form-apply-server-update">
        <div class="form-field">
          <label>导演密码或管理员口令（验证权限后自动备份旧代码、热覆盖并重启内核，绝不动 data/ 存档！）</label>
          <input type="password" class="hud-input" name="directorPin" value="${esc(getDirectorPin())}" placeholder="输入导演密码（默认 trpg2026）或管理员口令" />
        </div>
        <div id="update-progress-box" class="hidden" style="margin:8px 0;font-size:12.5px;color:var(--cyan-bright);"></div>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:12px;flex-wrap:wrap;">
          <a href="${esc(info.htmlUrl)}" target="_blank" rel="noopener" style="font-size:12px;color:var(--cyan-bright);">打开 GitHub Release 页面 ↗</a>
          <div style="display:flex;gap:8px;">
            <button type="button" class="btn btn-ghost" id="btn-upd-close">关闭</button>
            <button type="submit" class="btn btn-gold" id="btn-upd-apply">⚡ 下载更新并自动重启内核</button>
          </div>
        </div>
      </form>
    `, (box) => {
      box.querySelector('#btn-upd-close').onclick = closeModal;
      const progBox = box.querySelector('#update-progress-box');
      const applyBtn = box.querySelector('#btn-upd-apply');
      box.querySelector('#form-apply-server-update').onsubmit = async (e) => {
        e.preventDefault();
        const pin = String(new FormData(e.target).get('directorPin') || '').trim();
        applyBtn.disabled = true;
        applyBtn.setAttribute('data-busy', 'true');
        progBox.classList.remove('hidden');
        progBox.textContent = '⏳ 正在下载更新包、校验语法并备份旧版代码…';
        try {
          const res = await apiRequest('update/apply', {
            method: 'POST',
            headers: pin ? { 'x-director-pin': pin } : {},
            body: { directorPin: pin || undefined },
          });
          progBox.textContent = `✅ 更新包已写入（备份于 ${res.backupDir}），正在等待服务端内核自动重启至 v${res.upgradedTo}…`;
          let attempts = 0;
          const poll = setInterval(async () => {
            attempts += 1;
            try {
              const h = await apiRequest('health');
              if (h && h.ok && attempts >= 2) {
                clearInterval(poll);
                closeModal();
                showToast(`✅ 服务端内核已自动重启至 v${h.version}！`);
                refreshServerOverview();
              }
            } catch {
              // Expected briefly during kernel restart
            }
            if (attempts > 25) {
              clearInterval(poll);
              progBox.textContent = '⚠️ 等待重启超时，请刷新页面确认服务状态。';
              applyBtn.disabled = false;
              applyBtn.removeAttribute('data-busy');
            }
          }, 1200);
        } catch (err) {
          applyBtn.disabled = false;
          applyBtn.removeAttribute('data-busy');
          progBox.textContent = `❌ ${err.message}`;
          showToast(err.message, true);
        }
      };
    });
  }

  const topUpdateBtn = document.getElementById('btn-server-update');
  if (topUpdateBtn) topUpdateBtn.addEventListener('click', openServerUpdateModal);
  const consoleUpdateBtn = document.getElementById('btn-console-server-update');
  if (consoleUpdateBtn) consoleUpdateBtn.addEventListener('click', openServerUpdateModal);

  /* ------------------------------------------------------------------------ */
  /* Multi-Slot Cloud Save Vault & Parallel-Timeline Branching Modal (#112)   */
  /* ------------------------------------------------------------------------ */

  async function openCloudVaultModal() {
    openModal('💾 云端存档库（多槽位 & 平行时空分支）', `<div style="padding:10px 0;color:var(--text-secondary);">正在加载云端存档库…</div>`);
    let slots = [];
    try {
      const res = await apiRequest('vault');
      slots = Array.isArray(res.slots) ? res.slots : [];
    } catch (err) {
      closeModal();
      showToast(err.message, true);
      return;
    }

    const kindBadge = (k) => {
      if (k === 'parallel-branch') return '<span class="hud-badge hud-badge--violet">🌿 平行时空</span>';
      if (k === 'auto-sync') return '<span class="hud-badge hud-badge--accent">☁ 自动同步</span>';
      if (k === 'pre-overwrite-backup') return '<span class="hud-badge hud-badge--warn">🛡 覆盖前备份</span>';
      return '<span class="hud-badge hud-badge--good">💾 手动存档</span>';
    };

    const currentCanSave = Boolean(app.activeRoomCode && app.state);

    openModal('💾 云端存档库（多槽位 & 平行时空分支）', `
      ${currentCanSave ? `
        <div class="hud-banner" style="margin-top:0;margin-bottom:10px;">
          <div class="kicker" style="margin-bottom:5px;">当前正在游玩：《${esc(app.state.campaign?.title || app.room?.title || '')}》 (rev ${esc(app.state.revision ?? 0)})</div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
            <input type="text" class="hud-input" id="vault-label-input" style="flex:1;min-width:160px;" placeholder="自定义槽位标签（如：失物仓库分支前）" />
            <button type="button" class="btn btn-sm btn-primary" id="btn-vault-save-snapshot">📸 备份当前进度到云端槽位</button>
            <button type="button" class="btn btn-sm btn-gold" id="btn-vault-save-branch">🌿 上传为新平行时空分支</button>
          </div>
        </div>
      ` : '<div class="hud-banner" style="margin-top:0;margin-bottom:10px;">先进入任意跑团房间即可将当前进度备份到云端槽位或创建平行时空分支；下方可直接载入或下载已有云端存档。</div>'}

      <div style="max-height:380px;overflow-y:auto;display:flex;flex-direction:column;gap:7px;">
        ${slots.length ? slots.map((s) => `
          <div style="padding:8px 10px;border:1px solid var(--border-l1);border-radius:8px;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
              <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
                ${kindBadge(s.slotKind)}
                <strong>${esc(s.label || s.title)}</strong>
                <span class="hud-badge mono">rev ${esc(s.revision)}</span>
              </div>
              <span style="font-size:11.5px;color:var(--text-muted);">${esc(fmtTime(s.savedAt))} · ${esc(s.sourceDevice || 'web')}</span>
            </div>
            <div style="font-size:12px;color:var(--text-secondary);margin:4px 0 6px;">
              剧本：《${esc(s.title)}》 · 场景：${esc(s.sceneTitle || '—')}
              ${s.parentSlotId ? ` · <span style="color:#c4b5fd;">分支自 ${esc(s.parentSlotId)}</span>` : ''}
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button type="button" class="btn btn-sm btn-primary" data-vault-load="${esc(s.slotId)}">🌐 在服务端直接载入开玩</button>
              <button type="button" class="btn btn-sm" data-vault-dl="${esc(s.slotId)}" data-vault-title="${esc(s.title)}">⬇️ 下载完整存档 JSON</button>
              <button type="button" class="btn btn-sm btn-danger" style="margin-left:auto;" data-vault-del="${esc(s.slotId)}">🗑 删除</button>
            </div>
          </div>
        `).join('') : '<div class="empty-box"><p class="empty-title">云端存档库暂无槽位</p><p class="empty-desc">单人连接同步时会自动备份快照，也可点击上方手动保存多槽位与平行时空。</p></div>'}
      </div>
    `, (box) => {
      const lblInput = box.querySelector('#vault-label-input');
      const snapBtn = box.querySelector('#btn-vault-save-snapshot');
      if (snapBtn) {
        snapBtn.onclick = async () => {
          try {
            await apiRequest('vault/save', {
              method: 'POST',
              body: {
                roomCode: app.activeRoomCode,
                mode: 'snapshot',
                slotKind: 'manual-save',
                label: (lblInput && lblInput.value.trim()) || undefined,
                sourceDevice: 'web',
              },
            });
            showToast('📸 已备份当前进度到云端存档库！');
            openCloudVaultModal();
          } catch (err) { showToast(err.message, true); }
        };
      }
      const brBtn = box.querySelector('#btn-vault-save-branch');
      if (brBtn) {
        brBtn.onclick = async () => {
          const bName = (lblInput && lblInput.value.trim()) || `平行时空 · ${app.state?.scene?.title || '分支'}`;
          try {
            await apiRequest('vault/save', {
              method: 'POST',
              body: {
                roomCode: app.activeRoomCode,
                mode: 'branch',
                slotKind: 'parallel-branch',
                branchName: bName,
                label: `🌿 ${bName}`,
                parentSlotId: app.state?.syncMeta?.vaultSlotId || app.state?.syncMeta?.branchedFromSlotId || undefined,
                sourceDevice: 'web',
              },
            });
            showToast(`🌿 已上传新平行时空分支「${bName}」！`);
            openCloudVaultModal();
          } catch (err) { showToast(err.message, true); }
        };
      }
      box.querySelectorAll('[data-vault-load]').forEach((b) => {
        b.onclick = async () => {
          const sid = b.getAttribute('data-vault-load');
          try {
            const created = await apiRequest(`vault/${encodeURIComponent(sid)}/load-room`, {
              method: 'POST',
              body: { nickname: app.nickname || '存档旅人', clientId: app.clientId },
            });
            saveRoomToken(created.roomCode, created.playerToken);
            closeModal();
            showToast(`🌐 已从云端存档载入房间 ${created.roomCode}！`);
            await refreshServerOverview();
            activatePlaySession(created.roomCode, created.playerToken, created.room, created.state);
            setMode('play');
          } catch (err) { showToast(err.message, true); }
        };
      });
      box.querySelectorAll('[data-vault-dl]').forEach((b) => {
        b.onclick = async () => {
          const sid = b.getAttribute('data-vault-dl');
          try {
            const res = await apiRequest(`vault/${encodeURIComponent(sid)}`);
            const blob = new Blob([JSON.stringify(res.state, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `trpg-vault-${sid}.json`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
            showToast('⬇️ 已下载完整云端存档 JSON');
          } catch (err) { showToast(err.message, true); }
        };
      });
      box.querySelectorAll('[data-vault-del]').forEach((b) => {
        b.onclick = async () => {
          const sid = b.getAttribute('data-vault-del');
          if (!window.confirm(`确定删除云端存档槽位 ${sid} 吗？`)) return;
          try {
            await apiRequest(`vault/${encodeURIComponent(sid)}`, { method: 'DELETE' });
            showToast('🗑 已删除云端存档槽位');
            openCloudVaultModal();
          } catch (err) { showToast(err.message, true); }
        };
      });
    });
  }

  const openVaultBtn = document.getElementById('btn-open-vault');
  if (openVaultBtn) openVaultBtn.addEventListener('click', openCloudVaultModal);

  function showAwayDigestModal(digest) {
    if (!digest || !Array.isArray(digest.entries) || digest.entries.length === 0) return;
    openModal('📋 离线期间战报与 AI 稳妥托管摘要', `
      <div class="hud-banner hud-banner--good" style="margin-top:0;margin-bottom:10px;">
        你离线期间已自动启用稳妥保守 AI 托管（优先防御与保护队友），现在已恢复由你亲自接管！
      </div>
      ${digest.entries.map((entry) => `
        <div style="padding:7px 10px;border:1px solid var(--border-l1);border-radius:7px;margin-bottom:6px;font-size:12.5px;">
          <div><strong>📍 ${esc(entry.sceneTitle || '场景推进')}</strong></div>
          <div style="color:var(--text-secondary);margin-top:2px;">小队进展：${esc(entry.summary || '')}</div>
          <div style="color:var(--cyan-bright);margin-top:2px;">🤖 托管行动：${esc(entry.actorAction || '')}</div>
        </div>
      `).join('')}
      <div style="display:flex;justify-content:flex-end;margin-top:10px;">
        <button type="button" class="btn btn-primary" id="btn-away-ok">收到，继续亲自操作！</button>
      </div>
    `, (box) => {
      box.querySelector('#btn-away-ok').onclick = closeModal;
    });
  }

  /* ------------------------------------------------------------------------ */
  /* Top-Bar UI Appearance Customizer (`🎨 外观`)                               */
  /* ------------------------------------------------------------------------ */

  const uiAppearanceBtn = document.getElementById('btn-ui-appearance');
  if (uiAppearanceBtn) {
    uiAppearanceBtn.addEventListener('click', () => {
      const cur = app.uiAppearance || DEFAULT_APPEARANCE;
      openModal('🎨 外观与排版通透度调节（实时预览）', `
        <div id="ui-appearance-panel">
          <div class="form-field">
            <label>基准字号：<strong class="mono" id="app-fs-val">${cur.fontSize}px</strong>（默认 13px 紧凑清晰）</label>
            <input type="range" id="app-fs-slider" min="11" max="20" step="0.5" value="${cur.fontSize}" style="width:100%;" />
            <div class="chip-bar" style="margin-top:6px;margin-bottom:0;">
              <button type="button" class="filter-chip${cur.fontSize === 12 ? ' active' : ''}" data-fs-preset="12">紧凑 12px</button>
              <button type="button" class="filter-chip${cur.fontSize === 13 ? ' active' : ''}" data-fs-preset="13">标准 13px [默认]</button>
              <button type="button" class="filter-chip${cur.fontSize === 15 ? ' active' : ''}" data-fs-preset="15">适中 15px</button>
              <button type="button" class="filter-chip${cur.fontSize === 17 ? ' active' : ''}" data-fs-preset="17">大字 17px</button>
            </div>
          </div>

          <div class="form-grid-2">
            <div class="form-field">
              <label>字体风格</label>
              <select class="hud-select" id="app-font-sel">
                <option value="system-sans" ${cur.fontFamily === 'system-sans' ? 'selected' : ''}>原生清晰无衬线（默认推荐）</option>
                <option value="maple-mono" ${cur.fontFamily === 'maple-mono' ? 'selected' : ''}>Maple Mono CN 等宽体</option>
                <option value="classic-serif" ${cur.fontFamily === 'classic-serif' ? 'selected' : ''}>古典宋刻衬线（修仙/悬疑）</option>
                <option value="sci-terminal" ${cur.fontFamily === 'sci-terminal' ? 'selected' : ''}>科幻终端等宽</option>
              </select>
            </div>
            <div class="form-field">
              <label>排版密度</label>
              <select class="hud-select" id="app-density-sel">
                <option value="compact" ${cur.density === 'compact' ? 'selected' : ''}>紧凑高密度（默认）</option>
                <option value="standard" ${cur.density === 'standard' ? 'selected' : ''}>标准均衡</option>
                <option value="spacious" ${cur.density === 'spacious' ? 'selected' : ''}>宽松舒展</option>
              </select>
            </div>
          </div>

          <div class="form-field">
            <label>背景主题</label>
            <select class="hud-select" id="app-theme-sel">
              <option value="starfield-glass" ${cur.theme === 'starfield-glass' ? 'selected' : ''}>透出星空极光毛玻璃（默认）</option>
              <option value="transparent-minimal" ${cur.theme === 'transparent-minimal' ? 'selected' : ''}>纯透极简（融入宿主底色）</option>
              <option value="abyss-contrast" ${cur.theme === 'abyss-contrast' ? 'selected' : ''}>深渊纯黑高对比</option>
              <option value="parchment-dark" ${cur.theme === 'parchment-dark' ? 'selected' : ''}>古卷暗金羊皮</option>
              <option value="cyber-grid" ${cur.theme === 'cyber-grid' ? 'selected' : ''}>赛博霓虹网格</option>
            </select>
          </div>

          <div class="form-field">
            <label>卡片不透明度：<strong class="mono" id="app-alpha-val">${Math.round(cur.cardAlpha * 100)}%</strong>（默认 68% 毛玻璃）</label>
            <input type="range" id="app-alpha-slider" min="30" max="98" step="2" value="${Math.round(cur.cardAlpha * 100)}" style="width:100%;" />
          </div>

          <label style="display:flex;align-items:center;gap:8px;cursor:pointer;margin-bottom:14px;">
            <input type="checkbox" id="app-blur-chk" ${cur.backdropBlur ? 'checked' : ''} />
            <span>开启毛玻璃背景模糊 (backdrop-filter: blur)</span>
          </label>

          <div style="display:flex;justify-content:space-between;gap:8px;">
            <button type="button" class="btn btn-sm btn-ghost" id="btn-app-reset">恢复默认 (13px 极光毛玻璃)</button>
            <button type="button" class="btn btn-sm btn-primary" id="btn-app-done">完成</button>
          </div>
        </div>
      `, (box) => {
        const fsSlider = box.querySelector('#app-fs-slider');
        const fsVal = box.querySelector('#app-fs-val');
        const fontSel = box.querySelector('#app-font-sel');
        const densitySel = box.querySelector('#app-density-sel');
        const themeSel = box.querySelector('#app-theme-sel');
        const alphaSlider = box.querySelector('#app-alpha-slider');
        const alphaVal = box.querySelector('#app-alpha-val');
        const blurChk = box.querySelector('#app-blur-chk');

        function commit() {
          app.uiAppearance = applyUiAppearance({
            fontSize: Number(fsSlider.value),
            fontFamily: fontSel.value,
            density: densitySel.value,
            theme: themeSel.value,
            cardAlpha: Number(alphaSlider.value) / 100,
            backdropBlur: blurChk.checked,
          }, true);
          fsVal.textContent = `${app.uiAppearance.fontSize}px`;
          alphaVal.textContent = `${Math.round(app.uiAppearance.cardAlpha * 100)}%`;
        }

        fsSlider.oninput = commit;
        fontSel.onchange = commit;
        densitySel.onchange = commit;
        themeSel.onchange = commit;
        alphaSlider.oninput = commit;
        blurChk.onchange = commit;

        box.querySelectorAll('[data-fs-preset]').forEach((b) => {
          b.onclick = () => {
            fsSlider.value = b.getAttribute('data-fs-preset');
            commit();
          };
        });
        box.querySelector('#btn-app-reset').onclick = () => {
          app.uiAppearance = applyUiAppearance(DEFAULT_APPEARANCE, true);
          closeModal();
          showToast('已恢复默认 13px 极光毛玻璃外观');
        };
        box.querySelector('#btn-app-done').onclick = closeModal;
      });
    });
  }

  /* ------------------------------------------------------------------------ */
  /* Top-Bar Model & Thinking-Off Config Modal (`⚙ 模型配置`)                  */
  /* ------------------------------------------------------------------------ */

  function updateTopLlmPill() {
    const pill = document.getElementById('top-llm-pill');
    if (!pill || !app.llmConfig) return;
    const shortModel = String(app.llmConfig.model || '默认').split('/').pop().slice(0, 18);
    const eff = app.llmConfig.reasoningEffort || (app.llmConfig.thinkingMode === 'on' ? 'high' : 'off');
    const thinkTag = app.llmConfig.thinkingMode === 'on' ? `🧠思考:${eff}` : '⚡关思考';
    pill.textContent = `${shortModel} · ${thinkTag}`;
    pill.className = `hud-badge ${app.llmConfig.thinkingMode === 'on' ? 'hud-badge--warn' : 'hud-badge--accent'}`;
  }

  async function loadLlmConfig() {
    try {
      const res = await apiRequest('llm-config');
      app.llmConfig = res.config;
      app.llmDiscoveredProviders = Array.isArray(res.discoveredProviders) ? res.discoveredProviders : [];
      app.llmAgentDefault = res.agentDefault || null;
      app.llmSuppressedProviders = Array.isArray(res.suppressedProviders) ? res.suppressedProviders : [];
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
      reasoningEffort: 'off',
      hasApiKey: false,
      apiKeyMasked: '',
    };

    const discoveredHtml = app.llmDiscoveredProviders.length
      ? `
        <div class="hud-banner" style="margin-top:0;margin-bottom:12px;">
          <div class="kicker" style="margin-bottom:6px;color:var(--cyan-bright);">
            ⚡ 上方 · 本机/服务端 DSH 真实配置目录（自动读取 cordis.patch.yml · 共 ${app.llmDiscoveredProviders.length} 个供应商）
          </div>
          ${app.llmDiscoveredProviders.map((prov) => `
            <div style="margin-bottom:8px;">
              <div style="font-weight:600;font-size:12px;margin-bottom:4px;">
                ${esc(prov.label || prov.displayName || prov.id)}
                ${prov.hasResolvedKey ? `<span class="hud-badge hud-badge--good">密钥就绪 ${esc(prov.apiKeyMasked || '')}</span>` : '<span class="hud-badge hud-badge--warn">需填Key</span>'}
              </div>
              <div class="chip-bar" style="margin-bottom:0;">
                ${(prov.models || []).map((m) => {
                  const isCurrent = cfg.model === m.id && cfg.dshProviderId === prov.id;
                  const ctxK = m.contextWindow ? `${Math.round(m.contextWindow / 1000)}K` : '';
                  const tag = m.supportsThinking ? '可调思考' : '原生极速';
                  return `
                    <button type="button" class="filter-chip${isCurrent ? ' active' : ''}"
                      data-pick-dsh-provider="${esc(prov.id)}"
                      data-pick-dsh-baseurl="${esc(prov.baseUrl || '')}"
                      data-pick-dsh-model="${esc(m.id)}"
                      data-pick-dsh-reasoning="${m.supportsThinking ? '1' : '0'}">
                      ${isCurrent ? '✓ 当前生效 · ' : ''}${esc(m.name || m.id)} ${ctxK ? `(${ctxK})` : ''} · ${tag}
                    </button>
                  `;
                }).join('')}
              </div>
            </div>
          `).join('')}
        </div>
      `
      : '';

    const savedSet = new Set(Array.isArray(cfg.savedPresetsWithKey) ? cfg.savedPresetsWithKey : []);
    const activeBottomPreset = app.llmPresets.some((p) => p.id === cfg.providerPreset)
      ? cfg.providerPreset
      : (cfg.dshProviderId ? 'custom' : 'deepseek');
    const presetOptions = app.llmPresets.map((p) =>
      `<option value="${esc(p.id)}" ${p.id === activeBottomPreset ? 'selected' : ''}>${esc(p.label)}${savedSet.has(p.id) ? ' [🔑 已存Key]' : ''}</option>`,
    ).join('');

    openModal('⚙ 跑团模型、DSH 同步与极速无思考配置', `
      <form id="modal-llm-form">
        ${discoveredHtml}

        <div class="hud-banner" style="margin-top:0;margin-bottom:12px;">
          <div class="kicker" style="margin-bottom:6px;">FAST TRPG MODE · 深度思考开关与档位（强烈推荐关闭）</div>
          <label style="display:flex;align-items:center;gap:8px;cursor:pointer;margin-bottom:6px;font-weight:600;color:var(--good);">
            <input type="radio" name="thinkingMode" value="off" ${cfg.thinkingMode !== 'on' ? 'checked' : ''} />
            <span>⚡ 关闭深度思考（默认推荐 · 点选后秒出下一拍剧情与选项）</span>
          </label>
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            <label style="display:flex;align-items:center;gap:8px;cursor:pointer;color:var(--text-secondary);">
              <input type="radio" name="thinkingMode" value="on" ${cfg.thinkingMode === 'on' ? 'checked' : ''} />
              <span>🧠 开启深度思考（推理档位）：</span>
            </label>
            <select class="hud-select" name="reasoningEffort" id="llm-effort-sel" style="width:120px;">
              <option value="off" ${(cfg.reasoningEffort || 'off') === 'off' ? 'selected' : ''}>off (关闭)</option>
              <option value="low" ${cfg.reasoningEffort === 'low' ? 'selected' : ''}>low (轻度)</option>
              <option value="high" ${cfg.reasoningEffort === 'high' ? 'selected' : ''}>high (高阶)</option>
              <option value="max" ${cfg.reasoningEffort === 'max' ? 'selected' : ''}>max (极限)</option>
            </select>
          </div>
        </div>

        <div class="form-grid-2">
          <div class="form-field">
            <label>模型供应商预设</label>
            <select class="hud-select" id="llm-preset-select" name="providerPreset">${presetOptions}</select>
          </div>
          <div class="form-field">
            <label>接口地址 (Base URL)</label>
            <input type="text" class="hud-input mono" id="llm-baseurl-input" name="baseUrl" value="${esc(cfg.baseUrl)}" required />
          </div>
        </div>

        <div class="form-grid-2">
          <div class="form-field">
            <label>推荐模型速选 / 网关实时模型</label>
            <select class="hud-select" id="llm-model-quick"></select>
          </div>
          <div class="form-field">
            <label>模型 ID（可手填任意模型名）</label>
            <input type="text" class="hud-input mono" id="llm-model-input" name="model" value="${esc(cfg.model)}" required />
          </div>
        </div>

        <div class="form-field">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px;gap:6px;flex-wrap:wrap;">
            <label style="margin:0;">API Key ${cfg.hasApiKey ? `<span class="hud-badge hud-badge--good">已就绪 ${esc(cfg.apiKeyMasked)}</span>` : '<span class="hud-badge hud-badge--warn">未配置密钥</span>'}</label>
            <a href="https://platform.deepseek.com/api_keys" target="_blank" rel="noopener" style="font-size:12px;color:var(--cyan-bright);">🔑 DeepSeek 开放平台 ↗</a>
          </div>
          <input type="password" class="hud-input mono" id="llm-apikey-input" name="apiKey" placeholder="${cfg.hasApiKey ? `留空保持现有密钥 (${cfg.apiKeyMasked}) 不变` : '粘贴 sk-... 密钥（仅保存于服务端本地 data 目录）'}" />
        </div>

        <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;margin:8px 0 10px;">
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="btn btn-sm btn-primary" id="btn-upload-config-file">📥 一键上传导入配置 (.json/.yml)</button>
            <input type="file" id="llm-config-file-input" class="hidden" accept=".json,.yml,.yaml,application/json,text/yaml,*/*" />
            <button type="button" class="btn btn-sm" id="btn-export-config-file">📤 导出配置 (v1)</button>
            <button type="button" class="btn btn-sm" id="btn-fetch-gateway-models">🔄 拉取 /v1/models</button>
            <button type="button" class="btn btn-sm" id="btn-toggle-yaml-import">📋 粘贴 JSON / YAML</button>
            <button type="button" class="btn btn-sm" id="btn-check-ds-balance">💰 查官方余额</button>
          </div>
          <span id="ds-balance-output" style="font-size:12px;color:var(--cyan-bright);"></span>
        </div>

        <div id="yaml-import-box" class="hidden" style="margin-bottom:10px;padding:10px;border:1px solid var(--border-l1);border-radius:8px;">
          <label style="font-size:12px;display:block;margin-bottom:4px;">粘贴 <code class="mono">dsh-trpg-config-v1</code> JSON 或 <code class="mono">cordis.patch.yml</code> 内容，一键导入全部网关与模型目录：</label>
          <textarea class="hud-textarea mono" id="yaml-import-text" style="min-height:90px;font-size:11.5px;" placeholder='{"format":"dsh-trpg-config-v1","llm":{...}} 或 - id: agent-default-model ...'></textarea>
          <div style="display:flex;justify-content:flex-end;margin-top:6px;">
            <button type="button" class="btn btn-sm btn-primary" id="btn-submit-yaml-import">立即解析并同步配置</button>
          </div>
        </div>

        <div style="display:flex;justify-content:space-between;gap:8px;margin-top:12px;">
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
      const effortSel = box.querySelector('#llm-effort-sel');
      let selectedDshProviderId = cfg.dshProviderId || '';

      function populateQuickModels(presetId, keepCurrentModel = false) {
        const p = app.llmPresets.find((x) => x.id === presetId) || app.llmPresets[0];
        if (!p) return;
        if (!keepCurrentModel) {
          baseInput.value = p.baseUrl;
          modelInput.value = p.defaultModel || '';
          selectedDshProviderId = '';
          box.querySelectorAll('[data-pick-dsh-model]').forEach((c) => c.classList.remove('active'));
          const savedMask = cfg.savedPresetKeyMasks && cfg.savedPresetKeyMasks[presetId];
          if (savedMask) {
            keyInput.placeholder = `已保留该供应商密钥 (${savedMask})，留空即自动恢复`;
          }
        }
        const models = Array.isArray(p.models) ? p.models : [];
        quickSel.innerHTML = models.length
          ? models.map((m) => `<option value="${esc(m.id)}" ${m.id === modelInput.value ? 'selected' : ''}>${esc(m.label)}</option>`).join('')
          : '<option value="">自定义输入右侧模型 ID</option>';
      }

      populateQuickModels(activeBottomPreset, true);
      presetSel.onchange = () => populateQuickModels(presetSel.value, false);
      quickSel.onchange = () => {
        if (quickSel.value) modelInput.value = quickSel.value;
      };

      box.querySelectorAll('[data-pick-dsh-model]').forEach((chip) => {
        chip.onclick = () => {
          selectedDshProviderId = chip.getAttribute('data-pick-dsh-provider') || '';
          const bUrl = chip.getAttribute('data-pick-dsh-baseurl') || '';
          const mId = chip.getAttribute('data-pick-dsh-model') || '';
          if (bUrl) baseInput.value = bUrl;
          if (mId) modelInput.value = mId;
          if (Array.from(presetSel.options).some((o) => o.value === 'custom')) {
            presetSel.value = 'custom';
          }
          box.querySelectorAll('[data-pick-dsh-model]').forEach((c) => {
            c.classList.remove('active');
            c.textContent = c.textContent.replace(/^✓ 当前生效 · /, '');
          });
          chip.classList.add('active');
          if (!chip.textContent.startsWith('✓ 当前生效 · ')) {
            chip.textContent = `✓ 当前生效 · ${chip.textContent}`;
          }
          showToast(`已选中 DSH 真实配置模型：${mId}`);
        };
      });

      const fileInput = box.querySelector('#llm-config-file-input');
      const uploadBtn = box.querySelector('#btn-upload-config-file');
      const exportBtn = box.querySelector('#btn-export-config-file');

      async function importConfigRawText(rawText) {
        const res = await apiRequest('llm-config/import', {
          method: 'POST',
          body: { rawText },
        });
        app.llmConfig = res.config;
        app.llmDiscoveredProviders = res.discoveredProviders || [];
        updateTopLlmPill();
        closeModal();
        showToast(`📥 配置导入成功！当前生效模型：${res.config.model}`);
        refreshServerOverview();
      }

      if (uploadBtn && fileInput) {
        uploadBtn.onclick = () => {
          fileInput.value = '';
          fileInput.click();
        };
        fileInput.onchange = () => {
          const f = fileInput.files && fileInput.files[0];
          if (!f) return;
          const reader = new FileReader();
          reader.onload = async () => {
            try {
              await importConfigRawText(String(reader.result || ''));
            } catch (err) {
              showToast(err.message, true);
            }
          };
          reader.readAsText(f, 'utf-8');
        };
      }

      if (exportBtn) {
        exportBtn.onclick = async () => {
          try {
            const exported = await apiRequest('llm-config/export');
            const blob = new Blob([JSON.stringify(exported, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = 'trpg-config-v1.json';
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
            showToast('📤 已导出便携配置文件 trpg-config-v1.json（可直接上传到手机 App 导入）');
          } catch (err) { showToast(err.message, true); }
        };
      }

      box.querySelector('#btn-toggle-yaml-import').onclick = () => {
        box.querySelector('#yaml-import-box').classList.toggle('hidden');
      };

      box.querySelector('#btn-submit-yaml-import').onclick = async () => {
        const text = box.querySelector('#yaml-import-text').value.trim();
        if (!text) { showToast('请先粘贴 JSON 配置或 cordis.patch.yml 内容', true); return; }
        try {
          await importConfigRawText(text);
        } catch (err) { showToast(err.message, true); }
      };

      box.querySelector('#btn-fetch-gateway-models').onclick = async () => {
        balOut.textContent = '正在拉取网关 /v1/models…';
        try {
          const tempKey = keyInput.value.trim();
          const res = await apiRequest('llm-fetch-models', {
            method: 'POST',
            body: {
              baseUrl: baseInput.value.trim(),
              providerId: selectedDshProviderId || undefined,
              ...(tempKey ? { apiKey: tempKey } : {}),
            },
          });
          const list = Array.isArray(res.models) ? res.models : [];
          if (list.length) {
            quickSel.innerHTML = list.map((m) => `<option value="${esc(m.id)}" ${m.id === modelInput.value ? 'selected' : ''}>${esc(m.id)}</option>`).join('');
            balOut.textContent = `✅ 拉取成功：共 ${list.length} 个可用模型`;
          } else {
            balOut.textContent = 'ℹ️ 当前网关未开放 /v1/models 列表接口，不影响正常对话，直接使用上方配置目录里的模型即可';
          }
        } catch {
          balOut.textContent = 'ℹ️ 当前网关未开放 /v1/models 列表接口，不影响正常对话，直接使用上方配置目录里的模型即可';
        }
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
          } catch (err) { showToast(err.message, true); }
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
          balOut.textContent = list.length ? `✅ ${list.join(' ｜ ')}` : '✅ 接口连通（无余额明细）';
        } catch (err) {
          balOut.textContent = `❌ ${err.message}`;
        }
      };

      box.querySelector('#modal-llm-form').onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const thinkingMode = String(fd.get('thinkingMode') || 'off');
        const reasoningEffort = thinkingMode === 'on'
          ? (effortSel.value === 'off' ? 'high' : effortSel.value)
          : 'off';
        let model = String(fd.get('model') || '').trim();
        if (thinkingMode === 'off' && model === 'deepseek-reasoner') {
          model = 'deepseek-chat';
        }
        try {
          const res = await apiRequest('llm-config', {
            method: 'POST',
            body: {
              providerPreset: selectedDshProviderId ? 'custom' : String(fd.get('providerPreset') || 'deepseek'),
              dshProviderId: selectedDshProviderId,
              baseUrl: String(fd.get('baseUrl') || '').trim(),
              model,
              thinkingMode,
              reasoningEffort,
              apiKey: String(fd.get('apiKey') || '').trim() || undefined,
            },
          });
          app.llmConfig = res.config;
          app.llmDiscoveredProviders = res.discoveredProviders || [];
          updateTopLlmPill();
          closeModal();
          showToast(`模型配置已保存（${res.config.model} · ${res.config.thinkingMode === 'off' ? '⚡关闭思考' : `🧠思考:${res.config.reasoningEffort}`}）`);
          refreshServerOverview();
        } catch (err) {
          showToast(err.message, true);
        }
      };
    });
  });

  /* ------------------------------------------------------------------------ */
  /* Library View: 22 Built-in Campaigns (#1 Yunjin + #22 Werewolf) & Co-Create*/
  /* ------------------------------------------------------------------------ */

  async function loadPresetsCatalog() {
    try {
      const res = await apiRequest('presets');
      app.presets = Array.isArray(res.presets) ? res.presets : [];
      app.defaultPresetId = res.defaultPresetId || 'yunjin-wenjian';
      app.engineMeta = res.meta || {};
      const lbl = document.getElementById('preset-count-label');
      if (lbl) lbl.textContent = String(app.presets.length);
      renderLibraryView();
    } catch { /* ignore */ }
  }

  function renderLibraryView() {
    // Active rooms strip (with 1-click Enter, Copy & Delete!)
    const activeCard = document.getElementById('library-active-rooms-card');
    const activeList = document.getElementById('library-active-rooms-list');
    if (app.rooms.length > 0) {
      activeCard.classList.remove('hidden');
      activeList.innerHTML = app.rooms.map((r) => `
        <div class="preset-card" style="padding:11px 13px;">
          <div>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;flex-wrap:wrap;">
              <span class="mono" style="color:var(--cyan-bright);font-weight:700;">${esc(r.roomCode)}</span>
              <div style="display:flex;gap:4px;">
                ${r.durationLabel ? `<span class="hud-badge hud-badge--violet">${esc(r.durationLabel)}</span>` : ''}
                <span class="hud-badge ${r.gmMode === 'host-dsh' ? '' : 'hud-badge--accent'}">${r.gmMode === 'host-dsh' ? 'DSH房主' : '🤖 服务端AI'}</span>
              </div>
            </div>
            <div style="font-weight:600;margin:5px 0 3px;">${esc(r.title)}</div>
            <div style="font-size:12px;color:var(--text-secondary);">场景：${esc(r.sceneTitle || '待开场')} · 在线 ${r.onlineCount}/${r.playerCount} · rev ${r.revision}</div>
          </div>
          <div style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="btn btn-sm btn-primary" data-join-active="${esc(r.roomCode)}">进入跑团台</button>
            <button type="button" class="btn btn-sm btn-ghost" data-copy-active="${esc(r.roomCode)}">复制链接</button>
            <button type="button" class="btn btn-sm btn-danger" style="margin-left:auto;" data-delete-active="${esc(r.roomCode)}" data-delete-title="${esc(r.title)}">🗑 删除</button>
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
      if (app.presetDurationFilter !== 'ALL' && (p.durationMode || 'feature-4h') !== app.presetDurationFilter) return false;
      if (!q) return true;
      const hay = [
        p.title,
        p.subtitle,
        g,
        p.badge,
        p.tagline,
        p.durationLabel,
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
      grid.innerHTML = `<div class="empty-box" style="grid-column:1/-1;"><p class="empty-title">没有匹配的内置剧本</p><p class="empty-desc">可清空筛选词，或点击上方「✨ ＋ 点选共创全新剧本」零打字锻造专属世界！</p></div>`;
      return;
    }

    grid.innerHTML = filtered.map((p) => {
      const genreLabel = p.genreTag || p.genre || '标准剧本';
      const isDefault = Boolean(p.isDefault || p.id === app.defaultPresetId);
      const isWerewolf = p.id === 'blood-moon-werewolf';
      const isDeluxeBoard = ['blood-moon-werewolf', 'clocktower-cathedral', 'avalon-roundtable', 'sanguo-stratagem', 'vegas-gambit', 'tycoon-archipelago', 'spire-labyrinth'].includes(p.id);
      const vitalsPreview = Array.isArray(p.vitalsPreview)
        ? p.vitalsPreview.join('/')
        : (Array.isArray(p.vitals) ? p.vitals.join('/') : (p.vitalsPreview || ''));
      const attrsPreview = Array.isArray(p.attributesPreview)
        ? p.attributesPreview.slice(0, 4).join('·')
        : '';
      const enabledMods = Array.isArray(p.enabledBoardGameModules) ? p.enabledBoardGameModules : [];
      return `
        <article class="preset-card${isDefault ? ' is-featured' : ''}">
          <div>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:5px;flex-wrap:wrap;">
              <div style="display:flex;gap:4px;flex-wrap:wrap;">
                ${isDefault ? '<span class="hud-badge hud-badge--warn">⭐ #1 默认主推</span>' : ''}
                ${isWerewolf ? '<span class="hud-badge hud-badge--bad">🐺 狼人杀专场</span>' : (isDeluxeBoard ? '<span class="hud-badge hud-badge--pink">🎲 豪华桌游专场</span>' : '')}
                <span class="hud-badge hud-badge--accent">${esc(p.icon ? `${p.icon} ${genreLabel}` : genreLabel)}</span>
              </div>
              ${p.durationLabel ? `<span class="hud-badge hud-badge--violet">${esc(p.durationLabel)}</span>` : ''}
            </div>
            <h3 class="preset-title">${esc(p.title)}</h3>
            <p class="preset-tagline">${esc(p.tagline || p.subtitle || p.summary || '')}</p>
            <div class="preset-tags">
              ${p.currencyName ? `<span class="hud-badge">💰 ${esc(p.currencyName)}</span>` : ''}
              ${vitalsPreview ? `<span class="hud-badge">状态：${esc(vitalsPreview)}</span>` : ''}
              ${attrsPreview ? `<span class="hud-badge">属性：${esc(attrsPreview)}</span>` : ''}
              ${enabledMods.length ? `<span class="hud-badge hud-badge--good">🧩 ${esc(enabledMods.slice(0, 2).join('/'))}</span>` : ''}
            </div>
          </div>
          <div style="display:flex;gap:8px;margin-top:6px;">
            <button type="button" class="btn btn-sm ${isDefault ? 'btn-gold' : 'btn-primary'}" style="flex:1;" data-launch-preset="${esc(p.id)}" data-preset-title="${esc(p.title)}">
              ${isDefault ? '⚔ 一键开启主推《S级空白剑谱》' : '🚀 一键开团游玩'}
            </button>
          </div>
        </article>
      `;
    }).join('');
  }

  const durationFilterEl = document.getElementById('preset-duration-filter');
  if (durationFilterEl) {
    durationFilterEl.addEventListener('change', (e) => {
      app.presetDurationFilter = e.target.value || 'ALL';
      renderLibraryView();
    });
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

  document.getElementById('library-active-rooms-list').addEventListener('click', async (e) => {
    const joinBtn = e.target.closest('[data-join-active]');
    if (joinBtn) {
      openRoomInPlayTable(joinBtn.getAttribute('data-join-active'));
      return;
    }
    const copyBtn = e.target.closest('[data-copy-active]');
    if (copyBtn) {
      copyText(buildPlayInviteUrl(copyBtn.getAttribute('data-copy-active')), '已复制房间直连邀请链接');
      return;
    }
    const delBtn = e.target.closest('[data-delete-active]');
    if (delBtn) {
      const code = delBtn.getAttribute('data-delete-active');
      const title = delBtn.getAttribute('data-delete-title') || code;
      if (!window.confirm(`确定要彻底关闭并删除房间 ${code}（《${title}》）吗？此操作不可撤销（建议先导出或备份）。`)) return;
      try {
        await apiRequest(`rooms/${encodeURIComponent(code)}`, {
          method: 'DELETE',
          playerToken: getRoomToken(code) || undefined,
        });
        if (app.activeRoomCode === code) disconnectActiveRoom(true);
        showToast(`已删除房间 ${code}`);
        await refreshServerOverview();
      } catch (err) {
        showToast(err.message, true);
      }
    }
  });

  function openLaunchPresetModal(presetId, presetTitle) {
    const presetObj = app.presets.find((p) => p.id === presetId) || {};
    const defaultDuration = presetObj.durationMode || 'feature-4h';
    const allModules = app.engineMeta?.boardGameModules || {};
    const presetModDefaults = presetObj.boardGameModules || {};
    const modEntries = Object.entries(allModules);

    openModal(`🚀 开启剧本：${presetTitle || presetObj.title || presetId}`, `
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
            <label>⏱ 游玩时长与赛制（局中随时可热切换！）</label>
            <select class="hud-select" name="durationMode">
              <option value="short-sprint" ${defaultDuration === 'short-sprint' ? 'selected' : ''}>⚡ 2–3h 速通排行短局（2~3节点完赛排第1/第2名）</option>
              <option value="feature-4h" ${defaultDuration === 'feature-4h' ? 'selected' : ''}>🎬 3–5h 黄金单话剧场（5幕多分支收敛6结局）</option>
              <option value="multi-day" ${defaultDuration === 'multi-day' ? 'selected' : ''}>🏛 多日长线战役（跨多日群像深挖）</option>
              <option value="endless-chapters" ${defaultDuration === 'endless-chapters' ? 'selected' : ''}>♾ 无限章节模式（无终局封顶无限爽玩）</option>
            </select>
          </div>
          <div class="form-field">
            <label>AI 主持人驱动引擎</label>
            <select class="hud-select" name="gmMode">
              <option value="server-engine">🤖 服务端巨型引擎自主主持（单人/手机/桌面直玩）</option>
              <option value="host-dsh">💻 由房主 DeepSeek Harness 客户端主持</option>
            </select>
          </div>
        </div>
        <div class="form-grid-2">
          <div class="form-field">
            <label>联机回合结算模式</label>
            <select class="hud-select" name="turnMode">
              <option value="all-ready">全员表态后开拍（单人时点选即开拍）</option>
              <option value="instant">单人即点即推</option>
            </select>
          </div>
          <div class="form-field">
            <label>房间口令 PIN（公开联机留空）</label>
            <input type="text" class="hud-input" name="pin" maxlength="32" placeholder="公开房间留空" />
          </div>
        </div>
        ${modEntries.length ? `
          <div class="form-field">
            <label>🧩 可选热插拔桌游模块（默认绝不强加放逐；局中随时可开关）</label>
            <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:5px;max-height:130px;overflow-y:auto;padding:6px;border:1px solid var(--border-l1);border-radius:8px;">
              ${modEntries.map(([mid, mod]) => {
                const checked = Boolean(presetModDefaults[mid]?.enabled);
                return `
                  <label style="display:flex;align-items:center;gap:5px;font-size:12px;cursor:pointer;">
                    <input type="checkbox" name="mod_${esc(mid)}" ${checked ? 'checked' : ''} />
                    <span>${esc(mod.icon || '🧩')} ${esc(mod.shortName || mod.name || mid)}</span>
                  </label>
                `;
              }).join('')}
            </div>
          </div>
        ` : ''}
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px;">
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
        const boardGameModules = {};
        for (const [mid] of modEntries) {
          boardGameModules[mid] = { enabled: fd.get(`mod_${mid}`) === 'on' };
        }
        try {
          const created = await apiRequest('rooms', {
            method: 'POST',
            body: {
              presetId,
              nickname,
              clientId: app.clientId,
              playerName: String(fd.get('playerName') || '').trim() || undefined,
              durationMode: String(fd.get('durationMode') || defaultDuration),
              gmMode: String(fd.get('gmMode') || 'server-engine'),
              turnMode: String(fd.get('turnMode') || 'all-ready'),
              pin: String(fd.get('pin') || '').trim(),
              boardGameModules: modEntries.length ? boardGameModules : undefined,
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
  }

  const heroYunjinBtn = document.getElementById('btn-launch-default-yunjin');
  if (heroYunjinBtn) {
    heroYunjinBtn.addEventListener('click', () => {
      openLaunchPresetModal(app.defaultPresetId || 'yunjin-wenjian', '《开局超豪华 S 级天赋，但怎么我剑谱是空白的？》');
    });
  }

  document.getElementById('presets-gallery-grid').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-launch-preset]');
    if (!btn) return;
    openLaunchPresetModal(btn.getAttribute('data-launch-preset'), btn.getAttribute('data-preset-title'));
  });

  // `+` Option-First + Custom Input AI Dynamic Co-Creation Modal (#54)
  const FALLBACK_CO_CREATION = {
    worldHooks: [
      '海底一万米蒸汽潜艇都市·深夜食堂与古神低语',
      '浮空群岛仙厨学院·以灵膳论剑破阴谋',
      '雨夜跨江列车·十二节车厢里的循环密室',
      '近未来记忆当铺·典当执念换取超凡义体',
      '大唐长安诡市·提灯司夜探妖物奇案',
      '末日霓虹庇护所·经营黑市酒馆收编怪才',
    ],
    protagonists: [
      '失忆的前任传奇剑首（藏锋扮猪吃虎）',
      '毒舌但护短的冷面档案侦探',
      '身负奇遇系统的破落小馆主',
      '掌握读心微表情的游方秘术师',
      '背负家族悬赏的叛逆天才机关师',
      '能与器灵对话的见习守夜人',
    ],
    vibes: [
      '轻喜剧修罗场 + 鲜活同伴吐槽护短',
      '冰山渐进悬疑 + 底牌档案抽丝剥茧',
      '无限流高爽感刷宝 + 商店神装构筑',
      '热血羁绊群像 + 浪漫多线自然升温',
      '硬核推理博弈 + 随时反转的阵营暗战',
      '慢炖烟火日常 + 暗流涌动的幕后黑手',
    ],
  };

  function pickRandomSubset(arr, n = 6) {
    const copy = Array.isArray(arr) ? arr.slice() : [];
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy.slice(0, n);
  }

  document.getElementById('btn-open-ai-forge').addEventListener('click', () => {
    const pools = app.engineMeta?.coCreationInspirations || {};
    const hookPool = (Array.isArray(pools.worldHooks) && pools.worldHooks.length) ? pools.worldHooks.map((x) => (typeof x === 'string' ? x : (x.label || x.text || x.title))) : FALLBACK_CO_CREATION.worldHooks;
    const rolePool = (Array.isArray(pools.protagonists || pools.openingPerks) && (pools.protagonists || pools.openingPerks).length)
      ? (pools.protagonists || pools.openingPerks).map((x) => (typeof x === 'string' ? x : (x.label || x.text || x.title)))
      : FALLBACK_CO_CREATION.protagonists;
    const vibePool = (Array.isArray(pools.vibes || pools.partyVibes) && (pools.vibes || pools.partyVibes).length)
      ? (pools.vibes || pools.partyVibes).map((x) => (typeof x === 'string' ? x : (x.label || x.text || x.title)))
      : FALLBACK_CO_CREATION.vibes;

    let selectedHook = hookPool[0] || '';
    let selectedDuration = 'feature-4h';
    let selectedRole = rolePool[0] || '';
    let selectedVibe = vibePool[0] || '';
    let shownHooks = pickRandomSubset(hookPool, 6);
    let shownRoles = pickRandomSubset(rolePool, 6);
    let shownVibes = pickRandomSubset(vibePool, 6);

    openModal('✨ ＋ 点选共创全新剧本世界（零打字即开团！）', `
      <form id="modal-ai-forge-form">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;">
          <span style="font-size:12.5px;color:var(--text-secondary);">直接点选下方灵感词条组合（完全不用打字），或在底部补充你的奇思妙想！</span>
          <button type="button" class="btn btn-sm" id="btn-reroll-inspirations">🎲 随机换一批灵感</button>
        </div>

        <div id="cocreate-chips-container"></div>

        <div class="form-grid-2" style="margin-top:8px;">
          <div class="form-field">
            <label>新剧本标题（可留空自动生成）</label>
            <input type="text" class="hud-input" name="title" id="af-title-input" placeholder="留空将根据所选灵感自动命名" maxlength="80" />
          </div>
          <div class="form-field">
            <label>你的昵称 *</label>
            <input type="text" class="hud-input" name="nickname" value="${esc(app.nickname || '创世玩家')}" maxlength="40" required />
          </div>
        </div>
        <div class="form-field">
          <label>或者直接输入你的奇思妙想……（可选补充）</label>
          <textarea class="hud-textarea" name="customIdea" id="af-custom-input" style="min-height:58px;" placeholder="例如：想加入一位嘴硬心软的青梅竹马剑客，或者设定成每晚都有一次秘密拍卖…"></textarea>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:10px;">
          <button type="button" class="btn btn-ghost" id="btn-af-cancel">取消</button>
          <button type="submit" class="btn btn-primary" id="btn-af-submit">✨ 立即创世锻造并进入第一幕</button>
        </div>
      </form>
    `, (box) => {
      const chipsWrap = box.querySelector('#cocreate-chips-container');
      const durationChoices = [
        { id: 'short-sprint', label: '⚡ 2–3h 速通排行短局' },
        { id: 'feature-4h', label: '🎬 3–5h 黄金单话剧场' },
        { id: 'multi-day', label: '🏛 多日长线战役' },
        { id: 'endless-chapters', label: '♾ 无限章节爽玩' },
      ];

      function renderChips() {
        chipsWrap.innerHTML = `
          <div class="form-field">
            <label>1 · 世界题材与钩子（点选）</label>
            <div class="chip-bar" style="margin-bottom:4px;">
              ${shownHooks.map((h) => `<button type="button" class="filter-chip${selectedHook === h ? ' active' : ''}" data-cc-hook="${esc(h)}">${esc(h)}</button>`).join('')}
            </div>
          </div>
          <div class="form-field">
            <label>2 · 游玩时长与赛制（点选）</label>
            <div class="chip-bar" style="margin-bottom:4px;">
              ${durationChoices.map((d) => `<button type="button" class="filter-chip${selectedDuration === d.id ? ' active' : ''}" data-cc-dur="${d.id}">${d.label}</button>`).join('')}
            </div>
          </div>
          <div class="form-field">
            <label>3 · 开局主角身份与奇遇（点选）</label>
            <div class="chip-bar" style="margin-bottom:4px;">
              ${shownRoles.map((r) => `<button type="button" class="filter-chip${selectedRole === r ? ' active' : ''}" data-cc-role="${esc(r)}">${esc(r)}</button>`).join('')}
            </div>
          </div>
          <div class="form-field">
            <label>4 · 队伍与感情基调（点选）</label>
            <div class="chip-bar" style="margin-bottom:4px;">
              ${shownVibes.map((v) => `<button type="button" class="filter-chip${selectedVibe === v ? ' active' : ''}" data-cc-vibe="${esc(v)}">${esc(v)}</button>`).join('')}
            </div>
          </div>
        `;
        chipsWrap.querySelectorAll('[data-cc-hook]').forEach((b) => { b.onclick = () => { selectedHook = b.getAttribute('data-cc-hook'); renderChips(); }; });
        chipsWrap.querySelectorAll('[data-cc-dur]').forEach((b) => { b.onclick = () => { selectedDuration = b.getAttribute('data-cc-dur'); renderChips(); }; });
        chipsWrap.querySelectorAll('[data-cc-role]').forEach((b) => { b.onclick = () => { selectedRole = b.getAttribute('data-cc-role'); renderChips(); }; });
        chipsWrap.querySelectorAll('[data-cc-vibe]').forEach((b) => { b.onclick = () => { selectedVibe = b.getAttribute('data-cc-vibe'); renderChips(); }; });
      }
      renderChips();

      box.querySelector('#btn-reroll-inspirations').onclick = () => {
        shownHooks = pickRandomSubset(hookPool, 6);
        shownRoles = pickRandomSubset(rolePool, 6);
        shownVibes = pickRandomSubset(vibePool, 6);
        selectedHook = shownHooks[0] || '';
        selectedRole = shownRoles[0] || '';
        selectedVibe = shownVibes[0] || '';
        renderChips();
      };

      box.querySelector('#btn-af-cancel').onclick = closeModal;
      box.querySelector('#modal-ai-forge-form').onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const nickname = String(fd.get('nickname') || '').trim();
        const customIdea = String(fd.get('customIdea') || '').trim();
        const autoTitle = (selectedHook.split('·')[0] || '自定义奇遇团').slice(0, 18);
        const title = String(fd.get('title') || '').trim() || autoTitle;
        const combinedIdea = [
          selectedHook ? `世界题材：${selectedHook}` : '',
          selectedVibe ? `风格基调：${selectedVibe}` : '',
          customIdea ? `玩家补充脑洞：${customIdea}` : '',
        ].filter(Boolean).join('；');
        if (!nickname) return;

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
              premise: combinedIdea,
              durationMode: selectedDuration,
              gmMode: 'server-engine',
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
              idea: combinedIdea,
              protagonist: selectedRole,
              durationMode: selectedDuration,
            },
          }).catch((err) => {
            showToast(`AI 创世调用提示：${err.message}`, true);
          });
        } catch (err) {
          submitBtn.disabled = false;
          submitBtn.textContent = '✨ 立即创世锻造并进入第一幕';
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
            <div style="font-size:12px;color:var(--text-secondary);">
              场景：${esc(r.sceneTitle || '—')}
              ${r.durationLabel ? ` · <span class="hud-badge hud-badge--violet">${esc(r.durationLabel)}</span>` : ''}
            </div>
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
    const dur = st.directorConfig?.duration || { mode: r.durationMode || 'feature-4h', targetNodes: 3, currentNode: 1, chapterIndex: 1 };
    const shopRules = st.directorConfig?.shopRules || { cooldownTurns: 4, autoRefreshEveryDays: 3, allowGoldRefreshAfterCooldown: true };
    const mods = st.directorConfig?.boardGameModules || {};

    document.getElementById('insp-title').textContent = `房间 ${r.roomCode} · 《${r.title}》 (rev ${r.revision})`;
    document.getElementById('insp-top-actions').innerHTML = `
      <button type="button" class="btn btn-sm btn-primary" id="insp-btn-play">打开跑团台</button>
      <button type="button" class="btn btn-sm" id="insp-btn-scoreboard">🏆 战绩积分榜</button>
      <button type="button" class="btn btn-sm" id="insp-btn-rollback">⏪ 撤回本幕</button>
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
      ? app.inspectedBackups.slice(0, 10).map((b) => `
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;padding:5px 0;border-bottom:1px solid var(--border-l1);font-size:12px;">
            <div style="min-width:0;overflow:hidden;text-overflow:ellipsis;">
              <div class="mono" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(b.snapshotId)}</div>
              <div style="color:var(--text-secondary);">rev ${b.revision} · ${esc(b.sceneTitle || '—')} ${b.note ? `(${esc(b.note)})` : ''}</div>
            </div>
            <button type="button" class="btn btn-sm" data-insp-restore="${esc(b.fileName || b.snapshotId)}">♻ 恢复</button>
          </div>
        `).join('')
      : '<div style="color:var(--text-muted);font-size:12.5px;">暂无快照备份（重连同步旧档备份也会出现在此）。</div>';

    const modButtonsHtml = Object.entries(app.engineMeta?.boardGameModules || {}).map(([mid, meta]) => {
      const on = Boolean(mods[mid]?.enabled);
      return `<button type="button" class="filter-chip${on ? ' active' : ''}" data-insp-mod="${esc(mid)}" data-insp-mod-on="${on ? '1' : '0'}">${esc(meta.icon || '🧩')} ${esc(meta.shortName || meta.name || mid)}</button>`;
    }).join('');

    document.getElementById('insp-body').innerHTML = `
      <div class="insp-box">
        <h3>房间成员 (${r.onlineCount}/${r.playerCount} 在线)</h3>
        <div class="member-list">${membersHtml}</div>
        <h3 style="margin-top:12px;">⏱ 后台赛制与商店补货热调</h3>
        <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px;">
          <select class="hud-select" id="insp-duration-sel" style="flex:1;min-width:160px;">
            <option value="short-sprint" ${dur.mode === 'short-sprint' ? 'selected' : ''}>⚡ 2–3h 速通排行短局 (节点 ${dur.currentNode || 1}/${dur.targetNodes || 3})</option>
            <option value="feature-4h" ${dur.mode === 'feature-4h' ? 'selected' : ''}>🎬 3–5h 黄金单话剧场</option>
            <option value="multi-day" ${dur.mode === 'multi-day' ? 'selected' : ''}>🏛 多日长线战役</option>
            <option value="endless-chapters" ${dur.mode === 'endless-chapters' ? 'selected' : ''}>♾ 无限章节模式 (第 ${dur.chapterIndex || 1} 章)</option>
          </select>
          <button type="button" class="btn btn-sm btn-primary" id="insp-btn-apply-dur">应用赛制</button>
          <button type="button" class="btn btn-sm btn-gold" id="insp-btn-advance-stage">⏭ 推进节点/下章</button>
        </div>
        <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;font-size:12px;margin-bottom:8px;">
          <span>商店刷新冷却：</span>
          <input type="number" class="hud-input mono" id="insp-shop-cd" min="0" max="30" value="${esc(shopRules.cooldownTurns ?? 4)}" style="width:62px;" />
          <span>回合</span>
          <label style="display:flex;align-items:center;gap:4px;cursor:pointer;">
            <input type="checkbox" id="insp-shop-gold" ${shopRules.allowGoldRefreshAfterCooldown !== false ? 'checked' : ''} />
            <span>允许冷却后金币刷新</span>
          </label>
          <button type="button" class="btn btn-sm" id="insp-btn-save-shoprules">更新规则</button>
        </div>
        ${modButtonsHtml ? `<div class="kicker" style="margin:6px 0 4px;">🧩 热插拔桌游模块（点选即开关）</div><div class="chip-bar" style="margin-bottom:0;">${modButtonsHtml}</div>` : ''}
      </div>
      <div class="insp-box">
        <h3>存档与历史快照 (${app.inspectedBackups.length})</h3>
        <div style="font-size:12.5px;color:var(--text-secondary);margin-bottom:8px;">
          主角：${esc(st.player?.name || '未建')} ｜ 同队：${Array.isArray(st.party) ? st.party.length : 0} 人 ｜ 货币：${esc(st.economy?.balance ?? 0)} ${esc(st.economy?.currencyName || '')} ｜ 世界第 ${esc(st.worldDay || 1)} 天
        </div>
        <div>${backupsHtml}</div>
      </div>
    `;

    document.getElementById('insp-btn-play').onclick = () => openRoomInPlayTable(r.roomCode);
    document.getElementById('insp-btn-scoreboard').onclick = () => openScoreboardModal(r.roomCode, token);
    document.getElementById('insp-btn-rollback').onclick = async () => {
      try {
        const res = await apiRequest(`rooms/${r.roomCode}/scene-manage`, {
          method: 'POST', playerToken: token || undefined, body: { action: 'rollback-scene' },
        });
        showToast(`已撤回至场景：${res.restoredSceneTitle || '上一幕'}`);
        loadInspectedRoom(r.roomCode, true);
      } catch (err) { showToast(err.message, true); }
    };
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
      if (!window.confirm(`确定关闭并删除房间 ${r.roomCode} 吗？`)) return;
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
    inspBody.querySelector('#insp-btn-apply-dur').onclick = async () => {
      const mode = inspBody.querySelector('#insp-duration-sel').value;
      try {
        await apiRequest(`rooms/${r.roomCode}/player-action`, {
          method: 'POST', playerToken: token || undefined, body: { action: 'duration-update', mode },
        });
        showToast('房间赛制已实时切换！');
        loadInspectedRoom(r.roomCode, true);
      } catch (err) { showToast(err.message, true); }
    };
    inspBody.querySelector('#insp-btn-advance-stage').onclick = async () => {
      try {
        const res = await apiRequest(`rooms/${r.roomCode}/player-action`, {
          method: 'POST', playerToken: token || undefined, body: { action: 'advance-stage' },
        });
        showToast(res.summary || '已推进关卡节点 / 章节！');
        loadInspectedRoom(r.roomCode, true);
      } catch (err) { showToast(err.message, true); }
    };
    inspBody.querySelector('#insp-btn-save-shoprules').onclick = async () => {
      const cd = Number(inspBody.querySelector('#insp-shop-cd').value) || 0;
      const allowGold = inspBody.querySelector('#insp-shop-gold').checked;
      try {
        await apiRequest(`rooms/${r.roomCode}/player-action`, {
          method: 'POST', playerToken: token || undefined,
          body: { action: 'shop-rules-update', shopRules: { cooldownTurns: cd, allowGoldRefreshAfterCooldown: allowGold } },
        });
        showToast('商店补货规则已更新！');
        loadInspectedRoom(r.roomCode, true);
      } catch (err) { showToast(err.message, true); }
    };
    inspBody.querySelectorAll('[data-insp-mod]').forEach((btn) => {
      btn.onclick = async () => {
        const moduleId = btn.getAttribute('data-insp-mod');
        const nextEnabled = btn.getAttribute('data-insp-mod-on') !== '1';
        try {
          await apiRequest(`rooms/${r.roomCode}/player-action`, {
            method: 'POST', playerToken: token || undefined,
            body: { action: 'board-module-toggle', moduleId, enabled: nextEnabled },
          });
          showToast(`模块 ${moduleId} 已${nextEnabled ? '开启' : '关闭'}`);
          loadInspectedRoom(r.roomCode, true);
        } catch (err) { showToast(err.message, true); }
      };
    });
    inspBody.querySelectorAll('[data-insp-restore]').forEach((b) => {
      b.onclick = async () => {
        const fname = b.getAttribute('data-insp-restore');
        if (!window.confirm(`确定从快照 ${fname} 恢复房间存档吗？`)) return;
        try {
          await apiRequest(`rooms/${r.roomCode}/backups/restore`, {
            method: 'POST', playerToken: token || undefined, body: { fileName: fname },
          });
          showToast('快照已恢复并广播至所有在线客户端！');
          loadInspectedRoom(r.roomCode, true);
        } catch (err) { showToast(err.message, true); }
      };
    });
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
      if (joined.awayDigest) showAwayDigestModal(joined.awayDigest);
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
    stopGmFastPoll();
    if (app.wsReconnectTimer) { clearTimeout(app.wsReconnectTimer); app.wsReconnectTimer = null; }
    if (app.ws) { const old = app.ws; app.ws = null; try { old.close(); } catch {} }
    app.wsConnected = false;
    app.gmRunning = false;
    app.lastGmError = '';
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
        app.gmRunning = Boolean(msg.gmRunning || msg.room?.gmRunning);
        app.gmStatusDetail = msg.room?.gmStatusDetail || app.gmStatusDetail;
        app.lastGmError = msg.room?.lastGmError || '';
        app.pendingDispatch = msg.turnBatch || (msg.room && msg.room.lastTurnBatch) || null;
        if (app.gmRunning) startGmFastPoll(); else stopGmFastPoll();
        renderPlayWorkspace();
        if (msg.awayDigest) showAwayDigestModal(msg.awayDigest);
      } else if (msg.type === 'room_updated' || msg.type === 'submission_updated') {
        if (msg.room) {
          app.room = msg.room;
          app.gmRunning = Boolean(msg.room.gmRunning);
          app.gmStatusDetail = msg.room.gmStatusDetail || app.gmStatusDetail;
          app.lastGmError = msg.room.lastGmError || '';
          if (app.gmRunning) startGmFastPoll(); else stopGmFastPoll();
        }
        renderPlayHeaderAndRoster();
        if (app.trpgTab === 'overview') renderTrpgTabContent();
      } else if (msg.type === 'state_updated') {
        if (msg.room) {
          app.room = msg.room;
          app.gmRunning = Boolean(msg.room.gmRunning);
          app.gmStatusDetail = msg.room.gmStatusDetail || app.gmStatusDetail;
          app.lastGmError = msg.room.lastGmError || '';
          if (!app.gmRunning) stopGmFastPoll();
        }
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
        if (msg.state) app.state = msg.state;
        if (msg.status === 'running') {
          app.gmStreamText = '';
          app.lastGmError = '';
          app.gmDrawerOpen = true;
          startGmFastPoll();
        } else if (msg.status === 'done') {
          app.lastGmError = '';
          app.pendingDispatch = (msg.room && msg.room.lastTurnBatch) || null;
          stopGmFastPoll();
        } else if (msg.status === 'error') {
          app.lastGmError = msg.error || msg.detail || '云端 AI 推演失败';
          app.pendingDispatch = null;
          stopGmFastPoll();
          showToast(`AI 主持人提示：${app.lastGmError}`, true);
        }
        renderPlayWorkspace();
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

  function stopGmFastPoll() {
    if (app.gmFastPollTimer) {
      clearInterval(app.gmFastPollTimer);
      app.gmFastPollTimer = null;
    }
  }

  function startGmFastPoll() {
    if (app.gmFastPollTimer || !app.activeRoomCode) return;
    let ticks = 0;
    app.gmFastPollTimer = setInterval(async () => {
      ticks += 1;
      if (!app.activeRoomCode || ticks > 90) {
        stopGmFastPoll();
        return;
      }
      try {
        const qs = !app.playerToken && app.spectatePin ? `?pin=${encodeURIComponent(app.spectatePin)}` : '';
        const snap = await apiRequest(`rooms/${encodeURIComponent(app.activeRoomCode)}${qs}`, {
          playerToken: app.playerToken || undefined,
        });
        const prevRev = Number(app.state?.revision || 0);
        const nextRev = Number(snap.state?.revision || 0);
        app.room = snap.room;
        app.state = snap.state;
        app.gmRunning = Boolean(snap.gmRunning || snap.room?.gmRunning);
        app.gmStatusDetail = snap.room?.gmStatusDetail || app.gmStatusDetail;
        app.lastGmError = snap.lastGmError || snap.room?.lastGmError || '';
        app.pendingDispatch = snap.pendingDispatch || null;
        if (!app.gmRunning || nextRev > prevRev) {
          stopGmFastPoll();
        }
        renderPlayWorkspace();
      } catch { /* ignore transient poll errors */ }
    }, 1500);
  }

  async function pollActiveRoomFallback() {
    if (!app.activeRoomCode || (app.wsConnected && !app.gmRunning)) return;
    try {
      const qs = !app.playerToken && app.spectatePin ? `?pin=${encodeURIComponent(app.spectatePin)}` : '';
      const snap = await apiRequest(`rooms/${encodeURIComponent(app.activeRoomCode)}${qs}`, {
        playerToken: app.playerToken || undefined,
      });
      app.room = snap.room;
      app.state = snap.state;
      app.gmRunning = Boolean(snap.gmRunning || snap.room?.gmRunning);
      app.gmStatusDetail = snap.room?.gmStatusDetail || app.gmStatusDetail;
      app.lastGmError = snap.lastGmError || snap.room?.lastGmError || '';
      app.pendingDispatch = snap.pendingDispatch || null;
      if (!app.gmRunning) stopGmFastPoll();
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
      app.viewMode === 'director'
        ? '🔓 导演全景视角'
        : (self ? `我是：${self.claimedActorName || self.nickname}${hostMode ? '（房主）' : ''}` : '旁观模式'),
    ].join(' · ');

    document.getElementById('play-campaign-title').textContent = camp.title || r.title || '未命名跑团';
    document.getElementById('play-room-badge').textContent = `房间 ${r.roomCode}`;

    const durBadge = document.getElementById('play-duration-badge');
    if (durBadge) {
      const dur = st.directorConfig?.duration || {};
      let durText = dur.label || r.durationLabel || '🎬 黄金剧场';
      if (dur.mode === 'short-sprint') durText = `⚡ 速通 ${dur.currentNode || 1}/${dur.targetNodes || 3}`;
      else if (dur.mode === 'endless-chapters') durText = `♾ 第 ${dur.chapterIndex || 1} 章`;
      durBadge.textContent = durText;
    }

    const gmBadge = document.getElementById('play-gm-mode-badge');
    gmBadge.textContent = r.gmMode === 'host-dsh' ? '💻 房主 DSH 主持' : '🤖 服务端 AI 主持';
    gmBadge.className = `hud-badge ${r.gmMode === 'host-dsh' ? '' : 'hud-badge--violet'}`;

    const modeBadge = document.getElementById('play-mode-badge');
    modeBadge.textContent = r.turnMode === 'instant' ? '即点即推' : '全员表态';
    modeBadge.className = `hud-badge ${r.turnMode === 'instant' ? 'hud-badge--warn' : 'hud-badge--accent'}`;
    updateWsBadge();

    document.getElementById('play-campaign-tagline').textContent = camp.tagline || '';

    const rollbackBtn = document.getElementById('btn-host-rollback');
    if (rollbackBtn) rollbackBtn.classList.toggle('hidden', !hostMode);
    const renameRoomBtn = document.getElementById('btn-host-rename-room');
    if (renameRoomBtn) renameRoomBtn.classList.toggle('hidden', !hostMode);
    const deleteRoomBtn = document.getElementById('btn-host-delete-room');
    if (deleteRoomBtn) deleteRoomBtn.classList.toggle('hidden', !hostMode);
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

  async function openScoreboardModal(roomCode, tokenOverride) {
    const code = roomCode || app.activeRoomCode;
    if (!code) return;
    try {
      const res = await apiRequest(`rooms/${encodeURIComponent(code)}/scoreboard`, {
        method: 'POST',
        playerToken: tokenOverride || app.playerToken || undefined,
        body: { persist: true },
      });
      const sb = res.scoreboard || {};
      const rankings = Array.isArray(sb.rankings) ? sb.rankings : [];
      openModal(`🏆 综合战绩与速通积分榜 · ${code}`, `
        <div class="hud-banner" style="margin-top:0;margin-bottom:12px;">
          ${esc(sb.summaryText || '按剩余金币、健康存活率、等级技能、线索奇物与节点进度综合计分！')}
        </div>
        ${rankings.length ? rankings.map((row) => `
          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px 12px;border:1px solid var(--border-l1);border-radius:8px;margin-bottom:8px;">
            <div>
              <div style="font-size:15px;font-weight:700;">
                ${esc(row.medal || `#${row.rank}`)} 第 ${esc(row.rank)} 名 · ${esc(row.name)}
                ${row.playerNickname ? `<span style="font-size:12px;color:var(--text-secondary);">(${esc(row.playerNickname)})</span>` : ''}
                <span class="hud-badge hud-badge--warn">${esc(row.grade || 'A')}</span>
                ${row.titleBadge ? `<span class="hud-badge hud-badge--violet">${esc(row.titleBadge)}</span>` : ''}
              </div>
              <div style="font-size:12px;color:var(--text-secondary);margin-top:3px;">
                金币 +${esc(row.breakdown?.goldScore ?? 0)} · 生命 +${esc(row.breakdown?.hpScore ?? 0)} · 等级技能 +${esc(row.breakdown?.levelSkillScore ?? 0)} · 线索战利品 +${esc(row.breakdown?.lootClueScore ?? 0)} · 进度加成 +${esc(row.breakdown?.stageBonus ?? 0)}
              </div>
            </div>
            <div class="mono" style="font-size:20px;font-weight:800;color:var(--cyan-bright);">${esc(row.totalScore)}</div>
          </div>
        `).join('') : '<div class="empty-box"><p class="empty-title">暂无参战角色计分数据</p></div>'}
      `);
    } catch (err) {
      showToast(err.message, true);
    }
  }

  const openScoreboardBtn = document.getElementById('btn-open-scoreboard');
  if (openScoreboardBtn) {
    openScoreboardBtn.addEventListener('click', () => openScoreboardModal(app.activeRoomCode, app.playerToken));
  }

  const hostRollbackBtn = document.getElementById('btn-host-rollback');
  if (hostRollbackBtn) {
    hostRollbackBtn.addEventListener('click', async () => {
      if (!app.activeRoomCode) return;
      try {
        const res = await apiRequest(`rooms/${app.activeRoomCode}/scene-manage`, {
          method: 'POST', playerToken: app.playerToken, body: { action: 'rollback-scene' },
        });
        app.room = res.room;
        app.state = res.state;
        showToast(`⏪ 已撤回至上一幕：${res.restoredSceneTitle || '先前场景'}`);
        renderPlayWorkspace();
      } catch (err) { showToast(err.message, true); }
    });
  }

  const hostRenameRoomBtn = document.getElementById('btn-host-rename-room');
  if (hostRenameRoomBtn) {
    hostRenameRoomBtn.addEventListener('click', () => {
      if (!app.activeRoomCode || !app.state) return;
      const camp = app.state.campaign || {};
      openModal(`✏️ 重命名跑团 · ${app.activeRoomCode}`, `
        <form id="modal-rename-room-form">
          <div class="form-field">
            <label>跑团标题 *</label>
            <input type="text" class="hud-input" name="title" value="${esc(camp.title || app.room?.title || '')}" maxlength="80" required />
          </div>
          <div class="form-grid-2">
            <div class="form-field">
              <label>当前卷次 / 话数</label>
              <input type="text" class="hud-input" name="episode" value="${esc(camp.episode || '')}" maxlength="80" />
            </div>
            <div class="form-field">
              <label>规则版本</label>
              <input type="text" class="hud-input" name="edition" value="${esc(camp.edition || '')}" maxlength="80" />
            </div>
          </div>
          <div class="form-field">
            <label>副标题 / 简介</label>
            <input type="text" class="hud-input" name="tagline" value="${esc(camp.tagline || '')}" maxlength="300" />
          </div>
          <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px;">
            <button type="button" class="btn btn-ghost" id="btn-rn-cancel">取消</button>
            <button type="submit" class="btn btn-primary">保存新标题</button>
          </div>
        </form>
      `, (box) => {
        box.querySelector('#btn-rn-cancel').onclick = closeModal;
        box.querySelector('#modal-rename-room-form').onsubmit = async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          try {
            const res = await apiRequest(`rooms/${app.activeRoomCode}/rename`, {
              method: 'POST',
              playerToken: app.playerToken,
              body: {
                title: String(fd.get('title') || '').trim(),
                episode: String(fd.get('episode') || '').trim(),
                edition: String(fd.get('edition') || '').trim(),
                tagline: String(fd.get('tagline') || '').trim(),
              },
            });
            app.room = res.room;
            app.state = res.state;
            closeModal();
            showToast(`已重命名为《${res.title}》`);
            renderPlayWorkspace();
            refreshServerOverview();
          } catch (err) { showToast(err.message, true); }
        };
      });
    });
  }

  const hostDeleteRoomBtn = document.getElementById('btn-host-delete-room');
  if (hostDeleteRoomBtn) {
    hostDeleteRoomBtn.addEventListener('click', async () => {
      if (!app.activeRoomCode) return;
      if (!window.confirm(`确定彻底删除并关闭当前跑团房间 ${app.activeRoomCode} 吗？`)) return;
      try {
        await apiRequest(`rooms/${app.activeRoomCode}`, {
          method: 'DELETE', playerToken: app.playerToken,
        });
        showToast(`已删除房间 ${app.activeRoomCode}`);
        disconnectActiveRoom(true);
        await refreshServerOverview();
        setMode('library');
      } catch (err) { showToast(err.message, true); }
    });
  }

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
    const mapStats = st._catalogMeta?.worldMapOverview?.explorationStats;
    const npcCount = Array.isArray(st.npcs) ? st.npcs.length : 0;
    const labels = {
      overview: st.pendingRoll ? '🎲 总览(待掷骰!)' : '总览与检定',
      map: mapStats ? `🗺 世界地图 (${mapStats.unlockedCount}/${mapStats.totalCount})` : '🗺 世界地图',
      player: sp > 0 ? `我的角色卡与验真 (+${sp}点)` : '我的角色卡与验真',
      party: `同队与底牌档案 (${Array.isArray(st.party) ? st.party.length : 0})`,
      npcs: `🧑‍🤝‍🧑 NPC 看板 (${npcCount})`,
      shop: `${app.viewMode === 'director' ? '全员商店' : '我的专属商店'} (${st.economy?.balance ?? 0}${st.economy?.currencySymbol || 'G'})`,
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
    const width = hasMax ? pct(val, max) : (Number(val) > 0 ? 100 : 0);
    let resolvedTone = toneClass;
    const lbl = String(label || '');
    if (resolvedTone === 'is-hp' || /生命|气血|hp/i.test(lbl)) {
      resolvedTone = width <= 30 ? 'is-hp-low' : (width <= 60 ? 'is-hp-mid' : 'is-hp');
    } else if (!resolvedTone) {
      if (/精力|体力|耐力|stamina/i.test(lbl)) resolvedTone = 'is-stamina';
      else if (/剑谱|页数|进度|经验|gold/i.test(lbl)) resolvedTone = 'is-gold';
      else if (/好感|心动/i.test(lbl)) resolvedTone = 'is-pink';
      else resolvedTone = 'is-qi';
    }
    const emptyCls = width <= 0 ? ' is-empty' : '';
    return `
      <div class="meter-box">
        <div class="meter-top">
          <span>${esc(label)}</span>
          <span class="mono">${esc(val)}${hasMax ? ` / ${esc(max)}` : ''}</span>
        </div>
        <div class="meter-track">
          <div class="meter-fill ${resolvedTone}${emptyCls}" style="width:${width}%;"></div>
        </div>
      </div>
    `;
  }

  async function runPlayerAction(action, payload = {}, okMsg = '') {
    if (!app.activeRoomCode) return null;
    const activeBtn = document.activeElement && document.activeElement.tagName === 'BUTTON' ? document.activeElement : null;
    if (activeBtn) activeBtn.setAttribute('data-busy', 'true');
    try {
      const res = await apiRequest(`rooms/${app.activeRoomCode}/player-action`, {
        method: 'POST',
        playerToken: app.playerToken || undefined,
        body: { action, ...payload },
      });
      app.room = res.room;
      app.state = res.state;
      showToast(okMsg || (res.result && res.result.summary) || `操作已完成 (${action})`);
      flashButtonOk(activeBtn);
      renderPlayWorkspace();
      return res;
    } catch (err) {
      showToast(err.message, true);
      return null;
    } finally {
      if (activeBtn) activeBtn.removeAttribute('data-busy');
    }
  }

  function renderTrpgTabContent() {
    const panel = document.getElementById('trpg-tab-panel');
    if (!app.state || !app.room) { panel.innerHTML = ''; return; }
    const st = app.state;
    const r = app.room;

    switch (app.trpgTab) {
      case 'overview': renderOverviewTab(panel, st, r); break;
      case 'map': renderWorldMapTab(panel, st, r); break;
      case 'player': renderPlayerAndSkillsTab(panel, st, r); break;
      case 'party': renderPartyDossiersTab(panel, st, r); break;
      case 'npcs': renderNpcsTab(panel, st, r); break;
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

    // Inline Visual Manual Dice / Poker-Hand Duel Roller Stage
    const pending = st.pendingRoll;
    const showRoller = Boolean(pending || app.manualRollerOpen || app.lastRolledResult);
    let rollerHtml = '';
    if (showRoller) {
      const abilityHand = st.randomizers?.decks?.ability?.hand || [];
      const activePartners = (st.party || []).filter((m) => m && m.lifeStatus === 'active' && m.faction !== 'hostile');
      const shownRoll = !pending ? (app.lastRolledResult || st.lastManualRoll) : null;
      const activeMethod = pending?.checkMethod || app.rollCheckMethod || 'dice';
      const activePhase = pending?.checkPhase || app.rollCheckPhase || 'pre_action';
      const cubeTone = shownRoll
        ? (shownRoll.success ? 'crit-ok' : 'crit-bad')
        : (app.diceTumbling ? 'tumbling' : '');
      const cubeVal = app.diceTumbling
        ? app.diceDisplayValue
        : (shownRoll ? (shownRoll.checkMethod === 'poker_duel' ? '♠' : String(shownRoll.total)) : (activeMethod === 'poker_duel' ? '♠' : '?'));

      rollerHtml = `
        <section class="manual-roll-stage">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <div>
              <div class="kicker" style="color:var(--warn);">INLINE VISUAL CHECK · 现场手动检定台（支持常规掷骰 & 扑克比手牌）</div>
              <h3 style="margin:3px 0 0;font-size:16px;">
                ${pending
                  ? `🎯 待检定：${esc(pending.actor)} · 「${esc(pending.label)}」 (目标 DC ${esc(pending.dc)})`
                  : (shownRoll ? `🎲 检定揭晓：${esc(shownRoll.actor)} · 「${esc(shownRoll.label)}」` : '🎲 发起自由手动检定（仅在关键时刻使用）')
                }
              </h3>
            </div>
            <div style="display:flex;gap:5px;flex-wrap:wrap;">
              <select class="hud-select" id="roll-check-phase-sel" style="width:138px;">
                <option value="pre_action" ${activePhase === 'pre_action' ? 'selected' : ''}>⏱ 对话/行动前先置</option>
                <option value="mid_exchange" ${activePhase === 'mid_exchange' ? 'selected' : ''}>⚔ 交锋对抗中即时</option>
                <option value="post_consequence" ${activePhase === 'post_consequence' ? 'selected' : ''}>📜 行动/对话后结算</option>
              </select>
              <select class="hud-select" id="roll-check-method-sel" style="width:138px;">
                <option value="dice" ${activeMethod !== 'poker_duel' ? 'selected' : ''}>🎲 常规掷骰 (${esc((pending?.diceSystem || rollCfg.diceSystem || 'd20').toUpperCase())})</option>
                <option value="poker_duel" ${activeMethod === 'poker_duel' ? 'selected' : ''}>♠ 扑克比手牌对决</option>
              </select>
            </div>
          </div>

          ${pending && (pending.stakesSuccess || pending.stakesFail) ? `
            <div style="margin-top:8px;font-size:12.5px;color:var(--text-secondary);">
              ${pending.stakesSuccess ? `✅ 成功预期：${esc(pending.stakesSuccess)}　` : ''}
              ${pending.stakesFail ? `⚠️ 失败风险：${esc(pending.stakesFail)}` : ''}
            </div>
          ` : ''}

          ${!pending && !shownRoll ? `
            <div class="form-grid-2" style="margin-top:8px;">
              <input type="text" class="hud-input" id="adhoc-roll-label" placeholder="检定行动名（如：潜行撬锁 / 赌桌梭哈 / 洞察微表情）" value="${activeMethod === 'poker_duel' ? '扑克比手牌对决' : '现场行动检定'}" />
              <input type="number" class="hud-input mono" id="adhoc-roll-dc" placeholder="目标 DC" value="${esc(rollCfg.baseDc || 12)}" min="2" max="40" />
            </div>
          ` : ''}

          <div class="form-grid-2" style="margin-top:8px;">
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
              ${shownRoll && shownRoll.pokerDuel ? `
                <div style="margin-bottom:6px;font-size:12.5px;">
                  <div><strong>我方手牌 (${esc(shownRoll.pokerDuel.playerRank?.label || '')})：</strong>${(shownRoll.pokerDuel.playerHand || []).map((c) => `<span class="hud-badge mono">${esc(c.label || `${c.suit || ''}${c.rank || ''}`)}</span>`).join(' ')}</div>
                  <div style="margin-top:4px;"><strong>对手手牌 (${esc(shownRoll.pokerDuel.opponentRank?.label || '')})：</strong>${(shownRoll.pokerDuel.opponentHand || []).map((c) => `<span class="hud-badge mono">${esc(c.label || `${c.suit || ''}${c.rank || ''}`)}</span>`).join(' ')}</div>
                </div>
              ` : ''}

              ${shownRoll ? `
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                  <span class="hud-badge ${shownRoll.success ? 'hud-badge--good' : 'hud-badge--bad'}" style="font-size:13px;padding:3px 10px;">
                    【${esc(shownRoll.outcomeLabel)}】 ${shownRoll.checkMethod === 'poker_duel' ? '' : `总值 ${esc(shownRoll.total)} vs DC ${esc(shownRoll.dc)}`}
                  </span>
                  <span class="mono" style="font-size:12px;color:var(--cyan-bright);">${esc(shownRoll.formulaText || shownRoll.detail)}</span>
                </div>
                ${Array.isArray(shownRoll.breakdown) && shownRoll.breakdown.length ? `
                  <div class="breakdown-chips">
                    ${shownRoll.breakdown.map((b) => `<span class="hud-badge mono">${esc(b.label)}: ${b.value >= 0 ? `+${b.value}` : b.value}</span>`).join('')}
                  </div>
                ` : ''}
              ` : ''}

              <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px;">
                <button type="button" class="btn btn-gold" id="btn-execute-visual-roll" ${app.diceTumbling ? 'disabled' : ''}>
                  ${activeMethod === 'poker_duel' ? '♠ 立即发牌比手牌！' : (pending ? '🎲 亲手掷骰！' : '🎲 立即投掷新检定')}
                </button>
                ${shownRoll && shownRoll.checkMethod !== 'poker_duel' && fateCur > 0 ? `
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

    // Squad Topology / Split Banner (`📍 当前分队 / 阵营对峙编组`)
    const topo = st.squadTopology;
    const squadBannerHtml = topo && topo.mode && topo.mode !== 'united' && Array.isArray(topo.groups) && topo.groups.length
      ? `
        <div class="hud-banner hud-banner--warn" style="margin-top:0;">
          <div class="kicker" style="margin-bottom:4px;">📍 SQUAD TOPOLOGY · ${topo.mode === 'faction-standoff' ? '突发阵营对峙！' : '队伍临时分头行动'} ${topo.reason ? `（${esc(topo.reason)}）` : ''}</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            ${topo.groups.map((g) => `
              <div style="padding:5px 9px;border:1px solid var(--border-l1);border-radius:6px;font-size:12px;">
                <strong>${esc(g.name || g.id)}</strong> <span class="hud-badge">${esc(g.location || '未知区域')}</span>
                <span class="hud-badge ${g.alignment === 'hostile' ? 'hud-badge--bad' : g.alignment === 'rival' ? 'hud-badge--warn' : 'hud-badge--good'}">${esc(g.alignment || 'ally')}</span>
                <div style="color:var(--text-secondary);margin-top:2px;">成员：${esc((g.memberIds || []).join('、'))}</div>
              </div>
            `).join('')}
          </div>
        </div>
      `
      : '';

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

    // Multi-POV Parallel Offscreen Narratives (`📡 平行视角旁白 · 此时另一边……`)
    const offscreenList = (Array.isArray(scene.offscreenNarratives) && scene.offscreenNarratives.length)
      ? scene.offscreenNarratives
      : (Array.isArray(st.worldMap?.lastOffscreenNarratives) ? st.worldMap.lastOffscreenNarratives : []);
    const offscreenHtml = offscreenList.length
      ? `
        <div class="party-beats-wrap" style="border-color:rgba(56,189,248,0.35);">
          <div class="kicker" style="color:var(--cyan-bright);">📡 MULTI-POV PARALLEL NARRATIVE · 平行视角旁白（此时另一边……）</div>
          <div class="party-beats-grid">
            ${offscreenList.map((o) => `
              <div class="party-beat-card">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
                  <strong style="color:var(--cyan-bright);">📍 ${esc(o.locationName || o.locationId || '别处')}</strong>
                  ${o.activityTag ? `<span class="hud-badge">${esc(o.activityTag)}</span>` : ''}
                </div>
                ${Array.isArray(o.actorNames) && o.actorNames.length ? `<div style="font-size:11.5px;color:#f9a8d4;margin-top:3px;">在场：${esc(o.actorNames.join('、'))}</div>` : ''}
                <div style="font-size:12.5px;color:var(--text-primary);margin-top:4px;">${esc(o.narration || '')}</div>
                ${o.clueOrImpact ? `<div style="font-size:11.5px;color:var(--warn);margin-top:4px;">🔎 ${esc(o.clueOrImpact)}</div>` : ''}
              </div>
            `).join('')}
          </div>
        </div>
      `
      : '';

    const mySubmission = self && r.currentRound && Array.isArray(r.currentRound.submissions)
      ? r.currentRound.submissions.find((s) => s.clientId === self.clientId)
      : null;
    const activeGmError = app.lastGmError || r.lastGmError || '';
    const isGmBusy = Boolean(app.gmRunning || r.gmRunning);
    const roundDispatched = Boolean(st.pendingChoice || app.pendingDispatch);
    const locked = app.submittingChoice || isGmBusy || (roundDispatched && !activeGmError && r.turnMode !== 'instant');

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
        ${squadBannerHtml}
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
          ${offscreenHtml}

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

            ${isGmBusy ? `
              <div class="hud-banner hud-banner--warn" style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
                <div>
                  <strong>⏳ 云端 AI 正在推演下一回合…</strong>
                  <span style="margin-left:6px;">${esc(app.gmStatusDetail || r.gmStatusDetail || '正在调度世界引擎并生成下一幕剧情，请稍候（约 10–25 秒）…')}</span>
                </div>
                <button type="button" class="btn btn-sm btn-ghost" id="btn-overview-show-stream">查看实况流</button>
              </div>
            ` : ''}

            ${!isGmBusy && activeGmError ? `
              <div class="hud-banner hud-banner--bad" style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;border-color:rgba(248,113,113,0.55);background:rgba(127,29,29,0.28);color:#fecaca;">
                <div>
                  <strong>❌ 云端推演失败：</strong>
                  <span>${esc(activeGmError)}</span>
                </div>
                <button type="button" class="btn btn-sm btn-primary" id="btn-overview-retry-gm">🔄 立即重试推演</button>
              </div>
            ` : ''}

            ${!isGmBusy && !activeGmError && roundDispatched ? `
              <div class="hud-banner hud-banner--warn" style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
                <div>
                  <strong>本拍行动已汇总派发！</strong>
                  <span>等待 AI 主持人更新下一幕场景…</span>
                </div>
                <button type="button" class="btn btn-sm btn-primary" id="btn-overview-retry-gm">🤖 立即唤醒云端 AI 推演</button>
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

    const phaseSel = panel.querySelector('#roll-check-phase-sel');
    if (phaseSel) phaseSel.onchange = () => { app.rollCheckPhase = phaseSel.value; };
    const methodSel = panel.querySelector('#roll-check-method-sel');
    if (methodSel) {
      methodSel.onchange = () => {
        app.rollCheckMethod = methodSel.value;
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
    const showStreamBtn = panel.querySelector('#btn-overview-show-stream');
    if (showStreamBtn) {
      showStreamBtn.onclick = () => {
        app.gmDrawerOpen = true;
        renderGmTheatreDrawer();
      };
    }
    const retryGmBtn = panel.querySelector('#btn-overview-retry-gm');
    if (retryGmBtn) {
      retryGmBtn.onclick = async () => {
        if (!app.activeRoomCode) return;
        app.gmRunning = true;
        app.lastGmError = '';
        app.gmStatusDetail = '⏳ 正在重新唤醒云端 AI 推演下一回合…';
        startGmFastPoll();
        renderPlayWorkspace();
        try {
          const gmRes = await apiRequest(`rooms/${app.activeRoomCode}/gm-turn`, {
            method: 'POST',
            playerToken: app.playerToken || undefined,
            body: {},
          });
          if (gmRes.room) app.room = gmRes.room;
          if (gmRes.state) app.state = gmRes.state;
          app.gmRunning = false;
          app.lastGmError = '';
          stopGmFastPoll();
          showToast('下一回合已推演完成！');
          renderPlayWorkspace();
        } catch (err) {
          app.gmRunning = false;
          app.lastGmError = err.message || '云端 AI 推演失败';
          stopGmFastPoll();
          showToast(app.lastGmError, true);
          renderPlayWorkspace();
        }
      };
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
    const phaseSel = panel.querySelector('#roll-check-phase-sel');
    const methodSel = panel.querySelector('#roll-check-method-sel');

    const payload = {
      reroll: Boolean(isReroll),
      checkPhase: phaseSel ? phaseSel.value : app.rollCheckPhase,
      checkMethod: methodSel ? methodSel.value : app.rollCheckMethod,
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
    app.lastGmError = '';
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
        if (res.gmTriggered || res.gmRunning) {
          app.gmRunning = true;
          app.gmStatusDetail = res.room?.gmStatusDetail || '⏳ 云端 AI 正在推演下一回合…';
          startGmFastPoll();
          showToast('⏳ 行动已提交，云端 AI 正在推演下一回合…');
        } else if (res.gmSkipReason === 'llm_not_configured') {
          showToast('行动已提交，但服务端尚未配置大模型密钥，请点击顶部「⚙ 模型配置」配置后再点重试！', true);
        } else {
          showToast('行动已派发，等待 AI 主持人推进下一幕！');
        }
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

  /* ---- Tab 1.5: 🗺 Text World Atlas Dashboard & Per-Location Actions ------ */

  async function runMapAction(subAction, payload = {}, okMsg = '') {
    if (!app.activeRoomCode) return null;
    const activeBtn = document.activeElement && document.activeElement.tagName === 'BUTTON' ? document.activeElement : null;
    if (activeBtn) activeBtn.setAttribute('data-busy', 'true');
    try {
      const res = await apiRequest(`rooms/${app.activeRoomCode}/map`, {
        method: 'POST',
        playerToken: app.playerToken || undefined,
        body: { subAction, ...payload },
      });
      app.room = res.room;
      app.state = res.state;
      showToast(okMsg || res.summary || `地图操作完成 (${subAction})`);
      flashButtonOk(activeBtn);
      renderPlayWorkspace();
      return res;
    } catch (err) {
      showToast(err.message, true);
      return null;
    } finally {
      if (activeBtn) activeBtn.removeAttribute('data-busy');
    }
  }

  function openDungeonInviteModal(destLoc, st) {
    const party = Array.isArray(st.party) ? st.party.filter((m) => m && m.lifeStatus === 'active') : [];
    if (!party.length) {
      showToast('当前没有可邀约的在场同伴', true);
      return;
    }
    const danger = destLoc.dangerStars || 2;
    openModal(`🤝 邀约同伴同去副本 · ${destLoc.name} (${'★'.repeat(Math.max(1, danger))})`, `
      <form id="dungeon-invite-form">
        <p style="margin-top:0;font-size:12.5px;color:var(--text-secondary);">
          根据好感度、信赖默契、主角霸气威望或分红报酬进行邀约判定！若对方持有<strong>【💞 生死相依】</strong>或<strong>【过命之交】</strong>词条则直接无条件秒答应！
        </p>
        <div class="form-grid-2">
          <div class="form-field">
            <label>邀请哪位同伴</label>
            <select class="hud-select" name="targetActorId">
              ${party.map((m) => `<option value="${esc(m.id)}">${esc(m.name)} (${esc(m.publicRole || m.role || '同伴')})</option>`).join('')}
            </select>
          </div>
          <div class="form-field">
            <label>邀约说服方式</label>
            <select class="hud-select" name="approach">
              <option value="affinity">💕 凭好感与心动邀约</option>
              <option value="trust">🤝 凭信赖与默契托付</option>
              <option value="aura">⚡ 凭主角霸气/威望/口才</option>
              <option value="reward">💰 许诺战利品分红重酬</option>
            </select>
          </div>
        </div>
        <div class="form-grid-2">
          <div class="form-field">
            <label>额外出价报酬（仅分红方式生效）</label>
            <input type="number" class="hud-input mono" name="goldOffer" value="30" min="0" />
          </div>
          <div class="form-field">
            <label>你的邀约台词（可选）</label>
            <input type="text" class="hud-input" name="customPitch" placeholder="例如：这趟险地我想和你并肩同行" />
          </div>
        </div>
        <div id="invite-result-box" class="hidden" style="margin:8px 0;"></div>
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:10px;">
          <button type="button" class="btn btn-ghost" id="btn-inv-close">关闭</button>
          <button type="submit" class="btn btn-gold">🎲 发出副本组队邀约</button>
        </div>
      </form>
    `, (box) => {
      box.querySelector('#btn-inv-close').onclick = closeModal;
      const outBox = box.querySelector('#invite-result-box');
      box.querySelector('#dungeon-invite-form').onsubmit = async (e) => {
        e.preventDefault();
        const fd = new FormData(e.target);
        const res = await runMapAction('invite_dungeon', {
          destinationId: destLoc.id,
          targetActorId: String(fd.get('targetActorId') || ''),
          approach: String(fd.get('approach') || 'affinity'),
          goldOffer: Number(fd.get('goldOffer')) || 0,
          customPitch: String(fd.get('customPitch') || '').trim(),
        });
        if (!res || !res.result) return;
        const r = res.result;
        outBox.classList.remove('hidden');
        outBox.innerHTML = `
          <div class="hud-banner ${r.accepted ? 'hud-banner--good' : 'hud-banner--warn'}" style="margin:0;">
            <strong>${r.autoAccepted ? '💞 羁绊誓约 · 无条件答应同行！' : (r.accepted ? `✅ 邀约成功！(总值 ${esc(r.total)} vs DC ${esc(r.dc)})` : `⚠️ 暂时婉拒 (总值 ${esc(r.total)} vs DC ${esc(r.dc)})`)}</strong>
            <div style="margin-top:4px;font-size:12.5px;">${esc(r.responseLine || r.summary || '')}</div>
          </div>
        `;
      };
    });
  }

  function renderWorldMapTab(panel, st) {
    const ov = st._catalogMeta?.worldMapOverview;
    if (!ov) {
      panel.innerHTML = `<div class="hud-card trpg-card empty-box"><p class="empty-title">世界地图尚未初始化</p></div>`;
      return;
    }
    const stats = ov.explorationStats || { unlockedCount: 0, rumoredCount: 0, hiddenCount: 0, totalCount: 0, percent: 0 };
    const unlocked = Array.isArray(ov.unlockedLocations) ? ov.unlockedLocations : [];
    const rumored = Array.isArray(ov.rumoredLocations) ? ov.rumoredLocations : [];
    const realms = Array.isArray(ov.realms) ? ov.realms : [];
    const exp = ov.activeExpedition;

    if (!app.selectedMapLocationId || !unlocked.some((l) => l.id === app.selectedMapLocationId)) {
      app.selectedMapLocationId = ov.currentLocationId || (unlocked[0]?.id || '');
    }
    const selectedLoc = unlocked.find((l) => l.id === app.selectedMapLocationId) || ov.currentLocation || unlocked[0] || null;

    const zoneLabels = {
      home: '🏠 居住地',
      daily: '☕ 日常场所',
      hub: '🏛 核心枢纽',
      dungeon: '⚔ 副本禁区',
      secret: '🔮 隐秘秘境',
    };

    const showRumored = app.mapZoneFilter === 'rumored';
    const visibleUnlocked = unlocked.filter((l) => {
      if (ov.mapTopology === 'multi-realm' && ov.currentRealmId && l.realmId && l.realmId !== ov.currentRealmId) return false;
      if (app.mapZoneFilter === 'all' || app.mapZoneFilter === 'rumored') return true;
      return l.zoneType === app.mapZoneFilter;
    });

    const realmsBarHtml = ov.mapTopology === 'multi-realm' && realms.length > 1
      ? `
        <div class="chip-bar" style="margin-bottom:8px;">
          <span class="kicker" style="align-self:center;">🌌 跨位面穿梭：</span>
          ${realms.map((rm) => `
            <button type="button" class="filter-chip${ov.currentRealmId === rm.id ? ' active' : ''}"
              data-map-realm="${esc(rm.id)}" ${rm.unlocked === false ? 'disabled' : ''}>
              ${rm.unlocked === false ? '🔒 ' : ''}${esc(rm.name)} ${rm.badge ? `(${esc(rm.badge)})` : ''}
            </button>
          `).join('')}
        </div>
      `
      : '';

    const expeditionBannerHtml = exp && exp.destinationId
      ? `
        <div class="hud-banner hud-banner--warn" style="margin-top:0;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <div>
              <strong>⚔ 当前远征小队（目标：${esc(exp.destinationName || exp.destinationId)} · ${'★'.repeat(Math.max(1, exp.dangerStars || 1))}）</strong>
              <span style="font-size:12px;margin-left:6px;">状态：${esc(exp.status || 'assembling')} · 队员：${esc((exp.squadIds || []).join('、'))}</span>
            </div>
            <div style="display:flex;gap:6px;">
              ${exp.status !== 'in_dungeon'
                ? `<button type="button" class="btn btn-sm btn-gold" id="btn-map-enter-dungeon" data-dest="${esc(exp.destinationId)}">⚔ 率队进入副本</button>`
                : `<button type="button" class="btn btn-sm btn-primary" id="btn-map-return-base">🏠 撤离返回据点</button>`
              }
            </div>
          </div>
        </div>
      `
      : '';

    const detailHtml = selectedLoc
      ? (() => {
          const hereActors = (ov.actorWhereabouts || []).filter((w) => w.locationId === selectedLoc.id);
          const isHere = ov.currentLocationId === selectedLoc.id;
          const actions = Array.isArray(selectedLoc.actions) ? selectedLoc.actions : [];
          return `
            <section class="hud-card trpg-card" style="border-color:rgba(88,189,230,0.45);">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
                <div>
                  <span class="kicker">LOCATION DETAIL · 已解锁地点深度操作台</span>
                  <h3 style="margin:3px 0 0;font-size:17px;">
                    ${isHere ? '📍 ' : ''}${esc(selectedLoc.name)}
                    <span class="hud-badge hud-badge--accent">${esc(zoneLabels[selectedLoc.zoneType] || selectedLoc.zoneType)}</span>
                    ${selectedLoc.region ? `<span class="hud-badge">${esc(selectedLoc.region)}</span>` : ''}
                    ${selectedLoc.dangerStars > 0 ? `<span class="hud-badge hud-badge--bad">${'★'.repeat(selectedLoc.dangerStars)}</span>` : '<span class="hud-badge hud-badge--good">安全区</span>'}
                  </h3>
                </div>
                <div style="display:flex;gap:6px;flex-wrap:wrap;">
                  ${!isHere ? `<button type="button" class="btn btn-sm btn-primary" id="btn-loc-travel" data-loc-id="${esc(selectedLoc.id)}">🚶 前往此地 (${esc(selectedLoc.travelTimeLabel || '片刻')})</button>` : '<span class="hud-badge hud-badge--good">你正身处此处</span>'}
                  ${selectedLoc.zoneType === 'dungeon' || selectedLoc.dangerStars >= 2 ? `<button type="button" class="btn btn-sm btn-gold" id="btn-loc-invite-dungeon">🤝 邀约同伴同去副本</button>` : ''}
                  ${selectedLoc.zoneType === 'home' ? `<button type="button" class="btn btn-sm" id="btn-loc-rest-home">🛌 在此居住休整</button>` : ''}
                </div>
              </div>
              <p style="margin:8px 0 6px;line-height:1.6;">${esc(selectedLoc.description || '')}</p>
              ${selectedLoc.atmosphere ? `<div style="font-size:12px;color:var(--text-secondary);margin-bottom:6px;">风物氛围：${esc(selectedLoc.atmosphere)}</div>` : ''}
              <div style="font-size:12px;margin-bottom:8px;">
                <strong>当前在场人物：</strong>
                ${hereActors.length ? hereActors.map((a) => `<span class="hud-badge hud-badge--violet">${esc(a.name)}</span>`).join(' ') : '<span style="color:var(--text-muted);">此刻四下静谧无人</span>'}
              </div>
              ${actions.length ? `
                <div class="kicker" style="margin:6px 0 6px;">LOCATION ACTIONS · 地点专属深度操作</div>
                <div class="shop-grid">
                  ${actions.map((act) => `
                    <div class="shop-item-card">
                      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                        <strong>${esc(act.label)}</strong>
                        ${act.timeCost ? `<span class="hud-badge">${esc(act.timeCost)}</span>` : ''}
                      </div>
                      <div style="font-size:11.5px;color:var(--text-secondary);margin:4px 0 8px;">${esc(act.desc || '')}</div>
                      <button type="button" class="btn btn-sm btn-primary" data-loc-act="${esc(act.id)}" data-loc-id="${esc(selectedLoc.id)}">执行此互动</button>
                    </div>
                  `).join('')}
                </div>
              ` : ''}
            </section>
          `;
        })()
      : '';

    panel.innerHTML = `
      <div class="trpg-stack">
        ${expeditionBannerHtml}
        <section class="hud-card trpg-card">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
            <div>
              <div class="kicker">TEXT WORLD ATLAS · 已解锁地图看板（${ov.mapTopology === 'multi-realm' ? '多维跨位面穿梭' : '非线性迷雾大世界'}）</div>
              <h3 style="margin:3px 0 0;">
                当前位于：<span style="color:var(--cyan-bright);">${esc(ov.currentLocation?.name || '未知地点')}</span>
                <span class="hud-badge hud-badge--good" style="margin-left:6px;">已探索迷雾 ${stats.unlockedCount}/${stats.totalCount} (${stats.percent}%)</span>
                ${stats.hiddenCount > 0 ? `<span class="hud-badge">⬛ 深层迷雾 ${stats.hiddenCount} 处</span>` : ''}
              </h3>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button type="button" class="btn btn-sm btn-primary" id="btn-map-explore">🔍 实地探索驱散迷雾</button>
              <button type="button" class="btn btn-sm" id="btn-map-rest-home">🏠 回家休整回血</button>
              <button type="button" class="btn btn-sm btn-ghost" id="btn-map-sim-offscreen">📡 推演另一边同伴动向</button>
            </div>
          </div>

          ${renderMeter('世界迷雾探索进度', stats.unlockedCount, stats.totalCount, '')}
          ${realmsBarHtml}

          <div class="chip-bar" style="margin-top:8px;">
            <button type="button" class="filter-chip${app.mapZoneFilter === 'all' ? ' active' : ''}" data-map-zone="all">全部已解锁 (${unlocked.length})</button>
            <button type="button" class="filter-chip${app.mapZoneFilter === 'home' ? ' active' : ''}" data-map-zone="home">🏠 居住地</button>
            <button type="button" class="filter-chip${app.mapZoneFilter === 'daily' ? ' active' : ''}" data-map-zone="daily">☕ 日常场所</button>
            <button type="button" class="filter-chip${app.mapZoneFilter === 'hub' ? ' active' : ''}" data-map-zone="hub">🏛 核心枢纽</button>
            <button type="button" class="filter-chip${app.mapZoneFilter === 'dungeon' ? ' active' : ''}" data-map-zone="dungeon">⚔ 副本禁区</button>
            <button type="button" class="filter-chip${app.mapZoneFilter === 'rumored' ? ' active' : ''}" data-map-zone="rumored">🌫 迷雾传闻 (${rumored.length})</button>
          </div>

          ${showRumored ? `
            <div class="shop-grid">
              ${rumored.length ? rumored.map((rm) => `
                <div class="shop-item-card" style="border-style:dashed;">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:5px;">
                    <strong>🌫 ${esc(rm.name)}</strong>
                    <span class="hud-badge hud-badge--warn">传闻迷雾</span>
                  </div>
                  <div style="font-size:12px;color:var(--text-secondary);margin:5px 0 8px;">${esc(rm.rumorText || '坊间流传的模糊地标，需查探或前往驱散迷雾。')}</div>
                  <button type="button" class="btn btn-sm btn-primary" data-map-unlock="${esc(rm.id)}">🌫 查探并驱散迷雾</button>
                </div>
              `).join('') : '<div style="font-size:12px;color:var(--text-muted);">当前视野内暂无待解锁的传闻地标，试试「🔍 实地探索驱散迷雾」发现新区域！</div>'}
            </div>
          ` : `
            <div class="shop-grid">
              ${visibleUnlocked.map((loc) => {
                const isCur = ov.currentLocationId === loc.id;
                const isSel = selectedLoc && selectedLoc.id === loc.id;
                const who = (ov.actorWhereabouts || []).filter((w) => w.locationId === loc.id);
                return `
                  <div class="shop-item-card" data-select-loc="${esc(loc.id)}" style="cursor:pointer;${isSel ? 'border-color:var(--cyan-bright);box-shadow:0 0 0 1px rgba(88,189,230,0.4);' : ''}">
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:5px;">
                      <strong>${isCur ? '📍 ' : ''}${esc(loc.name)}</strong>
                      <span class="hud-badge">${esc(zoneLabels[loc.zoneType] || loc.zoneType)}</span>
                    </div>
                    <div style="font-size:11.5px;color:var(--text-secondary);margin:4px 0 6px;">${esc((loc.description || '').slice(0, 56))}…</div>
                    <div style="display:flex;justify-content:space-between;align-items:center;gap:4px;flex-wrap:wrap;font-size:11.5px;">
                      <span>${loc.dangerStars > 0 ? `<span style="color:var(--bad);">${'★'.repeat(loc.dangerStars)}</span>` : '<span style="color:var(--good);">安全</span>'}</span>
                      <span>${who.length ? who.map((a) => esc(a.name)).join('·') : '静谧'}</span>
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          `}
        </section>

        ${detailHtml}
      </div>
    `;

    panel.querySelector('#btn-map-explore').onclick = () => runMapAction('explore');
    panel.querySelector('#btn-map-rest-home').onclick = () => runMapAction('rest_home');
    panel.querySelector('#btn-map-sim-offscreen').onclick = () => runMapAction('simulate_offscreen', {}, '已更新平行视角同伴动向！');
    panel.querySelectorAll('[data-map-zone]').forEach((b) => {
      b.onclick = () => { app.mapZoneFilter = b.getAttribute('data-map-zone'); renderWorldMapTab(panel, app.state); };
    });
    panel.querySelectorAll('[data-map-realm]').forEach((b) => {
      b.onclick = () => runMapAction('travel_realm', { realmId: b.getAttribute('data-map-realm') });
    });
    panel.querySelectorAll('[data-select-loc]').forEach((card) => {
      card.onclick = () => { app.selectedMapLocationId = card.getAttribute('data-select-loc'); renderWorldMapTab(panel, app.state); };
    });
    panel.querySelectorAll('[data-map-unlock]').forEach((b) => {
      b.onclick = () => runMapAction('unlock_location', { locationId: b.getAttribute('data-map-unlock') });
    });
    const travelBtn = panel.querySelector('#btn-loc-travel');
    if (travelBtn) travelBtn.onclick = () => runMapAction('travel', { destinationId: travelBtn.getAttribute('data-loc-id') });
    const restBtn = panel.querySelector('#btn-loc-rest-home');
    if (restBtn && selectedLoc) restBtn.onclick = () => runMapAction('rest_home', { locationId: selectedLoc.id });
    const invBtn = panel.querySelector('#btn-loc-invite-dungeon');
    if (invBtn && selectedLoc) invBtn.onclick = () => openDungeonInviteModal(selectedLoc, st);
    panel.querySelectorAll('[data-loc-act]').forEach((b) => {
      b.onclick = () => runMapAction('location_action', {
        locationId: b.getAttribute('data-loc-id'),
        actionId: b.getAttribute('data-loc-act'),
      });
    });
    const enterBtn = panel.querySelector('#btn-map-enter-dungeon');
    if (enterBtn) enterBtn.onclick = () => runMapAction('enter_dungeon', { destinationId: enterBtn.getAttribute('data-dest') });
    const retBtn = panel.querySelector('#btn-map-return-base');
    if (retBtn) retBtn.onclick = () => runMapAction('return_base');
  }

  /* ---- Trait Picker Modal (4,010+ Special Character Initial Traits) ------- */

  function openTraitPickerModal(actorId, actorName) {
    const totalTraits = app.state?._catalogMeta?.totalTraitCount || app.engineMeta?.totalTraitCount || 4010;
    openModal(`✨ 角色初始词条抽取与自选（共 ${totalTraits} 个独特词条）· ${actorName}`, `
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px;">
        <input type="search" class="hud-input" id="trait-search-q" style="flex:1;min-width:160px;" placeholder="搜索词条（如：生死相依、读心、商业、预言家、宿敌…）" />
        <select class="hud-select" id="trait-search-cat" style="width:130px;">
          <option value="">全部类别</option>
          <option value="bond">💞 羁绊关系</option>
          <option value="psychology">🧠 心理博弈</option>
          <option value="fortune">🎲 检定赌运</option>
          <option value="economy">💰 商道财源</option>
          <option value="combat">⚔ 战斗生存</option>
          <option value="destiny">🌌 宿命奇遇</option>
          <option value="event_trigger">⚡ 事件触发</option>
          <option value="werewolf_role">🐺 狼人神职</option>
          <option value="origin">📜 出身背景</option>
        </select>
        <button type="button" class="btn btn-sm btn-gold" id="btn-trait-random3">🎲 随机抽 3 个并赋予</button>
      </div>
      <div style="margin-bottom:8px;">
        <button type="button" class="btn btn-sm btn-primary" id="btn-trait-apply-bond">💞 一键赋予【生死相依】（满信赖免验真无保留）</button>
      </div>
      <div id="trait-results-list" style="max-height:340px;overflow-y:auto;display:flex;flex-direction:column;gap:6px;">正在载入词条库…</div>
    `, (box) => {
      const qInput = box.querySelector('#trait-search-q');
      const catSel = box.querySelector('#trait-search-cat');
      const listEl = box.querySelector('#trait-results-list');

      async function loadTraits() {
        const qs = new URLSearchParams({
          q: qInput.value.trim(),
          category: catSel.value,
          limit: '25',
        }).toString();
        try {
          const res = await apiRequest(`traits?${qs}`);
          const items = Array.isArray(res.items) ? res.items : [];
          if (!items.length) {
            listEl.innerHTML = '<div style="color:var(--text-muted);font-size:12px;">没有匹配的词条，换个关键词试试。</div>';
            return;
          }
          listEl.innerHTML = items.map((t) => `
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:7px 9px;border:1px solid var(--border-l1);border-radius:7px;">
              <div>
                <strong>${esc(t.name)}</strong>
                <span class="hud-badge">${esc(t.rarityLabel || t.rarity || '')}</span>
                <span class="hud-badge">${esc(t.categoryLabel || t.category || '')}</span>
                <div style="font-size:12px;color:var(--text-secondary);margin-top:2px;">${esc(t.description || t.summary || '')}</div>
              </div>
              <button type="button" class="btn btn-sm btn-primary" data-apply-trait="${esc(t.id)}">赋予</button>
            </div>
          `).join('');
          listEl.querySelectorAll('[data-apply-trait]').forEach((btn) => {
            btn.onclick = async () => {
              const tid = btn.getAttribute('data-apply-trait');
              const r = await runPlayerAction('traits-apply', { actorId, traitIds: [tid] }, `已为 ${actorName} 赋予词条！`);
              if (r) closeModal();
            };
          });
        } catch (err) {
          listEl.innerHTML = `<div style="color:var(--bad);">${esc(err.message)}</div>`;
        }
      }

      qInput.oninput = () => loadTraits();
      catSel.onchange = () => loadTraits();
      box.querySelector('#btn-trait-random3').onclick = async () => {
        const r = await runPlayerAction('traits-roll', { actorId, count: 3, apply: true }, `已为 ${actorName} 随机抽取并赋予 3 个特质词条！`);
        if (r) closeModal();
      };
      box.querySelector('#btn-trait-apply-bond').onclick = async () => {
        const r = await runPlayerAction('traits-apply', { actorId, traitIds: ['life-and-death-bond'] }, `已为 ${actorName} 赋予传说羁绊【生死相依】！`);
        if (r) closeModal();
      };
      loadTraits();
    });
  }

  /* ---- Tab 2: Protagonist Sheet & Dynamic Worldview Skill Tree ------------ */

  function renderPlayerAndSkillsTab(panel, st) {
    const p = st.player;
    const prog = st.progression || { level: 1, xp: 0, nextLevelXp: 100, skillPoints: 4 };
    const skillTree = st.skillTree || {};
    const catalog = (st._catalogMeta && Array.isArray(st._catalogMeta.skills)) ? st._catalogMeta.skills : [];
    const totalTraits = st._catalogMeta?.totalTraitCount || 4010;

    const meters = [];
    if (p) {
      if (p.hp !== undefined) meters.push(renderMeter('生命 / 气血', p.hp, p.maxHp, 'is-hp'));
      if (p.qi !== undefined) meters.push(renderMeter('灵息 / 能量', p.qi, p.maxQi, 'is-qi'));
      let hasPageCustom = false;
      if (Array.isArray(p.customStats)) {
        for (const cs of p.customStats) {
          if (cs && cs.label) {
            if (/剑谱|页数/.test(cs.label)) hasPageCustom = true;
            meters.push(renderMeter(cs.label, cs.value, cs.max, cs.hp ? 'is-hp' : ''));
          }
        }
      }
      if (!hasPageCustom && Array.isArray(p.pages) && p.pages.length > 0) {
        const inscribed = p.pages.filter((pg) => pg && String(pg).trim() && String(pg).trim() !== '空白').length;
        meters.push(renderMeter('剑谱页数', inscribed, p.pages.length || 10, 'is-gold'));
      }
    }
    const attrs = p && p.attributes && typeof p.attributes === 'object' ? Object.entries(p.attributes) : [];
    const pTraits = p && Array.isArray(p.traits) ? p.traits : [];
    const pAbilities = p && Array.isArray(p.abilities) ? p.abilities : [];

    const heroHtml = p
      ? `
        <article class="hud-card trpg-card">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
            <span class="kicker">PROTAGONIST · 主角状态与专属世界观属性</span>
            <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
              <span class="hud-badge hud-badge--accent">Lv.${esc(prog.level ?? 1)} · XP ${esc(prog.xp ?? 0)}/${esc(prog.nextLevelXp ?? 100)}</span>
              <button type="button" class="btn btn-sm btn-gold" id="btn-pc-pick-traits">✨ 抽取/搜索 ${totalTraits}+ 词条</button>
            </div>
          </div>
          <h3 style="margin:6px 0 4px;font-size:1.3em;">${esc(p.name)} <span style="font-size:0.85em;color:var(--text-secondary);font-weight:400;">${esc([p.role, p.path, p.school].filter(Boolean).join(' · '))}</span></h3>
          ${pTraits.length ? `
            <div class="chip-bar" style="margin:6px 0;">
              ${pTraits.map((t) => `<span class="hud-badge hud-badge--violet" title="${esc(t.description || '')}">✨ ${esc(t.name || t.id)}</span>`).join('')}
            </div>
          ` : ''}
          ${meters.length ? `<div class="meters-grid">${meters.join('')}</div>` : ''}
          ${attrs.length ? `
            <div class="kicker" style="margin-top:8px;">WORLD ATTRIBUTES · 世界观核心属性</div>
            <div class="attr-grid">${attrs.map(([k, v]) => `<div class="attr-cell"><div class="attr-val">${esc(v)}</div><div class="attr-key">${esc(k)}</div></div>`).join('')}</div>
          ` : ''}
          ${pAbilities.length ? `
            <div class="kicker" style="margin-top:8px;">SIGNATURE ABILITIES · 天赋与核心能力</div>
            <div class="shop-grid" style="margin-top:5px;">
              ${pAbilities.map((ab) => `
                <div class="shop-item-card">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                    <strong>${esc(ab.name)}</strong>
                    ${ab.cost ? `<span class="hud-badge hud-badge--warn">${esc(ab.cost)}</span>` : ''}
                  </div>
                  ${ab.text ? `<div style="font-size:0.92em;color:var(--text-secondary);margin-top:4px;">${esc(ab.text)}</div>` : ''}
                </div>
              `).join('')}
            </div>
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

    // Mid-Game 3-Choice Trait Awakening Draft Panel (#103)
    const draft = st._catalogMeta?.pendingTraitDraft;
    const traitDraftHtml = `
      <section class="hud-card trpg-card">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
          <div>
            <div class="kicker">TRAIT AWAKENING DRAFT · 个人词条抽取与局中三选一觉醒（游玩模式仅自己可见）</div>
            <h3 style="margin:3px 0 0;">${draft ? `✨ 待领取三选一觉醒：${esc(draft.reason || '局中里程碑')}` : '开局核心词条 & 局中三选一觉醒抽卡'}</h3>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="btn btn-sm" id="btn-roll-opening-traits">🎲 抽取开局核心词条</button>
            <button type="button" class="btn btn-sm btn-gold" id="btn-start-trait-draft">✨ 发起局中三选一觉醒</button>
            ${draft && (draft.rerollsLeft || 0) > 0 ? `<button type="button" class="btn btn-sm" id="btn-reroll-trait-draft">🔄 重洗候选 (剩 ${esc(draft.rerollsLeft)}次)</button>` : ''}
          </div>
        </div>
        ${draft && Array.isArray(draft.choices) && draft.choices.length ? `
          <div class="shop-grid">
            ${draft.choices.map((t) => `
              <div class="shop-item-card" style="border-color:var(--violet);">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                  <strong>✨ ${esc(t.name)}</strong>
                  <span class="hud-badge hud-badge--violet">${esc(t.rarityLabel || t.rarity || '')}</span>
                </div>
                <div style="font-size:12px;color:var(--text-secondary);margin:5px 0 8px;">${esc(t.description || t.summary || '')}</div>
                <button type="button" class="btn btn-sm btn-primary" style="width:100%;" data-claim-draft-trait="${esc(t.id)}">选择并觉醒此词条</button>
              </div>
            `).join('')}
          </div>
        ` : '<div style="font-size:12px;color:var(--text-secondary);">你的初始词条与局中觉醒词条在游玩模式下仅自己可见，他人无法偷看（除非好感信赖极高或缔结【生死相依】）。</div>'}
      </section>
    `;

    // Embedded `🔍 技能验真 / 测谎查物` Panel directly inside Player's Own Sheet (#103)
    const partyTargets = Array.isArray(st.party) ? st.party : [];
    const vOpts = st._catalogMeta?.verificationOptions || {};
    const vSkills = Array.isArray(vOpts.skills) ? vOpts.skills : [];
    const vCards = Array.isArray(vOpts.cards) ? vOpts.cards : [];
    const inlineVerifyHtml = partyTargets.length ? `
      <section class="hud-card trpg-card">
        <div class="kicker" style="margin-bottom:4px;">ACTIVE VERIFICATION · 动用自身技能查验他人真伪（测谎 / 查物 / 测战力）</div>
        <h3 style="margin:2px 0 8px;">🔍 技能验真 / 测谎查物工作台</h3>
        <form id="inline-self-verify-form">
          <div class="form-grid-3">
            <div class="form-field">
              <label>查验目标同伴</label>
              <select class="hud-select" name="actorId">
                ${partyTargets.map((m) => `<option value="${esc(m.id)}">${esc(m.name)} (${esc(m.publicRole || m.role || '同行者')})</option>`).join('')}
              </select>
            </div>
            <div class="form-field">
              <label>查验维度</label>
              <select class="hud-select" name="aspect">
                <option value="items">🎒 随身道具（核查是否藏私）</option>
                <option value="stats">⚔ 真实属性战力（核查是否伪装）</option>
                <option value="allegiance">🧠 读心查验立场（核查真假立场）</option>
              </select>
            </div>
            <div class="form-field">
              <label>动用验真技能 / 真言卡</label>
              <select class="hud-select" name="skillId">
                <option value="">自动匹配最高洞察/侦查技能</option>
                ${vSkills.map((s) => `<option value="${esc(s.id)}">${esc(s.name)} (Lv.${esc(s.level ?? 0)})</option>`).join('')}
              </select>
            </div>
          </div>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            ${vCards.length ? `<select class="hud-select" name="cardId" style="max-width:240px;"><option value="">不使用额外真言卡</option>${vCards.map((c) => `<option value="${esc(c.instanceId || c.id)}">${esc(c.name)}</option>`).join('')}</select>` : '<span style="font-size:12px;color:var(--text-secondary);">将用你的自身技能点对目标认知档案进行核验</span>'}
            <button type="submit" class="btn btn-sm btn-primary">🎲 立即验真核查</button>
          </div>
          <div id="inline-verify-output" class="hidden" style="margin-top:8px;"></div>
        </form>
      </section>
    ` : '';

    panel.innerHTML = `
      <div class="trpg-stack">
        ${heroHtml}
        ${traitDraftHtml}
        ${inlineVerifyHtml}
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

    const pcTraitBtn = panel.querySelector('#btn-pc-pick-traits');
    if (pcTraitBtn && p) {
      pcTraitBtn.onclick = () => openTraitPickerModal('pc', p.name || '主角');
    }
    const rollOpenBtn = panel.querySelector('#btn-roll-opening-traits');
    if (rollOpenBtn) {
      rollOpenBtn.onclick = () => runPlayerAction('traits-roll-opening', { count: 2, apply: true }, '已抽取并赋予开局核心词条！');
    }
    const startDraftBtn = panel.querySelector('#btn-start-trait-draft');
    if (startDraftBtn) {
      startDraftBtn.onclick = async () => {
        try {
          const res = await apiRequest(`rooms/${app.activeRoomCode}/trait-draft`, {
            method: 'POST', playerToken: app.playerToken || undefined,
            body: { action: 'draw', triggerReason: '局中词条觉醒抽卡' },
          });
          app.room = res.room; app.state = res.state;
          showToast('✨ 已生成局中三选一词条觉醒候选！');
          renderPlayWorkspace();
        } catch (err) { showToast(err.message, true); }
      };
    }
    const rerollDraftBtn = panel.querySelector('#btn-reroll-trait-draft');
    if (rerollDraftBtn) {
      rerollDraftBtn.onclick = async () => {
        try {
          const res = await apiRequest(`rooms/${app.activeRoomCode}/trait-draft`, {
            method: 'POST', playerToken: app.playerToken || undefined,
            body: { action: 'reroll' },
          });
          app.room = res.room; app.state = res.state;
          showToast('🔄 已重洗三选一觉醒候选！');
          renderPlayWorkspace();
        } catch (err) { showToast(err.message, true); }
      };
    }
    panel.querySelectorAll('[data-claim-draft-trait]').forEach((b) => {
      b.onclick = async () => {
        try {
          const res = await apiRequest(`rooms/${app.activeRoomCode}/trait-draft`, {
            method: 'POST', playerToken: app.playerToken || undefined,
            body: { action: 'claim', traitId: b.getAttribute('data-claim-draft-trait') },
          });
          app.room = res.room; app.state = res.state;
          showToast('✨ 已觉醒并装备该词条！');
          renderPlayWorkspace();
        } catch (err) { showToast(err.message, true); }
      };
    });

    const inlineVerifyForm = panel.querySelector('#inline-self-verify-form');
    if (inlineVerifyForm) {
      inlineVerifyForm.onsubmit = async (e) => {
        e.preventDefault();
        if (!app.playerToken) { showToast('请先加入房间再执行查验', true); return; }
        const fd = new FormData(e.target);
        const outEl = panel.querySelector('#inline-verify-output');
        try {
          const res = await apiRequest(`rooms/${app.activeRoomCode}/verify-sheet`, {
            method: 'POST',
            playerToken: app.playerToken,
            body: {
              actorId: String(fd.get('actorId') || ''),
              aspect: String(fd.get('aspect') || 'items'),
              skillId: String(fd.get('skillId') || '') || undefined,
              cardId: String(fd.get('cardId') || '') || undefined,
            },
          });
          app.room = res.room;
          app.state = res.state;
          const v = res.verification || {};
          const tone = v.verdict === 'deception_exposed' ? 'hud-banner--warn' : (v.verdict === 'verified_genuine' ? 'hud-banner--good' : '');
          showToast(v.badge || '技能验真已结算');
          if (outEl) {
            outEl.classList.remove('hidden');
            outEl.innerHTML = `<div class="hud-banner ${tone}" style="margin:0;"><strong>${esc(v.badge || v.verdict)}</strong>：${esc(v.message || (Array.isArray(v.findings) ? v.findings.join('；') : ''))}</div>`;
          }
        } catch (err) { showToast(err.message, true); }
      };
    }

    panel.querySelectorAll('[data-skill-up]').forEach((btn) => {
      btn.onclick = () => runPlayerAction('skill-allocate', { skillId: btn.getAttribute('data-skill-up'), delta: 1 });
    });
  }

  /* ---- Active Companion Sheet Verification Modal (`🔍 技能验真`) ----------- */

  function openVerifySheetModal(actor) {
    const vOpts = app.state?._catalogMeta?.verificationOptions || {};
    const skills = Array.isArray(vOpts.skills) ? vOpts.skills : [];
    const cards = Array.isArray(vOpts.cards) ? vOpts.cards : [];

    openModal(`🔍 技能验真 / 测谎查物 · ${actor.name}`, `
      <form id="verify-sheet-form">
        <p style="margin-top:0;font-size:12.5px;color:var(--text-secondary);">
          使用你的侦探、微表情测谎或灵视读心技能，核验「${esc(actor.name)}」展示的随身物品、战力属性或立场是否存在藏私或伪造。
        </p>
        <div class="form-field">
          <label>选择查验维度</label>
          <select class="hud-select" name="aspect">
            <option value="items">🎒 查验随身道具（核查是否私藏违禁物/密室钥匙）</option>
            <option value="stats">⚔ 查验真实属性战力（核查是否扮猪吃虎伪装数值）</option>
            <option value="allegiance">🧠 读心查验身份立场（核查是否潜伏异阵营）</option>
          </select>
        </div>
        <div class="form-grid-2">
          <div class="form-field">
            <label>动用验真技能（自动叠加等级加值）</label>
            <select class="hud-select" name="skillId">
              <option value="">自动匹配最高侦查/洞察技能</option>
              ${skills.map((s) => `<option value="${esc(s.id)}">${esc(s.name)} (Lv.${esc(s.level ?? 0)})</option>`).join('')}
            </select>
          </div>
          <div class="form-field">
            <label>辅助真言卡/道具（可选）</label>
            <select class="hud-select" name="cardId">
              <option value="">不使用额外卡牌</option>
              ${cards.map((c) => `<option value="${esc(c.instanceId || c.id)}">${esc(c.name)}</option>`).join('')}
            </select>
          </div>
        </div>
        <div id="verify-result-box" class="hidden" style="margin:10px 0;"></div>
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px;">
          <button type="button" class="btn btn-ghost" id="btn-vs-cancel">关闭</button>
          <button type="submit" class="btn btn-primary" id="btn-vs-submit">🎲 立即查验真伪</button>
        </div>
      </form>
    `, (box) => {
      box.querySelector('#btn-vs-cancel').onclick = closeModal;
      const resBox = box.querySelector('#verify-result-box');
      box.querySelector('#verify-sheet-form').onsubmit = async (e) => {
        e.preventDefault();
        if (!app.playerToken) { showToast('请先加入房间再执行查验', true); return; }
        const fd = new FormData(e.target);
        try {
          const res = await apiRequest(`rooms/${app.activeRoomCode}/verify-sheet`, {
            method: 'POST',
            playerToken: app.playerToken,
            body: {
              actorId: actor.id,
              aspect: String(fd.get('aspect') || 'items'),
              skillId: String(fd.get('skillId') || '') || undefined,
              cardId: String(fd.get('cardId') || '') || undefined,
            },
          });
          app.room = res.room;
          app.state = res.state;
          renderPlayWorkspace();
          const v = res.verification || {};
          const tone = v.verdict === 'deception_exposed' ? 'hud-banner--warn' : (v.verdict === 'verified_genuine' ? 'hud-banner--good' : '');
          resBox.classList.remove('hidden');
          resBox.innerHTML = `
            <div class="hud-banner ${tone}" style="margin:0;">
              <strong>${esc(v.badge || (v.verdict === 'deception_exposed' ? '💥 识破伪装！' : v.verdict === 'verified_genuine' ? '✅ 已验真（未发现伪造或藏私）' : '🤔 未能确认真伪'))}</strong>
              <div style="margin-top:4px;font-size:12.5px;">${esc(v.message || (Array.isArray(v.findings) ? v.findings.join('；') : ''))}</div>
              ${v.promptForGm ? `<div style="margin-top:8px;"><button type="button" class="btn btn-sm btn-gold" id="btn-confront-gm">⚔ 携证据当面对质（唤醒 GM）</button></div>` : ''}
            </div>
          `;
          const confBtn = resBox.querySelector('#btn-confront-gm');
          if (confBtn) {
            confBtn.onclick = async () => {
              await submitOverviewAction([], v.promptForGm);
              closeModal();
            };
          }
        } catch (err) {
          showToast(err.message, true);
        }
      };
    });
  }

  /* ---- Tab 3: Companions, Trust-Gated Sheet, Verify, Traits & Werewolf ---- */

  function renderPartyDossiersTab(panel, st, r) {
    const party = Array.isArray(st.party) ? st.party : [];
    const resLaw = st.directorConfig?.mortalityAndReturn?.resurrectionLaw || 'mystic-revival';
    const werewolfOn = Boolean(st.directorConfig?.boardGameModules?.werewolfExile?.enabled);

    const werewolfSectionHtml = werewolfOn
      ? `
        <section class="hud-card trpg-card" style="border-color:rgba(248,113,113,0.45);">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
            <div>
              <div class="kicker" style="color:var(--bad);">🐺 WEREWOLF SOCIAL DEDUCTION · 狼人杀神职技能与放逐博弈（已启用模块）</div>
              <h3 style="margin:3px 0 0;">12 神职暗牌技能 & 昼夜放逐投票</h3>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              ${isSelfHost() ? `<button type="button" class="btn btn-sm btn-gold" id="btn-ww-assign">🎲 自动分配 12 神职暗牌</button>` : ''}
              <button type="button" class="btn btn-sm btn-primary" id="btn-ww-use-skill">🌙 发动神职技能</button>
              <button type="button" class="btn btn-sm btn-danger" id="btn-ww-vote">🗳 发起放逐投票</button>
            </div>
          </div>
          <div style="font-size:12px;color:var(--text-secondary);">
            可在「导演与终局」随时关闭 <code class="mono">werewolfExile</code> 模块切回纯粹合作跑团。
          </div>
        </section>
      `
      : '';

    if (!party.length) {
      panel.innerHTML = `<div class="trpg-stack">${werewolfSectionHtml}<div class="hud-card trpg-card empty-box"><p class="empty-title">当前还没有同伴入队</p></div></div>`;
      return;
    }

    const isDirectorView = app.viewMode === 'director' || st._catalogMeta?.viewMode === 'director';
    const autopilotMap = st._catalogMeta?.autopilot || {};

    panel.innerHTML = `<div class="trpg-stack">${werewolfSectionHtml}${party.map((m) => {
      const holder = (r.members || []).find((mem) => mem.claimedActorId === m.id);
      const isAutopilot = Boolean(autopilotMap[m.id]?.enabled);
      const rel = m.relationship || {};
      const memories = Array.isArray(rel.memories) ? rel.memories : [];
      const secrets = Array.isArray(m.hiddenSecrets) ? m.hiddenSecrets : [];
      const traits = Array.isArray(m.traits) ? m.traits : [];
      const life = m.lifeStatus || 'active';
      const canAttemptReturn = life === 'mia_exited' || (life === 'dead' && resLaw !== 'realistic-no-resurrection');
      const lock = m.sheetLockState || {};
      const hasBond = Boolean(m.bondBypassBadge || traits.some((t) => (t.id || t) === 'life-and-death-bond'));
      const attrEntries = m.attributes && typeof m.attributes === 'object' ? Object.entries(m.attributes) : [];
      const itemsList = Array.isArray(m.items) ? m.items : [];

      return `
        <article class="hud-card trpg-card">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
            <span class="kicker">COMPANION DOSSIER · ${esc(m.publicRole || m.role || '同伴档案')}</span>
            <div style="display:flex;gap:5px;flex-wrap:wrap;">
              ${hasBond ? '<span class="hud-badge hud-badge--pink" style="border-color:var(--pink);font-weight:700;">💞 生死相依 · 免验真无保留</span>' : ''}
              ${holder ? `<span class="hud-badge hud-badge--accent">操控者：${esc(holder.nickname)}</span>` : ''}
              ${isAutopilot ? '<span class="hud-badge hud-badge--warn">🤖 稳妥 AI 托管中</span>' : ''}
              <span class="hud-badge ${life === 'active' ? 'hud-badge--good' : 'hud-badge--bad'}">${esc(m.lifeStatusLabel || '在场')}</span>
              <span class="hud-badge hud-badge--violet">${esc(m.factionLabel || '印象：同行者（尚在了解）')}</span>
              <span class="hud-badge hud-badge--pink">援护 +${esc(m.assistBonus ?? rel.assistBonus ?? 1)}</span>
            </div>
          </div>

          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-top:6px;">
            <h3 style="margin:0;font-size:1.25em;">${esc(m.name)} <span style="font-size:0.85em;color:var(--text-secondary);font-weight:400;">${esc([m.gender, m.age ? `${m.age}岁` : '', m.school, m.path].filter(Boolean).join(' · '))}</span></h3>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              ${!hasBond ? `<button type="button" class="btn btn-sm btn-primary" data-verify-actor="${esc(m.id)}">🔍 技能验真 / 测谎查物</button>` : ''}
              ${isDirectorView ? `<button type="button" class="btn btn-sm" data-trait-actor="${esc(m.id)}" data-trait-name="${esc(m.name)}">✨ 词条(导演)</button>` : ''}
              ${canAttemptReturn ? `<button type="button" class="btn btn-sm btn-gold" data-revive-actor="${esc(m.id)}">✨ 尝试召回/复活</button>` : ''}
            </div>
          </div>

          ${traits.length ? `
            <div class="chip-bar" style="margin:6px 0 4px;">
              ${traits.map((t) => `<span class="hud-badge hud-badge--violet" title="${esc(t.description || '')}">✨ ${esc(t.name || t.id)}</span>`).join('')}
            </div>
          ` : ''}

          ${(lock.statsLocked || lock.itemsLocked || lock.abilitiesLocked) ? `
            <div class="hud-banner" style="margin:6px 0;padding:6px 10px;font-size:0.92em;">
              🔒 <strong>游玩模式视角隔离</strong>：
              属性${lock.statsLocked ? `未知/仅记对方自述（信赖≥${lock.requiredTrust?.stats ?? 25}解锁）` : '✅已解锁'} ｜
              随身物${lock.itemsLocked ? `未知/仅记对方自述（信赖≥${lock.requiredTrust?.items ?? 45}解锁）` : '✅已解锁'} ｜
              底牌技${lock.abilitiesLocked ? `需信赖≥${lock.requiredTrust?.abilities ?? 65}` : '✅已解锁'}
              （可在「我的角色卡与验真」或点击上方「🔍 技能验真」核查！）
            </div>
          ` : ''}

          <div class="meters-grid">
            ${lock.statsLocked && (m.hp === null || m.hp === undefined)
              ? `<div class="meter-box"><div class="meter-top"><span>生命与气息观察</span><span class="hud-badge">${esc(m.healthHint || '气息平稳')}</span></div></div>`
              : renderMeter('生命 HP', m.hp ?? 10, m.maxHp ?? 10, 'is-hp')
            }
            ${rel.affinity !== undefined && !rel.maskedExact
              ? renderMeter(`💕 好感/心动 (${rel.stage || '初识'})`, rel.affinity + 100, 200, 'is-pink')
              : `<div class="meter-box"><div class="meter-top"><span>💕 感情与态度观察</span><span class="hud-badge hud-badge--pink">${esc(rel.stage || '初识')}</span></div><div style="font-size:0.92em;color:var(--text-primary);">${esc(rel.attitudeLabel || rel.behavioralHint || '态度自然，仍在观察你的为人')}</div></div>`
            }
            ${rel.trust !== undefined && !rel.maskedExact
              ? renderMeter('🤝 信赖与默契', rel.trust, 100, '')
              : ''
            }
          </div>

          ${attrEntries.length ? `
            <div style="display:flex;gap:6px;flex-wrap:wrap;margin:6px 0;">
              ${attrEntries.map(([k, v]) => `<span class="hud-badge mono">${esc(k)}: ${esc(v)}</span>`).join('')}
            </div>
          ` : ''}

          ${itemsList.length ? `
            <div style="font-size:0.92em;color:var(--text-secondary);margin:4px 0 6px;">
              🎒 随身物品：${itemsList.map((it) => `<span class="hud-badge">${esc(typeof it === 'string' ? it : (it.name || ''))}</span>`).join(' ')}
            </div>
          ` : ''}

          ${memories.length ? `
            <div class="kicker" style="margin:8px 0 5px;color:#f9a8d4;">💭 MEMORIES · 她/他记住的瞬间</div>
            <div style="display:flex;flex-direction:column;gap:4px;margin-bottom:8px;">
              ${memories.map((mem) => `<div style="font-size:0.92em;padding:5px 9px;border-radius:6px;background:rgba(244,114,182,0.08);border-left:3px solid var(--pink);">“${esc(mem)}”</div>`).join('')}
            </div>
          ` : ''}

          <div class="kicker" style="margin:8px 0 5px;">🕵️ SECRET DOSSIER · 底牌档案 (${secrets.length})</div>
          ${secrets.length
            ? secrets.map((sec) => `
                <div class="secret-dossier-item ${sec.revealed ? 'revealed' : ''}">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                    <strong>${sec.revealed ? '🔓 已揭晓底牌' : esc(sec.maskedLabel || '🔒 未知疑点 · 需试探/调查揭开')}</strong>
                    <span class="hud-badge">${esc(sec.category || 'secret')}</span>
                  </div>
                  ${sec.hint ? `<div style="font-size:0.92em;color:var(--text-secondary);margin-top:3px;">表象疑点：${esc(sec.hint)}</div>` : ''}
                  ${sec.revealed && sec.truth ? `<div style="font-size:0.96em;color:var(--good);margin-top:4px;font-weight:600;">真相底牌：${esc(sec.truth)}</div>` : ''}
                </div>
              `).join('')
            : '<div style="font-size:0.92em;color:var(--text-muted);">暂无可疑底牌记录。</div>'
          }

          ${m.quote ? `<div class="quote-block">“${esc(m.quote)}”</div>` : ''}
        </article>
      `;
    }).join('')}</div>`;

    panel.querySelectorAll('[data-revive-actor]').forEach((btn) => {
      btn.onclick = () => runPlayerAction('revive-character', { actorId: btn.getAttribute('data-revive-actor') });
    });
    panel.querySelectorAll('[data-verify-actor]').forEach((btn) => {
      btn.onclick = () => {
        const aid = btn.getAttribute('data-verify-actor');
        const target = party.find((x) => x.id === aid);
        if (target) openVerifySheetModal(target);
      };
    });
    panel.querySelectorAll('[data-trait-actor]').forEach((btn) => {
      btn.onclick = () => openTraitPickerModal(btn.getAttribute('data-trait-actor'), btn.getAttribute('data-trait-name'));
    });

    if (werewolfOn) {
      const assignBtn = panel.querySelector('#btn-ww-assign');
      if (assignBtn) assignBtn.onclick = () => runPlayerAction('social-assign', { roleMap: 'auto' }, '已自动分配狼人杀神职暗牌！');
      const skillBtn = panel.querySelector('#btn-ww-use-skill');
      if (skillBtn) {
        skillBtn.onclick = () => {
          const allTargets = [
            ...(st.player ? [{ id: 'pc', name: st.player.name }] : []),
            ...party.map((m) => ({ id: m.id, name: m.name })),
          ];
          openModal('🌙 发动狼人杀 / 神职暗夜技能', `
            <form id="ww-skill-form">
              <div class="form-field">
                <label>选择发动技能类型</label>
                <select class="hud-select" name="skillId">
                  <option value="seer_check">🔮 预言家 · 灵视查验</option>
                  <option value="witch_save">🧪 女巫 · 解药捞救</option>
                  <option value="witch_poison">☠ 女巫 · 毒药暗杀</option>
                  <option value="guard_protect">🛡 守卫 · 暗夜守护</option>
                  <option value="knight_duel">⚔ 骑士 · 当众决斗验真</option>
                  <option value="gravekeeper_autopsy">⚰ 守墓人 · 验尸查底</option>
                  <option value="hunter_shot">🔫 猎人 · 临终一枪</option>
                  <option value="wolf_king_bite">🐺 狼王 · 绝命反咬</option>
                </select>
              </div>
              <div class="form-field">
                <label>目标角色</label>
                <select class="hud-select" name="targetActorId">
                  ${allTargets.map((t) => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('')}
                </select>
              </div>
              <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px;">
                <button type="button" class="btn btn-ghost" id="btn-ww-sk-cancel">取消</button>
                <button type="submit" class="btn btn-primary">确认发动</button>
              </div>
            </form>
          `, (box) => {
            box.querySelector('#btn-ww-sk-cancel').onclick = closeModal;
            box.querySelector('#ww-skill-form').onsubmit = async (e) => {
              e.preventDefault();
              const fd = new FormData(e.target);
              const res = await runPlayerAction('social-skill', {
                skillId: String(fd.get('skillId')),
                targetActorId: String(fd.get('targetActorId')),
              });
              if (res) closeModal();
            };
          });
        };
      }
      const voteBtn = panel.querySelector('#btn-ww-vote');
      if (voteBtn) {
        voteBtn.onclick = () => {
          const candidates = party.map((m) => ({ id: m.id, name: m.name }));
          openModal('🗳 发起公开放逐投票', `
            <form id="ww-vote-form">
              <div class="form-field">
                <label>选择本轮放逐嫌疑人</label>
                <select class="hud-select" name="targetId">
                  ${candidates.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}
                </select>
              </div>
              <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px;">
                <button type="button" class="btn btn-ghost" id="btn-ww-vt-cancel">取消</button>
                <button type="submit" class="btn btn-danger">确认投票结算</button>
              </div>
            </form>
          `, (box) => {
            box.querySelector('#btn-ww-vt-cancel').onclick = closeModal;
            box.querySelector('#ww-vote-form').onsubmit = async (e) => {
              e.preventDefault();
              const fd = new FormData(e.target);
              const targetId = String(fd.get('targetId') || '');
              const res = await runPlayerAction('social-vote', { votes: { pc: targetId } });
              if (res) closeModal();
            };
          });
        };
      }
    }
  }

  /* ---- Tab 3.5: 🧑‍🤝‍🧑 Living World NPC & Non-Main-Plot Side-Quest Board --- */

  async function runNpcInteract(payload, okMsg = '') {
    if (!app.activeRoomCode) return null;
    try {
      const res = await apiRequest(`rooms/${app.activeRoomCode}/npcs`, {
        method: 'POST',
        playerToken: app.playerToken || undefined,
        body: payload,
      });
      app.room = res.room;
      app.state = res.state;
      showToast(okMsg || res.summary || 'NPC 互动已完成（不影响主线推进）');
      renderPlayWorkspace();
      return res;
    } catch (err) {
      showToast(err.message, true);
      return null;
    }
  }

  function renderNpcsTab(panel, st) {
    const npcs = Array.isArray(st.npcs) ? st.npcs : [];
    const locMap = new Map((st.worldMap?.locations || []).map((l) => [l.id, l.name]));

    if (!npcs.length) {
      panel.innerHTML = `<div class="hud-card trpg-card empty-box"><p class="empty-title">当前世界尚未记录活态 NPC</p></div>`;
      return;
    }

    panel.innerHTML = `
      <div class="trpg-stack">
        <div class="hud-banner" style="margin-top:0;">
          🧑‍🤝‍🧑 <strong>活态世界 NPC 支线与自由换物看板</strong>：以下互动均<strong>不强制推进主线剧情</strong>，可随时闲聊套情报、以物易物或接取校园/江湖支线！
        </div>
        <div class="shop-grid">
          ${npcs.map((npc) => {
            const locName = locMap.get(npc.locationId) || npc.locationId || '常驻世界各处';
            const offers = Array.isArray(npc.barterOffers) ? npc.barterOffers : [];
            const quests = Array.isArray(npc.sideQuests) ? npc.sideQuests : [];
            const knownInfo = Array.isArray(npc.knownInfo) ? npc.knownInfo : [];
            const funcs = Array.isArray(npc.functions) ? npc.functions : [];
            return `
              <article class="hud-card trpg-card" style="display:flex;flex-direction:column;justify-content:space-between;">
                <div>
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
                    <strong>${esc(npc.name)}</strong>
                    <span class="hud-badge hud-badge--accent">📍 ${esc(locName)}</span>
                  </div>
                  ${npc.title ? `<div style="font-size:0.9em;color:var(--cyan-bright);margin-top:2px;">${esc(npc.title)}</div>` : ''}
                  ${npc.bio ? `<p style="font-size:0.92em;color:var(--text-secondary);margin:5px 0 7px;">${esc(npc.bio)}</p>` : ''}
                  ${knownInfo.length ? `<div style="font-size:0.88em;color:var(--text-secondary);margin-bottom:6px;">🔎 已知消息：${esc(knownInfo.slice(0, 2).join('；'))}</div>` : ''}
                  ${offers.length ? `
                    <div style="margin:6px 0;">
                      <div class="kicker" style="margin-bottom:4px;">🛒 可交换物品</div>
                      ${offers.map((of) => `
                        <div style="display:flex;justify-content:space-between;align-items:center;gap:5px;padding:4px 6px;border:1px solid var(--border-l1);border-radius:6px;margin-bottom:4px;font-size:0.88em;">
                          <span>${esc(of.label)} ${of.costGold ? `(${of.costGold}G)` : ''}</span>
                          <button type="button" class="btn btn-sm btn-primary" data-npc-barter="${esc(npc.id)}" data-offer-id="${esc(of.id)}">交换</button>
                        </div>
                      `).join('')}
                    </div>
                  ` : ''}
                  ${quests.length ? `
                    <div style="margin:6px 0;">
                      <div class="kicker" style="margin-bottom:4px;">📜 非主线支线委托</div>
                      ${quests.map((q) => `
                        <div style="padding:5px 7px;border:1px solid var(--border-l1);border-radius:6px;margin-bottom:4px;font-size:0.88em;">
                          <div style="display:flex;justify-content:space-between;align-items:center;gap:5px;">
                            <strong>${esc(q.title)}</strong>
                            <span class="hud-badge ${q.status === 'done' ? 'hud-badge--good' : q.status === 'active' ? 'hud-badge--warn' : ''}">${q.status === 'done' ? '已完成' : q.status === 'active' ? '进行中' : '可接取'}</span>
                          </div>
                          ${q.desc ? `<div style="color:var(--text-secondary);margin:3px 0;">${esc(q.desc)}</div>` : ''}
                          ${q.status !== 'done' ? `<button type="button" class="btn btn-sm btn-gold" data-npc-quest="${esc(npc.id)}" data-quest-id="${esc(q.id)}" data-quest-complete="${q.status === 'active' ? '1' : '0'}">${q.status === 'active' ? '✅ 交付完成支线' : '📜 接取支线'}</button>` : ''}
                        </div>
                      `).join('')}
                    </div>
                  ` : ''}
                </div>
                <div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:8px;">
                  <button type="button" class="btn btn-sm" data-npc-act="chat" data-npc-id="${esc(npc.id)}">💬 闲聊</button>
                  <button type="button" class="btn btn-sm" data-npc-act="intel" data-npc-id="${esc(npc.id)}">🔎 问情报</button>
                  ${funcs.includes('spar') ? `<button type="button" class="btn btn-sm btn-gold" data-npc-act="spar" data-npc-id="${esc(npc.id)}">⚔ 切磋</button>` : ''}
                </div>
              </article>
            `;
          }).join('')}
        </div>
      </div>
    `;

    panel.querySelectorAll('[data-npc-act]').forEach((b) => {
      b.onclick = () => runNpcInteract({ npcId: b.getAttribute('data-npc-id'), actionType: b.getAttribute('data-npc-act') });
    });
    panel.querySelectorAll('[data-npc-barter]').forEach((b) => {
      b.onclick = () => runNpcInteract({ npcId: b.getAttribute('data-npc-barter'), actionType: 'barter', offerId: b.getAttribute('data-offer-id') });
    });
    panel.querySelectorAll('[data-npc-quest]').forEach((b) => {
      b.onclick = () => runNpcInteract({
        npcId: b.getAttribute('data-npc-quest'),
        actionType: 'side_quest',
        questId: b.getAttribute('data-quest-id'),
        complete: b.getAttribute('data-quest-complete') === '1',
      });
    });
  }

  /* ---- Tab 4: Per-Character Personal Shops (Strictly Isolated in Play Mode) */

  function renderShopAndCardsTab(panel, st) {
    const eco = st.economy || {};
    const isDirectorView = app.viewMode === 'director' || st._catalogMeta?.viewMode === 'director';
    const viewerId = st._catalogMeta?.viewerId || 'pc';
    const cShops = st.characterShops && typeof st.characterShops === 'object' ? st.characterShops : {};
    const allTabs = [
      ...(st.player ? [{ id: 'pc', name: st.player.name || '主角', shopName: cShops.pc?.shopName || `${st.player.name || '主角'}的专属货架` }] : []),
      ...(Array.isArray(st.party) ? st.party.map((m) => ({
        id: m.id,
        name: m.name,
        shopName: cShops[m.id]?.shopName || `${m.name}的专属货架`,
      })) : []),
    ];
    // Play Mode strictly shows ONLY viewer's own personal shop! Director Mode shows all character shops!
    const actorTabs = isDirectorView ? allTabs : allTabs.filter((t) => t.id === viewerId || (viewerId === 'pc' && t.id === 'pc'));
    if (!actorTabs.some((t) => t.id === app.activeShopActorId)) {
      app.activeShopActorId = actorTabs[0]?.id || viewerId;
    }
    const activeShop = cShops[app.activeShopActorId] || st.shop || { stock: [] };
    const elig = st._catalogMeta?.shopEligibility?.[app.activeShopActorId] || {};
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
    const stock = (activeShop.stock || []).filter((it) => app.shopCategoryFilter === 'all' || it.category === app.shopCategoryFilter);

    const enabledExtraMods = Object.entries(st.directorConfig?.boardGameModules || {})
      .filter(([mid, m]) => mid !== 'werewolfExile' && m && m.enabled);

    panel.innerHTML = `
      <div class="trpg-stack">
        <!-- Per-Character Wallet & Gated Personal Shop -->
        <section class="hud-card trpg-card">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
            <div>
              <div class="kicker">PERSONAL SHOPS · 角色专属货架与条件/回合/得卡刷新机制（第 ${esc(st.worldDay || 1)} 天）</div>
              <h3 style="margin:3px 0 0;">
                💰 余额：<span class="mono" style="color:var(--warn);">${esc(eco.balance ?? 0)}</span> ${esc(eco.currencyName || '金币')}
                <span class="hud-badge hud-badge--violet" style="margin-left:6px;">${esc(eco.tokenName || '命运徽章')}: ${esc(eco.tokens ?? 0)}</span>
              </h3>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              ${(elig.cardRefreshCharges || 0) > 0 ? `<button type="button" class="btn btn-sm btn-gold" id="btn-shop-refresh-card">🃏 得卡共鸣免费刷新 (${esc(elig.cardRefreshCharges)}次)</button>` : ''}
              ${(elig.conditionRefreshCharges || 0) > 0 ? `<button type="button" class="btn btn-sm btn-gold" id="btn-shop-refresh-cond">✨ 里程碑条件刷新 (${esc(elig.conditionRefreshCharges)}次)</button>` : ''}
              ${elig.voucherReady ? `<button type="button" class="btn btn-sm btn-primary" id="btn-shop-refresh-voucher">🎫 使用行商刷新令 (${esc(elig.voucherCount || 1)})</button>` : ''}
              <button type="button" class="btn btn-sm" id="btn-shop-refresh" ${elig.goldCooldownReady === false ? 'disabled' : ''}>
                ${elig.goldCooldownReady === false
                  ? (elig.turnsRemaining > 0 ? `⏳ 距常规补货还需 ${esc(elig.turnsRemaining)} 回合` : '🚫 已禁金币强刷')
                  : `🔄 常规刷新 (${esc(activeShop.refreshCost ?? st.shop?.refreshCost ?? 15)} ${esc(eco.currencySymbol || 'G')})`
                }
              </button>
            </div>
          </div>

          ${actorTabs.length > 1 ? `
            <div class="chip-bar" style="margin-bottom:8px;">
              ${actorTabs.map((t) => `
                <button type="button" class="filter-chip${app.activeShopActorId === t.id ? ' active' : ''}" data-shop-actor="${esc(t.id)}">
                  🏪 ${esc(t.shopName)}
                </button>
              `).join('')}
            </div>
          ` : ''}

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

          <div class="kicker" style="margin:14px 0 6px;">MY INVENTORY · 当前小队背包 (${inv.length})</div>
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
            : '<div style="font-size:12px;color:var(--text-muted);">背包暂无道具。</div>'
          }
        </section>

        ${enabledExtraMods.length ? `
          <section class="hud-card trpg-card">
            <div class="kicker" style="margin-bottom:6px;">🧩 ACTIVE TABLETOP MODULES · 已开启的热插拔桌游模块快捷操作</div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              ${enabledExtraMods.map(([mid]) => {
                const meta = app.engineMeta?.boardGameModules?.[mid] || {};
                return `<button type="button" class="btn btn-sm" data-run-board-mod="${esc(mid)}">${esc(meta.icon || '🧩')} ${esc(meta.shortName || meta.name || mid)} · 触发行动</button>`;
              }).join('')}
            </div>
          </section>
        ` : ''}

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

    panel.querySelectorAll('[data-shop-actor]').forEach((b) => {
      b.onclick = () => {
        app.activeShopActorId = b.getAttribute('data-shop-actor');
        renderShopAndCardsTab(panel, app.state);
      };
    });
    panel.querySelectorAll('[data-shop-cat]').forEach((b) => {
      b.onclick = () => { app.shopCategoryFilter = b.getAttribute('data-shop-cat'); renderShopAndCardsTab(panel, app.state); };
    });
    panel.querySelector('#btn-shop-refresh').onclick = () =>
      runPlayerAction('shop-refresh', { actorId: app.activeShopActorId, trigger: 'cooldown-gold' });
    const cardRefBtn = panel.querySelector('#btn-shop-refresh-card');
    if (cardRefBtn) {
      cardRefBtn.onclick = () => runPlayerAction('shop-refresh', { actorId: app.activeShopActorId, trigger: 'card-charge' });
    }
    const condRefBtn = panel.querySelector('#btn-shop-refresh-cond');
    if (condRefBtn) {
      condRefBtn.onclick = () => runPlayerAction('shop-refresh', { actorId: app.activeShopActorId, trigger: 'condition-charge' });
    }
    const vouchRefBtn = panel.querySelector('#btn-shop-refresh-voucher');
    if (vouchRefBtn) {
      vouchRefBtn.onclick = () => runPlayerAction('shop-refresh', { actorId: app.activeShopActorId, trigger: 'voucher-item' });
    }
    panel.querySelectorAll('[data-buy-stock]').forEach((b) => {
      b.onclick = () => runPlayerAction('shop-buy', { actorId: app.activeShopActorId, stockId: b.getAttribute('data-buy-stock') });
    });
    panel.querySelectorAll('[data-run-board-mod]').forEach((b) => {
      b.onclick = () => runPlayerAction('board-module-action', {
        moduleId: b.getAttribute('data-run-board-mod'),
        moduleAction: 'trigger',
        actorId: app.activeShopActorId,
      });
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
    const dur = cfg.duration || { mode: 'feature-4h', targetNodes: 3, currentNode: 1, chapterIndex: 1 };
    const sRules = cfg.shopRules || { cooldownTurns: 4, autoRefreshEveryDays: 3, refreshOnCardGain: true, refreshByItemOrCondition: true, allowGoldRefreshAfterCooldown: true };
    const bMods = cfg.boardGameModules || {};
    const allModMeta = app.engineMeta?.boardGameModules || {};
    const bp = st.blueprint || {};
    const endings = bp.endings && typeof bp.endings === 'object' ? Object.entries(bp.endings) : [];
    const unlockedList = Array.isArray(bp.unlockedEndings) ? bp.unlockedEndings : [];
    const canEdit = isSelfHost();

    panel.innerHTML = `
      <div class="trpg-stack">
        <!-- 5 One-Click Director Presets & Live Duration Switcher -->
        <section class="hud-card trpg-card">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:10px;">
            <div>
              <div class="kicker">DIRECTOR PRESETS & LIVE DURATION · 导演预设与游玩时长热切换</div>
              <h3 style="margin:3px 0 0;">全景世界参数、赛制节奏与 12 款桌游模块 ${canEdit ? '' : '<span class="hud-badge">仅房主可修改</span>'}</h3>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button type="button" class="btn btn-sm" id="btn-dir-scoreboard">🏆 战绩排行结算</button>
              <button type="button" class="btn btn-sm btn-primary" id="btn-dir-advance-stage" ${canEdit ? '' : 'disabled'}>⏭ 推进节点/开启下章</button>
              <button type="button" class="btn btn-sm btn-gold" id="btn-test-random-event" ${canEdit ? '' : 'disabled'}>⚡ 抽取突发事件</button>
            </div>
          </div>
          <div class="chip-bar" style="margin-bottom:8px;">
            ${[
              ['balanced', '⚖ 均衡标准跑团 (默认)'],
              ['infinite-flow', '🚀 无限流大跨度闯关'],
              ['chaos-fun', '🎲 高随机混沌乐子团'],
              ['slow-immersive', '🍵 沉浸慢炖生活羁绊'],
              ['hardcore-abyss', '💀 硬核绝境求生'],
            ].map(([id, label]) => `<button type="button" class="btn btn-sm ${cfg.presetId === id ? 'btn-primary' : ''}" data-dir-preset="${id}" ${canEdit ? '' : 'disabled'}>${label}</button>`).join('')}
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
            <span class="kicker">⏱ 当前赛制：</span>
            ${[
              ['short-sprint', '⚡ 2–3h 速通排行'],
              ['feature-4h', '🎬 3–5h 黄金剧场'],
              ['multi-day', '🏛 多日长线战役'],
              ['endless-chapters', '♾ 无限章节爽玩'],
            ].map(([id, label]) => `<button type="button" class="filter-chip${dur.mode === id ? ' active' : ''}" data-dir-duration="${id}" ${canEdit ? '' : 'disabled'}>${label}</button>`).join('')}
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
            <label style="display:flex;align-items:center;gap:8px;font-size:12px;cursor:pointer;margin-bottom:5px;">
              <input type="checkbox" name="maskExactAffinity" ${fog.maskExactAffinity !== false ? 'checked' : ''} ${canEdit ? '' : 'disabled'} />
              <span>底牌档案：隐藏精确好感度数字（仅展示自然神态观察评语）</span>
            </label>
            <label style="display:flex;align-items:center;gap:8px;font-size:12px;cursor:pointer;">
              <input type="checkbox" name="trustGatedSheet" ${fog.trustGatedSheet !== false ? 'checked' : ''} ${canEdit ? '' : 'disabled'} />
              <span>信赖度分级解锁同伴数值/物品/技能（25/45/65，支持🔍技能验真）</span>
            </label>
          </div>

          <div class="hud-card trpg-card">
            <div class="kicker" style="margin-bottom:8px;">5 · 🏪 个人专属商店刷新规则 & 👑 Boss 终局</div>
            <div class="form-grid-2">
              <div class="form-field"><label>常规刷新冷却（回合）</label><input type="number" class="hud-input mono" name="shopCooldown" min="0" max="30" value="${esc(sRules.cooldownTurns ?? 4)}" ${canEdit ? '' : 'disabled'} /></div>
              <div class="form-field"><label>自动补货周期（世界天数）</label><input type="number" class="hud-input mono" name="shopAutoDays" min="0" max="30" value="${esc(sRules.autoRefreshEveryDays ?? 3)}" ${canEdit ? '' : 'disabled'} /></div>
            </div>
            <div style="display:flex;gap:10px;flex-wrap:wrap;font-size:12px;margin-bottom:8px;">
              <label style="display:flex;align-items:center;gap:4px;cursor:pointer;"><input type="checkbox" name="shopOnCard" ${sRules.refreshOnCardGain !== false ? 'checked' : ''} ${canEdit ? '' : 'disabled'} /><span>🃏 得卡共鸣刷新</span></label>
              <label style="display:flex;align-items:center;gap:4px;cursor:pointer;"><input type="checkbox" name="shopAllowGold" ${sRules.allowGoldRefreshAfterCooldown !== false ? 'checked' : ''} ${canEdit ? '' : 'disabled'} /><span>允许冷却后金币刷新</span></label>
            </div>
            <div class="form-grid-2">
              <div class="form-field"><label>幕后主宰名号</label><input type="text" class="hud-input" name="bossName" value="${esc(boss.name || '未知幕后主宰')}" ${canEdit ? '' : 'disabled'} /></div>
              <div class="form-field"><label>阶段数</label><input type="number" class="hud-input mono" name="bossPhases" min="1" max="4" value="${esc(boss.phases ?? 2)}" ${canEdit ? '' : 'disabled'} /></div>
            </div>
            ${renderMeter(`终局降临 (${boss.doomClock?.label || '危机'})`, boss.doomClock?.value ?? 0, boss.doomClock?.max ?? 8, '')}
            ${canEdit ? `<button type="submit" class="btn btn-primary" style="width:100%;margin-top:10px;">💾 保存全部导演与商店规则</button>` : ''}
          </div>
        </form>

        <!-- 12 Hot-Swappable Tabletop / Board-Game Modules -->
        <section class="hud-card trpg-card">
          <div class="kicker" style="margin-bottom:4px;">🧩 12 HOT-SWAPPABLE BOARD-GAME MODULES · 12 款热插拔桌游 / 派对机制模块</div>
          <p style="margin:0 0 8px;font-size:12px;color:var(--text-secondary);">所有模块均可随时热开/热关，绝不强迫每回合掷骰或合作团放逐。狼人杀放逐仅在开启「狼人杀」模块时生效。</p>
          <div class="shop-grid">
            ${Object.entries(allModMeta).map(([mid, meta]) => {
              const isOn = Boolean(bMods[mid]?.enabled);
              return `
                <div class="shop-item-card" style="${isOn ? 'border-color:var(--cyan-bright);' : ''}">
                  <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                    <strong>${esc(meta.icon || '🧩')} ${esc(meta.shortName || meta.name || mid)}</strong>
                    <button type="button" class="btn btn-sm ${isOn ? 'btn-primary' : ''}" data-toggle-bmod="${esc(mid)}" data-bmod-next="${isOn ? '0' : '1'}" ${canEdit ? '' : 'disabled'}>
                      ${isOn ? '✅ 已启用' : '关闭'}
                    </button>
                  </div>
                  <div style="font-size:11.5px;color:var(--text-secondary);margin-top:4px;">${esc(meta.description || meta.summary || '')}</div>
                </div>
              `;
            }).join('')}
          </div>
        </section>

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
    panel.querySelectorAll('[data-dir-duration]').forEach((b) => {
      b.onclick = () => runPlayerAction('duration-update', { mode: b.getAttribute('data-dir-duration') }, '游玩时长赛制已实时切换！');
    });
    panel.querySelectorAll('[data-toggle-bmod]').forEach((b) => {
      b.onclick = () => runPlayerAction('board-module-toggle', {
        moduleId: b.getAttribute('data-toggle-bmod'),
        enabled: b.getAttribute('data-bmod-next') === '1',
      });
    });

    const dirScoreBtn = panel.querySelector('#btn-dir-scoreboard');
    if (dirScoreBtn) dirScoreBtn.onclick = () => openScoreboardModal(app.activeRoomCode, app.playerToken);

    const dirAdvBtn = panel.querySelector('#btn-dir-advance-stage');
    if (dirAdvBtn) dirAdvBtn.onclick = () => runPlayerAction('advance-stage', {}, '已推进关卡节点 / 开启下一章！');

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
              trustGatedSheet: fd.get('trustGatedSheet') === 'on',
            },
            shopRules: {
              cooldownTurns: Number(fd.get('shopCooldown')) || 0,
              autoRefreshEveryDays: Number(fd.get('shopAutoDays')) || 0,
              refreshOnCardGain: fd.get('shopOnCard') === 'on',
              allowGoldRefreshAfterCooldown: fd.get('shopAllowGold') === 'on',
            },
            boss: {
              name: String(fd.get('bossName') || '').trim(),
              phases: Number(fd.get('bossPhases')) || 2,
            },
          },
        }, '导演与商店规则已保存！');
      };
    }

    const ngBtn = panel.querySelector('#btn-ng-plus-reset');
    if (ngBtn) {
      ngBtn.onclick = () => runPlayerAction('new-game-plus', {}, '已保留结局图鉴并开启二周目第 1 幕！');
    }
  }

  /* ---- Tabs 6-9: Clues, Choices, Journal Log, Dice Rolls (with Host Delete) */

  async function runSceneManage(payload, okMsg) {
    if (!app.activeRoomCode) return;
    try {
      const res = await apiRequest(`rooms/${app.activeRoomCode}/scene-manage`, {
        method: 'POST',
        playerToken: app.playerToken || undefined,
        body: payload,
      });
      app.room = res.room;
      app.state = res.state;
      showToast(okMsg || '已删除条目');
      renderPlayWorkspace();
    } catch (err) {
      showToast(err.message, true);
    }
  }

  function renderCluesTab(panel, st) {
    const clues = Array.isArray(st.clues) ? st.clues : [];
    const canDel = isSelfHost();
    if (!clues.length) {
      panel.innerHTML = `<div class="hud-card trpg-card empty-box"><p class="empty-title">线索簿目前还是空白</p></div>`;
      return;
    }
    panel.innerHTML = `<div class="trpg-stack">${clues.map((c, idx) => `
      <article class="hud-card trpg-card">
        <div class="clue-row" style="align-items:flex-start;">
          <div class="seq-pill">${String(idx + 1).padStart(2, '0')}</div>
          <div style="flex:1;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
              <div><strong>${esc(c.title)}</strong> ${c.status ? `<span class="hud-badge hud-badge--accent">${esc(c.status)}</span>` : ''}</div>
              ${canDel ? `<button type="button" class="btn btn-sm btn-ghost" data-del-clue="${esc(c.id || '')}" data-del-clue-title="${esc(c.title || '')}">🗑 删除</button>` : ''}
            </div>
            <p style="margin:6px 0 0;color:var(--text-secondary);">${esc(c.detail)}</p>
          </div>
        </div>
      </article>
    `).join('')}</div>`;
    panel.querySelectorAll('[data-del-clue]').forEach((b) => {
      b.onclick = () => runSceneManage({ action: 'delete-clue', id: b.getAttribute('data-del-clue') || undefined, title: b.getAttribute('data-del-clue-title') || undefined }, '已删除该线索');
    });
  }

  function renderChoicesTab(panel, st) {
    const history = Array.isArray(st.choiceHistory) ? st.choiceHistory.slice().reverse() : [];
    const canDel = isSelfHost();
    if (!history.length) {
      panel.innerHTML = `<div class="hud-card trpg-card empty-box"><p class="empty-title">还没有抉择与行动记录</p></div>`;
      return;
    }
    panel.innerHTML = `<div class="trpg-stack">${history.map((item) => `
      <article class="hud-card trpg-card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <span class="kicker">#${esc(item.seq ?? '—')} · ${esc([item.act, item.sceneTitle].filter(Boolean).join(' · '))}</span>
          <div style="display:flex;gap:6px;align-items:center;">
            <span class="hud-badge">${esc(fmtTime(item.time))}</span>
            ${canDel ? `<button type="button" class="btn btn-sm btn-ghost" data-del-choice-id="${esc(item.id || '')}" data-del-choice-seq="${esc(item.seq ?? '')}">🗑 删除</button>` : ''}
          </div>
        </div>
        <p style="margin:6px 0 0;">${esc(item.text || '')}</p>
      </article>
    `).join('')}</div>`;
    panel.querySelectorAll('[data-del-choice-id]').forEach((b) => {
      b.onclick = () => runSceneManage({
        action: 'delete-choice',
        id: b.getAttribute('data-del-choice-id') || undefined,
        seq: b.getAttribute('data-del-choice-seq') ? Number(b.getAttribute('data-del-choice-seq')) : undefined,
      }, '已删除该抉择记录');
    });
  }

  function renderLogTab(panel, st) {
    const entries = Array.isArray(st.log) ? st.log.slice().reverse() : [];
    const canDel = isSelfHost();
    if (!entries.length) {
      panel.innerHTML = `<div class="hud-card trpg-card empty-box"><p class="empty-title">战报尚未开启</p></div>`;
      return;
    }
    panel.innerHTML = `<div class="hud-card trpg-card">${entries.map((e) => `
      <div class="log-row">
        <div class="seq-pill">#${esc(e.seq ?? '—')}</div>
        <div style="flex:1;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
            <div><strong>${esc(e.title || e.kind || '记录')}</strong> <span style="font-size:12px;color:var(--text-muted);margin-left:6px;">${esc(fmtTime(e.time))}</span></div>
            ${canDel ? `<button type="button" class="btn btn-sm btn-ghost" data-del-log-seq="${esc(e.seq ?? '')}">🗑 删除</button>` : ''}
          </div>
          <p style="margin:5px 0 0;white-space:pre-wrap;">${esc(e.text || '')}</p>
        </div>
      </div>
    `).join('')}</div>`;
    panel.querySelectorAll('[data-del-log-seq]').forEach((b) => {
      b.onclick = () => runSceneManage({ action: 'delete-log', seq: Number(b.getAttribute('data-del-log-seq')) }, '已删除该战报记录');
    });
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
    updateViewModeButton();
    checkServerGithubUpdate(true);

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
