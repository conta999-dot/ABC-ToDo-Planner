package com.conta999.abctodoplanner;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;

/**
 * ホーム画面ウィジェットの表示ロジック（v0.9.0〜）。Android に依存しない純粋なロジックだけをここに置く（JVM の単体テスト対象）。
 * アプリ側（src/App.tsx）の並び順・領域判定・繰り越しと同じ規則にそろえている。
 */
final class WidgetLogic {
    private WidgetLogic() {}

    static final class WTask {
        String id = "";
        String title = "";
        String status = "pending"; // pending / in_progress / completed / postponed / delegated / deleted
        String letter = "";        // "" / A / B / C
        int number = -1;           // -1 = 未設定
        String dueDate = "";       // yyyy-MM-dd or ""
        long updatedAt = 0;        // ミリ秒（不明は 0）

        WTask copy() {
            WTask t = new WTask();
            t.id = id; t.title = title; t.status = status; t.letter = letter; t.number = number; t.dueDate = dueDate; t.updatedAt = updatedAt;
            return t;
        }
    }

    /** ウィジェットでの変更（達成状況・重要度・緊急度だけ）。アプリを開いたときに本体へ反映する */
    static final class Edit {
        String taskId = "";
        String status = null;   // null = 変更なし
        boolean hasPrio = false;
        String letter = "";
        int number = -1;
        long at = 0;
    }

    /* ---------- JSON ---------- */

