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
  'issues.recordTitle': 'Issues with this record',
  'issues.danglingRef': "{field} refers to '{value}', which does not exist",
  'issues.danglingNote':
    'Pick an existing value below, or create the record it refers to.',
  'issues.gone': 'This issue is already gone',
  'issues.confirmTitle': '{label}?',
  'check.title': 'Check',
  'check.errors_one': '{count} error',
  'check.errors_other': '{count} errors',
  'check.warnings_one': '{count} warning',
  'check.warnings_other': '{count} warnings',
  'check.open': 'Open Check',
  'check.actionFailed': '{label} failed, see the console',
} as const;
