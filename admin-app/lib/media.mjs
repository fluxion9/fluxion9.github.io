// Media library: photos, videos and documents in the site's Cloudinary folder.
// Uploads go straight from the browser to Cloudinary with a signature made here (the API secret
// never leaves the server); listing and deleting use Cloudinary's Admin API.
import { createHash } from 'node:crypto';
import { config } from './config.mjs';
import { store } from './store.mjs';

const { cloudName, apiKey, apiSecret, folder } = config.cloudinary;
const auth = () => 'Basic ' + Buffer.from(`${apiKey}:${apiSecret}`).toString('base64');
const ADMIN = () => `https://api.cloudinary.com/v1_1/${cloudName}`;

// Signs upload (or destroy) parameters: every parameter except file, cloud_name, resource_type
// and api_key, sorted, joined with &, followed by the secret.
export function sign(params) {
  const toSign = Object.keys(params)
    .filter(key => !['file', 'cloud_name', 'resource_type', 'api_key'].includes(key) && params[key] !== '' && params[key] != null)
    .sort()
    .map(key => `${key}=${Array.isArray(params[key]) ? params[key].join(',') : params[key]}`)
    .join('&');
  return createHash('sha1').update(toSign + apiSecret).digest('hex');
}
export const inFolder = value => value === folder || String(value || '').startsWith(folder + '/');

async function cloudinary(method, path, body) {
  const response = await fetch(`${ADMIN()}${path}`, {
    method,
    headers: { Authorization: auth(), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20_000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(data.error?.message || `Cloudinary answered ${response.status}.`), { status: 502 });
  return data;
}

// Where each URL appears in the content: { url-without-transformations: ['Projects › OneMeter', …] }.
const bare = url => String(url || '').replace(/\/(image|video|raw)\/upload\/(?:[a-z]{1,3}_[^/]*\/)*/, '/$1/upload/').replace(/\/v\d+\//, '/');
async function usage() {
  const where = new Map();
  for (const [file, data] of Object.entries(await store.all())) {
    const text = JSON.stringify(data);
    for (const match of text.matchAll(/https:\/\/res\.cloudinary\.com\/[^"\\\s]+/g)) {
      const key = bare(match[0]);
      if (!where.has(key)) where.set(key, new Set());
      where.get(key).add(file.replace(/^content\//, '').replace(/\.json$/, ''));
    }
  }
  return where;
}

// Newest first. `type`: image | video | raw (documents). Uses the Search API, which works for both
// fixed and dynamic folder modes.
export async function listMedia({ type = 'all', cursor = '', q = '' } = {}) {
  const folderRule = `(folder="${folder}" OR folder="${folder}/*" OR asset_folder="${folder}" OR asset_folder="${folder}/*")`;
  const parts = [folderRule];
  if (['image', 'video', 'raw'].includes(type)) parts.push(`resource_type:${type}`);
  if (q) parts.push(`(filename:*${q.replace(/[^\w-]/g, '')}* OR tags:${q.replace(/[^\w-]/g, '')})`);
  const result = await cloudinary('POST', '/resources/search', {
    expression: parts.join(' AND '),
    sort_by: [{ created_at: 'desc' }],
    max_results: 48,
    ...(cursor ? { next_cursor: cursor } : {})
  });
  const where = await usage();
  return {
    items: (result.resources || []).map(item => ({
      id: item.public_id,
      type: item.resource_type,
      format: item.format,
      url: item.secure_url,
      name: item.filename || item.public_id.split('/').pop(),
      bytes: item.bytes,
      width: item.width,
      height: item.height,
      duration: item.duration,
      createdAt: item.created_at,
      usedIn: [...(where.get(bare(item.secure_url)) || [])]
    })),
    total: result.total_count ?? null,
    next: result.next_cursor || ''
  };
}

export async function deleteMedia(id, type, { force = false } = {}) {
  type = ['image', 'video', 'raw'].includes(type) ? type : 'image';
  // Only the site's own folder: checked with Cloudinary, not trusted from the browser.
  const asset = await cloudinary('GET', `/resources/${type}/upload/${id.split('/').map(encodeURIComponent).join('/')}`);
  if (!inFolder(asset.asset_folder) && !inFolder(asset.folder) && !id.startsWith(folder + '/')) {
    throw Object.assign(new Error('Only files in the site’s folder can be deleted.'), { status: 400 });
  }
  if (!force) {
    const where = await usage();
    const used = where.get(bare(asset.secure_url));
    if (used) throw Object.assign(new Error(`It’s still used in ${[...used].join(', ')}. Remove it there first.`), { status: 409 });
  }
  const timestamp = Math.floor(Date.now() / 1000);
  const params = { public_id: id, timestamp, invalidate: 'true' };
  const form = new URLSearchParams({ ...params, api_key: apiKey, signature: sign(params) });
  const response = await fetch(`${ADMIN()}/${type}/destroy`, { method: 'POST', body: form, signal: AbortSignal.timeout(20_000) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || (data.result !== 'ok' && data.result !== 'not found')) throw Object.assign(new Error(data.error?.message || 'Cloudinary could not delete it.'), { status: 502 });
  return { ok: true };
}
