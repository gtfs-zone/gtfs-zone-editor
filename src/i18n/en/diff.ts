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
  'shortcut.diff': 'Turn diff mode on or off',
} as const;
