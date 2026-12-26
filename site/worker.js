// The estoreops.app website. Static files come from ./dist (built by node scripts/site-build.mjs); this Worker only
// adds the few things a file host cannot: www -> apex, the /console shortcut, and security headers.
const HEADERS = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'x-frame-options': 'DENY',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
  'content-security-policy':
    "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; font-src 'self'; script-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const apex = env.DOMAIN;
    if (apex && url.hostname === `www.${apex}`) {
      url.hostname = apex;
      return Response.redirect(url.toString(), 301);
    }
    if ((url.pathname === '/console' || url.pathname === '/console/') && env.CONSOLE_URL) {
      return Response.redirect(env.CONSOLE_URL, 302);
    }
    const res = await env.ASSETS.fetch(request);
    const out = new Response(res.body, res);
    for (const [key, value] of Object.entries(HEADERS)) out.headers.set(key, value);
    if (/\.(woff2|svg|png)$/.test(url.pathname))
      out.headers.set('cache-control', 'public, max-age=31536000, immutable');
    else if (/\.(css|webmanifest|xml|txt)$/.test(url.pathname))
      out.headers.set('cache-control', 'public, max-age=3600');
    return out;
  },
};
