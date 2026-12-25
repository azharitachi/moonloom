// The three couriers' own web services, one adapter each. Every adapter has the same five calls:
//   book(cfg, parcel) -> { tracking, label }      track(cfg, tracking) -> { raw, history: [{ raw, at }] }
//   cancel(cfg, tracking)                          ping(cfg)  (is the login good?)       cities(cfg) -> [name]
// cfg = { mode, creds, settings, fetch }. Nothing here touches the shop's database.
//
// PostEx: documented publicly (token header, v3 create-order). TCS and Leopards: written from their merchant integration
// guides and partner libraries; field names should be confirmed with the courier's sandbox before going live (see README).
export class CourierError extends Error {
  constructor(message, { unreachable = false } = {}) {
    super(message);
    this.unreachable = unreachable;
  }
}

async function http(
  cfg,
  url,
  { method = 'GET', headers = {}, json, form, timeoutMs = 15000 } = {},
) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  const object = { Accept: 'application/json', ...headers };
  let body;
  if (json !== undefined) {
    object['Content-Type'] = 'application/json';
    body = JSON.stringify(json);
  } else if (form) {
    object['Content-Type'] = 'application/x-www-form-urlencoded';
    body = new URLSearchParams(
      Object.entries(form).map(([key, value]) => [key, String(value ?? '')]),
    ).toString();
  }
  try {
    const res = await (cfg.fetch || fetch)(url, {
      method,
      headers: object,
      body,
      signal: ctl.signal,
    });
    const raw = await res.text();
    let data = null;
    try {
      data = raw ? JSON.parse(raw) : null;
    } catch {
      data = { message: raw.slice(0, 300) };
    }
    return { status: res.status, ok: res.ok, data };
  } catch (error) {
    throw new CourierError(
      error?.name === 'AbortError'
        ? 'The courier did not answer in time.'
        : `Could not reach the courier: ${error.message}`,
      { unreachable: true },
    );
  } finally {
    clearTimeout(timer);
  }
}

const need = (cfg, key, label) => {
  const text = String(cfg.creds?.[key] ?? '').trim();
  if (!text) throw new CourierError(`${label} is not set. Add it in Couriers.`);
  return text;
};
const clean = (text, max = 200) =>
  String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
const kg = (grams) => Math.max(0.1, Math.round((Number(grams) || 500) / 100) / 10);
const normName = (text) =>
  String(text || '')
    .toLowerCase()
    .replace(/[^a-z]/g, '');

// ---- PostEx -----------------------------------------------------------------------------------------------------------------------
const postexBase = (cfg) =>
  String(cfg.settings?.api_url || 'https://api.postex.pk/services/integration/api/order').replace(
    /\/$/,
    '',
  );
const postexHead = (cfg) => ({ token: need(cfg, 'token', 'The PostEx API token') });
const postexOk = (response) => {
  const code = String(response.data?.statusCode ?? response.status);
  if (!response.ok || (code !== '200' && code !== '201'))
    throw new CourierError(
      clean(
        response.data?.statusMessage ||
          response.data?.message ||
          `PostEx said no (${response.status})`,
      ),
    );
  return response.data;
};

export const postex = {
  async cities(cfg) {
    const currentPostexOk = postexOk(
      await http(cfg, `${postexBase(cfg)}/v2/get-operational-city`, { headers: postexHead(cfg) }),
    );
    return (currentPostexOk.dist || [])
      .map((item) => item.operationalCityName || item.cityName || item.name)
      .filter(Boolean);
  },
  async ping(cfg) {
    await postex.cities(cfg);
  },
  async book(cfg, product) {
    const cities = await postex.cities(cfg);
    const city = cities.find((currentCity) => normName(currentCity) === normName(product.city));
    if (!city)
      throw new CourierError(
        `PostEx does not deliver to "${product.city}" (or the name is spelled differently).`,
      );
    const currentPostexOk = postexOk(
      await http(cfg, `${postexBase(cfg)}/v3/create-order`, {
        method: 'POST',
        headers: postexHead(cfg),
        json: {
          cityName: city,
          customerName: clean(product.name, 100),
          customerPhone: clean(product.phone, 20),
          deliveryAddress: clean(product.address, 250),
          invoiceDivision: 1,
          invoicePayment: product.cod,
          items: product.pieces,
          orderDetail: clean(product.summary, 250),
          orderRefNumber: product.reference,
          orderType: 'Normal',
          transactionNotes: clean(product.note, 200),
          pickupAddressCode: cfg.settings?.pickup_code || '',
        },
      }),
    );
    const tracking = currentPostexOk.dist?.trackingNumber;
    if (!tracking) throw new CourierError('PostEx accepted the order but sent no tracking number.');
    return { tracking: String(tracking), label: '' };
  },
  async track(cfg, tn) {
    const currentPostexOk = postexOk(
      await http(cfg, `${postexBase(cfg)}/v1/track-order/${encodeURIComponent(tn)}`, {
        headers: postexHead(cfg),
      }),
    );
    const hist = (currentPostexOk.dist?.transactionStatusHistory || []).map((item) => ({
      raw: clean(item.transactionStatusMessage || item.status),
      at: item.modifiedDatetime || item.dateTime || null,
    }));
    const raw = clean(currentPostexOk.dist?.transactionStatus || hist[hist.length - 1]?.raw || '');
    return { raw, history: hist };
  },
  async cancel(cfg, tn) {
    postexOk(
      await http(cfg, `${postexBase(cfg)}/v1/cancel-order`, {
        method: 'PUT',
        headers: postexHead(cfg),
        json: { trackingNumber: tn },
      }),
    );
  },
};

