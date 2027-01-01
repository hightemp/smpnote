import type { EditorState, TransactionSpec } from '@codemirror/state';

/** Returns the change to make, or null when there is nothing to do. */
export type Operation = (state: EditorState) => TransactionSpec | null;

/**
 * Lines to work on: those touched by the selection, or the whole text without one. A selection that
 * ends at the start of a line does not include that line.
 */
function scope(state: EditorState): { from: number; to: number } {
  const { main } = state.selection;
  const { doc } = state;
  if (!main.empty) {
    const last = doc.lineAt(main.to);
    const to = main.to === last.from && last.from > main.from ? last.from - 1 : last.to;
    return { from: doc.lineAt(main.from).from, to };
  }
  // The empty line after a final line break is not a line of its own.
  const last = doc.line(doc.lines);
  return { from: 0, to: last.length === 0 && doc.lines > 1 ? last.from - 1 : doc.length };
}

const onLines =
  (transform: (lines: string[]) => string[]): Operation =>
  (state) => {
    const { from, to } = scope(state);
    const before = state.sliceDoc(from, to);
    const after = transform(before.split('\n')).join('\n');
    if (after === before) return null;
    return {
      changes: { from, to, insert: state.toText(after) },
      selection: state.selection.main.empty
        ? undefined
        : { anchor: from, head: from + after.length },
      userEvent: 'input.lines',
    };
  };

const compare = (a: string, b: string) => a.localeCompare(b);

export const sortAscending = onLines((lines) => lines.toSorted(compare));
export const sortDescending = onLines((lines) => lines.toSorted((a, b) => compare(b, a)));
export const removeDuplicates = onLines((lines) => [...new Set(lines)]);
export const removeEmpty = onLines((lines) => lines.filter((line) => line.trim() !== ''));
export const join = onLines((lines) => [
  lines.map((line, index) => (index === 0 ? line.trimEnd() : line.trim())).join(' '),
]);

/** Changes only the ends of lines, so that bookmarks and marks stay where they are. */
export const trimTrailing: Operation = (state) => {
  const { from, to } = scope(state);
  const changes = [...state.sliceDoc(from, to).matchAll(/[^\S\n]+$/gm)].map((match) => ({
    from: from + match.index,
    to: from + match.index + match[0].length,
  }));
  return changes.length > 0 ? { changes, userEvent: 'delete.trim' } : null;
};

const onSelection =
  (transform: (text: string) => string): Operation =>
  (state) => {
    if (state.selection.ranges.every((range) => range.empty)) return null;
    const { changes } = state.changeByRange((range) => ({
      changes: {
        from: range.from,
        to: range.to,
        insert: transform(state.sliceDoc(range.from, range.to)),
      },
      range,
    }));
    const selection = state.selection.map(changes);
    const extended = state.selection.ranges.map((range) => ({
      from: changes.mapPos(range.from, -1),
      to: changes.mapPos(range.to, 1),
    }));
    return {
      changes,
      selection: selection.ranges.reduce(
        (result, range, index) =>
          result.replaceRange(range.extend(extended[index]!.from, extended[index]!.to), index),
        selection,
      ),
      userEvent: 'input.case',
    };
  };

export const upperCase = onSelection((text) => text.toUpperCase());
export const lowerCase = onSelection((text) => text.toLowerCase());
export const titleCase = onSelection((text) =>
  text.toLowerCase().replace(/(?<![\p{L}\p{N}'’])\p{L}/gu, (letter) => letter.toUpperCase()),
);
export const invertCase = onSelection((text) =>
  [...text]
    .map((char) => (char === char.toLowerCase() ? char.toUpperCase() : char.toLowerCase()))
    .join(''),
);
