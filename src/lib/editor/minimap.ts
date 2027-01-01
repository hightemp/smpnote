import { highlightingFor, syntaxTree } from '@codemirror/language';
import type { Extension } from '@codemirror/state';
import { EditorView, ViewPlugin, type ViewUpdate } from '@codemirror/view';
import { highlightTree } from '@lezer/highlight';
import { THEME_CHANGED } from '../theme/theme';

const WIDTH = 100;
/** Height of a line in the map, including a gap of one pixel. */
const ROW = 3;
const TAB = 4;

/** The line at the top of the map. A text longer than the map moves along while scrolling. */
export function firstLine(map: { lines: number; rows: number; ratio: number }): number {
  return 1 + Math.round(Math.max(0, map.lines - map.rows) * map.ratio);
}

/** Columns covered by the visible characters of `text` between two offsets. */
export function runs(text: string, from: number, to: number): [number, number][] {
  const indent = /^\t*/.exec(text)![0].length * (TAB - 1);
  return [...text.slice(from, to).matchAll(/\S+/g)].map((match) => {
    const start = indent + from + match.index;
    return [start, start + match[0].length];
  });
}

/**
 * An overview of the text beside the scrollbar. It draws only the lines that fit into it and reuses
 * the parse tree of the editor, so its cost does not depend on the size of the text.
 */
class Minimap {
  private readonly canvas = document.createElement('canvas');
  private readonly probe = document.createElement('span');
  private readonly colors = new Map<string, string>();
  private frame = 0;
  private top = 1;

  constructor(private readonly view: EditorView) {
    this.canvas.className = 'minimap';
    this.canvas.ariaHidden = 'true';
    this.probe.style.display = 'none';
    view.dom.append(this.canvas, this.probe);
    view.scrollDOM.addEventListener('scroll', this.schedule);
    window.addEventListener(THEME_CHANGED, this.changeTheme);
    this.canvas.addEventListener('pointerdown', this.startDrag);
    this.canvas.addEventListener('pointermove', this.drag);
    this.schedule();
  }

  update(update: ViewUpdate) {
    const reparsed = syntaxTree(update.startState) !== syntaxTree(update.state);
    if (update.docChanged || update.viewportChanged || update.geometryChanged || reparsed) {
      this.schedule();
    }
  }

  destroy() {
    cancelAnimationFrame(this.frame);
    this.view.scrollDOM.removeEventListener('scroll', this.schedule);
    window.removeEventListener(THEME_CHANGED, this.changeTheme);
    this.canvas.remove();
    this.probe.remove();
  }

  private readonly changeTheme = () => {
    this.colors.clear();
    this.schedule();
  };

  private readonly schedule = () => {
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => this.draw());
  };

  private draw() {
    const { view, canvas } = this;
    const { state, scrollDOM } = view;
    const context = canvas.getContext('2d');
    const height = view.dom.clientHeight;
    if (!context || height === 0) return;
    const scale = window.devicePixelRatio;
    canvas.width = WIDTH * scale;
    canvas.height = height * scale;
    context.scale(scale, scale);

    const { lines } = state.doc;
    const rows = Math.floor(height / ROW);
    const hidden = scrollDOM.scrollHeight - scrollDOM.clientHeight;
    const ratio = hidden > 0 ? Math.min(1, scrollDOM.scrollTop / hidden) : 0;
    this.top = firstLine({ lines, rows, ratio });
    const bottom = Math.min(lines, this.top + rows);

    const visible = (y: number) => {
      const block = view.lineBlockAtHeight(y - view.documentPadding.top);
      return state.doc.lineAt(block.from).number;
    };
    const start = visible(scrollDOM.scrollTop);
    const end = visible(scrollDOM.scrollTop + scrollDOM.clientHeight);
    context.fillStyle = this.color('minimap-window');
    context.fillRect(0, (start - this.top) * ROW, WIDTH, (end - start + 1) * ROW);

    const texts: { from: number; text: string }[] = [];
    context.fillStyle = this.color('');
    for (let number = this.top; number <= bottom; number++) {
      const { from, to } = state.doc.line(number);
      const text = state.sliceDoc(from, Math.min(to, from + WIDTH));
      texts.push({ from, text });
      this.bars(context, number, text, 0, text.length);
    }
    const style = (tags: Parameters<typeof highlightingFor>[1]) => highlightingFor(state, tags);
    const paint = (from: number, to: number, classes: string) => {
      context.fillStyle = this.color(classes);
      const first = state.doc.lineAt(from).number;
      const last = state.doc.lineAt(to).number;
      for (let number = Math.max(first, this.top); number <= Math.min(last, bottom); number++) {
        const line = texts[number - this.top]!;
        this.bars(context, number, line.text, Math.max(0, from - line.from), to - line.from);
      }
    };
    const range = [state.doc.line(this.top).from, state.doc.line(bottom).to] as const;
    highlightTree(syntaxTree(state), { style }, paint, ...range);
  }

  private bars(
    context: CanvasRenderingContext2D,
    number: number,
    text: string,
    from: number,
    to: number,
  ) {
    const y = (number - this.top) * ROW;
    for (const [start, end] of runs(text, from, to)) {
      context.fillRect(start, y, end - start, ROW - 1);
    }
  }

  /** The text color that the given CSS classes produce in the current theme. */
  private color(classes: string): string {
    let color = this.colors.get(classes);
    if (!color) {
      this.probe.className = classes;
      this.probe.style.display = '';
      color = getComputedStyle(this.probe).color;
      this.probe.style.display = 'none';
      this.colors.set(classes, color);
    }
    return color;
  }

  private readonly startDrag = (event: PointerEvent) => {
    if (event.button !== 0) return;
    event.preventDefault();
    this.canvas.setPointerCapture(event.pointerId);
    this.scrollTo(event.offsetY);
  };

  private readonly drag = (event: PointerEvent) => {
    if (this.canvas.hasPointerCapture(event.pointerId)) this.scrollTo(event.offsetY);
  };

  private scrollTo(y: number) {
    const { doc } = this.view.state;
    const number = Math.min(doc.lines, Math.max(1, this.top + Math.floor(y / ROW)));
    const block = this.view.lineBlockAt(doc.line(number).from);
    this.view.scrollDOM.scrollTop = block.top - this.view.scrollDOM.clientHeight / 2;
  }
}

export const minimap: Extension = [
  ViewPlugin.fromClass(Minimap),
  EditorView.theme({
    '.cm-scroller': { marginRight: `${WIDTH}px` },
    '.minimap': {
      position: 'absolute',
      top: '0',
      right: '0',
      width: `${WIDTH}px`,
      height: '100%',
      boxSizing: 'border-box',
      cursor: 'default',
    },
    '.minimap-window': { color: 'var(--hover)' },
  }),
];
