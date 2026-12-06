import assert from 'node:assert/strict';
import test from 'node:test';
import { createHistoryStore } from '../src/history-store.ts';

// Storage survives store recreation, like app-owned files survive a reload.
function disk() {
  const records = new Map();
  return {
    records,
    async ids() { return [...records.keys()]; },
    async read(id) {
      const entry = records.get(id);
      if (entry instanceof Error) throw entry;
      return structuredClone(entry);
    },
    async setStatus(id, status) {
      if (!records.has(id)) throw new Error('missing entry');
      records.get(id).status = status;
    },
    async remove(id) { records.delete(id); },
    async write(entry) {
      const saved = { ...entry, photoUri: `documents/${entry.id}/photo.jpg` };
      records.set(entry.id, structuredClone(saved));
      return saved;
    },
  };
}

const result = { item: { category: 'appliance' }, outcome: 'sell', price: { low_den: 1000 } };

test('a recreated store restores the saved photo reference and result without an API request', async () => {
  const storage = disk();
  const entry = await createHistoryStore(storage).save('cache/camera.jpg', result);
  const restored = await createHistoryStore(storage).load();
  assert.deepEqual(restored.entries, [entry]);
  assert.notEqual(entry.photoUri, 'cache/camera.jpg');
  assert.deepEqual(entry.result, result);
});

test('history shows newest first and preserves separate scans of the same photo', async () => {
  const storage = disk();
  const store = createHistoryStore(storage);
  const first = await store.save('cache/same.jpg', result);
  const second = await store.save('cache/same.jpg', result);
  assert.notEqual(first.id, second.id);
  storage.records.get(first.id).createdAt = '2026-09-19T12:00:00.000Z';
  storage.records.get(second.id).createdAt = '2026-09-20T12:00:00.000Z';
  assert.deepEqual((await store.load()).entries.map(entry => entry.id), [second.id, first.id]);
});

test('an unreadable entry does not hide healthy entries or pretend history is empty', async () => {
  const storage = disk();
  const store = createHistoryStore(storage);
  const entry = await store.save('cache/photo.jpg', result);
  storage.records.set('damaged', new Error('missing image'));
  const loaded = await store.load();
  assert.deepEqual(loaded.entries, [entry]);
  assert.equal(loaded.unavailable, 1);
});

test('save and directory failures propagate so the UI can offer retry', async () => {
  const storage = disk();
  const store = createHistoryStore(storage);
  const entry = await store.save('cache/photo.jpg', result);
  storage.write = async () => { throw new Error('disk full'); };
  await assert.rejects(store.save('cache/second.jpg', result), /disk full/);
  assert.deepEqual((await store.load()).entries, [entry]);
  storage.ids = async () => { throw new Error('unreadable directory'); };
  await assert.rejects(store.load(), /unreadable directory/);
});


test('user status survives reload without changing the photo, date or recommendation', async () => {
  const storage = disk();
  const store = createHistoryStore(storage);
  const entry = await store.save('cache/photo.jpg', result);
  await store.setStatus(entry.id, 'given');
  assert.deepEqual((await createHistoryStore(storage).load()).entries, [{ ...entry, status: 'given' }]);
  await store.setStatus(entry.id, 'pending');
  assert.equal((await store.load()).entries[0].status, 'pending');
  await assert.rejects(store.setStatus(entry.id, 'invalid'), /Invalid history status/);
});

test('deleting one scan preserves other scans after reload', async () => {
  const storage = disk();
  const store = createHistoryStore(storage);
  const first = await store.save('cache/photo.jpg', result);
  const second = await store.save('cache/photo.jpg', result);
  await store.remove(first.id);
  assert.deepEqual((await createHistoryStore(storage).load()).entries, [second]);
});

test('failed status updates and deletion preserve existing records and surface errors', async () => {
  const storage = disk();
  const store = createHistoryStore(storage);
  const entry = await store.save('cache/photo.jpg', result);
  storage.setStatus = async () => { throw new Error('disk full'); };
  storage.remove = async () => { throw new Error('access denied'); };
  await assert.rejects(store.setStatus(entry.id, 'sold'), /disk full/);
  await assert.rejects(store.remove(entry.id), /access denied/);
  assert.deepEqual((await store.load()).entries, [entry]);
});
