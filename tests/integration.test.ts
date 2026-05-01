import { describe, it, expect, beforeEach } from 'vitest';
import { openDb, initSchema, type DB } from '../src/database';
import { buildApp } from '../src/server';
import type { FastifyInstance } from 'fastify';

let db: DB;
let app: FastifyInstance;

function isoDaysAgo(n: number): string {
  return new Date(Date.now() - n * 86_400_000).toISOString().slice(0, 19).replace('T', ' ');
}

function seedMinimal() {
  db.exec(`
    INSERT INTO users (id, name, email) VALUES
      ('u_a','Alex','a@example.com'),
      ('u_b','Bree','b@example.com'),
      ('u_c','Cleo','c@example.com');

    INSERT INTO circles (id, name, expected_cadence_days) VALUES
      ('c_test','Test Circle',30);

    INSERT INTO circle_memberships (id, circle_id, user_id, role, status, joined_at) VALUES
      ('mb_a','c_test','u_a','leader','active','${isoDaysAgo(200)}'),
      ('mb_b','c_test','u_b','member','active','${isoDaysAgo(180)}'),
      ('mb_c','c_test','u_c','member','active','${isoDaysAgo(150)}');

    INSERT INTO meetings (id, circle_id, scheduled_at, closed_at) VALUES
      ('m_open','c_test','${isoDaysAgo(2)}', NULL);
  `);
}

beforeEach(async () => {
  db = openDb(':memory:');
  initSchema(db);
  seedMinimal();
  app = await buildApp(db);
});

describe('GET /circles/:id/health', () => {
  it('404s for unknown circle', async () => {
    const res = await app.inject({ method: 'GET', url: '/circles/nope/health' });
    expect(res.statusCode).toBe(404);
  });

  it('returns a health payload for a known circle', async () => {
    const res = await app.inject({ method: 'GET', url: '/circles/c_test/health' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.circle_id).toBe('c_test');
    expect(body.score).toBeGreaterThanOrEqual(0);
    expect(body.score).toBeLessThanOrEqual(100);
    expect(body.signals.cadence).toBeDefined();
    expect(body.signals.attendance).toBeDefined();
    expect(body.signals.sentiment.no_data).toBe(true);
    expect(body.signals.retention).toBeDefined();
    expect(Array.isArray(body.recommendations)).toBe(true);
  });
});

describe('POST /meetings/:id/close', () => {
  it('404s on unknown meeting', async () => {
    const res = await app.inject({
      method: 'POST', url: '/meetings/nope/close',
      payload: { attendance: [], check_ins: [] },
    });
    expect(res.statusCode).toBe(404);
  });

  it('closes a meeting and returns the updated health', async () => {
    const res = await app.inject({
      method: 'POST', url: '/meetings/m_open/close',
      payload: {
        attendance: [
          { user_id: 'u_a', attended: true },
          { user_id: 'u_b', attended: true },
          { user_id: 'u_c', attended: false },
        ],
        check_ins: [
          { user_id: 'u_a', rating: 5, note: 'Great' },
          { user_id: 'u_b', rating: 4 },
        ],
      },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.attendance_recorded).toBe(3);
    expect(body.check_ins_recorded).toBe(2);
    expect(body.health.score).toBeGreaterThan(0);
    expect(body.health.signals.sentiment.no_data).toBe(false);
  });

  it('409s when closing an already-closed meeting', async () => {
    const first = await app.inject({
      method: 'POST', url: '/meetings/m_open/close',
      payload: { attendance: [{ user_id: 'u_a', attended: true }], check_ins: [] },
    });
    expect(first.statusCode).toBe(200);

    const second = await app.inject({
      method: 'POST', url: '/meetings/m_open/close',
      payload: { attendance: [{ user_id: 'u_a', attended: true }], check_ins: [] },
    });
    expect(second.statusCode).toBe(409);
  });

  it('422s when a check-in is for an absent user', async () => {
    const res = await app.inject({
      method: 'POST', url: '/meetings/m_open/close',
      payload: {
        attendance: [{ user_id: 'u_a', attended: false }],
        check_ins: [{ user_id: 'u_a', rating: 4 }],
      },
    });
    expect(res.statusCode).toBe(422);
  });

  it('422s when a user is not an active member of the circle', async () => {
    const res = await app.inject({
      method: 'POST', url: '/meetings/m_open/close',
      payload: {
        attendance: [{ user_id: 'u_unknown', attended: true }],
        check_ins: [],
      },
    });
    expect(res.statusCode).toBe(422);
  });
});
