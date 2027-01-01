import { undo } from '@codemirror/commands';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as bookmarks from '../editor/bookmarks';
import type { Fingerprint } from '../files';
import { Document } from '../workspace/document.svelte';
import { Workspace, type WorkspaceServices } from '../workspace/workspace.svelte';
import type { RestoredTab, SessionManifest } from './backend';
import { restoreDocuments } from './restore';
import { SessionWriter } from './writer';

const print = (name: string) => name as unknown as Fingerprint;
const format = { encoding: 'UTF-8', bom: false, eol: 'lf' } as const;
const services = {
  openFile: async (path: string) => ({
    text: `text of ${path}`,
    format,
    mixedEol: false,
    readOnly: false,
    fingerprint: print('f0'),
  }),
  saveFile: async () => print('f1'),
} as unknown as WorkspaceServices;

const writeTab =
  vi.fn<
    (id: string, rev: number, text: string, keep: boolean, history: string | null) => Promise<void>
  >();
const commit = vi.fn<(session: SessionManifest) => Promise<void>>();
let workspace: Workspace;
let writer: SessionWriter;

beforeEach(() => {
  writeTab.mockReset().mockResolvedValue();
  commit.mockReset().mockResolvedValue();
  workspace = new Workspace(services);
  writer = new SessionWriter(workspace, { writeTab, commit }, 10);
});

function type(document: Document, insert: string) {
  const from = document.state.doc.length;
  document.state = document.state.update({ changes: { from, insert } }).state;
}
function undoIn(document: Document) {
  undo({ state: document.state, dispatch: (tr) => (document.state = tr.state) });
}
const manifest = () => commit.mock.lastCall![0];

describe('SessionWriter', () => {
  it('stores unsaved text before the manifest that refers to it', async () => {
    type(workspace.active, 'draft');
    await writer.save();
    const { id } = workspace.active;
    expect(writeTab).toHaveBeenCalledWith(id, 11, 'draft', true, expect.any(String));
    expect(writeTab.mock.invocationCallOrder[0]).toBeLessThan(commit.mock.invocationCallOrder[0]!);
    expect(manifest()).toMatchObject({
      version: 1,
      active: id,
      tabs: [{ id, path: null, untitledNumber: 1, backup: 11, history: 11 }],
    });
  });

  it('writes nothing when nothing changed', async () => {
    type(workspace.active, 'draft');
    await writer.save();
    await writer.save();
    expect(writeTab).toHaveBeenCalledOnce();
    expect(commit).toHaveBeenCalledOnce();
  });

  it('rewrites only the changed tab', async () => {
    type(workspace.active, 'one');
    const second = workspace.create();
    type(second, 'two');
    await writer.save();
    type(second, '!');
    await writer.save();
    expect(writeTab.mock.calls.map((call) => call[2])).toEqual(['one', 'two', 'two!']);
    expect(manifest().tabs.map((tab) => tab.backup)).toEqual([11, 13]);
  });

  it('keeps no text for tabs that match their file', async () => {
    await workspace.open('/a');
    await writer.save();
    expect(writeTab).not.toHaveBeenCalled();
    expect(manifest().tabs[0]).toMatchObject({
      path: '/a',
      backup: null,
      history: null,
      format,
      fingerprint: 'f0',
    });
  });

  it('keeps the undo history after saving the file', async () => {
    await workspace.open('/a');
    type(workspace.active, '!');
    await writer.save();
    await workspace.save(workspace.active);
    await writer.save();
    expect(writeTab.mock.lastCall!.slice(1, 4)).toEqual([12, 'text of /a!', false]);
    expect(manifest().tabs[0]).toMatchObject({ backup: null, history: 12, fingerprint: 'f1' });
  });

  it('retries after a failed write', async () => {
    type(workspace.active, 'draft');
    writeTab.mockRejectedValueOnce('disk full');
    await expect(writer.save()).rejects.toBe('disk full');
    expect(commit).not.toHaveBeenCalled();
    await writer.save();
    expect(manifest().tabs[0]!.backup).toBe(12);
  });

  it('forgets everything when sessions are switched off', async () => {
    type(workspace.active, 'draft');
    await writer.save();
    await writer.clear();
    await writer.clear();
    const empty = { version: 1, active: null, tabs: [] };
    // The backend keeps the previous manifest, so one commit would leave the texts on disk.
    expect(commit.mock.calls.slice(1)).toEqual([[empty], [empty]]);
    await writer.save();
    expect(writeTab).toHaveBeenCalledTimes(2);
  });

  it('writes the text of a reopened tab again, since its copy is gone', async () => {
    const document = workspace.active;
    type(document, 'draft');
    await writer.save();
    workspace.documents = [workspace.create()];
    await writer.save();
    workspace.documents = [document];
    await writer.save();
    expect(writeTab.mock.calls.map((call) => [call[1], call[2]])).toEqual([
      [11, 'draft'],
      [12, 'draft'],
    ]);
  });

  it('stores a consistent snapshot when typing continues', async () => {
    const document = workspace.active;
    type(document, 'a');
    writeTab.mockImplementationOnce(async () => type(document, 'b'));
    await writer.save();
    await writer.save();
    expect(writeTab.mock.calls.map((call) => call[2])).toEqual(['a', 'ab']);
  });
});

