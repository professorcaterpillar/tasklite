import React from 'react';
import Dialog from './Dialog';

export default function SyncDialogs({ conflict, resolve, failure, pending }) {
  return (
    <>
      {conflict && (
        <Dialog titleId="conflict-title" alert>
          <div className="max-h-[90vh] w-full max-w-lg overflow-auto rounded-xl border border-amber-400 bg-slate-900 p-5 shadow-lg">
            <h2 id="conflict-title" className="text-lg font-bold">{conflict.validationError ? 'Task rejected' : 'This task changed elsewhere'}</h2>
            <p className="mt-2 text-sm">
              {conflict.validationError || 'Choose which version to keep.'} This applies to all pending changes for this task.
            </p>
            <TaskVersion title="Server" task={conflict.current} />
            <TaskVersion title="This browser" task={conflict.draft} />
            <div className="mt-4 flex flex-wrap gap-3">
              <button onClick={() => resolve(false)} className="rounded bg-blue-600 px-3 py-2">
                {conflict.validationError ? 'Discard pending changes for this task' : 'Use server version'}
              </button>
              {!conflict.validationError && (
                <button onClick={() => resolve(true)} className="rounded border border-slate-500 px-3 py-2">
                  {!conflict.draft ? 'Confirm deletion' : !conflict.current ? 'Restore my task' : 'Replace server version'}
                </button>
              )}
            </div>
          </div>
        </Dialog>
      )}
      {failure && (
        <Dialog titleId="failure-title" alert>
          <div className="max-w-md rounded-xl border border-red-400 bg-slate-900 p-5 shadow-lg">
            <h2 className="font-bold mb-2" id="failure-title">Sync failed</h2>
            <p>{failure.storage ? 'Couldn’t store changes in this browser. Check available space and browser permissions.' :
              pending ? 'The server couldn’t confirm your changes. They are saved in this browser.' : 'Couldn’t load tasks from the server.'}</p>
            <p className="my-3 text-sm">{pending} pending</p>
            <button type="button" onClick={failure.retry} className="rounded bg-blue-600 px-4 py-2 text-white">Retry</button>
          </div>
        </Dialog>
      )}
    </>
  );
}

function TaskVersion({ title, task }) {
  return (
    <div className="mt-3 rounded-lg bg-slate-800 p-3 text-sm break-words">
      <h3 className="font-semibold text-slate-300">{title}</h3>
      {task ? (
        <>
          <p>{task.name} · {task.completed ? 'Completed' : 'Open'} · {task.dueDate}</p>
          <p>{task.priority} · {task.timeEstimate}h · {task.recurrence}{task.recurrenceInterval > 1 && (' × ' + task.recurrenceInterval)}</p>
          {task.completedDates?.length > 0 && <p>Completed on {task.completedDates.join(', ')}</p>}
          {task.skippedDates?.length > 0 && <p>Skipped {task.skippedDates.join(', ')}</p>}
          {Object.entries(task.deferredDates || {}).map(([from, to]) => (
            <p key={from}>Moved from {from} to {to}</p>
          ))}
          {task.notes && <p className="whitespace-pre-wrap">{task.notes}</p>}
        </>
      ) : <p>Deleted</p>}
    </div>
  );
}
