// Sales reports for the owner: one URL per report, the filters are the query string.
import { Hono } from 'hono';
import { runReport, reportOptions } from '../services/reports/index.js';

const app = new Hono();
app.get('/options', async (context) => context.json(await reportOptions(context.get('db'))));
app.get('/:type', async (context) =>
  context.json(await runReport(context.get('db'), context.req.param('type'), context.req.query())),
);
export default app;
