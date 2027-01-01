import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { EditorView } from '@codemirror/view';
import { tags } from '@lezer/highlight';
import { MARK_COLORS } from './highlights';

/** All colors come from the theme through CSS variables, so a switch needs no new state. */
export const editorTheme = EditorView.theme({
  '&': {
    height: '100%',
    backgroundColor: 'var(--editor)',
    color: 'var(--editor-text)',
    fontSize: 'var(--editor-font-size, 14px)',
  },
  '&.cm-focused': { outline: 'none' },
  '.cm-scroller': {
    fontFamily: 'var(--editor-font, monospace)',
    lineHeight: '1.45',
  },
  '.cm-content': { caretColor: 'var(--editor-text)', cursor: 'text' },
  '.cm-cursor': { borderLeftColor: 'var(--editor-text)', borderLeftWidth: '2px' },
  '.cm-gutters': {
    border: 'none',
    backgroundColor: 'var(--gutter)',
    color: 'var(--line-number)',
  },
  '.cm-activeLineGutter': { backgroundColor: 'transparent', color: 'var(--editor-text)' },
  '.cm-lineNumbers .cm-gutterElement': { padding: '0 4px 0 12px' },
  '.cm-foldGutter .cm-gutterElement': { padding: '0 4px', cursor: 'pointer' },
  '.cm-foldPlaceholder': {
    border: '1px solid var(--border)',
    backgroundColor: 'transparent',
    color: 'var(--line-number)',
  },
  // Outlined rather than filled: a background would cover the selection.
  '&.cm-focused .cm-matchingBracket, .cm-matchingBracket': {
    outline: '1px solid var(--line-number)',
    backgroundColor: 'transparent',
  },
  '&.cm-focused .cm-nonmatchingBracket, .cm-nonmatchingBracket': {
    outline: '1px solid var(--dirty)',
    backgroundColor: 'transparent',
  },
  '.cm-selectionBackground, &.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground':
    { background: 'var(--selection)' },
  '.highlight-line': { backgroundColor: 'var(--active-line)' },
  '.highlight-word': { backgroundColor: 'var(--word-match)', borderRadius: '2px' },
  '.highlight-search': { backgroundColor: 'var(--match)', borderRadius: '2px' },
  ...Object.fromEntries(
    MARK_COLORS.map((color) => [
      `.highlight-mark-${color}`,
      { backgroundColor: `var(--mark${color})`, borderRadius: '2px' },
    ]),
  ),
});

const color = (name: string) => `var(--syntax-${name})`;

export const syntaxTheme = syntaxHighlighting(
  HighlightStyle.define([
    { tag: [tags.keyword, tags.modifier, tags.operatorKeyword], color: color('keyword') },
    { tag: [tags.string, tags.special(tags.string), tags.character], color: color('string') },
    { tag: [tags.regexp, tags.escape], color: color('regexp') },
    { tag: [tags.number, tags.bool, tags.null, tags.atom, tags.unit], color: color('number') },
    { tag: tags.comment, color: color('comment'), fontStyle: 'italic' },
    {
      tag: [tags.function(tags.variableName), tags.function(tags.propertyName), tags.macroName],
      color: color('function'),
    },
    { tag: [tags.typeName, tags.className, tags.namespace], color: color('type') },
    { tag: [tags.propertyName, tags.attributeName, tags.labelName], color: color('property') },
    { tag: [tags.tagName, tags.angleBracket], color: color('tag') },
    { tag: [tags.meta, tags.processingInstruction, tags.annotation], color: color('meta') },
    { tag: tags.heading, color: color('keyword'), fontWeight: 'bold' },
    { tag: [tags.link, tags.url], color: color('link'), textDecoration: 'underline' },
    { tag: tags.strong, fontWeight: 'bold' },
    { tag: tags.emphasis, fontStyle: 'italic' },
    { tag: tags.strikethrough, textDecoration: 'line-through' },
    { tag: tags.inserted, color: color('string') },
    { tag: tags.deleted, color: color('invalid') },
    { tag: tags.invalid, color: color('invalid') },
  ]),
);
