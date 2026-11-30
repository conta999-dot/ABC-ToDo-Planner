/**
 * 音声入力の認識結果（日本語の話し言葉）から、タスク内容・重要度・緊急度・実施予定日・通知時刻を取り出す（v0.8.1〜）。
 * AI や外部サービスは使わず、ルールだけで解析する（無料・オフライン）。
 * 例: 「エー3 明日 午後3時 企画書を提出」→ A3 / 明日 / 15:00 / 企画書を提出
 */
import { PriorityLetter } from '../types';

export interface VoiceParsed {
  title: string;
  letter: PriorityLetter;
  number: number | null;
  dueDate: string | null;
  /** 'HH:MM'（通知時刻） */
  time: string | null;
}

const pad = (n: number) => String(n).padStart(2, '0');
const fmt = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toHalf = (s: string) => s.replace(/[Ａ-Ｚａ-ｚ０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));

const KANJI: Record<string, number> = { 〇: 0, 零: 0, 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
const KANA_NUM: Record<string, number> = {
  いち: 1, に: 2, さん: 3, よん: 4, し: 4, ご: 5, ろく: 6, なな: 7, しち: 7, はち: 8, きゅう: 9, く: 9, じゅう: 10,
  イチ: 1, ニ: 2, サン: 3, ヨン: 4, シ: 4, ゴ: 5, ロク: 6, ナナ: 7, シチ: 7, ハチ: 8, キュウ: 9, ク: 9, ジュウ: 10,
};

/** 「3」「三」「十二」「さん」を数にする（1〜99）。読めなければ null */
export const parseJapaneseNumber = (raw: string): number | null => {
  const s = toHalf(raw.trim());
  if (/^\d{1,2}$/.test(s)) return parseInt(s, 10);
  if (KANA_NUM[s] !== undefined) return KANA_NUM[s];
  if (/^[〇零一二三四五六七八九十]{1,3}$/.test(s)) {
    if (s.includes('十')) {
      const [a, b] = s.split('十');
      const tens = a ? KANJI[a] : 1;
      const ones = b ? KANJI[b] : 0;
      if (tens === undefined || ones === undefined) return null;
      return tens * 10 + ones;
    }
    let n = 0;
    for (const ch of s) {
      if (KANJI[ch] === undefined) return null;
      n = n * 10 + KANJI[ch];
    }
    return n;
  }
  return null;
};

const NUM = '(\\d{1,2}|[〇零一二三四五六七八九十]{1,3}|いち|に|さん|よん|し|ご|ろく|なな|しち|はち|きゅう|く|じゅう)';
const LETTER = '([ABCabc]|エー|ビー|シー|えー|びー|しー)';
const letterOf = (s: string): PriorityLetter => {
  if (/^[Aaエえ]/.test(s)) return 'A';
  if (/^[Bbビび]/.test(s)) return 'B';
  return 'C';
};

const WEEKDAYS: Record<string, number> = { 日: 0, 月: 1, 火: 2, 水: 3, 木: 4, 金: 5, 土: 6 };

const addDays = (d: Date, n: number) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};

/** 先頭が「の」「に」「は」など助詞・読点のとき取り除く */
const trimParticles = (s: string) => s.replace(/^[\s　、,，。.のにはでをが]+/, '').replace(/[\s　、,，。.]+$/, '');

