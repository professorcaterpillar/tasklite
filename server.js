const express = require('express');
const fs = require('fs');
const path = require('path');
const { isDeepStrictEqual } = require('node:util');
const { readTasks, saveTasks } = require('./task-store');
const { validateTask, validId } = require('./task-validation');

function addDays(dateStr, days) {
  const d = new Date(dateStr + 'T12:00:00');
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function runDatabaseMaintenance(tasks) {
  const today = new Date();
  
  // A completed date is part of the series identity and can remain relevant
  // for years. Only completed one-time tasks expire.
  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  
  const sevenDaysAgoStr = addDays(todayStr, -7);
  const kept = tasks.filter(task =>
    !(task.recurrence === 'none' && task.completed && task.dueDate < sevenDaysAgoStr)
  );
  return kept.length === tasks.length ? tasks : kept;
}

function createApp(dataDir) {
  const app = express();
  const file = path.join(dataDir, 'tasks.json');
  fs.mkdirSync(dataDir, { recursive: true });
  app.use(express.json());

  // Keep the read, maintenance and mutation in one synchronous operation.
  function taskRequest(req, res) {
    try {
      const { tasks, raw } = readTasks(file);
      const cleaned = runDatabaseMaintenance(tasks);
      if (req.method === 'GET' || req.method === 'HEAD') {
        if (cleaned !== tasks) saveTasks(file, cleaned, raw);
        return res.json(cleaned);
      }

      const deleting = req.method === 'DELETE';
      const base = req.body?.base ?? null;
      const next = deleting ? null : (req.body?.id ? req.body : req.body?.task);
      const id = deleting ? req.params.id : next?.id;
      if (!validId(id) || (base !== null && base.id !== id)) {
        return res.status(400).json({ error: 'Expected matching task IDs' });
      }
      const index = cleaned.findIndex(task => task.id === id);
      const current = cleaned[index] ?? null;
      if (!deleting) {
        const error = validateTask(next);
        if (error) return res.status(400).json({ error, current });
      }
      // A lost response can cause the same write to arrive twice.
      if (isDeepStrictEqual(current, next)) {
        if (cleaned !== tasks) saveTasks(file, cleaned, raw);
        return res.json({ success: true });
      }
      if (!isDeepStrictEqual(current, base)) {
        return res.status(409).json({ error: 'Task changed', current });
      }
      if (deleting) cleaned.splice(index, 1);
      else if (index === -1) cleaned.push(next);
      else cleaned[index] = next;
      saveTasks(file, cleaned, raw);
      res.json({ success: true });
    } catch (error) {
      console.error('Task storage failure:', error.code || error.name);
      res.status(500).json({ error: 'Task storage unavailable' });
    }
  }

  app.get('/api/tasks', taskRequest);
  app.post('/api/tasks', taskRequest);
  app.delete('/api/tasks/:id', taskRequest);

  app.use(express.static(path.join(__dirname, 'dist')));
  app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, 'dist', 'index.html'));
  });
  return app;
}

if (require.main === module) {
  const port = process.env.PORT || 3000;
  createApp(path.join(__dirname, 'data')).listen(port, '0.0.0.0', () => {
    console.log(`Task Tracker running locally at http://0.0.0.0:${port}`);
  });
}

module.exports = { createApp };
