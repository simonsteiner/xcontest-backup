/**
 * What the loader and the panel both check before they do anything: that the
 * page is XContest's, and that no other click is already talking to it.
 */

/** xcontest.org and its subdomains, and localhost for the fixture server (`npm run serve:fixtures`). */
export function onXContest(hostname: string): boolean {
  return /(^|\.)xcontest\.org$|^localhost$/.test(hostname);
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
