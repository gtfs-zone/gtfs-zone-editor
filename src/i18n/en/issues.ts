/** Feed issues, in English. */
export const issues = {
  'issues.rows': '{file} rows {text}',
  'issues.missingRequiredField': 'missing a required field',
  'issues.missingRequiredFile': 'missing a required file',
  'issues.routesBadAgency': 'routes with an agency_id not in agency.txt',
  'issues.badRefField': '{file} rows with a {field} that does not exist',
  'issues.badRef': '{file} rows referencing a record that does not exist',
  'issues.routesBadAgencyNote':
    "These routes won't appear under any agency until agency_id is fixed.",
  'issues.empty': 'empty',
  'issues.duplicateId': 'duplicate id',
  'issues.invalidCoordinate': 'invalid coordinate',
  'issues.invalidDate': 'invalid date',
  'issues.invalidTime': 'invalid time',
  'issues.invalidNumber': 'invalid number',
  'issues.invalidUrl': 'invalid URL',
  'issues.invalidCode': '{file} rows whose {field} is not a valid code',
  'issues.value': 'value',
  'issues.invalidGeometry': '{file} zones with an invalid geometry',
  'issues.conditional': 'missing a conditionally required field',
  'issues.unknownRouteType': 'unknown route_type',
  'issues.unknownLocationType': 'unknown location_type',
  'issues.invalidExceptionType': 'invalid exception_type',
  'issues.invalidArea': 'invalid area assignment',
  'issues.translationUnknownField':
    'translations of a field its table does not have',
  'issues.translationOrphanedRecord':
    'translations of a record that does not exist',
  'issues.translationOrphanedValue':
    'translations of a field_value no row holds any more',
  'issues.noStopTimes': 'without any stop_times',
  'issues.deleteTrips': 'Delete trips',
  'issues.delete': 'Delete',
  'issues.deleteWithFrequencies_one': 'Delete, with {count} frequencies row',
  'issues.deleteWithFrequencies_other': 'Delete, with {count} frequencies rows',
  'issues.deleteTripsConfirm':
    'Delete {trips} with no stop_times, and any frequencies rows of those trips? This is one undo step.',
  'issues.orphaned': 'with no coordinates of their own or from a parent',
  'issues.orphanedNote':
    'These are not drawn on the map. Give each one coordinates, or a parent_station that has them.',
  'issues.unpairedFlex': 'with an unpaired pickup/drop-off window',
  'issues.unpairedFlexNote':
    'Other trips on the route pair this window with a second row for the other direction of travel.',
  'issues.riderDefault':
    'fare products without exactly one default rider category',
  'issues.networkConflict': 'conflicting network_id',
  'issues.missingCalendar': 'missing calendar file',
  'issues.inheritedCoords': 'inheriting coordinates from a parent',
  'issues.hiddenWhitespaceField':
    '{file} rows whose {field} carries hidden whitespace',
  'issues.hiddenWhitespace': 'with hidden whitespace in a value',
  'issues.hiddenWhitespaceNote':
    'A quoted CSV field that swallowed the line ending. The extra characters are invisible but count, so an id carrying them matches nothing.',
  'issues.fix': 'Fix',
  'issues.fixConfirm':
    'Clean the hidden whitespace in {values}? This is one undo step.',
  'issues.values_one': '{count} value',
  'issues.values_other': '{count} values',
  'issues.duplicateKey': 'sharing a primary key with another row',
  'issues.frequencyOverlap': 'with overlapping headway periods',
  'issues.frequencyEnd': 'whose end_time lands on a departure',
  'issues.unknownFile': '{file} is not a GTFS file',
  'issues.unknownFileNote': 'Not loaded for editing; exported unchanged.',
  'issues.danglingRef': "{field} refers to '{value}', which does not exist",
  'issues.gone': 'This issue is already gone',
  'issues.confirmTitle': '{label}?',
  'issues.shapesSimplify': 'Shapes with redundant points',
  'issues.shapesSimplifyNote':
    'Simplifying keeps each line within {distance} of where it was and makes the export smaller.',
  'issues.simplify': 'Simplify',
  'issues.simplifyConfirm':
    'Simplify {shapes} to within {distance}? This is one undo step.',
  'issues.simplified': 'Simplified {shapes} from {from} to {to} points',
  'issues.servicesBeforeStart': 'Services starting before feed_start_date',
  'issues.servicesBeforeStartNote':
    'Trimming moves start_date to feed_start_date and deletes the calendar_dates before it.',
  'issues.servicesBeforeEnd': 'Services ending before feed_end_date',
  'issues.servicesBeforeEndNote':
    'Extending runs them until feed_end_date. Leave out services that are meant to end early.',
  'issues.trim': 'Trim to feed start',
  'issues.extend': 'Extend to feed end',
  'issues.trimConfirm':
    'Trim {services} to feed_start_date? This is one undo step.',
  'issues.extendConfirm':
    'Extend {services} to feed_end_date? This is one undo step.',
  'issues.moveAndDelete': '{from} -> {to}, delete {exceptions}',
  'issues.deleteExceptions': 'Delete {exceptions}',
  'issues.routeTextContrast': 'Routes with hard-to-read text color',
  'issues.routeTextContrastNote':
    'route_text_color barely stands out from route_color, so route names on badges and signs are hard to read. The fix sets it to black or white, whichever reads better.',
  'issues.setTextColor': 'Set text color',
  'issues.setTextColorConfirm':
    'Set route_text_color of {routes} to black or white? This is one undo step.',
  'issues.unused': 'no other row uses',
  'issues.unusedNote':
    "Nothing refers to these rows (checked: {refs}), so they only add to the feed's size. Deleting one also deletes the rows that only describe it: a shape's points, a service's calendar_dates, a route's route_networks, and translations of the row.",
  'issues.unusedStopsNote':
    'Only stops and stations are listed: entrances, nodes and boarding areas belong to their station. A stop whose zone_id fare_rules uses is kept.',
  'issues.deleteUnused': 'Delete rows',
  'issues.deleteUnusedConfirm_one':
    'Delete {count} unused {file} row and the rows that only describe it? This is one undo step.',
  'issues.deleteUnusedConfirm_other':
    'Delete {count} unused {file} rows and the rows that only describe them? This is one undo step.',
  'issues.redundantExceptions': 'calendar_dates rows that repeat the calendar',
  'issues.redundantExceptionsNote':
    "These exceptions add a date the service's calendar already runs, or remove one it does not run, so they change nothing. Deleting them leaves every service's running dates as they are.",
  'issues.deleteRedundant': 'Delete exceptions',
  'issues.deleteRedundantConfirm':
    'Delete {exceptions} from {services}? The dates they run stay the same. This is one undo step.',
  'issues.feedStartsLate': 'feed_start_date after the first service date',
  'issues.feedEndsEarly': 'feed_end_date before the last service date',
  'issues.feedInfoWindowNote':
    'Services in calendar or calendar_dates run outside the dates feed_info says the feed covers, so validators and trip planners may ignore those days. Widening moves the date to the edge of the service window; the services stay as they are.',
  'issues.widenFeedDates': 'Widen to services',
  'issues.widenFeedDatesConfirm':
    'Move {field} to the edge of the service window? This is one undo step.',
  'issues.duplicateShapes': 'Identical shapes',
  'issues.duplicateShapesNote':
    'These shapes have the same points and shape_dist_traveled in the same order. Merging points their trips at the first shape of each set and deletes the others, so every trip draws the same line.',
  'issues.duplicateServices': 'Services that run on the same dates',
  'issues.duplicateServicesNote':
    'These services have the same calendar row (days and date range, or none) and the same calendar_dates rows. Merging points their trips and timeframes at the first service of each set and deletes the others, so every trip runs on the same dates.',
  'issues.duplicateStops': 'Stops with the same name close together',
  'issues.duplicateStopsNote':
    'These stops share stop_name, location_type, parent_station, platform_code, stop_code and level_id and lie within {radius} m of each other. Merging points their stop_times, transfers and child stops at the first stop of each set and deletes the others. Check each set: stops for opposite directions can share a name.',
  'issues.copies': 'Copies: {ids}',
  'issues.mergeInto_one': 'Merge {count} copy into {keep}',
  'issues.mergeInto_other': 'Merge {count} copies into {keep}',
  'issues.merge': 'Merge',
  'issues.mergeConfirm_one':
    'Merge {count} {file} copy into the row it duplicates? Rows naming it are pointed at that row. This is one undo step.',
  'issues.mergeConfirm_other':
    'Merge {count} {file} copies into the rows they duplicate? Rows naming them are pointed at those rows. This is one undo step.',
  'check.title': 'Check',
  'check.errors_one': '{count} error',
  'check.errors_other': '{count} errors',
  'check.warnings_one': '{count} warning',
  'check.warnings_other': '{count} warnings',
  'check.open': 'Open Check',
  'check.actionFailed': '{label} failed, see the console',
  'check.back': 'Back to Check',
  'check.scopedTo': 'Only {label}',
  'check.showAll': 'Show all ({count})',
  'storage.export': 'Export size: {size}',
  'storage.exportNote': 'Each file of the exported zip and its share',
  'storage.exportNoteSaves':
    'Each file of the exported zip and its share; cleanups save about {size}',
  'storage.exportWhy':
    "{zipped} as a zip, {bytes} uncompressed. Cleanup savings are estimated from each file's zipped bytes per row.",
  'storage.rows_one': '{count} row',
  'storage.rows_other': '{count} rows',
  'storage.fileSize': '{zipped} zipped ({share}), {bytes} uncompressed',
  'storage.saves': 'Saves about {size}: {rows} rows of {file}',
  'storage.feeds': 'Saved feeds',
  'storage.feedsUsage': 'Saved feeds: {usage} of {quota} used',
  'storage.feedsNote':
    'Feeds kept in this browser. Export one first to keep its edits.',
  'storage.feedsWhy':
    'This site uses {usage} of the {quota} the browser allows. Export a feed first to keep its edits.',
  'storage.feedOpen': 'Open now',
  'storage.notSaved': 'Not saved',
  'storage.edits_one': '{count} edit',
  'storage.edits_other': '{count} edits',
  'storage.lastOpened': 'last opened {date}',
  'storage.deleteChange': 'Delete',
  'storage.delete': 'Delete feeds',
  'storage.feedCount_one': '{count} feed',
  'storage.feedCount_other': '{count} feeds',
  'storage.deleteTitle': 'Delete {feeds}?',
  'storage.deleteBody':
    'They are removed from this browser. This cannot be undone.',
  'storage.deleteBodyEdits_one':
    '{count} of them has edits, lost unless exported. This cannot be undone.',
  'storage.deleteBodyEdits_other':
    '{count} of them have edits, lost unless exported. This cannot be undone.',
  'storage.deleted': 'Deleted {feeds}',
  'storage.deleteFailed': 'Could not delete {name}, see the console',
} as const;
