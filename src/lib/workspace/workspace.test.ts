import { undo } from '@codemirror/commands';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FileError, type Fingerprint, type OpenedFile } from '../files';
import type { Document } from './document.svelte';
import { Workspace, type WorkspaceServices } from './workspace.svelte';

const print = (name: string) => name as unknown as Fingerprint;
const file = (text: string, extra: Partial<OpenedFile> = {}): OpenedFile => ({
  text,
  format: { encoding: 'UTF-8', bom: false, eol: 'lf' },
  mixedEol: false,
  readOnly: false,
  fingerprint: print('f0'),
  ...extra,
});

let services: { [K in keyof WorkspaceServices]: ReturnType<typeof vi.fn<WorkspaceServices[K]>> };
let workspace: Workspace;

beforeEach(() => {
  services = {
    openFile: vi.fn<WorkspaceServices['openFile']>(async (path) => file(`text of ${path}`)),
    saveFile: vi.fn<WorkspaceServices['saveFile']>(async () => print('f1')),
    pickOpen: vi.fn<WorkspaceServices['pickOpen']>(async () => []),
    pickSave: vi.fn<WorkspaceServices['pickSave']>(async () => null),
    confirmClose: vi.fn<WorkspaceServices['confirmClose']>(async () => 'cancel'),
    confirmOverwrite: vi.fn<WorkspaceServices['confirmOverwrite']>(async () => false),
    confirmDiscard: vi.fn<WorkspaceServices['confirmDiscard']>(async () => false),
    confirmLarge: vi.fn<WorkspaceServices['confirmLarge']>(async () => false),
    report: vi.fn<WorkspaceServices['report']>(),
  };
  workspace = new Workspace(services);
});

function type(document: Document, text: string) {
  document.state = document.state.update({
    changes: { from: document.state.doc.length, insert: text },
  }).state;
}
const titles = () => workspace.documents.map((d) => d.title);
const ids = () => workspace.documents.map((d) => d.id);

async function opened(path: string): Promise<Document> {
  await workspace.open(path);
  return workspace.active;
}

describe('tabs', () => {
  it('starts with one empty untitled document', () => {
    expect(titles()).toEqual(['new 1']);
    expect(workspace.active.dirty).toBe(false);
  });

  it('gives a new tab the lowest free number', async () => {
    const first = workspace.active;
    workspace.create();
    workspace.create();
    await workspace.close(first);
    workspace.create();
    expect(titles()).toEqual(['new 2', 'new 3', 'new 1']);
  });

  it('activates a neighbour when the active tab is closed', async () => {
    const [a, b, c] = [workspace.active, workspace.create(), workspace.create()];
    workspace.activate(b);
    await workspace.close(b);
    expect(workspace.active).toBe(c);
    await workspace.close(c);
    expect(workspace.active).toBe(a);
  });

  it('keeps the active tab when another one is closed', async () => {
    const first = workspace.active;
    const second = workspace.create();
    await workspace.close(first);
    expect(workspace.active).toBe(second);
  });

  it('never ends up without tabs', async () => {
    const only = workspace.active;
    await workspace.close(only);
    expect(titles()).toEqual(['new 1']);
    expect(workspace.active).not.toBe(only);
  });

  it('moves tabs', () => {
    const [a, b, c] = [workspace.active, workspace.create(), workspace.create()];
    workspace.move(a, 2);
    expect(ids()).toEqual([b.id, c.id, a.id]);
  });

  it('cycles through tabs in both directions', () => {
    const [a, b] = [workspace.active, workspace.create()];
    workspace.cycle(1);
    expect(workspace.active).toBe(a);
    workspace.cycle(-1);
    expect(workspace.active).toBe(b);
  });
});

describe('unsaved mark', () => {
  it('appears on edit and disappears when the edit is undone', async () => {
    const document = await opened('/a.txt');
    type(document, '!');
    expect(document.dirty).toBe(true);
    undo({ state: document.state, dispatch: (tr) => (document.state = tr.state) });
    expect(document.dirty).toBe(false);
  });
});

