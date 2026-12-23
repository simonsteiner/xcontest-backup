/**
 * The report as plain text, for a pilot to paste into a bug report: the
 * panel's "Copy report" and the CLI's `probe` and run log.
 *
 * It is redacted on the way out: flight links and export names carry the
 * pilot's XContest name, export links carry a signed download token with the
 * pilot's id in it, and a pasted report ends up in issues and PRs.
 */

import type { SavedExport, SeasonResult } from './download.ts';
import type { ProbeReport } from './probe.ts';
import type { UploadResult } from './upload.ts';
import { flightLogin } from './xcontest.ts';

export interface Browser {
  /** Chromium's folder picker, which the panel saves with when it exists. */
  directoryPicker: boolean;
}

/**
 * The pilot's XContest login, as the page itself spells it in flight links
 * (flightLogin). Shorter than 3 characters is ignored, so masking can't eat
 * ordinary words.
 */
export function pilotNames(report: ProbeReport): string[] {
  const names = new Set<string>();
  for (const { href } of report.exportLinks) {
    const login = flightLogin(href);
    if (login && login.length >= 3) names.add(login);
  }
  return [...names];
}

/**
 * Mask the pilot: every spelling of the logins in `names`, whatever the case,
 * the places XContest puts one (flight links, export names), and tokens. An
 * export link's `?token=` is a JWT that names the pilot's id and downloads
 * their flights until it expires.
 *
 * The patterns are wider than the parsers for the same names in xcontest.ts
 * (flightLogin, exportName) on purpose: a parser must be exact, a mask must
 * catch any spelling in free text. Change one, check the other.
 */
export function redact(text: string, names: readonly string[] = []): string {
  let out = text;
  for (const name of names) {
    out = out.replace(new RegExp(name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), '<pilot>');
  }
  return out
    .replace(/([?&](?:token|key|sig|signature|auth)=)[^&#\s"'<>]+/gi, '$1<token>')
    .replace(/\beyJ[\w-]+\.[\w-]+\.[\w-]+/g, '<token>')
    .replace(/detail:[^/\s"'<>]+/g, 'detail:<pilot>')
    .replace(/\bigc\.[^\s/"'<>]+?\.world/gi, 'igc.<pilot>.world');
}

/** `browser` is the panel's; the CLI has none to report. */
export function formatProbe(report: ProbeReport, browser?: Browser): string {
  const origin = new URL(report.url).origin;
  const path = (href: string): string =>
    href.startsWith(origin) ? href.slice(origin.length) : href;

  const headers = Object.entries(report.headers).map(([name, value]) => `  ${name}: ${value}`);
  const seasons = report.seasons.map(
    (s) => `  ${s.year ?? '?'}${s.selected ? ' (shown)' : ''}  ${path(s.href)}`,
  );
  const links = report.exportLinks
    .slice(0, 8)
    .map((l) => `  ${String(l.score).padStart(2)}  ${path(l.href)}  "${l.text}"`);

  return [
    'Backup for XContest report. Check it holds no name before you paste it.',
    `page: ${path(report.url)}`,
    'headers:',
    ...(headers.length ? headers : ['  (no CSP, framing or cross-origin headers)']),
    `meta CSP: ${report.metaCsp ?? 'none'}`,
    `seasons (${report.seasons.length}):`,
    ...(seasons.length ? seasons : ['  (no year picker)']),
    `export link: ${report.exportLink ? path(report.exportLink.href) : 'none found'}`,
    `ALL IGC beside it: ${report.allIgc ?? 'none'}`,
    `candidates (${report.exportLinks.length}, score first):`,
    ...(links.length ? links : ['  (none)']),
    ...(browser ? [`browser: folder picker ${browser.directoryPicker ? 'yes' : 'no'}`] : []),
  ].join('\n');
}

/**
 * What a saved export holds, for its part of a line in the panel and the CLI:
 * the flights of a cleaned export, else `files`, the entries its ZIP lists.
 */
export function savedCount(saved: SavedExport, files: number | undefined): string | undefined {
  if (saved.flights !== undefined) {
    return `${saved.flights} ${saved.flights === 1 ? 'flight' : 'flights'}`;
  }
  return files === undefined ? undefined : `${files} ${files === 1 ? 'file' : 'files'}`;
}

/** A season's upload in a few words, for its line in the panel, the CLI and the report. */
export function uploadStatus({ added, known, rejected, reason }: UploadResult): string {
  const counts = [
    `${added} uploaded`,
    known && `${known} already online`,
    rejected && `${rejected} refused as no valid flight`,
  ].filter(Boolean);
  const sent = added + known + rejected > 0;
  if (reason === undefined) return counts.join(', ');
  return `${sent ? `${counts.join(', ')}, then ` : ''}upload failed: ${reason}`;
}

/** "15.9 MB", or "412 kB" below a tenth of a megabyte, in the pilot's own number format. */
export function formatSize(bytes: number): string {
  const small = bytes < 100_000;
  return new Intl.NumberFormat(undefined, {
    style: 'unit',
    unit: small ? 'kilobyte' : 'megabyte',
    maximumFractionDigits: small ? 0 : 1,
  }).format(small ? Math.max(1, bytes / 1e3) : bytes / 1e6);
}

/** A season's outcome as a line of the report. `files` counts each saved ZIP's entries, by name. */
export function formatResult(
  result: SeasonResult,
  files: ReadonlyMap<string, number | undefined>,
): string {
  const upload = result.upload ? `; ${uploadStatus(result.upload)}` : '';
  return `${formatOutcome(result, files)}${upload}`;
}

function formatOutcome(
  result: SeasonResult,
  files: ReadonlyMap<string, number | undefined>,
): string {
  const year = result.season.year ?? '?';
  const beside = 'allIgc' in result ? `; ALL IGC beside it: ${result.allIgc}` : '';
  switch (result.status) {
    case 'saved': {
      const each = result.exports.map((saved) => {
        const count = savedCount(saved, files.get(saved.name));
        const inside = count === undefined ? 'no ZIP directory found' : `${count} inside`;
        return `${saved.name}, ${saved.size} bytes, ${inside}`;
      });
      return `${year}: saved ${each.join('; ')}${beside}`;
    }
    case 'skipped':
      return `${year}: skipped, already saved as ${result.names.join(' and ')}`;
    case 'empty':
      return `${year}: no export link on that season's page${beside}`;
    case 'failed':
      return `${year}: failed, ${result.reason}`;
  }
}
