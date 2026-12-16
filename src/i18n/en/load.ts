/** Boot, load and export flows, in English. */
export const load = {
  'boot.openingDb': 'Opening database...',
  'boot.restoringPatches': 'Restoring patches...',
  'boot.buildingMap': 'Building map...',
  'boot.openingFeed': 'Opening feed...',
  'boot.restoreContext': 'restoring the stored feed',
  'boot.refreshFailed': 'Failed to refresh navigation: {message}',
  'edit.undone': 'Undone: {label}',
  'edit.redone': 'Redone: {label}',
  'edit.undoFailed': 'Undo failed: {message}',
  'edit.redoFailed': 'Redo failed: {message}',
  'edit.refreshAfterUndoFailed': 'Failed to refresh after undo/redo: {message}',
  'edit.refreshAfterEditFailed': 'Failed to refresh after edit: {message}',
  'help.continueShapes': 'Continue to Shapes',
  'help.continueCheck': 'Continue to Check',
  'help.continueFares': 'Continue to Fares',
  'help.continueOnDemand': 'Continue to On-Demand',
  'load.openedStored': 'Opened {name}',
  'load.openStoredFailed': 'Could not open the stored feed - {message}',
  'load.linkedFeed': 'Linked feed',
  'load.replaceTitle': 'Replace the current feed?',
  'load.replaceBody_one':
    'The current feed has {count} edit. Loading another feed discards it, along with the undo history. Export first to keep a copy.',
  'load.replaceBody_other':
    'The current feed has {count} edits. Loading another feed discards them, along with the undo history. Export first to keep a copy.',
  'load.replaceConfirm': 'Discard and Replace',
  'load.exportFirst': 'Export First',
  'load.newEmpty': 'New Empty Feed',
  'load.urlErrorTitle': 'Failed to load feed',
  'load.attemptedUrl': 'Attempted URL: {link}',
  'load.corsHint':
    'Some feeds block direct browser requests (CORS). You can try opening the link above to download the file, then upload it directly using Load -> Upload.',
  'load.mapUpdateFailed': 'Failed to update map: {message}',
  'load.notZip': 'Please upload a ZIP file containing GTFS data',
  'load.preservingUnknown_one':
    'Preserving {count} unrecognized file for export: {files}',
  'load.preservingUnknown_other':
    'Preserving {count} unrecognized files for export: {files}',
  'load.loadedFile': 'Successfully loaded GTFS file: {name}',
  'load.loadedUrl': 'Successfully loaded GTFS from URL',
  'load.fileFailed': 'Failed to load GTFS file',
  'load.fileFailedReason': 'Failed to load GTFS file: {message}',
  'load.tryAgain': 'Try Again',
  'load.moreInfo': 'More Info',
  'files.required': 'Required Files',
  'files.optional': 'Optional Files',
  'files.extensions': '{origin} files',
  'files.addExtension': 'Add a file',
  'files.additional': 'Additional Files',
  'files.lines_one': '{count} line',
  'files.lines_other': '{count} lines',
  'load.emptyCreated': 'New empty GTFS feed created.',
  'load.emptyFailed': 'Failed to create new GTFS feed: {message}',
  'export.versionTitle': '`feed_version` has not changed since import',
  'export.versionBody':
    'Consumers use `feed_version` to tell one release of a feed from the next. Set a new one before publishing.',
  'export.saveAndExport': 'Save and export',
  'export.versionUnchanged': 'Enter a new `feed_version`, or export anyway.',
  'export.anyway': 'Export anyway',
  'export.noData': 'No GTFS data to export. Please add some data first.',
  'export.preparing': 'Preparing GTFS export...',
  'export.checking': 'Checking the feed...',
  'export.errorsTitle_one': 'The feed has {count} error',
  'export.errorsTitle_other': 'The feed has {count} errors',
  'export.errorsBody':
    'Consumers may reject a feed with errors. Open an issue to see its rows and fix them, or export as it is.',
  'export.done': 'GTFS data exported successfully!',
  'export.writing': 'Writing `{file}`...',
  'export.cancelled': 'Export cancelled.',
  'export.failed': 'Failed to export GTFS data: {message}',
  'db.contextInit': 'initialization',
  'db.unknownError': 'Unknown error',
  'db.errorDuring': 'A database error occurred during {context}.',
  'db.stackTrace': 'Stack trace (for developers)',
  'db.exportClear': 'Export & Clear',
  'db.clearReload': 'Clear & Reload',
  'db.recoveryFailed': 'The stored feed could not be exported: {message}',
  'db.recoveryPartialTitle': 'Export is missing edits',
  'db.recoveryPartial':
    'The downloaded export holds {applied} of {total} edits: the edit after those no longer applies ({message}). Clearing deletes the stored feed and its full edit history.',
  'db.keepStored': 'Keep stored feed',
  'db.errorTitle': 'Database Error',
  'db.formatTitle': 'Your feeds need another version',
  'db.formatOlderBody':
    'Your stored feeds were saved by edit.gtfs.zone {version}, in a format this version does not open. Open {version}, export each feed, then load the exports here.',
  'db.formatOlderUnknownBody':
    'Your stored feeds were saved by an older edit.gtfs.zone, in a format this version does not open.',
  'db.formatNewerBody':
    'Your stored feeds were saved by a newer edit.gtfs.zone. Open the latest version to keep working on them.',
  'db.formatOpenVersion': 'Open {version}',
  'db.formatOpenLatest': 'Open latest',
  'db.formatNewerRootBody':
    'Your stored feeds were saved by a newer edit.gtfs.zone than the one served now. Come back once it is released again, or delete them.',
  'db.formatDelete': 'Delete stored feeds',
  'db.resetTitle': 'Reset Database',
  'db.resetBody':
    'This will permanently delete all stored GTFS data. Make sure to export any important data before proceeding.',
  'db.resetting': 'Resetting database...',
  'db.resetDone': 'Database reset successfully. Reloading page...',
  'db.otherTabsTitle': 'Close the other tabs',
  'db.otherTabsBody':
    'Another GTFS.zone tab still has the database open, so it cannot be reset. Close every other GTFS.zone tab, then reload this page to finish the reset.',
  'db.reload': 'Reload',
  'db.resetFailed':
    'Failed to reset database. Please clear browser data manually.',
  'db.noIndexedDb':
    'IndexedDB is not supported in this browser. GTFS.zone requires IndexedDB to function.',
  'db.missingStores_one':
    'The saved database is missing {count} table and could not be cleared ({outcome}). Close any other GTFS.zone tabs and reload.',
  'db.missingStores_other':
    'The saved database is missing {count} tables and could not be cleared ({outcome}). Close any other GTFS.zone tabs and reload.',
  'tabLock.title': 'Tab not active',
  'tabLock.body':
    'This editor is open in another tab. Only one tab can edit at a time.',
  'tabLock.useHere': 'Use here',
  'large.title': 'Large feed',
  'large.body': '{name} is large.',
  'large.wait':
    'Loading it may take about 30 seconds. Cancelling leaves the feed you have loaded now exactly as it is.',
  'large.loadAnyway': 'Load anyway',
  'parse.busy':
    'Another feed is already loading. Wait for it to finish, or cancel it first.',
  'parse.watchdog':
    'The feed loader stopped responding (no progress for {seconds}s). The feed may be too large for this browser.',
  'parse.openingStored': 'Opening stored feed...',
  'parse.preparing': 'Preparing...',
  'parse.readingStored': 'Reading stored feed...',
  'parse.restoringTable': 'Restoring `{table}`...',
  'parse.buildingIndexes': 'Building indexes...',
  'parse.restoringFiles': 'Restoring files...',
  'parse.complete': 'Complete!',
  'parse.waitingConfirm': 'Waiting for confirmation...',
  'parse.downloading': 'Downloading feed...',
  'parse.readingFile': 'Reading file...',
  'parse.saving': 'Saving feed...',
  'parse.readingProgress': '{name}: {done} of {total}',
  'parse.readingProgressNoTotal': '{name}: {done}',
  'parse.compacting': 'Compacting edit history...',
  'parse.foldFailed':
    'The edit history could not be compacted: {message}. The feed is open as it was; compacting runs again on the next start.',
  'parse.quotaFull':
    'The browser is out of storage, so the last change was not saved. Delete feeds you no longer need from the load dialog, or free up disk space.',
  'parse.sessionOnly':
    'This browser does not let GTFS.zone store feeds here (for example in a private window). Edits last until this tab closes: export the feed to keep them.',
  'parse.networkConflict_one':
    'This feed defines networks in `networks.txt` or `route_networks.txt` and also sets `network_id` on {count} route in `routes.txt`. GTFS forbids both, so the `routes.network_id` values are ignored and will not be exported.',
  'parse.networkConflict_other':
    'This feed defines networks in `networks.txt` or `route_networks.txt` and also sets `network_id` on {count} routes in `routes.txt`. GTFS forbids both, so the `routes.network_id` values are ignored and will not be exported.',
  'parse.noData': 'No GTFS data to export',
  'dbui.outOfDate': 'App is out of date',
  'dbui.outOfDateBody':
    'The saved database is at version {current}, but this version of GTFS.zone only understands version {supported}. Reload the page to pick up the current version of the app.',
  'dbui.updateRequired': 'Database update required',
  'dbui.updateBody':
    'GTFS.zone needs to update its local database schema. Export your saved feed first, or clear and continue.',
  'dbui.exportContinue': 'Export & Continue',
  'dbui.clearContinue': 'Clear & Continue',
  'dbui.otherTabUpdating':
    'Another GTFS.zone tab is updating the database. Reload this tab to keep editing.',
  'dbui.blockedByTab':
    'Another GTFS.zone tab still has the old database open, so it cannot be updated.',
  'dbui.notAnswering':
    'The browser is not answering the request to open the database. An earlier reset may still be waiting on a tab that was never closed.',
  'dbui.notResponding': 'Database is not responding',
  'dbui.closeTabsRetry':
    'Close any other GTFS.zone tabs and retry. If that does not help, restarting the browser clears the stuck request.',
  'dbui.retry': 'Retry',
  'dbui.continueWithout': 'Continue without saving',
  'dbui.noDatabase':
    'Running without a database: edits will not be saved to this browser.',
} as const;
