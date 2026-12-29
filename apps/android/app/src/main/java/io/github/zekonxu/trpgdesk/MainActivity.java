package io.github.zekonxu.trpgdesk;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.OpenableColumns;
import android.util.Log;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsetsController;
import android.webkit.ConsoleMessage;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.PrintWriter;
import java.io.StringWriter;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/**
 * Standalone Android App Host for TRPG Desk v2.0.0.
 *
 * Serves bundled Mega-Engine & Autonomous AI GM Web App from APK assets over
 * virtual secure origin https://trpgdesk.local/ with zero external server dependency
 * and strict WebView file-access sandboxing (allowFileAccess = false).
 */
public final class MainActivity extends Activity {

    private static final String LOG_TAG = "TrpgDeskApp";
    private static final String APP_ORIGIN_HOST = "trpgdesk.local";
    private static final String ENTRY_URL = "https://trpgdesk.local/index.html";
    private static final int BG_COLOR = Color.parseColor("#050B16");

    private static final int REQ_FILE_CHOOSER = 1001;
    private static final int REQ_SAVE_DOCUMENT = 1002;
    private static final int REQ_PICK_CONFIG_FILE = 1003;

    private WebView webView;
    private TrpgNativeBridge nativeBridge;
    private ValueCallback<Uri[]> pendingFileChooser;
    private String pendingSavePayload = null;
    private long lastBackPressMs = 0L;

    @Override
    @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        try {
            FrameLayout root = new FrameLayout(this);
            root.setBackgroundColor(BG_COLOR);
            root.setFitsSystemWindows(true);

            webView = new WebView(this);
            webView.setBackgroundColor(BG_COLOR);
            webView.setOverScrollMode(View.OVER_SCROLL_NEVER);

            WebSettings settings = webView.getSettings();
            settings.setJavaScriptEnabled(true);
            settings.setDomStorageEnabled(true);
            settings.setDatabaseEnabled(true);
            settings.setAllowFileAccess(false);
            settings.setAllowContentAccess(false);
            settings.setAllowFileAccessFromFileURLs(false);
            settings.setAllowUniversalAccessFromFileURLs(false);
            settings.setMediaPlaybackRequiresUserGesture(false);
            settings.setTextZoom(100);
            settings.setCacheMode(WebSettings.LOAD_DEFAULT);
            settings.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);

            nativeBridge = new TrpgNativeBridge(this, webView);
            webView.addJavascriptInterface(nativeBridge, "TrpgAndroidBridge");
            webView.addJavascriptInterface(nativeBridge, "AndroidBridge");

