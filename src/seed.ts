import { openDb, initSchema, type DB } from './database';
import { unlinkSync, existsSync } from 'node:fs';

const DB_PATH = 'circle-health.db';

interface SeedUser { id: string; name: string; email: string; }
interface SeedMembership { circle_id: string; user_id: string; role: 'leader' | 'member'; status: 'active' | 'left'; joinedDaysAgo: number; leftDaysAgo?: number; }
interface SeedMeeting { id: string; circle_id: string; daysAgo: number; closed: boolean; }
interface SeedAttendance { meeting_id: string; user_id: string; attended: boolean; }
interface SeedCheckIn { meeting_id: string; user_id: string; rating: number; note?: string; }

const users: SeedUser[] = [
  // Thriving Founders members
  { id: 'u_aria',  name: 'Aria Chen',     email: 'aria@example.com' },
  { id: 'u_zara',  name: 'Zara Okafor',   email: 'zara@example.com' },
  { id: 'u_nia',   name: 'Nia Patel',     email: 'nia@example.com' },
  { id: 'u_mei',   name: 'Mei Tanaka',    email: 'mei@example.com' },
  { id: 'u_isla',  name: 'Isla Reyes',    email: 'isla@example.com' },
  // Healthy PM Leaders members
  { id: 'u_jen',   name: 'Jenna Park',    email: 'jenna@example.com' },
  { id: 'u_lia',   name: 'Lia Brennan',   email: 'lia@example.com' },
  { id: 'u_sof',   name: 'Sofia Russo',   email: 'sofia@example.com' },
  { id: 'u_riv',   name: 'Riva Cohen',    email: 'riva@example.com' },
  { id: 'u_amy',   name: 'Amy Sullivan',  email: 'amy@example.com' },
  { id: 'u_kim',   name: 'Kim Adeyemi',   email: 'kim@example.com' },          // will be marked left
  // Struggling Career Pivots members
  { id: 'u_dana',  name: 'Dana Park',     email: 'dana@example.com' },
  { id: 'u_priya', name: 'Priya Singh',   email: 'priya@example.com' },
  { id: 'u_maya',  name: 'Maya Russo',    email: 'maya@example.com' },          // low-attendance
  { id: 'u_lin',   name: 'Lin Vasquez',   email: 'lin@example.com' },
  { id: 'u_ash',   name: 'Ashley Cole',   email: 'ash@example.com' },          // left recently
  { id: 'u_dre',   name: 'Drew Halverson', email: 'drew@example.com' },         // left recently
];

const memberships: SeedMembership[] = [
  // Thriving Founders (c_thriv): all active, joined ~9 months ago
  { circle_id: 'c_thriv', user_id: 'u_aria', role: 'leader', status: 'active', joinedDaysAgo: 280 },
  { circle_id: 'c_thriv', user_id: 'u_zara', role: 'member', status: 'active', joinedDaysAgo: 270 },
  { circle_id: 'c_thriv', user_id: 'u_nia',  role: 'member', status: 'active', joinedDaysAgo: 270 },
  { circle_id: 'c_thriv', user_id: 'u_mei',  role: 'member', status: 'active', joinedDaysAgo: 200 },
  { circle_id: 'c_thriv', user_id: 'u_isla', role: 'member', status: 'active', joinedDaysAgo: 170 },

  // Healthy PM Leaders (c_pm): 5 active + 1 left in window
  { circle_id: 'c_pm', user_id: 'u_jen', role: 'leader', status: 'active', joinedDaysAgo: 300 },
  { circle_id: 'c_pm', user_id: 'u_lia', role: 'member', status: 'active', joinedDaysAgo: 280 },
  { circle_id: 'c_pm', user_id: 'u_sof', role: 'member', status: 'active', joinedDaysAgo: 250 },
  { circle_id: 'c_pm', user_id: 'u_riv', role: 'member', status: 'active', joinedDaysAgo: 200 },
  { circle_id: 'c_pm', user_id: 'u_amy', role: 'member', status: 'active', joinedDaysAgo: 180 },
  { circle_id: 'c_pm', user_id: 'u_kim', role: 'member', status: 'left',   joinedDaysAgo: 220, leftDaysAgo: 30 },

  // Struggling Career Pivots (c_pivot): 4 active (1 of which barely shows up) + 2 left in window
  { circle_id: 'c_pivot', user_id: 'u_dana',  role: 'leader', status: 'active', joinedDaysAgo: 250 },
  { circle_id: 'c_pivot', user_id: 'u_priya', role: 'member', status: 'active', joinedDaysAgo: 200 },
  { circle_id: 'c_pivot', user_id: 'u_maya',  role: 'member', status: 'active', joinedDaysAgo: 180 }, // ghost
  { circle_id: 'c_pivot', user_id: 'u_lin',   role: 'member', status: 'active', joinedDaysAgo: 150 },
  { circle_id: 'c_pivot', user_id: 'u_ash',   role: 'member', status: 'left',   joinedDaysAgo: 220, leftDaysAgo: 45 },
  { circle_id: 'c_pivot', user_id: 'u_dre',   role: 'member', status: 'left',   joinedDaysAgo: 200, leftDaysAgo: 70 },
];

