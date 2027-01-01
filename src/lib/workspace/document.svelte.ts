import type { EditorState, Text } from '@codemirror/state';
import { createState } from '../editor/state';
import type { FileFormat, Fingerprint, OpenedFile } from '../files';

const defaultFormat = (): FileFormat => ({
  encoding: 'UTF-8',
  bom: false,
  eol: navigator.userAgent.includes('Windows') ? 'crlf' : 'lf',
});

/** An open text. It knows nothing about the views that display it. */
export class Document {
  private static lastId = 0;

  readonly id = `doc-${++Document.lastId}`;
  state: EditorState = $state.raw(createState());
  path: string | null = $state(null);
  /** Number shown in the title until the document gets a file. */
  readonly untitledNumber: number | null;
  format: FileFormat = $state.raw(defaultFormat());
  fingerprint: Fingerprint | null = null;
  readonly readOnly: boolean;
  readonly mixedEol: boolean;
  private saved: Text = $state.raw(this.state.doc);

  readonly dirty = $derived(!this.state.doc.eq(this.saved));

  private constructor(untitledNumber: number | null, readOnly: boolean, mixedEol: boolean) {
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
    document.format = file.format;
    document.fingerprint = file.fingerprint;
    return document;
  }

  get title(): string {
    return this.path ? fileName(this.path) : `new ${this.untitledNumber}`;
  }

  /** An untitled document without any text can be replaced without losing anything. */
  get disposable(): boolean {
    return this.path === null && this.state.doc.length === 0;
  }

  /** Records that `text` is what the file at `path` now contains. */
  markSaved(path: string, text: Text, fingerprint: Fingerprint) {
    this.path = path;
    this.saved = text;
    this.fingerprint = fingerprint;
  }

  private load(text: string) {
    this.state = createState(text, this.readOnly);
    this.saved = this.state.doc;
  }
}

function fileName(path: string): string {
  const windows = /^([a-z]:|\\\\)/i.test(path);
  return path.split(windows ? /[\\/]/ : '/').pop() || path;
}
