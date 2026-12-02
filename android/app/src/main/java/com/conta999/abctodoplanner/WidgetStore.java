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

    private static final String K_GOOD = "snapshot_good";
    private static final String K_SNAP_AT = "snapshot_at";
    private static final String K_SNAP_VER = "snapshot_ver";

    // 7 種類・何個のウィジェットでも同じ 1 つの一覧を読む（4 つの領域は 4 つのリストが同時に読むので、毎回 JSON を読み直さない）
    private static String cachedRaw = null;
    private static List<WidgetLogic.WTask> cachedTasks = new ArrayList<>();

    private synchronized List<WidgetLogic.WTask> snapshotTasks() {
        String raw = sp.getString(K_SNAPSHOT, "");
        if (cachedRaw == null || !cachedRaw.equals(raw)) {
            cachedTasks = WidgetLogic.parseTasks(raw);
            cachedRaw = raw;
        }
        return cachedTasks;
    }

    /**
     * アプリが書き出した一覧を保存する。保存したら true。
     * タスク 0 件の一覧は、アプリが「本当に 0 件」と確かめた（definitive）ときだけ受け入れ、それ以外は最後の正常な一覧を残す。
     * 壊れた JSON も受け入れない。
     */
    synchronized boolean saveSnapshot(String json, boolean definitive) {
        if (!WidgetLogic.isValidSnapshot(json)) return false;
        List<WidgetLogic.WTask> incoming = WidgetLogic.parseTasks(json);
        int oldCount = snapshotTasks().size();
        if (!WidgetLogic.shouldAcceptSnapshot(oldCount, incoming.size(), definitive)) return false;
        String old = sp.getString(K_SNAPSHOT, "");
        SharedPreferences.Editor ed = sp.edit().putString(K_SNAPSHOT, json).putLong(K_SNAP_AT, System.currentTimeMillis());
        if (!incoming.isEmpty()) ed.putString(K_GOOD, json);
        if (!json.equals(old)) ed.putLong(K_SNAP_VER, sp.getLong(K_SNAP_VER, 0) + 1);
        // アプリ側で更新済みのタスクへの古いウィジェットでの変更は捨てる（アプリ側を優先）
        List<WidgetLogic.Edit> edits = WidgetLogic.parseEdits(sp.getString(K_EDITS, ""));
        List<WidgetLogic.Edit> kept = WidgetLogic.pruneEdits(edits, incoming, System.currentTimeMillis());
        if (kept.size() != edits.size()) ed.putString(K_EDITS, WidgetLogic.editsToJson(kept));
        ed.commit();
        return true;
    }

    /** 一覧が変わるたびに増える番号（ウィジェットのリストを作り直させるため） */
    long snapshotVersion() { return sp.getLong(K_SNAP_VER, 0); }

    long snapshotAt() { return sp.getLong(K_SNAP_AT, 0); }

    int snapshotCount() { return snapshotTasks().size(); }

    /** 一覧（withEdits = ウィジェットでの未反映の変更を重ねる。アプリ側が新しいタスクには重ねない） */
    List<WidgetLogic.WTask> loadTasks(boolean withEdits) {
        List<WidgetLogic.WTask> tasks = snapshotTasks();
        if (tasks.isEmpty()) {
            // 壊れて読めなかったときだけ、最後の正常な一覧に戻す
            String good = sp.getString(K_GOOD, "");
            String raw = sp.getString(K_SNAPSHOT, "");
            if (!good.isEmpty() && !WidgetLogic.isValidSnapshot(raw)) tasks = WidgetLogic.parseTasks(good);
        }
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
