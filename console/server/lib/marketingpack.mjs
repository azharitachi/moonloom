// The ready-to-use campaign for one marketing request: every value to type into the ad tools, the ad texts, the link with
// tracking, and the rules for moving money to what works. Nothing here is guessed at run time: the person running the ads
// copies it across.
const SHORT = (id) => String(id).slice(0, 8);
const money = (value) => Number(value).toLocaleString('en-PK');

// What to say, by what the owner asked for. `item` is the product (name, price) when one was chosen.
function words(request, store, item) {
  const name = item?.name || request.target_name;
  const price = item?.price ? ` from Rs. ${money(item.price)}` : '';
  if (request.goal === 'offer')
    return [
      {
        headline: `${name}: limited time offer`,
        text: `${name} is on offer at ${store.name} for a short time. See the deal and order online.`,
      },
      {
        headline: `Deal on now at ${store.name}`,
        text: `Save on ${name}. Order online and get it delivered. The offer ends soon.`,
      },
    ];
  if (request.goal === 'new')
    return [
      {
        headline: `New at ${store.name}`,
        text: `${name} has just arrived${price}. Be one of the first to get it.`,
      },
      {
        headline: `Just in: ${name}`,
        text: `Now at ${store.name}${price}. Order online, delivered to your door.`,
      },
    ];
  return [
    {
      headline: `${name}${price}`,
      text: `Order ${name} from ${store.name}. Easy ordering online, delivered to your door.`,
    },
    {
      headline: `Shop ${store.name}`,
      text: `${name} and more at ${store.name}. See what is new and order today.`,
    },
  ];
}

const where = (request, store, item) => {
  const base = store.url.replace(/\/+$/, '');
  if (request.target_kind === 'product' && item?.slug) return `${base}/product/${item.slug}`;
  if (request.target_kind === 'promotion') return `${base}/deals`;
  return base;
};
const track = (url, source, request) =>
  `${url}${url.includes('?') ? '&' : '?'}utm_source=${source}&utm_medium=paid&utm_campaign=ml-${SHORT(request.id)}`;

// The same rules for every campaign, so the money goes to what works and none is lost to an ad nobody clicks.
const RULES = [
  'Day 1 to 2: let the ads run as set. Do not change anything.',
  'After day 2: pause any ad whose link click rate is under 0.8%, and give its budget to the best ad.',
  'Every 3 days: if one ad costs less than half per click of the others, move a third of the budget to it.',
  'Never raise the daily budget. The customer paid for a fixed total; stop when it is reached.',
  'On the last day: write down the spend, people reached and clicks from each ad tool; they are asked for when you press Finished.',
];

export function pack(request, store, item) {
  const copy = words(request, store, item);
  const link = where(request, store, item);
  const perDay = Math.max(1, Math.round(request.budget / request.days));
  const share = request.platforms.length ? request.platforms : [];
  const meta = share.filter((name) => name === 'facebook' || name === 'instagram');
  const tiktok = share.includes('tiktok');
  // the ad money is split by how many ad tools are used; Facebook and Instagram are one Meta campaign
  const parts = (meta.length ? 1 : 0) + (tiktok ? 1 : 0);
  const campaigns = [];
  if (meta.length)
    campaigns.push({
      tool: 'Meta Ads Manager',
      platforms: meta,
      objective: 'Traffic (link clicks to the website)',
      placements: `Automatic placements, limited to ${meta.map((name) => (name === 'facebook' ? 'Facebook' : 'Instagram')).join(' and ')}`,
      dailyBudget: Math.round(perDay / parts),
      audience:
        'Pakistan, age 18 to 45, all genders, broad (no interests) for the first 2 days; then add interests close to the product.',
      link: track(link, meta.length === 1 ? meta[0] : 'meta', request),
      cta: 'Shop now',
    });
  if (tiktok)
    campaigns.push({
      tool: 'TikTok Ads Manager',
      platforms: ['tiktok'],
      objective: 'Traffic (website visits)',
      placements: 'TikTok only',
      dailyBudget: Math.round(perDay / parts),
      audience: 'Pakistan, age 18 to 44, all genders, broad.',
      link: track(link, 'tiktok', request),
      cta: 'Shop now',
    });
  return {
    summary: `${money(request.budget)} over ${request.days} days is about ${money(perDay)} a day.`,
    campaigns: campaigns.map((item2) => ({ ...item2, ads: copy })),
    picture: item?.image || '',
    rules: RULES,
    notes: [
      'Use the product or store photos from the store; for TikTok a short video from the store is best.',
      `The links carry a tracking name (utm_campaign=ml-${SHORT(
        request.id,
      )}) so the ad tools and the store agree.`,
    ],
  };
}
