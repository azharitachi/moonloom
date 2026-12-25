// Owner: the sales tax rate and how it is applied. The mode and province are chosen in the Console, not here.
import { Hono } from 'hono';
import { readJson } from '../../shared/lib/http.js';
import * as tax from '../../shared/services/tax/index.js';

const app = new Hono();

const overview = async (db) => {
  const cfg = await tax.getConfig(db);
  if (cfg.mode === 'none') return { mode: 'none' };
  const authority = tax.authorityOf(cfg.mode, cfg.province);
  const since = new Date(Date.now() - 30 * 864e5).toISOString();
  return {
    ...cfg,
    standardRate: authority.rate,
    provinceName: cfg.mode === 'provincial' ? authority.name : null,
    last30: await tax.report(db, { from: since }),
  };
};

app.get('/', async (context) => context.json(await overview(context.get('db'))));
app.put('/', async (context) => {
  const body = await readJson(context);
  await tax.saveSettings(context.get('db'), body);
  return context.json(await overview(context.get('db')));
});

export default app;
