import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act, StrictMode } from 'react';
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';
import { addDays } from '../src/recurrence.mjs';

async function renderBoard(t, initial) {
  const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost' });
  const { window } = dom;
  const { document } = window;
  Object.assign(globalThis, {
    window, document, localStorage: window.localStorage, IS_REACT_ACT_ENVIRONMENT: true
  });
  const { createRoot } = await import('react-dom/client');
  const vite = await createServer({
    configFile: false,
    server: { middlewareMode: true, ws: false, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true }
  });
  const root = createRoot(document.getElementById('root'));
  t.after(async () => {
    await act(() => root.unmount());
    await vite.close();
    window.close();
  });
  const { default: App } = await vite.ssrLoadModule('/src/App.jsx');
  let record = initial;
  const saves = [];
  t.mock.method(globalThis, 'fetch', async (_, options = {}) => {
    if (!options.method) return Response.json(Array.isArray(record) ? record : record ? [record] : []);
    const { base, task } = JSON.parse(options.body);
    saves.push({ base, task });
    record = task;
    return Response.json({ success: true });
  });
  const board = selector => document.querySelector('main ' + selector);
  const cards = () => [...document.querySelectorAll('main [draggable="true"]')];
  const button = label => board('button[aria-label="' + label + '"]');
  const click = element => act(async () => element.click());
  await act(async () => root.render(React.createElement(StrictMode, null, React.createElement(App))));
  async function input(field, value) {
    const element = document.querySelector('form [name="' + field + '"]');
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), 'value').set;
      setter.call(element, value);
      element.dispatchEvent(new window.Event(element.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }));
    });
  }
  return { input, window, document, saves, board, cards, button, click, get record() { return record; } };
}

test('drag, mobile arrows, series editor and Move Forward preserve the schedule under Strict Mode', async t => {
  const today = new Date().toLocaleDateString('sv-SE');
  const tomorrow = addDays(today, 1);
  const start = addDays(today, -1);
  const series = {
    id: 'stock_check', name: 'Stock check', priority: 'Medium', dueDate: start,
    completed: false, completedDates: [], recurrence: 'daily', recurrenceInterval: 2,
    timeEstimate: 1, notes: ''
  };
  const ui = await renderBoard(t, series);
  const { window, document, saves, cards, button, click } = ui;
  const drag = (card, target) => {
    const transfer = new Map();
    function dispatch(element, type) {
      const event = new window.Event(type, { bubbles: true, cancelable: true });
      event.dataTransfer = {
        setData: (key, value) => transfer.set(key, value),
        getData: key => transfer.get(key)
      };
      element.dispatchEvent(event);
    }
    dispatch(card, 'dragstart');
    dispatch(target, 'drop');
  };

  const columns = [...document.querySelectorAll('main h2')].map(h => h.parentElement.parentElement.parentElement);
  assert.equal(columns.length, 7);
  assert.equal(columns[0].querySelectorAll('[draggable]').length, 1);
  await act(async () => drag(cards()[0], columns[2]));
  assert.deepEqual(ui.record.deferredDates, { [start]: addDays(today, 2) });
  assert.equal(columns[0].querySelectorAll('[draggable]').length, 0);
  assert.equal(columns[1].querySelectorAll('[draggable]').length, 1);
  await click(columns[2].querySelector('[aria-label="Move back one day"]'));
  assert.equal(ui.record.deferredDates[start], tomorrow);
  assert.equal(columns[1].querySelectorAll('[draggable]').length, 2);
  await click(button('Move ahead one day'));
  assert.equal(ui.record.deferredDates[tomorrow], addDays(today, 2));
  await click(columns[2].querySelector('[aria-label="Move back one day"]'));
  assert.deepEqual(ui.record.deferredDates, { [start]: tomorrow });
  const deferred = cards().find(card => card.textContent.includes('Moved from'));
  await click(deferred.querySelector('[aria-label="Move back one day"]'));
  assert.deepEqual(ui.record.deferredDates, { [start]: today });

  const forward = [...document.querySelectorAll('header button')].find(b => b.textContent.includes('Move Forward'));
  await click(forward);
  assert.equal(saves.length, 6);
  assert.equal(columns[1].querySelectorAll('[draggable]').length, 2);
  assert.deepEqual(ui.record.deferredDates, { [start]: tomorrow });
  assert.deepEqual(ui.record.completedDates, []);
  assert.equal(ui.record.dueDate, start);
  assert.equal(columns[3].querySelectorAll('[draggable]').length, 1);
  await click(forward);
  assert.equal(saves.length, 6);

  await click(button('Edit series'));
  assert.equal(document.querySelector('form [name="dueDate"]').value, start);
  await ui.input('name', 'Updated series');
  await click(document.querySelector('form button[type="submit"]'));
  assert.equal(ui.record.name, 'Updated series');
  assert.ok(cards().every(card => card.textContent.includes('Updated series')));
  assert.deepEqual(ui.record.deferredDates, { [start]: tomorrow });
  assert.ok(saves.every(({ task, base }) => base.id === series.id && task.id === series.id && task.dueDate === start));

  const movedCard = () => cards().find(card => card.textContent.includes('Moved from'));
  const skip = [...movedCard().querySelectorAll('button')].find(b => b.textContent.includes('Skip occurrence'));
  await click(skip);
  assert.deepEqual(ui.record.skippedDates, [start]);
  assert.deepEqual(ui.record.completedDates, []);
  assert.ok(movedCard().textContent.includes('Skipped'));
  await click(button('Restore skipped occurrence'));
  assert.deepEqual(ui.record.skippedDates, []);
  await click(movedCard().querySelector('[aria-label="Complete task"]'));
  assert.deepEqual(ui.record.completedDates, [start]);
  assert.equal(columns[1].querySelectorAll('[aria-label="Complete task"]').length, 1);
  assert.equal(columns[1].querySelectorAll('[aria-label="Reopen task"]').length, 1);
});


