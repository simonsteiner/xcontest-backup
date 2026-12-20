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
  const text = /\^"/.test(input) ? uncaret(input) : input;

  let cookie = option(text, ['-b', '--cookie']);
  let userAgent = option(text, ['-A', '--user-agent']);
  for (const header of options(text, ['-H', '--header'])) {
    const m = /^\s*([\w-]+)\s*:\s*(.*)$/s.exec(header);
    if (!m) continue;
    const name = m[1]?.toLowerCase();
    if (name === 'cookie') cookie ??= m[2];
    if (name === 'user-agent') userAgent ??= m[2];
  }

  // A raw header line, or just the pairs.
  cookie ??= /^\s*cookie:\s*(.+)$/im.exec(text)?.[1];
  userAgent ??= /^\s*user-agent:\s*(.+)$/im.exec(text)?.[1];
  if (cookie === undefined && /^[\w.-]+=[^;]*(;\s*[\w.-]+=[^;]*)*\s*$/.test(text.trim())) {
    cookie = text.trim();
  }

  return { cookie: cookie?.trim() || undefined, userAgent: userAgent?.trim() || undefined };
}

/**
 * The addresses a cURL copy names, each a shell word of its own: the
 * request's, and any `--referer`, but not one inside a header. Undefined when
 * the paste isn't a cURL command.
 */
export function pastedUrls(input: string): string[] | undefined {
  const text = /\^"/.test(input) ? uncaret(input) : input;
  if (!/^\s*curl(?:\.exe)?\s/i.test(text)) return undefined;
  return [...text.matchAll(new RegExp(String.raw`(?:^|\s)${WORD}`, 'g'))]
    .map((m) => unquote(m[1] ?? ''))
    .filter((word) => /^https?:\/\//i.test(word));
}

/**
 * One shell word: $'…' (ANSI-C, what Chrome's bash copy uses for a value with
 * a quote or a control character), '…', "…" with "" for a literal quote (how
 * Chrome's cmd.exe copy reads once its carets are gone), or a bare word.
 */
const WORD = String.raw`(\$'(?:[^'\\]|\\.)*'|'[^']*'|"(?:[^"]|"")*"|\S+)`;

function options(text: string, flags: readonly string[]): string[] {
  const re = new RegExp(String.raw`(?:^|\s)(?:${flags.join('|')})\s+${WORD}`, 'g');
  return [...text.matchAll(re)].map((m) => unquote(m[1] ?? ''));
}

function option(text: string, flags: readonly string[]): string | undefined {
  return options(text, flags)[0];
}

function unquote(word: string): string {
  if (word.startsWith("$'")) {
    return word.slice(2, -1).replace(/\\(u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2}|.)/gs, (_, e: string) => {
      if (e.length > 1) return String.fromCharCode(parseInt(e.slice(1), 16));
      return { n: '\n', r: '\r', t: '\t' }[e] ?? e;
    });
  }
  if (word.startsWith("'")) return word.slice(1, -1);
  if (word.startsWith('"')) return word.slice(1, -1).replace(/""/g, '"');
  return word;
}

/**
 * Chrome's cmd.exe copy wraps each value in ^"…^" and puts a caret before
 * every character it isn't sure of (parentheses, &, %, quotes, and more), so
 * a User-Agent reads `Mozilla/5.0 ^(Windows NT …^)`. Drop every caret's
 * escape; `%^7B` comes back as `%7B` along the way.
 */
function uncaret(input: string): string {
  return input.replace(/\^(.)/gs, '$1');
}
