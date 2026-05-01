export type SignalName = 'cadence' | 'attendance' | 'sentiment' | 'retention';
export type Band = 'thriving' | 'healthy' | 'at_risk' | 'needs_intervention';
export type Priority = 'high' | 'medium';

export interface MemberRef {
  user_id: string;
  name: string;
}

export interface SignalResult {
  score: number;        // normalized 0..1
  weight: number;       // 0..1
  no_data?: boolean;
  details: Record<string, unknown>;
}

export interface SignalSet {
  cadence: SignalResult;
  attendance: SignalResult;
  sentiment: SignalResult;
  retention: SignalResult;
}

export interface Recommendation {
  signal: SignalName;
  priority: Priority;
  title: string;
  body: string;
  action: { type: string; [k: string]: unknown };
}

export interface HealthResponse {
  circle_id: string;
  circle_name: string;
  computed_at: string;     // ISO 8601
  window_days: number;
  score: number;           // 0..100
  band: Band;
  signals: SignalSet;
  recommendations: Recommendation[];
}

// Inputs to the scoring engine — what the queries layer must produce.
export interface CadenceInput {
  meetingsInWindow: number;
  expectedMeetings: number;
  lastMeetingDaysAgo: number | null;
}

export interface AttendanceInput {
  perMeetingRates: number[];                 // each rate is 0..1 (attended/active_members_now)
  lowAttendanceMembers: MemberRef[];          // members who attended 0 meetings in last 60 days
  avgAttendanceRate: number;                  // mean of perMeetingRates, or 0 if empty
}

export interface SentimentInput {
  perMeetingAvgRatings: number[];             // each rating is 1..5
  sampleSize: number;                         // total check-ins in window
  avgRating: number;                          // mean of perMeetingAvgRatings, or 0 if empty
}

export interface RetentionInput {
  activeNow: number;
  leftInWindow: number;
}

export interface ScoringInputs {
  cadence: CadenceInput;
  attendance: AttendanceInput;
  sentiment: SentimentInput;
  retention: RetentionInput;
}
