import { test } from 'node:test';
import assert from 'node:assert/strict';

import { filesIn, saveToFolder } from '../src/bookmarklet/save.ts';

/** A stand-in for a FileSystemDirectoryHandle: `files` is what the folder holds. */
function fakeFolder(entries, { failWrite = false } = {}) {
  const files = new Map(entries.filter((e) => e.kind === 'file').map((e) => [e.name, 'old']));
  const log = [];
  const folder = {
    name: 'xcontest',
    async *values() {
      for (const e of entries) {
        const { size = 10, lastModified = 1000 } = e;
        yield e.kind === 'file'
          ? { kind: 'file', name: e.name, getFile: async () => ({ size, lastModified }) }
          : e;
      }
    },
    async removeEntry(name) {
      files.delete(name);
      log.push(`remove ${name}`);
    },
    async getFileHandle(name, { create = false } = {}) {
      if (!files.has(name)) {
        if (!create) throw new DOMException('not found', 'NotFoundError');
        files.set(name, new Uint8Array()); // as Chromium does: the file exists, empty
      }
      return {
        async createWritable() {
          let pending;
          return {
            async write(bytes) {
              if (failWrite) throw new DOMException('The disk is full', 'QuotaExceededError');
              pending = bytes;
            },
            async close() {
              files.set(name, pending);
              log.push(`close ${name}`);
            },
            async abort() {
              log.push(`abort ${name}`);
            },
          };
        },
      };
    },
  };
  return { folder, files, log };
}

test('filesIn: the files directly in the folder, not its subfolders or empty files', async () => {
  const { folder } = fakeFolder([
    { kind: 'file', name: 'igc.examplePilot.world2025.zip', lastModified: 42 },
    { kind: 'file', name: 'igc.examplePilot.world2023.zip', size: 0 },
    { kind: 'directory', name: 'igc.examplePilot.world2024.zip' },
  ]);
  assert.deepEqual(await filesIn(folder), [
    { name: 'igc.examplePilot.world2025.zip', modified: 42 },
  ]);
});

test('saveToFolder: writes the bytes, replacing a file of the same name', async () => {
  const { folder, files, log } = fakeFolder([{ kind: 'file', name: 'a.zip' }]);
  await saveToFolder(folder)('a.zip', new Uint8Array([0x50, 0x4b]));
  assert.deepEqual([...files.get('a.zip')], [0x50, 0x4b]);
  assert.deepEqual(log, ['close a.zip']);
});

test('saveToFolder: a failed write leaves no new file behind to skip as done', async () => {
  const { folder, files, log } = fakeFolder([], { failWrite: true });
  await assert.rejects(saveToFolder(folder)('a.zip', new Uint8Array([1])), {
    name: 'QuotaExceededError',
  });
  assert.equal(files.has('a.zip'), false);
  assert.deepEqual(log, ['abort a.zip', 'remove a.zip']);
});

test('saveToFolder: a failed overwrite keeps the file that was there', async () => {
  const { folder, files, log } = fakeFolder([{ kind: 'file', name: 'a.zip' }], {
    failWrite: true,
  });
  await assert.rejects(saveToFolder(folder)('a.zip', new Uint8Array([1])));
  assert.equal(files.get('a.zip'), 'old');
  assert.deepEqual(log, ['abort a.zip']);
});
