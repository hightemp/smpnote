import {
  copyLineDown,
  deleteLine,
  moveLineDown,
  moveLineUp,
  redo,
  redoDepth,
  selectAll,
  toggleComment,
  undo,
  undoDepth,
} from '@codemirror/commands';
import { foldAll, unfoldAll } from '@codemirror/language';
import { selectNextOccurrence } from '@codemirror/search';
import type { EditorView } from '@codemirror/view';
import * as bookmarks from '../editor/bookmarks';
import { clipboardText, insertClipboard } from '../editor/clipboard';
import { MARK_COLORS } from '../editor/highlights';
import * as lines from '../editor/lines';
import { clearMarks, markOccurrences } from '../editor/marks';
import type { Forms } from '../forms/forms.svelte';
import type { MessageKey } from '../i18n/dictionaries';
import { languages, t } from '../i18n/i18n.svelte';
import { isMac } from '../platform';
import type { Search } from '../search/search.svelte';
import { FONT_SIZE, type Settings } from '../settings/settings.svelte';
import { summarize } from '../summary';
import { themeChoices } from '../theme/theme';
import type { Follower } from '../workspace/follower';
import type { Split } from '../workspace/split.svelte';
import type { Workspace } from '../workspace/workspace.svelte';
import type { Command } from './command';
import { applyCustomShortcuts } from './keys';

export interface CommandContext {
  workspace: Workspace;
  settings: Settings;
  search: Search;
  forms: Forms;
  follower: Follower;
  split: Split;
  /** Shows a message. */
  tell(message: string): void;
  editor(): EditorView | null;
  /** Closes the window, which stores the session first. */
  exit(): void;
  clipboard: { read(): Promise<string>; write(text: string): Promise<void> };
  reportClipboard(): void;
}

