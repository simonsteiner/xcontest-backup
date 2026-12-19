/**
 * backup.js, the script the bookmark loads from GitHub Pages (loader.ts).
 * It opens the panel, unless the page isn't XContest's or another click is
 * still at work.
 */

import { BUSY, OFF_SITE, REFUSED, onXContest } from './host.ts';
import { openPanel } from './panel.ts';

/** Set by the build (scripts/build.mjs) from package.json. */
declare const __VERSION__: string;

function main(): void {
  if (!onXContest(location.hostname)) {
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
  openPanel(__VERSION__);
}

main();
