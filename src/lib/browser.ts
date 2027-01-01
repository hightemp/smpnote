import { shortcut } from './shortcuts';

/** Key presses that the webview would handle as a browser. */
const BROWSER_KEYS = new Set([
  ...['F3', 'F5', 'F7', 'Shift+F3', 'Shift+F5'],
  ...['F', 'G', 'H', 'J', 'P', 'R', 'U', 'F5'].map((key) => `Mod+${key}`),
  ...['G', 'P', 'R'].map((key) => `Mod+Shift+${key}`),
  ...['Equal', 'Minus', '0', 'NumpadAdd', 'NumpadSubtract', 'Numpad0'].map((key) => `Mod+${key}`),
  ...['Mod+Shift+Equal', 'Alt+ArrowLeft', 'Alt+ArrowRight'],
]);

/**
 * Turns off everything that would reveal a browser. Runs after our own handlers, which stop the
 * events they use. Returns a function that undoes it.
 */
export function disableBrowserUi(target: Window): () => void {
  const block = (event: Event) => event.preventDefault();
  const handlers: [string, (event: never) => void][] = [
    ['contextmenu', block],
    ['keydown', (event: KeyboardEvent) => BROWSER_KEYS.has(shortcut(event) ?? '') && block(event)],
    ['wheel', (event: WheelEvent) => event.ctrlKey && block(event)],
    ['mouseup', (event: MouseEvent) => event.button > 2 && block(event)],
  ];
  const fileDrag = (event: DragEvent) =>
    event.dataTransfer?.types.includes('Files') && block(event);
  handlers.push(['dragover', fileDrag], ['drop', fileDrag]);
  for (const [type, handler] of handlers) {
    target.addEventListener(type, handler as EventListener, { passive: false });
  }
  return () => {
    for (const [type, handler] of handlers) {
      target.removeEventListener(type, handler as EventListener);
    }
  };
}
