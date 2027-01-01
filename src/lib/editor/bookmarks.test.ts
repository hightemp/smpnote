import { expect, it } from 'vitest';
import * as bookmarks from './bookmarks';
import { createState } from './state';

const at = (doc: string, position: number) =>
  createState(doc).update({ selection: { anchor: position } }).state;

it('mark lines, follow edits and can be removed', () => {
  let state = at('a\nb\nc', 2);
  state = state.update(bookmarks.toggle(state)).state;
  expect(bookmarks.bookmarkedLines(state)).toEqual([2]);
  state = state.update({ changes: { from: 0, insert: 'new\n' } }).state;
  expect(bookmarks.bookmarkedLines(state)).toEqual([3]);
  state = state.update(bookmarks.toggle(state)).state;
  expect(bookmarks.bookmarkedLines(state)).toEqual([]);
});

it('are visited in both directions, wrapping around', () => {
  let state = at('a\nb\nc\nd', 0);
  state = state.update(bookmarks.restore(state, [2, 6])).state;
  const visit = (direction: 1 | -1) => {
    state = state.update(bookmarks.jump(state, direction)!).state;
    return state.doc.lineAt(state.selection.main.head).number;
  };
  expect([visit(1), visit(1), visit(1), visit(-1)]).toEqual([2, 4, 2, 4]);
  expect(bookmarks.jump(createState('a'), 1)).toBeNull();
});

it('give access to the marked lines', () => {
  let state = at('a\nb\nc', 0);
  state = state.update(bookmarks.restore(state, [0, 4])).state;
  expect(bookmarks.text(state)).toBe('a\nc\n');
  expect(state.update(bookmarks.deleteLines(state)!).state.doc.toString()).toBe('b');
  expect(bookmarks.positions(state)).toEqual([0, 4]);
});

it('ignore damaged positions', () => {
  const state = createState('abc');
  expect(
    bookmarks.positions(state.update(bookmarks.restore(state, [-1, 99, 1, 'x'])).state),
  ).toEqual([0]);
});
