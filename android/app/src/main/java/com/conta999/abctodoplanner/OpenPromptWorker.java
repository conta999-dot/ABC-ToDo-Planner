package com.conta999.abctodoplanner;

import android.content.Context;

import androidx.annotation.NonNull;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

import java.util.Calendar;

/** 15 分ごとに起きて、通知すべき枠があれば「アプリを開く通知」を出す（WorkManager。正確な時刻のアラームは使わない） */
public class OpenPromptWorker extends Worker {
    public OpenPromptWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    @NonNull
    @Override
    public Result doWork() {
        Context ctx = getApplicationContext();
        OpenPromptStore s = new OpenPromptStore(ctx);
        if (!s.enabled()) return Result.success();
        Calendar now = Calendar.getInstance();
        int nowMin = now.get(Calendar.HOUR_OF_DAY) * 60 + now.get(Calendar.MINUTE);
        int slot = OpenPromptLogic.currentSlot(nowMin, s.startMin(), s.endMin(), s.intervalMin());
        if (slot < 0) return Result.success();
        String key = OpenPromptLogic.slotKey(WidgetLogic.today(), slot);
        if (key.equals(s.lastKey())) return Result.success();
        if (OpenPromptNotifier.post(ctx, false)) s.setLastKey(key);
        return Result.success();
    }
}
