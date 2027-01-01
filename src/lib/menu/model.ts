import { languageNames } from '../editor/languages';
import { languageCommands, markCommands, type Commands } from '../commands/commands';
import type { App } from '../app';
import { t } from '../i18n/i18n.svelte';
import { themeChoices } from '../theme/theme';
import type { Workspace } from '../workspace/workspace.svelte';
import type { MenuEntry, Submenu } from './menus.svelte';

/** The main menu, shown in the window or, on macOS, at the top of the screen. */
export function mainMenu({ commands: c, settings, workspace, view }: App): Submenu[] {
  return [
    {
      label: () => t('menu.file'),
      entries: [
        c['file.new'],
        c['file.open'],
        {
          label: () => t('menu.recent'),
          // Read when the menu opens, because the list changes.
          get entries(): MenuEntry[] {
            const files = settings.values.recent.map((path) => ({
              label: () => path,
              run: () => workspace.open(path),
            }));
            return [
              ...files,
              ...(files.length > 0 ? ['separator' as const] : []),
              c['file.clearRecent'],
            ];
          },
        },
        c['file.reopenClosed'],
        'separator',
        c['file.save'],
        c['file.saveAs'],
        c['file.saveAll'],
        'separator',
        c['file.close'],
        c['tabs.closeOthers'],
        c['tabs.closeToTheRight'],
        c['tabs.closeUnchanged'],
        'separator',
        c['app.settings'],
        c['app.exit'],
      ],
    },
    {
      label: () => t('menu.edit'),
      entries: [
        c['edit.undo'],
        c['edit.redo'],
        'separator',
        ...clipboardEntries(c),
        'separator',
        c['edit.selectAll'],
        c['edit.nextOccurrence'],
        'separator',
        {
          label: () => t('menu.lines'),
          entries: [
            c['edit.duplicateLine'],
            c['edit.deleteLine'],
            c['edit.moveLineUp'],
            c['edit.moveLineDown'],
            c['lines.join'],
            'separator',
            c['lines.sortAscending'],
            c['lines.sortDescending'],
            'separator',
            c['lines.removeDuplicates'],
            c['lines.removeEmpty'],
            c['lines.trimTrailing'],
          ],
        },
        {
          label: () => t('menu.case'),
          entries: [c['case.upper'], c['case.lower'], c['case.title'], c['case.invert']],
        },
        c['edit.toggleComment'],
        c['edit.columnEditor'],
      ],
    },
    {
      label: () => t('menu.search'),
      entries: [
        c['search.openFind'],
        c['search.openReplace'],
        c['search.findNext'],
        c['search.findPrevious'],
        c['search.openFindInFiles'],
        c['search.findInAll'],
        'separator',
        c['search.goToLine'],
        'separator',
        {
          label: () => t('menu.mark'),
          entries: [...markCommands(() => view.editor?.view ?? null), 'separator', c['mark.clear']],
        },
        {
          label: () => t('menu.bookmarks'),
          entries: [
            c['bookmarks.toggle'],
            c['bookmarks.next'],
            c['bookmarks.previous'],
            'separator',
            c['bookmarks.copy'],
            c['bookmarks.delete'],
            c['bookmarks.clear'],
          ],
        },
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
        c['view.wrap'],
        c['view.invisibles'],
        c['view.minimap'],
        c['view.zoomIn'],
        c['view.zoomOut'],
        c['view.zoomReset'],
        'separator',
        c['view.splitRight'],
        c['view.splitDown'],
        c['view.otherPane'],
        c['view.closeSplit'],
        'separator',
        c['view.follow'],
        c['view.foldAll'],
        c['view.unfoldAll'],
        'separator',
        { label: () => t('menu.syntax'), entries: syntaxMenu(workspace) },
        {
          label: () => t('menu.theme'),
          entries: themeChoices.map((choice) => c[`theme.${choice}`]),
        },
        { label: () => t('menu.language'), entries: languageCommands(settings) },
        c['view.systemTitleBar'],
        'separator',
        c['view.summary'],
      ],
    },
  ];
}

/** Languages for highlighting, grouped by first letter. */
export function syntaxMenu(workspace: Workspace): MenuEntry[] {
  const choice = (label: () => string, language: string | null): MenuEntry => ({
    label,
    checked: () => workspace.active.language === language,
    run: () => (workspace.active.language = language),
  });
  const letters = [...new Set(languageNames.map((name) => name[0]!.toUpperCase()))];
  return [
    choice(() => t('syntax.automatic'), null),
    choice(() => t('syntax.normal'), ''),
    'separator',
    ...letters.map((letter) => ({
      label: () => letter,
      entries: languageNames
        .filter((name) => name[0]!.toUpperCase() === letter)
        .map((name) => choice(() => name, name)),
    })),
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
  c['tabs.pin'],
  c['tabs.moveLeft'],
  c['tabs.moveRight'],
  'separator',
  c['file.close'],
  c['tabs.closeOthers'],
  c['tabs.closeToTheRight'],
  c['tabs.closeUnchanged'],
];
