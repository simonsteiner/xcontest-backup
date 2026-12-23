/**
 * A season's outcome in a few words, for its row in the panel. The report
 * itself, shared with the CLI, is in src/core/report.ts.
 */

import type { SeasonResult } from '../core/download.ts';
import { formatSize, savedCount, uploadStatus } from '../core/report.ts';

/**
 * A season's outcome in a few words, for its row in the panel. `files` counts
 * each saved ZIP's entries, by name; a cleaned export says its flights
 * instead. A plain download is only handed to the browser, which may still
 * block it, so it isn't called saved.
 */
export function rowStatus(
  result: SeasonResult,
  files: ReadonlyMap<string, number | undefined> = new Map(),
  where: 'folder' | 'downloads' = 'folder',
): string {
  const upload = result.upload ? `; ${uploadStatus(result.upload)}` : '';
  return `${outcome(result, files, where)}${upload}`;
}

function outcome(
  result: SeasonResult,
  files: ReadonlyMap<string, number | undefined>,
  where: 'folder' | 'downloads',
): string {
  switch (result.status) {
    case 'saved':
      return result.exports
        .map((saved, i) => {
          const verb = i ? '' : where === 'folder' ? 'saved' : 'sent to downloads';
          const what = saved.flights === undefined ? '' : 'cleaned copy';
          return [
            [verb, what].filter(Boolean).join(' '),
            savedCount(saved, files.get(saved.name)),
            formatSize(saved.size),
          ]
            .filter(Boolean)
            .join(', ');
        })
        .join('; ');
    case 'skipped':
      return 'already in the folder';
    case 'empty':
      return 'nothing to export';
    case 'failed':
      return `failed: ${result.reason}`;
  }
}
