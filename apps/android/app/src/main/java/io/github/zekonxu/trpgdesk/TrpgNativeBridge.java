package io.github.zekonxu.trpgdesk;

import android.content.ClipData;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Native bridge exposed to WebView as window.TrpgAndroidBridge.
 *
 * Provides:
 * 1) Persistent atomic file storage under filesDir/trpg_storage/ (never wiped like WebView cache)
 * 2) Native JSON share sheet & SAF save-to-device document export
 * 3) External system browser launcher (e.g. DeepSeek Open Platform API keys console)
 * 4) CORS-free native HTTP & streaming SSE proxy via HttpURLConnection for all LLM & Multiplayer endpoints
 */
public final class TrpgNativeBridge {

    private static final int DEFAULT_CONNECT_TIMEOUT_MS = 20000;
    private static final int DEFAULT_READ_TIMEOUT_MS = 120000;

    private final MainActivity activity;
    private final WebView webView;
    private final ExecutorService executor = Executors.newCachedThreadPool();
    private final ConcurrentHashMap<String, HttpURLConnection> activeStreams = new ConcurrentHashMap<>();
    private final Object storageLock = new Object();

    public TrpgNativeBridge(MainActivity activity, WebView webView) {
        this.activity = activity;
        this.webView = webView;
    }

    public void shutdown() {
        for (HttpURLConnection conn : activeStreams.values()) {
            try {
                conn.disconnect();
            } catch (Exception ignored) {
            }
        }
        activeStreams.clear();
        executor.shutdownNow();
    }

    private File getStorageDir() {
        File dir = new File(activity.getFilesDir(), "trpg_storage");
        if (!dir.exists()) {
            //noinspection ResultOfMethodCallIgnored
            dir.mkdirs();
        }
        return dir;
    }

    private File getExportsDir() {
        File dir = new File(activity.getFilesDir(), "exports");
        if (!dir.exists()) {
            //noinspection ResultOfMethodCallIgnored
            dir.mkdirs();
        }
        return dir;
    }

    private String sanitizeKey(String rawKey) {
        if (rawKey == null) return "";
        String cleaned = rawKey.trim().replaceAll("[^a-zA-Z0-9._\\-]", "_");
        if (cleaned.length() > 120) {
            cleaned = cleaned.substring(0, 120);
        }
        while (cleaned.startsWith(".")) {
            cleaned = cleaned.substring(1);
        }
        return cleaned;
    }

    private String sanitizeExportFilename(String rawFilename) {
        String base = rawFilename == null ? "" : rawFilename.trim();
        base = base.replaceAll("[^a-zA-Z0-9._\\-\\u4e00-\\u9fa5]", "_");
        while (base.startsWith(".")) {
            base = base.substring(1);
        }
        if (base.isEmpty()) {
            base = "trpg-save-" + System.currentTimeMillis() + ".json";
        }
        if (!base.toLowerCase().endsWith(".json")) {
            base = base + ".json";
        }
        return base;
    }

