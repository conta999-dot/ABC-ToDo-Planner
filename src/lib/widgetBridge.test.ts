import test from 'node:test';
import assert from 'node:assert/strict';
import { Task } from '../types';
import { applyWidgetEdits, buildWidgetSnapshot, widgetSnapshotPlan } from './widgetBridge';

const NOW = Date.parse('2026-12-01T09:00:00.000Z');
const mk = (o: Partial<Task>): Task => ({
  id: 't1', userId: 'u', title: '会議', notes: '', priorityLetter: 'B', priorityNumber: 1, quadrant: 'II', dueDate: '2026-12-01',
  reminderTime: '08:00', reminderEnabled: true, reminderNotified: false, completed: false, status: 'pending', completedAt: null,
  createdAt: '2026-11-01T00:00:00.000Z', updatedAt: '2026-11-30T00:00:00.000Z', ...o,
} as Task);

test('snapshot: short keys, no deleted, no old completed', () => {
  const tasks = [
    mk({ id: 'a' }),
    mk({ id: 'b', status: 'deleted' }),
    mk({ id: 'c', status: 'completed', completedAt: '2026-11-01T00:00:00.000Z' }),
    mk({ id: 'd', status: 'completed', completedAt: '2026-11-30T00:00:00.000Z', priorityNumber: null }),
  ];
  const s = JSON.parse(buildWidgetSnapshot(tasks, NOW));
  assert.deepEqual(s.tasks.map((t: { id: string }) => t.id), ['a', 'd']);
  assert.deepEqual(Object.keys(s.tasks[0]).sort(), ['d', 'id', 'l', 'n', 's', 't', 'u']);
  assert.equal(s.tasks[1].n, null);
});

test('apply: status → completed sets completion fields; priority recomputes quadrant', () => {
  const r = applyWidgetEdits([mk({})], [{ taskId: 't1', status: 'completed', at: NOW - 1000 }], '2026-12-01T09:00:00.000Z', '2026-12-01');
  assert.equal(r.appliedCount, 1);
  const t = r.tasks[0];
  assert.equal(t.status, 'completed');
  assert.equal(t.completed, true);
  assert.equal(t.completedDate, '2026-12-01');
  assert.equal(t.completedAt, '2026-12-01T09:00:00.000Z');
  const r2 = applyWidgetEdits([t], [{ taskId: 't1', status: 'pending', priorityLetter: 'A', priorityNumber: 3, at: NOW + 3600000 }], '2026-12-01T10:00:00.000Z', '2026-12-01');
  const u = r2.tasks[0];
  assert.deepEqual([u.status, u.completed, u.completedAt, u.completedDate, u.priorityLetter, u.priorityNumber, u.quadrant], ['pending', false, null, '', 'A', 3, 'I']);
  const r3 = applyWidgetEdits([u], [{ taskId: 't1', priorityLetter: '', priorityNumber: null, at: NOW + 3 * 3600000 }], '2026-12-01T13:00:00.000Z', '2026-12-01');
  assert.deepEqual([r3.tasks[0].priorityLetter, r3.tasks[0].priorityNumber, r3.tasks[0].quadrant], ['', null, 'IV']);
  assert.equal(r3.tasks[0].status, 'pending');
});

test('apply: newer app-side update wins; unknown task skipped; copy for postponed', () => {
  const newer = mk({ updatedAt: '2026-12-01T09:30:00.000Z' });
  const r = applyWidgetEdits([newer], [{ taskId: 't1', status: 'completed', at: NOW }], '2026-12-01T10:00:00.000Z', '2026-12-01');
  assert.equal(r.appliedCount, 0);
  assert.equal(r.skippedCount, 1);
  assert.equal(r.tasks[0].status, 'pending');
  assert.equal(applyWidgetEdits([mk({})], [{ taskId: 'zzz', status: 'completed', at: NOW }], 'x', 'y').skippedCount, 1);
  let made = 0;
  const r2 = applyWidgetEdits([mk({})], [{ taskId: 't1', status: 'postponed', at: NOW }], '2026-12-01T10:00:00.000Z', '2026-12-01', (t) => {
    made++;
    return { ...t, id: 'copy1', dueDate: '2026-12-02', status: 'pending' };
  });
  assert.equal(made, 1);
  assert.deepEqual(r2.tasks.map((t) => t.id), ['copy1', 't1']);
  assert.equal(r2.tasks[1].status, 'postponed');
});

