// Due dates are calendar days. UTC arithmetic avoids varying local day lengths.
export function addDays(date, count) {
  const day = new Date(date + 'T00:00:00Z');
  day.setUTCDate(day.getUTCDate() + count);
  return day.toISOString().slice(0, 10);
}

export const getTodayStr = (d = new Date()) => {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export const getColumns = (startDate, today = getTodayStr()) => {
  const tomorrow = addDays(today, 1);
  return Array.from({ length: 7 }, (_, i) => {
    const dateStr = addDays(startDate, i);
    const dateObj = calendarDate(dateStr);

    let label = '';
    if (dateStr === today) label = 'Today';
    else if (dateStr === tomorrow) label = 'Tomorrow';
    else label = dateObj.toLocaleDateString('en-US', { weekday: 'long' });

    return {
      dateStr,
      label,
      shortDate: dateObj.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      isToday: dateStr === today
    };
  });
};

export function calendarDate(key) {
  return new Date(key + 'T12:00:00');
}

export function formatDate(key, options = { year: 'numeric', month: 'short', day: 'numeric' }) {
  return calendarDate(key).toLocaleDateString('en-US', options);
}
