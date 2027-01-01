import { fireEvent, render, screen, within } from '@testing-library/svelte';
import { tick } from 'svelte';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AppView from './App.svelte';
import { createApp, type App } from './lib/app';
import { bookmarkedLines } from './lib/editor/bookmarks';
import { isLinux } from './lib/platform';
import { Settings } from './lib/settings/settings.svelte';

let app: App;
beforeEach(() => {
  app = createApp({
    settings: new Settings({}, vi.fn()),
    frame: { maximized: false, focused: true, minimize() {}, toggleMaximize() {}, close() {} },
    clipboard: { read: async () => '', write: async () => {} },
  });
  render(AppView, { app });
});

const editor = () => screen.getByRole('textbox', { name: 'Editor' });
const text = () => app.workspace.active.state.doc.toString();
const write = (insert: string) =>
  app.workspace.active.dispatch({
    changes: { from: 0, to: app.workspace.active.state.doc.length, insert },
  });
const press = (key: string, code: string, modifiers: KeyboardEventInit = {}) =>
  fireEvent.keyDown(document.activeElement ?? document.body, { key, code, ...modifiers });
const ctrl = { ctrlKey: true };

describe('search panel', () => {
  const field = (name: string) => screen.getByRole('textbox', { name });
  beforeEach(async () => {
    write('one two\none');
    await press('f', 'KeyF', ctrl);
  });

  it('finds while typing and walks with Enter', async () => {
    expect(field('Find')).toHaveFocus();
    await fireEvent.input(field('Find'), { target: { value: 'one' } });
    expect(screen.getByText('2 matches')).toBeInTheDocument();
    await press('Enter', 'Enter');
    await press('Enter', 'Enter');
    expect(screen.getByText('2 of 2')).toBeInTheDocument();
    expect(app.workspace.active.state.selection.main.from).toBe(8);
    expect(field('Find')).toHaveFocus();
  });

  it('closes with Escape and returns to the text', async () => {
    await press('Escape', 'Escape');
    expect(screen.queryByRole('search')).toBeNull();
    expect(editor()).toHaveFocus();
  });

  it('replaces everything', async () => {
    await fireEvent.input(field('Find'), { target: { value: 'ONE' } });
    await fireEvent.input(field('Replace with'), { target: { value: '1' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Replace all' }));
    expect(text()).toBe('1 two\n1');
  });

  it('explains a broken regular expression', async () => {
    await fireEvent.click(screen.getByRole('radio', { name: /Regular/ }));
    await fireEvent.input(field('Find'), { target: { value: '(' } });
    expect(field('Find')).toHaveAttribute('aria-invalid', 'true');
  });

  it('lists matches of all tabs and jumps to them', async () => {
    app.workspace.create();
    write('x\none');
    await tick();
    await fireEvent.input(field('Find'), { target: { value: 'one' } });
    await fireEvent.click(screen.getByRole('button', { name: 'Find in all tabs' }));
    const results = await screen.findByRole('region', { name: 'Search results' });
    expect(results).toHaveTextContent('new 1');
    const rows = within(results).getAllByRole('button', { name: /one/ });
    expect(rows).toHaveLength(3);
    await fireEvent.click(rows[1]!);
    expect(app.workspace.active.title).toBe('new 1');
    expect(app.workspace.active.state.selection.main.from).toBe(8);
  });
});

describe('forms', () => {
  it('go to a line', async () => {
    write('a\nb\nc');
    await press('g', 'KeyG', ctrl);
    const field = await screen.findByRole('textbox', { name: 'Line (1 – 3)' });
    expect(field).toHaveFocus();
    await fireEvent.input(field, { target: { value: '2' } });
    await fireEvent.submit(field.closest('form')!);
    expect(app.workspace.active.state.selection.main.from).toBe(2);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('fill a column with numbers', async () => {
    write('a\nb');
    await press('c', 'KeyC', { altKey: true });
    await fireEvent.click(await screen.findByRole('radio', { name: 'Numbers' }));
    await fireEvent.input(screen.getByRole('textbox', { name: 'Start' }), {
      target: { value: '9' },
    });
    await fireEvent.click(screen.getByRole('button', { name: 'Insert' }));
    expect(text()).toBe('9a\n10b');
  });
});

it('changes lines and bookmarks with commands', async () => {
  write('b\na');
  app.commands['lines.sortAscending'].run();
  expect(text()).toBe('a\nb');
  await press('F2', 'F2', ctrl);
  expect(bookmarkedLines(app.workspace.active.state)).toEqual([1]);
});

it('zooms within limits', async () => {
  const size = () => app.settings.values.fontSize;
  await press('+', 'NumpadAdd', ctrl);
  expect(size()).toBe(15);
  await press('0', 'Digit0', ctrl);
  expect(size()).toBe(14);
  await fireEvent.wheel(editor(), { deltaY: 100, ctrlKey: true });
  expect(size()).toBe(13);
  app.settings.set('fontSize', 6);
  await press('-', 'Minus', ctrl);
  expect(size()).toBe(6);
});

it('chooses a language from the status bar', async () => {
  await fireEvent.click(screen.getByRole('button', { name: /Language: Normal text/ }));
  const group = await screen.findByRole('menuitem', { name: 'P' });
  await fireEvent.click(group);
  await fireEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'Python' }));
  expect(await screen.findByRole('button', { name: /Language: Python/ })).toBeInTheDocument();
});

describe('settings', () => {
  beforeEach(async () => {
    app.commands['app.settings'].run();
    await screen.findByRole('dialog', { name: 'Settings' });
  });

  it('apply at once', async () => {
    await fireEvent.click(screen.getByRole('radio', { name: 'Dark' }));
    expect(app.settings.values.theme).toBe('dark');
    await fireEvent.click(screen.getByRole('checkbox', { name: 'Wrap lines' }));
    expect(app.settings.values.wrap).toBe(true);
    await fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it.runIf(isLinux)('offer the way of drawing on Linux', async () => {
    await fireEvent.click(screen.getByRole('radio', { name: 'Safe' }));
    expect(app.settings.values.graphics).toBe('safe');
    expect(screen.getByText(/after a restart of the program/)).toBeInTheDocument();
  });

  it.skipIf(isLinux)('do not offer the way of drawing elsewhere', () => {
    expect(screen.queryByRole('radiogroup', { name: 'Drawing' })).toBeNull();
  });

  it('change shortcuts by pressing them', async () => {
    await fireEvent.click(screen.getByRole('radio', { name: 'Shortcuts' }));
    const change = () => screen.getByRole('button', { name: /^New: / });
    await fireEvent.click(change());
    await fireEvent.keyDown(change(), { key: 'o', code: 'KeyO', ctrlKey: true });
    expect(screen.getByRole('status')).toHaveTextContent('Open');
    expect(app.commands['file.new'].shortcut).toBe('Mod+N');
    await fireEvent.keyDown(change(), { key: 'm', code: 'KeyM', ctrlKey: true });
    expect(app.commands['file.new'].shortcut).toBe('Mod+M');
    await fireEvent.click(screen.getByRole('button', { name: 'Reset all shortcuts' }));
    expect(app.commands['file.new'].shortcut).toBe('Mod+N');
  });
});

it('offers recent files in the menu', async () => {
  app.settings.addRecent('/dir/old.txt');
  await fireEvent.pointerDown(screen.getByText('File'));
  await fireEvent.click(await screen.findByRole('menuitem', { name: 'Recent files' }));
  expect(await screen.findByRole('menuitem', { name: '/dir/old.txt' })).toBeInTheDocument();
});

describe('two panes', () => {
  const editors = () => screen.getAllByRole('textbox', { name: 'Editor' });

  it('show documents side by side and follow the focus', async () => {
    write('first');
    app.commands['view.splitRight'].run();
    await tick();
    expect(editors()).toHaveLength(2);
    expect(editors()[1]).toHaveFocus();
    app.workspace.create();
    await tick();
    expect(editors().map((editor) => editor.textContent)).toEqual(['first', '']);
    editors()[0]!.focus();
    await tick();
    expect(app.workspace.active.title).toBe('new 1');
    write('changed');
    await tick();
    expect(editors()[0]).toHaveTextContent('changed');
  });

  it('can be resized from the keyboard', async () => {
    app.commands['view.splitRight'].run();
    await tick();
    const divider = screen.getByRole('separator', { name: 'Border between the panes' });
    await fireEvent.keyDown(divider, { key: 'ArrowRight' });
    expect(divider).toHaveAttribute('aria-valuenow', '55');
    for (let i = 0; i < 20; i++) await fireEvent.keyDown(divider, { key: 'ArrowLeft' });
    expect(divider).toHaveAttribute('aria-valuenow', '15');
  });

  it('can be switched and closed from the keyboard', async () => {
    app.commands['view.splitDown'].run();
    await tick();
    await press('F8', 'F8');
    expect(editors()[0]).toHaveFocus();
    app.commands['view.closeSplit'].run();
    await tick();
    expect(editors()).toHaveLength(1);
    expect(editor()).toHaveFocus();
  });
});

it('searches files from the panel', async () => {
  const search = vi.fn(async () => ({ files: 0, complete: true }));
  app.search.files = { search, cancel: async () => {} };
  await press('f', 'KeyF', { ...ctrl, shiftKey: true });
  await fireEvent.input(screen.getByRole('textbox', { name: 'Find' }), { target: { value: 'x' } });
  await fireEvent.input(screen.getByRole('textbox', { name: 'Folder' }), {
    target: { value: '/p' },
  });
  await fireEvent.input(screen.getByRole('textbox', { name: /Files/ }), {
    target: { value: '*.md' },
  });
  await fireEvent.click(screen.getByRole('button', { name: 'Find in files' }));
  expect(search).toHaveBeenCalledWith(
    expect.objectContaining({ folder: '/p', mask: '*.md', search: 'x' }),
    expect.any(Function),
  );
});
