/**
 * Pull the session cookie and User-Agent out of whatever the pilot pasted.
 *
 * This is the CLI's fallback handover: log in in your own browser, open
 * DevTools, and copy any request to XContest "as cURL". The session cookie is
 * HttpOnly, so no console snippet can read it; a cURL copy can, and carries
 * the matching User-Agent along.
 *
 * Accepts a cURL copy in bash or cmd.exe quoting, a bare `Cookie: a=b; c=d`
 * header line, or just the pairs.
 */
export function parsePaste(input: string): { cookie?: string; userAgent?: string } {
  // Chrome's cmd.exe flavour escapes quotes as ^"; undo that first, or the
  // quote never matches and the cookie looks absent.
  const text = input.replace(/\^(["^%])/g, '$1');
  const value = (re: RegExp): string | undefined => {
    const m = re.exec(text);
    return m ? (m[1] ?? m[2] ?? m[3])?.trim() : undefined;
  };

  const cookie =
    // curl -b 'a=b; c=d'  /  --cookie "a=b"
    value(/(?:^|\s)(?:-b|--cookie)\s+(?:'([^']*)'|"([^"]*)"|(\S+))/) ??
    // -H 'cookie: a=b', or a pasted raw header line
    value(/-H\s+'cookie:\s*([^']*)'/i) ??
    value(/-H\s+"cookie:\s*([^"]*)"/i) ??
    value(/^\s*cookie:\s*(.+)$/im) ??
    // Last resort: the paste is just the pairs.
    (/^[\w.-]+=[^;]*(;\s*[\w.-]+=[^;]*)*\s*$/.test(text.trim()) ? text.trim() : undefined);

  const userAgent =
    value(/-H\s+'user-agent:\s*([^']*)'/i) ??
    value(/-H\s+"user-agent:\s*([^"]*)"/i) ??
    value(/(?:^|\s)(?:-A|--user-agent)\s+(?:'([^']*)'|"([^"]*)")/) ??
    value(/^\s*user-agent:\s*(.+)$/im);

  return { cookie: cookie || undefined, userAgent: userAgent || undefined };
}
