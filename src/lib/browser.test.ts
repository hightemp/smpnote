import { afterEach, beforeEach, expect, it } from 'vitest';
import { disableBrowserUi } from './browser';

let restore: () => void;
beforeEach(() => (restore = disableBrowserUi(window)));
afterEach(() => restore());

/** Returns true when the default action of the webview was suppressed. */
const blocked = (event: Event) => !document.body.dispatchEvent(event);
const options = { bubbles: true, cancelable: true };
const key = (init: KeyboardEventInit) =>
  blocked(new KeyboardEvent('keydown', { ...options, ...init }));

it.each<[string, KeyboardEventInit]>([
  ['reload', { key: 'F5', code: 'F5' }],
  ['reload', { key: 'r', code: 'KeyR', ctrlKey: true }],
  ['hard reload', { key: 'R', code: 'KeyR', ctrlKey: true, shiftKey: true }],
  ['reload in a Russian layout', { key: 'к', code: 'KeyR', ctrlKey: true }],
  ['print', { key: 'p', code: 'KeyP', ctrlKey: true }],
  ['find', { key: 'f', code: 'KeyF', ctrlKey: true }],
  ['find next', { key: 'F3', code: 'F3' }],
  ['caret browsing', { key: 'F7', code: 'F7' }],
  ['view source', { key: 'u', code: 'KeyU', ctrlKey: true }],
  ['zoom', { key: '+', code: 'Equal', ctrlKey: true }],
  ['zoom', { key: '-', code: 'NumpadSubtract', ctrlKey: true }],
  ['history', { key: 'ArrowLeft', code: 'ArrowLeft', altKey: true }],
])('blocks %s', (_, init) => expect(key(init)).toBe(true));

it('lets ordinary keys through', () => {
  expect(key({ key: 'r', code: 'KeyR' })).toBe(false);
  expect(key({ key: 'c', code: 'KeyC', ctrlKey: true })).toBe(false);
});

it('blocks the context menu and zooming with the wheel', () => {
  expect(blocked(new MouseEvent('contextmenu', options))).toBe(true);
  expect(blocked(new WheelEvent('wheel', { ...options, ctrlKey: true }))).toBe(true);
  expect(blocked(new WheelEvent('wheel', options))).toBe(false);
});

it('blocks navigation with mouse buttons', () => {
  expect(blocked(new MouseEvent('mouseup', { ...options, button: 3 }))).toBe(true);
  expect(blocked(new MouseEvent('mouseup', { ...options, button: 0 }))).toBe(false);
});

it('blocks dropped files but not dragged text', () => {
  const drop = (type: string) => {
    const event = new Event('drop', options);
    Object.defineProperty(event, 'dataTransfer', { value: { types: [type] } });
    return blocked(event);
  };
  expect(drop('Files')).toBe(true);
  expect(drop('text/plain')).toBe(false);
});
