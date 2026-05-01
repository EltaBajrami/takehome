# LeanIn.org — Circle Health Score API

A leader-facing backend that scores how a Lean In Circle is doing (cadence, attendance, sentiment, retention) and returns prescriptive recommendations.

> Submission for the Lean In takehome. Built in ~3 hours.

## Quick start

**Fresh clone:** `node_modules/` is not in git (it is gitignored). Run **`npm install`** once after cloning so dependencies and TypeScript types are available for the editor, `npm run typecheck`, tests, and the dev server.

**Requires Node 20+.**

```bash
npm install      # installs deps; better-sqlite3 builds a native binding (~30s the first time)
npm run seed     # creates circle-health.db with three demo Circles
npm run dev      # starts the server at http://localhost:3000
```

You'll see a Fastify log line like `Server listening at http://0.0.0.0:3000` once it's up. Leave it running; open a second terminal for the curls below.

### Try the demo

```bash (Second terminal)
# A thriving Circle (score 96, no recommendations)
curl -s http://localhost:3000/circles/c_thriv/health | jq

# A healthy Circle slipping on sentiment (score 79, one medium-priority rec)
curl -s http://localhost:3000/circles/c_pm/health | jq

# An at-risk Circle with multiple recommendations including high-priority ones
curl -s http://localhost:3000/circles/c_pivot/health | jq

# Close out the open meeting and watch the score update
curl -s -X POST http://localhost:3000/meetings/m_pivot_open/close \
  -H 'content-type: application/json' \
  -d '{
    "attendance": [
      {"user_id":"u_dana","attended":true},
      {"user_id":"u_priya","attended":true},
      {"user_id":"u_lin","attended":true},
      {"user_id":"u_maya","attended":false}
    ],
    "check_ins": [
      {"user_id":"u_dana","rating":4,"note":"Real progress"},
      {"user_id":"u_priya","rating":4}
    ]
  }' | jq
```

## Tests

```bash
npm test
```

Includes unit + integration tests for scoring, recommendations, and API behavior.

## Repo Structure

- `src/server.ts` — Fastify app
- `src/routes/` — `GET /circles/:id/health`, `POST /meetings/:id/close`
- `src/domain/scoring.ts` — pure functions: per-signal scores + composite
- `src/domain/recommendations.ts` — pure functions: rule-based generator
- `src/queries.ts` — focused SQL queries against SQLite
- `db/schema.sql` — 6 tables, 4 indexes; portable Postgres-compatible SQL
- `tests/` — vitest unit + integration tests
- `docs/design-doc.md` — 1-2 page reviewer summary (what built, tradeoffs, at-scale)


## Tools I used

- **Claude (Opus 4.7 + Sonnet 4.6 via Claude Code)** — Opus drove the high-level work: feature brainstorming, signal/weight design, scope tradeoffs, and drafting the reviewer-facing design doc at `docs/design-doc.md`. Sonnet handled per-task implementation as fresh subagents (one per task in a TDD loop, with spec-compliance and code-quality reviews between tasks).
- **TypeScript + Fastify + better-sqlite3** — for the implementation. Picked these over Prisma/Postgres deliberately: at this scope, raw SQL in a `schema.sql` file reads better in a design doc and ships with zero extra setup for the reviewer.
- **Vitest** — for the unit and integration tests.

**How I used AI:**

- **Pushed back on the AI's initial stack proposal** (Prisma + Postgres, then Supabase). Rejected Supabase specifically because it tempts you to use auto-generated APIs and skip writing real backend — that would have hollowed out the assignment. Landed on Fastify + better-sqlite3 + raw SQL: minimal setup friction for the reviewer, schema still portable to Postgres.
- **Caught a self-contradiction in the AI-drafted spec during review** — the example response showed sentiment scored 0.55 with priority labeled "high" when the rule is `high < 0.4`. Fixed before any code was written.
- **Re-tuned the seed when the demo numbers didn't tell the story.** First seed produced a "healthy" PM Circle scoring 84 (thriving band) instead of the intended 60s-70s. Lowered check-in ratings until the spread landed at 96 / 79 / 43 across three distinct bands — better demo, same code.
- **Kept all commits manual** Reviewed and committed code manually to ensure correctness

## Notes for reviewers

**Why this feature.** Lean In Circles often lose momentum without clear signals. This API gives leaders a simple health score and concrete actions to keep their Circle active.


**What I'd do next if I had more time**
1. **Score caching** — denormalize `latest_score` onto the `circles` row, invalidate on meeting-close. The single biggest win at scale.
2. **Time-decay within the 90-day window** — a meeting 89 days ago shouldn't count the same as one 5 days ago.
3. **Real discussion-guide retrieval** — wire the sentiment recommendation to a guides table keyed by member goals, not the hardcoded set.
4. **Auth + leader-role check** 

See docs/design-doc.md for full design, tradeoffs, and scaling considerations.
