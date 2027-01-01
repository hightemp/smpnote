import { EditorSelection, EditorState } from '@codemirror/state';
import { describe, expect, it } from 'vitest';
import * as lines from './lines';
import { insertColumn, type ColumnContent } from './column';

const create = (doc: string, from = 0, to = from) =>
  EditorState.create({ doc, selection: EditorSelection.range(from, to) });
const run = (operation: lines.Operation, doc: string, from?: number, to?: number) =>
  create(doc, from, to)
    .update(operation(create(doc, from, to)) ?? {})
    .state.doc.toString();

describe('line operations', () => {
  it('work on the whole text without a selection and on touched lines with one', () => {
    expect(run(lines.sortAscending, 'c\na\nb')).toBe('a\nb\nc');
    expect(run(lines.sortAscending, 'c\nb\na\nx', 0, 3)).toBe('b\nc\na\nx');
    expect(run(lines.sortAscending, 'b\na\nx', 0, 4)).toBe('a\nb\nx');
  });
  it('keep the line break at the end of the text in place', () => {
    expect(run(lines.sortDescending, 'a\nc\nb\n')).toBe('c\nb\na\n');
  });
  it('sort by the rules of the language', () => {
    expect(run(lines.sortAscending, 'я\nё\nж\nе')).toBe('е\nё\nж\nя');
  });
  it('clean up lines', () => {
    expect(run(lines.removeDuplicates, 'a\nb\na\nb')).toBe('a\nb');
    expect(run(lines.removeEmpty, 'a\n\n  \nb\n')).toBe('a\nb\n');
    expect(run(lines.trimTrailing, 'a  \n\tb\t\nc')).toBe('a\n\tb\nc');
    expect(run(lines.join, 'a\n  b\nc', 0, 5)).toBe('a b\nc');
  });
  it('do nothing when there is nothing to change', () => {
    expect(lines.sortAscending(create('a\nb'))).toBeNull();
    expect(lines.trimTrailing(create('a'))).toBeNull();
  });
});

describe('letter case', () => {
  it.each([
    [lines.upperCase, 'ПРИВЕТ МИР'],
    [lines.lowerCase, 'привет мир'],
    [lines.titleCase, 'Привет Мир'],
    [lines.invertCase, 'ПРИВЕТ мИР'],
  ])('%o', (operation, expected) => {
    expect(run(operation, 'привет Мир', 0, 10)).toBe(expected);
  });
  it('needs a selection', () => expect(lines.upperCase(create('a'))).toBeNull());
  it('keeps the selection when the length changes', () => {
    const state = create('straße', 0, 6);
    const next = state.update(lines.upperCase(state)!).state;
    expect(next.sliceDoc(next.selection.main.from, next.selection.main.to)).toBe('STRASSE');
  });
});

describe('column editor', () => {
  const insert = (doc: string, content: ColumnContent, from: number, to = from) =>
    create(doc, from, to)
      .update(insertColumn(create(doc, from, to), content)!)
      .state.doc.toString();

  it('inserts text from the cursor down and pads short lines', () => {
    expect(insert('abc\n\nabc', { kind: 'text', text: '|' }, 2)).toBe('ab|c\n  |\nab|c');
  });
  it('inserts numbers into the selected lines', () => {
    const numbers = { kind: 'number', start: 8, step: 2, pad: true, base: 10 } as const;
    expect(insert('a\nb\nc\nd', numbers, 0, 4)).toBe('08a\n10b\n12c\nd');
    expect(insert('a\nb', { ...numbers, pad: false, base: 16 }, 0, 2)).toBe('8a\nab');
    expect(insert('a\nb', { ...numbers, start: 0, step: -1 }, 0, 2)).toBe('00a\n-1b');
  });
});
