import { categories } from '../public/akzuno/catalogue.js';

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const keyPattern = /^[0-9a-f]{64}$/;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const excludedProduct = /\bgift[\s_-]*cards?\b/i;
const unsafeDetails = /(?:\b(?:password|otp|passcode|pin|cvv|cvc|recovery\s+code|card\s+number)\b|(?:\d[ -]?){13,19})/i;

function json(body, status = 200) {
  return Response.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
  });
}

function intakeOpen(env) {
  return env.ORDER_INTAKE === 'open' && emailPattern.test(env.BUSINESS_EMAIL ?? '') &&
    Boolean(env.ORDERS && env.ORDER_LIMITER);
}

async function readJSON(request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let body = '';
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return JSON.parse(body + decoder.decode());
      size += value.byteLength;
      if (size > 4096) {
        await reader.cancel();
        return null;
      }
      body += decoder.decode(value, { stream: true });
    }
  } catch {
    return null;
  }
}

async function digest(key) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
}

async function handleAPI(request, env, url) {
  if (url.pathname === '/api/intake' && request.method === 'GET') {
    return json({ open: intakeOpen(env), contact: emailPattern.test(env.BUSINESS_EMAIL ?? '') ? env.BUSINESS_EMAIL : null });
  }
  const create = url.pathname === '/api/requests';
  const track = url.pathname === '/api/requests/status';
  if (!create && !track) return json({ error: 'Page not found.' }, 404);
  if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405);
  if (request.headers.get('Origin') !== url.origin ||
      request.headers.get('Content-Type')?.split(';')[0].trim() !== 'application/json') {
    return json({ error: 'Request origin or format is invalid.' }, 403);
  }
  if (!env.ORDERS || !env.ORDER_LIMITER || (create && !intakeOpen(env))) {
    return json({ error: 'Requests are currently closed.' }, 503);
  }
  const { success } = await env.ORDER_LIMITER.limit({
    key: request.headers.get('CF-Connecting-IP') ?? 'local',
  });
  if (!success) return json({ error: 'Please wait a minute before trying again.' }, 429);

  const payload = await readJSON(request);
  if (!payload || typeof payload.id !== 'string' || !uuid.test(payload.id) ||
      typeof payload.key !== 'string' || !keyPattern.test(payload.key)) {
    return json({ error: 'Request ID or tracking key is invalid.' }, 400);
  }
  const { id } = payload;
  const hash = await digest(payload.key);
  if (track) {
    const status = await env.ORDERS.prepare(
      'SELECT status, updated_at FROM orders WHERE id = ? AND tracking_hash = ? AND created_at >= datetime(\'now\', \'-90 days\')',
    ).bind(id, hash).first();
    return status ? json(status) : json({ error: 'Tracking details did not match an active request.' }, 404);
  }

  const { category } = payload;
  const product = typeof payload.product === 'string' ? payload.product.trim() : '';
  const plan = typeof payload.plan === 'string' ? payload.plan.trim() : '';
  const region = typeof payload.region === 'string' ? payload.region.trim() : '';
  const email = typeof payload.email === 'string' ? payload.email.trim() : '';
  if (typeof category !== 'string' || !Object.hasOwn(categories, category) || !product ||
      product.length > 100 || plan.length > 60 || region.length > 60 ||
      email.length > 254 || !emailPattern.test(email) ||
      [product, plan, region].some(value => unsafeDetails.test(value) || excludedProduct.test(value))) {
    return json({ error: 'Check the product details and email. Use product information only, with no credentials or payment data.' }, 400);
  }

  const inserted = await env.ORDERS.prepare(
    'INSERT INTO orders (id, tracking_hash, category, product, plan, region, email) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING RETURNING id',
  ).bind(id, hash, category, product, plan, region, email).first();
  if (inserted) return json({ id }, 201);
  const previous = await env.ORDERS.prepare(
    'SELECT id, category, product, plan, region, email FROM orders WHERE id = ? AND tracking_hash = ?',
  ).bind(id, hash).first();
  if (previous && previous.category === category && previous.product === product &&
      previous.plan === plan && previous.region === region && previous.email === email) {
    return json({ id });
  }
  return json({ error: 'This request ID is already in use for different details.' }, 409);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/') return Response.redirect(new URL('/akzuno/', url), 302);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    try {
      return await handleAPI(request, env, url);
    } catch {
      return json({ error: 'The request service is temporarily unavailable. Please try again.' }, 503);
    }
  },
  async scheduled(_event, env) {
    await env.ORDERS.prepare("DELETE FROM orders WHERE created_at < datetime('now', '-90 days')").run();
  },
};
