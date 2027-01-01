import {
  Text,
  Transaction,
  type EditorState,
  type StateEffect,
  type TransactionSpec,
} from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import * as bookmarks from '../editor/bookmarks';
import {
  createState,
  isLarge,
  restoreState,
  setReadOnly,
  withHistoryOf,
  withoutHistory,
} from '../editor/state';
import { concernsDocument, repeat, synced } from '../editor/sync';
import { t } from '../i18n/i18n.svelte';
import type { FileFormat, Fingerprint, OpenedFile } from '../files';

const defaultFormat = (): FileFormat => ({
  encoding: 'UTF-8',
  bom: false,
  eol: navigator.userAgent.includes('Windows') ? 'crlf' : 'lf',
});

/** What is needed to bring a document back after a restart. */
export interface DocumentSnapshot {
  id: string;
  path: string | null;
  untitledNumber: number | null;
  text: string;
  dirty: boolean;
  /** Content of the file; null when unknown, which keeps the document unsaved. */
  savedText: string | null;
  savedFormat: FileFormat | null;
  format: FileFormat | null;
  fingerprint: Fingerprint | null;
  readOnly: boolean;
  mixedEol: boolean;
  history: string | null;
  selection: unknown;
  top: number;
  view: unknown;
}

interface ViewProperties {
  language: string | null;
  pinned: boolean;
  bookmarks: number[];
}

/** An open text. It knows nothing about the views that display it. */
export class Document {
  /** Unique across launches, because the session refers to it. */
  readonly id: string;
  state: EditorState = $state.raw(createState());
  path: string | null = $state(null);
  /** Number shown in the title until the document gets a file. */
  readonly untitledNumber: number | null;
  format: FileFormat = $state.raw(defaultFormat());
  fingerprint: Fingerprint | null = null;
  /** Saving would corrupt the file, so editing is switched off. */
  readOnly: boolean = $state(false);
  /** The file mixes line breaks; saving will make them all the same. */
  mixedEol: boolean = $state(false);
  /** The file was deleted, and the user decided to keep the text. */
  missing = $state(false);
  /** New lines of the file appear by themselves; maintained by `Follower`. */
  following = $state(false);
  /** Pinned tabs stay in front and survive closing of groups. */
  pinned = $state(false);
  /** Language chosen by the user: its name, '' for normal text, null for automatic. */
  language: string | null = $state(null);
  /** The language in effect, set once its parser is loaded. */
  languageName: string | null = $state(null);
  /** Too big for features that read the whole text on every change. */
  large = $state(false);
  /**
   * Views that display this document. The first one is in use: its state is the state of the
   * document, including the undo history. The others repeat its changes.
   */
  private views: EditorView[] = [];
  /** Offset of the first visible line, kept up to date by the view. */
  top = 0;
  /** Content of the file; null when unknown. */
  private saved: Text | null = $state.raw(this.state.doc);

  /** Format of the file, which differs from `format` after the user picked another one. */
  savedFormat: FileFormat = $state.raw(this.format);

  readonly dirty = $derived(
    this.saved === null ||
      !this.state.doc.eq(this.saved) ||
      (!this.disposable && !sameFormat(this.format, this.savedFormat)),
  );

  private constructor(
    untitledNumber: number | null,
    readOnly: boolean,
    mixedEol: boolean,
    id: string = crypto.randomUUID(),
  ) {
    this.id = id;
    this.untitledNumber = untitledNumber;
    this.readOnly = readOnly;
    this.mixedEol = mixedEol;
  }

  static untitled(number: number, text = ''): Document {
    const document = new Document(number, false, false);
    document.load(text);
    return document;
  }

  static fromFile(path: string, file: OpenedFile): Document {
    const document = new Document(null, file.readOnly, file.mixedEol);
    document.load(file.text);
    document.path = path;
    document.format = document.savedFormat = file.format;
    document.fingerprint = file.fingerprint;
    return document;
  }

  static restore(snapshot: DocumentSnapshot): Document {
    const { id, untitledNumber, readOnly, mixedEol, text, savedText } = snapshot;
    const document = new Document(untitledNumber, readOnly, mixedEol, id);
    document.state = restoreState(text, readOnly, snapshot.selection, snapshot.history);
    if (!snapshot.dirty) document.saved = document.state.doc;
    else document.saved = savedText === null ? null : Text.of(savedText.split('\n'));
    document.large = isLarge(text);
    document.path = snapshot.path;
    document.format = snapshot.format ?? document.format;
    document.savedFormat = snapshot.savedFormat ?? document.format;
    document.fingerprint = snapshot.fingerprint;
    document.top = Math.min(snapshot.top, document.state.doc.length);
    const view = (snapshot.view ?? {}) as Partial<Record<keyof ViewProperties, unknown>>;
    if (typeof view.language === 'string') document.language = view.language;
    document.pinned = view.pinned === true;
    document.dispatch(bookmarks.restore(document.state, view.bookmarks));
    return document;
  }

  /** Changes the document, whether it is displayed or not. */
  dispatch(spec: TransactionSpec) {
    const [view] = this.views;
    if (view) view.dispatch(spec);
    else this.state = this.state.update(spec).state;
  }

