const isMac = navigator.userAgent.includes('Mac');

/**
 * Describes a key press like `Mod+Shift+S`, where `Mod` is Cmd on macOS and Ctrl elsewhere.
 * Returns null for presses that type characters through AltGr.
 */
export function shortcut(event: KeyboardEvent): string | null {
  if (event.getModifierState('AltGraph')) return null;
  const latin = /^[a-z]$/i.test(event.key);
  // Non-Latin layouts report their own letters, so fall back to the physical key.
  const key = latin ? event.key.toUpperCase() : event.code.replace(/^(Key|Digit)/, '');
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
