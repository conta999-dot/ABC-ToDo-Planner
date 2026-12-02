package com.conta999.abctodoplanner;

import android.app.Activity;
import android.appwidget.AppWidgetManager;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.text.Editable;
import android.text.TextWatcher;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.RadioButton;
import android.widget.RadioGroup;
import android.widget.ScrollView;
import android.widget.SeekBar;
import android.widget.TextView;

/** ウィジェットの設定（背景色と透過度ほか）。ウィジェットを置くとき、およびウィジェットの歯車ボタンから開く */
public class WidgetConfigActivity extends Activity {
    private static final int[] PRESETS = {
            0xFFFFFF, 0xF4F4F5, 0xFEF3C7, 0xDCFCE7, 0xDBEAFE, 0xFCE7F3,
            0x27272A, 0x000000, 0x1E3A8A, 0x064E3B, 0x7F1D1D, 0x4C1D95,
    };

    private int widgetId = AppWidgetManager.INVALID_APPWIDGET_ID;
    private int bg = WidgetStore.DEFAULT_BG;
    private int alphaPct = WidgetStore.DEFAULT_ALPHA;
    private TextView preview;
    private EditText hex;
    private SeekBar seek;
    private TextView alphaLabel;
    private boolean updatingHex = false;

    private int dp(int v) {
        return (int) (v * getResources().getDisplayMetrics().density);
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setResult(RESULT_CANCELED);
        widgetId = getIntent().getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID);
        if (widgetId == AppWidgetManager.INVALID_APPWIDGET_ID) {
            finish();
            return;
        }
        final WidgetStore store = new WidgetStore(this);
        final String kind = WidgetRenderer.kindOf(this, widgetId);
        bg = store.bgColor(widgetId);
        alphaPct = store.alphaPercent(widgetId);

        LinearLayout root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(dp(20), dp(16), dp(20), dp(16));

        TextView head = new TextView(this);
        head.setText("ウィジェットの設定");
        head.setTextSize(20);
        head.setTypeface(null, android.graphics.Typeface.BOLD);
        root.addView(head);

        preview = new TextView(this);
        preview.setGravity(Gravity.CENTER);
        preview.setText("プレビュー  ✓ A1 企画書を提出");
        preview.setTextSize(15);
        android.widget.FrameLayout frame = new android.widget.FrameLayout(this);
        frame.setBackgroundColor(0xFFB0B7C3);
        frame.addView(preview, new android.widget.FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(64)));
        LinearLayout.LayoutParams pl = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(64));
        pl.topMargin = dp(12);
        root.addView(frame, pl);

        root.addView(label("背景色"));
        LinearLayout grid = new LinearLayout(this);
        grid.setOrientation(LinearLayout.VERTICAL);
        for (int r = 0; r < 2; r++) {
            LinearLayout row = new LinearLayout(this);
            for (int c = 0; c < 6; c++) {
                final int color = PRESETS[r * 6 + c];
                View sw = new View(this);
                GradientDrawable gd = new GradientDrawable();
                gd.setColor(0xFF000000 | color);
                gd.setCornerRadius(dp(8));
                gd.setStroke(dp(1), 0xFF9CA3AF);
                sw.setBackground(gd);
                sw.setContentDescription("背景色 #" + String.format("%06X", color));
                sw.setOnClickListener(new View.OnClickListener() {
                    @Override public void onClick(View v) { bg = color; setHex(); refresh(); }
                });
                LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, dp(40), 1f);
                lp.setMargins(dp(3), dp(3), dp(3), dp(3));
                row.addView(sw, lp);
            }
            grid.addView(row);
        }
        root.addView(grid);

        root.addView(label("色コード（例: FFFFFF）"));
        hex = new EditText(this);
        hex.setSingleLine(true);
        hex.setHint("RRGGBB");
        hex.setFilters(new android.text.InputFilter[]{new android.text.InputFilter.LengthFilter(7)});
        setHex();
        hex.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int a, int b, int c) {}
            @Override public void onTextChanged(CharSequence s, int a, int b, int c) {}
            @Override public void afterTextChanged(Editable e) {
                if (updatingHex) return;
                String t = e.toString().trim().replace("#", "");
                if (t.length() == 6) {
                    try { bg = Integer.parseInt(t, 16) & 0xFFFFFF; refresh(); } catch (NumberFormatException ignored) {}
                }
            }
        });
        root.addView(hex);

        alphaLabel = label("");
        root.addView(alphaLabel);
        seek = new SeekBar(this);
        seek.setMax(100);
        seek.setProgress(alphaPct);
        seek.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            @Override public void onProgressChanged(SeekBar s, int p, boolean fromUser) { alphaPct = p; refresh(); }
            @Override public void onStartTrackingTouch(SeekBar s) {}
            @Override public void onStopTrackingTouch(SeekBar s) {}
        });
        root.addView(seek);

        root.addView(label("文字色"));
        final RadioGroup rg = new RadioGroup(this);
        rg.setOrientation(RadioGroup.HORIZONTAL);
        String[] names = {"自動", "白", "黒"};
        for (int i = 0; i < 3; i++) {
            RadioButton rb = new RadioButton(this);
            rb.setText(names[i]);
            rb.setId(1000 + i);
            rg.addView(rb);
        }
        rg.check(1000 + store.textMode(widgetId));
        rg.setOnCheckedChangeListener(new RadioGroup.OnCheckedChangeListener() {
            @Override public void onCheckedChanged(RadioGroup g, int id) { refresh(); }
        });
        root.addView(rg);

        final CheckBox done = new CheckBox(this);
        done.setText("完了したタスクも表示する");
        done.setChecked(store.showCompleted(widgetId, kind));
        root.addView(done);

        Button save = new Button(this);
        save.setText("保存");
        save.setOnClickListener(new View.OnClickListener() {
            @Override
            public void onClick(View v) {
                int mode = Math.max(0, rg.getCheckedRadioButtonId() - 1000);
                store.saveStyle(widgetId, bg, alphaPct, mode, done.isChecked() ? 1 : 0);
                WidgetRenderer.refreshOne(WidgetConfigActivity.this, widgetId);
                Intent result = new Intent();
                result.putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widgetId);
                setResult(RESULT_OK, result);
                finish();
            }
        });
        LinearLayout.LayoutParams sl = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        sl.topMargin = dp(12);
        root.addView(save, sl);

        ScrollView sv = new ScrollView(this);
        sv.addView(root);
        setContentView(sv);
        refresh();
    }

    private TextView label(String t) {
        TextView tv = new TextView(this);
        tv.setText(t);
        tv.setTextSize(13);
        tv.setPadding(0, dp(12), 0, dp(2));
        return tv;
    }

    private void setHex() {
        updatingHex = true;
        hex.setText(String.format("%06X", bg));
        updatingHex = false;
    }

    private void refresh() {
        // プレビュー: 市松模様の代わりに薄い灰色の下地の上に、透過度を反映した色を重ねる
        int a = Math.round(alphaPct * 255f / 100f);
        preview.setBackgroundColor((a << 24) | bg);
        preview.setTextColor(WidgetLogic.preferLightText(bg) ? Color.WHITE : Color.rgb(24, 24, 27));
        alphaLabel.setText("透過度（不透明度 " + alphaPct + "%）　0% = 完全に透明");
    }
}
