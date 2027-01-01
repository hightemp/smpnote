import type { Text } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import { setHighlights } from '../editor/highlights';
import { folderOf } from '../paths';
import type { Document } from '../workspace/document.svelte';
import { fileSearch, type FileMatches, type FileSearch } from './files';
import type { Workspace } from '../workspace/workspace.svelte';
import {
  compile,
  expand,
  findMatches,
  unescapeExtended,
  type Match,
  type SearchOptions,
} from './engine';

export interface Query extends SearchOptions {
  replace: string;
}

export interface ResultLine {
  /** 1-based line number at the time of the search. */
  number: number;
  from: number;
  text: string;
  /** Ranges inside `text`. */
  matches: [number, number][];
}

export interface Results {
  query: string;
  total: number;
  complete: boolean;
  groups: ResultGroup[];
}

export interface ResultGroup {
  /** Unique within the results. */
  id: string;
  title: string;
  path: string | null;
  /** Null for a file that was found on disk. */
  document: Document | null;
  lines: ResultLine[];
}

/** More lines than this would make the list slow and useless. */
const MAX_LINES = 5000;
const MAX_LINE_LENGTH = 400;
const MAX_SELECTED_QUERY = 1000;

export class Search {
  private readonly workspace: Workspace;
  open = $state(false);
  /** Increases whenever the search field should take the focus. */
  focusRequests = $state(0);
  query: Query = $state.raw({
    search: '',
    replace: '',
    mode: 'normal',
    caseSensitive: false,
    wholeWord: false,
  });
  results: Results | null = $state.raw(null);
  /** Where and in which files `findInFiles` searches. */
  folder = $state('');
  mask = $state('');
  allFiles = $state(false);
  searching = $state(false);
  /** Why the last search in files failed. */
  failure: string | null = $state(null);
  private fileSearchId = 0;

  private readonly pattern = $derived(compile(this.query));
  private readonly text: Text = $derived.by(() => this.workspace.active.state.doc);
  /** Matches in the active document. Changes only with the text or the query. */
  readonly found = $derived(this.search(this.text));
  private highlighted: Document | null = null;

  /** What the panel says about the active document. */
  readonly status = $derived.by(() => {
    const { from, to } = this.workspace.active.state.selection.main;
    const current = this.found.matches.findIndex((m) => m.from === from && m.to === to) + 1;
    return {
      count: this.found.matches.length,
      current,
      complete: this.found.complete,
      error: this.pattern.ok ? null : this.pattern.error || null,
    };
  });

  constructor(
    workspace: Workspace,
    public files: FileSearch = fileSearch,
  ) {
    this.workspace = workspace;
  }

  set(change: Partial<Query>) {
    this.query = { ...this.query, ...change };
  }

  /** Opens the panel, searching for the selected text if there is any. */
  show() {
    const { state } = this.workspace.active;
    const { from, to, empty } = state.selection.main;
    if (!empty && to - from <= MAX_SELECTED_QUERY && this.query.mode === 'normal') {
      const selected = state.sliceDoc(from, to);
      if (!selected.includes('\n')) this.set({ search: selected });
    }
    const { path } = this.workspace.active;
    if (!this.folder && path) this.folder = folderOf(path);
    this.open = true;
    this.focusRequests++;
  }

  next() {
    const { from, to, empty } = this.workspace.active.state.selection.main;
    const { matches } = this.found;
    const isHere = (m: Match) => empty && m.from === from && m.to === from;
    this.select(matches.find((m) => m.from >= to && !isHere(m)) ?? matches[0]);
  }

  previous() {
    const { from } = this.workspace.active.state.selection.main;
    const { matches } = this.found;
    this.select(matches.findLast((m) => m.from < from) ?? matches.at(-1));
  }

  /** Replaces the selected match, if one is selected, and goes to the next. */
  replaceNext() {
    const document = this.workspace.active;
    const match = this.found.matches[this.status.current - 1];
    if (match && !document.readOnly) {
      const insert = expand(this.query.replace, match, this.query.mode);
      document.dispatch({
        changes: { from: match.from, to: match.to, insert },
        selection: { anchor: match.from + insert.length },
        userEvent: 'input.replace',
      });
    }
    this.next();
  }

  /** Returns the number of replacements. */
  replaceAll(document = this.workspace.active): number {
    if (document.readOnly) return 0;
    const { matches } = this.search(document.state.doc);
    if (matches.length === 0) return 0;
    const { replace, mode } = this.query;
    document.dispatch({
      changes: matches.map((match) => ({
        from: match.from,
        to: match.to,
        insert: document.state.toText(expand(replace, match, mode)),
      })),
      userEvent: 'input.replace.all',
    });
    return matches.length;
  }

  replaceInAll(): number {
    return this.workspace.documents.reduce((sum, document) => sum + this.replaceAll(document), 0);
  }