describe('restoreDocuments', () => {
  const tab = (extra: Partial<RestoredTab> = {}): RestoredTab => ({
    id: 'x',
    path: '/a.txt',
    untitledNumber: null,
    text: 'mine',
    dirty: true,
    savedText: 'disk',
    savedFormat: format,
    disk: 'unchanged',
    format,
    fingerprint: print('f0'),
    readOnly: false,
    mixedEol: false,
    history: null,
    selection: null,
    top: 0,
    view: null,
    ...extra,
  });
  const restoreOne = (extra?: Partial<RestoredTab>) => restoreDocuments([tab(extra)])[0]!;

  it('returns a clean tab as clean', () => {
    const document = restoreOne({ dirty: false, savedText: null });
    expect([document.id, document.title, document.dirty]).toEqual(['x', 'a.txt', false]);
  });

  it('returns unsaved text as unsaved until it matches the file again', () => {
    const document = restoreOne();
    expect(document.state.doc.toString()).toBe('mine');
    expect(document.dirty).toBe(true);
    const changes = { from: 0, to: 4, insert: 'disk' };
    document.state = document.state.update({ changes }).state;
    expect(document.dirty).toBe(false);
  });

  it('remembers a changed format', async () => {
    await workspace.open('/a');
    const changed = { ...format, eol: 'crlf' } as const;
    workspace.active.format = changed;
    await writer.save();
    expect(manifest().tabs[0]).toMatchObject({ format: changed, savedFormat: format });

    const document = restoreOne({ text: 'disk', format: changed });
    expect(document.dirty).toBe(true);
    document.format = { ...format };
    expect(document.dirty).toBe(false);
  });

  it('stays unsaved when the content of the file is unknown', () => {
    const document = restoreOne({ text: '', savedText: null, disk: 'missing' });
    expect(document.dirty).toBe(true);
  });

  it('round-trips cursor and undo history through the writer', async () => {
    await workspace.open('/a');
    type(workspace.active, '!');
    const { state } = workspace.active;
    workspace.active.state = state.update({ selection: { anchor: 2, head: 4 } }).state;
    await writer.save();
    const [, , text, , history] = writeTab.mock.lastCall!;
    const { selection } = manifest().tabs[0]!;

    const document = restoreOne({ text, history, selection, savedText: 'text of /a' });
    expect(document.state.selection.main).toMatchObject({ anchor: 2, head: 4 });
    undoIn(document);
    expect(document.state.doc.toString()).toBe('text of /a');
    expect(document.dirty).toBe(false);
  });

  it('remembers language, pin and bookmarks', async () => {
    await workspace.open('/a');
    const document = workspace.active;
    document.language = 'Python';
    document.pinned = true;
    document.dispatch(bookmarks.restore(document.state, [0]));
    await writer.save();
    const { view } = manifest().tabs[0]!;
    const restored = restoreOne({ view });
    expect([restored.language, restored.pinned]).toEqual(['Python', true]);
    expect(bookmarks.positions(restored.state)).toEqual([0]);
    expect(restoreOne({ view: { language: 5, bookmarks: 'x' } }).language).toBeNull();
  });

  it('ignores damaged history and selection but keeps the text', () => {
    for (const extra of [
      { history: '{"done":5}' },
      { history: 'junk' },
      { selection: { main: 9 } },
    ]) {
      const document = restoreOne(extra);
      expect(document.state.doc.toString()).toBe('mine');
      type(document, '!');
      undoIn(document);
      expect(document.state.doc.toString()).toBe('mine');
    }
  });

  it('numbers recovered texts without a name', () => {
    const named = tab({ id: 'a', path: null, untitledNumber: 1 });
    const unnamed = tab({ id: 'b', path: null });
    expect(restoreDocuments([unnamed, named]).map((d) => d.title)).toEqual(['new 2', 'new 1']);
  });

  it('feeds the workspace, which reactivates the right tab', () => {
    const documents = restoreDocuments([tab(), tab({ id: 'y', path: '/b' })]);
    const restored = new Workspace(services, documents, 'y');
    expect(restored.active.title).toBe('b');
    expect(new Workspace(services, documents, 'gone').active.title).toBe('a.txt');
    expect(new Workspace(services, [], null).active.title).toBe('new 1');
  });
});
