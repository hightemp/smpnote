import { EditorSelection, EditorState } from '@codemirror/state';
import { describe, expect, it, vi } from 'vitest';
import { clipboardText, insertClipboard } from '../editor/clipboard';
import { Workspace, type WorkspaceServices } from '../workspace/workspace.svelte';
import { Follower } from '../workspace/follower';
import { Split } from '../workspace/split.svelte';
import { Forms } from '../forms/forms.svelte';
import { Search } from '../search/search.svelte';
import { Settings } from '../settings/settings.svelte';
import { createCommands, type CommandContext } from './commands';
import { checkShortcut, createKeyHandler } from './keys';
import { formatShortcut } from './command';

function setup() {
  const workspace = new Workspace({} as WorkspaceServices);
  const context = {
    workspace,
    settings: new Settings({}, vi.fn()),
    search: new Search(workspace),
    forms: new Forms(),
    follower: new Follower(workspace, vi.fn()),
    split: new Split(workspace),
    tell: vi.fn(),
    editor: () => null,
    exit: vi.fn(),
    clipboard: { read: vi.fn(async () => ''), write: vi.fn(async () => {}) },
    reportClipboard: vi.fn(),
  } satisfies CommandContext;
  return { workspace, context, commands: createCommands(context) };
}

describe('commands', () => {
  it('have unique shortcuts', () => {
    const shortcuts = Object.values(setup().commands).flatMap((c) => c.shortcut ?? []);
    expect(new Set(shortcuts).size).toBe(shortcuts.length);
    expect(shortcuts.length).toBeGreaterThan(10);
  });

  it('move the active tab without leaving the bar', () => {
    const { workspace, commands } = setup();
    const first = workspace.active;
    const second = workspace.create();
    commands['tabs.moveRight'].run();
    expect(workspace.documents).toEqual([first, second]);
    commands['tabs.moveLeft'].run();
    commands['tabs.moveLeft'].run();
    expect(workspace.documents).toEqual([second, first]);
  });

  it('reflect and change settings', () => {
    const { context, commands } = setup();
    expect(commands['theme.system'].checked!()).toBe(true);
    commands['theme.dark'].run();
    expect(context.settings.values.theme).toBe('dark');
    expect(commands['theme.system'].checked!()).toBe(false);
  });
});

describe('keyboard', () => {
  const press = (init: KeyboardEventInit) =>
    new KeyboardEvent('keydown', { cancelable: true, ...init });

  it('runs commands by shortcut and consumes the event', () => {
    const { workspace, commands } = setup();
    const event = press({ key: 'т', code: 'KeyN', ctrlKey: true });
    createKeyHandler(commands, () => false)(event);
    expect(workspace.documents).toHaveLength(2);
    expect(event.defaultPrevented).toBe(true);
  });

  it('leaves native editing keys to the editor', () => {
    const event = press({ key: 'c', code: 'KeyC', ctrlKey: true });
    createKeyHandler(setup().commands, () => false)(event);
    expect(event.defaultPrevented).toBe(false);
  });

  it('does nothing while a dialog is open, but still hides browser actions', () => {
    const { workspace, commands } = setup();
    const event = press({ key: 'n', code: 'KeyN', ctrlKey: true });
    createKeyHandler(commands, () => true)(event);
    expect(workspace.documents).toHaveLength(1);
    expect(event.defaultPrevented).toBe(true);
  });
});

describe('custom shortcuts', () => {
  const press = (init: KeyboardEventInit) =>
    new KeyboardEvent('keydown', { cancelable: true, ...init });
  const ctrl = (key: string) => press({ key, code: `Key${key.toUpperCase()}`, ctrlKey: true });

  it('replace the standard ones and can be removed', () => {
    const { workspace, context, commands } = setup();
    const handle = createKeyHandler(commands, () => false);
    context.settings.set('shortcuts', { 'file.new': 'Mod+M' });
    expect(commands['file.new'].shortcut).toBe('Mod+M');
    handle(ctrl('n'));
    expect(workspace.documents).toHaveLength(1);
    handle(ctrl('m'));
    expect(workspace.documents).toHaveLength(2);
    context.settings.set('shortcuts', { 'file.new': null });
    handle(ctrl('m'));
    expect(workspace.documents).toHaveLength(2);
    expect(commands['file.new'].shortcut).toBeUndefined();
  });

  it('silence the key that the editor would still handle', () => {
    const { context, commands } = setup();
    const handle = createKeyHandler(commands, () => false);
    const event = () => press({ key: 'ArrowUp', code: 'ArrowUp', altKey: true });
    const before = event();
    handle(before);
    expect(before.defaultPrevented).toBe(false);
    context.settings.set('shortcuts', { 'edit.moveLineUp': 'Mod+Alt+U' });
    const after = event();
    handle(after);
    expect(after.defaultPrevented).toBe(true);
  });

  it('are checked before they are accepted', () => {
    const { commands } = setup();
    expect(checkShortcut(commands, 'file.new', 'Mod+M')).toEqual({ ok: true });
    expect(checkShortcut(commands, 'file.new', 'Mod+N')).toEqual({ ok: true });
    expect(checkShortcut(commands, 'file.new', 'Mod+O')).toEqual({ ok: false, taken: 'file.open' });
    expect(checkShortcut(commands, 'file.new', 'Mod+C')).toEqual({ ok: false, taken: 'edit.copy' });
    expect(checkShortcut(commands, 'file.new', 'Shift+M')).toEqual({ ok: false, taken: null });
    expect(checkShortcut(commands, 'file.new', 'F6')).toEqual({ ok: true });
  });
});

it('formats shortcuts for each system', () => {
  expect(formatShortcut('Mod+Shift+S', false)).toBe('Ctrl+Shift+S');
  expect(formatShortcut('Mod+Shift+S', true)).toBe('⇧⌘S');
  expect(formatShortcut('Ctrl+Shift+PageUp', false)).toBe('Ctrl+Shift+PageUp');
  expect(formatShortcut('Ctrl+Tab', true)).toBe('⌃Tab');
});

describe('clipboard from the menu', () => {
  const state = (doc: string, ...ranges: [number, number][]) =>
    EditorState.create({
      doc,
      extensions: EditorState.allowMultipleSelections.of(true),
      selection: EditorSelection.create(ranges.map(([a, b]) => EditorSelection.range(a, b))),
    });

  it('copies the selection, or the whole line without one', () => {
    expect(clipboardText(state('one two', [0, 3]))).toEqual({ text: 'one', from: [[0, 3]] });
    expect(clipboardText(state('one\ntwo', [5, 5]))).toEqual({ text: 'two\n', from: [[4, 7]] });
    expect(clipboardText(state('a b', [0, 1], [2, 3])).text).toBe('a\nb');
  });

  it('pastes one line per cursor when the counts match', () => {
    const two = state('__', [0, 0], [2, 2]);
    expect(insertClipboard(two, 'a\r\nb').state.doc.toString()).toBe('a__b');
    expect(insertClipboard(two, 'x').state.doc.toString()).toBe('x__x');
  });
});
