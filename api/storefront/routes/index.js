// Shopper routes: mounts everything under /api.
import { Hono } from 'hono';
import account from './account.js';
import appToken from './appToken.js';
import auth from './auth.js';
import branches from './branches.js';
import slotsRoutes from './slots.js';
import catalog from './catalog.js';
import deals from './deals.js';
import media from './media.js';
import orders from './orders.js';
import appointments from './appointments.js';
import payments from './payments.js';
import inboxRoutes from './inbox.js';
import rxRoutes from './rx.js';
import settings from './settings.js';
import whatsappHook from './whatsapp.js';

const app = new Hono();

app.route('/app-token', appToken);
app.route('/auth', auth);
app.route('/orders', orders);
app.route('/appointments', appointments);
app.route('/payments', payments);
app.route('/branches', branches);
app.route('/slots', slotsRoutes);
app.route('/whatsapp', whatsappHook);
app.route('/account', account);
app.route('/settings', settings);
app.route('/media', media);
app.route('/rx', rxRoutes);
app.route('/inbox', inboxRoutes);
app.route('/', deals); // /deals, /cart/quote
app.route('/', catalog); // /categories, /products

export default app;
