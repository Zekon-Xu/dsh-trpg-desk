/**
 * TRPG Desk Desktop v2.3.2 — Top Dual-Backend Connection Bar, Solo Hybrid Continuity, Config Import/Export & Appearance Tuner
 *
 * Mounted automatically inside the Standalone Desktop Application window.
 * Supports:
 *   1. 「💻 本机独立引擎模式」 (Local Embedded Mega-Engine + DSH cordis.patch.yml auto-discovery + Thinking-OFF default)
 *   2. 「🌐 直连远端巨型服务端模式」 with Dynamic Hybrid Continuity:
 *      - Connect -> Auto-syncs local saves up to Server (/api/sync/handshake), Server takes over
 *      - Disconnect -> Seamlessly falls back to local offline execution ("offline-detached")
 *      - Reconnect -> Auto-reconnects, Server backs up old save in backups/ and adopts newer client save!
 *   3. 「🎨 外观」 13px native system-sans high-density Starfield Glass quick tuner
 */
(function initTrpgDesktopShell() {
  if (window.__TRPG_DESKTOP_SHELL_MOUNTED__) return;
  window.__TRPG_DESKTOP_SHELL_MOUNTED__ = true;

  const DESKTOP_HEADER = {
    'Content-Type': 'application/json',
    'x-trpg-desktop-action': 'desktop-ui',
  };
  const APPEARANCE_KEY = 'trpg_desktop_appearance_v21';

  const FONT_FAMILIES = {
    'system-sans': 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "HarmonyOS Sans SC", "Microsoft YaHei UI", sans-serif',
    'maple-mono': '"Maple Mono CN", "JetBrains Mono", "Cascadia Mono", Consolas, monospace',
    'classic-serif': '"Noto Serif SC", "Source Han Serif SC", "Songti SC", SimSun, Georgia, serif',
    'sci-mono': '"Cascadia Code", "Fira Code", Consolas, "PingFang SC", monospace',
  };

  function loadSavedAppearance() {
    try {
      const raw = localStorage.getItem(APPEARANCE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return {
            fontSize: Math.min(20, Math.max(11, Number(parsed.fontSize) || 13)),
            fontFamily: FONT_FAMILIES[parsed.fontFamily] ? parsed.fontFamily : 'system-sans',
            density: ['compact', 'standard', 'relaxed'].includes(parsed.density) ? parsed.density : 'compact',
            theme: ['starfield-glass', 'pure-glass', 'abyss-dark', 'parchment-gold', 'cyber-grid'].includes(parsed.theme)
              ? parsed.theme
              : 'starfield-glass',
            cardAlpha: Math.min(98, Math.max(30, Number(parsed.cardAlpha) || 68)),
          };
        }
      }
    } catch {
      // Ignore storage access errors
    }
    return {
      fontSize: 13,
      fontFamily: 'system-sans',
      density: 'compact',
      theme: 'starfield-glass',
      cardAlpha: 68,
    };
  }

  let shellState = {
    status: null,
    drawerMode: null, // null | 'local' | 'remote' | 'appearance' | 'update' | 'vault'
    selectedProviderId: 'deepseek',
    selectedDshProviderId: '',
    feedbackText: '',
    lastBannerTimestamp: '',
    dismissedBannerAt: '',
    updateInfo: null,
    updateBusy: false,
    vaultSlots: [],
    vaultTarget: '',
    appearance: loadSavedAppearance(),
  };

  function applyAppearanceToDom() {
    const ap = shellState.appearance;
    const rootEl = document.documentElement;
    const familyCss = FONT_FAMILIES[ap.fontFamily] || FONT_FAMILIES['system-sans'];
    const alphaFloat = (ap.cardAlpha / 100).toFixed(2);

    rootEl.style.setProperty('--trpg-desktop-font-size', `${ap.fontSize}px`);
    rootEl.style.setProperty('--trpg-base-font-size', `${ap.fontSize}px`);
    rootEl.style.setProperty('--trpg-font-size', `${ap.fontSize}px`);
    rootEl.style.setProperty('--trpg-desktop-font-family', familyCss);
    rootEl.style.setProperty('--trpg-font-family', familyCss);
    rootEl.style.setProperty('--trpg-desktop-card-alpha', alphaFloat);
    rootEl.style.setProperty('--trpg-card-alpha', alphaFloat);
    rootEl.setAttribute('data-dt-density', ap.density);
    rootEl.setAttribute('data-dt-theme', ap.theme);

    try {
      localStorage.setItem(APPEARANCE_KEY, JSON.stringify(ap));
    } catch {
      // Ignore
    }
  }

  async function desktopFetchJson(url, options = {}) {
    const resp = await fetch(url, {
      ...options,
      headers: {
        ...DESKTOP_HEADER,
        ...(options.headers || {}),
      },
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok || data.ok === false) {
      throw new Error(data.message || `请求失败 (HTTP ${resp.status})`);
    }
    return data;
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function createBarRoot() {
    const bar = document.createElement('div');
    bar.id = 'trpg-desktop-bar';
    bar.className = 'trpg-desktop-bar';
    document.body.insertBefore(bar, document.body.firstChild);
    return bar;
  }

  function showDesktopToast(message, kind = 'ok') {
    if (!message) return;
    let host = document.getElementById('trpg-desktop-toast-host');
    if (!host) {
      host = document.createElement('div');
      host.id = 'trpg-desktop-toast-host';
      host.className = 'trpg-desktop-toast-host';
      host.setAttribute('aria-live', 'polite');
      document.body.appendChild(host);
    }
    const toast = document.createElement('div');
    toast.className = `trpg-desktop-toast trpg-desktop-toast--${kind}`;
    const prefix = kind === 'err' ? '❌ ' : (kind === 'warn' ? '⚠️ ' : (kind === 'info' ? '⚡ ' : '✅ '));
    const text = /^(✅|⚡|⚠️|⚠|❌|🟢|🟠|💻|🌐|📂|💰)/.test(message) ? message : `${prefix}${message}`;
    toast.textContent = text;
    host.appendChild(toast);
    while (host.children.length > 3) {
      host.removeChild(host.firstChild);
    }
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transition = 'opacity 0.2s ease';
      setTimeout(() => {
        if (toast.parentNode) toast.parentNode.removeChild(toast);
      }, 220);
    }, 3200);
  }

  function flashButtonOk(btn) {
    if (!btn || !btn.classList) return;
    btn.classList.add('is-flash-ok');
    setTimeout(() => btn.classList.remove('is-flash-ok'), 420);
  }

  function findProviderPreset(catalog, id) {
    if (!Array.isArray(catalog)) return null;
    return catalog.find((p) => p.id === id) || catalog[0] || null;
  }

  function triggerMainAppRefresh() {
    const refreshBtn = document.getElementById('btn-refresh-console');
    if (refreshBtn) {
      try {
        refreshBtn.click();
      } catch {
        // Ignore
      }
    }
    window.dispatchEvent(new CustomEvent('trpg-desktop-backend-changed', {
      detail: shellState.status,
    }));
  }

  function renderBar(root) {
    const st = shellState.status;
    if (!st) {
      root.innerHTML = `
        <div class="trpg-desktop-bar__inner">
          <div class="trpg-desktop-brand">
            <span class="trpg-desktop-badge">TRPG DESK DESKTOP v2.3.2</span>
            <span>正在连接桌面双模宿主引擎…</span>
          </div>
        </div>
      `;
      return;
    }

    const isRemote = st.mode === 'remote';
    const isDetached = isRemote && st.syncStatus === 'offline-detached';
    const llm = (st.localEngine && st.localEngine.llm) || {};
    const thinkingFast = llm.thinkingMode !== 'on';
    const remoteUrl = (st.remoteEngine && st.remoteEngine.httpBase) || '';
    const lastProbe = st.remoteEngine && st.remoteEngine.lastProbe;
    const continuity = st.continuity || {};
    const dirtyCount = continuity.dirtyOfflineCount || 0;
    const banner = continuity.lastReconnectBanner;

    let statusPillHtml = '';
    if (isRemote) {
      if (isDetached) {
        statusPillHtml = `
          <span class="trpg-desktop-pill trpg-desktop-pill--offline" title="远端暂不可达，已自动无缝降级至本机续玩">
            🟠 离线本地运行中${dirtyCount > 0 ? ` · ${dirtyCount} 个存档待回传` : ''}（重连自动备份云端并续接）
          </span>
          <button type="button" class="trpg-desktop-btn trpg-desktop-btn--amber" data-desktop-act="manual-resync">
            🔄 立即重连并同步
          </button>
        `;
      } else {
        statusPillHtml = `
          <span class="trpg-desktop-pill trpg-desktop-pill--remote" title="已自动同步本地存档并由远端巨型服务端托管运行">
            🟢 云端挂载中 · ${escapeHtml(remoteUrl || '服务端托管')}${lastProbe ? ` (${lastProbe.latencyMs}ms)` : ''}
          </span>
        `;
      }
    } else {
      statusPillHtml = `
        <span class="trpg-desktop-pill" title="本机内置引擎模型">
          🤖 ${escapeHtml(llm.model || 'deepseek-v4.1-flash-1214')} ${llm.hasApiKey ? `(${escapeHtml(llm.apiKeyMasked)})` : ''}
        </span>
        <span class="trpg-desktop-pill ${thinkingFast ? 'trpg-desktop-pill--fast' : ''}">
          ${thinkingFast ? '⚡ 关思考极速' : '🧠 思考开启'}
        </span>
      `;
    }

    const showBanner = banner && banner.message && banner.at !== shellState.dismissedBannerAt;
    const bannerHtml = showBanner
      ? `<div class="trpg-desktop-banner ${banner.detached ? 'trpg-desktop-banner--detached' : ''}">
           <span>${escapeHtml(banner.message)}</span>
           <div class="trpg-desktop-row">
             ${banner.detached ? '<button type="button" class="trpg-desktop-btn trpg-desktop-btn--amber" data-desktop-act="manual-resync">🔄 立即尝试重连</button>' : ''}
             <button type="button" class="trpg-desktop-btn" data-desktop-act="dismiss-banner">知道了</button>
           </div>
         </div>`
      : '';

    let drawerBodyHtml = '';
    if (shellState.drawerMode === 'remote') {
      drawerBodyHtml = renderRemoteDrawerHtml(st);
    } else if (shellState.drawerMode === 'appearance') {
      drawerBodyHtml = renderAppearanceDrawerHtml();
    } else if (shellState.drawerMode === 'update') {
      drawerBodyHtml = renderUpdateDrawerHtml(st);
    } else if (shellState.drawerMode === 'vault') {
      drawerBodyHtml = renderVaultDrawerHtml();
    } else if (shellState.drawerMode === 'local') {
      drawerBodyHtml = renderLocalDrawerHtml(st);
    }

    const upd = shellState.updateInfo;
    const hasNewVer = Boolean(upd && upd.hasUpdate && upd.latestVersion);
    const updateBtnLabel = hasNewVer ? `🔄 发现新版 v${escapeHtml(upd.latestVersion)}` : '🔄 检查更新';
    const updateBtnClass = hasNewVer ? 'trpg-desktop-btn trpg-desktop-btn--amber' : 'trpg-desktop-btn';

    root.innerHTML = `
      <div class="trpg-desktop-bar__inner">
        <div class="trpg-desktop-brand">
          <span class="trpg-desktop-badge">TRPG DESK DESKTOP · 独立桌面版 v${escapeHtml(st.version || '2.3.2')}</span>
        </div>

        <div class="trpg-desktop-seg" role="tablist" aria-label="引擎后端运行模式切换">
          <button type="button"
            class="trpg-desktop-seg__btn ${!isRemote ? 'is-active' : ''}"
            data-desktop-act="switch-local">
            💻 本机独立引擎模式
          </button>
          <button type="button"
            class="trpg-desktop-seg__btn ${isRemote ? (isDetached ? 'is-active is-detached' : 'is-active is-remote') : ''}"
            data-desktop-act="open-remote-drawer">
            🌐 直连远端巨型服务端模式
          </button>
        </div>

        <div class="trpg-desktop-tools">
          ${statusPillHtml}
          <button type="button" class="trpg-desktop-btn" data-desktop-act="toggle-vault-drawer" title="多槽位云端存档库与平行时空分支">
            💾 云端存档库
          </button>
          <button type="button" class="${updateBtnClass}" data-desktop-act="toggle-update-drawer" title="从 GitHub Releases 一键在线检查并更新桌面版">
            ${updateBtnLabel}
          </button>
          <button type="button" class="trpg-desktop-btn" data-desktop-act="toggle-appearance-drawer" title="字号、字体与星空毛玻璃通透度调节">
            🎨 外观 (${shellState.appearance.fontSize}px)
          </button>
          <button type="button" class="trpg-desktop-btn" data-desktop-act="toggle-config-drawer">
            ${isRemote ? '🔌 远端地址与同步' : '⚙ 本机模型与存档'}
          </button>
        </div>
      </div>
      ${bannerHtml}
      <div class="trpg-desktop-drawer ${shellState.drawerMode ? '' : 'is-hidden'}" id="trpg-desktop-drawer">
        ${drawerBodyHtml}
      </div>
    `;

    bindBarEvents(root);
  }

  function renderVaultDrawerHtml() {
    const slots = Array.isArray(shellState.vaultSlots) ? shellState.vaultSlots : [];
    const target = shellState.vaultTarget || '本机存档库';

    const slotRows = slots.length > 0
      ? slots.slice(0, 12).map((s) => {
          const kindBadge = s.slotKind === 'parallel-branch'
            ? '🌿 平行时空'
            : (s.slotKind === 'auto-sync' ? '☁ 自动同步' : '💾 手动存档');
          return `
            <div class="trpg-desktop-status-msg" style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
              <div>
                <strong>${kindBadge}</strong> · ${escapeHtml(s.label || s.title || s.slotId)}
                <span style="opacity:0.8;">(${escapeHtml(s.sceneTitle || '未命名场景')} · 修订 #${escapeHtml(String(s.revision || 1))}${s.branchName ? ` · ${escapeHtml(s.branchName)}` : ''})</span>
              </div>
              <div class="trpg-desktop-row">
                <button type="button" class="trpg-desktop-btn" data-vault-download="${escapeHtml(s.slotId)}">⬇️ 下载到本地离线玩</button>
                <button type="button" class="trpg-desktop-btn" data-vault-delete="${escapeHtml(s.slotId)}">🗑 删除</button>
              </div>
            </div>
          `;
        }).join('')
      : '<div class="trpg-desktop-note">当前存档库暂无槽位，可点击上方按钮立即备份当前单人进度！</div>';

    return `
      <div class="trpg-desktop-drawer__grid">
        <div class="trpg-desktop-card">
          <h4>
            <span>💾 云端存档库（多槽位 & 平行时空分支 · ${escapeHtml(target)}）</span>
            <button type="button" class="trpg-desktop-btn" data-desktop-act="close-drawer">收起</button>
          </h4>
          <div class="trpg-desktop-row" style="margin-bottom:8px;">
            <input id="dt-vault-label" class="trpg-desktop-input" type="text" placeholder="可选备注（如：失物仓库分支前）" style="min-width:210px;" />
            <button type="button" class="trpg-desktop-btn trpg-desktop-btn--primary" data-desktop-act="vault-snapshot">
              📸 备份当前进度到云端槽位
            </button>
            <button type="button" class="trpg-desktop-btn" data-desktop-act="vault-branch">
              🌿 上传为新平行时空分支
            </button>
            <button type="button" class="trpg-desktop-btn" data-desktop-act="vault-refresh">
              🔄 刷新列表
            </button>
          </div>
          ${slotRows}
          ${shellState.feedbackText ? `<div class="trpg-desktop-status-msg">${escapeHtml(shellState.feedbackText)}</div>` : ''}
        </div>
      </div>
    `;
  }

  function renderUpdateDrawerHtml(st) {
    const upd = shellState.updateInfo;
    const cur = (st && st.version) || '2.3.0';
    const hasNew = Boolean(upd && upd.hasUpdate);
    const notesPreview = upd && upd.releaseNotes
      ? upd.releaseNotes.slice(0, 600) + (upd.releaseNotes.length > 600 ? '…' : '')
      : '';

    return `
      <div class="trpg-desktop-drawer__grid">
        <div class="trpg-desktop-card">
          <h4>
            <span>🔄 在线检查与一键更新（GitHub Releases · 自动 SHA-256 校验）</span>
            <button type="button" class="trpg-desktop-btn" data-desktop-act="close-drawer">收起</button>
          </h4>
          <div class="trpg-desktop-note">
            当前版本：<strong>v${escapeHtml(cur)}</strong>
            ${upd ? ` · 云端最新版本：<strong>v${escapeHtml(upd.latestVersion || cur)}</strong>（${hasNew ? '🎉 发现新版本可升级' : '✅ 已是最新版本'}）` : ' · 点击下方按钮立即检查 GitHub Releases 最新版本'}
          </div>
          ${notesPreview ? `<pre class="trpg-desktop-status-msg" style="white-space:pre-wrap;max-height:140px;overflow:auto;">${escapeHtml(notesPreview)}</pre>` : ''}
          <div class="trpg-desktop-row" style="margin-top:8px;">
            <button type="button" class="trpg-desktop-btn" data-desktop-act="check-update-now">
              🔍 立即检查最新版本
            </button>
            ${upd && upd.asset ? `
              <button type="button" class="trpg-desktop-btn trpg-desktop-btn--primary" data-desktop-act="apply-update-now">
                ⬇ 下载并弹出 Windows 安装向导（保留全部存档）
              </button>
            ` : ''}
            ${upd && upd.releaseUrl ? `<a class="trpg-desktop-btn" href="${escapeHtml(upd.releaseUrl)}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;">↗ 查看 GitHub Release 页面</a>` : ''}
          </div>
          <div class="trpg-desktop-note">
            更新包下载至临时目录并通过 <code>SHA256SUMS.txt</code> 校验后自动弹出原生安装确认向导；所有存档与模型配置独立存放于操作系统用户数据目录，升级过程 100% 完整保留。
          </div>
          ${shellState.feedbackText ? `<div class="trpg-desktop-status-msg">${escapeHtml(shellState.feedbackText)}</div>` : ''}
        </div>
      </div>
    `;
  }

  function renderAppearanceDrawerHtml() {
    const ap = shellState.appearance;
    return `
      <div class="trpg-desktop-drawer__grid">
        <div class="trpg-desktop-card">
          <h4>
            <span>🎨 跑团台桌面外观与毛玻璃通透调节（默认 13px 原生清晰无衬线）</span>
            <button type="button" class="trpg-desktop-btn" data-desktop-act="close-drawer">收起</button>
          </h4>
          <div class="trpg-desktop-field">
            <label>基准字号：<strong>${ap.fontSize}px</strong>（快捷档位：紧凑 12px / 标准 13px [默认] / 适中 15px / 大字 17px）</label>
            <input id="dt-ap-fontsize" type="range" min="11" max="20" step="1" value="${ap.fontSize}" />
            <div class="trpg-desktop-chips">
              ${[12, 13, 15, 17].map((sz) => `<button type="button" class="trpg-desktop-chip ${ap.fontSize === sz ? 'is-selected' : ''}" data-ap-size="${sz}">${sz === 13 ? '标准 13px (默认)' : `${sz}px`}</button>`).join('')}
            </div>
          </div>
          <div class="trpg-desktop-field">
            <label>字体风格</label>
            <div class="trpg-desktop-chips">
              ${[
                ['system-sans', '原生清晰无衬线 (默认推荐)'],
                ['maple-mono', 'Maple Mono CN 等宽体'],
                ['classic-serif', '古典宋刻衬线'],
                ['sci-mono', '科幻终端等宽'],
              ].map(([k, lbl]) => `<button type="button" class="trpg-desktop-chip ${ap.fontFamily === k ? 'is-selected' : ''}" data-ap-font="${k}">${lbl}</button>`).join('')}
            </div>
          </div>
          <div class="trpg-desktop-field">
            <label>卡片毛玻璃不透明度：<strong>${ap.cardAlpha}%</strong>（默认 68%，透出星空极光背景）</label>
            <input id="dt-ap-alpha" type="range" min="30" max="98" step="2" value="${ap.cardAlpha}" />
            <div class="trpg-desktop-chips">
              ${[
                ['starfield-glass', '透出星空极光毛玻璃 (默认)'],
                ['pure-glass', '纯透极简 (42%)'],
                ['abyss-dark', '深渊纯黑高对比 (94%)'],
                ['parchment-gold', '古卷暗金羊皮'],
                ['cyber-grid', '赛博霓虹网格'],
              ].map(([k, lbl]) => `<button type="button" class="trpg-desktop-chip ${ap.theme === k ? 'is-selected' : ''}" data-ap-theme="${k}">${lbl}</button>`).join('')}
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function renderLocalDrawerHtml(st) {
    const catalog = st.providersCatalog || [];
    const llm = (st.localEngine && st.localEngine.llm) || {};
    const activePresetId = shellState.selectedProviderId || llm.providerPreset || 'deepseek';
    const preset = findProviderPreset(catalog, activePresetId);
    const dataDir = (st.localEngine && st.localEngine.dataDir) || '';
    const presetCount = (st.localEngine && st.localEngine.presetCount) || 28;

    const savedPresetsWithKey = Array.isArray(llm.savedPresetsWithKey) ? llm.savedPresetsWithKey : [];
    const activePresetHasKey = savedPresetsWithKey.includes(activePresetId) || (llm.hasApiKey && activePresetId === llm.providerPreset);

    const providerChips = catalog.map((p) => `
      <button type="button"
        class="trpg-desktop-chip ${!shellState.selectedDshProviderId && p.id === activePresetId ? 'is-selected' : ''}"
        data-provider-chip="${escapeHtml(p.id)}">
        ${escapeHtml(p.label)}${savedPresetsWithKey.includes(p.id) ? ' 🔑' : ''}
      </button>
    `).join('');

    const displayBaseUrl = (preset && preset.id !== llm.providerPreset && !shellState.selectedDshProviderId)
      ? preset.baseUrl
      : (llm.baseUrl || (preset && preset.baseUrl) || 'https://api.deepseek.com/v1');
    const displayModel = (preset && preset.id !== llm.providerPreset && !shellState.selectedDshProviderId)
      ? preset.defaultModel
      : (llm.model || (preset && preset.defaultModel) || 'deepseek-chat');
    const thinkingOff = llm.thinkingMode !== 'on';
    const discovered = Array.isArray(llm.discoveredProviders) ? llm.discoveredProviders : [];

    const discoveredHtml = discovered.length > 0
      ? `<div class="trpg-desktop-note" style="color:#8be0ff;margin-bottom:4px;">
           🔗 <strong>上方 · 本机 DSH 真实配置目录</strong>（自动读取 <code>cordis.patch.yml</code> 与凭证引用，一键切换不丢失下方预设 Key）：
         </div>
         <div class="trpg-desktop-chips">
           ${discovered.flatMap((dp) => (Array.isArray(dp.models) ? dp.models : []).map((m) => {
             const mid = typeof m === 'string' ? m : m.id;
             const mname = (typeof m === 'object' && m && m.name) ? m.name : mid;
             const isSelected = (shellState.selectedDshProviderId || llm.dshProviderId) === dp.id && llm.model === mid;
             return `<button type="button" class="trpg-desktop-chip ${isSelected ? 'is-selected' : ''}"
               data-discovered-provider="${escapeHtml(dp.id || '')}"
               data-discovered-base="${escapeHtml(dp.baseURL || dp.baseUrl || '')}"
               data-discovered-model="${escapeHtml(mid || '')}">
               ${escapeHtml(dp.displayName || dp.id || 'DSH')} · ${escapeHtml(mname || mid)}${isSelected ? ' ✓ 当前生效' : ''}
             </button>`;
           })).join('')}
         </div>`
      : '';

    return `
      <div class="trpg-desktop-drawer__grid">
        <div class="trpg-desktop-card">
          <h4>
            <span>💻 本机内置巨型引擎 · 大模型接口配置</span>
            <button type="button" class="trpg-desktop-btn" data-desktop-act="close-drawer">收起</button>
          </h4>
          ${discoveredHtml}
          <div class="trpg-desktop-note">常用大模型供应商预设（支持 DeepSeek-V4.1-Flash-1214 / Kimi-K2.7-Code / Qwen3.8-27b / GLM-5.3-Flash）：</div>
          <div class="trpg-desktop-chips">${providerChips}</div>

          <div class="trpg-desktop-field">
            <label for="dt-llm-base">OpenAI 兼容 API Base URL</label>
            <input id="dt-llm-base" class="trpg-desktop-input" type="text" value="${escapeHtml(displayBaseUrl)}" />
          </div>

          <div class="trpg-desktop-field">
            <label for="dt-llm-model">跑团主持模型 ID${preset && preset.models ? `（推荐：${escapeHtml(preset.models.join(' / '))}）` : ''}</label>
            <input id="dt-llm-model" class="trpg-desktop-input" type="text" value="${escapeHtml(displayModel)}" />
          </div>

          <div class="trpg-desktop-field">
            <label for="dt-llm-key">API Key（按供应商分别安全保存 ${activePresetHasKey ? `· 当前预设已保存 Key ${escapeHtml(llm.apiKeyMasked || '✓')}` : '· 未配置'}）</label>
            <input id="dt-llm-key" class="trpg-desktop-input" type="password" placeholder="${activePresetHasKey ? '已保存该供应商 Key（不修改请留空）' : '粘贴 sk-...（上方 DSH 目录或 Ollama 模式可留空）'}" />
          </div>

          <div class="trpg-desktop-field">
            <label>
              <input id="dt-thinking-off" type="checkbox" ${thinkingOff ? 'checked' : ''} />
              <strong>⚡ 关闭深度思考（默认开启 · 点选后极速生成下一拍剧情与检定）</strong>
            </label>
          </div>

          <div class="trpg-desktop-row">
            <button type="button" class="trpg-desktop-btn trpg-desktop-btn--primary" data-desktop-act="save-local-llm">
              💾 保存并启用本机引擎配置
            </button>
            <button type="button" class="trpg-desktop-btn" data-desktop-act="check-deepseek-balance">
              💰 查询 DeepSeek 余额
            </button>
            ${preset && preset.portalUrl ? `<a class="trpg-desktop-btn" href="${escapeHtml(preset.portalUrl)}" target="_blank" rel="noopener noreferrer" style="text-decoration:none;">🔑 获取官方 API Key</a>` : ''}
          </div>
          <div class="trpg-desktop-row" style="margin-top:6px;">
            <input id="dt-config-file-input" type="file" accept=".json,.yml,.yaml" style="display:none;" />
            <button type="button" class="trpg-desktop-btn" data-desktop-act="import-config-file">
              📥 一键上传导入配置 (JSON / YAML)
            </button>
            <button type="button" class="trpg-desktop-btn" data-desktop-act="export-config-file">
              📤 导出当前配置
            </button>
          </div>
          ${preset && preset.hint ? `<div class="trpg-desktop-note">${escapeHtml(preset.hint)}</div>` : ''}
        </div>

        <div class="trpg-desktop-card">
          <h4><span>📂 独立桌面版数据隔离与 28 套剧本库</span></h4>
          <div class="trpg-desktop-note">
            当前内置标准剧本库：<strong>${escapeHtml(String(presetCount))} 套带时长标签、大世界文本地图与鲜活 NPC 看板的动态世界观剧本（#1 默认旗舰《开局超豪华 S 级天赋，但怎么我剑谱是空白的？》+ 20 套跨题材世界 + #22–#28 七大桌游豪华专场）</strong> + 🎭 严格游玩视角隔离与 🔒 密码导演模式 + 🧑‍🤝‍🧑 NPC 支线与交易 + ✨ 局中三选一词条觉醒 + 🗺 自由探索与副本邀约 + 📡 多视角平行旁白。<br/>
            存档独立保存在操作系统用户数据目录（连接远端服务端时自动上云托管，断网自动回退本地续玩）：
          </div>
          <div class="trpg-desktop-field" style="margin-top:8px;">
            <label>本机独立持久化目录</label>
            <input class="trpg-desktop-input" type="text" readonly value="${escapeHtml(dataDir)}" />
          </div>
          <div class="trpg-desktop-row">
            <button type="button" class="trpg-desktop-btn" data-desktop-act="open-data-dir">📂 打开本地存档目录</button>
            <button type="button" class="trpg-desktop-btn" data-desktop-act="switch-remote-view">🌐 切换到远端服务端直连与云同步</button>
          </div>
          ${shellState.feedbackText ? `<div class="trpg-desktop-status-msg">${escapeHtml(shellState.feedbackText)}</div>` : ''}
        </div>
      </div>
    `;
  }

  function renderRemoteDrawerHtml(st) {
    const remote = st.remoteEngine || {};
    const saved = Array.isArray(remote.savedTargets) ? remote.savedTargets : [];
    const probe = remote.lastProbe;
    const continuity = st.continuity || {};
    const lastSync = continuity.lastSyncSummary;

    const savedChips = saved.length > 0
      ? `<div class="trpg-desktop-chips">
           ${saved.map((u) => `<button type="button" class="trpg-desktop-chip" data-saved-remote="${escapeHtml(u)}">${escapeHtml(u)}</button>`).join('')}
         </div>`
      : '';

    return `
      <div class="trpg-desktop-drawer__grid">
        <div class="trpg-desktop-card">
          <h4>
            <span>🌐 直连远端巨型服务端 & 离线分离无缝续接（局域网 / WireGuard / 公网跳板）</span>
            <button type="button" class="trpg-desktop-btn" data-desktop-act="close-drawer">收起</button>
          </h4>
          <div class="trpg-desktop-field">
            <label for="dt-remote-url">远端 Mega-Engine 服务端地址（支持 IP:端口 或含 /trpg-hub 子路径 URL）</label>
            <input id="dt-remote-url" class="trpg-desktop-input" type="text"
              placeholder="例如 203.0.113.10:19680 或 http://203.0.113.10/trpg-hub"
              value="${escapeHtml(remote.remoteUrl || '')}" />
          </div>
          ${savedChips}
          <div class="trpg-desktop-row">
            <button type="button" class="trpg-desktop-btn" data-desktop-act="probe-remote">
              ⚡ 测试连接与延迟
            </button>
            <button type="button" class="trpg-desktop-btn trpg-desktop-btn--primary" data-desktop-act="connect-remote">
              🌐 连接并自动同步存档上云托管
            </button>
            <button type="button" class="trpg-desktop-btn" data-desktop-act="manual-resync">
              🔄 立即重连并同步最新进度
            </button>
            <button type="button" class="trpg-desktop-btn" data-desktop-act="switch-local">
              💻 切回纯本机模式
            </button>
          </div>
          <div class="trpg-desktop-note">
            <strong>单人动态前后端无缝续接机制（仅限单人存档）</strong>：① 连上服务端自动将<strong>单人</strong>本地存档同步上云并交由服务端托管运行（本地实时镜像热备），多人联机房间保持独立会话绝不覆盖单人云档；② 若网络中断，单人存档自动无缝切回本机离线续玩不卡顿；③ 重连恢复时，服务端<strong>先自动备份云端旧档</strong>至 <code>backups/</code>，再采用本机离线最新进度无缝接管续跑！
          </div>
          ${probe ? `<div class="trpg-desktop-status-msg">✅ 最近测速：${escapeHtml(probe.httpBase)} · 延迟 ${probe.latencyMs}ms · 版本 v${escapeHtml(probe.version)} · 活跃房间 ${probe.roomCount}</div>` : ''}
          ${lastSync ? `<div class="trpg-desktop-status-msg">🔄 最近云同步：已同步 ${lastSync.totalSynced} 个跑团存档（离线续接覆盖 ${lastSync.adoptedOfflineCount || 0} 个）</div>` : ''}
          ${shellState.feedbackText ? `<div class="trpg-desktop-status-msg">${escapeHtml(shellState.feedbackText)}</div>` : ''}
        </div>
      </div>
    `;
  }

  function bindBarEvents(root) {
    const sizeRange = root.querySelector('#dt-ap-fontsize');
    if (sizeRange) {
      sizeRange.addEventListener('input', () => {
        shellState.appearance.fontSize = Number(sizeRange.value) || 13;
        applyAppearanceToDom();
        renderBar(root);
      });
    }

    const alphaRange = root.querySelector('#dt-ap-alpha');
    if (alphaRange) {
      alphaRange.addEventListener('input', () => {
        shellState.appearance.cardAlpha = Number(alphaRange.value) || 68;
        applyAppearanceToDom();
        renderBar(root);
      });
    }

    root.querySelectorAll('[data-ap-size]').forEach((btn) => {
      btn.addEventListener('click', () => {
        shellState.appearance.fontSize = Number(btn.getAttribute('data-ap-size')) || 13;
        applyAppearanceToDom();
        showDesktopToast(`字号已切换为 ${shellState.appearance.fontSize}px`, 'ok');
        renderBar(root);
      });
    });

    root.querySelectorAll('[data-ap-font]').forEach((btn) => {
      btn.addEventListener('click', () => {
        shellState.appearance.fontFamily = btn.getAttribute('data-ap-font') || 'system-sans';
        applyAppearanceToDom();
        showDesktopToast(`字体已切换：${btn.textContent.trim()}`, 'ok');
        renderBar(root);
      });
    });

    root.querySelectorAll('[data-ap-theme]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const theme = btn.getAttribute('data-ap-theme') || 'starfield-glass';
        shellState.appearance.theme = theme;
        if (theme === 'pure-glass') shellState.appearance.cardAlpha = 42;
        else if (theme === 'abyss-dark') shellState.appearance.cardAlpha = 94;
        else if (theme === 'starfield-glass') shellState.appearance.cardAlpha = 68;
        applyAppearanceToDom();
        showDesktopToast(`外观主题已切换：${btn.textContent.trim()}`, 'ok');
        renderBar(root);
      });
    });

    root.querySelectorAll('[data-discovered-model]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pId = btn.getAttribute('data-discovered-provider') || '';
        const bUrl = btn.getAttribute('data-discovered-base') || '';
        const mId = btn.getAttribute('data-discovered-model') || '';
        shellState.selectedDshProviderId = pId;
        if (pId) shellState.selectedProviderId = pId;
        const baseInput = root.querySelector('#dt-llm-base');
        const modelInput = root.querySelector('#dt-llm-model');
        if (baseInput && bUrl) baseInput.value = bUrl;
        if (modelInput && mId) modelInput.value = mId;
        showDesktopToast(`已选中 DSH 目录模型：${mId}（点击保存即刻切换）`, 'info');
      });
    });

    root.querySelectorAll('[data-provider-chip]').forEach((btn) => {
      btn.addEventListener('click', () => {
        shellState.selectedDshProviderId = '';
        shellState.selectedProviderId = btn.getAttribute('data-provider-chip');
        shellState.feedbackText = '';
        renderBar(root);
      });
    });

    root.querySelectorAll('[data-saved-remote]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const input = root.querySelector('#dt-remote-url');
        if (input) input.value = btn.getAttribute('data-saved-remote') || '';
      });
    });

    const cfgFileInput = root.querySelector('#dt-config-file-input');
    if (cfgFileInput) {
      cfgFileInput.addEventListener('change', async () => {
        const file = cfgFileInput.files && cfgFileInput.files[0];
        if (!file) return;
        try {
          const rawText = await file.text();
          const res = await desktopFetchJson('/api/desktop/config/import', {
            method: 'POST',
            body: JSON.stringify({ rawText, filename: file.name }),
          });
          shellState.feedbackText = res.message || `✅ 已成功导入配置文件 ${file.name}`;
          showDesktopToast(shellState.feedbackText, 'ok');
          await refreshDesktopStatus(root);
        } catch (err) {
          shellState.feedbackText = `⚠ 导入失败：${err.message}`;
          showDesktopToast(shellState.feedbackText, 'err');
          renderBar(root);
        } finally {
          cfgFileInput.value = '';
        }
      });
    }

    root.querySelectorAll('[data-vault-download]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const slotId = btn.getAttribute('data-vault-download') || '';
        btn.setAttribute('data-busy', 'true');
        try {
          const res = await desktopFetchJson('/api/desktop/vault/download', {
            method: 'POST',
            body: JSON.stringify({ slotId }),
          });
          shellState.feedbackText = res.message || '⬇️ 已下载存档到本地，可离线续玩！';
          showDesktopToast(shellState.feedbackText, 'ok');
          renderBar(root);
          triggerMainAppRefresh();
        } catch (err) {
          shellState.feedbackText = `⚠ ${err.message}`;
          showDesktopToast(shellState.feedbackText, 'err');
          renderBar(root);
        } finally {
          btn.removeAttribute('data-busy');
        }
      });
    });

    root.querySelectorAll('[data-vault-delete]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const slotId = btn.getAttribute('data-vault-delete') || '';
        btn.setAttribute('data-busy', 'true');
        try {
          await desktopFetchJson(`/api/desktop/vault/${encodeURIComponent(slotId)}`, {
            method: 'DELETE',
          });
          showDesktopToast('已删除云端存档槽位', 'ok');
          const list = await desktopFetchJson('/api/desktop/vault', { method: 'GET' });
          shellState.vaultSlots = list.slots || [];
          renderBar(root);
        } catch (err) {
          showDesktopToast(`删除失败：${err.message}`, 'err');
        } finally {
          btn.removeAttribute('data-busy');
        }
      });
    });

    root.querySelectorAll('[data-desktop-act]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const act = btn.getAttribute('data-desktop-act');
        btn.setAttribute('data-busy', 'true');
        try {
          if (act === 'close-drawer') {
            shellState.drawerMode = null;
            renderBar(root);
            return;
          }

          if (act === 'dismiss-banner') {
            const b = shellState.status && shellState.status.continuity && shellState.status.continuity.lastReconnectBanner;
            if (b && b.at) shellState.dismissedBannerAt = b.at;
            renderBar(root);
            return;
          }

          if (act === 'toggle-appearance-drawer') {
            shellState.drawerMode = shellState.drawerMode === 'appearance' ? null : 'appearance';
            renderBar(root);
            return;
          }

          if (act === 'toggle-vault-drawer' || act === 'vault-refresh') {
            if (act === 'toggle-vault-drawer') {
              shellState.drawerMode = shellState.drawerMode === 'vault' ? null : 'vault';
            }
            shellState.feedbackText = '';
            renderBar(root);
            if (shellState.drawerMode === 'vault') {
              const list = await desktopFetchJson('/api/desktop/vault', { method: 'GET' });
              shellState.vaultSlots = list.slots || [];
              shellState.vaultTarget = list.vaultTarget || '';
              if (act === 'vault-refresh') showDesktopToast(`已刷新存档库（共 ${shellState.vaultSlots.length} 个槽位）`, 'ok');
              renderBar(root);
            }
            return;
          }

          if (act === 'vault-snapshot' || act === 'vault-branch') {
            const labelEl = root.querySelector('#dt-vault-label');
            const label = labelEl ? labelEl.value.trim() : '';
            const mode = act === 'vault-branch' ? 'branch' : 'snapshot';
            const res = await desktopFetchJson('/api/desktop/vault/upload', {
              method: 'POST',
              body: JSON.stringify({ mode, label, branchName: label || undefined }),
            });
            shellState.feedbackText = res.message || '✅ 上传云端存档成功！';
            showDesktopToast(shellState.feedbackText, 'ok');
            const list = await desktopFetchJson('/api/desktop/vault', { method: 'GET' });
            shellState.vaultSlots = list.slots || [];
            renderBar(root);
            return;
          }

          if (act === 'toggle-update-drawer') {
            shellState.drawerMode = shellState.drawerMode === 'update' ? null : 'update';
            shellState.feedbackText = '';
            renderBar(root);
            if (shellState.drawerMode === 'update' && !shellState.updateInfo) {
              const info = await desktopFetchJson('/api/desktop/update/check', { method: 'GET' });
              shellState.updateInfo = info;
              showDesktopToast(info.hasUpdate ? `发现新版本 v${info.latestVersion}` : `当前已是最新版本 v${info.currentVersion}`, 'ok');
              renderBar(root);
            }
            return;
          }

          if (act === 'check-update-now') {
            shellState.feedbackText = '正在连接 GitHub Releases 检查最新版本…';
            renderBar(root);
            const info = await desktopFetchJson('/api/desktop/update/check', { method: 'GET' });
            shellState.updateInfo = info;
            shellState.feedbackText = info.hasUpdate
              ? `🎉 发现新版本 v${info.latestVersion}（当前 v${info.currentVersion}），可一键下载安装！`
              : `✅ 当前 v${info.currentVersion} 已是最新版本。`;
            showDesktopToast(shellState.feedbackText, 'ok');
            renderBar(root);
            return;
          }

          if (act === 'apply-update-now') {
            shellState.feedbackText = '正在下载更新包并校验 SHA-256，请稍候…';
            showDesktopToast('正在下载并校验桌面更新包…', 'info');
            renderBar(root);
            const res = await desktopFetchJson('/api/desktop/update/apply', {
              method: 'POST',
              body: '{}',
            });
            shellState.feedbackText = res.message || `✅ 已下载 v${res.targetVersion} 并启动更新向导！`;
            showDesktopToast(shellState.feedbackText, 'ok');
            renderBar(root);
            return;
          }

          if (act === 'toggle-config-drawer') {
            const target = (shellState.status && shellState.status.mode === 'remote') ? 'remote' : 'local';
            shellState.drawerMode = shellState.drawerMode === target ? null : target;
            shellState.feedbackText = '';
            renderBar(root);
            return;
          }

          if (act === 'open-remote-drawer' || act === 'switch-remote-view') {
            shellState.drawerMode = 'remote';
            shellState.feedbackText = '';
            renderBar(root);
            return;
          }

          if (act === 'switch-local') {
            await desktopFetchJson('/api/desktop/mode', {
              method: 'POST',
              body: JSON.stringify({ mode: 'local' }),
            });
            shellState.feedbackText = '已切换至 💻 本机独立引擎模式。';
            shellState.drawerMode = null;
            flashButtonOk(btn);
            showDesktopToast(shellState.feedbackText, 'ok');
            await refreshDesktopStatus(root);
            triggerMainAppRefresh();
            return;
          }

          if (act === 'manual-resync') {
            shellState.feedbackText = '正在探测远端服务端并同步离线最新存档…';
            showDesktopToast('正在重连并同步远端巨型服务端…', 'info');
            renderBar(root);
            const res = await desktopFetchJson('/api/desktop/resync', {
              method: 'POST',
              body: '{}',
            });
            shellState.feedbackText = (res.banner && res.banner.message) || '✅ 已成功重连并同步至远端巨型服务端！';
            showDesktopToast(shellState.feedbackText, 'ok');
            await refreshDesktopStatus(root);
            triggerMainAppRefresh();
            return;
          }

          if (act === 'probe-remote') {
            const urlInput = root.querySelector('#dt-remote-url');
            const remoteUrl = urlInput ? urlInput.value.trim() : '';
            shellState.feedbackText = '正在探测远端巨型服务端…';
            renderBar(root);
            const probe = await desktopFetchJson('/api/desktop/probe-remote', {
              method: 'POST',
              body: JSON.stringify({ remoteUrl }),
            });
            if (shellState.status && shellState.status.remoteEngine) {
              shellState.status.remoteEngine.remoteUrl = probe.httpBase;
              shellState.status.remoteEngine.lastProbe = probe;
            }
            shellState.feedbackText = `连接畅通：${probe.httpBase} (${probe.latencyMs}ms，活跃房间 ${probe.roomCount})`;
            showDesktopToast(shellState.feedbackText, 'ok');
            renderBar(root);
            return;
          }

          if (act === 'connect-remote') {
            const urlInput = root.querySelector('#dt-remote-url');
            const remoteUrl = urlInput ? urlInput.value.trim() : '';
            const res = await desktopFetchJson('/api/desktop/mode', {
              method: 'POST',
              body: JSON.stringify({ mode: 'remote', remoteUrl }),
            });
            shellState.feedbackText = `🟢 已直连并同步存档至远端巨型服务端：${res.httpBase}`;
            shellState.drawerMode = null;
            showDesktopToast(shellState.feedbackText, 'ok');
            await refreshDesktopStatus(root);
            triggerMainAppRefresh();
            return;
          }

          if (act === 'save-local-llm') {
            const baseUrl = (root.querySelector('#dt-llm-base') || {}).value || '';
            const model = (root.querySelector('#dt-llm-model') || {}).value || '';
            const apiKey = (root.querySelector('#dt-llm-key') || {}).value || '';
            const thinkingOff = Boolean((root.querySelector('#dt-thinking-off') || {}).checked);

            await fetch('/api/llm-config', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                providerPreset: shellState.selectedDshProviderId ? 'custom' : (shellState.selectedProviderId || 'deepseek'),
                dshProviderId: shellState.selectedDshProviderId || '',
                baseUrl: baseUrl.trim(),
                model: model.trim(),
                apiKey: apiKey.trim(),
                thinkingMode: thinkingOff ? 'off' : 'on',
              }),
            }).then(async (r) => {
              const j = await r.json().catch(() => ({}));
              if (!r.ok || j.ok === false) throw new Error(j.message || '保存模型配置失败');
            });

            if (shellState.status && shellState.status.mode !== 'local') {
              await desktopFetchJson('/api/desktop/mode', {
                method: 'POST',
                body: JSON.stringify({ mode: 'local' }),
              });
            }
            shellState.feedbackText = `✅ 已保存本机大模型配置（${model.trim()} · ${thinkingOff ? '关闭深度思考' : '开启深度思考'}）。`;
            showDesktopToast(shellState.feedbackText, 'ok');
            await refreshDesktopStatus(root);
            return;
          }

          if (act === 'check-deepseek-balance') {
            shellState.feedbackText = '正在查询 DeepSeek 官方账户余额…';
            renderBar(root);
            const r = await fetch('/api/llm-balance');
            const j = await r.json().catch(() => ({}));
            if (!r.ok || j.ok === false) {
              throw new Error(j.message || '余额查询失败，请先保存有效的 DeepSeek 官方 API Key');
            }
            const infos = Array.isArray(j.balance_infos)
              ? j.balance_infos
              : (j.balance && Array.isArray(j.balance.balance_infos) ? j.balance.balance_infos : []);
            if (infos.length > 0) {
              const summary = infos
                .map((b) => `${b.currency || 'CNY'} 总余额 ${b.total_balance} (充值 ${b.topped_up_balance || '0'} + 赠金 ${b.granted_balance || '0'})`)
                .join(' / ');
              shellState.feedbackText = `💰 DeepSeek 账户余额：${summary}`;
            } else {
              shellState.feedbackText = `💰 DeepSeek 余额响应：${JSON.stringify(j)}`;
            }
            showDesktopToast(shellState.feedbackText, 'ok');
            renderBar(root);
            return;
          }

          if (act === 'import-config-file') {
            const inp = root.querySelector('#dt-config-file-input');
            if (inp) inp.click();
            return;
          }

          if (act === 'export-config-file') {
            const data = await desktopFetchJson('/api/desktop/config/export', { method: 'GET' });
            const blob = new Blob([`${JSON.stringify(data, null, 2)}\n`], { type: 'application/json;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `trpg-desk-config-v${(shellState.status && shellState.status.version) || '2.3.2'}.json`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            shellState.feedbackText = '📤 已导出 dsh-trpg-config-v1 配置文件。';
            showDesktopToast(shellState.feedbackText, 'ok');
            renderBar(root);
            return;
          }

          if (act === 'open-data-dir') {
            await desktopFetchJson('/api/desktop/open-data-dir', {
              method: 'POST',
              body: JSON.stringify({}),
            });
            shellState.feedbackText = '📂 已请求操作系统打开本地独立存档目录。';
            showDesktopToast(shellState.feedbackText, 'ok');
            renderBar(root);
          }
        } catch (err) {
          shellState.feedbackText = `⚠ ${err && err.message ? err.message : String(err)}`;
          showDesktopToast(shellState.feedbackText, 'err');
          renderBar(root);
        } finally {
          btn.removeAttribute('data-busy');
        }
      });
    });
  }

  async function refreshDesktopStatus(root) {
    try {
      const prevSyncStatus = shellState.status && shellState.status.syncStatus;
      const status = await desktopFetchJson('/api/desktop/status', { method: 'GET' });
      shellState.status = status;
      if (status.localEngine && status.localEngine.llm) {
        if (status.localEngine.llm.dshProviderId) {
          shellState.selectedDshProviderId = status.localEngine.llm.dshProviderId;
        }
        if (status.localEngine.llm.providerPreset) {
          shellState.selectedProviderId = status.localEngine.llm.providerPreset;
        }
      }
      renderBar(root);
      if (prevSyncStatus && prevSyncStatus !== status.syncStatus) {
        triggerMainAppRefresh();
      }
    } catch {
      // Non-fatal
    }
  }

  function boot() {
    applyAppearanceToDom();
    const root = createBarRoot();
    renderBar(root);
    refreshDesktopStatus(root);

    // Silent non-blocking GitHub Release update check after initial mount
    setTimeout(() => {
      desktopFetchJson('/api/desktop/update/check', { method: 'GET' })
        .then((info) => {
          shellState.updateInfo = info;
          if (info && info.hasUpdate) {
            renderBar(root);
          }
        })
        .catch(() => {});
    }, 3500);

    // Poll continuity status every 5s when remote mode is active so auto-reconnect & detach banners update live
    setInterval(() => {
      if (shellState.status && shellState.status.mode === 'remote') {
        refreshDesktopStatus(root);

    // Silent non-blocking GitHub Release update check after initial mount
    setTimeout(() => {
      desktopFetchJson('/api/desktop/update/check', { method: 'GET' })
        .then((info) => {
          shellState.updateInfo = info;
          if (info && info.hasUpdate) {
            renderBar(root);
          }
        })
        .catch(() => {});
    }, 3500);
      }
    }, 5000);

    // Lightweight heartbeat every 20s for launcher liveness tracking
    setInterval(() => {
      fetch('/api/desktop/heartbeat', {
        method: 'POST',
        headers: DESKTOP_HEADER,
        body: '{}',
      }).catch(() => {});
    }, 20000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
