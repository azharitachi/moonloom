// Cleans the look settings the admin saves (colours, fonts, sections).
import { HERO_ART } from '../../lib/heroArt.js';
import { MAX_EXTRA_OPTIONS } from '../../lib/options.js';
import { DEFAULT_CONFIG } from './defaults.js';
import { bool, str } from '../../lib/clean.js';
import { SEASON_IDS } from '../../lib/seasons.js';
import { cleanVideo } from '../../lib/video.js';

const pick = (value, allowed, fallback) => (allowed.includes(value) ? value : fallback);
const int = (value, min, max, fallback) => {
  const round = Math.round(Number(value));
  return Number.isFinite(round) ? Math.min(max, Math.max(min, round)) : fallback;
};
const color = (text, fallback) =>
  typeof text === 'string' && /^#[0-9a-f]{6}$/i.test(text.trim())
    ? text.trim().toLowerCase()
    : fallback;
// Links stay on the site or go to http(s) / tel / mailto. Never javascript:.
const link = (value, fallback = '/') => {
  const currentStr = str(value, 300, fallback);
  return /^(\/|https?:\/\/|tel:|mailto:)/i.test(currentStr) ? currentStr : fallback;
};
const url = (value) => {
  const currentStr = str(value, 500);
  return /^(\/|https?:\/\/)/i.test(currentStr) ? currentStr : '';
};

const day = (value) =>
  /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(value || '') ? value : '';
const season = (value) => {
  const id = SEASON_IDS.includes(value?.id) ? value.id : '';
  const from = day(value?.from);
  const to = day(value?.to);
  return { id, on: !!id && bool(value?.on, false) && !!from && !!to && from <= to, from, to };
};

const PERK_ICONS = ['cash', 'truck', 'box', 'tag', 'phone', 'bank', 'check', 'users'];
const SECTION_TYPES = ['categories', 'rail', 'perks', 'banners', 'text'];
export const FONTS = [
  'system',
  'serif',
  'rounded',
  'tech',
  'inter',
  'poppins',
  'dmsans',
  'montserrat',
  'playfair',
  'lora',
  'spacegrotesk',
  'nunito',
  'oswald',
];
const RADII = ['sharp', 'soft', 'round'];

const cta = (value, data) => ({
  label: str(value?.label, 30, data.label),
  link: link(value?.link, data.link),
});
const slide = (context, hero) => ({
  kicker: str(context?.kicker, 40),
  title: str(context?.title, 80),
  text: str(context?.text, 200),
  image_url: url(context?.image_url),
  video_url: cleanVideo(context?.video_url),
  primary_cta: cta(context?.primary_cta, hero.primary_cta),
  secondary_cta: cta(context?.secondary_cta, hero.secondary_cta),
});
const banner = (context) => ({
  title: str(context?.title, 50),
  text: str(context?.text, 90),
  image_url: url(context?.image_url),
  link: link(context?.link, '/shop'),
  cta: str(context?.cta, 24),
});

