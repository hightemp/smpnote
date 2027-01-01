import { expect, it } from 'vitest';
import { summarize } from './summary';

it('counts characters, words, lines and bytes', () => {
  expect(
    summarize('Съешь ещё\nthese it’s 😀', { encoding: 'UTF-8', bom: true, eol: 'crlf' }),
  ).toEqual({
    characters: 22,
    charactersWithoutSpaces: 18,
    words: 4,
    lines: 2,
    bytes: 39,
  });
  const bytes = (encoding: string) => summarize('да\n', { encoding, bom: false, eol: 'lf' }).bytes;
  expect([bytes('UTF-16LE'), bytes('windows-1251')]).toEqual([6, 3]);
});
