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
  'logger serial number, in the A record or after SN: in a header (the maker stays)',
  'a competition class that holds an ID number of six digits or more',
  'comments and app IDs (L records)',
  'lines that start with no capital letter (no IGC record)',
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
 * on the bytes, so every line it keeps comes back as it was, less any
 * spaces, tabs or byte order marks before its record letter, in whatever
 * encoding the logger wrote, and a season of flights cleans in a fraction
 * of a second.
 */
export function cleanIgc(igc: Uint8Array): Uint8Array<ArrayBuffer> {
  const lines: Uint8Array[] = [];
  for (let start = 0; start < igc.length;) {
    let end = igc.indexOf(LF, start);
    if (end === -1) end = igc.length;
    const kept = cleanLine(igc.subarray(start, end > start && igc[end - 1] === CR ? end - 1 : end));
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

/**
 * The line as it is kept, or undefined to drop it. Spaces, tabs and byte
 * order marks before the record letter go first, so none of them can hide a
 * record from the switch below.
 */
function cleanLine(raw: Uint8Array): Uint8Array | undefined {
  const line = raw.subarray(indent(raw));
  const record = line[0] ?? 0;
  // Not an IGC record, nor an empty line: some apps write a copy of the
  // pilot's profile on a line of its own.
  if (record < 0x41 || record > 0x5a) return undefined;

  switch (String.fromCharCode(record)) {
    case 'A': {
      // A, the 3-letter maker code, then the logger's serial: keep the maker.
      if (line.length <= 4) return line;
      const out = new Uint8Array(7);
      out.set(line.subarray(0, 4));
      out.set([0x30, 0x30, 0x30], 4);
      return out;
    }
    case 'H':
      return cleanHeader(line);
    case 'L': // free-text comments and app IDs
    case 'G': // the security signature: put a guessed name back, and a valid one confirms it
    case 'C': // the declared task, whose points can include a home
      return undefined;
    default:
      return line;
  }
}

/** A header as it is kept: blanked after its label, cut after `SN:`, or whole. */
function cleanHeader(line: Uint8Array): Uint8Array {
  const code = ascii(line.subarray(2, 5)).toUpperCase();
  // The label without its value: `HFPLTPILOTINCHARGE:`, or `HFPLT` without a colon.
  const colon = line.indexOf(COLON);
  const label = line.subarray(0, colon === -1 ? 5 : colon + 1);
  if (BLANKED.has(code)) return label;

  // Some loggers write an ID that stays the same on every flight as the
  // class; a class (`FAI-3`, `Sport`) has no run of six digits.
  if (code === 'CCL' && /\d{6}/.test(ascii(line.subarray(label.length)))) return label;

  // Some loggers keep their serial in a header instead of the A record,
  // `HFGPS:Aircotec,XC-Trainer SN:004711`: cut after `SN:`. Searched from
  // after the code, not the first colon, as that colon can be the serial's.
  const serial = /\bSN:/i.exec(ascii(line.subarray(5)));
  return serial ? line.subarray(0, 5 + serial.index + 3) : line;
}

/** How many spaces, tabs and UTF-8 byte order marks start the line. */
function indent(line: Uint8Array): number {
  let at = 0;
  for (;;) {
    if (line[at] === 0x20 || line[at] === 0x09) at += 1;
    else if (line[at] === 0xef && line[at + 1] === 0xbb && line[at + 2] === 0xbf) at += 3;
    else return at;
  }
}

/** Bytes as one character each, so string positions are byte positions. */
function ascii(bytes: Uint8Array): string {
  let out = '';
  for (const byte of bytes) out += String.fromCharCode(byte);
  return out;
}
