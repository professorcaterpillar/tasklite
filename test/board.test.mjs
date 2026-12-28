import test from 'node:test';
import assert from 'node:assert/strict';
import React, { act, StrictMode } from 'react';
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';
import { addDays } from '../src/recurrence.mjs';

test('drag, mobile arrows, series editor and Move Forward preserve the schedule under Strict Mode', async t => {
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
  const today = new Date().toLocaleDateString('sv-SE');
  const tomorrow = addDays(today, 1);
  const start = addDays(today, -1);
  let series = {
    id: 'stock_check', name: 'Stock check', priority: 'Medium', dueDate: start,
    completed: false, completedDates: [], recurrence: 'daily', recurrenceInterval: 2,
    timeEstimate: 1, notes: ''
  };
  const saves = [];
  t.mock.method(globalThis, 'fetch', async (_, options = {}) => {
    if (!options.method) return Response.json([series]);
    const { base, task } = JSON.parse(options.body);
    saves.push({ base, task });
    series = task;
    return Response.json({ success: true });
  });
  const board = selector => document.querySelector('main ' + selector);
  const cards = () => [...document.querySelectorAll('main [draggable="true"]')];
  const button = label => board('button[aria-label="' + label + '"]');
  const click = element => act(async () => element.click());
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

  await act(async () => root.render(React.createElement(StrictMode, null, React.createElement(App))));
  const columns = [...document.querySelectorAll('main h2')].map(h => h.parentElement.parentElement.parentElement);
  assert.equal(columns.length, 7);
  assert.equal(columns[0].querySelectorAll('[draggable]').length, 1);
  await act(async () => drag(cards()[0], columns[2]));
  assert.deepEqual(series.deferredDates, { [start]: addDays(today, 2) });
  assert.equal(columns[0].querySelectorAll('[draggable]').length, 0);
  assert.equal(columns[1].querySelectorAll('[draggable]').length, 1);
  await click(columns[2].querySelector('[aria-label="Move back one day"]'));
  assert.equal(series.deferredDates[start], tomorrow);
  assert.equal(columns[1].querySelectorAll('[draggable]').length, 2);
  await click(button('Move ahead one day'));
  assert.equal(series.deferredDates[tomorrow], addDays(today, 2));
  await click(columns[2].querySelector('[aria-label="Move back one day"]'));
  assert.deepEqual(series.deferredDates, { [start]: tomorrow });
  const deferred = cards().find(card => card.textContent.includes('Moved from'));
  await click(deferred.querySelector('[aria-label="Move back one day"]'));
  assert.deepEqual(series.deferredDates, { [start]: today });

  const forward = [...document.querySelectorAll('header button')].find(b => b.textContent.includes('Move Forward'));
  await click(forward);
  assert.equal(saves.length, 6);
  assert.equal(columns[1].querySelectorAll('[draggable]').length, 2);
  assert.deepEqual(series.deferredDates, { [start]: tomorrow });
  assert.deepEqual(series.completedDates, []);
  assert.equal(series.dueDate, start);
  assert.equal(columns[3].querySelectorAll('[draggable]').length, 1);
  await click(forward);
  assert.equal(saves.length, 6);

  await click(button('Edit series'));
  assert.equal(document.querySelector('form [name="dueDate"]').value, start);
  const name = document.querySelector('form [name="name"]');
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
    setter.call(name, 'Updated series');
    name.dispatchEvent(new window.Event('input', { bubbles: true }));
  });
  await click(document.querySelector('form button[type="submit"]'));
  assert.equal(series.name, 'Updated series');
  assert.ok(cards().every(card => card.textContent.includes('Updated series')));
  assert.deepEqual(series.deferredDates, { [start]: tomorrow });
  assert.ok(saves.every(({ task, base }) => base.id === 'stock_check' && task.dueDate === start));

  const movedCard = () => cards().find(card => card.textContent.includes('Moved from'));
  const skip = [...movedCard().querySelectorAll('button')].find(b => b.textContent.includes('Skip occurrence'));
  await click(skip);
  assert.deepEqual(series.skippedDates, [start]);
  assert.deepEqual(series.completedDates, []);
  assert.ok(movedCard().textContent.includes('Skipped'));
  await click(button('Restore skipped occurrence'));
  assert.deepEqual(series.skippedDates, []);
  await click(movedCard().querySelector('[aria-label="Complete task"]'));
  assert.deepEqual(series.completedDates, [start]);
  assert.equal(columns[1].querySelectorAll('[aria-label="Complete task"]').length, 1);
  assert.equal(columns[1].querySelectorAll('[aria-label="Reopen task"]').length, 1);
});
