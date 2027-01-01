import { SearchCursor } from '@codemirror/search';
import {
  CharCategory,
  EditorSelection,
  RangeSet,
  RangeValue,
  StateEffect,
  StateField,
  type EditorState,
  type Extension,
} from '@codemirror/state';
import { layer, RectangleMarker, type EditorView, type ViewUpdate } from '@codemirror/view';

export interface TextRange {
  from: number;
  to: number;
}

export const MARK_COLORS = [1, 2, 3, 4, 5] as const;
const MARKS = MARK_COLORS.map((color) => `mark-${color}`);

const value = new (class extends RangeValue {})();

/** Replaces all highlights with the given name: `search` or `mark-1` to `mark-5`. */
export const setHighlights = StateEffect.define<{ name: string; ranges: readonly TextRange[] }>();

const highlightField = StateField.define<Record<string, RangeSet<RangeValue>>>({
  create: () => ({}),
  update(sets, transaction) {
    if (transaction.docChanged) {
      sets = Object.fromEntries(
        Object.entries(sets).map(([name, set]) => [name, set.map(transaction.changes)]),
      );
    }
    for (const effect of transaction.effects) {
      if (!effect.is(setHighlights)) continue;
      const { name, ranges } = effect.value;
      const set = RangeSet.of(
        ranges.filter((r) => r.to > r.from).map((r) => value.range(r.from, r.to)),
      );
      sets = { ...sets, [name]: set };
    }
    return sets;
  },
});

export function highlightsOf(state: EditorState, name: string): TextRange[] {
  const result: TextRange[] = [];
  state.field(highlightField)[name]?.between(0, state.doc.length, (from, to) => {
    if (to > from) result.push({ from, to });
  });
  return result;
}

/** Other places where the selected word occurs, limited to the given ranges. */
export function wordOccurrences(state: EditorState, visible: readonly TextRange[]): TextRange[] {
  const { main } = state.selection;
  if (main.empty || main.to - main.from > 200) return [];
  const isWord = (from: number, to: number) => {
    const text = state.sliceDoc(from, to);
    const inside = state.charCategorizer(from);
    const at = (position: number) =>
      position >= 0 && position < state.doc.length
        ? inside(state.sliceDoc(position, position + 1))
        : CharCategory.Space;
    return (
      [...text].every((char) => inside(char) === CharCategory.Word) &&
      at(from - 1) !== CharCategory.Word &&
      at(to) !== CharCategory.Word
    );
  };
  if (!isWord(main.from, main.to)) return [];
  const result: TextRange[] = [];
  const word = state.sliceDoc(main.from, main.to);
  for (const { from, to } of visible) {
    for (const match of new SearchCursor(state.doc, word, from, to)) {
      if (match.from !== main.from && isWord(match.from, match.to)) result.push(match);
    }
  }
  return result;
}

const redraw = (update: ViewUpdate) =>
  update.docChanged ||
  update.selectionSet ||
  update.viewportChanged ||
  update.geometryChanged ||
  update.startState.field(highlightField) !== update.state.field(highlightField);

const rectangles = (view: EditorView, name: string, { from, to }: TextRange) =>
  RectangleMarker.forRange(view, name, EditorSelection.range(from, to));

function highlightLayer(className: string, names: readonly string[]): Extension {
  return layer({
    above: false,
    class: className,
    update: redraw,
    markers(view) {
      const markers: RectangleMarker[] = [];
      for (const name of names) {
        const set = view.state.field(highlightField)[name];
        for (const visible of view.visibleRanges) {
          set?.between(visible.from, visible.to, (from, to) => {
            if (to > from) markers.push(...rectangles(view, `highlight-${name}`, { from, to }));
          });
        }
      }
      return markers;
    },
  });
}

const wordLayer = layer({
  above: false,
  class: 'word-layer',
  update: redraw,
  markers: (view) =>
    wordOccurrences(view.state, view.visibleRanges).flatMap((range) =>
      rectangles(view, 'highlight-word', range),
    ),
});

const activeLineLayer = layer({
  above: false,
  class: 'line-layer',
  update: redraw,
  markers(view) {
    const blocks = new Map(
      view.state.selection.ranges.map(({ head }) => {
        const block = view.lineBlockAt(head);
        return [block.from, block];
      }),
    );
    const width = view.contentDOM.offsetLeft + view.contentDOM.offsetWidth;
    return [...blocks.values()].map(
      ({ top, height }) =>
        new RectangleMarker('highlight-line', 0, top + view.documentPadding.top, width, height),
    );
  },
});

/**
 * Backgrounds drawn as layers of their own. CodeMirror paints the selection below the text, so a
 * background that belongs to the text would cover it. Must follow `drawSelection()`: layers that
 * come later lie deeper.
 */
export const highlightLayers: Extension = [
  highlightField,
  highlightLayer('search-layer', ['search']),
  highlightLayer('mark-layer', MARKS),
  wordLayer,
  activeLineLayer,
];
