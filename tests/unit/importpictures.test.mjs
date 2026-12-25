// Pictures in an Excel import are copied into R2. No network: a pretend fetch and bucket.
import assert from 'node:assert/strict';
import { copyImportPictures, maxCopies } from '../../api/admin/services/importer/pictures.js';

let count = 0;
const ok = (name) => console.log(`ok ${(count += 1)} ${name}`);

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
const stored = new Map();
const env = { MEDIA: { put: async (key, bytes) => stored.set(key, bytes) } };
const asked = [];
const fakeFetch = async (address) => {
  asked.push(address);
  return address.includes('broken')
    ? new Response('nope', { status: 404 })
    : new Response(JPEG, { status: 200 });
};
const makePlan = () => ({
  products: [
    {
      images: ['https://img.example.com/a.jpg', '/api/media/mine.jpg'],
    },
    { images: ['https://img.example.com/a.jpg', 'https://img.example.com/broken.jpg'] },
  ],
  categories: [{ image_url: 'https://img.example.com/cat.jpg' }, { image_url: '' }],
  config: {
    rows: [{ slides: [{ image_url: 'https://img.example.com/slide.jpg' }] }],
    logo_url: '',
  },
});

let plan = makePlan();
let result = await copyImportPictures(env, plan, { fetchFn: fakeFetch });
assert.equal(result.copied, 3);
assert.equal(result.left, 1);
ok('pictures in products, categories and the store look are copied; a broken link is counted');
assert.ok(plan.products[0].images[0].startsWith('/api/media/'));
assert.equal(plan.products[0].images[1], '/api/media/mine.jpg');
assert.equal(plan.products[0].images[0], plan.products[1].images[0]);
assert.equal(plan.products[1].images[1], 'https://img.example.com/broken.jpg');
assert.ok(plan.categories[0].image_url.startsWith('/api/media/'));
assert.ok(plan.config.rows[0].slides[0].image_url.startsWith('/api/media/'));
ok('the plan now holds our own links; our own and broken links stay as they were');
assert.equal(asked.filter((link) => link.endsWith('/a.jpg')).length, 1);
ok('the same address in many rows is fetched once');

asked.length = 0;
plan = makePlan();
result = await copyImportPictures(env, plan, { fetchFn: fakeFetch, max: 2 });
assert.equal(result.copied + result.left, 4);
assert.equal(asked.length, 2);
assert.equal(result.left, 3); // a.jpg copied, broken.jpg failed, two over the limit
ok('only the allowed number of pictures is copied per import; the rest stay and are counted');

plan = makePlan();
result = await copyImportPictures({}, plan, { fetchFn: fakeFetch });
assert.deepEqual(result, { copied: 0, left: 0 });
assert.equal(plan.products[0].images[0], 'https://img.example.com/a.jpg');
ok('without R2 nothing changes');
assert.equal(maxCopies({}), 40);
assert.equal(maxCopies({ IMPORT_PICTURE_LIMIT: '2000' }), 2000);
assert.equal(maxCopies({ IMPORT_PICTURE_LIMIT: 'abc' }), 40);
assert.equal(maxCopies({ IMPORT_PICTURE_LIMIT: '999999' }), 5000);
ok('the per-import limit is 40 unless IMPORT_PICTURE_LIMIT raises it (at most 5000)');
console.log(`importpictures: ${count} checks passed`);
