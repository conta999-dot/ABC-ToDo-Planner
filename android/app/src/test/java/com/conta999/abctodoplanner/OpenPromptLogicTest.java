package com.conta999.abctodoplanner;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

import java.util.ArrayList;
import java.util.List;

public class OpenPromptLogicTest {
    @Test
    public void parseMinutes() {
        assertEquals(9 * 60 + 30, OpenPromptLogic.parseMinutes("09:30", -1));
        assertEquals(8 * 60, OpenPromptLogic.parseMinutes("8:00", -1));
        assertEquals(-1, OpenPromptLogic.parseMinutes("25:00", -1));
        assertEquals(-1, OpenPromptLogic.parseMinutes("abc", -1));
        assertEquals(-1, OpenPromptLogic.parseMinutes(null, -1));
    }

    @Test
    public void slotsInsideTheWindow() {
        int s = 9 * 60, e = 12 * 60, iv = 60;
        assertEquals(-1, OpenPromptLogic.currentSlot(8 * 60 + 59, s, e, iv));
        assertEquals(s, OpenPromptLogic.currentSlot(9 * 60, s, e, iv));
        assertEquals(s, OpenPromptLogic.currentSlot(9 * 60 + 59, s, e, iv));
        assertEquals(10 * 60, OpenPromptLogic.currentSlot(10 * 60 + 7, s, e, iv));
        assertEquals(12 * 60, OpenPromptLogic.currentSlot(12 * 60, s, e, iv)); // 終了ちょうどの枠
        assertEquals(12 * 60, OpenPromptLogic.currentSlot(12 * 60 + 10, s, e, iv)); // 終了の直後（WorkManager のずれ）
        assertEquals(-1, OpenPromptLogic.currentSlot(12 * 60 + 30, s, e, iv));
    }

    @Test
    public void lastSlotNeverPassesTheEnd() {
        // 09:00〜11:00・90 分間隔 → 枠は 09:00 と 10:30
        assertEquals(10 * 60 + 30, OpenPromptLogic.currentSlot(10 * 60 + 55, 9 * 60, 11 * 60, 90));
        assertEquals(10 * 60 + 30, OpenPromptLogic.currentSlot(11 * 60, 9 * 60, 11 * 60, 90));
    }

    @Test
    public void invalidSettings() {
        assertEquals(-1, OpenPromptLogic.currentSlot(10 * 60, 12 * 60, 9 * 60, 60));
        // 間隔が 15 分未満でも 15 分として扱う
        assertEquals(9 * 60 + 15, OpenPromptLogic.currentSlot(9 * 60 + 20, 9 * 60, 10 * 60, 5));
    }

    @Test
    public void keyAndText() {
        assertEquals("2026-12-03#600", OpenPromptLogic.slotKey("2026-12-03", 600));
        assertEquals("今日の未達成 3件", OpenPromptLogic.title(3));
        List<WidgetLogic.WTask> l = new ArrayList<>();
        for (int i = 1; i <= 5; i++) {
            WidgetLogic.WTask t = new WidgetLogic.WTask();
            t.title = "タスク" + i;
            t.letter = i == 1 ? "A" : "";
            t.number = i == 1 ? 1 : -1;
            l.add(t);
        }
        assertEquals("A1 タスク1\nタスク2\nタスク3\nほか 2件", OpenPromptLogic.body(l, 3));
        assertEquals("A1 タスク1\nタスク2\nタスク3\nタスク4\nタスク5", OpenPromptLogic.body(l, 6));
    }
}
