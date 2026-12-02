import { Capacitor, registerPlugin } from '@capacitor/core';
import { PriorityLetter, Task, TaskStatus, getTaskQuadrant } from '../types';

/**
 * ホーム画面ウィジェットとの橋渡し（Android のみ、v0.9.0〜）。すべて端末内で完結（サーバー・API・追加権限なし）。
 * - アプリのタスク一覧をウィジェット用に書き出す（変更のたび）
 * - ウィジェットで行った変更（達成状況・重要度・緊急度）を、アプリを開いたときに本体へ反映する
 * - ウィジェットの題名をタップして開いたとき、そのタスクの詳細を開く
 */
export type WidgetKind = 'daily' | 'matrix_all' | 'q1' | 'q2' | 'q3' | 'q4' | 'list';

interface WidgetBridgePlugin {
  saveSnapshot(options: { json: string; definitive?: boolean }): Promise<{ accepted?: boolean }>;
  getPendingEdits(): Promise<{ edits: RawWidgetEdit[]; upTo: number }>;
  ackEdits(options: { upTo: number }): Promise<void>;
  consumeLaunchTask(): Promise<{ taskId: string; view?: string }>;
  pin(options: { kind: WidgetKind }): Promise<{ requested: boolean }>;
  hasWidgets(): Promise<{ any: boolean }>;
  diagnose(): Promise<WidgetDiagnosis>;
}

export interface WidgetDiagnosis {
  versionName: string;
  versionCode: number;
  sdk: number;
  registeredProviders: number;
  snapshotCount?: number;
  snapshotAt?: number;
  pendingEdits?: number;
  visible?: string;
  pinSupported: boolean;
  enabledReceivers: number;
  totalReceivers: number;
}

const Bridge = registerPlugin<WidgetBridgePlugin>('WidgetBridge');

export const isWidgetPlatform = () => Capacitor.getPlatform() === 'android';

export interface RawWidgetEdit {
  taskId: string;
  status?: string;
  priorityLetter?: string;
  priorityNumber?: number | null;
  at: number;
}

const STATUSES: TaskStatus[] = ['pending', 'in_progress', 'completed', 'postponed', 'delegated', 'deleted'];
const SNAPSHOT_MAX = 800;
const DAY_MS = 86400000;

/** ウィジェットに渡す形（短いキー）。削除済みと、1 週間より前に完了したものは含めない */
export const buildWidgetSnapshot = (tasks: Task[], now: number = Date.now()): string => {
  const keep = tasks.filter((t) => {
    if (t.status === 'deleted') return false;
    if (t.status === 'completed') {
      const done = t.completedAt ? Date.parse(t.completedAt) : t.completedDate ? Date.parse(`${t.completedDate}T23:59:59`) : NaN;
      if (Number.isFinite(done) && now - done > 7 * DAY_MS) return false;
    }
    return true;
  });
  const rows = keep.slice(0, SNAPSHOT_MAX * 4).map((t) => ({
    id: t.id,
    t: (t.title || '').slice(0, 200),
    s: t.status || 'pending',
    l: t.priorityLetter || '',
    n: t.priorityNumber ?? null,
    d: t.dueDate || '',
    u: Date.parse(t.updatedAt || '') || 0,
  }));
  return JSON.stringify({ v: 1, at: now, tasks: rows });
};

/**
 * ウィジェットへ一覧を書き出す。
 * - アプリのタスクが 0 件のとき（起動直後・同期の途中・読み込み失敗など）は書き出さない。ウィジェットは最後の正常な一覧のまま残す
 * - 「全部削除済み／1 週間以上前の完了だけ」で表示するものが 0 件のときは、アプリが 0 件と確かめた空の一覧として書き出す（definitive）
 */
export const widgetSnapshotPlan = (tasks: Task[], now: number = Date.now()): { json: string; definitive: boolean } | null => {
  if (tasks.length === 0) return null;
  const json = buildWidgetSnapshot(tasks, now);
  const count = (JSON.parse(json) as { tasks: unknown[] }).tasks.length;
  return { json, definitive: count === 0 };
};

export const saveWidgetSnapshot = async (tasks: Task[]): Promise<void> => {
  if (!isWidgetPlatform()) return;
  const plan = widgetSnapshotPlan(tasks);
  if (!plan) return;
  try {
    await Bridge.saveSnapshot({ json: plan.json, definitive: plan.definitive });
  } catch {
    /* ウィジェットが使えない端末では何もしない */
  }
};

