import { beforeEach, describe, expect, it } from 'vitest';
import { highlightsOf } from '../editor/highlights';
import { Document } from '../workspace/document.svelte';
import { Workspace, type WorkspaceServices } from '../workspace/workspace.svelte';
import { Search } from './search.svelte';

let first: Document;
let second: Document;
let workspace: Workspace;
let search: Search;

beforeEach(() => {
  first = Document.untitled(1, 'one two one\ntwo one');
  second = Document.untitled(2, 'two\none');
  workspace = new Workspace({} as WorkspaceServices, [first, second]);
  search = new Search(workspace);
});

const selected = (document = workspace.active) => {
  const { from, to } = document.state.selection.main;
  return [from, to];
};
const text = (document = workspace.active) => document.state.doc.toString();

describe('finding', () => {
  beforeEach(() => search.set({ search: 'one' }));

  it('walks through the matches and wraps around', () => {
    const visited = [1, 1, 1, 1].map(() => {
      search.next();
      return selected()[0];
    });
    expect(visited).toEqual([0, 8, 16, 0]);
    search.previous();
    expect(selected()).toEqual([16, 19]);
  });

  it('counts matches and tells the current one', () => {
    expect(search.status).toEqual({ count: 3, current: 0, complete: true, error: null });
    search.next();
    search.next();
    expect(search.status).toMatchObject({ count: 3, current: 2 });
  });

  it('highlights matches while the panel is open', () => {
    search.open = true;
    search.highlight();
    expect(highlightsOf(first.state, 'search')).toHaveLength(3);
    search.open = false;
    search.highlight();
    expect(highlightsOf(first.state, 'search')).toHaveLength(0);
  });

  it('takes the selected text as the query, unless it has several lines', () => {
    first.dispatch({ selection: { anchor: 4, head: 7 } });
    search.show();
    expect(search.query.search).toBe('two');
    first.dispatch({ selection: { anchor: 4, head: 14 } });
    search.show();
    expect(search.query.search).toBe('two');
  });
});

describe('replacing', () => {
  beforeEach(() => search.set({ search: 'one', replace: '1' }));

  it('replaces the selected match and goes to the next one', () => {
    search.replaceNext();
    expect(text()).toBe('one two one\ntwo one');
    search.replaceNext();
    expect(text()).toBe('1 two one\ntwo one');
    expect(selected()).toEqual([6, 9]);
  });

  it('replaces everything in one undoable step', () => {
    expect(search.replaceAll()).toBe(3);
    expect(text()).toBe('1 two 1\ntwo 1');
    expect(text(second)).toBe('two\none');
  });

  it('replaces in all open documents but not in read-only ones', () => {
    const locked = Document.fromFile('/bin', {
      text: 'one',
      format: first.format,
      mixedEol: false,
      readOnly: true,
      fingerprint: null as never,
    });
    workspace.documents = [first, second, locked];
    expect(search.replaceInAll()).toBe(4);
    expect([text(second), text(locked)]).toEqual(['two\n1', 'one']);
    expect([first.dirty, second.dirty, locked.dirty]).toEqual([true, true, false]);
  });
});

describe('finding in all open documents', () => {
  it('lists lines with matches and jumps to them', () => {
    search.set({ search: 'one' });
    search.findInAll();
    const results = search.results!;
    expect(results.total).toBe(4);
    expect(
      results.groups.map(({ document, lines }) => [document, lines.map((l) => l.number)]),
    ).toEqual([
      [first, [1, 2]],
      [second, [2]],
    ]);
    expect(results.groups[0]!.lines[0]).toMatchObject({
      text: 'one two one',
      matches: [
        [0, 3],
        [8, 11],
      ],
    });
    void search.goTo(results.groups[1]!, results.groups[1]!.lines[0]!);
    expect(workspace.active).toBe(second);
    expect(selected()).toEqual([4, 7]);
  });

  it('copes with results that became outdated', () => {
    search.set({ search: 'one' });
    search.findInAll();
    const group = search.results!.groups[1]!;
    second.dispatch({ changes: { from: 0, to: 7 } });
    void search.goTo(group, group.lines[0]!);
    expect(selected(second)).toEqual([0, 0]);
  });
});
