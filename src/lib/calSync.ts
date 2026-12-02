/**
 * Google カレンダー同期（Android・端末内の CalendarContract だけで完結。API／OAuth／サーバーは使わない）の計画ロジック。
 * ここは「何を書くか／何を取り込むか」を決める純粋関数だけで、端末への読み書きは calSyncRunner.ts が行う。
 */
import { PriorityLetter, Task, TaskStatus, getTaskQuadrant, getStatusSymbol, BLANK_TAG_ID } from '../types';

export const CAL_SYNC_ENABLED_KEY = 'abc_calsync_enabled';
export const CAL_SYNC_CALENDAR_KEY = 'abc_calsync_calendar_id';
export const CAL_SYNC_DURATION_KEY = 'abc_calsync_duration_min';
export const CAL_SYNC_EVENTMAP_KEY = 'abc_calsync_eventmap';
export const CAL_SYNC_LAST_KEY = 'abc_calsync_last';
export const CAL_SYNC_TOMBSTONE_KEY = 'abc_calsync_tombstones';
export const CAL_SYNC_CALENDAR_NAME = 'ABC ToDo Planner';
export const DEFAULT_EVENT_DURATION_MIN = 30;
/** 同期する期間（実施予定日が 今日 − PAST 日 〜 今日 + FUTURE 日） */
export const SYNC_PAST_DAYS = 30;
export const SYNC_FUTURE_DAYS = 90;
/** 同じ時刻のタスクを1分ずつずらす最大分数（これを超えたら同じ分に置く） */
export const MAX_STAGGER_MIN = 59;
/** 他の端末が作った予定が、この端末にまだ届いていないとみなす猶予（これを過ぎても見つからなければ「カレンダーで削除された」とみなす） */
export const MISSING_GRACE_MS = 24 * 60 * 60 * 1000;

export interface CalSyncSettings {
  enabled: boolean;
  calendarId: string;
  durationMin: number;
}

export const loadCalSyncSettings = (): CalSyncSettings => {
  try {
    const dur = parseInt(localStorage.getItem(CAL_SYNC_DURATION_KEY) || '', 10);
    return {
      enabled: localStorage.getItem(CAL_SYNC_ENABLED_KEY) === 'true',
      calendarId: localStorage.getItem(CAL_SYNC_CALENDAR_KEY) || '',
      durationMin: Number.isFinite(dur) && dur >= 5 && dur <= 480 ? dur : DEFAULT_EVENT_DURATION_MIN,
    };
  } catch {
    return { enabled: false, calendarId: '', durationMin: DEFAULT_EVENT_DURATION_MIN };
  }
};

export const saveCalSyncSettings = (s: Partial<CalSyncSettings>) => {
  try {
    if (s.enabled !== undefined) localStorage.setItem(CAL_SYNC_ENABLED_KEY, String(s.enabled));
    if (s.calendarId !== undefined) localStorage.setItem(CAL_SYNC_CALENDAR_KEY, s.calendarId);
    if (s.durationMin !== undefined) localStorage.setItem(CAL_SYNC_DURATION_KEY, String(s.durationMin));
  } catch {
    // ignore
  }
};

export type EventMap = Record<string, string>;
export const loadEventMap = (): EventMap => {
  try {
    const raw = JSON.parse(localStorage.getItem(CAL_SYNC_EVENTMAP_KEY) || '{}');
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as EventMap) : {};
  } catch {
    return {};
  }
};
export const saveEventMap = (m: EventMap) => {
  try {
    localStorage.setItem(CAL_SYNC_EVENTMAP_KEY, JSON.stringify(m));
  } catch {
    // ignore
  }
};

