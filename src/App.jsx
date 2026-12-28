import {
  addDays, getProjectedTasksForColumn, isSeries, moveForward, moveOccurrence, toggleOccurrence
} from './recurrence.mjs';
import { createTaskId } from './taskSync.mjs';
import { useTasks } from './useTasks';
import React, { useState, useEffect, useRef } from 'react';
import { 
  Plus, 
  GripVertical, 
  CheckCircle2, 
  Circle, 
  Clock, 
  AlignLeft, 
  ChevronLeft, 
  ChevronRight,
  AlertCircle,
  X,
  Edit2,
  Printer,
  Calendar,
  RefreshCw,
  ArrowRight
} from 'lucide-react';

// --- Helper Functions ---
const getTodayStr = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const getColumns = (startDate) => {
  return Array.from({ length: 7 }, (_, i) => {
    const dateStr = addDays(startDate, i);
    const dateObj = new Date(dateStr + 'T12:00:00');
    
    let label = '';
    if (dateStr === getTodayStr()) label = 'Today';
    else if (dateStr === addDays(getTodayStr(), 1)) label = 'Tomorrow';
    else label = dateObj.toLocaleDateString('en-US', { weekday: 'long' });

    return {
      dateStr,
      label,
      shortDate: dateObj.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
      isToday: dateStr === getTodayStr()
    };
  });
};

const PRIORITIES = {
  High: { color: 'bg-red-900/40 text-red-300 border-red-800', dot: 'bg-red-500' },
  Medium: { color: 'bg-amber-900/40 text-amber-300 border-amber-800', dot: 'bg-amber-500' },
  Low: { color: 'bg-green-900/40 text-green-300 border-green-800', dot: 'bg-green-500' },
  Info: { color: 'bg-blue-900/40 text-blue-300 border-blue-800', dot: 'bg-blue-500' },
};

const sortTaskHierarchy = (a, b) => {
  if (a.completed !== b.completed) return Number(a.completed) - Number(b.completed);
  const pSort = { High: 1, Medium: 2, Low: 3, Info: 4 };
  if (pSort[a.priority] !== pSort[b.priority]) return pSort[a.priority] - pSort[b.priority];
  const timeA = parseFloat(a.timeEstimate) || 0;
  const timeB = parseFloat(b.timeEstimate) || 0;
  if (timeA !== timeB) return timeB - timeA;
  return (a.name || '').toLowerCase().localeCompare((b.name || '').toLowerCase());
};

