import type { StateEffect, Text } from '@codemirror/state';
import { EditorView } from '@codemirror/view';
import type { Document } from '../workspace/document.svelte';

/** A view that displays one document at a time. Several views may display the same document. */
export class Editor {
  readonly view: EditorView;
  private readonly scroll = new WeakMap<Document, { text: Text; restore: StateEffect<unknown> }>();

  constructor(
    parent: HTMLElement,
    private document: Document,
  ) {
    this.view = new EditorView({
      parent,
      state: document.stateForView(),
      dispatchTransactions: (transactions, view) => this.document.handle(transactions, view),
    });
    document.addView(this.view);
    this.view.scrollDOM.addEventListener('scroll', () => {
      const height = this.view.scrollDOM.scrollTop - this.view.documentPadding.top;
      this.document.top = this.view.lineBlockAtHeight(height).from;
    });
    this.scrollToTopLine();
  }

  /** Switches to another document. */
  show(document: Document) {
    if (document === this.document) return;
    const text = this.view.state.doc;
    this.scroll.set(this.document, { text, restore: this.view.scrollSnapshot() });
    this.document.removeView(this.view);
    this.document = document;
    this.view.setState(document.stateForView());
    document.addView(this.view);
    const scroll = this.scroll.get(document);
    // A snapshot is only valid for the text it was taken from.
    if (scroll?.text === document.state.doc) this.view.dispatch({ effects: scroll.restore });
    else this.scrollToTopLine();
  }

  /** Makes this the view in use, whose cursor and history are those of the document. */
  claim() {
    this.document.claim(this.view);
  }

  focus() {
    this.view.focus();
  }

  destroy() {
    this.document.removeView(this.view);
    this.view.destroy();
  }

  private scrollToTopLine() {
    const top = Math.min(this.document.top, this.document.state.doc.length);
    if (top > 0) this.view.dispatch({ effects: EditorView.scrollIntoView(top, { y: 'start' }) });
  }
}
