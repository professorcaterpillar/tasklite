const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const io = require('node:fs/promises');
const { createApp, scheduleCleanup } = require('../server');

function example(name) {
  return { id: 'a', name, dueDate: '2032-02-29', priority: 'Medium', timeEstimate: 1 };
}

async function fixture(t, options = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tasklite-'));
  const file = path.join(dir, 'tasks.json');
  const app = createApp(dir, { staticDir: path.join(dir, 'public'), ...options });
  const server = app.listen(0, '127.0.0.1');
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
  const post = name => write(example(name));
  const remove = () => write(null);
  const get = () => fetch(url);
  return { dir, file, post, remove, get, write, url, app, server };
}

test('legacy records load unchanged and invalid requests leave the file and backups untouched', async t => {
  const { file, dir, get, write, url } = await fixture(t);
  const legacy = { ...example('Existing'), id: '1700000000000', recurrence: 'weekly' };
  const raw = JSON.stringify([legacy]);
  fs.writeFileSync(file, raw);
  assert.deepEqual(await (await get()).json(), [legacy]);
  const invalid = {
    id: [null, 123, '', 'a/b', 'a b', '../tasks'],
    name: [null, 3, '', '   ', {}],
    dueDate: [null, '2031-02-29', '2032-04-31', '2032-1-1', '0000-01-01', 'bad'],
    priority: ['Urgent', null, []],
    timeEstimate: [-1, '1', null, 0.001],
    recurrence: ['biweekly', 5, null],
    recurrenceInterval: [-1, 0, 1.5, '2', null],
    completed: [1, 'true'], notes: [{}],
    completedDates: [null, '2030-01-01', ['2030-02-29'], ['2030-01-01', '2030-01-01']],
    skippedDates: [['invalid'], {}],
    deferredDates: [[], { 'bad': '2032-01-01' }, { '2032-01-01': '2031-02-29' }]
  };
  for (const [field, values] of Object.entries(invalid)) {
    for (const value of values) {
      const response = await write({ ...example('bad'), [field]: value }, null);
      assert.equal(response.status, 400, field + ' ' + JSON.stringify(value));
      assert.ok((await response.json()).error);
    }
  }
  for (const field of ['id', 'name', 'dueDate', 'priority', 'timeEstimate']) {
    const missing = example('missing');
    delete missing[field];
    assert.equal((await write(missing)).status, 400);
  }
  const dates = ['2032-02-29'];
  assert.equal((await write({ ...legacy, completedDates: dates, skippedDates: dates }, legacy)).status, 400);
  assert.equal((await write({ ...legacy, name: '  ' }, legacy)).status, 400);
  assert.equal((await fetch(url + '/bad%20id', { method: 'DELETE' })).status, 400);
  assert.deepEqual(fs.readdirSync(dir), ['tasks.json']);
  assert.equal(fs.readFileSync(file, 'utf8'), raw);
  const edited = { ...legacy, name: 'Updated', timeEstimate: 0.29, completedDates: dates };
  assert.equal((await write(edited, legacy)).status, 200);
  assert.deepEqual(await (await get()).json(), [edited]);
});

test('simultaneous creates are persisted without changing the original timestamp ID', async t => {
  const { write, get } = await fixture(t);
  const { createTaskId } = await import('../src/taskSync.mjs');
  const original = { ...example('Original'), id: '1700000000000' };
  assert.equal((await write(original, null)).status, 200);
  const group = Array.from({ length: 12 }, () => ({ ...example('Same name'), id: createTaskId() }));
  const results = await Promise.all(group.map(task => write(task, null)));
  assert.ok(results.every(response => response.status === 200));
  const saved = await (await get()).json();
  assert.equal(saved.length, group.length + 1);
  assert.deepEqual(saved[0], original);
  assert.deepEqual(new Set(saved.slice(1).map(task => task.id)), new Set(group.map(task => task.id)));
});

