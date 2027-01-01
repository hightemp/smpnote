import { Annotation, type StateEffect, type Transaction } from '@codemirror/state';
import { setBookmarks } from './bookmarks';
import { setHighlights } from './highlights';

/** Marks transactions that repeat in one view what already happened in another. */
export const synced = Annotation.define<boolean>();

/** Effects that belong to the document rather than to a single view. */
const sharedEffects = ({ effects }: Transaction): StateEffect<unknown>[] =>
  effects.filter((effect) => effect.is(setHighlights) || effect.is(setBookmarks));

export const concernsDocument = (transaction: Transaction): boolean =>
  transaction.docChanged || sharedEffects(transaction).length > 0;

/** What other views of the same document have to repeat. */
export const repeat = (transaction: Transaction) => ({
  changes: transaction.changes,
  effects: sharedEffects(transaction),
  annotations: synced.of(true),
});
