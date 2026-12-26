// node tests/unit/description.test.mjs : how a product description with new lines and bullets is split for the product page.
import assert from 'node:assert/strict';
import { descriptionBlocks } from '../../web/src/shared/lib/description.js';

let count = 0;
const ok = (name, fn) => {
  fn();
  count++;
  console.log('  ok', name);
};

ok('lines become paragraphs, blank lines are dropped', () =>
  assert.deepEqual(descriptionBlocks('Soft and light.\n\n\nMade in Lahore.'), [
    { text: 'Soft and light.' },
    { text: 'Made in Lahore.' },
  ]),
);
ok('lines starting with -, • or * become one bullet list', () =>
  assert.deepEqual(
    descriptionBlocks('Features\n- 4-way stretch\n• Sweat-wicking\n* Minimal logo'),
    [{ text: 'Features' }, { list: ['4-way stretch', 'Sweat-wicking', 'Minimal logo'] }],
  ),
);
ok('two lists with text between stay two lists', () =>
  assert.deepEqual(descriptionBlocks('- one\nthen\n- two'), [
    { list: ['one'] },
    { text: 'then' },
    { list: ['two'] },
  ]),
);
ok('a hyphen inside a word is not a bullet', () =>
  assert.deepEqual(descriptionBlocks('-5 degrees\nHigh-waist'), [
    { text: '-5 degrees' },
    { text: 'High-waist' },
  ]),
);
ok('empty or missing text gives nothing', () => {
  assert.deepEqual(descriptionBlocks(''), []);
  assert.deepEqual(descriptionBlocks(null), []);
});
console.log(`${count} description checks passed`);