test('stale updates and deletes cannot overwrite completion or resurrect a removed task', async t => {
  const { write, get } = await fixture(t, { now: () => new Date('2032-03-01T12:00:00Z') });
  const original = { ...example('original'), completed: false };
  const completed = { ...original, completed: true };
  const stored = { ...completed, completedOn: '2032-03-01' };
  const draft = { ...original, name: 'stale edit' };
  assert.equal((await write(original)).status, 200);
  assert.equal((await write(completed, original)).status, 200);
  assert.equal((await write(completed, original)).status, 200);
  for (const next of [draft, null]) {
    const stale = await write(next, original);
    assert.equal(stale.status, 409);
    assert.deepEqual((await stale.json()).current, stored);
  }
  assert.deepEqual(await (await get()).json(), [stored]);
  assert.equal((await write(null, stored)).status, 200);
  const late = await write(draft, original);
  assert.equal(late.status, 409);
  assert.equal((await late.json()).current, null);
  assert.deepEqual(await (await get()).json(), []);
});

test('maintenance keeps recurring decisions beyond 1,000 days while expiring old one-time work', async t => {
  const { file, get, app } = await fixture(t);
  const series = {
    id: 'series', dueDate: '2012-02-29', recurrence: 'yearly', recurrenceInterval: 4,
    completedDates: ['2012-02-29'], skippedDates: ['2016-02-29'],
    deferredDates: { '2020-02-29': '2020-03-01' }
  };
  const once = { id: 'once', dueDate: '2012-02-29', recurrence: 'none', completed: true, completedOn: '2019-02-01' };
  fs.writeFileSync(file, JSON.stringify([series, once]));
  const { getProjectedTasksForColumn } = await import('../src/recurrence.mjs');
  const day = '2024-02-29';
  for (let i = 0; i < 2; i++) {
    await app.locals.cleanup();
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
  const read = io.readFile;
  t.mock.method(io, 'readFile', (target, ...args) => {
    if (target === file) throw Object.assign(new Error(), { code: 'EACCES' });
    return read(target, ...args);
  });
  assert.equal((await post('replacement')).status, 500);
  assert.equal((await remove()).status, 500);
  assert.equal(await read(file, 'utf8'), raw);
});

test('interrupted replacement fails POST and DELETE and leaves the previous file intact', async t => {
  const { dir, file, post, remove, get } = await fixture(t);
  await post('first');
  await post('second');
  const before = fs.readFileSync(file);
  const rename = io.rename;
  const attempts = [];
  t.mock.method(io, 'rename', (source, target) => {
    if (target === file) {
      attempts.push({ dir: path.dirname(source), tasks: JSON.parse(fs.readFileSync(source)) });
      throw Object.assign(new Error(), { code: 'ENOSPC' });
    }
    return rename(source, target);
  });
  for (const response of [await post('third'), await remove()]) {
    assert.equal(response.status, 500);
    assert.deepEqual(await response.json(), { error: 'Task storage unavailable' });
  }
  assert.deepEqual(attempts, [
    { dir, tasks: [example('third')] },
    { dir, tasks: [] }
  ]);
  assert.deepEqual(fs.readFileSync(file), before);
  assert.deepEqual(await (await get()).json(), [example('second')]);
  assert.equal(fs.readdirSync(dir).some(name => name.endsWith('.tmp')), false);
  assert.equal(JSON.parse(fs.readFileSync(file + '.bak.2'))[0].name, 'first');
});

test('a partial write during maintenance preserves the database and cleans up the temporary file', async t => {
  const { dir, file, get, app } = await fixture(t);
  const raw = '[{"id":"a","completed":true,"completedOn":"2001-01-01","recurrence":"none","dueDate":"2001-01-01"}]';
  fs.writeFileSync(file, raw);
  const write = io.writeFile;
  t.mock.method(io, 'writeFile', async (target, data, options) => {
    if (target.startsWith(file + '.') && !target.includes('.bak.')) {
      await write(target, '[', options);
      throw Object.assign(new Error(), { code: 'ENOSPC' });
    }
    return write(target, data, options);
  });
  await assert.rejects(app.locals.cleanup(), { code: 'ENOSPC' });
  assert.equal(fs.readFileSync(file, 'utf8'), raw);
  assert.equal(fs.readdirSync(dir).some(name => name.endsWith('.tmp')), false);
  assert.equal((await get()).status, 200);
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
  assert.deepEqual(await (await get()).json(), [example('three')]);
});

test('old due dates, retries, reopening, legacy records and seven full UTC days of retention', async t => {
  let clock = new Date('2032-03-01T23:59:00Z');
  const { app, file, write, get } = await fixture(t, { now: () => clock });
  const original = { ...example('Very overdue'), recurrence: 'none', dueDate: '2010-01-01', completed: false };
  const legacy = { ...original, id: 'old', completed: true };
  fs.writeFileSync(file, JSON.stringify([legacy, original]));
  const completed = { ...original, completed: true };
  const stamped = { ...completed, completedOn: '2032-03-01' };
  assert.equal((await write(completed, original)).status, 200);
  await app.locals.cleanup();
  assert.deepEqual(await (await get()).json(), [legacy, stamped]);
  clock = new Date('2032-03-08T23:59:00Z');
  assert.equal((await write(completed, original)).status, 200);
  await app.locals.cleanup();
  assert.deepEqual(await (await get()).json(), [legacy, stamped]);
  assert.equal((await write({ ...stamped, completed: false }, stamped)).status, 200);
  assert.deepEqual(await (await get()).json(), [legacy, original]);
  assert.equal((await write(completed, original)).status, 200);
  clock = new Date('2032-03-16T00:00:00Z');
  await app.locals.cleanup();
  assert.deepEqual(await (await get()).json(), [legacy]);
  assert.equal((await write({ ...original, completedOn: '2032-02-30' }, null)).status, 400);
});

test('health checks, asset requests and API reads never run cleanup', async t => {
  const { dir, file, get, url } = await fixture(t);
  const raw = '[{"id":"a","completed":true,"recurrence":"none","completedOn":"2001-01-01"}]';
  fs.writeFileSync(file, raw);
  fs.mkdirSync(path.join(dir, 'public'));
  fs.writeFileSync(path.join(dir, 'public', 'index.html'), 'test board');
  const read = io.readFile;
  const mock = t.mock.method(io, 'readFile', (target, ...args) => read(target, ...args));
  for (const route of ['/health', '/', '/index.html', '/some/client/route']) {
    const response = await fetch(new URL(route, url));
    assert.equal(response.status, 200);
    if (route === '/health') assert.deepEqual(await response.json(), { status: 'ok' });
    else assert.equal(await response.text(), 'test board');
  }
  assert.equal(mock.mock.calls.filter(call => call.arguments[0] === file).length, 0);
  assert.deepEqual(await (await get()).json(), JSON.parse(raw));
  assert.equal(fs.readFileSync(file, 'utf8'), raw);
  assert.deepEqual(fs.readdirSync(dir).sort(), ['public', 'tasks.json']);
});

test('cleanup runs at startup and every 24 hours until the listener closes', async t => {
  const { app, server } = await fixture(t);
  t.mock.timers.enable({ apis: ['setInterval'] });
  const sweep = t.mock.method(app.locals, 'cleanup', async () => {});
  scheduleCleanup(app, server);
  assert.equal(sweep.mock.callCount(), 1);
  t.mock.timers.tick(86400000 - 1);
  assert.equal(sweep.mock.callCount(), 1);
  t.mock.timers.tick(1);
  assert.equal(sweep.mock.callCount(), 2);
  server.close();
  await once(server, 'close');
  t.mock.timers.tick(86400000);
  assert.equal(sweep.mock.callCount(), 2);
});

test('concurrent edits and cleanup share one queue and preserve independent updates', async t => {
  const { file, get, write, app } = await fixture(t);
  const a = example('A');
  const b = { ...example('B'), id: 'b' };
  const old = { ...example('Old'), id: 'old', completed: true, completedOn: '2002-01-01', recurrence: 'none' };
  fs.writeFileSync(file, JSON.stringify([a, b, old]));
  const left = { ...a, name: 'A updated' };
  const right = { ...b, name: 'B updated' };
  const [first, second] = await Promise.all([write(left, a), write(right, b), app.locals.cleanup()]);
  assert.equal(first.status, 200);
  assert.equal(second.status, 200);
  assert.deepEqual(await (await get()).json(), [left, right]);
  const results = await Promise.all([write(a, left), write({ ...left, name: 'competing' }, left)]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
});
