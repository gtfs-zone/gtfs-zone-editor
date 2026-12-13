/** Validation messages, in English. */
export const validation = {
  'deepRule.stopsTooClose':
    "stop '{stop}' is {distance} m from stop '{other}', less than 2 m",
  'deepRule.stationsTooClose':
    "station '{stop}' is {distance} m from station '{other}', less than 2 m",
  'deepRule.stopTooCloseToStation':
    "stop '{stop}' is {distance} m from station '{station}', which is not its `parent_station`",
  'deepRule.duplicateTrips':
    "trip '{trip}' has the same `service_id`, stops and times as trip '{other}'",
  'deepRule.blockOverlap':
    "trip '{trip}' overlaps trip '{other}' of `block_id` '{block}' on {date}",
  'deepRule.fastTravel':
    "{speed} km/h over {distance} km from stop '{from}' to stop '{to}' on trip '{trip}'",
  'deepRule.fastTravelFar':
    "{speed} km/h over {distance} km from stop '{from}' to the far stop '{to}' on trip '{trip}'",
  'deepRule.stopTooFarFromShape':
    "stop '{stop}' is {distance} m from shape '{shape}' of trip '{trip}', closest at {match}",
  'deepRule.stopTooFarFromShapeUserDistance':
    "stop '{stop}' is {distance} m from shape '{shape}' of trip '{trip}' at its `shape_dist_traveled` ({match})",
  'deepRule.stopTooManyMatches':
    "stop '{stop}' matches shape '{shape}' of trip '{trip}' in {count} places, closest at {match}",
  'deepRule.stopsOutOfOrder':
    "stop '{stop}' matches shape '{shape}' of trip '{trip}' at {match}, before the stop before it, '{prev}'",
  'rule.bothOrNeither': '{a} and {b} must both be set, or both left empty',
  'rule.requiredWhen': '`{field}` is required when {condition}',
  'rule.forbiddenWhen': '`{field}` is forbidden when {condition}',
  'rule.wallClock': '`{field}` must be a wall-clock time in HH:MM:SS format',
  'rule.notAfter24': '`{field}` must not be later than 24:00:00',
  'cond.transferType': '`transfer_type` is {type}',
  'cond.transferTypeStops': '`transfer_type` is empty, 0, 1, 2, or 3',
  'cond.window': 'a pickup/drop-off window is defined',
  'cond.times': '`arrival_time` or `departure_time` is defined',
  'cond.defined': '`{field}` is defined',
  'cond.timepoint': '`timepoint`=1',
  'flexRule.oneOf':
    'one of `stop_id`, `location_group_id` or `location_id` is required',
  'flexRule.exclusive': '{fields} are mutually exclusive: name exactly one',
  'flexRule.and': ' and ',
  'flexRule.windowRequired':
    'a pickup/drop-off window is required when `{field}` is defined',
  'flexRule.windowForbidden':
    'a pickup/drop-off window is forbidden when `arrival_time` or `departure_time` is defined',
  'flexRule.windowOrder':
    '`start_pickup_drop_off_window` must not be later than `end_pickup_drop_off_window`',
  'flexRule.pickupType':
    '`pickup_type` must be 1 or 2 when a pickup/drop-off window is defined',
  'flexRule.dropOffType':
    '`drop_off_type` must be 1, 2 or 3 when a pickup/drop-off window is defined',
  'flexRule.continuous':
    '`{field}` must be 1 or empty when a pickup/drop-off window is defined',
  'flexRule.firstLast':
    '`arrival_time` is required for the first and last stop of a trip',
  'flexRule.pickupForbidden':
    '`pickup_type`={value} is forbidden when a pickup/drop-off window is defined; it must be 1 or 2',
  'flexRule.pickupEmpty':
    '`pickup_type` must be 1 or 2 when a pickup/drop-off window is defined; empty is equivalent to 0',
  'flexRule.dropOffForbidden':
    '`drop_off_type`=0 is forbidden when a pickup/drop-off window is defined; it must be 1, 2 or 3',
  'flexRule.dropOffEmpty':
    '`drop_off_type` must be 1, 2 or 3 when a pickup/drop-off window is defined; empty is equivalent to 0',
  'flexRule.continuousForbidden':
    '`{field}`={value} is forbidden when a pickup/drop-off window is defined; it must be 1 or empty',
  'booking.requiredFor': '`{field}` is required for `booking_type`={type}',
  'booking.forbiddenFor': '`{field}` is forbidden for `booking_type`={type}',
  'booking.startDayMax':
    '`prior_notice_start_day` is forbidden for `booking_type`=1 when `prior_notice_duration_max` is defined',
  'booking.serviceOnly2':
    '`prior_notice_service_id` is only allowed for `booking_type`=2, not `booking_type`={type}',
  'ids.groupTaken':
    "`location_group_id` '{id}' is already used as {owner}; the ID must be unique across `stops.txt`, `locations.geojson` and `location_groups.txt`",
  'ids.taken':
    '"{id}" is already used as {owner}; the ID must be unique across `stops.txt`, `locations.geojson` and `location_groups.txt`.',
  'ids.ownerStop': 'a `stops.txt` `stop_id`',
  'ids.ownerZone': 'a `locations.geojson` id',
  'ids.ownerGroup': 'a `location_groups.txt` `location_group_id`',
  'freq.required': '`{field}` is required',
  'freq.invalidTime': "`{field}` '{value}' is not a valid time",
  'freq.endAfterStart': '`end_time` must be later than `start_time`',
  'freq.headway':
    "`headway_secs` '{value}' must be a positive whole number of seconds",
  'freq.exactTimes': "`exact_times` '{value}' must be 0, 1 or empty",
  'freq.overlap': 'headway period {period} overlaps {other} on the same trip',
  'renameRule.empty': 'ID cannot be empty',
  'renameRule.whitespace': 'ID cannot start or end with whitespace',
  'renameRule.taken': '`{table}` already has a row with ID "{id}"',
  'renameRule.unchanged': 'ID is unchanged',
  'value.mustBeNumber': 'Must be a number',
  'value.required': 'This field is required',
  'value.invalid': 'Invalid value',
  'value.month': 'Month must be between 01 and 12',
  'value.day': 'Day must be between 01 and 31',
  'value.year': 'Year must be between 1900 and 2200',
  'value.timeNumbers': 'Time must contain valid numbers',
  'value.minutes': 'Minutes must be between 00 and 59',
  'value.seconds': 'Seconds must be between 00 and 59',
  'value.hoursNegative': 'Hours cannot be negative',
  'value.validNumber': 'Must be a valid number',
  'value.validInteger': 'Must be a valid integer',
  'value.integerNoDecimals': 'Must be an integer (no decimal places)',
  'value.fieldError': '`{field}`: {message}',
  'shapeGeo.noGeometry': 'That feature has no geometry.',
  'shapeGeo.multiLine':
    'A shape is one line, but this MultiLineString has {count} parts. Join them into a single LineString first.',
  'shapeGeo.notLine':
    'A shape is a line, but this feature is a {type}. Draw a LineString instead.',
  'shapeGeo.tooFew':
    'A shape needs at least two points, this line has {count}.',
  'shapeGeo.badPoint': 'Point {n} has a non-numeric coordinate.',
  'geoIo.decompress': 'Could not decompress the geojson.io payload: {message}',
  'geoIo.encoding':
    'Unsupported geojson.io payload encoding: expected a "{gz}" or "{json}" prefix.',
  'geoIo.nothingPasted': 'Nothing pasted.',
  'geoIo.notUrl': 'That does not parse as a URL.',
  'geoIo.noData':
    'This geojson.io URL carries no `data` parameter. Draw something first, or paste the GeoJSON itself.',
  'geoIo.notCollection': 'Expected a GeoJSON FeatureCollection, got {type}.',
  'gpx.noPoints': 'No track points found in GPX file',
  'gpx.noValidPoints': 'No valid track points found in GPX file',
  'coords.invalid': 'Invalid coordinates: lat={lat}, lng={lng}',
  'coords.lat': 'Invalid latitude: {lat}. Must be between -90 and 90',
  'coords.lng': 'Invalid longitude: {lng}. Must be between -180 and 180',
  'stopRule.stationWithParent':
    "a station (`location_type`=1) must not have a `parent_station`, found '{parent}'",
  'stopRule.parentRequired':
    '`parent_station` is required for `location_type`={type}',
  'stopRule.wrongParentType':
    "`parent_station` '{parent}' has `location_type`={parentType}; a `location_type`={type} needs a parent of `location_type`={expected}",
  'stopRule.accessIncorrectLocation':
    '`stop_access` is forbidden for `location_type`={type}',
  'stopRule.accessNoParent':
    '`stop_access` is forbidden when `parent_station` is empty',
  'stopRule.unexpectedStopTime':
    '`stop_times` names this `location_type`={type} location; only stops and platforms (0) may have stop times',
  'stopRule.missingLevel':
    '`level_id` is required for a stop an elevator pathway (`pathway_mode`=5) connects',
  'pathwayRule.bidirectionalExitGate':
    'an exit gate (`pathway_mode`=7) must not be bidirectional',
  'pathwayRule.toStation':
    "`{field}` '{stop}' is a station (`location_type`=1); a pathway must end at a platform, entrance, generic node or boarding area",
  'pathwayRule.toPlatformWithBoardingAreas':
    "`{field}` '{stop}' is a platform with boarding areas; connect the pathway to its boarding areas instead",
  'pathwayRule.toStreetAccessStop':
    "`{field}` '{stop}' has `stop_access`=1 (reached from the street), so no pathway may connect to it",
  'pathwayRule.unreachableFromEntrance':
    'no entrance reaches this location through pathways',
  'pathwayRule.unreachableToExit':
    'no exit can be reached from this location through pathways',
  'pathwayRule.unreachableBoth':
    'pathways connect this location to no entrance and no exit',
  'transferRule.stopType':
    "`{field}` '{stop}' has `location_type`={type}; a transfer must name a stop or platform (0) or a station (1)",
  'transferRule.tripAndRoute':
    "`{tripField}` '{trip}' runs on route '{expected}', not on `{routeField}` '{route}'",
  'transferRule.tripAndStop':
    "`{tripField}` '{trip}' does not stop at `{stopField}` '{stop}'",
  'agencyRule.timezone':
    "`agency_timezone` '{actual}' differs from the first agency's '{expected}'; all agencies must share one timezone",
  'agencyRule.lang':
    "`agency_lang` '{actual}' differs from the first `agency_lang` '{expected}'",
  'agencyRule.missingAgencyId':
    '`agency_id` is required when the feed has {count} agencies',
  'agencyRule.feedLang':
    "`agency_lang` '{lang}' differs from `feed_info.feed_lang` '{feedLang}'; a feed in several languages sets `feed_lang` to mul",
  'agencyRule.feedContact':
    '`feed_info` should give `feed_contact_email` or `feed_contact_url`',
  'agencyRule.feedDate': '{given} is set, so {missing} should be too',
  'agencyRule.attributionRole':
    'an attribution should set at least one of `is_producer`, `is_operator` and `is_authority` to 1',
  'routeRule.shortNameTooLong':
    "`route_short_name` '{name}' is longer than {max} characters",
  'routeRule.longNameContainsShort':
    "`route_long_name` '{long}' starts with `route_short_name` '{short}'; apps often show both",
  'routeRule.sameNameAndDesc':
    '`route_desc` repeats `{field}`; it should describe the route, not name it',
  'routeRule.colorContrast':
    '`route_text_color` {text} on `route_color` {color} differs in luma by {difference}, under {min}',
  'routeRule.duplicateName':
    "route '{route}' has the same names, `route_type` and `agency_id`",
  'routeRule.sameRouteAndAgencyUrl':
    "`route_url` is the `agency_url` of '{agency}'",
  'routeRule.sameStopAndAgencyUrl':
    "`stop_url` is the `agency_url` of '{agency}'",
  'routeRule.sameStopAndRouteUrl': "`stop_url` is the `route_url` of '{route}'",
  'routeRule.bikeAllowance':
    "trip on ferry route '{route}' should set `bikes_allowed` to 1 or 2",
  'translationRule.withFieldValue':
    "`{field}` '{value}' must be empty: this `{table}` translation names its text by `field_value`",
  'translationRule.notKeyed':
    "`{field}` '{value}' must be empty: `{table}` rows are not named by it",
  'fieldRule.required': '`{field}` is required',
  'fieldRule.character':
    '`{field}` contains the replacement character (U+FFFD), a sign of a wrong text encoding',
  'fieldRule.url': "`{field}` '{value}' is not a valid URL",
  'fieldRule.email': "`{field}` '{value}' is not a valid email address",
  'fieldRule.color':
    "`{field}` '{value}' is not a color of six hexadecimal digits (RRGGBB)",
  'fieldRule.date': "`{field}` '{value}' is not a valid date (YYYYMMDD)",
  'fieldRule.time': "`{field}` '{value}' is not a valid time (HH:MM:SS)",
  'fieldRule.integer': "`{field}` '{value}' is not an integer",
  'fieldRule.float': "`{field}` '{value}' is not a number",
  'fieldRule.outOfRange':
    '`{field}` {value} is out of range: it must be {range}',
  'fieldRule.positive': 'greater than 0',
  'fieldRule.nonNegative': '0 or more',
  'fieldRule.nonZero': 'other than 0',
  'fieldRule.latitude': 'between -90 and 90',
  'fieldRule.longitude': 'between -180 and 180',
  'fieldRule.rangeOrder': '{end} is before {start}',
  'fieldRule.rangeEqual': '{end} equals {start}, so the range is empty',
  'fieldRule.nearOrigin':
    'the point {lat}, {lon} is within 1 degree of 0, 0, most likely a placeholder',
  'fieldRule.nearPole':
    'the point {lat}, {lon} is within 1 degree of a pole, most likely a mistake',
  'fieldRule.currencyAmount':
    '`{field}` {value} should have {digits} decimal places, as {currency} has',
  'fieldRule.emptyFile': '`{file}` is empty: it has no header row',
  'fieldRule.requiredColumn':
    '`{file}` has no `{field}` column, which is required',
  'fieldRule.duplicateKey': 'repeats the primary key of row {line} ({key})',
  'fieldRule.recommended': '`{field}` is recommended',
  'fieldRule.suggested': '`{field}` is worth filling',
  'fieldRule.enum':
    "`{field}` '{value}' is not a value the GTFS reference defines",
  'fieldRule.nonAscii':
    "`{field}` '{value}' has characters other than printable ASCII, which some consumers cannot match",
  'fieldRule.mixedCase':
    "`{field}` '{value}' should be written in mixed case, as riders read it",
  'fieldRule.moreThanOne': '`{file}` allows one row, but has {count}',
  'fieldRule.unknownColumn':
    '`{file}` has a `{field}` column the GTFS reference does not define',
  'stopRule.sameNameAndDescription':
    "`stop_desc` '{desc}' repeats `stop_name`; describe the location instead",
  'stopRule.childTooFar':
    "this stop is {distance} m from its `parent_station` '{parent}', more than {limit} m",
  'stopRule.platformWithoutParent':
    "this platform (`platform_code` '{code}') has no `parent_station`",
  'stopRule.parentMissingTimezone':
    "`stop_timezone` '{timezone}' is ignored: `parent_station` '{parent}' has no `stop_timezone`, and a location takes its parent's",
  'stopRule.childFar':
    "this stop is {distance} m from its `parent_station` '{parent}', more than {limit} m",
  'stopRule.withoutZone':
    '`zone_id` is empty, but a route that `fare_rules` prices by zone stops here',
  'pathwayRule.irrelevantMaxSlope':
    '`max_slope`={slope} applies only to walkways (1) and moving sidewalks (3), not to `pathway_mode`={mode}',
  'pathwayRule.loop': "`from_stop_id` and `to_stop_id` are both '{stop}'",
  'pathwayRule.danglingNode':
    "this generic node's pathways lead to one location only, '{stop}'",
  'transferRule.distance':
    "`from_stop_id` '{from}' and `to_stop_id` '{to}' are {km} km apart",
  'transferRule.midTripFrom':
    "an in-seat transfer leaves `{tripField}` '{trip}' at its last stop, not at `{stopField}` '{stop}'",
  'transferRule.midTripTo':
    "an in-seat transfer joins `{tripField}` '{trip}' at its first stop, not at `{stopField}` '{stop}'",
  'transferRule.inSeatRouteType':
    "`from_route_id` '{fromRoute}' has `route_type`={fromType}, `to_route_id` '{toRoute}' has `route_type`={toType}",
  'transferRule.walkingSpeed':
    '`min_transfer_time`={time} s is too short to walk {distance} m at {speed} m/s',
  'calendarRule.noActiveDay': 'monday to sunday are all 0',
  'calendarRule.expired': 'the service last runs on {date}, before today',
  'calendarRule.feedExpiration':
    '`feed_end_date` {date} is within {days} days; publish a feed valid until at least {suggested}',
  'calendarRule.futureFeed':
    '`feed_start_date` {date} is after today ({today})',
  'calendarRule.futureCalendar':
    'no service runs before {date}, after today ({today})',
  'calendarRule.gap': 'none between {from} and {to} ({days} days)',
  'calendarRule.bigGap': 'the service pauses: {gaps}',
  'calendarRule.extendsFar':
    'the service runs until {date}, more than {days} days from today',
  'calendarRule.feedBeyondWindow':
    '`feed_info` covers {feedStart} to {feedEnd}, but services run {start} to {end}, more than {days} days apart',
  'fareRule.transferCountRequired':
    '`transfer_count` is required when `from_leg_group_id` equals `to_leg_group_id`',
  'fareRule.transferCountInvalid':
    "`transfer_count` '{value}' must be -1 (no limit) or at least 1",
  'fareRule.transferCountForbidden':
    '`transfer_count` is forbidden when `from_leg_group_id` differs from `to_leg_group_id`',
  'fareRule.duplicateMedia':
    "same `fare_media_name` and `fare_media_type` as `fare_media_id` '{first}'",
  'fareRule.timeframeOverlap':
    "`start_time` '{start}' is before `end_time` '{end}' of row {line}, which has the same `timeframe_group_id` and `service_id`",
  'booking.durationOrder':
    '`prior_notice_duration_max` must not be less than `prior_notice_duration_min`',
  'booking.lastDayAfterStart':
    '`prior_notice_last_day` must not be greater than `prior_notice_start_day`',
  'geoRule.unknownElement':
    "'{element}' is not a member the GTFS spec defines for `locations.geojson`",
  'geoRule.missingElement': "the required member '{element}' is missing",
  'geoRule.rootType':
    "type is '{type}'; `locations.geojson` must be a FeatureCollection",
  'geoRule.featureType':
    "type is '{type}'; every feature must have type Feature",
  'geoRule.invalidGeometry': 'the {type} geometry is invalid: {reason}',
  'flexRule.missingRecord':
    'travel within one `{field}` needs two `stop_times` records on the trip, and this trip has only one',
  'flexRule.zoneOverlap':
    "`location_id` overlaps `location_id` '{other}' at `stop_sequence` {seq}, in an overlapping pickup/drop-off window with the same `pickup_type` or `drop_off_type`",
  'flexRule.bookingRuleMissing':
    '`{field}` is recommended when `{typeField}`=2',
  'flexRule.routeContinuous':
    "`{field}`={value} is forbidden because trip '{trip}' of this route has a pickup/drop-off window; it must be 1 or empty",
  'tripRule.onlyArrivalOrDeparture':
    '{present} is set but {missing} is empty; give both or neither',
  'tripRule.arrivalBeforePreviousDeparture':
    '`arrival_time` {arrival} is before the previous `departure_time` {departure}',
  'tripRule.timepointWithoutTimes': '`timepoint`=1 but `{field}` is empty',
  'tripRule.missingTimepointValue':
    'has a time but no `timepoint` value; give 1 for an exact time, 0 for an approximate one',
  'tripRule.missingTripEdge':
    'the first and last stop of a trip need `{field}`',
  'tripRule.sameTimeRun':
    '{count} consecutive `stop_times` share the time {time}',
  'tripRule.forbiddenDistance':
    '`shape_dist_traveled` is set on a row without `stop_id`',
  'tripRule.decreasingDistance':
    "`shape_dist_traveled` {dist} is not above the previous stop's {prev}",
  'tripRule.unusable': 'the trip has only one stop_time, so no one can ride it',
  'tripRule.distanceExceedsShape':
    "the last stop_time's `shape_dist_traveled` {dist} is beyond the largest of shape '{shape}' ({max}); its last stop is {metres} m from that point",
  'tripRule.headsignMatchesStop':
    "`trip_headsign` '{headsign}' is the name of stop '{stop}', which is not the last stop",
  'tripRule.distancesNoShapeDistances':
    "the `stop_times` carry `shape_dist_traveled` but shape '{shape}' lacks it on some points",
  'tripRule.blockRouteTypes':
    "the trips of `block_id` '{block}' run on `route_type` {types}",
  'shapeRule.singlePoint': 'the shape has only one point',
  'shapeRule.decreasing':
    "`shape_dist_traveled` {dist} is below the previous point's {prev}",
  'shapeRule.equalSameCoordinates':
    'repeats the previous point: same coordinates and `shape_dist_traveled`',
  'shapeRule.equalDiffCoordinates':
    "`shape_dist_traveled` {dist} equals the previous point's, {metres} m away",
} as const;