/** アプリで完全に削除したタスクの同期ID（次の同期で、その予定をカレンダーから消す）。端末ごと */
export const loadTombstones = (): string[] => {
  try {
    const raw = JSON.parse(localStorage.getItem(CAL_SYNC_TOMBSTONE_KEY) || '[]');
    return Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
};
export const saveTombstones = (ids: string[]) => {
  try {
    localStorage.setItem(CAL_SYNC_TOMBSTONE_KEY, JSON.stringify([...new Set(ids)].slice(-500)));
  } catch {
    // ignore
  }
};
/* ---------- 同期ID ---------- */

const fnv = (str: string, seed: number): number => {
  let h = seed >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
};

/** タスクIDから決まる 8 文字（0-9a-z）。どの端末で作っても同じ値になる */
export const deriveSyncId = (taskId: string): string => {
  const a = fnv(taskId, 2166136261).toString(36).padStart(7, '0');
  const b = fnv(taskId, 0x9e3779b1).toString(36).padStart(7, '0');
  return a.slice(-4) + b.slice(-4);
};

export const syncIdOf = (t: Pick<Task, 'id' | 'calSyncId'>): string => t.calSyncId || deriveSyncId(t.id);

export const addTombstone = (t: Pick<Task, 'id' | 'calSyncId'>) => saveTombstones([...loadTombstones(), syncIdOf(t)]);

/* ---------- 題名 ---------- */

/** 旧形式（v0.8.0）の見出し【済】など。読み取り専用（移行期間用） */
const LABEL_STATUS: Record<string, TaskStatus> = {
  未: 'pending', 未達成: 'pending', 未完了: 'pending',
  済: 'completed', 完了: 'completed', 達成: 'completed',
  進行中: 'in_progress', 進行: 'in_progress',
  先送り: 'postponed', 延期: 'postponed',
  委任: 'delegated',
};
/** 達成状況の記号は、アプリ内の表示（getStatusSymbol）とまったく同じもの。未達成は空欄 */
export const statusSymbol = (s: TaskStatus): string => (s === 'deleted' ? '' : getStatusSymbol(s));
/** 題名の先頭で読み取る記号（アプリの記号＋似た字形） */
const SYMBOL_STATUS: Record<string, TaskStatus> = {
  '✓': 'completed', '✔': 'completed', '☑': 'completed',
  '→': 'postponed', '⇢': 'postponed', '➡': 'postponed', '⇒': 'postponed',
  '○': 'delegated', '◯': 'delegated', '〇': 'delegated',
  '・': 'in_progress', '･': 'in_progress', '•': 'in_progress',
};

const priorityText = (t: Pick<Task, 'priorityLetter' | 'priorityNumber'>): string =>
  `${t.priorityLetter || ''}${t.priorityNumber ?? ''}`;

/** 未達成のときに[ ]の中へ入れる全角スペース（U+3000） */
export const PENDING_MARK = '\u3000';

/** 予定の題名: [達成状況の記号] 重要度緊急度 タスク内容 例: [○] A1 企画書を提出（未達成は全角スペース: [　] A1 企画書を提出）。かっこの後・重要度の後は半角スペース */
export const buildSyncTitle = (t: Pick<Task, 'status' | 'priorityLetter' | 'priorityNumber' | 'title'>): string => {
  const p = priorityText(t);
  const sym = statusSymbol(t.status) || PENDING_MARK;
  return `[${sym}] ${p ? `${p} ` : ''}${(t.title || '').trim()}`;
};

export interface ParsedSyncTitle {
  /** 先頭の [記号] 等の見出しがあったか（なければ状況・重要度・緊急度は読み取らない） */
  structured: boolean;
  status?: TaskStatus;
  letter: PriorityLetter;
  number: number | null;
  name: string;
}

const toHalf = (s: string) => s.replace(/[Ａ-Ｚａ-ｚ０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));

const parsePriorityHead = (rest: string): { letter: PriorityLetter; number: number | null; rest: string; found: boolean } => {
  const half = toHalf(rest);
  let mm = half.match(/^([A-Ca-c])([0-9]{1,3})(?:[\s　]+|$)/);
  if (mm) return { letter: mm[1].toUpperCase() as PriorityLetter, number: parseInt(mm[2], 10), rest: rest.slice(mm[0].length), found: true };
  if ((mm = half.match(/^([A-Ca-c])[\s　]+(?=\S)/))) return { letter: mm[1].toUpperCase() as PriorityLetter, number: null, rest: rest.slice(mm[0].length), found: true };
  if ((mm = half.match(/^([0-9]{1,3})[\s　]+(?=\S)/))) return { letter: '', number: parseInt(mm[1], 10), rest: rest.slice(mm[0].length), found: true };
  return { letter: '', number: null, rest, found: false };
};

export const parseSyncTitle = (title: string): ParsedSyncTitle => {
  const raw = (title || '').trim();
  // 現行形式: [✓] A1 内容 / [　] A1 内容（[ ] [] [　] はどれも未達成）。全角の［］も可
  const bm = raw.match(/^[\[［]([^\]］]*)[\]］][\s　]*([\s\S]*)$/);
  if (bm) {
    // 空欄の候補: 半角・全角スペース、各種の幅のスペース、点字の空白(U+2800)、ハングルのフィラー(U+3164)、ゼロ幅
    const inner = bm[1].replace(/[\s\u2800\u3164\u200b\ufeff]/g, '');
    const status: TaskStatus | undefined = inner === '' ? 'pending' : SYMBOL_STATUS[inner];
    // かっこの中が達成状況の記号でなければ、題名の一部（例: [重要] 資料）として扱う
    if (status) {
      const pr = parsePriorityHead(bm[2].trim());
      return { structured: true, status, letter: pr.letter, number: pr.number, name: pr.rest.trim() };
    }
    return { structured: false, letter: '', number: null, name: raw };
  }
  // 旧形式（v0.8.0）: 【済】A1 内容
  const m = raw.match(/^【([^】]*)】[\s　]*([\s\S]*)$/);
  if (m) {
    const pr = parsePriorityHead(m[2].trim());
    return { structured: true, status: LABEL_STATUS[m[1].trim()], letter: pr.letter, number: pr.number, name: pr.rest.trim() };
  }
  // 旧形式（v0.8.1）: ○ A1 内容 / ✓ 内容 / A1 内容（記号なし＝未達成）。次の同期で現行形式に書き換わる
  const sm = raw.match(/^(.)[\s　]+([\s\S]*)$/u);
  if (sm && SYMBOL_STATUS[sm[1]] && sm[2].trim()) {
    const pr = parsePriorityHead(sm[2].trim());
    return { structured: true, status: SYMBOL_STATUS[sm[1]], letter: pr.letter, number: pr.number, name: pr.rest.trim() };
  }
  const pr = parsePriorityHead(raw);
  if (pr.found && pr.rest.trim()) return { structured: true, status: 'pending', letter: pr.letter, number: pr.number, name: pr.rest.trim() };
  return { structured: false, letter: '', number: null, name: raw };
};

