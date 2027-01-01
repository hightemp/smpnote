import { beforeEach, expect, it, vi } from 'vitest';
import { Document } from '../workspace/document.svelte';
import { Workspace, type WorkspaceServices } from '../workspace/workspace.svelte';
import type { FileMatches, SearchFiles } from './files';
import { Search } from './search.svelte';

const match = (path: string): FileMatches => ({
  path,
  count: 1,
  lines: [{ number: 2, from: 4, text: 'the word', matches: [[4, 8]] }],
});
const searchFiles = vi.fn<SearchFiles>();
const cancel = vi.fn(async () => {});
let workspace: Workspace;
let search: Search;

beforeEach(() => {
  searchFiles.mockReset();
  cancel.mockClear();
  const openFile = async () => ({
    text: 'one\nthe word',
    format: { encoding: 'UTF-8', bom: false, eol: 'lf' },
    mixedEol: false,
    readOnly: false,
    fingerprint: null,
  });
  workspace = new Workspace({ openFile } as unknown as WorkspaceServices);
  search = new Search(workspace, { search: searchFiles, cancel });
  search.set({ search: 'word' });
  search.folder = '/project';
});

it('shows files as they are found, sorted by path', async () => {
  let finish = () => {};
  searchFiles.mockImplementation(async (_request, found) => {
    found(match('/project/b'));
    found(match('/project/a'));
    await new Promise<void>((resolve) => (finish = resolve));
    return { files: 7, complete: true };
  });
  const done = search.findInFiles();
  expect(search.searching).toBe(true);
  expect(search.results!.groups.map(({ path }) => path)).toEqual(['/project/a', '/project/b']);
  expect(search.results!.total).toBe(2);
  finish();
  await done;
  expect(search.searching).toBe(false);
  expect(search.results!.complete).toBe(true);
});

it('sends the query as the panel shows it', async () => {
  searchFiles.mockResolvedValue({ files: 0, complete: true });
  search.set({ search: 'a\\tb', mode: 'extended', wholeWord: true });
  search.mask = '*.ts';
  await search.findInFiles();
  expect(searchFiles.mock.lastCall![0]).toEqual({
    folder: '/project',
    mask: '*.ts',
    search: 'a\tb',
    regexp: false,
    caseSensitive: false,
    wholeWord: true,
    allFiles: false,
  });
});

it('opens the file of a result and selects the match', async () => {
  searchFiles.mockImplementation(async (_request, found) => {
    found(match('/project/a'));
    return { files: 1, complete: true };
  });
  await search.findInFiles();
  const group = search.results!.groups[0]!;
  await search.goTo(group, group.lines[0]!);
  expect(workspace.active.path).toBe('/project/a');
  expect(workspace.active.state.selection.main).toMatchObject({ from: 8, to: 12 });
});

it('ignores late results of a cancelled search', async () => {
  let late: (matches: FileMatches) => void = () => {};
  searchFiles.mockImplementationOnce(async (_request, found) => {
    late = found;
    await cancel.mock.results[0]?.value;
    return { files: 0, complete: false };
  });
  const first = search.findInFiles();
  search.cancel();
  expect(cancel).toHaveBeenCalled();
  late(match('/project/a'));
  await first;
  expect(search.results!.groups).toEqual([]);
});

it('explains why a search failed', async () => {
  searchFiles.mockRejectedValue('no such folder');
  await search.findInFiles();
  expect(search.failure).toBe('no such folder');
  expect(search.searching).toBe(false);
});

it('suggests the folder of the current file', () => {
  const document = Document.untitled(1, '');
  document.path = '/home/me/a.txt';
  workspace.documents = [document];
  workspace.activate(document);
  search.folder = '';
  search.show();
  expect(search.folder).toBe('/home/me');
});
