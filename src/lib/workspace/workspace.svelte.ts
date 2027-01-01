import { FileError, type FileErrorDetails, type openFile, type saveFile } from '../files';
import { Document, lowestFreeNumber } from './document.svelte';

/** Everything the workspace needs from the outside world. */
export interface WorkspaceServices {
  openFile: typeof openFile;
  saveFile: typeof saveFile;
  /** Lets the user pick files to open; empty when cancelled. */
  pickOpen(): Promise<string[]>;
  /** Lets the user pick where to save; null when cancelled. */
  pickSave(suggestion: string): Promise<string | null>;
  confirmClose(title: string): Promise<'save' | 'discard' | 'cancel'>;
  confirmOverwrite(title: string): Promise<boolean>;
  report(error: FileError, path: string): void;
}

/** The ordered set of open documents. There is always at least one. */
export class Workspace {
  documents: Document[] = $state.raw([]);
  active: Document = $state.raw()!;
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

  move(document: Document, index: number) {
    const rest = this.documents.filter((d) => d !== document);
    this.documents = rest.toSpliced(index, 0, document);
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
    if (this.documents.length === 0) this.create();
    else if (this.active === document) {
      this.active = this.documents[Math.min(index, this.documents.length - 1)]!;
    }
    return true;
  }

  async openPicked() {
    for (const path of await this.services.pickOpen()) await this.open(path);
  }

  async open(path: string) {
    if (this.activatePath(path)) return;
    let document: Document;
    try {
      document = Document.fromFile(path, await this.services.openFile(path));
    } catch (error) {
      this.report(error, path);
      return;
    }
    // The same file may have been opened while this one was being read.
    if (this.activatePath(path)) return;
    this.documents = this.active.disposable
      ? this.documents.map((d) => (d === this.active ? document : d))
      : [...this.documents, document];
    this.active = document;
  }

  /** Returns true when the document is safely on disk. */
  async save(document: Document): Promise<boolean> {
    if (document.path === null) return this.saveAs(document);
    return this.write(document, document.path);
  }

  async saveAs(document: Document): Promise<boolean> {
    const path = await this.services.pickSave(document.path ?? document.title);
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
    const next = previous.then(() => this.writeNow(document, path));
    this.saves.set(document, next);
    return next;
  }

  private async writeNow(document: Document, path: string): Promise<boolean> {
    if (document.readOnly) {
      this.report(new FileError({ kind: 'readOnly' }), path);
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
      document.markSaved(path, text, format, fingerprint);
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