export default function App() {
  const [isModalOpen, setIsModalOpen] = useState(false);
  const dragged = useRef(null);
  const [editingTask, setEditingTask] = useState(null);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [isCalendarModalOpen, setIsCalendarModalOpen] = useState(false);
  const [printTargetDate, setPrintTargetDate] = useState(addDays(getTodayStr(), 1)); // Default to Tomorrow
  const [boardStartDate, setBoardStartDate] = useState(getTodayStr());
  const [colWidth, setColWidth] = useState(300);
  const containerRef = useRef(null);

  const columns = getColumns(boardStartDate);
  const todayStr = getTodayStr();

  const { tasks, saveTasks, deleteTask, saving, failure, retry, status, pending, conflict, resolve } = useTasks(todayStr);
  const blocked = status === 'loading' || saving || !!failure || !!conflict;

  // Keyboard Shortcuts (N for New Task)
  useEffect(() => {
    const handleKeyDown = (e) => {
      const isInput = ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName);
      if (!blocked && !isInput && (e.key === 'n' || e.key === 'N') && !isModalOpen) {
        e.preventDefault();
        setEditingTask({
          name: '', completed: false, completedDates: [], recurrence: 'none', recurrenceInterval: 1, timeEstimate: 1.0, priority: 'Medium', notes: '', dueDate: addDays(todayStr, 1) // Default to tomorrow
        });
        setIsModalOpen(true);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [todayStr, isModalOpen, blocked]);

  // Responsive column width calculation
  useEffect(() => {
    const updateWidth = () => {
      if (!containerRef.current) return;
      const availableWidth = containerRef.current.clientWidth - 32;
      const winW = window.innerWidth;
      let count = winW >= 1280 ? 7 : winW >= 1024 ? 5 : winW >= 768 ? 3 : 1;
      const gapSpace = (count - 1) * 16; 
      setColWidth((availableWidth - gapSpace) / count);
    };
    updateWidth();
    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, []);

  const advanceUncompletedTasks = () => {
    const updates = moveForward(tasks, todayStr);
    if (updates.length) saveTasks(updates);
  };

  function handleDrop(event, targetDate) {
    event.preventDefault();
    const card = dragged.current;
    dragged.current = null;
    if (card && card.instanceId === event.dataTransfer.getData('taskId')) {
      moveTask(card, targetDate);
    }
  }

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
    const cleanedData = {
        ...taskData,
        id,
        completedDates: taskData.completedDates || []
    };
    
    await saveTasks([cleanedData], () => setIsModalOpen(false), editingTask.id ? editingTask : null);
  };

  const openNewTaskModal = (dateStr) => {
    setEditingTask({
      name: '', completed: false, completedDates: [], recurrence: 'none', recurrenceInterval: 1, timeEstimate: 1.0, priority: 'Medium', notes: '', dueDate: dateStr
    });
    setIsModalOpen(true);
  };

  const editTask = (instance) => {
    const baseTask = tasks.find(t => t.id === instance.id);
    setEditingTask(baseTask);
    setIsModalOpen(true);
  };

  const handlePrint = () => {
    setIsPrintModalOpen(false);
    setTimeout(() => window.print(), 100);
  };

  const printTasks = getProjectedTasksForColumn(printTargetDate, tasks, todayStr)
    .filter(task => !task.skipped)
    .sort(sortTaskHierarchy);

  return (
    <>
      {/* Printable Area */}
      <div className="hidden print:block print:p-8 text-black bg-white min-h-screen" style={{ WebkitPrintColorAdjust: 'exact', printColorAdjust: 'exact' }}>
        <h1 className="text-2xl font-bold mb-6 border-b-2 border-black pb-2">
          Daily Tasks - {new Date(printTargetDate + 'T12:00:00').toLocaleDateString()}
        </h1>
        <table className="w-full border-collapse border border-black text-xs">
          <thead>
            <tr className="bg-gray-200">
              <th className="border border-black p-1.5 text-center w-12">Done?</th>
              <th className="border border-black p-1.5 text-left">Task</th>
              <th className="border border-black p-1.5 text-left w-20">Priority</th>
              <th className="border border-black p-1.5 text-center w-20">Time (Hours)</th>
              <th className="border border-black p-1.5 text-left">Notes</th>
            </tr>
          </thead>
          <tbody>
            {printTasks.map((task, index) => {
              let printBg = index % 2 === 0 ? 'bg-white' : 'bg-gray-50'; // Default subtle alternating for info/none
              if (task.priority === 'High') printBg = 'bg-gray-300 font-bold';
              else if (task.priority === 'Medium') printBg = 'bg-gray-200 font-semibold';
              else if (task.priority === 'Low') printBg = 'bg-gray-100';

              return (
                <tr key={task.instanceId} className={printBg}>
                  <td className="border border-black p-1.5 text-center">
                    <div className={`w-4 h-4 border border-black mx-auto ${task.completed ? 'bg-black' : ''}`}></div>
                  </td>
                  <td className={`border border-black p-1.5 ${task.completed ? 'line-through text-gray-500 font-normal' : ''}`}>
                    {task.name} {isSeries(task) && '(R)'} {isSeries(task) && (' · ' + task.instanceDate)}
                  </td>
                  <td className="border border-black p-1.5">{task.priority}</td>
                  <td className="border border-black p-1.5 text-center">{Number(parseFloat(task.timeEstimate).toFixed(2))}</td>
                  <td className="border border-black p-1.5">{task.notes}</td>
                </tr>
              );
            })}
            {Array.from({ length: Math.max(0, 22 - printTasks.length) }).map((_, i) => {
              const globalIndex = printTasks.length + i;
              return (
                <tr key={`empty-${i}`} className={`h-8 ${globalIndex % 2 === 0 ? 'bg-white' : 'bg-gray-100'}`}>
                  <td className="border border-black p-1.5 text-center">
                    <div className="w-4 h-4 border border-black mx-auto"></div>
                  </td>
                  <td className="border border-black p-1.5"></td>
                  <td className="border border-black p-1.5"></td>
                  <td className="border border-black p-1.5"></td>
                  <td className="border border-black p-1.5"></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {conflict && (
        <div role="alertdialog" aria-modal="true" aria-labelledby="conflict-title" className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/70 p-4 print:hidden">
          <div className="max-h-[90vh] w-full max-w-lg overflow-auto rounded-xl border border-amber-400 bg-slate-900 p-5 shadow-lg">
            <h2 id="conflict-title" className="text-lg font-bold">{conflict.validationError ? 'Task rejected' : 'This task changed elsewhere'}</h2>
            <p className="mt-2 text-sm">
              {conflict.validationError || 'Choose which version to keep.'} This applies to all pending changes for this task.
            </p>
            <TaskVersion title="Server" task={conflict.current} />
            <TaskVersion title="This browser" task={conflict.draft} />
            <div className="mt-4 flex flex-wrap gap-3">
              <button autoFocus onClick={() => resolve(false)} className="rounded bg-blue-600 px-3 py-2">
                {conflict.validationError ? 'Discard pending changes for this task' : 'Use server version'}
              </button>
              {!conflict.validationError && (
                <button onClick={() => resolve(true)} className="rounded border border-slate-500 px-3 py-2">
                  {!conflict.draft ? 'Confirm deletion' : !conflict.current ? 'Restore my task' : 'Replace server version'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
      {failure && (
        <div role="alert" className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/60 p-4 print:hidden">
          <div className="max-w-md rounded-xl border border-red-400 bg-slate-900 p-5 shadow-lg">
            <p>{failure.storage ? 'Couldn’t store changes in this browser. Check available space and browser permissions.' :
              pending ? 'The server couldn’t confirm your changes. They are saved in this browser.' : 'Couldn’t load tasks from the server.'}</p>
            <p className="my-3 text-sm">{pending} pending</p>
            <button type="button" autoFocus onClick={failure.retry} className="rounded bg-blue-600 px-4 py-2 text-white">Retry</button>
          </div>
        </div>
      )}
      <div role="status" className={`flex items-center justify-center gap-3 px-4 py-1.5 text-sm print:hidden ${status === 'offline' ? 'bg-amber-900 text-amber-100' : 'bg-slate-950 text-slate-300'}`}>
        <span>{saving ? 'Syncing…' : { loading: 'Loading tasks…', offline: 'Offline · Saved in this browser', online: 'Connected', error: 'Sync failed' }[status]}</span>
        <span>{pending} pending</span>
        {status === 'offline' && !saving && <button onClick={retry} className="underline">Retry</button>}
      </div>
      <div inert={blocked ? '' : undefined} className="min-h-screen bg-slate-900 flex flex-col font-sans print:hidden">
        {/* Header */}
        <header className="bg-slate-800 border-b border-slate-700 px-6 py-4 flex justify-between items-center shadow-sm sticky top-0 z-10">
          <div>
            <h1 className="text-2xl font-bold text-slate-100">Task Tracker</h1>
            <p className="text-sm text-slate-400">Plan your week down to the decimal</p>
          </div>
          <div className="flex gap-2">
            {boardStartDate !== todayStr && (
              <button 
                type="button"
                onClick={() => setBoardStartDate(todayStr)}
                className="bg-slate-800 border border-slate-600 hover:bg-slate-700 text-slate-300 px-4 py-2 rounded-lg font-medium flex items-center transition-colors shadow-sm"
              >
                Today
              </button>
            )}
            <button 
              type="button"
              onClick={advanceUncompletedTasks}
              title="Move today's incomplete tasks to tomorrow"
              className="bg-slate-800 border border-slate-600 hover:bg-slate-700 text-slate-300 px-4 py-2 rounded-lg font-medium flex items-center transition-colors shadow-sm"
            >
              <ArrowRight size={20} className="mr-2 sm:mr-0 lg:mr-1" /> <span className="hidden lg:inline">Move Forward</span>
            </button>
            <button 
              type="button"
              onClick={() => setIsCalendarModalOpen(true)}
              className="bg-slate-800 border border-slate-600 hover:bg-slate-700 text-slate-300 px-4 py-2 rounded-lg font-medium flex items-center transition-colors shadow-sm"
            >
              <Calendar size={20} className="mr-2 sm:mr-0 lg:mr-1" /> <span className="hidden lg:inline">Jump</span>
            </button>
            <button 
              type="button"
              onClick={() => {
                setPrintTargetDate(addDays(todayStr, 1));
                setIsPrintModalOpen(true);
              }}
              className="bg-slate-800 border border-slate-600 hover:bg-slate-700 text-slate-300 px-4 py-2 rounded-lg font-medium flex items-center transition-colors shadow-sm"
            >
              <Printer size={20} className="mr-2 sm:mr-1" /> <span className="hidden sm:inline">Print</span>
            </button>
            <button 
              type="button"
              onClick={() => openNewTaskModal(addDays(todayStr, 1))}
              className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg font-medium flex items-center transition-colors shadow-sm"
            >
              <Plus size={20} className="mr-1" /> <span className="hidden sm:inline">Add Task</span>
            </button>
          </div>
        </header>

        {/* Main Board */}
        <main ref={containerRef} className="flex-1 overflow-x-auto overflow-y-hidden">
          <div className="flex h-full p-4 gap-4 snap-x snap-mandatory items-start w-max min-h-[calc(100vh-80px)]">
            {columns.map(col => {
              const columnTasks = getProjectedTasksForColumn(col.dateStr, tasks, todayStr);
              const totalHours = columnTasks
                .filter(t => !t.skipped && t.priority !== 'Info')
                .reduce((sum, t) => sum + parseFloat(t.timeEstimate || 0), 0);

              return (
                <div 
                  key={col.dateStr}
                  style={{ width: `${colWidth}px` }}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => handleDrop(e, col.dateStr)}
                  className="bg-slate-800/50 border border-slate-700 rounded-xl flex flex-col max-h-full shrink-0 snap-center shadow-sm transition-all"
                >
                  {/* Column Header */}
                  <div className={`p-3 border-b border-slate-700 rounded-t-xl ${col.isToday ? 'bg-blue-900/20' : 'bg-slate-800'}`}>
                    <div className="flex justify-between items-end mb-1">
                      <h2 className="font-bold text-slate-200 flex items-center gap-2">
                        {col.label}
                        {col.isToday && <span className="text-[10px] uppercase tracking-wider bg-blue-900/50 text-blue-300 px-2 py-0.5 rounded-full">Current</span>}
                      </h2>
                      <span className="text-sm font-medium text-slate-400">{col.shortDate}</span>
                    </div>
                    <div className="text-sm font-medium text-slate-300 bg-slate-700/50 inline-block px-2 py-1 rounded-md mt-1 border border-slate-600/50">
                      {Number(totalHours.toFixed(2))} hrs planned
                    </div>
                  </div>

                  {/* Task List */}
                  <div className="flex-1 overflow-y-auto p-3 space-y-3">
                    {columnTasks.length === 0 ? (
                      <div className="text-center py-8 text-slate-500 text-sm border-2 border-dashed border-slate-700 rounded-lg">
                        No tasks scheduled
                      </div>
                    ) : (
                      columnTasks.sort(sortTaskHierarchy).map(task => (
                        <TaskCard 
                          key={task.instanceId}
                          task={task}
                          isPastDue={task.isOverdue}
                          onToggle={() => toggleCompletion(task)}
                          onEdit={() => editTask(task)}
                          onDragStart={event => {
                            dragged.current = task;
                            event.dataTransfer.setData('taskId', task.instanceId);
                          }}
                          onSkip={() => toggleCompletion(task, 'skippedDates')}
                          onMove={(days) => moveTask(task, addDays(task.displayDate, days))}
                        />
                      ))
                    )}
                    
                    <button 
                      onClick={() => openNewTaskModal(col.dateStr)}
                      className="w-full py-2 flex items-center justify-center text-sm font-medium text-slate-400 hover:text-slate-200 hover:bg-slate-700/50 rounded-lg transition-colors border border-transparent hover:border-slate-600 dashed"
                    >
                      <Plus size={16} className="mr-1" /> Add to {col.isToday ? 'Today' : col.label}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </main>

        {/* Edit/Add Modal */}
        {isModalOpen && (
          <TaskModal 
            task={editingTask} 
            onSave={saveTask} 
            onClose={() => setIsModalOpen(false)} 
            onDelete={() => deleteTask(editingTask, () => setIsModalOpen(false))}
          />
        )}

        {/* Print Selection Modal */}
        {isPrintModalOpen && (
          <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm flex justify-center items-center p-4 z-50">
            <div className="bg-slate-800 rounded-xl shadow-xl w-full max-w-sm overflow-hidden border border-slate-700">
              <div className="flex justify-between items-center p-4 border-b border-slate-700 bg-slate-900/50">
                <h2 className="text-lg font-bold text-slate-100">Print Tasks</h2>
                <button onClick={() => setIsPrintModalOpen(false)} className="text-slate-400 hover:text-slate-200 p-1 rounded-md hover:bg-slate-700 transition-colors">
                  <X size={20} />
                </button>
              </div>
              <div className="p-5 space-y-4">
                <p className="text-sm text-slate-400 mb-4">Select which day's tasks you would like to print in a tabular format.</p>
                <div>
                  <label className="block text-sm font-semibold text-slate-300 mb-2">Day to Print</label>
                  <select 
                    value={printTargetDate}
                    onChange={(e) => setPrintTargetDate(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 text-slate-100 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value={addDays(todayStr, 1)}>Tomorrow</option>
                    <option value={todayStr}>Today</option>
                  </select>
                </div>
                <div className="pt-4 flex justify-end gap-2 border-t border-slate-700 mt-6">
                  <button 
                    onClick={() => setIsPrintModalOpen(false)}
                    className="px-4 py-2 text-sm font-medium text-slate-300 hover:bg-slate-700 rounded-lg transition-colors"
                  >
                    Cancel
                  </button>
                  <button 
                    onClick={handlePrint}
                    className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors shadow-sm flex items-center"
                  >
                    <Printer size={16} className="mr-2" /> Print Page
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Calendar Selection Modal */}
        {isCalendarModalOpen && (
          <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm flex justify-center items-center p-4 z-50">
            <div className="bg-slate-800 rounded-xl shadow-xl w-full max-w-sm overflow-hidden border border-slate-700">
              <div className="flex justify-between items-center p-4 border-b border-slate-700 bg-slate-900/50">
                <h2 className="text-lg font-bold text-slate-100">Jump to Date</h2>
                <button onClick={() => setIsCalendarModalOpen(false)} className="text-slate-400 hover:text-slate-200 p-1 rounded-md hover:bg-slate-700 transition-colors">
                  <X size={20} />
                </button>
              </div>
              <div className="p-5 space-y-4">
                <p className="text-sm text-slate-400 mb-4">Select the starting date for your 7-day board view.</p>
                <div>
                  <label className="block text-sm font-semibold text-slate-300 mb-2">Start Date</label>
                  <input 
                    type="date"
                    value={boardStartDate}
                    onChange={(e) => setBoardStartDate(e.target.value)}
                    style={{ colorScheme: 'dark' }}
                    className="w-full bg-slate-900 border border-slate-700 text-slate-100 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div className="pt-4 flex justify-end gap-2 border-t border-slate-700 mt-6">
                  <button 
                    onClick={() => {
                      setBoardStartDate(todayStr);
                      setIsCalendarModalOpen(false);
                    }}
                    className="px-4 py-2 text-sm font-medium text-blue-400 hover:bg-slate-700 rounded-lg transition-colors mr-auto"
                  >
                    Reset to Today
                  </button>
                  <button 
                    onClick={() => setIsCalendarModalOpen(false)}
                    className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors shadow-sm"
                  >
                    View Date
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
}

// --- Task Card Component ---
function TaskCard({ task, isPastDue, onToggle, onEdit, onDragStart, onMove, onSkip }) {
  const pStyle = PRIORITIES[task.priority];

  return (
    <div 
      draggable
      onDragStart={onDragStart}
      className={`bg-slate-800 border p-3 rounded-lg shadow-sm group cursor-grab active:cursor-grabbing transition-all ${task.completed ? 'opacity-60 border-slate-700' : isPastDue ? 'border-red-500/50' : 'border-slate-700 hover:border-blue-500'}`}
    >
      <div className="flex items-start gap-3">
        <button aria-label={task.skipped ? 'Restore skipped occurrence' : task.completed ? 'Reopen task' : 'Complete task'} onClick={task.skipped ? onSkip : onToggle} className="mt-0.5 text-slate-500 hover:text-blue-400 transition-colors shrink-0">
          {task.skipped ? <X size={20} /> : task.completed ? <CheckCircle2 className="text-green-500" size={20} /> : <Circle size={20} />}
        </button>
        
        <div className="flex-1 min-w-0">
          <div className="flex justify-between items-start mb-1 gap-2">
            <h3 className={`font-semibold text-sm leading-tight break-words flex items-start gap-1.5 ${task.completed ? 'text-slate-500 line-through' : 'text-slate-200'}`}>
              {task.recurrence !== 'none' && <RefreshCw size={12} className="text-blue-400 mt-1 shrink-0" />}
              {task.name}
            </h3>
            <button aria-label={isSeries(task) ? 'Edit series' : 'Edit task'}
              onClick={onEdit}
              title={isSeries(task) ? 'Edit series' : 'Edit task'}
              className="text-slate-400 hover:text-blue-400 lg:opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity">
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
              <button onClick={onSkip} className="text-xs text-blue-300 hover:underline">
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
              {task.notes}
            </p>
          )}
        </div>
      </div>

      {/* Mobile Move Controls */}
      <div className="mt-3 pt-2 border-t border-slate-700 flex justify-between lg:hidden lg:group-hover:flex transition-opacity">
        <button aria-label="Move back one day" onClick={() => onMove(-1)} className="p-1 text-slate-500 hover:text-blue-400 hover:bg-blue-900/30 rounded"><ChevronLeft size={16}/></button>
        <div className="text-[10px] text-slate-500 font-medium uppercase tracking-widest flex items-center">{isSeries(task) ? 'Move occurrence' : 'Move task'}</div>
        <button aria-label="Move ahead one day" onClick={() => onMove(1)} className="p-1 text-slate-500 hover:text-blue-400 hover:bg-blue-900/30 rounded"><ChevronRight size={16}/></button>
      </div>
    </div>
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

function TaskModal({ task, onSave, onClose, onDelete }) {
  const [formData, setFormData] = useState(task || {
    name: '', completed: false, completedDates: [], recurrence: 'none', recurrenceInterval: 1, timeEstimate: 1.0, priority: 'Medium', notes: '', dueDate: getTodayStr()
  });
  
  const inputRef = useRef(null);

  // Auto-focus logic for text box
  useEffect(() => {
    if (inputRef.current) {
      inputRef.current.focus();
    }
  }, []);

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

  return (
    <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm flex justify-center items-center p-4 z-50">
      <div className="bg-slate-800 rounded-xl shadow-xl w-full max-w-md max-h-[95vh] overflow-y-auto border border-slate-700">
        <div className="flex justify-between items-center p-4 border-b border-slate-700 bg-slate-900/50">
          <h2 className="text-lg font-bold text-slate-100">{isSeries(task) && task.id ? 'Edit series' : formData.id ? 'Edit Task' : 'New Task'}</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-200 p-1 rounded-md hover:bg-slate-700 transition-colors">
            <X size={20} />
          </button>
        </div>

        <form 
          onSubmit={handleSubmit} 
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
              e.preventDefault();
              if (!e.repeat) e.currentTarget.requestSubmit();
            }
          }}
          className="p-5 space-y-4"
        >
          {task?.id && isSeries(task) && (
            <p className="text-sm text-blue-200">Changes apply to the entire series. Drag a card or use its arrows to move just one occurrence.</p>
          )}
          {/* 1. Task Name */}
          <div>
            <label className="block text-sm font-semibold text-slate-300 mb-1">Task Name</label>
            <input 
              ref={inputRef}
              required
              pattern=".*\S.*"
              title="Enter a task name containing at least one non-space character"
              name="name"
              value={formData.name}
              onChange={handleChange}
              className="w-full bg-slate-900 border border-slate-700 text-slate-100 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-shadow"
              placeholder="What needs to be done?"
            />
          </div>

          {/* 2. Priority & Time Estimate */}
          <div className="flex gap-4">
            <div className="flex-1">
              <label className="block text-sm font-semibold text-slate-300 mb-1">Priority</label>
              <select 
                name="priority"
                value={formData.priority}
                onChange={handleChange}
                className="w-full bg-slate-900 border border-slate-700 text-slate-100 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="High">High</option>
                <option value="Medium">Medium</option>
                <option value="Low">Low</option>
                <option value="Info">Info</option>
              </select>
            </div>
            
            <div className="w-1/3">
              <label className="block text-sm font-semibold text-slate-300 mb-1">Est. Hours</label>
              <input 
                type="number"
                required
                step="0.01"
                min="0"
                name="timeEstimate"
                value={formData.timeEstimate}
                onChange={handleChange}
                className="w-full bg-slate-900 border border-slate-700 text-slate-100 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          {/* 3. Notes */}
          <div>
            <label className="block text-sm font-semibold text-slate-300 mb-1">Notes</label>
            <textarea 
              name="notes"
              value={formData.notes}
              onChange={handleChange}
              rows="3"
              className="w-full bg-slate-900 border border-slate-700 text-slate-100 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
              placeholder="Add any extra details here..."
            ></textarea>
          </div>

          {/* 4. Start Date & Recurrence */}
          <div className="flex gap-4">
            <div className="flex-1">
              <label className="block text-sm font-semibold text-slate-300 mb-1">Start Date</label>
              <input 
                type="date"
                required
                min="0001-01-01"
                max="9999-12-31"
                name="dueDate"
                value={formData.dueDate}
                onChange={handleChange}
                style={{ colorScheme: 'dark' }}
                className="w-full bg-slate-900 border border-slate-700 text-slate-100 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            
            <div className="flex-1">
              <label className="block text-sm font-semibold text-slate-300 mb-1">Recurrence</label>
              <select 
                name="recurrence"
                value={formData.recurrence || 'none'}
                onChange={handleChange}
                className="w-full bg-slate-900 border border-slate-700 text-slate-100 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="none">None (One-time)</option>
                <option value="daily">Daily</option>
                <option value="weekdays">Weekdays</option>
                <option value="weekends">Weekends</option>
                <option value="weekly">Weekly</option>
                <option value="monthly">Monthly</option>
                <option value="yearly">Yearly</option>
                <option value="last_weekday">Last Weekday of Month</option>
                <option value="last_of_day">Last {formData.dueDate ? new Date(formData.dueDate + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long' }) : 'Day'} of Month</option>
              </select>

              {['daily', 'weekly', 'monthly', 'yearly'].includes(formData.recurrence) && (
                <div className="flex items-center gap-2 mt-2">
                  <span className="text-sm text-slate-400">Every</span>
                  <input 
                    type="number" 
                    required
                    min="1"
                    step="1"
                    max={Number.MAX_SAFE_INTEGER}
                    name="recurrenceInterval" 
                    value={formData.recurrenceInterval ?? 1}
                    onChange={handleChange}
                    className="w-16 bg-slate-900 border border-slate-700 text-slate-100 rounded-lg px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 text-center"
                  />
                  <span className="text-sm text-slate-400">
                    {formData.recurrence === 'daily' ? 'days' : formData.recurrence === 'weekly' ? 'weeks' : formData.recurrence === 'monthly' ? 'months' : 'years'}
                  </span>
                </div>
              )}
            </div>
          </div>

          <div className="pt-4 flex justify-between items-center border-t border-slate-700 mt-6">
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
    </div>
  );
}
