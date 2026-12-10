/**
 * Every code the Check pass emits, with its provenance: `validator` codes are
 * MobilityData GTFS validator notice codes, reported for the same problem
 * (https://gtfs-validator.mobilitydata.org/rules.html); `editor` codes have no
 * matching notice. `tests/issue-codes.test.ts` holds each validator code to a
 * notice in docs/validation-coverage.md.
 */

export type IssueProvenance = 'validator' | 'editor';

export const ISSUE_CODES = {
  // Files
  missing_required_file: 'validator',
  empty_required_file: 'validator',
  missing_calendar_and_calendar_date_files: 'validator',
  unknown_file: 'validator',
  malformed_json: 'validator',
  // Fields and values
  missing_required_field: 'validator',
  missing_required_agency_id: 'validator',
  inconsistent_agency_timezone: 'validator',
  inconsistent_agency_lang: 'validator',
  feed_info_lang_and_agency_lang_mismatch: 'validator',
  missing_feed_contact_email_and_url: 'validator',
  missing_feed_info_date: 'validator',
  attribution_without_role: 'validator',
  route_short_name_too_long: 'validator',
  route_long_name_contains_short_name: 'validator',
  same_name_and_description_for_route: 'validator',
  route_color_contrast: 'validator',
  duplicate_route_name: 'validator',
  same_route_and_agency_url: 'validator',
  same_stop_and_agency_url: 'validator',
  same_stop_and_route_url: 'validator',
  missing_bike_allowance: 'validator',
  translation_unexpected_value: 'validator',
  route_both_short_and_long_name_missing: 'validator',
  missing_stop_name: 'validator',
  stop_without_location: 'validator',
  station_with_parent_station: 'validator',
  location_without_parent_station: 'validator',
  wrong_parent_location_type: 'validator',
  stop_access_specified_for_incorrect_location: 'validator',
  stop_access_specified_for_stop_with_no_parent_station: 'validator',
  location_with_unexpected_stop_time: 'validator',
  missing_level_id: 'validator',
  bidirectional_exit_gate: 'validator',
  pathway_to_wrong_location_type: 'validator',
  pathway_to_platform_with_boarding_areas: 'validator',
  pathway_to_stop_with_access_outside_of_station_pathways: 'validator',
  pathway_unreachable_location: 'validator',
  transfer_with_invalid_stop_location_type: 'validator',
  transfer_with_invalid_trip_and_route: 'validator',
  transfer_with_invalid_trip_and_stop: 'validator',
  same_name_and_description_for_stop: 'validator',
  child_stop_too_far_from_parent_station: 'validator',
  irrelevant_max_slope_set_for_pathway_mode: 'validator',
  pathway_loop: 'validator',
  pathway_dangling_generic_node: 'validator',
  transfer_distance_too_large: 'validator',
  transfer_with_suspicious_mid_trip_in_seat: 'validator',
  inconsistent_route_type_for_in_seat_transfer: 'validator',
  platform_without_parent_station: 'validator',
  parent_station_missing_timezone: 'validator',
  child_stop_far_from_parent_station: 'validator',
  stop_without_zone_id: 'validator',
  transfer_distance_above_2_km: 'validator',
  transfer_walking_speed_too_fast: 'validator',
  service_has_no_active_day_of_the_week: 'validator',
  expired_calendar: 'validator',
  feed_expiration_date7_days: 'validator',
  feed_expiration_date30_days: 'validator',
  future_feed: 'validator',
  future_calendar: 'validator',
  big_gap_in_service: 'validator',
  service_extends_far_in_the_future: 'validator',
  feed_valid_beyond_total_service_window: 'validator',
  // Trips, stop_times and shapes
  unusable_trip: 'validator',
  missing_trip_edge: 'validator',
  stop_time_with_only_arrival_or_departure_time: 'validator',
  stop_time_with_arrival_before_previous_departure_time: 'validator',
  stop_time_timepoint_without_times: 'validator',
  missing_timepoint_value: 'validator',
  too_many_consecutive_stop_times_with_same_time: 'validator',
  decreasing_or_equal_stop_time_distance: 'validator',
  forbidden_shape_dist_traveled: 'validator',
  trip_headsign_matches_intermediate_stop: 'validator',
  trip_with_shape_dist_traveled_but_no_shape_distances: 'validator',
  trip_distance_exceeds_shape_distance: 'validator',
  trip_distance_exceeds_shape_distance_below_threshold: 'validator',
  inconsistent_route_type_for_block_id: 'validator',
  decreasing_shape_distance: 'validator',
  equal_shape_distance_diff_coordinates: 'validator',
  equal_shape_distance_diff_coordinates_distance_below_threshold: 'validator',
  equal_shape_distance_same_coordinates: 'validator',
  single_shape_point: 'validator',
  missing_required_element: 'validator',
  duplicate_key: 'validator',
  duplicate_geography_id: 'validator',
  foreign_key_violation: 'validator',
  number_out_of_range: 'validator',
  invalid_date: 'validator',
  invalid_time: 'validator',
  invalid_integer: 'validator',
  invalid_url: 'validator',
  invalid_language_code: 'validator',
  invalid_timezone: 'validator',
  invalid_currency: 'validator',
  unexpected_enum_value: 'validator',
  leading_or_trailing_whitespaces: 'validator',
  new_line_in_value: 'validator',
  non_ascii_or_non_printable_char: 'validator',
  start_and_end_range_equal: 'validator',
  start_and_end_range_out_of_order: 'validator',
  empty_file: 'validator',
  missing_required_column: 'validator',
  invalid_character: 'validator',
  invalid_color: 'validator',
  invalid_currency_amount: 'validator',
  invalid_email: 'validator',
  invalid_float: 'validator',
  point_near_origin: 'validator',
  point_near_pole: 'validator',
  missing_recommended_field: 'validator',
  missing_recommended_file: 'validator',
  more_than_one_entity: 'validator',
  mixed_case_recommended_field: 'validator',
  unknown_column: 'validator',
  // Routes, stops, trips, calendar
  route_networks_specified_in_more_than_one_file: 'validator',
  unused_trip: 'validator',
  overlapping_frequency: 'validator',
  // Fares
  fare_product_with_multiple_default_rider_categories: 'validator',
  fare_transfer_rule_duration_limit_without_type: 'validator',
  fare_transfer_rule_duration_limit_type_without_duration_limit: 'validator',
  timeframe_only_start_or_end_time_specified: 'validator',
  timeframe_start_or_end_time_greater_than_twenty_four_hours: 'validator',
  // Flex
  unsupported_geometry_type: 'validator',
  invalid_geometry: 'validator',
  forbidden_geography_id: 'validator',
  forbidden_arrival_or_departure_time: 'validator',
  missing_pickup_or_drop_off_window: 'validator',
  invalid_pickup_drop_off_window: 'validator',
  forbidden_pickup_type: 'validator',
  forbidden_drop_off_type: 'validator',
  forbidden_continuous_pickup_drop_off: 'validator',
  forbidden_prior_day_booking_field_value: 'validator',
  forbidden_real_time_booking_field_value: 'validator',
  forbidden_same_day_booking_field_value: 'validator',
  forbidden_prior_notice_start_day: 'validator',
  forbidden_prior_notice_start_time: 'validator',
  missing_prior_notice_duration_min: 'validator',
  missing_prior_notice_last_day: 'validator',
  missing_prior_notice_last_time: 'validator',
  missing_prior_notice_start_time: 'validator',
  duplicate_fare_media: 'validator',
  fare_transfer_rule_invalid_transfer_count: 'validator',
  fare_transfer_rule_with_forbidden_transfer_count: 'validator',
  fare_transfer_rule_without_transfer_count: 'validator',
  timeframe_overlap: 'validator',
  geo_json_unknown_element: 'validator',
  unsupported_feature_type: 'validator',
  unsupported_geo_json_type: 'validator',
  overlapping_zone_and_pickup_drop_off_window: 'validator',
  missing_stop_times_record: 'validator',
  missing_pickup_drop_off_booking_rule_id: 'validator',
  invalid_prior_notice_duration_min: 'validator',
  prior_notice_last_day_after_start_day: 'validator',
  // Translations
  translation_foreign_key_violation: 'validator',
  translation_unknown_table_name: 'validator',
  translation_unknown_field_name: 'validator',
  translation_unknown_field_value: 'validator',
  // Cleanups backed by a notice
  unused_shape: 'validator',
  unused_station: 'validator',
  stop_without_stop_time: 'validator',
  service_window_outside_feed_period: 'validator',
  // Deeper validation (on demand, src/utils/deep-rules)
  stops_too_close: 'validator',
  stations_too_close: 'validator',
  stop_too_close_to_non_parent_station: 'validator',
  duplicate_trips: 'validator',
  block_trips_with_overlapping_stop_times: 'validator',
  fast_travel_between_consecutive_stops: 'validator',
  fast_travel_between_far_stops: 'validator',
  stop_too_far_from_shape: 'validator',
  stop_too_far_from_shape_using_user_distance: 'validator',
  stop_has_too_many_matches_for_shape: 'validator',
  stops_match_shape_out_of_order: 'validator',

  // Editor-only
  conditional_presence: 'editor',
  missing_coords_inherited: 'editor',
  orphaned_stop: 'editor',
  unpaired_flex_row: 'editor',
  invalid_area_assignment: 'editor',
  frequency_end_ambiguous: 'editor',
  fare_product_without_default_rider_category: 'editor',
  shape_simplifiable: 'editor',
  route_text_contrast: 'editor',
  unused_row: 'editor',
  redundant_exception: 'editor',
  duplicate_shape: 'editor',
  duplicate_service: 'editor',
  duplicate_stop: 'editor',
} as const satisfies Record<string, IssueProvenance>;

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
  return ISSUE_CODES[code] === 'validator'
    ? `https://gtfs-validator.mobilitydata.org/rules.html#${code}-rule`
    : undefined;
}

/**
 * One broken rule: the code it reports under, the field it blames (the
 * issue entity's field) and the message for the row.
 */
export interface RuleProblem {
  code: IssueCode;
  field: string;
  message: string;
}
