import { test } from 'node:test';
import assert from 'node:assert/strict';

import { attr, decodeEntities, text, title } from '../src/core/html.ts';

test('decodeEntities: named and numeric, unknown left alone', () => {
  assert.equal(decodeEntities('a&amp;b &lt;i&gt; &quot;q&quot; &#39;s&#x27;'), `a&b <i> "q" 's'`);
  assert.equal(decodeEntities('&nbsp;&hellip;&#99999999;'), ' &hellip;&#99999999;');
});

test('text: strips tags and collapses whitespace', () => {
  assert.equal(text('<b>World</b>\n   XContest&nbsp;2026 '), 'World XContest 2026');
});

test('title: the page title, or undefined', () => {
  assert.equal(
    title('<title>\n My flights :: World XContest 2026 </title>'),
    'My flights :: World XContest 2026',
  );
  assert.equal(title('<p>no title</p>'), undefined);
});

test('attr: any quoting, and not part of a longer name', () => {
  assert.equal(attr(' value="/a/"', 'value'), '/a/');
  assert.equal(attr(" value='/b/'", 'value'), '/b/');
  assert.equal(attr(' value=/c/ selected', 'value'), '/c/');
  assert.equal(attr(' data-value="/d/"', 'value'), undefined);
});
