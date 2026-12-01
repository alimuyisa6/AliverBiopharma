import test from 'node:test';
import assert from 'node:assert/strict';
import { runResourceQueryTask } from '../src/features/resources/hooks/resourceQueryTask.js';

const wait = (duration = 0) => new Promise((resolve) => setTimeout(resolve, duration));

test('resource query task delays execution until its debounce interval ends', async () => {
  let calls = 0;
  const cancel = runResourceQueryTask({ request: () => { calls += 1; return 'ready'; }, delay: 25 });
  await wait(5);
  assert.equal(calls, 0);
  await wait(35);
  assert.equal(calls, 1);
  cancel();
});

test('resource query task delivers successful results and settles once', async () => {
  const events = [];
  runResourceQueryTask({
    request: async () => ({ total: 3 }),
    onSuccess: (result) => events.push(['success', result]),
    onSettled: () => events.push(['settled'])
  });
  await wait(10);
  assert.deepEqual(events, [['success', { total: 3 }], ['settled']]);
});

test('resource query task reports failures and settles', async () => {
  const events = [];
  const failure = new Error('network unavailable');
  runResourceQueryTask({
    request: async () => { throw failure; },
    onError: (error) => events.push(['error', error]),
    onSettled: () => events.push(['settled'])
  });
  await wait(10);
  assert.deepEqual(events, [['error', failure], ['settled']]);
});

test('resource query task suppresses results after cancellation', async () => {
  let resolveRequest;
  const events = [];
  const cancel = runResourceQueryTask({
    request: () => new Promise((resolve) => { resolveRequest = resolve; }),
    onSuccess: (result) => events.push(['success', result]),
    onSettled: () => events.push(['settled'])
  });
  await wait(5);
  cancel();
  resolveRequest('stale');
  await wait(5);
  assert.deepEqual(events, []);
});

test('resource query task cancellation prevents a pending debounced request', async () => {
  let calls = 0;
  const cancel = runResourceQueryTask({ request: () => { calls += 1; }, delay: 25 });
  cancel();
  await wait(35);
  assert.equal(calls, 0);
});
