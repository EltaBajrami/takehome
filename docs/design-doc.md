# Circle Health Score — Technical Design Doc

**One sentence:** A leader-facing API that evaluates a Lean In Circle's performance in terms of cadence, attendance, sentiment, and retention and provides suggestions the leader can act on this week.

## Why this is worth building

Lean In has many Circles across 183 countries. Many fade in silence in between meetings; neither the leader nor Lean In receive a signal until the Circle is essentially inactive/ dead. The simplest solution to maintain Circles without increasing Lean In's central support staff linearly is to implement a health score with prescriptive advice.

The product story I designed for: *a leader opens the app on Sunday night, sees their Circle's score, sees that sentiment is dipping and one member has been absent for 60 days, and takes one of two suggested actions before the next meeting.*

## What I built

Two endpoints:

- **`GET /circles/:id/health`** — composite 0-100 score, per-signal breakdown, prescriptive recommendations.
- **`POST /meetings/:id/close`** — Closes a meeting, logs attendance and check-ins, and returns updated health metrics in the same response for instant feedback.

Six SQLite tables, a pure-function scoring engine, a rule-based recommendation generator, vitest unit + integration tests. Runs locally with `npm install && npm run seed && npm run dev`.

### Database Schema (and why)

| Table | What it holds | Notable design choice |
|---|---|---|
| `users` | identity | – |
| `circles` | name, `expected_cadence_days` | per-Circle cadence so biweekly/monthly/quarterly all work |
| `circle_memberships` | role, status, joined_at, **left_at** | soft-delete via status + left_at, NOT DELETE — retention math needs the historical record of who left when |
| `meetings` | scheduled_at, **closed_at NULL** | `closed_at IS NULL` distinguishes scheduled vs. actually-happened — cadence shouldn't credit ghost meetings |
| `meeting_attendance` | per-member attended bool | separate from check-ins — attendance is mandatory metadata, check-ins are optional and have richer shape |
| `meeting_check_ins` | rating 1-5 + optional note | one row per attendee who chose to rate |

Indexes: `meetings(circle_id, closed_at DESC)`, `circle_memberships(circle_id, status)`, plus per-meeting indexes on attendance and check-ins. Each one is sized to the actual query patterns of the health endpoint, which is the only meaningful read path.

## How the score works

Trailing 90-day window. Four signals, weighted to map to the four ways a Circle can fail:

| Signal | Weight | Catches |
|---|---|---|
| Cadence (30%) | meetings closed in window vs. expected | Circle stops meeting |
| Attendance (25%) | mean per-meeting attended / active members | Meets but no one shows |
| Sentiment (25%) | mean per-meeting check-in rating, normalized to /5 | Meets but isn't valuable |
| Retention (20%) | active now / (active + left in window), with quorum cap | Loses members |

Composite is `round(100 × Σ weight × signal)`. Bands: Thriving (80-100), Healthy (60-79), At Risk (40-59), Needs Intervention (0-39).

Each signal scoring under 0.6 emits a recommendation with concrete numbers and member names — *"Maya hasn't attended in 60+ days. A personal note from you tends to bring members back."* — not a vague nudge. Priority flips to high at scores under 0.4. Each recommendation carries a structured `action` field (`schedule_meeting`, `draft_message`, `browse_guides`, `invite_members`) that a frontend can key off.

## Tradeoffs I made

- **Recompute on read, no caching.** Not scalable at 150k Circles; chosen for the take-home due to time constraints. In production, I’d persist latest_score on circles and update it on close.
- **Rule-based recommendations.** Currently uses hardcoded copy and three guide IDs due to time constraints. The intended production design is config-driven, with content-team-curated and eventually personalized guide retrieval.
- **`active_members_now`, not at-time-of-meeting.** Tracking historical membership state would require event-sourced membership history. 
- **Sentiment null = 0.6 (neutral).** Many Circles don’t collect ratings every meeting, so treating missing data as 0 would be misleading. Re-weighting the formula for missing signals adds complexity, so I use a neutral default and return no_data: true for the UI to handle.
- **No auth.** A real deployment is JWT + a leader-role check on `:id`. Cut for time.
- **SQLite, not Postgres.** Reviewer setup is `npm install && npm run dev`. Schema is portable Postgres-compatible SQL — production swaps the driver and connection string.
- **Weights are reasoned, not validated.** 30/25/25/20 reflects "cadence is the leading indicator, retention is lagging" — not data. The first thing I'd do in production is A/B test alternatives.

## How I'd think about it at scale

- **Score caching** is the highest-impact optimization. In production, I'd denormalize the score, invalidate it when `POST /meetings/:id/close` runs, and recompute it lazily when needed.
- **Time-decay within the 90-day window** — a meeting 89 days ago shouldn't count the same as one 5 days ago. Exponential decay or linear ramp.
- **Per-Circle cadence** — `expected_cadence_days` is on the schema, but leaders need a way to set it (biweekly, quarterly, etc.).
- **Audit log** — All state changes are recorded in an append-only event log, supporting a future “Circle timeline” and clean state replay.
- **Recommendation engine** — today's rules are hardcoded. The path forward is (1) move thresholds + copy to a config table, (2) A/B test rec variants, (3) replace the discussion-guide selection with content-team-curated and eventually personalized retrieval.
- **Privacy** — member-level data ("Maya hasn't attended") is sensitive. Production should respect each member's preference for visibility to leaders.
- **Observability** — Tracking score distributions by signal across Circles enables cohort-level insights, helping identify emerging issues early before they turn into churn.

## Open questions (next experiments)

- **Weight calibration.** 30/25/25/20 is reasoned, not validated. The first thing to test: do these weights correlate with leader-reported "this Circle feels healthy"?
- **Low-attendance member definition.** Defining “inactive” as no attendance for 60+ days is crude and can mislabel cases like parental leave. A member-controlled status could improve accuracy.
- **Sentiment minimum-sample threshold.** Sub-3 check-ins make sentiment noisy; might want to require ≥3 before counting it in the composite.
