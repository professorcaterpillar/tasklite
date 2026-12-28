import { addDays } from './dates.mjs';
export { addDays } from './dates.mjs';

export function isSeries(task) {
  return Boolean(task.recurrence && task.recurrence !== 'none');
}

function* scheduledDates(task, from, through) {
  const start = task.dueDate;
  if (!start || start > through) return;
  const rule = task.recurrence;
  const interval = Math.max(1, Number.parseInt(task.recurrenceInterval, 10) || 1);
  const first = from > start ? from : start;

  if (rule === 'daily' || rule === 'weekly') {
    const step = interval * (rule === 'weekly' ? 7 : 1);
    const elapsed = (Date.parse(first) - Date.parse(start)) / 86400000;
    const offset = (step - elapsed % step) % step;
    const count = (Date.parse(through) - Date.parse(first)) / 86400000;
    for (let i = offset; i <= count; i += step) yield addDays(first, i);
    return;
  }

  if (rule === 'weekdays' || rule === 'weekends') {
    for (let date = first; date <= through; date = addDays(date, 1)) {
      const day = new Date(date).getUTCDay();
      const weekend = day === 0 || day === 6;
      if (weekend === (rule === 'weekends')) yield date;
      if (date === through) break;
    }
    return;
  }

  const anchor = new Date(start);
  let months = 1;
  if (rule === 'monthly') months = interval;
  else if (rule === 'yearly') months = 12 * interval;
  else if (rule !== 'last_weekday' && rule !== 'last_of_day') return;

  // Always clamp from the original day so February never shifts March.
  const end = new Date(through);
  const span = (end.getUTCFullYear() - anchor.getUTCFullYear()) * 12
    + end.getUTCMonth() - anchor.getUTCMonth();
  for (let i = 0; i <= span; i += months) {
    const date = new Date(anchor);
    date.setUTCMonth(anchor.getUTCMonth() + i + 1, 0);
    if (rule === 'last_weekday') {
      while ([0, 6].includes(date.getUTCDay())) date.setUTCDate(date.getUTCDate() - 1);
    } else if (rule === 'last_of_day') {
      const offset = (date.getUTCDay() - anchor.getUTCDay() + 7) % 7;
      date.setUTCDate(date.getUTCDate() - offset);
    } else {
      date.setUTCDate(Math.min(anchor.getUTCDate(), date.getUTCDate()));
    }
    const key = date.toISOString().slice(0, 10);
    if (key >= first && key <= through) yield key;
  }
}

export function getProjectedTasksForColumn(column, tasks, today) {
  const cards = [];
  for (const task of tasks) {
    const recurring = isSeries(task);
    const moved = task.deferredDates || {};
    const completedDates = new Set(task.completedDates);
    const skippedDates = new Set(task.skippedDates);

    function project(instanceDate, due) {
      const completed = recurring ? completedDates.has(instanceDate) : !!task.completed;
      const skipped = recurring && skippedDates.has(instanceDate);
      const isOverdue = !completed && !skipped && due < today;
      if ((isOverdue ? today : due) !== column) return;
      cards.push({
        ...task, completed, skipped, isOverdue, instanceDate, displayDate: column,
        instanceId: recurring ? task.id + '_' + instanceDate : task.id,
        deferred: recurring && due !== instanceDate
      });
    }

    if (!recurring) {
      project(task.dueDate, task.dueDate);
      continue;
    }
    // Only today's column needs to collect unfinished work from earlier dates.
    const from = column === today ? task.dueDate : column;
    for (const date of scheduledDates(task, from, column)) {
      if (!moved[date]) project(date, date);
    }
    // A moved occurrence can start outside the displayed range, even in the future.
    for (const [date, destination] of Object.entries(moved)) project(date, destination);
  }
  return cards;
}

export function moveOccurrence(task, originalDate, destination) {
  if (!isSeries(task)) return { ...task, dueDate: destination };
  const deferredDates = { ...task.deferredDates };
  if (destination === originalDate) delete deferredDates[originalDate];
  else deferredDates[originalDate] = destination;
  return { ...task, deferredDates };
}

export function toggleOccurrence(task, date, field = 'completedDates') {
  if (!isSeries(task)) {
    const updated = { ...task, completed: !task.completed };
    if (updated.completed) updated.completedOn = new Date().toISOString().slice(0, 10);
    else delete updated.completedOn;
    return updated;
  }
  const dates = task[field] || [];
  return {
    ...task,
    [field]: dates.includes(date) ? dates.filter(day => day !== date) : [...dates, date]
  };
}

export function moveForward(tasks, today) {
  const tomorrow = addDays(today, 1);
  const updates = [];
  for (const task of tasks) {
    const open = getProjectedTasksForColumn(today, [task], today)
      .filter(card => !card.completed && !card.skipped);
    if (!open.length) continue;
    if (!isSeries(task)) {
      updates.push({ ...task, dueDate: tomorrow });
      continue;
    }
    // Save one change per series, including every distinct unfinished date.
    const deferredDates = { ...task.deferredDates };
    for (const { instanceDate } of open) {
      if (instanceDate === tomorrow) delete deferredDates[instanceDate];
      else deferredDates[instanceDate] = tomorrow;
    }
    updates.push({ ...task, deferredDates });
  }
  return updates;
}

// Keep the original date for completion/move operations, even when the
// next displayed date belongs to a postponed or early occurrence.
export function nextOccurrence(task, today) {
  if (!isSeries(task)) return {
    ...task, instanceId: task.id, instanceDate: task.dueDate, displayDate: task.dueDate,
    isOverdue: !task.completed && task.dueDate < today
  };

  const closed = new Set([...(task.completedDates || []), ...(task.skippedDates || [])]);
  const moved = task.deferredDates || {};
  let next;
  function consider(original, due) {
    if (due < today || closed.has(original)) return;
    if (!next || due < next.displayDate || (due === next.displayDate && original < next.instanceDate)) {
      next = { ...task, instanceId: task.id + '_' + original, instanceDate: original,
        displayDate: due, completed: false, deferred: due !== original };
    }
  }
  for (const [original, due] of Object.entries(moved)) consider(original, due);
  for (const date of scheduledDates(task, today, '9999-12-31')) {
    if (!moved[date] && !closed.has(date)) {
      consider(date, date);
      break;
    }
  }
  return next;
}
