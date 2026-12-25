// Small product pictures for generated products: plain coloured tiles made in code (no files, no downloads).
import { deflateSync } from 'node:zlib';

const PALETTE = [
  [0x6c, 0x8e, 0xbf],
  [0xd9, 0x8b, 0x7a],
  [0x7d, 0xb3, 0x8f],
  [0xc9, 0xa9, 0x5c],
  [0x9b, 0x84, 0xc4],
  [0x5f, 0xb0, 0xb7],
  [0xc8, 0x7f, 0xa3],
  [0x8f, 0x9a, 0x6a],
];

const crcTable = Array.from({ length: 256 }, (_, index) => {
  let item = index;
  for (let thirdIndex = 0; thirdIndex < 8; thirdIndex++)
    item = item & 1 ? 0xedb88320 ^ (item >>> 1) : item >>> 1;
  return item >>> 0;
});
const crc = (buf) => {
  let count = 0xffffffff;
  for (const item of buf) count = crcTable[(count ^ item) & 255] ^ (count >>> 8);
  return (count ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
};

// A size x size PNG: the colour with a lighter round badge in the middle, so it reads as a picture and not an empty box.
export function makePng(rgb, size = 64) {
  const raw = Buffer.alloc((size * 3 + 1) * size);
  const mid = size / 2;
  for (let counter = 0; counter < size; counter++) {
    raw[counter * (size * 3 + 1)] = 0;
    for (let currentCounter = 0; currentCounter < size; currentCounter++) {
      const inside = Math.hypot(currentCounter - mid, counter - mid) < size * 0.28;
      for (let thirdIndex = 0; thirdIndex < 3; thirdIndex++)
        raw[counter * (size * 3 + 1) + 1 + currentCounter * 3 + thirdIndex] = inside
          ? Math.min(255, rgb[thirdIndex] + 70)
          : rgb[thirdIndex];
    }
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0);
  head.writeUInt32BE(size, 4);
  head.set([8, 2, 0, 0, 0], 8); // 8 bits, RGB
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// One picture address per colour: uploaded once to the store's photo storage; if it has none, a tiny embedded image is used instead.
export function pictures(ctx) {
  const cache = new Map();
  return async (number) => {
    const key = number % PALETTE.length;
    if (cache.has(key)) return cache.get(key);
    let url = '';
    const up = await ctx.client.upload('/admin/uploads', {}, makePng(PALETTE[key], 96), ctx.token);
    if (up.ok && up.json?.url) url = up.json.url;
    else {
      const small = `data:image/png;base64,${makePng(PALETTE[key], 24).toString('base64')}`;
      url = small.length <= 480 ? small : '';
    }
    cache.set(key, url);
    return url;
  };
}
