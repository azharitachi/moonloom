// A rough monthly Cloudflare bill for ONE store, worked out when the store is created.
// Prices are Cloudflare's list prices (checked 27 Nov 2026) and change: the figures are an estimate, and the real bill is in Cloudflare → Billing.
// The usage numbers per visit and per order are assumptions (see ASSUME); they are shown to the person so they can be corrected.
export const RATES = {
  checked: '2026-11-27',
  workersPlan: 5, // USD per month for the whole account, however many stores
  workers: {
    includedRequests: 10e6,
    perMillionRequests: 0.3,
    includedCpuMs: 30e6,
    perMillionCpuMs: 0.02,
  },
  d1: {
    includedReads: 25e9,
    perMillionReads: 0.001,
    includedWrites: 50e6,
    perMillionWrites: 1,
    includedGb: 5,
    perGb: 0.75,
  },
  r2: {
    includedGb: 10,
    perGb: 0.015,
    includedA: 1e6,
    perMillionA: 4.5,
    includedB: 10e6,
    perMillionB: 0.36,
  },
};
const ASSUME = {
  pagesPerVisit: 5, // pages a shopper opens per visit
  apiCallsPerPage: 4, // Worker calls behind each page (static files are free and not counted)
  cpuMsPerRequest: 7, // CPU time of one call
  rowsReadPerRequest: 60,
  rowsWrittenPerOrder: 40, // order, lines, stock moves, history
  staffRequestsPerDay: 150, // the owner and staff working in the admin and till
  dbKbPerProduct: 3,
  dbKbPerOrder: 8,
  imageViewsPerPage: 6, // photos fetched from storage per page (the rest come from the browser cache)
  cacheHit: 0.7, // share of photo views served from Cloudflare's cache without touching storage
  avgImageKb: 150,
};
const num = (value, data) =>
  Number.isFinite(Number(value)) && Number(value) >= 0 ? Number(value) : data;
const r2 = (number) => Math.round(number * 100) / 100;
const over = (used, included, perMillion) => (Math.max(0, used - included) / 1e6) * perMillion;

// in: { visitorsPerDay, ordersPerDay, products, photosPerProduct, maxRequestsPerDay (0 = no cap) }
export function estimate(input = {}, assume = ASSUME, rates = RATES) {
  const visitors = num(input.visitorsPerDay, 300);
  const orders = num(input.ordersPerDay, 20);
  const products = num(input.products, 500);
  const photos = num(input.photosPerProduct, 3);
  const cap = num(input.maxRequestsPerDay, 0);
  const days = 30;

  let reqPerDay =
    visitors * assume.pagesPerVisit * assume.apiCallsPerPage +
    orders * 6 +
    assume.staffRequestsPerDay;
  const capped = cap > 0 && reqPerDay > cap;
  if (capped) reqPerDay = cap; // the store's own daily limit stops anything above it
  const requests = reqPerDay * days;
  const cpuMs = requests * assume.cpuMsPerRequest;
  const reads = requests * assume.rowsReadPerRequest;
  const writes = orders * days * assume.rowsWrittenPerOrder;
  const dbGb = (products * assume.dbKbPerProduct + orders * 365 * assume.dbKbPerOrder) / 1e6; // a year of orders
  const imgGb = (products * photos * assume.avgImageKb) / 1e6;
  const pageViews =
    Math.min(visitors * assume.pagesPerVisit, reqPerDay / assume.apiCallsPerPage) * days;
  const classB = pageViews * assume.imageViewsPerPage * (1 - assume.cacheHit);
  const classA = products * photos * 2 + orders * days * 0.2; // uploads, plus the odd receipt or proof

  // price at list rates, no free allowance: what this store adds to an account whose allowances are already used up
  const add = {
    workers:
      (requests / 1e6) * rates.workers.perMillionRequests +
      (cpuMs / 1e6) * rates.workers.perMillionCpuMs,
    d1:
      (reads / 1e6) * rates.d1.perMillionReads +
      (writes / 1e6) * rates.d1.perMillionWrites +
      dbGb * rates.d1.perGb,
    r2:
      imgGb * rates.r2.perGb +
      (classA / 1e6) * rates.r2.perMillionA +
      (classB / 1e6) * rates.r2.perMillionB,
  };
  // the same store alone on a new account: the free allowances apply and the account pays the monthly plan
  const alone = {
    workers:
      over(requests, rates.workers.includedRequests, rates.workers.perMillionRequests) +
      over(cpuMs, rates.workers.includedCpuMs, rates.workers.perMillionCpuMs),
    d1:
      over(reads, rates.d1.includedReads, rates.d1.perMillionReads) +
      over(writes, rates.d1.includedWrites, rates.d1.perMillionWrites) +
      Math.max(0, dbGb - rates.d1.includedGb) * rates.d1.perGb,
    r2:
      Math.max(0, imgGb - rates.r2.includedGb) * rates.r2.perGb +
      over(classA, rates.r2.includedA, rates.r2.perMillionA) +
      over(classB, rates.r2.includedB, rates.r2.perMillionB),
  };
  const sum = (object) => object.workers + object.d1 + object.r2;
  // the most the daily limit lets the store cost: every day busy enough to reach it
  let atLimit = null;
  if (cap > 0 && !input._ceiling) {
    const perVisitor = assume.pagesPerVisit * assume.apiCallsPerPage;
    const visitorsAtCap = Math.max(0, (cap - orders * 6 - assume.staffRequestsPerDay) / perVisitor);
    const currentEstimate = estimate(
      { ...input, visitorsPerDay: visitorsAtCap, _ceiling: true },
      assume,
      rates,
    );
    atLimit = {
      requestsPerMonth: currentEstimate.usage.requestsPerMonth,
      added: currentEstimate.added.total,
      alone: currentEstimate.alone.total,
    };
  }
  return {
    atLimit,
    currency: 'USD',
    pricesChecked: rates.checked,
    usage: {
      requestsPerMonth: Math.round(requests),
      capped,
      rowsReadPerMonth: Math.round(reads),
      rowsWrittenPerMonth: Math.round(writes),
      databaseGb: r2(dbGb),
      photoGb: r2(imgGb),
      photoReadsPerMonth: Math.round(classB),
    },
    // what this store adds to an account that already pays for Cloudflare
    added: {
      workers: r2(add.workers),
      database: r2(add.d1),
      photos: r2(add.r2),
      total: r2(sum(add)),
    },
    // what it would cost as your only store: the account's monthly plan plus anything past the allowances
    alone: {
      plan: rates.workersPlan,
      usage: r2(sum(alone)),
      total: r2(rates.workersPlan + sum(alone)),
    },
    assumptions: {
      'pages per visit': assume.pagesPerVisit,
      'server calls per page': assume.apiCallsPerPage,
      'CPU time per call (ms)': assume.cpuMsPerRequest,
      'database rows read per call': assume.rowsReadPerRequest,
      'database rows written per order': assume.rowsWrittenPerOrder,
      'photo size (KB)': assume.avgImageKb,
      'photo views served from cache': `${Math.round(assume.cacheHit * 100)}%`,
    },
  };
}
