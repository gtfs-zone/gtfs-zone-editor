# Validation coverage

How the editor's Check pass (`src/feed/feed-validate.ts`) lines up with the
[MobilityData GTFS validator](https://gtfs-validator.mobilitydata.org/rules.html).
Mapped against the validator's `master` at `6bc66da` (2026-12-01): every
`@GtfsValidationNotice` under `main/` and `core/`, 196 live notices plus 4
deprecated ones.

## Legend

- **Severity**: the validator's.
- **Ours**: the editor code that reports the same problem, if any.
- **Status**:
  - *covered*: ours reports what the notice reports (the severity can differ;
    the note says so).
  - *partly*: ours reports a subset (fewer files or fields, a narrower rule)
    or a different rule for the same problem.
  - *not covered*: nothing reports it; it can run in the feed worker over the
    store.
  - *not covered (import)*: it needs the raw file (bytes, line endings, column
    order, row order, raw JSON), which the store does not keep. It belongs in
    the loader, not the Check pass.
  - *can't run*: it reports a failure inside the validator itself, not a
    problem with the feed.
- **Cost**, for what is not fully covered:
  - *cheap*: one walk over a table, or once per stop list or per shape, or
    over small tables (agency, routes, stops, pathways, transfers, fares).
    Fits the idle pass.
  - *heavy*: per-stop_time geometry, comparing stop_times across trips or
    blocks, or pairwise over stops. Runs only on demand ("Run deeper
    validation").

## Summary

| Status | Notices |
| --- | --- |
| covered | 37 |
| partly | 27 |
| not covered | 115 |
| not covered (import) | 11 |
| can't run | 6 |
| **total** | **196** |

Open work (partly or not covered) by severity and cost:

| Severity | Cheap | Heavy |
| --- | --- | --- |
| error | 78 | 1 |
| warning | 47 | 10 |
| info | 17 | 0 |

## Notices

### Files and parsing

| Notice | Severity | Ours | Status | Cost | Notes |
| --- | --- | --- | --- | --- | --- |
| [`csv_parsing_failed`](https://gtfs-validator.mobilitydata.org/rules.html#csv_parsing_failed-rule) | error |  | not covered (import) | cheap | needs the raw file; the store keeps parsed rows only, so this belongs in the loader (web-common `csv-stream.ts`). Papa errors are counted per table today but only logged |
| [`duplicated_column`](https://gtfs-validator.mobilitydata.org/rules.html#duplicated_column-rule) | error |  | not covered (import) | cheap | needs the raw file; the store keeps parsed rows only, so this belongs in the loader (web-common `csv-stream.ts`) |
| [`empty_column_name`](https://gtfs-validator.mobilitydata.org/rules.html#empty_column_name-rule) | error |  | not covered (import) | cheap | needs the raw file; the store keeps parsed rows only, so this belongs in the loader (web-common `csv-stream.ts`) |
| [`empty_file`](https://gtfs-validator.mobilitydata.org/rules.html#empty_file-rule) | error | `EMPTY_FILE` | partly | cheap | ours fires on required files with no rows (that is `empty_required_file`); a header-less optional file is not reported |
| [`empty_required_file`](https://gtfs-validator.mobilitydata.org/rules.html#empty_required_file-rule) | error | `EMPTY_FILE` | covered | cheap | agency, routes, stops, trips, stop_times. Raised together with MISSING_REQUIRED_FILE for the same file |
| [`empty_row`](https://gtfs-validator.mobilitydata.org/rules.html#empty_row-rule) | warning |  | not covered (import) | cheap | needs the raw file; the store keeps parsed rows only, so this belongs in the loader (web-common `csv-stream.ts`). Empty lines are skipped on import |
| [`invalid_input_files_in_subfolder`](https://gtfs-validator.mobilitydata.org/rules.html#invalid_input_files_in_subfolder-rule) | error |  | not covered (import) | cheap | the loader takes files from subfolders by their base name and reports nothing |
| [`invalid_line_ending`](https://gtfs-validator.mobilitydata.org/rules.html#invalid_line_ending-rule) | error |  | not covered (import) | cheap | needs the raw file; the store keeps parsed rows only, so this belongs in the loader (web-common `csv-stream.ts`) |
| [`invalid_row_length`](https://gtfs-validator.mobilitydata.org/rules.html#invalid_row_length-rule) | error |  | not covered (import) | cheap | needs the raw file; the store keeps parsed rows only, so this belongs in the loader (web-common `csv-stream.ts`). A short row loads with the missing values empty |
| [`missing_required_column`](https://gtfs-validator.mobilitydata.org/rules.html#missing_required_column-rule) | error | `MISSING_REQUIRED_FIELD` | partly | cheap | a missing column shows as empty values on the hand-picked required fields only |
| [`missing_required_file`](https://gtfs-validator.mobilitydata.org/rules.html#missing_required_file-rule) | error | `MISSING_REQUIRED_FILE` | partly | cheap | ours also fires on an empty file; feed_info.txt, required when translations.txt exists, is not checked |
| [`missing_recommended_file`](https://gtfs-validator.mobilitydata.org/rules.html#missing_recommended_file-rule) | warning |  | not covered | cheap | feed_info.txt; shapes.txt unless the feed is zone or stop-group flex only |
| [`more_than_one_entity`](https://gtfs-validator.mobilitydata.org/rules.html#more_than_one_entity-rule) | warning |  | not covered | cheap | feed_info.txt with more than one row |
| [`new_line_in_value`](https://gtfs-validator.mobilitydata.org/rules.html#new_line_in_value-rule) | error | `UNCLEAN_VALUE` | partly | cheap | our control-character test catches `\n` / `\r` as a warning, not an error |
| [`too_many_rows`](https://gtfs-validator.mobilitydata.org/rules.html#too_many_rows-rule) | error |  | can't run |  | a guard against the validator's own row-index limits; our store has none of that kind |
| [`unknown_column`](https://gtfs-validator.mobilitydata.org/rules.html#unknown_column-rule) | info |  | not covered | cheap | the store keeps extension columns; listing them as info is cheap |
| [`unknown_file`](https://gtfs-validator.mobilitydata.org/rules.html#unknown_file-rule) | info | `UNKNOWN_FILE` | covered | cheap | ours is a warning, theirs info |
| [`unsorted_stop_times`](https://gtfs-validator.mobilitydata.org/rules.html#unsorted_stop_times-rule) | info |  | not covered (import) | cheap | the store regroups stop_times by trip, so file order is gone after import |
| [`i_o_error`](https://gtfs-validator.mobilitydata.org/rules.html#i_o_error-rule) | error |  | can't run |  | Java I/O failure inside the validator; our loader reports its own read errors |
| [`runtime_exception_in_loader_error`](https://gtfs-validator.mobilitydata.org/rules.html#runtime_exception_in_loader_error-rule) | error |  | can't run |  | Java exception inside the validator's loader |
| [`runtime_exception_in_validator_error`](https://gtfs-validator.mobilitydata.org/rules.html#runtime_exception_in_validator_error-rule) | error |  | can't run |  | Java exception inside one of the validator's rules |
| [`thread_execution_error`](https://gtfs-validator.mobilitydata.org/rules.html#thread_execution_error-rule) | error |  | can't run |  | Java multithreading failure inside the validator |
| [`u_r_i_syntax_error`](https://gtfs-validator.mobilitydata.org/rules.html#u_r_i_syntax_error-rule) | error |  | can't run |  | Java `URI` parse failure inside the validator (output paths, not feed data) |

### Field values and keys

| Notice | Severity | Ours | Status | Cost | Notes |
| --- | --- | --- | --- | --- | --- |
| [`missing_required_field`](https://gtfs-validator.mobilitydata.org/rules.html#missing_required_field-rule) | error | `MISSING_REQUIRED_FIELD` | partly | cheap | hand-picked fields in agency, routes, stops, trips, stop_times, calendar, calendar_dates, shapes; not spec-derived |
| [`missing_recommended_field`](https://gtfs-validator.mobilitydata.org/rules.html#missing_recommended_field-rule) | warning |  | not covered | cheap | e.g. feed_info contact, agency_id, route colors; read the per-file lists from the validator |
| [`invalid_character`](https://gtfs-validator.mobilitydata.org/rules.html#invalid_character-rule) | error |  | not covered | cheap | U+FFFD and similar in text fields |
| [`invalid_color`](https://gtfs-validator.mobilitydata.org/rules.html#invalid_color-rule) | error |  | not covered | cheap | route_color / route_text_color; `isGtfsHexColor` exists, ROUTE_TEXT_CONTRAST skips bad values silently |
| [`invalid_currency`](https://gtfs-validator.mobilitydata.org/rules.html#invalid_currency-rule) | error | `INVALID_CODE` | covered | cheap | ours is a warning, theirs an error |
| [`invalid_currency_amount`](https://gtfs-validator.mobilitydata.org/rules.html#invalid_currency_amount-rule) | error |  | not covered | cheap | decimal places per ISO 4217 currency |
| [`invalid_date`](https://gtfs-validator.mobilitydata.org/rules.html#invalid_date-rule) | error | `INVALID_DATE_FORMAT` | partly | cheap | calendar and calendar_dates only; feed_info dates are not checked |
| [`invalid_email`](https://gtfs-validator.mobilitydata.org/rules.html#invalid_email-rule) | error |  | not covered | cheap |  |
| [`invalid_float`](https://gtfs-validator.mobilitydata.org/rules.html#invalid_float-rule) | error |  | not covered | cheap | only lat/lon are range-checked; other float fields are not parsed |
| [`invalid_integer`](https://gtfs-validator.mobilitydata.org/rules.html#invalid_integer-rule) | error | `INVALID_NUMBER` | partly | cheap | stop_sequence and shape_pt_sequence only |
| [`invalid_language_code`](https://gtfs-validator.mobilitydata.org/rules.html#invalid_language_code-rule) | error | `INVALID_CODE` | covered | cheap | ours is a warning, theirs an error |
| [`invalid_phone_number`](https://gtfs-validator.mobilitydata.org/rules.html#invalid_phone_number-rule) | error |  | not covered | cheap | the validator uses libphonenumber; `libphonenumber-js` would add to the worker bundle |
| [`invalid_time`](https://gtfs-validator.mobilitydata.org/rules.html#invalid_time-rule) | error | `INVALID_TIME_FORMAT` | partly | cheap | stop_times only; frequencies and timeframes report through CONDITIONAL_PRESENCE |
| [`invalid_timezone`](https://gtfs-validator.mobilitydata.org/rules.html#invalid_timezone-rule) | error | `INVALID_CODE` | covered | cheap | ours is a warning, theirs an error |
| [`invalid_url`](https://gtfs-validator.mobilitydata.org/rules.html#invalid_url-rule) | error | `INVALID_URL` | partly | cheap | agency_url only |
| [`leading_or_trailing_whitespaces`](https://gtfs-validator.mobilitydata.org/rules.html#leading_or_trailing_whitespaces-rule) | warning | `UNCLEAN_VALUE` | covered | cheap | ours also flags control characters |
| [`non_ascii_or_non_printable_char`](https://gtfs-validator.mobilitydata.org/rules.html#non_ascii_or_non_printable_char-rule) | warning | `UNCLEAN_VALUE` | partly | cheap | ours catches control characters only, not non-ASCII in ids |
| [`number_out_of_range`](https://gtfs-validator.mobilitydata.org/rules.html#number_out_of_range-rule) | error | `INVALID_COORDINATE` | partly | cheap | lat/lon only |
| [`point_near_origin`](https://gtfs-validator.mobilitydata.org/rules.html#point_near_origin-rule) | error |  | not covered | cheap |  |
| [`point_near_pole`](https://gtfs-validator.mobilitydata.org/rules.html#point_near_pole-rule) | error |  | not covered | cheap |  |
| [`unexpected_enum_value`](https://gtfs-validator.mobilitydata.org/rules.html#unexpected_enum_value-rule) | warning | `UNKNOWN_ROUTE_TYPE`, `UNKNOWN_LOCATION_TYPE`, `INVALID_EXCEPTION_TYPE` | partly | cheap | three fields only; every other enum is unchecked. exception_type is an error in ours |
| [`mixed_case_recommended_field`](https://gtfs-validator.mobilitydata.org/rules.html#mixed_case_recommended_field-rule) | warning |  | not covered | cheap |  |
| [`duplicate_key`](https://gtfs-validator.mobilitydata.org/rules.html#duplicate_key-rule) | error | `DUPLICATE_ID`, `DUPLICATE_KEY` | partly | cheap | agency, routes, stops, trips, location_groups and frequencies; other primary keys unchecked |
| [`foreign_key_violation`](https://gtfs-validator.mobilitydata.org/rules.html#foreign_key_violation-rule) | error | `INVALID_REFERENCE` | covered | cheap | every spec foreign key; calendar_dates.service_id is skipped on purpose (it defines services) |
| [`start_and_end_range_equal`](https://gtfs-validator.mobilitydata.org/rules.html#start_and_end_range_equal-rule) | error | `CONDITIONAL_PRESENCE` | partly | cheap | frequencies only |
| [`start_and_end_range_out_of_order`](https://gtfs-validator.mobilitydata.org/rules.html#start_and_end_range_out_of_order-rule) | error | `CONDITIONAL_PRESENCE` | partly | cheap | frequencies only; calendar and feed_info ranges unchecked |

### Agency, feed_info and licenses

| Notice | Severity | Ours | Status | Cost | Notes |
| --- | --- | --- | --- | --- | --- |
| [`missing_required_agency_id`](https://gtfs-validator.mobilitydata.org/rules.html#missing_required_agency_id-rule) | error | `MISSING_REQUIRED_FIELD` | partly | cheap | agency.txt only; routes.agency_id and fare_attributes.agency_id with several agencies are not checked |
| [`inconsistent_agency_lang`](https://gtfs-validator.mobilitydata.org/rules.html#inconsistent_agency_lang-rule) | warning |  | not covered | cheap |  |
| [`inconsistent_agency_timezone`](https://gtfs-validator.mobilitydata.org/rules.html#inconsistent_agency_timezone-rule) | error |  | not covered | cheap |  |
| [`feed_info_lang_and_agency_lang_mismatch`](https://gtfs-validator.mobilitydata.org/rules.html#feed_info_lang_and_agency_lang_mismatch-rule) | warning |  | not covered | cheap |  |
| [`missing_feed_contact_email_and_url`](https://gtfs-validator.mobilitydata.org/rules.html#missing_feed_contact_email_and_url-rule) | warning |  | not covered | cheap |  |
| [`missing_feed_info_date`](https://gtfs-validator.mobilitydata.org/rules.html#missing_feed_info_date-rule) | warning |  | not covered | cheap |  |
| [`attribution_without_role`](https://gtfs-validator.mobilitydata.org/rules.html#attribution_without_role-rule) | warning |  | not covered | cheap |  |
| [`deprecated_license_spdx_id`](https://gtfs-validator.mobilitydata.org/rules.html#deprecated_license_spdx_id-rule) | warning |  | not covered | cheap | needs the SPDX list in the bundle |
| [`forbidden_license_spdx_id_or_custom_license_url`](https://gtfs-validator.mobilitydata.org/rules.html#forbidden_license_spdx_id_or_custom_license_url-rule) | error |  | not covered | cheap |  |
| [`invalid_license_spdx_id`](https://gtfs-validator.mobilitydata.org/rules.html#invalid_license_spdx_id-rule) | error |  | not covered | cheap | needs the SPDX list in the bundle |
| [`licenses_unknown_table_name`](https://gtfs-validator.mobilitydata.org/rules.html#licenses_unknown_table_name-rule) | warning |  | not covered | cheap |  |
| [`missing_license_spdx_id_or_custom_license_url`](https://gtfs-validator.mobilitydata.org/rules.html#missing_license_spdx_id_or_custom_license_url-rule) | error |  | not covered | cheap |  |

### Routes

| Notice | Severity | Ours | Status | Cost | Notes |
| --- | --- | --- | --- | --- | --- |
| [`route_both_short_and_long_name_missing`](https://gtfs-validator.mobilitydata.org/rules.html#route_both_short_and_long_name_missing-rule) | error | `MISSING_REQUIRED_FIELD` | covered | cheap |  |
| [`route_color_contrast`](https://gtfs-validator.mobilitydata.org/rules.html#route_color_contrast-rule) | warning | `ROUTE_TEXT_CONTRAST` | partly | cheap | ours is a cleanup on WCAG contrast under 3:1 with spec defaults; theirs a warning on a Rec. 601 luma difference under 72, explicit colors only |
| [`route_long_name_contains_short_name`](https://gtfs-validator.mobilitydata.org/rules.html#route_long_name_contains_short_name-rule) | warning |  | not covered | cheap |  |
| [`route_short_name_too_long`](https://gtfs-validator.mobilitydata.org/rules.html#route_short_name_too_long-rule) | warning |  | not covered | cheap |  |
| [`same_name_and_description_for_route`](https://gtfs-validator.mobilitydata.org/rules.html#same_name_and_description_for_route-rule) | warning |  | not covered | cheap |  |
| [`duplicate_route_name`](https://gtfs-validator.mobilitydata.org/rules.html#duplicate_route_name-rule) | warning |  | not covered | cheap |  |
| [`route_networks_specified_in_more_than_one_file`](https://gtfs-validator.mobilitydata.org/rules.html#route_networks_specified_in_more_than_one_file-rule) | error | `NETWORK_ID_CONFLICT` | covered | cheap |  |
| [`same_route_and_agency_url`](https://gtfs-validator.mobilitydata.org/rules.html#same_route_and_agency_url-rule) | warning |  | not covered | cheap |  |
| [`same_stop_and_agency_url`](https://gtfs-validator.mobilitydata.org/rules.html#same_stop_and_agency_url-rule) | warning |  | not covered | cheap |  |
| [`same_stop_and_route_url`](https://gtfs-validator.mobilitydata.org/rules.html#same_stop_and_route_url-rule) | warning |  | not covered | cheap |  |
| [`missing_bike_allowance`](https://gtfs-validator.mobilitydata.org/rules.html#missing_bike_allowance-rule) | warning |  | not covered | cheap | ferry trips |

### Stops and stations

| Notice | Severity | Ours | Status | Cost | Notes |
| --- | --- | --- | --- | --- | --- |
| [`missing_stop_name`](https://gtfs-validator.mobilitydata.org/rules.html#missing_stop_name-rule) | error | `MISSING_REQUIRED_FIELD` | partly | cheap | ours requires stop_name for every location_type; the spec only for 0, 1 and 2, so generic nodes and boarding areas are over-reported |
| [`same_name_and_description_for_stop`](https://gtfs-validator.mobilitydata.org/rules.html#same_name_and_description_for_stop-rule) | warning |  | not covered | cheap |  |
| [`stop_without_location`](https://gtfs-validator.mobilitydata.org/rules.html#stop_without_location-rule) | error | `MISSING_REQUIRED_FIELD`, `MISSING_COORDS_INHERITED` | partly | cheap | ours accepts coordinates inherited from a parent station (as a warning); the spec does not |
| [`location_without_parent_station`](https://gtfs-validator.mobilitydata.org/rules.html#location_without_parent_station-rule) | error |  | not covered | cheap |  |
| [`platform_without_parent_station`](https://gtfs-validator.mobilitydata.org/rules.html#platform_without_parent_station-rule) | info |  | not covered | cheap |  |
| [`station_with_parent_station`](https://gtfs-validator.mobilitydata.org/rules.html#station_with_parent_station-rule) | error |  | not covered | cheap |  |
| [`wrong_parent_location_type`](https://gtfs-validator.mobilitydata.org/rules.html#wrong_parent_location_type-rule) | error |  | not covered | cheap |  |
| [`parent_station_missing_timezone`](https://gtfs-validator.mobilitydata.org/rules.html#parent_station_missing_timezone-rule) | info |  | not covered | cheap |  |
| [`missing_level_id`](https://gtfs-validator.mobilitydata.org/rules.html#missing_level_id-rule) | error |  | not covered | cheap |  |
| [`stop_access_specified_for_incorrect_location`](https://gtfs-validator.mobilitydata.org/rules.html#stop_access_specified_for_incorrect_location-rule) | error |  | not covered | cheap |  |
| [`stop_access_specified_for_stop_with_no_parent_station`](https://gtfs-validator.mobilitydata.org/rules.html#stop_access_specified_for_stop_with_no_parent_station-rule) | error |  | not covered | cheap |  |
| [`child_stop_far_from_parent_station`](https://gtfs-validator.mobilitydata.org/rules.html#child_stop_far_from_parent_station-rule) | info |  | not covered | cheap |  |
| [`child_stop_too_far_from_parent_station`](https://gtfs-validator.mobilitydata.org/rules.html#child_stop_too_far_from_parent_station-rule) | warning |  | not covered | cheap |  |
| [`stops_too_close`](https://gtfs-validator.mobilitydata.org/rules.html#stops_too_close-rule) | warning |  | not covered | heavy | pairwise distance over all stops; needs a spatial index |
| [`stations_too_close`](https://gtfs-validator.mobilitydata.org/rules.html#stations_too_close-rule) | warning |  | not covered | heavy | pairwise distance over all stations |
| [`stop_too_close_to_non_parent_station`](https://gtfs-validator.mobilitydata.org/rules.html#stop_too_close_to_non_parent_station-rule) | warning |  | not covered | heavy | pairwise distance, stops against stations |
| [`unused_station`](https://gtfs-validator.mobilitydata.org/rules.html#unused_station-rule) | warning | `UNUSED_ROW` | covered | cheap | ours is a cleanup with a delete fix |
| [`stop_without_stop_time`](https://gtfs-validator.mobilitydata.org/rules.html#stop_without_stop_time-rule) | warning | `UNUSED_ROW` | partly | cheap | ours skips a stop any other file names (transfers, stop_areas, ...); theirs looks at stop_times only |
| [`location_with_unexpected_stop_time`](https://gtfs-validator.mobilitydata.org/rules.html#location_with_unexpected_stop_time-rule) | error |  | not covered | cheap | stop_times.stop_id pointing at a station, entrance, node or boarding area |
| [`stop_without_zone_id`](https://gtfs-validator.mobilitydata.org/rules.html#stop_without_zone_id-rule) | info |  | not covered | cheap | fare_rules zone fares only |

### Trips and stop_times

| Notice | Severity | Ours | Status | Cost | Notes |
| --- | --- | --- | --- | --- | --- |
| [`unused_trip`](https://gtfs-validator.mobilitydata.org/rules.html#unused_trip-rule) | warning | `TRIP_WITHOUT_STOP_TIMES` | covered | cheap |  |
| [`unusable_trip`](https://gtfs-validator.mobilitydata.org/rules.html#unusable_trip-rule) | warning |  | not covered | cheap | one stop per trip; per stop list |
| [`missing_trip_edge`](https://gtfs-validator.mobilitydata.org/rules.html#missing_trip_edge-rule) | error |  | not covered | cheap | first or last stop without times; per trip, in the time scan |
| [`stop_time_with_only_arrival_or_departure_time`](https://gtfs-validator.mobilitydata.org/rules.html#stop_time_with_only_arrival_or_departure_time-rule) | error |  | not covered | cheap | per row, in the time scan |
| [`stop_time_with_arrival_before_previous_departure_time`](https://gtfs-validator.mobilitydata.org/rules.html#stop_time_with_arrival_before_previous_departure_time-rule) | error |  | not covered | cheap | per trip, in the time scan |
| [`stop_time_timepoint_without_times`](https://gtfs-validator.mobilitydata.org/rules.html#stop_time_timepoint_without_times-rule) | error |  | not covered | cheap |  |
| [`missing_timepoint_value`](https://gtfs-validator.mobilitydata.org/rules.html#missing_timepoint_value-rule) | warning |  | not covered | cheap | per stop list |
| [`too_many_consecutive_stop_times_with_same_time`](https://gtfs-validator.mobilitydata.org/rules.html#too_many_consecutive_stop_times_with_same_time-rule) | info |  | not covered | cheap | per trip, in the time scan |
| [`decreasing_or_equal_stop_time_distance`](https://gtfs-validator.mobilitydata.org/rules.html#decreasing_or_equal_stop_time_distance-rule) | error |  | not covered | cheap | per stop list |
| [`forbidden_shape_dist_traveled`](https://gtfs-validator.mobilitydata.org/rules.html#forbidden_shape_dist_traveled-rule) | error |  | not covered | cheap | per stop list |
| [`trip_headsign_matches_intermediate_stop`](https://gtfs-validator.mobilitydata.org/rules.html#trip_headsign_matches_intermediate_stop-rule) | info |  | not covered | cheap | per stop list |
| [`trip_with_shape_dist_traveled_but_no_shape_distances`](https://gtfs-validator.mobilitydata.org/rules.html#trip_with_shape_dist_traveled_but_no_shape_distances-rule) | info |  | not covered | cheap | per stop list and shape |
| [`trip_distance_exceeds_shape_distance`](https://gtfs-validator.mobilitydata.org/rules.html#trip_distance_exceeds_shape_distance-rule) | error |  | not covered | cheap | per stop list: last shape_dist_traveled against the shape's last |
| [`trip_distance_exceeds_shape_distance_below_threshold`](https://gtfs-validator.mobilitydata.org/rules.html#trip_distance_exceeds_shape_distance_below_threshold-rule) | warning |  | not covered | cheap | as above |
| [`duplicate_trips`](https://gtfs-validator.mobilitydata.org/rules.html#duplicate_trips-rule) | warning |  | not covered | heavy | compares every trip's times across trips (hash grouping) |
| [`block_trips_with_overlapping_stop_times`](https://gtfs-validator.mobilitydata.org/rules.html#block_trips_with_overlapping_stop_times-rule) | error |  | not covered | heavy | cross-trip within each block, per shared service date |
| [`inconsistent_route_type_for_block_id`](https://gtfs-validator.mobilitydata.org/rules.html#inconsistent_route_type_for_block_id-rule) | warning |  | not covered | cheap | trips and routes only, no stop_times |
| [`fast_travel_between_consecutive_stops`](https://gtfs-validator.mobilitydata.org/rules.html#fast_travel_between_consecutive_stops-rule) | warning |  | not covered | heavy | per-stop_time distance and speed |
| [`fast_travel_between_far_stops`](https://gtfs-validator.mobilitydata.org/rules.html#fast_travel_between_far_stops-rule) | warning |  | not covered | heavy | per-stop_time distance and speed |
| [`stop_too_far_from_shape`](https://gtfs-validator.mobilitydata.org/rules.html#stop_too_far_from_shape-rule) | warning |  | not covered | heavy | stop-to-shape matching per stop_time |
| [`stop_too_far_from_shape_using_user_distance`](https://gtfs-validator.mobilitydata.org/rules.html#stop_too_far_from_shape_using_user_distance-rule) | warning |  | not covered | heavy | stop-to-shape matching per stop_time |
| [`stop_has_too_many_matches_for_shape`](https://gtfs-validator.mobilitydata.org/rules.html#stop_has_too_many_matches_for_shape-rule) | warning |  | not covered | heavy | stop-to-shape matching per stop_time |
| [`stops_match_shape_out_of_order`](https://gtfs-validator.mobilitydata.org/rules.html#stops_match_shape_out_of_order-rule) | warning |  | not covered | heavy | stop-to-shape matching per stop_time |

### Shapes

| Notice | Severity | Ours | Status | Cost | Notes |
| --- | --- | --- | --- | --- | --- |
| [`decreasing_shape_distance`](https://gtfs-validator.mobilitydata.org/rules.html#decreasing_shape_distance-rule) | error |  | not covered | cheap | per shape, in the shape scan |
| [`equal_shape_distance_diff_coordinates`](https://gtfs-validator.mobilitydata.org/rules.html#equal_shape_distance_diff_coordinates-rule) | error |  | not covered | cheap | per shape, in the shape scan |
| [`equal_shape_distance_diff_coordinates_distance_below_threshold`](https://gtfs-validator.mobilitydata.org/rules.html#equal_shape_distance_diff_coordinates_distance_below_threshold-rule) | warning |  | not covered | cheap | per shape, in the shape scan |
| [`equal_shape_distance_same_coordinates`](https://gtfs-validator.mobilitydata.org/rules.html#equal_shape_distance_same_coordinates-rule) | warning |  | not covered | cheap | per shape, in the shape scan; SHAPE_SIMPLIFIABLE already drops these points |
| [`single_shape_point`](https://gtfs-validator.mobilitydata.org/rules.html#single_shape_point-rule) | warning |  | not covered | cheap |  |
| [`unused_shape`](https://gtfs-validator.mobilitydata.org/rules.html#unused_shape-rule) | warning | `UNUSED_ROW` | covered | cheap | ours is a cleanup with a delete fix |

### Calendar and feed window

| Notice | Severity | Ours | Status | Cost | Notes |
| --- | --- | --- | --- | --- | --- |
| [`missing_calendar_and_calendar_date_files`](https://gtfs-validator.mobilitydata.org/rules.html#missing_calendar_and_calendar_date_files-rule) | error | `MISSING_CALENDAR_FILE` | covered | cheap |  |
| [`service_has_no_active_day_of_the_week`](https://gtfs-validator.mobilitydata.org/rules.html#service_has_no_active_day_of_the_week-rule) | warning |  | not covered | cheap |  |
| [`expired_calendar`](https://gtfs-validator.mobilitydata.org/rules.html#expired_calendar-rule) | warning |  | not covered | cheap | relative to today |
| [`feed_expiration_date7_days`](https://gtfs-validator.mobilitydata.org/rules.html#feed_expiration_date7_days-rule) | warning |  | not covered | cheap | relative to today |
| [`feed_expiration_date30_days`](https://gtfs-validator.mobilitydata.org/rules.html#feed_expiration_date30_days-rule) | warning |  | not covered | cheap | relative to today |
| [`future_feed`](https://gtfs-validator.mobilitydata.org/rules.html#future_feed-rule) | info |  | not covered | cheap | relative to today |
| [`future_calendar`](https://gtfs-validator.mobilitydata.org/rules.html#future_calendar-rule) | info |  | not covered | cheap | relative to today |
| [`trip_coverage_not_active_for_next7_days`](https://gtfs-validator.mobilitydata.org/rules.html#trip_coverage_not_active_for_next7_days-rule) | warning |  | not covered | cheap | relative to today; trips per service date |
| [`big_gap_in_service`](https://gtfs-validator.mobilitydata.org/rules.html#big_gap_in_service-rule) | info |  | not covered | cheap |  |
| [`service_extends_far_in_the_future`](https://gtfs-validator.mobilitydata.org/rules.html#service_extends_far_in_the_future-rule) | info |  | not covered | cheap | relative to today |
| [`service_window_outside_feed_period`](https://gtfs-validator.mobilitydata.org/rules.html#service_window_outside_feed_period-rule) | info | `FEED_INFO_NARROWER_THAN_SERVICE` | covered | cheap | ours is a cleanup that moves the feed_info date; theirs info |
| [`feed_valid_beyond_total_service_window`](https://gtfs-validator.mobilitydata.org/rules.html#feed_valid_beyond_total_service_window-rule) | info |  | not covered | cheap | the opposite of FEED_INFO_NARROWER_THAN_SERVICE |

### Frequencies and transfers

| Notice | Severity | Ours | Status | Cost | Notes |
| --- | --- | --- | --- | --- | --- |
| [`overlapping_frequency`](https://gtfs-validator.mobilitydata.org/rules.html#overlapping_frequency-rule) | error | `FREQUENCY_OVERLAP` | covered | cheap |  |
| [`transfer_distance_above_2_km`](https://gtfs-validator.mobilitydata.org/rules.html#transfer_distance_above_2_km-rule) | info |  | not covered | cheap |  |
| [`transfer_distance_too_large`](https://gtfs-validator.mobilitydata.org/rules.html#transfer_distance_too_large-rule) | warning |  | not covered | cheap |  |
| [`transfer_walking_speed_too_fast`](https://gtfs-validator.mobilitydata.org/rules.html#transfer_walking_speed_too_fast-rule) | info |  | not covered | cheap |  |
| [`transfer_with_invalid_stop_location_type`](https://gtfs-validator.mobilitydata.org/rules.html#transfer_with_invalid_stop_location_type-rule) | error |  | not covered | cheap |  |
| [`transfer_with_invalid_trip_and_route`](https://gtfs-validator.mobilitydata.org/rules.html#transfer_with_invalid_trip_and_route-rule) | error |  | not covered | cheap |  |
| [`transfer_with_invalid_trip_and_stop`](https://gtfs-validator.mobilitydata.org/rules.html#transfer_with_invalid_trip_and_stop-rule) | error |  | not covered | cheap | reads the stop list of each trip a transfer names |
| [`transfer_with_suspicious_mid_trip_in_seat`](https://gtfs-validator.mobilitydata.org/rules.html#transfer_with_suspicious_mid_trip_in_seat-rule) | warning |  | not covered | cheap |  |
| [`inconsistent_route_type_for_in_seat_transfer`](https://gtfs-validator.mobilitydata.org/rules.html#inconsistent_route_type_for_in_seat_transfer-rule) | warning |  | not covered | cheap |  |

### Pathways

| Notice | Severity | Ours | Status | Cost | Notes |
| --- | --- | --- | --- | --- | --- |
| [`bidirectional_exit_gate`](https://gtfs-validator.mobilitydata.org/rules.html#bidirectional_exit_gate-rule) | error |  | not covered | cheap |  |
| [`irrelevant_max_slope_set_for_pathway_mode`](https://gtfs-validator.mobilitydata.org/rules.html#irrelevant_max_slope_set_for_pathway_mode-rule) | warning |  | not covered | cheap |  |
| [`pathway_dangling_generic_node`](https://gtfs-validator.mobilitydata.org/rules.html#pathway_dangling_generic_node-rule) | warning |  | not covered | cheap |  |
| [`pathway_loop`](https://gtfs-validator.mobilitydata.org/rules.html#pathway_loop-rule) | warning |  | not covered | cheap |  |
| [`pathway_to_platform_with_boarding_areas`](https://gtfs-validator.mobilitydata.org/rules.html#pathway_to_platform_with_boarding_areas-rule) | error |  | not covered | cheap |  |
| [`pathway_to_stop_with_access_outside_of_station_pathways`](https://gtfs-validator.mobilitydata.org/rules.html#pathway_to_stop_with_access_outside_of_station_pathways-rule) | error |  | not covered | cheap |  |
| [`pathway_to_wrong_location_type`](https://gtfs-validator.mobilitydata.org/rules.html#pathway_to_wrong_location_type-rule) | error |  | not covered | cheap |  |
| [`pathway_unreachable_location`](https://gtfs-validator.mobilitydata.org/rules.html#pathway_unreachable_location-rule) | error |  | not covered | cheap | graph walk per station; linear |

### Fares

| Notice | Severity | Ours | Status | Cost | Notes |
| --- | --- | --- | --- | --- | --- |
| [`duplicate_fare_media`](https://gtfs-validator.mobilitydata.org/rules.html#duplicate_fare_media-rule) | warning |  | not covered | cheap |  |
| [`fare_product_with_multiple_default_rider_categories`](https://gtfs-validator.mobilitydata.org/rules.html#fare_product_with_multiple_default_rider_categories-rule) | error | `RIDER_CATEGORY_DEFAULT` | partly | cheap | ours also flags zero defaults, which the spec requires too |
| [`fare_transfer_rule_duration_limit_type_without_duration_limit`](https://gtfs-validator.mobilitydata.org/rules.html#fare_transfer_rule_duration_limit_type_without_duration_limit-rule) | error | `CONDITIONAL_PRESENCE` | covered | cheap |  |
| [`fare_transfer_rule_duration_limit_without_type`](https://gtfs-validator.mobilitydata.org/rules.html#fare_transfer_rule_duration_limit_without_type-rule) | error | `CONDITIONAL_PRESENCE` | covered | cheap |  |
| [`fare_transfer_rule_invalid_transfer_count`](https://gtfs-validator.mobilitydata.org/rules.html#fare_transfer_rule_invalid_transfer_count-rule) | error |  | not covered | cheap |  |
| [`fare_transfer_rule_with_forbidden_transfer_count`](https://gtfs-validator.mobilitydata.org/rules.html#fare_transfer_rule_with_forbidden_transfer_count-rule) | error |  | not covered | cheap |  |
| [`fare_transfer_rule_without_transfer_count`](https://gtfs-validator.mobilitydata.org/rules.html#fare_transfer_rule_without_transfer_count-rule) | error |  | not covered | cheap |  |
| [`timeframe_only_start_or_end_time_specified`](https://gtfs-validator.mobilitydata.org/rules.html#timeframe_only_start_or_end_time_specified-rule) | error | `CONDITIONAL_PRESENCE` | covered | cheap |  |
| [`timeframe_start_or_end_time_greater_than_twenty_four_hours`](https://gtfs-validator.mobilitydata.org/rules.html#timeframe_start_or_end_time_greater_than_twenty_four_hours-rule) | error | `CONDITIONAL_PRESENCE` | covered | cheap |  |
| [`timeframe_overlap`](https://gtfs-validator.mobilitydata.org/rules.html#timeframe_overlap-rule) | error |  | not covered | cheap |  |

### Flex: locations.geojson

| Notice | Severity | Ours | Status | Cost | Notes |
| --- | --- | --- | --- | --- | --- |
| [`malformed_json`](https://gtfs-validator.mobilitydata.org/rules.html#malformed_json-rule) | error |  | not covered (import) | cheap | locations.geojson that does not parse |
| [`duplicate_geo_json_key`](https://gtfs-validator.mobilitydata.org/rules.html#duplicate_geo_json_key-rule) | error |  | not covered (import) | cheap | needs the raw JSON text; `JSON.parse` keeps the last key |
| [`geo_json_duplicated_element`](https://gtfs-validator.mobilitydata.org/rules.html#geo_json_duplicated_element-rule) | error |  | not covered (import) | cheap | needs the raw JSON text |
| [`geo_json_unknown_element`](https://gtfs-validator.mobilitydata.org/rules.html#geo_json_unknown_element-rule) | info |  | not covered | cheap | the parsed features keep unknown members |
| [`unsupported_feature_type`](https://gtfs-validator.mobilitydata.org/rules.html#unsupported_feature_type-rule) | error |  | not covered | cheap |  |
| [`unsupported_geo_json_type`](https://gtfs-validator.mobilitydata.org/rules.html#unsupported_geo_json_type-rule) | error |  | not covered | cheap |  |
| [`unsupported_geometry_type`](https://gtfs-validator.mobilitydata.org/rules.html#unsupported_geometry_type-rule) | error | `INVALID_GEOMETRY` | covered | cheap |  |
| [`invalid_geometry`](https://gtfs-validator.mobilitydata.org/rules.html#invalid_geometry-rule) | error | `INVALID_GEOMETRY` | partly | cheap | ours checks the type and that coordinates exist, not ring validity or self-intersection |
| [`missing_required_element`](https://gtfs-validator.mobilitydata.org/rules.html#missing_required_element-rule) | error | `MISSING_REQUIRED_FIELD` | partly | cheap | feature id only |
| [`duplicate_geography_id`](https://gtfs-validator.mobilitydata.org/rules.html#duplicate_geography_id-rule) | error | `DUPLICATE_ID` | partly | cheap | location_group_id against stops and zones only; zones against stops unchecked |

### Flex: stop_times and booking rules

| Notice | Severity | Ours | Status | Cost | Notes |
| --- | --- | --- | --- | --- | --- |
| [`forbidden_geography_id`](https://gtfs-validator.mobilitydata.org/rules.html#forbidden_geography_id-rule) | error | `CONDITIONAL_PRESENCE` | covered | cheap |  |
| [`forbidden_arrival_or_departure_time`](https://gtfs-validator.mobilitydata.org/rules.html#forbidden_arrival_or_departure_time-rule) | error | `CONDITIONAL_PRESENCE` | covered | cheap |  |
| [`missing_pickup_or_drop_off_window`](https://gtfs-validator.mobilitydata.org/rules.html#missing_pickup_or_drop_off_window-rule) | error | `CONDITIONAL_PRESENCE` | covered | cheap |  |
| [`invalid_pickup_drop_off_window`](https://gtfs-validator.mobilitydata.org/rules.html#invalid_pickup_drop_off_window-rule) | error | `CONDITIONAL_PRESENCE` | partly | cheap | ours compares the two times as strings, which misorders unpadded hours (`9:00:00` > `10:00:00`) |
| [`forbidden_pickup_type`](https://gtfs-validator.mobilitydata.org/rules.html#forbidden_pickup_type-rule) | error | `CONDITIONAL_PRESENCE` | covered | cheap |  |
| [`forbidden_drop_off_type`](https://gtfs-validator.mobilitydata.org/rules.html#forbidden_drop_off_type-rule) | error | `CONDITIONAL_PRESENCE` | covered | cheap |  |
| [`forbidden_continuous_pickup_drop_off`](https://gtfs-validator.mobilitydata.org/rules.html#forbidden_continuous_pickup_drop_off-rule) | error | `CONDITIONAL_PRESENCE` | partly | cheap | ours checks stop_times continuous_* under a window; not the routes.continuous_* side |
| [`overlapping_zone_and_pickup_drop_off_window`](https://gtfs-validator.mobilitydata.org/rules.html#overlapping_zone_and_pickup_drop_off_window-rule) | error |  | not covered | cheap | pairs within one trip; flex trips are short |
| [`missing_stop_times_record`](https://gtfs-validator.mobilitydata.org/rules.html#missing_stop_times_record-rule) | error | `UNPAIRED_FLEX_ROW` | partly | cheap | ours warns on a lone half only when the route pairs it elsewhere |
| [`missing_pickup_drop_off_booking_rule_id`](https://gtfs-validator.mobilitydata.org/rules.html#missing_pickup_drop_off_booking_rule_id-rule) | warning |  | not covered | cheap |  |
| [`forbidden_prior_day_booking_field_value`](https://gtfs-validator.mobilitydata.org/rules.html#forbidden_prior_day_booking_field_value-rule) | error | `CONDITIONAL_PRESENCE` | covered | cheap |  |
| [`forbidden_real_time_booking_field_value`](https://gtfs-validator.mobilitydata.org/rules.html#forbidden_real_time_booking_field_value-rule) | error | `CONDITIONAL_PRESENCE` | covered | cheap |  |
| [`forbidden_same_day_booking_field_value`](https://gtfs-validator.mobilitydata.org/rules.html#forbidden_same_day_booking_field_value-rule) | error | `CONDITIONAL_PRESENCE` | covered | cheap |  |
| [`forbidden_prior_notice_start_day`](https://gtfs-validator.mobilitydata.org/rules.html#forbidden_prior_notice_start_day-rule) | error | `CONDITIONAL_PRESENCE` | covered | cheap |  |
| [`forbidden_prior_notice_start_time`](https://gtfs-validator.mobilitydata.org/rules.html#forbidden_prior_notice_start_time-rule) | error | `CONDITIONAL_PRESENCE` | covered | cheap |  |
| [`missing_prior_notice_duration_min`](https://gtfs-validator.mobilitydata.org/rules.html#missing_prior_notice_duration_min-rule) | error | `CONDITIONAL_PRESENCE` | covered | cheap |  |
| [`missing_prior_notice_last_day`](https://gtfs-validator.mobilitydata.org/rules.html#missing_prior_notice_last_day-rule) | error | `CONDITIONAL_PRESENCE` | covered | cheap |  |
| [`missing_prior_notice_last_time`](https://gtfs-validator.mobilitydata.org/rules.html#missing_prior_notice_last_time-rule) | error | `CONDITIONAL_PRESENCE` | covered | cheap |  |
| [`missing_prior_notice_start_time`](https://gtfs-validator.mobilitydata.org/rules.html#missing_prior_notice_start_time-rule) | error | `CONDITIONAL_PRESENCE` | covered | cheap |  |
| [`invalid_prior_notice_duration_min`](https://gtfs-validator.mobilitydata.org/rules.html#invalid_prior_notice_duration_min-rule) | error |  | not covered | cheap | min greater than max |
| [`prior_notice_last_day_after_start_day`](https://gtfs-validator.mobilitydata.org/rules.html#prior_notice_last_day_after_start_day-rule) | error |  | not covered | cheap |  |

### Translations

| Notice | Severity | Ours | Status | Cost | Notes |
| --- | --- | --- | --- | --- | --- |
| [`translation_foreign_key_violation`](https://gtfs-validator.mobilitydata.org/rules.html#translation_foreign_key_violation-rule) | error | `TRANSLATION_ORPHANED_RECORD` | covered | cheap | ours is a warning, theirs an error |
| [`translation_unexpected_value`](https://gtfs-validator.mobilitydata.org/rules.html#translation_unexpected_value-rule) | error |  | not covered | cheap |  |
| [`translation_unknown_field_name`](https://gtfs-validator.mobilitydata.org/rules.html#translation_unknown_field_name-rule) | warning | `TRANSLATION_UNKNOWN_FIELD` | covered | cheap |  |
| [`translation_unknown_field_value`](https://gtfs-validator.mobilitydata.org/rules.html#translation_unknown_field_value-rule) | warning | `TRANSLATION_ORPHANED_VALUE` | covered | cheap |  |
| [`translation_unknown_table_name`](https://gtfs-validator.mobilitydata.org/rules.html#translation_unknown_table_name-rule) | warning |  | not covered | cheap | the translations pass leaves it "to the enum check", which only covers route_type, location_type and exception_type |

### Deprecated

Not mapped; the validator no longer emits them.

- `fare_transfer_rule_missing_transfer_count`: replaced by `fare_transfer_rule_without_transfer_count`
- `missing_prior_day_booking_field_value`: replaced by `missing_prior_notice_last_day / missing_prior_notice_last_time`
- `missing_recommended_column`: replaced by `missing_recommended_field`
- `unused_parent_station`: replaced by `unused_station`

## Our codes

Every code the Check pass emits, with the notice it matches. Codes with no
notice are editor-only and keep their names.

| Code | Level | Notice |
| --- | --- | --- |
| `MISSING_REQUIRED_FILE` | error | `missing_required_file` |
| `EMPTY_FILE` | error | `empty_required_file` |
| `MISSING_CALENDAR_FILE` | error | `missing_calendar_and_calendar_date_files` |
| `UNKNOWN_FILE` | warning | `unknown_file` |
| `MISSING_REQUIRED_FIELD` | error | `missing_required_field`, `missing_required_agency_id`, `route_both_short_and_long_name_missing`, `missing_stop_name`, `stop_without_location`, `missing_required_element` (split by rule) |
| `DUPLICATE_ID` | error | `duplicate_key`, `duplicate_geography_id` (location_groups) |
| `DUPLICATE_KEY` | error | `duplicate_key` (frequencies) |
| `INVALID_REFERENCE` | error | `foreign_key_violation` |
| `INVALID_COORDINATE` | error | `number_out_of_range` |
| `INVALID_DATE_FORMAT` | error | `invalid_date` |
| `INVALID_TIME_FORMAT` | error | `invalid_time` |
| `INVALID_NUMBER` | error | `invalid_integer` |
| `INVALID_URL` | error | `invalid_url` |
| `INVALID_CODE` | warning | `invalid_language_code`, `invalid_timezone`, `invalid_currency` (split by type) |
| `UNKNOWN_ROUTE_TYPE` | warning | `unexpected_enum_value` |
| `UNKNOWN_LOCATION_TYPE` | warning | `unexpected_enum_value` |
| `INVALID_EXCEPTION_TYPE` | error | `unexpected_enum_value` |
| `UNCLEAN_VALUE` | warning | `leading_or_trailing_whitespaces` (and part of `new_line_in_value`, `non_ascii_or_non_printable_char`) |
| `CONDITIONAL_PRESENCE` | error | the flex, booking-rule, timeframe, fare-transfer and frequency notices above (split by rule) |
| `INVALID_GEOMETRY` | error | `unsupported_geometry_type`, `invalid_geometry` |
| `FREQUENCY_OVERLAP` | error | `overlapping_frequency` |
| `NETWORK_ID_CONFLICT` | error | `route_networks_specified_in_more_than_one_file` |
| `RIDER_CATEGORY_DEFAULT` | error | `fare_product_with_multiple_default_rider_categories` |
| `TRIP_WITHOUT_STOP_TIMES` | warning | `unused_trip` |
| `TRANSLATION_ORPHANED_RECORD` | warning | `translation_foreign_key_violation` |
| `TRANSLATION_UNKNOWN_FIELD` | warning | `translation_unknown_field_name` |
| `TRANSLATION_ORPHANED_VALUE` | warning | `translation_unknown_field_value` |
| `MISSING_COORDS_INHERITED` | warning | editor-only (relaxes `stop_without_location`) |
| `ORPHANED_STOP` | warning | editor-only: a node or boarding area with no coordinates anywhere up its parents |
| `UNPAIRED_FLEX_ROW` | warning | editor-only (near `missing_stop_times_record`) |
| `INVALID_AREA_ASSIGNMENT` | error | editor-only: stop_areas naming a location_type other than 0 or 1 |
| `FREQUENCY_END_AMBIGUOUS` | warning | editor-only: an exact_times end_time on a departure |
| `SHAPE_SIMPLIFIABLE` | cleanup | editor-only |
| `ROUTE_TEXT_CONTRAST` | cleanup | `route_color_contrast` (different metric) |
| `UNUSED_ROW` | cleanup | `unused_shape`, `unused_station`, part of `stop_without_stop_time`; editor-only for services, routes, agencies and levels |
| `REDUNDANT_EXCEPTION` | cleanup | editor-only |
| `FEED_INFO_NARROWER_THAN_SERVICE` | cleanup | `service_window_outside_feed_period` |
| `DUPLICATE_SHAPE` | cleanup | editor-only |
| `DUPLICATE_SERVICE` | cleanup | editor-only |
| `DUPLICATE_STOP` | cleanup | editor-only |
| `AGENCY_COUNT`, `ROUTE_COUNT`, `STOP_COUNT`, `TRIP_COUNT`, `STOP_TIME_COUNT`, `SHAPE_POINT_COUNT` | info | editor-only row counts |

## Found while mapping

- A required file with no rows raises both `MISSING_REQUIRED_FILE` and
  `EMPTY_FILE`.
- `stop_name` is required for every location_type; the spec requires it for
  0, 1 and 2 only.
- The translations pass leaves an unknown `table_name` to an enum check that
  does not exist.
- `validateFlexStopTimeRow` orders the pickup/drop-off window by string, so
  `9:00:00` sorts after `10:00:00`.
