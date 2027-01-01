import {
  RangeSet,
  StateEffect,
  StateField,
  type EditorState,
  type Extension,
  type TransactionSpec,
} from '@codemirror/state';
import { EditorView, gutter, GutterMarker } from '@codemirror/view';

export const setBookmarks = StateEffect.define<readonly number[]>();

const marker = new (class extends GutterMarker {
  override elementClass = 'bookmark';
})();

const atLineStarts = (state: EditorState, positions: Iterable<number>) => {
  const starts = new Set([...positions].map((position) => state.doc.lineAt(position).from));
  return RangeSet.of([...starts].sort((a, b) => a - b).map((start) => marker.range(start)));
};

const field = StateField.define<RangeSet<GutterMarker>>({
  create: () => RangeSet.empty,
  update(set, transaction) {
    for (const effect of transaction.effects) {
      if (effect.is(setBookmarks)) return atLineStarts(transaction.state, effect.value);
    }
    if (!transaction.docChanged || set.size === 0) return set;
    const moved: number[] = [];
    set.between(0, transaction.startState.doc.length, (from) => {
      // Text inserted at the start of a line pushes the bookmark along with the line.
      moved.push(transaction.changes.mapPos(from, 1));
    });
    return atLineStarts(transaction.state, moved);
  },
});

/** Offsets of the bookmarked lines. */
export function positions(state: EditorState): number[] {
  const result: number[] = [];
  state.field(field).between(0, state.doc.length, (from) => void result.push(from));
  return result;
}

export const bookmarkedLines = (state: EditorState): number[] =>
  positions(state).map((position) => state.doc.lineAt(position).number);

const toggleAt = (state: EditorState, position: number): TransactionSpec => {
  const { from } = state.doc.lineAt(position);
  const marked = positions(state);
  const next = marked.includes(from) ? marked.filter((p) => p !== from) : [...marked, from];
  return { effects: setBookmarks.of(next) };
};

/** Marks or unmarks the line of the cursor. */
export const toggle = (state: EditorState) => toggleAt(state, state.selection.main.head);

export const clear = (): TransactionSpec => ({ effects: setBookmarks.of([]) });

/** Sets bookmarks from stored offsets, ignoring anything invalid. */
export function restore(state: EditorState, stored: unknown): TransactionSpec {
  const valid = (Array.isArray(stored) ? (stored as unknown[]) : []).filter(
    (p): p is number => Number.isInteger(p) && Number(p) >= 0 && Number(p) <= state.doc.length,
  );
  return { effects: setBookmarks.of(valid) };
}

/** Goes to the next or previous bookmark. */
export function jump(state: EditorState, direction: 1 | -1): TransactionSpec | null {
  const marked = positions(state);
  const line = state.doc.lineAt(state.selection.main.head).from;
  const target =
    direction > 0
      ? (marked.find((p) => p > line) ?? marked[0])
      : (marked.findLast((p) => p < line) ?? marked.at(-1));
  if (target === undefined) return null;
  return { selection: { anchor: target }, scrollIntoView: true, userEvent: 'select' };
}

/** The bookmarked lines as text. */
export const text = (state: EditorState): string =>
  positions(state)
    .map((position) => `${state.doc.lineAt(position).text}\n`)
    .join('');

export function deleteLines(state: EditorState): TransactionSpec | null {
  const { doc } = state;
  const groups: { first: number; last: number }[] = [];
  for (const number of bookmarkedLines(state)) {
    const group = groups.at(-1);
    if (group?.last === number - 1) group.last = number;
    else groups.push({ first: number, last: number });
  }
  if (groups.length === 0) return null;
  const changes = groups.map(({ first, last }) => {
    const { from } = doc.line(first);
    const { to } = doc.line(last);
    if (last < doc.lines) return { from, to: to + 1 };
    return { from: Math.max(0, from - 1), to };
  });
  return { changes, effects: setBookmarks.of([]), userEvent: 'delete.line' };
}

/** Bookmarks with their own gutter; a click there toggles them. */
export const bookmarks: Extension = [
  field,
  gutter({
    class: 'bookmark-gutter',
    markers: (view) => view.state.field(field),
    initialSpacer: () => marker,
    domEventHandlers: {
      mousedown(view, line) {
        view.dispatch(toggleAt(view.state, line.from));
        return true;
      },
    },
  }),
  EditorView.theme({
    '.bookmark-gutter': { width: '14px', cursor: 'pointer' },
    '.bookmark-gutter .bookmark::before': {
      display: 'block',
      width: '8px',
      height: '8px',
      margin: '0.35em 0 0 3px',
      borderRadius: '50%',
      background: 'var(--accent)',
      content: '""',
    },
  }),
];
