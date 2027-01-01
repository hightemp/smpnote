import { isMac } from './platform';

const UNUSABLE = new Set([
  ...['Control', 'Shift', 'Alt', 'Meta', 'AltGraph', 'CapsLock'],
  ...['Unidentified', 'Process', 'Dead'],
]);

/**
 * Describes a key press like `Mod+Shift+S`, where `Mod` is Cmd on macOS and Ctrl elsewhere.
 * Returns null for presses that cannot be shortcuts: modifiers alone, unknown keys, input methods,
 * and characters typed with AltGr.
 */
export function shortcut(event: KeyboardEvent): string | null {
  if (event.getModifierState('AltGraph') || UNUSABLE.has(event.key)) return null;
  const latin = /^[a-z]$/i.test(event.key);
  // Non-Latin layouts report their own letters, so fall back to the physical key.
  const key = latin ? event.key.toUpperCase() : event.code.replace(/^(Key|Digit)/, '');
  if (!key || UNUSABLE.has(key)) return null;
  const mod = isMac ? event.metaKey : event.ctrlKey && key !== 'Tab';
  const parts = [
    mod && 'Mod',
    event.ctrlKey && (isMac || key === 'Tab') && 'Ctrl',
    event.altKey && 'Alt',
    event.shiftKey && 'Shift',
    key,
  ];
  return parts.filter(Boolean).join('+');
}