export function sanitizeConfig(input) {
  const data = DEFAULT_CONFIG;
  const currentInput = input && typeof input === 'object' ? input : {};
  const sections = Array.isArray(currentInput.sections) ? currentInput.sections : data.sections;
  const perks = Array.isArray(currentInput.perks) ? currentInput.perks : data.perks;
  const links = Array.isArray(currentInput.footer?.links) ? currentInput.footer.links : [];
  const slides = Array.isArray(currentInput.hero?.slides) ? currentInput.hero.slides : [];
  return {
    brand: {
      name: str(currentInput.brand?.name, 40) || data.brand.name,
      tagline: str(currentInput.brand?.tagline, 80),
      mark: str(currentInput.brand?.mark, 4, data.brand.mark),
      logo_url: url(currentInput.brand?.logo_url),
      show_name: bool(currentInput.brand?.show_name, true),
    },
    theme: {
      primary: color(currentInput.theme?.primary, data.theme.primary),
      accent: color(currentInput.theme?.accent, data.theme.accent),
      background: color(currentInput.theme?.background, data.theme.background),
      text: color(currentInput.theme?.text, data.theme.text),
      radius: pick(currentInput.theme?.radius, RADII, data.theme.radius),
      font: pick(currentInput.theme?.font, FONTS, data.theme.font),
      button_shape: pick(currentInput.theme?.button_shape, ['auto', 'pill', 'square'], 'auto'),
      width: pick(currentInput.theme?.width, ['boxed', 'wide', 'full'], 'boxed'),
      art: pick(currentInput.theme?.art, Object.keys(HERO_ART), data.theme.art),
    },
    header: {
      layout: pick(currentInput.header?.layout, ['left', 'centered'], 'left'),
      style: pick(currentInput.header?.style, ['light', 'brand', 'dark'], 'light'),
    },
    cards: {
      style: pick(currentInput.cards?.style, ['clean', 'bordered', 'shadow'], 'clean'),
      ratio: pick(currentInput.cards?.ratio, ['portrait', 'square', 'landscape'], 'portrait'),
      hover_swap: bool(currentInput.cards?.hover_swap, true),
      show_swatches: bool(currentInput.cards?.show_swatches, true),
    },
    listing: {
      style: pick(
        currentInput.listing?.style,
        ['grid', 'list', 'magazine', 'masonry', 'showcase', 'compact'],
        'grid',
      ),
      switcher: bool(currentInput.listing?.switcher, true),
      header: pick(currentInput.listing?.header, ['plain', 'banner'], 'plain'),
    },
    filter_ui: {
      position: pick(currentInput.filter_ui?.position, ['side', 'top'], 'side'),
      style: pick(currentInput.filter_ui?.style, ['card', 'plain'], 'card'),
      density: pick(currentInput.filter_ui?.density, ['comfortable', 'compact'], 'comfortable'),
      show_counts: bool(currentInput.filter_ui?.show_counts, true),
      open_first: int(currentInput.filter_ui?.open_first, 0, 10, 3),
      scheme: pick(
        currentInput.filter_ui?.scheme,
        ['theme', 'light', 'tint', 'dark', 'custom'],
        'theme',
      ),
      colors: {
        bg: color(currentInput.filter_ui?.colors?.bg, data.filter_ui.colors.bg),
        text: color(currentInput.filter_ui?.colors?.text, data.filter_ui.colors.text),
        accent: color(currentInput.filter_ui?.colors?.accent, data.filter_ui.colors.accent),
      },
    },
    currency: {
      symbol: str(currentInput.currency?.symbol, 6, data.currency.symbol),
      position: pick(currentInput.currency?.position, ['before', 'after'], 'before'),
      locale: /^[a-z]{2,3}(-[A-Z]{2})?$/.test(currentInput.currency?.locale || '')
        ? currentInput.currency.locale
        : data.currency.locale,
    },
    layout: pick(
      currentInput.layout,
      ['classic', 'split', 'tiles', 'grid', 'focus', 'sidebar', 'lookbook'],
      'classic',
    ),
    seasonal: season(currentInput.seasonal),
    announcement: str(currentInput.announcement, 140),
    hero: {
      enabled: bool(currentInput.hero?.enabled, true),
      autoplay: bool(currentInput.hero?.autoplay, true),
      product: /^[a-z0-9][a-z0-9-]{0,99}$/.test(currentInput.hero?.product || '')
        ? currentInput.hero.product
        : '',
      ...slide(currentInput.hero, data.hero),
      slides: slides
        .slice(0, 3)
        .map((currentSlide) => slide(currentSlide, data.hero))
        .filter((item) => item.title || item.image_url || item.video_url),
    },
    sections: sections
      .slice(0, 14)
      .filter((section) => SECTION_TYPES.includes(section?.type))
      .map((context, index) => ({
        id: str(context.id, 20) || `s${index + 1}`,
        type: context.type,
        enabled: bool(context.enabled, true),
        title: str(context.title, 50),
        source: str(context.source, 80),
        ...(context.type === 'banners'
          ? {
              items: (Array.isArray(context.items) ? context.items : [])
                .slice(0, 3)
                .map(banner)
                .filter((item) => item.title || item.image_url),
            }
          : {}),
        ...(context.type === 'text' ? { body: str(context.body, 400) } : {}),
      })),
    perks: perks
      .slice(0, 4)
      .filter((perk) => perk && str(perk.title, 40))
      .map((context) => ({
        icon: pick(context.icon, PERK_ICONS, 'check'),
        title: str(context.title, 40),
        text: str(context.text, 60),
      })),
    nav: {
      show_new: bool(currentInput.nav?.show_new, true),
      new_label: str(currentInput.nav?.new_label, 20) || 'New in',
      show_sale: bool(currentInput.nav?.show_sale, true),
      sale_label: str(currentInput.nav?.sale_label, 20) || 'Sale',
      max_inline: int(currentInput.nav?.max_inline, 2, 8, 5),
      bottom_bar: pick(currentInput.nav?.bottom_bar, ['bar', 'floating', 'off'], 'bar'),
    },
    footer: {
      style: pick(currentInput.footer?.style, ['dark', 'light'], 'dark'),
      about: str(currentInput.footer?.about, 200),
      email: str(currentInput.footer?.email, 80),
      phone: str(currentInput.footer?.phone, 30),
      address: str(currentInput.footer?.address, 120),
      hours: str(currentInput.footer?.hours, 80),
      links: links
        .slice(0, 6)
        .filter((currentLink) => str(currentLink?.label, 30))
        .map((currentLink) => ({ label: str(currentLink.label, 30), url: link(currentLink.url) })),
    },
    options: cleanOptions(currentInput.options, data.options),
    wording: {
      search_placeholder:
        str(currentInput.wording?.search_placeholder, 60) || data.wording.search_placeholder,
      empty_cart: str(currentInput.wording?.empty_cart, 100) || data.wording.empty_cart,
      not_found: str(currentInput.wording?.not_found, 100) || data.wording.not_found,
    },
  };
}

// Size and Colour can be renamed but never removed. Extra options: any number up to the safety cap, each with a stable key
// (what products store values under; the seller can rename the label without losing data).
function cleanOptions(options, currentOptions) {
  const option1 = str(options?.option1, 20) || currentOptions.option1;
  const option2 = str(options?.option2, 20) || currentOptions.option2;
  const taken = new Set([option1.toLowerCase(), option2.toLowerCase()]);
  const keys = new Set(['size', 'color', 'colour']);
  const extra = [];
  for (const event of Array.isArray(options?.extra) ? options.extra : []) {
    const label = str(event?.label, 20);
    if (!label || taken.has(label.toLowerCase()) || extra.length >= MAX_EXTRA_OPTIONS) continue;
    taken.add(label.toLowerCase());
    const key =
      typeof event.key === 'string' &&
      /^[a-z0-9][a-z0-9-]{0,39}$/.test(event.key) &&
      !keys.has(event.key)
        ? event.key
        : '';
    if (key) keys.add(key);
    extra.push({ key, label });
  }
  return { option1, option2, extra };
}
