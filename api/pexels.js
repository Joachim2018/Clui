// GET /api/pexels?query=beach&page=1 : Pexels search (or curated photos when query is empty).
const fail = (status, error) => Response.json({ error }, { status });

export async function GET(request) {
  const key = process.env.PEXELS_API_KEY;
  if (!key) return fail(503, 'The server is missing PEXELS_API_KEY.');

  const params = new URL(request.url, 'http://localhost').searchParams;
  const query = (params.get('query') || '').slice(0, 100);
  const page = Math.min(100, Math.max(1, parseInt(params.get('page'), 10) || 1));
  const target = new URL(`https://api.pexels.com/v1/${query ? 'search' : 'curated'}`);
  target.searchParams.set('per_page', '18');
  target.searchParams.set('page', page);
  if (query) target.searchParams.set('query', query);

  const res = await fetch(target, { headers: { Authorization: key } });
  if (!res.ok) return fail(502, res.status === 429 ? 'Pexels limit reached. Try again later.' : `Pexels returned error ${res.status}.`);
  return Response.json(await res.json(), { headers: { 'cache-control': 'public, s-maxage=3600' } });
}
