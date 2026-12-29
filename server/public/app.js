/* ==========================================================================
   DSH TRPG Desk · Browser Admin Console & 7-View Multiplayer Play Table
   Zero external dependencies · Works at / and /trpg-hub/ seamlessly
   ========================================================================== */
(function () {
  'use strict';

  const STORAGE_KEYS = {
    CLIENT_ID: 'dsh_trpg_client_id',
    NICKNAME: 'dsh_trpg_nickname',
    TOKENS: 'dsh_trpg_room_tokens',
    ADMIN_PIN: 'dsh_trpg_admin_pin',
  };

  // Detect optional subpath prefix (/trpg-hub) and ?embed=1 mode
  const pathname = window.location.pathname || '/';
  const basePath = pathname === '/trpg-hub' || pathname.startsWith('/trpg-hub/') ? '/trpg-hub' : '';
  const searchParams = new URLSearchParams(window.location.search || '');
  const isEmbed = searchParams.get('embed') === '1';
  if (isEmbed) {
    document.body.setAttribute('data-embed', '1');
  }

  function apiPath(rel) {
    const clean = String(rel || '').replace(/^\/+/, '');
    return `./api/${clean}`;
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
    } catch {
      // Ignore storage quota errors
    }
  }

  function getRoomToken(roomCode) {
    if (!roomCode) return '';
    const map = loadStoredTokens();
    return map[roomCode.toUpperCase()] || '';
  }

  function getAdminPin() {
    try {
      return sessionStorage.getItem(STORAGE_KEYS.ADMIN_PIN) || '';
    } catch {
      return '';
    }
  }

  function setAdminPin(pin) {
    try {
      if (pin) sessionStorage.setItem(STORAGE_KEYS.ADMIN_PIN, pin);
      else sessionStorage.removeItem(STORAGE_KEYS.ADMIN_PIN);
    } catch {
      // Ignore
    }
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
    const hrs = Math.floor(s / 3600);
    const mins = Math.floor((s % 3600) / 60);
    const rem = s % 60;
    const pad = (n) => String(n).padStart(2, '0');
    return `${pad(hrs)}:${pad(mins)}:${pad(rem)}`;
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
    }, 3200);
  }

  async function copyText(str, okMsg = '已复制到剪贴板') {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(str);
        showToast(okMsg);
        return;
      }
    } catch {
      // Fallback below
    }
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

  // Application State
  const app = {
    mode: 'console', // 'console' | 'play'
    clientId: getOrCreateClientId(),
    nickname: (() => {
      try { return localStorage.getItem(STORAGE_KEYS.NICKNAME) || ''; } catch { return ''; }
    })(),
    health: null,
    rooms: [],
    inspectedRoomCode: '',
    inspectedDetail: null,
    inspectedBackups: [],

    // Active Play Session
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
      cache: 'no-store',
    });

    let data = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }

    if (!res.ok) {
      const err = new Error((data && data.message) || `请求失败 (HTTP ${res.status})`);
      err.status = res.status;
      err.code = data && data.code;
      err.data = data;
      throw err;
    }
    return data;
  }

  /* ------------------------------------------------------------------------ */
  /* Modal Helpers                                                             */
  /* ------------------------------------------------------------------------ */

  function openModal(title, htmlContent, onMount) {
    const backdrop = document.getElementById('modal-backdrop');
    const titleEl = document.getElementById('modal-title');
    const bodyEl = document.getElementById('modal-body');
    titleEl.textContent = title;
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
  /* Mode Switching                                                            */
  /* ------------------------------------------------------------------------ */

  function setMode(nextMode) {
    app.mode = nextMode === 'play' ? 'play' : 'console';
    const isPlay = app.mode === 'play';
    document.getElementById('view-console').classList.toggle('hidden', isPlay);
    document.getElementById('view-play').classList.toggle('hidden', !isPlay);

    const btnConsole = document.getElementById('nav-console-btn');
    const btnPlay = document.getElementById('nav-play-btn');
    btnConsole.classList.toggle('active', !isPlay);
    btnConsole.setAttribute('aria-selected', String(!isPlay));
    btnPlay.classList.toggle('active', isPlay);
    btnPlay.setAttribute('aria-selected', String(isPlay));

    if (isPlay) {
      renderQuickRooms();
      renderPlayWorkspace();
    } else {
      refreshConsole();
    }
  }

  document.getElementById('nav-console-btn').addEventListener('click', () => setMode('console'));
  document.getElementById('nav-play-btn').addEventListener('click', () => setMode('play'));

  /* ------------------------------------------------------------------------ */
  /* Admin Console Logic                                                       */
  /* ------------------------------------------------------------------------ */

  async function refreshConsole() {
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

      document.getElementById('stat-status').textContent = '运行正常';
      document.getElementById('stat-version').textContent = `${health.service} v${health.version}${health.adminPinRequired ? ' · 需管理口令' : ''}`;
      document.getElementById('stat-uptime').textContent = fmtUptime(health.uptimeSec);
      document.getElementById('stat-endpoint').textContent = `${window.location.host}${basePath || '/'}`;
      document.getElementById('stat-rooms').textContent = String(health.roomCount ?? app.rooms.length);
      document.getElementById('stat-online').textContent = String(health.onlineCount ?? 0);

      renderRoomsTable();
      renderQuickRooms();

      if (app.inspectedRoomCode) {
        if (app.rooms.some((r) => r.roomCode === app.inspectedRoomCode)) {
          await loadInspectedRoom(app.inspectedRoomCode, true);
        } else {
          app.inspectedRoomCode = '';
          document.getElementById('admin-inspector').classList.add('hidden');
        }
      }
    } catch (err) {
      pill.textContent = '连接异常';
      pill.className = 'conn-pill err';
      document.getElementById('stat-status').textContent = '离线';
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
      const modeTone = r.turnMode === 'instant' ? 'hud-badge--warn' : 'hud-badge--accent';
      const hostTone = r.hostOnline ? 'hud-badge--good' : '';
      return `
        <tr>
          <td>
            <div style="display:flex;align-items:center;gap:6px;">
              <strong class="mono" style="font-size:14px;color:var(--cyan-bright);">${esc(r.roomCode)}</strong>
              ${r.hasPin ? '<span class="hud-badge hud-badge--warn">口令锁</span>' : '<span class="hud-badge">公开</span>'}
            </div>
          </td>
          <td>
            <div style="font-weight:600;">${esc(r.title || '未命名跑团')} ${r.episode ? `<span style="color:var(--text-secondary);font-weight:400;">· ${esc(r.episode)}</span>` : ''}</div>
            <div style="font-size:12px;color:var(--text-secondary);">场景：${esc(r.sceneTitle || '—')}</div>
          </td>
          <td>
            <span>${esc(r.hostNickname || '—')}</span>
            <span class="hud-badge ${hostTone}">${r.hostOnline ? '在线' : '离线'}</span>
          </td>
          <td><span class="hud-badge ${modeTone}">${modeLabel}</span></td>
          <td class="mono">${r.onlineCount} / ${r.playerCount}</td>
          <td class="mono">rev ${r.revision}</td>
          <td style="font-size:12px;color:var(--text-secondary);">${esc(fmtTime(r.updatedAt))}</td>
          <td class="col-actions">
            <div class="row-actions">
              <button type="button" class="btn btn-sm btn-primary" data-act="enter-play" data-code="${esc(r.roomCode)}">进入跑团台</button>
              <button type="button" class="btn btn-sm" data-act="copy-addr" data-code="${esc(r.roomCode)}">复制地址+房间码</button>
              <button type="button" class="btn btn-sm" data-act="copy-url" data-code="${esc(r.roomCode)}">复制网页直连</button>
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
    if (!code) return;

    if (act === 'copy-addr') {
      copyText(buildConnectSnippet(code), `已复制联机地址与房间码 (${code})`);
    } else if (act === 'copy-url') {
      copyText(buildPlayInviteUrl(code), `已复制网页直连地址 (${code})`);
    } else if (act === 'enter-play') {
      openRoomInPlayTable(code);
    } else if (act === 'inspect') {
      loadInspectedRoom(code, false);
    }
  });

  async function loadInspectedRoom(roomCode, silent = false) {
    app.inspectedRoomCode = roomCode;
    const panel = document.getElementById('admin-inspector');
    const token = getRoomToken(roomCode);
    try {
      const detail = await apiRequest(`rooms/${encodeURIComponent(roomCode)}`, {
        playerToken: token || undefined,
      });
      let backups = [];
      try {
        const bkRes = await apiRequest(`rooms/${encodeURIComponent(roomCode)}/backups`, {
          playerToken: token || undefined,
        });
        backups = Array.isArray(bkRes.backups) ? bkRes.backups : [];
      } catch {
        backups = [];
      }
      app.inspectedDetail = detail;
      app.inspectedBackups = backups;
      panel.classList.remove('hidden');
      renderInspector();
      if (!silent) {
        panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    } catch (err) {
      if (!silent) {
        showToast(err.message || '无法读取该房间详情（请检查管理员口令或先加入房间）', true);
      }
    }
  }

  function renderInspector() {
    const detail = app.inspectedDetail;
    if (!detail || !detail.room) return;
    const r = detail.room;
    const st = detail.state || {};
    const token = getRoomToken(r.roomCode);

    document.getElementById('insp-title').textContent = `房间 ${r.roomCode} · 《${r.title}》 (rev ${r.revision})`;

    const topActions = document.getElementById('insp-top-actions');
    topActions.innerHTML = `
      <button type="button" class="btn btn-sm btn-primary" id="insp-btn-play">打开网页跑团台</button>
      <button type="button" class="btn btn-sm" id="insp-btn-mode">
        切换为：${r.turnMode === 'instant' ? '全员表态后开拍' : '单人即点即推'}
      </button>
      <button type="button" class="btn btn-sm" id="insp-btn-settle">立即结算本拍</button>
      <button type="button" class="btn btn-sm" id="insp-btn-backup">创建快照备份</button>
      <button type="button" class="btn btn-sm" id="insp-btn-export">导出 JSON</button>
      <button type="button" class="btn btn-sm btn-danger" id="insp-btn-delete">关闭并删除房间</button>
      <button type="button" class="btn btn-sm btn-ghost" id="insp-btn-close">收起</button>
    `;

    const submissions = (r.currentRound && Array.isArray(r.currentRound.submissions)) ? r.currentRound.submissions : [];
    const membersHtml = (r.members || []).map((m) => `
      <div class="member-row">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
          <span class="status-dot ${m.online ? 'online' : ''}"></span>
          <strong>${esc(m.nickname)}</strong>
          ${m.role === 'host' ? '<span class="hud-badge hud-badge--accent">房主</span>' : '<span class="hud-badge">队员</span>'}
          ${m.claimedActorName ? `<span class="hud-badge">角色：${esc(m.claimedActorName)}</span>` : '<span class="hud-badge">未认领角色</span>'}
          ${m.ready ? '<span class="hud-badge hud-badge--good">已表态</span>' : '<span class="hud-badge hud-badge--warn">思考中</span>'}
        </div>
        <div style="display:flex;gap:6px;">
          ${m.role !== 'host' ? `<button type="button" class="btn btn-sm" data-insp-transfer="${esc(m.clientId)}">设为房主</button>` : ''}
          ${m.role !== 'host' ? `<button type="button" class="btn btn-sm btn-danger" data-insp-kick="${esc(m.clientId)}">移出</button>` : ''}
        </div>
      </div>
    `).join('');

    const subsHtml = submissions.length
      ? submissions.map((s) => `
          <div style="padding:7px 10px;border-radius:6px;background:var(--bg-layer-1);margin-bottom:6px;font-size:12.5px;">
            <strong>${esc(s.nickname)}</strong>${s.actorName ? `（${esc(s.actorName)}）` : ''}：
            ${esc([...(s.texts || []), s.custom ? `自定义：${s.custom}` : ''].filter(Boolean).join('；'))}
          </div>
        `).join('')
      : '<div style="color:var(--text-muted);font-size:12.5px;">本拍暂未收到待结算的队员行动。</div>';

    const backupsHtml = app.inspectedBackups.length
      ? app.inspectedBackups.slice(0, 8).map((b) => `
          <div style="display:flex;justify-content:space-between;gap:8px;padding:6px 0;border-bottom:1px solid var(--border-l1);font-size:12px;">
            <span class="mono">${esc(b.snapshotId)}</span>
            <span style="color:var(--text-secondary);">rev ${b.revision} · ${esc(b.sceneTitle || '—')}</span>
          </div>
        `).join('')
      : '<div style="color:var(--text-muted);font-size:12.5px;">暂无快照备份，点击上方「创建快照备份」可随时留档。</div>';

    document.getElementById('insp-body').innerHTML = `
      <div class="insp-box">
        <h3>房间成员与角色控制 (${r.onlineCount}/${r.playerCount} 在线)</h3>
        <div class="member-list">${membersHtml || '<div style="color:var(--text-muted);">暂无成员</div>'}</div>
        <h3 style="margin-top:16px;">当前回合表态队列 (rev ${r.currentRound?.revision ?? r.revision})</h3>
        ${subsHtml}
        ${detail.pendingDispatch ? `
          <div class="hud-banner" style="margin-top:10px;">
            <strong>已派发拍次待房主 GM 演绎：</strong> ${esc(detail.pendingDispatch.batchId.slice(0, 8))} · 共 ${detail.pendingDispatch.submissions.length} 人行动
          </div>
        ` : ''}
      </div>
      <div class="insp-box">
        <h3>剧本快照与存档信息</h3>
        <div style="font-size:13px;color:var(--text-secondary);margin-bottom:10px;">
          <div>当前幕次 / 场景：<strong style="color:var(--text-primary);">${esc([st.scene?.act, st.scene?.title].filter(Boolean).join(' · ') || '—')}</strong></div>
          <div>主角卡：${esc(st.player?.name || '未创建')} ｜ 同队角色：${Array.isArray(st.party) ? st.party.length : 0} 人 ｜ 线索：${Array.isArray(st.clues) ? st.clues.length : 0} 条</div>
          <div>网页直连：<span class="mono" style="color:var(--cyan-bright);">${esc(buildPlayInviteUrl(r.roomCode))}</span></div>
        </div>
        <h3>历史快照备份 (${app.inspectedBackups.length})</h3>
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
        await apiRequest(`rooms/${r.roomCode}/mode`, {
          method: 'POST',
          playerToken: token || undefined,
          body: { turnMode: next },
        });
        showToast(`回合模式已切换为：${next === 'instant' ? '单人即点即推' : '全员表态后开拍'}`);
        await refreshConsole();
      } catch (err) {
        showToast(err.message, true);
      }
    };
    document.getElementById('insp-btn-settle').onclick = async () => {
      try {
        await apiRequest(`rooms/${r.roomCode}/settle`, {
          method: 'POST',
          playerToken: token || undefined,
          body: {},
        });
        showToast('已强制结算并派发本拍行动！');
        await refreshConsole();
      } catch (err) {
        showToast(err.message, true);
      }
    };
    document.getElementById('insp-btn-backup').onclick = async () => {
      try {
        const res = await apiRequest(`rooms/${r.roomCode}/backup`, {
          method: 'POST',
          playerToken: token || undefined,
          body: {},
        });
        showToast(`已生成快照：${res.backup.snapshotId}`);
        await loadInspectedRoom(r.roomCode, true);
      } catch (err) {
        showToast(err.message, true);
      }
    };
    document.getElementById('insp-btn-export').onclick = async () => {
      try {
        const bundle = await apiRequest(`rooms/${r.roomCode}/export`, {
          playerToken: token || undefined,
        });
        const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `trpg-room-${r.roomCode}-rev${r.revision}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        showToast(`已导出房间 ${r.roomCode} 存档 JSON`);
      } catch (err) {
        showToast(err.message, true);
      }
    };
    document.getElementById('insp-btn-delete').onclick = () => {
      openModal(`确认关闭房间 ${r.roomCode}`, `
        <p style="margin-top:0;color:var(--text-secondary);">关闭后将断开房间内所有在线连接并移除房间记录（如需留档请先点击「导出 JSON」或「创建快照备份」）。确定关闭房间 <strong class="mono">${esc(r.roomCode)}</strong> 吗？</p>
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:16px;">
          <button type="button" class="btn btn-ghost" id="confirm-del-cancel">取消</button>
          <button type="button" class="btn btn-danger" id="confirm-del-ok">确认关闭并删除</button>
        </div>
      `, (box) => {
        box.querySelector('#confirm-del-cancel').onclick = closeModal;
        box.querySelector('#confirm-del-ok').onclick = async () => {
          try {
            await apiRequest(`rooms/${r.roomCode}`, {
              method: 'DELETE',
              playerToken: token || undefined,
            });
            closeModal();
            showToast(`房间 ${r.roomCode} 已关闭`);
            if (app.activeRoomCode === r.roomCode) {
              disconnectActiveRoom(false);
            }
            app.inspectedRoomCode = '';
            document.getElementById('admin-inspector').classList.add('hidden');
            await refreshConsole();
          } catch (err) {
            showToast(err.message, true);
          }
        };
      });
    };

    const inspBody = document.getElementById('insp-body');
    inspBody.querySelectorAll('[data-insp-transfer]').forEach((btn) => {
      btn.onclick = async () => {
        const targetClientId = btn.getAttribute('data-insp-transfer');
        try {
          await apiRequest(`rooms/${r.roomCode}/transfer-host`, {
            method: 'POST',
            playerToken: token || undefined,
            body: { targetClientId },
          });
          showToast('已移交房主权限');
          await refreshConsole();
        } catch (err) {
          showToast(err.message, true);
        }
      };
    });
    inspBody.querySelectorAll('[data-insp-kick]').forEach((btn) => {
      btn.onclick = async () => {
        const targetClientId = btn.getAttribute('data-insp-kick');
        try {
          await apiRequest(`rooms/${r.roomCode}/kick`, {
            method: 'POST',
            playerToken: token || undefined,
            body: { targetClientId },
          });
          showToast('已将该成员移出房间');
          await refreshConsole();
        } catch (err) {
          showToast(err.message, true);
        }
      };
    });
  }

  // Top Console Buttons: Refresh, Admin PIN, Create Room, Import JSON
  document.getElementById('btn-refresh-console').addEventListener('click', () => refreshConsole());

  document.getElementById('btn-admin-pin').addEventListener('click', () => {
    const current = getAdminPin();
    openModal('设置管理员口令 (ADMIN_PIN)', `
      <p style="margin-top:0;font-size:13px;color:var(--text-secondary);">如果服务端配置了环境变量 <code class="mono">ADMIN_PIN</code>，在此输入后即可解锁全部跨房间管理权限；局域网默认免口令。</p>
      <div class="form-field">
        <label>管理员口令</label>
        <input type="password" class="hud-input" id="modal-admin-pin-input" value="${esc(current)}" placeholder="留空表示清除口令" />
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
        showToast(val ? '管理员口令已保存在当前会话' : '已清除管理员口令');
        refreshConsole();
      };
    });
  });

  document.getElementById('btn-open-create-room').addEventListener('click', () => {
    openModal('创建新的联机跑团房间', `
      <form id="modal-create-room-form">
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
            <label>跑团剧本名称 *</label>
            <input type="text" class="hud-input" name="title" placeholder="例如：雾港来信 / 星海航线" maxlength="80" required />
          </div>
          <div class="form-field">
            <label>章节 / 话数</label>
            <input type="text" class="hud-input" name="episode" value="第一话" maxlength="60" />
          </div>
        </div>
        <div class="form-grid-2">
          <div class="form-field">
            <label>规则风格</label>
            <input type="text" class="hud-input" name="edition" value="D20 轻检定" maxlength="60" />
          </div>
          <div class="form-field">
            <label>回合推进模式</label>
            <select class="hud-select" name="turnMode">
              <option value="all-ready">全员表态后开拍（推荐小队协同）</option>
              <option value="instant">单人即点即推（任意玩家表态即派发）</option>
            </select>
          </div>
        </div>
        <div class="form-field">
          <label>开场引子 / 世界观摘要</label>
          <textarea class="hud-textarea" name="premise" placeholder="写一段故事背景或第一幕悬念，队友进房即可看到…"></textarea>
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
        const nickname = String(fd.get('nickname') || '').trim();
        const title = String(fd.get('title') || '').trim();
        if (!nickname || !title) return;
        try {
          const created = await apiRequest('rooms', {
            method: 'POST',
            body: {
              nickname,
              clientId: app.clientId,
              pin: String(fd.get('pin') || '').trim(),
              title,
              episode: String(fd.get('episode') || '').trim(),
              edition: String(fd.get('edition') || '').trim(),
              turnMode: String(fd.get('turnMode') || 'all-ready'),
              premise: String(fd.get('premise') || '').trim(),
            },
          });
          app.nickname = nickname;
          try { localStorage.setItem(STORAGE_KEYS.NICKNAME, nickname); } catch {}
          saveRoomToken(created.roomCode, created.playerToken);
          closeModal();
          showToast(`房间 ${created.roomCode} 创建成功！`);
          await refreshConsole();
          activatePlaySession(created.roomCode, created.playerToken, created.room, created.state);
          setMode('play');
        } catch (err) {
          showToast(err.message, true);
        }
      };
    });
  });

  document.getElementById('btn-open-import-save').addEventListener('click', () => {
    openModal('导入 JSON 跑团存档', `
      <form id="modal-import-form">
        <div class="form-field">
          <label>选择本地 .json 存档文件（支持导出的房间包或 campaign.json）</label>
          <input type="file" class="hud-input" id="import-file-input" accept=".json,application/json" />
        </div>
        <div class="form-grid-2">
          <div class="form-field">
            <label>目标房间码（留空则新建房间）</label>
            <input type="text" class="hud-input mono upper" name="targetRoomCode" maxlength="12" placeholder="例如留空新建" />
          </div>
          <div class="form-field">
            <label>房主昵称（新建房间时使用）</label>
            <input type="text" class="hud-input" name="nickname" value="${esc(app.nickname || '房主')}" maxlength="40" />
          </div>
        </div>
        <div class="form-field">
          <label>或直接粘贴存档 JSON 内容</label>
          <textarea class="hud-textarea mono" id="import-json-text" style="min-height:130px;font-size:12px;" placeholder='{"state": { ... }}'></textarea>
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
        const file = fileInput.files && fileInput.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
          textArea.value = String(reader.result || '');
        };
        reader.readAsText(file, 'utf-8');
      };
      box.querySelector('#modal-import-form').onsubmit = async (e) => {
        e.preventDefault();
        const rawText = textArea.value.trim();
        if (!rawText) {
          showToast('请先选择文件或粘贴 JSON 存档', true);
          return;
        }
        let parsed;
        try {
          parsed = JSON.parse(rawText);
        } catch {
          showToast('JSON 格式不合法，请检查文件内容', true);
          return;
        }
        const fd = new FormData(e.target);
        const targetRoomCode = String(fd.get('targetRoomCode') || '').trim().toUpperCase();
        const nickname = String(fd.get('nickname') || '房主').trim();
        const existingToken = targetRoomCode ? getRoomToken(targetRoomCode) : '';
        try {
          const res = await apiRequest('rooms/import', {
            method: 'POST',
            playerToken: existingToken || undefined,
            body: {
              ...(parsed.state ? parsed : { state: parsed }),
              targetRoomCode: targetRoomCode || undefined,
              nickname,
              clientId: app.clientId,
            },
          });
          if (res.playerToken) {
            saveRoomToken(res.roomCode, res.playerToken);
          }
          closeModal();
          showToast(res.mode === 'updated' ? `已更新房间 ${res.roomCode} 存档` : `已导入为新房间 ${res.roomCode}`);
          await refreshConsole();
        } catch (err) {
          showToast(err.message, true);
        }
      };
    });
  });

  /* ------------------------------------------------------------------------ */
  /* Play Mode — Join, Spectate & WebSocket Real-time Sync                     */
  /* ------------------------------------------------------------------------ */

  function renderQuickRooms() {
    const wrap = document.getElementById('play-quick-rooms');
    if (!wrap) return;
    if (!app.rooms.length) {
      wrap.innerHTML = '';
      return;
    }
    wrap.innerHTML = `<span style="font-size:12px;color:var(--text-secondary);">在线房间速选：</span>` + app.rooms.slice(0, 6).map((r) => `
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
    const code = btn.getAttribute('data-quick-code');
    document.getElementById('input-join-code').value = code;
  });

  async function openRoomInPlayTable(roomCode) {
    const cleanCode = String(roomCode || '').trim().toUpperCase();
    if (!cleanCode) return;
    document.getElementById('input-join-code').value = cleanCode;
    if (app.nickname) {
      document.getElementById('input-join-nick').value = app.nickname;
    }
    setMode('play');

    const savedToken = getRoomToken(cleanCode);
    if (savedToken) {
      try {
        const joined = await apiRequest(`rooms/${encodeURIComponent(cleanCode)}/join`, {
          method: 'POST',
          body: {
            nickname: app.nickname || undefined,
            clientId: app.clientId,
            playerToken: savedToken,
          },
        });
        saveRoomToken(joined.roomCode, joined.playerToken);
        activatePlaySession(joined.roomCode, joined.playerToken, joined.room, joined.state);
        return;
      } catch {
        saveRoomToken(cleanCode, '');
      }
    }

    // Try public spectate so user immediately sees the table while entering nickname
    try {
      const snap = await apiRequest(`rooms/${encodeURIComponent(cleanCode)}`);
      activatePlaySession(cleanCode, '', snap.room, snap.state, snap.pendingDispatch);
      showToast(`正在旁观房间 ${cleanCode}，填写上方昵称点「加入」即可认领角色并参与行动`);
    } catch {
      // Locked room — focus PIN/Nickname form
      document.getElementById('input-join-nick').focus();
    }
  }

  document.getElementById('play-join-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const code = document.getElementById('input-join-code').value.trim().toUpperCase();
    const nick = document.getElementById('input-join-nick').value.trim();
    const pin = document.getElementById('input-join-pin').value.trim();
    if (!code || !nick) {
      showToast('请填写房间码和你的昵称', true);
      return;
    }

    try {
      const savedToken = getRoomToken(code);
      const joined = await apiRequest(`rooms/${encodeURIComponent(code)}/join`, {
        method: 'POST',
        body: {
          nickname: nick,
          clientId: app.clientId,
          pin: pin || undefined,
          playerToken: savedToken || undefined,
        },
      });
      app.nickname = nick;
      app.spectatePin = pin;
      try { localStorage.setItem(STORAGE_KEYS.NICKNAME, nick); } catch {}
      saveRoomToken(joined.roomCode, joined.playerToken);
      activatePlaySession(joined.roomCode, joined.playerToken, joined.room, joined.state);
      showToast(`已加入房间 ${joined.roomCode}！`);
    } catch (err) {
      showToast(err.message, true);
    }
  });

  document.getElementById('btn-spectate-room').addEventListener('click', async () => {
    const code = document.getElementById('input-join-code').value.trim().toUpperCase();
    const pin = document.getElementById('input-join-pin').value.trim();
    if (!code) {
      showToast('请先输入要旁观的房间码', true);
      return;
    }
    try {
      const qs = pin ? `?pin=${encodeURIComponent(pin)}` : '';
      const snap = await apiRequest(`rooms/${encodeURIComponent(code)}${qs}`);
      app.spectatePin = pin;
      activatePlaySession(code, '', snap.room, snap.state, snap.pendingDispatch);
      showToast(`已进入房间 ${code} 旁观模式`);
    } catch (err) {
      showToast(err.message, true);
    }
  });

  function activatePlaySession(roomCode, playerToken, room, state, pendingDispatch = null) {
    const roomChanged = app.activeRoomCode !== roomCode || app.playerToken !== playerToken;
    app.activeRoomCode = roomCode;
    app.playerToken = playerToken || '';
    app.room = room;
    app.state = state;
    app.pendingDispatch = pendingDispatch || (room && room.lastTurnBatch) || null;

    const pill = document.getElementById('nav-active-room-pill');
    pill.textContent = roomCode;
    pill.classList.remove('hidden');

    try {
      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.set('room', roomCode);
      window.history.replaceState({}, '', nextUrl.toString());
    } catch {
      // Ignore history API issues
    }

    if (roomChanged) {
      connectRoomWebSocket();
    }
    renderPlayWorkspace();
  }

  function disconnectActiveRoom(clearUrl = true) {
    if (app.wsReconnectTimer) {
      clearTimeout(app.wsReconnectTimer);
      app.wsReconnectTimer = null;
    }
    if (app.ws) {
      const old = app.ws;
      app.ws = null;
      try { old.close(); } catch {}
    }
    app.wsConnected = false;
    app.activeRoomCode = '';
    app.playerToken = '';
    app.room = null;
    app.state = null;
    app.pendingDispatch = null;
    app.claimDrawerOpen = false;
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
    if (app.wsReconnectTimer) {
      clearTimeout(app.wsReconnectTimer);
      app.wsReconnectTimer = null;
    }
    if (app.ws) {
      const prev = app.ws;
      app.ws = null;
      try { prev.close(); } catch {}
    }
    if (!app.activeRoomCode) return;

    const query = {
      room: app.activeRoomCode,
      clientId: app.clientId,
    };
    if (app.playerToken) query.token = app.playerToken;
    else if (app.spectatePin) query.pin = app.spectatePin;

    let socket;
    try {
      socket = new WebSocket(buildWsUrl(query));
    } catch {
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
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }
      if (!msg || typeof msg !== 'object') return;

      if (msg.type === 'hello') {
        if (msg.room) app.room = msg.room;
        if (msg.state) app.state = msg.state;
        app.pendingDispatch = msg.turnBatch || (msg.room && msg.room.lastTurnBatch) || null;
        renderPlayWorkspace();
      } else if (msg.type === 'room_updated' || msg.type === 'submission_updated') {
        if (msg.room) app.room = msg.room;
        renderPlayHeaderAndRoster();
        if (app.trpgTab === 'overview') renderTrpgTabContent();
      } else if (msg.type === 'state_updated') {
        if (msg.room) app.room = msg.room;
        if (msg.state) app.state = msg.state;
        app.pendingDispatch = (msg.room && msg.room.lastTurnBatch) || null;
        renderPlayWorkspace();
      } else if (msg.type === 'turn_dispatched') {
        if (msg.room) app.room = msg.room;
        if (msg.state) app.state = msg.state;
        app.pendingDispatch = msg.turnBatch || null;
        showToast('本拍小队行动已汇总派发给房主 GM！');
        renderPlayWorkspace();
      } else if (msg.type === 'kicked') {
        showToast('你已被移出该房间', true);
        saveRoomToken(app.activeRoomCode, '');
        disconnectActiveRoom(true);
      } else if (msg.type === 'room_closed') {
        showToast('该房间已被房主或管理员关闭', true);
        disconnectActiveRoom(true);
      }
    };

    socket.onclose = () => {
      if (app.ws !== socket) return;
      app.wsConnected = false;
      updateWsBadge();
      scheduleWsReconnect();
    };

    socket.onerror = () => {
      // Handled by onclose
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
    if (app.wsConnected) {
      el.textContent = '实时同步中';
      el.className = 'hud-badge hud-badge--good';
    } else {
      el.textContent = '轮询重连中';
      el.className = 'hud-badge hud-badge--warn';
    }
  }

  // Fallback HTTP Poll if WS is temporarily disconnected
  async function pollActiveRoomFallback() {
    if (!app.activeRoomCode || app.wsConnected) return;
    try {
      const qs = !app.playerToken && app.spectatePin ? `?pin=${encodeURIComponent(app.spectatePin)}` : '';
      const snap = await apiRequest(`rooms/${encodeURIComponent(app.activeRoomCode)}${qs}`, {
        playerToken: app.playerToken || undefined,
      });
      app.room = snap.room;
      app.state = snap.state;
      app.pendingDispatch = snap.pendingDispatch || null;
      renderPlayWorkspace();
    } catch {
      // Ignore transient poll errors
    }
  }

  /* ------------------------------------------------------------------------ */
  /* Play Workspace Rendering (Header, Roster, Claim Drawer & 7 TRPG Views)    */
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

    const currentRev = Number(app.state.revision) || 0;
    if (app.lastDraftRevision !== currentRev) {
      app.lastDraftRevision = currentRev;
      app.draftIndexes = [];
      app.draftCustom = '';
    }

    renderPlayHeaderAndRoster();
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
      `修订 rev ${st.revision ?? 0}`,
      self ? `当前身份：${self.nickname}${hostMode ? '（房主）' : ''}` : '旁观模式（未加入）',
    ].join(' · ');

    document.getElementById('play-campaign-title').textContent = camp.title || r.title || '未命名跑团';
    document.getElementById('play-room-badge').textContent = `房间 ${r.roomCode}`;
    const modeBadge = document.getElementById('play-mode-badge');
    modeBadge.textContent = r.turnMode === 'instant' ? '单人即点即推' : '全员表态后开拍';
    modeBadge.className = `hud-badge ${r.turnMode === 'instant' ? 'hud-badge--warn' : 'hud-badge--accent'}`;
    updateWsBadge();

    document.getElementById('play-campaign-tagline').textContent = camp.tagline || '';

    const btnSettle = document.getElementById('btn-host-settle');
    const btnMode = document.getElementById('btn-host-mode');
    btnSettle.classList.toggle('hidden', !hostMode);
    btnMode.classList.toggle('hidden', !hostMode);

    // Roster Strip
    const strip = document.getElementById('play-roster-strip');
    const hostOfflineCanTakeover = Boolean(self && !hostMode && !r.hostOnline);
    strip.innerHTML = (r.members || []).map((m) => {
      const isMe = Boolean(self && m.clientId === self.clientId);
      const actorBadge = m.claimedActorName
        ? `<span class="hud-badge hud-badge--accent">${esc(m.claimedActorName)}</span>`
        : '<span class="hud-badge">未领卡</span>';
      const readyBadge = m.ready
        ? '<span class="hud-badge hud-badge--good">已表态</span>'
        : '<span class="hud-badge">思考中</span>';
      return `
        <div class="teammate-chip${isMe ? ' is-self' : ''}">
          <span class="status-dot${m.online ? ' online' : ''}" title="${m.online ? '在线' : '离线'}"></span>
          <strong>${esc(m.nickname)}${isMe ? ' (你)' : ''}</strong>
          ${m.role === 'host' ? '<span class="hud-badge hud-badge--warn">房主</span>' : ''}
          ${actorBadge}
          ${readyBadge}
        </div>
      `;
    }).join('') + (hostOfflineCanTakeover
      ? `<button type="button" class="btn btn-sm" id="btn-takeover-host">房主离线 · 接管房主</button>`
      : '');

    const takeoverBtn = document.getElementById('btn-takeover-host');
    if (takeoverBtn && self) {
      takeoverBtn.onclick = async () => {
        try {
          await apiRequest(`rooms/${r.roomCode}/transfer-host`, {
            method: 'POST',
            playerToken: app.playerToken,
            body: { targetClientId: self.clientId },
          });
          showToast('你已接管房主权限');
        } catch (err) {
          showToast(err.message, true);
        }
      };
    }
  }

  document.getElementById('btn-copy-play-link').addEventListener('click', () => {
    if (!app.activeRoomCode) return;
    copyText(buildPlayInviteUrl(app.activeRoomCode), '已复制网页跑团邀请链接，发给朋友点开即可参团！');
  });

  document.getElementById('btn-toggle-claim-panel').addEventListener('click', () => {
    if (!app.playerToken) {
      showToast('请先在上方填写昵称点击「加入 / 重连房间」，即可认领或新建角色卡', true);
      document.getElementById('input-join-nick').focus();
      return;
    }
    app.claimDrawerOpen = !app.claimDrawerOpen;
    renderClaimDrawer();
  });

  document.getElementById('btn-host-settle').addEventListener('click', async () => {
    if (!app.activeRoomCode) return;
    try {
      await apiRequest(`rooms/${app.activeRoomCode}/settle`, {
        method: 'POST',
        playerToken: app.playerToken,
        body: {},
      });
      showToast('已强制结算并派发当前回合！');
    } catch (err) {
      showToast(err.message, true);
    }
  });

  document.getElementById('btn-host-mode').addEventListener('click', async () => {
    if (!app.room) return;
    const next = app.room.turnMode === 'instant' ? 'all-ready' : 'instant';
    try {
      await apiRequest(`rooms/${app.room.roomCode}/mode`, {
        method: 'POST',
        playerToken: app.playerToken,
        body: { turnMode: next },
      });
      showToast(`已切换为：${next === 'instant' ? '单人即点即推' : '全员表态后开拍'}`);
    } catch (err) {
      showToast(err.message, true);
    }
  });

  document.getElementById('btn-leave-room').addEventListener('click', async () => {
    const code = app.activeRoomCode;
    const tok = app.playerToken;
    if (code && tok) {
      try {
        await apiRequest(`rooms/${code}/leave`, {
          method: 'POST',
          playerToken: tok,
          body: {},
        });
      } catch {
        // Ignore leave network error
      }
      if (!isSelfHost()) {
        saveRoomToken(code, '');
      }
    }
    disconnectActiveRoom(true);
    showToast('已离开房间');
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
    const myClaim = self ? self.claimedActorId : null;

    const allActors = [];
    if (st.player) {
      allActors.push({ id: 'pc', label: '主角', actor: st.player });
    }
    if (Array.isArray(st.party)) {
      for (const p of st.party) {
        if (p) allActors.push({ id: p.id, label: '同队', actor: p });
      }
    }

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
                <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                  <strong>${esc(item.actor.name || item.id)}</strong>
                  <span class="hud-badge">${esc(item.label)}</span>
                  ${item.actor.role ? `<span style="font-size:12px;color:var(--text-secondary);">${esc(item.actor.role)}</span>` : ''}
                </div>
                <div style="font-size:12px;color:var(--text-muted);margin-top:2px;">
                  HP ${item.actor.hp ?? '—'}/${item.actor.maxHp ?? '—'}
                  ${holder ? ` · 控制者：${esc(holder.nickname)}` : ' · 尚未认领'}
                </div>
              </div>
              <div>
                ${isMine
                  ? `<button type="button" class="btn btn-sm btn-ghost" data-claim-id="">取消认领</button>`
                  : isTaken
                    ? `<button type="button" class="btn btn-sm" disabled>已被认领</button>`
                    : `<button type="button" class="btn btn-sm btn-primary" data-claim-id="${esc(item.id)}">认领此角色</button>`
                }
              </div>
            </div>
          `;
        }).join('')
      : '<div style="color:var(--text-muted);font-size:13px;">当前存档还没有现成角色卡，可在右侧直接创建你的第一张角色卡！</div>';

    drawer.innerHTML = `
      <div class="claim-grid">
        <div>
          <div class="kicker" style="margin-bottom:8px;">CLAIM EXISTING · 认领队伍中的角色卡</div>
          <div class="claim-slot-list">${slotsHtml}</div>
          ${myClaim ? `<div style="margin-top:10px;font-size:12.5px;color:var(--cyan-bright);">你当前操控的角色 ID：<span class="mono">${esc(myClaim)}</span></div>` : ''}
        </div>
        <div>
          <div class="kicker" style="margin-bottom:8px;">CREATE CHARACTER · 直接新建并认领我的角色卡</div>
          <form id="browser-create-char-form">
            <div class="form-grid-2">
              <div class="form-field">
                <label>角色姓名 *</label>
                <input type="text" class="hud-input" name="name" maxlength="60" placeholder="例如：林澈" required />
              </div>
              <div class="form-field">
                <label>身份 / 小队定位</label>
                <input type="text" class="hud-input" name="role" maxlength="60" placeholder="例如：调查员 / 剑客 / 黑客" />
              </div>
            </div>
            <div class="form-grid-2">
              <div class="form-field">
                <label>流派 / 专长方向</label>
                <input type="text" class="hud-input" name="path" maxlength="60" placeholder="例如：潜行侦查 / 重装突击" />
              </div>
              <div class="form-field">
                <label>出身 / 所属组织</label>
                <input type="text" class="hud-input" name="school" maxlength="60" placeholder="例如：自由港学会" />
              </div>
            </div>
            <div class="form-grid-2">
              <div class="form-field">
                <label>性别 / 年龄</label>
                <div style="display:flex;gap:6px;">
                  <input type="text" class="hud-input" name="gender" maxlength="16" placeholder="性别" />
                  <input type="number" class="hud-input" name="age" min="1" max="9999" placeholder="年龄" />
                </div>
              </div>
              <div class="form-field">
                <label>初始生命上限 / 能量上限</label>
                <div style="display:flex;gap:6px;">
                  <input type="number" class="hud-input" name="maxHp" min="1" max="999" value="12" placeholder="HP" />
                  <input type="number" class="hud-input" name="maxQi" min="0" max="999" value="6" placeholder="能量/灵息" />
                </div>
              </div>
            </div>
            <div class="form-field">
              <label>角色台词 / 人物备注</label>
              <input type="text" class="hud-input" name="quote" maxlength="160" placeholder="一句标志性的口头禅或性格特质…" />
            </div>
            <div style="display:flex;justify-content:flex-end;gap:8px;">
              <button type="button" class="btn btn-sm btn-ghost" id="btn-close-claim-drawer">收起面板</button>
              <button type="submit" class="btn btn-sm btn-primary">新建角色卡并立即认领</button>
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
        const rawId = btn.getAttribute('data-claim-id');
        try {
          await apiRequest(`rooms/${app.activeRoomCode}/claim`, {
            method: 'POST',
            playerToken: app.playerToken,
            body: { actorId: rawId || null },
          });
          showToast(rawId ? '角色认领成功！' : '已取消角色认领');
        } catch (err) {
          showToast(err.message, true);
        }
      };
    });

    drawer.querySelector('#browser-create-char-form').onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const name = String(fd.get('name') || '').trim();
      if (!name) return;
      const maxHp = Number(fd.get('maxHp')) || 12;
      const maxQi = Number(fd.get('maxQi')) || 6;
      const ageRaw = String(fd.get('age') || '').trim();
      try {
        await apiRequest(`rooms/${app.activeRoomCode}/claim`, {
          method: 'POST',
          playerToken: app.playerToken,
          body: {
            createCharacter: {
              name,
              role: String(fd.get('role') || '').trim(),
              path: String(fd.get('path') || '').trim(),
              school: String(fd.get('school') || '').trim(),
              gender: String(fd.get('gender') || '').trim(),
              age: ageRaw ? Number(ageRaw) : undefined,
              hp: maxHp,
              maxHp,
              qi: maxQi,
              maxQi,
              quote: String(fd.get('quote') || '').trim(),
            },
          },
        });
        showToast(`已创建并认领角色「${name}」！`);
        app.claimDrawerOpen = false;
        renderPlayWorkspace();
      } catch (err) {
        showToast(err.message, true);
      }
    };
  }

  /* ------------------------------------------------------------------------ */
  /* 7 TRPG Views Implementation                                               */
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
    const counts = {
      party: Array.isArray(st.party) ? st.party.length : 0,
      clues: Array.isArray(st.clues) ? st.clues.length : 0,
      choices: Array.isArray(st.choiceHistory) ? st.choiceHistory.length : 0,
      log: Array.isArray(st.log) ? st.log.length : 0,
      rolls: Array.isArray(st.rolls) ? st.rolls.length : 0,
    };
    const labels = {
      overview: '总览',
      player: st.player && st.player.name ? `主角卡 (${st.player.name})` : '主角卡',
      party: `同队${counts.party ? ` (${counts.party})` : ''}`,
      clues: `线索簿${counts.clues ? ` (${counts.clues})` : ''}`,
      choices: `选择记录${counts.choices ? ` (${counts.choices})` : ''}`,
      log: `战报${counts.log ? ` (${counts.log})` : ''}`,
      rolls: `骰点${counts.rolls ? ` (${counts.rolls})` : ''}`,
    };

    document.querySelectorAll('#trpg-tabs .trpg-tab').forEach((btn) => {
      const key = btn.getAttribute('data-tab');
      btn.classList.toggle('active', key === app.trpgTab);
      if (labels[key]) btn.textContent = labels[key];
    });
  }

  function renderMeter(label, val, max, isHp = false) {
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
          <div class="meter-fill${isHp ? ' is-hp' : ''}" style="width:${width}%;"></div>
        </div>
      </div>
    `;
  }

  function renderActorCardHtml(actor, kickerLabel, controllerName = '') {
    if (!actor) return '';
    const conditions = Array.isArray(actor.conditions) ? actor.conditions.filter(Boolean) : [];
    const statusText = actor.status && actor.status !== '正常' ? actor.status : '';
    const allStatus = [...(statusText && !conditions.includes(statusText) ? [statusText] : []), ...conditions];

    const meters = [];
    if (actor.hp !== undefined) meters.push(renderMeter('生命 / 气血', actor.hp, actor.maxHp, true));
    if (actor.qi !== undefined) meters.push(renderMeter('能量 / 灵息', actor.qi, actor.maxQi, false));
    if (Array.isArray(actor.customStats)) {
      for (const cs of actor.customStats) {
        if (cs && cs.label) meters.push(renderMeter(cs.label, cs.value, cs.max, Boolean(cs.hp)));
      }
    }

    const attrs = actor.attributes && typeof actor.attributes === 'object'
      ? Object.entries(actor.attributes)
      : [];
    const skills = Array.isArray(actor.skills) ? actor.skills : [];
    const abilities = Array.isArray(actor.abilities) ? actor.abilities : [];
    const items = Array.isArray(actor.items) ? actor.items : [];

    return `
      <article class="hud-card trpg-card">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
          <span class="kicker">${esc(kickerLabel)}</span>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            ${controllerName ? `<span class="hud-badge hud-badge--accent">玩家：${esc(controllerName)}</span>` : ''}
            ${allStatus.length
              ? `<span class="hud-badge hud-badge--warn">${esc(allStatus.join(' · '))}</span>`
              : '<span class="hud-badge hud-badge--good">状态正常</span>'
            }
          </div>
        </div>
        <div style="display:flex;align-items:baseline;gap:10px;flex-wrap:wrap;margin-top:6px;">
          <h3 style="margin:0;font-size:19px;">${esc(actor.name || actor.id || '未命名角色')}</h3>
          <span style="font-size:13px;color:var(--text-secondary);">
            ${esc([actor.gender, actor.age ? `${actor.age}岁` : '', actor.school, actor.role].filter(Boolean).join(' · '))}
          </span>
        </div>
        ${(actor.path || actor.realm) ? `
          <div style="font-size:12.5px;color:var(--text-secondary);margin-top:4px;">
            ${actor.path ? `流派/专长：${esc(actor.path)}` : ''}
            ${actor.path && actor.realm ? '　·　' : ''}
            ${actor.realm ? `阶位/境界：${esc(actor.realm)}` : ''}
          </div>
        ` : ''}
        ${meters.length ? `<div class="meters-grid">${meters.join('')}</div>` : ''}
        ${(actor.guard !== undefined || actor.resolve !== undefined) ? `
          <div style="display:flex;gap:14px;font-size:12.5px;color:var(--text-secondary);margin-bottom:10px;">
            ${actor.guard !== undefined ? `<span>防御/护体：<strong class="mono">${esc(actor.guard)}</strong></span>` : ''}
            ${actor.resolve !== undefined ? `<span>意志/定力：<strong class="mono">${esc(actor.resolve)}</strong></span>` : ''}
          </div>
        ` : ''}
        ${attrs.length ? `
          <div class="kicker" style="margin-top:10px;">ATTRIBUTES · 核心属性</div>
          <div class="attr-grid">
            ${attrs.map(([k, v]) => `<div class="attr-cell"><div class="attr-val">${esc(v)}</div><div class="attr-key">${esc(k)}</div></div>`).join('')}
          </div>
        ` : ''}
        ${skills.length ? `
          <div style="font-size:13px;margin:8px 0;">
            <span style="color:var(--text-secondary);">熟练技能：</span>${esc(skills.join(' · '))}
          </div>
        ` : ''}
        <div class="kicker" style="margin:12px 0 6px;">ABILITIES · 招式与特长</div>
        ${abilities.length
          ? abilities.map((ab) => `
              <div class="ability-item">
                <div style="display:flex;justify-content:space-between;gap:8px;">
                  <strong>${esc(ab.name)}</strong>
                  ${ab.cost ? `<span class="hud-badge">消耗 ${esc(ab.cost)}</span>` : ''}
                </div>
                ${ab.text ? `<div style="font-size:12.5px;color:var(--text-secondary);margin-top:3px;">${esc(ab.text)}</div>` : ''}
              </div>
            `).join('')
          : '<div style="font-size:12.5px;color:var(--text-muted);">暂无已记录的招式或能力。</div>'
        }
        <div class="kicker" style="margin:12px 0 6px;">INVENTORY · 随身物品</div>
        ${items.length
          ? `<div style="display:flex;gap:6px;flex-wrap:wrap;">${items.map((it) => `<span class="hud-badge">${esc(it)}</span>`).join('')}</div>`
          : '<div style="font-size:12.5px;color:var(--text-muted);">行囊空空。</div>'
        }
        ${actor.quote ? `<div class="quote-block">“${esc(actor.quote)}”</div>` : ''}
        ${actor.note ? `<div style="margin-top:10px;font-size:12.5px;color:var(--text-secondary);">备注：${esc(actor.note)}</div>` : ''}
      </article>
    `;
  }

  function renderTrpgTabContent() {
    const panel = document.getElementById('trpg-tab-panel');
    if (!app.state || !app.room) {
      panel.innerHTML = '';
      return;
    }

    const st = app.state;
    const r = app.room;
    const tab = app.trpgTab;

    if (tab === 'overview') {
      renderOverviewTab(panel, st, r);
      return;
    }

    if (tab === 'player') {
      if (!st.player) {
        panel.innerHTML = `
          <div class="hud-card trpg-card empty-box">
            <p class="empty-title">当前存档尚未创建主角卡</p>
            <p class="empty-desc">点击上方「角色认领 / 建卡」即可直接在浏览器里创建主角卡并认领，或由房主让 AI GM 建卡。</p>
          </div>
        `;
      } else {
        const holder = (r.members || []).find((m) => m.claimedActorId === 'pc' || m.claimedActorId === st.player.id);
        panel.innerHTML = renderActorCardHtml(st.player, 'PROTAGONIST · 主角角色卡', holder ? holder.nickname : '');
      }
      return;
    }

    if (tab === 'party') {
      const party = Array.isArray(st.party) ? st.party : [];
      if (!party.length) {
        panel.innerHTML = `
          <div class="hud-card trpg-card empty-box">
            <p class="empty-title">队伍中还没有其他同伴</p>
            <p class="empty-desc">联机队友可以在「角色认领 / 建卡」中直接新建自己的同伴角色卡加入队伍。</p>
          </div>
        `;
      } else {
        panel.innerHTML = `<div class="trpg-stack">${party.map((p) => {
          const holder = (r.members || []).find((m) => m.claimedActorId === p.id);
          return renderActorCardHtml(p, 'COMPANION · 同队角色卡', holder ? holder.nickname : '');
        }).join('')}</div>`;
      }
      return;
    }

    if (tab === 'clues') {
      const clues = Array.isArray(st.clues) ? st.clues : [];
      if (!clues.length) {
        panel.innerHTML = `<div class="hud-card trpg-card empty-box"><p class="empty-title">线索簿目前还是空白</p><p class="empty-desc">随着探索推进，GM 记录的调查发现会自动同步到这里。</p></div>`;
      } else {
        panel.innerHTML = `<div class="trpg-stack">${clues.map((c, idx) => `
          <article class="hud-card trpg-card">
            <div class="clue-row">
              <div class="seq-pill">${String(idx + 1).padStart(2, '0')}</div>
              <div>
                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                  <strong style="font-size:15.5px;">${esc(c.title || '未命名线索')}</strong>
                  ${c.status ? `<span class="hud-badge ${String(c.status).includes('关键') ? 'hud-badge--accent' : ''}">${esc(c.status)}</span>` : ''}
                </div>
                <p style="margin:6px 0 0;color:var(--text-secondary);">${esc(c.detail || '')}</p>
              </div>
            </div>
          </article>
        `).join('')}</div>`;
      }
      return;
    }

    if (tab === 'choices') {
      const history = Array.isArray(st.choiceHistory) ? st.choiceHistory.slice().reverse() : [];
      if (!history.length) {
        panel.innerHTML = `<div class="hud-card trpg-card empty-box"><p class="empty-title">还没有行动与抉择记录</p><p class="empty-desc">小队在「总览」里提交的每一拍抉择都会完整留档于此。</p></div>`;
      } else {
        panel.innerHTML = `<div class="trpg-stack">${history.map((item) => `
          <article class="hud-card trpg-card">
            <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;">
              <span class="kicker">#${esc(item.seq ?? '—')} · ${esc([item.act, item.sceneTitle].filter(Boolean).join(' · ') || '行动记录')}</span>
              <span class="hud-badge ${item.source === 'multiplayer' ? 'hud-badge--accent' : ''}">
                ${item.source === 'multiplayer' ? '联机小队合拍' : item.source === 'plugin' ? '面板点选' : '对话输入'}
              </span>
            </div>
            <p style="margin:8px 0 6px;font-size:15px;font-weight:550;">${esc(item.text || '')}</p>
            ${item.choiceContext ? `<div style="font-size:12.5px;color:var(--text-secondary);margin-bottom:6px;">${esc(item.choiceContext)}</div>` : ''}
            ${item.context ? `
              <details style="margin-top:6px;font-size:12.5px;color:var(--text-secondary);">
                <summary style="cursor:pointer;color:var(--cyan);">查看当场情境</summary>
                <div style="margin-top:6px;white-space:pre-wrap;padding:8px 10px;background:var(--bg-input);border-radius:6px;">${esc(item.context)}</div>
              </details>
            ` : ''}
            <div style="margin-top:8px;font-size:12px;color:var(--text-muted);">${esc(fmtTime(item.time))}</div>
          </article>
        `).join('')}</div>`;
      }
      return;
    }

    if (tab === 'log') {
      const entries = Array.isArray(st.log) ? st.log.slice().reverse() : [];
      if (!entries.length) {
        panel.innerHTML = `<div class="hud-card trpg-card empty-box"><p class="empty-title">战报尚未开启</p></div>`;
      } else {
        panel.innerHTML = `<div class="hud-card trpg-card">${entries.map((e) => `
          <div class="log-row">
            <div class="seq-pill">#${esc(e.seq ?? '—')}</div>
            <div>
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                <strong>${esc(e.title || e.kind || '记录')}</strong>
                ${e.kind ? `<span class="hud-badge">${esc(e.kind)}</span>` : ''}
                <span style="font-size:12px;color:var(--text-muted);">${esc(fmtTime(e.time))}</span>
              </div>
              <p style="margin:5px 0 0;white-space:pre-wrap;color:var(--text-primary);">${esc(e.text || '')}</p>
            </div>
          </div>
        `).join('')}</div>`;
      }
      return;
    }

    if (tab === 'rolls') {
      const rolls = Array.isArray(st.rolls) ? st.rolls.slice().reverse() : [];
      if (!rolls.length) {
        panel.innerHTML = `<div class="hud-card trpg-card empty-box"><p class="empty-title">还没有掷骰检定记录</p></div>`;
      } else {
        panel.innerHTML = `<div class="trpg-stack">${rolls.map((rl) => {
          const toneClass = rl.success === true ? 'ok' : rl.success === false ? 'no' : '';
          const verdict = rl.success === true
            ? (rl.critical ? '大成功' : '成功')
            : rl.success === false
              ? (rl.fumble ? '大失败' : '失败')
              : '';
          const verdictBadge = verdict
            ? `<span class="hud-badge ${rl.success ? 'hud-badge--good' : 'hud-badge--bad'}">${verdict}</span>`
            : '';
          const modeLabel = rl.mode === 'advantage' ? '优势' : rl.mode === 'disadvantage' ? '劣势' : '';
          return `
            <article class="hud-card trpg-card">
              <div class="roll-row">
                <div class="roll-total ${toneClass}">${esc(rl.total)}</div>
                <div>
                  <div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap;">
                    <strong>${esc(rl.actor || '检定')}</strong>
                    <span style="color:var(--text-secondary);">${esc(rl.label || '')}</span>
                    ${modeLabel ? `<span class="hud-badge">${modeLabel}</span>` : ''}
                    ${rl.dc !== null && rl.dc !== undefined ? `<span class="hud-badge mono">DC ${esc(rl.dc)}</span>` : ''}
                    ${verdictBadge}
                  </div>
                  <div class="mono" style="margin-top:4px;font-size:13px;color:var(--cyan-bright);">${esc(rl.detail || rl.expression || '')}</div>
                  <div style="margin-top:4px;font-size:12px;color:var(--text-muted);">#${esc(rl.seq ?? '—')} · ${esc(fmtTime(rl.time))}</div>
                </div>
              </div>
            </article>
          `;
        }).join('')}</div>`;
      }
    }
  }

  function renderOverviewTab(panel, st, r) {
    const scene = st.scene || {};
    const choices = Array.isArray(scene.choices) ? scene.choices : [];
    const choiceContexts = Array.isArray(scene.choiceContexts) ? scene.choiceContexts : [];
    const isMultiple = scene.selectionMode === 'multiple';
    const self = getSelfMember();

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
          const wasMyPick = mySubmission && Array.isArray(mySubmission.indexes) && mySubmission.indexes.includes(idx);
          return `
            <li>
              <button type="button" class="choice-btn${wasMyPick ? ' picked' : ''}" data-pick-idx="${idx}" ${locked ? 'disabled' : ''}>
                <span class="choice-num">${String(idx + 1).padStart(2, '0')}</span>
                <span><span>${esc(ch)}</span>${subCtx}</span>
              </button>
            </li>
          `;
        }).join('')}</ol>`
      : '<div style="margin:10px 0;font-size:13px;color:var(--text-muted);">当前场景没有预设固定选项，可直接在下方输入框自由描述你的角色行动。</div>';

    // Mini Party Glance
    const partyActors = [
      ...(st.player ? [{ id: 'pc', tag: '主角', actor: st.player }] : []),
      ...(Array.isArray(st.party) ? st.party.map((p) => ({ id: p.id, tag: '同队', actor: p })) : []),
    ];

    const miniPartyHtml = partyActors.length
      ? `<div class="mini-grid">${partyActors.map((item) => {
          const a = item.actor;
          const holder = (r.members || []).find((m) => m.claimedActorId === item.id || (item.id === 'pc' && m.claimedActorId === a.id));
          return `
            <div class="hud-card" style="padding:13px 15px;">
              <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
                <strong>${esc(a.name || item.id)}</strong>
                <div style="display:flex;gap:4px;">
                  ${holder ? `<span class="hud-badge hud-badge--accent">${esc(holder.nickname)}</span>` : ''}
                  <span class="hud-badge">${esc(item.tag)}</span>
                </div>
              </div>
              <div style="font-size:12px;color:var(--text-secondary);margin-top:2px;">${esc([a.role, a.path].filter(Boolean).join(' · ') || a.status || '正常')}</div>
              ${a.hp !== undefined ? `<div style="margin-top:8px;">${renderMeter('HP', a.hp, a.maxHp, true)}</div>` : ''}
            </div>
          `;
        }).join('')}</div>`
      : '';

    const clock = st.clock;
    const clockHtml = clock
      ? `
        <div class="hud-card trpg-card">
          <div class="kicker">COUNTDOWN CLOCK · 局势倒计时</div>
          <div style="margin-top:6px;font-weight:650;font-size:15px;">${esc(clock.label || '倒计时')}</div>
          <div style="margin-top:8px;">${renderMeter(clock.note || '当前进度', clock.value ?? 0, clock.max ?? 4, false)}</div>
        </div>
      `
      : '';

    const endingHtml = st.ending
      ? `
        <div class="hud-card trpg-card" style="border-color:var(--good);">
          <div class="kicker" style="color:var(--good);">CAMPAIGN ENDING · 本话完结</div>
          <h3 style="margin:6px 0;">${esc(st.ending.title || '完结')}</h3>
          <p style="margin:0;white-space:pre-wrap;">${esc(st.ending.text || '')}</p>
        </div>
      `
      : '';

    const clues = Array.isArray(st.clues) ? st.clues : [];
    const cluesGlanceHtml = clues.length
      ? `
        <div class="hud-card trpg-card">
          <div class="kicker">CLUES AT A GLANCE · 已获线索 (${clues.length})</div>
          <div style="display:flex;gap:7px;flex-wrap:wrap;margin-top:9px;">
            ${clues.map((c) => `<span class="hud-badge hud-badge--accent">${esc(c.title)}</span>`).join('')}
          </div>
        </div>
      `
      : '';

    panel.innerHTML = `
      <div class="trpg-stack">
        ${endingHtml}
        <section class="hud-card trpg-card">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">
            <span class="kicker">CURRENT SCENE · ${esc(scene.act || '当前幕')}</span>
            ${scene.state ? `<span class="hud-badge hud-badge--accent">${esc(scene.state)}</span>` : ''}
          </div>
          <h3 class="scene-title">${esc(scene.title || '等待开场')}</h3>
          ${scene.summary ? `<p class="scene-summary">${esc(scene.summary)}</p>` : ''}
          ${scene.goal ? `<div class="scene-goal"><span class="kicker">眼下目标</span><span>${esc(scene.goal)}</span></div>` : ''}
          ${scene.context ? `<div class="scene-context">${esc(scene.context)}</div>` : ''}

          <div style="margin-top:12px;">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">
              <span class="kicker">YOUR ACTION · 提交本拍行动 ${isMultiple ? '（支持多选）' : '（点击选项或输入自由行动）'}</span>
              ${!self ? '<span class="hud-badge hud-badge--warn">当前为旁观态，请先在上方填写昵称加入房间</span>' : ''}
            </div>

            ${choicesHtml}

            <div class="custom-action-bar">
              <input type="text" class="hud-input" id="overview-custom-input" maxlength="2000"
                value="${esc(app.draftCustom)}"
                placeholder="${self ? '或者，用一句话描述你想采取的自由行动…' : '先加入房间后即可输入自由行动…'}"
                ${locked ? 'disabled' : ''} />
              <button type="button" class="btn btn-primary" id="overview-submit-btn" ${locked ? 'disabled' : ''}>
                ${isMultiple ? '提交多选 / 行动' : '提交行动'}
              </button>
            </div>

            ${mySubmission ? `
              <div class="hud-banner">
                <strong>你已表态：</strong>
                ${esc([...(mySubmission.texts || []), mySubmission.custom ? `自定义：${mySubmission.custom}` : ''].filter(Boolean).join('；'))}
                <span style="color:var(--text-secondary);">（在其他队友表态结算前，重新点击选项可修改你的行动）</span>
              </div>
            ` : ''}

            ${roundDispatched ? `
              <div class="hud-banner hud-banner--warn">
                <strong>小队行动已汇总派发给房主 AI GM！</strong>
                <div style="margin-top:3px;font-size:12.5px;">${esc((st.pendingChoice && st.pendingChoice.text) || '等待房主在 DeepSeek Harness 中完成判定并推进下一幕场景…')}</div>
              </div>
            ` : ''}
          </div>
        </section>

        ${miniPartyHtml}
        ${clockHtml}
        ${cluesGlanceHtml}
      </div>
    `;

    const customInput = panel.querySelector('#overview-custom-input');
    if (customInput) {
      customInput.oninput = () => {
        app.draftCustom = customInput.value;
      };
      customInput.onkeydown = (ev) => {
        if (ev.key === 'Enter') {
          ev.preventDefault();
          submitOverviewAction(isMultiple ? app.draftIndexes : [], app.draftCustom);
        }
      };
    }

    panel.querySelectorAll('[data-pick-idx]').forEach((btn) => {
      btn.onclick = () => {
        const idx = Number(btn.getAttribute('data-pick-idx'));
        submitOverviewAction([idx], app.draftCustom);
      };
    });

    panel.querySelectorAll('[data-toggle-idx]').forEach((chk) => {
      chk.onchange = () => {
        const idx = Number(chk.getAttribute('data-toggle-idx'));
        if (chk.checked) {
          if (!app.draftIndexes.includes(idx)) app.draftIndexes.push(idx);
          app.draftIndexes.sort((a, b) => a - b);
        } else {
          app.draftIndexes = app.draftIndexes.filter((x) => x !== idx);
        }
        renderOverviewTab(panel, st, r);
      };
    });

    const submitBtn = panel.querySelector('#overview-submit-btn');
    if (submitBtn) {
      submitBtn.onclick = () => {
        submitOverviewAction(isMultiple ? app.draftIndexes : [], app.draftCustom);
      };
    }
  }

  async function submitOverviewAction(indexes, custom) {
    if (!app.activeRoomCode || !app.state) return;
    if (!app.playerToken) {
      showToast('请先在上方填写昵称并点击「加入 / 重连房间」后再提交行动', true);
      document.getElementById('input-join-nick').focus();
      return;
    }

    const safeIndexes = Array.isArray(indexes) ? indexes : [];
    const cleanCustom = String(custom || '').trim();
    if (safeIndexes.length === 0 && !cleanCustom) {
      showToast('请选择一个选项，或者输入一句自定义行动', true);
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
        showToast('全队表态完毕，行动已派发给房主 GM！');
      } else {
        showToast('你的行动已记录，正在等待其他队友表态…');
      }
    } catch (err) {
      showToast(err.message, true);
    } finally {
      app.submittingChoice = false;
      renderPlayWorkspace();
    }
  }

  /* ------------------------------------------------------------------------ */
  /* Bootstrap                                                                 */
  /* ------------------------------------------------------------------------ */

  async function init() {
    if (app.nickname) {
      document.getElementById('input-join-nick').value = app.nickname;
    }

    await refreshConsole();

    const initialRoom = searchParams.get('room');
    if (initialRoom) {
      await openRoomInPlayTable(initialRoom);
    }

    setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      if (app.mode === 'console') {
        refreshConsole();
      } else {
        pollActiveRoomFallback();
      }
    }, 4500);
  }

  init();
})();
