// Seasonal looks switch on and off by date, and every template and home style survives being saved.
import test from 'node:test';
import assert from 'node:assert/strict';
import { activeSeason, suggestDates, withSeason, SEASONS } from '../../api/shared/lib/seasons.js';
import { sanitizeConfig } from '../../api/shared/services/siteConfig/sanitize.js';
import { PRESETS } from '../../api/shared/services/siteConfig/presets.js';
import { DEFAULT_CONFIG } from '../../api/shared/services/siteConfig/defaults.js';

const site = (seasonal) => ({
  ...DEFAULT_CONFIG,
  seasonal,
});

test('a season shows only between its dates, then goes away by itself', () => {
  const config = site({ id: 'eid', on: true, from: '2027-03-09', to: '2027-03-12' });
  assert.equal(activeSeason(config, '2027-03-08'), null);
  assert.equal(activeSeason(config, '2027-03-09'), 'eid');
  assert.equal(activeSeason(config, '2027-03-12'), 'eid');
  assert.equal(activeSeason(config, '2027-03-13'), null);
  assert.equal(activeSeason(site({ ...config.seasonal, on: false }), '2027-03-10'), null);
});

test('a season puts its words and two colours on top and leaves the rest', () => {
  const config = site({ id: 'blackfriday', on: true, from: '2026-11-20', to: '2026-11-30' });
  const out = withSeason(config, '2026-11-27');
  assert.equal(out.theme.accent, SEASONS.blackfriday.look.theme.accent);
  assert.equal(out.theme.background, config.theme.background);
  assert.equal(out.hero.title, SEASONS.blackfriday.look.hero.title);
  assert.equal(withSeason(config, '2026-12-05'), config);
});

test('suggested dates: fixed days and the fourth Friday of November', () => {
  assert.deepEqual(suggestDates('independence', '2026-12-01'), ['2027-08-01', '2027-08-14']);
  const [from, to] = suggestDates('blackfriday', '2026-12-01');
  assert.equal(from, '2027-11-23'); // the Friday is 26 November 2027
  assert.equal(to, '2027-11-29');
  assert.deepEqual(suggestDates('ramadan', '2026-12-01'), ['2027-02-08', '2027-03-08']);
});

test('saving cleans a season: bad ids and reversed dates switch it off', () => {
  const good = sanitizeConfig({
    seasonal: { id: 'eid', on: true, from: '2027-03-09', to: '2027-03-12' },
  });
  assert.equal(good.seasonal.on, true);
  assert.equal(
    sanitizeConfig({ seasonal: { id: 'nope', on: true, from: '2027-03-09', to: '2027-03-12' } })
      .seasonal.id,
    '',
  );
  assert.equal(
    sanitizeConfig({ seasonal: { id: 'eid', on: true, from: '2027-03-12', to: '2027-03-09' } })
      .seasonal.on,
    false,
  );
  assert.equal(
    sanitizeConfig({ seasonal: { id: 'eid', on: true, from: 'tomorrow', to: '2027-03-09' } })
      .seasonal.from,
    '',
  );
});

test('the new home styles, hero product and bottom bar are kept; junk is not', () => {
  for (const layout of ['focus', 'sidebar', 'lookbook'])
    assert.equal(sanitizeConfig({ layout }).layout, layout);
  assert.equal(sanitizeConfig({ layout: 'nope' }).layout, 'classic');
  assert.equal(sanitizeConfig({ hero: { product: 'satin-robe' } }).hero.product, 'satin-robe');
  assert.equal(sanitizeConfig({ hero: { product: '../x y' } }).hero.product, '');
  assert.equal(sanitizeConfig({ nav: { bottom_bar: 'floating' } }).nav.bottom_bar, 'floating');
  assert.equal(sanitizeConfig({ nav: { bottom_bar: 'x' } }).nav.bottom_bar, 'bar');
});

test('every template keeps its home style, listing and font when saved', () => {
  for (const preset of PRESETS) {
    const saved = sanitizeConfig(preset.config);
    assert.equal(saved.layout, preset.config.layout, preset.id);
    assert.equal(saved.listing.style, preset.config.listing.style, preset.id);
    assert.equal(saved.theme.font, preset.config.theme.font, preset.id);
  }
  assert.ok(PRESETS.length >= 17);
  assert.equal(new Set(PRESETS.map((item) => item.id)).size, PRESETS.length);
});
