import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DeviceEvent, MAX_STAGGER_MIN, PlanInput, UpsertItem, buildSyncDescription, buildSyncTitle, contentHash, deriveSyncId,
  normalizeDescription, parseSyncDescription, parseSyncTitle, planCalendarSync, planSchedule,
} from './calSync';
import type { Task } from '../types';

const NOW = '2026-11-30T07:00:00.000Z';
const mk = (o: Partial<Task> & { id: string }): Task => ({
  userId: 'u', title: o.id, notes: '', priorityLetter: 'B', priorityNumber: 1, quadrant: 'II', dueDate: '2026-12-01',
  reminderTime: '08:00', reminderEnabled: true, reminderNotified: false, completed: false, status: 'pending',
  completedAt: null, createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-20T00:00:00.000Z', ...o,
});
const tagNames: Record<string, string> = { 'tag-work': '仕事', 'tag-private': 'プライベート' };
const base = (tasks: Task[], events: DeviceEvent[] = [], extra: Partial<PlanInput> = {}): PlanInput => ({
  tasks, events, eventMap: {}, tagNameOf: (t) => (t.tagId ? tagNames[t.tagId] : undefined),
  tagIdByName: (n) => Object.entries(tagNames).find(([, v]) => v === n)?.[0],
  defaultTime: '08:00', durationMin: 30, todayStr: '2026-11-30', nowIso: NOW, pull: true, ...extra,
});
let evSeq = 100;
const toEvent = (u: UpsertItem, eventId?: string): DeviceEvent => ({
  eventId: eventId || u.eventId || String(evSeq++), title: u.title, allDay: u.allDay, date: u.date, time: u.time,
  description: u.description, durationMin: u.durationMin,
});
/** プランを「書き込んだ」あとの状態（タスクのメタデータ・予定一覧）を作る */
const commit = (tasks: Task[], events: DeviceEvent[], plan: ReturnType<typeof planCalendarSync>) => {
  const evs = [...events];
  const patches = { ...plan.taskPatches };
  for (const u of plan.upserts) {
    const e = toEvent(u);
    const i = evs.findIndex((x) => x.eventId === u.eventId);
    if (i >= 0) evs[i] = e; else evs.push(e);
    patches[u.taskId] = { ...(patches[u.taskId] || {}), calSyncId: u.syncId, calSyncHash: u.hash, calSyncedAt: NOW, calUnlinked: false };
  }
  return { tasks: tasks.map((t) => ({ ...t, ...(patches[t.id] || {}) })), events: evs };
};

test('sync id is 8 chars, deterministic, and practically collision-free', () => {
  assert.equal(deriveSyncId('abc'), deriveSyncId('abc'));
  const seen = new Set<string>();
  for (let i = 0; i < 20000; i++) {
    const id = deriveSyncId(`${i}-${Math.random()}`);
    assert.match(id, /^[0-9a-z]{8}$/);
    seen.add(id);
  }
  assert.ok(seen.size >= 19998);
});

