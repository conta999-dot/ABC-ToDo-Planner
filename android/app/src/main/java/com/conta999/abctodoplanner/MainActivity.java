package com.conta999.abctodoplanner;

import android.content.Intent;
import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(NativeGoogleAuthPlugin.class);
        registerPlugin(DeviceCalendarPlugin.class);
        registerPlugin(VoiceInputPlugin.class);
        registerPlugin(WidgetBridgePlugin.class);
        super.onCreate(savedInstanceState);
        rememberWidgetTask(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        rememberWidgetTask(intent);
    }

    /** ウィジェットの題名をタップして開いたとき、開くタスクの ID を覚える（アプリ側が起動後・再開後に受け取る） */
    private void rememberWidgetTask(Intent intent) {
        if (intent == null) return;
        String id = intent.getStringExtra("openTaskId");
        if (id != null && !id.isEmpty()) {
            new WidgetStore(this).setLaunchTask(id);
            intent.removeExtra("openTaskId");
        }
    }
}
