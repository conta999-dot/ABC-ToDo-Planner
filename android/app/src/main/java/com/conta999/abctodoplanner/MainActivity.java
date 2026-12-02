package com.conta999.abctodoplanner;

import android.content.Intent;
import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(NativeGoogleAuthPlugin.class);
        registerPlugin(DeviceCalendarPlugin.class);
        registerPlugin(VoiceInputPlugin.class);
        registerPlugin(WidgetBridgePlugin.class);
        registerPlugin(SystemInsetsPlugin.class);
        registerPlugin(OpenPromptPlugin.class);
        super.onCreate(savedInstanceState);
        rememberWidgetTask(getIntent());
        watchInsets();
    }

    private String lastInsets = "";

    /** ナビゲーションバー等の高さが変わったら（向きの変更・キーボードなど）、WebView に CSS 変数用の値を送る */
    private void watchInsets() {
        final android.webkit.WebView web = getBridge().getWebView();
        web.getViewTreeObserver().addOnGlobalLayoutListener(new android.view.ViewTreeObserver.OnGlobalLayoutListener() {
            @Override
            public void onGlobalLayout() {
                com.getcapacitor.JSObject o = SystemInsetsPlugin.compute(web);
                if (o == null) return;
                String json = o.toString();
                if (json.equals(lastInsets)) return;
                lastInsets = json;
                web.evaluateJavascript("window.__abcSetInsets&&window.__abcSetInsets(" + json + ")", null);
            }
        });
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        rememberWidgetTask(intent);
    }

    /** ウィジェットの題名をタップして開いたとき、開くタスクの ID を覚える（アプリ側が起動後・再開後に受け取る） */
    private void rememberWidgetTask(Intent intent) {
        if (intent == null) return;
        String id = intent.getStringExtra("openTaskId");
        if (id != null && !id.isEmpty()) {
            new WidgetStore(this).setLaunchTask(id);
            intent.removeExtra("openTaskId");
        }
        // 「アプリを開く通知」を押して開いたとき: デイリーを表示する
        String view = intent.getStringExtra("openView");
        if (view != null && !view.isEmpty()) {
            new WidgetStore(this).setLaunchView(view);
            intent.removeExtra("openView");
        }
    }
}