/* ---------- 説明欄 ---------- */

export const DESC_SEPARATOR = '──────';
const slash = (d: string) => d.replace(/-/g, '/');

export interface DescribeCtx {
  tagLabel?: string; // 空欄タグ・未設定は undefined
  timed: boolean;
  time: string;
  date: string;
  syncId: string;
}

/** 説明欄: メモ ＋ 区切り線 ＋ タグ・日付など ＋ 末尾に「ID: xxxxxxxx」 */
export const buildSyncDescription = (t: Pick<Task, 'notes' | 'completedDate' | 'status'>, ctx: DescribeCtx): string => {
  const memo = (t.notes || '').replace(/\r\n/g, '\n').trim();
  const lines: string[] = [];
  if (ctx.tagLabel) lines.push(`タグ: ${ctx.tagLabel}`);
  lines.push(`実施予定: ${slash(ctx.date)}${ctx.timed ? ` ${ctx.time}` : ''}`);
  if (t.status === 'completed' && t.completedDate) lines.push(`完了日: ${slash(t.completedDate)}`);
  lines.push(`ID: ${ctx.syncId}`);
  return `${memo ? `${memo}\n\n` : ''}${DESC_SEPARATOR}\n${lines.join('\n')}`;
};

const decodeEntities = (s: string) =>
  s.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');

/** Google 側で説明欄が HTML 化・改行コード変更されても同じ内容として比べられるよう整える */
export const normalizeDescription = (d: string): string => {
  let s = (d || '').replace(/\r\n?/g, '\n');
  s = s.replace(/<br\s*\/?>\n?/gi, '\n').replace(/<\/(p|div|li)>/gi, '\n').replace(/<[^>]+>/g, '');
  s = decodeEntities(s);
  s = s.split('\n').map((l) => l.replace(/[ \t\u00a0]+$/g, '')).join('\n');
  s = s.replace(/\n{3,}/g, '\n\n').trim();
  return s;
};

