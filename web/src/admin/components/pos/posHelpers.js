// Small helpers the till screens share: ids, option text, image address, and what looks like a barcode.
import { variantText } from '../../../shared/lib/options.js';

export const newId = () =>
  crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;

export const optText = (index) => variantText(index, ' / ');

export const imgOf = (image) =>
  typeof image === 'string' ? image : image?.url || image?.src || null;
