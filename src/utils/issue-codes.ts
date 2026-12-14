/**
 * Every code the Check pass emits, with its provenance: `validator` codes are
 * MobilityData GTFS validator notice codes, reported for the same problem
 * (https://gtfs-validator.mobilitydata.org/rules.html), and carry the
 * validator's own severity, which can differ from ours; `editor` codes have no
 * matching notice. `tests/issue-codes.test.ts` holds each validator code and
 * its severity to a notice in docs/validation-coverage.md.
 */

import type { IssueText } from './issue-text';

export type ValidatorSeverity = 'error' | 'warning' | 'info';

export type IssueCodeInfo =
  | { provenance: 'validator'; severity: ValidatorSeverity }
  | { provenance: 'editor' };

export const ISSUE_CODES = {
  // Files
  missing_required_file: { provenance: 'validator', severity: 'error' },
  empty_required_file: { provenance: 'validator', severity: 'error' },
  missing_calendar_and_calendar_date_files: {
    provenance: 'validator',
    severity: 'error',
  },
  unknown_file: { provenance: 'validator', severity: 'info' },
  malformed_json: { provenance: 'validator', severity: 'error' },
  // Fields and values
  missing_required_field: { provenance: 'validator', severity: 'error' },
  missing_required_agency_id: { provenance: 'validator', severity: 'error' },
  inconsistent_agency_timezone: { provenance: 'validator', severity: 'error' },
  inconsistent_agency_lang: { provenance: 'validator', severity: 'warning' },
  feed_info_lang_and_agency_lang_mismatch: {
    provenance: 'validator',
    severity: 'warning',
  },
  missing_feed_contact_email_and_url: {
    provenance: 'validator',
    severity: 'warning',
  },
  missing_feed_info_date: { provenance: 'validator', severity: 'warning' },
  attribution_without_role: { provenance: 'validator', severity: 'warning' },
  route_short_name_too_long: { provenance: 'validator', severity: 'warning' },
  route_long_name_contains_short_name: {
    provenance: 'validator',
    severity: 'warning',
  },
  same_name_and_description_for_route: {
    provenance: 'validator',
    severity: 'warning',
  },
  route_color_contrast: { provenance: 'validator', severity: 'warning' },
  duplicate_route_name: { provenance: 'validator', severity: 'warning' },
  same_route_and_agency_url: { provenance: 'validator', severity: 'warning' },
  same_stop_and_agency_url: { provenance: 'validator', severity: 'warning' },
  same_stop_and_route_url: { provenance: 'validator', severity: 'warning' },
  missing_bike_allowance: { provenance: 'validator', severity: 'warning' },
  translation_unexpected_value: { provenance: 'validator', severity: 'error' },
  route_both_short_and_long_name_missing: {
    provenance: 'validator',
    severity: 'error',
  },
  missing_stop_name: { provenance: 'validator', severity: 'error' },
  stop_without_location: { provenance: 'validator', severity: 'error' },
  station_with_parent_station: { provenance: 'validator', severity: 'error' },
  location_without_parent_station: {
    provenance: 'validator',
    severity: 'error',
  },
  wrong_parent_location_type: { provenance: 'validator', severity: 'error' },
  stop_access_specified_for_incorrect_location: {
    provenance: 'validator',
    severity: 'error',
  },
  stop_access_specified_for_stop_with_no_parent_station: {
    provenance: 'validator',
    severity: 'error',
  },
  location_with_unexpected_stop_time: {
    provenance: 'validator',
    severity: 'error',
  },
  missing_level_id: { provenance: 'validator', severity: 'error' },
  bidirectional_exit_gate: { provenance: 'validator', severity: 'error' },
  pathway_to_wrong_location_type: {
    provenance: 'validator',
    severity: 'error',
  },
  pathway_to_platform_with_boarding_areas: {
    provenance: 'validator',
    severity: 'error',
  },
  pathway_to_stop_with_access_outside_of_station_pathways: {
    provenance: 'validator',
    severity: 'error',
  },
  pathway_unreachable_location: { provenance: 'validator', severity: 'error' },
  transfer_with_invalid_stop_location_type: {
    provenance: 'validator',
    severity: 'error',
  },
  transfer_with_invalid_trip_and_route: {
    provenance: 'validator',
    severity: 'error',
  },
  transfer_with_invalid_trip_and_stop: {
    provenance: 'validator',
    severity: 'error',
  },
  same_name_and_description_for_stop: {
    provenance: 'validator',
    severity: 'warning',
  },
  child_stop_too_far_from_parent_station: {
    provenance: 'validator',
    severity: 'warning',
  },
  irrelevant_max_slope_set_for_pathway_mode: {
    provenance: 'validator',
    severity: 'warning',
  },
  pathway_loop: { provenance: 'validator', severity: 'warning' },
  pathway_dangling_generic_node: {
    provenance: 'validator',
    severity: 'warning',
  },
  transfer_distance_too_large: { provenance: 'validator', severity: 'warning' },
  transfer_with_suspicious_mid_trip_in_seat: {
    provenance: 'validator',
    severity: 'warning',
  },
  inconsistent_route_type_for_in_seat_transfer: {
    provenance: 'validator',
    severity: 'warning',
  },
  platform_without_parent_station: {
    provenance: 'validator',
    severity: 'info',
  },
  parent_station_missing_timezone: {
    provenance: 'validator',
    severity: 'info',
  },
  child_stop_far_from_parent_station: {
    provenance: 'validator',
    severity: 'info',
  },
  stop_without_zone_id: { provenance: 'validator', severity: 'info' },
  transfer_distance_above_2_km: { provenance: 'validator', severity: 'info' },
  transfer_walking_speed_too_fast: {
    provenance: 'validator',
    severity: 'info',
  },
  service_has_no_active_day_of_the_week: {
    provenance: 'validator',
    severity: 'warning',
  },
  expired_calendar: { provenance: 'validator', severity: 'warning' },
  feed_expiration_date7_days: { provenance: 'validator', severity: 'warning' },
  feed_expiration_date30_days: { provenance: 'validator', severity: 'warning' },
  future_feed: { provenance: 'validator', severity: 'info' },
  future_calendar: { provenance: 'validator', severity: 'info' },
  big_gap_in_service: { provenance: 'validator', severity: 'info' },
  service_extends_far_in_the_future: {
    provenance: 'validator',
    severity: 'info',
  },
  feed_valid_beyond_total_service_window: {
    provenance: 'validator',
    severity: 'info',
  },
  // Trips, stop_times and shapes
  unusable_trip: { provenance: 'validator', severity: 'warning' },
  missing_trip_edge: { provenance: 'validator', severity: 'error' },
  stop_time_with_only_arrival_or_departure_time: {
    provenance: 'validator',
    severity: 'error',
  },
  stop_time_with_arrival_before_previous_departure_time: {
    provenance: 'validator',
    severity: 'error',
  },
  stop_time_timepoint_without_times: {
    provenance: 'validator',
    severity: 'error',
  },
  missing_timepoint_value: { provenance: 'validator', severity: 'warning' },
  too_many_consecutive_stop_times_with_same_time: {
    provenance: 'validator',
    severity: 'info',
  },
  decreasing_or_equal_stop_time_distance: {
    provenance: 'validator',
    severity: 'error',
  },
  forbidden_shape_dist_traveled: { provenance: 'validator', severity: 'error' },
  trip_headsign_matches_intermediate_stop: {
    provenance: 'validator',
    severity: 'info',
  },
  trip_with_shape_dist_traveled_but_no_shape_distances: {
    provenance: 'validator',
    severity: 'info',
  },
  trip_distance_exceeds_shape_distance: {
    provenance: 'validator',
    severity: 'error',
  },
  trip_distance_exceeds_shape_distance_below_threshold: {
    provenance: 'validator',
    severity: 'warning',
  },
  inconsistent_route_type_for_block_id: {
    provenance: 'validator',
    severity: 'warning',
  },
  decreasing_shape_distance: { provenance: 'validator', severity: 'error' },
  equal_shape_distance_diff_coordinates: {
    provenance: 'validator',
    severity: 'error',
  },
  equal_shape_distance_diff_coordinates_distance_below_threshold: {
    provenance: 'validator',
    severity: 'warning',
  },
  equal_shape_distance_same_coordinates: {
    provenance: 'validator',
    severity: 'warning',
  },
  single_shape_point: { provenance: 'validator', severity: 'warning' },
  missing_required_element: { provenance: 'validator', severity: 'error' },
  duplicate_key: { provenance: 'validator', severity: 'error' },
  duplicate_geography_id: { provenance: 'validator', severity: 'error' },
  foreign_key_violation: { provenance: 'validator', severity: 'error' },
  number_out_of_range: { provenance: 'validator', severity: 'error' },
  invalid_date: { provenance: 'validator', severity: 'error' },
  invalid_time: { provenance: 'validator', severity: 'error' },
  invalid_integer: { provenance: 'validator', severity: 'error' },
  invalid_url: { provenance: 'validator', severity: 'error' },
  invalid_language_code: { provenance: 'validator', severity: 'error' },
  invalid_timezone: { provenance: 'validator', severity: 'error' },
  invalid_currency: { provenance: 'validator', severity: 'error' },
  unexpected_enum_value: { provenance: 'validator', severity: 'warning' },
  leading_or_trailing_whitespaces: {
    provenance: 'validator',
    severity: 'warning',
  },
  new_line_in_value: { provenance: 'validator', severity: 'error' },
  non_ascii_or_non_printable_char: {
    provenance: 'validator',
    severity: 'warning',
  },
  start_and_end_range_equal: { provenance: 'validator', severity: 'error' },
  start_and_end_range_out_of_order: {
    provenance: 'validator',
    severity: 'error',
  },
  empty_file: { provenance: 'validator', severity: 'error' },
  missing_required_column: { provenance: 'validator', severity: 'error' },
  invalid_character: { provenance: 'validator', severity: 'error' },
  invalid_color: { provenance: 'validator', severity: 'error' },
  invalid_currency_amount: { provenance: 'validator', severity: 'error' },
  invalid_email: { provenance: 'validator', severity: 'error' },
  invalid_float: { provenance: 'validator', severity: 'error' },
  point_near_origin: { provenance: 'validator', severity: 'error' },
  point_near_pole: { provenance: 'validator', severity: 'error' },
  missing_recommended_field: { provenance: 'validator', severity: 'warning' },
  missing_recommended_file: { provenance: 'validator', severity: 'warning' },
  more_than_one_entity: { provenance: 'validator', severity: 'warning' },
  mixed_case_recommended_field: {
    provenance: 'validator',
    severity: 'warning',
  },
  unknown_column: { provenance: 'validator', severity: 'info' },
  // Routes, stops, trips, calendar
  route_networks_specified_in_more_than_one_file: {
    provenance: 'validator',
    severity: 'error',
  },
  unused_trip: { provenance: 'validator', severity: 'warning' },
  overlapping_frequency: { provenance: 'validator', severity: 'error' },
  // Fares
  fare_product_with_multiple_default_rider_categories: {
    provenance: 'validator',
    severity: 'error',
  },
  fare_transfer_rule_duration_limit_without_type: {
    provenance: 'validator',
    severity: 'error',
  },
  fare_transfer_rule_duration_limit_type_without_duration_limit: {
    provenance: 'validator',
    severity: 'error',
  },
  timeframe_only_start_or_end_time_specified: {
    provenance: 'validator',
    severity: 'error',
  },
  timeframe_start_or_end_time_greater_than_twenty_four_hours: {
    provenance: 'validator',
    severity: 'error',
  },
  // Flex
  unsupported_geometry_type: { provenance: 'validator', severity: 'error' },
  invalid_geometry: { provenance: 'validator', severity: 'error' },
  forbidden_geography_id: { provenance: 'validator', severity: 'error' },
  forbidden_arrival_or_departure_time: {
    provenance: 'validator',
    severity: 'error',
  },
  missing_pickup_or_drop_off_window: {
    provenance: 'validator',
    severity: 'error',
  },
  invalid_pickup_drop_off_window: {
    provenance: 'validator',
    severity: 'error',
  },
  forbidden_pickup_type: { provenance: 'validator', severity: 'error' },
  forbidden_drop_off_type: { provenance: 'validator', severity: 'error' },
  forbidden_continuous_pickup_drop_off: {
    provenance: 'validator',
    severity: 'error',
  },
  forbidden_prior_day_booking_field_value: {
    provenance: 'validator',
    severity: 'error',
  },
  forbidden_real_time_booking_field_value: {
    provenance: 'validator',
    severity: 'error',
  },
  forbidden_same_day_booking_field_value: {
    provenance: 'validator',
    severity: 'error',
  },
  forbidden_prior_notice_start_day: {
    provenance: 'validator',
    severity: 'error',
  },
  forbidden_prior_notice_start_time: {
    provenance: 'validator',
    severity: 'error',
  },
  missing_prior_notice_duration_min: {
    provenance: 'validator',
    severity: 'error',
  },
  missing_prior_notice_last_day: { provenance: 'validator', severity: 'error' },
  missing_prior_notice_last_time: {
    provenance: 'validator',
    severity: 'error',
  },
  missing_prior_notice_start_time: {
    provenance: 'validator',
    severity: 'error',
  },
  duplicate_fare_media: { provenance: 'validator', severity: 'warning' },
  fare_transfer_rule_invalid_transfer_count: {
    provenance: 'validator',
    severity: 'error',
  },
  fare_transfer_rule_with_forbidden_transfer_count: {
    provenance: 'validator',
    severity: 'error',
  },
  fare_transfer_rule_without_transfer_count: {
    provenance: 'validator',
    severity: 'error',
  },
  timeframe_overlap: { provenance: 'validator', severity: 'error' },
  geo_json_unknown_element: { provenance: 'validator', severity: 'info' },
  unsupported_feature_type: { provenance: 'validator', severity: 'error' },
  unsupported_geo_json_type: { provenance: 'validator', severity: 'error' },
  overlapping_zone_and_pickup_drop_off_window: {
    provenance: 'validator',
    severity: 'error',
  },
  missing_stop_times_record: { provenance: 'validator', severity: 'error' },
  missing_pickup_drop_off_booking_rule_id: {
    provenance: 'validator',
    severity: 'warning',
  },
  invalid_prior_notice_duration_min: {
    provenance: 'validator',
    severity: 'error',
  },
  prior_notice_last_day_after_start_day: {
    provenance: 'validator',
    severity: 'error',
  },
  // Translations
  translation_foreign_key_violation: {
    provenance: 'validator',
    severity: 'error',
  },
  translation_unknown_table_name: {
    provenance: 'validator',
    severity: 'warning',
  },
  translation_unknown_field_name: {
    provenance: 'validator',
    severity: 'warning',
  },
  translation_unknown_field_value: {
    provenance: 'validator',
    severity: 'warning',
  },
  // Cleanups backed by a notice
  unused_shape: { provenance: 'validator', severity: 'warning' },
  unused_station: { provenance: 'validator', severity: 'warning' },
  stop_without_stop_time: { provenance: 'validator', severity: 'warning' },
  service_window_outside_feed_period: {
    provenance: 'validator',
    severity: 'info',
  },
  // Deeper validation (on demand, src/utils/deep-rules)
  stops_too_close: { provenance: 'validator', severity: 'warning' },
  stations_too_close: { provenance: 'validator', severity: 'warning' },
  stop_too_close_to_non_parent_station: {
    provenance: 'validator',
    severity: 'warning',
  },
  duplicate_trips: { provenance: 'validator', severity: 'warning' },
  block_trips_with_overlapping_stop_times: {
    provenance: 'validator',
    severity: 'error',
  },
  fast_travel_between_consecutive_stops: {
    provenance: 'validator',
    severity: 'warning',
  },
  fast_travel_between_far_stops: {
    provenance: 'validator',
    severity: 'warning',
  },
  stop_too_far_from_shape: { provenance: 'validator', severity: 'warning' },
  stop_too_far_from_shape_using_user_distance: {
    provenance: 'validator',
    severity: 'warning',
  },
  stop_has_too_many_matches_for_shape: {
    provenance: 'validator',
    severity: 'warning',
  },
  stops_match_shape_out_of_order: {
    provenance: 'validator',
    severity: 'warning',
  },

  // Editor-only
  conditional_presence: { provenance: 'editor' },
  missing_coords_inherited: { provenance: 'editor' },
  orphaned_stop: { provenance: 'editor' },
  unpaired_flex_row: { provenance: 'editor' },
  invalid_area_assignment: { provenance: 'editor' },
  frequency_end_ambiguous: { provenance: 'editor' },
  fare_product_without_default_rider_category: { provenance: 'editor' },
  shape_simplifiable: { provenance: 'editor' },
  route_text_contrast: { provenance: 'editor' },
  missing_suggested_field: { provenance: 'editor' },
  unused_row: { provenance: 'editor' },
  redundant_exception: { provenance: 'editor' },
  duplicate_shape: { provenance: 'editor' },
  duplicate_service: { provenance: 'editor' },
  duplicate_stop: { provenance: 'editor' },
} as const satisfies Record<string, IssueCodeInfo>;

