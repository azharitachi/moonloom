// Promotional videos: which links and files can be saved, and how each one is played.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanVideo, videoSource } from '../../api/shared/lib/video.js';
import { sanitizeConfig } from '../../api/shared/services/siteConfig/sanitize.js';
import { DEFAULT_CONFIG } from '../../api/shared/services/siteConfig/defaults.js';
import { productChanges } from '../../api/shared/lib/permissions.js';

test('an uploaded video plays in the browser, a YouTube or Vimeo link in a frame', () => {
  assert.deepEqual(videoSource('/api/media/3f2a-9c.mp4'), {
    kind: 'file',
    src: '/api/media/3f2a-9c.mp4',
  });
  assert.equal(videoSource('/api/media/clip.MOV')?.kind, 'file');
  for (const link of [
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    'https://youtu.be/dQw4w9WgXcQ?t=5',
    'https://www.youtube.com/shorts/dQw4w9WgXcQ',
    'https://www.youtube.com/embed/dQw4w9WgXcQ',
  ]) {
    const source = videoSource(link);
    assert.equal(source.kind, 'embed', link);
    assert.ok(source.src.startsWith('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?'), link);
  }
  assert.equal(
    videoSource('https://vimeo.com/76979871').src,
    'https://player.vimeo.com/video/76979871',
  );
});

test('behind the banner words a hosted video is silent, looping and without controls', () => {
  const youtube = videoSource('https://youtu.be/dQw4w9WgXcQ', { background: true }).src;
  for (const part of ['autoplay=1', 'mute=1', 'controls=0', 'loop=1', 'playlist=dQw4w9WgXcQ'])
    assert.ok(youtube.includes(part), part);
  assert.ok(
    videoSource('https://vimeo.com/76979871', { background: true }).src.endsWith('?background=1'),
  );
  assert.ok(!videoSource('https://youtu.be/dQw4w9WgXcQ').src.includes('autoplay'));
});

test('anything else is refused: other sites, other file types, scripts', () => {
  for (const bad of [
    '',
    'https://evil.example/clip.mp4',
    'http://www.youtube.com/watch?v=dQw4w9WgXcQ',
    'https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ',
    'https://www.youtube.com/watch?v=short',
    'https://vimeo.com/abc',
    '/api/media/photo.jpg',
    '/api/media/../secret.mp4',
    'javascript:alert(1)',
  ])
    assert.equal(videoSource(bad), null, bad);
  assert.equal(cleanVideo(' https://youtu.be/dQw4w9WgXcQ '), 'https://youtu.be/dQw4w9WgXcQ');
  assert.equal(cleanVideo('https://evil.example/clip.mp4'), '');
});

test('the home banner keeps a good video link, on every slide, and drops a bad one', () => {
  const config = sanitizeConfig({
    ...DEFAULT_CONFIG,
    hero: {
      ...DEFAULT_CONFIG.hero,
      video_url: 'https://youtu.be/dQw4w9WgXcQ',
      slides: [
        { title: 'Eid sale', video_url: '/api/media/eid.mp4' },
        { title: 'Other', video_url: 'https://evil.example/x.mp4' },
      ],
    },
  });
  assert.equal(config.hero.video_url, 'https://youtu.be/dQw4w9WgXcQ');
  assert.equal(config.hero.slides[0].video_url, '/api/media/eid.mp4');
  assert.equal(config.hero.slides[1].video_url, '');
  assert.equal(sanitizeConfig({}).hero.video_url, '');
});

test('adding a product video counts as a change to the product details', () => {
  const before = { name: 'A', video_url: null, variants: [] };
  assert.deepEqual(productChanges(before, { ...before, video_url: '' }), []);
  assert.deepEqual(
    productChanges(before, { ...before, video_url: 'https://youtu.be/dQw4w9WgXcQ' }),
    ['products.edit_details'],
  );
});
