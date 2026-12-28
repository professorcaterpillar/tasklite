import React, { useRef } from 'react';
import { Plus } from 'lucide-react';
import { addDays, formatDate, getColumns } from '../dates.mjs';
import { getProjectedTasksForColumn } from '../recurrence.mjs';
import { allTasks, plannedHours, sortTaskHierarchy } from '../taskViews.mjs';
import TaskCard from './TaskCard';

function BoardCard({ task, actions, drag }) {
  return (
    <TaskCard
      task={task}
      isPastDue={task.isOverdue}
      onToggle={() => actions.toggle(task)}
      onEdit={() => actions.edit(task)}
      onSkip={() => actions.toggle(task, 'skippedDates')}
      onMove={days => actions.move(task, addDays(task.displayDate, days))}
      onDragStart={drag && (event => {
        drag.current = task;
        event.dataTransfer.setData('taskId', task.instanceId);
      })}
    />
  );
}

function DayColumn({ column, tasks, today, actions, drag }) {
  const cards = getProjectedTasksForColumn(column.dateStr, tasks, today).sort(sortTaskHierarchy);

  function drop(event) {
    event.preventDefault();
    const card = drag.current;
    drag.current = null;
    if (card && card.instanceId === event.dataTransfer.getData('taskId')) {
      actions.move(card, column.dateStr);
    }
  }

  return (
    <section className="day-column" data-date={column.dateStr} aria-label={formatDate(column.dateStr)}
      onDragOver={event => event.preventDefault()} onDrop={drop}>
      <div className={'p-3 border-b border-slate-700 rounded-t-xl ' + (column.isToday ? 'bg-blue-900/20' : 'bg-slate-800')}>
        <div className="flex flex-wrap justify-between items-baseline mb-1 gap-1">
          <h2 className="font-bold text-slate-200 flex items-center gap-2">
            {column.label}
            {column.isToday && <span className="text-[10px] uppercase tracking-wider bg-blue-900/50 text-blue-300 px-2 py-0.5 rounded-full">Current</span>}
          </h2>
          <time dateTime={column.dateStr} className="text-sm text-slate-400">{column.shortDate}</time>
        </div>
        <div className="text-sm font-medium text-slate-300">{plannedHours(cards)} hrs planned</div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto p-3 space-y-3">
        {!cards.length && <p className="py-8 text-center text-slate-400 text-sm border-2 border-dashed border-slate-700 rounded-lg">No tasks scheduled</p>}
        {cards.map(task => <BoardCard key={task.instanceId} task={task} actions={actions} drag={drag} />)}
        <button onClick={() => actions.add(column.dateStr)}
          className="flex items-center justify-center w-full min-h-11 gap-1.5 rounded-lg text-sm text-slate-300 hover:bg-slate-700">
          <Plus size={16} /> Add to {column.label}
        </button>
      </div>
    </section>
  );
}

export default function Board({ start, today, tasks, actions }) {
  const drag = useRef(null);
  return (
    <main key={start} className="week-board" aria-label="Seven-day board">
      {getColumns(start, today).map(column => (
        <DayColumn key={column.dateStr} column={column} tasks={tasks} today={today} actions={actions} drag={drag} />
      ))}
    </main>
  );
}

export function AllTasks({ tasks, today, actions }) {
  const cards = allTasks(tasks, today);
  return (
    <main className="flex-1 min-h-0 overflow-y-auto p-4" aria-label="All Tasks">
      <div className="max-w-3xl mx-auto">
        <h2 className="font-bold text-xl">All Tasks</h2>
        <p className="mb-4 text-slate-300 text-sm">Sorted by due date. Each series shows its next open occurrence from today.</p>
        {!cards.length && <p>No tasks scheduled</p>}
        {cards.map((task, index) => (
          <React.Fragment key={task.id}>
            {task.displayDate !== cards[index - 1]?.displayDate && (
              <h2 className="font-bold mt-5 mb-2 text-blue-200">
                <time dateTime={task.displayDate}>{formatDate(task.displayDate)}</time>
              </h2>
            )}
            <div className="mb-3"><BoardCard task={task} actions={actions} /></div>
          </React.Fragment>
        ))}
      </div>
    </main>
  );
}
