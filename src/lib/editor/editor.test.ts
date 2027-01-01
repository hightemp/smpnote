import { undo } from '@codemirror/commands';
import { EditorState } from '@codemirror/state';
import { afterEach, describe, expect, it } from 'vitest';
import { Document } from '../workspace/document.svelte';
import { Editor } from './editor';

let editor: Editor | undefined;
afterEach(() => editor?.destroy());

const untitled = (text = '') => Document.untitled(1, text);

describe('Editor', () => {
  it('shows a document and writes edits back to it', () => {
    const document = untitled('привет\nworld');
    editor = new Editor(window.document.body, document);
    expect(editor.view.state.doc.toString()).toBe('привет\nworld');
    editor.view.dispatch({ changes: { from: 0, insert: '>' } });
    expect(document.state.doc.toString()).toBe('>привет\nworld');
  });

  it('allows several cursors', () => {
    editor = new Editor(window.document.body, untitled());
    expect(editor.view.state.facet(EditorState.allowMultipleSelections)).toBe(true);
  });

  it('keeps cursor and undo history of each document when switching', () => {
    const [a, b] = [untitled('aaa'), untitled('bbb')];
    editor = new Editor(window.document.body, a);
    editor.view.dispatch({ changes: { from: 3, insert: '!' }, selection: { anchor: 2 } });
    editor.show(b);
    editor.view.dispatch({ changes: { from: 0, insert: '?' } });
    editor.show(a);
    expect(editor.view.state.doc.toString()).toBe('aaa!');
    expect(editor.view.state.selection.main.head).toBe(2);
    undo(editor.view);
    expect(a.state.doc.toString()).toBe('aaa');
    expect(b.state.doc.toString()).toBe('?bbb');
  });

  it('picks up changes made to the document elsewhere', () => {
    const document = untitled('a');
    editor = new Editor(window.document.body, document);
    document.state = document.state.update({ changes: { from: 1, insert: 'b' } }).state;
    editor.show(document);
    expect(editor.view.state.doc.toString()).toBe('ab');
  });
});
