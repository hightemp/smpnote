import { closeBrackets, closeBracketsKeymap } from '@codemirror/autocomplete';
import {
  defaultKeymap,
  history,
  historyField,
  historyKeymap,
  indentWithTab,
  redoDepth,
  undoDepth,
} from '@codemirror/commands';
import {
  bracketMatching,
  foldGutter,
  foldKeymap,
  indentOnInput,
  indentUnit,
  type LanguageSupport,
} from '@codemirror/language';
import { Compartment, EditorState, type Extension } from '@codemirror/state';
import {
  crosshairCursor,
  drawSelection,
  EditorView,
  highlightActiveLineGutter,
  keymap,
  lineNumbers,
  rectangularSelection,
} from '@codemirror/view';
import { t } from '../i18n/i18n.svelte';
import { bookmarks } from './bookmarks';
import { highlightLayers } from './highlights';
import { invisibles } from './invisibles';
import { minimap } from './minimap';
import { editorTheme, syntaxTheme } from './theme';

const HISTORY_FIELDS = { history: historyField };
/** Beyond these sizes (in characters) the undo history is not kept between launches. */
const MAX_TEXT = 5_000_000;
const MAX_HISTORY = 2_000_000;
/** Parsing longer texts or lines makes typing slow. */
const LARGE_TEXT = 5_000_000;
const LONG_LINE = 100_000;

const languageSlot = new Compartment();
const optionsSlot = new Compartment();
const readOnlySlot = new Compartment();
const historySlot = new Compartment();

export interface ViewOptions {
  wrap: boolean;
  invisibles: boolean;
  tabSize: number;
  /** For texts that have no indentation of their own. */
  indentWithTabs: boolean;
  minimap: boolean;
}

/** Replaces the language; null means normal text. */
export const setLanguage = (support: LanguageSupport | null) =>
  languageSlot.reconfigure(
    support
      ? [support, syntaxTheme, indentOnInput(), closeBrackets(), keymap.of(closeBracketsKeymap)]
      : [],
  );

export const setReadOnly = (readOnly: boolean) =>
  readOnlySlot.reconfigure(EditorState.readOnly.of(readOnly));

export const setViewOptions = (options: ViewOptions) =>
  optionsSlot.reconfigure([
    options.minimap ? minimap : [],
    options.wrap ? EditorView.lineWrapping : [],
    options.invisibles ? invisibles : [],
    EditorState.tabSize.of(options.tabSize),
    indentUnit.of(options.indentWithTabs ? '\t' : ' '.repeat(options.tabSize)),
  ]);

/** True when a text is too big for features that read all of it on every change. */
export function isLarge(text: string): boolean {
  if (text.length > LARGE_TEXT) return true;
  for (let start = 0, end; start < text.length; start = end + 1) {
    end = text.indexOf('\n', start);
    if (end < 0) end = text.length;
    if (end - start > LONG_LINE) return true;
  }
  return false;
}

/** Guesses the indentation from the beginning of a text; null when it has none. */
export function detectIndent(text: string): string | null {
  const match = /^(\t| {2,8})(?=\S)/m.exec(text.slice(0, 50_000));
  return match?.[1] ?? null;
}

function extensions(text: string, readOnly: boolean): Extension {
  const indent = detectIndent(text);
  return [
    bookmarks,
    lineNumbers(),
    highlightActiveLineGutter(),
    foldGutter(),
    historySlot.of(history()),
    drawSelection(),
    highlightLayers,
    EditorState.allowMultipleSelections.of(true),
    rectangularSelection(),
    crosshairCursor(),
    isLarge(text) ? [] : bracketMatching(),
    readOnlySlot.of(EditorState.readOnly.of(readOnly)),
    // Comes before the options, so the text has the final say.
    indent === null ? [] : indentUnit.of(indent),
    EditorView.contentAttributes.of(() => ({ 'aria-label': t('app.editor') })),
    editorTheme,
    optionsSlot.of([]),
    languageSlot.of([]),
    keymap.of([...foldKeymap, ...defaultKeymap, ...historyKeymap, indentWithTab]),
  ];
}

/**
 * When a document is shown in several views, only one of them keeps the undo history. These effects
 * remove it from a state and add it, with its content, to another.
 */
export const withoutHistory = () => historySlot.reconfigure([]);
export const withHistoryOf = (state: EditorState) => {
  const content = state.field(historyField);
  return historySlot.reconfigure([history(), historyField.init(() => content)]);
};

/** Creates the state of a plain text document with its own undo history. */
export function createState(text = '', readOnly = false): EditorState {
  return EditorState.create({ doc: text, extensions: extensions(text, readOnly) });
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
    return EditorState.fromJSON(json, { extensions: extensions(text, readOnly) }, HISTORY_FIELDS);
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
