import { undo, undoDepth } from '@codemirror/commands';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Document } from '../workspace/document.svelte';
import * as bookmarks from './bookmarks';
import { Editor } from './editor';
import { highlightsOf, setHighlights } from './highlights';
import { setViewOptions } from './state';

let document: Document;
let left: Editor;
let right: Editor;

beforeEach(() => {
  document = Document.untitled(1, 'one\ntwo');
  left = new Editor(window.document.body, document);
  right = new Editor(window.document.body, document);
});
afterEach(() => {
  left.destroy();
  right.destroy();
});

const texts = () => [left, right].map((editor) => editor.view.state.doc.toString());
const insert = (editor: Editor, text: string, from = 0) =>
  editor.view.dispatch({ changes: { from, insert: text }, userEvent: 'input.type' });

describe('one document in two views', () => {
  it('shares every edit but not the cursor', () => {
    left.view.dispatch({ selection: { anchor: 3 } });
    right.view.dispatch({ selection: { anchor: 5 } });
    insert(left, '>>');
    expect(texts()).toEqual(['>>one\ntwo', '>>one\ntwo']);
    expect(left.view.state.selection.main.head).toBe(5);
    expect(right.view.state.selection.main.head).toBe(7);
    expect(document.state.doc.toString()).toBe('>>one\ntwo');
  });

  it('has one undo history, whichever view is used', () => {
    left.claim();
    insert(left, 'L');
    right.claim();
    insert(right, 'R', 5);
    expect(texts()[0]).toBe('Lone\nRtwo');
    left.claim();
    undo(left.view);
    expect(texts()).toEqual(['Lone\ntwo', 'Lone\ntwo']);
    right.claim();
    undo(right.view);
    expect(texts()).toEqual(['one\ntwo', 'one\ntwo']);
    expect(document.dirty).toBe(false);
  });

  it('describes the view in use', () => {
    right.view.dispatch({ selection: { anchor: 6 } });
    right.claim();
    expect(document.state.selection.main.head).toBe(6);
    left.claim();
    expect(document.state.selection.main.head).toBe(0);
  });

  it('accepts edits from a view that was not claimed, such as dropped text', () => {
    left.claim();
    insert(right, 'dropped ');
    expect(texts()).toEqual(['dropped one\ntwo', 'dropped one\ntwo']);
    expect(undoDepth(left.view.state)).toBe(1);
  });

  it('shares highlights, bookmarks and options', () => {
    document.dispatch({
      effects: setHighlights.of({ name: 'search', ranges: [{ from: 0, to: 3 }] }),
    });
    document.dispatch(bookmarks.restore(document.state, [4]));
    for (const editor of [left, right]) {
      expect(highlightsOf(editor.view.state, 'search')).toHaveLength(1);
      expect(bookmarks.positions(editor.view.state)).toEqual([4]);
    }
    document.configure(
      setViewOptions({
        wrap: true,
        invisibles: false,
        tabSize: 4,
        indentWithTabs: false,
        minimap: false,
      }),
    );
    for (const editor of [left, right])
      expect(editor.view.contentDOM).toHaveClass('cm-lineWrapping');
  });

  it('lives on with its history when a view goes away', () => {
    left.claim();
    insert(left, 'x');
    left.show(Document.untitled(2, 'other'));
    expect(texts()).toEqual(['other', 'xone\ntwo']);
    undo(right.view);
    expect(document.state.doc.toString()).toBe('one\ntwo');
    right.show(Document.untitled(3, ''));
    expect(undoDepth(document.state)).toBe(0);
    left.show(document);
    expect(texts()).toEqual(['one\ntwo', '']);
  });
});