    private static String readAllUtf8(File file) throws IOException {
        try (FileInputStream in = new FileInputStream(file);
             ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) != -1) {
                out.write(buf, 0, n);
            }
            return new String(out.toByteArray(), StandardCharsets.UTF_8);
        }
    }

    private static String readStreamUtf8(InputStream in) throws IOException {
        if (in == null) return "";
        try (ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buf = new byte[8192];
            int n;
            while ((n = in.read(buf)) != -1) {
                out.write(buf, 0, n);
            }
            return new String(out.toByteArray(), StandardCharsets.UTF_8);
        }
    }

    private static void atomicWriteUtf8(File target, String content) throws IOException {
        File parent = target.getParentFile();
        if (parent != null && !parent.exists()) {
            //noinspection ResultOfMethodCallIgnored
            parent.mkdirs();
        }
        byte[] bytes = (content == null ? "" : content).getBytes(StandardCharsets.UTF_8);
        if (target.exists() && target.length() > 0) {
            File bak = new File(parent, target.getName() + ".bak");
            try (FileInputStream fis = new FileInputStream(target);
                 FileOutputStream fos = new FileOutputStream(bak)) {
                byte[] buf = new byte[8192];
                int n;
                while ((n = fis.read(buf)) != -1) {
                    fos.write(buf, 0, n);
                }
                fos.getFD().sync();
            } catch (Exception ignored) {
            }
        }
        File tmp = new File(parent, "." + target.getName() + "." + System.nanoTime() + ".tmp");
        try (FileOutputStream fos = new FileOutputStream(tmp)) {
            fos.write(bytes);
            fos.flush();
            fos.getFD().sync();
        }
        if (!tmp.renameTo(target)) {
            try (FileOutputStream fos = new FileOutputStream(target)) {
                fos.write(bytes);
                fos.flush();
                fos.getFD().sync();
            } finally {
                //noinspection ResultOfMethodCallIgnored
                tmp.delete();
            }
        }
    }

    private static String jsQuote(String value) {
        String quoted = JSONObject.quote(value == null ? "" : value);
        return quoted.replace("\u2028", "\\u2028").replace("\u2029", "\\u2029");
    }

    private void evalJs(final String script) {
        webView.post(() -> {
            try {
                webView.evaluateJavascript(script, null);
            } catch (Exception ignored) {
            }
        });
    }

    @JavascriptInterface
    public String getAppInfo() {
        try {
            JSONObject info = new JSONObject();
            info.put("packageName", activity.getPackageName());
            info.put("versionName", "2.2.0");
            info.put("versionCode", 20200);
            info.put("platform", "android");
            info.put("sdkInt", Build.VERSION.SDK_INT);
            info.put("manufacturer", Build.MANUFACTURER);
            info.put("model", Build.MODEL);
            return info.toString();
        } catch (Exception e) {
            return "{\"platform\":\"android\",\"versionName\":\"2.2.0\"}";
        }
    }

    @JavascriptInterface
    public String readStorage(String key) {
        String safe = sanitizeKey(key);
        if (safe.isEmpty()) return "";
        synchronized (storageLock) {
            File file = new File(getStorageDir(), safe + ".json");
            if (file.exists() && file.isFile()) {
                try {
                    return readAllUtf8(file);
                } catch (Exception ignored) {
                }
            }
            File bak = new File(getStorageDir(), safe + ".json.bak");
            if (bak.exists() && bak.isFile()) {
                try {
                    return readAllUtf8(bak);
                } catch (Exception ignored) {
                }
            }
            return "";
        }
    }

    @JavascriptInterface
    public String writeStorage(String key, String json) {
        String safe = sanitizeKey(key);
        if (safe.isEmpty()) {
            return "{\"ok\":false,\"error\":\"INVALID_KEY\"}";
        }
        synchronized (storageLock) {
            try {
                File file = new File(getStorageDir(), safe + ".json");
                atomicWriteUtf8(file, json == null ? "" : json);
                JSONObject res = new JSONObject();
                res.put("ok", true);
                res.put("key", safe);
                res.put("bytes", file.length());
                return res.toString();
            } catch (Exception e) {
                try {
                    JSONObject err = new JSONObject();
                    err.put("ok", false);
                    err.put("error", e.getMessage() == null ? "WRITE_FAILED" : e.getMessage());
                    return err.toString();
                } catch (Exception ignored) {
                    return "{\"ok\":false,\"error\":\"WRITE_FAILED\"}";
                }
            }
        }
    }

    @JavascriptInterface
    public String deleteStorage(String key) {
        String safe = sanitizeKey(key);
        if (safe.isEmpty()) return "{\"ok\":false}";
        synchronized (storageLock) {
            File file = new File(getStorageDir(), safe + ".json");
            File bak = new File(getStorageDir(), safe + ".json.bak");
            boolean deleted = (!file.exists() || file.delete());
            if (bak.exists()) {
                //noinspection ResultOfMethodCallIgnored
                bak.delete();
            }
            return deleted ? "{\"ok\":true}" : "{\"ok\":false}";
        }
    }

    @JavascriptInterface
    public String listFiles() {
        synchronized (storageLock) {
            JSONArray arr = new JSONArray();
            File[] files = getStorageDir().listFiles();
            if (files != null) {
                for (File f : files) {
                    String name = f.getName();
                    if (f.isFile() && name.endsWith(".json") && !name.startsWith(".")) {
                        arr.put(name.substring(0, name.length() - 5));
                    }
                }
            }
            return arr.toString();
        }
    }

    @JavascriptInterface
    public String exportJsonShare(String filename, String json) {
        try {
            final String safeName = sanitizeExportFilename(filename);
            final String payload = json == null ? "{}" : json;
            File outFile = new File(getExportsDir(), safeName);
            atomicWriteUtf8(outFile, payload);

            final Uri contentUri = Uri.parse(
                    "content://" + TrpgExportProvider.AUTHORITY + "/" + Uri.encode(safeName)
            );
            activity.runOnUiThread(() -> {
                try {
                    Intent share = new Intent(Intent.ACTION_SEND);
                    share.setType("application/json");
                    share.putExtra(Intent.EXTRA_SUBJECT, safeName);
                    share.putExtra(Intent.EXTRA_STREAM, contentUri);
                    share.setClipData(ClipData.newRawUri(safeName, contentUri));
                    share.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    Intent chooser = Intent.createChooser(share, "分享或备份跑团存档 (" + safeName + ")");
                    activity.startActivity(chooser);
                } catch (Exception fallbackErr) {
                    Intent textShare = new Intent(Intent.ACTION_SEND);
                    textShare.setType("text/plain");
                    textShare.putExtra(Intent.EXTRA_SUBJECT, safeName);
                    textShare.putExtra(Intent.EXTRA_TEXT, payload);
                    activity.startActivity(Intent.createChooser(textShare, "导出跑团存档 JSON"));
                }
            });

            JSONObject res = new JSONObject();
            res.put("ok", true);
            res.put("filename", safeName);
            res.put("bytes", outFile.length());
            return res.toString();
        } catch (Exception e) {
            return "{\"ok\":false,\"error\":\"EXPORT_FAILED\"}";
        }
    }

    @JavascriptInterface
    public String saveJsonDocument(String filename, String json) {
        final String safeName = sanitizeExportFilename(filename);
        final String payload = json == null ? "{}" : json;
        try {
            File outFile = new File(getExportsDir(), safeName);
            atomicWriteUtf8(outFile, payload);
        } catch (Exception ignored) {
        }
        activity.runOnUiThread(() -> activity.requestSaveDocument(safeName, payload));
        return "{\"ok\":true}";
    }

    @JavascriptInterface
    public boolean openExternalUrl(String url) {
        if (url == null) return false;
        final String trimmed = url.trim();
        if (!(trimmed.startsWith("https://") || trimmed.startsWith("http://"))) {
            return false;
        }
        activity.runOnUiThread(() -> {
            try {
                Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(trimmed));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                activity.startActivity(intent);
            } catch (Exception ignored) {
            }
        });
        return true;
    }

    private HttpURLConnection openConfiguredConnection(JSONObject req) throws Exception {
        String urlStr = req.optString("url", "").trim();
        if (!(urlStr.startsWith("https://") || urlStr.startsWith("http://"))) {
            throw new IllegalArgumentException("URL must start with http:// or https://");
        }
        String method = req.optString("method", "GET").trim().toUpperCase();
        int connectTimeout = req.optInt("connectTimeoutMs", DEFAULT_CONNECT_TIMEOUT_MS);
        int readTimeout = req.optInt("timeoutMs", DEFAULT_READ_TIMEOUT_MS);

        HttpURLConnection conn = (HttpURLConnection) new URL(urlStr).openConnection();
        conn.setInstanceFollowRedirects(true);
        conn.setConnectTimeout(Math.max(2000, connectTimeout));
        conn.setReadTimeout(Math.max(3000, readTimeout));
        conn.setRequestMethod(method);
        conn.setUseCaches(false);
        conn.setRequestProperty("Accept", "application/json, text/event-stream, */*");
        conn.setRequestProperty("User-Agent", "TRPGDesk-Standalone-Android/2.1.0");

        JSONObject headers = req.optJSONObject("headers");
        if (headers != null) {
            Iterator<String> keys = headers.keys();
            while (keys.hasNext()) {
                String k = keys.next();
                String v = headers.optString(k, "");
                if (k != null && !k.trim().isEmpty()) {
                    conn.setRequestProperty(k.trim(), v);
                }
            }
        }

        if (req.has("body") && !req.isNull("body") && !"GET".equals(method) && !"HEAD".equals(method)) {
            Object bodyObj = req.get("body");
            String bodyStr = (bodyObj instanceof String) ? (String) bodyObj : bodyObj.toString();
            byte[] bodyBytes = bodyStr.getBytes(StandardCharsets.UTF_8);
            if (headers == null || (!headers.has("Content-Type") && !headers.has("content-type"))) {
                conn.setRequestProperty("Content-Type", "application/json; charset=utf-8");
            }
            conn.setDoOutput(true);
            conn.setFixedLengthStreamingMode(bodyBytes.length);
            try (OutputStream os = conn.getOutputStream()) {
                os.write(bodyBytes);
                os.flush();
            }
        }
        return conn;
    }

    @JavascriptInterface
    public String httpRequest(String reqJson) {
        HttpURLConnection conn = null;
        try {
            JSONObject req = new JSONObject(reqJson == null ? "{}" : reqJson);
            conn = openConfiguredConnection(req);
            int status = conn.getResponseCode();
            String statusText = conn.getResponseMessage();
            InputStream stream = (status >= 200 && status < 400)
                    ? conn.getInputStream()
                    : conn.getErrorStream();
            String responseBody = readStreamUtf8(stream);

            JSONObject respHeaders = new JSONObject();
            Map<String, List<String>> headerFields = conn.getHeaderFields();
            if (headerFields != null) {
                for (Map.Entry<String, List<String>> entry : headerFields.entrySet()) {
                    if (entry.getKey() != null && entry.getValue() != null && !entry.getValue().isEmpty()) {
                        respHeaders.put(entry.getKey().toLowerCase(), entry.getValue().get(0));
                    }
                }
            }

            JSONObject out = new JSONObject();
            out.put("ok", status >= 200 && status < 300);
            out.put("status", status);
            out.put("statusText", statusText == null ? "" : statusText);
            out.put("headers", respHeaders);
            out.put("body", responseBody);
            return out.toString();
        } catch (Exception e) {
            try {
                JSONObject err = new JSONObject();
                err.put("ok", false);
                err.put("status", 0);
                err.put("statusText", "NETWORK_ERROR");
                err.put("body", "");
                err.put("error", e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage());
                return err.toString();
            } catch (Exception ignored) {
                return "{\"ok\":false,\"status\":0,\"error\":\"NETWORK_ERROR\"}";
            }
        } finally {
            if (conn != null) {
                try {
                    conn.disconnect();
                } catch (Exception ignored) {
                }
            }
        }
    }

    @JavascriptInterface
    public void httpRequestAsync(final String reqId, final String reqJson) {
        executor.execute(() -> {
            String res = httpRequest(reqJson);
            evalJs("window.__trpgOnHttpResponse && window.__trpgOnHttpResponse("
                    + jsQuote(reqId) + "," + jsQuote(res) + ");");
        });
    }

    private void emitStreamEvent(String reqId, JSONObject event) {
        evalJs("window.__trpgOnStreamEvent && window.__trpgOnStreamEvent("
                + jsQuote(reqId) + "," + jsQuote(event.toString()) + ");");
    }

    @JavascriptInterface
    public void abortStream(String reqId) {
        if (reqId == null) return;
        HttpURLConnection conn = activeStreams.remove(reqId);
        if (conn != null) {
            executor.execute(() -> {
                try {
                    conn.disconnect();
                } catch (Exception ignored) {
                }
            });
        }
    }

    @JavascriptInterface
    public void streamChatCompletions(final String reqId, final String reqJson) {
        executor.execute(() -> {
            HttpURLConnection conn = null;
            try {
                JSONObject req = new JSONObject(reqJson == null ? "{}" : reqJson);
                conn = openConfiguredConnection(req);
                activeStreams.put(reqId, conn);

                int status = conn.getResponseCode();
                if (status < 200 || status >= 300) {
                    String errBody = readStreamUtf8(conn.getErrorStream());
                    JSONObject errEvt = new JSONObject();
                    errEvt.put("type", "error");
                    errEvt.put("status", status);
                    errEvt.put("error", errBody.isEmpty() ? ("HTTP " + status) : errBody);
                    emitStreamEvent(reqId, errEvt);
                    return;
                }

                JSONObject openEvt = new JSONObject();
                openEvt.put("type", "open");
                openEvt.put("status", status);
                emitStreamEvent(reqId, openEvt);

                try (InputStream in = conn.getInputStream();
                     BufferedReader reader = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8))) {
                    String line;
                    while ((line = reader.readLine()) != null) {
                        if (!activeStreams.containsKey(reqId)) {
                            break;
                        }
                        String trimmed = line.trim();
                        if (trimmed.isEmpty() || trimmed.startsWith(":")) {
                            continue;
                        }
                        JSONObject chunkEvt = new JSONObject();
                        chunkEvt.put("type", "chunk");
                        chunkEvt.put("line", line);
                        emitStreamEvent(reqId, chunkEvt);
                    }
                }

                JSONObject doneEvt = new JSONObject();
                doneEvt.put("type", "done");
                emitStreamEvent(reqId, doneEvt);
            } catch (Exception e) {
                try {
                    boolean aborted = !activeStreams.containsKey(reqId);
                    JSONObject errEvt = new JSONObject();
                    errEvt.put("type", aborted ? "aborted" : "error");
                    errEvt.put("status", 0);
                    errEvt.put("error", e.getMessage() == null ? e.getClass().getSimpleName() : e.getMessage());
                    emitStreamEvent(reqId, errEvt);
                } catch (Exception ignored) {
                }
            } finally {
                activeStreams.remove(reqId);
                if (conn != null) {
                    try {
                        conn.disconnect();
                    } catch (Exception ignored) {
                    }
                }
            }
        });
    }
}
