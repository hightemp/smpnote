import { EditorSelection } from '@codemirror/state';
import { afterEach, describe, expect, it } from 'vitest';
import { Document } from '../workspace/document.svelte';
import { Editor } from './editor';
import { highlightsOf, setHighlights, wordOccurrences } from './highlights';
import { createState } from './state';

let editor: Editor | undefined;
afterEach(() => editor?.destroy());

describe('layers', () => {
  it('are stacked so that nothing ever covers the selection', () => {
    editor = new Editor(document.body, Document.untitled(1, 'text'));
    const depth = (name: string) => {
      const layer = editor!.view.dom.querySelector<HTMLElement>(`.cm-layer.${name}`);
      expect(layer, name).not.toBeNull();
      return Number(layer!.style.zIndex);
    };
    const order = [
      'cm-cursorLayer',
      'cm-selectionLayer',
      'search-layer',
      'mark-layer',
      'word-layer',
      'line-layer',
    ];
    const depths = order.map(depth);
    expect(depths).toEqual([...depths].sort((a, b) => b - a));
    expect(new Set(depths).size).toBe(order.length);
    expect(depths[0]).toBeGreaterThan(0);
    expect(depths[1]).toBeLessThan(0);
  });

  it('replace the built-in backgrounds, which would cover it', () => {
    editor = new Editor(document.body, Document.untitled(1, 'text'));
    expect(editor.view.dom.querySelector('.cm-activeLine, .cm-selectionMatch')).toBeNull();
  });
});

describe('highlights', () => {
  const ranges = (state: ReturnType<typeof createState>, name: string) =>
    highlightsOf(state, name).map(({ from, to }) => [from, to]);

  it('follow the text while it is edited', () => {
    let state = createState('one two one');
    const effects = setHighlights.of({
      name: 'search',
      ranges: [
        { from: 0, to: 3 },
        { from: 8, to: 11 },
      ],
    });
    state = state.update({ effects }).state;
    state = state.update({ changes: { from: 4, to: 8, insert: '' } }).state;
    expect(ranges(state, 'search')).toEqual([
      [0, 3],
      [4, 7],
    ]);
    expect(ranges(state, 'mark-1')).toEqual([]);
    state = state.update({ effects: setHighlights.of({ name: 'search', ranges: [] }) }).state;
    expect(ranges(state, 'search')).toEqual([]);
  });
});

describe('occurrences of the selected word', () => {
  const find = (doc: string, from: number, to: number) => {
    const state = createState(doc).update({ selection: EditorSelection.range(from, to) }).state;
    return wordOccurrences(state, [{ from: 0, to: doc.length }]).map((range) => range.from);
  };
  it('are found only as whole words', () => {
    expect(find('дом домик дом', 0, 3)).toEqual([10]);
  });
  it('are not searched for parts of words or several words', () => {
    expect(find('дом домик дом', 0, 2)).toEqual([]);
    expect(find('a b a b', 0, 3)).toEqual([]);
    expect(find('a a', 0, 0)).toEqual([]);
  });
});
