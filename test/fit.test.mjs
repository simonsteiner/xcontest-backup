// fit: the panel on a phone showing a desktop page zoomed out.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { fit } from '../src/bookmarklet/fit.ts';

test('fit: nothing on a desktop, or a page not zoomed out', () => {
  assert.equal(fit({ width: 1280, height: 800, scale: 1, offsetLeft: 0, offsetTop: 0 }), undefined);
  assert.equal(fit({ width: 1000, height: 800, scale: 2, offsetLeft: 0, offsetTop: 0 }), undefined);
  assert.equal(fit(undefined), undefined);
});

test('fit: a 412 px phone showing a 980 px page undoes the zoom, inside the screen', () => {
  // Chrome on Android, measured on the fixture page: scale 0.42.
  const scale = 412 / 980;
  const vars = fit({ width: 980, height: 2176, scale, offsetLeft: 0, offsetTop: 0 });
  assert.equal(Number(vars['--fit-zoom']).toFixed(3), (980 / 412).toFixed(3));
  assert.equal(vars['--fit-width'], '388px', 'the screen less 12 px each side');
  assert.equal(vars['--fit-left'], '12px');
  assert.equal(vars['--fit-top'], '12px');
  assert.equal(vars['--fit-right'], 'auto');
  assert.equal(vars['--fit-max-height'], `${Math.round(2176 * scale - 24)}px`);
});

test('fit: pinched in and scrolled, the panel follows the part on screen', () => {
  const vars = fit({ width: 600, height: 1088, scale: 0.84, offsetLeft: 300, offsetTop: 500 });
  // 400 px wide, its right edge 12 px inside the visible area's (300 + 600) * 0.84.
  assert.equal(vars['--fit-width'], '400px');
  assert.equal(vars['--fit-left'], `${Math.round(900 * 0.84 - 412)}px`);
  assert.equal(vars['--fit-top'], `${Math.round(500 * 0.84 + 12)}px`);
});