/** The single list of everything the program can do. */
export function createCommands(context: CommandContext) {
  const { workspace, settings, search, forms, follower, split } = context;
  const command = (key: MessageKey, rest: Omit<Command, 'label'>): Command => ({
    label: () => t(key),
    ...rest,
  });
  const inEditor = (action: (view: EditorView) => unknown) => () => {
    const view = context.editor();
    if (view) action(view);
  };
  const editable = () => !workspace.active.readOnly && !workspace.active.following;
  /** An operation on the text; does nothing in read-only documents. */
  const operation = (operation: lines.Operation) =>
    inEditor((view) => {
      const change = view.state.readOnly ? null : operation(view.state);
      if (change) view.dispatch(change);
    });
  /** An operation that leaves the text alone. */
  const annotation = (operation: lines.Operation) =>
    inEditor((view) => {
      const change = operation(view.state);
      if (change) view.dispatch(change);
    });
  const zoom = (size: number) =>
    settings.set('fontSize', Math.min(FONT_SIZE.max, Math.max(FONT_SIZE.min, size)));
  const openSearch = () => search.show();
  const withQuery = (action: () => void) => () => (search.query.search ? action() : search.show());
  const withClipboard = (action: (view: EditorView) => Promise<void>) =>
    inEditor((view) => action(view).catch(() => context.reportClipboard()));
  const move = (step: number) => () => {
    const index = workspace.documents.indexOf(workspace.active) + step;
    if (index >= 0 && index < workspace.documents.length) workspace.move(workspace.active, index);
  };
  const theme = (choice: (typeof themeChoices)[number]) =>
    command(`theme.${choice}`, {
      checked: () => settings.values.theme === choice,
      run: () => settings.set('theme', choice),
    });

  const commands = {
    'file.new': command('file.new', { shortcut: 'Mod+N', run: () => workspace.create() }),
    'file.open': command('file.open', { shortcut: 'Mod+O', run: () => workspace.openPicked() }),
    'file.save': command('file.save', {
      shortcut: 'Mod+S',
      enabled: editable,
      run: () => workspace.save(workspace.active),
    }),
    'file.saveAs': command('file.saveAs', {
      shortcut: 'Mod+Alt+S',
      enabled: editable,
      run: () => workspace.saveAs(workspace.active),
    }),
    'file.saveAll': command('file.saveAll', {
      shortcut: 'Mod+Shift+S',
      run: () => workspace.saveAll(),
    }),
    'file.close': command('file.close', {
      shortcut: 'Mod+W',
      run: () => workspace.close(workspace.active),
    }),
    'file.reopenClosed': command('file.reopenClosed', {
      shortcut: 'Mod+Shift+T',
      enabled: () => workspace.canReopen,
      run: () => workspace.reopenClosed(),
    }),
    'file.clearRecent': command('file.clearRecent', {
      enabled: () => settings.values.recent.length > 0,
      run: () => settings.set('recent', []),
    }),
    'file.copyPath': command('file.copyPath', {
      enabled: () => workspace.active.path !== null,
      run: () =>
        context.clipboard.write(workspace.active.path ?? '').catch(() => context.reportClipboard()),
    }),
    'app.settings': command('app.settings', {
      shortcut: 'Mod+Comma',
      run: () => forms.open('settings'),
    }),
    'app.exit': command('app.exit', { run: () => context.exit() }),

    'edit.undo': command('edit.undo', {
      shortcut: 'Mod+Z',
      native: true,
      fixed: true,
      enabled: () => undoDepth(workspace.active.state) > 0,
      run: inEditor(undo),
    }),
    'edit.redo': command('edit.redo', {
      shortcut: isMac ? 'Mod+Shift+Z' : 'Mod+Y',
      native: true,
      fixed: true,
      enabled: () => redoDepth(workspace.active.state) > 0,
      run: inEditor(redo),
    }),
    'edit.cut': command('edit.cut', {
      shortcut: 'Mod+X',
      native: true,
      fixed: true,
      enabled: editable,
      run: withClipboard(async (view) => {
        const { state } = view;
        const { text, from } = clipboardText(state);
        await context.clipboard.write(text);
        // Cutting text that changed meanwhile would delete the wrong thing.
        if (view.state !== state) return;
        const changes = from.map(([start, end]) => ({ from: start, to: end }));
        view.dispatch({ changes, userEvent: 'delete.cut', scrollIntoView: true });
      }),
    }),
    'edit.copy': command('edit.copy', {
      shortcut: 'Mod+C',
      native: true,
      fixed: true,
      run: withClipboard((view) => context.clipboard.write(clipboardText(view.state).text)),
    }),
    'edit.paste': command('edit.paste', {
      shortcut: 'Mod+V',
      native: true,
      fixed: true,
      enabled: editable,
      run: withClipboard(async (view) => {
        const text = await context.clipboard.read();
        view.dispatch(insertClipboard(view.state, text));
      }),
    }),
    'edit.selectAll': command('edit.selectAll', {
      shortcut: 'Mod+A',
      native: true,
      fixed: true,
      run: inEditor(selectAll),
    }),

    'edit.duplicateLine': command('edit.duplicateLine', {
      shortcut: 'Mod+D',
      enabled: editable,
      run: inEditor(copyLineDown),
    }),
    'edit.deleteLine': command('edit.deleteLine', {
      shortcut: 'Mod+Shift+K',
      native: true,
      enabled: editable,
      run: inEditor(deleteLine),
    }),
    'edit.moveLineUp': command('edit.moveLineUp', {
      shortcut: 'Alt+ArrowUp',
      native: true,
      enabled: editable,
      run: inEditor(moveLineUp),
    }),
    'edit.moveLineDown': command('edit.moveLineDown', {
      shortcut: 'Alt+ArrowDown',
      native: true,
      enabled: editable,
      run: inEditor(moveLineDown),
    }),
    'edit.toggleComment': command('edit.toggleComment', {
      shortcut: 'Mod+Slash',
      native: true,
      enabled: () => editable() && workspace.active.languageName !== null,
      run: inEditor(toggleComment),
    }),
    'edit.nextOccurrence': command('edit.nextOccurrence', {
      shortcut: 'Mod+Shift+D',
      run: inEditor(selectNextOccurrence),
    }),
    'edit.columnEditor': command('edit.columnEditor', {
      shortcut: 'Alt+C',
      enabled: editable,
      run: () => forms.open('columnEditor'),
    }),
    'lines.sortAscending': command('lines.sortAscending', {
      enabled: editable,
      run: operation(lines.sortAscending),
    }),
    'lines.sortDescending': command('lines.sortDescending', {
      enabled: editable,
      run: operation(lines.sortDescending),
    }),
    'lines.removeDuplicates': command('lines.removeDuplicates', {
      enabled: editable,
      run: operation(lines.removeDuplicates),
    }),
    'lines.removeEmpty': command('lines.removeEmpty', {
      enabled: editable,
      run: operation(lines.removeEmpty),
    }),
    'lines.trimTrailing': command('lines.trimTrailing', {
      enabled: editable,
      run: operation(lines.trimTrailing),
    }),
    'lines.join': command('lines.join', {
      shortcut: 'Mod+J',
      enabled: editable,
      run: operation(lines.join),
    }),
    'case.upper': command('case.upper', {
      shortcut: 'Mod+Shift+U',
      enabled: editable,
      run: operation(lines.upperCase),
    }),
    'case.lower': command('case.lower', {
      shortcut: 'Mod+U',
      enabled: editable,
      run: operation(lines.lowerCase),
    }),
    'case.title': command('case.title', { enabled: editable, run: operation(lines.titleCase) }),
    'case.invert': command('case.invert', { enabled: editable, run: operation(lines.invertCase) }),

    'search.openFind': command('search.openFind', { shortcut: 'Mod+F', run: openSearch }),
    'search.openReplace': command('search.openReplace', { shortcut: 'Mod+H', run: openSearch }),
    'search.findNext': command('search.findNext', {
      shortcut: 'F3',
      run: withQuery(() => search.next()),
    }),
    'search.findPrevious': command('search.findPrevious', {
      shortcut: 'Shift+F3',
      run: withQuery(() => search.previous()),
    }),
    'search.openFindInFiles': command('search.openFindInFiles', {
      shortcut: 'Mod+Shift+F',
      run: openSearch,
    }),
    'search.findInAll': command('search.findInAll', {
      shortcut: 'Mod+Alt+F',
      run: withQuery(() => search.findInAll()),
    }),
    'search.goToLine': command('search.goToLine', {
      shortcut: 'Mod+G',
      run: () => forms.open('goToLine'),
    }),
    'mark.clear': command('mark.clear', { run: annotation(clearMarks) }),
    'bookmarks.toggle': command('bookmarks.toggle', {
      shortcut: 'Mod+F2',
      run: annotation(bookmarks.toggle),
    }),
    'bookmarks.next': command('bookmarks.next', {
      shortcut: 'F2',
      run: annotation((state) => bookmarks.jump(state, 1)),
    }),
    'bookmarks.previous': command('bookmarks.previous', {
      shortcut: 'Shift+F2',
      run: annotation((state) => bookmarks.jump(state, -1)),
    }),
    'bookmarks.copy': command('bookmarks.copy', {
      run: withClipboard(async (view) => {
        const text = bookmarks.text(view.state);
        if (text) await context.clipboard.write(text);
      }),
    }),
    'bookmarks.delete': command('bookmarks.delete', {
      enabled: editable,
      run: operation(bookmarks.deleteLines),
    }),
    'bookmarks.clear': command('bookmarks.clear', { run: annotation(bookmarks.clear) }),

    'tabs.next': command('tabs.next', { shortcut: 'Ctrl+Tab', run: () => workspace.cycle(1) }),
    'tabs.previous': command('tabs.previous', {
      shortcut: 'Ctrl+Shift+Tab',
      run: () => workspace.cycle(-1),
    }),
    'tabs.moveLeft': command('tabs.moveLeft', { shortcut: 'Mod+Shift+PageUp', run: move(-1) }),
    'tabs.moveRight': command('tabs.moveRight', { shortcut: 'Mod+Shift+PageDown', run: move(1) }),
    'tabs.pin': command('tabs.pin', {
      checked: () => workspace.active.pinned,
      run: () => workspace.pin(workspace.active, !workspace.active.pinned),
    }),
    'tabs.closeOthers': command('tabs.closeOthers', { run: workspace.closeOthers }),
    'tabs.closeToTheRight': command('tabs.closeToTheRight', { run: workspace.closeToTheRight }),
    'tabs.closeUnchanged': command('tabs.closeUnchanged', { run: workspace.closeUnchanged }),

    'view.wrap': command('view.wrap', {
      shortcut: 'Alt+Z',
      checked: () => settings.values.wrap,
      run: () => settings.set('wrap', !settings.values.wrap),
    }),
    'view.invisibles': command('view.invisibles', {
      checked: () => settings.values.invisibles,
      run: () => settings.set('invisibles', !settings.values.invisibles),
    }),
    'view.zoomIn': command('view.zoomIn', {
      shortcut: 'Mod+Equal',
      aliases: ['Mod+Shift+Equal', 'Mod+NumpadAdd'],
      run: () => zoom(settings.values.fontSize + 1),
    }),
    'view.zoomOut': command('view.zoomOut', {
      shortcut: 'Mod+Minus',
      aliases: ['Mod+NumpadSubtract'],
      run: () => zoom(settings.values.fontSize - 1),
    }),
    'view.zoomReset': command('view.zoomReset', {
      shortcut: 'Mod+0',
      aliases: ['Mod+Numpad0'],
      run: () => zoom(FONT_SIZE.standard),
    }),
    'view.minimap': command('view.minimap', {
      checked: () => settings.values.minimap,
      run: () => settings.set('minimap', !settings.values.minimap),
    }),
    'view.splitRight': command('view.splitRight', {
      shortcut: 'Mod+Backslash',
      run: () => split.open('row'),
    }),
    'view.splitDown': command('view.splitDown', {
      shortcut: 'Mod+Shift+Backslash',
      run: () => split.open('column'),
    }),
    'view.otherPane': command('view.otherPane', {
      shortcut: 'F8',
      enabled: () => split.direction !== null,
      run: () => split.focus(split.focused === 0 ? 1 : 0),
    }),
    'view.closeSplit': command('view.closeSplit', {
      enabled: () => split.direction !== null,
      run: () => split.close(),
    }),
    'view.follow': command('view.follow', {
      enabled: () => workspace.active.path !== null,
      checked: () => workspace.active.following,
      run: () => follower.toggle(workspace.active),
    }),
    'view.foldAll': command('view.foldAll', { run: inEditor(foldAll) }),
    'view.unfoldAll': command('view.unfoldAll', { run: inEditor(unfoldAll) }),
    'view.summary': command('view.summary', { run: () => context.tell(summaryText(workspace)) }),

    'theme.system': theme('system'),
    'theme.light': theme('light'),
    'theme.dark': theme('dark'),
    'theme.contrast': theme('contrast'),
    'theme.classic': theme('classic'),
    'view.systemTitleBar': command('view.systemTitleBar', {
      checked: () => settings.values.systemTitleBar,
      run: () => settings.set('systemTitleBar', !settings.values.systemTitleBar),
    }),
  } satisfies Record<string, Command>;
  applyCustomShortcuts(commands, settings);
  return commands;
}

