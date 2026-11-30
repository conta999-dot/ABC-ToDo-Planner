import { useCallback, useEffect, useRef, useState } from 'react';
import { App as CapApp } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Capacitor } from '@capacitor/core';
import { Task, TagSettings } from '../types';
import {
  CAL_SYNC_CALENDAR_NAME,
  CalSyncSettings,
  loadCalSyncSettings,
  saveCalSyncSettings,
} from './calSync';
import { CalSyncOutcome, loadLastOutcome, runCalendarSync } from './calSyncRunner';
import {
  CalendarError,
  DeviceCalendarInfo,
  GOOGLE_CREATE_CALENDAR_URL,
  PERMISSION_GUIDE,
  enableCalendarSync,
  ensureCalendarPermission,
  findCalendarByName,
  listWritableCalendars,
  openCalendarAppSettings,
  refreshDeviceCalendars,
} from './calendar';

export type CalSyncDialog = null | 'on' | 'guide' | 'pick' | 'permission';

export interface CalSyncParams {
  getTasks: () => Task[];
  applyTasks: (mutate: (tasks: Task[]) => Task[]) => void;
  getTagSettings: () => TagSettings;
  /** 起動直後の読み込み（クラウドとの初回マージ・繰り越し）が終わったか */
  isReady: () => boolean;
  showToast: (msg: string) => void;
}

/** Android だけ。端末のカレンダーだけで完結する同期（API・OAuth・サーバーなし） */
export const isCalSyncAvailable = () => Capacitor.getPlatform() === 'android';

const AUTO_MIN_INTERVAL_MS = 20_000;

