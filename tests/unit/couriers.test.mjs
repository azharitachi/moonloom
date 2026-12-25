// Checks what we send to PostEx, TCS and Leopards, and how we read their answers, using pretend couriers (no network).
import assert from 'node:assert/strict';
import { postex, leopards, tcs } from '../../api/admin/services/courier/adapters.js';
import { normalize } from '../../api/shared/services/courier/rules.js';

const calls = [];
const fake = (answers) => async (url, init) => {
  calls.push({ url: String(url), init });
  const value = answers.shift();
  return {
    status: value.status ?? 200,
    ok: (value.status ?? 200) < 400,
    text: async () => JSON.stringify(value.body),
  };
};
const parcel = {
  reference: 'ML-1',
  name: 'Ali Khan',
  phone: '03001234567',
  email: 'a@b.pk',
  address: 'House 1, Street 2',
  city: 'Lahore',
  cod: 2500,
  pieces: 2,
  grams: 800,
  summary: '2 x Shirt',
  note: 'Call first',
  sender: { name: 'Shop', phone: '0421111', email: '', address: 'Mall Road' },
};
let count = 0;
const ok = (name) => console.log(`ok ${(count += 1)} ${name}`);

// PostEx
{
  const cfg = {
    mode: 'live',
    creds: { token: 'T' },
    settings: { pickup_code: '001' },
    fetch: fake([
      { body: { statusCode: '200', dist: [{ operationalCityName: 'Lahore' }] } },
      { body: { statusCode: '200', dist: { trackingNumber: '21010001' } } },
    ]),
  };
  const book = await postex.book(cfg, parcel);
  assert.equal(book.tracking, '21010001');
  const sent = JSON.parse(calls[1].init.body);
  assert.equal(calls[1].init.headers.token, 'T');
  assert.match(calls[1].url, /\/v3\/create-order$/);
  assert.equal(sent.invoicePayment, 2500);
  assert.equal(sent.cityName, 'Lahore');
  assert.equal(sent.pickupAddressCode, '001');
  assert.equal(sent.orderRefNumber, 'ML-1');
  ok('postex books and sends the cash amount, city and pickup code');
  const track = await postex.track(
    {
      ...cfg,
      fetch: fake([
        {
          body: {
            statusCode: '200',
            dist: {
              transactionStatus: 'Delivered',
              transactionStatusHistory: [
                { transactionStatusMessage: 'Booked', modifiedDatetime: '2026-01-01' },
              ],
            },
          },
        },
      ]),
    },
    '21010001',
  );
  assert.equal(track.raw, 'Delivered');
  assert.equal(track.history.length, 1);
  ok('postex tracking is read');
  await assert.rejects(
    postex.book(
      {
        ...cfg,
        fetch: fake([{ body: { statusCode: '200', dist: [{ operationalCityName: 'Karachi' }] } }]),
      },
      parcel,
    ),
    /does not deliver to "Lahore"/,
  );
  ok('postex refuses a city it does not serve');
  await assert.rejects(
    postex.cancel(
      { ...cfg, fetch: fake([{ body: { statusCode: '400', statusMessage: 'Cannot cancel' } }]) },
      'x',
    ),
    /Cannot cancel/,
  );
  ok("postex errors carry the courier's words");
  await assert.rejects(
    postex.ping({ mode: 'live', creds: {}, settings: {} }),
    /API token is not set/,
  );
  ok('postex asks for the token first');
}
// Leopards
{
  calls.length = 0;
  const cfg = {
    mode: 'test',
    creds: { api_key: 'K', api_password: 'P' },
    settings: { origin_city: 'self' },
    fetch: fake([
      { body: { status: 1, city_list: [{ id: 789, name: 'Lahore' }] } },
      { body: { status: 1, error: 0, track_number: '1234567890', slip_link: 'https://x/slip' } },
    ]),
  };
  const book = await leopards.book(cfg, parcel);
  assert.equal(book.tracking, '1234567890');
  assert.equal(book.label, 'https://x/slip');
  assert.match(calls[1].url, /merchantapistaging.*\/bookPacket\/format\/json\/$/);
  const form = new URLSearchParams(calls[1].init.body);
  assert.equal(form.get('api_key'), 'K');
  assert.equal(form.get('destination_city'), '789');
  assert.equal(form.get('origin_city'), 'self');
  assert.equal(form.get('booked_packet_collect_amount'), '2500');
  assert.equal(form.get('booked_packet_order_id'), 'ML-1');
  assert.equal(form.get('consignment_phone'), '03001234567');
  ok('leopards books with the right fields, on the test side');
  const track = await leopards.track(
    {
      ...cfg,
      fetch: fake([
        {
          body: {
            status: 1,
            packet_list: [
              {
                track_number: '1',
                booked_packet_status: 'Pending',
                'Tracking Detail': [{ Status: 'Shipment Picked', Activity_Date: '2026-01-02' }],
              },
            ],
          },
        },
      ]),
    },
    '1',
  );
  assert.equal(track.raw, 'Pending');
  assert.equal(track.history[0].raw, 'Shipment Picked');
  ok('leopards tracking is read');
  await assert.rejects(
    leopards.ping({
      ...cfg,
      fetch: fake([{ body: { status: 0, error: 'Invalid API credentials' } }]),
    }),
    /Invalid API credentials/,
  );
  ok('leopards login errors are shown');
}
// TCS
{
  calls.length = 0;
  const cfg = {
    mode: 'live',
    creds: { username: 'u', password: 'p', api_key: 'AK', cost_center: '01234' },
    settings: { origin_city: 'Karachi' },
    fetch: fake([
      { body: { returnStatus: { status: 'SUCCESS' }, bookingReply: { result: '778899' } } },
    ]),
  };
  const book = await tcs.book(cfg, parcel);
  assert.equal(book.tracking, '778899');
  const sent = JSON.parse(calls[0].init.body);
  assert.equal(calls[0].init.headers['X-IBM-Client-Id'], 'AK');
  assert.equal(sent.costCenterCode, '01234');
  assert.equal(sent.codAmount, 2500);
  assert.equal(sent.destinationCityName, 'Lahore');
  assert.equal(sent.originCityName, 'Karachi');
  assert.equal(sent.weight, 0.8);
  ok('tcs books with login, cost centre and cash amount');
  const track = await tcs.track(
    {
      ...cfg,
      fetch: fake([
        {
          body: {
            TrackDetailReply: {
              DeliveryInfo: [
                { Status: 'Shipment Picked Up', DateTime: '2026-01-02' },
                { Status: 'Delivered', DateTime: '2026-01-03' },
              ],
            },
          },
        },
      ]),
    },
    '778899',
  );
  assert.equal(track.raw, 'Delivered');
  assert.equal(track.history.length, 2);
  ok('tcs tracking is found in the answer');
  await assert.rejects(
    tcs.book(
      {
        ...cfg,
        fetch: fake([
          { body: { returnStatus: { status: 'FAIL', message: 'Invalid cost center' } } },
        ]),
      },
      parcel,
    ),
    /Invalid cost center/,
  );
  ok('tcs failures are shown');
}
// Courier words -> our states
{
  const cases = {
    Booked: 'booked',
    'Shipment Picked Up': 'picked_up',
    'Arrived at Lahore Hub': 'in_transit',
    'Out for Delivery': 'out_for_delivery',
    Delivered: 'delivered',
    'Undelivered - customer not available': 'delivery_failed',
    'Returned to shipper': 'returned',
    'Return in process': 'returning',
    'Refused by consignee': 'returning',
    Cancelled: 'cancelled',
  };
  for (const [raw, want] of Object.entries(cases)) assert.equal(normalize(raw), want, raw);
  ok('courier words map to our parcel states');
}
console.log(`\n${count} checks passed`);
