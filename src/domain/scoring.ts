import type {
  CadenceInput,
  AttendanceInput,
  SentimentInput,
  RetentionInput,
  SignalResult,
  SignalSet,
  Band,
} from '../types';

export const WEIGHTS = {
  cadence: 0.30,
  attendance: 0.25,
  sentiment: 0.25,
  retention: 0.20,
} as const;

export function scoreCadence(input: CadenceInput): SignalResult {
  const score =
    input.expectedMeetings <= 0
      ? 0
      : Math.min(1, input.meetingsInWindow / input.expectedMeetings);
  return {
    score,
    weight: WEIGHTS.cadence,
    details: {
      meetings_in_window: input.meetingsInWindow,
      expected: input.expectedMeetings,
      last_meeting_days_ago: input.lastMeetingDaysAgo,
    },
  };
}

export function scoreAttendance(input: AttendanceInput): SignalResult {
  const score =
    input.perMeetingRates.length === 0
      ? 0
      : input.perMeetingRates.reduce((a, b) => a + b, 0) / input.perMeetingRates.length;
  return {
    score,
    weight: WEIGHTS.attendance,
    details: {
      avg_attendance_rate: round2(input.avgAttendanceRate),
      low_attendance_members: input.lowAttendanceMembers,
    },
  };
}

export function scoreSentiment(input: SentimentInput): SignalResult {
  if (input.perMeetingAvgRatings.length === 0) {
    return {
      score: 0.6,
      weight: WEIGHTS.sentiment,
      no_data: true,
      details: { avg_rating: null, sample_size: 0 },
    };
  }
  const meanRating =
    input.perMeetingAvgRatings.reduce((a, b) => a + b, 0) / input.perMeetingAvgRatings.length;
  return {
    score: meanRating / 5,
    weight: WEIGHTS.sentiment,
    no_data: false,
    details: { avg_rating: round2(meanRating), sample_size: input.sampleSize },
  };
}

export function scoreRetention(input: RetentionInput): SignalResult {
  const { activeNow, leftInWindow } = input;
  let score: number;
  if (activeNow === 0) {
    score = 0;
  } else {
    const total = activeNow + leftInWindow;
    score = total === 0 ? 1 : activeNow / total;
    if (activeNow < 3) score = Math.min(score, 0.5);
  }
  return {
    score,
    weight: WEIGHTS.retention,
    details: { active_members: activeNow, left_in_window: leftInWindow },
  };
}

export function composite(signals: SignalSet): { score: number; band: Band } {
  const raw =
    signals.cadence.score    * signals.cadence.weight +
    signals.attendance.score * signals.attendance.weight +
    signals.sentiment.score  * signals.sentiment.weight +
    signals.retention.score  * signals.retention.weight;
  const score = Math.round(raw * 100);
  return { score, band: bandFor(score) };
}

export function bandFor(score: number): Band {
  if (score >= 80) return 'thriving';
  if (score >= 60) return 'healthy';
  if (score >= 40) return 'at_risk';
  return 'needs_intervention';
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
