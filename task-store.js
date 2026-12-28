const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

function readTasks(file) {
  let raw;
  try {
    raw = fs.readFileSync(file);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    // A lost primary file with surviving backups needs recovery.
    if (fs.readdirSync(path.dirname(file)).some(name => name.startsWith('tasks.json.bak.'))) {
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

function replaceFile(file, contents) {
  const temporary = file + '.' + randomUUID() + '.tmp';
  try {
    fs.writeFileSync(temporary, contents, { flag: 'wx', mode: 0o600, flush: true });
    fs.renameSync(temporary, file);
  } catch (error) {
    fs.rmSync(temporary, { force: true });
    throw error;
  }
}

function saveTasks(file, tasks, original) {
  if (original !== null) {
    const backup = file + '.bak.';
    // Retrying a failed primary rename must not evict older backups.
    if (!fs.existsSync(backup + 1) || !fs.readFileSync(backup + 1).equals(original)) {
      for (let index = 2; index >= 1; index--) {
        if (fs.existsSync(backup + index)) {
          fs.renameSync(backup + index, backup + (index + 1));
        }
      }
      replaceFile(backup + 1, original);
    }
  }
  replaceFile(file, JSON.stringify(tasks, null, 2));
}

module.exports = { readTasks, saveTasks };
