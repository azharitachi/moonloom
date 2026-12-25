// Small shared pieces for the authority connectors. Nothing here depends on any one authority.
import { SetupError } from '../outbox/index.js';

export { SetupError };
export const MODES = ['mock', 'sandbox', 'production'];
export const MOCK_POS = '900001';

export const money2 = (number) => Math.round((Number(number) || 0) * 100) / 100;

// Pakistan time (UTC+5) as the authorities want it: 2026-01-21 11:15:58
export const pkTime = (iso) =>
  new Date(new Date(iso).getTime() + 5 * 3600 * 1000).toISOString().slice(0, 19).replace('T', ' ');

export const need = (value, msg) => {
  if (!value) throw new SetupError(msg);
  return value;
};
export const str = (value, number) => String(value ?? '').slice(0, number);
export const near = (value, other) => Math.abs(Number(value) - Number(other)) < 0.011;
export const digits = (number) =>
  String(Math.floor(Math.random() * 10 ** number)).padStart(number, '0');

// The answers every authority can give that are not about the invoice itself.
const authFail = (res) =>
  res.status === 401 || res.status === 403
    ? {
        ok: false,
        auth: true,
        code: String(res.status),
        message:
          'The authority did not accept the credentials. Check them and the mode (sandbox or production).',
      }
    : null;
const serverFail = (res) =>
  res.status >= 500
    ? {
        ok: false,
        retry: true,
        code: String(res.status),
        message: 'The authority had a problem on its side.',
      }
    : null;
export const commonFail = (res) => authFail(res) || serverFail(res);
