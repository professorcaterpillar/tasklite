import { test as nodeTest } from 'node:test';
import assert from 'node:assert/strict';
import { enqueue, flush, pull, readState, resolveConflict, storageKey } from '../src/taskSync.mjs';

const today = '2026-12-28';
const first = { id: 'a', name: 'one' };
const second = { id: 'b', name: 'two' };
const edited = { ...first, name: 'edited' };
const realFetch = globalThis.fetch;
const originalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
const ok = () => Response.json({ success: true });
const refresh = () => pull(today, () => true);
const upload = () => flush(() => {});

// Limit the storage and fetch replacements to these browser tests, even
// when Node runs the HTTP tests in the same process.
function test(name, run) {
  nodeTest(name, async t => {
    const data = new Map();
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) }
    });
    t.after(() => {
      globalThis.fetch = realFetch;
      if (originalStorage) Object.defineProperty(globalThis, 'localStorage', originalStorage);
      else delete globalThis.localStorage;
    });
    globalThis.fetch = async () => Response.json([first, second]);
    await run();
  });
}

test('offline create, edit and delete survive reload and a partial reconnect', async () => {
  await refresh();
  const created = { id: 'c', name: 'created' };
  const changes = [{ base: null, task: created }, { base: first, task: edited }, { base: second, task: null }];
  await enqueue(changes);
  globalThis.fetch = async () => { throw new TypeError('offline'); };
  await assert.rejects(upload(), /offline/);
  assert.deepEqual(readState(), { tasks: [edited, created], pending: changes });
  const requests = [];
  globalThis.fetch = async (url, options) => {
    requests.push([url, options.method, JSON.parse(options.body)]);
    return requests.length === 2 ? new Response(null, { status: 500 }) : ok();
  };
  await assert.rejects(upload());
  assert.deepEqual(readState().pending, changes.slice(1));
  await upload();
  assert.deepEqual(requests.map(r => r[2]), [changes[0], changes[1], changes[1], changes[2]]);
  assert.deepEqual(requests.at(-1).slice(0, 2), ['/api/tasks/b', 'DELETE']);
  assert.deepEqual(readState(), { tasks: [edited, created], pending: [] });
});

test('deleting the final task persists an empty list and its pending deletion', async () => {
  globalThis.fetch = async () => Response.json([first]);
  await refresh();
  await enqueue([{ base: first, task: null }]);
  assert.deepEqual(readState(), { tasks: [], pending: [{ base: first, task: null }] });
  globalThis.fetch = async () => { throw new TypeError('offline'); };
  await assert.rejects(upload());
  assert.deepEqual(readState().tasks, []);
  globalThis.fetch = ok;
  await upload();
  assert.deepEqual(readState(), { tasks: [], pending: [] });
});

test('an earlier poll cannot replace a pending or already acknowledged edit', async () => {
  for (const confirm of [false, true]) {
    globalThis.fetch = async () => Response.json([first]);
    await refresh();
    let finish;
    globalThis.fetch = () => new Promise(resolve => { finish = resolve; });
    const stale = refresh();
    await enqueue([{ base: first, task: edited }]);
    globalThis.fetch = ok;
    if (confirm) await upload();
    finish(Response.json([first]));
    assert.deepEqual((await stale).tasks, [edited]);
    assert.deepEqual(readState().tasks, [edited]);
    await upload();
  }
});

test('conflict choices preserve unrelated work and check the displayed server version again', async () => {
  const completed = { ...first, completed: true };
  await refresh();
  await enqueue([{ base: first, task: edited }, { base: second, task: null }]);
  globalThis.fetch = async () => Response.json({ current: completed }, { status: 409 });
  const conflict = await upload();
  assert.deepEqual(conflict.draft, edited);
  assert.deepEqual(conflict.current, completed);
  await resolveConflict(conflict, true);
  assert.deepEqual(readState().pending[0], { base: completed, task: edited });
  globalThis.fetch = async () => Response.json({ current: null }, { status: 409 });
  const deleted = await upload();
  await resolveConflict(deleted, false);
  assert.deepEqual(readState(), { tasks: [], pending: [{ base: second, task: null }] });
});

test('a new change from another tab invalidates a conflict decision already on screen', async () => {
  await refresh();
  await enqueue([{ base: first, task: edited }]);
  globalThis.fetch = async () => Response.json({ current: null }, { status: 409 });
  const conflict = await upload();
  const latest = { ...edited, name: 'another tab' };
  await enqueue([{ base: edited, task: latest }]);
  await resolveConflict(conflict, false);
  assert.equal(readState().pending.length, 2);
  assert.deepEqual((await upload()).draft, latest);
});

test('two tabs confirming the same change cannot skip a following change', async () => {
  await refresh();
  await enqueue([{ base: first, task: edited }, { base: second, task: null }]);
  let acknowledge;
  globalThis.fetch = () => new Promise(resolve => { acknowledge = resolve; });
  const delayed = upload();
  globalThis.fetch = async (_, options) => options.method === 'DELETE'
    ? new Response(null, { status: 500 }) : ok();
  await assert.rejects(upload());
  acknowledge(ok());
  await assert.rejects(delayed);
  assert.deepEqual(readState().pending, [{ base: second, task: null }]);
});

test('legacy browser-only tasks are submitted as creates and never used as a stale update', async () => {
  localStorage.setItem(storageKey, JSON.stringify([first]));
  assert.deepEqual(readState().pending, [{ base: null, task: first }]);
  globalThis.fetch = ok;
  await upload();
  assert.deepEqual(readState(), { tasks: [first], pending: [] });
});
