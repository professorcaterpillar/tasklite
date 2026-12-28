const priorities = new Set(['High', 'Medium', 'Low', 'Info']);
const recurrenceRules = new Set([
  'none', 'daily', 'weekly', 'monthly', 'yearly', 'weekdays', 'weekends',
  'last_weekday', 'last_of_day'
]);

function validId(id) {
  // Include IDs created by older timestamp and clone generators.
  return typeof id === 'string' && /^[a-zA-Z0-9_-]+$/.test(id);
}

function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function validateTask(task) {
  if (!validId(task?.id)) return 'Invalid task ID';
  if (typeof task.name !== 'string' || !task.name.trim()) return 'A task name is required';
  if (!validDate(task.dueDate)) return 'Expected a calendar date in YYYY-MM-DD format';
  if (!priorities.has(task.priority)) return 'Invalid task priority';
  const hours = task.timeEstimate;
  if (!Number.isFinite(hours) || hours < 0 || Number(hours.toFixed(2)) !== hours) {
    return 'Hours must be nonnegative with at most two decimal places';
  }
  if (Object.hasOwn(task, 'recurrence') && !recurrenceRules.has(task.recurrence)) {
    return 'Invalid recurrence rule';
  }
  if (Object.hasOwn(task, 'recurrenceInterval') &&
      (!Number.isSafeInteger(task.recurrenceInterval) || task.recurrenceInterval < 1)) {
    return 'Recurrence interval must be a positive integer';
  }
  if (Object.hasOwn(task, 'completed') && typeof task.completed !== 'boolean') {
    return 'Expected a boolean completion flag';
  }
  if (Object.hasOwn(task, 'completedOn') && !validDate(task.completedOn)) return 'Invalid completion date';
  if (Object.hasOwn(task, 'notes') && typeof task.notes !== 'string') return 'Expected text notes';
  for (const field of ['completedDates', 'skippedDates']) {
    if (!Object.hasOwn(task, field)) continue;
    const dates = task[field];
    if (!Array.isArray(dates) || !dates.every(validDate) || new Set(dates).size !== dates.length) {
      return field + ' must contain unique calendar dates';
    }
  }
  const skipped = new Set(task.skippedDates);
  if (task.completedDates?.some(date => skipped.has(date))) return 'A skipped occurrence cannot be completed';
  if (Object.hasOwn(task, 'deferredDates')) {
    const dates = task.deferredDates;
    if (!dates || typeof dates !== 'object' || Array.isArray(dates) ||
        !Object.entries(dates).every(([from, to]) => validDate(from) && validDate(to))) {
      return 'Invalid occurrence move dates';
    }
  }
  return null;
}

module.exports = { validateTask, validId, validDate };
