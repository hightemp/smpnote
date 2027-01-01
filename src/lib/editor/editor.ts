import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { EditorState } from '@codemirror/state';
import { drawSelection, EditorView, keymap, lineNumbers } from '@codemirror/view';

/** Creates a plain text editor inside `parent`. The caller must `destroy()` the returned view. */
export function createEditor(parent: HTMLElement, doc = ''): EditorView {
  return new EditorView({
    parent,
    state: EditorState.create({
      doc,
      extensions: [
        lineNumbers(),
        history(),
        drawSelection(),
        EditorState.allowMultipleSelections.of(true),
        EditorView.contentAttributes.of({ 'aria-label': 'Editor' }),
        keymap.of([...defaultKeymap, ...historyKeymap]),
      ],
    }),
  });
}
