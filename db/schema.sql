-- Schema for Circle Health Score API.
-- See docs/design-doc.md ("Schema (and why)") for rationale.

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS circles (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  expected_cadence_days INTEGER NOT NULL DEFAULT 30,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS circle_memberships (
  id TEXT PRIMARY KEY,
  circle_id TEXT NOT NULL REFERENCES circles(id),
  user_id   TEXT NOT NULL REFERENCES users(id),
  role      TEXT NOT NULL CHECK (role IN ('leader','member')),
  status    TEXT NOT NULL CHECK (status IN ('active','inactive','left')),
  joined_at TEXT NOT NULL DEFAULT (datetime('now')),
  left_at   TEXT,
  UNIQUE (circle_id, user_id)
);

CREATE TABLE IF NOT EXISTS meetings (
  id TEXT PRIMARY KEY,
  circle_id    TEXT NOT NULL REFERENCES circles(id),
  scheduled_at TEXT NOT NULL,
  closed_at    TEXT,
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS meeting_attendance (
  id TEXT PRIMARY KEY,
  meeting_id TEXT NOT NULL REFERENCES meetings(id),
  user_id    TEXT NOT NULL REFERENCES users(id),
  attended   INTEGER NOT NULL CHECK (attended IN (0,1)),
  UNIQUE (meeting_id, user_id)
);

CREATE TABLE IF NOT EXISTS meeting_check_ins (
  id TEXT PRIMARY KEY,
  meeting_id TEXT NOT NULL REFERENCES meetings(id),
  user_id    TEXT NOT NULL REFERENCES users(id),
  rating     INTEGER CHECK (rating BETWEEN 1 AND 5),
  note       TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (meeting_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_meetings_circle_closed ON meetings(circle_id, closed_at DESC);
CREATE INDEX IF NOT EXISTS idx_memberships_circle_status ON circle_memberships(circle_id, status);
CREATE INDEX IF NOT EXISTS idx_attendance_meeting ON meeting_attendance(meeting_id);
CREATE INDEX IF NOT EXISTS idx_check_ins_meeting ON meeting_check_ins(meeting_id);
