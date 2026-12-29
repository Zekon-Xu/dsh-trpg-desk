/**
 * TRPG Desk Desktop v2.0.0 — Top Dual-Backend Connection Bar & Seamless Mode Switcher
 *
 * Mounted automatically inside the Standalone Desktop Application window.
 * Allows switching at any time between:
 *   1. 「💻 本机独立引擎模式」 (Local Embedded Mega-Engine + Multi-Provider LLM with Thinking-OFF default)
 *   2. 「🌐 直连远端巨型服务端模式」 (Direct LAN / WireGuard VPN / Public Jump Host Mega-Engine Backend)
 */
(function initTrpgDesktopShell() {
  if (window.__TRPG_DESKTOP_SHELL_MOUNTED__) return;
  window.__TRPG_DESKTOP_SHELL_MOUNTED__ = true;

  const DESKTOP_HEADER = {
    'Content-Type': 'application/json',
    'x-trpg-desktop-action': 'desktop-ui',
  };

  let shellState = {
    status: null,
    drawerMode: null, // null | 'local' | 'remote'
    selectedProviderId: 'deepseek',
    feedbackText: '',
  };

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

  function findProviderPreset(catalog, id) {
    if (!Array.isArray(catalog)) return null;
    return catalog.find((p) => p.id === id) || catalog[0] || null;
  }

  function triggerMainAppRefresh() {
    // Click the console/refresh controls if present so room list & health indicator reload immediately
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
            <span class="trpg-desktop-badge">TRPG DESK DESKTOP v2.0.0</span>
            <span>正在连接桌面双模宿主引擎…</span>
          </div>
        </div>
      `;
      return;
    }

    const isRemote = st.mode === 'remote';
    const llm = (st.localEngine && st.localEngine.llm) || {};
    const thinkingFast = llm.thinkingMode !== 'on';
    const remoteUrl = (st.remoteEngine && st.remoteEngine.httpBase) || '';
    const lastProbe = st.remoteEngine && st.remoteEngine.lastProbe;

    const statusPillHtml = isRemote
      ? `<span class="trpg-desktop-pill trpg-desktop-pill--remote" title="当前直连远端巨型服务端">
           🌐 远端引擎：${escapeHtml(remoteUrl || '未配置')}${lastProbe ? ` · ${lastProbe.latencyMs}ms` : ''}
         </span>`
      : `<span class="trpg-desktop-pill" title="本机内置引擎模型">
           🤖 ${escapeHtml(llm.model || 'deepseek-chat')} ${llm.hasApiKey ? `(${escapeHtml(llm.apiKeyMasked)})` : '(待配 Key / 或用 Ollama)'}
         </span>
         <span class="trpg-desktop-pill ${thinkingFast ? 'trpg-desktop-pill--fast' : ''}">
           ${thinkingFast ? '⚡ 默认关思考·极速出戏' : '🧠 深度思考已开启'}
         </span>`;

    root.innerHTML = `
      <div class="trpg-desktop-bar__inner">
        <div class="trpg-desktop-brand">
          <span class="trpg-desktop-badge">TRPG DESK DESKTOP · 独立桌面版 v${escapeHtml(st.version || '2.0.0')}</span>
        </div>

        <div class="trpg-desktop-seg" role="tablist" aria-label="引擎后端运行模式切换">
          <button type="button"
            class="trpg-desktop-seg__btn ${!isRemote ? 'is-active' : ''}"
            data-desktop-act="switch-local">
            💻 本机独立引擎模式
          </button>
          <button type="button"
            class="trpg-desktop-seg__btn ${isRemote ? 'is-active is-remote' : ''}"
            data-desktop-act="open-remote-drawer">
            🌐 直连远端巨型服务端模式
          </button>
        </div>

        <div class="trpg-desktop-tools">
          ${statusPillHtml}
          <button type="button" class="trpg-desktop-btn" data-desktop-act="toggle-config-drawer">
            ${isRemote ? '🔌 远端地址与测速' : '⚙ 本机模型与独立存档'}
          </button>
        </div>
      </div>

      <div class="trpg-desktop-drawer ${shellState.drawerMode ? '' : 'is-hidden'}" id="trpg-desktop-drawer">
        ${shellState.drawerMode === 'remote' ? renderRemoteDrawerHtml(st) : renderLocalDrawerHtml(st)}
      </div>
    `;

    bindBarEvents(root);
  }

  function renderLocalDrawerHtml(st) {
    const catalog = st.providersCatalog || [];
    const llm = (st.localEngine && st.localEngine.llm) || {};
    const activePresetId = shellState.selectedProviderId || llm.providerPreset || 'deepseek';
    const preset = findProviderPreset(catalog, activePresetId);
    const dataDir = (st.localEngine && st.localEngine.dataDir) || '';
    const presetCount = (st.localEngine && st.localEngine.presetCount) || 20;

    const providerChips = catalog.map((p) => `
      <button type="button"
        class="trpg-desktop-chip ${p.id === activePresetId ? 'is-selected' : ''}"
        data-provider-chip="${escapeHtml(p.id)}">
        ${escapeHtml(p.label)}
      </button>
    `).join('');

    const displayBaseUrl = (preset && preset.id !== llm.providerPreset)
      ? preset.baseUrl
      : (llm.baseUrl || (preset && preset.baseUrl) || 'https://api.deepseek.com/v1');
    const displayModel = (preset && preset.id !== llm.providerPreset)
      ? preset.defaultModel
      : (llm.model || (preset && preset.defaultModel) || 'deepseek-chat');
    const thinkingOff = llm.thinkingMode !== 'on';

    return `
      <div class="trpg-desktop-drawer__grid">
        <div class="trpg-desktop-card">
          <h4>
            <span>💻 本机内置巨型引擎 · 大模型接口配置</span>
            <button type="button" class="trpg-desktop-btn" data-desktop-act="close-drawer">收起</button>
          </h4>
          <div class="trpg-desktop-note">一键选择常用大模型供应商模板（完全脱离 DeepSeek Harness 独立运行）：</div>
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
            <label for="dt-llm-key">API Key（本地加密掩码存储，留空则保持已存密钥 ${llm.hasApiKey ? escapeHtml(llm.apiKeyMasked) : '未配置'}）</label>
            <input id="dt-llm-key" class="trpg-desktop-input" type="password" placeholder="${llm.hasApiKey ? `已配置 ${escapeHtml(llm.apiKeyMasked)}（不修改请留空）` : '粘贴 sk-...（Ollama 离线模式可留空）'}" />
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
          ${preset && preset.hint ? `<div class="trpg-desktop-note">${escapeHtml(preset.hint)}</div>` : ''}
        </div>

        <div class="trpg-desktop-card">
          <h4><span>📂 独立桌面版数据隔离与内置剧本库</span></h4>
          <div class="trpg-desktop-note">
            当前内置标准剧本库：<strong>${escapeHtml(String(presetCount))} 套完整动态世界观剧本</strong> + AI 自适应创世锻造引擎。<br/>
            所有存档、房间记录与模型配置均独立保存在操作系统用户数据目录，与 DSH 零耦合：
          </div>
          <div class="trpg-desktop-field" style="margin-top:10px;">
            <label>本机独立持久化目录</label>
            <input class="trpg-desktop-input" type="text" readonly value="${escapeHtml(dataDir)}" />
          </div>
          <div class="trpg-desktop-row">
            <button type="button" class="trpg-desktop-btn" data-desktop-act="open-data-dir">📂 在资源管理器打开存档目录</button>
            <button type="button" class="trpg-desktop-btn" data-desktop-act="switch-remote-view">🌐 切换到远端服务端直连配置</button>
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

    const savedChips = saved.length > 0
      ? `<div class="trpg-desktop-chips">
           ${saved.map((u) => `<button type="button" class="trpg-desktop-chip" data-saved-remote="${escapeHtml(u)}">${escapeHtml(u)}</button>`).join('')}
         </div>`
      : '';

    return `
      <div class="trpg-desktop-drawer__grid">
        <div class="trpg-desktop-card">
          <h4>
            <span>🌐 直连远端巨型服务端模式（局域网 / WireGuard 回家隧道 / 公网跳板）</span>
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
              🌐 立即直连远端巨型服务端
            </button>
            <button type="button" class="trpg-desktop-btn" data-desktop-act="switch-local">
              💻 切回本机独立引擎
            </button>
          </div>
          <div class="trpg-desktop-note">
            直连开启后，桌面窗口内的单人跑团、20 套剧本开房、AI 自适应创世与多人小队 WebSocket 实时同步将直接运行在远端服务端上，随时可在桌面与手机 APK 间无缝接力云端存档。
          </div>
          ${probe ? `<div class="trpg-desktop-status-msg">✅ 最近测速：${escapeHtml(probe.httpBase)} · 延迟 ${probe.latencyMs}ms · 版本 v${escapeHtml(probe.version)} · 活跃房间 ${probe.roomCount} · 在线玩家 ${probe.onlinePlayers}</div>` : ''}
          ${shellState.feedbackText ? `<div class="trpg-desktop-status-msg">${escapeHtml(shellState.feedbackText)}</div>` : ''}
        </div>
      </div>
    `;
  }

  function bindBarEvents(root) {
    root.querySelectorAll('[data-provider-chip]').forEach((btn) => {
      btn.addEventListener('click', () => {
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

    root.querySelectorAll('[data-desktop-act]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const act = btn.getAttribute('data-desktop-act');
        try {
          if (act === 'close-drawer') {
            shellState.drawerMode = null;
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
            shellState.feedbackText = `已直连远端巨型服务端：${res.httpBase}`;
            shellState.drawerMode = null;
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
                providerPreset: shellState.selectedProviderId || 'deepseek',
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
            renderBar(root);
            return;
          }

          if (act === 'open-data-dir') {
            await desktopFetchJson('/api/desktop/open-data-dir', {
              method: 'POST',
              body: JSON.stringify({}),
            });
            shellState.feedbackText = '📂 已请求操作系统打开本地独立存档目录。';
            renderBar(root);
          }
        } catch (err) {
          shellState.feedbackText = `⚠ ${err && err.message ? err.message : String(err)}`;
          renderBar(root);
        }
      });
    });
  }

  async function refreshDesktopStatus(root) {
    try {
      const status = await desktopFetchJson('/api/desktop/status', { method: 'GET' });
      shellState.status = status;
      if (status.localEngine && status.localEngine.llm && status.localEngine.llm.providerPreset) {
        shellState.selectedProviderId = status.localEngine.llm.providerPreset;
      }
      renderBar(root);
    } catch {
      // Non-fatal
    }
  }

  function boot() {
    const root = createBarRoot();
    renderBar(root);
    refreshDesktopStatus(root);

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