// ---- Leopards ---------------------------------------------------------------------------------------------------------------------
const leopardsBase = (cfg) =>
  String(
    cfg.settings?.api_url ||
      (cfg.mode === 'test'
        ? 'https://merchantapistaging.leopardscourier.com/api'
        : 'https://merchantapi.leopardscourier.com/api'),
  ).replace(/\/$/, '');
async function leopardsCall(cfg, name, fields = {}) {
  const currentHttp = await http(cfg, `${leopardsBase(cfg)}/${name}/format/json/`, {
    method: 'POST',
    form: {
      api_key: need(cfg, 'api_key', 'The Leopards API key'),
      api_password: need(cfg, 'api_password', 'The Leopards API password'),
      ...fields,
    },
  });
  const data = currentHttp.data || {};
  if (!currentHttp.ok || Number(data.status) !== 1)
    throw new CourierError(
      clean(
        typeof data.error === 'string' && data.error
          ? data.error
          : data.message || 'Leopards said no',
      ),
    );
  return data;
}
const leopardsCities = async (cfg) => {
  const currentLeopardsCall = await leopardsCall(cfg, 'getAllCities');
  return (currentLeopardsCall.city_list || []).map((item) => ({ id: item.id, name: item.name }));
};

export const leopards = {
  async cities(cfg) {
    return (await leopardsCities(cfg)).map((item) => item.name);
  },
  async ping(cfg) {
    await leopardsCities(cfg);
  },
  async book(cfg, product) {
    const list = await leopardsCities(cfg);
    const dest = list.find((item) => normName(item.name) === normName(product.city));
    if (!dest)
      throw new CourierError(
        `Leopards does not deliver to "${product.city}" (or the name is spelled differently).`,
      );
    const origin = String(cfg.settings?.origin_city || 'self').trim();
    const originId =
      origin === 'self'
        ? 'self'
        : (list.find(
            (item) => String(item.id) === origin || normName(item.name) === normName(origin),
          )?.id ?? origin);
    const currentLeopardsCall = await leopardsCall(cfg, 'bookPacket', {
      booked_packet_weight: Math.max(1, Number(product.grams) || 500),
      booked_packet_vol_weight_w: '',
      booked_packet_vol_weight_h: '',
      booked_packet_vol_weight_l: '',
      booked_packet_no_piece: product.pieces,
      booked_packet_collect_amount: product.cod,
      booked_packet_order_id: product.reference,
      origin_city: originId,
      destination_city: dest.id,
      shipment_name_eng: clean(product.sender.name, 100),
      shipment_email: clean(product.sender.email, 100),
      shipment_phone: clean(product.sender.phone, 20),
      shipment_address: clean(product.sender.address, 250),
      consignment_name_eng: clean(product.name, 100),
      consignment_email: clean(product.email, 100),
      consignment_phone: clean(product.phone, 20),
      consignment_address: clean(product.address, 250),
      special_instructions: clean(product.note, 200),
    });
    if (!currentLeopardsCall.track_number)
      throw new CourierError('Leopards accepted the parcel but sent no tracking number.');
    return {
      tracking: String(currentLeopardsCall.track_number),
      label: currentLeopardsCall.slip_link || '',
    };
  },
  async track(cfg, tn) {
    const currentLeopardsCall = await leopardsCall(cfg, 'trackBookedPacket', { track_numbers: tn });
    const pk = (currentLeopardsCall.packet_list || [])[0] || {};
    const hist = (pk['Tracking Detail'] || pk.tracking_detail || []).map((item) => ({
      raw: clean(`${item.Status || item.status || ''} ${item.Reason || item.reason || ''}`),
      at: item.Activity_Date || item.activity_date || null,
    }));
    return {
      raw: clean(pk.booked_packet_status || hist[hist.length - 1]?.raw || ''),
      history: hist,
    };
  },
  async cancel(cfg, tn) {
    await leopardsCall(cfg, 'cancelBookedPackets', { cancel_numbers: tn });
  },
};

