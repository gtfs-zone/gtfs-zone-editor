/** Feed issues, in English. */
export const issues = {
  'issues.rows': '`{file}` rows {text}',
  'issues.missingRequiredField': 'missing a required field',
  'issues.missingRequiredFile': 'Missing required files',
  'issues.emptyRequiredFile': 'Empty required files',
  'issues.routesBadAgency': 'routes with an `agency_id` not in `agency.txt`',
  'issues.badRefField': '`{file}` rows with a `{field}` that does not exist',
  'issues.badRef': '`{file}` rows referencing a record that does not exist',
  'issues.routesBadAgencyNote':
    "These routes won't appear under any agency until `agency_id` is fixed.",
  'issues.invalidDate': 'invalid date',
  'issues.invalidTime': 'invalid time',
  'issues.invalidNumber': 'invalid number',
  'issues.invalidUrl': 'invalid URL',
  'issues.invalidCode': '`{file}` rows whose `{field}` is not a valid code',
  'issues.value': 'value',
  'issues.invalidGeometry': '`{file}` zones with an invalid geometry',
  'issues.conditional': 'missing a conditionally required field',
  'issues.invalidArea': 'invalid area assignment',
  'issues.translationUnknownField':
    'translations of a field its table does not have',
  'issues.translationOrphanedRecord':
    'translations of a record that does not exist',
  'issues.translationOrphanedValue':
    'translations of a `field_value` no row holds any more',
  'issues.noStopTimes': 'without any `stop_times`',
  'issues.deleteTrips': 'Delete trips',
  'issues.deleteRowsApply_one': 'Delete {count} row',
  'issues.deleteRowsApply_other': 'Delete {count} rows',
  'issues.delete': 'Delete',
  'issues.deleteWithFrequencies_one': 'Delete, with {count} frequencies row',
  'issues.deleteWithFrequencies_other': 'Delete, with {count} frequencies rows',
  'issues.deleteTripsConfirm':
    'Delete {trips} with no `stop_times`, and any frequencies rows of those trips? This is one undo step.',
  'issues.orphaned': 'with no coordinates of their own or from a parent',
  'issues.orphanedNote':
    'These are not drawn on the map. Give each one coordinates, or a `parent_station` that has them.',
  'issues.unpairedFlex': 'with an unpaired pickup/drop-off window',
  'issues.unpairedFlexNote':
    'Other trips on the route pair this window with a second row for the other direction of travel.',
  'issues.networkConflict': 'conflicting `network_id`',
  'issues.networkConflictNote':
    'While `networks.txt` or `route_networks.txt` is present, only `route_networks.txt` places routes in networks: `routes.network_id` is ignored and not exported.',
  'issues.networkMoveInto': 'Add to {network} in `route_networks`',
  'issues.networkAlreadyLinked': 'Already in {network} in `route_networks`',
  'issues.networkMove': 'Move into `route_networks`',
  'issues.networkMoveApply_one': 'Move {count} row',
  'issues.networkMoveApply_other': 'Move {count} rows',
  'issues.networkMoveConfirm_one':
    'Add {count} route to `route_networks` (and networks, where its id is missing) if it has no row there, then clear its `network_id`? This is one undo step.',
  'issues.networkMoveConfirm_other':
    'Add {count} routes to `route_networks` (and networks, where their ids are missing) where they have no row there, then clear their `network_id`? This is one undo step.',
  'issues.networkClear': 'Clear `network_id`',
  'issues.networkClearApply_one': 'Clear {count} row',
  'issues.networkClearApply_other': 'Clear {count} rows',
  'issues.networkClearConfirm_one':
    'Clear `network_id` on {count} route? `route_networks` is left as it is. This is one undo step.',
  'issues.networkClearConfirm_other':
    'Clear `network_id` on {count} routes? `route_networks` is left as it is. This is one undo step.',
  'issues.missingCalendar': 'missing calendar file',
  'issues.inheritedCoords': 'inheriting coordinates from a parent',
  'issues.hiddenWhitespaceField':
    '`{file}` rows whose `{field}` carries hidden whitespace',
  'issues.hiddenWhitespaceNote':
    'A quoted CSV field that swallowed the line ending. The extra characters are invisible but count, so an id carrying them matches nothing.',
  'issues.missingNamed': 'missing `{field}`',
  'issues.missingAgencyId':
    'without an `agency_id` while several agencies exist',
  'issues.agencyTimezoneMismatch':
    'whose `agency_timezone` differs from the first agency',
  'issues.agencyLangMismatch':
    'whose `agency_lang` differs from the first agency giving one',
  'issues.feedLangMismatch': 'whose `agency_lang` differs from `feed_lang`',
  'issues.feedContactMissing':
    'without `feed_contact_email` or `feed_contact_url`',
  'issues.feedDateMissing':
    'with only one of `feed_start_date` and `feed_end_date`',
  'issues.attributionWithoutRole':
    'with none of `is_producer`, `is_operator` and `is_authority` set',
  'issues.routeShortNameTooLong':
    'whose `route_short_name` is longer than 12 characters',
  'issues.routeLongNameContainsShort':
    'whose `route_long_name` starts with the `route_short_name`',
  'issues.routeDescIsName': 'whose `route_desc` repeats a route name',
  'issues.routeColorContrast':
    'whose `route_text_color` does not contrast with `route_color`',
  'issues.duplicateRouteName':
    'with the same names, `route_type` and agency as an earlier route',
  'issues.routeUrlIsAgencyUrl': 'whose `route_url` is an `agency_url`',
  'issues.stopUrlIsAgencyUrl': 'whose `stop_url` is an `agency_url`',
  'issues.stopUrlIsRouteUrl': 'whose `stop_url` is a `route_url`',
  'issues.bikeAllowance': 'on a ferry route without `bikes_allowed`',
  'issues.translationUnexpectedValue':
    'with a `record_id` or `record_sub_id` that must be empty',
  'issues.routeNameMissing': 'without `route_short_name` or `route_long_name`',
  'issues.missingStopName': 'without a `stop_name`',
  'issues.stopWithoutLocation': 'without coordinates',
  'issues.stationWithParent': 'that are stations with a `parent_station`',
  'issues.parentRequired': 'without a required `parent_station`',
  'issues.wrongParentType':
    'whose `parent_station` has the wrong `location_type`',
  'issues.accessIncorrectLocation':
    'with `stop_access` on a location that is not a stop',
  'issues.accessNoParent': 'with `stop_access` but no `parent_station`',
  'issues.unexpectedStopTime':
    'that `stop_times` names but are not stops or platforms',
  'issues.missingLevel': 'on an elevator pathway without a `level_id`',
  'issues.bidirectionalExitGate':
    'that are exit gates marked `is_bidirectional`=1',
  'issues.pathwayToStation': 'that end at a station',
  'issues.pathwayToPlatformWithBoardingAreas':
    'that end at a platform with boarding areas',
  'issues.pathwayToStreetAccessStop': 'that end at a stop with `stop_access`=1',
  'issues.pathwayUnreachable':
    'that pathways do not connect to an entrance and an exit',
  'issues.transferStopType':
    'that name an entrance, generic node or boarding area',
  'issues.transferTripAndRoute': 'whose trip is not on the named route',
  'issues.transferTripAndStop': 'whose trip does not stop at the named stop',
  'issues.sameNameAndDescription': 'whose `stop_desc` repeats `stop_name`',
  'issues.childStopTooFar': 'more than 10 km from their parent station',
  'issues.irrelevantMaxSlope':
    'with `max_slope` on a `pathway_mode` other than walkway or moving sidewalk',
  'issues.pathwayLoop': 'that start and end at the same location',
  'issues.pathwayDanglingNode':
    'that are generic nodes connected to one location only',
  'issues.transferTooFar': 'between stops more than 10 km apart',
  'issues.transferMidTripInSeat': 'that stay aboard mid-trip',
  'issues.transferInSeatRouteType':
    'that stay aboard between routes of different `route_type`',
  'issues.platformWithoutParent':
    'with a `platform_code` but no `parent_station`',
  'issues.parentMissingTimezone':
    'whose `stop_timezone` is ignored: the parent station has none',
  'issues.childStopFar': '1 to 10 km from their parent station',
  'issues.stopWithoutZone': 'without `zone_id` on a route with zone fares',
  'issues.transferAbove2Km': 'between stops 2 to 10 km apart',
  'issues.transferWalkingSpeed':
    'whose `min_transfer_time` needs a walk faster than 2 m/s',
  'issues.noActiveDay': 'whose service runs on no day of the week',
  'issues.expiredCalendar': 'whose service has ended',
  'issues.feedExpiration7': 'whose `feed_end_date` is within 7 days',
  'issues.feedExpiration30': 'whose `feed_end_date` is within 30 days',
  'issues.futureFeed': 'whose `feed_start_date` is after today',
  'issues.futureCalendar':
    'of the first service, when every service starts after today',
  'issues.bigGapInService': 'whose service pauses for more than 13 days',
  'issues.serviceExtendsFar': 'whose service runs more than two years ahead',
  'issues.feedBeyondWindow':
    'whose feed dates reach more than 14 days past the services',
  'issues.unusableTrip': 'with only one stop_time',
  'issues.missingTripEdge':
    'that start or end a trip without `arrival_time` or `departure_time`',
  'issues.onlyArrivalOrDeparture':
    'with only one of `arrival_time` and `departure_time`',
  'issues.arrivalBeforePreviousDeparture':
    'that arrive before the previous stop departs',
  'issues.timepointWithoutTimes': 'with `timepoint`=1 but without times',
  'issues.missingTimepointValue': 'with times but no `timepoint` value',
  'issues.sameTimeRun':
    'that start a run of more than five `stop_times` at one time',
  'issues.decreasingStopTimeDistance':
    'whose `shape_dist_traveled` does not increase',
  'issues.forbiddenShapeDistTraveled':
    'with a `shape_dist_traveled` but no `stop_id`',
  'issues.headsignMatchesIntermediateStop':
    'whose `trip_headsign` names a stop before the last',
  'issues.shapeWithoutDistances':
    'with distances in `stop_times` but not on every point of their shape',
  'issues.tripDistanceExceedsShape':
    'whose last `shape_dist_traveled` lies beyond the end of their shape',
  'issues.tripDistanceExceedsShapeNear':
    'whose last `shape_dist_traveled` lies just beyond the end of their shape',
  'issues.blockRouteTypes': 'whose `block_id` mixes `route_type` values',
  'issues.decreasingShapeDistance': 'whose `shape_dist_traveled` decreases',
  'issues.equalShapeDistance':
    'at the `shape_dist_traveled` of the previous point, elsewhere',
  'issues.equalShapeDistanceNear':
    'at the `shape_dist_traveled` of the previous point, less than 1.11 m away',
  'issues.duplicateShapePoint': 'that repeat the previous point',
  'issues.singleShapePoint': 'that are the only point of their shape',
  'issues.duplicateGeographyId':
    'whose id is already used by a stop, zone or location group',
  'issues.duplicateFareMedia':
    'with the same name and type as another fare medium',
  'issues.transferCountInvalid': 'with a `transfer_count` of 0 or below -1',
  'issues.transferCountForbidden':
    'with a `transfer_count` between two different leg groups',
  'issues.transferCountMissing':
    'within one leg group but without `transfer_count`',
  'issues.timeframeOverlap':
    'that overlap another timeframe of the same group and service',
  'issues.geoJsonUnknownElement':
    '`{file}`: members the GTFS spec does not define',
  'issues.unsupportedFeatureType':
    '`{file}`: features whose type is not Feature',
  'issues.unsupportedGeoJsonType': '`{file}` is not a FeatureCollection',
  'issues.zoneWindowOverlap':
    'that serve overlapping zones in overlapping windows',
  'issues.missingStopTimesRecord':
    'with a lone pickup and drop-off record for a zone',
  'issues.bookingRuleMissing':
    'with `pickup_type` or `drop_off_type` 2 but no booking rule',
  'issues.priorNoticeDurationOrder':
    'with `prior_notice_duration_max` below `prior_notice_duration_min`',
  'issues.priorNoticeLastDayAfterStart':
    'with `prior_notice_last_day` after `prior_notice_start_day`',
  'issues.outOfRange': 'with a number out of range',
  'issues.outOfRangeField': 'whose `{field}` is out of range',
  'issues.unexpectedEnum': '`{file}` rows with an unknown `{field}` value',
  'issues.rangeEqual': 'whose start and end are equal',
  'issues.rangeOrder': 'whose end is before its start',
  'issues.malformedJson': '`{file}` is not valid JSON',
  'issues.unsupportedGeometry':
    '`{file}` zones that are not a Polygon or MultiPolygon',
  'issues.flexIdConflict':
    'naming more than one of `stop_id`, `location_group_id` and `location_id`',
  'issues.flexWindowMissing': 'missing a pickup/drop-off window',
  'issues.flexTimesWithWindow':
    'with arrival or departure times and a pickup/drop-off window',
  'issues.flexWindowOrder':
    'whose pickup/drop-off window ends before it starts',
  'issues.flexForbidden': 'with a `{field}` a pickup/drop-off window forbids',
  'issues.bookingForbidden':
    'with prior notice fields `booking_type`={type} forbids',
  'issues.startDayWithMax':
    'with both `prior_notice_start_day` and `prior_notice_duration_max`',
  'issues.withoutField': 'with `{field}` but no `{other}`',
  'issues.onlyOneOf': 'with only one of {a} and {b}',
  'issues.timeAfter24': 'with a time after 24:00:00',
  'issues.riderDefaultMany':
    'fare products with more than one default rider category',
  'issues.riderDefaultNone': 'fare products with no default rider category',
  'issues.newLineField': '`{file}` rows whose `{field}` contains a line break',
  'issues.nonPrintableField':
    '`{file}` rows whose `{field}` contains a control character',
  'issues.translationUnknownTable':
    'translations naming a table that cannot be translated',
  'issues.unusedStations': 'Unused stations',
  'issues.fix': 'Fix',
  'issues.fixApply_one': 'Clean {count} value',
  'issues.fixApply_other': 'Clean {count} values',
  'issues.fixConfirm':
    'Clean the hidden whitespace in {values}? This is one undo step.',
  'issues.values_one': '{count} value',
  'issues.values_other': '{count} values',
  'issues.duplicateKey': 'sharing a primary key with another row',
  'issues.frequencyOverlap': 'with overlapping headway periods',
  'issues.frequencyEnd': 'whose `end_time` lands on a departure',
  'issues.unknownFiles': 'Extra files added',
  'issues.validatorRule': 'MobilityData Validator',
  'issues.validatorRuleTip': 'MobilityData Validator: {code} ({severity})',
  'issues.unknownFileNote': 'Not loaded for editing; exported unchanged.',
  'issues.danglingRef': "`{field}` refers to '{value}', which does not exist",
  'issues.gone': 'This issue is already gone',
  'issues.confirmTitle': '{label}?',
  'issues.shapesSimplify': 'Shapes with redundant points',
  'issues.shapesSimplifyNote':
    'Simplifying keeps each line within {distance} of where it was and makes the export smaller.',
  'issues.simplify': 'Simplify',
  'issues.simplifyApply_one': 'Simplify {count} shape',
  'issues.simplifyApply_other': 'Simplify {count} shapes',
  'issues.simplifyTolerance': 'Tolerance',
  'issues.simplifyChecking': 'Checking shapes at {distance}...',
  'issues.simplifyConfirm':
    'Simplify {shapes} to within {distance}? This is one undo step.',
  'issues.simplified': 'Simplified {shapes} from {from} to {to} points',
  'issues.deleteExceptions': 'Delete {exceptions}',
  'issues.routeTextContrast': 'Routes with hard-to-read text color',
  'issues.routeTextContrastNote':
    '`route_text_color` barely stands out from `route_color`, so route names on badges and signs are hard to read. The fix sets it to black or white, whichever reads better.',
  'issues.setTextColor': 'Set text color',
  'issues.setTextColorApply_one': 'Recolor {count} row',
  'issues.setTextColorApply_other': 'Recolor {count} rows',
  'issues.setTextColorConfirm':
    'Set `route_text_color` of {routes} to black or white? This is one undo step.',
  'issues.unused': 'Unused rows: `{file}`',
  'issues.unusedNote':
    "Nothing refers to these rows (checked: {refs}), so they only add to the feed's size. Deleting one also deletes the rows that only describe it: a shape's points, a service's `calendar_dates`, a route's `route_networks`, and translations of the row.",
  'issues.unusedStopsNote':
    'Only stops and stations are listed: entrances, nodes and boarding areas belong to their station. A stop whose `zone_id` `fare_rules` uses is kept.',
  'issues.deleteUnused': 'Delete rows',
  'issues.deleteUnusedConfirm_one':
    'Delete {count} unused `{file}` row and the rows that only describe it? This is one undo step.',
  'issues.deleteUnusedConfirm_other':
    'Delete {count} unused `{file}` rows and the rows that only describe them? This is one undo step.',
  'issues.redundantExceptions':
    '`calendar_dates` rows that repeat the calendar',
  'issues.redundantExceptionsNote':
    "These exceptions add a date the service's calendar already runs, or remove one it does not run, so they change nothing. Deleting them leaves every service's running dates as they are.",
  'issues.deleteRedundant': 'Delete exceptions',
  'issues.deleteRedundantApply_one': 'Clean {count} service',
  'issues.deleteRedundantApply_other': 'Clean {count} services',
  'issues.deleteRedundantConfirm':
    'Delete {exceptions} from {services}? The dates they run stay the same. This is one undo step.',
  'issues.feedStartsLate': '`feed_start_date` after the first service date',
  'issues.feedEndsEarly': '`feed_end_date` before the last service date',
  'issues.feedInfoWindowNote':
    'Services in calendar or `calendar_dates` run outside the dates `feed_info` says the feed covers, so validators and trip planners may ignore those days. Widening moves the date to the edge of the service window; the services stay as they are.',
  'issues.widenFeedDates': 'Widen to services',
  'issues.widenFeedDatesApply_one': 'Widen {count} date',
  'issues.widenFeedDatesApply_other': 'Widen {count} dates',
  'issues.widenFeedDatesConfirm':
    'Move `{field}` to the edge of the service window? This is one undo step.',
  'issues.duplicateShapes': 'Identical shapes',
  'issues.duplicateShapesNote':
    'These shapes have the same points and `shape_dist_traveled` in the same order. Merging points their trips at the first shape of each set and deletes the others, so every trip draws the same line.',
  'issues.duplicateServices': 'Services that run on the same dates',
  'issues.duplicateServicesNote':
    'These services have the same calendar row (days and date range, or none) and the same `calendar_dates` rows. Merging points their trips and timeframes at the first service of each set and deletes the others, so every trip runs on the same dates.',
  'issues.duplicateStops': 'Stops with the same name close together',
  'issues.duplicateStopsNote':
    'These stops share `stop_name`, `location_type`, `parent_station`, `platform_code`, `stop_code` and `level_id` and lie within {radius} m of each other. Merging points their `stop_times`, transfers and child stops at the first stop of each set and deletes the others. Check each set: stops for opposite directions can share a name.',
  'issues.copies': 'Copies: {ids}',
  'issues.mergeInto_one': 'Merge {count} copy into {keep}',
  'issues.mergeInto_other': 'Merge {count} copies into {keep}',
  'issues.merge': 'Merge',
  'issues.mergeApply_one': 'Merge {count} copy into its original',
  'issues.mergeApply_other': 'Merge {count} copies, each into its original',
  'issues.mergeConfirm_one':
    'The `{file}` copy merges into the row it duplicates, and rows naming it point at that row. This is one undo step.',
  'issues.mergeConfirm_other':
    'Each of the {count} `{file}` copies merges into the row it duplicates, and rows naming a copy point at its original. This is one undo step.',
  'issues.stopsTooClose': 'less than 2 m from another stop',
  'issues.stationsTooClose':
    'that are stations less than 2 m from another station',
  'issues.stopTooCloseToStation':
    'less than 2 m from a station that is not their `parent_station`',
  'issues.duplicateTrips':
    'with the same `service_id`, stops and times as another trip',
  'issues.blockOverlap':
    'overlapping another trip of their `block_id` on a shared date',
  'issues.fastTravel': 'reached too fast from the stop before',
  'issues.fastTravelFar': 'reached too fast from a stop over 10 km away',
  'issues.stopTooFarFromShape': "more than 100 m from their trip's shape",
  'issues.stopTooFarFromShapeUserDistance':
    "more than 100 m from their trip's shape at their `shape_dist_traveled`",
  'issues.stopTooManyMatches':
    "whose stop matches their trip's shape in too many places",
  'issues.stopsOutOfOrder':
    "whose stop matches their trip's shape before the stop before it",
  'check.pass.waiting': 'Waiting for the map',
  'check.pass.starting': 'Checking the feed',
  'check.pass.running': 'Checking the feed: {pass}',
  'check.pass.requiredFiles': 'required files',
  'check.pass.unknownFiles': 'extra files',
  'check.pass.agencies': 'agencies',
  'check.pass.agencyRules': 'agency rules',
  'check.pass.routes': 'routes',
  'check.pass.routeRules': 'route rules',
  'check.pass.blockRouteTypes': 'route types per block',
  'check.pass.stops': 'stops',
  'check.pass.stopAdvice': 'stop advice',
  'check.pass.stopTimes': 'stop times',
  'check.pass.shapes': 'shapes',
  'check.pass.networks': 'networks',
  'check.pass.stopAreas': 'stop areas',
  'check.pass.pathways': 'pathways',
  'check.pass.transfers': 'transfers',
  'check.pass.flexLocations': 'flex locations',
  'check.pass.frequencies': 'frequencies',
  'check.pass.conditionalPresence': 'conditional fields',
  'check.pass.riderCategoryDefaults': 'default rider categories',
  'check.pass.fareDuplicates': 'duplicate fares',
  'check.pass.foreignKeys': 'references between files',
  'check.pass.translations': 'translations',
  'check.pass.fieldWhitespace': 'whitespace in values',
  'check.pass.fieldValues': 'field values',
  'check.pass.constrainedCodes': 'codes',
  'check.pass.references': 'trips without stop times',
  'check.pass.shapeCleanup': 'shape points',
  'check.pass.routeTextContrast': 'route colors',
  'check.pass.unusedRows': 'unused rows',
  'check.pass.redundantExceptions': 'redundant exceptions',
  'check.pass.feedInfoWindow': 'feed dates',
  'check.pass.serviceDates': 'service dates',
  'check.pass.duplicateShapes': 'duplicate shapes',
  'check.pass.duplicateServices': 'duplicate services',
  'check.pass.duplicateStops': 'duplicate stops',
  'check.deep.run': 'Run deeper validation',
  'check.deep.hint':
    'Slower checks: stops close together, duplicate trips, overlapping blocks, travel speed, stops against shapes.',
  'check.deep.running': 'Running deeper validation: {rule}',
  'check.deep.busy': 'Deeper validation is running',
  'check.deep.done_one':
    'Deeper validation found {count} issue. Results stay until an edit touches the files they read.',
  'check.deep.done_other':
    'Deeper validation found {count} issues. Results stay until an edit touches the files they read.',
  'check.deep.failed': 'Deeper validation failed, see the console',
  'check.deep.marker': 'Found by the deeper validation.',
  'check.deep.rule.stopDistance': 'stops close together',
  'check.deep.rule.duplicateTrips': 'duplicate trips',
  'check.deep.rule.blockOverlap': 'overlapping blocks',
  'check.deep.rule.travelSpeed': 'travel speed',
  'check.deep.rule.shapeStops': 'stops against shapes',
  'check.title': 'Check',
  'check.errors_one': '{count} error',
  'check.errors_other': '{count} errors',
  'check.warnings_one': '{count} warning',
  'check.warnings_other': '{count} warnings',
  'check.open': 'Open Check',
  'check.actionFailed': '{label} failed, see the console',
  'check.back': 'Back to Check',
  'storage.title': 'Storage',
  'storage.intro':
    'What the exported zip weighs, file by file, and the feeds this browser keeps',
  'storage.open': 'Open Storage',
  'storage.export': 'Export size: {size}',
  'storage.exportNote': 'Each file of the exported zip and its share',
  'storage.exportNoteSaves':
    'Each file of the exported zip and its share; cleanups save about {size}',
  'storage.exportWhy':
    "{zipped} as a zip, {bytes} uncompressed. Cleanup savings are estimated from each file's zipped bytes per row.",
  'storage.chartSegment': '`{file}`: {size} ({share})',
  'storage.chartOther_one': 'Other ({count} file): {size} ({share})',
  'storage.chartOther_other': 'Other ({count} files): {size} ({share})',
  'storage.rows_one': '{count} row',
  'storage.rows_other': '{count} rows',
  'storage.fileSize': '{zipped} zipped ({share}), {bytes} uncompressed',
  'storage.saves': 'Saves about {size}: {rows} rows of `{file}`',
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
  'storage.deleteApply': 'Delete {feeds}',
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
  'issues.emptyFile': 'Files with no header row',
  'issues.missingColumn': 'Missing required columns',
  'issues.invalidCharacter': 'whose `{field}` contains U+FFFD',
  'issues.invalidColor': 'invalid color',
  'issues.invalidCurrencyAmount': 'with an amount of the wrong precision',
  'issues.invalidEmail': 'invalid email',
  'issues.nearOrigin': 'with a point near 0, 0',
  'issues.nearPole': 'with a point near a pole',
  'issues.missingRecommendedField': 'missing a recommended field',
  'issues.missingRecommendedFile': 'Recommended files missing',
  'issues.moreThanOne': 'beyond the one row the file allows',
  'issues.mixedCase': 'whose `{field}` is not in mixed case',
  'issues.unknownColumn': 'Unknown columns',
  'issues.unknownColumnNote':
    'Kept and exported as an extension column; GTFS consumers ignore it.',
} as const;
