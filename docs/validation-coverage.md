# Validation coverage

How the editor's Check pass (`src/feed/feed-validate.ts`) lines up with the
[MobilityData GTFS validator](https://gtfs-validator.mobilitydata.org/rules.html).
Mapped against the validator's `master` at `6bc66da` (2026-12-01): every
`@GtfsValidationNotice` under `main/` and `core/`, 196 live notices plus 4
deprecated ones.

The rules in `src/utils/` (`agency-rules.ts`, `calendar-rules.ts`,
`fares-rules.ts`, `field-rules.ts`, `flex-rules.ts`, `pathway-rules.ts`,
`route-rules.ts`, `shape-rules.ts`, `stop-rules.ts`, `transfer-rules.ts`,
`translation-rules.ts`, `trip-rules.ts` and the `deep-rules/` folder), and
their tests, are ported from the validator, which is Apache-2.0
(`LICENSES/Apache-2.0.txt`); each carries its upstream copyright in an SPDX
header.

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
| covered | 169 |
| partly | 4 |
| not covered | 7 |
| not covered (import) | 10 |
| can't run | 6 |
| **total** | **196** |

Open work (partly or not covered) by severity and cost:

| Severity | Cheap | Heavy |
| --- | --- | --- |
| error | 7 | 0 |
| warning | 4 | 0 |
| info | 0 | 0 |

## Notices

### Files and parsing

| Notice | Severity | Ours | Status | Cost | Notes |
| --- | --- | --- | --- | --- | --- |
| [`csv_parsing_failed`](https://gtfs-validator.mobilitydata.org/rules.html#csv_parsing_failed-rule) | error |  | not covered (import) | cheap | needs the raw file; the store keeps parsed rows only, so this belongs in the loader (web-common `csv-stream.ts`). Papa errors are counted per table today but only logged |
| [`duplicated_column`](https://gtfs-validator.mobilitydata.org/rules.html#duplicated_column-rule) | error |  | not covered (import) | cheap | needs the raw file; the store keeps parsed rows only, so this belongs in the loader (web-common `csv-stream.ts`) |
| [`empty_column_name`](https://gtfs-validator.mobilitydata.org/rules.html#empty_column_name-rule) | error |  | not covered (import) | cheap | needs the raw file; the store keeps parsed rows only, so this belongs in the loader (web-common `csv-stream.ts`) |
| [`empty_file`](https://gtfs-validator.mobilitydata.org/rules.html#empty_file-rule) | error | `empty_file` | partly | cheap | a file with no header row (`utils/field-rules.ts`); a header-less stop_times.txt or shapes.txt is not kept by the store, so it shows as missing. A header-less required file also raises `empty_required_file` |
| [`empty_required_file`](https://gtfs-validator.mobilitydata.org/rules.html#empty_required_file-rule) | error | `empty_required_file` | covered | cheap | agency, routes, stops, trips, stop_times |
| [`empty_row`](https://gtfs-validator.mobilitydata.org/rules.html#empty_row-rule) | warning |  | not covered (import) | cheap | needs the raw file; the store keeps parsed rows only, so this belongs in the loader (web-common `csv-stream.ts`). Empty lines are skipped on import |
| [`invalid_input_files_in_subfolder`](https://gtfs-validator.mobilitydata.org/rules.html#invalid_input_files_in_subfolder-rule) | error |  | not covered (import) | cheap | the loader takes files from subfolders by their base name and reports nothing |
| [`invalid_line_ending`](https://gtfs-validator.mobilitydata.org/rules.html#invalid_line_ending-rule) | error |  | not covered (import) | cheap | needs the raw file; the store keeps parsed rows only, so this belongs in the loader (web-common `csv-stream.ts`) |
| [`invalid_row_length`](https://gtfs-validator.mobilitydata.org/rules.html#invalid_row_length-rule) | error |  | not covered (import) | cheap | needs the raw file; the store keeps parsed rows only, so this belongs in the loader (web-common `csv-stream.ts`). A short row loads with the missing values empty |
| [`missing_required_column`](https://gtfs-validator.mobilitydata.org/rules.html#missing_required_column-rule) | error | `missing_required_column` | covered | cheap | every spec Required field, plus the validator's `@RequiredColumn` ones (transfer_type, is_default_fare_category); the rows then skip that field's `missing_required_field` |
| [`missing_required_file`](https://gtfs-validator.mobilitydata.org/rules.html#missing_required_file-rule) | error | `missing_required_file` | covered | cheap | core files, stops.txt unless zones exist, and feed_info.txt when translations.txt exists |
| [`missing_recommended_file`](https://gtfs-validator.mobilitydata.org/rules.html#missing_recommended_file-rule) | warning | `missing_recommended_file` | covered | cheap | feed_info.txt when translations.txt is absent; shapes.txt unless a trip serves only zones, or only location groups |
| [`more_than_one_entity`](https://gtfs-validator.mobilitydata.org/rules.html#more_than_one_entity-rule) | warning | `more_than_one_entity` | covered | cheap | feed_info.txt (the spec's single-row file); raised on each row after the first |
| [`new_line_in_value`](https://gtfs-validator.mobilitydata.org/rules.html#new_line_in_value-rule) | error | `new_line_in_value` | covered | cheap | ours is a warning, theirs an error |
| [`too_many_rows`](https://gtfs-validator.mobilitydata.org/rules.html#too_many_rows-rule) | error |  | can't run |  | a guard against the validator's own row-index limits; our store has none of that kind |
| [`unknown_column`](https://gtfs-validator.mobilitydata.org/rules.html#unknown_column-rule) | info | `unknown_column` | covered | cheap | columns the spec (Google overlay included) does not define; the store keeps them as extension columns |
| [`unknown_file`](https://gtfs-validator.mobilitydata.org/rules.html#unknown_file-rule) | info | `unknown_file` | covered | cheap | ours is a warning, theirs info |
| [`unsorted_stop_times`](https://gtfs-validator.mobilitydata.org/rules.html#unsorted_stop_times-rule) | info |  | not covered (import) | cheap | the store regroups stop_times by trip, so file order is gone after import |
| [`i_o_error`](https://gtfs-validator.mobilitydata.org/rules.html#i_o_error-rule) | error |  | can't run |  | Java I/O failure inside the validator; our loader reports its own read errors |
| [`runtime_exception_in_loader_error`](https://gtfs-validator.mobilitydata.org/rules.html#runtime_exception_in_loader_error-rule) | error |  | can't run |  | Java exception inside the validator's loader |
| [`runtime_exception_in_validator_error`](https://gtfs-validator.mobilitydata.org/rules.html#runtime_exception_in_validator_error-rule) | error |  | can't run |  | Java exception inside one of the validator's rules |
| [`thread_execution_error`](https://gtfs-validator.mobilitydata.org/rules.html#thread_execution_error-rule) | error |  | can't run |  | Java multithreading failure inside the validator |
| [`u_r_i_syntax_error`](https://gtfs-validator.mobilitydata.org/rules.html#u_r_i_syntax_error-rule) | error |  | can't run |  | Java `URI` parse failure inside the validator (output paths, not feed data) |

### Field values and keys

| Notice | Severity | Ours | Status | Cost | Notes |
| --- | --- | --- | --- | --- | --- |
| [`missing_required_field`](https://gtfs-validator.mobilitydata.org/rules.html#missing_required_field-rule) | error | `missing_required_field` | covered | cheap | every spec Required field (`utils/field-rules.ts`); an enum with an empty value (fare_attributes.transfers) and the `@RequiredColumn` fields may be empty. timeframes.timeframe_group_id is Required in the spec, not in the validator. frequencies.txt keeps its own rule |
| [`missing_recommended_field`](https://gtfs-validator.mobilitydata.org/rules.html#missing_recommended_field-rule) | warning | `missing_recommended_field` | covered | cheap | the spec's Recommended fields (feed_info dates and version) plus the validator's trips.trip_headsign; the column missing or the value empty |
| [`invalid_character`](https://gtfs-validator.mobilitydata.org/rules.html#invalid_character-rule) | error | `invalid_character` | covered | cheap | U+FFFD in any spec field |
| [`invalid_color`](https://gtfs-validator.mobilitydata.org/rules.html#invalid_color-rule) | error | `invalid_color` | covered | cheap | every Color field |
| [`invalid_currency`](https://gtfs-validator.mobilitydata.org/rules.html#invalid_currency-rule) | error | `invalid_currency` | covered | cheap | ours is a warning, theirs an error |
| [`invalid_currency_amount`](https://gtfs-validator.mobilitydata.org/rules.html#invalid_currency_amount-rule) | error | `invalid_currency_amount` | covered | cheap | fare_products.amount against currency; ISO 4217 minor units from a small table (non-2 codes) plus `Intl.supportedValuesOf('currency')` for known codes |
| [`invalid_date`](https://gtfs-validator.mobilitydata.org/rules.html#invalid_date-rule) | error | `invalid_date` | covered | cheap | every Date field, real calendar days |
| [`invalid_email`](https://gtfs-validator.mobilitydata.org/rules.html#invalid_email-rule) | error | `invalid_email` | covered | cheap | every Email field; a domain-name pattern, not Apache's EmailValidator |
| [`invalid_float`](https://gtfs-validator.mobilitydata.org/rules.html#invalid_float-rule) | error | `invalid_float` | covered | cheap | every float, latitude, longitude and currency amount field |
| [`invalid_integer`](https://gtfs-validator.mobilitydata.org/rules.html#invalid_integer-rule) | error | `invalid_integer` | covered | cheap | every integer and numeric enum field (32-bit range) |
| [`invalid_language_code`](https://gtfs-validator.mobilitydata.org/rules.html#invalid_language_code-rule) | error | `invalid_language_code` | covered | cheap | ours is a warning, theirs an error |
| [`invalid_phone_number`](https://gtfs-validator.mobilitydata.org/rules.html#invalid_phone_number-rule) | error |  | not covered | cheap | needs libphonenumber (`libphonenumber-js`, a new worker dependency) and a country code; the validator itself skips it without one |
| [`invalid_time`](https://gtfs-validator.mobilitydata.org/rules.html#invalid_time-rule) | error | `invalid_time` | covered | cheap | every Time and Local time field, H:MM:SS to HHH:MM:SS; frequencies and timeframes keep their own rules |
| [`invalid_timezone`](https://gtfs-validator.mobilitydata.org/rules.html#invalid_timezone-rule) | error | `invalid_timezone` | covered | cheap | ours is a warning, theirs an error |
| [`invalid_url`](https://gtfs-validator.mobilitydata.org/rules.html#invalid_url-rule) | error | `invalid_url` | covered | cheap | every URL field: http, https or ftp with a domain name or IPv4 host (no TLD list) |
| [`leading_or_trailing_whitespaces`](https://gtfs-validator.mobilitydata.org/rules.html#leading_or_trailing_whitespaces-rule) | warning | `leading_or_trailing_whitespaces` | covered | cheap | ours also flags control characters |
| [`non_ascii_or_non_printable_char`](https://gtfs-validator.mobilitydata.org/rules.html#non_ascii_or_non_printable_char-rule) | warning | `non_ascii_or_non_printable_char` | covered | cheap | ID fields with characters past printable ASCII (`utils/field-rules.ts`); control characters in any field from the whitespace pass |
| [`number_out_of_range`](https://gtfs-validator.mobilitydata.org/rules.html#number_out_of_range-rule) | error | `number_out_of_range` | covered | cheap | latitude, longitude and the positive, non-negative and non-zero spec types (stair_count is non-zero); fare_transfer_rules.transfer_count is left to its own notice |
| [`point_near_origin`](https://gtfs-validator.mobilitydata.org/rules.html#point_near_origin-rule) | error | `point_near_origin` | covered | cheap | stops, shapes and locations.geojson (the first such point of each zone) |
| [`point_near_pole`](https://gtfs-validator.mobilitydata.org/rules.html#point_near_pole-rule) | error | `point_near_pole` | covered | cheap | stops, shapes and locations.geojson (the first such point of each zone) |
| [`unexpected_enum_value`](https://gtfs-validator.mobilitydata.org/rules.html#unexpected_enum_value-rule) | warning | `unexpected_enum_value` | covered | cheap | every numeric spec enum, Google overlay values included; frequencies.exact_times keeps its own rule |
| [`mixed_case_recommended_field`](https://gtfs-validator.mobilitydata.org/rules.html#mixed_case_recommended_field-rule) | warning | `mixed_case_recommended_field` | covered | cheap | the validator's `@MixedCase` fields and token rule |
| [`duplicate_key`](https://gtfs-validator.mobilitydata.org/rules.html#duplicate_key-rule) | error | `duplicate_key` | covered | cheap | every spec primary key, `*` keys over all fields; stop_times per stop list, shapes per shape. A row missing a required key field is skipped. frequencies.txt keeps its own |
| [`foreign_key_violation`](https://gtfs-validator.mobilitydata.org/rules.html#foreign_key_violation-rule) | error | `foreign_key_violation` | covered | cheap | every spec foreign key; calendar_dates.service_id is skipped on purpose (it defines services) |
| [`start_and_end_range_equal`](https://gtfs-validator.mobilitydata.org/rules.html#start_and_end_range_equal-rule) | error | `start_and_end_range_equal` | covered | cheap | frequencies and timeframes, the ranges the validator declares no-equal |
| [`start_and_end_range_out_of_order`](https://gtfs-validator.mobilitydata.org/rules.html#start_and_end_range_out_of_order-rule) | error | `start_and_end_range_out_of_order` | covered | cheap | frequencies, timeframes, calendar, feed_info and stop_times arrival/departure |

### Agency, feed_info and licenses

| Notice | Severity | Ours | Status | Cost | Notes |
| --- | --- | --- | --- | --- | --- |
| [`missing_required_agency_id`](https://gtfs-validator.mobilitydata.org/rules.html#missing_required_agency_id-rule) | error | `missing_required_agency_id` | covered | cheap | agency.txt, routes.txt and fare_attributes.txt |
| [`inconsistent_agency_lang`](https://gtfs-validator.mobilitydata.org/rules.html#inconsistent_agency_lang-rule) | warning | `inconsistent_agency_lang` | covered | cheap | tags compare case-insensitively |
| [`inconsistent_agency_timezone`](https://gtfs-validator.mobilitydata.org/rules.html#inconsistent_agency_timezone-rule) | error | `inconsistent_agency_timezone` | covered | cheap |  |
| [`feed_info_lang_and_agency_lang_mismatch`](https://gtfs-validator.mobilitydata.org/rules.html#feed_info_lang_and_agency_lang_mismatch-rule) | warning | `feed_info_lang_and_agency_lang_mismatch` | covered | cheap | tags compare case-insensitively |
| [`missing_feed_contact_email_and_url`](https://gtfs-validator.mobilitydata.org/rules.html#missing_feed_contact_email_and_url-rule) | warning | `missing_feed_contact_email_and_url` | covered | cheap |  |
| [`missing_feed_info_date`](https://gtfs-validator.mobilitydata.org/rules.html#missing_feed_info_date-rule) | warning | `missing_feed_info_date` | covered | cheap |  |
| [`attribution_without_role`](https://gtfs-validator.mobilitydata.org/rules.html#attribution_without_role-rule) | warning | `attribution_without_role` | covered | cheap |  |
| [`deprecated_license_spdx_id`](https://gtfs-validator.mobilitydata.org/rules.html#deprecated_license_spdx_id-rule) | warning |  | not covered | cheap | needs the SPDX list in the bundle; licenses.txt is not in the spec snapshot |
| [`forbidden_license_spdx_id_or_custom_license_url`](https://gtfs-validator.mobilitydata.org/rules.html#forbidden_license_spdx_id_or_custom_license_url-rule) | error |  | not covered | cheap | licenses.txt is not in the spec snapshot, so the editor keeps it as an unknown file with no rows to name |
| [`invalid_license_spdx_id`](https://gtfs-validator.mobilitydata.org/rules.html#invalid_license_spdx_id-rule) | error |  | not covered | cheap | needs the SPDX list in the bundle; licenses.txt is not in the spec snapshot |
| [`licenses_unknown_table_name`](https://gtfs-validator.mobilitydata.org/rules.html#licenses_unknown_table_name-rule) | warning |  | not covered | cheap | licenses.txt is not in the spec snapshot, so the editor keeps it as an unknown file with no rows to name |
| [`missing_license_spdx_id_or_custom_license_url`](https://gtfs-validator.mobilitydata.org/rules.html#missing_license_spdx_id_or_custom_license_url-rule) | error |  | not covered | cheap | licenses.txt is not in the spec snapshot, so the editor keeps it as an unknown file with no rows to name |

### Routes

| Notice | Severity | Ours | Status | Cost | Notes |
| --- | --- | --- | --- | --- | --- |
| [`route_both_short_and_long_name_missing`](https://gtfs-validator.mobilitydata.org/rules.html#route_both_short_and_long_name_missing-rule) | error | `route_both_short_and_long_name_missing` | covered | cheap |  |
| [`route_color_contrast`](https://gtfs-validator.mobilitydata.org/rules.html#route_color_contrast-rule) | warning | `route_color_contrast` | covered | cheap | Rec. 601 luma difference under 72, explicit colors only; `route_text_contrast` stays as an info with a fix, on WCAG contrast with spec defaults |
| [`route_long_name_contains_short_name`](https://gtfs-validator.mobilitydata.org/rules.html#route_long_name_contains_short_name-rule) | warning | `route_long_name_contains_short_name` | covered | cheap |  |
| [`route_short_name_too_long`](https://gtfs-validator.mobilitydata.org/rules.html#route_short_name_too_long-rule) | warning | `route_short_name_too_long` | covered | cheap |  |
| [`same_name_and_description_for_route`](https://gtfs-validator.mobilitydata.org/rules.html#same_name_and_description_for_route-rule) | warning | `same_name_and_description_for_route` | covered | cheap |  |
| [`duplicate_route_name`](https://gtfs-validator.mobilitydata.org/rules.html#duplicate_route_name-rule) | warning | `duplicate_route_name` | covered | cheap |  |
| [`route_networks_specified_in_more_than_one_file`](https://gtfs-validator.mobilitydata.org/rules.html#route_networks_specified_in_more_than_one_file-rule) | error | `route_networks_specified_in_more_than_one_file` | covered | cheap |  |
| [`same_route_and_agency_url`](https://gtfs-validator.mobilitydata.org/rules.html#same_route_and_agency_url-rule) | warning | `same_route_and_agency_url` | covered | cheap |  |
| [`same_stop_and_agency_url`](https://gtfs-validator.mobilitydata.org/rules.html#same_stop_and_agency_url-rule) | warning | `same_stop_and_agency_url` | covered | cheap |  |
| [`same_stop_and_route_url`](https://gtfs-validator.mobilitydata.org/rules.html#same_stop_and_route_url-rule) | warning | `same_stop_and_route_url` | covered | cheap |  |
| [`missing_bike_allowance`](https://gtfs-validator.mobilitydata.org/rules.html#missing_bike_allowance-rule) | warning | `missing_bike_allowance` | covered | cheap | ferry trips |

### Stops and stations

| Notice | Severity | Ours | Status | Cost | Notes |
| --- | --- | --- | --- | --- | --- |
| [`missing_stop_name`](https://gtfs-validator.mobilitydata.org/rules.html#missing_stop_name-rule) | error | `missing_stop_name` | covered | cheap | |
| [`same_name_and_description_for_stop`](https://gtfs-validator.mobilitydata.org/rules.html#same_name_and_description_for_stop-rule) | warning | `same_name_and_description_for_stop` | covered | cheap |  |
| [`stop_without_location`](https://gtfs-validator.mobilitydata.org/rules.html#stop_without_location-rule) | error | `stop_without_location`, `missing_coords_inherited` | partly | cheap | ours accepts coordinates inherited from a parent station (as a warning); the spec does not |
| [`location_without_parent_station`](https://gtfs-validator.mobilitydata.org/rules.html#location_without_parent_station-rule) | error | `location_without_parent_station` | covered | cheap |  |
| [`platform_without_parent_station`](https://gtfs-validator.mobilitydata.org/rules.html#platform_without_parent_station-rule) | info | `platform_without_parent_station` | covered | cheap |  |
| [`station_with_parent_station`](https://gtfs-validator.mobilitydata.org/rules.html#station_with_parent_station-rule) | error | `station_with_parent_station` | covered | cheap |  |
| [`wrong_parent_location_type`](https://gtfs-validator.mobilitydata.org/rules.html#wrong_parent_location_type-rule) | error | `wrong_parent_location_type` | covered | cheap |  |
| [`parent_station_missing_timezone`](https://gtfs-validator.mobilitydata.org/rules.html#parent_station_missing_timezone-rule) | info | `parent_station_missing_timezone` | covered | cheap |  |
| [`missing_level_id`](https://gtfs-validator.mobilitydata.org/rules.html#missing_level_id-rule) | error | `missing_level_id` | covered | cheap |  |
| [`stop_access_specified_for_incorrect_location`](https://gtfs-validator.mobilitydata.org/rules.html#stop_access_specified_for_incorrect_location-rule) | error | `stop_access_specified_for_incorrect_location` | covered | cheap |  |
| [`stop_access_specified_for_stop_with_no_parent_station`](https://gtfs-validator.mobilitydata.org/rules.html#stop_access_specified_for_stop_with_no_parent_station-rule) | error | `stop_access_specified_for_stop_with_no_parent_station` | covered | cheap |  |
| [`child_stop_far_from_parent_station`](https://gtfs-validator.mobilitydata.org/rules.html#child_stop_far_from_parent_station-rule) | info | `child_stop_far_from_parent_station` | covered | cheap |  |
| [`child_stop_too_far_from_parent_station`](https://gtfs-validator.mobilitydata.org/rules.html#child_stop_too_far_from_parent_station-rule) | warning | `child_stop_too_far_from_parent_station` | covered | cheap |  |
| [`stops_too_close`](https://gtfs-validator.mobilitydata.org/rules.html#stops_too_close-rule) | warning | `stops_too_close` | covered | heavy | deeper validation (on demand); a grid over unit vectors stands in for the S2 index; raised once per pair, on the later stop |
| [`stations_too_close`](https://gtfs-validator.mobilitydata.org/rules.html#stations_too_close-rule) | warning | `stations_too_close` | covered | heavy | deeper validation (on demand); raised once per pair, on the later station |
| [`stop_too_close_to_non_parent_station`](https://gtfs-validator.mobilitydata.org/rules.html#stop_too_close_to_non_parent_station-rule) | warning | `stop_too_close_to_non_parent_station` | covered | heavy | deeper validation (on demand); raised on the stop, field parent_station |
| [`unused_station`](https://gtfs-validator.mobilitydata.org/rules.html#unused_station-rule) | warning | `unused_station` | covered | cheap | ours is an info with a delete fix |
| [`stop_without_stop_time`](https://gtfs-validator.mobilitydata.org/rules.html#stop_without_stop_time-rule) | warning | `stop_without_stop_time` | partly | cheap | ours skips a stop any other file names (transfers, stop_areas, ...); theirs looks at stop_times only |
| [`location_with_unexpected_stop_time`](https://gtfs-validator.mobilitydata.org/rules.html#location_with_unexpected_stop_time-rule) | error | `location_with_unexpected_stop_time` | covered | cheap | stop_times.stop_id pointing at a station, entrance, node or boarding area |
| [`stop_without_zone_id`](https://gtfs-validator.mobilitydata.org/rules.html#stop_without_zone_id-rule) | info | `stop_without_zone_id` | covered | cheap | fare_rules zone fares only |

### Trips and stop_times

| Notice | Severity | Ours | Status | Cost | Notes |
| --- | --- | --- | --- | --- | --- |
| [`unused_trip`](https://gtfs-validator.mobilitydata.org/rules.html#unused_trip-rule) | warning | `unused_trip` | covered | cheap |  |
| [`unusable_trip`](https://gtfs-validator.mobilitydata.org/rules.html#unusable_trip-rule) | warning | `unusable_trip` | covered | cheap | a trip with no stop_times reports as `unused_trip` only |
| [`missing_trip_edge`](https://gtfs-validator.mobilitydata.org/rules.html#missing_trip_edge-rule) | error | `missing_trip_edge` | covered | cheap |  |
| [`stop_time_with_only_arrival_or_departure_time`](https://gtfs-validator.mobilitydata.org/rules.html#stop_time_with_only_arrival_or_departure_time-rule) | error | `stop_time_with_only_arrival_or_departure_time` | covered | cheap |  |
| [`stop_time_with_arrival_before_previous_departure_time`](https://gtfs-validator.mobilitydata.org/rules.html#stop_time_with_arrival_before_previous_departure_time-rule) | error | `stop_time_with_arrival_before_previous_departure_time` | covered | cheap |  |
| [`stop_time_timepoint_without_times`](https://gtfs-validator.mobilitydata.org/rules.html#stop_time_timepoint_without_times-rule) | error | `stop_time_timepoint_without_times` | covered | cheap |  |
| [`missing_timepoint_value`](https://gtfs-validator.mobilitydata.org/rules.html#missing_timepoint_value-rule) | warning | `missing_timepoint_value` | covered | cheap |  |
| [`too_many_consecutive_stop_times_with_same_time`](https://gtfs-validator.mobilitydata.org/rules.html#too_many_consecutive_stop_times_with_same_time-rule) | info | `too_many_consecutive_stop_times_with_same_time` | covered | cheap | on the first row of the run |
| [`decreasing_or_equal_stop_time_distance`](https://gtfs-validator.mobilitydata.org/rules.html#decreasing_or_equal_stop_time_distance-rule) | error | `decreasing_or_equal_stop_time_distance` | covered | cheap |  |
| [`forbidden_shape_dist_traveled`](https://gtfs-validator.mobilitydata.org/rules.html#forbidden_shape_dist_traveled-rule) | error | `forbidden_shape_dist_traveled` | covered | cheap |  |
| [`trip_headsign_matches_intermediate_stop`](https://gtfs-validator.mobilitydata.org/rules.html#trip_headsign_matches_intermediate_stop-rule) | info | `trip_headsign_matches_intermediate_stop` | covered | cheap | once per trip, naming the first matching stop |
| [`trip_with_shape_dist_traveled_but_no_shape_distances`](https://gtfs-validator.mobilitydata.org/rules.html#trip_with_shape_dist_traveled_but_no_shape_distances-rule) | info | `trip_with_shape_dist_traveled_but_no_shape_distances` | covered | cheap | on the trips row |
| [`trip_distance_exceeds_shape_distance`](https://gtfs-validator.mobilitydata.org/rules.html#trip_distance_exceeds_shape_distance-rule) | error | `trip_distance_exceeds_shape_distance` | covered | cheap | on the trips row |
| [`trip_distance_exceeds_shape_distance_below_threshold`](https://gtfs-validator.mobilitydata.org/rules.html#trip_distance_exceeds_shape_distance_below_threshold-rule) | warning | `trip_distance_exceeds_shape_distance_below_threshold` | covered | cheap | on the trips row |
| [`duplicate_trips`](https://gtfs-validator.mobilitydata.org/rules.html#duplicate_trips-rule) | warning | `duplicate_trips` | covered | heavy | deeper validation (on demand); raised on the later trip |
| [`block_trips_with_overlapping_stop_times`](https://gtfs-validator.mobilitydata.org/rules.html#block_trips_with_overlapping_stop_times-rule) | error | `block_trips_with_overlapping_stop_times` | covered | heavy | deeper validation (on demand); raised on the trip that starts later, field block_id |
| [`inconsistent_route_type_for_block_id`](https://gtfs-validator.mobilitydata.org/rules.html#inconsistent_route_type_for_block_id-rule) | warning | `inconsistent_route_type_for_block_id` | covered | cheap | on each trips row of the block |
| [`fast_travel_between_consecutive_stops`](https://gtfs-validator.mobilitydata.org/rules.html#fast_travel_between_consecutive_stops-rule) | warning | `fast_travel_between_consecutive_stops` | covered | heavy | deeper validation (on demand); raised on each trip's arriving stop_time |
| [`fast_travel_between_far_stops`](https://gtfs-validator.mobilitydata.org/rules.html#fast_travel_between_far_stops-rule) | warning | `fast_travel_between_far_stops` | covered | heavy | deeper validation (on demand); raised on each trip's arriving stop_time |
| [`stop_too_far_from_shape`](https://gtfs-validator.mobilitydata.org/rules.html#stop_too_far_from_shape-rule) | warning | `stop_too_far_from_shape` | covered | heavy | deeper validation (on demand); ShapeToStopMatching ported in `utils/deep-rules/shape-matching.ts`; raised on the stop_time |
| [`stop_too_far_from_shape_using_user_distance`](https://gtfs-validator.mobilitydata.org/rules.html#stop_too_far_from_shape_using_user_distance-rule) | warning | `stop_too_far_from_shape_using_user_distance` | covered | heavy | deeper validation (on demand); raised on the stop_time |
| [`stop_has_too_many_matches_for_shape`](https://gtfs-validator.mobilitydata.org/rules.html#stop_has_too_many_matches_for_shape-rule) | warning | `stop_has_too_many_matches_for_shape` | covered | heavy | deeper validation (on demand); raised on the stop_time |
| [`stops_match_shape_out_of_order`](https://gtfs-validator.mobilitydata.org/rules.html#stops_match_shape_out_of_order-rule) | warning | `stops_match_shape_out_of_order` | covered | heavy | deeper validation (on demand); raised on the later stop's stop_time |

### Shapes

| Notice | Severity | Ours | Status | Cost | Notes |
| --- | --- | --- | --- | --- | --- |
| [`decreasing_shape_distance`](https://gtfs-validator.mobilitydata.org/rules.html#decreasing_shape_distance-rule) | error | `decreasing_shape_distance` | covered | cheap |  |
| [`equal_shape_distance_diff_coordinates`](https://gtfs-validator.mobilitydata.org/rules.html#equal_shape_distance_diff_coordinates-rule) | error | `equal_shape_distance_diff_coordinates` | covered | cheap |  |
| [`equal_shape_distance_diff_coordinates_distance_below_threshold`](https://gtfs-validator.mobilitydata.org/rules.html#equal_shape_distance_diff_coordinates_distance_below_threshold-rule) | warning | `equal_shape_distance_diff_coordinates_distance_below_threshold` | covered | cheap |  |
| [`equal_shape_distance_same_coordinates`](https://gtfs-validator.mobilitydata.org/rules.html#equal_shape_distance_same_coordinates-rule) | warning | `equal_shape_distance_same_coordinates` | covered | cheap | shape_simplifiable also drops these points |
| [`single_shape_point`](https://gtfs-validator.mobilitydata.org/rules.html#single_shape_point-rule) | warning | `single_shape_point` | covered | cheap |  |
| [`unused_shape`](https://gtfs-validator.mobilitydata.org/rules.html#unused_shape-rule) | warning | `unused_shape` | covered | cheap | ours is an info with a delete fix |

### Calendar and feed window

| Notice | Severity | Ours | Status | Cost | Notes |
| --- | --- | --- | --- | --- | --- |
| [`missing_calendar_and_calendar_date_files`](https://gtfs-validator.mobilitydata.org/rules.html#missing_calendar_and_calendar_date_files-rule) | error | `missing_calendar_and_calendar_date_files` | covered | cheap |  |
| [`service_has_no_active_day_of_the_week`](https://gtfs-validator.mobilitydata.org/rules.html#service_has_no_active_day_of_the_week-rule) | warning | `service_has_no_active_day_of_the_week` | covered | cheap |  |
| [`expired_calendar`](https://gtfs-validator.mobilitydata.org/rules.html#expired_calendar-rule) | warning | `expired_calendar` | covered | cheap | relative to today |
| [`feed_expiration_date7_days`](https://gtfs-validator.mobilitydata.org/rules.html#feed_expiration_date7_days-rule) | warning | `feed_expiration_date7_days` | covered | cheap | relative to today |
| [`feed_expiration_date30_days`](https://gtfs-validator.mobilitydata.org/rules.html#feed_expiration_date30_days-rule) | warning | `feed_expiration_date30_days` | covered | cheap | relative to today |
| [`future_feed`](https://gtfs-validator.mobilitydata.org/rules.html#future_feed-rule) | info | `future_feed` | covered | cheap | relative to today |
| [`future_calendar`](https://gtfs-validator.mobilitydata.org/rules.html#future_calendar-rule) | info | `future_calendar` | covered | cheap | relative to today; reported on the first service's row |
| [`trip_coverage_not_active_for_next7_days`](https://gtfs-validator.mobilitydata.org/rules.html#trip_coverage_not_active_for_next7_days-rule) | warning |  | not covered | cheap | relative to today; trips per service date; feed-wide, with no row to name |
| [`big_gap_in_service`](https://gtfs-validator.mobilitydata.org/rules.html#big_gap_in_service-rule) | info | `big_gap_in_service` | covered | cheap | one instance per service, listing its gaps |
| [`service_extends_far_in_the_future`](https://gtfs-validator.mobilitydata.org/rules.html#service_extends_far_in_the_future-rule) | info | `service_extends_far_in_the_future` | covered | cheap | relative to today |
| [`service_window_outside_feed_period`](https://gtfs-validator.mobilitydata.org/rules.html#service_window_outside_feed_period-rule) | info | `service_window_outside_feed_period` | covered | cheap | ours has a fix that moves the feed_info date |
| [`feed_valid_beyond_total_service_window`](https://gtfs-validator.mobilitydata.org/rules.html#feed_valid_beyond_total_service_window-rule) | info | `feed_valid_beyond_total_service_window` | covered | cheap | the opposite of `service_window_outside_feed_period` |

### Frequencies and transfers

| Notice | Severity | Ours | Status | Cost | Notes |
| --- | --- | --- | --- | --- | --- |
| [`overlapping_frequency`](https://gtfs-validator.mobilitydata.org/rules.html#overlapping_frequency-rule) | error | `overlapping_frequency` | covered | cheap |  |
| [`transfer_distance_above_2_km`](https://gtfs-validator.mobilitydata.org/rules.html#transfer_distance_above_2_km-rule) | info | `transfer_distance_above_2_km` | covered | cheap | a stop without coordinates (own or a parent's) is skipped; theirs measures from (0, 0) |
| [`transfer_distance_too_large`](https://gtfs-validator.mobilitydata.org/rules.html#transfer_distance_too_large-rule) | warning | `transfer_distance_too_large` | covered | cheap | a stop without coordinates (own or a parent's) is skipped; theirs measures from (0, 0) |
| [`transfer_walking_speed_too_fast`](https://gtfs-validator.mobilitydata.org/rules.html#transfer_walking_speed_too_fast-rule) | info | `transfer_walking_speed_too_fast` | covered | cheap |  |
| [`transfer_with_invalid_stop_location_type`](https://gtfs-validator.mobilitydata.org/rules.html#transfer_with_invalid_stop_location_type-rule) | error | `transfer_with_invalid_stop_location_type` | covered | cheap |  |
| [`transfer_with_invalid_trip_and_route`](https://gtfs-validator.mobilitydata.org/rules.html#transfer_with_invalid_trip_and_route-rule) | error | `transfer_with_invalid_trip_and_route` | covered | cheap |  |
| [`transfer_with_invalid_trip_and_stop`](https://gtfs-validator.mobilitydata.org/rules.html#transfer_with_invalid_trip_and_stop-rule) | error | `transfer_with_invalid_trip_and_stop` | covered | cheap | reads the stop list of each trip a transfer names |
| [`transfer_with_suspicious_mid_trip_in_seat`](https://gtfs-validator.mobilitydata.org/rules.html#transfer_with_suspicious_mid_trip_in_seat-rule) | warning | `transfer_with_suspicious_mid_trip_in_seat` | covered | cheap |  |
| [`inconsistent_route_type_for_in_seat_transfer`](https://gtfs-validator.mobilitydata.org/rules.html#inconsistent_route_type_for_in_seat_transfer-rule) | warning | `inconsistent_route_type_for_in_seat_transfer` | covered | cheap |  |

### Pathways

| Notice | Severity | Ours | Status | Cost | Notes |
| --- | --- | --- | --- | --- | --- |
| [`bidirectional_exit_gate`](https://gtfs-validator.mobilitydata.org/rules.html#bidirectional_exit_gate-rule) | error | `bidirectional_exit_gate` | covered | cheap |  |
| [`irrelevant_max_slope_set_for_pathway_mode`](https://gtfs-validator.mobilitydata.org/rules.html#irrelevant_max_slope_set_for_pathway_mode-rule) | warning | `irrelevant_max_slope_set_for_pathway_mode` | covered | cheap |  |
| [`pathway_dangling_generic_node`](https://gtfs-validator.mobilitydata.org/rules.html#pathway_dangling_generic_node-rule) | warning | `pathway_dangling_generic_node` | covered | cheap |  |
| [`pathway_loop`](https://gtfs-validator.mobilitydata.org/rules.html#pathway_loop-rule) | warning | `pathway_loop` | covered | cheap |  |
| [`pathway_to_platform_with_boarding_areas`](https://gtfs-validator.mobilitydata.org/rules.html#pathway_to_platform_with_boarding_areas-rule) | error | `pathway_to_platform_with_boarding_areas` | covered | cheap |  |
| [`pathway_to_stop_with_access_outside_of_station_pathways`](https://gtfs-validator.mobilitydata.org/rules.html#pathway_to_stop_with_access_outside_of_station_pathways-rule) | error | `pathway_to_stop_with_access_outside_of_station_pathways` | covered | cheap |  |
| [`pathway_to_wrong_location_type`](https://gtfs-validator.mobilitydata.org/rules.html#pathway_to_wrong_location_type-rule) | error | `pathway_to_wrong_location_type` | covered | cheap |  |
| [`pathway_unreachable_location`](https://gtfs-validator.mobilitydata.org/rules.html#pathway_unreachable_location-rule) | error | `pathway_unreachable_location` | covered | cheap | graph walk per station; linear |

### Fares

| Notice | Severity | Ours | Status | Cost | Notes |
| --- | --- | --- | --- | --- | --- |
| [`duplicate_fare_media`](https://gtfs-validator.mobilitydata.org/rules.html#duplicate_fare_media-rule) | warning | `duplicate_fare_media` | covered | cheap | reported on the later row |
| [`fare_product_with_multiple_default_rider_categories`](https://gtfs-validator.mobilitydata.org/rules.html#fare_product_with_multiple_default_rider_categories-rule) | error | `fare_product_with_multiple_default_rider_categories` | covered | cheap | zero defaults report as `fare_product_without_default_rider_category` |
| [`fare_transfer_rule_duration_limit_type_without_duration_limit`](https://gtfs-validator.mobilitydata.org/rules.html#fare_transfer_rule_duration_limit_type_without_duration_limit-rule) | error | `fare_transfer_rule_duration_limit_type_without_duration_limit` | covered | cheap |  |
| [`fare_transfer_rule_duration_limit_without_type`](https://gtfs-validator.mobilitydata.org/rules.html#fare_transfer_rule_duration_limit_without_type-rule) | error | `fare_transfer_rule_duration_limit_without_type` | covered | cheap |  |
| [`fare_transfer_rule_invalid_transfer_count`](https://gtfs-validator.mobilitydata.org/rules.html#fare_transfer_rule_invalid_transfer_count-rule) | error | `fare_transfer_rule_invalid_transfer_count` | covered | cheap |  |
| [`fare_transfer_rule_with_forbidden_transfer_count`](https://gtfs-validator.mobilitydata.org/rules.html#fare_transfer_rule_with_forbidden_transfer_count-rule) | error | `fare_transfer_rule_with_forbidden_transfer_count` | covered | cheap |  |
| [`fare_transfer_rule_without_transfer_count`](https://gtfs-validator.mobilitydata.org/rules.html#fare_transfer_rule_without_transfer_count-rule) | error | `fare_transfer_rule_without_transfer_count` | covered | cheap |  |
| [`timeframe_only_start_or_end_time_specified`](https://gtfs-validator.mobilitydata.org/rules.html#timeframe_only_start_or_end_time_specified-rule) | error | `timeframe_only_start_or_end_time_specified` | covered | cheap |  |
| [`timeframe_start_or_end_time_greater_than_twenty_four_hours`](https://gtfs-validator.mobilitydata.org/rules.html#timeframe_start_or_end_time_greater_than_twenty_four_hours-rule) | error | `timeframe_start_or_end_time_greater_than_twenty_four_hours` | covered | cheap |  |
| [`timeframe_overlap`](https://gtfs-validator.mobilitydata.org/rules.html#timeframe_overlap-rule) | error | `timeframe_overlap` | covered | cheap | reported on the later-starting row; empty times count as 00:00:00, as in the validator |

### Flex: locations.geojson

| Notice | Severity | Ours | Status | Cost | Notes |
| --- | --- | --- | --- | --- | --- |
| [`malformed_json`](https://gtfs-validator.mobilitydata.org/rules.html#malformed_json-rule) | error | `malformed_json` | covered | cheap | locations.geojson that does not parse |
| [`duplicate_geo_json_key`](https://gtfs-validator.mobilitydata.org/rules.html#duplicate_geo_json_key-rule) | error |  | not covered (import) | cheap | needs the raw JSON text; `JSON.parse` keeps the last key |
| [`geo_json_duplicated_element`](https://gtfs-validator.mobilitydata.org/rules.html#geo_json_duplicated_element-rule) | error |  | not covered (import) | cheap | needs the raw JSON text |
| [`geo_json_unknown_element`](https://gtfs-validator.mobilitydata.org/rules.html#geo_json_unknown_element-rule) | info | `geo_json_unknown_element` | covered | cheap | root, feature and geometry members |
| [`unsupported_feature_type`](https://gtfs-validator.mobilitydata.org/rules.html#unsupported_feature_type-rule) | error | `unsupported_feature_type` | covered | cheap |  |
| [`unsupported_geo_json_type`](https://gtfs-validator.mobilitydata.org/rules.html#unsupported_geo_json_type-rule) | error | `unsupported_geo_json_type` | covered | cheap |  |
| [`unsupported_geometry_type`](https://gtfs-validator.mobilitydata.org/rules.html#unsupported_geometry_type-rule) | error | `unsupported_geometry_type` | covered | cheap |  |
| [`invalid_geometry`](https://gtfs-validator.mobilitydata.org/rules.html#invalid_geometry-rule) | error | `invalid_geometry` | partly | cheap | closed rings, point counts, ring and ring-to-ring self-intersection, holes outside the shell or nested, overlapping or nested MultiPolygon shells (`utils/zone-geometry.ts`); not "Interior is disconnected" (holes touching at several points) |
| [`missing_required_element`](https://gtfs-validator.mobilitydata.org/rules.html#missing_required_element-rule) | error | `missing_required_element` | covered | cheap | root type; feature id, type, properties, geometry, geometry.type and geometry.coordinates |
| [`duplicate_geography_id`](https://gtfs-validator.mobilitydata.org/rules.html#duplicate_geography_id-rule) | error | `duplicate_geography_id` | covered | cheap | reported on the location_group_id row or the zone; an id shared by a zone and a location group is reported on the group row only |

### Flex: stop_times and booking rules

| Notice | Severity | Ours | Status | Cost | Notes |
| --- | --- | --- | --- | --- | --- |
| [`forbidden_geography_id`](https://gtfs-validator.mobilitydata.org/rules.html#forbidden_geography_id-rule) | error | `forbidden_geography_id` | covered | cheap |  |
| [`forbidden_arrival_or_departure_time`](https://gtfs-validator.mobilitydata.org/rules.html#forbidden_arrival_or_departure_time-rule) | error | `forbidden_arrival_or_departure_time` | covered | cheap |  |
| [`missing_pickup_or_drop_off_window`](https://gtfs-validator.mobilitydata.org/rules.html#missing_pickup_or_drop_off_window-rule) | error | `missing_pickup_or_drop_off_window` | covered | cheap |  |
| [`invalid_pickup_drop_off_window`](https://gtfs-validator.mobilitydata.org/rules.html#invalid_pickup_drop_off_window-rule) | error | `invalid_pickup_drop_off_window` | covered | cheap | |
| [`forbidden_pickup_type`](https://gtfs-validator.mobilitydata.org/rules.html#forbidden_pickup_type-rule) | error | `forbidden_pickup_type` | covered | cheap |  |
| [`forbidden_drop_off_type`](https://gtfs-validator.mobilitydata.org/rules.html#forbidden_drop_off_type-rule) | error | `forbidden_drop_off_type` | covered | cheap |  |
| [`forbidden_continuous_pickup_drop_off`](https://gtfs-validator.mobilitydata.org/rules.html#forbidden_continuous_pickup_drop_off-rule) | error | `forbidden_continuous_pickup_drop_off` | covered | cheap | routes.txt side reported once per route, on the routes row |
| [`overlapping_zone_and_pickup_drop_off_window`](https://gtfs-validator.mobilitydata.org/rules.html#overlapping_zone_and_pickup_drop_off_window-rule) | error | `overlapping_zone_and_pickup_drop_off_window` | covered | cheap | JTS `overlaps`: touching, equal or nested zones do not count; reported on the later row |
| [`missing_stop_times_record`](https://gtfs-validator.mobilitydata.org/rules.html#missing_stop_times_record-rule) | error | `missing_stop_times_record` | covered | cheap | `unpaired_flex_row` additionally warns on a lone half the route pairs elsewhere |
| [`missing_pickup_drop_off_booking_rule_id`](https://gtfs-validator.mobilitydata.org/rules.html#missing_pickup_drop_off_booking_rule_id-rule) | warning | `missing_pickup_drop_off_booking_rule_id` | covered | cheap | only when booking_rules.txt exists, as in the validator |
| [`forbidden_prior_day_booking_field_value`](https://gtfs-validator.mobilitydata.org/rules.html#forbidden_prior_day_booking_field_value-rule) | error | `forbidden_prior_day_booking_field_value` | covered | cheap |  |
| [`forbidden_real_time_booking_field_value`](https://gtfs-validator.mobilitydata.org/rules.html#forbidden_real_time_booking_field_value-rule) | error | `forbidden_real_time_booking_field_value` | covered | cheap |  |
| [`forbidden_same_day_booking_field_value`](https://gtfs-validator.mobilitydata.org/rules.html#forbidden_same_day_booking_field_value-rule) | error | `forbidden_same_day_booking_field_value` | covered | cheap |  |
| [`forbidden_prior_notice_start_day`](https://gtfs-validator.mobilitydata.org/rules.html#forbidden_prior_notice_start_day-rule) | error | `forbidden_prior_notice_start_day` | covered | cheap |  |
| [`forbidden_prior_notice_start_time`](https://gtfs-validator.mobilitydata.org/rules.html#forbidden_prior_notice_start_time-rule) | error | `forbidden_prior_notice_start_time` | covered | cheap |  |
| [`missing_prior_notice_duration_min`](https://gtfs-validator.mobilitydata.org/rules.html#missing_prior_notice_duration_min-rule) | error | `missing_prior_notice_duration_min` | covered | cheap |  |
| [`missing_prior_notice_last_day`](https://gtfs-validator.mobilitydata.org/rules.html#missing_prior_notice_last_day-rule) | error | `missing_prior_notice_last_day` | covered | cheap |  |
| [`missing_prior_notice_last_time`](https://gtfs-validator.mobilitydata.org/rules.html#missing_prior_notice_last_time-rule) | error | `missing_prior_notice_last_time` | covered | cheap |  |
| [`missing_prior_notice_start_time`](https://gtfs-validator.mobilitydata.org/rules.html#missing_prior_notice_start_time-rule) | error | `missing_prior_notice_start_time` | covered | cheap |  |
| [`invalid_prior_notice_duration_min`](https://gtfs-validator.mobilitydata.org/rules.html#invalid_prior_notice_duration_min-rule) | error | `invalid_prior_notice_duration_min` | covered | cheap |  |
| [`prior_notice_last_day_after_start_day`](https://gtfs-validator.mobilitydata.org/rules.html#prior_notice_last_day_after_start_day-rule) | error | `prior_notice_last_day_after_start_day` | covered | cheap |  |

### Translations

| Notice | Severity | Ours | Status | Cost | Notes |
| --- | --- | --- | --- | --- | --- |
| [`translation_foreign_key_violation`](https://gtfs-validator.mobilitydata.org/rules.html#translation_foreign_key_violation-rule) | error | `translation_foreign_key_violation` | covered | cheap | ours is a warning, theirs an error |
| [`translation_unexpected_value`](https://gtfs-validator.mobilitydata.org/rules.html#translation_unexpected_value-rule) | error | `translation_unexpected_value` | covered | cheap | record fields follow our record keys, so fare_products takes record_id and record_sub_id where the validator takes neither |
| [`translation_unknown_field_name`](https://gtfs-validator.mobilitydata.org/rules.html#translation_unknown_field_name-rule) | warning | `translation_unknown_field_name` | covered | cheap |  |
| [`translation_unknown_field_value`](https://gtfs-validator.mobilitydata.org/rules.html#translation_unknown_field_value-rule) | warning | `translation_unknown_field_value` | covered | cheap |  |
| [`translation_unknown_table_name`](https://gtfs-validator.mobilitydata.org/rules.html#translation_unknown_table_name-rule) | warning | `translation_unknown_table_name` | covered | cheap | |

### Deprecated

Not mapped; the validator no longer emits them.

- `fare_transfer_rule_missing_transfer_count`: replaced by `fare_transfer_rule_without_transfer_count`
- `missing_prior_day_booking_field_value`: replaced by `missing_prior_notice_last_day / missing_prior_notice_last_time`
- `missing_recommended_column`: replaced by `missing_recommended_field`
- `unused_parent_station`: replaced by `unused_station`

## Our codes

Every code the Check pass emits is listed in `src/utils/issue-codes.ts` with
its provenance. A `validator` code is the notice code itself, reported for the
same problem; `tests/issue-codes.test.ts` checks each one against the notices
above. The `editor` codes have no matching notice:

| Code | Level | What it reports |
| --- | --- | --- |
| `conditional_presence` | error | conditional-presence rules with no notice of their own: stop_times naming none of stop_id, location_group_id and location_id; fare_leg_join_rules with one of from_stop_id / to_stop_id; transfers missing the stops or trips their transfer_type needs; a booking_type outside the enum with prior-notice fields |
| `missing_coords_inherited` | warning | relaxes `stop_without_location`: a stop, station or entrance with no coordinates of its own, drawn at its parent's |
| `orphaned_stop` | warning | a node or boarding area with no coordinates anywhere up its parents |
| `unpaired_flex_row` | warning | near `missing_stop_times_record`: a lone half of a pickup/drop-off pair the route pairs elsewhere |
| `invalid_area_assignment` | error | stop_areas naming a location_type other than 0 or 1 |
| `frequency_end_ambiguous` | warning | an exact_times end_time on a departure |
| `fare_product_without_default_rider_category` | error | a fare product with several rider categories and no default |
| `shape_simplifiable` | info | shapes the simplifier would drop points from |
| `route_text_contrast` | info | near `route_color_contrast`, on a different metric |
| `missing_suggested_field` | info | an empty optional field worth filling: `agency_fare_url`, `wheelchair_boarding` (stops and stations without a parent), `wheelchair_accessible`, `bikes_allowed`, `route_color`, `route_text_color` |
| `unused_row` | info | unused services, routes, agencies and levels (shapes, stations and stops report as `unused_shape`, `unused_station` and `stop_without_stop_time`) |
| `redundant_exception` | info | calendar_dates rows that repeat the calendar |
| `duplicate_shape` | info | identical shapes |
| `duplicate_service` | info | services that run on the same dates |
| `duplicate_stop` | info | stops with the same name close together |
