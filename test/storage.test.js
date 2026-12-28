const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const { createApp } = require('../server');

async function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tasklite-'));
  const file = path.join(dir, 'tasks.json');
  const server = createApp(dir).listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const url = 'http://127.0.0.1:' + server.address().port + '/api/tasks';
  let base = null;
  async function write(task, expected = base) {
    const response = await fetch(task ? url : url + '/a', {
      method: task ? 'POST' : 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ task, base: expected })
    });
    if (response.ok) base = task;
    return response;
  }
  const post = name => write({ id: 'a', name });
  const remove = () => write(null);
  const get = () => fetch(url);
  return { dir, file, post, remove, get, write };
}

test('stale updates and deletes cannot overwrite completion or resurrect a removed task', async t => {
  const { write, get } = await fixture(t);
  const original = { id: 'a', name: 'original', completed: false };
  const completed = { ...original, completed: true };
  const draft = { ...original, name: 'stale edit' };
  assert.equal((await write(original)).status, 200);
  assert.equal((await write(completed, original)).status, 200);
  assert.equal((await write(completed, original)).status, 200);
  for (const next of [draft, null]) {
    const stale = await write(next, original);
    assert.equal(stale.status, 409);
    assert.deepEqual((await stale.json()).current, completed);
  }
  assert.deepEqual(await (await get()).json(), [completed]);
  assert.equal((await write(null, completed)).status, 200);
  const late = await write(draft, original);
  assert.equal(late.status, 409);
  assert.equal((await late.json()).current, null);
  assert.deepEqual(await (await get()).json(), []);
});

test('maintenance keeps recurring decisions beyond 1,000 days while expiring old one-time work', async t => {
  const { file, get } = await fixture(t);
  const series = {
    id: 'series', dueDate: '2012-02-29', recurrence: 'yearly', recurrenceInterval: 4,
    completedDates: ['2012-02-29'], skippedDates: ['2016-02-29'],
    deferredDates: { '2020-02-29': '2020-03-01' }
  };
  const once = { id: 'once', dueDate: '2012-02-29', recurrence: 'none', completed: true };
  fs.writeFileSync(file, JSON.stringify([series, once]));
  const { getProjectedTasksForColumn } = await import('../src/recurrence.mjs');
  const day = '2024-02-29';
  for (let i = 0; i < 2; i++) {
    const saved = await (await get()).json();
    assert.deepEqual(saved, [series]);
    assert.deepEqual(JSON.parse(fs.readFileSync(file)), [series]);
    const cards = getProjectedTasksForColumn(day, saved, day);
    assert.deepEqual(cards.map(card => card.instanceDate).sort(), ['2020-02-29', day]);
    assert.equal(getProjectedTasksForColumn('2012-02-29', saved, day)[0].completed, true);
  }
});

test('only a fresh database starts empty', async t => {
  const { file, get, post, remove } = await fixture(t);
  assert.deepEqual(await (await get()).json(), []);
  assert.equal((await post('first')).status, 200);
  for (const raw of ['[{"id":', '{}', '[null]', '']) {
    fs.writeFileSync(file, raw);
    assert.equal((await get()).status, 500);
    assert.equal((await post('replacement')).status, 500);
    assert.equal((await remove()).status, 500);
    assert.equal(fs.readFileSync(file, 'utf8'), raw);
  }
});

test('read failures block writes even for valid JSON', async t => {
  const { file, post, remove } = await fixture(t);
  const raw = '[{"id":"a"}]';
  fs.writeFileSync(file, raw);
  const read = fs.readFileSync;
  t.mock.method(fs, 'readFileSync', (target, ...args) => {
    if (target === file) throw Object.assign(new Error(), { code: 'EACCES' });
    return read(target, ...args);
  });
  assert.equal((await post('replacement')).status, 500);
  assert.equal((await remove()).status, 500);
  assert.equal(read(file, 'utf8'), raw);
});

test('interrupted replacement fails POST and DELETE and leaves the previous file intact', async t => {
  const { dir, file, post, remove, get } = await fixture(t);
  await post('first');
  await post('second');
  const before = fs.readFileSync(file);
  const rename = fs.renameSync;
  const attempts = [];
  t.mock.method(fs, 'renameSync', (source, target) => {
    if (target === file) {
      attempts.push({ dir: path.dirname(source), tasks: JSON.parse(fs.readFileSync(source)) });
      throw Object.assign(new Error(), { code: 'ENOSPC' });
    }
    rename(source, target);
  });
  for (const response of [await post('third'), await remove()]) {
    assert.equal(response.status, 500);
    assert.deepEqual(await response.json(), { error: 'Task storage unavailable' });
  }
  assert.deepEqual(attempts, [
    { dir, tasks: [{ id: 'a', name: 'third' }] },
    { dir, tasks: [] }
  ]);
  assert.deepEqual(fs.readFileSync(file), before);
  assert.deepEqual(await (await get()).json(), [{ id: 'a', name: 'second' }]);
  assert.equal(fs.readdirSync(dir).some(name => name.endsWith('.tmp')), false);
  assert.equal(JSON.parse(fs.readFileSync(file + '.bak.2'))[0].name, 'first');
});

test('a partial write during maintenance blocks the request and cleans up the temporary file', async t => {
  const { dir, file, get, post, remove } = await fixture(t);
  const raw = '[{"id":"a","completed":true,"recurrence":"none","dueDate":"2001-01-01"}]';
  fs.writeFileSync(file, raw);
  const write = fs.writeFileSync;
  t.mock.method(fs, 'writeFileSync', (target, data, options) => {
    if (target.startsWith(file + '.') && !target.includes('.bak.')) {
      write(target, '[', options);
      throw Object.assign(new Error(), { code: 'ENOSPC' });
    }
    write(target, data, options);
  });
  for (const request of [get, () => post('new'), remove]) {
    assert.equal((await request()).status, 500);
    assert.equal(fs.readFileSync(file, 'utf8'), raw);
    assert.equal(fs.readdirSync(dir).some(name => name.endsWith('.tmp')), false);
  }
});

test('rotate three versions and restore a previous task list after deletion', async t => {
  const { dir, file, post, remove, get } = await fixture(t);
  for (const version of ['one', 'two', 'three', 'four']) {
    assert.equal((await post(version)).status, 200);
  }
  assert.equal((await remove()).status, 200);
  assert.deepEqual(await (await get()).json(), []);
  assert.equal(fs.readdirSync(dir).length, 4);
  const versions = [1, 2, 3].map(i => JSON.parse(fs.readFileSync(file + '.bak.' + i))[0].name);
  assert.deepEqual(versions, ['four', 'three', 'two']);
  fs.unlinkSync(file);
  assert.equal((await post('replacement')).status, 500);
  fs.copyFileSync(file + '.bak.2', file);
  assert.deepEqual(await (await get()).json(), [{ id: 'a', name: 'three' }]);
});