const meetings: SeedMeeting[] = [
  // Thriving Founders: 3 closed meetings in window, monthly cadence
  { id: 'm_thriv_1', circle_id: 'c_thriv', daysAgo: 80, closed: true },
  { id: 'm_thriv_2', circle_id: 'c_thriv', daysAgo: 50, closed: true },
  { id: 'm_thriv_3', circle_id: 'c_thriv', daysAgo: 18, closed: true },

  // Healthy PM Leaders: 3 closed in window
  { id: 'm_pm_1', circle_id: 'c_pm', daysAgo: 75, closed: true },
  { id: 'm_pm_2', circle_id: 'c_pm', daysAgo: 45, closed: true },
  { id: 'm_pm_3', circle_id: 'c_pm', daysAgo: 12, closed: true },

  // Struggling: 1 closed in window + 1 OPEN (for the close demo)
  { id: 'm_pivot_1',    circle_id: 'c_pivot', daysAgo: 70, closed: true },
  { id: 'm_pivot_open', circle_id: 'c_pivot', daysAgo: 1,  closed: false },
];

const attendance: SeedAttendance[] = [
  // Thriving: 100% attendance across 3 meetings
  ...meetingsAttendance('m_thriv_1', ['u_aria','u_zara','u_nia','u_mei','u_isla'], []),
  ...meetingsAttendance('m_thriv_2', ['u_aria','u_zara','u_nia','u_mei','u_isla'], []),
  ...meetingsAttendance('m_thriv_3', ['u_aria','u_zara','u_nia','u_mei'], ['u_isla']),

  // Healthy PM: ~75% attendance
  ...meetingsAttendance('m_pm_1', ['u_jen','u_lia','u_sof','u_riv'], ['u_amy']),
  ...meetingsAttendance('m_pm_2', ['u_jen','u_lia','u_riv','u_amy'], ['u_sof']),
  ...meetingsAttendance('m_pm_3', ['u_jen','u_lia','u_sof','u_amy'], ['u_riv']),

  // Struggling: 50% attendance, Maya never attends
  ...meetingsAttendance('m_pivot_1', ['u_dana','u_priya'], ['u_maya','u_lin']),
];

const check_ins: SeedCheckIn[] = [
  // Thriving: high ratings
  { meeting_id: 'm_thriv_1', user_id: 'u_aria', rating: 5, note: 'Loved the conversation' },
  { meeting_id: 'm_thriv_1', user_id: 'u_zara', rating: 5 },
  { meeting_id: 'm_thriv_1', user_id: 'u_mei',  rating: 4 },
  { meeting_id: 'm_thriv_2', user_id: 'u_aria', rating: 5 },
  { meeting_id: 'm_thriv_2', user_id: 'u_nia',  rating: 5 },
  { meeting_id: 'm_thriv_2', user_id: 'u_isla', rating: 4 },
  { meeting_id: 'm_thriv_3', user_id: 'u_aria', rating: 5 },
  { meeting_id: 'm_thriv_3', user_id: 'u_zara', rating: 4 },

  // Healthy PM: low-2.x — sentiment dips under 0.6 → triggers a "try a new discussion guide" rec
  { meeting_id: 'm_pm_1', user_id: 'u_jen', rating: 3 },
  { meeting_id: 'm_pm_1', user_id: 'u_lia', rating: 2 },
  { meeting_id: 'm_pm_2', user_id: 'u_jen', rating: 2, note: 'Felt rushed' },
  { meeting_id: 'm_pm_2', user_id: 'u_amy', rating: 3 },
  { meeting_id: 'm_pm_3', user_id: 'u_jen', rating: 3 },
  { meeting_id: 'm_pm_3', user_id: 'u_sof', rating: 2 },

  // Struggling: low — pushes sentiment under 0.4 (high-priority rec)
  { meeting_id: 'm_pivot_1', user_id: 'u_dana',  rating: 1, note: 'Half the group missing' },
  { meeting_id: 'm_pivot_1', user_id: 'u_priya', rating: 2 },
];

