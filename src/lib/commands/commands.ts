import { redo, redoDepth, selectAll, undo, undoDepth } from '@codemirror/commands';
import type { EditorView } from '@codemirror/view';
import { clipboardText, insertClipboard } from '../editor/clipboard';
import type { MessageKey } from '../i18n/dictionaries';
import { languages, t } from '../i18n/i18n.svelte';
import { isMac } from '../platform';
import type { Settings } from '../settings/settings.svelte';
import { themeChoices } from '../theme/theme';
import type { Workspace } from '../workspace/workspace.svelte';
import type { Command } from './command';

export interface CommandContext {
  workspace: Workspace;
  settings: Settings;
  editor(): EditorView | null;
  /** Closes the window, which stores the session first. */
  exit(): void;
  clipboard: { read(): Promise<string>; write(text: string): Promise<void> };
  reportClipboard(): void;
}

/** The single list of everything the program can do. */
export function createCommands(context: CommandContext) {
  const { workspace, settings } = context;
  const command = (key: MessageKey, rest: Omit<Command, 'label'>): Command => ({
    label: () => t(key),
    ...rest,
  });
  const inEditor = (action: (view: EditorView) => unknown) => () => {
    const view = context.editor();
    if (view) action(view);
  };
  const editable = () => !workspace.active.readOnly;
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

  return {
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
    'file.copyPath': command('file.copyPath', {
      enabled: () => workspace.active.path !== null,
      run: () =>
        context.clipboard.write(workspace.active.path ?? '').catch(() => context.reportClipboard()),
    }),
    'app.exit': command('app.exit', { run: () => context.exit() }),

    'edit.undo': command('edit.undo', {
      shortcut: 'Mod+Z',
      native: true,
      enabled: () => undoDepth(workspace.active.state) > 0,
      run: inEditor(undo),
    }),
    'edit.redo': command('edit.redo', {
      shortcut: isMac ? 'Mod+Shift+Z' : 'Mod+Y',
      native: true,
      enabled: () => redoDepth(workspace.active.state) > 0,
      run: inEditor(redo),
    }),
    'edit.cut': command('edit.cut', {
      shortcut: 'Mod+X',
      native: true,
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
      run: withClipboard((view) => context.clipboard.write(clipboardText(view.state).text)),
    }),
    'edit.paste': command('edit.paste', {
      shortcut: 'Mod+V',
      native: true,
      enabled: editable,
      run: withClipboard(async (view) => {
        const text = await context.clipboard.read();
        view.dispatch(insertClipboard(view.state, text));
      }),
    }),
    'edit.selectAll': command('edit.selectAll', {
      shortcut: 'Mod+A',
      native: true,
      run: inEditor(selectAll),
    }),

    'tabs.next': command('tabs.next', { shortcut: 'Ctrl+Tab', run: () => workspace.cycle(1) }),
    'tabs.previous': command('tabs.previous', {
      shortcut: 'Ctrl+Shift+Tab',
      run: () => workspace.cycle(-1),
    }),
    'tabs.moveLeft': command('tabs.moveLeft', { shortcut: 'Mod+Shift+PageUp', run: move(-1) }),
    'tabs.moveRight': command('tabs.moveRight', { shortcut: 'Mod+Shift+PageDown', run: move(1) }),

    'theme.system': theme('system'),
    'theme.light': theme('light'),
    'theme.dark': theme('dark'),
    'view.systemTitleBar': command('view.systemTitleBar', {
      checked: () => settings.values.systemTitleBar,
      run: () => settings.set('systemTitleBar', !settings.values.systemTitleBar),
    }),
  } satisfies Record<string, Command>;
}

export type Commands = ReturnType<typeof createCommands>;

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
