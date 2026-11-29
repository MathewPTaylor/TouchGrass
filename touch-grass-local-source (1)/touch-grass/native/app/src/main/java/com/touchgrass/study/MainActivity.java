package com.touchgrass.study;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.MediaStore;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.JsResult;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Collections;

public final class MainActivity extends Activity {
    private static final String ASSET_HOST = "touchgrass.local";
    private static final String HOME = "https://" + ASSET_HOST + "/index.html";
    private static final int PHOTO_PICKER = 23;
    private static final int NOTIFICATIONS = 42;

    private static String mimeType(String filename) {
        switch (filename.substring(filename.lastIndexOf('.') + 1)) {
            case "html": return "text/html";
            case "js":
            case "mjs": return "text/javascript";
            case "css": return "text/css";
            case "json": return "application/json";
            case "png": return "image/png";
            case "webp": return "image/webp";
            case "woff": return "font/woff";
            case "woff2": return "font/woff2";
            case "wasm": return "application/wasm";
            case "txt": return "text/plain";
            default: return "application/octet-stream";
        }
    }

    private static boolean visible;
    private WebView web;
    private ValueCallback<Uri[]> photoResult;
    private Uri capture;
    private boolean shouldOpenBreak;

    static boolean isVisible() { return visible; }

    @Override protected void onCreate(Bundle bundle) {
        super.onCreate(bundle);
        shouldOpenBreak = BreakReminder.OPEN_BREAK.equals(getIntent().getAction());
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.rgb(248, 247, 240));
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((view, insets) -> {
                Insets parts = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                int keyboard = insets.getInsets(WindowInsets.Type.ime()).bottom;
                view.setPadding(parts.left, parts.top, parts.right, Math.max(parts.bottom, keyboard));
                return WindowInsets.CONSUMED;
            });
        }
        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(248, 247, 240));
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(true);
        web.getSettings().setSupportMultipleWindows(false);
        web.addJavascriptInterface(new DeviceBridge(), "touchGrassAndroid");
        web.setWebViewClient(new LocalClient());
        web.setWebChromeClient(new ChromeClient());
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        setContentView(root);
        if (bundle == null || web.restoreState(bundle) == null) web.loadUrl(HOME);
    }

    @Override protected void onSaveInstanceState(Bundle state) {
        web.saveState(state);
        super.onSaveInstanceState(state);
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        if (BreakReminder.OPEN_BREAK.equals(intent.getAction())) openBreak();
    }

    private void openBreak() {
        shouldOpenBreak = false;
        web.evaluateJavascript("location.hash='study'; window.dispatchEvent(new Event('touch-grass-open-break'));", null);
    }

    @Override protected void onResume() {
        super.onResume();
        visible = true;
        if (web != null) web.onResume();
    }

    @Override protected void onPause() {
        visible = false;
        web.onPause();
        super.onPause();
    }

    @Override protected void onDestroy() {
        web.removeJavascriptInterface("touchGrassAndroid");
        web.destroy();
        super.onDestroy();
    }

    @Override public void onBackPressed() {
        web.evaluateJavascript("(() => {const d = document.querySelector('dialog[open]');"
                + "if (!d) return false; d.close(); return true;})()", result -> {
            if ("true".equals(result)) return;
            if (web.canGoBack()) web.goBack();
            else super.onBackPressed();
        });
    }

    private final class DeviceBridge {
        @JavascriptInterface public void scheduleReminder(String id, double milliseconds) {
            long deadline = (long) milliseconds;
            long wait = deadline - System.currentTimeMillis();
            if (id == null || !id.matches("[a-f0-9-]{36}") || wait <= 0 || wait > 300L * 60 * 1000) return;
            runOnUiThread(() -> {
                BreakReminder.schedule(MainActivity.this, id, deadline);
                if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
                        && !BreakReminder.settings(MainActivity.this).getBoolean("permissionAsked", false)) {
                    BreakReminder.settings(MainActivity.this).edit().putBoolean("permissionAsked", true).apply();
                    requestPermissions(new String[] { Manifest.permission.POST_NOTIFICATIONS }, NOTIFICATIONS);
                }
            });
        }

        @JavascriptInterface public void cancelReminder(String id) {
            if (id != null) runOnUiThread(() -> BreakReminder.cancel(MainActivity.this, id));
        }
    }

    private static boolean isLocal(Uri uri) {
        return "https".equals(uri.getScheme()) && ASSET_HOST.equals(uri.getHost()) && uri.getPort() == -1;
    }

    private final class LocalClient extends WebViewClient {
        @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            Uri url = request.getUrl();
            String asset = url.getPath();
            if (!isLocal(url) || !"GET".equals(request.getMethod()) || asset == null
                    || asset.contains("..") || asset.contains("\\") || asset.length() < 2) return missing();
            String name = asset.substring(1);
            String mime = mimeType(name);
            try {
                String encoding = mime.startsWith("text/") || mime.equals("application/json") ? "UTF-8" : null;
                return new WebResourceResponse(mime, encoding, getAssets().open(name));
            } catch (IOException error) {
                return missing();
            }
        }

        private WebResourceResponse missing() {
            return new WebResourceResponse("text/plain", "UTF-8", 404, "Not found", Collections.emptyMap(),
                    new ByteArrayInputStream(new byte[0]));
        }

        @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            Uri uri = request.getUrl();
            if (isLocal(uri)) return false;
            if (request.isForMainFrame() && request.hasGesture() && "https".equals(uri.getScheme())) {
                try { startActivity(new Intent(Intent.ACTION_VIEW, uri)); }
                catch (ActivityNotFoundException ignored) {}
            }
            return true;
        }

        @Override public void onPageFinished(WebView view, String url) {
            if (shouldOpenBreak) openBreak();
        }
    }

    private final class ChromeClient extends WebChromeClient {
        @Override public boolean onJsConfirm(WebView view, String url, String message, JsResult result) {
            if (!isLocal(Uri.parse(url))) {
                result.cancel();
                return true;
            }
            new android.app.AlertDialog.Builder(MainActivity.this)
                    .setMessage(message)
                    .setPositiveButton("End session", (dialog, which) -> result.confirm())
                    .setNegativeButton("Keep studying", (dialog, which) -> result.cancel())
                    .setOnCancelListener(dialog -> result.cancel())
                    .show();
            return true;
        }

        @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
            if (photoResult != null) photoResult.onReceiveValue(null);
            photoResult = callback;
            capture = null;
            if (params.isCaptureEnabled()) {
                Uri candidate = CaptureProvider.newCapture(MainActivity.this);
                if (candidate != null) {
                    Intent camera = new Intent(MediaStore.ACTION_IMAGE_CAPTURE)
                            .putExtra(MediaStore.EXTRA_OUTPUT, candidate)
                            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
                    camera.setClipData(ClipData.newRawUri("Touch Grass photo", candidate));
                    try {
                        startActivityForResult(camera, PHOTO_PICKER);
                        capture = candidate;
                        return true;
                    } catch (ActivityNotFoundException ignored) {}
                }
            }
            Intent picker = new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("image/*").addCategory(Intent.CATEGORY_OPENABLE);
            try { startActivityForResult(picker, PHOTO_PICKER); }
            catch (ActivityNotFoundException error) {
                photoResult.onReceiveValue(null);
                photoResult = null;
            }
            return true;
        }
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request != PHOTO_PICKER || photoResult == null) return;
        Uri uri = result == RESULT_OK ? capture != null ? capture : data == null ? null : data.getData() : null;
        photoResult.onReceiveValue(uri == null ? null : new Uri[] { uri });
        if (capture != null && result != RESULT_OK) getContentResolver().delete(capture, null, null);
        photoResult = null;
        capture = null;
    }
}
