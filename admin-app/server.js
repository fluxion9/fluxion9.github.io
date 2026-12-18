// Portfolio admin & content API — a small Node.js web service (deploy on Render or any Node host).
//
//   /api/public/*  what the website uses: its content (at build time), the content revision, and
//                  the contact form. No sign-in.
//   /e             anonymous visit statistics from the website (lib/analytics.mjs)
//   /auth/*        sign-in: Google, emailed links, password
//   /api/*         the admin app's API (signed in only)
//   everything else: the admin app itself (React, built into client/dist), installable as an app.
//
// All data lives in MongoDB: content, messages, team, sign-ins, activity and analytics.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { APP_DIR, config, features } from './lib/config.mjs';
import {
  clearSessionCookie, clearStateCookie, currentUser, escapeHtml, googleFinish, googleStart, passwordLogin,
  rateLimit, sendSignInLink, sessionCookie, useSignInLink
} from './lib/auth.mjs';
import { entryPath, fillTemplate, getCollection, loadSchema, slugFor } from './lib/schema.mjs';
import { accessInfo, allowedOrigin, collect, exportCsv, loadAccess, report, saveAccess, startAccessRefresh } from './lib/analytics.mjs';
import { db } from './lib/db.mjs';
import { deleteMedia, inFolder, listMedia, sign } from './lib/media.mjs';
import { receiveMessage, sitePayload, versionInfo } from './lib/public.mjs';
import { publishNow, publishStatus } from './lib/publish.mjs';
import { ConflictError, NotFoundError, store } from './lib/store.mjs';
import { listUsers, normaliseEmail, removeUser, setPassword, upsertUser } from './lib/users.mjs';

const CLIENT_DIR = path.join(APP_DIR, 'client', 'dist');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml',
  '.webp': 'image/webp', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.txt': 'text/plain; charset=utf-8'
};
const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy': [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    // https: covers Cloudinary and the live site; the site's own origin also allows an http://
    // address in local development (repository images are previewed from the website).
    `img-src 'self' data: blob: https: ${new URL(config.siteUrl).origin}`,
    `media-src 'self' blob: https: ${new URL(config.siteUrl).origin}`,
    "connect-src 'self' https://api.cloudinary.com https://res.cloudinary.com",
    "worker-src 'self'",
    "manifest-src 'self'",
    "form-action 'self'",
    "base-uri 'none'",
    "frame-ancestors 'none'"
  ].join('; ')
};

// ---------------------------------------------------------------- helpers

function send(res, status, body, headers = {}) {
  const isJson = typeof body !== 'string' && !Buffer.isBuffer(body);
  res.writeHead(status, { ...SECURITY_HEADERS, 'Cache-Control': 'no-store', ...(isJson ? { 'Content-Type': 'application/json; charset=utf-8' } : {}), ...headers });
  res.end(isJson ? JSON.stringify(body) : body);
}
const redirect = (res, location, headers = {}) => send(res, 302, '', { Location: location, ...headers });

async function readBody(req, limit) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw Object.assign(new Error('Request too large.'), { status: 413 });
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}
async function readJson(req, limit = 2 * 1024 * 1024) {
  const text = await readBody(req, limit);
  try { return text ? JSON.parse(text) : {}; }
  catch { throw Object.assign(new Error('Invalid request.'), { status: 400 }); }
}

// The admin app's files (client/dist). Hashed assets are cached for a year; everything else is
// revalidated so a new deploy shows up straight away.
async function serveClient(res, file) {
  const resolved = path.join(CLIENT_DIR, file);
  if (!resolved.startsWith(CLIENT_DIR + path.sep)) return false;
  try {
    if (!(await stat(resolved)).isFile()) return false;
    const body = await readFile(resolved);
    const immutable = file.startsWith('assets/');
    send(res, 200, body, {
      'Content-Type': TYPES[path.extname(resolved)] || 'application/octet-stream',
      'Cache-Control': immutable ? 'public, max-age=31536000, immutable' : 'no-cache',
      ...(file === 'sw.js' ? { 'Service-Worker-Allowed': '/' } : {})
    });
    return true;
  } catch {
    return false;
  }
}
async function serveApp(res) {
  if (await serveClient(res, 'index.html')) return;
  send(res, 503, '<!doctype html><meta charset="utf-8"><title>Admin</title><p style="font:16px system-ui;padding:2rem">The admin app hasn’t been built yet. Run <code>npm install</code> (or <code>npm run build</code>) in admin-app/.</p>', { 'Content-Type': 'text/html; charset=utf-8' });
}

