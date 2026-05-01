import Fastify from 'fastify';
import { openDb, initSchema, type DB } from './database';
import { registerCircleRoutes } from './routes/circles';
import { registerMeetingRoutes } from './routes/meetings';

export async function buildApp(db: DB) {
  const app = Fastify({ logger: { level: 'info' } });

  app.get('/', async () => ({
    service: 'leanin-circle-health',
    endpoints: {
      'GET /circles/:id/health': 'Compute a Circle health score + recommendations',
      'POST /meetings/:id/close': 'Atomically record attendance + check-ins for a meeting',
    },
    demo_circles: ['c_thriv', 'c_pm', 'c_pivot'],
    demo_open_meeting: 'm_pivot_open',
    docs: 'README.md and docs/design-doc.md',
  }));

  await registerCircleRoutes(app, db);
  await registerMeetingRoutes(app, db);
  return app;
}

const isMain = import.meta.url === `file://${process.argv[1]}`;
if (isMain) {
  const db = openDb('circle-health.db');
  initSchema(db);
  const app = await buildApp(db);
  const port = Number(process.env.PORT ?? 3000);
  app.listen({ port, host: '0.0.0.0' }).catch((err) => {
    app.log.error(err);
    process.exit(1);
  });
}
