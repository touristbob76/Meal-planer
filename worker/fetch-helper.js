// Meal Planner fetch helper: a tiny Cloudflare Worker that reads a recipe page for the app.
// Recipe sites block apps from reading them directly; this fetches the page server-side and
// returns only the recipe data (schema.org JSON-LD) to your app.
//
// Setup: paste this into a new Cloudflare Worker, then set ALLOWED_ORIGIN below to your app's
// address, e.g. "https://yourname.github.io". Requests from any other site are refused.

const ALLOWED_ORIGIN = 'https://YOUR-USERNAME.github.io';
const MAX_BYTES = 3_000_000;

function cors(origin) {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, OPTIONS',
    'Vary': 'Origin',
  };
}

export default {
  async fetch(request) {
    const origin = request.headers.get('Origin') || '';
    const allowed = origin === ALLOWED_ORIGIN || origin.startsWith('http://localhost');
    if (request.method === 'OPTIONS') return new Response(null, { status: allowed ? 204 : 403, headers: allowed ? cors(origin) : {} });
    if (!allowed) return new Response('Not allowed', { status: 403 });

    const params = new URL(request.url).searchParams;
    if (params.has('ping')) return new Response('ok', { headers: cors(origin) });

    let target;
    try { target = new URL(params.get('url') || ''); } catch { return new Response('Bad url', { status: 400, headers: cors(origin) }); }
    if (!/^https?:$/.test(target.protocol)) return new Response('Only http(s) links', { status: 400, headers: cors(origin) });

    const res = await fetch(target.toString(), {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Mobile Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml',
      },
      redirect: 'follow',
    });
    if (!res.ok) return new Response('Site answered ' + res.status, { status: 502, headers: cors(origin) });
    const html = (await res.text()).slice(0, MAX_BYTES);

    // Return just the JSON-LD blocks (that's where recipe data lives), wrapped in minimal HTML.
    const blocks = html.match(/<script[^>]*type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/gi) || [];
    const body = blocks.length ? `<html><head>${blocks.join('\n')}</head></html>` : html;
    return new Response(body, { headers: { ...cors(origin), 'Content-Type': 'text/html; charset=utf-8' } });
  },
};
