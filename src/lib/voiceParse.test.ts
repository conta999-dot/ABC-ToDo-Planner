import test from 'node:test';
import assert from 'node:assert/strict';
import { parseJapaneseNumber, parseVoiceInput, voiceToQuickText } from './voiceParse';

// 2026-11-30 は月曜日
const today = new Date(2026, 10, 30);
const p = (s: string) => parseVoiceInput(s, today);

test('japanese numbers', () => {
  assert.equal(parseJapaneseNumber('3'), 3);
  assert.equal(parseJapaneseNumber('３'), 3);
  assert.equal(parseJapaneseNumber('三'), 3);
  assert.equal(parseJapaneseNumber('十二'), 12);
  assert.equal(parseJapaneseNumber('十'), 10);
  assert.equal(parseJapaneseNumber('二十'), 20);
  assert.equal(parseJapaneseNumber('さん'), 3);
  assert.equal(parseJapaneseNumber('abc'), null);
});

test('priority + date + time + title', () => {
  assert.deepEqual(p('エー3 明日 午後3時 企画書を提出'), { title: '企画書を提出', letter: 'A', number: 3, dueDate: '2026-12-01', time: '15:00' });
  assert.deepEqual(p('B2 企画書を提出'), { title: '企画書を提出', letter: 'B', number: 2, dueDate: null, time: null });
  assert.deepEqual(p('ビーの二 買い物に行く'), { title: '買い物に行く', letter: 'B', number: 2, dueDate: null, time: null });
  assert.deepEqual(p('重要度Aの緊急度1で歯医者の予約を取る'), { title: '歯医者の予約を取る', letter: 'A', number: 1, dueDate: null, time: null });
  assert.deepEqual(p('緊急度5 見積もりを送る'), { title: '見積もりを送る', letter: '', number: 5, dueDate: null, time: null });
});

test('dates', () => {
  assert.equal(p('明後日 会議').dueDate, '2026-12-02');
  assert.equal(p('今日 洗濯').dueDate, '2026-11-30');
  assert.equal(p('12月5日に資料作成').dueDate, '2026-12-05');
  assert.equal(p('12月5日に資料作成').title, '資料作成');
  assert.equal(p('1月10日 初詣').dueDate, '2027-01-10');
  assert.equal(p('12/24 ケーキ予約').dueDate, '2026-12-24');
  assert.equal(p('来週の金曜日 発表').dueDate, '2026-12-11');
  assert.equal(p('来週の月曜 朝会').dueDate, '2026-12-07');
  assert.equal(p('金曜日までに報告書').dueDate, '2026-12-04');
  assert.equal(p('3日後 返却').dueDate, '2026-12-03');
  assert.equal(p('15日 支払い').dueDate, '2026-12-15');
  assert.equal(p('2027年1月5日 申請').dueDate, '2027-01-05');
});

test('time', () => {
  assert.equal(p('明日の10時に歯医者').time, '10:00');
  assert.equal(p('明日の10時に歯医者').title, '歯医者');
  assert.equal(p('午後3時半 電話').time, '15:30');
  assert.equal(p('午前9時15分 朝会').time, '09:15');
  assert.equal(p('18:30 夕食').time, '18:30');
  assert.equal(p('14時 打ち合わせ').time, '14:00');
});

test('does not misread normal titles', () => {
  const r = p('3Dプリンターの設計');
  assert.deepEqual([r.letter, r.number, r.title], ['', null, '3Dプリンターの設計']);
  assert.equal(p('A案の検討').letter, '');
  assert.equal(p('A案の検討').title, 'A案の検討');
  assert.equal(p('会議資料を準備する').dueDate, null);
  const t = p('2階の掃除');
  assert.equal(t.title, '2階の掃除');
  assert.equal(t.dueDate, null);
  assert.equal(p('').title, '');
});

test('quick text', () => {
  assert.equal(voiceToQuickText(p('エー3 明日 企画書')), 'A3 企画書');
  assert.equal(voiceToQuickText(p('買い物')), '買い物');
  assert.equal(voiceToQuickText(p('緊急度5 見積もり')), '5 見積もり');
});
