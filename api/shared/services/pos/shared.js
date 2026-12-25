// Limits and small helpers the till files share.
import { badRequest } from '../../lib/http.js';

export const METHODS = ['cash', 'card', 'wallet'];

export const PAPERS = ['58mm', '80mm', 'A4'];

const MAX_MONEY = 10_000_000;

export const MAX_LINES = 100;

export const MAX_QTY = 1000;

export const PIN_TRIES = 5;

export const PIN_WINDOW_MS = 15 * 60 * 1000;

export const intIn = (text, name, { min = 0, max = MAX_MONEY } = {}) => {
  const number = typeof text === 'string' && text.trim() !== '' ? Number(text) : text;
  if (!Number.isInteger(number) || number < min || number > max)
    throw badRequest(`${name} must be a whole number between ${min} and ${max}`);
  return number;
};

export const cleanText = (text, name, { max, required = false } = {}) => {
  const content = typeof text === 'string' ? text.trim() : '';
  if (!content && required) throw badRequest(`${name} is required`);
  if (content.length > max) throw badRequest(`${name} can be at most ${max} characters`);
  return content;
};

export const sum = (list, callback) =>
  list.reduce((total, item) => total + Number(callback(item) || 0), 0);
