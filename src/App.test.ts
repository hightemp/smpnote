import { EditorView } from '@codemirror/view';
import { clearMocks, mockIPC } from '@tauri-apps/api/mocks';
import { fireEvent, render, screen } from '@testing-library/svelte';
import { tick } from 'svelte';
import { afterEach, expect, it } from 'vitest';
import App from './App.svelte';
import { Dialogs } from './lib/dialog/dialogs.svelte';
import { createServices } from './lib/workspace/services';
import { Workspace } from './lib/workspace/workspace.svelte';

afterEach(clearMocks);

function open() {
  const dialogs = new Dialogs();
  render(App, { dialogs, workspace: new Workspace(createServices(dialogs)) });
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
  await fireEvent.click(screen.getByRole('button', { name: 'Close new 1' }));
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
