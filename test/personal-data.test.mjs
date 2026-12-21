import { test } from 'node:test';
import assert from 'node:assert/strict';
import { personalData } from '../scripts/check-personal-data.mjs';

test('personalData: exports, tracks, sessions and their folders', () => {
  const found = personalData([
    'flight.igc',
    'test/2026-07-01.IGC',
    'igc.examplePilot.world2026.zip',
    'config/session.json',
    'dist/spike.html',
    'backups/notes.txt',
    '.xcontest-backup/cookie',
    'config/.xcontest-backup/cookie',
  ]);
  assert.equal(found.length, 8);
  assert.match(found[0], /^flight\.igc: /);
});

test('personalData: files of the repo pass', () => {
  assert.deepEqual(
    personalData([
      'src/core/igc.ts',
      'test/igc-fixtures.mjs',
      'docs/dist.md',
      'site/index.html',
      'package.json',
    ]),
    [],
  );
});
