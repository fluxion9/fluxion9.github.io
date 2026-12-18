// What the public website talks to (no sign-in):
//   GET  /api/public/site     — all published content, for the website's build
//   GET  /api/public/version  — the content revision, so the website knows when to rebuild
//   POST /api/public/contact  — the contact form (saved to Messages and emailed to the owner)
import { createHash } from 'node:crypto';
import { config } from './config.mjs';
import { db } from './db.mjs';
import { sendEmail } from './mail.mjs';
import { loadSchema } from './schema.mjs';
import { store } from './store.mjs';

// ---------------------------------------------------------------- content

// Published content only: items switched off (published: false) never leave the admin.
export async function sitePayload() {
  const [entries, meta, schema] = await Promise.all([store.all(), store.revision(), loadSchema()]);
  const folders = schema.collections.filter(c => c.type === 'folder').map(c => c.folder + '/');
  const content = {};
  for (const [file, data] of Object.entries(entries)) {
    if (folders.some(folder => file.startsWith(folder)) && data?.published === false) continue;
    content[file] = data;
  }
  return {
    revision: meta.revision || 0,
    updatedAt: meta.updatedAt || null,
    generatedAt: new Date().toISOString(),
    api: { baseUrl: config.publicUrl },
    content
  };
}

export async function versionInfo() {
  const meta = await store.revision();
  return { revision: meta.revision || 0, updatedAt: meta.updatedAt || null };
}

// ---------------------------------------------------------------- contact form

const clean = (value, max) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const escapeHtml = text => String(text ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Returns { ok } or throws with a status and a message for the visitor.
export async function receiveMessage(body, { ip, origin, userAgent }) {
  const name = clean(body.name, 120);
  const email = clean(body.email, 254).toLowerCase();
  const reason = clean(body.reason, 80);
  const message = String(body.message ?? '').replace(/\r\n/g, '\n').trim().slice(0, 5000);
  const bad = (text, field) => Object.assign(new Error(text), { status: 400, field });
  // Spam traps: a hidden field people never fill in, and a form submitted impossibly fast.
  if (body._gotcha || body.website) return { ok: true, ignored: true };
  if (Number(body.elapsed) > 0 && Number(body.elapsed) < 2500) return { ok: true, ignored: true };
  if (name.length < 2) throw bad('Please enter your name.', 'name');
  if (!EMAIL.test(email)) throw bad('Please enter a valid email address.', 'email');
  if (message.length < 5) throw bad('Please write a message.', 'message');
  const links = (message.match(/https?:\/\//gi) || []).length;

  const id = await db.messages.add({
    name, email, reason, message,
    status: links > 3 ? 'spam' : 'new',
    origin: origin || '',
    // Not the address itself: a daily-salted hash, enough to spot repeat senders.
    sender: createHash('sha256').update(`${ip}|${new Date().toISOString().slice(0, 10)}|${config.jwtSecret}`).digest('hex').slice(0, 16),
    userAgent: clean(userAgent, 200),
    emailed: false
  });

  const to = config.contactNotify || config.ownerEmails[0];
  if (to && links <= 3) {
    const subject = `${reason || 'New message'} — ${name}`;
    const text = `${message}\n\n— ${name} <${email}>${reason ? `\nAbout: ${reason}` : ''}\n\nReply to this email to answer ${name.split(' ')[0]}, or open it in the admin: ${config.publicUrl}/messages/${id}`;
    const html = `<div style="font:15px/1.6 -apple-system,Segoe UI,Roboto,sans-serif;color:#111418;max-width:560px">
      <p style="margin:0 0 4px;font:600 12px ui-monospace,Menlo,monospace;letter-spacing:.1em;text-transform:uppercase;color:#0f766e">${escapeHtml(reason || 'New message')}</p>
      <h2 style="margin:0 0 16px;font-size:20px">${escapeHtml(name)} <span style="font-weight:400;color:#666d78">&lt;${escapeHtml(email)}&gt;</span></h2>
      <div style="white-space:pre-wrap;padding:16px 18px;border-radius:12px;background:#f4f4f0;border:1px solid #e2e2db">${escapeHtml(message)}</div>
      <p style="margin:18px 0 0;color:#666d78;font-size:13px">Reply to this email to answer. <a href="${config.publicUrl}/messages/${id}" style="color:#0f766e">Open in the admin</a></p>
    </div>`;
    sendEmail({ to, subject, text, html, replyTo: { email, name } })
      .then(() => db.messages.update(id, { emailed: true }))
      .catch(error => console.error('Message notification failed:', error.message));
  }
  return { ok: true, id };
}
