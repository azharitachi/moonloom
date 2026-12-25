// The one place that knows which authorities exist. To add one: write api/services/authority/authorities/<name>.js
// (see pra.js for the shape) and add it to the list below. Nothing else changes.
import kpra from './authorities/kpra.js';
import pra from './authorities/pra.js';
import srb from './authorities/srb.js';

export const ALL = [pra, srb, kpra];
const byProvince = new Map(ALL.map((item) => [item.province, item]));
const byCode = new Map(ALL.map((item) => [item.code, item]));

export const forCode = (code) => byCode.get(code) || null;
const forProvince = (province) => byProvince.get(province) || null;

// The authority for a store's tax setting, or null (federal and ICT use FBR; Balochistan has no public interface).
export const authorityOf = (tax) => (tax?.mode === 'provincial' ? forProvince(tax.province) : null);