test('title: [記号] 重要度緊急度 内容（アプリの達成状況記号）, and round trip', () => {
  const t = mk({ id: 'a', title: '企画書を提出', priorityLetter: 'A', priorityNumber: 1 });
  // 未達成は [　]（全角スペース U+3000）
  assert.equal(buildSyncTitle(t), '[\u3000] A1 企画書を提出');
  assert.equal(buildSyncTitle({ ...t, status: 'completed' }), '[✓] A1 企画書を提出');
  assert.equal(buildSyncTitle({ ...t, status: 'postponed' }), '[→] A1 企画書を提出');
  assert.equal(buildSyncTitle({ ...t, status: 'delegated' }), '[○] A1 企画書を提出');
  assert.equal(buildSyncTitle({ ...t, status: 'in_progress' }), '[・] A1 企画書を提出');
  assert.equal(buildSyncTitle(mk({ id: 'b', title: '3Dプリンター', priorityLetter: '', priorityNumber: null })), '[\u3000] 3Dプリンター');
  assert.equal(buildSyncTitle(mk({ id: 'b2', title: '3Dプリンター', status: 'delegated', priorityLetter: '', priorityNumber: null })), '[○] 3Dプリンター');
  // 読み取り: かっこの中が達成状況
  assert.deepEqual(parseSyncTitle('[✓] A1 企画書を提出'), { structured: true, status: 'completed', letter: 'A', number: 1, name: '企画書を提出' });
  assert.deepEqual(parseSyncTitle('[⇢] B2 会議'), { structured: true, status: 'postponed', letter: 'B', number: 2, name: '会議' });
  assert.deepEqual(parseSyncTitle('[◯] C3 電話'), { structured: true, status: 'delegated', letter: 'C', number: 3, name: '電話' });
  assert.deepEqual(parseSyncTitle('[・] A案の検討'), { structured: true, status: 'in_progress', letter: '', number: null, name: 'A案の検討' });
  assert.equal(parseSyncTitle('［✔］ 5 見積もり').status, 'completed');
  assert.equal(parseSyncTitle('［✔］ 5 見積もり').number, 5);
  // 空欄の [　] [ ] [] [全角空欄] はどれも未達成（重要度があってもなくても）
  for (const head of ['[\u3000]', '[ ]', '[]', '［\u3000］', '[  ]', '[\u2003]', '[\u2007]', '[\u2800]', '[\u3164]']) {
    const r1 = parseSyncTitle(`${head} 企画書を提出`);
    assert.deepEqual([r1.structured, r1.status, r1.letter, r1.number, r1.name], [true, 'pending', '', null, '企画書を提出'], head);
    const r2 = parseSyncTitle(`${head} A1 企画書を提出`);
    assert.deepEqual([r2.structured, r2.status, r2.letter, r2.number, r2.name], [true, 'pending', 'A', 1, '企画書を提出'], head);
  }
  // かっこがない自由な題名・かっこの中が記号でない題名は、内容だけ
  assert.equal(parseSyncTitle('自由に書いた題名').structured, false);
  assert.equal(parseSyncTitle('3Dプリンター').structured, false);
  assert.equal(parseSyncTitle('A案の検討').structured, false);
  assert.equal(parseSyncTitle('[重要] 資料作成').structured, false);
  assert.equal(parseSyncTitle('[重要] 資料作成').name, '[重要] 資料作成');
  assert.equal(parseSyncTitle('○○商事に連絡').structured, false);
  // 「○ 買う」という題名のタスクも誤認しない（往復しても未達成のまま）
  const circle = mk({ id: 'c', title: '○ 買う', priorityLetter: '', priorityNumber: null });
  assert.equal(buildSyncTitle(circle), '[\u3000] ○ 買う');
  const rc = parseSyncTitle(buildSyncTitle(circle));
  assert.deepEqual([rc.status, rc.letter, rc.number, rc.name], ['pending', '', null, '○ 買う']);
  const rc2 = parseSyncTitle(buildSyncTitle({ ...circle, status: 'completed', priorityLetter: 'B', priorityNumber: 1 }));
  assert.deepEqual([rc2.status, rc2.letter, rc2.number, rc2.name], ['completed', 'B', 1, '○ 買う']);
  // 題名にかっこがあるタスクも往復できる
  const br = parseSyncTitle(buildSyncTitle(mk({ id: 'd', title: '[重要] 資料', status: 'postponed' })));
  assert.deepEqual([br.status, br.name], ['postponed', '[重要] 資料']);
  // 旧形式 v0.8.1（かっこなし）も読める
  assert.deepEqual(parseSyncTitle('✓ A1 企画書を提出'), { structured: true, status: 'completed', letter: 'A', number: 1, name: '企画書を提出' });
  assert.deepEqual(parseSyncTitle('A1 企画書'), { structured: true, status: 'pending', letter: 'A', number: 1, name: '企画書' });
  // 旧形式 v0.8.0（【済】）も読める
  assert.deepEqual(parseSyncTitle('【済】A1 企画書を提出'), { structured: true, status: 'completed', letter: 'A', number: 1, name: '企画書を提出' });
  const p = parseSyncTitle('【未】3Dプリンター');
  assert.deepEqual([p.status, p.letter, p.number, p.name], ['pending', '', null, '3Dプリンター']);
  const q = parseSyncTitle('【進行中】A案の検討');
  assert.deepEqual([q.status, q.letter, q.number, q.name], ['in_progress', '', null, 'A案の検討']);
  // 往復
  for (const st of ['pending', 'completed', 'postponed', 'delegated', 'in_progress'] as const) {
    for (const [L, N] of [['B', 4], ['', null]] as const) {
      const tt = mk({ id: 'r', title: 'ご挨拶に行く', status: st, priorityLetter: L, priorityNumber: N });
      const r = parseSyncTitle(buildSyncTitle(tt));
      assert.deepEqual([r.status, r.letter, r.number, r.name], [st, L, N, 'ご挨拶に行く']);
    }
  }
});

