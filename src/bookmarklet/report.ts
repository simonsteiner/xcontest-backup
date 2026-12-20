/**
 * A season's outcome in a few words, for its row in the panel. The report
 * itself, shared with the CLI, is in src/core/report.ts.
 */

import type { SeasonResult } from '../core/download.ts';
import { formatSize } from '../core/report.ts';

/**
 * A season's outcome in a few words, for its row in the panel. `files` counts
 * the ZIP. A plain download is only handed to the browser, which may still
 * block it, so it isn't called saved.
 */
export function rowStatus(
  result: SeasonResult,
  files?: number,
  where: 'folder' | 'downloads' = 'folder',
): string {
  switch (result.status) {
    case 'saved':
      return [
        where === 'folder' ? 'saved' : 'sent to downloads',
        files === undefined ? undefined : `${files} ${files === 1 ? 'file' : 'files'}`,
        formatSize(result.size),
      ]
        .filter(Boolean)
        .join(', ');
    case 'skipped':
      return 'already in the folder';
    case 'empty':
      return 'nothing to export';
    case 'failed':
      return `failed: ${result.reason}`;
  }
}
