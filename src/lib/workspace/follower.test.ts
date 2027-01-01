import { undo } from '@codemirror/commands';
import { beforeEach, expect, it, vi } from 'vitest';
import type { Appended, OpenedFile, TailPosition } from '../files';
import type { Document } from './document.svelte';
import { Follower } from './follower';
import { Workspace, type WorkspaceServices } from './workspace.svelte';

const at = (n: number) => n as unknown as TailPosition;
const readTail =
  vi.fn<(path: string, encoding: string, position: TailPosition | null) => Promise<Appended>>();
const confirmDiscard = vi.fn(async () => false);
let workspace: Workspace;
let follower: Follower;
let document: Document;

beforeEach(async () => {
  readTail.mockReset().mockResolvedValue({ text: 'a\n', position: at(1), restarted: true });
  const openFile = async (): Promise<OpenedFile> => ({
    text: 'a\n',
    format: { encoding: 'UTF-8', bom: false, eol: 'lf' },
    mixedEol: false,
    readOnly: false,
    fingerprint: null as never,
  });
  workspace = new Workspace({
    openFile,
    confirmDiscard,
    report: vi.fn(),
  } as unknown as WorkspaceServices);
  await workspace.open('/log');
  document = workspace.active;
  follower = new Follower(workspace, readTail);
});
const text = () => document.state.doc.toString();

it('appends new lines, keeps the tab saved and read-only', async () => {
  await follower.start(document);
  expect(document.state.readOnly).toBe(true);
  readTail.mockResolvedValueOnce({ text: 'b\n', position: at(2), restarted: false });
  await follower.poll();
  expect(readTail).toHaveBeenLastCalledWith('/log', 'UTF-8', at(1));
  expect([text(), document.dirty, document.following]).toEqual(['a\nb\n', false, true]);
  expect(document.state.selection.main.head).toBe(4);
  undo({ state: document.state, dispatch: () => expect.fail('must not be undoable') });
});

it('stays where the user scrolled to', async () => {
  await follower.start(document);
  document.dispatch({ selection: { anchor: 0 } });
  readTail.mockResolvedValueOnce({ text: 'b\n', position: at(2), restarted: false });
  await follower.poll();
  expect(document.state.selection.main.head).toBe(0);
});

it('starts over when the file was truncated', async () => {
  await follower.start(document);
  readTail.mockResolvedValueOnce({ text: 'new\n', position: at(9), restarted: true });
  await follower.poll();
  expect(text()).toBe('new\n');
});

it('does not drop unsaved text without asking', async () => {
  document.dispatch({ changes: { from: 0, insert: '!' } });
  await follower.start(document);
  expect([document.following, text()]).toEqual([false, '!a\n']);
});

it('can be stopped, which makes the text editable again', async () => {
  await follower.start(document);
  await follower.stop(document);
  expect([document.following, document.state.readOnly]).toEqual([false, false]);
  readTail.mockClear();
  await follower.poll();
  expect(readTail).not.toHaveBeenCalled();
});
