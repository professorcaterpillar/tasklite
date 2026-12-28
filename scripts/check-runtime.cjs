// Run from the production app directory with a fresh, disposable data mount.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');

async function check() {
  assert.ok(process.getuid() > 0);
  assert.deepEqual(await fs.readdir('data'), []);
  const url = 'http://127.0.0.1:' + process.env.PORT;
  assert.equal((await fetch(url)).status, 200);
  assert.deepEqual(await (await fetch(url + '/health')).json(), { status: 'ok' });
  const initial = { id: 'smoke', name: 'Example', priority: 'Low', timeEstimate: 1, dueDate: '2032-05-01' };
  const edited = { ...initial, name: 'Updated' };
  for (const change of [{ base: null, task: initial }, { base: initial, task: edited }]) {
    const response = await fetch(url + '/api/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(change)
    });
    assert.equal(response.status, 200);
  }
  assert.deepEqual(await (await fetch(url + '/api/tasks')).json(), [edited]);
  assert.deepEqual(JSON.parse(await fs.readFile('data/tasks.json.bak.1')), [initial]);
  assert.equal((await fs.stat('data/tasks.json')).uid, process.getuid());
  console.log('Health, assets, task writes and backup verified as UID', process.getuid());
}

check().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