test('Save Task, Ctrl+Enter and Cmd+Enter enforce the same required fields and number steps', async t => {
  const { window, document, click, saves, input } = await renderBoard(t);
  const add = [...document.querySelectorAll('header button')].find(b => b.textContent.includes('Add Task'));
  const shortcut = key => act(async () => {
    document.querySelector('form input[name="name"]').dispatchEvent(new window.KeyboardEvent('keydown', {
      key: 'Enter', [key]: true, bubbles: true, cancelable: true
    }));
  });
  for (const key of ['ctrlKey', 'metaKey']) {
    await click(add);
    const form = document.querySelector('form');
    const save = form.querySelector('button[type="submit"]');
    const date = form.elements.dueDate.value;
    await input('recurrence', 'weekly');
    const fields = [
      ['name', ['', '   '], 'Planning'],
      ['dueDate', [''], date],
      ['timeEstimate', ['', '-1', '0.001'], '0.29'],
      ['recurrenceInterval', ['', '0', '1.5'], '2']
    ];
    const before = saves.length;
    for (const [field, invalid, valid] of fields) {
      for (const value of invalid) {
        await input(field, value);
        assert.equal(form.elements[field].checkValidity(), false, field + ' ' + value);
        await click(save);
        await shortcut(key);
        assert.equal(saves.length, before);
        assert.equal(document.querySelector('form'), form);
      }
      await input(field, valid);
    }
    assert.equal(form.checkValidity(), true);
    await shortcut(key);
    assert.equal(saves.length, before + 1);
    assert.equal(saves.at(-1).task.timeEstimate, 0.29);
    assert.equal(saves.at(-1).task.recurrenceInterval, 2);
    assert.equal(saves.at(-1).base, null);
  }
  assert.notEqual(saves[0].task.id, saves[1].task.id);
});

for (const recurrence of ['none', 'daily']) {
  test('deletion requires confirmation and names the scope for ' + recurrence, async t => {
    const task = {
      id: '1700000000000', name: 'Inventory', priority: 'Medium', completed: false,
      dueDate: new Date().toLocaleDateString('sv-SE'), timeEstimate: 1, recurrence
    };
    const { window, document, click, saves, button, cards, input } = await renderBoard(t, task);
    const recurring = recurrence === 'daily';
    await click(button(recurring ? 'Edit series' : 'Edit task'));
    await input('name', 'Unsaved');
    const remove = document.querySelector('form button[type="button"]');
    let confirm = false;
    const messages = [];
    t.mock.method(window, 'confirm', message => {
      messages.push(message);
      return confirm;
    });
    await click(remove);
    assert.match(messages[0], /Inventory/);
    if (recurring) assert.match(messages[0], /entire series.*all occurrences.*history/i);
    else assert.doesNotMatch(messages[0], /series/i);
    assert.equal(saves.length, 0);
    assert.equal(document.querySelector('form [name="name"]').value, 'Unsaved');
    confirm = true;
    await click(remove);
    assert.deepEqual(saves, [{ base: task, task: null }]);
    assert.equal(cards().length, 0);
  });
}

