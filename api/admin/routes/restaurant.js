// Restaurant stores: the menu board (which items are available), and opening or closing the kitchen for orders.
// Switched on by the service provider (Console); until then every call here answers 404.
import { Hono } from 'hono';
import { readJson } from '../../shared/lib/http.js';
import * as restaurant from '../../shared/services/restaurant/index.js';

const app = new Hono();

const board = async (db) => ({
  ...(await restaurant.requireEnabled(db)),
  items: await restaurant.listItems(db),
});

app.get('/', async (context) => context.json(await board(context.get('db'))));
app.put('/', async (context) => {
  const db = context.get('db');
  await restaurant.saveKitchen(db, await readJson(context));
  return context.json(await board(db));
});
// { ids: [...], available } or { all: true, available }
app.put('/items', async (context) => {
  const db = context.get('db');
  const body = await readJson(context);
  await restaurant.setAvailable(db, {
    ids: body.ids,
    all: body.all === true,
    available: body.available === true,
  });
  return context.json(await board(db));
});

export default app;
