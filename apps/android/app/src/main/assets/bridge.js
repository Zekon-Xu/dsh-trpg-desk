/**
 * Unified Native Android Bridge & Browser/Node Fallback Adapter.
 *
 * Inside the Android APK, uses `window.TrpgAndroidBridge` (@JavascriptInterface) for:
 * - Atomic persistent JSON file storage (`filesDir/trpg_storage/`)
 * - Native Share Sheet & SAF file save (`exportJsonShare` / `saveJsonDocument`)
 * - System browser external URL opening (`openExternalUrl`)
 * - 100% CORS-free native HTTP & streaming SSE (`httpRequestAsync` / `streamChatCompletions`)
 *
 * In Node.js automated tests or desktop browser preview, transparently falls back
 * to `localStorage` / in-memory Map + standard `fetch()`.
 */

const memoryStorage = new Map();
const pendingHttpMap = new Map();
const activeStreamMap = new Map();
let reqSeq = 1;

function ensureGlobalCallbacks() {
  const g = typeof window !== 'undefined' ? window : globalThis;
  if (!g.__trpgBridgeWired) {
    g.__trpgBridgeWired = true;
    g.__trpgOnHttpResponse = (reqId, rawJson) => {
      const pending = pendingHttpMap.get(reqId);
      if (!pending) return;
      pendingHttpMap.delete(reqId);
      try {
        const parsed = typeof rawJson === 'string' ? JSON.parse(rawJson) : rawJson;
        pending.resolve(parsed);
      } catch (err) {
        pending.resolve({
          ok: false,
          status: 0,
          statusText: 'BRIDGE_PARSE_ERROR',
          body: String(rawJson || ''),
          error: err && err.message ? err.message : 'Invalid bridge JSON',
        });
      }
    };

    g.__trpgOnStreamEvent = (reqId, rawEvent) => {
      const handler = activeStreamMap.get(reqId);
      if (!handler) return;
      let evt = rawEvent;
      if (typeof rawEvent === 'string') {
        try {
          evt = JSON.parse(rawEvent);
        } catch {
          return;
        }
      }
      if (!evt || typeof evt !== 'object') return;
      if (evt.type === 'open') {
        if (handler.onOpen) handler.onOpen(evt.status || 200);
      } else if (evt.type === 'chunk') {
        if (handler.onLine && typeof evt.line === 'string') {
          handler.onLine(evt.line);
        }
      } else if (evt.type === 'done') {
        activeStreamMap.delete(reqId);
        handler.resolve({ ok: true });
      } else if (evt.type === 'aborted') {
        activeStreamMap.delete(reqId);
        const abortErr = new Error('请求已手动中止');
        abortErr.name = 'AbortError';
        handler.reject(abortErr);
      } else if (evt.type === 'error') {
        activeStreamMap.delete(reqId);
        const err = new Error(evt.error || `HTTP ${evt.status || 0}`);
        err.status = evt.status || 0;
        err.rawBody = evt.error || '';
        handler.reject(err);
      }
    };
  }
}

export function getNativeBridge() {
  ensureGlobalCallbacks();
  if (typeof window !== 'undefined' && window.TrpgAndroidBridge) {
    return window.TrpgAndroidBridge;
  }
  if (typeof globalThis !== 'undefined' && globalThis.TrpgAndroidBridge) {
    return globalThis.TrpgAndroidBridge;
  }
  return null;
}

export function isNativeAndroid() {
  return Boolean(getNativeBridge());
}

export function getAppInfo() {
  const bridge = getNativeBridge();
  if (bridge && typeof bridge.getAppInfo === 'function') {
    try {
      return JSON.parse(bridge.getAppInfo());
    } catch {
      // ignore
    }
  }
  return {
    packageName: 'io.github.zekonxu.trpgdesk',
    versionName: '2.3.1',
    versionCode: 20301,
    platform: 'web-preview',
  };
}