const circles = [
  { id: 'c_thriv', name: 'Thriving Founders', description: 'Founder-stage women in tech.', expected_cadence_days: 30 },
  { id: 'c_pm',    name: 'PM Leaders SF',     description: 'Senior PMs in the Bay Area.', expected_cadence_days: 30 },
  { id: 'c_pivot', name: 'Career Pivots',     description: 'Mid-career switchers.',        expected_cadence_days: 30 },
];

function meetingsAttendance(meetingId: string, attended: string[], absent: string[]): SeedAttendance[] {
  return [
    ...attended.map(u => ({ meeting_id: meetingId, user_id: u, attended: true })),
    ...absent.map(u  => ({ meeting_id: meetingId, user_id: u, attended: false })),
  ];
}

function isoDaysAgo(n: number): string {
  return new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 19).replace('T', ' ');
}

function run(db: DB): void {
  const tx = db.transaction(() => {
    // Wipe in dependency order.
    db.exec(`
      DELETE FROM meeting_check_ins;
      DELETE FROM meeting_attendance;
      DELETE FROM meetings;
      DELETE FROM circle_memberships;
      DELETE FROM circles;
      DELETE FROM users;
    `);

    const insertUser = db.prepare('INSERT INTO users (id, name, email) VALUES (?, ?, ?)');
    for (const u of users) insertUser.run(u.id, u.name, u.email);

    const insertCircle = db.prepare('INSERT INTO circles (id, name, description, expected_cadence_days) VALUES (?, ?, ?, ?)');
    for (const c of circles) insertCircle.run(c.id, c.name, c.description, c.expected_cadence_days);

    const insertMember = db.prepare(`
      INSERT INTO circle_memberships (id, circle_id, user_id, role, status, joined_at, left_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    for (const m of memberships) {
      const id = `mb_${m.circle_id}_${m.user_id}`;
      insertMember.run(
        id,
        m.circle_id,
        m.user_id,
        m.role,
        m.status,
        isoDaysAgo(m.joinedDaysAgo),
        m.leftDaysAgo != null ? isoDaysAgo(m.leftDaysAgo) : null
      );
    }

    const insertMeeting = db.prepare(`
      INSERT INTO meetings (id, circle_id, scheduled_at, closed_at)
      VALUES (?, ?, ?, ?)
    `);
    for (const m of meetings) {
      insertMeeting.run(
        m.id,
        m.circle_id,
        isoDaysAgo(m.daysAgo),
        m.closed ? isoDaysAgo(m.daysAgo) : null
      );
    }

    const insertAttendance = db.prepare(`
      INSERT INTO meeting_attendance (id, meeting_id, user_id, attended)
      VALUES (?, ?, ?, ?)
    `);
    for (const a of attendance) {
      insertAttendance.run(`att_${a.meeting_id}_${a.user_id}`, a.meeting_id, a.user_id, a.attended ? 1 : 0);
    }

    const insertCheckIn = db.prepare(`
      INSERT INTO meeting_check_ins (id, meeting_id, user_id, rating, note)
      VALUES (?, ?, ?, ?, ?)
    `);
    for (const c of check_ins) {
      insertCheckIn.run(`ci_${c.meeting_id}_${c.user_id}`, c.meeting_id, c.user_id, c.rating, c.note ?? null);
    }
  });

  tx();
  console.log('Seeded:', users.length, 'users,', circles.length, 'circles,', meetings.length, 'meetings.');
  console.log('Try:  curl http://localhost:3000/circles/c_thriv/health');
  console.log('      curl http://localhost:3000/circles/c_pm/health');
  console.log('      curl http://localhost:3000/circles/c_pivot/health');
  console.log('Open meeting to close:  m_pivot_open');
}

const isMain = import.meta.url === `file://${process.argv[1]}`;
if (isMain) {
  if (existsSync(DB_PATH)) unlinkSync(DB_PATH);
  const db = openDb(DB_PATH);
  initSchema(db);
  run(db);
}