describe('file format', () => {
  it('counts as an unsaved change until it is changed back', async () => {
    const document = await opened('/a');
    const original = document.format;
    document.format = { ...original, eol: 'crlf' };
    expect(document.dirty).toBe(true);
    document.format = { ...original };
    expect(document.dirty).toBe(false);
    document.format = { ...original, encoding: 'KOI8-R' };
    await workspace.save(document);
    expect(document.dirty).toBe(false);
  });

  it('does not make an empty untitled document unsaved', () => {
    workspace.active.format = { ...workspace.active.format, encoding: 'KOI8-R' };
    expect(workspace.active.dirty).toBe(false);
  });
});

describe('open', () => {
  it('replaces an untouched untitled tab', async () => {
    await workspace.open('/dir/a.txt');
    expect(titles()).toEqual(['a.txt']);
    expect(workspace.active.state.doc.toString()).toBe('text of /dir/a.txt');
    expect(workspace.active.dirty).toBe(false);
  });

  it('keeps an untitled tab that has text', async () => {
    type(workspace.active, 'draft');
    await workspace.open('C:\\dir\\a.txt');
    expect(titles()).toEqual(['new 1', 'a.txt']);
  });

  it('activates a file that is already open', async () => {
    await Promise.all([workspace.open('/a'), workspace.open('/a')]);
    const document = workspace.active;
    workspace.create();
    await workspace.open('/a');
    expect(workspace.active).toBe(document);
    expect(titles()).toEqual(['a', 'new 1']);
  });

  it('opens every picked file', async () => {
    services.pickOpen.mockResolvedValue(['/a', '/b']);
    await workspace.openPicked();
    expect(titles()).toEqual(['a', 'b']);
  });

  it('reports failures and leaves the tabs alone', async () => {
    const error = new FileError({ kind: 'notFound' });
    services.openFile.mockRejectedValue(error);
    await workspace.open('/gone');
    expect(titles()).toEqual(['new 1']);
    expect(services.report).toHaveBeenCalledWith(error, '/gone');
  });
});

describe('save', () => {
  it('writes text in the original format and clears the mark', async () => {
    const format = { encoding: 'KOI8-R', bom: false, eol: 'crlf' as const };
    services.openFile.mockResolvedValue(file('a\n', { format }));
    const document = await opened('/a');
    type(document, 'b');
    expect(await workspace.save(document)).toBe(true);
    expect(services.saveFile).toHaveBeenCalledWith('/a', 'a\nb', format, 'f0');
    expect(document.dirty).toBe(false);
  });

  it('stays unsaved when text was typed while saving', async () => {
    const document = await opened('/a');
    type(document, '1');
    services.saveFile.mockImplementation(async () => {
      type(document, '2');
      return print('f1');
    });
    await workspace.save(document);
    expect(document.dirty).toBe(true);
  });

  it('runs saves of one document one after another', async () => {
    const document = await opened('/a');
    type(document, '1');
    await Promise.all([workspace.save(document), workspace.save(document)]);
    expect(services.saveFile.mock.calls.map((call) => call[3])).toEqual(['f0', 'f1']);
  });

  it('asks where to put an untitled document', async () => {
    const document = workspace.active;
    type(document, 'text');
    expect(await workspace.save(document)).toBe(false);
    expect(document.dirty).toBe(true);

    services.pickSave.mockResolvedValue('/dir/b.txt');
    expect(await workspace.save(document)).toBe(true);
    expect(document.title).toBe('b.txt');
    expect(document.dirty).toBe(false);
  });

  it('refuses to save over a file open in another tab', async () => {
    await workspace.open('/a');
    const document = workspace.create();
    services.pickSave.mockResolvedValue('/a');
    expect(await workspace.saveAs(document)).toBe(false);
    expect(services.saveFile).not.toHaveBeenCalled();
    expect(services.report).toHaveBeenCalled();
  });

  it('overwrites foreign changes only after confirmation', async () => {
    const document = await opened('/a');
    type(document, '!');
    services.saveFile.mockRejectedValueOnce(new FileError({ kind: 'changedOnDisk' }));
    expect(await workspace.save(document)).toBe(false);
    expect(document.dirty).toBe(true);

    services.saveFile.mockRejectedValueOnce(new FileError({ kind: 'changedOnDisk' }));
    services.confirmOverwrite.mockResolvedValue(true);
    expect(await workspace.save(document)).toBe(true);
    expect(services.saveFile).toHaveBeenLastCalledWith(
      '/a',
      expect.any(String),
      document.format,
      null,
    );
  });

  it('reports failures and keeps the mark', async () => {
    const document = await opened('/a');
    type(document, '!');
    const error = new FileError({ kind: 'permissionDenied' });
    services.saveFile.mockRejectedValue(error);
    expect(await workspace.save(document)).toBe(false);
    expect(document.dirty).toBe(true);
    expect(services.report).toHaveBeenCalledWith(error, '/a');
  });

  it('never writes a document that could be corrupted', async () => {
    services.openFile.mockResolvedValue(file('\0', { readOnly: true }));
    const document = await opened('/bin');
    expect(document.state.readOnly).toBe(true);
    services.pickSave.mockResolvedValue('/copy');
    expect(await workspace.save(document)).toBe(false);
    expect(await workspace.saveAs(document)).toBe(false);
    expect(services.saveFile).not.toHaveBeenCalled();
  });

  it('saves all changed documents and stops when cancelled', async () => {
    const a = await opened('/a');
    await workspace.open('/clean');
    const draft = workspace.create();
    type(draft, '!');
    const b = await opened('/b');
    for (const document of [a, b]) type(document, '!');
    expect(await workspace.saveAll()).toBe(false);
    expect([a.dirty, draft.dirty, b.dirty]).toEqual([false, true, true]);
    services.pickSave.mockResolvedValue('/draft');
    expect(await workspace.saveAll()).toBe(true);
    expect(services.saveFile.mock.calls.map((call) => call[0])).toEqual(['/a', '/draft', '/b']);
  });
});

