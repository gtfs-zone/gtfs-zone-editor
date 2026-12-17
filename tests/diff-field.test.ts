/**
 * The diff field piece shows every difference in its state's colour and
 * hides none: a formatting-only change is marked apart (hollow dot, both raw
 * values), an old value is struck under the new one and escaped, an empty
 * one still says so, and a page title's badge names how the entity differs.
 * https://github.com/OpenRailAssociation/gtfs-zone-editor/blob/main/docs/adr/0001-diff-mode.md
 */

import { describe, expect, it } from 'vitest';
import { t } from '../src/i18n/messages';
import { diffBadge, diffDot, diffOldValueHtml } from '../src/utils/diff-field';

describe('diffDot', () => {
  it('colours each state with its theme colour', () => {
    expect(diffDot('added', false)).toContain('status-success');
    expect(diffDot('columnAdded', false)).toContain('status-success');
    expect(diffDot('changed', false)).toContain('status-warning');
    expect(diffDot('removed', false)).toContain('status-error');
  });

  it('draws a formatting-only change hollow, with its own tooltip', () => {
    const dot = diffDot('changed', true);
    expect(dot).not.toContain('status-warning');
    expect(dot).toContain('border-warning');
    expect(dot).toContain(t('diff.fieldFormatting'));
  });

  it('says a column is new rather than the field changed', () => {
    expect(diffDot('columnAdded', false)).toContain(t('diff.fieldColumnAdded'));
  });
});

describe('diffOldValueHtml', () => {
  it('strikes the old value and escapes it', () => {
    const html = diffOldValueHtml('<b>Old</b>');
    expect(html).toContain('line-through');
    expect(html).toContain('&lt;b&gt;Old&lt;/b&gt;');
    expect(html).not.toContain('<b>');
  });

  it('names an empty old value instead of striking nothing', () => {
    expect(diffOldValueHtml('')).toContain(t('diff.fieldWasEmpty'));
  });

  it('shows both raw values for a formatting-only change', () => {
    const html = diffOldValueHtml('08:00:00', { now: '8:00:00' });
    expect(html).toContain('08:00:00');
    expect(html).toContain('&rarr; 8:00:00');
  });

  it('puts a rename prefix before the struck id', () => {
    const html = diffOldValueHtml('S1', { prefix: t('diff.fieldRenamedFrom') });
    expect(html.indexOf(t('diff.fieldRenamedFrom'))).toBeLessThan(
      html.indexOf('S1')
    );
  });
});

describe('diffBadge', () => {
  const entry = { formatting: false };

  it('names each kind of entity difference', () => {
    expect(diffBadge({ ...entry, kind: 'added' })).toContain(
      t('diff.badgeAdded')
    );
    expect(diffBadge({ ...entry, kind: 'removed' })).toContain(
      t('diff.badgeRemoved')
    );
    expect(diffBadge({ ...entry, kind: 'changed' })).toContain(
      t('diff.badgeChanged')
    );
    expect(diffBadge({ kind: 'changed', formatting: true })).toContain(
      t('diff.badgeFormatting')
    );
  });

  it('names the old id of a renamed entity', () => {
    expect(
      diffBadge({ ...entry, kind: 'changed', renamedFrom: 'S1' })
    ).toContain(t('diff.badgeRenamed', { id: 'S1' }));
  });
});
