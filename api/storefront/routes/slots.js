// Shopper: the delivery or pickup times that can still be booked (stores with time slots).
import { Hono } from 'hono';
import * as slots from '../../shared/services/slots/index.js';

const app = new Hono();

app.get('/', async (context) => context.json(await slots.forShopper(context.get('db'))));

export default app;
