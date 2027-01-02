const crypto = require('node:crypto');
const SUPABASE_FUNCTION_URL = 'https://pdyrubccrwjgybhjdtzn.supabase.co/functions/v1/nexora-landing-pages';
const ALLOWED_SLUG = /^[a-z0-9][a-z0-9-]{1,70}$/;
const DEFAULT_ASSET_ORIGIN = 'https://alafdel.vercel.app';

function getAssetOrigin() {
  const configured = String(process.env.NEXORA_ASSET_ORIGIN || DEFAULT_ASSET_ORIGIN).trim();
  try {
    const url = new URL(configured);
    if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
      throw new Error('NEXORA_ASSET_ORIGIN must be an HTTPS origin without a path.');
    }
    return url.origin;
  } catch (_) {
    return DEFAULT_ASSET_ORIGIN;
  }
}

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

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    let upstream;
    let body;
    try {
      upstream = await fetch(upstreamUrl.toString(), {
        method: 'GET', headers: { Accept: 'text/html' }, redirect: 'error', signal: controller.signal
      });
      const contentType = String(upstream.headers.get('content-type') || '').toLowerCase();
      const declaredLength = Number(upstream.headers.get('content-length') || 0);
      if (declaredLength > 2 * 1024 * 1024) {
        res.statusCode = 502;
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        return res.end('Landing page response exceeded the allowed size.');
      }
      body = await upstream.text();
      if (Buffer.byteLength(body, 'utf8') > 2 * 1024 * 1024) {
        res.statusCode = 502;
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        return res.end('Landing page response exceeded the allowed size.');
      }

      // Some deployed Edge Function responses have contained a complete HTML
      // document while incorrectly declaring text/plain. Accept only a real
      // HTML document in that case; do not turn JSON or plain-text errors into
      // executable pages. The response below is always normalized to text/html.
      const isHtmlDocument = /^\s*(?:<!doctype\s+html\b|<html\b)/i.test(body);
      if (upstream.ok && !contentType.includes('text/html') && !isHtmlDocument) {
        res.statusCode = 502;
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        return res.end('Landing page service returned an unexpected content type.');
      }
      // Bind inline scripts to this response only; avoid a blanket unsafe-inline script policy.
      var scriptNonce = crypto.randomBytes(18).toString('base64');
      body = body.replace(/<script\b(?![^>]*\bsrc\s*=)([^>]*)>/gi, `<script nonce="${scriptNonce}"$1>`);
    } finally {
      clearTimeout(timeout);
    }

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
    const assetOrigin = getAssetOrigin();
    res.setHeader('Content-Security-Policy',
      "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'self'; " +
      "img-src 'self' https: data: blob:; " +
      "style-src 'self' 'unsafe-inline' https:; " +
      "font-src 'self' https: data:; " +
      `script-src 'self' 'nonce-${scriptNonce}' ${assetOrigin} https://cdn.rrweb.com; ` +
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
