// Builds the website: copies site/public to site/dist, puts the shared parts (site/partials, written {{>header}}) into every
// page, and fills in {{CONSOLE_URL}}, {{EMAIL}}, {{SITE_URL}}, {{FACEBOOK_URL}}, {{INSTAGRAM_URL}} and {{YEAR}}.
// Also writes sitemap.xml and robots.txt. Used by site:build, site:dev and site:deploy.
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { UserError, parseArgs, root } from './lib/subscription-core.mjs';

const { opts } = parseArgs();
const flag = (key) => (opts[key] && opts[key] !== true ? String(opts[key]).trim() : '');

export const siteDir = join(root, 'site');
export const loadConfig = () => JSON.parse(readFileSync(join(siteDir, 'site.config.json'), 'utf8'));

// The Console address: flag, then environment, then the config file, then this computer's record of the online Console.
export function consoleUrlFor(cfg) {
  const given = flag('console-url') || process.env.SITE_CONSOLE_URL || cfg.consoleUrl;
  if (given) return String(given).replace(/\/+$/, '');
  if (opts.dev) return 'http://localhost:8787';
  return import('./lib/db.mjs')
    .then((db) => String(db.get('cloud', 'main')?.url || '').replace(/\/+$/, ''))
    .catch(() => '');
}

export function build({ consoleUrl, email, domain, facebookUrl = '', instagramUrl = '' }) {
  const src = join(siteDir, 'public');
  const out = join(siteDir, 'dist');
  if (!existsSync(src)) throw new UserError('site/public is missing.');
  if (!consoleUrl || !/^https?:\/\//.test(consoleUrl))
    throw new UserError(
      'The Console address is missing. Pass --console-url=https://your-console.workers.dev',
    );
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  cpSync(src, out, { recursive: true });
  const base = `https://${domain}`;
  const vars = {
    CONSOLE_URL: consoleUrl,
    EMAIL: email,
    SITE_URL: base,
    FACEBOOK_URL: facebookUrl,
    INSTAGRAM_URL: instagramUrl,
    YEAR: String(new Date().getFullYear()),
  };
  const partials = {};
  const partialsDir = join(siteDir, 'partials');
  if (existsSync(partialsDir))
    for (const item of readdirSync(partialsDir).filter((entry) => entry.endsWith('.html')))
      partials[item.replace(/\.html$/, '')] = readFileSync(join(partialsDir, item), 'utf8');
  const pages = readdirSync(out).filter((entry) => /\.(html|xml|txt)$/.test(entry));
  for (const item of pages) {
    const entry = join(out, item);
    const text = readFileSync(entry, 'utf8')
      .replace(/\{\{>(\w+)\}\}\n?/g, (match, key) => {
        if (!(key in partials))
          throw new UserError(`${item} uses a part that does not exist: ${key}`);
        return partials[key];
      })
      .replace(/\{\{(\w+)\}\}/g, (match, key) => (key in vars ? vars[key] : match));
    writeFileSync(entry, text);
  }
  // every page that search engines may list, with the day the site was built
  const today = new Date().toISOString().slice(0, 10);
  const listed = pages
    .filter((item) => item.endsWith('.html') && item !== '404.html')
    .sort((one, two) =>
      one === 'index.html' ? -1 : two === 'index.html' ? 1 : one.localeCompare(two),
    );
  const urls = listed
    .map((item) => {
      const path = item === 'index.html' ? '/' : `/${item.replace(/\.html$/, '')}`;
      return `<url><loc>${base}${path}</loc><lastmod>${today}</lastmod></url>`;
    })
    .join('\n');
  writeFileSync(
    join(out, 'sitemap.xml'),
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
  );
  writeFileSync(join(out, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${base}/sitemap.xml\n`);
  const left = readdirSync(out)
    .filter((item) => item.endsWith('.html'))
    .filter((item) => /\{\{>?\w+\}\}/.test(readFileSync(join(out, item), 'utf8')));
  if (left.length) throw new UserError(`Unfilled placeholders in: ${left.join(', ')}`);
  return out;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const cfg = loadConfig();
    const out = build({
      consoleUrl: await consoleUrlFor(cfg),
      email: cfg.contactEmail,
      domain: cfg.domain,
      facebookUrl: cfg.facebookUrl,
      instagramUrl: cfg.instagramUrl,
    });
    console.log(`Built the website into ${out}`);
  } catch (error) {
    console.error(error instanceof UserError ? error.message : error);
    process.exit(1);
  }
}
