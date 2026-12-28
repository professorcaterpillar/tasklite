import React, { useCallback, useEffect, useState } from 'react';
import { createTaskId } from './taskSync.mjs';
import { addDays, getTodayStr } from './dates.mjs';
import { moveForward, moveOccurrence, toggleOccurrence } from './recurrence.mjs';
import { useTasks } from './useTasks';
import Board, { AllTasks } from './components/Board';
import Toolbar from './components/Toolbar';
import CalendarDialog from './components/CalendarDialog';
import TaskEditor from './components/TaskEditor';
import SyncDialogs from './components/SyncDialogs';
import { PrintOptions, PrintSheet, defaultPrint } from './components/Printing';

export default function App() {
  const todayStr = getTodayStr();
  const [start, setStart] = useState(todayStr);
  const [list, setList] = useState(false);
  const [editingTask, setEditingTask] = useState(null);
  const [dialog, setDialog] = useState(null);
  const [printJob, setPrintJob] = useState(null);
  const { tasks, saveTasks, deleteTask, saving, failure, retry, status, pending, conflict, resolve } = useTasks(todayStr);
  const blocked = status === 'loading' || saving || !!failure || !!conflict;

  const advanceUncompletedTasks = () => {
    const updates = moveForward(tasks, todayStr);
    if (updates.length) saveTasks(updates);
  };

  function moveTask(card, destination) {
    const task = tasks.find(item => item.id === card.id);
    if (task && destination !== card.displayDate) {
      saveTasks([moveOccurrence(task, card.instanceDate, destination)]);
    }
  }

  function toggleCompletion(card, field) {
    const task = tasks.find(item => item.id === card.id);
    if (task) saveTasks([toggleOccurrence(task, card.instanceDate, field)]);
  }

  const saveTask = async (taskData) => {
    const id = taskData.id ?? createTaskId();
    const cleanedData = { ...taskData, id, completedDates: taskData.completedDates || [] };

    await saveTasks([cleanedData], () => setEditingTask(null), editingTask.id ? editingTask : null);
  };

  const openNewTaskModal = useCallback((dateStr) => {
    setEditingTask({
      name: '', completed: false, completedDates: [], recurrence: 'none', recurrenceInterval: 1, timeEstimate: 1.0, priority: 'Medium', notes: '', dueDate: dateStr
    });
  }, []);

  const editTask = (instance) => {
    setEditingTask(tasks.find(task => task.id === instance.id));
  };

  useEffect(() => {
    function shortcut(event) {
      if (blocked || dialog || editingTask || event.ctrlKey || event.metaKey || event.altKey ||
          event.repeat || event.target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(event.target.tagName)) return;
      if (event.key.toLowerCase() === 'n') {
        event.preventDefault();
        openNewTaskModal(addDays(todayStr, 1));
      }
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  }, [blocked, dialog, editingTask, todayStr, openNewTaskModal]);

  useEffect(() => {
    // The print sheet must be committed and the dialog closed before printing.
    if (printJob) window.print();
  }, [printJob]);

  function jump(date) {
    setStart(date);
    setList(false);
    setDialog(null);
  }

  const actions = { add: openNewTaskModal, edit: editTask, toggle: toggleCompletion, move: moveTask };

  return (
    <>
      <PrintSheet tasks={tasks} today={todayStr}
        options={printJob || { ...defaultPrint, date: addDays(todayStr, 1) }} />
      <SyncDialogs conflict={conflict} resolve={resolve} failure={failure} pending={pending} />
      <div className="app-view print:hidden" inert={blocked ? '' : undefined}>
        <div role="status" className={`flex items-center justify-center gap-3 px-4 py-1.5 text-sm print:hidden ${status === 'offline' ? 'bg-amber-900 text-amber-100' : 'bg-slate-950 text-slate-300'}`}>
          <span>{saving ? 'Syncing…' : { loading: 'Loading tasks…', offline: 'Offline · Saved in this browser', online: 'Connected', error: 'Sync failed' }[status]}</span>
          <span>{pending} pending</span>
          {status === 'offline' && !saving && <button onClick={retry} className="underline">Retry</button>}
        </div>
        <Toolbar start={start} today={todayStr} list={list} onView={setList}
          onNavigate={jump} onJump={() => setDialog('calendar')} onPrint={() => setDialog('print')}
          onNew={() => openNewTaskModal(addDays(todayStr, 1))} onForward={advanceUncompletedTasks} />
        {list
          ? <AllTasks today={todayStr} tasks={tasks} actions={actions} />
          : <Board start={start} today={todayStr} tasks={tasks} actions={actions} />}
        {editingTask && (
          <TaskEditor task={editingTask} onSave={saveTask} onClose={() => setEditingTask(null)}
            onDelete={() => deleteTask(editingTask, () => setEditingTask(null))} />
        )}
        {dialog === 'calendar' && (
          <CalendarDialog start={start} today={todayStr} onClose={() => setDialog(null)} onSelect={jump} />
        )}
        {dialog === 'print' && (
          <PrintOptions today={todayStr} options={printJob || defaultPrint}
            onClose={() => setDialog(null)}
            onPrint={options => { setDialog(null); setPrintJob(options); }} />
        )}
      </div>
    </>
  );
}
