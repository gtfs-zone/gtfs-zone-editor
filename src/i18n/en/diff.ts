/** Diff mode: its map button, sidebar banner and load errors, in English. */
export const diff = {
  'diff.button': 'Diff',
  'diff.buttonTitle': 'Show what changed since the import',
  'diff.buttonTitleOn': 'Leave diff mode',
  'diff.sessionDisabled':
    'This session saves nothing, so there is no import to compare with',
  'diff.comparingWith': 'Comparing with {name}',
  'diff.referenceImport': 'the feed as imported',
  'diff.loading': 'Loading the reference feed...',
  'diff.added_one': '{count} added',
  'diff.added_other': '{count} added',
  'diff.changed_one': '{count} changed',
  'diff.changed_other': '{count} changed',
  'diff.removed_one': '{count} removed',
  'diff.removed_other': '{count} removed',
  'diff.formatting_one': '{count} formatting only',
  'diff.formatting_other': '{count} formatting only',
  'diff.noChanges': 'No changes',
  'diff.exit': 'Exit',
  'diff.outOfMemory':
    'The reference feed does not fit in the browser memory. Close other tabs and try again.',
  'diff.loadFailed': 'Could not load the reference feed: {message}',
  'diff.mapRemoved.stops':
    'Stop {id} was removed. It is only in the reference feed.',
  'diff.mapRemoved.shapes':
    'Shape {id} was removed. It is only in the reference feed.',
  'diff.mapRemoved.trips':
    'Trip {id} was removed. It is only in the reference feed.',
  'diff.shapeRows': 'Point changes',
  'diff.shapeRowsAdded': '{count} added',
  'diff.shapeRowsRemoved': '{count} removed',
  'diff.shapeRowsChanged': '{count} changed',
  'diff.shapeRowsFormatting': '{count} formatting only',
  'diff.removedPage.note':
    'Removed: this row is in the reference feed only. Its `{file}` values are shown as they were.',
  'diff.removedPage.diffOff':
    'This row was removed from `{file}`. Turn diff mode on to see it as it was in the reference feed.',
  'diff.removedPage.turnOn': 'Turn diff mode on',
  'diff.removedPage.backInLive':
    'This row is in the live `{file}` again, so it is no longer removed.',
  'diff.removedPage.openLive': 'Open its page',
  'diff.removedPage.rows_one': '{count} row',
  'diff.removedPage.rows_other': '{count} rows',
  'diff.removedPage.moreRows': 'Showing {shown} of {total} rows',
  'diff.removedPage.featureNote':
    'Removed: this zone is in the reference feed only. Its `{file}` feature is shown as it was.',
  'diff.zone.geometryChanged': 'The geometry differs from the reference',
  'diff.zone.geometryPoints_one': '{type}, {count} point',
  'diff.zone.geometryPoints_other': '{type}, {count} points',
  'diff.zone.noGeometry': 'no geometry',
  'diff.zone.otherChanges': 'Other differences',
  'diff.fieldChanged': 'Changed from the reference',
  'diff.fieldFormatting': 'Formatting only: the value reads the same',
  'diff.fieldColumnAdded': 'Column added: the reference has no values in it',
  'diff.fieldColumnRemoved':
    'Column removed: only the reference has values in it',
  'diff.fieldAdded': 'Added',
  'diff.fieldRemoved': 'Removed',
  'diff.fieldOldValue': 'Reference value',
  'diff.fieldWasEmpty': 'empty',
  'diff.fieldRenamedFrom': 'renamed from',
  'diff.badgeAdded': 'Added',
  'diff.badgeChanged': 'Changed',
  'diff.badgeFormatting': 'Formatting only',
  'diff.badgeRenamed': 'Renamed from {id}',
  'diff.badgeRemoved': 'Removed',
  'shortcut.diff': 'Turn diff mode on or off',
} as const;
