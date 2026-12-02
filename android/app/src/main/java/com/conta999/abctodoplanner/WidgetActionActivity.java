package com.conta999.abctodoplanner;

import android.app.Activity;
import android.app.AlertDialog;
import android.appwidget.AppWidgetManager;
import android.content.DialogInterface;
import android.content.Intent;
import android.os.Bundle;
import android.view.Gravity;
import android.view.ViewGroup;
import android.widget.ArrayAdapter;
import android.widget.LinearLayout;
import android.widget.Spinner;
import android.widget.TextView;

import java.util.ArrayList;
import java.util.List;

/**
 * ウィジェットの行をタップしたときの動作（画面は出さずに処理して閉じる。変更画面だけ小さなダイアログを出す）。
 *  toggle = 達成状況を 完了 ⇄ 未達成
 *  edit   = 達成状況・重要度・緊急度の変更ダイアログ（この 3 つだけ変更できる）
 *  open   = アプリを開いて、そのタスクの詳細を表示
 * 変更は端末内に保存し、アプリを開いたときに本体（クラウド含む）へ反映する。
 */
public class WidgetActionActivity extends Activity {
    static final String EXTRA_ACT = "act";
    static final String EXTRA_TASK = "task";

    private static final String[] STATUS_KEYS = {"pending", "in_progress", "completed", "postponed", "delegated"};
    private static final String[] STATUS_LABELS = {"未達成", "・ 進行中", "✓ 完了", "→ 先送り", "○ 委任"};

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        Intent in = getIntent();
        String act = in.getStringExtra(EXTRA_ACT);
        String taskId = in.getStringExtra(EXTRA_TASK);
        if (act == null || taskId == null) {
            finish();
            return;
        }
        WidgetStore store = new WidgetStore(this);
        if ("open".equals(act)) {
            store.setLaunchTask(taskId);
            Intent open = new Intent(this, MainActivity.class);
            open.setAction(Intent.ACTION_MAIN);
            open.addCategory(Intent.CATEGORY_LAUNCHER);
            open.putExtra("openTaskId", taskId);
            open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            startActivity(open);
            finish();
            return;
        }
        WidgetLogic.WTask target = null;
        for (WidgetLogic.WTask t : store.loadTasks(true)) if (t.id.equals(taskId)) target = t;
        if (target == null) {
            finish();
            return;
        }
        if ("toggle".equals(act)) {
            WidgetLogic.Edit e = new WidgetLogic.Edit();
            e.taskId = taskId;
            e.status = WidgetLogic.toggleStatus(target.status);
            store.addEdit(e);
            WidgetRenderer.refreshAll(this);
            finish();
            overridePendingTransition(0, 0);
            return;
        }
        showEditDialog(store, target);
    }

    private void showEditDialog(final WidgetStore store, final WidgetLogic.WTask t) {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        int pad = (int) (20 * getResources().getDisplayMetrics().density);
        box.setPadding(pad, pad / 2, pad, 0);

        final Spinner status = addRow(box, "達成状況", STATUS_LABELS);
        int si = 0;
        for (int i = 0; i < STATUS_KEYS.length; i++) if (STATUS_KEYS[i].equals(t.status)) si = i;
        status.setSelection(si);

        final String[] letters = {"（なし）", "A（重要）", "B", "C"};
        final Spinner letter = addRow(box, "重要度", letters);
        letter.setSelection("A".equals(t.letter) ? 1 : "B".equals(t.letter) ? 2 : "C".equals(t.letter) ? 3 : 0);

        int max = Math.max(20, t.number);
        List<String> nums = new ArrayList<>();
        nums.add("（なし）");
        for (int i = 1; i <= max; i++) nums.add(String.valueOf(i));
        final Spinner number = addRow(box, "緊急度", nums.toArray(new String[0]));
        number.setSelection(t.number < 0 ? 0 : Math.min(t.number, nums.size() - 1));

        final String origStatus = t.status;
        final String origLetter = t.letter;
        final int origNumber = t.number;
        AlertDialog.Builder b = new AlertDialog.Builder(this, android.R.style.Theme_DeviceDefault_Light_Dialog_Alert);
        b.setTitle(t.title.isEmpty() ? "タスク" : t.title);
        b.setView(box);
        b.setPositiveButton("保存", new DialogInterface.OnClickListener() {
            @Override
            public void onClick(DialogInterface d, int w) {
                WidgetLogic.Edit e = new WidgetLogic.Edit();
                e.taskId = t.id;
                String ns = STATUS_KEYS[status.getSelectedItemPosition()];
                if (!ns.equals(origStatus)) e.status = ns;
                int li = letter.getSelectedItemPosition();
                String nl = li == 1 ? "A" : li == 2 ? "B" : li == 3 ? "C" : "";
                int ni = number.getSelectedItemPosition() - 1;
                if (!nl.equals(origLetter) || ni != origNumber) {
                    e.hasPrio = true;
                    e.letter = nl;
                    e.number = ni;
                }
                if (e.status != null || e.hasPrio) {
                    store.addEdit(e);
                    WidgetRenderer.refreshAll(WidgetActionActivity.this);
                }
            }
        });
        b.setNegativeButton("キャンセル", null);
        AlertDialog dlg = b.create();
        dlg.setOnDismissListener(new DialogInterface.OnDismissListener() {
            @Override
            public void onDismiss(DialogInterface dialog) {
                finish();
                overridePendingTransition(0, 0);
            }
        });
        dlg.show();
    }

    private Spinner addRow(LinearLayout box, String label, String[] items) {
        TextView tv = new TextView(this);
        tv.setText(label);
        tv.setTextSize(13);
        tv.setGravity(Gravity.START);
        box.addView(tv, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        Spinner sp = new Spinner(this);
        sp.setAdapter(new ArrayAdapter<>(this, android.R.layout.simple_spinner_dropdown_item, items));
        box.addView(sp, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        return sp;
    }
}
