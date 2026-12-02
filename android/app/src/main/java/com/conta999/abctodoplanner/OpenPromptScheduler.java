package com.conta999.abctodoplanner;

import android.content.Context;

import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;

import java.util.concurrent.TimeUnit;

/** 設定に合わせて WorkManager の定期実行を入れる／止める（再起動後も WorkManager が自動で復元する） */
final class OpenPromptScheduler {
    private OpenPromptScheduler() {}

    static final String WORK_NAME = "abc_open_prompt";

    static void apply(Context ctx) {
        WorkManager wm = WorkManager.getInstance(ctx.getApplicationContext());
        if (new OpenPromptStore(ctx).enabled()) {
            PeriodicWorkRequest req = new PeriodicWorkRequest.Builder(OpenPromptWorker.class, 15, TimeUnit.MINUTES, 5, TimeUnit.MINUTES).build();
            wm.enqueueUniquePeriodicWork(WORK_NAME, ExistingPeriodicWorkPolicy.UPDATE, req);
        } else {
            wm.cancelUniqueWork(WORK_NAME);
        }
    }
}
