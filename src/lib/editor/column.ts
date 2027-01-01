import type { EditorState, TransactionSpec } from '@codemirror/state';

export type ColumnContent =
  | { kind: 'text'; text: string }
  | { kind: 'number'; start: number; step: number; base: number; pad: boolean };

function numbers(count: number, content: ColumnContent & { kind: 'number' }): string[] {
  const values = Array.from({ length: count }, (_, i) =>
    (content.start + i * content.step).toString(content.base),
  );
  if (!content.pad) return values;
  const width = Math.max(...values.map((value) => value.length));
  return values.map((value) =>
    value.startsWith('-')
      ? `-${value.slice(1).padStart(width - 1, '0')}`
      : value.padStart(width, '0'),
  );
}

/**
 * Inserts text or a sequence of numbers as a column: at every cursor when there are several, else
 * in the selected lines, else from the cursor to the end of the text. Short lines are padded.
 */
export function insertColumn(state: EditorState, content: ColumnContent): TransactionSpec {
  const { doc, selection } = state;
  const { main, ranges } = selection;
  const places: { from: number; to: number; padding: string }[] = [];
  if (ranges.length > 1) {
    for (const { from, to } of ranges) places.push({ from, to, padding: '' });
  } else {
    const first = doc.lineAt(main.from);
    const last = main.empty ? doc.line(doc.lines) : doc.lineAt(main.to);
    const column = Math.min(main.from - first.from, main.empty ? Infinity : main.to - last.from);
    for (let number = first.number; number <= last.number; number++) {
      const line = doc.line(number);
      const at = Math.min(line.from + column, line.to);
      places.push({ from: at, to: at, padding: ' '.repeat(column - (at - line.from)) });
    }
  }
  const inserts =
    content.kind === 'text' ? places.map(() => content.text) : numbers(places.length, content);
  return {
    changes: places.map(({ from, to, padding }, i) => ({
      from,
      to,
      insert: padding + inserts[i]!,
    })),
    userEvent: 'input.column',
  };
}