describe('closing a changed tab', () => {
  let document: Document;
  beforeEach(async () => {
    document = await opened('/a');
    type(document, '!');
  });
  const isOpen = () => workspace.documents.includes(document);

  it('can be cancelled', async () => {
    expect(await workspace.close(document)).toBe(false);
    expect(isOpen()).toBe(true);
  });

  it('can discard the changes', async () => {
    services.confirmClose.mockResolvedValue('discard');
    expect(await workspace.close(document)).toBe(true);
    expect(isOpen()).toBe(false);
    expect(services.saveFile).not.toHaveBeenCalled();
  });

  it('saves first when asked', async () => {
    services.confirmClose.mockResolvedValue('save');
    await workspace.close(document);
    expect(services.saveFile).toHaveBeenCalledOnce();
    expect(isOpen()).toBe(false);
  });

  it('keeps the tab when saving fails', async () => {
    services.confirmClose.mockResolvedValue('save');
    services.saveFile.mockRejectedValue(new FileError({ kind: 'permissionDenied' }));
    expect(await workspace.close(document)).toBe(false);
    expect(isOpen()).toBe(true);
  });
});

describe('groups of tabs', () => {
  let tabs: Document[];
  beforeEach(async () => {
    tabs = [];
    for (const path of ['/a', '/b', '/c', '/d']) tabs.push(await opened(path));
    workspace.activate(tabs[1]!);
  });

  it('keep pinned tabs in front', () => {
    workspace.pin(tabs[2]!, true);
    expect(titles()).toEqual(['c', 'a', 'b', 'd']);
    workspace.move(tabs[0]!, 0);
    workspace.move(tabs[2]!, 3);
    expect(titles()).toEqual(['c', 'a', 'b', 'd']);
    workspace.pin(tabs[2]!, false);
    expect(titles()).toEqual(['c', 'a', 'b', 'd']);
  });

  it('close together, sparing pinned tabs', async () => {
    workspace.pin(tabs[3]!, true);
    await workspace.closeOthers();
    expect(titles()).toEqual(['d', 'b']);
  });

  it('close to the right or without changes', async () => {
    type(tabs[3]!, '!');
    await workspace.closeUnchanged();
    expect(titles()).toEqual(['d']);
    await workspace.open('/x');
    await workspace.open('/y');
    workspace.activate(tabs[3]!);
    await workspace.closeToTheRight();
    expect(titles()).toEqual(['d']);
  });

  it('stop closing when the user cancels', async () => {
    type(tabs[0]!, '!');
    expect(await workspace.closeOthers()).toBe(false);
    expect(titles()).toEqual(['a', 'b', 'c', 'd']);
  });
});