test('Strict Mode sends one immediate write per changed series or one-time task across multiple open dates', async t => {
  const today = new Date().toLocaleDateString('sv-SE');
  const tomorrow = addDays(today, 1);
  const once = {
    id: 'legacy_1', name: 'Delivery', priority: 'Medium', dueDate: today,
    recurrence: 'none', timeEstimate: 1, completed: false
  };
  const daily = {
    ...once, id: 'daily', dueDate: addDays(today, -4), recurrence: 'daily',
    completedDates: [addDays(today, -3)], skippedDates: [addDays(today, -1)]
  };
  const weekly = { ...once, id: 'weekly', recurrence: 'weekly' };
  const scheduled = { ...once, id: 'later', dueDate: tomorrow };
  const done = { ...once, id: 'done', completed: true };
  const { document, click, saves, cards } = await renderBoard(t, [daily, weekly, once, scheduled, done]);
  const forward = [...document.querySelectorAll('header button')].find(b => b.textContent.includes('Move Forward'));
  await click(forward);
  assert.deepEqual(saves.map(change => change.base), [daily, weekly, once]);
  assert.deepEqual(saves.map(change => change.task.id), [daily.id, weekly.id, once.id]);
  assert.deepEqual(saves[0].task.deferredDates, {
    [daily.dueDate]: tomorrow, [addDays(today, -2)]: tomorrow, [today]: tomorrow
  });
  assert.deepEqual(saves[1].task.deferredDates, { [today]: tomorrow });
  assert.deepEqual(saves[2].task, { ...once, dueDate: tomorrow });
  assert.equal(cards().filter(card => card.textContent.includes('Moved from')).length, 4);
  await click(forward);
  assert.equal(saves.length, 3);
});


function namedButton(document, name) {
  const result = [...document.querySelectorAll('button')].find(button =>
    (button.getAttribute('aria-label') ?? button.textContent.trim()) === name);
  assert.ok(result, 'Missing button: ' + name);
  return result;
}

test('board arrows step one calendar day across years, Jump can be canceled, and Today resets the board', async t => {
  const { document, click, input } = await renderBoard(t);
  const today = new Date().toLocaleDateString('sv-SE');
  const first = () => document.querySelector('main section').dataset.date;
  const press = name => click(namedButton(document, name));
  await press('Jump to date');
  await input('boardDate', '2027-12-31');
  await press('Close Jump to Date');
  assert.equal(first(), today);
  await press('Jump to date');
  await input('boardDate', '2027-12-31');
  await press('View Date');
  assert.equal(first(), '2027-12-31');
  await press('Next day');
  assert.equal(first(), '2028-01-01');
  await press('Previous day');
  assert.equal(first(), '2027-12-31');
  await press('Today');
  assert.equal(first(), today);
});

test('editor and date picker have labels, cycle focus, and restore it on Escape; N defaults to tomorrow', async t => {
  const { window, document, click, input } = await renderBoard(t);
  const tomorrow = addDays(new Date().toLocaleDateString('sv-SE'), 1);
  function key(key, shiftKey = false) {
    return act(async () => document.activeElement.dispatchEvent(new window.KeyboardEvent('keydown',
      { key, shiftKey, bubbles: true, cancelable: true })));
  }
  const add = namedButton(document, 'Add Task');
  add.focus();
  await key('n');
  assert.equal(document.activeElement.name, 'name');
  assert.equal(document.querySelector('[name="dueDate"]').value, tomorrow);
  await input('recurrence', 'weekly');
  assert.equal(document.querySelectorAll('dialog').length, 1);
  for (const element of document.querySelectorAll('dialog input, dialog select, dialog textarea')) {
    assert.ok(element.labels?.length, element.name);
  }
  const close = namedButton(document, 'Close task editor');
  close.focus();
  await key('Tab', true);
  assert.equal(document.activeElement.type, 'submit');
  await key('Tab');
  assert.equal(document.activeElement, close);
  await key('Escape');
  assert.equal(document.activeElement, add);
  const jump = namedButton(document, 'Jump to date');
  jump.focus();
  await click(jump);
  assert.equal(document.activeElement.id, 'board-date');
  await key('Escape');
  assert.equal(document.activeElement, jump);
  const iconButtons = [...document.querySelectorAll('button')].filter(el => !el.textContent.trim());
  assert.ok(iconButtons.every(el => el.getAttribute('aria-label')));
});

