package com.conta999.abctodoplanner;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;

/** 7 種類のウィジェットの共通の動作。種類ごとの違いはクラス名（WidgetRenderer.kindOf）で判別する */
public abstract class TaskWidgetProviderBase extends AppWidgetProvider {
    @Override
    public void onUpdate(Context context, AppWidgetManager mgr, int[] ids) {
        for (int id : ids) WidgetRenderer.update(context, mgr, id);
        mgr.notifyAppWidgetViewDataChanged(ids, R.id.w_list);
        mgr.notifyAppWidgetViewDataChanged(ids, R.id.mq1_list);
        mgr.notifyAppWidgetViewDataChanged(ids, R.id.mq2_list);
        mgr.notifyAppWidgetViewDataChanged(ids, R.id.mq3_list);
        mgr.notifyAppWidgetViewDataChanged(ids, R.id.mq4_list);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        if (WidgetRenderer.ACTION_NAV.equals(intent.getAction())) {
            int id = intent.getIntExtra(WidgetRenderer.EXTRA_WID, AppWidgetManager.INVALID_APPWIDGET_ID);
            int delta = intent.getIntExtra(WidgetRenderer.EXTRA_DELTA, 0);
            if (id != AppWidgetManager.INVALID_APPWIDGET_ID) {
                new WidgetStore(context).shiftDate(id, delta);
                WidgetRenderer.refreshOne(context, id);
            }
            return;
        }
        super.onReceive(context, intent);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager mgr, int id, Bundle newOptions) {
        // 長押ししてドラッグしたあとの大きさ（dp）。小さいときは簡易表示にする
        int w = newOptions.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 250);
        int h = newOptions.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 180);
        new WidgetStore(context).saveSize(id, w, h);
        WidgetRenderer.refreshOne(context, id);
        super.onAppWidgetOptionsChanged(context, mgr, id, newOptions);
    }

    @Override
    public void onDeleted(Context context, int[] ids) {
        WidgetStore s = new WidgetStore(context);
        for (int id : ids) s.clearWidget(id);
        super.onDeleted(context, ids);
    }
}
