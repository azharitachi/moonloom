// Everything the admin can configure about how the store looks and reads.
// Stored as one JSON document in settings.site_config; missing keys fall back to these.
const cta = (label, link) => ({ label, link });

export const DEFAULT_CONFIG = {
  brand: { name: 'My Store', tagline: '', mark: '●', logo_url: '', show_name: true },
  theme: {
    primary: '#4a2160',
    accent: '#d9466f',
    background: '#fbf8f6',
    text: '#2a1a33',
    radius: 'soft',
    font: 'system',
    button_shape: 'auto',
    art: 'none', // a pattern drawn over the banner colour: none | waves | rings | grid | dots | rays | stripes
    width: 'boxed', // how wide the pages are: boxed (centred, 1240px) | wide (1600px) | full (edge to edge)
  },
  header: { layout: 'left', style: 'light' }, // layout: left | centered   style: light | brand | dark
  cards: { style: 'clean', ratio: 'portrait', hover_swap: true, show_swatches: true }, // style: clean|bordered|shadow  ratio: portrait|square|landscape
  // Product listing on /shop, search and home rows. style: grid | list | magazine | masonry | showcase | compact
  listing: { style: 'grid', switcher: true, header: 'plain' }, // header: plain | banner
  filter_ui: {
    position: 'side',
    style: 'card',
    density: 'comfortable',
    show_counts: true,
    open_first: 3,
    scheme: 'theme', // colours of the filter panel: theme | light | tint | dark | custom
    colors: { bg: '#ffffff', text: '#2a1a33', accent: '#4a2160' }, // used by 'custom'
  },
  currency: { symbol: 'Rs.', position: 'before', locale: 'en-PK' },
  layout: 'classic', // home style: classic | split | tiles | grid | focus (one hero product) | sidebar | lookbook
  // A campaign that dresses the shop between two dates (YYYY-MM-DD) and then goes away by itself. id: see api/shared/lib/seasons.js
  seasonal: { id: '', on: false, from: '', to: '' },
  announcement: 'Free delivery over {freeShipping} · Cash on delivery',
  hero: {
    enabled: true,
    kicker: 'Welcome',
    title: 'Find what you need.',
    text: 'Shop our latest products with fast delivery.',
    image_url: '',
    video_url: '', // a silent looping video behind the words: an uploaded file or a YouTube / Vimeo link
    primary_cta: cta('Shop new in', '/shop?sort=newest'),
    secondary_cta: cta('View sale', '/shop?sale=1'),
    autoplay: true,
    product: '', // the 'focus' home style shows this product (its slug) beside the words
    slides: [], // extra slides: same fields as above (kicker, title, text, image_url, video_url, primary_cta, secondary_cta)
  },
  // type: categories | rail | perks | banners | text.  rail source: newest | sale | recommended | category:<slug>
  sections: [
    { id: 's1', type: 'categories', enabled: true, title: '', source: '' },
    { id: 's2', type: 'rail', enabled: true, title: 'New arrivals', source: 'newest' },
    { id: 's3', type: 'perks', enabled: true, title: '', source: '' },
    { id: 's4', type: 'rail', enabled: true, title: 'On sale', source: 'sale' },
    { id: 's5', type: 'rail', enabled: true, title: 'Our picks', source: 'recommended' },
  ],
  perks: [
    { icon: 'cash', title: 'Cash on delivery', text: 'Pay when it arrives' },
    { icon: 'truck', title: 'Free over {freeShipping}', text: 'Fast delivery' },
  ],
  nav: {
    show_new: true,
    new_label: 'New in',
    show_sale: true,
    sale_label: 'Sale',
    max_inline: 5,
    bottom_bar: 'bar',
  }, // bottom_bar (phones): bar | floating | off
  footer: { style: 'dark', about: '', email: '', phone: '', address: '', hours: '', links: [] },
  // Names of the two variant options on every product (stored in the size/color slots)
  options: { option1: 'Size', option2: 'Color', extra: [] }, // extra: more options the seller adds, [{ key, label }]
  wording: {
    search_placeholder: 'Search products',
    empty_cart: 'Add something you like.',
    not_found: 'That page could not be found.',
  },
};