export type IssueCode = keyof typeof ISSUE_CODES;

/**
 * Codes raised with no row to name: a missing, empty or unreadable file, or
 * neither calendar file. Every other code is raised with its row.
 */
export const FEED_LEVEL_CODES = [
  'missing_required_file',
  'empty_required_file',
  'missing_calendar_and_calendar_date_files',
  'malformed_json',
] as const satisfies readonly IssueCode[];

export type FeedLevelCode = (typeof FEED_LEVEL_CODES)[number];

/** The validator's rule page for a `validator` code; undefined for `editor` ones. */
export function validatorRuleUrl(code: IssueCode): string | undefined {
  return ISSUE_CODES[code].provenance === 'validator'
    ? `https://gtfs-validator.mobilitydata.org/rules.html#${code}-rule`
    : undefined;
}

/** The validator's severity for a `validator` code; undefined for `editor` ones. */
export function validatorSeverity(
  code: IssueCode
): ValidatorSeverity | undefined {
  const info: IssueCodeInfo = ISSUE_CODES[code];
  return info.provenance === 'validator' ? info.severity : undefined;
}

/**
 * One broken rule: the code it reports under, the field it blames (the
 * issue entity's field) and the message for the row. `text` is the message
 * by key and raw values, for one Check formats in the current units.
 */
export interface RuleProblem {
  code: IssueCode;
  field: string;
  message: string;
  text?: IssueText;
}
