import { Capacitor, registerPlugin } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';

/**
 * 「アプリを開く通知」（Android のみ、v0.9.1〜）。決めた時間帯に、決めた間隔で
 * 「今日の未達成 N件」を通知する。押すとアプリがデイリーを開く。
 * 端末内の WorkManager だけで動き、追加の権限は不要（通知の許可のみ）。正確な時刻のアラームは使わないので、
 * 通知は数分〜十数分ずれることがあり、電池の節約機能で遅れることもある。
 */
export interface OpenPromptSettings {
  enabled: boolean;
  start: string; // HH:MM
  end: string; // HH:MM
  interval: number; // 分
}

interface OpenPromptPlugin {
  configure(options: OpenPromptSettings): Promise<void>;
  get(): Promise<OpenPromptSettings>;
  notifyNow(): Promise<{ posted: boolean }>;
}

const Native = registerPlugin<OpenPromptPlugin>('OpenPrompt');

export const OPEN_PROMPT_INTERVALS = [30, 60, 90, 120, 180, 240];
export const DEFAULT_OPEN_PROMPT: OpenPromptSettings = { enabled: false, start: '08:00', end: '21:00', interval: 60 };
const KEY = 'abc_open_prompt_settings';

export const isOpenPromptPlatform = () => Capacitor.getPlatform() === 'android';

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/** 保存してある値を安全な形にそろえる（不正な値は既定値に戻す） */
export const normalizeOpenPrompt = (v: Partial<OpenPromptSettings> | null | undefined): OpenPromptSettings => {
  const d = DEFAULT_OPEN_PROMPT;
  const start = v?.start && HHMM.test(v.start) ? v.start : d.start;
  const end = v?.end && HHMM.test(v.end) ? v.end : d.end;
  const interval = typeof v?.interval === 'number' && v.interval >= 15 && v.interval <= 720 ? Math.round(v.interval) : d.interval;
  return { enabled: v?.enabled === true, start, end, interval };
};

/** 設定の入力の問題（なければ空文字）。終了は開始より後、間隔は 15 分以上 */
export const validateOpenPrompt = (v: OpenPromptSettings): string => {
  if (!HHMM.test(v.start) || !HHMM.test(v.end)) return '時刻は「時:分」で入力してください。';
  if (minutes(v.end) <= minutes(v.start)) return '終了時刻は開始時刻より後にしてください。';
  if (v.interval < 15) return '間隔は 15 分以上にしてください。';
  return '';
};

/** 時間帯の中で通知が出る時刻の一覧（確認用の表示） */
export const openPromptSlots = (v: OpenPromptSettings): string[] => {
  const out: string[] = [];
  if (validateOpenPrompt(v)) return out;
  for (let m = minutes(v.start); m <= minutes(v.end); m += v.interval) {
    out.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
  }
  return out;
};

export const loadOpenPrompt = (): OpenPromptSettings => {
  try {
    return normalizeOpenPrompt(JSON.parse(localStorage.getItem(KEY) || 'null'));
  } catch {
    return { ...DEFAULT_OPEN_PROMPT };
  }
};

export const saveOpenPrompt = (v: OpenPromptSettings) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(v));
  } catch {
    // ignore
  }
};

/** ネイティブ（WorkManager）へ設定を反映する。不正な設定のときは無効として扱う */
export const applyOpenPrompt = async (v: OpenPromptSettings): Promise<void> => {
  if (!isOpenPromptPlatform()) return;
  try {
    await Native.configure({ ...v, enabled: v.enabled && !validateOpenPrompt(v) });
  } catch {
    // ignore
  }
};

/** 通知の許可を確認し、なければ求める。許可されたら true */
export const ensureNotificationPermission = async (): Promise<boolean> => {
  try {
    let p = await LocalNotifications.checkPermissions();
    if (p.display === 'granted') return true;
    if (p.display === 'denied') return false;
    p = await LocalNotifications.requestPermissions();
    return p.display === 'granted';
  } catch {
    return false;
  }
};

export const sendOpenPromptTest = async (): Promise<boolean> => {
  if (!isOpenPromptPlatform()) return false;
  try {
    return (await Native.notifyNow()).posted === true;
  } catch {
    return false;
  }
};
