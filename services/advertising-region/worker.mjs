// Deployed as a Cloudflare Worker. Trust platform metadata, never HTTP geo headers.
const encoder = new TextEncoder();
const encode = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
const decode = text => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0));
export default {
  async fetch(request, env) {
    const reply = (body, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
    if (request.method !== 'POST' || new URL(request.url).pathname !== '/region') return reply({ allowed: false }, 404);
    if (!env.REGION_SIGNING_SECRET || env.REGION_SIGNING_SECRET.length < 32) return reply({ allowed: false }, 503);
    try {
      const text = await request.text();
      if (text.length > 4096) return reply({ allowed: false }, 400);
      const { challenge } = JSON.parse(text);
      if (typeof challenge !== 'string' || challenge.length > 2048 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/.test(challenge)) return reply({ allowed: false }, 400);
      const [body, signature, extra] = challenge.split('.');
      const key = await crypto.subtle.importKey('raw', encoder.encode(env.REGION_SIGNING_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
      if (extra || !await crypto.subtle.verify('HMAC', key, decode(signature), encoder.encode(body))) return reply({ allowed: false }, 403);
      const token = JSON.parse(new TextDecoder().decode(decode(body))), time = Date.now();
      if (token.type !== 'region-challenge' || !Number.isFinite(token.iat) || !Number.isFinite(token.exp)
        || token.iat > time + 5000 || token.exp <= time || token.exp > token.iat + 60000) return reply({ allowed: false }, 403);
      if (typeof token.sub !== 'string' || !env.REGION_RATE_LIMITER) return reply({ allowed: false }, 503);
      const { success } = await env.REGION_RATE_LIMITER.limit({ key: token.sub });
      if (!success) return reply({ allowed: false }, 429);
      const { country, regionCode: subdivision } = request.cf || {};
      if (!/^[A-Z]{2}$/.test(country || '') || !/^[A-Z0-9]{1,3}$/.test(subdivision || '')) return reply({ allowed: false });
      const payload = encode(encoder.encode(JSON.stringify({ ...token, type: 'region-proof', country, subdivision })));
      const mac = encode(await crypto.subtle.sign('HMAC', key, encoder.encode(payload)));
      return reply({ proof: `${payload}.${mac}` });
    } catch { return reply({ allowed: false }, 400); }
  },
};