test('All Tasks shows all one-time work and only the next series card and acts on that occurrence', async t => {
  const today = new Date().toLocaleDateString('sv-SE');
  const task = {
    id: 'a', name: 'Primary', priority: 'Medium', dueDate: today,
    recurrence: 'none', timeEstimate: 1, completed: false
  };
  const series = { ...task, id: 'b', name: 'Daily', recurrence: 'daily', completedDates: [today] };
  const later = { ...task, id: 'c', name: 'Later', dueDate: addDays(today, 40) };
  const info = { ...task, id: 'd', name: 'Reminder', priority: 'Info', timeEstimate: 18 };
  const { document, click, cards, saves, button } = await renderBoard(t, [later, info, series, task]);
  const column = document.querySelector('main section');
  assert.ok(column.textContent.includes('2 hrs planned'));
  assert.ok(column.querySelector('h3').textContent.includes('Primary'));
  await click(namedButton(document, 'All Tasks'));
  const names = () => [...document.querySelectorAll('main h3')].map(h => h.textContent.trim());
  assert.deepEqual(names(), ['Primary', 'Reminder', 'Daily', 'Later']);
  const edit = button('Edit series');
  await click(edit);
  assert.equal(document.querySelector('input[name="dueDate"]').value, today);
  await click(namedButton(document, 'Cancel'));
  await click(document.querySelectorAll('main [aria-label="Complete task"]')[2]);
  assert.deepEqual(saves[0].task.completedDates, [today, addDays(today, 1)]);
  assert.equal(document.querySelectorAll('main [aria-label="Edit series"]').length, 1);
  await click(namedButton(document, 'Board'));
  assert.ok(cards().length > 4);
});

test('print defaults to tomorrow in black and white and supports all three options together', async t => {
  const today = new Date().toLocaleDateString('sv-SE');
  const dueDate = addDays(today, 1);
  const task = { id: 'a', name: 'Work', dueDate, recurrence: 'none', priority: 'Medium', timeEstimate: 1 };
  const { window, document, click } = await renderBoard(t, [
    task, { ...task, id: 'b', name: 'Finished', completed: true },
    { ...task, id: 'c', name: 'Reference', priority: 'Info' }
  ]);
  const printed = [];
  window.print = () => {
    assert.equal(document.querySelector('dialog'), null);
    const sheet = document.querySelector('.print-sheet');
    printed.push({ color: sheet.dataset.color, pages: [...sheet.querySelectorAll('section')].map(el => el.textContent) });
  };
  const print = namedButton(document, 'Print');
  for (const advanced of [false, true]) {
    print.focus();
    await click(print);
    assert.equal(document.activeElement.value, dueDate);
    const fields = document.querySelectorAll('dialog input, dialog select');
    assert.equal(fields.length, 4);
    for (const field of fields) {
      assert.ok(field.labels.length);
      if (field.type === 'checkbox') {
        assert.equal(field.checked, false);
        if (advanced) await click(field);
      }
    }
    await click(document.querySelector('dialog button[type=submit]'));
    assert.equal(document.activeElement, print);
  }
  assert.equal(printed.length, 2);
  assert.equal(printed[0].color, 'false');
  assert.equal(printed[0].pages.length, 1);
  assert.match(printed[0].pages[0], /Finished/);
  assert.equal(printed[1].color, 'true');
  assert.equal(printed[1].pages.length, 2);
  assert.match(printed[1].pages[0], /Work/);
  assert.doesNotMatch(printed[1].pages[0], /Finished|Reference/);
  assert.match(printed[1].pages[1], /Reference/);
});