const clientIp = req => String(req.headers['cf-connecting-ip'] || req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
const SETTINGS_FILE = 'content/settings.json';
// Is the website sending visits (and messages) to this admin?
async function trackingStatus() {
  try {
    const settings = (await store.read(SETTINGS_FILE)).data;
    const url = String(settings.analytics_url || settings.api_url || '').replace(/\/+$/, '');
    return { url, expected: config.publicUrl, connected: url === config.publicUrl };
  } catch {
    return { url: '', expected: config.publicUrl, connected: false };
  }
}
// Same content, ignoring the order of keys.
const canonical = value => Array.isArray(value) ? value.map(canonical)
  : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
const sameData = (a, b) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
// Activity log. Never lets a logging problem block the action itself.
const logActivity = (user, action, summary, extra = {}) =>
  db.activity.log({ email: user.email, name: user.name || '', action, summary, ...extra }).catch(error => console.error('Activity log failed:', error.message));

// Website visits and messages: a quick in-memory limit per address.
const hits = new Map();
function hitAllowed(ip, perMinute = 120) {
  const minute = Math.floor(Date.now() / 60_000);
  const key = `${ip}@${minute}`;
  if (hits.size > 50_000) hits.clear();
  hits.set(key, (hits.get(key) || 0) + 1);
  if (hits.size % 500 === 0) for (const old of hits.keys()) if (!old.endsWith(`@${minute}`)) hits.delete(old);
  return hits.get(key) <= perMinute;
}
const PUBLIC_CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET', 'Access-Control-Max-Age': '86400' };
const entryLabel = (collection, data, fallback) =>
  fillTemplate(collection.summary, data).replace(/^[\s—–-]+|[\s—–-]+$/g, '').replace(/\s+—\s+—\s+/g, ' — ') || data?.[collection.identifierField] || fallback;
const csvCell = value => { const s = String(value ?? ''); return /[",\n]/.test(s) || /^[=+\-@]/.test(s) ? `"${s.replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"` : s; };

// ---------------------------------------------------------------- routes

async function handle(req, res) {
  const url = new URL(req.url, config.publicUrl);
  const { pathname } = url;
  const method = req.method;

  // ------------------------------------------------ the website (no sign-in)
  // Visit statistics (anonymous; see lib/analytics.mjs).
  if (pathname === '/e' && (method === 'POST' || method === 'OPTIONS')) {
    const origin = allowedOrigin(req.headers.origin);
    const cors = origin ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400', Vary: 'Origin' } : {};
    if (method === 'OPTIONS') return send(res, 204, '', cors);
    const ip = clientIp(req);
    let raw = '';
    try { raw = await readBody(req, 8 * 1024); } catch { /* too large: ignored */ }
    if (origin && hitAllowed(ip)) {
      let body = null;
      try { body = JSON.parse(raw); } catch { /* ignored */ }
      await collect(req, body, ip, origin).catch(error => console.error('Analytics:', error.message));
    }
    return send(res, 204, '', cors);
  }

  // All published content, for the website's build.
  if (pathname === '/api/public/site' && (method === 'GET' || method === 'OPTIONS')) {
    if (method === 'OPTIONS') return send(res, 204, '', PUBLIC_CORS);
    return send(res, 200, await sitePayload(), { ...PUBLIC_CORS, 'Cache-Control': 'no-cache' });
  }
  if (pathname === '/api/public/version' && (method === 'GET' || method === 'OPTIONS')) {
    if (method === 'OPTIONS') return send(res, 204, '', PUBLIC_CORS);
    return send(res, 200, await versionInfo(), PUBLIC_CORS);
  }
  // The contact form.
  if (pathname === '/api/public/contact' && (method === 'POST' || method === 'OPTIONS')) {
    const origin = allowedOrigin(req.headers.origin);
    const cors = origin ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400', Vary: 'Origin' } : {};
    if (method === 'OPTIONS') return send(res, 204, '', cors);
    if (!origin) return send(res, 403, { error: 'Messages can only be sent from the website.' }, cors);
    const ip = clientIp(req);
    if (!hitAllowed(`contact:${ip}`, 6) || !(await rateLimit(`contact:${ip}`, 12, 60 * 60_000))) {
      return send(res, 429, { error: 'Too many messages from your connection. Please try again later, or email me directly.' }, cors);
    }
    try {
      await receiveMessage(await readJson(req, 32 * 1024), { ip, origin, userAgent: req.headers['user-agent'] });
      return send(res, 200, { ok: true }, cors);
    } catch (error) {
      return send(res, error.status || 500, { error: error.status ? error.message : 'Your message could not be saved. Please try again.', field: error.field }, cors);
    }
  }

  if (method === 'GET' && pathname === '/health') {
    const database = await db.ping().then(() => 'ok', () => 'unreachable');
    return send(res, database === 'ok' ? 200 : 503, { ok: database === 'ok', database: `${db.kind}: ${database}`, revision: (await versionInfo().catch(() => ({}))).revision });
  }

  // ------------------------------------------------ sign-in
  if (pathname === '/auth/options' && method === 'GET') return send(res, 200, { google: features.google, emailLink: features.emailLink, password: features.password });

  if (pathname === '/auth/password' && method === 'POST') {
    const { email, password } = await readJson(req);
    if (!(await rateLimit(`pw:${clientIp(req)}`, 10, 15 * 60_000)) || !(await rateLimit(`pw:${normaliseEmail(email)}`, 8, 15 * 60_000))) {
      return send(res, 429, { error: 'Too many attempts. Please wait 15 minutes and try again.' });
    }
    const user = await passwordLogin(email, String(password || ''));
    if (!user) return send(res, 401, { error: 'That email and password don’t match an account.' });
    await logActivity(user, 'sign-in', 'Signed in with a password');
    return send(res, 200, { ok: true, mustSetPassword: !user.passwordHash }, { 'Set-Cookie': await sessionCookie(user.email) });
  }

  if (pathname === '/auth/link' && method === 'POST') {
    if (!features.emailLink) return send(res, 503, { error: 'Email sign-in is not set up on this server.' });
    const { email, purpose } = await readJson(req);
    if (!(await rateLimit(`link:${clientIp(req)}`, 8, 60 * 60_000)) || !(await rateLimit(`link:${normaliseEmail(email)}`, 4, 60 * 60_000))) {
      return send(res, 429, { error: 'Too many emails requested. Please wait a while and try again.' });
    }
    await sendSignInLink(email, purpose === 'reset' ? 'reset' : 'sign-in');
    return send(res, 200, { ok: true, message: 'If that email is on the team, a link is on its way. Check your inbox (and spam folder).' });
  }

  if (pathname === '/auth/link' && method === 'GET') {
    const result = await useSignInLink(url.searchParams.get('token'));
    if (!result) return redirect(res, '/login?error=' + encodeURIComponent('That link has expired or was already used. Request a new one.'));
    await logActivity(result.user, 'sign-in', result.purpose === 'reset' ? 'Used a password-reset link' : 'Signed in with an emailed link');
    return redirect(res, result.purpose === 'reset' ? '/account?reset=1' : '/', { 'Set-Cookie': await sessionCookie(result.user.email) });
  }

  if (pathname === '/auth/google' && method === 'GET') {
    const start = await googleStart();
    if (!start) return redirect(res, '/login?error=' + encodeURIComponent('Google sign-in is not set up on this server.'));
    return redirect(res, start.url, { 'Set-Cookie': start.stateCookie });
  }

  if (pathname === '/auth/google/callback' && method === 'GET') {
    try {
      const { user, email } = await googleFinish(req, Object.fromEntries(url.searchParams));
      if (!user) return redirect(res, '/login?error=' + encodeURIComponent(`${email} isn’t on the team. Ask an owner to add you.`), { 'Set-Cookie': clearStateCookie() });
      await logActivity(user, 'sign-in', 'Signed in with Google');
      return redirect(res, '/', { 'Set-Cookie': [await sessionCookie(user.email), clearStateCookie()] });
    } catch (error) {
      return redirect(res, '/login?error=' + encodeURIComponent(error.message), { 'Set-Cookie': clearStateCookie() });
    }
  }

  if (pathname === '/auth/logout' && method === 'POST') return send(res, 200, { ok: true }, { 'Set-Cookie': clearSessionCookie() });

  // ------------------------------------------------ the admin app (static files and pages)
  if (!pathname.startsWith('/api/')) {
    if (method !== 'GET' && method !== 'HEAD') return send(res, 404, { error: 'Not found.' });
    const file = decodeURIComponent(pathname).replace(/^\/+/, '');
    if (file && path.extname(file) && await serveClient(res, file)) return;
    if (path.extname(file) && !file.endsWith('.html')) return send(res, 404, 'Not found', { 'Content-Type': 'text/plain; charset=utf-8' });
    return serveApp(res); // the app's own routes (/, /login, /projects/…) — it checks the sign-in itself
  }

  // ------------------------------------------------ API (signed in only)
  // A custom header can't be sent cross-site without CORS permission, which blocks request forgery.
  if (method !== 'GET' && req.headers['x-portfolio-admin'] !== '1') return send(res, 403, { error: 'Forbidden.' });
  const user = await currentUser(req);
  if (!user) return send(res, 401, { error: 'Please sign in again.' });
  const isOwner = user.role === 'owner';
  const ownerOnly = () => { if (!isOwner) throw Object.assign(new Error('Only owners can do this.'), { status: 403 }); };

  if (pathname === '/api/me' && method === 'GET') {
    return send(res, 200, {
      email: user.email, name: user.name || '', role: user.role, hasPassword: Boolean(user.passwordHash),
      features, siteUrl: config.siteUrl, apiUrl: config.publicUrl, repo: config.repo, devMode: config.devMode,
      cloudinary: { cloudName: config.cloudinary.cloudName, apiKey: config.cloudinary.apiKey, folder: config.cloudinary.folder }
    });
  }

  if (pathname === '/api/schema' && method === 'GET') return send(res, 200, await loadSchema());

  // Everything the dashboard needs in one go.
  if (pathname === '/api/overview' && method === 'GET') {
    const schema = await loadSchema();
    const [entries, counts, recentMessages, activity] = await Promise.all([
      store.all(), db.messages.counts(), db.messages.list({ status: 'all', limit: 5 }), isOwner ? db.activity.recent(8) : Promise.resolve([])
    ]);
    const collections = schema.collections.filter(c => c.type === 'folder').map(c => {
      const items = Object.entries(entries).filter(([file]) => file.startsWith(c.folder + '/')).map(([, data]) => data);
      return { name: c.name, label: c.label, icon: c.icon, total: items.length, published: items.filter(item => item.published !== false).length };
    });
    const profile = entries['content/profile.json'] || {};
    return send(res, 200, {
      profile: { name: profile.name || '', photo: profile.photo || '', headline: profile.headline || '' },
      collections, messages: { counts, recent: recentMessages.items }, activity
    });
  }

  // /api/collections/:name[/entries[/:id]] and /api/collections/:name/reorder
  const match = pathname.match(/^\/api\/collections\/([a-z0-9_-]+)(?:\/(entries|reorder)(?:\/([a-z0-9_-]+))?)?$/i);
  if (match) {
    const collection = await getCollection(match[1]);
    const id = match[3];
    const hasEntries = match[2] === 'entries';
    const writes = method !== 'GET';
    if (collection.ownerOnly && (writes || match[2])) ownerOnly();

    if (!match[2] && method === 'GET') {
      if (collection.type === 'files') {
        return send(res, 200, { entries: collection.files.map(file => ({ id: file.name, label: file.label, description: file.description })) });
      }
      const files = await store.list(collection.folder);
      const entries = files.map(file => ({
        id: file.name.replace(/\.json$/, ''), sha: file.sha, updatedAt: file.updatedAt, updatedBy: file.updatedBy,
        label: entryLabel(collection, file.data, file.name), data: file.data
      }));
      return send(res, 200, { entries });
    }

    if (hasEntries && id && method === 'GET') {
      const { data, sha, updatedAt, updatedBy } = await store.read(entryPath(collection, id));
      return send(res, 200, { id, sha, data, updatedAt, updatedBy });
    }

    if (hasEntries && id && method === 'PUT') {
      const { data, sha } = await readJson(req);
      if (!data || typeof data !== 'object' || Array.isArray(data)) return send(res, 400, { error: 'Nothing to save.' });
      if (!sha) return send(res, 400, { error: 'Missing version information. Reload and try again.' });
      const file = entryPath(collection, id);
      // Nothing actually changed (e.g. Save clicked twice)? Don't count it as a change.
      const current = await store.read(file);
      if (current.sha === sha && sameData(current.data, data)) return send(res, 200, { id, sha, unchanged: true });
      const result = await store.write(file, data, { sha, author: user.author });
      await logActivity(user, 'update', 'Saved changes', { collection: collection.name, entry: id, label: entryLabel(collection, data, id) });
      return send(res, 200, { id, sha: result.sha });
    }

    if (hasEntries && !id && method === 'POST') {
      if (collection.type !== 'folder' || !collection.create) return send(res, 400, { error: 'New items can’t be added here.' });
      const { data } = await readJson(req);
      if (!data || typeof data !== 'object' || Array.isArray(data)) return send(res, 400, { error: 'Nothing to save.' });
      const newId = slugFor(collection, data);
      if (!newId) return send(res, 400, { error: `Fill in the ${collection.identifierField} first.` });
      try {
        const result = await store.write(entryPath(collection, newId), data, { author: user.author });
        await logActivity(user, 'create', 'Created', { collection: collection.name, entry: newId, label: entryLabel(collection, data, newId) });
        return send(res, 201, { id: newId, sha: result.sha });
      } catch (error) {
        if (error instanceof ConflictError) return send(res, 409, { error: `An item called “${newId}” already exists. Change the name and try again.` });
        throw error;
      }
    }

    if (hasEntries && id && method === 'DELETE') {
      if (collection.type !== 'folder' || !collection.remove) return send(res, 400, { error: 'This can’t be deleted.' });
      const sha = url.searchParams.get('sha');
      if (!sha) return send(res, 400, { error: 'Missing version information. Reload and try again.' });
      const file = entryPath(collection, id);
      const { data } = await store.read(file);
      await store.remove(file, { sha, author: user.author });
      await logActivity(user, 'delete', 'Deleted', { collection: collection.name, entry: id, label: entryLabel(collection, data, id) });
      return send(res, 200, { ok: true });
    }

    // Drag-and-drop order: [{ id, sha }] in the new order → order field 1, 2, 3…
    if (match[2] === 'reorder' && method === 'POST') {
      if (collection.type !== 'folder' || !collection.orderField) return send(res, 400, { error: 'This list can’t be reordered.' });
      const { items } = await readJson(req);
      if (!Array.isArray(items) || !items.length) return send(res, 400, { error: 'Nothing to reorder.' });
      const shas = {};
      let changed = 0;
      for (const [index, item] of items.entries()) {
        const file = entryPath(collection, item.id);
        const current = await store.read(file);
        if (current.sha !== item.sha) throw new ConflictError('The list changed since you opened it. Reload and try again.');
        if (current.data[collection.orderField] === index + 1) { shas[item.id] = current.sha; continue; }
        shas[item.id] = (await store.write(file, { ...current.data, [collection.orderField]: index + 1 }, { sha: item.sha, author: user.author })).sha;
        changed++;
      }
      if (changed) await logActivity(user, 'update', `Reordered ${collection.label.toLowerCase()}`, { collection: collection.name });
      return send(res, 200, { ok: true, shas });
    }
  }

  // ------------------------------------------------ publishing
  if (pathname === '/api/publish' && method === 'GET') return send(res, 200, await publishStatus({ fresh: url.searchParams.has('fresh') }));
  if (pathname === '/api/publish' && method === 'POST') {
    const result = await publishNow(user);
    await logActivity(user, 'publish', 'Started a website build');
    return send(res, 200, result);
  }

  // ------------------------------------------------ messages (contact form)
  if (pathname === '/api/messages' && method === 'GET') {
    const limit = Math.min(100, Number(url.searchParams.get('limit')) || 30);
    const page = Math.max(1, Number(url.searchParams.get('page')) || 1);
    const [list, counts] = await Promise.all([
      db.messages.list({ status: url.searchParams.get('status') || '', q: String(url.searchParams.get('q') || '').slice(0, 100), limit, skip: (page - 1) * limit }),
      db.messages.counts()
    ]);
    return send(res, 200, { messages: list.items, total: list.total, counts, page, limit });
  }
  if (pathname === '/api/messages/export' && method === 'GET') {
    const rows = (await db.messages.all()).map(m => [new Date(m.at).toISOString(), m.name, m.email, m.reason, m.message, m.status, m.starred ? 'yes' : '', m.note].map(csvCell).join(','));
    return send(res, 200, ['time,name,email,about,message,status,starred,note', ...rows].join('\n') + '\n', { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="messages.csv"' });
  }
  const messageMatch = pathname.match(/^\/api\/messages\/([a-z0-9]+)$/i);
  if (messageMatch) {
    const id = messageMatch[1];
    if (method === 'GET') {
      const message = await db.messages.get(id);
      if (!message) return send(res, 404, { error: 'Message not found.' });
      return send(res, 200, message);
    }
    if (method === 'PATCH') {
      const body = await readJson(req);
      const fields = {};
      if (['new', 'read', 'replied', 'archived', 'spam'].includes(body.status)) fields.status = body.status;
      if (typeof body.starred === 'boolean') fields.starred = body.starred;
      if (typeof body.note === 'string') fields.note = body.note.slice(0, 2000);
      await db.messages.update(id, fields);
      return send(res, 200, { ok: true, ...(await db.messages.get(id)) });
    }
    if (method === 'DELETE') {
      await db.messages.remove(id);
      await logActivity(user, 'delete', 'Deleted a message');
      return send(res, 200, { ok: true });
    }
  }

  // ------------------------------------------------ media library (Cloudinary)
  if (pathname === '/api/media' && method === 'GET') {
    if (!features.uploads) return send(res, 503, { error: 'Uploads are not set up on this server (Cloudinary keys are missing).' });
    return send(res, 200, await listMedia({ type: url.searchParams.get('type') || 'all', cursor: url.searchParams.get('cursor') || '', q: String(url.searchParams.get('q') || '').slice(0, 60) }));
  }
  if (pathname === '/api/media' && method === 'DELETE') {
    ownerOnly();
    if (!features.uploads) return send(res, 503, { error: 'Uploads are not set up on this server.' });
    const id = String(url.searchParams.get('id') || '');
    const result = await deleteMedia(id, url.searchParams.get('type'), { force: url.searchParams.get('force') === '1' });
    await logActivity(user, 'delete', `Deleted ${id.split('/').pop()} from the media library`);
    return send(res, 200, result);
  }
  // Signed uploads straight from the browser to Cloudinary.
  if (pathname === '/api/cloudinary/sign' && method === 'POST') {
    if (!features.uploads) return send(res, 503, { error: 'Uploads are not set up on this server.' });
    const { params = {} } = await readJson(req);
    if (!inFolder(String(params.folder || ''))) return send(res, 400, { error: 'Uploads must go to the site folder.' });
    return send(res, 200, { signature: sign(params) });
  }

  // ------------------------------------------------ account & team
  if (pathname === '/api/account/password' && method === 'POST') {
    const { password } = await readJson(req);
    await setPassword(user.email, password);
    await logActivity(user, 'account', 'Changed their password');
    return send(res, 200, { ok: true });
  }
  if (pathname === '/api/account/name' && method === 'POST') {
    const { name } = await readJson(req);
    await upsertUser(user.email, { name: String(name || '').slice(0, 80) });
    return send(res, 200, { ok: true });
  }
  if (pathname === '/api/team' && method === 'GET') { ownerOnly(); return send(res, 200, { users: await listUsers() }); }
  if (pathname === '/api/activity' && method === 'GET') { ownerOnly(); return send(res, 200, { activity: await db.activity.recent(200) }); }
  if (pathname === '/api/team' && method === 'POST') {
    ownerOnly();
    const { email, name, role } = await readJson(req);
    const saved = await upsertUser(email, { name: String(name || '').slice(0, 80), role: role === 'owner' ? 'owner' : 'editor' });
    await logActivity(user, 'team', `Added or updated ${saved.email} (${saved.role})`);
    return send(res, 200, { ok: true, email: saved.email });
  }
  const teamMatch = pathname.match(/^\/api\/team\/([^/]+)(\/password)?$/);
  if (teamMatch && method === 'DELETE' && !teamMatch[2]) {
    ownerOnly();
    const email = decodeURIComponent(teamMatch[1]);
    if (normaliseEmail(email) === user.email) return send(res, 400, { error: 'You can’t remove yourself.' });
    await removeUser(email);
    await logActivity(user, 'team', `Removed ${normaliseEmail(email)}`);
    return send(res, 200, { ok: true });
  }
  if (teamMatch && method === 'POST' && teamMatch[2]) {
    ownerOnly();
    const { password } = await readJson(req);
    await setPassword(decodeURIComponent(teamMatch[1]), password);
    await logActivity(user, 'team', `Set a password for ${normaliseEmail(decodeURIComponent(teamMatch[1]))}`);
    return send(res, 200, { ok: true });
  }

  // ------------------------------------------------ website analytics (owners)
  if (pathname === '/api/analytics' && method === 'GET') {
    ownerOnly();
    const site = String(url.searchParams.get('site') || '').toLowerCase().slice(0, 200);
    const [data, tracking] = await Promise.all([report(url.searchParams.get('range'), site), trackingStatus()]);
    return send(res, 200, { ...data, tracking, access: accessInfo() });
  }
  if (pathname === '/api/analytics/export' && method === 'GET') {
    ownerOnly();
    const { filename, csv } = await exportCsv(url.searchParams.get('range'), String(url.searchParams.get('site') || '').toLowerCase().slice(0, 200));
    return send(res, 200, csv, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${filename}"` });
  }
  // Which websites may send visits: any, or only a list (SITE_URL is always allowed).
  if (pathname === '/api/analytics/access' && method === 'PUT') {
    ownerOnly();
    const saved = await saveAccess(await readJson(req), user);
    const summary = saved.mode === 'any'
      ? 'Analytics: accept visits from any website'
      : `Analytics: accept visits only from ${[saved.mainSite, ...saved.hosts].join(', ')}`;
    await logActivity(user, 'update', summary, { collection: 'settings', entry: 'analytics' });
    return send(res, 200, saved);
  }
  // Points the website's statistics and contact form at this admin (content/settings.json).
  if (pathname === '/api/analytics/connect' && method === 'POST') {
    ownerOnly();
    const { data, sha } = await store.read(SETTINGS_FILE);
    if (data.analytics_url === config.publicUrl && data.api_url === config.publicUrl) return send(res, 200, { ok: true, unchanged: true });
    await store.write(SETTINGS_FILE, { ...data, api_url: config.publicUrl, analytics_url: config.publicUrl }, { sha, author: user.author });
    await logActivity(user, 'update', 'Connected the website to this admin', { collection: 'settings', entry: 'settings' });
    return send(res, 200, { ok: true });
  }

  return send(res, 404, { error: 'Not found.' });
}

// ---------------------------------------------------------------- server

try {
  await db.init();
  const imported = await store.seed();
  if (imported) console.log(`Imported ${imported} content item${imported === 1 ? '' : 's'} from the repository’s content/ folder.`);
  await loadAccess();
  startAccessRefresh();
} catch (error) {
  console.error(`Could not start: ${error.message}`);
  console.error('Check MONGODB_URI, the database user/password, and that Atlas Network Access allows this server.');
  process.exit(1);
}

createServer(async (req, res) => {
  try {
    await handle(req, res);
  } catch (error) {
    const status = error.status || (error instanceof ConflictError ? 409 : error instanceof NotFoundError ? 404 : 500);
    if (status >= 500) console.error(error);
    if (!res.headersSent) {
      const message = status >= 500 && !error.status ? 'Something went wrong on the server. Please try again.' : error.message;
      if ((req.headers.accept || '').includes('text/html') && !req.url.startsWith('/api/')) {
        send(res, status, `<!doctype html><meta charset="utf-8"><title>Error</title><p>${escapeHtml(message)}</p><p><a href="/">Back</a></p>`, { 'Content-Type': 'text/html; charset=utf-8' });
      } else {
        send(res, status, { error: message });
      }
    }
  }
}).listen(config.port, () => {
  console.log(`Portfolio admin & API on ${config.publicUrl} (database: ${db.kind}${db.kind === 'mongodb' ? ` ${config.mongodb.dbName}` : ''}${config.devMode ? '; development mode' : ''})`);
  console.log(`Sign-in: ${Object.entries(features).filter(([k, v]) => v && !['uploads', 'deployHook'].includes(k)).map(([k]) => k).join(', ')}; uploads ${features.uploads ? 'on' : 'off'}; deploy hook ${features.deployHook ? 'on' : 'off'}`);
});