// ---- TCS --------------------------------------------------------------------------------------------------------------------------
const tcsBase = (cfg) =>
  String(
    cfg.settings?.api_url ||
      (cfg.mode === 'test'
        ? 'https://devconnect.tcscourier.com/ecom/api'
        : 'https://ociconnect.tcscourier.com/ecom/api'),
  ).replace(/\/$/, '');
const tcsHead = (cfg) => ({ 'X-IBM-Client-Id': need(cfg, 'api_key', 'The TCS API key') });
const tcsLogin = (cfg) => ({
  userName: need(cfg, 'username', 'The TCS username'),
  password: need(cfg, 'password', 'The TCS password'),
});
// TCS answers in a few shapes; take the first consignment number we can find.
const tcsNumber = (data) =>
  data?.consignmentNumber ??
  data?.bookingReply?.result ??
  data?.data?.consignmentNumber ??
  data?.result ??
  null;
const tcsFail = (response) => {
  const data = response.data || {};
  const status = String(data.returnStatus?.status || data.status || '').toUpperCase();
  if (!response.ok || status === 'FAIL' || status === 'FAILED' || status === 'ERROR')
    throw new CourierError(
      clean(data.returnStatus?.message || data.message || `TCS said no (${response.status})`),
    );
  return data;
};
// the tracking answer is a list of steps somewhere inside; find objects that have a status and a date
function tcsSteps(node, out = []) {
  if (Array.isArray(node)) node.forEach((item) => tcsSteps(item, out));
  else if (node && typeof node === 'object') {
    const keys = Object.keys(node);
    const st = keys.find((key) =>
      /^(status|deliverystatus|statusdescription|activity)$/i.test(key),
    );
    const at = keys.find((key) => /(date|time)/i.test(key));
    if (st && typeof node[st] === 'string')
      out.push({ raw: clean(node[st]), at: at ? node[at] : null });
    else keys.forEach((key) => tcsSteps(node[key], out));
  }
  return out;
}

export const tcs = {
  async cities() {
    return []; // TCS takes the city by name; there is no list to check against
  },
  async ping(cfg) {
    const currentHttp = await http(cfg, `${tcsBase(cfg)}/authentication/token`, {
      method: 'POST',
      headers: tcsHead(cfg),
      json: tcsLogin(cfg),
    });
    if (!currentHttp.ok)
      throw new CourierError(
        clean(currentHttp.data?.message || `TCS rejected the login (${currentHttp.status})`),
      );
  },
  async book(cfg, product) {
    const currentHttp = await http(cfg, `${tcsBase(cfg)}/booking/create`, {
      method: 'POST',
      headers: tcsHead(cfg),
      json: {
        ...tcsLogin(cfg),
        costCenterCode: need(cfg, 'cost_center', 'The TCS cost center code'),
        consigneeName: clean(product.name, 100),
        consigneeAddress: clean(product.address, 250),
        consigneeMobNo: clean(product.phone, 20),
        consigneeEmail: clean(product.email, 100),
        originCityName: need({ creds: cfg.settings }, 'origin_city', 'The TCS origin city'),
        destinationCityName: clean(product.city, 60),
        pieces: product.pieces,
        weight: kg(product.grams),
        codAmount: product.cod,
        customerReferenceNo: product.reference,
        services: 'O',
        productDetails: clean(product.summary, 250),
        fragile: 'No',
        remarks: clean(product.note, 200),
        insuranceValue: 0,
      },
    });
    const currentTcsFail = tcsFail(currentHttp);
    const tracking = tcsNumber(currentTcsFail);
    if (!tracking)
      throw new CourierError(
        clean(currentTcsFail.message || 'TCS accepted the order but sent no consignment number.'),
      );
    return { tracking: String(tracking), label: '' };
  },
  async track(cfg, tn) {
    const currentHttp = await http(
      cfg,
      `${tcsBase(cfg)}/shipments/track?consignmentNo=${encodeURIComponent(tn)}`,
      {
        headers: tcsHead(cfg),
      },
    );
    const hist = tcsSteps(tcsFail(currentHttp));
    return { raw: hist[hist.length - 1]?.raw || '', history: hist };
  },
  async cancel(cfg, tn) {
    tcsFail(
      await http(cfg, `${tcsBase(cfg)}/booking/cancel`, {
        method: 'PUT',
        headers: tcsHead(cfg),
        json: { ...tcsLogin(cfg), consignmentNumber: tn },
      }),
    );
  },
};

// ---- the built-in test courier ("mock" mode of each courier) -----------------------------------------------------------------------
// Books instantly, never leaves the shop. Its parcels move only when the admin pushes them on (see service.advance).
export const mock = {
  async cities() {
    return [];
  },
  async ping() {},
  async book(cfg, item) {
    const text = String(Math.floor(1e9 + Math.random() * 9e9));
    return { tracking: `MK${text}`, label: '' };
  },
  async track(cfg, tn, row) {
    return { raw: row?.raw_status || 'Booked', history: [] };
  },
  async cancel() {},
};

export const ADAPTERS = { postex, tcs, leopards };