describe('reopening in another encoding', () => {
  it('reads the file again', async () => {
    const document = await opened('/a');
    services.openFile.mockResolvedValue(
      file('другое', { format: { ...document.format, encoding: 'KOI8-R' } }),
    );
    await workspace.reopen(document, 'KOI8-R');
    expect(services.openFile).toHaveBeenLastCalledWith('/a', 'KOI8-R', false);
    expect(document.state.doc.toString()).toBe('другое');
    expect(document.format.encoding).toBe('KOI8-R');
    expect(document.dirty).toBe(false);
  });

  it('asks before dropping unsaved changes', async () => {
    const document = await opened('/a');
    type(document, '!');
    services.openFile.mockClear();
    await workspace.reopen(document, 'KOI8-R');
    expect(services.openFile).not.toHaveBeenCalled();
    services.confirmDiscard.mockResolvedValue(true);
    await workspace.reopen(document, 'KOI8-R');
    expect(document.dirty).toBe(false);
  });
});

it('opens huge files only after a warning', async () => {
  services.openFile.mockImplementation(async (_path, _encoding, large) => {
    if (!large) throw new FileError({ kind: 'tooLarge', size: 200_000_000 });
    return file('huge');
  });
  await workspace.open('/huge');
  expect(titles()).toEqual(['new 1']);
  services.confirmLarge.mockResolvedValue(true);
  await workspace.open('/huge');
  expect(titles()).toEqual(['huge']);
});

describe('closed tabs', () => {
  it('come back in reverse order, files freshly read', async () => {
    await opened('/a');
    const draft = workspace.create();
    type(draft, 'draft');
    services.confirmClose.mockResolvedValue('discard');
    await workspace.close(workspace.documents[0]!);
    await workspace.close(draft);
    await workspace.reopenClosed();
    expect(workspace.active).toBe(draft);
    expect([draft.state.doc.toString(), draft.dirty]).toEqual(['draft', true]);
    services.openFile.mockResolvedValue(file('newer'));
    await workspace.reopenClosed();
    expect(workspace.active.title).toBe('a');
    expect(workspace.active.state.doc.toString()).toBe('newer');
    const count = workspace.documents.length;
    await workspace.reopenClosed();
    expect(workspace.documents).toHaveLength(count);
  });

  it('do not include empty ones', async () => {
    await workspace.close(workspace.create());
    expect(workspace.canReopen).toBe(false);
  });
});

it('tells which files were used', async () => {
  const used: string[] = [];
  workspace.onFileUsed = (path) => used.push(path);
  await workspace.open('/a');
  services.pickSave.mockResolvedValue('/b');
  await workspace.saveAs(workspace.active);
  await workspace.save(workspace.active);
  expect(used).toEqual(['/a', '/b']);
});

describe('the file dialogs', () => {
  it('start in the folder of the current file', async () => {
    await workspace.open('/project/a');
    await workspace.openPicked();
    expect(services.pickOpen).toHaveBeenLastCalledWith('/project');
    await workspace.saveAs(workspace.active);
    expect(services.pickSave).toHaveBeenLastCalledWith('/project', 'a');
  });

  it('start in the folder used last, or let the system choose', async () => {
    await workspace.openPicked();
    expect(services.pickOpen).toHaveBeenLastCalledWith(null);
    workspace.lastFile = () => '/other/b';
    await workspace.openPicked();
    expect(services.pickOpen).toHaveBeenLastCalledWith('/other');
    await workspace.saveAs(workspace.active);
    expect(services.pickSave).toHaveBeenLastCalledWith('/other', 'new 1');
  });
});
