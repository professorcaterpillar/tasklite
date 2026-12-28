import { useCallback, useEffect, useRef, useState } from 'react';
import { enqueue, flush, pull, readState, resolveConflict, storageKey } from './taskSync.mjs';

export function useTasks(today) {
  const [state, setState] = useState({ tasks: [], pending: [] });
  const [status, setStatus] = useState('loading');
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState(null);
  const [failure, setFailure] = useState(null);
  const revision = useRef(0);
  const writing = useRef(false);
  const polling = useRef(null);
  const paused = useRef(false);

  const sync = useCallback(async (change, onSuccess) => {
    if (writing.current || (polling.current === revision.current && !change)) return;
    const start = ++revision.current;
    const current = () => revision.current === start;
    paused.current = false;
    setFailure(null);
    setConflict(null);

    function beginWrite() {
      writing.current = true;
      setSaving(true);
    }

    let durable = false;
    try {
      if (change) beginWrite();
      const local = change ? await change() : readState();
      if (!current()) return;
      durable = true;
      setState(local);
      if (navigator.onLine === false) {
        setStatus('offline');
        onSuccess?.();
        return;
      }
      if (local.pending.length) {
        beginWrite();
        const problem = await flush(setState);
        if (problem) {
          paused.current = true;
          setConflict(problem);
          setStatus('online');
          onSuccess?.();
          return;
        }
      }
      setStatus('online');
      if (change || onSuccess) {
        onSuccess?.();
        return;
      }

      // A user can save while this GET is outstanding. Both the local
      // revision and the shared browser snapshot must still match on return.
      polling.current = start;
      const next = await pull(today, current);
      if (!current()) return;
      setState(next);
      if (next.pending.length) {
        beginWrite();
        const problem = await flush(setState);
        paused.current = !!problem;
        setConflict(problem);
      }
    } catch (error) {
      if (!current()) return;
      if (durable && (error instanceof TypeError || error.name === 'TimeoutError')) {
        setStatus('offline');
        onSuccess?.();
      } else {
        paused.current = true;
        setStatus('error');
        setFailure({
          storage: !durable || error instanceof DOMException,
          retry: () => sync(durable ? undefined : change, onSuccess)
        });
      }
    } finally {
      if (current()) {
        writing.current = false;
        setSaving(false);
      }
      if (polling.current === start) polling.current = null;
    }
  }, [today]);

  useEffect(() => {
    function refresh() {
      if (!paused.current) sync();
    }
    function onStorage(event) {
      if (event.key === storageKey && !writing.current) {
        revision.current++;
        // Read the latest shared state, even if events arrive out of order.
        if (paused.current) sync();
        else setState(readState());
      }
    }
    // Strict Mode can immediately dispose the first subscription.
    let disposed = false;
    queueMicrotask(() => {
      if (!disposed) refresh();
    });
    const timer = setInterval(refresh, 10000);
    function offline() {
      if (!writing.current && !paused.current) {
        revision.current++;
        setStatus('offline');
      }
    }
    window.addEventListener('offline', offline);
    window.addEventListener('online', refresh);
    window.addEventListener('storage', onStorage);
    return () => {
      disposed = true;
      clearInterval(timer);
      window.removeEventListener('offline', offline);
      window.removeEventListener('online', refresh);
      window.removeEventListener('storage', onStorage);
    };
  }, [sync]);

  function saveTasks(updates, onSuccess, original) {
    // An open editor can predate the latest poll. Use the version it opened.
    const changes = updates.map(task => ({
      base: original === undefined ? state.tasks.find(item => item.id === task.id) ?? null : original,
      task
    }));
    return sync(() => enqueue(changes), onSuccess);
  }

  function deleteTask(task, onSuccess) {
    return sync(() => enqueue([{ base: task, task: null }]), onSuccess);
  }

  function resolve(keepMine) {
    return sync(() => resolveConflict(conflict, keepMine));
  }

  return {
    tasks: state.tasks, pending: state.pending.length, status, saving, failure,
    saveTasks, deleteTask, conflict, resolve, retry: () => sync()
  };
}