            webView.setWebViewClient(new WebViewClient() {
                @Override
                public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                    Uri uri = request != null ? request.getUrl() : null;
                    if (uri == null) return null;
                    String host = uri.getHost();
                    if (host == null || !APP_ORIGIN_HOST.equalsIgnoreCase(host)) {
                        return null;
                    }
                    return serveBundledAsset(uri.getPath());
                }

                @Override
                public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                    Uri uri = request != null ? request.getUrl() : null;
                    if (uri == null) return false;
                    String host = uri.getHost();
                    if (host != null && APP_ORIGIN_HOST.equalsIgnoreCase(host)) {
                        return false;
                    }
                    String scheme = uri.getScheme();
                    if ("https".equalsIgnoreCase(scheme) || "http".equalsIgnoreCase(scheme)) {
                        try {
                            Intent intent = new Intent(Intent.ACTION_VIEW, uri);
                            startActivity(intent);
                        } catch (Exception ignored) {
                        }
                        return true;
                    }
                    return true;
                }
            });

            webView.setWebChromeClient(new WebChromeClient() {
                @Override
                public boolean onConsoleMessage(ConsoleMessage consoleMessage) {
                    if (consoleMessage != null) {
                        String msg = consoleMessage.message()
                                + " (" + consoleMessage.sourceId() + ":" + consoleMessage.lineNumber() + ")";
                        if (consoleMessage.messageLevel() == ConsoleMessage.MessageLevel.ERROR) {
                            Log.e("TrpgDeskWeb", msg);
                        } else if (consoleMessage.messageLevel() == ConsoleMessage.MessageLevel.WARNING) {
                            Log.w("TrpgDeskWeb", msg);
                        } else {
                            Log.i("TrpgDeskWeb", msg);
                        }
                    }
                    return true;
                }

                @Override
                public boolean onShowFileChooser(
                        WebView view,
                        ValueCallback<Uri[]> filePathCallback,
                        FileChooserParams fileChooserParams
                ) {
                    if (pendingFileChooser != null) {
                        pendingFileChooser.onReceiveValue(null);
                    }
                    pendingFileChooser = filePathCallback;
                    try {
                        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                        intent.addCategory(Intent.CATEGORY_OPENABLE);
                        intent.setType("*/*");
                        String[] mimeTypes = new String[]{"application/json", "text/plain", "application/x-yaml", "text/yaml", "*/*"};
                        intent.putExtra(Intent.EXTRA_MIME_TYPES, mimeTypes);
                        startActivityForResult(intent, REQ_FILE_CHOOSER);
                        return true;
                    } catch (Exception e) {
                        try {
                            Intent fallback = new Intent(Intent.ACTION_GET_CONTENT);
                            fallback.addCategory(Intent.CATEGORY_OPENABLE);
                            fallback.setType("*/*");
                            startActivityForResult(Intent.createChooser(fallback, "选择文件"), REQ_FILE_CHOOSER);
                            return true;
                        } catch (Exception ignored) {
                            if (pendingFileChooser != null) {
                                pendingFileChooser.onReceiveValue(null);
                                pendingFileChooser = null;
                            }
                            return false;
                        }
                    }
                }
            });

            root.addView(webView, new FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.MATCH_PARENT
            ));
            setContentView(root);

            // Configure dark system bars strictly AFTER setContentView() so DecorView is initialized
            configureDarkSystemBars();

            webView.loadUrl(ENTRY_URL);
        } catch (Throwable err) {
            Log.e(LOG_TAG, "Startup failed", err);
            showStartupErrorFallback(err);
        }
    }

    private void showStartupErrorFallback(Throwable err) {
        try {
            StringWriter sw = new StringWriter();
            err.printStackTrace(new PrintWriter(sw));
            final String traceText = sw.toString();

            LinearLayout box = new LinearLayout(this);
            box.setOrientation(LinearLayout.VERTICAL);
            box.setBackgroundColor(BG_COLOR);
            box.setFitsSystemWindows(true);
            int pad = (int) (18 * getResources().getDisplayMetrics().density);
            box.setPadding(pad, pad, pad, pad);

            TextView title = new TextView(this);
            title.setText("TRPG Desk 启动遇到环境异常");
            title.setTextColor(Color.parseColor("#38BDF8"));
            title.setTextSize(18f);
            box.addView(title);

            TextView hint = new TextView(this);
            hint.setText("请确认系统已启用 Android System WebView，并可将下方诊断信息复制反馈：");
            hint.setTextColor(Color.parseColor("#CBD5E1"));
            hint.setTextSize(13f);
            hint.setPadding(0, pad / 2, 0, pad / 2);
            box.addView(hint);

            Button copyBtn = new Button(this);
            copyBtn.setText("复制报错信息");
            copyBtn.setOnClickListener(v -> {
                try {
                    ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                    if (cm != null) {
                        cm.setPrimaryClip(ClipData.newPlainText("trpgdesk-error", traceText));
                        Toast.makeText(MainActivity.this, "已复制诊断报错到剪贴板", Toast.LENGTH_SHORT).show();
                    }
                } catch (Throwable ignored) {
                }
            });
            box.addView(copyBtn);

            ScrollView scroller = new ScrollView(this);
            TextView traceView = new TextView(this);
            traceView.setText(traceText);
            traceView.setTextColor(Color.parseColor("#FDA4AF"));
            traceView.setTextSize(11f);
            traceView.setTextIsSelectable(true);
            scroller.addView(traceView);
            box.addView(scroller, new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    0,
                    1f
            ));

            setContentView(box);
            configureDarkSystemBars();
        } catch (Throwable ignored) {
        }
    }

    private void configureDarkSystemBars() {
        try {
            Window window = getWindow();
            if (window == null) return;
            View decor = window.getDecorView();
            if (decor == null) return;
            window.setStatusBarColor(BG_COLOR);
            window.setNavigationBarColor(BG_COLOR);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                WindowInsetsController controller = decor.getWindowInsetsController();
                if (controller == null) {
                    controller = window.getInsetsController();
                }
                if (controller != null) {
                    controller.setSystemBarsAppearance(
                            0,
                            WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                                    | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
                    );
                }
            } else {
                int flags = decor.getSystemUiVisibility();
                flags &= ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    flags &= ~View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
                }
                decor.setSystemUiVisibility(flags);
            }
        } catch (Throwable ignored) {
            // Never crash startup on OEM-customized WindowInsetsController implementations
        }
    }

    private WebResourceResponse serveBundledAsset(String rawPath) {
        Map<String, String> headers = new HashMap<>();
        headers.put("Access-Control-Allow-Origin", "https://" + APP_ORIGIN_HOST);
        headers.put("Cache-Control", "no-store");

        String relPath = (rawPath == null || rawPath.isEmpty() || "/".equals(rawPath))
                ? "index.html"
                : rawPath.replaceFirst("^/+", "");

        if (relPath.contains("..")) {
            return new WebResourceResponse(
                    "text/plain",
                    "UTF-8",
                    403,
                    "Forbidden",
                    headers,
                    new ByteArrayInputStream("Forbidden".getBytes(StandardCharsets.UTF_8))
            );
        }

        try {
            InputStream assetStream = getAssets().open(relPath);
            String mime = guessMimeType(relPath);
            String encoding = isTextMime(mime) ? "UTF-8" : null;
            return new WebResourceResponse(mime, encoding, 200, "OK", headers, assetStream);
        } catch (Exception e) {
            return new WebResourceResponse(
                    "text/plain",
                    "UTF-8",
                    404,
                    "Not Found",
                    headers,
                    new ByteArrayInputStream(new byte[0])
            );
        }
    }

    private static String guessMimeType(String path) {
        String lower = path.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".html") || lower.endsWith(".htm")) return "text/html";
        if (lower.endsWith(".js") || lower.endsWith(".mjs")) return "application/javascript";
        if (lower.endsWith(".css")) return "text/css";
        if (lower.endsWith(".json")) return "application/json";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".webp")) return "image/webp";
        if (lower.endsWith(".woff2")) return "font/woff2";
        if (lower.endsWith(".ttf")) return "font/ttf";
        return "application/octet-stream";
    }

    private static boolean isTextMime(String mime) {
        return mime.startsWith("text/")
                || "application/javascript".equals(mime)
                || "application/json".equals(mime)
                || "image/svg+xml".equals(mime);
    }

    public void requestSaveDocument(String filename, String jsonPayload) {
        this.pendingSavePayload = jsonPayload;
        try {
            Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType("application/json");
            intent.putExtra(Intent.EXTRA_TITLE, filename);
            startActivityForResult(intent, REQ_SAVE_DOCUMENT);
        } catch (Exception e) {
            Toast.makeText(this, "当前系统不支持文件另存为，请使用分享功能导出", Toast.LENGTH_SHORT).show();
        }
    }

    public void requestPickConfigFile() {
        try {
            Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
            intent.addCategory(Intent.CATEGORY_OPENABLE);
            intent.setType("*/*");
            String[] mimeTypes = new String[]{"application/json", "text/plain", "application/x-yaml", "text/yaml", "*/*"};
            intent.putExtra(Intent.EXTRA_MIME_TYPES, mimeTypes);
            startActivityForResult(intent, REQ_PICK_CONFIG_FILE);
        } catch (Exception e) {
            try {
                Intent fallback = new Intent(Intent.ACTION_GET_CONTENT);
                fallback.addCategory(Intent.CATEGORY_OPENABLE);
                fallback.setType("*/*");
                startActivityForResult(Intent.createChooser(fallback, "选择配置文件 (.json / .yml)"), REQ_PICK_CONFIG_FILE);
            } catch (Exception err) {
                Toast.makeText(this, "无法打开文件选择器，请使用粘贴导入", Toast.LENGTH_SHORT).show();
            }
        }
    }

    private String queryDisplayName(Uri uri) {
        if (uri == null) return "config.json";
        try (Cursor cursor = getContentResolver().query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (idx >= 0) {
                    String name = cursor.getString(idx);
                    if (name != null && !name.trim().isEmpty()) return name.trim();
                }
            }
        } catch (Exception ignored) {
        }
        String seg = uri.getLastPathSegment();
        return seg == null || seg.trim().isEmpty() ? "config.json" : seg;
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_FILE_CHOOSER) {
            if (pendingFileChooser != null) {
                Uri[] results = null;
                if (resultCode == Activity.RESULT_OK && data != null && data.getData() != null) {
                    results = new Uri[]{data.getData()};
                }
                pendingFileChooser.onReceiveValue(results);
                pendingFileChooser = null;
            }
        } else if (requestCode == REQ_PICK_CONFIG_FILE) {
            if (resultCode == Activity.RESULT_OK && data != null && data.getData() != null && webView != null) {
                Uri uri = data.getData();
                String filename = queryDisplayName(uri);
                try (InputStream in = getContentResolver().openInputStream(uri);
                     ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                    if (in != null) {
                        byte[] buf = new byte[8192];
                        int n;
                        while ((n = in.read(buf)) != -1) {
                            out.write(buf, 0, n);
                        }
                        String content = out.toString(StandardCharsets.UTF_8.name());
                        String qText = JSONObject.quote(content).replace("\u2028", "\\u2028").replace("\u2029", "\\u2029");
                        String qName = JSONObject.quote(filename).replace("\u2028", "\\u2028").replace("\u2029", "\\u2029");
                        webView.post(() -> webView.evaluateJavascript(
                                "window.__onNativeConfigImported && window.__onNativeConfigImported(" + qText + "," + qName + ");",
                                null
                        ));
                    }
                } catch (Exception e) {
                    Toast.makeText(this, "读取配置文件失败：" + e.getMessage(), Toast.LENGTH_SHORT).show();
                }
            }
        } else if (requestCode == REQ_SAVE_DOCUMENT) {
            String payload = pendingSavePayload;
            pendingSavePayload = null;
            if (resultCode == Activity.RESULT_OK && data != null && data.getData() != null && payload != null) {
                try (OutputStream os = getContentResolver().openOutputStream(data.getData())) {
                    if (os != null) {
                        os.write(payload.getBytes(StandardCharsets.UTF_8));
                        os.flush();
                        Toast.makeText(this, "跑团存档已保存到设备文件", Toast.LENGTH_SHORT).show();
                    }
                } catch (Exception e) {
                    Toast.makeText(this, "保存失败：" + e.getMessage(), Toast.LENGTH_SHORT).show();
                }
            }
        }
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (webView == null) {
            super.onBackPressed();
            return;
        }
        webView.evaluateJavascript(
                "(function(){try{return window.__trpgHandleBack?String(window.__trpgHandleBack()):'unhandled';}catch(e){return 'unhandled';}})()",
                result -> {
                    if (result != null && result.contains("handled") && !result.contains("unhandled")) {
                        return;
                    }
                    if (webView.canGoBack()) {
                        webView.goBack();
                        return;
                    }
                    long now = System.currentTimeMillis();
                    if (now - lastBackPressMs < 2000L) {
                        MainActivity.super.onBackPressed();
                    } else {
                        lastBackPressMs = now;
                        Toast.makeText(MainActivity.this, "再按一次返回键退出跑团台", Toast.LENGTH_SHORT).show();
                    }
                }
        );
    }

    @Override
    protected void onDestroy() {
        if (nativeBridge != null) {
            nativeBridge.shutdown();
        }
        if (webView != null) {
            webView.removeJavascriptInterface("TrpgAndroidBridge");
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }
}
