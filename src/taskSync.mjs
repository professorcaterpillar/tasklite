export const storageKey = 'task_tracker_data';

// getRandomValues also works when a local development server uses plain HTTP.
export function createTaskId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

// A cache and its unsent changes must survive a refresh together, even when
// the last task was deleted. A change keeps the exact task seen before editing.
function readState() {
  const raw = localStorage.getItem(storageKey);
  if (raw === null) return { tasks: [], pending: [] };
  const saved = JSON.parse(raw);
  if (Array.isArray(saved)) {
    // Older versions stored only offline tasks. Treat them as creates so an
    // existing server record with the same ID requires an explicit decision.
    return { tasks: saved, pending: saved.map(task => ({ base: null, task })) };
  }
  if (!Array.isArray(saved.tasks) || !Array.isArray(saved.pending)) {
    throw new Error('Invalid browser task data');
  }
  return saved;
}

function replace(tasks, id, next) {
  const byId = new Map(tasks.map(task => [task.id, task]));
  if (next) byId.set(id, next);
  else byId.delete(id);
  return [...byId.values()];
}

// Serialize short read/modify/write operations across tabs. Never hold the
// browser lock while waiting for the network.
function updateState(change) {
  function update() {
    const state = readState();
    if (change(state) !== false) {
      const next = JSON.stringify(state);
      if (next !== localStorage.getItem(storageKey)) localStorage.setItem(storageKey, next);
    }
    return state;
  }
  return navigator.locks ? navigator.locks.request(storageKey, update) : update();
}

export function enqueue(changes) {
  return updateState(state => {
    const byId = new Map(state.tasks.map(task => [task.id, task]));
    for (const { base, task } of changes) {
      if (task) byId.set(task.id, task);
      else byId.delete(base.id);
    }
    state.tasks = [...byId.values()];
    state.pending.push(...changes);
  });
}

export function resolveConflict(conflict, keepMine) {
  return updateState(state => {
    if (JSON.stringify(state.pending) !== conflict.queue) return false;
    const { id, current, draft } = conflict;
    state.pending = state.pending.filter(change => (change.task ?? change.base).id !== id);
    if (keepMine && (current || draft)) {
      state.pending.unshift({ base: current, task: draft });
    } else {
      state.tasks = replace(state.tasks, id, current);
    }
  });
}

async function write(change) {
  const deleting = !change.task;
  const response = await fetch(deleting ? '/api/tasks/' + encodeURIComponent(change.base.id) : '/api/tasks', {
    method: deleting ? 'DELETE' : 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(30000),
    body: JSON.stringify(change)
  });
  if (response.status === 409) return response.json();
  if (response.status === 400) {
    const rejected = await response.json();
    // Retrying the same invalid draft would block every later offline edit.
    if (Object.hasOwn(rejected, 'current')) {
      return { current: rejected.current, validationError: rejected.error };
    }
  }
  if (!response.ok || (await response.json()).success !== true) {
    throw new Error('Task change was not confirmed');
  }
  return null;
}

export async function flush(onProgress) {
  let state = readState();
  while (state.pending.length) {
    const first = state.pending[0];
    const conflict = await write(first);
    if (conflict) {
      const latest = readState();
      if (JSON.stringify(latest.pending) !== JSON.stringify(state.pending)) {
        state = latest;
        continue;
      }
      const id = (first.task ?? first.base).id;
      const draft = state.tasks.find(task => task.id === id) ?? null;
      return { id, current: conflict.current, validationError: conflict.validationError, draft, queue: JSON.stringify(state.pending) };
    }
    state = await updateState(latest => {
      // Another tab may have acknowledged this request while it was in flight.
      if (JSON.stringify(latest.pending[0]) !== JSON.stringify(first)) return false;
      latest.pending.shift();
    });
    onProgress(state);
  }
  return null;
}

export async function pull(today, isCurrent) {
  const snapshot = localStorage.getItem(storageKey);
  const response = await fetch('/api/tasks', { signal: AbortSignal.timeout(30000), cache: 'no-store' });
  if (!response.ok) throw new Error('Storage unavailable');
  const data = await response.json();
  if (!Array.isArray(data)) throw new Error('Invalid task list');
  return updateState(state => {
    if (!isCurrent() || state.pending.length || snapshot !== localStorage.getItem(storageKey)) {
      return false;
    }
    state.tasks = data.map(base => {
      if (base.recurrence === 'none' && !base.completed && base.dueDate < today) {
        const task = { ...base, dueDate: today };
        state.pending.push({ base, task });
        return task;
      }
      return base;
    });
  });
}

export { readState };