export interface ParsedDescription {
  memo: string;
  syncId?: string;
  /** 区切り線の下の「タグ:」。区切り線があって「タグ:」が無ければ '' （＝タグなし）。区切り線が無ければ undefined（変更しない） */
  tagName?: string;
}

export const parseSyncDescription = (desc: string): ParsedDescription => {
  const norm = normalizeDescription(desc);
  const lines = norm.split('\n');
  let syncId: string | undefined;
  for (let i = lines.length - 1; i >= 0; i--) {
    const m = lines[i].match(/^ID:\s*([0-9a-z]{8})\s*$/);
    if (m) {
      syncId = m[1];
      lines.splice(i, 1);
      break;
    }
  }
  let sep = -1;
  for (let i = lines.length - 1; i >= 0; i--) {
    if (lines[i].trim() === DESC_SEPARATOR) {
      sep = i;
      break;
    }
  }
  if (sep < 0) return { memo: lines.join('\n').trim(), syncId };
  const memo = lines.slice(0, sep).join('\n').trim();
  let tagName = '';
  for (const l of lines.slice(sep + 1)) {
    const m = l.match(/^タグ:\s*(.*)$/);
    if (m) tagName = m[1].trim();
  }
  return { memo, syncId, tagName };
};

/* ---------- 予定の内容と指紋 ---------- */

export interface EventContent {
  title: string;
  allDay: boolean;
  date: string; // 終日: その日（UTC の日付）／時間指定: 端末のタイムゾーンでの日付
  time: string; // 'HH:MM'（終日は ''）
  description: string;
}

export interface DeviceEvent extends EventContent {
  eventId: string;
  durationMin: number;
}

export const contentHash = (c: EventContent): string => {
  const s = JSON.stringify([c.title.trim(), c.allDay ? 1 : 0, c.date, c.allDay ? '' : c.time, normalizeDescription(c.description)]);
  return `${fnv(s, 2166136261).toString(36)}${s.length.toString(36)}`;
};

/* ---------- 並び順と時刻 ---------- */

const PRIORITY_ORDER: Record<string, number> = { A: 0, B: 1, C: 2, '': 3 };

export type TagNameOf = (t: Task) => string | undefined;

/** 重要度 → 緊急度 → タグ → タスク内容 */
export const compareTasksForCalendar = (a: Task, b: Task, tagNameOf: TagNameOf): number => {
  const pa = PRIORITY_ORDER[a.priorityLetter || ''] ?? 3;
  const pb = PRIORITY_ORDER[b.priorityLetter || ''] ?? 3;
  if (pa !== pb) return pa - pb;
  const na = a.priorityNumber ?? Number.MAX_SAFE_INTEGER;
  const nb = b.priorityNumber ?? Number.MAX_SAFE_INTEGER;
  if (na !== nb) return na - nb;
  const ta = tagNameOf(a) || '';
  const tb = tagNameOf(b) || '';
  if (ta !== tb) {
    if (!ta) return 1; // タグなしは最後
    if (!tb) return -1;
    const c = ta.localeCompare(tb, 'ja');
    if (c) return c;
  }
  return (a.title || '').localeCompare(b.title || '', 'ja') || a.id.localeCompare(b.id);
};

