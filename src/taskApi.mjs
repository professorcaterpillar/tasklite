export async function write(change) {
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

export async function readTasks() {
  const response = await fetch('/api/tasks', { signal: AbortSignal.timeout(30000), cache: 'no-store' });
  if (!response.ok) throw new Error('Storage unavailable');
  const data = await response.json();
  if (!Array.isArray(data)) throw new Error('Invalid task list');
  return data;
}
