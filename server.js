const express = require('express');
const path = require('path');
const { isDeepStrictEqual } = require('node:util');
const { createTaskStore } = require('./task-store');
const { validateTask, validId, validDate } = require('./task-validation');

const day = 24 * 60 * 60 * 1000;

function createApp(dataDir, { now = () => new Date(), staticDir = path.join(__dirname, 'dist') } = {}) {
  const app = express();
  const withTasks = createTaskStore(dataDir);

  app.locals.cleanup = () => withTasks(async (tasks, save) => {
    const cutoff = new Date(now().getTime() - 7 * day).toISOString().slice(0, 10);
    const kept = tasks.filter(task =>
      !((!task.recurrence || task.recurrence === 'none') && task.completed === true &&
        validDate(task.completedOn) && task.completedOn < cutoff)
    );
    if (kept.length !== tasks.length) await save(kept);
  });

  app.get('/health', (req, res) => {
    res.set('Cache-Control', 'no-store').json({ status: 'ok' });
  });
  app.use(express.json());

  async function taskRequest(req, res) {
    try {
      await withTasks(async (tasks, save) => {
        if (req.method === 'GET' || req.method === 'HEAD') return res.json(tasks);

        const deleting = req.method === 'DELETE';
        const base = req.body?.base ?? null;
        const next = deleting ? null : (req.body?.id ? req.body : req.body?.task);
        const id = deleting ? req.params.id : next?.id;
        if (!validId(id) || (base !== null && base.id !== id)) {
          return res.status(400).json({ error: 'Expected matching task IDs' });
        }
        const index = tasks.findIndex(task => task.id === id);
        const current = tasks[index] ?? null;
        if (!deleting) {
          const error = validateTask(next);
          if (error) return res.status(400).json({ error, current });
        }
        // Preserve the first completion date across retries and subsequent edits.
        // A legacy completion without a date has no safe inferred expiration.
        if (next && (!next.recurrence || next.recurrence === 'none')) {
          if (!next.completed) delete next.completedOn;
          else if (current?.completed) {
            if (current.completedOn) next.completedOn = current.completedOn;
            else delete next.completedOn;
          } else {
            next.completedOn ??= now().toISOString().slice(0, 10);
          }
        }
        // A lost response can cause the same write to arrive twice.
        if (isDeepStrictEqual(current, next)) {
          return res.json({ success: true });
        }
        if (!isDeepStrictEqual(current, base)) {
          return res.status(409).json({ error: 'Task changed', current });
        }
        if (deleting) tasks.splice(index, 1);
        else if (index === -1) tasks.push(next);
        else tasks[index] = next;
        await save(tasks);
        res.json({ success: true });
      });
    } catch (error) {
      console.error('Task storage failure:', error.code || error.name);
      res.status(500).json({ error: 'Task storage unavailable' });
    }
  }

  app.get('/api/tasks', taskRequest);
  app.post('/api/tasks', taskRequest);
  app.delete('/api/tasks/:id', taskRequest);

  app.use(express.static(staticDir));
  app.get('*', (req, res) => {
    res.sendFile(path.join(staticDir, 'index.html'));
  });
  return app;
}

function scheduleCleanup(app, server) {
  function run() {
    app.locals.cleanup().catch(error => {
      console.error('Task cleanup failed:', error.code || error.name);
    });
  }
  run();
  const timer = setInterval(run, day);
  timer.unref();
  server.once('close', () => clearInterval(timer));
}

if (require.main === module) {
  const port = process.env.PORT || 3000;
  const app = createApp(path.join(__dirname, 'data'));
  const host = process.env.BIND_ADDRESS || '127.0.0.1';
  const server = app.listen(port, host, () => {
    scheduleCleanup(app, server);
    console.log(`Task Tracker running locally at http://${host}:${port}`);
  });
}

module.exports = { createApp, scheduleCleanup };
