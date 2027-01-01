import { EditorSelection, type EditorState } from '@codemirror/state';

/**
 * Text to copy and the ranges it came from. Like the editor's own Ctrl+C, this takes whole lines
 * when nothing is selected.
 */
export function clipboardText(state: EditorState): { text: string; from: [number, number][] } {
  const selected = state.selection.ranges.filter((range) => !range.empty);
  if (selected.length > 0) {
    return {
      text: selected.map(({ from, to }) => state.sliceDoc(from, to)).join('\n'),
      from: selected.map(({ from, to }) => [from, to]),
    };
  }
  const lines = new Map(
    state.selection.ranges.map(({ head }) => {
      const line = state.doc.lineAt(head);
      return [line.from, line];
    }),
  );
  return {
    text: [...lines.values()].map((line) => `${line.text}\n`).join(''),
    from: [...lines.values()].map((line) => [line.from, Math.min(line.to + 1, state.doc.length)]),
  };
}

/** Inserts text at every cursor, or one line per cursor when the numbers match. */
export function insertClipboard(state: EditorState, text: string) {
  const content = state.toText(text);
  const spread =
    state.selection.ranges.length > 1 && content.lines === state.selection.ranges.length;
  let line = 0;
  const spec = state.changeByRange((range) => {
    const insert = spread ? state.toText(content.line(++line).text) : content;
    return {
      changes: { from: range.from, to: range.to, insert },
      range: EditorSelection.cursor(range.from + insert.length),
    };
  });
  return state.update(spec, { userEvent: 'input.paste', scrollIntoView: true });
}
