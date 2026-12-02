package com.conta999.abctodoplanner;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;

import java.util.ArrayList;
import java.util.List;

/** 「アプリを開く通知」を出す（通知権限だけを使う。アラーム・常駐・全画面表示は使わない） */
final class OpenPromptNotifier {
    private OpenPromptNotifier() {}

    static final String CHANNEL_ID = "abc_open_prompt";
    static final int NOTIFICATION_ID = 7300;

    /** 今日の未達成タスク（デイリーと同じ規則: 今日の分＋期限切れの繰り越し。完了・削除は除く） */
    static List<WidgetLogic.WTask> openTasksToday(Context ctx) {
        WidgetStore store = new WidgetStore(ctx);
        String today = WidgetLogic.today();
        List<WidgetLogic.WTask> day = WidgetLogic.select(store.loadTasks(true), "daily", "day", today, today, false);
        List<WidgetLogic.WTask> out = new ArrayList<>();
        for (WidgetLogic.WTask t : day) if (!"completed".equals(t.status)) out.add(t);
        return out;
    }

    /** 通知を出す。出せたら true（通知が許可されていない・未達成が 0 件・タスクの一覧がまだ無いときは false） */
    static boolean post(Context ctx, boolean force) {
        WidgetStore store = new WidgetStore(ctx);
        if (!store.hasSnapshot()) return false;
        List<WidgetLogic.WTask> open = openTasksToday(ctx);
        if (open.isEmpty() && !force) return false;
        NotificationManagerCompat nm = NotificationManagerCompat.from(ctx);
        if (!nm.areNotificationsEnabled()) return false;
        ensureChannel(ctx);

        Intent intent = new Intent(ctx, MainActivity.class);
        intent.setAction(Intent.ACTION_MAIN);
        intent.addCategory(Intent.CATEGORY_LAUNCHER);
        intent.putExtra("openView", "daily");
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 23 ? PendingIntent.FLAG_IMMUTABLE : 0);
        PendingIntent pi = PendingIntent.getActivity(ctx, NOTIFICATION_ID, intent, flags);

        String title = open.isEmpty() ? "今日の未達成はありません" : OpenPromptLogic.title(open.size());
        String body = open.isEmpty() ? "タップしてデイリーを開く" : OpenPromptLogic.body(open, 6);
        String first = open.isEmpty() ? body : OpenPromptLogic.body(open, 3).replace('\n', ' ');
        NotificationCompat.Builder b = new NotificationCompat.Builder(ctx, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_stat_open_prompt)
                .setContentTitle(title)
                .setContentText(first)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                .setContentIntent(pi)
                .setAutoCancel(true)
                .setOnlyAlertOnce(true)
                .setCategory(NotificationCompat.CATEGORY_REMINDER)
                .setPriority(NotificationCompat.PRIORITY_DEFAULT);
        try {
            nm.notify(NOTIFICATION_ID, b.build());
            return true;
        } catch (SecurityException e) {
            return false;
        }
    }

    private static void ensureChannel(Context ctx) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager m = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
        if (m == null || m.getNotificationChannel(CHANNEL_ID) != null) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL_ID, "アプリを開く通知（定期）", NotificationManager.IMPORTANCE_DEFAULT);
        ch.setDescription("設定した時間帯に、今日の未達成タスクを知らせます。押すとデイリーを開きます");
        m.createNotificationChannel(ch);
    }
}