export function useCalendarSync(p: CalSyncParams) {
  const [settings, setSettings] = useState<CalSyncSettings>(() => loadCalSyncSettings());
  const [syncing, setSyncing] = useState(false);
  const [last, setLast] = useState<CalSyncOutcome | null>(() => loadLastOutcome());
  const [dialog, setDialog] = useState<CalSyncDialog>(null);
  const [calendars, setCalendars] = useState<DeviceCalendarInfo[]>([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [calendarLabel, setCalendarLabel] = useState<string>('');
  const pRef = useRef(p);
  pRef.current = p;
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const lastRunRef = useRef(0);

  const update = (s: Partial<CalSyncSettings>) => {
    saveCalSyncSettings(s);
    const next = { ...settingsRef.current, ...s };
    settingsRef.current = next;
    setSettings(next);
  };

  const runSync = useCallback(async (kind: 'manual' | 'open' | 'close') => {
    const s = settingsRef.current;
    if (!isCalSyncAvailable() || !s.enabled || !s.calendarId) return;
    if (kind === 'open' && Date.now() - lastRunRef.current < AUTO_MIN_INTERVAL_MS) return;
    setSyncing(true);
    try {
      const out = await runCalendarSync({
        settings: s,
        getTasks: pRef.current.getTasks,
        getTagSettings: pRef.current.getTagSettings,
        applyTasks: pRef.current.applyTasks,
        pull: kind !== 'close',
        refreshFirst: kind === 'manual' || kind === 'open',
      });
      if (!out) return; // すでに実行中
      lastRunRef.current = Date.now();
      setLast(out);
      if (kind === 'manual' || !out.ok || out.stats.pulled || out.stats.conflicts || out.stats.unlinked) {
        if (kind !== 'close') pRef.current.showToast(out.message);
      }
      if (out.error === 'PERMISSION_DENIED' && kind === 'manual') setDialog('permission');
    } finally {
      setSyncing(false);
    }
  }, []);

  // 起動時: 読み込みが落ち着いたら同期（最大 8 秒待つ）
  useEffect(() => {
    if (!isCalSyncAvailable() || !settings.enabled) return;
    let cancelled = false;
    let waited = 0;
    const tick = () => {
      if (cancelled) return;
      if (pRef.current.isReady() || waited >= 8000) {
        void runSync('open');
        return;
      }
      waited += 500;
      setTimeout(tick, 500);
    };
    const t = setTimeout(tick, 1200);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.enabled]);

  // 開く・戻る／閉じる・離れる
  useEffect(() => {
    if (!isCalSyncAvailable()) return;
    let handle: { remove: () => void } | undefined;
    void CapApp.addListener('appStateChange', ({ isActive }) => {
      void runSync(isActive ? 'open' : 'close');
    }).then((h) => {
      handle = h;
    });
    return () => handle?.remove();
  }, [runSync]);

  const describe = (c: DeviceCalendarInfo) => `${c.displayName}（${c.accountName}）`;

  const adopt = async (c: DeviceCalendarInfo) => {
    if (c.syncEvents === false) {
      try {
        await enableCalendarSync(c.id);
      } catch {
        // 同期の設定に失敗しても、そのまま使う（端末の設定で同期がオフのままの可能性は説明に出す）
      }
    }
    update({ enabled: true, calendarId: c.id });
    setCalendarLabel(describe(c));
    setDialog(null);
    setNote(null);
    void runSync('manual');
  };

  /** 権限を求め、「ABC ToDo Planner」を探して、見つかれば同期をオンにする */
  const findAndEnable = async (refresh: boolean) => {
    setBusy(true);
    setNote(null);
    try {
      if (!(await ensureCalendarPermission())) {
        setDialog('permission');
        return;
      }
      if (refresh) {
        try {
          await refreshDeviceCalendars();
          await new Promise((r) => setTimeout(r, 4000));
        } catch {
          // 続行
        }
      }
      const list = await listWritableCalendars();
      setCalendars(list);
      const hit = findCalendarByName(list, CAL_SYNC_CALENDAR_NAME);
      if (hit) {
        await adopt(hit);
      } else {
        setDialog('guide');
        if (refresh) setNote(`まだ「${CAL_SYNC_CALENDAR_NAME}」が見つかりません。作成して1分ほど待ってから、もう一度「作成したので再検索」を押してください。`);
      }
    } catch (error) {
      if (error instanceof CalendarError && error.code === 'PERMISSION_DENIED') setDialog('permission');
      else setNote(error instanceof Error ? error.message : 'カレンダーを読み込めませんでした。');
    } finally {
      setBusy(false);
    }
  };

  const openCreatePage = async () => {
    try {
      await Browser.open({ url: GOOGLE_CREATE_CALENDAR_URL });
    } catch {
      window.open(GOOGLE_CREATE_CALENDAR_URL, '_blank');
    }
  };

  const openPick = async () => {
    setBusy(true);
    try {
      if (!(await ensureCalendarPermission())) {
        setDialog('permission');
        return;
      }
      setCalendars(await listWritableCalendars());
      setDialog('pick');
    } catch (error) {
      setNote(error instanceof Error ? error.message : 'カレンダーを読み込めませんでした。');
    } finally {
      setBusy(false);
    }
  };

  // 設定を開いたとき: 選択中のカレンダー名を表示
  const loadLabel = async () => {
    const s = settingsRef.current;
    if (!isCalSyncAvailable() || !s.enabled || !s.calendarId) return;
    try {
      const list = await listWritableCalendars();
      const c = list.find((x) => x.id === s.calendarId);
      setCalendarLabel(c ? describe(c) : '（選んだカレンダーが見つかりません。「カレンダーを変更」で選び直してください）');
    } catch {
      // ignore
    }
  };

  return {
    available: isCalSyncAvailable(),
    settings,
    syncing,
    last,
    dialog,
    setDialog,
    calendars,
    busy,
    note,
    calendarLabel,
    runSync,
    requestEnable: () => setDialog('on'),
    confirmEnable: () => void findAndEnable(false),
    researchAfterCreate: () => void findAndEnable(true),
    adoptCalendar: (c: DeviceCalendarInfo) => void adopt(c),
    openCreatePage: () => void openCreatePage(),
    openPick: () => void openPick(),
    disable: () => {
      update({ enabled: false });
      setDialog(null);
    },
    setDuration: (n: number) => update({ durationMin: n }),
    openPermissionSettings: () => void openCalendarAppSettings().catch(() => undefined),
    permissionGuide: PERMISSION_GUIDE,
    loadLabel,
  };
}

export type CalendarSyncApi = ReturnType<typeof useCalendarSync>;
