import { isMac } from '../platform';

/** Something the user can do. Menus, shortcuts and buttons all refer to commands. */
export interface Command {
  label(): string;
  /** As returned by `shortcut()`. */
  shortcut?: string;
  /** The shortcut before any changes by the user. */
  standard?: string;
  /** The shortcut is the same in all programs and cannot be changed. */
  fixed?: boolean;
  /** Further shortcuts, which menus do not show. */
  aliases?: string[];
  /** The editor handles the shortcut itself; here it is only shown. */
  native?: boolean;
  enabled?(): boolean;
  /** Present for commands that switch something on or select one of several options. */
  checked?(): boolean;
  run(): unknown;
}

const MAC_SYMBOLS: Record<string, string> = { Ctrl: '⌃', Alt: '⌥', Shift: '⇧', Mod: '⌘' };

const KEY_NAMES: Record<string, string> = {
  Equal: '+',
  Minus: '-',
  Slash: '/',
  Comma: ',',
  Backslash: '\\',
  ArrowUp: '↑',
  ArrowDown: '↓',
};

/** Formats a shortcut the way the system shows it. */
export function formatShortcut(shortcut: string, mac = isMac): string {
  const parts = shortcut.split('+');
  const last = parts.pop()!;
  const key = KEY_NAMES[last] ?? last;
  if (!mac) return [...parts.map((part) => (part === 'Mod' ? 'Ctrl' : part)), key].join('+');
  const modifiers = Object.keys(MAC_SYMBOLS).filter((name) => parts.includes(name));
  return modifiers.map((name) => MAC_SYMBOLS[name]).join('') + key;
}
