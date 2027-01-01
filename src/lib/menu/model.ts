import { languageCommands, type Commands } from '../commands/commands';
import { t } from '../i18n/i18n.svelte';
import type { Settings } from '../settings/settings.svelte';
import type { MenuEntry, Submenu } from './menus.svelte';

/** The main menu, shown in the window or, on macOS, at the top of the screen. */
export function mainMenu(commands: Commands, settings: Settings): Submenu[] {
  const c = commands;
  return [
    {
      label: () => t('menu.file'),
      entries: [
        c['file.new'],
        c['file.open'],
        'separator',
        c['file.save'],
        c['file.saveAs'],
        c['file.saveAll'],
        'separator',
        c['file.close'],
        c['app.exit'],
      ],
    },
    {
      label: () => t('menu.edit'),
      entries: [
        c['edit.undo'],
        c['edit.redo'],
        'separator',
        ...clipboardEntries(commands),
        'separator',
        c['edit.selectAll'],
      ],
    },
    {
      label: () => t('menu.view'),
      entries: [
        c['tabs.next'],
        c['tabs.previous'],
        c['tabs.moveLeft'],
        c['tabs.moveRight'],
        'separator',
        {
          label: () => t('menu.theme'),
          entries: [c['theme.system'], c['theme.light'], c['theme.dark']],
        },
        { label: () => t('menu.language'), entries: languageCommands(settings) },
        c['view.systemTitleBar'],
      ],
    },
  ];
}

const clipboardEntries = (c: Commands): MenuEntry[] => [
  c['edit.cut'],
  c['edit.copy'],
  c['edit.paste'],
];

export const editorMenu = (c: Commands): MenuEntry[] => [
  c['edit.undo'],
  c['edit.redo'],
  'separator',
  ...clipboardEntries(c),
  'separator',
  c['edit.selectAll'],
];

/** Acts on the active tab; opening the menu activates the tab under the pointer. */
export const tabMenu = (c: Commands): MenuEntry[] => [
  c['file.save'],
  c['file.saveAs'],
  c['file.copyPath'],
  'separator',
  c['tabs.moveLeft'],
  c['tabs.moveRight'],
  'separator',
  c['file.close'],
];
