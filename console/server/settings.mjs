// Which Console settings may be saved, and the safe view of them shown on the page.
import { cleanDomain, validDomain } from './lib/domain.mjs';
import { cleanProject } from './lib/neon.mjs';
import { loadSettings } from '../../scripts/lib/customers.mjs';
import { UserError } from '../../scripts/lib/subscription-core.mjs';

export const pickSettings = (body) => {
  const out = Object.fromEntries(
    ['support_name', 'support_email', 'support_phone', 'support_whatsapp', 'support_hours', 'tz']
      .filter((item) => body[item] !== undefined)
      .map((item) => [item, String(body[item]).trim()]),
  );
  if (body.domain !== undefined) {
    const domain = cleanDomain(body.domain);
    if (domain && !validDomain(domain))
      throw new UserError('The domain does not look right. Use something like keeptab.app');
    out.domain = domain;
  }
  if (typeof body.cfToken === 'string' && body.cfToken.trim()) out.cfToken = body.cfToken.trim(); // empty = keep the saved one
  if (body.clearCfToken) out.cfToken = '';
  if (typeof body.cfAccount === 'string') {
    const lowerCase = body.cfAccount.trim().toLowerCase();
    if (lowerCase && !/^[0-9a-f]{32}$/.test(lowerCase))
      throw new UserError(
        'The account ID is 32 letters and numbers (0-9, a-f). Copy it from Cloudflare.',
      );
    out.cfAccount = lowerCase;
  }
  if (body.neonProject !== undefined) out.neonProject = cleanProject(body.neonProject);
  if (typeof body.neonKey === 'string' && body.neonKey.trim()) out.neonKey = body.neonKey.trim();
  if (body.clearNeonKey) out.neonKey = '';
  // billing: who the invoices come from, how customers pay, and the email service that sends them
  for (const item of ['bill_business', 'bill_address', 'bill_payment', 'bill_note'])
    if (body[item] !== undefined) out[item] = String(body[item]).trim().slice(0, 600);
  if (body.bill_email !== undefined) {
    const text = String(body.bill_email).trim();
    if (text && !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(text))
      throw new UserError('The billing email does not look right.');
    out.bill_email = text;
  }
  for (const item of ['bill_currency', 'bill_prefix', 'bill_receipt_prefix'])
    if (body[item] !== undefined) out[item] = String(body[item]).trim().slice(0, 12);
  // WhatsApp: what one credit (one message) costs a store, in the billing currency
  if (body.wa_credit_price !== undefined) {
    const price = Number(String(body.wa_credit_price).trim());
    if (
      String(body.wa_credit_price).trim() !== '' &&
      (!Number.isFinite(price) || price < 0 || price > 100000)
    )
      throw new UserError(
        'The price of a credit does not look right. Use a number such as 6 or 7.5.',
      );
    out.wa_credit_price = String(body.wa_credit_price).trim() === '' ? '' : String(price);
  }
  // WhatsApp delivery reports (one Meta app for all stores): the app secret signs them, the check word lets Meta verify the address
  if (typeof body.waAppSecret === 'string' && body.waAppSecret.trim())
    out.waAppSecret = body.waAppSecret.trim();
  if (body.clearWaAppSecret) out.waAppSecret = '';
  if (body.wa_verify_token !== undefined) {
    const word = String(body.wa_verify_token).trim();
    if (word && !/^[\w.-]{6,80}$/.test(word))
      throw new UserError(
        'The check word must be 6 to 80 letters, numbers, dots, dashes or underscores.',
      );
    out.wa_verify_token = word;
  }
  if (typeof body.resendKey === 'string' && body.resendKey.trim())
    out.resendKey = body.resendKey.trim();
  if (body.clearResendKey) out.resendKey = '';
  return out;
};

// the Cloudflare access token is never sent back to the page
export const safeSettings = () => {
  const { cfToken, neonKey, resendKey, waAppSecret, ...rest } = loadSettings();
  return {
    ...rest,
    cfTokenSet: !!cfToken,
    neonKeySet: !!neonKey,
    resendKeySet: !!resendKey,
    waAppSecretSet: !!waAppSecret,
  };
};
