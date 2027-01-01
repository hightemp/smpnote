import type { EditorState } from '@codemirror/state';

/** Counting characters of a very long text would slow down every key press. */
const MAX_COUNTED = 1_000_000;

const length = (text: string) =>
  text.length - (text.match(/[\uD800-\uDBFF][\uDC00-\uDFFF]/g)?.length ?? 0);

/** 1-based position of the main cursor, counted in characters rather than UTF-16 units. */
export function cursorPosition(state: EditorState): { line: number; column: number } {
  const { head } = state.selection.main;
  const line = state.doc.lineAt(head);
  const before = head - line.from;
  const exact = before <= MAX_COUNTED;
  return {
    line: line.number,
    column: 1 + (exact ? length(state.sliceDoc(line.from, head)) : before),
  };
}

/** Number of selected characters. */
export function countCharacters(state: EditorState): number {
  const units = state.selection.ranges.reduce((sum, { from, to }) => sum + to - from, 0);
  if (units > MAX_COUNTED) return units;
  return state.selection.ranges.reduce(
    (sum, { from, to }) => sum + length(state.sliceDoc(from, to)),
    0,
  );
}
