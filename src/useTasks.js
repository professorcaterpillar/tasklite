import { useEffect, useRef, useState } from 'react';

const storageKey = 'task_tracker_data';

async function writeTask({ method, task }) {
  const signal = AbortSignal.timeout(30000);
  const response = method === 'DELETE'
    ? await fetch('/api/tasks/' + encodeURIComponent(task.id), { method, signal })
    : await fetch('/api/tasks', {
        method,
        signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(task)
      });
  if (!response.ok || (await response.json()).success !== true) {
    throw new Error('Task change was not confirmed');
  }
}

export function useTasks(today) {
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState(null);
  const pending = useRef(null);
  const revision = useRef(0);
  const connected = useRef(false);


  async function retry() {
    const batch = pending.current;
    if (!batch || batch.running) return;
    batch.running = true;
    setSaving(true);
    setFailure(null);
    try {
      if (batch.local) {
        localStorage.setItem(storageKey, JSON.stringify(batch.next));
      } else {
        // Keep the generated IDs and resume at the first unconfirmed request.
        while (batch.index < batch.changes.length) {
          await writeTask(batch.changes[batch.index]);
          batch.index++;
        }
      }
    } catch {
      const { method, task } = batch.changes[batch.index];
      setFailure({
        name: task.name,
        action: method === 'DELETE' ? 'delete' : 'save',
        remaining: batch.changes.length - batch.index
      });
      return;
    } finally {
      batch.running = false;
      setSaving(false);
    }
    setTasks(batch.next);
    pending.current = null;
    batch.onSuccess?.();
  }

  function persist(next, changes, onSuccess, local = offline) {
    if (pending.current) return;
    revision.current++;
    pending.current = { next, changes, onSuccess, local, index: 0 };
    return retry();
  }

  function saveTasks(updates, onSuccess) {
    const byId = new Map(tasks.map(task => [task.id, task]));
    updates.forEach(task => byId.set(task.id, task));
    return persist([...byId.values()], updates.map(task => ({ method: 'POST', task })), onSuccess);
  }

  function deleteTask(task, onSuccess) {
    return persist(tasks.filter(t => t.id !== task.id), [{ method: 'DELETE', task }], onSuccess);
  }

  useEffect(() => {
    let disposed = false;
    let reading = false;
    async function refresh() {
      if (reading || pending.current) return;
      reading = true;
      const start = revision.current;
      try {
        let data;
        let local = false;
        try {
          const response = await fetch('/api/tasks', { signal: AbortSignal.timeout(30000) });
          if (!response.ok) throw new Error('Storage unavailable');
          data = await response.json();
        } catch (error) {
          // Only an unreachable server can start a local session.
          if (!(error instanceof TypeError) || connected.current) throw error;
          local = true;
          data = JSON.parse(localStorage.getItem(storageKey) || '[]');
        }
        if (disposed || start !== revision.current) return;
        const changed = [];
        const next = data.map(task => {
          if (task.recurrence === 'none' && !task.completed && task.dueDate < today) {
            const rolled = { ...task, dueDate: today };
            changed.push({ method: 'POST', task: rolled });
            return rolled;
          }
          return task;
        });
        connected.current = !local;
        setOffline(local);
        setLoading(false);
        setLoadError(false);
        setTasks(data);
        if (changed.length) await persist(next, changed, undefined, local);
      } catch {
        if (!disposed && start === revision.current) setLoadError(true);
      } finally {
        reading = false;
      }
    }
    refresh();
    const interval = setInterval(refresh, 10000);
    return () => {
      disposed = true;
      clearInterval(interval);
    };
  }, [today]);

  return { tasks, saveTasks, deleteTask, saving, failure, retry, offline, loadError, loading };
}
