import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addDays, getProjectedTasksForColumn, moveForward, moveOccurrence, toggleOccurrence
} from '../src/recurrence.mjs';

const today = '2024-02-28';
const tomorrow = '2024-02-29';
const series = {
  id: 'work_series', name: 'Check inventory', dueDate: today,
  recurrence: 'daily', recurrenceInterval: 1, completedDates: []
};
const project = (task, date, now = today) => getProjectedTasksForColumn(date, [task], now);
const dates = cards => cards.map(card => card.instanceDate).sort();

test('moving twice and returning to the original date preserves the anchor and other occurrences', () => {
  const moved = moveOccurrence(series, today, tomorrow);
  assert.equal(moved.dueDate, today);
  assert.deepEqual(project(moved, today), []);
  assert.deepEqual(dates(project(moved, tomorrow)), [today, tomorrow]);
  const again = moveOccurrence(moved, today, '2024-03-03');
  assert.deepEqual(dates(project(again, tomorrow)), [tomorrow]);
  assert.deepEqual(dates(project(again, '2024-03-03')), [today, '2024-03-03']);
  assert.deepEqual(moveOccurrence(again, today, today).deferredDates, {});
  assert.equal(series.deferredDates, undefined);
});

test('moving a future occurrence earlier or beyond the next interval keeps its original identity', () => {
  const weekly = { ...series, recurrence: 'weekly', recurrenceInterval: 2 };
  const earlier = moveOccurrence(weekly, '2024-03-13', tomorrow);
  assert.deepEqual(dates(project(earlier, tomorrow)), ['2024-03-13']);
  assert.deepEqual(project(earlier, '2024-03-13'), []);
  const later = moveOccurrence(earlier, '2024-03-13', '2024-05-01');
  assert.deepEqual(dates(project(later, '2024-03-27')), ['2024-03-27']);
  assert.deepEqual(dates(project(later, '2024-05-02', '2024-05-02')).filter(d => d === '2024-03-13'), ['2024-03-13']);
});

test('Move Forward preserves all open dates, skips, completions and the normal tomorrow card', () => {
  const task = { ...series, dueDate: '2024-02-24', skippedDates: ['2024-02-25'], completedDates: ['2024-02-26'] };
  const updates = moveForward([task], today);
  assert.equal(updates.length, 1);
  const [moved] = updates;
  assert.deepEqual(moved.completedDates, task.completedDates);
  assert.deepEqual(moved.skippedDates, task.skippedDates);
  assert.deepEqual(project(moved, today), []);
  const cards = project(moved, tomorrow);
  assert.deepEqual(dates(cards), ['2024-02-24', '2024-02-27', today, tomorrow]);
  assert.equal(new Set(cards.map(card => card.instanceId)).size, 4);
  assert.equal(cards.filter(card => card.deferred).length, 3);
  assert.deepEqual(moveForward(updates, today), []);
  const done = toggleOccurrence(moved, today);
  assert.deepEqual(dates(project(done, tomorrow).filter(card => card.completed)), [today]);
  assert.deepEqual(toggleOccurrence(done, today), moved);
  assert.equal(project(moved, '2024-02-25')[0].skipped, true);
  assert.equal(project(moved, '2024-02-26')[0].completed, true);
});

test('moving forward preserves independent tasks and a completed tomorrow occurrence', () => {
  const daily = { ...series, completedDates: [tomorrow] };
  const once = { id: 'once', dueDate: today, recurrence: 'none' };
  const scheduled = { ...once, id: 'tomorrow', dueDate: tomorrow };
  const updates = moveForward([daily, once, scheduled], today);
  assert.deepEqual(updates.map(task => task.id), [daily.id, once.id]);
  const cards = getProjectedTasksForColumn(tomorrow, [...updates, scheduled], today);
  assert.equal(cards.length, 4);
  assert.deepEqual(dates(cards.filter(card => card.completed)), [tomorrow]);
  const early = moveOccurrence(series, tomorrow, today);
  assert.deepEqual(dates(project(moveForward([early], today)[0], tomorrow)), [today, tomorrow]);
});

test('a 30-day recurrence stays visible through days 22–29 and the next due date', () => {
  const task = { ...series, recurrenceInterval: 30 };
  for (let i = 22; i <= 29; i++) {
    const day = addDays(today, i);
    assert.deepEqual(dates(project(task, day, day)), [today]);
  }
  const next = addDays(today, 30);
  assert.deepEqual(dates(project(task, next, next)), [today, next]);
});

test('month ends and leap days clamp without shifting the original schedule', () => {
  const monthly = { ...series, dueDate: '2024-01-31', recurrence: 'monthly' };
  assert.equal(project(monthly, tomorrow).length, 1);
  assert.equal(project(monthly, '2024-03-29').length, 0);
  assert.equal(project(monthly, '2024-03-31').length, 1);
  assert.equal(project({ ...monthly, recurrenceInterval: 2 }, tomorrow).length, 0);
  const leap = { ...series, dueDate: tomorrow, recurrence: 'yearly' };
  assert.equal(project(leap, '2025-02-28').length, 1);
  assert.equal(project(leap, '2028-02-28').length, 0);
  assert.equal(project(leap, '2028-02-29').length, 1);
  const lastFriday = { ...series, dueDate: '2024-02-02', recurrence: 'last_of_day' };
  assert.equal(project(lastFriday, '2024-03-29').length, 1);
  assert.equal(project({ ...series, recurrence: 'last_weekday' }, '2024-06-28').length, 1);
});

test('custom daily and weekly intervals span both daylight saving transitions', () => {
  assert.equal(addDays('2024-03-10', 1), '2024-03-11');
  assert.equal(addDays('2024-11-03', 1), '2024-11-04');
  assert.equal(addDays('2024-03-11', -1), '2024-03-10');
  assert.equal(addDays('2024-11-04', -1), '2024-11-03');
  for (const start of ['2024-03-09', '2024-11-02']) {
    const everyOtherDay = { ...series, dueDate: start, recurrenceInterval: 2 };
    const fortnightly = { ...everyOtherDay, recurrence: 'weekly' };
    assert.equal(project(everyOtherDay, addDays(start, 1)).length, 0);
    assert.equal(project(everyOtherDay, addDays(start, 2)).length, 1);
    assert.equal(project(fortnightly, addDays(start, 7)).length, 0);
    assert.equal(project(fortnightly, addDays(start, 14)).length, 1);
    assert.equal(project({ ...series, dueDate: start, recurrence: 'weekends' }, addDays(start, 1)).length, 1);
    assert.equal(project({ ...series, dueDate: start, recurrence: 'weekdays' }, addDays(start, 2)).length, 1);
  }
});

test('one-time completion records the UTC day, reopening clears it and recurring work uses occurrence history', () => {
  const once = { id: 'old', dueDate: '2000-01-01', recurrence: 'none', completed: false };
  const before = new Date().toISOString().slice(0, 10);
  const done = toggleOccurrence(once, once.dueDate);
  const after = new Date().toISOString().slice(0, 10);
  assert.ok([before, after].includes(done.completedOn));
  assert.equal(done.completed, true);
  assert.deepEqual(toggleOccurrence(done, once.dueDate), once);
  assert.equal(Object.hasOwn(toggleOccurrence(series, today), 'completedOn'), false);
});
