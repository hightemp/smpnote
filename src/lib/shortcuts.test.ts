import { expect, it } from 'vitest';
import { shortcut } from './shortcuts';

const press = (init: KeyboardEventInit) => shortcut(new KeyboardEvent('keydown', init));

it('normalizes modifiers and letters', () => {
  expect(press({ key: 's', code: 'KeyS', ctrlKey: true })).toBe('Mod+S');
  expect(press({ key: 'S', code: 'KeyS', ctrlKey: true, shiftKey: true })).toBe('Mod+Shift+S');
  expect(press({ key: 'Tab', code: 'Tab', ctrlKey: true })).toBe('Ctrl+Tab');
  expect(press({ key: 's', code: 'KeyS' })).toBe('S');
});

it('works with non-Latin layouts', () => {
  expect(press({ key: 'ы', code: 'KeyS', ctrlKey: true })).toBe('Mod+S');
});

it('respects rearranged Latin layouts', () => {
  expect(press({ key: 's', code: 'Semicolon', ctrlKey: true })).toBe('Mod+S');
});

it('ignores AltGr, which types characters', () => {
  const event = new KeyboardEvent('keydown', {
    key: 'ś',
    code: 'KeyS',
    ctrlKey: true,
    altKey: true,
  });
  Object.defineProperty(event, 'getModifierState', { value: (key: string) => key === 'AltGraph' });
  expect(shortcut(event)).toBeNull();
});

it.each([
  ['a modifier alone', { key: 'Control', code: 'ControlLeft', ctrlKey: true }],
  ['an unknown key', { key: 'Unidentified', code: 'Unidentified', ctrlKey: true }],
  ['a key without a code', { key: 'ы', code: '', ctrlKey: true }],
  ['input of an input method', { key: 'Process', code: 'KeyA', ctrlKey: true }],
])('ignores %s', (_, init) => expect(press(init)).toBeNull());
