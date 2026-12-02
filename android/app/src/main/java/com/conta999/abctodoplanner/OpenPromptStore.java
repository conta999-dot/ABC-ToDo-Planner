package com.conta999.abctodoplanner;

import android.content.Context;
import android.content.SharedPreferences;

/** 「アプリを開く通知」の設定の保存場所（端末内の SharedPreferences だけ） */
final class OpenPromptStore {
    private static final String PREFS = "abc_open_prompt";
    private final SharedPreferences sp;

    OpenPromptStore(Context c) {
        sp = c.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    boolean enabled() { return sp.getBoolean("enabled", false); }
    int startMin() { return sp.getInt("start", 8 * 60); }
    int endMin() { return sp.getInt("end", 21 * 60); }
    int intervalMin() { return sp.getInt("interval", 60); }
    String lastKey() { return sp.getString("last", ""); }

    void save(boolean enabled, int startMin, int endMin, int intervalMin) {
        sp.edit().putBoolean("enabled", enabled).putInt("start", startMin).putInt("end", endMin)
                .putInt("interval", Math.max(OpenPromptLogic.MIN_INTERVAL, intervalMin)).commit();
    }

    void setLastKey(String k) { sp.edit().putString("last", k == null ? "" : k).commit(); }
}
