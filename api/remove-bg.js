// POST /api/remove-bg : relays a photo to Poof.bg. The API key stays on the server.
import { createHash, timingSafeEqual } from 'node:crypto';

const MAX_BYTES = 4.5 * 1024 * 1024; // Vercel's default request limit
const fail = (status, error) => Response.json({ error }, { status });
const decode = s => { try { return decodeURIComponent(s || ''); } catch { return ''; } };
const hash = s => createHash('sha256').update(s).digest();

export async function POST(request) {
  const { POOF_API_KEY, CLUI_ACCESS_CODE } = process.env;
  if (!POOF_API_KEY || !CLUI_ACCESS_CODE) return fail(503, 'The server is missing POOF_API_KEY or CLUI_ACCESS_CODE.');

  const origin = request.headers.get('origin');
  if (origin && new URL(origin).host !== request.headers.get('host')) return fail(403, 'Requests from other sites are not allowed.');

  if (!timingSafeEqual(hash(decode(request.headers.get('x-clui-code'))), hash(CLUI_ACCESS_CODE))) {
    return fail(401, 'Wrong access code. Press Remove background to try again.');
  }

  let file;
  try { file = (await request.formData()).get('image_file'); } catch { return fail(400, 'No image received.'); }
  if (!file || typeof file === 'string') return fail(400, 'No image received.');
  if (file.size > MAX_BYTES) return fail(413, 'The image is too large.');

  const form = new FormData();
  form.append('image_file', file, file.name);
  form.append('format', 'webp'); // keeps transparency in a much smaller file

  const res = await fetch('https://api.poof.bg/v1/remove', { method: 'POST', headers: { 'x-api-key': POOF_API_KEY }, body: form });
  if (!res.ok) {
    const why = { 401: 'Poof rejected the API key.', 402: 'No Poof credits left.', 403: 'Poof rejected the API key.', 429: 'Too many requests. Wait a minute and retry.' }[res.status];
    return fail(502, why || `Poof returned error ${res.status}.`);
  }
  return new Response(res.body, { headers: { 'content-type': res.headers.get('content-type') || 'image/webp', 'cache-control': 'no-store' } });
}
