package com.conta999.abctodoplanner;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import java.util.ArrayList;
import java.util.List;

public class WidgetLogicTest {
    private static String snap(String... tasks) {
        return "{\"v\":1,\"tasks\":[" + String.join(",", tasks) + "]}";
    }

    private static String t(String id, String title, String s, String l, Integer n, String d) {
        return "{\"id\":\"" + id + "\",\"t\":\"" + title + "\",\"s\":\"" + s + "\",\"l\":\"" + l + "\",\"n\":" + (n == null ? "null" : n) + ",\"d\":\"" + d + "\"}";
    }

    private static List<WidgetLogic.WTask> sample() {
        return WidgetLogic.parseTasks(snap(
                t("a", "企画書", "pending", "A", 1, "2026-12-01"),
                t("b", "買い物", "pending", "B", 2, "2026-12-01"),
                t("c", "電話", "pending", "C", 1, "2026-12-01"),
                t("d", "雑務", "pending", "", null, "2026-12-01"),
                t("e", "昨日の残り", "in_progress", "B", null, "2026-11-30"),
                t("f", "完了済み", "completed", "A", 3, "2026-12-01"),
                t("g", "削除済み", "deleted", "A", 1, "2026-12-01"),
                t("h", "明日", "pending", "A", 2, "2026-12-02"),
                t("i", "日付なし", "pending", "B", 1, "")));
    }

    @Test
    public void quadrantMatchesApp() {
        assertEquals("I", WidgetLogic.quadrantOf("A", -1));
        assertEquals("I", WidgetLogic.quadrantOf("A", 5));
        assertEquals("II", WidgetLogic.quadrantOf("B", -1));
        assertEquals("III", WidgetLogic.quadrantOf("C", 1));
        assertEquals("III", WidgetLogic.quadrantOf("", 3));
        assertEquals("IV", WidgetLogic.quadrantOf("C", -1));
        assertEquals("IV", WidgetLogic.quadrantOf("", -1));
    }

    @Test
    public void parseNullNumberAndEmptyInput() {
        List<WidgetLogic.WTask> l = sample();
        assertEquals(9, l.size());
        assertEquals(-1, l.get(3).number);
        assertEquals(1, l.get(0).number);
        assertEquals(0, WidgetLogic.parseTasks("").size());
        assertEquals(0, WidgetLogic.parseTasks("not json").size());
    }

    @Test
    public void dailyShowsTheDayAndCarriesOverOnToday() {
        List<WidgetLogic.WTask> all = sample();
        List<WidgetLogic.WTask> today = WidgetLogic.select(all, "daily", "day", "2026-12-01", "2026-12-01", true);
        StringBuilder ids = new StringBuilder();
        for (WidgetLogic.WTask x : today) ids.append(x.id);
        // 日付の新しい順 → 重要度 A>B>C → 緊急度。同じ日 12/01: a(A1) f(A3 完了) b(B2) c(C1) d(なし)、昨日の未完了 e は繰り越しとして最後
        assertEquals("afbcde", ids.toString());
        // 完了を隠す
        assertEquals("abcde", ids(WidgetLogic.select(all, "daily", "day", "2026-12-01", "2026-12-01", false)));
        // 別の日を見ているときは繰り越しを混ぜない
        assertEquals("h", ids(WidgetLogic.select(all, "daily", "day", "2026-12-02", "2026-12-01", true)));
        assertEquals("e", ids(WidgetLogic.select(all, "daily", "day", "2026-11-30", "2026-12-01", true)));
    }

    private static String ids(List<WidgetLogic.WTask> l) {
        StringBuilder sb = new StringBuilder();
        for (WidgetLogic.WTask x : l) sb.append(x.id);
        return sb.toString();
    }

