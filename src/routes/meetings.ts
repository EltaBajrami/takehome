import type { FastifyInstance } from 'fastify';
import type { DB } from '../database';
import {
  closeMeetingTx,
  CloseValidationError,
  getMeeting,
  buildScoringInputs,
  getCircle,
  WINDOW_DAYS,
} from '../queries';
import {
  scoreCadence,
  scoreAttendance,
  scoreSentiment,
  scoreRetention,
  composite,
} from '../domain/scoring';
import { generateRecommendations } from '../domain/recommendations';
import type { HealthResponse, SignalSet } from '../types';

const closeBodySchema = {
  type: 'object',
  required: ['attendance'],
  additionalProperties: false,
  properties: {
    attendance: {
      type: 'array',
      items: {
        type: 'object',
        required: ['user_id', 'attended'],
        additionalProperties: false,
        properties: {
          user_id: { type: 'string' },
          attended: { type: 'boolean' },
        },
      },
    },
    check_ins: {
      type: 'array',
      default: [],
      items: {
        type: 'object',
        required: ['user_id', 'rating'],
        additionalProperties: false,
        properties: {
          user_id: { type: 'string' },
          rating: { type: 'integer', minimum: 1, maximum: 5 },
          note: { type: 'string' },
        },
      },
    },
  },
};

interface CloseBody {
  attendance: { user_id: string; attended: boolean }[];
  check_ins?: { user_id: string; rating: number; note?: string }[];
}

export async function registerMeetingRoutes(app: FastifyInstance, db: DB): Promise<void> {
  app.post<{ Params: { id: string }; Body: CloseBody }>(
    '/meetings/:id/close',
    { schema: { body: closeBodySchema } },
    async (req, reply) => {
      const meetingId = req.params.id;
      const payload = {
        attendance: req.body.attendance,
        check_ins: req.body.check_ins ?? [],
      };

      try {
        closeMeetingTx(db, meetingId, payload);
      } catch (err) {
        if (err instanceof CloseValidationError) {
          if (err.reason === 'meeting_not_found') {
            reply.code(404);
            return { error: 'meeting_not_found', meeting_id: meetingId };
          }
          if (err.reason === 'already_closed') {
            reply.code(409);
            return { error: 'meeting_already_closed', meeting_id: meetingId };
          }
          reply.code(422);
          return { error: 'validation_failed', detail: err.reason };
        }
        throw err;
      }

      // Compute and return the freshly-updated health for this meeting's circle.
      const meeting = getMeeting(db, meetingId)!;
      const circle = getCircle(db, meeting.circle_id)!;
      const inputs = buildScoringInputs(db, meeting.circle_id)!;

      const signals: SignalSet = {
        cadence: scoreCadence(inputs.cadence),
        attendance: scoreAttendance(inputs.attendance),
        sentiment: scoreSentiment(inputs.sentiment),
        retention: scoreRetention(inputs.retention),
      };
      const { score, band } = composite(signals);

      const health: HealthResponse = {
        circle_id: circle.id,
        circle_name: circle.name,
        computed_at: new Date().toISOString(),
        window_days: WINDOW_DAYS,
        score,
        band,
        signals,
        recommendations: generateRecommendations(signals),
      };

      return {
        meeting: {
          id: meeting.id,
          circle_id: meeting.circle_id,
          scheduled_at: meeting.scheduled_at,
          closed_at: meeting.closed_at,
        },
        attendance_recorded: payload.attendance.length,
        check_ins_recorded: payload.check_ins.length,
        health,
      };
    }
  );
}
