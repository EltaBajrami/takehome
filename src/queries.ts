import type { DB } from './database';
import type { ScoringInputs, MemberRef } from './types';

export const WINDOW_DAYS = 90;
export const LOW_ATTENDANCE_DAYS = 60;

export interface CircleRow {
  id: string;
  name: string;
  expected_cadence_days: number;
}

export interface MeetingRow {
  id: string;
  circle_id: string;
  scheduled_at: string;
  closed_at: string | null;
}

export function getCircle(db: DB, id: string): CircleRow | undefined {
  return db
    .prepare('SELECT id, name, expected_cadence_days FROM circles WHERE id = ?')
    .get(id) as CircleRow | undefined;
}

export function getMeeting(db: DB, id: string): MeetingRow | undefined {
  return db
    .prepare('SELECT id, circle_id, scheduled_at, closed_at FROM meetings WHERE id = ?')
    .get(id) as MeetingRow | undefined;
}

export function countActiveMembers(db: DB, circleId: string): number {
  const row = db
    .prepare("SELECT COUNT(*) AS n FROM circle_memberships WHERE circle_id = ? AND status = 'active'")
    .get(circleId) as { n: number };
  return row.n;
}

export function countLeftInWindow(db: DB, circleId: string): number {
  const row = db
    .prepare(
      `SELECT COUNT(*) AS n FROM circle_memberships
       WHERE circle_id = ? AND status = 'left'
         AND left_at IS NOT NULL
         AND left_at >= datetime('now', '-${WINDOW_DAYS} days')`
    )
    .get(circleId) as { n: number };
  return row.n;
}

export function listClosedMeetingsInWindow(db: DB, circleId: string): MeetingRow[] {
  return db
    .prepare(
      `SELECT id, circle_id, scheduled_at, closed_at FROM meetings
       WHERE circle_id = ? AND closed_at IS NOT NULL
         AND closed_at >= datetime('now', '-${WINDOW_DAYS} days')
       ORDER BY closed_at DESC`
    )
    .all(circleId) as MeetingRow[];
}

export function getLastClosedMeetingDaysAgo(db: DB, circleId: string): number | null {
  const row = db
    .prepare(
      `SELECT CAST(julianday('now') - julianday(MAX(closed_at)) AS INTEGER) AS days
       FROM meetings WHERE circle_id = ? AND closed_at IS NOT NULL`
    )
    .get(circleId) as { days: number | null };
  return row?.days ?? null;
}

export function countAttendedForMeeting(db: DB, meetingId: string): number {
  const row = db
    .prepare('SELECT COUNT(*) AS n FROM meeting_attendance WHERE meeting_id = ? AND attended = 1')
    .get(meetingId) as { n: number };
  return row.n;
}

export function getMeetingCheckInStats(db: DB, meetingId: string): { avg_rating: number | null; sample_size: number } {
  const row = db
    .prepare(
      `SELECT AVG(rating) AS avg_rating, COUNT(rating) AS sample_size
       FROM meeting_check_ins WHERE meeting_id = ? AND rating IS NOT NULL`
    )
    .get(meetingId) as { avg_rating: number | null; sample_size: number };
  return row;
}

export function getLowAttendanceMembers(db: DB, circleId: string): MemberRef[] {
  // Active members who attended 0 closed meetings in the LOW_ATTENDANCE_DAYS window.
  return db
    .prepare(
      `SELECT u.id AS user_id, u.name AS name
       FROM circle_memberships m
       JOIN users u ON u.id = m.user_id
       WHERE m.circle_id = ? AND m.status = 'active'
         AND NOT EXISTS (
           SELECT 1 FROM meeting_attendance ma
           JOIN meetings mt ON mt.id = ma.meeting_id
           WHERE ma.user_id = m.user_id
             AND mt.circle_id = m.circle_id
             AND mt.closed_at IS NOT NULL
             AND mt.closed_at >= datetime('now', '-${LOW_ATTENDANCE_DAYS} days')
             AND ma.attended = 1
         )
       ORDER BY u.name`
    )
    .all(circleId) as MemberRef[];
}

export function getActiveMemberIds(db: DB, circleId: string): Set<string> {
  const rows = db
    .prepare("SELECT user_id FROM circle_memberships WHERE circle_id = ? AND status = 'active'")
    .all(circleId) as { user_id: string }[];
  return new Set(rows.map(r => r.user_id));
}

/**
 * Aggregates everything the scoring engine needs in one go.
 * Returns null if the circle does not exist.
 */
