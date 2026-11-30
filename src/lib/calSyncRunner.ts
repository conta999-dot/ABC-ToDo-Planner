/**
 * カレンダー同期の実行（端末の CalendarContract に読み書きして、タスクへ反映する）。
 * 計画は calSync.ts の planCalendarSync が決める。ここは入出力と排他制御だけ。
 */
import { Task, TagSettings } from '../types';
import { getLocalDateString } from './dates';
import { getDailyNotifyTime } from './reminder';
import { findTag, isBlankTagId } from './tags';
import {
  CAL_SYNC_LAST_KEY,
  CalSyncSettings,
  DeviceEvent,
  PlanResult,
  SyncStats,
  loadEventMap,
  loadTombstones,
  saveTombstones,
  parseSyncDescription,
  planCalendarSync,
  saveEventMap,
  syncIdOf,
} from './calSync';
import { deleteAppEvents, ensureCalendarPermission, refreshDeviceCalendars, scanSyncEvents, upsertSyncEvents } from './calendar';

export interface CalSyncOutcome {
  ok: boolean;
  at: string;
  stats: SyncStats;
  failed: number;
  message: string;
  error?: string;
}

export interface CalSyncDeps {
  settings: CalSyncSettings;
  getTasks: () => Task[];
  getTagSettings: () => TagSettings;
  /** タスクの変更（取り込み・メタデータ）を保存する。最新のタスク一覧に当てはめる関数を渡す */
  applyTasks: (mutate: (tasks: Task[]) => Task[]) => void;
  /** カレンダー側の変更を取り込むか（アプリを閉じるときは false） */
  pull: boolean;
  /** 先に端末の同期（Google との通信）を依頼して少し待つか */
  refreshFirst?: boolean;
}

let running = false;
export const isCalSyncRunning = () => running;

export const summarizeStats = (s: SyncStats, failed: number): string => {
  const parts: string[] = [];
  if (s.created) parts.push(`追加${s.created}`);
  if (s.updated) parts.push(`更新${s.updated}`);
  if (s.pulled) parts.push(`カレンダーから取り込み${s.pulled}`);
  if (s.deleted) parts.push(`削除${s.deleted}`);
  if (parts.length === 0) parts.push('変更なし');
  let msg = `カレンダー同期: ${parts.join('・')}`;
  if (s.conflicts) msg += `（${s.conflicts}件は両方が変わっていたためアプリ側を優先）`;
  if (s.unlinked) msg += `（${s.unlinked}件はカレンダーで削除されたため連携を解除。タスクは残しています）`;
  if (failed) msg += `（${failed}件は失敗）`;
  return msg;
};

export const loadLastOutcome = (): CalSyncOutcome | null => {
  try {
    const raw = localStorage.getItem(CAL_SYNC_LAST_KEY);
    return raw ? (JSON.parse(raw) as CalSyncOutcome) : null;
  } catch {
    return null;
  }
};
const saveLastOutcome = (o: CalSyncOutcome) => {
  try {
    localStorage.setItem(CAL_SYNC_LAST_KEY, JSON.stringify(o));
  } catch {
    // ignore
  }
};

