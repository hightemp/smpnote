import { expect, it } from 'vitest';
import { dropIndex } from './tab-drag';

const tabs = [
  { left: 0, width: 100 },
  { left: 100, width: 50 },
  { left: 150, width: 100 },
];

it('moves a tab once its edge passes the middle of a neighbour', () => {
  expect(dropIndex(tabs, 0, 0)).toBe(0);
  expect(dropIndex(tabs, 0, 24)).toBe(0);
  expect(dropIndex(tabs, 0, 26)).toBe(1);
  expect(dropIndex(tabs, 0, 500)).toBe(2);
  expect(dropIndex(tabs, 2, 130)).toBe(2);
  expect(dropIndex(tabs, 2, 120)).toBe(1);
  expect(dropIndex(tabs, 2, -40)).toBe(0);
});
