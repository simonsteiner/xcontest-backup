/**
 * backup.js, the script the bookmark loads from GitHub Pages (loader.ts).
 * It opens the panel, unless the page isn't XContest's or another click is
 * still at work.
 */

import { BUSY, OFF_SITE, REFUSED, onXContest } from './host.ts';
import { openPanel } from './panel.ts';

/** Set by the build (scripts/build.mjs) from package.json. */
declare const __VERSION__: string;
/** The install page (scripts/build.mjs): the newer-version link, and its latest.json. */
declare const __SITE__: string;
/** True only in the fixture server's build: then localhost counts as XContest. */
declare const __LOCAL__: boolean;

function main(): void {
  if (!onXContest(location.hostname, __LOCAL__)) {
    alert(OFF_SITE);
    return;
  }
  const { dataset } = document.documentElement;
  if (dataset[BUSY]) {
    alert(
      'Backup for XContest: the last click is still talking to XContest. Wait for it to finish.',
    );
    return;
  }
  if (dataset[REFUSED]) {
    alert(
      'Backup for XContest: XContest refused a request a moment ago. Reload the page later to try again.',
    );
    return;
  }
  openPanel(__VERSION__, {
    site: __SITE__,
    // The fixture server also stands in for Free Flight Database. Another
    // host name for it, so that uploads are cross-origin as the real ones are.
    ...(__LOCAL__ && { database: `http://127.0.0.1:${location.port}` }),
  });
}

main();
