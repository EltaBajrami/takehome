import type { FastifyInstance } from 'fastify';
import type { DB } from '../database';
import { buildScoringInputs, WINDOW_DAYS, getCircle } from '../queries';
import {
  scoreCadence,
  scoreAttendance,
  scoreSentiment,
  scoreRetention,
  composite,
} from '../domain/scoring';
import { generateRecommendations } from '../domain/recommendations';
import type { HealthResponse, SignalSet } from '../types';

export async function registerCircleRoutes(app: FastifyInstance, db: DB): Promise<void> {
  app.get<{ Params: { id: string } }>('/circles/:id/health', async (req, reply) => {
    const circleId = req.params.id;

    const inputs = buildScoringInputs(db, circleId);
    if (!inputs) {
      reply.code(404);
      return { error: 'circle_not_found', circle_id: circleId };
    }

    const circle = getCircle(db, circleId)!; // exists if inputs is non-null

    const signals: SignalSet = {
      cadence: scoreCadence(inputs.cadence),
      attendance: scoreAttendance(inputs.attendance),
      sentiment: scoreSentiment(inputs.sentiment),
      retention: scoreRetention(inputs.retention),
    };

    const { score, band } = composite(signals);

    const response: HealthResponse = {
      circle_id: circle.id,
      circle_name: circle.name,
      computed_at: new Date().toISOString(),
      window_days: WINDOW_DAYS,
      score,
      band,
      signals,
      recommendations: generateRecommendations(signals),
    };

    return response;
  });
}