/** カレンダー同期を1回実行する。同時に2つは走らせない（実行中なら null） */
export const runCalendarSync = async (deps: CalSyncDeps): Promise<CalSyncOutcome | null> => {
  if (running) return null;
  running = true;
  const emptyStats: SyncStats = { created: 0, updated: 0, pulled: 0, conflicts: 0, unlinked: 0, deleted: 0, pending: 0 };
  try {
    const { settings } = deps;
    if (!settings.enabled || !settings.calendarId) {
      return { ok: false, at: new Date().toISOString(), stats: emptyStats, failed: 0, message: 'カレンダー同期はオフです' };
    }
    if (!(await ensureCalendarPermission())) {
      return { ok: false, at: new Date().toISOString(), stats: emptyStats, failed: 0, message: 'カレンダーの許可がありません', error: 'PERMISSION_DENIED' };
    }
    if (deps.refreshFirst) {
      try {
        await refreshDeviceCalendars();
        await new Promise((r) => setTimeout(r, 2500));
      } catch {
        // 同期の依頼に失敗しても、手元の状態で続ける
      }
    }
    const eventMap = loadEventMap();
    const tasks = deps.getTasks();
    const tagSettings = deps.getTagSettings();
    const tagNameOf = (t: Task) => {
      const tag = findTag(tagSettings, t.tagId);
      return tag.isBlank || isBlankTagId(tag.id) ? undefined : tag.name;
    };
    const norm = (s: string) => s.normalize('NFKC').trim().toLowerCase();
    const tagIdByName = (name: string) => tagSettings.tags.find((t) => !t.isBlank && norm(t.name) === norm(name))?.id;

    const events: DeviceEvent[] = await scanSyncEvents(settings.calendarId, Object.values(eventMap));
    const nowIso = new Date().toISOString();
    const plan: PlanResult = planCalendarSync({
      tasks,
      events,
      eventMap,
      tagNameOf,
      tagIdByName,
      defaultTime: getDailyNotifyTime(),
      durationMin: settings.durationMin,
      todayStr: getLocalDateString(),
      nowIso,
      pull: deps.pull,
      tombstones: loadTombstones(),
    });

    // 書き込み
    const results = await upsertSyncEvents(
      settings.calendarId,
      plan.upserts.map((u) => ({
        key: u.taskId,
        eventId: u.eventId,
        title: u.title,
        description: u.description,
        allDay: u.allDay,
        date: u.date,
        time: u.time,
        durationMin: u.durationMin,
      })),
    );
    const patches: Record<string, Partial<Task>> = { ...plan.taskPatches };
    const nextMap = { ...eventMap };
    let failed = 0;
    for (const r of results) {
      const item = plan.upserts.find((u) => u.taskId === r.key);
      if (!item) continue;
      if (r.status === 'failed' || !r.eventId) {
        failed++;
        continue;
      }
      nextMap[r.key] = r.eventId;
      patches[r.key] = {
        ...(patches[r.key] || {}),
        calSyncId: item.syncId,
        calSyncHash: item.hash,
        calSyncedAt: nowIso,
        calUnlinked: false,
      };
    }
    // イベント対応表: 既に見つかっている予定も記録する（端末ごと）
    for (const t of tasks) {
      const sid = syncIdOf(t);
      const ev = events.find((e) => e.description && e.description.includes(`ID: ${sid}`));
      if (ev) nextMap[t.id] = ev.eventId;
    }
    for (const id of plan.unlinked) delete nextMap[id];

    // 削除済みタスクの予定（ID が入っているものだけ）
    if (plan.deletes.length > 0) {
      try {
        await deleteAppEvents(plan.deletes.map((d) => d.eventId));
        for (const d of plan.deletes) delete nextMap[d.taskId];
        // 予定を消せた分の目印だけ片付ける（まだ端末に届いていない予定の分は残す）
        const gone = new Set(events.filter((e) => plan.deletes.some((d) => d.eventId === e.eventId)).map((e) => parseSyncDescription(e.description).syncId));
        saveTombstones(loadTombstones().filter((sid) => !gone.has(sid)));
      } catch {
        failed += plan.deletes.length;
      }
    }
    saveEventMap(nextMap);

    if (Object.keys(patches).length > 0) {
      deps.applyTasks((list) =>
        list.map((t) => {
          const p = patches[t.id];
          if (!p) return t;
          const merged = { ...t, ...p } as Task;
          if (merged.status === 'completed') merged.completed = true;
          return merged;
        }),
      );
    }
    const outcome: CalSyncOutcome = {
      ok: failed === 0,
      at: nowIso,
      stats: plan.stats,
      failed,
      message: summarizeStats(plan.stats, failed),
    };
    saveLastOutcome(outcome);
    return outcome;
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    const outcome: CalSyncOutcome = { ok: false, at: new Date().toISOString(), stats: emptyStats, failed: 0, message: `カレンダー同期に失敗しました: ${msg}`, error: msg };
    saveLastOutcome(outcome);
    return outcome;
  } finally {
    running = false;
  }
};

