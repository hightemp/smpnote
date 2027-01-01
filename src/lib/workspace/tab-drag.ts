export interface Span {
  left: number;
  width: number;
}

/**
 * Where a dragged tab would land. `left` is the current left edge of the dragged tab; a neighbour
 * gives way once the leading edge passes its middle.
 */
export function dropIndex(tabs: Span[], dragged: number, left: number): number {
  const right = left + tabs[dragged]!.width;
  const middle = ({ left, width }: Span) => left + width / 2;
  const before = tabs.slice(0, dragged).filter((tab) => middle(tab) < left).length;
  const after = tabs.slice(dragged + 1).filter((tab) => middle(tab) < right).length;
  return after > 0 ? dragged + after : before;
}
