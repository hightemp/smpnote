import { CheckMenuItem, Menu, MenuItem, PredefinedMenuItem, Submenu } from '@tauri-apps/api/menu';
import type { Command } from '../commands/command';
import { isSubmenu, type MenuEntry, type Submenu as Entries } from './menus.svelte';

/** Shortcuts with Ctrl, such as Ctrl+Tab, stay with the window and are not registered here. */
const accelerator = ({ shortcut }: Command) =>
  shortcut?.startsWith('Mod') ? shortcut.replace('Mod', 'Cmd') : undefined;

async function createItem(entry: MenuEntry) {
  if (entry === 'separator') return PredefinedMenuItem.new({ item: 'Separator' });
  if (isSubmenu(entry)) return createSubmenu(entry);
  const options = {
    text: entry.label(),
    accelerator: accelerator(entry),
    action: () => void (entry.enabled?.() === false || entry.run()),
  };
  return entry.checked
    ? CheckMenuItem.new({ ...options, checked: entry.checked() })
    : MenuItem.new(options);
}

async function createSubmenu({ label, entries }: Entries): Promise<Submenu> {
  return Submenu.new({ text: label(), items: await Promise.all(entries.map(createItem)) });
}

/** Shows the main menu at the top of the screen. Only for macOS. */
export async function installSystemMenu(bar: Entries[]) {
  const application = await Submenu.new({
    text: 'smpnote',
    items: [{ item: { About: null } }, { item: 'Separator' }, { item: 'Hide' }, { item: 'Quit' }],
  });
  const menu = await Menu.new({
    items: [application, ...(await Promise.all(bar.map(createSubmenu)))],
  });
  await menu.setAsAppMenu();
}
