import { EditorSelection } from '@codemirror/state';
import { fireEvent, render, screen } from '@testing-library/svelte';
import { expect, it, vi } from 'vitest';
import MenuHost from '../menu/MenuHost.svelte';
import { Menus } from '../menu/menus.svelte';
import { Document } from '../workspace/document.svelte';
import { Workspace, type WorkspaceServices } from '../workspace/workspace.svelte';
import StatusBar from './StatusBar.svelte';

function open(text: string) {
  const document = Document.untitled(1, text);
  const workspace = new Workspace({} as WorkspaceServices, [document]);
  const menus = new Menus(vi.fn());
  render(StatusBar, { workspace, menus });
  render(MenuHost, { menus });
  return document;
}

it('shows the cursor position and the size of the selection', async () => {
  const document = open('ab\n\tcd😀');
  expect(screen.getByText('Ln 1, Col 1')).toBeInTheDocument();
  const selection = EditorSelection.range(0, document.state.doc.length);
  document.state = document.state.update({ selection }).state;
  expect(await screen.findByText('Ln 2, Col 5')).toBeInTheDocument();
  expect(screen.getByText('7 characters selected')).toBeInTheDocument();
});

it('changes line breaks and encoding', async () => {
  const document = open('text');
  await fireEvent.click(screen.getByRole('button', { name: /Line breaks/ }));
  await fireEvent.click(await screen.findByRole('menuitemcheckbox', { name: /CRLF/ }));
  expect(document.format.eol).toBe('crlf');
  await fireEvent.click(screen.getByRole('button', { name: /Encoding/ }));
  await fireEvent.click(await screen.findByRole('menuitemcheckbox', { name: 'UTF-8 with BOM' }));
  expect(document.format).toMatchObject({ encoding: 'UTF-8', bom: true });
  expect(await screen.findByRole('button', { name: 'Encoding: UTF-8 with BOM' })).toBeVisible();
});
