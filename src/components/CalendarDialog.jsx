import React, { useState } from 'react';
import Dialog, { DialogHeader } from './Dialog';

export default function CalendarDialog({ start, today, onSelect, onClose }) {
  const [date, setDate] = useState(start);
  return (
    <Dialog titleId="jump-title" onClose={onClose}>
      <div className="dialog-panel">
        <DialogHeader title="Jump to Date" id="jump-title" onClose={onClose} />
        <form className="p-5 space-y-4" onSubmit={event => { event.preventDefault(); onSelect(date); }}>
          <label className="block" htmlFor="board-date">Start Date</label>
          <input id="board-date" name="boardDate" data-initial-focus type="date" min="0001-01-01" max="9999-12-25"
            required className="date-field" value={date} onChange={e => setDate(e.target.value)} />
          <div className="flex items-center justify-between gap-3">
            <button type="button" onClick={() => onSelect(today)} className="text-blue-300 py-3">Reset to Today</button>
            <button className="primary-action" type="submit">View Date</button>
          </div>
        </form>
      </div>
    </Dialog>
  );
}
