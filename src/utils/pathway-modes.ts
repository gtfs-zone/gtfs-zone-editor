import { t } from '../i18n/messages';
import {
  PATHWAY_CATEGORY_STYLES,
  PATHWAY_MODE_STYLES,
  type PathwayCategory,
  type PathwayCategoryStyle,
  type PathwayModeStyle,
} from 'gtfs-zone-web-common/map/pathway-style';

/**
 * Pathway modes and categories with their labels. How they are drawn comes
 * from web-common's `pathway-style.ts`.
 */

export {
  PATHWAY_CATEGORY_ORDER,
  modesInCategory,
  type PathwayCategory,
} from 'gtfs-zone-web-common/map/pathway-style';

export const PATHWAY_CATEGORIES: Record<
  PathwayCategory,
  PathwayCategoryStyle & { label: string }
> = {
  horizontal: {
    ...PATHWAY_CATEGORY_STYLES.horizontal,
    label: t('pathway.horizontal'),
  },
  vertical: {
    ...PATHWAY_CATEGORY_STYLES.vertical,
    label: t('pathway.vertical'),
  },
  access: { ...PATHWAY_CATEGORY_STYLES.access, label: t('pathway.access') },
};

const MODE_LABELS: Record<number, string> = {
  1: t('pathway.walkway'),
  2: t('pathway.stairs'),
  3: t('pathway.movingSidewalk'),
  4: t('pathway.escalator'),
  5: t('pathway.elevator'),
  6: t('pathway.fareGate'),
  7: t('pathway.exitGate'),
};

export const PATHWAY_MODES: Record<
  number,
  PathwayModeStyle & { label: string }
> = Object.fromEntries(
  Object.entries(PATHWAY_MODE_STYLES).map(([mode, style]) => [
    mode,
    { ...style, label: MODE_LABELS[Number(mode)] },
  ])
);

export function pathwayModeLabel(mode: number): string {
  return (
    PATHWAY_MODES[mode]?.label ?? t('pathway.mode', { mode: String(mode) })
  );
}
