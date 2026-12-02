package com.conta999.abctodoplanner;

import android.view.View;

import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * 画面の端（ステータスバー・ナビゲーションバー・切り欠き）の高さを、WebView（CSS）の px で返す（v0.9.1〜）。
 * Android 15 の edge-to-edge 強制や、WebView の env(safe-area-inset-*) が 0 になる機種でも、下部のボタンが
 * ナビゲーションバーと重ならないようにするための値。キーボード表示中は下を 0 にする（キーボードが上に来るため）。
 */
@CapacitorPlugin(name = "SystemInsets")
public class SystemInsetsPlugin extends Plugin {

    /** {top,bottom,left,right}（CSS px）。取得できなければ null */
    static JSObject compute(View view) {
        if (view == null) return null;
        WindowInsetsCompat root = ViewCompat.getRootWindowInsets(view);
        if (root == null) return null;
        Insets bars = root.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
        boolean imeVisible = root.isVisible(WindowInsetsCompat.Type.ime());
        float d = view.getResources().getDisplayMetrics().density;
        if (d <= 0) d = 1f;
        JSObject o = new JSObject();
        o.put("top", Math.round(bars.top / d));
        o.put("bottom", imeVisible ? 0 : Math.round(bars.bottom / d));
        o.put("left", Math.round(bars.left / d));
        o.put("right", Math.round(bars.right / d));
        return o;
    }

    @PluginMethod
    public void get(PluginCall call) {
        JSObject o = compute(getBridge().getWebView());
        if (o == null) {
            o = new JSObject();
            o.put("top", 0);
            o.put("bottom", 0);
            o.put("left", 0);
            o.put("right", 0);
        }
        call.resolve(o);
    }
}
