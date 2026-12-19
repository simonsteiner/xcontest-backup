/**
 * What the loader and the panel both check before they do anything: that the
 * page is XContest's, and that no other click is already talking to it.
 */

/**
 * xcontest.org and its subdomains. `local` adds localhost, for the fixture
 * server's build only (`npm run serve:fixtures`); a published build never
 * runs anywhere but XContest.
 */
export function onXContest(hostname: string, local = false): boolean {
  return /(^|\.)xcontest\.org$/.test(hostname) || (local && hostname === 'localhost');
}

export const OFF_SITE =
  'Backup for XContest: open xcontest.org, log in, then click the bookmark again.';

/**
 * Data attributes on <html>. Each click on the bookmark runs a fresh copy of
 * the script, so the page is the only place two runs can see each other.
 */
export const BUSY = 'xcontestBackupBusy';
/** Set after a refusal: no click sends anything more until the page is reloaded. */
export const REFUSED = 'xcontestBackupRefused';
