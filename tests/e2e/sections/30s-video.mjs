import { BASE, RUN, adminLogin, api, eq, go, ok, productsApi, section, step } from '../harness.mjs';

// Promotional videos: uploading a clip, the video behind the home banner, and the video under a product's photos.
section('video', async (page) => {
  const [item] = (await productsApi()).items.filter((one) => !one.upcoming && !one.price_tba);
  ok(item, 'the test store needs a product on sale');
  const YOUTUBE = 'https://youtu.be/dQw4w9WgXcQ';
  const upload = async (body, type, name) => {
    const form = new FormData();
    form.append('file', new Blob([body], { type }), name);
    const response = await fetch(`${BASE}/api/admin/uploads`, {
      method: 'POST',
      headers: {
        origin: BASE,
        'x-app-token': await api.appToken(),
        authorization: `Bearer ${api.token}`,
      },
      body: form,
    });
    return { status: response.status, json: await response.json().catch(() => null) };
  };
  const saveHero = async (patch) => {
    const { config } = (await api.call('GET', '/admin/appearance')).json;
    layout ??= config.layout; // the slim Grid and Sidebar home styles have no room for a video, so the test uses Classic
    const saved = await api.call('PUT', '/admin/appearance', {
      ...config,
      layout: 'classic',
      hero: { ...config.hero, enabled: true, ...patch },
    });
    eq(saved.status, 200, JSON.stringify(saved.json));
    return saved.json.config.hero;
  };
  const saveProduct = async (video) => {
    const { product } = (await api.call('GET', `/admin/products/${item.id}`)).json;
    return api.call('PUT', `/admin/products/${item.id}`, { ...product, video_url: video });
  };
  let clip;
  let layout;

  await step(
    page,
    'a short video can be uploaded and played in pieces; other files are refused',
    async () => {
      const response = await upload('not really a video, but small', 'video/mp4', 'promo.mp4');
      eq(response.status, 201, JSON.stringify(response.json));
      clip = response.json.url;
      ok(/^\/api\/media\/[\w-]+\.mp4$/.test(clip), `address ${clip}`);
      const whole = await fetch(`${BASE}${clip}`);
      eq(whole.status, 200, 'the clip is served');
      eq(whole.headers.get('content-type'), 'video/mp4', 'as a video');
      const part = await fetch(`${BASE}${clip}`, { headers: { range: 'bytes=0-3' } });
      eq(part.status, 206, 'a browser can skip through it');
      eq((await upload('x', 'video/x-msvideo', 'old.avi')).status, 400, 'AVI is refused');
      eq((await upload('x', 'application/pdf', 'file.pdf')).status, 400, 'a PDF is refused');
      const big = await upload(new Uint8Array(26 * 1024 * 1024), 'video/mp4', 'long.mp4');
      eq(big.status, 400, 'over 25 MB');
      ok(
        /YouTube or Vimeo/.test(big.json?.error || big.json?.message || ''),
        'it says what to do instead',
      );
    },
  );

  await step(page, 'the home banner keeps a good video link and drops any other', async () => {
    eq(
      (await saveHero({ video_url: 'https://evil.example/clip.mp4' })).video_url,
      '',
      'other site',
    );
    eq((await saveHero({ video_url: YOUTUBE })).video_url, YOUTUBE, 'YouTube link');
    eq((await saveHero({ video_url: clip })).video_url, clip, 'uploaded clip');
    const site = (await api.call('GET', '/settings', null, { auth: false })).json;
    eq(
      site.site?.hero?.video_url ?? site.hero?.video_url,
      clip,
      'shoppers get it with the site settings',
    );
  });

  await step(
    page,
    'the banner plays the clip silently on a loop, and not for people who asked for less motion',
    async () => {
      await go(page, '/');
      const video = page.locator('.hero video.video-bg').first();
      await video.waitFor();
      eq(
        await video.evaluate((element) => [element.muted, element.loop, element.autoplay].join()),
        'true,true,true',
        'muted, looping, autoplay',
      );
      eq(await page.locator('.hero--video .video-bg').count(), 1, 'one video behind the words');
      await saveHero({ video_url: YOUTUBE });
      await go(page, '/');
      const frame = page.locator('.hero iframe.video-bg').first();
      await frame.waitFor();
      if (process.env.E2E_SHOTS)
        await page
          .locator('.hero')
          .first()
          .screenshot({ path: `${process.env.E2E_SHOTS}/hero-video.png` });
      ok((await frame.getAttribute('src')).includes('mute=1'), 'a hosted video is silent too');
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await go(page, '/');
      await page.locator('.hero').first().waitFor();
      eq(await page.locator('.hero .video-bg').count(), 0, 'no video with reduced motion');
      await page.emulateMedia({ reducedMotion: 'no-preference' });
    },
  );

  await step(page, 'a product video is checked, saved and shown under the photos', async () => {
    eq((await saveProduct('https://evil.example/clip.mp4')).status, 400, 'another site is refused');
    eq((await saveProduct('/api/media/photo.jpg')).status, 400, 'a photo is not a video');
    const saved = await saveProduct(clip);
    eq(saved.status, 200, JSON.stringify(saved.json));
    eq(
      (await api.call('GET', `/products/${item.slug}`, null, { auth: false })).json.product
        .video_url,
      clip,
      'shoppers get it',
    );
    await go(page, `/product/${item.slug}`);
    const player = page.locator('.product-video video.video-file');
    await player.waitFor();
    eq(await player.getAttribute('controls'), '', 'the shopper plays it with controls');
    eq(await page.locator('.product-video iframe').count(), 0, 'no frame for an uploaded clip');
    await saveProduct(YOUTUBE);
    await go(page, `/product/${item.slug}`);
    const frame = page.locator('.product-video iframe.video-frame');
    await frame.waitFor();
    ok(
      (await frame.getAttribute('src')).startsWith(
        'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
      ),
      'inside the page',
    );
  });

  await step(
    page,
    'the product form takes a link, explains a bad one, and a product without a video shows nothing',
    async () => {
      await adminLogin(page);
      await go(page, `/admin/products/${item.id}`);
      const link = page.getByTestId('video-link');
      await link.waitFor();
      eq(await link.inputValue(), YOUTUBE, 'the saved link is there');
      await link.fill('https://evil.example/clip.mp4');
      await page.getByText('Use an MP4, WebM or MOV file you uploaded').waitFor();
      await link.fill('');
      eq((await saveProduct('')).status, 200, 'video removed');
      await go(page, `/product/${item.slug}`);
      await page.getByTestId('rating-line').waitFor();
      eq(await page.locator('.product-video').count(), 0, 'no video section');
      await saveHero({ video_url: '' });
      const { config } = (await api.call('GET', '/admin/appearance')).json;
      await api.call('PUT', '/admin/appearance', { ...config, layout });
    },
  );

  await step(
    page,
    'a promotion and a bundle can carry a video, shown on the Offers page',
    async () => {
      const [, other] = (await productsApi()).items.filter(
        (one) => !one.upcoming && !one.price_tba,
      );
      const make = (extra) =>
        api.call('POST', '/admin/discounts', {
          is_active: true,
          type: 'percent',
          value: 10,
          ...extra,
        });
      const made = {
        kind: 'product',
        name: `Video sale ${RUN}`,
        items: [{ product_id: item.id, qty: 1 }],
      };
      eq(
        (await make({ ...made, video_url: 'https://evil.example/x.mp4' })).status,
        400,
        'other site',
      );
      const promo = await make({ ...made, video_url: clip });
      eq(promo.status, 201, JSON.stringify(promo.json));
      const bundle = await make({
        kind: 'bundle',
        name: `Video bundle ${RUN}`,
        items: [
          { product_id: item.id, qty: 1 },
          { product_id: other.id, qty: 1 },
        ],
        video_url: YOUTUBE,
      });
      eq(bundle.status, 201, JSON.stringify(bundle.json));
      const deals = (await api.call('GET', '/deals', null, { auth: false })).json;
      eq(
        deals.promotions.find((one) => one.name === made.name)?.video_url,
        clip,
        'the offer carries its video',
      );
      eq(
        deals.bundles.find((one) => one.name === `Video bundle ${RUN}`)?.video_url,
        YOUTUBE,
        'the bundle carries its video',
      );
      await go(page, '/deals');
      await page.locator('.deal-card--video video.video-file').waitFor();
      await page.locator('.deal-card--video').getByText(made.name).waitFor();
      await page.locator('iframe.video-frame').first().waitFor();
      await adminLogin(page);
      await go(page, `/admin/promotions/${promo.json.discount.id}`);
      eq(await page.getByTestId('video-link').inputValue(), clip, 'the form shows the saved video');
      await api.call('DELETE', `/admin/discounts/${promo.json.discount.id}`);
      await api.call('DELETE', `/admin/discounts/${bundle.json.discount.id}`);
      eq(
        (await api.call('GET', '/deals', null, { auth: false })).json.promotions.some(
          (one) => one.name === made.name,
        ),
        false,
        'cleaned up',
      );
    },
  );
});
