import { useEffect, useState } from 'react';
import {
  OPEN_PROMPT_INTERVALS, OpenPromptSettings as Settings, applyOpenPrompt, ensureNotificationPermission, isOpenPromptPlatform,
  loadOpenPrompt, openPromptSlots, saveOpenPrompt, sendOpenPromptTest, validateOpenPrompt,
} from '../lib/openPrompt';

/** 設定画面の「定期的にアプリを開く通知」（Android のみ） */
export function OpenPromptSettings() {
  const [s, setS] = useState<Settings>(() => loadOpenPrompt());
  const [msg, setMsg] = useState('');
  // 起動時に、保存してある設定をネイティブ側へ反映する（端末の再起動後・アプリの更新後も確実に）
  useEffect(() => {
    if (isOpenPromptPlatform()) void applyOpenPrompt(loadOpenPrompt());
  }, []);
  if (!isOpenPromptPlatform()) return null;

  const commit = (next: Settings) => {
    setS(next);
    saveOpenPrompt(next);
    void applyOpenPrompt(next);
  };
  const toggle = async (on: boolean) => {
    if (!on) {
      setMsg('');
      commit({ ...s, enabled: false });
      return;
    }
    const problem = validateOpenPrompt(s);
    if (problem) {
      setMsg(problem);
      return;
    }
    const ok = await ensureNotificationPermission();
    if (!ok) {
      setMsg('通知が許可されていません。端末の設定 → アプリ → ABC ToDo Planner → 通知 を許可にしてから、もう一度チェックを入れてください。');
      return;
    }
    setMsg('');
    commit({ ...s, enabled: true });
  };
  const change = (patch: Partial<Settings>) => {
    const next = { ...s, ...patch };
    const problem = validateOpenPrompt(next);
    setMsg(problem);
    setS(next);
    saveOpenPrompt(next);
    if (!problem) void applyOpenPrompt(next);
  };
  const test = async () => {
    const ok = await sendOpenPromptTest();
    setMsg(ok ? 'テスト通知を出しました。通知を押すと、デイリーが開きます。' : '通知を出せませんでした。通知の許可を確認してください。');
  };
  const slots = openPromptSlots(s);

  return (
    <div className="mb-6" id="settings-open-prompt">
      <h3 className="text-xs font-bold text-zinc-400 dark:text-zinc-500 mb-2.5 uppercase tracking-wider">定期的にアプリを開く通知</h3>
      <div className="p-4 bg-zinc-50 dark:bg-zinc-950 border border-zinc-150 dark:border-zinc-850 rounded-xl flex flex-col gap-3">
        <label className="flex items-start gap-3 cursor-pointer" htmlFor="chk-open-prompt">
          <input
            id="chk-open-prompt"
            type="checkbox"
            className="mt-1 w-5 h-5 flex-none accent-zinc-900 dark:accent-zinc-100"
            checked={s.enabled}
            onChange={(e) => void toggle(e.target.checked)}
          />
          <span>
            <span className="block text-[0.9375rem] font-bold text-zinc-800 dark:text-zinc-100">決めた時間帯に、アプリを開く通知を出す</span>
            <span className="block text-[0.8125rem] font-semibold text-zinc-500 dark:text-zinc-400 mt-0.5">
              開始時刻から終了時刻まで、決めた間隔ごとに「今日の未達成 N件」と上位のタスクを通知します。通知を押すと、アプリがデイリーを開きます。追加の権限は要りません（通知の許可だけ）。
            </span>
          </span>
        </label>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <label className="text-xs font-bold text-zinc-600 dark:text-zinc-300 flex items-center gap-1.5" htmlFor="open-prompt-start">
            開始
            <input
              id="open-prompt-start"
              type="time"
              value={s.start}
              onChange={(e) => change({ start: e.target.value })}
              className="px-2 py-1.5 text-sm bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg font-semibold"
            />
          </label>
          <label className="text-xs font-bold text-zinc-600 dark:text-zinc-300 flex items-center gap-1.5" htmlFor="open-prompt-end">
            終了
            <input
              id="open-prompt-end"
              type="time"
              value={s.end}
              onChange={(e) => change({ end: e.target.value })}
              className="px-2 py-1.5 text-sm bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg font-semibold"
            />
          </label>
          <label className="text-xs font-bold text-zinc-600 dark:text-zinc-300 flex items-center gap-1.5" htmlFor="open-prompt-interval">
            間隔
            <select
              id="open-prompt-interval"
              value={s.interval}
              onChange={(e) => change({ interval: parseInt(e.target.value, 10) })}
              className="px-2 py-1.5 text-sm bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg font-semibold"
            >
              {OPEN_PROMPT_INTERVALS.map((m) => (
                <option key={m} value={m}>{m % 60 === 0 ? `${m / 60}時間` : m > 60 ? `${Math.floor(m / 60)}時間${m % 60}分` : `${m}分`}</option>
              ))}
            </select>
          </label>
        </div>
        {slots.length > 0 && (
          <div className="text-[0.8125rem] font-semibold text-zinc-500 dark:text-zinc-400" id="open-prompt-slots">
            通知する時刻: {slots.join('、')}
          </div>
        )}
        <div>
          <button
            type="button"
            id="btn-open-prompt-test"
            onClick={() => void test()}
            className="px-3 py-2 rounded-xl text-xs font-bold border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200"
          >
            テスト通知を出す
          </button>
        </div>
        {msg && <div className="text-[0.8125rem] font-bold text-amber-700 dark:text-amber-400" id="open-prompt-msg">{msg}</div>}
        <ul className="text-[0.75rem] font-semibold text-zinc-500 dark:text-zinc-400 list-disc ml-5 space-y-0.5">
          <li>端末の電池の節約機能に合わせて、通知は予定の時刻から数分〜十数分ずれたり、遅れたりすることがあります（正確な時刻のアラームは使いません）。</li>
          <li>今日の未達成が 0 件のときは通知しません。ウィジェットの変更も件数に含みます。</li>
          <li>チェックを入れた直後に時間帯の中であれば、現在の枠の通知がすぐ（最大 15 分以内に）出ます。</li>
        </ul>
      </div>
    </div>
  );
}
