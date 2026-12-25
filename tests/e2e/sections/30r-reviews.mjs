import { mkdirSync } from 'node:fs';
import {
  RUN,
  adminLogin,
  api,
  cartCount,
  eq,
  go,
  ok,
  productsApi,
  section,
  shopperLogin,
  step,
  toastSeen,
} from '../harness.mjs';

// Product reviews (stars and a comment), the limits on writing them, the "Top rated" order, the admin's hide and delete,
// and the extras on the product page (save badge, photo viewer, slim buy bar, delivery notes).
section('reviews', async (page) => {
  const shown = (await productsApi()).items.filter(
    (item) => !item.upcoming && item.total_stock > 0 && !item.price_tba,
  );
  ok(shown.length >= 6, `the test store needs 6 products on sale, found ${shown.length}`);
  const [first, second, third, fourth] = shown;
  const as = (token) => ({ auth: false, headers: { authorization: `Bearer ${token}` } });
  const review = (slug, body, token) =>
    api.call('POST', `/products/${slug}/reviews`, body, token ? as(token) : { auth: false });
  const listOf = async (slug) =>
    (await api.call('GET', `/products/${slug}/reviews`, null, { auth: false })).json;
  const person = async (name) => {
    const body = {
      name,
      email: `${name.toLowerCase().replace(/\W+/g, '.')}.${RUN}@example.com`,
      phone: '03005550177',
      password: 'Passw0rd!x',
    };
    const made = await api.call('POST', '/auth/register', body, { auth: false });
    ok(made.json?.token, `${name}: ${made.status}`);
    return { ...body, token: made.json.token };
  };
  // choose the first option that is in stock in every option group, like a shopper would
  const chooseOptions = async () => {
    for (const row of await page.locator('.chip-row').all()) {
      const chip = row.locator('button:not([disabled]):not(.disabled)').first();
      if (await chip.count()) await chip.click();
    }
  };
  const shots = process.env.E2E_SHOTS; // set E2E_SHOTS=<folder> to also save screenshots of the screens
  if (shots) mkdirSync(shots, { recursive: true });
  const shot = async (name, options = {}) => {
    if (shots) await page.screenshot({ path: `${shots}/${name}.png`, ...options });
  };
  const dialog = () => page.getByRole('dialog').last();
  const stars = (count) => dialog().getByRole('radio', { name: `${count} stars` });

  await step(page, 'a product with no reviews invites the first one', async () => {
    await go(page, `/product/${first.slug}`);
    await page.getByTestId('rating-line').getByText('No reviews yet').waitFor();
    await page.getByTestId('reviews').getByText('Be the first').waitFor();
  });

  await step(page, 'a guest writes a review in the side panel and has to type a name', async () => {
    await page.getByTestId('write-review').click();
    await dialog().getByText('Write a review').first().waitFor();
    ok(await dialog().locator('label.field', { hasText: 'Your name' }).count(), 'name field');
    await page.getByRole('button', { name: 'Post review' }).click();
    await dialog().getByText('Choose a star rating.').waitFor();
    await stars(4).click();
    await dialog().locator('textarea').fill('Lovely fit and the delivery was quick.');
    await shot('02-write-a-review-panel');
    await page.getByRole('button', { name: 'Post review' }).click();
    await dialog().getByText('Name is required').waitFor(); // a guest cannot post without a name
    await dialog()
      .locator('label.field', { hasText: 'Your name' })
      .locator('input')
      .fill('Guesty Visitor');
    await page.getByRole('button', { name: 'Post review' }).click();
    await toastSeen(page, 'Your review is on the page');
  });

  await step(
    page,
    'the review shows the name, stars and date, and the rating updates',
    async () => {
      const item = page.getByTestId('review-item').first();
      await item.getByText('Guesty Visitor').waitFor();
      await item.getByText('Lovely fit and the delivery was quick.').waitFor();
      await item.locator('.stars').waitFor();
      eq((await page.getByTestId('review-average').textContent()).trim(), '4.0', 'average');
      const line = await page.getByTestId('rating-line').textContent();
      ok(/4\.0/.test(line) && /1 review\b/.test(line), `rating line: ${line}`);
    },
  );

  await step(page, 'a guest can review a product once a day, and links are refused', async () => {
    const again = await review(first.slug, {
      name: 'Guesty Visitor',
      rating: 3,
      comment: 'Second try on the same one',
    });
    eq(again.status, 429, 'second review of the same product');
    ok(/already reviewed/i.test(again.json.error || again.json.message), 'says why');
    const link = await review(second.slug, {
      name: 'Spammer',
      rating: 5,
      comment: 'Buy now at www.cheap-pills.com',
    });
    eq(link.status, 400, 'a link in the review');
    const wrong = await review(second.slug, {
      name: 'Odd Rating',
      rating: 6,
      comment: 'Six stars out of five',
    });
    eq(wrong.status, 400, 'a rating above 5');
  });

  const one = await person('Reviewer One');
  await step(page, 'a signed-in shopper has no name field, the account name is used', async () => {
    await shopperLogin(page, one);
    await go(page, `/product/${second.slug}`);
    await page.getByTestId('write-review').click();
    await dialog().getByText('Posting as').waitFor();
    eq(await dialog().locator('label.field', { hasText: 'Your name' }).count(), 0, 'no name field');
    await stars(5).click();
    await dialog().locator('textarea').fill('Exactly as pictured. Would buy again.');
    await page.getByRole('button', { name: 'Post review' }).click();
    await toastSeen(page, 'Your review is on the page');
    await page.getByTestId('review-item').first().getByText('Reviewer One').waitFor();
    eq(await page.getByText('Verified purchase').count(), 0, 'not bought yet, so no tag');
  });

  await step(
    page,
    'a name sent by a signed-in shopper is ignored, and a buyer gets "Verified purchase"',
    async () => {
      const detail = (await api.call('GET', `/products/${third.slug}`, null, { auth: false })).json
        .product;
      const variant = detail.variants.find((item) => item.stock > 0);
      const order = await api.call(
        'POST',
        '/orders',
        {
          customer: { name: one.name, email: one.email, phone: one.phone },
          shipping: { address: '1 Test Road', city: 'Lahore' },
          paymentMethod: 'cod',
          items: [{ variantId: variant.id, qty: 1 }],
        },
        as(one.token),
      );
      ok(order.status === 201, `order: ${order.status} ${JSON.stringify(order.json)}`);
      const posted = await review(
        third.slug,
        { name: 'Somebody Else', rating: 5, comment: 'Bought it, loved it.' },
        one.token,
      );
      eq(posted.status, 201, 'review by the buyer');
      eq(posted.json.review.author, 'Reviewer One', 'the account name, not the typed one');
      eq(posted.json.review.verified, true, 'verified purchase');
      const onB = (await listOf(second.slug)).items.find((item) => item.author === 'Reviewer One');
      eq(onB.verified, false, 'a product they did not buy');
    },
  );

  const two = await person('Reviewer Two');
  await step(page, 'one person gets 3 reviews an hour and one review per product', async () => {
    eq(
      (await review(first.slug, { rating: 5, comment: 'Great quality for the price' }, two.token))
        .status,
      201,
      'first on A',
    );
    const again = await review(
      first.slug,
      { rating: 4, comment: 'Changed my mind a bit' },
      two.token,
    );
    eq(again.status, 429, 'same product again');
    ok(/already reviewed/i.test(again.json.error || again.json.message), 'says why');
    eq(
      (await review(second.slug, { rating: 5, comment: 'Soft fabric, true to size' }, two.token))
        .status,
      201,
      'on B',
    );
    eq(
      (await review(third.slug, { rating: 5, comment: 'Arrived well packed' }, two.token)).status,
      201,
      'on C',
    );
    const flood = await review(
      fourth.slug,
      { rating: 5, comment: 'Fourth one in the same hour' },
      two.token,
    );
    eq(flood.status, 429, 'the fourth in an hour');
    ok(
      /3 reviews an hour/.test(flood.json.error || flood.json.message),
      `says the limit: ${JSON.stringify(flood.json)}`,
    );
  });

  await step(page, 'ratings decide the "Top rated" and "Most reviewed" order', async () => {
    const three = await person('Reviewer Three');
    eq(
      (await review(second.slug, { rating: 5, comment: 'Third happy customer here' }, three.token))
        .status,
      201,
      'third on B',
    );
    const order = async (sort) =>
      (
        await api.call('GET', `/products?sort=${sort}&limit=6`, null, { auth: false })
      ).json.items.map((item) => item.slug);
    const top = await order('top_rated');
    eq(
      top.slice(0, 3).join(),
      [second.slug, third.slug, first.slug].join(),
      'top rated: B (3 reviews, 5 stars), C (two 5s), A (4 and 5)',
    );
    eq(
      (await order('most_reviewed')).slice(0, 2).join(),
      [second.slug, third.slug].join(),
      'most reviewed',
    );
    await go(page, '/shop?sort=top_rated');
    const card = page.locator('.pcard, .prow').first();
    await card.waitFor();
    ok(
      (await card.getAttribute('href')).endsWith(second.slug),
      'the best reviewed product is first in the shop',
    );
    await card.locator('.pcard-rating').getByText('(3)').waitFor();
    await shot('05-shop-top-rated');
  });

  await step(page, 'the product page tells search engines the rating', async () => {
    await go(page, `/product/${second.slug}`);
    const data = JSON.parse(
      await page.locator('script[type="application/ld+json"]').first().textContent(),
    );
    eq(data.aggregateRating.ratingValue, 5, 'rating value');
    eq(data.aggregateRating.reviewCount, 3, 'review count');
    const bars = page.locator('.reviews-bars li').first();
    await bars.getByText('3', { exact: true }).waitFor(); // the 5-star row counts all three
    await shot('01-product-page-with-reviews', { fullPage: true });
  });

  await step(
    page,
    'the admin can hide a review (it stops counting), show it again, or delete it',
    async () => {
      await adminLogin(page);
      await go(page, '/admin/reviews');
      const row = page.getByRole('row', { name: /Guesty Visitor/ });
      await row.waitFor();
      await shot('06-admin-reviews');
      await row.getByRole('button', { name: 'Hide' }).click();
      await toastSeen(page, 'Review hidden');
      eq((await listOf(first.slug)).summary.count, 1, 'a hidden review no longer counts');
      ok(
        !(await listOf(first.slug)).items.some((item) => item.author === 'Guesty Visitor'),
        'hidden review is not listed',
      );
      await page
        .getByRole('row', { name: /Guesty Visitor/ })
        .getByRole('button', { name: 'Show' })
        .click();
      await toastSeen(page, 'shown again');
      eq((await listOf(first.slug)).summary.count, 2, 'counts again');
      await page
        .getByRole('row', { name: /Guesty Visitor/ })
        .getByRole('button', { name: 'Delete' })
        .click();
      await page.getByRole('button', { name: 'Delete review' }).click();
      await toastSeen(page, 'Review deleted');
      eq((await listOf(first.slug)).summary.count, 1, 'deleted for good');
    },
  );

  await step(
    page,
    'the product page has a breadcrumb to the product, and delivery notes',
    async () => {
      await go(page, `/product/${second.slug}`);
      await page.locator('.crumbs').getByText(second.name).waitFor();
      const trust = page.getByTestId('trust');
      await trust.getByText('Cash on delivery available').waitFor();
      await trust.getByText('Track your order').waitFor();
    },
  );

  await step(page, 'a discounted product shows how much the shopper saves', async () => {
    const sale = shown.find((item) => item.compare_at_price > item.price);
    if (!sale) return console.log('  (no discounted product in this store: skipped)');
    await go(page, `/product/${sale.slug}`);
    await chooseOptions();
    const text = await page.getByTestId('save-badge').textContent();
    ok(/Save .*\d.* · \d+% off/.test(text), `save badge: ${text}`);
  });

  await step(page, 'a photo opens large, moves with the arrows, and Escape closes it', async () => {
    const withPhotos = shown.find((item) => item.images?.length);
    if (!withPhotos) return console.log('  (no product with photos in this store: skipped)');
    await go(page, `/product/${withPhotos.slug}`);
    await page.locator('.gallery-track img').first().click();
    const viewer = page.getByRole('dialog', { name: /photos/ });
    await viewer.waitFor();
    await shot('03-photo-viewer');
    if (withPhotos.images.length > 1) {
      await viewer.getByLabel('Next photo').click();
      await viewer.getByText(/^2 \//).waitFor();
    }
    await page.keyboard.press('Escape');
    await viewer.waitFor({ state: 'detached' });
  });

  await step(page, 'a slim buy bar appears once the main buy button is scrolled away', async () => {
    await go(page, `/product/${second.slug}`);
    eq(await page.getByTestId('sticky-buy').count(), 0, 'not shown at the top of the page');
    await chooseOptions();
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    const bar = page.getByTestId('sticky-buy');
    await bar.waitFor();
    await shot('04-slim-buy-bar');
    const before = await cartCount(page);
    await bar
      .getByRole('button', { name: 'Add to cart' })
      .click({ timeout: 6000 })
      .catch((error) => {
        console.log(error.message);
        throw error;
      });
    await page.waitForFunction(
      (number) =>
        Number(
          (document
            .querySelector('[aria-label^="Cart,"]')
            ?.getAttribute('aria-label')
            .match(/(\d+) items?/) || [0, 0])[1],
        ) > number,
      before,
    );
  });
});