  /** Applies effects that configure the editor, in every view. */
  configure(effects: StateEffect<unknown>) {
    if (this.views.length === 0) this.state = this.state.update({ effects }).state;
    for (const view of this.views) view.dispatch({ effects });
  }

  /** The state with which an additional view has to start. */
  stateForView(): EditorState {
    if (this.views.length === 0) return this.state;
    return this.state.update({ effects: withoutHistory() }).state;
  }

  addView(view: EditorView) {
    this.views.push(view);
  }

  removeView(view: EditorView) {
    const other = this.views.find((candidate) => candidate !== view);
    if (this.views[0] === view && other) this.claim(other);
    this.views = this.views.filter((candidate) => candidate !== view);
  }

  /** Makes a view the one in use and hands it the undo history. */
  claim(view: EditorView) {
    const [current] = this.views;
    if (!current || current === view) return;
    const history = withHistoryOf(current.state);
    current.dispatch({ effects: withoutHistory() });
    this.views = [view, ...this.views.filter((candidate) => candidate !== view)];
    view.dispatch({ effects: history });
  }

  /** Called by views for everything that happens in them. */
  handle(transactions: readonly Transaction[], view: EditorView) {
    if (view !== this.views[0] && this.views.includes(view)) {
      const own = transactions.filter((tr) => concernsDocument(tr) && !tr.annotation(synced));
      if (own.length > 0) {
        // Goes through the view in use, which then repeats it here.
        for (const { changes, effects } of own) this.dispatch({ changes, effects });
        return;
      }
      view.update(transactions);
      return;
    }
    view.update(transactions);
    this.state = view.state;
    for (const transaction of transactions.filter(concernsDocument)) {
      for (const other of this.views.slice(1)) other.dispatch(repeat(transaction));
    }
  }

  get title(): string {
    return this.path ? fileName(this.path) : t('untitled', { number: this.untitledNumber ?? 0 });
  }

  /** An untitled document without any text can be replaced without losing anything. */
  get disposable(): boolean {
    return this.path === null && this.state.doc.length === 0;
  }

  /** Records what the file at `path` now contains. */
  markSaved(path: string, text: Text, format: FileFormat, fingerprint: Fingerprint) {
    this.path = path;
    this.savedFormat = format;
    this.saved = text;
    this.fingerprint = fingerprint;
    this.mixedEol = false;
    this.missing = false;
  }

  /** Keeps the text although the file is now different or gone, so it counts as unsaved. */
  keepOwnText(current: Fingerprint | null) {
    this.saved = null;
    if (current) this.fingerprint = current;
    else this.missing = true;
  }

  /** Shows more of a growing file. This is not an edit: it can be neither undone nor saved. */
  append(text: string, restarted: boolean) {
    const { length } = this.state.doc;
    const atEnd = this.state.selection.main.head === length;
    const insert = this.state.toText(text);
    const from = restarted ? 0 : length;
    const end = from + insert.length;
    this.dispatch({
      changes: { from, to: length, insert },
      ...((atEnd || restarted) && {
        selection: { anchor: end },
        effects: EditorView.scrollIntoView(end),
      }),
      annotations: Transaction.addToHistory.of(false),
    });
    this.saved = this.state.doc;
  }

  /** Switches following on or off, which also decides whether the text can be edited. */
  setFollowing(following: boolean) {
    this.following = following;
    this.configure(setReadOnly(following || this.readOnly));
  }

  /** Takes over the file as it is now. The old text can be brought back with undo. */
  reload(file: OpenedFile) {
    const { state } = this;
    const text = state.toText(file.text);
    this.dispatch({
      changes: { from: 0, to: state.doc.length, insert: text },
      selection: { anchor: Math.min(state.selection.main.head, text.length) },
      userEvent: 'input.reload',
    });
    this.configure(setReadOnly(file.readOnly));
    this.saved = this.state.doc;
    this.format = this.savedFormat = file.format;
    this.fingerprint = file.fingerprint;
    this.readOnly = file.readOnly;
    this.mixedEol = file.mixedEol;
    this.large = isLarge(file.text);
    this.missing = false;
  }

  /** Properties of the tab that only matter to the interface, for the session. */
  get viewProperties(): ViewProperties {
    return {
      language: this.language,
      pinned: this.pinned,
      bookmarks: bookmarks.positions(this.state),
    };
  }

  private load(text: string) {
    this.state = createState(text, this.readOnly);
    this.large = isLarge(text);
    this.saved = this.state.doc;
  }
}

function sameFormat(a: FileFormat, b: FileFormat): boolean {
  return a.encoding === b.encoding && a.bom === b.bom && a.eol === b.eol;
}

function fileName(path: string): string {
  const windows = /^([a-z]:|\\\\)/i.test(path);
  return path.split(windows ? /[\\/]/ : '/').pop() || path;
}

export function lowestFreeNumber(used: readonly unknown[]): number {
  let number = 1;
  while (used.includes(number)) number++;
  return number;
}
