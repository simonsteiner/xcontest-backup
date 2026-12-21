/**
 * Personal data out of one IGC file, line by line
 * (docs/plan/261219-xcontest-backup.md, "Removing personal data"; ADR 0005).
 * The track, the date, the glider and the logger make stay, so the file still
 * opens in every viewer and is still worth analysing; the result is
 * pseudonymous, not anonymous, as a public XContest flight can be matched by
 * its date and track.
 */

/**
 * H records whose value is blanked, by their three-letter code; the label
 * stays (`HFPLTPILOTINCHARGE:`), as some readers expect the line. The code
 * follows the source letter, F, O or P, so HOPLT counts as HFPLT does.
 */
const BLANKED = new Set([
  'PLT', // pilot
  'CM2', // co-pilot
  'CID', // competition ID
  'GID', // glider registration
  'SIT', // site: the takeoff's name, which can be a home
]);

/** What cleaning takes out and what it leaves, in words: for the manifest and the docs. */
export const REMOVED = [
  'pilot, co-pilot, competition ID, glider registration and site (header values; the labels stay)',
  'logger serial number (the maker stays)',
  'comments and app IDs (L records)',
  'declared task (C records)',
  'security signature (G records)',
  'the login in file names',
] as const;

export const KEPT = [
  'the full track (B records), with takeoff and landing',
  'date, time zone, glider model and class, logger make and firmware',
  'the other header records and the I record',
] as const;

/**
 * The cleaned file, with CRLF line ends as the IGC format has them. It works
 * on the bytes, so every line it keeps comes back exactly as it was, in
 * whatever encoding the logger wrote, and a season of flights cleans in a
 * fraction of a second.
 */
export function cleanIgc(igc: Uint8Array): Uint8Array<ArrayBuffer> {
  const lines: Uint8Array[] = [];
  // A byte order mark would hide the A record, and its serial, from cleanLine.
  const bom = igc[0] === 0xef && igc[1] === 0xbb && igc[2] === 0xbf ? 3 : 0;
  for (let start = bom; start < igc.length;) {
    let end = igc.indexOf(LF, start);
    if (end === -1) end = igc.length;
    const line = igc.subarray(start, end > start && igc[end - 1] === CR ? end - 1 : end);
    const kept = line.length ? cleanLine(line) : undefined;
    if (kept) lines.push(kept);
    start = end + 1;
  }

  const out = new Uint8Array(lines.reduce((n, line) => n + line.length + 2, 0));
  let at = 0;
  for (const line of lines) {
    out.set(line, at);
    out.set(CRLF, at + line.length);
    at += line.length + 2;
  }
  return out;
}

const CR = 0x0d;
const LF = 0x0a;
const CRLF = [CR, LF];
const COLON = 0x3a;

/** The line as it is kept, or undefined to drop it. */
function cleanLine(line: Uint8Array): Uint8Array | undefined {
  switch (String.fromCharCode(line[0] ?? 0)) {
    case 'A': {
      // A, the 3-letter maker code, then the logger's serial: keep the maker.
      if (line.length <= 4) return line;
      const out = new Uint8Array(7);
      out.set(line.subarray(0, 4));
      out.set([0x30, 0x30, 0x30], 4);
      return out;
    }
    case 'H': {
      const code = String.fromCharCode(...line.subarray(2, 5)).toUpperCase();
      if (!BLANKED.has(code)) return line;
      // The label without its value: `HFPLTPILOTINCHARGE:`, or `HFPLT` without a colon.
      const colon = line.indexOf(COLON);
      return line.subarray(0, colon === -1 ? 5 : colon + 1);
    }
    case 'L': // free-text comments and app IDs
    case 'G': // the security signature, invalid after any edit anyway
    case 'C': // the declared task, whose points can include a home
      return undefined;
    default:
      return line;
  }
}
