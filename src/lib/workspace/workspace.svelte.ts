import {
  FileError,
  type FileErrorDetails,
  type OpenedFile,
  type openFile,
  type saveFile,
} from '../files';
import { folderOf } from '../paths';
import { Document, lowestFreeNumber } from './document.svelte';

/** Everything the workspace needs from the outside world. */
export interface WorkspaceServices {
  openFile: typeof openFile;
  saveFile: typeof saveFile;
  /**
   * Lets the user pick files to open; empty when cancelled. Starts in the given folder, or in the
   * documents of the user.
   */
  pickOpen(folder: string | null): Promise<string[]>;
  /** Lets the user pick where to save; null when cancelled. */
  pickSave(folder: string | null, name: string): Promise<string | null>;
  confirmClose(title: string): Promise<'save' | 'discard' | 'cancel'>;
  confirmOverwrite(title: string): Promise<boolean>;
  /** Asks whether unsaved changes may be dropped to read the file again. */
  confirmDiscard(title: string): Promise<boolean>;
  /** Asks whether to open a file that needs a lot of memory. */
  confirmLarge(path: string, size: number): Promise<boolean>;
  report(error: FileError, path: string): void;
}

const MAX_CLOSED = 20;

/** The ordered set of open documents. There is always at least one. */
export class Workspace {
  documents: Document[] = $state.raw([]);
  active: Document = $state.raw()!;
  /** Called with the path of every file that is opened or saved under a new name. */
  onFileUsed: (path: string) => void = () => {};
  /** The file used last, even before the program was started. */
  lastFile: () => string | null = () => null;
  /** Tabs closed since the start, the latest last, including discarded text. */
  private closed: Document[] = $state.raw([]);
  private readonly saving = new WeakSet<Document>();
  private readonly saves = new WeakMap<Document, Promise<unknown>>();

  constructor(
    private readonly services: WorkspaceServices,
    documents: Document[] = [],
    activeId: string | null = null,
  ) {
    this.documents = documents;
    this.active = documents.find((d) => d.id === activeId) ?? documents[0] ?? this.create();
  }

  create(): Document {
    const used = this.documents.map((d) => d.path === null && d.untitledNumber);
    const document = Document.untitled(lowestFreeNumber(used));
    this.documents = [...this.documents, document];
    this.active = document;
    return document;
  }

  activate(document: Document) {
    this.active = document;
  }

  cycle(step: 1 | -1) {
    const count = this.documents.length;
    const index = this.documents.indexOf(this.active);
    this.active = this.documents[(index + step + count) % count]!;
  }

  /** Moves a tab. Pinned tabs always stay in front of the others. */
  move(document: Document, index: number) {
    const rest = this.documents.filter((d) => d !== document);
    const pinned = rest.filter((d) => d.pinned).length;
    const target = document.pinned ? Math.min(index, pinned) : Math.max(index, pinned);
    this.documents = rest.toSpliced(target, 0, document);
  }

  pin(document: Document, pinned: boolean) {
    const index = this.documents.indexOf(document);
    document.pinned = pinned;
    // Right behind the other pinned tabs, or as close to the old place as allowed.
    this.move(document, pinned ? Infinity : index);
  }

  closeOthers = () => this.closeAll((d) => d !== this.active);

  closeToTheRight = () => {
    const index = this.documents.indexOf(this.active);
    return this.closeAll((d) => this.documents.indexOf(d) > index);
  };

  closeUnchanged = () => this.closeAll((d) => !d.dirty);

  /** Closes matching tabs that are not pinned. Returns false when the user cancelled. */
  private async closeAll(matches: (document: Document) => boolean): Promise<boolean> {
    for (const document of this.documents.filter((d) => !d.pinned && matches(d))) {
      if (!(await this.close(document))) return false;
    }
    return true;
  }

  /** Closes a tab, asking about unsaved changes. Returns false when the tab stays open. */
  async close(document: Document): Promise<boolean> {
    if (document.dirty) {
      const answer = await this.services.confirmClose(document.title);
      if (answer === 'cancel') return false;
      if (answer === 'save' && (!(await this.save(document)) || document.dirty)) return false;
    }
    const index = this.documents.indexOf(document);
    if (index < 0) return true;
    this.documents = this.documents.filter((d) => d !== document);
    if (!document.disposable) this.closed = [...this.closed, document].slice(-MAX_CLOSED);
    if (this.documents.length === 0) this.create();
    else if (this.active === document) {
      this.active = this.documents[Math.min(index, this.documents.length - 1)]!;
    }
    return true;
  }

  /** Where file dialogs start. */
  private get folder(): string | null {
    const file = this.active.path ?? this.lastFile();
    return file === null ? null : folderOf(file);
  }

  get canReopen(): boolean {
    return this.closed.length > 0;
  }

  /** Brings back the tab closed last: files as they are now, other text as it was. */
  async reopenClosed() {
    const document = this.closed.at(-1);
    if (!document) return;
    this.closed = this.closed.slice(0, -1);
    const { path } = document;
    if (path !== null && (!document.dirty || this.documents.some((d) => d.path === path))) {
      await this.open(path);
      return;
    }
    this.add(document);
  }

