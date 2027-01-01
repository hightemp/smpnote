import type { Command } from '../commands/command';

export interface Submenu {
  label(): string;
  entries: MenuEntry[];
}
export type MenuEntry = Command | Submenu | 'separator';
export interface Point {
  x: number;
  y: number;
}

export interface OpenMenu {
  entries: MenuEntry[];
  position: Point;
  /** Identifies what opened the menu, to highlight it and to close on a second press. */
  owner?: unknown;
  /** Put the bottom edge at the position instead of the top one. */
  above?: boolean;
  /** Called for Left and Right when they have no meaning inside the menu. */
  onSide?(step: 1 | -1): void;
}

export const isSubmenu = (entry: MenuEntry): entry is Submenu =>
  typeof entry === 'object' && 'entries' in entry;

/** The one popup menu that may be open at a time. `MenuHost` displays it. */
export class Menus {
  current: OpenMenu | null = $state.raw(null);

  /** `onClose` runs when a menu goes away without being replaced by another one. */
  constructor(private readonly onClose: () => void) {}

  open(menu: OpenMenu) {
    this.current = menu;
  }

  openAt(position: Point, entries: MenuEntry[]) {
    this.open({ position, entries });
  }

  /** Opens a menu, or closes it when it is already open for the same owner. */
  toggle(menu: OpenMenu) {
    if (this.current && this.current.owner === menu.owner) this.close();
    else this.open(menu);
  }

  close() {
    if (!this.current) return;
    this.current = null;
    this.onClose();
  }
}
