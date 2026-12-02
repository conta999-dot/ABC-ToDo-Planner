package com.conta999.abctodoplanner;

import android.appwidget.AppWidgetManager;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.text.SpannableString;
import android.text.Spanned;
import android.text.style.StrikethroughSpan;
import android.view.View;
import android.widget.RemoteViews;
import android.widget.RemoteViewsService;

import java.util.ArrayList;
import java.util.List;

/** ウィジェットの一覧（スクロールできるリスト）に行を供給する */
public class WidgetListService extends RemoteViewsService {
    static final String EXTRA_KIND = "kind";
    static final String EXTRA_SECTION = "section";

    @Override
    public RemoteViewsFactory onGetViewFactory(Intent intent) {
        int id = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
        String kind = intent.getStringExtra(EXTRA_KIND);
        String section = intent.getStringExtra(EXTRA_SECTION);
        return new Factory(getApplicationContext(), id, kind == null ? "list" : kind, section == null ? "all" : section);
    }

    static final class Factory implements RemoteViewsFactory {
        private final Context ctx;
        private final int widgetId;
        private final String kind;
        private final String section;
        private List<WidgetLogic.WTask> rows = new ArrayList<>();
        private boolean compact;
        private boolean showDate;
        private int tc;
        private int sub;

        Factory(Context ctx, int widgetId, String kind, String section) {
            this.ctx = ctx;
            this.widgetId = widgetId;
            this.kind = kind;
            this.section = section;
        }

        @Override public void onCreate() {}

        @Override
        public void onDataSetChanged() {
            WidgetStore s = new WidgetStore(ctx);
            List<WidgetLogic.WTask> all = s.loadTasks(true);
            String today = WidgetLogic.today();
            String sel = "daily".equals(kind) ? s.selectedDate(widgetId) : today;
            rows = WidgetLogic.select(all, kind, section, sel, today, s.showCompleted(widgetId, kind));
            int w = s.widthDp(widgetId);
            boolean matrix = "matrix_all".equals(kind);
            compact = matrix ? w < 320 : w < 200;
            showDate = !"daily".equals(kind) && !compact;
            tc = WidgetRenderer.textColor(s, widgetId);
            sub = (tc & 0x00FFFFFF) | 0xB3000000;
        }

        @Override public void onDestroy() { rows.clear(); }

        @Override public int getCount() { return rows.size(); }

        @Override
        public RemoteViews getViewAt(int position) {
            RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.widget_row);
            if (position < 0 || position >= rows.size()) return v;
            WidgetLogic.WTask t = rows.get(position);
            boolean done = "completed".equals(t.status);

            // 達成状況の記号ボックス（アプリと同じ記号）
            String sym = WidgetLogic.statusSymbol(t.status);
            v.setTextViewText(R.id.r_status, sym);
            v.setInt(R.id.r_status, "setBackgroundResource", statusBg(t.status));
            v.setTextColor(R.id.r_status, statusColor(t.status));

            // 重要度・緊急度
            String pr = WidgetLogic.priorityText(t);
            if (compact) {
                v.setViewVisibility(R.id.r_prio, View.GONE);
            } else {
                v.setViewVisibility(R.id.r_prio, View.VISIBLE);
                if (pr.isEmpty()) {
                    v.setTextViewText(R.id.r_prio, "－");
                    v.setInt(R.id.r_prio, "setBackgroundResource", R.drawable.widget_badge_none);
                    v.setTextColor(R.id.r_prio, sub);
                } else {
                    v.setTextViewText(R.id.r_prio, pr);
                    int bg = "A".equals(t.letter) ? R.drawable.widget_badge_a : "B".equals(t.letter) ? R.drawable.widget_badge_b
                            : "C".equals(t.letter) ? R.drawable.widget_badge_c : R.drawable.widget_badge_none;
                    v.setInt(R.id.r_prio, "setBackgroundResource", bg);
                    v.setTextColor(R.id.r_prio, t.letter.isEmpty() ? sub : Color.WHITE);
                }
            }

            // 題名（完了は取り消し線）
            SpannableString title = new SpannableString(t.title.isEmpty() ? "（題名なし）" : t.title);
            if (done) title.setSpan(new StrikethroughSpan(), 0, title.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
            v.setTextViewText(R.id.r_title, title);
            v.setTextColor(R.id.r_title, done ? sub : tc);

            if (showDate) {
                v.setViewVisibility(R.id.r_date, View.VISIBLE);
                v.setTextViewText(R.id.r_date, WidgetLogic.shortDate(t.dueDate));
                v.setTextColor(R.id.r_date, sub);
            } else {
                v.setViewVisibility(R.id.r_date, View.GONE);
            }

            v.setOnClickFillInIntent(R.id.r_status, fill("toggle", t.id));
            v.setOnClickFillInIntent(R.id.r_prio, fill("edit", t.id));
            v.setOnClickFillInIntent(R.id.r_title, fill("open", t.id));
            v.setOnClickFillInIntent(R.id.r_date, fill("open", t.id));
            return v;
        }

        private Intent fill(String act, String taskId) {
            Intent i = new Intent();
            i.putExtra(WidgetActionActivity.EXTRA_ACT, act);
            i.putExtra(WidgetActionActivity.EXTRA_TASK, taskId);
            i.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId);
            return i;
        }

        @Override public RemoteViews getLoadingView() { return null; }
        @Override public int getViewTypeCount() { return 1; }
        @Override public long getItemId(int position) { return position < rows.size() ? rows.get(position).id.hashCode() : position; }
        @Override public boolean hasStableIds() { return true; }

        static int statusBg(String s) {
            switch (s) {
                case "completed": return R.drawable.widget_status_completed;
                case "in_progress": return R.drawable.widget_status_in_progress;
                case "postponed": return R.drawable.widget_status_postponed;
                case "delegated": return R.drawable.widget_status_delegated;
                default: return R.drawable.widget_status_pending;
            }
        }

        static int statusColor(String s) {
            switch (s) {
                case "completed": return 0xFF059669;
                case "in_progress": return 0xFFD97706;
                case "postponed": return 0xFF0284C7;
                case "delegated": return 0xFF4F46E5;
                default: return 0xFF71717A;
            }
        }
    }
}