test('description: memo + separator + tag/date/id; parse back; HTML-ified text is normalized', () => {
  const t = mk({ id: 'a', notes: '資料を\n集める', status: 'completed', completedDate: '2026-12-01' });
  const d = buildSyncDescription(t, { tagLabel: '仕事', timed: true, time: '08:00', date: '2026-12-01', syncId: 'k3f9a2xz' });
  assert.match(d, /^資料を\n集める\n\n──────\nタグ: 仕事\n実施予定: 2026\/12\/01 08:00\n完了日: 2026\/12\/01\nID: k3f9a2xz$/);
  assert.deepEqual(parseSyncDescription(d), { memo: '資料を\n集める', syncId: 'k3f9a2xz', tagName: '仕事' });
  const html = d.replace(/\n/g, '<br>');
  assert.deepEqual(parseSyncDescription(html).syncId, 'k3f9a2xz');
  assert.equal(normalizeDescription('<p>a&amp;b</p>\r\n<div>c</div>'), 'a&b\n\nc');
  // タグなし・メモなし
  const d2 = buildSyncDescription(mk({ id: 'z' }), { timed: false, time: '', date: '2026-12-01', syncId: 'aaaaaaaa' });
  assert.equal(parseSyncDescription(d2).tagName, '');
  assert.equal(parseSyncDescription(d2).memo, '');
  // メモの途中の「ID:」は無視される
  const d3 = buildSyncDescription(mk({ id: 'y', notes: 'ID: 12345678\nとメモ' }), { timed: false, time: '', date: '2026-12-01', syncId: 'bbbbbbbb' });
  assert.equal(parseSyncDescription(d3).syncId, 'bbbbbbbb');
  assert.equal(parseSyncDescription(d3).memo, 'ID: 12345678\nとメモ');
});

test('schedule: default-time tasks are staggered by importance→urgency→tag→name; explicit times and all-day untouched', () => {
  const tasks = [
    mk({ id: 'c1', title: 'ccc', priorityLetter: 'C', priorityNumber: 1 }),
    mk({ id: 'b2', title: 'bbb', priorityNumber: 2 }),
    mk({ id: 'b1w', title: 'zzz', priorityNumber: 1, tagId: 'tag-work' }),
    mk({ id: 'b1p', title: 'yyy', priorityNumber: 1, tagId: 'tag-private' }),
    mk({ id: 'b1n', title: 'xxx', priorityNumber: 1 }),
    mk({ id: 'a3', title: 'aaa', priorityLetter: 'A', priorityNumber: 3 }),
    mk({ id: 'ex', reminderTime: '09:15' }),
    mk({ id: 'nt', reminderEnabled: false, reminderTime: '' }),
    mk({ id: 'other-day', dueDate: '2026-12-02', priorityNumber: 9 }),
  ];
  const s = planSchedule(tasks, { defaultTime: '08:00', durationMin: 30, tagNameOf: (t) => (t.tagId ? tagNames[t.tagId] : undefined) });
  const order = ['a3', 'b1p', 'b1w', 'b1n', 'b2', 'c1'];
  order.forEach((id, i) => assert.equal(s.get(id)?.time, `08:${String(i).padStart(2, '0')}`, id));
  assert.equal(s.get('ex')?.time, '09:15');
  assert.equal(s.get('ex')?.durationMin, 30);
  assert.equal(s.get('nt')?.allDay, true);
  assert.equal(s.get('other-day')?.time, '08:00');
  // 上限
  const many = Array.from({ length: 80 }, (_, i) => mk({ id: `m${i}`, priorityNumber: i + 1 }));
  const ms = planSchedule(many, { defaultTime: '08:00', durationMin: 30, tagNameOf: () => undefined });
  assert.equal(ms.get('m79')?.time, `08:${MAX_STAGGER_MIN}`);
});