export function readStorageRaw(key) {
  const safeKey = String(key || '').trim();
  if (!safeKey) return '';
  const bridge = getNativeBridge();
  if (bridge && typeof bridge.readStorage === 'function') {
    try {
      return bridge.readStorage(safeKey) || '';
    } catch {
      return '';
    }
  }
  if (typeof localStorage !== 'undefined') {
    try {
      return localStorage.getItem(`trpgdesk:${safeKey}`) || '';
    } catch {
      // fallback to memory
    }
  }
  return memoryStorage.get(safeKey) || '';
}

export function writeStorageRaw(key, jsonStr) {
  const safeKey = String(key || '').trim();
  if (!safeKey) return false;
  const payload = typeof jsonStr === 'string' ? jsonStr : JSON.stringify(jsonStr);
  const bridge = getNativeBridge();
  if (bridge && typeof bridge.writeStorage === 'function') {
    try {
      const res = JSON.parse(bridge.writeStorage(safeKey, payload) || '{}');
      return Boolean(res.ok);
    } catch {
      return false;
    }
  }
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(`trpgdesk:${safeKey}`, payload);
      return true;
    } catch {
      // fallback to memory
    }
  }
  memoryStorage.set(safeKey, payload);
  return true;
}

export function storageGetJson(key, fallback = null) {
  const raw = readStorageRaw(key);
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function storageSetJson(key, value) {
  return writeStorageRaw(key, JSON.stringify(value, null, 2));
}

export function storageDelete(key) {
  const safeKey = String(key || '').trim();
  if (!safeKey) return false;
  const bridge = getNativeBridge();
  if (bridge && typeof bridge.deleteStorage === 'function') {
    try {
      const res = JSON.parse(bridge.deleteStorage(safeKey) || '{}');
      return Boolean(res.ok);
    } catch {
      return false;
    }
  }
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.removeItem(`trpgdesk:${safeKey}`);
    } catch {
      // ignore
    }
  }
  memoryStorage.delete(safeKey);
  return true;
}

export function storageListKeys() {
  const bridge = getNativeBridge();
  if (bridge && typeof bridge.listFiles === 'function') {
    try {
      const arr = JSON.parse(bridge.listFiles() || '[]');
      return Array.isArray(arr) ? arr : [];
    } catch {
      return [];
    }
  }
  if (typeof localStorage !== 'undefined') {
    try {
      const out = [];
      for (let i = 0; i < localStorage.length; i += 1) {
        const k = localStorage.key(i);
        if (k && k.startsWith('trpgdesk:')) {
          out.push(k.slice('trpgdesk:'.length));
        }
      }
      return out;
    } catch {
      // ignore
    }
  }
  return Array.from(memoryStorage.keys());
}

export function exportJsonShare(filename, dataOrJson) {
  const jsonStr = typeof dataOrJson === 'string' ? dataOrJson : JSON.stringify(dataOrJson, null, 2);
  const safeName = String(filename || 'trpg-save.json').endsWith('.json')
    ? String(filename)
    : `${filename}.json`;
  const bridge = getNativeBridge();
  if (bridge && typeof bridge.exportJsonShare === 'function') {
    try {
      return JSON.parse(bridge.exportJsonShare(safeName, jsonStr) || '{"ok":true}');
    } catch {
      return { ok: true };
    }
  }
  if (typeof document !== 'undefined' && typeof Blob !== 'undefined') {
    const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = safeName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    return { ok: true, filename: safeName };
  }
  return { ok: true, filename: safeName, content: jsonStr };
}

export function saveJsonToDevice(filename, dataOrJson) {
  const jsonStr = typeof dataOrJson === 'string' ? dataOrJson : JSON.stringify(dataOrJson, null, 2);
  const safeName = String(filename || 'trpg-save.json').endsWith('.json')
    ? String(filename)
    : `${filename}.json`;
  const bridge = getNativeBridge();
  if (bridge && typeof bridge.saveJsonDocument === 'function') {
    try {
      return JSON.parse(bridge.saveJsonDocument(safeName, jsonStr) || '{"ok":true}');
    } catch {
      return { ok: true };
    }
  }
  return exportJsonShare(safeName, jsonStr);
}

