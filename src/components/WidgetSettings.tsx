import { useEffect, useState } from 'react';
import { LayoutGrid } from 'lucide-react';
import { WidgetDiagnosis, WidgetKind, diagnoseWidgets, isWidgetPlatform, pinWidget } from '../lib/widgetBridge';

const KINDS: { kind: WidgetKind; label: string; note: string }[] = [
  { kind: 'daily', label: 'デイリー', note: '日ごとのタスク（‹ › で日付移動）' },
  { kind: 'matrix_all', label: '4つの領域（まとめ）', note: '4つの領域を 2×2 で' },
  { kind: 'q1', label: '第Ⅰ領域（必須）', note: '重要かつ緊急' },
  { kind: 'q2', label: '第Ⅱ領域（自己）', note: '重要だが緊急ではない' },
  { kind: 'q3', label: '第Ⅲ領域（錯覚）', note: '重要ではないが緊急' },
  { kind: 'q4', label: '第Ⅳ領域（無駄）', note: '重要でも緊急でもない' },
  { kind: 'list', label: '一覧', note: '日付の新しい順' },
];

/** 設定画面の「ホーム画面ウィジェット」（Android のみ） */
export function WidgetSettings() {
  const [msg, setMsg] = useState('');
  const [diag, setDiag] = useState<WidgetDiagnosis | null | undefined>(undefined);
  const native = isWidgetPlatform();
  useEffect(() => {
    if (!native) return;
    let alive = true;
    void diagnoseWidgets().then((d) => {
      if (alive) setDiag(d);
    });
    return () => {
      alive = false;
    };
  }, [native]);
  if (!native) {
    // Web / ブラウザ / PWA では追加できない。「出ない」ことに気づけるよう、理由を表示する
    return (
      <div className="mb-6" id="settings-widgets">
        <h3 className="text-xs font-bold text-zinc-400 dark:text-zinc-500 mb-2.5 uppercase tracking-wider">ホーム画面ウィジェット</h3>
        <div className="p-4 bg-zinc-50 dark:bg-zinc-950 border border-zinc-150 dark:border-zinc-850 rounded-xl text-[0.8125rem] font-semibold text-zinc-500 dark:text-zinc-400" id="widget-web-note">
          ウィジェットは Android アプリ版（APK）だけの機能です。いま開いているのは Web 版（ブラウザ／ホーム画面に追加した Web アプリ）なので、追加ボタンは出ません。
          GitHub の「最新版 APK」を入れたアプリでこの画面を開いてください。
        </div>
      </div>
    );
  }
  const add = async (kind: WidgetKind) => {
    const ok = await pinWidget(kind);
    setMsg(ok ? 'ホーム画面に追加する確認が出ます。「追加」を押してください。' : 'このホームアプリでは、ここから追加できません。ホーム画面の空いた所を長押し →「ウィジェット」→「ABC ToDo Planner」から追加してください。');
  };
  return (
    <div className="mb-6" id="settings-widgets">
      <h3 className="text-xs font-bold text-zinc-400 dark:text-zinc-500 mb-2.5 uppercase tracking-wider">ホーム画面ウィジェット</h3>
      <div className="p-4 bg-zinc-50 dark:bg-zinc-950 border border-zinc-150 dark:border-zinc-850 rounded-xl flex flex-col gap-3">
        <div className="text-[0.8125rem] font-semibold text-zinc-500 dark:text-zinc-400">
          ホーム画面にタスクを表示できます。追加したいウィジェットのボタンを押してください（権限・登録は不要です）。
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {KINDS.map((k) => (
            <button
              key={k.kind}
              type="button"
              id={`btn-widget-${k.kind}`}
              onClick={() => void add(k.kind)}
              className="px-3 py-2 rounded-xl text-left border border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-100 flex items-center gap-2"
            >
              <LayoutGrid className="w-4 h-4 flex-none" />
              <span>
                <span className="block text-xs font-bold">{k.label}</span>
                <span className="block text-[0.75rem] font-semibold text-zinc-500 dark:text-zinc-400">{k.note}</span>
              </span>
            </button>
          ))}
        </div>
        <div className="text-[0.75rem] font-semibold text-zinc-500 dark:text-zinc-400" id="widget-diagnosis">
          {diag === undefined
            ? '診断中…'
            : diag === null
              ? '診断：このアプリの版にはウィジェット機能が入っていません（古い版が入っています）。最新版の APK を上書きインストールしてください。'
              : `診断：アプリ ${diag.versionName}（versionCode ${diag.versionCode}）／ウィジェット登録 ${diag.registeredProviders < 0 ? '確認不可' : `${diag.registeredProviders} 種類`}（正常は ${diag.totalReceivers}）／有効 ${diag.enabledReceivers}／追加ボタン ${diag.pinSupported ? '使えます' : 'このホームアプリでは使えません（長押しで追加）'}${diag.snapshotCount === undefined ? '' : `／ウィジェット用の一覧 ${diag.snapshotCount} 件・反映待ちの変更 ${diag.pendingEdits ?? 0} 件／いま出る件数 ${diag.visible ?? ''}`}`}
        </div>
        {msg && <div className="text-[0.8125rem] font-bold text-emerald-700 dark:text-emerald-400" id="widget-pin-msg">{msg}</div>}
        <ul className="text-[0.75rem] font-semibold text-zinc-500 dark:text-zinc-400 list-disc ml-5 space-y-0.5">
          <li>記号のボックス（✓ → ○ ・）を押すと、完了 ⇄ 未達成を切り替えます。</li>
          <li>重要度・緊急度（A1 など）を押すと、達成状況・重要度・緊急度だけを変更できます。</li>
          <li>題名を押すと、アプリでそのタスクの詳細を開きます。</li>
          <li>ウィジェット右上の歯車で、背景色・透過度・文字色を変えられます。ウィジェットを長押しして、四辺をドラッグすると大きさを変えられます。</li>
          <li>ウィジェットでの変更は、アプリを開いたときにクラウドを含む本体へ反映します（それまでウィジェットには反映済みの表示になります）。</li>
        </ul>
      </div>
    </div>
  );
}
