package com.conta999.abctodoplanner;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.view.View;
import android.widget.RemoteViews;


/** ウィジェットの RemoteViews を組み立てる（7 種類のウィジェットで共通） */
final class WidgetRenderer {
    private WidgetRenderer() {}

    static final String ACTION_NAV = "com.conta999.abctodoplanner.WIDGET_NAV";
    static final String EXTRA_WID = "wid";
    static final String EXTRA_DELTA = "delta";

    static final Class<?>[] PROVIDERS = {
            DailyWidgetProvider.class, MatrixWidgetProvider.class, Quadrant1WidgetProvider.class, Quadrant2WidgetProvider.class,
            Quadrant3WidgetProvider.class, Quadrant4WidgetProvider.class, ListWidgetProvider.class,
    };

    static String kindOf(Context c, int appWidgetId) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        android.appwidget.AppWidgetProviderInfo info = m.getAppWidgetInfo(appWidgetId);
        if (info == null) return "list";
        String cn = info.provider.getClassName();
        if (cn.endsWith("DailyWidgetProvider")) return "daily";
        if (cn.endsWith("MatrixWidgetProvider")) return "matrix_all";
        if (cn.endsWith("Quadrant1WidgetProvider")) return "q1";
        if (cn.endsWith("Quadrant2WidgetProvider")) return "q2";
        if (cn.endsWith("Quadrant3WidgetProvider")) return "q3";
        if (cn.endsWith("Quadrant4WidgetProvider")) return "q4";
        return "list";
    }

    static String quadrantOfKind(String kind) {
        switch (kind) {
            case "q1": return "I";
            case "q2": return "II";
            case "q3": return "III";
            case "q4": return "IV";
            default: return "";
        }
    }

    private static final int FLAG_IMMUTABLE = Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0;
    private static final int FLAG_MUTABLE = Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0;

    static int textColor(WidgetStore s, int id) {
        int mode = s.textMode(id);
        if (mode == 1) return Color.WHITE;
        if (mode == 2) return Color.rgb(24, 24, 27);
        return WidgetLogic.preferLightText(s.bgColor(id)) ? Color.WHITE : Color.rgb(24, 24, 27);
    }

    static void update(Context ctx, AppWidgetManager mgr, int id) {
        update(ctx, mgr, id, kindOf(ctx, id));
    }

    static String kindOfProvider(Class<?> p) {
        String cn = p.getSimpleName();
        if (cn.equals("DailyWidgetProvider")) return "daily";
        if (cn.equals("MatrixWidgetProvider")) return "matrix_all";
        if (cn.equals("Quadrant1WidgetProvider")) return "q1";
        if (cn.equals("Quadrant2WidgetProvider")) return "q2";
        if (cn.equals("Quadrant3WidgetProvider")) return "q3";
        if (cn.equals("Quadrant4WidgetProvider")) return "q4";
        return "list";
    }

    static void update(Context ctx, AppWidgetManager mgr, int id, String kind) {
        WidgetStore s = new WidgetStore(ctx);
        boolean matrix = "matrix_all".equals(kind);
        RemoteViews rv = new RemoteViews(ctx.getPackageName(), matrix ? R.layout.widget_matrix : R.layout.widget_single);
        int tc = textColor(s, id);
        int sub = (tc & 0x00FFFFFF) | 0xB3000000;

        // 背景（色と透過度）
        rv.setInt(R.id.w_bg, "setColorFilter", 0xFF000000 | s.bgColor(id));
        rv.setInt(R.id.w_bg, "setImageAlpha", Math.round(s.alphaPercent(id) * 255f / 100f));

        // 設定（歯車）
        Intent cfg = new Intent(ctx, WidgetConfigActivity.class);
        cfg.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id);
        cfg.setData(Uri.parse("abcwidget://config/" + id));
        cfg.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        rv.setOnClickPendingIntent(R.id.w_gear, PendingIntent.getActivity(ctx, id * 10, cfg, PendingIntent.FLAG_UPDATE_CURRENT | FLAG_IMMUTABLE));
        rv.setInt(R.id.w_gear, "setColorFilter", tc);

        // タイトル（押すとアプリを開く）
        Intent open = new Intent(ctx, MainActivity.class);
        open.setAction(Intent.ACTION_MAIN);
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        rv.setOnClickPendingIntent(R.id.w_title, PendingIntent.getActivity(ctx, id * 10 + 1, open, PendingIntent.FLAG_UPDATE_CURRENT | FLAG_IMMUTABLE));
        rv.setTextColor(R.id.w_title, tc);

        int w = s.widthDp(id);

        if (matrix) {
            rv.setTextViewText(R.id.w_title, "4つの領域");
            rv.setViewVisibility(R.id.w_prev, View.GONE);
            rv.setViewVisibility(R.id.w_today, View.GONE);
            rv.setViewVisibility(R.id.w_next, View.GONE);
            String[] qs = {"I", "II", "III", "IV"};
            int[] titles = {R.id.mq1_title, R.id.mq2_title, R.id.mq3_title, R.id.mq4_title};
            int[] lists = {R.id.mq1_list, R.id.mq2_list, R.id.mq3_list, R.id.mq4_list};
            int[] empties = {R.id.mq1_empty, R.id.mq2_empty, R.id.mq3_empty, R.id.mq4_empty};
            int[] colors = {0xFFE11D48, 0xFF059669, 0xFFD97706, 0xFF71717A};
            for (int i = 0; i < 4; i++) {
                rv.setTextViewText(titles[i], WidgetLogic.quadrantTitle(qs[i]));
                rv.setTextColor(titles[i], colors[i]);
                bindList(ctx, rv, id, kind, qs[i], lists[i], empties[i], tc, sub);
                rv.setTextColor(empties[i], sub);
                rv.setTextViewText(empties[i], emptyText(s, "なし"));
            }
        } else {
            String selected = s.selectedDate(id);
            String section;
            String title;
            boolean daily = "daily".equals(kind);
            if (daily) {
                section = "day";
                title = "デイリー  " + WidgetLogic.dayLabel(selected);
            } else if ("list".equals(kind)) {
                section = "all";
                title = "一覧";
            } else {
                section = quadrantOfKind(kind);
                title = WidgetLogic.quadrantTitle(section);
            }
            rv.setTextViewText(R.id.w_title, title);
            int vis = daily ? View.VISIBLE : View.GONE;
            rv.setViewVisibility(R.id.w_prev, vis);
            rv.setViewVisibility(R.id.w_today, vis);
            rv.setViewVisibility(R.id.w_next, vis);
            if (daily) {
                rv.setTextColor(R.id.w_prev, tc);
                rv.setTextColor(R.id.w_today, tc);
                rv.setTextColor(R.id.w_next, tc);
                rv.setViewVisibility(R.id.w_today, w < 150 ? View.GONE : View.VISIBLE);
                rv.setOnClickPendingIntent(R.id.w_prev, navIntent(ctx, id, -1));
                rv.setOnClickPendingIntent(R.id.w_today, navIntent(ctx, id, 0));
                rv.setOnClickPendingIntent(R.id.w_next, navIntent(ctx, id, 1));
            }
            bindList(ctx, rv, id, kind, section, R.id.w_list, R.id.w_empty, tc, sub);
            rv.setTextColor(R.id.w_empty, sub);
            rv.setTextViewText(R.id.w_empty, emptyText(s, daily ? "タスクはありません" : "なし"));
        }
        mgr.updateAppWidget(id, rv);
    }

    /** 一覧そのものがまだ 0 件のときは、領域が空なだけではないと分かる文言にする */
    private static String emptyText(WidgetStore s, String normal) {
        return s.snapshotCount() == 0 ? "データなし（アプリを開くと表示）" : normal;
    }

    private static void bindList(Context ctx, RemoteViews rv, int id, String kind, String section, int listId, int emptyId, int tc, int sub) {
        Intent svc = new Intent(ctx, WidgetListService.class);
        svc.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id);
        svc.putExtra(WidgetListService.EXTRA_KIND, kind);
        svc.putExtra(WidgetListService.EXTRA_SECTION, section);
        // 一覧が変わるたびに番号が変わる = リストの供給元を作り直させる（古いデータを持ったまま残らないように）
        svc.setData(Uri.parse("abcwidget://list/" + id + "/" + section + "/" + new WidgetStore(ctx).snapshotVersion()));
        rv.setRemoteAdapter(listId, svc);
        rv.setEmptyView(listId, emptyId);

        // 行の操作（達成状況の記号 = 完了⇄未達成、重要度・緊急度 = 変更画面、題名 = アプリで詳細を開く）
        Intent tpl = new Intent(ctx, WidgetActionActivity.class);
        tpl.setData(Uri.parse("abcwidget://act/" + id + "/" + section));
        tpl.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        rv.setPendingIntentTemplate(listId, PendingIntent.getActivity(ctx, id * 10 + 2 + sectionIndex(section), tpl, PendingIntent.FLAG_UPDATE_CURRENT | FLAG_MUTABLE));
    }

    private static int sectionIndex(String section) {
        switch (section) {
            case "I": return 1;
            case "II": return 2;
            case "III": return 3;
            case "IV": return 4;
            default: return 0;
        }
    }

    private static PendingIntent navIntent(Context ctx, int id, int delta) {
        Intent i = new Intent(ctx, DailyWidgetProvider.class);
        i.setAction(ACTION_NAV);
        i.putExtra(EXTRA_WID, id);
        i.putExtra(EXTRA_DELTA, delta);
        i.setData(Uri.parse("abcwidget://nav/" + id + "/" + delta));
        return PendingIntent.getBroadcast(ctx, id * 10 + 8 + (delta + 1) % 3, i, PendingIntent.FLAG_UPDATE_CURRENT | FLAG_IMMUTABLE);
    }

    private static final int[] LIST_VIEW_IDS = {R.id.w_list, R.id.mq1_list, R.id.mq2_list, R.id.mq3_list, R.id.mq4_list};

    /** すべてのウィジェット（7 種類・何個でも）を、同じ 1 つの一覧から更新する */
    static void refreshAll(Context ctx) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(ctx);
        java.util.List<Integer> all = new java.util.ArrayList<>();
        for (Class<?> p : PROVIDERS) {
            int[] ids = mgr.getAppWidgetIds(new ComponentName(ctx, p));
            if (ids == null) continue;
            String kind = kindOfProvider(p); // 種類は登録されたクラスから決める（情報が取れなくても取り違えない）
            for (int id : ids) {
                all.add(id);
                try {
                    update(ctx, mgr, id, kind);
                } catch (RuntimeException ignored) {
                    // 1 つのウィジェットで失敗しても、ほかのウィジェットの更新は続ける
                }
            }
        }
        if (all.isEmpty()) return;
        int[] arr = new int[all.size()];
        for (int i = 0; i < arr.length; i++) arr[i] = all.get(i);
        for (int viewId : LIST_VIEW_IDS) mgr.notifyAppWidgetViewDataChanged(arr, viewId);
    }

    static void refreshOne(Context ctx, int id) {
        refreshOne(ctx, id, kindOf(ctx, id));
    }

    static void refreshOne(Context ctx, int id, String kind) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(ctx);
        update(ctx, mgr, id, kind);
        for (int viewId : LIST_VIEW_IDS) mgr.notifyAppWidgetViewDataChanged(id, viewId);
    }

    static boolean hasAny(Context ctx) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(ctx);
        for (Class<?> p : PROVIDERS) {
            int[] ids = mgr.getAppWidgetIds(new ComponentName(ctx, p));
            if (ids != null && ids.length > 0) return true;
        }
        return false;
    }

}
