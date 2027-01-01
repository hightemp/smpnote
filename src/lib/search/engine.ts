export type SearchMode = 'normal' | 'extended' | 'regexp';

export interface SearchOptions {
  search: string;
  mode: SearchMode;
  caseSensitive: boolean;
  wholeWord: boolean;
}

export interface Match {
  from: number;
  to: number;
  groups: RegExpMatchArray;
}

export const MAX_MATCHES = 200_000;
const ESCAPES: Record<string, string> = { n: '\n', r: '\r', t: '\t', '0': '\0', '\\': '\\' };

/** Resolves `\n`, `\r`, `\t`, `\0`, `\xNN` and `\\`; leaves anything else alone. */
export function unescapeExtended(text: string): string {
  return text.replace(/\\(?:x([\da-f]{2})|([nrt0\\]))/gi, (match, hex?: string, letter?: string) =>
    hex ? String.fromCharCode(parseInt(hex, 16)) : (ESCAPES[letter ?? ''] ?? match),
  );
}

/** Builds the pattern to search for. An empty query is an error without a message. */
export function compile(
  options: SearchOptions,
): { ok: true; regexp: RegExp } | { ok: false; error: string } {
  const { search, mode, caseSensitive, wholeWord } = options;
  if (!search) return { ok: false, error: '' };
  let source = search;
  if (mode !== 'regexp') {
    const literal = mode === 'extended' ? unescapeExtended(search) : search;
    source = literal.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&');
  }
  if (wholeWord) source = `(?<![\\p{L}\\p{N}_])(?:${source})(?![\\p{L}\\p{N}_])`;
  try {
    return { ok: true, regexp: new RegExp(source, caseSensitive ? 'gmu' : 'gmiu') };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

/** Finds all matches in a text whose line breaks are `\n`. */
export function findMatches(
  text: string,
  regexp: RegExp,
  limit = MAX_MATCHES,
): { matches: Match[]; complete: boolean } {
  const matches: Match[] = [];
  for (const groups of text.matchAll(regexp)) {
    if (matches.length === limit) return { matches, complete: false };
    matches.push({ from: groups.index, to: groups.index + groups[0].length, groups });
  }
  return { matches, complete: true };
}

/** Builds the replacement for one match. Groups work only with regular expressions. */
export function expand(template: string, { groups }: Match, mode: SearchMode): string {
  if (mode === 'normal') return template;
  if (mode === 'extended') return unescapeExtended(template);
  return template.replace(
    /\$(?:(\$)|(&)|(\d{1,2})|<(\w+)>)|\\(?:(\d)|x([\da-f]{2})|([nrt\\]))/gi,
    (
      _,
      dollar?: string,
      whole?: string,
      number?: string,
      name?: string,
      backNumber?: string,
      hex?: string,
      escape?: string,
    ) => {
      if (dollar) return '$';
      if (whole) return groups[0];
      if (name) return groups.groups?.[name] ?? '';
      if (hex) return String.fromCharCode(parseInt(hex, 16));
      if (escape) return ESCAPES[escape] ?? escape;
      return groups[Number(number ?? backNumber)] ?? '';
    },
  );
}
