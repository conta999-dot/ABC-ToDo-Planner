package com.conta999.abctodoplanner;

import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.content.Intent;
import android.os.Bundle;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.view.Gravity;
import android.view.View;
import android.widget.FrameLayout;
import android.widget.ScrollView;
import android.view.ViewGroup;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.util.ArrayList;
import java.util.List;

/**
 * ウィジェットの行をタップしたときの動作（画面は出さずに処理して閉じる。変更画面だけ小さなダイアログを出す）。
 *  toggle = 達成状況を 完了 ⇄ 未達成
 *  edit   = 達成状況・重要度・緊急度の変更ダイアログ（この 3 つだけ変更できる）
 *  open   = アプリを開いて、そのタスクの詳細を表示
 * 変更は端末内に保存し、アプリを開いたときに本体（クラウド含む）へ反映する。
 */
public class WidgetActionActivity extends Activity {
    static final String EXTRA_ACT = "act";
    static final String EXTRA_TASK = "task";

    private static final String[] STATUS_KEYS = {"pending", "in_progress", "completed", "postponed", "delegated"};
    private static final String[] STATUS_LABELS = {"未達成", "進行中", "完了", "先送り", "委任"};

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Intent in = getIntent();
        String act = in.getStringExtra(EXTRA_ACT);
        String taskId = in.getStringExtra(EXTRA_TASK);
        if (act == null || taskId == null) {
            finish();
            return;
        }
        WidgetStore store = new WidgetStore(this);
        if ("open".equals(act)) {
            store.setLaunchTask(taskId);
            Intent open = new Intent(this, MainActivity.class);
            open.setAction(Intent.ACTION_MAIN);
            open.addCategory(Intent.CATEGORY_LAUNCHER);
            open.putExtra("openTaskId", taskId);
            open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            startActivity(open);
            finish();
            return;
        }
        WidgetLogic.WTask target = null;
        for (WidgetLogic.WTask t : store.loadTasks(true)) if (t.id.equals(taskId)) target = t;
        if (target == null) {
            finish();
            return;
        }
        if ("toggle".equals(act)) {
            WidgetLogic.Edit e = new WidgetLogic.Edit();
            e.taskId = taskId;
            e.status = WidgetLogic.toggleStatus(target.status);
            store.addEdit(e);
            WidgetRenderer.refreshAll(this);
            finish();
            overridePendingTransition(0, 0);
            return;
        }
        int wid = in.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
        showEditDialog(store, target, wid);
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }

    private static GradientDrawable rounded(int color, int radiusPx) {
        GradientDrawable g = new GradientDrawable();
        g.setColor(color);
        g.setCornerRadius(radiusPx);
        return g;
    }

    /** 選んでいる印（外側の輪）。選んでいないものは少し薄くする */
    private void markSelected(View chip, boolean selected, int ring) {
        GradientDrawable g = new GradientDrawable();
        g.setColor(Color.TRANSPARENT);
        g.setCornerRadius(dp(11));
        if (selected) g.setStroke(dp(2), ring);
        chip.setBackground(g);
        chip.setAlpha(selected ? 1f : 0.5f);
    }

    private TextView label(String text, int color) {
        TextView tv = new TextView(this);
        tv.setText(text);
        tv.setTextColor(color);
        tv.setTextSize(12);
        tv.setTypeface(null, android.graphics.Typeface.BOLD);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.topMargin = dp(12);
        lp.bottomMargin = dp(4);
        tv.setLayoutParams(lp);
        return tv;
    }

    /**
     * 達成状況・重要度・緊急度の変更画面。標準の灰色のプルダウンではなく、アプリと同じ色付きのバッジ
     * （達成状況の記号、赤・緑・灰の A/B/C、緊急度の数字）をタップして選ぶ。背景色・透過度・文字色はそのウィジェットの設定に合わせる。
     */
    private void showEditDialog(final WidgetStore store, final WidgetLogic.WTask t, int widgetId) {
        final boolean styled = widgetId != AppWidgetManager.INVALID_APPWIDGET_ID;
        final int bg = styled ? store.bgColor(widgetId) : WidgetStore.DEFAULT_BG;
        // 一覧の上に重ねる小さな画面なので、読めなくなるほど透けないよう、透過度は最低でも 85% 不透明にする
        final int alpha = Math.max(85, styled ? store.alphaPercent(widgetId) : WidgetStore.DEFAULT_ALPHA);
        final int tc = styled ? WidgetRenderer.textColor(store, widgetId)
                : (WidgetLogic.preferLightText(bg) ? Color.WHITE : Color.rgb(24, 24, 27));
        final int sub = (tc & 0x00FFFFFF) | 0xB3000000;

        final String[] selStatus = {t.status};
        final String[] selLetter = {t.letter};
        final int[] selNumber = {t.number};

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(0x66000000);
        root.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) { finish(); overridePendingTransition(0, 0); }
        });

        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setPadding(dp(18), dp(16), dp(18), dp(12));
        GradientDrawable cardBg = rounded(((Math.round(alpha * 255f / 100f)) << 24) | (bg & 0xFFFFFF), dp(20));
        cardBg.setStroke(dp(1), (tc & 0x00FFFFFF) | 0x33000000);
        card.setBackground(cardBg);
        card.setClickable(true);

        TextView title = new TextView(this);
        title.setText(t.title.isEmpty() ? "タスク" : t.title);
        title.setTextColor(tc);
        title.setTextSize(16);
        title.setTypeface(null, android.graphics.Typeface.BOLD);
        title.setMaxLines(2);
        title.setEllipsize(android.text.TextUtils.TruncateAt.END);
        card.addView(title);

        // --- 達成状況（色付きの記号のバッジ） ---
        card.addView(label("達成状況", sub));
        LinearLayout statusRow = new LinearLayout(this);
        statusRow.setOrientation(LinearLayout.HORIZONTAL);
        final List<View> statusChips = new ArrayList<>();
        for (int i = 0; i < STATUS_KEYS.length; i++) {
            final String key = STATUS_KEYS[i];
            LinearLayout col = new LinearLayout(this);
            col.setOrientation(LinearLayout.VERTICAL);
            col.setGravity(Gravity.CENTER_HORIZONTAL);
            col.setPadding(dp(2), dp(4), dp(2), dp(4));
            TextView sym = new TextView(this);
            sym.setText(WidgetLogic.statusSymbol(key));
            sym.setGravity(Gravity.CENTER);
            sym.setTextSize(19);
            sym.setTypeface(null, android.graphics.Typeface.BOLD);
            sym.setTextColor(WidgetListService.Factory.statusColor(key));
            sym.setBackgroundResource(WidgetListService.Factory.statusBg(key));
            col.addView(sym, new LinearLayout.LayoutParams(dp(40), dp(36)));
            TextView cap = new TextView(this);
            cap.setText(STATUS_LABELS[i]);
            cap.setTextSize(10.5f);
            cap.setTextColor(tc);
            cap.setGravity(Gravity.CENTER);
            LinearLayout.LayoutParams clp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            clp.topMargin = dp(2);
            col.addView(cap, clp);
            statusChips.add(col);
            col.setOnClickListener(new View.OnClickListener() {
                @Override public void onClick(View v) {
                    selStatus[0] = key;
                    for (int j = 0; j < statusChips.size(); j++) markSelected(statusChips.get(j), STATUS_KEYS[j].equals(selStatus[0]), tc);
                }
            });
            statusRow.addView(col, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        }
        for (int j = 0; j < statusChips.size(); j++) markSelected(statusChips.get(j), STATUS_KEYS[j].equals(selStatus[0]), tc);
        card.addView(statusRow);

        // --- 重要度（アプリと同じ A 赤 / B 緑 / C 灰のバッジ） ---
        card.addView(label("重要度", sub));
        final String[] letterKeys = {"A", "B", "C", ""};
        final int[] letterBg = {R.drawable.widget_badge_a, R.drawable.widget_badge_b, R.drawable.widget_badge_c, R.drawable.widget_badge_none};
        LinearLayout letterRow = new LinearLayout(this);
        letterRow.setOrientation(LinearLayout.HORIZONTAL);
        final List<View> letterChips = new ArrayList<>();
        for (int i = 0; i < letterKeys.length; i++) {
            final String key = letterKeys[i];
            FrameLayout wrap = new FrameLayout(this);
            wrap.setPadding(dp(3), dp(3), dp(3), dp(3));
            TextView b = new TextView(this);
            b.setText(key.isEmpty() ? "－" : key);
            b.setGravity(Gravity.CENTER);
            b.setTextSize(16);
            b.setTypeface(null, android.graphics.Typeface.BOLD);
            b.setTextColor(key.isEmpty() ? sub : Color.WHITE);
            b.setBackgroundResource(letterBg[i]);
            wrap.addView(b, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(38)));
            letterChips.add(wrap);
            wrap.setOnClickListener(new View.OnClickListener() {
                @Override public void onClick(View v) {
                    selLetter[0] = key;
                    for (int j = 0; j < letterChips.size(); j++) markSelected(letterChips.get(j), letterKeys[j].equals(selLetter[0]), tc);
                }
            });
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
            lp.rightMargin = dp(4);
            letterRow.addView(wrap, lp);
        }
        for (int j = 0; j < letterChips.size(); j++) markSelected(letterChips.get(j), letterKeys[j].equals(selLetter[0]), tc);
        card.addView(letterRow);

        // --- 緊急度（数字のバッジ。選んだものは青紫で塗る） ---
        card.addView(label("緊急度", sub));
        final int max = Math.max(20, t.number);
        final List<TextView> numChips = new ArrayList<>();
        final List<Integer> numKeys = new ArrayList<>();
        final int accent = 0xFF4F46E5;
        final int neutral = (tc & 0x00FFFFFF) | 0x1F000000;
        final Runnable paintNums = new Runnable() {
            @Override public void run() {
                for (int j = 0; j < numChips.size(); j++) {
                    boolean on = numKeys.get(j) == selNumber[0];
                    numChips.get(j).setBackground(rounded(on ? accent : neutral, dp(9)));
                    numChips.get(j).setTextColor(on ? Color.WHITE : tc);
                }
            }
        };
        int perRow = 6;
        LinearLayout numRow = null;
        for (int n = -1; n <= max; n++) {
            if ((n + 1) % perRow == 0) {
                numRow = new LinearLayout(this);
                numRow.setOrientation(LinearLayout.HORIZONTAL);
                LinearLayout.LayoutParams rlp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
                rlp.topMargin = dp(4);
                card.addView(numRow, rlp);
            }
            final int val = n;
            TextView c = new TextView(this);
            c.setText(n < 0 ? "－" : String.valueOf(n));
            c.setGravity(Gravity.CENTER);
            c.setTextSize(14);
            c.setTypeface(null, android.graphics.Typeface.BOLD);
            c.setOnClickListener(new View.OnClickListener() {
                @Override public void onClick(View v) {
                    selNumber[0] = val;
                    paintNums.run();
                }
            });
            numChips.add(c);
            numKeys.add(n);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, dp(34), 1f);
            lp.rightMargin = dp(4);
            numRow.addView(c, lp);
        }
        // 最後の行の余りは空き枠で埋めて、幅をそろえる
        int total = max + 2;
        int rest = (perRow - total % perRow) % perRow;
        for (int k = 0; k < rest && numRow != null; k++) {
            View sp = new View(this);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, dp(34), 1f);
            lp.rightMargin = dp(4);
            numRow.addView(sp, lp);
        }
        paintNums.run();

        // --- ボタン ---
        LinearLayout buttons = new LinearLayout(this);
        buttons.setOrientation(LinearLayout.HORIZONTAL);
        buttons.setGravity(Gravity.END | Gravity.CENTER_VERTICAL);
        LinearLayout.LayoutParams blp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        blp.topMargin = dp(16);
        TextView cancel = new TextView(this);
        cancel.setText("キャンセル");
        cancel.setTextColor(tc);
        cancel.setTextSize(14);
        cancel.setTypeface(null, android.graphics.Typeface.BOLD);
        cancel.setPadding(dp(16), dp(10), dp(16), dp(10));
        cancel.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) { finish(); overridePendingTransition(0, 0); }
        });
        buttons.addView(cancel);
        TextView save = new TextView(this);
        save.setText("保存");
        save.setTextColor(Color.WHITE);
        save.setTextSize(14);
        save.setTypeface(null, android.graphics.Typeface.BOLD);
        save.setPadding(dp(24), dp(10), dp(24), dp(10));
        save.setBackground(rounded(0xFF059669, dp(18)));
        final String origStatus = t.status;
        final String origLetter = t.letter;
        final int origNumber = t.number;
        save.setOnClickListener(new View.OnClickListener() {
            @Override public void onClick(View v) {
                WidgetLogic.Edit e = new WidgetLogic.Edit();
                e.taskId = t.id;
                if (!selStatus[0].equals(origStatus)) e.status = selStatus[0];
                if (!selLetter[0].equals(origLetter) || selNumber[0] != origNumber) {
                    e.hasPrio = true;
                    e.letter = selLetter[0];
                    e.number = selNumber[0];
                }
                if (e.status != null || e.hasPrio) {
                    store.addEdit(e);
                    WidgetRenderer.refreshAll(WidgetActionActivity.this);
                }
                finish();
                overridePendingTransition(0, 0);
            }
        });
        buttons.addView(save);
        card.addView(buttons, blp);

        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(false);
        scroll.addView(card);
        int screenW = getResources().getDisplayMetrics().widthPixels;
        int cardW = Math.min(screenW - dp(40), dp(380));
        FrameLayout.LayoutParams flp = new FrameLayout.LayoutParams(cardW, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER);
        flp.topMargin = dp(24);
        flp.bottomMargin = dp(24);
        root.addView(scroll, flp);
        setContentView(root);
    }
}