const pad2 = (n: number) => String(n).padStart(2, '0');
export const normTime = (t: string): string => {
  const m = (t || '').match(/^(\d{1,2}):(\d{2})$/);
  return m ? `${pad2(parseInt(m[1], 10))}:${m[2]}` : '';
};
const addMinutes = (time: string, min: number): string => {
  const [h, m] = time.split(':').map((x) => parseInt(x, 10));
  const total = Math.min(23 * 60 + 59, h * 60 + m + min);
  return `${pad2(Math.floor(total / 60))}:${pad2(total % 60)}`;
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const eventDateForTask = (t: Task): string =>
  DATE_RE.test(t.dueDate || '') ? t.dueDate : DATE_RE.test(t.completedDate || '') ? (t.completedDate as string) : '';

export const isTimedTask = (t: Task): boolean => !!t.reminderEnabled && !!normTime(t.reminderTime);

export interface ScheduleSlot { allDay: boolean; date: string; time: string; durationMin: number }

/**
 * 各タスクの開始時刻を決める。
 * - 通知時刻あり: 開始＝通知時刻、終了＝＋durationMin（通知時刻が既定の通知時刻と同じタスクだけ、同じ日の中で1分ずつずらして並び順にする）
 * - 通知時刻なし: 終日予定
 */
export const planSchedule = (tasks: Task[], opts: { defaultTime: string; durationMin: number; tagNameOf: TagNameOf }): Map<string, ScheduleSlot> => {
  const out = new Map<string, ScheduleSlot>();
  const def = normTime(opts.defaultTime);
  const groups = new Map<string, Task[]>();
  for (const t of tasks) {
    const date = eventDateForTask(t);
    if (!date) continue;
    if (!isTimedTask(t)) {
      out.set(t.id, { allDay: true, date, time: '', durationMin: 0 });
      continue;
    }
    const time = normTime(t.reminderTime);
    if (def && time === def) {
      const list = groups.get(date) || [];
      list.push(t);
      groups.set(date, list);
    } else {
      out.set(t.id, { allDay: false, date, time, durationMin: opts.durationMin });
    }
  }
  for (const [date, list] of groups) {
    list.sort((a, b) => compareTasksForCalendar(a, b, opts.tagNameOf));
    list.forEach((t, i) => {
      out.set(t.id, { allDay: false, date, time: addMinutes(def, Math.min(i, MAX_STAGGER_MIN)), durationMin: opts.durationMin });
    });
  }
  return out;
};

/* ---------- 計画 ---------- */

export interface UpsertItem {
  taskId: string;
  eventId?: string;
  title: string;
  description: string;
  allDay: boolean;
  date: string;
  time: string;
  durationMin: number;
  hash: string;
  syncId: string;
  kind: 'create' | 'update' | 'conflict';
}

export interface SyncStats {
  created: number;
  updated: number;
  pulled: number;
  conflicts: number;
  unlinked: number;
  deleted: number;
  pending: number;
}

export interface PlanInput {
  tasks: Task[];
  events: DeviceEvent[];
  eventMap: EventMap;
  tagNameOf: TagNameOf;
  /** 説明欄の「タグ:」から読み戻すときの名前→タグID（見つからなければ undefined） */
  tagIdByName: (name: string) => string | undefined;
  defaultTime: string;
  durationMin: number;
  todayStr: string;
  nowIso: string;
  /** アプリで完全に削除したタスクの同期ID */
  tombstones?: string[];
  /** false: アプリ→カレンダーだけ（アプリを閉じるとき）。カレンダー側の変更は取り込まない */
  pull: boolean;
}

export interface PlanResult {
  upserts: UpsertItem[];
  deletes: { taskId: string; eventId: string }[];
  /** タスクへ反映する変更（取り込み・連携メタデータ） */
  taskPatches: Record<string, Partial<Task>>;
  /** 連携解除したタスク（アプリ側のイベント対応表から消す） */
  unlinked: string[];
  stats: SyncStats;
}

const addDaysStr = (date: string, days: number): string => {
  const [y, m, d] = date.split('-').map((x) => parseInt(x, 10));
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
};

export const isInSyncWindow = (date: string, todayStr: string): boolean =>
  DATE_RE.test(date) && date >= addDaysStr(todayStr, -SYNC_PAST_DAYS) && date <= addDaysStr(todayStr, SYNC_FUTURE_DAYS);

/** 予定の内容をタスクへ取り込む（変わった項目だけ返す） */
export const applyEventToTask = (
  t: Task,
  ev: DeviceEvent,
  ctx: { tagIdByName: (n: string) => string | undefined; nowIso: string; todayStr: string },
): Partial<Task> => {
  const patch: Partial<Task> = {};
  const parsed = parseSyncTitle(ev.title);
  if (parsed.structured) {
    if (parsed.status && parsed.status !== t.status) {
      patch.status = parsed.status;
      patch.completed = parsed.status === 'completed';
      if (parsed.status === 'completed') {
        patch.completedAt = ctx.nowIso;
        patch.completedDate = ctx.todayStr;
      } else {
        patch.completedAt = null;
        patch.completedDate = '';
      }
    }
    if (parsed.letter !== (t.priorityLetter || '') || parsed.number !== (t.priorityNumber ?? null)) {
      patch.priorityLetter = parsed.letter;
      patch.priorityNumber = parsed.number;
      patch.quadrant = getTaskQuadrant(parsed.letter, parsed.number);
    }
  }
  if (parsed.name && parsed.name !== (t.title || '').trim()) patch.title = parsed.name;
  if (DATE_RE.test(ev.date) && ev.date !== t.dueDate) patch.dueDate = ev.date;
  if (ev.allDay) {
    if (t.reminderEnabled || normTime(t.reminderTime)) {
      patch.reminderEnabled = false;
      patch.reminderTime = '';
    }
  } else if (normTime(ev.time) && (!t.reminderEnabled || normTime(t.reminderTime) !== normTime(ev.time))) {
    patch.reminderEnabled = true;
    patch.reminderTime = normTime(ev.time);
    patch.reminderNotified = false;
  }
  const d = parseSyncDescription(ev.description);
  if (d.memo !== (t.notes || '').trim()) patch.notes = d.memo;
  if (d.tagName !== undefined) {
    if (d.tagName === '') {
      if (t.tagId && t.tagId !== BLANK_TAG_ID) patch.tagId = BLANK_TAG_ID;
    } else {
      const id = ctx.tagIdByName(d.tagName);
      if (id && id !== (t.tagId || BLANK_TAG_ID)) patch.tagId = id;
    }
  }
  if (Object.keys(patch).length > 0) patch.updatedAt = ctx.nowIso;
  return patch;
};

export const planCalendarSync = (input: PlanInput): PlanResult => {
  const { events, eventMap, tagNameOf, todayStr, nowIso } = input;
  const stats: SyncStats = { created: 0, updated: 0, pulled: 0, conflicts: 0, unlinked: 0, deleted: 0, pending: 0 };
  const upserts: UpsertItem[] = [];
  const deletes: { taskId: string; eventId: string }[] = [];
  const taskPatches: Record<string, Partial<Task>> = {};
  const unlinked: string[] = [];

  const byEventId = new Map<string, DeviceEvent>();
  const bySyncId = new Map<string, DeviceEvent>();
  for (const ev of events) {
    byEventId.set(ev.eventId, ev);
    const id = parseSyncDescription(ev.description).syncId;
    if (id && !bySyncId.has(id)) bySyncId.set(id, ev);
  }
  const findEvent = (t: Task): DeviceEvent | undefined => {
    const hit = bySyncId.get(syncIdOf(t));
    if (hit) return hit;
    const mapped = eventMap[t.id];
    return mapped ? byEventId.get(mapped) : undefined;
  };

  const syncable = input.tasks.filter((t) => {
    if (t.calendarExported && !t.calSyncHash) return false; // 以前のエクスポート済み（触らない）
    return true;
  });

  // アプリで完全に削除したタスクの予定を消す（目印「ID: …」が一致し、同じ ID のタスクが今も無いものだけ）
  const liveIds = new Set(input.tasks.map((t) => syncIdOf(t)));
  for (const sid of input.tombstones || []) {
    const ev = bySyncId.get(sid);
    if (ev && !liveIds.has(sid) && !deletes.some((d) => d.eventId === ev.eventId)) {
      deletes.push({ taskId: '', eventId: ev.eventId });
      stats.deleted++;
    }
  }

  const patchOf = (id: string) => (taskPatches[id] = taskPatches[id] || {});

  // 1) 取り込み（カレンダー側だけが変わったもの）を先に反映した版のタスク一覧を作る
  const schedule0 = planSchedule(
    syncable.filter((t) => t.status !== 'deleted' && !t.calUnlinked && (eventDateForTask(t) && (findEvent(t) || isInSyncWindow(eventDateForTask(t), todayStr)))),
    { defaultTime: input.defaultTime, durationMin: input.durationMin, tagNameOf },
  );
  const desiredOf = (t: Task, sched: Map<string, ScheduleSlot>) => {
    const slot = sched.get(t.id);
    if (!slot) return null;
    const syncId = syncIdOf(t);
    const tag = tagNameOf(t);
    const content: EventContent = {
      title: buildSyncTitle(t),
      allDay: slot.allDay,
      date: slot.date,
      time: slot.time,
      description: buildSyncDescription(t, { tagLabel: tag, timed: !slot.allDay, time: slot.time, date: slot.date, syncId }),
    };
    return { content, slot, hash: contentHash(content), syncId };
  };

  const working = new Map<string, Task>(input.tasks.map((t) => [t.id, t]));
  const needPush = new Map<string, 'create' | 'update' | 'conflict'>();
  const evOfTask = new Map<string, DeviceEvent>();

  for (const t of syncable) {
    const ev = findEvent(t);
    if (t.status === 'deleted') {
      if (ev && parseSyncDescription(ev.description).syncId) {
        deletes.push({ taskId: t.id, eventId: ev.eventId });
        stats.deleted++;
      }
      continue;
    }
    if (t.calUnlinked) continue;
    const date = eventDateForTask(t);
    if (!date || !(t.title || '').trim()) continue;
    if (ev) {
      evOfTask.set(t.id, ev);
      const evHash = contentHash(ev);
      const base = t.calSyncHash;
      const remoteChanged = !!base && evHash !== base;
      const d0 = desiredOf(t, schedule0);
      const localChanged = d0 ? (base ? d0.hash !== base : d0.hash !== evHash) : false;
      if (remoteChanged && input.pull) {
        if (localChanged) {
          needPush.set(t.id, 'conflict');
          stats.conflicts++;
        } else {
          const patch = applyEventToTask(t, ev, { tagIdByName: input.tagIdByName, nowIso, todayStr });
          Object.assign(patchOf(t.id), patch);
          working.set(t.id, { ...t, ...patch });
          needPush.set(t.id, 'update'); // 取り込んだあと、アプリ共通の書式に整えて書き戻す（同じなら書かない）
          stats.pulled++;
        }
      } else if (remoteChanged && !input.pull) {
        // 閉じるとき: カレンダー側の変更は次に開いたとき取り込むので、ここでは何も書かない
        continue;
      } else if (localChanged) {
        needPush.set(t.id, 'update');
      } else if (!t.calSyncId || !base) {
        const p = patchOf(t.id);
        p.calSyncId = syncIdOf(t);
        p.calSyncHash = base || evHash;
        p.calSyncedAt = nowIso;
        p.calUnlinked = false;
      }
    } else if (t.calSyncHash) {
      // 以前は連携していたのに予定が見つからない
      const age = nowIso && t.calSyncedAt ? Date.parse(nowIso) - Date.parse(t.calSyncedAt) : Number.POSITIVE_INFINITY;
      if (eventMap[t.id] || !(age < MISSING_GRACE_MS)) {
        if (input.pull) {
          patchOf(t.id).calUnlinked = true;
          unlinked.push(t.id);
          stats.unlinked++;
        }
      } else {
        stats.pending++;
      }
    } else if (isInSyncWindow(date, todayStr)) {
      needPush.set(t.id, 'create');
    }
  }

  // 2) 取り込み後のタスクで時刻の並びを決め直し、書き込む予定を作る
  const finalTasks = syncable.map((t) => working.get(t.id) as Task).filter((t) => t.status !== 'deleted' && !t.calUnlinked);
  const sched = planSchedule(
    finalTasks.filter((t) => eventDateForTask(t) && (evOfTask.has(t.id) || needPush.has(t.id) || isInSyncWindow(eventDateForTask(t), todayStr))),
    { defaultTime: input.defaultTime, durationMin: input.durationMin, tagNameOf },
  );
  for (const [taskId, kind] of needPush) {
    const t = working.get(taskId) as Task;
    const d = desiredOf(t, sched);
    if (!d) continue;
    const ev = evOfTask.get(taskId);
    if (ev && contentHash(ev) === d.hash && kind !== 'conflict') {
      const p = patchOf(taskId);
      p.calSyncId = d.syncId;
      p.calSyncHash = d.hash;
      p.calSyncedAt = nowIso;
      p.calUnlinked = false;
      continue;
    }
    upserts.push({
      taskId,
      eventId: ev?.eventId,
      title: d.content.title,
      description: d.content.description,
      allDay: d.slot.allDay,
      date: d.slot.date,
      time: d.slot.time,
      durationMin: d.slot.durationMin,
      hash: d.hash,
      syncId: d.syncId,
      kind: ev ? kind : 'create',
    });
    if (!ev) stats.created++;
    else if (kind !== 'conflict') stats.updated++;
  }
  return { upserts, deletes, taskPatches, unlinked, stats };
};
