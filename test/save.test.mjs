import { test } from 'node:test';
import assert from 'node:assert/strict';

import { namesIn, saveToFolder } from '../src/bookmarklet/save.ts';

/** A stand-in for a FileSystemDirectoryHandle: `files` is what the folder holds. */
function fakeFolder(entries, { failWrite = false } = {}) {
  const files = new Map(entries.filter((e) => e.kind === 'file').map((e) => [e.name, 'old']));
  const log = [];
  const folder = {
    name: 'xcontest',
    async *values() {
      yield* entries;
    },
    async getFileHandle(name) {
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

test('namesIn: the files directly in the folder, not its subfolders', async () => {
  const { folder } = fakeFolder([
    { kind: 'file', name: 'igc.examplePilot.world2025.zip' },
    { kind: 'directory', name: 'igc.examplePilot.world2024.zip' },
  ]);
  assert.deepEqual(await namesIn(folder), ['igc.examplePilot.world2025.zip']);
});

test('saveToFolder: writes the bytes, replacing a file of the same name', async () => {
  const { folder, files, log } = fakeFolder([{ kind: 'file', name: 'a.zip' }]);
  await saveToFolder(folder)('a.zip', new Uint8Array([0x50, 0x4b]));
  assert.deepEqual([...files.get('a.zip')], [0x50, 0x4b]);
  assert.deepEqual(log, ['close a.zip']);
});

test('saveToFolder: a failed write is aborted, so no half file is left to skip', async () => {
  const { folder, files, log } = fakeFolder([], { failWrite: true });
  await assert.rejects(saveToFolder(folder)('a.zip', new Uint8Array([1])), {
    name: 'QuotaExceededError',
  });
  assert.equal(files.has('a.zip'), false);
  assert.deepEqual(log, ['abort a.zip']);
});
