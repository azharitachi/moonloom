// Seasonal looks: a campaign (Ramadan, Eid, Independence Day, Black Friday) that dresses the shop between two dates and then
// goes away by itself. The saved look is never changed: the shop puts the season on top while today is inside the dates.
// The dates are saved as YYYY-MM-DD. Shared by the shop (to show it) and the admin (to suggest dates and preview).

const cta = (label, link) => ({ label, link });

export const SEASONS = {
  ramadan: {
    name: 'Ramadan',
    note: 'Deep green and gold, an evening mood.',
    look: {
      theme: { primary: '#0f5132', accent: '#c9a227' },
      announcement: 'Ramadan Kareem · Sehri & Iftar offers · Free delivery over {freeShipping}',
      hero: {
        kicker: 'Ramadan Kareem',
        title: 'Blessed nights, better prices.',
        text: 'Special Ramadan offers on everything you need for the month.',
        primary_cta: cta('Shop Ramadan offers', '/shop?sale=1'),
        secondary_cta: cta('New in', '/shop?sort=newest'),
      },
    },
  },
  eid: {
    name: 'Eid',
    note: 'Festive plum and rose gold for Eid shopping.',
    look: {
      theme: { primary: '#5b1f6b', accent: '#e0a458' },
      announcement:
        'Eid Mubarak · Order early for delivery before Eid · Free delivery over {freeShipping}',
      hero: {
        kicker: 'Eid Mubarak',
        title: 'Dress up for Eid.',
        text: 'Gifts, new outfits and more. Order early so it arrives in time.',
        primary_cta: cta('Shop Eid collection', '/shop?sort=newest'),
        secondary_cta: cta('Eid deals', '/shop?sale=1'),
      },
    },
  },
  independence: {
    name: 'Independence Day',
    note: 'Green and white for 14 August.',
    look: {
      theme: { primary: '#01411c', accent: '#2e9d57' },
      announcement: 'Happy Independence Day · 14 August offers on selected products',
      hero: {
        kicker: '14 August',
        title: 'Pakistan Zindabad.',
        text: 'Celebrate Independence Day with special prices across the shop.',
        primary_cta: cta('Shop 14 August offers', '/shop?sale=1'),
        secondary_cta: cta('New in', '/shop?sort=newest'),
      },
    },
  },
  blackfriday: {
    name: 'Black Friday',
    note: 'Black and red, built for a big sale.',
    look: {
      theme: { primary: '#111111', accent: '#e11d2e' },
      announcement:
        'Black Friday sale · Biggest discounts of the year · Free delivery over {freeShipping}',
      hero: {
        kicker: 'Black Friday',
        title: 'The big sale is on.',
        text: 'Lowest prices of the year, while stock lasts.',
        primary_cta: cta('Shop the sale', '/shop?sale=1'),
        secondary_cta: cta('New in', '/shop?sort=newest'),
      },
    },
  },
};
export const SEASON_IDS = Object.keys(SEASONS);

// The Islamic dates follow the moon, so these are the expected days (each can be a day out): the admin should check them.
const MOON = {
  2027: { ramadan: ['02-08', '03-08'], eid: ['03-09', '03-12'] },
  2028: { ramadan: ['01-28', '02-25'], eid: ['02-26', '02-29'] },
  2029: { ramadan: ['01-16', '02-13'], eid: ['02-14', '02-17'] },
  2030: { ramadan: ['01-05', '02-03'], eid: ['02-04', '02-07'] },
};
const pad = (value) => String(value).padStart(2, '0');
const iso = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
export const today = () => iso(new Date());

// Fourth Friday of November (the day after US Thanksgiving) with the weekend and Cyber Monday.
function blackFriday(year) {
  const first = new Date(year, 10, 1).getDay(); // 0 = Sunday
  const fridayOfNovember = 1 + ((5 - first + 7) % 7);
  const friday = fridayOfNovember + 21;
  return [`${year}-11-${pad(friday - 3)}`, `${year}-11-${pad(Math.min(30, friday + 3))}`];
}

// The next dates (on or after `from`) a season is usually held, as [from, to]. '' when it is not known.
export function suggestDates(id, from = today()) {
  const year = Number(from.slice(0, 4));
  const options = [];
  for (const yr of [year, year + 1]) {
    if (id === 'independence') options.push([`${yr}-08-01`, `${yr}-08-14`]);
    else if (id === 'blackfriday') options.push(blackFriday(yr));
    else if (MOON[yr]?.[id]) options.push(MOON[yr][id].map((day) => `${yr}-${day}`));
  }
  return options.find(([, end]) => end >= from) || ['', ''];
}

// The season that is on today, or null.
export function activeSeason(config, day = today()) {
  const season = config?.seasonal;
  if (!season?.on || !SEASONS[season.id] || !season.from || !season.to) return null;
  return day >= season.from && day <= season.to ? season.id : null;
}

// The look with the season put on top: its two colours, announcement and the first banner's words. Pictures and everything else stay.
export function withSeason(site, day = today()) {
  const id = activeSeason(site, day);
  if (!id) return site;
  const { look } = SEASONS[id];
  return {
    ...site,
    theme: { ...site.theme, ...look.theme },
    announcement: look.announcement,
    hero: { ...site.hero, ...look.hero, enabled: true },
  };
}
