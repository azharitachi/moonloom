// Checks for request fields (text, email, phone, number, money, flag). Each throws a clear 400 message or returns a clean value.
import { badRequest } from './http.js';
import { LIMITS } from './limits.js';

export function text(value, name, { min = 1, max = 500, required = true } = {}) {
  const content = typeof value === 'string' ? value.trim() : '';
  if (!content) {
    if (required) throw badRequest(`${name} is required`);
    return '';
  }
  if (content.length < min || content.length > max)
    throw badRequest(
      min <= 1
        ? `${name} can be at most ${max} characters`
        : `${name} must be ${min}-${max} characters`,
    );
  return content;
}

export function email(value) {
  const lowerCase = text(value, 'Email', { max: LIMITS.email }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lowerCase)) throw badRequest('Invalid email address');
  return lowerCase;
}

export function phone(value) {
  const content = text(value, 'Phone', { max: LIMITS.phone });
  const digits = content.replace(/\D/g, '');
  const pakistani = digits.startsWith('03') && digits.length !== 11; // 0300 1234567
  if (!/^[0-9+\-\s]{7,20}$/.test(content) || digits.length < 7 || digits.length > 15 || pakistani)
    throw badRequest('Enter a phone number like 0300 1234567');
  return content;
}

export function int(value, name, { min = 0, max = 1_000_000_000 } = {}) {
  const number = Number(value);
  if (!Number.isInteger(number) || number < min || number > max) {
    throw badRequest(`${name} must be a whole number between ${min} and ${max}`);
  }
  return number;
}

export function password(value) {
  const { min, max } = LIMITS.password;
  if (typeof value !== 'string' || value.length < min)
    throw badRequest(`Password must be at least ${min} characters`);
  if (value.length > max) throw badRequest(`Password can be at most ${max} characters`);
  return value;
}

// Money in whole rupees, capped so a typo like an extra zero is caught.
export const money = (value, name, { min = 1, max = LIMITS.price } = {}) =>
  int(value, name, { min, max });

export const flag = (value) => (value ? 1 : 0);
