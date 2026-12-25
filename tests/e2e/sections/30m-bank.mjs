import {
  RUN,
  addFirstAvailable,
  adminLogin,
  api,
  eq,
  fill,
  go,
  ok,
  productsApi,
  section,
  step,
} from '../harness.mjs';

// Bank transfer: the store enters its account and where receipts go; shoppers see them at checkout and on the order page.
section('bank', async (page) => {
  await step(page, 'the store saves its bank details and they are checked', async () => {
    const bad = await api.call('PUT', '/admin/settings', { receipt_email: 'not an email' });
    eq(bad.status, 400, 'a receipt email that is not an email is refused');
    const badPhone = await api.call('PUT', '/admin/settings', { receipt_whatsapp: '12' });
    eq(badPhone.status, 400, 'a receipt number that is too short is refused');
    const saved = await api.call('PUT', '/admin/settings', {
      bank_name: 'Meezan Bank',
      bank_title: 'Moonloom Traders',
      bank_number: '0123456789012',
      bank_iban: 'PK36MEZN0001230123456789',
      bank_branch: 'Gulberg, Lahore',
      bank_other: 'Easypaisa 0300 1234567',
      receipt_whatsapp: '+92 300 7654321',
      receipt_email: 'payments@example.com',
    });
    eq(saved.status, 200, JSON.stringify(saved.json));
    eq(saved.json.settings.receipt_whatsapp, '923007654321', 'the number is saved as digits');
    const pub = (await api.call('GET', '/settings', null, { auth: false })).json;
    eq(pub.bank.number, '0123456789012', 'shoppers get the account');
    eq(pub.bank.receiptWhatsapp, '923007654321', 'and where to send the receipt');
  });

  await step(
    page,
    'checkout shows the account, the order page shows it with the receipt buttons',
    async () => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.addInitScript(() => localStorage.setItem('ml_cart_open', '0'));
      const prods = (await productsApi()).products || (await productsApi()).items;
      await addFirstAvailable(
        page,
        prods.find((item) => !item.rx_required && item.stock !== 0)?.slug || prods[0].slug,
      );
      await go(page, '/checkout');
      await fill(page, 'Full name', 'Bank Buyer');
      await fill(page, 'Phone / WhatsApp', '03005550177');
      await fill(page, 'Email', `bank.${RUN}@example.com`);
      await fill(page, 'Street address', '3 Bank Street');
      await fill(page, 'City', 'Lahore');
      await page.getByText('Bank transfer').first().click();
      await page.getByTestId('bank-details').waitFor();
      ok(
        /0123456789012/.test(await page.getByTestId('bank-details').innerText()),
        'the account number shows at checkout',
      );
      if (process.env.E2E_SHOTS)
        await page.screenshot({
          path: `${process.env.E2E_SHOTS}/checkout-bank.png`,
          fullPage: true,
        });
      await page.getByRole('button', { name: 'Place order' }).click();
      await page.waitForURL(/\/order\//);
      await page.getByTestId('bank-details').waitFor();
      const text = await page.getByTestId('bank-details').innerText();
      ok(
        /PK36MEZN0001230123456789/.test(text) && /Reference/.test(text),
        'IBAN and the order number as reference',
      );
      const number = decodeURIComponent(new URL(page.url()).pathname.split('/').pop());
      const wa = await page.getByTestId('receipt-whatsapp').getAttribute('href');
      ok(
        wa.includes('wa.me/923007654321') && wa.includes(encodeURIComponent(number)),
        `WhatsApp link carries the order number: ${wa}`,
      );
      const mail = await page.getByTestId('receipt-email').getAttribute('href');
      ok(mail.startsWith('mailto:payments@example.com'), mail);
      if (process.env.E2E_SHOTS)
        await page.screenshot({ path: `${process.env.E2E_SHOTS}/order-bank.png`, fullPage: true });
      await page.setViewportSize({ width: 1280, height: 800 });
      await adminLogin(page);
      await go(page, '/admin/settings');
      await page.getByLabel('Account number').scrollIntoViewIfNeeded();
      if (process.env.E2E_SHOTS)
        await page.screenshot({ path: `${process.env.E2E_SHOTS}/admin-bank-settings.png` });
    },
  );

  await step(page, 'with no account entered, shoppers are told it will be sent', async () => {
    await api.call('PUT', '/admin/settings', {
      bank_name: '',
      bank_title: '',
      bank_number: '',
      bank_iban: '',
      bank_branch: '',
      bank_other: '',
      receipt_whatsapp: '',
      receipt_email: '',
    });
    const pub = (await api.call('GET', '/settings', null, { auth: false })).json;
    eq(pub.bank, null, 'nothing is shown');
  });
});
