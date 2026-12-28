import React, { useState } from 'react';
import { Printer } from 'lucide-react';
import Dialog, { DialogHeader } from './Dialog';
import { addDays, formatDate } from '../dates.mjs';
import { isSeries } from '../recurrence.mjs';
import { printSections } from '../taskViews.mjs';

export const defaultPrint = { splitInfo: false, hideCompleted: false, color: false };

export function PrintOptions({ today, options, onPrint, onClose }) {
  const tomorrow = addDays(today, 1);
  const [form, setForm] = useState({ ...options, date: tomorrow });
  return (
    <Dialog titleId="print-title" onClose={onClose}>
      <div className="dialog-panel">
        <DialogHeader title="Print Tasks" id="print-title" onClose={onClose} />
        <form onSubmit={event => { event.preventDefault(); onPrint(form); }} className="space-y-4 p-5">
          <label htmlFor="print-day" className="block">Day to Print</label>
          <select data-initial-focus id="print-day" className="date-field" value={form.date}
            onChange={event => setForm({ ...form, date: event.target.value })}>
            <option value={tomorrow}>Tomorrow · {formatDate(tomorrow)}</option>
            <option value={today}>Today · {formatDate(today)}</option>
          </select>
          <fieldset>
            <legend className="font-medium text-slate-300">Page options</legend>
            {[
              ['splitInfo', 'Print Info tasks on a separate page'],
              ['hideCompleted', 'Hide completed tasks'],
              ['color', 'Print in color']
            ].map(([key, label]) => (
              <label key={key} className="flex min-h-11 gap-3 items-center cursor-pointer">
                <input type="checkbox" name={key} checked={form[key]} className="h-5 w-5"
                  onChange={event => setForm({ ...form, [key]: event.target.checked })} />
                {label}
              </label>
            ))}
          </fieldset>
          <div className="flex justify-end items-center gap-4">
            <button type="button" onClick={onClose} className="px-2 py-3">Cancel</button>
            <button type="submit" className="primary-action"><Printer size={18} />Print Page</button>
          </div>
        </form>
      </div>
    </Dialog>
  );
}

export function PrintSheet({ tasks, today, options }) {
  return (
    <div className="print-sheet hidden print:block" data-color={options.color}>
      {printSections(tasks, today, options).map(({ title, cards }) => (
        <section key={title}>
          <h1>{title} · {formatDate(options.date)}</h1>
          <table>
            <thead>
              <tr><th>Done?</th><th>Task</th><th>Priority</th><th>Hours</th><th>Notes</th></tr>
            </thead>
            <tbody>
              {cards.map(task => (
                <tr key={task.instanceId} data-priority={task.priority}>
                  <td>{task.completed ? '☑' : '☐'}</td>
                  <td className={task.completed ? 'line-through' : ''}>
                    {task.name} {isSeries(task) && '(R) · ' + task.instanceDate}
                  </td>
                  <td>{task.priority}</td>
                  <td>{Number(task.timeEstimate) || 0}</td>
                  <td>{task.notes}</td>
                </tr>
              ))}
              {Array.from({ length: Math.max(0, 22 - cards.length) }, (_, index) => (
                <tr key={'blank-' + index}><td>☐</td><td /><td /><td /><td /></tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}
    </div>
  );
}
