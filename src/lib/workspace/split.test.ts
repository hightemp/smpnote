import { beforeEach, expect, it } from 'vitest';
import { Document } from './document.svelte';
import { Split } from './split.svelte';
import { Workspace, type WorkspaceServices } from './workspace.svelte';

let workspace: Workspace;
let split: Split;
let a: Document;
let b: Document;

beforeEach(() => {
  [a, b] = [Document.untitled(1, ''), Document.untitled(2, '')];
  workspace = new Workspace({} as WorkspaceServices, [a, b]);
  split = new Split(workspace);
});
const shown = () => split.panes.map((pane) => split.documentIn(pane));

it('starts with one pane and shows the same document twice after splitting', () => {
  expect(shown()).toEqual([a]);
  split.open('row');
  expect(shown()).toEqual([a, a]);
  expect(split.focused).toBe(1);
});

it('switches documents only in the pane in use', () => {
  split.open('row');
  workspace.activate(b);
  expect(shown()).toEqual([a, b]);
  split.focus(0);
  expect(workspace.active).toBe(a);
  expect(shown()).toEqual([a, b]);
});

it('keeps the document in use when a pane is closed', () => {
  split.open('column');
  workspace.activate(b);
  split.close();
  expect(shown()).toEqual([b]);
  expect(split.focused).toBe(0);
});

it('never shows a closed tab', async () => {
  split.open('row');
  workspace.activate(b);
  await workspace.close(a);
  expect(shown()).toEqual([b, b]);
});

it('only turns an existing split', () => {
  split.open('row');
  workspace.activate(b);
  split.open('column');
  expect(shown()).toEqual([a, b]);
  expect(split.direction).toBe('column');
});
