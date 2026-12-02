import React, { useEffect } from 'react';
import { CalendarCheck as CalendarSyncIcon, RefreshCw } from 'lucide-react';
import { CalendarSyncApi } from '../lib/useCalendarSync';
import { CAL_SYNC_CALENDAR_NAME } from '../lib/calSync';
import { accountTypeLabel } from '../lib/calendar';

const WEB_URL = 'https://conta999-dot.github.io/ABC-ToDo-Planner/';

const fmt = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('ja-JP');
};

/** 画面右上の同期ボタン（同期オンのときだけ表示） */
export function CalendarSyncHeaderButton({ api }: { api: CalendarSyncApi }) {
  if (!api.available || !api.settings.enabled) return null;
  return (
    <button
      type="button"
      onClick={() => void api.runSync('manual')}
      disabled={api.syncing}
      className="w-11 h-11 flex-none rounded-full border border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 flex items-center justify-center hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-70"
      title="カレンダーと今すぐ同期"
      aria-label="カレンダーと今すぐ同期"
      id="btn-header-calsync"
    >
      <RefreshCw className={`w-5 h-5 ${api.syncing ? 'animate-spin' : ''}`} />
    </button>
  );
}

/** 設定画面の「カレンダー同期」 */
export function CalendarSyncSettings({ api }: { api: CalendarSyncApi }) {
  const { loadLabel } = api;
  useEffect(() => {
    void loadLabel();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api.settings.enabled, api.settings.calendarId]);

  if (!api.available) return null;
  const on = api.settings.enabled;
  return (
    <div className="mb-6" id="settings-calsync">
      <h3 className="text-xs font-bold text-zinc-400 dark:text-zinc-500 mb-2.5 uppercase tracking-wider">Googleカレンダー同期</h3>
      <div className="p-4 bg-zinc-50 dark:bg-zinc-950 border border-zinc-150 dark:border-zinc-850 rounded-xl flex flex-col gap-3">
        <label className="flex items-start gap-3 cursor-pointer" htmlFor="chk-cal-sync">
          <input
            id="chk-cal-sync"
            type="checkbox"
            className="mt-1 w-5 h-5 flex-none accent-zinc-900 dark:accent-zinc-100"
            checked={on}
            onChange={(e) => (e.target.checked ? api.requestEnable() : api.disable())}
          />
          <span>
            <span className="block text-[0.9375rem] font-bold text-zinc-800 dark:text-zinc-100">Googleカレンダーと同期する</span>
            <span className="block text-[0.8125rem] font-semibold text-zinc-500 dark:text-zinc-400 mt-0.5">
              全タスクをカレンダー「{CAL_SYNC_CALENDAR_NAME}」に予定として登録し、カレンダー側の変更もアプリに取り込みます。端末のカレンダーだけを使い、Google の API 登録やサーバーは要りません。
            </span>
          </span>
        </label>
        {on && (
          <>
            <div className="text-[0.8125rem] font-semibold text-zinc-600 dark:text-zinc-300" id="calsync-calendar-label">
              同期先: {api.calendarLabel || '…'}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="text-xs font-bold text-zinc-600 dark:text-zinc-300" htmlFor="calsync-duration">通知時刻ありの予定の長さ</label>
              <select
                id="calsync-duration"
                value={api.settings.durationMin}
                onChange={(e) => api.setDuration(parseInt(e.target.value, 10))}
                className="px-2 py-1.5 text-sm bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg font-semibold"
              >
                {[15, 30, 45, 60, 90, 120].map((m) => (
                  <option key={m} value={m}>{m}分</option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void api.runSync('manual')}
                disabled={api.syncing}
                className="px-3 py-2 rounded-xl text-xs font-bold bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950 disabled:opacity-60 flex items-center gap-1.5"
                id="btn-calsync-now"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${api.syncing ? 'animate-spin' : ''}`} />
                {api.syncing ? '同期中…' : '今すぐ同期'}
              </button>
              <button
                type="button"
                onClick={api.openPick}
                disabled={api.busy}
                className="px-3 py-2 rounded-xl text-xs font-bold border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200"
                id="btn-calsync-change"
              >
                カレンダーを変更
              </button>
            </div>
            {api.last && (
              <div className="text-[0.8125rem] font-semibold text-zinc-500 dark:text-zinc-400 whitespace-pre-line" id="calsync-last">
                最後の同期（{fmt(api.last.at)}）: {api.last.message}
              </div>
            )}
          </>
        )}
        <ul className="text-[0.75rem] font-semibold text-zinc-500 dark:text-zinc-400 list-disc ml-5 space-y-0.5">
          <li>アプリを開いたとき・閉じたとき・右上の同期ボタンで同期します（閉じたときはアプリ→カレンダーのみ。カレンダーで変えた内容は次に開いたとき取り込みます）。</li>
          <li>予定の題名は「[○] A1 タスク内容」（先頭の [ ] の中がアプリと同じ達成状況の記号 ✓ → ○ ・。未達成は全角スペースの [　]。カレンダー側で記号を消して [　] にすると未達成に戻せます）、説明欄にメモ・タグ・日付と、末尾に目印「ID: …」を入れます（消さないでください）。</li>
          <li>通知時刻のあるタスクは通知時刻に開始（既定は30分）。通知時刻が既定のままのタスクは、重要度→緊急度→タグ→内容の順に1分ずつずらします。通知時刻なしは終日の予定です。</li>
          <li>同期する期間は実施予定日が 30 日前〜90 日後です。同期をオンにすると、完了タスクだけのエクスポートは使いません（以前に書き出した予定には触りません）。</li>
        </ul>
      </div>
    </div>
  );
}

const Modal = ({ id, children, onClose }: { id: string; children: React.ReactNode; onClose?: () => void }) => (
  <div className="modal-backdrop fixed inset-0 z-[110] flex items-center justify-center p-4" role="dialog" aria-modal="true" id={id} onClick={onClose}>
    <div className="modal-card w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl p-5" onClick={(e) => e.stopPropagation()}>
      {children}
    </div>
  </div>
);

const Btn = ({ id, onClick, primary, disabled, children }: { id: string; onClick: () => void; primary?: boolean; disabled?: boolean; children: React.ReactNode }) => (
  <button
    type="button"
    id={id}
    onClick={onClick}
    disabled={disabled}
    className={`px-4 py-2 text-base font-bold rounded-lg disabled:opacity-60 ${primary ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950' : 'border border-zinc-300 dark:border-zinc-600 text-zinc-700 dark:text-zinc-200'}`}
  >
    {children}
  </button>
);

/** 同期の確認ポップアップ・カレンダー作成の案内・カレンダーの選択・許可の案内 */
export function CalendarSyncDialogs({ api }: { api: CalendarSyncApi }) {
  if (!api.available || !api.dialog) return null;
  const close = () => api.setDialog(null);

  if (api.dialog === 'on') {
    return (
      <Modal id="cal-sync-on-dialog" onClose={close}>
        <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-50 mb-2 flex items-center gap-2"><CalendarSyncIcon className="w-5 h-5" />Googleカレンダーと同期します</h2>
        <p className="text-base text-zinc-800 dark:text-zinc-100 leading-relaxed">
          ABC ToDo Planner（{WEB_URL}）から、Googleカレンダーに、設定された時間で予定を登録します。
        </p>
        <ul className="mt-2 text-sm text-zinc-700 dark:text-zinc-300 list-disc ml-5 space-y-1">
          <li>登録先はカレンダー「{CAL_SYNC_CALENDAR_NAME}」です（無ければ、作り方をご案内します）。</li>
          <li>通知時刻があるタスクはその時刻に、無いタスクは終日の予定になります。</li>
          <li>アプリを開いたとき・閉じたとき・右上の同期ボタンで同期し、カレンダーで変えた内容もアプリに取り込みます。</li>
          <li>この後、Android の「カレンダーへのアクセス」の許可を求めます。</li>
        </ul>
        <div className="mt-4 flex justify-end gap-2">
          <Btn id="btn-calsync-on-cancel" onClick={close}>キャンセル</Btn>
          <Btn id="btn-calsync-on-ok" primary disabled={api.busy} onClick={api.confirmEnable}>{api.busy ? '確認中…' : '同期をオンにする'}</Btn>
        </div>
      </Modal>
    );
  }

  if (api.dialog === 'permission') {
    return (
      <Modal id="cal-sync-permission-dialog" onClose={close}>
        <h2 className="text-lg font-bold text-amber-600 dark:text-amber-400 mb-2">カレンダーの許可が必要です</h2>
        <p className="text-base text-zinc-800 dark:text-zinc-100 whitespace-pre-line leading-relaxed">{api.permissionGuide}</p>
        <div className="mt-4 flex justify-end gap-2">
          <Btn id="btn-calsync-perm-close" onClick={close}>閉じる</Btn>
          <Btn id="btn-calsync-perm-open" primary onClick={api.openPermissionSettings}>アプリの設定を開く</Btn>
        </div>
      </Modal>
    );
  }

  if (api.dialog === 'guide') {
    return (
      <Modal id="cal-sync-guide-dialog" onClose={close}>
        <h2 className="text-lg font-bold text-amber-600 dark:text-amber-400 mb-2">カレンダー「{CAL_SYNC_CALENDAR_NAME}」を作ってください</h2>
        <p className="text-sm text-zinc-700 dark:text-zinc-300 leading-relaxed">
          この端末のGoogleアカウントに「{CAL_SYNC_CALENDAR_NAME}」というカレンダーが見つかりませんでした。アプリからは自動で作れない（作るには Google への登録・審査が必要になるため、あえて使っていません）ので、一度だけ次の手順で作成してください。
        </p>
        <ol className="mt-2 text-sm text-zinc-800 dark:text-zinc-100 list-decimal ml-5 space-y-1.5">
          <li>下の青い「Googleカレンダーで作成」ボタンを押します（ブラウザで Google カレンダーの「新しいカレンダーを作成」画面が開きます）。</li>
          <li>ログインを求められたら、この端末で使っている Google アカウントでログインします（画面右上のアイコンで確認できます）。</li>
          <li>「名前」の欄に <b>{CAL_SYNC_CALENDAR_NAME}</b> と入力します（スペースも含めてこの通りに）。</li>
          <li>画面下の「カレンダーを作成」ボタンを押し、「カレンダーを作成しました」と出るのを確認します。</li>
          <li>ブラウザを閉じ（または端末の「戻る」を押して）このアプリに戻ります。</li>
          <li>下の「作成したので再検索」ボタンを押します（数秒かかります。見つからないときは1分ほど待ってからもう一度）。</li>
          <li>見つかると、そのまま同期がオンになり、最初の同期が始まります。</li>
        </ol>
        <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
          Googleカレンダーのアプリには新しいカレンダーを作る画面が無いため、ブラウザを使います。スマホのブラウザで画面が開かないときは、「PC版サイト」にするか、パソコンのブラウザで同じ手順を行ってください。
        </p>
        {api.note && <div className="mt-2 p-2 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 text-sm font-semibold" id="calsync-guide-note">{api.note}</div>}
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <Btn id="btn-calsync-guide-cancel" onClick={close}>キャンセル</Btn>
          <Btn id="btn-calsync-guide-pick" onClick={api.openPick} disabled={api.busy}>別のカレンダーを使う</Btn>
          <button type="button" id="btn-calsync-guide-create" onClick={api.openCreatePage} className="px-4 py-2 text-base font-bold rounded-lg bg-blue-600 text-white">Googleカレンダーで作成</button>
          <Btn id="btn-calsync-guide-research" primary disabled={api.busy} onClick={api.researchAfterCreate}>{api.busy ? '検索中…' : '作成したので再検索'}</Btn>
        </div>
      </Modal>
    );
  }

  // pick
  return (
    <Modal id="cal-sync-pick-dialog" onClose={close}>
      <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-50 mb-2">同期先のカレンダーを選ぶ</h2>
      <p className="text-sm text-zinc-700 dark:text-zinc-300">
        「{CAL_SYNC_CALENDAR_NAME}」以外を選ぶと、そのカレンダーに予定を登録します。ほかの予定が入っているカレンダーでも、このアプリは目印「ID: …」のある自分の予定だけを更新・削除します。
      </p>
      <ul className="mt-2 flex flex-col gap-1.5" id="calsync-pick-list">
        {api.calendars.length === 0 && <li className="text-sm text-amber-700 dark:text-amber-400 font-semibold">書き込みできるカレンダーが見つかりません。</li>}
        {api.calendars.map((c) => (
          <li key={c.id}>
            <button
              type="button"
              onClick={() => api.adoptCalendar(c)}
              className={`w-full text-left px-3 py-2 rounded-lg border text-sm font-semibold ${api.settings.calendarId === c.id ? 'border-zinc-900 dark:border-zinc-100 bg-zinc-100 dark:bg-zinc-800' : 'border-zinc-200 dark:border-zinc-700'}`}
              id={`calsync-pick-${c.id}`}
            >
              <div className="text-zinc-900 dark:text-zinc-50">{c.displayName}</div>
              <div className="text-xs text-zinc-500 dark:text-zinc-400">{accountTypeLabel(c.accountType)}（{c.accountName}）{c.syncEvents === false ? ' ・同期オフ' : ''}</div>
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-4 flex justify-end gap-2">
        <Btn id="btn-calsync-pick-cancel" onClick={close}>キャンセル</Btn>
      </div>
    </Modal>
  );
}