    static List<WTask> parseTasks(String json) {
        List<WTask> out = new ArrayList<>();
        if (json == null || json.isEmpty()) return out;
        try {
            JSONObject root = new JSONObject(json);
            JSONArray arr = root.optJSONArray("tasks");
            if (arr == null) return out;
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.optJSONObject(i);
                if (o == null) continue;
                WTask t = new WTask();
                t.id = o.optString("id", "");
                t.title = o.optString("t", "");
                t.status = o.optString("s", "pending");
                t.letter = o.optString("l", "");
                t.number = o.isNull("n") || !o.has("n") ? -1 : o.optInt("n", -1);
                t.dueDate = o.optString("d", "");
                t.updatedAt = o.optLong("u", 0);
                if (!t.id.isEmpty()) out.add(t);
            }
        } catch (JSONException ignored) {
        }
        return out;
    }

    static List<Edit> parseEdits(String json) {
        List<Edit> out = new ArrayList<>();
        if (json == null || json.isEmpty()) return out;
        try {
            JSONArray arr = new JSONArray(json);
            for (int i = 0; i < arr.length(); i++) {
                JSONObject o = arr.optJSONObject(i);
                if (o == null) continue;
                Edit e = new Edit();
                e.taskId = o.optString("id", "");
                e.status = o.has("s") ? o.optString("s") : null;
                e.hasPrio = o.optBoolean("p", false);
                e.letter = o.optString("l", "");
                e.number = o.optInt("n", -1);
                e.at = o.optLong("at", 0);
                if (!e.taskId.isEmpty()) out.add(e);
            }
        } catch (JSONException ignored) {
        }
        return out;
    }

    static String editsToJson(List<Edit> edits) {
        JSONArray arr = new JSONArray();
        try {
            for (Edit e : edits) {
                JSONObject o = new JSONObject();
                o.put("id", e.taskId);
                if (e.status != null) o.put("s", e.status);
                if (e.hasPrio) {
                    o.put("p", true);
                    o.put("l", e.letter);
                    o.put("n", e.number);
                }
                o.put("at", e.at);
                arr.put(o);
            }
        } catch (JSONException ignored) {
        }
        return arr.toString();
    }

    /** 同じタスクへの変更は 1 件にまとめる（あとから来た項目が優先） */
    static List<Edit> mergeEdit(List<Edit> edits, Edit incoming) {
        List<Edit> out = new ArrayList<>();
        Edit merged = null;
        for (Edit e : edits) {
            if (e.taskId.equals(incoming.taskId)) merged = e; else out.add(e);
        }
        if (merged == null) {
            merged = new Edit();
            merged.taskId = incoming.taskId;
        }
        if (incoming.status != null) merged.status = incoming.status;
        if (incoming.hasPrio) {
            merged.hasPrio = true;
            merged.letter = incoming.letter;
            merged.number = incoming.number;
        }
        merged.at = incoming.at;
        out.add(merged);
        return out;
    }

    /** アプリ本体へ渡した（at 以前の）変更を取り除く */
    static List<Edit> dropEditsUpTo(List<Edit> edits, long upTo) {
        List<Edit> out = new ArrayList<>();
        for (Edit e : edits) if (e.at > upTo) out.add(e);
        return out;
    }

    /* ---------- 領域・並び順 ---------- */

    /** src/types.ts の getTaskQuadrant と同じ */
    static String quadrantOf(String letter, int number) {
        if ("A".equals(letter)) return "I";
        if ("B".equals(letter)) return "II";
        if ((letter == null || letter.isEmpty() || "C".equals(letter)) && number >= 0) return "III";
        return "IV";
    }

    static String quadrantOf(WTask t) {
        return quadrantOf(t.letter, t.number);
    }

    private static int weight(String letter) {
        if ("A".equals(letter)) return 10;
        if ("B".equals(letter)) return 5;
        if ("C".equals(letter)) return 2;
        return 0;
    }

    /** src/components/TaskRow.tsx の compareTasks（降順）と同じ: 日付の新しい順 → 重要度 A>B>C → 緊急度の小さい順 → 題名 */
    static final Comparator<WTask> APP_ORDER = new Comparator<WTask>() {
        @Override
        public int compare(WTask a, WTask b) {
            boolean ae = a.dueDate.isEmpty();
            boolean be = b.dueDate.isEmpty();
            if (ae != be) return ae ? 1 : -1;
            if (!a.dueDate.equals(b.dueDate)) return -a.dueDate.compareTo(b.dueDate);
            int wa = weight(a.letter);
            int wb = weight(b.letter);
            if (wa != wb) return wb - wa;
            int na = a.number < 0 ? 999 : a.number;
            int nb = b.number < 0 ? 999 : b.number;
            if (na != nb) return na - nb;
            return a.title.compareTo(b.title);
        }
    };

    /* ---------- ウィジェットでの変更を重ねる ---------- */

    /**
     * ウィジェットでの変更が古い（= そのあとにアプリ側でタスクが更新された）か。
     * 一覧のタスクの更新時刻（アプリが書き出した updatedAt）が、変更した時刻以降なら、アプリ側が新しいので変更は使わない。
     * （アプリ側で「完了 → 未達成」に戻したのに、古いウィジェットでの変更が上書きして完了のまま表示される不具合の対策）
     */
    static boolean isEditStale(Edit e, WTask t) {
        return t.updatedAt > 0 && t.updatedAt >= e.at;
    }

    static List<WTask> applyEdits(List<WTask> tasks, List<Edit> edits) {
        if (edits == null || edits.isEmpty()) return tasks;
        List<WTask> out = new ArrayList<>(tasks.size());
        for (WTask t : tasks) {
            WTask c = t;
            for (Edit e : edits) {
                if (!e.taskId.equals(t.id)) continue;
                if (isEditStale(e, t)) continue;
                if (c == t) c = t.copy();
                if (e.status != null) c.status = e.status;
                if (e.hasPrio) {
                    c.letter = e.letter;
                    c.number = e.number;
                }
            }
            out.add(c);
        }
        return out;
    }

    static final long EDIT_MAX_AGE_MS = 7L * 24 * 3600 * 1000;

    /** アプリ側で更新済みのタスクへの変更と、1 週間以上たった変更を取り除く（アプリ側が新しいときはアプリ側を優先） */
    static List<Edit> pruneEdits(List<Edit> edits, List<WTask> tasks, long now) {
        List<Edit> out = new ArrayList<>();
        for (Edit e : edits) {
            if (e.at > 0 && now - e.at > EDIT_MAX_AGE_MS) continue;
            boolean stale = false;
            for (WTask t : tasks) {
                if (t.id.equals(e.taskId)) {
                    stale = isEditStale(e, t);
                    break;
                }
            }
            if (!stale) out.add(e);
        }
        return out;
    }

    /* ---------- 書き出された一覧の受け入れ ---------- */

    /** {"tasks":[...]} の形になっているか */
    static boolean isValidSnapshot(String json) {
        if (json == null || json.isEmpty()) return false;
        try {
            return new JSONObject(json).optJSONArray("tasks") != null;
        } catch (JSONException e) {
            return false;
        }
    }

    /**
     * 新しい一覧を受け入れるか。タスクが 0 件の一覧は、アプリが「本当に 0 件」と確かめて definitive にしたときだけ受け入れる
     * （起動直後や同期の途中の空の一覧で、ウィジェットの表示が突然 0 になるのを防ぐ。それまでは最後の正常な一覧を残す）。
     */
    static boolean shouldAcceptSnapshot(int oldCount, int newCount, boolean definitive) {
        if (newCount > 0) return true;
        return definitive || oldCount == 0;
    }

    /* ---------- 日付 ---------- */

    static String formatDate(Calendar c) {
        return String.format(Locale.US, "%04d-%02d-%02d", c.get(Calendar.YEAR), c.get(Calendar.MONTH) + 1, c.get(Calendar.DAY_OF_MONTH));
    }

    static String today() {
        return formatDate(Calendar.getInstance());
    }

    static String addDays(String date, int days) {
        Calendar c = parseDate(date);
        c.add(Calendar.DAY_OF_MONTH, days);
        return formatDate(c);
    }

    static Calendar parseDate(String date) {
        Calendar c = Calendar.getInstance();
        try {
            String[] p = date.split("-");
            c.clear();
            c.set(Integer.parseInt(p[0]), Integer.parseInt(p[1]) - 1, Integer.parseInt(p[2]), 12, 0, 0);
        } catch (Exception e) {
            return Calendar.getInstance();
        }
        return c;
    }

    private static final String[] WEEK = {"日", "月", "火", "水", "木", "金", "土"};

    /** 12/1(火) */
    static String dayLabel(String date) {
        Calendar c = parseDate(date);
        return (c.get(Calendar.MONTH) + 1) + "/" + c.get(Calendar.DAY_OF_MONTH) + "(" + WEEK[c.get(Calendar.DAY_OF_WEEK) - 1] + ")";
    }

    /** 12/01 */
    static String shortDate(String date) {
        if (date == null || date.length() < 10) return "";
        return date.substring(5, 7) + "/" + date.substring(8, 10);
    }

    /* ---------- 表示するタスクの選び方 ---------- */

    /**
     * @param kind  daily / matrix_all / q1..q4 / list
     * @param section daily: "day"、matrix_all と q1..q4: "I".."IV"、list: "all"
     * @param selectedDate デイリーで見ている日（today と同じなら、昨日以前の未完了もまとめて表示 = アプリの繰り越しと同じ）
     */
    static List<WTask> select(List<WTask> all, String kind, String section, String selectedDate, String today, boolean showCompleted) {
        List<WTask> out = new ArrayList<>();
        for (WTask t : all) {
            if ("deleted".equals(t.status)) continue;
            boolean done = "completed".equals(t.status);
            if ("daily".equals(kind)) {
                boolean match = t.dueDate.equals(selectedDate)
                        || (selectedDate.equals(today) && !done && !t.dueDate.isEmpty() && t.dueDate.compareTo(today) < 0);
                if (!match) continue;
                if (done && !showCompleted) continue;
            } else {
                if (done && !showCompleted) continue;
                if (!"list".equals(kind) && !quadrantOf(t).equals(section)) continue;
            }
            out.add(t);
        }
        Collections.sort(out, APP_ORDER);
        return out;
    }

    /* ---------- 記号・既定値 ---------- */

    /** アプリの達成状況の記号（src/types.ts の getStatusSymbol と同じ。未達成は空欄） */
    static String statusSymbol(String status) {
        if ("completed".equals(status)) return "✓";
        if ("postponed".equals(status)) return "→";
        if ("delegated".equals(status)) return "○";
        if ("in_progress".equals(status)) return "・";
        return "";
    }

    /** 達成状況の記号ボックスを押したとき: 完了 ⇄ 未達成 */
    static String toggleStatus(String status) {
        return "completed".equals(status) ? "pending" : "completed";
    }

    static String priorityText(WTask t) {
        return t.letter + (t.number >= 0 ? String.valueOf(t.number) : "");
    }

    static String quadrantTitle(String q) {
        switch (q) {
            case "I": return "第Ⅰ領域（必須）";
            case "II": return "第Ⅱ領域（自己）";
            case "III": return "第Ⅲ領域（錯覚）";
            default: return "第Ⅳ領域（無駄）";
        }
    }

    /** 背景の明るさから、読みやすい文字色（白 / 黒）を選ぶ */
    static boolean preferLightText(int rgb) {
        int r = (rgb >> 16) & 0xff, g = (rgb >> 8) & 0xff, b = rgb & 0xff;
        double lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255.0;
        return lum < 0.55;
    }
}
