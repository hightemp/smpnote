import { RangeSetBuilder, type Extension } from '@codemirror/state';
import {
  Decoration,
  EditorView,
  highlightWhitespace,
  ViewPlugin,
  type DecorationSet,
  type ViewUpdate,
} from '@codemirror/view';

const lineEnd = Decoration.line({ class: 'line-end' });
// An empty line holds a <br>, after which the sign would wrap onto a second row.
const emptyLineEnd = Decoration.line({ class: 'line-end-empty' });

function decorate(view: EditorView): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  const { doc } = view.state;
  for (const { from, to } of view.visibleRanges) {
    for (let line = doc.lineAt(from); ; line = doc.line(line.number + 1)) {
      // The last line has no line break.
      if (line.number < doc.lines) {
        builder.add(line.from, line.from, line.length > 0 ? lineEnd : emptyLineEnd);
      }
      if (line.to >= to || line.number === doc.lines) break;
    }
  }
  return builder.finish();
}

const lineEnds = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;
    constructor(view: EditorView) {
      this.decorations = decorate(view);
    }
    update(update: ViewUpdate) {
      if (update.docChanged || update.viewportChanged) this.decorations = decorate(update.view);
    }
  },
  { decorations: (plugin) => plugin.decorations },
);

/** Shows spaces, tabs and line breaks. */
export const invisibles: Extension = [
  highlightWhitespace(),
  lineEnds,
  EditorView.theme({
    '.line-end::after, .line-end-empty::before': { content: '"¬"', color: 'var(--line-number)' },
  }),
];
