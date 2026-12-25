// Gives our own pages a short-lived token that lets them call the API.
import { Hono } from 'hono';
import { HttpError } from '../../shared/lib/http.js';
import { makeAppToken } from '../../shared/lib/appToken.js';
import { fromApp } from '../../shared/middleware/appGuard.js';

const app = new Hono();

// The app calls this once (and again when the token expires). Only answers requests that come from the app's own pages.
app.post('/', async (context) => {
  if (!fromApp(context)) throw new HttpError(403, 'Not allowed', { code: 'not_app' });
  return context.json(await makeAppToken(context.env));
});

export default app;
