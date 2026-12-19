/**
 * The bookmark itself: a few hundred bytes that add one versioned backup.js
 * from GitHub Pages to the XContest page. The `integrity` hash pins the exact
 * file this bookmark was made for, so the browser refuses to run anything
 * else, even if the site were changed. A new release means a new bookmark.
 */

import { OFF_SITE, onXContest } from './host.ts';

/** Set by the build (scripts/build.mjs): backup.js's URL and its SRI hash. */
declare const __SCRIPT__: string;
declare const __INTEGRITY__: string;
/** True only in the fixture server's build: then localhost counts as XContest. */
declare const __LOCAL__: boolean;

if (!onXContest(location.hostname, __LOCAL__)) {
  alert(OFF_SITE);
} else {
  const script = document.createElement('script');
  script.src = __SCRIPT__;
  script.integrity = __INTEGRITY__;
  script.crossOrigin = 'anonymous';
  script.onerror = () =>
    alert(
      'Backup for XContest: its script did not load. Check your connection, or get the bookmark again from the install page.',
    );
  document.head.append(script);
}
