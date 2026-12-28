import { nextOccurrence, getProjectedTasksForColumn } from './recurrence.mjs';

const priorityOrder = { High: 1, Medium: 2, Low: 3, Info: 4 };

export const sortTaskHierarchy = (a, b) => {
  const completion = Number(Boolean(a.completed)) - Number(Boolean(b.completed));
  if (completion) return completion;
  const priority = (priorityOrder[a.priority] ?? 4) - (priorityOrder[b.priority] ?? 4);
  if (priority) return priority;
  const timeA = parseFloat(a.timeEstimate) || 0;
  const timeB = parseFloat(b.timeEstimate) || 0;
  if (timeA !== timeB) return timeB - timeA;
  return (a.name || '').toLowerCase().localeCompare((b.name || '').toLowerCase());
};

export function plannedHours(cards) {
  const hours = cards.filter(card => !card.skipped && card.priority !== 'Info')
    .reduce((total, card) => total + (Number(card.timeEstimate) || 0), 0);
  return Number(hours.toFixed(2));
}

export function allTasks(tasks, today) {
  return tasks.map(task => nextOccurrence(task, today))
    .filter(Boolean)
    .sort((a, b) => a.displayDate.localeCompare(b.displayDate) || sortTaskHierarchy(a, b));
}

export function printSections(tasks, today, { date, splitInfo, hideCompleted }) {
  const cards = getProjectedTasksForColumn(date, tasks, today)
    .filter(card => !card.skipped && !(hideCompleted && card.completed))
    .sort(sortTaskHierarchy);
  if (!splitInfo) return [{ title: 'Daily Tasks', cards }];
  const work = cards.filter(card => card.priority !== 'Info');
  const info = cards.filter(card => card.priority === 'Info');
  const sections = [];
  if (work.length || !info.length) sections.push({ title: 'Daily Tasks', cards: work });
  if (info.length) sections.push({ title: 'Info', cards: info });
  return sections;
}