test('apply: multiple edits in order', () => {
  const r = applyWidgetEdits([mk({}), mk({ id: 't2', title: '電話' })], [
    { taskId: 't1', status: 'completed', at: NOW },
    { taskId: 't2', priorityLetter: 'C', priorityNumber: 2, at: NOW },
  ], '2026-12-01T10:00:00.000Z', '2026-12-01');
  assert.equal(r.appliedCount, 2);
  assert.equal(r.tasks[0].status, 'completed');
  assert.equal(r.tasks[1].quadrant, 'III');
});

test('snapshot: completedDate is used when completedAt is missing', () => {
  const tasks = [
    mk({ id: 'old', status: 'completed', completedAt: null, completedDate: '2026-10-01' }),
    mk({ id: 'new', status: 'completed', completedAt: null, completedDate: '2026-11-30' }),
  ];
  const s = JSON.parse(buildWidgetSnapshot(tasks, NOW));
  assert.deepEqual(s.tasks.map((t: { id: string }) => t.id), ['new']);
});

test('snapshot plan: never writes an empty snapshot for zero app tasks (keeps last good data)', () => {
  assert.equal(widgetSnapshotPlan([], NOW), null);
});

test('snapshot plan: all deleted / old completed → definitive empty snapshot; otherwise normal', () => {
  const p = widgetSnapshotPlan([mk({ id: 'x', status: 'deleted' })], NOW);
  assert.ok(p);
  assert.equal(p!.definitive, true);
  assert.equal(JSON.parse(p!.json).tasks.length, 0);
  const q = widgetSnapshotPlan([mk({ id: 'a' })], NOW);
  assert.equal(q!.definitive, false);
  assert.equal(JSON.parse(q!.json).tasks.length, 1);
});

test('apply: an edit made before the app updated the task is not applied (app wins, incl. revert to pending)', () => {
  // アプリ側で「完了 → 未達成」に戻した（updatedAt が新しい）。古いウィジェットでの「完了」は使わない
  const appReverted = mk({ id: 't1', status: 'pending', updatedAt: new Date(NOW).toISOString() });
  const r = applyWidgetEdits([appReverted], [{ taskId: 't1', status: 'completed', at: NOW - 60000 }], new Date(NOW + 1000).toISOString(), '2026-12-01');
  assert.equal(r.appliedCount, 0);
  assert.equal(r.skippedCount, 1);
  assert.equal(r.tasks[0].status, 'pending');
  // 同時刻のときもアプリ側を優先
  const same = applyWidgetEdits([appReverted], [{ taskId: 't1', status: 'completed', at: NOW }], new Date(NOW + 1000).toISOString(), '2026-12-01');
  assert.equal(same.appliedCount, 0);
  // ウィジェットでの変更のほうが新しければ反映
  const newer = applyWidgetEdits([appReverted], [{ taskId: 't1', status: 'completed', at: NOW + 5000 }], new Date(NOW + 6000).toISOString(), '2026-12-01');
  assert.equal(newer.appliedCount, 1);
  assert.equal(newer.tasks[0].status, 'completed');
});

test('apply: a failing next-day-copy maker does not stop the edit from being applied', () => {
  const r = applyWidgetEdits([mk({})], [{ taskId: 't1', status: 'postponed', at: NOW }], new Date(NOW + 1000).toISOString(), '2026-12-01', () => {
    throw new Error('boom');
  });
  assert.equal(r.appliedCount, 1);
  assert.equal(r.tasks[0].status, 'postponed');
});
