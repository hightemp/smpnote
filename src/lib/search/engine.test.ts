import { describe, expect, it } from 'vitest';
import { compile, expand, findMatches, unescapeExtended, type SearchOptions } from './engine';

const options = (search: string, extra: Partial<SearchOptions> = {}): SearchOptions => ({
  search,
  mode: 'normal',
  caseSensitive: false,
  wholeWord: false,
  ...extra,
});
const find = (text: string, search: string, extra?: Partial<SearchOptions>) => {
  const pattern = compile(options(search, extra));
  if (!pattern.ok) throw new Error(pattern.error);
  return findMatches(text, pattern.regexp).matches.map((match) => text.slice(match.from, match.to));
};
const replace = (text: string, search: string, by: string, extra?: Partial<SearchOptions>) => {
  const settings = options(search, extra);
  const pattern = compile(settings);
  if (!pattern.ok) throw new Error(pattern.error);
  let result = '';
  let last = 0;
  for (const match of findMatches(text, pattern.regexp).matches) {
    result += text.slice(last, match.from) + expand(by, match, settings.mode);
    last = match.to;
  }
  return result + text.slice(last);
};

describe('normal mode', () => {
  it('takes every character literally', () => {
    expect(find('a.b a+b (a.b)', 'a.b')).toEqual(['a.b', 'a.b']);
    expect(find('x\\ny', '\\n')).toEqual(['\\n']);
    expect(replace('a', 'a', '$&\\n$1')).toBe('$&\\n$1');
  });
  it('can respect case and whole words in any alphabet', () => {
    expect(find('Дом дом', 'дом')).toEqual(['Дом', 'дом']);
    expect(find('Дом дом', 'дом', { caseSensitive: true })).toEqual(['дом']);
    expect(find('дом домик _дом', 'дом', { wholeWord: true })).toEqual(['дом']);
  });
});

describe('extended mode', () => {
  const mode = 'extended';
  it('understands escapes but no patterns', () => {
    expect(unescapeExtended('a\\n\\r\\t\\0\\x41\\\\n\\q')).toBe('a\n\r\t\0A\\n\\q');
    expect(find('a\tb a.b', 'a\\tb', { mode })).toEqual(['a\tb']);
    expect(find('ab a.b', 'a.b', { mode })).toEqual(['a.b']);
    expect(replace('a,b', ',', '\\n', { mode })).toBe('a\nb');
  });
});

describe('regular expressions', () => {
  const mode = 'regexp';
  it('match by lines and across them', () => {
    expect(find('ab\ncb', '^.b$', { mode })).toEqual(['ab', 'cb']);
    expect(find('a\n\n\nb', '\\n{2,}', { mode })).toEqual(['\n\n\n']);
  });
  it('substitute groups in both notations', () => {
    expect(replace('k=v', '(\\w)=(\\w)', '$2=\\1', { mode })).toBe('v=k');
    expect(replace('ab', '(?<x>a)(b)?', '[$<x>|$&|$$|\\t]', { mode })).toBe('[a|ab|$|\t]');
    expect(replace('a', '(a)|(b)', '<$2>', { mode })).toBe('<>');
  });
  it('do not loop on empty matches', () => {
    expect(replace('a\nb', '^', '> ', { mode })).toBe('> a\n> b');
  });
  it('report errors', () => {
    expect(compile(options('(', { mode }))).toMatchObject({ ok: false });
    expect(compile(options(''))).toMatchObject({ ok: false, error: '' });
  });
});

it('stops after too many matches', () => {
  const pattern = compile(options('a'));
  const found = findMatches('a'.repeat(20), pattern.ok ? pattern.regexp : /x/, 5);
  expect(found.matches).toHaveLength(5);
  expect(found.complete).toBe(false);
});
