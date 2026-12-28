import React from 'react';
import { AlertCircle, AlignLeft, CheckCircle2, ChevronLeft, ChevronRight, Circle, Clock, Edit2, RefreshCw, X } from 'lucide-react';
import { isSeries } from '../recurrence.mjs';

const PRIORITIES = {
  High: { color: 'bg-red-900/40 text-red-300 border-red-800', dot: 'bg-red-500' },
  Medium: { color: 'bg-amber-900/40 text-amber-300 border-amber-800', dot: 'bg-amber-500' },
  Low: { color: 'bg-green-900/40 text-green-300 border-green-800', dot: 'bg-green-500' },
  Info: { color: 'bg-blue-900/40 text-blue-300 border-blue-800', dot: 'bg-blue-500' },
};

export default function TaskCard({ task, isPastDue, onToggle, onEdit, onDragStart, onMove, onSkip }) {
  const pStyle = PRIORITIES[task.priority] || PRIORITIES.Medium;

  return (
    <div
      draggable={!!onDragStart}
      role="group"
      aria-label={task.name + ' · ' + task.displayDate}
      onDragStart={onDragStart}
      className={`bg-slate-800 border p-3 rounded-lg shadow-sm group cursor-grab active:cursor-grabbing transition-all ${task.completed ? 'opacity-60 border-slate-700' : isPastDue ? 'border-red-500/50' : 'border-slate-700 hover:border-blue-500'}`}
    >
      <div className="flex items-start gap-3">
        <button aria-label={task.skipped ? 'Restore skipped occurrence' : task.completed ? 'Reopen task' : 'Complete task'} onClick={task.skipped ? onSkip : onToggle} className="p-3 -m-3 text-slate-400 hover:text-blue-400 transition-colors shrink-0">
          {task.skipped ? <X size={20} /> : task.completed ? <CheckCircle2 className="text-green-500" size={20} /> : <Circle size={20} />}
        </button>

        <div className="flex-1 min-w-0">
          <div className="flex justify-between items-start mb-1 gap-2">
            <h3 className={`font-semibold text-sm leading-tight break-words min-w-0 flex items-start gap-1.5 ${task.completed ? 'text-slate-500 line-through' : 'text-slate-200'}`}>
              {isSeries(task) && <RefreshCw size={12} className="text-blue-400 mt-1 shrink-0" />}
              <span className="min-w-0 [overflow-wrap:anywhere]">{task.name}</span>
            </h3>
            <button aria-label={isSeries(task) ? 'Edit series' : 'Edit task'}
              onClick={onEdit}
              title={isSeries(task) ? 'Edit series' : 'Edit task'}
              className="p-3 -m-2 min-w-11 min-h-11 flex justify-center items-center text-slate-400 hover:text-blue-400">
              <Edit2 size={14} />
            </button>
          </div>

          <div className="flex flex-wrap gap-2 mt-2 items-center">
            <span className={`text-xs px-2 py-0.5 rounded-md font-medium border flex items-center gap-1 ${pStyle.color}`}>
              <span className={`w-1.5 h-1.5 rounded-full ${pStyle.dot}`}></span>
              {task.priority}
            </span>

            <span className="text-xs flex items-center text-slate-300 bg-slate-700/50 px-2 py-0.5 rounded-md font-medium border border-slate-600">
              <Clock size={12} className="mr-1" />
              {Number(parseFloat(task.timeEstimate).toFixed(2))}h
            </span>

            {isSeries(task) && (
              <span className="text-xs text-slate-300">
                {task.deferred ? 'Moved from ' : 'Scheduled for '}{task.instanceDate}
              </span>
            )}
            {isSeries(task) && !task.completed && (
              <button onClick={onSkip} className="min-h-9 text-xs text-blue-300 hover:underline">
                {task.skipped ? 'Skipped · Undo' : 'Skip occurrence'}
              </button>
            )}
            {isPastDue && (
              <span className="text-xs flex items-center text-red-400 bg-red-900/30 px-2 py-0.5 rounded-md font-medium border border-red-800/50">
                <AlertCircle size={12} className="mr-1" /> Overdue
              </span>
            )}
          </div>

          {task.notes && (
            <p className="text-xs text-slate-400 mt-2 line-clamp-2 flex items-start">
              <AlignLeft size={12} className="mr-1 mt-0.5 shrink-0" />
              <span className="min-w-0 [overflow-wrap:anywhere]">{task.notes}</span>
            </p>
          )}
        </div>
      </div>

      {/* Task and occurrence movement */}
      <div className="move-controls mt-3 pt-2 border-t border-slate-700 flex justify-between lg:hidden lg:group-hover:flex lg:group-focus-within:flex">
        <button aria-label="Move back one day" onClick={() => onMove(-1)} className="p-3 min-w-11 min-h-11 text-slate-400 hover:text-blue-400 hover:bg-blue-900/30 rounded"><ChevronLeft size={16}/></button>
        <div className="text-[10px] text-slate-500 font-medium uppercase tracking-widest flex items-center">{isSeries(task) ? 'Move occurrence' : 'Move task'}</div>
        <button aria-label="Move ahead one day" onClick={() => onMove(1)} className="p-3 min-w-11 min-h-11 text-slate-400 hover:text-blue-400 hover:bg-blue-900/30 rounded"><ChevronRight size={16}/></button>
      </div>
    </div>
  );
}
