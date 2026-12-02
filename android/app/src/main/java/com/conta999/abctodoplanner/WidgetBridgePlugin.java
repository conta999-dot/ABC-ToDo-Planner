package com.conta999.abctodoplanner;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.os.Build;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.List;

/**
 * ホーム画面ウィジェットとアプリ本体の橋渡し（v0.9.0〜）。すべて端末内で完結（サーバー・API・追加権限なし）。
 *  saveSnapshot: アプリのタスク一覧をウィジェット用に書き出す
 *  getPendingEdits / ackEdits: ウィジェットで行った変更（達成状況・重要度・緊急度）を受け取り、反映したら消す
 *  consumeLaunchTask: ウィジェットの題名をタップして開いたとき、開くタスクの ID
 *  pin: ウィジェットを追加する（ホーム画面に追加の確認が出る。非対応のホームアプリでは手動で追加）
 */
@CapacitorPlugin(name = "WidgetBridge")
public class WidgetBridgePlugin extends Plugin {

    @PluginMethod
    public void saveSnapshot(PluginCall call) {
        String json = call.getString("json", "");
        Boolean definitive = call.getBoolean("definitive", false);
        boolean accepted = new WidgetStore(getContext()).saveSnapshot(json, definitive != null && definitive);
        // 受け入れなかったとき（空の一覧など）も、全ウィジェットは最後の正常な一覧で描き直す
        WidgetRenderer.refreshAll(getContext());
        JSObject ret = new JSObject();
        ret.put("accepted", accepted);
        call.resolve(ret);
    }

    @PluginMethod
    public void getPendingEdits(PluginCall call) {
        List<WidgetLogic.Edit> edits = new WidgetStore(getContext()).loadEdits();
        JSArray arr = new JSArray();
        long maxAt = 0;
        for (WidgetLogic.Edit e : edits) {
            JSObject o = new JSObject();
            o.put("taskId", e.taskId);
            if (e.status != null) o.put("status", e.status);
            if (e.hasPrio) {
                o.put("priorityLetter", e.letter);
                if (e.number >= 0) o.put("priorityNumber", e.number); else o.put("priorityNumber", JSObject.NULL);
            }
            o.put("at", e.at);
            arr.put(o);
            if (e.at > maxAt) maxAt = e.at;
        }
        JSObject ret = new JSObject();
        ret.put("edits", arr);
        ret.put("upTo", maxAt);
        call.resolve(ret);
    }

    @PluginMethod
    public void ackEdits(PluginCall call) {
        Double upTo = call.getDouble("upTo", 0.0);
        new WidgetStore(getContext()).ackEdits(upTo == null ? 0L : upTo.longValue());
        WidgetRenderer.refreshAll(getContext());
        call.resolve();
    }

    @PluginMethod
    public void consumeLaunchTask(PluginCall call) {
        JSObject ret = new JSObject();
        WidgetStore st = new WidgetStore(getContext());
        ret.put("taskId", st.consumeLaunchTask());
        ret.put("view", st.consumeLaunchView());
        call.resolve(ret);
    }

    @PluginMethod
    public void pin(PluginCall call) {
        String kind = call.getString("kind", "list");
        Class<?> cls;
        switch (kind) {
            case "daily": cls = DailyWidgetProvider.class; break;
            case "matrix_all": cls = MatrixWidgetProvider.class; break;
            case "q1": cls = Quadrant1WidgetProvider.class; break;
            case "q2": cls = Quadrant2WidgetProvider.class; break;
            case "q3": cls = Quadrant3WidgetProvider.class; break;
            case "q4": cls = Quadrant4WidgetProvider.class; break;
            default: cls = ListWidgetProvider.class;
        }
        JSObject ret = new JSObject();
        boolean ok = false;
        try {
            AppWidgetManager m = AppWidgetManager.getInstance(getContext());
            if (Build.VERSION.SDK_INT >= 26 && m.isRequestPinAppWidgetSupported()) {
                ok = m.requestPinAppWidget(new ComponentName(getContext(), cls), null, null);
            }
        } catch (Exception ignored) {
        }
        ret.put("requested", ok);
        call.resolve(ret);
    }

    @PluginMethod
    public void hasWidgets(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("any", WidgetRenderer.hasAny(getContext()));
        call.resolve(ret);
    }

    /** 設定画面の診断表示用: 入っているアプリの版・ウィジェット登録数・追加ボタンが使えるか */
    @PluginMethod
    public void diagnose(PluginCall call) {
        JSObject ret = new JSObject();
        try {
            PackageInfo pi = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0);
            ret.put("versionName", pi.versionName);
            ret.put("versionCode", Build.VERSION.SDK_INT >= 28 ? pi.getLongVersionCode() : pi.versionCode);
        } catch (Exception e) {
            ret.put("versionName", "?");
            ret.put("versionCode", -1);
        }
        ret.put("sdk", Build.VERSION.SDK_INT);
        int registered = -1;
        boolean pin = false;
        try {
            AppWidgetManager m = AppWidgetManager.getInstance(getContext());
            if (Build.VERSION.SDK_INT >= 26) {
                pin = m.isRequestPinAppWidgetSupported();
                registered = m.getInstalledProvidersForPackage(getContext().getPackageName(), null).size();
            }
        } catch (Exception ignored) {
        }
        ret.put("registeredProviders", registered);
        ret.put("pinSupported", pin);
        Class<?>[] all = {DailyWidgetProvider.class, MatrixWidgetProvider.class, Quadrant1WidgetProvider.class,
                Quadrant2WidgetProvider.class, Quadrant3WidgetProvider.class, Quadrant4WidgetProvider.class, ListWidgetProvider.class};
        int enabled = 0;
        for (Class<?> c : all) {
            try {
                int st = getContext().getPackageManager().getComponentEnabledSetting(new ComponentName(getContext(), c));
                if (st != PackageManager.COMPONENT_ENABLED_STATE_DISABLED && st != PackageManager.COMPONENT_ENABLED_STATE_DISABLED_USER) enabled++;
            } catch (Exception ignored) {
            }
        }
        ret.put("enabledReceivers", enabled);
        WidgetStore store = new WidgetStore(getContext());
        ret.put("snapshotCount", store.snapshotCount());
        ret.put("snapshotAt", store.snapshotAt());
        ret.put("pendingEdits", store.loadEdits().size());
        // 各ウィジェットに「いま出る件数」（同じ一覧から同じ規則で数える）
        java.util.List<WidgetLogic.WTask> tasksAll = store.loadTasks(true);
        String today = WidgetLogic.today();
        StringBuilder vis = new StringBuilder();
        vis.append("一覧 ").append(WidgetLogic.select(tasksAll, "list", "all", today, today, false).size());
        String[] qs = {"I", "II", "III", "IV"};
        for (String q : qs) vis.append(" / ").append(q).append(" ").append(WidgetLogic.select(tasksAll, "matrix_all", q, today, today, false).size());
        vis.append(" / 今日 ").append(WidgetLogic.select(tasksAll, "daily", "day", today, today, true).size());
        ret.put("visible", vis.toString());
        ret.put("totalReceivers", all.length);
        call.resolve(ret);
    }
}
