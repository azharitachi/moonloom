// Cleans the email settings the admin saves.
import { DEFAULT_EMAIL, TEMPLATE_KEYS } from './defaults.js';
import { bool, str } from '../../lib/clean.js';

const color = (text, fallback) =>
  typeof text === 'string' && /^#[0-9a-f]{6}$/i.test(text.trim())
    ? text.trim().toLowerCase()
    : fallback;
const mail = (value) => {
  const currentStr = str(value, 200);
  return /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(currentStr) ? currentStr : '';
};
const link = (value, fb) => {
  const currentStr = str(value, 300, fb);
  return /^(\/|https?:\/\/)/i.test(currentStr) ? currentStr : fb;
};

export function sanitizeEmail(input = {}) {
  const data = DEFAULT_EMAIL;
  const currentInput = input || {};
  const ds = data.design;
  const id = currentInput.design || {};
  const templates = {};
  for (const key of TEMPLATE_KEYS) {
    const options = currentInput.templates?.[key] || {};
    const df = data.templates[key];
    templates[key] = {
      enabled: bool(options.enabled, df.enabled),
      subject: str(options.subject, 200, df.subject) || df.subject,
      heading: str(options.heading, 120, df.heading),
      body: str(options.body, 3000, df.body),
      button_text: str(options.button_text, 40, df.button_text),
      button_link: link(options.button_link, df.button_link),
      show_order: bool(options.show_order, df.show_order),
    };
  }
  return {
    enabled: bool(currentInput.enabled, data.enabled),
    from_name: str(currentInput.from_name, 80),
    from_email: mail(currentInput.from_email) || data.from_email,
    reply_to: mail(currentInput.reply_to),
    admin_copy: mail(currentInput.admin_copy),
    design: {
      layout: ['classic', 'minimal', 'bold', 'card'].includes(id.layout) ? id.layout : ds.layout,
      use_theme: bool(id.use_theme, ds.use_theme),
      colors: Object.fromEntries(
        Object.keys(ds.colors).map((key) => [key, color(id.colors?.[key], ds.colors[key])]),
      ),
      show_logo: bool(id.show_logo, ds.show_logo),
      footer_text: str(id.footer_text, 300),
    },
    templates,
  };
}
