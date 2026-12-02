package com.conta999.abctodoplanner;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * 「アプリを開く通知」の設定（v0.9.1〜）。端末内の WorkManager だけで動く（追加の権限・サーバー・API なし）。
 *  configure: 有効/無効・開始時刻・終了時刻・間隔（分）を保存して、定期実行を入れる／止める
 *  get: 保存してある設定
 *  notifyNow: テスト通知（いますぐ 1 回出す）
 */
@CapacitorPlugin(name = "OpenPrompt")
public class OpenPromptPlugin extends Plugin {

    @PluginMethod
    public void configure(PluginCall call) {
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        int start = OpenPromptLogic.parseMinutes(call.getString("start", "08:00"), 8 * 60);
        int end = OpenPromptLogic.parseMinutes(call.getString("end", "21:00"), 21 * 60);
        Integer interval = call.getInt("interval", 60);
        OpenPromptStore s = new OpenPromptStore(getContext());
        boolean wasEnabled = s.enabled();
        s.save(enabled, start, end, interval == null ? 60 : interval);
        if (!enabled || !wasEnabled) s.setLastKey("");
        OpenPromptScheduler.apply(getContext());
        call.resolve();
    }

    @PluginMethod
    public void get(PluginCall call) {
        OpenPromptStore s = new OpenPromptStore(getContext());
        JSObject o = new JSObject();
        o.put("enabled", s.enabled());
        o.put("start", String.format("%02d:%02d", s.startMin() / 60, s.startMin() % 60));
        o.put("end", String.format("%02d:%02d", s.endMin() / 60, s.endMin() % 60));
        o.put("interval", s.intervalMin());
        call.resolve(o);
    }

    @PluginMethod
    public void notifyNow(PluginCall call) {
        boolean ok = OpenPromptNotifier.post(getContext(), true);
        JSObject o = new JSObject();
        o.put("posted", ok);
        call.resolve(o);
    }
}
