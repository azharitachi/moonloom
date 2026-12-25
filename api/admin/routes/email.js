// Admin: email settings, previews, test sends and the email log.
import { Hono } from 'hono';
import { badRequest } from '../../shared/lib/http.js';
import * as log from '../../shared/repos/emailLogRepo.js';
import { getEmailConfig, saveEmailConfig } from '../../shared/services/email/config.js';
import {
  DEFAULT_EMAIL,
  PLACEHOLDERS,
  TEMPLATE_META,
} from '../../shared/services/email/defaults.js';
import { previewEmail, sendTest } from '../../shared/services/email/index.js';
import { sanitizeEmail } from '../../shared/services/email/sanitize.js';

const app = new Hono();
const meta = (context) => ({
  meta: TEMPLATE_META,
  placeholders: PLACEHOLDERS,
  defaults: DEFAULT_EMAIL,
  keyConfigured: Boolean(context.env.RESEND_API_KEY),
});

app.get('/', async (context) =>
  context.json({ config: await getEmailConfig(context.get('db')), ...meta(context) }),
);

app.put('/', async (context) =>
  context.json({ config: await saveEmailConfig(context.get('db'), await context.req.json()) }),
);

// Live preview of the (unsaved) draft with sample data.
app.post('/preview', async (context) => {
  const { template, config } = await context.req.json();
  if (!TEMPLATE_META[template]) throw badRequest('Unknown template');
  const mail = await previewEmail(context, template, sanitizeEmail(config));
  return context.json({ subject: mail.subject, html: mail.html });
});

app.post('/test', async (context) => {
  const { template, to, config } = await context.req.json();
  if (!TEMPLATE_META[template]) throw badRequest('Unknown template');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(to || '')))
    throw badRequest('Enter a valid email address');
  const result = await sendTest(context, template, to, config ? sanitizeEmail(config) : null);
  return context.json(result, result.ok ? 200 : 502);
});

app.get('/log', async (context) => context.json({ items: await log.recent(context.get('db')) }));

export default app;