  /** Before the program ends without storing a session: asks about every unsaved document. */
  async confirmExit(): Promise<boolean> {
    for (const document of this.documents.filter((d) => d.dirty)) {
      this.active = document;
      const answer = await this.services.confirmClose(document.title);
      if (answer === 'cancel') return false;
      if (answer === 'save' && !(await this.save(document))) return false;
    }
    return true;
  }

  async openPicked() {
    for (const path of await this.services.pickOpen(this.folder)) await this.open(path);
  }

  async open(path: string) {
    if (this.activatePath(path)) return;
    let document: Document;
    try {
      const file = await this.read(path);
      if (!file) return;
      document = Document.fromFile(path, file);
    } catch (error) {
      this.report(error, path);
      return;
    }
    // The same file may have been opened while this one was being read.
    if (this.activatePath(path)) return;
    this.add(document);
    this.onFileUsed(path);
  }

  /** Shows a document in a new tab, or in place of an empty one. */
  private add(document: Document) {
    this.documents = this.active.disposable
      ? this.documents.map((d) => (d === this.active ? document : d))
      : [...this.documents, document];
    this.active = document;
  }

  isSaving(document: Document): boolean {
    return this.saving.has(document);
  }

  /** Asks before unsaved changes are dropped; true when there are none. */
  async mayDiscard(document: Document): Promise<boolean> {
    return !document.dirty || this.services.confirmDiscard(document.title);
  }

  /** Takes over the current content of the file, dropping any changes. */
  async reload(document: Document) {
    // Legacy encodings cannot always be told apart, so a known one is kept.
    const { encoding } = document.savedFormat;
    await this.reloadAs(document, encoding.startsWith('UTF') ? null : encoding);
  }

  /** Reads the file of a document again, interpreting it in the given encoding. */
  async reopen(document: Document, encoding: string) {
    if (document.path !== null && (await this.mayDiscard(document))) {
      await this.reloadAs(document, encoding);
    }
  }

  private async reloadAs(document: Document, encoding: string | null) {
    const { path } = document;
    if (path === null) return;
    try {
      const file = await this.read(path, encoding);
      if (file) document.reload(file);
    } catch (error) {
      this.report(error, path);
    }
  }

  /** Returns null when the user decides not to open a huge file. */
  private async read(path: string, encoding: string | null = null): Promise<OpenedFile | null> {
    try {
      return await this.services.openFile(path, encoding, false);
    } catch (error) {
      if (!(error instanceof FileError) || error.details.kind !== 'tooLarge') throw error;
      if (!(await this.services.confirmLarge(path, error.details.size))) return null;
      return this.services.openFile(path, encoding, true);
    }
  }

  /** Returns true when the document is safely on disk. */
  async save(document: Document): Promise<boolean> {
    if (document.path === null) return this.saveAs(document);
    return this.write(document, document.path);
  }

  async saveAs(document: Document): Promise<boolean> {
    const path = await this.services.pickSave(this.folder, document.title);
    if (path === null) return false;
    if (this.documents.some((d) => d !== document && d.path === path)) {
      this.report(new FileError({ kind: 'alreadyOpen' }), path);
      return false;
    }
    return this.write(document, path);
  }

  /** Saves every changed document; stops at the first one that is not saved. */
  async saveAll(): Promise<boolean> {
    for (const document of this.documents) {
      if (document.dirty && !(await this.save(document))) return false;
    }
    return true;
  }

  private activatePath(path: string): boolean {
    const existing = this.documents.find((d) => d.path === path);
    if (existing) this.active = existing;
    return existing !== undefined;
  }

  /** Queues writes per document, so each one sees the fingerprint left by the previous. */
  private write(document: Document, path: string): Promise<boolean> {
    const previous = this.saves.get(document) ?? Promise.resolve();
    const next = previous.then(async () => {
      this.saving.add(document);
      try {
        return await this.writeNow(document, path);
      } finally {
        this.saving.delete(document);
      }
    });
    this.saves.set(document, next);
    return next;
  }

  private async writeNow(document: Document, path: string): Promise<boolean> {
    if (document.readOnly) {
      this.report(new FileError({ kind: 'readOnly' }), path);
      return false;
    }
    if (document.following) {
      this.report(new FileError({ kind: 'following' }), path);
      return false;
    }
    const { format, state } = document;
    const text = state.doc;
    const write = (expected: Document['fingerprint']) =>
      this.services.saveFile(path, text.toString(), format, expected);
    try {
      let fingerprint;
      try {
        // The system dialog already confirmed overwriting a newly chosen file.
        fingerprint = await write(path === document.path ? document.fingerprint : null);
      } catch (error) {
        if (!isKind(error, 'changedOnDisk')) throw error;
        if (!(await this.services.confirmOverwrite(document.title))) return false;
        fingerprint = await write(null);
      }
      const renamed = path !== document.path;
      document.markSaved(path, text, format, fingerprint);
      if (renamed) this.onFileUsed(path);
      return true;
    } catch (error) {
      this.report(error, path);
      return false;
    }
  }

  private report(error: unknown, path: string) {
    const typed =
      error instanceof FileError ? error : new FileError({ kind: 'io', message: String(error) });
    this.services.report(typed, path);
  }
}

function isKind(error: unknown, kind: FileErrorDetails['kind']): boolean {
  return error instanceof FileError && error.details.kind === kind;
}