test('plan: creates events for new tasks in the window, then is stable (no duplicates, no rewrites)', () => {
  const tasks = [mk({ id: 't1', title: '会議', priorityLetter: 'A', priorityNumber: 1 }), mk({ id: 't2', title: '買い物', reminderEnabled: false, reminderTime: '' })];
  const p1 = planCalendarSync(base(tasks));
  assert.equal(p1.upserts.length, 2);
  assert.equal(p1.stats.created, 2);
  const t1u = p1.upserts.find((u) => u.taskId === 't1')!;
  assert.equal(t1u.title, '[\u3000] A1 会議');
  assert.equal(t1u.time, '08:00');
  assert.equal(t1u.allDay, false);
  assert.equal(p1.upserts.find((u) => u.taskId === 't2')!.allDay, true);
  const c = commit(tasks, [], p1);
  const p2 = planCalendarSync(base(c.tasks, c.events));
  assert.equal(p2.upserts.length, 0);
  assert.equal(p2.deletes.length, 0);
  assert.equal(p2.stats.pulled + p2.stats.conflicts + p2.stats.unlinked, 0);
});

test('plan: window, legacy-exported and empty-title tasks are skipped', () => {
  const tasks = [
    mk({ id: 'old', dueDate: '2026-01-01' }),
    mk({ id: 'far', dueDate: '2027-06-01' }),
    mk({ id: 'legacy', status: 'completed', calendarExported: true, completedDate: '2026-12-01' }),
    mk({ id: 'blank', title: '  ' }),
    mk({ id: 'nodate', dueDate: '' }),
    mk({ id: 'ok' }),
  ];
  const p = planCalendarSync(base(tasks));
  assert.deepEqual(p.upserts.map((u) => u.taskId), ['ok']);
});

test('plan: app-side change is pushed as an update', () => {
  const tasks = [mk({ id: 't1', title: '会議' })];
  let c = commit(tasks, [], planCalendarSync(base(tasks)));
  const edited = c.tasks.map((t) => ({ ...t, title: '会議（改）', notes: 'メモ', tagId: 'tag-work' }));
  const p = planCalendarSync(base(edited, c.events));
  assert.equal(p.upserts.length, 1);
  assert.equal(p.upserts[0].kind, 'update');
  assert.equal(p.upserts[0].eventId, c.events[0].eventId);
  assert.match(p.upserts[0].description, /^メモ\n\n──────\nタグ: 仕事/);
  assert.equal(p.stats.updated, 1);
});

test('plan: calendar-side edits are pulled into the task (title/status/priority/date/time/memo/tag)', () => {
  const tasks = [mk({ id: 't1', title: '会議', priorityLetter: 'B', priorityNumber: 2 })];
  const c = commit(tasks, [], planCalendarSync(base(tasks)));
  const ev = { ...c.events[0], title: '【済】A5 会議の準備', date: '2026-12-03', time: '10:30', description: '持ち物を確認\n\n──────\nタグ: 仕事\n実施予定: 2026/12/03 10:30\nID: ' + deriveSyncId('t1') };
  const p = planCalendarSync(base(c.tasks, [ev]));
  const patch = p.taskPatches['t1'];
  assert.equal(patch.title, '会議の準備');
  assert.equal(patch.status, 'completed');
  assert.equal(patch.completed, true);
  assert.equal(patch.priorityLetter, 'A');
  assert.equal(patch.priorityNumber, 5);
  assert.equal(patch.quadrant, 'I');
  assert.equal(patch.dueDate, '2026-12-03');
  assert.equal(patch.reminderTime, '10:30');
  assert.equal(patch.notes, '持ち物を確認');
  assert.equal(patch.tagId, 'tag-work');
  assert.equal(p.stats.pulled, 1);
  assert.equal(p.stats.conflicts, 0);
  // 取り込み後は書式を整えて書き戻す（題名が正しい形に）
  assert.equal(p.upserts.length, 1);
  assert.equal(p.upserts[0].title, '[✓] A5 会議の準備');
  assert.equal(p.upserts[0].time, '10:30');
  // 閉じるとき（pull=false）は取り込まず、何も書かない
  const closing = planCalendarSync(base(c.tasks, [ev], { pull: false }));
  assert.equal(closing.upserts.length, 0);
  assert.deepEqual(closing.taskPatches, {});
  // 終日に変えたら通知なし
  const ev2 = { ...c.events[0], allDay: true, time: '' };
  const p2 = planCalendarSync(base(c.tasks, [ev2]));
  assert.equal(p2.taskPatches['t1'].reminderEnabled, false);
  assert.equal(p2.taskPatches['t1'].reminderTime, '');
});