export function openExternalUrl(url) {
  const clean = String(url || '').trim();
  if (!/^https?:\/\//i.test(clean)) return false;
  const bridge = getNativeBridge();
  if (bridge && typeof bridge.openExternalUrl === 'function') {
    return Boolean(bridge.openExternalUrl(clean));
  }
  if (typeof window !== 'undefined' && typeof window.open === 'function') {
    window.open(clean, '_blank', 'noopener,noreferrer');
    return true;
  }
  return false;
}

/**
 * CORS-free HTTP request supporting both Android Native Bridge and standard fetch fallback.
 */
export async function corsFreeRequest(options = {}) {
  const {
    url,
    method = 'GET',
    headers = {},
    body = undefined,
    timeoutMs = 30000,
    fetchImpl = globalThis.fetch,
  } = options;

  const serializedBody =
    body === undefined || body === null
      ? undefined
      : typeof body === 'string'
        ? body
        : JSON.stringify(body);

  const bridge = getNativeBridge();
  if (bridge) {
    const payload = JSON.stringify({
      url,
      method,
      headers,
      ...(serializedBody !== undefined ? { body: serializedBody } : {}),
      timeoutMs,
    });

    let res;
    if (typeof bridge.httpRequestAsync === 'function') {
      const reqId = `http_${Date.now()}_${reqSeq++}`;
      res = await new Promise((resolve) => {
        pendingHttpMap.set(reqId, { resolve });
        bridge.httpRequestAsync(reqId, payload);
      });
    } else if (typeof bridge.httpRequest === 'function') {
      const raw = bridge.httpRequest(payload);
      res = JSON.parse(raw || '{}');
    }

    const textBody = typeof res.body === 'string' ? res.body : '';
    return {
      ok: Boolean(res.ok),
      status: Number(res.status) || 0,
      statusText: res.statusText || '',
      headers: res.headers || {},
      body: textBody,
      error: res.error || '',
      json() {
        return JSON.parse(textBody || '{}');
      },
    };
  }

  if (typeof fetchImpl !== 'function') {
    throw new Error('No fetch implementation or Android Native Bridge available.');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const resp = await fetchImpl(url, {
      method,
      headers: {
        ...(serializedBody !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      body: serializedBody,
      signal: controller.signal,
    });
    const textBody = await resp.text();
    const outHeaders = {};
    if (resp.headers && typeof resp.headers.forEach === 'function') {
      resp.headers.forEach((v, k) => {
        outHeaders[String(k).toLowerCase()] = v;
      });
    }
    return {
      ok: resp.ok,
      status: resp.status,
      statusText: resp.statusText || '',
      headers: outHeaders,
      body: textBody,
      error: resp.ok ? '' : textBody,
      json() {
        return JSON.parse(textBody || '{}');
      },
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      statusText: 'NETWORK_ERROR',
      headers: {},
      body: '',
      error: err && err.message ? err.message : String(err),
      json() {
        return {};
      },
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * CORS-free streaming SSE chat completions reader.
 * Invokes `onLine(line)` for every non-empty line emitted by the endpoint.
 */
export async function corsFreeStreamLines(options = {}) {
  const {
    url,
    method = 'POST',
    headers = {},
    body = {},
    timeoutMs = 120000,
    onOpen = null,
    onLine,
    signal = null,
    fetchImpl = globalThis.fetch,
  } = options;

  const serializedBody = typeof body === 'string' ? body : JSON.stringify(body);
  const bridge = getNativeBridge();

  if (bridge && typeof bridge.streamChatCompletions === 'function') {
    const reqId = `sse_${Date.now()}_${reqSeq++}`;
    return new Promise((resolve, reject) => {
      activeStreamMap.set(reqId, { onOpen, onLine, resolve, reject });
      if (signal) {
        if (signal.aborted) {
          activeStreamMap.delete(reqId);
          const abortErr = new Error('请求已手动中止');
          abortErr.name = 'AbortError';
          reject(abortErr);
          return;
        }
        signal.addEventListener(
          'abort',
          () => {
            if (typeof bridge.abortStream === 'function') {
              bridge.abortStream(reqId);
            }
          },
          { once: true },
        );
      }
      bridge.streamChatCompletions(
        reqId,
        JSON.stringify({
          url,
          method,
          headers: {
            'Content-Type': 'application/json',
            ...headers,
          },
          body: serializedBody,
          timeoutMs,
        }),
      );
    });
  }

  if (typeof fetchImpl !== 'function') {
    throw new Error('No fetch implementation or Android Native Bridge available.');
  }

  const resp = await fetchImpl(url, {
    method,
    headers: {
      'Content-Type': 'application/json',
      Accept: 'text/event-stream, application/json',
      ...headers,
    },
    body: serializedBody,
    signal: signal || undefined,
  });

  if (!resp.ok) {
    const errText = await resp.text();
    const err = new Error(errText || `HTTP ${resp.status}`);
    err.status = resp.status;
    err.rawBody = errText;
    throw err;
  }

  if (onOpen) onOpen(resp.status);

  if (!resp.body || typeof resp.body.getReader !== 'function') {
    const fullText = await resp.text();
    for (const line of fullText.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (trimmed && !trimmed.startsWith(':') && onLine) {
        onLine(line);
      }
    }
    return { ok: true };
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let newlineIdx = buffer.indexOf('\n');
    while (newlineIdx !== -1) {
      const line = buffer.slice(0, newlineIdx).replace(/\r$/, '');
      buffer = buffer.slice(newlineIdx + 1);
      const trimmed = line.trim();
      if (trimmed && !trimmed.startsWith(':') && onLine) {
        onLine(line);
      }
      newlineIdx = buffer.indexOf('\n');
    }
  }
  buffer += decoder.decode();
  if (buffer.trim() && !buffer.trim().startsWith(':') && onLine) {
    onLine(buffer.trim());
  }
  return { ok: true };
}

/* -------------------------------------------------------------------------- */
/* GitHub Releases Online Self-Updater (`🔄 在线更新`)                         */
/* -------------------------------------------------------------------------- */

export const DEFAULT_UPDATE_REPO = 'Zekon-Xu/dsh-trpg-desk';

export function compareSemver(a, b) {
  const pa = String(a || '').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i += 1) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff > 0 ? 1 : -1;
  }
  return 0;
}

export function parseSha256Sums(rawText, targetFilename) {
  const lines = String(rawText || '').split(/\r?\n/);
  const wanted = String(targetFilename || '').trim().toLowerCase();
  for (const line of lines) {
    const m = line.trim().match(/^([0-9a-fA-F]{64})\s+\*?(.+)$/);
    if (!m) continue;
    const hash = m[1].toLowerCase();
    const fname = m[2].trim().split(/[\\/]/).pop().toLowerCase();
    if (!wanted || fname === wanted) return hash;
  }
  return '';
}

export async function checkGithubReleaseUpdate({
  currentVersion = '',
  repo = DEFAULT_UPDATE_REPO,
  apiBaseUrl = 'https://api.github.com',
  fetchImpl = undefined,
} = {}) {
  const curVer = String(currentVersion || getAppInfo().versionName || '2.3.0').replace(/^v/i, '');
  const cleanBase = String(apiBaseUrl || 'https://api.github.com').replace(/\/+$/, '');
  const url = `${cleanBase}/repos/${repo}/releases/latest`;
  const resp = await corsFreeRequest({
    url,
    method: 'GET',
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': `TRPG-Desk-Android/${curVer}` },
    timeoutMs: 15000,
    fetchImpl,
  });
  if (!resp.ok) {
    throw new Error(`检查 GitHub 更新失败 (HTTP ${resp.status})`);
  }
  const rel = resp.json();
  const tagName = String(rel.tag_name || '').trim();
  const latestVersion = tagName.replace(/^v/i, '') || curVer;
  const assets = Array.isArray(rel.assets) ? rel.assets : [];
  const apkAsset = assets.find((a) => String(a.name || '').toLowerCase().endsWith('.apk')) || null;
  const shaAsset = assets.find((a) => String(a.name || '').toUpperCase() === 'SHA256SUMS.TXT') || null;

  let expectedSha256 = '';
  if (apkAsset && shaAsset && shaAsset.browser_download_url) {
    try {
      const shaResp = await corsFreeRequest({
        url: shaAsset.browser_download_url,
        method: 'GET',
        timeoutMs: 10000,
        fetchImpl,
      });
      if (shaResp.ok && shaResp.body) {
        expectedSha256 = parseSha256Sums(shaResp.body, apkAsset.name);
      }
    } catch {
      // Optional SHA256SUMS lookup failure does not block release check
    }
  }

  return {
    ok: true,
    repo,
    currentVersion: curVer,
    latestVersion,
    tagName: tagName || `v${latestVersion}`,
    hasUpdate: compareSemver(latestVersion, curVer) > 0,
    releaseUrl: rel.html_url || `https://github.com/${repo}/releases/latest`,
    releaseNotes: String(rel.body || '').trim(),
    publishedAt: rel.published_at || '',
    apkAsset: apkAsset
      ? {
          name: apkAsset.name,
          size: Number(apkAsset.size) || 0,
          downloadUrl: apkAsset.browser_download_url,
          expectedSha256,
        }
      : null,
  };
}

export function downloadAndInstallApk(apkUrl, filename, expectedSha256 = '', onProgress = null) {
  const g = typeof window !== 'undefined' ? window : globalThis;
  g.__trpgUpdateProgress = (rawEvt) => {
    let evt = rawEvt;
    if (typeof rawEvt === 'string') {
      try {
        evt = JSON.parse(rawEvt);
      } catch {
        return;
      }
    }
    if (typeof onProgress === 'function') onProgress(evt);
  };
  const bridge = getNativeBridge();
  if (bridge && typeof bridge.downloadAndInstallApk === 'function') {
    try {
      const raw = bridge.downloadAndInstallApk(String(apkUrl || ''), String(filename || ''), String(expectedSha256 || ''));
      return JSON.parse(raw || '{"ok":true}');
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  }
  openExternalUrl(apkUrl);
  return { ok: true, mode: 'external-browser' };
}

export function installDownloadedApk(filename) {
  const bridge = getNativeBridge();
  if (bridge && typeof bridge.installDownloadedApk === 'function') {
    try {
      return JSON.parse(bridge.installDownloadedApk(String(filename || '')) || '{"ok":true}');
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  }
  return { ok: false, error: 'NATIVE_BRIDGE_UNAVAILABLE' };
}

export function pickNativeConfigFile(onImported) {
  const g = typeof window !== 'undefined' ? window : globalThis;
  g.__onNativeConfigImported = (text, filename) => {
    if (typeof onImported === 'function') {
      onImported(String(text || ''), String(filename || 'config.json'));
    }
  };
  const bridge = getNativeBridge();
  if (bridge && typeof bridge.pickConfigFile === 'function') {
    try {
      bridge.pickConfigFile();
      return { ok: true, mode: 'native' };
    } catch (err) {
      return { ok: false, mode: 'native-error', error: err && err.message ? err.message : String(err) };
    }
  }
  return { ok: false, mode: 'web-input' };
}