export const parseVoiceInput = (text: string, today: Date = new Date()): VoiceParsed => {
  let rest = toHalf((text || '').replace(/\s+/g, ' ')).trim();
  let letter: PriorityLetter = '';
  let number: number | null = null;
  let dueDate: string | null = null;
  let time: string | null = null;
  const cut = (m: RegExpMatchArray) => {
    rest = trimParticles(rest.slice(0, m.index) + ' ' + rest.slice((m.index || 0) + m[0].length));
  };

  // 1) 重要度・緊急度（「重要度A」「緊急度3」と言った場合、または先頭の「A3」「エー3」「ビーの2」）
  let m = rest.match(new RegExp(`重要度\\s*[はをの]?\\s*${LETTER}`));
  if (m) {
    letter = letterOf(m[1]);
    cut(m);
  }
  m = rest.match(new RegExp(`緊急度\\s*[はをの]?\\s*${NUM}`));
  if (m) {
    const n = parseJapaneseNumber(m[1]);
    if (n !== null && n >= 1) {
      number = n;
      cut(m);
    }
  }
  if (!letter && number === null) {
    m = rest.match(new RegExp(`^${LETTER}\\s*[のノ\\-ー]{0,2}\\s*${NUM}(?![0-9ぁ-んァ-ヶ一-龠々])`));
    if (m) {
      const n = parseJapaneseNumber(m[2]);
      if (n !== null && n >= 1 && n <= 20) {
        letter = letterOf(m[1]);
        number = n;
        rest = trimParticles(rest.slice(m[0].length));
      }
    }
    if (!letter) {
      // 数字なしの「Bで」「エー、」などは、後ろが読点・空白のときだけ
      m = rest.match(new RegExp(`^${LETTER}\\s*[、,，]\\s*`));
      if (m) {
        letter = letterOf(m[1]);
        rest = trimParticles(rest.slice(m[0].length));
      }
    }
  }

  // 2) 日付
  const base = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const tryDate = (re: RegExp, f: (m: RegExpMatchArray) => Date | null): boolean => {
    const mm = rest.match(re);
    if (!mm) return false;
    const d = f(mm);
    if (!d) return false;
    dueDate = fmt(d);
    cut(mm);
    return true;
  };
  tryDate(/(\d{4})[\/\-年](\d{1,2})[\/\-月](\d{1,2})日?/, (x) => new Date(+x[1], +x[2] - 1, +x[3])) ||
    tryDate(/(\d{1,2})月(\d{1,2})日/, (x) => {
      let d = new Date(base.getFullYear(), +x[1] - 1, +x[2]);
      if (d < base) d = new Date(base.getFullYear() + 1, +x[1] - 1, +x[2]);
      return d;
    }) ||
    tryDate(/(\d{1,2})\/(\d{1,2})(?![0-9])/, (x) => {
      let d = new Date(base.getFullYear(), +x[1] - 1, +x[2]);
      if (d < base) d = new Date(base.getFullYear() + 1, +x[1] - 1, +x[2]);
      return d;
    }) ||
    tryDate(/明後日|あさって/, () => addDays(base, 2)) ||
    tryDate(/明日|あした|あす/, () => addDays(base, 1)) ||
    tryDate(/今日|本日|きょう/, () => base) ||
    tryDate(/(\d{1,2})日後/, (x) => addDays(base, +x[1])) ||
    tryDate(/(来週|再来週|今週)の?([日月火水木金土])曜日?/, (x) => {
      const wd = WEEKDAYS[x[2]];
      const monday = addDays(base, -((base.getDay() + 6) % 7));
      const weekOffset = x[1] === '今週' ? 0 : x[1] === '来週' ? 7 : 14;
      return addDays(monday, weekOffset + ((wd + 6) % 7));
    }) ||
    tryDate(/(?<![来再今])([日月火水木金土])曜日?(?=[のにまでは、\s]|$)/, (x) => {
      const wd = WEEKDAYS[x[1]];
      const diff = (wd - base.getDay() + 7) % 7;
      return addDays(base, diff);
    }) ||
    tryDate(/来週/, () => addDays(base, 7)) ||
    tryDate(/(?<![0-9月])(\d{1,2})日(?![間後])/, (x) => {
      let d = new Date(base.getFullYear(), base.getMonth(), +x[1]);
      if (d < base) d = new Date(base.getFullYear(), base.getMonth() + 1, +x[1]);
      return d.getDate() === +x[1] ? d : null;
    });

  // 3) 時刻（通知時刻になる）
  const clock = (h: number, mi: number, ampm: string | undefined) => {
    if (ampm === '午後' && h < 12) h += 12;
    if (ampm === '午前' && h === 12) h = 0;
    if (h > 23 || mi > 59) return null;
    return `${pad(h)}:${pad(mi)}`;
  };
  let mt = rest.match(/(午前|午後)?\s*(\d{1,2})時\s*(半|(\d{1,2})分)?/);
  if (mt) {
    const t = clock(+mt[2], mt[3] === '半' ? 30 : mt[4] ? +mt[4] : 0, mt[1]);
    if (t) {
      time = t;
      cut(mt);
    }
  }
  if (!time) {
    mt = rest.match(/(午前|午後)?\s*(\d{1,2}):(\d{2})/);
    if (mt) {
      const t = clock(+mt[2], +mt[3], mt[1]);
      if (t) {
        time = t;
        cut(mt);
      }
    }
  }

  const title = trimParticles(rest) || (text || '').trim();
  return { title, letter, number, dueDate, time };
};

/** クイック入力欄に入れる文字列（先頭に「B2 」などの明示を付ける）。日付と時刻は別に設定する */
export const voiceToQuickText = (v: VoiceParsed): string => {
  const prio = `${v.letter}${v.number ?? ''}`;
  return prio ? `${prio} ${v.title}` : v.title;
};