test('migration: existing v0.8.0 events (【済】…) are rewritten to the symbol title on the next sync, without touching the task', () => {
  const tasks = [mk({ id: 't1', title: '会議', priorityLetter: 'B', priorityNumber: 2, status: 'completed', completed: true, completedDate: '2026-12-01' })];
  const c = commit(tasks, [], planCalendarSync(base(tasks)));
  const oldEv = { ...c.events[0], title: '【済】B2 会議' };
  const oldTasks = c.tasks.map((t) => ({ ...t, calSyncHash: contentHash(oldEv) }));
  for (const pull of [true, false]) {
    const p = planCalendarSync(base(oldTasks, [oldEv], { pull }));
    assert.equal(p.upserts.length, 1, `pull=${pull}`);
    assert.equal(p.upserts[0].title, '[✓] B2 会議');
    assert.equal(p.upserts[0].eventId, oldEv.eventId);
    assert.equal(p.taskPatches['t1']?.title, undefined);
    assert.equal(p.taskPatches['t1']?.status, undefined);
  }
  // v0.8.1 形式（かっこなし）の予定も同様に一度だけ書き換わる
  const ev081 = { ...c.events[0], title: '✓ B2 会議' };
  const t081 = c.tasks.map((t) => ({ ...t, calSyncHash: contentHash(ev081) }));
  const p081 = planCalendarSync(base(t081, [ev081]));
  assert.equal(p081.upserts.length, 1);
  assert.equal(p081.upserts[0].title, '[✓] B2 会議');
  const c081 = commit(t081, [ev081], p081);
  assert.equal(planCalendarSync(base(c081.tasks, c081.events)).upserts.length, 0);
  // 書き込み後は安定（もう更新しない）
  const p1 = planCalendarSync(base(oldTasks, [oldEv]));
  const c2 = commit(oldTasks, [oldEv], p1);
  assert.equal(planCalendarSync(base(c2.tasks, c2.events)).upserts.length, 0);
});

test('plan: both sides changed → app wins and it is counted', () => {
  const tasks = [mk({ id: 't1', title: '会議' })];
  const c = commit(tasks, [], planCalendarSync(base(tasks)));
  const local = c.tasks.map((t) => ({ ...t, notes: 'アプリで書いたメモ' }));
  const ev = { ...c.events[0], title: '[ ] B1 カレンダーで変えた' };
  const p = planCalendarSync(base(local, [ev]));
  assert.equal(p.stats.conflicts, 1);
  assert.equal(p.upserts.length, 1);
  assert.equal(p.upserts[0].kind, 'conflict');
  assert.equal(p.upserts[0].title, '[\u3000] B1 会議');
  assert.equal(p.taskPatches['t1']?.title, undefined);
});

