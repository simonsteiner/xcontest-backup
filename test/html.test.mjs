import { test } from 'node:test';
import assert from 'node:assert/strict';

import { attr, decodeEntities, metaCsp, text } from '../src/core/html.ts';

test('decodeEntities: named and numeric, unknown left alone', () => {
  assert.equal(decodeEntities('a&amp;b &lt;i&gt; &quot;q&quot; &#39;s&#x27;'), `a&b <i> "q" 's'`);
  assert.equal(decodeEntities('&nbsp;&hellip;&#99999999;'), ' &hellip;&#99999999;');
});

test('text: strips tags and collapses whitespace', () => {
  assert.equal(text('<b>World</b>\n   XContest&nbsp;2026 '), 'World XContest 2026');
});

test('attr: any quoting, and not part of a longer name', () => {
  assert.equal(attr(' value="/a/"', 'value'), '/a/');
  assert.equal(attr(" value='/b/'", 'value'), '/b/');
  assert.equal(attr(' value=/c/ selected', 'value'), '/c/');
  assert.equal(attr(' data-value="/d/"', 'value'), undefined);
});

test('metaCsp: the policy from the meta tag, not from other meta tags', () => {
  const csp = `<meta http-equiv="Content-Security-Policy" content="script-src 'self'">`;
  assert.equal(metaCsp(`<meta charset="utf-8">${csp}`), "script-src 'self'");
  assert.equal(metaCsp(`<meta http-equiv=content-security-policy content='a &amp; b'>`), 'a & b');
  assert.equal(metaCsp('<meta name="content-security-policy" content="x">'), undefined);
  assert.equal(metaCsp('<p>no meta</p>'), undefined);
});
