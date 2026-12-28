const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

async function readTasks(file) {
  let raw;
  try {
    raw = await fs.readFile(file);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    // A lost primary file with surviving backups needs recovery.
    if ((await fs.readdir(path.dirname(file))).some(name => name.startsWith('tasks.json.bak.'))) {
      throw new Error('Missing task database with existing backups');
    }
    return { tasks: [], raw: null };
  }
  const tasks = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw));
  if (!Array.isArray(tasks) || tasks.some(task => !task || typeof task !== 'object' || Array.isArray(task))) {
    throw new Error('Invalid task database');
  }
  return { tasks, raw };
}

async function replaceFile(file, contents) {
  const temporary = file + '.' + randomUUID() + '.tmp';
  try {
    await fs.writeFile(temporary, contents, { flag: 'wx', mode: 0o600, flush: true });
    await fs.rename(temporary, file);
  } catch (error) {
    await fs.rm(temporary, { force: true });
    throw error;
  }
}

async function readBackup(file) {
  try {
    return await fs.readFile(file);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return null;
  }
}

async function saveTasks(file, tasks, original) {
  if (original !== null) {
    const backup = file + '.bak.';
    // Repeating a failed replacement must not displace older backups.
    if (!(await readBackup(backup + 1))?.equals(original)) {
      for (let i = 2; i >= 1; i--) {
        try {
          await fs.rename(backup + i, backup + (i + 1));
        } catch (error) {
          if (error.code !== 'ENOENT') throw error;
        }
      }
      await replaceFile(backup + 1, original);
    }
  }
  await replaceFile(file, JSON.stringify(tasks, null, 2));
}

// The single server owns this directory. Serialize the entire read/compare/
// replace cycle so overlapping requests never start from the same snapshot.
function createTaskStore(directory) {
  const file = path.join(directory, 'tasks.json');
  let tail = Promise.resolve();
  let ready = false;
  return function withTasks(operation) {
    const result = tail.then(async () => {
      if (!ready) {
        await fs.mkdir(directory, { recursive: true });
        ready = true;
      }
      const { tasks, raw } = await readTasks(file);
      return operation(tasks, updated => saveTasks(file, updated, raw));
    });
    // Report the failure to this caller and let the next request try again.
    tail = result.catch(() => {});
    return result;
  };
}

module.exports = { createTaskStore };
