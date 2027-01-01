import { expect, it } from 'vitest';
import { firstLine, runs } from './minimap';

it('shows a short text from the top and scrolls a long one along', () => {
  expect(firstLine({ lines: 50, rows: 100, ratio: 1 })).toBe(1);
  expect(firstLine({ lines: 1000, rows: 100, ratio: 0 })).toBe(1);
  expect(firstLine({ lines: 1000, rows: 100, ratio: 0.5 })).toBe(451);
  expect(firstLine({ lines: 1000, rows: 100, ratio: 1 })).toBe(901);
});

it('turns text into bars without spaces, with tabs expanded', () => {
  expect(runs('ab  c', 0, 5)).toEqual([
    [0, 2],
    [4, 5],
  ]);
  expect(runs('\tab', 0, 3)).toEqual([[4, 6]]);
  expect(runs('let value = 1', 4, 9)).toEqual([[4, 9]]);
  expect(runs('   ', 0, 3)).toEqual([]);
});