  findInAll() {
    const results: Results = { query: this.query.search, total: 0, complete: true, groups: [] };
    let room = MAX_LINES;
    for (const document of this.workspace.documents) {
      const { doc } = document.state;
      const { matches, complete } = this.search(doc);
      results.total += matches.length;
      results.complete &&= complete;
      const lines: ResultLine[] = [];
      for (const match of matches) {
        const line = doc.lineAt(match.from);
        let last = lines.at(-1);
        if (last?.from !== line.from) {
          if (room-- <= 0) {
            results.complete = false;
            break;
          }
          last = { number: line.number, from: line.from, text: line.text, matches: [] };
          lines.push(last);
        }
        last.matches.push([match.from - line.from, Math.min(match.to, line.to) - line.from]);
      }
      if (lines.length > 0) {
        const { id, title, path } = document;
        results.groups.push({ id, title, path, document, lines: lines.map(shorten) });
      }
    }
    this.results = results;
  }

  /** Searches the files of `folder`. Results appear while the search is running. */
  async findInFiles() {
    const { search, mode, caseSensitive, wholeWord } = this.query;
    if (!this.pattern.ok || !this.folder) return;
    const id = ++this.fileSearchId;
    this.failure = null;
    this.searching = true;
    this.results = { query: search, total: 0, complete: true, groups: [] };
    const found = ({ path, count, lines }: FileMatches) => {
      if (id !== this.fileSearchId || !this.results) return;
      const group = { id: path, title: path, path, document: null, lines };
      const index = this.results.groups.findIndex((other) => other.id > path);
      this.results = {
        ...this.results,
        total: this.results.total + count,
        groups: this.results.groups.toSpliced(index < 0 ? Infinity : index, 0, group),
      };
    };
    try {
      const request = {
        folder: this.folder,
        mask: this.mask,
        search: mode === 'extended' ? unescapeExtended(search) : search,
        regexp: mode === 'regexp',
        caseSensitive,
        wholeWord,
        allFiles: this.allFiles,
      };
      const { complete } = await this.files.search(request, found);
      if (id === this.fileSearchId && this.results) this.results = { ...this.results, complete };
    } catch (error) {
      if (id === this.fileSearchId) this.failure = String(error);
    } finally {
      if (id === this.fileSearchId) this.searching = false;
    }
  }

  /** Stops a search in files and keeps what it found so far. */
  cancel() {
    if (!this.searching) return;
    this.fileSearchId++;
    this.searching = false;
    if (this.results) this.results = { ...this.results, complete: false };
    void this.files.cancel();
  }

  /** Shows a result. If its line changed meanwhile, goes to where the line used to be. */
  async goTo({ document: known, path }: ResultGroup, line: ResultLine) {
    if (known) {
      if (!this.workspace.documents.includes(known)) return;
      this.workspace.activate(known);
    } else if (path !== null) {
      await this.workspace.open(path);
      if (this.workspace.active.path !== path) return;
    }
    const document = this.workspace.active;
    const { state } = document;
    const [from, to] = line.matches[0]!;
    const start = line.from + from;
    const end = line.from + to;
    const valid =
      end <= state.doc.length && state.sliceDoc(start, end) === line.text.slice(from, to);
    const anchor = valid ? start : Math.min(line.from, state.doc.length);
    this.reveal(document, anchor, valid ? end : anchor);
  }

  /** Updates the highlighted matches. Call when `found`, `open` or the active document changes. */
  highlight() {
    const { active } = this.workspace;
    const ranges = this.open ? this.found.matches : [];
    if (this.highlighted && this.highlighted !== active) {
      this.highlighted.dispatch({ effects: setHighlights.of({ name: 'search', ranges: [] }) });
    }
    if (ranges.length > 0 || this.highlighted === active) {
      active.dispatch({ effects: setHighlights.of({ name: 'search', ranges }) });
    }
    this.highlighted = ranges.length > 0 ? active : null;
  }

  private search(text: Text): { matches: Match[]; complete: boolean } {
    if (!this.pattern.ok) return { matches: [], complete: true };
    return findMatches(text.toString(), this.pattern.regexp);
  }

  private select(match: Match | undefined) {
    if (match) this.reveal(this.workspace.active, match.from, match.to);
  }

  private reveal(document: Document, anchor: number, head: number) {
    document.dispatch({
      selection: { anchor, head },
      effects: EditorView.scrollIntoView(anchor, { y: 'center' }),
      userEvent: 'select.search',
    });
  }
}

/** Keeps very long lines short enough to display; the first match stays visible. */
function shorten(line: ResultLine): ResultLine {
  if (line.text.length <= MAX_LINE_LENGTH) return line;
  const start = Math.max(0, line.matches[0]![0] - 50);
  const text = line.text.slice(start, start + MAX_LINE_LENGTH);
  const matches = line.matches
    .map(([from, to]): [number, number] => [from - start, Math.min(to - start, text.length)])
    .filter(([from]) => from < text.length);
  return { ...line, from: line.from + start, text, matches };
}
