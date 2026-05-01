import type { Recommendation, SignalSet, MemberRef, Priority } from '../types';

const THRESHOLD = 0.6;
const HIGH_THRESHOLD = 0.4;

const DISCUSSION_GUIDES = ['g_neg_skills', 'g_career_pivot', 'g_visibility'];

export function generateRecommendations(signals: SignalSet): Recommendation[] {
  const recs: Recommendation[] = [];

  if (signals.cadence.score < THRESHOLD) {
    const days = signals.cadence.details.last_meeting_days_ago as number | null;
    const daysText = days == null ? 'You have no recorded meetings yet' : `Your last meeting was ${days} days ago`;
    recs.push({
      signal: 'cadence',
      priority: priorityFor(signals.cadence.score),
      title: 'Schedule your next meeting',
      body: `${daysText}. Schedule your next meeting to keep momentum.`,
      action: { type: 'schedule_meeting' },
    });
  }

  if (signals.attendance.score < THRESHOLD) {
    const lowMembers = (signals.attendance.details.low_attendance_members as MemberRef[]) ?? [];
    const names = lowMembers.map(m => m.name).join(', ');
    const namesPart = lowMembers.length > 0
      ? ` ${pluralize(lowMembers.length, 'member')} ${lowMembers.length === 1 ? "hasn't" : "haven't"} attended in 60+ days: ${names}.`
      : '';
    recs.push({
      signal: 'attendance',
      priority: priorityFor(signals.attendance.score),
      title: lowMembers.length > 0
        ? `Re-engage ${lowMembers.length} ${pluralize(lowMembers.length, 'member')}`
        : 'Improve attendance',
      body: `Average attendance is dipping.${namesPart} A personal note from you tends to bring members back.`,
      action: { type: 'draft_message', user_ids: lowMembers.map(m => m.user_id) },
    });
  }

  if (signals.sentiment.score < THRESHOLD && !signals.sentiment.no_data) {
    const avg = signals.sentiment.details.avg_rating as number | null;
    const avgText = avg == null ? '' : ` Recent meetings averaged ${avg.toFixed(2)}/5.`;
    recs.push({
      signal: 'sentiment',
      priority: priorityFor(signals.sentiment.score),
      title: 'Try a new discussion guide',
      body: `${avgText} Based on your members' goals, here are three guides to try.`.trim(),
      action: { type: 'browse_guides', guide_ids: DISCUSSION_GUIDES },
    });
  }

  if (signals.retention.score < THRESHOLD) {
    const left = signals.retention.details.left_in_window as number;
    recs.push({
      signal: 'retention',
      priority: priorityFor(signals.retention.score),
      title: 'Open the Circle to new members',
      body: `You've lost ${left} ${pluralize(left, 'member')} in the last 90 days. Consider opening the Circle to new members.`,
      action: { type: 'invite_members' },
    });
  }

  return recs.sort((a, b) => priorityRank(a.priority) - priorityRank(b.priority));
}

function priorityFor(score: number): Priority {
  return score < HIGH_THRESHOLD ? 'high' : 'medium';
}

function priorityRank(p: Priority): number {
  return p === 'high' ? 0 : 1;
}

function pluralize(n: number, word: string): string {
  return n === 1 ? word : `${word}s`;
}
