package com.conta999.abctodoplanner;

import java.util.List;

/**
 * 「アプリを開く通知」（v0.9.1〜）の判定ロジック。Android に依存しない部分だけここに置く（JVM の単体テスト対象）。
 * 開始時刻〜終了時刻の間、開始時刻から間隔ごとの「枠」（例: 09:00, 10:00, 11:00 …）ごとに 1 回通知する。
 * WorkManager は 15 分ごとに起きて、「いま通知すべき枠があって、まだ通知していないか」を調べる（数分〜十数分のずれは許容）。
 */
final class OpenPromptLogic {
    private OpenPromptLogic() {}

    static final int MIN_INTERVAL = 15;

    /** 分（0〜1439）。"HH:MM" を読む。読めなければ fallback */
    static int parseMinutes(String hhmm, int fallback) {
        if (hhmm == null) return fallback;
        String s = hhmm.trim();
        int i = s.indexOf(':');
        if (i < 1 || i > 2) return fallback;
        try {
            int h = Integer.parseInt(s.substring(0, i));
            int m = Integer.parseInt(s.substring(i + 1));
            if (h < 0 || h > 23 || m < 0 || m > 59) return fallback;
            return h * 60 + m;
        } catch (NumberFormatException e) {
            return fallback;
        }
    }

    /**
     * いま通知すべき枠（分）。範囲外（開始前・終了後）や設定が不正なら -1。
     * 終了時刻ちょうどの枠も含める（例: 09:00〜21:00・60 分間隔なら 21:00 の枠もある）。
     */
    static int currentSlot(int nowMin, int startMin, int endMin, int intervalMin) {
        if (intervalMin < MIN_INTERVAL) intervalMin = MIN_INTERVAL;
        if (endMin < startMin) return -1;
        if (nowMin < startMin || nowMin > endMin + 14) return -1; // 終了の直後（WorkManager のずれ）まで許容
        int k = (nowMin - startMin) / intervalMin;
        int slot = startMin + k * intervalMin;
        if (slot > endMin) slot = startMin + ((endMin - startMin) / intervalMin) * intervalMin;
        return slot;
    }

    /** 同じ日の同じ枠で 2 回通知しないための印 */
    static String slotKey(String date, int slot) {
        return date + "#" + slot;
    }

    /** 通知の題名: 今日の未達成 N 件 */
    static String title(int count) {
        return "今日の未達成 " + count + "件";
    }

    /** 通知の本文: 上位のタスク（重要度→緊急度の順）を最大 max 件。残りは「ほか N件」 */
    static String body(List<WidgetLogic.WTask> open, int max) {
        StringBuilder sb = new StringBuilder();
        int n = Math.min(max, open.size());
        for (int i = 0; i < n; i++) {
            WidgetLogic.WTask t = open.get(i);
            if (i > 0) sb.append('\n');
            String p = WidgetLogic.priorityText(t);
            sb.append(p.isEmpty() ? "" : p + " ").append(t.title.isEmpty() ? "（題名なし）" : t.title);
        }
        if (open.size() > n) sb.append("\nほか ").append(open.size() - n).append("件");
        return sb.toString();
    }
}
