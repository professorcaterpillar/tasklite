import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, getColumns } from '../src/dates.mjs';
import { allTasks, plannedHours, printSections, sortTaskHierarchy } from '../src/taskViews.mjs';

const today = '2028-02-28';
const tomorrow = '2028-02-29';
const first = { id: 'a', name: 'A', dueDate: today, timeEstimate: 1, priority: 'Medium', recurrence: 'none' };
const daily = { ...first, id: 'repeat', name: 'Daily', recurrence: 'daily' };

test('the board crosses month ends, leap days, and New Year without a duplicate or missing column', () => {
  for (const [start, next] of [
    ['2028-02-28', '2028-02-29'], ['2028-02-29', '2028-03-01'],
    ['2029-02-28', '2029-03-01'], ['2029-12-31', '2030-01-01']
  ]) {
    const columns = getColumns(start, start);
    assert.equal(columns.length, 7);
    assert.equal(columns[0].label, 'Today');
    assert.equal(columns[1].label, 'Tomorrow');
    assert.equal(columns[1].dateStr, next);
    assert.equal(addDays(next, -1), start);
    assert.deepEqual(getColumns(next, start).slice(0, 6), columns.slice(1));
  }
});

test('board order is open, priority, descending hours, then name; Info and skipped work contribute zero', () => {
  const tasks = [
    { ...first, name: 'Completed', completed: true, priority: 'High' },
    { ...first, name: 'Z', timeEstimate: 2 },
    { ...first, name: 'Info', timeEstimate: 25, priority: 'Info' },
    { ...first, name: 'Urgent', priority: 'High', timeEstimate: 0.25 },
    { ...first, name: 'b' },
    first
  ];
  assert.deepEqual(tasks.sort(sortTaskHierarchy).map(task => task.name), ['Urgent', 'Z', 'A', 'b', 'Info', 'Completed']);
  assert.equal(plannedHours([...tasks, { ...first, skipped: true }]), 5.25);
});

test('All Tasks sorts by due date and uses only the next open date, even outside board range', () => {
  const monthly = { ...daily, id: 'jan', recurrence: 'monthly', dueDate: '2028-01-31' };
  const alreadyDone = { ...first, id: 'past', completed: true, dueDate: '2027-12-31' };
  const future = { ...first, id: 'later', dueDate: '2034-07-01' };
  const series = {
    ...daily, completedDates: [today], skippedDates: [tomorrow],
    deferredDates: { '2028-03-01': '2028-03-20' }
  };
  const list = allTasks([future, series, monthly, first, alreadyDone], today);
  assert.deepEqual(list.map(t => t.id), ['past', 'a', 'jan', 'repeat', 'later']);
  assert.deepEqual(list.map(t => t.displayDate), ['2027-12-31', today, tomorrow, '2028-03-02', '2034-07-01']);
  assert.equal(allTasks([{ ...series, deferredDates: { '2028-04-01': today } }], today)[0].instanceDate, '2028-04-01');
  const rare = { ...daily, recurrence: 'yearly', recurrenceInterval: 7, completedDates: [today] };
  assert.equal(allTasks([rare], today)[0].displayDate, '2035-02-28');
});

test('print options compose without blank sections and skipped occurrences never print', () => {
  const info = { ...first, id: 'i', priority: 'Info' };
  const done = { ...first, id: 'd', completed: true };
  const skipped = { ...daily, skippedDates: [today] };
  const pages = (tasks, options) => printSections(tasks, today, { date: today, ...options })
    .map(section => section.cards.map(task => task.id));
  assert.deepEqual(pages([done, skipped, info, first]), [['a', 'i', 'd']]);
  assert.deepEqual(pages([done, info, first], { splitInfo: true }), [['a', 'd'], ['i']]);
  assert.deepEqual(pages([done, info, first], { splitInfo: true, hideCompleted: true }), [['a'], ['i']]);
  assert.deepEqual(pages([done, info], { splitInfo: true, hideCompleted: true }), [['i']]);
  assert.deepEqual(pages([done, first], { splitInfo: true, hideCompleted: true }), [['a']]);
  assert.deepEqual(pages([], { splitInfo: true }), [[]]);
});
