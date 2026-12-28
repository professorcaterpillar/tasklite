const express = require('express');
const fs = require('fs');
const path = require('path');
const { isDeepStrictEqual } = require('node:util');
const { readTasks, saveTasks } = require('./task-store');

function addDays(dateStr, days) {
  const d = new Date(dateStr + 'T12:00:00');
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function runDatabaseMaintenance(tasks) {
  const today = new Date();
  
  // Note: This runs in Docker's UTC time, which is fine because we are only
  // using it for long-term historical data cleanup (7 days / 1000 days), 
  // not sensitive day-to-day rollovers!
  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  
  const sevenDaysAgoStr = addDays(todayStr, -7);
  const historyCutoffStr = addDays(todayStr, -1000); 
  
  let databaseChanged = false;

  const cleanedTasks = tasks.filter(task => {
    // Clean up one-time completed tasks older than 7 days
    if (task.recurrence === 'none' && task.completed && task.dueDate < sevenDaysAgoStr) {
      databaseChanged = true;
      return false; 
    }
    return true;
  }).map(task => {
    let updated = { ...task };

    // Clean up recurring completion history older than 1000 days
    if (task.recurrence !== 'none' && task.completedDates && task.completedDates.length > 0) {
      const trimmed = task.completedDates.filter(d => d >= historyCutoffStr);
      if (trimmed.length !== task.completedDates.length) {
        updated.completedDates = trimmed;
        databaseChanged = true;
      }
    }
    return updated;
  });

  return databaseChanged ? cleanedTasks : tasks;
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
      if (!id || (base && base.id !== id)) {
        return res.status(400).json({ error: 'Expected matching task IDs' });
      }
      const index = cleaned.findIndex(task => task.id === id);
      const current = cleaned[index] ?? null;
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
