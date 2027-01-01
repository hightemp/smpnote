import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { FileCheck, Fingerprint, OpenedFile } from '../files';
import type { Document } from './document.svelte';
import { Watcher, type WatcherServices } from './watcher';
import { Workspace, type WorkspaceServices } from './workspace.svelte';

const print = (name: string) => name as unknown as Fingerprint;
const disk: Record<string, { text: string; print: string } | undefined> = {};
const opened = (path: string): OpenedFile => ({
  text: disk[path]!.text,
  format: { encoding: 'UTF-8', bom: false, eol: 'lf' },
  mixedEol: false,
  readOnly: false,
  fingerprint: print(disk[path]!.print),
});

let workspace: Workspace;
let watcher: Watcher;
let document: Document;
let services: { [K in keyof WatcherServices]: ReturnType<typeof vi.fn<WatcherServices[K]>> };

beforeEach(async () => {
  disk['/a'] = { text: 'one', print: 'p1' };
  services = {
    checkFiles: vi.fn<WatcherServices['checkFiles']>(async (files) =>
      files.map(({ path, fingerprint }): FileCheck => {
        const now = disk[path];
        if (!now) return { state: 'missing', fingerprint: null };
        const state = print(now.print) === fingerprint ? 'unchanged' : 'changed';
        return { state, fingerprint: print(now.print) };
      }),
    ),
    confirmReload: vi.fn<WatcherServices['confirmReload']>(async () => false),
    confirmKeepMissing: vi.fn<WatcherServices['confirmKeepMissing']>(async () => true),
    autoReload: vi.fn<WatcherServices['autoReload']>(() => false),
  };
  workspace = new Workspace({
    openFile: async (path: string) => opened(path),
    confirmClose: async () => 'discard',
  } as unknown as WorkspaceServices);
  watcher = new Watcher(workspace, services);
  await workspace.open('/a');
  document = workspace.active;
});

const change = () => (disk['/a'] = { text: 'two', print: 'p2' });
const edit = () => document.dispatch({ changes: { from: 0, insert: '!' } });
const text = () => document.state.doc.toString();

describe('a file changed by another program', () => {
  it('is left alone while nothing happens', async () => {
    await watcher.check();
    expect(services.confirmReload).not.toHaveBeenCalled();
  });

  it('is reloaded on request', async () => {
    change();
    services.confirmReload.mockResolvedValue(true);
    await watcher.check();
    expect(services.confirmReload).toHaveBeenCalledWith('a', false);
    expect([text(), document.dirty]).toEqual(['two', false]);
  });

  it('is asked about only once; keeping the old text makes it unsaved', async () => {
    change();
    await watcher.check();
    await watcher.check();
    expect(services.confirmReload).toHaveBeenCalledOnce();
    expect([text(), document.dirty]).toEqual(['one', true]);
    expect(document.fingerprint).toBe('p2');
  });

  it('can be reloaded without asking, but never over unsaved text', async () => {
    services.autoReload.mockReturnValue(true);
    change();
    await watcher.check();
    expect([text(), document.dirty]).toEqual(['two', false]);
    edit();
    disk['/a'] = { text: 'three', print: 'p3' };
    await watcher.check();
    expect(services.confirmReload).toHaveBeenCalledWith('a', true);
    expect(text()).toBe('!two');
  });

  it('is not confused by a file that was only touched', async () => {
    services.checkFiles.mockResolvedValueOnce([{ state: 'unchanged', fingerprint: print('p1b') }]);
    await watcher.check();
    expect(document.fingerprint).toBe('p1b');
    expect(document.dirty).toBe(false);
  });

  it('is ignored when the tab was saved meanwhile', async () => {
    services.checkFiles.mockImplementationOnce(async () => {
      document.fingerprint = print('own');
      return [{ state: 'changed', fingerprint: print('p2') }];
    });
    await watcher.check();
    expect(services.confirmReload).not.toHaveBeenCalled();
  });
});

describe('a deleted file', () => {
  beforeEach(() => void (disk['/a'] = undefined));

  it('is reported only when it stays away, since programs replace files while saving', async () => {
    await watcher.check();
    expect(services.confirmKeepMissing).not.toHaveBeenCalled();
    disk['/a'] = { text: 'one', print: 'p1' };
    await watcher.check();
    disk['/a'] = undefined;
    await watcher.check();
    expect(services.confirmKeepMissing).not.toHaveBeenCalled();
    await watcher.check();
    await watcher.check();
    expect(services.confirmKeepMissing).toHaveBeenCalledOnce();
    expect([text(), document.dirty]).toEqual(['one', true]);
  });

  it('closes its tab when the text is not wanted', async () => {
    services.confirmKeepMissing.mockResolvedValue(false);
    await watcher.check();
    await watcher.check();
    expect(workspace.documents).not.toContain(document);
  });
});

it('never runs two checks at once', async () => {
  await Promise.all([watcher.check(), watcher.check()]);
  expect(services.checkFiles).toHaveBeenCalledOnce();
});
