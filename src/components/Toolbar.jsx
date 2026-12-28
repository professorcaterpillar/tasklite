import React from 'react';
import { ArrowRight, Calendar, ChevronLeft, ChevronRight, Plus, Printer } from 'lucide-react';
import { addDays, formatDate } from '../dates.mjs';

export default function Toolbar({ start, today, list, onView, onNavigate, onJump, onPrint, onNew, onForward }) {
  return (
    <header className="board-header">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-bold tracking-tight">Task Tracker</h1>
        <div className="flex items-center gap-1.5">
          <button className="toolbar-action" aria-label="Move Forward" title="Move today's incomplete tasks to tomorrow" onClick={onForward}>
            <ArrowRight size={18} /><span className="hidden lg:inline">Move Forward</span>
          </button>
          <button className="toolbar-action" aria-label="Print" title="Print" onClick={onPrint}>
            <Printer size={18} /><span className="hidden sm:inline">Print</span>
          </button>
          <button className="primary-action" aria-label="Add Task" title="Add Task (N)" onClick={onNew}>
            <Plus size={18} /><span className="hidden sm:inline">Add Task</span>
          </button>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label="Task view" className="inline-flex rounded-lg bg-slate-950 p-1">
          <button aria-pressed={!list} onClick={() => onView(false)} className="view-choice">Board</button>
          <button aria-pressed={list} onClick={() => onView(true)} className="view-choice">All Tasks</button>
        </div>
        {!list && (
          <nav aria-label="Board dates" className="date-controls">
            <button className="icon-button" type="button" aria-label="Previous day" title="Previous day"
              disabled={start <= '0001-01-01'} onClick={() => onNavigate(addDays(start, -1))}><ChevronLeft size={19} /></button>
            <span aria-live="polite" aria-atomic="true" className="text-sm font-semibold tabular-nums text-center">
              {formatDate(start)}
            </span>
            <button className="icon-button" type="button" aria-label="Next day" title="Next day"
              disabled={start >= '9999-12-25'} onClick={() => onNavigate(addDays(start, 1))}><ChevronRight size={19} /></button>
            <button type="button" onClick={() => onNavigate(today)} className="toolbar-action">Today</button>
            <button type="button" aria-label="Jump to date" className="toolbar-action" title="Jump to date" onClick={onJump}>
              <Calendar size={18} /><span className="hidden sm:inline">Jump</span>
            </button>
          </nav>
        )}
      </div>
    </header>
  );
}
