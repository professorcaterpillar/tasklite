import React, { useState } from 'react';
import { isSeries } from '../recurrence.mjs';
import { calendarDate } from '../dates.mjs';
import Dialog, { DialogHeader } from './Dialog';

export default function TaskEditor({ task, onSave, onClose, onDelete }) {
  const [formData, setFormData] = useState(task);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  function handleSubmit(event) {
    event.preventDefault();
    onSave({
      ...formData,
      name: formData.name.trim(),
      timeEstimate: Number(formData.timeEstimate),
      recurrenceInterval: Number(event.currentTarget.elements.recurrenceInterval?.value ?? 1)
    });
  }

  function confirmDelete() {
    const scope = isSeries(task)
      ? 'Delete the entire series “' + task.name + '”, including all occurrences and completion history?'
      : 'Delete the task “' + task.name + '”?';
    if (window.confirm(scope)) onDelete();
  }

  const title = task.id ? (isSeries(task) ? 'Edit series' : 'Edit Task') : 'New Task';

  return (
    <Dialog titleId="task-editor-title" onClose={onClose}>
      <div className="dialog-panel">
        <DialogHeader id="task-editor-title" title={title} onClose={onClose} closeLabel="Close task editor" />

        <form
          onSubmit={handleSubmit}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
              e.preventDefault();
              if (!e.repeat) e.currentTarget.requestSubmit();
            }
          }}
          className="p-4 sm:p-5 space-y-4"
        >
          {task?.id && isSeries(task) && (
            <p className="text-sm text-blue-200">Changes apply to the entire series. Drag a card or use its arrows to move just one occurrence.</p>
          )}
          {/* 1. Task Name */}
          <div>
            <label htmlFor="editor-name" className="block text-sm font-semibold text-slate-300 mb-1">Task Name</label>
            <input
              data-initial-focus
              required
              pattern=".*\S.*"
              title="Enter a task name containing at least one non-space character"
              id="editor-name" name="name"
              value={formData.name}
              onChange={handleChange}
              className="min-w-0 w-full bg-slate-900 border border-slate-700 text-slate-100 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-shadow"
              placeholder="What needs to be done?"
            />
          </div>

          {/* 2. Priority & Time Estimate */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex-1">
              <label htmlFor="editor-priority" className="block text-sm font-semibold text-slate-300 mb-1">Priority</label>
              <select
                id="editor-priority" name="priority"
                value={formData.priority}
                onChange={handleChange}
                className="min-w-0 w-full bg-slate-900 border border-slate-700 text-slate-100 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="High">High</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
                <option value="Info">Info</option>
              </select>
            </div>

            <div className="min-w-0">
              <label htmlFor="editor-timeEstimate" className="block text-sm font-semibold text-slate-300 mb-1">Est. Hours</label>
              <input
                type="number"
                required
                step="0.01"
                min="0"
                id="editor-timeEstimate" name="timeEstimate"
                value={formData.timeEstimate}
                onChange={handleChange}
                className="min-w-0 w-full bg-slate-900 border border-slate-700 text-slate-100 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          {/* 3. Notes */}
          <div>
            <label htmlFor="editor-notes" className="block text-sm font-semibold text-slate-300 mb-1">Notes</label>
            <textarea
              id="editor-notes" name="notes"
              value={formData.notes}
              onChange={handleChange}
              rows="3"
              className="min-w-0 w-full bg-slate-900 border border-slate-700 text-slate-100 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
              placeholder="Add any extra details here..."
            ></textarea>
          </div>

          {/* 4. Start Date & Recurrence */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex-1">
              <label htmlFor="editor-dueDate" className="block text-sm font-semibold text-slate-300 mb-1">Start Date</label>
              <input
                type="date"
                required
                min="0001-01-01"
                max="9999-12-31"
                id="editor-dueDate" name="dueDate"
                value={formData.dueDate}
                onChange={handleChange}
                style={{ colorScheme: 'dark' }}
                className="min-w-0 w-full bg-slate-900 border border-slate-700 text-slate-100 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="flex-1">
              <label htmlFor="editor-recurrence" className="block text-sm font-semibold text-slate-300 mb-1">Recurrence</label>
              <select
                id="editor-recurrence" name="recurrence"
                value={formData.recurrence || 'none'}
                onChange={handleChange}
                className="min-w-0 w-full bg-slate-900 border border-slate-700 text-slate-100 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="none">None (One-time)</option>
                <option value="daily">Daily</option>
                <option value="weekdays">Weekdays</option>
                <option value="weekends">Weekends</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
                <option value="yearly">Yearly</option>
                <option value="last_weekday">Last Weekday of Month</option>
                <option value="last_of_day">Last {formData.dueDate ? calendarDate(formData.dueDate).toLocaleDateString('en-US', { weekday: 'long' }) : 'Day'} of Month</option>
              </select>

              {['daily', 'weekly', 'monthly', 'yearly'].includes(formData.recurrence) && (
                <div className="flex items-center gap-2 mt-2">
                  <label htmlFor="editor-recurrenceInterval" className="text-sm text-slate-400">Every <span className="sr-only">recurrence interval</span></label>
                  <input
                    type="number"
                    required
                    min="1"
                    step="1"
                    max={Number.MAX_SAFE_INTEGER}
                    aria-describedby="interval-units"
                    id="editor-recurrenceInterval" name="recurrenceInterval"
                    value={formData.recurrenceInterval ?? 1}
                    onChange={handleChange}
                    className="w-16 bg-slate-900 border border-slate-700 text-slate-100 rounded-lg px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 text-center"
                  />
                  <span id="interval-units" className="text-sm text-slate-400">
                    {formData.recurrence === 'daily' ? 'days' : formData.recurrence === 'weekly' ? 'weeks' : formData.recurrence === 'monthly' ? 'months' : 'years'}
                  </span>
                </div>
              )}
            </div>
          </div>

          <div className="pt-4 gap-2 flex flex-wrap justify-between items-center border-t border-slate-700 mt-6">
            {formData.id ? (
              <button
                type="button"
                onClick={confirmDelete}
                className="text-red-400 text-sm font-medium hover:text-red-300 hover:bg-red-900/30 px-3 py-1.5 rounded-lg transition-colors"
              >
                {isSeries(task) ? 'Delete series' : 'Delete Task'}
              </button>
            ) : <div></div>}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-sm font-medium text-slate-300 hover:bg-slate-700 rounded-lg transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors shadow-sm"
              >
                {task?.id && isSeries(task) ? 'Save series' : 'Save Task'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </Dialog>
  );
}