export function buildScoringInputs(db: DB, circleId: string): ScoringInputs | null {
  const circle = getCircle(db, circleId);
  if (!circle) return null;

  const activeNow = countActiveMembers(db, circleId);
  const leftInWindow = countLeftInWindow(db, circleId);
  const meetings = listClosedMeetingsInWindow(db, circleId);

  const perMeetingRates: number[] = [];
  const perMeetingAvgRatings: number[] = [];
  let totalSampleSize = 0;

  for (const meeting of meetings) {
    const attendedCount = countAttendedForMeeting(db, meeting.id);
    const rate = activeNow === 0 ? 0 : attendedCount / activeNow;
    perMeetingRates.push(Math.min(1, rate));

    const stats = getMeetingCheckInStats(db, meeting.id);
    if (stats.avg_rating != null && stats.sample_size > 0) {
      perMeetingAvgRatings.push(stats.avg_rating);
      totalSampleSize += stats.sample_size;
    }
  }

  const avgAttendanceRate = perMeetingRates.length === 0
    ? 0
    : perMeetingRates.reduce((a, b) => a + b, 0) / perMeetingRates.length;

  const avgRating = perMeetingAvgRatings.length === 0
    ? 0
    : perMeetingAvgRatings.reduce((a, b) => a + b, 0) / perMeetingAvgRatings.length;

  const expectedMeetings = Math.max(1, Math.round(WINDOW_DAYS / circle.expected_cadence_days));

  return {
    cadence: {
      meetingsInWindow: meetings.length,
      expectedMeetings,
      lastMeetingDaysAgo: getLastClosedMeetingDaysAgo(db, circleId),
    },
    attendance: {
      perMeetingRates,
      lowAttendanceMembers: getLowAttendanceMembers(db, circleId),
      avgAttendanceRate,
    },
    sentiment: {
      perMeetingAvgRatings,
      sampleSize: totalSampleSize,
      avgRating,
    },
    retention: {
      activeNow,
      leftInWindow,
    },
  };
}

/**
 * Atomically close a meeting: set closed_at, upsert attendance and check-ins.
 * Throws if validation fails. Caller wraps in a try/catch and maps to HTTP errors.
 */
export interface CloseMeetingPayload {
  attendance: { user_id: string; attended: boolean }[];
  check_ins: { user_id: string; rating: number; note?: string }[];
}

export class CloseValidationError extends Error {
  constructor(public reason: string) { super(reason); }
}

export function closeMeetingTx(db: DB, meetingId: string, payload: CloseMeetingPayload): void {
  const tx = db.transaction(() => {
    const meeting = getMeeting(db, meetingId);
    if (!meeting) throw new CloseValidationError('meeting_not_found');
    if (meeting.closed_at) throw new CloseValidationError('already_closed');

    // Validate uniqueness inside payload.
    const attendanceUserIds = new Set<string>();
    for (const a of payload.attendance) {
      if (attendanceUserIds.has(a.user_id)) {
        throw new CloseValidationError(`duplicate attendance entry for ${a.user_id}`);
      }
      attendanceUserIds.add(a.user_id);
    }
    const checkInUserIds = new Set<string>();
    for (const c of payload.check_ins) {
      if (checkInUserIds.has(c.user_id)) {
        throw new CloseValidationError(`duplicate check_in entry for ${c.user_id}`);
      }
      checkInUserIds.add(c.user_id);
      if (!Number.isInteger(c.rating) || c.rating < 1 || c.rating > 5) {
        throw new CloseValidationError(`rating for ${c.user_id} must be integer 1..5`);
      }
    }

    // Validate all user_ids are active members of the meeting's circle.
    const activeIds = getActiveMemberIds(db, meeting.circle_id);
    for (const uid of [...attendanceUserIds, ...checkInUserIds]) {
      if (!activeIds.has(uid)) {
        throw new CloseValidationError(`${uid} is not an active member of this circle`);
      }
    }

    // Validate check-ins are only for users marked attended:true.
    const attendedSet = new Set(payload.attendance.filter(a => a.attended).map(a => a.user_id));
    for (const c of payload.check_ins) {
      if (!attendedSet.has(c.user_id)) {
        throw new CloseValidationError(`check-in for ${c.user_id} who is not attending`);
      }
    }

    // Set closed_at.
    db.prepare("UPDATE meetings SET closed_at = datetime('now') WHERE id = ?").run(meetingId);

    // Upsert attendance.
    const upsertAttendance = db.prepare(`
      INSERT INTO meeting_attendance (id, meeting_id, user_id, attended)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(meeting_id, user_id) DO UPDATE SET attended = excluded.attended
    `);
    for (const a of payload.attendance) {
      upsertAttendance.run(`att_${meetingId}_${a.user_id}`, meetingId, a.user_id, a.attended ? 1 : 0);
    }

    // Upsert check-ins.
    const upsertCheckIn = db.prepare(`
      INSERT INTO meeting_check_ins (id, meeting_id, user_id, rating, note)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(meeting_id, user_id) DO UPDATE SET rating = excluded.rating, note = excluded.note
    `);
    for (const c of payload.check_ins) {
      upsertCheckIn.run(`ci_${meetingId}_${c.user_id}`, meetingId, c.user_id, c.rating, c.note ?? null);
    }
  });

  tx();
}
