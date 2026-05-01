import { describe, it, expect } from 'vitest';
import { generateRecommendations } from '../src/domain/recommendations';
import type { SignalSet } from '../src/types';

function buildSignals(overrides: Partial<{
  cadence: number;
  attendance: number;
  sentiment: number;
  retention: number;
  sentimentNoData: boolean;
  lastMeetingDaysAgo: number;
  lowAttendanceMembers: { user_id: string; name: string }[];
  leftInWindow: number;
  avgRating: number;
}> = {}): SignalSet {
  return {
    cadence: {
      score: overrides.cadence ?? 1,
      weight: 0.30,
      details: { last_meeting_days_ago: overrides.lastMeetingDaysAgo ?? 10, meetings_in_window: 3, expected: 3 },
    },
    attendance: {
      score: overrides.attendance ?? 1,
      weight: 0.25,
      details: {
        avg_attendance_rate: 1,
        low_attendance_members: overrides.lowAttendanceMembers ?? [],
      },
    },
    sentiment: {
      score: overrides.sentiment ?? 1,
      weight: 0.25,
      no_data: overrides.sentimentNoData ?? false,
      details: { avg_rating: overrides.avgRating ?? 5, sample_size: 10 },
    },
    retention: {
      score: overrides.retention ?? 1,
      weight: 0.20,
      details: { active_members: 7, left_in_window: overrides.leftInWindow ?? 0 },
    },
  };
}

describe('generateRecommendations', () => {
  it('returns empty when all signals are healthy', () => {
    expect(generateRecommendations(buildSignals())).toEqual([]);
  });

  it('emits a cadence rec when cadence < 0.6', () => {
    const recs = generateRecommendations(buildSignals({ cadence: 0.3, lastMeetingDaysAgo: 47 }));
    expect(recs).toHaveLength(1);
    expect(recs[0]).toMatchObject({
      signal: 'cadence',
      priority: 'high',
      action: { type: 'schedule_meeting' },
    });
    expect(recs[0].body).toContain('47');
  });

  it('emits an attendance rec with member names in body', () => {
    const recs = generateRecommendations(buildSignals({
      attendance: 0.5,
      lowAttendanceMembers: [{ user_id: 'u_4', name: 'Maya' }],
    }));
    expect(recs).toHaveLength(1);
    expect(recs[0]).toMatchObject({
      signal: 'attendance',
      priority: 'medium',
      action: { type: 'draft_message', user_ids: ['u_4'] },
    });
    expect(recs[0].body).toContain('Maya');
  });

  it('emits a sentiment rec with avg rating in body and guide_ids in action', () => {
    const recs = generateRecommendations(buildSignals({ sentiment: 0.4, avgRating: 2.0 }));
    expect(recs).toHaveLength(1);
    expect(recs[0]).toMatchObject({
      signal: 'sentiment',
      priority: 'medium',
      action: { type: 'browse_guides' },
    });
    expect(recs[0].action.guide_ids).toBeInstanceOf(Array);
    expect((recs[0].action.guide_ids as string[]).length).toBeGreaterThan(0);
  });

  it('does NOT emit a sentiment rec when no_data is true', () => {
    const recs = generateRecommendations(buildSignals({ sentiment: 0.4, sentimentNoData: true }));
    expect(recs).toEqual([]);
  });

  it('emits a retention rec naming the number left', () => {
    const recs = generateRecommendations(buildSignals({ retention: 0.55, leftInWindow: 3 }));
    expect(recs).toHaveLength(1);
    expect(recs[0]).toMatchObject({
      signal: 'retention',
      priority: 'medium',
      action: { type: 'invite_members' },
    });
    expect(recs[0].body).toContain('3');
  });

  it('flips priority to high at score < 0.4', () => {
    const high = generateRecommendations(buildSignals({ cadence: 0.39, lastMeetingDaysAgo: 60 }));
    const med  = generateRecommendations(buildSignals({ cadence: 0.40, lastMeetingDaysAgo: 60 }));
    expect(high[0].priority).toBe('high');
    expect(med[0].priority).toBe('medium');
  });

  it('returns multiple recs when multiple signals are weak, sorted by priority', () => {
    const recs = generateRecommendations(buildSignals({
      cadence: 0.2,                                    // high
      attendance: 0.5,                                  // medium
      lowAttendanceMembers: [{ user_id: 'u_1', name: 'Alex' }],
    }));
    expect(recs).toHaveLength(2);
    expect(recs[0].priority).toBe('high');
    expect(recs[1].priority).toBe('medium');
  });
});
