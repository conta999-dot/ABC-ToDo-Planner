package com.conta999.abctodoplanner;

import android.content.Context;
import android.content.SharedPreferences;

import java.util.ArrayList;
import java.util.List;

/**
 * ウィジェット用の保存場所（端末内の SharedPreferences だけ。サーバー・API は使わない）。
 * - snapshot: アプリが書き出したタスク一覧（変更のたびに更新）
 * - edits: ウィジェットで行った変更（アプリを開いたときに本体へ反映して消す）
 * - 見た目の設定はウィジェットごと（背景色・透過度・文字色・完了タスクの表示）
 */
final class WidgetStore {
    private static final String PREFS = "abc_widget_store";
    private static final String K_SNAPSHOT = "snapshot";
    private static final String K_EDITS = "edits";
    private static final String K_LAUNCH = "launch_task";
    private static final String K_LAUNCH_VIEW = "launch_view";

    static final int DEFAULT_BG = 0xFFFFFF;
    static final int DEFAULT_ALPHA = 92; // 不透明度 %

    private final SharedPreferences sp;

    WidgetStore(Context c) {
        sp = c.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /* ---------- タスク ---------- */

    void saveSnapshot(String json) {
        sp.edit().putString(K_SNAPSHOT, json == null ? "" : json).apply();
    }

    List<WidgetLogic.WTask> loadTasks(boolean withEdits) {
        List<WidgetLogic.WTask> tasks = WidgetLogic.parseTasks(sp.getString(K_SNAPSHOT, ""));
        return withEdits ? WidgetLogic.applyEdits(tasks, loadEdits()) : tasks;
    }

    boolean hasSnapshot() {
        return !sp.getString(K_SNAPSHOT, "").isEmpty();
    }

    /* ---------- ウィジェットでの変更 ---------- */

    List<WidgetLogic.Edit> loadEdits() {
        return WidgetLogic.parseEdits(sp.getString(K_EDITS, ""));
    }

    synchronized void addEdit(WidgetLogic.Edit e) {
        e.at = System.currentTimeMillis();
        List<WidgetLogic.Edit> merged = WidgetLogic.mergeEdit(loadEdits(), e);
        sp.edit().putString(K_EDITS, WidgetLogic.editsToJson(merged)).commit();
    }

    synchronized void ackEdits(long upTo) {
        List<WidgetLogic.Edit> rest = WidgetLogic.dropEditsUpTo(loadEdits(), upTo);
        sp.edit().putString(K_EDITS, WidgetLogic.editsToJson(rest)).commit();
    }

    /* ---------- アプリでタスクを開く ---------- */

    void setLaunchTask(String id) {
        sp.edit().putString(K_LAUNCH, id == null ? "" : id).commit();
    }

    void setLaunchView(String v) {
        sp.edit().putString(K_LAUNCH_VIEW, v == null ? "" : v).commit();
    }

    String consumeLaunchView() {
        String v = sp.getString(K_LAUNCH_VIEW, "");
        if (!v.isEmpty()) sp.edit().remove(K_LAUNCH_VIEW).commit();
        return v;
    }

    String consumeLaunchTask() {
        String id = sp.getString(K_LAUNCH, "");
        if (!id.isEmpty()) sp.edit().remove(K_LAUNCH).commit();
        return id;
    }

    /* ---------- ウィジェットごとの設定 ---------- */

    int bgColor(int id) { return sp.getInt("bg_" + id, DEFAULT_BG); }
    int alphaPercent(int id) { return sp.getInt("alpha_" + id, DEFAULT_ALPHA); }
    /** 0 = 自動（背景の明るさ）、1 = 白、2 = 黒 */
    int textMode(int id) { return sp.getInt("txt_" + id, 0); }
    /** -1 = 既定（デイリーは表示、ほかは非表示）、0 = 非表示、1 = 表示 */
    int showDone(int id) { return sp.getInt("done_" + id, -1); }

    void saveStyle(int id, int bg, int alphaPercent, int textMode, int showDone) {
        sp.edit().putInt("bg_" + id, bg & 0xFFFFFF).putInt("alpha_" + id, Math.max(0, Math.min(100, alphaPercent)))
                .putInt("txt_" + id, textMode).putInt("done_" + id, showDone).apply();
    }

    boolean showCompleted(int id, String kind) {
        int v = showDone(id);
        if (v >= 0) return v == 1;
        return "daily".equals(kind);
    }

    /** デイリーで見ている日（今日からのずれ）。日付が変わったら今日に戻す */
    String selectedDate(int id) {
        String today = WidgetLogic.today();
        String setOn = sp.getString("offday_" + id, "");
        if (!today.equals(setOn)) return today;
        return WidgetLogic.addDays(today, sp.getInt("off_" + id, 0));
    }

    void shiftDate(int id, int delta) {
        String today = WidgetLogic.today();
        String setOn = sp.getString("offday_" + id, "");
        int off = today.equals(setOn) ? sp.getInt("off_" + id, 0) : 0;
        sp.edit().putString("offday_" + id, today).putInt("off_" + id, delta == 0 ? 0 : off + delta).apply();
    }

    /** 幅（dp）。小さいときは簡易表示にする */
    int widthDp(int id) { return sp.getInt("w_" + id, 250); }
    int heightDp(int id) { return sp.getInt("h_" + id, 180); }
    void saveSize(int id, int w, int h) { sp.edit().putInt("w_" + id, w).putInt("h_" + id, h).apply(); }

    void clearWidget(int id) {
        sp.edit().remove("bg_" + id).remove("alpha_" + id).remove("txt_" + id).remove("done_" + id)
                .remove("offday_" + id).remove("off_" + id).remove("w_" + id).remove("h_" + id).apply();
    }

    static List<Integer> toList(int[] ids) {
        List<Integer> l = new ArrayList<>();
        for (int i : ids) l.add(i);
        return l;
    }
}
