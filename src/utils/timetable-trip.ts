/** Geometry for scrolling a trip column into view, all in pixels. */
export interface TripColumnScrollInput {
  /** Column's left edge in the scroll container's content. */
  columnLeft: number;
  columnWidth: number;
  /** Sticky label column covering the container's left edge. */
  frozenWidth: number;
  /** Container's visible width (clientWidth). */
  viewportWidth: number;
  /** scrollWidth - clientWidth. */
  maxScrollLeft: number;
}

/**
 * scrollLeft that centres the column in the area right of the frozen label
 * column, clamped to [0, maxScrollLeft]. A column wider than that area gets
 * its left edge placed just past the frozen column.
 */
export function tripColumnScrollLeft({
  columnLeft,
  columnWidth,
  frozenWidth,
  viewportWidth,
  maxScrollLeft,
}: TripColumnScrollInput): number {
  const visibleWidth = viewportWidth - frozenWidth;
  const target =
    columnWidth >= visibleWidth
      ? columnLeft - frozenWidth
      : columnLeft + columnWidth / 2 - frozenWidth - visibleWidth / 2;
  return Math.min(Math.max(target, 0), Math.max(maxScrollLeft, 0));
}
