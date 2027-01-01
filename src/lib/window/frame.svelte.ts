import { getCurrentWindow } from '@tauri-apps/api/window';

/** What the title bar needs from the system window. */
export interface WindowFrame {
  readonly maximized: boolean;
  readonly focused: boolean;
  minimize(): void;
  toggleMaximize(): void;
  /** Asks the window to close, which stores the session first. */
  close(): void;
}

export async function createWindowFrame(): Promise<WindowFrame> {
  const window = getCurrentWindow();
  let maximized = $state(await window.isMaximized());
  let focused = $state(true);
  await window.onResized(async () => (maximized = await window.isMaximized()));
  await window.onFocusChanged(({ payload }) => (focused = payload));
  return {
    get maximized() {
      return maximized;
    },
    get focused() {
      return focused;
    },
    minimize: () => void window.minimize(),
    toggleMaximize: () => void window.toggleMaximize(),
    close: () => void window.close(),
  };
}