    @Test
    public void quadrantsAndListUseAppOrderAndSkipDeleted() {
        List<WidgetLogic.WTask> all = sample();
        // 第Ⅰ領域: A… h(12/02 A2) → a(12/01 A1)。完了 f は既定で隠す
        assertEquals("ha", ids(WidgetLogic.select(all, "q1", "I", "", "2026-12-01", false)));
        assertEquals("haf", ids(WidgetLogic.select(all, "q1", "I", "", "2026-12-01", true)));
        // 第Ⅱ領域: B… b(12/01 B2) → e(11/30 B) → i(日付なしは最後)
        assertEquals("bei", ids(WidgetLogic.select(all, "matrix_all", "II", "", "2026-12-01", false)));
        // 第Ⅲ領域: C1 / 重要度なし+緊急度あり
        assertEquals("c", ids(WidgetLogic.select(all, "matrix_all", "III", "", "2026-12-01", false)));
        // 第Ⅳ領域: d
        assertEquals("d", ids(WidgetLogic.select(all, "q4", "IV", "", "2026-12-01", false)));
        // 一覧: 削除済み g は出ない。完了は隠す
        assertEquals("habcdei", ids(WidgetLogic.select(all, "list", "all", "", "2026-12-01", false)));
        assertFalse(ids(WidgetLogic.select(all, "list", "all", "", "2026-12-01", true)).contains("g"));
    }

    @Test
    public void editsOverlayAndMerge() {
        List<WidgetLogic.WTask> all = sample();
        WidgetLogic.Edit e1 = new WidgetLogic.Edit();
        e1.taskId = "a";
        e1.status = "completed";
        e1.at = 1;
        List<WidgetLogic.Edit> edits = WidgetLogic.mergeEdit(new ArrayList<WidgetLogic.Edit>(), e1);
        WidgetLogic.Edit e2 = new WidgetLogic.Edit();
        e2.taskId = "a";
        e2.hasPrio = true;
        e2.letter = "C";
        e2.number = 4;
        e2.at = 2;
        edits = WidgetLogic.mergeEdit(edits, e2);
        assertEquals(1, edits.size());
        assertEquals("completed", edits.get(0).status);
        assertTrue(edits.get(0).hasPrio);
        assertEquals(2, edits.get(0).at);
        List<WidgetLogic.WTask> after = WidgetLogic.applyEdits(all, edits);
        assertEquals("completed", after.get(0).status);
        assertEquals("C", after.get(0).letter);
        assertEquals(4, after.get(0).number);
        assertEquals("III", WidgetLogic.quadrantOf(after.get(0)));
        // 元のデータは変えない
        assertEquals("pending", all.get(0).status);
        // JSON の往復
        List<WidgetLogic.Edit> back = WidgetLogic.parseEdits(WidgetLogic.editsToJson(edits));
        assertEquals(1, back.size());
        assertEquals("a", back.get(0).taskId);
        assertEquals(4, back.get(0).number);
        // アプリへ渡した分だけ消える
        assertEquals(0, WidgetLogic.dropEditsUpTo(edits, 2).size());
        assertEquals(1, WidgetLogic.dropEditsUpTo(edits, 1).size());
    }

    @Test
    public void symbolsAndToggleMatchApp() {
        assertEquals("", WidgetLogic.statusSymbol("pending"));
        assertEquals("✓", WidgetLogic.statusSymbol("completed"));
        assertEquals("→", WidgetLogic.statusSymbol("postponed"));
        assertEquals("○", WidgetLogic.statusSymbol("delegated"));
        assertEquals("・", WidgetLogic.statusSymbol("in_progress"));
        assertEquals("completed", WidgetLogic.toggleStatus("pending"));
        assertEquals("completed", WidgetLogic.toggleStatus("in_progress"));
        assertEquals("pending", WidgetLogic.toggleStatus("completed"));
    }

    @Test
    public void datesAndLabels() {
        assertEquals("2026-12-02", WidgetLogic.addDays("2026-12-01", 1));
        assertEquals("2026-11-30", WidgetLogic.addDays("2026-12-01", -1));
        assertEquals("2027-01-01", WidgetLogic.addDays("2026-12-31", 1));
        assertEquals("12/1(火)", WidgetLogic.dayLabel("2026-12-01"));
        assertEquals("12/01", WidgetLogic.shortDate("2026-12-01"));
        assertTrue(WidgetLogic.preferLightText(0x000000));
        assertFalse(WidgetLogic.preferLightText(0xFFFFFF));
    }
}