export const getPendingWidgetEdits = async (): Promise<{ edits: RawWidgetEdit[]; upTo: number }> => {
  if (!isWidgetPlatform()) return { edits: [], upTo: 0 };
  try {
    return await Bridge.getPendingEdits();
  } catch {
    return { edits: [], upTo: 0 };
  }
};

export const ackWidgetEdits = async (upTo: number): Promise<void> => {
  if (!isWidgetPlatform()) return;
  try {
    await Bridge.ackEdits({ upTo });
  } catch {
    /* ignore */
  }
};

/** ウィジェットの題名／「アプリを開く通知」から開かれたときの行き先（なければ空） */
export const consumeWidgetLaunch = async (): Promise<{ taskId: string; view: string }> => {
  if (!isWidgetPlatform()) return { taskId: '', view: '' };
  try {
    const r = await Bridge.consumeLaunchTask();
    return { taskId: r.taskId || '', view: r.view || '' };
  } catch {
    return { taskId: '', view: '' };
  }
};

/** 設定画面の診断表示（Android のアプリ版のみ。取れなければ null＝古い版のアプリ） */
export const diagnoseWidgets = async (): Promise<WidgetDiagnosis | null> => {
  if (!isWidgetPlatform()) return null;
  try {
    return await Bridge.diagnose();
  } catch {
    return null;
  }
};

export const pinWidget = async (kind: WidgetKind): Promise<boolean> => {
  if (!isWidgetPlatform()) return false;
  try {
    return (await Bridge.pin({ kind })).requested === true;
  } catch {
    return false;
  }
};

export type CopyMaker = (task: Task, nextStatus: TaskStatus, existing: Task[]) => Task | null;

export interface AppliedWidgetEdits {
  tasks: Task[];
  appliedCount: number;
  skippedCount: number;
}

const toLetter = (v: unknown): PriorityLetter => (v === 'A' || v === 'B' || v === 'C' ? v : '');

/**
 * ウィジェットでの変更を本体のタスクへ反映する（App.tsx の handleUpdateTaskFieldDirect と同じ規則）。
 * - 変更したあとにアプリ側（他の端末を含む）でタスクが更新されていたら、アプリ側を優先して反映しない
 * - 達成状況が「進行中・先送り・委任」になったときの翌日コピーは makeCopy で作る
 */
export const applyWidgetEdits = (
  tasks: Task[],
  edits: RawWidgetEdit[],
  nowIso: string,
  today: string,
  makeCopy?: CopyMaker,
): AppliedWidgetEdits => {
  let list = tasks;
  let applied = 0;
  let skipped = 0;
  for (const e of edits) {
    const idx = list.findIndex((t) => t.id === e.taskId);
    if (idx < 0) {
      skipped++;
      continue;
    }
    const t = list[idx];
    const updatedMs = Date.parse(t.updatedAt || '');
    if (Number.isFinite(updatedMs) && updatedMs >= e.at) {
      skipped++;
      continue;
    }
    const next: Task = { ...t, updatedAt: nowIso };
    let copy: Task | null = null;
    if (e.status && (STATUSES as string[]).includes(e.status) && e.status !== t.status) {
      const ns = e.status as TaskStatus;
      if (makeCopy) {
        try {
          copy = makeCopy(t, ns, list);
        } catch {
          copy = null; // 翌日コピーを作れなくても、変更そのものは反映する（ここで止まって変更が残り続けないように）
        }
      }
      next.status = ns;
      const done = ns === 'completed';
      next.completed = done;
      next.completedAt = done ? nowIso : null;
      next.completedDate = done ? today : '';
    }
    if (e.priorityLetter !== undefined || e.priorityNumber !== undefined) {
      const letter = toLetter(e.priorityLetter);
      const num = typeof e.priorityNumber === 'number' && e.priorityNumber >= 0 ? e.priorityNumber : null;
      next.priorityLetter = letter;
      next.priorityNumber = num;
      next.quadrant = getTaskQuadrant(letter, num);
    }
    const copied = list.map((x, i) => (i === idx ? next : x));
    list = copy ? [copy, ...copied] : copied;
    applied++;
  }
  return { tasks: list, appliedCount: applied, skippedCount: skipped };
};