export type Commands = ReturnType<typeof createCommands>;

function summaryText({ active }: Workspace): string {
  const describe = (text: string) => {
    const summary = summarize(text, active.format);
    return (Object.keys(summary) as (keyof typeof summary)[])
      .map((key) => t(`summary.${key}`, { count: summary[key].toLocaleString() }))
      .join('\n');
  };
  const { doc, selection } = active.state;
  const parts = [`${t('summary.title', { title: active.title })}\n${describe(doc.toString())}`];
  if (!selection.main.empty) {
    const selected = selection.ranges.map(({ from, to }) => doc.sliceString(from, to)).join('\n');
    parts.push(`${t('summary.selection')}\n${describe(selected)}`);
  }
  return parts.join('\n\n');
}

/** One command per mark color. */
export function markCommands(editor: () => EditorView | null): Command[] {
  return MARK_COLORS.map((color) => ({
    label: () => t('mark.color', { number: color }),
    run: () => {
      const view = editor();
      const change = view && markOccurrences(view.state, color);
      if (change) view.dispatch(change);
    },
  }));
}

/** One command per dictionary, plus following the system. */
export function languageCommands(settings: Settings): Command[] {
  const choices = [
    { id: 'system', label: () => t('language.system') },
    ...languages.map(({ id, name }) => ({ id, label: () => name })),
  ];
  return choices.map(({ id, label }) => ({
    label,
    checked: () => settings.values.language === id,
    run: () => settings.set('language', id),
  }));
}
