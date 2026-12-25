// Admin: the store's look (colours, fonts, home page sections).
import { Hono } from 'hono';
import { localizeDeep } from '../../shared/services/media/localize.js';
import { getConfig, PRESETS, saveConfig } from '../../shared/services/siteConfig/index.js';

const app = new Hono();

app.get('/', async (context) =>
  context.json({ config: await getConfig(context.get('db')), presets: PRESETS }),
);

app.put('/', async (context) => {
  const input = await context.req.json();
  const imagesNotCopied = context.env.MEDIA ? await localizeDeep(context.env, input) : 0;
  return context.json({ config: await saveConfig(context.get('db'), input), imagesNotCopied });
});

export default app;
