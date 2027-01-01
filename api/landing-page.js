const SUPABASE_FUNCTION_URL = 'https://pdyrubccrwjgybhjdtzn.supabase.co/functions/v1/nexora-landing-pages';
const ALLOWED_SLUG = /^[a-z0-9][a-z0-9-]{1,70}$/;

// Supabase's Functions API gateway adds a sandbox CSP to direct function
// responses. Fetch HTML server-to-server, then serve it from Vercel without
// forwarding that restrictive gateway header.
module.exports = async function landingPageProxy(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    res.statusCode = 405;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    return res.end('Method not allowed');
  }

  try {
    const forwardedHost = req.headers['x-forwarded-host'];
    const requestHost = (Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost)
      || req.headers.host || '';
    const host = String(requestHost).split(',')[0].trim().toLowerCase()
      .replace(/:\d+$/, '').replace(/\.$/, '');

    if (!host || !/^(?=.{1,253}$)[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/.test(host)) {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      return res.end('Invalid site host');
    }

    const requestUrl = new URL(req.url || '/', `https://${host}`);
    const slug = String(requestUrl.searchParams.get('slug') || '').trim().toLowerCase();
    if (!ALLOWED_SLUG.test(slug)) {
      res.statusCode = 400;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      return res.end('Invalid landing page slug');
    }

    const upstreamUrl = new URL(SUPABASE_FUNCTION_URL);
    upstreamUrl.searchParams.set('action', 'html');
    upstreamUrl.searchParams.set('domain', host);
    upstreamUrl.searchParams.set('slug', slug);

    const upstream = await fetch(upstreamUrl.toString(), {
      method: 'GET', headers: { Accept: 'text/html' }, redirect: 'follow'
    });
    const body = await upstream.text();

    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    res.setHeader('CDN-Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Vary', 'Host');

    if (!upstream.ok) {
      res.statusCode = upstream.status;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      return res.end(req.method === 'HEAD' ? '' : body);
    }

    // A page-specific CSP, without Supabase's sandbox directive.
    res.setHeader('Content-Security-Policy',
      "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'self'; " +
      "img-src 'self' https: data: blob:; " +
      "style-src 'self' 'unsafe-inline' https:; " +
      "font-src 'self' https: data:; " +
      "script-src 'self' 'unsafe-inline'; " +
      "connect-src 'self' https://pdyrubccrwjgybhjdtzn.supabase.co; " +
      "form-action 'self' https:");
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.end(req.method === 'HEAD' ? '' : body);
  } catch (error) {
    console.error('[NEXORA landing page proxy]', error && error.message ? error.message : error);
    res.statusCode = 502;
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    return res.end('تعذر تحميل الصفحة حاليًا. حاول مرة أخرى لاحقًا.');
  }
};
