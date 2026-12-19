import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';

import { bookmarklet, bundleSpike } from '../scripts/build-spike.mjs';

test('spike: bundles into a bookmark of reasonable size', async () => {
  const code = await bundleSpike();
  const href = bookmarklet(code);
  assert.ok(href.startsWith('javascript:'));
  assert.equal(decodeURIComponent(href.slice('javascript:'.length)), code);
  // Firefox keeps bookmark URLs up to 64 KiB; stay well below.
  assert.ok(href.length < 32_000, `${href.length} bytes`);
});

test('spike: off xcontest.org it only says where to go', async () => {
  const alerts = [];
  vm.runInNewContext(await bundleSpike(), {
    location: { hostname: 'example.org' },
    alert: (m) => alerts.push(m),
  });
  assert.deepEqual(alerts, [
    'Backup for XContest: open xcontest.org, log in, then click the bookmark again.',
  ]);
});
