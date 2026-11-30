package com.conta999.abctodoplanner;

import android.app.Activity;
import android.content.Intent;
import android.speech.RecognizerIntent;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.ArrayList;

/**
 * 音声入力（v0.8.1〜）。端末標準の音声認識画面（RecognizerIntent）を使うだけのプラグイン。
 * - 無料・APIキー不要・追加の権限なし（マイクの権限は認識画面側が持っている）
 * - 認識した文字列だけを返す。ネットワーク通信はアプリからは行わない（認識は端末の Google 音声認識が行う）
 */
@CapacitorPlugin(name = "VoiceInput")
public class VoiceInputPlugin extends Plugin {

    private Intent buildIntent(String prompt, String language) {
        Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, language);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, language);
        intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3);
        if (prompt != null && !prompt.isEmpty()) intent.putExtra(RecognizerIntent.EXTRA_PROMPT, prompt);
        return intent;
    }

    /** 音声認識画面を開ける端末か（無ければアプリ側でマイクのボタンを隠す） */
    @PluginMethod
    public void isAvailable(PluginCall call) {
        boolean ok;
        try {
            ok = buildIntent("", "ja-JP").resolveActivity(getContext().getPackageManager()) != null;
        } catch (Exception e) {
            ok = false;
        }
        JSObject ret = new JSObject();
        ret.put("available", ok);
        call.resolve(ret);
    }

    /** 話した内容を認識して候補（最大3件）を返す。キャンセル・聞き取れなかったときは reject（code: CANCELED / NO_MATCH） */
    @PluginMethod
    public void listen(PluginCall call) {
        String prompt = call.getString("prompt", "");
        String language = call.getString("language", "ja-JP");
        Intent intent = buildIntent(prompt, language);
        if (intent.resolveActivity(getContext().getPackageManager()) == null) {
            call.reject("音声認識を使えない端末です", "UNAVAILABLE");
            return;
        }
        try {
            startActivityForResult(call, intent, "listenResult");
        } catch (Exception e) {
            call.reject("音声認識を開始できませんでした: " + e.getMessage(), "FAILED", e);
        }
    }

    @ActivityCallback
    private void listenResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null) {
            call.reject("キャンセルされました", "CANCELED");
            return;
        }
        ArrayList<String> list = result.getData().getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
        if (list == null || list.isEmpty()) {
            call.reject("聞き取れませんでした", "NO_MATCH");
            return;
        }
        JSArray matches = new JSArray();
        for (String s : list) matches.put(s);
        JSObject ret = new JSObject();
        ret.put("matches", matches);
        call.resolve(ret);
    }
}
