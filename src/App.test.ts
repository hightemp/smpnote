import { EditorView } from '@codemirror/view';
import { clearMocks, mockIPC } from '@tauri-apps/api/mocks';
import { fireEvent, render, screen } from '@testing-library/svelte';
import { tick } from 'svelte';
import { afterEach, expect, it, vi } from 'vitest';
import App from './App.svelte';
import { createApp } from './lib/app';
import { Settings } from './lib/settings/settings.svelte';

afterEach(clearMocks);

const clipboard = { read: vi.fn(async () => 'pasted'), write: vi.fn(async () => {}) };
const frame = {
  maximized: false,
  focused: true,
  minimize: vi.fn(),
  toggleMaximize: vi.fn(),
  close: vi.fn(),
};

function open() {
  const app = createApp({ settings: new Settings({}, vi.fn()), frame, clipboard });
  render(App, { app });
  return app;
}

const editor = () => screen.getByRole('textbox', { name: 'Editor' });
const tabs = () => screen.getAllByRole('tab').map((tab) => tab.textContent?.trim());

it('opens with a focused, editable text area', () => {
  open();
  expect(editor()).toHaveAttribute('contenteditable', 'true');
  expect(editor()).toHaveFocus();
});

it('creates, switches and closes tabs', async () => {
  open();
  await fireEvent.click(screen.getByRole('button', { name: 'New tab' }));
  expect(tabs()).toEqual(['new 1', 'new 2']);
  expect(screen.getByRole('tab', { selected: true })).toHaveTextContent('new 2');
  await fireEvent.click(screen.getByRole('tab', { name: 'new 1' }));
  expect(screen.getByRole('tab', { selected: true })).toHaveTextContent('new 1');
  await fireEvent.click(screen.getByLabelText('Close new 1'));
  expect(tabs()).toEqual(['new 2']);
});

it('opens a file with a shortcut', async () => {
  mockIPC((command) => {
    if (command === 'plugin:dialog|open') return ['/dir/a.txt'];
    if (command === 'open_file')
      return { text: 'hello', format: { encoding: 'UTF-8', bom: false, eol: 'lf' } };
  });
  open();
  await fireEvent.keyDown(editor(), { key: 'o', code: 'KeyO', ctrlKey: true });
  expect(await screen.findByRole('tab', { name: 'a.txt' })).toBeInTheDocument();
  expect(editor()).toHaveTextContent('hello');
});

it('keeps the same editor element while typing', async () => {
  open();
  const before = editor();
  EditorView.findFromDOM(before)!.dispatch({ changes: { from: 0, insert: 'typed' } });
  await tick();
  expect(editor()).toBe(before);
  expect(screen.getByRole('tab')).toHaveAccessibleName(/unsaved/);
});

it('offers every command of the title bar', async () => {
  const app = open();
  await fireEvent.click(screen.getByRole('button', { name: 'Maximize' }));
  await fireEvent.click(screen.getByRole('button', { name: 'Close window' }));
  expect(frame.toggleMaximize).toHaveBeenCalledOnce();
  expect(frame.close).toHaveBeenCalledOnce();
  app.commands['view.systemTitleBar'].run();
  await tick();
  expect(screen.queryByRole('button', { name: 'Maximize' })).toBeNull();
  expect(screen.getByRole('menubar')).toBeInTheDocument();
});

it('pastes from the context menu of the editor and returns the focus', async () => {
  open();
  await fireEvent.contextMenu(editor());
  await fireEvent.click(await screen.findByRole('menuitem', { name: /Paste/ }));
  await vi.waitFor(() => expect(editor()).toHaveTextContent('pasted'));
  expect(editor()).toHaveFocus();
});

it('closes a tab with the middle button and opens its menu with the right one', async () => {
  open();
  await fireEvent.click(screen.getByRole('button', { name: 'New tab' }));
  const first = screen.getByRole('tab', { name: 'new 1' });
  await fireEvent.contextMenu(first);
  expect(first).toHaveAttribute('aria-selected', 'true');
  expect(await screen.findByRole('menuitem', { name: /Save as/ })).toBeInTheDocument();
  await fireEvent(first, new MouseEvent('auxclick', { bubbles: true, button: 1 }));
  expect(tabs()).toEqual(['new 2']);
});

it('closes the focused tab with Delete', async () => {
  open();
  await fireEvent.click(screen.getByRole('button', { name: 'New tab' }));
  const tab = screen.getByRole('tab', { selected: true });
  tab.focus();
  await fireEvent.keyDown(tab, { key: 'Delete' });
  expect(tabs()).toEqual(['new 1']);
});
