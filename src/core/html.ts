/**
 * Just enough HTML handling to read XContest's pages with regexes.
 *
 * The same code runs in Node (the CLI) and in the page (the bookmarklet), and
 * Node has no DOM parser, so this works on strings in both. The pages are
 * plain server-rendered HTML, and everything we read from them (a year picker,
 * some links) survives this treatment.
 */

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

/** Decode the named entities XContest uses, plus numeric ones. */
export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, ref: string) => {
    if (ref[0] === '#') {
      const hex = ref[1] === 'x' || ref[1] === 'X';
      const code = Number.parseInt(ref.slice(hex ? 2 : 1), hex ? 16 : 10);
      return Number.isFinite(code) && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    return ENTITIES[ref.toLowerCase()] ?? whole;
  });
}

/** Visible text of an HTML fragment, whitespace collapsed, capped for display. */
export function text(html: string, max = 80): string {
  return decodeEntities(html.replace(/<[^>]*>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

/** One attribute's value out of a tag's attribute string. */
export function attr(attrs: string, name: string): string | undefined {
  // (?:^|\s), not \b: `value` must not match inside `data-value`.
  const m = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i').exec(
    attrs,
  );
  return m ? (m[1] ?? m[2] ?? m[3]) : undefined;
}

/** The policy in a <meta http-equiv="Content-Security-Policy">, which applies like the header. */
export function metaCsp(html: string): string | undefined {
  for (const [tag] of html.matchAll(/<meta\b[^>]*>/gi)) {
    if (attr(tag, 'http-equiv')?.toLowerCase() !== 'content-security-policy') continue;
    return decodeEntities(attr(tag, 'content') ?? '');
  }
  return undefined;
}
