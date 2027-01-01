import { undo } from '@codemirror/commands';
import { EditorState } from '@codemirror/state';
import { afterEach, describe, expect, it } from 'vitest';
import type { EditorView } from '@codemirror/view';
import { createEditor } from './editor';

let view: EditorView | undefined;
afterEach(() => view?.destroy());

function mount(doc = ''): EditorView {
  view = createEditor(document.body, doc);
  return view;
}

describe('createEditor', () => {
  it('shows the initial document', () => {
    expect(mount('привет\nworld').state.doc.toString()).toBe('привет\nworld');
  });

  it('supports undo', () => {
    const editor = mount('a');
    editor.dispatch({ changes: { from: 1, insert: 'b' } });
    undo(editor);
    expect(editor.state.doc.toString()).toBe('a');
  });

  it('allows several cursors', () => {
    expect(mount().state.facet(EditorState.allowMultipleSelections)).toBe(true);
  });
});