test('plan: event deleted in the calendar → unlink (task kept); other device not yet arrived → wait', () => {
  const tasks = [mk({ id: 't1' })];
  const c = commit(tasks, [], planCalendarSync(base(tasks)));
  // この端末が作った（対応表あり）予定が消えた → 連携解除
  const p = planCalendarSync(base(c.tasks, [], { eventMap: { t1: '100' } }));
  assert.equal(p.stats.unlinked, 1);
  assert.equal(p.taskPatches['t1'].calUnlinked, true);
  assert.equal(p.upserts.length, 0);
  assert.deepEqual(p.deletes, []);
  // 他の端末が作った予定（対応表なし）で、まだ最近 → まだ待つ（重複作成も解除もしない）
  const p2 = planCalendarSync(base(c.tasks, []));
  assert.equal(p2.stats.pending, 1);
  assert.equal(p2.stats.unlinked, 0);
  assert.equal(p2.upserts.length, 0);
  // 24時間以上たっても無ければ解除
  const old = c.tasks.map((t) => ({ ...t, calSyncedAt: '2026-11-28T00:00:00.000Z' }));
  assert.equal(planCalendarSync(base(old, [])).stats.unlinked, 1);
  // 連携解除したタスクは書き戻さない・作り直さない
  const unl = c.tasks.map((t) => ({ ...t, calUnlinked: true }));
  const p3 = planCalendarSync(base(unl, c.events));
  assert.equal(p3.upserts.length, 0);
});

test('plan: another device finds the existing event by ID and adopts it without duplicating', () => {
  const tasks = [mk({ id: 't1', title: '会議' })];
  const c = commit(tasks, [], planCalendarSync(base(tasks)));
  const noMeta = c.tasks.map((t) => ({ ...t, calSyncId: undefined, calSyncHash: undefined, calSyncedAt: undefined }));
  const p = planCalendarSync(base(noMeta, c.events));
  assert.equal(p.upserts.length, 0);
  assert.equal(p.taskPatches['t1'].calSyncHash, contentHash(c.events[0]));
  assert.equal(p.stats.created, 0);
});

test('plan: ID line removed by the user → still found through the device event map (no duplicate)', () => {
  const tasks = [mk({ id: 't1' })];
  const c = commit(tasks, [], planCalendarSync(base(tasks)));
  const ev = { ...c.events[0], description: '' };
  const p = planCalendarSync(base(c.tasks, [ev], { eventMap: { t1: ev.eventId } }));
  assert.equal(p.stats.created, 0);
  assert.equal(p.upserts.length, 1);
  assert.equal(p.upserts[0].eventId, ev.eventId);
  assert.match(p.upserts[0].description, /ID: [0-9a-z]{8}$/);
});

test('plan: deleted task removes only its own ID-marked event', () => {
  const tasks = [mk({ id: 't1' })];
  const c = commit(tasks, [], planCalendarSync(base(tasks)));
  const del = c.tasks.map((t) => ({ ...t, status: 'deleted' as const }));
  const p = planCalendarSync(base(del, c.events));
  assert.deepEqual(p.deletes, [{ taskId: 't1', eventId: c.events[0].eventId }]);
  // ID の無い予定は消さない
  const plain = [{ ...c.events[0], description: 'ふつうの予定' }];
  assert.equal(planCalendarSync(base(del, plain)).deletes.length, 0);
});

test('plan: Google reformatting the description (HTML / CRLF) is not seen as a remote change', () => {
  const tasks = [mk({ id: 't1', notes: '行1\n行2' })];
  const c = commit(tasks, [], planCalendarSync(base(tasks)));
  const ev = { ...c.events[0], description: c.events[0].description.replace(/\n/g, '<br>\r\n') };
  const p = planCalendarSync(base(c.tasks, [ev]));
  assert.equal(p.stats.pulled, 0);
  assert.equal(p.upserts.length, 0);
});

test('plan: a task removed in the app (tombstone) removes only its own ID-marked event', () => {
  const t = mk({ id: 'gone' });
  const c = commit([t], [], planCalendarSync(base([t])));
  const p = planCalendarSync(base([], c.events, { tombstones: [deriveSyncId('gone'), 'zzzzzzzz'] }));
  assert.deepEqual(p.deletes, [{ taskId: '', eventId: c.events[0].eventId }]);
  // 同じIDのタスクが今もあれば消さない
  assert.equal(planCalendarSync(base(c.tasks, c.events, { tombstones: [deriveSyncId('gone')] })).deletes.length, 0);
});
