// SPDX-FileCopyrightText: MobilityData IO and gtfs-validator contributors
// SPDX-License-Identifier: Apache-2.0

/**
 * Fares rules: transfer_count is required within one leg group, forbidden
 * between two and never 0 or below -1; two fare media do not share a name
 * and type; timeframes of one group and service do not overlap. Each is
 * reported under the validator notice for the rule. Cases follow the
 * validator's own tests (FareTransferRuleTransferCountValidatorTest,
 * DuplicateFareMediaValidatorTest, TimeframeOverlapValidatorTest).
 * docs/validation-coverage.md maps each notice.
 * https://gtfs.org/documentation/schedule/reference/#fare_transfer_rulestxt
 */

import { describe, expect, it } from 'vitest';
import {
  duplicateFareMedia,
  fareTransferCountProblem,
  timeframeOverlaps,
} from '../src/utils/fares-rules';

describe('fareTransferCountProblem', () => {
  const same = { from_leg_group_id: 'a', to_leg_group_id: 'a' };
  const different = { from_leg_group_id: 'a', to_leg_group_id: 'b' };

  it('accepts -1 and positive counts within one leg group', () => {
    expect(fareTransferCountProblem({ ...same, transfer_count: '-1' })).toBe(
      null
    );
    expect(fareTransferCountProblem({ ...same, transfer_count: '2' })).toBe(
      null
    );
  });

  it('reports 0 and values below -1', () => {
    for (const count of ['0', '-2']) {
      expect(
        fareTransferCountProblem({ ...same, transfer_count: count })?.code
      ).toBe('fare_transfer_rule_invalid_transfer_count');
    }
  });

  it('requires transfer_count within one leg group', () => {
    expect(fareTransferCountProblem(same)?.code).toBe(
      'fare_transfer_rule_without_transfer_count'
    );
  });

  it('forbids transfer_count between different or missing leg groups', () => {
    expect(
      fareTransferCountProblem({ ...different, transfer_count: '1' })?.code
    ).toBe('fare_transfer_rule_with_forbidden_transfer_count');
    expect(fareTransferCountProblem({ transfer_count: '1' })?.code).toBe(
      'fare_transfer_rule_with_forbidden_transfer_count'
    );
    expect(fareTransferCountProblem(different)).toBe(null);
  });
});

describe('duplicateFareMedia', () => {
  it('pairs a repeated name and type with the first row', () => {
    const rows = [
      { fare_media_id: 'm1', fare_media_name: 'Card', fare_media_type: '2' },
      { fare_media_id: 'm2', fare_media_name: 'Card', fare_media_type: '3' },
      { fare_media_id: 'm3', fare_media_name: 'Card', fare_media_type: '2' },
      { fare_media_id: 'm4', fare_media_type: '0' },
      { fare_media_id: 'm5', fare_media_type: '0' },
    ];
    expect(duplicateFareMedia(rows)).toEqual([
      { index: 2, first: 0 },
      { index: 4, first: 3 },
    ]);
  });
});

describe('timeframeOverlaps', () => {
  const frame = (start: string, end: string, group = 'PEAK') => ({
    timeframe_group_id: group,
    service_id: 'WEEKDAY',
    start_time: start,
    end_time: end,
  });

  it('accepts a single, separate or adjacent timeframes', () => {
    expect(timeframeOverlaps([frame('00:00:00', '24:00:00')])).toEqual([]);
    expect(
      timeframeOverlaps([
        frame('08:00:00', '09:00:00'),
        frame('17:00:00', '18:00:00'),
      ])
    ).toEqual([]);
    expect(
      timeframeOverlaps([
        frame('09:00:00', '10:00:00'),
        frame('08:00:00', '09:00:00'),
      ])
    ).toEqual([]);
  });

  it('reports the later of two overlapping timeframes', () => {
    expect(
      timeframeOverlaps([
        frame('08:30:00', '09:30:00'),
        frame('08:00:00', '09:00:00'),
      ])
    ).toEqual([{ index: 0, previous: 1 }]);
  });

  it('compares only within one group and service', () => {
    expect(
      timeframeOverlaps([
        frame('08:00:00', '09:00:00'),
        frame('08:30:00', '09:30:00', 'OFFPEAK'),
      ])
    ).toEqual([]);
  });
});
