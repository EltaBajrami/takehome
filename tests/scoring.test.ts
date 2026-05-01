import { describe, it, expect } from 'vitest';
import {
  scoreCadence,
  scoreAttendance,
  scoreSentiment,
  scoreRetention,
  composite,
  bandFor,
} from '../src/domain/scoring';

describe('scoreCadence', () => {
  it('is 1.0 when meetings hit the expected count', () => {
    const r = scoreCadence({ meetingsInWindow: 3, expectedMeetings: 3, lastMeetingDaysAgo: 10 });
    expect(r.score).toBe(1.0);
    expect(r.weight).toBe(0.30);
    expect(r.details).toMatchObject({ meetings_in_window: 3, expected: 3, last_meeting_days_ago: 10 });
  });

  it('caps at 1.0 even with extra meetings', () => {
    expect(scoreCadence({ meetingsInWindow: 6, expectedMeetings: 3, lastMeetingDaysAgo: 5 }).score).toBe(1.0);
  });

  it('is 0 when no meetings happened', () => {
    const r = scoreCadence({ meetingsInWindow: 0, expectedMeetings: 3, lastMeetingDaysAgo: null });
    expect(r.score).toBe(0);
  });

  it('is partial when below expected', () => {
    expect(scoreCadence({ meetingsInWindow: 2, expectedMeetings: 3, lastMeetingDaysAgo: 20 }).score).toBeCloseTo(2/3);
  });
});

describe('scoreAttendance', () => {
  it('averages per-meeting rates', () => {
    const r = scoreAttendance({ perMeetingRates: [0.8, 1.0, 0.6], lowAttendanceMembers: [], avgAttendanceRate: 0.8 });
    expect(r.score).toBeCloseTo(0.8);
    expect(r.weight).toBe(0.25);
  });

  it('is 0 when no meetings in window', () => {
    const r = scoreAttendance({ perMeetingRates: [], lowAttendanceMembers: [], avgAttendanceRate: 0 });
    expect(r.score).toBe(0);
  });

  it('exposes low-attendance members in details', () => {
    const r = scoreAttendance({
      perMeetingRates: [0.5],
      lowAttendanceMembers: [{ user_id: 'u_4', name: 'Maya' }],
      avgAttendanceRate: 0.5,
    });
    expect(r.details).toMatchObject({
      avg_attendance_rate: 0.5,
      low_attendance_members: [{ user_id: 'u_4', name: 'Maya' }],
    });
  });
});

describe('scoreSentiment', () => {
  it('normalizes a 5/5 mean to 1.0', () => {
    expect(scoreSentiment({ perMeetingAvgRatings: [5, 5], sampleSize: 10, avgRating: 5 }).score).toBe(1.0);
  });

  it('normalizes a 1/5 mean to 0.2', () => {
    expect(scoreSentiment({ perMeetingAvgRatings: [1], sampleSize: 3, avgRating: 1 }).score).toBeCloseTo(0.2);
  });

  it('returns neutral 0.6 with no_data flag when no check-ins', () => {
    const r = scoreSentiment({ perMeetingAvgRatings: [], sampleSize: 0, avgRating: 0 });
    expect(r.score).toBe(0.6);
    expect(r.no_data).toBe(true);
  });
});

describe('scoreRetention', () => {
  it('is 1.0 with no churn and quorum', () => {
    expect(scoreRetention({ activeNow: 7, leftInWindow: 0 }).score).toBe(1.0);
  });

  it('drops with churn', () => {
    expect(scoreRetention({ activeNow: 5, leftInWindow: 5 }).score).toBeCloseTo(0.5);
  });

  it('caps at 0.5 below quorum (active_now < 3)', () => {
    expect(scoreRetention({ activeNow: 2, leftInWindow: 0 }).score).toBe(0.5);
  });

  it('is 0 when active_now == 0', () => {
    expect(scoreRetention({ activeNow: 0, leftInWindow: 0 }).score).toBe(0);
  });
});

describe('composite + bandFor', () => {
  function trivialSignals(scores: { c: number; a: number; s: number; r: number }) {
    return {
      cadence:    { score: scores.c, weight: 0.30, details: {} },
      attendance: { score: scores.a, weight: 0.25, details: {} },
      sentiment:  { score: scores.s, weight: 0.25, details: {} },
      retention:  { score: scores.r, weight: 0.20, details: {} },
    };
  }

  it('weights signals correctly', () => {
    const s = composite(trivialSignals({ c: 1, a: 1, s: 1, r: 1 }));
    expect(s.score).toBe(100);
  });

  it('returns 0 when all signals are 0', () => {
    expect(composite(trivialSignals({ c: 0, a: 0, s: 0, r: 0 })).score).toBe(0);
  });

  it('rounds to integer', () => {
    const s = composite(trivialSignals({ c: 0.85, a: 0.62, s: 0.55, r: 0.70 }));
    // 0.30*0.85 + 0.25*0.62 + 0.25*0.55 + 0.20*0.70 = 0.255 + 0.155 + 0.1375 + 0.14 = 0.6875 → 69
    expect(s.score).toBe(69);
  });

  it('maps scores to bands at the boundaries', () => {
    expect(bandFor(80)).toBe('thriving');
    expect(bandFor(79)).toBe('healthy');
    expect(bandFor(60)).toBe('healthy');
    expect(bandFor(59)).toBe('at_risk');
    expect(bandFor(40)).toBe('at_risk');
    expect(bandFor(39)).toBe('needs_intervention');
    expect(bandFor(0)).toBe('needs_intervention');
  });
});
