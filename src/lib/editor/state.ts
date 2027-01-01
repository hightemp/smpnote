import {
  defaultKeymap,
  history,
  historyField,
  historyKeymap,
  indentWithTab,
  redoDepth,
  undoDepth,
} from '@codemirror/commands';
import { EditorState, type Extension } from '@codemirror/state';
import { drawSelection, EditorView, keymap, lineNumbers } from '@codemirror/view';

const HISTORY_FIELDS = { history: historyField };
/** Beyond these sizes (in characters) the undo history is not kept between launches. */
const MAX_TEXT = 5_000_000;
const MAX_HISTORY = 2_000_000;

function extensions(readOnly: boolean): Extension {
  return [
    lineNumbers(),
    history(),
    drawSelection(),
    EditorState.allowMultipleSelections.of(true),
    EditorState.readOnly.of(readOnly),
    EditorView.contentAttributes.of({ 'aria-label': 'Editor' }),
    keymap.of([...defaultKeymap, ...historyKeymap, indentWithTab]),
  ];
}

/** Creates the state of a plain text document with its own undo history. */
export function createState(text = '', readOnly = false): EditorState {
  return EditorState.create({ doc: text, extensions: extensions(readOnly) });
}

/** Returns the undo history as a string, or null when it is empty or too large to keep. */
export function serializeHistory(state: EditorState): string | null {
  if (undoDepth(state) + redoDepth(state) === 0 || state.doc.length > MAX_TEXT) return null;
  const { history } = state.toJSON(HISTORY_FIELDS) as { history: unknown };
  const serialized = JSON.stringify(history);
  return serialized.length > MAX_HISTORY ? null : serialized;
}

/** Recreates a state. Damaged history or selection is dropped; the text always survives. */
export function restoreState(
  text: string,
  readOnly: boolean,
  selection: unknown,
  serializedHistory: string | null,
): EditorState {
  const start = { ranges: [{ anchor: 0, head: 0 }], main: 0 };
  const attempt = (selection: unknown, history: string | null) => {
    const json = {
      doc: text,
      selection,
      ...(history && { history: JSON.parse(history) as unknown }),
    };
    return EditorState.fromJSON(json, { extensions: extensions(readOnly) }, HISTORY_FIELDS);
  };
  for (const [s, h] of [
    [selection ?? start, serializedHistory],
    [selection ?? start, null],
    [start, serializedHistory],
  ] as const) {
    try {
      return attempt(s, h);
    } catch {
      // Try again with less.
    }
  }
  return createState(text, readOnly);
}
