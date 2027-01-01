import type { EditorState, TransactionSpec } from '@codemirror/state';
import { compile, findMatches } from '../search/engine';
import { highlightsOf, MARK_COLORS, setHighlights } from './highlights';

/** Marks every occurrence of the selected text, or of the word at the cursor, with a color. */
export function markOccurrences(state: EditorState, color: number): TransactionSpec | null {
  const { main } = state.selection;
  const range = main.empty ? state.wordAt(main.head) : main;
  if (!range) return null;
  const pattern = compile({
    search: state.sliceDoc(range.from, range.to),
    mode: 'normal',
    caseSensitive: true,
    wholeWord: main.empty,
  });
  if (!pattern.ok) return null;
  const name = `mark-${color}`;
  const { matches } = findMatches(state.doc.toString(), pattern.regexp);
  const known = new Set(matches.map(({ from }) => from));
  const ranges = [...matches, ...highlightsOf(state, name).filter(({ from }) => !known.has(from))];
  return {
    effects: setHighlights.of({ name, ranges: ranges.sort((a, b) => a.from - b.from) }),
  };
}

export const clearMarks = (): TransactionSpec => ({
  effects: MARK_COLORS.map((color) => setHighlights.of({ name: `mark-${color}`, ranges: [] })),
});
